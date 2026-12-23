/**
 * Offline-ready Web Audio API weather alert siren & alarm synthesizer
 * plus local phone notification delivery calibrated to Argentina SMN alert severity
 * (Amarilla, Naranja, Roja). Zero external audio files required.
 */

import {
  getPushPermissionState,
  requestPushPermission,
  triggerPushNotification
} from './pushNotifications';

export type WeatherAlarmLevel = 'amarilla' | 'naranja' | 'roja';

export const WEATHER_ALARM_LEVEL_RANK: Record<WeatherAlarmLevel, number> = {
  amarilla: 1,
  naranja: 2,
  roja: 3
};

const ALARM_ENABLED_KEY = 'vortex_weather_alarm_enabled_v1';
const ALARM_PLAYED_KEY = 'vortex_weather_alarm_ts_v2';
const NOTICE_SENT_KEY = 'vortex_weather_notice_ts_v2';
const AUTO_ALERT_COOLDOWN_MS = 30 * 60 * 1000;
export const WEATHER_ALARM_PREF_EVENT = 'vortex_weather_alarm_pref_changed';

let activeCtx: AudioContext | null = null;
let activeStopTimer: ReturnType<typeof setTimeout> | null = null;
let activeAlarmLevel: WeatherAlarmLevel | null = null;
let activeSessionId = 0;

// Synchronous in-memory lock prevents StrictMode / simultaneous home+traveler double triggers
const memAlarmTimestamps = new Map<string, number>();
const memNoticeTimestamps = new Map<string, number>();

export function normalizeWeatherLocationSlug(label: string): string {
  const firstPart = (label || '').split(',')[0].split('·')[0];
  return firstPart
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Single source of truth for alert deduplication keys shared across
 * WeatherAlertCard, TravelerModeSection, and Copiloto de Ruta.
 * Uses a ~25 km geo-bucket when coordinates exist so aliases like
 * "Punta Alta" / "Coronel Rosales", "CABA" / "Buenos Aires", or
 * "Jujuy" / "San Salvador de Jujuy" ALWAYS share the same cooldown lock.
 */
export function buildCanonicalWeatherAlertKey(params: {
  level: WeatherAlarmLevel;
  locationLabel?: string;
  lat?: number | null;
  lon?: number | null;
}): string {
  const { level, locationLabel = '', lat, lon } = params;
  if (
    typeof lat === 'number' &&
    typeof lon === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  ) {
    const qLat = (Math.round(lat * 4) / 4).toFixed(2);
    const qLon = (Math.round(lon * 4) / 4).toFixed(2);
    return `geo:${qLat},${qLon}|${level}`;
  }
  const slug = normalizeWeatherLocationSlug(locationLabel) || 'zona';
  return `loc:${slug}|${level}`;
}

export function buildCanonicalWeatherTag(params: {
  level: WeatherAlarmLevel;
  locationLabel?: string;
  lat?: number | null;
  lon?: number | null;
}): string {
  return `vortex-weather-${buildCanonicalWeatherAlertKey(params)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')}`;
}

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

function readCooldownMap(storageKey: string, memMap: Map<string, number>): Map<string, number> {
  const now = Date.now();
  const merged = new Map<string, number>();
  memMap.forEach((ts, k) => {
    if (now - ts < AUTO_ALERT_COOLDOWN_MS) merged.set(k, ts);
  });
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v) && now - v < AUTO_ALERT_COOLDOWN_MS) {
            const prev = merged.get(k) || 0;
            if (v > prev) merged.set(k, v);
          }
        }
      }
    }
  } catch {
    // ignore storage errors
  }
  return merged;
}

function recordCooldownKey(storageKey: string, memMap: Map<string, number>, key: string): void {
  const now = Date.now();
  memMap.set(key, now);
  try {
    const map = readCooldownMap(storageKey, memMap);
    map.set(key, now);
    const trimmed = Array.from(map.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 40);
    const obj: Record<string, number> = {};
    for (const [k, v] of trimmed) obj[k] = v;
    localStorage.setItem(storageKey, JSON.stringify(obj));
  } catch {
    // ignore storage errors
  }
}

export function isWeatherAlarmEnabled(): boolean {
  try {
    const raw = localStorage.getItem(ALARM_ENABLED_KEY);
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setWeatherAlarmEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ALARM_ENABLED_KEY, enabled ? '1' : '0');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(WEATHER_ALARM_PREF_EVENT, { detail: enabled }));
    }
  } catch {
    // ignore storage errors
  }
}

export function hasPlayedWeatherAlarmForKey(key: string): boolean {
  return readCooldownMap(ALARM_PLAYED_KEY, memAlarmTimestamps).has(key);
}

export function markWeatherAlarmPlayedForKey(key: string): void {
  recordCooldownKey(ALARM_PLAYED_KEY, memAlarmTimestamps, key);
}

export function hasSentWeatherNoticeForKey(key: string): boolean {
  return readCooldownMap(NOTICE_SENT_KEY, memNoticeTimestamps).has(key);
}

export function markWeatherNoticeSentForKey(key: string): void {
  recordCooldownKey(NOTICE_SENT_KEY, memNoticeTimestamps, key);
}

export function stopWeatherAlarm(): void {
  activeSessionId++;
  activeAlarmLevel = null;
  if (activeStopTimer !== null) {
    clearTimeout(activeStopTimer);
    activeStopTimer = null;
  }
  if (activeCtx) {
    const ctx = activeCtx;
    activeCtx = null;
    try {
      void ctx.close();
    } catch {
      // ignore
    }
  }
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(0);
    } catch {
      // ignore
    }
  }
}

/**
 * Plays a distinct acoustic alarm scaled to SMN alert level.
 * Returns `true` if audio started (or `false` if blocked by browser autoplay policy
 * or suppressed because an equal/higher severity alarm is already sounding).
 */
export function playWeatherAlarm(
  level: WeatherAlarmLevel,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    isAutoTrigger?: boolean;
  }
): boolean {
  // Never let an auto-triggered softer/equal alert interrupt an active higher-severity siren (e.g. Roja!)
  if (
    callbacks?.isAutoTrigger &&
    activeAlarmLevel &&
    WEATHER_ALARM_LEVEL_RANK[activeAlarmLevel] > WEATHER_ALARM_LEVEL_RANK[level]
  ) {
    return false;
  }

  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    callbacks?.onEnd?.();
    return false;
  }

  stopWeatherAlarm();
  activeAlarmLevel = level;
  const sessionId = activeSessionId;

  let ctx: AudioContext;
  try {
    ctx = new AudioCtx();
    activeCtx = ctx;
  } catch {
    activeAlarmLevel = null;
    callbacks?.onEnd?.();
    return false;
  }

  const startPlayback = () => {
    if (sessionId !== activeSessionId || !activeCtx) return;

    const now = ctx.currentTime + 0.03;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.001, now);
    masterGain.connect(ctx.destination);

    let totalDurationSec = 1.6;

    if (level === 'amarilla') {
      totalDurationSec = 1.6;
      const bursts = [0, 0.72];
      bursts.forEach((offset) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(523.25, now + offset);
        osc.frequency.setValueAtTime(659.25, now + offset + 0.18);

        g.gain.setValueAtTime(0.001, now + offset);
        g.gain.linearRampToValueAtTime(0.24, now + offset + 0.04);
        g.gain.setValueAtTime(0.22, now + offset + 0.34);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.56);

        osc.connect(g);
        g.connect(masterGain);
        osc.start(now + offset);
        osc.stop(now + offset + 0.6);
      });
      masterGain.gain.setValueAtTime(0.9, now);
      triggerVibration([180, 120, 180]);
    } else if (level === 'naranja') {
      totalDurationSec = 2.75;
      const pulses = [0, 0.88, 1.76];
      pulses.forEach((offset) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640, now + offset);
        osc.frequency.linearRampToValueAtTime(920, now + offset + 0.34);
        osc.frequency.linearRampToValueAtTime(640, now + offset + 0.68);

        g.gain.setValueAtTime(0.001, now + offset);
        g.gain.linearRampToValueAtTime(0.28, now + offset + 0.05);
        g.gain.setValueAtTime(0.26, now + offset + 0.6);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.74);

        osc.connect(g);
        g.connect(masterGain);
        osc.start(now + offset);
        osc.stop(now + offset + 0.78);
      });
      masterGain.gain.setValueAtTime(0.95, now);
      triggerVibration([280, 120, 280, 120, 280]);
    } else {
      totalDurationSec = 4.05;
      const oscMain = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      oscMain.type = 'sawtooth';
      oscHarmonic.type = 'triangle';

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1650, now);

      const gMain = ctx.createGain();
      const gHarm = ctx.createGain();
      gMain.gain.setValueAtTime(0.2, now);
      gHarm.gain.setValueAtTime(0.14, now);

      for (let i = 0; i < 3; i++) {
        const t = now + i * 1.3;
        oscMain.frequency.setValueAtTime(520, t);
        oscMain.frequency.exponentialRampToValueAtTime(1060, t + 0.62);
        oscMain.frequency.exponentialRampToValueAtTime(520, t + 1.24);

        oscHarmonic.frequency.setValueAtTime(260, t);
        oscHarmonic.frequency.exponentialRampToValueAtTime(530, t + 0.62);
        oscHarmonic.frequency.exponentialRampToValueAtTime(260, t + 1.24);
      }

      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(0.95, now + 0.08);
      masterGain.gain.setValueAtTime(0.95, now + totalDurationSec - 0.18);
      masterGain.gain.exponentialRampToValueAtTime(0.001, now + totalDurationSec);

      oscMain.connect(gMain);
      oscHarmonic.connect(gHarm);
      gMain.connect(filter);
      gHarm.connect(filter);
      filter.connect(masterGain);

      oscMain.start(now);
      oscHarmonic.start(now);
      oscMain.stop(now + totalDurationSec + 0.04);
      oscHarmonic.stop(now + totalDurationSec + 0.04);

      triggerVibration([420, 140, 420, 140, 500]);
    }

    callbacks?.onStart?.();

    activeStopTimer = setTimeout(() => {
      if (sessionId === activeSessionId) {
        stopWeatherAlarm();
        callbacks?.onEnd?.();
      }
    }, Math.ceil((totalDurationSec + 0.15) * 1000));
  };

  if (ctx.state === 'suspended') {
    ctx
      .resume()
      .then(() => {
        if (ctx.state === 'running') {
          startPlayback();
        } else {
          stopWeatherAlarm();
          callbacks?.onEnd?.();
        }
      })
      .catch(() => {
        stopWeatherAlarm();
        callbacks?.onEnd?.();
      });
    return false;
  }

  startPlayback();
  return true;
}

function triggerVibration(pattern: number[]): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported or blocked vibration
    }
  }
}

export function getWeatherAlarmLabel(level: WeatherAlarmLevel): string {
  switch (level) {
    case 'amarilla':
      return 'Aviso suave (Alerta Amarilla · 2 tonos)';
    case 'naranja':
      return 'Alarma sonora (Alerta Naranja · 3 pulsos)';
    case 'roja':
      return 'Sirena de emergencia (Alerta Roja)';
  }
}

/**
 * Send a real local notification/message to the subscriber's own phone
 * via the existing Service Worker push pipeline (localOnly: true).
 */
export async function sendWeatherPhoneNotification(params: {
  level: WeatherAlarmLevel;
  locationLabel: string;
  lat?: number | null;
  lon?: number | null;
  alertTitle?: string;
  alertDetail?: string;
  isTraveler?: boolean;
  askPermissionIfNeeded?: boolean;
}): Promise<{
  deliveredNative: boolean;
  permissionState: 'granted' | 'denied' | 'default' | 'unsupported';
}> {
  let permissionState = getPushPermissionState();

  if (permissionState === 'default' && params.askPermissionIfNeeded) {
    const granted = await requestPushPermission();
    permissionState = granted ? 'granted' : getPushPermissionState();
  }

  const levelPrefix =
    params.level === 'roja'
      ? 'ALERTA ROJA'
      : params.level === 'naranja'
        ? 'ALERTA NARANJA'
        : 'ALERTA AMARILLA';

  const modeTag = params.isTraveler ? ' · Modo Viajero' : '';
  const title = `${levelPrefix} · ${params.locationLabel}${modeTag}`;
  const cleanDetail = (params.alertDetail || params.alertTitle || '').trim();
  const body = cleanDetail
    ? `${cleanDetail.slice(0, 175)}${cleanDetail.length > 175 ? '…' : ''}`
    : `Vortex ID detectó ${levelPrefix.toLowerCase()} en ${params.locationLabel}. Revisá el radar y medidas preventivas.`;

  if (permissionState !== 'granted') {
    return { deliveredNative: false, permissionState };
  }

  const tag = buildCanonicalWeatherTag({
    level: params.level,
    locationLabel: params.locationLabel,
    lat: params.lat,
    lon: params.lon
  });

  const alert = await triggerPushNotification({
    type: params.level === 'roja' ? 'emergency' : 'weather',
    title,
    body,
    dataUrl: params.isTraveler ? '/#modo-viajero' : '/',
    urgent: params.level === 'roja' || params.level === 'naranja',
    localOnly: true,
    tag
  });

  return {
    deliveredNative: Boolean(alert.deliveredNative),
    permissionState
  };
}

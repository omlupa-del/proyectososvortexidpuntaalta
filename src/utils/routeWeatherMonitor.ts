/**
 * Copiloto de Ruta · Vigilancia Meteorológica en Vivo (Modo Viajero)
 *
 * Opt-in background-within-app sentinel that monitors real GPS movement
 * (>= 12 km crossing into a new locality/province, every 15 min, and when
 * waking from background / regaining signal) plus up to 3 saved planned
 * destinations along the subscriber's route.
 *
 * Strictly additive: reuses the exact SMN alarm cooldown locks from
 * `weatherAlarm.ts` so it NEVER double-fires with `WeatherAlarmStrip`.
 */

import { Coordinates, calculateDistanceKm } from './geo';
import { getPushPermissionState, requestPushPermission } from './pushNotifications';
import { speakNaturalSpanish, stopVoiceAssistant } from './voiceAssistant';
import {
  WEATHER_ALARM_LEVEL_RANK,
  WeatherAlarmLevel,
  buildCanonicalWeatherAlertKey,
  hasPlayedWeatherAlarmForKey,
  hasSentWeatherNoticeForKey,
  isWeatherAlarmEnabled,
  markWeatherAlarmPlayedForKey,
  markWeatherNoticeSentForKey,
  normalizeWeatherLocationSlug,
  playWeatherAlarm,
  sendWeatherPhoneNotification
} from './weatherAlarm';
import { getLiveWeatherReport, LiveWeatherReport } from './weatherService';

export type RouteAlertLevel = 'verde' | WeatherAlarmLevel;

export interface WatchedDestination {
  id: string;
  label: string;
  locality?: string;
  province?: string;
  lat: number;
  lng: number;
  lastLevel?: RouteAlertLevel;
  lastPeakLevel?: RouteAlertLevel;
  lastHeadline?: string;
  lastCheckedAt?: number;
  lastGustKmh?: number;
}

export interface RouteSentinelState {
  enabled: boolean;
  voiceEnabled: boolean;
  keepAwake: boolean;
  lastCheckedLat: number | null;
  lastCheckedLng: number | null;
  lastCheckedAt: number | null;
  lastLocationLabel: string;
  lastAlertLevel: RouteAlertLevel | null;
  lastPeakLevel: RouteAlertLevel | null;
  lastHeadline: string;
  lastGustKmh: number;
  lastEventMessage: string;
  lastEventAt: number | null;
  watchedDestinations: WatchedDestination[];
}

export const ROUTE_SENTINEL_STORAGE_KEY = 'vortex_route_sentinel_v1';
export const ROUTE_SENTINEL_EVENT = 'vortex_route_sentinel_changed';

export const ROUTE_DISTANCE_TRIGGER_KM = 12;
export const ROUTE_POLL_INTERVAL_MS = 15 * 60 * 1000;
export const ROUTE_RESUME_MIN_GAP_MS = 3 * 60 * 1000;
export const MAX_WATCHED_DESTINATIONS = 3;

const VOICE_COOLDOWN_KEY = 'vortex_route_voice_ts_v1';
const GUST_COOLDOWN_KEY = 'vortex_route_gust_ts_v1';
const VOICE_COOLDOWN_MS = 30 * 60 * 1000;
const GUST_COOLDOWN_MS = 30 * 60 * 1000;

const memVoiceTimestamps = new Map<string, number>();
const memGustTimestamps = new Map<string, number>();
let delayedVoiceTimer: ReturnType<typeof setTimeout> | null = null;

export const DEFAULT_ROUTE_SENTINEL_STATE: RouteSentinelState = {
  enabled: false,
  voiceEnabled: true,
  keepAwake: true,
  lastCheckedLat: null,
  lastCheckedLng: null,
  lastCheckedAt: null,
  lastLocationLabel: '',
  lastAlertLevel: null,
  lastPeakLevel: null,
  lastHeadline: '',
  lastGustKmh: 0,
  lastEventMessage: '',
  lastEventAt: null,
  watchedDestinations: []
};

export function normalizeRouteLocationKey(label: string): string {
  return normalizeWeatherLocationSlug(label);
}

export function buildRouteAlertKey(
  locationLabel: string,
  level: WeatherAlarmLevel,
  lat?: number | null,
  lon?: number | null
): string {
  return buildCanonicalWeatherAlertKey({ level, locationLabel, lat, lon });
}

export function loadRouteSentinelState(): RouteSentinelState {
  if (typeof window === 'undefined') return DEFAULT_ROUTE_SENTINEL_STATE;
  try {
    const raw = localStorage.getItem(ROUTE_SENTINEL_STORAGE_KEY);
    if (!raw) return DEFAULT_ROUTE_SENTINEL_STATE;
    const parsed = JSON.parse(raw) as Partial<RouteSentinelState>;
    return {
      ...DEFAULT_ROUTE_SENTINEL_STATE,
      ...parsed,
      watchedDestinations: Array.isArray(parsed.watchedDestinations)
        ? parsed.watchedDestinations.slice(0, MAX_WATCHED_DESTINATIONS)
        : []
    };
  } catch {
    return DEFAULT_ROUTE_SENTINEL_STATE;
  }
}

export function saveRouteSentinelState(next: RouteSentinelState): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(ROUTE_SENTINEL_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(ROUTE_SENTINEL_EVENT, { detail: next }));
  } catch {
    // ignore storage errors
  }
}

export function updateRouteSentinelState(
  updater: (prev: RouteSentinelState) => RouteSentinelState
): RouteSentinelState {
  const next = updater(loadRouteSentinelState());
  saveRouteSentinelState(next);
  return next;
}

export async function enableRouteSentinelWithPermission(): Promise<RouteSentinelState> {
  if (getPushPermissionState() === 'default') {
    await requestPushPermission().catch(() => false);
  }
  return updateRouteSentinelState((prev) => ({
    ...prev,
    enabled: true
  }));
}

export function disableRouteSentinel(): RouteSentinelState {
  stopRouteSentinelVoice();
  return updateRouteSentinelState((prev) => ({
    ...prev,
    enabled: false
  }));
}

export function stopRouteSentinelVoice(): void {
  if (delayedVoiceTimer !== null) {
    clearTimeout(delayedVoiceTimer);
    delayedVoiceTimer = null;
  }
  stopVoiceAssistant();
}

export function addWatchedDestination(dest: {
  label: string;
  locality?: string;
  province?: string;
  lat: number;
  lng: number;
  lastLevel?: RouteAlertLevel;
  lastPeakLevel?: RouteAlertLevel;
  lastHeadline?: string;
  lastGustKmh?: number;
}): RouteSentinelState {
  const slug =
    normalizeRouteLocationKey(dest.locality || dest.label) ||
    `${dest.lat.toFixed(2)}-${dest.lng.toFixed(2)}`;
  return updateRouteSentinelState((prev) => {
    const existing = prev.watchedDestinations.filter((d) => d.id !== slug);
    const entry: WatchedDestination = {
      id: slug,
      label: dest.label,
      locality: dest.locality,
      province: dest.province,
      lat: dest.lat,
      lng: dest.lng,
      lastLevel: dest.lastLevel,
      lastPeakLevel: dest.lastPeakLevel ?? dest.lastLevel,
      lastHeadline: dest.lastHeadline,
      lastGustKmh: dest.lastGustKmh,
      lastCheckedAt: dest.lastLevel ? Date.now() : undefined
    };
    return {
      ...prev,
      watchedDestinations: [entry, ...existing].slice(0, MAX_WATCHED_DESTINATIONS)
    };
  });
}

export function removeWatchedDestination(id: string): RouteSentinelState {
  return updateRouteSentinelState((prev) => ({
    ...prev,
    watchedDestinations: prev.watchedDestinations.filter((d) => d.id !== id)
  }));
}

export function shouldCheckRouteForCoords(
  state: RouteSentinelState,
  coords: Coordinates,
  nowMs = Date.now(),
  minGapOverrideMs?: number
): boolean {
  if (!state.enabled) return false;
  if (state.lastCheckedAt === null || state.lastCheckedLat === null || state.lastCheckedLng === null) {
    return true;
  }
  const elapsedMs = nowMs - state.lastCheckedAt;
  if (typeof minGapOverrideMs === 'number' && elapsedMs >= minGapOverrideMs) {
    return true;
  }
  if (elapsedMs >= ROUTE_POLL_INTERVAL_MS) {
    return true;
  }
  const movedKm = calculateDistanceKm(
    state.lastCheckedLat,
    state.lastCheckedLng,
    coords.lat,
    coords.lng
  );
  return movedKm >= ROUTE_DISTANCE_TRIGGER_KM && elapsedMs >= 60 * 1000;
}

function getLevelDisplayName(level: WeatherAlarmLevel): string {
  switch (level) {
    case 'roja':
      return 'Alerta Roja';
    case 'naranja':
      return 'Alerta Naranja';
    case 'amarilla':
      return 'Alerta Amarilla';
  }
}

function getRouteLevelRank(level?: RouteAlertLevel | null): number {
  if (!level || level === 'verde') return 0;
  return WEATHER_ALARM_LEVEL_RANK[level];
}

function cleanHeadlineForSpeech(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\([^)]*\)/g, '')
    .replace(/^alerta\s+(roja|naranja|amarilla)\s*[·-]\s*/i, '')
    .replace(/^ALERTA\s+(ROJA|NARANJA|AMARILLA)\s+POR\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildRouteVoiceScript(params: {
  locationLabel: string;
  level: WeatherAlarmLevel;
  headline?: string;
  isDestination?: boolean;
  isUpcomingRed?: boolean;
  gustKmh?: number;
}): string {
  const levelName = getLevelDisplayName(params.level);
  const cause = cleanHeadlineForSpeech(params.headline);
  const causePhrase = cause ? ` por ${cause.toLowerCase()}` : '';
  const intro = params.isDestination
    ? `Atención sobre tu destino en seguimiento: ${params.locationLabel}.`
    : `Atención en tu ubicación actual por GPS: ${params.locationLabel}.`;
  const timingPhrase = params.isUpcomingRed
    ? ' Se prevé Alerta Roja oficial del Servicio Meteorológico Nacional para hoy'
    : ` Rige ${levelName} oficial del Servicio Meteorológico Nacional`;
  const gustPhrase =
    typeof params.gustKmh === 'number' && params.gustKmh > 60
      ? ` Además se registran ráfagas de ${Math.round(params.gustKmh)} kilómetros por hora.`
      : '';
  const advice =
    params.level === 'roja'
      ? ' Buscá resguardo seguro y evitá continuar circulando.'
      : params.level === 'naranja'
        ? ' Circulá con máxima precaución y revisá el estado del camino.'
        : ' Mantené precaución al conducir.';
  return `${intro}${timingPhrase}${causePhrase}.${gustPhrase}${advice}`;
}

function readPersistentCooldownMap(
  storageKey: string,
  memMap: Map<string, number>,
  cooldownMs: number
): Map<string, number> {
  const now = Date.now();
  const merged = new Map<string, number>();
  memMap.forEach((ts, k) => {
    if (now - ts < cooldownMs) merged.set(k, ts);
  });
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object') {
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v) && now - v < cooldownMs) {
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

function recordPersistentCooldown(
  storageKey: string,
  memMap: Map<string, number>,
  cooldownMs: number,
  key: string
): void {
  const now = Date.now();
  memMap.set(key, now);
  try {
    const map = readPersistentCooldownMap(storageKey, memMap, cooldownMs);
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

function canFireVoice(key: string): boolean {
  return !readPersistentCooldownMap(VOICE_COOLDOWN_KEY, memVoiceTimestamps, VOICE_COOLDOWN_MS).has(key);
}

function markVoiceFired(key: string): void {
  recordPersistentCooldown(VOICE_COOLDOWN_KEY, memVoiceTimestamps, VOICE_COOLDOWN_MS, key);
}

function canFireGust(key: string): boolean {
  return !readPersistentCooldownMap(GUST_COOLDOWN_KEY, memGustTimestamps, GUST_COOLDOWN_MS).has(key);
}

function markGustFired(key: string): void {
  recordPersistentCooldown(GUST_COOLDOWN_KEY, memGustTimestamps, GUST_COOLDOWN_MS, key);
}

function scheduleHandsFreeVoice(text: string, delayMs: number): void {
  if (delayedVoiceTimer !== null) {
    clearTimeout(delayedVoiceTimer);
    delayedVoiceTimer = null;
  }
  delayedVoiceTimer = setTimeout(() => {
    delayedVoiceTimer = null;
    void speakNaturalSpanish(text, 0.94, undefined, undefined, undefined, 'route_sentinel');
  }, delayMs);
}

function dispatchAlertFromReport(params: {
  report: LiveWeatherReport;
  locationLabel: string;
  lat?: number | null;
  lon?: number | null;
  voiceEnabled: boolean;
  isDestination: boolean;
  previousLevel?: RouteAlertLevel | null;
  previousPeakLevel?: RouteAlertLevel | null;
}): string | null {
  const {
    report,
    locationLabel,
    lat,
    lon,
    voiceEnabled,
    isDestination,
    previousLevel,
    previousPeakLevel
  } = params;
  if (!report.isLive) return null;

  const isOfficialSmn = Boolean(
    report.smnOfficialStatus?.matched &&
      (report.smnOfficialStatus.level === report.alertLevel ||
        report.smnOfficialStatus.todayPeakLevel === report.alertLevel ||
        report.smnOfficialStatus.todayPeakLevel === 'roja')
  );

  const gustAdvisory = report.windGustAdvisory;
  const gustActive = Boolean(gustAdvisory?.active && gustAdvisory.gustKmh > 60);
  const extremeTemp = report.smnOfficialStatus?.extremeTempAlert;
  const hasExtremeTempRed = extremeTemp?.level === 'roja';

  // Critical safety rule: if SMN forecasts Alerta Roja later today (storms/wind)
  // OR an active Alerta Roja by Extreme Heat/Cold (SAT-TE), elevate to urgent Roja!
  const hasUpcomingRed =
    isOfficialSmn &&
    report.alertLevel !== 'roja' &&
    report.smnOfficialStatus?.todayPeakLevel === 'roja';

  const effectiveLevel: RouteAlertLevel =
    hasUpcomingRed || hasExtremeTempRed ? 'roja' : report.alertLevel;

  if (effectiveLevel !== 'verde' && (isOfficialSmn || hasExtremeTempRed)) {
    const level = effectiveLevel as WeatherAlarmLevel;
    const isEscalation =
      getRouteLevelRank(effectiveLevel) >
      Math.max(getRouteLevelRank(previousLevel), getRouteLevelRank(previousPeakLevel));
    const alertKey = buildRouteAlertKey(locationLabel, level, lat, lon);
    const headline =
      hasExtremeTempRed && report.alertLevel !== 'roja'
        ? extremeTemp!.headline
        : report.smnOfficialStatus?.headline || report.alertTitle;
    const soundAllowed = isWeatherAlarmEnabled();

    let alarmPlayed = false;
    // Escalations (especially to Alerta Roja) always sound immediately if not yet fired for this exact zone+level
    if (soundAllowed && (isEscalation || !hasPlayedWeatherAlarmForKey(alertKey))) {
      markWeatherAlarmPlayedForKey(alertKey);
      alarmPlayed = playWeatherAlarm(level, { isAutoTrigger: true });
    }

    if (
      getPushPermissionState() === 'granted' &&
      (isEscalation || !hasSentWeatherNoticeForKey(alertKey))
    ) {
      markWeatherNoticeSentForKey(alertKey);
      void sendWeatherPhoneNotification({
        level,
        locationLabel: isDestination ? `Destino: ${locationLabel}` : locationLabel,
        lat,
        lon,
        alertTitle: hasExtremeTempRed && report.alertLevel !== 'roja'
          ? `ALERTA ROJA · ${extremeTemp!.type === 'frio' ? 'FRÍO' : 'CALOR'} EXTREMO SMN`
          : hasUpcomingRed
            ? 'ALERTA ROJA PREVISTA HOY · SMN'
            : report.alertTitle,
        alertDetail: headline,
        isTraveler: true,
        askPermissionIfNeeded: false
      });
    }

    const voiceKey = `route-voice|${alertKey}`;
    if (voiceEnabled && (isEscalation || canFireVoice(voiceKey))) {
      markVoiceFired(voiceKey);
      const script = buildRouteVoiceScript({
        locationLabel,
        level,
        headline,
        isDestination,
        isUpcomingRed: hasUpcomingRed && !hasExtremeTempRed,
        gustKmh: gustActive ? gustAdvisory?.gustKmh : undefined
      });
      const delayMs = alarmPlayed
        ? level === 'roja'
          ? 4300
          : level === 'naranja'
            ? 2900
            : 1800
        : 150;
      scheduleHandsFreeVoice(script, delayMs);
    }

    if (hasExtremeTempRed && report.alertLevel !== 'roja') {
      return `ALERTA ROJA por ${extremeTemp!.type === 'frio' ? 'Frío' : 'Calor'} Extremo en ${locationLabel}`;
    }
    if (hasUpcomingRed) {
      return `ALERTA ROJA prevista hoy en ${locationLabel}`;
    }
    const changedVerb =
      previousLevel && previousLevel !== level
        ? `Cambió a ${getLevelDisplayName(level)}`
        : `${getLevelDisplayName(level)} activa`;
    return `${changedVerb} en ${locationLabel}`;
  }

  // Wind gust advisory (> 60 km/h) when official SMN color is still verde:
  // NEVER play the official SMN Amarilla siren on a Verde city (avoid false alarm confusion).
  // Provide calm hands-free voice guidance + status message only.
  if (!isDestination && gustActive && gustAdvisory) {
    const gustKey = `gust|${buildRouteAlertKey(locationLabel, 'amarilla', lat, lon)}`;
    if (canFireGust(gustKey)) {
      markGustFired(gustKey);
      if (voiceEnabled) {
        const gustScript = `Aviso preventivo de viento en ${locationLabel}: se registran ráfagas de ${gustAdvisory.gustKmh} kilómetros por hora, sin alerta oficial del Servicio Meteorológico Nacional. Circulá con precaución.`;
        scheduleHandsFreeVoice(gustScript, 150);
      }
      return `Ráfagas de ${gustAdvisory.gustKmh} km/h (SMN Verde) en ${locationLabel}`;
    }
  }

  return null;
}

let activeCheckInFlight = false;

export async function runRouteSentinelCheck(params: {
  coords: Coordinates | null;
  placeLabel?: string;
  locality?: string;
  province?: string;
  force?: boolean;
  isInitialActivation?: boolean;
  minGapOverrideMs?: number;
}): Promise<RouteSentinelState> {
  const current = loadRouteSentinelState();
  if (!current.enabled || activeCheckInFlight) return current;

  activeCheckInFlight = true;
  try {
    let nextState = current;
    const now = Date.now();

    // 1. Check real GPS corridor when available
    if (
      params.coords &&
      (params.force || shouldCheckRouteForCoords(current, params.coords, now, params.minGapOverrideMs))
    ) {
      const target = {
        lat: params.coords.lat,
        lng: params.coords.lng,
        label: params.placeLabel,
        locality: params.locality,
        province: params.province,
        source: 'gps' as const
      };
      const report = await getLiveWeatherReport(Boolean(params.force), target);
      if (report.isLive) {
        const label =
          params.locality ||
          report.locationLabel ||
          params.placeLabel ||
          'Ubicación actual';
        const peakLevel = (report.smnOfficialStatus?.todayPeakLevel ??
          report.alertLevel) as RouteAlertLevel;
        const isRedRightNowOrToday =
          report.alertLevel === 'roja' || peakLevel === 'roja';

        // On initial activation, seed baseline silently (unless Alerta Roja!) so it never double-blasts
        // right after WeatherAlertCard already alerted the subscriber for the same home locality.
        const eventMsg =
          params.isInitialActivation && !isRedRightNowOrToday
            ? null
            : dispatchAlertFromReport({
                report,
                locationLabel: label,
                lat: report.targetLat ?? params.coords.lat,
                lon: report.targetLon ?? params.coords.lng,
                voiceEnabled: current.voiceEnabled,
                isDestination: false,
                previousLevel: current.lastAlertLevel,
                previousPeakLevel: current.lastPeakLevel
              });

        const currentGustActive = Boolean(
          report.windGustAdvisory?.active && report.windGustAdvisory.gustKmh > 60
        );
        const clearedPreviousGpsAlert =
          !eventMsg &&
          report.alertLevel === 'verde' &&
          peakLevel === 'verde' &&
          !currentGustActive &&
          (current.lastAlertLevel !== 'verde' ||
            (Boolean(current.lastEventMessage) &&
              normalizeRouteLocationKey(current.lastEventMessage).includes(
                normalizeRouteLocationKey(label)
              ) &&
              /alerta\s+(roja|naranja|amarilla)/i.test(current.lastEventMessage)));

        const nextEventMsg =
          eventMsg ||
          (clearedPreviousGpsAlert ? `Sin alertas vigentes en ${label} (SMN Verde)` : null);

        nextState = updateRouteSentinelState((prev) => ({
          ...prev,
          lastCheckedLat: params.coords!.lat,
          lastCheckedLng: params.coords!.lng,
          lastCheckedAt: Date.now(),
          lastLocationLabel: label,
          lastAlertLevel: report.alertLevel,
          lastPeakLevel: peakLevel,
          lastHeadline: report.smnOfficialStatus?.headline || '',
          lastGustKmh: Math.round(report.windGusts || 0),
          lastEventMessage: nextEventMsg || prev.lastEventMessage,
          lastEventAt: nextEventMsg ? Date.now() : prev.lastEventAt
        }));
      }
    }

    // 2. Check up to 3 watched planned destinations (at most every 15 min unless forced)
    const destsToCheck = nextState.watchedDestinations.filter(
      (d) => params.force || !d.lastCheckedAt || now - d.lastCheckedAt >= ROUTE_POLL_INTERVAL_MS
    );

    for (const dest of destsToCheck) {
      const report = await getLiveWeatherReport(Boolean(params.force), {
        lat: dest.lat,
        lng: dest.lng,
        label: dest.label,
        locality: dest.locality,
        province: dest.province,
        source: 'traveler'
      });
      if (!report.isLive) continue;

      const label = dest.locality || dest.label;
      const peakLevel = (report.smnOfficialStatus?.todayPeakLevel ??
        report.alertLevel) as RouteAlertLevel;
      const hasAlertChange =
        (report.alertLevel !== 'verde' && report.alertLevel !== dest.lastLevel) ||
        (peakLevel === 'roja' && dest.lastPeakLevel !== 'roja');

      const eventMsg = hasAlertChange
        ? dispatchAlertFromReport({
            report,
            locationLabel: label,
            lat: report.targetLat ?? dest.lat,
            lon: report.targetLon ?? dest.lng,
            voiceEnabled: nextState.voiceEnabled,
            isDestination: true,
            previousLevel: dest.lastLevel,
            previousPeakLevel: dest.lastPeakLevel
          })
        : report.alertLevel === 'verde' &&
            peakLevel === 'verde' &&
            dest.lastLevel &&
            dest.lastLevel !== 'verde'
          ? `${label} volvió a SMN Verde`
          : null;

      nextState = updateRouteSentinelState((prev) => ({
        ...prev,
        watchedDestinations: prev.watchedDestinations.map((item) =>
          item.id === dest.id
            ? {
                ...item,
                lastLevel: report.alertLevel,
                lastPeakLevel: peakLevel,
                lastHeadline: report.smnOfficialStatus?.headline || '',
                lastGustKmh: Math.round(report.windGusts || 0),
                lastCheckedAt: Date.now()
              }
            : item
        ),
        lastEventMessage: eventMsg || prev.lastEventMessage,
        lastEventAt: eventMsg ? Date.now() : prev.lastEventAt
      }));
    }

    return nextState;
  } catch {
    return loadRouteSentinelState();
  } finally {
    activeCheckInFlight = false;
  }
}

export async function runRouteSentinelTest(
  locationLabel?: string,
  consultedPlaceLabel?: string
): Promise<void> {
  const state = loadRouteSentinelState();
  const samplePlace = locationLabel || state.lastLocationLabel || 'tu ubicación actual';
  const played = playWeatherAlarm('amarilla');
  const differsFromGps = Boolean(
    consultedPlaceLabel &&
      samplePlace &&
      normalizeRouteLocationKey(consultedPlaceLabel) !== normalizeRouteLocationKey(samplePlace)
  );
  if (getPushPermissionState() === 'granted') {
    void sendWeatherPhoneNotification({
      level: 'amarilla',
      locationLabel: samplePlace,
      alertTitle: 'Prueba de Copiloto de Ruta',
      alertDetail: differsFromGps
        ? `Tu GPS real está en ${samplePlace}. Para seguir a ${consultedPlaceLabel}, tocá "Vigilar ${consultedPlaceLabel}".`
        : 'Así te avisará Vortex ID al ingresar a una zona con alerta oficial del SMN.',
      isTraveler: true,
      askPermissionIfNeeded: false
    });
  }
  if (state.voiceEnabled) {
    const script = differsFromGps
      ? `Prueba de Copiloto de Ruta. Tu ubicación real por GPS es ${samplePlace}. Actualmente estás consultando ${consultedPlaceLabel}. Si querés recibir avisos también de ${consultedPlaceLabel}, tocá el botón Vigilar.`
      : `Prueba de Copiloto de Ruta activa en ${samplePlace}. Cuando ingreses a una localidad o provincia con alerta oficial del Servicio Meteorológico Nacional, te voy a avisar por tono, notificación y voz.`;
    scheduleHandsFreeVoice(script, played ? 1800 : 150);
  }
}

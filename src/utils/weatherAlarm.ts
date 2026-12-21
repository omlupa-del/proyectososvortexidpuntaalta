/**
 * Offline-ready Web Audio API weather alert siren & alarm synthesizer
 * calibrated to Argentina SMN alert severity (Amarilla, Naranja, Roja).
 * Zero external audio files required — works reliably even offline.
 */

export type WeatherAlarmLevel = 'amarilla' | 'naranja' | 'roja';

const ALARM_ENABLED_KEY = 'vortex_weather_alarm_enabled_v1';
const ALARM_PLAYED_SESSION_KEY = 'vortex_weather_alarm_played_v1';

let activeCtx: AudioContext | null = null;
let activeStopTimer: ReturnType<typeof setTimeout> | null = null;
let activeSessionId = 0;

function getAudioContextClass(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

export function isWeatherAlarmEnabled(): boolean {
  try {
    const raw = localStorage.getItem(ALARM_ENABLED_KEY);
    // Enabled by default so subscribers receive audible warnings during active alerts
    return raw === null ? true : raw === '1';
  } catch {
    return true;
  }
}

export function setWeatherAlarmEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(ALARM_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function hasPlayedWeatherAlarmForKey(key: string): boolean {
  try {
    return sessionStorage.getItem(ALARM_PLAYED_SESSION_KEY) === key;
  } catch {
    return false;
  }
}

export function markWeatherAlarmPlayedForKey(key: string): void {
  try {
    sessionStorage.setItem(ALARM_PLAYED_SESSION_KEY, key);
  } catch {
    // ignore storage errors
  }
}

export function stopWeatherAlarm(): void {
  activeSessionId++;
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
 * Returns `true` if audio started (or `false` if blocked by browser autoplay policy).
 */
export function playWeatherAlarm(
  level: WeatherAlarmLevel,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
  }
): boolean {
  const AudioCtx = getAudioContextClass();
  if (!AudioCtx) {
    callbacks?.onEnd?.();
    return false;
  }

  stopWeatherAlarm();
  const sessionId = activeSessionId;

  let ctx: AudioContext;
  try {
    ctx = new AudioCtx();
    activeCtx = ctx;
  } catch {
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
      // Calm, unmistakable 2-chime caution tone (520 -> 660 Hz)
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
      // Urgent 3-pulse alternating dual-tone siren (640 <-> 920 Hz)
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
      // Alerta Roja: sweeping Civil Defense emergency siren (3 distinct cycles)
      totalDurationSec = 4.05;
      const oscMain = ctx.createOscillator();
      const oscHarmonic = ctx.createOscillator();
      oscMain.type = 'sawtooth';
      oscHarmonic.type = 'triangle';

      // Soft lowpass filter keeps siren piercing & clear without harsh digital clipping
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
    // Return false immediately only if we couldn't verify running state synchronously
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
      return 'Aviso sonoro (Alerta Amarilla)';
    case 'naranja':
      return 'Alarma sonora (Alerta Naranja)';
    case 'roja':
      return 'Sirena de emergencia (Alerta Roja)';
  }
}

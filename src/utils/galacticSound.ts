/**
 * Galactic Cosmic Sound Synthesizer for Daily Medication Reminders
 * Pure Web Audio API (zero external audio files, works offline & in PWA).
 */

const STORAGE_KEY_MED_SOUND = 'vortex_med_galactic_sound_v1';

export const GALACTIC_SOUND_DURATION_MS = 2200;

let sharedAudioCtx: AudioContext | null = null;
let unlockListenersAttached = false;
let activePlaybackUntil = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

/**
 * Unlocks/resumes the shared AudioContext during a user gesture so scheduled
 * medication alarms firing later from timers can play audibly.
 */
export function unlockGalacticAudio(): void {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // Ignore autoplay restriction errors until next gesture
  }
}

export function attachGalacticAudioUnlock(): () => void {
  if (typeof window === 'undefined' || unlockListenersAttached) return () => {};
  unlockListenersAttached = true;

  const onGesture = () => {
    unlockGalacticAudio();
  };

  window.addEventListener('pointerdown', onGesture, { passive: true });
  window.addEventListener('touchstart', onGesture, { passive: true });
  window.addEventListener('keydown', onGesture, { passive: true });

  return () => {
    unlockListenersAttached = false;
    window.removeEventListener('pointerdown', onGesture);
    window.removeEventListener('touchstart', onGesture);
    window.removeEventListener('keydown', onGesture);
  };
}

export function isGalacticMedSoundEnabled(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(STORAGE_KEY_MED_SOUND) !== 'muted';
  } catch {
    return true;
  }
}

export function setGalacticMedSoundEnabled(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY_MED_SOUND, enabled ? 'enabled' : 'muted');
  } catch {}
}

export function isGalacticSoundPlaying(): boolean {
  return Date.now() < activePlaybackUntil;
}

/**
 * Plays a futuristic, polyphonic galactic space chime with cosmic shimmer pad,
 * crystalline lydian arpeggio, and spatial echo delay.
 * Returns true if playback started, false if muted or already playing (prevents overlap).
 */
export function playGalacticMedicationSound(forcePlay: boolean = false): boolean {
  if (typeof window === 'undefined') return false;
  if (!forcePlay && !isGalacticMedSoundEnabled()) return false;

  const nowMs = Date.now();
  if (nowMs < activePlaybackUntil) {
    return false;
  }
  activePlaybackUntil = nowMs + GALACTIC_SOUND_DURATION_MS;

  try {
    if (navigator.vibrate) {
      navigator.vibrate([70, 45, 90, 45, 160]);
    }
  } catch {}

  try {
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }

    const now = ctx.currentTime + 0.02;

    // Master output + soft limiter/bus
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.85, now);
    masterGain.connect(ctx.destination);

    // Spatial cosmic echo delay network
    const delay = ctx.createDelay(1.0);
    delay.delayTime.setValueAtTime(0.24, now);
    const feedback = ctx.createGain();
    feedback.gain.setValueAtTime(0.34, now);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(2400, now);

    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(masterGain);

    // 1. Warm Cosmic Nebula Pad Sweep (detuned dual oscillators through sweeping filter)
    const padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.Q.setValueAtTime(3.2, now);
    padFilter.frequency.setValueAtTime(280, now);
    padFilter.frequency.exponentialRampToValueAtTime(1950, now + 0.55);
    padFilter.frequency.exponentialRampToValueAtTime(420, now + 2.0);

    const padGain = ctx.createGain();
    padGain.gain.setValueAtTime(0.001, now);
    padGain.gain.linearRampToValueAtTime(0.11, now + 0.22);
    padGain.gain.exponentialRampToValueAtTime(0.001, now + 2.05);

    padFilter.connect(padGain);
    padGain.connect(masterGain);
    padGain.connect(delay);

    const padFreqs = [261.63, 263.1, 392.0]; // C4 detuned + G4 fifth
    for (let i = 0; i < padFreqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = i === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(padFreqs[i], now);
      osc.connect(padFilter);
      osc.start(now);
      osc.stop(now + 2.1);
    }

    // 2. Crystalline Galactic Arpeggio (C5 -> G5 -> D6 -> E6 -> B6 cosmic chord)
    const notes = [
      { freq: 523.25, offset: 0.0, dur: 0.55, vol: 0.19 }, // C5
      { freq: 783.99, offset: 0.1, dur: 0.55, vol: 0.18 }, // G5
      { freq: 1174.66, offset: 0.2, dur: 0.65, vol: 0.16 }, // D6
      { freq: 1318.51, offset: 0.31, dur: 0.75, vol: 0.17 }, // E6
      { freq: 1975.53, offset: 0.43, dur: 1.05, vol: 0.15 } // B6 (ethereal peak)
    ];

    for (const note of notes) {
      const start = now + note.offset;

      // Fundamental sine bell
      const osc = ctx.createOscillator();
      const noteGain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, start);
      // Subtle sci-fi pitch glide on entry
      osc.frequency.exponentialRampToValueAtTime(note.freq * 1.006, start + 0.06);
      osc.frequency.exponentialRampToValueAtTime(note.freq, start + 0.18);

      noteGain.gain.setValueAtTime(0.001, start);
      noteGain.gain.linearRampToValueAtTime(note.vol, start + 0.018);
      noteGain.gain.exponentialRampToValueAtTime(0.0008, start + note.dur);

      osc.connect(noteGain);
      noteGain.connect(masterGain);
      noteGain.connect(delay);

      osc.start(start);
      osc.stop(start + note.dur + 0.05);

      // Harmonic starlight overtone (octave shimmer)
      const shimmer = ctx.createOscillator();
      const shimmerGain = ctx.createGain();
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(note.freq * 2, start);

      shimmerGain.gain.setValueAtTime(0.0005, start);
      shimmerGain.gain.linearRampToValueAtTime(note.vol * 0.22, start + 0.02);
      shimmerGain.gain.exponentialRampToValueAtTime(0.0005, start + note.dur * 0.65);

      shimmer.connect(shimmerGain);
      shimmerGain.connect(delay);

      shimmer.start(start);
      shimmer.stop(start + note.dur * 0.7);
    }

    // 3. Final Holographic Warp Resolve Pulse at 0.75s
    const warpOsc = ctx.createOscillator();
    const warpGain = ctx.createGain();
    warpOsc.type = 'sine';
    warpOsc.frequency.setValueAtTime(880, now + 0.72);
    warpOsc.frequency.exponentialRampToValueAtTime(1567.98, now + 1.15);

    warpGain.gain.setValueAtTime(0.0008, now + 0.72);
    warpGain.gain.linearRampToValueAtTime(0.075, now + 0.85);
    warpGain.gain.exponentialRampToValueAtTime(0.0006, now + 1.55);

    warpOsc.connect(warpGain);
    warpGain.connect(masterGain);
    warpGain.connect(delay);

    warpOsc.start(now + 0.72);
    warpOsc.stop(now + 1.6);
    return true;
  } catch {
    activePlaybackUntil = 0;
    return false;
  }
}

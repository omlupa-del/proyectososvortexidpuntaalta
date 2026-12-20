/**
 * Warm, human-paced Welcome Voice experience for Vortex ID Punta Alta.
 * Uses the best available neural/natural Spanish voice with phonetic pronunciation
 * ("Vórtex ai dí", "cu erre"), gentle breathing pauses between sentences, and zero double-chimes.
 */

import { welcomeMusic } from './welcomeMusic';
import { getBestSpanishVoice, sanitizeTextForSpeech } from './voiceAssistant';
import { HOLIDAY_SEASON_ACTIVE, HOLIDAY_VOICE_WISH } from './holidayTheme';

export type WelcomeContext = 'default' | 'scan' | 'installed' | 'data_saved';

export const WELCOME_MESSAGE_TEXT =
  '¡Hola! Qué alegría darte la bienvenida a Vortex ID. Gracias de corazón por elegirnos y confiar en nosotros para cuidar lo más valioso: tu vida y la de quienes más querés. A partir de hoy llevás siempre con vos tu ficha médica, tu credencial QR y tus contactos de emergencia, disponibles incluso sin conexión a internet. Y cuando tengas señal, tenés a mano las farmacias de turno en Punta Alta. ¡Gracias por ser parte de nuestra comunidad!';

export function buildWelcomeMessage(
  userName?: string,
  context: WelcomeContext = 'default',
  options?: { includeHoliday?: boolean }
): string {
  const cleanName = (userName || '').trim().split(/\s+/)[0];
  const greeting = cleanName ? `¡Hola, ${cleanName}!` : '¡Hola!';

  const includeHoliday = options?.includeHoliday !== false;
  const holidaySuffix =
    HOLIDAY_SEASON_ACTIVE && includeHoliday ? ` ${HOLIDAY_VOICE_WISH}` : '';

  if (context === 'data_saved') {
    return `${greeting} Qué excelente noticia. Tu ficha médica en Vortex ID ya quedó guardada, protegida y lista para acompañarte en todo momento, incluso sin conexión a internet. Ya podés descargar tu credencial QR y llevar tu respaldo siempre con vos. ¡Gracias de corazón por confiar en nosotros!${holidaySuffix}`;
  }

  if (context === 'installed') {
    return `${greeting} Gracias por descargar Vortex ID y sumarte a nuestra comunidad. Qué bueno tenerte acá. Desde ahora llevás siempre con vos tu ficha médica, tu credencial QR y tus contactos de emergencia, disponibles incluso sin conexión a internet. Y cuando tengas señal, tenés a mano las farmacias de turno en Punta Alta. ¡Estamos para cuidarte!${holidaySuffix}`;
  }

  if (cleanName) {
    return `${greeting} Qué alegría darte la bienvenida a Vortex ID. Gracias de corazón por elegirnos y confiar en nosotros para cuidar lo más valioso: tu vida y la de quienes más querés. A partir de hoy llevás siempre con vos tu ficha médica, tu credencial QR y tus contactos de emergencia, disponibles incluso sin conexión a internet. Y cuando tengas señal, tenés a mano las farmacias de turno en Punta Alta. ¡Gracias por ser parte de nuestra comunidad!${holidaySuffix}`;
  }

  return `${WELCOME_MESSAGE_TEXT}${holidaySuffix}`;
}

/**
 * Play a soft, welcoming harmonic chime using Web Audio API.
 */
export function playWelcomeChime(): void {
  try {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;

    // Gentle warm major-7th style arpeggio (C5 - E5 - G5 - B5)
    const notes = [523.25, 659.25, 783.99, 987.77];
    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + index * 0.09);

      gain.gain.setValueAtTime(0, now + index * 0.09);
      gain.gain.linearRampToValueAtTime(0.11, now + index * 0.09 + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + index * 0.09 + 0.58);

      osc.connect(gain);
      gain.connect(ctx.destination);

      osc.start(now + index * 0.09);
      osc.stop(now + index * 0.09 + 0.62);
    });

    setTimeout(() => {
      try {
        ctx.close();
      } catch {}
    }, 1100);
  } catch {
    // Ignore audio autoplay restrictions
  }
}

let activeWelcomeSessionId = 0;
let activePauseTimer: ReturnType<typeof setTimeout> | null = null;

function splitWelcomeSentences(rawText: string): string[] {
  const phonetic = sanitizeTextForSpeech(rawText);
  if (!phonetic) return [];
  const matches = phonetic.match(/[^.!?]+[.!?]+|[^.!?]+$/g) || [phonetic];
  const rawList = matches
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && /[a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/.test(s));

  // Merge tiny opening exclamations (e.g. "¡Hola!") or short sentences so playback stays fluid
  const merged: string[] = [];
  for (const part of rawList) {
    if (merged.length > 0 && (merged[merged.length - 1].length < 28 || merged[merged.length - 1].length + part.length < 130)) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${part}`;
    } else {
      merged.push(part);
    }
  }
  return merged;
}

function clearWelcomeTimer() {
  if (activePauseTimer !== null) {
    clearTimeout(activePauseTimer);
    activePauseTimer = null;
  }
}

function waitForVoicesBriefly(maxWaitMs = 450): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    const current = window.speechSynthesis.getVoices();
    if (current && current.length > 0) {
      resolve();
      return;
    }

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    const timer = setTimeout(finish, maxWaitMs);
    const prevHandler = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = (ev) => {
      clearTimeout(timer);
      if (typeof prevHandler === 'function') {
        try {
          prevHandler.call(window.speechSynthesis, ev);
        } catch {}
      }
      finish();
    };
  });
}

/**
 * Speak the welcome message with a warm, cordial, human-paced Spanish voice.
 * Applies phonetic pronunciation for "Vórtex ai dí" and "cu erre", and chunks
 * sentences with natural breathing pauses so Chrome/Android never rush or cut off.
 */
export function speakWelcomeGreeting(
  onStart?: () => void,
  onEnd?: () => void,
  userName?: string,
  context: WelcomeContext = 'default',
  options?: { withChime?: boolean }
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return false;
  }

  try {
    stopWelcomeGreeting();
    const sessionId = ++activeWelcomeSessionId;

    const sentences = splitWelcomeSentences(buildWelcomeMessage(userName, context));
    if (sentences.length === 0) {
      onEnd?.();
      return false;
    }

    if (options?.withChime) {
      playWelcomeChime();
    }

    const startQueue = () => {
      if (sessionId !== activeWelcomeSessionId) return;

      const voice = getBestSpanishVoice();
      const targetLang = voice?.lang || 'es-AR';
      let index = 0;

      const speakNext = () => {
        if (sessionId !== activeWelcomeSessionId) return;

        if (index >= sentences.length) {
          welcomeMusic.setDucked(false);
          onEnd?.();
          return;
        }

        const chunk = sentences[index++];
        try {
          const utterance = new SpeechSynthesisUtterance(chunk);
          utterance.lang = targetLang;
          // Fluid, warm conversational pace: natural energy without dragging or rushing
          utterance.rate = 1.06;
          utterance.pitch = 1.0;
          utterance.volume = 1.0;
          if (voice) {
            utterance.voice = voice;
          }

          utterance.onstart = () => {
            if (sessionId !== activeWelcomeSessionId) return;
            welcomeMusic.setDucked(true);
            if (index === 1) {
              onStart?.();
            }
          };

          utterance.onend = () => {
            if (sessionId !== activeWelcomeSessionId) return;
            // Tight, natural flow between sentences (avoids robotic long gaps)
            const pauseMs = chunk.endsWith('!') ? 90 : 50;
            activePauseTimer = setTimeout(speakNext, pauseMs);
          };

          utterance.onerror = (ev) => {
            if (sessionId !== activeWelcomeSessionId) return;
            if (ev.error === 'canceled' || ev.error === 'interrupted') {
              return;
            }
            activePauseTimer = setTimeout(speakNext, 60);
          };

          window.speechSynthesis.speak(utterance);
        } catch {
          welcomeMusic.setDucked(false);
          onEnd?.();
        }
      };

      speakNext();
    };

    const delayMs = options?.withChime ? 520 : 0;
    const readyPromise = waitForVoicesBriefly(delayMs > 0 ? 480 : 320);
    if (delayMs > 0) {
      activePauseTimer = setTimeout(() => {
        void readyPromise.then(startQueue);
      }, delayMs);
    } else {
      void readyPromise.then(startQueue);
    }

    return true;
  } catch {
    welcomeMusic.setDucked(false);
    return false;
  }
}

/**
 * Stop any active welcome speech immediately and clear pending pauses.
 */
export function stopWelcomeGreeting(): void {
  activeWelcomeSessionId++;
  clearWelcomeTimer();
  welcomeMusic.setDucked(false);
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

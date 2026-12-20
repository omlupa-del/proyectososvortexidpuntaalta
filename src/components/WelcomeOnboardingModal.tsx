import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import confetti from 'canvas-confetti';
import {
  Volume2,
  VolumeX,
  Camera,
  HeartPulse,
  KeyRound,
  ArrowRight,
  X,
  Stethoscope,
  ShieldCheck,
  QrCode
} from 'lucide-react';
import {
  buildWelcomeMessage,
  speakWelcomeGreeting,
  stopWelcomeGreeting,
  playWelcomeChime,
  WelcomeContext
} from '../utils/welcomeVoice';
import { welcomeMusic } from '../utils/welcomeMusic';
import { playChirp } from '../utils/callHandler';
import { SystemConfig, formatCurrency } from '../utils/systemConfig';
import {
  HOLIDAY_SEASON_ACTIVE,
  HOLIDAY_GREETING_TITLE,
  HOLIDAY_GREETING_MESSAGE,
  HOLIDAY_BANNER_URL
} from '../utils/holidayTheme';

interface WelcomeOnboardingModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartRegistration: () => void;
  onExplorePharmacies?: () => void;
  onOpenQrModal?: () => void;
  isTriggeredByScan?: boolean;
  welcomeContext?: WelcomeContext;
  systemConfig?: SystemConfig;
  isMembershipUnlocked?: boolean;
  userName?: string;
  hasMedicalData?: boolean;
}

export const WelcomeOnboardingModal: React.FC<WelcomeOnboardingModalProps> = ({
  isOpen,
  onClose,
  onStartRegistration,
  onExplorePharmacies,
  onOpenQrModal,
  isTriggeredByScan = false,
  welcomeContext = 'default',
  systemConfig,
  isMembershipUnlocked = false,
  userName,
  hasMedicalData = false
}) => {
  const [isPlayingVoice, setIsPlayingVoice] = useState<boolean>(false);
  const backdropRef = useRef<HTMLDivElement>(null);

  const effectiveContext: WelcomeContext =
    welcomeContext !== 'default'
      ? welcomeContext
      : isTriggeredByScan
      ? 'scan'
      : 'default';

  const firstName = (userName || '').trim().split(/\s+/)[0];

  // Trigger confetti celebration, pleasant chime and optional voice greeting when opened
  useEffect(() => {
    if (!isOpen) {
      stopWelcomeGreeting();
      welcomeMusic.stop();
      setIsPlayingVoice(false);
      return;
    }

    // Always start scroll cleanly at top on mobile screens
    if (backdropRef.current) {
      backdropRef.current.scrollTop = 0;
    }

    // Ensure background ambient synthesizer never lingers
    welcomeMusic.stop();

    const fireCelebration = () => {
      try {
        confetti({
          particleCount: 70,
          spread: 80,
          origin: { y: 0.55 },
          colors: ['#37c8ff', '#fbbf24', '#1e5bff', '#10b981', '#ffffff']
        });

        setTimeout(() => {
          confetti({
            particleCount: 45,
            angle: 60,
            spread: 55,
            origin: { x: 0.1, y: 0.6 },
            colors: ['#37c8ff', '#fbbf24', '#ef4444']
          });
        }, 250);

        setTimeout(() => {
          confetti({
            particleCount: 45,
            angle: 120,
            spread: 55,
            origin: { x: 0.9, y: 0.6 },
            colors: ['#37c8ff', '#10b981', '#fbbf24']
          });
        }, 450);
      } catch {
        // ignore confetti canvas errors on constrained browsers
      }
    };

    fireCelebration();
    playWelcomeChime();

    const voiceTimer = setTimeout(() => {
      const started = speakWelcomeGreeting(
        () => setIsPlayingVoice(true),
        () => setIsPlayingVoice(false),
        userName,
        effectiveContext,
        { withChime: false }
      );
      if (!started) {
        setIsPlayingVoice(false);
      }
    }, 620);

    return () => {
      clearTimeout(voiceTimer);
      stopWelcomeGreeting();
      welcomeMusic.stop();
    };
  }, [isOpen, userName, effectiveContext]);

  if (!isOpen) return null;

  const handleToggleVoice = () => {
    playChirp('click');
    if (isPlayingVoice) {
      stopWelcomeGreeting();
      setIsPlayingVoice(false);
    } else {
      const started = speakWelcomeGreeting(
        () => setIsPlayingVoice(true),
        () => setIsPlayingVoice(false),
        userName,
        effectiveContext,
        { withChime: true }
      );
      setIsPlayingVoice(started);
    }
  };

  const handlePrimaryAction = () => {
    playChirp('success');
    stopWelcomeGreeting();
    welcomeMusic.stop();
    onClose();
    if ((effectiveContext === 'data_saved' || hasMedicalData) && onOpenQrModal) {
      onOpenQrModal();
    } else {
      onStartRegistration();
    }
  };

  const handlePharmacies = () => {
    playChirp('click');
    stopWelcomeGreeting();
    welcomeMusic.stop();
    onClose();
    if (onExplorePharmacies) {
      onExplorePharmacies();
    }
  };

  const headerKicker =
    effectiveContext === 'data_saved'
      ? 'Ficha médica activada · Punta Alta'
      : effectiveContext === 'installed'
      ? 'Aplicación instalada · Punta Alta'
      : effectiveContext === 'scan'
      ? 'Escaneo verificado · Punta Alta'
      : 'Bienvenida oficial · Punta Alta';

  const heroDescription = buildWelcomeMessage(userName, effectiveContext, { includeHoliday: false });

  const modalNode = (
    <div
      ref={backdropRef}
      className="fixed inset-0 z-[200] overflow-y-auto bg-slate-950/80 dark:bg-black/88 backdrop-blur-sm px-3 pt-[max(16px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))] sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-label="Bienvenida a Vortex ID Punta Alta"
    >
      <div className="relative mx-auto w-full max-w-lg bg-slate-50 dark:bg-[#060d20] border border-sky-300 dark:border-cyan-400/60 rounded-2xl p-4 sm:p-6 shadow-2xl text-slate-900 dark:text-white space-y-3.5 sm:space-y-4">
        {/* Top Header */}
        <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#183160] pb-2.5 sm:pb-3 gap-2">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-[#030917] border border-sky-300 dark:border-cyan-400/70 overflow-hidden shrink-0 shadow-[0_0_16px_rgba(55,200,255,0.22)] isolate">
              <img
                src="/assets/vortex_icon_santa_header.png?v=1"
                alt="Escudo oficial Vortex ID"
                className="w-full h-full object-contain scale-[1.06]"
              />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] sm:text-[11px] font-mono text-sky-700 dark:text-cyan-300 tracking-wider uppercase truncate">
                {headerKicker}
              </div>
              <h2 className="text-xl sm:text-[1.65rem] font-extrabold font-heading tracking-wide text-slate-900 dark:text-white leading-snug truncate">
                VORTEX <span className="text-sky-700 dark:text-[#37c8ff]">ID</span> AUXILIO
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleToggleVoice}
              className={`p-2 rounded-lg border transition-colors ${
                isPlayingVoice
                  ? 'bg-cyan-400 border-cyan-300 text-slate-950'
                  : 'bg-white dark:bg-[#0b1b3e] border-slate-200 dark:border-[#25498a] text-sky-700 dark:text-cyan-300 hover:bg-sky-50 dark:hover:bg-[#122757]'
              }`}
              title={isPlayingVoice ? 'Silenciar voz de bienvenida' : 'Escuchar voz de bienvenida'}
              aria-label={isPlayingVoice ? 'Silenciar voz de bienvenida' : 'Escuchar voz de bienvenida'}
            >
              {isPlayingVoice ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopWelcomeGreeting();
                welcomeMusic.stop();
                onClose();
              }}
              className="p-2 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-600 dark:text-[#9db6dd] hover:text-slate-950 dark:hover:text-white transition-colors"
              aria-label="Cerrar ventana"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Special Gratitude Hero Banner with Official Vortex ID Emblem */}
        <div className="p-4 sm:p-5 rounded-xl bg-gradient-to-br from-white dark:from-[#0a1c42] via-sky-50/70 dark:via-[#081533] to-slate-50 dark:to-[#0a182c] border border-sky-300 dark:border-cyan-400/45 text-center space-y-2.5">
          <div className="mx-auto w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-sky-300 dark:border-cyan-400/80 shadow-[0_0_24px_rgba(55,200,255,0.28)] bg-[#030917] isolate">
            <img
              src="/assets/vortex_icon_santa_header.png?v=1"
              alt="Logo oficial Vortex ID Punta Alta"
              className="w-full h-full object-contain scale-[1.04]"
            />
          </div>

          <div className="flex items-center justify-center gap-1.5 text-[10px] sm:text-[11px] font-mono uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">
            <ShieldCheck className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden="true" />
            <span>
              {effectiveContext === 'data_saved'
                ? 'Protección Personal Activa'
                : effectiveContext === 'installed'
                ? 'Acceso Directo Instalado'
                : 'Comunidad Protegida'}
            </span>
          </div>

          <h3 className="text-2xl sm:text-3xl font-extrabold font-heading tracking-wide text-slate-900 dark:text-white uppercase leading-snug py-0.5 break-words">
            {firstName ? `¡Gracias por elegirnos, ${firstName}!` : '¡Gracias por elegirnos!'}
          </h3>

          <p className="text-xs sm:text-sm text-slate-800 dark:text-[#dbe9ff] leading-relaxed max-w-md mx-auto">
            {heroDescription}
          </p>

          <p className="text-[11px] font-mono text-amber-800 dark:text-amber-200/85 pt-0.5">
            Tu información vital siempre disponible · Funciona sin conexión
          </p>
        </div>

        {/* Seasonal Holiday Greeting Card (Easily turned off via HOLIDAY_SEASON_ACTIVE) */}
        {HOLIDAY_SEASON_ACTIVE && (
          <div className="relative overflow-hidden rounded-xl border border-amber-400/70 dark:border-amber-300/60 bg-[#060d20] shadow-md">
            <img
              src={HOLIDAY_BANNER_URL}
              alt="Felices Fiestas · Vortex ID Punta Alta"
              referrerPolicy="no-referrer"
              className="w-full h-36 sm:h-40 object-cover object-center opacity-95 block"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#040a1a]/92 via-[#060d20]/58 to-[#060d20]/25"
            />
            <div className="absolute inset-0 flex flex-col items-center justify-end text-center px-4 py-3.5 sm:py-4 space-y-1">
              <p className="text-lg sm:text-xl font-extrabold font-heading tracking-wide text-amber-300 drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] leading-tight">
                {HOLIDAY_GREETING_TITLE}
              </p>
              <p className="text-[11px] sm:text-xs text-slate-100 leading-snug max-w-sm drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                {HOLIDAY_GREETING_MESSAGE}
              </p>
            </div>
          </div>
        )}

        {/* 3-Step Protection Matrix */}
        <div className="space-y-2">
          <p className="text-[11px] font-mono uppercase tracking-wider text-slate-600 dark:text-[#9db6dd]">
            Cómo protege tu seguridad Vortex ID
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="p-3 rounded-xl bg-white dark:bg-[#060f23] border border-slate-200 dark:border-[#1a3366] text-center space-y-1">
              <div className="w-8 h-8 mx-auto rounded-lg bg-blue-100 dark:bg-blue-500/15 border border-blue-400/40 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                <Camera className="w-4 h-4" aria-hidden="true" />
              </div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">1. Tu Foto Real</h4>
              <p className="text-[11px] text-slate-600 dark:text-[#9db6dd] leading-snug">
                Identificación inmediata para médicos y bomberos.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-white dark:bg-[#060f23] border border-slate-200 dark:border-[#1a3366] text-center space-y-1">
              <div className="w-8 h-8 mx-auto rounded-lg bg-rose-100 dark:bg-rose-500/15 border border-rose-400/40 text-rose-700 dark:text-rose-300 flex items-center justify-center">
                <HeartPulse className="w-4 h-4" aria-hidden="true" />
              </div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">2. Datos Vitales</h4>
              <p className="text-[11px] text-slate-600 dark:text-[#9db6dd] leading-snug">
                Alergias, grupo sanguíneo, medicación y familiares.
              </p>
            </div>

            <div className="p-3 rounded-xl bg-white dark:bg-[#060f23] border border-slate-200 dark:border-[#1a3366] text-center space-y-1">
              <div className="w-8 h-8 mx-auto rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-300 dark:border-amber-400/40 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              </div>
              <h4 className="text-xs font-bold text-slate-900 dark:text-white">3. Llavero QR de Regalo</h4>
              <p className="text-[11px] text-slate-600 dark:text-[#9db6dd] leading-snug">
                Te regalamos el llavero QR de tu ficha clínica y acceso disponible incluso sin internet.
              </p>
            </div>
          </div>
        </div>

        {/* Membership Gate Preview Notice when Blocked Mode is active */}
        {!hasMedicalData && systemConfig?.isMembershipRequired && !isMembershipUnlocked && (
          <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-[#141006] border border-amber-300 dark:border-amber-400/70 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <strong className="text-amber-700 dark:text-amber-300 uppercase tracking-wide">
                Membresía Comunitaria
              </strong>
              <span className="font-mono font-bold text-amber-800 dark:text-amber-200 tabular-nums">
                {formatCurrency(systemConfig.monthlyFee)}/mes
              </span>
            </div>
            <p className="text-amber-800 dark:text-amber-100/90 leading-snug">
              Al continuar podés abonar al instante con Mercado Pago (activación automática) o transferir al Alias oficial (<code className="text-sky-700 dark:text-cyan-300 font-mono font-bold">{systemConfig.paymentAlias}</code>) y activar con tu Código de Alta.
            </p>
          </div>
        )}

        {/* Action Buttons */}
        <div className="pt-1 space-y-2">
          <button
            type="button"
            onClick={handlePrimaryAction}
            className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 via-sky-400 to-blue-500 hover:brightness-110 text-gray-950 font-black text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition"
          >
            {(effectiveContext === 'data_saved' || hasMedicalData) && onOpenQrModal ? (
              <>
                <QrCode className="w-5 h-5 text-gray-950" aria-hidden="true" />
                <span>Ver Mi QR y Fondo de Bloqueo</span>
              </>
            ) : (
              <>
                <span>
                  {systemConfig?.isMembershipRequired && !isMembershipUnlocked
                    ? 'Activar Membresía y Cargar mi Ficha'
                    : 'Comenzar a Cargar mi Ficha Médica'}
                </span>
                <ArrowRight className="w-5 h-5 text-gray-950" aria-hidden="true" />
              </>
            )}
          </button>

          {onExplorePharmacies && (
            <button
              type="button"
              onClick={handlePharmacies}
              className="w-full py-2.5 px-3 rounded-xl bg-white dark:bg-[#07142b] hover:bg-sky-100 dark:hover:bg-[#0c1f42] text-sky-800 dark:text-cyan-200 text-xs font-bold flex items-center justify-center gap-1.5 transition border border-slate-200 dark:border-[#1d3b72]"
            >
              <Stethoscope className="w-4 h-4 text-sky-700 dark:text-cyan-300" aria-hidden="true" />
              <span>Ver Farmacias de Turno Ahora en Punta Alta</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};

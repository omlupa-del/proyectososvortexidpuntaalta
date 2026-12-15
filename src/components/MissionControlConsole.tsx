import React from 'react';
import {
  Clock,
  MapPin,
  QrCode,
  Link2,
  PhoneCall,
  Bell,
  Stethoscope,
  Compass,
  ChevronRight
} from 'lucide-react';

interface MissionControlConsoleProps {
  shiftLabel: string;
  locationLabel?: string;
  onScrollToPharmacy?: () => void;
  onOpenQrModal?: () => void;
  onOpenKeychainModal?: () => void;
  onScrollToEmergencies?: () => void;
  onOpenPushModal?: () => void;
  onScrollToFirstAid?: () => void;
  onScrollToTraveler?: () => void;
  keychainId?: string;
  hasMedicalData: boolean;
  hasCompleteFicha?: boolean;
}

export const MissionControlConsole: React.FC<MissionControlConsoleProps> = ({
  shiftLabel,
  locationLabel,
  onScrollToPharmacy,
  onOpenQrModal,
  onOpenKeychainModal,
  onScrollToEmergencies,
  onOpenPushModal,
  onScrollToFirstAid,
  onScrollToTraveler,
  keychainId,
  hasMedicalData,
  hasCompleteFicha
}) => {
  const canUsePersonalCredential = hasCompleteFicha ?? hasMedicalData;

  return (
    <section
      aria-label="Consola de sistemas y guardia activa"
      className="my-3.5 relative rounded-2xl bg-white dark:bg-[#060d20] border border-slate-200 dark:border-[#1a3366] shadow-md dark:shadow-xl overflow-hidden transition-colors duration-200"
    >
      {/* Precision aerospace corner reticles */}
      <span aria-hidden="true" className="pointer-events-none absolute top-0 left-0 w-2.5 h-2.5 border-t-2 border-l-2 border-sky-500/70 dark:border-cyan-400/70 rounded-tl-sm" />
      <span aria-hidden="true" className="pointer-events-none absolute top-0 right-0 w-2.5 h-2.5 border-t-2 border-r-2 border-sky-500/70 dark:border-cyan-400/70 rounded-tr-sm" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-0 left-0 w-2.5 h-2.5 border-b-2 border-l-2 border-sky-500/70 dark:border-cyan-400/70 rounded-bl-sm" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-0 right-0 w-2.5 h-2.5 border-b-2 border-r-2 border-sky-500/70 dark:border-cyan-400/70 rounded-br-sm" />

      {/* Top Telemetry Header: Guardia Activa + Section Title */}
      <div className="px-4 py-3 bg-slate-50 dark:bg-[#08132c] border-b border-slate-200 dark:border-[#162d59] flex flex-col items-center text-center gap-1">
        <span className="text-xs sm:text-sm font-heading font-bold tracking-[0.12em] uppercase text-slate-700 dark:text-[#9fc1f5]">
          Consola de Módulos · Punta Alta
        </span>

        <div className="flex items-center justify-center gap-1.5 text-xs sm:text-sm font-mono tabular-nums text-sky-700 dark:text-cyan-300">
          <Clock className="w-4 h-4 text-sky-600 dark:text-cyan-400 shrink-0" aria-hidden="true" />
          <span className="font-semibold tracking-wide">{shiftLabel}</span>
        </div>
      </div>

      {/* Live Proximity & Duty Telemetry Strip (Centered, clickable to jump to radar) */}
      <button
        type="button"
        onClick={onScrollToPharmacy}
        className="w-full px-4 py-3.5 bg-slate-50/70 hover:bg-sky-50 dark:bg-[#071128] dark:hover:bg-[#0b1b3e] border-b border-slate-200 dark:border-[#162d59] flex flex-col items-center justify-center text-center gap-1.5 transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
        title="Ver radar de ubicación y farmacias de turno"
      >
        <div className="inline-flex items-center justify-center gap-1.5">
          <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
          <span className="text-xs uppercase tracking-wider text-slate-600 dark:text-[#8faee0] font-semibold">
            Ubicación y farmacia de guardia más cercana
          </span>
        </div>

        <span className="block text-sm sm:text-[15px] font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-300 leading-snug max-w-md">
          {locationLabel || 'Punta Alta · Turno 24h'}
        </span>

        <span className="inline-flex items-center justify-center gap-0.5 text-xs font-bold text-sky-700 dark:text-cyan-300 whitespace-nowrap mt-0.5">
          <span>Ver radar</span>
          <ChevronRight className="w-4 h-4" aria-hidden="true" />
        </span>
      </button>

      {/* Modular Instrumentation Matrix */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-slate-200 dark:bg-[#152a54]">
        {onOpenQrModal && (
          <button
            type="button"
            disabled={!canUsePersonalCredential}
            aria-disabled={!canUsePersonalCredential}
            onClick={() => {
              if (!canUsePersonalCredential) return;
              onOpenQrModal();
            }}
            title={
              canUsePersonalCredential
                ? 'Ver mi credencial QR de emergencia'
                : 'Completá todos tus datos personales en la Ficha Médica para activar Mi QR'
            }
            className={`min-h-[104px] p-3.5 sm:p-4 text-center transition-colors duration-150 flex flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500 ${
              canUsePersonalCredential
                ? 'bg-white hover:bg-sky-50 active:bg-sky-100 dark:bg-[#060f23] dark:hover:bg-[#0c1b3b] dark:active:bg-[#10244d]'
                : 'bg-slate-50 dark:bg-[#050b1b] opacity-60 cursor-not-allowed'
            }`}
          >
            <div className="w-10 h-10 rounded-xl bg-sky-500/10 border border-sky-500/35 dark:border-cyan-500/35 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5 text-sky-700 dark:text-cyan-300" aria-hidden="true" />
            </div>
            <div className="min-w-0 w-full">
              <span className="block text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
                Mi QR
              </span>
              <span
                className={`block text-xs font-mono tabular-nums mt-0.5 leading-snug ${
                  canUsePersonalCredential ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-600 dark:text-[#8ba6d6]'
                }`}
              >
                {canUsePersonalCredential ? 'Credencial activa' : 'Completá tu ficha'}
              </span>
            </div>
          </button>
        )}

        {onOpenKeychainModal && (
          <button
            type="button"
            disabled={!canUsePersonalCredential}
            aria-disabled={!canUsePersonalCredential}
            onClick={() => {
              if (!canUsePersonalCredential) return;
              onOpenKeychainModal();
            }}
            className={`min-h-[104px] p-3.5 sm:p-4 text-center transition-colors duration-150 flex flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500 ${
              canUsePersonalCredential
                ? 'bg-white hover:bg-amber-50 active:bg-amber-100 dark:bg-[#060f23] dark:hover:bg-[#0c1b3b] dark:active:bg-[#10244d]'
                : 'bg-slate-50 dark:bg-[#050b1b] opacity-60 cursor-not-allowed'
            }`}
            title={
              canUsePersonalCredential
                ? 'Vincular llavero físico numerado'
                : 'Completá todos tus datos personales en la Ficha Médica para vincular un llavero'
            }
          >
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/10 border border-amber-500/40 dark:border-amber-400/40 flex items-center justify-center shrink-0">
              <Link2 className="w-5 h-5 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            </div>
            <div className="min-w-0 w-full">
              <span className="block text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
                {keychainId ? `Llavero #${keychainId}` : 'Vincular Llavero'}
              </span>
              <span className="block text-xs font-mono tabular-nums text-amber-700 dark:text-amber-200/90 mt-0.5 leading-snug">
                {canUsePersonalCredential
                  ? keychainId
                    ? 'Enlace activo'
                    : 'Llave física #ID'
                  : 'Completá tu ficha'}
              </span>
            </div>
          </button>
        )}

        {onScrollToEmergencies && (
          <button
            type="button"
            onClick={onScrollToEmergencies}
            aria-label="Ir a teléfonos de emergencia y aviso GPS por WhatsApp"
            className="min-h-[104px] p-3.5 sm:p-4 bg-white hover:bg-rose-50 active:bg-rose-100 dark:bg-[#060f23] dark:hover:bg-[#1a0d18] dark:active:bg-[#241020] text-center transition-colors duration-150 flex flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-rose-500"
            title="Llamar al 107 / 911 o enviar ubicación GPS por WhatsApp"
          >
            <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-500/15 border border-rose-500/45 flex items-center justify-center shrink-0">
              <PhoneCall className="w-5 h-5 text-rose-700 dark:text-rose-400" aria-hidden="true" />
            </div>
            <div className="min-w-0 w-full">
              <span className="block text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
                Emergencias SOS
              </span>
              <span className="block text-xs text-rose-700 dark:text-rose-300/95 mt-0.5 leading-snug">
                107 · 911 · GPS Familiar
              </span>
            </div>
          </button>
        )}

        {onOpenPushModal && (
          <button
            type="button"
            onClick={onOpenPushModal}
            className="min-h-[104px] p-3.5 sm:p-4 bg-white hover:bg-sky-50 active:bg-sky-100 dark:bg-[#060f23] dark:hover:bg-[#0c1b3b] dark:active:bg-[#10244d] text-center transition-colors duration-150 flex flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500"
            title="Centro de alertas y notificaciones push en tiempo real"
          >
            <div className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/40 dark:border-sky-400/40 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5 text-sky-700 dark:text-sky-300" aria-hidden="true" />
            </div>
            <div className="min-w-0 w-full">
              <span className="block text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
                Alertas Push
              </span>
              <span className="block text-xs text-slate-600 dark:text-[#8faee0] mt-0.5 leading-snug">
                Turnos y clima
              </span>
            </div>
          </button>
        )}

        {onScrollToFirstAid && (
          <button
            type="button"
            onClick={onScrollToFirstAid}
            className="min-h-[104px] p-3.5 sm:p-4 bg-white hover:bg-emerald-50 active:bg-emerald-100 dark:bg-[#060f23] dark:hover:bg-[#0c1b3b] dark:active:bg-[#10244d] text-center transition-colors duration-150 flex flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-emerald-500"
            title="Abrir guías interactivas de RCP, Heimlich y control de hemorragias"
          >
            <div className="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-500/15 border border-emerald-500/40 dark:border-emerald-400/40 flex items-center justify-center shrink-0">
              <Stethoscope className="w-5 h-5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
            </div>
            <div className="min-w-0 w-full">
              <span className="block text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
                Primeros Auxilios
              </span>
              <span className="block text-xs text-emerald-700 dark:text-emerald-300/95 mt-0.5 leading-snug">
                RCP 110 BPM · Heimlich
              </span>
            </div>
          </button>
        )}

        {onScrollToTraveler && (
          <button
            type="button"
            onClick={onScrollToTraveler}
            className="min-h-[104px] p-3.5 sm:p-4 bg-white hover:bg-sky-50 active:bg-sky-100 dark:bg-[#060f23] dark:hover:bg-[#0c1b3b] dark:active:bg-[#10244d] text-center transition-colors duration-150 flex flex-col items-center justify-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-500"
            title="Abrir Modo Viajero: guardias, farmacias y emergencias en todo el país"
          >
            <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-cyan-500/15 border border-sky-500/40 dark:border-cyan-400/40 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-sky-700 dark:text-cyan-300" aria-hidden="true" />
            </div>
            <div className="min-w-0 w-full">
              <span className="block text-sm sm:text-[15px] font-bold text-slate-900 dark:text-white leading-snug">
                Modo Viajero
              </span>
              <span className="block text-xs text-sky-700 dark:text-cyan-300/95 mt-0.5 leading-snug">
                Rutas y todo el país
              </span>
            </div>
          </button>
        )}
      </div>
    </section>
  );
};

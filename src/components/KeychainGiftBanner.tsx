import React, { useState, useEffect } from 'react';
import { Gift, Link2, QrCode, CheckCircle2, ZoomIn, X } from 'lucide-react';
import vortexKeychainStudioImg from '../assets/images/vortex_keychain_studio_1796732298596.jpg';

export const REAL_KEYCHAIN_PHOTO_SRC = vortexKeychainStudioImg;

interface KeychainGiftBannerProps {
  variant?: 'showcase' | 'compact';
  keychainId?: string;
  isFichaComplete?: boolean;
  onAction?: () => void;
  actionLabel?: string;
}

interface RealKeychainThumbnailProps {
  compact?: boolean;
  onZoom: () => void;
}

const RealKeychainThumbnail: React.FC<RealKeychainThumbnailProps> = ({
  compact = false,
  onZoom
}) => {
  const frameClass = compact
    ? 'w-16 sm:w-[72px]'
    : 'w-28 sm:w-32';

  return (
    <button
      type="button"
      onClick={onZoom}
      className={`group relative ${frameClass} shrink-0 rounded-2xl p-1 bg-white dark:bg-[#071430] border border-amber-300/90 dark:border-amber-400/60 shadow-md hover:shadow-lg transition-transform duration-150 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500`}
      title="Ampliar foto real del llavero Vortex ID"
      aria-label="Ver foto real ampliada del llavero Vortex ID con código QR"
    >
      <div className="relative overflow-hidden rounded-xl bg-[#050d24]">
        <img
          src={REAL_KEYCHAIN_PHOTO_SRC}
          alt="Llavero físico real Vortex ID SOS con código QR de ficha clínica"
          loading="eager"
          decoding="sync"
          referrerPolicy="no-referrer"
          className="w-full h-auto block object-contain contrast-[1.03] saturate-[1.04]"
        />
        <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-lg bg-slate-950/75 text-white border border-white/25 flex items-center justify-center opacity-90 group-hover:opacity-100 transition">
          <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
        </span>
      </div>
      {!compact && (
        <span className="block text-[10px] font-bold text-slate-600 dark:text-slate-300 text-center mt-1 whitespace-nowrap">
          Tocar para ampliar
        </span>
      )}
    </button>
  );
};

export const KeychainGiftBanner: React.FC<KeychainGiftBannerProps> = ({
  variant = 'showcase',
  keychainId,
  isFichaComplete = false,
  onAction,
  actionLabel
}) => {
  const [isZoomOpen, setIsZoomOpen] = useState<boolean>(false);
  const isCompact = variant === 'compact';
  const hasLinkedKeychain = Boolean(keychainId && keychainId.trim());

  useEffect(() => {
    if (!isZoomOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsZoomOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isZoomOpen]);

  const zoomModal = isZoomOpen ? (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-slate-950/85 backdrop-blur-md animate-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Vista ampliada del llavero real Vortex ID"
      onClick={() => setIsZoomOpen(false)}
    >
      <div
        className="relative max-w-md w-full rounded-3xl bg-white dark:bg-[#07122c] border-2 border-amber-400/80 p-4 sm:p-5 shadow-2xl space-y-3 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#1e3f8f]/60">
          <div className="text-left">
            <span className="block text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
              Llavero físico real · Obsequio de alta
            </span>
            <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
              Vortex ID SOS · Ficha Clínica QR
            </h4>
          </div>
          <button
            type="button"
            onClick={() => setIsZoomOpen(false)}
            className="w-9 h-9 rounded-full bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/20 text-slate-700 dark:text-white flex items-center justify-center transition shrink-0"
            aria-label="Cerrar vista ampliada"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex justify-center bg-slate-950/5 dark:bg-black/40 rounded-2xl p-2 border border-slate-200 dark:border-[#1e3f8f]/50">
          <img
            src={REAL_KEYCHAIN_PHOTO_SRC}
            alt="Llavero físico real Vortex ID SOS con código QR"
            loading="eager"
            decoding="sync"
            referrerPolicy="no-referrer"
            className="max-h-[68vh] w-auto rounded-xl object-contain shadow-lg contrast-[1.03]"
          />
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Escudo acrílico resistente con aro metálico y código QR de alta definición: <strong>“Un escaneo puede salvar una vida”</strong>.
        </p>
      </div>
    </div>
  ) : null;

  if (isCompact) {
    return (
      <>
        <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-50/90 via-white to-sky-50/75 dark:from-[#161a33] dark:via-[#0b193c] dark:to-[#07132f] border border-amber-300 dark:border-amber-400/50 flex items-center gap-3.5 text-left">
          <RealKeychainThumbnail compact onZoom={() => setIsZoomOpen(true)} />
          <div className="flex-1 min-w-0 space-y-1">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Gift className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Obsequio incluido con tu alta</span>
            </div>
            <h4 className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white leading-snug text-balance">
              {hasLinkedKeychain
                ? `Llavero QR de regalo vinculado (#${keychainId})`
                : 'Llavero físico con el QR de tu ficha clínica, de regalo'}
            </h4>
            <p className="text-[11px] text-slate-700 dark:text-slate-300 leading-relaxed">
              {hasLinkedKeychain
                ? 'Tu llavero de obsequio ya está asociado a tu historia clínica, alergias y contactos de auxilio.'
                : 'Te obsequiamos este llavero físico real con el código QR de tu ficha clínica para llevar siempre con tus llaves, mochila o bolso.'}
            </p>
          </div>
        </div>
        {zoomModal}
      </>
    );
  }

  return (
    <>
      <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-amber-50/95 via-white to-sky-50/80 dark:from-[#151830] dark:via-[#0a183b] dark:to-[#06112a] border border-amber-300/90 dark:border-amber-400/50 shadow-sm">
        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
          <div className="flex flex-col items-center shrink-0">
            <RealKeychainThumbnail onZoom={() => setIsZoomOpen(true)} />
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-2">
            <div className="inline-flex items-center justify-center sm:justify-start gap-1.5 text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300">
              {hasLinkedKeychain ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <Gift className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span>
                {hasLinkedKeychain
                  ? `Obsequio activado · Llavero #${keychainId}`
                  : 'Obsequio de bienvenida · Vortex ID'}
              </span>
            </div>

            <h3 className="text-base sm:text-lg font-black font-heading text-slate-900 dark:text-white leading-snug text-balance">
              {hasLinkedKeychain
                ? 'Tu llavero con el QR de tu ficha clínica ya está protegido'
                : 'Te regalamos tu llavero real con el QR de tu ficha clínica'}
            </h3>

            <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed max-w-prose">
              {hasLinkedKeychain
                ? `Tu llavero de regalo #${keychainId} conecta al instante con tu foto verificada, grupo sanguíneo, alergias y teléfonos de emergencia cada vez que alguien lo escanea.`
                : 'Al activar tu Ficha de Asistencia Personal recibís de regalo este llavero físico con el QR de tu ficha clínica. Ante un accidente, médicos o bomberos lo escanean desde cualquier celular para asistirte rápido.'}
            </p>

            <div className="flex flex-wrap items-center justify-center sm:justify-between gap-2 pt-1">
              <span className="text-[11px] text-slate-600 dark:text-slate-300">
                Sin costo adicional · Escaneo universal · Auxilio 24 hs
              </span>

              {onAction && (
                <button
                  type="button"
                  onClick={onAction}
                  disabled={isFichaComplete === false && !hasLinkedKeychain}
                  className={`min-h-[40px] py-2 px-4 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition active:scale-[0.98] ${
                    isFichaComplete === false && !hasLinkedKeychain
                      ? 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400 cursor-not-allowed'
                      : hasLinkedKeychain
                      ? 'bg-sky-600 hover:bg-sky-500 text-white shadow-sm'
                      : 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-sm'
                  }`}
                >
                  {hasLinkedKeychain ? (
                    <QrCode className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Link2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {actionLabel ||
                      (hasLinkedKeychain
                        ? 'Ver credencial QR'
                        : isFichaComplete
                        ? 'Vincular mi llavero de regalo'
                        : 'Completá tu ficha para activarlo')}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {zoomModal}
    </>
  );
};

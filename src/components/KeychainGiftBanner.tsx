import React from 'react';
import { Gift, Link2, QrCode, CheckCircle2 } from 'lucide-react';

interface KeychainGiftBannerProps {
  variant?: 'showcase' | 'compact';
  keychainId?: string;
  isFichaComplete?: boolean;
  onAction?: () => void;
  actionLabel?: string;
}

/**
 * Custom illustrated keychain tag with keyring & miniature QR motif.
 * Designed as a clean inline SVG asset with zero external dependencies.
 */
const KeychainIllustration: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const sizeClass = compact ? 'w-14 h-16' : 'w-20 h-24 sm:w-24 sm:h-28';
  return (
    <svg
      viewBox="0 0 110 132"
      className={`${sizeClass} shrink-0 drop-shadow-md`}
      role="img"
      aria-label="Ilustración de llavero Vortex ID con código QR de ficha clínica"
    >
      <defs>
        <linearGradient id="vortex-ring-metal" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#f8fafc" />
          <stop offset="50%" stopColor="#94a3b8" />
          <stop offset="100%" stopColor="#475569" />
        </linearGradient>
        <linearGradient id="vortex-tag-body" x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0%" stopColor="#0f2b68" />
          <stop offset="55%" stopColor="#091a45" />
          <stop offset="100%" stopColor="#050c24" />
        </linearGradient>
        <linearGradient id="vortex-gold-trim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="50%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>

      {/* Split Steel Keyring */}
      <circle
        cx="55"
        cy="21"
        r="14"
        fill="none"
        stroke="url(#vortex-ring-metal)"
        strokeWidth="4.2"
      />
      <circle
        cx="55"
        cy="21"
        r="11.2"
        fill="none"
        stroke="#cbd5e1"
        strokeWidth="1"
        strokeOpacity="0.65"
      />

      {/* Connector Link */}
      <rect
        x="49"
        y="31"
        width="12"
        height="13"
        rx="4"
        fill="url(#vortex-ring-metal)"
        stroke="#334155"
        strokeWidth="1"
      />

      {/* Keychain Tag Body */}
      <rect
        x="17"
        y="40"
        width="76"
        height="86"
        rx="14"
        fill="url(#vortex-tag-body)"
        stroke="url(#vortex-gold-trim)"
        strokeWidth="2.4"
      />

      {/* Keyhole Eyelet */}
      <circle cx="55" cy="48" r="3.4" fill="#e2e8f0" stroke="#475569" strokeWidth="1" />

      {/* Top Tag Header */}
      <text
        x="55"
        y="60"
        textAnchor="middle"
        fill="#38bdf8"
        fontSize="6.6"
        fontWeight="800"
        fontFamily="sans-serif"
        letterSpacing="1.1"
      >
        VORTEX ID · SOS
      </text>

      {/* White QR Plate */}
      <rect x="29" y="64" width="52" height="50" rx="6" fill="#ffffff" />

      {/* Minimalist QR Matrix Pattern */}
      {/* Top-left finder */}
      <rect x="33" y="68" width="12" height="12" rx="1.5" fill="none" stroke="#0f172a" strokeWidth="2.4" />
      <rect x="36.8" y="71.8" width="4.4" height="4.4" fill="#0f172a" />

      {/* Top-right finder */}
      <rect x="65" y="68" width="12" height="12" rx="1.5" fill="none" stroke="#0f172a" strokeWidth="2.4" />
      <rect x="68.8" y="71.8" width="4.4" height="4.4" fill="#0f172a" />

      {/* Bottom-left finder */}
      <rect x="33" y="98" width="12" height="12" rx="1.5" fill="none" stroke="#0f172a" strokeWidth="2.4" />
      <rect x="36.8" y="101.8" width="4.4" height="4.4" fill="#0f172a" />

      {/* QR Data Modules */}
      <rect x="49" y="69" width="4" height="4" fill="#0f172a" />
      <rect x="57" y="69" width="4" height="4" fill="#0f172a" />
      <rect x="49" y="77" width="4" height="4" fill="#0f172a" />
      <rect x="57" y="77" width="4" height="4" fill="#0f172a" />
      <rect x="34" y="84" width="4" height="4" fill="#0f172a" />
      <rect x="42" y="84" width="4" height="4" fill="#0f172a" />
      <rect x="64" y="84" width="4" height="4" fill="#0f172a" />
      <rect x="72" y="84" width="4" height="4" fill="#0f172a" />
      <rect x="34" y="91" width="4" height="4" fill="#0f172a" />
      <rect x="66" y="91" width="4" height="4" fill="#0f172a" />
      <rect x="72" y="96" width="5" height="5" fill="#0f172a" />
      <rect x="50" y="98" width="4" height="4" fill="#0f172a" />
      <rect x="58" y="98" width="4" height="4" fill="#0f172a" />
      <rect x="54" y="105" width="5" height="5" fill="#0f172a" />
      <rect x="66" y="104" width="5" height="5" fill="#0f172a" />

      {/* Central Medical Cross Emblem */}
      <rect x="48" y="82" width="14" height="14" rx="3.5" fill="#dc2626" stroke="#ffffff" strokeWidth="1.5" />
      <rect x="53.5" y="85" width="3" height="8" rx="0.8" fill="#ffffff" />
      <rect x="51" y="87.5" width="8" height="3" rx="0.8" fill="#ffffff" />

      {/* Bottom Tag Caption */}
      <text
        x="55"
        y="121.5"
        textAnchor="middle"
        fill="#fde68a"
        fontSize="5.4"
        fontWeight="700"
        fontFamily="sans-serif"
        letterSpacing="0.8"
      >
        FICHA CLÍNICA
      </text>
    </svg>
  );
};

export const KeychainGiftBanner: React.FC<KeychainGiftBannerProps> = ({
  variant = 'showcase',
  keychainId,
  isFichaComplete = false,
  onAction,
  actionLabel
}) => {
  const isCompact = variant === 'compact';
  const hasLinkedKeychain = Boolean(keychainId && keychainId.trim());

  if (isCompact) {
    return (
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-50/90 via-white to-sky-50/75 dark:from-[#161a33] dark:via-[#0b193c] dark:to-[#07132f] border border-amber-300 dark:border-amber-400/50 flex items-center gap-3.5 text-left">
        <KeychainIllustration compact />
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
              : 'Te obsequiamos tu llavero físico con el código QR de tu ficha clínica para llevar siempre con tus llaves, mochila o bolso.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-amber-50/95 via-white to-sky-50/80 dark:from-[#151830] dark:via-[#0a183b] dark:to-[#06112a] border border-amber-300/90 dark:border-amber-400/50 shadow-sm">
      <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4">
        <div className="flex flex-col items-center shrink-0">
          <KeychainIllustration />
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
              : 'Te regalamos tu llavero con el QR de tu ficha clínica'}
          </h3>

          <p className="text-xs sm:text-[13px] text-slate-700 dark:text-slate-200 leading-relaxed max-w-prose">
            {hasLinkedKeychain
              ? `Tu llavero de regalo #${keychainId} conecta al instante con tu foto verificada, grupo sanguíneo, alergias y teléfonos de emergencia cada vez que alguien lo escanea.`
              : 'Al activar tu Ficha de Asistencia Personal recibís de regalo un llavero físico con el QR de tu ficha clínica. Ante un accidente, médicos o bomberos lo escanean desde cualquier celular para asistirte rápido.'}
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
  );
};

import React from 'react';
import { QrCode, ShieldCheck } from 'lucide-react';

export interface OfficialQrMetaItem {
  label: string;
  tone?: 'emerald' | 'cyan' | 'amber' | 'slate';
}

interface OfficialQrFrameProps {
  headerTitle?: string;
  headerRightText?: string;
  headerIcon?: 'sos' | 'shield';
  footerTitle?: string;
  footerSubtitle?: string;
  metaItems?: OfficialQrMetaItem[];
  compact?: boolean;
  actionSlot?: React.ReactNode;
  children: React.ReactNode;
}

const META_TONE_CLASSES: Record<NonNullable<OfficialQrMetaItem['tone']>, string> = {
  emerald: 'text-emerald-700 dark:text-emerald-300',
  cyan: 'text-sky-700 dark:text-cyan-300',
  amber: 'text-amber-700 dark:text-amber-300',
  slate: 'text-slate-600 dark:text-slate-300'
};

export const OfficialQrFrame: React.FC<OfficialQrFrameProps> = ({
  headerTitle = 'VORTEX ID · ASISTENCIA MÉDICA SOS',
  headerRightText,
  headerIcon = 'sos',
  footerTitle,
  footerSubtitle,
  metaItems = [],
  compact = false,
  actionSlot,
  children
}) => {
  return (
    <div className="relative group isolate">
      {/* Ambient multi-spectrum luminous halo */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-1.5 rounded-[28px] bg-gradient-to-tr from-sky-500/35 via-blue-600/30 to-emerald-400/30 dark:from-cyan-400/35 dark:via-blue-500/30 dark:to-emerald-400/25 blur-xl animate-qr-glow -z-10"
      />

      {/* Animated rotating conic-gradient rim */}
      <div className="relative p-[2.5px] rounded-[24px] overflow-hidden shadow-[0_12px_40px_-10px_rgba(14,165,233,0.45)] dark:shadow-[0_14px_48px_-10px_rgba(56,189,248,0.45)]">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 w-[210%] h-[210%] animate-qr-border-spin"
          style={{
            background:
              'conic-gradient(from 0deg, rgba(56,189,248,0.18) 0deg, #38bdf8 52deg, #2563eb 115deg, #10b981 180deg, rgba(56,189,248,0.12) 235deg, #f43f5e 295deg, #38bdf8 360deg)'
          }}
        />

        {/* Inner dark/light architectural credential card (24px - 2.5px = 21.5px) */}
        <div
          className={`relative rounded-[21.5px] overflow-hidden bg-gradient-to-b from-white via-sky-50/75 to-slate-100/95 dark:from-[#09193c] dark:via-[#06112b] dark:to-[#030918] text-slate-900 dark:text-white text-center ${
            compact ? 'p-3.5 sm:p-4' : 'p-4 sm:p-5'
          }`}
        >
          {/* Specular glass light sweep across the card */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-white/35 dark:via-cyan-200/10 to-transparent animate-qr-sheen"
          />

          {/* Subtle corner radial illumination inside card */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-16 left-1/2 -translate-x-1/2 w-64 h-32 bg-sky-400/15 dark:bg-cyan-400/15 blur-2xl"
          />

          {/* Top header bar */}
          <div className="relative flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-sky-200/80 dark:border-cyan-400/20 text-left">
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 border ${
                  headerIcon === 'sos'
                    ? 'bg-rose-500/15 border-rose-500/40 text-rose-600 dark:text-rose-400'
                    : 'bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-cyan-300'
                }`}
              >
                {headerIcon === 'sos' ? (
                  <QrCode className="w-4 h-4" />
                ) : (
                  <ShieldCheck className="w-4 h-4" />
                )}
              </span>
              <span className="text-[11px] sm:text-xs font-black tracking-wider uppercase text-slate-900 dark:text-cyan-100 truncate">
                {headerTitle}
              </span>
            </div>

            {headerRightText && (
              <span className="text-[11px] font-mono font-bold tracking-wide text-sky-700 dark:text-cyan-300 whitespace-nowrap shrink-0">
                {headerRightText}
              </span>
            )}
          </div>

          {/* Luminous QR Scan Stage */}
          <div className="relative flex justify-center my-1.5">
            <div className="relative inline-flex items-center justify-center p-2">
              {/* Precision corner viewfinder brackets */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 left-0 w-5 h-5 border-t-[3px] border-l-[3px] rounded-tl-xl border-sky-500 dark:border-cyan-300 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute top-0 right-0 w-5 h-5 border-t-[3px] border-r-[3px] rounded-tr-xl border-sky-500 dark:border-cyan-300 drop-shadow-[0_0_8px_rgba(56,189,248,0.8)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 left-0 w-5 h-5 border-b-[3px] border-l-[3px] rounded-bl-xl border-emerald-500 dark:border-emerald-400 drop-shadow-[0_0_8px_rgba(16,185,129,0.75)]"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute bottom-0 right-0 w-5 h-5 border-b-[3px] border-r-[3px] rounded-br-xl border-emerald-500 dark:border-emerald-400 drop-shadow-[0_0_8px_rgba(16,185,129,0.75)]"
              />

              {/* Pure white high-contrast QR plate for instant camera scanning */}
              <div className="relative rounded-2xl p-2.5 sm:p-3 bg-white shadow-[0_0_30px_rgba(14,165,233,0.28)] dark:shadow-[0_0_36px_rgba(56,189,248,0.34)] ring-1 ring-sky-300/70 dark:ring-cyan-300/60 overflow-hidden">
                {children}

                {/* Subtle translucent optical scanline sweep */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-2 top-0 h-8 bg-gradient-to-b from-transparent via-cyan-400/20 to-sky-500/45 border-b-2 border-cyan-400/65 animate-qr-scanline"
                />
              </div>
            </div>
          </div>

          {/* Footer guidance & clean typographic metadata */}
          {(footerTitle || footerSubtitle || metaItems.length > 0 || actionSlot) && (
            <div className="relative mt-3 space-y-1.5">
              {footerTitle && (
                <div className="text-xs font-extrabold tracking-wide text-slate-900 dark:text-white uppercase">
                  {footerTitle}
                </div>
              )}

              {footerSubtitle && (
                <p className="text-[11px] text-slate-600 dark:text-sky-200/80 leading-snug max-w-sm mx-auto">
                  {footerSubtitle}
                </p>
              )}

              {metaItems.length > 0 && (
                <div className="pt-1 flex items-center justify-center flex-wrap gap-x-2 gap-y-1 text-[11px] font-semibold">
                  {metaItems.map((item, idx) => (
                    <React.Fragment key={`${item.label}-${idx}`}>
                      {idx > 0 && (
                        <span aria-hidden="true" className="text-slate-400 dark:text-slate-500">
                          ·
                        </span>
                      )}
                      <span className={META_TONE_CLASSES[item.tone || 'slate']}>
                        {item.label}
                      </span>
                    </React.Fragment>
                  ))}
                </div>
              )}

              {actionSlot && <div className="pt-2">{actionSlot}</div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

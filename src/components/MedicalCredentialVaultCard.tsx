import React from 'react';
import { ScanLine, ChevronRight, Eye, ShieldAlert } from 'lucide-react';
import { playChirp } from '../utils/callHandler';

interface MedicalCredentialVaultCardProps {
  onOpenRegistration: () => void;
  onPreviewDemoSos?: () => void;
}

export const MedicalCredentialVaultCard: React.FC<MedicalCredentialVaultCardProps> = ({
  onOpenRegistration,
  onPreviewDemoSos
}) => {
  return (
    <section
      id="ficha-medica"
      aria-label="Activar Ficha de Asistencia Personal"
      className="my-4 relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-50 via-white to-sky-50 dark:from-[#071535] dark:via-[#081b44] dark:to-[#040d24] border border-sky-400/75 dark:border-cyan-400/55 shadow-lg dark:shadow-2xl dark:shadow-blue-950/80 p-4 sm:p-5 scroll-mt-20"
    >
      {/* Diagonal holographic sheen sweep */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-1/3 bg-gradient-to-r from-transparent via-sky-400/15 dark:via-cyan-300/15 to-transparent animate-qr-sheen"
      />

      {/* Precision aerospace corner reticles */}
      <span aria-hidden="true" className="pointer-events-none absolute top-2 left-2 w-3.5 h-3.5 border-t-2 border-l-2 border-sky-600/80 dark:border-cyan-400/85" />
      <span aria-hidden="true" className="pointer-events-none absolute top-2 right-2 w-3.5 h-3.5 border-t-2 border-r-2 border-sky-600/80 dark:border-cyan-400/85" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 left-2 w-3.5 h-3.5 border-b-2 border-l-2 border-sky-600/80 dark:border-cyan-400/85" />
      <span aria-hidden="true" className="pointer-events-none absolute bottom-2 right-2 w-3.5 h-3.5 border-b-2 border-r-2 border-sky-600/80 dark:border-cyan-400/85" />

      <div className="relative flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
        {/* Left: Holographic Biometric Credential Scanner Preview */}
        <button
          type="button"
          onClick={() => {
            playChirp('click');
            onOpenRegistration();
          }}
          aria-label="Abrir Ficha de Asistencia Personal desde vista previa"
          className="group relative mx-auto sm:mx-0 w-full max-w-[220px] sm:w-[154px] shrink-0 rounded-xl bg-slate-900 dark:bg-[#030a1c] border border-sky-500/60 dark:border-cyan-400/60 p-3 text-left overflow-hidden shadow-md active:scale-[0.98] transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {/* Animated holographic laser scan beam */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-1 top-0 h-6 bg-gradient-to-b from-cyan-400/0 via-cyan-400/45 to-cyan-300/0 border-b border-cyan-300 shadow-[0_0_12px_rgba(34,211,238,0.65)] animate-qr-scanline"
          />

          <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
            <span className="font-mono text-[9px] tracking-[0.14em] uppercase text-cyan-300 font-semibold">
              SOS ID · VORTEX
            </span>
            <span className="font-mono text-[9px] font-bold text-amber-300 tabular-nums">
              00%
            </span>
          </div>

          <div className="mt-2.5 flex items-center gap-2.5">
            {/* Biometric portrait placeholder SVG */}
            <div className="w-11 h-12 rounded-lg bg-[#0a1d44] border border-cyan-400/40 flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 36 40"
                className="w-7 h-8 text-cyan-300/85"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="18" cy="13" r="6" stroke="currentColor" strokeWidth="1.75" />
                <path
                  d="M7 33c1.5-5.5 5.6-8.5 11-8.5s9.5 3 11 8.5"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
                <path d="M4 9V4h5M27 4h5v5M4 31v5h5M27 36h5v-5" stroke="#fbbf24" strokeWidth="1.5" strokeLinecap="round" />
              </svg>
            </div>

            {/* Stylized mini QR & Blood slot preview */}
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="h-2 w-4/5 rounded-xs bg-white/20" />
              <div className="h-1.5 w-3/5 rounded-xs bg-cyan-300/30" />
              <div className="flex items-center justify-between pt-0.5">
                <span className="font-mono text-[10px] font-bold text-rose-300">
                  GR: --
                </span>
                {/* Stylized QR icon */}
                <svg
                  viewBox="0 0 20 20"
                  className="w-4 h-4 text-cyan-300/90"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M2 2h6v6H2V2zm1.5 1.5v3h3v-3h-3zM12 2h6v6h-6V2zm1.5 1.5v3h3v-3h-3zM2 12h6v6H2v-6zm1.5 1.5v3h3v-3h-3zM12 12h2v2h-2v-2zm4 0h2v2h-2v-2zm-2 2h2v2h-2v-2zm-2 2h2v2h-2v-2zm4 0h2v2h-2v-2z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="mt-2.5 pt-1.5 border-t border-white/10 flex items-center justify-between text-[10px] font-mono text-amber-300">
            <span>ESCUDO INACTIVO</span>
            <ScanLine className="w-3.5 h-3.5 text-cyan-300 group-hover:scale-110 transition-transform" aria-hidden="true" />
          </div>
        </button>

        {/* Right: Clear Typographic Hierarchy + Primary CTA */}
        <div className="flex-1 min-w-0 flex flex-col justify-between gap-3 text-center sm:text-left">
          <div className="space-y-1">
            <div className="inline-flex sm:flex items-center justify-center sm:justify-start gap-1.5 text-[11px] font-mono font-bold tracking-[0.12em] uppercase text-amber-700 dark:text-amber-300">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Escudo médico sin activar · Ficha oculta</span>
            </div>

            <h2 className="text-xl sm:text-2xl font-black font-heading tracking-wide text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              FICHA DE ASISTENCIA PERSONAL Y QR SOS
            </h2>

            <p className="text-xs sm:text-sm text-slate-600 dark:text-[#b4c9ec] leading-relaxed">
              Tocá para cargar tu foto, grupo sanguíneo y contactos de auxilio. Al guardar, todo el formulario se oculta bajo PIN automáticamente.
            </p>
          </div>

          {/* Unboxed clean metadata sequence */}
          <div className="text-[11px] font-medium text-slate-600 dark:text-[#8eb2e5] flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
            <span>1. Foto o selfie</span>
            <span aria-hidden="true">·</span>
            <span>2. Datos vitales</span>
            <span aria-hidden="true">·</span>
            <span>3. Clave PIN y QR</span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-0.5">
            <button
              type="button"
              onClick={() => {
                playChirp('click');
                onOpenRegistration();
              }}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 via-[#1e5bff] to-sky-500 hover:brightness-110 text-white font-black font-heading tracking-wider uppercase text-sm sm:text-base flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 active:scale-[0.99] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            >
              <ScanLine className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Activar mi Credencial SOS</span>
              <ChevronRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>

            {onPreviewDemoSos && (
              <button
                type="button"
                onClick={() => {
                  playChirp('click');
                  onPreviewDemoSos();
                }}
                className="min-h-[44px] px-3 py-2 text-xs font-semibold text-sky-700 dark:text-cyan-300 hover:text-slate-950 dark:hover:text-white underline underline-offset-4 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
              >
                <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Ver ejemplo</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

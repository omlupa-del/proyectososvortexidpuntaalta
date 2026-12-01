import React, { useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ShieldCheck,
  Stethoscope,
  Activity,
  Pill,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { MedicalRecord } from '../utils/medicalData';
import { analyzeSmartTriage, TriagePriorityItem } from '../utils/triageHelper';

interface SmartTriagePanelProps {
  record: MedicalRecord;
}

function getUrgencyBadgeStyles(urgency: TriagePriorityItem['urgency']): {
  card: string;
  badge: string;
  rank: string;
  titleText: string;
} {
  switch (urgency) {
    case 'critico':
      return {
        card: 'bg-red-50/90 dark:bg-[#22070d] border-red-400 dark:border-red-500/70',
        badge: 'bg-red-600 text-white border border-red-400',
        rank: 'bg-red-600 text-white',
        titleText: 'text-red-950 dark:text-red-50'
      };
    case 'alto':
      return {
        card: 'bg-amber-50/90 dark:bg-[#1e1305] border-amber-400 dark:border-amber-500/70',
        badge: 'bg-amber-400 text-slate-950 border border-amber-300',
        rank: 'bg-amber-500 text-slate-950',
        titleText: 'text-amber-950 dark:text-amber-50'
      };
    default:
      return {
        card: 'bg-sky-50/90 dark:bg-[#071836] border-sky-400 dark:border-cyan-500/60',
        badge: 'bg-sky-600 text-white border border-sky-400',
        rank: 'bg-sky-600 text-white',
        titleText: 'text-slate-900 dark:text-cyan-50'
      };
  }
}

function renderCategoryOrUrgencyIcon(item: TriagePriorityItem) {
  if (item.category === 'Medicación de Riesgo' || item.category === 'Medicación Habitual') {
    return <Pill className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
  if (item.urgency === 'critico') {
    return <AlertOctagon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
  if (item.urgency === 'alto') {
    return <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
  return <Stethoscope className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
}

export const SmartTriagePanel: React.FC<SmartTriagePanelProps> = ({ record }) => {
  const triage = useMemo(() => analyzeSmartTriage(record), [record]);
  const [showRawText, setShowRawText] = useState<boolean>(false);

  const hasEnf = Boolean(record.enf?.trim());
  const hasMed = Boolean(record.med?.trim());

  return (
    <section
      aria-label="Asistente de triage inteligente: alergias, condiciones y medicación"
      className="relative rounded-2xl bg-white dark:bg-[#060d20] border-2 border-red-400/80 dark:border-red-500/60 shadow-xl p-3.5 sm:p-4 space-y-3"
    >
      {/* Centered Module Top Header */}
      <div className="flex flex-col items-center text-center gap-1 border-b border-slate-200 dark:border-[#162d59] pb-2.5">
        <div className="flex items-center justify-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-red-600 text-white flex items-center justify-center shadow-sm shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <h2 className="text-sm sm:text-base font-black font-heading uppercase tracking-wide text-slate-900 dark:text-white">
            Triage · Alergias y Medicación
          </h2>
        </div>
        <p className="text-xs text-slate-600 dark:text-[#9db6dd]">
          {triage.topPriorities.length > 0
            ? `Prioridades clínicas detectadas (Top ${triage.topPriorities.length}${
                triage.totalDetected > 3 ? ` de ${triage.totalDetected}` : ''
              } por nivel de urgencia)`
            : 'Resumen único de alergias, patologías previas y medicación habitual'}
        </p>
      </div>

      {triage.topPriorities.length > 0 ? (
        <ol className="space-y-2.5">
          {triage.topPriorities.map((item, idx) => {
            const styles = getUrgencyBadgeStyles(item.urgency);
            return (
              <li
                key={item.id}
                className={`p-3 rounded-xl border ${styles.card} transition-colors`}
              >
                <div className="flex items-start justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`w-6 h-6 rounded-lg font-mono tabular-nums text-xs font-black flex items-center justify-center shrink-0 ${styles.rank}`}
                      aria-label={`Prioridad ${idx + 1}`}
                    >
                      #{idx + 1}
                    </span>
                    <div className="min-w-0">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                        {item.category}
                      </span>
                      <h3 className={`text-sm sm:text-base font-black leading-snug break-words ${styles.titleText}`}>
                        {item.title}
                      </h3>
                    </div>
                  </div>

                  {/* Color-coded urgency badge with icon + explicit text label */}
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider shrink-0 shadow-xs ${styles.badge}`}
                  >
                    {renderCategoryOrUrgencyIcon(item)}
                    <span>{item.urgencyLabel}</span>
                  </span>
                </div>

                <p className="mt-1.5 pl-8 text-xs text-slate-700 dark:text-slate-200 leading-snug">
                  {item.guidance}
                </p>
              </li>
            );
          })}
        </ol>
      ) : (
        <div className="p-3.5 rounded-xl bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-300 dark:border-emerald-500/40 flex flex-col items-center text-center gap-1.5">
          <ShieldCheck className="w-5 h-5 text-emerald-700 dark:text-emerald-400" />
          <p className="text-xs sm:text-sm font-bold text-emerald-900 dark:text-emerald-100">
            Sin alergias, patologías ni medicación habitual declarada
          </p>
          <p className="text-[11px] text-emerald-800/90 dark:text-emerald-200/80">
            Verificá signos vitales, nivel de conciencia y el grupo sanguíneo arriba mientras llega el 107.
          </p>
        </div>
      )}

      {/* Additional clinical items beyond Top 3 (shown ONLY if >3 items exist, never duplicating Top 3) */}
      {triage.remainingItems.length > 0 && (
        <div className="pt-2.5 border-t border-slate-200 dark:border-[#162d59] space-y-2">
          <p className="text-[11px] font-mono font-bold uppercase tracking-wider text-sky-700 dark:text-cyan-300 text-center">
            Otros datos declarados ({triage.remainingItems.length})
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {triage.remainingItems.map((item) => (
              <li
                key={item.id}
                className="p-2.5 rounded-xl bg-slate-50 dark:bg-[#08132c] border border-slate-200 dark:border-[#1a3366] flex items-start justify-between gap-2"
              >
                <div className="min-w-0">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {item.category}
                  </span>
                  <span className="block text-xs sm:text-sm font-bold text-slate-900 dark:text-white break-words">
                    {item.title}
                  </span>
                </div>
                <span className="text-[10px] font-mono font-bold uppercase text-slate-600 dark:text-cyan-300 shrink-0">
                  {item.urgencyLabel}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Missing half note + optional literal declaration toggle (zero redundancy by default) */}
      {(hasEnf || hasMed) && (
        <div className="pt-2 border-t border-slate-200 dark:border-[#162d59] flex flex-col items-center gap-2 text-center">
          {(!hasEnf || !hasMed) && (
            <p className="text-[11px] text-slate-600 dark:text-[#9db6dd] font-medium">
              {!hasEnf
                ? 'Sin alergias ni patologías previas declaradas.'
                : 'Sin medicación habitual declarada.'}
            </p>
          )}

          <button
            type="button"
            onClick={() => setShowRawText((v) => !v)}
            className="text-[11px] font-semibold text-sky-700 dark:text-cyan-300 hover:underline inline-flex items-center gap-1"
          >
            {showRawText ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Ocultar declaración literal de la ficha</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Ver declaración literal completa de la ficha</span>
              </>
            )}
          </button>

          {showRawText && (
            <div className="w-full text-left p-3 rounded-xl bg-slate-50 dark:bg-[#08132c] border border-slate-200 dark:border-[#1a3366] space-y-1.5 text-xs">
              <div>
                <span className="font-bold text-amber-700 dark:text-amber-300">
                  Alergias y enfermedades previas:{' '}
                </span>
                <span className="text-slate-900 dark:text-white">
                  {record.enf || 'Ninguna declarada'}
                </span>
              </div>
              <div>
                <span className="font-bold text-sky-700 dark:text-cyan-300">
                  Medicación habitual:{' '}
                </span>
                <span className="text-slate-900 dark:text-white">
                  {record.med || 'No refiere medicación habitual'}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

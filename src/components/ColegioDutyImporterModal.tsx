import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Sparkles,
  Calendar,
  CheckCircle2,
  AlertCircle,
  FileText,
  Save,
  Trash2,
  Info,
  Mail
} from 'lucide-react';
import {
  PUNTA_ALTA_PHARMACIES,
  parseColegioDutyRoster,
  saveFullDutySchedule,
  getPuntaAltaTimeParts
} from '../data/puntaAltaData';
import { playChirp } from '../utils/callHandler';
import { useAuth } from '../context/AuthContext';

const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export interface ColegioEmailDraftInput {
  id: string;
  source: 'yahoo_imap' | 'webhook';
  sender: string;
  subject: string;
  receivedAt: string;
  rawText: string;
  detectedMonth: number;
  detectedYear: number;
  matchedCount: number;
  hasPdfAttachment?: boolean;
  attachmentNote?: string;
}

interface ColegioDutyImporterModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportComplete?: () => void;
  onDraftApplied?: () => void;
  initialDraft?: ColegioEmailDraftInput | null;
  adminPin?: string;
}

export const ColegioDutyImporterModal: React.FC<ColegioDutyImporterModalProps> = ({
  isOpen,
  onClose,
  onImportComplete,
  onDraftApplied,
  initialDraft,
  adminPin
}) => {
  const { isAdmin, signInWithGoogle } = useAuth();
  const nowParts = getPuntaAltaTimeParts(new Date());
  const [selectedMonth, setSelectedMonth] = useState<number>(nowParts.month);
  const [selectedYear, setSelectedYear] = useState<number>(nowParts.year);
  const [rawText, setRawText] = useState<string>('');
  const [parsedSchedule, setParsedSchedule] = useState<Record<string, string[]>>({});
  const [unrecognized, setUnrecognized] = useState<string[]>([]);
  const [isProcessed, setIsProcessed] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [saveFeedback, setSaveFeedback] = useState<{ type: 'cloud' | 'local' | 'error'; text: string } | null>(null);
  const wasDraftModeRef = useRef<boolean>(false);

  useEffect(() => {
    if (!isOpen) return;
    setSaveFeedback(null);

    if (initialDraft) {
      wasDraftModeRef.current = true;
      setSelectedMonth(initialDraft.detectedMonth);
      setSelectedYear(initialDraft.detectedYear);
      setRawText(initialDraft.rawText);
      const result = parseColegioDutyRoster(
        initialDraft.rawText,
        initialDraft.detectedYear,
        initialDraft.detectedMonth
      );
      setParsedSchedule(result.schedule);
      setUnrecognized(result.unrecognizedLines);
      setIsProcessed(true);
    } else if (wasDraftModeRef.current) {
      wasDraftModeRef.current = false;
      setRawText('');
      setParsedSchedule({});
      setUnrecognized([]);
      setIsProcessed(false);
    }
  }, [isOpen, initialDraft]);

  if (!isOpen) return null;

  const selectedMonthLabel = `${MONTH_NAMES[selectedMonth - 1] || 'Mes'} ${selectedYear}`;

  const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
  const allDateKeys = Array.from({ length: daysInMonth }, (_, i) => {
    const day = String(i + 1).padStart(2, '0');
    const month = String(selectedMonth).padStart(2, '0');
    return `${selectedYear}-${month}-${day}`;
  });

  const handleParse = () => {
    if (!rawText.trim()) return;
    playChirp('click');
    const result = parseColegioDutyRoster(rawText, selectedYear, selectedMonth);
    setParsedSchedule(result.schedule);
    setUnrecognized(result.unrecognizedLines);
    setIsProcessed(true);
    playChirp('success');
  };

  const handleTogglePharmacy = (dateKey: string, pharmacyId: string) => {
    setParsedSchedule((prev) => {
      const current = prev[dateKey] || [];
      const updated = current.includes(pharmacyId)
        ? current.filter((id) => id !== pharmacyId)
        : [...current, pharmacyId];
      return {
        ...prev,
        [dateKey]: updated
      };
    });
  };

  const handleClearDay = (dateKey: string) => {
    setParsedSchedule((prev) => {
      const copy = { ...prev };
      delete copy[dateKey];
      return copy;
    });
  };

  const handleSave = async () => {
    const dayCount = Object.keys(parsedSchedule).length;
    if (dayCount === 0) return;
    setIsSaving(true);
    setSaveFeedback(null);
    playChirp('click');
    try {
      const res = await saveFullDutySchedule(parsedSchedule, adminPin);

      if (res.syncedToCloud) {
        playChirp('success');
        if (initialDraft) {
          onDraftApplied?.();
        }
        setSaveFeedback({
          type: 'cloud',
          text: `Cronograma de ${dayCount} días publicado en la nube. Ya se ve en Netlify y en todos los celulares.`
        });
        setTimeout(() => {
          onImportComplete?.();
          onClose();
        }, 1600);
      } else {
        playChirp('click');
        onImportComplete?.();
        setSaveFeedback({
          type: 'local',
          text:
            res.error ||
            'Se guardó solo en este dispositivo. Conectá Google Admin para publicarlo en Netlify y celulares.'
        });
      }
    } catch {
      setSaveFeedback({
        type: 'error',
        text: 'Error al guardar o sincronizar el cronograma.'
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConnectGoogleAndRetry = async () => {
    try {
      await signInWithGoogle();
      await handleSave();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/unauthorized-domain/i.test(msg)) {
        setSaveFeedback({
          type: 'error',
          text: 'Este dominio todavía no está autorizado en Firebase Auth (Authorized domains). Agregalo en Firebase Console o publicá desde el panel de vista previa.'
        });
      } else {
        setSaveFeedback({
          type: 'error',
          text: 'No se pudo completar el inicio de sesión con Google Admin.'
        });
      }
    }
  };

  const handleLoadSample = () => {
    const sample = `TURNOS DE FARMACIAS DE CNEL.ROSALES
NOVIEMBRE 2026 (Horario: 8:30 a 8:30 hs)

DOMINGO 1: FONTANARROSA - PALAVECINO - BUSINELLI
LUNES 2: VERON - PUNTA ALTA
MARTES 3: DEL PUERTO - GALENO
MIÉRCOLES 4: CURIE - DEL BARRIO
JUEVES 5: FONTANARROSA - MARQUES
VIERNES 6: BUSINELLI - DE DIOS
SÁBADO 7: GALENO - DEL PUERTO
DOMINGO 8: GALENO - BARRRESI - PUNTA ALTA
LUNES 9: ARGENTINA - VERON
MARTES 10: AUSILI - ZANDONADI
MIÉRCOLES 11: EL AGUILA - PEREYRA
JUEVES 12: DEL PUERTO - GALENO
VIERNES 13: DEL BARRIO - GARCIA
SÁBADO 14: ZANDONADI - BARRESI - AUSILI
DOMINGO 15: ZANDONADI - PEREYRA - DEL LEON
LUNES 16: FONTANARROSA - PALAVECINO
MARTES 17: BUSINELLI - DEL LEON
MIÉRCOLES 18: ARGENTINA - MACIEL
JUEVES 19: AUSILI - BARRESI
VIERNES 20: PUNTA ALTA - PEREYRA
SÁBADO 21: DEL BARRIO - DEL LEON - BUSINELLI
DOMINGO 22: DE DIOS - AUSILI - MACIEL
LUNES 23: DEL PUERTO - GALENO
MARTES 24: CURIE - GARCIA
MIÉRCOLES 25: MARQUES - PALAVECINO
JUEVES 26: DE DIOS - BARRESI
VIERNES 27: MACIEL - VERON
SÁBADO 28: CURIE - DE DIOS - GARCIA
DOMINGO 29: CURIE - BARRESI - GARCIA
LUNES 30: ZANDONADI - BARRESI`;
    setRawText(sample);
  };

  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/70 dark:bg-black/85 backdrop-blur-md p-3 sm:p-5 overflow-y-auto animate-fade-in">
      <div className="bg-slate-50 dark:bg-[#030919] border-2 border-sky-300 dark:border-cyan-400/80 rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden">
        
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-white dark:from-[#071330] to-slate-50 dark:to-[#0a1e4a] border-b border-slate-300 dark:border-[#1e4594] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-cyan-500/20 border border-cyan-400 flex items-center justify-center text-sky-700 dark:text-cyan-300">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-wide flex items-center gap-2">
                <span>Colegio de Farmacéuticos</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-sky-100 dark:bg-cyan-500/20 text-sky-700 dark:text-cyan-300 border border-cyan-500/30 font-normal">
                  Punta Alta
                </span>
              </h3>
              <p className="text-xs text-slate-600 dark:text-[#9db6dd]">
                Ingresador Automático de Guardias de 24 hs (08:30 a 08:30 hs)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-600 dark:text-gray-400 hover:text-slate-950 dark:hover:text-white transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {initialDraft && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/35 border border-emerald-300 dark:border-emerald-500/40 text-xs space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 font-bold text-emerald-800 dark:text-emerald-300">
                  <Mail className="w-4 h-4 shrink-0" />
                  <span>
                    Borrador detectado automáticamente desde{' '}
                    {initialDraft.source === 'yahoo_imap' ? 'Yahoo Mail' : 'Webhook de Correo'}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-emerald-700 dark:text-emerald-300 tabular-nums">
                  {new Date(initialDraft.receivedAt).toLocaleString('es-AR')}
                </span>
              </div>
              <p className="text-slate-700 dark:text-slate-200 break-words">
                <span className="font-semibold">Asunto:</span> {initialDraft.subject}
              </p>
              <p className="text-slate-600 dark:text-slate-300 text-[11px] break-words">
                <span className="font-semibold">Remitente:</span> {initialDraft.sender}
              </p>
              {initialDraft.attachmentNote && (
                <p className="p-2 rounded-lg bg-amber-100/80 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200 text-[11px]">
                  {initialDraft.attachmentNote}
                </p>
              )}
            </div>
          )}

          {/* Instrucciones y Mes */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white dark:bg-[#071536] p-3.5 rounded-xl border border-sky-300 dark:border-cyan-500/20 text-xs">
            <div className="flex items-start gap-2.5">
              <Info className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-slate-900 dark:text-white">¿Cómo funciona?</span>
                <p className="text-slate-600 dark:text-[#9db6dd] text-[11px] mt-0.5">
                  Copiá el texto del correo que te mandó el Colegio de Farmacéuticos (o escribí los días) y pegalo acá. El sistema reconocerá automáticamente los números de día y los nombres de las 20 farmacias oficiales de Punta Alta.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
              <span className="text-slate-600 dark:text-gray-400 text-xs">Mes:</span>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(Number(e.target.value))}
                className="px-2.5 py-1 bg-sky-50 dark:bg-cyan-950 border border-sky-400 dark:border-cyan-400 text-sky-800 dark:text-cyan-200 font-bold rounded-lg text-xs focus:outline-none"
                aria-label="Seleccionar mes"
              >
                {MONTH_NAMES.map((mName, idx) => (
                  <option key={mName} value={idx + 1}>
                    {mName}
                  </option>
                ))}
              </select>
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="px-2.5 py-1 bg-sky-50 dark:bg-cyan-950 border border-sky-400 dark:border-cyan-400 text-sky-800 dark:text-cyan-200 font-bold rounded-lg text-xs focus:outline-none"
                aria-label="Seleccionar año"
              >
                {[2025, 2026, 2027, 2028].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Textarea para pegar el correo */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-400" />
                <span>Pegar acá el contenido del correo del Colegio:</span>
              </label>
              <button
                type="button"
                onClick={handleLoadSample}
                className="text-[11px] text-sky-700 dark:text-cyan-300 hover:underline"
              >
                Cargar formato de prueba
              </button>
            </div>
            <textarea
              rows={6}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Ejemplo:&#10;01/11: Farmacia García y Maciel&#10;02/11: Marqués y Palavecino&#10;03/11: De Dios y Del León..."
              className="w-full p-3 rounded-xl bg-slate-50 dark:bg-[#040a1b] border border-slate-300 dark:border-[#1e4594] text-xs font-mono text-sky-800 dark:text-cyan-100 placeholder-slate-400 dark:placeholder-gray-500 focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
            />
          </div>

          {/* Botón de análisis automático */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <button
              type="button"
              onClick={handleParse}
              disabled={!rawText.trim()}
              className="py-2 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-40 text-black font-black text-xs flex items-center gap-2 shadow-lg transition active:scale-95"
            >
              <Sparkles className="w-4 h-4" />
              <span>⚡ Analizar y Detectar Farmacias Automáticamente</span>
            </button>

            {isProcessed && (
              <span className="text-xs text-emerald-700 dark:text-emerald-400 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>{Object.keys(parsedSchedule).length} de {daysInMonth} días asignados</span>
              </span>
            )}
          </div>

          {/* Warning de líneas no reconocidas si las hubiera */}
          {unrecognized.length > 0 && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-500/40 text-xs text-amber-800 dark:text-amber-200">
              <div className="flex items-center gap-1.5 font-bold mb-1">
                <AlertCircle className="w-4 h-4 text-amber-700 dark:text-amber-400" />
                <span>{unrecognized.length} líneas no contenían fecha o nombre claro de farmacia:</span>
              </div>
              <ul className="list-disc list-inside text-[11px] text-amber-700 dark:text-amber-300/80 max-h-24 overflow-y-auto space-y-0.5">
                {unrecognized.slice(0, 5).map((u, i) => (
                  <li key={i} className="truncate">{u}</li>
                ))}
                {unrecognized.length > 5 && <li>... y {unrecognized.length - 5} más</li>}
              </ul>
            </div>
          )}

          {/* Tabla de días del mes seleccionado */}
          {isProcessed && (
            <div className="space-y-3 pt-2">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-sky-700 dark:text-cyan-400" />
                  <span>Cronograma Detectado de {selectedMonthLabel} (Revisión interactiva)</span>
                </h4>
                <span className="text-[11px] text-slate-600 dark:text-gray-400">Podés hacer clic en cualquier farmacia para añadirla o quitarla</span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-h-80 overflow-y-auto pr-1">
                {allDateKeys.map((dateKey) => {
                  const dayNum = parseInt(dateKey.split('-')[2], 10);
                  const dObj = new Date(selectedYear, selectedMonth - 1, dayNum);
                  const dayName = dObj.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric' });
                  const assignedIds = parsedSchedule[dateKey] || [];

                  return (
                    <div
                      key={dateKey}
                      className={`p-2.5 rounded-xl border text-xs transition ${
                        assignedIds.length > 0
                          ? 'bg-white dark:bg-[#071330] border-sky-300 dark:border-cyan-500/40'
                          : 'bg-slate-100 dark:bg-black/30 border-red-300 dark:border-red-500/30'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="font-bold text-sky-700 dark:text-cyan-300 capitalize">
                          {dayName} ({dateKey})
                        </span>
                        {assignedIds.length > 0 ? (
                          <button
                            type="button"
                            onClick={() => handleClearDay(dateKey)}
                            className="text-slate-500 dark:text-gray-500 hover:text-red-400 text-[10px]"
                            title="Limpiar este día"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        ) : (
                          <span className="text-[10px] text-red-700 dark:text-red-400 font-bold">Sin asignar</span>
                        )}
                      </div>

                      {/* Chips de farmacias asignadas */}
                      <div className="flex flex-wrap gap-1 mb-2">
                        {assignedIds.map((id) => {
                          const ph = PUNTA_ALTA_PHARMACIES.find((p) => p.id === id);
                          return (
                            <span
                              key={id}
                              onClick={() => handleTogglePharmacy(dateKey, id)}
                              className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-400 text-emerald-800 dark:text-emerald-200 text-[11px] font-bold flex items-center gap-1 cursor-pointer hover:bg-red-500/20 hover:border-red-400 hover:text-red-200 transition"
                              title="Hacé clic para remover"
                            >
                              {ph?.name || id}
                              <X className="w-2.5 h-2.5" />
                            </span>
                          );
                        })}
                      </div>

                      {/* Selector rápido de agregar farmacia a este día */}
                      <details className="text-[10px] text-slate-600 dark:text-gray-400">
                        <summary className="cursor-pointer hover:text-sky-800 dark:hover:text-cyan-300 text-[10px]">
                          + Agregar/Cambiar farmacia en este día
                        </summary>
                        <div className="grid grid-cols-2 gap-1 mt-1.5 p-1.5 bg-slate-50 dark:bg-[#030919] rounded-lg max-h-32 overflow-y-auto">
                          {PUNTA_ALTA_PHARMACIES.map((p) => {
                            const isAssigned = assignedIds.includes(p.id);
                            return (
                              <button
                                key={p.id}
                                type="button"
                                onClick={() => handleTogglePharmacy(dateKey, p.id)}
                                className={`text-left p-1 rounded text-[10px] truncate transition ${
                                  isAssigned
                                    ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-bold'
                                    : 'hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-600 dark:text-gray-400'
                                }`}
                              >
                                {isAssigned ? '✓ ' : '+ '}{p.name.replace('Farmacia ', '')}
                              </button>
                            );
                          })}
                        </div>
                      </details>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Feedback message */}
          {saveFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-semibold flex flex-col sm:flex-row items-center justify-between gap-2.5 ${
                saveFeedback.type === 'cloud'
                  ? 'bg-emerald-50 dark:bg-emerald-950 border-emerald-400 text-emerald-800 dark:text-emerald-200'
                  : saveFeedback.type === 'local'
                    ? 'bg-amber-50 dark:bg-amber-950/70 border-amber-400 text-amber-900 dark:text-amber-200'
                    : 'bg-red-50 dark:bg-red-950/70 border-red-400 text-red-800 dark:text-red-200'
              }`}
            >
              <span>{saveFeedback.text}</span>
              {saveFeedback.type === 'local' && !isAdmin && (
                <button
                  type="button"
                  onClick={handleConnectGoogleAndRetry}
                  disabled={isSaving}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 text-slate-950 font-bold text-xs border border-amber-400 shrink-0 transition"
                >
                  Conectar Google Admin y publicar
                </button>
              )}
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="p-4 bg-white dark:bg-[#071330] border-t border-slate-300 dark:border-[#1e4594] flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 rounded-xl hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-700 dark:text-gray-300 text-xs"
          >
            Cerrar
          </button>

          <button
            type="button"
            onClick={handleSave}
            disabled={Object.keys(parsedSchedule).length === 0 || isSaving}
            className="py-2.5 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-black font-black text-xs flex items-center gap-2 shadow-lg transition active:scale-95"
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving
                ? 'Guardando...'
                : `💾 Guardar y Activar Cronograma (${Object.keys(parsedSchedule).length} días)`}
            </span>
          </button>
        </div>

      </div>
    </div>
  );
};

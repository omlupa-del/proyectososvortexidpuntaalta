import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  CloudUpload,
  CheckCircle2,
  Pencil,
  RotateCcw,
  Check,
  X,
  FileSpreadsheet,
  AlertTriangle
} from 'lucide-react';
import {
  PUNTA_ALTA_PHARMACIES,
  DutyMonthDayBreakdown,
  getDutyMonthBreakdown,
  getPuntaAltaTimeParts,
  getPendingDutySyncCount,
  saveCustomDutyOverride,
  clearCustomDutyOverride,
  syncDutyScheduleFromServer,
  syncPendingDutyOverridesToCloud
} from '../data/puntaAltaData';
import {
  DutyScheduleDoc,
  fetchDutySchedulesFromFirestore
} from '../firebase/firestoreService';
import { playChirp } from '../utils/callHandler';

const MONTH_NAMES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

interface MissionDutySchedulePanelProps {
  adminPin: string;
  isAdmin: boolean;
  onSignInGoogle: () => void;
  onOpenImporter: () => void;
}

export const MissionDutySchedulePanel: React.FC<MissionDutySchedulePanelProps> = ({
  adminPin,
  isAdmin,
  onSignInGoogle,
  onOpenImporter
}) => {
  const initialPa = useMemo(() => getPuntaAltaTimeParts(new Date()), []);
  const [selectedYear, setSelectedYear] = useState<number>(initialPa.year);
  const [selectedMonth, setSelectedMonth] = useState<number>(initialPa.month);
  const [filterMode, setFilterMode] = useState<'all' | 'modified'>('all');
  const [cloudDocs, setCloudDocs] = useState<DutyScheduleDoc[]>([]);
  const [loadingCloud, setLoadingCloud] = useState<boolean>(false);
  const [pushingPending, setPushingPending] = useState<boolean>(false);
  const [editingDateKey, setEditingDateKey] = useState<string | null>(null);
  const [draftPharmacyIds, setDraftPharmacyIds] = useState<string[]>([]);
  const [savingRow, setSavingRow] = useState<boolean>(false);
  const [statusBanner, setStatusBanner] = useState<{
    tone: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const pharmacyMap = useMemo(() => {
    const map = new Map<string, (typeof PUNTA_ALTA_PHARMACIES)[number]>();
    for (const p of PUNTA_ALTA_PHARMACIES) {
      map.set(p.id, p);
    }
    return map;
  }, []);

  const refreshCloudAndLocal = useCallback(async (showFeedback = false) => {
    setLoadingCloud(true);
    try {
      await syncDutyScheduleFromServer();
      const docs = await fetchDutySchedulesFromFirestore();
      setCloudDocs(docs);
      setRefreshTick((t) => t + 1);
      if (showFeedback) {
        playChirp('success');
        setStatusBanner({
          tone: 'ok',
          text: `Cronograma verificado con la nube (${docs.length} ${docs.length === 1 ? 'fecha modificada guardada' : 'fechas modificadas guardadas'} en Firestore).`
        });
      }
    } catch {
      if (showFeedback) {
        setStatusBanner({
          tone: 'warn',
          text: 'No se pudo consultar Firestore en este momento; mostrando datos guardados en el dispositivo.'
        });
      }
    } finally {
      setLoadingCloud(false);
    }
  }, []);

  useEffect(() => {
    void refreshCloudAndLocal(false);
    const onDutyUpdated = () => {
      setRefreshTick((t) => t + 1);
    };
    window.addEventListener('vortex_duty_updated', onDutyUpdated);
    return () => window.removeEventListener('vortex_duty_updated', onDutyUpdated);
  }, [refreshCloudAndLocal]);

  const monthRows = useMemo<DutyMonthDayBreakdown[]>(() => {
    void refreshTick;
    return getDutyMonthBreakdown(selectedYear, selectedMonth, cloudDocs);
  }, [selectedYear, selectedMonth, cloudDocs, refreshTick]);

  const pendingSyncTotal = useMemo(() => {
    void refreshTick;
    return getPendingDutySyncCount();
  }, [refreshTick]);

  const modifiedRows = useMemo(
    () => monthRows.filter((r) => r.isModifiedFromBase || r.hasOverride),
    [monthRows]
  );

  const syncedInMonthCount = useMemo(
    () => monthRows.filter((r) => r.isSyncedInCloud).length,
    [monthRows]
  );

  const latestModifiedRow = useMemo(() => {
    const candidates = monthRows.filter(
      (r) => (r.isModifiedFromBase || r.hasOverride || r.isSyncedInCloud) && r.cloudUpdatedAt
    );
    if (candidates.length > 0) {
      return [...candidates].sort((a, b) =>
        (b.cloudUpdatedAt || '').localeCompare(a.cloudUpdatedAt || '')
      )[0];
    }
    return modifiedRows[modifiedRows.length - 1] || null;
  }, [monthRows, modifiedRows]);

  const displayedRows = useMemo(() => {
    if (filterMode === 'modified') {
      return modifiedRows;
    }
    return monthRows;
  }, [filterMode, monthRows, modifiedRows]);

  const handleStepMonth = (delta: number) => {
    playChirp('click');
    setEditingDateKey(null);
    const nextDate = new Date(selectedYear, selectedMonth - 1 + delta, 1);
    setSelectedYear(nextDate.getFullYear());
    setSelectedMonth(nextDate.getMonth() + 1);
  };

  const handlePushPending = async () => {
    setPushingPending(true);
    playChirp('click');
    try {
      const res = await syncPendingDutyOverridesToCloud();
      await refreshCloudAndLocal(false);
      if (res.error) {
        setStatusBanner({ tone: 'warn', text: res.error });
      } else if (res.pushedCount + res.deletedCount > 0) {
        playChirp('success');
        setStatusBanner({
          tone: 'ok',
          text: `✔ Subidos ${res.pushedCount} cambios y ${res.deletedCount} restablecimientos a Firestore.`
        });
      } else {
        setStatusBanner({
          tone: 'ok',
          text: 'Todos los cambios de turnos ya están sincronizados con la nube.'
        });
      }
    } finally {
      setPushingPending(false);
    }
  };

  const handleStartEdit = (row: DutyMonthDayBreakdown) => {
    playChirp('click');
    setEditingDateKey(row.dateKey);
    setDraftPharmacyIds([...row.pharmacyIds]);
  };

  const handleToggleDraftPharmacy = (pharmacyId: string) => {
    playChirp('click');
    setDraftPharmacyIds((prev) =>
      prev.includes(pharmacyId)
        ? prev.filter((id) => id !== pharmacyId)
        : [...prev, pharmacyId]
    );
  };

  const handleSaveRowEdit = async (dateKey: string) => {
    if (draftPharmacyIds.length === 0) {
      setStatusBanner({
        tone: 'err',
        text: 'Seleccioná al menos 1 farmacia para guardar el turno de ese día.'
      });
      return;
    }
    setSavingRow(true);
    try {
      const res = await saveCustomDutyOverride(dateKey, draftPharmacyIds, adminPin);
      await refreshCloudAndLocal(false);
      setEditingDateKey(null);
      playChirp('success');
      setStatusBanner({
        tone: res.syncedToCloud ? 'ok' : 'warn',
        text: res.syncedToCloud
          ? `✔ Turno del ${dateKey} modificado y publicado en la nube para todos los usuarios.`
          : `Turno del ${dateKey} guardado localmente.${res.error ? ` ${res.error}` : ''}`
      });
    } finally {
      setSavingRow(false);
    }
  };

  const handleResetRowToBase = async (dateKey: string) => {
    setSavingRow(true);
    playChirp('click');
    try {
      const res = await clearCustomDutyOverride(dateKey, adminPin);
      await refreshCloudAndLocal(false);
      setEditingDateKey(null);
      playChirp('success');
      setStatusBanner({
        tone: res.syncedToCloud || !res.error ? 'ok' : 'warn',
        text: res.syncedToCloud
          ? `✔ Día ${dateKey} restablecido al cronograma base oficial.`
          : `Día ${dateKey} restablecido localmente.${res.error ? ` ${res.error}` : ''}`
      });
    } finally {
      setSavingRow(false);
    }
  };

  const formatShortPharmacies = (ids: string[]) =>
    ids
      .map((id) => pharmacyMap.get(id)?.name.replace(/^Farmacia\s+/i, '') || id)
      .join(' · ');

  return (
    <section className="p-4 rounded-xl bg-white dark:bg-[#0B111E] border border-slate-200 dark:border-[#1C2A45] space-y-4">
      {/* Header & Main Actions */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Calendar className="w-4 h-4 text-sky-700 dark:text-cyan-400 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Auditoría y Detalle Mensual de Farmacias de Turno
            </h3>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Revisá día por día las farmacias activas de {MONTH_NAMES_ES[selectedMonth - 1]} {selectedYear}, verificá qué fechas fueron modificadas respecto al cronograma base y editá cualquier día al instante.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loadingCloud}
            onClick={() => void refreshCloudAndLocal(true)}
            className="min-h-[36px] py-1.5 px-3 rounded-lg bg-slate-50 dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-xs font-semibold text-sky-700 dark:text-cyan-300 flex items-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingCloud ? 'animate-spin' : ''}`} />
            <span>{loadingCloud ? 'Verificando…' : 'Verificar Nube'}</span>
          </button>

          {pendingSyncTotal > 0 && (
            <button
              type="button"
              disabled={pushingPending}
              onClick={handlePushPending}
              className="min-h-[36px] py-1.5 px-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center gap-1.5 disabled:opacity-50"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{pushingPending ? 'Subiendo…' : `Subir pendientes (${pendingSyncTotal})`}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              playChirp('click');
              onOpenImporter();
            }}
            className="min-h-[36px] py-1.5 px-3 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Importar Circular</span>
          </button>
        </div>
      </div>

      {/* Admin Cloud Auth Warning if offline/not signed in */}
      {!isAdmin && (
        <div className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/35 border border-amber-300 dark:border-amber-500/40 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-amber-800 dark:text-amber-200">
            Conectá Google Admin para consultar/subir modificaciones globales en la nube (Firestore).
          </span>
          <button
            type="button"
            onClick={onSignInGoogle}
            className="px-2.5 py-1 rounded-md bg-white text-slate-950 font-semibold text-[11px] hover:bg-slate-200 shrink-0"
          >
            Conectar Google Admin
          </button>
        </div>
      )}

      {/* Month Navigator & Summary KPIs */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45]">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => handleStepMonth(-1)}
            aria-label="Mes anterior"
            className="p-1.5 rounded-lg bg-white dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#15223B]"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <select
            value={selectedMonth}
            onChange={(e) => {
              setEditingDateKey(null);
              setSelectedMonth(Number(e.target.value));
            }}
            aria-label="Seleccionar mes"
            className="py-1.5 px-2.5 rounded-lg bg-white dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-xs font-semibold text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
          >
            {MONTH_NAMES_ES.map((mName, idx) => (
              <option key={mName} value={idx + 1}>
                {mName}
              </option>
            ))}
          </select>

          <input
            type="number"
            min={2024}
            max={2035}
            value={selectedYear}
            onChange={(e) => {
              const val = Number(e.target.value);
              if (val >= 2024 && val <= 2035) {
                setEditingDateKey(null);
                setSelectedYear(val);
              }
            }}
            aria-label="Año"
            className="w-20 py-1.5 px-2 rounded-lg bg-white dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-xs font-mono text-center text-slate-900 dark:text-white focus:outline-none focus:border-sky-500 dark:focus:border-cyan-400"
          />

          <button
            type="button"
            onClick={() => handleStepMonth(1)}
            aria-label="Mes siguiente"
            className="p-1.5 rounded-lg bg-white dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#15223B]"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
          <span className="px-2 py-1 rounded-md bg-white dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300">
            {monthRows.length} días
          </span>
          <span
            className={`px-2 py-1 rounded-md border font-semibold ${
              modifiedRows.length > 0
                ? 'bg-amber-50 dark:bg-amber-500/15 border-amber-300 dark:border-amber-400/50 text-amber-800 dark:text-amber-300'
                : 'bg-white dark:bg-[#0E1627] border-slate-200 dark:border-[#1C2A45] text-slate-600 dark:text-slate-400'
            }`}
          >
            {modifiedRows.length} {modifiedRows.length === 1 ? 'modificado' : 'modificados'}
          </span>
          <span className="px-2 py-1 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-300 font-semibold">
            {syncedInMonthCount} en nube
          </span>

          <div className="flex items-center gap-1 p-0.5 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45]">
            <button
              type="button"
              onClick={() => setFilterMode('all')}
              className={`px-2 py-1 rounded-md text-[11px] font-sans font-semibold transition-colors ${
                filterMode === 'all'
                  ? 'bg-sky-100 dark:bg-cyan-500/20 text-sky-800 dark:text-cyan-200'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Todos ({monthRows.length})
            </button>
            <button
              type="button"
              onClick={() => setFilterMode('modified')}
              className={`px-2 py-1 rounded-md text-[11px] font-sans font-semibold transition-colors ${
                filterMode === 'modified'
                  ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Modificados ({modifiedRows.length})
            </button>
          </div>
        </div>
      </div>

      {/* Verification Highlight Banner */}
      <div
        className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
          modifiedRows.length > 0 || syncedInMonthCount > 0
            ? 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-500/40 text-emerald-900 dark:text-emerald-200'
            : 'bg-slate-50 dark:bg-[#080D18] border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300'
        }`}
      >
        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
        <div className="space-y-0.5">
          {modifiedRows.length > 0 || syncedInMonthCount > 0 ? (
            <>
              <div className="font-semibold">
                Se detectaron {modifiedRows.length} {modifiedRows.length === 1 ? 'cambio activo' : 'cambios activos'} sobre el calendario base en {MONTH_NAMES_ES[selectedMonth - 1]} {selectedYear}.
              </div>
              {latestModifiedRow && (
                <div className="text-[11px] opacity-90">
                  Última modificación detectada: <strong>{latestModifiedRow.dateKey}</strong> ({formatShortPharmacies(latestModifiedRow.pharmacyIds)})
                  {latestModifiedRow.cloudUpdatedAt
                    ? ` · Sincronizada ${new Date(latestModifiedRow.cloudUpdatedAt).toLocaleString('es-AR')}`
                    : ' · Guardada en este navegador'}
                </div>
              )}
            </>
          ) : (
            <div>
              No hay modificaciones manuales registradas para {MONTH_NAMES_ES[selectedMonth - 1]} {selectedYear}. Se está mostrando la tabla oficial del Colegio y la rotación base.
            </div>
          )}
        </div>
      </div>

      {statusBanner && (
        <div
          className={`p-2.5 rounded-lg border text-xs flex items-center justify-between gap-2 ${
            statusBanner.tone === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-500/40 text-emerald-800 dark:text-emerald-200'
              : statusBanner.tone === 'warn'
                ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-500/40 text-amber-800 dark:text-amber-200'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
          }`}
        >
          <span className="flex items-center gap-1.5">
            {statusBanner.tone !== 'ok' && <AlertTriangle className="w-3.5 h-3.5 shrink-0" />}
            <span>{statusBanner.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="p-0.5 opacity-70 hover:opacity-100"
            aria-label="Cerrar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Day-by-Day Table */}
      <div className="rounded-xl border border-slate-200 dark:border-[#1C2A45] overflow-hidden bg-slate-50 dark:bg-[#05080F]">
        {displayedRows.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-400">
            No hay días modificados en {MONTH_NAMES_ES[selectedMonth - 1]} {selectedYear}. Cambiá al filtro &quot;Todos&quot; o tocá &quot;Editar&quot; en cualquier día para modificarlo.
          </div>
        ) : (
          <div className="max-h-[430px] overflow-y-auto divide-y divide-slate-200 dark:divide-[#131C30]">
            {displayedRows.map((row) => {
              const isEditing = editingDateKey === row.dateKey;
              return (
                <div
                  key={row.dateKey}
                  className={`p-3 transition-colors ${
                    row.isActiveShiftNow
                      ? 'bg-sky-50/90 dark:bg-cyan-950/25'
                      : row.isModifiedFromBase
                        ? 'bg-amber-50/50 dark:bg-amber-950/15'
                        : 'bg-white dark:bg-[#080D18]'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    {/* Left: Date + Active Pharmacies */}
                    <div className="flex items-start gap-3 min-w-0 flex-1">
                      <div className="w-16 shrink-0 text-center py-1 px-1.5 rounded-lg bg-slate-100 dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] font-mono tabular-nums">
                        <div className="text-xs font-bold text-slate-900 dark:text-white">
                          {String(row.dayNumber).padStart(2, '0')}/{String(selectedMonth).padStart(2, '0')}
                        </div>
                        <div className="text-[10px] text-slate-600 dark:text-slate-400 uppercase">
                          {row.weekdayShort}
                        </div>
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {row.pharmacyIds.map((pid) => {
                            const ph = pharmacyMap.get(pid);
                            return (
                              <span
                                key={pid}
                                className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-xs font-semibold text-slate-900 dark:text-white"
                                title={ph ? `${ph.name} · ${ph.address}` : pid}
                              >
                                {ph ? ph.name.replace(/^Farmacia\s+/i, '') : pid}
                                {ph ? (
                                  <span className="font-normal text-[10px] text-slate-500 dark:text-slate-400 ml-1">
                                    ({ph.address.split('(')[0].trim()})
                                  </span>
                                ) : null}
                              </span>
                            );
                          })}
                        </div>

                        {row.isModifiedFromBase && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Base original ({row.baseSource === 'official' ? 'Colegio' : 'Rotación'}):{' '}
                            <span className="line-through">{formatShortPharmacies(row.basePharmacyIds)}</span>
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Right: Status Badges + Edit/Reset */}
                    <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2 shrink-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                        {row.isActiveShiftNow && (
                          <span className="px-2 py-0.5 rounded-md bg-cyan-500 text-slate-950 font-bold uppercase">
                            Turno Hoy
                          </span>
                        )}

                        {row.isModifiedFromBase ? (
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 dark:bg-amber-500/20 border border-amber-300 dark:border-amber-400/50 text-amber-800 dark:text-amber-300 font-bold uppercase">
                            Modificado
                          </span>
                        ) : row.hasOverride ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/20 border border-emerald-300 dark:border-emerald-400/50 text-emerald-800 dark:text-emerald-300 font-bold uppercase">
                            Confirmado
                          </span>
                        ) : row.activeSource === 'official' ? (
                          <span className="px-2 py-0.5 rounded-md bg-sky-100 dark:bg-sky-500/15 border border-sky-300 dark:border-sky-400/40 text-sky-800 dark:text-sky-300 font-semibold">
                            Oficial Colegio
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-slate-600 dark:text-slate-400">
                            Rotación base
                          </span>
                        )}

                        {row.isPendingSync ? (
                          <span className="text-amber-700 dark:text-amber-300 font-semibold">
                            ▲ Pendiente
                          </span>
                        ) : row.isSyncedInCloud ? (
                          <span
                            className="text-emerald-700 dark:text-emerald-400 font-semibold"
                            title={row.cloudUpdatedAt ? `Sincronizado: ${new Date(row.cloudUpdatedAt).toLocaleString('es-AR')}` : 'Guardado en Firestore'}
                          >
                            ● Nube OK
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {row.hasOverride && !isEditing && (
                          <button
                            type="button"
                            disabled={savingRow}
                            onClick={() => void handleResetRowToBase(row.dateKey)}
                            title="Restablecer al cronograma base original"
                            className="p-1.5 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-rose-50 dark:hover:bg-rose-950/50 border border-slate-200 dark:border-[#1C2A45] text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-300"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => (isEditing ? setEditingDateKey(null) : handleStartEdit(row))}
                          className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#0E1627] hover:bg-slate-100 dark:hover:bg-[#15223B] border border-slate-200 dark:border-[#1C2A45] text-xs font-semibold text-sky-700 dark:text-cyan-300 inline-flex items-center gap-1"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{isEditing ? 'Cerrar' : 'Editar'}</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Inline Multi-Pharmacy Day Editor */}
                  {isEditing && (
                    <div className="mt-3 p-3 rounded-xl bg-slate-50 dark:bg-[#0B111E] border border-sky-300 dark:border-cyan-500/40 space-y-3">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          Editando guardia del {row.dateKey} (08:30 a 08:30 hs) · Seleccionadas: {draftPharmacyIds.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setDraftPharmacyIds([...row.basePharmacyIds])}
                          className="text-[11px] font-semibold text-sky-700 dark:text-cyan-300 hover:underline"
                        >
                          Copiar base ({formatShortPharmacies(row.basePharmacyIds)})
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-52 overflow-y-auto pr-1">
                        {PUNTA_ALTA_PHARMACIES.map((ph) => {
                          const selected = draftPharmacyIds.includes(ph.id);
                          return (
                            <button
                              key={ph.id}
                              type="button"
                              onClick={() => handleToggleDraftPharmacy(ph.id)}
                              className={`px-2.5 py-1.5 rounded-lg text-left text-[11px] border flex items-center justify-between gap-2 transition-colors ${
                                selected
                                  ? 'bg-sky-100 dark:bg-cyan-500/20 border-sky-500 dark:border-cyan-400 text-slate-900 dark:text-white font-semibold'
                                  : 'bg-white dark:bg-[#080D18] border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300 hover:border-sky-300'
                              }`}
                            >
                              <span className="truncate">
                                {ph.name.replace(/^Farmacia\s+/i, '')} · {ph.address.split('(')[0].trim()}
                              </span>
                              {selected && <Check className="w-3.5 h-3.5 text-sky-700 dark:text-cyan-300 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-[#1C2A45]">
                        {row.hasOverride && (
                          <button
                            type="button"
                            disabled={savingRow}
                            onClick={() => void handleResetRowToBase(row.dateKey)}
                            className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#0E1627] border border-rose-300 dark:border-rose-500/40 text-rose-700 dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Restablecer a base</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingDateKey(null)}
                          className="px-3 py-1.5 rounded-lg bg-white dark:bg-[#0E1627] border border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300 text-xs font-medium"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          disabled={savingRow || draftPharmacyIds.length === 0}
                          onClick={() => void handleSaveRowEdit(row.dateKey)}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>{savingRow ? 'Guardando…' : 'Guardar cambio'}</span>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Printer,
  Download,
  Share2,
  Grid,
  Sparkles,
  CheckCircle2,
  RotateCcw,
  History,
  ArrowRight,
  ChevronLeft
} from 'lucide-react';
import { generateCorrelativeUrl } from '../utils/medicalData';
import { generateVortexQrDataUrl } from '../utils/vortexQrGenerator';
import { safeDownloadPng } from '../utils/safePngDownload';
import { playChirp } from '../utils/callHandler';
import {
  type BatchPrintState,
  type PrintedBatchDensity,
  type PrintedBatchEntry,
  getLocalBatchPrintState,
  mergeBatchPrintStates,
  recordPrintedBatchLocal,
  saveLocalBatchPrintState
} from '../utils/batchPrintHistory';
import {
  fetchAdminPrivateSettingsFromFirestore,
  saveAdminPrivateSettingsToFirestore
} from '../firebase/firestoreService';

interface KeychainBatchSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  suggestedStartNumber?: number;
  existingAssignedIds?: string[];
  onBatchStateChange?: (state: BatchPrintState) => void;
}

type SheetDensity = PrintedBatchDensity;

function formatCorrelativeNumber(num: number): string {
  const safe = Math.max(1, Math.min(999999, Math.floor(num)));
  return String(safe).padStart(4, '0');
}

function formatShortDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}

function loadImageElement(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export const KeychainBatchSheetModal: React.FC<KeychainBatchSheetModalProps> = ({
  isOpen,
  onClose,
  suggestedStartNumber = 1,
  existingAssignedIds = [],
  onBatchStateChange
}) => {
  const [printState, setPrintState] = useState<BatchPrintState>(() => getLocalBatchPrintState());
  const [startNum, setStartNum] = useState<number>(Math.max(1, suggestedStartNumber || 1));
  const [density, setDensity] = useState<SheetDensity>('compact_20');
  const [endNum, setEndNum] = useState<number>(Math.max(1, suggestedStartNumber || 1) + 19);
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);
  const [generating, setGenerating] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [sheetPreviewUrl, setSheetPreviewUrl] = useState<string>('');
  const [sheetFileName, setSheetFileName] = useState<string>('');
  const [lastRenderedLabel, setLastRenderedLabel] = useState<string>('');
  const [notice, setNotice] = useState<string>('');
  const [confirmResetHistory, setConfirmResetHistory] = useState<boolean>(false);

  const maxPerSheet = density === 'compact_20' ? 20 : 12;

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const local = getLocalBatchPrintState();
    setPrintState(local);

    const initialDensity: SheetDensity =
      local.history[0]?.density === 'large_12' ? 'large_12' : 'compact_20';
    const initialCount = initialDensity === 'compact_20' ? 20 : 12;
    const initialStart = Math.min(
      999999,
      Math.max(1, local.nextStartNumber || 1, suggestedStartNumber || 1)
    );

    setDensity(initialDensity);
    setStartNum(initialStart);
    setEndNum(Math.min(999999, initialStart + initialCount - 1));
    setSheetPreviewUrl('');
    setSheetFileName('');
    setLastRenderedLabel('');
    setNotice('');
    setConfirmResetHistory(false);

    fetchAdminPrivateSettingsFromFirestore()
      .then((remote) => {
        if (cancelled || !remote) return;
        const merged = mergeBatchPrintStates(getLocalBatchPrintState(), remote);
        setPrintState(merged);
        onBatchStateChange?.(merged);
        const cloudStart = Math.min(
          999999,
          Math.max(1, merged.nextStartNumber || 1, suggestedStartNumber || 1)
        );
        if (cloudStart > initialStart) {
          setStartNum(cloudStart);
          setEndNum(Math.min(999999, cloudStart + initialCount - 1));
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [isOpen, suggestedStartNumber]);

  const effectiveNextStart = useMemo(
    () =>
      Math.min(
        999999,
        Math.max(1, printState.nextStartNumber || 1, suggestedStartNumber || 1)
      ),
    [printState.nextStartNumber, suggestedStartNumber]
  );

  const assignedSet = useMemo(() => {
    return new Set(
      existingAssignedIds
        .map((id) => id.trim().toUpperCase().replace(/^#/, ''))
        .filter(Boolean)
    );
  }, [existingAssignedIds]);

  const batchIds = useMemo(() => {
    const from = Math.max(1, Math.floor(Number(startNum) || 1));
    const rawTo = Math.max(from, Math.floor(Number(endNum) || from));
    const clampedTo = Math.min(999999, from + maxPerSheet - 1, rawTo);
    const list: string[] = [];
    for (let n = from; n <= clampedTo; n++) {
      list.push(formatCorrelativeNumber(n));
    }
    return list;
  }, [startNum, endNum, maxPerSheet]);

  const overlapCount = useMemo(
    () => batchIds.filter((id) => assignedSet.has(id)).length,
    [batchIds, assignedSet]
  );

  if (!isOpen) return null;

  const applyPreset = (from: number, targetDensity: SheetDensity, clearNotice = true) => {
    playChirp('click');
    const safeFrom = Math.min(999999, Math.max(1, Math.floor(from)));
    const count = targetDensity === 'compact_20' ? 20 : 12;
    setDensity(targetDensity);
    setStartNum(safeFrom);
    setEndNum(Math.min(999999, safeFrom + count - 1));
    if (clearNotice) {
      setNotice('');
    }
  };

  const handleResetSequence = () => {
    playChirp('click');
    const resetState = saveLocalBatchPrintState({
      nextStartNumber: 1,
      history: [],
      updatedAt: new Date().toISOString()
    });
    setPrintState(resetState);
    onBatchStateChange?.(resetState);
    setStartNum(1);
    setEndNum(density === 'compact_20' ? 20 : 12);
    setConfirmResetHistory(false);
    setNotice('Contador reiniciado al #0001. Podés empezar una nueva serie desde cero.');
    saveAdminPrivateSettingsToFirestore({
      nextBatchStartNumber: 1,
      printedBatchHistory: [],
      updatedAt: resetState.updatedAt
    }).catch(() => {});
  };

  const handleGenerateSheet = async (
    preferShare = false,
    overrideBatch?: {
      from: number;
      to: number;
      density: SheetDensity;
      isReprint?: boolean;
    }
  ) => {
    if (generating) return;

    const targetDensity: SheetDensity = overrideBatch?.density ?? density;
    const targetMaxPerSheet = targetDensity === 'compact_20' ? 20 : 12;
    const targetFrom = Math.min(
      999999,
      Math.max(1, Math.floor(Number(overrideBatch?.from ?? startNum) || 1))
    );
    const rawTargetTo = Math.max(
      targetFrom,
      Math.floor(Number(overrideBatch?.to ?? endNum) || targetFrom)
    );
    const targetTo = Math.min(999999, targetFrom + targetMaxPerSheet - 1, rawTargetTo);

    const idsToRender: string[] = [];
    for (let n = targetFrom; n <= targetTo; n++) {
      idsToRender.push(formatCorrelativeNumber(n));
    }
    if (idsToRender.length === 0) return;

    if (overrideBatch) {
      setDensity(targetDensity);
      setStartNum(targetFrom);
      setEndNum(targetTo);
    }

    setGenerating(true);
    setNotice('');
    setProgressText(
      `${overrideBatch?.isReprint ? 'Reimprimiendo' : 'Generando'} ${idsToRender.length} códigos QR HD…`
    );
    playChirp('click');

    try {
      // Exact A4 proportions at crisp print resolution (1654 x 2339 px)
      const W = 1654;
      const H = 2339;
      const canvas = document.createElement('canvas');
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        setNotice('No se pudo inicializar el lienzo gráfico para la plancha.');
        return;
      }

      // Clean white A4 printable background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);

      // Top printable header strip
      const marginX = 72;
      const headerTop = 58;
      const headerHeight = 136;

      ctx.fillStyle = '#071430';
      ctx.beginPath();
      ctx.roundRect(marginX, headerTop, W - marginX * 2, headerHeight, 22);
      ctx.fill();

      ctx.strokeStyle = '#00d8ff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(marginX, headerTop, W - marginX * 2, headerHeight, 22);
      ctx.stroke();

      ctx.fillStyle = '#37c8ff';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(
        'VORTEX ID · PUNTA ALTA · PLANCHA OFICIAL PARA IMPRESIÓN A4',
        marginX + 32,
        headerTop + 48
      );

      const firstId = idsToRender[0];
      const lastId = idsToRender[idsToRender.length - 1];
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 38px sans-serif';
      ctx.fillText(
        `Llaveros Correlativos #${firstId} al #${lastId} (${idsToRender.length} unidades)`,
        marginX + 32,
        headerTop + 100
      );

      ctx.fillStyle = '#9db6dd';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        targetDensity === 'compact_20' ? 'FORMATO 4×5 ESTÁNDAR' : 'FORMATO 3×4 GRANDE',
        W - marginX - 32,
        headerTop + 98
      );

      // Grid layout
      const cols = targetDensity === 'compact_20' ? 4 : 3;
      const rows = targetDensity === 'compact_20' ? 5 : 4;
      const gridTop = headerTop + headerHeight + 36;
      const footerReserve = 66;
      const gridBottom = H - footerReserve;
      const gapX = targetDensity === 'compact_20' ? 24 : 32;
      const gapY = targetDensity === 'compact_20' ? 24 : 30;

      const cellW = Math.floor((W - marginX * 2 - gapX * (cols - 1)) / cols);
      const cellH = Math.floor((gridBottom - gridTop - gapY * (rows - 1)) / rows);

      // Generate QR images sequentially in small chunks so UI stays responsive
      const qrSize = Math.min(cellW - 44, cellH - 122);
      for (let i = 0; i < idsToRender.length; i++) {
        const keyId = idsToRender[i];
        setProgressText(`Renderizando llavero #${keyId} (${i + 1}/${idsToRender.length})…`);
        const url = generateCorrelativeUrl(keyId);
        const qrDataUrl = await generateVortexQrDataUrl(url, {
          width: 340,
          margin: 2,
          errorCorrectionLevel: 'H'
        });
        const qrImg = await loadImageElement(qrDataUrl);

        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = marginX + col * (cellW + gapX);
        const y = gridTop + row * (cellH + gapY);

        // Card container with crisp dashed cut line
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.roundRect(x, y, cellW, cellH, 18);
        ctx.fill();

        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, cellW, cellH, 18);
        ctx.stroke();
        ctx.restore();

        // Top mini red/navy emergency header band inside each keychain card
        const bandH = targetDensity === 'compact_20' ? 42 : 50;
        ctx.fillStyle = '#071430';
        ctx.beginPath();
        ctx.roundRect(x + 8, y + 8, cellW - 16, bandH, [12, 12, 6, 6]);
        ctx.fill();

        ctx.fillStyle = '#ff3b4e';
        ctx.beginPath();
        ctx.arc(x + 26, y + 8 + bandH / 2, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${targetDensity === 'compact_20' ? 18 : 22}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('VORTEX ID · SOS', x + cellW / 2 + 6, y + 8 + bandH / 2 + 6);

        // Centered QR Image
        const qrX = x + Math.round((cellW - qrSize) / 2);
        const qrY = y + bandH + 16;
        if (qrImg) {
          ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
        }

        // Bottom ID Number Pill
        const labelY = qrY + qrSize + (targetDensity === 'compact_20' ? 30 : 38);
        ctx.fillStyle = '#071430';
        ctx.font = `900 ${targetDensity === 'compact_20' ? 30 : 38}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`#${keyId}`, x + cellW / 2, labelY);

        ctx.fillStyle = '#475569';
        ctx.font = `bold ${targetDensity === 'compact_20' ? 13 : 15}px sans-serif`;
        ctx.fillText(
          'ESCANEAR ANTE EMERGENCIA',
          x + cellW / 2,
          labelY + (targetDensity === 'compact_20' ? 20 : 25)
        );
      }

      // Bottom A4 cut/print instructions
      ctx.fillStyle = '#475569';
      ctx.font = '600 18px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        'Imprimir en hoja A4 al 100% sin márgenes o "Ajustar al área imprimible" · Cortar por línea punteada · Cada #ID se vincula desde el celular del vecino.',
        W / 2,
        H - 26
      );

      const fileName = `plancha_llaveros_vortex_${firstId}_al_${lastId}.png`;
      setProgressText('Preparando archivo PNG A4…');
      const result = await safeDownloadPng(canvas, fileName, {
        preferShare,
        shareTitle: `Plancha Llaveros Vortex ID #${firstId}-#${lastId}`,
        shareText: `Plancha A4 lista para imprimir (${idsToRender.length} llaveros)`
      });

      setSheetFileName(fileName);
      setLastRenderedLabel(`#${firstId} al #${lastId} (${idsToRender.length} u.)`);
      if (result.previewUrl || result.blobUrl) {
        setSheetPreviewUrl(result.previewUrl || result.blobUrl);
      }

      // Record this printed sheet in local & cloud history and auto-advance cursor
      const updatedState = recordPrintedBatchLocal({
        from: targetFrom,
        to: targetTo,
        density: targetDensity
      });
      setPrintState(updatedState);
      onBatchStateChange?.(updatedState);

      saveAdminPrivateSettingsToFirestore({
        nextBatchStartNumber: updatedState.nextStartNumber,
        printedBatchHistory: updatedState.history,
        updatedAt: updatedState.updatedAt
      }).catch(() => {});

      const nextSuggestedStart = Math.min(
        999999,
        Math.max(updatedState.nextStartNumber, targetTo + 1)
      );
      const nextSuggestedEnd = Math.min(999999, nextSuggestedStart + targetMaxPerSheet - 1);
      const wasOlderReprint =
        Boolean(overrideBatch?.isReprint) || targetTo + 1 < updatedState.nextStartNumber;

      if (autoAdvance && targetTo < 999999) {
        setStartNum(nextSuggestedStart);
        setEndNum(nextSuggestedEnd);
      }

      if (result.ok) {
        playChirp('success');
      }

      const nextRangeLabel = `#${formatCorrelativeNumber(nextSuggestedStart)} al #${formatCorrelativeNumber(nextSuggestedEnd)}`;
      const currentRangeLabel = `#${firstId} al #${lastId}`;

      if (autoAdvance && targetTo < 999999) {
        setNotice(
          wasOlderReprint
            ? `✔ Reimpresión lista (${currentRangeLabel}). Tu próxima hoja nueva sigue preparada en ${nextRangeLabel}.`
            : `✔ Plancha ${currentRangeLabel} generada. El lote avanzó automáticamente a ${nextRangeLabel} para la siguiente hoja.`
        );
      } else {
        setNotice(
          result.isInIframe
            ? `✔ Plancha A4 generada (${currentRangeLabel}). Tocá "Guardar PNG" debajo de la imagen para guardarla.`
            : `✔ Plancha A4 descargada (${fileName}) con ${idsToRender.length} llaveros listos para imprimir.`
        );
      }
    } catch {
      setNotice('Ocurrió un error al generar la plancha. Probá con un rango más corto.');
    } finally {
      setGenerating(false);
      setProgressText('');
    }
  };

  const handleLoadHistoryEntry = (entry: PrintedBatchEntry) => {
    playChirp('click');
    setDensity(entry.density);
    setStartNum(entry.from);
    setEndNum(entry.to);
    setNotice(
      `Rango #${formatCorrelativeNumber(entry.from)} al #${formatCorrelativeNumber(entry.to)} cargado para editar o reimprimir.`
    );
  };

  const handleStepBackward = () => {
    const step = maxPerSheet;
    const prevFrom = Math.max(1, startNum - step);
    applyPreset(prevFrom, density);
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-[140] flex items-start sm:items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Generador de plancha A4 de llaveros QR por lote"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-[#0B111E] border-2 border-cyan-500/80 rounded-2xl p-4 sm:p-6 shadow-2xl my-auto text-slate-900 dark:text-white space-y-4">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200 dark:border-[#1C2A45]">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-xl bg-cyan-100 dark:bg-cyan-500/15 border border-cyan-500/50 flex items-center justify-center text-cyan-700 dark:text-cyan-300 shrink-0">
              <Printer className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
                Plancha A4 de Llaveros QR por Lote
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Avanza automáticamente hoja por hoja y guarda historial para reimprimir en 1 clic
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition"
            aria-label="Cerrar plancha de llaveros"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Presets */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-400">
            Tandas rápidas:
          </span>
          <button
            type="button"
            onClick={() => applyPreset(effectiveNextStart, density)}
            className="px-2.5 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-500/15 hover:bg-cyan-100 dark:hover:bg-cyan-500/25 border border-cyan-400/50 text-[11px] font-semibold text-cyan-800 dark:text-cyan-200 inline-flex items-center gap-1 transition"
          >
            <Sparkles className="w-3 h-3" />
            <span>
              Siguiente hoja (#{formatCorrelativeNumber(effectiveNextStart)} al #
              {formatCorrelativeNumber(Math.min(999999, effectiveNextStart + maxPerSheet - 1))})
            </span>
          </button>
          <button
            type="button"
            onClick={handleStepBackward}
            disabled={startNum <= 1}
            className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-[#080D18] hover:bg-slate-200 dark:hover:bg-[#131C30] border border-slate-200 dark:border-[#1C2A45] text-[11px] font-medium text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 transition disabled:opacity-40"
          >
            <ChevronLeft className="w-3 h-3" />
            <span>Anterior (-{maxPerSheet})</span>
          </button>
          <button
            type="button"
            onClick={() => applyPreset(1, 'compact_20')}
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#080D18] hover:bg-slate-200 dark:hover:bg-[#131C30] border border-slate-200 dark:border-[#1C2A45] text-[11px] font-medium text-slate-700 dark:text-slate-300 transition"
          >
            #0001 al #0020
          </button>
          <button
            type="button"
            onClick={() => applyPreset(effectiveNextStart, 'large_12')}
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#080D18] hover:bg-slate-200 dark:hover:bg-[#131C30] border border-slate-200 dark:border-[#1C2A45] text-[11px] font-medium text-slate-700 dark:text-slate-300 transition"
          >
            12 grandes (#{formatCorrelativeNumber(effectiveNextStart)}+)
          </button>
        </div>

        {/* Range & Density Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-slate-700 dark:text-slate-300 mb-1 font-medium">
              Desde número
            </label>
            <input
              type="number"
              min={1}
              max={999999}
              value={startNum}
              onChange={(e) => {
                const v = Math.min(999999, Math.max(1, Number(e.target.value) || 1));
                setStartNum(v);
                setEndNum(Math.min(999999, v + maxPerSheet - 1));
              }}
              className="w-full py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] font-mono text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="block text-slate-700 dark:text-slate-300 mb-1 font-medium">
              Hasta número (máx. {maxPerSheet}/hoja)
            </label>
            <input
              type="number"
              min={startNum}
              max={Math.min(999999, startNum + maxPerSheet - 1)}
              value={endNum}
              onChange={(e) => {
                const v = Math.max(startNum, Number(e.target.value) || startNum);
                setEndNum(Math.min(999999, startNum + maxPerSheet - 1, v));
              }}
              className="w-full py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] font-mono text-slate-900 dark:text-white focus:outline-none focus:border-cyan-400"
            />
          </div>

          <div>
            <label className="block text-slate-700 dark:text-slate-300 mb-1 font-medium">
              Tamaño en hoja A4
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDensity('compact_20');
                  setEndNum(Math.min(999999, startNum + 19));
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
                  density === 'compact_20'
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                    : 'bg-slate-50 dark:bg-[#05080F] border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span>20 (4×5)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDensity('large_12');
                  setEndNum(Math.min(999999, startNum + 11));
                }}
                className={`py-2 px-2 rounded-lg border text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
                  density === 'large_12'
                    ? 'bg-cyan-500 text-slate-950 border-cyan-400'
                    : 'bg-slate-50 dark:bg-[#05080F] border-slate-200 dark:border-[#1C2A45] text-slate-700 dark:text-slate-300'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
                <span>12 (3×4)</span>
              </button>
            </div>
          </div>
        </div>

        {/* Summary chip + auto-advance toggle */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-slate-600 dark:text-slate-400">Hoja lista para generar: </span>
              <strong className="font-mono text-sky-700 dark:text-cyan-300">
                {batchIds.length} llaveros
              </strong>
              <span className="text-slate-600 dark:text-slate-400">
                {' '}
                (del <strong className="font-mono">#{batchIds[0]}</strong> al{' '}
                <strong className="font-mono">#{batchIds[batchIds.length - 1]}</strong>)
              </span>
            </div>
            {overlapCount > 0 && (
              <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">
                Aviso: {overlapCount} ya están asignados en el padrón
              </span>
            )}
          </div>

          <label className="flex items-center gap-2 cursor-pointer select-none pt-1 border-t border-slate-200/80 dark:border-[#1C2A45]">
            <input
              type="checkbox"
              checked={autoAdvance}
              onChange={(e) => setAutoAdvance(e.target.checked)}
              className="rounded border-cyan-500 text-cyan-500 focus:ring-cyan-400"
            />
            <span className="text-[11px] text-slate-700 dark:text-slate-300 flex items-center gap-1 flex-wrap">
              <span>Avanzar automáticamente a</span>
              <strong className="font-mono text-sky-700 dark:text-cyan-300">
                #{formatCorrelativeNumber(Math.min(999999, Number(batchIds[batchIds.length - 1]) + 1))} al #
                {formatCorrelativeNumber(
                  Math.min(999999, Number(batchIds[batchIds.length - 1]) + maxPerSheet)
                )}
              </strong>
              <span>después de generar esta plancha</span>
            </span>
          </label>
        </div>

        {/* Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerateSheet(false)}
            className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-md active:scale-95 transition disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>
              {generating
                ? progressText || 'Armando plancha…'
                : `Descargar Plancha #${batchIds[0]}–#${batchIds[batchIds.length - 1]}`}
            </span>
          </button>

          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerateSheet(true)}
            className="py-2.5 px-4 rounded-xl bg-slate-100 dark:bg-[#080D18] hover:bg-slate-200 dark:hover:bg-[#131C30] border border-cyan-500/50 text-sky-800 dark:text-cyan-200 font-bold text-xs flex items-center justify-center gap-2 active:scale-95 transition disabled:opacity-60"
          >
            <Share2 className="w-4 h-4" />
            <span>Compartir / Guardar en Fotos</span>
          </button>
        </div>

        {notice && (
          <div className="p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-400/60 text-emerald-900 dark:text-emerald-100 text-xs flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {sheetPreviewUrl && (
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#05080F] border border-cyan-400/50 space-y-2.5 text-center">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="text-left min-w-0">
                <span className="block text-[10px] uppercase tracking-wider font-bold text-emerald-600 dark:text-emerald-400">
                  Plancha generada {lastRenderedLabel ? `· ${lastRenderedLabel}` : ''}
                </span>
                <span className="block font-mono font-semibold text-sky-700 dark:text-cyan-300 truncate">
                  {sheetFileName}
                </span>
              </div>
              <button
                type="button"
                onClick={() => safeDownloadPng(sheetPreviewUrl, sheetFileName)}
                className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold inline-flex items-center gap-1 shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>Guardar PNG</span>
              </button>
            </div>
            <div className="max-h-64 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#1C2A45] bg-white p-2 flex justify-center">
              <img
                src={sheetPreviewUrl}
                alt={sheetFileName}
                className="w-full max-w-md object-contain shadow-sm"
              />
            </div>
          </div>
        )}

        {/* Printed Batch History & 1-click Reprint */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
              <History className="w-4 h-4 text-cyan-600 dark:text-cyan-400" />
              <span>Planchas impresas / Reimprimir si falló la hoja</span>
            </div>

            {printState.history.length > 0 && !confirmResetHistory && (
              <button
                type="button"
                onClick={() => setConfirmResetHistory(true)}
                className="text-[11px] font-medium text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 underline"
              >
                Reiniciar contador
              </button>
            )}

            {confirmResetHistory && (
              <div className="flex items-center gap-1.5 text-[11px]">
                <span className="text-rose-600 dark:text-rose-400 font-semibold">¿Volver a #0001?</span>
                <button
                  type="button"
                  onClick={handleResetSequence}
                  className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold"
                >
                  Sí, reiniciar
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetHistory(false)}
                  className="px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>

          {printState.history.length === 0 ? (
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Todavía no generaste planchas desde este historial. Cuando descargues la primera (#0001 al #0020), pasará sola a #0021 y quedará guardada acá para reimprimir en 1 clic ante cualquier inconveniente.
            </p>
          ) : (
            <div className="max-h-44 overflow-y-auto space-y-1.5 pr-0.5">
              {printState.history.map((entry) => {
                const fromLabel = formatCorrelativeNumber(entry.from);
                const toLabel = formatCorrelativeNumber(entry.to);
                const when = formatShortDateTime(entry.printedAt);
                return (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white dark:bg-[#05080F] border border-slate-200 dark:border-[#1C2A45] text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-slate-900 dark:text-white">
                          #{fromLabel} al #{toLabel}
                        </span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-cyan-50 dark:bg-cyan-500/15 text-sky-700 dark:text-cyan-300 border border-cyan-400/40">
                          {entry.count} u. · {entry.density === 'compact_20' ? '4×5' : '3×4'}
                        </span>
                        {when && (
                          <span className="text-[10px] text-slate-500 dark:text-slate-400">
                            {when}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() => handleLoadHistoryEntry(entry)}
                        className="px-2 py-1 rounded-md bg-slate-100 dark:bg-[#0B111E] hover:bg-slate-200 dark:hover:bg-[#131C30] border border-slate-200 dark:border-[#1C2A45] text-[11px] font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center gap-1 transition disabled:opacity-50"
                        title="Cargar este rango en los campos"
                      >
                        <ArrowRight className="w-3 h-3" />
                        <span>Cargar</span>
                      </button>
                      <button
                        type="button"
                        disabled={generating}
                        onClick={() =>
                          handleGenerateSheet(false, {
                            from: entry.from,
                            to: entry.to,
                            density: entry.density,
                            isReprint: true
                          })
                        }
                        className="px-2.5 py-1 rounded-md bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/50 text-[11px] font-bold text-amber-800 dark:text-amber-300 inline-flex items-center gap-1 transition disabled:opacity-50"
                        title={`Reimprimir plancha #${fromLabel} al #${toLabel}`}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>Reimprimir</span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

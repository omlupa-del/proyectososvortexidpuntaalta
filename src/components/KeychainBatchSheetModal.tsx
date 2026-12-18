import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { X, Printer, Download, Share2, Grid, Sparkles, CheckCircle2 } from 'lucide-react';
import { generateCorrelativeUrl } from '../utils/medicalData';
import { generateVortexQrDataUrl } from '../utils/vortexQrGenerator';
import { safeDownloadPng } from '../utils/safePngDownload';
import { playChirp } from '../utils/callHandler';

interface KeychainBatchSheetModalProps {
  isOpen: boolean;
  onClose: () => void;
  suggestedStartNumber?: number;
  existingAssignedIds?: string[];
}

type SheetDensity = 'compact_20' | 'large_12';

function formatCorrelativeNumber(num: number): string {
  const safe = Math.max(1, Math.min(999999, Math.floor(num)));
  return String(safe).padStart(4, '0');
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
  existingAssignedIds = []
}) => {
  const [startNum, setStartNum] = useState<number>(suggestedStartNumber);
  const [density, setDensity] = useState<SheetDensity>('compact_20');
  const [endNum, setEndNum] = useState<number>(suggestedStartNumber + 19);
  const [generating, setGenerating] = useState<boolean>(false);
  const [progressText, setProgressText] = useState<string>('');
  const [sheetPreviewUrl, setSheetPreviewUrl] = useState<string>('');
  const [sheetFileName, setSheetFileName] = useState<string>('');
  const [notice, setNotice] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    const base = Math.max(1, suggestedStartNumber || 1);
    setStartNum(base);
    setEndNum(base + (density === 'compact_20' ? 19 : 11));
    setSheetPreviewUrl('');
    setNotice('');
  }, [isOpen, suggestedStartNumber]);

  const maxPerSheet = density === 'compact_20' ? 20 : 12;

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
    const clampedTo = Math.min(from + maxPerSheet - 1, rawTo);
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

  const applyPreset = (from: number, targetDensity: SheetDensity) => {
    playChirp('click');
    const count = targetDensity === 'compact_20' ? 20 : 12;
    setDensity(targetDensity);
    setStartNum(from);
    setEndNum(from + count - 1);
    setSheetPreviewUrl('');
    setNotice('');
  };

  const handleGenerateSheet = async (preferShare = false) => {
    if (generating || batchIds.length === 0) return;
    setGenerating(true);
    setNotice('');
    setProgressText(`Generando ${batchIds.length} códigos QR HD…`);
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
      ctx.fillText('VORTEX ID · PUNTA ALTA · PLANCHA OFICIAL PARA IMPRESIÓN A4', marginX + 32, headerTop + 48);

      const firstId = batchIds[0];
      const lastId = batchIds[batchIds.length - 1];
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 38px sans-serif';
      ctx.fillText(`Llaveros Correlativos #${firstId} al #${lastId} (${batchIds.length} unidades)`, marginX + 32, headerTop + 100);

      ctx.fillStyle = '#9db6dd';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(
        density === 'compact_20' ? 'FORMATO 4×5 ESTÁNDAR' : 'FORMATO 3×4 GRANDE',
        W - marginX - 32,
        headerTop + 98
      );

      // Grid layout
      const cols = density === 'compact_20' ? 4 : 3;
      const rows = density === 'compact_20' ? 5 : 4;
      const gridTop = headerTop + headerHeight + 36;
      const footerReserve = 66;
      const gridBottom = H - footerReserve;
      const gapX = density === 'compact_20' ? 24 : 32;
      const gapY = density === 'compact_20' ? 24 : 30;

      const cellW = Math.floor((W - marginX * 2 - gapX * (cols - 1)) / cols);
      const cellH = Math.floor((gridBottom - gridTop - gapY * (rows - 1)) / rows);

      // Generate QR images sequentially in small chunks so UI stays responsive
      const qrSize = Math.min(cellW - 44, cellH - 122);
      for (let i = 0; i < batchIds.length; i++) {
        const keyId = batchIds[i];
        setProgressText(`Renderizando llavero #${keyId} (${i + 1}/${batchIds.length})…`);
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
        const bandH = density === 'compact_20' ? 42 : 50;
        ctx.fillStyle = '#071430';
        ctx.beginPath();
        ctx.roundRect(x + 8, y + 8, cellW - 16, bandH, [12, 12, 6, 6]);
        ctx.fill();

        ctx.fillStyle = '#ff3b4e';
        ctx.beginPath();
        ctx.arc(x + 26, y + 8 + bandH / 2, 7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${density === 'compact_20' ? 18 : 22}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('VORTEX ID · SOS', x + cellW / 2 + 6, y + 8 + bandH / 2 + 6);

        // Centered QR Image
        const qrX = x + Math.round((cellW - qrSize) / 2);
        const qrY = y + bandH + 16;
        if (qrImg) {
          ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
        }

        // Bottom ID Number Pill
        const labelY = qrY + qrSize + (density === 'compact_20' ? 30 : 38);
        ctx.fillStyle = '#071430';
        ctx.font = `900 ${density === 'compact_20' ? 30 : 38}px monospace`;
        ctx.textAlign = 'center';
        ctx.fillText(`#${keyId}`, x + cellW / 2, labelY);

        ctx.fillStyle = '#475569';
        ctx.font = `bold ${density === 'compact_20' ? 13 : 15}px sans-serif`;
        ctx.fillText('ESCANEAR ANTE EMERGENCIA', x + cellW / 2, labelY + (density === 'compact_20' ? 20 : 25));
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
        shareText: `Plancha A4 lista para imprimir (${batchIds.length} llaveros)`
      });

      setSheetFileName(fileName);
      if (result.previewUrl || result.blobUrl) {
        setSheetPreviewUrl(result.previewUrl || result.blobUrl);
      }

      if (result.ok) {
        playChirp('success');
        setNotice(
          result.isInIframe
            ? `✔ Plancha A4 generada (#${firstId} al #${lastId}). Si la vista previa bloquea la descarga automática, tocá "Guardar PNG" debajo de la imagen.`
            : `✔ Plancha A4 descargada (${fileName}) con ${batchIds.length} llaveros listos para imprimir.`
        );
      } else {
        setNotice('Plancha generada: mantené presionada la imagen o tocá "Guardar PNG ahora" abajo.');
      }
    } catch {
      setNotice('Ocurrió un error al generar la plancha. Probá con un rango más corto.');
    } finally {
      setGenerating(false);
      setProgressText('');
    }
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
                Generá una sola hoja lista para imprimir y recortar con códigos correlativos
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
            onClick={() => applyPreset(Math.max(1, suggestedStartNumber), 'compact_20')}
            className="px-2.5 py-1 rounded-lg bg-cyan-50 dark:bg-cyan-500/15 hover:bg-cyan-100 dark:hover:bg-cyan-500/25 border border-cyan-400/50 text-[11px] font-semibold text-cyan-800 dark:text-cyan-200 inline-flex items-center gap-1 transition"
          >
            <Sparkles className="w-3 h-3" />
            <span>
              Siguientes 20 libres (#{formatCorrelativeNumber(suggestedStartNumber)} al #
              {formatCorrelativeNumber(suggestedStartNumber + 19)})
            </span>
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
            onClick={() => applyPreset(Math.max(1, suggestedStartNumber), 'large_12')}
            className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#080D18] hover:bg-slate-200 dark:hover:bg-[#131C30] border border-slate-200 dark:border-[#1C2A45] text-[11px] font-medium text-slate-700 dark:text-slate-300 transition"
          >
            12 grandes (#{formatCorrelativeNumber(suggestedStartNumber)}+)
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
                const v = Math.max(1, Number(e.target.value) || 1);
                setStartNum(v);
                if (endNum < v) setEndNum(v + maxPerSheet - 1);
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
              max={startNum + maxPerSheet - 1}
              value={endNum}
              onChange={(e) => {
                const v = Math.max(startNum, Number(e.target.value) || startNum);
                setEndNum(Math.min(startNum + maxPerSheet - 1, v));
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
                  setEndNum(Math.min(startNum + 19, Math.max(endNum, startNum + 19)));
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
                  setEndNum(Math.min(startNum + 11, endNum));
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

        {/* Summary chip */}
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#080D18] border border-slate-200 dark:border-[#1C2A45] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-slate-600 dark:text-slate-400">Se armarán </span>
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

        {/* Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={generating}
            onClick={() => handleGenerateSheet(false)}
            className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-md active:scale-95 transition disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            <span>{generating ? progressText || 'Armando plancha…' : 'Descargar Plancha A4 (PNG HD)'}</span>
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
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="font-mono font-semibold text-sky-700 dark:text-cyan-300 truncate">
                {sheetFileName}
              </span>
              <button
                type="button"
                onClick={() => safeDownloadPng(sheetPreviewUrl, sheetFileName)}
                className="px-2.5 py-1 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold inline-flex items-center gap-1 shrink-0"
              >
                <Download className="w-3 h-3" />
                <span>Guardar PNG</span>
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#1C2A45] bg-white p-2 flex justify-center">
              <img
                src={sheetPreviewUrl}
                alt={sheetFileName}
                className="w-full max-w-md object-contain shadow-sm"
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
};

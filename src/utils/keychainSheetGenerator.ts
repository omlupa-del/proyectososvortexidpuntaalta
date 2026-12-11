import { generateCorrelativeUrl } from './medicalData';
import { getEffectiveOrigin } from './systemConfig';
import { generateVortexQrDataUrl } from './vortexQrGenerator';

export type BatchSheetPreset = '12' | '20' | '24';

export interface BatchSheetPresetConfig {
  id: BatchSheetPreset;
  label: string;
  subtitle: string;
  cols: number;
  rows: number;
  count: number;
}

export const BATCH_SHEET_PRESETS: Record<BatchSheetPreset, BatchSheetPresetConfig> = {
  '12': {
    id: '12',
    label: '12 por hoja (Grandes 3×4)',
    subtitle: 'Ideal llaveros grandes o credenciales (~65×65 mm)',
    cols: 3,
    rows: 4,
    count: 12
  },
  '20': {
    id: '20',
    label: '20 por hoja (Estándar 4×5)',
    subtitle: 'Medida recomendada para llaveros acrílico/resina (~50×55 mm)',
    cols: 4,
    rows: 5,
    count: 20
  },
  '24': {
    id: '24',
    label: '24 por hoja (Stickers 4×6)',
    subtitle: 'Compacto para stickers adhesivos o mochilas (~46×44 mm)',
    cols: 4,
    rows: 6,
    count: 24
  }
};

export function formatKeychainId(num: number, padDigits = 4): string {
  const safeNum = Math.max(1, Math.floor(Number.isFinite(num) ? num : 1));
  return String(safeNum).padStart(padDigits, '0');
}

export function getNextAvailableKeychainId(
  existingIds: Array<string | undefined | null>,
  padDigits = 4
): string {
  let maxNum = 0;
  for (const raw of existingIds) {
    if (!raw) continue;
    const digits = raw.replace(/\D/g, '');
    if (!digits) continue;
    const parsed = parseInt(digits, 10);
    if (Number.isFinite(parsed) && parsed > maxNum && parsed < 999999) {
      maxNum = parsed;
    }
  }
  return formatKeychainId(maxNum + 1, padDigits);
}

function loadImgElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo cargar la imagen QR'));
    img.src = src;
  });
}

/**
 * Generates an individual high-resolution keychain sticker/insert PNG canvas (900x1120)
 * for a specific correlative ID and optional holder name.
 */
export async function generateSingleKeychainStickerCanvas(params: {
  keychainId: string;
  holderName?: string;
}): Promise<HTMLCanvasElement> {
  const cleanId = params.keychainId.trim().toUpperCase().replace(/^#/, '') || '0001';
  const targetUrl = generateCorrelativeUrl(cleanId);
  const qrDataUrl = await generateVortexQrDataUrl(targetUrl, {
    width: 720,
    margin: 2,
    errorCorrectionLevel: 'H'
  });
  const qrImg = await loadImgElement(qrDataUrl);

  const canvas = document.createElement('canvas');
  canvas.width = 900;
  canvas.height = 1120;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');

  // Crisp printable white background with subtle cut guide
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.strokeStyle = '#94a3b8';
  ctx.setLineDash([14, 10]);
  ctx.lineWidth = 3;
  ctx.strokeRect(20, 20, 860, 1080);
  ctx.setLineDash([]);

  // Outer brand frame
  ctx.strokeStyle = '#0f2d6b';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.roundRect(42, 42, 816, 1036, 36);
  ctx.stroke();

  // Top red SOS header
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.roundRect(70, 68, 760, 104, 24);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = '900 40px sans-serif';
  ctx.fillText('VORTEX ID · EMERGENCIA SOS', 450, 134);

  // QR Frame
  ctx.drawImage(qrImg, 110, 202, 680, 680);

  // Keychain ID pill
  ctx.fillStyle = '#061538';
  ctx.beginPath();
  ctx.roundRect(140, 902, 620, 92, 22);
  ctx.fill();

  ctx.fillStyle = '#38bdf8';
  ctx.font = '900 50px monospace';
  ctx.fillText(`LLAVERO #${cleanId}`, 450, 964);

  // Optional holder name or emergency prompt
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 28px sans-serif';
  const bottomLine = params.holderName?.trim()
    ? `${params.holderName.trim().slice(0, 34)} · 107 SAME / 911`
    : 'ESCANEÁ EN ACCIDENTE · 107 / 911';
  ctx.fillText(bottomLine, 450, 1044);

  return canvas;
}

/**
 * Generates an A4 300 DPI (2480x3508) print-ready sheet containing correlative keychain QR tiles
 * with cut guides, Vortex ID shield inside every QR, and bold #ID numbers.
 */
export async function generateKeychainBatchSheetCanvas(params: {
  startNum: number;
  preset: BatchSheetPreset;
  padDigits?: number;
  onProgress?: (completed: number, total: number) => void;
}): Promise<{
  canvas: HTMLCanvasElement;
  firstId: string;
  lastId: string;
  ids: string[];
}> {
  const config = BATCH_SHEET_PRESETS[params.preset] || BATCH_SHEET_PRESETS['20'];
  const padDigits = params.padDigits ?? 4;
  const startNum = Math.max(1, Math.floor(Number.isFinite(params.startNum) ? params.startNum : 1));

  const ids: string[] = [];
  for (let i = 0; i < config.count; i++) {
    ids.push(formatKeychainId(startNum + i, padDigits));
  }

  // Generate QR data URLs in small concurrent chunks
  const qrImages: HTMLImageElement[] = new Array(ids.length);
  const chunkSize = 4;
  let completed = 0;

  for (let i = 0; i < ids.length; i += chunkSize) {
    const slice = ids.slice(i, i + chunkSize);
    await Promise.all(
      slice.map(async (id, offset) => {
        const url = generateCorrelativeUrl(id);
        const dataUrl = await generateVortexQrDataUrl(url, {
          width: 460,
          margin: 2,
          errorCorrectionLevel: 'H'
        });
        qrImages[i + offset] = await loadImgElement(dataUrl);
        completed++;
        params.onProgress?.(completed, ids.length);
      })
    );
  }

  // A4 at 300 DPI
  const W = 2480;
  const H = 3508;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas no disponible');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Sheet header
  const firstId = ids[0];
  const lastId = ids[ids.length - 1];
  const baseDomain = getEffectiveOrigin().replace(/^https?:\/\//, '');

  ctx.fillStyle = '#061538';
  ctx.beginPath();
  ctx.roundRect(90, 72, W - 180, 128, 22);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.font = '900 42px sans-serif';
  ctx.fillText(`VORTEX ID PUNTA ALTA · PLANCHA DE LLAVEROS (#${firstId} – #${lastId})`, 132, 130);

  ctx.fillStyle = '#38bdf8';
  ctx.font = 'bold 26px monospace';
  ctx.fillText(`${config.count} códigos listos para recortar · ${baseDomain}/#id=XXXX`, 132, 174);

  // Grid geometry
  const marginX = 90;
  const topY = 236;
  const bottomMargin = 90;
  const gap = 26;
  const gridW = W - marginX * 2;
  const gridH = H - topY - bottomMargin;
  const cellW = (gridW - gap * (config.cols - 1)) / config.cols;
  const cellH = (gridH - gap * (config.rows - 1)) / config.rows;

  for (let idx = 0; idx < ids.length; idx++) {
    const col = idx % config.cols;
    const row = Math.floor(idx / config.cols);
    const x = marginX + col * (cellW + gap);
    const y = topY + row * (cellH + gap);
    const id = ids[idx];
    const qrImg = qrImages[idx];

    // Cut guide dashed border
    ctx.strokeStyle = '#94a3b8';
    ctx.setLineDash([12, 10]);
    ctx.lineWidth = 2.5;
    ctx.strokeRect(x, y, cellW, cellH);
    ctx.setLineDash([]);

    // Inner clean border
    const innerPad = 14;
    ctx.strokeStyle = '#0f2d6b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(x + innerPad, y + innerPad, cellW - innerPad * 2, cellH - innerPad * 2, 18);
    ctx.stroke();

    // Red top strip inside tile
    const headerH = Math.round(cellH * 0.115);
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    ctx.roundRect(x + innerPad + 12, y + innerPad + 12, cellW - (innerPad + 12) * 2, headerH, 12);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = `900 ${Math.max(20, Math.round(cellW * 0.058))}px sans-serif`;
    ctx.fillText('VORTEX ID · SOS', x + cellW / 2, y + innerPad + 12 + headerH * 0.68);

    // QR image centered
    const footerReserved = Math.round(cellH * 0.21);
    const availQrH = cellH - innerPad * 2 - 20 - headerH - footerReserved;
    const availQrW = cellW - innerPad * 2 - 36;
    const qrSize = Math.floor(Math.min(availQrW, availQrH));
    const qrX = x + (cellW - qrSize) / 2;
    const qrY = y + innerPad + 18 + headerH + (availQrH - qrSize) / 2;

    if (qrImg) {
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
    }

    // ID pill below QR
    const pillH = Math.round(cellH * 0.115);
    const pillY = y + cellH - innerPad - pillH - Math.round(cellH * 0.055);
    ctx.fillStyle = '#061538';
    ctx.beginPath();
    ctx.roundRect(x + innerPad + 22, pillY, cellW - (innerPad + 22) * 2, pillH, 12);
    ctx.fill();

    ctx.fillStyle = '#38bdf8';
    ctx.font = `900 ${Math.max(24, Math.round(cellW * 0.074))}px monospace`;
    ctx.fillText(`#${id}`, x + cellW / 2, pillY + pillH * 0.72);

    // Micro footer
    ctx.fillStyle = '#334155';
    ctx.font = `bold ${Math.max(15, Math.round(cellW * 0.038))}px sans-serif`;
    ctx.fillText('ESCANEÁ EN ACCIDENTE · 107 / 911', x + cellW / 2, y + cellH - innerPad - 10);
  }

  return { canvas, firstId, lastId, ids };
}

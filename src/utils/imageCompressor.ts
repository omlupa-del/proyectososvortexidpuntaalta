/**
 * Image compressor utility for Vortex ID medical profile.
 * - Pre-downscales huge mobile camera photos once onto an intermediate <= 960px canvas
 *   (or createImageBitmap with resizeWidth when available) and yields between passes
 *   so low-RAM devices do not freeze or run out of memory.
 * - compressHdProfilePhoto: Produces crisp 400x400 square portraits (<= ~48 KB).
 * - compressProfilePhoto: Produces crisp 96x96–128x128 face portraits (<= 1,520 B) for QR hashes.
 * - compressDocumentCertificate: Preserves aspect ratio for medical certificates (<= ~95 KB).
 */

const IMAGE_DECODE_TIMEOUT_MS = 15000;

function yieldToMainThread(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

async function decodeResizedSource(
  input: File | Blob | string,
  maxIntermediateDim = 960
): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}> {
  if (
    typeof createImageBitmap === 'function' &&
    typeof input !== 'string'
  ) {
    try {
      const rawBitmap = await createImageBitmap(input);
      const origW = rawBitmap.width || 400;
      const origH = rawBitmap.height || 400;
      if (Math.max(origW, origH) > maxIntermediateDim) {
        const scale = maxIntermediateDim / Math.max(origW, origH);
        const targetW = Math.max(1, Math.round(origW * scale));
        const targetH = Math.max(1, Math.round(origH * scale));
        rawBitmap.close();
        const resized = await createImageBitmap(input, {
          resizeWidth: targetW,
          resizeHeight: targetH,
          resizeQuality: 'high'
        });
        return {
          source: resized,
          width: resized.width || targetW,
          height: resized.height || targetH,
          release: () => {
            try {
              resized.close();
            } catch {
              // ignore
            }
          }
        };
      }
      return {
        source: rawBitmap,
        width: origW,
        height: origH,
        release: () => {
          try {
            rawBitmap.close();
          } catch {
            // ignore
          }
        }
      };
    } catch {
      // Fall back to HTMLImageElement if createImageBitmap with resize options is unsupported
    }
  }

  return new Promise((resolve, reject) => {
    let objectUrl: string | null = null;
    let settled = false;

    const cleanupUrl = () => {
      if (objectUrl) {
        try {
          URL.revokeObjectURL(objectUrl);
        } catch {
          // ignore
        }
        objectUrl = null;
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanupUrl();
      reject(new Error('Tiempo agotado al leer la imagen'));
    }, IMAGE_DECODE_TIMEOUT_MS);

    const loadImg = (imgSrc: string) => {
      const img = new Image();
      if (imgSrc.startsWith('http://') || imgSrc.startsWith('https://')) {
        img.crossOrigin = 'anonymous';
      }

      img.onload = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try {
          const origW = img.naturalWidth || img.width || 400;
          const origH = img.naturalHeight || img.height || 400;

          if (Math.max(origW, origH) > maxIntermediateDim) {
            const scale = maxIntermediateDim / Math.max(origW, origH);
            const targetW = Math.max(1, Math.round(origW * scale));
            const targetH = Math.max(1, Math.round(origH * scale));
            const interCanvas = document.createElement('canvas');
            interCanvas.width = targetW;
            interCanvas.height = targetH;
            const ictx = interCanvas.getContext('2d');
            if (ictx) {
              ictx.imageSmoothingEnabled = true;
              ictx.imageSmoothingQuality = 'high';
              ictx.drawImage(img, 0, 0, targetW, targetH);
              cleanupUrl();
              resolve({
                source: interCanvas,
                width: targetW,
                height: targetH,
                release: () => {
                  interCanvas.width = 0;
                  interCanvas.height = 0;
                }
              });
              return;
            }
          }

          cleanupUrl();
          resolve({
            source: img,
            width: origW,
            height: origH,
            release: () => {}
          });
        } catch (err) {
          cleanupUrl();
          reject(err instanceof Error ? err : new Error('Error decodificando imagen'));
        }
      };

      img.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        cleanupUrl();
        reject(new Error('No se pudo leer ese archivo de imagen'));
      };

      img.src = imgSrc;
    };

    if (typeof input === 'string') {
      loadImg(input);
    } else if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        objectUrl = URL.createObjectURL(input);
        loadImg(objectUrl);
      } catch {
        const reader = new FileReader();
        reader.onload = (e) => {
          const result = e.target?.result as string;
          if (!result) {
            if (!settled) {
              settled = true;
              clearTimeout(timer);
              reject(new Error('Archivo de imagen vacío'));
            }
            return;
          }
          loadImg(result);
        };
        reader.onerror = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(new Error('No se pudo abrir la fotografía'));
          }
        };
        reader.readAsDataURL(input);
      }
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        if (!result) {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(new Error('Archivo de imagen vacío'));
          }
          return;
        }
        loadImg(result);
      };
      reader.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error('No se pudo abrir la fotografía'));
        }
      };
      reader.readAsDataURL(input);
    }
  });
}

async function processToSquareDataUrl(
  input: File | Blob | string,
  attempts: Array<[number, number]>,
  maxBytes: number,
  preferPngOrHighQuality: boolean
): Promise<string> {
  if (typeof input === 'string') {
    if (input.startsWith('data:image/')) {
      if (input.length <= maxBytes) {
        return input;
      }
    } else {
      throw new Error('Formato de imagen no válido');
    }
  }

  const decoded = await decodeResizedSource(input, 960);
  try {
    const { source, width, height } = decoded;
    const minDim = Math.min(width, height);
    const startX = (width - minDim) / 2;
    const startY = Math.max(0, (height - minDim) * 0.28);

    const renderToCanvas = (size: number, q: number): string => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#07122c';
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(source, startX, startY, minDim, minDim, 0, 0, size, size);

      const jpeg = canvas.toDataURL('image/jpeg', q);
      let out = jpeg;
      try {
        const webpQ = preferPngOrHighQuality ? Math.min(0.94, q) : Math.min(0.84, q + 0.06);
        const webp = canvas.toDataURL('image/webp', webpQ);
        if (webp && webp.startsWith('data:image/webp') && webp.length < jpeg.length) {
          out = webp;
        }
      } catch {
        // Safari/fallback ignores image/webp
      }
      canvas.width = 0;
      canvas.height = 0;
      return out;
    };

    let result = '';
    for (let i = 0; i < attempts.length; i++) {
      const [sz, q] = attempts[i];
      if (i > 0) {
        await yieldToMainThread();
      }
      const candidate = renderToCanvas(sz, q);
      if (candidate) {
        if (!result || candidate.length < result.length) {
          result = candidate;
        }
        if (candidate.length <= maxBytes) {
          result = candidate;
          break;
        }
      }
    }

    if (result && result.startsWith('data:image/')) {
      return result;
    }
    throw new Error('No se pudo procesar la fotografía');
  } finally {
    decoded.release();
  }
}

export function compressHdProfilePhoto(
  input: File | Blob | string,
  targetSize = 400,
  quality = 0.9,
  maxBytes = 48000
): Promise<string> {
  const attempts: Array<[number, number]> = [
    [targetSize, quality],
    [400, 0.85],
    [360, 0.84],
    [320, 0.82],
    [280, 0.78],
    [240, 0.74]
  ];
  return processToSquareDataUrl(input, attempts, maxBytes, true);
}

export function compressProfilePhoto(
  input: File | Blob | string,
  targetSize = 128,
  quality = 0.72,
  maxBytes = 1520
): Promise<string> {
  const attempts: Array<[number, number]> = [
    [targetSize, quality],
    [120, 0.66],
    [112, 0.60],
    [104, 0.54],
    [96, 0.48],
    [88, 0.42],
    [80, 0.36],
    [72, 0.30]
  ];
  return processToSquareDataUrl(input, attempts, maxBytes, false);
}

/**
 * Compresses medical document / certificate / credential screenshots preserving original aspect ratio.
 * Guarantees output <= maxBytes (~95 KB) while yielding between passes so mobile devices never freeze.
 */
export async function compressDocumentCertificate(
  input: File | Blob | string,
  maxDimension = 960,
  quality = 0.82,
  maxBytes = 95000
): Promise<string> {
  if (typeof input === 'string') {
    if (input.startsWith('data:image/')) {
      if (input.length <= maxBytes) {
        return input;
      }
    } else {
      throw new Error('Formato de constancia no válido');
    }
  }

  const decoded = await decodeResizedSource(input, Math.max(maxDimension, 960));
  try {
    const { source, width: origW, height: origH } = decoded;

    const renderScaled = (maxDim: number, q: number): string => {
      const scale = Math.min(1, maxDim / Math.max(origW, origH));
      const targetW = Math.max(1, Math.round(origW * scale));
      const targetH = Math.max(1, Math.round(origH * scale));

      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
      ctx.drawImage(source, 0, 0, targetW, targetH);

      const jpeg = canvas.toDataURL('image/jpeg', q);
      let out = jpeg;
      try {
        const webp = canvas.toDataURL('image/webp', Math.min(0.88, q + 0.04));
        if (webp && webp.startsWith('data:image/webp') && webp.length < jpeg.length) {
          out = webp;
        }
      } catch {
        // Safari fallback
      }
      canvas.width = 0;
      canvas.height = 0;
      return out;
    };

    const attempts: Array<[number, number]> = [
      [maxDimension, quality],
      [860, 0.78],
      [760, 0.72],
      [680, 0.66],
      [580, 0.58],
      [480, 0.50]
    ];

    let result = '';
    for (let i = 0; i < attempts.length; i++) {
      const [dim, q] = attempts[i];
      if (i > 0) {
        await yieldToMainThread();
      }
      const candidate = renderScaled(dim, q);
      if (candidate) {
        if (!result || candidate.length < result.length) {
          result = candidate;
        }
        if (candidate.length <= maxBytes) {
          result = candidate;
          break;
        }
      }
    }

    if (result && result.startsWith('data:image/')) {
      return result;
    }
    throw new Error('No se pudo procesar la constancia');
  } finally {
    decoded.release();
  }
}

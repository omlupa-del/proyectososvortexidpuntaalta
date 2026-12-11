/**
 * Reliable cross-browser PNG download & mobile share utility.
 * Works across desktop Chrome/Edge, Android Chrome/PWA, iOS Safari, and embedded iframes
 * where raw <a href="data:..."> or synchronous DOM removal often fails silently.
 */

export interface SafePngDownloadResult {
  ok: boolean;
  blobUrl: string;
  previewUrl: string;
  fileName: string;
  blob: Blob | null;
  shared?: boolean;
  isInIframe: boolean;
  error?: string;
}

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function dataUrlToBlob(dataUrl: string): Blob | null {
  try {
    const parts = dataUrl.split(',');
    if (parts.length < 2) return null;
    const mimeMatch = parts[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'image/png';
    const bstr = atob(parts[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch {
    return null;
  }
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve) => {
    try {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => resolve('');
      reader.readAsDataURL(blob);
    } catch {
      resolve('');
    }
  });
}

export async function sourceToPngBlob(
  source: HTMLCanvasElement | Blob | string
): Promise<Blob | null> {
  if (source instanceof Blob) {
    return source;
  }

  if (typeof HTMLCanvasElement !== 'undefined' && source instanceof HTMLCanvasElement) {
    const fromBlob = await new Promise<Blob | null>((resolve) => {
      try {
        source.toBlob((b) => resolve(b), 'image/png');
      } catch {
        resolve(null);
      }
    });
    if (fromBlob) return fromBlob;
    try {
      const dataUrl = source.toDataURL('image/png');
      return dataUrlToBlob(dataUrl);
    } catch {
      return null;
    }
  }

  if (typeof source === 'string') {
    const trimmed = source.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('data:')) {
      return dataUrlToBlob(trimmed);
    }
    try {
      const res = await fetch(trimmed, { cache: 'no-cache' });
      if (!res.ok) return null;
      const fetchedBlob = await res.blob();
      if (fetchedBlob && fetchedBlob.size > 0) {
        return fetchedBlob.type === 'image/png'
          ? fetchedBlob
          : new Blob([fetchedBlob], { type: 'image/png' });
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function triggerBlobAnchorDownload(blobUrl: string, fileName: string): boolean {
  if (typeof document === 'undefined' || !blobUrl) return false;
  try {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => {
      try {
        if (link.parentNode) {
          link.parentNode.removeChild(link);
        }
      } catch {
        // ignore cleanup
      }
    }, 450);
    return true;
  } catch {
    return false;
  }
}

export async function safeDownloadPng(
  source: HTMLCanvasElement | Blob | string,
  rawFileName: string,
  options?: {
    preferShare?: boolean;
    shareTitle?: string;
    shareText?: string;
  }
): Promise<SafePngDownloadResult> {
  const fileName = rawFileName.toLowerCase().endsWith('.png')
    ? rawFileName
    : `${rawFileName}.png`;
  const inIframe = isRunningInIframe();

  const blob = await sourceToPngBlob(source);
  if (!blob) {
    const fallbackPreview = typeof source === 'string' ? source : '';
    return {
      ok: false,
      blobUrl: '',
      previewUrl: fallbackPreview,
      fileName,
      blob: null,
      isInIframe: inIframe,
      error: 'No se pudo preparar la imagen PNG para descargar.'
    };
  }

  const blobUrl = URL.createObjectURL(blob);
  const previewUrl =
    typeof source === 'string' && source.startsWith('data:')
      ? source
      : (await blobToDataUrl(blob)) || blobUrl;

  // Try native Share Sheet when explicitly requested (ideal on iOS/Android to Save to Photos)
  if (
    options?.preferShare &&
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function'
  ) {
    try {
      const file = new File([blob], fileName, { type: 'image/png' });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: options.shareTitle || 'Vortex ID · Imagen QR PNG',
          text: options.shareText || 'Guardá esta imagen PNG en tu dispositivo.'
        });
        return {
          ok: true,
          blobUrl,
          previewUrl,
          fileName,
          blob,
          shared: true,
          isInIframe: inIframe
        };
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (/abort|cancel/i.test(msg)) {
        // User cancelled share; still allow anchor download / preview below
      }
    }
  }

  const triggered = triggerBlobAnchorDownload(blobUrl, fileName);

  return {
    ok: triggered,
    blobUrl,
    previewUrl,
    fileName,
    blob,
    shared: false,
    isInIframe: inIframe
  };
}

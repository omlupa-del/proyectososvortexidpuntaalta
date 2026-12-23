/**
 * Lightweight shared client cache for RainViewer real-time precipitation & storm radar frames.
 * Free public tier provides global radar tiles up to native zoom 7 (overzoomed cleanly on local maps).
 */

export interface RainRadarFrame {
  time: number; // Unix seconds
  path: string;
  labelArt: string; // e.g. "07:50"
}

export interface RainRadarSnapshot {
  host: string;
  frames: RainRadarFrame[];
  fetchedAt: number;
}

const RAINVIEWER_MAPS_URL = 'https://api.rainviewer.com/public/weather-maps.json';
const CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_FRAMES = 6;
export const RAINVIEWER_MAX_NATIVE_ZOOM = 7;

let memoryCache: RainRadarSnapshot | null = null;
let inFlightPromise: Promise<RainRadarSnapshot | null> | null = null;

function formatArtTimeFromUnix(unixSeconds: number): string {
  try {
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date(unixSeconds * 1000));
  } catch {
    return '';
  }
}

export async function fetchRainRadarFrames(force = false): Promise<RainRadarSnapshot | null> {
  const now = Date.now();
  if (!force && memoryCache && now - memoryCache.fetchedAt < CACHE_TTL_MS) {
    return memoryCache;
  }
  if (inFlightPromise) return inFlightPromise;

  inFlightPromise = (async () => {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      const res = await fetch(RAINVIEWER_MAPS_URL, {
        cache: 'no-store',
        signal: controller.signal
      });
      clearTimeout(timeout);
      if (!res.ok) return memoryCache;

      const json = (await res.json()) as {
        host?: string;
        radar?: {
          past?: Array<{ time?: number; path?: string }>;
        };
      };

      const host = typeof json.host === 'string' && json.host.startsWith('https://')
        ? json.host.replace(/\/+$/, '')
        : '';
      const rawPast = Array.isArray(json.radar?.past) ? json.radar!.past! : [];
      if (!host || rawPast.length === 0) return memoryCache;

      const frames: RainRadarFrame[] = rawPast
        .filter((f): f is { time: number; path: string } =>
          typeof f?.time === 'number' && Number.isFinite(f.time) && typeof f?.path === 'string' && f.path.startsWith('/')
        )
        .slice(-MAX_FRAMES)
        .map((f) => ({
          time: f.time,
          path: f.path,
          labelArt: formatArtTimeFromUnix(f.time)
        }));

      if (frames.length === 0) return memoryCache;

      memoryCache = {
        host,
        frames,
        fetchedAt: Date.now()
      };
      return memoryCache;
    } catch {
      return memoryCache;
    } finally {
      inFlightPromise = null;
    }
  })();

  return inFlightPromise;
}

export function buildRainRadarTileUrl(
  host: string,
  path: string,
  radarZoom: number,
  tx: number,
  ty: number
): string {
  // Color scheme 2 (Universal Blue) + smooth=1 + snow=1
  return `${host}${path}/256/${radarZoom}/${tx}/${ty}/2/1_1.png`;
}

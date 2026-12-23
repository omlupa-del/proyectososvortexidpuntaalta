import React, { useMemo, useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  Flame,
  Siren,
  ExternalLink,
  ZoomIn,
  ZoomOut,
  MapPin,
  CloudRain,
  Play,
  Pause
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import {
  buildRainRadarTileUrl,
  fetchRainRadarFrames,
  RAINVIEWER_MAX_NATIVE_ZOOM,
  type RainRadarSnapshot
} from '../utils/rainRadar';

export type AlertMapLevel = 'verde' | 'amarilla' | 'naranja' | 'roja';

interface LocalityAlertMapProps {
  lat?: number | null;
  lon?: number | null;
  localityName: string;
  provinceName?: string;
  alertLevel: AlertMapLevel;
  todayPeakLevel?: AlertMapLevel | null;
  smnUrl?: string;
  isLive?: boolean;
  onInspectDetails?: () => void;
}

const DEFAULT_LAT = -38.885;
const DEFAULT_LON = -62.0736;
const TILE_SIZE = 256;

interface AlertTheme {
  label: string;
  shortLabel: string;
  verdict: string;
  hex: string;
  hexDeep: string;
  ringColor: string;
  borderClass: string;
  badgeBgClass: string;
  badgeTextClass: string;
  radarDuration: string;
  ringDuration: string;
  ringCount: number;
  washGradientDark: string;
  washGradientLight: string;
  scaleActiveClass: string;
  dotColor: string;
}

const ALERT_THEMES: Record<AlertMapLevel, AlertTheme> = {
  verde: {
    label: 'Alerta Verde',
    shortLabel: 'Verde',
    verdict: 'Sin fenómenos peligrosos',
    hex: '#10b981',
    hexDeep: '#047857',
    ringColor: 'rgba(16, 185, 129, 0.85)',
    borderClass: 'border-emerald-500/80 dark:border-emerald-400/75',
    badgeBgClass: 'bg-emerald-600 dark:bg-emerald-500',
    badgeTextClass: 'text-white dark:text-slate-950',
    radarDuration: '9s',
    ringDuration: '3.6s',
    ringCount: 1,
    washGradientDark:
      'radial-gradient(circle at 50% 50%, rgba(16,185,129,0.28) 0%, rgba(5,150,105,0.18) 48%, rgba(4,47,36,0.52) 100%)',
    washGradientLight:
      'radial-gradient(circle at 50% 50%, rgba(16,185,129,0.24) 0%, rgba(16,185,129,0.14) 50%, rgba(6,78,59,0.28) 100%)',
    scaleActiveClass: 'bg-emerald-500 text-slate-950 font-black shadow-[0_0_12px_rgba(16,185,129,0.7)]',
    dotColor: '#10b981'
  },
  amarilla: {
    label: 'Alerta Amarilla',
    shortLabel: 'Amarilla',
    verdict: 'Precaución · Informate',
    hex: '#facc15',
    hexDeep: '#a16207',
    ringColor: 'rgba(250, 204, 21, 0.95)',
    borderClass: 'border-yellow-500 dark:border-yellow-400',
    badgeBgClass: 'bg-yellow-400',
    badgeTextClass: 'text-slate-950',
    radarDuration: '5.5s',
    ringDuration: '2.6s',
    ringCount: 2,
    washGradientDark:
      'radial-gradient(circle at 50% 50%, rgba(250,204,21,0.34) 0%, rgba(234,179,8,0.24) 48%, rgba(66,32,6,0.56) 100%)',
    washGradientLight:
      'radial-gradient(circle at 50% 50%, rgba(250,204,21,0.38) 0%, rgba(234,179,8,0.24) 52%, rgba(161,98,7,0.34) 100%)',
    scaleActiveClass: 'bg-yellow-400 text-slate-950 font-black shadow-[0_0_14px_rgba(250,204,21,0.85)]',
    dotColor: '#facc15'
  },
  naranja: {
    label: 'Alerta Naranja',
    shortLabel: 'Naranja',
    verdict: 'Riesgo alto · Preparate',
    hex: '#f97316',
    hexDeep: '#c2410c',
    ringColor: 'rgba(249, 115, 22, 0.96)',
    borderClass: 'border-orange-500 dark:border-orange-400',
    badgeBgClass: 'bg-orange-500',
    badgeTextClass: 'text-slate-950',
    radarDuration: '3.6s',
    ringDuration: '2.1s',
    ringCount: 2,
    washGradientDark:
      'radial-gradient(circle at 50% 50%, rgba(249,115,22,0.42) 0%, rgba(234,88,12,0.30) 48%, rgba(67,20,7,0.62) 100%)',
    washGradientLight:
      'radial-gradient(circle at 50% 50%, rgba(249,115,22,0.40) 0%, rgba(234,88,12,0.28) 50%, rgba(124,45,18,0.36) 100%)',
    scaleActiveClass: 'bg-orange-500 text-slate-950 font-black shadow-[0_0_16px_rgba(249,115,22,0.9)]',
    dotColor: '#f97316'
  },
  roja: {
    label: 'Alerta Roja',
    shortLabel: 'Roja',
    verdict: 'Peligro extremo · Protegete',
    hex: '#ef4444',
    hexDeep: '#991b1b',
    ringColor: 'rgba(239, 68, 68, 0.98)',
    borderClass: 'border-red-500 dark:border-red-400',
    badgeBgClass: 'bg-red-600',
    badgeTextClass: 'text-white',
    radarDuration: '2.2s',
    ringDuration: '1.5s',
    ringCount: 3,
    washGradientDark:
      'radial-gradient(circle at 50% 50%, rgba(239,68,68,0.48) 0%, rgba(220,38,38,0.34) 48%, rgba(69,10,10,0.68) 100%)',
    washGradientLight:
      'radial-gradient(circle at 50% 50%, rgba(239,68,68,0.44) 0%, rgba(220,38,38,0.30) 52%, rgba(127,29,29,0.42) 100%)',
    scaleActiveClass: 'bg-red-600 text-white font-black shadow-[0_0_18px_rgba(239,68,68,0.95)]',
    dotColor: '#ef4444'
  }
};

const LEVEL_ORDER: AlertMapLevel[] = ['verde', 'amarilla', 'naranja', 'roja'];

// Simplified real coastline & reference towns for Bahía Blanca estuary / Coronel Rosales offline SVG fallback
const PUNTA_ALTA_NORTH_COAST: [number, number][] = [
  [-38.68, -62.45],
  [-38.74, -62.30],
  [-38.79, -62.26],
  [-38.82, -62.21],
  [-38.85, -62.17],
  [-38.89, -62.11],
  [-38.91, -62.06],
  [-38.93, -62.02],
  [-38.94, -61.96],
  [-38.94, -61.84],
  [-38.97, -61.70],
  [-39.00, -61.55],
  [-39.02, -61.35],
  [-38.45, -61.35],
  [-38.45, -62.45]
];

const PUNTA_ALTA_SOUTH_ISLANDS: [number, number][][] = [
  [
    [-38.95, -62.24],
    [-38.99, -62.14],
    [-39.04, -62.09],
    [-39.08, -62.18],
    [-39.03, -62.28]
  ],
  [
    [-39.01, -62.04],
    [-39.05, -61.92],
    [-39.13, -61.88],
    [-39.16, -62.00],
    [-39.09, -62.07]
  ]
];

const PUNTA_ALTA_REFS: { name: string; lat: number; lon: number; major?: boolean }[] = [
  { name: 'Punta Alta', lat: -38.885, lon: -62.0736, major: true },
  { name: 'Pto. Belgrano', lat: -38.889, lon: -62.104 },
  { name: 'Bahía Blanca', lat: -38.7183, lon: -62.2663 },
  { name: 'Villa Arias', lat: -38.838, lon: -62.148 },
  { name: 'Pehuen-Có', lat: -39.003, lon: -61.56 }
];

function latLonToTileFloat(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const safeLat = Math.max(-85, Math.min(85, lat));
  const n = Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * n;
  const latRad = (safeLat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

function isNearPuntaAlta(lat: number, lon: number): boolean {
  return Math.abs(lat - DEFAULT_LAT) < 0.45 && Math.abs(lon - DEFAULT_LON) < 0.55;
}

function renderAlertIcon(level: AlertMapLevel, className: string) {
  switch (level) {
    case 'roja':
      return <Siren className={className} aria-hidden="true" />;
    case 'naranja':
      return <Flame className={className} aria-hidden="true" />;
    case 'amarilla':
      return <AlertTriangle className={className} aria-hidden="true" />;
    default:
      return <ShieldCheck className={className} aria-hidden="true" />;
  }
}

export const LocalityAlertMap: React.FC<LocalityAlertMapProps> = ({
  lat,
  lon,
  localityName,
  provinceName,
  alertLevel,
  todayPeakLevel,
  smnUrl = 'https://www.smn.gob.ar/alertas',
  isLive = true,
  onInspectDetails
}) => {
  const { isDark } = useTheme();
  const [zoom, setZoom] = useState<6 | 10 | 11 | 12>(11);
  const [failedTiles, setFailedTiles] = useState<Record<string, boolean>>({});
  const [loadedTiles, setLoadedTiles] = useState<Record<string, boolean>>({});
  const [radarEnabled, setRadarEnabled] = useState<boolean>(true);
  const [radarPlaying, setRadarPlaying] = useState<boolean>(false);
  const [radarSnapshot, setRadarSnapshot] = useState<RainRadarSnapshot | null>(null);
  const [radarFrameIdx, setRadarFrameIdx] = useState<number>(0);
  const [radarFailed, setRadarFailed] = useState<Record<string, boolean>>({});
  const radarPlayingRef = React.useRef(false);
  radarPlayingRef.current = radarPlaying;

  const centerLat = typeof lat === 'number' && Number.isFinite(lat) ? lat : DEFAULT_LAT;
  const centerLon = typeof lon === 'number' && Number.isFinite(lon) ? lon : DEFAULT_LON;
  const showCoronelRosalesSvg = isNearPuntaAlta(centerLat, centerLon);

  const theme = ALERT_THEMES[alertLevel];
  const peakLevelHigher =
    todayPeakLevel &&
    LEVEL_ORDER.indexOf(todayPeakLevel) > LEVEL_ORDER.indexOf(alertLevel)
      ? todayPeakLevel
      : null;
  const peakTheme = peakLevelHigher ? ALERT_THEMES[peakLevelHigher] : null;

  const tileGrid = useMemo(() => {
    const center = latLonToTileFloat(centerLat, centerLon, zoom);
    const tileX = Math.floor(center.x);
    const tileY = Math.floor(center.y);
    const fracX = center.x - tileX;
    const fracY = center.y - tileY;
    const maxIndex = Math.pow(2, zoom);
    const style = isDark ? 'dark_all' : 'voyager';

    const tiles: {
      key: string;
      url: string;
      leftPx: number;
      topPx: number;
    }[] = [];

    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = ((tileX + dx) % maxIndex + maxIndex) % maxIndex;
        const ty = tileY + dy;
        if (ty < 0 || ty >= maxIndex) continue;
        const subdomain = ['a', 'b', 'c'][(Math.abs(tx + ty)) % 3];
        const url = `https://${subdomain}.basemaps.cartocdn.com/${style}/${zoom}/${tx}/${ty}.png`;
        tiles.push({
          key: `${style}-${zoom}-${tx}-${ty}`,
          url,
          leftPx: (dx - fracX) * TILE_SIZE,
          topPx: (dy - fracY) * TILE_SIZE
        });
      }
    }
    return { tiles, center };
  }, [centerLat, centerLon, zoom, isDark]);

  // Project offline SVG reference geometry cleanly onto a 400x240 viewBox
  const offlineProjection = useMemo(() => {
    const viewW = 400;
    const viewH = 240;
    const pxPerTile = zoom === 12 ? 320 : zoom === 11 ? 260 : 210;
    const project = (pLat: number, pLon: number) => {
      const pt = latLonToTileFloat(pLat, pLon, zoom);
      const x = viewW / 2 + (pt.x - tileGrid.center.x) * pxPerTile;
      const y = viewH / 2 + (pt.y - tileGrid.center.y) * pxPerTile;
      return { x, y };
    };
    const toPoints = (coords: [number, number][]) =>
      coords
        .map(([pLat, pLon]) => {
          const { x, y } = project(pLat, pLon);
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(' ');
    return {
      viewW,
      viewH,
      landPoints: toPoints(PUNTA_ALTA_NORTH_COAST),
      islandPoints: PUNTA_ALTA_SOUTH_ISLANDS.map(toPoints),
      refs: PUNTA_ALTA_REFS.map((r) => ({ ...r, ...project(r.lat, r.lon) }))
    };
  }, [tileGrid.center.x, tileGrid.center.y, zoom]);

  // Fetch live RainViewer precipitation & storm radar frames (shared 5-min cache)
  React.useEffect(() => {
    if (!radarEnabled) return;
    let active = true;
    const load = () => {
      fetchRainRadarFrames(false).then((snap) => {
        if (!active || !snap || snap.frames.length === 0) return;
        setRadarSnapshot(snap);
        setRadarFrameIdx((prev) =>
          radarPlayingRef.current && prev >= 0 && prev < snap.frames.length
            ? prev
            : snap.frames.length - 1
        );
      });
    };
    load();
    const timer = window.setInterval(load, 5 * 60 * 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [radarEnabled]);

  // Animate across the last ~50 minutes of real radar sweeps when playing
  React.useEffect(() => {
    if (!radarEnabled || !radarPlaying || !radarSnapshot || radarSnapshot.frames.length <= 1) {
      return;
    }
    const id = window.setInterval(() => {
      setRadarFrameIdx((prev) => (prev + 1) % radarSnapshot.frames.length);
    }, 850);
    return () => window.clearInterval(id);
  }, [radarEnabled, radarPlaying, radarSnapshot]);

  const activeRadarFrame =
    radarEnabled && radarSnapshot && radarSnapshot.frames.length > 0
      ? radarSnapshot.frames[Math.min(radarFrameIdx, radarSnapshot.frames.length - 1)]
      : null;

  // Geographically locked RainViewer radar tiles (overzoomed from native max z=7 when zoomed in)
  const radarTiles = useMemo(() => {
    if (!activeRadarFrame || !radarSnapshot) return [];
    const radarZoom = Math.min(zoom, RAINVIEWER_MAX_NATIVE_ZOOM);
    const scale = Math.pow(2, zoom - radarZoom);
    const tileSizePx = TILE_SIZE * scale;
    const rCenter = latLonToTileFloat(centerLat, centerLon, radarZoom);
    const maxIdx = Math.pow(2, radarZoom);
    const baseTx = Math.floor(rCenter.x);
    const baseTy = Math.floor(rCenter.y);
    const halfViewW = 280;
    const halfViewH = 160;
    const step = 1;

    const list: { key: string; url: string; leftPx: number; topPx: number; sizePx: number }[] = [];
    for (let dy = -step; dy <= step; dy++) {
      for (let dx = -step; dx <= step; dx++) {
        const rawTx = baseTx + dx;
        const ty = baseTy + dy;
        if (ty < 0 || ty >= maxIdx) continue;
        const tx = ((rawTx % maxIdx) + maxIdx) % maxIdx;
        const leftPx = (rawTx - rCenter.x) * tileSizePx;
        const topPx = (ty - rCenter.y) * tileSizePx;
        if (
          leftPx + tileSizePx < -halfViewW ||
          leftPx > halfViewW ||
          topPx + tileSizePx < -halfViewH ||
          topPx > halfViewH
        ) {
          continue;
        }
        const url = buildRainRadarTileUrl(
          radarSnapshot.host,
          activeRadarFrame.path,
          radarZoom,
          tx,
          ty
        );
        list.push({
          key: `${activeRadarFrame.time}-${radarZoom}-${tx}-${ty}`,
          url,
          leftPx,
          topPx,
          sizePx: tileSizePx
        });
      }
    }
    return list;
  }, [activeRadarFrame, radarSnapshot, zoom, centerLat, centerLon]);

  const anyTileLoaded = tileGrid.tiles.some((t) => loadedTiles[t.key] && !failedTiles[t.key]);
  const coordsLabel = `${centerLat.toFixed(2)}°, ${centerLon.toFixed(2)}°`;
  const rangeKmLabel =
    zoom === 12
      ? 'Radio ~8 km'
      : zoom === 11
        ? 'Radio ~18 km'
        : zoom === 10
          ? 'Radio ~36 km'
          : 'Vista radar ~550 km';

  const handleCycleZoom = (e: React.MouseEvent) => {
    e.stopPropagation();
    setZoom((prev) => (prev === 11 ? 12 : prev === 12 ? 10 : prev === 10 ? 6 : 11));
  };

  const handleToggleRadar = (e: React.MouseEvent) => {
    e.stopPropagation();
    setRadarEnabled((prev) => {
      const next = !prev;
      if (!next) setRadarPlaying(false);
      return next;
    });
  };

  const handleToggleRadarPlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!radarEnabled) {
      setRadarEnabled(true);
      setRadarPlaying(true);
      return;
    }
    setRadarPlaying((prev) => !prev);
  };

  return (
    <div
      className={`relative w-full h-[228px] sm:h-[244px] rounded-2xl overflow-hidden border-2 shadow-lg transition-colors select-none ${theme.borderClass} ${
        isDark ? 'bg-[#07152e]' : 'bg-[#dbeafe]'
      }`}
      style={{
        boxShadow:
          alertLevel === 'roja'
            ? '0 0 28px rgba(239, 68, 68, 0.35)'
            : alertLevel === 'naranja'
              ? '0 0 24px rgba(249, 115, 22, 0.30)'
              : alertLevel === 'amarilla'
                ? '0 0 20px rgba(250, 204, 21, 0.28)'
                : '0 0 16px rgba(16, 185, 129, 0.18)'
      }}
      role="region"
      aria-label={`Mapa de alerta de ${localityName}: ${theme.label}`}
    >
      {/* LAYER 1: Built-in Cartographic SVG Fallback (always crisp offline, real estuary for Punta Alta) */}
      <svg
        viewBox={`0 0 ${offlineProjection.viewW} ${offlineProjection.viewH}`}
        preserveAspectRatio="xMidYMid slice"
        className={`absolute inset-0 w-full h-full transition-opacity duration-300 ${
          anyTileLoaded ? 'opacity-20' : 'opacity-100'
        }`}
        aria-hidden="true"
      >
        {/* Subtle sea / terrain base */}
        <rect
          width={offlineProjection.viewW}
          height={offlineProjection.viewH}
          fill={isDark ? '#061a36' : '#bfdbfe'}
        />
        {/* Geographic grid lines */}
        {[40, 100, 160, 220, 280, 340].map((gx) => (
          <line
            key={`gx-${gx}`}
            x1={gx}
            y1={0}
            x2={gx}
            y2={offlineProjection.viewH}
            stroke={isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)'}
            strokeWidth="1"
          />
        ))}
        {[40, 80, 120, 160, 200].map((gy) => (
          <line
            key={`gy-${gy}`}
            x1={0}
            y1={gy}
            x2={offlineProjection.viewW}
            y2={gy}
            stroke={isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.08)'}
            strokeWidth="1"
          />
        ))}

        {showCoronelRosalesSvg ? (
          <>
            <polygon
              points={offlineProjection.landPoints}
              fill={isDark ? '#0f274a' : '#e2e8f0'}
              stroke={theme.hex}
              strokeOpacity={0.55}
              strokeWidth="1.5"
            />
            {offlineProjection.islandPoints.map((pts, idx) => (
              <polygon
                key={idx}
                points={pts}
                fill={isDark ? '#0c2040' : '#cbd5e1'}
                stroke={theme.hex}
                strokeOpacity={0.35}
                strokeWidth="1"
              />
            ))}
            {offlineProjection.refs.map((ref) =>
              ref.x > -20 &&
              ref.x < offlineProjection.viewW + 20 &&
              ref.y > -10 &&
              ref.y < offlineProjection.viewH + 10 ? (
                <g key={ref.name}>
                  <circle
                    cx={ref.x}
                    cy={ref.y}
                    r={ref.major ? 3.5 : 2}
                    fill={ref.major ? theme.hex : isDark ? '#cbd5e1' : '#334155'}
                  />
                  {!ref.major && (
                    <text
                      x={ref.x + 5}
                      y={ref.y + 3}
                      fill={isDark ? 'rgba(226,232,240,0.72)' : 'rgba(15,23,42,0.68)'}
                      fontSize="8.5"
                      fontWeight="600"
                    >
                      {ref.name}
                    </text>
                  )}
                </g>
              ) : null
            )}
          </>
        ) : (
          <g>
            {/* Generic topographic contours for traveling cities when offline */}
            {[36, 68, 102, 138].map((r, i) => (
              <circle
                key={r}
                cx={200}
                cy={120}
                r={r}
                fill="none"
                stroke={theme.hex}
                strokeOpacity={0.28 - i * 0.05}
                strokeWidth={1.2}
                strokeDasharray={i % 2 === 1 ? '4 4' : undefined}
              />
            ))}
            <line
              x1={200}
              y1={0}
              x2={200}
              y2={240}
              stroke={theme.hex}
              strokeOpacity={0.18}
              strokeWidth="1"
            />
            <line
              x1={0}
              y1={120}
              x2={400}
              y2={120}
              stroke={theme.hex}
              strokeOpacity={0.18}
              strokeWidth="1"
            />
          </g>
        )}
      </svg>

      {/* LAYER 2: Real Web Mercator Locality Map Tiles (CartoDB Positron / Dark Matter) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="absolute top-1/2 left-1/2 w-0 h-0"
          aria-hidden="true"
        >
          {tileGrid.tiles.map((tile) =>
            failedTiles[tile.key] ? null : (
              <img
                key={tile.key}
                src={tile.url}
                alt=""
                width={TILE_SIZE}
                height={TILE_SIZE}
                referrerPolicy="no-referrer"
                onLoad={() =>
                  setLoadedTiles((prev) => (prev[tile.key] ? prev : { ...prev, [tile.key]: true }))
                }
                onError={() =>
                  setFailedTiles((prev) => (prev[tile.key] ? prev : { ...prev, [tile.key]: true }))
                }
                className={`absolute max-w-none transition-opacity duration-300 ${
                  loadedTiles[tile.key] ? 'opacity-100' : 'opacity-0'
                }`}
                style={{
                  width: `${TILE_SIZE}px`,
                  height: `${TILE_SIZE}px`,
                  left: `${tile.leftPx}px`,
                  top: `${tile.topPx}px`,
                  filter: isDark
                    ? 'contrast(1.08) brightness(0.92)'
                    : 'contrast(1.05) saturate(0.75) brightness(0.98)'
                }}
              />
            )
          )}
        </div>
      </div>

      {/* LAYER 2B: Real-Time Precipitation & Storm Radar Tiles (RainViewer) */}
      {radarEnabled && radarTiles.length > 0 && (
        <div
          className="pointer-events-none absolute inset-0 overflow-hidden"
          aria-hidden="true"
        >
          <div className="absolute top-1/2 left-1/2 w-0 h-0">
            {radarTiles.map((rt) =>
              radarFailed[rt.key] ? null : (
                <img
                  key={rt.key}
                  src={rt.url}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setRadarFailed((prev) => (prev[rt.key] ? prev : { ...prev, [rt.key]: true }))
                  }
                  className="absolute max-w-none transition-opacity duration-300"
                  style={{
                    width: `${rt.sizePx}px`,
                    height: `${rt.sizePx}px`,
                    left: `${rt.leftPx}px`,
                    top: `${rt.topPx}px`,
                    opacity: zoom <= 7 ? 0.85 : 0.68
                  }}
                />
              )
            )}
          </div>
        </div>
      )}

      {/* LAYER 3: Unmistakable Chromatic Alert Dome Wash over the whole locality */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: isDark ? theme.washGradientDark : theme.washGradientLight
        }}
      />

      {/* LAYER 4: Rotating Conic Radar Sweep + Alert Perimeter Rings */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        {/* Outer upcoming peak dashed ring when SMN scheduled higher alert later today */}
        {peakTheme && (
          <div
            className="absolute w-48 h-48 sm:w-52 sm:h-52 rounded-full border-2 border-dashed"
            style={{ borderColor: peakTheme.hex }}
          />
        )}

        {/* Active static zone boundary ring */}
        <div
          className={`absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full border-2 ${
            alertLevel === 'amarilla' ? 'border-dashed' : ''
          }`}
          style={{
            borderColor: theme.ringColor,
            backgroundColor: `${theme.hex}18`
          }}
        />

        {/* Rotating radar beam */}
        <div
          className="absolute w-[340px] h-[340px] rounded-full animate-radar-sweep"
          style={{
            animationDuration: theme.radarDuration,
            background: `conic-gradient(from 0deg, transparent 0deg, transparent 275deg, ${theme.hex}55 342deg, ${theme.hex}AA 360deg)`
          }}
        />

        {/* Expanding shockwave beacon rings */}
        {Array.from({ length: theme.ringCount }).map((_, idx) => (
          <div
            key={idx}
            className="absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full border-2 animate-alert-ring"
            style={{
              borderColor: theme.hex,
              animationDuration: theme.ringDuration,
              animationDelay: `${(idx * 0.8).toFixed(2)}s`
            }}
          />
        ))}
      </div>

      {/* Tactical corner viewfinder brackets in the active alert color */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-2">
        <span
          className="absolute top-0 left-0 w-3.5 h-3.5 border-t-2 border-l-2 rounded-tl-sm"
          style={{ borderColor: theme.hex }}
        />
        <span
          className="absolute top-0 right-0 w-3.5 h-3.5 border-t-2 border-r-2 rounded-tr-sm"
          style={{ borderColor: theme.hex }}
        />
        <span
          className="absolute bottom-11 left-0 w-3.5 h-3.5 border-b-2 border-l-2 rounded-bl-sm"
          style={{ borderColor: theme.hex }}
        />
        <span
          className="absolute bottom-11 right-0 w-3.5 h-3.5 border-b-2 border-r-2 rounded-br-sm"
          style={{ borderColor: theme.hex }}
        />
      </div>

      {/* Center Locality Alert Pin */}
      <button
        type="button"
        onClick={onInspectDetails}
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-[58%] z-10 flex flex-col items-center gap-1 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-xl cursor-pointer"
        title={`${localityName} · ${theme.label} — Tocá para ver detalles`}
        aria-label={`Ver detalles de ${theme.label} en ${localityName}`}
      >
        <div
          className={`w-10 h-10 rounded-full flex items-center justify-center border-2 border-white shadow-xl transition-transform group-hover:scale-110 group-active:scale-95 ${theme.badgeBgClass} ${theme.badgeTextClass} ${
            alertLevel === 'roja' || alertLevel === 'naranja' ? 'animate-weather-vibrate' : ''
          }`}
        >
          {renderAlertIcon(alertLevel, 'w-5 h-5')}
        </div>
        <span className="px-2 py-0.5 rounded-md bg-slate-950/85 text-white text-[10px] font-black tracking-wide shadow-md whitespace-nowrap max-w-[175px] truncate border border-white/20">
          {localityName}
        </span>
      </button>

      {/* Top Overlay: Location Header + Zoom Toggle */}
      <div className="absolute top-0 inset-x-0 z-10 px-2.5 pt-2 pb-4 bg-gradient-to-b from-slate-950/82 via-slate-950/48 to-transparent flex items-start justify-between gap-2">
        <div className="min-w-0 text-left">
          <div className="flex items-center gap-1 text-[10px] font-extrabold text-white leading-tight truncate">
            <MapPin className="w-3 h-3 shrink-0" style={{ color: theme.hex }} aria-hidden="true" />
            <span className="truncate">
              {localityName}
              {provinceName ? `, ${provinceName}` : ''}
            </span>
          </div>
          <div className="text-[9.5px] font-mono text-slate-200/90 tabular-nums leading-tight mt-0.5">
            {coordsLabel} · {rangeKmLabel}
            {!isLive ? ' · sin red' : ''}
          </div>
        </div>

        <div className="shrink-0 flex items-center gap-1">
          <button
            type="button"
            onClick={handleToggleRadar}
            className={`min-h-[28px] px-2 py-1 rounded-lg border text-[10px] font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer ${
              radarEnabled
                ? 'bg-sky-600/90 hover:bg-sky-500 border-sky-300/70 text-white'
                : 'bg-slate-950/75 hover:bg-slate-900 border-white/25 text-slate-200'
            }`}
            title="Mostrar u ocultar radar real de lluvias y tormentas en vivo (celeste: lluvia leve · amarillo/rojo: tormenta fuerte)"
            aria-label={radarEnabled ? 'Ocultar capa de radar de lluvias' : 'Mostrar capa de radar de lluvias'}
            aria-pressed={radarEnabled}
          >
            <CloudRain className="w-3 h-3 shrink-0" aria-hidden="true" />
            <span className="tabular-nums">
              Radar
              {radarEnabled && activeRadarFrame?.labelArt ? (
                <span className="hidden min-[420px]:inline"> {activeRadarFrame.labelArt}</span>
              ) : null}
            </span>
          </button>

          {radarEnabled && radarSnapshot && radarSnapshot.frames.length > 1 && (
            <button
              type="button"
              onClick={handleToggleRadarPlay}
              className="min-h-[28px] w-7 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-white/25 text-white inline-flex items-center justify-center transition active:scale-95 cursor-pointer"
              title={radarPlaying ? 'Pausar animación del radar' : 'Animar últimos ~50 min de lluvias y tormentas'}
              aria-label={radarPlaying ? 'Pausar animación del radar' : 'Reproducir animación del radar'}
            >
              {radarPlaying ? (
                <Pause className="w-3 h-3 shrink-0" aria-hidden="true" />
              ) : (
                <Play className="w-3 h-3 shrink-0" aria-hidden="true" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={handleCycleZoom}
            className="min-h-[28px] px-2 py-1 rounded-lg bg-slate-950/75 hover:bg-slate-900 border border-white/25 text-white text-[10px] font-bold inline-flex items-center gap-1 transition active:scale-95 cursor-pointer"
            title="Cambiar escala del mapa (Local / Zona / Región / Radar amplio)"
            aria-label="Cambiar zoom del mapa de alerta"
          >
            {zoom === 12 ? (
              <ZoomOut className="w-3 h-3 shrink-0" aria-hidden="true" />
            ) : (
              <ZoomIn className="w-3 h-3 shrink-0" aria-hidden="true" />
            )}
            <span>
              {zoom === 12 ? 'Local' : zoom === 11 ? 'Zona' : zoom === 10 ? 'Región' : 'Amplio'}
            </span>
          </button>
        </div>
      </div>

      {/* Bottom Overlay: Unmistakable Active Alert Verdict + 4-Level Confirmation Bar */}
      <div className="absolute bottom-0 inset-x-0 z-10 px-2.5 pt-5 pb-2 bg-gradient-to-t from-slate-950/94 via-slate-950/84 to-transparent space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-[10px] leading-none">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/80"
              style={{ backgroundColor: theme.hex }}
              aria-hidden="true"
            />
            <span className="font-black text-white uppercase tracking-wide truncate">
              {theme.label}
            </span>
            <span className="hidden min-[380px]:inline text-slate-300 font-semibold truncate">
              · {peakTheme ? `Luego hoy: ${peakTheme.shortLabel}` : theme.verdict}
            </span>
          </div>

          <a
            href={smnUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="shrink-0 inline-flex items-center gap-1 text-[9.5px] font-bold text-cyan-300 hover:text-white transition whitespace-nowrap"
            title="Abrir mapa oficial de alertas del SMN"
          >
            <span>SMN</span>
            <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
          </a>
        </div>

        {/* 4-Level Active Alert Scale Confirmation Strip */}
        <div
          className="grid grid-cols-4 gap-1"
          role="group"
          aria-label="Escala oficial de alerta meteorológica"
        >
          {LEVEL_ORDER.map((lvl) => {
            const isActive = lvl === alertLevel;
            const cfg = ALERT_THEMES[lvl];
            return (
              <div
                key={lvl}
                aria-current={isActive ? 'true' : undefined}
                className={`h-5 rounded-md flex items-center justify-center text-[9px] uppercase tracking-wider transition-all ${
                  isActive
                    ? `${cfg.scaleActiveClass} ring-1 ring-white`
                    : 'bg-white/10 text-slate-300/65 font-semibold border border-white/10'
                }`}
              >
                {cfg.shortLabel}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

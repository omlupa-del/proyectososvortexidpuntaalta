/**
 * @module WEATHER_CORE (ENCAPSULATED / PROTECTED)
 * Do NOT modify this module during unrelated feature edits unless explicitly
 * requested by the user. Verified by `npm run verify:weather`.
 *
 * Calibrated directly against Argentina's Servicio Meteorológico Nacional (SMN)
 * Sistema de Alerta Temprana (SAT) criteria and cross-checked live against
 * official SMN public feeds (`ssl.smn.gob.ar` CAP + Avisos a Corto Plazo GeoRSS),
 * nearest physical SMN airport station (METAR/TAF + FIR SIGMET), and multi-model consensus
 * for Punta Alta / Coronel Rosales AND any destination across Argentina (Modo Viajero).
 */
export type WeatherAlertLevel = 'verde' | 'amarilla' | 'naranja' | 'roja';

export interface SmnExtremeTempAlert {
  level: WeatherAlertLevel;
  type: 'calor' | 'frio';
  headline: string;
  detail: string;
  expiresAt?: string;
  url: string;
}

export interface SmnOfficialStatus {
  feedReachable: boolean;
  matched: boolean;
  level: WeatherAlertLevel | null;
  todayPeakLevel?: WeatherAlertLevel | null;
  headline?: string;
  description?: string;
  onsetAt?: string;
  expiresAt?: string;
  isScheduledLaterToday?: boolean;
  upcomingNote?: string;
  sourceFeed?: string;
  checkedAtIso?: string;
  issuedAtIso?: string;
  extremeTempAlert?: SmnExtremeTempAlert | null;
}

export interface WindGustAdvisory {
  active: boolean;
  thresholdKmh: number;
  gustKmh: number;
  sustainedKmh: number;
  tier: 'normal' | 'aviso' | 'fuerte' | 'extremo';
  title: string;
  detail: string;
}

export const WIND_GUST_ALERT_THRESHOLD_KMH = 60;

export function evaluateWindGustAdvisory(
  windGusts: number | null,
  windSpeed: number | null,
  locationLabel = 'Punta Alta'
): WindGustAdvisory {
  const gust = typeof windGusts === 'number' && Number.isFinite(windGusts) ? Math.round(windGusts) : 0;
  const sustained = typeof windSpeed === 'number' && Number.isFinite(windSpeed) ? Math.round(windSpeed) : 0;

  if (gust > 60) {
    const tier: WindGustAdvisory['tier'] = gust >= 100 ? 'extremo' : gust >= 80 ? 'fuerte' : 'aviso';
    const title =
      tier === 'extremo'
        ? `Ráfagas extremas: ${gust} km/h (> 60 km/h)`
        : tier === 'fuerte'
          ? `Ráfagas fuertes: ${gust} km/h (> 60 km/h)`
          : `Aviso de ráfagas: ${gust} km/h (> 60 km/h)`;
    const detail =
      tier === 'extremo'
        ? `Ráfagas de alto riesgo registradas en ${locationLabel} (viento sostenido ${sustained} km/h). Evitá circular y resguardate lejos de árboles, chapas y tendido eléctrico.`
        : tier === 'fuerte'
          ? `Ráfagas intensas en ${locationLabel} (viento sostenido ${sustained} km/h). Asegurá objetos sueltos y extremá precaución en rutas, motos y bicicletas.`
          : `Se superó el umbral de 60 km/h en ${locationLabel} (viento sostenido ${sustained} km/h). Precaución al circular en moto, bicicleta o ruta y asegurá objetos sueltos.`;
    return {
      active: true,
      thresholdKmh: WIND_GUST_ALERT_THRESHOLD_KMH,
      gustKmh: gust,
      sustainedKmh: sustained,
      tier,
      title,
      detail
    };
  }

  return {
    active: false,
    thresholdKmh: WIND_GUST_ALERT_THRESHOLD_KMH,
    gustKmh: gust,
    sustainedKmh: sustained,
    tier: 'normal',
    title: '',
    detail: ''
  };
}

export interface LiveWeatherReport {
  temperature: number | null;
  apparentTemperature: number | null;
  humidity: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  windDirection: number;
  windDirectionText: string;
  precipitation: number;
  precipitationProbability?: number | null;
  pressureHpa: number | null;
  weatherCode: number;
  conditionText: string;
  isDay: boolean;
  alertLevel: WeatherAlertLevel;
  alertTitle: string;
  alertDetail: string;
  recommendations: string[];
  lastUpdated: string;
  observationTimeIso?: string;
  stationObservedAt?: string;
  stationAgeMinutes?: number;
  smnCheckedAt?: string;
  smnIssuedAt?: string;
  stationId?: string;
  locationLabel?: string;
  provinceLabel?: string;
  isTravelingLocation?: boolean;
  targetLat?: number;
  targetLon?: number;
  sourcesUsed?: string[];
  smnOfficialStatus?: SmnOfficialStatus;
  windGustAdvisory?: WindGustAdvisory;
  isLive: boolean;
  source: string;
  smnUrl: string;
  defensaCivilPhone: string;
  bomberosPhone: string;
}

export interface WeatherLocationQuery {
  lat?: number;
  lon?: number;
  label?: string;
  locality?: string;
  province?: string;
  forceRefresh?: boolean;
}

interface MetarRow {
  icaoId?: string;
  name?: string;
  lat?: number;
  lon?: number;
  obsTime?: number;
  reportTime?: string;
  temp?: number | null;
  dewp?: number | null;
  wdir?: number | string | null;
  wspd?: number | null;
  wgst?: number | null;
  altim?: number | null;
  wxString?: string | null;
  rawOb?: string;
  clouds?: Array<{ cover?: string; base?: number | null; type?: string | null }>;
}

interface TafForecastSlice {
  timeFrom?: number;
  timeTo?: number;
  fcstChange?: string | null;
  probability?: number | null;
  wdir?: number | string | null;
  wspd?: number | null;
  wgst?: number | null;
  wxString?: string | null;
  clouds?: Array<{ cover?: string; base?: number | null; type?: string | null }>;
}

interface TafRow {
  icaoId?: string;
  lat?: number;
  lon?: number;
  rawTAF?: string;
  fcsts?: TafForecastSlice[];
}

interface SigmetRow {
  firId?: string;
  hazard?: string;
  qualifier?: string;
  validTimeFrom?: number;
  validTimeTo?: number;
  rawSigmet?: string;
  coords?: Array<{ lat: number; lon: number }>;
}

interface ResolvedGeoHints {
  locationLabel: string;
  regionLabel: string;
  provinceLabel: string;
  districtHints: string[];
  provinceHints: string[];
}

// Urban-coastal Punta Alta center (hits coastal grid cell instead of inland Bahía Blanca highway cell)
export const PUNTA_ALTA_WEATHER_LAT = -38.885;
export const PUNTA_ALTA_WEATHER_LON = -62.0736;
const PUNTA_ALTA_ZONE_RADIUS_KM = 28;

const SMN_URL = 'https://www.smn.gob.ar/alertas';
const SMN_CAP_AR_FEED = 'https://ssl.smn.gob.ar/CAP/AR.php';
const SMN_ACP_CAP_RSS = 'https://ssl.smn.gob.ar/feeds/CAP/avisocortoplazo/rss_acpCAP.xml';
const SMN_ACP_GEORSS = 'https://ssl.smn.gob.ar/feeds/avisocorto_GeoRSS.xml';

const ALERT_RANK: Record<WeatherAlertLevel, number> = {
  verde: 0,
  amarilla: 1,
  naranja: 2,
  roja: 3
};

interface ParsedCapCircle {
  lat: number;
  lon: number;
  radiusKm: number;
}

interface ParsedCapArea {
  areaDesc: string;
  polygons: Array<{
    coords: Array<{ lat: number; lon: number }>;
    minLat: number;
    maxLat: number;
    minLon: number;
    maxLon: number;
  }>;
  circles?: ParsedCapCircle[];
}

export interface ParsedSmnCapAlert {
  url: string;
  identifier?: string;
  msgType?: string;
  language?: string;
  references?: string[];
  sentMs?: number | null;
  level: WeatherAlertLevel;
  headline: string;
  description: string;
  onsetAt?: string;
  expiresAt?: string;
  onsetMs: number | null;
  expiresMs: number | null;
  areas: ParsedCapArea[];
}

interface SmnFeedSnapshot {
  fetchedAt: number;
  expiresAt: number;
  feedReachable: boolean;
  acpGeoItems: Array<{
    title: string;
    desc: string;
    issuedMs: number | null;
    coords: Array<{ lat: number; lon: number }>;
  }>;
  parsedCaps: ParsedSmnCapAlert[];
  rssTextFallbacks: Array<{
    title: string;
    desc: string;
    level: WeatherAlertLevel;
  }>;
}

const reportCache = new Map<string, { expiresAt: number; data: LiveWeatherReport }>();
const reverseGeoCache = new Map<string, { expiresAt: number; data: ResolvedGeoHints }>();
const capXmlDocCache = new Map<string, { expiresAt: number; xml: string }>();
let smnFeedSnapshotCache: SmnFeedSnapshot | null = null;
let smnFeedInFlight: Promise<SmnFeedSnapshot> | null = null;

function median(values: number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) return valid[mid];
  return (valid[mid - 1] + valid[mid]) / 2;
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function haversineDistanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeRelativeHumidity(tempC: number, dewpC: number): number {
  const es = Math.exp((17.625 * tempC) / (243.04 + tempC));
  const e = Math.exp((17.625 * dewpC) / (243.04 + dewpC));
  return Math.round(clamp((e / es) * 100, 5, 100));
}

export function computeSmnApparentTemp(tempC: number, humidityPct: number, windKmh: number): number {
  const rh = clamp(humidityPct, 5, 100);
  // 1. SMN Wind Chill (frío) when T <= 10°C and wind > 4.8 km/h
  if (tempC <= 10 && windKmh > 4.8) {
    const vPow = Math.pow(windKmh, 0.16);
    const wc = 13.12 + 0.6215 * tempC - 11.37 * vPow + 0.3965 * tempC * vPow;
    return Math.round(Math.min(tempC, wc));
  }

  // 2. SMN Heat Index (bochorno) when T >= 26°C and humidity >= 40%
  if (tempC >= 26 && rh >= 40) {
    const tf = (tempC * 9) / 5 + 32;
    const hiF =
      -42.379 +
      2.04901523 * tf +
      10.14333127 * rh -
      0.22475541 * tf * rh -
      0.00683783 * tf * tf -
      0.05481717 * rh * rh +
      0.00122874 * tf * tf * rh +
      0.00085282 * tf * rh * rh -
      0.00000199 * tf * tf * rh * rh;
    const hiC = ((hiF - 32) * 5) / 9;
    return Math.round(Math.max(tempC, hiC));
  }

  // 3. Moderate conditions: slight breeze cooling if windy (> 22 km/h)
  if (windKmh >= 22) {
    return Math.round(tempC - Math.min(2, (windKmh - 18) * 0.08));
  }
  return Math.round(tempC);
}

function isArgentinaDaytime(): boolean {
  try {
    const hourStr = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hour: 'numeric',
      hour12: false
    }).format(new Date());
    const h = Number(hourStr);
    return h >= 6 && h < 20;
  } catch {
    return true;
  }
}

function formatArtTime(isoOrDate?: string | Date): string {
  try {
    const dt = isoOrDate ? new Date(isoOrDate) : new Date();
    if (Number.isNaN(dt.getTime())) return '';
    return new Intl.DateTimeFormat('es-AR', {
      timeZone: 'America/Argentina/Buenos_Aires',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(dt);
  } catch {
    return '';
  }
}

export function getWindCardinal(deg: number): string {
  const directions = [
    'N',
    'NNE',
    'NE',
    'ENE',
    'E',
    'ESE',
    'SE (Sudestada)',
    'SSE',
    'S',
    'SSO',
    'SO',
    'OSO',
    'O',
    'ONO',
    'NO',
    'NNO'
  ];
  const normalized = ((deg % 360) + 360) % 360;
  const idx = Math.round(normalized / 22.5) % 16;
  return directions[idx] || 'N';
}

export function translateWmoCode(code: number): string {
  switch (code) {
    case 0:
      return 'Cielo despejado';
    case 1:
      return 'Mayormente despejado';
    case 2:
      return 'Parcialmente nublado';
    case 3:
      return 'Nublado';
    case 45:
    case 48:
      return 'Niebla / neblina';
    case 51:
    case 53:
    case 55:
      return 'Lloviznas intermitentes';
    case 61:
      return 'Lluvia débil';
    case 63:
      return 'Lluvia moderada';
    case 65:
      return 'Lluvia fuerte constante';
    case 71:
    case 73:
    case 75:
      return 'Precipitación invernal';
    case 80:
      return 'Chaparrones aislados';
    case 81:
      return 'Chaparrones moderados';
    case 82:
      return 'Chaparrones intensos';
    case 95:
      return 'Tormenta eléctrica';
    case 96:
    case 99:
      return 'Tormenta severa con granizo';
    default:
      return 'Condiciones variables';
  }
}

export function translateMetarWx(
  wxString: string,
  clouds: Array<{ cover?: string; type?: string | null }>,
  fallbackCode: number
): { conditionText: string; effectiveWmoCode: number; hazards: string[] } {
  const wx = wxString.toUpperCase();
  const hasCb = clouds.some((c) => {
    const cover = String(c.cover || '').toUpperCase();
    const type = String(c.type || '').toUpperCase();
    return type === 'CB' || cover.includes('CB');
  });

  const hazards: string[] = [];
  if (/\bFC\b|\+FC/.test(wx)) hazards.push('tornado_funnel');
  if (/\bGR\b|\bGS\b/.test(wx)) hazards.push('hail');
  if (/\bSQ\b/.test(wx)) hazards.push('squall');
  if (/\+TS|\bTSRA|\bTSGR|\bTS\b/.test(wx)) hazards.push('thunderstorm');
  if (/\bVCTS\b/.test(wx)) hazards.push('nearby_thunderstorm');
  if (hasCb) hazards.push('cumulonimbus');
  if (/\+RA|\+SHRA|\+TSRA/.test(wx)) hazards.push('heavy_rain');

  if (hazards.includes('tornado_funnel')) {
    return { conditionText: 'Fenómeno severo convectivo (alerta máxima)', effectiveWmoCode: 99, hazards };
  }
  if (hazards.includes('hail')) {
    return { conditionText: 'Tormenta severa con granizo', effectiveWmoCode: 99, hazards };
  }
  if (hazards.includes('squall')) {
    return { conditionText: 'Turbonada con ráfagas violentas', effectiveWmoCode: 96, hazards };
  }
  if (hazards.includes('thunderstorm')) {
    const label = /\bSH\b|\bVCSH\b/.test(wx)
      ? 'Tormenta eléctrica y chaparrones'
      : /\bRA\b/.test(wx)
        ? 'Tormenta eléctrica con lluvia'
        : 'Tormenta eléctrica en zona';
    return { conditionText: label, effectiveWmoCode: 95, hazards };
  }
  if (hazards.includes('nearby_thunderstorm')) {
    return { conditionText: 'Tormenta en cercanías (CB)', effectiveWmoCode: 95, hazards };
  }
  if (hazards.includes('heavy_rain')) {
    return { conditionText: 'Lluvia fuerte constante', effectiveWmoCode: 65, hazards };
  }
  if (/\bSHRA\b|\bVCSH\b/.test(wx)) {
    return { conditionText: 'Chaparrones en la zona', effectiveWmoCode: 81, hazards };
  }
  if (/\bRA\b/.test(wx)) {
    return { conditionText: 'Lluvia', effectiveWmoCode: 63, hazards };
  }
  if (/\bDZ\b/.test(wx)) {
    return { conditionText: 'Llovizna', effectiveWmoCode: 53, hazards };
  }
  if (/\bFG\b|\bBR\b/.test(wx)) {
    return { conditionText: 'Niebla / visibilidad reducida', effectiveWmoCode: 45, hazards };
  }

  if (clouds.length > 0) {
    const covers = clouds.map((c) => String(c.cover || '').toUpperCase());
    if (hasCb) {
      return { conditionText: 'Nubosidad de tormenta (Cumulonimbus)', effectiveWmoCode: Math.max(fallbackCode, 3), hazards };
    }
    if (covers.includes('OVC')) {
      return { conditionText: 'Cielo cubierto', effectiveWmoCode: 3, hazards };
    }
    if (covers.includes('BKN')) {
      return { conditionText: 'Nublado', effectiveWmoCode: 3, hazards };
    }
    if (covers.includes('SCT') || covers.includes('FEW')) {
      return { conditionText: 'Parcialmente nublado', effectiveWmoCode: 2, hazards };
    }
    if (covers.includes('CAVOK') || covers.includes('NSC') || covers.includes('CLR') || covers.includes('SKC')) {
      return { conditionText: 'Cielo despejado', effectiveWmoCode: 0, hazards };
    }
  }

  return {
    conditionText: translateWmoCode(fallbackCode),
    effectiveWmoCode: fallbackCode,
    hazards
  };
}

/**
 * Exact ray-casting point-in-polygon test + tight edge proximity (<= maxMarginKm).
 * Prevents oversized bounding boxes from falsely triggering distant regional polygons.
 */
export function isPointNearOrInsidePolygon(
  lat: number,
  lon: number,
  coords?: Array<{ lat: number; lon: number }>,
  maxMarginKm = 12
): boolean {
  if (!Array.isArray(coords) || coords.length < 3) return false;
  const pts = coords.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon));
  if (pts.length < 3) return false;

  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i].lon;
    const yi = pts[i].lat;
    const xj = pts[j].lon;
    const yj = pts[j].lat;
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  if (inside) return true;

  if (maxMarginKm <= 0) return false;

  const kmPerDegLat = 111.0;
  const kmPerDegLon = 111.0 * Math.cos((lat * Math.PI) / 180);

  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const ax = (pts[j].lon - lon) * kmPerDegLon;
    const ay = (pts[j].lat - lat) * kmPerDegLat;
    const bx = (pts[i].lon - lon) * kmPerDegLon;
    const by = (pts[i].lat - lat) * kmPerDegLat;
    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    const t = lenSq > 0 ? clamp(-(ax * dx + ay * dy) / lenSq, 0, 1) : 0;
    const cx = ax + t * dx;
    const cy = ay + t * dy;
    const distKm = Math.sqrt(cx * cx + cy * cy);
    if (distKm <= maxMarginKm) return true;
  }
  return false;
}

function parseCoordinatePairs(rawPoly: string): Array<{ lat: number; lon: number }> {
  const nums = rawPoly
    .trim()
    .split(/[\s,]+/)
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n));
  const coords: Array<{ lat: number; lon: number }> = [];
  for (let i = 0; i + 1 < nums.length; i += 2) {
    const lat = nums[i];
    const lon = nums[i + 1];
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
      coords.push({ lat, lon });
    }
  }
  return coords;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const cp = parseInt(hex, 16);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const cp = parseInt(dec, 10);
      return Number.isFinite(cp) ? String.fromCodePoint(cp) : '';
    })
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTagText(xml: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractAllTags(xml: string, tagName: string): string[] {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    out.push(m[1]);
  }
  return out;
}

function extractCapTagText(xml: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<(?:cap:)?${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:cap:)?${escaped}>`, 'i');
  const m = xml.match(re);
  return m ? decodeXmlEntities(m[1]) : '';
}

function extractCapAllTags(xml: string, tagName: string): string[] {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<(?:cap:)?${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/(?:cap:)?${escaped}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) {
    out.push(m[1]);
  }
  return out;
}

function inferSmnLevelFromText(headline: string, severity?: string): WeatherAlertLevel | null {
  const h = headline.toUpperCase();
  if (/\bROJ[OA]\b|\bRED\b/.test(h)) return 'roja';
  if (/\bNARANJA\b|\bORANGE\b/.test(h)) return 'naranja';
  if (/\bAMARILL[OA]\b|\bYELLOW\b/.test(h)) return 'amarilla';
  if (/\bVERDE\b|\bGREEN\b/.test(h)) return 'verde';

  const s = (severity || '').toLowerCase().trim();
  if (s === 'extreme') return 'roja';
  if (s === 'severe') return 'naranja';
  if (s === 'moderate') return 'amarilla';
  if (s === 'minor') return 'verde';
  return null;
}

function matchesCoronelRosalesText(text: string): boolean {
  return /\b(cnel\.?|coronel)(\s+de\s+marina\s+leonardo)?\s+rosales\b|\bpunta\s+alta\b|\bpehuen\s*co\b/i.test(
    text
  );
}

const ARGENTINA_PROVINCES_NORMALIZED = [
  'buenos aires',
  'ciudad autonoma de buenos aires',
  'caba',
  'capital federal',
  'catamarca',
  'chaco',
  'chubut',
  'cordoba',
  'corrientes',
  'entre rios',
  'formosa',
  'jujuy',
  'la pampa',
  'la rioja',
  'mendoza',
  'misiones',
  'neuquen',
  'rio negro',
  'salta',
  'san juan',
  'san luis',
  'santa cruz',
  'santa fe',
  'santiago del estero',
  'tierra del fuego',
  'tucuman'
];

const AMBIGUOUS_DISTRICT_HINTS = new Set([
  'capital',
  'la capital',
  'centro',
  'norte',
  'sur',
  'este',
  'oeste',
  'san martin',
  'general san martin',
  'belgrano',
  'general belgrano',
  'general paz',
  'rivadavia',
  'sarmiento',
  'independencia',
  'san lorenzo',
  'santa rosa',
  'san carlos',
  'san jose',
  'san pedro',
  'san justo',
  'san javier',
  'san antonio',
  'santa maria',
  'san miguel',
  'san luis',
  'san fernando',
  'general roca',
  'la paz',
  'concepcion',
  'victoria',
  'colon',
  '25 de mayo',
  '9 de julio',
  'union',
  'mercedes',
  'ituzaingo',
  'bermejo',
  'mitre',
  'moreno',
  'avellaneda',
  'alberdi',
  'pellegrini',
  'rawson',
  'lavalle',
  'maipu',
  'junin',
  'chacabuco',
  'las heras',
  'lujan',
  'colonia',
  'costa'
]);

const HOMONYMOUS_LOCALITY_PHRASES_TO_MASK = [
  'san luis del palmar',
  'puerto santa cruz',
  'santa rosa de calamuchita',
  'santa rosa de conlara',
  'santa rosa de rio primero',
  'santa rosa de leales'
];

function maskHomonymousPlacePhrases(normalizedText: string): string {
  let out = normalizedText;
  for (const phrase of HOMONYMOUS_LOCALITY_PHRASES_TO_MASK) {
    if (out.includes(phrase)) {
      out = out.replace(new RegExp(`\\b${phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), ' ');
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function extractExplicitProvinceHeaders(rawText: string): string[] {
  const headers: string[] = [];
  const re = /(?:^|[.\n;<>])\s*([A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑa-záéíóúñ\s]{3,35})\s*:/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(rawText)) !== null) {
    const candidate = normalizeText(m[1]);
    if (ARGENTINA_PROVINCES_NORMALIZED.includes(candidate)) {
      headers.push(candidate);
    }
  }
  return headers;
}

function stripAdminPrefixes(raw: string): string {
  return String(raw || '')
    .replace(
      /^(?:L[ií]mite\s+de\s+)?(?:Ejido\s+de\s+)?(?:Municipio|Municipalidad|Ciudad|Comuna|Departamento|Partido|Provincia)(?:\s+de|\s+del)?\s+/i,
      ''
    )
    .replace(/^(?:L[ií]mite\s+de\s+)?Ejido(?:\s+de|\s+del)?\s+/i, '')
    .trim();
}

function areaTextConflictsWithProvince(text: string, provinceHints: string[]): boolean {
  if (!text || provinceHints.length === 0) return false;
  const rawNormalized = normalizeText(text);
  if (!rawNormalized) return false;

  const targetProvs = provinceHints.map(normalizeText).filter((p) => p.length >= 4);
  if (targetProvs.length === 0) return false;

  // If SMN explicitly labeled province headers (e.g. "CORRIENTES: ... - San Luis del Palmar"),
  // trust those exact headers first so departments named after other provinces never bleed across.
  const explicitHeaders = extractExplicitProvinceHeaders(text);
  if (explicitHeaders.length > 0) {
    const matchesTargetHeader = explicitHeaders.some((hdr) =>
      targetProvs.some((tp) => tp === hdr || tp.includes(hdr) || hdr.includes(tp))
    );
    return !matchesTargetHeader;
  }

  const hay = maskHomonymousPlacePhrases(rawNormalized);

  // If the target province is explicitly mentioned, no conflict
  for (const tp of targetProvs) {
    if (new RegExp(`\\b${tp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hay)) {
      return false;
    }
  }

  // Otherwise check if another distinct Argentine province is named explicitly
  for (const prov of ARGENTINA_PROVINCES_NORMALIZED) {
    if (targetProvs.some((tp) => tp === prov || tp.includes(prov) || prov.includes(tp))) continue;
    if (new RegExp(`\\b${prov.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hay)) {
      return true;
    }
  }
  return false;
}

function matchesAnyDistrictHint(
  text: string,
  districtHints: string[],
  provinceHints: string[] = []
): boolean {
  if (!text) return false;
  if (areaTextConflictsWithProvince(text, provinceHints)) return false;

  const hay = maskHomonymousPlacePhrases(normalizeText(text));
  if (!hay) return false;

  for (const rawHint of districtHints) {
    const hint = normalizeText(rawHint);
    if (hint.length < 4) continue;
    if (!new RegExp(`\\b${hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hay)) {
      continue;
    }
    if (AMBIGUOUS_DISTRICT_HINTS.has(hint) && provinceHints.length > 0) {
      if (!matchesAnyProvinceHint(text, provinceHints)) {
        continue;
      }
    }
    return true;
  }
  return false;
}

function matchesAnyProvinceHint(text: string, provinceHints: string[]): boolean {
  if (!text) return false;
  const hay = maskHomonymousPlacePhrases(normalizeText(text));
  for (const rawHint of provinceHints) {
    const hint = normalizeText(rawHint);
    if (hint.length < 4) continue;
    if (new RegExp(`\\b${hint.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(hay)) return true;
  }
  return false;
}

async function resolveTargetGeoHints(
  targetLat: number,
  targetLon: number,
  isPuntaAltaZone: boolean,
  query: WeatherLocationQuery
): Promise<ResolvedGeoHints> {
  if (isPuntaAltaZone) {
    return {
      locationLabel: 'Punta Alta',
      regionLabel: 'Punta Alta, Puerto Belgrano y Pehuen Co',
      provinceLabel: 'Buenos Aires',
      districtHints: ['coronel rosales', 'cnel rosales', 'punta alta', 'pehuen co'],
      provinceHints: ['buenos aires']
    };
  }

  const cacheKey = `${targetLat.toFixed(2)},${targetLon.toFixed(2)}`;
  const hasCallerName = Boolean(
    String(query.locality || '').trim() || String(query.label || '').trim()
  );
  const cached = reverseGeoCache.get(cacheKey);
  if (
    cached &&
    Date.now() < cached.expiresAt &&
    !(cached.data.locationLabel === 'Ubicación en viaje' && hasCallerName)
  ) {
    return cached.data;
  }

  const districtHints: string[] = [];
  const provinceHints: string[] = [];
  const pushHint = (arr: string[], val?: string) => {
    const clean = String(val || '').trim();
    if (clean.length >= 3 && !arr.includes(clean)) arr.push(clean);
    const stripped = stripAdminPrefixes(clean);
    if (stripped.length >= 3 && !arr.includes(stripped)) arr.push(stripped);
  };

  pushHint(districtHints, query.locality);
  pushHint(provinceHints, query.province);

  let city = stripAdminPrefixes(String(query.locality || '').trim());
  let state = stripAdminPrefixes(String(query.province || '').trim());

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${targetLat}&lon=${targetLon}&zoom=10&addressdetails=1&accept-language=es`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'VortexID-PuntaAlta/2.2 (omlupa@gmail.com)' },
      signal: AbortSignal.timeout(2600)
    });
    if (res.ok) {
      const data = (await res.json()) as {
        address?: {
          city?: string;
          town?: string;
          village?: string;
          municipality?: string;
          city_district?: string;
          county?: string;
          state_district?: string;
          state?: string;
        };
      };
      const addr = data?.address || {};
      const resolvedCityRaw = (
        addr.city ||
        addr.town ||
        addr.village ||
        addr.municipality ||
        addr.city_district ||
        ''
      ).trim();
      const resolvedCity = stripAdminPrefixes(resolvedCityRaw);
      const resolvedCounty = stripAdminPrefixes((addr.county || addr.state_district || '').trim());
      const resolvedState = stripAdminPrefixes((addr.state || '').trim());

      if (!city && resolvedCity) city = resolvedCity;
      if (!state && resolvedState) state = resolvedState;

      pushHint(districtHints, resolvedCityRaw);
      pushHint(districtHints, resolvedCity);
      pushHint(districtHints, addr.city_district);
      pushHint(districtHints, resolvedCounty);
      pushHint(provinceHints, resolvedState);
    }
  } catch {
    // optional enrichment
  }

  const cleanLabelFromArg = String(query.label || '').replace(/[^\p{L}\p{N}\s,.-]/gu, '').trim();
  const formattedLocation =
    city && state && !normalizeText(city).includes(normalizeText(state))
      ? `${city}, ${state}`
      : cleanLabelFromArg || city || state || 'Ubicación en viaje';

  const result: ResolvedGeoHints = {
    locationLabel: formattedLocation,
    regionLabel: formattedLocation,
    provinceLabel: state || '',
    districtHints,
    provinceHints
  };

  if (reverseGeoCache.size > 80) {
    reverseGeoCache.clear();
  }
  if (formattedLocation !== 'Ubicación en viaje') {
    reverseGeoCache.set(cacheKey, { expiresAt: Date.now() + 60 * 60 * 1000, data: result });
  }
  return result;
}

function getArgentinaDateKey(ms: number): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

function parseCapCircle(rawCircle: string): ParsedCapCircle | null {
  const parts = rawCircle.trim().split(/\s+/);
  if (parts.length < 2) return null;
  const latLon = parts[0].split(',').map((n) => Number(n));
  const radiusKm = Number(parts[1]);
  if (
    latLon.length === 2 &&
    Number.isFinite(latLon[0]) &&
    Number.isFinite(latLon[1]) &&
    Number.isFinite(radiusKm) &&
    Math.abs(latLon[0]) <= 90 &&
    Math.abs(latLon[1]) <= 180 &&
    radiusKm >= 0
  ) {
    return { lat: latLon[0], lon: latLon[1], radiusKm };
  }
  return null;
}

function extractCapParameterHint(infoXml: string): string {
  const rawParams = extractCapAllTags(infoXml, 'parameter');
  const hints: string[] = [];
  for (const pXml of rawParams) {
    const name = extractCapTagText(pXml, 'valueName').toLowerCase();
    const val = extractCapTagText(pXml, 'value');
    if (val && /nivel|level|color|alerta|severity|alert/i.test(name)) {
      hints.push(val);
    }
  }
  return hints.join(' ');
}

function parseCapAreasFromBlock(blockXml: string): ParsedCapArea[] {
  const rawAreas = extractCapAllTags(blockXml, 'area');
  const areaBlocks = rawAreas.length > 0 ? rawAreas : [blockXml];
  const areas: ParsedCapArea[] = [];

  for (const areaXml of areaBlocks) {
    const areaDesc = extractCapTagText(areaXml, 'areaDesc');
    const rawPolys = extractCapAllTags(areaXml, 'polygon');
    const rawCircles = extractCapAllTags(areaXml, 'circle');
    const polygons: ParsedCapArea['polygons'] = [];
    const circles: ParsedCapCircle[] = [];

    for (const polyRaw of rawPolys) {
      const coords = parseCoordinatePairs(polyRaw);
      if (coords.length < 3) continue;
      let minLat = 90;
      let maxLat = -90;
      let minLon = 180;
      let maxLon = -180;
      for (const pt of coords) {
        if (pt.lat < minLat) minLat = pt.lat;
        if (pt.lat > maxLat) maxLat = pt.lat;
        if (pt.lon < minLon) minLon = pt.lon;
        if (pt.lon > maxLon) maxLon = pt.lon;
      }
      polygons.push({ coords, minLat, maxLat, minLon, maxLon });
    }

    for (const circleRaw of rawCircles) {
      const c = parseCapCircle(circleRaw);
      if (c) circles.push(c);
    }

    if (areaDesc || polygons.length > 0 || circles.length > 0) {
      areas.push({ areaDesc, polygons, circles: circles.length > 0 ? circles : undefined });
    }
  }

  return areas;
}

/**
 * Parses ALL active <info> blocks from an official SMN CAP 1.2 XML file.
 * SMN files may include multiple <info> blocks (different languages or escalating severity zones/windows).
 */
export function parseSmnCapXmlAlerts(capXml: string, url = ''): ParsedSmnCapAlert[] {
  if (!capXml || !/<(?:cap:)?alert\b/i.test(capXml)) return [];

  const status = extractCapTagText(capXml, 'status').toLowerCase();
  const msgType = extractCapTagText(capXml, 'msgType').toLowerCase();
  if (status === 'test' || status === 'exercise' || msgType === 'cancel') {
    return [];
  }

  const identifier = extractCapTagText(capXml, 'identifier') || undefined;
  const sentStr = extractCapTagText(capXml, 'sent');
  const sentMsParsed = sentStr ? Date.parse(sentStr) : NaN;
  const sentMs = Number.isFinite(sentMsParsed) ? sentMsParsed : null;
  const refsRaw = extractCapTagText(capXml, 'references');
  const references = refsRaw
    ? refsRaw
        .trim()
        .split(/\s+/)
        .map((t) => {
          const clean = t.trim();
          if (!clean) return '';
          return clean.includes(',') ? (clean.split(',')[1] || '').trim() : clean;
        })
        .filter((t) => t.length >= 6 && t !== identifier)
    : [];

  // SMN avisocortoplazo CAP XMLs stamp "-03:00" onto UTC clock times (e.g. 2026_12_22_1421_cap_es.xml
  // with <cap:sent>2026-12-22T14:21:00-03:00</cap:sent>), making them expire 3 hours too late.
  let acpUtcSentMs: number | null = null;
  if (/avisocortoplazo/i.test(url)) {
    const fnMatch = url.match(/(\d{4})_(\d{2})_(\d{2})_(\d{2})(\d{2})_cap_es\.xml/i);
    if (fnMatch) {
      const parsedUtc = Date.parse(`${fnMatch[1]}-${fnMatch[2]}-${fnMatch[3]}T${fnMatch[4]}:${fnMatch[5]}:00Z`);
      if (Number.isFinite(parsedUtc)) {
        acpUtcSentMs = parsedUtc;
      }
    }
  }
  const hasAcpThreeHourTzBug =
    acpUtcSentMs !== null &&
    sentMs !== null &&
    Math.abs(sentMs - acpUtcSentMs - 3 * 60 * 60 * 1000) <= 5 * 60 * 1000;

  // SMN SAT CAP XMLs (CAP_YYYYMMDDHHMMSS_*.xml) also stamp "-03:00" onto UTC <cap:sent> times
  // (e.g. CAP_20261223091658_...xml with <cap:sent>2026-12-23T09:15:56-03:00</cap:sent>, which was
  // actually emitted at 06:15 ART). Adjust ONLY effectiveSentMs; keep SAT onset/expires ART windows untouched.
  let satUtcSentMs: number | null = null;
  const satFnMatch = url.match(/CAP_(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})_/i);
  if (satFnMatch) {
    const parsedUtc = Date.parse(
      `${satFnMatch[1]}-${satFnMatch[2]}-${satFnMatch[3]}T${satFnMatch[4]}:${satFnMatch[5]}:${satFnMatch[6]}Z`
    );
    if (Number.isFinite(parsedUtc)) {
      satUtcSentMs = parsedUtc;
    }
  }
  const hasSatSentThreeHourTzBug =
    satUtcSentMs !== null &&
    sentMs !== null &&
    Math.abs(sentMs - satUtcSentMs - 3 * 60 * 60 * 1000) <= 10 * 60 * 1000;

  const effectiveSentMs = hasAcpThreeHourTzBug
    ? acpUtcSentMs
    : hasSatSentThreeHourTzBug && sentMs !== null
      ? sentMs - 3 * 60 * 60 * 1000
      : sentMs;

  const rawInfos = extractCapAllTags(capXml, 'info');
  const infoBlocks = rawInfos.length > 0 ? rawInfos : [capXml];
  const parsedList: ParsedSmnCapAlert[] = [];

  for (const infoXml of infoBlocks) {
    const language = extractCapTagText(infoXml, 'language').toLowerCase() || undefined;
    const event = extractCapTagText(infoXml, 'event');
    const headline = extractCapTagText(infoXml, 'headline') || event || 'Alerta SMN';
    const description = extractCapTagText(infoXml, 'description');
    const severity = extractCapTagText(infoXml, 'severity');
    const paramHint = extractCapParameterHint(infoXml);
    const onsetStr = extractCapTagText(infoXml, 'onset');
    const expiresStr = extractCapTagText(infoXml, 'expires');
    const onsetMsParsed = onsetStr ? Date.parse(onsetStr) : NaN;
    const expiresMsParsed = expiresStr ? Date.parse(expiresStr) : NaN;

    let finalOnsetMs = Number.isFinite(onsetMsParsed) ? onsetMsParsed : null;
    let finalExpiresMs = Number.isFinite(expiresMsParsed) ? expiresMsParsed : null;
    let finalOnsetAt = onsetStr || undefined;
    let finalExpiresAt = expiresStr || undefined;

    if (hasAcpThreeHourTzBug && acpUtcSentMs !== null) {
      if (finalOnsetMs !== null) {
        finalOnsetMs -= 3 * 60 * 60 * 1000;
        finalOnsetAt = new Date(finalOnsetMs).toISOString();
      } else {
        finalOnsetMs = acpUtcSentMs;
        finalOnsetAt = new Date(acpUtcSentMs).toISOString();
      }
      if (finalExpiresMs !== null) {
        finalExpiresMs -= 3 * 60 * 60 * 1000;
        finalExpiresAt = new Date(finalExpiresMs).toISOString();
      } else {
        finalExpiresMs = acpUtcSentMs + 2 * 60 * 60 * 1000;
        finalExpiresAt = new Date(finalExpiresMs).toISOString();
      }
    }

    const explicitDescLevel = (() => {
      const m = `${event} ${description}`.match(/\bALERTA\s+(ROJ[OA]|NARANJA|AMARILL[OA]|VERDE)\b/i);
      return m ? m[1] : '';
    })();

    const level =
      inferSmnLevelFromText(`${headline} ${paramHint} ${explicitDescLevel}`, severity) || 'amarilla';
    if (level === 'verde') {
      continue;
    }

    const areas = parseCapAreasFromBlock(infoXml);
    if (areas.length === 0) continue;

    parsedList.push({
      url,
      identifier,
      msgType,
      language,
      references: references.length > 0 ? references : undefined,
      sentMs: effectiveSentMs,
      level,
      headline,
      description,
      onsetAt: finalOnsetAt,
      expiresAt: finalExpiresAt,
      onsetMs: finalOnsetMs,
      expiresMs: finalExpiresMs,
      areas
    });
  }

  // Prefer Spanish (<language>es*) when bilingual English/Spanish <info> duplicates the same window & areas
  if (parsedList.length > 1) {
    const deduped = new Map<string, ParsedSmnCapAlert>();
    for (const item of parsedList) {
      const firstPolyPt = item.areas[0]?.polygons[0]?.coords[0];
      const polySig = firstPolyPt ? `${firstPolyPt.lat.toFixed(2)},${firstPolyPt.lon.toFixed(2)}` : '';
      const key = `${item.level}::${item.onsetMs ?? ''}::${item.expiresMs ?? ''}::${item.areas.length}::${polySig}`;
      const existing = deduped.get(key);
      if (!existing) {
        deduped.set(key, item);
      } else if (!existing.language?.startsWith('es') && item.language?.startsWith('es')) {
        deduped.set(key, item);
      }
    }
    return Array.from(deduped.values());
  }

  return parsedList;
}

export function parseSmnCapXmlAlert(capXml: string, url = ''): ParsedSmnCapAlert | null {
  const all = parseSmnCapXmlAlerts(capXml, url);
  if (all.length === 0) return null;
  if (all.length === 1) return all[0];
  return [...all].sort((a, b) => ALERT_RANK[b.level] - ALERT_RANK[a.level])[0];
}

export function collectSupersededCapIdentifiers(
  docs: Array<{ url: string; xml: string }>,
  nowMs = Date.now()
): Set<string> {
  const docMetaById = new Map<
    string,
    { sentMs: number | null; earliestOnsetMs: number | null; latestExpiresMs: number | null }
  >();

  for (const doc of docs) {
    if (!doc.xml || !/<(?:cap:)?alert\b/i.test(doc.xml)) continue;
    const ownId = extractCapTagText(doc.xml, 'identifier');
    if (!ownId) continue;

    const sentStr = extractCapTagText(doc.xml, 'sent');
    const sentMsParsed = sentStr ? Date.parse(sentStr) : NaN;
    const rawInfos = extractCapAllTags(doc.xml, 'info');
    const blocks = rawInfos.length > 0 ? rawInfos : [doc.xml];

    let earliestOnsetMs: number | null = null;
    let latestExpiresMs: number | null = null;
    for (const b of blocks) {
      const o = Date.parse(extractCapTagText(b, 'onset'));
      if (Number.isFinite(o) && (earliestOnsetMs === null || o < earliestOnsetMs)) earliestOnsetMs = o;
      const e = Date.parse(extractCapTagText(b, 'expires'));
      if (Number.isFinite(e) && (latestExpiresMs === null || e > latestExpiresMs)) latestExpiresMs = e;
    }

    docMetaById.set(ownId, {
      sentMs: Number.isFinite(sentMsParsed) ? sentMsParsed : null,
      earliestOnsetMs,
      latestExpiresMs
    });
  }

  const superseded = new Set<string>();
  for (const doc of docs) {
    if (!doc.xml || !/<(?:cap:)?alert\b/i.test(doc.xml)) continue;
    const status = extractCapTagText(doc.xml, 'status').toLowerCase();
    if (status === 'test' || status === 'exercise') continue;

    const ownId = extractCapTagText(doc.xml, 'identifier');
    const msgType = extractCapTagText(doc.xml, 'msgType').toLowerCase();
    const refs = extractCapTagText(doc.xml, 'references');
    if (!refs) continue;

    const ownMeta = ownId ? docMetaById.get(ownId) : undefined;
    // Never let an already-expired CAP supersede anything
    if (ownMeta?.latestExpiresMs !== null && ownMeta?.latestExpiresMs !== undefined && nowMs > ownMeta.latestExpiresMs) {
      continue;
    }

    const isCancel = msgType === 'cancel';
    // An Update whose window starts in the future MUST NOT delete a currently active alert!
    const isActiveOrImmediate =
      ownMeta?.earliestOnsetMs === null ||
      ownMeta?.earliestOnsetMs === undefined ||
      ownMeta.earliestOnsetMs <= nowMs;

    if (!isCancel && !isActiveOrImmediate) {
      continue;
    }

    for (const token of refs.trim().split(/\s+/)) {
      const clean = token.trim();
      if (clean.length < 6) continue;
      // CAP <references> tokens can be either pure identifiers or "sender,identifier,sent"
      const candidateId = clean.includes(',') ? (clean.split(',')[1] || '').trim() : clean;
      if (candidateId.length < 6 || candidateId === ownId) continue;
      const targetMeta = docMetaById.get(candidateId);
      if (
        !isCancel &&
        ownMeta?.sentMs !== null &&
        ownMeta?.sentMs !== undefined &&
        targetMeta?.sentMs !== null &&
        targetMeta?.sentMs !== undefined &&
        ownMeta.sentMs < targetMeta.sentMs
      ) {
        continue;
      }
      superseded.add(candidateId);
    }
  }
  return superseded;
}

function doesParsedCapMatchPoint(
  parsed: ParsedSmnCapAlert,
  targetLat: number,
  targetLon: number,
  matchesDistrictFn: (txt: string) => boolean,
  edgeToleranceKm = 0.5
): boolean {
  // Strict municipal/partido polygon matching (~1.5-3km bbox pad)
  // Punta Alta keeps 0.5km tight edge so neighboring Bahía Blanca never bleeds onto Punta Alta;
  // River/border cities nationwide use 2.5km edge tolerance for coarse river-boundary polygons.
  const padDeg = Math.max(0.015, edgeToleranceKm / 100 + 0.005);

  for (const area of parsed.areas) {
    const areaHasGeometry = area.polygons.length > 0 || Boolean(area.circles && area.circles.length > 0);
    for (const poly of area.polygons) {
      if (
        targetLat >= poly.minLat - padDeg &&
        targetLat <= poly.maxLat + padDeg &&
        targetLon >= poly.minLon - padDeg &&
        targetLon <= poly.maxLon + padDeg
      ) {
        if (isPointNearOrInsidePolygon(targetLat, targetLon, poly.coords, edgeToleranceKm)) {
          return true;
        }
      }
    }
    if (area.circles) {
      for (const circle of area.circles) {
        if (haversineDistanceKm(targetLat, targetLon, circle.lat, circle.lon) <= circle.radiusKm + edgeToleranceKm) {
          return true;
        }
      }
    }
    // STRICT MAP GEOMETRY LOCK: Never let areaDesc text override a polygon/circle miss.
    // Text matching is ONLY used when the official CAP area provides no polygon or circle.
    if (!areaHasGeometry && area.areaDesc && matchesDistrictFn(area.areaDesc)) {
      return true;
    }
  }
  return false;
}

function normalizeSmnCapUrl(rawUrl: string): string {
  const clean = rawUrl.trim();
  if (!clean) return '';
  if (/^https?:\/\/forms\.smn\.gob\.ar\/feeds\/CAP\//i.test(clean)) {
    return clean.replace(/^https?:\/\/forms\.smn\.gob\.ar\/feeds\/CAP\//i, 'https://ssl.smn.gob.ar/feeds/CAP/');
  }
  if (/^http:\/\/ssl\.smn\.gob\.ar\//i.test(clean)) {
    return clean.replace(/^http:\/\//i, 'https://');
  }
  if (/^http:\/\/www\.smn\.gob\.ar\//i.test(clean)) {
    return clean.replace(/^http:\/\//i, 'https://');
  }
  return clean;
}

export function deduplicateSmnCapUrls(urls: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const rawUrl of urls) {
    const normalized = normalizeSmnCapUrl(rawUrl);
    if (!normalized || !/\.xml(?:$|\?)/i.test(normalized)) continue;
    if (!/^https?:\/\//i.test(normalized)) continue;
    if (!seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

function isImmutableSmnXmlUrl(url: string): boolean {
  return /CAP_\d{14}_|\d{4}_\d{2}_\d{2}_\d{4}_cap_es\.xml/i.test(url);
}

function getSmnXmlCacheTtlMs(url: string): number {
  // Immutable timestamped SAT & ACP XMLs never mutate once published (new alerts get new filenames).
  if (isImmutableSmnXmlUrl(url)) {
    return 12 * 60 * 60 * 1000;
  }
  // oladecalor/87xxx_cap_es.xml updates once daily (~21:00 ART); cache 20 min to stay far under SMN's 180 req/10m cap.
  if (/oladecalor/i.test(url)) {
    return 20 * 60 * 1000;
  }
  return 15 * 60 * 1000;
}

async function fetchXmlBatchWithConcurrency(
  urls: string[],
  concurrency: number,
  timeoutMs: number,
  bypassDocCache = false
): Promise<{ docs: Array<{ url: string; xml: string }>; failedUrls: string[]; rateLimited: boolean }> {
  const docs: Array<{ url: string; xml: string }> = [];
  const urlsToFetch: string[] = [];
  const now = Date.now();

  for (const url of urls) {
    const cached = capXmlDocCache.get(url);
    // Never needlessly re-download immutable timestamped XMLs even on manual Refresh
    if (cached && now < cached.expiresAt && (!bypassDocCache || isImmutableSmnXmlUrl(url))) {
      docs.push({ url, xml: cached.xml });
      continue;
    }
    urlsToFetch.push(url);
  }

  const failedUrls: string[] = [];
  const rateLimitedHosts = new Set<string>();
  let cursor = 0;

  const getHostKey = (rawUrl: string): string => {
    try {
      return new URL(rawUrl).host.toLowerCase();
    } catch {
      return 'smn';
    }
  };

  if (urlsToFetch.length > 0) {
    await Promise.all(
      Array.from({ length: Math.min(concurrency, urlsToFetch.length) }, async () => {
        while (cursor < urlsToFetch.length) {
          const url = urlsToFetch[cursor++];
          const host = getHostKey(url);
          if (rateLimitedHosts.has(host)) {
            const stale = capXmlDocCache.get(url);
            if (stale) docs.push({ url, xml: stale.xml });
            else failedUrls.push(url);
            continue;
          }
          try {
            const res = await fetch(url, {
              cache: 'no-store',
              headers: { 'User-Agent': 'VortexID-PuntaAlta/2.2', 'Cache-Control': 'no-cache' },
              signal: AbortSignal.timeout(timeoutMs)
            });
            if (res.status === 429) {
              // SMN hard limit: 180 requests / 10 min per host. Pause ONLY that host!
              rateLimitedHosts.add(host);
              const stale = capXmlDocCache.get(url);
              if (stale) {
                docs.push({ url, xml: stale.xml });
              } else {
                failedUrls.push(url);
              }
              continue;
            }
            if (res.ok) {
              const xml = await res.text();
              if (xml && /<(?:cap:)?alert\b/i.test(xml)) {
                if (capXmlDocCache.size > 900) capXmlDocCache.clear();
                capXmlDocCache.set(url, { expiresAt: Date.now() + getSmnXmlCacheTtlMs(url), xml });
                docs.push({ url, xml });
              } else {
                const stale = capXmlDocCache.get(url);
                if (stale) docs.push({ url, xml: stale.xml });
                else failedUrls.push(url);
              }
            } else {
              const stale = capXmlDocCache.get(url);
              if (stale) docs.push({ url, xml: stale.xml });
              else failedUrls.push(url);
            }
          } catch {
            const stale = capXmlDocCache.get(url);
            if (stale) docs.push({ url, xml: stale.xml });
            else failedUrls.push(url);
          }
        }
      })
    );
  }

  return { docs, failedUrls, rateLimited: rateLimitedHosts.size > 0 };
}

async function buildSmnFeedSnapshot(bypassDocCache = false): Promise<SmnFeedSnapshot> {
  const fetchOpts = {
    cache: 'no-store' as const,
    headers: { 'User-Agent': 'VortexID-PuntaAlta/2.2', 'Cache-Control': 'no-cache' },
    signal: AbortSignal.timeout(5500)
  };
  const [capRssRes, acpGeoRes, acpCapRes] = await Promise.allSettled([
    fetch(SMN_CAP_AR_FEED, fetchOpts).then((r) => (r.ok ? r.text() : null)),
    fetch(SMN_ACP_GEORSS, fetchOpts).then((r) => (r.ok ? r.text() : null)),
    fetch(SMN_ACP_CAP_RSS, fetchOpts).then((r) => (r.ok ? r.text() : null))
  ]);

  const capRssXml = capRssRes.status === 'fulfilled' ? capRssRes.value : null;
  const acpGeoXml = acpGeoRes.status === 'fulfilled' ? acpGeoRes.value : null;
  const acpCapXml = acpCapRes.status === 'fulfilled' ? acpCapRes.value : null;
  const feedReachable = Boolean(capRssXml || acpGeoXml || acpCapXml);

  const acpGeoItems: SmnFeedSnapshot['acpGeoItems'] = [];
  if (acpGeoXml) {
    const items = extractAllTags(acpGeoXml, 'item');
    for (const itemXml of items) {
      const title = extractTagText(itemXml, 'title');
      const desc = extractTagText(itemXml, 'description');
      const dateStr = extractTagText(itemXml, 'dc:date');
      const polyStr = extractTagText(itemXml, 'georss:polygon');
      const issuedMsParsed = dateStr ? Date.parse(dateStr) : NaN;
      acpGeoItems.push({
        title,
        desc,
        issuedMs: Number.isFinite(issuedMsParsed) ? issuedMsParsed : null,
        coords: polyStr ? parseCoordinatePairs(polyStr) : []
      });
    }
  }

  const rawCapUrls: string[] = [];
  const rssItemByNormalizedUrl = new Map<string, { title: string; desc: string; level: WeatherAlertLevel }>();

  for (const rssXml of [acpCapXml, capRssXml]) {
    if (!rssXml) continue;
    const items = extractAllTags(rssXml, 'item');
    for (const itemXml of items) {
      const title = extractTagText(itemXml, 'title');
      const desc = extractTagText(itemXml, 'description');
      const link = normalizeSmnCapUrl(extractTagText(itemXml, 'link'));
      if (link && /\.xml(?:$|\?)/i.test(link)) {
        rawCapUrls.push(link);
        const lvl = inferSmnLevelFromText(`${title} ${desc}`);
        if (lvl && lvl !== 'verde') {
          rssItemByNormalizedUrl.set(link, { title, desc, level: lvl });
        }
      }
    }
  }

  const uniqueCapUrls = deduplicateSmnCapUrls(rawCapUrls);

  // Pass 1: controlled concurrency (6) respecting immutable XML cache to stay far under SMN's 180 req/10m cap
  const firstPass = await fetchXmlBatchWithConcurrency(uniqueCapUrls, 6, 5000, bypassDocCache);
  let allDocs = firstPass.docs;
  let remainingFailed = firstPass.failedUrls;
  let hitRateLimit = firstPass.rateLimited;

  // Retry failed URLs ONLY when SMN did NOT return HTTP 429
  if (!hitRateLimit && remainingFailed.length > 0) {
    const retry1 = await fetchXmlBatchWithConcurrency(remainingFailed, 4, 6000, false);
    allDocs = allDocs.concat(retry1.docs);
    remainingFailed = retry1.failedUrls;
    hitRateLimit = retry1.rateLimited;
  }
  if (!hitRateLimit && remainingFailed.length > 0) {
    const retry2 = await fetchXmlBatchWithConcurrency(remainingFailed, 2, 6500, false);
    allDocs = allDocs.concat(retry2.docs);
    remainingFailed = retry2.failedUrls;
    hitRateLimit = retry2.rateLimited;
  }

  // If SMN rate-limited us AND we already have a healthy snapshot (< 45 min old), preserve its
  // parsed CAP alerts (while keeping fresh acpGeoItems!) so alerts never silently vanish to Verde.
  const now = Date.now();
  if (
    hitRateLimit &&
    smnFeedSnapshotCache &&
    now - smnFeedSnapshotCache.fetchedAt < 45 * 60 * 1000 &&
    remainingFailed.length > 0
  ) {
    return {
      ...smnFeedSnapshotCache,
      fetchedAt: now,
      expiresAt: now + 2 * 60 * 1000,
      feedReachable: true,
      acpGeoItems: acpGeoItems.length > 0 ? acpGeoItems : smnFeedSnapshotCache.acpGeoItems
    };
  }

  // Only keep RSS text fallbacks for CAP items whose XML genuinely could not be fetched
  const rssTextFallbacks: SmnFeedSnapshot['rssTextFallbacks'] = [];
  for (const failedUrl of remainingFailed) {
    const fb = rssItemByNormalizedUrl.get(failedUrl);
    if (fb) rssTextFallbacks.push(fb);
  }

  const supersededIds = collectSupersededCapIdentifiers(allDocs, now);
  const parsedCaps: ParsedSmnCapAlert[] = [];
  const seenParsedKeys = new Set<string>();

  for (const doc of allDocs) {
    const alerts = parseSmnCapXmlAlerts(doc.xml, doc.url);
    for (const parsed of alerts) {
      if (parsed.identifier && supersededIds.has(parsed.identifier)) {
        continue;
      }
      const firstPt = parsed.areas[0]?.polygons[0]?.coords[0];
      const ptSig = firstPt ? `${firstPt.lat.toFixed(2)},${firstPt.lon.toFixed(2)}` : '';
      const areaSig = parsed.areas[0]?.areaDesc ? normalizeText(parsed.areas[0].areaDesc) : '';
      const dedupeKey = `${parsed.url}::${parsed.identifier || ''}::${parsed.level}::${parsed.onsetMs ?? ''}::${parsed.expiresMs ?? ''}::${parsed.areas.length}::${areaSig}::${ptSig}`;
      if (parsed.identifier && seenParsedKeys.has(dedupeKey)) {
        continue;
      }
      if (parsed.identifier) seenParsedKeys.add(dedupeKey);
      parsedCaps.push(parsed);
    }
  }

  return {
    fetchedAt: now,
    expiresAt: now + 2 * 60 * 1000,
    feedReachable,
    acpGeoItems,
    parsedCaps,
    rssTextFallbacks
  };
}

async function getSmnFeedSnapshot(forceRefresh = false): Promise<SmnFeedSnapshot> {
  const now = Date.now();
  if (smnFeedSnapshotCache) {
    const cacheValid = now < smnFeedSnapshotCache.expiresAt;
    const tooFreshToForce = forceRefresh && now - smnFeedSnapshotCache.fetchedAt < 15_000;
    if ((cacheValid && !forceRefresh) || tooFreshToForce) {
      return smnFeedSnapshotCache;
    }
  }

  if (smnFeedInFlight) {
    return smnFeedInFlight;
  }

  // Never wipe immutable XML caches on manual Refresh (only refresh the 3 lightweight RSS feeds + any new URLs)
  smnFeedInFlight = buildSmnFeedSnapshot(false)
    .then((snap) => {
      if (snap.feedReachable) {
        smnFeedSnapshotCache = snap;
      }
      return snap;
    })
    .finally(() => {
      smnFeedInFlight = null;
    });

  return smnFeedInFlight;
}

export function matchSmnOfficialAlertsForPoint(
  snapshot: Pick<SmnFeedSnapshot, 'feedReachable' | 'acpGeoItems' | 'parsedCaps' | 'rssTextFallbacks'> & {
    fetchedAt?: number;
  },
  targetLat: number,
  targetLon: number,
  isPuntaAltaZone: boolean,
  districtHints: string[],
  nowMs = Date.now(),
  provinceHints: string[] = []
): SmnOfficialStatus {
  const checkedAtIso =
    typeof snapshot.fetchedAt === 'number' && Number.isFinite(snapshot.fetchedAt)
      ? new Date(snapshot.fetchedAt).toISOString()
      : undefined;
  const matchesDistrict = (txt: string) =>
    isPuntaAltaZone ? matchesCoronelRosalesText(txt) : matchesAnyDistrictHint(txt, districtHints, provinceHints);
  const edgeToleranceKm = isPuntaAltaZone ? 0.5 : 2.5;

  interface CandidateAlert {
    level: WeatherAlertLevel;
    headline: string;
    description: string;
    onsetAt?: string;
    expiresAt?: string;
    onsetMs: number | null;
    sentMs?: number | null;
    isActiveNow: boolean;
    startsTodayArg: boolean;
    sourceFeed: string;
  }

  const candidates: CandidateAlert[] = [];
  const extremeTempCandidates: Array<{
    level: WeatherAlertLevel;
    type: 'calor' | 'frio';
    headline: string;
    detail: string;
    expiresAt?: string;
  }> = [];
  const todayArgKey = getArgentinaDateKey(nowMs);

  // 1. SMN Official Avisos a Muy Corto Plazo GeoRSS (real SMN validity is 2h from emission)
  for (const item of snapshot.acpGeoItems) {
    if (item.issuedMs !== null && nowMs - item.issuedMs > 2.1 * 60 * 60 * 1000) {
      continue;
    }
    const hasPolygon = item.coords.length >= 3;
    const polyMatch =
      hasPolygon && isPointNearOrInsidePolygon(targetLat, targetLon, item.coords, 2.5);
    // STRICT POLYGON LOCK: When an official ACP GeoRSS polygon is present, NEVER override a
    // polygon miss with text matching ("Afectando parcialmente" often clips only a distant corner
    // or shares a homonymous department name like "San Luis del Palmar" in Corrientes).
    const textMatch = !hasPolygon && matchesDistrict(`${item.title} ${item.desc}`);

    if (polyMatch || textMatch) {
      const inferred =
        inferSmnLevelFromText(`${item.title} ${item.desc}`) ||
        (/GRANIZO|RAFAGAS/i.test(item.desc) ? 'naranja' : 'amarilla');
      const expiresIso =
        item.issuedMs !== null ? new Date(item.issuedMs + 2 * 60 * 60 * 1000).toISOString() : undefined;
      candidates.push({
        level: inferred,
        headline: item.title || 'Aviso Meteorológico a Muy Corto Plazo (SMN)',
        description: item.desc,
        expiresAt: expiresIso,
        onsetMs: item.issuedMs,
        sentMs: item.issuedMs,
        isActiveNow: true,
        startsTodayArg: true,
        sourceFeed: 'SMN Avisos a Muy Corto Plazo (GeoRSS)'
      });
    }
  }

  // 2. SMN Official CAP 1.2 Alerts:
  //    - SAT (Tormentas, Viento, Lluvia, Zonda, Nevada, ACP) -> drives main map color (1:1 with smn.gob.ar/alertas)
  //    - SAT-TE (Temperaturas Extremas Calor/Frío, `oladecalor`) -> stored SEPARATELY in `extremeTempAlert`
  //      so the main storm/wind map never contradicts smn.gob.ar/alertas while preserving health/life-safety alerts!
  for (const parsed of snapshot.parsedCaps) {
    if (parsed.expiresMs !== null && nowMs > parsed.expiresMs) {
      continue;
    }

    const isActiveNow = parsed.onsetMs === null || nowMs >= parsed.onsetMs;
    const startsTodayArg = parsed.onsetMs !== null && getArgentinaDateKey(parsed.onsetMs) === todayArgKey;
    const startsWithin12h = parsed.onsetMs !== null && parsed.onsetMs - nowMs <= 12 * 60 * 60 * 1000;
    if (!isActiveNow && !startsTodayArg && !startsWithin12h) {
      continue;
    }

    if (doesParsedCapMatchPoint(parsed, targetLat, targetLon, matchesDistrict, edgeToleranceKm)) {
      const isExtremeTemp =
        /oladecalor/i.test(parsed.url) ||
        /temperaturas\s+extremas/i.test(`${parsed.headline} ${parsed.description}`);
      if (isExtremeTemp) {
        const isCold = /fr[ií]o/i.test(`${parsed.headline} ${parsed.description}`);
        const type: 'calor' | 'frio' = isCold ? 'frio' : 'calor';
        const windowTo = parsed.expiresAt ? formatArtTime(parsed.expiresAt) : '';
        const levelTxt =
          parsed.level === 'roja'
            ? 'Alerta Roja'
            : parsed.level === 'naranja'
              ? 'Alerta Naranja'
              : 'Alerta Amarilla';
        const effectTxt =
          parsed.level === 'roja'
            ? 'Efecto alto a extremo en la salud: puede afectar a todas las personas.'
            : parsed.level === 'naranja'
              ? 'Efecto moderado a alto en la salud, especialmente grupos de riesgo.'
              : 'Efecto leve a moderado en la salud (niños, mayores y grupos de riesgo).';
        extremeTempCandidates.push({
          level: parsed.level,
          type,
          headline: `${levelTxt} por ${isCold ? 'Frío Extremo' : 'Calor Extremo'}${windowTo ? ` (hasta ${windowTo} hs)` : ''}`,
          detail: `${effectTxt} Mapa separado del SMN (no corresponde a tormentas ni viento).`,
          expiresAt: parsed.expiresAt
        });
        continue;
      }

      candidates.push({
        level: parsed.level,
        headline: parsed.headline,
        description: parsed.description,
        onsetAt: parsed.onsetAt,
        expiresAt: parsed.expiresAt,
        onsetMs: parsed.onsetMs,
        sentMs: parsed.sentMs ?? null,
        isActiveNow,
        startsTodayArg: isActiveNow || startsTodayArg,
        sourceFeed: 'SMN Sistema de Alerta Temprana (CAP Oficial)'
      });
    }
  }

  // 3. RSS text fallbacks (only for CAP items whose XML could not be downloaded, skipping oladecalor)
  for (const fb of snapshot.rssTextFallbacks) {
    if (/temperaturas\s+extremas/i.test(`${fb.title} ${fb.desc}`)) {
      continue;
    }
    if (matchesDistrict(`${fb.title} ${fb.desc}`)) {
      candidates.push({
        level: fb.level,
        headline: fb.title,
        description: fb.desc,
        onsetMs: null,
        isActiveNow: true,
        startsTodayArg: true,
        sourceFeed: 'SMN Feed Oficial CAP'
      });
    }
  }

  extremeTempCandidates.sort((a, b) => ALERT_RANK[b.level] - ALERT_RANK[a.level]);
  const bestExtreme = extremeTempCandidates[0];
  const extremeTempAlert: SmnExtremeTempAlert | null = bestExtreme
    ? {
        level: bestExtreme.level,
        type: bestExtreme.type,
        headline: bestExtreme.headline,
        detail: bestExtreme.detail,
        expiresAt: bestExtreme.expiresAt,
        url:
          bestExtreme.type === 'frio'
            ? 'https://www.smn.gob.ar/sistema_temp_extremas_frio'
            : 'https://www.smn.gob.ar/sistema_temp_extremas_calor'
      }
    : null;

  if (candidates.length === 0) {
    return {
      feedReachable: snapshot.feedReachable,
      matched: false,
      level: null,
      todayPeakLevel: null,
      sourceFeed: snapshot.feedReachable ? 'SMN Feed Oficial CAP / ACP' : undefined,
      checkedAtIso,
      extremeTempAlert
    };
  }

  // Compute SMN Map "Hoy" daily peak (highest severity among active-now or today ART windows)
  let todayPeakLevel: WeatherAlertLevel = candidates[0].level;
  for (const c of candidates) {
    if (c.isActiveNow || c.startsTodayArg) {
      if (ALERT_RANK[c.level] > ALERT_RANK[todayPeakLevel]) {
        todayPeakLevel = c.level;
      }
    }
  }

  // Priority matches SMN live "Ahora" status:
  // 1) Alerts active RIGHT NOW ALWAYS come first (never override active Amarilla/Naranja with future window)
  // 2) Among active-now alerts, highest severity wins
  // 3) If no alert is active right now, pick the soonest upcoming alert for today
  candidates.sort((a, b) => {
    if (a.isActiveNow !== b.isActiveNow) return a.isActiveNow ? -1 : 1;
    if (a.isActiveNow && b.isActiveNow) {
      const rankDiff = ALERT_RANK[b.level] - ALERT_RANK[a.level];
      if (rankDiff !== 0) return rankDiff;
      return (a.onsetMs ?? 0) - (b.onsetMs ?? 0);
    }
    const onsetDiff = (a.onsetMs ?? 0) - (b.onsetMs ?? 0);
    if (onsetDiff !== 0) return onsetDiff;
    return ALERT_RANK[b.level] - ALERT_RANK[a.level];
  });

  const best = candidates[0];
  if (ALERT_RANK[best.level] > ALERT_RANK[todayPeakLevel]) {
    todayPeakLevel = best.level;
  }

  const windowFrom = best.onsetAt ? formatArtTime(best.onsetAt) : '';
  const windowTo = best.expiresAt ? formatArtTime(best.expiresAt) : '';
  const scheduleTag =
    windowFrom && windowTo
      ? best.isActiveNow
        ? `vigente ahora hasta ${windowTo} hs`
        : `vigencia hoy ${windowFrom} a ${windowTo} hs`
      : windowTo
        ? `hasta ${windowTo} hs`
        : '';

  // Pick the HIGHEST-SEVERITY upcoming distinct window (e.g., if later has Amarilla AND Roja, show Roja!)
  const upcomingTransitions = candidates
    .filter(
      (c) => c !== best && !c.isActiveNow && (c.onsetMs ?? 0) >= (best.onsetMs ?? 0) && c.level !== best.level
    )
    .sort((a, b) => {
      const rankDiff = ALERT_RANK[b.level] - ALERT_RANK[a.level];
      if (rankDiff !== 0) return rankDiff;
      return (a.onsetMs ?? 0) - (b.onsetMs ?? 0);
    });
  const laterTransition = upcomingTransitions[0];

  let upcomingNote = '';
  if (laterTransition) {
    const lFrom = laterTransition.onsetAt ? formatArtTime(laterTransition.onsetAt) : '';
    const lTo = laterTransition.expiresAt ? formatArtTime(laterTransition.expiresAt) : '';
    const lLabel =
      laterTransition.level === 'roja'
        ? 'Roja'
        : laterTransition.level === 'naranja'
          ? 'Naranja'
          : laterTransition.level === 'amarilla'
            ? 'Amarilla'
            : laterTransition.level;
    const lDayKey = laterTransition.onsetMs !== null ? getArgentinaDateKey(laterTransition.onsetMs) : todayArgKey;
    const tomorrowDayKey = getArgentinaDateKey(nowMs + 24 * 60 * 60 * 1000);
    const lDayTag =
      lDayKey === todayArgKey
        ? ''
        : lDayKey === tomorrowDayKey
          ? 'mañana '
          : `${lDayKey.slice(8, 10)}/${lDayKey.slice(5, 7)} `;
    if (lFrom && lTo) {
      upcomingNote = `Próxima SMN: ${lLabel} ${lDayTag}${lFrom}–${lTo} hs`;
    } else if (lFrom) {
      upcomingNote = `Próxima SMN: ${lLabel} ${lDayTag}desde ${lFrom} hs`;
    } else {
      upcomingNote = `Próxima SMN ${lDayTag ? lDayTag.trim() : 'hoy'}: ${lLabel}`;
    }
  }

  const headlineSuffix = [scheduleTag, upcomingNote ? `luego ${upcomingNote.replace(/^Próxima SMN(?:\s+hoy)?:\s*/i, '')}` : '']
    .filter(Boolean)
    .join(' · ');

  const levelDisplayLabel =
    best.level === 'roja'
      ? 'Alerta Roja'
      : best.level === 'naranja'
        ? 'Alerta Naranja'
        : best.level === 'amarilla'
          ? 'Alerta Amarilla'
          : 'Alerta Verde';
  const headlineAlreadyNamesLevel =
    best.level !== 'verde' &&
    new RegExp(`\\b(alerta\\s+)?${best.level}\\b`, 'i').test(best.headline) ||
    /aviso\s+meteorol[oó]gico\s+a\s+muy\s+corto\s+plazo/i.test(best.headline);
  const labeledHeadline =
    best.level !== 'verde' && !headlineAlreadyNamesLevel
      ? `${levelDisplayLabel} · ${best.headline}`
      : best.headline;

  const formattedHeadline = headlineSuffix
    ? `${labeledHeadline} (${headlineSuffix})`
    : labeledHeadline;

  return {
    feedReachable: snapshot.feedReachable,
    matched: true,
    level: best.level,
    todayPeakLevel,
    headline: formattedHeadline,
    description: best.description,
    onsetAt: best.onsetAt,
    expiresAt: best.expiresAt,
    isScheduledLaterToday: !best.isActiveNow,
    upcomingNote: upcomingNote || undefined,
    sourceFeed: best.sourceFeed,
    checkedAtIso,
    issuedAtIso:
      typeof best.sentMs === 'number' && Number.isFinite(best.sentMs)
        ? new Date(best.sentMs).toISOString()
        : undefined,
    extremeTempAlert
  };
}

/**
 * Fetches official live SMN public feeds (CAP AR.php + Avisos a Muy Corto Plazo GeoRSS/CAP)
 * to directly verify whether SMN has an active Amarilla / Naranja / Roja warning over ANY coordinate in Argentina.
 */
async function fetchOfficialSmnAlerts(
  targetLat: number,
  targetLon: number,
  isPuntaAltaZone: boolean,
  geoHints: ResolvedGeoHints,
  forceRefresh = false
): Promise<SmnOfficialStatus> {
  try {
    const snapshot = await getSmnFeedSnapshot(forceRefresh);
    return matchSmnOfficialAlertsForPoint(
      snapshot,
      targetLat,
      targetLon,
      isPuntaAltaZone,
      geoHints.districtHints,
      Date.now(),
      geoHints.provinceHints
    );
  } catch {
    return {
      feedReachable: false,
      matched: false,
      level: null
    };
  }
}

export function evaluateAlertLevel(params: {
  temperature: number;
  apparentTemperature: number;
  windSpeed: number;
  windGusts: number;
  weatherCode: number;
  precipitation: number;
  metarHazards: string[];
  tafHasThunderstormNow: boolean;
  tafMaxGustKmh: number;
  sigmetSeverity: 'none' | 'convective' | 'extreme';
  sigmetText?: string;
  smnFeedReachable?: boolean;
  smnOfficialLevel?: WeatherAlertLevel | null;
  smnOfficialHeadline?: string;
  smnOfficialDescription?: string;
  locationLabel?: string;
  regionLabel?: string;
  isTravelingLocation?: boolean;
  stationCode?: string;
}): {
  level: WeatherAlertLevel;
  title: string;
  detail: string;
  recommendations: string[];
} {
  const {
    temperature,
    apparentTemperature,
    windSpeed,
    windGusts,
    weatherCode,
    precipitation,
    metarHazards,
    tafHasThunderstormNow,
    tafMaxGustKmh,
    sigmetSeverity,
    sigmetText,
    smnFeedReachable,
    smnOfficialLevel,
    smnOfficialHeadline,
    smnOfficialDescription,
    locationLabel = 'Punta Alta',
    regionLabel = 'Punta Alta, Puerto Belgrano y Pehuen Co',
    isTravelingLocation = false,
    stationCode = 'SAZB'
  } = params;

  const observedPeakGust = windGusts;
  const effectivePeakGust = Math.max(windGusts, tafMaxGustKmh);
  const hasTornadoOrSquall =
    metarHazards.includes('tornado_funnel') ||
    (metarHazards.includes('squall') && observedPeakGust >= 85);
  const hasHailWithStrongStorm =
    metarHazards.includes('hail') && (observedPeakGust >= 70 || precipitation >= 20 || weatherCode === 99);
  const hasMetarStorm =
    metarHazards.includes('thunderstorm') || metarHazards.includes('nearby_thunderstorm');

  const zoneText = isTravelingLocation ? locationLabel : regionLabel;
  const routesText = isTravelingLocation
    ? `Circulá con precaución en calles y rutas de ${locationLabel}.`
    : 'Circulá con precaución en accesos y rutas de Coronel Rosales.';

  // STRICT SMN MAP COLOR LOCK:
  // When the official SMN CAP/ACP feed was reached, mirror the exact official SMN map color
  // (Verde / Amarilla / Naranja / Roja) for the locality & province with zero local overrides.
  if (smnFeedReachable === true) {
    const smnText = `${smnOfficialHeadline || ''} ${smnOfficialDescription || ''}`;
    const isHeatAlert = /temperaturas\s+extremas/i.test(smnText) && /calor/i.test(smnText);
    const isColdAlert = /temperaturas\s+extremas/i.test(smnText) && /fr[ií]o/i.test(smnText);
    const extremeTag = isHeatAlert ? 'CALOR EXTREMO SMN' : isColdAlert ? 'FRÍO EXTREMO SMN' : 'AVISO OFICIAL SMN';

    if (smnOfficialLevel === 'roja') {
      return {
        level: 'roja',
        title: `🔴 ALERTA ROJA · ${extremeTag}`,
        detail: `Aviso oficial del SMN para ${locationLabel}: ${smnOfficialHeadline || 'Alerta Roja vigente'}. ${smnOfficialDescription ? `${smnOfficialDescription} ` : ''}Condición actual: ${Math.round(temperature)}°C, viento ${Math.round(windSpeed)} km/h (ráfagas ${Math.round(effectivePeakGust)} km/h).`,
        recommendations: isHeatAlert
          ? [
              'Hidratate con agua fresca con frecuencia aunque no sientas sed; evitá alcohol y bebidas muy azucaradas.',
              'Evitá exponerte al sol y hacer esfuerzo físico entre las 10 y las 16 hs. Prestá atención especial a niños y mayores.',
              'Aviso oficial de Temperaturas Extremas (distinto del mapa de tormentas, lluvias y viento).',
              isTravelingLocation
                ? 'Ante golpe de calor o emergencia llamá de inmediato al 107 (SAME) o 911.'
                : 'Ante golpe de calor o emergencia llamá de inmediato al 107 (SAME) o 103.'
            ]
          : [
              'Permanecé a resguardo en una construcción sólida y lejos de ventanas.',
              'Desconectá artefactos eléctricos sensibles y tené linterna cargada.',
              'Evitá circular en auto o moto; no cruces calles anegadas ni cables caídos.',
              isTravelingLocation
                ? 'Ante riesgo o emergencia llamá de inmediato al 911, 103 (Defensa Civil) o 100 (Bomberos).'
                : 'Ante riesgo o emergencia comunicáte de inmediato al 103 (Defensa Civil) o 100 (Bomberos).'
            ]
      };
    }
    if (smnOfficialLevel === 'naranja') {
      return {
        level: 'naranja',
        title: `🟠 ALERTA NARANJA · ${extremeTag}`,
        detail: `Aviso oficial del SMN para ${locationLabel}: ${smnOfficialHeadline || 'Alerta Naranja vigente'}. ${smnOfficialDescription ? `${smnOfficialDescription} ` : ''}Medición actual: ${Math.round(temperature)}°C, viento ${Math.round(windSpeed)} km/h (ráfagas ${Math.round(effectivePeakGust)} km/h).`,
        recommendations: isHeatAlert
          ? [
              'Aumentá el consumo de agua, buscá sombra y lugares ventilados o refrigerados.',
              'Evitá actividad física intensa al sol entre las 10 y las 16 hs.',
              'Aviso oficial de Temperaturas Extremas (distinto del mapa de tormentas, lluvias y viento).',
              'Ante síntomas de golpe de calor comunicáte al 107 (SAME) o 911.'
            ]
          : [
              'Asegurá chapas, macetas, toldos y objetos sueltos en patios o balcones.',
              'Mantenete alejado de árboles grandes, carteles y tendido eléctrico.',
              isTravelingLocation
                ? 'Evitá actividades al aire libre o traslados por ruta hasta que mejoren las condiciones.'
                : 'Evitá actividades al aire libre o en la costa hasta que mejoren las ráfagas.',
              isTravelingLocation
                ? 'Emergencias 911, Defensa Civil (103) y Bomberos (100) activos en todo el país.'
                : 'Defensa Civil (103) y Bomberos (100) en guardia preventiva.'
            ]
      };
    }
    if (smnOfficialLevel === 'amarilla') {
      return {
        level: 'amarilla',
        title: `🟡 ALERTA AMARILLA · ${extremeTag}`,
        detail: `Aviso oficial del SMN para ${locationLabel}: ${smnOfficialHeadline || 'Alerta Amarilla vigente'}. ${smnOfficialDescription ? `${smnOfficialDescription} ` : ''}Medición actual: ${Math.round(temperature)}°C, viento ${Math.round(windSpeed)} km/h (ráfagas ${Math.round(effectivePeakGust)} km/h).`,
        recommendations: isHeatAlert
          ? [
              'Hidratate bien, usá ropa liviana y evitá exposición prolongada al sol al mediodía.',
              'Aviso oficial de Temperaturas Extremas del SMN (el mapa de tormentas, lluvias y viento puede estar en Verde).',
              'Confirmá la vigencia oficial en smn.gob.ar/alertas.'
            ]
          : [
              'Si escuchás truenos o ves actividad eléctrica, evitá espacios abiertos, piletas y playas.',
              routesText,
              'Confirmá la vigencia oficial del aviso en smn.gob.ar/alertas.'
            ]
      };
    }
    return {
      level: 'verde',
      title: '🟢 ALERTA VERDE · SIN AVISO OFICIAL SMN',
      detail: `El mapa oficial del SMN no registra alertas vigentes para ${zoneText}. Medición actual: ${Math.round(temperature)}°C, viento ${Math.round(windSpeed)} km/h (ráfagas ${Math.round(windGusts)} km/h).`,
      recommendations: isTravelingLocation
        ? [
            `Sin alertas oficiales SMN vigentes en ${locationLabel}.`,
            'Línea nacional 911 (Emergencias), 107 (SAME) y 103 (Defensa Civil) disponibles las 24 horas.',
            'Podés verificar el mapa nacional completo del SMN desde el enlace inferior.'
          ]
        : [
            'Sin alertas oficiales SMN vigentes para Coronel Rosales.',
            'Línea 103 (Defensa Civil Punta Alta) disponible las 24 horas ante cualquier contingencia.',
            'SAME 107 y Hospital Municipal Eva Perón con guardia médica abierta.'
          ]
    };
  }

  // Fallback physical evaluation ONLY when the official SMN CAP/ACP feed is unreachable
  // 1. ROJA: Official SMN Roja OR extreme wind/tornado/hail/deluge
  if (
    smnOfficialLevel === 'roja' ||
    observedPeakGust >= 110 ||
    windSpeed >= 82 ||
    weatherCode === 96 ||
    weatherCode === 99 ||
    precipitation >= 75 ||
    hasTornadoOrSquall ||
    hasHailWithStrongStorm ||
    (sigmetSeverity === 'extreme' && (observedPeakGust >= 85 || precipitation >= 45))
  ) {
    return {
      level: 'roja',
      title:
        smnOfficialLevel === 'roja' && smnOfficialHeadline
          ? '🔴 ALERTA ROJA · AVISO OFICIAL SMN'
          : '🔴 ALERTA ROJA · FENÓMENO METEOROLÓGICO EXTREMO',
      detail:
        smnOfficialLevel === 'roja' && smnOfficialHeadline
          ? `Aviso oficial del SMN para ${locationLabel}: ${smnOfficialHeadline}. ${smnOfficialDescription ? `${smnOfficialDescription} ` : ''}Condición actual: ${Math.round(temperature)}°C, viento ${Math.round(windSpeed)} km/h (ráfagas de ${Math.round(effectivePeakGust)} km/h).`
          : `Condición severa detectada en ${zoneText} (${Math.round(windSpeed)} km/h de viento, ráfagas de hasta ${Math.round(effectivePeakGust)} km/h${sigmetText ? `, aviso aéreo activo: ${sigmetText}` : ''}). Alto riesgo de caída de cables, árboles y daños.`,
      recommendations: [
        'Permanecé a resguardo en una construcción sólida y lejos de ventanas.',
        'Desconectá artefactos eléctricos sensibles y tené linterna cargada.',
        'Evitá circular en auto o moto; no cruces calles anegadas ni cables caídos.',
        isTravelingLocation
          ? 'Ante riesgo o emergencia llamá de inmediato al 911, 103 (Defensa Civil) o 100 (Bomberos).'
          : 'Ante riesgo o emergencia comunicáte de inmediato al 103 (Defensa Civil) o 100 (Bomberos).'
      ]
    };
  }

  // 2. NARANJA (SMN Argentina SAT criteria)
  // When SMN officially classifies the active warning as Amarilla, respect SMN unless truly extreme gusts/rain are measured locally.
  const smnLockedToYellow = smnOfficialLevel === 'amarilla';
  const smnOrangeBySurface = smnLockedToYellow
    ? observedPeakGust >= 98 || windSpeed >= 75 || precipitation >= 60
    : observedPeakGust >= 88 ||
      windSpeed >= 65 ||
      precipitation >= 45 ||
      ((hasMetarStorm || weatherCode === 95) && observedPeakGust >= 82) ||
      (metarHazards.includes('heavy_rain') && (precipitation >= 35 || observedPeakGust >= 80));

  if (smnOfficialLevel === 'naranja' || smnOrangeBySurface) {
    return {
      level: 'naranja',
      title:
        smnOfficialLevel === 'naranja' && smnOfficialHeadline
          ? '🟠 ALERTA NARANJA · AVISO OFICIAL SMN'
          : '🟠 ALERTA NARANJA · TORMENTAS FUERTES O VIENTOS INTENSOS',
      detail:
        smnOfficialLevel === 'naranja' && smnOfficialHeadline
          ? `Aviso oficial del SMN para ${locationLabel}: ${smnOfficialHeadline}. ${smnOfficialDescription ? `${smnOfficialDescription} ` : ''}Medición actual: ${Math.round(temperature)}°C, viento ${Math.round(windSpeed)} km/h (ráfagas de ${Math.round(effectivePeakGust)} km/h).`
          : `Se registran vientos de ${Math.round(windSpeed)} km/h (ráfagas de ${Math.round(effectivePeakGust)} km/h)${hasMetarStorm ? ` y tormenta fuerte en estación ${stationCode}` : ''}${precipitation > 0 ? ` con ${precipitation} mm` : ''} en ${locationLabel}. Seguí el parte oficial del SMN.`,
      recommendations: [
        'Asegurá chapas, macetas, toldos y objetos sueltos en patios o balcones.',
        'Mantenete alejado de árboles grandes, carteles y tendido eléctrico.',
        isTravelingLocation
          ? 'Evitá actividades al aire libre o traslados por ruta hasta que mejoren las condiciones.'
          : 'Evitá actividades al aire libre o en la costa hasta que mejoren las ráfagas.',
        isTravelingLocation
          ? 'Emergencias 911, Defensa Civil (103) y Bomberos (100) activos en todo el país.'
          : 'Defensa Civil (103) y Bomberos (100) en guardia preventiva.'
      ]
    };
  }

  // 3. AMARILLA (SMN Argentina SAT criteria)
  const extremeThermal = apparentTemperature >= 40 || temperature <= -2;
  const activeStormWithImpact =
    (hasMetarStorm || weatherCode === 95 || tafHasThunderstormNow) &&
    (precipitation >= 1 || effectivePeakGust >= 45 || hasMetarStorm || weatherCode === 95);
  const sigmetWithLocalActivity =
    sigmetSeverity === 'convective' &&
    (precipitation >= 1 || hasMetarStorm || tafHasThunderstormNow || effectivePeakGust >= 50);

  if (
    smnOfficialLevel === 'amarilla' ||
    activeStormWithImpact ||
    sigmetWithLocalActivity ||
    (windSpeed >= 42 && effectivePeakGust >= 65) ||
    observedPeakGust >= 68 ||
    weatherCode === 65 ||
    weatherCode === 82 ||
    metarHazards.includes('heavy_rain') ||
    precipitation >= 15 ||
    extremeThermal
  ) {
    return {
      level: 'amarilla',
      title:
        smnOfficialLevel === 'amarilla' && smnOfficialHeadline
          ? '🟡 ALERTA AMARILLA · AVISO OFICIAL SMN'
          : activeStormWithImpact || sigmetWithLocalActivity
            ? '🟡 ALERTA AMARILLA · TORMENTA ELÉCTRICA EN LA REGIÓN'
            : extremeThermal
              ? '🟡 ALERTA AMARILLA · TEMPERATURA EXTREMA'
              : '🟡 ALERTA AMARILLA · RÁFAGAS O LLUVIAS INTENSAS',
      detail:
        smnOfficialLevel === 'amarilla' && smnOfficialHeadline
          ? `Aviso oficial del SMN para ${locationLabel}: ${smnOfficialHeadline}. ${smnOfficialDescription ? `${smnOfficialDescription} ` : ''}Medición actual: ${Math.round(temperature)}°C, viento ${Math.round(windSpeed)} km/h (ráfagas ${Math.round(effectivePeakGust)} km/h).`
          : activeStormWithImpact || sigmetWithLocalActivity
            ? `Condiciones de tormenta en ${locationLabel} (ráfagas de ${Math.round(effectivePeakGust)} km/h, viento sostenido ${Math.round(windSpeed)} km/h${precipitation > 0 ? `, lluvia ${precipitation} mm` : ''}). Parámetros compatibles con Alerta Amarilla del SMN.`
            : extremeThermal
              ? `Sensación térmica de ${Math.round(apparentTemperature)}°C en ${locationLabel} (temperatura real ${Math.round(temperature)}°C). Extremá cuidados de hidratación o abrigo.`
              : `Viento sostenido de ${Math.round(windSpeed)} km/h en ${locationLabel} con ráfagas de ${Math.round(effectivePeakGust)} km/h${precipitation > 0 ? ` y ${precipitation} mm de lluvia` : ''}.`,
      recommendations: [
        'Si escuchás truenos o ves actividad eléctrica, evitá espacios abiertos, piletas y playas.',
        routesText,
        'Confirmá la vigencia oficial del aviso en smn.gob.ar/alertas.'
      ]
    };
  }

  // 4. VERDE: Normal stable conditions
  return {
    level: 'verde',
    title: '🟢 ALERTA VERDE · CONDICIONES METEOROLÓGICAS ESTABLES',
    detail: `Sin fenómenos severos activos en ${zoneText}. Viento de ${Math.round(windSpeed)} km/h (ráfagas ${Math.round(windGusts)} km/h).`,
    recommendations: isTravelingLocation
      ? [
          `Condiciones dentro de parámetros habituales en ${locationLabel}.`,
          'Línea nacional 911 (Emergencias), 107 (SAME) y 103 (Defensa Civil) disponibles las 24 horas.',
          'Podés consultar el mapa nacional completo del SMN desde el enlace inferior.'
        ]
      : [
          'Condiciones dentro de parámetros habituales para el Sudoeste Bonaerense.',
          'Línea 103 (Defensa Civil Punta Alta) disponible las 24 horas ante cualquier contingencia.',
          'SAME 107 y Hospital Municipal Eva Perón con guardia médica abierta.'
        ]
  };
}

export async function getUnifiedWeatherReport(query: WeatherLocationQuery = {}): Promise<LiveWeatherReport> {
  const targetLat =
    typeof query.lat === 'number' && Number.isFinite(query.lat) && Math.abs(query.lat) <= 90
      ? query.lat
      : PUNTA_ALTA_WEATHER_LAT;
  const targetLon =
    typeof query.lon === 'number' && Number.isFinite(query.lon) && Math.abs(query.lon) <= 180
      ? query.lon
      : PUNTA_ALTA_WEATHER_LON;

  const distFromPuntaAltaKm = haversineDistanceKm(
    targetLat,
    targetLon,
    PUNTA_ALTA_WEATHER_LAT,
    PUNTA_ALTA_WEATHER_LON
  );
  const isPuntaAltaZone = distFromPuntaAltaKm <= PUNTA_ALTA_ZONE_RADIUS_KM;
  const cacheKey = isPuntaAltaZone
    ? 'punta-alta'
    : `${targetLat.toFixed(2)},${targetLon.toFixed(2)}`;

  if (!query.forceRefresh) {
    const cached = reportCache.get(cacheKey);
    if (cached && Date.now() < cached.expiresAt) {
      const callerLoc = String(query.locality || '').trim();
      const callerProv = String(query.province || '').trim();
      const callerLabel = String(query.label || '').trim();
      const hasBetterCallerName = Boolean(callerLoc || callerLabel);
      if (
        !isPuntaAltaZone &&
        hasBetterCallerName &&
        (!cached.data.locationLabel || cached.data.locationLabel === 'Ubicación en viaje')
      ) {
        const nextLabel =
          callerLoc && callerProv && !normalizeText(callerLoc).includes(normalizeText(callerProv))
            ? `${callerLoc}, ${callerProv}`
            : callerLabel || callerLoc;
        return {
          ...cached.data,
          locationLabel: nextLabel,
          provinceLabel: callerProv || cached.data.provinceLabel
        };
      }
      return cached.data;
    }
  }

  const geoHints = await resolveTargetGeoHints(targetLat, targetLon, isPuntaAltaZone, query);

  const bboxMinLat = (targetLat - 0.45).toFixed(4);
  const bboxMaxLat = (targetLat + 0.45).toFixed(4);
  const bboxMinLon = (targetLon - 0.55).toFixed(4);
  const bboxMaxLon = (targetLon + 0.55).toFixed(4);

  const metarUrl = isPuntaAltaZone
    ? 'https://aviationweather.gov/api/data/metar?ids=SAZB&format=json'
    : `https://aviationweather.gov/api/data/metar?bbox=${bboxMinLat},${bboxMinLon},${bboxMaxLat},${bboxMaxLon}&format=json`;
  const tafUrl = isPuntaAltaZone
    ? 'https://aviationweather.gov/api/data/taf?ids=SAZB&format=json'
    : `https://aviationweather.gov/api/data/taf?bbox=${bboxMinLat},${bboxMinLon},${bboxMaxLat},${bboxMaxLon}&format=json`;
  const sigmetUrl = 'https://aviationweather.gov/api/data/isigmet?format=json';

  const buildOpenMeteoUrl = (model: string) =>
    `https://api.open-meteo.com/v1/forecast?latitude=${targetLat.toFixed(4)}&longitude=${targetLon.toFixed(4)}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl` +
    `&hourly=wind_gusts_10m,precipitation_probability,weather_code&forecast_hours=4` +
    `&models=${model}&timezone=America%2FArgentina%2FBuenos_Aires`;
  const metNoUrl = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${targetLat.toFixed(4)}&lon=${targetLon.toFixed(4)}`;

  const [smnAlertsRes, metarRes, tafRes, sigmetRes, omBestRes, omIconRes, omGfsRes, metNoRes] = await Promise.allSettled([
    fetchOfficialSmnAlerts(targetLat, targetLon, isPuntaAltaZone, geoHints, Boolean(query.forceRefresh)),
    fetch(metarUrl, { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(tafUrl, { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(sigmetUrl, { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(buildOpenMeteoUrl('best_match'), { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(buildOpenMeteoUrl('icon_seamless'), { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(buildOpenMeteoUrl('gfs_seamless'), { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(metNoUrl, {
      headers: { 'User-Agent': 'VortexID-PuntaAlta/2.2 (omlupa@gmail.com)' },
      signal: AbortSignal.timeout(5500)
    }).then((r) => (r.ok ? r.json() : null))
  ]);

  const smnOfficialStatus: SmnOfficialStatus =
    smnAlertsRes.status === 'fulfilled'
      ? smnAlertsRes.value
      : { feedReachable: false, matched: false, level: null };

  const sourcesUsed: string[] = [];
  if (smnOfficialStatus.feedReachable) {
    sourcesUsed.push('SMN Oficial (CAP / Avisos a Corto Plazo)');
  }

  // 1. Pick closest fresh physical airport SMN METAR (<= 45 km, <= 75 min old)
  let freshMetar: MetarRow | null = null;
  let metarDistKm = 0;
  if (metarRes.status === 'fulfilled' && Array.isArray(metarRes.value) && metarRes.value.length > 0) {
    let bestDist = Infinity;
    for (const candidate of metarRes.value as MetarRow[]) {
      const obsMs =
        typeof candidate.obsTime === 'number'
          ? candidate.obsTime * 1000
          : candidate.reportTime
            ? Date.parse(candidate.reportTime)
            : NaN;
      const ageMinutes = Number.isFinite(obsMs) ? (Date.now() - obsMs) / 60000 : 999;
      if (ageMinutes < -15 || ageMinutes > 75) continue;
      if (typeof candidate.temp !== 'number' || !Number.isFinite(candidate.temp)) continue;

      const dKm =
        typeof candidate.lat === 'number' && typeof candidate.lon === 'number'
          ? haversineDistanceKm(targetLat, targetLon, candidate.lat, candidate.lon)
          : isPuntaAltaZone
            ? 18
            : 0;
      if (dKm <= 45 && dKm < bestDist) {
        bestDist = dKm;
        freshMetar = candidate;
        metarDistKm = dKm;
      }
    }
    if (freshMetar) {
      sourcesUsed.push(`Estación SMN ${freshMetar.icaoId || 'Local'} (METAR)`);
    }
  }
  const activeStationCode = freshMetar?.icaoId || (isPuntaAltaZone ? 'SAZB' : geoHints.locationLabel);

  // 2. Parse closest matching TAF
  let tafHasThunderstormNow = false;
  let tafMaxGustKmh = 0;
  if (tafRes.status === 'fulfilled' && Array.isArray(tafRes.value) && tafRes.value.length > 0) {
    const tafs = tafRes.value as TafRow[];
    let chosenTaf: TafRow | null = null;
    if (freshMetar?.icaoId) {
      chosenTaf = tafs.find((t) => t.icaoId === freshMetar?.icaoId) || null;
    }
    if (!chosenTaf) {
      chosenTaf =
        tafs
          .map((t) => ({
            t,
            d:
              typeof t.lat === 'number' && typeof t.lon === 'number'
                ? haversineDistanceKm(targetLat, targetLon, t.lat, t.lon)
                : isPuntaAltaZone
                  ? 18
                  : 999
          }))
          .sort((a, b) => a.d - b.d)
          .find((item) => item.d <= 55)?.t || null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (chosenTaf && Array.isArray(chosenTaf.fcsts)) {
      sourcesUsed.push(`Pronóstico SMN TAF ${chosenTaf.icaoId || activeStationCode}`);
      for (const slice of chosenTaf.fcsts) {
        const from = Number(slice.timeFrom || 0);
        const to = Number(slice.timeTo || 0);
        if (nowSec >= from - 1800 && nowSec <= to + 1800) {
          const isLowProb = typeof slice.probability === 'number' && slice.probability <= 30;
          const wx = String(slice.wxString || '').toUpperCase();
          const hasCb = Array.isArray(slice.clouds) && slice.clouds.some((c) => c.type === 'CB');
          if (!isLowProb && (/\bTSRA\b|\bTSGR\b|\bSQ\b|\+TS/.test(wx) || (/\bTS\b/.test(wx) && hasCb))) {
            tafHasThunderstormNow = true;
          }
          if (typeof slice.wgst === 'number' && Number.isFinite(slice.wgst)) {
            tafMaxGustKmh = Math.max(tafMaxGustKmh, Math.round(slice.wgst * 1.852));
          }
        }
      }
    }
  }

  // 3. Parse Argentine International SIGMETs (SAEF, SACF, SAMF, SARR, SAVF) with exact point-in-polygon
  let sigmetSeverity: 'none' | 'convective' | 'extreme' = 'none';
  let sigmetText = '';
  if (sigmetRes.status === 'fulfilled' && Array.isArray(sigmetRes.value)) {
    const nowSec = Math.floor(Date.now() / 1000);
    for (const s of sigmetRes.value as SigmetRow[]) {
      if (!/^SA(EF|CF|MF|RR|VF)$/i.test(String(s.firId || ''))) continue;
      if (s.validTimeTo && nowSec > s.validTimeTo) continue;
      if (!isPointNearOrInsidePolygon(targetLat, targetLon, s.coords, 12)) continue;
      const raw = String(s.rawSigmet || '').toUpperCase();
      const hazard = String(s.hazard || '').toUpperCase();
      const qual = String(s.qualifier || '').toUpperCase();
      if (hazard === 'TS' || raw.includes('TS') || raw.includes('SQL') || raw.includes('GR')) {
        if (raw.includes('SQL') || raw.includes('GR') || raw.includes('FRQ') || qual.includes('SEV')) {
          sigmetSeverity = 'extreme';
        } else if (sigmetSeverity !== 'extreme') {
          sigmetSeverity = 'convective';
        }
        sigmetText = [qual, hazard].filter(Boolean).join(' ') || 'SIGMET convectivo';
        sourcesUsed.push(`SIGMET Aeronáutico ${s.firId}`);
      }
    }
  }

  // 4. Parse Open-Meteo Multi-Model (3 separate model queries combined by median)
  const omTemps: number[] = [];
  const omApparents: number[] = [];
  const omHumidities: number[] = [];
  const omWinds: number[] = [];
  const omGusts: number[] = [];
  const omPrecips: number[] = [];
  const omPressures: number[] = [];
  const omCodes: number[] = [];
  const omDirs: number[] = [];
  let omIsDay: boolean | null = null;
  const omNext3hModelMaxGusts: number[] = [];
  const omNext3hRainProbs: number[] = [];

  for (const res of [omBestRes, omIconRes, omGfsRes]) {
    if (res.status !== 'fulfilled' || !res.value) continue;
    const rows = Array.isArray(res.value) ? res.value : [res.value];
    for (const row of rows) {
      const cur = row?.current;
      if (!cur) continue;
      if (typeof cur.temperature_2m === 'number') omTemps.push(cur.temperature_2m);
      if (typeof cur.apparent_temperature === 'number') omApparents.push(cur.apparent_temperature);
      if (typeof cur.relative_humidity_2m === 'number') omHumidities.push(cur.relative_humidity_2m);
      if (typeof cur.wind_speed_10m === 'number') omWinds.push(cur.wind_speed_10m);
      if (typeof cur.wind_gusts_10m === 'number') omGusts.push(cur.wind_gusts_10m);
      if (typeof cur.precipitation === 'number') omPrecips.push(cur.precipitation);
      if (typeof cur.pressure_msl === 'number') omPressures.push(cur.pressure_msl);
      if (typeof cur.weather_code === 'number') omCodes.push(cur.weather_code);
      if (typeof cur.wind_direction_10m === 'number') omDirs.push(cur.wind_direction_10m);
      if (omIsDay === null && typeof cur.is_day === 'number') omIsDay = cur.is_day === 1;

      const hourlyGusts = row?.hourly?.wind_gusts_10m;
      if (Array.isArray(hourlyGusts)) {
        const modelPeak = Math.max(
          0,
          ...hourlyGusts.slice(0, 3).filter((g: unknown): g is number => typeof g === 'number' && Number.isFinite(g))
        );
        if (modelPeak > 0) omNext3hModelMaxGusts.push(modelPeak);
      }

      const hourlyRainProbs = row?.hourly?.precipitation_probability;
      if (Array.isArray(hourlyRainProbs)) {
        const validProbs = hourlyRainProbs
          .slice(0, 3)
          .filter((p: unknown): p is number => typeof p === 'number' && Number.isFinite(p));
        if (validProbs.length > 0) {
          omNext3hRainProbs.push(Math.max(...validProbs));
        }
      }
    }
  }
  const omMedNext3hGust = median(omNext3hModelMaxGusts) ?? 0;
  const omMedRainProb = median(omNext3hRainProbs);
  if (omTemps.length > 0) {
    sourcesUsed.push('Consenso Multi-Modelo (Best/ICON/GFS)');
  }

  // 5. Parse MET Norway Locationforecast
  let metNoTemp: number | null = null;
  let metNoHum: number | null = null;
  let metNoWindKmh: number | null = null;
  let metNoPressure: number | null = null;
  let metNoDir: number | null = null;
  if (metNoRes.status === 'fulfilled' && metNoRes.value?.properties?.timeseries?.[0]) {
    const details = metNoRes.value.properties.timeseries[0]?.data?.instant?.details;
    if (details) {
      if (typeof details.air_temperature === 'number') metNoTemp = details.air_temperature;
      if (typeof details.relative_humidity === 'number') metNoHum = details.relative_humidity;
      if (typeof details.wind_speed === 'number') metNoWindKmh = details.wind_speed * 3.6;
      if (typeof details.air_pressure_at_sea_level === 'number') metNoPressure = details.air_pressure_at_sea_level;
      if (typeof details.wind_from_direction === 'number') metNoDir = details.wind_from_direction;
      sourcesUsed.push('MET Norway');
    }
  }

  const omMedTemp = median(omTemps);
  if (!freshMetar && omMedTemp === null && metNoTemp === null) {
    return {
      temperature: null,
      apparentTemperature: null,
      humidity: null,
      windSpeed: null,
      windGusts: null,
      windDirection: 0,
      windDirectionText: '—',
      precipitation: 0,
      precipitationProbability: null,
      pressureHpa: null,
      weatherCode: 0,
      conditionText: 'Sin conexión con estación meteorológica',
      isDay: isArgentinaDaytime(),
      alertLevel: 'verde',
      alertTitle: 'SIN CONEXIÓN METEOROLÓGICA EN VIVO',
      alertDetail: `No se pudo obtener una lectura real para ${geoHints.locationLabel} en este momento. Verificá tu conexión o consultá el sitio oficial del SMN.`,
      recommendations: [
        'Presioná "Actualizar" cuando recuperes señal de datos.',
        'Ante tormentas o vientos fuertes podés verificar directamente en smn.gob.ar/alertas.'
      ],
      lastUpdated: formatArtTime() || 'Sin señal',
      locationLabel: geoHints.locationLabel,
      provinceLabel: geoHints.provinceLabel,
      isTravelingLocation: !isPuntaAltaZone,
      targetLat,
      targetLon,
      smnOfficialStatus,
      isLive: false,
      source: 'Estación sin respuesta temporal',
      smnUrl: SMN_URL,
      defensaCivilPhone: '103',
      bomberosPhone: '100'
    };
  }

  // Fuse physical airport station + local target multi-model consensus
  const metarTemp = freshMetar && typeof freshMetar.temp === 'number' ? freshMetar.temp : null;
  const localModelBaseline = omMedTemp ?? metNoTemp;
  const divergenceThreshold = isPuntaAltaZone ? 2.0 : 3.2;
  const localMicroclimateDivergence =
    metarTemp !== null &&
    localModelBaseline !== null &&
    (Math.abs(metarTemp - localModelBaseline) >= divergenceThreshold || (!isPuntaAltaZone && metarDistKm > 32));

  let rawTemp: number;
  if (metarTemp !== null && localModelBaseline !== null) {
    rawTemp = localMicroclimateDivergence ? localModelBaseline : metarTemp * 0.55 + localModelBaseline * 0.45;
  } else {
    rawTemp = metarTemp ?? localModelBaseline ?? 0;
  }
  const temperature = Math.round(rawTemp);

  const metarHumidity =
    freshMetar && typeof freshMetar.temp === 'number' && typeof freshMetar.dewp === 'number'
      ? computeRelativeHumidity(freshMetar.temp, freshMetar.dewp)
      : null;
  const omMedHumidity = median(omHumidities);
  const humidity = Math.round(
    (localMicroclimateDivergence ? omMedHumidity : metarHumidity) ??
      median([omMedHumidity ?? NaN, metNoHum ?? NaN]) ??
      50
  );

  const metarWindKmh =
    freshMetar && typeof freshMetar.wspd === 'number' && Number.isFinite(freshMetar.wspd)
      ? freshMetar.wspd * 1.852
      : null;
  const omMedWind = median(omWinds);
  const windSpeed = Math.round(
    (localMicroclimateDivergence ? omMedWind : metarWindKmh) ??
      median([omMedWind ?? NaN, metNoWindKmh ?? NaN]) ??
      0
  );

  const metarGustKmh =
    freshMetar && typeof freshMetar.wgst === 'number' && Number.isFinite(freshMetar.wgst)
      ? freshMetar.wgst * 1.852
      : null;
  const omMedGust = median(omGusts);
  const windGusts = Math.round(
    (localMicroclimateDivergence ? omMedGust : metarGustKmh) ??
      Math.max(windSpeed, omMedGust ?? 0, Math.round(windSpeed * 1.25))
  );

  const windDirection = Math.round(
    (localMicroclimateDivergence ? median(omDirs) : freshMetar && typeof freshMetar.wdir === 'number' ? freshMetar.wdir : null) ??
      median(omDirs) ??
      metNoDir ??
      0
  );

  const apparentTemperature = computeSmnApparentTemp(rawTemp, humidity, windSpeed);
  const precipitation = Math.round((median(omPrecips) ?? 0) * 10) / 10;
  const rawRainProb = omMedRainProb !== null ? Math.max(0, Math.min(100, Math.round(omMedRainProb))) : null;
  const precipitationProbability =
    precipitation >= 0.2
      ? Math.max(rawRainProb ?? 0, precipitation >= 1 ? 90 : 80)
      : rawRainProb;
  const pressureHpa = Math.round(
    (freshMetar && typeof freshMetar.altim === 'number' ? freshMetar.altim : null) ??
      median(omPressures) ??
      metNoPressure ??
      1013
  );

  const sortedCodes = [...omCodes].sort((a, b) => a - b);
  const localWmo = sortedCodes.length > 0 ? sortedCodes[Math.floor(sortedCodes.length / 2)] : 0;
  const wxResult =
    freshMetar && !localMicroclimateDivergence
      ? translateMetarWx(freshMetar.wxString || '', freshMetar.clouds || [], localWmo)
      : {
          conditionText: translateWmoCode(localWmo),
          effectiveWmoCode: localWmo,
          hazards: freshMetar && metarDistKm <= 38
            ? translateMetarWx(freshMetar.wxString || '', freshMetar.clouds || [], localWmo).hazards.filter(
                (h) => h === 'tornado_funnel' || h === 'hail' || h === 'squall' || h === 'heavy_rain' || h === 'thunderstorm'
              )
            : ([] as string[])
        };

  let finalConditionText = wxResult.conditionText;
  let finalWmoCode = wxResult.effectiveWmoCode;
  if (tafHasThunderstormNow && finalWmoCode < 95 && precipitation >= 1) {
    finalConditionText = `${wxResult.conditionText} (tormenta en la zona)`;
    finalWmoCode = 95;
  }

  const evalAlert = evaluateAlertLevel({
    temperature,
    apparentTemperature,
    windSpeed,
    windGusts,
    weatherCode: finalWmoCode,
    precipitation,
    metarHazards: wxResult.hazards,
    tafHasThunderstormNow,
    tafMaxGustKmh: Math.max(tafMaxGustKmh, Math.round(omMedNext3hGust)),
    sigmetSeverity,
    sigmetText,
    smnFeedReachable: smnOfficialStatus.feedReachable,
    smnOfficialLevel: smnOfficialStatus.matched
      ? smnOfficialStatus.todayPeakLevel || smnOfficialStatus.level
      : null,
    smnOfficialHeadline: smnOfficialStatus.headline,
    smnOfficialDescription: smnOfficialStatus.description,
    locationLabel: geoHints.locationLabel,
    regionLabel: geoHints.regionLabel,
    isTravelingLocation: !isPuntaAltaZone,
    stationCode: activeStationCode
  });

  const obsTimeIso = !localMicroclimateDivergence && freshMetar?.reportTime ? freshMetar.reportTime : new Date().toISOString();
  const displayTime = formatArtTime(obsTimeIso) || formatArtTime();
  const stationReportMs = freshMetar?.reportTime ? Date.parse(freshMetar.reportTime) : NaN;
  const stationObservedAt = Number.isFinite(stationReportMs) ? formatArtTime(freshMetar!.reportTime) || undefined : undefined;
  const stationAgeMinutes = Number.isFinite(stationReportMs)
    ? Math.max(0, Math.round((Date.now() - stationReportMs) / 60_000))
    : undefined;
  const smnCheckedAt = smnOfficialStatus.checkedAtIso ? formatArtTime(smnOfficialStatus.checkedAtIso) || undefined : undefined;
  const smnIssuedAt = smnOfficialStatus.issuedAtIso ? formatArtTime(smnOfficialStatus.issuedAtIso) || undefined : undefined;

  const sourceLabel = smnOfficialStatus.matched
    ? freshMetar
      ? `Contrastado con SMN Oficial + Estación ${freshMetar.icaoId}`
      : `Contrastado con SMN Oficial · ${geoHints.locationLabel}`
    : localMicroclimateDivergence
      ? `Consenso Local ${geoHints.locationLabel}${freshMetar ? ` (Ref. SMN ${freshMetar.icaoId})` : ''}`
      : freshMetar
        ? `Estación SMN ${freshMetar.icaoId} + Multi-modelo`
        : sourcesUsed.join(' + ') || 'Consenso atmosférico en vivo';

  const report: LiveWeatherReport = {
    temperature,
    apparentTemperature,
    humidity,
    windSpeed,
    windGusts,
    windDirection,
    windDirectionText: getWindCardinal(windDirection),
    precipitation,
    precipitationProbability,
    pressureHpa,
    weatherCode: finalWmoCode,
    conditionText: finalConditionText,
    isDay: omIsDay ?? isArgentinaDaytime(),
    alertLevel: evalAlert.level,
    alertTitle: evalAlert.title,
    alertDetail: evalAlert.detail,
    recommendations: evalAlert.recommendations,
    lastUpdated: displayTime,
    observationTimeIso: obsTimeIso,
    stationObservedAt,
    stationAgeMinutes,
    smnCheckedAt,
    smnIssuedAt,
    stationId: localMicroclimateDivergence ? geoHints.locationLabel : freshMetar?.icaoId || geoHints.locationLabel,
    locationLabel: geoHints.locationLabel,
    provinceLabel: geoHints.provinceLabel,
    isTravelingLocation: !isPuntaAltaZone,
    targetLat,
    targetLon,
    sourcesUsed,
    smnOfficialStatus,
    windGustAdvisory: evaluateWindGustAdvisory(windGusts, windSpeed, geoHints.locationLabel),
    isLive: true,
    source: sourceLabel,
    smnUrl: SMN_URL,
    defensaCivilPhone: '103',
    bomberosPhone: '100'
  };

  if (reportCache.size > 40) {
    reportCache.clear();
  }
  reportCache.set(cacheKey, {
    expiresAt: Date.now() + 45 * 1000,
    data: report
  });

  return report;
}

export async function getUnifiedPuntaAltaWeather(forceRefresh = false): Promise<LiveWeatherReport> {
  return getUnifiedWeatherReport({ forceRefresh });
}

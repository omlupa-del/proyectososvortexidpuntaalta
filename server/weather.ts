/**
 * @module WEATHER_CORE (ENCAPSULATED / PROTECTED)
 * Do NOT modify this module during unrelated feature edits unless explicitly
 * requested by the user. Verified by `npm run verify:weather`.
 */
export type WeatherAlertLevel = 'verde' | 'amarilla' | 'naranja' | 'roja';

export interface LiveWeatherReport {
  temperature: number | null;
  apparentTemperature: number | null;
  humidity: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  windDirection: number;
  windDirectionText: string;
  precipitation: number;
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
  stationId?: string;
  sourcesUsed?: string[];
  isLive: boolean;
  source: string;
  smnUrl: string;
  defensaCivilPhone: string;
  bomberosPhone: string;
}

interface MetarRow {
  icaoId?: string;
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

// Urban-coastal Punta Alta center (hits coastal grid cell instead of inland Bahía Blanca highway cell)
const PUNTA_ALTA_LAT = -38.885;
const PUNTA_ALTA_LON = -62.0736;
const SMN_URL = 'https://www.smn.gob.ar/alertas';

let cachedReport: { expiresAt: number; data: LiveWeatherReport } | null = null;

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

function isBuenosAiresDaytime(): boolean {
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
      return 'Niebla / neblina costera';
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
  if (/\+RA|\+SHRA/.test(wx)) hazards.push('heavy_rain');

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

  // Derive sky cover from METAR cloud layers if no precip/storm wxString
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

function pointNearPolygon(lat: number, lon: number, coords?: Array<{ lat: number; lon: number }>): boolean {
  if (!Array.isArray(coords) || coords.length < 3) return false;
  let minLat = 90;
  let maxLat = -90;
  let minLon = 180;
  let maxLon = -180;
  for (const pt of coords) {
    if (!Number.isFinite(pt.lat) || !Number.isFinite(pt.lon)) continue;
    minLat = Math.min(minLat, pt.lat);
    maxLat = Math.max(maxLat, pt.lat);
    minLon = Math.min(minLon, pt.lon);
    maxLon = Math.max(maxLon, pt.lon);
  }
  const marginDeg = 0.65; // ~70 km coastal buffer for Punta Alta / Bahía Blanca
  return (
    lat >= minLat - marginDeg &&
    lat <= maxLat + marginDeg &&
    lon >= minLon - marginDeg &&
    lon <= maxLon + marginDeg
  );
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
    sigmetText
  } = params;

  const effectivePeakGust = Math.max(windGusts, tafMaxGustKmh);
  const hasExtremeMetar =
    metarHazards.includes('tornado_funnel') ||
    metarHazards.includes('hail') ||
    metarHazards.includes('squall');
  const hasMetarStorm =
    metarHazards.includes('thunderstorm') || metarHazards.includes('nearby_thunderstorm');

  // 1. ROJA: Extreme wind >= 100 gusts or >= 75 sustained, hail/squall/tornado, diluvio >= 50mm, or extreme SIGMET
  if (
    effectivePeakGust >= 100 ||
    windSpeed >= 75 ||
    weatherCode === 96 ||
    weatherCode === 99 ||
    precipitation >= 50 ||
    hasExtremeMetar ||
    sigmetSeverity === 'extreme'
  ) {
    return {
      level: 'roja',
      title: '🔴 ALERTA ROJA · FENÓMENO METEOROLÓGICO EXTREMO',
      detail: `Condición severa detectada en la región (${Math.round(windSpeed)} km/h de viento, ráfagas de hasta ${Math.round(effectivePeakGust)} km/h${sigmetText ? `, aviso aéreo activo: ${sigmetText}` : ''}). Alto riesgo de caída de cables, árboles y daños en Punta Alta y Pehuen Co.`,
      recommendations: [
        'Permanecé a resguardo en una construcción sólida y lejos de ventanas.',
        'Desconectá artefactos eléctricos sensibles y tené linterna cargada.',
        'Evitá circular en auto o moto; no cruces calles anegadas ni cables caídos.',
        'Ante riesgo o emergencia comunicáte de inmediato al 103 (Defensa Civil) o 100 (Bomberos).'
      ]
    };
  }

  // 2. NARANJA: Very strong winds/gusts >= 85, heavy rain >= 30mm, storm + >= 60 km/h gusts, or overlapping convective SIGMET
  if (
    effectivePeakGust >= 85 ||
    windSpeed >= 58 ||
    precipitation >= 30 ||
    ((hasMetarStorm || weatherCode === 95) && effectivePeakGust >= 60) ||
    metarHazards.includes('heavy_rain') ||
    sigmetSeverity === 'convective'
  ) {
    return {
      level: 'naranja',
      title: '🟠 ALERTA NARANJA · TORMENTAS FUERTES O VIENTOS INTENSOS',
      detail: `Se registran vientos de ${Math.round(windSpeed)} km/h (ráfagas de ${Math.round(effectivePeakGust)} km/h)${hasMetarStorm ? ' y tormenta eléctrica activa en estación SAZB' : ''}${sigmetText ? ` (${sigmetText})` : ''}. Seguí el parte oficial del SMN.`,
      recommendations: [
        'Asegurá chapas, macetas, toldos y objetos sueltos en patios o balcones.',
        'Mantenete alejado de árboles grandes, carteles y tendido eléctrico.',
        'Evitá actividades al aire libre o en la costa hasta que mejoren las ráfagas.',
        'Defensa Civil (103) y Bomberos (100) en guardia preventiva.'
      ]
    };
  }

  // 3. AMARILLA: Only trigger when genuine SMN-grade convective/wind/rain/thermal risk exists
  // (avoid false alarms from isolated/dry distant CB or calm 0mm METAR remarks)
  const extremeThermal = apparentTemperature >= 40 || temperature <= -2;
  const activeStormWithImpact =
    (hasMetarStorm || weatherCode === 95 || tafHasThunderstormNow) &&
    (precipitation >= 3 || effectivePeakGust >= 58 || metarHazards.includes('heavy_rain'));

  if (
    activeStormWithImpact ||
    (windSpeed >= 38 && effectivePeakGust >= 65) ||
    effectivePeakGust >= 70 ||
    weatherCode === 65 ||
    weatherCode === 82 ||
    precipitation >= 15 ||
    extremeThermal
  ) {
    return {
      level: 'amarilla',
      title: activeStormWithImpact
        ? '🟡 ALERTA AMARILLA · TORMENTA ELÉCTRICA EN LA REGIÓN'
        : extremeThermal
          ? '🟡 ALERTA AMARILLA · TEMPERATURA EXTREMA'
          : '🟡 ALERTA AMARILLA · RÁFAGAS O LLUVIAS INTENSAS',
      detail: activeStormWithImpact
        ? `Condiciones de tormenta activa con precipitación (${precipitation} mm) o ráfagas de ${Math.round(effectivePeakGust)} km/h (viento sostenido ${Math.round(windSpeed)} km/h). Verificá smn.gob.ar/alertas.`
        : extremeThermal
          ? `Sensación térmica de ${Math.round(apparentTemperature)}°C (temperatura real ${Math.round(temperature)}°C). Extremá cuidados de hidratación o abrigo.`
          : `Viento sostenido de ${Math.round(windSpeed)} km/h con ráfagas de ${Math.round(effectivePeakGust)} km/h${precipitation > 0 ? ` y ${precipitation} mm de lluvia` : ''}.`,
      recommendations: [
        'Si escuchás truenos o ves actividad eléctrica, evitá espacios abiertos, piletas y playas.',
        'Circulá con precaución en accesos y rutas de Coronel Rosales.',
        'Confirmá la vigencia oficial del aviso en smn.gob.ar/alertas.'
      ]
    };
  }

  // 4. VERDE: Normal stable conditions
  return {
    level: 'verde',
    title: '🟢 ALERTA VERDE · CONDICIONES METEOROLÓGICAS ESTABLES',
    detail: `Sin fenómenos severos activos en Punta Alta, Puerto Belgrano y Pehuen Co. Viento de ${Math.round(windSpeed)} km/h (ráfagas ${Math.round(windGusts)} km/h).`,
    recommendations: [
      'Condiciones dentro de parámetros habituales para el Sudoeste Bonaerense.',
      'Línea 103 (Defensa Civil Punta Alta) disponible las 24 horas ante cualquier contingencia.',
      'SAME 107 y Hospital Municipal Eva Perón con guardia médica abierta.'
    ]
  };
}

export async function getUnifiedPuntaAltaWeather(forceRefresh = false): Promise<LiveWeatherReport> {
  if (!forceRefresh && cachedReport && Date.now() < cachedReport.expiresAt) {
    return cachedReport.data;
  }

  const metarUrl = 'https://aviationweather.gov/api/data/metar?ids=SAZB&format=json';
  const tafUrl = 'https://aviationweather.gov/api/data/taf?ids=SAZB&format=json';
  const sigmetUrl = 'https://aviationweather.gov/api/data/isigmet?format=json';
  const buildOpenMeteoUrl = (model: string) =>
    `https://api.open-meteo.com/v1/forecast?latitude=${PUNTA_ALTA_LAT}&longitude=${PUNTA_ALTA_LON}` +
    `&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl` +
    `&hourly=wind_gusts_10m,precipitation_probability,weather_code&forecast_hours=4` +
    `&models=${model}&timezone=America%2FArgentina%2FBuenos_Aires`;
  const metNoUrl =
    `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${PUNTA_ALTA_LAT}&lon=${PUNTA_ALTA_LON}`;

  const [metarRes, tafRes, sigmetRes, omBestRes, omIconRes, omGfsRes, metNoRes] = await Promise.allSettled([
    fetch(metarUrl, { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(tafUrl, { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(sigmetUrl, { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(buildOpenMeteoUrl('best_match'), { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(buildOpenMeteoUrl('icon_seamless'), { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(buildOpenMeteoUrl('gfs_seamless'), { signal: AbortSignal.timeout(5500) }).then((r) => (r.ok ? r.json() : null)),
    fetch(metNoUrl, {
      headers: { 'User-Agent': 'VortexID-PuntaAlta/2.0 (omlupa@gmail.com)' },
      signal: AbortSignal.timeout(5500)
    }).then((r) => (r.ok ? r.json() : null))
  ]);

  const sourcesUsed: string[] = [];

  // 1. Parse METAR SAZB (Physical SMN Station at Espora, 18km from Punta Alta; must be <= 75 min old)
  let freshMetar: MetarRow | null = null;
  if (metarRes.status === 'fulfilled' && Array.isArray(metarRes.value) && metarRes.value.length > 0) {
    const candidate = metarRes.value[0] as MetarRow;
    const obsMs =
      typeof candidate.obsTime === 'number'
        ? candidate.obsTime * 1000
        : candidate.reportTime
          ? Date.parse(candidate.reportTime)
          : NaN;
    const ageMinutes = Number.isFinite(obsMs) ? (Date.now() - obsMs) / 60000 : 999;
    if (ageMinutes >= -15 && ageMinutes <= 75 && typeof candidate.temp === 'number' && Number.isFinite(candidate.temp)) {
      freshMetar = candidate;
      sourcesUsed.push('Estación SMN SAZB (METAR)');
    }
  }

  // 2. Parse TAF SAZB (Official SMN Forecaster Aerodrome Forecast)
  let tafHasThunderstormNow = false;
  let tafMaxGustKmh = 0;
  if (tafRes.status === 'fulfilled' && Array.isArray(tafRes.value) && tafRes.value.length > 0) {
    const taf = tafRes.value[0] as TafRow;
    const nowSec = Math.floor(Date.now() / 1000);
    if (Array.isArray(taf.fcsts)) {
      sourcesUsed.push('Pronóstico SMN TAF SAZB');
      for (const slice of taf.fcsts) {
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

  // 3. Parse International SIGMET (SAEF Ezeiza FIR covering Punta Alta / Bahía Blanca)
  let sigmetSeverity: 'none' | 'convective' | 'extreme' = 'none';
  let sigmetText = '';
  if (sigmetRes.status === 'fulfilled' && Array.isArray(sigmetRes.value)) {
    const nowSec = Math.floor(Date.now() / 1000);
    for (const s of sigmetRes.value as SigmetRow[]) {
      if (s.firId !== 'SAEF') continue;
      if (s.validTimeTo && nowSec > s.validTimeTo) continue;
      if (!pointNearPolygon(PUNTA_ALTA_LAT, PUNTA_ALTA_LON, s.coords)) continue;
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
        sourcesUsed.push('SIGMET Aeronáutico SAEF');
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
  let omMaxNext3hGust = 0;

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
        for (const g of hourlyGusts.slice(0, 3)) {
          if (typeof g === 'number' && Number.isFinite(g)) {
            omMaxNext3hGust = Math.max(omMaxNext3hGust, g);
          }
        }
      }
    }
  }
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

  // If ALL external sources failed, return honest offline state (never fake 20°C!)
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
      pressureHpa: null,
      weatherCode: 0,
      conditionText: 'Sin conexión con estación meteorológica',
      isDay: isBuenosAiresDaytime(),
      alertLevel: 'verde',
      alertTitle: 'SIN CONEXIÓN METEOROLÓGICA EN VIVO',
      alertDetail:
        'No se pudo obtener una lectura real desde la estación meteorológica en este momento. Verificá tu conexión o consultá el sitio oficial del SMN.',
      recommendations: [
        'Presioná "Actualizar" cuando recuperes señal de datos.',
        'Ante tormentas o vientos fuertes podés verificar directamente en smn.gob.ar/alertas.'
      ],
      lastUpdated: formatArtTime() || 'Sin señal',
      isLive: false,
      source: 'Estación sin respuesta temporal',
      smnUrl: SMN_URL,
      defensaCivilPhone: '103',
      bomberosPhone: '100'
    };
  }

  // Fuse physical station (Espora SAZB, 18 km inland) + coastal Punta Alta multi-model consensus.
  // When a coastal sea breeze cools Punta Alta by >= 2°C relative to inland Espora, trust Punta Alta's coastal grid.
  const metarTemp = freshMetar && typeof freshMetar.temp === 'number' ? freshMetar.temp : null;
  const coastalBaseline = omMedTemp ?? metNoTemp;
  const seaBreezeDivergence =
    metarTemp !== null && coastalBaseline !== null && Math.abs(metarTemp - coastalBaseline) >= 2.0;

  let rawTemp: number;
  if (metarTemp !== null && coastalBaseline !== null) {
    rawTemp = seaBreezeDivergence ? coastalBaseline : metarTemp * 0.55 + coastalBaseline * 0.45;
  } else {
    rawTemp = metarTemp ?? coastalBaseline ?? 0;
  }
  const temperature = Math.round(rawTemp);

  const metarHumidity =
    freshMetar && typeof freshMetar.temp === 'number' && typeof freshMetar.dewp === 'number'
      ? computeRelativeHumidity(freshMetar.temp, freshMetar.dewp)
      : null;
  const omMedHumidity = median(omHumidities);
  const humidity = Math.round(
    (seaBreezeDivergence ? omMedHumidity : metarHumidity) ??
      median([omMedHumidity ?? NaN, metNoHum ?? NaN]) ??
      50
  );

  const metarWindKmh =
    freshMetar && typeof freshMetar.wspd === 'number' && Number.isFinite(freshMetar.wspd)
      ? freshMetar.wspd * 1.852
      : null;
  const omMedWind = median(omWinds);
  const windSpeed = Math.round(
    (seaBreezeDivergence ? omMedWind : metarWindKmh) ??
      median([omMedWind ?? NaN, metNoWindKmh ?? NaN]) ??
      0
  );

  const metarGustKmh =
    freshMetar && typeof freshMetar.wgst === 'number' && Number.isFinite(freshMetar.wgst)
      ? freshMetar.wgst * 1.852
      : null;
  const omMedGust = median(omGusts);
  const windGusts = Math.round(
    (seaBreezeDivergence ? omMedGust : metarGustKmh) ??
      Math.max(windSpeed, omMedGust ?? 0, Math.round(windSpeed * 1.25))
  );

  const windDirection = Math.round(
    (seaBreezeDivergence ? median(omDirs) : freshMetar && typeof freshMetar.wdir === 'number' ? freshMetar.wdir : null) ??
      median(omDirs) ??
      metNoDir ??
      0
  );

  const apparentTemperature = computeSmnApparentTemp(rawTemp, humidity, windSpeed);

  const precipitation = Math.round((median(omPrecips) ?? 0) * 10) / 10;
  const pressureHpa = Math.round(
    (freshMetar && typeof freshMetar.altim === 'number' ? freshMetar.altim : null) ??
      median(omPressures) ??
      metNoPressure ??
      1013
  );

  // Median sky code across Punta Alta models (avoid letting 1 model's drizzle override clear/partly cloudy unless shared)
  const sortedCodes = [...omCodes].sort((a, b) => a - b);
  const localWmo = sortedCodes.length > 0 ? sortedCodes[Math.floor(sortedCodes.length / 2)] : 0;
  const wxResult =
    freshMetar && !seaBreezeDivergence
      ? translateMetarWx(freshMetar.wxString || '', freshMetar.clouds || [], localWmo)
      : {
          conditionText: translateWmoCode(localWmo),
          effectiveWmoCode: localWmo,
          hazards: freshMetar
            ? translateMetarWx(freshMetar.wxString || '', freshMetar.clouds || [], localWmo).hazards.filter(
                (h) => h === 'tornado_funnel' || h === 'hail' || h === 'squall' || h === 'heavy_rain'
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
    tafMaxGustKmh: Math.max(tafMaxGustKmh, Math.round(omMaxNext3hGust)),
    sigmetSeverity,
    sigmetText
  });

  const obsTimeIso = !seaBreezeDivergence && freshMetar?.reportTime ? freshMetar.reportTime : new Date().toISOString();
  const displayTime = formatArtTime(obsTimeIso) || formatArtTime();

  const sourceLabel = seaBreezeDivergence
    ? `Consenso Costero Punta Alta (Ref. SMN SAZB)`
    : freshMetar
      ? `Estación SMN SAZB (Espora) + Multi-modelo`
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
    pressureHpa,
    weatherCode: finalWmoCode,
    conditionText: finalConditionText,
    isDay: omIsDay ?? isBuenosAiresDaytime(),
    alertLevel: evalAlert.level,
    alertTitle: evalAlert.title,
    alertDetail: evalAlert.detail,
    recommendations: evalAlert.recommendations,
    lastUpdated: displayTime,
    observationTimeIso: obsTimeIso,
    stationId: seaBreezeDivergence ? 'Punta Alta' : freshMetar ? 'SAZB' : undefined,
    sourcesUsed,
    isLive: true,
    source: sourceLabel,
    smnUrl: SMN_URL,
    defensaCivilPhone: '103',
    bomberosPhone: '100'
  };

  cachedReport = {
    expiresAt: Date.now() + 3 * 60 * 1000,
    data: report
  };

  return report;
}

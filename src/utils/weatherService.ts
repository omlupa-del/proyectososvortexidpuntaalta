/**
 * @module WEATHER_CORE (ENCAPSULATED / PROTECTED)
 * Do NOT modify this module during unrelated feature edits unless explicitly
 * requested by the user. Verified by `npm run verify:weather`.
 *
 * Live Meteorological & Severe Weather Alert Service for Punta Alta,
 * Puerto Belgrano & Coronel Rosales (Pehuen Co).
 *
 * Uses unified server-side sensor fusion (/api/weather/punta-alta):
 *   1. Physical SMN station METAR SAZB (Comandante Espora, 18 km) for real thermometer, dewpoint, wind & storm wxString
 *   2. Official SMN TAF SAZB & SAEF SIGMETs for thunderstorm / hail / squall detection
 *   3. Multi-model Open-Meteo consensus (ECMWF + ICON + GFS median) & MET Norway
 *
 * Falls back to browser multi-model Open-Meteo consensus only if backend is unreachable.
 * Never fabricates a fake 20°C reading when offline.
 */

export interface LiveWeatherReport {
  temperature: number | null;
  apparentTemperature: number | null;
  humidity: number | null;
  windSpeed: number | null;
  windGusts: number | null;
  windDirection: number;
  windDirectionText: string;
  precipitation: number;
  pressureHpa?: number | null;
  weatherCode: number;
  conditionText: string;
  isDay: boolean;
  alertLevel: 'verde' | 'amarilla' | 'naranja' | 'roja';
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

const STORAGE_KEY_WEATHER = 'vortex_weather_cache_v6';
const STORAGE_KEY_ADMIN_ALERT = 'vortex_admin_weather_alert_v1';
const SMN_URL = 'https://www.smn.gob.ar/alertas';

function median(values: number[]): number | null {
  const valid = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  return valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

function translateWmoCode(code: number): string {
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

function getWindCardinal(deg: number): string {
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

function evaluateClientFallbackAlert(
  temperature: number,
  apparentTemperature: number,
  windSpeed: number,
  windGusts: number,
  weatherCode: number,
  precipitation: number
): {
  level: 'verde' | 'amarilla' | 'naranja' | 'roja';
  title: string;
  detail: string;
  recommendations: string[];
} {
  if (windGusts >= 100 || windSpeed >= 75 || weatherCode === 96 || weatherCode === 99 || precipitation >= 50) {
    return {
      level: 'roja',
      title: '🔴 ALERTA ROJA · FENÓMENO METEOROLÓGICO EXTREMO',
      detail: `Viento sostenido de ${Math.round(windSpeed)} km/h y ráfagas de ${Math.round(windGusts)} km/h. Riesgo alto de caída de postes, árboles y daños en Punta Alta y Pehuen Co.`,
      recommendations: [
        'Permanecé a resguardo en construcciones sólidas. No salgas a la vía pública.',
        'Desconectá artefactos eléctricos y cerrá persianas y ventanas.',
        'Evitá circular en auto o moto; no cruces calles anegadas.',
        'Ante riesgo comunicate al 103 (Defensa Civil) o 100 (Bomberos).'
      ]
    };
  }

  if (
    windGusts >= 85 ||
    windSpeed >= 58 ||
    precipitation >= 30 ||
    (weatherCode === 95 && windGusts >= 60)
  ) {
    return {
      level: 'naranja',
      title: '🟠 ALERTA NARANJA · TORMENTAS FUERTES O VIENTOS INTENSOS',
      detail: `Viento sostenido de ${Math.round(windSpeed)} km/h con ráfagas de ${Math.round(windGusts)} km/h en Punta Alta y zona costera.`,
      recommendations: [
        'Asegurá chapas, macetas, carteles y objetos sueltos.',
        'Mantenete alejado de árboles frondosos y cables caídos.',
        'Línea 103 (Defensa Civil) y 100 (Bomberos) en guardia activa.'
      ]
    };
  }

  const extremeThermal = apparentTemperature >= 40 || temperature <= -2;
  if (
    (windSpeed >= 38 && windGusts >= 65) ||
    windGusts >= 70 ||
    weatherCode === 95 ||
    weatherCode === 65 ||
    weatherCode === 82 ||
    precipitation >= 15 ||
    extremeThermal
  ) {
    return {
      level: 'amarilla',
      title:
        weatherCode === 95
          ? '🟡 ALERTA AMARILLA · TORMENTA ELÉCTRICA EN LA REGIÓN'
          : extremeThermal
            ? '🟡 ALERTA AMARILLA · TEMPERATURA EXTREMA'
            : '🟡 ALERTA AMARILLA · RÁFAGAS O LLUVIAS INTENSAS',
      detail: `Viento de ${Math.round(windSpeed)} km/h con ráfagas de ${Math.round(windGusts)} km/h${precipitation > 0 ? ` y precipitación de ${precipitation} mm` : ''}. Confirmá el mapa del SMN.`,
      recommendations: [
        'Circulá con precaución en accesos y rutas de Coronel Rosales.',
        'Evitá estacionar vehículos bajo ramas grandes o postes.',
        'Confirmá alertas vigentes en smn.gob.ar/alertas.'
      ]
    };
  }

  return {
    level: 'verde',
    title: '🟢 ALERTA VERDE · CONDICIONES METEOROLÓGICAS ESTABLES',
    detail: `Sin fenómenos severos activos en Punta Alta, Puerto Belgrano y Pehuen Co. Viento de ${Math.round(windSpeed)} km/h (ráfagas ${Math.round(windGusts)} km/h).`,
    recommendations: [
      'Condiciones normales según umbral del SMN para el Sudoeste Bonaerense.',
      'Línea 103 (Defensa Civil Punta Alta) disponible las 24 horas.',
      'SAME 107 y Hospital Municipal Eva Perón con guardia médica abierta.'
    ]
  };
}

function buildOfflineReport(): LiveWeatherReport {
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
    isDay: true,
    alertLevel: 'verde',
    alertTitle: 'SIN CONEXIÓN METEOROLÓGICA EN VIVO',
    alertDetail:
      'No se pudo obtener una lectura actualizada en este momento. Verificá tu conexión o consultá el Servicio Meteorológico Nacional.',
    recommendations: [
      'Tocá "Actualizar" para reintentar la lectura de la estación SAZB.',
      'Consultá alertas oficiales directamente en smn.gob.ar/alertas.'
    ],
    lastUpdated: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }),
    isLive: false,
    source: 'Estación sin respuesta temporal',
    smnUrl: SMN_URL,
    defensaCivilPhone: '103',
    bomberosPhone: '100'
  };
}

async function fetchDirectOpenMeteoConsensus(): Promise<LiveWeatherReport | null> {
  try {
    const buildUrl = (model: string) =>
      'https://api.open-meteo.com/v1/forecast?latitude=-38.885&longitude=-62.0736' +
      '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,pressure_msl' +
      `&models=${model}&timezone=America%2FArgentina%2FBuenos_Aires`;

    const settled = await Promise.allSettled(
      ['best_match', 'icon_seamless', 'gfs_seamless'].map((m) =>
        fetch(buildUrl(m), { signal: AbortSignal.timeout(7000) }).then((r) => (r.ok ? r.json() : null))
      )
    );

    const temps: number[] = [];
    const apparents: number[] = [];
    const humidities: number[] = [];
    const winds: number[] = [];
    const gusts: number[] = [];
    const precips: number[] = [];
    const pressures: number[] = [];
    const codes: number[] = [];
    const dirs: number[] = [];
    let isDay: boolean | null = null;

    for (const res of settled) {
      if (res.status !== 'fulfilled' || !res.value) continue;
      const rows = Array.isArray(res.value) ? res.value : [res.value];
      for (const row of rows) {
        const cur = row?.current;
        if (!cur) continue;
        if (typeof cur.temperature_2m === 'number') temps.push(cur.temperature_2m);
        if (typeof cur.apparent_temperature === 'number') apparents.push(cur.apparent_temperature);
        if (typeof cur.relative_humidity_2m === 'number') humidities.push(cur.relative_humidity_2m);
        if (typeof cur.wind_speed_10m === 'number') winds.push(cur.wind_speed_10m);
        if (typeof cur.wind_gusts_10m === 'number') gusts.push(cur.wind_gusts_10m);
        if (typeof cur.precipitation === 'number') precips.push(cur.precipitation);
        if (typeof cur.pressure_msl === 'number') pressures.push(cur.pressure_msl);
        if (typeof cur.weather_code === 'number') codes.push(cur.weather_code);
        if (typeof cur.wind_direction_10m === 'number') dirs.push(cur.wind_direction_10m);
        if (isDay === null && typeof cur.is_day === 'number') isDay = cur.is_day === 1;
      }
    }

    const medTemp = median(temps);
    if (medTemp === null) return null;

    const temperature = Math.round(medTemp);
    const apparentTemperature = Math.round(median(apparents) ?? temperature);
    const humidity = Math.round(median(humidities) ?? 50);
    const windSpeed = Math.round(median(winds) ?? 0);
    const windGusts = Math.round(median(gusts) ?? windSpeed);
    const windDirection = Math.round(median(dirs) ?? 0);
    const precipitation = Math.round((median(precips) ?? 0) * 10) / 10;
    const pressureHpa = Math.round(median(pressures) ?? 1013);
    const sortedCodes = [...codes].sort((a, b) => a - b);
    const weatherCode = sortedCodes.length > 0 ? sortedCodes[Math.floor(sortedCodes.length / 2)] : 0;
    const evalAlert = evaluateClientFallbackAlert(
      temperature,
      apparentTemperature,
      windSpeed,
      windGusts,
      weatherCode,
      precipitation
    );

    return {
      temperature,
      apparentTemperature,
      humidity,
      windSpeed,
      windGusts,
      windDirection,
      windDirectionText: getWindCardinal(windDirection),
      precipitation,
      pressureHpa,
      weatherCode,
      conditionText: translateWmoCode(weatherCode),
      isDay: isDay ?? true,
      alertLevel: evalAlert.level,
      alertTitle: evalAlert.title,
      alertDetail: evalAlert.detail,
      recommendations: evalAlert.recommendations,
      lastUpdated: new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }),
      isLive: true,
      source: 'Consenso Multi-Modelo Punta Alta (ECMWF/ICON/GFS)',
      smnUrl: SMN_URL,
      defensaCivilPhone: '103',
      bomberosPhone: '100'
    };
  } catch {
    return null;
  }
}

/**
 * Fetch real-time fused meteorological observations for Punta Alta
 */
export async function getLiveWeatherReport(forceRefresh = false): Promise<LiveWeatherReport> {
  // Check client cache first if recent (< 3 minutes) and genuinely live
  let liveReport: LiveWeatherReport | null = null;
  if (!forceRefresh) {
    try {
      const cached = localStorage.getItem(STORAGE_KEY_WEATHER);
      if (cached) {
        const parsed = JSON.parse(cached) as LiveWeatherReport & { _timestamp?: number };
        const ageMs = Date.now() - (parsed._timestamp || 0);
        if (parsed.isLive && parsed.temperature !== null && ageMs < 3 * 60 * 1000) {
          liveReport = parsed;
        }
      }
    } catch {}
  }

  // 1. Primary: Unified backend fusion (SMN METAR SAZB physical station + TAF + SIGMET + Open-Meteo + MET Norway)
  if (!liveReport) {
    try {
      const endpoint = `/api/weather/punta-alta${forceRefresh ? '?force=1' : ''}`;
      const res = await fetch(endpoint, { cache: 'no-store', signal: AbortSignal.timeout(7500) });
      if (res.ok) {
        const payload = (await res.json()) as { success?: boolean; report?: LiveWeatherReport };
        if (payload?.success && payload.report && payload.report.isLive) {
          liveReport = payload.report;
        }
      }
    } catch {
      // Backend unavailable -> fallback directly below
    }
  }

  // 2. Fallback: Direct browser multi-model consensus (ECMWF + ICON + GFS)
  if (!liveReport) {
    liveReport = await fetchDirectOpenMeteoConsensus();
  }

  // 3. Persist successful live reading
  if (liveReport && liveReport.isLive) {
    try {
      localStorage.setItem(
        STORAGE_KEY_WEATHER,
        JSON.stringify({ ...liveReport, _timestamp: Date.now() })
      );
    } catch {}
  }

  // 4. If completely offline, try last valid real reading within 45 min before returning honest offline state
  if (!liveReport) {
    try {
      const cached = localStorage.getItem(STORAGE_KEY_WEATHER);
      if (cached) {
        const parsed = JSON.parse(cached) as LiveWeatherReport & { _timestamp?: number };
        const ageMin = Math.round((Date.now() - (parsed._timestamp || 0)) / 60000);
        if (parsed.isLive && parsed.temperature !== null && ageMin <= 45) {
          liveReport = {
            ...parsed,
            isLive: false,
            source: `${parsed.source} (último dato real hace ${ageMin} min)`
          };
        }
      }
    } catch {}
  }

  const baseReport = liveReport || buildOfflineReport();

  // Check admin manual alert override (preserve real live temperature/wind/humidity; overlay alert fields only!)
  try {
    const adminRaw = localStorage.getItem(STORAGE_KEY_ADMIN_ALERT);
    if (adminRaw) {
      const adminData = JSON.parse(adminRaw) as Partial<LiveWeatherReport> & { active?: boolean };
      if (adminData && adminData.active) {
        return {
          ...baseReport,
          alertLevel: adminData.alertLevel || baseReport.alertLevel,
          alertTitle: adminData.alertTitle || baseReport.alertTitle,
          alertDetail: adminData.alertDetail || baseReport.alertDetail,
          recommendations:
            Array.isArray(adminData.recommendations) && adminData.recommendations.length > 0
              ? adminData.recommendations
              : baseReport.recommendations,
          isLive: true,
          source: 'Comunicado Oficial Defensa Civil Coronel Rosales'
        };
      }
    }
  } catch {}

  return baseReport;
}

/**
 * Set or clear an administrative manual weather alert override
 */
export function setAdminWeatherOverride(alert: Partial<LiveWeatherReport> | null): void {
  try {
    if (!alert) {
      localStorage.removeItem(STORAGE_KEY_ADMIN_ALERT);
    } else {
      localStorage.setItem(
        STORAGE_KEY_ADMIN_ALERT,
        JSON.stringify({ ...alert, active: true, _timestamp: Date.now() })
      );
    }
    window.dispatchEvent(new CustomEvent('vortex_weather_updated'));
  } catch {}
}

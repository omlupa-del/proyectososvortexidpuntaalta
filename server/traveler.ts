/**
 * Shared Nationwide Traveler Geocoding & Nearby Emergency Services Engine
 * Used by both Express (`server.ts`) and Netlify Functions (`netlify/functions/traveler.ts`).
 */

export type TravelerCategory = 'hospital' | 'pharmacy' | 'police' | 'fuel';

export interface TravelerServiceItem {
  id: string;
  name: string;
  address: string;
  locality: string;
  lat: number;
  lng: number;
  distMeters: number;
  distKm: number;
}

export interface TravelerPlacePayload {
  displayLabel: string;
  searchLocality: string;
  locality: string;
  state: string;
  road: string;
}

const NOMINATIM_HEADERS = {
  'User-Agent': 'VortexID-EmergencyApp/1.0 (contact@vortexid.org)',
  Accept: 'application/json'
};

const travelerCache = new Map<string, { expiresAt: number; data: unknown }>();
const TRAVELER_CACHE_TTL_MS = 10 * 60 * 1000;

function getCache<T>(key: string): T | null {
  const entry = travelerCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    travelerCache.delete(key);
    return null;
  }
  return entry.data as T;
}

function setCache(key: string, data: unknown): void {
  travelerCache.set(key, { expiresAt: Date.now() + TRAVELER_CACHE_TTL_MS, data });
  if (travelerCache.size > 400) {
    const oldest = travelerCache.keys().next().value;
    if (oldest) travelerCache.delete(oldest);
  }
}

export function haversineMetersServer(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

const ARG_PROVINCE_ALIASES: Array<{ aliases: string[]; canonical: string }> = [
  { aliases: ['ciudad autonoma de buenos aires', 'capital federal', 'caba'], canonical: 'Ciudad Autónoma de Buenos Aires' },
  { aliases: ['tierra del fuego antartida e islas del atlantico sur', 'tierra del fuego', 'tdf'], canonical: 'Tierra del Fuego' },
  { aliases: ['santiago del estero', 'sgo del estero', 'stgo del estero'], canonical: 'Santiago del Estero' },
  { aliases: ['buenos aires', 'pcia de bs as', 'prov de bs as', 'bs as', 'bsas', 'pba'], canonical: 'Buenos Aires' },
  { aliases: ['entre rios'], canonical: 'Entre Ríos' },
  { aliases: ['santa cruz'], canonical: 'Santa Cruz' },
  { aliases: ['santa fe'], canonical: 'Santa Fe' },
  { aliases: ['rio negro'], canonical: 'Río Negro' },
  { aliases: ['la pampa'], canonical: 'La Pampa' },
  { aliases: ['la rioja'], canonical: 'La Rioja' },
  { aliases: ['san juan'], canonical: 'San Juan' },
  { aliases: ['san luis'], canonical: 'San Luis' },
  { aliases: ['corrientes'], canonical: 'Corrientes' },
  { aliases: ['catamarca'], canonical: 'Catamarca' },
  { aliases: ['misiones'], canonical: 'Misiones' },
  { aliases: ['tucuman'], canonical: 'Tucumán' },
  { aliases: ['cordoba'], canonical: 'Córdoba' },
  { aliases: ['mendoza'], canonical: 'Mendoza' },
  { aliases: ['neuquen'], canonical: 'Neuquén' },
  { aliases: ['formosa'], canonical: 'Formosa' },
  { aliases: ['chubut'], canonical: 'Chubut' },
  { aliases: ['chaco'], canonical: 'Chaco' },
  { aliases: ['salta'], canonical: 'Salta' },
  { aliases: ['jujuy'], canonical: 'Jujuy' }
];

const LOCALITY_SHORTHAND_ALIASES: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\bbariloche\b/g, replacement: 'san carlos de bariloche' },
  { pattern: /\bgesell\b/g, replacement: 'villa gesell' },
  { pattern: /\bpehuenco\b|\bpehuen co\b/g, replacement: 'pehuen co' },
  { pattern: /\bpuerto iguazu\b|\biguazu\b/g, replacement: 'puerto iguazu' },
  { pattern: /\bmarpla\b|\bmdq\b/g, replacement: 'mar del plata' },
  { pattern: /\bcaba\b|\bcapital federal\b/g, replacement: 'ciudad autonoma de buenos aires' },
  { pattern: /\bguer aike\b/g, replacement: 'guer aike' }
];

function normalizeTravelerText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-/·;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripAdminPlaceLabel(raw: string): string {
  const trimmed = String(raw || '').trim();
  if (/^ciudad\s+aut[oó]noma\b/i.test(trimmed)) return trimmed;
  return trimmed
    .replace(/^(?:L[ií]mite\s+de\s+)?(?:Ejido\s+de\s+)?(?:Municipio|Municipalidad|Departamento|Partido|Ciudad|Comuna|Provincia)(?:\s+de|\s+del)?\s+/i, '')
    .replace(/^(?:L[ií]mite\s+de\s+)?Ejido(?:\s+de|\s+del)?\s+/i, '')
    .trim();
}

function parseLocalityAndProvince(rawQuery: string): {
  locality: string;
  province: string;
  normalizedLocality: string;
  normalizedProvince: string;
  hasStreetNumber: boolean;
} {
  const cleaned = String(rawQuery || '')
    .replace(/\s*[,;/·]\s*/g, ', ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const hasStreetNumber = /\b\d{1,5}\b/.test(cleaned) && !/\b(9 de julio|25 de mayo|3 de febrero|12 de octubre|11 de septiembre|1 de mayo)\b/i.test(cleaned);

  const matchProvinceFromText = (text: string): { canonical: string; matchedAlias: string } | null => {
    const n = normalizeTravelerText(text).replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
    for (const entry of ARG_PROVINCE_ALIASES) {
      for (const alias of entry.aliases) {
        if (n === alias || new RegExp(`\\b${alias}\\b$`).test(n)) {
          return { canonical: entry.canonical, matchedAlias: alias };
        }
      }
    }
    return null;
  };

  let rawLoc = cleaned;
  let province = '';

  const parts = cleaned
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p && !/^argentina$/i.test(p));

  if (parts.length >= 2) {
    const lastPart = parts[parts.length - 1];
    const provMatch = matchProvinceFromText(lastPart);
    if (provMatch) {
      province = provMatch.canonical;
      rawLoc = parts.slice(0, -1).join(', ').trim();
    } else {
      rawLoc = parts.join(' ').trim();
    }
  } else if (parts.length === 1) {
    rawLoc = parts[0];
  }

  // Strip trailing "provincia" / "argentina" and detect province at the end without comma
  // e.g. "Gualeguaychu Entre Rios", "Villa Carlos Paz Cordoba", "Termas de Rio Hondo Santiago del Estero"
  if (!province) {
    const normRaw = normalizeTravelerText(rawLoc).replace(/[,]/g, ' ').replace(/\s+/g, ' ').trim();
    for (const entry of ARG_PROVINCE_ALIASES) {
      for (const alias of entry.aliases) {
        if (normRaw === alias) continue; // whole query is just a province name
        const endRe = new RegExp(`^(.+?)\\s+${alias}$`);
        const m = normRaw.match(endRe);
        if (m && m[1].trim().length >= 3) {
          // Avoid stripping when query is literally "Formosa Capital" (handled below)
          if (m[1].trim() === 'capital' || m[1].trim() === 'ciudad de') continue;
          province = entry.canonical;
          rawLoc = m[1].trim();
          break;
        }
      }
      if (province) break;
    }
  }

  let normalizedLocality = normalizeTravelerText(rawLoc)
    .replace(/^(provincia de|pcia de|pcia|municipio de|ciudad de|departamento de|partido de)\s+/i, '')
    .replace(/\bargentina\b$/i, '')
    .replace(/[,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Strip trailing "capital" (e.g. "Formosa Capital", "Corrientes Capital", "Cordoba Capital")
  if (normalizedLocality.endsWith(' capital') && normalizedLocality.length > 9) {
    const maybeProv = normalizedLocality.replace(/\s+capital$/, '').trim();
    const provMatch = matchProvinceFromText(maybeProv);
    if (provMatch) {
      province = provMatch.canonical;
      normalizedLocality = maybeProv;
    }
  }

  for (const rule of LOCALITY_SHORTHAND_ALIASES) {
    if (rule.pattern.test(normalizedLocality)) {
      normalizedLocality = normalizedLocality.replace(rule.pattern, rule.replacement).replace(/\s+/g, ' ').trim();
    }
  }

  return {
    locality: rawLoc.trim() || cleaned,
    province,
    normalizedLocality,
    normalizedProvince: normalizeTravelerText(province),
    hasStreetNumber
  };
}

function makePlaceResult(
  lat: number,
  lng: number,
  locality: string,
  state: string,
  road = ''
): {
  success: true;
  coords: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
  place: TravelerPlacePayload;
} {
  const cleanLoc = stripAdminPlaceLabel(locality) || locality;
  const cleanState = stripAdminPlaceLabel(state);
  const displayLabel =
    cleanLoc && cleanState && normalizeTravelerText(cleanLoc) !== normalizeTravelerText(cleanState)
      ? `${cleanLoc}, ${cleanState}`
      : cleanLoc || cleanState;
  const searchLocality = [cleanLoc, cleanState, 'Argentina'].filter(Boolean).join(', ');
  return {
    success: true,
    coords: { lat, lng, source: 'manual', timestamp: Date.now(), label: displayLabel },
    place: { displayLabel, searchLocality, locality: cleanLoc, state: cleanState, road }
  };
}

async function resolveWithGeorefReverse(lat: number, lng: number): Promise<{ locality: string; state: string } | null> {
  try {
    const url = `https://apis.datos.gob.ar/georef/api/ubicacion?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;
    const resp = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4000) });
    if (!resp.ok) return null;
    const data = await resp.json();
    const u = data?.ubicacion;
    if (!u) return null;
    const state = String(u.provincia?.nombre || '').trim();
    const rawLoc = String(u.municipio?.nombre || u.departamento?.nombre || '').trim();
    const locality = stripAdminPlaceLabel(rawLoc);
    if (!locality && !state) return null;
    return { locality: locality || state, state };
  } catch {
    return null;
  }
}

export async function resolveTravelerPlace(lat: number, lng: number): Promise<TravelerPlacePayload | null> {
  const cacheKey = `rev:v6:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = getCache<{ success: boolean; place: TravelerPlacePayload | null }>(cacheKey);
  if (cached) return cached.place;

  // 1. Official IGN Georef reverse + Photon reverse in parallel (Nominatim frequently returns HTTP 629)
  const [georefRes, photonRes] = await Promise.allSettled([
    resolveWithGeorefReverse(lat, lng),
    fetch(
      `https://photon.komoot.io/reverse?lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`,
      { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4000) }
    ).then((r) => (r.ok ? r.json() : null))
  ]);

  const georefPlace = georefRes.status === 'fulfilled' ? georefRes.value : null;
  const photonProps =
    photonRes.status === 'fulfilled' ? photonRes.value?.features?.[0]?.properties || null : null;

  const road = String(photonProps?.street || '').trim();
  const photonLoc = stripAdminPlaceLabel(
    String(photonProps?.city || photonProps?.town || photonProps?.village || photonProps?.county || '').trim()
  );
  const photonState = stripAdminPlaceLabel(String(photonProps?.state || '').trim());

  const locality = photonLoc || georefPlace?.locality || '';
  const state = georefPlace?.state || photonState || '';

  if (locality || state) {
    const displayLabel = [road, locality, state].filter(Boolean).slice(0, 3).join(' · ');
    const searchLocality = [locality, state, 'Argentina'].filter(Boolean).join(', ') || displayLabel;
    const place: TravelerPlacePayload = { displayLabel, searchLocality, locality, state, road };
    setCache(cacheKey, { success: true, place });
    return place;
  }

  // 2. Last-resort Nominatim reverse
  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&zoom=16&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;
    const resp = await fetch(url, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(3500) });
    if (resp.ok) {
      const data = await resp.json();
      const addr = data?.address || {};
      const nLoc = stripAdminPlaceLabel(
        addr.city || addr.town || addr.village || addr.municipality || addr.hamlet || addr.county || addr.state_district || ''
      );
      const nRoad = addr.road || '';
      const nState = addr.state || '';
      const displayLabel =
        [nRoad, nLoc, nState].filter(Boolean).slice(0, 3).join(' · ') ||
        (typeof data?.display_name === 'string' ? data.display_name.split(',').slice(0, 2).join(', ') : '');
      const searchLocality = [nLoc, nState, addr.country || 'Argentina'].filter(Boolean).join(', ') || displayLabel;

      if (displayLabel) {
        const place: TravelerPlacePayload = { displayLabel, searchLocality, locality: nLoc, state: nState, road: nRoad };
        setCache(cacheKey, { success: true, place });
        return place;
      }
    }
  } catch {
    // ignore timeout
  }
  return null;
}

function resolveMalvinasPlace(q: string): {
  success: true;
  coords: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
  place: TravelerPlacePayload;
} | null {
  const norm = normalizeTravelerText(q).replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();

  // Do not intercept street addresses with numbers, "Malvinas Argentinas" (GBA), or queries naming another city/province
  if (/\d/.test(norm) || /\bmalvinas argentinas\b/.test(norm)) return null;
  if (/\b(rosario|santa fe|cordoba|buenos aires|bahia blanca|punta alta|mar del plata|mendoza|salta|neuquen|bariloche|tucuman|la plata|caba|capital federal|corrientes|misiones|chaco|chubut|rio negro|santa cruz)\b/.test(norm)) {
    return null;
  }

  const stripped = norm.replace(/\b(argentina|tierra del fuego|atlantico sur|provincia|archipielago)\b/g, '').replace(/\s+/g, ' ').trim();
  const isMalvinas =
    stripped === 'islas malvinas' ||
    stripped === 'malvinas' ||
    stripped === 'puerto argentino' ||
    stripped === 'puerto argentino islas malvinas' ||
    stripped === 'islas malvinas puerto argentino' ||
    stripped === 'isla soledad' ||
    stripped === 'gran malvina';

  if (!isMalvinas) return null;

  const isGranMalvina = stripped === 'gran malvina';
  const coords = isGranMalvina
    ? { lat: -51.78, lng: -60.15, source: 'manual' as const, timestamp: Date.now(), label: 'Gran Malvina · Islas Malvinas' }
    : { lat: -51.6939, lng: -57.857, source: 'manual' as const, timestamp: Date.now(), label: 'Puerto Argentino · Islas Malvinas' };

  const locality = isGranMalvina ? 'Gran Malvina · Islas Malvinas' : 'Puerto Argentino · Islas Malvinas';
  const state = 'Tierra del Fuego, Antártida e Islas del Atlántico Sur';
  const displayLabel = `${locality}, Tierra del Fuego`;
  return {
    success: true,
    coords,
    place: {
      displayLabel,
      searchLocality: 'Islas Malvinas, Argentina',
      locality,
      state,
      road: ''
    }
  };
}

const ARG_PROVINCE_CAPITALS: Record<
  string,
  { locality: string; state: string; lat: number; lng: number }
> = {
  formosa: { locality: 'Formosa', state: 'Formosa', lat: -26.1849, lng: -58.1731 },
  misiones: { locality: 'Posadas', state: 'Misiones', lat: -27.3671, lng: -55.8961 },
  chaco: { locality: 'Resistencia', state: 'Chaco', lat: -27.4514, lng: -58.9867 },
  corrientes: { locality: 'Corrientes', state: 'Corrientes', lat: -27.4692, lng: -58.8306 },
  salta: { locality: 'Salta', state: 'Salta', lat: -24.7821, lng: -65.4232 },
  jujuy: { locality: 'San Salvador de Jujuy', state: 'Jujuy', lat: -24.1858, lng: -65.2995 },
  tucuman: { locality: 'San Miguel de Tucumán', state: 'Tucumán', lat: -26.8083, lng: -65.2176 },
  'santiago del estero': {
    locality: 'Santiago del Estero',
    state: 'Santiago del Estero',
    lat: -27.7834,
    lng: -64.2642
  },
  catamarca: {
    locality: 'San Fernando del Valle de Catamarca',
    state: 'Catamarca',
    lat: -28.4696,
    lng: -65.7852
  },
  'la rioja': { locality: 'La Rioja', state: 'La Rioja', lat: -29.4135, lng: -66.8565 },
  'san juan': { locality: 'San Juan', state: 'San Juan', lat: -31.5375, lng: -68.5364 },
  mendoza: { locality: 'Mendoza', state: 'Mendoza', lat: -32.8895, lng: -68.8458 },
  'san luis': { locality: 'San Luis', state: 'San Luis', lat: -33.3017, lng: -66.3378 },
  cordoba: { locality: 'Córdoba', state: 'Córdoba', lat: -31.4201, lng: -64.1888 },
  'santa fe': { locality: 'Santa Fe', state: 'Santa Fe', lat: -31.6333, lng: -60.7 },
  'entre rios': { locality: 'Paraná', state: 'Entre Ríos', lat: -31.7333, lng: -60.5333 },
  'la pampa': { locality: 'Santa Rosa', state: 'La Pampa', lat: -36.6167, lng: -64.2833 },
  neuquen: { locality: 'Neuquén', state: 'Neuquén', lat: -38.9516, lng: -68.0591 },
  'rio negro': { locality: 'Viedma', state: 'Río Negro', lat: -40.8135, lng: -62.9967 },
  chubut: { locality: 'Rawson', state: 'Chubut', lat: -43.3002, lng: -65.1023 },
  'santa cruz': { locality: 'Río Gallegos', state: 'Santa Cruz', lat: -51.6226, lng: -69.2181 },
  'tierra del fuego': {
    locality: 'Ushuaia',
    state: 'Tierra del Fuego, Antártida e Islas del Atlántico Sur',
    lat: -54.8019,
    lng: -68.303
  },
  'buenos aires': { locality: 'La Plata', state: 'Buenos Aires', lat: -34.9205, lng: -57.9536 }
};

function resolveExactKnownArgentinePlace(q: string): {
  success: true;
  coords: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
  place: TravelerPlacePayload;
} | null {
  const norm = normalizeTravelerText(q).replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
  if (/\d/.test(norm)) return null;

  // CABA / Capital Federal
  if (
    /^(caba|capital federal|ciudad autonoma de buenos aires|ciudad de buenos aires|buenos aires caba|buenos aires capital federal)$/.test(norm)
  ) {
    return makePlaceResult(-34.6037, -58.3816, 'Ciudad Autónoma de Buenos Aires', 'Ciudad Autónoma de Buenos Aires');
  }

  // Exact province-name OR "Province Capital" OR "Province, Province"
  const parsed = parseLocalityAndProvince(q);
  if (
    /^(ciudad autonoma de buenos aires)$/.test(parsed.normalizedLocality) &&
    (!parsed.normalizedProvince || parsed.normalizedProvince.includes('buenos aires'))
  ) {
    return makePlaceResult(-34.6037, -58.3816, 'Ciudad Autónoma de Buenos Aires', 'Ciudad Autónoma de Buenos Aires');
  }

  const provCapitalKey =
    ARG_PROVINCE_CAPITALS[parsed.normalizedLocality] &&
    (!parsed.normalizedProvince || parsed.normalizedProvince === parsed.normalizedLocality)
      ? parsed.normalizedLocality
      : null;

  if (provCapitalKey) {
    // Allow "Buenos Aires" alone -> La Plata, "Formosa" / "Formosa Capital" -> Formosa Capital, etc.
    const cap = ARG_PROVINCE_CAPITALS[provCapitalKey];
    return makePlaceResult(cap.lat, cap.lng, cap.locality, cap.state);
  }

  // Check "Guer Aike Rio Gallegos" / "Rio Gallegos" combined department+city query
  if (/\bguer aike\b/.test(norm) && /\brio gallegos\b/.test(norm)) {
    return makePlaceResult(-51.6226, -69.2181, 'Río Gallegos', 'Santa Cruz');
  }

  return null;
}

interface GeorefCandidate {
  nombre?: string;
  categoria?: string;
  centroide?: { lat?: number; lon?: number };
  provincia?: { nombre?: string };
  localidad_censal?: { nombre?: string };
  departamento?: { nombre?: string };
}

function scoreGeorefCandidate(
  item: GeorefCandidate,
  targetNormLoc: string,
  targetNormProv: string,
  endpoint: 'localidades' | 'municipios' | 'departamentos'
): number {
  const nameNorm = normalizeTravelerText(item.nombre || '');
  const censalNorm = normalizeTravelerText(item.localidad_censal?.nombre || '');
  const provNorm = normalizeTravelerText(item.provincia?.nombre || '');
  const cat = normalizeTravelerText(item.categoria || '');

  let score = 0;
  if (nameNorm === targetNormLoc) score += 100;
  else if (censalNorm === targetNormLoc) score += 88;
  else if (nameNorm.startsWith(`${targetNormLoc} `) || nameNorm.endsWith(` ${targetNormLoc}`)) score += 70;
  else if (nameNorm.includes(targetNormLoc)) score += 55;
  else {
    const words = targetNormLoc.split(' ').filter((w) => w.length >= 3);
    const hits = words.filter((w) => nameNorm.includes(w)).length;
    score += words.length > 0 ? Math.round((hits / words.length) * 45) : 0;
  }

  if (targetNormProv) {
    if (provNorm === targetNormProv || provNorm.includes(targetNormProv) || targetNormProv.includes(provNorm)) {
      score += 40;
    } else {
      score -= 60;
    }
  }

  // Prefer actual towns/localities over tiny rural parajes/entidades
  if (endpoint === 'localidades') {
    if (cat.includes('localidad simple') || cat.includes('componente')) score += 18;
    else if (cat.includes('ciudad')) score += 20;
    else if (cat.includes('entidad')) score += 8;
  } else if (endpoint === 'municipios') {
    score += 12;
  } else {
    score += 2;
  }

  // Penalize overly long compound names when a clean exact name exists
  score -= Math.max(0, nameNorm.length - targetNormLoc.length) * 0.25;
  return score;
}

async function queryGeorefArgentina(
  parsed: ReturnType<typeof parseLocalityAndProvince>
): Promise<{
  success: true;
  coords: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
  place: TravelerPlacePayload;
} | null> {
  if (parsed.hasStreetNumber || parsed.normalizedLocality.length < 2) return null;

  const fetchGeorefEndpoint = async (
    endpoint: 'localidades' | 'municipios' | 'departamentos',
    nameParam: string,
    provParam: string
  ): Promise<Array<{ item: GeorefCandidate; score: number }>> => {
    const qs = new URLSearchParams({ nombre: nameParam, max: '10' });
    if (provParam) qs.set('provincia', provParam);
    const url = `https://apis.datos.gob.ar/georef/api/${endpoint}?${qs.toString()}`;
    try {
      const resp = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(4000)
      });
      if (!resp.ok) return [];
      const data = await resp.json();
      const rows = Array.isArray(data?.[endpoint]) ? (data[endpoint] as GeorefCandidate[]) : [];
      return rows
        .filter((r) => typeof r?.centroide?.lat === 'number' && typeof r?.centroide?.lon === 'number')
        .map((item) => ({
          item,
          score: scoreGeorefCandidate(item, parsed.normalizedLocality, parsed.normalizedProvince, endpoint)
        }));
    } catch {
      return [];
    }
  };

  // Query official localities + municipalities in parallel for fast, crisp Argentine matches
  const [locHits, munHits] = await Promise.all([
    fetchGeorefEndpoint('localidades', parsed.normalizedLocality, parsed.province),
    fetchGeorefEndpoint('municipios', parsed.normalizedLocality, parsed.province)
  ]);

  let candidates = [...locHits, ...munHits];

  // If user specified a department (e.g. "Güer Aike, Santa Cruz"), check /departamentos too
  if (candidates.length === 0 || Math.max(...candidates.map((c) => c.score)) < 50) {
    const deptHits = await fetchGeorefEndpoint('departamentos', parsed.normalizedLocality, parsed.province);
    candidates = [...candidates, ...deptHits];
  }

  // If province filter yielded 0 hits (rare alias edge case), try without province filter and let scoring decide
  if (candidates.length === 0 && parsed.province) {
    const fallbackLoc = await fetchGeorefEndpoint('localidades', parsed.normalizedLocality, '');
    candidates = fallbackLoc;
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (best && best.score >= 38 && best.item.centroide?.lat != null && best.item.centroide?.lon != null) {
    const rawName = String(best.item.nombre || parsed.locality).trim();
    const provName = String(best.item.provincia?.nombre || parsed.province || '').trim();
    // Clean "San José de Gualeguaychú" -> "Gualeguaychú" only when user specifically searched shorter name
    const finalName =
      normalizeTravelerText(rawName).includes(parsed.normalizedLocality) &&
      /^san jose de gualeguaychu$/i.test(rawName)
        ? 'Gualeguaychú'
        : rawName;
    return makePlaceResult(best.item.centroide.lat, best.item.centroide.lon, finalName, provName);
  }
  return null;
}

async function queryPhotonPlace(
  rawQuery: string,
  parsed: ReturnType<typeof parseLocalityAndProvince>
): Promise<{
  success: true;
  coords: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
  place: TravelerPlacePayload;
} | null> {
  const fullQuery = /argentina/i.test(rawQuery) ? rawQuery : `${parsed.locality}${parsed.province ? `, ${parsed.province}` : ''}, Argentina`;
  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(fullQuery)}&limit=6`;
    const resp = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(4200) });
    if (!resp.ok) return null;
    const data = await resp.json();
    const features = Array.isArray(data?.features) ? data.features : [];
    const arFeatures = features.filter(
      (f: { properties?: { countrycode?: string; state?: string; name?: string; city?: string } }) =>
        f?.properties?.countrycode === 'AR'
    );
    const pool = arFeatures.length > 0 ? arFeatures : [];
    if (pool.length === 0) return null;

    const scored = pool
      .map((f: { geometry?: { coordinates?: [number, number] }; properties?: Record<string, string> }) => {
        const props = f.properties || {};
        const name = normalizeTravelerText(props.city || props.town || props.village || props.name || '');
        const state = normalizeTravelerText(props.state || '');
        let score = 0;
        if (name === parsed.normalizedLocality) score += 100;
        else if (name.includes(parsed.normalizedLocality)) score += 60;
        if (parsed.normalizedProvince) {
          if (state.includes(parsed.normalizedProvince) || parsed.normalizedProvince.includes(state)) score += 45;
          else score -= 60;
        }
        if (props.type === 'city' || props.type === 'town') score += 15;
        return { f, score };
      })
      .sort((a: { score: number }, b: { score: number }) => b.score - a.score);

    const best = scored[0]?.f;
    if (scored[0]?.score < 0 && parsed.normalizedProvince) return null;
    const coordsArr = best?.geometry?.coordinates;
    if (Array.isArray(coordsArr) && coordsArr.length >= 2) {
      const [lng, lat] = coordsArr;
      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        const props = best.properties || {};
        const locality = props.city || props.town || props.village || props.name || parsed.locality;
        const state = props.state || parsed.province || '';
        const road = props.street || '';
        return makePlaceResult(lat, lng, locality, state, road);
      }
    }
  } catch {
    // ignore timeout
  }
  return null;
}

export async function searchTravelerPlace(q: string): Promise<{
  success: boolean;
  coords?: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
  place?: TravelerPlacePayload;
  error?: string;
}> {
  const malvinasHit = resolveMalvinasPlace(q);
  if (malvinasHit) return malvinasHit;

  const exactHit = resolveExactKnownArgentinePlace(q);
  if (exactHit) return exactHit;

  const cacheKey = `place:v6:${normalizeTravelerText(q)}`;
  const cached = getCache<{
    success: boolean;
    coords?: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
    place?: TravelerPlacePayload;
  }>(cacheKey);
  if (cached) return cached;

  const parsed = parseLocalityAndProvince(q);

  // 1. Official Argentine Government Georef IGN API (fast, exact locality+province, zero 629 blocks)
  const georefHit = await queryGeorefArgentina(parsed);
  if (georefHit) {
    setCache(cacheKey, georefHit);
    return georefHit;
  }

  // 2. Photon OSM fallback (handles street addresses, neighborhoods, coastal resorts & minor typos)
  const photonHit = await queryPhotonPlace(q, parsed);
  if (photonHit) {
    setCache(cacheKey, photonHit);
    return photonHit;
  }

  // 3. Last-resort Nominatim fallback
  try {
    const fullQuery = /argentina/i.test(q) ? q : `${q}, Argentina`;
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=3&countrycodes=ar&q=${encodeURIComponent(fullQuery)}`;
    const resp = await fetch(url, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(4000) });
    if (resp.ok) {
      const results = await resp.json();
      if (Array.isArray(results) && results.length > 0) {
        const hit = results[0];
        const lat = parseFloat(hit.lat);
        const lng = parseFloat(hit.lon);
        if (Number.isFinite(lat) && Number.isFinite(lng)) {
          const addr = hit.address || {};
          const rawLocality =
            addr.city || addr.town || addr.village || addr.municipality || addr.hamlet || addr.county || q;
          const locality = stripAdminPlaceLabel(rawLocality) || q;
          const state = addr.state || '';
          const road = addr.road || '';
          const payload = makePlaceResult(lat, lng, locality, state, road);
          setCache(cacheKey, payload);
          return payload;
        }
      }
    }
  } catch {
    // ignore timeout
  }
  return { success: false, error: 'No se encontró esa localidad.' };
}

function getFallbackName(category: TravelerCategory): string {
  switch (category) {
    case 'hospital':
      return 'Centro de Salud / Guardia';
    case 'pharmacy':
      return 'Farmacia';
    case 'police':
      return 'Dependencia Policial';
    case 'fuel':
      return 'Estación de Servicio';
  }
}

async function queryOverpassCategory(
  category: TravelerCategory,
  lat: number,
  lng: number,
  radiusMeters = 25000
): Promise<TravelerServiceItem[]> {
  const fallbackName = getFallbackName(category);
  const tagLines =
    category === 'hospital'
      ? [
          `nwr(around:${radiusMeters},${lat},${lng})["amenity"~"^(hospital|clinic|doctors)$"];`,
          `nwr(around:${radiusMeters},${lat},${lng})["healthcare"~"^(hospital|clinic|centre)$"];`
        ]
      : category === 'pharmacy'
        ? [
            `nwr(around:${radiusMeters},${lat},${lng})["amenity"="pharmacy"];`,
            `nwr(around:${radiusMeters},${lat},${lng})["healthcare"="pharmacy"];`,
            `nwr(around:${radiusMeters},${lat},${lng})["shop"="chemist"];`
          ]
        : category === 'police'
          ? [`nwr(around:${radiusMeters},${lat},${lng})["amenity"="police"];`]
          : [`nwr(around:${radiusMeters},${lat},${lng})["amenity"="fuel"];`];

  const query = `
[out:json][timeout:7];
(
  ${tagLines.join('\n  ')}
);
out center tags 30;
`.trim();

  for (const endpoint of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter']) {
    try {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Accept: 'application/json',
          'User-Agent': NOMINATIM_HEADERS['User-Agent']
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(5500)
      });
      if (!resp.ok) continue;
      const json = await resp.json();
      const elements = Array.isArray(json?.elements) ? json.elements : [];
      const list: TravelerServiceItem[] = [];
      for (const el of elements) {
        const tags = (el?.tags || {}) as Record<string, string>;
        const elLat = typeof el.lat === 'number' ? el.lat : el.center?.lat;
        const elLng = typeof el.lon === 'number' ? el.lon : el.center?.lon;
        if (typeof elLat !== 'number' || typeof elLng !== 'number') continue;
        const distMeters = haversineMetersServer(lat, lng, elLat, elLng);
        const name = String(tags.name || tags.brand || tags.official_name || fallbackName).trim();
        const street = [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(' ').trim();
        const locality = tags['addr:city'] || tags['addr:town'] || tags['addr:village'] || '';
        list.push({
          id: `${el.type || 'n'}-${el.id}`,
          name,
          address: street || locality || 'Ver ubicación en mapa',
          locality,
          lat: elLat,
          lng: elLng,
          distMeters,
          distKm: distMeters / 1000
        });
      }
      if (list.length > 0) return list;
    } catch {
      // try next mirror
    }
  }
  return [];
}

export async function queryTravelerNearby(
  category: TravelerCategory,
  lat: number,
  lng: number
): Promise<TravelerServiceItem[]> {
  const cacheKey = `nearby:v5:${category}:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = getCache<{ success: boolean; items: TravelerServiceItem[] }>(cacheKey);
  if (cached && Array.isArray(cached.items) && cached.items.length > 0) return cached.items;

  const fallbackName = getFallbackName(category);

  const queryBox = async (searchTerm: string, deltaLat: number, deltaLng: number, maxDistMeters: number) => {
    const west = (lng - deltaLng).toFixed(5);
    const north = (lat + deltaLat).toFixed(5);
    const east = (lng + deltaLng).toFixed(5);
    const south = (lat - deltaLat).toFixed(5);
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=30&bounded=1&viewbox=${west},${north},${east},${south}&q=${encodeURIComponent(searchTerm)}`;

    let resp = await fetch(url, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(5000) });
    if (resp.status === 429) {
      await new Promise((r) => setTimeout(r, 900));
      resp = await fetch(url, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(5000) });
    }
    if (!resp.ok) return [] as TravelerServiceItem[];
    const rows = await resp.json();
    if (!Array.isArray(rows)) return [] as TravelerServiceItem[];

    const list: TravelerServiceItem[] = [];
    for (const row of rows) {
      const rLat = parseFloat(row.lat);
      const rLng = parseFloat(row.lon);
      if (!Number.isFinite(rLat) || !Number.isFinite(rLng)) continue;
      const distMeters = haversineMetersServer(lat, lng, rLat, rLng);
      if (distMeters > maxDistMeters) continue;
      const addr = row.address || {};
      const name = String(row.name || addr.amenity || addr.brand || fallbackName).trim();
      const street = [addr.road, addr.house_number].filter(Boolean).join(' ');
      const locality = addr.city || addr.town || addr.village || addr.suburb || addr.county || '';
      const addressText = street || (typeof row.display_name === 'string' ? row.display_name.split(',').slice(0, 2).join(', ') : locality);
      list.push({
        id: String(row.place_id || `${rLat}-${rLng}`),
        name,
        address: addressText || locality || 'Ver ubicación en mapa',
        locality,
        lat: rLat,
        lng: rLng,
        distMeters,
        distKm: distMeters / 1000
      });
    }
    return list;
  };

  const mergeUnique = (lists: TravelerServiceItem[][]) => {
    const seen = new Set<string>();
    const out: TravelerServiceItem[] = [];
    for (const list of lists) {
      for (const item of list) {
        const dedup = `${item.name.toLowerCase()}|${item.address.toLowerCase()}`;
        const tooClose = out.some(
          (existing) => haversineMetersServer(existing.lat, existing.lng, item.lat, item.lng) <= 50
        );
        if (seen.has(dedup) || tooClose) continue;
        seen.add(dedup);
        out.push(item);
      }
    }
    return out.sort((a, b) => a.distMeters - b.distMeters).slice(0, 10);
  };

  try {
    // 1. Tight town-first box (~6 km) so local mapped POIs are never displaced by larger neighboring cities
    let results = await queryBox(`[${category}]`, 0.045, 0.055, 6000);
    if (category === 'pharmacy' && results.length === 0) {
      const localChemist = await queryBox('[chemist]', 0.045, 0.055, 6000);
      const localNamed = localChemist.length === 0 ? await queryBox('farmacia', 0.045, 0.055, 6000) : [];
      results = mergeUnique([results, localChemist, localNamed]);
    }
    if (results.length < 3) {
      const medium = await queryBox(`[${category}]`, 0.22, 0.26, 35000);
      results = mergeUnique([results, medium]);
    }
    if (category === 'hospital' && results.length < 2) {
      const clinics = await queryBox('[clinic]', 0.18, 0.22, 35000);
      results = mergeUnique([results, clinics]);
    } else if (category === 'pharmacy' && results.length < 4) {
      const namedPharmacies = await queryBox('farmacia', 0.16, 0.2, 35000);
      results = mergeUnique([results, namedPharmacies]);
    } else {
      results = mergeUnique([results]);
    }

    if (results.length === 0 || (category === 'pharmacy' && results.every((r) => r.distMeters > 6000))) {
      const overpassHits = await queryOverpassCategory(category, lat, lng, results.length === 0 ? 30000 : 6000);
      if (overpassHits.length > 0) {
        results = mergeUnique([results, overpassHits]);
      } else if (results.length === 0) {
        const altTerms =
          category === 'hospital'
            ? ['centro de salud', 'guardia hospital']
            : category === 'pharmacy'
              ? ['farmacia']
              : category === 'police'
                ? ['comisaria', 'policia']
                : ['ypf', 'shell', 'axion', 'estacion de servicio'];

        for (const term of altTerms) {
          const hits = await queryBox(term, 0.45, 0.55, 55000);
          if (hits.length > 0) {
            results = mergeUnique([hits]);
            break;
          }
        }
      }
    }

    if (results.length > 0) {
      setCache(cacheKey, { success: true, items: results });
    }
    return results;
  } catch {
    return [];
  }
}

export async function fetchTravelerOverviewServer(lat: number, lng: number): Promise<{
  success: boolean;
  place: TravelerPlacePayload | null;
  services: Record<TravelerCategory, TravelerServiceItem[]>;
}> {
  const cacheKey = `overview:v5:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = getCache<{
    success: boolean;
    place: TravelerPlacePayload | null;
    services: Record<TravelerCategory, TravelerServiceItem[]>;
  }>(cacheKey);
  if (
    cached &&
    cached.services.hospital.length > 0 &&
    cached.services.pharmacy.length > 0 &&
    cached.services.police.length > 0 &&
    cached.services.fuel.length > 0
  ) {
    return cached;
  }

  // Gentle staggering prevents Nominatim 429 burst throttling on police & fuel
  const [place, hospital] = await Promise.all([
    resolveTravelerPlace(lat, lng),
    queryTravelerNearby('hospital', lat, lng)
  ]);
  await new Promise((r) => setTimeout(r, 280));
  const [pharmacy, police] = await Promise.all([
    queryTravelerNearby('pharmacy', lat, lng),
    queryTravelerNearby('police', lat, lng)
  ]);
  await new Promise((r) => setTimeout(r, 280));
  const fuel = await queryTravelerNearby('fuel', lat, lng);

  const payload = {
    success: true,
    place,
    services: { hospital, pharmacy, police, fuel }
  };
  const totalFound = hospital.length + pharmacy.length + police.length + fuel.length;
  if (totalFound > 0) {
    setCache(cacheKey, payload);
  }
  return payload;
}

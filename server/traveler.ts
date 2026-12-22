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

export async function resolveTravelerPlace(lat: number, lng: number): Promise<TravelerPlacePayload | null> {
  const cacheKey = `rev:${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = getCache<{ success: boolean; place: TravelerPlacePayload | null }>(cacheKey);
  if (cached) return cached.place;

  try {
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&addressdetails=1&zoom=16&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lng))}`;
    const resp = await fetch(url, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(4500) });
    if (resp.ok) {
      const data = await resp.json();
      const addr = data?.address || {};
      const locality =
        addr.city || addr.town || addr.village || addr.municipality || addr.hamlet || addr.county || addr.state_district || '';
      const road = addr.road || '';
      const state = addr.state || '';
      const country = addr.country || '';
      const displayLabel =
        [road, locality, state].filter(Boolean).slice(0, 3).join(' · ') ||
        (typeof data?.display_name === 'string' ? data.display_name.split(',').slice(0, 2).join(', ') : '');
      const searchLocality = [locality, state, country].filter(Boolean).join(', ') || displayLabel;

      if (displayLabel) {
        const place: TravelerPlacePayload = { displayLabel, searchLocality, locality, state, road };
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
  const norm = q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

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

function resolveArgentinaProvinceCapital(q: string): {
  success: true;
  coords: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
  place: TravelerPlacePayload;
} | null {
  const norm = q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (/\d/.test(norm)) return null;
  if (/\b(caba|ciudad autonoma|ciudad de buenos aires|capital federal)\b/.test(norm)) return null;

  const cleaned = norm
    .replace(/^(provincia de |pcia de |pcia )/i, '')
    .replace(/\bargentina\b$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  const match = ARG_PROVINCE_CAPITALS[cleaned];
  if (!match) return null;

  const displayLabel = `${match.locality}, ${match.state}`;
  return {
    success: true,
    coords: {
      lat: match.lat,
      lng: match.lng,
      source: 'manual',
      timestamp: Date.now(),
      label: displayLabel
    },
    place: {
      displayLabel,
      searchLocality: `${match.locality}, ${match.state}, Argentina`,
      locality: match.locality,
      state: match.state,
      road: ''
    }
  };
}

export async function searchTravelerPlace(q: string): Promise<{
  success: boolean;
  coords?: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
  place?: TravelerPlacePayload;
  error?: string;
}> {
  const malvinasHit = resolveMalvinasPlace(q);
  if (malvinasHit) return malvinasHit;

  const capitalHit = resolveArgentinaProvinceCapital(q);
  if (capitalHit) return capitalHit;

  const cacheKey = `place:v5:${q.toLowerCase()}`;
  const cached = getCache<{
    success: boolean;
    coords?: { lat: number; lng: number; source: 'manual'; timestamp: number; label: string };
    place?: TravelerPlacePayload;
  }>(cacheKey);
  if (cached) return cached;

  try {
    const fullQuery = /argentina/i.test(q) ? q : `${q}, Argentina`;
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=1&countrycodes=ar&q=${encodeURIComponent(fullQuery)}`;
    const resp = await fetch(url, { headers: NOMINATIM_HEADERS, signal: AbortSignal.timeout(4500) });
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
          const locality =
            String(rawLocality)
              .replace(/^(L[ií]mite\s+de\s+)?(Ejido\s+de\s+)?(Municipio|Departamento|Partido|Ciudad)\s+de\s+/i, '')
              .replace(/^(Municipio|Departamento|Partido)\s+/i, '')
              .trim() || q;
          const state = addr.state || '';
          const road = addr.road || '';
          const displayLabel = [locality, state].filter(Boolean).join(', ') || q;
          const searchLocality = [locality, state, addr.country || 'Argentina'].filter(Boolean).join(', ');
          const payload = {
            success: true,
            coords: { lat, lng, source: 'manual' as const, timestamp: Date.now(), label: displayLabel },
            place: { displayLabel, searchLocality, locality, state, road }
          };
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

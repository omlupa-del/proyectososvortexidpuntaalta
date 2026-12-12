import {
  fetchDutySchedulesFromFirestore,
  saveDutyScheduleToFirestore,
  deleteDutyScheduleFromFirestore,
  saveBulkDutySchedulesToFirestore,
  type DutyScheduleDoc
} from '../firebase/firestoreService';

export interface Pharmacy {
  id: string;
  name: string;
  address: string;
  phones: string[];
  whatsapp?: string;
  lat: number;
  lng: number;
  notes?: string;
}

export interface EmergencyContact {
  id: string;
  title: string;
  subtitle: string;
  number: string;
  icon: string;
  category: 'police' | 'medical' | 'fire' | 'civil' | 'naval';
  color: string;
  directDial: string;
  mapQuery: string;
}

export interface HealthCenter {
  id: string;
  name: string;
  shortNeighborhood: string;
  address: string;
  locality: string;
  areaGroup: 'punta_alta' | 'partido';
  lat: number;
  lng: number;
  serviceGroup: 'guardia' | 'caps';
  roleLabel: string;
  phoneDisplay?: string;
  directDial?: string;
  secondaryPhoneDisplay?: string;
  secondaryDirectDial?: string;
  hoursSummary?: string;
  specialties?: string[];
  notes?: string;
  mapQuery: string;
}

// 20 Verified Punta Alta Pharmacies with real approximate coordinates in Punta Alta (centered ~ -38.878, -62.076)
export const PUNTA_ALTA_PHARMACIES: Pharmacy[] = [
  {
    id: "f1",
    name: "Farmacia Zandonadi",
    address: "Brown 151",
    phones: ["(02932) 43-2443"],
    lat: -38.884372,
    lng: -62.074566
  },
  {
    id: "f2",
    name: "Farmacia Barresi",
    address: "Murature 1147",
    phones: ["(0291) 427-6565", "(02932) 43-3317"],
    lat: -38.871725,
    lng: -62.076424
  },
  {
    id: "f3",
    name: "Farmacia El Águila",
    address: "Bernardo de Irigoyen 111",
    phones: ["(02932) 42-2338"],
    lat: -38.882250,
    lng: -62.081471
  },
  {
    id: "f4",
    name: "Farmacia Fontanarrosa",
    address: "25 de Mayo 345",
    phones: ["(02932) 42-5099"],
    lat: -38.882494,
    lng: -62.078526
  },
  {
    id: "f5",
    name: "Farmacia De Dios",
    address: "Brown 1535",
    phones: ["(02932) 42-8134"],
    lat: -38.867813,
    lng: -62.079079
  },
  {
    id: "f6",
    name: "Farmacia Ausili",
    address: "Humberto I 756",
    phones: ["(02932) 43-3660"],
    lat: -38.877942,
    lng: -62.083025
  },
  {
    id: "f7",
    name: "Farmacia Bussinelli",
    address: "Saavedra 36",
    phones: ["(02932) 42-1555"],
    lat: -38.886291,
    lng: -62.070441
  },
  {
    id: "f8",
    name: "Maciel Farmacia y Perfumería",
    address: "Av. Tucumán 138 (Acceso Ruta 249)",
    phones: ["(02932) 51-1635"],
    notes: "Boulevard Papa Francisco · Acceso Ruta 249",
    lat: -38.881948,
    lng: -62.062903
  },
  {
    id: "f9",
    name: "Farmacia Veron",
    address: "Brown 502 (esq. Rivadavia)",
    phones: ["(02932) 42-7979"],
    whatsapp: "5492932427979",
    lat: -38.879916,
    lng: -62.076030,
    notes: "Farmacia destacada · Brown y Rivadavia"
  },
  {
    id: "f10",
    name: "Nueva Farmacia del Puerto",
    address: "Bernardo de Irigoyen 438",
    phones: ["(02932) 42-2151", "(02932) 43-3783"],
    lat: -38.881307,
    lng: -62.076707
  },
  {
    id: "f11",
    name: "Farmacia Galeno",
    address: "Mitre 913",
    phones: ["(02932) 42-7373"],
    lat: -38.877897,
    lng: -62.070284
  },
  {
    id: "f12",
    name: "Farmacia Curie",
    address: "25 de Mayo 571",
    phones: ["(02932) 43-4000"],
    lat: -38.879632,
    lng: -62.079306
  },
  {
    id: "f13",
    name: "Farmacia del Barrio",
    address: "Juan José Paso 2132",
    phones: ["(02932) 43-5333"],
    lat: -38.862621,
    lng: -62.082704
  },
  {
    id: "f14",
    name: "Farmacia Marqués",
    address: "Roca 2411",
    phones: ["(02932) 42-1110"],
    lat: -38.860361,
    lng: -62.085944
  },
  {
    id: "f15",
    name: "Farmacia Argentina",
    address: "Rivadavia 199 (esq. Colón)",
    phones: ["(02932) 42-1652", "(02932) 43-1900"],
    notes: "Esquina Av. Colón y Rivadavia (Centro)",
    lat: -38.880805,
    lng: -62.080533
  },
  {
    id: "f16",
    name: "Farmacia García",
    address: "Espora 428",
    phones: ["(02932) 42-2400"],
    notes: "Espora e/ Bernardo de Irigoyen y Mitre (Centro)",
    lat: -38.880344,
    lng: -62.072798
  },
  {
    id: "f17",
    name: "Farmacia Pereyra",
    address: "9 de Julio 1262",
    phones: ["(02932) 43-0012"],
    lat: -38.871750,
    lng: -62.066589
  },
  {
    id: "f18",
    name: "Farmacia Palavecino",
    address: "Mitre 1202",
    phones: ["(02932) 40-3535"],
    lat: -38.876973,
    lng: -62.065982
  },
  {
    id: "f19",
    name: "Farmacia Punta Alta",
    address: "Hipólito Yrigoyen 860",
    phones: ["(02932) 43-3054"],
    lat: -38.889648,
    lng: -62.067093
  },
  {
    id: "f20",
    name: "Farmacia del León",
    address: "Humberto I 445",
    phones: ["(02932) 42-1653"],
    lat: -38.881605,
    lng: -62.081723
  }
];

// Rotating duty schedule and verified Calendar of Colegio de Farmacéuticos for Punta Alta
export const TURNOS_PUNTA_ALTA: Record<string, string[]> = {
  "2026-10-01": ["f1", "f2"],
  "2026-10-02": ["f3", "f4"],
  "2026-10-03": ["f5", "f6", "f7"],
  "2026-10-04": ["f5", "f8", "f9"],
  "2026-10-05": ["f10", "f11"],
  "2026-10-06": ["f12", "f13"],
  "2026-10-07": ["f4", "f14"],
  "2026-10-08": ["f7", "f8"],
  "2026-10-09": ["f15", "f9"],
  "2026-10-10": ["f12", "f13", "f16"],
  "2026-10-11": ["f12", "f13", "f16"],
  "2026-10-12": ["f8", "f13"],
  "2026-10-13": ["f3", "f17"],
  "2026-10-14": ["f10", "f11"],
  "2026-10-15": ["f13", "f8"],
  "2026-10-16": ["f18", "f2"],
  "2026-10-17": ["f3", "f19", "f17"],
  "2026-10-18": ["f3", "f14", "f10"],
  "2026-10-19": ["f7", "f20"],
  "2026-10-20": ["f13", "f8"],
  "2026-10-21": ["f6", "f2"],
  "2026-10-22": ["f19", "f17"],
  "2026-10-23": ["f10", "f11"],
  "2026-10-24": ["f15", "f9", "f8"],
  "2026-10-25": ["f15", "f9", "f13"],
  "2026-10-26": ["f8", "f16"], // Maciel (Av. Tucumán 138) + García (Espora 428)
  "2026-10-27": ["f14", "f18"], // Marqués (Roca 2411) + Palavecino (Mitre 1202)
  "2026-10-28": ["f5", "f20"],  // De Dios (Brown 1535) + del León (Humberto I 445)
  "2026-10-29": ["f8", "f9"],   // Maciel + Veron
  "2026-10-30": ["f1", "f2"],   // Zandonadi + Barresi
  "2026-10-31": ["f4", "f18", "f14"],

  // NOVIEMBRE 2026 (Oficial Colegio de Farmacéuticos de Coronel Rosales - 08:30 a 08:30 hs)
  "2026-11-01": ["f4", "f18", "f7"],   // Fontanarrosa - Palavecino - Bussinelli
  "2026-11-02": ["f9", "f19"],         // Veron - Punta Alta
  "2026-11-03": ["f10", "f11"],        // Del Puerto - Galeno
  "2026-11-04": ["f12", "f13"],        // Curie - Del Barrio
  "2026-11-05": ["f4", "f14"],         // Fontanarrosa - Marqués
  "2026-11-06": ["f7", "f5"],          // Bussinelli - De Dios
  "2026-11-07": ["f11", "f10"],        // Galeno - Del Puerto
  "2026-11-08": ["f11", "f2", "f19"],  // Galeno - Barresi - Punta Alta
  "2026-11-09": ["f15", "f9"],         // Argentina - Veron
  "2026-11-10": ["f6", "f1"],          // Ausili - Zandonadi
  "2026-11-11": ["f3", "f17"],         // El Águila - Pereyra
  "2026-11-12": ["f10", "f11"],        // Del Puerto - Galeno
  "2026-11-13": ["f13", "f16"],        // Del Barrio - García
  "2026-11-14": ["f1", "f2", "f6"],    // Zandonadi - Barresi - Ausili
  "2026-11-15": ["f1", "f17", "f20"],  // Zandonadi - Pereyra - Del León
  "2026-11-16": ["f4", "f18"],         // Fontanarrosa - Palavecino
  "2026-11-17": ["f7", "f20"],         // Bussinelli - Del León
  "2026-11-18": ["f15", "f8"],         // Argentina - Maciel
  "2026-11-19": ["f6", "f2"],          // Ausili - Barresi
  "2026-11-20": ["f19", "f17"],        // Punta Alta - Pereyra
  "2026-11-21": ["f13", "f20", "f7"],  // Del Barrio - Del León - Bussinelli
  "2026-11-22": ["f5", "f6", "f8"],    // De Dios - Ausili - Maciel
  "2026-11-23": ["f10", "f11"],        // Del Puerto - Galeno
  "2026-11-24": ["f12", "f16"],        // Curie - García
  "2026-11-25": ["f14", "f18"],        // Marqués - Palavecino
  "2026-11-26": ["f5", "f2"],          // De Dios - Barresi
  "2026-11-27": ["f8", "f9"],          // Maciel - Veron
  "2026-11-28": ["f12", "f5", "f16"],  // Curie - De Dios - García
  "2026-11-29": ["f12", "f2", "f16"],  // Curie - Barresi - García
  "2026-11-30": ["f1", "f2"],          // Zandonadi - Barresi

  // DICIEMBRE 2026 (Oficial Colegio de Farmacéuticos de Coronel Rosales - 08:30 a 08:30 hs)
  "2026-12-01": ["f3", "f19"],         // El Águila - Punta Alta
  "2026-12-02": ["f10", "f11"],        // Del Puerto - Galeno
  "2026-12-03": ["f12", "f13"],        // Curie - Del Barrio
  "2026-12-04": ["f4", "f14"],         // Fontanarrosa - Marqués
  "2026-12-06": ["f9", "f14", "f4"]    // Verón - Marqués - Fontanarrosa (cambio oficial)
};

// 10 Balanced rotation pairs for Punta Alta (covers central and outer zones)
export const PUNTA_ALTA_ROTATION_PAIRS: string[][] = [
  ["f8", "f16"],  // Maciel + García
  ["f14", "f18"], // Marqués + Palavecino
  ["f5", "f20"],  // De Dios + del León
  ["f8", "f9"],   // Maciel + Veron
  ["f15", "f3"],  // Argentina + El Águila
  ["f1", "f2"],   // Zandonadi + Barresi
  ["f4", "f6"],   // Fontanarrosa + Ausili
  ["f7", "f13"],  // Bussinelli + del Barrio
  ["f10", "f11"], // Nueva Farmacia del Puerto + Galeno
  ["f12", "f17"]  // Curie + Pereyra
];

export const VORTEX_CUSTOM_DUTY_STORAGE_KEY = 'vortex_custom_duty_pharmacies_v2';

/**
 * Extracts accurate local date/time parts for Punta Alta (America/Argentina/Buenos_Aires, UTC-3)
 */
export function getPuntaAltaTimeParts(inputDate: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  isBefore830AM: boolean;
  formattedTime: string;
} {
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Argentina/Buenos_Aires',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
    const parts = formatter.formatToParts(inputDate);
    const getVal = (type: string) => parts.find((p) => p.type === type)?.value || '0';
    const year = parseInt(getVal('year'), 10);
    const month = parseInt(getVal('month'), 10);
    const day = parseInt(getVal('day'), 10);
    const rawHour = parseInt(getVal('hour'), 10);
    const hour = rawHour === 24 ? 0 : rawHour;
    const minute = parseInt(getVal('minute'), 10);
    const isBefore830AM = hour < 8 || (hour === 8 && minute < 30);
    const formattedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} hs`;
    return { year, month, day, hour, minute, isBefore830AM, formattedTime };
  } catch {
    const year = inputDate.getFullYear();
    const month = inputDate.getMonth() + 1;
    const day = inputDate.getDate();
    const hour = inputDate.getHours();
    const minute = inputDate.getMinutes();
    const isBefore830AM = hour < 8 || (hour === 8 && minute < 30);
    const formattedTime = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} hs`;
    return { year, month, day, hour, minute, isBefore830AM, formattedTime };
  }
}

export {
  COLEGIO_PHARMACY_ALIASES,
  normalizeText,
  parseColegioDutyRoster
} from './colegioParser';

const VORTEX_CUSTOM_DUTY_META_KEY = 'vortex_custom_duty_meta_v2';

interface DutySyncMeta {
  pendingUpserts: Record<string, { pharmacyIds: string[]; updatedAt: number }>;
  pendingDeletes: Record<string, number>;
  syncedUpdatedAt: Record<string, number>;
}

function loadDutySyncMeta(): DutySyncMeta {
  try {
    if (typeof localStorage === 'undefined') {
      return { pendingUpserts: {}, pendingDeletes: {}, syncedUpdatedAt: {} };
    }
    const raw = localStorage.getItem(VORTEX_CUSTOM_DUTY_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        pendingUpserts: parsed?.pendingUpserts && typeof parsed.pendingUpserts === 'object' ? parsed.pendingUpserts : {},
        pendingDeletes: parsed?.pendingDeletes && typeof parsed.pendingDeletes === 'object' ? parsed.pendingDeletes : {},
        syncedUpdatedAt: parsed?.syncedUpdatedAt && typeof parsed.syncedUpdatedAt === 'object' ? parsed.syncedUpdatedAt : {}
      };
    }
  } catch {
    // ignore
  }
  return { pendingUpserts: {}, pendingDeletes: {}, syncedUpdatedAt: {} };
}

function saveDutySyncMeta(meta: DutySyncMeta): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(VORTEX_CUSTOM_DUTY_META_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
}

export function getPendingDutySyncCount(): number {
  const meta = loadDutySyncMeta();
  return Object.keys(meta.pendingUpserts).length + Object.keys(meta.pendingDeletes).length;
}

/**
 * Saves a user-confirmed override for duty pharmacies on a specific dateKey (YYYY-MM-DD)
 * to localStorage, Express dev server (if running), and Firebase Firestore (for Netlify & mobile).
 */
export async function saveCustomDutyOverride(
  dateKey: string,
  pharmacyIds: string[],
  adminPin?: string
): Promise<{ okLocal: boolean; syncedToCloud: boolean; syncedToServer: boolean; error?: string }> {
  let okLocal = false;
  const nowMs = Date.now();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY) || '{}';
      const store = JSON.parse(raw);
      store[dateKey] = pharmacyIds;
      localStorage.setItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY, JSON.stringify(store));

      const meta = loadDutySyncMeta();
      delete meta.pendingDeletes[dateKey];
      meta.pendingUpserts[dateKey] = { pharmacyIds, updatedAt: nowMs };
      saveDutySyncMeta(meta);

      okLocal = true;
      window.dispatchEvent(new CustomEvent('vortex_duty_updated', { detail: { dateKey, pharmacyIds } }));
    }
  } catch {
    // ignore local write failure
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminPin) {
    headers['x-admin-pin'] = adminPin;
  }

  const [serverRes, cloudRes] = await Promise.all([
    fetch('/api/pharmacies/duty-schedule', {
      method: 'POST',
      headers,
      body: JSON.stringify({ dateKey, pharmacyIds })
    })
      .then(async (res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        return res.ok && ct.includes('application/json');
      })
      .catch(() => false),
    saveDutyScheduleToFirestore(dateKey, pharmacyIds).catch((err) => ({
      ok: false,
      error: err instanceof Error ? err.message : 'Error al sincronizar con la nube.'
    }))
  ]);

  if (cloudRes.ok) {
    const meta = loadDutySyncMeta();
    delete meta.pendingUpserts[dateKey];
    meta.syncedUpdatedAt[dateKey] = Date.now();
    saveDutySyncMeta(meta);
  }

  return {
    okLocal,
    syncedToCloud: Boolean(cloudRes.ok),
    syncedToServer: Boolean(serverRes),
    error: !cloudRes.ok ? cloudRes.error : undefined
  };
}

/**
 * Saves a complete multi-day schedule to localStorage, Express server, and Firebase Firestore
 */
export async function saveFullDutySchedule(
  newSchedule: Record<string, string[]>,
  adminPin?: string
): Promise<{
  ok: boolean;
  syncedToCloud: boolean;
  syncedToServer: boolean;
  savedCount: number;
  error?: string;
}> {
  const nowMs = Date.now();
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY) || '{}';
      const store = { ...JSON.parse(raw), ...newSchedule };
      localStorage.setItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY, JSON.stringify(store));

      const meta = loadDutySyncMeta();
      for (const [dk, ids] of Object.entries(newSchedule)) {
        if (Array.isArray(ids) && ids.length > 0) {
          delete meta.pendingDeletes[dk];
          meta.pendingUpserts[dk] = { pharmacyIds: ids, updatedAt: nowMs };
        }
      }
      saveDutySyncMeta(meta);

      window.dispatchEvent(new CustomEvent('vortex_duty_updated', { detail: { schedule: newSchedule } }));
    }
  } catch {
    // ignore local error
  }

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminPin) {
    headers['x-admin-pin'] = adminPin;
  }

  const [serverOk, cloudRes] = await Promise.all([
    fetch('/api/pharmacies/duty-schedule', {
      method: 'POST',
      headers,
      body: JSON.stringify({ schedule: newSchedule })
    })
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        return res.ok && ct.includes('application/json');
      })
      .catch(() => false),
    saveBulkDutySchedulesToFirestore(newSchedule).catch((err) => ({
      ok: false,
      savedCount: 0,
      error: err instanceof Error ? err.message : 'Error al sincronizar con la nube.'
    }))
  ]);

  if (cloudRes.ok) {
    const meta = loadDutySyncMeta();
    for (const dk of Object.keys(newSchedule)) {
      delete meta.pendingUpserts[dk];
      meta.syncedUpdatedAt[dk] = Date.now();
    }
    saveDutySyncMeta(meta);
  }

  return {
    ok: Boolean(cloudRes.ok || serverOk),
    syncedToCloud: Boolean(cloudRes.ok),
    syncedToServer: Boolean(serverOk),
    savedCount: cloudRes.savedCount || Object.keys(newSchedule).length,
    error: !cloudRes.ok ? cloudRes.error : undefined
  };
}

/**
 * Synchronizes duty schedule from Firebase Firestore (global cloud) and Express server API
 * into localStorage so Netlify and all mobile devices receive the latest confirmed schedule.
 */
export async function syncDutyScheduleFromServer(): Promise<Record<string, string[]>> {
  const fetchExpressSchedule = async (): Promise<Record<string, string[]> | null> => {
    try {
      const res = await fetch('/api/pharmacies/duty-schedule', { cache: 'no-store' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || !ct.includes('application/json')) return null;
      const data = await res.json();
      if (data && data.schedule && typeof data.schedule === 'object') {
        return data.schedule as Record<string, string[]>;
      }
    } catch {
      // Express not reachable (e.g. static Netlify hosting)
    }
    return null;
  };

  const [cloudDocsRes, expressScheduleRes] = await Promise.allSettled([
    fetchDutySchedulesFromFirestore(),
    fetchExpressSchedule()
  ]);

  const cloudDocs = cloudDocsRes.status === 'fulfilled' ? cloudDocsRes.value : [];
  const expressSchedule = expressScheduleRes.status === 'fulfilled' ? expressScheduleRes.value : null;

  if (cloudDocs.length === 0 && !expressSchedule) {
    return getCustomDutyOverrides();
  }

  const remoteSchedule: Record<string, string[]> = {};
  const cloudTimestamps: Record<string, number> = {};

  if (expressSchedule) {
    for (const [dk, ids] of Object.entries(expressSchedule)) {
      if (Array.isArray(ids) && ids.length > 0) {
        remoteSchedule[dk] = ids;
      }
    }
  }

  // Cloud (Firestore) overrides static/express values whenever present
  for (const docItem of cloudDocs) {
    remoteSchedule[docItem.dateKey] = docItem.pharmacyIds;
    cloudTimestamps[docItem.dateKey] = Date.parse(docItem.updatedAt || '') || 0;
  }

  const meta = loadDutySyncMeta();
  const finalSchedule: Record<string, string[]> = { ...remoteSchedule };

  // Keep only newer unsynced local edits that have not yet been overwritten by a newer cloud save
  for (const [dk, pending] of Object.entries(meta.pendingUpserts)) {
    const cloudTime = cloudTimestamps[dk] || 0;
    if (pending.updatedAt > cloudTime) {
      finalSchedule[dk] = pending.pharmacyIds;
    } else {
      delete meta.pendingUpserts[dk];
    }
  }

  // Keep only newer unsynced local deletes until confirmed deleted in cloud
  for (const [dk, deletedAt] of Object.entries(meta.pendingDeletes)) {
    if (!remoteSchedule[dk]) {
      delete meta.pendingDeletes[dk];
    } else {
      const cloudTime = cloudTimestamps[dk] || 0;
      if (deletedAt > cloudTime) {
        delete finalSchedule[dk];
      } else {
        delete meta.pendingDeletes[dk];
      }
    }
  }

  saveDutySyncMeta(meta);

  try {
    if (typeof localStorage !== 'undefined') {
      const prevRaw = localStorage.getItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY) || '{}';
      const nextRaw = JSON.stringify(finalSchedule);
      localStorage.setItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY, nextRaw);
      if (prevRaw !== nextRaw) {
        window.dispatchEvent(new CustomEvent('vortex_duty_updated', { detail: { schedule: finalSchedule } }));
      }
    }
  } catch {
    // ignore storage quota errors
  }

  return finalSchedule;
}

/**
 * Pushes any locally saved pending duty overrides or deletions up to Firebase Firestore once admin signs in.
 */
export async function syncPendingDutyOverridesToCloud(): Promise<{
  pushedCount: number;
  deletedCount: number;
  error?: string;
}> {
  const meta = loadDutySyncMeta();
  const upserts = Object.entries(meta.pendingUpserts);
  const deletes = Object.keys(meta.pendingDeletes);

  if (upserts.length === 0 && deletes.length === 0) {
    return { pushedCount: 0, deletedCount: 0 };
  }

  let pushedCount = 0;
  let deletedCount = 0;
  let firstError: string | undefined;

  if (upserts.length > 0) {
    const scheduleToPush: Record<string, string[]> = {};
    for (const [dk, entry] of upserts) {
      scheduleToPush[dk] = entry.pharmacyIds;
    }
    const res = await saveBulkDutySchedulesToFirestore(scheduleToPush);
    pushedCount = res.savedCount;
    if (res.ok) {
      for (const [dk] of upserts) {
        delete meta.pendingUpserts[dk];
        meta.syncedUpdatedAt[dk] = Date.now();
      }
    } else if (res.error) {
      firstError = res.error;
    }
  }

  for (const dk of deletes) {
    const res = await deleteDutyScheduleFromFirestore(dk);
    if (res.ok) {
      deletedCount++;
      delete meta.pendingDeletes[dk];
    } else if (!firstError && res.error) {
      firstError = res.error;
    }
  }

  saveDutySyncMeta(meta);
  if (pushedCount > 0 || deletedCount > 0) {
    window.dispatchEvent(new CustomEvent('vortex_duty_updated'));
  }

  return { pushedCount, deletedCount, error: firstError };
}

/**
 * Resets user-confirmed override for a specific dateKey (or clears all local overrides)
 * and deletes the override from Express + Firestore cloud.
 */
export async function clearCustomDutyOverride(
  dateKey?: string,
  adminPin?: string
): Promise<{ syncedToCloud: boolean; syncedToServer: boolean; error?: string }> {
  try {
    if (typeof localStorage !== 'undefined') {
      const meta = loadDutySyncMeta();
      if (!dateKey) {
        localStorage.removeItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY);
        meta.pendingUpserts = {};
        meta.pendingDeletes = {};
      } else {
        const raw = localStorage.getItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY) || '{}';
        const store = JSON.parse(raw);
        delete store[dateKey];
        localStorage.setItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY, JSON.stringify(store));
        delete meta.pendingUpserts[dateKey];
        meta.pendingDeletes[dateKey] = Date.now();
      }
      saveDutySyncMeta(meta);
      window.dispatchEvent(new CustomEvent('vortex_duty_updated', { detail: { dateKey } }));
    }
  } catch {
    // ignore
  }

  if (!dateKey) {
    return { syncedToCloud: false, syncedToServer: false };
  }

  const headers: Record<string, string> = {};
  if (adminPin) {
    headers['x-admin-pin'] = adminPin;
  }

  const [serverOk, cloudRes] = await Promise.all([
    fetch(`/api/pharmacies/duty-schedule/${encodeURIComponent(dateKey)}`, {
      method: 'DELETE',
      headers
    })
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        return res.ok && ct.includes('application/json');
      })
      .catch(() => false),
    deleteDutyScheduleFromFirestore(dateKey).catch((err) => ({
      ok: false,
      error: err instanceof Error ? err.message : 'Error al borrar en la nube.'
    }))
  ]);

  if (cloudRes.ok) {
    const meta = loadDutySyncMeta();
    delete meta.pendingDeletes[dateKey];
    saveDutySyncMeta(meta);
  }

  return {
    syncedToCloud: Boolean(cloudRes.ok),
    syncedToServer: Boolean(serverOk),
    error: !cloudRes.ok ? cloudRes.error : undefined
  };
}

export function getCustomDutyOverrides(): Record<string, string[]> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(VORTEX_CUSTOM_DUTY_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export interface DutyShiftInfo {
  pharmacyIds: string[];
  isOfficial: boolean;
  isCustomOverride: boolean;
  dateKey: string;
  shiftLabel: string;
  isNightShift: boolean;
  activeWindow: string;
  currentTimeInPuntaAlta: string;
}

function formatRelativeDutyDayLabel(target: Date, calendarToday: Date): string {
  const diffDays = Math.round((target.getTime() - calendarToday.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays === -1) return 'ayer';
  if (diffDays === 0) return 'hoy';
  if (diffDays === 1) return 'mañana';
  return target.toLocaleDateString('es-AR', { weekday: 'short', day: 'numeric', month: 'numeric' });
}

function resolveDutyByShiftStart(
  shiftStart: Date,
  shiftOffset: number,
  paTime: ReturnType<typeof getPuntaAltaTimeParts>
): DutyShiftInfo {
  const y = shiftStart.getFullYear();
  const m = String(shiftStart.getMonth() + 1).padStart(2, '0');
  const d = String(shiftStart.getDate()).padStart(2, '0');
  const dateKey = `${y}-${m}-${d}`;
  const monthDayKey = `2026-${m}-${d}`;

  const shiftEnd = new Date(shiftStart);
  shiftEnd.setDate(shiftEnd.getDate() + 1);

  const calendarToday = new Date(paTime.year, paTime.month - 1, paTime.day, 12, 0, 0, 0);
  const startLabel = formatRelativeDutyDayLabel(shiftStart, calendarToday);
  const endLabel = formatRelativeDutyDayLabel(shiftEnd, calendarToday);
  const dayName = shiftStart.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

  const startPrefix = startLabel === 'hoy' || startLabel === 'ayer' || startLabel === 'mañana' ? `De ${startLabel}` : `Del ${startLabel}`;
  const endPrefix = endLabel === 'hoy' || endLabel === 'ayer' || endLabel === 'mañana' ? `a ${endLabel}` : `al ${endLabel}`;
  const activeWindow = `${startPrefix} 08:30 hs ${endPrefix} 08:30 hs`;

  const isNightShift = shiftOffset === 0 && paTime.isBefore830AM;

  let shiftLabel = '';
  if (shiftOffset === 0) {
    shiftLabel = isNightShift
      ? `Guardia nocturna activa (hasta 08:30 hs) · Turno del ${dayName}`
      : `Guardia 24 hs abierta ahora · Turno del ${dayName}`;
  } else if (shiftOffset === 1) {
    shiftLabel = paTime.isBefore830AM
      ? `Próximo turno (inicia hoy 08:30 hs) · ${dayName}`
      : `Próximo turno (inicia mañana 08:30 hs) · ${dayName}`;
  } else if (shiftOffset === -1) {
    shiftLabel = `Turno anterior · ${dayName}`;
  } else if (shiftOffset > 1) {
    shiftLabel = `En ${shiftOffset} días · Turno del ${dayName}`;
  } else {
    shiftLabel = `Hace ${Math.abs(shiftOffset)} días · Turno del ${dayName}`;
  }

  // 1. Check custom overrides from localStorage
  try {
    const overrides = getCustomDutyOverrides();
    if (overrides[dateKey] && overrides[dateKey].length > 0) {
      return {
        pharmacyIds: overrides[dateKey],
        isOfficial: true,
        isCustomOverride: true,
        dateKey,
        shiftLabel: `${shiftLabel} (Confirmado)`,
        isNightShift,
        activeWindow,
        currentTimeInPuntaAlta: paTime.formattedTime
      };
    }
  } catch {}

  // 2. Check official table by exact date key (e.g. 2026-10-26)
  if (TURNOS_PUNTA_ALTA[dateKey]) {
    return {
      pharmacyIds: TURNOS_PUNTA_ALTA[dateKey],
      isOfficial: true,
      isCustomOverride: false,
      dateKey,
      shiftLabel,
      isNightShift,
      activeWindow,
      currentTimeInPuntaAlta: paTime.formattedTime
    };
  }

  // 3. Check official table by month-day
  if (TURNOS_PUNTA_ALTA[monthDayKey]) {
    return {
      pharmacyIds: TURNOS_PUNTA_ALTA[monthDayKey],
      isOfficial: true,
      isCustomOverride: false,
      dateKey,
      shiftLabel,
      isNightShift,
      activeWindow,
      currentTimeInPuntaAlta: paTime.formattedTime
    };
  }

  // 4. Deterministic 10-pair cyclical rotation for any date
  const dayNumber = Math.floor(shiftStart.getTime() / (1000 * 60 * 60 * 24));
  const pairIndex = Math.abs(dayNumber) % PUNTA_ALTA_ROTATION_PAIRS.length;
  const pair = PUNTA_ALTA_ROTATION_PAIRS[pairIndex];

  return {
    pharmacyIds: pair,
    isOfficial: false,
    isCustomOverride: false,
    dateKey,
    shiftLabel,
    isNightShift,
    activeWindow,
    currentTimeInPuntaAlta: paTime.formattedTime
  };
}

/**
 * Returns duty pharmacy IDs for a shift offset relative to the currently active Punta Alta shift:
 * 0 = active shift right now, -1 = previous shift, +1 = next upcoming shift, etc.
 */
export function getDutyPharmaciesForShiftOffset(
  shiftOffset: number = 0,
  now: Date = new Date()
): DutyShiftInfo {
  const paTime = getPuntaAltaTimeParts(now);
  const activeStart = new Date(paTime.year, paTime.month - 1, paTime.day, 12, 0, 0, 0);
  if (paTime.isBefore830AM) {
    activeStart.setDate(activeStart.getDate() - 1);
  }
  const targetStart = new Date(activeStart);
  targetStart.setDate(targetStart.getDate() + shiftOffset);
  return resolveDutyByShiftStart(targetStart, shiftOffset, paTime);
}

/**
 * Returns duty pharmacy IDs for any given date and time.
 * In Punta Alta, shifts run from 08:30 hs to 08:30 hs the next day.
 */
export function getDutyPharmaciesForDate(
  date: Date = new Date(),
  shiftPreference?: 'active_now' | 'next_shift'
): DutyShiftInfo {
  const nowPa = getPuntaAltaTimeParts(new Date());
  const datePa = getPuntaAltaTimeParts(date);

  const activeStart = new Date(nowPa.year, nowPa.month - 1, nowPa.day, 12, 0, 0, 0);
  if (nowPa.isBefore830AM) {
    activeStart.setDate(activeStart.getDate() - 1);
  }

  const base = new Date(datePa.year, datePa.month - 1, datePa.day, 12, 0, 0, 0);
  if (shiftPreference === 'next_shift') {
    if (!datePa.isBefore830AM) {
      base.setDate(base.getDate() + 1);
    }
  } else if (datePa.isBefore830AM) {
    base.setDate(base.getDate() - 1);
  }

  const offset = Math.round((base.getTime() - activeStart.getTime()) / (1000 * 60 * 60 * 24));
  return resolveDutyByShiftStart(base, offset, nowPa);
}

export type DutyDaySource = 'override' | 'official' | 'rotation';

export interface DutyMonthDayBreakdown {
  dateKey: string;
  dayNumber: number;
  weekdayShort: string;
  pharmacyIds: string[];
  basePharmacyIds: string[];
  baseSource: 'official' | 'rotation';
  activeSource: DutyDaySource;
  hasOverride: boolean;
  isModifiedFromBase: boolean;
  isSyncedInCloud: boolean;
  cloudUpdatedAt: string | null;
  isPendingSync: boolean;
  isActiveShiftNow: boolean;
}

/**
 * Builds a complete day-by-day audit breakdown for any month/year,
 * comparing active overrides vs. official/base rotation and Firestore sync state.
 */
export function getDutyMonthBreakdown(
  year: number,
  month: number,
  cloudDocs: DutyScheduleDoc[] = []
): DutyMonthDayBreakdown[] {
  const daysInMonth = new Date(year, month, 0).getDate();
  const overrides = getCustomDutyOverrides();
  const meta = loadDutySyncMeta();
  const activeShiftNow = getDutyPharmaciesForShiftOffset(0);

  const cloudByDate = new Map<string, DutyScheduleDoc>();
  for (const docItem of cloudDocs) {
    if (docItem?.dateKey) {
      cloudByDate.set(docItem.dateKey, docItem);
    }
  }

  const rows: DutyMonthDayBreakdown[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const shiftStart = new Date(year, month - 1, day, 12, 0, 0, 0);
    const mStr = String(month).padStart(2, '0');
    const dStr = String(day).padStart(2, '0');
    const dateKey = `${year}-${mStr}-${dStr}`;
    const monthDayKey = `2026-${mStr}-${dStr}`;

    let basePharmacyIds: string[];
    let baseSource: 'official' | 'rotation';
    if (TURNOS_PUNTA_ALTA[dateKey]) {
      basePharmacyIds = [...TURNOS_PUNTA_ALTA[dateKey]];
      baseSource = 'official';
    } else if (TURNOS_PUNTA_ALTA[monthDayKey]) {
      basePharmacyIds = [...TURNOS_PUNTA_ALTA[monthDayKey]];
      baseSource = 'official';
    } else {
      const dayEpoch = Math.floor(shiftStart.getTime() / (1000 * 60 * 60 * 24));
      const pairIndex = Math.abs(dayEpoch) % PUNTA_ALTA_ROTATION_PAIRS.length;
      basePharmacyIds = [...PUNTA_ALTA_ROTATION_PAIRS[pairIndex]];
      baseSource = 'rotation';
    }

    const overrideIds =
      Array.isArray(overrides[dateKey]) && overrides[dateKey].length > 0
        ? [...overrides[dateKey]]
        : null;
    const hasOverride = Boolean(overrideIds);
    const pharmacyIds = overrideIds || basePharmacyIds;
    const activeSource: DutyDaySource = hasOverride ? 'override' : baseSource;

    const normalizedActive = [...pharmacyIds].sort().join(',');
    const normalizedBase = [...basePharmacyIds].sort().join(',');
    const isModifiedFromBase = hasOverride && normalizedActive !== normalizedBase;

    const cloudDoc = cloudByDate.get(dateKey);
    const isPendingSync = Boolean(meta.pendingUpserts[dateKey] || meta.pendingDeletes[dateKey]);
    const weekdayShort = shiftStart
      .toLocaleDateString('es-AR', { weekday: 'short' })
      .replace('.', '')
      .slice(0, 3);

    rows.push({
      dateKey,
      dayNumber: day,
      weekdayShort: weekdayShort.charAt(0).toUpperCase() + weekdayShort.slice(1),
      pharmacyIds,
      basePharmacyIds,
      baseSource,
      activeSource,
      hasOverride,
      isModifiedFromBase,
      isSyncedInCloud: Boolean(cloudDoc),
      cloudUpdatedAt: cloudDoc?.updatedAt || null,
      isPendingSync,
      isActiveShiftNow: activeShiftNow.dateKey === dateKey
    });
  }

  return rows;
}

// Emergency Services in Punta Alta
export const EMERGENCY_SERVICES: EmergencyContact[] = [
  {
    id: "911",
    title: "Policía y Emergencias",
    subtitle: "Policía Comunal · Comando de Patrullas",
    number: "911",
    directDial: "911",
    icon: "🚨",
    category: "police",
    color: "from-red-600 to-rose-700",
    mapQuery: "Comisaría Punta Alta"
  },
  {
    id: "107",
    title: "Ambulancia y Salud",
    subtitle: "Urgencias Médicas · Punta Alta",
    number: "107",
    directDial: "107",
    icon: "🚑",
    category: "medical",
    color: "from-emerald-600 to-green-700",
    mapQuery: "Hospital Municipal Eva Peron Punta Alta"
  },
  {
    id: "100",
    title: "Bomberos Voluntarios",
    subtitle: "Cuartel Central · Mitre 537",
    number: "100",
    directDial: "100",
    icon: "🔥",
    category: "fire",
    color: "from-amber-600 to-orange-700",
    mapQuery: "Bomberos Voluntarios Punta Alta"
  },
  {
    id: "103",
    title: "Defensa Civil",
    subtitle: "Coronel Rosales · Temporal / Inundación",
    number: "103",
    directDial: "103",
    icon: "⛑️",
    category: "civil",
    color: "from-blue-600 to-indigo-700",
    mapQuery: "Defensa Civil Punta Alta"
  },
  {
    id: "hnpb",
    title: "Hospital Naval Puerto Belgrano",
    subtitle: "Guardia Médica 24hs · Base Naval",
    number: "(02932) 48-9600",
    directDial: "02932489600",
    icon: "🏥",
    category: "naval",
    color: "from-cyan-700 to-blue-800",
    mapQuery: "Hospital Naval Puerto Belgrano"
  },
  {
    id: "hosp_muni",
    title: "Hospital Municipal Eva Perón",
    subtitle: "Guardia Adultos y Pediátrica · Uriburu 650",
    number: "(02932) 42-1222",
    directDial: "02932421222",
    icon: "🩺",
    category: "medical",
    color: "from-teal-600 to-emerald-800",
    mapQuery: "Hospital Eva Peron Uriburu 650 Punta Alta"
  }
];

// Transport Services (Remis 24hs)
export const TRANSPORT_SERVICES = [
  {
    id: "remis_centro",
    name: "Remis Centro 24 Horas",
    address: "Espora e/ Rivadavia y Murature, Punta Alta",
    phone: "(02932) 43-9000",
    directDial: "02932439000",
    whatsapp: "5492932439000",
    description: "Servicio de remis las 24 horas en Punta Alta, Puerto Belgrano y zona."
  },
  {
    id: "remis_belgrano",
    name: "Remis Belgrano",
    address: "Paso 860, Punta Alta",
    phone: "(02932) 42-1111",
    directDial: "02932421111",
    whatsapp: "5492932421111",
    description: "Flota de remises disponible día y noche para traslados locales y a Bahía Blanca."
  }
];

/**
 * Verified 24h Hospitals and all 13 primary care Salas Médicas (CAPS)
 * dependent on Hospital Municipal Eva Perón / Secretaría de Salud de Coronel Rosales.
 * Sources: Región Sanitaria I (regionsanitaria1.ar), Municipio de Coronel Rosales (mcr.gob.ar), OSM Nominatim.
 */
export const PUNTA_ALTA_HEALTH_CENTERS: HealthCenter[] = [
  {
    id: "hosp-eva-peron",
    name: "Hospital Municipal Eva Perón",
    shortNeighborhood: "Hospital Central",
    address: "Uriburu 650",
    locality: "Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8766462,
    lng: -62.0669552,
    serviceGroup: "guardia",
    roleLabel: "Guardia 24 hs · Hospital Central",
    phoneDisplay: "(02932) 42-1222",
    directDial: "02932421222",
    secondaryPhoneDisplay: "(02932) 42-2955",
    secondaryDirectDial: "02932422955",
    hoursSummary: "Guardia Adultos y Pediátrica las 24 hs · Turnos y consultorios externos municipales.",
    specialties: ["Guardia 24 hs", "Pediatría", "Clínica Médica", "Emergencias"],
    notes: "Centro municipal de referencia del partido. Coordina la red de 13 Salas Médicas (CAPS).",
    mapQuery: "Hospital Municipal Eva Peron, Uriburu 650, Punta Alta"
  },
  {
    id: "hosp-naval",
    name: "Hospital Naval Puerto Belgrano",
    shortNeighborhood: "Base Naval Puerto Belgrano",
    address: "Av. al Hospital Naval",
    locality: "Puerto Belgrano",
    areaGroup: "punta_alta",
    lat: -38.8919538,
    lng: -62.0939923,
    serviceGroup: "guardia",
    roleLabel: "Guardia 24 hs · Puerto Belgrano",
    phoneDisplay: "(02932) 48-9600",
    directDial: "02932489600",
    hoursSummary: "Guardia médica 24 hs · Atención de emergencias.",
    specialties: ["Guardia 24 hs", "Emergencias"],
    mapQuery: "Hospital Naval Puerto Belgrano, Punta Alta"
  },
  {
    id: "caps-ciudad-atlantida",
    name: "Sala Médica Ciudad Atlántida",
    shortNeighborhood: "Ciudad Atlántida",
    address: "General Paz 150",
    locality: "Ciudad Atlántida · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8838366,
    lng: -62.0650241,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 42-6803",
    directDial: "02932426803",
    hoursSummary: "Enfermería: lun a vie 7:00 a 15:00 hs · Pediatría: mar y jue 8:00 a 12:00 hs.",
    specialties: ["Enfermería", "Pediatría"],
    mapQuery: "General Paz 150, Punta Alta"
  },
  {
    id: "caps-av-tucuman",
    name: "CAPS / Sala Médica Av. Tucumán",
    shortNeighborhood: "Zona Sur / Villa Laura",
    address: "Av. Tucumán 829",
    locality: "Villa Laura · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8878141,
    lng: -62.0554826,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    hoursSummary: "Vacunatorio y atención general: lun a vie 7:30 a 14:00 hs · Clínica, pediatría, odontología y psicología con días programados.",
    specialties: ["Enfermería", "Vacunatorio", "Clínica Médica", "Pediatría", "Odontología", "Psicología"],
    notes: "Sin línea fija publicada en Región Sanitaria I; turnos y consultas presenciales en la sala.",
    mapQuery: "Av. Tucuman 829, Punta Alta"
  },
  {
    id: "caps-villa-laura",
    name: "Sala Médica Villa Laura",
    shortNeighborhood: "Villa Laura",
    address: "Dufourq y Rosario (Dufourq 2165)",
    locality: "Villa Laura · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8788663,
    lng: -62.051695,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 15-616485",
    directDial: "02932616485",
    hoursSummary: "Enfermería: lun a vie 7:00 a 13:00 hs · Pediatría: mié y vie 8:00 a 12:00 hs · Odontología: lun a jue 7:00 a 12:00 hs.",
    specialties: ["Enfermería", "Pediatría", "Odontología", "Trabajo Social"],
    mapQuery: "Dufourq y Rosario, Punta Alta, Buenos Aires"
  },
  {
    id: "caps-ing-luiggi",
    name: "Sala Médica Ingeniero Luiggi",
    shortNeighborhood: "Atepam / Luiggi",
    address: "De la Madre 1050 / 1080 (Atepam)",
    locality: "Atepam / Luiggi · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8670559,
    lng: -62.0729911,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 42-5648",
    directDial: "02932425648",
    hoursSummary: "Enfermería: lun a vie 6:00 a 13:00 hs (y lun/mié/vie 14:00 a 17:00 hs) · Vacunatorio: 7:30 a 16:30 hs · Pediatría: lun a vie 8:00 a 12:00 hs.",
    specialties: ["Enfermería", "Vacunatorio", "Pediatría"],
    mapQuery: "CAPS Luiggi Atepam, De la Madre 1080, Punta Alta, Buenos Aires"
  },
  {
    id: "caps-el-trebol",
    name: "Sala Médica El Trébol",
    shortNeighborhood: "Barrio El Trébol · Villa Mora (CAPS Nº 2)",
    address: "Hipólito Yrigoyen 1750 / 1754",
    locality: "Barrio El Trébol · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8819386,
    lng: -62.057552,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 61-5571",
    directDial: "02932615571",
    hoursSummary: "Enfermería y vacunatorio: lun a vie 7:30 a 15:00 hs.",
    specialties: ["Enfermería", "Vacunatorio"],
    mapQuery: "Hipolito Yrigoyen 1750, Punta Alta, Buenos Aires"
  },
  {
    id: "caps-el-congreso",
    name: "Sala Médica El Congreso",
    shortNeighborhood: "Barrio El Congreso",
    address: "Corrientes 1051",
    locality: "Barrio El Congreso · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8914467,
    lng: -62.0604387,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    hoursSummary: "Enfermería y pediatría: mar y vie 8:00 a 13:00 hs.",
    specialties: ["Enfermería", "Pediatría"],
    notes: "Sin línea fija oficial asignada en Región Sanitaria I; consultas presenciales o vía Hospital Eva Perón.",
    mapQuery: "Corrientes 1051, Punta Alta"
  },
  {
    id: "caps-los-rosales",
    name: "Sala Médica Los Rosales",
    shortNeighborhood: "Barrio Los Rosales",
    address: "12 de Octubre 646",
    locality: "Barrio Los Rosales · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8932139,
    lng: -62.0670438,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 43-4583",
    directDial: "02932434583",
    hoursSummary: "Atención primaria y enfermería barrial; confirmar horarios de especialidades por teléfono.",
    specialties: ["Enfermería", "Atención Primaria"],
    mapQuery: "12 de Octubre 646, Punta Alta"
  },
  {
    id: "caps-nueva-bahia",
    name: "Sala Médica Nueva Bahía Blanca",
    shortNeighborhood: "Nueva Bahía Blanca",
    address: "Tierra del Fuego 584",
    locality: "Nueva Bahía Blanca · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8662926,
    lng: -62.0611373,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 15-618198",
    directDial: "02932618198",
    hoursSummary: "Enfermería y vacunatorio: lun a vie 7:00 a 15:00 hs · Clínica médica: lun, mié, jue y vie 8:00 a 12:00 hs · Odontología: mar y jue 8:00 a 12:00 hs.",
    specialties: ["Enfermería", "Vacunatorio", "Clínica Médica", "Odontología", "Psicología"],
    mapQuery: "Tierra del Fuego 584, Punta Alta"
  },
  {
    id: "caps-centenario",
    name: "Sala Médica Barrio Centenario",
    shortNeighborhood: "Barrio Centenario",
    address: "Mario Vicente Curzi / Dr. Carlos Solari",
    locality: "Barrio Centenario · Punta Alta",
    areaGroup: "punta_alta",
    lat: -38.8613793,
    lng: -62.0811959,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    hoursSummary: "Consultorios barriales; turnos presenciales o coordinación vía Secretaría de Salud.",
    specialties: ["Atención Primaria", "Consultorios"],
    notes: "Sin línea fija centralizada publicada; consultar presencialmente o vía Hospital Eva Perón.",
    mapQuery: "Mario Vicente Curzi, Barrio Centenario, Punta Alta"
  },
  {
    id: "caps-villa-del-mar",
    name: "Sala Médica Villa del Mar",
    shortNeighborhood: "Villa del Mar",
    address: "Rivadavia 355",
    locality: "Villa del Mar",
    areaGroup: "partido",
    lat: -38.8533368,
    lng: -62.1171048,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 42-3250",
    directDial: "02932423250",
    hoursSummary: "Enfermería: lun a vie 7:00 a 17:00 hs · Vacunatorio: lun a vie 8:00 a 14:00 hs · Pediatría: lun 8:00 a 12:00 hs.",
    specialties: ["Enfermería", "Vacunatorio", "Pediatría"],
    mapQuery: "Rivadavia 355, Villa del Mar, Coronel Rosales, Buenos Aires"
  },
  {
    id: "caps-villa-arias",
    name: "Sala Médica Villa General Arias",
    shortNeighborhood: "Villa General Arias",
    address: "Miguel Cané y Panamá",
    locality: "Villa General Arias",
    areaGroup: "partido",
    lat: -38.8095614,
    lng: -62.1020264,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 49-3219",
    directDial: "02932493219",
    hoursSummary: "Enfermería y vacunatorio: lun a vie 7:30 a 20:00 hs.",
    specialties: ["Enfermería", "Vacunatorio"],
    mapQuery: "Miguel Cane y Panama, Villa General Arias, Coronel Rosales, Buenos Aires"
  },
  {
    id: "caps-pehuen-co",
    name: "Sala Médica Pehuen-Có",
    shortNeighborhood: "Balneario Pehuen-Có",
    address: "Villanueva y Espora",
    locality: "Pehuen-Có",
    areaGroup: "partido",
    lat: -38.9950473,
    lng: -61.5529783,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 49-7110",
    directDial: "02932497110",
    hoursSummary: "Guardia de enfermería 24 hs · Médico clínico: lun a vie 9:00 a 12:00 hs · Odontología: lun y vie 8:00 a 13:00 hs.",
    specialties: ["Enfermería 24 hs", "Clínica Médica", "Odontología"],
    mapQuery: "Sala Medica, Villanueva y Espora, Pehuen Co, Coronel Rosales, Buenos Aires"
  },
  {
    id: "caps-bajo-hondo",
    name: "Sala Médica Bajo Hondo",
    shortNeighborhood: "Bajo Hondo",
    address: "Enzo Testani (Dr. Testoni) S/N",
    locality: "Bajo Hondo",
    areaGroup: "partido",
    lat: -38.7624492,
    lng: -61.9213665,
    serviceGroup: "caps",
    roleLabel: "CAPS · Depende de Hosp. Eva Perón",
    phoneDisplay: "(02932) 49-1134",
    directDial: "02932491134",
    hoursSummary: "Atención primaria rural; confirmar horarios de atención por teléfono o en la sala.",
    specialties: ["Enfermería", "Atención Primaria"],
    mapQuery: "Doctor Testoni, Bajo Hondo, Coronel Rosales, Buenos Aires"
  }
];

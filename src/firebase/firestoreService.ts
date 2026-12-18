import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  collection,
  getDocs,
  onSnapshot,
  query,
  orderBy,
  limit
} from 'firebase/firestore';
import { User } from 'firebase/auth';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import { MedicalRecord } from '../utils/medicalData';
import type { AuthorizedDeviceEntry } from '../utils/adminDevices';
import {
  type PrintedBatchEntry,
  sanitizePrintedBatchHistory
} from '../utils/batchPrintHistory';

export interface UserProfileData {
  userId: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  role: 'user' | 'admin';
  createdAt: string;
  updatedAt: string;
}

function stripUndefinedFields<T extends Record<string, unknown>>(obj: T): T {
  const cleaned: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      cleaned[k] = v;
    }
  }
  return cleaned as T;
}

/**
 * Creates or updates the user's profile document upon signing in
 */
export async function syncUserProfile(user: User): Promise<UserProfileData | null> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    const now = new Date().toISOString();
    const isAdminUser = user.email === 'omlupa@gmail.com' && user.emailVerified;

    let profile: UserProfileData;
    if (snap.exists()) {
      const data = snap.data() as UserProfileData;
      profile = {
        ...data,
        displayName: user.displayName || data.displayName || null,
        photoURL: user.photoURL || data.photoURL || null,
        role: isAdminUser ? 'admin' : (data.role || 'user'),
        updatedAt: now
      };
      await setDoc(ref, profile, { merge: true });
    } else {
      profile = {
        userId: user.uid,
        email: user.email,
        displayName: user.displayName || 'Usuario Vortex ID',
        photoURL: user.photoURL || null,
        role: isAdminUser ? 'admin' : 'user',
        createdAt: now,
        updatedAt: now
      };
      await setDoc(ref, profile);
    }
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return null;
  }
}

const KEYCHAIN_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

/**
 * Deletes a public keychain mirror document when unlinked
 */
export async function deleteKeychainFromFirestore(keychainId: string): Promise<void> {
  const cleanKey = keychainId.trim().toUpperCase().replace(/^#/, '');
  if (!cleanKey || !KEYCHAIN_ID_RE.test(cleanKey) || !auth.currentUser) return;
  const path = `keychains/${cleanKey}`;
  try {
    await deleteDoc(doc(db, 'keychains', cleanKey));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Saves medical record to Firestore under user's private collection
 * and mirrors public emergency data under /keychains/{keychainId} if keychainId exists
 */
export async function saveMedicalRecordToFirestore(
  record: MedicalRecord,
  userId: string
): Promise<boolean> {
  const userPath = `users/${userId}/medicalRecords/primary`;
  try {
    const userDocRef = doc(db, 'users', userId, 'medicalRecords', 'primary');
    const safeRecord: Record<string, unknown> = {
      keychainId: typeof record.keychainId === 'string' ? record.keychainId.trim().toUpperCase().replace(/^#/, '').slice(0, 32) : undefined,
      nombre: typeof record.nombre === 'string' ? record.nombre.slice(0, 160) : undefined,
      dni: typeof record.dni === 'string' ? record.dni.slice(0, 32) : undefined,
      domicilio: typeof record.domicilio === 'string' ? record.domicilio.slice(0, 200) : undefined,
      sexo: typeof record.sexo === 'string' ? record.sexo.slice(0, 32) : undefined,
      sangre: typeof record.sangre === 'string' ? record.sangre.slice(0, 16) : undefined,
      sangreLaboratorio: typeof record.sangreLaboratorio === 'string' ? record.sangreLaboratorio.slice(0, 160) : undefined,
      sangreCertificado: typeof record.sangreCertificado === 'string' ? record.sangreCertificado.slice(0, 160000) : undefined,
      donanteOrganos: record.donanteOrganos === 'si' || record.donanteOrganos === 'no' || record.donanteOrganos === '' ? record.donanteOrganos : undefined,
      donanteRegistro: typeof record.donanteRegistro === 'string' ? record.donanteRegistro.slice(0, 120) : undefined,
      donanteCertificado: typeof record.donanteCertificado === 'string' ? record.donanteCertificado.slice(0, 160000) : undefined,
      embarazada: typeof record.embarazada === 'boolean' ? record.embarazada : undefined,
      embarazoFum: typeof record.embarazoFum === 'string' ? record.embarazoFum.slice(0, 32) : undefined,
      embarazoObstetra: typeof record.embarazoObstetra === 'string' ? record.embarazoObstetra.slice(0, 200) : undefined,
      enf: typeof record.enf === 'string' ? record.enf.slice(0, 600) : undefined,
      med: typeof record.med === 'string' ? record.med.slice(0, 600) : undefined,
      obraSocial: typeof record.obraSocial === 'string' ? record.obraSocial.slice(0, 160) : undefined,
      doc: typeof record.doc === 'string' ? record.doc.slice(0, 160) : undefined,
      tel: typeof record.tel === 'string' ? record.tel.slice(0, 48) : undefined,
      cfam: typeof record.cfam === 'string' ? record.cfam.slice(0, 48) : undefined,
      cami: typeof record.cami === 'string' ? record.cami.slice(0, 48) : undefined,
      cmed: typeof record.cmed === 'string' ? record.cmed.slice(0, 48) : undefined,
      foto: typeof record.foto === 'string' ? record.foto.slice(0, 400000) : undefined,
      historialClinico: Array.isArray(record.historialClinico) ? record.historialClinico.slice(0, 40) : undefined,
      cirugiasPrevias: typeof record.cirugiasPrevias === 'string' ? record.cirugiasPrevias.slice(0, 600) : undefined,
      internacionesPrevias: typeof record.internacionesPrevias === 'string' ? record.internacionesPrevias.slice(0, 600) : undefined,
      antecedentesFamiliares: typeof record.antecedentesFamiliares === 'string' ? record.antecedentesFamiliares.slice(0, 600) : undefined,
      historialClinicoProtected: typeof record.historialClinicoProtected === 'boolean' ? record.historialClinicoProtected : undefined
    };
    const payload = stripUndefinedFields({
      ...safeRecord,
      userId,
      updatedAt: new Date().toISOString()
    });
    await setDoc(userDocRef, payload);

    // If record has a linked physical keychain ID (e.g. 0001, 0042), mirror to /keychains collection
    const cleanKey = typeof safeRecord.keychainId === 'string' ? safeRecord.keychainId : '';
    if (cleanKey && KEYCHAIN_ID_RE.test(cleanKey)) {
      const keychainPath = `keychains/${cleanKey}`;
      try {
        const keychainRef = doc(db, 'keychains', cleanKey);
        await setDoc(keychainRef, {
          ...payload,
          keychainId: cleanKey
        });
      } catch (kcErr) {
        handleFirestoreError(kcErr, OperationType.WRITE, keychainPath);
      }
    }

    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
    return false;
  }
}

/**
 * Loads the user's primary medical record from Firestore
 */
export async function loadMedicalRecordFromFirestore(
  userId: string
): Promise<MedicalRecord | null> {
  const userPath = `users/${userId}/medicalRecords/primary`;
  try {
    const userDocRef = doc(db, 'users', userId, 'medicalRecords', 'primary');
    const snap = await getDoc(userDocRef);
    if (snap.exists()) {
      return snap.data() as MedicalRecord;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
    return null;
  }
}

/**
 * Loads emergency card by keychain ID directly from Firestore (scanned via QR)
 */
export async function fetchKeychainFromFirestore(
  keychainId: string
): Promise<MedicalRecord | null> {
  const cleanKey = keychainId.trim().toUpperCase().replace(/^#/, '');
  if (!cleanKey || !KEYCHAIN_ID_RE.test(cleanKey)) {
    return null;
  }
  const path = `keychains/${cleanKey}`;
  try {
    const ref = doc(db, 'keychains', cleanKey);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as MedicalRecord;
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
    return null;
  }
}

export interface DutyScheduleDoc {
  dateKey: string;
  pharmacyIds: string[];
  updatedAt: string;
}

const DUTY_DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function sanitizeDutyIds(ids: unknown): string[] {
  if (!Array.isArray(ids)) return [];
  return ids
    .filter((id): id is string => typeof id === 'string')
    .map((id) => id.trim().slice(0, 32))
    .filter((id) => /^[a-zA-Z0-9_-]+$/.test(id))
    .slice(0, 20);
}

/**
 * Fetches duty pharmacy schedules from Firestore (readable publicly for Netlify & mobile devices)
 */
export async function fetchDutySchedulesFromFirestore(): Promise<DutyScheduleDoc[]> {
  const path = 'dutySchedules';
  try {
    const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(120));
    const snap = await getDocs(q);
    const docs: DutyScheduleDoc[] = [];
    snap.forEach((d) => {
      const data = d.data() as Partial<DutyScheduleDoc>;
      const dateKey = typeof data?.dateKey === 'string' ? data.dateKey : d.id;
      const pharmacyIds = sanitizeDutyIds(data?.pharmacyIds);
      if (DUTY_DATE_KEY_RE.test(dateKey) && pharmacyIds.length > 0) {
        docs.push({
          dateKey,
          pharmacyIds,
          updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : ''
        });
      }
    });
    return docs;
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // keep non-fatal on offline/initial load
    }
    return [];
  }
}

/**
 * Saves duty schedule for a single date to Firestore (admin operation)
 */
export async function saveDutyScheduleToFirestore(
  dateKey: string,
  pharmacyIds: string[]
): Promise<{ ok: boolean; error?: string }> {
  const cleanDateKey = dateKey.trim();
  const cleanIds = sanitizeDutyIds(pharmacyIds);
  const path = `dutySchedules/${cleanDateKey}`;

  if (!DUTY_DATE_KEY_RE.test(cleanDateKey) || cleanIds.length === 0) {
    return { ok: false, error: 'Fecha o farmacias inválidas para sincronizar.' };
  }

  if (!auth.currentUser) {
    return {
      ok: false,
      error: 'Conectá Google Admin (omlupa@gmail.com) para publicar la guardia en Netlify y celulares.'
    };
  }

  try {
    const ref = doc(db, 'dutySchedules', cleanDateKey);
    await setDoc(ref, {
      dateKey: cleanDateKey,
      pharmacyIds: cleanIds,
      updatedAt: new Date().toISOString()
    });
    return { ok: true };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    try {
      handleFirestoreError(error, OperationType.WRITE, path);
    } catch {
      // structured telemetry logged inside handleFirestoreError
    }
    if (/permission/i.test(rawMsg)) {
      return {
        ok: false,
        error: `Permiso denegado en Firestore: iniciá sesión con omlupa@gmail.com (${auth.currentUser?.email || 'sin email'}).`
      };
    }
    return { ok: false, error: `No se pudo publicar en la nube: ${rawMsg.slice(0, 120)}` };
  }
}

/**
 * Deletes a custom duty schedule override from Firestore (restoring official rotation/table)
 */
export async function deleteDutyScheduleFromFirestore(
  dateKey: string
): Promise<{ ok: boolean; error?: string }> {
  const cleanDateKey = dateKey.trim();
  const path = `dutySchedules/${cleanDateKey}`;

  if (!DUTY_DATE_KEY_RE.test(cleanDateKey)) {
    return { ok: false, error: 'Fecha inválida.' };
  }
  if (!auth.currentUser) {
    return {
      ok: false,
      error: 'Conectá Google Admin (omlupa@gmail.com) para restablecer la guardia en Netlify y celulares.'
    };
  }

  try {
    await deleteDoc(doc(db, 'dutySchedules', cleanDateKey));
    return { ok: true };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    try {
      handleFirestoreError(error, OperationType.DELETE, path);
    } catch {
      // ignore rethrow
    }
    return { ok: false, error: `No se pudo restablecer en la nube: ${rawMsg.slice(0, 120)}` };
  }
}

/**
 * Saves multiple duty schedule dates to Firestore (admin operation)
 */
export async function saveBulkDutySchedulesToFirestore(
  schedule: Record<string, string[]>
): Promise<{ ok: boolean; savedCount: number; error?: string }> {
  if (!auth.currentUser) {
    return {
      ok: false,
      savedCount: 0,
      error: 'Conectá Google Admin (omlupa@gmail.com) para publicar el cronograma en Netlify y celulares.'
    };
  }

  const entries = Object.entries(schedule)
    .map(([dk, ids]) => [dk.trim(), sanitizeDutyIds(ids)] as const)
    .filter(([dk, ids]) => DUTY_DATE_KEY_RE.test(dk) && ids.length > 0);

  if (entries.length === 0) {
    return { ok: false, savedCount: 0, error: 'No hay fechas válidas para publicar.' };
  }

  const results = await Promise.all(
    entries.map(([dk, ids]) => saveDutyScheduleToFirestore(dk, ids))
  );
  const savedCount = results.filter((r) => r.ok).length;
  const firstError = results.find((r) => !r.ok)?.error;

  return {
    ok: savedCount === entries.length,
    savedCount,
    error: firstError
  };
}

/**
 * Listens in real time to the user's medical record
 */
export function subscribeToUserMedicalRecord(
  userId: string,
  onData: (rec: MedicalRecord | null) => void
): () => void {
  const path = `users/${userId}/medicalRecords/primary`;
  const ref = doc(db, 'users', userId, 'medicalRecords', 'primary');
  return onSnapshot(
    ref,
    (snap) => {
      if (snap.exists()) {
        onData(snap.data() as MedicalRecord);
      } else {
        onData(null);
      }
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    }
  );
}

export interface FeaturedAdOverride {
  name?: string;
  badge?: string;
  tagline?: string;
  description?: string;
  address?: string;
  hours?: string;
  phone?: string;
  directDial?: string;
  whatsapp?: string;
  socialUrl?: string;
  socialLabel?: string;
  image?: string;
}

export interface PublicSystemSettings {
  monthlyFee: number;
  currency?: string;
  membershipTitle?: string;
  billingDescription?: string;
  paymentAlias: string;
  paymentCbu?: string;
  paymentHolder?: string;
  adminPhone?: string;
  isMembershipRequired: boolean;
  activationCodeHash?: string;
  customDomain?: string;
  adminPinHash?: string;
  hasCustomPin?: boolean;
  pharmacyAdOverride?: FeaturedAdOverride | null;
  remisAdOverride?: FeaturedAdOverride | null;
  strictDeviceAccess?: boolean;
  authorizedDeviceHashes?: string[];
  updatedAt: string;
}

function sanitizeAdOverride(ad?: FeaturedAdOverride | null): FeaturedAdOverride | null | undefined {
  if (ad === undefined) return undefined;
  if (ad === null) return null;
  return stripUndefinedFields({
    name: typeof ad.name === 'string' ? ad.name.slice(0, 120) : undefined,
    badge: typeof ad.badge === 'string' ? ad.badge.slice(0, 160) : undefined,
    tagline: typeof ad.tagline === 'string' ? ad.tagline.slice(0, 200) : undefined,
    description: typeof ad.description === 'string' ? ad.description.slice(0, 1000) : undefined,
    address: typeof ad.address === 'string' ? ad.address.slice(0, 200) : undefined,
    hours: typeof ad.hours === 'string' ? ad.hours.slice(0, 240) : undefined,
    phone: typeof ad.phone === 'string' ? ad.phone.slice(0, 48) : undefined,
    directDial: typeof ad.directDial === 'string' ? ad.directDial.slice(0, 48) : undefined,
    whatsapp: typeof ad.whatsapp === 'string' ? ad.whatsapp.slice(0, 48) : undefined,
    socialUrl: typeof ad.socialUrl === 'string' ? ad.socialUrl.slice(0, 300) : undefined,
    socialLabel: typeof ad.socialLabel === 'string' ? ad.socialLabel.slice(0, 48) : undefined,
    image: typeof ad.image === 'string' ? ad.image.slice(0, 220000) : undefined
  });
}

function sanitizeSha256List(list?: unknown): string[] | undefined {
  if (!Array.isArray(list)) return undefined;
  return Array.from(
    new Set(
      list
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim().toLowerCase())
        .filter((x) => /^[a-f0-9]{64}$/.test(x))
    )
  ).slice(0, 15);
}

/**
 * Fetches public membership and payment settings from Firestore (works on static Netlify).
 */
export async function fetchPublicSystemSettingsFromFirestore(): Promise<PublicSystemSettings | null> {
  try {
    const ref = doc(db, 'systemSettings', 'public');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as PublicSystemSettings;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Saves public membership and payment settings to Firestore (admin only).
 */
export async function savePublicSystemSettingsToFirestore(
  settings: PublicSystemSettings
): Promise<{ ok: boolean; error?: string }> {
  const path = 'systemSettings/public';
  try {
    if (!auth.currentUser) {
      return { ok: false, error: 'Falta iniciar sesión con Google Admin (omlupa@gmail.com) para guardar en la nube.' };
    }
    const ref = doc(db, 'systemSettings', 'public');
    const safeFee = Number.isFinite(Number(settings.monthlyFee))
      ? Math.min(10000000, Math.max(0, Number(settings.monthlyFee)))
      : 0;
    const payload = stripUndefinedFields({
      monthlyFee: safeFee,
      currency: String(settings.currency || 'ARS').slice(0, 16),
      membershipTitle: String(settings.membershipTitle || 'Membresía Oficial Vortex ID').slice(0, 160),
      billingDescription: String(settings.billingDescription || '').slice(0, 500),
      paymentAlias: String(settings.paymentAlias ?? '').trim().slice(0, 100) || 'vortex.id.auxilio',
      paymentCbu: String(settings.paymentCbu || '').trim().slice(0, 64),
      paymentHolder: String(settings.paymentHolder || 'VORTEX ID · PUNTA ALTA').trim().slice(0, 160),
      adminPhone: String(settings.adminPhone || '').trim().slice(0, 40),
      isMembershipRequired: Boolean(settings.isMembershipRequired),
      activationCodeHash: String(settings.activationCodeHash || '').slice(0, 128),
      customDomain: String(settings.customDomain || '').trim().slice(0, 240),
      adminPinHash: settings.adminPinHash ? String(settings.adminPinHash).slice(0, 128) : undefined,
      hasCustomPin: settings.hasCustomPin !== undefined ? Boolean(settings.hasCustomPin) : undefined,
      pharmacyAdOverride: sanitizeAdOverride(settings.pharmacyAdOverride),
      remisAdOverride: sanitizeAdOverride(settings.remisAdOverride),
      strictDeviceAccess:
        settings.strictDeviceAccess !== undefined ? Boolean(settings.strictDeviceAccess) : undefined,
      authorizedDeviceHashes: sanitizeSha256List(settings.authorizedDeviceHashes),
      updatedAt: String(settings.updatedAt || new Date().toISOString()).slice(0, 64)
    });
    await setDoc(ref, payload);
    return { ok: true };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    try {
      handleFirestoreError(error, OperationType.WRITE, path);
    } catch {
      // ignore rethrow
    }
    if (/permission/i.test(rawMsg)) {
      return {
        ok: false,
        error: `Permiso denegado en Firestore: asegurate de estar conectado con omlupa@gmail.com (${auth.currentUser?.email || 'sin email'}).`
      };
    }
    return { ok: false, error: `No se pudo guardar en la nube: ${rawMsg.slice(0, 120)}` };
  }
}

export interface AdminPrivateSettings {
  activationCodePlain?: string;
  authorizedDevices?: AuthorizedDeviceEntry[];
  nextBatchStartNumber?: number;
  printedBatchHistory?: PrintedBatchEntry[];
  updatedAt: string;
}

function sanitizeAuthorizedDevicesList(list?: unknown): AuthorizedDeviceEntry[] | undefined {
  if (!Array.isArray(list)) return undefined;
  const seen = new Set<string>();
  const out: AuthorizedDeviceEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const raw = item as Partial<AuthorizedDeviceEntry>;
    const code = String(raw.code || '').trim().toUpperCase().slice(0, 32);
    const hash = String(raw.hash || '').trim().toLowerCase();
    const label = String(raw.label || '').trim().slice(0, 80);
    const deviceType = raw.deviceType === 'mobile' ? 'mobile' : 'pc';
    const addedAt = String(raw.addedAt || new Date().toISOString()).slice(0, 64);
    if (code.length < 4 || !/^[a-f0-9]{64}$/.test(hash) || !label || seen.has(hash)) continue;
    seen.add(hash);
    out.push({ code, hash, label, deviceType, addedAt });
    if (out.length >= 15) break;
  }
  return out;
}

/**
 * Fetches admin-only private settings (plaintext activation code, authorized devices & batch print history) from Firestore.
 * Only succeeds when authenticated as Google Admin (omlupa@gmail.com).
 */
export async function fetchAdminPrivateSettingsFromFirestore(): Promise<AdminPrivateSettings | null> {
  if (!auth.currentUser) return null;
  try {
    const ref = doc(db, 'systemSettings', 'adminPrivate');
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data() as Partial<AdminPrivateSettings>;
      const cleanCode =
        typeof data?.activationCodePlain === 'string' && data.activationCodePlain.trim()
          ? data.activationCodePlain.trim().toUpperCase()
          : undefined;
      const devices = sanitizeAuthorizedDevicesList(data?.authorizedDevices);
      const nextBatchNum =
        typeof data?.nextBatchStartNumber === 'number' &&
        Number.isFinite(data.nextBatchStartNumber) &&
        data.nextBatchStartNumber >= 1
          ? Math.min(999999, Math.floor(data.nextBatchStartNumber))
          : undefined;
      const batchHistory = Array.isArray(data?.printedBatchHistory)
        ? sanitizePrintedBatchHistory(data.printedBatchHistory)
        : undefined;
      return {
        activationCodePlain: cleanCode,
        authorizedDevices: devices,
        nextBatchStartNumber: nextBatchNum,
        printedBatchHistory: batchHistory,
        updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : ''
      };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Saves admin-only private settings (activation code, authorized devices, and batch print cursor/history) to Firestore.
 */
export async function saveAdminPrivateSettingsToFirestore(
  settings: AdminPrivateSettings
): Promise<{ ok: boolean; error?: string }> {
  const path = 'systemSettings/adminPrivate';
  if (!auth.currentUser) {
    return { ok: false, error: 'Sin sesión Google Admin.' };
  }
  try {
    const ref = doc(db, 'systemSettings', 'adminPrivate');
    const existingSnap = await getDoc(ref).catch(() => null);
    const existingData = existingSnap?.exists()
      ? (existingSnap.data() as Partial<AdminPrivateSettings>)
      : {};

    const rawCode =
      settings.activationCodePlain !== undefined
        ? settings.activationCodePlain
        : existingData.activationCodePlain;
    const cleanCode = rawCode
      ? String(rawCode)
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9_ -]/g, '')
          .slice(0, 24)
      : undefined;

    if (settings.activationCodePlain !== undefined && (!cleanCode || cleanCode.length < 3)) {
      return { ok: false, error: 'El Código de Alta debe tener al menos 3 caracteres válidos.' };
    }

    const devices =
      settings.authorizedDevices !== undefined
        ? sanitizeAuthorizedDevicesList(settings.authorizedDevices)
        : sanitizeAuthorizedDevicesList(existingData.authorizedDevices);

    const rawNextBatch =
      settings.nextBatchStartNumber !== undefined
        ? settings.nextBatchStartNumber
        : existingData.nextBatchStartNumber;
    const nextBatchStartNumber =
      typeof rawNextBatch === 'number' && Number.isFinite(rawNextBatch) && rawNextBatch >= 1
        ? Math.min(999999, Math.floor(rawNextBatch))
        : undefined;

    const batchHistory =
      settings.printedBatchHistory !== undefined
        ? sanitizePrintedBatchHistory(settings.printedBatchHistory)
        : Array.isArray(existingData.printedBatchHistory)
          ? sanitizePrintedBatchHistory(existingData.printedBatchHistory)
          : undefined;

    const payload = stripUndefinedFields({
      activationCodePlain: cleanCode && cleanCode.length >= 3 ? cleanCode : undefined,
      authorizedDevices: devices,
      nextBatchStartNumber,
      printedBatchHistory: batchHistory,
      updatedAt: String(settings.updatedAt || new Date().toISOString()).slice(0, 64)
    });

    await setDoc(ref, payload);
    return { ok: true };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    try {
      handleFirestoreError(error, OperationType.WRITE, path);
    } catch {
      // ignore rethrow
    }
    return { ok: false, error: rawMsg };
  }
}

export type SubscriberPaymentStatus = 'al_dia' | 'adeuda' | 'prueba' | 'baja';
export type SubscriberPlanType = 'individual' | 'familiar' | 'comercio';
export type SubscriberPaymentMethod = 'mercadopago' | 'transferencia' | 'efectivo' | 'bonificado';

export interface SubscriberData {
  id: string;
  fullName: string;
  dni?: string;
  phone: string;
  altPhone?: string;
  address?: string;
  neighborhood?: string;
  keychainId?: string;
  paymentStatus: SubscriberPaymentStatus;
  planType?: SubscriberPlanType;
  monthlyFee: number;
  lastPaymentAmount?: number;
  lastPaymentDate?: string;
  nextDueDate?: string;
  paymentMethod?: SubscriberPaymentMethod;
  payerAliasOrName?: string;
  activationCodeDelivered?: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

function sanitizeSubscriberPayload(sub: SubscriberData): SubscriberData {
  const cleanId = String(sub.id || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 128);
  const fee = Number.isFinite(Number(sub.monthlyFee))
    ? Math.min(10000000, Math.max(0, Number(sub.monthlyFee)))
    : 0;
  const lastAmt =
    sub.lastPaymentAmount !== undefined && sub.lastPaymentAmount !== null && Number.isFinite(Number(sub.lastPaymentAmount))
      ? Math.min(10000000, Math.max(0, Number(sub.lastPaymentAmount)))
      : 0;

  return stripUndefinedFields({
    id: cleanId,
    fullName: String(sub.fullName || '').trim().slice(0, 140),
    dni: String(sub.dni || '').trim().slice(0, 24),
    phone: String(sub.phone || '').trim().slice(0, 40),
    altPhone: String(sub.altPhone || '').trim().slice(0, 40),
    address: String(sub.address || '').trim().slice(0, 200),
    neighborhood: String(sub.neighborhood || '').trim().slice(0, 80),
    keychainId: String(sub.keychainId || '').trim().toUpperCase().replace(/^#/, '').slice(0, 32),
    paymentStatus: sub.paymentStatus,
    planType: sub.planType || 'individual',
    monthlyFee: fee,
    lastPaymentAmount: lastAmt,
    lastPaymentDate: String(sub.lastPaymentDate || '').trim().slice(0, 32),
    nextDueDate: String(sub.nextDueDate || '').trim().slice(0, 32),
    paymentMethod: sub.paymentMethod || 'mercadopago',
    payerAliasOrName: String(sub.payerAliasOrName || '').trim().slice(0, 120),
    activationCodeDelivered: Boolean(sub.activationCodeDelivered),
    notes: String(sub.notes || '').trim().slice(0, 500),
    createdAt: String(sub.createdAt || new Date().toISOString()).slice(0, 64),
    updatedAt: String(sub.updatedAt || new Date().toISOString()).slice(0, 64)
  });
}

export interface KeychainReservationDoc {
  keychainId: string;
  subscriberId: string;
  maskedHint: string;
  dniHash?: string;
  nameHash?: string;
  planType?: SubscriberPlanType;
  updatedAt: string;
}

export interface SubscriberKeyAssignmentDoc {
  dniHash: string;
  keychainId: string;
  maskedHint: string;
  planType?: SubscriberPlanType;
  updatedAt: string;
}

export interface KeychainLinkingCheckResult {
  cleanKeychainId: string;
  status:
    | 'available'
    | 'verified_match'
    | 'already_owned_self'
    | 'already_taken_other'
    | 'reserved_mismatch_blocked'
    | 'reserved_mismatch_confirm'
    | 'assigned_different_warning';
  canProceed: boolean;
  requiresConfirmation: boolean;
  message: string;
  assignedKeychainId?: string;
  reservedMaskedHint?: string;
}

export function normalizeKeychainId(raw?: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/^#+/, '')
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 32);
}

function normalizeDniDigits(dni?: string): string {
  return String(dni || '')
    .replace(/\D+/g, '')
    .slice(0, 24);
}

function normalizePersonName(name?: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 140);
}

function maskPersonNameHint(name?: string): string {
  const words = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'Otro titular';
  return words
    .slice(0, 3)
    .map((w) => {
      const first = w.charAt(0).toUpperCase();
      const stars = '*'.repeat(Math.min(4, Math.max(2, w.length - 1)));
      return `${first}${stars}`;
    })
    .join(' ')
    .slice(0, 64);
}

async function sha256HexClient(value: string): Promise<string> {
  if (!value || typeof window === 'undefined' || !window.crypto?.subtle) return '';
  try {
    const encoded = new TextEncoder().encode(value);
    const digest = await window.crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

const syncedReservationSignatures = new Set<string>();

export async function syncSubscriberKeychainReservationToFirestore(
  sub: SubscriberData,
  prevSub?: SubscriberData | null
): Promise<void> {
  if (!auth.currentUser) return;
  const cleanKey = normalizeKeychainId(sub.keychainId);
  const prevKey = normalizeKeychainId(prevSub?.keychainId);
  const dniDigits = normalizeDniDigits(sub.dni);
  const prevDniDigits = normalizeDniDigits(prevSub?.dni);
  const isActiveReservation = Boolean(cleanKey && sub.paymentStatus !== 'baja');

  try {
    if (prevKey && (prevKey !== cleanKey || !isActiveReservation)) {
      await deleteDoc(doc(db, 'keychainReservations', prevKey)).catch(() => {});
    }
    if (prevDniDigits && (prevDniDigits !== dniDigits || !isActiveReservation)) {
      const prevDniHash = await sha256HexClient(prevDniDigits);
      if (prevDniHash) {
        await deleteDoc(doc(db, 'subscriberKeyAssignments', prevDniHash)).catch(() => {});
      }
    }

    if (!isActiveReservation) return;

    const sig = `${sub.id}|${cleanKey}|${dniDigits}|${sub.fullName}|${sub.planType || 'individual'}|${sub.paymentStatus}`;
    if (syncedReservationSignatures.has(sig)) return;

    const [dniHash, nameHash] = await Promise.all([
      dniDigits ? sha256HexClient(dniDigits) : Promise.resolve(''),
      normalizePersonName(sub.fullName)
        ? sha256HexClient(normalizePersonName(sub.fullName))
        : Promise.resolve('')
    ]);

    const maskedHint = maskPersonNameHint(sub.fullName);
    const now = new Date().toISOString();
    const reservationPayload = stripUndefinedFields({
      keychainId: cleanKey,
      subscriberId: sub.id,
      maskedHint,
      dniHash: dniHash || undefined,
      nameHash: nameHash || undefined,
      planType: sub.planType || 'individual',
      updatedAt: now
    });

    const writes: Promise<unknown>[] = [
      setDoc(doc(db, 'keychainReservations', cleanKey), reservationPayload)
    ];

    if (dniHash) {
      const assignmentPayload = stripUndefinedFields({
        dniHash,
        keychainId: cleanKey,
        maskedHint,
        planType: sub.planType || 'individual',
        updatedAt: now
      });
      writes.push(setDoc(doc(db, 'subscriberKeyAssignments', dniHash), assignmentPayload));
    }

    await Promise.all(writes);
    syncedReservationSignatures.add(sig);
  } catch {
    // non-fatal background sync
  }
}

export async function cleanupSubscriberKeychainReservationFromFirestore(
  sub?: SubscriberData | null
): Promise<void> {
  if (!auth.currentUser || !sub) return;
  const cleanKey = normalizeKeychainId(sub.keychainId);
  const dniDigits = normalizeDniDigits(sub.dni);
  try {
    if (cleanKey) {
      await deleteDoc(doc(db, 'keychainReservations', cleanKey)).catch(() => {});
    }
    if (dniDigits) {
      const dniHash = await sha256HexClient(dniDigits);
      if (dniHash) {
        await deleteDoc(doc(db, 'subscriberKeyAssignments', dniHash)).catch(() => {});
      }
    }
  } catch {
    // ignore cleanup errors
  }
}

export async function syncAllSubscriberKeyReservationsToFirestore(
  subscribers: SubscriberData[]
): Promise<void> {
  if (!auth.currentUser || subscribers.length === 0) return;
  const withKey = subscribers.filter(
    (s) => normalizeKeychainId(s.keychainId) && s.paymentStatus !== 'baja'
  );
  for (let i = 0; i < withKey.length; i += 10) {
    const batch = withKey.slice(i, i + 10);
    await Promise.allSettled(batch.map((s) => syncSubscriberKeychainReservationToFirestore(s)));
  }
}

export async function verifyKeychainLinkingEligibility(
  targetKeychainId: string,
  record: MedicalRecord | null,
  currentUserId?: string
): Promise<KeychainLinkingCheckResult> {
  const cleanId = normalizeKeychainId(targetKeychainId);
  if (!cleanId || !KEYCHAIN_ID_RE.test(cleanId)) {
    return {
      cleanKeychainId: cleanId,
      status: 'reserved_mismatch_blocked',
      canProceed: false,
      requiresConfirmation: false,
      message: 'Ingresá un número de llavero válido (ej: 0001 o 0042).'
    };
  }

  const dniDigits = normalizeDniDigits(record?.dni);
  const normName = normalizePersonName(record?.nombre);
  const [myDniHash, myNameHash] = await Promise.all([
    dniDigits ? sha256HexClient(dniDigits) : Promise.resolve(''),
    normName ? sha256HexClient(normName) : Promise.resolve('')
  ]);

  const [existingKeychain, reservationSnap, assignmentSnap] = await Promise.all([
    fetchKeychainFromFirestore(cleanId).catch(() => null),
    auth.currentUser
      ? getDoc(doc(db, 'keychainReservations', cleanId)).catch(() => null)
      : Promise.resolve(null),
    auth.currentUser && myDniHash
      ? getDoc(doc(db, 'subscriberKeyAssignments', myDniHash)).catch(() => null)
      : Promise.resolve(null)
  ]);

  const reservation =
    reservationSnap && reservationSnap.exists()
      ? (reservationSnap.data() as KeychainReservationDoc)
      : null;
  const myAssignment =
    assignmentSnap && assignmentSnap.exists()
      ? (assignmentSnap.data() as SubscriberKeyAssignmentDoc)
      : null;
  const differentAssignedId =
    myAssignment?.keychainId && myAssignment.keychainId !== cleanId
      ? myAssignment.keychainId
      : undefined;

  if (existingKeychain) {
    const ownerUid = (existingKeychain as MedicalRecord & { userId?: string }).userId;
    if (ownerUid && currentUserId && ownerUid === currentUserId) {
      return {
        cleanKeychainId: cleanId,
        status: 'already_owned_self',
        canProceed: true,
        requiresConfirmation: false,
        message: `El llavero #${cleanId} ya pertenece a tu cuenta. Se actualizarán tus datos en la nube.`
      };
    }
    return {
      cleanKeychainId: cleanId,
      status: 'already_taken_other',
      canProceed: false,
      requiresConfirmation: false,
      assignedKeychainId: differentAssignedId,
      message: `El llavero #${cleanId} ya está activo y vinculado a otro titular. Verificá el número impreso en tu llavero.`
    };
  }

  if (reservation) {
    const dniMatches = Boolean(myDniHash && reservation.dniHash && myDniHash === reservation.dniHash);
    const nameMatches = Boolean(
      myNameHash && reservation.nameHash && myNameHash === reservation.nameHash
    );

    if (dniMatches || nameMatches) {
      return {
        cleanKeychainId: cleanId,
        status: 'verified_match',
        canProceed: true,
        requiresConfirmation: false,
        message: `Llavero #${cleanId} verificado: coincide con tu asignación en el padrón.`
      };
    }

    if (myDniHash && reservation.dniHash && reservation.planType !== 'familiar') {
      return {
        cleanKeychainId: cleanId,
        status: 'reserved_mismatch_blocked',
        canProceed: false,
        requiresConfirmation: false,
        assignedKeychainId: differentAssignedId,
        reservedMaskedHint: reservation.maskedHint,
        message: `El llavero #${cleanId} está reservado en el padrón para ${reservation.maskedHint} (otro DNI). Revisá el número impreso o consultá por WhatsApp.`
      };
    }

    return {
      cleanKeychainId: cleanId,
      status: 'reserved_mismatch_confirm',
      canProceed: true,
      requiresConfirmation: true,
      assignedKeychainId: differentAssignedId,
      reservedMaskedHint: reservation.maskedHint,
      message: `Atención: El llavero #${cleanId} figura reservado para ${reservation.maskedHint}. Confirmá que tenés ese llavero en tu mano y corresponde a tu ficha.`
    };
  }

  if (differentAssignedId) {
    return {
      cleanKeychainId: cleanId,
      status: 'assigned_different_warning',
      canProceed: true,
      requiresConfirmation: true,
      assignedKeychainId: differentAssignedId,
      message: `Según el padrón, tu número asignado es #${differentAssignedId} (y estás intentando vincular #${cleanId}).`
    };
  }

  return {
    cleanKeychainId: cleanId,
    status: 'available',
    canProceed: true,
    requiresConfirmation: false,
    message: `Llavero #${cleanId} disponible para vincular a tu ficha.`
  };
}

export async function lookupAssignedKeychainForRecord(
  record: MedicalRecord | null
): Promise<{ keychainId: string; maskedHint: string; planType?: SubscriberPlanType } | null> {
  if (!auth.currentUser || !record?.dni) return null;
  const dniDigits = normalizeDniDigits(record.dni);
  if (!dniDigits) return null;
  const dniHash = await sha256HexClient(dniDigits);
  if (!dniHash) return null;
  try {
    const snap = await getDoc(doc(db, 'subscriberKeyAssignments', dniHash));
    if (!snap.exists()) return null;
    const data = snap.data() as SubscriberKeyAssignmentDoc;
    if (!data?.keychainId) return null;
    return {
      keychainId: data.keychainId,
      maskedHint: data.maskedHint,
      planType: data.planType
    };
  } catch {
    return null;
  }
}

export async function fetchSubscribersFromFirestore(): Promise<{
  ok: boolean;
  subscribers: SubscriberData[];
  error?: string;
}> {
  const path = 'subscribers';
  if (!auth.currentUser) {
    return { ok: false, subscribers: [], error: 'Sin sesión Google Admin.' };
  }
  try {
    const snap = await getDocs(collection(db, 'subscribers'));
    const list: SubscriberData[] = [];
    snap.forEach((d) => {
      list.push(d.data() as SubscriberData);
    });
    list.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
    return { ok: true, subscribers: list };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    try {
      handleFirestoreError(error, OperationType.LIST, path);
    } catch {
      // ignore rethrow
    }
    return { ok: false, subscribers: [], error: rawMsg };
  }
}

export async function saveSubscriberToFirestore(
  subscriber: SubscriberData,
  prevSubscriber?: SubscriberData | null
): Promise<{ ok: boolean; error?: string }> {
  const payload = sanitizeSubscriberPayload(subscriber);
  const path = `subscribers/${payload.id}`;
  if (!auth.currentUser) {
    return { ok: false, error: 'Conectá Google Admin (omlupa@gmail.com) para sincronizar en la nube.' };
  }
  try {
    await setDoc(doc(db, 'subscribers', payload.id), payload);
    void syncSubscriberKeychainReservationToFirestore(payload, prevSubscriber);
    return { ok: true };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    try {
      handleFirestoreError(error, OperationType.WRITE, path);
    } catch {
      // ignore rethrow
    }
    return { ok: false, error: rawMsg };
  }
}

export async function deleteSubscriberFromFirestore(
  subscriberId: string,
  prevSubscriber?: SubscriberData | null
): Promise<{ ok: boolean; error?: string }> {
  const cleanId = subscriberId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const path = `subscribers/${cleanId}`;
  if (!auth.currentUser) {
    return { ok: false, error: 'Sin sesión Google Admin.' };
  }
  try {
    await deleteDoc(doc(db, 'subscribers', cleanId));
    void cleanupSubscriberKeychainReservationFromFirestore(prevSubscriber);
    return { ok: true };
  } catch (error) {
    const rawMsg = error instanceof Error ? error.message : String(error);
    try {
      handleFirestoreError(error, OperationType.DELETE, path);
    } catch {
      // ignore rethrow
    }
    return { ok: false, error: rawMsg };
  }
}

export async function fetchKeychainsForAdminFromFirestore(): Promise<MedicalRecord[]> {
  if (!auth.currentUser) return [];
  try {
    const snap = await getDocs(collection(db, 'keychains'));
    const list: MedicalRecord[] = [];
    snap.forEach((d) => {
      list.push(d.data() as MedicalRecord);
    });
    return list;
  } catch {
    return [];
  }
}

export async function fetchRegisteredCitizenRecordsForAdminFromFirestore(): Promise<
  Array<MedicalRecord & { ownerEmail?: string | null }>
> {
  if (!auth.currentUser) return [];
  const collected: Array<MedicalRecord & { ownerEmail?: string | null }> = [];
  const seenUserIds = new Set<string>();

  try {
    const [keychainsSnap, usersSnap] = await Promise.allSettled([
      getDocs(collection(db, 'keychains')),
      getDocs(collection(db, 'users'))
    ]);

    if (keychainsSnap.status === 'fulfilled') {
      keychainsSnap.value.forEach((d) => {
        const data = d.data() as MedicalRecord;
        if (data?.nombre) {
          collected.push(data);
        }
      });
    }

    if (usersSnap.status === 'fulfilled') {
      const userDocs = usersSnap.value.docs.slice(0, 120);
      const recordPromises = userDocs.map(async (uDoc) => {
        const uData = uDoc.data() as UserProfileData;
        const uid = uDoc.id;
        if (seenUserIds.has(uid)) return null;
        seenUserIds.add(uid);
        try {
          const recSnap = await getDoc(doc(db, 'users', uid, 'medicalRecords', 'primary'));
          if (recSnap.exists()) {
            return {
              ...(recSnap.data() as MedicalRecord),
              ownerEmail: uData?.email || null
            };
          }
        } catch {
          // skip unreadable user subdoc
        }
        return null;
      });

      const results = await Promise.allSettled(recordPromises);
      for (const r of results) {
        if (r.status === 'fulfilled' && r.value && r.value.nombre) {
          collected.push(r.value);
        }
      }
    }
  } catch {
    // ignore partial failures
  }

  return collected;
}


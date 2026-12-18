import {
  FeaturedAdOverride,
  fetchPublicSystemSettingsFromFirestore,
  savePublicSystemSettingsToFirestore,
  fetchAdminPrivateSettingsFromFirestore,
  saveAdminPrivateSettingsToFirestore
} from '../firebase/firestoreService';
import {
  AuthorizedDeviceEntry,
  getCachedAuthorizedDevicesMeta,
  setCachedAuthorizedDevicesMeta
} from './adminDevices';

export type { FeaturedAdOverride };

/**
 * System Configuration & Membership Pricing Manager for Vortex ID Punta Alta.
 * Manages the monthly service fee (default $3.000), payment alias (Mercado Pago / Banco),
 * WhatsApp receipt verification, activation code gating, and cloud synchronization (Firestore + Express).
 */

export interface SystemConfig {
  monthlyFee: number; // e.g. 3000
  currency: string; // 'ARS' ($)
  membershipTitle: string; // 'Membresía Mensual Vortex ID'
  billingDescription: string;
  paymentAlias: string; // Mercado Pago Alias
  paymentCbu: string;
  paymentHolder: string;
  adminPhone: string; // WhatsApp for payment slips and support
  adminPin?: string; // Only kept transiently when set/changed by admin; never exposed by public GETs
  adminPinHash?: string; // SHA-256 hex digest of admin PIN for static/offline verification
  hasCustomPin?: boolean;
  isMembershipRequired: boolean; // false = Prueba Abierta, true = Bloqueado (exige comprobante + código de alta)
  activationCodeHash?: string; // SHA-256 hex of the citizen activation code sent via WhatsApp
  customDomain?: string; // Optional custom production domain
  pharmacyAdOverride?: FeaturedAdOverride | null;
  remisAdOverride?: FeaturedAdOverride | null;
  strictDeviceAccess?: boolean;
  authorizedDeviceHashes?: string[];
  updatedAt: string;
}

export const DEFAULT_ACTIVATION_CODE = 'VORTEXPA';
export const DEFAULT_ACTIVATION_CODE_HASH =
  '0e790feb7507f71d95d3743b15b81aacee754df726f79e9c11c937bac92afb8b';

export const DEFAULT_SYSTEM_CONFIG: SystemConfig = {
  monthlyFee: 3000,
  currency: 'ARS',
  membershipTitle: 'Membresía Oficial Vortex ID',
  billingDescription:
    'Mantenimiento del servicio 24hs, ficha médica protegida en la nube, farmacias de turno y respuesta inmediata ante accidentes en Punta Alta.',
  paymentAlias: 'vortex.id.auxilio',
  paymentCbu: '0000003100049281048201',
  paymentHolder: 'VORTEX ID · PUNTA ALTA',
  adminPhone: '2932420000',
  hasCustomPin: false,
  isMembershipRequired: false,
  activationCodeHash: DEFAULT_ACTIVATION_CODE_HASH,
  customDomain: '',
  strictDeviceAccess: true,
  authorizedDeviceHashes: [],
  updatedAt: '2026-01-01T00:00:00.000Z'
};

const SYSTEM_CONFIG_STORAGE_KEY = 'vortexid_system_config';
const MEMBERSHIP_UNLOCKED_KEY = 'vortexid_membership_unlocked_v1';
const ADMIN_LAST_ACTIVATION_CODE_KEY = 'vortexid_admin_activation_code_cache';
const ADMIN_PENDING_CLOUD_SYNC_KEY = 'vortexid_system_config_pending_cloud';

// In-memory signed Bearer session token for server API calls (never written to localStorage)
let adminSessionTokenMemory: string | null = null;

export function setAdminSessionToken(token?: string | null): void {
  adminSessionTokenMemory = typeof token === 'string' && token.trim() ? token.trim() : null;
}

export function getAdminSessionToken(): string | null {
  return adminSessionTokenMemory;
}

export function clearAdminSessionToken(): void {
  adminSessionTokenMemory = null;
}

export function getAdminAuthHeaders(adminPin?: string): Record<string, string> {
  if (adminSessionTokenMemory) {
    return { Authorization: `Bearer ${adminSessionTokenMemory}` };
  }
  const cleanPin = typeof adminPin === 'string' ? adminPin.trim() : '';
  return cleanPin ? { 'x-admin-pin': cleanPin } : {};
}

function markSystemConfigPendingCloud(pending: boolean): void {
  try {
    if (pending) {
      localStorage.setItem(ADMIN_PENDING_CLOUD_SYNC_KEY, '1');
    } else {
      localStorage.removeItem(ADMIN_PENDING_CLOUD_SYNC_KEY);
    }
  } catch {
    // ignore
  }
}

function hasPendingCloudSystemConfig(): boolean {
  try {
    return localStorage.getItem(ADMIN_PENDING_CLOUD_SYNC_KEY) === '1';
  } catch {
    return false;
  }
}

export function sanitizePlainActivationCode(code: string): string {
  return String(code || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_ -]/g, '')
    .slice(0, 24);
}

/**
 * Returns the effective public origin for sharing links and generating QR codes.
 */
export function getEffectiveOrigin(): string {
  try {
    const raw = localStorage.getItem(SYSTEM_CONFIG_STORAGE_KEY);
    if (raw) {
      const cfg = JSON.parse(raw);
      if (cfg?.customDomain && typeof cfg.customDomain === 'string' && cfg.customDomain.trim().startsWith('http')) {
        return cfg.customDomain.trim().replace(/\/+$/, '');
      }
    }
  } catch {
    // fallback
  }

  const PUBLIC_FALLBACK_URL = 'https://proyectososvortexid.netlify.app';

  if (typeof window !== 'undefined' && window.location && window.location.origin) {
    const currentOrigin = window.location.origin;
    if (
      currentOrigin.includes('aistudio.google.com') ||
      currentOrigin.includes('googleusercontent.com') ||
      currentOrigin.includes('ais-dev-') ||
      currentOrigin.includes('ais-pre-')
    ) {
      return PUBLIC_FALLBACK_URL;
    }
    return currentOrigin;
  }

  return PUBLIC_FALLBACK_URL;
}

function stripAdminPin(cfg: SystemConfig): SystemConfig {
  const { adminPin: _pin, ...safe } = cfg;
  return safe;
}

/**
 * Format currency in Argentine Pesos: 3000 -> "$3.000"
 */
export function formatCurrency(amount: number): string {
  try {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0
    }).format(amount);
  } catch {
    return `$${amount.toLocaleString('es-AR')}`;
  }
}

/**
 * Compute SHA-256 hex digest of normalized activation code (uppercase, trimmed)
 */
export async function hashActivationCode(code: string): Promise<string> {
  const normalized = code.trim().toUpperCase();
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Compute SHA-256 hex digest of the administrator PIN (preserves exact characters, trimmed)
 */
export async function hashAdminPin(pin: string): Promise<string> {
  const normalized = pin.trim();
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Verify a citizen's entered activation code against current SystemConfig
 */
export async function verifyActivationCode(
  enteredCode: string,
  config?: SystemConfig
): Promise<boolean> {
  const clean = enteredCode.trim().toUpperCase();
  if (!clean) return false;
  const activeCfg = config || getStoredSystemConfig();
  const expectedHash = activeCfg.activationCodeHash || DEFAULT_ACTIVATION_CODE_HASH;
  try {
    const candidateHash = await hashActivationCode(clean);
    return candidateHash === expectedHash;
  } catch {
    return clean === DEFAULT_ACTIVATION_CODE;
  }
}

/**
 * Check if this device has unlocked registration via verified membership code
 */
export function isMembershipUnlockedLocally(): boolean {
  try {
    const raw = localStorage.getItem(MEMBERSHIP_UNLOCKED_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed?.unlocked);
  } catch {
    return false;
  }
}

export interface MembershipUnlockDetails {
  unlocked: boolean;
  unlockedAt?: string;
  holderName?: string;
  method?: 'code' | 'mercadopago';
  paymentId?: string;
  amount?: number;
}

export function getMembershipUnlockDetails(): MembershipUnlockDetails | null {
  try {
    const raw = localStorage.getItem(MEMBERSHIP_UNLOCKED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MembershipUnlockDetails;
    if (!parsed?.unlocked) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Mark device as membership-activated after code or Mercado Pago verification
 */
export function unlockMembershipLocally(meta?: {
  holderName?: string;
  phone?: string;
  paymentId?: string;
  method?: 'code' | 'mercadopago';
  amount?: number;
}): void {
  try {
    localStorage.setItem(
      MEMBERSHIP_UNLOCKED_KEY,
      JSON.stringify({
        unlocked: true,
        unlockedAt: new Date().toISOString(),
        holderName: meta?.holderName || '',
        phone: meta?.phone || '',
        paymentId: meta?.paymentId || '',
        method: meta?.method || 'code',
        amount: typeof meta?.amount === 'number' ? meta.amount : undefined
      })
    );
    window.dispatchEvent(new CustomEvent('vortex_membership_unlocked'));
  } catch {
    // ignore storage errors
  }
}

/**
 * Clear local membership activation (useful for testing blocked flow as admin)
 */
export function clearMembershipUnlockLocally(): void {
  try {
    localStorage.removeItem(MEMBERSHIP_UNLOCKED_KEY);
    window.dispatchEvent(new CustomEvent('vortex_membership_unlocked'));
  } catch {
    // ignore
  }
}

/**
 * Save/get admin's plain activation code hint locally on admin device so they remember what to send on WhatsApp
 */
export function getCachedAdminActivationCode(): string {
  try {
    return localStorage.getItem(ADMIN_LAST_ACTIVATION_CODE_KEY) || DEFAULT_ACTIVATION_CODE;
  } catch {
    return DEFAULT_ACTIVATION_CODE;
  }
}

export function setCachedAdminActivationCode(code: string): void {
  try {
    const clean = sanitizePlainActivationCode(code);
    if (clean) {
      localStorage.setItem(ADMIN_LAST_ACTIVATION_CODE_KEY, clean);
    }
  } catch {
    // ignore
  }
}

/**
 * Syncs the admin-only plaintext activation code from Firestore (`systemSettings/adminPrivate`),
 * or backfills it when the current device already holds the plaintext matching the cloud hash.
 */
export async function syncAdminActivationCodeFromCloud(
  expectedCloudHash?: string
): Promise<string | null> {
  const remote = await fetchAdminPrivateSettingsFromFirestore();
  if (remote?.activationCodePlain) {
    const clean = sanitizePlainActivationCode(remote.activationCodePlain);
    if (clean.length >= 3) {
      setCachedAdminActivationCode(clean);
      return clean;
    }
  }

  // Migration backfill: if an admin changed the code from this device before adminPrivate existed,
  // publish it to adminPrivate now so mobile/other devices immediately receive it.
  const localPlain = sanitizePlainActivationCode(getCachedAdminActivationCode());
  const targetHash = expectedCloudHash || getStoredSystemConfig().activationCodeHash;
  if (localPlain.length >= 3 && targetHash) {
    try {
      const localHash = await hashActivationCode(localPlain);
      if (localHash === targetHash) {
        const res = await saveAdminPrivateSettingsToFirestore({
          activationCodePlain: localPlain,
          updatedAt: new Date().toISOString()
        });
        if (res.ok) return localPlain;
      }
    } catch {
      // ignore
    }
  }

  return null;
}

/**
 * Normalize Argentine phone digits for wa.me link
 */
export function formatAdminWhatsAppNumber(rawPhone: string): string {
  const digits = (rawPhone || '2932420000').replace(/\D/g, '');
  if (digits.startsWith('549')) return digits;
  if (digits.startsWith('54')) return `549${digits.slice(2)}`;
  if (digits.startsWith('0')) return `549${digits.slice(1)}`;
  return `549${digits}`;
}

/**
 * Build WhatsApp receipt message URL for citizen to send proof of payment to admin
 */
export function buildMembershipWhatsAppUrl(
  config: SystemConfig,
  applicant?: {
    nombre?: string;
    dni?: string;
    telefono?: string;
    walletOrBank?: string;
    monthlyReminder?: boolean;
  }
): string {
  const waNum = formatAdminWhatsAppNumber(config.adminPhone);
  const feeText = formatCurrency(config.monthlyFee);
  const nameLine = applicant?.nombre?.trim() ? `• Titular: *${applicant.nombre.trim()}*\n` : '';
  const dniLine = applicant?.dni?.trim() ? `• DNI / Teléfono: ${applicant.dni.trim()}\n` : '';
  const phoneLine = applicant?.telefono?.trim() ? `• Celular: ${applicant.telefono.trim()}\n` : '';
  const walletLine = applicant?.walletOrBank?.trim()
    ? `• Medio elegido: *${applicant.walletOrBank.trim()}*\n`
    : '';
  const reminderLine = applicant?.monthlyReminder
    ? `• Modalidad: Solicito *recordatorio mensual* por WhatsApp para renovar todos los meses desde mi banco/billetera.\n`
    : '';

  const text =
    `✅ *COMPROBANTE DE MEMBRESÍA VORTEX ID · PUNTA ALTA*\n` +
    `Hola! Ya realicé la transferencia de *${feeText}/mes* al alias *${config.paymentAlias || 'vortex.id.auxilio'}*.\n\n` +
    `${nameLine}${dniLine}${phoneLine}${walletLine}${reminderLine}` +
    `📎 Adjunto el comprobante de pago para recibir mi *Código de Alta* y activar mi Ficha Médica SOS y QR.\n` +
    `¡Muchas gracias!`;

  return `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`;
}

/**
 * Build WhatsApp receipt message URL for existing subscriber paying monthly renewal via Bank / Virtual Wallet
 */
export function buildMembershipRenewalWhatsAppUrl(
  config: SystemConfig,
  subscriber?: {
    nombre?: string;
    dni?: string;
    telefono?: string;
    keychainId?: string;
    walletOrBank?: string;
    monthlyReminder?: boolean;
  }
): string {
  const waNum = formatAdminWhatsAppNumber(config.adminPhone);
  const feeText = formatCurrency(config.monthlyFee);
  const alias = config.paymentAlias || 'vortex.id.auxilio';
  const nameLine = subscriber?.nombre?.trim() ? `• Titular: *${subscriber.nombre.trim()}*\n` : '';
  const dniLine = subscriber?.dni?.trim() ? `• DNI: ${subscriber.dni.trim()}\n` : '';
  const phoneLine = subscriber?.telefono?.trim() ? `• Celular: ${subscriber.telefono.trim()}\n` : '';
  const keyLine = subscriber?.keychainId?.trim() ? `• Llavero vinculado: *#${subscriber.keychainId.trim()}*\n` : '';
  const walletLine = subscriber?.walletOrBank?.trim()
    ? `• Medio elegido: *${subscriber.walletOrBank.trim()}*\n`
    : '';
  const reminderLine = subscriber?.monthlyReminder
    ? `• Recordatorio: Quiero seguir recibiendo aviso mensual por WhatsApp.\n`
    : '';

  const text =
    `🔄 *RENOVACIÓN MENSUAL · VORTEX ID PUNTA ALTA*\n` +
    `Hola! Realicé el pago de mi cuota mensual (*${feeText}*) al alias *${alias}*.\n\n` +
    `${nameLine}${dniLine}${phoneLine}${keyLine}${walletLine}${reminderLine}` +
    `📎 Adjunto el comprobante para mantener mi suscripción *AL DÍA*. ¡Muchas gracias!`;

  return `https://wa.me/${waNum}?text=${encodeURIComponent(text)}`;
}

/**
 * Get synchronously from localStorage or return default
 */
export function getStoredSystemConfig(): SystemConfig {
  try {
    const raw = localStorage.getItem(SYSTEM_CONFIG_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SystemConfig;
      return stripAdminPin({ ...DEFAULT_SYSTEM_CONFIG, ...parsed });
    }
  } catch {
    // fallback
  }
  return stripAdminPin(DEFAULT_SYSTEM_CONFIG);
}

async function readJsonResponse(res: Response): Promise<{ isJson: boolean; data: any }> {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  if (!ct.includes('application/json')) {
    return { isJson: false, data: null };
  }
  try {
    const data = await res.json();
    return { isJson: true, data };
  } catch {
    return { isJson: false, data: null };
  }
}

/**
 * Verify admin PIN against server endpoint or synced SHA-256 hash without exposing the stored PIN.
 */
export async function verifyAdminPin(
  pin: string
): Promise<{ valid: boolean; offline?: boolean; activationCodePlain?: string; error?: string }> {
  const clean = pin.trim();
  if (!clean) {
    return { valid: false, error: 'Ingresá la clave PIN.' };
  }
  try {
    const res = await fetch('/api/system/verify-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pin: clean })
    });
    const { isJson, data } = await readJsonResponse(res);
    if (res.ok && isJson) {
      if (typeof data?.adminToken === 'string' && data.adminToken.trim()) {
        setAdminSessionToken(data.adminToken);
      }
      const plainCode =
        typeof data?.activationCodePlain === 'string' && data.activationCodePlain.trim()
          ? data.activationCodePlain.trim().toUpperCase()
          : undefined;
      if (plainCode) {
        setCachedAdminActivationCode(plainCode);
      }
      return { valid: Boolean(data?.valid), activationCodePlain: plainCode };
    }
    if ((res.status === 401 || res.status === 400 || res.status === 429) && isJson) {
      return { valid: false, error: data?.error || 'PIN incorrecto.' };
    }
  } catch {
    // Express backend unreachable (e.g. static Netlify hosting) — fallback below
  }

  const stored = getStoredSystemConfig();
  if (stored.adminPinHash) {
    try {
      const candidateHash = await hashAdminPin(clean);
      if (candidateHash === stored.adminPinHash) {
        return { valid: true, offline: true };
      }
      return { valid: false, offline: true, error: 'PIN incorrecto.' };
    } catch {
      // fall through
    }
  }

  if (!stored.hasCustomPin && clean === '1234') {
    return { valid: true, offline: true };
  }
  return { valid: false, offline: true, error: 'PIN incorrecto.' };
}

/**
 * Recover or reset the single administrator PIN via Express server OR verified Google Admin (for Netlify).
 */
export async function recoverAdminPin(params: {
  identity?: string;
  newPin?: string;
  verifiedAdminEmail?: string | null;
}): Promise<{
  ok: boolean;
  adminPin?: string;
  config?: SystemConfig;
  syncedToCloud?: boolean;
  error?: string;
}> {
  const cleanedNewPin = (params.newPin || '').trim();
  if (cleanedNewPin && cleanedNewPin.length < 4) {
    return { ok: false, error: 'La nueva clave PIN debe tener al menos 4 caracteres.' };
  }

  const nextPin = cleanedNewPin ? cleanedNewPin.slice(0, 8) : '1234';
  const effectiveIdentity = (params.identity || params.verifiedAdminEmail || '').trim();
  const isVerifiedGoogleAdmin = (params.verifiedAdminEmail || '').trim().toLowerCase() === 'omlupa@gmail.com';

  if (!effectiveIdentity) {
    return {
      ok: false,
      error: 'Ingresá tu correo/WhatsApp de administrador o verificá con tu cuenta Google Admin.'
    };
  }

  const nextPinHash = await hashAdminPin(nextPin);
  const current = getStoredSystemConfig();

  // 1. Try Express backend first when available
  try {
    const res = await fetch('/api/system/recover-pin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identity: effectiveIdentity,
        newPin: cleanedNewPin ? nextPin : ''
      })
    });

    const { isJson, data } = await readJsonResponse(res);
    if (res.status !== 404 && isJson) {
      if (!res.ok || !data?.success) {
        return { ok: false, error: data?.error || 'No se pudo verificar la identidad del administrador.' };
      }
      if (typeof data?.adminToken === 'string' && data.adminToken.trim()) {
        setAdminSessionToken(data.adminToken);
      }

      const updatedConfig: SystemConfig = stripAdminPin({
        ...current,
        ...(data.config || {}),
        adminPinHash: nextPinHash,
        hasCustomPin: nextPin !== '1234',
        updatedAt: new Date().toISOString()
      });

      try {
        localStorage.setItem(SYSTEM_CONFIG_STORAGE_KEY, JSON.stringify(updatedConfig));
      } catch {}

      const cloudSync = await savePublicSystemSettingsToFirestore({
        monthlyFee: updatedConfig.monthlyFee,
        currency: updatedConfig.currency,
        membershipTitle: updatedConfig.membershipTitle,
        billingDescription: updatedConfig.billingDescription,
        paymentAlias: updatedConfig.paymentAlias,
        paymentCbu: updatedConfig.paymentCbu,
        paymentHolder: updatedConfig.paymentHolder,
        adminPhone: updatedConfig.adminPhone,
        isMembershipRequired: updatedConfig.isMembershipRequired,
        activationCodeHash: updatedConfig.activationCodeHash,
        customDomain: updatedConfig.customDomain,
        adminPinHash: updatedConfig.adminPinHash,
        hasCustomPin: updatedConfig.hasCustomPin,
        pharmacyAdOverride: updatedConfig.pharmacyAdOverride,
        remisAdOverride: updatedConfig.remisAdOverride,
        strictDeviceAccess: updatedConfig.strictDeviceAccess,
        authorizedDeviceHashes: updatedConfig.authorizedDeviceHashes,
        updatedAt: updatedConfig.updatedAt
      });

      window.dispatchEvent(new CustomEvent('vortex_config_updated', { detail: updatedConfig }));
      return {
        ok: true,
        adminPin: nextPin,
        config: updatedConfig,
        syncedToCloud: cloudSync.ok
      };
    }
  } catch {
    // Express unreachable (static Netlify hosting) — fallback to Google Admin verification below
  }

  // 2. Static Netlify / Offline fallback: require verified Google Admin account
  if (!isVerifiedGoogleAdmin) {
    return {
      ok: false,
      error: 'En la web pública verificá tu identidad tocando "Verificar con Google Admin" (omlupa@gmail.com).'
    };
  }

  const updatedConfig: SystemConfig = stripAdminPin({
    ...current,
    adminPinHash: nextPinHash,
    hasCustomPin: nextPin !== '1234',
    updatedAt: new Date().toISOString()
  });

  try {
    localStorage.setItem(SYSTEM_CONFIG_STORAGE_KEY, JSON.stringify(updatedConfig));
  } catch {}

  const cloudSync = await savePublicSystemSettingsToFirestore({
    monthlyFee: updatedConfig.monthlyFee,
    currency: updatedConfig.currency,
    membershipTitle: updatedConfig.membershipTitle,
    billingDescription: updatedConfig.billingDescription,
    paymentAlias: updatedConfig.paymentAlias,
    paymentCbu: updatedConfig.paymentCbu,
    paymentHolder: updatedConfig.paymentHolder,
    adminPhone: updatedConfig.adminPhone,
    isMembershipRequired: updatedConfig.isMembershipRequired,
    activationCodeHash: updatedConfig.activationCodeHash,
    customDomain: updatedConfig.customDomain,
    adminPinHash: updatedConfig.adminPinHash,
    hasCustomPin: updatedConfig.hasCustomPin,
    pharmacyAdOverride: updatedConfig.pharmacyAdOverride,
    remisAdOverride: updatedConfig.remisAdOverride,
    strictDeviceAccess: updatedConfig.strictDeviceAccess,
    authorizedDeviceHashes: updatedConfig.authorizedDeviceHashes,
    updatedAt: updatedConfig.updatedAt
  });

  window.dispatchEvent(new CustomEvent('vortex_config_updated', { detail: updatedConfig }));
  return {
    ok: true,
    adminPin: nextPin,
    config: updatedConfig,
    syncedToCloud: cloudSync.ok
  };
}

function hasStoredSystemConfig(): boolean {
  try {
    return Boolean(localStorage.getItem(SYSTEM_CONFIG_STORAGE_KEY));
  } catch {
    return false;
  }
}

/**
 * Push a locally saved config up to Firestore when the admin later connects with Google.
 */
export async function syncLocalSystemConfigToCloudIfNewer(): Promise<{
  synced: boolean;
  config?: SystemConfig;
  error?: string;
}> {
  if (!hasStoredSystemConfig()) return { synced: false };
  const localCfg = getStoredSystemConfig();
  const cloudCfg = await fetchPublicSystemSettingsFromFirestore();
  const localTime = Date.parse(localCfg.updatedAt || '') || 0;
  const cloudTime = Date.parse(cloudCfg?.updatedAt || '') || 0;
  const shouldPush = hasPendingCloudSystemConfig() || localTime > cloudTime;
  if (!shouldPush) return { synced: false };

  const cloudSync = await savePublicSystemSettingsToFirestore({
    monthlyFee: localCfg.monthlyFee,
    currency: localCfg.currency,
    membershipTitle: localCfg.membershipTitle,
    billingDescription: localCfg.billingDescription,
    paymentAlias: localCfg.paymentAlias,
    paymentCbu: localCfg.paymentCbu,
    paymentHolder: localCfg.paymentHolder,
    adminPhone: localCfg.adminPhone,
    isMembershipRequired: localCfg.isMembershipRequired,
    activationCodeHash: localCfg.activationCodeHash,
    customDomain: localCfg.customDomain,
    adminPinHash: localCfg.adminPinHash,
    hasCustomPin: localCfg.hasCustomPin,
    pharmacyAdOverride: localCfg.pharmacyAdOverride,
    remisAdOverride: localCfg.remisAdOverride,
    strictDeviceAccess: localCfg.strictDeviceAccess,
    authorizedDeviceHashes: localCfg.authorizedDeviceHashes,
    updatedAt: localCfg.updatedAt
  });

  if (cloudSync.ok) {
    markSystemConfigPendingCloud(false);
    const cachedPlain = sanitizePlainActivationCode(getCachedAdminActivationCode());
    if (cachedPlain.length >= 3 && localCfg.activationCodeHash) {
      try {
        const cachedHash = await hashActivationCode(cachedPlain);
        if (cachedHash === localCfg.activationCodeHash) {
          await saveAdminPrivateSettingsToFirestore({
            activationCodePlain: cachedPlain,
            updatedAt: localCfg.updatedAt
          });
        }
      } catch {
        // ignore
      }
    }
  }
  return { synced: cloudSync.ok, config: localCfg, error: cloudSync.error };
}

/**
 * Fetch latest system configuration from Firestore (global cloud) and Express server API,
 * never overwriting an unsynced local edit while ensuring all devices adopt newer cloud updates immediately.
 */
export async function fetchSystemConfig(): Promise<SystemConfig> {
  let cloudCfg: SystemConfig | null = null;
  let serverCfg: SystemConfig | null = null;

  const [cloudRes, serverRes] = await Promise.allSettled([
    fetchPublicSystemSettingsFromFirestore(),
    fetch('/api/system/config', { cache: 'no-store' }).then(async (r) => {
      if (!r.ok) return null;
      const { isJson, data } = await readJsonResponse(r);
      return isJson ? data : null;
    })
  ]);

  if (cloudRes.status === 'fulfilled' && cloudRes.value) {
    cloudCfg = stripAdminPin({ ...DEFAULT_SYSTEM_CONFIG, ...cloudRes.value });
  }
  if (serverRes.status === 'fulfilled' && serverRes.value?.config) {
    serverCfg = stripAdminPin({ ...DEFAULT_SYSTEM_CONFIG, ...serverRes.value.config });
  }

  let chosen: SystemConfig | null = null;
  if (cloudCfg && serverCfg) {
    const cloudTime = Date.parse(cloudCfg.updatedAt || '') || 0;
    const serverTime = Date.parse(serverCfg.updatedAt || '') || 0;
    chosen = cloudTime >= serverTime ? cloudCfg : serverCfg;
  } else {
    chosen = cloudCfg || serverCfg;
  }

  if (chosen) {
    const hadLocal = hasStoredSystemConfig();
    const prevLocal = hadLocal ? getStoredSystemConfig() : null;
    if (prevLocal && hasPendingCloudSystemConfig()) {
      const localTime = Date.parse(prevLocal.updatedAt || '') || 0;
      const chosenTime = Date.parse(chosen.updatedAt || '') || 0;
      if (localTime > chosenTime) {
        return prevLocal;
      }
    }
    try {
      localStorage.setItem(SYSTEM_CONFIG_STORAGE_KEY, JSON.stringify(chosen));
    } catch {}
    if (
      typeof window !== 'undefined' &&
      (!prevLocal ||
        prevLocal.updatedAt !== chosen.updatedAt ||
        prevLocal.activationCodeHash !== chosen.activationCodeHash ||
        prevLocal.isMembershipRequired !== chosen.isMembershipRequired)
    ) {
      window.dispatchEvent(new CustomEvent('vortex_config_updated', { detail: chosen }));
    }
    return chosen;
  }

  return getStoredSystemConfig();
}

/**
 * Save and persist system configuration to Express server, Firestore (for static Netlify), and local storage.
 */
export async function saveSystemConfig(
  newConfig: Partial<SystemConfig> & { newAdminPin?: string; activationCodePlain?: string },
  currentAdminPin?: string
): Promise<{ ok: boolean; config: SystemConfig; syncedToCloud?: boolean; localOnly?: boolean; error?: string }> {
  const current = getStoredSystemConfig();
  const { newAdminPin, adminPin, activationCodePlain, ...safeFields } = newConfig;
  const effectivePinForHash = (newAdminPin || adminPin || '').trim();
  const nextAdminPinHash = effectivePinForHash
    ? await hashAdminPin(effectivePinForHash)
    : current.adminPinHash;

  const cleanActivationPlain = sanitizePlainActivationCode(activationCodePlain || '');
  const nextActivationCodeHash = cleanActivationPlain.length >= 3
    ? await hashActivationCode(cleanActivationPlain)
    : safeFields.activationCodeHash || current.activationCodeHash || DEFAULT_ACTIVATION_CODE_HASH;

  if (cleanActivationPlain.length >= 3) {
    setCachedAdminActivationCode(cleanActivationPlain);
  }

  const sanitizedLocal: SystemConfig = stripAdminPin({
    ...current,
    ...safeFields,
    activationCodeHash: nextActivationCodeHash,
    paymentAlias: (safeFields.paymentAlias !== undefined ? safeFields.paymentAlias : current.paymentAlias).trim(),
    paymentCbu: (safeFields.paymentCbu !== undefined ? safeFields.paymentCbu : current.paymentCbu).trim(),
    paymentHolder: (safeFields.paymentHolder !== undefined ? safeFields.paymentHolder : current.paymentHolder).trim(),
    adminPhone: (safeFields.adminPhone !== undefined ? safeFields.adminPhone : current.adminPhone).trim(),
    customDomain: (safeFields.customDomain !== undefined ? safeFields.customDomain : current.customDomain || '').trim(),
    adminPinHash: nextAdminPinHash,
    hasCustomPin: effectivePinForHash ? effectivePinForHash !== '1234' : current.hasCustomPin,
    updatedAt: new Date().toISOString()
  });

  let serverOk = false;
  let serverError = '';
  let finalConfig = sanitizedLocal;

  try {
    const authHeaders = getAdminAuthHeaders(currentAdminPin);
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...authHeaders
    };
    const usingBearer = Boolean(authHeaders.Authorization);

    const res = await fetch('/api/system/config', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        ...sanitizedLocal,
        ...(!usingBearer && currentAdminPin ? { currentAdminPin } : {}),
        ...(cleanActivationPlain ? { activationCodePlain: cleanActivationPlain } : {}),
        ...(newAdminPin ? { newAdminPin } : adminPin ? { newAdminPin: adminPin } : {})
      })
    });

    const { isJson, data } = await readJsonResponse(res);
    if (res.ok && isJson) {
      finalConfig = stripAdminPin({ ...sanitizedLocal, ...(data?.config || {}) });
      serverOk = true;
    } else if (res.status !== 404 && isJson) {
      serverError = data?.error || 'PIN de administrador inválido.';
    }
  } catch {
    // Express server not reachable (e.g. static Netlify hosting)
  }

  // Sync to Firestore public settings if admin is authenticated via Google
  const cloudSync = await savePublicSystemSettingsToFirestore({
    monthlyFee: finalConfig.monthlyFee,
    currency: finalConfig.currency,
    membershipTitle: finalConfig.membershipTitle,
    billingDescription: finalConfig.billingDescription,
    paymentAlias: finalConfig.paymentAlias,
    paymentCbu: finalConfig.paymentCbu,
    paymentHolder: finalConfig.paymentHolder,
    adminPhone: finalConfig.adminPhone,
    isMembershipRequired: finalConfig.isMembershipRequired,
    activationCodeHash: finalConfig.activationCodeHash,
    customDomain: finalConfig.customDomain,
    adminPinHash: finalConfig.adminPinHash,
    hasCustomPin: finalConfig.hasCustomPin,
    pharmacyAdOverride: finalConfig.pharmacyAdOverride,
    remisAdOverride: finalConfig.remisAdOverride,
    strictDeviceAccess: finalConfig.strictDeviceAccess,
    authorizedDeviceHashes: finalConfig.authorizedDeviceHashes,
    updatedAt: finalConfig.updatedAt
  });

  // Also save admin-only plaintext code & authorized devices to Firestore (`systemSettings/adminPrivate`)
  if (cloudSync.ok) {
    markSystemConfigPendingCloud(false);
    if (cleanActivationPlain.length >= 3) {
      await saveAdminPrivateSettingsToFirestore({
        activationCodePlain: cleanActivationPlain,
        updatedAt: finalConfig.updatedAt
      });
    }
  } else {
    markSystemConfigPendingCloud(true);
  }

  // If server failed ONLY because of PIN mismatch when cloudSync succeeded, keep finalConfig anyway;
  // only reject when BOTH server rejected AND cloudSync failed.
  if (serverError && !cloudSync.ok) {
    import('./systemTelemetry')
      .then(({ logSystemEvent }) => {
        logSystemEvent({
          level: 'error',
          category: 'sync',
          source: 'Configuración',
          message: 'Error al sincronizar configuración del sistema',
          detail: cloudSync.error || serverError
        });
      })
      .catch(() => {});
    return {
      ok: false,
      config: current,
      syncedToCloud: false,
      error: serverError
    };
  }

  try {
    localStorage.setItem(SYSTEM_CONFIG_STORAGE_KEY, JSON.stringify(finalConfig));
  } catch {}

  window.dispatchEvent(new CustomEvent('vortex_config_updated', { detail: finalConfig }));

  if (cloudSync.ok || serverOk) {
    import('./systemTelemetry')
      .then(({ logSystemEvent }) => {
        logSystemEvent({
          level: 'info',
          category: 'sync',
          source: 'Configuración',
          message: cloudSync.ok
            ? 'Configuración guardada en la nube (Firestore)'
            : 'Configuración guardada en servidor local',
          detail: `Alias: ${finalConfig.paymentAlias} · Cuota: $${finalConfig.monthlyFee}`
        });
      })
      .catch(() => {});
    return {
      ok: true,
      config: finalConfig,
      syncedToCloud: cloudSync.ok,
      localOnly: !cloudSync.ok,
      error: !cloudSync.ok ? cloudSync.error : undefined
    };
  }

  import('./systemTelemetry')
    .then(({ logSystemEvent }) => {
      logSystemEvent({
        level: 'warn',
        category: 'sync',
        source: 'Configuración',
        message: 'Guardado solo en este navegador (falta conectar Google Admin)',
        detail: cloudSync.error || 'Sin sesión Google Admin'
      });
    })
    .catch(() => {});

  return {
    ok: true,
    config: finalConfig,
    syncedToCloud: false,
    localOnly: true,
    error: cloudSync.error || 'Guardado solo en este navegador. Conectá Google Admin para publicarlo en Netlify y otros celulares.'
  };
}

// --- Mercado Pago Automatic Checkout & Verification Client Helpers ---

const MP_PENDING_CHECKOUT_KEY = 'vortexid_mp_pending_checkout_v1';

export interface MercadoPagoStatusResponse {
  configured: boolean;
  mode: 'production' | 'sandbox' | 'unconfigured';
  webhookSecretConfigured?: boolean;
  monthlyFee?: number;
}

export interface PendingMercadoPagoCheckout {
  externalReference: string;
  kind?: 'one_time' | 'subscription';
  preapprovalId?: string;
  payerEmail?: string;
  holderName?: string;
  dni?: string;
  phone?: string;
  createdAt: string;
}

export function getPendingMercadoPagoCheckout(): PendingMercadoPagoCheckout | null {
  try {
    const raw = localStorage.getItem(MP_PENDING_CHECKOUT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingMercadoPagoCheckout;
    return parsed?.externalReference ? parsed : null;
  } catch {
    return null;
  }
}

export function clearPendingMercadoPagoCheckout(): void {
  try {
    localStorage.removeItem(MP_PENDING_CHECKOUT_KEY);
  } catch {
    // ignore
  }
}

export async function fetchMercadoPagoStatus(): Promise<MercadoPagoStatusResponse> {
  try {
    const res = await fetch('/api/payments/mercadopago/status', {
      cache: 'no-store'
    });
    if (!res.ok) {
      return { configured: false, mode: 'unconfigured' };
    }
    const { isJson, data } = await readJsonResponse(res);
    if (!isJson) {
      return { configured: false, mode: 'unconfigured' };
    }
    return {
      configured: Boolean(data?.configured),
      mode: data?.mode === 'production' || data?.mode === 'sandbox' ? data.mode : 'unconfigured',
      webhookSecretConfigured: Boolean(data?.webhookSecretConfigured),
      monthlyFee: typeof data?.monthlyFee === 'number' ? data.monthlyFee : undefined
    };
  } catch {
    return { configured: false, mode: 'unconfigured' };
  }
}

export async function createMercadoPagoCheckout(params: {
  holderName?: string;
  dni?: string;
  phone?: string;
}): Promise<{
  ok: boolean;
  initPoint?: string;
  externalReference?: string;
  amount?: number;
  mode?: 'production' | 'sandbox';
  error?: string;
}> {
  try {
    const returnOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : getEffectiveOrigin();

    const res = await fetch('/api/payments/mercadopago/create-preference', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        holderName: (params.holderName || '').trim(),
        dni: (params.dni || '').trim(),
        phone: (params.phone || '').trim(),
        returnOrigin
      })
    });

    const { isJson, data } = await readJsonResponse(res);
    if (!isJson || !res.ok || !data?.success || !data?.initPoint) {
      return {
        ok: false,
        error: data?.error || 'No se pudo generar el link de pago con Mercado Pago.'
      };
    }

    if (data.externalReference) {
      try {
        localStorage.setItem(
          MP_PENDING_CHECKOUT_KEY,
          JSON.stringify({
            externalReference: data.externalReference,
            holderName: (params.holderName || '').trim(),
            dni: (params.dni || '').trim(),
            phone: (params.phone || '').trim(),
            createdAt: new Date().toISOString()
          } satisfies PendingMercadoPagoCheckout)
        );
      } catch {
        // ignore storage errors
      }
    }

    return {
      ok: true,
      initPoint: data.initPoint,
      externalReference: data.externalReference,
      amount: data.amount,
      mode: data.mode
    };
  } catch {
    return {
      ok: false,
      error: 'Error de red al conectar con Mercado Pago. Verificá tu conexión e intentá de nuevo.'
    };
  }
}

export async function verifyMercadoPagoPaymentClient(params: {
  paymentId: string;
  externalReference?: string;
  holderName?: string;
  dni?: string;
  phone?: string;
}): Promise<{
  ok: boolean;
  verified: boolean;
  pending?: boolean;
  paymentId?: string;
  amount?: number;
  holderName?: string;
  payerName?: string;
  error?: string;
}> {
  const cleanId = (params.paymentId || '').trim();
  if (!/^\d{5,20}$/.test(cleanId)) {
    return {
      ok: false,
      verified: false,
      error: 'El número de operación debe tener solo dígitos (ej: 1234567890).'
    };
  }

  const pendingCtx = getPendingMercadoPagoCheckout();
  const effectiveRef = (params.externalReference || pendingCtx?.externalReference || '').trim();
  const effectiveHolder = (params.holderName || pendingCtx?.holderName || '').trim();
  const effectiveDni = (params.dni || pendingCtx?.dni || '').trim();
  const effectivePhone = (params.phone || pendingCtx?.phone || '').trim();

  try {
    const res = await fetch('/api/payments/mercadopago/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentId: cleanId,
        externalReference: effectiveRef || undefined,
        holderName: effectiveHolder || undefined,
        dni: effectiveDni || undefined,
        phone: effectivePhone || undefined
      })
    });

    const { isJson, data } = await readJsonResponse(res);
    if (!isJson || !res.ok) {
      return {
        ok: false,
        verified: false,
        error: data?.error || 'No se pudo verificar el pago en Mercado Pago.'
      };
    }

    if (data.verified) {
      unlockMembershipLocally({
        holderName: data.holderName || data.payerName || effectiveHolder,
        phone: data.phone || effectiveDni,
        paymentId: data.paymentId || cleanId,
        method: 'mercadopago',
        amount: data.amount
      });
      clearPendingMercadoPagoCheckout();
      return {
        ok: true,
        verified: true,
        paymentId: data.paymentId || cleanId,
        amount: data.amount,
        holderName: data.holderName || data.payerName,
        payerName: data.payerName
      };
    }

    return {
      ok: true,
      verified: false,
      pending: Boolean(data.pending),
      error: data?.error || 'El pago todavía no figura aprobado en Mercado Pago.'
    };
  } catch {
    return {
      ok: false,
      verified: false,
      error: 'No se pudo comunicar con el servidor para validar el pago.'
    };
  }
}

export async function createMercadoPagoSubscriptionClient(params: {
  payerEmail: string;
  holderName?: string;
  dni?: string;
  phone?: string;
}): Promise<{
  ok: boolean;
  preapprovalId?: string;
  initPoint?: string;
  externalReference?: string;
  amount?: number;
  mode?: 'production' | 'sandbox';
  error?: string;
}> {
  const cleanEmail = (params.payerEmail || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    return {
      ok: false,
      error: 'Ingresá un email válido de tu cuenta de Mercado Pago para adherirte al débito automático mensual.'
    };
  }

  try {
    const returnOrigin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : getEffectiveOrigin();

    const res = await fetch('/api/payments/mercadopago/create-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payerEmail: cleanEmail,
        holderName: (params.holderName || '').trim(),
        dni: (params.dni || '').trim(),
        phone: (params.phone || '').trim(),
        returnOrigin
      })
    });

    const { isJson, data } = await readJsonResponse(res);
    if (!isJson || !res.ok || !data?.success || !data?.initPoint) {
      return {
        ok: false,
        error: data?.error || 'No se pudo iniciar la suscripción de débito automático en Mercado Pago.'
      };
    }

    if (data.externalReference) {
      try {
        localStorage.setItem(
          MP_PENDING_CHECKOUT_KEY,
          JSON.stringify({
            externalReference: data.externalReference,
            kind: 'subscription',
            preapprovalId: data.preapprovalId,
            payerEmail: cleanEmail,
            holderName: (params.holderName || '').trim(),
            dni: (params.dni || '').trim(),
            phone: (params.phone || '').trim(),
            createdAt: new Date().toISOString()
          } satisfies PendingMercadoPagoCheckout)
        );
      } catch {
        // ignore storage errors
      }
    }

    return {
      ok: true,
      preapprovalId: data.preapprovalId,
      initPoint: data.initPoint,
      externalReference: data.externalReference,
      amount: data.amount,
      mode: data.mode
    };
  } catch {
    return {
      ok: false,
      error: 'Error de red al conectar con Mercado Pago. Verificá tu conexión e intentá de nuevo.'
    };
  }
}

export async function verifyMercadoPagoSubscriptionClient(params: {
  preapprovalId?: string;
  externalReference?: string;
  holderName?: string;
  dni?: string;
  phone?: string;
}): Promise<{
  ok: boolean;
  verified: boolean;
  pending?: boolean;
  subscriptionId?: string;
  amount?: number;
  payerEmail?: string;
  nextPaymentDate?: string;
  error?: string;
}> {
  const pendingCtx = getPendingMercadoPagoCheckout();
  const cleanSubId = (params.preapprovalId || pendingCtx?.preapprovalId || '').trim();
  if (!/^[a-zA-Z0-9_-]{8,64}$/.test(cleanSubId)) {
    return {
      ok: false,
      verified: false,
      error: 'Código de suscripción inválido o faltante.'
    };
  }

  const effectiveRef = (params.externalReference || pendingCtx?.externalReference || '').trim();
  const effectiveHolder = (params.holderName || pendingCtx?.holderName || '').trim();
  const effectiveDni = (params.dni || pendingCtx?.dni || '').trim();
  const effectivePhone = (params.phone || pendingCtx?.phone || '').trim();

  try {
    const res = await fetch('/api/payments/mercadopago/verify-subscription', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        preapprovalId: cleanSubId,
        externalReference: effectiveRef || undefined,
        holderName: effectiveHolder || undefined,
        dni: effectiveDni || undefined,
        phone: effectivePhone || undefined
      })
    });

    const { isJson, data } = await readJsonResponse(res);
    if (!isJson || !res.ok) {
      return {
        ok: false,
        verified: false,
        error: data?.error || 'No se pudo verificar el débito automático en Mercado Pago.'
      };
    }

    if (data.verified) {
      unlockMembershipLocally({
        holderName: data.holderName || effectiveHolder || data.payerEmail || 'Suscriptor Débito Automático',
        phone: data.phone || effectiveDni,
        paymentId: `SUB-${data.subscriptionId || cleanSubId}`,
        method: 'mercadopago',
        amount: data.amount
      });
      clearPendingMercadoPagoCheckout();
      return {
        ok: true,
        verified: true,
        subscriptionId: data.subscriptionId || cleanSubId,
        amount: data.amount,
        payerEmail: data.payerEmail,
        nextPaymentDate: data.nextPaymentDate
      };
    }

    return {
      ok: true,
      verified: false,
      pending: Boolean(data.pending),
      error: data?.error || 'El débito automático todavía figura pendiente de autorización en Mercado Pago.'
    };
  } catch {
    return {
      ok: false,
      verified: false,
      error: 'No se pudo comunicar con el servidor para validar la suscripción.'
    };
  }
}

export function isDeviceAuthorizedInConfig(config: SystemConfig, deviceHash: string): boolean {
  if (!deviceHash) return false;
  const list = Array.isArray(config.authorizedDeviceHashes) ? config.authorizedDeviceHashes : [];
  return list.includes(deviceHash.toLowerCase());
}

export async function syncAuthorizedDevicesFromCloud(): Promise<AuthorizedDeviceEntry[]> {
  const local = getCachedAuthorizedDevicesMeta();
  const remote = await fetchAdminPrivateSettingsFromFirestore();
  if (remote?.authorizedDevices && Array.isArray(remote.authorizedDevices)) {
    setCachedAuthorizedDevicesMeta(remote.authorizedDevices);
    return remote.authorizedDevices;
  }
  return local;
}

export async function saveAuthorizedDevicesList(
  devices: AuthorizedDeviceEntry[],
  currentAdminPin?: string,
  strictDeviceAccess = true
): Promise<{
  ok: boolean;
  config: SystemConfig;
  devices: AuthorizedDeviceEntry[];
  syncedToCloud?: boolean;
  error?: string;
}> {
  const cleanDevices = devices.slice(0, 15);
  const hashes = Array.from(
    new Set(cleanDevices.map((d) => d.hash.trim().toLowerCase()).filter((h) => /^[a-f0-9]{64}$/.test(h)))
  ).slice(0, 15);

  setCachedAuthorizedDevicesMeta(cleanDevices);

  const res = await saveSystemConfig(
    {
      strictDeviceAccess,
      authorizedDeviceHashes: hashes
    },
    currentAdminPin
  );

  if (res.syncedToCloud) {
    await saveAdminPrivateSettingsToFirestore({
      authorizedDevices: cleanDevices,
      updatedAt: res.config.updatedAt
    });
  }

  return {
    ok: res.ok,
    config: res.config,
    devices: cleanDevices,
    syncedToCloud: res.syncedToCloud,
    error: res.error
  };
}



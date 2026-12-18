export type AdminDeviceType = 'mobile' | 'pc';

export interface AuthorizedDeviceEntry {
  code: string;
  hash: string;
  label: string;
  deviceType: AdminDeviceType;
  addedAt: string;
}

const LOCAL_DEVICE_CODE_KEY = 'vortex_control_device_code_v1';
const LOCAL_AUTHORIZED_DEVICES_META_KEY = 'vortex_authorized_devices_meta_v1';

export function normalizeDeviceCode(raw?: string): string {
  const cleaned = String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('VX-') && cleaned.length >= 6) {
    return cleaned.slice(0, 32);
  }
  const bare = cleaned.replace(/-/g, '');
  if (bare.length === 8) {
    return `VX-${bare.slice(0, 4)}-${bare.slice(4, 8)}`;
  }
  return cleaned.slice(0, 32);
}

export function generateNewDeviceCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 8; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let raw = '';
  for (let i = 0; i < 8; i++) {
    raw += chars[bytes[i] % chars.length];
  }
  return `VX-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

export function setLocalDeviceCode(code: string): string {
  const normalized = normalizeDeviceCode(code);
  if (!normalized || normalized.length < 6) return '';
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(LOCAL_DEVICE_CODE_KEY, normalized);
    } catch {
      // ignore storage quota errors
    }
  }
  return normalized;
}

export function getOrCreateLocalDeviceCode(): string {
  if (typeof window === 'undefined') return 'VX-0000-0000';
  try {
    const existing = normalizeDeviceCode(localStorage.getItem(LOCAL_DEVICE_CODE_KEY) || '');
    if (existing && existing.length >= 6) {
      return existing;
    }
    const created = generateNewDeviceCode();
    localStorage.setItem(LOCAL_DEVICE_CODE_KEY, created);
    return created;
  } catch {
    return generateNewDeviceCode();
  }
}

export function detectLocalDeviceInfo(): { deviceType: AdminDeviceType; suggestedLabel: string } {
  if (typeof navigator === 'undefined') {
    return { deviceType: 'pc', suggestedLabel: 'PC Administrador' };
  }
  const ua = navigator.userAgent || '';
  if (/Android/i.test(ua)) {
    return { deviceType: 'mobile', suggestedLabel: 'Mi Celular Android' };
  }
  if (/iPhone/i.test(ua)) {
    return { deviceType: 'mobile', suggestedLabel: 'Mi iPhone' };
  }
  if (/iPad|Tablet/i.test(ua)) {
    return { deviceType: 'mobile', suggestedLabel: 'Mi Tablet' };
  }
  if (/Mobile/i.test(ua)) {
    return { deviceType: 'mobile', suggestedLabel: 'Mi Celular' };
  }
  if (/Windows/i.test(ua)) {
    return { deviceType: 'pc', suggestedLabel: 'Mi PC Windows' };
  }
  if (/Macintosh|Mac OS/i.test(ua)) {
    return { deviceType: 'pc', suggestedLabel: 'Mi Mac' };
  }
  if (/Linux/i.test(ua)) {
    return { deviceType: 'pc', suggestedLabel: 'Mi PC Linux' };
  }
  return { deviceType: 'pc', suggestedLabel: 'PC Designada' };
}

export async function hashDeviceCode(code: string): Promise<string> {
  const normalized = normalizeDeviceCode(code);
  if (!normalized || typeof crypto === 'undefined' || !crypto.subtle) return '';
  const data = new TextEncoder().encode(`vortex-admin-device:${normalized}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function getCurrentDeviceHash(): Promise<string> {
  return hashDeviceCode(getOrCreateLocalDeviceCode());
}

export function getCachedAuthorizedDevicesMeta(): AuthorizedDeviceEntry[] {
  try {
    const raw = localStorage.getItem(LOCAL_AUTHORIZED_DEVICES_META_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AuthorizedDeviceEntry =>
        Boolean(item && typeof item.code === 'string' && typeof item.hash === 'string' && typeof item.label === 'string')
    );
  } catch {
    return [];
  }
}

export function setCachedAuthorizedDevicesMeta(entries: AuthorizedDeviceEntry[]): void {
  try {
    localStorage.setItem(LOCAL_AUTHORIZED_DEVICES_META_KEY, JSON.stringify(entries.slice(0, 15)));
  } catch {
    // ignore storage quota errors
  }
}

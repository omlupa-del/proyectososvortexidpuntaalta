/**
 * Push Notification System for Vortex ID Punta Alta.
 * Handles push notifications for emergencies, pharmacy shift changes,
 * weather alerts, and official service notices.
 */

export type PushAlertType = 'emergency' | 'pharmacy' | 'weather' | 'general';

export interface PushAlert {
  id: string;
  type: PushAlertType;
  title: string;
  body: string;
  timestamp: string;
  dataUrl?: string;
  author?: string;
  urgent?: boolean;
  deliveredNative?: boolean;
}

const STORAGE_KEY_ALERTS = 'vortex_push_alerts_history';
const STORAGE_KEY_PREFS = 'vortex_push_preferences';

export interface PushPreferences {
  emergencyAlerts: boolean;
  pharmacyAlerts: boolean;
  weatherAlerts: boolean;
  serviceAlerts: boolean;
}

export const DEFAULT_PUSH_PREFERENCES: PushPreferences = {
  emergencyAlerts: true,
  pharmacyAlerts: true,
  weatherAlerts: true,
  serviceAlerts: true
};

/**
 * Filter out legacy test/placeholder entries that do not match real Punta Alta pharmacies.
 */
export function isLegacyInvalidPushAlert(alert: Partial<PushAlert> | null | undefined): boolean {
  if (!alert) return true;
  const hay = `${alert.title || ''} ${alert.body || ''}`.toLowerCase();
  return hay.includes('farmacia del pueblo') || hay.includes('paso 498');
}

export function sanitizePushAlerts(alerts: PushAlert[]): PushAlert[] {
  const seen = new Set<string>();
  const cleaned: PushAlert[] = [];
  for (const item of alerts) {
    if (!item || !item.id || isLegacyInvalidPushAlert(item)) continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    cleaned.push(item);
  }
  return cleaned.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
}

let swRegistration: ServiceWorkerRegistration | null = null;
let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null = null;

let swListenersBound = false;
let lastSwUpdateCheckAt = 0;

function reloadOnceForNewSw() {
  try {
    const lastReload = Number(sessionStorage.getItem('vortex_sw_last_reload_ts') || '0');
    if (Date.now() - lastReload < 15000) return;
    sessionStorage.setItem('vortex_sw_last_reload_ts', String(Date.now()));
  } catch {
    // ignore storage errors
  }
  window.location.reload();
}

/**
 * Register Service Worker and initialize push notification listener
 */
export function initPushNotifications(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return Promise.resolve(null);
  }
  if (swRegistrationPromise) {
    return swRegistrationPromise;
  }

  swRegistrationPromise = (async () => {
    try {
      const hadController = Boolean(navigator.serviceWorker.controller);
      const reg = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none'
      });
      swRegistration = reg;

      // If a newer worker is already waiting, promote it immediately
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      }

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            installing.postMessage({ type: 'SKIP_WAITING' });
          }
        });
      });

      // Force immediate check for newer Service Worker builds (prevents stale Netlify versions)
      lastSwUpdateCheckAt = Date.now();
      reg.update().catch(() => {});

      if (!swListenersBound) {
        swListenersBound = true;

        // Auto-reload once when a new Service Worker takes over an existing session
        navigator.serviceWorker.addEventListener('controllerchange', () => {
          if (!hadController) return;
          reloadOnceForNewSw();
        });

        // Re-check for Netlify SW updates when returning to the app or regaining connectivity
        const checkForUpdates = () => {
          if (document.visibilityState === 'hidden') return;
          const now = Date.now();
          if (now - lastSwUpdateCheckAt < 30000) return;
          lastSwUpdateCheckAt = now;
          reg.update().catch(() => {});
        };
        document.addEventListener('visibilitychange', checkForUpdates);
        window.addEventListener('online', checkForUpdates);

        // Listen for messages from SW (e.g. notification clicks or forced activation)
        navigator.serviceWorker.addEventListener('message', (event) => {
          if (event.data && event.data.type === 'PUSH_NOTIFICATION_CLICKED') {
            window.dispatchEvent(new CustomEvent('vortex_notification_opened', { detail: event.data.payload }));
          }
        });
      }

      return reg;
    } catch (err) {
      console.warn('Service worker registration failed:', err);
      return null;
    }
  })();

  return swRegistrationPromise;
}

/**
 * Check current push permission status
 */
export function getPushPermissionState(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

/**
 * Request notification permission from user
 */
export async function requestPushPermission(): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }

  try {
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      if (!swRegistration) {
        await initPushNotifications();
      }
      return true;
    }
    return false;
  } catch (err) {
    console.error('Error requesting notification permission:', err);
    return false;
  }
}

/**
 * Retrieve saved notification preferences
 */
export function getPushPreferences(): PushPreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PREFS);
    if (raw) return { ...DEFAULT_PUSH_PREFERENCES, ...JSON.parse(raw) };
  } catch {
    // fallback
  }
  return DEFAULT_PUSH_PREFERENCES;
}

/**
 * Save notification preferences
 */
export function savePushPreferences(prefs: PushPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY_PREFS, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

function buildInitialCivicAlerts(): PushAlert[] {
  return [
    {
      id: 'alert-01',
      type: 'pharmacy',
      title: '💊 Turno Farmacéutico Oficial · Punta Alta',
      body: 'Guardia 24hs (08:30 a 08:30 hs) sincronizada con las 20 farmacias reales de Coronel Rosales.',
      timestamp: new Date().toISOString(),
      urgent: false
    },
    {
      id: 'alert-02',
      type: 'emergency',
      title: '🚨 Red de Auxilio SAME 107 · Defensa Civil 103',
      body: 'Canales de emergencia médica y protección ciudadana operativos las 24hs en todo el distrito.',
      timestamp: new Date(Date.now() - 3600000 * 2).toISOString(),
      urgent: true
    }
  ];
}

/**
 * Retrieve push alert history (scrubbing any outdated placeholder records)
 */
export function getPushHistory(): PushAlert[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_ALERTS);
    if (raw) {
      const parsed = JSON.parse(raw) as PushAlert[];
      if (Array.isArray(parsed)) {
        const cleaned = sanitizePushAlerts(parsed);
        if (cleaned.length !== parsed.length) {
          localStorage.setItem(STORAGE_KEY_ALERTS, JSON.stringify(cleaned));
        }
        return cleaned;
      }
    }
  } catch {
    // ignore
  }

  const initialAlerts = buildInitialCivicAlerts();
  try {
    localStorage.setItem(STORAGE_KEY_ALERTS, JSON.stringify(initialAlerts));
  } catch {
    // ignore
  }

  return initialAlerts;
}

/**
 * Save alert to history
 */
export function saveAlertToHistory(alert: PushAlert): void {
  if (isLegacyInvalidPushAlert(alert)) return;
  try {
    const history = getPushHistory();
    const updated = sanitizePushAlerts([alert, ...history]).slice(0, 50);
    localStorage.setItem(STORAGE_KEY_ALERTS, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('vortex_alerts_updated', { detail: updated }));
  } catch {
    // ignore
  }
}

/**
 * Remove a single alert from local history
 */
export function deletePushAlert(id: string): PushAlert[] {
  try {
    const updated = getPushHistory().filter((item) => item.id !== id);
    localStorage.setItem(STORAGE_KEY_ALERTS, JSON.stringify(updated));
    window.dispatchEvent(new CustomEvent('vortex_alerts_updated', { detail: updated }));
    return updated;
  } catch {
    return [];
  }
}

/**
 * Clear local push alert history
 */
export function clearPushHistory(): PushAlert[] {
  try {
    localStorage.setItem(STORAGE_KEY_ALERTS, JSON.stringify([]));
    window.dispatchEvent(new CustomEvent('vortex_alerts_updated', { detail: [] }));
  } catch {
    // ignore
  }
  return [];
}

async function resolveReadyServiceWorker(timeoutMs = 1500): Promise<ServiceWorkerRegistration | null> {
  if (swRegistration) return swRegistration;
  if (!('serviceWorker' in navigator)) return null;
  try {
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), timeoutMs))
    ]);
    if (reg) swRegistration = reg;
    return reg;
  } catch {
    return null;
  }
}

/**
 * Send / Trigger a Push Notification
 * Broadcasts to Service Worker and optionally syncs with backend server
 */
export async function triggerPushNotification(params: {
  type: PushAlertType;
  title: string;
  body: string;
  dataUrl?: string;
  urgent?: boolean;
  adminPin?: string;
  localOnly?: boolean;
}): Promise<PushAlert> {
  const alert: PushAlert = {
    id: `vtx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: params.type,
    title: params.title,
    body: params.body,
    timestamp: new Date().toISOString(),
    dataUrl: params.dataUrl || '/',
    urgent: params.urgent ?? (params.type === 'emergency'),
    deliveredNative: false
  };

  // 1. Save locally in history
  saveAlertToHistory(alert);

  // 2. Trigger native browser push notification via Service Worker or Notification API
  if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
    try {
      const reg = await resolveReadyServiceWorker(1500);
      if (reg && 'showNotification' in reg) {
        let vibration = [200, 100, 200];
        if (alert.type === 'emergency') {
          vibration = [400, 150, 400, 150, 600];
        }

        await reg.showNotification(alert.title, {
          body: alert.body,
          icon: '/icon-192.png?v=36',
          badge: '/icon-192.png?v=36',
          tag: alert.id,
          vibrate: vibration,
          data: { url: alert.dataUrl },
          requireInteraction: alert.type === 'emergency'
        } as unknown as NotificationOptions);
        alert.deliveredNative = true;
      } else {
        new Notification(alert.title, {
          body: alert.body,
          icon: '/icon-192.png?v=36',
          tag: alert.id
        });
        alert.deliveredNative = true;
      }
    } catch (err) {
      console.warn('Native push notification error:', err);
    }
  }

  // 3. Sync to server API when this is a real/admin broadcast (skip local device tests to avoid spurious 401s)
  if (!params.localOnly) {
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (params.adminPin) {
        headers['x-admin-pin'] = params.adminPin;
      }
      const res = await fetch('/api/push/broadcast', {
        method: 'POST',
        headers,
        body: JSON.stringify(alert)
      });
      if (!res.ok) {
        console.warn('Push broadcast server response:', res.status);
      }
    } catch {
      // ignore offline sync errors
    }
  }

  return alert;
}

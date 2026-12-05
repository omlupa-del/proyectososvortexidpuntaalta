export interface AlertHistoryEntry {
  id: string;
  sentAt: string;
  contactLabel: string;
  contactPhone?: string;
  locationSummary?: string;
}

const ALERT_HISTORY_STORAGE_KEY = 'vortex_alert_history_v1';
const MAX_ALERT_HISTORY_ITEMS = 25;
export const ALERT_HISTORY_CHANGED_EVENT = 'vortex_alert_history_changed';

function isValidEntry(value: unknown): value is AlertHistoryEntry {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.id === 'string' &&
    typeof candidate.sentAt === 'string' &&
    typeof candidate.contactLabel === 'string'
  );
}

export function loadAlertHistory(): AlertHistoryEntry[] {
  try {
    const raw = localStorage.getItem(ALERT_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidEntry).slice(0, MAX_ALERT_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function addAlertHistoryEntry(
  entry: Omit<AlertHistoryEntry, 'id' | 'sentAt'>
): AlertHistoryEntry[] {
  const newItem: AlertHistoryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    sentAt: new Date().toISOString(),
    contactLabel: entry.contactLabel.trim() || 'WhatsApp',
    contactPhone: entry.contactPhone?.trim() || undefined,
    locationSummary: entry.locationSummary?.trim() || undefined
  };

  const current = loadAlertHistory();
  const next = [newItem, ...current].slice(0, MAX_ALERT_HISTORY_ITEMS);

  try {
    localStorage.setItem(ALERT_HISTORY_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(ALERT_HISTORY_CHANGED_EVENT));
  } catch {
    // Ignore storage quota errors silently in emergency flows
  }

  return next;
}

export function clearAlertHistory(): void {
  try {
    localStorage.removeItem(ALERT_HISTORY_STORAGE_KEY);
    window.dispatchEvent(new CustomEvent(ALERT_HISTORY_CHANGED_EVENT));
  } catch {
    // Ignore storage errors
  }
}

export function formatAlertTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  });
}

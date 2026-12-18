export type PrintedBatchDensity = 'compact_20' | 'large_12';

export interface PrintedBatchEntry {
  id: string;
  from: number;
  to: number;
  count: number;
  density: PrintedBatchDensity;
  printedAt: string;
}

export interface BatchPrintState {
  nextStartNumber: number;
  history: PrintedBatchEntry[];
  updatedAt: string;
}

const STORAGE_KEY = 'vortex_keychain_batch_print_state_v1';
const MAX_HISTORY_ENTRIES = 25;

export function sanitizePrintedBatchHistory(raw: unknown): PrintedBatchEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: PrintedBatchEntry[] = [];
  const seenKeys = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<PrintedBatchEntry>;
    const from = Math.floor(Number(obj.from));
    const to = Math.floor(Number(obj.to));
    if (!Number.isFinite(from) || !Number.isFinite(to) || from < 1 || to < from || to > 999999) {
      continue;
    }
    const count = Math.min(24, Math.max(1, to - from + 1));
    const density: PrintedBatchDensity = obj.density === 'large_12' ? 'large_12' : 'compact_20';
    const printedAt =
      typeof obj.printedAt === 'string' && obj.printedAt.trim()
        ? obj.printedAt.trim().slice(0, 64)
        : new Date().toISOString();
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim().slice(0, 64)
        : `${from}_${to}_${density}`;
    const dedupeKey = `${from}-${to}-${density}`;
    if (seenKeys.has(dedupeKey)) continue;
    seenKeys.add(dedupeKey);
    out.push({ id, from, to, count, density, printedAt });
    if (out.length >= MAX_HISTORY_ENTRIES) break;
  }
  return out;
}

export function getLocalBatchPrintState(): BatchPrintState {
  const fallback: BatchPrintState = {
    nextStartNumber: 1,
    history: [],
    updatedAt: ''
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BatchPrintState>;
    const history = sanitizePrintedBatchHistory(parsed.history);
    const highestFromHistory = history.reduce((max, item) => Math.max(max, item.to + 1), 1);
    const parsedNext = Math.floor(Number(parsed.nextStartNumber) || 1);
    return {
      nextStartNumber: Math.min(999999, Math.max(1, parsedNext, highestFromHistory)),
      history,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : ''
    };
  } catch {
    return fallback;
  }
}

export function saveLocalBatchPrintState(state: BatchPrintState): BatchPrintState {
  const history = sanitizePrintedBatchHistory(state.history);
  const clean: BatchPrintState = {
    nextStartNumber: Math.min(999999, Math.max(1, Math.floor(Number(state.nextStartNumber) || 1))),
    history,
    updatedAt: state.updatedAt || new Date().toISOString()
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(clean));
    } catch {
      // ignore quota errors
    }
  }
  return clean;
}

export function recordPrintedBatchLocal(params: {
  from: number;
  to: number;
  density: PrintedBatchDensity;
}): BatchPrintState {
  const current = getLocalBatchPrintState();
  const from = Math.min(999999, Math.max(1, Math.floor(params.from)));
  const to = Math.min(999999, Math.max(from, Math.floor(params.to)));
  const count = Math.min(24, Math.max(1, to - from + 1));
  const now = new Date().toISOString();

  const newEntry: PrintedBatchEntry = {
    id: `${from}_${to}_${Date.now()}`,
    from,
    to,
    count,
    density: params.density,
    printedAt: now
  };

  const filtered = current.history.filter(
    (item) => !(item.from === from && item.to === to && item.density === params.density)
  );
  const nextHistory = [newEntry, ...filtered].slice(0, MAX_HISTORY_ENTRIES);
  const nextStartNumber = Math.min(999999, Math.max(current.nextStartNumber, to + 1));

  return saveLocalBatchPrintState({
    nextStartNumber,
    history: nextHistory,
    updatedAt: now
  });
}

export function mergeBatchPrintStates(
  local: BatchPrintState,
  remote?: { nextBatchStartNumber?: number; printedBatchHistory?: PrintedBatchEntry[]; updatedAt?: string } | null
): BatchPrintState {
  if (!remote) return local;
  const remoteHistory = sanitizePrintedBatchHistory(remote.printedBatchHistory);
  const combined = [...local.history, ...remoteHistory].sort((a, b) =>
    b.printedAt.localeCompare(a.printedAt)
  );
  const mergedHistory = sanitizePrintedBatchHistory(combined);
  const highestFromMerged = mergedHistory.reduce((max, item) => Math.max(max, item.to + 1), 1);
  const remoteNext = Math.floor(Number(remote.nextBatchStartNumber) || 1);
  const nextStartNumber = Math.min(
    999999,
    Math.max(1, local.nextStartNumber, remoteNext, highestFromMerged)
  );

  return saveLocalBatchPrintState({
    nextStartNumber,
    history: mergedHistory,
    updatedAt: new Date().toISOString()
  });
}

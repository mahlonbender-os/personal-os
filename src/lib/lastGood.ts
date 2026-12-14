export type GateCode = 'reauth' | 'sheet_unavailable';

export type LastGood<T> = { savedAt: string; data: T };

export function responseGate(data: unknown): GateCode | null {
  if (!data || typeof data !== 'object') return 'sheet_unavailable';
  const row = data as { code?: unknown; error?: unknown };
  if (row.code === 'reauth') return 'reauth';
  if (row.code === 'sheet_unavailable') return 'sheet_unavailable';
  if (typeof row.error === 'string' && row.error) return 'sheet_unavailable';
  return null;
}

export function writeLastGood(key: string, data: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify({ savedAt: new Date().toISOString(), data }));
  } catch {
    // Private mode can block storage. The screen still shows the live response.
  }
}

export function readLastGood<T>(key: string, validate: (data: unknown) => data is T): LastGood<T> | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { savedAt?: unknown; data?: unknown };
    if (!parsed || typeof parsed.savedAt !== 'string' || !parsed.savedAt) return null;
    if (!validate(parsed.data)) return null;
    return { savedAt: parsed.savedAt, data: parsed.data };
  } catch {
    return null;
  }
}

/** Newest savedAt among keys that start with prefix. Invalid entries are skipped. */
export function readNewestLastGood<T>(prefix: string, validate: (data: unknown) => data is T): LastGood<T> | null {
  try {
    let best: LastGood<T> | null = null;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(prefix)) continue;
      const row = readLastGood(key, validate);
      if (!row) continue;
      if (!best || row.savedAt > best.savedAt) best = row;
    }
    return best;
  } catch {
    return null;
  }
}

import * as crypto from 'node:crypto';

export function canonicalizeValue(value: unknown): unknown {
  if (value === null || value === undefined) return null;
  if (Array.isArray(value)) {
    return value.map((item) => canonicalizeValue(item));
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) {
        out[key] = canonicalizeValue(v);
      }
    }
    return out;
  }
  return value;
}

export function computeRowContentHash(
  row: Record<string, unknown>,
  ignoreColumns: readonly string[] = [],
): string {
  const ignored = new Set(ignoreColumns);
  const filtered: Record<string, unknown> = {};
  for (const key of Object.keys(row).sort()) {
    if (ignored.has(key)) continue;
    filtered[key] = canonicalizeValue(row[key]);
  }
  const digest = crypto.createHash('sha256').update(JSON.stringify(filtered), 'utf8').digest('hex');
  return `sha256:${digest}`;
}

export function formatRowUpdatedAt(raw: unknown): string | null {
  if (raw === null || raw === undefined || raw === '') return null;
  if (raw instanceof Date) return raw.toISOString();
  const num = typeof raw === 'number' ? raw : Number(raw);
  if (Number.isFinite(num) && num > 1_000_000_000_000) {
    return new Date(num).toISOString();
  }
  if (Number.isFinite(num) && num > 1_000_000_000 && num <= 1_000_000_000_000) {
    return new Date(num * 1000).toISOString();
  }
  const parsed = Date.parse(String(raw));
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : String(raw);
}

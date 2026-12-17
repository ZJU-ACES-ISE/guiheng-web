import type { S } from './api';
const equal = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Preserve edited values, merge remotely changed untouched fields on explicit reload. */
function merge(remote: unknown, baseline: unknown, local: unknown): unknown {
  if (equal(local, baseline)) return remote;
  if (remote && baseline && local && typeof remote === 'object' && typeof baseline === 'object' && typeof local === 'object' && !Array.isArray(remote) && !Array.isArray(baseline) && !Array.isArray(local)) {
    const r = remote as Record<string, unknown>, b = baseline as Record<string, unknown>, l = local as Record<string, unknown>;
    return Object.fromEntries([...new Set([...Object.keys(r), ...Object.keys(l)])].map(key => [key, merge(r[key], b[key], l[key])]));
  }
  return local;
}
export function rebaseDraft(remote: S<'DraftValues'>, baseline: S<'DraftValues'>, local: S<'DraftValues'>): S<'DraftValues'> {
  return merge(remote, baseline, local) as S<'DraftValues'>;
}
/** Gateway run progress is a ratio, independently of metric units. */
export function runPercent(progress: number) { return Math.round(Math.max(0, Math.min(1, progress)) * 100); }

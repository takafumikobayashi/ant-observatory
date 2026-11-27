const nf = (opts: Intl.NumberFormatOptions) => new Intl.NumberFormat('ja-JP', opts);

export const fmtPct = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined ? '—' : `${v > 0 ? '+' : ''}${(v * 100).toFixed(digits)}%`;
export const fmtUsd = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined ? '—' : `$${nf({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v)}`;
export const fmtInt = (v: number | null | undefined) => (v === null || v === undefined ? '—' : nf({}).format(v));
export const fmtNum = (v: number | null | undefined, digits = 2) =>
  v === null || v === undefined ? '—' : nf({ minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v);

/** YYYY-MM-DD → 2026年11月19日 */
export function fmtDate(d: string | null | undefined) {
  if (!d) return '—';
  const [y, m, day] = d.slice(0, 10).split('-').map(Number);
  return `${y}年${m}月${day}日`;
}
export const fmtDateShort = (d: string) => d.slice(0, 10).replaceAll('-', '.');
export const signClass = (v: number | null | undefined) => (v == null ? '' : v > 0 ? 'pos' : v < 0 ? 'neg' : '');

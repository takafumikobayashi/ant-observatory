/**
 * Pure analysis functions. No I/O. All returns are decimals (0.05 = +5%).
 * See docs/ANALYSIS_METHODS.md for definitions.
 */
import type { PriceBar } from './types';

export interface Point {
  date: string;
  value: number;
}

const closeOf = (b: PriceBar) => b.adjClose ?? b.close;

/** Sort bars ascending by date and drop duplicates (last wins). */
export function normalizeBars(bars: PriceBar[]): PriceBar[] {
  const map = new Map<string, PriceBar>();
  for (const b of bars) map.set(b.date, b);
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/** Return from a reference price to the latest close. */
export function returnFrom(reference: number, latest: number): number {
  if (!(reference > 0)) throw new Error('reference price must be positive');
  return latest / reference - 1;
}

/**
 * Rebase a series so that the close on (or the first close after) baseDate = 100.
 * Bars before baseDate are dropped.
 */
export function rebase(bars: PriceBar[], baseDate?: string, base = 100): Point[] {
  const sorted = normalizeBars(bars);
  const start = baseDate ? sorted.findIndex((b) => b.date >= baseDate) : 0;
  if (start < 0 || sorted.length === 0) return [];
  const ref = closeOf(sorted[start]);
  return sorted.slice(start).map((b) => ({ date: b.date, value: (closeOf(b) / ref) * base }));
}

/**
 * First date on/after `from` on which every series has a bar, or null.
 * Used so that a multi-series comparison is rebased on one common date.
 */
export function commonBaseDate(dateLists: string[][], from?: string): string | null {
  if (dateLists.length === 0 || dateLists.some((d) => d.length === 0)) return null;
  const sets = dateLists.slice(1).map((d) => new Set(d));
  const candidates = [...dateLists[0]].sort().filter((d) => !from || d >= from);
  return candidates.find((d) => sets.every((s) => s.has(d))) ?? null;
}

export interface ComparableRebase {
  /** Common base date shared by all series, or null if there is none */
  commonBase: string | null;
  /** Rebased points per series id; each series' own base is points[0].date */
  series: Map<string, Point[]>;
}

/**
 * Rebase several series to 100 for comparison. When a common trading date
 * exists on/after `from`, every series is rebased on that same date, so the
 * values and percentage changes cover the same period. Otherwise each series
 * falls back to its own first bar on/after `from` (callers must then label
 * each series' base date individually).
 */
export function rebaseComparable(input: { id: string; bars: PriceBar[] }[], from?: string): ComparableRebase {
  const sorted = input.map((s) => ({ id: s.id, bars: normalizeBars(s.bars) }));
  const commonBase = commonBaseDate(sorted.map((s) => s.bars.map((b) => b.date)), from);
  const series = new Map<string, Point[]>();
  for (const s of sorted) {
    const pts = rebase(s.bars, commonBase ?? from);
    if (pts.length) series.set(s.id, pts);
  }
  return { commonBase, series };
}

/** Simple daily returns r_t = C_t / C_{t-1} - 1 */
export function dailyReturns(bars: PriceBar[]): Point[] {
  const s = normalizeBars(bars);
  const out: Point[] = [];
  for (let i = 1; i < s.length; i++) out.push({ date: s[i].date, value: closeOf(s[i]) / closeOf(s[i - 1]) - 1 });
  return out;
}

export interface DrawdownResult {
  /** Highest close so far (all-time high since listing, based on closes) */
  peak: number;
  peakDate: string;
  latest: number;
  latestDate: string;
  /** latest / peak - 1 (≤ 0) */
  drawdown: number;
  /** Most negative drawdown observed */
  maxDrawdown: number;
}

export function drawdown(bars: PriceBar[]): DrawdownResult | null {
  const s = normalizeBars(bars);
  if (s.length === 0) return null;
  let peak = closeOf(s[0]);
  let peakDate = s[0].date;
  let maxDd = 0;
  for (const b of s) {
    const c = closeOf(b);
    if (c > peak) {
      peak = c;
      peakDate = b.date;
    }
    maxDd = Math.min(maxDd, c / peak - 1);
  }
  const last = s[s.length - 1];
  return { peak, peakDate, latest: closeOf(last), latestDate: last.date, drawdown: closeOf(last) / peak - 1, maxDrawdown: maxDd };
}

/** Align multiple return series on common dates. */
export function alignByDate(series: Point[][]): { dates: string[]; values: number[][] } {
  if (series.length === 0) return { dates: [], values: [] };
  const maps = series.map((s) => new Map(s.map((p) => [p.date, p.value])));
  const dates = [...maps[0].keys()].filter((d) => maps.every((m) => m.has(d))).sort();
  return { dates, values: maps.map((m) => dates.map((d) => m.get(d)!)) };
}

/** Pearson correlation. Returns null if fewer than minSamples or zero variance. */
export function pearson(a: number[], b: number[], minSamples = 3): number | null {
  const n = Math.min(a.length, b.length);
  if (n < minSamples) return null;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let cov = 0;
  let va = 0;
  let vb = 0;
  for (let i = 0; i < n; i++) {
    cov += (a[i] - ma) * (b[i] - mb);
    va += (a[i] - ma) ** 2;
    vb += (b[i] - mb) ** 2;
  }
  if (va === 0 || vb === 0) return null;
  return cov / Math.sqrt(va * vb);
}

export interface CorrelationMatrix {
  ids: string[];
  matrix: (number | null)[][];
  /** Number of overlapping observations per pair */
  samples: number[][];
}

/** Pairwise correlation of daily returns (pairwise-complete observations). */
export function correlationMatrix(input: Record<string, PriceBar[]>, minSamples = 20): CorrelationMatrix {
  const ids = Object.keys(input);
  const rets = ids.map((id) => dailyReturns(input[id]));
  const matrix: (number | null)[][] = [];
  const samples: number[][] = [];
  for (let i = 0; i < ids.length; i++) {
    matrix.push([]);
    samples.push([]);
    for (let j = 0; j < ids.length; j++) {
      const { values } = alignByDate([rets[i], rets[j]]);
      const n = values[0]?.length ?? 0;
      samples[i].push(n);
      matrix[i].push(i === j ? (n >= minSamples ? 1 : null) : pearson(values[0] ?? [], values[1] ?? [], minSamples));
    }
  }
  return { ids, matrix, samples };
}

/** Cumulative excess return of asset vs benchmark between two dates (simple difference of period returns). */
export function excessReturn(asset: PriceBar[], benchmark: PriceBar[], fromDate: string, toDate?: string): number | null {
  const pr = (bars: PriceBar[]) => {
    const s = normalizeBars(bars);
    const a = s.findIndex((b) => b.date >= fromDate);
    if (a < 0) return null;
    const endIdx = toDate ? findLastIndex(s, (b) => b.date <= toDate) : s.length - 1;
    if (endIdx < a) return null;
    return closeOf(s[endIdx]) / closeOf(s[a]) - 1;
  };
  const ra = pr(asset);
  const rb = pr(benchmark);
  return ra === null || rb === null ? null : ra - rb;
}

function findLastIndex<T>(arr: T[], pred: (x: T) => boolean): number {
  for (let i = arr.length - 1; i >= 0; i--) if (pred(arr[i])) return i;
  return -1;
}

export type Horizon = 1 | 3 | 5 | 20;
export const HORIZONS: Horizon[] = [1, 3, 5, 20];

/**
 * Event window return.
 * Base = last close on or before the event date if session is 'pre'/'intraday' → previous trading day's close;
 * for 'post'/'non-trading'/'unknown' → close on/before the event date.
 * Return at horizon h = close at base index + h / base close - 1. Null if not enough data yet.
 */
export function eventReturn(
  bars: PriceBar[],
  eventDate: string,
  horizon: number,
  session: 'pre' | 'intraday' | 'post' | 'non-trading' | 'unknown' = 'unknown',
): { baseDate: string; value: number | null } | null {
  const s = normalizeBars(bars);
  let baseIdx: number;
  if (session === 'pre' || session === 'intraday') baseIdx = findLastIndex(s, (b) => b.date < eventDate);
  else baseIdx = findLastIndex(s, (b) => b.date <= eventDate);
  if (baseIdx < 0) return null;
  const target = baseIdx + horizon;
  const base = s[baseIdx];
  if (target >= s.length) return { baseDate: base.date, value: null };
  return { baseDate: base.date, value: closeOf(s[target]) / closeOf(base) - 1 };
}

export interface SummaryStats {
  n: number;
  mean: number | null;
  median: number | null;
  stdev: number | null;
  min: number | null;
  max: number | null;
}

export function summarize(values: (number | null | undefined)[]): SummaryStats {
  const v = values.filter((x): x is number => typeof x === 'number' && Number.isFinite(x)).sort((a, b) => a - b);
  const n = v.length;
  if (n === 0) return { n, mean: null, median: null, stdev: null, min: null, max: null };
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const median = n % 2 ? v[(n - 1) / 2] : (v[n / 2 - 1] + v[n / 2]) / 2;
  const stdev = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : null;
  return { n, mean, median, stdev, min: v[0], max: v[n - 1] };
}

/**
 * Volume anomaly: z-score of log(volume) vs trailing window (excluding the day itself).
 * Flags |z| >= threshold. Requires `window` prior observations.
 */
export function volumeAnomalies(bars: PriceBar[], window = 20, threshold = 2.5): { date: string; volume: number; z: number }[] {
  const s = normalizeBars(bars).filter((b) => typeof b.volume === 'number' && b.volume! > 0);
  const out: { date: string; volume: number; z: number }[] = [];
  for (let i = window; i < s.length; i++) {
    const hist = s.slice(i - window, i).map((b) => Math.log(b.volume!));
    const st = summarize(hist);
    if (!st.stdev || st.mean === null) continue;
    const z = (Math.log(s[i].volume!) - st.mean) / st.stdev;
    if (Math.abs(z) >= threshold) out.push({ date: s[i].date, volume: s[i].volume!, z });
  }
  return out;
}

// ---- Metric series (adoption proxies etc.) ----
// Metric points are calendar-consecutive; value null = missing (never filled).

export interface NullablePoint {
  date: string;
  value: number | null;
}

/**
 * Trailing moving average over `window` consecutive points, averaging only the
 * non-missing values. Emitted when at least `minValid` values are present.
 */
export function movingAverage(points: NullablePoint[], window: number, minValid = window): Point[] {
  if (window < 1) throw new Error('window must be >= 1');
  const out: Point[] = [];
  for (let i = window - 1; i < points.length; i++) {
    const vals = points.slice(i - window + 1, i + 1).map((p) => p.value).filter((v): v is number => v !== null);
    if (vals.length >= minValid) out.push({ date: points[i].date, value: vals.reduce((a, b) => a + b, 0) / vals.length });
  }
  return out;
}

export interface PeriodComparison {
  /** Sum of non-missing values over the latest `days` points */
  current: number;
  /** Same for the preceding `days` points, or null if not enough history */
  previous: number | null;
  /** current / previous - 1; null if not comparable (no history or missing days in either period) */
  change: number | null;
  /** Missing (null) days in the current / previous period */
  missing: number;
  previousMissing: number;
  from: string;
  to: string;
}

/** Compare the latest `days` points with the preceding `days` points. */
export function periodComparison(points: NullablePoint[], days: number): PeriodComparison | null {
  if (points.length < days) return null;
  const cur = points.slice(-days);
  const prev = points.length >= days * 2 ? points.slice(-days * 2, -days) : null;
  const sum = (ps: NullablePoint[]) => ps.reduce((a, p) => a + (p.value ?? 0), 0);
  const miss = (ps: NullablePoint[]) => ps.filter((p) => p.value === null).length;
  const current = sum(cur);
  const previous = prev ? sum(prev) : null;
  const missing = miss(cur);
  const previousMissing = prev ? miss(prev) : 0;
  return {
    current,
    previous,
    change: previous && previous > 0 && missing === 0 && previousMissing === 0 ? current / previous - 1 : null,
    missing,
    previousMissing,
    from: cur[0].date,
    to: cur.at(-1)!.date,
  };
}

export interface SnapshotChange {
  current: number;
  currentDate: string;
  /** The latest observed snapshot on or before currentDate − days */
  previous: number;
  previousDate: string;
  /** current − previous */
  diff: number;
  /** current / previous − 1; null when previous is 0 */
  change: number | null;
}

/**
 * For snapshot metrics (values read on a day, not daily counts): compare the
 * latest observed value with the latest observed value at least `days` days
 * earlier. Returns null when there is no snapshot that old. Snapshots are
 * never summed or interpolated.
 */
export function snapshotChange(points: NullablePoint[], days: number): SnapshotChange | null {
  const obs = points.filter((p): p is Point => p.value !== null);
  const cur = obs.at(-1);
  if (!cur) return null;
  const cutoff = new Date(Date.parse(`${cur.date}T00:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);
  const prev = [...obs].reverse().find((p) => p.date <= cutoff);
  if (!prev) return null;
  return {
    current: cur.value,
    currentDate: cur.date,
    previous: prev.value,
    previousDate: prev.date,
    diff: cur.value - prev.value,
    change: prev.value === 0 ? null : cur.value / prev.value - 1,
  };
}

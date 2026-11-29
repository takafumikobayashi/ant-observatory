/**
 * Shared helpers for data/metrics/*.json: merge collected points into a
 * series, keep no-op runs byte-identical, and serialize with small diffs.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { MetricPoint, MetricSeries, MetricsFile } from '../src/lib/types';

export const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Merge by date (incoming wins), ascending. */
export function mergePoints(existing: MetricPoint[], incoming: MetricPoint[]): MetricPoint[] {
  const m = new Map(existing.map((p) => [p.date, p]));
  for (const p of incoming) m.set(p.date, p);
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Insert or merge a series; a collected metric is removed from `planned`.
 * If the merged points are identical to what is stored, the stored
 * provenance (retrievedAt etc.) is kept so that a no-op run leaves the file
 * byte-identical and the daily workflow makes no commit.
 */
export function upsertSeries(file: MetricsFile, series: MetricSeries, postprocess: (points: MetricPoint[]) => MetricPoint[] = (p) => p): MetricsFile {
  const prev = file.series.find((s) => s.id === series.id);
  // Post-processing (e.g. npm gap marking) runs on the full merged history,
  // since it needs context from before the fetch window.
  let merged = { ...series, points: postprocess(mergePoints(prev?.points ?? [], series.points)) };
  if (prev && JSON.stringify(prev.points) === JSON.stringify(merged.points)) merged = { ...merged, provenance: prev.provenance };
  const idx = file.series.findIndex((s) => s.id === series.id);
  const next = idx >= 0 ? file.series.map((s, i) => (i === idx ? merged : s)) : [...file.series, merged];
  return { ...file, planned: file.planned.filter((p) => p.id !== series.id), series: next };
}

/** Pretty JSON with one metric point per line to keep diffs small. */
export function stringifyMetrics(file: MetricsFile): string {
  return (
    JSON.stringify(file, null, 2).replace(
      /\{\n\s+"date": ("[^"]+"),\n\s+"value": ([^,\n]+),\n\s+"valueKind": ("[^"]+")(,\n\s+"note": ("[^"]*"))?\n\s+\}/g,
      (_m, d, v, k, _n, note) => `{ "date": ${d}, "value": ${v}, "valueKind": ${k}${note ? `, "note": ${note}` : ''} }`,
    ) + '\n'
  );
}

export const readMetrics = (path: string): MetricsFile => JSON.parse(readFileSync(path, 'utf8'));
export const writeMetrics = (path: string, file: MetricsFile) => writeFileSync(path, stringifyMetrics(file));

export interface CollectResult { id: string; ok: boolean; message: string }

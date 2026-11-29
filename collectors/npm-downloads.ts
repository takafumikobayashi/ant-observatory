/**
 * npm Registry Downloads API collector (no API key).
 * https://github.com/npm/registry/blob/main/docs/download-counts.md
 *
 * Writes daily download counts as MetricSeries into data/metrics/technology.json.
 * Download counts include CI, mirrors and automated installs — they are a
 * proxy for adoption, not a user count.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { FetchLike } from './types';
import { ProviderResponseError } from './types';
import type { MetricPoint, MetricsFile } from '../src/lib/types';
import { mergePoints, stringifyMetrics, upsertSeries } from './metrics-file';

export { mergePoints, stringifyMetrics, upsertSeries };

export const NPM_API = 'https://api.npmjs.org/downloads/range';
export const NPM_DOCS = 'https://github.com/npm/registry/blob/main/docs/download-counts.md';
/** The API limits range queries to 18 months; stay well below. */
const MAX_DAYS = 365;
/** Re-fetch this many recent days so late-finalized counts are corrected. */
const OVERLAP_DAYS = 3;

export interface NpmPackageMetric {
  id: string;
  pkg: string;
  label: string;
  interpretation: string;
  /** First date to request on an initial collection */
  since: string;
}

export const NPM_METRICS: NpmPackageMetric[] = [
  {
    id: 'npm-claude-code-downloads',
    pkg: '@anthropic-ai/claude-code',
    label: 'Claude Code npmダウンロード数（@anthropic-ai/claude-code）',
    interpretation: 'npm経由で配布された Claude Code CLI の量。CI・自動更新・ミラー経由を含み、ユーザー数ではない（更新のたびに数えられるため、リリース頻度でも増減する）。公式の推奨はネイティブインストーラで、Homebrew・WinGet・Linuxパッケージ等の経路も含まない。npmからほかの経路への移行が進むと、普及が進んでも伸びが鈍く見えることがある。',
    since: '2025-01-01',
  },
  {
    id: 'npm-claude-agent-sdk-downloads',
    pkg: '@anthropic-ai/claude-agent-sdk',
    label: 'Claude Agent SDK npmダウンロード数（@anthropic-ai/claude-agent-sdk）',
    interpretation: 'Claude Code の仕組みを使ったエージェント開発の代理指標。依存パッケージ経由の間接インストールやCIを含み、開発者数・利用者数ではない。Python版は含まない（PyPIの指標を参照）。',
    since: '2025-01-01',
  },
  {
    id: 'npm-anthropic-sdk-downloads',
    pkg: '@anthropic-ai/sdk',
    label: 'Anthropic TypeScript SDK npmダウンロード数（@anthropic-ai/sdk）',
    interpretation: '開発者によるClaude API組み込みの代理指標。依存パッケージ経由の間接インストールやCIを含む。Python等ほかの言語のSDKは含まない。',
    since: '2025-01-01',
  },
];

const DAY = 86_400_000;
const toDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const parse = (d: string) => Date.parse(`${d}T00:00:00Z`);
export const addDays = (d: string, n: number) => toDate(parse(d) + n * DAY);

/** Split [from, to] (inclusive) into consecutive chunks of at most maxDays. */
export function dateChunks(from: string, to: string, maxDays = MAX_DAYS): [string, string][] {
  const out: [string, string][] = [];
  for (let s = from; s <= to; s = addDays(s, maxDays)) {
    const e = addDays(s, maxDays - 1);
    out.push([s, e < to ? e : to]);
  }
  return out;
}

export function parseNpmRange(json: unknown): MetricPoint[] {
  const j = json as { error?: string; downloads?: { day: string; downloads: number }[] };
  if (j?.error) throw new ProviderResponseError(`npm API: ${j.error}`);
  if (!Array.isArray(j?.downloads)) throw new ProviderResponseError('npm API: unexpected response shape');
  return j.downloads.map((d) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.day) || typeof d.downloads !== 'number') throw new ProviderResponseError('npm API: malformed row');
    return { date: d.day, value: d.downloads, valueKind: 'measured' as const };
  });
}

/**
 * Leading zeros are days before the package existed; trailing zeros are days
 * the API has not finalized yet. Neither is a real observation, so drop them.
 */
export function trimZeros(points: MetricPoint[]): MetricPoint[] {
  let a = 0;
  let b = points.length;
  while (a < b && points[a].value === 0) a++;
  while (b > a && points[b - 1].value === 0) b--;
  return points.slice(a, b);
}

export async function fetchNpmDownloads(pkg: string, from: string, to: string, fetchImpl: FetchLike = fetch as unknown as FetchLike): Promise<MetricPoint[]> {
  const all: MetricPoint[] = [];
  for (const [s, e] of dateChunks(from, to)) {
    const res = await fetchImpl(`${NPM_API}/${s}:${e}/${pkg}`, { headers: { accept: 'application/json' } });
    if (!res.ok) throw new ProviderResponseError(`npm API HTTP ${res.status} for ${pkg} ${s}:${e}`);
    all.push(...parseNpmRange(await res.json()));
  }
  return trimZeros(mergePoints([], all));
}

/**
 * A 0 inside the series where the trailing average is large is almost
 * certainly an aggregation gap on npm's side, not a real observation. Store it
 * as null (missing) instead of 0 — never interpolate.
 */
export const GAP_NOTE = 'npm APIが0を返した日。前後の水準から集計欠損とみなし欠測（null）として扱う';
export function markGaps(points: MetricPoint[], window = 7, minAvg = 1000): MetricPoint[] {
  return points.map((p, i) => {
    if (p.value !== 0 || i < window) return p;
    const prev = points.slice(i - window, i).map((x) => x.value).filter((v): v is number => v !== null && v > 0);
    const avg = prev.length ? prev.reduce((a, b) => a + b, 0) / prev.length : 0;
    return avg >= minAvg ? { ...p, value: null, note: GAP_NOTE } : p;
  });
}

/** Collect all NPM_METRICS into the given metrics file. Returns per-metric results. */
export async function collectNpm(
  path: string,
  opts: { today?: string; fetchImpl?: FetchLike; now?: () => string } = {},
): Promise<{ id: string; ok: boolean; message: string }[]> {
  const today = opts.today ?? toDate(Date.now());
  const to = addDays(today, -1); // the current UTC day is never complete
  const now = opts.now ?? (() => new Date().toISOString());
  let file: MetricsFile = JSON.parse(readFileSync(path, 'utf8'));
  const results: { id: string; ok: boolean; message: string }[] = [];

  for (const m of NPM_METRICS) {
    const last = file.series.find((s) => s.id === m.id)?.points.at(-1)?.date;
    const from = last ? addDays(last, -OVERLAP_DAYS) : m.since;
    try {
      const points = await fetchNpmDownloads(m.pkg, from, to, opts.fetchImpl);
      if (!points.length) {
        results.push({ id: m.id, ok: true, message: `no new data (${from}..${to})` });
        continue;
      }
      file = upsertSeries(file, {
        id: m.id,
        label: m.label,
        measure: 'daily-count',
        interpretation: m.interpretation,
        provenance: {
          source: 'npm-downloads-api',
          sourceName: 'npm Registry Downloads API',
          sourceUrl: `${NPM_API}/last-month/${m.pkg}`,
          observedAt: points.at(-1)!.date,
          retrievedAt: now(),
          unit: 'downloads/day',
          frequency: 'daily',
          valueKind: 'measured',
          note: 'UTC日単位。CI・ミラー・自動更新を含む。',
        },
        points,
      }, markGaps);
      results.push({ id: m.id, ok: true, message: `${points.length} days fetched (${points[0].date}..${points.at(-1)!.date})` });
    } catch (e) {
      results.push({ id: m.id, ok: false, message: (e as Error).message });
    }
  }
  writeFileSync(path, stringifyMetrics(file));
  return results;
}

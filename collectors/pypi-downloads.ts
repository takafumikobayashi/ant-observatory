/**
 * PyPI download counts via the pypistats.org API (no API key).
 * https://pypistats.org/api/
 *
 * `overall?mirrors=false` returns daily downloads excluding known mirrors,
 * for the last 180 days only (pypistats retention). Older days are kept in
 * our file once collected. pypistats updates once a day, so one request per
 * package per day is enough (its etiquette asks not to bulk-download).
 */
import type { FetchLike } from './types';
import { ProviderResponseError } from './types';
import type { MetricPoint, MetricsFile } from '../src/lib/types';
import { readMetrics, toDate, upsertSeries, writeMetrics, type CollectResult } from './metrics-file';

export const PYPISTATS_API = 'https://pypistats.org/api/packages';

export interface PypiPackageMetric {
  id: string;
  pkg: string;
  label: string;
  interpretation: string;
}

export const PYPI_METRICS: PypiPackageMetric[] = [
  {
    id: 'pypi-anthropic-downloads',
    pkg: 'anthropic',
    label: 'Anthropic Python SDK PyPIダウンロード数（anthropic）',
    interpretation: '開発者によるClaude API組み込み（Python）の代理指標。既知のミラーを除くが、CI・依存パッケージ経由の間接インストールを含み、開発者数・利用者数ではない。',
  },
  {
    id: 'pypi-claude-agent-sdk-downloads',
    pkg: 'claude-agent-sdk',
    label: 'Claude Agent SDK PyPIダウンロード数（claude-agent-sdk）',
    interpretation: 'Python でのエージェント開発の代理指標。既知のミラーを除くが、CI・依存パッケージ経由を含み、開発者数・利用者数ではない。',
  },
];

export function parsePypiOverall(json: unknown, lastCompleteDay: string): MetricPoint[] {
  const j = json as { data?: { category: string; date: string; downloads: number }[] };
  if (!Array.isArray(j?.data)) throw new ProviderResponseError('pypistats: unexpected response shape');
  const rows = j.data.filter((r) => r.category === 'without_mirrors');
  for (const r of rows)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date) || typeof r.downloads !== 'number') throw new ProviderResponseError('pypistats: malformed row');
  return rows
    .filter((r) => r.date <= lastCompleteDay)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ date: r.date, value: r.downloads, valueKind: 'measured' as const }));
}

export async function collectPypi(
  path: string,
  opts: { today?: string; fetchImpl?: FetchLike; now?: () => string; delayMs?: number } = {},
): Promise<CollectResult[]> {
  const fetchImpl = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const today = opts.today ?? toDate(Date.now());
  const now = opts.now ?? (() => new Date().toISOString());
  const lastCompleteDay = toDate(Date.parse(`${today}T00:00:00Z`) - 86_400_000);
  let file: MetricsFile = readMetrics(path);
  const results: CollectResult[] = [];

  for (const [i, m] of PYPI_METRICS.entries()) {
    // pypistats rate-limits per IP; space the requests out.
    if (i > 0 && opts.delayMs !== 0) await new Promise((r) => setTimeout(r, opts.delayMs ?? 3000));
    try {
      const res = await fetchImpl(`${PYPISTATS_API}/${m.pkg}/overall?mirrors=false`, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new ProviderResponseError(`pypistats HTTP ${res.status} for ${m.pkg}`);
      const points = parsePypiOverall(await res.json(), lastCompleteDay);
      if (!points.length) {
        results.push({ id: m.id, ok: true, message: 'no data' });
        continue;
      }
      file = upsertSeries(file, {
        id: m.id,
        label: m.label,
        measure: 'daily-count',
        interpretation: m.interpretation,
        provenance: {
          source: 'pypistats-api',
          sourceName: 'PyPI Stats (pypistats.org)',
          sourceUrl: `https://pypistats.org/packages/${m.pkg}`,
          observedAt: points.at(-1)!.date,
          retrievedAt: now(),
          unit: 'downloads/day',
          frequency: 'daily',
          valueKind: 'measured',
          note: 'UTC日単位。既知のミラーを除く（mirrors=false）。取得元は直近180日分のみ提供。',
        },
        points,
      });
      results.push({ id: m.id, ok: true, message: `${points.length} days fetched (${points[0].date}..${points.at(-1)!.date})` });
    } catch (e) {
      results.push({ id: m.id, ok: false, message: (e as Error).message });
    }
  }
  writeMetrics(path, file);
  return results;
}

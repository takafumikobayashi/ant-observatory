/**
 * Snapshot metrics: values that are read on a day rather than counted per day
 * (measure: "snapshot"). One point per UTC retrieval date; re-running on the
 * same day replaces that day's value. History builds up only from the day we
 * start collecting — past values are not available from these APIs.
 *
 * - Homebrew cask analytics (formulae.brew.sh, no key): rolling 30-day install
 *   events. Includes upgrades and reinstalls; users who turned analytics off
 *   are not counted.
 * - GitHub REST API (no key needed; GITHUB_TOKEN raises the rate limit):
 *   stargazer counts of official repositories.
 */
import type { FetchLike } from './types';
import { ProviderResponseError } from './types';
import type { MetricSeries, MetricsFile, Provenance } from '../src/lib/types';
import { readMetrics, toDate, upsertSeries, writeMetrics, type CollectResult } from './metrics-file';

export const HOMEBREW_API = 'https://formulae.brew.sh/api/cask';
export const GITHUB_API = 'https://api.github.com/repos';

interface SnapshotMetric {
  id: string;
  label: string;
  interpretation: string;
  url: string;
  provenance: Omit<Provenance, 'retrievedAt' | 'observedAt'>;
  read: (json: unknown) => number;
}

export function readHomebrewInstalls30d(cask: string) {
  return (json: unknown): number => {
    const v = (json as { analytics?: { install?: { '30d'?: Record<string, unknown> } } })?.analytics?.install?.['30d']?.[cask];
    if (typeof v !== 'number') throw new ProviderResponseError(`Homebrew API: no 30d install count for ${cask}`);
    return v;
  };
}

export function readGithubStars(json: unknown): number {
  const v = (json as { stargazers_count?: unknown })?.stargazers_count;
  if (typeof v !== 'number') throw new ProviderResponseError('GitHub API: no stargazers_count');
  return v;
}

const homebrew = (cask: string, id: string, label: string, interpretation: string): SnapshotMetric => ({
  id,
  label,
  interpretation,
  url: `${HOMEBREW_API}/${cask}.json`,
  provenance: {
    source: 'homebrew-analytics',
    sourceName: 'Homebrew Analytics (formulae.brew.sh)',
    sourceUrl: `https://formulae.brew.sh/cask/${cask}`,
    unit: 'installs/30d',
    frequency: 'daily',
    valueKind: 'measured',
    note: '取得日時点の直近30日のインストール件数（Homebrew 公開集計）。アップグレード・再インストールを含み、ユニークユーザー数ではない。',
  },
  read: readHomebrewInstalls30d(cask),
});

const github = (repo: string, id: string, label: string, interpretation: string): SnapshotMetric => ({
  id,
  label,
  interpretation,
  url: `${GITHUB_API}/${repo}`,
  provenance: {
    source: 'github-api',
    sourceName: 'GitHub REST API',
    sourceUrl: `https://github.com/${repo}`,
    unit: 'stars',
    frequency: 'daily',
    valueKind: 'measured',
    note: '取得日時点の Star 数（累計）。',
  },
  read: readGithubStars,
});

export const SNAPSHOT_METRICS: SnapshotMetric[] = [
  homebrew(
    'claude-code',
    'homebrew-claude-code-installs-30d',
    'Claude Code Homebrewインストール数（直近30日、cask claude-code）',
    'Homebrew 経由で Claude Code を入れた・更新した件数。アップグレード・再インストールを含み、Homebrew の分析送信をオフにした人は数えられない。ネイティブインストーラ・npm 等ほかの経路は含まない。',
  ),
  homebrew(
    'claude',
    'homebrew-claude-desktop-installs-30d',
    'Claude デスクトップアプリ Homebrewインストール数（直近30日、cask claude）',
    'Homebrew 経由で Claude デスクトップアプリ（macOS）を入れた・更新した件数。公式サイトからの直接ダウンロードは含まず、アプリの利用者数ではない。',
  ),
  github(
    'anthropics/claude-code',
    'github-claude-code-stars',
    'GitHub Star 数：anthropics/claude-code',
    '開発者の関心の代理指標。Star は一度付けると外されにくい累計値で、利用者数・利用頻度ではない。',
  ),
  github(
    'anthropics/skills',
    'github-skills-stars',
    'GitHub Star 数：anthropics/skills（Agent Skills 公式リポジトリ）',
    'Agent Skills への開発者の関心の代理指標。Skill の実際の利用回数・利用者数は公開されておらず、この値はそれを表さない。',
  ),
  github(
    'anthropics/claude-code-action',
    'github-claude-code-action-stars',
    'GitHub Star 数：anthropics/claude-code-action',
    'CI（GitHub Actions）での Claude Code 活用への関心の代理指標。実際にワークフローで使われている数ではない。',
  ),
];

export async function collectSnapshots(
  path: string,
  opts: { today?: string; fetchImpl?: FetchLike; now?: () => string; githubToken?: string } = {},
): Promise<CollectResult[]> {
  const fetchImpl = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const today = opts.today ?? toDate(Date.now());
  const now = opts.now ?? (() => new Date().toISOString());
  let file: MetricsFile = readMetrics(path);
  const results: CollectResult[] = [];

  for (const m of SNAPSHOT_METRICS) {
    const headers: Record<string, string> = { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; data-collector/1.0)' };
    if (m.provenance.source === 'github-api') {
      headers.accept = 'application/vnd.github+json';
      if (opts.githubToken) headers.authorization = `Bearer ${opts.githubToken}`;
    }
    try {
      const res = await fetchImpl(m.url, { headers });
      if (!res.ok) throw new ProviderResponseError(`HTTP ${res.status} for ${m.url}`);
      const value = m.read(await res.json());
      const series: MetricSeries = {
        id: m.id,
        label: m.label,
        measure: 'snapshot',
        interpretation: m.interpretation,
        provenance: { ...m.provenance, observedAt: today, retrievedAt: now() },
        points: [{ date: today, value, valueKind: 'measured' }],
      };
      file = upsertSeries(file, series);
      results.push({ id: m.id, ok: true, message: `${today}: ${value}` });
    } catch (e) {
      results.push({ id: m.id, ok: false, message: (e as Error).message });
    }
  }
  writeMetrics(path, file);
  return results;
}

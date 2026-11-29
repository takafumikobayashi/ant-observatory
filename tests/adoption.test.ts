import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectPypi, parsePypiOverall, PYPI_METRICS } from '../collectors/pypi-downloads';
import { collectSnapshots, readGithubStars, readHomebrewInstalls30d, SNAPSHOT_METRICS } from '../collectors/snapshots';
import { ProviderResponseError, type FetchLike } from '../collectors/types';
import { snapshotChange } from '../src/lib/analysis';
import type { MetricsFile } from '../src/lib/types';

const emptyFile = () => {
  const path = join(mkdtempSync(join(tmpdir(), 'adoption-')), 'technology.json');
  writeFileSync(path, JSON.stringify({ schemaVersion: 1, domain: 'technology', planned: [], series: [] }));
  return path;
};
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body, text: async () => '' });
const read = (path: string): MetricsFile => JSON.parse(readFileSync(path, 'utf8'));

describe('pypistats collector', () => {
  const body = {
    data: [
      { category: 'with_mirrors', date: '2001-01-01', downloads: 99 },
      { category: 'without_mirrors', date: '2001-01-02', downloads: 20 },
      { category: 'without_mirrors', date: '2001-01-01', downloads: 10 },
      { category: 'without_mirrors', date: '2001-01-03', downloads: 5 },
    ],
  };

  it('keeps only without_mirrors rows up to the last complete day, sorted', () => {
    expect(parsePypiOverall(body, '2001-01-02')).toEqual([
      { date: '2001-01-01', value: 10, valueKind: 'measured' },
      { date: '2001-01-02', value: 20, valueKind: 'measured' },
    ]);
    expect(() => parsePypiOverall({}, '2001-01-02')).toThrow(ProviderResponseError);
    expect(() => parsePypiOverall({ data: [{ category: 'without_mirrors', date: 'x', downloads: 1 }] }, '2001-01-02')).toThrow(ProviderResponseError);
  });

  it('collects every package and keeps older days beyond the 180-day window', async () => {
    const path = emptyFile();
    const fetchImpl: FetchLike = async () => ok(body);
    await collectPypi(path, { today: '2001-01-03', fetchImpl, delayMs: 0, now: () => 't1' });
    // The next response no longer includes 2001-01-01 (retention), but we keep it.
    const later = { data: [{ category: 'without_mirrors', date: '2001-01-03', downloads: 7 }] };
    const r = await collectPypi(path, { today: '2001-01-04', fetchImpl: async () => ok(later), delayMs: 0, now: () => 't2' });
    expect(r.every((x) => x.ok)).toBe(true);
    const f = read(path);
    expect(f.series.map((s) => s.id)).toEqual(PYPI_METRICS.map((m) => m.id));
    expect(f.series[0].measure).toBe('daily-count');
    expect(f.series[0].points.map((p) => [p.date, p.value])).toEqual([['2001-01-01', 10], ['2001-01-02', 20], ['2001-01-03', 7]]);
  });

  it('reports HTTP failures (e.g. 429) without throwing', async () => {
    const r = await collectPypi(emptyFile(), { today: '2001-01-03', delayMs: 0, fetchImpl: async () => ({ ok: false, status: 429, json: async () => ({}), text: async () => '' }) });
    expect(r.every((x) => !x.ok && x.message.includes('429'))).toBe(true);
  });
});

describe('snapshot collectors (Homebrew, GitHub)', () => {
  it('reads the values', () => {
    expect(readHomebrewInstalls30d('c')({ analytics: { install: { '30d': { c: 12 } } } })).toBe(12);
    expect(() => readHomebrewInstalls30d('c')({ analytics: { install: { '30d': {} } } })).toThrow(ProviderResponseError);
    expect(readGithubStars({ stargazers_count: 3 })).toBe(3);
    expect(() => readGithubStars({ message: 'Not Found' })).toThrow(ProviderResponseError);
  });

  const fake = (n: number): FetchLike => async (url) =>
    ok(url.includes('formulae.brew.sh') ? { analytics: { install: { '30d': { [url.split('/').pop()!.replace('.json', '')]: n } } } } : { stargazers_count: n });

  it('stores one point per retrieval day; same-day reruns replace it', async () => {
    const path = emptyFile();
    await collectSnapshots(path, { today: '2001-01-01', fetchImpl: fake(1), now: () => 't1' });
    await collectSnapshots(path, { today: '2001-01-01', fetchImpl: fake(2), now: () => 't2' });
    await collectSnapshots(path, { today: '2001-01-02', fetchImpl: fake(3), now: () => 't3' });
    const f = read(path);
    expect(f.series.map((s) => s.id)).toEqual(SNAPSHOT_METRICS.map((m) => m.id));
    for (const s of f.series) {
      expect(s.measure).toBe('snapshot');
      expect(s.points.map((p) => [p.date, p.value])).toEqual([['2001-01-01', 2], ['2001-01-02', 3]]);
      expect(s.provenance.observedAt).toBe('2001-01-02');
    }
  });

  it('sends the GitHub token only to GitHub', async () => {
    const seen: [string, Record<string, string> | undefined][] = [];
    await collectSnapshots(emptyFile(), {
      today: '2001-01-01',
      githubToken: 'tok',
      fetchImpl: async (url, init) => (seen.push([url, init?.headers]), fake(1)(url, init)),
    });
    for (const [url, h] of seen) expect(h?.authorization).toBe(url.startsWith('https://api.github.com/') ? 'Bearer tok' : undefined);
  });

  it('a failure in one metric does not stop the others', async () => {
    const r = await collectSnapshots(emptyFile(), {
      today: '2001-01-01',
      fetchImpl: async (url, init) => (url.includes('github') ? { ok: false, status: 403, json: async () => ({}), text: async () => '' } : fake(1)(url, init)),
    });
    expect(r.filter((x) => x.ok).map((x) => x.id)).toEqual(SNAPSHOT_METRICS.filter((m) => m.provenance.source === 'homebrew-analytics').map((m) => m.id));
  });
});

describe('snapshotChange', () => {
  const pts = [
    { date: '2001-01-01', value: 100 },
    { date: '2001-01-03', value: 110 },
    { date: '2001-01-08', value: null },
    { date: '2001-01-09', value: 121 },
  ];

  it('compares with the latest snapshot at least N days earlier', () => {
    const c = snapshotChange(pts, 7)!;
    expect(c).toMatchObject({ current: 121, currentDate: '2001-01-09', previous: 100, previousDate: '2001-01-01', diff: 21 });
    expect(c.change).toBeCloseTo(0.21);
    expect(snapshotChange(pts, 6)!.previousDate).toBe('2001-01-03');
  });

  it('returns null without old enough history; never interpolates', () => {
    expect(snapshotChange(pts, 9)).toBeNull();
    expect(snapshotChange([], 7)).toBeNull();
    expect(snapshotChange([{ date: '2001-01-01', value: 0 }, { date: '2001-01-09', value: 5 }], 7)!.change).toBeNull();
  });
});

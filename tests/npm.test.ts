import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  addDays,
  collectNpm,
  dateChunks,
  mergePoints,
  NPM_METRICS,
  parseNpmRange,
  stringifyMetrics,
  trimZeros,
  upsertSeries,
} from '../collectors/npm-downloads';
import { ProviderResponseError } from '../collectors/types';
import { parseTasks, runTask } from '../collectors/run';
import { movingAverage, periodComparison } from '../src/lib/analysis';
import type { MetricsFile } from '../src/lib/types';

const pt = (date: string, value: number) => ({ date, value, valueKind: 'measured' as const });

describe('npm downloads collector', () => {
  it('chunks date ranges inclusively', () => {
    expect(dateChunks('2001-01-01', '2001-01-10', 4)).toEqual([
      ['2001-01-01', '2001-01-04'],
      ['2001-01-05', '2001-01-08'],
      ['2001-01-09', '2001-01-10'],
    ]);
    expect(dateChunks('2001-01-05', '2001-01-01')).toEqual([]);
    expect(addDays('2001-02-28', 1)).toBe('2001-03-01');
  });

  it('parses API rows and rejects errors', () => {
    expect(parseNpmRange({ downloads: [{ day: '2001-01-02', downloads: 5 }] })).toEqual([pt('2001-01-02', 5)]);
    expect(() => parseNpmRange({ error: 'package not found' })).toThrow(ProviderResponseError);
    expect(() => parseNpmRange({})).toThrow(ProviderResponseError);
    expect(() => parseNpmRange({ downloads: [{ day: 'x', downloads: 1 }] })).toThrow(ProviderResponseError);
  });

  it('trims leading (pre-publish) and trailing (unfinalized) zeros only', () => {
    const r = trimZeros([pt('a', 0), pt('b', 3), pt('c', 0), pt('d', 4), pt('e', 0)]);
    expect(r.map((p) => p.date)).toEqual(['b', 'c', 'd']);
  });

  it('merges by date with incoming winning', () => {
    expect(mergePoints([pt('2001-01-02', 1), pt('2001-01-01', 1)], [pt('2001-01-02', 9)])).toEqual([pt('2001-01-01', 1), pt('2001-01-02', 9)]);
  });

  it('upsert removes the metric from planned and keeps one-line points', () => {
    const file: MetricsFile = { schemaVersion: 1, domain: 'technology', planned: [{ id: 'm', label: 'M', source: 's', status: 'planned' }], series: [] };
    const prov = { source: 'x', sourceName: 'X', retrievedAt: '2001-01-03T00:00:00Z', frequency: 'daily' as const, valueKind: 'measured' as const };
    const out = upsertSeries(file, { id: 'm', label: 'M', interpretation: 'i', provenance: prov, points: [pt('2001-01-01', 1)] });
    expect(out.planned).toEqual([]);
    expect(stringifyMetrics(out)).toContain('{ "date": "2001-01-01", "value": 1, "valueKind": "measured" }');
  });

  it('collects incrementally with overlap, using injected fetch', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'npm-'));
    const path = join(dir, 'technology.json');
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, domain: 'technology', planned: [], series: [] }));
    const urls: string[] = [];
    const fetchImpl = async (url: string) => {
      urls.push(url);
      const [s, e] = url.split('/range/')[1].split('/')[0].split(':');
      const downloads: { day: string; downloads: number }[] = [];
      for (let d = s; d <= e; d = addDays(d, 1)) downloads.push({ day: d, downloads: 10 });
      return { ok: true, status: 200, json: async () => ({ downloads }), text: async () => '' };
    };
    const opts = { today: '2001-01-11', fetchImpl, now: () => '2001-01-11T00:00:00Z' };
    // Point every metric's initial range at a tiny window for the test.
    const saved = NPM_METRICS.map((m) => m.since);
    NPM_METRICS.forEach((m) => (m.since = '2001-01-01'));
    try {
      const r1 = await collectNpm(path, opts);
      expect(r1.every((r) => r.ok)).toBe(true);
      const f1: MetricsFile = JSON.parse(readFileSync(path, 'utf8'));
      expect(f1.series).toHaveLength(NPM_METRICS.length);
      expect(f1.series[0].points.at(-1)!.date).toBe('2001-01-10'); // yesterday, not today
      urls.length = 0;
      await collectNpm(path, { ...opts, today: '2001-01-13' });
      expect(urls[0]).toContain('/2001-01-07:2001-01-12/'); // 3-day overlap
      const f2: MetricsFile = JSON.parse(readFileSync(path, 'utf8'));
      expect(f2.series[0].points).toHaveLength(12);
    } finally {
      NPM_METRICS.forEach((m, i) => (m.since = saved[i]));
    }
  });

  it('leaves the file byte-identical when nothing changed (no daily commit)', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'npm-'));
    const path = join(dir, 'technology.json');
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, domain: 'technology', planned: [], series: [] }));
    const fetchImpl = async (url: string) => {
      const [s, e] = url.split('/range/')[1].split('/')[0].split(':');
      const downloads: { day: string; downloads: number }[] = [];
      for (let d = s; d <= e; d = addDays(d, 1)) downloads.push({ day: d, downloads: 10 });
      return { ok: true, status: 200, json: async () => ({ downloads }), text: async () => '' };
    };
    const saved = NPM_METRICS.map((m) => m.since);
    NPM_METRICS.forEach((m) => (m.since = '2001-01-01'));
    try {
      await collectNpm(path, { today: '2001-01-11', fetchImpl, now: () => '2001-01-11T00:00:00Z' });
      const before = readFileSync(path, 'utf8');
      await collectNpm(path, { today: '2001-01-11', fetchImpl, now: () => '2001-01-11T09:99:99Z' });
      expect(readFileSync(path, 'utf8')).toBe(before);
      // New data does update provenance.
      await collectNpm(path, { today: '2001-01-12', fetchImpl, now: () => '2001-01-12T00:00:00Z' });
      const f: MetricsFile = JSON.parse(readFileSync(path, 'utf8'));
      expect(f.series[0].provenance.retrievedAt).toBe('2001-01-12T00:00:00Z');
    } finally {
      NPM_METRICS.forEach((m, i) => (m.since = saved[i]));
    }
  });

  it('reports HTTP failures without throwing', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'npm-'));
    const path = join(dir, 'technology.json');
    writeFileSync(path, JSON.stringify({ schemaVersion: 1, domain: 'technology', planned: [], series: [] }));
    const saved = NPM_METRICS.map((m) => m.since);
    NPM_METRICS.forEach((m) => (m.since = '2001-01-01'));
    try {
      const r = await collectNpm(path, { today: '2001-01-11', fetchImpl: async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' }) });
      expect(r.every((x) => !x.ok && x.message.includes('503'))).toBe(true);
    } finally {
      NPM_METRICS.forEach((m, i) => (m.since = saved[i]));
    }
  });
});

describe('collect task parsing', () => {
  it('defaults to all tasks and rejects unknown ones', () => {
    expect(parseTasks([])).toEqual(['prices', 'npm', 'pypi', 'snapshots', 'news', 'news-ja']);
    expect(parseTasks(['--task=npm'])).toEqual(['npm']);
    expect(() => parseTasks(['--task=foo'])).toThrow();
  });

  it('runTask turns an unexpected error into a failure instead of throwing', async () => {
    // Silence the warnings: in GitHub Actions they become ::warning:: annotations.
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    onTestFinished(() => log.mockRestore());
    expect(await runTask('x', async () => { throw new Error('boom'); })).toBe(1);
    expect(await runTask('x', async () => [{ id: 'a', ok: true, message: '' }, { id: 'b', ok: false, message: 'e' }])).toBe(1);
    expect(await runTask('x', async () => [{ id: 'a', ok: true, message: '' }])).toBe(0);
  });
});

describe('metric analysis', () => {
  const ps = [1, 2, 3, 4, 5, 6].map((v, i) => ({ date: `2001-01-0${i + 1}`, value: v }));
  it('moving average', () => {
    expect(movingAverage(ps, 3).map((p) => p.value)).toEqual([2, 3, 4, 5]);
    expect(movingAverage(ps, 3)[0].date).toBe('2001-01-03');
  });
  it('period comparison', () => {
    const c = periodComparison(ps, 3)!;
    expect(c.current).toBe(15);
    expect(c.previous).toBe(6);
    expect(c.change).toBeCloseTo(1.5);
    expect(c.from).toBe('2001-01-04');
    expect(periodComparison(ps, 4)!.previous).toBeNull();
    expect(periodComparison(ps, 7)).toBeNull();
  });
});

describe('gap handling', () => {
  it('marks interior zeros after a large average as missing, keeps small-volume zeros', async () => {
    const { markGaps } = await import('../collectors/npm-downloads');
    const big = [...Array(7)].map((_, i) => pt(`2001-01-0${i + 1}`, 5000));
    const r = markGaps([...big, pt('2001-01-08', 0), pt('2001-01-09', 5000)]);
    expect(r[7].value).toBeNull();
    expect(r[7].note).toBeTruthy();
    const small = [...Array(7)].map((_, i) => pt(`2001-01-0${i + 1}`, 3));
    expect(markGaps([...small, pt('2001-01-08', 0)])[7].value).toBe(0);
  });
  it('moving average skips missing values; comparison flags missing days', () => {
    const ps = [1, 2, null, 4, 5, 6].map((v, i) => ({ date: `2001-01-0${i + 1}`, value: v }));
    expect(movingAverage(ps, 3).map((p) => p.value)).toEqual([5]); // only the fully valid window
    expect(movingAverage(ps, 3, 2).map((p) => p.value)).toEqual([1.5, 3, 4.5, 5]);
    const c = periodComparison(ps, 3)!;
    expect(c.missing).toBe(0);
    expect(c.previousMissing).toBe(1);
    expect(c.change).toBeNull();
  });
});

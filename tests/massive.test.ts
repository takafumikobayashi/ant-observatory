import { describe, expect, it } from 'vitest';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createMassiveProvider, etDate, parseMassiveAggs } from '../collectors/providers/massive';
import { writePriceSeries } from '../collectors/storage';
import { selectProvider } from '../collectors/run';
import { ProviderNotConfiguredError, ProviderResponseError } from '../collectors/types';

// Daily bars are stamped at 00:00 ET (05:00Z in winter, 04:00Z in summer).
const t = (d: string, edt = false) => Date.parse(`${d}T0${edt ? 4 : 5}:00:00Z`);
const bar = (d: string, c: number, edt = false) => ({ t: t(d, edt), o: c, h: c + 1, l: c - 1, c, v: 1000, vw: c, n: 10 });

type Res = { ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> };
const ok = (body: unknown): Res => ({ ok: true, status: 200, json: async () => body, text: async () => '' });

function harness(responses: Res[], nowIso = '2001-06-15T22:00:00Z') {
  const calls: { url: string; headers?: Record<string, string> }[] = [];
  const sleeps: number[] = [];
  let clock = Date.parse(nowIso);
  const p = createMassiveProvider(
    'SECRET',
    async (url, init) => {
      calls.push({ url, headers: init?.headers });
      return responses.shift()!;
    },
    { sleep: async (ms) => void sleeps.push(ms), now: () => new Date(clock), minIntervalMs: 13_000 },
  );
  return { p, calls, sleeps, tick: (ms: number) => (clock += ms) };
}

describe('Massive parser', () => {
  it('converts midnight-ET timestamps to ET trading dates (EST and EDT)', () => {
    expect(etDate(t('2001-01-02'))).toBe('2001-01-02');
    expect(etDate(t('2001-07-02', true))).toBe('2001-07-02');
    const { bars } = parseMassiveAggs({ status: 'OK', results: [bar('2001-01-02', 10)] });
    expect(bars[0]).toEqual({ date: '2001-01-02', open: 10, high: 11, low: 9, close: 10, volume: 1000 });
  });
  it('rejects error statuses and malformed values', () => {
    expect(() => parseMassiveAggs({ status: 'NOT_AUTHORIZED', message: 'plan' })).toThrow(ProviderResponseError);
    expect(() => parseMassiveAggs({ status: 'ERROR', error: 'bad' })).toThrow(/bad/);
    expect(() => parseMassiveAggs({ status: 'OK', results: [{ ...bar('2001-01-02', 1), c: 'x' }] })).toThrow(ProviderResponseError);
    expect(parseMassiveAggs({ status: 'DELAYED', resultsCount: 0 }).bars).toEqual([]);
  });
});

describe('Massive provider', () => {
  it('sends the key as a Bearer header, never in the URL, and clamps history to 2 years', async () => {
    const h = harness([ok({ status: 'OK', results: [bar('2001-06-14', 5, true)] })]);
    await h.p.fetchDaily({ symbol: 'QQQ', from: '1990-01-01' });
    expect(h.calls[0].url).not.toContain('SECRET');
    expect(h.calls[0].headers?.Authorization).toBe('Bearer SECRET');
    expect(h.calls[0].url).toContain('/v2/aggs/ticker/QQQ/range/1/day/1999-06-16/2001-06-15?adjusted=true&sort=asc');
  });
  it('follows next_url pagination and marks data measured', async () => {
    const h = harness([
      ok({ status: 'OK', results: [bar('2001-06-13', 5, true)], next_url: 'https://api.massive.com/next?cursor=abc' }),
      ok({ status: 'OK', results: [bar('2001-06-14', 6, true)] }),
    ]);
    const r = await h.p.fetchDaily({ symbol: 'X', from: '2001-06-01' });
    expect(h.calls[1].url).toBe('https://api.massive.com/next?cursor=abc');
    expect(r.bars.map((b) => b.close)).toEqual([5, 6]);
    expect(r.provenance).toMatchObject({ source: 'massive', valueKind: 'measured', observedAt: '2001-06-14' });
  });
  it("drops today's bar before 17:00 ET, keeps it after", async () => {
    // 2001-06-15 14:00Z = 10:00 EDT
    const early = harness([ok({ status: 'OK', results: [bar('2001-06-14', 5, true), bar('2001-06-15', 6, true)] })], '2001-06-15T14:00:00Z');
    expect((await early.p.fetchDaily({ symbol: 'X', from: '2001-06-01' })).bars.map((b) => b.date)).toEqual(['2001-06-14']);
    const late = harness([ok({ status: 'OK', results: [bar('2001-06-14', 5, true), bar('2001-06-15', 6, true)] })], '2001-06-15T22:00:00Z');
    expect((await late.p.fetchDaily({ symbol: 'X', from: '2001-06-01' })).bars).toHaveLength(2);
  });
  it('throttles to the free-tier rate and retries once on 429', async () => {
    const h = harness([
      ok({ status: 'OK', results: [bar('2001-06-14', 5, true)] }),
      { ok: false, status: 429, json: async () => ({ status: 'ERROR', error: 'limit' }), text: async () => '' },
      ok({ status: 'OK', results: [bar('2001-06-14', 5, true)] }),
    ]);
    await h.p.fetchDaily({ symbol: 'A', from: '2001-06-01' });
    h.tick(1_000);
    await h.p.fetchDaily({ symbol: 'B', from: '2001-06-01' });
    expect(h.sleeps[0]).toBe(12_000); // waited out the remaining interval
    expect(h.sleeps).toContain(61_000); // 429 back-off
    expect(h.calls).toHaveLength(3);
  });
  it('raises on HTTP errors and empty results', async () => {
    const h = harness([
      { ok: false, status: 403, json: async () => ({ status: 'NOT_AUTHORIZED', message: 'upgrade' }), text: async () => '' },
      ok({ status: 'OK', resultsCount: 0 }),
    ]);
    await expect(h.p.fetchDaily({ symbol: 'A' })).rejects.toThrow(/403: upgrade/);
    await expect(h.p.fetchDaily({ symbol: 'ZZZ' })).rejects.toThrow(/no bars/);
  });
  it('is unconfigured without a key and declares unsupported categories', async () => {
    const p = selectProvider({ PRICE_PROVIDER: 'massive' });
    expect(p.isConfigured()).toBe(false);
    expect(p.unsupportedCategories).toEqual(['volatility', 'fx']);
    await expect(p.fetchDaily({ symbol: 'X' })).rejects.toThrow(ProviderNotConfiguredError);
  });
});

describe('price storage across providers', () => {
  const prov = (source: string) => ({ source, sourceName: source, retrievedAt: '2001-01-05T00:00:00Z', frequency: 'daily' as const, valueKind: 'measured' as const });
  const b = (date: string, close: number) => ({ date, open: close, high: close, low: close, close });
  it('merges same-source data but replaces data from another source', () => {
    const dir = mkdtempSync(join(tmpdir(), 'px-'));
    writeFileSync(join(dir, '.keep'), '');
    writePriceSeries(dir, { instrumentId: 'T', dataSymbol: 'T', currency: 'USD', provenance: prov('alphavantage'), bars: [b('2001-01-02', 1), b('2001-01-03', 2)] });
    const same = writePriceSeries(dir, { instrumentId: 'T', dataSymbol: 'T', currency: 'USD', provenance: prov('alphavantage'), bars: [b('2001-01-04', 3)] });
    expect(same.series.bars).toHaveLength(3);
    expect(same.replacedSource).toBeUndefined();
    const other = writePriceSeries(dir, { instrumentId: 'T', dataSymbol: 'T', currency: 'USD', provenance: prov('massive'), bars: [b('2001-01-04', 3.1)] });
    expect(other.series.bars).toEqual([b('2001-01-04', 3.1)]);
    expect(other.replacedSource).toBe('alphavantage:T');
  });
});

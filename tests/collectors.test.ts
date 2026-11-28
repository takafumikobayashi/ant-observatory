import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fixture from './fixtures/alphavantage-daily.json';
import { createAlphaVantageProvider, parseAlphaVantageDaily } from '../collectors/providers/alphavantage';
import { noneProvider } from '../collectors/providers/none';
import { mergeBars, writePriceSeries } from '../collectors/storage';
import { selectProvider } from '../collectors/run';
import { ProviderNotConfiguredError, ProviderResponseError } from '../collectors/types';

describe('Alpha Vantage parser', () => {
  it('parses and sorts ascending', () => {
    const bars = parseAlphaVantageDaily(fixture);
    expect(bars.map((b) => b.date)).toEqual(['2001-01-02', '2001-01-03', '2001-01-04']);
    expect(bars[0]).toEqual({ date: '2001-01-02', open: 10, high: 10.6, low: 9.9, close: 10.5, volume: 1000 });
  });
  it('raises on rate-limit / error payloads', () => {
    expect(() => parseAlphaVantageDaily({ Note: 'rate limit' })).toThrow(ProviderResponseError);
    expect(() => parseAlphaVantageDaily({ 'Error Message': 'bad symbol' })).toThrow(ProviderResponseError);
    expect(() => parseAlphaVantageDaily({})).toThrow(ProviderResponseError);
  });
  it('provider uses injected fetch, filters by from, and marks measured', async () => {
    let called = '';
    const p = createAlphaVantageProvider('KEY', async (url) => {
      called = url;
      return { ok: true, status: 200, json: async () => fixture, text: async () => '' };
    });
    const r = await p.fetchDaily({ symbol: 'TEST', from: '2001-01-03' });
    expect(called).toContain('symbol=TEST');
    expect(r.bars).toHaveLength(2);
    expect(r.provenance.valueKind).toBe('measured');
    expect(r.provenance.observedAt).toBe('2001-01-04');
  });
  it('unconfigured without key', async () => {
    const p = createAlphaVantageProvider(undefined);
    expect(p.isConfigured()).toBe(false);
    await expect(p.fetchDaily({ symbol: 'X' })).rejects.toThrow(ProviderNotConfiguredError);
  });
});

describe('provider selection', () => {
  it('defaults to none (no network)', async () => {
    expect(selectProvider({}).id).toBe('none');
    expect(noneProvider.isConfigured()).toBe(false);
    await expect(noneProvider.fetchDaily({ symbol: 'ANT' })).rejects.toThrow(ProviderNotConfiguredError);
  });
  it('alphavantage when requested', () => expect(selectProvider({ PRICE_PROVIDER: 'alphavantage', ALPHAVANTAGE_API_KEY: 'k' }).isConfigured()).toBe(true));
  it('rejects unknown provider', () => expect(() => selectProvider({ PRICE_PROVIDER: 'nope' })).toThrow());
});

describe('storage', () => {
  it('merges bars, new wins', () => {
    const m = mergeBars([{ date: '2001-01-02', open: 1, high: 1, low: 1, close: 1 }], [{ date: '2001-01-02', open: 2, high: 2, low: 2, close: 2 }, { date: '2001-01-01', open: 3, high: 3, low: 3, close: 3 }]);
    expect(m.map((b) => [b.date, b.close])).toEqual([['2001-01-01', 3], ['2001-01-02', 2]]);
  });
  it('writes series and refuses sample data', () => {
    const dir = mkdtempSync(join(tmpdir(), 'antobs-'));
    const prov = { source: 't', sourceName: 't', retrievedAt: '2001-01-05T00:00:00Z', frequency: 'daily' as const, valueKind: 'measured' as const };
    writePriceSeries(dir, { instrumentId: 'T', dataSymbol: 'T', currency: 'USD', provenance: prov, bars: parseAlphaVantageDaily(fixture) });
    const saved = JSON.parse(readFileSync(join(dir, 'prices', 'T.json'), 'utf8'));
    expect(saved.bars).toHaveLength(3);
    expect(() => writePriceSeries(dir, { instrumentId: 'T', dataSymbol: 'T', currency: 'USD', provenance: { ...prov, valueKind: 'sample' }, bars: [] })).toThrow();
  });
});

describe('Alpha Vantage output size', () => {
  it('defaults to compact and allows full', async () => {
    const urls: string[] = [];
    const f = async (url: string) => {
      urls.push(url);
      return { ok: true, status: 200, json: async () => fixture, text: async () => '' };
    };
    await createAlphaVantageProvider('K', f).fetchDaily({ symbol: 'X' });
    await createAlphaVantageProvider('K', f, 'full').fetchDaily({ symbol: 'X' });
    expect(urls[0]).toContain('outputsize=compact');
    expect(urls[1]).toContain('outputsize=full');
  });
  it('rejects an invalid ALPHAVANTAGE_OUTPUTSIZE', () => {
    expect(() => selectProvider({ PRICE_PROVIDER: 'alphavantage', ALPHAVANTAGE_API_KEY: 'k', ALPHAVANTAGE_OUTPUTSIZE: 'huge' })).toThrow();
  });
});

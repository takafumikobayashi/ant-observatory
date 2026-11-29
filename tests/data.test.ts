import { describe, expect, it } from 'vitest';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, validateData } from '../scripts/validation';

const copyData = () => {
  const dir = mkdtempSync(join(tmpdir(), 'antobs-data-'));
  cpSync(join(ROOT, 'data'), dir, { recursive: true });
  return dir;
};
const edit = (dir: string, rel: string, fn: (j: any) => void) => {
  const p = join(dir, rel);
  const j = JSON.parse(readFileSync(p, 'utf8'));
  fn(j);
  writeFileSync(p, JSON.stringify(j));
};

describe('repository data', () => {
  it('passes schema + integrity validation', () => {
    const r = validateData();
    expect(r.errors).toEqual([]);
    expect(r.files).toBeGreaterThan(5);
  });

  it('IPO facts match official sources (verified 2026-11-25)', () => {
    const c = JSON.parse(readFileSync(join(ROOT, 'data/company.json'), 'utf8'));
    expect(c.listing.ticker.value).toBe('ANT');
    expect(c.listing.tradingViewSymbol).toBe('NASDAQ:ANT');
    expect(c.listing.ipoPrice.value).toBe(83);
    expect(c.listing.firstTradingDate.value).toBe('2026-11-19');
    expect(c.listing.sharesSoldTotal.value).toBe(1_127_000_000);
    expect(c.listing.lockupExpiry.value).toBeNull(); // not verified yet → must stay null
  });
});

describe('validator catches bad data', () => {
  it('unknown source id', () => {
    const d = copyData();
    edit(d, 'events.json', (j) => (j.events[0].sourceIds = ['does-not-exist']));
    expect(validateData(d).errors.join()).toMatch(/unknown source id/);
  });
  it('sample events are rejected', () => {
    const d = copyData();
    edit(d, 'events.json', (j) => (j.events[0].valueKind = 'sample'));
    expect(validateData(d).errors.join()).toMatch(/sample events/);
  });
  it('sample price files are rejected', () => {
    const d = copyData();
    writeFileSync(join(d, 'prices/ANT.json'), JSON.stringify({ schemaVersion: 1, instrumentId: 'ANT', dataSymbol: 'ANT', currency: 'USD', provenance: { source: 'x', sourceName: 'x', retrievedAt: '2026-11-25', frequency: 'daily', valueKind: 'sample' }, bars: [] }));
    expect(validateData(d).errors.join()).toMatch(/sample price data/);
  });
  it('schema violation (bad date)', () => {
    const d = copyData();
    edit(d, 'events.json', (j) => (j.events[0].date = '2026/11/19'));
    expect(validateData(d).errors.join()).toMatch(/events\.json: \/events\/0\/date/);
  });
  it('measured fact without source', () => {
    const d = copyData();
    edit(d, 'company.json', (j) => (j.listing.ipoPrice.sources = []));
    expect(validateData(d).errors.join()).toMatch(/ipoPrice is measured but has no source/);
  });

  it('news: duplicates, id/url mismatch, order and non-anthropic URLs', () => {
    const d = copyData();
    edit(d, 'news.json', (j) => j.items.push({ ...j.items[0] }));
    expect(validateData(d).errors.join()).toMatch(/duplicate id .*duplicate url|duplicate url/);
    const d2 = copyData();
    edit(d2, 'news.json', (j) => ((j.items[0].id = 'anthropic-news-other'), j.items.reverse()));
    const e2 = validateData(d2).errors.join();
    expect(e2).toMatch(/does not match url/);
    expect(e2).toMatch(/not sorted newest first/);
    const d3 = copyData();
    edit(d3, 'news.json', (j) => (j.items[0].url = 'https://example.com/news/x'));
    expect(validateData(d3).errors.length).toBeGreaterThan(0);
  });

  it('news-ja: unknown id, stale source title and lost numbers are rejected', () => {
    const d = copyData();
    edit(d, 'news.json', (j) => (j.items[0].title = 'Claude 4 launches'));
    const id = JSON.parse(readFileSync(join(d, 'news.json'), 'utf8')).items[0].id;
    const t = (o: object) => ({ id, titleJa: 'Claude 4を発表', sourceTitle: 'Claude 4 launches', model: 'm', generatedAt: '2026-11-29T00:00:00Z', ...o });
    edit(d, 'news-ja.json', (j) => (j.items = [t({})]));
    expect(validateData(d).errors).toEqual([]);
    edit(d, 'news-ja.json', (j) => (j.items = [t({ titleJa: 'Claudeを発表' }), t({ id: 'anthropic-news-nope' }), t({ sourceTitle: 'Old 4' })]));
    const e = validateData(d).errors.join('\n');
    expect(e).toMatch(/numbers differ/);
    expect(e).toMatch(/not in news.json/);
    expect(e).toMatch(/different title/);
  });
});

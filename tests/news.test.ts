import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { collectAnthropicNews, newsSlug, parseArticle, parseSitemap, SITEMAP_URL, sortNews } from '../collectors/anthropic-news';
import { ProviderResponseError, type FetchLike } from '../collectors/types';
import type { NewsFile } from '../src/lib/types';

const sitemap = (entries: [string, string?][]) =>
  `<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries
    .map(([u, l]) => `<url>\n<loc>${u}</loc>${l ? `\n<lastmod>${l}</lastmod>` : ''}\n</url>`)
    .join('')}</urlset>`;
const article = (title: string, date?: string, type = 'article') =>
  `<html><head><title>${title} \\ Anthropic</title><meta property="og:type" content="${type}"/><meta property="og:title" content="${title}"/>${
    date ? `<meta property="article:published_time" content="${date}T00:00:00.000Z"/>` : ''
  }</head><body><p>Body text that must never be stored.</p></body></html>`;
const res = (body: string, status = 200) => ({ ok: status < 400, status, json: async () => ({}), text: async () => body });
const N = 'https://www.anthropic.com/news/';

function setup(file: Partial<NewsFile> = {}) {
  const path = join(mkdtempSync(join(tmpdir(), 'news-')), 'news.json');
  writeFileSync(path, JSON.stringify({ schemaVersion: 1, items: [], nonArticleUrls: [], ...file }));
  return path;
}

describe('Anthropic news parsing', () => {
  it('parses the sitemap and keeps only /news/<slug>', () => {
    const e = parseSitemap(sitemap([[`${N}a-b`, '2026-01-02T00:00:00Z'], [`${N}c`]]));
    expect(e).toEqual([{ url: `${N}a-b`, lastmod: '2026-01-02T00:00:00Z' }, { url: `${N}c`, lastmod: null }]);
    expect(() => parseSitemap('<html>')).toThrow(ProviderResponseError);
    expect(newsSlug(`${N}ipo-close`)).toBe('ipo-close');
    expect(newsSlug('https://www.anthropic.com/news')).toBeNull();
    expect(newsSlug(`${N}a/b`)).toBeNull();
    expect(newsSlug('https://www.anthropic.com/research/x')).toBeNull();
  });

  it('reads title and date from page metadata, decoding entities', () => {
    expect(parseArticle(article('A &amp; B&#x27;s &#8220;x&#8221;', '2026-11-20'))).toEqual({ title: 'A & B\'s “x”', publishedAt: '2026-11-20', isArticle: true });
    expect(parseArticle('<meta property="og:type" content="article"/><title>T \\ Anthropic</title><time dateTime="2026-01-05">Jan 5</time>')).toEqual({ title: 'T', publishedAt: '2026-01-05', isArticle: true });
    expect(parseArticle(article('Models', undefined, 'website'))).toMatchObject({ publishedAt: null, isArticle: false });
    expect(parseArticle(article('Singapore office | Anthropic', '2026-10-14')).title).toBe('Singapore office');
    expect(() => parseArticle('<html></html>')).toThrow(ProviderResponseError);
  });

  it('sorts newest first with undated items last', () => {
    const it = (id: string, publishedAt: string | null) => ({ id, source: 'anthropic-news' as const, url: N + id, title: id, publishedAt, retrievedAt: 't' });
    expect(sortNews([it('a', '2026-01-01'), it('n', null), it('c', '2026-02-01'), it('b', '2026-02-01')]).map((x) => x.id)).toEqual(['b', 'c', 'a', 'n']);
  });
});

describe('collectAnthropicNews', () => {
  const pages: Record<string, string> = {
    [SITEMAP_URL]: sitemap([
      [`${N}new-one`, '2026-11-20T00:00:00Z'],
      [`${N}known`, '2026-11-01T00:00:00Z'],
      [`${N}models`, '2026-11-01T00:00:00Z'],
      [`${N}stale`, '2024-05-01T00:00:00Z'],
      ['https://www.anthropic.com/research/x', '2026-11-01T00:00:00Z'],
    ]),
    [`${N}new-one`]: article('New one', '2026-11-20'),
    [`${N}models`]: article('Models', undefined, 'website'),
  };
  const fetchImpl: FetchLike = async (url) => (url in pages ? res(pages[url]) : res('', 404));

  it('fetches only new article URLs, stores title/date/link, remembers listing pages', async () => {
    const seen: string[] = [];
    const path = setup({ items: [{ id: 'anthropic-news-known', source: 'anthropic-news', url: `${N}known`, title: 'Known', publishedAt: '2026-11-01', retrievedAt: 't0' }] });
    const r = await collectAnthropicNews(path, { fetchImpl: async (u, i) => (seen.push(u), fetchImpl(u, i)), delayMs: 0, now: () => 't1' });
    expect(r.every((x) => x.ok)).toBe(true);
    // Known URLs, pages last modified before NEWS_SINCE and non-news paths are not fetched.
    expect(seen).toEqual([SITEMAP_URL, `${N}new-one`, `${N}models`]);
    const f: NewsFile = JSON.parse(readFileSync(path, 'utf8'));
    expect(f.items.map((i) => [i.id, i.title, i.publishedAt])).toEqual([
      ['anthropic-news-new-one', 'New one', '2026-11-20'],
      ['anthropic-news-known', 'Known', '2026-11-01'],
    ]);
    expect(f.nonArticleUrls).toEqual([`${N}models`]);
    expect(readFileSync(path, 'utf8')).not.toContain('Body text');

    // Second run: nothing new to fetch, file unchanged.
    const before = readFileSync(path, 'utf8');
    seen.length = 0;
    await collectAnthropicNews(path, { fetchImpl: async (u, i) => (seen.push(u), fetchImpl(u, i)), delayMs: 0, now: () => 't2' });
    expect(seen).toEqual([SITEMAP_URL]);
    expect(readFileSync(path, 'utf8')).toBe(before);
  });

  it('reports failures without throwing; failed pages are retried next run', async () => {
    const path = setup();
    expect((await collectAnthropicNews(path, { fetchImpl: async () => res('', 503), delayMs: 0 }))[0]).toMatchObject({ ok: false, message: 'sitemap HTTP 503' });
    // A rejected request (DNS failure, timeout, reset) is reported, not thrown.
    const rejected = await collectAnthropicNews(path, { fetchImpl: async () => { throw new TypeError('fetch failed'); }, delayMs: 0 });
    expect(rejected).toEqual([{ id: 'anthropic-news', ok: false, message: 'fetch failed' }]);
    const r = await collectAnthropicNews(path, { fetchImpl: async (u) => (u === SITEMAP_URL ? res(pages[SITEMAP_URL]) : res('', 500)), delayMs: 0 });
    expect(r.filter((x) => !x.ok).map((x) => x.id)).toEqual(['anthropic-news-new-one', 'anthropic-news-known', 'anthropic-news-models']);
    expect(JSON.parse(readFileSync(path, 'utf8')).items).toEqual([]);
  });
});

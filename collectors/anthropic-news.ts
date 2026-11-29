/**
 * Anthropic official news collector (no API key).
 *
 * anthropic.com has no RSS feed (checked 2026-11-29). Instead:
 *   1. Read https://www.anthropic.com/sitemap.xml (robots.txt allows all and
 *      points to it) and take the /news/<slug> URLs.
 *   2. For URLs not stored yet, fetch the article page and read its metadata:
 *      og:title and article:published_time (falls back to <time dateTime>).
 * Only the title, URL and publication date are stored — never article text
 * (DATA_SOURCES: quote facts as a summary + link only).
 *
 * The sitemap's <lastmod> is the last modification, not the publication date;
 * it is only used to skip pages that cannot have been published after `since`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import type { FetchLike } from './types';
import { ProviderResponseError } from './types';
import type { NewsFile, NewsItem } from '../src/lib/types';
import type { CollectResult } from './metrics-file';

export const SITEMAP_URL = 'https://www.anthropic.com/sitemap.xml';
export const NEWS_PREFIX = 'https://www.anthropic.com/news/';
/**
 * Pages last modified before this date are not fetched (they cannot have been
 * published after it). Pages fetched are all stored, whatever their date, so
 * that no page is fetched twice.
 */
export const NEWS_SINCE = '2025-01-01';
/** Upper bound of article pages fetched per run (the first run backfills). */
const MAX_FETCH_PER_RUN = 400;
const USER_AGENT = 'Mozilla/5.0 (compatible; data-collector/1.0)';

export interface SitemapEntry { url: string; lastmod: string | null }

export function parseSitemap(xml: string): SitemapEntry[] {
  if (!xml.includes('<urlset')) throw new ProviderResponseError('sitemap: not a urlset');
  const out: SitemapEntry[] = [];
  for (const m of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = m[1].match(/<loc>\s*([^<\s]+)\s*<\/loc>/)?.[1];
    if (!loc) continue;
    out.push({ url: loc, lastmod: m[1].match(/<lastmod>\s*([^<\s]+)\s*<\/lastmod>/)?.[1] ?? null });
  }
  return out;
}

/** /news/<slug> only (no index page, no nested paths, no query). */
export function newsSlug(url: string): string | null {
  if (!url.startsWith(NEWS_PREFIX)) return null;
  const slug = url.slice(NEWS_PREFIX.length).replace(/\/$/, '');
  return /^[a-z0-9][a-z0-9-]*$/.test(slug) ? slug : null;
}

const decodeEntities = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

function meta(html: string, prop: string): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = tag.match(/\b(?:property|name)="([^"]+)"/i)?.[1];
    if (key !== prop) continue;
    const content = tag.match(/\bcontent="([^"]*)"/i)?.[1];
    if (content !== undefined) return decodeEntities(content);
  }
  return null;
}

/**
 * Title and publication date (YYYY-MM-DD, or null if the page does not state
 * it). `isArticle` is false for listing pages such as /news/models, which
 * the sitemap also lists under /news/ (og:type "website").
 */
export function parseArticle(html: string): { title: string; publishedAt: string | null; isArticle: boolean } {
  const title = (meta(html, 'og:title') ?? html.match(/<title>([^<]*)<\/title>/i)?.[1]?.replace(/\s*\\\s*Anthropic\s*$/, '') ?? '').trim().replace(/\s+/g, ' ');
  if (!title) throw new ProviderResponseError('article: no title');
  const published = meta(html, 'article:published_time') ?? html.match(/<time\b[^>]*dateTime="([^"]+)"/i)?.[1] ?? null;
  const date = published?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null;
  return { title: stripSiteName(decodeEntities(title)), publishedAt: date, isArticle: meta(html, 'og:type') === 'article' };
}

/** Some pages append the site name to og:title ("… | Anthropic"). */
export const stripSiteName = (title: string) => title.replace(/\s+[|\\]\s*Anthropic\s*$/, '').trim();

/** Newest first; undated items last; ties by id for a stable file. */
export function sortNews(items: NewsItem[]): NewsItem[] {
  return [...items].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || a.id.localeCompare(b.id));
}

export function stringifyNews(file: NewsFile): string {
  return JSON.stringify(file, null, 2).replace(/\{\n\s+("id": [^\n]+)\n\s+("source": [^\n]+)\n\s+("url": [^\n]+)\n\s+("title": [^\n]+)\n\s+("publishedAt": [^\n]+)\n\s+("retrievedAt": [^\n]+)\n\s+\}/g, '{ $1 $2 $3 $4 $5 $6 }') + '\n';
}

export async function collectAnthropicNews(
  path: string,
  opts: { fetchImpl?: FetchLike; now?: () => string; delayMs?: number; maxFetch?: number } = {},
): Promise<CollectResult[]> {
  const fetchImpl = opts.fetchImpl ?? (fetch as unknown as FetchLike);
  const now = opts.now ?? (() => new Date().toISOString());
  const headers = { 'user-agent': USER_AGENT, accept: 'text/html,application/xml' };
  const file: NewsFile = JSON.parse(readFileSync(path, 'utf8'));
  const known = new Set([...file.items.map((i) => i.url), ...file.nonArticleUrls]);

  // Network errors (DNS, timeout, reset) are reported, never thrown, so the
  // other collection tasks in the same run still complete.
  let entries: SitemapEntry[];
  try {
    const res = await fetchImpl(SITEMAP_URL, { headers });
    if (!res.ok) throw new ProviderResponseError(`sitemap HTTP ${res.status}`);
    entries = parseSitemap(await res.text());
  } catch (e) {
    return [{ id: 'anthropic-news', ok: false, message: (e as Error).message }];
  }
  const todo = entries
    .filter((e) => newsSlug(e.url) && !known.has(e.url))
    // A page last modified before `since` cannot have been published after it.
    .filter((e) => !e.lastmod || e.lastmod.slice(0, 10) >= NEWS_SINCE)
    .slice(0, opts.maxFetch ?? MAX_FETCH_PER_RUN);

  const added: NewsItem[] = [];
  const nonArticles: string[] = [];
  const failures: CollectResult[] = [];
  for (const [i, e] of todo.entries()) {
    if (i > 0 && opts.delayMs !== 0) await new Promise((r) => setTimeout(r, opts.delayMs ?? 1000));
    const slug = newsSlug(e.url)!;
    try {
      const r = await fetchImpl(e.url, { headers });
      if (!r.ok) throw new ProviderResponseError(`HTTP ${r.status}`);
      const a = parseArticle(await r.text());
      if (!a.isArticle) {
        // Remembered so it is not fetched again on every run.
        nonArticles.push(e.url);
        continue;
      }
      added.push({ id: `anthropic-news-${slug}`, source: 'anthropic-news', url: e.url, title: a.title, publishedAt: a.publishedAt, retrievedAt: now() });
    } catch (err) {
      failures.push({ id: `anthropic-news-${slug}`, ok: false, message: (err as Error).message });
    }
  }

  if (added.length || nonArticles.length)
    writeFileSync(path, stringifyNews({ ...file, items: sortNews([...file.items, ...added]), nonArticleUrls: [...file.nonArticleUrls, ...nonArticles].sort() }));
  return [
    { id: 'anthropic-news', ok: true, message: `${entries.filter((e) => newsSlug(e.url)).length} news URLs in sitemap, ${todo.length} checked, ${added.length} added${nonArticles.length ? `, ${nonArticles.length} non-article pages skipped` : ''}` },
    ...failures,
  ];
}

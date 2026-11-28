import type { PriceBar } from '../../src/lib/types';
import { ProviderNotConfiguredError, ProviderResponseError, type FetchLike, type PriceProvider } from '../types';

/**
 * Massive (formerly Polygon.io) daily aggregates adapter.
 * GET https://api.massive.com/v2/aggs/ticker/{ticker}/range/1/day/{from}/{to}
 *
 * Stocks Basic (free): 5 requests/minute, 2 years of history, end-of-day data,
 * personal use only. Bars are split-adjusted (adjusted=true), not dividend-adjusted.
 * The API key is sent as a Bearer header so it never appears in URLs or logs.
 */
export const MASSIVE_BASE = 'https://api.massive.com';

/** Instrument categories the stocks plan does not cover (VIX is an index, USD/JPY is forex). */
export const MASSIVE_UNSUPPORTED_CATEGORIES = ['volatility', 'fx'];

export interface MassiveOptions {
  /** Minimum gap between requests. Free tier: 5/min → 12.5 s (+ margin). */
  minIntervalMs?: number;
  /** Years of history to request (free tier: 2). */
  historyYears?: number;
  sleep?: (ms: number) => Promise<void>;
  now?: () => Date;
}

const ET_DATE = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' });
const ET_HOUR = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' });

/** Daily bars are stamped at 00:00 ET; convert to the ET trading date. */
export const etDate = (ms: number) => ET_DATE.format(new Date(ms));

export function parseMassiveAggs(json: unknown): { bars: PriceBar[]; nextUrl?: string } {
  const j = json as Record<string, any>;
  if (!j || typeof j !== 'object') throw new ProviderResponseError('Massive: unexpected response');
  if (j.status && !['OK', 'DELAYED'].includes(j.status)) throw new ProviderResponseError(`Massive: ${j.status} ${j.error ?? j.message ?? ''}`.trim());
  if (j.results !== undefined && !Array.isArray(j.results)) throw new ProviderResponseError('Massive: results is not an array');
  const num = (v: unknown, k: string) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) throw new ProviderResponseError(`Massive: non-numeric ${k}: ${v}`);
    return v;
  };
  const bars = (j.results ?? []).map((r: Record<string, unknown>) => ({
    date: etDate(num(r.t, 't')),
    open: num(r.o, 'o'),
    high: num(r.h, 'h'),
    low: num(r.l, 'l'),
    close: num(r.c, 'c'),
    volume: num(r.v, 'v'),
  }));
  return { bars, nextUrl: typeof j.next_url === 'string' ? j.next_url : undefined };
}

export function createMassiveProvider(
  apiKey: string | undefined,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  opts: MassiveOptions = {},
): PriceProvider {
  const minInterval = opts.minIntervalMs ?? 13_000;
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const now = opts.now ?? (() => new Date());
  const years = opts.historyYears ?? 2;
  let last = 0;

  const call = async (url: string) => {
    for (let attempt = 0; ; attempt++) {
      const wait = last + minInterval - now().getTime();
      if (last && wait > 0) await sleep(wait);
      last = now().getTime();
      const res = await fetchImpl(url, { headers: { Authorization: `Bearer ${apiKey}`, accept: 'application/json' } });
      if (res.status === 429 && attempt === 0) {
        await sleep(61_000); // per-minute window; retry once
        continue;
      }
      if (!res.ok) {
        let detail = '';
        try {
          const b = (await res.json()) as Record<string, unknown>;
          detail = String(b.error ?? b.message ?? b.status ?? '');
        } catch {}
        throw new ProviderResponseError(`Massive HTTP ${res.status}${detail ? `: ${detail}` : ''}`);
      }
      return res.json();
    }
  };

  return {
    id: 'massive',
    name: 'Massive (formerly Polygon.io)',
    unsupportedCategories: MASSIVE_UNSUPPORTED_CATEGORIES,
    terms: {
      freeTier: 'Stocks Basic $0: end-of-day data, 2 years history',
      rateLimit: '5 requests/minute (free tier)',
      redistribution: 'Free/individual plans are for personal use only. Public display requires a business plan. 要確認',
      termsUrl: 'https://massive.com/pricing',
    },
    isConfigured: () => Boolean(apiKey),
    async fetchDaily({ symbol, from }) {
      if (!apiKey) throw new ProviderNotConfiguredError('MASSIVE_API_KEY is not set');
      const nowD = now();
      const today = etDate(nowD.getTime());
      const earliest = `${Number(today.slice(0, 4)) - years}${today.slice(4)}`;
      // Never ask for more history than the plan provides.
      const start = from && from > earliest ? from : addDay(earliest);
      let url: string | undefined =
        `${MASSIVE_BASE}/v2/aggs/ticker/${encodeURIComponent(symbol)}/range/1/day/${start}/${today}?adjusted=true&sort=asc&limit=50000`;
      const bars: PriceBar[] = [];
      while (url) {
        const page = parseMassiveAggs(await call(url));
        bars.push(...page.bars);
        url = page.nextUrl;
      }
      // Today's bar is only final after the close (16:00 ET; keep a margin).
      const etHour = Number(ET_HOUR.format(nowD));
      const final = bars.filter((b) => b.date < today || etHour >= 17);
      if (!final.length) throw new ProviderResponseError(`Massive: no bars for ${symbol} (${start}..${today})`);
      return {
        bars: final,
        currency: 'USD',
        provenance: {
          source: 'massive',
          sourceName: 'Massive (formerly Polygon.io) — daily aggregates',
          sourceUrl: 'https://massive.com/docs/rest/stocks/aggregates/custom-bars',
          observedAt: final.at(-1)!.date,
          unit: 'USD/share; volume in shares',
          frequency: 'daily',
          valueKind: 'measured',
          note: 'Split-adjusted (adjusted=true), not dividend-adjusted. Dates are ET trading dates.',
        },
      };
    },
  };
}

function addDay(d: string) {
  return new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
}

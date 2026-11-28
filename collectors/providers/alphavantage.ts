import type { PriceBar } from '../../src/lib/types';
import { ProviderNotConfiguredError, ProviderResponseError, type FetchLike, type PriceProvider } from '../types';

/**
 * Alpha Vantage TIME_SERIES_DAILY adapter.
 * Free tier: API key required; daily request cap (see docs/DATA_SOURCES.md).
 * Uses unadjusted daily series (adjusted series is a premium endpoint).
 */
/**
 * outputsize: "compact" = latest 100 trading days (free tier), "full" = 20+ years
 * (may require a premium plan). Daily runs merge into stored files, so compact
 * is enough once collection runs regularly.
 */
export type AlphaVantageOutputSize = 'compact' | 'full';

export function createAlphaVantageProvider(
  apiKey: string | undefined,
  fetchImpl: FetchLike = fetch as unknown as FetchLike,
  outputSize: AlphaVantageOutputSize = 'compact',
): PriceProvider {
  return {
    id: 'alphavantage',
    name: 'Alpha Vantage',
    // TIME_SERIES_DAILY does not serve the VIX index or FX pairs.
    unsupportedCategories: ['volatility', 'fx'],
    terms: {
      freeTier: 'Free API key; limited daily requests',
      rateLimit: '25 requests/day on free tier (as documented at time of writing — re-check)',
      redistribution: 'Terms restrict redistribution of data; review before publishing raw prices. 要確認',
      termsUrl: 'https://www.alphavantage.co/terms_of_service/',
    },
    isConfigured: () => Boolean(apiKey),
    async fetchDaily({ symbol, from }) {
      if (!apiKey) throw new ProviderNotConfiguredError('ALPHAVANTAGE_API_KEY is not set');
      const url = `https://www.alphavantage.co/query?function=TIME_SERIES_DAILY&symbol=${encodeURIComponent(symbol)}&outputsize=${outputSize}&apikey=${encodeURIComponent(apiKey)}`;
      const res = await fetchImpl(url);
      if (!res.ok) throw new ProviderResponseError(`Alpha Vantage HTTP ${res.status}`);
      const bars = parseAlphaVantageDaily(await res.json()).filter((b) => !from || b.date >= from);
      return {
        bars,
        currency: 'USD',
        provenance: {
          source: 'alphavantage',
          sourceName: 'Alpha Vantage (TIME_SERIES_DAILY)',
          sourceUrl: 'https://www.alphavantage.co/documentation/#daily',
          observedAt: bars.at(-1)?.date,
          unit: 'USD/share; volume in shares',
          frequency: 'daily',
          valueKind: 'measured',
          note: 'Unadjusted daily OHLCV.',
        },
      };
    },
  };
}

export function parseAlphaVantageDaily(json: unknown): PriceBar[] {
  const j = json as Record<string, any>;
  if (j?.['Error Message']) throw new ProviderResponseError(String(j['Error Message']));
  if (j?.['Note'] || j?.['Information']) throw new ProviderResponseError(String(j['Note'] ?? j['Information']));
  const ts = j?.['Time Series (Daily)'];
  if (!ts || typeof ts !== 'object') throw new ProviderResponseError('Unexpected Alpha Vantage response shape');
  const num = (v: unknown) => {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new ProviderResponseError(`Non-numeric value: ${v}`);
    return n;
  };
  return Object.entries<Record<string, string>>(ts)
    .map(([date, v]) => ({
      date,
      open: num(v['1. open']),
      high: num(v['2. high']),
      low: num(v['3. low']),
      close: num(v['4. close']),
      volume: num(v['5. volume']),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

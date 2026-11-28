/**
 * Collector interfaces. Collectors fetch from external sources and write
 * normalized JSON into /data. The site (src/) only reads /data, so a
 * provider can be swapped without touching presentation code.
 */
import type { PriceBar, Provenance } from '../src/lib/types';

export interface FetchLike {
  (url: string, init?: { headers?: Record<string, string> }): Promise<{ ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string> }>;
}

export interface PriceQuery {
  /** Provider symbol, e.g. "ANT", "QQQ" */
  symbol: string;
  /** Inclusive start date YYYY-MM-DD (optional; providers may ignore) */
  from?: string;
}

export interface PriceProviderResult {
  bars: PriceBar[];
  currency: string;
  provenance: Omit<Provenance, 'retrievedAt'>;
}

export interface PriceProvider {
  readonly id: string;
  readonly name: string;
  /** Whether the provider can run in the current environment (API key etc.) */
  isConfigured(): boolean;
  /** Human-readable notes on terms/limits (see docs/DATA_SOURCES.md) */
  readonly terms: { freeTier: string; rateLimit: string; redistribution: string; termsUrl: string };
  fetchDaily(q: PriceQuery): Promise<PriceProviderResult>;
  /** universe primaryCategory values this provider cannot serve (skipped, no request made) */
  readonly unsupportedCategories?: string[];
}

export class ProviderNotConfiguredError extends Error {}
export class ProviderResponseError extends Error {}

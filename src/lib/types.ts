/**
 * Shared data types. These mirror the JSON Schemas in /schemas.
 * Collection (collectors/) and presentation (src/) both depend on these
 * types only — never on each other.
 */

/** 実測値 / 推計値 / サンプル値 の区分 */
export type ValueKind = 'measured' | 'estimated' | 'sample';

export type Frequency = 'realtime' | 'intraday' | 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'annual' | 'event' | 'static';

/** Provenance attached to every observed dataset. */
export interface Provenance {
  /** Machine id of the source, e.g. "sec-edgar", "alphavantage" */
  source: string;
  /** Human readable source name */
  sourceName: string;
  sourceUrl?: string;
  /** When the phenomenon was observed (e.g. trading date / period end). ISO 8601 */
  observedAt?: string;
  /** When the source published it. ISO 8601 */
  publishedAt?: string;
  /** When we retrieved it. ISO 8601 */
  retrievedAt: string;
  unit?: string;
  frequency: Frequency;
  valueKind: ValueKind;
  note?: string;
}

export interface SourceRef {
  title: string;
  url: string;
  publisher: string;
  publishedAt?: string;
  retrievedAt: string;
}

/** A single fact with its source (used for company facts, IPO terms...) */
export interface Fact<T = string | number> {
  value: T | null;
  unit?: string;
  valueKind: ValueKind;
  asOf?: string;
  /** Keys into data/sources.json */
  sources: string[];
  note?: string;
}

export type Category =
  | 'subject'
  | 'competitor'
  | 'cloud'
  | 'semiconductor'
  | 'ai-infrastructure'
  | 'ai-application'
  | 'index'
  | 'volatility'
  | 'fx';

export interface Instrument {
  /** Internal id / ticker used in data files, e.g. "ANT" */
  id: string;
  name: string;
  nameJa?: string;
  /** TradingView symbol, e.g. "NASDAQ:ANT" */
  tradingViewSymbol: string;
  /** Symbol used by the analysis price provider (may be an ETF proxy) */
  dataSymbol?: string;
  dataSymbolNote?: string;
  primaryCategory: Category;
  categories: Category[];
  /** Factual relationship notes with sources */
  relations?: { label: string; sourceIds: string[] }[];
}

export interface PriceBar {
  /** Trading date YYYY-MM-DD (exchange local) */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Split/dividend-adjusted close when available */
  adjClose?: number;
  volume?: number;
}

export interface PriceSeries {
  schemaVersion: 1;
  instrumentId: string;
  dataSymbol: string;
  currency: string;
  provenance: Provenance;
  bars: PriceBar[];
}

export type EventCategory =
  | 'anthropic-model'
  | 'claude-update'
  | 'competitor-product'
  | 'enterprise-deal'
  | 'partnership'
  | 'earnings'
  | 'infrastructure'
  | 'regulation-legal'
  | 'corporate'
  | 'other';

export interface EventReturns {
  /** Horizon in trading days → return (decimal, 0.05 = +5%) or null if not computable yet */
  raw: Partial<Record<'d1' | 'd3' | 'd5' | 'd20', number | null>>;
  /** Excess return vs benchmark */
  excess: Partial<Record<'d1' | 'd3' | 'd5' | 'd20', number | null>>;
  benchmarkId: string;
  /** Base date used (last close at or before the event) */
  baseDate?: string;
  computedAt?: string;
}

export interface MarketEvent {
  id: string;
  /** Event date YYYY-MM-DD (US Eastern) */
  date: string;
  /** Optional precise time ISO 8601 */
  time?: string;
  /** Whether the event happened before market open / during / after close */
  session?: 'pre' | 'intraday' | 'post' | 'non-trading' | 'unknown';
  category: EventCategory;
  title: string;
  titleEn?: string;
  summary: string;
  /** Instruments primarily affected */
  instruments: string[];
  importance: 1 | 2 | 3;
  /** Keys into data/sources.json */
  sourceIds: string[];
  valueKind: ValueKind;
  returns?: EventReturns | null;
}

export interface MetricPoint {
  date: string;
  value: number | null;
  valueKind: ValueKind;
  note?: string;
}

/**
 * How a metric point is measured.
 * - daily-count: the count for that UTC day (summable; e.g. npm downloads)
 * - snapshot: a value read on that day (not summable; e.g. GitHub stars,
 *   Homebrew rolling 30-day install count). Default: daily-count.
 */
export type MetricMeasure = 'daily-count' | 'snapshot';

export interface MetricSeries {
  id: string;
  label: string;
  measure?: MetricMeasure;
  /** What this metric is a proxy for, and its limits */
  interpretation: string;
  provenance: Provenance;
  points: MetricPoint[];
}

export interface MetricsFile {
  schemaVersion: 1;
  domain: 'technology' | 'fundamentals' | 'share-structure';
  /** Planned metrics not yet collected (shown as "未取得") */
  planned: { id: string; label: string; source: string; status: 'planned' | 'blocked' | 'in-progress'; note?: string }[];
  series: MetricSeries[];
}

/** An official news article found by the collector (title + link only, never body text). */
export interface NewsItem {
  id: string;
  source: 'anthropic-news';
  url: string;
  title: string;
  /** Publication date stated by the page; null if the page does not state it */
  publishedAt: string | null;
  retrievedAt: string;
}

export interface NewsFile {
  schemaVersion: 1;
  items: NewsItem[];
  /** /news/ URLs that are listing pages, not articles (not fetched again) */
  nonArticleUrls: string[];
}

/** AI translation of a news title (data/news-ja.json), kept apart from the collected facts. */
export interface NewsJaItem {
  /** Same id as the NewsItem */
  id: string;
  titleJa: string;
  /** The English title this translation was made from */
  sourceTitle: string;
  model: string;
  generatedAt: string;
}

export interface NewsJaFile {
  schemaVersion: 1;
  items: NewsJaItem[];
}

export interface DailyBrief {
  date: string;
  generatedAt: string;
  model?: string;
  facts: { text: string; sourceIds: string[] }[];
  interpretations: { text: string; confidence: 'low' | 'medium' | 'high'; basedOn: number[] }[];
  disclaimer: string;
}

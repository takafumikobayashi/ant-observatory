/**
 * Build-time data access layer. Pages import from here only.
 * Reads /data JSON (validated by `npm run validate`) and derives analytics.
 */
import companyJson from '../../data/company.json';
import sourcesJson from '../../data/sources.json';
import universeJson from '../../data/universe.json';
import eventsJson from '../../data/events.json';
import technologyJson from '../../data/metrics/technology.json';
import fundamentalsJson from '../../data/metrics/fundamentals.json';
import shareStructureJson from '../../data/metrics/share-structure.json';
import briefsJson from '../../data/briefs/index.json';
import newsJson from '../../data/news.json';
import newsJaJson from '../../data/news-ja.json';
import type { DailyBrief, NewsFile, NewsItem, NewsJaFile, NewsJaItem, Fact, Instrument, MarketEvent, MetricsFile, PriceSeries, SourceRef, Category, EventCategory } from './types';
import { drawdown, eventReturn, excessReturn, HORIZONS, rebaseComparable, returnFrom, correlationMatrix, volumeAnomalies, summarize, type Point } from './analysis';

import { isPublicBuild, selectPriceModules } from './build-mode';

export { isPublicBuild };
const priceModules = import.meta.glob<PriceSeries>('../../data/prices/*.json', { eager: true, import: 'default' });

export const sources: Record<string, SourceRef> = sourcesJson.sources;
export const universe = universeJson.instruments as Instrument[];
export const benchmarkId: string = universeJson.benchmarkId;
export const subject = universe.find((i) => i.primaryCategory === 'subject')!;
export const events = (eventsJson.events as MarketEvent[]).slice().sort((a, b) => b.date.localeCompare(a.date));
export const technology = technologyJson as MetricsFile;
export const fundamentals = fundamentalsJson as MetricsFile;
export const shareStructure = shareStructureJson as MetricsFile;
/** Collected official news, newest first (title + link only). */
export const news: NewsItem[] = (newsJson as NewsFile).items;
/** AI translations of news titles, by news id (only those matching the current title). */
const newsJaById = new Map((newsJaJson as NewsJaFile).items.map((t) => [t.id, t]));
export const newsJa = (n: NewsItem): NewsJaItem | undefined => {
  const t = newsJaById.get(n.id);
  return t && t.sourceTitle === n.title ? t : undefined;
};
export const briefs = (briefsJson.briefs as DailyBrief[]).slice().sort((a, b) => b.date.localeCompare(a.date));

type Listing = Record<string, Fact> & { tradingViewSymbol: string };
export const company = companyJson as unknown as { id: string; legalName: string; description: string; secCik: string; listing: Listing };

export function resolveSources(ids: string[]): SourceRef[] {
  return ids.map((id) => {
    const s = sources[id];
    if (!s) throw new Error(`Unknown source id: ${id}`);
    return s;
  });
}

/** Empty in the public build (licensed data; see build-mode.ts). */
export const prices: Record<string, PriceSeries> = Object.fromEntries(
  selectPriceModules(priceModules, isPublicBuild).map((p) => [p.instrumentId, p]),
);
export const hasPrices = (id: string) => (prices[id]?.bars.length ?? 0) > 0;
export const pricedIds = () => universe.map((u) => u.id).filter(hasPrices);

export const ipoPrice = company.listing.ipoPrice.value as number;
export const firstTradingDate = company.listing.firstTradingDate.value as string;

/** Market snapshot for ANT. All fields null until price data exists. */
export function subjectSnapshot() {
  const s = prices[subject.id];
  if (!s || s.bars.length === 0) return null;
  const bars = s.bars;
  const last = bars[bars.length - 1];
  const prev = bars[bars.length - 2];
  const dd = drawdown(bars)!;
  return {
    lastDate: last.date,
    lastClose: last.close,
    dayChange: prev ? last.close / prev.close - 1 : null,
    sinceIpo: returnFrom(ipoPrice, last.close),
    drawdown: dd,
    excessVsBenchmark: hasPrices(benchmarkId) ? excessReturn(bars, prices[benchmarkId].bars, firstTradingDate) : null,
    volumeAnomalies: volumeAnomalies(bars),
    provenance: s.provenance,
  };
}

export interface RelPerfSeries {
  id: string;
  name: string;
  category: Category;
  points: Point[];
}

/**
 * Rebased (=100) series for all instruments with data, on the first common
 * trading date on/after baseDate (see rebaseComparable). Excludes VIX/FX.
 */
export function relativePerformance(baseDate = firstTradingDate): { commonBase: string | null; series: RelPerfSeries[] } {
  const list = universe.filter((u) => hasPrices(u.id) && u.primaryCategory !== 'volatility' && u.primaryCategory !== 'fx');
  const r = rebaseComparable(list.map((u) => ({ id: u.id, bars: prices[u.id].bars })), baseDate);
  return {
    commonBase: r.commonBase,
    series: list.filter((u) => r.series.has(u.id)).map((u) => ({ id: u.id, name: u.name, category: u.primaryCategory, points: r.series.get(u.id)! })),
  };
}

export function correlations(minSamples = 20) {
  const ids = pricedIds().filter((id) => id !== 'VIX');
  if (ids.length < 2) return null;
  const m = correlationMatrix(Object.fromEntries(ids.map((id) => [id, prices[id].bars.filter((b) => b.date >= firstTradingDate)])), minSamples);
  return m;
}

export interface EventWithReturns extends MarketEvent {
  computed: { horizon: number; raw: number | null; excess: number | null }[] | null;
  baseDate: string | null;
  resolvedSources: SourceRef[];
}

/** Event-window returns are derived at build time from price data (not stored by hand). */
export function eventsWithReturns(): EventWithReturns[] {
  return events.map((ev) => {
    const target = ev.instruments.includes(subject.id) ? subject.id : ev.instruments[0];
    const bars = prices[target]?.bars;
    const bench = prices[benchmarkId]?.bars;
    let computed: EventWithReturns['computed'] = null;
    let baseDate: string | null = null;
    if (bars && bars.length) {
      computed = HORIZONS.map((h) => {
        const r = eventReturn(bars, ev.date, h, ev.session);
        const b = bench ? eventReturn(bench, ev.date, h, ev.session) : null;
        if (r) baseDate = r.baseDate;
        const raw = r?.value ?? null;
        return { horizon: h, raw, excess: raw !== null && b?.value != null ? raw - b.value : null };
      });
      if (!baseDate) computed = null; // event before listing
    }
    return { ...ev, computed, baseDate, resolvedSources: resolveSources(ev.sourceIds) };
  });
}

export function eventStatsByCategory() {
  const evs = eventsWithReturns();
  const cats = [...new Set(evs.map((e) => e.category))] as EventCategory[];
  return cats.map((c) => {
    const subset = evs.filter((e) => e.category === c);
    return {
      category: c,
      count: subset.length,
      stats: HORIZONS.map((h) => ({ horizon: h, ...summarize(subset.map((e) => e.computed?.find((x) => x.horizon === h)?.excess)) })),
    };
  });
}

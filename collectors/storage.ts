import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { PriceBar, PriceSeries, Provenance } from '../src/lib/types';

/** Merge new bars into existing ones (new wins on same date), sorted ascending. */
export function mergeBars(existing: PriceBar[], incoming: PriceBar[]): PriceBar[] {
  const m = new Map(existing.map((b) => [b.date, b]));
  for (const b of incoming) m.set(b.date, b);
  return [...m.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function priceFilePath(dataDir: string, instrumentId: string) {
  return join(dataDir, 'prices', `${instrumentId}.json`);
}

/**
 * Write a price series, merging with stored bars from the SAME source.
 * If the stored file came from a different provider (or symbol), it is
 * replaced instead of merged: vendors differ in adjustment and close
 * conventions, and provenance is per file, so mixing would be mislabeled.
 */
export function writePriceSeries(
  dataDir: string,
  args: { instrumentId: string; dataSymbol: string; currency: string; provenance: Provenance; bars: PriceBar[] },
): { series: PriceSeries; replacedSource?: string } {
  const path = priceFilePath(dataDir, args.instrumentId);
  const stored: PriceSeries | null = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
  if (args.provenance.valueKind === 'sample') throw new Error('Refusing to write sample data into data/prices');
  const sameSource = stored && stored.provenance.source === args.provenance.source && stored.dataSymbol === args.dataSymbol;
  const prev = sameSource ? stored : null;
  const replacedSource = stored && !sameSource ? `${stored.provenance.source}:${stored.dataSymbol}` : undefined;
  const series: PriceSeries = {
    schemaVersion: 1,
    instrumentId: args.instrumentId,
    dataSymbol: args.dataSymbol,
    currency: args.currency,
    provenance: args.provenance,
    bars: mergeBars(prev?.bars ?? [], args.bars),
  };
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(series, null, 2) + '\n');
  return { series, replacedSource };
}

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

export function writePriceSeries(
  dataDir: string,
  args: { instrumentId: string; dataSymbol: string; currency: string; provenance: Provenance; bars: PriceBar[] },
): PriceSeries {
  const path = priceFilePath(dataDir, args.instrumentId);
  const prev: PriceSeries | null = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
  if (args.provenance.valueKind === 'sample') throw new Error('Refusing to write sample data into data/prices');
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
  return series;
}

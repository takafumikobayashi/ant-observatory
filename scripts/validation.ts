/**
 * Validates every JSON file under /data against /schemas and checks
 * cross-file integrity (source ids, instrument ids, sample data rules).
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { checkTranslation } from '../collectors/translation-check';

export const ROOT = resolve(import.meta.dirname, '..');

const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

export function createAjv() {
  const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true });
  addFormats(ajv);
  for (const f of readdirSync(join(ROOT, 'schemas'))) ajv.addSchema(readJson(join(ROOT, 'schemas', f)));
  return ajv;
}

const SCHEMA = 'https://ant-observatory.local/schemas/';

/** data path (relative to /data) → schema file */
export function schemaFor(rel: string): string | null {
  if (rel === 'sources.json') return 'sources.schema.json';
  if (rel === 'universe.json') return 'universe.schema.json';
  if (rel === 'company.json') return 'company.schema.json';
  if (rel === 'events.json') return 'events.schema.json';
  if (rel.startsWith('prices/')) return 'price-series.schema.json';
  if (rel.startsWith('metrics/')) return 'metrics.schema.json';
  if (rel === 'briefs/index.json') return 'briefs.schema.json';
  if (rel === 'news.json') return 'news.schema.json';
  if (rel === 'news-ja.json') return 'news-ja.schema.json';
  return null;
}

function listJson(dir: string, base = ''): string[] {
  const out: string[] = [];
  for (const e of readdirSync(join(dir, base), { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) out.push(...listJson(dir, rel));
    else if (e.name.endsWith('.json')) out.push(rel);
  }
  return out;
}

export interface ValidationReport {
  files: number;
  errors: string[];
  warnings: string[];
}

export function validateData(dataDir = join(ROOT, 'data')): ValidationReport {
  const ajv = createAjv();
  const errors: string[] = [];
  const warnings: string[] = [];
  const files = listJson(dataDir);
  const docs: Record<string, any> = {};

  for (const rel of files) {
    const schema = schemaFor(rel);
    if (!schema) {
      errors.push(`${rel}: no schema mapping`);
      continue;
    }
    let doc: unknown;
    try {
      doc = readJson(join(dataDir, rel));
    } catch (e) {
      errors.push(`${rel}: invalid JSON (${(e as Error).message})`);
      continue;
    }
    const validate = ajv.getSchema(SCHEMA + schema)!;
    if (!validate(doc)) {
      for (const err of validate.errors ?? []) errors.push(`${rel}: ${err.instancePath || '/'} ${err.message}`);
    }
    docs[rel] = doc;
  }

  // ---- Cross-file integrity ----
  const sources = new Set(Object.keys(docs['sources.json']?.sources ?? {}));
  const instruments = new Set<string>((docs['universe.json']?.instruments ?? []).map((i: any) => i.id));
  const need = (rel: string, id: string) => {
    if (!sources.has(id)) errors.push(`${rel}: unknown source id "${id}"`);
  };

  for (const i of docs['universe.json']?.instruments ?? []) for (const r of i.relations ?? []) r.sourceIds.forEach((s: string) => need('universe.json', s));
  if (docs['universe.json'] && !instruments.has(docs['universe.json'].benchmarkId)) errors.push('universe.json: benchmarkId not in instruments');

  for (const [k, f] of Object.entries<any>(docs['company.json']?.listing ?? {})) {
    if (typeof f !== 'object') continue;
    f.sources.forEach((s: string) => need('company.json', s));
    if (f.valueKind === 'measured' && f.value !== null && f.sources.length === 0) errors.push(`company.json: ${k} is measured but has no source`);
  }

  const seen = new Set<string>();
  for (const ev of docs['events.json']?.events ?? []) {
    if (seen.has(ev.id)) errors.push(`events.json: duplicate id ${ev.id}`);
    seen.add(ev.id);
    ev.sourceIds.forEach((s: string) => need('events.json', s));
    for (const ins of ev.instruments) if (!instruments.has(ins)) errors.push(`events.json: ${ev.id} unknown instrument ${ins}`);
    if (ev.valueKind === 'sample') errors.push(`events.json: ${ev.id} sample events must not be stored in production data`);
  }

  for (const rel of files.filter((f) => f.startsWith('prices/'))) {
    const d = docs[rel];
    if (!d) continue;
    if (!instruments.has(d.instrumentId)) errors.push(`${rel}: unknown instrumentId ${d.instrumentId}`);
    if (d.provenance?.valueKind === 'sample') errors.push(`${rel}: sample price data must not be stored under data/prices`);
    const dates = d.bars.map((b: any) => b.date);
    if (new Set(dates).size !== dates.length) errors.push(`${rel}: duplicate bar dates`);
    for (const b of d.bars) if (b.high < b.low) errors.push(`${rel}: ${b.date} high < low`);
  }

  for (const rel of files.filter((f) => f.startsWith('metrics/'))) {
    const d = docs[rel];
    if (!d) continue;
    const ids = new Set<string>();
    for (const s of d.series ?? []) {
      if (ids.has(s.id)) errors.push(`${rel}: duplicate series id ${s.id}`);
      ids.add(s.id);
      need(`${rel} (${s.id})`, s.provenance.source);
      if (s.provenance.valueKind === 'sample' || s.points.some((p: any) => p.valueKind === 'sample'))
        errors.push(`${rel}: ${s.id} sample data must not be stored in production data`);
      const dates = s.points.map((p: any) => p.date);
      if (new Set(dates).size !== dates.length) errors.push(`${rel}: ${s.id} duplicate point dates`);
      if (dates.some((x: string, i: number) => i > 0 && x < dates[i - 1])) errors.push(`${rel}: ${s.id} points not sorted by date`);
    }
  }

  {
    const items = docs['news.json']?.items ?? [];
    const ids = new Set<string>();
    const urls = new Set<string>();
    for (const n of items) {
      if (ids.has(n.id)) errors.push(`news.json: duplicate id ${n.id}`);
      if (urls.has(n.url)) errors.push(`news.json: duplicate url ${n.url}`);
      ids.add(n.id);
      urls.add(n.url);
      if (n.id !== `anthropic-news-${n.url.split('/').pop()}`) errors.push(`news.json: id ${n.id} does not match url ${n.url}`);
    }
    // AI translations: must belong to a collected article, match its current
    // title, and keep every number of the source title.
    const titles = new Map(items.map((n: any) => [n.id, n.title]));
    const seen = new Set<string>();
    for (const t of docs['news-ja.json']?.items ?? []) {
      if (seen.has(t.id)) errors.push(`news-ja.json: duplicate id ${t.id}`);
      seen.add(t.id);
      if (!titles.has(t.id)) errors.push(`news-ja.json: ${t.id} is not in news.json`);
      else if (titles.get(t.id) !== t.sourceTitle) errors.push(`news-ja.json: ${t.id} was translated from a different title`);
      const problem = checkTranslation(t.sourceTitle, t.titleJa);
      if (problem) errors.push(`news-ja.json: ${t.id} ${problem}`);
    }
    const dated = items.map((n: any) => n.publishedAt ?? '');
    if (dated.some((d: string, i: number) => i > 0 && d > dated[i - 1])) errors.push('news.json: items not sorted newest first');
  }

  for (const b of docs['briefs/index.json']?.briefs ?? []) for (const f of b.facts) f.sourceIds.forEach((s: string) => need('briefs/index.json', s));

  if (!existsSync(join(dataDir, 'prices')) || files.every((f) => !f.startsWith('prices/'))) {
    warnings.push('data/prices: no price series collected yet (run `npm run collect` with a provider configured)');
  }
  return { files: files.length, errors, warnings };
}

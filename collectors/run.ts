/**
 * Entry point: `npm run collect [-- --task=prices,npm,pypi,snapshots,news,news-ja] [--only=ANT,NVDA] [--strict]`
 *
 * Tasks (default: all):
 *   prices  daily prices for data/universe.json via PRICE_PROVIDER → data/prices/<ID>.json
 *   npm       npm download counts (no key)                     → data/metrics/technology.json
 *   pypi      PyPI download counts via pypistats (no key)      → data/metrics/technology.json
 *   snapshots Homebrew installs (30d) + GitHub stars, one point per day
 *             (no key; GITHUB_TOKEN optional)                  → data/metrics/technology.json
 *   news      Anthropic official news (sitemap + page metadata) → data/news.json
 *   news-ja   Japanese titles for news via Claude (AI translation; skipped
 *             without ANTHROPIC_API_KEY)                      → data/news-ja.json
 *
 * Per-item failures are reported but do not fail the run (data/ is validated
 * afterwards). Pass --strict to exit non-zero on any failure.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import './env';
const _p = process;
import type { PriceProvider } from './types';
import { ProviderNotConfiguredError } from './types';
import { noneProvider } from './providers/none';
import { createAlphaVantageProvider } from './providers/alphavantage';
import { createMassiveProvider } from './providers/massive';
import { writePriceSeries } from './storage';
import { collectNpm } from './npm-downloads';
import { collectPypi } from './pypi-downloads';
import { collectSnapshots } from './snapshots';
import { collectAnthropicNews } from './anthropic-news';
import { translateNews } from './news-translate';
import type { CollectResult } from './metrics-file';

const ROOT = resolve(import.meta.dirname, '..');
const DATA = join(ROOT, 'data');

export function selectProvider(env: Record<string, string | undefined>): PriceProvider {
  switch (env.PRICE_PROVIDER ?? 'none') {
    case 'alphavantage':
      if (env.ALPHAVANTAGE_OUTPUTSIZE && !['compact', 'full'].includes(env.ALPHAVANTAGE_OUTPUTSIZE))
        throw new Error(`ALPHAVANTAGE_OUTPUTSIZE must be compact or full (got ${env.ALPHAVANTAGE_OUTPUTSIZE})`);
      return createAlphaVantageProvider(env.ALPHAVANTAGE_API_KEY, undefined, (env.ALPHAVANTAGE_OUTPUTSIZE as 'compact' | 'full') ?? 'compact');
    case 'massive':
      return createMassiveProvider(env.MASSIVE_API_KEY);
    case 'none':
      return noneProvider;
    default:
      throw new Error(`Unknown PRICE_PROVIDER: ${env.PRICE_PROVIDER}`);
  }
}

const TASKS = ['prices', 'npm', 'pypi', 'snapshots', 'news', 'news-ja'] as const;
type Task = (typeof TASKS)[number];

export function parseTasks(argv: string[]): Task[] {
  const arg = argv.find((a) => a.startsWith('--task='))?.slice(7);
  if (!arg) return [...TASKS];
  const list = arg.split(',').map((t) => t.trim()).filter(Boolean);
  for (const t of list) if (!(TASKS as readonly string[]).includes(t)) throw new Error(`Unknown task: ${t} (expected ${TASKS.join(', ')})`);
  return list as Task[];
}

/** Emit a GitHub Actions annotation when running in CI, plain log otherwise. */
function warn(msg: string) {
  console.log(_p.env.GITHUB_ACTIONS ? `::warning::${msg}` : `[collect] WARN ${msg}`);
}

async function collectPrices(): Promise<number> {
  const env = _p.env;
  const provider = selectProvider(env);
  if (!provider.isConfigured()) {
    console.log(`[collect:prices] provider "${provider.id}" is not configured — skipped. See .env.example.`);
    return 0;
  }
  let failures = 0;
  const universe = JSON.parse(readFileSync(join(DATA, 'universe.json'), 'utf8'));
  const onlyArg = _p.argv.find((a) => a.startsWith('--only='))?.slice(7);
  const only = onlyArg ? new Set(onlyArg.split(',')) : null;
  const firstTrading: string = JSON.parse(readFileSync(join(DATA, 'company.json'), 'utf8')).listing.firstTradingDate.value;
  // Keep one year before ANT's listing for peers so correlations have context.
  const from = `${Number(firstTrading.slice(0, 4)) - 1}${firstTrading.slice(4)}`;

  for (const ins of universe.instruments) {
    if (only && !only.has(ins.id)) continue;
    if (provider.unsupportedCategories?.includes(ins.primaryCategory)) {
      console.log(`[collect:prices] ${ins.id}: skipped (${ins.primaryCategory} is not covered by ${provider.name})`);
      continue;
    }
    const symbol = ins.dataSymbol ?? ins.id;
    try {
      const r = await provider.fetchDaily({ symbol, from });
      const s = writePriceSeries(DATA, {
        instrumentId: ins.id,
        dataSymbol: symbol,
        currency: r.currency,
        provenance: { ...r.provenance, retrievedAt: new Date().toISOString() },
        bars: r.bars,
      });
      console.log(`[collect:prices] ${ins.id} (${symbol}): ${r.bars.length} bars fetched, ${s.series.bars.length} stored${s.replacedSource ? ` (replaced data from previous source "${s.replacedSource}")` : ''}`);
    } catch (e) {
      if (e instanceof ProviderNotConfiguredError) throw e;
      failures++;
      warn(`prices ${ins.id} (${symbol}) failed: ${(e as Error).message}`);
    }
  }
  return failures;
}

function report(task: string, results: CollectResult[]): number {
  let failures = 0;
  for (const r of results) {
    if (r.ok) console.log(`[collect:${task}] ${r.id}: ${r.message}`);
    else {
      failures++;
      warn(`${task} ${r.id} failed: ${r.message}`);
    }
  }
  return failures;
}

const TECHNOLOGY = () => join(DATA, 'metrics', 'technology.json');

/**
 * Keyless tasks are independent: an unexpected error in one is reported as a
 * failure and never stops the others (or the validate/build/commit steps
 * after `npm run collect` in daily.yml).
 */
export async function runTask(task: string, fn: () => Promise<CollectResult[]>): Promise<number> {
  try {
    return report(task, await fn());
  } catch (e) {
    warn(`${task} failed: ${(e as Error).message}`);
    return 1;
  }
}

async function main() {
  const tasks = parseTasks(_p.argv);
  let failures = 0;
  if (tasks.includes('prices')) failures += await collectPrices();
  if (tasks.includes('npm')) failures += await runTask('npm', () => collectNpm(TECHNOLOGY()));
  if (tasks.includes('pypi')) failures += await runTask('pypi', () => collectPypi(TECHNOLOGY()));
  if (tasks.includes('news')) failures += await runTask('news', () => collectAnthropicNews(join(DATA, 'news.json')));
  if (tasks.includes('news-ja')) failures += await runTask('news-ja', () => translateNews(join(DATA, 'news.json'), join(DATA, 'news-ja.json')));
  if (tasks.includes('snapshots')) failures += await runTask('snapshots', () => collectSnapshots(TECHNOLOGY(), { githubToken: _p.env.GITHUB_TOKEN }));
  console.log(`[collect] done: ${tasks.join(', ')} · ${failures} failure(s)`);
  if (failures && _p.argv.includes('--strict')) _p.exit(1);
}

if (import.meta.url === `file://${_p.argv[1]}`) {
  main().catch((e) => {
    console.error(e);
    _p.exit(1);
  });
}

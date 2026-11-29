/**
 * Japanese titles for collected Anthropic news (AI translation, ROADMAP
 * Phase 3, first stage). Only the English title is sent to the model —
 * never article text.
 *
 * Facts (data/news.json) and AI output (data/news-ja.json) are kept in
 * separate files. Each translation records the model, the generation time
 * and the source title it was made from, and must pass a machine check
 * (every number in the source title appears in the translation) before it
 * is stored; a failed item is retried on the next run.
 *
 * Credentials are resolved by the SDK (`new Anthropic()`): an API key, an
 * auth token, Workload Identity Federation (used in GitHub Actions), or an
 * `ant auth login` profile. Without any of them the task is skipped, so the
 * rest of the collection runs as before.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { z } from 'zod';
import type { NewsFile, NewsItem, NewsJaFile, NewsJaItem } from '../src/lib/types';
import type { CollectResult } from './metrics-file';
import { checkTranslation } from './translation-check';

export { checkTranslation };

/** Decided 2026-11-28 (ROADMAP Phase 3). Override with NEWS_TRANSLATE_MODEL. */
export const DEFAULT_MODEL = 'claude-haiku-5-5';
const BATCH_SIZE = 40;
const MAX_PER_RUN = 400;

const SYSTEM = `You translate English news headlines from Anthropic's official newsroom into natural Japanese for a Japanese-language dashboard.

Rules:
- Translate each headline faithfully. Do not add, remove or infer information that is not in the headline.
- Keep product, model, company and person names in their original Latin spelling (for example: Claude, Claude Code, Anthropic, Opus, AWS).
- Keep every number exactly as written (amounts, versions, years, counts), using the same digits.
- Use a concise headline style (体言止め is fine). Do not add quotation marks or explanations.
- Return one translation per input id, using the same id.`;

export const TranslationSchema = z.object({
  translations: z.array(z.object({ id: z.string(), titleJa: z.string() })),
});

export interface Translated { id: string; titleJa: string }
export type Translator = (items: Pick<NewsItem, 'id' | 'title'>[]) => Promise<Translated[]>;

export function createAnthropicTranslator(client: Pick<Anthropic, 'messages'>, model: string): Translator {
  return async (items) => {
    const response = await client.messages.parse({
      model,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: 'low', format: zodOutputFormat(TranslationSchema) },
      messages: [{ role: 'user', content: JSON.stringify(items.map((i) => ({ id: i.id, title: i.title })), null, 1) }],
    });
    if (response.stop_reason === 'refusal') throw new Error(`model declined (${response.stop_details?.category ?? 'no category'})`);
    if (response.stop_reason === 'max_tokens') throw new Error('response truncated (max_tokens)');
    if (!response.parsed_output) throw new Error('no parsed output');
    return response.parsed_output.translations;
  };
}

type Env = Record<string, string | undefined>;
const set = (env: Env, k: string) => !!env[k]?.trim();

/**
 * Which credential the SDK will find, or null. Mirrors the SDK's sources
 * (empty values count as unset, as in the SDK). Used only to decide whether
 * to skip; the SDK itself does the authentication.
 */
export function credentialSource(env: Env, hasProfile = defaultProfileExists(env)): string | null {
  if (set(env, 'ANTHROPIC_API_KEY')) return 'api-key';
  if (set(env, 'ANTHROPIC_AUTH_TOKEN')) return 'auth-token';
  if (set(env, 'ANTHROPIC_PROFILE')) return 'profile';
  if (set(env, 'ANTHROPIC_FEDERATION_RULE_ID') && set(env, 'ANTHROPIC_ORGANIZATION_ID') && (set(env, 'ANTHROPIC_IDENTITY_TOKEN_FILE') || set(env, 'ANTHROPIC_IDENTITY_TOKEN')))
    return 'workload-identity-federation';
  return hasProfile ? 'profile' : null;
}

/** An `ant auth login` profile on disk (<config dir>/credentials/*.json). */
function defaultProfileExists(env: Env): boolean {
  const dir = env.ANTHROPIC_CONFIG_DIR?.trim() || (process.platform === 'win32' ? join(env.APPDATA ?? '', 'Anthropic') : join(homedir(), '.config', 'anthropic'));
  const creds = join(dir, 'credentials');
  try {
    return existsSync(creds) && readdirSync(creds).some((f) => f.endsWith('.json'));
  } catch {
    return false;
  }
}

export function stringifyNewsJa(file: NewsJaFile): string {
  return (
    JSON.stringify(file, null, 2).replace(
      /\{\n\s+("id": [^\n]+)\n\s+("titleJa": [^\n]+)\n\s+("sourceTitle": [^\n]+)\n\s+("model": [^\n]+)\n\s+("generatedAt": [^\n]+)\n\s+\}/g,
      '{ $1 $2 $3 $4 $5 }',
    ) + '\n'
  );
}

export async function translateNews(
  newsPath: string,
  jaPath: string,
  opts: { translator?: Translator; model?: string; now?: () => string; env?: Env; hasProfile?: boolean } = {},
): Promise<CollectResult[]> {
  const env = opts.env ?? process.env;
  const model = opts.model ?? env.NEWS_TRANSLATE_MODEL ?? DEFAULT_MODEL;
  const now = opts.now ?? (() => new Date().toISOString());

  const news: NewsFile = JSON.parse(readFileSync(newsPath, 'utf8'));
  const ja: NewsJaFile = JSON.parse(readFileSync(jaPath, 'utf8'));

  // Reconcile first, whatever happens next: keep only translations made from
  // an article's current title, in news.json order. A stale translation
  // (title changed, article removed) would fail `npm run validate` and block
  // the whole daily commit, so it is dropped even when the task is then
  // skipped or the new translation fails; that article shows its English
  // title until a translation succeeds.
  const byId = new Map(ja.items.map((i) => [i.id, i]));
  const kept = news.items.map((n) => byId.get(n.id)).filter((t, i): t is NewsJaItem => !!t && t.sourceTitle === news.items[i].title);
  const dropped = ja.items.length - kept.length;
  const write = (items: NewsJaItem[]) => {
    const next = stringifyNewsJa({ schemaVersion: 1, items });
    if (next !== readFileSync(jaPath, 'utf8')) writeFileSync(jaPath, next);
  };
  if (dropped) write(kept);
  const note = dropped ? `; ${dropped} stale translation(s) removed` : '';

  const credential = opts.translator ? 'injected' : credentialSource(env, opts.hasProfile);
  if (!credential) return [{ id: 'news-ja', ok: true, message: `skipped: no Anthropic credentials (API key, workload identity federation or ant auth login)${note}` }];
  const done = new Set(kept.map((t) => t.id));
  // Articles without a translation of their current title.
  const todo = news.items.filter((n) => !done.has(n.id)).slice(0, MAX_PER_RUN);
  if (!todo.length) return [{ id: 'news-ja', ok: true, message: `nothing to translate${note}` }];
  // Created only once credentials are known to exist.
  const translator = opts.translator ?? createAnthropicTranslator(new Anthropic(), model);

  const added: NewsJaItem[] = [];
  const results: CollectResult[] = [];
  for (let i = 0; i < todo.length; i += BATCH_SIZE) {
    const batch = todo.slice(i, i + BATCH_SIZE);
    let out: Translated[];
    try {
      out = await translator(batch.map((n) => ({ id: n.id, title: n.title })));
    } catch (e) {
      const msg = e instanceof Anthropic.APIError ? `API error ${e.status ?? ''}: ${e.message}` : (e as Error).message;
      results.push({ id: `news-ja batch ${i / BATCH_SIZE + 1}`, ok: false, message: msg });
      continue;
    }
    const outById = new Map(out.map((t) => [t.id, t.titleJa]));
    for (const n of batch) {
      const titleJa = outById.get(n.id);
      const problem = titleJa === undefined ? 'missing from response' : checkTranslation(n.title, titleJa);
      if (problem) {
        results.push({ id: n.id, ok: false, message: `not stored: ${problem}` });
        continue;
      }
      added.push({ id: n.id, titleJa: titleJa!.trim(), sourceTitle: n.title, model, generatedAt: now() });
    }
  }

  if (added.length) {
    const merged = new Map([...kept, ...added].map((t) => [t.id, t]));
    // Same order as news.json (newest first).
    write(news.items.map((n) => merged.get(n.id)).filter((x): x is NewsJaItem => !!x));
  }
  return [{ id: 'news-ja', ok: true, message: `${todo.length} to translate, ${added.length} stored (${model}, ${credential})${note}` }, ...results];
}

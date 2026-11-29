import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkTranslation, createAnthropicTranslator, credentialSource, translateNews, type Translator } from '../collectors/news-translate';
import { numbersIn } from '../collectors/translation-check';
import type { NewsJaFile } from '../src/lib/types';

const item = (slug: string, title: string, publishedAt = '2026-11-01') => ({
  id: `anthropic-news-${slug}`, source: 'anthropic-news' as const, url: `https://www.anthropic.com/news/${slug}`, title, publishedAt, retrievedAt: 't',
});

function setup(items = [item('b', 'Claude 3.5 adds 2 features'), item('a', 'Anthropic raises $13 billion', '2026-10-01')], ja: NewsJaFile['items'] = []) {
  const dir = mkdtempSync(join(tmpdir(), 'newsja-'));
  writeFileSync(join(dir, 'news.json'), JSON.stringify({ schemaVersion: 1, items, nonArticleUrls: [] }));
  writeFileSync(join(dir, 'news-ja.json'), JSON.stringify({ schemaVersion: 1, items: ja }));
  return { news: join(dir, 'news.json'), ja: join(dir, 'news-ja.json'), read: (): NewsJaFile => JSON.parse(readFileSync(join(dir, 'news-ja.json'), 'utf8')) };
}

const dict: Record<string, string> = {
  'Claude 3.5 adds 2 features': 'Claude 3.5、2つの機能を追加',
  'Anthropic raises $13 billion': 'Anthropic、13 billionドルを調達',
};
const fake: Translator = async (items) => items.map((i) => ({ id: i.id, titleJa: dict[i.title] ?? `訳:${i.title}` }));

describe('translation check', () => {
  it('requires the same numbers and a non-empty title', () => {
    expect(numbersIn('Claude 3.5 and 1,000 users in 2026')).toEqual(['3.5', '1000', '2026']);
    expect(checkTranslation('Claude 3.5 adds 2 features', 'Claude 3.5、2つの機能を追加')).toBeNull();
    expect(checkTranslation('Claude 3.5 adds 2 features', 'Claude 3.5、機能を追加')).toMatch(/numbers differ/);
    expect(checkTranslation('New features', '2026年の新機能')).toMatch(/numbers differ/);
    expect(checkTranslation('New features', '  ')).toBe('empty translation');
  });
});

describe('credentialSource', () => {
  const wif = { ANTHROPIC_FEDERATION_RULE_ID: 'fdrl_x', ANTHROPIC_ORGANIZATION_ID: 'org', ANTHROPIC_IDENTITY_TOKEN_FILE: '/tmp/jwt' };
  it('detects API key, federation and profiles; empty values count as unset', () => {
    expect(credentialSource({}, false)).toBeNull();
    expect(credentialSource({ ANTHROPIC_API_KEY: ' ' }, false)).toBeNull();
    expect(credentialSource({ ANTHROPIC_API_KEY: 'k' }, false)).toBe('api-key');
    expect(credentialSource(wif, false)).toBe('workload-identity-federation');
    expect(credentialSource({ ...wif, ANTHROPIC_IDENTITY_TOKEN_FILE: '' }, false)).toBeNull();
    expect(credentialSource({ ...wif, ANTHROPIC_IDENTITY_TOKEN_FILE: undefined, ANTHROPIC_IDENTITY_TOKEN: 'jwt' }, false)).toBe('workload-identity-federation');
    expect(credentialSource({ ANTHROPIC_ORGANIZATION_ID: 'org' }, false)).toBeNull();
    expect(credentialSource({}, true)).toBe('profile');
  });
});

describe('translateNews', () => {
  it('is skipped without credentials and never calls the API', async () => {
    const p = setup();
    const r = await translateNews(p.news, p.ja, { env: { ANTHROPIC_API_KEY: '' }, hasProfile: false });
    expect(r[0]).toMatchObject({ ok: true, message: expect.stringMatching(/^skipped: no Anthropic credentials/) });
    expect(r).toHaveLength(1);
    expect(p.read().items).toEqual([]);
  });

  it('stores checked translations in news order with model and source title; reruns are no-ops', async () => {
    const p = setup();
    const calls: string[][] = [];
    const translator: Translator = async (items) => (calls.push(items.map((i) => i.id)), fake(items));
    await translateNews(p.news, p.ja, { translator, model: 'm', now: () => '2026-11-29T00:00:00Z' });
    expect(p.read().items).toEqual([
      { id: 'anthropic-news-b', titleJa: 'Claude 3.5、2つの機能を追加', sourceTitle: 'Claude 3.5 adds 2 features', model: 'm', generatedAt: '2026-11-29T00:00:00Z' },
      { id: 'anthropic-news-a', titleJa: 'Anthropic、13 billionドルを調達', sourceTitle: 'Anthropic raises $13 billion', model: 'm', generatedAt: '2026-11-29T00:00:00Z' },
    ]);
    const before = readFileSync(p.ja, 'utf8');
    const r = await translateNews(p.news, p.ja, { translator, model: 'm' });
    expect(r[0].message).toBe('nothing to translate');
    expect(calls).toHaveLength(1);
    expect(readFileSync(p.ja, 'utf8')).toBe(before);
  });

  it('does not store translations that fail the check or are missing; they are retried next run', async () => {
    const p = setup();
    const bad: Translator = async (items) => items.filter((i) => i.id.endsWith('b')).map((i) => ({ id: i.id, titleJa: 'Claude、機能を追加' }));
    const r = await translateNews(p.news, p.ja, { translator: bad, model: 'm' });
    expect(r.filter((x) => !x.ok).map((x) => [x.id, x.message.split(':')[0]])).toEqual([
      ['anthropic-news-b', 'not stored'],
      ['anthropic-news-a', 'not stored'],
    ]);
    expect(p.read().items).toEqual([]);
    await translateNews(p.news, p.ja, { translator: fake, model: 'm' });
    expect(p.read().items).toHaveLength(2);
  });

  it('re-translates when the source title changed', async () => {
    const p = setup([item('a', 'New title 2')], [{ id: 'anthropic-news-a', titleJa: '古い', sourceTitle: 'Old title', model: 'm', generatedAt: 't' }]);
    await translateNews(p.news, p.ja, { translator: fake, model: 'm' });
    expect(p.read().items.map((i) => [i.sourceTitle, i.titleJa])).toEqual([['New title 2', '訳:New title 2']]);
  });

  it('drops stale translations even when re-translation fails or the task is skipped', async () => {
    const stale = [{ id: 'anthropic-news-a', titleJa: '古い', sourceTitle: 'Old title', model: 'm', generatedAt: 't' }];
    const gone = { id: 'anthropic-news-removed', titleJa: '削除済み', sourceTitle: 'Removed', model: 'm', generatedAt: 't' };
    const ok = { id: 'anthropic-news-b', titleJa: '最新', sourceTitle: 'Latest', model: 'm', generatedAt: 't' };
    const items = [item('b', 'Latest', '2026-11-02'), item('a', 'New title')];

    const p1 = setup(items, [...stale, gone, ok]);
    const r1 = await translateNews(p1.news, p1.ja, { translator: async () => { throw new Error('API down'); }, model: 'm' });
    expect(p1.read().items).toEqual([ok]);
    expect(r1[0].message).toMatch(/2 stale translation\(s\) removed/);

    const p2 = setup(items, [...stale, ok]);
    const r2 = await translateNews(p2.news, p2.ja, { env: {}, hasProfile: false });
    expect(r2[0].message).toMatch(/^skipped: .*1 stale translation\(s\) removed/);
    expect(p2.read().items).toEqual([ok]);

    // Nothing stale: the file is left byte-identical.
    const before = readFileSync(p2.ja, 'utf8');
    await translateNews(p2.news, p2.ja, { env: {}, hasProfile: false });
    expect(readFileSync(p2.ja, 'utf8')).toBe(before);
  });

  it('reports a failing batch without throwing', async () => {
    const p = setup();
    const r = await translateNews(p.news, p.ja, { translator: async () => { throw new Error('boom'); }, model: 'm' });
    expect(r.at(-1)).toMatchObject({ ok: false, message: 'boom' });
  });
});

describe('createAnthropicTranslator', () => {
  const client = (response: object) => {
    const sent: any[] = [];
    return { sent, client: { messages: { parse: async (params: any) => (sent.push(params), response) } } as any };
  };

  it('sends only ids and titles to the configured model with low effort and structured output', async () => {
    const c = client({ stop_reason: 'end_turn', parsed_output: { translations: [{ id: 'x', titleJa: 'ワイ' }] } });
    const out = await createAnthropicTranslator(c.client, 'claude-haiku-5-5')([{ id: 'x', title: 'Why' }]);
    expect(out).toEqual([{ id: 'x', titleJa: 'ワイ' }]);
    expect(c.sent[0].model).toBe('claude-haiku-5-5');
    expect(c.sent[0].output_config.effort).toBe('low');
    expect(c.sent[0].output_config.format).toBeTruthy();
    expect(JSON.parse(c.sent[0].messages[0].content)).toEqual([{ id: 'x', title: 'Why' }]);
  });

  it('throws on refusal, truncation or missing output', async () => {
    await expect(createAnthropicTranslator(client({ stop_reason: 'refusal', stop_details: { category: 'x' } }).client, 'm')([])).rejects.toThrow(/declined/);
    await expect(createAnthropicTranslator(client({ stop_reason: 'max_tokens' }).client, 'm')([])).rejects.toThrow(/truncated/);
    await expect(createAnthropicTranslator(client({ stop_reason: 'end_turn', parsed_output: null }).client, 'm')([])).rejects.toThrow(/no parsed output/);
  });
});

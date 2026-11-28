import { describe, expect, it } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { selectPriceModules } from '../src/lib/build-mode';
import { verifyPublicDist } from '../scripts/verify-public-dist';

const dist = (files: Record<string, string>) => {
  const d = mkdtempSync(join(tmpdir(), 'dist-'));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(join(d, rel, '..'), { recursive: true });
    writeFileSync(join(d, rel), body);
  }
  return d;
};

describe('public build', () => {
  it('drops all price modules in the public build only', () => {
    const mods = { a: { instrumentId: 'ANT' }, b: { instrumentId: 'NDX' } };
    expect(selectPriceModules(mods, true)).toEqual([]);
    expect(selectPriceModules(mods, false)).toHaveLength(2);
  });
  it('accepts a clean public dist', () => {
    expect(
      verifyPublicDist(dist({ 'index.html': '<div data-public-notice></div>', 'x.js': 'q("[data-relperf]");q("[data-rp-payload]");const o={close:function(){}}' })),
    ).toEqual([]);
  });
  it('rejects price-derived markup, payloads and price JSON', () => {
    const errs = verifyPublicDist(
      dist({
        'index.html': '<div data-public-notice></div><div data-price-derived>1</div>',
        'market/index.html': '<script data-rp-payload>{"bars":[{"date":"2001-01-02","close":1}]}</script>',
      }),
    );
    expect(errs.join('\n')).toMatch(/data-price-derived/);
    expect(errs.join('\n')).toMatch(/payload/);
    expect(errs.join('\n')).toMatch(/close price JSON/);
  });
  it('fails when the notice is missing (not a public build)', () => {
    expect(verifyPublicDist(dist({ 'index.html': '<p>hi</p>' }))).toEqual(['no public notice found — was this built with PUBLIC_BUILD=1?']);
  });
});

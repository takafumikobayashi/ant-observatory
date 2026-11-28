/**
 * Verifies that a public build (PUBLIC_BUILD=1) contains no licensed price
 * data or values derived from it. Run after `astro build`; exits 1 on failure.
 */
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Markup checks apply to HTML only: client JS may mention these names as selectors. */
const FORBIDDEN_HTML: [RegExp, string][] = [
  [/<[^>]+\sdata-price-derived[\s>=]/, 'price-derived element (data-price-derived)'],
  [/<script[^>]+data-rp-payload/, 'relative-performance payload'],
  [/<[^>]+\sdata-relperf[\s>=]/, 'relative-performance chart'],
];
/** Data checks apply to every file. */
const FORBIDDEN_ANY: [RegExp, string][] = [
  [/"bars"\s*:/, 'price bars JSON'],
  [/"close"\s*:\s*-?\d/, 'close price JSON'],
];

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : /\.(html|js|mjs|json|css)$/.test(n) ? [p] : [];
  });
}

export function verifyPublicDist(dist: string): string[] {
  if (!existsSync(dist)) return [`${dist} does not exist — run the public build first`];
  const errors: string[] = [];
  let sawNotice = false;
  for (const f of walk(dist)) {
    const text = readFileSync(f, 'utf8');
    if (text.includes('data-public-notice')) sawNotice = true;
    const rules = f.endsWith('.html') ? [...FORBIDDEN_HTML, ...FORBIDDEN_ANY] : FORBIDDEN_ANY;
    for (const [re, what] of rules) if (re.test(text)) errors.push(`${f}: contains ${what}`);
  }
  if (!sawNotice) errors.push('no public notice found — was this built with PUBLIC_BUILD=1?');
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dist = resolve(import.meta.dirname, '..', 'dist');
  const errors = verifyPublicDist(dist);
  if (errors.length) {
    for (const e of errors) console.error(`✗ ${e}`);
    console.error(`public build check failed: ${errors.length} problem(s)`);
    process.exit(1);
  }
  console.log('✓ public build contains no price data or price-derived values');
}

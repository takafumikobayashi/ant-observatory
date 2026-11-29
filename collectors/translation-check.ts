/**
 * Machine check for AI-translated titles. Dependency-free so that the data
 * validator (scripts/validation.ts) can re-run it on stored translations.
 */
/** Digit sequences ("3.5", "100", "2026") that a faithful translation must keep. */
export const numbersIn = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/,/g, ''));

/** Machine check before storing: non-empty, and no number lost or invented. */
export function checkTranslation(source: string, titleJa: string): string | null {
  const ja = titleJa.trim();
  if (!ja) return 'empty translation';
  if (ja.length > source.length * 3 + 20) return 'translation much longer than the source';
  const src = numbersIn(source).sort();
  const out = numbersIn(ja).sort();
  if (src.join(' ') !== out.join(' ')) return `numbers differ (source: ${src.join(', ') || 'none'}; translation: ${out.join(', ') || 'none'})`;
  return null;
}

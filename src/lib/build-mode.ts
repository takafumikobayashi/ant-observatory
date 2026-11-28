/**
 * Build modes.
 *
 *   npm run build         personal build: every analysis, using local data/prices
 *   npm run build:public  public build (PUBLIC_BUILD=1): licensed price data and
 *                         everything derived from it are excluded. Price charts
 *                         are left to TradingView widgets.
 *
 * Why: the analysis price provider's free plan is for personal use only
 * (docs/DATA_SOURCES.md). The public build must not contain raw prices or
 * values computed from them. `scripts/verify-public-dist.ts` checks dist/.
 */
export const isPublicBuild = process.env.PUBLIC_BUILD === '1';

/** Price modules the build may use: none in the public build. */
export function selectPriceModules<T>(modules: Record<string, T>, isPublic: boolean): T[] {
  return isPublic ? [] : Object.values(modules);
}

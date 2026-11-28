// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  // Public URL for canonical/OGP absolute URLs (custom domain in wrangler.jsonc).
  // SITE_URL (env / GitHub repository variable) overrides it, e.g. for a test domain.
  site: process.env.SITE_URL || 'https://ant-observatory.tariki-code.tokyo',
  output: 'static',
  i18n: {
    defaultLocale: 'ja',
    locales: ['ja', 'en'],
    routing: { prefixDefaultLocale: false },
  },
});

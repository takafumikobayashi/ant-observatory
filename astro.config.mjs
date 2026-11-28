// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  // Public URL used for canonical/OGP absolute URLs. Set SITE_URL (GitHub
  // repository variable) to the real domain before deploying.
  site: process.env.SITE_URL || 'https://ant-observatory.example.invalid',
  output: 'static',
  i18n: {
    defaultLocale: 'ja',
    locales: ['ja', 'en'],
    routing: { prefixDefaultLocale: false },
  },
});

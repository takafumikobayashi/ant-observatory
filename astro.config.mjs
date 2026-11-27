// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: 'https://ant-observatory.pages.dev', // placeholder; not deployed yet
  output: 'static',
  i18n: {
    defaultLocale: 'ja',
    locales: ['ja', 'en'],
    routing: { prefixDefaultLocale: false },
  },
});

import { ProviderNotConfiguredError, type PriceProvider } from '../types';

/** Default provider: performs no network access. Used when no API key is set. */
export const noneProvider: PriceProvider = {
  id: 'none',
  name: 'No provider (offline)',
  terms: { freeTier: 'n/a', rateLimit: 'n/a', redistribution: 'n/a', termsUrl: '' },
  isConfigured: () => false,
  async fetchDaily() {
    throw new ProviderNotConfiguredError('No price provider configured. Set PRICE_PROVIDER and the API key in .env (see .env.example).');
  },
};

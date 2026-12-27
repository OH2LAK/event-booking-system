'use strict';
// Countries offered in "Event setup -> Country and currency". Choosing a country suggests the native currency,
// the default language and a few extra (guest) currencies. Everything stays editable afterwards.
// lang must be one of the built-in language codes (see src/i18n.js); the extras never include the native currency.
const LIST = [
  { code: 'FI', name: 'Finland', currency: 'EUR', lang: 'fi', extras: ['USD', 'GBP', 'SEK'] },
  { code: 'SE', name: 'Sweden', currency: 'SEK', lang: 'sv', extras: ['EUR', 'NOK', 'DKK', 'USD'] },
  { code: 'NO', name: 'Norway', currency: 'NOK', lang: 'no', extras: ['EUR', 'SEK', 'DKK', 'USD'] },
  { code: 'DK', name: 'Denmark', currency: 'DKK', lang: 'da', extras: ['EUR', 'SEK', 'NOK', 'USD'] },
  { code: 'IS', name: 'Iceland', currency: 'ISK', lang: 'is', extras: ['EUR', 'USD', 'GBP', 'DKK'] },
  { code: 'EE', name: 'Estonia', currency: 'EUR', lang: 'et', extras: ['USD', 'GBP', 'SEK'] },
  { code: 'LV', name: 'Latvia', currency: 'EUR', lang: 'lv', extras: ['USD', 'GBP', 'SEK'] },
  { code: 'LT', name: 'Lithuania', currency: 'EUR', lang: 'lt', extras: ['USD', 'GBP', 'PLN'] },
  { code: 'PL', name: 'Poland', currency: 'PLN', lang: 'pl', extras: ['EUR', 'USD', 'GBP', 'CZK'] },
  { code: 'DE', name: 'Germany', currency: 'EUR', lang: 'de', extras: ['USD', 'GBP', 'CHF'] },
  { code: 'AT', name: 'Austria', currency: 'EUR', lang: 'de', extras: ['USD', 'GBP', 'CHF'] },
  { code: 'CH', name: 'Switzerland', currency: 'CHF', lang: 'de', extras: ['EUR', 'USD', 'GBP'] },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', lang: 'nl', extras: ['USD', 'GBP'] },
  { code: 'BE', name: 'Belgium', currency: 'EUR', lang: 'nl', extras: ['USD', 'GBP'] },
  { code: 'LU', name: 'Luxembourg', currency: 'EUR', lang: 'fr', extras: ['USD', 'GBP', 'CHF'] },
  { code: 'FR', name: 'France', currency: 'EUR', lang: 'fr', extras: ['USD', 'GBP', 'CHF'] },
  { code: 'ES', name: 'Spain', currency: 'EUR', lang: 'es', extras: ['USD', 'GBP'] },
  { code: 'PT', name: 'Portugal', currency: 'EUR', lang: 'pt', extras: ['USD', 'GBP'] },
  { code: 'IT', name: 'Italy', currency: 'EUR', lang: 'it', extras: ['USD', 'GBP', 'CHF'] },
  { code: 'GR', name: 'Greece', currency: 'EUR', lang: 'el', extras: ['USD', 'GBP'] },
  { code: 'IE', name: 'Ireland', currency: 'EUR', lang: 'en', extras: ['USD', 'GBP'] },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', lang: 'en', extras: ['EUR', 'USD'] },
  { code: 'CZ', name: 'Czechia', currency: 'CZK', lang: 'cs', extras: ['EUR', 'USD', 'PLN'] },
  { code: 'SK', name: 'Slovakia', currency: 'EUR', lang: 'cs', extras: ['USD', 'CZK', 'PLN'] },
  { code: 'HU', name: 'Hungary', currency: 'HUF', lang: 'hu', extras: ['EUR', 'USD'] },
  { code: 'RO', name: 'Romania', currency: 'RON', lang: 'en', extras: ['EUR', 'USD', 'HUF'] },
  { code: 'BG', name: 'Bulgaria', currency: 'EUR', lang: 'en', extras: ['USD', 'GBP', 'RON'] },
  { code: 'HR', name: 'Croatia', currency: 'EUR', lang: 'en', extras: ['USD', 'GBP', 'CHF'] },
  { code: 'SI', name: 'Slovenia', currency: 'EUR', lang: 'en', extras: ['USD', 'GBP', 'CHF'] },
  { code: 'UA', name: 'Ukraine', currency: 'UAH', lang: 'uk', extras: ['EUR', 'USD', 'PLN'] },
  { code: 'US', name: 'United States', currency: 'USD', lang: 'en', extras: ['EUR', 'GBP', 'CAD'] },
  { code: 'CA', name: 'Canada', currency: 'CAD', lang: 'en', extras: ['USD', 'EUR', 'GBP'] },
  { code: 'AU', name: 'Australia', currency: 'AUD', lang: 'en', extras: ['USD', 'EUR', 'GBP', 'NZD'] },
  { code: 'NZ', name: 'New Zealand', currency: 'NZD', lang: 'en', extras: ['AUD', 'USD', 'EUR', 'GBP'] },
  { code: 'ZA', name: 'South Africa', currency: 'ZAR', lang: 'en', extras: ['USD', 'EUR', 'GBP'] },
  { code: 'JP', name: 'Japan', currency: 'JPY', lang: 'en', extras: ['USD', 'EUR'] },
  { code: 'OTHER', name: 'Other country', currency: '', lang: '', extras: [] },
];

// Quick-select buttons for the native currency (most common first)
const QUICK_CURRENCIES = ['EUR', 'USD', 'GBP', 'SEK', 'DKK', 'NOK', 'ISK', 'PLN', 'CHF', 'CZK', 'HUF', 'RON', 'CAD', 'AUD'];

const byCode = code => LIST.find(c => c.code === String(code || '').toUpperCase()) || null;

module.exports = { LIST, QUICK_CURRENCIES, byCode };

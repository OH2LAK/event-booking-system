'use strict';
// The country list behind "Event setup -> Country and currency" must stay consistent with the rest of the app.
const C = require('../src/countries');
const I18N = require('../src/i18n');
const E = require('../src/eventConfig');
let fails = 0;
const check = (name, cond, info) => { console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' -> ' + JSON.stringify(info))); if (!cond) fails++; };

const codes = C.LIST.map(c => c.code);
check('country codes are unique', new Set(codes).size === codes.length, codes);
check('every country has a name and a 2-letter code (or OTHER)', C.LIST.every(c => c.name && (/^[A-Z]{2}$/.test(c.code) || c.code === 'OTHER')), null);
const bad = C.LIST.filter(c => c.currency && !/^[A-Z]{3}$/.test(c.currency));
check('currencies are ISO-style codes', !bad.length, bad);
const badLang = C.LIST.filter(c => c.lang && !I18N.CODES.includes(c.lang));
check('default languages are built-in languages', !badLang.length, badLang.map(c => c.code + ':' + c.lang));
const badExtras = C.LIST.filter(c => c.extras.includes(c.currency) || c.extras.length > 8 || c.extras.some(x => !/^[A-Z]{3}$/.test(x)));
check('extras exclude the native currency, at most 8, valid codes', !badExtras.length, badExtras.map(c => c.code));
check('quick currencies are valid and unique', C.QUICK_CURRENCIES.every(x => /^[A-Z]{3}$/.test(x)) && new Set(C.QUICK_CURRENCIES).size === C.QUICK_CURRENCIES.length, null);
check('quick buttons include the ones asked for', ['EUR', 'USD', 'GBP', 'SEK', 'DKK', 'NOK', 'ISK', 'PLN'].every(x => C.QUICK_CURRENCIES.includes(x)), null);
check('lookup is case-insensitive', C.byCode('fi') && C.byCode('fi').currency === 'EUR' && C.byCode('xx') === null, null);

// validation in eventConfig
const base = {}; E.FIELDS.forEach(f => { base[f.key] = f.type === 'select' ? f.options[0][0] : ''; });
const mk = o => Object.assign({}, base, { EVENT_NAME: 'X', EVENT_SHORT: 'X', ORGANIZER: 'Y', LANGUAGES: 'en', DEFAULT_LANGUAGE: 'en', CURRENCY: 'EUR', MOD_ROOMS: 'yes' }, o);
check('every setup tree group exists and every field group is in the tree', (() => {
  const T = require('../src/setupTree');
  const used = new Set(); T.leaves().forEach(l => l.items.forEach(i => i.group && used.add(i.group)));
  const groups = new Set(E.FIELDS.map(f => f.group));
  return [...groups].every(g => used.has(g)) && [...used].every(g => groups.has(g));
})(), null);
check('country is the first field', E.FIELDS[0].key === 'COUNTRY', E.FIELDS[0]);
check('country and currency share a group', E.FIELDS.filter(f => f.group === 'Country and currency').map(f => f.key).join() === 'COUNTRY,CURRENCY,CURRENCIES', null);
console.log(fails ? fails + ' FAILED' : 'country tests passed');
process.exit(fails ? 1 : 0);

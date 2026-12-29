'use strict';
// Language filter for text that other people will see. Switched on with MODERATION=1 (the hosting service sets it).
//   'block' = unambiguous: the text is refused
//   'flag'  = possibly offensive (or a real name that looks like a word): the booking is accepted, but kept off the
//             public lists until the organizer has checked it
//   null    = nothing found
// No word filter is complete; the report link (REPORT_URL) and suspending an instance cover the rest.
const { RegExpMatcher, englishDataset, englishRecommendedTransformers } = require('obscenity');
const naughty = require('naughty-words');

const enabled = () => process.env.MODERATION === '1';

// English words (as named by the obscenity dataset) that are refused; its other hits are only flagged
const BLOCK_EN = new Set(['fuck', 'cunt', 'nigger', 'fag', 'motherfucker']);
// Refused when a word starts with one of these. Prefixes, not substrings: "sovittu" or "Levitunturi" are fine.
const BLOCK_PREFIX = ['vittu', 'vitun', 'vitut', 'kyrpä', 'kyrpa', 'huora', 'runkkar', 'mulkku', 'neekeri', 'paskapää', 'paskanaama', 'kusipää', 'kuksug', 'хуйл'];
const BLOCK_WORD = new Set(['huilo', 'khuylo', 'fitta']);   // not "hora": it means "time" in Spanish and Portuguese
const FLAG_PREFIX = ['paska', 'perkele', 'kuole', 'nazi', 'natsi', 'hitler'];
// Other languages: the community list contains many everyday words and names, so it only ever flags
const listed = new Set();
for (const [lang, words] of Object.entries(naughty)) if (lang !== 'en' && Array.isArray(words)) words.forEach(w => listed.add(w.toLowerCase()));
const phrases = [...listed].filter(w => w.includes(' '));

const matcher = new RegExpMatcher({ ...englishDataset.build(), ...englishRecommendedTransformers });
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', '@': 'a', $: 's' };

// lower case words; "v i t t u" becomes one word, and digits used as letters are read as letters
function words(text) {
  const raw = String(text).normalize('NFKC').toLowerCase();
  const leet = raw.replace(/(?<=\p{L})[01345@$]+(?=\p{L})/gu, m => m.split('').map(c => LEET[c]).join(''));
  const out = [];
  let spelled = '';
  for (const w of leet.split(/[^\p{L}\p{N}]+/u)) {
    if (w.length === 1) { spelled += w; continue; }
    if (spelled.length > 2) out.push(spelled);
    spelled = '';
    if (w) out.push(w);
  }
  if (spelled.length > 2) out.push(spelled);
  return out;
}

function check(text) {
  if (!text) return null;
  const list = words(text);
  const joined = list.join(' ');
  // the English matcher reads look-alike letters as Latin, so give it Latin words only (other scripts give false hits)
  const english = matcher.getAllMatches(list.filter(w => /^[\p{Script=Latin}\p{N}@$]+$/u.test(w)).join(' ')).map(m => englishDataset.getPayloadWithPhraseMetadata(m).phraseMetadata.originalWord);
  if (english.some(w => BLOCK_EN.has(w)) || list.some(w => BLOCK_WORD.has(w) || BLOCK_PREFIX.some(p => w.startsWith(p)))) return 'block';
  if (english.length || list.some(w => listed.has(w) || FLAG_PREFIX.some(p => w.startsWith(p))) || phrases.some(p => ` ${joined} `.includes(` ${p} `))) return 'flag';
  return null;
}

// The strongest verdict for several texts
function checkAll(texts) {
  let verdict = null;
  for (const t of texts) {
    const v = check(t);
    if (v === 'block') return v;
    if (v) verdict = v;
  }
  return verdict;
}

// true if any string inside a request body would be refused (event texts, programme, advertisement ...)
function blockedIn(value, depth = 0) {
  if (typeof value === 'string') return value.length < 20000 && check(value) === 'block';
  if (!value || typeof value !== 'object' || depth > 6) return false;
  return Object.values(value).some(v => blockedIn(v, depth + 1));
}

// The "report this page" address shown on public pages, if the host has set one
const reportUrl = () => { const u = process.env.REPORT_URL || ''; return /^(https:\/\/|mailto:)/.test(u) ? u : ''; };

module.exports = { enabled, check, checkAll, blockedIn, reportUrl };

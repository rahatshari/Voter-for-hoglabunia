import test from 'node:test';
import assert from 'node:assert/strict';
import {
  levenshteinWithin,
  matchBengaliField,
  prepareBengaliQuery,
  toBengaliPhoneticText,
  toBengaliPhoneticWord,
} from './bengaliSearch';

test('toBengaliPhoneticWord collapses Kawsar spelling variants to the same phonetic key', () => {
  const variants = [
    'কাউসার',
    'কাওসার',
    'কাউছার',
    'কাওছার',
    'কওছার',
    'কউছার',
    'কৌসার',
    'কৌছার',
    'কোছার',
    'কুসার',
  ];
  const keys = new Set(variants.map(toBengaliPhoneticWord));
  assert.equal(keys.size, 1, `Expected all Kawsar variants to share one phonetic key, got: ${[...keys].join(', ')}`);
});

test('toBengaliPhoneticWord collapses common Bangladeshi sibilant, vowel, nasal, and conjunct variants', () => {
  assert.equal(toBengaliPhoneticWord('সালাম'), toBengaliPhoneticWord('ছালাম'));
  assert.equal(toBengaliPhoneticWord('শেখ'), toBengaliPhoneticWord('সেখ'));
  assert.equal(toBengaliPhoneticWord('শিকদার'), toBengaliPhoneticWord('সিকদার'));
  assert.equal(toBengaliPhoneticWord('হোসেন'), toBengaliPhoneticWord('হোসাইন'));
  assert.equal(toBengaliPhoneticWord('হোসেন'), toBengaliPhoneticWord('হুসেন'));
  assert.equal(toBengaliPhoneticWord('হোসেন'), toBengaliPhoneticWord('হোছেন'));
  assert.equal(toBengaliPhoneticWord('জসিম'), toBengaliPhoneticWord('জছিম'));
  assert.equal(toBengaliPhoneticWord('জসীম'), toBengaliPhoneticWord('জশিম'));
  assert.equal(toBengaliPhoneticWord('আব্দুল'), toBengaliPhoneticWord('আবদুল'));
  assert.equal(toBengaliPhoneticWord('খাঁন'), toBengaliPhoneticWord('খান'));
  assert.equal(toBengaliPhoneticWord('জাহাঙ্গীর'), toBengaliPhoneticWord('জাহাংগির'));
  assert.equal(toBengaliPhoneticWord('ব্যাপারী'), toBengaliPhoneticWord('বেপারী'));
  assert.equal(toBengaliPhoneticWord('খাইরুল'), toBengaliPhoneticWord('খায়রুল'));
  assert.equal(toBengaliPhoneticWord('আলী'), toBengaliPhoneticWord('আলি'));
  assert.equal(toBengaliPhoneticWord('রশীদ'), toBengaliPhoneticWord('রশিদ'));
  assert.equal(toBengaliPhoneticWord('আব্দুল্লাহ'), toBengaliPhoneticWord('আবদুল্লা'));
});

test('matchBengaliField ranks exact matches above phonetic matches and fuzzy typo matches', () => {
  const q = prepareBengaliQuery('কাউসার');

  const exactRes = matchBengaliField(q, 'মোঃ কাউসার আলী');
  const phonRes = matchBengaliField(q, 'মোঃ কাওছার শেখ');
  const phonRes2 = matchBengaliField(q, 'কওছার কাজী');

  assert.equal(exactRes.matched, true);
  assert.equal(exactRes.matchType, 'exact');

  assert.equal(phonRes.matched, true);
  assert.equal(phonRes.matchType, 'phonetic');
  assert.equal(phonRes2.matched, true);
  assert.equal(phonRes2.matchType, 'phonetic');

  assert.ok(exactRes.score > phonRes.score, 'Exact match should outrank phonetic match');
});

test('matchBengaliField handles minor spelling typos, abbreviations, word reordering, and space differences', () => {
  // Minor spelling typos (edit distance 1)
  assert.equal(matchBengaliField(prepareBengaliQuery('ফাতেমা'), 'মোসাঃ ফাতিমা বেগম').matched, true);
  assert.equal(matchBengaliField(prepareBengaliQuery('আক্তার'), 'মোসাঃ শাহিনুর আখতার').matched, true);
  assert.equal(matchBengaliField(prepareBengaliQuery('রহমান'), 'মোঃ মতিয়ার রহিমান').matched, true);
  assert.equal(matchBengaliField(prepareBengaliQuery('তারেক'), 'মোঃ তারিক ইসলাম').matched, true);

  // Prefix abbreviations (আব্দুল <-> আঃ, মোহাম্মদ <-> মোঃ)
  assert.equal(matchBengaliField(prepareBengaliQuery('আব্দুল সালাম'), 'আঃ ছালাম শেখ').matched, true);
  assert.equal(matchBengaliField(prepareBengaliQuery('মোহাম্মদ কাওছার'), 'মোঃ কাওসার শেখ').matched, true);

  // Reordered multi-word query
  assert.equal(matchBengaliField(prepareBengaliQuery('সেখ কাউসার'), 'মোঃ কাওসার শেখ').matched, true);

  // Space-insensitive compound names
  assert.equal(matchBengaliField(prepareBengaliQuery('আলআমিন'), 'মোঃ আল আমিন শিকদার').matched, true);
});

test('matchBengaliField avoids false positives between distinct Bengali names', () => {
  assert.equal(matchBengaliField(prepareBengaliQuery('হাসান'), 'মোঃ হোসেন আলী').matched, false);
  assert.equal(matchBengaliField(prepareBengaliQuery('কামাল'), 'মোঃ জামাল উদ্দিন').matched, false);
  assert.equal(matchBengaliField(prepareBengaliQuery('জলিল'), 'মোঃ খলিলুর রহমান').matched, false);
  assert.equal(matchBengaliField(prepareBengaliQuery('রহিম'), 'মোঃ করিম হাওলাদার').matched, false);
  assert.equal(matchBengaliField(prepareBengaliQuery('সালাম'), 'মোসাঃ সালমা বেগম').matched, false);
  assert.equal(matchBengaliField(prepareBengaliQuery('ফাতেমা'), 'মোসাঃ ফাহিমা বেগম').matched, false);

  // Exact-only mode disables phonetic/fuzzy matching when toggled off
  assert.equal(matchBengaliField(prepareBengaliQuery('কাউসার'), 'মোঃ কাওছার শেখ', undefined, false).matched, false);
  assert.equal(matchBengaliField(prepareBengaliQuery('কাওছার'), 'মোঃ কাওছার শেখ', undefined, false).matched, true);
});

test('levenshteinWithin computes bounded distances accurately', () => {
  assert.equal(levenshteinWithin('ফাতেমা', 'ফাতিমা', 1), 1);
  assert.equal(levenshteinWithin('ফাতেমা', 'ফাহিমা', 1), 2);
  assert.equal(levenshteinWithin('হাসান', 'হোসেন', 1), 2);
  assert.equal(toBengaliPhoneticText('মোঃ কাওছার শেখ'), 'মো কোসার সেখ');
});

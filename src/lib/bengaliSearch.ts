import { Voter } from '../types';

const BN_NFC_CLEAN = (raw: string): string =>
  raw
    .normalize('NFC')
    .replace(/য\u09BC/g, 'য়')
    .replace(/ড\u09BC/g, 'ড়')
    .replace(/ঢ\u09BC/g, 'ঢ়');

/**
 * Splits a Bengali name into clean lowercase normalized tokens.
 */
export function tokenizeBengaliName(raw: string | undefined | null): string[] {
  if (!raw) return [];
  const cleaned = BN_NFC_CLEAN(raw)
    .toLowerCase()
    .replace(/[.,:ঃ\-'"()[\]{}/\\|_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return [];
  return cleaned.split(' ').filter(Boolean);
}

/**
 * Converts a Bengali name or single word into a canonical phonetic signature so common
 * Bangladeshi voter-list spelling variations collapse to the exact same key:
 * - স / শ / ষ / ছ -> স  (কাউসার == কাউছার, ছালাম == সালাম, শেখ == সেখ, শিকদার == সিকদার)
 * - াও / াউ / ৌ / ু / ূ / ো / উ / ঊ / ও / ঔ -> ো  (কাউসার == কাওসার == কওছার == কৌছার == কউছার)
 * - ী / ি -> ি, ঈ / ই -> ই  (আলী == আলি, রশীদ == রশিদ, ইব্রাহীম == ইব্রাহিম)
 * - ৈ / াই / ায়(+ব্যঞ্জন) -> ে  (হোসাইন == হোসেন == হুসেন == হোছেন, খাইরুল == খায়রুল)
 * - ণ / ঞ -> ন, ৎ -> ত, ড় / ঢ় -> র, ঙ -> ং, ঁ removed, ্ removed, repeated letters collapsed
 */
export function toBengaliPhoneticWord(rawWord: string): string {
  if (!rawWord) return '';
  let w = BN_NFC_CLEAN(rawWord)
    .toLowerCase()
    .replace(/[.,:ঃ\-'"()[\]{}/\\|_ঁ]+/g, '')
    .trim();

  if (!w) return '';

  // Specific high-frequency Bengali orthographic forms
  w = w.replace(/মিঞা/g, 'মিয়া');
  w = w.replace(/ঙ্গ/g, 'ংগ');
  w = w.replace(/ঙ/g, 'ং');

  // Sibilants: স / শ / ষ / ছ -> স
  w = w.replace(/[শষছ]/g, 'স');

  // Nasals & dental/retroflex equivalents
  w = w.replace(/[ণঞ]/g, 'ন');
  w = w.replace(/ৎ/g, 'ত');
  w = w.replace(/[ড়ঢ়]/g, 'র');

  // Ya-phala and silent ba-phala
  w = w.replace(/্যা/g, 'ে');
  w = w.replace(/্য/g, 'ি');
  w = w.replace(/্ব/g, '');

  // Standalone য sounds like জ in Bengali names (যাকির == জাকির, যোবায়ের == জোবায়ের)
  w = w.replace(/য/g, 'জ');

  // ইয় / ওয় glide simplifications (আইয়ুব == আয়ুব, কাইয়ুম == কায়ুম, আউয়াল == আওয়াল)
  w = w.replace(/[ইঈ]য়/g, 'য়');

  // Front diphthongs before a consonant: াই / ায় / ৈ -> ে (হোসাইন == হোসেন, খাইরুল == খায়রুল, সাইফুল == সায়ফুল)
  w = w.replace(/(?:াই|ায়)(?=[ক-হড়ঢ়য়ং])/g, 'ে');
  w = w.replace(/ৈ/g, 'ে');

  // Back-rounded diphthongs & vowels: াও / াউ / ৌ / োউ / োও / াু / াো / ু / ূ / ো -> ো
  // Also standalone উ / ঊ / ও / ঔ inside words -> ো (makes কাউসার / কাওসার / কওছার / কউসার / কৌছার all -> কোসার)
  w = w.replace(/(?:াও|াউ|াো|াু|োউ|োও|ৌ|ু|ূ)/g, 'ো');
  // Convert internal standalone উ/ঊ/ও/ঔ after a consonant into ো
  w = w.replace(/(?<=[\u0995-\u09B9\u09DC-\u09DF])[উঊওঔ]/g, 'ো');
  // Normalize leading উ/ঊ/ও/ঔ to ও
  w = w.replace(/^[উঊঔ]/, 'ও');

  // High front vowels
  w = w.replace(/ী/g, 'ি');
  w = w.replace(/ঈ/g, 'ই');

  // Strip virama/hasanta so conjuncts match split spellings (আব্দুল == আবদুল, সিকদার == সিক্দার)
  w = w.replace(/্/g, '');

  // Collapse repeated adjacent characters (আব্বাস == আবাস, সাত্তার == সাতার, মোহাম্মদ == মোহামদ)
  w = w.replace(/(.)\1+/g, '$1');

  // Strip silent trailing হ on longer words (আব্দুল্লাহ == আব্দুল্লা, জিন্নাহ == জিন্না)
  if (w.length >= 4 && w.endsWith('হ')) {
    w = w.slice(0, -1);
  }

  return w;
}

export function toBengaliPhoneticText(raw: string | undefined | null): string {
  return tokenizeBengaliName(raw).map(toBengaliPhoneticWord).filter(Boolean).join(' ');
}

// Common Bangladeshi voter-list name prefix/surname abbreviation groups (in phonetic form)
const ABBREV_GROUPS: string[][] = [
  ['মো', 'মোহামদ', 'মহামদ', 'মোহামাদ', 'মহামাদ'],
  ['মোসা', 'মোসামত', 'মসামত'],
  ['আ', 'আবদোল', 'আবদোর', 'আবদোস', 'আবদো'],
  ['হাং', 'হাোলাদার', 'হোলাদার'],
];

const tokenToAbbrevGroup = new Map<string, number>();
ABBREV_GROUPS.forEach((group, idx) => {
  for (const word of group) {
    tokenToAbbrevGroup.set(word, idx);
  }
});

// Phonetically close consonant pairs allowed at word start during fuzzy edit-distance matching
const ASPIRATION_GROUPS: string[] = [
  'কখ',
  'গঘ',
  'চজঝ',
  'টঠ',
  'ডঢ',
  'তথ',
  'দধ',
  'পফ',
  'বভ',
  'অআ',
  'ইএ',
];

function areStartCharsCompatible(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  for (const grp of ASPIRATION_GROUPS) {
    if (grp.includes(a) && grp.includes(b)) return true;
  }
  return false;
}

/**
 * Bounded Levenshtein edit distance (substitution, insertion, deletion).
 * Returns maxDist + 1 early if distance exceeds maxDist.
 */
export function levenshteinWithin(a: string, b: string, maxDist: number): number {
  const lenA = a.length;
  const lenB = b.length;
  if (a === b) return 0;
  if (Math.abs(lenA - lenB) > maxDist) return maxDist + 1;
  if (lenA === 0) return lenB;
  if (lenB === 0) return lenA;

  let prev = new Array<number>(lenB + 1);
  let curr = new Array<number>(lenB + 1);
  for (let j = 0; j <= lenB; j++) prev[j] = j;

  for (let i = 1; i <= lenA; i++) {
    curr[0] = i;
    let rowMin = i;
    const chA = a[i - 1];
    for (let j = 1; j <= lenB; j++) {
      const cost = chA === b[j - 1] ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }

  return prev[lenB];
}

export type BengaliMatchType = 'exact' | 'phonetic' | 'fuzzy' | 'none';

export interface BengaliSearchMatch {
  matched: boolean;
  score: number;
  matchType: BengaliMatchType;
}

export interface PreparedBengaliQuery {
  rawNorm: string;
  rawTokens: string[];
  phonText: string;
  phonCompact: string;
  phonTokens: string[];
}

export function prepareBengaliQuery(query: string | undefined | null): PreparedBengaliQuery {
  const rawNorm = BN_NFC_CLEAN(String(query || '').trim().toLowerCase());
  const rawTokens = tokenizeBengaliName(rawNorm);
  const phonTokens = rawTokens.map(toBengaliPhoneticWord).filter(Boolean);
  const phonText = phonTokens.join(' ');
  return {
    rawNorm,
    rawTokens,
    phonText,
    phonCompact: phonTokens.join(''),
    phonTokens,
  };
}

function scorePhoneticToken(
  phonQ: string,
  phonT: string
): { score: number; type: BengaliMatchType } {
  if (!phonQ || !phonT) return { score: 0, type: 'none' };

  // Phonetic exact / prefix / substring match
  if (phonT === phonQ) return { score: 84, type: 'phonetic' };
  if (phonT.startsWith(phonQ)) return { score: 78, type: 'phonetic' };
  if (phonQ.length >= 3 && phonT.includes(phonQ)) return { score: 72, type: 'phonetic' };

  // Known Bangladeshi prefix/surname abbreviation equivalence (e.g. আঃ <-> আব্দুল, মোঃ <-> মোহাম্মদ)
  const gQ = tokenToAbbrevGroup.get(phonQ);
  const gT = tokenToAbbrevGroup.get(phonT);
  if (gQ !== undefined && gQ === gT) {
    return { score: 76, type: 'phonetic' };
  }

  // Fuzzy edit-distance matching on phonetic tokens (for minor typos like ফাতেমা/ফাতিমা, আক্তার/আখতার, রহমান/রহিমান)
  if (phonQ.length >= 3 && phonT.length >= 3) {
    if (!areStartCharsCompatible(phonQ[0], phonT[0])) {
      return { score: 0, type: 'none' };
    }

    // Keep maxDist=1 for normal names (3..7 chars) to avoid collisions like ফাতেমা vs ফাহিমা or সালাম vs সালমা;
    // allow maxDist=2 only for long words (8+ chars, e.g. কামরুজ্জামান / মোস্তাফিজুর)
    const maxDist = phonQ.length >= 8 && phonT.length >= 8 ? 2 : 1;
    const dist = levenshteinWithin(phonQ, phonT, maxDist);
    if (dist <= maxDist) {
      return { score: dist === 1 ? 64 : 52, type: 'fuzzy' };
    }

    // Prefix edit-distance <= 1 when user typed a partial longer word with a minor typo (e.g. "ফাতিম" -> "ফাতেমা")
    if (phonQ.length >= 4 && phonT.length > phonQ.length) {
      const prefixSlice = phonT.slice(0, phonQ.length);
      if (levenshteinWithin(phonQ, prefixSlice, 1) <= 1) {
        return { score: 56, type: 'fuzzy' };
      }
    }
  }

  return { score: 0, type: 'none' };
}

/**
 * Matches a prepared Bengali search query against a target name (and optional precomputed phonetic string/tokens).
 * - Multi-word queries require EVERY query word to match a word in the target (in any word order).
 * - When `smartMode` is true (default), phonetic variants and minor spelling typos match with ranked scores.
 * - When `smartMode` is false, only normalized exact substring matching is performed.
 */
export function matchBengaliField(
  query: PreparedBengaliQuery,
  targetNorm: string,
  targetPhon?: string,
  smartMode = true,
  targetPhonTokens?: string[]
): BengaliSearchMatch {
  if (!query.rawNorm) {
    return { matched: true, score: 100, matchType: 'exact' };
  }
  if (!targetNorm) {
    return { matched: false, score: 0, matchType: 'none' };
  }

  // Fast-path 1: direct normalized phrase substring match
  if (targetNorm.includes(query.rawNorm)) {
    const isExactStart = targetNorm.startsWith(query.rawNorm);
    return {
      matched: true,
      score: isExactStart ? 100 : 95,
      matchType: 'exact',
    };
  }

  if (!smartMode) {
    return { matched: false, score: 0, matchType: 'none' };
  }

  const effectiveTargetPhon = targetPhon ?? toBengaliPhoneticText(targetNorm);
  if (!effectiveTargetPhon) {
    return { matched: false, score: 0, matchType: 'none' };
  }

  // Fast-path 2: full phonetic phrase substring match (e.g. "কাওছার সেখ" in "মোঃ কাওসার শেখ")
  if (query.phonText && query.phonText.length >= 2 && effectiveTargetPhon.includes(query.phonText)) {
    return {
      matched: true,
      score: 85,
      matchType: 'phonetic',
    };
  }

  // Fast-path 3: space-insensitive phonetic match (e.g. "আলআমিন" <-> "আল আমিন")
  if (query.phonCompact.length >= 3) {
    const compactT = effectiveTargetPhon.indexOf(' ') >= 0
      ? effectiveTargetPhon.replace(/ /g, '')
      : effectiveTargetPhon;
    if (compactT.includes(query.phonCompact)) {
      return {
        matched: true,
        score: 80,
        matchType: 'phonetic',
      };
    }
  }

  // Token-by-token AND matching on phonetic tokens (supports word reordering + phonetic + typo tolerance)
  const phonTokensT = targetPhonTokens ?? effectiveTargetPhon.split(' ');
  if (phonTokensT.length === 0 || query.phonTokens.length === 0) {
    return { matched: false, score: 0, matchType: 'none' };
  }

  let totalScore = 0;
  let worstType: BengaliMatchType = 'exact';
  const typeRank: Record<BengaliMatchType, number> = {
    exact: 3,
    phonetic: 2,
    fuzzy: 1,
    none: 0,
  };

  for (let qi = 0; qi < query.phonTokens.length; qi++) {
    const rawQ = query.rawTokens[qi];
    const phonQ = query.phonTokens[qi];
    let bestScore = 0;
    let bestType: BengaliMatchType = 'none';

    for (let ti = 0; ti < phonTokensT.length; ti++) {
      const phonT = phonTokensT[ti];
      const res = scorePhoneticToken(phonQ, phonT);
      if (res.score > bestScore) {
        bestScore = res.score;
        bestType = res.type;
        if (bestScore >= 84) break;
      }
    }

    // Boost token to exact if raw token also directly appears in targetNorm
    if (bestScore > 0 && rawQ && targetNorm.includes(rawQ)) {
      bestScore = Math.max(bestScore, 90);
      bestType = 'exact';
    }

    if (bestScore === 0) {
      return { matched: false, score: 0, matchType: 'none' };
    }

    totalScore += bestScore;
    if (typeRank[bestType] < typeRank[worstType]) {
      worstType = bestType;
    }
  }

  return {
    matched: true,
    score: Math.round(totalScore / query.phonTokens.length),
    matchType: worstType,
  };
}

/**
 * Convenience helper to match a voter's precomputed or raw field against a prepared query.
 */
export function matchVoterField(
  voter: Voter,
  field: 'name' | 'father' | 'mother',
  query: PreparedBengaliQuery,
  smartMode = true
): BengaliSearchMatch {
  if (!query.rawNorm) {
    return { matched: true, score: 100, matchType: 'exact' };
  }

  if (field === 'name') {
    const norm = voter._normName ?? BN_NFC_CLEAN((voter.name || '').toLowerCase());
    return matchBengaliField(query, norm, voter._phonName, smartMode, voter._phonNameTokens);
  }
  if (field === 'father') {
    const norm = voter._normFather ?? BN_NFC_CLEAN((voter.fatherName || '').toLowerCase());
    return matchBengaliField(query, norm, voter._phonFather, smartMode, voter._phonFatherTokens);
  }
  const norm = voter._normMother ?? BN_NFC_CLEAN((voter.motherName || '').toLowerCase());
  return matchBengaliField(query, norm, voter._phonMother, smartMode, voter._phonMotherTokens);
}

import { CandidateProfile, Voter } from '../types';

export interface VillageWardEntry {
  folderId: string;
  canonicalName: string;
  wardNo: string;
  voterAreaCode: string;
  aliases: string[];
}

/**
 * Official ward defaults for all 10 villages of 10 No. Hoglabunia Union
 * (Morelganj Upazila, Bagerhat) matched to Bangladesh EC Voter Area Codes.
 */
export const DEFAULT_VILLAGE_WARD_ENTRIES: VillageWardEntry[] = [
  {
    folderId: 'guabariya',
    canonicalName: 'গুয়াবাড়িয়া',
    wardNo: '০১',
    voterAreaCode: '010976',
    aliases: ['গুয়াবাড়িয়া', 'গুয়াবাড়িয়া', 'গুয়াবাড়ীয়া', 'গুয়াবাড়ীয়া', 'গোয়াবাড়ীয়া', 'গোয়াবাড়িয়া', 'guabariya'],
  },
  {
    folderId: 'kalikabari',
    canonicalName: 'কালিকা বাড়ি',
    wardNo: '০২',
    voterAreaCode: '010977',
    aliases: ['কালিকা বাড়ি', 'কালিকা বাড়ি', 'কালিকাবাড়ি', 'কালিকাবাড়ী', 'কালিকাবাড়ি', 'কালিকাবাড়ী', 'kalikabari'],
  },
  {
    folderId: 'godara',
    canonicalName: 'গোদাড়া',
    wardNo: '০৩',
    voterAreaCode: '010978',
    aliases: ['গোদাড়া', 'গোদাড়া', 'গোদড়া', 'godara'],
  },
  {
    folderId: 'borobadura',
    canonicalName: 'বড়বাদুরা',
    wardNo: '০৩',
    voterAreaCode: '010979',
    aliases: ['বড়বাদুরা', 'বড়বাদুরা', 'বড় বাদুরা', 'বড় বাদুরা', 'borobadura'],
  },
  {
    folderId: 'hoglabuniya',
    canonicalName: 'হোগলা বুনিয়া',
    wardNo: '০৪',
    voterAreaCode: '010980',
    aliases: ['হোগলা বুনিয়া', 'হোগলা বুনিয়া', 'হোগলাবুনিয়া', 'হোগলাবুনিয়া', 'hoglabuniya'],
  },
  {
    folderId: 'charhoglabuniya',
    canonicalName: 'চরহোগলাবুনিয়া',
    wardNo: '০৫',
    voterAreaCode: '010981',
    aliases: ['চরহোগলাবুনিয়া', 'চরহোগলাবুনিয়া', 'চর হোগলাবুনিয়া', 'চর হোগলাবুনিয়া', 'চরহোগলা বুনিয়া', 'charhoglabuniya'],
  },
  {
    folderId: 'cotobadura',
    canonicalName: 'ছোট বাদুরা',
    wardNo: '০৬',
    voterAreaCode: '010982',
    aliases: ['ছোট বাদুরা', 'ছোটবাদুরা', 'cotobadura', 'chotobadura'],
  },
  {
    folderId: 'pathamara',
    canonicalName: 'পাঠামারা',
    wardNo: '০৭',
    voterAreaCode: '010983',
    aliases: ['পাঠামারা', 'পাঠা মারা', 'পাঠামার', 'pathamara'],
  },
  {
    folderId: 'village_3',
    canonicalName: 'বদনীভাঙ্গা',
    wardNo: '০৮',
    voterAreaCode: '010984',
    aliases: ['বদনীভাঙ্গা', 'বদনীভাংগা', 'বদনী ভাঙ্গা', 'বদনী ভাংগা', 'বদনীভঙ্গ', 'badanibhanga', 'village_3'],
  },
  {
    folderId: 'sankibhanga',
    canonicalName: 'সানকি ভাঙ্গা',
    wardNo: '০৯',
    voterAreaCode: '010985',
    aliases: ['সানকি ভাঙ্গা', 'সানকি ভাংগা', 'সানকিভাঙ্গা', 'সানকিভাংগা', 'sankibhanga'],
  },
];

const BN_DIGIT_TO_EN: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
};

function toEnglishDigits(raw: string): string {
  return raw.replace(/[০-৯]/g, (ch) => BN_DIGIT_TO_EN[ch] || ch);
}

function normalizeVillageLookupKey(raw: string | undefined | null): string {
  if (!raw) return '';
  return raw
    .normalize('NFC')
    .replace(/য\u09BC/g, 'য়')
    .replace(/ড\u09BC/g, 'ড়')
    .replace(/ঢ\u09BC/g, 'ঢ়')
    .toLowerCase()
    .replace(/ী/g, 'ি')
    .replace(/ূ/g, 'ু')
    .replace(/ঙ/g, 'ং')
    .replace(/ঙ্গ/g, 'ংগ')
    .replace(/[\s,._\-/]+/g, '')
    .trim();
}

const nameToWardMap = new Map<string, string>();
const codeToWardMap = new Map<string, string>();

for (const entry of DEFAULT_VILLAGE_WARD_ENTRIES) {
  codeToWardMap.set(entry.voterAreaCode, entry.wardNo);
  nameToWardMap.set(normalizeVillageLookupKey(entry.folderId), entry.wardNo);
  nameToWardMap.set(normalizeVillageLookupKey(entry.canonicalName), entry.wardNo);
  for (const alias of entry.aliases) {
    nameToWardMap.set(normalizeVillageLookupKey(alias), entry.wardNo);
  }
}

/**
 * Registers or overrides a village -> ward mapping at runtime (e.g. from villages/<id>/info.json).
 */
export function registerVillageWard(villageName: string, wardNo: string): void {
  const key = normalizeVillageLookupKey(villageName);
  const cleanWard = String(wardNo || '').trim();
  if (key && cleanWard) {
    nameToWardMap.set(key, cleanWard);
  }
}

/**
 * Looks up the default Bengali ward number ("০১".."০৯") for a given village name or EC voter ID.
 */
export function getDefaultWardForVillage(
  villageName?: string | null,
  voterId?: string | null
): string | null {
  const key = normalizeVillageLookupKey(villageName);
  if (key) {
    const exact = nameToWardMap.get(key);
    if (exact) return exact;
  }

  if (voterId) {
    const digits = toEnglishDigits(voterId).replace(/[^0-9]/g, '');
    if (digits.length >= 6) {
      const code = digits.slice(0, 6);
      const fromCode = codeToWardMap.get(code);
      if (fromCode) return fromCode;
    }
  }

  return null;
}

/**
 * Resolves the effective ward number for a voter:
 * 1. Explicit voter.wardNo (if manually customized or loaded from village info.json)
 * 2. Automatic village / EC voter-area-code ward lookup
 * 3. Candidate template fallback wardNo
 */
export function resolveVoterWardNo(
  voter?: Pick<Voter, 'wardNo' | 'villageName' | 'voterId'> | null,
  fallbackWardNo?: string | null
): string {
  const explicitWard = String(voter?.wardNo || '').trim();
  if (explicitWard) return explicitWard;

  const autoWard = getDefaultWardForVillage(voter?.villageName, voter?.voterId);
  if (autoWard) return autoWard;

  const fallback = String(fallbackWardNo || '').trim();
  return fallback || '-';
}

const WARD_ONLY_FOOTER_RE = /^ওয়ার্ড(\s*নং)?\s*[:ঃ-]?\s*[০-৯0-9]+$/u;

/**
 * Returns a voter-scoped CandidateProfile where wardNo, voterArea, and any ward-only
 * footer text automatically reflect the voter's village ward.
 */
export function resolveSlipConfigForVoter(
  voter: Voter | null | undefined,
  config: CandidateProfile
): CandidateProfile {
  const resolvedWard = resolveVoterWardNo(voter, config.wardNo);
  const resolvedArea = String(voter?.villageName || '').trim() || config.voterArea;

  let resolvedFooterRight = config.footerRightText;
  if (resolvedFooterRight && WARD_ONLY_FOOTER_RE.test(resolvedFooterRight.trim()) && resolvedWard !== '-') {
    resolvedFooterRight = `ওয়ার্ড নং: ${resolvedWard}`;
  }

  return {
    ...config,
    wardNo: resolvedWard,
    voterArea: resolvedArea,
    footerRightText: resolvedFooterRight,
  };
}

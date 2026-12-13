import { Voter } from '../types';

/**
 * RFC-4180 compliant CSV parser supporting UTF-8 BOM, quoted fields with commas,
 * escaped double quotes (""), and CRLF/LF line endings.
 */
export function parseCsvRows(text: string): string[][] {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(field);
        field = '';
      } else if (ch === '\n') {
        row.push(field);
        if (row.some((c) => c.trim() !== '')) {
          rows.push(row);
        }
        row = [];
        field = '';
      } else if (ch === '\r') {
        // ignore CR in CRLF
      } else {
        field += ch;
      }
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) {
      rows.push(row);
    }
  }

  return rows;
}

/**
 * Repairs common Bangladesh EC voter-list PDF / Bijoy-to-Unicode extraction
 * artifacts (null bytes, C1 control glyph codes, and broken Nikosh ligatures).
 */
export function sanitizeBengaliPdfText(raw: string | undefined): string {
  return String(raw || '')
    .replace(/\uFEFF/g, '')
    // Null byte occasionally replaces visarga (ঃ) after মোসা in EC PDFs
    .replace(/মোসা\u0000/g, 'মোসাঃ')
    .replace(/\u0000/g, '')
    .replace(/\r?\n/g, ' ')
    // Bijoy/PDF glyph U+007F (DEL) ligature artifacts
    .replace(/ে\u007Fছ/g, 'চ্ছে')
    .replace(/এ\u007Fক/g, 'এছহাক')
    // Bijoy/PDF glyph U+0082 represents ঙ্ (e.g. জাহাঙ্গীর)
    .replace(/\u0082গ/g, 'ঙ্গ')
    .replace(/\u0082/g, 'ঙ্')
    // Bijoy/PDF glyph U+008C represents ঞ্ before palatal consonants and ন্ before others
    .replace(/\u008C([চছজঝ])/g, 'ঞ্$1')
    .replace(/\u008C([টঠডঢতথদধনপফবভমযরলশষসহ])/g, 'ন্$1')
    // Bijoy/PDF glyph U+008E before ফ represents conjunct ফ্ফ (e.g. মুজাফ্ফর, গফ্ফার)
    .replace(/\u008Eফ/g, 'ফ্ফ')
    // Bijoy/PDF glyph U+008F represents ব্ব in মহব্বত and ব elsewhere (আকবর, আবু বকর)
    .replace(/ব\u008Fত/g, 'ব্বত')
    .replace(/\u008F/g, 'ব')
    // Bijoy/PDF glyph U+0097 before স represents conjunct স্স (e.g. তাবাস্সুম)
    .replace(/\u0097স/g, 'স্স')
    // Bijoy/PDF glyph U+0098 represents হে in মেহেদী, ঞ্ before জ (মঞ্জু), and হ্ elsewhere (শাহ্, সাইফুল্লাহ্)
    .replace(/মে\u0098দী/g, 'মেহেদী')
    .replace(/\u0098জ/g, 'ঞ্জ')
    .replace(/\u0098/g, 'হ্')
    // Broken CMap glyphs across Nikosh/SolaimanLipi EC PDFs
    .replace(/মৃ\u00A1(\s)/g, 'মৃত$1')
    .replace(/\u00A1/g, 'ৎ')
    .replace(/\u00A2/g, 'ন')
    .replace(/\u00E0/g, 'গ্ধ')
    .replace(/\u00E1/g, 'গ্ন')
    .replace(/\u010E/g, 'র্ত')
    .replace(/\u011C/g, 'ধ')
    .replace(/\u017C/g, 'হ্য')
    .replace(/\u019C/g, 'স্ত')
    // Stray Latin OCR/Bijoy artifact inside Bengali surname
    .replace(/সিyদার/g, 'সিকদার')
    // Strip any remaining non-printable C0/C1 control characters
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .normalize('NFC')
    .replace(/য\u09BC/g, 'য়')
    .replace(/ড\u09BC/g, 'ড়')
    .replace(/ঢ\u09BC/g, 'ঢ়')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanCellValue(raw: string | undefined): string {
  const trimmed = sanitizeBengaliPdfText(raw);
  if (trimmed === '-' || trimmed === '—' || trimmed === '–') {
    return '';
  }
  return trimmed;
}

function normalizeAddressSegmentKey(segment: string): string {
  return segment
    .normalize('NFC')
    .replace(/ড\u09BC/g, 'ড়')
    .replace(/ঢ\u09BC/g, 'ঢ়')
    .replace(/য\u09BC/g, 'য়')
    .replace(/ী/g, 'ি')
    .replace(/ূ/g, 'ু')
    .replace(/\s+/g, '')
    .toLowerCase();
}

export function cleanAddressValue(raw: string | undefined): string {
  const base = cleanCellValue(raw);
  if (!base) return '';

  // Remove stray PDF page footer text appended to the last voter's address
  const withoutFooter = base
    .replace(/(?:\s+[০-৯0-9]+)?\s*রেজিস্ট[্রেে]?শন\s*অফিসার.*$/u, '')
    .trim();

  const rawParts = withoutFooter
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  // Drop meaningless leading placeholders (".", "+", "-", "*", "-*", "০", "০০", etc.) while keeping real house numbers ("২১১", "০৫", "৩৪৭/০২")
  let startIdx = 0;
  while (
    startIdx < rawParts.length &&
    /^[.,+\-*/_\\:\s০0]+$/.test(rawParts[startIdx])
  ) {
    startIdx++;
  }

  // Collapse consecutive near-duplicate village segments (e.g. "কালিকাবাড়ী, কালিকাবাড়ি")
  const dedupedParts: string[] = [];
  let prevKey = '';
  for (let i = startIdx; i < rawParts.length; i++) {
    const part = rawParts[i].replace(/^[.,+\-*\s]+|[.,+\-*\s]+$/g, '').trim();
    if (!part) continue;
    const key = normalizeAddressSegmentKey(part);
    if (key && key === prevKey) continue;
    dedupedParts.push(part);
    prevKey = key;
  }

  return dedupedParts.join(', ').replace(/\s+/g, ' ').trim();
}

const BN_TO_EN_DIGITS: Record<string, string> = {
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

const EN_TO_BN_DIGITS: Record<string, string> = {
  '0': '০',
  '1': '১',
  '2': '২',
  '3': '৩',
  '4': '৪',
  '5': '৫',
  '6': '৬',
  '7': '৭',
  '8': '৮',
  '9': '৯',
};

export function parseSerialNumber(serial: string | undefined): number {
  const digits = String(serial || '')
    .replace(/[০-৯]/g, (ch) => BN_TO_EN_DIGITS[ch] || ch)
    .replace(/[^0-9]/g, '');
  if (!digits) return NaN;
  const parsed = parseInt(digits, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : NaN;
}

export function formatBengaliSerial(num: number, padLength = 3): string {
  const padded = String(num).padStart(Math.max(1, padLength), '0');
  return padded.replace(/[0-9]/g, (ch) => EN_TO_BN_DIGITS[ch] || ch);
}

const CROSS_ONLY_RE = /^[×✕✖✗✘Xx*\-—–\s]+$/;
const EXPLICIT_MIGRATED_RE = /মাইগ্রেট|মাইগ্রেটেড|কর্তন|কর্তিত|ক্রস|বাতিল/u;

export interface ConvertVoterCsvOptions {
  villageName: string;
  gender: 'পুরুষ' | 'মহিলা';
  /**
   * When true (default), missing serial numbers between 1..maxSerial
   * (skipped by EC PDF-to-CSV converters when a voter box has a cross mark)
   * are restored as migrated voter records so counts match the official list.
   */
  fillMissingSerialsAsMigrated?: boolean;
}

/**
 * Converts Bangladesh EC voter list CSV text into the app's canonical Voter[] schema.
 * Supports header-based column mapping with positional fallback:
 * ক্রমিক নং | ভোটার নং | নাম | পিতা | মাতা | পেশা | জন্ম তারিখ | ঠিকানা | পৃষ্ঠা নং
 */
export function convertVoterCsvToRecords(
  csvText: string,
  options: ConvertVoterCsvOptions
): Voter[] {
  const rows = parseCsvRows(csvText);
  if (rows.length <= 1) return [];

  const header = rows[0].map((h) => h.trim());
  const findCol = (keywords: string[], fallbackIndex: number): number => {
    const idx = header.findIndex((h) => keywords.some((kw) => h.includes(kw)));
    return idx >= 0 ? idx : fallbackIndex;
  };

  const serialIdx = findCol(['ক্রমিক'], 0);
  const voterIdIdx = findCol(['ভোটার'], 1);
  const nameIdx = findCol(['নাম'], 2);
  const fatherIdx = findCol(['পিতা', 'স্বামী'], 3);
  const motherIdx = findCol(['মাতা'], 4);
  const profIdx = findCol(['পেশা'], 5);
  const dobIdx = findCol(['জন্ম'], 6);
  const addrIdx = findCol(['ঠিকানা'], 7);

  const rawEntries: { serialNum: number; order: number; voter: Voter }[] = [];
  const presentSerials = new Set<number>();
  let maxSerial = 0;
  let detectedPadLength = 3;

  for (let i = 1; i < rows.length; i++) {
    const cols = rows[i];
    const serialNo = cleanCellValue(cols[serialIdx]);
    const rawVoterId = cleanCellValue(cols[voterIdIdx]);
    const rawName = cleanCellValue(cols[nameIdx]);
    const rawFather = cleanCellValue(cols[fatherIdx]);
    const rawMother = cleanCellValue(cols[motherIdx]);
    const rawProf = cleanCellValue(cols[profIdx]);
    const rawDob = cleanCellValue(cols[dobIdx]);
    const rawAddr = cleanAddressValue(cols[addrIdx]);

    if (!serialNo && !rawName && !rawVoterId) continue;

    const serialNum = parseSerialNumber(serialNo);
    if (!Number.isNaN(serialNum)) {
      presentSerials.add(serialNum);
      if (serialNum > maxSerial) maxSerial = serialNum;
      const serialDigitCount = serialNo.replace(/[^০-৯0-9]/g, '').length;
      if (serialDigitCount > detectedPadLength) {
        detectedPadLength = serialDigitCount;
      }
    }

    const isCrossedOrMigrated =
      EXPLICIT_MIGRATED_RE.test(rawName) ||
      (rawName !== '' && CROSS_ONLY_RE.test(rawName)) ||
      (rawVoterId !== '' && CROSS_ONLY_RE.test(rawVoterId) && !rawFather && !rawMother) ||
      (!rawVoterId && !rawFather && !rawMother && !rawDob && (!rawName || CROSS_ONLY_RE.test(rawName)));

    if (isCrossedOrMigrated) {
      const normalizedName =
        rawName && !CROSS_ONLY_RE.test(rawName) ? rawName : 'মাইগ্রেট হয়েছে';
      rawEntries.push({
        serialNum,
        order: i,
        voter: {
          serialNo,
          name: normalizedName,
          gender: options.gender,
          dob: '',
          fatherName: '',
          motherName: '',
          profession: '',
          voterId: '',
          address: '',
          villageName: options.villageName,
          remarks: 'ক্রস চিহ্নিত (মাইগ্রেট/কর্তিত)',
        },
      });
      continue;
    }

    rawEntries.push({
      serialNum,
      order: i,
      voter: {
        serialNo,
        name: rawName,
        gender: options.gender,
        dob: rawDob,
        fatherName: rawFather,
        motherName: rawMother,
        profession: rawProf,
        voterId: rawVoterId,
        address: rawAddr,
        villageName: options.villageName,
      },
    });
  }

  const shouldFillMissing = options.fillMissingSerialsAsMigrated !== false;
  if (shouldFillMissing && maxSerial > 0 && maxSerial <= 50000) {
    for (let s = 1; s <= maxSerial; s++) {
      if (!presentSerials.has(s)) {
        rawEntries.push({
          serialNum: s,
          order: rows.length + s,
          voter: {
            serialNo: formatBengaliSerial(s, detectedPadLength),
            name: 'মাইগ্রেট হয়েছে',
            gender: options.gender,
            dob: '',
            fatherName: '',
            motherName: '',
            profession: '',
            voterId: '',
            address: '',
            villageName: options.villageName,
            remarks: 'ক্রস চিহ্নিত (মাইগ্রেট/কর্তিত)',
          },
        });
      }
    }

    rawEntries.sort((a, b) => {
      const aValid = !Number.isNaN(a.serialNum);
      const bValid = !Number.isNaN(b.serialNum);
      if (aValid && bValid && a.serialNum !== b.serialNum) {
        return a.serialNum - b.serialNum;
      }
      return a.order - b.order;
    });
  }

  return rawEntries.map((entry) => entry.voter);
}

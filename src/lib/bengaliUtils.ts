import { Voter } from '../types';
import { getDefaultWardForVillage } from './villageWardMap';
import { toBengaliPhoneticText } from './bengaliSearch';

export function normalizeBengaliText(str: string | undefined | null): string {
  if (!str) return '';
  return str
    .normalize('NFC')
    .replace(/য\u09BC/g, 'য়')
    .replace(/ড\u09BC/g, 'ড়')
    .replace(/ঢ\u09BC/g, 'ঢ়');
}

export function convertToEnglishNumbers(str: string | number | undefined | null): string {
  if (str === undefined || str === null) return '';
  const numMap: Record<string, string> = {
    '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4',
    '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9'
  };
  return String(str).replace(/[০-৯]/g, match => numMap[match] || match);
}

export function convertToBengaliNumbers(str: string | number | undefined | null): string {
  if (str === undefined || str === null) return '';
  const numMap: Record<string, string> = {
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
    '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯'
  };
  return String(str).replace(/[0-9]/g, match => numMap[match] || match);
}

export function formatDobInput(input: string): string {
  const bengaliInput = convertToBengaliNumbers(input);
  const cleaned = bengaliInput.replace(/[^০-৯]/g, '');
  let formatted = '';

  if (cleaned.length > 0) formatted += cleaned.substring(0, 2);
  if (cleaned.length > 2) formatted += '/' + cleaned.substring(2, 4);
  if (cleaned.length > 4) formatted += '/' + cleaned.substring(4, 8);

  return formatted;
}

export function calculateAge(dobStr: string | undefined | null): string {
  if (!dobStr || dobStr === '-') return '';
  const engDob = convertToEnglishNumbers(dobStr);
  const parts = engDob.split('/');
  if (parts.length !== 3) return '';

  const day = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10);
  const year = parseInt(parts[2], 10);

  if (isNaN(day) || isNaN(month) || isNaN(year)) return '';

  const birthDate = new Date(year, month - 1, day);
  const today = new Date();
  let age = today.getFullYear() - birthDate.getFullYear();
  const m = today.getMonth() - birthDate.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birthDate.getDate())) {
    age--;
  }
  if (isNaN(age) || age < 0) return '';
  return `(বয়স: ${convertToBengaliNumbers(age)} বছর)`;
}

export function isMigrated(voter: Voter): boolean {
  if (!voter) return false;
  if (voter._isMigrated !== undefined) return voter._isMigrated;

  const name = String(voter.name || '').trim().toLowerCase();
  if (
    name.includes('মাইগ্রেট') ||
    name.includes('মাইগ্রেটেড') ||
    name.includes('কর্তন') ||
    name.includes('কর্তিত') ||
    name.includes('ক্রস') ||
    /^[×✕✖✗✘x*]+$/i.test(name)
  ) {
    return true;
  }

  const remarks = String(voter.remarks || '').toLowerCase();
  if (
    remarks.includes('মাইগ্রেট') ||
    remarks.includes('মাইগ্রেটেড') ||
    remarks.includes('কর্তন') ||
    remarks.includes('কর্তিত') ||
    remarks.includes('ক্রস')
  ) {
    return true;
  }

  const text = (
    name + ' ' +
    (voter.fatherName || '') + ' ' +
    (voter.address || '') + ' ' +
    (voter.profession || '') + ' ' +
    remarks
  ).toLowerCase();

  return (
    text.includes('মাইগ্রেট') ||
    text.includes('মাইগ্রেটেড') ||
    text.includes('কর্তিত') ||
    text.includes('কর্তন')
  );
}

export function prepareVoter(voter: Voter, villageFallback = ''): Voter {
  const villageName = voter.villageName || villageFallback;
  const resolvedWardNo =
    voter.wardNo || getDefaultWardForVillage(villageName, voter.voterId) || undefined;

  if (voter._prepared) {
    const needsWard = Boolean(resolvedWardNo && voter.wardNo !== resolvedWardNo);
    const needsPhon = voter._phonName === undefined;
    if (!needsWard && !needsPhon) {
      return voter;
    }
    const phonName = voter._phonName ?? toBengaliPhoneticText(voter._normName || voter.name || '');
    const phonFather = voter._phonFather ?? toBengaliPhoneticText(voter._normFather || voter.fatherName || '');
    const phonMother = voter._phonMother ?? toBengaliPhoneticText(voter._normMother || voter.motherName || '');
    return {
      ...voter,
      ...(needsWard ? { wardNo: resolvedWardNo } : {}),
      _phonName: phonName,
      _phonFather: phonFather,
      _phonMother: phonMother,
      _phonNameTokens: phonName ? phonName.split(' ') : [],
      _phonFatherTokens: phonFather ? phonFather.split(' ') : [],
      _phonMotherTokens: phonMother ? phonMother.split(' ') : [],
    };
  }

  const migrated = isMigrated(voter);

  const rawDisplayName = voter.name || (migrated ? 'মাইগ্রেট হয়েছে' : '');
  const normName = normalizeBengaliText(rawDisplayName.toLowerCase());
  const normFather = normalizeBengaliText((voter.fatherName || '').toLowerCase());
  const normMother = normalizeBengaliText((voter.motherName || '').toLowerCase());
  const phonName = toBengaliPhoneticText(normName);
  const phonFather = toBengaliPhoneticText(normFather);
  const phonMother = toBengaliPhoneticText(normMother);
  const normDob = convertToEnglishNumbers(voter.dob || '');
  const normSerial = convertToEnglishNumbers(voter.serialNo || '');
  const age = calculateAge(voter.dob);
  const profession = (voter.profession || '').trim();
  const gender = (voter.gender || 'পুরুষ').trim();

  return {
    ...voter,
    villageName,
    wardNo: resolvedWardNo,
    _isMigrated: migrated,
    _normName: normName,
    _normFather: normFather,
    _normMother: normMother,
    _phonName: phonName,
    _phonFather: phonFather,
    _phonMother: phonMother,
    _phonNameTokens: phonName ? phonName.split(' ') : [],
    _phonFatherTokens: phonFather ? phonFather.split(' ') : [],
    _phonMotherTokens: phonMother ? phonMother.split(' ') : [],
    _normDob: normDob,
    _normSerial: normSerial,
    _age: age,
    _profession: profession,
    _gender: gender,
    _prepared: true,
  };
}

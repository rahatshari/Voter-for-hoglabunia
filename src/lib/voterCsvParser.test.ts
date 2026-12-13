import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanAddressValue,
  convertVoterCsvToRecords,
  parseCsvRows,
  sanitizeBengaliPdfText,
} from './voterCsvParser';

test('parseCsvRows handles UTF-8 BOM, quoted commas, and escaped quotes cleanly', () => {
  const csv =
    '\uFEFF"ক্রমিক নং","নাম","ঠিকানা"\r\n' +
    '"০০১","মোঃ ""রাজু"" মিয়া","সানকিভাঙ্গা, মোড়লগঞ্জ, বাগেরহাট"\r\n';
  const rows = parseCsvRows(csv);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][0], 'ক্রমিক নং');
  assert.equal(rows[1][1], 'মোঃ "রাজু" মিয়া');
  assert.equal(rows[1][2], 'সানকিভাঙ্গা, মোড়লগঞ্জ, বাগেরহাট');
});

test('sanitizeBengaliPdfText repairs null bytes, C1 Bijoy control codes, and broken Nikosh ligatures', () => {
  assert.equal(sanitizeBengaliPdfText('কালিকা বা\u0000ড়ী'), 'কালিকা বাড়ী');
  assert.equal(sanitizeBengaliPdfText('মোঃ ম\u008Cটু হাওলাদার'), 'মোঃ মন্টু হাওলাদার');
  assert.equal(sanitizeBengaliPdfText('মোঃ মি\u008Cটু আকন'), 'মোঃ মিন্টু আকন');
  assert.equal(sanitizeBengaliPdfText('ভা\u008Cডার বাড়ী'), 'ভান্ডার বাড়ী');
  assert.equal(sanitizeBengaliPdfText('মোসাঃ মি\u008Cজনা বেগম'), 'মোসাঃ মিঞ্জনা বেগম');
  assert.equal(sanitizeBengaliPdfText('মুজা\u008Eফর সেখ'), 'মুজাফ্ফর সেখ');
  assert.equal(sanitizeBengaliPdfText('আঃ গ\u008Eফার তালুকদার'), 'আঃ গফ্ফার তালুকদার');
  assert.equal(sanitizeBengaliPdfText('শা\u0098 মোঃ তারিকুল ইসলাম'), 'শাহ্ মোঃ তারিকুল ইসলাম');
  assert.equal(sanitizeBengaliPdfText('মোসাঃ ম\u0098জু বেগম'), 'মোসাঃ মঞ্জু বেগম');
  assert.equal(sanitizeBengaliPdfText('মুন্নি আক্তার żাপি'), 'মুন্নি আক্তার হ্যাপি');
  assert.equal(sanitizeBengaliPdfText('মোঃ লু\u00A1ফর রহমান'), 'মোঃ লুৎফর রহমান');
  assert.equal(sanitizeBengaliPdfText('আঃ রহমা\u00A2 তালুকদার'), 'আঃ রহমান তালুকদার');
  assert.equal(sanitizeBengaliPdfText('আইরিন স্নি\u00E0া'), 'আইরিন স্নিগ্ধা');
  assert.equal(sanitizeBengaliPdfText('হাটের সংল\u00E1'), 'হাটের সংলগ্ন');
  assert.equal(sanitizeBengaliPdfText('মোস্তফা মৃ\u011Cা'), 'মোস্তফা মৃধা');
  assert.equal(sanitizeBengaliPdfText('মোঃ আলী আক\u008Fর'), 'মোঃ আলী আকবর');
  assert.equal(sanitizeBengaliPdfText('মহব\u008Fত আলী হাওলাদার'), 'মহব্বত আলী হাওলাদার');
  assert.equal(sanitizeBengaliPdfText('মোদাে\u007Fছর আলী'), 'মোদাচ্ছের আলী');
  assert.equal(sanitizeBengaliPdfText('সেরে\u019Cালী হাওলাদার'), 'সেরেস্তালী হাওলাদার');
  assert.equal(sanitizeBengaliPdfText('মোসা\u0000 শাহিনুর বেগম'), 'মোসাঃ শাহিনুর বেগম');
  assert.equal(sanitizeBengaliPdfText('মে\u0098দী হাসান'), 'মেহেদী হাসান');
  assert.equal(sanitizeBengaliPdfText('মোহাম্মদ সাইফুল্লা\u0098'), 'মোহাম্মদ সাইফুল্লাহ্');
  assert.equal(sanitizeBengaliPdfText('মোঃ মনোয়ার সিyদার'), 'মোঃ মনোয়ার সিকদার');
  assert.equal(sanitizeBengaliPdfText('সাইয়িদা তাবা\u0097সুম নিশাত'), 'সাইয়িদা তাবাস্সুম নিশাত');
  assert.equal(sanitizeBengaliPdfText('সমে\u010Eবান বিবি'), 'সমের্তবান বিবি');
  assert.equal(sanitizeBengaliPdfText('মৃ\u00A1 ইছাহাক শিকদার'), 'মৃত ইছাহাক শিকদার');
  assert.equal(sanitizeBengaliPdfText('মোঃ জাহা\u0082গীর শরিফ'), 'মোঃ জাহাঙ্গীর শরিফ');
});

test('cleanAddressValue removes stray punctuation, zero prefixes, duplicate village segments, and PDF footers', () => {
  assert.equal(
    cleanAddressValue(', সানকিভাঙ্গা, মোড়লগঞ্জ, বাগেরহাট'),
    'সানকিভাঙ্গা, মোড়লগঞ্জ, বাগেরহাট'
  );
  assert.equal(cleanAddressValue('-'), '');
  assert.equal(cleanAddressValue(' , , গোদাড়া ,  মোড়লগঞ্জ , '), 'গোদাড়া, মোড়লগঞ্জ');
  assert.equal(
    cleanAddressValue('., কালিকাবাড়ী, কালিকাবাড়ি, মোড়লগঞ্জ, বাগেরহাট'),
    'কালিকাবাড়ী, মোড়লগঞ্জ, বাগেরহাট'
  );
  assert.equal(
    cleanAddressValue('+,, কালিকাবাড়ি, মোড়লগঞ্জ, বাগেরহাট'),
    'কালিকাবাড়ি, মোড়লগঞ্জ, বাগেরহাট'
  );
  assert.equal(
    cleanAddressValue('-*, হোগলাবুনিয়া, মোড়লগঞ্জ, বাগেরহাট'),
    'হোগলাবুনিয়া, মোড়লগঞ্জ, বাগেরহাট'
  );
  assert.equal(
    cleanAddressValue('০০, কালিকাবাড়ী, কালিকাবাড়ি, মোড়লগঞ্জ, বাগেরহাট'),
    'কালিকাবাড়ী, মোড়লগঞ্জ, বাগেরহাট'
  );
  assert.equal(
    cleanAddressValue('৩৪৭/০২, কালিকাবাড়ি, মোড়লগঞ্জ, বাগেরহাট রেজিস্টেশন অফিসার'),
    '৩৪৭/০২, কালিকাবাড়ি, মোড়লগঞ্জ, বাগেরহাট'
  );
  assert.equal(
    cleanAddressValue('৫৭০, কালিকাবাড়ী, মোড়লগঞ্জ, বাগেরহাট ৬৭ রেজিস্টেশন অফিসার'),
    '৫৭০, কালিকাবাড়ী, মোড়লগঞ্জ, বাগেরহাট'
  );
  assert.equal(
    cleanAddressValue('০৫, কালিকাবাড়ি, মোড়লগঞ্জ, বাগেরহাট'),
    '০৫, কালিকাবাড়ি, মোড়লগঞ্জ, বাগেরহাট'
  );
});

test('convertVoterCsvToRecords maps standard voters, explicit migrated/cross rows, and restores missing crossed serials in order', () => {
  const csv = [
    '\uFEFF"ক্রমিক নং","ভোটার নং","নাম","পিতা","মাতা","পেশা","জন্ম তারিখ","ঠিকানা","পৃষ্ঠা নং"',
    '"০০০১","০১০৯৮৫৫৯০৪২২","আঃ আজিজ হাওলাদার","মফেজদ্দীন হাওলাদার","জহুরা বেগম","কৃষক","০১/০১/১৯৫৭",", সানকিভাংগা, মোড়লগঞ্জ, বাগেরহাট","৩"',
    '"০০০৩","-","মাইগ্রেট হয়েছে","-","-","-","-","-","৩"',
    '"০০০৪","×","×","-","-","-","-","-","৩"',
  ].join('\n');

  const records = convertVoterCsvToRecords(csv, {
    villageName: 'সানকি ভাঙ্গা',
    gender: 'পুরুষ',
  });

  // Serial ০০০২ was missing (crossed out in PDF), so total records = 4 in serial order
  assert.equal(records.length, 4);
  assert.deepEqual(records[0], {
    serialNo: '০০০১',
    name: 'আঃ আজিজ হাওলাদার',
    gender: 'পুরুষ',
    dob: '০১/০১/১৯৫৭',
    fatherName: 'মফেজদ্দীন হাওলাদার',
    motherName: 'জহুরা বেগম',
    profession: 'কৃষক',
    voterId: '০১০৯৮৫৫৯০৪২২',
    address: 'সানকিভাংগা, মোড়লগঞ্জ, বাগেরহাট',
    villageName: 'সানকি ভাঙ্গা',
  });

  assert.deepEqual(records[1], {
    serialNo: '০০০২',
    name: 'মাইগ্রেট হয়েছে',
    gender: 'পুরুষ',
    dob: '',
    fatherName: '',
    motherName: '',
    profession: '',
    voterId: '',
    address: '',
    villageName: 'সানকি ভাঙ্গা',
    remarks: 'ক্রস চিহ্নিত (মাইগ্রেট/কর্তিত)',
  });

  assert.equal(records[2].serialNo, '০০০৩');
  assert.equal(records[2].name, 'মাইগ্রেট হয়েছে');
  assert.equal(records[3].serialNo, '০০০৪');
  assert.equal(records[3].name, 'মাইগ্রেট হয়েছে');
});

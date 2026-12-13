import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VILLAGE_WARD_ENTRIES,
  getDefaultWardForVillage,
  registerVillageWard,
  resolveSlipConfigForVoter,
  resolveVoterWardNo,
} from './villageWardMap';
import { DEFAULT_CANDIDATES } from './voterSlipUtils';

test('getDefaultWardForVillage resolves all 10 villages by canonical name, spelling variant, and EC voter area code', () => {
  const expected: Array<[string, string, string]> = [
    ['গুয়াবাড়িয়া', '০১', '০১০৯৭৬০০০০০১'],
    ['কালিকা বাড়ি', '০২', '০১০৯৭৭০০০০০১'],
    ['গোদাড়া', '০৩', '০১০৯৭৮০০০০০১'],
    ['বড়বাদুরা', '০৩', '০১০৯৭৯০০০০০১'],
    ['হোগলা বুনিয়া', '০৪', '০১০৯৮০০০০০০১'],
    ['চরহোগলাবুনিয়া', '০৫', '০১০৯৮১০০০০০১'],
    ['ছোট বাদুরা', '০৬', '০১০৯৮২০০০০০১'],
    ['পাঠামারা', '০৭', '০১০৯৮৩০০০০০১'],
    ['বদনীভাঙ্গা', '০৮', '০১০৯৮৪০০০০০১'],
    ['সানকি ভাঙ্গা', '০৯', '০১০৯৮৫০০০০০১'],
  ];

  assert.equal(DEFAULT_VILLAGE_WARD_ENTRIES.length, 10);

  for (const [name, ward, sampleVoterId] of expected) {
    assert.equal(getDefaultWardForVillage(name), ward, `Failed for village name: ${name}`);
    assert.equal(getDefaultWardForVillage('', sampleVoterId), ward, `Failed for voterId: ${sampleVoterId}`);
  }

  // Spelling variants with/without spaces and ং/ঙ্গ
  assert.equal(getDefaultWardForVillage('ছোটবাদুরা'), '০৬');
  assert.equal(getDefaultWardForVillage('কালিকাবাড়ী'), '০২');
  assert.equal(getDefaultWardForVillage('বদনীভাংগা'), '০৮');
  assert.equal(getDefaultWardForVillage('সানকিভাংগা'), '০৯');
  assert.equal(getDefaultWardForVillage('বড় বাদুরা'), '০৩');
});

test('resolveVoterWardNo prioritizes explicit voter wardNo, then village default, then candidate fallback', () => {
  assert.equal(
    resolveVoterWardNo({ villageName: 'ছোট বাদুরা', wardNo: '০৬' }, '০৭'),
    '০৬'
  );
  assert.equal(
    resolveVoterWardNo({ villageName: 'বদনীভাঙ্গা' }, '০৭'),
    '০৮'
  );
  assert.equal(
    resolveVoterWardNo({ villageName: 'ছোট বাদুরা', wardNo: '১২' }, '০৭'),
    '১২'
  );
  assert.equal(
    resolveVoterWardNo({ villageName: 'অজানা গ্রাম' }, '০৭'),
    '০৭'
  );
});

test('resolveSlipConfigForVoter automatically switches wardNo, voterArea, and ward-only footerRightText when village changes', () => {
  const baseWithWardFooter = DEFAULT_CANDIDATES[2]; // has wardNo: '০৭', footerRightText: 'ওয়ার্ড নং: ০৭'
  const baseWithCustomFooter = DEFAULT_CANDIDATES[0]; // has custom printing-press footerRightText

  const chotoBaduraVoter = {
    serialNo: '০০১',
    name: 'মোঃ আঃ রশিদ হাওলাদার',
    villageName: 'ছোট বাদুরা',
    voterId: '০১০৯৮২৭৮৬৩৪৬',
  };

  const resolved1 = resolveSlipConfigForVoter(chotoBaduraVoter, baseWithWardFooter);
  assert.equal(resolved1.wardNo, '০৬');
  assert.equal(resolved1.voterArea, 'ছোট বাদুরা');
  assert.equal(resolved1.footerRightText, 'ওয়ার্ড নং: ০৬');

  const sankiVoter = {
    serialNo: '০০১',
    name: 'আঃ আজিজ হাওলাদার',
    villageName: 'সানকি ভাঙ্গা',
    voterId: '০১০৯৮৫৫৯০৪২২',
  };

  const resolved2 = resolveSlipConfigForVoter(sankiVoter, baseWithCustomFooter);
  assert.equal(resolved2.wardNo, '০৯');
  assert.equal(resolved2.voterArea, 'সানকি ভাঙ্গা');
  assert.equal(resolved2.footerRightText, baseWithCustomFooter.footerRightText);
});

test('registerVillageWard supports dynamic info.json ward registrations', () => {
  registerVillageWard('নতুন টেস্ট গ্রাম', '১১');
  assert.equal(getDefaultWardForVillage('নতুন টেস্ট গ্রাম'), '১১');
});

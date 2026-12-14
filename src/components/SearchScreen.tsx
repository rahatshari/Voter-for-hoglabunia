import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Voter, AppSearchFilters, AppSettings } from '../types';
import {
  convertToEnglishNumbers,
  convertToBengaliNumbers,
  formatDobInput,
  calculateAge,
  isMigrated,
} from '../lib/bengaliUtils';
import {
  getSlipQueue,
  toggleVoterInSlipQueue,
  clearSlipQueue,
  isVoterInSlipQueue,
} from '../lib/voterSlipUtils';
import { prepareBengaliQuery, matchVoterField } from '../lib/bengaliSearch';
import { VoterCard } from './VoterCard';

interface SearchScreenProps {
  villageTitle: string;
  villageKey: string;
  voters: Voter[];
  initialSearch?: AppSearchFilters;
  initialSettings?: AppSettings;
  onBack: () => void;
  onOpenSlipModal?: (voter?: Voter | null) => void;
  showToast: (msg: string) => void;
  onStateChange?: (search: AppSearchFilters, settings: AppSettings) => void;
}

const RENDER_BATCH_SIZE = 40;

export const SearchScreen: React.FC<SearchScreenProps> = ({
  villageTitle,
  villageKey,
  voters,
  initialSearch,
  initialSettings,
  onBack,
  onOpenSlipModal,
  showToast,
  onStateChange,
}) => {
  const [showSettings, setShowSettings] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(
    initialSettings || { fullList: false, stats: false, migrated: false }
  );

  const [search, setSearch] = useState<AppSearchFilters>(
    initialSearch || {
      serial: '',
      name: '',
      father: '',
      mother: '',
      dob: '',
      profession: '',
      gender: '',
    }
  );

  const [smartSearch, setSmartSearch] = useState(true);
  const [slipQueue, setSlipQueue] = useState<Voter[]>(() => getSlipQueue());
  const [renderedCount, setRenderedCount] = useState(RENDER_BATCH_SIZE);
  const observerRef = useRef<HTMLDivElement | null>(null);

  // Sync slip queue on focus or interval so modal changes reflect here
  useEffect(() => {
    const syncQueue = () => setSlipQueue(getSlipQueue());
    window.addEventListener('focus', syncQueue);
    const interval = setInterval(syncQueue, 1500);
    return () => {
      window.removeEventListener('focus', syncQueue);
      clearInterval(interval);
    };
  }, []);

  const handleToggleQueue = (voter: Voter) => {
    const res = toggleVoterInSlipQueue(voter);
    setSlipQueue(res.queue);
    if (res.added) {
      showToast(`👨‍👩‍👧‍👦 "${voter.name}" একসাথে প্রিন্ট লিস্টে যুক্ত হয়েছে (${convertToBengaliNumbers(res.queue.length)} জন)`);
    } else {
      showToast(`🗑️ "${voter.name}" লিস্ট থেকে সরানো হয়েছে`);
    }
  };

  const handleClearQueue = () => {
    clearSlipQueue();
    setSlipQueue([]);
    showToast('🗑️ একসাথে প্রিন্ট লিস্ট খালি করা হয়েছে');
  };

  // Sync state changes with parent / localStorage
  useEffect(() => {
    if (onStateChange) {
      onStateChange(search, settings);
    }
  }, [search, settings, onStateChange]);

  const totalActive = useMemo(
    () => voters.filter((v) => (v._isMigrated !== undefined ? !v._isMigrated : !isMigrated(v))).length,
    [voters]
  );
  const totalMigrated = useMemo(
    () => voters.filter((v) => (v._isMigrated !== undefined ? v._isMigrated : isMigrated(v))).length,
    [voters]
  );

  // Unique professions for this village/set of voters
  const professionStats = useMemo(() => {
    const activeData = voters.filter((v) =>
      v._isMigrated !== undefined ? !v._isMigrated : !isMigrated(v)
    );
    const counts: Record<string, number> = {};
    activeData.forEach((v) => {
      const prof = (v._profession || v.profession || '').trim();
      const label = prof === '' || prof === 'nan' ? 'পেশা দেওয়া নেই' : prof;
      counts[label] = (counts[label] || 0) + 1;
    });
    return counts;
  }, [voters]);

  const uniqueProfessions = useMemo(() => {
    return Object.keys(professionStats)
      .filter((p) => p !== 'পেশা দেওয়া নেই')
      .sort();
  }, [professionStats]);

  // Filtered voters calculation with phonetic + fuzzy Bengali smart search & ranking
  const searchOutcome = useMemo(() => {
    const qSerial = convertToEnglishNumbers(search.serial.trim());
    const pqName = prepareBengaliQuery(search.name);
    const pqFather = prepareBengaliQuery(search.father);
    const pqMother = prepareBengaliQuery(search.mother);
    const qDob = convertToEnglishNumbers(search.dob.trim());
    const qProf = search.profession.trim();
    const qGender = search.gender.trim();

    const hasNameQuery = Boolean(pqName.rawNorm || pqFather.rawNorm || pqMother.rawNorm);
    const isEmpty = !qSerial && !hasNameQuery && !qDob && !qProf && !qGender;

    if (isEmpty) {
      if (settings.migrated) {
        const list = voters.filter((v) =>
          v._isMigrated !== undefined ? v._isMigrated : isMigrated(v)
        );
        return { voters: list, exactCount: list.length, smartCount: 0 };
      }
      if (settings.fullList) {
        const list = voters.filter((v) =>
          v._isMigrated !== undefined ? !v._isMigrated : !isMigrated(v)
        );
        return { voters: list, exactCount: list.length, smartCount: 0 };
      }
      return { voters: [] as Voter[], exactCount: 0, smartCount: 0 };
    }

    const scored: { voter: Voter; score: number; isSmart: boolean; idx: number }[] = [];
    let exactCount = 0;
    let smartCount = 0;

    for (let i = 0; i < voters.length; i++) {
      const voter = voters[i];
      const vMig = voter._isMigrated !== undefined ? voter._isMigrated : isMigrated(voter);

      if (settings.migrated && !vMig) continue;
      if (!settings.migrated && vMig) continue;

      if (qSerial) {
        const vSerial = voter._normSerial ?? convertToEnglishNumbers(voter.serialNo || '');
        if (!vSerial.includes(qSerial)) continue;
      }
      if (qDob) {
        const vDob = voter._normDob ?? convertToEnglishNumbers(voter.dob || '');
        if (!vDob.includes(qDob)) continue;
      }
      if (qProf) {
        const vProf = (voter._profession || voter.profession || '').trim();
        if (vProf !== qProf) continue;
      }
      if (qGender) {
        const vGender = (voter._gender || voter.gender || '').trim();
        if (vGender !== qGender) continue;
      }

      let scoreSum = 0;
      let usedSmart = false;

      if (pqName.rawNorm) {
        const m = matchVoterField(voter, 'name', pqName, smartSearch);
        if (!m.matched) continue;
        scoreSum += m.score * 2;
        if (m.matchType !== 'exact') usedSmart = true;
      }
      if (pqFather.rawNorm) {
        const m = matchVoterField(voter, 'father', pqFather, smartSearch);
        if (!m.matched) continue;
        scoreSum += m.score;
        if (m.matchType !== 'exact') usedSmart = true;
      }
      if (pqMother.rawNorm) {
        const m = matchVoterField(voter, 'mother', pqMother, smartSearch);
        if (!m.matched) continue;
        scoreSum += m.score;
        if (m.matchType !== 'exact') usedSmart = true;
      }

      if (usedSmart) {
        smartCount++;
      } else {
        exactCount++;
      }
      scored.push({ voter, score: scoreSum, isSmart: usedSmart, idx: i });
    }

    // Rank exact matches first, then phonetic matches, then fuzzy typo matches (preserving list order on ties)
    if (hasNameQuery && smartSearch && scored.length > 1) {
      scored.sort((a, b) => {
        if (a.isSmart !== b.isSmart) return a.isSmart ? 1 : -1;
        if (b.score !== a.score) return b.score - a.score;
        return a.idx - b.idx;
      });
    }

    return {
      voters: scored.map((s) => s.voter),
      exactCount,
      smartCount,
    };
  }, [voters, search, settings, smartSearch]);

  const filteredVoters = searchOutcome.voters;

  // Reset rendered count when filtered list changes
  useEffect(() => {
    setRenderedCount(RENDER_BATCH_SIZE);
  }, [filteredVoters]);

  // Infinite scroll observer for load more
  useEffect(() => {
    if (!observerRef.current || renderedCount >= filteredVoters.length) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          setRenderedCount((prev) => Math.min(prev + RENDER_BATCH_SIZE, filteredVoters.length));
        }
      },
      { rootMargin: '300px' }
    );

    observer.observe(observerRef.current);
    return () => observer.disconnect();
  }, [renderedCount, filteredVoters.length]);

  const displayedVoters = useMemo(() => {
    return filteredVoters.slice(0, renderedCount);
  }, [filteredVoters, renderedCount]);

  const handleDobChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const formatted = formatDobInput(e.target.value);
    setSearch((prev) => ({ ...prev, dob: formatted }));
  };

  const handleClear = () => {
    setSearch({
      serial: '',
      name: '',
      father: '',
      mother: '',
      dob: '',
      profession: '',
      gender: '',
    });
  };

  const handleCopy = (voter: Voter) => {
    const ageText = calculateAge(voter.dob) ? ` ${calculateAge(voter.dob)}` : '';
    const villageText = voter.villageName ? `\nগ্রাম: ${voter.villageName}` : '';
    const statusText = isMigrated(voter) ? `\nস্ট্যাটাস: স্থানান্তরিত/কর্তিত` : '';
    const textToCopy = `ক্রমিক নং: ${voter.serialNo || '-'}\nনাম: ${voter.name || '-'} (${
      voter.gender || '-'
    })\nজন্ম তারিখ: ${voter.dob || '-'}${ageText}\nপিতার নাম: ${voter.fatherName || '-'}\nমাতার নাম: ${
      voter.motherName || '-'
    }\nপেশা: ${voter.profession || '-'}\nভোটার নং: ${
      voter.voterId || '-'
    }${villageText}${statusText}\nঠিকানা: ${voter.address || '-'}`;

    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard
        .writeText(textToCopy)
        .then(() => showToast('✅ তথ্য কপি হয়েছে!'))
        .catch(() => fallbackCopy(textToCopy));
    } else {
      fallbackCopy(textToCopy);
    }
  };

  const fallbackCopy = (text: string) => {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    document.body.appendChild(textArea);
    textArea.focus();
    textArea.select();
    try {
      document.execCommand('copy')
        ? showToast('✅ তথ্য কপি হয়েছে!')
        : showToast('কপি করা সম্ভব হয়নি!');
    } catch (err) {
      showToast('কপি সাপোর্ট করছে না!');
    }
    document.body.removeChild(textArea);
  };

  const handlePrint = (voter: Voter) => {
    if (onOpenSlipModal) {
      onOpenSlipModal(voter);
      return;
    }

    const ageText = calculateAge(voter.dob) ? ` <b>${calculateAge(voter.dob)}</b>` : '';
    const villageRow = voter.villageName
      ? `<tr><td class="label">গ্রাম:</td><td><b>${voter.villageName}</b></td></tr>`
      : '';
    const statusRow = isMigrated(voter)
      ? `<tr><td class="label">স্ট্যাটাস:</td><td style="color:red;"><b>স্থানান্তরিত/কর্তিত</b></td></tr>`
      : '';

    const printHTML = `
      <!DOCTYPE html>
      <html lang="bn">
      <head>
          <meta charset="UTF-8">
          <title>প্রিন্ট - ${voter.name || 'Voter'}</title>
          <style>
              body { font-family: 'Noto Sans Bengali', system-ui, sans-serif; padding: 20px; color: #000; background: #fff; }
              .print-card { border: 2px solid #1e293b; border-radius: 12px; padding: 20px; max-width: 400px; margin: auto; }
              h3 { text-align: center; border-bottom: 2px solid #1e293b; padding-bottom: 10px; margin-top: 0; }
              table { width: 100%; border-collapse: collapse; font-size: 15px; margin-top: 15px; }
              td { padding: 8px 0; border-bottom: 1px dashed #cbd5e1; }
              tr:last-child td { border-bottom: none; }
              .label { font-weight: bold; width: 120px; color: #475569; }
          </style>
      </head>
      <body>
          <div class="print-card">
              <h3>ভোটার তথ্য</h3>
              <table>
                  ${villageRow}
                  ${statusRow}
                  <tr><td class="label">ক্রমিক নং:</td><td><b>${voter.serialNo || '-'}</b></td></tr>
                  <tr><td class="label">নাম:</td><td><b>${voter.name || '-'}</b> (${voter.gender || '-'})</td></tr>
                  <tr><td class="label">জন্ম তারিখ:</td><td>${voter.dob || '-'}${ageText}</td></tr>
                  <tr><td class="label">পিতার নাম:</td><td>${voter.fatherName || '-'}</td></tr>
                  <tr><td class="label">মাতার নাম:</td><td>${voter.motherName || '-'}</td></tr>
                  <tr><td class="label">পেশা:</td><td>${voter.profession || '-'}</td></tr>
                  <tr><td class="label">ভোটার নং:</td><td><b>${voter.voterId || '-'}</b></td></tr>
                  <tr><td class="label">ঠিকানা:</td><td>${voter.address || '-'}</td></tr>
              </table>
          </div>
          <script>
              window.onload = function() { window.print(); }
          <\/script>
      </body>
      </html>
    `;

    let printIframe = document.getElementById('printIframe') as HTMLIFrameElement;
    if (!printIframe) {
      printIframe = document.createElement('iframe');
      printIframe.id = 'printIframe';
      printIframe.style.position = 'absolute';
      printIframe.style.width = '0px';
      printIframe.style.height = '0px';
      printIframe.style.border = 'none';
      document.body.appendChild(printIframe);
    }
    const iframeDoc = printIframe.contentWindow?.document;
    if (iframeDoc) {
      iframeDoc.open();
      iframeDoc.write(printHTML);
      iframeDoc.close();
      showToast('🖨️ প্রিন্ট পেজ লোড হচ্ছে...');
    }
  };

  const isSearchEmpty =
    !search.serial.trim() &&
    !search.name.trim() &&
    !search.father.trim() &&
    !search.mother.trim() &&
    !search.dob.trim() &&
    !search.profession.trim() &&
    !search.gender.trim();

  return (
    <div className="soft-card p-3.5 sm:p-6 pb-24 relative space-y-4">
      {/* Search Header Row */}
      <div className="flex justify-between items-start pb-3 mb-3 border-b border-slate-200/80 gap-2">
        <div className="flex items-start gap-2 min-w-0 flex-1">
          <button
            type="button"
            onClick={onBack}
            className="w-9 h-9 rounded-full soft-btn text-slate-700 flex items-center justify-center text-base cursor-pointer shrink-0"
            title="পেছনে যান"
          >
            ⬅️
          </button>
          <img
            src="./logo.png"
            alt="Logo"
            className="w-8 h-8 rounded-full object-cover border border-slate-200 shrink-0 mt-0.5"
            onError={(e) => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h2 className="text-base sm:text-lg font-bold text-slate-800">
                {villageTitle} - তালিকা
              </h2>
              <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                অরিজিনাল: {convertToBengaliNumbers(totalActive)} জন
              </span>
              {totalMigrated > 0 ? (
                <span className="text-[11px] font-bold text-rose-600 bg-rose-50 border border-rose-200 px-2.5 py-0.5 rounded-full">
                  কর্তিত: {convertToBengaliNumbers(totalMigrated)} জন
                </span>
              ) : (
                <span className="text-[11px] font-medium text-slate-400 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full">
                  কর্তিত: ০ জন
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex items-center shrink-0">
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowSettings(!showSettings)}
              className="text-slate-500 hover:text-indigo-600 text-2xl font-bold px-2 py-0.5 rounded cursor-pointer leading-none transition"
              title="সেটিংস"
            >
              ⋮
            </button>

          {/* Settings Popup */}
          {showSettings && (
            <>
              <div
                className="fixed inset-0 z-40 bg-black/20"
                onClick={() => setShowSettings(false)}
              />
              <div className="absolute right-0 top-9 w-64 bg-white border border-slate-200 rounded-xl shadow-xl p-3 z-50 flex flex-col gap-2 animate-slide-down">
                <label className="flex items-center gap-2 p-2 rounded-lg hover:bg-indigo-50 text-xs font-semibold text-slate-800 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={settings.fullList}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, fullList: e.target.checked }))
                    }
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 accent-indigo-600"
                  />
                  <span>📋 সম্পূর্ণ ভোটার তালিকা দেখান</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-lg hover:bg-indigo-50 text-xs font-semibold text-slate-800 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={settings.stats}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, stats: e.target.checked }))
                    }
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 accent-indigo-600"
                  />
                  <span>📊 পেশা ভিত্তিক পরিসংখ্যান দেখান</span>
                </label>

                <label className="flex items-center gap-2 p-2 rounded-lg hover:bg-red-50 text-xs font-semibold text-red-700 bg-red-50/50 border border-red-100 cursor-pointer transition">
                  <input
                    type="checkbox"
                    checked={settings.migrated}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, migrated: e.target.checked }))
                    }
                    className="w-4 h-4 rounded text-red-600 focus:ring-red-500 accent-red-600"
                  />
                  <span>🚫 কর্তিত/মাইগ্রেটেড ভোটার দেখুন</span>
                </label>
              </div>
            </>
          )}
          </div>
        </div>
      </div>

      {/* Profession Statistics Badges */}
      {settings.stats && (
        <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3.5 mb-3 text-center">
          <h3 className="text-xs font-bold text-sky-700 uppercase tracking-wide mb-2">
            📊 পেশা ভিত্তিক পরিসংখ্যান
          </h3>
          <div className="flex flex-wrap justify-center gap-1.5">
            {Object.entries(professionStats).map(([prof, count]) => (
              <span
                key={prof}
                className="bg-indigo-600 text-white text-[11px] font-semibold px-2.5 py-1 rounded-full shadow-xs"
              >
                {prof}: {convertToBengaliNumbers(count)}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Search Input Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 bg-slate-50 border border-slate-200 p-3 rounded-xl mb-3">
        <input
          type="text"
          value={search.serial}
          onChange={(e) => setSearch({ ...search, serial: e.target.value })}
          placeholder="🔢 ক্রমিক নং (যেমন: ১৩৬)..."
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-100"
        />
        <input
          type="text"
          value={search.name}
          onChange={(e) => setSearch({ ...search, name: e.target.value })}
          aria-label="ভোটারের নাম"
          placeholder="🔍 নাম (যেমন: কাউসার / কওছার)..."
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-100"
        />
        <input
          type="text"
          value={search.father}
          onChange={(e) => setSearch({ ...search, father: e.target.value })}
          aria-label="পিতার নাম"
          placeholder="👤 পিতার নাম..."
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-100"
        />
        <input
          type="text"
          value={search.mother}
          onChange={(e) => setSearch({ ...search, mother: e.target.value })}
          aria-label="মাতার নাম"
          placeholder="👩 মাতার নাম..."
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-100"
        />
        <input
          type="text"
          value={search.dob}
          onChange={handleDobChange}
          aria-label="জন্ম তারিখ"
          placeholder="📅 জন্ম তারিখ (যেমন: ২৩/০২/২০০১)"
          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600 focus:ring-1 focus:ring-indigo-100"
        />

        {/* Profession dropdown: visible when stats enabled */}
        {settings.stats && (
          <select
            value={search.profession}
            onChange={(e) => setSearch({ ...search, profession: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium focus:outline-none focus:border-indigo-600 cursor-pointer"
          >
            <option value="">💼 সকল পেশা</option>
            {uniqueProfessions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        )}

        {/* Gender dropdown: visible when full list is active */}
        {settings.fullList && (
          <select
            value={search.gender}
            onChange={(e) => setSearch({ ...search, gender: e.target.value })}
            className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-medium focus:outline-none focus:border-indigo-600 cursor-pointer"
          >
            <option value="">👫 সকল ভোটার</option>
            <option value="পুরুষ">👨 পুরুষ</option>
            <option value="মহিলা">👩 মহিলা</option>
          </select>
        )}
      </div>

      {/* Action Row: Count, Smart Spelling Toggle, and Clear Button */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between mb-3 gap-2">
        <div
          className={`text-xs font-bold px-3 py-2 rounded-lg w-full sm:w-auto sm:flex-1 border ${
            isSearchEmpty && !settings.fullList && !settings.migrated
              ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
              : filteredVoters.length > 0
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-red-50 text-red-600 border-red-200'
          }`}
        >
          {isSearchEmpty && !settings.fullList && !settings.migrated
            ? '✨ অনুসন্ধান করতে ওপরের বক্সে তথ্য দিন (বানানের হালকা অমিল থাকলেও পাওয়া যাবে)'
            : filteredVoters.length > 0
            ? searchOutcome.smartCount > 0
              ? searchOutcome.exactCount > 0
                ? `✅ পাওয়া গেছে: ${convertToBengaliNumbers(filteredVoters.length)} জন (সরাসরি ${convertToBengaliNumbers(
                    searchOutcome.exactCount
                  )}, কাছাকাছি বানান ${convertToBengaliNumbers(searchOutcome.smartCount)})`
                : `✅ পাওয়া গেছে: ${convertToBengaliNumbers(
                    filteredVoters.length
                  )} জন (কাছাকাছি বানানে মিলেছে)`
              : `✅ পাওয়া গেছে: ${convertToBengaliNumbers(filteredVoters.length)} জন`
            : 'কোনো ভোটার পাওয়া যায়নি ❌'}
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
          <button
            type="button"
            aria-pressed={smartSearch}
            onClick={() => setSmartSearch((prev) => !prev)}
            title="উচ্চারণ ও বানানের হালকা অমিল (যেমন স/ছ, উ/ও, ি/ী) থাকলেও ভোটার খুঁজে বের করবে"
            className={`px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer transition flex-1 sm:flex-none text-center ${
              smartSearch
                ? 'bg-indigo-600 text-white border-indigo-600 shadow-xs hover:bg-indigo-700'
                : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
            }`}
          >
            {smartSearch ? '✨ স্মার্ট বানান: চালু' : 'স্মার্ট বানান: বন্ধ'}
          </button>

          <button
            type="button"
            onClick={handleClear}
            className="px-3.5 py-2 bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 rounded-lg text-xs font-bold cursor-pointer transition shrink-0"
          >
            মুছে ফেলুন
          </button>
        </div>
      </div>

      {/* Multi-Voter / Family Collector Banner */}
      {slipQueue.length > 0 && (
        <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-indigo-700 text-white rounded-2xl p-3.5 shadow-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border border-emerald-400/40">
          <div className="flex flex-col gap-1">
            <div className="text-xs sm:text-sm font-black flex items-center gap-1.5">
              <span>👨‍👩‍👧‍👦</span> একসাথে স্লিপ প্রিন্ট লিস্টে{' '}
              <span className="bg-white text-emerald-800 px-2 py-0.5 rounded-full text-xs font-black">
                {convertToBengaliNumbers(slipQueue.length)} জন
              </span>{' '}
              ভোটার যুক্ত আছেন
            </div>
            <div className="flex flex-wrap gap-1 mt-0.5">
              {slipQueue.slice(0, 6).map((qv, idx) => (
                <span
                  key={idx}
                  className="text-[11px] bg-white/15 backdrop-blur-xs px-2 py-0.5 rounded-md font-semibold"
                >
                  #{qv.serialNo} {qv.name}
                </span>
              ))}
              {slipQueue.length > 6 && (
                <span className="text-[11px] bg-white/20 px-2 py-0.5 rounded-md font-bold">
                  +{convertToBengaliNumbers(slipQueue.length - 6)} জন
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleClearQueue}
              className="px-2.5 py-1.5 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold cursor-pointer transition"
            >
              🗑️ খালি করুন
            </button>
            {onOpenSlipModal && (
              <button
                type="button"
                onClick={() => onOpenSlipModal(slipQueue[0])}
                className="px-3.5 py-2 bg-white hover:bg-emerald-50 text-emerald-900 rounded-xl text-xs font-black shadow-md cursor-pointer transition flex items-center gap-1"
              >
                🖨️ একসাথে এক পেজে প্রিন্ট করুন
              </button>
            )}
          </div>
        </div>
      )}

      {/* Voter Cards List */}
      <div className="flex flex-col gap-3">
        {displayedVoters.map((voter, index) => (
          <VoterCard
            key={`${voter.villageName || villageKey}_${voter.serialNo || index}_${voter.voterId || index}`}
            voter={voter}
            onCopy={handleCopy}
            onPrint={handlePrint}
            isQueued={isVoterInSlipQueue(voter, slipQueue)}
            onToggleQueue={handleToggleQueue}
          />
        ))}

        {/* No Data Display */}
        {displayedVoters.length === 0 && !isSearchEmpty && (
          <div className="text-center text-red-600 font-semibold p-8 text-sm border border-dashed border-red-300 rounded-xl bg-red-50/30">
            কোনো তথ্য পাওয়া যায়নি ❌
          </div>
        )}

        {/* Load More Button & Intersection Sentinel */}
        {renderedCount < filteredVoters.length && (
          <div ref={observerRef} className="text-center my-4">
            <button
              type="button"
              onClick={() =>
                setRenderedCount((prev) => Math.min(prev + RENDER_BATCH_SIZE, filteredVoters.length))
              }
              className="bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-bold py-2.5 px-6 rounded-xl text-xs cursor-pointer shadow-md hover:shadow-lg transition"
            >
              আরও দেখুন (বাকি{' '}
              {convertToBengaliNumbers(filteredVoters.length - renderedCount)} জন) ⬇️
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

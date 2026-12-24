import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../context/AppContext';
import {
  Battery,
  ALL_BATTERIES,
  FamilyManRankGroup,
  FamilyManRecord,
  LivingCategory,
  Personnel,
  normalizeBattery,
  matchesBatteryFilter,
  formatPersonName,
} from '../types';
import {
  fetchFamilyManStateFromSupabase,
  saveFamilyManStateToSupabase,
} from '../lib/supabase';
import {
  INITIAL_FAMILY_MAN_RECORDS,
  buildBanglaTitleFromPersonnel,
  getRemainingDaysInfo,
  inferRankCategory,
} from '../data/familyManSeedData';
import { FamilyManPrintSheet } from '../components/parade/FamilyManPrintSheet';
import { InlineRemarksCell } from '../components/common/InlineRemarksCell';
import { RankBadge } from '../components/common/RankBadge';
import { sortBySeniority } from '../utils/seniorityUtils';
import { computeOutOfUnitDuration, formatDateDMY } from '../utils/dateUtils';
import {
  Home,
  MapPin,
  User,
  Plus,
  Search,
  Trash2,
  ArrowLeftRight,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Printer,
  RefreshCw,
  X,
  Check,
  Edit3,
  Database,
} from 'lucide-react';

interface FamilyManStatePageProps {
  onViewDossier?: (person: Personnel) => void;
}

const RANK_GROUPS: FamilyManRankGroup[] = ['জেসিও', 'অন্যান্য পদবী', 'এনসি (ই)'];

export const FamilyManStatePage: React.FC<FamilyManStatePageProps> = ({ onViewDossier }) => {
  const { personnelList, ranksList, currentUser, isGuest, showNotification, theme } = useApp();
  const isLight = theme === 'light';

  const isBsm = ['P BSM', 'Q BSM', 'R BSM', 'HQ BSM', 'EME JCO', 'BSM'].includes(currentUser.role);
  const rawAssignedBty = currentUser.assignedBattery;
  const assignedBty = rawAssignedBty ? (normalizeBattery(rawAssignedBty) as Battery) : undefined;

  const [records, setRecords] = useState<FamilyManRecord[]>(INITIAL_FAMILY_MAN_RECORDS);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  // Primary tabs & filters
  const [activeLivingTab, setActiveLivingTab] = useState<LivingCategory>('Out Living');
  const [batteryFilter, setBatteryFilter] = useState<Battery | 'All'>(
    isBsm && assignedBty ? assignedBty : 'All'
  );
  const [rankGroupFilter, setRankGroupFilter] = useState<FamilyManRankGroup | 'All'>('All');
  const [expiryFilter, setExpiryFilter] = useState<'All' | 'Soon' | 'Expired'>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // Print Modal State
  const [isPrintSheetOpen, setIsPrintSheetOpen] = useState(false);

  // Collapsible Inline Add Soldier Panel State (matching Out of Unit format)
  const [isAddingSoldier, setIsAddingSoldier] = useState(false);
  const [targetLivingType, setTargetLivingType] = useState<LivingCategory>('Out Living');
  const [selectedPersonnelId, setSelectedPersonnelId] = useState('');
  const [soldierSearchQuery, setSoldierSearchQuery] = useState('');
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [applicationDate, setApplicationDate] = useState(new Date().toISOString().slice(0, 10));
  const [allotmentDate, setAllotmentDate] = useState(new Date().toISOString().slice(0, 10));
  const [sinceDate, setSinceDate] = useState(new Date().toISOString().slice(0, 10));
  const [expiryDate, setExpiryDate] = useState('');
  const [quarterOrAddress, setQuarterOrAddress] = useState('');
  const [remarks, setRemarks] = useState('');
  const searchContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        searchContainerRef.current &&
        !searchContainerRef.current.contains(event.target as Node)
      ) {
        setIsSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Inline row editing state
  const [inlineEditingRecordId, setInlineEditingRecordId] = useState<string | null>(null);
  const [editBanglaTitle, setEditBanglaTitle] = useState('');
  const [editRankCategory, setEditRankCategory] = useState<FamilyManRankGroup>('অন্যান্য পদবী');
  const [editLivingType, setEditLivingType] = useState<LivingCategory>('Out Living');
  const [editApplicationDate, setEditApplicationDate] = useState('');
  const [editAllotmentDate, setEditAllotmentDate] = useState('');
  const [editSinceDate, setEditSinceDate] = useState('');
  const [editExpiryDate, setEditExpiryDate] = useState('');
  const [editQuarter, setEditQuarter] = useState('');
  const [editRemarks, setEditRemarks] = useState('');

  const loadFromSupabase = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await fetchFamilyManStateFromSupabase();
      if (res.success) {
        const hasUpgradedBanglaRecords =
          res.records.length > 0 &&
          res.records.some((r) => Boolean(r.banglaFullTitle || r.applicationDate || r.allotmentDate));

        if (hasUpgradedBanglaRecords) {
          setRecords(res.records);
        } else {
          setRecords(INITIAL_FAMILY_MAN_RECORDS);
          await saveFamilyManStateToSupabase(INITIAL_FAMILY_MAN_RECORDS);
        }
      } else {
        setRecords(INITIAL_FAMILY_MAN_RECORDS);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFromSupabase();
  }, [loadFromSupabase]);

  const persistRecords = async (nextRecords: FamilyManRecord[]) => {
    setIsSaving(true);
    setRecords(nextRecords);
    try {
      const res = await saveFamilyManStateToSupabase(nextRecords);
      if (!res.success) {
        showNotification(`সংরক্ষণ ত্রুটি: ${res.error || 'Supabase error'}`);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestoreOfficialList = async () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    await persistRecords(INITIAL_FAMILY_MAN_RECORDS);
    showNotification('অফিসিয়াল ফ্যামিলি ম্যান তালিকা (৯৩ জন) সফলভাবে রিসেট ও সিঙ্ক করা হয়েছে।');
  };

  // Personnel map for live dossier linking & latest battery/snkNo
  const personnelMap = useMemo(() => {
    const map = new Map<string, Personnel>();
    (personnelList || []).forEach((p) => {
      map.set(p.id, p);
      if (p.snkNo) map.set(p.snkNo.trim().toLowerCase(), p);
    });
    return map;
  }, [personnelList]);

  // Enrich records dynamically with live personnel reference
  const syncedRecords = useMemo(() => {
    return records.map((r) => {
      const live =
        personnelMap.get(r.personnelId) ||
        personnelMap.get((r.snkNo || '').trim().toLowerCase());
      const rawBty = live?.battery || r.battery || 'HQ Bty';
      const normalizedBty = (normalizeBattery(rawBty) || rawBty) as Battery;
      const resolvedRk = live?.rk || r.rk;
      const resolvedTrade = live?.trade || r.trade || '-';
      const resolvedSnkNo = live?.snkNo || r.snkNo;
      const resolvedName = live?.name || r.name;
      const banglaFullTitle =
        r.banglaFullTitle ||
        buildBanglaTitleFromPersonnel({
          snkNo: resolvedSnkNo,
          rk: resolvedRk,
          trade: resolvedTrade,
          name: resolvedName,
        });
      const rankCategory = r.rankCategory || inferRankCategory(resolvedRk, banglaFullTitle);

      return {
        ...r,
        personnelId: live?.id || r.personnelId,
        snkNo: resolvedSnkNo,
        rk: resolvedRk,
        name: resolvedName,
        battery: normalizedBty,
        trade: resolvedTrade,
        banglaFullTitle,
        rankCategory,
      };
    });
  }, [records, personnelMap]);

  // Scoped records (respect BSM battery restriction)
  const scopedRecords = useMemo(() => {
    if (isBsm && assignedBty) {
      return syncedRecords.filter((r) => matchesBatteryFilter(r.battery, assignedBty));
    }
    return syncedRecords;
  }, [syncedRecords, isBsm, assignedBty]);

  // Battery filter applied
  const batteryScopedRecords = useMemo(() => {
    if (batteryFilter === 'All') return scopedRecords;
    return scopedRecords.filter((r) => matchesBatteryFilter(r.battery, batteryFilter));
  }, [scopedRecords, batteryFilter]);

  const inLivingCount = useMemo(
    () => batteryScopedRecords.filter((r) => r.livingType === 'In Living').length,
    [batteryScopedRecords]
  );

  const outLivingCount = useMemo(
    () => batteryScopedRecords.filter((r) => r.livingType === 'Out Living').length,
    [batteryScopedRecords]
  );

  const activeTabStats = useMemo(() => {
    const tabList = batteryScopedRecords.filter((r) => r.livingType === activeLivingTab);
    let soonCount = 0;
    let expiredCount = 0;
    tabList.forEach((r) => {
      const info = getRemainingDaysInfo(r.expiryDate);
      if (info.status === 'expired') expiredCount += 1;
      else if (info.daysLeft !== null && info.daysLeft >= 0 && info.daysLeft <= 30) soonCount += 1;
    });
    return { total: tabList.length, soonCount, expiredCount };
  }, [batteryScopedRecords, activeLivingTab]);

  // Flat sorted roster matching Out of Unit format
  const filteredRoster = useMemo(() => {
    let list = batteryScopedRecords.filter((r) => r.livingType === activeLivingTab);

    if (rankGroupFilter !== 'All') {
      list = list.filter(
        (r) => (r.rankCategory || inferRankCategory(r.rk, r.banglaFullTitle)) === rankGroupFilter
      );
    }

    if (expiryFilter !== 'All') {
      list = list.filter((r) => {
        const info = getRemainingDaysInfo(r.expiryDate);
        if (expiryFilter === 'Expired') return info.status === 'expired';
        if (expiryFilter === 'Soon') {
          return info.daysLeft !== null && info.daysLeft >= 0 && info.daysLeft <= 30;
        }
        return true;
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(
        (r) =>
          (r.snkNo || '').toLowerCase().includes(q) ||
          (r.name || '').toLowerCase().includes(q) ||
          (r.banglaFullTitle || '').toLowerCase().includes(q) ||
          (r.rk || '').toLowerCase().includes(q) ||
          (r.battery || '').toLowerCase().includes(q) ||
          (r.applicationDate || '').toLowerCase().includes(q) ||
          (r.allotmentDate || '').toLowerCase().includes(q) ||
          (r.sinceDate || '').toLowerCase().includes(q) ||
          (r.expiryDate || '').toLowerCase().includes(q) ||
          (r.quarterOrAddress || '').toLowerCase().includes(q) ||
          (r.remarks || '').toLowerCase().includes(q)
      );
    }

    return [...list].sort((a, b) => {
      const grpA = RANK_GROUPS.indexOf(a.rankCategory || inferRankCategory(a.rk, a.banglaFullTitle));
      const grpB = RANK_GROUPS.indexOf(b.rankCategory || inferRankCategory(b.rk, b.banglaFullTitle));
      if (grpA !== grpB) return grpA - grpB;

      if (a.serialOrder !== undefined && b.serialOrder !== undefined) {
        return a.serialOrder - b.serialOrder;
      }
      if (a.serialOrder !== undefined) return -1;
      if (b.serialOrder !== undefined) return 1;

      const pA =
        personnelMap.get(a.personnelId) || personnelMap.get((a.snkNo || '').trim().toLowerCase());
      const pB =
        personnelMap.get(b.personnelId) || personnelMap.get((b.snkNo || '').trim().toLowerCase());
      if (pA && pB) {
        const sorted = sortBySeniority([pA, pB], ranksList);
        return sorted[0].id === pA.id ? -1 : 1;
      }
      return (a.snkNo || '').localeCompare(b.snkNo || '');
    });
  }, [
    batteryScopedRecords,
    activeLivingTab,
    rankGroupFilter,
    expiryFilter,
    searchQuery,
    personnelMap,
    ranksList,
  ]);

  // Autocomplete soldier pool matching Out of Unit
  const existingPersonnelIds = useMemo(() => new Set(records.map((r) => r.personnelId)), [records]);

  const baseSoldiers = useMemo(() => {
    const raw = (personnelList || []).filter((p) => {
      if (!p) return false;
      if (isBsm && assignedBty && !matchesBatteryFilter(p.battery, assignedBty)) return false;
      if (batteryFilter !== 'All' && !matchesBatteryFilter(p.battery, batteryFilter)) return false;
      return true;
    });
    return sortBySeniority(raw, ranksList);
  }, [personnelList, batteryFilter, isBsm, assignedBty, ranksList]);

  const suggestedSoldiers = useMemo(() => {
    const q = soldierSearchQuery.toLowerCase().trim();
    if (!q) return baseSoldiers.slice(0, 20);
    return baseSoldiers
      .filter(
        (p) =>
          (p.snkNo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.rk || '').toLowerCase().includes(q) ||
          (p.trade || '').toLowerCase().includes(q)
      )
      .slice(0, 25);
  }, [baseSoldiers, soldierSearchQuery]);

  const selectedSoldier = useMemo(() => {
    return (personnelList || []).find((p) => p && p.id === selectedPersonnelId);
  }, [personnelList, selectedPersonnelId]);

  const handleSelectSoldier = (soldier: Personnel) => {
    setSelectedPersonnelId(soldier.id);
    setSoldierSearchQuery(`${soldier.snkNo} • ${soldier.rk} ${formatPersonName(soldier.name)}`);
    setIsSuggestionsOpen(false);
  };

  const handleClearSelectedSoldier = () => {
    setSelectedPersonnelId('');
    setSoldierSearchQuery('');
    setIsSuggestionsOpen(false);
  };

  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSoldierSearchQuery(e.target.value);
    setIsSuggestionsOpen(true);
    if (selectedPersonnelId) setSelectedPersonnelId('');
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে তথ্য পরিবর্তন করা যাবে না (View-Only)।');
      return;
    }
    if (!selectedPersonnelId) {
      showNotification('অনুগ্রহ করে একজন সৈনিক নির্বাচন করুন।');
      return;
    }
    const p = personnelMap.get(selectedPersonnelId);
    if (!p) {
      showNotification('নির্বাচিত সৈনিকের তথ্য পাওয়া যায়নি।');
      return;
    }
    if (isBsm && assignedBty && !matchesBatteryFilter(p.battery, assignedBty)) {
      showNotification(
        `এই সদস্য ${p.battery}-এর। আপনি শুধুমাত্র ${assignedBty}-এর তথ্য পরিবর্তন করতে পারবেন।`
      );
      return;
    }
    if (!sinceDate) {
      showNotification('দখলের তারিখ (Since Date) বাধ্যতামূলক।');
      return;
    }

    const nowIso = new Date().toISOString();
    const existing = records.find((r) => r.personnelId === p.id);
    const maxSerial = records
      .filter((r) => r.livingType === targetLivingType)
      .reduce((acc, r) => Math.max(acc, r.serialOrder || 0), 0);

    const newRecord: FamilyManRecord = {
      id: existing?.id || `fm_${p.id}`,
      personnelId: p.id,
      snkNo: p.snkNo,
      rk: p.rk,
      name: p.name,
      battery: (normalizeBattery(p.battery || 'HQ Bty') || p.battery || 'HQ Bty') as Battery,
      trade: p.trade || '-',
      livingType: targetLivingType,
      rankCategory: existing?.rankCategory || inferRankCategory(p.rk),
      banglaFullTitle: existing?.banglaFullTitle || buildBanglaTitleFromPersonnel(p),
      applicationDate: applicationDate.trim(),
      allotmentDate: allotmentDate.trim(),
      quarterOrAddress: quarterOrAddress.trim(),
      sinceDate,
      expiryDate,
      remarks: remarks.trim(),
      serialOrder: existing?.livingType === targetLivingType ? existing.serialOrder : maxSerial + 1,
      updatedAt: nowIso,
    };

    const nextList = existing
      ? records.map((r) => (r.personnelId === p.id ? newRecord : r))
      : [...records, newRecord];

    await persistRecords(nextList);
    setActiveLivingTab(targetLivingType);
    setSelectedPersonnelId('');
    setSoldierSearchQuery('');
    setQuarterOrAddress('');
    setExpiryDate('');
    setRemarks('');
    setIsSuggestionsOpen(false);
    setIsAddingSoldier(false);
    showNotification(
      `${formatPersonName(p.name)}-কে "${
        targetLivingType === 'In Living' ? 'In Living' : 'Out Living'
      }" তালিকায় সংরক্ষণ করা হয়েছে।`
    );
  };

  const handleSwitchLivingType = async (record: FamilyManRecord) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন করা সম্ভব নয়।');
      return;
    }
    const targetType: LivingCategory =
      record.livingType === 'In Living' ? 'Out Living' : 'In Living';
    const nextList = records.map((r) =>
      r.id === record.id
        ? { ...r, livingType: targetType, updatedAt: new Date().toISOString() }
        : r
    );
    await persistRecords(nextList);
    showNotification(
      `${formatPersonName(record.name)}-কে "${targetType}"-এ স্থানান্তর করা হয়েছে।`
    );
  };

  const handleRemoveRecord = async (record: FamilyManRecord) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে ডিলিট অনুমোদিত নয়।');
      return;
    }
    if (inlineEditingRecordId === record.id) setInlineEditingRecordId(null);
    const nextList = records.filter((r) => r.id !== record.id);
    await persistRecords(nextList);
    showNotification(`${formatPersonName(record.name)}-কে তালিকা থেকে বাদ দেওয়া হয়েছে।`);
  };

  const startInlineEditRecord = (record: FamilyManRecord) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে তথ্য পরিবর্তন করা যাবে না।');
      return;
    }
    setInlineEditingRecordId(record.id);
    setEditBanglaTitle(
      record.banglaFullTitle ||
        buildBanglaTitleFromPersonnel({
          snkNo: record.snkNo,
          rk: record.rk,
          trade: record.trade,
          name: record.name,
        })
    );
    setEditRankCategory(record.rankCategory || inferRankCategory(record.rk, record.banglaFullTitle));
    setEditLivingType(record.livingType);
    setEditApplicationDate(record.applicationDate || '');
    setEditAllotmentDate(record.allotmentDate || '');
    setEditSinceDate(record.sinceDate || '');
    setEditExpiryDate(record.expiryDate || '');
    setEditQuarter(record.quarterOrAddress || '');
    setEditRemarks(record.remarks || '');
  };

  const cancelInlineEditRecord = () => {
    setInlineEditingRecordId(null);
  };

  const saveInlineEditRecord = async (record: FamilyManRecord) => {
    if (isGuest) return;
    const nextList = records.map((r) =>
      r.id === record.id
        ? {
            ...r,
            banglaFullTitle: editBanglaTitle.trim() || r.banglaFullTitle,
            rankCategory: editRankCategory,
            livingType: editLivingType,
            applicationDate: editApplicationDate.trim(),
            allotmentDate: editAllotmentDate.trim(),
            sinceDate: editSinceDate.trim(),
            expiryDate: editExpiryDate.trim(),
            quarterOrAddress: editQuarter.trim(),
            remarks: editRemarks.trim(),
            updatedAt: new Date().toISOString(),
          }
        : r
    );
    await persistRecords(nextList);
    setInlineEditingRecordId(null);
    showNotification('ফ্যামিলি ম্যান তথ্য আপডেট করা হয়েছে।');
  };

  const getRankGroupBadgeClass = (grp: FamilyManRankGroup) => {
    switch (grp) {
      case 'জেসিও':
        return isLight
          ? 'text-amber-800 bg-amber-50 border-amber-300'
          : 'text-amber-300 bg-amber-500/15 border-amber-500/30';
      case 'এনসি (ই)':
        return isLight
          ? 'text-slate-700 bg-slate-100 border-slate-300'
          : 'text-slate-300 bg-slate-800 border-slate-700';
      default:
        return isLight
          ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
          : 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30';
    }
  };

  const formatFamilyDateRange = (item: FamilyManRecord) => {
    const startFmt = item.sinceDate ? formatDateDMY(item.sinceDate) : '';
    const endFmt = item.expiryDate ? formatDateDMY(item.expiryDate) : '';
    if (startFmt && endFmt) return `${startFmt} → ${endFmt}`;
    if (startFmt) return `${startFmt} → চলমান`;
    if (endFmt) return `খালি: ${endFmt}`;
    return '—';
  };

  return (
    <div className="space-y-4 pb-12 animate-fadeIn max-w-[1700px] mx-auto">
      {/* 1. Header Bar — Exact Out of Unit Format */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border p-4 rounded-xl shadow-sm ${
          isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 shrink-0">
            <Home className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className={`text-lg font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Family Man State
              </h1>
              <span
                className={`text-xs font-mono font-bold px-2 py-0.5 rounded border ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {inLivingCount + outLivingCount} জন তালিকাভুক্ত
              </span>
            </div>
            <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              সপরিবারে সেনানিবাসের বাহিরে ({outLivingCount} জন) ও সরকারি পারিবারিক বাসস্থানে ({inLivingCount} জন) বসবাসরত সেনাসদস্যদের তালিকা
            </p>
          </div>
        </div>
      </div>

      {/* 2. CATEGORY SELECTOR CARDS — Exact Out of Unit Top Horizontal Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <button
          type="button"
          onClick={() => {
            setActiveLivingTab('Out Living');
            setRankGroupFilter('All');
            setExpiryFilter('All');
          }}
          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
            activeLivingTab === 'Out Living'
              ? isLight
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-sm ring-1 ring-emerald-400'
                : 'bg-emerald-600/20 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/40'
              : isLight
              ? 'bg-white border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-slate-950 shadow-sm'
              : 'bg-slate-900/80 border-slate-800 hover:border-emerald-500/40 text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className={`text-[11px] font-mono font-bold block truncate ${
            activeLivingTab === 'Out Living' ? (isLight ? 'text-emerald-900' : 'text-emerald-300') : ''
          }`}>
            Out Living
          </span>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-lg font-bold font-mono tabular-nums ${
              activeLivingTab === 'Out Living'
                ? isLight ? 'text-emerald-900' : 'text-emerald-300'
                : isLight ? 'text-slate-900' : 'text-white'
            }`}>
              {outLivingCount}
            </span>
            <span className="text-[10px] font-mono text-slate-500">বাহিরে</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => {
            setActiveLivingTab('In Living');
            setRankGroupFilter('All');
            setExpiryFilter('All');
          }}
          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
            activeLivingTab === 'In Living'
              ? isLight
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-sm ring-1 ring-emerald-400'
                : 'bg-emerald-600/20 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/40'
              : isLight
              ? 'bg-white border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-slate-950 shadow-sm'
              : 'bg-slate-900/80 border-slate-800 hover:border-emerald-500/40 text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className={`text-[11px] font-mono font-bold block truncate ${
            activeLivingTab === 'In Living' ? (isLight ? 'text-emerald-900' : 'text-emerald-300') : ''
          }`}>
            In Living
          </span>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-lg font-bold font-mono tabular-nums ${
              activeLivingTab === 'In Living'
                ? isLight ? 'text-emerald-900' : 'text-emerald-300'
                : isLight ? 'text-slate-900' : 'text-white'
            }`}>
              {inLivingCount}
            </span>
            <span className="text-[10px] font-mono text-slate-500">কোয়ার্টার</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setExpiryFilter('All')}
          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
            expiryFilter === 'All'
              ? isLight
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-sm ring-1 ring-emerald-400'
                : 'bg-emerald-600/20 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/40'
              : isLight
              ? 'bg-white border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-slate-950 shadow-sm'
              : 'bg-slate-900/80 border-slate-800 hover:border-emerald-500/40 text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className={`text-[11px] font-mono font-bold block truncate ${
            expiryFilter === 'All' ? (isLight ? 'text-emerald-900' : 'text-emerald-300') : ''
          }`}>
            সব মেয়াদ
          </span>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-lg font-bold font-mono tabular-nums ${
              expiryFilter === 'All'
                ? isLight ? 'text-emerald-900' : 'text-emerald-300'
                : isLight ? 'text-slate-900' : 'text-white'
            }`}>
              {activeTabStats.total}
            </span>
            <span className="text-[10px] font-mono text-slate-500">Total</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setExpiryFilter('Soon')}
          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
            expiryFilter === 'Soon'
              ? isLight
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-sm ring-1 ring-emerald-400'
                : 'bg-emerald-600/20 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/40'
              : isLight
              ? 'bg-white border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-slate-950 shadow-sm'
              : 'bg-slate-900/80 border-slate-800 hover:border-emerald-500/40 text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className={`text-[11px] font-mono font-bold block truncate ${
            expiryFilter === 'Soon' ? (isLight ? 'text-emerald-900' : 'text-emerald-300') : ''
          }`}>
            ৩০ দিনে শেষ
          </span>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-lg font-bold font-mono tabular-nums ${
              expiryFilter === 'Soon'
                ? isLight ? 'text-emerald-900' : 'text-emerald-300'
                : activeTabStats.soonCount > 0
                ? 'text-amber-500'
                : 'text-slate-400'
            }`}>
              {activeTabStats.soonCount}
            </span>
            <span className="text-[10px] font-mono text-slate-500">Soon</span>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setExpiryFilter('Expired')}
          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
            expiryFilter === 'Expired'
              ? isLight
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-sm ring-1 ring-emerald-400'
                : 'bg-emerald-600/20 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/40'
              : isLight
              ? 'bg-white border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-slate-950 shadow-sm'
              : 'bg-slate-900/80 border-slate-800 hover:border-emerald-500/40 text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className={`text-[11px] font-mono font-bold block truncate ${
            expiryFilter === 'Expired' ? (isLight ? 'text-emerald-900' : 'text-emerald-300') : ''
          }`}>
            মেয়াদ উত্তীর্ণ
          </span>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-lg font-bold font-mono tabular-nums ${
              expiryFilter === 'Expired'
                ? isLight ? 'text-emerald-900' : 'text-emerald-300'
                : activeTabStats.expiredCount > 0
                ? 'text-rose-500'
                : 'text-slate-400'
            }`}>
              {activeTabStats.expiredCount}
            </span>
            <span className="text-[10px] font-mono text-slate-500">Over</span>
          </div>
        </button>
      </div>

      {/* 3. Selected Category Roster Panel — Exact Out of Unit Box Format */}
      <div
        className={`border rounded-xl p-4 space-y-3 ${
          isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
        }`}
      >
        {/* Roster Header */}
        <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {activeLivingTab === 'Out Living'
                  ? 'Out Living Personnel'
                  : 'In Living Personnel'}
              </h3>
              <span
                className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {filteredRoster.length} জন তালিকাভুক্ত
              </span>
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                  isLight
                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                {activeLivingTab}
              </span>
              {isSaving && (
                <span className="text-[11px] font-mono text-emerald-500">সংরক্ষণ হচ্ছে...</span>
              )}
            </div>
            <p className={`text-xs mt-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              {activeLivingTab === 'Out Living'
                ? 'সপরিবারে সেনানিবাসের বাহিরে বসবাসরত সেনাসদস্যদের নামীয় তালিকা'
                : 'সপরিবারে সরকারি পারিবারিক বাসস্থানে বসবাসরত সেনাসদস্যদের নামীয় তালিকা'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap shrink-0 print:hidden">
            <button
              type="button"
              onClick={loadFromSupabase}
              className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                isLight
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
              }`}
              title="ডাটাবেজ থেকে রিফ্রেশ করুন"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-emerald-500 ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            {!isGuest && currentUser.role === 'Admin' && (
              <button
                type="button"
                onClick={handleRestoreOfficialList}
                title="আপলোডকৃত অফিসিয়াল ৯৩ জনের তালিকা পুনরায় লোড করুন"
                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                  isLight
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                }`}
              >
                <Database className="w-3.5 h-3.5 text-emerald-500" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setIsPrintSheetOpen(true)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 shadow-xs cursor-pointer ${
                isLight
                  ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                  : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
              }`}
              title="এই পেজের তালিকা প্রিন্ট করুন"
            >
              <Printer className="w-3.5 h-3.5 text-emerald-500" />
              <span>
                Print List
                {batteryFilter !== 'All' ? ` (${batteryFilter.replace(' Bty', '')})` : ''}
              </span>
            </button>

            {!isGuest && (
              <button
                type="button"
                onClick={() => {
                  setTargetLivingType(activeLivingTab);
                  setIsAddingSoldier((prev) => !prev);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                {isAddingSoldier ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                <span>{isAddingSoldier ? 'বাতিল করুন' : 'সৈনিক যুক্ত করুন'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Collapsible Assign Soldier Panel — Exact Out of Unit Format */}
        {isAddingSoldier && !isGuest && (
          <div
            className={`border rounded-xl p-4 space-y-4 animate-fadeIn ${
              isLight
                ? 'bg-emerald-50/40 border-emerald-300'
                : 'bg-slate-950/90 border-emerald-500/40'
            }`}
          >
            <div className={`flex items-center justify-between border-b pb-2.5 ${isLight ? 'border-emerald-200' : 'border-slate-800'}`}>
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-500" />
                <h4 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  ফ্যামিলি ম্যান এন্ট্রি ({targetLivingType})
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setIsAddingSoldier(false)}
                className={`p-1 rounded-lg transition-colors cursor-pointer ${
                  isLight
                    ? 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
                    : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleAddSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    Category *
                  </label>
                  <select
                    value={targetLivingType}
                    onChange={(e) => setTargetLivingType(e.target.value as LivingCategory)}
                    className={`w-full border rounded-lg px-2.5 py-2 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                      isLight
                        ? 'bg-white border-slate-300 text-slate-900'
                        : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  >
                    <option value="Out Living">Out Living (বাহিরে)</option>
                    <option value="In Living">In Living (কোয়ার্টার)</option>
                  </select>
                </div>

                <div className="sm:col-span-2 relative" ref={searchContainerRef}>
                  <div className="flex items-center justify-between mb-1">
                    <label className={`block text-xs font-mono ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      Search Soldier (আর্মি নং বা নাম লিখুন) *
                    </label>
                    {selectedSoldier && (
                      <span className="text-[10px] font-mono text-emerald-500 font-bold flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" />
                        সৈন্য নির্বাচিত হয়েছে
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <Search className={`w-3.5 h-3.5 absolute left-2.5 top-2.5 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                    <input
                      type="text"
                      required
                      placeholder="Type Army No or Name (e.g. 1452 or Rahim)..."
                      value={soldierSearchQuery}
                      onFocus={() => setIsSuggestionsOpen(true)}
                      onChange={handleSearchInputChange}
                      autoComplete="off"
                      className={`w-full border rounded-lg pl-8 pr-8 py-2 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                        isLight
                          ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                          : 'bg-slate-900 border-slate-700 text-white placeholder-slate-500'
                      }`}
                    />
                    {soldierSearchQuery && (
                      <button
                        type="button"
                        onClick={handleClearSelectedSoldier}
                        className={`absolute right-2.5 top-2.5 p-0.5 rounded cursor-pointer ${
                          isLight ? 'text-slate-400 hover:text-slate-800' : 'text-slate-400 hover:text-white'
                        }`}
                        title="Clear selection"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {isSuggestionsOpen && (
                    <div
                      className={`absolute left-0 right-0 top-full mt-1.5 z-40 border rounded-xl shadow-2xl max-h-60 overflow-y-auto divide-y ${
                        isLight
                          ? 'bg-white border-slate-200 divide-slate-100'
                          : 'bg-slate-950 border-slate-700 divide-slate-800/80'
                      }`}
                    >
                      <div
                        className={`px-3 py-1.5 text-[10px] font-mono flex items-center justify-between border-b sticky top-0 z-10 ${
                          isLight
                            ? 'bg-slate-50 text-slate-500 border-slate-200'
                            : 'bg-slate-900 text-slate-400 border-slate-800'
                        }`}
                      >
                        <span>সাজেশন তালিকা থেকে সৈন্য নির্বাচন করুন</span>
                        <span>{suggestedSoldiers.length} জন ম্যাচ করেছে</span>
                      </div>
                      {suggestedSoldiers.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-500 font-mono">
                          কোনো সৈন্যের নাম বা নম্বর মেলেনি
                        </div>
                      ) : (
                        suggestedSoldiers.map((s) => {
                          const isSelected = s.id === selectedPersonnelId;
                          const alreadyListed = existingPersonnelIds.has(s.id);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => handleSelectSoldier(s)}
                              className={`w-full text-left px-3 py-2 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? isLight
                                    ? 'bg-emerald-50 border-l-2 border-emerald-500'
                                    : 'bg-emerald-600/20 border-l-2 border-emerald-500'
                                  : isLight
                                  ? 'hover:bg-slate-50'
                                  : 'hover:bg-slate-900'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className={`font-mono font-bold text-xs shrink-0 ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                                  {s.snkNo}
                                </span>
                                <RankBadge rank={s.rk} trade={s.trade} size="sm" />
                                <span className={`font-bold text-xs truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                  {formatPersonName(s.name)}
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                    isLight
                                      ? 'bg-slate-100 text-slate-700 border-slate-200'
                                      : 'bg-slate-800 text-slate-300 border-slate-700'
                                  }`}
                                >
                                  {s.battery}
                                </span>
                                {alreadyListed && (
                                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-500">
                                    তালিকাভুক্ত
                                  </span>
                                )}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              </div>

              {selectedSoldier && (
                <div
                  className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs font-mono ${
                    isLight
                      ? 'bg-white border-emerald-300'
                      : 'bg-slate-900 border-emerald-500/40'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <RankBadge rank={selectedSoldier.rk} trade={selectedSoldier.trade} size="sm" />
                        <span className={`font-bold text-sm ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          {formatPersonName(selectedSoldier.name)}
                        </span>
                        <span className={`font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                          (Army No: {selectedSoldier.snkNo})
                        </span>
                      </div>
                      <div className={`flex items-center gap-2 mt-0.5 text-[11px] flex-wrap ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                        <span>ব্যাটারি: <strong className={isLight ? 'text-slate-900' : 'text-white'}>{selectedSoldier.battery}</strong></span>
                        <span>•</span>
                        <span>বর্তমান অবস্থান: <strong className="text-emerald-500">{selectedSoldier.status || 'In Unit'}</strong></span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearSelectedSoldier}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-mono border cursor-pointer shrink-0 ${
                      isLight
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
                    }`}
                  >
                    Change Soldier
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    আবেদনের তারিখ
                  </label>
                  <input
                    type="date"
                    value={applicationDate}
                    onChange={(e) => setApplicationDate(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    বরাদ্দের তারিখ
                  </label>
                  <input
                    type="date"
                    value={allotmentDate}
                    onChange={(e) => setAllotmentDate(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    দখলের তারিখ *
                  </label>
                  <input
                    type="date"
                    required
                    value={sinceDate}
                    onChange={(e) => setSinceDate(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    খালির তারিখ
                  </label>
                  <input
                    type="date"
                    value={expiryDate}
                    onChange={(e) => setExpiryDate(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    বাসা নম্বর / ঠিকানা
                  </label>
                  <input
                    type="text"
                    placeholder={
                      targetLivingType === 'In Living'
                        ? 'যেমন: সেনানীড় ৩/ডি বা ঊর্মি-২ বি'
                        : 'যেমন: বাসা নম্বর বা এলাকার ঠিকানা'
                    }
                    value={quarterOrAddress}
                    onChange={(e) => setQuarterOrAddress(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-emerald-500 ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    মন্তব্য (Remarks)
                  </label>
                  <input
                    type="text"
                    placeholder="মন্তব্য লিখুন..."
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-emerald-500 ${
                      isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  />
                </div>
              </div>

              <div className={`flex items-center justify-end gap-2 pt-2 border-t ${isLight ? 'border-emerald-200' : 'border-slate-800'}`}>
                <button
                  type="button"
                  onClick={() => setIsAddingSoldier(false)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-mono cursor-pointer ${
                    isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                  }`}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>সংরক্ষণ করুন</span>
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Filter & Search Bar — Exact Out of Unit Bar */}
        <div
          className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2.5 rounded-lg border print:hidden ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
          }`}
        >
          <div className="flex items-center gap-1 text-xs flex-wrap">
            {!isBsm && (
              <button
                type="button"
                onClick={() => setBatteryFilter('All')}
                className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                  batteryFilter === 'All'
                    ? 'bg-emerald-600 text-white font-semibold'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                }`}
              >
                সব
              </button>
            )}
            {(isBsm && assignedBty ? [assignedBty as Battery] : ALL_BATTERIES).map((bty) => (
              <button
                key={bty}
                type="button"
                onClick={() => setBatteryFilter(bty)}
                className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                  batteryFilter === bty
                    ? 'bg-emerald-600 text-white font-semibold'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                }`}
              >
                {bty.replace(' Bty', '')}
              </button>
            ))}

            <span className={`mx-1 h-3.5 w-px ${isLight ? 'bg-slate-300' : 'bg-slate-700'}`} />

            {(['All', ...RANK_GROUPS] as const).map((grp) => (
              <button
                key={grp}
                type="button"
                onClick={() => setRankGroupFilter(grp)}
                className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                  rankGroupFilter === grp
                    ? 'bg-emerald-600 text-white font-semibold'
                    : isLight
                    ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                }`}
              >
                {grp === 'All' ? 'সব পদবী' : grp}
              </button>
            ))}
          </div>

          <div className="relative">
            <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
            <input
              type="text"
              placeholder="সেনা নং, নাম বা বাসা খুঁজুন..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`pl-8 pr-2.5 py-1 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 w-full sm:w-64 ${
                isLight
                  ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                  : 'bg-slate-900 border-slate-800 text-slate-200 placeholder-slate-500'
              }`}
            />
          </div>
        </div>

        {/* Detailed Roster Table — Exact Out of Unit Flat Format */}
        {isLoading ? (
          <div className="py-12 text-center text-xs text-slate-400 font-mono">
            ডাটাবেজ থেকে ফ্যামিলি ম্যান তালিকা লোড হচ্ছে...
          </div>
        ) : filteredRoster.length === 0 ? (
          <div className="py-12 text-center space-y-2.5">
            <div
              className={`w-10 h-10 mx-auto rounded-lg flex items-center justify-center ${
                isLight ? 'bg-slate-100 text-slate-400' : 'bg-slate-800 text-slate-500'
              }`}
            >
              <AlertCircle className="w-5 h-5" />
            </div>
            <p className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
              এই ফিল্টারে বর্তমানে কোনো সদস্য তালিকাভুক্ত নেই।
            </p>
            {(batteryFilter !== 'All' || rankGroupFilter !== 'All' || expiryFilter !== 'All' || searchQuery.trim()) && (
              <button
                type="button"
                onClick={() => {
                  if (!(isBsm && assignedBty)) setBatteryFilter('All');
                  setRankGroupFilter('All');
                  setExpiryFilter('All');
                  setSearchQuery('');
                }}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
              >
                সব ফিল্টার রিসেট করুন
              </button>
            )}
          </div>
        ) : (
          <div className={`overflow-x-auto rounded-lg border ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr
                  className={`border-b text-[11px] uppercase tracking-wider font-mono ${
                    isLight
                      ? 'border-slate-200 bg-slate-100 text-slate-700'
                      : 'border-slate-800 bg-slate-950/70 text-slate-400'
                  }`}
                >
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3">সেনা নং</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                  <th className="py-2.5 px-3">পদবি, ট্রেড ও নাম</th>
                  <th className="py-2.5 px-3">ব্যাটারী</th>
                  <th className="py-2.5 px-3">ক্যাটাগরি</th>
                  <th className="py-2.5 px-3">বাসা / ঠিকানা</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">তারিখ (দিন-মাস-বছর)</th>
                  <th className="py-2.5 px-2 whitespace-nowrap w-[104px] text-center">সময়কাল</th>
                  <th className="py-2.5 px-3 min-w-[160px]">মন্তব্য (Remarks)</th>
                  <th className="py-2.5 px-3 text-right print:hidden">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody
                className={`divide-y ${
                  isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                }`}
              >
                {filteredRoster.map((item, idx) => {
                  const livePerson =
                    personnelMap.get(item.personnelId) ||
                    personnelMap.get((item.snkNo || '').toLowerCase());
                  const rankCat: FamilyManRankGroup =
                    item.rankCategory || inferRankCategory(item.rk, item.banglaFullTitle);
                  const durInfo = computeOutOfUnitDuration(item.sinceDate, item.expiryDate);
                  const displayBattery = livePerson?.battery || item.battery;
                  const displayName = livePerson?.name
                    ? formatPersonName(livePerson.name)
                    : formatPersonName(item.banglaFullTitle || item.name);
                  const appFmt = item.applicationDate ? formatDateDMY(item.applicationDate) : '';
                  const allotFmt = item.allotmentDate ? formatDateDMY(item.allotmentDate) : '';

                  if (inlineEditingRecordId === item.id) {
                    const liveEditDur = computeOutOfUnitDuration(editSinceDate, editExpiryDate);
                    return (
                      <tr
                        key={item.id}
                        className={
                          isLight
                            ? 'bg-emerald-50 border-y border-emerald-300 shadow-inner'
                            : 'bg-emerald-950/30 border-y border-emerald-500/60 shadow-inner'
                        }
                      >
                        <td className="py-2 px-3 text-center font-mono text-[11px]">{idx + 1}</td>
                        <td className={`py-2 px-3 font-mono font-bold whitespace-nowrap ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                          {item.snkNo}
                        </td>
                        <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {livePerson?.batch || '—'}
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            {livePerson && <RankBadge rank={livePerson.rk} trade={livePerson.trade} size="sm" />}
                            <input
                              type="text"
                              autoFocus
                              value={editBanglaTitle}
                              onChange={(e) => setEditBanglaTitle(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEditRecord(item);
                                if (e.key === 'Escape') cancelInlineEditRecord();
                              }}
                              placeholder="সেনা নং, পদবী এবং নাম"
                              className={`min-w-[170px] border border-emerald-500 rounded px-2 py-1 text-xs focus:outline-none ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                              }`}
                            />
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap font-mono">{displayBattery}</td>
                        <td className="py-1.5 px-2 whitespace-nowrap">
                          <div className="flex flex-col gap-1">
                            <select
                              value={editRankCategory}
                              onChange={(e) => setEditRankCategory(e.target.value as FamilyManRankGroup)}
                              className={`border border-emerald-500 rounded px-1.5 py-0.5 text-[11px] font-bold cursor-pointer ${
                                isLight ? 'bg-white text-emerald-800' : 'bg-slate-900 text-emerald-300'
                              }`}
                            >
                              {RANK_GROUPS.map((g) => (
                                <option key={g} value={g}>
                                  {g}
                                </option>
                              ))}
                            </select>
                            <select
                              value={editLivingType}
                              onChange={(e) => setEditLivingType(e.target.value as LivingCategory)}
                              className={`border border-emerald-500 rounded px-1.5 py-0.5 text-[10px] font-mono cursor-pointer ${
                                isLight ? 'bg-white text-slate-800' : 'bg-slate-900 text-slate-200'
                              }`}
                            >
                              <option value="Out Living">Out Living</option>
                              <option value="In Living">In Living</option>
                            </select>
                          </div>
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={editQuarter}
                            onChange={(e) => setEditQuarter(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveInlineEditRecord(item);
                              if (e.key === 'Escape') cancelInlineEditRecord();
                            }}
                            placeholder="বাসা নম্বর / ঠিকানা"
                            className={`w-full min-w-[140px] border border-emerald-500 rounded px-2 py-1 text-xs focus:outline-none ${
                              isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                            }`}
                          />
                        </td>
                        <td className="py-1.5 px-2 whitespace-nowrap">
                          <div className="flex flex-col gap-1 min-w-[135px]">
                            <div className="flex items-center gap-1">
                              <span className="text-[9px] font-mono opacity-70 w-7">দখল</span>
                              <input
                                type="date"
                                value={/^\d{4}-\d{2}-\d{2}$/.test(editSinceDate) ? editSinceDate : ''}
                                onChange={(e) => setEditSinceDate(e.target.value)}
                                className={`flex-1 border border-emerald-500 rounded px-1 py-0.5 text-[10px] font-mono ${
                                  isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                }`}
                              />
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="text-[9px] font-mono opacity-70 w-7">খালি</span>
                              <input
                                type="date"
                                value={/^\d{4}-\d{2}-\d{2}$/.test(editExpiryDate) ? editExpiryDate : ''}
                                onChange={(e) => setEditExpiryDate(e.target.value)}
                                className={`flex-1 border border-emerald-500 rounded px-1 py-0.5 text-[10px] font-mono ${
                                  isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                }`}
                              />
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="text-[9px] font-mono opacity-70 w-7">আবে</span>
                              <input
                                type="text"
                                value={editApplicationDate}
                                onChange={(e) => setEditApplicationDate(e.target.value)}
                                placeholder="DD-MM-YYYY"
                                className={`flex-1 border border-emerald-500 rounded px-1 py-0.5 text-[10px] font-mono ${
                                  isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                }`}
                              />
                            </div>
                            <div className="flex items-center gap-1">
                              <span className="text-[9px] font-mono opacity-70 w-7">বরা</span>
                              <input
                                type="date"
                                value={/^\d{4}-\d{2}-\d{2}$/.test(editAllotmentDate) ? editAllotmentDate : ''}
                                onChange={(e) => setEditAllotmentDate(e.target.value)}
                                className={`flex-1 border border-emerald-500 rounded px-1 py-0.5 text-[10px] font-mono ${
                                  isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                }`}
                              />
                            </div>
                          </div>
                        </td>
                        <td className="py-1.5 px-1.5 w-[104px] text-center text-[10px] font-mono">
                          <span
                            className={`inline-block font-bold leading-tight ${
                              liveEditDur.statusKind === 'overdue'
                                ? isLight ? 'text-rose-700' : 'text-rose-400'
                                : liveEditDur.statusKind === 'today'
                                ? isLight ? 'text-emerald-700' : 'text-emerald-300'
                                : liveEditDur.statusKind === 'remaining'
                                ? isLight ? 'text-amber-800' : 'text-amber-300'
                                : isLight ? 'text-slate-700' : 'text-slate-200'
                            }`}
                          >
                            {liveEditDur.singleTextBn}
                          </span>
                        </td>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            placeholder="মন্তব্য"
                            value={editRemarks}
                            onChange={(e) => setEditRemarks(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveInlineEditRecord(item);
                              if (e.key === 'Escape') cancelInlineEditRecord();
                            }}
                            className={`w-full min-w-[130px] border border-emerald-500 rounded px-2 py-1 text-[11px] focus:outline-none ${
                              isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                            }`}
                          />
                        </td>
                        <td className="py-1.5 px-3 text-right whitespace-nowrap print:hidden">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => saveInlineEditRecord(item)}
                              title="সংরক্ষণ করুন (Enter)"
                              className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white shadow cursor-pointer transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={cancelInlineEditRecord}
                              title="বাতিল (Esc)"
                              className={`p-1.5 rounded cursor-pointer transition-colors ${
                                isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                              }`}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  }

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}`}
                    >
                      <td className="py-2.5 px-3 text-center font-mono text-[11px] text-slate-500">
                        {idx + 1}
                      </td>
                      <td className={`py-2.5 px-3 font-mono font-bold whitespace-nowrap ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                        {item.snkNo}
                      </td>
                      <td className={`py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {livePerson?.batch || '—'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          {livePerson && <RankBadge rank={livePerson.rk} trade={livePerson.trade} size="sm" />}
                          {onViewDossier && livePerson ? (
                            <button
                              type="button"
                              onClick={() => onViewDossier(livePerson)}
                              className={`font-medium hover:underline cursor-pointer text-left transition-colors ${
                                isLight ? 'text-slate-900 hover:text-emerald-700' : 'text-white hover:text-emerald-400'
                              }`}
                              title="ক্লিক করে ডসিয়ার দেখুন"
                            >
                              {displayName}
                            </button>
                          ) : (
                            <span className="font-medium">{displayName}</span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono border ${
                            isLight
                              ? 'bg-slate-100 text-slate-800 border-slate-300'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}
                        >
                          {displayBattery}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${getRankGroupBadgeClass(
                            rankCat
                          )}`}
                        >
                          {rankCat}
                        </span>
                      </td>
                      <td className={`py-2.5 px-3 max-w-[210px] ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        <div className="flex items-center gap-1 text-[11px]">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate" title={item.quarterOrAddress || '—'}>
                            {item.quarterOrAddress || '—'}
                          </span>
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                        <div className={`flex items-center gap-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          <Calendar className="w-3 h-3 text-emerald-500 shrink-0" />
                          <span>{formatFamilyDateRange(item)}</span>
                        </div>
                        {(appFmt || allotFmt) && (
                          <div className={`text-[10px] mt-0.5 pl-4 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {appFmt ? `আবে: ${appFmt}` : ''}
                            {appFmt && allotFmt ? ' • ' : ''}
                            {allotFmt ? `বরা: ${allotFmt}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-2 px-1.5 w-[104px] text-center font-mono text-[10px]">
                        {durInfo.singleTextBn !== '—' ? (
                          <span
                            className={`inline-block px-1.5 py-0.5 rounded font-bold border leading-tight ${
                              durInfo.statusKind === 'remaining'
                                ? isLight
                                  ? 'bg-amber-100 text-amber-900 border-amber-300'
                                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : durInfo.statusKind === 'today'
                                ? isLight
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : durInfo.statusKind === 'overdue'
                                ? isLight
                                  ? 'bg-rose-100 text-rose-900 border-rose-300'
                                  : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : isLight
                                ? 'bg-slate-100 text-slate-800 border-slate-300'
                                : 'bg-slate-800 text-slate-200 border-slate-700'
                            }`}
                          >
                            {durInfo.singleTextBn}
                          </span>
                        ) : (
                          <span className="text-slate-500 text-[10px]">—</span>
                        )}
                      </td>
                      <td className="py-2 px-3">
                        <InlineRemarksCell
                          value={item.remarks || ''}
                          isLight={isLight}
                          readOnly={isGuest}
                          onSave={async (val) => {
                            const nextList = records.map((r) =>
                              r.id === item.id
                                ? {
                                    ...r,
                                    remarks: val,
                                    updatedAt: new Date().toISOString(),
                                  }
                                : r
                            );
                            await persistRecords(nextList);
                            showNotification('মন্তব্য সফলভাবে সংরক্ষণ করা হয়েছে।');
                          }}
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap print:hidden">
                        <div className="flex items-center justify-end gap-1">
                          {!isGuest ? (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSwitchLivingType(item)}
                                className="p-1.5 rounded hover:bg-emerald-500/20 text-slate-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                title={
                                  item.livingType === 'In Living'
                                    ? 'Out Living-এ স্থানান্তর করুন'
                                    : 'In Living-এ স্থানান্তর করুন'
                                }
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startInlineEditRecord(item)}
                                className="p-1.5 rounded hover:bg-emerald-500/20 text-slate-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                title="সরাসরি এডিট করুন"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveRecord(item)}
                                className="p-1.5 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                                title="তালিকা থেকে বাদ দিন"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="text-slate-500 text-xs">—</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Official Print Sheet Modal */}
      <FamilyManPrintSheet
        isOpen={isPrintSheetOpen}
        onClose={() => setIsPrintSheetOpen(false)}
        records={batteryScopedRecords}
        defaultTab={activeLivingTab}
      />
    </div>
  );
};

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import {
  OutOfUnitCategory,
  OUT_OF_UNIT_CATEGORIES,
  Battery,
  ALL_BATTERIES,
  Personnel,
  normalizeBattery,
  matchesBatteryFilter,
} from '../types';
import { sortBySeniority } from '../utils/seniorityUtils';
import { RankBadge } from '../components/common/RankBadge';
import { InlineRemarksCell } from '../components/common/InlineRemarksCell';
import { exportOutOfUnitToPdf } from '../utils/nominalExport';
import { computeOutOfUnitDuration } from '../utils/dateUtils';
import {
  RegimentNominalMatrix,
  ActiveMatrixSelection,
  matchesMatrixSelection,
} from '../components/personnel/RegimentNominalMatrix';
import {
  ArrowRightLeft,
  Plus,
  Search,
  MapPin,
  User,
  X,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Printer,
  Edit3,
  Trash2,
  Check,
} from 'lucide-react';

interface OutOfUnitPageProps {
  onViewDossier?: (p: Personnel) => void;
  onOpenPrintModal?: () => void;
}

const classifyOutOfUnitCategory = (p: Personnel): OutOfUnitCategory | null => {
  if (!p) return null;

  const rawStatus = (p.status || '').trim();
  const statusLower = rawStatus.toLowerCase();
  const isExplicitlyInUnit = statusLower === 'in unit' || statusLower === 'present';

  // If explicitly marked In Unit/Present without an explicit outOfUnitCategory, never pull back into Out of Unit
  if (isExplicitlyInUnit && !p.outOfUnitCategory) {
    return null;
  }

  if (p.outOfUnitCategory) {
    return p.outOfUnitCategory;
  }

  const rawDetails = p.statusDetails || '';
  const detailsLower = rawDetails.toLowerCase();
  const locLower = (p.outOfUnitLocation || '').toLowerCase();

  if (rawStatus === 'FDMN' || /\bfdmn\b/i.test(rawDetails) || detailsLower.includes('হোয়াইকং') || locLower.includes('হোয়াইকং')) {
    return 'FDMN';
  }
  if (rawStatus === 'CMH/Sick' || rawStatus === 'CMH') {
    return 'CMH';
  }
  if (rawStatus === 'Course/Trg' || rawStatus === 'Course') {
    return 'Course';
  }
  if (rawStatus === 'P/Lve' || p.leaveType === 'P/Lve') {
    return 'P/Lve';
  }
  if (rawStatus === 'C/Lve' || p.leaveType === 'C/Lve') {
    return 'C/Lve';
  }
  if (rawStatus === 'Leave') {
    return /\bp\/lve\b/i.test(rawDetails) ? 'P/Lve' : 'C/Lve';
  }
  if (rawStatus === 'Att' || rawStatus === 'Attached Out') {
    return 'Att';
  }
  if (rawStatus === 'ERE' || /\bere\b/i.test(rawDetails)) {
    return 'ERE';
  }
  if (rawStatus === 'Msn' || /\b(mission|un\s*mission|msn)\b/i.test(rawDetails)) {
    return 'Msn';
  }
  if (
    rawStatus === 'Comd' ||
    rawStatus === 'Temp Duty' ||
    Boolean(p.comdAssignment) ||
    /\bcomd\b/i.test(rawDetails)
  ) {
    return 'Comd';
  }

  return null;
};

export const OutOfUnitPage: React.FC<OutOfUnitPageProps> = ({ onViewDossier, onOpenPrintModal }) => {
  const {
    personnelList,
    currentUser,
    assignOutOfUnit,
    cancelOutOfUnit,
    activeOutOfUnitCategory,
    setActiveOutOfUnitCategory,
    updatePersonnel,
    showNotification,
    ranksList,
    authEstablishmentList,
    isGuest,
    theme,
  } = useApp();
  const isLight = theme === 'light';
  const rosterPanelRef = useRef<HTMLDivElement>(null);

  const isBsm = ['P BSM', 'Q BSM', 'R BSM', 'HQ BSM', 'EME JCO', 'BSM'].includes(currentUser.role);
  const rawAssignedBty = currentUser.assignedBattery;
  const assignedBty = rawAssignedBty ? (normalizeBattery(rawAssignedBty) as Battery) : undefined;

  const [currentCategory, setCurrentCategory] = useState<OutOfUnitCategory | 'ALL'>(
    activeOutOfUnitCategory || 'ALL'
  );
  const [selectedBattery, setSelectedBattery] = useState<Battery | 'All'>(
    isBsm && assignedBty ? assignedBty : 'All'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [matrixSelection, setMatrixSelection] = useState<ActiveMatrixSelection | null>(null);
  const [isAddingSoldier, setIsAddingSoldier] = useState(false);

  const handleSelectMatrixCell = (selection: ActiveMatrixSelection | null) => {
    setMatrixSelection(selection);
    if (selection) {
      setTimeout(() => {
        rosterPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  // Inline editing state: row edits directly in the table with no popup window
  const [inlineEditingPersonId, setInlineEditingPersonId] = useState<string | null>(null);
  const [inlineCategory, setInlineCategory] = useState<OutOfUnitCategory>('Comd');
  const [inlineLocation, setInlineLocation] = useState('');
  const [inlineStartDate, setInlineStartDate] = useState('');
  const [inlineEndDate, setInlineEndDate] = useState('');
  const [inlineAuthority, setInlineAuthority] = useState('');
  const [inlineRemarks, setInlineRemarks] = useState('');

  const startInlineEdit = (person: Personnel) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে তথ্য পরিবর্তন করা যাবে না (View-Only)।');
      return;
    }
    setInlineEditingPersonId(person.id);
    const cat = classifyOutOfUnitCategory(person) || 'Comd';
    setInlineCategory(cat);
    setInlineLocation(
      person.outOfUnitLocation ||
        person.location ||
        person.leaveAddress ||
        person.courseName ||
        person.hospitalName ||
        person.comdAssignment ||
        ''
    );
    const start =
      person.outOfUnitStartDate ||
      person.startDate ||
      person.leaveFrom ||
      person.courseFrom ||
      person.admissionDate ||
      person.comdFrom ||
      new Date().toISOString().split('T')[0];
    setInlineStartDate(start);
    const end =
      person.outOfUnitEndDate ||
      person.endDate ||
      person.leaveTo ||
      person.courseTo ||
      person.comdTo ||
      '';
    setInlineEndDate(end);
    setInlineAuthority(
      person.outOfUnitAuthority ||
        person.authority ||
        person.comdAuthority ||
        ''
    );
    setInlineRemarks(person.outOfUnitRemarks || '');
  };

  const cancelInlineEdit = () => {
    setInlineEditingPersonId(null);
  };

  const saveInlineEdit = (person: Personnel) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে তথ্য পরিবর্তন করা যাবে না (View-Only)।');
      return;
    }

    const isLeave = inlineCategory === 'P/Lve' || inlineCategory === 'C/Lve';
    if (isLeave) {
      if (!inlineStartDate) {
        showNotification('ছুটির ক্ষেত্রে শুরুর তারিখ (Start Date) বাধ্যতামূলক।');
        return;
      }
      if (!inlineEndDate) {
        showNotification('ছুটির ক্ষেত্রে যোগদানের তারিখ (Joining Date) বাধ্যতামূলক।');
        return;
      }
    } else if (!inlineStartDate) {
      showNotification('শুরুর তারিখ (Start Date) প্রদান করুন।');
      return;
    }

    assignOutOfUnit(person.id, inlineCategory, {
      location: inlineLocation.trim() || undefined,
      startDate: inlineStartDate || undefined,
      endDate: inlineEndDate || undefined,
      authority: inlineAuthority.trim() || undefined,
      remarks: inlineRemarks.trim() || undefined,
    });

    setInlineEditingPersonId(null);
  };

  const handleReturnToUnit = (person: Personnel) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে ডিলিট অনুমোদিত নয় (View-Only)।');
      return;
    }
    if (inlineEditingPersonId === person.id) {
      setInlineEditingPersonId(null);
    }
    cancelOutOfUnit(person.id);
  };

  // Form State for Adding Soldier
  const [selectedPersonnelId, setSelectedPersonnelId] = useState('');
  const [targetCategory, setTargetCategory] = useState<OutOfUnitCategory>('Comd');
  const [locationOrName, setLocationOrName] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState('');
  const [authority, setAuthority] = useState('');
  const [remarks, setRemarks] = useState('');
  const [soldierSearchQuery, setSoldierSearchQuery] = useState('');
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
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
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // Category counts
  const categoryCounts = useMemo(() => {
    const counts: Record<OutOfUnitCategory, number> = {
      ERE: 0,
      Msn: 0,
      Att: 0,
      FDMN: 0,
      CMH: 0,
      Course: 0,
      Comd: 0,
      'P/Lve': 0,
      'C/Lve': 0,
    };

    (personnelList || []).forEach((p) => {
      if (!p) return;
      if (selectedBattery !== 'All' && !matchesBatteryFilter(p.battery, selectedBattery)) return;
      const cat = classifyOutOfUnitCategory(p);
      if (cat) {
        counts[cat] = (counts[cat] || 0) + 1;
      }
    });

    return counts;
  }, [personnelList, selectedBattery]);

  const totalOutOfUnitCount = useMemo(() => {
    return Object.values(categoryCounts).reduce((a: number, b: number) => a + b, 0);
  }, [categoryCounts]);

  // Filtered soldiers currently Out Of Unit (or matching selected matrix box)
  const outOfUnitSoldiers = useMemo(() => {
    const raw = (personnelList || []).filter((p) => {
      if (!p) return false;

      if (matrixSelection) {
        if (!matchesMatrixSelection(p, matrixSelection)) return false;
        if (isBsm && assignedBty && !matchesBatteryFilter(p.battery, assignedBty)) return false;
      } else {
        const cat = classifyOutOfUnitCategory(p);
        if (!cat) return false;

        if (currentCategory !== 'ALL' && cat !== currentCategory) {
          return false;
        }

        if (selectedBattery !== 'All' && !matchesBatteryFilter(p.battery, selectedBattery)) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (p.snkNo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.rk || '').toLowerCase().includes(q) ||
          (p.trade || '').toLowerCase().includes(q) ||
          (p.outOfUnitLocation && p.outOfUnitLocation.toLowerCase().includes(q)) ||
          (p.statusDetails && p.statusDetails.toLowerCase().includes(q)) ||
          (p.outOfUnitAuthority && p.outOfUnitAuthority.toLowerCase().includes(q)) ||
          (p.outOfUnitRemarks && p.outOfUnitRemarks.toLowerCase().includes(q))
        );
      }

      return true;
    });

    return sortBySeniority(raw, ranksList);
  }, [personnelList, currentCategory, selectedBattery, searchQuery, ranksList, matrixSelection, isBsm, assignedBty]);

  // Base pool of soldiers for selection
  const baseSoldiers = useMemo(() => {
    const raw = (personnelList || []).filter((p) => {
      if (!p) return false;
      if (isBsm && assignedBty && !matchesBatteryFilter(p.battery, assignedBty)) {
        return false;
      }
      if (selectedBattery !== 'All' && !matchesBatteryFilter(p.battery, selectedBattery)) return false;
      return true;
    });
    return sortBySeniority(raw, ranksList);
  }, [personnelList, selectedBattery, isBsm, assignedBty, ranksList]);

  const suggestedSoldiers = useMemo(() => {
    const q = soldierSearchQuery.toLowerCase().trim();
    if (!q) {
      return baseSoldiers.slice(0, 20);
    }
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
    setSoldierSearchQuery(`${soldier.snkNo} • ${soldier.rk} ${soldier.name}`);
    setIsSuggestionsOpen(false);
  };

  const handleClearSelectedSoldier = () => {
    setSelectedPersonnelId('');
    setSoldierSearchQuery('');
    setIsSuggestionsOpen(false);
  };

  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSoldierSearchQuery(val);
    setIsSuggestionsOpen(true);
    if (selectedPersonnelId) {
      setSelectedPersonnelId('');
    }
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে তথ্য পরিবর্তন করা যাবে না (View-Only)।');
      return;
    }
    if (!selectedPersonnelId) {
      showNotification('অনুগ্রহ করে একজন সৈনিক নির্বাচন করুন।');
      return;
    }

    const targetPerson = personnelList.find((p) => p.id === selectedPersonnelId);
    if (isBsm && assignedBty && targetPerson && !matchesBatteryFilter(targetPerson.battery, assignedBty)) {
      showNotification(`এই সদস্য ${targetPerson.battery}-এর। আপনি শুধুমাত্র ${assignedBty}-এর তথ্য পরিবর্তন করতে পারবেন।`);
      return;
    }

    const isLeave = targetCategory === 'P/Lve' || targetCategory === 'C/Lve';
    if (isLeave) {
      if (!startDate || !endDate) {
        showNotification('ছুটির ক্ষেত্রে শুরুর তারিখ ও যোগদানের তারিখ বাধ্যতামূলক।');
        return;
      }
    } else {
      if (!locationOrName.trim()) {
        showNotification('অনুগ্রহ করে স্থান / গন্তব্য উল্লেখ করুন।');
        return;
      }
      if (!startDate) {
        showNotification('অনুগ্রহ করে শুরুর তারিখ নির্বাচন করুন।');
        return;
      }
    }

    assignOutOfUnit(selectedPersonnelId, targetCategory, {
      location: locationOrName.trim() || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      authority: authority.trim() || undefined,
      remarks: remarks.trim() || undefined,
    });

    setSelectedPersonnelId('');
    setSoldierSearchQuery('');
    setLocationOrName('');
    setAuthority('');
    setRemarks('');
    setEndDate('');
    setIsSuggestionsOpen(false);
    setIsAddingSoldier(false);
  };

  const activeCategoryMeta =
    currentCategory === 'ALL'
      ? null
      : OUT_OF_UNIT_CATEGORIES.find((c) => c.id === currentCategory) || null;

  const handlePrintCurrentList = () => {
    if (outOfUnitSoldiers.length === 0) {
      showNotification('প্রিন্ট করার মতো কোনো তথ্য এই তালিকায় নেই।');
      return;
    }

    const items = outOfUnitSoldiers.map((person) => {
      const cat = classifyOutOfUnitCategory(person) || (person.status || 'In Unit');
      const locationText =
        person.outOfUnitLocation ||
        person.courseName ||
        person.hospitalName ||
        person.leaveAddress ||
        person.comdAssignment ||
        person.statusDetails ||
        '-';
      const startRaw = person.outOfUnitStartDate || person.startDate || person.leaveFrom || person.courseFrom || person.comdFrom;
      const endRaw = person.outOfUnitEndDate || person.endDate || person.leaveTo || person.courseTo || person.comdTo;
      const dur = computeOutOfUnitDuration(startRaw, endRaw, person.admissionDate);

      return {
        snkNo: person.snkNo || '-',
        rk: person.rk || '-',
        trade: person.trade || '',
        name: person.name || '-',
        battery: person.battery || '-',
        category: cat,
        location: locationText,
        dates: dur.dateRangeTextEn,
        duration: dur.singleTextEn,
        authority: person.outOfUnitAuthority || person.comdAuthority || '-',
        remarks: person.outOfUnitRemarks || '-',
      };
    });

    exportOutOfUnitToPdf(items, {
      categoryLabel: matrixSelection
        ? matrixSelection.label
        : currentCategory === 'ALL'
        ? 'All Out of Unit'
        : activeCategoryMeta?.label || currentCategory,
      categoryId: matrixSelection ? matrixSelection.col : currentCategory,
      batteryFilter: matrixSelection ? matrixSelection.subUnit : selectedBattery,
      searchQuery,
    });
    showNotification(`বর্তমান তালিকা (${items.length} জন) PDF হিসেবে ডাউনলোড হয়েছে।`);
  };

  const getCategoryBadgeClass = (cat: string) => {
    switch (cat) {
      case 'CMH':
      case 'AWOL':
      case 'AWOL/OSL':
        return isLight
          ? 'text-red-800 bg-red-50 border-red-200'
          : 'text-red-300 bg-red-500/15 border-red-500/30';
      case 'Course':
        return isLight
          ? 'text-emerald-800 bg-emerald-50 border-emerald-300'
          : 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30';
      case 'Comd':
        return isLight
          ? 'text-amber-800 bg-amber-50 border-amber-300'
          : 'text-amber-300 bg-amber-500/15 border-amber-500/30';
      case 'In Unit':
      case 'Present':
        return isLight
          ? 'text-sky-800 bg-sky-50 border-sky-200'
          : 'text-sky-300 bg-sky-500/15 border-sky-500/30';
      default:
        return isLight
          ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
          : 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30';
    }
  };

  return (
    <div className="space-y-4 pb-12 animate-fadeIn max-w-[1700px] mx-auto">
      {/* 1. Header Bar — Course & Cadre Green Theme */}
      <div
        className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border p-4 rounded-xl shadow-sm ${
          isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 shrink-0">
            <ArrowRightLeft className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className={`text-lg font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Out Of Unit Personnel
              </h1>
              <span
                className={`text-xs font-mono font-bold px-2 py-0.5 rounded border ${
                  isLight
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {totalOutOfUnitCount} জন আউট অব ইউনিট
              </span>
            </div>
            <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              10 Medium Regiment Artillery — ছুটি, সিএমএইচ, কোর্স, মিশন, অ্যাটাচড, এফডিএমএন এবং কমান্ড ডিউটি তালিকা
            </p>
          </div>
        </div>
      </div>

      {/* 1b. Regiment Nominal Strength Matrix Table (Moved to top of Out of Unit) */}
      <RegimentNominalMatrix
        personnelList={personnelList}
        authEstablishmentList={authEstablishmentList}
        activeSelection={matrixSelection}
        onSelectCell={handleSelectMatrixCell}
        isLight={isLight}
      />

      {/* 2. CATEGORY SELECTOR CARDS (Top Horizontal Grid, Emerald Theme) */}
      <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2">
        {/* ALL TAB */}
        <button
          type="button"
          onClick={() => {
            setMatrixSelection(null);
            setCurrentCategory('ALL');
            setActiveOutOfUnitCategory(null);
          }}
          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
            !matrixSelection && currentCategory === 'ALL'
              ? isLight
                ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-sm ring-1 ring-emerald-400'
                : 'bg-emerald-600/20 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/40'
              : isLight
              ? 'bg-white border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-slate-950 shadow-sm'
              : 'bg-slate-900/80 border-slate-800 hover:border-emerald-500/40 text-slate-400 hover:text-slate-200'
          }`}
        >
          <span className={`text-[11px] font-mono font-bold block truncate ${
            !matrixSelection && currentCategory === 'ALL' ? (isLight ? 'text-emerald-900' : 'text-emerald-300') : ''
          }`}>
            All Categories
          </span>
          <div className="mt-1 flex items-baseline justify-between">
            <span className={`text-lg font-bold font-mono tabular-nums ${
              !matrixSelection && currentCategory === 'ALL'
                ? isLight ? 'text-emerald-900' : 'text-emerald-300'
                : isLight ? 'text-slate-900' : 'text-white'
            }`}>
              {totalOutOfUnitCount}
            </span>
            <span className={`text-[10px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>Total</span>
          </div>
        </button>

        {OUT_OF_UNIT_CATEGORIES.map((cat) => {
          const isSelected = !matrixSelection && currentCategory === cat.id;
          const count = categoryCounts[cat.id] || 0;
          return (
            <button
              key={cat.id}
              type="button"
              id={`cat-card-${cat.id.toLowerCase().replace('/', '-')}`}
              onClick={() => {
                setMatrixSelection(null);
                setCurrentCategory(cat.id);
                setActiveOutOfUnitCategory(cat.id);
              }}
              className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? isLight
                    ? 'bg-emerald-50 border-emerald-500 text-emerald-950 shadow-sm ring-1 ring-emerald-400'
                    : 'bg-slate-800 border-emerald-500 text-white shadow-sm ring-1 ring-emerald-500/40'
                  : isLight
                  ? 'bg-white border-slate-200 hover:border-emerald-300 text-slate-700 hover:text-slate-950 shadow-sm'
                  : 'bg-slate-900/80 border-slate-800 hover:border-emerald-500/40 text-slate-400 hover:text-slate-200'
              }`}
            >
              <span className={`text-[11px] font-mono font-bold block truncate ${
                isSelected ? (isLight ? 'text-emerald-900' : 'text-emerald-300') : ''
              }`}>
                {cat.label}
              </span>
              <div className="mt-1 flex items-baseline justify-between">
                <span className={`text-lg font-bold font-mono tabular-nums ${
                  isSelected
                    ? isLight ? 'text-emerald-900' : 'text-emerald-300'
                    : count > 0
                    ? isLight ? 'text-slate-900' : 'text-white'
                    : 'text-slate-400'
                }`}>
                  {count}
                </span>
                <span className={`text-[10px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>{cat.id}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* 3. Selected Category Roster Panel */}
      <div
        ref={rosterPanelRef}
        className={`scroll-mt-4 border rounded-xl p-4 space-y-3 ${
          isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
        }`}
      >
          {/* Active Matrix Cell Filter Banner */}
          {matrixSelection && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg border text-xs ${
                isLight
                  ? 'bg-rose-50 border-rose-200 text-rose-900 shadow-xs'
                  : 'bg-rose-950/40 border-rose-500/40 text-rose-100'
              }`}
            >
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold">নির্বাচিত বক্স:</span>
                <span className="font-mono font-extrabold">{matrixSelection.label}</span>
                <span className="opacity-70">·</span>
                <span className="font-mono font-bold">{outOfUnitSoldiers.length} জন</span>
              </div>
              <button
                type="button"
                onClick={() => setMatrixSelection(null)}
                className={`px-2.5 py-1 rounded-lg font-bold border cursor-pointer transition-colors ${
                  isLight
                    ? 'bg-white border-rose-300 text-rose-700 hover:bg-rose-100'
                    : 'bg-slate-900 border-rose-500/40 text-rose-300 hover:bg-slate-800'
                }`}
              >
                সব দেখুন (Reset)
              </button>
            </div>
          )}

          {/* Roster Header */}
          <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  {matrixSelection
                    ? matrixSelection.label
                    : currentCategory === 'ALL'
                    ? 'All Out-of-Unit Personnel'
                    : `${activeCategoryMeta?.label || currentCategory}`}
                </h3>
                <span
                  className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                    isLight
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                  }`}
                >
                  {outOfUnitSoldiers.length} জন তালিকাভুক্ত
                </span>
                {!matrixSelection && activeCategoryMeta && (
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                      isLight
                        ? 'bg-slate-100 text-slate-700 border-slate-300'
                        : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}
                  >
                    {activeCategoryMeta.id}
                  </span>
                )}
              </div>
              <p className={`text-xs mt-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                {matrixSelection
                  ? 'উপরের টেবিলের নির্বাচিত বক্স অনুযায়ী সদস্যদের নামীয় তালিকা'
                  : activeCategoryMeta?.badge || 'সব ক্যাটাগরির আউট অব ইউনিট সদস্যদের নামীয় তালিকা'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              <button
                type="button"
                id="btn-print-out-of-unit-current"
                onClick={handlePrintCurrentList}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 shadow-xs cursor-pointer ${
                  isLight
                    ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                    : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                }`}
                title="এই পেজের বর্তমান তালিকা PDF প্রিন্ট/ডাউনলোড করুন"
              >
                <Printer className="w-3.5 h-3.5 text-emerald-500" />
                <span>
                  Print List
                  {selectedBattery !== 'All' ? ` (${selectedBattery.replace(' Bty', '')})` : ''}
                </span>
              </button>

              {!isGuest && (
                <button
                  type="button"
                  id="btn-assign-out-of-unit"
                  onClick={() => {
                    setTargetCategory(currentCategory === 'ALL' ? 'Comd' : currentCategory);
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

          {/* Collapsible Assign Soldier Panel */}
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
                    আউট অব ইউনিট এন্ট্রি ({targetCategory})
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
                      value={targetCategory}
                      onChange={(e) => setTargetCategory(e.target.value as OutOfUnitCategory)}
                      className={`w-full border rounded-lg px-2.5 py-2 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                        isLight
                          ? 'bg-white border-slate-300 text-slate-900'
                          : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    >
                      {OUT_OF_UNIT_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label} ({c.id})
                        </option>
                      ))}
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
                        id="input-soldier-search"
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
                          id="btn-clear-soldier-search"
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
                            return (
                              <button
                                key={s.id}
                                type="button"
                                id={`suggest-soldier-${s.id}`}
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
                                    {s.name}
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
                                  <span className={`text-[10px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                    {s.status || 'In Unit'}
                                  </span>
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
                    id="soldier-selected-details-card"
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
                            {selectedSoldier.name}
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
                      id="btn-change-selected-soldier"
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
                      {targetCategory === 'P/Lve' || targetCategory === 'C/Lve'
                        ? 'Leave Address (Optional)'
                        : 'Location / Destination *'}
                    </label>
                    <input
                      type="text"
                      required={targetCategory !== 'P/Lve' && targetCategory !== 'C/Lve'}
                      placeholder={
                        targetCategory === 'P/Lve' || targetCategory === 'C/Lve'
                          ? 'নিজ গ্রাম, জেলা (ঐচ্ছিক)'
                          : 'e.g. CMH Savar, UNMISS...'
                      }
                      value={locationOrName}
                      onChange={(e) => setLocationOrName(e.target.value)}
                      className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-emerald-500 ${
                        isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      Authority / Order
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. AHQ Ltr 104/24"
                      value={authority}
                      onChange={(e) => setAuthority(e.target.value)}
                      className={`w-full border rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:border-emerald-500 ${
                        isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      Start Date *
                    </label>
                    <input
                      type="date"
                      required
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                        isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    />
                  </div>
                  <div>
                    <label className={`block text-xs font-mono mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      {targetCategory === 'P/Lve' || targetCategory === 'C/Lve'
                        ? 'Joining Date *'
                        : 'Expected Return Date'}
                    </label>
                    <input
                      type="date"
                      required={targetCategory === 'P/Lve' || targetCategory === 'C/Lve'}
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className={`w-full border rounded-lg px-2.5 py-1.5 text-xs font-mono focus:outline-none focus:border-emerald-500 ${
                        isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    />
                  </div>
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
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>সংরক্ষণ করুন</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Filter & Search Bar — Matching Course & Cadre */}
          <div
            className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2.5 rounded-lg border ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
            }`}
          >
            <div className="flex items-center gap-1 text-xs flex-wrap">
              {!isBsm && (
                <button
                  type="button"
                  id="out-bty-filter-all"
                  onClick={() => {
                    setMatrixSelection(null);
                    setSelectedBattery('All');
                  }}
                  className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                    !matrixSelection && selectedBattery === 'All'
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
                  id={`out-bty-filter-${bty.toLowerCase().replace(/\s+/g, '-')}`}
                  onClick={() => {
                    setMatrixSelection(null);
                    setSelectedBattery(bty);
                  }}
                  className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                    !matrixSelection && selectedBattery === bty
                      ? 'bg-emerald-600 text-white font-semibold'
                      : isLight
                      ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                  }`}
                >
                  {bty.replace(' Bty', '')}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
              <input
                type="text"
                placeholder="সেনা নং, নাম বা স্থান খুঁজুন..."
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

          {/* Detailed Roster Table — Matching Course & Cadre */}
          {outOfUnitSoldiers.length === 0 ? (
            <div className="py-12 text-center space-y-2.5">
              <div
                className={`w-10 h-10 mx-auto rounded-lg flex items-center justify-center ${
                  isLight ? 'bg-slate-100 text-slate-400' : 'bg-slate-800 text-slate-500'
                }`}
              >
                <AlertCircle className="w-5 h-5" />
              </div>
              <p className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                {matrixSelection
                  ? 'এই নির্বাচিত বক্সে বর্তমানে কোনো সদস্য নেই।'
                  : 'এই ফিল্টারে বর্তমানে কোনো সদস্য আউট অব ইউনিটে নেই।'}
              </p>
              {(matrixSelection || selectedBattery !== 'All' || searchQuery.trim() || currentCategory !== 'ALL') && !isBsm && (
                <button
                  type="button"
                  onClick={() => {
                    setMatrixSelection(null);
                    setSelectedBattery('All');
                    setSearchQuery('');
                    setCurrentCategory('ALL');
                    setActiveOutOfUnitCategory(null);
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
                    <th className="py-2.5 px-3">স্থান / বিবরণ</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">তারিখ (দিন-মাস-বছর)</th>
                    <th className="py-2.5 px-2 whitespace-nowrap w-[104px] text-center">সময়কাল</th>
                    <th className="py-2.5 px-3">অথরিটি</th>
                    <th className="py-2.5 px-3 min-w-[160px]">মন্তব্য (Remarks)</th>
                    <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody
                  className={`divide-y ${
                    isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                  }`}
                >
                  {outOfUnitSoldiers.map((person, idx) => {
                    const categoryBadge = classifyOutOfUnitCategory(person) || (person.status || 'In Unit');

                    const locationText =
                      person.outOfUnitLocation ||
                      person.courseName ||
                      person.hospitalName ||
                      person.leaveAddress ||
                      person.comdAssignment ||
                      person.statusDetails ||
                      '—';

                    const startRaw =
                      person.outOfUnitStartDate ||
                      person.startDate ||
                      person.leaveFrom ||
                      person.courseFrom ||
                      person.comdFrom;
                    const endRaw =
                      person.outOfUnitEndDate ||
                      person.endDate ||
                      person.leaveTo ||
                      person.courseTo ||
                      person.comdTo;
                    const durInfo = computeOutOfUnitDuration(startRaw, endRaw, person.admissionDate);

                    if (inlineEditingPersonId === person.id) {
                      const isLeave = inlineCategory === 'P/Lve' || inlineCategory === 'C/Lve';
                      return (
                        <tr
                          key={person.id}
                          className={
                            isLight
                              ? 'bg-emerald-50 border-y border-emerald-300 shadow-inner'
                              : 'bg-emerald-950/30 border-y border-emerald-500/60 shadow-inner'
                          }
                        >
                          <td className="py-2 px-3 text-center font-mono text-[11px]">{idx + 1}</td>
                          <td className={`py-2 px-3 font-mono font-bold whitespace-nowrap ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                            {person.snkNo}
                          </td>
                          <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                            {person.batch || '—'}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                              <span className="font-semibold">{person.name}</span>
                            </div>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap font-mono">{person.battery}</td>
                          <td className="py-1.5 px-2 whitespace-nowrap">
                            <select
                              value={inlineCategory}
                              onChange={(e) => setInlineCategory(e.target.value as OutOfUnitCategory)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(person);
                                if (e.key === 'Escape') cancelInlineEdit();
                              }}
                              className={`w-full border border-emerald-500 rounded px-1.5 py-1 text-[11px] font-mono font-bold focus:outline-none cursor-pointer ${
                                isLight ? 'bg-white text-emerald-800' : 'bg-slate-900 text-emerald-400'
                              }`}
                            >
                              <option value="P/Lve">P/Lve</option>
                              <option value="C/Lve">C/Lve</option>
                              <option value="Course">Course</option>
                              <option value="CMH">CMH</option>
                              <option value="FDMN">FDMN</option>
                              <option value="Comd">Comd</option>
                              <option value="Att">Att</option>
                              <option value="Msn">Msn</option>
                              <option value="ERE">ERE</option>
                            </select>
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={inlineLocation}
                              onChange={(e) => setInlineLocation(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(person);
                                if (e.key === 'Escape') cancelInlineEdit();
                              }}
                              placeholder={isLeave ? 'ঠিকানা (ঐচ্ছিক)' : 'স্থান'}
                              className={`w-full min-w-[140px] border border-emerald-500 rounded px-2 py-1 text-xs focus:outline-none ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-2 whitespace-nowrap">
                            <div className="flex flex-col gap-1 min-w-[125px]">
                              <input
                                type="date"
                                value={inlineStartDate}
                                onChange={(e) => setInlineStartDate(e.target.value)}
                                className={`border border-emerald-500 rounded px-1.5 py-0.5 text-[11px] font-mono ${
                                  isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                }`}
                              />
                              <input
                                type="date"
                                value={inlineEndDate}
                                onChange={(e) => setInlineEndDate(e.target.value)}
                                className={`border border-emerald-500 rounded px-1.5 py-0.5 text-[11px] font-mono ${
                                  isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                }`}
                              />
                            </div>
                          </td>
                          <td className="py-1.5 px-1.5 w-[104px] text-center text-[10px] font-mono">
                            {(() => {
                              const liveDur = computeOutOfUnitDuration(inlineStartDate, inlineEndDate);
                              return (
                                <span
                                  className={`inline-block font-bold leading-tight ${
                                    liveDur.statusKind === 'overdue'
                                      ? isLight ? 'text-rose-700' : 'text-rose-400'
                                      : liveDur.statusKind === 'today'
                                      ? isLight ? 'text-emerald-700' : 'text-emerald-300'
                                      : liveDur.statusKind === 'remaining'
                                      ? isLight ? 'text-amber-800' : 'text-amber-300'
                                      : isLight ? 'text-slate-700' : 'text-slate-200'
                                  }`}
                                >
                                  {liveDur.singleTextBn}
                                </span>
                              );
                            })()}
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              placeholder="অথরিটি"
                              value={inlineAuthority}
                              onChange={(e) => setInlineAuthority(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(person);
                                if (e.key === 'Escape') cancelInlineEdit();
                              }}
                              className={`w-full min-w-[110px] border border-emerald-500 rounded px-2 py-1 text-[11px] focus:outline-none ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              placeholder="মন্তব্য"
                              value={inlineRemarks}
                              onChange={(e) => setInlineRemarks(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(person);
                                if (e.key === 'Escape') cancelInlineEdit();
                              }}
                              className={`w-full min-w-[130px] border border-emerald-500 rounded px-2 py-1 text-[11px] focus:outline-none ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => saveInlineEdit(person)}
                                title="সংরক্ষণ করুন (Enter)"
                                className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white shadow cursor-pointer transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={cancelInlineEdit}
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
                        key={person.id}
                        className={`transition-colors ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}`}
                      >
                        <td className="py-2.5 px-3 text-center font-mono text-[11px] text-slate-500">
                          {idx + 1}
                        </td>
                        <td className={`py-2.5 px-3 font-mono font-bold whitespace-nowrap ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                          {person.snkNo}
                        </td>
                        <td className={`py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {person.batch || '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                            {onViewDossier ? (
                              <button
                                type="button"
                                onClick={() => onViewDossier(person)}
                                className={`font-medium hover:underline cursor-pointer text-left transition-colors ${
                                  isLight ? 'text-slate-900 hover:text-emerald-700' : 'text-white hover:text-emerald-400'
                                }`}
                                title="ক্লিক করে ডসিয়ার দেখুন"
                              >
                                {person.name}
                              </button>
                            ) : (
                              <span className="font-medium">{person.name}</span>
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
                            {person.battery}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${getCategoryBadgeClass(
                              categoryBadge
                            )}`}
                          >
                            {categoryBadge}
                          </span>
                        </td>
                        <td className={`py-2.5 px-3 max-w-[210px] ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          <div className="flex items-center gap-1 text-[11px]">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate" title={locationText}>
                              {locationText}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[11px] whitespace-nowrap">
                          <div className={`flex items-center gap-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                            <Calendar className="w-3 h-3 text-emerald-500 shrink-0" />
                            <span>{durInfo.dateRangeText}</span>
                          </div>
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
                        <td className={`py-2.5 px-3 max-w-[150px] truncate text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                          {person.outOfUnitAuthority || person.comdAuthority || '—'}
                        </td>
                        <td className="py-2 px-3">
                          <InlineRemarksCell
                            value={person.outOfUnitRemarks || ''}
                            isLight={isLight}
                            readOnly={isGuest}
                            onSave={(val) => {
                              updatePersonnel(person.id, {
                                outOfUnitRemarks: val || undefined,
                              });
                              showNotification('মন্তব্য সফলভাবে সংরক্ষণ করা হয়েছে।');
                            }}
                          />
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            {!isGuest ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => startInlineEdit(person)}
                                  className="p-1.5 rounded hover:bg-emerald-500/20 text-slate-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                  title="সরাসরি এডিট করুন"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReturnToUnit(person)}
                                  className="p-1.5 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                                  title="তালিকা থেকে বাদ দিন / ইউনিটে ফেরত আনুন"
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
    </div>
  );
};

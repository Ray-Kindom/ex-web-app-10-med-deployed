import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  OutOfUnitCategory,
  OUT_OF_UNIT_CATEGORIES,
  Battery,
  ALL_BATTERIES,
  Personnel,
  normalizeBattery,
  matchesBatteryFilter,
} from '../../types';
import { sortBySeniority } from '../../utils/seniorityUtils';
import { RankBadge } from '../common/RankBadge';
import { InlineRemarksCell } from '../common/InlineRemarksCell';
import { computeOutOfUnitDuration } from '../../utils/dateUtils';
import {
  X,
  Plus,
  ArrowRightLeft,
  Search,
  CheckCircle2,
  Calendar,
  Building2,
  MapPin,
  FileText,
  Trash2,
  RotateCcw,
  Plane,
  Cross,
  BookOpen,
  Award,
  Shield,
  Clock,
  User,
  Edit3,
  Lock,
  Save,
  Check,
} from 'lucide-react';

const classifyOutOfUnitCategory = (p: Personnel): OutOfUnitCategory | null => {
  if (!p) return null;
  const rawStatus = (p.status || '').trim();
  const statusLower = rawStatus.toLowerCase();
  if ((statusLower === 'in unit' || statusLower === 'present') && !p.outOfUnitCategory) {
    return null;
  }
  if (p.outOfUnitCategory) return p.outOfUnitCategory;

  const rawDetails = p.statusDetails || '';
  const detailsLower = rawDetails.toLowerCase();
  const locLower = (p.outOfUnitLocation || '').toLowerCase();

  if (rawStatus === 'FDMN' || /\bfdmn\b/i.test(rawDetails) || detailsLower.includes('হোয়াইকং') || locLower.includes('হোয়াইকং')) return 'FDMN';
  if (rawStatus === 'CMH/Sick' || rawStatus === 'CMH') return 'CMH';
  if (rawStatus === 'Course/Trg' || rawStatus === 'Course') return 'Course';
  if (rawStatus === 'P/Lve' || p.leaveType === 'P/Lve') return 'P/Lve';
  if (rawStatus === 'C/Lve' || p.leaveType === 'C/Lve') return 'C/Lve';
  if (rawStatus === 'Leave') return /\bp\/lve\b/i.test(rawDetails) ? 'P/Lve' : 'C/Lve';
  if (rawStatus === 'Att' || rawStatus === 'Attached Out') return 'Att';
  if (rawStatus === 'ERE' || /\bere\b/i.test(rawDetails)) return 'ERE';
  if (rawStatus === 'Msn' || /\b(mission|un\s*mission|msn)\b/i.test(rawDetails)) return 'Msn';
  if (rawStatus === 'Comd' || rawStatus === 'Temp Duty' || Boolean(p.comdAssignment) || /\bcomd\b/i.test(rawDetails)) return 'Comd';
  return null;
};

interface OutOfUnitManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultCategory?: OutOfUnitCategory;
  defaultBattery?: Battery;
  onViewDossier?: (p: Personnel) => void;
}

export const OutOfUnitManagerModal: React.FC<OutOfUnitManagerModalProps> = ({
  isOpen,
  onClose,
  defaultCategory,
  defaultBattery,
  onViewDossier,
}) => {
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
    isGuest,
    theme,
  } = useApp();

  const isLight = theme === 'light';

  const [currentCategory, setCurrentCategory] = useState<OutOfUnitCategory>(
    defaultCategory || activeOutOfUnitCategory || 'Comd'
  );
  const [selectedBattery, setSelectedBattery] = useState<Battery | 'All'>(
    defaultBattery
      ? (normalizeBattery(defaultBattery) as Battery)
      : currentUser.assignedBattery
      ? (normalizeBattery(currentUser.assignedBattery) as Battery)
      : 'All'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddingSoldier, setIsAddingSoldier] = useState(false);

  // Inline editing state: row edits directly in the table with no popup window
  const [inlineEditingPersonId, setInlineEditingPersonId] = useState<string | null>(null);
  const [inlineCategory, setInlineCategory] = useState<OutOfUnitCategory>('Comd');
  const [inlineLocation, setInlineLocation] = useState('');
  const [inlineStartDate, setInlineStartDate] = useState('');
  const [inlineEndDate, setInlineEndDate] = useState('');
  const [inlineDurationDays, setInlineDurationDays] = useState<number | ''>('');
  const [inlineAuthority, setInlineAuthority] = useState('');
  const [inlineRemarks, setInlineRemarks] = useState('');

  const startInlineEdit = (person: Personnel) => {
    setInlineEditingPersonId(person.id);
    const cat = (person.outOfUnitCategory ||
      (person.status === 'CMH/Sick'
        ? 'CMH'
        : person.status === 'Course/Trg'
        ? 'Course'
        : person.leaveType === 'P/Lve'
        ? 'P/Lve'
        : person.leaveType === 'C/Lve'
        ? 'C/Lve'
        : 'Comd')) as OutOfUnitCategory;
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

    if (person.durationDays) {
      setInlineDurationDays(person.durationDays);
    } else if (start && end) {
      const d1 = new Date(start).getTime();
      const d2 = new Date(end).getTime();
      if (!isNaN(d1) && !isNaN(d2) && d2 >= d1) {
        setInlineDurationDays(Math.max(1, Math.round((d2 - d1) / (1000 * 60 * 60 * 24)) + 1));
      } else {
        setInlineDurationDays('');
      }
    } else {
      setInlineDurationDays('');
    }
  };

  const cancelInlineEdit = () => {
    setInlineEditingPersonId(null);
  };

  const saveInlineEdit = (person: Personnel) => {
    if (isGuest) {
      alert('গেস্ট মোডে তথ্য পরিবর্তন করা যাবে না (View-Only)।');
      return;
    }

    const isLeave = inlineCategory === 'P/Lve' || inlineCategory === 'C/Lve';
    if (isLeave) {
      if (!inlineStartDate) {
        alert('ছুটির ক্ষেত্রে শুরুর তারিখ (Start Date) বাধ্যতামূলক।');
        return;
      }
      if (!inlineEndDate) {
        alert('ছুটির ক্ষেত্রে যোগদানের তারিখ (Joining Date) বাধ্যতামূলক।');
        return;
      }
    } else {
      if (!inlineStartDate) {
        alert('শুরুর তারিখ (Start Date) প্রদান করুন।');
        return;
      }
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

  // Synchronize category only when modal opens or defaultCategory prop changes
  const [prevDefaultCategory, setPrevDefaultCategory] = useState(defaultCategory);
  const [prevIsOpen, setPrevIsOpen] = useState(isOpen);

  if (isOpen !== prevIsOpen) {
    setPrevIsOpen(isOpen);
    if (isOpen) {
      const targetCat = defaultCategory || activeOutOfUnitCategory || 'Comd';
      setCurrentCategory(targetCat);
      setPrevDefaultCategory(defaultCategory);
      setIsAddingSoldier(false);
      setSearchQuery('');
    }
  } else if (defaultCategory && defaultCategory !== prevDefaultCategory) {
    setPrevDefaultCategory(defaultCategory);
    setCurrentCategory(defaultCategory);
  }

  // Form State for Adding Soldier to Category
  const [selectedPersonnelId, setSelectedPersonnelId] = useState('');
  const [locationOrName, setLocationOrName] = useState('');
  const [startDate, setStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [endDate, setEndDate] = useState('');
  const [authority, setAuthority] = useState('');
  const [remarks, setRemarks] = useState('');
  const [soldierSearchQuery, setSoldierSearchQuery] = useState('');

  // Synchronize category
  const handleCategoryChange = (cat: OutOfUnitCategory) => {
    setCurrentCategory(cat);
    setActiveOutOfUnitCategory(cat);
    setIsAddingSoldier(false);
  };

  // Filtered soldiers currently in this Out Of Unit Category
  const outOfUnitSoldiers = useMemo(() => {
    const raw = (personnelList || []).filter((p) => {
      if (!p) return false;
      const cat = classifyOutOfUnitCategory(p);
      if (cat !== currentCategory) return false;

      if (selectedBattery !== 'All' && !matchesBatteryFilter(p.battery, selectedBattery)) {
        return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          (p.snkNo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.rk || '').toLowerCase().includes(q) ||
          (p.trade || '').toLowerCase().includes(q) ||
          (p.outOfUnitLocation && p.outOfUnitLocation.toLowerCase().includes(q)) ||
          (p.statusDetails && p.statusDetails.toLowerCase().includes(q))
        );
      }

      return true;
    });
    return sortBySeniority(raw, ranksList);
  }, [personnelList, currentCategory, selectedBattery, searchQuery, ranksList]);

  // Check if current user is a BSM
  const isBsm = ['P BSM', 'Q BSM', 'R BSM', 'HQ BSM', 'EME JCO', 'BSM'].includes(currentUser.role);
  const bsmBattery = currentUser.assignedBattery
    ? (normalizeBattery(currentUser.assignedBattery) as Battery)
    : undefined;

  // Available soldiers for selection in Add Modal
  // If BSM: defaults to only suggesting their own battery troops; if search matches another bty, warns user
  const availableSoldiers = useMemo(() => {
    const raw = (personnelList || []).filter((p) => {
      if (!p) return false;
      // If BSM and no search query, only suggest their own battery
      if (isBsm && bsmBattery && !soldierSearchQuery.trim() && !matchesBatteryFilter(p.battery, bsmBattery)) {
        return false;
      }
      if (selectedBattery !== 'All' && !matchesBatteryFilter(p.battery, selectedBattery)) return false;
      if (soldierSearchQuery.trim()) {
        const q = soldierSearchQuery.toLowerCase();
        return (
          (p.snkNo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.rk || '').toLowerCase().includes(q) ||
          (p.trade || '').toLowerCase().includes(q)
        );
      }
      return true;
    });
    return sortBySeniority(raw, ranksList);
  }, [personnelList, selectedBattery, soldierSearchQuery, isBsm, bsmBattery, ranksList]);

  // Selected soldier details for preview
  const selectedSoldier = useMemo(() => {
    return (personnelList || []).find((p) => p && p.id === selectedPersonnelId);
  }, [personnelList, selectedPersonnelId]);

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

  if (!isOpen) return null;

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPersonnelId) {
      alert('Please select a soldier to assign to ' + currentCategory);
      return;
    }

    const targetPerson = personnelList.find((p) => p.id === selectedPersonnelId);
    if (isBsm && bsmBattery && targetPerson && targetPerson.battery !== bsmBattery) {
      alert(`⚠️ এই সদস্য ${targetPerson.battery}-এর। আপনি ${currentUser.role} হিসেবে শুধুমাত্র ${bsmBattery}-এর তথ্য এন্ট্রি/পরিবর্তন করতে পারবেন।`);
      return;
    }

    const isLeave = currentCategory === 'P/Lve' || currentCategory === 'C/Lve';
    if (isLeave) {
      if (!startDate || !endDate) {
        alert('ছুটির ক্ষেত্রে শুরুর তারিখ (Start Date) এবং যোগদানের তারিখ (Joining Date) বাধ্যতামূলক।');
        return;
      }
    } else {
      if (!locationOrName.trim()) {
        alert('Please specify the location or camp.');
        return;
      }
      if (!startDate) {
        alert('Please select start date.');
        return;
      }
    }

    assignOutOfUnit(selectedPersonnelId, currentCategory, {
      location: locationOrName.trim() || undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      authority: authority.trim() || undefined,
      remarks: remarks.trim() || undefined,
    });

    // Reset Form
    setSelectedPersonnelId('');
    setLocationOrName('');
    setAuthority('');
    setRemarks('');
    setEndDate('');
    setIsAddingSoldier(false);
  };

  const getCategoryTheme = (cat: OutOfUnitCategory) => {
    switch (cat) {
      case 'ERE':
        return { color: 'border-cyan-500 bg-cyan-500/10 text-cyan-400', active: 'bg-cyan-600 text-white' };
      case 'Msn':
        return { color: 'border-blue-500 bg-blue-500/10 text-blue-400', active: 'bg-blue-600 text-white' };
      case 'Att':
        return { color: 'border-indigo-500 bg-indigo-500/10 text-indigo-400', active: 'bg-indigo-600 text-white' };
      case 'FDMN':
        return { color: 'border-emerald-500 bg-emerald-500/10 text-emerald-400', active: 'bg-emerald-600 text-white' };
      case 'CMH':
        return { color: 'border-red-500 bg-red-500/10 text-red-400', active: 'bg-red-600 text-white' };
      case 'Course':
        return { color: 'border-purple-500 bg-purple-500/10 text-purple-400', active: 'bg-purple-600 text-white' };
      case 'Comd':
        return { color: 'border-amber-500 bg-amber-500/10 text-amber-400', active: 'bg-amber-600 text-white' };
      case 'P/Lve':
        return { color: 'border-teal-500 bg-teal-500/10 text-teal-400', active: 'bg-teal-600 text-white' };
      case 'C/Lve':
        return { color: 'border-lime-500 bg-lime-500/10 text-lime-400', active: 'bg-lime-600 text-white' };
    }
  };

  const activeCategoryMeta = OUT_OF_UNIT_CATEGORIES.find((c) => c.id === currentCategory);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className={`relative w-full max-w-5xl border rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] ${
        isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-700/90 text-white'
      }`}>
        {/* Header */}
        <div className={`px-6 py-4 border-b flex items-center justify-between ${
          isLight ? 'bg-slate-50 border-slate-200' : 'bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-slate-800'
        }`}>
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500">
              <ArrowRightLeft className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className={`text-lg font-bold tracking-wide ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  Updt Out Of Unit
                </h3>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isLight ? 'bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-900' : 'bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 1-Click Navigation Tab Bar */}
        <div className={`px-6 pt-3 pb-2 border-b ${
          isLight ? 'bg-slate-100/90 border-slate-200' : 'bg-slate-950/80 border-slate-800/80'
        }`}>
          <div className="flex items-center justify-between gap-2 overflow-x-auto pb-1 scrollbar-thin">
            <div className="flex items-center gap-1.5 min-w-max">
              {OUT_OF_UNIT_CATEGORIES.map((cat) => {
                const isActive = currentCategory === cat.id;
                const count = categoryCounts[cat.id] || 0;
                const theme = getCategoryTheme(cat.id);

                return (
                  <button
                    key={cat.id}
                    onClick={() => handleCategoryChange(cat.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center gap-2 cursor-pointer border ${
                      isActive
                        ? 'bg-emerald-600 text-white border-emerald-500 shadow-sm'
                        : isLight
                        ? 'bg-white text-slate-700 hover:bg-emerald-50 hover:text-emerald-900 border-slate-300 shadow-sm'
                        : 'bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white border-slate-800'
                    }`}
                  >
                    <span>{cat.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-bold ${
                        isActive
                          ? 'bg-emerald-700/80 text-emerald-50'
                          : count > 0
                          ? isLight
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          : isLight
                          ? 'bg-slate-200 text-slate-600'
                          : 'bg-slate-800 text-slate-500'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Battery Filter Dropdown */}
            <div className={`flex items-center gap-2 min-w-max ml-3 pl-3 border-l ${
              isLight ? 'border-slate-300' : 'border-slate-800'
            }`}>
              <span className={`text-[11px] font-semibold ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>Battery:</span>
              <select
                value={selectedBattery}
                onChange={(e) => setSelectedBattery(e.target.value as any)}
                className={`rounded-lg px-2.5 py-1 text-xs font-mono focus:outline-none focus:border-rose-500 border ${
                  isLight ? 'bg-white border-slate-300 text-slate-900 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                }`}
              >
                <option value="All">All Btys</option>
                {ALL_BATTERIES.map((bty) => (
                  <option key={bty} value={bty}>
                    {bty}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Content Area */}
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {/* Active Category Banner & Controls */}
          <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 rounded-xl border ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-slate-800'
          }`}>
            <div>
              <div className="flex items-center gap-2">
                <span className={`text-base font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  [{activeCategoryMeta?.label}] {activeCategoryMeta?.badge}
                </span>
                <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                  isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-800 text-slate-300'
                }`}>
                  Total Active: {outOfUnitSoldiers.length}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-60">
                <Search className={`w-3.5 h-3.5 absolute left-2.5 top-2.5 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search soldier in this tab..."
                  className={`w-full rounded-lg pl-8 pr-3 py-1.5 text-xs focus:outline-none focus:border-rose-500 border ${
                    isLight ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                  }`}
                />
              </div>

              <button
                onClick={() => setIsAddingSoldier(!isAddingSoldier)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all shadow-sm cursor-pointer ${
                  isAddingSoldier
                    ? 'bg-slate-700 text-slate-200'
                    : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                }`}
              >
                {isAddingSoldier ? (
                  <>
                    <X className="w-3.5 h-3.5" />
                    <span>Cancel Add</span>
                  </>
                ) : (
                  <>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Soldier to {currentCategory}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Add Soldier Form Drawer */}
          {isAddingSoldier && (
            <form
              onSubmit={handleAddSubmit}
              className={`p-5 rounded-xl border space-y-4 animate-fadeIn ${
                isLight ? 'bg-slate-50 border-slate-300 shadow-sm' : 'bg-slate-950 border-rose-500/30'
              }`}
            >
              <div className={`flex items-center justify-between border-b pb-2 ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                <h4 className="text-xs font-bold text-rose-500 uppercase tracking-wider flex items-center gap-2">
                  <Plus className="w-4 h-4" />
                  <span>Assign Soldier to [{currentCategory}] Out-of-Unit Roster</span>
                </h4>
                <span className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  Auto syncs with Parade State
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                {/* Search & Select Soldier */}
                <div className="sm:col-span-1">
                  <label className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    Select Soldier *
                  </label>
                  <input
                    type="text"
                    value={soldierSearchQuery}
                    onChange={(e) => setSoldierSearchQuery(e.target.value)}
                    placeholder="Type name / Snk No to filter..."
                    className={`w-full rounded-lg px-2.5 py-1.5 focus:outline-none focus:border-rose-500 mb-1 border ${
                      isLight ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                  />
                  <select
                    required
                    value={selectedPersonnelId}
                    onChange={(e) => setSelectedPersonnelId(e.target.value)}
                    className={`w-full rounded-lg px-2.5 py-2 font-mono focus:outline-none focus:border-rose-500 border ${
                      isLight ? 'bg-white border-slate-300 text-slate-900 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                    }`}
                    size={4}
                  >
                    <option value="" disabled>
                      -- Choose Soldier ({availableSoldiers.length} available) --
                    </option>
                    {availableSoldiers.map((p) => {
                      const isOtherBty = isBsm && bsmBattery && p.battery !== bsmBattery;
                      return (
                        <option key={p.id} value={p.id}>
                          {p.snkNo} {p.rk} {p.name} ({p.battery} - {p.trade}) {isOtherBty ? '⚠️ [অন্য ব্যাটারি]' : ''}
                        </option>
                      );
                    })}
                  </select>
                  {selectedSoldier && isBsm && bsmBattery && selectedSoldier.battery !== bsmBattery && (
                    <div className="mt-1.5 p-2 rounded-lg bg-rose-950/80 border border-rose-500 text-rose-200 text-[11px] leading-tight">
                      ⚠️ সতর্কতা: ইনি <strong className="text-white">{selectedSoldier.battery}</strong>-এর সদস্য! আপনি {currentUser.role} হিসেবে শুধুমাত্র {bsmBattery}-এর সদস্য এন্ট্রি করতে পারবেন।
                    </div>
                  )}
                </div>

                {/* Destination / Details */}
                <div className="sm:col-span-2 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {currentCategory === 'CMH'
                          ? 'Hospital / Ward / Illness *'
                          : currentCategory === 'Course'
                          ? 'Course / Cadre Name & Location *'
                          : currentCategory === 'Msn'
                          ? 'Mission Deployment Country / Force *'
                          : currentCategory === 'P/Lve' || currentCategory === 'C/Lve'
                          ? 'Leave Address / ছুটির ঠিকানা (Optional / ঐচ্ছিক)'
                          : currentCategory === 'ERE'
                          ? 'ERE Organization (e.g. DGFI, BGB, AHQ) *'
                          : 'Deployment / Duty Station / Location *'}
                      </label>
                      <input
                        type="text"
                        required={currentCategory !== 'P/Lve' && currentCategory !== 'C/Lve'}
                        value={locationOrName}
                        onChange={(e) => setLocationOrName(e.target.value)}
                        placeholder={
                          currentCategory === 'P/Lve' || currentCategory === 'C/Lve'
                            ? 'e.g. নিজ গ্রাম, ডাকঘর, জেলা (বাধ্যতামূলক নয়)'
                            : 'e.g. UNMISS South Sudan / AC&S Halishahar / CMH Savar'
                        }
                        className={`w-full rounded-lg px-3 py-2 focus:outline-none focus:border-rose-500 border ${
                          isLight ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        Authority / Cadre / Order No
                      </label>
                      <input
                        type="text"
                        value={authority}
                        onChange={(e) => setAuthority(e.target.value)}
                        placeholder="e.g. AHQ Ltr 104/24 / Trg Directive 02"
                        className={`w-full rounded-lg px-3 py-2 focus:outline-none focus:border-rose-500 border ${
                          isLight ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                        }`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        Departure / Start Date (শুরুর তারিখ) *
                      </label>
                      <input
                        type="date"
                        required
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className={`w-full rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-rose-500 border ${
                          isLight ? 'bg-white border-slate-300 text-slate-900 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                        }`}
                      />
                    </div>

                    <div>
                      <label className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {currentCategory === 'P/Lve' || currentCategory === 'C/Lve'
                          ? 'Joining Date / যোগদানের তারিখ *'
                          : 'Expected Return / End Date'}
                      </label>
                      <input
                        type="date"
                        required={currentCategory === 'P/Lve' || currentCategory === 'C/Lve'}
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className={`w-full rounded-lg px-3 py-2 font-mono focus:outline-none focus:border-rose-500 border ${
                          isLight ? 'bg-white border-slate-300 text-slate-900 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={`block font-semibold mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      Remarks / Notes
                    </label>
                    <input
                      type="text"
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      placeholder="Additional details / contact info / medical note"
                      className={`w-full rounded-lg px-3 py-2 focus:outline-none focus:border-rose-500 border ${
                        isLight ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400 shadow-sm' : 'bg-slate-900 border-slate-700 text-white'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {selectedSoldier && (
                <div className={`p-2.5 rounded-lg border flex items-center justify-between text-xs ${
                  isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
                }`}>
                  <div className="flex items-center gap-2">
                    <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Selected:</span>
                    <span className={`font-bold font-mono ${isLight ? 'text-slate-900' : 'text-white'}`}>{selectedSoldier.snkNo}</span>
                    <span className={`font-semibold ${isLight ? 'text-rose-600' : 'text-rose-300'}`}>{selectedSoldier.rk} {selectedSoldier.name}</span>
                    <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>({selectedSoldier.battery})</span>
                    <span className={isLight ? 'text-slate-500' : 'text-slate-400'}>Trade: {selectedSoldier.trade}</span>
                  </div>
                  <span className="text-[10px] font-mono text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded border border-amber-500/20">
                    Current: {selectedSoldier.status}
                  </span>
                </div>
              )}

              <div className={`flex justify-end gap-2 pt-2 border-t ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                <button
                  type="button"
                  onClick={() => setIsAddingSoldier(false)}
                  className={`px-4 py-2 rounded-lg font-medium transition-colors cursor-pointer ${
                    isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold flex items-center gap-2 shadow-sm cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Confirm Assignment to {currentCategory}</span>
                </button>
              </div>
            </form>
          )}

          {/* Soldiers Table */}
          <div className={`overflow-x-auto rounded-xl border ${
            isLight ? 'border-slate-200 bg-white shadow-sm' : 'border-slate-800 bg-slate-950/60'
          }`}>
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className={`border-b font-semibold uppercase tracking-wider text-[11px] ${
                  isLight ? 'border-slate-200 bg-slate-100 text-slate-700' : 'border-slate-800 bg-slate-900/90 text-slate-400'
                }`}>
                  <th className="py-3 px-3 w-12 text-center">Sl</th>
                  <th className="py-3 px-3">Army No / BA</th>
                  <th className="py-3 px-2 text-center whitespace-nowrap">Batch</th>
                  <th className="py-3 px-3">Rank, Trade &amp; Name</th>
                  <th className="py-3 px-3">Bty</th>
                  <th className="py-3 px-3">Destination / Details</th>
                  <th className="py-3 px-3 whitespace-nowrap">Dates (DD-MM-YYYY)</th>
                  <th className="py-3 px-2 whitespace-nowrap w-[104px] text-center">Duration</th>
                  <th className="py-3 px-3">Authority</th>
                  <th className="py-3 px-3 min-w-[160px]">Remarks (মন্তব্য)</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${isLight ? 'divide-slate-200' : 'divide-slate-800/60'}`}>
                {outOfUnitSoldiers.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="py-8 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <ArrowRightLeft className="w-8 h-8 text-slate-400 stroke-[1.5]" />
                        <p className="text-sm font-medium">
                          No personnel currently assigned to [{currentCategory}] in {selectedBattery === 'All' ? 'the regiment' : selectedBattery}.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  outOfUnitSoldiers.map((person, idx) => {
                    const locationText =
                      person.outOfUnitLocation ||
                      person.courseName ||
                      person.hospitalName ||
                      person.leaveAddress ||
                      person.comdAssignment ||
                      person.statusDetails ||
                      '-';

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
                          className={`border-y shadow-inner ${
                            isLight ? 'bg-amber-50/80 border-amber-300' : 'bg-amber-950/40 border-amber-500/60'
                          }`}
                        >
                          {/* 1. # */}
                          <td className="py-2 px-3 text-center text-slate-400 font-mono text-xs">
                            {idx + 1}
                          </td>

                          {/* 2. Army No */}
                          <td className={`py-2 px-3 font-mono font-bold whitespace-nowrap ${isLight ? 'text-slate-900' : 'text-white'}`}>
                            {person.snkNo}
                          </td>
                          <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                            {person.batch || '—'}
                          </td>

                          {/* 3. Rank, Trade & Name */}
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-2">
                              <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                              <span className={`font-bold ${isLight ? 'text-slate-900' : 'text-slate-200'}`}>
                                {person.name}
                              </span>
                            </div>
                          </td>

                          {/* 4. Battery */}
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                              isLight ? 'bg-slate-100 text-slate-700 border-slate-300' : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}>
                              {person.battery}
                            </span>
                          </td>

                          {/* 5. Category */}
                          <td className="py-1 px-2 whitespace-nowrap">
                            <select
                              value={inlineCategory}
                              onChange={(e) => setInlineCategory(e.target.value as OutOfUnitCategory)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(person);
                                if (e.key === 'Escape') cancelInlineEdit();
                              }}
                              className={`w-full border rounded px-1.5 py-1 text-[11px] font-mono font-bold focus:outline-none focus:ring-1 focus:ring-amber-400 cursor-pointer ${
                                isLight ? 'bg-white border-amber-400 text-amber-700 shadow-sm' : 'bg-slate-900 border-amber-500 text-amber-400'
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

                          {/* 6. Location / Unit */}
                          <td className="py-1 px-2">
                            <input
                              type="text"
                              value={inlineLocation}
                              onChange={(e) => setInlineLocation(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(person);
                                if (e.key === 'Escape') cancelInlineEdit();
                              }}
                              placeholder={isLeave ? 'Address (ঐচ্ছিক)' : 'Location'}
                              className={`w-full border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                                isLight ? 'bg-white border-amber-400 text-slate-900 shadow-sm' : 'bg-slate-900 border-amber-500 text-white'
                              }`}
                            />
                          </td>

                          {/* 7. Dates / Duration */}
                          <td className="py-1 px-2 whitespace-nowrap">
                            <div className="flex items-center gap-1">
                              <input
                                type="date"
                                value={inlineStartDate}
                                onChange={(e) => setInlineStartDate(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveInlineEdit(person);
                                  if (e.key === 'Escape') cancelInlineEdit();
                                }}
                                className={`border rounded px-1 py-0.5 text-[11px] font-mono focus:outline-none ${
                                  isLight ? 'bg-white border-amber-400 text-slate-900' : 'bg-slate-900 border-amber-500 text-white'
                                }`}
                              />
                              <span className="text-slate-400 text-[10px]">→</span>
                              <input
                                type="date"
                                value={inlineEndDate}
                                onChange={(e) => setInlineEndDate(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') saveInlineEdit(person);
                                  if (e.key === 'Escape') cancelInlineEdit();
                                }}
                                className={`border rounded px-1 py-0.5 text-[11px] font-mono focus:outline-none ${
                                  isLight ? 'bg-white border-amber-400 text-slate-900' : 'bg-slate-900 border-amber-500 text-white'
                                }`}
                              />
                            </div>
                          </td>
                          <td className="py-1 px-1.5 w-[104px] text-center text-[10px] font-mono">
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

                          {/* 8. Authority */}
                          <td className="py-1 px-2">
                            <input
                              type="text"
                              placeholder="Authority"
                              value={inlineAuthority}
                              onChange={(e) => setInlineAuthority(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(person);
                                if (e.key === 'Escape') cancelInlineEdit();
                              }}
                              className={`w-full border rounded px-1.5 py-1 text-[11px] focus:outline-none ${
                                isLight ? 'bg-white border-amber-400 text-slate-900' : 'bg-slate-900 border-amber-500 text-white'
                              }`}
                            />
                          </td>

                          {/* 9. Remarks */}
                          <td className="py-1 px-2">
                            <input
                              type="text"
                              placeholder="মন্তব্য / Remarks"
                              value={inlineRemarks}
                              onChange={(e) => setInlineRemarks(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEdit(person);
                                if (e.key === 'Escape') cancelInlineEdit();
                              }}
                              className={`w-full min-w-[140px] border rounded px-1.5 py-1 text-[11px] focus:outline-none ${
                                isLight ? 'bg-white border-amber-400 text-slate-900' : 'bg-slate-900 border-amber-500 text-white'
                              }`}
                            />
                          </td>

                          {/* 10. Actions */}
                          <td className="py-1 px-3 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => saveInlineEdit(person)}
                                title="Save (সংরক্ষণ করুন / Enter)"
                                className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white shadow cursor-pointer transition-colors"
                              >
                                <Check className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={cancelInlineEdit}
                                title="Cancel (বাতিল / Esc)"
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
                        className={`transition-colors group ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-900/60'}`}
                      >
                        <td className="py-3 px-3 text-center text-slate-400 font-mono">
                          {idx + 1}
                        </td>
                        <td className={`py-3 px-3 font-mono font-bold ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                          {person.snkNo}
                        </td>
                        <td className={`py-3 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {person.batch || '—'}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex items-center gap-2">
                            <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                            {onViewDossier ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onViewDossier(person);
                                }}
                                className={`font-bold hover:text-emerald-500 hover:underline cursor-pointer text-left transition-colors ${
                                  isLight ? 'text-slate-900' : 'text-slate-200'
                                }`}
                                title="ক্লিক করে ডসিয়ার দেখুন"
                              >
                                {person.name}
                              </button>
                            ) : (
                              <span className={`font-bold ${isLight ? 'text-slate-900' : 'text-slate-200'}`}>
                                {person.name}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold border ${
                            isLight ? 'bg-slate-100 text-slate-700 border-slate-300' : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}>
                            {person.battery}
                          </span>
                        </td>
                        <td className={`py-3 px-3 max-w-xs truncate ${isLight ? 'text-slate-900' : 'text-slate-200'}`}>
                          <div className="flex items-center gap-1.5">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate">{locationText}</span>
                          </div>
                        </td>
                        <td className={`py-3 px-3 font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                          {durInfo.dateRangeText}
                        </td>
                        <td className="py-2 px-1.5 w-[104px] text-center font-mono text-[10px]">
                          {durInfo.singleTextBn !== '—' ? (
                            <span className={`inline-block px-1.5 py-0.5 rounded font-bold border leading-tight ${
                              durInfo.statusKind === 'remaining'
                                ? isLight ? 'bg-amber-100 text-amber-900 border-amber-300' : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : durInfo.statusKind === 'today'
                                ? isLight ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : durInfo.statusKind === 'overdue'
                                ? isLight ? 'bg-rose-100 text-rose-900 border-rose-300' : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                : isLight ? 'bg-slate-100 text-slate-800 border-slate-300' : 'bg-slate-800 text-slate-200 border-slate-700'
                            }`}>
                              {durInfo.singleTextBn}
                            </span>
                          ) : (
                            <span className="text-slate-500 text-[10px]">—</span>
                          )}
                        </td>
                        <td className={`py-3 px-3 max-w-xs truncate text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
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
                                  title="সরাসরি এডিট করুন"
                                  className="p-1.5 rounded hover:bg-emerald-500/20 text-slate-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (inlineEditingPersonId === person.id) {
                                      setInlineEditingPersonId(null);
                                    }
                                    cancelOutOfUnit(person.id);
                                  }}
                                  title="তালিকা থেকে বাদ দিন / ইউনিটে ফেরত আনুন"
                                  className="p-1.5 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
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
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Footer */}
        <div className={`px-6 py-3 border-t flex items-center justify-end text-xs ${
          isLight ? 'bg-slate-50 border-slate-200 text-slate-600' : 'bg-slate-950 border-slate-800 text-slate-400'
        }`}>
          <button
            onClick={onClose}
            className={`px-4 py-1.5 rounded-xl font-medium transition-colors cursor-pointer ${
              isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-800' : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
            }`}
          >
            Close Window
          </button>
        </div>
      </div>
    </div>
  );
};

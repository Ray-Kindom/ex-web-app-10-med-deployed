import React, { useState, useMemo, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { PersonnelTable } from '../components/personnel/PersonnelTable';
import { AddPersonnelModal } from '../components/personnel/AddPersonnelModal';
import {
  RegimentNominalMatrix,
  ActiveMatrixSelection,
  matchesMatrixSelection,
} from '../components/personnel/RegimentNominalMatrix';
import {
  Personnel,
  Battery,
  ParadeStatus,
  OutOfUnitCategory,
  isOfficerRank,
  isJCORank,
  isORRank,
  isCivilianRank,
  isNCERank,
  isNCURank,
  isRCORank,
  normalizeBattery,
  matchesBatteryFilter,
  formatRankTradeName,
} from '../types';
import {
  UserPlus,
  Layers,
  Building2,
  ChevronDown,
  Users,
  Scissors,
  Shirt,
  Wrench,
  Sprout,
  Car,
  Sparkles,
  Globe2,
  Link2,
  Compass,
  GraduationCap,
  CheckCircle2,
  Briefcase,
  Search,
  X,
  Plus,
} from 'lucide-react';
import { sortBySeniority } from '../utils/seniorityUtils';

interface MasterPersonnelPageProps {
  onViewDossier: (person: Personnel) => void;
  onOpenAddModal: () => void;
  onOpenPrintModal: () => void;
}

type RankCategoryFilter = 'ALL' | 'OFFICER' | 'JCO' | 'OR' | 'CIVILIAN' | 'NCE' | 'NCU' | 'RCO' | 'OTHERS';
type NominalStatusBox = 'ERE' | 'Msn' | 'Att' | 'Comd' | 'Course' | 'In Unit';
type NominalStatusFilter = 'ALL' | NominalStatusBox;

const NOMINAL_STATUS_BOX_CONFIG: {
  id: NominalStatusBox;
  label: string;
  bangla: string;
  icon: React.FC<{ className?: string }>;
  color: 'violet' | 'sky' | 'teal' | 'blue' | 'cyan' | 'emerald';
}[] = [
  { id: 'ERE', label: 'ERE', bangla: 'Extra Regt', icon: Briefcase, color: 'violet' },
  { id: 'Msn', label: 'Msn', bangla: 'UN Mission', icon: Globe2, color: 'sky' },
  { id: 'Att', label: 'Att', bangla: 'Attachment', icon: Link2, color: 'teal' },
  { id: 'Comd', label: 'Comd', bangla: 'Command Task', icon: Compass, color: 'blue' },
  { id: 'Course', label: 'Course', bangla: 'Course / Cadre', icon: GraduationCap, color: 'cyan' },
  { id: 'In Unit', label: 'In Unit', bangla: 'ইউনিটে উপস্থিত', icon: CheckCircle2, color: 'emerald' },
];

const isFdmnPersonnel = (p: Personnel): boolean => {
  const details = (p.statusDetails || '').toLowerCase();
  const loc = (p.outOfUnitLocation || '').toLowerCase();
  return (
    p.outOfUnitCategory === 'FDMN' ||
    p.status === 'FDMN' ||
    details.includes('fdmn') ||
    loc.includes('camp') ||
    details.includes('camp') ||
    loc.includes('হোয়াইকং')
  );
};

export const matchesNominalStatusBox = (p: Personnel, box: NominalStatusBox): boolean => {
  if (!p) return false;
  switch (box) {
    case 'ERE':
      return p.outOfUnitCategory === 'ERE' || p.status === 'ERE';
    case 'Msn':
      return p.outOfUnitCategory === 'Msn' || p.status === 'Msn';
    case 'Att':
      return p.outOfUnitCategory === 'Att' || p.status === 'Att' || p.status === 'Attached Out';
    case 'Comd':
      return (
        !isFdmnPersonnel(p) &&
        (p.outOfUnitCategory === 'Comd' ||
          p.status === 'Comd' ||
          Boolean(p.comdAssignment) ||
          (p.status === 'Temp Duty' && !p.outOfUnitCategory))
      );
    case 'Course':
      return (
        p.outOfUnitCategory === 'Course' ||
        (!p.outOfUnitCategory && (p.status === 'Course' || p.status === 'Course/Trg'))
      );
    case 'In Unit':
      return (
        !isCivilianRank(p.rk, p.trade) &&
        normalizeBattery(p.battery) !== 'Civilian' &&
        !p.outOfUnitCategory &&
        (p.status === 'In Unit' || p.status === 'Present' || !p.status)
      );
  }
};

export const MasterPersonnelPage: React.FC<MasterPersonnelPageProps> = ({
  onViewDossier,
}) => {
  const {
    personnelList,
    currentUser,
    isGuest,
    showNotification,
    ranksList,
    authEstablishmentList,
    theme,
    assignOutOfUnit,
    cancelOutOfUnit,
  } = useApp();
  const isLight = theme === 'light';
  const nominalTableRef = useRef<HTMLDivElement>(null);

  const isBsm = ['P BSM', 'Q BSM', 'R BSM', 'HQ BSM', 'EME JCO', 'BSM'].includes(currentUser.role);
  const rawAssigned =
    currentUser.assignedBattery ||
    (currentUser.role === 'P BSM'
      ? 'P Bty'
      : currentUser.role === 'Q BSM'
      ? 'Q Bty'
      : currentUser.role === 'R BSM'
      ? 'R Bty'
      : currentUser.role === 'HQ BSM'
      ? 'HQ Bty'
      : currentUser.role === 'EME JCO'
      ? 'EME'
      : 'P Bty');
  const assignedBattery: Battery = (normalizeBattery(rawAssigned) || 'P Bty') as Battery;

  // Battery serial: P Bty, Q Bty, R Bty, HQ Bty, EME
  const batteryOrder: Battery[] = ['P Bty', 'Q Bty', 'R Bty', 'HQ Bty', 'EME'];

  // Three primary modes: 'REGT' (Regt Nominal), 'BTY' (Bty Nominal), or 'CIVILIAN' (Civilian Staff)
  const [viewMode, setViewMode] = useState<'REGT' | 'BTY' | 'CIVILIAN'>(isBsm ? 'BTY' : 'REGT');
  const [activeBatteryTab, setActiveBatteryTab] = useState<Battery>(
    isBsm ? assignedBattery : ((normalizeBattery(currentUser.assignedBattery || 'P Bty') || 'P Bty') as Battery)
  );

  // Category, status box, matrix cell & trade filter state
  const [selectedCategory, setSelectedCategory] = useState<RankCategoryFilter>('ALL');
  const [selectedStatusBox, setSelectedStatusBox] = useState<NominalStatusFilter>('ALL');
  const [matrixSelection, setMatrixSelection] = useState<ActiveMatrixSelection | null>(null);
  const [selectedCivilianTrade, setSelectedCivilianTrade] = useState<string>('ALL');
  const [isOthersExpanded, setIsOthersExpanded] = useState<boolean>(false);

  // Local Add New Personnel Modal (pre-fills active Battery & active Status Box)
  const [isLocalAddOpen, setIsLocalAddOpen] = useState(false);

  // Assign Existing Personnel to Active Status Box Modal
  const [isAssignStatusModalOpen, setIsAssignStatusModalOpen] = useState(false);
  const [assignStatusTarget, setAssignStatusTarget] = useState<NominalStatusBox>('ERE');
  const [assignSoldierSearch, setAssignSoldierSearch] = useState('');
  const [isAssignDropdownOpen, setIsAssignDropdownOpen] = useState(false);
  const [selectedExistingPersonId, setSelectedExistingPersonId] = useState('');
  const [assignLocation, setAssignLocation] = useState('');
  const [assignStartDate, setAssignStartDate] = useState(new Date().toISOString().split('T')[0]);
  const [assignEndDate, setAssignEndDate] = useState('');
  const [assignAuthority, setAssignAuthority] = useState('');
  const [assignRemarks, setAssignRemarks] = useState('');

  // Switch view mode handler (preserves selectedStatusBox when switching REGT <-> BTY)
  const handleSetViewMode = (mode: 'REGT' | 'BTY' | 'CIVILIAN') => {
    if (isBsm && mode !== 'BTY') {
      showNotification?.('বিএসএম রোল শুধুমাত্র নিজ ব্যাটারির সৈনিকদের তালিকা দেখতে পারেন।', 'error');
      return;
    }
    setViewMode(mode);
    setSelectedCategory('ALL');
    setMatrixSelection(null);
    if (mode === 'CIVILIAN') {
      setSelectedStatusBox('ALL');
    }
    setSelectedCivilianTrade('ALL');
    setIsOthersExpanded(false);
  };

  // Switch battery tab handler (preserves selectedStatusBox for smooth battery-wise drilldown)
  const handleSelectBattery = (bty: Battery) => {
    if (isBsm && bty !== assignedBattery) {
      showNotification?.(`বিএসএম হিসেবে আপনি শুধুমাত্র ${assignedBattery}-র তথ্য দেখতে পারবেন।`, 'error');
      return;
    }
    setActiveBatteryTab(bty);
    setSelectedCategory('ALL');
    setMatrixSelection(null);
    setIsOthersExpanded(false);
  };

  const handleSelectMatrixCell = (selection: ActiveMatrixSelection | null) => {
    setMatrixSelection(selection);
    if (selection) {
      setSelectedStatusBox('ALL');
      setSelectedCategory('ALL');
      setTimeout(() => {
        nominalTableRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 60);
    }
  };

  const openAssignToStatusBox = (box: NominalStatusBox) => {
    if (isGuest) {
      showNotification?.('গেস্ট মোডে তথ্য পরিবর্তন করা যাবে না।', 'error');
      return;
    }
    setAssignStatusTarget(box);
    setAssignSoldierSearch('');
    setSelectedExistingPersonId('');
    setIsAssignDropdownOpen(false);
    setAssignLocation('');
    setAssignStartDate(new Date().toISOString().split('T')[0]);
    setAssignEndDate('');
    setAssignAuthority('');
    setAssignRemarks('');
    setIsAssignStatusModalOpen(true);
  };

  const handleSaveAssignStatus = (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) return;
    const person = personnelList.find((p) => p.id === selectedExistingPersonId);
    if (!person) {
      showNotification?.('অনুগ্রহ করে তালিকা থেকে একজন সদস্য নির্বাচন করুন।', 'error');
      return;
    }
    if (assignStatusTarget === 'In Unit') {
      cancelOutOfUnit(person.id);
      showNotification?.(`${formatRankTradeName(person.rk, person.trade, person.name)}-কে In Unit হিসেবে যুক্ত করা হয়েছে।`);
    } else {
      assignOutOfUnit(person.id, assignStatusTarget as OutOfUnitCategory, {
        location: assignLocation.trim() || undefined,
        startDate: assignStartDate || undefined,
        endDate: assignEndDate || undefined,
        authority: assignAuthority.trim() || undefined,
        remarks: assignRemarks.trim() || undefined,
      });
    }
    setIsAssignStatusModalOpen(false);
  };

  // Filter list depending on selected mode and BSM isolation
  const currentScopePersonnel = useMemo(() => {
    if (isBsm) {
      return personnelList.filter((p) => matchesBatteryFilter(p.battery, assignedBattery));
    }
    if (viewMode === 'CIVILIAN') {
      return personnelList.filter((p) => isCivilianRank(p.rk, p.trade) || matchesBatteryFilter(p.battery, 'Civilian'));
    }
    return viewMode === 'REGT'
      ? personnelList
      : personnelList.filter((p) => matchesBatteryFilter(p.battery, activeBatteryTab));
  }, [isBsm, assignedBattery, viewMode, activeBatteryTab, personnelList]);

  // Overall counts
  const militaryPersonnelCount = useMemo(
    () => personnelList.filter((p) => !isCivilianRank(p.rk, p.trade) && p.battery !== 'Civilian').length,
    [personnelList]
  );
  const civilianTotalCount = useMemo(
    () => personnelList.filter((p) => isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian').length,
    [personnelList]
  );

  // Civilian Trade Counts
  const civilianDupiCount = useMemo(
    () =>
      personnelList.filter(
        (p) =>
          (isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian') &&
          (p.trade || '').toLowerCase().includes('dupi')
      ).length,
    [personnelList]
  );
  const civilianBarberCount = useMemo(
    () =>
      personnelList.filter(
        (p) =>
          (isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian') &&
          (p.trade || '').toLowerCase().includes('barber')
      ).length,
    [personnelList]
  );
  const civilianTailorCount = useMemo(
    () =>
      personnelList.filter(
        (p) =>
          (isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian') &&
          (p.trade || '').toLowerCase().includes('tailor')
      ).length,
    [personnelList]
  );
  const civilianCarpenterCount = useMemo(
    () =>
      personnelList.filter(
        (p) =>
          (isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian') &&
          (p.trade || '').toLowerCase().includes('carpenter')
      ).length,
    [personnelList]
  );
  const civilianMaliCount = useMemo(
    () =>
      personnelList.filter(
        (p) =>
          (isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian') &&
          (p.trade || '').toLowerCase().includes('mali')
      ).length,
    [personnelList]
  );
  const civilianDriverCount = useMemo(
    () =>
      personnelList.filter(
        (p) =>
          (isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian') &&
          (p.trade || '').toLowerCase().includes('driver')
      ).length,
    [personnelList]
  );

  // Military Rank Category Counts
  const officerCount = useMemo(
    () => currentScopePersonnel.filter((p) => isOfficerRank(p.rk)).length,
    [currentScopePersonnel]
  );
  const jcoCount = useMemo(
    () => currentScopePersonnel.filter((p) => isJCORank(p.rk)).length,
    [currentScopePersonnel]
  );
  const orCount = useMemo(
    () => currentScopePersonnel.filter((p) => isORRank(p.rk)).length,
    [currentScopePersonnel]
  );
  const civilianCount = useMemo(
    () => currentScopePersonnel.filter((p) => isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian').length,
    [currentScopePersonnel]
  );
  const nceCount = useMemo(
    () => currentScopePersonnel.filter((p) => isNCERank(p.rk, p.trade)).length,
    [currentScopePersonnel]
  );
  const ncuCount = useMemo(
    () => currentScopePersonnel.filter((p) => isNCURank(p.rk, p.trade)).length,
    [currentScopePersonnel]
  );
  const rcoCount = useMemo(
    () => currentScopePersonnel.filter((p) => isRCORank(p.rk, p.trade)).length,
    [currentScopePersonnel]
  );
  const othersCount = useMemo(
    () =>
      currentScopePersonnel.filter(
        (p) =>
          isRCORank(p.rk, p.trade) ||
          isNCERank(p.rk, p.trade) ||
          isNCURank(p.rk, p.trade)
      ).length,
    [currentScopePersonnel]
  );

  // Interactive 6-Box Status Counts (for current scope: Full Regiment OR Selected Battery)
  const statusBoxCounts = useMemo(() => {
    const counts: Record<NominalStatusBox, number> = {
      ERE: 0,
      Msn: 0,
      Att: 0,
      Comd: 0,
      Course: 0,
      'In Unit': 0,
    };
    currentScopePersonnel.forEach((p) => {
      if (matchesNominalStatusBox(p, 'ERE')) counts.ERE++;
      else if (matchesNominalStatusBox(p, 'Msn')) counts.Msn++;
      else if (matchesNominalStatusBox(p, 'Att')) counts.Att++;
      else if (matchesNominalStatusBox(p, 'Comd')) counts.Comd++;
      else if (matchesNominalStatusBox(p, 'Course')) counts.Course++;
      else if (matchesNominalStatusBox(p, 'In Unit')) counts['In Unit']++;
    });
    return counts;
  }, [currentScopePersonnel]);

  // Full Regiment & Battery Breakdown for whichever Status Box is currently active
  const activeStatusScopeBreakdown = useMemo(() => {
    if (selectedStatusBox === 'ALL') {
      return { fullRegt: 0, byBattery: { 'P Bty': 0, 'Q Bty': 0, 'R Bty': 0, 'HQ Bty': 0, EME: 0 } as Record<Battery, number> };
    }
    const matchingAll = (personnelList || []).filter((p) => matchesNominalStatusBox(p, selectedStatusBox));
    const byBattery: Record<Battery, number> = {
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      'HQ Bty': 0,
      EME: 0,
      Civilian: 0,
    };
    matchingAll.forEach((p) => {
      const b = normalizeBattery(p.battery) as Battery;
      if (byBattery[b] !== undefined) byBattery[b]++;
    });
    return { fullRegt: matchingAll.length, byBattery };
  }, [personnelList, selectedStatusBox]);

  // Search suggestions for "Assign Existing Soldier" modal
  const matchingExistingForAssign = useMemo(() => {
    const pool = isBsm
      ? personnelList.filter((p) => matchesBatteryFilter(p.battery, assignedBattery))
      : viewMode === 'BTY'
      ? personnelList.filter((p) => matchesBatteryFilter(p.battery, activeBatteryTab))
      : personnelList;
    const q = assignSoldierSearch.toLowerCase().trim();
    const filtered = !q
      ? pool
      : pool.filter(
          (p) =>
            (p.snkNo || '').toLowerCase().includes(q) ||
            (p.name || '').toLowerCase().includes(q) ||
            (p.rk || '').toLowerCase().includes(q) ||
            (p.trade || '').toLowerCase().includes(q) ||
            (p.battery || '').toLowerCase().includes(q)
        );
    return sortBySeniority(filtered, ranksList).slice(0, 12);
  }, [personnelList, isBsm, assignedBattery, viewMode, activeBatteryTab, assignSoldierSearch, ranksList]);

  // Filter displayed personnel according to selected rank category, status box, or civilian trade
  const displayedPersonnel = useMemo(() => {
    if (viewMode === 'CIVILIAN') {
      let list = currentScopePersonnel;
      if (selectedCivilianTrade !== 'ALL') {
        list = list.filter((p) =>
          (p.trade || '').toLowerCase().includes(selectedCivilianTrade.toLowerCase())
        );
      }
      return sortBySeniority(list, ranksList);
    }

    let list = currentScopePersonnel;
    if (viewMode === 'REGT' && matrixSelection) {
      list = list.filter((p) => matchesMatrixSelection(p, matrixSelection));
      return sortBySeniority(list, ranksList);
    }

    if (selectedStatusBox !== 'ALL') {
      list = list.filter((p) => matchesNominalStatusBox(p, selectedStatusBox));
    }

    if (selectedCategory === 'OFFICER') {
      list = list.filter((p) => isOfficerRank(p.rk));
    } else if (selectedCategory === 'JCO') {
      list = list.filter((p) => isJCORank(p.rk));
    } else if (selectedCategory === 'OR') {
      list = list.filter((p) => isORRank(p.rk));
    } else if (selectedCategory === 'CIVILIAN') {
      list = list.filter((p) => isCivilianRank(p.rk, p.trade) || p.battery === 'Civilian');
    } else if (selectedCategory === 'NCE') {
      list = list.filter((p) => isNCERank(p.rk, p.trade));
    } else if (selectedCategory === 'NCU') {
      list = list.filter((p) => isNCURank(p.rk, p.trade));
    } else if (selectedCategory === 'RCO') {
      list = list.filter((p) => isRCORank(p.rk, p.trade));
    } else if (selectedCategory === 'OTHERS') {
      list = list.filter(
        (p) =>
          isRCORank(p.rk, p.trade) ||
          isNCERank(p.rk, p.trade) ||
          isNCURank(p.rk, p.trade)
      );
    }
    return sortBySeniority(list, ranksList);
  }, [currentScopePersonnel, selectedCategory, selectedStatusBox, matrixSelection, selectedCivilianTrade, viewMode, ranksList]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl border shadow-xl ${
        isLight
          ? 'bg-gradient-to-r from-slate-50 via-white to-slate-50 border-slate-200'
          : 'bg-gradient-to-r from-slate-950 via-slate-900 to-slate-950 border-slate-800'
      }`}>
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={`text-[10px] font-mono font-bold uppercase tracking-widest px-2 py-0.5 rounded border ${
                viewMode === 'CIVILIAN'
                  ? isLight ? 'text-purple-700 bg-purple-50 border-purple-200' : 'text-purple-400 bg-purple-500/10 border-purple-500/20'
                  : isLight ? 'text-rose-700 bg-rose-50 border-rose-200' : 'text-rose-400 bg-rose-500/10 border-rose-500/20'
              }`}
            >
              {viewMode === 'REGT'
                ? 'Regt Nominal Roll'
                : viewMode === 'CIVILIAN'
                ? 'Civilian Staff Nominal Roll'
                : `${activeBatteryTab} Nominal Roll`}
            </span>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded ${
              isLight ? 'text-slate-600 bg-slate-200' : 'text-slate-400 bg-slate-800'
            }`}>
              {displayedPersonnel.length} {viewMode === 'CIVILIAN' ? 'Staff' : 'Personnel'}
            </span>
          </div>
          <h1 className={`text-xl sm:text-2xl font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
            {viewMode === 'REGT'
              ? 'Regt Nominal'
              : viewMode === 'CIVILIAN'
              ? 'Civilian Staff (বেসামরিক কর্মী)'
              : `${activeBatteryTab} Nominal`}
          </h1>
        </div>

        {!isGuest && ['Admin', 'RSM', 'CO', 'Offr', 'P BSM', 'Q BSM', 'R BSM', 'HQ BSM', 'EME JCO', 'BSM'].includes(currentUser.role) && (
          <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
            {selectedStatusBox !== 'ALL' && (
              <button
                type="button"
                onClick={() => openAssignToStatusBox(selectedStatusBox)}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold shadow-md transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>বিদ্যমান সদস্য ({selectedStatusBox})</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsLocalAddOpen(true)}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-lg shadow-rose-900/40 transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4" />
              <span>
                {selectedStatusBox !== 'ALL'
                  ? `নতুন সদস্য (${selectedStatusBox})`
                  : 'নতুন সদস্য যুক্ত করুন'}
              </span>
            </button>
          </div>
        )}
      </div>

      {/* Primary Toggle: "Regt Nominal" vs "Bty Nominal" vs "Civilian Staff" */}
      <div className={`p-2 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-900 border-slate-800'
      }`}>
        <div className="flex items-center gap-2 flex-wrap">
          {!isBsm && (
            <button
              onClick={() => handleSetViewMode('REGT')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'REGT'
                  ? 'bg-rose-600 text-white shadow-md shadow-rose-950/40 border border-rose-500'
                  : isLight
                  ? 'bg-white text-slate-700 hover:text-slate-950 border border-slate-200'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              <Layers className="w-4 h-4" />
              <span>Regt Nominal ({personnelList.length})</span>
            </button>
          )}

          <button
            onClick={() => handleSetViewMode('BTY')}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              viewMode === 'BTY'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-950/40 border border-rose-500'
                : isLight
                ? 'bg-white text-slate-700 hover:text-slate-950 border border-slate-200'
                : 'bg-slate-950 text-slate-400 hover:text-white border border-slate-800'
            }`}
          >
            <Building2 className="w-4 h-4" />
            <span>{isBsm ? `${assignedBattery} Nominal (Your Unit)` : `Bty Nominal (${militaryPersonnelCount})`}</span>
          </button>

          {!isBsm && (
            <button
              onClick={() => handleSetViewMode('CIVILIAN')}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                viewMode === 'CIVILIAN'
                  ? 'bg-purple-600 text-white shadow-md shadow-purple-950/40 border border-purple-500'
                  : isLight
                  ? 'bg-white text-purple-700 hover:text-purple-900 border border-purple-200'
                  : 'bg-slate-950 text-purple-400 hover:text-purple-300 border border-purple-900/40'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>Civilian Staff ({civilianTotalCount})</span>
            </button>
          )}
        </div>

        {/* Battery Sub-Tabs (P, Q, R, HQ, EME) - Exclusively for military batteries */}
        {viewMode === 'BTY' && (
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(isBsm ? [assignedBattery] : batteryOrder).map((bty) => {
              const count = personnelList.filter((p) => matchesBatteryFilter(p.battery, bty)).length;
              const isSelected = activeBatteryTab === bty;
              return (
                <button
                  key={bty}
                  onClick={() => handleSelectBattery(bty)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono font-bold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-amber-500 text-slate-950 shadow-md font-extrabold'
                      : isLight
                      ? 'bg-white text-slate-700 hover:text-slate-950 border border-slate-200'
                      : 'bg-slate-950 text-slate-300 hover:text-white border border-slate-800'
                  }`}
                >
                  <span>{bty}</span>
                  <span
                    className={`text-[10px] px-1.5 rounded ${
                      isSelected
                        ? 'bg-black/20 text-black'
                        : isLight
                        ? 'bg-slate-200 text-slate-700'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* CIVILIAN VIEW MODE: Trade Summary Filter Cards */}
      {viewMode === 'CIVILIAN' ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
            {/* All Civilians */}
            <button
              type="button"
              onClick={() => setSelectedCivilianTrade('ALL')}
              className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCivilianTrade === 'ALL'
                  ? isLight
                    ? 'bg-purple-100 border-purple-500 ring-2 ring-purple-400 shadow-md'
                    : 'bg-purple-950/80 border-purple-500 ring-2 ring-purple-500/50 shadow-lg shadow-purple-950/50'
                  : isLight
                  ? 'bg-white border-purple-200 hover:border-purple-300 hover:bg-purple-50/40 shadow-sm'
                  : 'bg-slate-900 border-purple-500/30 hover:border-purple-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`flex items-center justify-between text-xs font-bold ${isLight ? 'text-purple-800' : 'text-purple-300'}`}>
                <span>All Civilian</span>
                <Users className="w-3.5 h-3.5 text-purple-500" />
              </div>
              <div className={`text-xl sm:text-2xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {civilianTotalCount}
              </div>
              <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-purple-700' : 'text-purple-400/80'}`}>সব বেসামরিক</div>
            </button>

            {/* Dupi (Laundry) */}
            <button
              type="button"
              onClick={() => setSelectedCivilianTrade((prev) => (prev === 'Dupi' ? 'ALL' : 'Dupi'))}
              className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCivilianTrade === 'Dupi'
                  ? isLight
                    ? 'bg-cyan-100 border-cyan-500 ring-2 ring-cyan-400 shadow-md'
                    : 'bg-cyan-950/80 border-cyan-500 ring-2 ring-cyan-500/50 shadow-lg shadow-cyan-950/50'
                  : isLight
                  ? 'bg-white border-cyan-200 hover:border-cyan-300 hover:bg-cyan-50/40 shadow-sm'
                  : 'bg-slate-900 border-cyan-500/30 hover:border-cyan-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`flex items-center justify-between text-xs font-bold ${isLight ? 'text-cyan-800' : 'text-cyan-300'}`}>
                <span>Dupi (ধোপা)</span>
                <Sparkles className="w-3.5 h-3.5 text-cyan-500" />
              </div>
              <div className={`text-xl sm:text-2xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {civilianDupiCount}
              </div>
              <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-cyan-700' : 'text-cyan-400/80'}`}>1 Contractor, 5 Dupi</div>
            </button>

            {/* Barber */}
            <button
              type="button"
              onClick={() => setSelectedCivilianTrade((prev) => (prev === 'Barber' ? 'ALL' : 'Barber'))}
              className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCivilianTrade === 'Barber'
                  ? isLight
                    ? 'bg-amber-100 border-amber-500 ring-2 ring-amber-400 shadow-md'
                    : 'bg-amber-950/80 border-amber-500 ring-2 ring-amber-500/50 shadow-lg shadow-amber-950/50'
                  : isLight
                  ? 'bg-white border-amber-200 hover:border-amber-300 hover:bg-amber-50/40 shadow-sm'
                  : 'bg-slate-900 border-amber-500/30 hover:border-amber-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`flex items-center justify-between text-xs font-bold ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
                <span>Barber (নাপিত)</span>
                <Scissors className="w-3.5 h-3.5 text-amber-500" />
              </div>
              <div className={`text-xl sm:text-2xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {civilianBarberCount}
              </div>
              <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-amber-700' : 'text-amber-400/80'}`}>1 Contractor, 5 Barber</div>
            </button>

            {/* Tailor */}
            <button
              type="button"
              onClick={() => setSelectedCivilianTrade((prev) => (prev === 'Tailor' ? 'ALL' : 'Tailor'))}
              className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCivilianTrade === 'Tailor'
                  ? isLight
                    ? 'bg-emerald-100 border-emerald-500 ring-2 ring-emerald-400 shadow-md'
                    : 'bg-emerald-950/80 border-emerald-500 ring-2 ring-emerald-500/50 shadow-lg shadow-emerald-950/50'
                  : isLight
                  ? 'bg-white border-emerald-200 hover:border-emerald-300 hover:bg-emerald-50/40 shadow-sm'
                  : 'bg-slate-900 border-emerald-500/30 hover:border-emerald-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`flex items-center justify-between text-xs font-bold ${isLight ? 'text-emerald-800' : 'text-emerald-300'}`}>
                <span>Tailor (দর্জি)</span>
                <Shirt className="w-3.5 h-3.5 text-emerald-500" />
              </div>
              <div className={`text-xl sm:text-2xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {civilianTailorCount}
              </div>
              <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-emerald-700' : 'text-emerald-400/80'}`}>1 Contractor, 2 Tailor</div>
            </button>

            {/* Carpenter */}
            <button
              type="button"
              onClick={() => setSelectedCivilianTrade((prev) => (prev === 'Carpenter' ? 'ALL' : 'Carpenter'))}
              className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCivilianTrade === 'Carpenter'
                  ? isLight
                    ? 'bg-rose-100 border-rose-500 ring-2 ring-rose-400 shadow-md'
                    : 'bg-rose-950/80 border-rose-500 ring-2 ring-rose-500/50 shadow-lg shadow-rose-950/50'
                  : isLight
                  ? 'bg-white border-rose-200 hover:border-rose-300 hover:bg-rose-50/40 shadow-sm'
                  : 'bg-slate-900 border-rose-500/30 hover:border-rose-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`flex items-center justify-between text-xs font-bold ${isLight ? 'text-rose-800' : 'text-rose-300'}`}>
                <span>Carpenter</span>
                <Wrench className="w-3.5 h-3.5 text-rose-500" />
              </div>
              <div className={`text-xl sm:text-2xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {civilianCarpenterCount}
              </div>
              <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-rose-700' : 'text-rose-400/80'}`}>কাঠমিস্ত্রি</div>
            </button>

            {/* Mali */}
            <button
              type="button"
              onClick={() => setSelectedCivilianTrade((prev) => (prev === 'Mali' ? 'ALL' : 'Mali'))}
              className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCivilianTrade === 'Mali'
                  ? isLight
                    ? 'bg-lime-100 border-lime-500 ring-2 ring-lime-400 shadow-md'
                    : 'bg-lime-950/80 border-lime-500 ring-2 ring-lime-500/50 shadow-lg shadow-lime-950/50'
                  : isLight
                  ? 'bg-white border-lime-200 hover:border-lime-300 hover:bg-lime-50/40 shadow-sm'
                  : 'bg-slate-900 border-lime-500/30 hover:border-lime-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`flex items-center justify-between text-xs font-bold ${isLight ? 'text-lime-800' : 'text-lime-300'}`}>
                <span>Mali (মালী)</span>
                <Sprout className="w-3.5 h-3.5 text-lime-600" />
              </div>
              <div className={`text-xl sm:text-2xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {civilianMaliCount}
              </div>
              <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-lime-700' : 'text-lime-400/80'}`}>বাগান পরিচর্যাকারী</div>
            </button>

            {/* Auto Driver */}
            <button
              type="button"
              onClick={() => setSelectedCivilianTrade((prev) => (prev === 'Driver' ? 'ALL' : 'Driver'))}
              className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCivilianTrade === 'Driver'
                  ? isLight
                    ? 'bg-indigo-100 border-indigo-500 ring-2 ring-indigo-400 shadow-md'
                    : 'bg-indigo-950/80 border-indigo-500 ring-2 ring-indigo-500/50 shadow-lg shadow-indigo-950/50'
                  : isLight
                  ? 'bg-white border-indigo-200 hover:border-indigo-300 hover:bg-indigo-50/40 shadow-sm'
                  : 'bg-slate-900 border-indigo-500/30 hover:border-indigo-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`flex items-center justify-between text-xs font-bold ${isLight ? 'text-indigo-800' : 'text-indigo-300'}`}>
                <span>Auto Driver</span>
                <Car className="w-3.5 h-3.5 text-indigo-500" />
              </div>
              <div className={`text-xl sm:text-2xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {civilianDriverCount}
              </div>
              <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-indigo-700' : 'text-indigo-400/80'}`}>অটো চালক</div>
            </button>
          </div>

          {/* Trade Filter Indicator */}
          {selectedCivilianTrade !== 'ALL' && (
            <div className={`flex items-center justify-between px-3.5 py-2 rounded-lg border text-xs ${
              isLight ? 'bg-white border-purple-200 shadow-sm' : 'bg-slate-900/90 border-purple-900/50'
            }`}>
              <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                Filtered by Trade:{' '}
                <strong className={`font-mono font-bold ${isLight ? 'text-purple-800' : 'text-purple-300'}`}>
                  {selectedCivilianTrade}
                </strong>{' '}
                ({displayedPersonnel.length} staff)
              </span>
              <button
                type="button"
                onClick={() => setSelectedCivilianTrade('ALL')}
                className={`font-semibold underline cursor-pointer ${
                  isLight ? 'text-purple-700 hover:text-purple-900' : 'text-purple-400 hover:text-purple-300'
                }`}
              >
                Show All Civilians
              </button>
            </div>
          )}
        </div>
      ) : viewMode === 'REGT' ? (
        /* REGT VIEW MODE: Full Sub-Unit x Rank Category x Strength Matrix (Click any box to view nominal below) */
        <RegimentNominalMatrix
          personnelList={personnelList}
          authEstablishmentList={authEstablishmentList}
          activeSelection={matrixSelection}
          onSelectCell={handleSelectMatrixCell}
          isLight={isLight}
        />
      ) : (
        /* BTY VIEW MODE: Military Hierarchy Summary Cards */
        <div
          className={`grid gap-3 ${
            activeBatteryTab === 'HQ Bty'
              ? 'grid-cols-2 sm:grid-cols-4'
              : 'grid-cols-3'
          }`}
        >
          {/* Officer Card */}
          <button
            type="button"
            onClick={() => {
              setSelectedCategory((prev) => (prev === 'OFFICER' ? 'ALL' : 'OFFICER'));
              setIsOthersExpanded(false);
            }}
            className={`p-4 rounded-xl text-left transition-all cursor-pointer border ${
              selectedCategory === 'OFFICER'
                ? isLight
                  ? 'bg-rose-100 border-rose-500 ring-2 ring-rose-400 shadow-md'
                  : 'bg-rose-950/60 border-rose-500 ring-2 ring-rose-500/50 shadow-lg shadow-rose-950/50'
                : isLight
                ? 'bg-white border-slate-200 hover:border-rose-300 hover:bg-rose-50/30 shadow-sm'
                : 'bg-slate-900 border-rose-500/30 hover:border-rose-500/60 hover:bg-slate-850'
            }`}
          >
            <div className={`text-sm sm:text-base font-bold ${isLight ? 'text-rose-800' : 'text-rose-300'}`}>
              Offr
            </div>
            <div className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              {officerCount}
            </div>
          </button>

          {/* JCO Card */}
          <button
            type="button"
            onClick={() => {
              setSelectedCategory((prev) => (prev === 'JCO' ? 'ALL' : 'JCO'));
              setIsOthersExpanded(false);
            }}
            className={`p-4 rounded-xl text-left transition-all cursor-pointer border ${
              selectedCategory === 'JCO'
                ? isLight
                  ? 'bg-amber-100 border-amber-500 ring-2 ring-amber-400 shadow-md'
                  : 'bg-amber-950/60 border-amber-500 ring-2 ring-amber-500/50 shadow-lg shadow-amber-950/50'
                : isLight
                ? 'bg-white border-slate-200 hover:border-amber-300 hover:bg-amber-50/30 shadow-sm'
                : 'bg-slate-900 border-amber-500/30 hover:border-amber-500/60 hover:bg-slate-850'
            }`}
          >
            <div className={`text-sm sm:text-base font-bold ${isLight ? 'text-amber-800' : 'text-amber-300'}`}>
              JCO
            </div>
            <div className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              {jcoCount}
            </div>
          </button>

          {/* OR Card */}
          <button
            type="button"
            onClick={() => {
              setSelectedCategory((prev) => (prev === 'OR' ? 'ALL' : 'OR'));
              setIsOthersExpanded(false);
            }}
            className={`p-4 rounded-xl text-left transition-all cursor-pointer border ${
              selectedCategory === 'OR'
                ? isLight
                  ? 'bg-blue-100 border-blue-500 ring-2 ring-blue-400 shadow-md'
                  : 'bg-blue-950/60 border-blue-500 ring-2 ring-blue-500/50 shadow-lg shadow-blue-950/50'
                : isLight
                ? 'bg-white border-slate-200 hover:border-blue-300 hover:bg-blue-50/30 shadow-sm'
                : 'bg-slate-900 border-blue-500/30 hover:border-blue-500/60 hover:bg-slate-850'
            }`}
          >
            <div className={`text-sm sm:text-base font-bold ${isLight ? 'text-blue-800' : 'text-blue-300'}`}>
              OR
            </div>
            <div className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
              {orCount}
            </div>
          </button>

          {/* NC(E) Card (for Regt Nominal) */}
          {viewMode === 'REGT' && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory((prev) => (prev === 'NCE' ? 'ALL' : 'NCE'));
                setIsOthersExpanded(false);
              }}
              className={`p-4 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCategory === 'NCE'
                  ? isLight
                    ? 'bg-orange-100 border-orange-500 ring-2 ring-orange-400 shadow-md'
                    : 'bg-orange-950/60 border-orange-500 ring-2 ring-orange-500/50 shadow-lg shadow-orange-950/50'
                  : isLight
                  ? 'bg-white border-slate-200 hover:border-orange-300 hover:bg-orange-50/30 shadow-sm'
                  : 'bg-slate-900 border-orange-500/30 hover:border-orange-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`text-sm sm:text-base font-bold ${isLight ? 'text-orange-800' : 'text-orange-300'}`}>
                NC(E)
              </div>
              <div className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {nceCount}
              </div>
            </button>
          )}

          {/* NC(U) Card (for Regt Nominal) */}
          {viewMode === 'REGT' && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory((prev) => (prev === 'NCU' ? 'ALL' : 'NCU'));
                setIsOthersExpanded(false);
              }}
              className={`p-4 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCategory === 'NCU'
                  ? isLight
                    ? 'bg-teal-100 border-teal-500 ring-2 ring-teal-400 shadow-md'
                    : 'bg-teal-950/60 border-teal-500 ring-2 ring-teal-500/50 shadow-lg shadow-teal-950/50'
                  : isLight
                  ? 'bg-white border-slate-200 hover:border-teal-300 hover:bg-teal-50/30 shadow-sm'
                  : 'bg-slate-900 border-teal-500/30 hover:border-teal-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`text-sm sm:text-base font-bold ${isLight ? 'text-teal-800' : 'text-teal-300'}`}>
                NC(U)
              </div>
              <div className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {ncuCount}
              </div>
            </button>
          )}

          {/* Civilian Card (for Regt Nominal) */}
          {viewMode === 'REGT' && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory((prev) => (prev === 'CIVILIAN' ? 'ALL' : 'CIVILIAN'));
                setIsOthersExpanded(false);
              }}
              className={`p-4 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCategory === 'CIVILIAN'
                  ? isLight
                    ? 'bg-purple-100 border-purple-500 ring-2 ring-purple-400 shadow-md'
                    : 'bg-purple-950/60 border-purple-500 ring-2 ring-purple-500/50 shadow-lg shadow-purple-950/50'
                  : isLight
                  ? 'bg-white border-slate-200 hover:border-purple-300 hover:bg-purple-50/30 shadow-sm'
                  : 'bg-slate-900 border-purple-500/30 hover:border-purple-500/60 hover:bg-slate-850'
              }`}
            >
              <div className={`text-sm sm:text-base font-bold ${isLight ? 'text-purple-800' : 'text-purple-300'}`}>
                Civilian
              </div>
              <div className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {civilianCount}
              </div>
            </button>
          )}

          {/* Others Card (Only for HQ Battery: NC(E), NC(U), RCO) */}
          {viewMode === 'BTY' && activeBatteryTab === 'HQ Bty' && (
            <button
              type="button"
              onClick={() => {
                const willExpand = !isOthersExpanded;
                setIsOthersExpanded(willExpand);
                setSelectedCategory(willExpand ? 'OTHERS' : 'ALL');
              }}
              className={`p-4 rounded-xl text-left transition-all cursor-pointer border ${
                selectedCategory === 'OTHERS' || selectedCategory === 'NCE' || selectedCategory === 'NCU' || selectedCategory === 'RCO'
                  ? isLight
                    ? 'bg-emerald-100 border-emerald-500 ring-2 ring-emerald-400 shadow-md'
                    : 'bg-emerald-950/60 border-emerald-500 ring-2 ring-emerald-500/50 shadow-lg shadow-emerald-950/50'
                  : isLight
                  ? 'bg-white border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/30 shadow-sm'
                  : 'bg-slate-900 border-emerald-500/30 hover:border-emerald-500/60 hover:bg-slate-850'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className={`text-sm sm:text-base font-bold ${isLight ? 'text-emerald-800' : 'text-emerald-300'}`}>
                  Others
                </div>
                <ChevronDown
                  className={`w-4 h-4 text-emerald-500 transition-transform duration-200 ${
                    isOthersExpanded ? 'rotate-180' : ''
                  }`}
                />
              </div>
              <div className={`text-2xl sm:text-3xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                {othersCount}
              </div>
            </button>
          )}
        </div>
      )}

      {/* Interactive Status / Posting Boxes: ERE, Msn, Att, Comd, Course, In Unit (both REGT & BTY views) */}
      {viewMode !== 'CIVILIAN' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span className={`text-[11px] font-bold uppercase tracking-wider ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              পোস্টিং / স্ট্যাটাস বক্স (ক্লিক করে ফুল রেজিমেন্ট বা ব্যাটারী অনুযায়ী দেখুন)
            </span>
            {selectedStatusBox !== 'ALL' && (
              <button
                type="button"
                onClick={() => setSelectedStatusBox('ALL')}
                className={`text-xs font-semibold underline cursor-pointer ${
                  isLight ? 'text-rose-600 hover:text-rose-800' : 'text-rose-400 hover:text-rose-300'
                }`}
              >
                সকল স্ট্যাটাস দেখুন (Show All)
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {NOMINAL_STATUS_BOX_CONFIG.map((box) => {
              const Icon = box.icon;
              const isSelected = selectedStatusBox === box.id;
              const count = statusBoxCounts[box.id];

              const palette = {
                violet: isSelected
                  ? isLight
                    ? 'bg-violet-100 border-violet-500 ring-2 ring-violet-400 shadow-md'
                    : 'bg-violet-950/75 border-violet-500 ring-2 ring-violet-500/50 shadow-lg'
                  : isLight
                  ? 'bg-white border-violet-200 hover:border-violet-400 hover:bg-violet-50/40 shadow-sm'
                  : 'bg-slate-900 border-violet-500/30 hover:border-violet-500/60',
                sky: isSelected
                  ? isLight
                    ? 'bg-sky-100 border-sky-500 ring-2 ring-sky-400 shadow-md'
                    : 'bg-sky-950/75 border-sky-500 ring-2 ring-sky-500/50 shadow-lg'
                  : isLight
                  ? 'bg-white border-sky-200 hover:border-sky-400 hover:bg-sky-50/40 shadow-sm'
                  : 'bg-slate-900 border-sky-500/30 hover:border-sky-500/60',
                teal: isSelected
                  ? isLight
                    ? 'bg-teal-100 border-teal-500 ring-2 ring-teal-400 shadow-md'
                    : 'bg-teal-950/75 border-teal-500 ring-2 ring-teal-500/50 shadow-lg'
                  : isLight
                  ? 'bg-white border-teal-200 hover:border-teal-400 hover:bg-teal-50/40 shadow-sm'
                  : 'bg-slate-900 border-teal-500/30 hover:border-teal-500/60',
                blue: isSelected
                  ? isLight
                    ? 'bg-blue-100 border-blue-500 ring-2 ring-blue-400 shadow-md'
                    : 'bg-blue-950/75 border-blue-500 ring-2 ring-blue-500/50 shadow-lg'
                  : isLight
                  ? 'bg-white border-blue-200 hover:border-blue-400 hover:bg-blue-50/40 shadow-sm'
                  : 'bg-slate-900 border-blue-500/30 hover:border-blue-500/60',
                cyan: isSelected
                  ? isLight
                    ? 'bg-cyan-100 border-cyan-500 ring-2 ring-cyan-400 shadow-md'
                    : 'bg-cyan-950/75 border-cyan-500 ring-2 ring-cyan-500/50 shadow-lg'
                  : isLight
                  ? 'bg-white border-cyan-200 hover:border-cyan-400 hover:bg-cyan-50/40 shadow-sm'
                  : 'bg-slate-900 border-cyan-500/30 hover:border-cyan-500/60',
                emerald: isSelected
                  ? isLight
                    ? 'bg-emerald-100 border-emerald-500 ring-2 ring-emerald-400 shadow-md'
                    : 'bg-emerald-950/75 border-emerald-500 ring-2 ring-emerald-500/50 shadow-lg'
                  : isLight
                  ? 'bg-white border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50/40 shadow-sm'
                  : 'bg-slate-900 border-emerald-500/30 hover:border-emerald-500/60',
              }[box.color];

              const titleColor = {
                violet: isLight ? 'text-violet-800' : 'text-violet-300',
                sky: isLight ? 'text-sky-800' : 'text-sky-300',
                teal: isLight ? 'text-teal-800' : 'text-teal-300',
                blue: isLight ? 'text-blue-800' : 'text-blue-300',
                cyan: isLight ? 'text-cyan-800' : 'text-cyan-300',
                emerald: isLight ? 'text-emerald-800' : 'text-emerald-300',
              }[box.color];

              return (
                <button
                  key={box.id}
                  type="button"
                  onClick={() => {
                    setMatrixSelection(null);
                    setSelectedStatusBox((prev) => (prev === box.id ? 'ALL' : box.id));
                  }}
                  className={`p-3.5 rounded-xl text-left transition-all cursor-pointer border ${palette}`}
                >
                  <div className={`flex items-center justify-between text-xs sm:text-sm font-bold ${titleColor}`}>
                    <span>{box.label}</span>
                    <Icon className="w-4 h-4 opacity-80" />
                  </div>
                  <div className={`text-xl sm:text-2xl font-black font-mono mt-1 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    {count}
                  </div>
                  <div className={`text-[10px] font-mono mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    {box.bangla}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Drilldown Scope & Add Strip when any of the 6 boxes is selected */}
          {selectedStatusBox !== 'ALL' && (
            <div className={`p-3 rounded-xl border flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
              isLight ? 'bg-slate-50 border-slate-200 shadow-xs' : 'bg-slate-900/90 border-slate-800'
            }`}>
              <div className="flex items-center gap-2 flex-wrap">
                <span className={`text-xs font-bold px-2 py-1 rounded border ${
                  isLight ? 'bg-white border-slate-300 text-slate-800' : 'bg-slate-950 border-slate-700 text-white'
                }`}>
                  {selectedStatusBox}: {displayedPersonnel.length} জন
                </span>

                {!isBsm && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => handleSetViewMode('REGT')}
                      className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer ${
                        viewMode === 'REGT'
                          ? 'bg-rose-600 text-white border-rose-500 shadow-xs'
                          : isLight
                          ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                          : 'bg-slate-950 text-slate-300 border-slate-800 hover:text-white'
                      }`}
                    >
                      Full Regt ({activeStatusScopeBreakdown.fullRegt})
                    </button>
                    {batteryOrder.map((bty) => {
                      const bCount = activeStatusScopeBreakdown.byBattery[bty] || 0;
                      const isBtyActive = viewMode === 'BTY' && activeBatteryTab === bty;
                      return (
                        <button
                          key={bty}
                          type="button"
                          onClick={() => {
                            setViewMode('BTY');
                            setActiveBatteryTab(bty);
                          }}
                          className={`px-2.5 py-1 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer ${
                            isBtyActive
                              ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-xs'
                              : isLight
                              ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:text-white'
                          }`}
                        >
                          {bty} ({bCount})
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {!isGuest && (
                  <>
                    <button
                      type="button"
                      onClick={() => openAssignToStatusBox(selectedStatusBox)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shadow-xs"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>বিদ্যমান সদস্য যোগ ({selectedStatusBox})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsLocalAddOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer shadow-xs"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>নতুন সদস্য ({selectedStatusBox})</span>
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedStatusBox('ALL')}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    isLight
                      ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                      : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                  }`}
                >
                  Show All
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Others Sub-Categories (NC(E), NC(U), RCO) for HQ Battery - STRICTLY EXCLUDES CIVILIAN */}
      {viewMode === 'BTY' && activeBatteryTab === 'HQ Bty' && isOthersExpanded && (
        <div className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 shadow-md ${
          isLight ? 'bg-white border-emerald-300' : 'bg-slate-900 border-emerald-500/40'
        }`}>
          <div className="flex items-center gap-2 flex-wrap">
            <span className={`text-xs font-mono font-bold uppercase tracking-wider ${
              isLight ? 'text-emerald-800' : 'text-emerald-400'
            }`}>
              Others Category:
            </span>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setSelectedCategory('NCE')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-2 border transition-all cursor-pointer ${
                  selectedCategory === 'NCE'
                    ? 'bg-orange-600 text-white border-orange-400 shadow-md ring-1 ring-orange-300'
                    : isLight
                    ? 'bg-slate-100 text-orange-800 border-orange-300 hover:bg-orange-50'
                    : 'bg-slate-950 text-orange-300 border-orange-500/40 hover:bg-orange-950/30'
                }`}
              >
                <span>NC(E)</span>
                <span className={`px-1.5 py-0.5 rounded text-[11px] font-mono ${isLight ? 'bg-orange-200 text-orange-900' : 'bg-black/40 text-white'}`}>
                  {nceCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedCategory('NCU')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-2 border transition-all cursor-pointer ${
                  selectedCategory === 'NCU'
                    ? 'bg-teal-600 text-white border-teal-400 shadow-md ring-1 ring-teal-300'
                    : isLight
                    ? 'bg-slate-100 text-teal-800 border-teal-300 hover:bg-teal-50'
                    : 'bg-slate-950 text-teal-300 border-teal-500/40 hover:bg-teal-950/30'
                }`}
              >
                <span>NC(U)</span>
                <span className={`px-1.5 py-0.5 rounded text-[11px] font-mono ${isLight ? 'bg-teal-200 text-teal-900' : 'bg-black/40 text-white'}`}>
                  {ncuCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedCategory('RCO')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold flex items-center gap-2 border transition-all cursor-pointer ${
                  selectedCategory === 'RCO'
                    ? 'bg-cyan-600 text-white border-cyan-400 shadow-md ring-1 ring-cyan-300'
                    : isLight
                    ? 'bg-slate-100 text-cyan-800 border-cyan-300 hover:bg-cyan-50'
                    : 'bg-slate-950 text-cyan-300 border-cyan-500/40 hover:bg-cyan-950/30'
                }`}
              >
                <span>RCO (আরসিও)</span>
                <span className={`px-1.5 py-0.5 rounded text-[11px] font-mono ${isLight ? 'bg-cyan-200 text-cyan-900' : 'bg-black/40 text-white'}`}>
                  {rcoCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedCategory('OTHERS')}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold border transition-all cursor-pointer ${
                  selectedCategory === 'OTHERS'
                    ? 'bg-emerald-600 text-white border-emerald-400 shadow-md'
                    : isLight
                    ? 'bg-slate-100 text-emerald-800 border-emerald-300 hover:bg-emerald-50'
                    : 'bg-slate-950 text-emerald-300 border-emerald-500/40 hover:bg-emerald-950/30'
                }`}
              >
                <span>All Others ({othersCount})</span>
              </button>
            </div>
          </div>
          {selectedCategory !== 'ALL' && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setIsOthersExpanded(false);
              }}
              className={`text-xs px-2.5 py-1 rounded transition-colors cursor-pointer ${
                isLight ? 'bg-slate-100 text-slate-700 hover:bg-slate-200' : 'text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700'
              }`}
            >
              Show All
            </button>
          )}
        </div>
      )}

      {/* Active Filter Indicator if user clicked a card in REGT / BTY mode */}
      {viewMode !== 'CIVILIAN' && selectedCategory !== 'ALL' && !isOthersExpanded && (
        <div className={`flex items-center justify-between px-3.5 py-2 rounded-lg border text-xs ${
          isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900/90 border-slate-800'
        }`}>
          <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
            Filtered by:{' '}
            <strong className={`font-mono font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
              {selectedCategory === 'OFFICER'
                ? 'Officer'
                : selectedCategory === 'JCO'
                ? 'JCO'
                : selectedCategory === 'OR'
                ? 'OR (Other Ranks)'
                : selectedCategory === 'NCE'
                ? 'NC(E)'
                : selectedCategory === 'NCU'
                ? 'NC(U)'
                : selectedCategory === 'CIVILIAN'
                ? 'Civilian'
                : selectedCategory === 'RCO'
                ? 'RCO'
                : selectedCategory}
            </strong>{' '}
            ({displayedPersonnel.length} personnel)
          </span>
          <button
            type="button"
            onClick={() => setSelectedCategory('ALL')}
            className={`font-semibold underline cursor-pointer ${
              isLight ? 'text-rose-600 hover:text-rose-800' : 'text-rose-400 hover:text-rose-300'
            }`}
          >
            Show All
          </button>
        </div>
      )}

      {/* Main Personnel Table Component (always preserves existing Search & Filter Toolbar) */}
      <div ref={nominalTableRef} className="scroll-mt-4 space-y-3">
        {viewMode === 'REGT' && matrixSelection && (
          <div
            className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 rounded-xl border text-xs ${
              isLight
                ? 'bg-rose-50 border-rose-200 text-rose-900 shadow-xs'
                : 'bg-rose-950/40 border-rose-500/40 text-rose-100'
            }`}
          >
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-bold">নির্বাচিত বক্স:</span>
              <span className="font-mono font-extrabold">{matrixSelection.label}</span>
              <span className="opacity-70">·</span>
              <span className="font-mono font-bold">{displayedPersonnel.length} জন</span>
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
              সব দেখুন (Show All)
            </button>
          </div>
        )}

        <PersonnelTable
          personnel={displayedPersonnel}
          fixedBattery={viewMode === 'BTY' ? activeBatteryTab : undefined}
          onViewDossier={onViewDossier}
          onOpenAddModal={() => setIsLocalAddOpen(true)}
          allowStatusEdits={currentUser.role !== 'CO'}
          title={
            viewMode === 'REGT'
              ? [
                  'Regt Nominal',
                  matrixSelection ? matrixSelection.label : '',
                  selectedStatusBox !== 'ALL' ? selectedStatusBox : '',
                  selectedCategory !== 'ALL' ? selectedCategory : '',
                ]
                  .filter(Boolean)
                  .join(' — ')
              : viewMode === 'CIVILIAN'
              ? selectedCivilianTrade !== 'ALL'
                ? `Civilian Staff (${selectedCivilianTrade})`
                : 'Civilian Staff'
              : [
                  `${activeBatteryTab} Nominal`,
                  selectedStatusBox !== 'ALL' ? selectedStatusBox : '',
                  selectedCategory !== 'ALL' ? selectedCategory : '',
                ]
                  .filter(Boolean)
                  .join(' — ')
          }
        />
      </div>

      {/* Local Add New Personnel Modal (Pre-fills active Battery & active Status Box) */}
      <AddPersonnelModal
        isOpen={isLocalAddOpen}
        onClose={() => setIsLocalAddOpen(false)}
        defaultBattery={
          viewMode === 'BTY'
            ? activeBatteryTab
            : isBsm
            ? assignedBattery
            : matrixSelection &&
              ['P Bty', 'Q Bty', 'R Bty', 'HQ Bty', 'EME'].includes(matrixSelection.subUnit)
            ? (matrixSelection.subUnit as Battery)
            : undefined
        }
        defaultStatus={selectedStatusBox !== 'ALL' ? (selectedStatusBox as ParadeStatus) : 'In Unit'}
      />

      {/* Assign Existing Soldier into ERE / Msn / Att / Comd / Course / In Unit Modal */}
      {isAssignStatusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className={`relative w-full max-w-md max-h-[90vh] overflow-y-auto border rounded-2xl shadow-2xl p-5 space-y-4 ${
            isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Plus className="w-4 h-4 text-amber-500" />
                <span>{assignStatusTarget}-এ সদস্য যুক্ত করুন</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAssignStatusModalOpen(false)}
                className={`p-1 rounded cursor-pointer ${isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-slate-800'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAssignStatus} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">ক্যাটাগরি / স্ট্যাটাস বক্স *</label>
                <select
                  value={assignStatusTarget}
                  onChange={(e) => setAssignStatusTarget(e.target.value as NominalStatusBox)}
                  className={`w-full rounded-lg p-2 border font-bold focus:outline-none focus:border-amber-500 ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                >
                  {NOMINAL_STATUS_BOX_CONFIG.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label} ({b.bangla})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold mb-1">সদস্য নির্বাচন করুন (সার্চ) *</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={assignSoldierSearch}
                    onChange={(e) => {
                      setAssignSoldierSearch(e.target.value);
                      setIsAssignDropdownOpen(true);
                    }}
                    onFocus={() => setIsAssignDropdownOpen(true)}
                    placeholder="সেনা নং, পদবি বা নাম লিখুন..."
                    className={`w-full pl-8 pr-8 py-2 rounded-lg border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                  {assignSoldierSearch && (
                    <button
                      type="button"
                      onClick={() => {
                        setAssignSoldierSearch('');
                        setSelectedExistingPersonId('');
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {isAssignDropdownOpen && (
                    <div className={`absolute left-0 right-0 top-full mt-1 border divide-y rounded-xl z-30 max-h-52 overflow-y-auto shadow-2xl ${
                      isLight ? 'bg-white border-slate-200 divide-slate-100' : 'bg-slate-900 border-slate-700 divide-slate-800'
                    }`}>
                      {matchingExistingForAssign.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setSelectedExistingPersonId(p.id);
                            setAssignSoldierSearch(`${p.snkNo} — ${formatRankTradeName(p.rk, p.trade, p.name)} (${p.battery})`);
                            setIsAssignDropdownOpen(false);
                          }}
                          className={`w-full p-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isLight ? 'hover:bg-amber-50' : 'hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-amber-500 shrink-0">{p.snkNo}</span>
                            <span className="truncate font-medium">{formatRankTradeName(p.rk, p.trade, p.name)}</span>
                          </div>
                          <span className="text-[10px] font-mono opacity-75 shrink-0">{p.battery}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {assignStatusTarget !== 'In Unit' && (
                <>
                  <div>
                    <label className="block font-semibold mb-1">স্থান / ইউনিট / কোর্স / বিবরণ</label>
                    <input
                      type="text"
                      value={assignLocation}
                      onChange={(e) => setAssignLocation(e.target.value)}
                      placeholder="যেমন: DGFI / UN Mission / AC&S / 23 Bengal..."
                      className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                        isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                      }`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold mb-1">শুরুর তারিখ</label>
                      <input
                        type="date"
                        value={assignStartDate}
                        onChange={(e) => setAssignStartDate(e.target.value)}
                        className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                          isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                        }`}
                      />
                    </div>
                    <div>
                      <label className="block font-semibold mb-1">সমাপ্তির তারিখ (ঐচ্ছিক)</label>
                      <input
                        type="date"
                        value={assignEndDate}
                        onChange={(e) => setAssignEndDate(e.target.value)}
                        className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                          isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                        }`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold mb-1">অথরিটি / মন্তব্য (ঐচ্ছিক)</label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={assignAuthority}
                        onChange={(e) => setAssignAuthority(e.target.value)}
                        placeholder="অথরিটি..."
                        className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                          isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                        }`}
                      />
                      <input
                        type="text"
                        value={assignRemarks}
                        onChange={(e) => setAssignRemarks(e.target.value)}
                        placeholder="মন্তব্য..."
                        className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                          isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                        }`}
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="pt-2 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAssignStatusModalOpen(false);
                    setIsLocalAddOpen(true);
                  }}
                  className="text-rose-500 hover:underline font-semibold cursor-pointer"
                >
                  + সম্পূর্ণ নতুন সদস্য যোগ করুন
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAssignStatusModalOpen(false)}
                    className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                      isLight ? 'bg-slate-200 text-slate-700 hover:bg-slate-300' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white font-semibold cursor-pointer shadow-sm"
                  >
                    তালিকায় যোগ করুন
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

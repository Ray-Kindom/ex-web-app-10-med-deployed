import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../context/AppContext';
import {
  Battery,
  Personnel,
  normalizeBattery,
  matchesBatteryFilter,
  formatRankTradeName,
  isOfficerRank,
  isNCERank,
  isNCURank,
} from '../types';
import { sortBySeniority } from '../utils/seniorityUtils';
import { RankBadge } from '../components/common/RankBadge';
import { InlineRemarksCell } from '../components/common/InlineRemarksCell';
import {
  TrgModuleType,
  TrgModuleDef,
  TrgBiannualType,
  IpftResultType,
  TrgRecord,
  IpftBoardDef,
  TRG_MODULE_CONFIGS,
  DEFAULT_TRG_MODULES,
  SPD_MARCH_DEFAULT_MODULE,
  isSpdMarchModule,
  isGrenFiringModule,
  isYearlyDateGroupModule,
  inferIpftBiannual,
  inferIpftBoardName,
  getIpftResultCategory,
} from '../data/trgStateData';
import {
  fetchTrgStateFromSupabase,
  upsertTrgStateToSupabase,
  deleteTrgStateFromSupabase,
  upsertIpftBoardToSupabase,
  upsertTrgModuleToSupabase,
  renameTrgModuleRecordsInSupabase,
  deleteTrgModuleFromSupabase,
  fetchRetStateFromSupabase,
  saveRetStateToSupabase,
  fetchIpftStateFromSupabase,
  saveIpftStateToSupabase,
  fetchSpdMarchStateFromSupabase,
  saveSpdMarchStateToSupabase,
} from '../lib/supabase';
import {
  RET_BATTERY_ORDER,
  RET_MATRIX_COLUMN_META,
  RetBatteryKey,
  RetBatteryRow,
  RetMatrixColumnKey,
  RetNonAttendedEntry,
  RetYearStateSnapshot,
  INITIAL_RET_STATE_2026,
  buildRetBanglaRankTrade,
  buildRetRowsFromLiveDatabase,
  computeRetRow,
  computeRetTotalRow,
  createEmptyRetYearState,
  formatRetDateDDMMYYYY,
  getRetBanglaBattery,
  inferRetBanglaLocation,
  isExplicitOver45Personnel,
  padRetTwoDigits,
} from '../data/retStateSeedData';
import {
  IPFT_BATTERY_ORDER,
  IPFT_MATRIX_COLUMN_META,
  IpftBatteryKey,
  IpftBatteryRow,
  IpftBiannualStateSnapshot,
  IpftFailedEntry,
  IpftMatrixColumnKey,
  IpftNonAttendedEntry,
  INITIAL_IPFT_STATE_2026_2ND,
  buildIpftBanglaSectionTitles,
  buildIpftRowsFromLiveDatabase,
  computeIpftRow,
  computeIpftTotalRow,
  createEmptyIpftBiannualState,
  formatIpftDateDDMMYYYY,
  getIpftBanglaBattery,
  isExplicitCatCPersonnel,
  padIpftTwoDigits,
} from '../data/ipftStateSeedData';
import {
  SPD_MARCH_BATTERY_ORDER,
  SPD_MARCH_MATRIX_COLUMN_META,
  SpdMarchBatteryKey,
  SpdMarchBatteryRow,
  SpdMarchMatrixColumnKey,
  SpdMarchNonAttendedEntry,
  SpdMarchYearStateSnapshot,
  INITIAL_SPD_MARCH_STATE_2026,
  buildSpdMarchRowsFromLiveDatabase,
  computeSpdMarchRow,
  computeSpdMarchTotalRow,
  createEmptySpdMarchYearState,
  formatSpdStateDateDDMMYYYY,
  getSpdBanglaBattery,
  isExplicitExemptedPersonnel,
  padSpdTwoDigits,
} from '../data/spdMarchStateSeedData';
import { toBanglaDigits } from '../data/familyManSeedData';
import { RetStatePrintSheet } from '../components/trg/RetStatePrintSheet';
import { IpftStatePrintSheet } from '../components/trg/IpftStatePrintSheet';
import { SpdMarchStatePrintSheet } from '../components/trg/SpdMarchStatePrintSheet';
import {
  downloadRetStatePdf,
  downloadRetStateExcel,
  downloadRetCategoryNominalPdf,
  downloadRetCategoryNominalExcel,
} from '../utils/retStateExport';
import {
  downloadIpftStatePdf,
  downloadIpftStateExcel,
  downloadIpftCategoryNominalPdf,
  downloadIpftCategoryNominalExcel,
} from '../utils/ipftStateExport';
import {
  downloadSpdMarchStatePdf,
  downloadSpdMarchStateExcel,
  downloadSpdMarchCategoryNominalPdf,
  downloadSpdMarchCategoryNominalExcel,
} from '../utils/spdMarchStateExport';
import {
  Target,
  Search,
  Plus,
  X,
  Printer,
  Download,
  FileSpreadsheet,
  Trash2,
  Edit3,
  Calendar,
  MapPin,
  CheckCircle2,
  XCircle,
  Award,
  RefreshCw,
  Layers,
  Users,
  RotateCcw,
  ChevronRight,
  ChevronDown,
  ClipboardList,
  Check,
  ArrowLeft,
} from 'lucide-react';

interface TrgStatePageProps {
  onViewDossier: (person: Personnel) => void;
  onOpenPrintModal?: () => void;
}

type IpftResultFilter = 'All' | 'Appeared' | IpftResultType;
type RetResultFilter = 'All' | 'Appeared' | IpftResultType | 'Not Appeared';
type IpftAppearanceFilter = 'All' | '0' | '1' | '2' | '3+';
type SpdMarchCountFilter = 'All' | '0' | '1' | '2' | '3' | '4';

interface BoardSummary {
  key: string;
  boardDefId?: string;
  boardName: string;
  year: string;
  biannual: TrgBiannualType;
  boardDate: string;
  minDate: string;
  maxDate: string;
  appeared: number;
  passed: number;
  failed: number;
  total: number;
}

const SPD_CUSTOM_DATES_STORAGE_KEY = 'spd_march_custom_dates_v1';
const YEARLY_CUSTOM_DATES_STORAGE_KEY = 'yearly_trg_custom_dates_v2';

const inferIpftYear = (rec: { date?: string }): string => {
  if (rec.date) {
    const match = rec.date.trim().match(/^(\d{4})/);
    if (match) return match[1];
  }
  return String(new Date().getFullYear());
};

const getDefaultDateForSpdMarchYear = (year?: string | null): string => {
  const today = new Date().toISOString().slice(0, 10);
  const currentYear = String(new Date().getFullYear());
  const targetYear = year || currentYear;
  if (targetYear === currentYear) return today;
  return `${targetYear}-06-15`;
};

const formatSpdDateLabel = (dateStr: string): string => {
  if (!dateStr) return 'তারিখ নির্ধারিত নয়';
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  const d = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
};

export const TrgStatePage: React.FC<TrgStatePageProps> = ({
  onViewDossier,
}) => {
  const { personnelList, updatePersonnel, showNotification, isGuest, theme } = useApp();
  const isLight = theme === 'light';

  // Training state records, IPFT boards, & custom training modules strictly from Supabase `trg_state`
  const [records, setRecords] = useState<TrgRecord[]>([]);
  const [boardDefs, setBoardDefs] = useState<IpftBoardDef[]>([]);
  const [customModuleDefs, setCustomModuleDefs] = useState<TrgModuleDef[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);

  const [retStateByYear, setRetStateByYear] = useState<Record<string, RetYearStateSnapshot>>({
    '2026': INITIAL_RET_STATE_2026,
  });

  const [ipftStateByKey, setIpftStateByKey] = useState<Record<string, IpftBiannualStateSnapshot>>({
    '2026::2nd Biannual': INITIAL_IPFT_STATE_2026_2ND,
  });

  const [spdMarchStateByYear, setSpdMarchStateByYear] = useState<
    Record<string, SpdMarchYearStateSnapshot>
  >({
    '2026': INITIAL_SPD_MARCH_STATE_2026,
  });

  const loadFromSupabase = useCallback(async () => {
    const [res, retRes, ipftRes, spdRes] = await Promise.all([
      fetchTrgStateFromSupabase(),
      fetchRetStateFromSupabase(),
      fetchIpftStateFromSupabase(),
      fetchSpdMarchStateFromSupabase(),
    ]);
    if (res.success) {
      setRecords(res.records);
      setBoardDefs(res.boardDefs || []);
      setCustomModuleDefs(res.moduleDefs || []);
      setTableMissing(false);
    } else if (res.tableMissing) {
      setRecords([]);
      setBoardDefs([]);
      setCustomModuleDefs([]);
      setTableMissing(true);
    }
    if (retRes.success) {
      if (retRes.statesByYear && Object.keys(retRes.statesByYear).length > 0) {
        setRetStateByYear({
          '2026': INITIAL_RET_STATE_2026,
          ...retRes.statesByYear,
        });
      } else {
        const seeded = { '2026': INITIAL_RET_STATE_2026 };
        setRetStateByYear(seeded);
        saveRetStateToSupabase(seeded).catch(() => {});
      }
    }
    if (ipftRes.success) {
      if (ipftRes.statesByKey && Object.keys(ipftRes.statesByKey).length > 0) {
        setIpftStateByKey({
          '2026::2nd Biannual': INITIAL_IPFT_STATE_2026_2ND,
          ...ipftRes.statesByKey,
        });
      } else {
        const seededIpft = { '2026::2nd Biannual': INITIAL_IPFT_STATE_2026_2ND };
        setIpftStateByKey(seededIpft);
        saveIpftStateToSupabase(seededIpft).catch(() => {});
      }
    }
    if (spdRes.success) {
      if (spdRes.statesByYear && Object.keys(spdRes.statesByYear).length > 0) {
        setSpdMarchStateByYear({
          '2026': INITIAL_SPD_MARCH_STATE_2026,
          ...spdRes.statesByYear,
        });
      } else {
        const seededSpd = { '2026': INITIAL_SPD_MARCH_STATE_2026 };
        setSpdMarchStateByYear(seededSpd);
        saveSpdMarchStateToSupabase(seededSpd).catch(() => {});
      }
    }
    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadFromSupabase();
    const interval = setInterval(loadFromSupabase, 15000);
    const onFocus = () => loadFromSupabase();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
    };
  }, [loadFromSupabase]);

  // Selection state: nothing selected initially so state is hidden until user clicks
  const [selectedModule, setSelectedModule] = useState<TrgModuleType | null>(null);
  const [selectedIpftYear, setSelectedIpftYear] = useState<string | null>(null);
  const [selectedIpftBiannual, setSelectedIpftBiannual] = useState<TrgBiannualType | null>(null);

  // Yearly Date-Group modules (Spd March & Gren Firing) year-wise selection, date-wise groups & frequency filter
  const [selectedSpdMarchYear, setSelectedSpdMarchYear] = useState<string | null>(null);
  const [spdMarchCountFilter, setSpdMarchCountFilter] = useState<SpdMarchCountFilter>('All');
  const [customDatesByModAndYear, setCustomDatesByModAndYear] = useState<Record<string, Record<string, string[]>>>(() => {
    const initial: Record<string, Record<string, string[]>> = {};
    try {
      const rawV2 = localStorage.getItem(YEARLY_CUSTOM_DATES_STORAGE_KEY);
      if (rawV2) {
        const parsedV2 = JSON.parse(rawV2);
        if (parsedV2 && typeof parsedV2 === 'object') {
          Object.assign(initial, parsedV2);
        }
      }
      if (!initial.spd_march) {
        const rawV1 = localStorage.getItem(SPD_CUSTOM_DATES_STORAGE_KEY);
        if (rawV1) {
          const parsedV1 = JSON.parse(rawV1);
          if (parsedV1 && typeof parsedV1 === 'object') {
            initial.spd_march = parsedV1;
          }
        }
      }
    } catch {
      // ignore storage read errors
    }
    return initial;
  });
  const [newSpdDateInput, setNewSpdDateInput] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [isSpdGroupModalOpen, setIsSpdGroupModalOpen] = useState(false);
  const [zeroViewTargetDate, setZeroViewTargetDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [activeQuickAddDate, setActiveQuickAddDate] = useState<string | null>(null);
  const [quickAddSearch, setQuickAddSearch] = useState<string>('');
  const [collapsedSpdDates, setCollapsedSpdDates] = useState<Record<string, boolean>>({});
  const [isQuickSavingKey, setIsQuickSavingKey] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(YEARLY_CUSTOM_DATES_STORAGE_KEY, JSON.stringify(customDatesByModAndYear));
      if (customDatesByModAndYear.spd_march) {
        localStorage.setItem(SPD_CUSTOM_DATES_STORAGE_KEY, JSON.stringify(customDatesByModAndYear.spd_march));
      }
    } catch {
      // ignore storage quota errors
    }
  }, [customDatesByModAndYear]);

  const [btyFilter, setBtyFilter] = useState<Battery | 'All'>('All');
  const [gradeFilter, setGradeFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState('');

  // IPFT-specific right-panel filters & Official IPFT Biannual State Sheet
  const [ipftBoardFilter, setIpftBoardFilter] = useState<string>('');
  const [ipftResultFilter, setIpftResultFilter] = useState<IpftResultFilter>('All');
  const [ipftAppearanceFilter, setIpftAppearanceFilter] = useState<IpftAppearanceFilter>('All');
  const [ipftViewMode, setIpftViewMode] = useState<'state' | 'boards'>('state');
  const [isIpftPrintOpen, setIsIpftPrintOpen] = useState(false);
  const [isDownloadingIpftPdf, setIsDownloadingIpftPdf] = useState(false);
  const [isEditingIpftMatrix, setIsEditingIpftMatrix] = useState(false);
  const [draftIpftRows, setDraftIpftRows] = useState<IpftBatteryRow[]>([]);
  const [draftIpftDate, setDraftIpftDate] = useState('2026-12-07');
  const [selectedIpftMatrixCell, setSelectedIpftMatrixCell] = useState<{
    battery: IpftBatteryKey | 'All';
    column: IpftMatrixColumnKey;
  } | null>(null);
  const [ipftCatSearch, setIpftCatSearch] = useState('');
  const [isIpftQuickTagOpen, setIsIpftQuickTagOpen] = useState(false);
  const [ipftQuickTagSearch, setIpftQuickTagSearch] = useState('');
  const [ipftFailedBtyFilter, setIpftFailedBtyFilter] = useState<IpftBatteryKey | 'All'>('All');
  const [ipftFailedSearch, setIpftFailedSearch] = useState('');
  const [ipftNaBtyFilter, setIpftNaBtyFilter] = useState<IpftBatteryKey | 'All'>('All');
  const [ipftNaSearch, setIpftNaSearch] = useState('');
  const ipftNominalSectionRef = useRef<HTMLDivElement | null>(null);

  // Inline Edit & Modal states for IPFT Failed List
  const [editingIpftFailedId, setEditingIpftFailedId] = useState<string | null>(null);
  const [inlineIpftFailRankTrade, setInlineIpftFailRankTrade] = useState('');
  const [inlineIpftFailName, setInlineIpftFailName] = useState('');
  const [inlineIpftFailBattery, setInlineIpftFailBattery] = useState<IpftBatteryKey>('P Bty');
  const [inlineIpftFailAttempts, setInlineIpftFailAttempts] = useState('৩ বার');
  const [inlineIpftFailSubjects, setInlineIpftFailSubjects] = useState('');
  const [inlineIpftFailMedical, setInlineIpftFailMedical] = useState('');
  const [inlineIpftFailRemarks, setInlineIpftFailRemarks] = useState('');
  const [isIpftFailedModalOpen, setIsIpftFailedModalOpen] = useState(false);
  const [ipftFailSearch, setIpftFailSearch] = useState('');
  const [ipftFailFormSnkNo, setIpftFailFormSnkNo] = useState('');
  const [ipftFailFormPersonnelId, setIpftFailFormPersonnelId] = useState('');
  const [ipftFailFormRankTradeBn, setIpftFailFormRankTradeBn] = useState('');
  const [ipftFailFormNameBn, setIpftFailFormNameBn] = useState('');
  const [ipftFailFormBattery, setIpftFailFormBattery] = useState<IpftBatteryKey>('P Bty');
  const [ipftFailFormAttemptsBn, setIpftFailFormAttemptsBn] = useState('৩ বার');
  const [ipftFailFormSubjectsBn, setIpftFailFormSubjectsBn] = useState('');
  const [ipftFailFormMedicalBn, setIpftFailFormMedicalBn] = useState('');
  const [ipftFailFormRemarksBn, setIpftFailFormRemarksBn] = useState('');

  // Inline Edit & Modal states for IPFT Not Attended List
  const [editingIpftNaId, setEditingIpftNaId] = useState<string | null>(null);
  const [inlineIpftNaRankTrade, setInlineIpftNaRankTrade] = useState('');
  const [inlineIpftNaName, setInlineIpftNaName] = useState('');
  const [inlineIpftNaBattery, setInlineIpftNaBattery] = useState<IpftBatteryKey>('P Bty');
  const [inlineIpftNaRemarks, setInlineIpftNaRemarks] = useState('');
  const [isIpftNaModalOpen, setIsIpftNaModalOpen] = useState(false);
  const [ipftNaSoldierSearch, setIpftNaSoldierSearch] = useState('');
  const [ipftNaFormSnkNo, setIpftNaFormSnkNo] = useState('');
  const [ipftNaFormPersonnelId, setIpftNaFormPersonnelId] = useState('');
  const [ipftNaFormRankTradeBn, setIpftNaFormRankTradeBn] = useState('');
  const [ipftNaFormNameBn, setIpftNaFormNameBn] = useState('');
  const [ipftNaFormBattery, setIpftNaFormBattery] = useState<IpftBatteryKey>('P Bty');
  const [ipftNaFormRemarksBn, setIpftNaFormRemarksBn] = useState('হাজির');

  // RET-specific year, board, official state & Pass/Fail/Not-Appeared state
  const [selectedRetYear, setSelectedRetYear] = useState<string | null>(null);
  const [retViewMode, setRetViewMode] = useState<'state' | 'boards'>('state');
  const [retResultFilter, setRetResultFilter] = useState<RetResultFilter>('All');
  const [activeRetQuickAddBoardKey, setActiveRetQuickAddBoardKey] = useState<string | null>(null);
  const [retQuickAddSearch, setRetQuickAddSearch] = useState<string>('');
  const [retQuickAddResult, setRetQuickAddResult] = useState<IpftResultType>('Passed');
  const [collapsedRetBoards, setCollapsedRetBoards] = useState<Record<string, boolean>>({});
  const [retNotAppearedTargetBoardKey, setRetNotAppearedTargetBoardKey] = useState<string>('');

  // Official RET State Sheet editing, non-attended list & print modal state
  const [isRetPrintOpen, setIsRetPrintOpen] = useState(false);
  const [isEditingRetMatrix, setIsEditingRetMatrix] = useState(false);
  const [draftRetRows, setDraftRetRows] = useState<RetBatteryRow[]>([]);
  const [draftRetDate, setDraftRetDate] = useState('2026-12-07');
  const [retNaBtyFilter, setRetNaBtyFilter] = useState<RetBatteryKey | 'All'>('All');
  const [retNaSearch, setRetNaSearch] = useState('');
  const [isRetNaModalOpen, setIsRetNaModalOpen] = useState(false);
  const [retNaSoldierSearch, setRetNaSoldierSearch] = useState('');
  const [retNaFormSnkNo, setRetNaFormSnkNo] = useState('');
  const [retNaFormPersonnelId, setRetNaFormPersonnelId] = useState('');
  const [retNaFormRankTradeBn, setRetNaFormRankTradeBn] = useState('');
  const [retNaFormNameBn, setRetNaFormNameBn] = useState('');
  const [retNaFormBattery, setRetNaFormBattery] = useState<RetBatteryKey>('P Bty');
  const [retNaFormLocationBn, setRetNaFormLocationBn] = useState('হাজির');
  const [retNaFormRemarksBn, setRetNaFormRemarksBn] = useState('');
  const [retNaFormIsBold, setRetNaFormIsBold] = useState(false);
  const [editingRetNaId, setEditingRetNaId] = useState<string | null>(null);
  const [inlineRetNaRankTrade, setInlineRetNaRankTrade] = useState('');
  const [inlineRetNaName, setInlineRetNaName] = useState('');
  const [inlineRetNaBattery, setInlineRetNaBattery] = useState<RetBatteryKey>('P Bty');
  const [inlineRetNaLocation, setInlineRetNaLocation] = useState('');
  const [inlineRetNaRemarks, setInlineRetNaRemarks] = useState('');
  const [inlineRetNaBold, setInlineRetNaBold] = useState(false);

  // Interactive RET Matrix Box -> Nominal Roll Drill-Down State
  const [selectedRetMatrixCell, setSelectedRetMatrixCell] = useState<{
    battery: RetBatteryKey | 'All';
    column: RetMatrixColumnKey;
  }>({ battery: 'All', column: 'notAtnd' });
  const [retCatSearch, setRetCatSearch] = useState('');
  const [isRetQuickTagOpen, setIsRetQuickTagOpen] = useState(false);
  const [retQuickTagSearch, setRetQuickTagSearch] = useState('');
  const [isDownloadingRetPdf, setIsDownloadingRetPdf] = useState(false);
  const retNominalSectionRef = useRef<HTMLDivElement | null>(null);

  // Official Speed March State Sheet editing, drilldown, non-attended list & print modal state
  const [spdMarchViewMode, setSpdMarchViewMode] = useState<'state' | 'groups'>('state');
  const [isSpdMarchPrintOpen, setIsSpdMarchPrintOpen] = useState(false);
  const [isDownloadingSpdMarchPdf, setIsDownloadingSpdMarchPdf] = useState(false);
  const [isEditingSpdMarchMatrix, setIsEditingSpdMarchMatrix] = useState(false);
  const [draftSpdMarchRows, setDraftSpdMarchRows] = useState<SpdMarchBatteryRow[]>([]);
  const [draftSpdMarchDate, setDraftSpdMarchDate] = useState('2026-09-14');
  const [selectedSpdMarchMatrixCell, setSelectedSpdMarchMatrixCell] = useState<{
    battery: SpdMarchBatteryKey | 'All';
    column: SpdMarchMatrixColumnKey;
  } | null>(null);
  const [spdMarchCatSearch, setSpdMarchCatSearch] = useState('');
  const [isSpdMarchQuickTagOpen, setIsSpdMarchQuickTagOpen] = useState(false);
  const [spdMarchQuickTagSearch, setSpdMarchQuickTagSearch] = useState('');
  const [spdMarchNaBtyFilter, setSpdMarchNaBtyFilter] = useState<SpdMarchBatteryKey | 'All'>('All');
  const [spdMarchNaSearch, setSpdMarchNaSearch] = useState('');
  const spdMarchNominalSectionRef = useRef<HTMLDivElement | null>(null);

  // Inline Edit & Modal states for Speed March Non-Attended List
  const [editingSpdMarchNaId, setEditingSpdMarchNaId] = useState<string | null>(null);
  const [inlineSpdMarchNaRankTrade, setInlineSpdMarchNaRankTrade] = useState('');
  const [inlineSpdMarchNaName, setInlineSpdMarchNaName] = useState('');
  const [inlineSpdMarchNaBattery, setInlineSpdMarchNaBattery] =
    useState<SpdMarchBatteryKey>('P Bty');
  const [inlineSpdMarchNaReason, setInlineSpdMarchNaReason] = useState('');
  const [inlineSpdMarchNaLocation, setInlineSpdMarchNaLocation] = useState('');
  const [inlineSpdMarchNaRemarks, setInlineSpdMarchNaRemarks] = useState('');
  const [isSpdMarchNaModalOpen, setIsSpdMarchNaModalOpen] = useState(false);
  const [spdMarchNaSoldierSearch, setSpdMarchNaSoldierSearch] = useState('');
  const [spdMarchNaFormSnkNo, setSpdMarchNaFormSnkNo] = useState('');
  const [spdMarchNaFormPersonnelId, setSpdMarchNaFormPersonnelId] = useState('');
  const [spdMarchNaFormRankTradeBn, setSpdMarchNaFormRankTradeBn] = useState('');
  const [spdMarchNaFormNameBn, setSpdMarchNaFormNameBn] = useState('');
  const [spdMarchNaFormBattery, setSpdMarchNaFormBattery] =
    useState<SpdMarchBatteryKey>('P Bty');
  const [spdMarchNaFormReasonBn, setSpdMarchNaFormReasonBn] = useState('');
  const [spdMarchNaFormLocationBn, setSpdMarchNaFormLocationBn] = useState('হাজির');
  const [spdMarchNaFormRemarksBn, setSpdMarchNaFormRemarksBn] = useState('');

  // New / Edit Custom Training Module Modal
  const [isModuleModalOpen, setIsModuleModalOpen] = useState(false);
  const [editingModuleDef, setEditingModuleDef] = useState<TrgModuleDef | null>(null);
  const [confirmDeleteModule, setConfirmDeleteModule] = useState(false);
  const [moduleModalName, setModuleModalName] = useState('');
  const [moduleModalFull, setModuleModalFull] = useState('');
  const [moduleModalDesc, setModuleModalDesc] = useState('');
  const [moduleModalLocation, setModuleModalLocation] = useState('10 Med Regimental Trg Ground');
  const [moduleModalSampleScore, setModuleModalSampleScore] = useState('');

  // New / Edit Board Modal (shared cleanly by IPFT and RET)
  const [isBoardModalOpen, setIsBoardModalOpen] = useState(false);
  const [boardModalModule, setBoardModalModule] = useState<'IPFT' | 'RET'>('IPFT');
  const [editingBoardDef, setEditingBoardDef] = useState<IpftBoardDef | null>(null);
  const [boardModalName, setBoardModalName] = useState('');
  const [boardModalDate, setBoardModalDate] = useState(new Date().toISOString().slice(0, 10));
  const [boardModalBiannual, setBoardModalBiannual] = useState<TrgBiannualType>(
    inferIpftBiannual({ date: new Date().toISOString().slice(0, 10) })
  );

  // Add Soldier Record Modal State (Create New)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [soldierModalSearch, setSoldierModalSearch] = useState('');
  const [selectedSoldierSnkNo, setSelectedSoldierSnkNo] = useState('');
  const [formModule, setFormModule] = useState<TrgModuleType>('RET');
  const [formBiannual, setFormBiannual] = useState<TrgBiannualType>('1st Biannual');
  const [formBoardName, setFormBoardName] = useState('');
  const [formIpftResult, setFormIpftResult] = useState<IpftResultType>('Passed');
  const [formGrade, setFormGrade] = useState('Qualified');
  const [formScore, setFormScore] = useState('');
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));
  const [formLocation, setFormLocation] = useState('');
  const [formRemarks, setFormRemarks] = useState('');

  // Inline Table Row Editing State (No separate popup window, matching Nominal Roll)
  const [inlineEditingRecordId, setInlineEditingRecordId] = useState<string | null>(null);
  const [inlineEditBoardName, setInlineEditBoardName] = useState('');
  const [inlineEditIpftResult, setInlineEditIpftResult] = useState<IpftResultType>('Passed');
  const [inlineEditGrade, setInlineEditGrade] = useState('');
  const [inlineEditScore, setInlineEditScore] = useState('');
  const [inlineEditDate, setInlineEditDate] = useState('');
  const [inlineEditLocation, setInlineEditLocation] = useState('');
  const [inlineEditRemarks, setInlineEditRemarks] = useState('');

  const isSpdMarchSelected = isYearlyDateGroupModule(selectedModule);
  const activeYearlyModKey = isGrenFiringModule(selectedModule) ? 'gren_firing' : 'spd_march';
  const customSpdDatesByYear = useMemo(
    () => customDatesByModAndYear[activeYearlyModKey] || {},
    [customDatesByModAndYear, activeYearlyModKey]
  );

  // State is shown ONLY after clicking a module (or Year under RET / Spd March / Gren Firing)
  const isStateVisible =
    (selectedModule !== null &&
      selectedModule !== 'RET' &&
      !isSpdMarchSelected) ||
    (selectedModule === 'RET' && selectedRetYear !== null) ||
    (isSpdMarchSelected && selectedSpdMarchYear !== null);

  // Live lookup map for main personnel database
  const personnelMap = useMemo(() => {
    const map = new Map<string, Personnel>();
    (personnelList || []).forEach((p) => {
      if (p.id) map.set(p.id, p);
      if (p.snkNo) map.set(p.snkNo.trim().toLowerCase(), p);
    });
    return map;
  }, [personnelList]);

  // Helper to find soldier by Army / Snk No or ID
  const findPerson = useCallback(
    (snkNo: string, personnelId?: string): Personnel | undefined => {
      if (personnelId && personnelMap.has(personnelId)) {
        return personnelMap.get(personnelId);
      }
      if (!snkNo) return undefined;
      return personnelMap.get(snkNo.trim().toLowerCase());
    },
    [personnelMap]
  );

  const getSoldierKey = useCallback(
    (rec: { snkNo?: string; personnelId?: string; id?: string }): string => {
      const live = findPerson(rec.snkNo || '', rec.personnelId);
      if (live?.id) return `id:${live.id}`;
      if (rec.snkNo) return `snk:${rec.snkNo.trim().toLowerCase()}`;
      return `rec:${rec.id || ''}`;
    },
    [findPerson]
  );

  // Enrich every training record dynamically with live rank, name, battery, snkNo & IPFT metadata
  const syncedRecords = useMemo(() => {
    return records.map((r) => {
      const live = findPerson(r.snkNo, r.personnelId);
      const rawBty = live?.battery || r.battery || 'HQ Bty';
      const normalizedBty = (normalizeBattery(rawBty) || rawBty) as Battery;
      const base = live
        ? {
            ...r,
            personnelId: live.id,
            snkNo: live.snkNo || r.snkNo,
            name: live.name || r.name,
            rk: live.rk || r.rk,
            battery: normalizedBty,
          }
        : {
            ...r,
            battery: normalizedBty,
          };

      if (base.module === 'IPFT') {
        return {
          ...base,
          biannual: inferIpftBiannual(base),
          boardName: inferIpftBoardName(base),
        };
      }
      if (base.module === 'RET') {
        return {
          ...base,
          boardName: inferIpftBoardName(base),
        };
      }
      return base;
    });
  }, [records, findPerson]);

  // Combined modules list: built-in defaults + Supabase custom modules + any module referenced in records + default Spd March if none exists
  const modules = useMemo<TrgModuleDef[]>(() => {
    const list: TrgModuleDef[] = [...DEFAULT_TRG_MODULES];
    const seen = new Set(list.map((m) => m.id.trim().toLowerCase()));

    customModuleDefs.forEach((cm) => {
      const key = cm.id.trim().toLowerCase();
      if (key && !seen.has(key)) {
        seen.add(key);
        if (isSpdMarchModule(cm.id)) {
          const spdCfg = TRG_MODULE_CONFIGS['Spd March'];
          list.push({
            ...cm,
            title: cm.title && cm.title !== cm.id ? cm.title : spdCfg.title,
            bengaliTitle:
              cm.bengaliTitle && cm.bengaliTitle !== cm.id ? cm.bengaliTitle : spdCfg.bengaliTitle,
            description:
              cm.description && cm.description !== 'কাস্টম প্রশিক্ষণ মডিউল'
                ? cm.description
                : spdCfg.description,
            defaultLocation: cm.defaultLocation || spdCfg.defaultLocation,
            sampleScores:
              cm.sampleScores && cm.sampleScores !== 'Score: Standard | Qualified'
                ? cm.sampleScores
                : spdCfg.sampleScores,
          });
        } else {
          list.push(cm);
        }
      }
    });

    syncedRecords.forEach((r) => {
      const modName = (r.module || '').trim();
      const key = modName.toLowerCase();
      if (modName && !seen.has(key)) {
        seen.add(key);
        if (isSpdMarchModule(modName)) {
          const spdCfg = TRG_MODULE_CONFIGS['Spd March'];
          list.push({
            id: modName,
            label: modName,
            full: 'Speed March (Yearly Tracker)',
            title: spdCfg.title,
            bengaliTitle: spdCfg.bengaliTitle,
            description: spdCfg.description,
            defaultLocation: r.location || spdCfg.defaultLocation,
            sampleScores: spdCfg.sampleScores,
            isDefault: false,
          });
        } else {
          list.push({
            id: modName,
            label: modName,
            full: modName,
            title: modName,
            bengaliTitle: modName,
            description: 'কাস্টম প্রশিক্ষণ মডিউল',
            defaultLocation: r.location || '10 Med Regimental Trg Ground',
            sampleScores: 'Score: Standard | Qualified',
            isDefault: false,
          });
        }
      }
    });

    if (!list.some((m) => isSpdMarchModule(m.id))) {
      list.push(SPD_MARCH_DEFAULT_MODULE);
    }

    return list;
  }, [customModuleDefs, syncedRecords]);

  const getModuleConfig = useCallback(
    (moduleId: string): TrgModuleDef => {
      const found = modules.find(
        (m) => m.id.trim().toLowerCase() === (moduleId || '').trim().toLowerCase()
      );
      if (found) return found;
      const fallback =
        TRG_MODULE_CONFIGS[moduleId] ||
        (isSpdMarchModule(moduleId) ? TRG_MODULE_CONFIGS['Spd March'] : undefined);
      if (fallback) {
        return {
          id: moduleId,
          label: moduleId,
          full: fallback.title,
          title: fallback.title,
          bengaliTitle: fallback.bengaliTitle,
          description: fallback.description,
          defaultLocation: fallback.defaultLocation,
          sampleScores: fallback.sampleScores,
          isDefault: true,
        };
      }
      return {
        id: moduleId,
        label: moduleId,
        full: moduleId,
        title: moduleId,
        bengaliTitle: moduleId,
        description: 'কাস্টম প্রশিক্ষণ মডিউল',
        defaultLocation: '10 Med Regimental Trg Ground',
        sampleScores: 'Score: Standard | Qualified',
        isDefault: false,
      };
    },
    [modules]
  );

  // Module counts (supports both built-in & custom modules, case-insensitive)
  const moduleCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    const lowerToId = new Map<string, string>();
    modules.forEach((m) => {
      counts[m.id] = 0;
      lowerToId.set(m.id.trim().toLowerCase(), m.id);
    });
    syncedRecords.forEach((r) => {
      const key = (r.module || '').trim().toLowerCase();
      const targetId = lowerToId.get(key) || r.module;
      counts[targetId] = (counts[targetId] || 0) + 1;
    });
    const ipftSnapTotal = (Object.values(ipftStateByKey) as IpftBiannualStateSnapshot[]).reduce(
      (sum, snap) => Math.max(sum, computeIpftTotalRow(snap.rows).atnd),
      0
    );
    if ((counts.IPFT || 0) < ipftSnapTotal) {
      counts.IPFT = ipftSnapTotal;
    }
    return counts;
  }, [modules, syncedRecords, ipftStateByKey]);

  // All IPFT records
  const ipftRecordsAll = useMemo(
    () => syncedRecords.filter((r) => r.module === 'IPFT'),
    [syncedRecords]
  );

  const ipftRecordsByBty = useMemo(
    () => (btyFilter === 'All' ? ipftRecordsAll : ipftRecordsAll.filter((r) => matchesBatteryFilter(r.battery, btyFilter))),
    [ipftRecordsAll, btyFilter]
  );

  // Build unified Boards catalog (year-aware: `${year}::${biannual}::${boardName}`)
  const allIpftBoards = useMemo<BoardSummary[]>(() => {
    const map = new Map<string, BoardSummary>();

    boardDefs.forEach((def) => {
      if (def.module && def.module !== 'IPFT') return;
      const year = inferIpftYear({ date: def.date });
      const biannual = def.biannual || inferIpftBiannual({ date: def.date });
      const boardName = def.boardName.trim();
      const key = `${year}::${biannual}::${boardName}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          boardDefId: def.id,
          boardName,
          year,
          biannual,
          boardDate: def.date || '',
          minDate: def.date || '',
          maxDate: def.date || '',
          appeared: 0,
          passed: 0,
          failed: 0,
          total: 0,
        });
      } else {
        const existing = map.get(key)!;
        if (!existing.boardDefId) existing.boardDefId = def.id;
        if (def.date && !existing.boardDate) existing.boardDate = def.date;
      }
    });

    ipftRecordsAll.forEach((rec) => {
      const year = inferIpftYear(rec);
      const biannual = inferIpftBiannual(rec);
      const boardName = inferIpftBoardName(rec);
      const key = `${year}::${biannual}::${boardName}`;
      const recDate = rec.date || '';

      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          boardName,
          year,
          biannual,
          boardDate: recDate,
          minDate: recDate,
          maxDate: recDate,
          appeared: 0,
          passed: 0,
          failed: 0,
          total: 0,
        };
        map.set(key, entry);
      }

      if (recDate) {
        if (!entry.boardDate) entry.boardDate = recDate;
        if (!entry.minDate || recDate < entry.minDate) entry.minDate = recDate;
        if (!entry.maxDate || recDate > entry.maxDate) entry.maxDate = recDate;
      }

      if (btyFilter !== 'All' && !matchesBatteryFilter(rec.battery, btyFilter)) return;

      const resCat = getIpftResultCategory(rec);
      entry.total++;
      entry.appeared++;
      if (resCat === 'Failed') {
        entry.failed++;
      } else {
        entry.passed++;
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const dA = a.boardDate || a.minDate || a.maxDate || '9999-12-31';
      const dB = b.boardDate || b.minDate || b.maxDate || '9999-12-31';
      const dateCmp = dA.localeCompare(dB);
      if (dateCmp !== 0) return dateCmp;
      return a.boardName.localeCompare(b.boardName);
    });
  }, [boardDefs, ipftRecordsAll, btyFilter]);

  // Available Years under IPFT (starts with 2027, then 2026, plus any years with records/boards/state snapshots)
  const ipftYears = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const set = new Set<string>([String(nowYear + 1), String(nowYear)]);
    allIpftBoards.forEach((b) => set.add(b.year));
    ipftRecordsAll.forEach((r) => set.add(inferIpftYear(r)));
    (Object.values(ipftStateByKey) as IpftBiannualStateSnapshot[]).forEach((s) => set.add(s.year));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [allIpftBoards, ipftRecordsAll, ipftStateByKey]);

  // Record counts per year and per (year, biannual) for the left tree
  const ipftTreeCounts = useMemo(() => {
    const byYear: Record<string, number> = {};
    const byYearBiannual: Record<string, Record<TrgBiannualType, number>> = {};

    ipftRecordsAll.forEach((r) => {
      const yr = inferIpftYear(r);
      const bi = inferIpftBiannual(r);
      byYear[yr] = (byYear[yr] || 0) + 1;
      if (!byYearBiannual[yr]) {
        byYearBiannual[yr] = { '1st Biannual': 0, '2nd Biannual': 0 };
      }
      byYearBiannual[yr][bi]++;
    });

    (Object.values(ipftStateByKey) as IpftBiannualStateSnapshot[]).forEach((snap) => {
      const atnd = computeIpftTotalRow(snap.rows).atnd;
      if (!byYearBiannual[snap.year]) {
        byYearBiannual[snap.year] = { '1st Biannual': 0, '2nd Biannual': 0 };
      }
      if ((byYearBiannual[snap.year][snap.biannual] || 0) < atnd) {
        byYearBiannual[snap.year][snap.biannual] = atnd;
      }
      byYear[snap.year] = Math.max(
        byYear[snap.year] || 0,
        (byYearBiannual[snap.year]['1st Biannual'] || 0) +
          (byYearBiannual[snap.year]['2nd Biannual'] || 0)
      );
    });

    return { byYear, byYearBiannual };
  }, [ipftRecordsAll, ipftStateByKey]);

  // Boards inside selected Year + Biannual
  const boardsInSelectedYearBiannual = useMemo(() => {
    if (!selectedIpftYear || !selectedIpftBiannual) return [];
    return allIpftBoards.filter(
      (b) => b.year === selectedIpftYear && b.biannual === selectedIpftBiannual
    );
  }, [allIpftBoards, selectedIpftYear, selectedIpftBiannual]);

  // Keep ipftBoardFilter valid if board was deleted/renamed, or empty ("All Boards")
  useEffect(() => {
    if (!ipftBoardFilter) return;
    const exists = boardsInSelectedYearBiannual.some((b) => b.key === ipftBoardFilter);
    if (!exists) {
      setIpftBoardFilter('');
    }
  }, [boardsInSelectedYearBiannual, ipftBoardFilter]);

  const activeBoardObj = useMemo(() => {
    if (!ipftBoardFilter) return null;
    return boardsInSelectedYearBiannual.find((b) => b.key === ipftBoardFilter) || null;
  }, [boardsInSelectedYearBiannual, ipftBoardFilter]);

  // Summary stats for the currently selected Year + Biannual (or specific Board if chosen)
  const activeIpftStats = useMemo(() => {
    if (activeBoardObj) {
      return {
        appeared: activeBoardObj.appeared,
        passed: activeBoardObj.passed,
        failed: activeBoardObj.failed,
        total: activeBoardObj.total,
      };
    }
    return boardsInSelectedYearBiannual.reduce(
      (acc, b) => ({
        appeared: acc.appeared + b.appeared,
        passed: acc.passed + b.passed,
        failed: acc.failed + b.failed,
        total: acc.total + b.total,
      }),
      { appeared: 0, passed: 0, failed: 0, total: 0 }
    );
  }, [activeBoardObj, boardsInSelectedYearBiannual]);

  // Appearance Count per soldier within selected Year + Biannual
  const ipftAppearanceCountMap = useMemo(() => {
    const map = new Map<string, number>();
    const scopeRecords = ipftRecordsAll.filter((r) => {
      if (selectedIpftYear && inferIpftYear(r) !== selectedIpftYear) return false;
      if (selectedIpftBiannual && inferIpftBiannual(r) !== selectedIpftBiannual) return false;
      return true;
    });

    scopeRecords.forEach((rec) => {
      const key = getSoldierKey(rec);
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [ipftRecordsAll, selectedIpftYear, selectedIpftBiannual, getSoldierKey]);

  // Personnel with 0 appearances in selected Year + Biannual
  const zeroAppearancePersonnel = useMemo(() => {
    const scopedPersonnel =
      btyFilter === 'All'
        ? personnelList
        : personnelList.filter((p) => matchesBatteryFilter(p.battery, btyFilter));

    const zeroList = scopedPersonnel.filter((p) => {
      const key = p.id ? `id:${p.id}` : `snk:${(p.snkNo || '').trim().toLowerCase()}`;
      return (ipftAppearanceCountMap.get(key) || 0) === 0;
    });

    if (!searchQuery.trim()) return zeroList;
    const q = searchQuery.toLowerCase().trim();
    return zeroList.filter(
      (p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.snkNo || '').toLowerCase().includes(q) ||
        (p.rk || '').toLowerCase().includes(q) ||
        (p.battery || '').toLowerCase().includes(q)
    );
  }, [personnelList, btyFilter, ipftAppearanceCountMap, searchQuery]);

  // Appearance distribution counts for IPFT filter pills
  const appearanceFilterCounts = useMemo(() => {
    const baseScoped = ipftRecordsByBty.filter((r) => {
      if (selectedIpftYear && inferIpftYear(r) !== selectedIpftYear) return false;
      if (selectedIpftBiannual && inferIpftBiannual(r) !== selectedIpftBiannual) return false;
      if (
        activeBoardObj &&
        `${inferIpftYear(r)}::${inferIpftBiannual(r)}::${inferIpftBoardName(r)}` !== activeBoardObj.key
      ) {
        return false;
      }
      return true;
    });

    let c1 = 0;
    let c2 = 0;
    let c3Plus = 0;
    baseScoped.forEach((r) => {
      const cnt = ipftAppearanceCountMap.get(getSoldierKey(r)) || 0;
      if (cnt === 1) c1++;
      else if (cnt === 2) c2++;
      else if (cnt >= 3) c3Plus++;
    });

    return {
      zero: zeroAppearancePersonnel.length,
      one: c1,
      two: c2,
      threePlus: c3Plus,
    };
  }, [
    ipftRecordsByBty,
    selectedIpftYear,
    selectedIpftBiannual,
    activeBoardObj,
    ipftAppearanceCountMap,
    getSoldierKey,
    zeroAppearancePersonnel.length,
  ]);

  // ==================== OFFICIAL IPFT BIANNUAL STATE COMPUTATIONS ====================
  const activeIpftState = useMemo<IpftBiannualStateSnapshot>(() => {
    const yr = selectedIpftYear || '2026';
    const bi = selectedIpftBiannual || '2nd Biannual';
    const key = `${yr}::${bi}`;
    if (ipftStateByKey[key]) return ipftStateByKey[key];
    if (key === '2026::2nd Biannual') return INITIAL_IPFT_STATE_2026_2ND;
    return createEmptyIpftBiannualState(yr, bi);
  }, [selectedIpftYear, selectedIpftBiannual, ipftStateByKey]);

  const activeIpftComputedRows = useMemo(
    () => (isEditingIpftMatrix ? draftIpftRows : activeIpftState.rows).map(computeIpftRow),
    [isEditingIpftMatrix, draftIpftRows, activeIpftState.rows]
  );

  const activeIpftTotalRow = useMemo(
    () => computeIpftTotalRow(isEditingIpftMatrix ? draftIpftRows : activeIpftState.rows),
    [isEditingIpftMatrix, draftIpftRows, activeIpftState.rows]
  );

  const ipftFailedCountsByBattery = useMemo(() => {
    const map: Record<IpftBatteryKey, number> = {
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      'HQ Bty': 0,
      EME: 0,
    };
    activeIpftState.failedList.forEach((item) => {
      if (map[item.battery] !== undefined) map[item.battery]++;
    });
    return map;
  }, [activeIpftState.failedList]);

  const ipftNaCountsByBattery = useMemo(() => {
    const map: Record<IpftBatteryKey, number> = {
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      'HQ Bty': 0,
      EME: 0,
    };
    activeIpftState.nonAttended.forEach((item) => {
      if (map[item.battery] !== undefined) map[item.battery]++;
    });
    return map;
  }, [activeIpftState.nonAttended]);

  const filteredIpftFailedList = useMemo(() => {
    const sorted = [...activeIpftState.failedList].sort(
      (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
    );
    return sorted.filter((entry) => {
      if (ipftFailedBtyFilter !== 'All' && entry.battery !== ipftFailedBtyFilter) return false;
      if (ipftFailedSearch.trim()) {
        const q = ipftFailedSearch.toLowerCase().trim();
        const hay = `${entry.rankTradeBn} ${entry.nameBn} ${getIpftBanglaBattery(entry.battery)} ${entry.battery} ${entry.attemptsBn} ${entry.failedSubjectsBn} ${entry.medicalReasonBn} ${entry.remarksBn} ${entry.snkNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeIpftState.failedList, ipftFailedBtyFilter, ipftFailedSearch]);

  const filteredIpftNonAttended = useMemo(() => {
    const sorted = [...activeIpftState.nonAttended].sort(
      (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
    );
    return sorted.filter((entry) => {
      if (ipftNaBtyFilter !== 'All' && entry.battery !== ipftNaBtyFilter) return false;
      if (ipftNaSearch.trim()) {
        const q = ipftNaSearch.toLowerCase().trim();
        const hay = `${entry.rankTradeBn} ${entry.nameBn} ${getIpftBanglaBattery(entry.battery)} ${entry.battery} ${entry.remarksBn} ${entry.snkNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeIpftState.nonAttended, ipftNaBtyFilter, ipftNaSearch]);

  const ipftRecordsInBiannual = useMemo(() => {
    if (!selectedIpftYear || !selectedIpftBiannual) return [];
    return ipftRecordsAll.filter(
      (r) =>
        inferIpftYear(r) === selectedIpftYear &&
        inferIpftBiannual(r) === selectedIpftBiannual
    );
  }, [ipftRecordsAll, selectedIpftYear, selectedIpftBiannual]);

  const ipftCategoryNominalData = useMemo(() => {
    if (!selectedIpftMatrixCell) return null;
    const col = selectedIpftMatrixCell.column;
    const bty = selectedIpftMatrixCell.battery;

    const targetCountRow =
      bty === 'All'
        ? activeIpftTotalRow
        : activeIpftComputedRows.find((r) => r.battery === bty) || activeIpftTotalRow;
    const matrixCount = Number((targetCountRow as any)[col]) || 0;

    if (col === 'failed' || col === 'notAtnd') {
      return {
        column: col,
        battery: bty,
        matrixCount,
        totalMatches:
          col === 'failed'
            ? activeIpftState.failedList.filter((e) => bty === 'All' || e.battery === bty).length
            : activeIpftState.nonAttended.filter((e) => bty === 'All' || e.battery === bty).length,
        countsByBattery: col === 'failed' ? ipftFailedCountsByBattery : ipftNaCountsByBattery,
        items: [] as Array<{
          key: string;
          person?: Personnel;
          snkNo: string;
          rk: string;
          trade: string;
          name: string;
          battery: IpftBatteryKey;
          categoryLabel: string;
          locationOrDetail: string;
          remarks?: string;
          canUntagField?: 'catCSnkNos' | 'over45SnkNos';
        }>,
      };
    }

    const catCTagList = activeIpftState.catCSnkNos || [];
    const over45TagList = activeIpftState.over45SnkNos || [];
    const nonAtndIdSet = new Set<string>();
    const nonAtndSnkSet = new Set<string>();
    activeIpftState.nonAttended.forEach((na) => {
      if (na.personnelId) nonAtndIdSet.add(na.personnelId.trim());
      if (na.snkNo) nonAtndSnkSet.add(na.snkNo.trim().toLowerCase());
    });
    const failedListIdSet = new Set<string>();
    const failedListSnkSet = new Set<string>();
    activeIpftState.failedList.forEach((f) => {
      if (f.personnelId) failedListIdSet.add(f.personnelId.trim());
      if (f.snkNo) failedListSnkSet.add(f.snkNo.trim().toLowerCase());
    });

    const boardFailedMap = new Map<string, TrgRecord>();
    const boardPassedMap = new Map<string, TrgRecord>();
    ipftRecordsInBiannual.forEach((rec) => {
      const k = getSoldierKey(rec);
      const res = getIpftResultCategory(rec);
      if (res === 'Failed') {
        boardFailedMap.set(k, rec);
      } else {
        boardPassedMap.set(k, rec);
      }
    });

    const uniformedPers = sortBySeniority(
      (personnelList || []).filter((p) => {
        const norm = normalizeBattery(p.battery || '');
        if (!IPFT_BATTERY_ORDER.includes(norm as IpftBatteryKey)) return false;
        const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
        const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
        return !isCiv && !isEre;
      })
    );

    const countsByBattery: Record<IpftBatteryKey, number> = {
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      'HQ Bty': 0,
      EME: 0,
    };

    const allMatched: Array<{
      key: string;
      person?: Personnel;
      snkNo: string;
      rk: string;
      trade: string;
      name: string;
      battery: IpftBatteryKey;
      categoryLabel: string;
      locationOrDetail: string;
      remarks?: string;
      canUntagField?: 'catCSnkNos' | 'over45SnkNos';
    }> = [];

    const seenKeys = new Set<string>();

    uniformedPers.forEach((p) => {
      const normBty = normalizeBattery(p.battery || 'HQ Bty') as IpftBatteryKey;
      const snk = (p.snkNo || p.id || '').trim();
      const snkLower = snk.toLowerCase();
      const pKey = p.id ? `id:${p.id}` : `snk:${snkLower}`;
      seenKeys.add(pKey);

      const isOffr = isOfficerRank(p.rk);
      const isNceU = !isOffr && (isNCERank(p.rk, p.trade) || isNCURank(p.rk, p.trade));
      const isOver45 = !isOffr && !isNceU && isExplicitOver45Personnel(p, over45TagList);
      const isCatC = !isOffr && !isNceU && !isOver45 && isExplicitCatCPersonnel(p, catCTagList);
      const isMsn = !isOffr && !isNceU && (p.status === 'Msn' || p.outOfUnitCategory === 'Msn');
      const isAtts =
        !isOffr &&
        !isNceU &&
        !isMsn &&
        (p.status === 'Att' || p.outOfUnitCategory === 'Att' || p.status === 'Attached Out');
      const isOut = isOffr || isNceU || isOver45 || isCatC || isMsn || isAtts;
      const isPresent = !isOut;
      const isNotAtnd =
        (p.id ? nonAtndIdSet.has(p.id.trim()) : false) ||
        (snkLower ? nonAtndSnkSet.has(snkLower) : false);

      const recFailed = boardFailedMap.get(pKey);
      const recPassed = boardPassedMap.get(pKey);
      const isInFailedList =
        (p.id ? failedListIdSet.has(p.id.trim()) : false) ||
        (snkLower ? failedListSnkSet.has(snkLower) : false);
      const isFailed = Boolean(recFailed) || isInFailedList;
      const isPassed = (isPresent && !isNotAtnd && !isFailed) || (Boolean(recPassed) && !isFailed && !isNotAtnd);

      let matchesCol = false;
      let categoryLabel = '';
      let canUntagField: 'catCSnkNos' | 'over45SnkNos' | undefined = undefined;

      if (col === 'posted') {
        matchesCol = true;
        categoryLabel = isOffr
          ? 'OFFR'
          : isNceU
          ? 'NCE/U'
          : isOver45
          ? '45-OVER'
          : isCatC
          ? 'CAT-C'
          : isMsn
          ? 'MSN'
          : isAtts
          ? 'ATTS'
          : isNotAtnd
          ? 'NOT ATND'
          : isFailed
          ? 'FAILED'
          : 'PRESENT';
      } else if (col === 'atts') {
        matchesCol = isAtts;
        categoryLabel = 'ATTS';
      } else if (col === 'msn') {
        matchesCol = isMsn;
        categoryLabel = 'MSN';
      } else if (col === 'catC') {
        matchesCol = isCatC;
        categoryLabel = 'CAT-C';
        if (catCTagList.some((s) => s.trim().toLowerCase() === snkLower)) {
          canUntagField = 'catCSnkNos';
        }
      } else if (col === 'nceU') {
        matchesCol = isNceU;
        categoryLabel = isNCURank(p.rk, p.trade) ? 'NC(U)' : 'NC(E)';
      } else if (col === 'over45') {
        matchesCol = isOver45;
        categoryLabel = '45-OVER';
        if (over45TagList.some((s) => s.trim().toLowerCase() === snkLower)) {
          canUntagField = 'over45SnkNos';
        }
      } else if (col === 'offr') {
        matchesCol = isOffr;
        categoryLabel = 'OFFR';
      } else if (col === 'totalOut') {
        matchesCol = isOut;
        categoryLabel = isOffr
          ? 'OFFR'
          : isNceU
          ? 'NCE/U'
          : isOver45
          ? '45-OVER'
          : isCatC
          ? 'CAT-C'
          : isMsn
          ? 'MSN'
          : 'ATTS';
      } else if (col === 'present') {
        matchesCol = isPresent;
        categoryLabel = isNotAtnd ? 'NOT ATND' : isFailed ? 'FAILED' : 'PRESENT';
      } else if (col === 'passed') {
        matchesCol = isPassed;
        categoryLabel = recPassed ? `PASSED (${recPassed.boardName || 'বোর্ড'})` : 'PASSED';
      } else if (col === 'atnd') {
        matchesCol = isPassed || isFailed;
        categoryLabel = isFailed ? 'FAILED' : recPassed ? `PASSED (${recPassed.boardName || 'বোর্ড'})` : 'PASSED';
      }

      if (!matchesCol) return;

      countsByBattery[normBty]++;
      if (bty !== 'All' && normBty !== bty) return;

      const locDetail =
        (isAtts || isMsn) && (p.outOfUnitLocation || p.location)
          ? p.outOfUnitLocation || p.location || p.status
          : p.status === 'In Unit' || p.status === 'Present'
          ? 'হাজির (In Unit)'
          : p.outOfUnitLocation || p.location || p.statusDetails || p.status;

      allMatched.push({
        key: pKey,
        person: p,
        snkNo: p.snkNo || p.id,
        rk: p.rk,
        trade: p.trade || '-',
        name: p.name,
        battery: normBty,
        categoryLabel,
        locationOrDetail: locDetail || '—',
        remarks: p.trgRemarks?.ipft || recFailed?.remarks || recPassed?.remarks || '',
        canUntagField,
      });
    });

    if (col === 'passed' || col === 'atnd') {
      ipftRecordsInBiannual.forEach((rec) => {
        const k = getSoldierKey(rec);
        if (seenKeys.has(k)) return;
        const res = getIpftResultCategory(rec);
        if (col === 'passed' && res !== 'Passed') return;
        const normBty = normalizeBattery(rec.battery || 'HQ Bty') as IpftBatteryKey;
        if (!IPFT_BATTERY_ORDER.includes(normBty)) return;
        seenKeys.add(k);
        countsByBattery[normBty]++;
        if (bty !== 'All' && normBty !== bty) return;
        const foundP = findPerson(rec.snkNo, rec.personnelId);
        allMatched.push({
          key: k,
          person: foundP,
          snkNo: rec.snkNo,
          rk: rec.rk,
          trade: '-',
          name: rec.name,
          battery: normBty,
          categoryLabel: `${res.toUpperCase()} (${rec.boardName || 'বোর্ড'})`,
          locationOrDetail: rec.location || rec.date || '—',
          remarks: foundP?.trgRemarks?.ipft || rec.remarks || '',
        });
      });
    }

    const q = ipftCatSearch.trim().toLowerCase();
    const filteredItems = q
      ? allMatched.filter((item) => {
          const hay = `${item.snkNo} ${item.rk} ${item.trade} ${item.name} ${item.battery} ${getIpftBanglaBattery(
            item.battery
          )} ${item.categoryLabel} ${item.locationOrDetail} ${item.remarks || ''}`.toLowerCase();
          return hay.includes(q);
        })
      : allMatched;

    return {
      column: col,
      battery: bty,
      matrixCount,
      totalMatches: allMatched.length,
      countsByBattery,
      items: filteredItems,
    };
  }, [
    selectedIpftMatrixCell,
    activeIpftTotalRow,
    activeIpftComputedRows,
    activeIpftState,
    ipftFailedCountsByBattery,
    ipftNaCountsByBattery,
    ipftRecordsInBiannual,
    personnelList,
    ipftCatSearch,
    getSoldierKey,
    findPerson,
  ]);

  const ipftQuickTagCandidates = useMemo(() => {
    if (!isIpftQuickTagOpen || !selectedIpftMatrixCell || !ipftCategoryNominalData) return [];
    const col = selectedIpftMatrixCell.column;
    const bty = selectedIpftMatrixCell.battery;
    if (col !== 'catC' && col !== 'over45') return [];
    const existingSet = new Set(ipftCategoryNominalData.items.map((i) => i.snkNo.trim().toLowerCase()));
    const q = ipftQuickTagSearch.trim().toLowerCase();
    return sortBySeniority(
      (personnelList || []).filter((p) => {
        const norm = normalizeBattery(p.battery || '');
        if (!IPFT_BATTERY_ORDER.includes(norm as IpftBatteryKey)) return false;
        if (bty !== 'All' && norm !== bty) return false;
        const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
        const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
        if (isCiv || isEre) return false;
        const snk = (p.snkNo || p.id || '').trim().toLowerCase();
        if (existingSet.has(snk)) return false;
        if (!q) return true;
        return `${p.snkNo} ${p.rk} ${p.trade} ${p.name} ${p.battery}`.toLowerCase().includes(q);
      })
    ).slice(0, 20);
  }, [
    isIpftQuickTagOpen,
    selectedIpftMatrixCell,
    ipftCategoryNominalData,
    ipftQuickTagSearch,
    personnelList,
  ]);

  // ==================== RET YEAR-WISE BOARDS & PASS/FAIL/NOT-APPEARED CALCULATIONS ====================
  const retRecordsAll = useMemo(
    () => syncedRecords.filter((r) => r.module === 'RET'),
    [syncedRecords]
  );

  const retBoardDefs = useMemo(
    () => boardDefs.filter((def) => def.module === 'RET'),
    [boardDefs]
  );

  const retYears = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const set = new Set<string>([String(nowYear), String(nowYear - 1), ...Object.keys(retStateByYear)]);
    retRecordsAll.forEach((r) => set.add(inferIpftYear(r)));
    retBoardDefs.forEach((d) => set.add(inferIpftYear({ date: d.date })));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [retRecordsAll, retBoardDefs, retStateByYear]);

  const retYearCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    retRecordsAll.forEach((r) => {
      const yr = inferIpftYear(r);
      counts[yr] = (counts[yr] || 0) + 1;
    });
    (Object.entries(retStateByYear) as Array<[string, RetYearStateSnapshot]>).forEach(([yr, snap]) => {
      const tot = computeRetTotalRow(snap.rows).atnd;
      if ((counts[yr] || 0) < tot) counts[yr] = tot;
    });
    return counts;
  }, [retRecordsAll, retStateByYear]);

  const activeRetState = useMemo<RetYearStateSnapshot>(() => {
    const yr = selectedRetYear || '2026';
    if (retStateByYear[yr]) return retStateByYear[yr];
    if (yr === '2026') return INITIAL_RET_STATE_2026;
    return createEmptyRetYearState(yr);
  }, [selectedRetYear, retStateByYear]);

  const activeRetComputedRows = useMemo(
    () => (isEditingRetMatrix ? draftRetRows : activeRetState.rows).map(computeRetRow),
    [isEditingRetMatrix, draftRetRows, activeRetState.rows]
  );

  const activeRetTotalRow = useMemo(
    () => computeRetTotalRow(isEditingRetMatrix ? draftRetRows : activeRetState.rows),
    [isEditingRetMatrix, draftRetRows, activeRetState.rows]
  );

  const retNaCountsByBattery = useMemo(() => {
    const map: Record<RetBatteryKey, number> = {
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      'HQ Bty': 0,
      EME: 0,
    };
    activeRetState.nonAttended.forEach((item) => {
      if (map[item.battery] !== undefined) map[item.battery]++;
    });
    return map;
  }, [activeRetState.nonAttended]);

  const filteredRetNonAttended = useMemo(() => {
    const sorted = [...activeRetState.nonAttended].sort(
      (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
    );
    return sorted.filter((entry) => {
      if (retNaBtyFilter !== 'All' && entry.battery !== retNaBtyFilter) return false;
      if (retNaSearch.trim()) {
        const q = retNaSearch.toLowerCase().trim();
        const hay = `${entry.rankTradeBn} ${entry.nameBn} ${getRetBanglaBattery(entry.battery)} ${entry.battery} ${entry.locationBn} ${entry.remarksBn} ${entry.snkNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeRetState.nonAttended, retNaBtyFilter, retNaSearch]);

  // Unified RET Boards catalog (`${year}::${boardName}`)
  const allRetBoards = useMemo<BoardSummary[]>(() => {
    const map = new Map<string, BoardSummary>();

    retBoardDefs.forEach((def) => {
      const year = inferIpftYear({ date: def.date });
      const boardName = def.boardName.trim();
      const key = `${year}::${boardName}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          boardDefId: def.id,
          boardName,
          year,
          biannual: '1st Biannual',
          boardDate: def.date || '',
          minDate: def.date || '',
          maxDate: def.date || '',
          appeared: 0,
          passed: 0,
          failed: 0,
          total: 0,
        });
      } else {
        const existing = map.get(key)!;
        if (!existing.boardDefId) existing.boardDefId = def.id;
        if (def.date && !existing.boardDate) existing.boardDate = def.date;
      }
    });

    retRecordsAll.forEach((rec) => {
      const year = inferIpftYear(rec);
      const boardName = inferIpftBoardName(rec);
      const key = `${year}::${boardName}`;
      const recDate = rec.date || '';

      let entry = map.get(key);
      if (!entry) {
        entry = {
          key,
          boardName,
          year,
          biannual: '1st Biannual',
          boardDate: recDate,
          minDate: recDate,
          maxDate: recDate,
          appeared: 0,
          passed: 0,
          failed: 0,
          total: 0,
        };
        map.set(key, entry);
      }

      if (recDate) {
        if (!entry.boardDate) entry.boardDate = recDate;
        if (!entry.minDate || recDate < entry.minDate) entry.minDate = recDate;
        if (!entry.maxDate || recDate > entry.maxDate) entry.maxDate = recDate;
      }

      if (btyFilter !== 'All' && !matchesBatteryFilter(rec.battery, btyFilter)) return;

      const resCat = getIpftResultCategory(rec);
      entry.total++;
      entry.appeared++;
      if (resCat === 'Failed') {
        entry.failed++;
      } else {
        entry.passed++;
      }
    });

    return Array.from(map.values()).sort((a, b) => {
      const dA = a.boardDate || a.maxDate || a.minDate || '';
      const dB = b.boardDate || b.maxDate || b.minDate || '';
      const dateCmp = dB.localeCompare(dA);
      if (dateCmp !== 0) return dateCmp;
      return a.boardName.localeCompare(b.boardName);
    });
  }, [retBoardDefs, retRecordsAll, btyFilter]);

  const retBoardsInSelectedYear = useMemo(() => {
    if (!selectedRetYear) return [];
    return allRetBoards.filter((b) => b.year === selectedRetYear);
  }, [allRetBoards, selectedRetYear]);

  useEffect(() => {
    if (retBoardsInSelectedYear.length === 0) {
      setRetNotAppearedTargetBoardKey('');
      return;
    }
    const stillExists = retBoardsInSelectedYear.some((b) => b.key === retNotAppearedTargetBoardKey);
    if (!stillExists) {
      setRetNotAppearedTargetBoardKey(retBoardsInSelectedYear[0].key);
    }
  }, [retBoardsInSelectedYear, retNotAppearedTargetBoardKey]);

  const retRecordsInYear = useMemo(() => {
    if (!selectedRetYear) return [];
    return retRecordsAll.filter((r) => inferIpftYear(r) === selectedRetYear);
  }, [retRecordsAll, selectedRetYear]);

  // Dynamic Nominal Roll computation for ANY clicked box in RET STATE matrix
  const retCategoryNominalData = useMemo(() => {
    const col = selectedRetMatrixCell.column;
    const bty = selectedRetMatrixCell.battery;

    const targetCountRow =
      bty === 'All'
        ? activeRetTotalRow
        : activeRetComputedRows.find((r) => r.battery === bty) || activeRetTotalRow;
    const matrixCount = Number((targetCountRow as any)[col]) || 0;

    if (col === 'notAtnd') {
      return {
        column: col,
        battery: bty,
        matrixCount,
        totalMatches: activeRetState.nonAttended.filter((e) => bty === 'All' || e.battery === bty).length,
        countsByBattery: retNaCountsByBattery,
        items: [] as Array<{
          key: string;
          person?: Personnel;
          snkNo: string;
          rk: string;
          trade: string;
          name: string;
          battery: RetBatteryKey;
          categoryLabel: string;
          locationOrDetail: string;
          remarks?: string;
          canUntagField?: 'over45SnkNos' | 'failedSnkNos';
        }>,
      };
    }

    const over45TagList = activeRetState.over45SnkNos || [];
    const failedTagSet = new Set(
      (activeRetState.failedSnkNos || []).map((s) => s.trim().toLowerCase()).filter(Boolean)
    );
    const nonAtndIdSet = new Set<string>();
    const nonAtndSnkSet = new Set<string>();
    activeRetState.nonAttended.forEach((na) => {
      if (na.personnelId) nonAtndIdSet.add(na.personnelId.trim());
      if (na.snkNo) nonAtndSnkSet.add(na.snkNo.trim().toLowerCase());
    });

    const boardFailedMap = new Map<string, TrgRecord>();
    const boardPassedMap = new Map<string, TrgRecord>();
    retRecordsInYear.forEach((rec) => {
      const k = getSoldierKey(rec);
      const res = getIpftResultCategory(rec);
      if (res === 'Failed') {
        boardFailedMap.set(k, rec);
      } else {
        boardPassedMap.set(k, rec);
      }
    });

    const uniformedPers = sortBySeniority(
      (personnelList || []).filter((p) => {
        const norm = normalizeBattery(p.battery || '');
        if (!RET_BATTERY_ORDER.includes(norm as RetBatteryKey)) return false;
        const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
        const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
        return !isCiv && !isEre;
      })
    );

    const countsByBattery: Record<RetBatteryKey, number> = {
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      'HQ Bty': 0,
      EME: 0,
    };

    const allMatched: Array<{
      key: string;
      person?: Personnel;
      snkNo: string;
      rk: string;
      trade: string;
      name: string;
      battery: RetBatteryKey;
      categoryLabel: string;
      locationOrDetail: string;
      remarks?: string;
      canUntagField?: 'over45SnkNos' | 'failedSnkNos';
    }> = [];

    const seenKeys = new Set<string>();

    uniformedPers.forEach((p) => {
      const normBty = normalizeBattery(p.battery || 'HQ Bty') as RetBatteryKey;
      const snk = (p.snkNo || p.id || '').trim();
      const snkLower = snk.toLowerCase();
      const pKey = p.id ? `id:${p.id}` : `snk:${snkLower}`;
      seenKeys.add(pKey);

      const isOffr = isOfficerRank(p.rk);
      const isNceU = !isOffr && (isNCERank(p.rk, p.trade) || isNCURank(p.rk, p.trade));
      const isOver45 = !isOffr && !isNceU && isExplicitOver45Personnel(p, over45TagList);
      const isMsn = !isOffr && !isNceU && (p.status === 'Msn' || p.outOfUnitCategory === 'Msn');
      const isAtts =
        !isOffr &&
        !isNceU &&
        !isMsn &&
        (p.status === 'Att' || p.outOfUnitCategory === 'Att' || p.status === 'Attached Out');
      const isOut = isOffr || isNceU || isOver45 || isMsn || isAtts;
      const isPresent = !isOut;
      const isNotAtnd =
        (p.id ? nonAtndIdSet.has(p.id.trim()) : false) ||
        (snkLower ? nonAtndSnkSet.has(snkLower) : false);

      const recFailed = boardFailedMap.get(pKey);
      const recPassed = boardPassedMap.get(pKey);
      const isTaggedFail = snkLower ? failedTagSet.has(snkLower) : false;
      const isFailed = Boolean(recFailed) || isTaggedFail;
      const isPassed = (isPresent && !isNotAtnd && !isFailed) || (Boolean(recPassed) && !isFailed && !isNotAtnd);

      let matchesCol = false;
      let categoryLabel = '';
      let canUntagField: 'over45SnkNos' | 'failedSnkNos' | undefined = undefined;

      if (col === 'posted') {
        matchesCol = true;
        categoryLabel = isOffr
          ? 'OFFR'
          : isNceU
          ? 'NCE/U'
          : isOver45
          ? '45-OVER'
          : isMsn
          ? 'MSN'
          : isAtts
          ? 'ATTS'
          : isNotAtnd
          ? 'NOT ATND'
          : 'PRESENT';
      } else if (col === 'atts') {
        matchesCol = isAtts;
        categoryLabel = 'ATTS';
      } else if (col === 'msn') {
        matchesCol = isMsn;
        categoryLabel = 'MSN';
      } else if (col === 'nceU') {
        matchesCol = isNceU;
        categoryLabel = isNCURank(p.rk, p.trade) ? 'NC(U)' : 'NC(E)';
      } else if (col === 'over45') {
        matchesCol = isOver45;
        categoryLabel = '45-OVER';
        if (over45TagList.some((s) => s.trim().toLowerCase() === snkLower)) {
          canUntagField = 'over45SnkNos';
        }
      } else if (col === 'offr') {
        matchesCol = isOffr;
        categoryLabel = 'OFFR';
      } else if (col === 'totalOut') {
        matchesCol = isOut;
        categoryLabel = isOffr ? 'OFFR' : isNceU ? 'NCE/U' : isOver45 ? '45-OVER' : isMsn ? 'MSN' : 'ATTS';
      } else if (col === 'present') {
        matchesCol = isPresent;
        categoryLabel = isNotAtnd ? 'NOT ATND' : isFailed ? 'FAILED' : 'PRESENT';
      } else if (col === 'failed') {
        matchesCol = isFailed;
        categoryLabel = recFailed ? `FAILED (${recFailed.boardName || 'বোর্ড'})` : 'FAILED';
        if (isTaggedFail && !recFailed) {
          canUntagField = 'failedSnkNos';
        }
      } else if (col === 'passed') {
        matchesCol = isPassed;
        categoryLabel = recPassed ? `PASSED (${recPassed.boardName || 'বোর্ড'})` : 'PASSED';
      } else if (col === 'atnd') {
        matchesCol = isPassed || isFailed;
        categoryLabel = isFailed ? 'FAILED' : recPassed ? `PASSED (${recPassed.boardName || 'বোর্ড'})` : 'PASSED';
      }

      if (!matchesCol) return;

      countsByBattery[normBty]++;
      if (bty !== 'All' && normBty !== bty) return;

      const locDetail =
        (isAtts || isMsn) && (p.outOfUnitLocation || p.location)
          ? p.outOfUnitLocation || p.location || p.status
          : p.status === 'In Unit' || p.status === 'Present'
          ? 'হাজির (In Unit)'
          : p.outOfUnitLocation || p.location || p.statusDetails || p.status;

      allMatched.push({
        key: pKey,
        person: p,
        snkNo: p.snkNo || p.id,
        rk: p.rk,
        trade: p.trade || '-',
        name: p.name,
        battery: normBty,
        categoryLabel,
        locationOrDetail: locDetail || '—',
        remarks: p.trgRemarks?.ret || recFailed?.remarks || recPassed?.remarks || '',
        canUntagField,
      });
    });

    // Also include any year board records (`retRecordsInYear`) that aren't in uniformedPers (e.g. edge cases)
    if (col === 'failed' || col === 'passed' || col === 'atnd') {
      retRecordsInYear.forEach((rec) => {
        const k = getSoldierKey(rec);
        if (seenKeys.has(k)) return;
        const res = getIpftResultCategory(rec);
        if (col === 'failed' && res !== 'Failed') return;
        if (col === 'passed' && res !== 'Passed') return;
        const normBty = normalizeBattery(rec.battery || 'HQ Bty') as RetBatteryKey;
        if (!RET_BATTERY_ORDER.includes(normBty)) return;
        seenKeys.add(k);
        countsByBattery[normBty]++;
        if (bty !== 'All' && normBty !== bty) return;
        const foundP = findPerson(rec.snkNo, rec.personnelId);
        allMatched.push({
          key: k,
          person: foundP,
          snkNo: rec.snkNo,
          rk: rec.rk,
          trade: '-',
          name: rec.name,
          battery: normBty,
          categoryLabel: `${res.toUpperCase()} (${rec.boardName || 'বোর্ড'})`,
          locationOrDetail: rec.location || rec.date || '—',
          remarks: foundP?.trgRemarks?.ret || rec.remarks || '',
        });
      });
    }

    const q = retCatSearch.trim().toLowerCase();
    const filteredItems = q
      ? allMatched.filter((item) => {
          const hay = `${item.snkNo} ${item.rk} ${item.trade} ${item.name} ${item.battery} ${getRetBanglaBattery(
            item.battery
          )} ${item.categoryLabel} ${item.locationOrDetail} ${item.remarks || ''}`.toLowerCase();
          return hay.includes(q);
        })
      : allMatched;

    return {
      column: col,
      battery: bty,
      matrixCount,
      totalMatches: allMatched.length,
      countsByBattery,
      items: filteredItems,
    };
  }, [
    selectedRetMatrixCell,
    activeRetTotalRow,
    activeRetComputedRows,
    activeRetState,
    retNaCountsByBattery,
    retRecordsInYear,
    personnelList,
    retCatSearch,
    getSoldierKey,
    findPerson,
  ]);

  const retQuickTagCandidates = useMemo(() => {
    if (!isRetQuickTagOpen) return [];
    const col = selectedRetMatrixCell.column;
    const bty = selectedRetMatrixCell.battery;
    if (col !== 'over45' && col !== 'failed') return [];
    const existingSet = new Set(retCategoryNominalData.items.map((i) => i.snkNo.trim().toLowerCase()));
    const q = retQuickTagSearch.trim().toLowerCase();
    return sortBySeniority(
      (personnelList || []).filter((p) => {
        const norm = normalizeBattery(p.battery || '');
        if (!RET_BATTERY_ORDER.includes(norm as RetBatteryKey)) return false;
        if (bty !== 'All' && norm !== bty) return false;
        const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
        const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
        if (isCiv || isEre) return false;
        const snk = (p.snkNo || p.id || '').trim().toLowerCase();
        if (existingSet.has(snk)) return false;
        if (!q) return true;
        return `${p.snkNo} ${p.rk} ${p.trade} ${p.name} ${p.battery}`.toLowerCase().includes(q);
      })
    ).slice(0, 20);
  }, [
    isRetQuickTagOpen,
    selectedRetMatrixCell,
    retCategoryNominalData.items,
    retQuickTagSearch,
    personnelList,
  ]);

  // Year-level summary counts (Appeared, Passed, Failed) shown above the boards
  const retYearStats = useMemo(() => {
    return retBoardsInSelectedYear.reduce(
      (acc, b) => ({
        appeared: acc.appeared + b.appeared,
        passed: acc.passed + b.passed,
        failed: acc.failed + b.failed,
        total: acc.total + b.total,
      }),
      { appeared: 0, passed: 0, failed: 0, total: 0 }
    );
  }, [retBoardsInSelectedYear]);

  const retAppearedKeysInYear = useMemo(() => {
    const keys = new Set<string>();
    retRecordsInYear.forEach((rec) => {
      keys.add(getSoldierKey(rec));
    });
    return keys;
  }, [retRecordsInYear, getSoldierKey]);

  const retNotAppearedPersonnel = useMemo(() => {
    const scopedPersonnel =
      btyFilter === 'All'
        ? personnelList
        : personnelList.filter((p) => matchesBatteryFilter(p.battery, btyFilter));

    const notAppeared = scopedPersonnel.filter((p) => {
      const key = p.id ? `id:${p.id}` : `snk:${(p.snkNo || '').trim().toLowerCase()}`;
      return !retAppearedKeysInYear.has(key);
    });

    if (!searchQuery.trim()) return notAppeared;
    const q = searchQuery.toLowerCase().trim();
    return notAppeared.filter(
      (p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.snkNo || '').toLowerCase().includes(q) ||
        (p.rk || '').toLowerCase().includes(q) ||
        (p.battery || '').toLowerCase().includes(q)
    );
  }, [personnelList, btyFilter, retAppearedKeysInYear, searchQuery]);

  const hasActiveRetFilters =
    retResultFilter !== 'All' || btyFilter !== 'All' || searchQuery.trim() !== '';

  const resetRetFilters = () => {
    setRetResultFilter('All');
    setBtyFilter('All');
    setSearchQuery('');
  };

  // Board Cards with filtered RET records inside selectedRetYear
  const retBoardCards = useMemo(() => {
    if (selectedModule !== 'RET' || !selectedRetYear) return [];

    const recordsByBoardKey = new Map<string, TrgRecord[]>();
    const existingKeysByBoardKey = new Map<string, Set<string>>();

    retRecordsInYear.forEach((rec) => {
      const bKey = `${selectedRetYear}::${inferIpftBoardName(rec)}`;
      if (!existingKeysByBoardKey.has(bKey)) {
        existingKeysByBoardKey.set(bKey, new Set<string>());
      }
      existingKeysByBoardKey.get(bKey)!.add(getSoldierKey(rec));

      if (btyFilter !== 'All' && !matchesBatteryFilter(rec.battery, btyFilter)) return;
      if (retResultFilter === 'Passed' && getIpftResultCategory(rec) !== 'Passed') return;
      if (retResultFilter === 'Failed' && getIpftResultCategory(rec) !== 'Failed') return;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches =
          (rec.name || '').toLowerCase().includes(q) ||
          (rec.snkNo || '').toLowerCase().includes(q) ||
          (rec.rk || '').toLowerCase().includes(q) ||
          (rec.battery || '').toLowerCase().includes(q) ||
          (rec.boardName || '').toLowerCase().includes(q);
        if (!matches) return;
      }

      if (!recordsByBoardKey.has(bKey)) recordsByBoardKey.set(bKey, []);
      recordsByBoardKey.get(bKey)!.push(rec);
    });

    const qTrim = searchQuery.trim();
    const filterActive =
      retResultFilter === 'Passed' || retResultFilter === 'Failed' || qTrim !== '';

    return retBoardsInSelectedYear
      .map((board) => ({
        board,
        records: recordsByBoardKey.get(board.key) || [],
        existingSoldierKeys: existingKeysByBoardKey.get(board.key) || new Set<string>(),
      }))
      .filter((card) => (filterActive ? card.records.length > 0 : true));
  }, [
    selectedModule,
    selectedRetYear,
    retRecordsInYear,
    retBoardsInSelectedYear,
    btyFilter,
    retResultFilter,
    searchQuery,
    getSoldierKey,
  ]);

  const retQuickAddCandidates = useMemo(() => {
    if (!activeRetQuickAddBoardKey || selectedModule !== 'RET') return [];
    const activeCard = retBoardCards.find((c) => c.board.key === activeRetQuickAddBoardKey);
    const existingKeys = activeCard?.existingSoldierKeys || new Set<string>();
    const q = retQuickAddSearch.toLowerCase().trim();

    const scoped = q
      ? personnelList
      : btyFilter === 'All'
      ? personnelList
      : personnelList.filter((p) => matchesBatteryFilter(p.battery, btyFilter));

    const filtered = q
      ? scoped.filter(
          (p) =>
            (p.name || '').toLowerCase().includes(q) ||
            (p.snkNo || '').toLowerCase().includes(q) ||
            (p.rk || '').toLowerCase().includes(q) ||
            (p.battery || '').toLowerCase().includes(q)
        )
      : scoped;

    const sorted = [...filtered].sort((a, b) => {
      const aKey = a.id ? `id:${a.id}` : `snk:${(a.snkNo || '').trim().toLowerCase()}`;
      const bKey = b.id ? `id:${b.id}` : `snk:${(b.snkNo || '').trim().toLowerCase()}`;
      const aExists = existingKeys.has(aKey) ? 1 : 0;
      const bExists = existingKeys.has(bKey) ? 1 : 0;
      if (aExists !== bExists) return aExists - bExists;
      return (a.name || '').localeCompare(b.name || '');
    });

    return sorted.map((p) => {
      const pKey = p.id ? `id:${p.id}` : `snk:${(p.snkNo || '').trim().toLowerCase()}`;
      return {
        person: p,
        pKey,
        alreadyInBoard: existingKeys.has(pKey),
      };
    });
  }, [
    activeRetQuickAddBoardKey,
    selectedModule,
    retBoardCards,
    retQuickAddSearch,
    personnelList,
    btyFilter,
  ]);

  // ==================== YEARLY DATE-GROUP (SPD MARCH / GREN FIRING) CALCULATIONS ====================
  const spdMarchRecordsAll = useMemo(() => {
    if (!selectedModule || !isSpdMarchSelected) return [];
    const targetIsGren = isGrenFiringModule(selectedModule);
    return syncedRecords.filter((r) =>
      targetIsGren ? isGrenFiringModule(r.module) : isSpdMarchModule(r.module)
    );
  }, [syncedRecords, selectedModule, isSpdMarchSelected]);

  // Available Years under Spd March / Gren Firing (current year + previous year + all years with records/custom dates/state)
  const spdMarchYears = useMemo(() => {
    const nowYear = new Date().getFullYear();
    const set = new Set<string>([String(nowYear), String(nowYear - 1)]);
    if (!selectedModule || !isGrenFiringModule(selectedModule)) {
      Object.keys(spdMarchStateByYear).forEach((yr) => set.add(yr));
    }
    spdMarchRecordsAll.forEach((r) => set.add(inferIpftYear(r)));
    Object.entries(customSpdDatesByYear).forEach(([yr, dates]) => {
      if (Array.isArray(dates) && dates.length > 0) set.add(yr);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [spdMarchRecordsAll, customSpdDatesByYear, spdMarchStateByYear, selectedModule]);

  // Tree counts per year for Spd March (records & unique soldiers)
  const spdMarchTreeCounts = useMemo(() => {
    const byYearEntries: Record<string, number> = {};
    const soldiersPerYear: Record<string, Set<string>> = {};

    spdMarchRecordsAll.forEach((r) => {
      const yr = inferIpftYear(r);
      byYearEntries[yr] = (byYearEntries[yr] || 0) + 1;
      if (!soldiersPerYear[yr]) soldiersPerYear[yr] = new Set<string>();
      soldiersPerYear[yr].add(getSoldierKey(r));
    });

    const byYearSoldiers: Record<string, number> = {};
    Object.entries(soldiersPerYear).forEach(([yr, set]) => {
      byYearSoldiers[yr] = set.size;
    });

    return { byYearEntries, byYearSoldiers };
  }, [spdMarchRecordsAll, getSoldierKey]);

  // Spd March records strictly inside the selected year
  const spdMarchRecordsInYear = useMemo(() => {
    if (!selectedSpdMarchYear) return [];
    return spdMarchRecordsAll.filter((r) => inferIpftYear(r) === selectedSpdMarchYear);
  }, [spdMarchRecordsAll, selectedSpdMarchYear]);

  // Per-soldier completion count within the selected Spd March year
  const spdMarchCountMap = useMemo(() => {
    const map = new Map<string, number>();
    spdMarchRecordsInYear.forEach((rec) => {
      const key = getSoldierKey(rec);
      map.set(key, (map.get(key) || 0) + 1);
    });
    return map;
  }, [spdMarchRecordsInYear, getSoldierKey]);

  // ==================== OFFICIAL SPEED MARCH STATE COMPUTATIONS ====================
  const activeSpdMarchState = useMemo<SpdMarchYearStateSnapshot>(() => {
    const yr = selectedSpdMarchYear || '2026';
    if (spdMarchStateByYear[yr]) return spdMarchStateByYear[yr];
    if (yr === '2026') return INITIAL_SPD_MARCH_STATE_2026;
    return createEmptySpdMarchYearState(yr);
  }, [selectedSpdMarchYear, spdMarchStateByYear]);

  const activeSpdMarchComputedRows = useMemo(
    () =>
      (isEditingSpdMarchMatrix ? draftSpdMarchRows : activeSpdMarchState.rows).map(
        computeSpdMarchRow
      ),
    [isEditingSpdMarchMatrix, draftSpdMarchRows, activeSpdMarchState.rows]
  );

  const activeSpdMarchTotalRow = useMemo(
    () =>
      computeSpdMarchTotalRow(
        isEditingSpdMarchMatrix ? draftSpdMarchRows : activeSpdMarchState.rows
      ),
    [isEditingSpdMarchMatrix, draftSpdMarchRows, activeSpdMarchState.rows]
  );

  const spdMarchNaCountsByBattery = useMemo(() => {
    const map: Record<SpdMarchBatteryKey, number> = {
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      'HQ Bty': 0,
      EME: 0,
    };
    activeSpdMarchState.nonAttended.forEach((item) => {
      if (map[item.battery] !== undefined) map[item.battery]++;
    });
    return map;
  }, [activeSpdMarchState.nonAttended]);

  const filteredSpdMarchNonAttended = useMemo(() => {
    const sorted = [...activeSpdMarchState.nonAttended].sort(
      (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
    );
    return sorted.filter((entry) => {
      if (spdMarchNaBtyFilter !== 'All' && entry.battery !== spdMarchNaBtyFilter) return false;
      if (spdMarchNaSearch.trim()) {
        const q = spdMarchNaSearch.toLowerCase().trim();
        const hay = `${entry.rankTradeBn} ${entry.nameBn} ${getSpdBanglaBattery(entry.battery)} ${entry.battery} ${entry.reasonBn} ${entry.locationBn} ${entry.remarksBn} ${entry.snkNo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeSpdMarchState.nonAttended, spdMarchNaBtyFilter, spdMarchNaSearch]);

  const spdMarchCategoryNominalData = useMemo(() => {
    if (!selectedSpdMarchMatrixCell) return null;
    const col = selectedSpdMarchMatrixCell.column;
    const bty = selectedSpdMarchMatrixCell.battery;

    const targetCountRow =
      bty === 'All'
        ? activeSpdMarchTotalRow
        : activeSpdMarchComputedRows.find((r) => r.battery === bty) || activeSpdMarchTotalRow;
    const matrixCount = Number((targetCountRow as any)[col]) || 0;

    if (col === 'notAtnd') {
      return {
        column: col,
        battery: bty,
        matrixCount,
        totalMatches: activeSpdMarchState.nonAttended.filter(
          (e) => bty === 'All' || e.battery === bty
        ).length,
        countsByBattery: spdMarchNaCountsByBattery,
        items: [] as Array<{
          key: string;
          person?: Personnel;
          snkNo: string;
          rk: string;
          trade: string;
          name: string;
          battery: SpdMarchBatteryKey;
          categoryLabel: string;
          locationOrDetail: string;
          remarks?: string;
          canUntagField?: 'catCSnkNos' | 'exemptedSnkNos' | 'over45SnkNos';
        }>,
      };
    }

    const catCTagList = activeSpdMarchState.catCSnkNos || [];
    const exemptedTagList = activeSpdMarchState.exemptedSnkNos || [];
    const over45TagList = activeSpdMarchState.over45SnkNos || [];
    const nonAtndIdSet = new Set<string>();
    const nonAtndSnkSet = new Set<string>();
    activeSpdMarchState.nonAttended.forEach((na) => {
      if (na.personnelId) nonAtndIdSet.add(na.personnelId.trim());
      if (na.snkNo) nonAtndSnkSet.add(na.snkNo.trim().toLowerCase());
    });

    const uniformedPers = sortBySeniority(
      (personnelList || []).filter((p) => {
        const norm = normalizeBattery(p.battery || '');
        if (!SPD_MARCH_BATTERY_ORDER.includes(norm as SpdMarchBatteryKey)) return false;
        const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
        const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
        return !isCiv && !isEre;
      })
    );

    const countsByBattery: Record<SpdMarchBatteryKey, number> = {
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      'HQ Bty': 0,
      EME: 0,
    };

    const allMatched: Array<{
      key: string;
      person?: Personnel;
      snkNo: string;
      rk: string;
      trade: string;
      name: string;
      battery: SpdMarchBatteryKey;
      categoryLabel: string;
      locationOrDetail: string;
      remarks?: string;
      canUntagField?: 'catCSnkNos' | 'exemptedSnkNos' | 'over45SnkNos';
    }> = [];

    const seenKeys = new Set<string>();

    uniformedPers.forEach((p) => {
      const normBty = normalizeBattery(p.battery || 'HQ Bty') as SpdMarchBatteryKey;
      const snk = (p.snkNo || p.id || '').trim();
      const snkLower = snk.toLowerCase();
      const pKey = p.id ? `id:${p.id}` : `snk:${snkLower}`;
      seenKeys.add(pKey);

      const isOffr = isOfficerRank(p.rk);
      const isExempted = !isOffr && isExplicitExemptedPersonnel(p, exemptedTagList);
      const isOver45 = !isOffr && !isExempted && isExplicitOver45Personnel(p, over45TagList);
      const isCatC = !isOffr && !isExempted && !isOver45 && isExplicitCatCPersonnel(p, catCTagList);
      const isMsn = !isOffr && !isExempted && (p.status === 'Msn' || p.outOfUnitCategory === 'Msn');
      const isAttsOsl =
        !isOffr &&
        !isExempted &&
        !isMsn &&
        (p.status === 'Att' ||
          p.outOfUnitCategory === 'Att' ||
          p.status === 'Attached Out' ||
          p.status === 'AWOL' ||
          p.status === 'AWOL/OSL');
      const isOut = isOffr || isExempted || isOver45 || isCatC || isMsn || isAttsOsl;
      const isPresent = !isOut;
      const isNotAtnd =
        (p.id ? nonAtndIdSet.has(p.id.trim()) : false) ||
        (snkLower ? nonAtndSnkSet.has(snkLower) : false);
      const marchCount = spdMarchCountMap.get(pKey) || 0;
      const isAtnd = isPresent && !isNotAtnd;

      let matchesCol = false;
      let categoryLabel = '';
      let canUntagField: 'catCSnkNos' | 'exemptedSnkNos' | 'over45SnkNos' | undefined =
        undefined;

      if (col === 'posted') {
        matchesCol = true;
        categoryLabel = isOffr
          ? 'OFFR'
          : isExempted
          ? 'EXEMPTED'
          : isOver45
          ? '45-OVER'
          : isCatC
          ? 'CAT-C'
          : isMsn
          ? 'MSN'
          : isAttsOsl
          ? 'ATTS/OSL'
          : isNotAtnd
          ? 'NOT ATND'
          : 'PRESENT';
      } else if (col === 'attsOsl') {
        matchesCol = isAttsOsl;
        categoryLabel = p.status === 'AWOL' || p.status === 'AWOL/OSL' ? 'OSL' : 'ATTS';
      } else if (col === 'msn') {
        matchesCol = isMsn;
        categoryLabel = 'MSN';
      } else if (col === 'catC') {
        matchesCol = isCatC;
        categoryLabel = 'CAT-C';
        if (catCTagList.some((s) => s.trim().toLowerCase() === snkLower)) {
          canUntagField = 'catCSnkNos';
        }
      } else if (col === 'exempted') {
        matchesCol = isExempted;
        categoryLabel = isNCURank(p.rk, p.trade)
          ? 'NC(U)'
          : isNCERank(p.rk, p.trade)
          ? 'NC(E)'
          : 'EXEMPTED';
        if (exemptedTagList.some((s) => s.trim().toLowerCase() === snkLower)) {
          canUntagField = 'exemptedSnkNos';
        }
      } else if (col === 'over45') {
        matchesCol = isOver45;
        categoryLabel = '45-OVER';
        if (over45TagList.some((s) => s.trim().toLowerCase() === snkLower)) {
          canUntagField = 'over45SnkNos';
        }
      } else if (col === 'offr') {
        matchesCol = isOffr;
        categoryLabel = 'OFFR';
      } else if (col === 'totalOut') {
        matchesCol = isOut;
        categoryLabel = isOffr
          ? 'OFFR'
          : isExempted
          ? 'EXEMPTED'
          : isOver45
          ? '45-OVER'
          : isCatC
          ? 'CAT-C'
          : isMsn
          ? 'MSN'
          : 'ATTS/OSL';
      } else if (col === 'present') {
        matchesCol = isPresent;
        categoryLabel = isNotAtnd ? 'NOT ATND' : 'PRESENT';
      } else if (col === 'atnd') {
        matchesCol = isAtnd || marchCount > 0;
        categoryLabel = marchCount > 0 ? `${toBanglaDigits(marchCount)} বার` : 'ATND';
      } else if (col === 'summary1st') {
        matchesCol = marchCount === 1;
        categoryLabel = '১ম বার (1st)';
      } else if (col === 'summary2nd') {
        matchesCol = marchCount === 2;
        categoryLabel = '২য় বার (2nd)';
      } else if (col === 'summary3rd') {
        matchesCol = marchCount === 3;
        categoryLabel = '৩য় বার (3rd)';
      } else if (col === 'summary4th') {
        matchesCol = marchCount === 4;
        categoryLabel = '৪র্থ বার (4th)';
      } else if (col === 'summary5th') {
        matchesCol = marchCount >= 5;
        categoryLabel = '৫ম+ বার (5th)';
      }

      if (!matchesCol) return;

      countsByBattery[normBty]++;
      if (bty !== 'All' && normBty !== bty) return;

      const locDetail =
        (isAttsOsl || isMsn) && (p.outOfUnitLocation || p.location)
          ? p.outOfUnitLocation || p.location || p.status
          : p.status === 'In Unit' || p.status === 'Present'
          ? 'হাজির (In Unit)'
          : p.outOfUnitLocation || p.location || p.statusDetails || p.status;

      allMatched.push({
        key: pKey,
        person: p,
        snkNo: p.snkNo || p.id,
        rk: p.rk,
        trade: p.trade || '-',
        name: p.name,
        battery: normBty,
        categoryLabel,
        locationOrDetail: locDetail || '—',
        remarks: p.trgRemarks?.spdMarch || '',
        canUntagField,
      });
    });

    if (
      col === 'atnd' ||
      col === 'summary1st' ||
      col === 'summary2nd' ||
      col === 'summary3rd' ||
      col === 'summary4th' ||
      col === 'summary5th'
    ) {
      spdMarchRecordsInYear.forEach((rec) => {
        const k = getSoldierKey(rec);
        if (seenKeys.has(k)) return;
        const cnt = spdMarchCountMap.get(k) || 0;
        const hit =
          col === 'atnd'
            ? cnt > 0
            : col === 'summary1st'
            ? cnt === 1
            : col === 'summary2nd'
            ? cnt === 2
            : col === 'summary3rd'
            ? cnt === 3
            : col === 'summary4th'
            ? cnt === 4
            : cnt >= 5;
        if (!hit) return;
        const normBty = normalizeBattery(rec.battery || 'HQ Bty') as SpdMarchBatteryKey;
        if (!SPD_MARCH_BATTERY_ORDER.includes(normBty)) return;
        seenKeys.add(k);
        countsByBattery[normBty]++;
        if (bty !== 'All' && normBty !== bty) return;
        const foundP = findPerson(rec.snkNo, rec.personnelId);
        allMatched.push({
          key: k,
          person: foundP,
          snkNo: rec.snkNo,
          rk: rec.rk,
          trade: '-',
          name: rec.name,
          battery: normBty,
          categoryLabel: `${toBanglaDigits(cnt)} বার`,
          locationOrDetail: rec.date || '—',
          remarks: foundP?.trgRemarks?.spdMarch || rec.remarks || '',
        });
      });
    }

    const q = spdMarchCatSearch.trim().toLowerCase();
    const filteredItems = q
      ? allMatched.filter((item) => {
          const hay = `${item.snkNo} ${item.rk} ${item.trade} ${item.name} ${item.battery} ${getSpdBanglaBattery(
            item.battery
          )} ${item.categoryLabel} ${item.locationOrDetail} ${item.remarks || ''}`.toLowerCase();
          return hay.includes(q);
        })
      : allMatched;

    return {
      column: col,
      battery: bty,
      matrixCount,
      totalMatches: allMatched.length,
      countsByBattery,
      items: filteredItems,
    };
  }, [
    selectedSpdMarchMatrixCell,
    activeSpdMarchTotalRow,
    activeSpdMarchComputedRows,
    activeSpdMarchState,
    spdMarchNaCountsByBattery,
    spdMarchRecordsInYear,
    spdMarchCountMap,
    personnelList,
    spdMarchCatSearch,
    getSoldierKey,
    findPerson,
  ]);

  const spdMarchQuickTagCandidates = useMemo(() => {
    if (!isSpdMarchQuickTagOpen || !selectedSpdMarchMatrixCell || !spdMarchCategoryNominalData) {
      return [];
    }
    const col = selectedSpdMarchMatrixCell.column;
    const bty = selectedSpdMarchMatrixCell.battery;
    if (col !== 'catC' && col !== 'exempted' && col !== 'over45') return [];
    const existingSet = new Set(
      spdMarchCategoryNominalData.items.map((i) => i.snkNo.trim().toLowerCase())
    );
    const q = spdMarchQuickTagSearch.trim().toLowerCase();
    return sortBySeniority(
      (personnelList || []).filter((p) => {
        const norm = normalizeBattery(p.battery || '');
        if (!SPD_MARCH_BATTERY_ORDER.includes(norm as SpdMarchBatteryKey)) return false;
        if (bty !== 'All' && norm !== bty) return false;
        const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
        const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
        if (isCiv || isEre) return false;
        const snk = (p.snkNo || p.id || '').trim().toLowerCase();
        if (existingSet.has(snk)) return false;
        if (!q) return true;
        return `${p.snkNo} ${p.rk} ${p.trade} ${p.name} ${p.battery}`.toLowerCase().includes(q);
      })
    ).slice(0, 20);
  }, [
    isSpdMarchQuickTagOpen,
    selectedSpdMarchMatrixCell,
    spdMarchCategoryNominalData,
    spdMarchQuickTagSearch,
    personnelList,
  ]);

  const spdMarchScopedPersonnel = useMemo(
    () =>
      btyFilter === 'All'
        ? personnelList
        : personnelList.filter((p) => matchesBatteryFilter(p.battery, btyFilter)),
    [personnelList, btyFilter]
  );

  // Personnel who have NOT done Spd March in selectedSpdMarchYear (0 times)
  const zeroSpdMarchPersonnel = useMemo(() => {
    const zeroList = spdMarchScopedPersonnel.filter((p) => {
      const key = p.id ? `id:${p.id}` : `snk:${(p.snkNo || '').trim().toLowerCase()}`;
      return (spdMarchCountMap.get(key) || 0) === 0;
    });

    if (!searchQuery.trim()) return zeroList;
    const q = searchQuery.toLowerCase().trim();
    return zeroList.filter(
      (p) =>
        (p.name || '').toLowerCase().includes(q) ||
        (p.snkNo || '').toLowerCase().includes(q) ||
        (p.rk || '').toLowerCase().includes(q) ||
        (p.battery || '').toLowerCase().includes(q)
    );
  }, [spdMarchScopedPersonnel, spdMarchCountMap, searchQuery]);

  // Soldier frequency distribution for selectedSpdMarchYear (0, 1, 2, 3, 4+)
  const spdMarchFilterCounts = useMemo(() => {
    const seenKeys = new Set<string>();
    let zero = 0;
    let one = 0;
    let two = 0;
    let three = 0;
    let four = 0;

    spdMarchScopedPersonnel.forEach((p) => {
      const key = p.id ? `id:${p.id}` : `snk:${(p.snkNo || '').trim().toLowerCase()}`;
      seenKeys.add(key);
      const cnt = spdMarchCountMap.get(key) || 0;
      if (cnt === 0) zero++;
      else if (cnt === 1) one++;
      else if (cnt === 2) two++;
      else if (cnt === 3) three++;
      else if (cnt >= 4) four++;
    });

    let totalMarchesInYear = 0;
    spdMarchRecordsInYear.forEach((r) => {
      if (btyFilter !== 'All' && !matchesBatteryFilter(r.battery, btyFilter)) return;
      totalMarchesInYear++;
      const key = getSoldierKey(r);
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      const cnt = spdMarchCountMap.get(key) || 0;
      if (cnt === 1) one++;
      else if (cnt === 2) two++;
      else if (cnt === 3) three++;
      else if (cnt >= 4) four++;
    });

    return {
      zero,
      one,
      two,
      three,
      four,
      totalDoneSoldiers: one + two + three + four,
      totalMarchesInYear,
    };
  }, [spdMarchScopedPersonnel, spdMarchCountMap, spdMarchRecordsInYear, btyFilter, getSoldierKey]);

  const hasActiveSpdMarchFilters =
    spdMarchCountFilter !== 'All' || btyFilter !== 'All' || searchQuery.trim() !== '';

  const resetSpdMarchFilters = () => {
    setSpdMarchCountFilter('All');
    setBtyFilter('All');
    setSearchQuery('');
  };

  // Filtered Records for Selected Module (or selected IPFT Year + Biannual / Spd March Year)
  const filteredRecords = useMemo(() => {
    if (!selectedModule || !isStateVisible) return [];

    const selectedLower = selectedModule.trim().toLowerCase();
    let result = syncedRecords.filter(
      (r) => (r.module || '').trim().toLowerCase() === selectedLower
    );

    if (btyFilter !== 'All') {
      result = result.filter((r) => matchesBatteryFilter(r.battery, btyFilter));
    }

    if (selectedModule === 'IPFT') {
      if (selectedIpftYear) {
        result = result.filter((r) => inferIpftYear(r) === selectedIpftYear);
      }
      if (selectedIpftBiannual) {
        result = result.filter((r) => inferIpftBiannual(r) === selectedIpftBiannual);
      }
      if (activeBoardObj) {
        result = result.filter(
          (r) =>
            `${inferIpftYear(r)}::${inferIpftBiannual(r)}::${inferIpftBoardName(r)}` ===
            activeBoardObj.key
        );
      }

      if (ipftResultFilter !== 'All' && ipftResultFilter !== 'Appeared') {
        result = result.filter((r) => getIpftResultCategory(r) === ipftResultFilter);
      }

      if (ipftAppearanceFilter !== 'All') {
        result = result.filter((r) => {
          const cnt = ipftAppearanceCountMap.get(getSoldierKey(r)) || 0;
          if (ipftAppearanceFilter === '0') return cnt === 0;
          if (ipftAppearanceFilter === '1') return cnt === 1;
          if (ipftAppearanceFilter === '2') return cnt === 2;
          if (ipftAppearanceFilter === '3+') return cnt >= 3;
          return true;
        });
      }
    } else if (isSpdMarchSelected) {
      if (selectedSpdMarchYear) {
        result = result.filter((r) => inferIpftYear(r) === selectedSpdMarchYear);
      }

      if (spdMarchCountFilter !== 'All') {
        result = result.filter((r) => {
          const cnt = spdMarchCountMap.get(getSoldierKey(r)) || 0;
          if (spdMarchCountFilter === '0') return cnt === 0;
          if (spdMarchCountFilter === '1') return cnt === 1;
          if (spdMarchCountFilter === '2') return cnt === 2;
          if (spdMarchCountFilter === '3') return cnt === 3;
          if (spdMarchCountFilter === '4') return cnt >= 4;
          return true;
        });
      }
    } else if (gradeFilter !== 'All') {
      if (gradeFilter === 'Distinction') {
        result = result.filter(
          (r) =>
            r.status === 'Distinction' ||
            r.grade.toLowerCase().includes('distinction') ||
            r.grade.toLowerCase().includes('marksman') ||
            r.grade.toLowerCase().includes('1st class')
        );
      } else if (gradeFilter === 'Qualified') {
        result = result.filter(
          (r) => r.status === 'Qualified' || r.status === 'Distinction' || r.status === 'Passed'
        );
      } else if (gradeFilter === 'Passed') {
        result = result.filter((r) => r.status === 'Passed');
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter(
        (r) =>
          r.name.toLowerCase().includes(q) ||
          r.snkNo.toLowerCase().includes(q) ||
          r.rk.toLowerCase().includes(q) ||
          r.grade.toLowerCase().includes(q) ||
          r.scoreDetails.toLowerCase().includes(q) ||
          (r.boardName || '').toLowerCase().includes(q) ||
          (r.biannual || '').toLowerCase().includes(q) ||
          (r.remarks || '').toLowerCase().includes(q) ||
          r.battery.toLowerCase().includes(q)
      );
    }

    if (isSpdMarchSelected) {
      result = [...result].sort((a, b) => {
        if (spdMarchCountFilter !== 'All') {
          const keyCmp = getSoldierKey(a).localeCompare(getSoldierKey(b));
          if (keyCmp !== 0) {
            const nameCmp = (a.name || '').localeCompare(b.name || '');
            if (nameCmp !== 0) return nameCmp;
            return keyCmp;
          }
        }
        return (b.date || '').localeCompare(a.date || '');
      });
    }

    return result;
  }, [
    syncedRecords,
    selectedModule,
    isStateVisible,
    isSpdMarchSelected,
    btyFilter,
    gradeFilter,
    searchQuery,
    selectedIpftYear,
    selectedIpftBiannual,
    activeBoardObj,
    ipftResultFilter,
    ipftAppearanceFilter,
    ipftAppearanceCountMap,
    selectedSpdMarchYear,
    spdMarchCountFilter,
    spdMarchCountMap,
    getSoldierKey,
  ]);

  // Sync default date inputs when switching Spd March year or dates update
  useEffect(() => {
    if (!selectedSpdMarchYear) return;
    setNewSpdDateInput(getDefaultDateForSpdMarchYear(selectedSpdMarchYear));
    setActiveQuickAddDate(null);
    setQuickAddSearch('');
  }, [selectedSpdMarchYear]);

  useEffect(() => {
    if (!isSpdMarchSelected || !selectedSpdMarchYear) return;
    const allDates = new Set<string>(customSpdDatesByYear[selectedSpdMarchYear] || []);
    spdMarchRecordsInYear.forEach((r) => {
      if (r.date) allDates.add(r.date.trim());
    });
    const sorted = Array.from(allDates).sort((a, b) => b.localeCompare(a));
    setZeroViewTargetDate((prev) =>
      prev && sorted.includes(prev)
        ? prev
        : sorted[0] || getDefaultDateForSpdMarchYear(selectedSpdMarchYear)
    );
  }, [isSpdMarchSelected, selectedSpdMarchYear, spdMarchRecordsInYear, customSpdDatesByYear]);

  // Date-wise grouping inside selected Spd March year (newest date first)
  const spdMarchDateGroups = useMemo(() => {
    if (!isSpdMarchSelected || !selectedSpdMarchYear) return [];

    const existingKeysByDate = new Map<string, Set<string>>();
    spdMarchRecordsInYear.forEach((rec) => {
      const d = (rec.date || '').trim() || `${selectedSpdMarchYear}-01-01`;
      if (!existingKeysByDate.has(d)) existingKeysByDate.set(d, new Set<string>());
      existingKeysByDate.get(d)!.add(getSoldierKey(rec));
    });

    const map = new Map<string, TrgRecord[]>();
    filteredRecords.forEach((rec) => {
      const d = (rec.date || '').trim() || `${selectedSpdMarchYear}-01-01`;
      if (!map.has(d)) map.set(d, []);
      map.get(d)!.push(rec);
    });

    const customDates = customSpdDatesByYear[selectedSpdMarchYear] || [];
    if (!hasActiveSpdMarchFilters) {
      customDates.forEach((d) => {
        if (d && !map.has(d)) {
          map.set(d, []);
        }
      });
    }

    if (
      activeQuickAddDate &&
      inferIpftYear({ date: activeQuickAddDate }) === selectedSpdMarchYear &&
      !map.has(activeQuickAddDate)
    ) {
      map.set(activeQuickAddDate, []);
    }

    return Array.from(map.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([date, recs]) => ({
        date,
        records: recs,
        existingSoldierKeys: existingKeysByDate.get(date) || new Set<string>(),
      }));
  }, [
    isSpdMarchSelected,
    selectedSpdMarchYear,
    spdMarchRecordsInYear,
    filteredRecords,
    customSpdDatesByYear,
    hasActiveSpdMarchFilters,
    activeQuickAddDate,
    getSoldierKey,
  ]);

  // Candidates for inline quick-add inside an expanded Spd March date group
  const quickAddCandidates = useMemo(() => {
    if (!activeQuickAddDate || !isSpdMarchSelected) return [];
    const activeGroup = spdMarchDateGroups.find((g) => g.date === activeQuickAddDate);
    const existingKeys = activeGroup?.existingSoldierKeys || new Set<string>();
    const q = quickAddSearch.toLowerCase().trim();

    const scoped = q
      ? personnelList
      : btyFilter === 'All'
      ? personnelList
      : personnelList.filter((p) => matchesBatteryFilter(p.battery, btyFilter));

    const filtered = q
      ? scoped.filter(
          (p) =>
            (p.name || '').toLowerCase().includes(q) ||
            (p.snkNo || '').toLowerCase().includes(q) ||
            (p.rk || '').toLowerCase().includes(q) ||
            (p.battery || '').toLowerCase().includes(q)
        )
      : scoped;

    const sorted = [...filtered].sort((a, b) => {
      const aKey = a.id ? `id:${a.id}` : `snk:${(a.snkNo || '').trim().toLowerCase()}`;
      const bKey = b.id ? `id:${b.id}` : `snk:${(b.snkNo || '').trim().toLowerCase()}`;
      const aExists = existingKeys.has(aKey) ? 1 : 0;
      const bExists = existingKeys.has(bKey) ? 1 : 0;
      if (aExists !== bExists) return aExists - bExists;
      return (a.name || '').localeCompare(b.name || '');
    });

    return sorted.map((p) => {
      const pKey = p.id ? `id:${p.id}` : `snk:${(p.snkNo || '').trim().toLowerCase()}`;
      return {
        person: p,
        pKey,
        alreadyInDate: existingKeys.has(pKey),
        yearCount: spdMarchCountMap.get(pKey) || 0,
      };
    });
  }, [
    activeQuickAddDate,
    isSpdMarchSelected,
    spdMarchDateGroups,
    quickAddSearch,
    personnelList,
    btyFilter,
    spdMarchCountMap,
  ]);

  // Filtered soldiers for the Soldier Add Modal search
  const modalFilteredPersonnel = useMemo(() => {
    if (!soldierModalSearch.trim()) return personnelList;
    const q = soldierModalSearch.toLowerCase().trim();
    return personnelList.filter(
      (p) =>
        (p.snkNo || '').toLowerCase().includes(q) ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.rk || '').toLowerCase().includes(q) ||
        (p.battery || '').toLowerCase().includes(q)
    );
  }, [personnelList, soldierModalSearch]);

  const hasActiveIpftFilters =
    ipftResultFilter !== 'All' ||
    ipftAppearanceFilter !== 'All' ||
    btyFilter !== 'All' ||
    searchQuery.trim() !== '';

  const resetIpftFilters = () => {
    setIpftResultFilter('All');
    setIpftAppearanceFilter('All');
    setBtyFilter('All');
    setSearchQuery('');
  };

  // ==================== LEFT TREE HANDLERS ====================
  const handleSelectSimpleModule = (mod: TrgModuleType) => {
    setSelectedModule(mod);
    setSelectedIpftYear(null);
    setSelectedIpftBiannual(null);
    setIpftBoardFilter('');
    setIpftResultFilter('All');
    setIpftAppearanceFilter('All');
    setSelectedRetYear(null);
    setRetResultFilter('All');
    setActiveRetQuickAddBoardKey(null);
    setRetQuickAddSearch('');
    setSelectedSpdMarchYear(null);
    setSpdMarchCountFilter('All');
    setSearchQuery('');
    setGradeFilter('All');
  };

  const handleSelectRetModule = () => {
    setSelectedModule('RET');
    setSelectedIpftYear(null);
    setSelectedIpftBiannual(null);
    setIpftBoardFilter('');
    setSelectedSpdMarchYear(null);
    setSpdMarchCountFilter('All');
    setSelectedRetYear((prevYr) => prevYr || (retStateByYear['2026'] ? '2026' : retYears[0]) || String(new Date().getFullYear()));
    setRetResultFilter('All');
    setBtyFilter('All');
    setRetNaBtyFilter('All');
    setRetNaSearch('');
    setIsEditingRetMatrix(false);
    setActiveRetQuickAddBoardKey(null);
    setRetQuickAddSearch('');
    setSearchQuery('');
  };

  const handleSelectRetYear = (year: string) => {
    setSelectedModule('RET');
    setSelectedRetYear(year);
    setRetResultFilter('All');
    setRetNaBtyFilter('All');
    setRetNaSearch('');
    setIsEditingRetMatrix(false);
    setEditingRetNaId(null);
    setActiveRetQuickAddBoardKey(null);
    setRetQuickAddSearch('');
    setSearchQuery('');
  };

  // ==================== OFFICIAL RET STATE SHEET HANDLERS ====================
  const persistRetYearState = async (nextYearState: RetYearStateSnapshot, notifyMsg?: string) => {
    const yr = nextYearState.year;
    const updatedMap: Record<string, RetYearStateSnapshot> = {
      ...retStateByYear,
      [yr]: {
        ...nextYearState,
        updatedAt: new Date().toISOString(),
      },
    };
    setRetStateByYear(updatedMap);
    setIsSaving(true);
    try {
      const res = await saveRetStateToSupabase(updatedMap);
      if (!res.success) {
        showNotification(`RET স্টেট সংরক্ষণ ব্যর্থ: ${res.error || 'Supabase error'}`);
        return false;
      }
      if (notifyMsg) showNotification(notifyMsg);
      return true;
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEditRetMatrix = () => {
    setDraftRetRows(activeRetState.rows.map((r) => ({ ...r })));
    setDraftRetDate(activeRetState.date || `${activeRetState.year}-12-07`);
    setIsEditingRetMatrix(true);
  };

  const handleUpdateDraftRetCell = (
    battery: RetBatteryKey,
    field: keyof Omit<RetBatteryRow, 'battery'>,
    value: string
  ) => {
    setDraftRetRows((prev) =>
      prev.map((row) => {
        if (row.battery !== battery) return row;
        if (field === 'rmk') {
          return { ...row, rmk: value };
        }
        const parsed = Math.max(0, parseInt(value || '0', 10) || 0);
        return { ...row, [field]: parsed };
      })
    );
  };

  const handleSaveRetMatrix = async () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন সংরক্ষণ অনুমোদিত নয়।');
      return;
    }
    const ok = await persistRetYearState(
      {
        ...activeRetState,
        date: draftRetDate || activeRetState.date,
        rows: draftRetRows,
      },
      `RET STATE–${activeRetState.year} (${formatRetDateDDMMYYYY(draftRetDate)}) সংরক্ষণ হয়েছে।`
    );
    if (ok) setIsEditingRetMatrix(false);
  };

  const handleSyncRetMatrixFromLiveDb = async () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    const syncedRows = buildRetRowsFromLiveDatabase(
      personnelList,
      activeRetState.rows,
      retRecordsInYear,
      activeRetState.over45SnkNos || []
    );
    if (isEditingRetMatrix) {
      setDraftRetRows(syncedRows);
      showNotification('Live Personnel ও RET বোর্ড থেকে সংখ্যা গণনা হয়েছে — সংরক্ষণ করুন।');
      return;
    }
    await persistRetYearState(
      {
        ...activeRetState,
        rows: syncedRows,
      },
      `Live ডাটাবেজ থেকে RET STATE–${activeRetState.year} আপডেট হয়েছে।`
    );
  };

  const handleSelectRetMatrixCell = (
    battery: RetBatteryKey | 'All',
    column: RetMatrixColumnKey
  ) => {
    if (isEditingRetMatrix) return;
    setSelectedRetMatrixCell({ battery, column });
    if (column === 'notAtnd') {
      setRetNaBtyFilter(battery);
    }
    setIsRetQuickTagOpen(false);
    setRetQuickTagSearch('');
    setTimeout(() => {
      retNominalSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  };

  const handleToggleRetCategoryTag = async (
    field: 'over45SnkNos' | 'failedSnkNos',
    snkOrId: string,
    labelName: string,
    mode: 'add' | 'remove'
  ) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    const clean = snkOrId.trim();
    if (!clean) return;
    const prevList = activeRetState[field] || [];
    const nextList =
      mode === 'add'
        ? Array.from(new Set([...prevList, clean]))
        : prevList.filter((item) => item.trim().toLowerCase() !== clean.toLowerCase());
    const catName = field === 'over45SnkNos' ? '45-OVER' : 'FAILED';
    await persistRetYearState(
      {
        ...activeRetState,
        [field]: nextList,
      },
      mode === 'add'
        ? `${labelName} → ${catName} তালিকায় যুক্ত হয়েছে।`
        : `${labelName} → ${catName} তালিকা থেকে বাদ দেওয়া হয়েছে।`
    );
  };

  const handleRetStateDateChange = async (newDate: string) => {
    if (!newDate) return;
    if (isEditingRetMatrix) {
      setDraftRetDate(newDate);
      return;
    }
    if (isGuest) return;
    await persistRetYearState(
      {
        ...activeRetState,
        date: newDate,
      },
      `RET তারিখ ${formatRetDateDDMMYYYY(newDate)} সংরক্ষণ হয়েছে।`
    );
  };

  const handleOpenAddRetNaModal = () => {
    setRetNaSoldierSearch('');
    setRetNaFormSnkNo('');
    setRetNaFormPersonnelId('');
    setRetNaFormRankTradeBn('');
    setRetNaFormNameBn('');
    setRetNaFormBattery(retNaBtyFilter !== 'All' ? retNaBtyFilter : 'P Bty');
    setRetNaFormLocationBn('হাজির');
    setRetNaFormRemarksBn('');
    setRetNaFormIsBold(false);
    setIsRetNaModalOpen(true);
  };

  const handlePickPersonnelForRetNa = (p: Personnel) => {
    const normBty = (normalizeBattery(p.battery) || 'P Bty') as RetBatteryKey;
    const validBty: RetBatteryKey = RET_BATTERY_ORDER.includes(normBty) ? normBty : 'HQ Bty';
    const locBn = inferRetBanglaLocation(p);
    setRetNaFormPersonnelId(p.id);
    setRetNaFormSnkNo(p.snkNo);
    setRetNaFormRankTradeBn(buildRetBanglaRankTrade(p.rk, p.trade));
    setRetNaFormNameBn(p.name);
    setRetNaFormBattery(validBty);
    setRetNaFormLocationBn(locBn);
    setRetNaFormIsBold(locBn !== 'হাজির');
  };

  const handleSaveNewRetNa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে অনুমোদিত নয়।');
      return;
    }
    if (!retNaFormRankTradeBn.trim() || !retNaFormNameBn.trim()) {
      showNotification('পদবী ও নাম লিখুন!');
      return;
    }
    const maxOrder = activeRetState.nonAttended.reduce(
      (m, item) => Math.max(m, item.serialOrder || 0),
      0
    );
    const newEntry: RetNonAttendedEntry = {
      id: `ret-na-${activeRetState.year}-${Date.now()}`,
      serialOrder: maxOrder + 1,
      personnelId: retNaFormPersonnelId || undefined,
      snkNo: retNaFormSnkNo || undefined,
      rankTradeBn: retNaFormRankTradeBn.trim(),
      nameBn: retNaFormNameBn.trim(),
      battery: retNaFormBattery,
      locationBn: retNaFormLocationBn.trim() || 'হাজির',
      remarksBn: retNaFormRemarksBn.trim(),
      isBold: retNaFormIsBold,
    };
    const ok = await persistRetYearState(
      {
        ...activeRetState,
        nonAttended: [...activeRetState.nonAttended, newEntry],
      },
      `"${newEntry.nameBn}" অনুপস্থিত তালিকায় যুক্ত হয়েছে।`
    );
    if (ok) setIsRetNaModalOpen(false);
  };

  const handleStartInlineEditRetNa = (entry: RetNonAttendedEntry) => {
    setEditingRetNaId(entry.id);
    setInlineRetNaRankTrade(entry.rankTradeBn);
    setInlineRetNaName(entry.nameBn);
    setInlineRetNaBattery(entry.battery);
    setInlineRetNaLocation(entry.locationBn);
    setInlineRetNaRemarks(entry.remarksBn || '');
    setInlineRetNaBold(Boolean(entry.isBold));
  };

  const handleSaveInlineRetNa = async (entryId: string) => {
    if (isGuest) return;
    const nextList = activeRetState.nonAttended.map((item) =>
      item.id === entryId
        ? {
            ...item,
            rankTradeBn: inlineRetNaRankTrade.trim() || item.rankTradeBn,
            nameBn: inlineRetNaName.trim() || item.nameBn,
            battery: inlineRetNaBattery,
            locationBn: inlineRetNaLocation.trim() || 'হাজির',
            remarksBn: inlineRetNaRemarks.trim(),
            isBold: inlineRetNaBold,
          }
        : item
    );
    const ok = await persistRetYearState(
      {
        ...activeRetState,
        nonAttended: nextList,
      },
      'তথ্য আপডেট করা হয়েছে।'
    );
    if (ok) setEditingRetNaId(null);
  };

  const handleDeleteRetNaEntry = async (entry: RetNonAttendedEntry) => {
    if (isGuest) return;
    const nextList = activeRetState.nonAttended
      .filter((item) => item.id !== entry.id)
      .map((item, idx) => ({ ...item, serialOrder: idx + 1 }));
    await persistRetYearState(
      {
        ...activeRetState,
        nonAttended: nextList,
      },
      `"${entry.nameBn}" তালিকা থেকে বাদ দেওয়া হয়েছে।`
    );
  };

  const handleMarkRetNaAttended = async (
    entry: RetNonAttendedEntry,
    result: IpftResultType
  ) => {
    if (isGuest) return;
    const nextList = activeRetState.nonAttended
      .filter((item) => item.id !== entry.id)
      .map((item, idx) => ({ ...item, serialOrder: idx + 1 }));
    const nextRows = activeRetState.rows.map((row) => {
      if (row.battery !== entry.battery) return row;
      return result === 'Passed'
        ? { ...row, passed: (Number(row.passed) || 0) + 1 }
        : { ...row, failed: (Number(row.failed) || 0) + 1 };
    });
    const ok = await persistRetYearState(
      {
        ...activeRetState,
        rows: nextRows,
        nonAttended: nextList,
      },
      `${entry.nameBn} → ${result} হিসেবে আপডেট হয়েছে (NOT ATND -1, ${result.toUpperCase()} +1)।`
    );
    if (ok && entry.snkNo) {
      const person = findPerson(entry.snkNo, entry.personnelId);
      if (person && retBoardsInSelectedYear[0]) {
        const already = retRecordsInYear.some(
          (r) => getSoldierKey(r) === (person.id ? `id:${person.id}` : `snk:${person.snkNo.toLowerCase()}`)
        );
        if (!already) {
          await handleQuickAddSoldierToRetBoard(person, retBoardsInSelectedYear[0], result);
        }
      }
    }
  };

  const handleSelectSpdMarchModule = (modId: TrgModuleType) => {
    setSelectedModule(modId);
    setSelectedIpftYear(null);
    setSelectedIpftBiannual(null);
    setIpftBoardFilter('');
    setSelectedRetYear(null);
    setRetResultFilter('All');
    setActiveRetQuickAddBoardKey(null);
    const defaultYr =
      isSpdMarchModule(modId) && spdMarchStateByYear['2026']
        ? '2026'
        : spdMarchYears[0] || String(new Date().getFullYear());
    setSelectedSpdMarchYear((prevYr) => prevYr || defaultYr);
    if (!isGrenFiringModule(modId)) {
      setSpdMarchViewMode('state');
    }
    setSelectedSpdMarchMatrixCell(null);
    setSpdMarchNaBtyFilter('All');
    setSpdMarchNaSearch('');
    setSpdMarchCatSearch('');
    setIsEditingSpdMarchMatrix(false);
    setEditingSpdMarchNaId(null);
    setSpdMarchCountFilter('All');
    setBtyFilter('All');
    setActiveQuickAddDate(null);
    setQuickAddSearch('');
    setSearchQuery('');
  };

  const handleSelectSpdMarchYear = (modId: TrgModuleType, year: string) => {
    setSelectedModule(modId);
    setSelectedIpftYear(null);
    setSelectedIpftBiannual(null);
    setIpftBoardFilter('');
    setSelectedRetYear(null);
    setSelectedSpdMarchYear(year);
    setSelectedSpdMarchMatrixCell(null);
    setSpdMarchNaBtyFilter('All');
    setSpdMarchNaSearch('');
    setSpdMarchCatSearch('');
    setIsEditingSpdMarchMatrix(false);
    setEditingSpdMarchNaId(null);
    setSpdMarchCountFilter('All');
    setSearchQuery('');
  };

  // ==================== OFFICIAL SPEED MARCH STATE HANDLERS ====================
  const persistSpdMarchYearState = async (
    nextState: SpdMarchYearStateSnapshot,
    notifyMsg?: string
  ) => {
    const yr = nextState.year;
    const updatedMap: Record<string, SpdMarchYearStateSnapshot> = {
      ...spdMarchStateByYear,
      [yr]: {
        ...nextState,
        updatedAt: new Date().toISOString(),
      },
    };
    setSpdMarchStateByYear(updatedMap);
    setIsSaving(true);
    try {
      const res = await saveSpdMarchStateToSupabase(updatedMap);
      if (!res.success) {
        showNotification(`Spd March স্টেট সংরক্ষণ ব্যর্থ: ${res.error || 'Supabase error'}`);
        return false;
      }
      if (notifyMsg) showNotification(notifyMsg);
      return true;
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEditSpdMarchMatrix = () => {
    setDraftSpdMarchRows(activeSpdMarchState.rows.map((r) => ({ ...r })));
    setDraftSpdMarchDate(activeSpdMarchState.date || `${activeSpdMarchState.year}-09-14`);
    setIsEditingSpdMarchMatrix(true);
  };

  const handleUpdateDraftSpdMarchCell = (
    battery: SpdMarchBatteryKey,
    field: keyof Omit<SpdMarchBatteryRow, 'battery'>,
    value: string
  ) => {
    setDraftSpdMarchRows((prev) =>
      prev.map((row) => {
        if (row.battery !== battery) return row;
        if (field === 'rmk') return { ...row, rmk: value };
        const parsed = Math.max(0, parseInt(value || '0', 10) || 0);
        return { ...row, [field]: parsed };
      })
    );
  };

  const handleSaveSpdMarchMatrix = async () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন সংরক্ষণ অনুমোদিত নয়।');
      return;
    }
    const ok = await persistSpdMarchYearState(
      {
        ...activeSpdMarchState,
        date: draftSpdMarchDate || activeSpdMarchState.date,
        rows: draftSpdMarchRows,
      },
      `${activeSpdMarchState.title} (${formatSpdStateDateDDMMYYYY(draftSpdMarchDate)}) সংরক্ষণ হয়েছে।`
    );
    if (ok) setIsEditingSpdMarchMatrix(false);
  };

  const handleSyncSpdMarchMatrixFromLiveDb = async () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    const syncedRows = buildSpdMarchRowsFromLiveDatabase(
      personnelList,
      activeSpdMarchState.rows,
      spdMarchRecordsInYear,
      activeSpdMarchState.nonAttended,
      activeSpdMarchState.catCSnkNos || [],
      activeSpdMarchState.exemptedSnkNos || [],
      activeSpdMarchState.over45SnkNos || []
    );
    if (isEditingSpdMarchMatrix) {
      setDraftSpdMarchRows(syncedRows);
      showNotification('Live Personnel ও তারিখ-ভিত্তিক রেকর্ড থেকে সংখ্যা গণনা হয়েছে — সংরক্ষণ করুন।');
      return;
    }
    await persistSpdMarchYearState(
      {
        ...activeSpdMarchState,
        rows: syncedRows,
      },
      `Live ডাটাবেজ থেকে ${activeSpdMarchState.title} আপডেট হয়েছে।`
    );
  };

  const handleSpdMarchStateDateChange = async (newDate: string) => {
    if (!newDate) return;
    if (isEditingSpdMarchMatrix) {
      setDraftSpdMarchDate(newDate);
      return;
    }
    if (isGuest) return;
    await persistSpdMarchYearState(
      {
        ...activeSpdMarchState,
        date: newDate,
      },
      `Speed March তারিখ ${formatSpdStateDateDDMMYYYY(newDate)} সংরক্ষণ হয়েছে।`
    );
  };

  const handleSelectSpdMarchMatrixCell = (
    battery: SpdMarchBatteryKey | 'All',
    column: SpdMarchMatrixColumnKey
  ) => {
    if (isEditingSpdMarchMatrix) return;
    setSelectedSpdMarchMatrixCell({ battery, column });
    if (column === 'notAtnd') {
      setSpdMarchNaBtyFilter(battery);
    }
    setIsSpdMarchQuickTagOpen(false);
    setSpdMarchQuickTagSearch('');
    setTimeout(() => {
      spdMarchNominalSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  };

  const handleToggleSpdMarchCategoryTag = async (
    field: 'catCSnkNos' | 'exemptedSnkNos' | 'over45SnkNos',
    snkOrId: string,
    labelName: string,
    mode: 'add' | 'remove'
  ) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    const clean = snkOrId.trim();
    if (!clean) return;
    const prevList = activeSpdMarchState[field] || [];
    const nextList =
      mode === 'add'
        ? Array.from(new Set([...prevList, clean]))
        : prevList.filter((item) => item.trim().toLowerCase() !== clean.toLowerCase());
    const catName =
      field === 'catCSnkNos'
        ? 'CAT-C'
        : field === 'exemptedSnkNos'
        ? 'EXEMPTED'
        : '45-OVER';
    await persistSpdMarchYearState(
      {
        ...activeSpdMarchState,
        [field]: nextList,
      },
      mode === 'add'
        ? `${labelName} → ${catName} তালিকায় যুক্ত হয়েছে।`
        : `${labelName} → ${catName} তালিকা থেকে বাদ দেওয়া হয়েছে।`
    );
  };

  const handleOpenAddSpdMarchNaModal = () => {
    setSpdMarchNaSoldierSearch('');
    setSpdMarchNaFormSnkNo('');
    setSpdMarchNaFormPersonnelId('');
    setSpdMarchNaFormRankTradeBn('');
    setSpdMarchNaFormNameBn('');
    setSpdMarchNaFormBattery(spdMarchNaBtyFilter !== 'All' ? spdMarchNaBtyFilter : 'P Bty');
    setSpdMarchNaFormReasonBn('');
    setSpdMarchNaFormLocationBn('হাজির');
    setSpdMarchNaFormRemarksBn('');
    setIsSpdMarchNaModalOpen(true);
  };

  const handlePickPersonnelForSpdMarchNa = (p: Personnel) => {
    const normBty = (normalizeBattery(p.battery) || 'P Bty') as SpdMarchBatteryKey;
    const validBty: SpdMarchBatteryKey = SPD_MARCH_BATTERY_ORDER.includes(normBty)
      ? normBty
      : 'HQ Bty';
    setSpdMarchNaFormPersonnelId(p.id);
    setSpdMarchNaFormSnkNo(p.snkNo);
    setSpdMarchNaFormRankTradeBn(buildRetBanglaRankTrade(p.rk, p.trade));
    setSpdMarchNaFormNameBn(p.name);
    setSpdMarchNaFormBattery(validBty);
    setSpdMarchNaFormLocationBn(inferRetBanglaLocation(p));
  };

  const handleSaveNewSpdMarchNa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) return;
    if (!spdMarchNaFormRankTradeBn.trim() || !spdMarchNaFormNameBn.trim()) {
      showNotification('পদবী ও নাম লিখুন!');
      return;
    }
    const maxOrder = activeSpdMarchState.nonAttended.reduce(
      (m, item) => Math.max(m, item.serialOrder || 0),
      0
    );
    const newEntry: SpdMarchNonAttendedEntry = {
      id: `spd-na-${activeSpdMarchState.year}-${Date.now()}`,
      serialOrder: maxOrder + 1,
      personnelId: spdMarchNaFormPersonnelId || undefined,
      snkNo: spdMarchNaFormSnkNo || undefined,
      rankTradeBn: spdMarchNaFormRankTradeBn.trim(),
      nameBn: spdMarchNaFormNameBn.trim(),
      battery: spdMarchNaFormBattery,
      reasonBn: spdMarchNaFormReasonBn.trim(),
      locationBn: spdMarchNaFormLocationBn.trim() || 'হাজির',
      remarksBn: spdMarchNaFormRemarksBn.trim(),
      isBold: false,
    };
    const nextRows = activeSpdMarchState.rows.map((row) =>
      row.battery === newEntry.battery
        ? { ...row, atnd: Math.max(0, (Number(row.atnd) || 0) - 1) }
        : row
    );
    const ok = await persistSpdMarchYearState(
      {
        ...activeSpdMarchState,
        rows: nextRows,
        nonAttended: [...activeSpdMarchState.nonAttended, newEntry],
      },
      `"${newEntry.nameBn}" স্প্রীড মার্চ অনুপস্থিত তালিকায় যুক্ত হয়েছে।`
    );
    if (ok) setIsSpdMarchNaModalOpen(false);
  };

  const handleStartInlineEditSpdMarchNa = (entry: SpdMarchNonAttendedEntry) => {
    setEditingSpdMarchNaId(entry.id);
    setInlineSpdMarchNaRankTrade(entry.rankTradeBn);
    setInlineSpdMarchNaName(entry.nameBn);
    setInlineSpdMarchNaBattery(entry.battery);
    setInlineSpdMarchNaReason(entry.reasonBn || '');
    setInlineSpdMarchNaLocation(entry.locationBn || 'হাজির');
    setInlineSpdMarchNaRemarks(entry.remarksBn || '');
  };

  const handleSaveInlineSpdMarchNa = async (entryId: string) => {
    if (isGuest) return;
    const nextList = activeSpdMarchState.nonAttended.map((item) =>
      item.id === entryId
        ? {
            ...item,
            rankTradeBn: inlineSpdMarchNaRankTrade.trim() || item.rankTradeBn,
            nameBn: inlineSpdMarchNaName.trim() || item.nameBn,
            battery: inlineSpdMarchNaBattery,
            reasonBn: inlineSpdMarchNaReason.trim(),
            locationBn: inlineSpdMarchNaLocation.trim() || 'হাজির',
            remarksBn: inlineSpdMarchNaRemarks.trim(),
          }
        : item
    );
    const ok = await persistSpdMarchYearState(
      {
        ...activeSpdMarchState,
        nonAttended: nextList,
      },
      'তথ্য আপডেট হয়েছে।'
    );
    if (ok) setEditingSpdMarchNaId(null);
  };

  const handleDeleteSpdMarchNaEntry = async (entry: SpdMarchNonAttendedEntry) => {
    if (isGuest) return;
    const nextList = activeSpdMarchState.nonAttended
      .filter((item) => item.id !== entry.id)
      .map((item, idx) => ({ ...item, serialOrder: idx + 1 }));
    await persistSpdMarchYearState(
      {
        ...activeSpdMarchState,
        nonAttended: nextList,
      },
      `"${entry.nameBn}" তালিকা থেকে বাদ দেওয়া হয়েছে।`
    );
  };

  const handleMarkSpdMarchNaAttended = async (entry: SpdMarchNonAttendedEntry) => {
    if (isGuest) return;
    const nextNaList = activeSpdMarchState.nonAttended
      .filter((item) => item.id !== entry.id)
      .map((item, idx) => ({ ...item, serialOrder: idx + 1 }));
    const nextRows = activeSpdMarchState.rows.map((row) =>
      row.battery === entry.battery
        ? { ...row, atnd: (Number(row.atnd) || 0) + 1 }
        : row
    );
    await persistSpdMarchYearState(
      {
        ...activeSpdMarchState,
        rows: nextRows,
        nonAttended: nextNaList,
      },
      `${entry.nameBn} → স্প্রীড মার্চে অংশগ্রহণকারী (ATND +1) হিসেবে আপডেট হয়েছে।`
    );
  };

  const handleSelectIpftModule = () => {
    setSelectedModule('IPFT');
    setSelectedIpftYear(null);
    setSelectedIpftBiannual(null);
    setIpftBoardFilter('');
    setIpftResultFilter('All');
    setIpftAppearanceFilter('All');
    setSelectedRetYear(null);
    setRetResultFilter('All');
    setActiveRetQuickAddBoardKey(null);
    setSelectedSpdMarchYear(null);
    setSpdMarchCountFilter('All');
    setBtyFilter('All');
    setSearchQuery('');
  };

  const handleSelectIpftYear = (year: string) => {
    setSelectedModule('IPFT');
    setSelectedIpftYear(year);
    setSelectedIpftBiannual(null);
    setIpftBoardFilter('');
    setIpftResultFilter('All');
    setIpftAppearanceFilter('All');
    setSearchQuery('');
  };

  const handleSelectIpftBiannual = (year: string, biannual: TrgBiannualType) => {
    setSelectedModule('IPFT');
    setSelectedIpftYear(year);
    setSelectedIpftBiannual(biannual);
    setIpftBoardFilter('');
    setIpftResultFilter('All');
    setIpftAppearanceFilter('All');
    setSelectedIpftMatrixCell(null);
    setIpftFailedBtyFilter('All');
    setIpftNaBtyFilter('All');
    setIpftFailedSearch('');
    setIpftNaSearch('');
    setIsEditingIpftMatrix(false);
    setSearchQuery('');
  };

  // ==================== OFFICIAL IPFT STATE SHEET HANDLERS ====================
  const persistIpftBiannualState = async (
    nextState: IpftBiannualStateSnapshot,
    notifyMsg?: string
  ) => {
    const key = nextState.key;
    const updatedMap: Record<string, IpftBiannualStateSnapshot> = {
      ...ipftStateByKey,
      [key]: {
        ...nextState,
        updatedAt: new Date().toISOString(),
      },
    };
    setIpftStateByKey(updatedMap);
    setIsSaving(true);
    try {
      const res = await saveIpftStateToSupabase(updatedMap);
      if (!res.success) {
        showNotification(`IPFT স্টেট সংরক্ষণ ব্যর্থ: ${res.error || 'Supabase error'}`);
        return false;
      }
      if (notifyMsg) showNotification(notifyMsg);
      return true;
    } finally {
      setIsSaving(false);
    }
  };

  const handleStartEditIpftMatrix = () => {
    setDraftIpftRows(activeIpftState.rows.map((r) => ({ ...r })));
    setDraftIpftDate(activeIpftState.date || `${activeIpftState.year}-12-07`);
    setIsEditingIpftMatrix(true);
  };

  const handleUpdateDraftIpftCell = (
    battery: IpftBatteryKey,
    field: keyof Omit<IpftBatteryRow, 'battery'>,
    value: string
  ) => {
    setDraftIpftRows((prev) =>
      prev.map((row) => {
        if (row.battery !== battery) return row;
        if (field === 'rmk') return { ...row, rmk: value };
        const parsed = Math.max(0, parseInt(value || '0', 10) || 0);
        return { ...row, [field]: parsed };
      })
    );
  };

  const handleSaveIpftMatrix = async () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন সংরক্ষণ অনুমোদিত নয়।');
      return;
    }
    const ok = await persistIpftBiannualState(
      {
        ...activeIpftState,
        date: draftIpftDate || activeIpftState.date,
        rows: draftIpftRows,
      },
      `${activeIpftState.title} (${formatIpftDateDDMMYYYY(draftIpftDate)}) সংরক্ষণ হয়েছে।`
    );
    if (ok) setIsEditingIpftMatrix(false);
  };

  const handleSyncIpftMatrixFromLiveDb = async () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    const syncedRows = buildIpftRowsFromLiveDatabase(
      personnelList,
      activeIpftState.rows,
      ipftRecordsInBiannual,
      activeIpftState.nonAttended,
      activeIpftState.failedList,
      activeIpftState.catCSnkNos || [],
      activeIpftState.over45SnkNos || []
    );
    if (isEditingIpftMatrix) {
      setDraftIpftRows(syncedRows);
      showNotification('Live Personnel ও IPFT বোর্ড থেকে সংখ্যা গণনা হয়েছে — সংরক্ষণ করুন।');
      return;
    }
    await persistIpftBiannualState(
      {
        ...activeIpftState,
        rows: syncedRows,
      },
      `Live ডাটাবেজ থেকে ${activeIpftState.title} আপডেট হয়েছে।`
    );
  };

  const handleIpftStateDateChange = async (newDate: string) => {
    if (!newDate) return;
    if (isEditingIpftMatrix) {
      setDraftIpftDate(newDate);
      return;
    }
    if (isGuest) return;
    await persistIpftBiannualState(
      {
        ...activeIpftState,
        date: newDate,
      },
      `IPFT তারিখ ${formatIpftDateDDMMYYYY(newDate)} সংরক্ষণ হয়েছে।`
    );
  };

  const handleSelectIpftMatrixCell = (
    battery: IpftBatteryKey | 'All',
    column: IpftMatrixColumnKey
  ) => {
    if (isEditingIpftMatrix) return;
    setSelectedIpftMatrixCell({ battery, column });
    if (column === 'failed') {
      setIpftFailedBtyFilter(battery);
    } else if (column === 'notAtnd') {
      setIpftNaBtyFilter(battery);
    }
    setIsIpftQuickTagOpen(false);
    setIpftQuickTagSearch('');
    setTimeout(() => {
      ipftNominalSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }, 30);
  };

  const handleToggleIpftCategoryTag = async (
    field: 'catCSnkNos' | 'over45SnkNos',
    snkOrId: string,
    labelName: string,
    mode: 'add' | 'remove'
  ) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    const clean = snkOrId.trim();
    if (!clean) return;
    const prevList = activeIpftState[field] || [];
    const nextList =
      mode === 'add'
        ? Array.from(new Set([...prevList, clean]))
        : prevList.filter((item) => item.trim().toLowerCase() !== clean.toLowerCase());
    const catName = field === 'catCSnkNos' ? 'CAT-C' : '45-OVER';
    await persistIpftBiannualState(
      {
        ...activeIpftState,
        [field]: nextList,
      },
      mode === 'add'
        ? `${labelName} → ${catName} তালিকায় যুক্ত হয়েছে।`
        : `${labelName} → ${catName} তালিকা থেকে বাদ দেওয়া হয়েছে।`
    );
  };

  // Failed List Handlers
  const handleOpenAddIpftFailedModal = () => {
    setIpftFailSearch('');
    setIpftFailFormSnkNo('');
    setIpftFailFormPersonnelId('');
    setIpftFailFormRankTradeBn('');
    setIpftFailFormNameBn('');
    setIpftFailFormBattery(ipftFailedBtyFilter !== 'All' ? ipftFailedBtyFilter : 'P Bty');
    setIpftFailFormAttemptsBn('৩ বার');
    setIpftFailFormSubjectsBn('');
    setIpftFailFormMedicalBn('');
    setIpftFailFormRemarksBn('');
    setIsIpftFailedModalOpen(true);
  };

  const handlePickPersonnelForIpftFail = (p: Personnel) => {
    const normBty = (normalizeBattery(p.battery) || 'P Bty') as IpftBatteryKey;
    const validBty: IpftBatteryKey = IPFT_BATTERY_ORDER.includes(normBty) ? normBty : 'HQ Bty';
    setIpftFailFormPersonnelId(p.id);
    setIpftFailFormSnkNo(p.snkNo);
    setIpftFailFormRankTradeBn(buildRetBanglaRankTrade(p.rk, p.trade));
    setIpftFailFormNameBn(p.name);
    setIpftFailFormBattery(validBty);
  };

  const handleSaveNewIpftFail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) return;
    if (!ipftFailFormRankTradeBn.trim() || !ipftFailFormNameBn.trim()) {
      showNotification('পদবী ও নাম লিখুন!');
      return;
    }
    const maxOrder = activeIpftState.failedList.reduce(
      (m, item) => Math.max(m, item.serialOrder || 0),
      0
    );
    const newEntry: IpftFailedEntry = {
      id: `ipft-fail-${activeIpftState.year}-${Date.now()}`,
      serialOrder: maxOrder + 1,
      personnelId: ipftFailFormPersonnelId || undefined,
      snkNo: ipftFailFormSnkNo || undefined,
      rankTradeBn: ipftFailFormRankTradeBn.trim(),
      nameBn: ipftFailFormNameBn.trim(),
      battery: ipftFailFormBattery,
      attemptsBn: ipftFailFormAttemptsBn.trim() || '৩ বার',
      failedSubjectsBn: ipftFailFormSubjectsBn.trim(),
      medicalReasonBn: ipftFailFormMedicalBn.trim(),
      remarksBn: ipftFailFormRemarksBn.trim(),
      isBold: false,
    };
    const ok = await persistIpftBiannualState(
      {
        ...activeIpftState,
        failedList: [...activeIpftState.failedList, newEntry],
      },
      `"${newEntry.nameBn}" ফেল তালিকায় যুক্ত হয়েছে।`
    );
    if (ok) setIsIpftFailedModalOpen(false);
  };

  const handleStartInlineEditIpftFail = (entry: IpftFailedEntry) => {
    setEditingIpftFailedId(entry.id);
    setInlineIpftFailRankTrade(entry.rankTradeBn);
    setInlineIpftFailName(entry.nameBn);
    setInlineIpftFailBattery(entry.battery);
    setInlineIpftFailAttempts(entry.attemptsBn || '৩ বার');
    setInlineIpftFailSubjects(entry.failedSubjectsBn || '');
    setInlineIpftFailMedical(entry.medicalReasonBn || '');
    setInlineIpftFailRemarks(entry.remarksBn || '');
  };

  const handleSaveInlineIpftFail = async (entryId: string) => {
    if (isGuest) return;
    const nextList = activeIpftState.failedList.map((item) =>
      item.id === entryId
        ? {
            ...item,
            rankTradeBn: inlineIpftFailRankTrade.trim() || item.rankTradeBn,
            nameBn: inlineIpftFailName.trim() || item.nameBn,
            battery: inlineIpftFailBattery,
            attemptsBn: inlineIpftFailAttempts.trim() || '৩ বার',
            failedSubjectsBn: inlineIpftFailSubjects.trim(),
            medicalReasonBn: inlineIpftFailMedical.trim(),
            remarksBn: inlineIpftFailRemarks.trim(),
          }
        : item
    );
    const ok = await persistIpftBiannualState(
      {
        ...activeIpftState,
        failedList: nextList,
      },
      'ফেল তালিকা আপডেট হয়েছে।'
    );
    if (ok) setEditingIpftFailedId(null);
  };

  const handleDeleteIpftFailEntry = async (entry: IpftFailedEntry) => {
    if (isGuest) return;
    const nextList = activeIpftState.failedList
      .filter((item) => item.id !== entry.id)
      .map((item, idx) => ({ ...item, serialOrder: idx + 1 }));
    await persistIpftBiannualState(
      {
        ...activeIpftState,
        failedList: nextList,
      },
      `"${entry.nameBn}" ফেল তালিকা থেকে বাদ দেওয়া হয়েছে।`
    );
  };

  const handlePromoteIpftFailToPassed = async (entry: IpftFailedEntry) => {
    if (isGuest) return;
    const nextList = activeIpftState.failedList
      .filter((item) => item.id !== entry.id)
      .map((item, idx) => ({ ...item, serialOrder: idx + 1 }));
    const nextRows = activeIpftState.rows.map((row) => {
      if (row.battery !== entry.battery) return row;
      return {
        ...row,
        failed: Math.max(0, (Number(row.failed) || 0) - 1),
        passed: (Number(row.passed) || 0) + 1,
      };
    });
    await persistIpftBiannualState(
      {
        ...activeIpftState,
        rows: nextRows,
        failedList: nextList,
      },
      `${entry.nameBn} → উত্তীর্ণ (PASSED) হিসেবে আপডেট হয়েছে।`
    );
  };

  // Not Attended List Handlers
  const handleOpenAddIpftNaModal = () => {
    setIpftNaSoldierSearch('');
    setIpftNaFormSnkNo('');
    setIpftNaFormPersonnelId('');
    setIpftNaFormRankTradeBn('');
    setIpftNaFormNameBn('');
    setIpftNaFormBattery(ipftNaBtyFilter !== 'All' ? ipftNaBtyFilter : 'P Bty');
    setIpftNaFormRemarksBn('হাজির');
    setIsIpftNaModalOpen(true);
  };

  const handlePickPersonnelForIpftNa = (p: Personnel) => {
    const normBty = (normalizeBattery(p.battery) || 'P Bty') as IpftBatteryKey;
    const validBty: IpftBatteryKey = IPFT_BATTERY_ORDER.includes(normBty) ? normBty : 'HQ Bty';
    setIpftNaFormPersonnelId(p.id);
    setIpftNaFormSnkNo(p.snkNo);
    setIpftNaFormRankTradeBn(buildRetBanglaRankTrade(p.rk, p.trade));
    setIpftNaFormNameBn(p.name);
    setIpftNaFormBattery(validBty);
    setIpftNaFormRemarksBn(inferRetBanglaLocation(p));
  };

  const handleSaveNewIpftNa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) return;
    if (!ipftNaFormRankTradeBn.trim() || !ipftNaFormNameBn.trim()) {
      showNotification('পদবী ও নাম লিখুন!');
      return;
    }
    const maxOrder = activeIpftState.nonAttended.reduce(
      (m, item) => Math.max(m, item.serialOrder || 0),
      0
    );
    const newEntry: IpftNonAttendedEntry = {
      id: `ipft-na-${activeIpftState.year}-${Date.now()}`,
      serialOrder: maxOrder + 1,
      personnelId: ipftNaFormPersonnelId || undefined,
      snkNo: ipftNaFormSnkNo || undefined,
      rankTradeBn: ipftNaFormRankTradeBn.trim(),
      nameBn: ipftNaFormNameBn.trim(),
      battery: ipftNaFormBattery,
      remarksBn: ipftNaFormRemarksBn.trim() || 'হাজির',
      isBold: false,
    };
    const ok = await persistIpftBiannualState(
      {
        ...activeIpftState,
        nonAttended: [...activeIpftState.nonAttended, newEntry],
      },
      `"${newEntry.nameBn}" অনুপস্থিত তালিকায় যুক্ত হয়েছে।`
    );
    if (ok) setIsIpftNaModalOpen(false);
  };

  const handleStartInlineEditIpftNa = (entry: IpftNonAttendedEntry) => {
    setEditingIpftNaId(entry.id);
    setInlineIpftNaRankTrade(entry.rankTradeBn);
    setInlineIpftNaName(entry.nameBn);
    setInlineIpftNaBattery(entry.battery);
    setInlineIpftNaRemarks(entry.remarksBn || '');
  };

  const handleSaveInlineIpftNa = async (entryId: string) => {
    if (isGuest) return;
    const nextList = activeIpftState.nonAttended.map((item) =>
      item.id === entryId
        ? {
            ...item,
            rankTradeBn: inlineIpftNaRankTrade.trim() || item.rankTradeBn,
            nameBn: inlineIpftNaName.trim() || item.nameBn,
            battery: inlineIpftNaBattery,
            remarksBn: inlineIpftNaRemarks.trim(),
          }
        : item
    );
    const ok = await persistIpftBiannualState(
      {
        ...activeIpftState,
        nonAttended: nextList,
      },
      'তথ্য আপডেট হয়েছে।'
    );
    if (ok) setEditingIpftNaId(null);
  };

  const handleDeleteIpftNaEntry = async (entry: IpftNonAttendedEntry) => {
    if (isGuest) return;
    const nextList = activeIpftState.nonAttended
      .filter((item) => item.id !== entry.id)
      .map((item, idx) => ({ ...item, serialOrder: idx + 1 }));
    await persistIpftBiannualState(
      {
        ...activeIpftState,
        nonAttended: nextList,
      },
      `"${entry.nameBn}" তালিকা থেকে বাদ দেওয়া হয়েছে।`
    );
  };

  const handleMarkIpftNaAttended = async (
    entry: IpftNonAttendedEntry,
    result: IpftResultType
  ) => {
    if (isGuest) return;
    const nextNaList = activeIpftState.nonAttended
      .filter((item) => item.id !== entry.id)
      .map((item, idx) => ({ ...item, serialOrder: idx + 1 }));
    const nextRows = activeIpftState.rows.map((row) => {
      if (row.battery !== entry.battery) return row;
      return result === 'Passed'
        ? { ...row, passed: (Number(row.passed) || 0) + 1 }
        : { ...row, failed: (Number(row.failed) || 0) + 1 };
    });
    let nextFailedList = activeIpftState.failedList;
    if (result === 'Failed') {
      const maxOrder = activeIpftState.failedList.reduce(
        (m, item) => Math.max(m, item.serialOrder || 0),
        0
      );
      nextFailedList = [
        ...activeIpftState.failedList,
        {
          id: `ipft-fail-${activeIpftState.year}-${Date.now()}`,
          serialOrder: maxOrder + 1,
          personnelId: entry.personnelId,
          snkNo: entry.snkNo,
          rankTradeBn: entry.rankTradeBn,
          nameBn: entry.nameBn,
          battery: entry.battery,
          attemptsBn: '১ বার',
          failedSubjectsBn: '',
          medicalReasonBn: '',
          remarksBn: entry.remarksBn || '',
          isBold: false,
        },
      ];
    }
    await persistIpftBiannualState(
      {
        ...activeIpftState,
        rows: nextRows,
        failedList: nextFailedList,
        nonAttended: nextNaList,
      },
      `${entry.nameBn} → ${result === 'Passed' ? 'PASSED' : 'FAILED'} হিসেবে আপডেট হয়েছে।`
    );
  };

  // ==================== NEW / EDIT BOARD HANDLERS (IPFT & RET) ====================
  const getDefaultDateForIpftContext = (year?: string | null, biannual?: TrgBiannualType | null) => {
    const today = new Date().toISOString().slice(0, 10);
    const currentYear = String(new Date().getFullYear());
    const targetYear = year || currentYear;
    if (targetYear === currentYear && (!biannual || inferIpftBiannual({ date: today }) === biannual)) {
      return today;
    }
    const monthDay = biannual === '2nd Biannual' ? '07-15' : '01-15';
    return `${targetYear}-${monthDay}`;
  };

  const handleOpenNewBoardModal = () => {
    const defaultDate = getDefaultDateForIpftContext(selectedIpftYear, selectedIpftBiannual);
    setBoardModalModule('IPFT');
    setEditingBoardDef(null);
    setBoardModalName('');
    setBoardModalDate(defaultDate);
    setBoardModalBiannual(selectedIpftBiannual || inferIpftBiannual({ date: defaultDate }));
    setIsBoardModalOpen(true);
  };

  const handleOpenEditBoardModal = (board: BoardSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    const def: IpftBoardDef = {
      id: board.boardDefId || `ipft-board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      module: 'IPFT',
      boardName: board.boardName,
      date: board.boardDate || board.maxDate || new Date().toISOString().slice(0, 10),
      biannual: board.biannual,
    };
    setBoardModalModule('IPFT');
    setEditingBoardDef(def);
    setBoardModalName(def.boardName);
    setBoardModalDate(def.date);
    setBoardModalBiannual(def.biannual);
    setIsBoardModalOpen(true);
  };

  const handleOpenNewRetBoardModal = () => {
    const defaultDate = getDefaultDateForSpdMarchYear(selectedRetYear);
    setBoardModalModule('RET');
    setEditingBoardDef(null);
    setBoardModalName('');
    setBoardModalDate(defaultDate);
    setBoardModalBiannual('1st Biannual');
    setIsBoardModalOpen(true);
  };

  const handleOpenEditRetBoardModal = (board: BoardSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    const def: IpftBoardDef = {
      id: board.boardDefId || `ret-board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      module: 'RET',
      boardName: board.boardName,
      date: board.boardDate || board.maxDate || getDefaultDateForSpdMarchYear(selectedRetYear),
      biannual: '1st Biannual',
    };
    setBoardModalModule('RET');
    setEditingBoardDef(def);
    setBoardModalName(def.boardName);
    setBoardModalDate(def.date);
    setBoardModalBiannual('1st Biannual');
    setIsBoardModalOpen(true);
  };

  const handleSaveBoard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে নতুন বোর্ড যোগ করা অনুমোদিত নয়।');
      return;
    }

    const cleanName = boardModalName.trim();
    if (!cleanName) {
      showNotification('বোর্ডের নাম লিখুন!');
      return;
    }

    const isRet = boardModalModule === 'RET';
    const boardToSave: IpftBoardDef = {
      id:
        editingBoardDef?.id ||
        `${isRet ? 'ret-board' : 'ipft-board'}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      module: boardModalModule,
      boardName: cleanName,
      date: boardModalDate,
      biannual: isRet ? '1st Biannual' : boardModalBiannual,
    };

    setIsSaving(true);
    try {
      const res = await upsertIpftBoardToSupabase(boardToSave);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`বোর্ড সংরক্ষণ ব্যর্থ: ${res.error || 'Supabase error'}`);
        return;
      }

      if (isRet) {
        if (editingBoardDef && editingBoardDef.boardName !== cleanName) {
          const oldYear = inferIpftYear({ date: editingBoardDef.date });
          const affected = retRecordsAll.filter(
            (r) =>
              inferIpftYear(r) === oldYear &&
              inferIpftBoardName(r) === editingBoardDef.boardName
          );
          for (const rec of affected) {
            await upsertTrgStateToSupabase({
              ...rec,
              boardName: cleanName,
            });
          }
          setRecords((prev) =>
            prev.map((r) =>
              r.module === 'RET' &&
              inferIpftYear(r) === oldYear &&
              inferIpftBoardName(r) === editingBoardDef.boardName
                ? { ...r, boardName: cleanName }
                : r
            )
          );
        }

        setBoardDefs((prev) => {
          const exists = prev.some((b) => b.id === boardToSave.id);
          if (exists) {
            return prev.map((b) => (b.id === boardToSave.id ? boardToSave : b));
          }
          return [boardToSave, ...prev];
        });

        const savedYear = inferIpftYear({ date: boardToSave.date });
        const newKey = `${savedYear}::${boardToSave.boardName}`;
        setSelectedModule('RET');
        setSelectedRetYear(savedYear);
        setRetResultFilter('All');
        setCollapsedRetBoards((prev) => ({ ...prev, [newKey]: false }));
        setIsBoardModalOpen(false);
        setEditingBoardDef(null);
        showNotification(`RET বোর্ড "${boardToSave.boardName}" (${formatSpdDateLabel(boardToSave.date)}) সংরক্ষণ হয়েছে।`);
        return;
      }

      if (
        editingBoardDef &&
        (editingBoardDef.boardName !== cleanName ||
          editingBoardDef.biannual !== boardModalBiannual)
      ) {
        const oldYear = inferIpftYear({ date: editingBoardDef.date });
        const affected = ipftRecordsAll.filter(
          (r) =>
            inferIpftYear(r) === oldYear &&
            inferIpftBiannual(r) === editingBoardDef.biannual &&
            inferIpftBoardName(r) === editingBoardDef.boardName
        );
        for (const rec of affected) {
          await upsertTrgStateToSupabase({
            ...rec,
            biannual: boardModalBiannual,
            boardName: cleanName,
          });
        }
        setRecords((prev) =>
          prev.map((r) =>
            r.module === 'IPFT' &&
            inferIpftYear(r) === oldYear &&
            inferIpftBiannual(r) === editingBoardDef.biannual &&
            inferIpftBoardName(r) === editingBoardDef.boardName
              ? { ...r, biannual: boardModalBiannual, boardName: cleanName }
              : r
          )
        );
      }

      setBoardDefs((prev) => {
        const exists = prev.some((b) => b.id === boardToSave.id);
        if (exists) {
          return prev.map((b) => (b.id === boardToSave.id ? boardToSave : b));
        }
        return [boardToSave, ...prev];
      });

      const savedYear = inferIpftYear({ date: boardToSave.date });
      const newKey = `${savedYear}::${boardToSave.biannual}::${boardToSave.boardName}`;
      setSelectedModule('IPFT');
      setSelectedIpftYear(savedYear);
      setSelectedIpftBiannual(boardToSave.biannual);
      setIpftBoardFilter(newKey);
      setIpftResultFilter('All');
      setIpftAppearanceFilter('All');
      setIsBoardModalOpen(false);
      setEditingBoardDef(null);
      showNotification(`বোর্ড "${boardToSave.boardName}" (${boardToSave.date}) যুক্ত করা হয়েছে।`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteEmptyBoard = async (board: BoardSummary, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isGuest) {
      showNotification('গেস্ট মোডে ডিলিট অনুমোদিত নয়।');
      return;
    }
    if (board.total > 0) {
      showNotification('এই বোর্ডে সৈনিকের রেকর্ড রয়েছে; আগে রেকর্ডগুলো মুছুন।');
      return;
    }
    if (!board.boardDefId) return;

    const res = await deleteTrgStateFromSupabase(board.boardDefId);
    if (!res.success) {
      showNotification(`বোর্ড ডিলিট ব্যর্থ: ${res.error || 'Supabase error'}`);
      return;
    }
    setBoardDefs((prev) => prev.filter((b) => b.id !== board.boardDefId));
    if (ipftBoardFilter === board.key) {
      setIpftBoardFilter('');
    }
    if (activeRetQuickAddBoardKey === board.key) {
      setActiveRetQuickAddBoardKey(null);
      setRetQuickAddSearch('');
    }
    showNotification(`বোর্ড "${board.boardName}" মুছে ফেলা হয়েছে।`);
  };

  // ==================== RET INLINE QUICK-ADD & PASS/FAIL HANDLERS ====================
  const handleQuickAddSoldierToRetBoard = async (
    person: Personnel,
    board: BoardSummary,
    result: IpftResultType
  ) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে সংরক্ষণ অনুমোদিত নয়।');
      return;
    }
    const pKey = person.id ? `id:${person.id}` : `snk:${(person.snkNo || '').trim().toLowerCase()}`;
    const alreadyExists = retRecordsAll.some(
      (r) =>
        inferIpftYear(r) === board.year &&
        inferIpftBoardName(r) === board.boardName &&
        getSoldierKey(r) === pKey
    );
    if (alreadyExists) {
      showNotification(`${person.name} ইতিমধ্যে "${board.boardName}" বোর্ডে যুক্ত আছেন।`);
      return;
    }

    const saveDate = board.boardDate || board.maxDate || getDefaultDateForSpdMarchYear(board.year);
    const savingKey = `ret::${board.key}::${pKey}`;
    setIsQuickSavingKey(savingKey);

    const recordToSave: TrgRecord = {
      id: `trg-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      personnelId: person.id,
      module: 'RET',
      snkNo: person.snkNo,
      name: person.name,
      rk: person.rk,
      battery: person.battery,
      grade: result,
      scoreDetails: '',
      date: saveDate,
      location: '',
      status: result,
      remarks: '',
      boardName: board.boardName,
    };

    try {
      const res = await upsertTrgStateToSupabase(recordToSave);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`Supabase সংরক্ষণ ব্যর্থ: ${res.error || 'trg_state টেবিল তৈরি করুন'}`);
        return;
      }

      setRecords((prev) => [recordToSave, ...prev]);
      setRetQuickAddSearch('');
      showNotification(`${person.name} → ${board.boardName} (${result}) সংরক্ষণ হয়েছে।`);
    } finally {
      setIsQuickSavingKey(null);
    }
  };

  const handleToggleRetRecordResult = async (rec: TrgRecord) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    const currentCat = getIpftResultCategory(rec);
    const nextResult: IpftResultType = currentCat === 'Passed' ? 'Failed' : 'Passed';
    const updated: TrgRecord = {
      ...rec,
      grade: nextResult,
      status: nextResult,
      boardName: inferIpftBoardName(rec),
    };
    const savingKey = `ret-toggle::${rec.id}`;
    setIsQuickSavingKey(savingKey);
    try {
      const res = await upsertTrgStateToSupabase(updated);
      if (!res.success) {
        showNotification(`আপডেট ব্যর্থ: ${res.error || 'Supabase error'}`);
        return;
      }
      setRecords((prev) => prev.map((r) => (r.id === rec.id ? updated : r)));
      showNotification(`${rec.name}-এর RET ফলাফল ${nextResult} করা হয়েছে।`);
    } finally {
      setIsQuickSavingKey(null);
    }
  };

  const handleQuickAddNotAppearedRet = async (person: Personnel, result: IpftResultType) => {
    if (isGuest || !selectedRetYear) return;
    const pKey = person.id ? `id:${person.id}` : `snk:${(person.snkNo || '').trim().toLowerCase()}`;
    const targetBoard =
      retBoardsInSelectedYear.find((b) => b.key === retNotAppearedTargetBoardKey) ||
      retBoardsInSelectedYear[0];

    if (targetBoard) {
      await handleQuickAddSoldierToRetBoard(person, targetBoard, result);
      return;
    }

    const defaultBoardName = `RET Board 1 (${selectedRetYear})`;
    const defaultDate = getDefaultDateForSpdMarchYear(selectedRetYear);
    const newBoardDef: IpftBoardDef = {
      id: `ret-board-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      module: 'RET',
      boardName: defaultBoardName,
      date: defaultDate,
      biannual: '1st Biannual',
    };

    const savingKey = `ret::not-appeared::${pKey}`;
    setIsQuickSavingKey(savingKey);
    try {
      const bRes = await upsertIpftBoardToSupabase(newBoardDef);
      if (bRes.success) {
        setBoardDefs((prev) => [newBoardDef, ...prev]);
      }
      const recordToSave: TrgRecord = {
        id: `trg-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
        personnelId: person.id,
        module: 'RET',
        snkNo: person.snkNo,
        name: person.name,
        rk: person.rk,
        battery: person.battery,
        grade: result,
        scoreDetails: '',
        date: defaultDate,
        location: '',
        status: result,
        remarks: '',
        boardName: defaultBoardName,
      };
      const res = await upsertTrgStateToSupabase(recordToSave);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`Supabase সংরক্ষণ ব্যর্থ: ${res.error || 'trg_state error'}`);
        return;
      }
      setRecords((prev) => [recordToSave, ...prev]);
      showNotification(`${person.name} → ${defaultBoardName} (${result}) সংরক্ষণ হয়েছে।`);
    } finally {
      setIsQuickSavingKey(null);
    }
  };

  // ==================== CUSTOM TRAINING MODULE HANDLERS ====================
  const handleOpenNewModuleModal = () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে নতুন মডিউল তৈরি করা অনুমোদিত নয়।');
      return;
    }
    setEditingModuleDef(null);
    setConfirmDeleteModule(false);
    setModuleModalName('');
    setModuleModalFull('');
    setModuleModalDesc('');
    setModuleModalLocation('10 Med Regimental Trg Ground');
    setModuleModalSampleScore('');
    setIsModuleModalOpen(true);
  };

  const handleOpenEditModuleModal = (modDef: TrgModuleDef) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে মডিউল এডিট করা অনুমোদিত নয়।');
      return;
    }
    setEditingModuleDef(modDef);
    setConfirmDeleteModule(false);
    setModuleModalName(modDef.label);
    setModuleModalFull(modDef.full !== modDef.label ? modDef.full : '');
    setModuleModalDesc(
      modDef.description && modDef.description !== 'কাস্টম প্রশিক্ষণ মডিউল'
        ? modDef.description
        : ''
    );
    setModuleModalLocation(modDef.defaultLocation || '10 Med Regimental Trg Ground');
    setModuleModalSampleScore(
      modDef.sampleScores && modDef.sampleScores !== 'Score: Standard | Qualified'
        ? modDef.sampleScores
        : ''
    );
    setIsModuleModalOpen(true);
  };

  const handleSaveModule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন সংরক্ষণ করা সম্ভব নয়।');
      return;
    }

    const cleanName = moduleModalName.trim();
    if (!cleanName) {
      showNotification('অনুগ্রহ করে নতুন মডিউলের নাম লিখুন!');
      return;
    }

    const duplicate = modules.find(
      (m) =>
        m.id.trim().toLowerCase() === cleanName.toLowerCase() &&
        (!editingModuleDef || m.id.trim().toLowerCase() !== editingModuleDef.id.trim().toLowerCase())
    );
    if (duplicate) {
      showNotification(`"${cleanName}" নামে ইতিমধ্যে একটি মডিউল রয়েছে!`);
      return;
    }

    const modToSave: TrgModuleDef = {
      defRowId: editingModuleDef?.defRowId,
      id: cleanName,
      label: cleanName,
      full: moduleModalFull.trim() || cleanName,
      title: moduleModalFull.trim() ? `${cleanName} (${moduleModalFull.trim()})` : cleanName,
      bengaliTitle: cleanName,
      description: moduleModalDesc.trim() || 'কাস্টম প্রশিক্ষণ মডিউল',
      defaultLocation: moduleModalLocation.trim() || '10 Med Regimental Trg Ground',
      sampleScores: moduleModalSampleScore.trim() || 'Score: Standard | Qualified',
      isDefault: false,
    };

    setIsSaving(true);
    try {
      const res = await upsertTrgModuleToSupabase(modToSave);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`মডিউল সংরক্ষণ ব্যর্থ: ${res.error || 'Supabase error'}`);
        return;
      }

      const savedMod: TrgModuleDef = { ...modToSave, defRowId: res.defRowId };

      if (editingModuleDef && editingModuleDef.id !== savedMod.id) {
        await renameTrgModuleRecordsInSupabase(editingModuleDef.id, savedMod.id);
        setRecords((prev) =>
          prev.map((r) => (r.module === editingModuleDef.id ? { ...r, module: savedMod.id } : r))
        );
      }

      setCustomModuleDefs((prev) => {
        const exists = prev.some(
          (m) =>
            (savedMod.defRowId && m.defRowId === savedMod.defRowId) ||
            (editingModuleDef && m.id === editingModuleDef.id) ||
            m.id === savedMod.id
        );
        if (exists) {
          return prev.map((m) =>
            (savedMod.defRowId && m.defRowId === savedMod.defRowId) ||
            (editingModuleDef && m.id === editingModuleDef.id) ||
            m.id === savedMod.id
              ? savedMod
              : m
          );
        }
        return [...prev, savedMod];
      });

      setSelectedModule(savedMod.id);
      setSelectedIpftYear(null);
      setSelectedIpftBiannual(null);
      setIpftBoardFilter('');
      if (isYearlyDateGroupModule(savedMod.id)) {
        setSelectedSpdMarchYear((prev) => prev || spdMarchYears[0] || String(new Date().getFullYear()));
      } else {
        setSelectedSpdMarchYear(null);
      }
      setSpdMarchCountFilter('All');
      setGradeFilter('All');
      setSearchQuery('');
      setIsModuleModalOpen(false);
      setEditingModuleDef(null);
      showNotification(
        editingModuleDef
          ? `প্রশিক্ষণ মডিউল "${savedMod.label}" আপডেট করা হয়েছে।`
          : `নতুন প্রশিক্ষণ মডিউল "${savedMod.label}" তৈরি করা হয়েছে।`
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteCustomModule = async () => {
    if (isGuest || !editingModuleDef || editingModuleDef.isDefault) return;
    setIsSaving(true);
    try {
      const modId = editingModuleDef.id;
      const res = await deleteTrgModuleFromSupabase(modId, editingModuleDef.defRowId, true);
      if (!res.success) {
        showNotification(`মডিউল ডিলিট ব্যর্থ: ${res.error || 'Supabase error'}`);
        return;
      }
      setCustomModuleDefs((prev) =>
        prev.filter((m) => m.id !== modId && m.defRowId !== editingModuleDef.defRowId)
      );
      setRecords((prev) => prev.filter((r) => r.module !== modId));
      if (selectedModule === modId) {
        setSelectedModule(null);
        setSelectedSpdMarchYear(null);
        setSpdMarchCountFilter('All');
      }
      setIsModuleModalOpen(false);
      setEditingModuleDef(null);
      setConfirmDeleteModule(false);
      showNotification(`প্রশিক্ষণ মডিউল "${modId}" মুছে ফেলা হয়েছে।`);
    } finally {
      setIsSaving(false);
    }
  };

  // ==================== SOLDIER RECORD ADD / EDIT HANDLERS ====================

  const handleOpenAddModal = (
    defaultMod?: TrgModuleType | null,
    prefill?: {
      snkNo?: string;
      biannual?: TrgBiannualType;
      boardName?: string;
      boardDate?: string;
      result?: IpftResultType;
    }
  ) => {
    const mod: TrgModuleType = defaultMod || selectedModule || 'RET';
    const modCfg = getModuleConfig(mod);
    const isSpdMod = isYearlyDateGroupModule(mod);
    const defaultDate =
      prefill?.boardDate ||
      activeBoardObj?.boardDate ||
      activeBoardObj?.maxDate ||
      (mod === 'IPFT'
        ? getDefaultDateForIpftContext(selectedIpftYear, selectedIpftBiannual)
        : isSpdMod
        ? getDefaultDateForSpdMarchYear(selectedSpdMarchYear)
        : new Date().toISOString().slice(0, 10));
    const activeBiannual: TrgBiannualType =
      prefill?.biannual ||
      activeBoardObj?.biannual ||
      selectedIpftBiannual ||
      inferIpftBiannual({ date: defaultDate });
    const activeBoard =
      prefill?.boardName ??
      activeBoardObj?.boardName ??
      inferIpftBoardName({ date: defaultDate });

    setEditingRecordId(null);
    setSoldierModalSearch('');
    setFormModule(mod);
    setFormBiannual(activeBiannual);
    setFormBoardName(activeBoard);
    setFormIpftResult(prefill?.result || 'Passed');
    setFormLocation(isSpdMod ? '' : modCfg.defaultLocation || '10 Med Trg Ground');
    setFormScore(isSpdMod ? '' : modCfg.sampleScores || '');
    setFormGrade(
      mod === 'IPFT'
        ? prefill?.result || 'Passed'
        : mod === 'Firing'
        ? 'Marksman Shot'
        : mod === 'Gren Firing'
        ? 'Qualified (Live Fired)'
        : isSpdMod
        ? 'Completed'
        : 'Qualified (Grade A)'
    );
    setSelectedSoldierSnkNo(prefill?.snkNo || personnelList[0]?.snkNo || '');
    setFormDate(defaultDate);
    setFormRemarks('');
    setIsAddModalOpen(true);
  };

  const startInlineEditRecord = (rec: TrgRecord) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন অনুমোদিত নয়।');
      return;
    }
    const isBoardResMod = rec.module === 'IPFT' || rec.module === 'RET';
    const normalizedIpftResult: IpftResultType = isBoardResMod
      ? getIpftResultCategory(rec)
      : 'Passed';
    setInlineEditingRecordId(rec.id);
    setInlineEditBoardName(isBoardResMod ? inferIpftBoardName(rec) : '');
    setInlineEditIpftResult(normalizedIpftResult);
    setInlineEditGrade(isBoardResMod ? normalizedIpftResult : rec.grade || '');
    setInlineEditScore(rec.scoreDetails || '');
    setInlineEditDate(rec.date || new Date().toISOString().slice(0, 10));
    setInlineEditLocation(rec.location || '');
    setInlineEditRemarks(rec.remarks || '');
  };

  const cancelInlineEditRecord = () => {
    setInlineEditingRecordId(null);
  };

  const saveInlineEditRecord = async (rec: TrgRecord) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন সংরক্ষণ করা সম্ভব নয়।');
      return;
    }

    const isBoardMod = rec.module === 'IPFT' || rec.module === 'RET';
    const isSpdForm = isYearlyDateGroupModule(rec.module);
    const isGrenForm = isGrenFiringModule(rec.module);
    const cleanDate = inlineEditDate.trim() || rec.date || new Date().toISOString().slice(0, 10);

    let computedStatus: TrgRecord['status'];
    if (isBoardMod) {
      computedStatus = inlineEditIpftResult === 'Failed' ? 'Failed' : 'Passed';
    } else {
      const isDistinction =
        inlineEditGrade.includes('1st Class') ||
        inlineEditGrade.includes('Marksman') ||
        inlineEditGrade.includes('Distinction');
      computedStatus = isDistinction ? 'Distinction' : 'Qualified';
    }

    const cleanBoardName = isBoardMod
      ? inlineEditBoardName.trim() || inferIpftBoardName({ date: cleanDate })
      : rec.boardName;

    const updatedRecord: TrgRecord = {
      ...rec,
      grade: isBoardMod
        ? inlineEditIpftResult
        : isGrenForm
        ? inlineEditGrade.trim() || 'Qualified (Live Fired)'
        : isSpdForm
        ? inlineEditGrade.trim() || 'Completed'
        : inlineEditGrade.trim() || 'Qualified',
      scoreDetails:
        rec.module === 'RET'
          ? ''
          : inlineEditScore.trim() || (isGrenForm ? 'Live Fired' : isSpdForm ? 'Completed' : 'Standard Completed'),
      date: cleanDate,
      location: rec.module === 'RET' ? '' : inlineEditLocation.trim(),
      remarks: inlineEditRemarks.trim(),
      status: computedStatus,
      biannual: rec.module === 'IPFT' ? inferIpftBiannual({ ...rec, date: cleanDate }) : rec.biannual,
      boardName: cleanBoardName,
    };

    setIsSaving(true);
    try {
      const res = await upsertTrgStateToSupabase(updatedRecord);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`Supabase সংরক্ষণ ব্যর্থ: ${res.error || 'trg_state টেবিল তৈরি করুন'}`);
        return;
      }
      setRecords((prev) => prev.map((r) => (r.id === rec.id ? updatedRecord : r)));
      setInlineEditingRecordId(null);
      showNotification(`${rec.name}-এর ${rec.module} রেকর্ড আপডেট করা হয়েছে।`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleQuickSaveTrgRecordRemarks = async (rec: TrgRecord, nextRemarks: string) => {
    if (isGuest) return;
    const isBoardMod = rec.module === 'IPFT' || rec.module === 'RET';
    const updatedRecord: TrgRecord = {
      ...rec,
      remarks: nextRemarks,
      biannual: rec.module === 'IPFT' ? inferIpftBiannual(rec) : rec.biannual,
      boardName: isBoardMod ? inferIpftBoardName(rec) : rec.boardName,
    };
    const res = await upsertTrgStateToSupabase(updatedRecord);
    if (!res.success) {
      if (res.tableMissing) setTableMissing(true);
      showNotification(`মন্তব্য সংরক্ষণ ব্যর্থ: ${res.error || 'Supabase error'}`);
      return;
    }
    setRecords((prev) => prev.map((r) => (r.id === rec.id ? updatedRecord : r)));
    showNotification(`${rec.name}-এর মন্তব্য সংরক্ষণ করা হয়েছে।`);
  };

  const handleQuickSavePersonTrgRemarks = async (
    person: Personnel | undefined,
    nextRemarks: string,
    moduleKey: 'ipft' | 'ret' | 'spdMarch'
  ) => {
    if (isGuest || !person) return;
    await updatePersonnel(person.id, {
      trgRemarks: {
        ...(person.trgRemarks || {}),
        [moduleKey]: nextRemarks.trim() || undefined,
      },
    });
    showNotification(`${person.name}-এর মন্তব্য সংরক্ষণ করা হয়েছে।`);
  };

  const handleIpftResultSelect = (resType: IpftResultType) => {
    setFormIpftResult(resType);
    setFormGrade(resType);
    if (formModule === 'IPFT' && resType === 'Passed' && !formScore) {
      setFormScore(TRG_MODULE_CONFIGS.IPFT.sampleScores);
    }
  };

  const saveCurrentRecord = async (keepModalOpenForNext: boolean) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন সংরক্ষণ করা সম্ভব নয়।');
      return;
    }

    const soldier = personnelList.find(
      (p) => (p.snkNo || '').trim().toLowerCase() === selectedSoldierSnkNo.trim().toLowerCase()
    );

    if (!soldier) {
      showNotification('অনুগ্রহ করে একজন সঠিক সৈনিক নির্বাচন করুন!');
      return;
    }

    let computedStatus: TrgRecord['status'];
    if (formModule === 'IPFT' || formModule === 'RET') {
      computedStatus = formIpftResult === 'Failed' ? 'Failed' : 'Passed';
    } else {
      const isDistinction =
        formGrade.includes('1st Class') ||
        formGrade.includes('Marksman') ||
        formGrade.includes('Distinction');
      computedStatus = isDistinction ? 'Distinction' : 'Qualified';
    }

    const cleanBoardName =
      formModule === 'IPFT' || formModule === 'RET'
        ? formBoardName.trim() || inferIpftBoardName({ date: formDate })
        : undefined;

    const isSpdForm = isYearlyDateGroupModule(formModule);
    const isGrenForm = isGrenFiringModule(formModule);
    const recordToSave: TrgRecord = {
      id: editingRecordId || `trg-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      personnelId: soldier.id,
      module: formModule,
      snkNo: soldier.snkNo,
      name: soldier.name,
      rk: soldier.rk,
      battery: soldier.battery,
      grade:
        formModule === 'IPFT' || formModule === 'RET'
          ? formIpftResult
          : isGrenForm
          ? 'Qualified (Live Fired)'
          : isSpdForm
          ? 'Completed'
          : formGrade.trim() || 'Qualified',
      scoreDetails: isGrenForm
        ? 'Live Fired'
        : isSpdForm
        ? 'Completed'
        : formModule === 'RET'
        ? ''
        : formScore.trim() || 'Standard Completed',
      date: formDate,
      location: isSpdForm || formModule === 'RET' ? '' : formLocation || '10 Med Trg Ground',
      status: computedStatus,
      remarks: isSpdForm ? '' : formRemarks.trim(),
      biannual: formModule === 'IPFT' ? formBiannual : undefined,
      boardName: cleanBoardName,
    };

    setIsSaving(true);
    try {
      const res = await upsertTrgStateToSupabase(recordToSave);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`Supabase সংরক্ষণ ব্যর্থ: ${res.error || 'trg_state টেবিল তৈরি করুন'}`);
        return;
      }

      setRecords((prev) => {
        if (editingRecordId) {
          return prev.map((r) => (r.id === editingRecordId ? recordToSave : r));
        }
        return [recordToSave, ...prev];
      });

      if (formModule === 'IPFT' && cleanBoardName) {
        const savedYear = inferIpftYear({ date: formDate });
        setSelectedModule('IPFT');
        setSelectedIpftYear(savedYear);
        setSelectedIpftBiannual(formBiannual);
        setIpftBoardFilter(`${savedYear}::${formBiannual}::${cleanBoardName}`);
      } else if (formModule === 'RET') {
        const savedYear = inferIpftYear({ date: formDate });
        setSelectedModule('RET');
        setSelectedRetYear(savedYear);
        if (retResultFilter === 'Not Appeared') {
          setRetResultFilter('All');
        }
      } else if (isYearlyDateGroupModule(formModule)) {
        const savedYear = inferIpftYear({ date: formDate });
        setSelectedModule(formModule);
        setSelectedSpdMarchYear(savedYear);
        if (spdMarchCountFilter === '0') {
          setSpdMarchCountFilter('All');
        }
      } else {
        setSelectedModule(formModule);
      }

      showNotification(
        editingRecordId
          ? `${soldier.name}-এর ${formModule} রেকর্ড আপডেট করা হয়েছে।`
          : `${soldier.name}-এর ${formModule} ফলাফল সংরক্ষণ করা হয়েছে।`
      );

      if (keepModalOpenForNext && !editingRecordId) {
        setSoldierModalSearch('');
        setFormRemarks('');
      } else {
        setIsAddModalOpen(false);
        setEditingRecordId(null);
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveCurrentRecord(false);
  };

  // Delete Record from Supabase `trg_state`
  const handleDeleteRecord = async (id: string, name: string) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে ডিলিট অনুমোদিত নয়।');
      return;
    }
    const res = await deleteTrgStateFromSupabase(id);
    if (!res.success) {
      showNotification(`ডিলিট ব্যর্থ: ${res.error || 'Supabase error'}`);
      return;
    }
    setRecords((prev) => prev.filter((r) => r.id !== id));
    showNotification(`${name}-এর রেকর্ড Supabase থেকে মুছে ফেলা হয়েছে।`);
  };

  // ==================== YEARLY DATE GROUP & INLINE QUICK-ADD HANDLERS ====================
  const handleCreateSpdDateGroup = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে নতুন তারিখ গ্রুপ তৈরি করা অনুমোদিত নয়।');
      return;
    }
    const cleanDate = newSpdDateInput.trim();
    if (!cleanDate) {
      showNotification('অনুগ্রহ করে একটি সঠিক তারিখ নির্বাচন করুন।');
      return;
    }
    const targetYear = inferIpftYear({ date: cleanDate });
    const modKey = activeYearlyModKey;
    setCustomDatesByModAndYear((prev) => {
      const modMap = prev[modKey] || {};
      const existing = modMap[targetYear] || [];
      if (existing.includes(cleanDate)) return prev;
      return {
        ...prev,
        [modKey]: {
          ...modMap,
          [targetYear]: [cleanDate, ...existing].sort((a, b) => b.localeCompare(a)),
        },
      };
    });
    setSelectedSpdMarchYear(targetYear);
    setSpdMarchCountFilter('All');
    setCollapsedSpdDates((prev) => ({ ...prev, [cleanDate]: false }));
    setActiveQuickAddDate(null);
    setQuickAddSearch('');
    setIsSpdGroupModalOpen(false);
    showNotification(`${formatSpdDateLabel(cleanDate)} তারিখ গ্রুপ তৈরি হয়েছে — নিচে থেকে সৈনিক যুক্ত করুন।`);
  };

  const handleRemoveEmptySpdDateGroup = (dateStr: string) => {
    if (isGuest || !selectedSpdMarchYear) return;
    const modKey = activeYearlyModKey;
    setCustomDatesByModAndYear((prev) => {
      const modMap = prev[modKey] || {};
      const existing = modMap[selectedSpdMarchYear] || [];
      return {
        ...prev,
        [modKey]: {
          ...modMap,
          [selectedSpdMarchYear]: existing.filter((d) => d !== dateStr),
        },
      };
    });
    if (activeQuickAddDate === dateStr) {
      setActiveQuickAddDate(null);
      setQuickAddSearch('');
    }
    showNotification(`${formatSpdDateLabel(dateStr)} খালি তারিখ গ্রুপ সরানো হয়েছে।`);
  };

  const handleQuickAddSoldierToDate = async (person: Personnel, dateStr: string) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে সংরক্ষণ অনুমোদিত নয়।');
      return;
    }
    const cleanDate = dateStr.trim() || getDefaultDateForSpdMarchYear(selectedSpdMarchYear);
    const pKey = person.id ? `id:${person.id}` : `snk:${(person.snkNo || '').trim().toLowerCase()}`;

    const alreadyExists = spdMarchRecordsAll.some(
      (r) => (r.date || '').trim() === cleanDate && getSoldierKey(r) === pKey
    );
    if (alreadyExists) {
      showNotification(`${person.name} ইতিমধ্যে ${formatSpdDateLabel(cleanDate)} গ্রুপে যুক্ত আছেন।`);
      return;
    }

    const modId = selectedModule || SPD_MARCH_DEFAULT_MODULE;
    const isGrenMod = isGrenFiringModule(modId);
    const modKey = isGrenMod ? 'gren_firing' : 'spd_march';
    const savingKey = `${cleanDate}::${pKey}`;
    setIsQuickSavingKey(savingKey);

    const recordToSave: TrgRecord = {
      id: `trg-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      personnelId: person.id,
      module: modId,
      snkNo: person.snkNo,
      name: person.name,
      rk: person.rk,
      battery: person.battery,
      grade: isGrenMod ? 'Qualified (Live Fired)' : 'Completed',
      scoreDetails: isGrenMod ? 'Live Fired' : 'Completed',
      date: cleanDate,
      location: '',
      status: 'Qualified',
      remarks: '',
    };

    try {
      const res = await upsertTrgStateToSupabase(recordToSave);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`Supabase সংরক্ষণ ব্যর্থ: ${res.error || 'trg_state টেবিল তৈরি করুন'}`);
        return;
      }

      const targetYear = inferIpftYear({ date: cleanDate });
      setCustomDatesByModAndYear((prev) => {
        const modMap = prev[modKey] || {};
        const existing = modMap[targetYear] || [];
        if (existing.includes(cleanDate)) return prev;
        return {
          ...prev,
          [modKey]: {
            ...modMap,
            [targetYear]: [cleanDate, ...existing].sort((a, b) => b.localeCompare(a)),
          },
        };
      });

      setRecords((prev) => [recordToSave, ...prev]);
      setQuickAddSearch('');
      showNotification(`${person.name} → ${formatSpdDateLabel(cleanDate)} গ্রুপে যুক্ত হয়েছে।`);
    } finally {
      setIsQuickSavingKey(null);
    }
  };

  // Shared records table renderer
  const renderRecordsTable = () => {
    if (isLoading) {
      return (
        <div className={`py-12 text-center text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
          Supabase থেকে প্রশিক্ষণ রেকর্ড লোড হচ্ছে...
        </div>
      );
    }

    if (selectedModule === 'IPFT' && ipftAppearanceFilter === '0') {
      if (zeroAppearancePersonnel.length === 0) {
        return (
          <div className={`py-12 text-center text-xs space-y-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            <p className="font-medium">০ বার উপস্থিত সৈনিক পাওয়া যায়নি (সকলেই কমপক্ষে ১ বার IPFT-তে অংশগ্রহণ করেছেন)।</p>
          </div>
        );
      }

      return (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className={`border-b text-[11px] uppercase tracking-wider font-mono ${
                isLight
                  ? 'border-slate-200 bg-slate-100/90 text-slate-700'
                  : 'border-slate-800 bg-slate-950/70 text-slate-400'
              }`}>
                <th className="py-2.5 px-3 w-10 text-center">#</th>
                <th className="py-2.5 px-3">সেনা নং</th>
                <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                <th className="py-2.5 px-3">পদবি, ট্রেড ও নাম</th>
                <th className="py-2.5 px-3">ব্যাটারী</th>
                <th className="py-2.5 px-3">অবস্থা</th>
                <th className="py-2.5 px-3">উপস্থিতি</th>
                <th className="py-2.5 px-3">মন্তব্য (Remarks)</th>
                <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
              </tr>
            </thead>
            <tbody className={`divide-y ${
              isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
            }`}>
              {zeroAppearancePersonnel.map((person, idx) => {
                return (
                  <tr
                    key={person.id || idx}
                    className={`transition-colors ${
                      isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                    }`}
                  >
                    <td className={`py-2.5 px-3 text-center font-mono text-[11px] ${
                      isLight ? 'text-slate-400' : 'text-slate-500'
                    }`}>
                      {idx + 1}
                    </td>
                    <td className={`py-2.5 px-3 font-mono font-bold ${
                      isLight ? 'text-emerald-700' : 'text-emerald-400'
                    }`}>
                      {person.snkNo}
                    </td>
                    <td className={`py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap ${
                      isLight ? 'text-slate-700' : 'text-slate-300'
                    }`}>
                      {person.batch || '—'}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="flex items-center gap-2">
                        <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                        <button
                          type="button"
                          onClick={() => onViewDossier(person)}
                          className={`font-medium hover:text-emerald-500 hover:underline cursor-pointer text-left transition-colors ${
                            isLight ? 'text-slate-900' : 'text-white'
                          }`}
                        >
                          {person.name}
                        </button>
                      </div>
                    </td>
                    <td className={`py-2.5 px-3 font-mono ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      {person.battery}
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                        isLight
                          ? 'bg-slate-100 text-slate-600 border-slate-200'
                          : 'bg-slate-800 text-slate-400 border-slate-700'
                      }`}>
                        বোর্ডে অংশগ্রহণ করেনি
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <span className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded border ${
                        isLight
                          ? 'bg-slate-100 text-slate-700 border-slate-200'
                          : 'bg-slate-800 text-slate-300 border-slate-700'
                      }`}>
                        0 বার
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <InlineRemarksCell
                        value={person.trgRemarks?.ipft || ''}
                        onSave={(val) => handleQuickSavePersonTrgRemarks(person, val, 'ipft')}
                        isLight={isLight}
                        readOnly={isGuest}
                        placeholder="+ মন্তব্য"
                        minWidthClass="w-32 sm:w-40"
                      />
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      {!isGuest && (
                        <button
                          type="button"
                          onClick={() =>
                            handleOpenAddModal('IPFT', {
                              snkNo: person.snkNo,
                              biannual:
                                activeBoardObj?.biannual || selectedIpftBiannual || undefined,
                              boardName: activeBoardObj?.boardName,
                              boardDate: activeBoardObj?.boardDate,
                            })
                          }
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>এন্ট্রি দিন</span>
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      );
    }

    if (isSpdMarchSelected && spdMarchCountFilter === '0') {
      const activeModLabel = selectedModule ? getModuleConfig(selectedModule).label : 'Spd March';
      if (zeroSpdMarchPersonnel.length === 0) {
        return (
          <div className={`py-12 text-center text-xs space-y-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
            <p className="font-medium">
              {selectedSpdMarchYear} সালে এখনো করেনি এমন কোনো সৈনিক পাওয়া যায়নি (সকলেই কমপক্ষে ১ বার {activeModLabel} সম্পন্ন করেছেন)।
            </p>
          </div>
        );
      }

      return (
        <div>
          {!isGuest && (
            <div className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b ${
              isLight ? 'bg-amber-50/70 border-slate-200' : 'bg-amber-500/5 border-slate-800'
            }`}>
              <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                নিচের তালিকা থেকে ক্লিক করে সরাসরি তারিখ গ্রুপে যুক্ত করুন:
              </div>
              <div className="flex items-center gap-2">
                <label className={`text-[11px] font-medium ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                  তারিখ:
                </label>
                <input
                  type="date"
                  value={zeroViewTargetDate}
                  onChange={(e) => setZeroViewTargetDate(e.target.value)}
                  className={`px-2 py-1 rounded-lg border text-xs font-mono focus:outline-none focus:border-sky-500 ${
                    isLight
                      ? 'bg-white border-slate-300 text-slate-900'
                      : 'bg-slate-950 border-slate-700 text-slate-100'
                  }`}
                />
              </div>
            </div>
          )}
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className={`border-b text-[11px] uppercase tracking-wider font-mono ${
                  isLight
                    ? 'border-slate-200 bg-slate-100/90 text-slate-700'
                    : 'border-slate-800 bg-slate-950/70 text-slate-400'
                }`}>
                  <th className="py-2.5 px-3 w-10 text-center">#</th>
                  <th className="py-2.5 px-3">সেনা নং</th>
                  <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                  <th className="py-2.5 px-3">পদবি, ট্রেড ও নাম</th>
                  <th className="py-2.5 px-3">ব্যাটারী</th>
                  <th className="py-2.5 px-3">অবস্থা ({selectedSpdMarchYear})</th>
                  <th className="py-2.5 px-3 text-center">এই বছরে সম্পন্ন</th>
                  <th className="py-2.5 px-3">মন্তব্য (Remarks)</th>
                  <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
                </tr>
              </thead>
              <tbody className={`divide-y ${
                isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
              }`}>
                {zeroSpdMarchPersonnel.map((person, idx) => {
                  const pKey = person.id ? `id:${person.id}` : `snk:${(person.snkNo || '').trim().toLowerCase()}`;
                  const isBusy = isQuickSavingKey === `${zeroViewTargetDate}::${pKey}`;
                  return (
                    <tr
                      key={person.id || idx}
                      className={`transition-colors ${
                        isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                      }`}
                    >
                      <td className={`py-2.5 px-3 text-center font-mono text-[11px] ${
                        isLight ? 'text-slate-400' : 'text-slate-500'
                      }`}>
                        {idx + 1}
                      </td>
                      <td className={`py-2.5 px-3 font-mono font-bold ${
                        isLight ? 'text-sky-700' : 'text-sky-400'
                      }`}>
                        {person.snkNo}
                      </td>
                      <td className={`py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap ${
                        isLight ? 'text-slate-700' : 'text-slate-300'
                      }`}>
                        {person.batch || '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                          <button
                            type="button"
                            onClick={() => onViewDossier(person)}
                            className={`font-medium hover:text-emerald-500 hover:underline cursor-pointer text-left transition-colors ${
                              isLight ? 'text-slate-900' : 'text-white'
                            }`}
                          >
                            {person.name}
                          </button>
                        </div>
                      </td>
                      <td className={`py-2.5 px-3 font-mono ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        {person.battery}
                      </td>
                      <td className="py-2.5 px-3">
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                          isLight
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                        }`}>
                          {selectedSpdMarchYear}-এ এখনো করেনি
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <span className={`font-mono text-[11px] font-semibold px-2 py-0.5 rounded border ${
                          isLight
                            ? 'bg-slate-100 text-slate-700 border-slate-200'
                            : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}>
                          ০ বার
                        </span>
                      </td>
                      <td className="py-2.5 px-3">
                        <InlineRemarksCell
                          value={person.trgRemarks?.spdMarch || ''}
                          onSave={(val) => handleQuickSavePersonTrgRemarks(person, val, 'spdMarch')}
                          isLight={isLight}
                          readOnly={isGuest}
                          placeholder="+ মন্তব্য"
                          minWidthClass="w-32 sm:w-40"
                        />
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {!isGuest && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleQuickAddSoldierToDate(person, zeroViewTargetDate)}
                            className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>{isBusy ? 'যুক্ত হচ্ছে...' : 'যুক্ত করুন'}</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      );
    }

    if (filteredRecords.length === 0) {
      return (
        <div className={`py-12 px-4 text-center text-xs space-y-2.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
          <p className="font-medium">
            {selectedModule === 'IPFT' && activeBoardObj
              ? `"${activeBoardObj.boardName}" বোর্ডে এখনো কোনো সৈনিকের ফলাফল এন্ট্রি করা হয়নি।`
              : selectedModule === 'IPFT'
              ? `${selectedIpftYear} (${selectedIpftBiannual})-এ এখনো কোনো IPFT রেকর্ড পাওয়া যায়নি।`
              : isSpdMarchSelected
              ? spdMarchCountFilter === 'All'
                ? `${selectedSpdMarchYear} সালে এখনো কোনো ${selectedModule ? getModuleConfig(selectedModule).label : 'Spd March'} রেকর্ড পাওয়া যায়নি।`
                : `${selectedSpdMarchYear} সালে ${
                    spdMarchCountFilter === '1'
                      ? 'একবার'
                      : spdMarchCountFilter === '2'
                      ? 'দুইবার'
                      : spdMarchCountFilter === '3'
                      ? 'তিনবার'
                      : 'চারবার'
                  } ${selectedModule ? getModuleConfig(selectedModule).label : 'Spd March'} সম্পন্ন করেছে এমন কোনো সৈনিক পাওয়া যায়নি।`
              : 'কোনো প্রশিক্ষণ রেকর্ড পাওয়া যায়নি।'}
          </p>
          {!isGuest && (
            <button
              type="button"
              onClick={() => handleOpenAddModal(selectedModule)}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {selectedModule === 'IPFT' && activeBoardObj
                  ? 'এই বোর্ডে প্রথম এন্ট্রি যোগ করুন'
                  : isSpdMarchSelected
                  ? `${selectedSpdMarchYear}-এর প্রথম ${selectedModule ? getModuleConfig(selectedModule).label : 'Spd March'} এন্ট্রি যোগ করুন`
                  : 'নতুন রেকর্ড যোগ করুন'}
              </span>
            </button>
          )}
        </div>
      );
    }

    return (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className={`border-b text-[11px] uppercase tracking-wider font-mono ${
              isLight
                ? 'border-slate-200 bg-slate-100/90 text-slate-700'
                : 'border-slate-800 bg-slate-950/70 text-slate-400'
            }`}>
              <th className="py-2.5 px-3 w-10 text-center">#</th>
              <th className="py-2.5 px-3">সেনা নং</th>
              <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
              <th className="py-2.5 px-3">পদবি, ট্রেড ও নাম</th>
              <th className="py-2.5 px-3">ব্যাটারী</th>
              {selectedModule === 'IPFT' && !activeBoardObj && (
                <th className="py-2.5 px-3">বোর্ড ও তারিখ</th>
              )}
              <th className="py-2.5 px-3">ফলাফল / গ্রেড</th>
              {selectedModule === 'IPFT' && (
                <th className="py-2.5 px-3 text-center">উপস্থিতি</th>
              )}
              {isSpdMarchSelected && (
                <th className="py-2.5 px-3 text-center">{selectedSpdMarchYear}-এ সম্পন্ন</th>
              )}
              {selectedModule !== 'IPFT' && (
                <>
                  <th className="py-2.5 px-3">স্কোর ও বিবরণ</th>
                  <th className="py-2.5 px-3">তারিখ ও স্থান</th>
                </>
              )}
              <th className="py-2.5 px-3">মন্তব্য (Remarks)</th>
              <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
            </tr>
          </thead>
          <tbody className={`divide-y ${
            isLight
              ? 'divide-slate-200 text-slate-800'
              : 'divide-slate-800/60 text-slate-200'
          }`}>
            {filteredRecords.map((item, idx) => {
              const person = findPerson(item.snkNo, item.personnelId) || {
                id: item.id,
                snkNo: item.snkNo,
                rk: item.rk,
                trade: '-',
                name: item.name,
                battery: item.battery,
                status: 'In Unit',
                phone: '',
              };

              const ipftResCat =
                item.module === 'IPFT' ? getIpftResultCategory(item) : null;
              const appearanceCount =
                item.module === 'IPFT'
                  ? ipftAppearanceCountMap.get(getSoldierKey(item)) || 0
                  : 0;
              const spdMarchCount = isSpdMarchSelected
                ? spdMarchCountMap.get(getSoldierKey(item)) || 0
                : 0;

              const isDistinction =
                item.module !== 'IPFT' &&
                (item.status === 'Distinction' ||
                  item.grade.includes('Marksman') ||
                  item.grade.includes('1st Class') ||
                  item.grade.includes('Distinction'));

              if (inlineEditingRecordId === item.id) {
                return (
                  <tr
                    key={item.id || idx}
                    className={
                      isLight
                        ? 'bg-amber-50 border-y border-amber-300 shadow-inner'
                        : 'bg-amber-950/40 border-y border-amber-500/60 shadow-inner'
                    }
                  >
                    <td className={`py-2 px-3 text-center font-mono text-[11px] ${isLight ? 'text-slate-600 font-semibold' : 'text-slate-400'}`}>
                      {idx + 1}
                    </td>
                    <td className={`py-2 px-3 font-mono font-bold whitespace-nowrap ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                      {item.snkNo}
                    </td>
                    <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      {findPerson(item.snkNo, item.personnelId)?.batch || '—'}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <RankBadge rank={item.rk} trade={person.trade} size="sm" />
                        <span className={`font-medium ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          {item.name}
                        </span>
                      </div>
                    </td>
                    <td className={`py-2 px-3 font-mono whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      {item.battery}
                    </td>

                    {selectedModule === 'IPFT' && !activeBoardObj && (
                      <td className="py-1.5 px-2">
                        <div className="flex flex-col gap-1">
                          <input
                            type="text"
                            autoFocus
                            value={inlineEditBoardName}
                            onChange={(e) => setInlineEditBoardName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveInlineEditRecord(item);
                              if (e.key === 'Escape') cancelInlineEditRecord();
                            }}
                            placeholder="বোর্ডের নাম"
                            className={`w-full min-w-[120px] border border-amber-500 rounded px-1.5 py-0.5 text-[11px] focus:outline-none ${
                              isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                            }`}
                          />
                          <input
                            type="date"
                            value={inlineEditDate}
                            onChange={(e) => setInlineEditDate(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveInlineEditRecord(item);
                              if (e.key === 'Escape') cancelInlineEditRecord();
                            }}
                            className={`border border-amber-500 rounded px-1.5 py-0.5 text-[11px] font-mono focus:outline-none ${
                              isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                            }`}
                          />
                        </div>
                      </td>
                    )}

                    <td className="py-1.5 px-2 whitespace-nowrap">
                      {item.module === 'IPFT' ? (
                        <select
                          autoFocus={Boolean(activeBoardObj)}
                          value={inlineEditIpftResult}
                          onChange={(e) => setInlineEditIpftResult(e.target.value as IpftResultType)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveInlineEditRecord(item);
                            if (e.key === 'Escape') cancelInlineEditRecord();
                          }}
                          className={`border border-amber-500 rounded px-2 py-1 text-xs font-semibold focus:outline-none cursor-pointer ${
                            isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                          }`}
                        >
                          <option value="Passed">Passed</option>
                          <option value="Failed">Failed</option>
                        </select>
                      ) : (
                        <>
                          <input
                            type="text"
                            autoFocus
                            list="trg-grade-presets-inline"
                            value={inlineEditGrade}
                            onChange={(e) => setInlineEditGrade(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveInlineEditRecord(item);
                              if (e.key === 'Escape') cancelInlineEditRecord();
                            }}
                            placeholder="ফলাফল / গ্রেড"
                            className={`w-full min-w-[120px] border border-amber-500 rounded px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                              isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                            }`}
                          />
                          <datalist id="trg-grade-presets-inline">
                            <option value="Marksman Shot" />
                            <option value="1st Class Shot" />
                            <option value="2nd Class Shot" />
                            <option value="Distinction" />
                            <option value="Qualified (Grade A)" />
                            <option value="Qualified" />
                          </datalist>
                        </>
                      )}
                    </td>

                    {selectedModule === 'IPFT' && (
                      <td className="py-2 px-3 text-center">
                        <span className={`inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded border ${
                          isLight ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}>
                          {appearanceCount} বার
                        </span>
                      </td>
                    )}

                    {isSpdMarchSelected && (
                      <td className="py-2 px-3 text-center">
                        <span className={`inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded border ${
                          isLight ? 'bg-slate-100 text-slate-700 border-slate-200' : 'bg-slate-800 text-slate-300 border-slate-700'
                        }`}>
                          {spdMarchCount} বার
                        </span>
                      </td>
                    )}

                    {selectedModule !== 'IPFT' && (
                      <>
                        <td className="py-1.5 px-2">
                          <input
                            type="text"
                            value={inlineEditScore}
                            onChange={(e) => setInlineEditScore(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveInlineEditRecord(item);
                              if (e.key === 'Escape') cancelInlineEditRecord();
                            }}
                            placeholder="স্কোর ও বিবরণ"
                            className={`w-full min-w-[120px] border border-amber-500 rounded px-2 py-1 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                              isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                            }`}
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          <div className="flex flex-col gap-1">
                            <input
                              type="date"
                              value={inlineEditDate}
                              onChange={(e) => setInlineEditDate(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEditRecord(item);
                                if (e.key === 'Escape') cancelInlineEditRecord();
                              }}
                              className={`border border-amber-500 rounded px-1.5 py-0.5 text-[11px] font-mono focus:outline-none ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                              }`}
                            />
                            <input
                              type="text"
                              value={inlineEditLocation}
                              onChange={(e) => setInlineEditLocation(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEditRecord(item);
                                if (e.key === 'Escape') cancelInlineEditRecord();
                              }}
                              placeholder="স্থান (ঐচ্ছিক)"
                              className={`w-full min-w-[120px] border rounded px-1.5 py-0.5 text-[11px] focus:outline-none ${
                                isLight ? 'bg-white border-slate-300 text-slate-800' : 'bg-slate-900 border-slate-700 text-slate-300'
                              }`}
                            />
                          </div>
                        </td>
                      </>
                    )}

                    <td className="py-1.5 px-2">
                      <input
                        type="text"
                        value={inlineEditRemarks}
                        onChange={(e) => setInlineEditRemarks(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveInlineEditRecord(item);
                          if (e.key === 'Escape') cancelInlineEditRecord();
                        }}
                        placeholder="মন্তব্য..."
                        className={`w-full min-w-[120px] border rounded px-2 py-1 text-xs focus:outline-none ${
                          isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-700 text-white'
                        }`}
                      />
                    </td>

                    <td className="py-1.5 px-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => saveInlineEditRecord(item)}
                          title="সংরক্ষণ করুন (Enter)"
                          className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white shadow cursor-pointer transition-colors"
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
                  key={item.id || idx}
                  className={`transition-colors ${
                    isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                  }`}
                >
                  <td className={`py-2.5 px-3 text-center font-mono text-[11px] ${
                    isLight ? 'text-slate-400' : 'text-slate-500'
                  }`}>
                    {idx + 1}
                  </td>
                  <td className={`py-2.5 px-3 font-mono font-bold ${
                    isLight ? 'text-emerald-700' : 'text-emerald-400'
                  }`}>
                    {item.snkNo}
                  </td>
                  <td className={`py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap ${
                    isLight ? 'text-slate-700' : 'text-slate-300'
                  }`}>
                    {findPerson(item.snkNo, item.personnelId)?.batch || '—'}
                  </td>
                  <td className="py-2.5 px-3">
                    <div className="flex items-center gap-2">
                      <RankBadge rank={item.rk} trade={person.trade} size="sm" />
                      <button
                        type="button"
                        onClick={() => onViewDossier(person)}
                        className={`font-medium hover:text-emerald-500 hover:underline cursor-pointer text-left transition-colors ${
                          isLight ? 'text-slate-900' : 'text-white'
                        }`}
                        title="ক্লিক করে ডসিয়ার দেখুন"
                      >
                        {item.name}
                      </button>
                    </div>
                  </td>
                  <td className={`py-2.5 px-3 font-mono ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    {item.battery}
                  </td>

                  {selectedModule === 'IPFT' && !activeBoardObj && (
                    <td className="py-2.5 px-3">
                      <div className="flex flex-col gap-0.5">
                        <span className={`text-[11px] font-medium ${
                          isLight ? 'text-slate-800' : 'text-slate-200'
                        }`}>
                          {inferIpftBoardName(item)}
                        </span>
                        {item.date && (
                          <span className={`text-[10px] font-mono ${
                            isLight ? 'text-slate-500' : 'text-slate-400'
                          }`}>
                            {item.date}
                          </span>
                        )}
                      </div>
                    </td>
                  )}

                  <td className="py-2.5 px-3">
                    {item.module === 'IPFT' ? (
                      ipftResCat === 'Failed' ? (
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold border ${
                          isLight
                            ? 'bg-rose-100 text-rose-800 border-rose-300'
                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        }`}>
                          <XCircle className="w-3 h-3 text-rose-500" />
                          <span>Failed</span>
                        </span>
                      ) : (
                        <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold border ${
                          isLight
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}>
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                          <span>Passed</span>
                        </span>
                      )
                    ) : (
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold ${
                          isDistinction
                            ? isLight
                              ? 'bg-amber-100 text-amber-800 border border-amber-300'
                              : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                            : isLight
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {isDistinction ? (
                          <Award className="w-3 h-3 text-amber-500" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                        )}
                        <span>{item.grade}</span>
                      </span>
                    )}
                  </td>

                  {selectedModule === 'IPFT' && (
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded border ${
                          appearanceCount >= 2
                            ? isLight
                              ? 'bg-cyan-50 text-cyan-800 border-cyan-300'
                              : 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30'
                            : appearanceCount === 1
                            ? isLight
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                            : isLight
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                        title={`${selectedIpftYear || ''} ${selectedIpftBiannual || ''}-এ মোট ${appearanceCount} বার উপস্থিত হয়েছেন`}
                      >
                        {appearanceCount} বার
                      </span>
                    </td>
                  )}

                  {isSpdMarchSelected && (
                    <td className="py-2.5 px-3 text-center">
                      <span
                        className={`inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded border ${
                          spdMarchCount >= 4
                            ? isLight
                              ? 'bg-amber-50 text-amber-800 border-amber-300'
                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : spdMarchCount === 3
                            ? isLight
                              ? 'bg-violet-50 text-violet-800 border-violet-300'
                              : 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                            : spdMarchCount === 2
                            ? isLight
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : spdMarchCount === 1
                            ? isLight
                              ? 'bg-sky-50 text-sky-800 border-sky-300'
                              : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            : isLight
                            ? 'bg-slate-100 text-slate-600 border-slate-200'
                            : 'bg-slate-800 text-slate-400 border-slate-700'
                        }`}
                        title={`${selectedSpdMarchYear || ''} সালে মোট ${spdMarchCount} বার ${selectedModule ? getModuleConfig(selectedModule).label : 'Spd March'} সম্পন্ন করেছেন`}
                      >
                        {spdMarchCount === 1
                          ? 'একবার (১)'
                          : spdMarchCount === 2
                          ? 'দুইবার (২)'
                          : spdMarchCount === 3
                          ? 'তিনবার (৩)'
                          : spdMarchCount === 4
                          ? 'চারবার (৪)'
                          : `${spdMarchCount} বার`}
                      </span>
                    </td>
                  )}

                  {selectedModule !== 'IPFT' && (
                    <>
                      <td className={`py-2.5 px-3 font-mono text-[11px] ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        <span title={item.scoreDetails}>{item.scoreDetails}</span>
                      </td>
                      <td className={`py-2.5 px-3 text-[11px] ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                        <div className={`flex items-center gap-1 font-mono ${isLight ? 'text-slate-800' : 'text-slate-300'}`}>
                          <Calendar className="w-3 h-3 text-emerald-500 shrink-0" />
                          <span>{item.date}</span>
                        </div>
                        {item.location && (
                          <div className={`flex items-center gap-1 text-[10px] truncate max-w-[180px] ${
                            isLight ? 'text-slate-500' : 'text-slate-400'
                          }`}>
                            <MapPin className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                            <span className="truncate">{item.location}</span>
                          </div>
                        )}
                      </td>
                    </>
                  )}

                  <td className="py-2.5 px-3">
                    <InlineRemarksCell
                      value={item.remarks || ''}
                      onSave={(val) => handleQuickSaveTrgRecordRemarks(item, val)}
                      isLight={isLight}
                      readOnly={isGuest}
                      placeholder="+ মন্তব্য"
                      minWidthClass="w-32 sm:w-40"
                    />
                  </td>

                  <td className="py-2.5 px-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {!isGuest ? (
                        <>
                          {isSpdMarchSelected && (
                            <button
                              type="button"
                              onClick={() =>
                                handleOpenAddModal(selectedModule, {
                                  snkNo: item.snkNo,
                                  boardDate: getDefaultDateForSpdMarchYear(selectedSpdMarchYear),
                                })
                              }
                              className={`p-1.5 rounded transition-colors cursor-pointer ${
                                isLight
                                  ? 'hover:bg-sky-100 text-slate-400 hover:text-sky-700'
                                  : 'hover:bg-sky-500/20 text-slate-500 hover:text-sky-400'
                              }`}
                              title={`${selectedSpdMarchYear}-এ আরও একটি ${selectedModule ? getModuleConfig(selectedModule).label : 'Spd March'} যুক্ত করুন`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => startInlineEditRecord(item)}
                            className={`p-1.5 rounded transition-colors cursor-pointer ${
                              isLight
                                ? 'hover:bg-emerald-100 text-slate-400 hover:text-emerald-700'
                                : 'hover:bg-emerald-500/20 text-slate-500 hover:text-emerald-400'
                            }`}
                            title="সরাসরি এডিট করুন"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteRecord(item.id, item.name)}
                            className={`p-1.5 rounded transition-colors cursor-pointer ${
                              isLight
                                ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                            }`}
                            title="মুছে ফেলুন"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <span className={`text-xs ${isLight ? 'text-slate-400' : 'text-slate-600'}`}>—</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  return (
    <div className="space-y-4 pb-12 animate-fadeIn">
      {/* 1. Header Bar: Minimal, Direct & Clean */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border p-4 rounded-xl shadow-sm ${
        isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
      }`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 shrink-0">
            <Target className="w-5 h-5" />
          </div>
          <div>
            <h1 className={`text-lg font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
              Training State (প্রশিক্ষণ স্টেটাস)
            </h1>
            <p className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
              10 Medium Regiment Artillery — RET, IPFT, Spd March, Grenade &amp; Annual Firing
            </p>
          </div>
        </div>
      </div>

      {tableMissing && (
        <div className={`p-3 rounded-xl border text-xs ${
          isLight ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-amber-950/30 border-amber-500/40 text-amber-200'
        }`}>
          Supabase `trg_state` ডাটাবেজ সংযোগে সমস্যা রয়েছে। অনুগ্রহ করে রিফ্রেশ করুন।
        </div>
      )}

      {/* 2. Main Layout: Left Sidebar (RET, IPFT -> Year -> 1st/2nd Biannual, Gren Firing, Firing) & Right State Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* LEFT PANEL: Module Directory (like Course & Cadre) */}
        <div className={`lg:col-span-4 border rounded-xl p-3.5 space-y-3 ${
          isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
        }`}>
          <div className={`flex items-center justify-between pb-2 border-b gap-2 ${
            isLight ? 'border-slate-200' : 'border-slate-800'
          }`}>
            <div className="flex items-center gap-1.5 min-w-0">
              <Layers className="w-4 h-4 text-emerald-500 shrink-0" />
              <h2 className={`text-xs font-bold uppercase tracking-wider truncate ${
                isLight ? 'text-slate-900' : 'text-white'
              }`}>
                প্রশিক্ষণ মডিউল তালিকা
              </h2>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {!isGuest && (
                <button
                  type="button"
                  onClick={handleOpenNewModuleModal}
                  className="px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1 cursor-pointer shadow-xs"
                  title="নতুন প্রশিক্ষণ মডিউল তৈরি করুন"
                >
                  <Plus className="w-3 h-3" />
                  <span>নতুন মডিউল</span>
                </button>
              )}
              <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border shrink-0 ${
                isLight
                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                  : 'bg-slate-800 text-slate-300 border-slate-700'
              }`}>
                মোট {syncedRecords.length}
              </span>
            </div>
          </div>

          <div className="space-y-1.5">
            {modules.map((m) => {
              if (m.id === 'IPFT') {
                const isIpftActive = selectedModule === 'IPFT';

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={handleSelectIpftModule}
                    className={`w-full text-left p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      isIpftActive
                        ? isLight
                          ? 'bg-emerald-50 border-emerald-500 shadow-xs'
                          : 'bg-slate-800 border-emerald-500/70 shadow-xs'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                        : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className={`text-xs font-semibold truncate ${
                        isIpftActive
                          ? isLight ? 'text-emerald-900 font-bold' : 'text-emerald-400 font-bold'
                          : isLight ? 'text-slate-900' : 'text-white'
                      }`}>
                        {m.label}
                      </div>
                      <div className={`text-[10px] truncate mt-0.5 ${
                        isLight ? 'text-slate-500' : 'text-slate-400'
                      }`}>
                        {m.full}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${
                        isIpftActive
                          ? isLight
                            ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                          : isLight
                          ? 'bg-white text-slate-700 border-slate-200'
                          : 'bg-slate-900 text-slate-300 border-slate-800'
                      }`}>
                        {moduleCounts.IPFT} জন
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform ${
                          isIpftActive
                            ? 'text-emerald-500 translate-x-0.5'
                            : isLight ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      />
                    </div>
                  </button>
                );
              }

              // Spd March & Gren Firing: direct yearly date-group module selection (year switcher is inside right panel)
              if (isYearlyDateGroupModule(m.id)) {
                const isSpdActive =
                  selectedModule !== null &&
                  selectedModule.trim().toLowerCase() === m.id.trim().toLowerCase();
                const isGren = isGrenFiringModule(m.id);

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => handleSelectSpdMarchModule(m.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      isSpdActive
                        ? isGren
                          ? isLight
                            ? 'bg-rose-50 border-rose-500 shadow-xs'
                            : 'bg-slate-800 border-rose-500/70 shadow-xs'
                          : isLight
                          ? 'bg-sky-50 border-sky-500 shadow-xs'
                          : 'bg-slate-800 border-sky-500/70 shadow-xs'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                        : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className={`text-xs font-semibold truncate ${
                        isSpdActive
                          ? isGren
                            ? isLight ? 'text-rose-900 font-bold' : 'text-rose-400 font-bold'
                            : isLight ? 'text-sky-900 font-bold' : 'text-sky-400 font-bold'
                          : isLight ? 'text-slate-900' : 'text-white'
                      }`}>
                        {m.label}
                      </div>
                      <div className={`text-[10px] truncate mt-0.5 ${
                        isLight ? 'text-slate-500' : 'text-slate-400'
                      }`}>
                        {m.full}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${
                        isSpdActive
                          ? isGren
                            ? isLight
                              ? 'bg-rose-100 text-rose-900 border-rose-300'
                              : 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                            : isLight
                            ? 'bg-sky-100 text-sky-900 border-sky-300'
                            : 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                          : isLight
                          ? 'bg-white text-slate-700 border-slate-200'
                          : 'bg-slate-900 text-slate-300 border-slate-800'
                      }`}>
                        {isGren
                          ? `${moduleCounts[m.id] || 0} বার`
                          : `${Math.max(
                              moduleCounts[m.id] || 0,
                              computeSpdMarchTotalRow(
                                (spdMarchStateByYear['2026'] || INITIAL_SPD_MARCH_STATE_2026).rows
                              ).atnd
                            )} জন`}
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform ${
                          isSpdActive
                            ? `${isGren ? 'text-rose-500' : 'text-sky-500'} translate-x-0.5`
                            : isLight ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      />
                    </div>
                  </button>
                );
              }

              // RET (Official RET State Sheet + Non-Attended List + Board Pass/Fail)
              if (m.id === 'RET') {
                const isRetSelected = selectedModule === 'RET';
                const retCount = Math.max(
                  moduleCounts.RET || 0,
                  computeRetTotalRow((retStateByYear['2026'] || INITIAL_RET_STATE_2026).rows).atnd
                );

                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={handleSelectRetModule}
                    className={`w-full text-left p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      isRetSelected
                        ? isLight
                          ? 'bg-amber-50 border-amber-500 shadow-xs'
                          : 'bg-slate-800 border-amber-500/70 shadow-xs'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                        : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className={`text-xs font-semibold truncate ${
                        isRetSelected
                          ? isLight ? 'text-amber-900 font-bold' : 'text-amber-400 font-bold'
                          : isLight ? 'text-slate-900' : 'text-white'
                      }`}>
                        {m.label}
                      </div>
                      <div className={`text-[10px] truncate mt-0.5 ${
                        isLight ? 'text-slate-500' : 'text-slate-400'
                      }`}>
                        {m.full}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${
                        isRetSelected
                          ? isLight
                            ? 'bg-amber-100 text-amber-900 border-amber-300'
                            : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : isLight
                          ? 'bg-white text-slate-700 border-slate-200'
                          : 'bg-slate-900 text-slate-300 border-slate-800'
                      }`}>
                        {retCount} জন
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform ${
                          isRetSelected
                            ? 'text-amber-500 translate-x-0.5'
                            : isLight ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      />
                    </div>
                  </button>
                );
              }

              // Firing & Custom Modules
              const isSelected = selectedModule === m.id;
              const count = moduleCounts[m.id] || 0;

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectSimpleModule(m.id)}
                  className={`w-full text-left p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                    isSelected
                      ? isLight
                        ? 'bg-emerald-50 border-emerald-500 shadow-xs'
                        : 'bg-slate-800 border-emerald-500/70 shadow-xs'
                      : isLight
                      ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                      : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/40 hover:border-slate-700'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className={`text-xs font-semibold truncate ${
                      isSelected
                        ? isLight ? 'text-emerald-900 font-bold' : 'text-emerald-400 font-bold'
                        : isLight ? 'text-slate-900' : 'text-white'
                    }`}>
                      {m.label}
                    </div>
                    <div className={`text-[10px] truncate mt-0.5 ${
                      isLight ? 'text-slate-500' : 'text-slate-400'
                    }`}>
                      {m.full}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${
                      isSelected
                        ? isLight
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : isLight
                        ? 'bg-white text-slate-700 border-slate-200'
                        : 'bg-slate-900 text-slate-300 border-slate-800'
                    }`}>
                      {count} জন
                    </span>
                    <ChevronRight
                      className={`w-3.5 h-3.5 transition-transform ${
                        isSelected
                          ? 'text-emerald-500 translate-x-0.5'
                          : isLight ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* RIGHT PANEL: Training State (hidden until clicked) */}
        <div className="lg:col-span-8 space-y-3">
          {!isStateVisible ? (
            <div className={`border rounded-xl p-10 text-center space-y-3 ${
              isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
            }`}>
              <div className={`w-12 h-12 mx-auto rounded-xl flex items-center justify-center ${
                isLight
                  ? 'bg-emerald-50 text-emerald-600 border border-emerald-200'
                  : 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
              }`}>
                <Target className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  {isSpdMarchSelected
                    ? `${selectedModule ? getModuleConfig(selectedModule).label : 'Spd March'}-এর বছর (Year) নির্বাচন করুন`
                    : 'প্রশিক্ষণ স্টেট দেখতে বাম পাশ থেকে নির্বাচন করুন'}
                </h3>
                <p className={`text-xs max-w-md mx-auto ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {isSpdMarchSelected
                    ? `বাম পাশে ${selectedModule ? getModuleConfig(selectedModule).label : 'Spd March'}-এর নিচে যেকোনো বছরে ক্লিক করলে ওই বছরের একবার, দুইবার, তিনবার, চারবার ও এখনো করেনি স্টেট দেখতে পারবেন।`
                    : 'বাম পাশ থেকে IPFT, RET, Gren Firing, Spd March অথবা Firing-এ ক্লিক করলে স্টেট প্রদর্শিত হবে।'}
                </p>
              </div>
            </div>
          ) : selectedModule === 'IPFT' ? (
            /* ==================== IPFT RIGHT PANEL: Step 1 (Years) -> Step 2 (Biannual) -> Step 3 (Details) ==================== */
            !selectedIpftYear ? (
              <div className={`border rounded-xl p-5 space-y-4 ${
                isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
              }`}>
                <div className={`pb-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                  <h2 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    IPFT — বছর নির্বাচন করুন
                  </h2>
                  <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                    Individual Physical Fitness Test — একটি বছরে ক্লিক করুন
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {ipftYears.map((yr) => {
                    const yrTotal = ipftTreeCounts.byYear[yr] || 0;
                    return (
                      <button
                        key={yr}
                        type="button"
                        onClick={() => handleSelectIpftYear(yr)}
                        className={`group rounded-xl border p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isLight
                            ? 'bg-slate-50 border-slate-200 hover:bg-emerald-50 hover:border-emerald-400 shadow-xs'
                            : 'bg-slate-950/70 border-slate-800 hover:bg-emerald-950/30 hover:border-emerald-500/50'
                        }`}
                      >
                        <div className="space-y-1">
                          <div className={`text-xl font-bold font-mono tracking-tight ${
                            isLight ? 'text-slate-900 group-hover:text-emerald-800' : 'text-white group-hover:text-emerald-300'
                          }`}>
                            {yr}
                          </div>
                          <div className={`text-xs font-medium ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {yrTotal} জন
                          </div>
                        </div>
                        <ChevronRight className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                          isLight ? 'text-slate-400 group-hover:text-emerald-600' : 'text-slate-500 group-hover:text-emerald-400'
                        }`} />
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : !selectedIpftBiannual ? (
              <div className={`border rounded-xl p-5 space-y-4 ${
                isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
              }`}>
                <div className={`flex items-center justify-between gap-3 pb-3 border-b ${
                  isLight ? 'border-slate-200' : 'border-slate-800'
                }`}>
                  <div>
                    <h2 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      IPFT — {selectedIpftYear}
                    </h2>
                    <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      বাই-অ্যানুয়াল নির্বাচন করুন (1st Biannual / 2nd Biannual)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIpftYear(null);
                      setSelectedIpftBiannual(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                      isLight
                        ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                        : 'bg-slate-950 hover:bg-slate-800 border-slate-800 text-slate-300'
                    }`}
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>বছর</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(
                    [
                      {
                        id: '1st Biannual' as TrgBiannualType,
                        sub: 'Jan – Jun (১ম বাই-অ্যানুয়াল)',
                        count: ipftTreeCounts.byYearBiannual[selectedIpftYear]?.['1st Biannual'] || 0,
                      },
                      {
                        id: '2nd Biannual' as TrgBiannualType,
                        sub: 'Jul – Dec (২য় বাই-অ্যানুয়াল)',
                        count: ipftTreeCounts.byYearBiannual[selectedIpftYear]?.['2nd Biannual'] || 0,
                      },
                    ]
                  ).map((bi) => (
                    <button
                      key={bi.id}
                      type="button"
                      onClick={() => handleSelectIpftBiannual(selectedIpftYear, bi.id)}
                      className={`group rounded-xl border p-4 text-left transition-all cursor-pointer flex items-center justify-between gap-3 ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 hover:bg-emerald-50 hover:border-emerald-400 shadow-xs'
                          : 'bg-slate-950/70 border-slate-800 hover:bg-emerald-950/30 hover:border-emerald-500/50'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className={`text-base font-bold ${
                          isLight ? 'text-slate-900 group-hover:text-emerald-800' : 'text-white group-hover:text-emerald-300'
                        }`}>
                          {bi.id}
                        </div>
                        <div className={`text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          {bi.sub} · <span className="font-mono font-semibold">{bi.count} জন</span>
                        </div>
                      </div>
                      <ChevronRight className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                        isLight ? 'text-slate-400 group-hover:text-emerald-600' : 'text-slate-500 group-hover:text-emerald-400'
                      }`} />
                    </button>
                  ))}
                </div>
              </div>
            ) : (
            <div className="space-y-3">
              {/* IPFT Header, View Mode Switcher & Official Sheet Controls */}
              <div className={`border rounded-xl p-4 space-y-3 ${
                isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
              }`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-slate-200 dark:border-slate-800">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedIpftBiannual(null);
                          setIpftBoardFilter('');
                        }}
                        className={`px-2 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                          isLight
                            ? 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700'
                            : 'bg-slate-950 hover:bg-slate-800 border-slate-800 text-slate-300'
                        }`}
                        title={`${selectedIpftYear}-এর বাই-অ্যানুয়ালে ফিরে যান`}
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>{selectedIpftYear}</span>
                      </button>
                      <h2 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        {ipftViewMode === 'state'
                          ? activeIpftState.title
                          : `IPFT — ${selectedIpftYear} (${selectedIpftBiannual})`}
                      </h2>
                      <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                        isLight
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}>
                        {ipftViewMode === 'state'
                          ? `${activeIpftTotalRow.atnd} জন অংশগ্রহণ`
                          : `${activeIpftStats.total} জন`}
                      </span>
                    </div>
                    <p className={`text-xs mt-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      {ipftViewMode === 'state'
                        ? `DATE: ${formatIpftDateDDMMYYYY(
                            isEditingIpftMatrix ? draftIpftDate : activeIpftState.date
                          )} · ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি`
                        : `${
                            selectedIpftBiannual === '1st Biannual'
                              ? 'Jan – Jun (১ম বাই-অ্যানুয়াল)'
                              : 'Jul – Dec (২য় বাই-অ্যানুয়াল)'
                          }${activeBoardObj ? ` · বোর্ড: ${activeBoardObj.boardName}` : ' · সকল বোর্ড'}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                    <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs ${
                      isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
                    }`}>
                      <button
                        type="button"
                        onClick={() => setIpftViewMode('state')}
                        className={`px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer ${
                          ipftViewMode === 'state'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        IPFT State শিট
                      </button>
                      <button
                        type="button"
                        onClick={() => setIpftViewMode('boards')}
                        className={`px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer ${
                          ipftViewMode === 'boards'
                            ? 'bg-emerald-600 text-white shadow-xs'
                            : isLight
                            ? 'text-slate-600 hover:text-slate-900'
                            : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        বোর্ড ও রেকর্ড ({ipftRecordsInBiannual.length})
                      </button>
                    </div>

                    {ipftViewMode === 'state' ? (
                      <>
                        <button
                          type="button"
                          disabled={isDownloadingIpftPdf}
                          onClick={async () => {
                            if (isDownloadingIpftPdf) return;
                            setIsDownloadingIpftPdf(true);
                            try {
                              await downloadIpftStatePdf(
                                isEditingIpftMatrix
                                  ? { ...activeIpftState, date: draftIpftDate, rows: draftIpftRows }
                                  : activeIpftState
                              );
                              showNotification('IPFT স্টেট PDF ডাউনলোড সম্পন্ন হয়েছে।');
                            } catch (err) {
                              console.error('IPFT PDF download failed:', err);
                              showNotification('PDF ডাউনলোড ব্যর্থ হয়েছে।');
                            } finally {
                              setIsDownloadingIpftPdf(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>{isDownloadingIpftPdf ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              downloadIpftStateExcel(
                                isEditingIpftMatrix
                                  ? { ...activeIpftState, date: draftIpftDate, rows: draftIpftRows }
                                  : activeIpftState
                              );
                              showNotification('IPFT স্টেট Excel ডাউনলোড সম্পন্ন হয়েছে।');
                            } catch (err) {
                              console.error('IPFT Excel download failed:', err);
                            }
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                          <span>Excel</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsIpftPrintOpen(true)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                          title="অফিসিয়াল A4 প্রিভিউ ও প্রিন্ট"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>প্রিভিউ / প্রিন্ট</span>
                        </button>
                      </>
                    ) : (
                      !isGuest && (
                        <>
                          {activeBoardObj && (
                            <>
                              <button
                                type="button"
                                onClick={(e) => handleOpenEditBoardModal(activeBoardObj, e)}
                                className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                  isLight
                                    ? 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                                    : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                                }`}
                                title="বোর্ডের নাম/তারিখ এডিট করুন"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              {activeBoardObj.boardDefId && activeBoardObj.total === 0 && (
                                <button
                                  type="button"
                                  onClick={(e) => handleDeleteEmptyBoard(activeBoardObj, e)}
                                  className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                                    isLight
                                      ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border-rose-200'
                                      : 'bg-rose-950/30 hover:bg-rose-900/40 text-rose-400 border-rose-500/30'
                                  }`}
                                  title="ফাঁকা বোর্ড মুছুন"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          )}
                          <button
                            type="button"
                            onClick={handleOpenNewBoardModal}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                              isLight
                                ? 'bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-300'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                            }`}
                          >
                            <ClipboardList className="w-3.5 h-3.5 text-emerald-500" />
                            <span>নতুন বোর্ড</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenAddModal('IPFT')}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>এন্ট্রি করুন</span>
                          </button>
                        </>
                      )
                    )}
                  </div>
                </div>

                {/* Boards Tab Subheader & Summary Boxes */}
                {ipftViewMode === 'boards' && (
                  <>
                    {boardsInSelectedYearBiannual.length > 0 && (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-[11px] font-semibold mr-1 ${
                          isLight ? 'text-slate-600' : 'text-slate-400'
                        }`}>
                          বোর্ড:
                        </span>
                        <button
                          type="button"
                          onClick={() => setIpftBoardFilter('')}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                            ipftBoardFilter === ''
                              ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
                              : isLight
                              ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
                          }`}
                        >
                          সকল বোর্ড ({boardsInSelectedYearBiannual.length})
                        </button>
                        {boardsInSelectedYearBiannual.map((board) => {
                          const isSel = activeBoardObj?.key === board.key;
                          const displayDate = board.boardDate || board.maxDate || '';
                          return (
                            <button
                              key={board.key}
                              type="button"
                              onClick={() => setIpftBoardFilter(isSel ? '' : board.key)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                                isSel
                                  ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
                                  : isLight
                                  ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
                              }`}
                            >
                              <span>{board.boardName}</span>
                              {displayDate && (
                                <span className={`text-[10px] font-mono ${
                                  isSel ? 'text-emerald-100' : isLight ? 'text-slate-500' : 'text-slate-400'
                                }`}>
                                  ({displayDate})
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          {
                            key: 'Appeared' as IpftResultFilter,
                            label: 'Appeared (উপস্থিত)',
                            val: activeIpftStats.appeared,
                            activeCls: 'border-cyan-500 bg-cyan-500/15 text-cyan-400',
                            baseCls: isLight
                              ? 'bg-slate-50 border-slate-200 text-cyan-700 hover:border-cyan-400'
                              : 'bg-slate-950/70 border-slate-800 text-cyan-400 hover:border-cyan-500/40',
                          },
                          {
                            key: 'Passed' as IpftResultFilter,
                            label: 'Passed (উত্তীর্ণ)',
                            val: activeIpftStats.passed,
                            activeCls: 'border-emerald-500 bg-emerald-500/15 text-emerald-400',
                            baseCls: isLight
                              ? 'bg-slate-50 border-slate-200 text-emerald-700 hover:border-emerald-400'
                              : 'bg-slate-950/70 border-slate-800 text-emerald-400 hover:border-emerald-500/40',
                          },
                          {
                            key: 'Failed' as IpftResultFilter,
                            label: 'Failed (অনুত্তীর্ণ)',
                            val: activeIpftStats.failed,
                            activeCls: 'border-rose-500 bg-rose-500/15 text-rose-400',
                            baseCls: isLight
                              ? 'bg-slate-50 border-slate-200 text-rose-700 hover:border-rose-400'
                              : 'bg-slate-950/70 border-slate-800 text-rose-400 hover:border-rose-500/40',
                          },
                        ]
                      ).map((box) => {
                        const isActive = ipftResultFilter === box.key;
                        return (
                          <button
                            key={box.key}
                            type="button"
                            onClick={() => {
                              setIpftAppearanceFilter((prev) => (prev === '0' ? 'All' : prev));
                              setIpftResultFilter(isActive ? 'All' : box.key);
                            }}
                            className={`rounded-lg border p-2.5 text-left transition-all cursor-pointer ${
                              isActive ? box.activeCls : box.baseCls
                            }`}
                          >
                            <div className="text-lg font-bold font-mono tabular-nums leading-none">
                              {box.val}
                            </div>
                            <div className={`text-[10px] font-medium mt-1 ${
                              isLight ? 'text-slate-600' : 'text-slate-400'
                            }`}>
                              {box.label}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {ipftViewMode === 'state' ? (
                <div className="space-y-3">
                  {/* 1. OFFICIAL IPFT STATE 15-COLUMN BATTERY MATRIX TABLE */}
                  <div className={`border rounded-xl overflow-hidden shadow-sm ${
                    isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                  }`}>
                    <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b ${
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/70 border-slate-800'
                    }`}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-xs font-bold tracking-wide ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          {activeIpftState.title}
                        </span>
                        <span className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          তারিখ:
                        </span>
                        <input
                          type="date"
                          disabled={isGuest}
                          value={isEditingIpftMatrix ? draftIpftDate : activeIpftState.date}
                          onChange={(e) => handleIpftStateDateChange(e.target.value)}
                          className={`px-2 py-1 rounded border text-[11px] font-mono focus:outline-none focus:border-emerald-500 ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-800'
                              : 'bg-slate-900 border-slate-700 text-slate-200'
                          }`}
                        />
                      </div>

                      {!isGuest && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={handleSyncIpftMatrixFromLiveDb}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              isLight
                                ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                                : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                            }`}
                            title="মাস্টার পার্সোনেল ও IPFT বোর্ড থেকে সংখ্যা গণনা করুন"
                          >
                            <RefreshCw className="w-3 h-3 text-cyan-500" />
                            <span>Live DB Sync</span>
                          </button>

                          {isEditingIpftMatrix ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setIsEditingIpftMatrix(false)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                  isLight
                                    ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                                }`}
                              >
                                বাতিল
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={handleSaveIpftMatrix}
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>সংরক্ষণ</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={handleStartEditIpftMatrix}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                                isLight
                                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                                  : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>সংখ্যা এডিট</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {!isEditingIpftMatrix && (
                      <div className={`px-4 py-1.5 border-b text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                        isLight
                          ? 'bg-emerald-50/60 border-slate-200 text-emerald-900'
                          : 'bg-emerald-500/5 border-slate-800 text-emerald-300/90'
                      }`}>
                        <span>
                          যেকোনো সংখ্যা বক্সে ক্লিক করলে নিচে সেই ক্যাটাগরীর নমিনাল তালিকা দেখাবে।
                        </span>
                        {selectedIpftMatrixCell !== null && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedIpftMatrixCell(null);
                              setIpftFailedBtyFilter('All');
                              setIpftNaBtyFilter('All');
                            }}
                            className={`px-2 py-0.5 rounded font-semibold border cursor-pointer transition-colors ${
                              isLight
                                ? 'bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100'
                                : 'bg-slate-900 border-emerald-500/40 text-emerald-300 hover:bg-emerald-500/20'
                            }`}
                          >
                            উভয় তালিকা (ফেল ও অনুপস্থিত) দেখুন
                          </button>
                        )}
                      </div>
                    )}

                    {/* 15-Column Interactive Battery Matrix */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-center text-xs border-collapse">
                        <thead>
                          <tr className={`border-b text-[10px] font-mono font-bold uppercase tracking-wider ${
                            isLight
                              ? 'border-slate-300 bg-slate-100 text-slate-800'
                              : 'border-slate-700 bg-slate-950 text-slate-200'
                          }`}>
                            <th className="py-2.5 px-2 text-left border-r border-slate-200 dark:border-slate-800">BTY</th>
                            <th className="py-2.5 px-1">POSTED</th>
                            <th className="py-2.5 px-1">ATTS</th>
                            <th className="py-2.5 px-1">MSN</th>
                            <th className="py-2.5 px-1">CAT-C</th>
                            <th className="py-2.5 px-1">NCE/U</th>
                            <th className="py-2.5 px-1">45-OVER</th>
                            <th className="py-2.5 px-1">OFFR</th>
                            <th className={`py-2.5 px-1 ${isLight ? 'bg-slate-200/70' : 'bg-slate-800/70'}`}>TOTUL OUT</th>
                            <th className={`py-2.5 px-1 ${isLight ? 'bg-cyan-50 text-cyan-900' : 'bg-cyan-500/10 text-cyan-300'}`}>PRESENT</th>
                            <th className={`py-2.5 px-1 ${isLight ? 'bg-indigo-50 text-indigo-900' : 'bg-indigo-500/10 text-indigo-300'}`}>ATND</th>
                            <th className={`py-2.5 px-1 ${isLight ? 'bg-amber-50 text-amber-900' : 'bg-amber-500/10 text-amber-300'}`}>NOT ATND</th>
                            <th className={`py-2.5 px-1 ${isLight ? 'bg-emerald-50 text-emerald-900' : 'bg-emerald-500/10 text-emerald-300'}`}>PASSED</th>
                            <th className={`py-2.5 px-1 ${isLight ? 'bg-rose-50 text-rose-900' : 'bg-rose-500/10 text-rose-300'}`}>FAILED</th>
                            <th className="py-2.5 px-1.5">Rmk</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${
                          isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800 text-slate-200'
                        }`}>
                          {activeIpftComputedRows.map((row) => {
                            const isFilteredBty = selectedIpftMatrixCell?.battery === row.battery;
                            const isBoxActive = (col: IpftMatrixColumnKey) =>
                              !isEditingIpftMatrix &&
                              selectedIpftMatrixCell?.battery === row.battery &&
                              selectedIpftMatrixCell?.column === col;

                            const renderIpftBox = (
                              col: IpftMatrixColumnKey,
                              val: number,
                              editableField?: 'posted' | 'atts' | 'msn' | 'catC' | 'nceU' | 'over45' | 'offr' | 'passed' | 'failed',
                              baseBgCls = ''
                            ) => {
                              if (isEditingIpftMatrix && editableField) {
                                return (
                                  <td className={`py-2 px-1 ${baseBgCls}`}>
                                    <input
                                      type="number"
                                      min={0}
                                      value={val}
                                      onChange={(e) => handleUpdateDraftIpftCell(row.battery, editableField, e.target.value)}
                                      className={`w-11 px-1 py-0.5 text-center font-mono text-xs rounded border focus:outline-none focus:border-emerald-500 ${
                                        isLight
                                          ? 'bg-white border-slate-300 text-slate-900'
                                          : 'bg-slate-950 border-slate-700 text-white'
                                      }`}
                                    />
                                  </td>
                                );
                              }
                              const active = isBoxActive(col);
                              return (
                                <td className={`p-0.5 ${baseBgCls}`}>
                                  <button
                                    type="button"
                                    disabled={isEditingIpftMatrix}
                                    onClick={() => handleSelectIpftMatrixCell(row.battery, col)}
                                    title={`${row.battery} — ${IPFT_MATRIX_COLUMN_META[col].shortLabel} নমিনাল তালিকা দেখতে ক্লিক করুন`}
                                    className={`w-full py-1.5 px-1 rounded font-mono font-semibold tabular-nums transition-all ${
                                      isEditingIpftMatrix
                                        ? 'cursor-default opacity-75'
                                        : 'cursor-pointer hover:ring-1 hover:ring-emerald-400/80 hover:bg-emerald-500/10'
                                    } ${
                                      active
                                        ? 'ring-2 ring-emerald-500 bg-emerald-500/20 font-extrabold shadow-xs'
                                        : ''
                                    }`}
                                  >
                                    {padIpftTwoDigits(val)}
                                  </button>
                                </td>
                              );
                            };

                            return (
                              <tr
                                key={row.battery}
                                className={`transition-colors ${
                                  isFilteredBty && !isEditingIpftMatrix
                                    ? isLight
                                      ? 'bg-emerald-50/40'
                                      : 'bg-emerald-500/5'
                                    : ''
                                }`}
                              >
                                <td className={`py-1.5 px-2 text-left font-bold whitespace-nowrap border-r ${
                                  isLight ? 'border-slate-200 text-slate-900' : 'border-slate-800 text-white'
                                }`}>
                                  <button
                                    type="button"
                                    disabled={isEditingIpftMatrix}
                                    onClick={() =>
                                      handleSelectIpftMatrixCell(
                                        isFilteredBty ? 'All' : row.battery,
                                        selectedIpftMatrixCell?.column || 'posted'
                                      )
                                    }
                                    className={`text-left font-bold ${
                                      isEditingIpftMatrix ? '' : 'cursor-pointer hover:text-emerald-500'
                                    }`}
                                  >
                                    {row.battery}
                                  </button>
                                </td>
                                {renderIpftBox('posted', row.posted, 'posted')}
                                {renderIpftBox('atts', row.atts, 'atts')}
                                {renderIpftBox('msn', row.msn, 'msn')}
                                {renderIpftBox('catC', row.catC, 'catC')}
                                {renderIpftBox('nceU', row.nceU, 'nceU')}
                                {renderIpftBox('over45', row.over45, 'over45')}
                                {renderIpftBox('offr', row.offr, 'offr')}
                                {renderIpftBox(
                                  'totalOut',
                                  row.totalOut,
                                  undefined,
                                  isLight ? 'bg-slate-100/80 text-slate-900' : 'bg-slate-800/40 text-slate-100'
                                )}
                                {renderIpftBox(
                                  'present',
                                  row.present,
                                  undefined,
                                  isLight ? 'bg-cyan-50/60 text-cyan-800' : 'bg-cyan-500/5 text-cyan-300'
                                )}
                                {renderIpftBox(
                                  'atnd',
                                  row.atnd,
                                  undefined,
                                  isLight ? 'bg-indigo-50/60 text-indigo-800' : 'bg-indigo-500/5 text-indigo-300'
                                )}
                                {renderIpftBox(
                                  'notAtnd',
                                  row.notAtnd,
                                  undefined,
                                  isLight ? 'bg-amber-50/70 text-amber-800' : 'bg-amber-500/10 text-amber-300'
                                )}
                                {renderIpftBox(
                                  'passed',
                                  row.passed,
                                  'passed',
                                  isLight ? 'bg-emerald-50/50 text-emerald-800' : 'bg-emerald-500/5 text-emerald-300'
                                )}
                                {renderIpftBox(
                                  'failed',
                                  row.failed,
                                  'failed',
                                  isLight ? 'bg-rose-50/50 text-rose-800' : 'bg-rose-500/5 text-rose-300'
                                )}
                                <td className="py-2 px-1.5">
                                  {isEditingIpftMatrix ? (
                                    <input
                                      type="text"
                                      value={row.rmk}
                                      onChange={(e) => handleUpdateDraftIpftCell(row.battery, 'rmk', e.target.value)}
                                      placeholder="Rmk"
                                      className={`w-16 px-1.5 py-0.5 text-xs rounded border focus:outline-none focus:border-emerald-500 ${
                                        isLight
                                          ? 'bg-white border-slate-300 text-slate-900'
                                          : 'bg-slate-950 border-slate-700 text-white'
                                      }`}
                                    />
                                  ) : (
                                    <span className="text-[11px]">{row.rmk || '—'}</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}

                          {/* Total Row */}
                          <tr className={`border-t-2 font-bold ${
                            isLight
                              ? 'border-slate-300 bg-slate-100 text-slate-900'
                              : 'border-slate-700 bg-slate-950 text-white'
                          }`}>
                            <td className="py-2 px-2 text-left font-extrabold border-r border-slate-200 dark:border-slate-800">
                              <button
                                type="button"
                                disabled={isEditingIpftMatrix}
                                onClick={() =>
                                  handleSelectIpftMatrixCell(
                                    'All',
                                    selectedIpftMatrixCell?.column || 'posted'
                                  )
                                }
                                className={`font-extrabold ${isEditingIpftMatrix ? '' : 'cursor-pointer hover:text-emerald-500'}`}
                              >
                                Total
                              </button>
                            </td>
                            {(
                              [
                                { col: 'posted', val: activeIpftTotalRow.posted, cls: '' },
                                { col: 'atts', val: activeIpftTotalRow.atts, cls: '' },
                                { col: 'msn', val: activeIpftTotalRow.msn, cls: '' },
                                { col: 'catC', val: activeIpftTotalRow.catC, cls: '' },
                                { col: 'nceU', val: activeIpftTotalRow.nceU, cls: '' },
                                { col: 'over45', val: activeIpftTotalRow.over45, cls: '' },
                                { col: 'offr', val: activeIpftTotalRow.offr, cls: '' },
                                { col: 'totalOut', val: activeIpftTotalRow.totalOut, cls: '' },
                                { col: 'present', val: activeIpftTotalRow.present, cls: 'text-cyan-500' },
                                { col: 'atnd', val: activeIpftTotalRow.atnd, cls: 'text-indigo-400' },
                                { col: 'notAtnd', val: activeIpftTotalRow.notAtnd, cls: 'text-amber-500' },
                                { col: 'passed', val: activeIpftTotalRow.passed, cls: 'text-emerald-500' },
                                { col: 'failed', val: activeIpftTotalRow.failed, cls: 'text-rose-500' },
                              ] as Array<{ col: IpftMatrixColumnKey; val: number; cls: string }>
                            ).map(({ col, val, cls }) => {
                              const active =
                                !isEditingIpftMatrix &&
                                selectedIpftMatrixCell?.battery === 'All' &&
                                selectedIpftMatrixCell?.column === col;
                              return (
                                <td key={col} className={`p-0.5 ${cls}`}>
                                  <button
                                    type="button"
                                    disabled={isEditingIpftMatrix}
                                    onClick={() => handleSelectIpftMatrixCell('All', col)}
                                    title={`Total — ${IPFT_MATRIX_COLUMN_META[col].shortLabel} নমিনাল তালিকা দেখতে ক্লিক করুন`}
                                    className={`w-full py-2 px-1 rounded font-mono font-extrabold tabular-nums transition-all ${
                                      isEditingIpftMatrix
                                        ? 'cursor-default opacity-75'
                                        : 'cursor-pointer hover:ring-1 hover:ring-emerald-400/80 hover:bg-emerald-500/15'
                                    } ${
                                      active
                                        ? 'ring-2 ring-emerald-500 bg-emerald-500/20 shadow-xs'
                                        : ''
                                    }`}
                                  >
                                    {padIpftTwoDigits(val)}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="py-2 px-1.5">—</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 2. NOMINAL ROLL SECTION BELOW MATRIX */}
                  <div ref={ipftNominalSectionRef} className="space-y-3">
                    {selectedIpftMatrixCell &&
                    selectedIpftMatrixCell.column !== 'failed' &&
                    selectedIpftMatrixCell.column !== 'notAtnd' &&
                    ipftCategoryNominalData ? (
                      /* Dynamic Category Nominal Roll Card when user clicks POSTED / ATTS / MSN / CAT-C / NCE/U / 45-OVER / OFFR / TOTUL OUT / PRESENT / ATND / PASSED */
                      <div className={`border rounded-xl overflow-hidden shadow-sm ${
                        isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                        <div className={`px-4 py-3 border-b space-y-2.5 ${
                          isLight ? 'bg-slate-50/80 border-slate-200' : 'bg-slate-950/60 border-slate-800'
                        }`}>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                  {IPFT_MATRIX_COLUMN_META[selectedIpftMatrixCell.column].banglaTitle}
                                </h3>
                                <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
                                  isLight
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                    : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                }`}>
                                  {selectedIpftMatrixCell.battery === 'All'
                                    ? 'সব ব্যাটারী (Total)'
                                    : `${getIpftBanglaBattery(selectedIpftMatrixCell.battery)} (${selectedIpftMatrixCell.battery})`}
                                </span>
                                <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                  isLight
                                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                                    : 'bg-slate-800 text-slate-200 border-slate-700'
                                }`}>
                                  ম্যাট্রিক্স: {padIpftTwoDigits(ipftCategoryNominalData.matrixCount)} · নমিনাল: {ipftCategoryNominalData.items.length} জন
                                </span>
                              </div>
                              <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                {IPFT_MATRIX_COLUMN_META[selectedIpftMatrixCell.column].description}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                              <button
                                type="button"
                                disabled={isDownloadingIpftPdf}
                                onClick={async () => {
                                  setIsDownloadingIpftPdf(true);
                                  try {
                                    await downloadIpftCategoryNominalPdf({
                                      titleBanner: activeIpftState.title,
                                      dateLabel: formatIpftDateDDMMYYYY(activeIpftState.date),
                                      title: IPFT_MATRIX_COLUMN_META[selectedIpftMatrixCell.column].banglaTitle,
                                      categoryShort: IPFT_MATRIX_COLUMN_META[selectedIpftMatrixCell.column].shortLabel,
                                      batteryLabel:
                                        selectedIpftMatrixCell.battery === 'All'
                                          ? 'সব ব্যাটারী (Total)'
                                          : `${getIpftBanglaBattery(selectedIpftMatrixCell.battery)} (${selectedIpftMatrixCell.battery})`,
                                      items: ipftCategoryNominalData.items,
                                    });
                                    showNotification('নমিনাল তালিকা PDF ডাউনলোড সম্পন্ন।');
                                  } finally {
                                    setIsDownloadingIpftPdf(false);
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  downloadIpftCategoryNominalExcel({
                                    titleBanner: activeIpftState.title,
                                    dateLabel: formatIpftDateDDMMYYYY(activeIpftState.date),
                                    title: IPFT_MATRIX_COLUMN_META[selectedIpftMatrixCell.column].banglaTitle,
                                    categoryShort: IPFT_MATRIX_COLUMN_META[selectedIpftMatrixCell.column].shortLabel,
                                    batteryLabel:
                                      selectedIpftMatrixCell.battery === 'All'
                                        ? 'সব ব্যাটারী (Total)'
                                        : `${getIpftBanglaBattery(selectedIpftMatrixCell.battery)} (${selectedIpftMatrixCell.battery})`,
                                    items: ipftCategoryNominalData.items,
                                  });
                                  showNotification('নমিনাল তালিকা Excel ডাউনলোড সম্পন্ন।');
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                <span>Excel</span>
                              </button>
                              {!isGuest &&
                                (selectedIpftMatrixCell.column === 'catC' ||
                                  selectedIpftMatrixCell.column === 'over45') && (
                                  <button
                                    type="button"
                                    onClick={() => setIsIpftQuickTagOpen((prev) => !prev)}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>
                                      {selectedIpftMatrixCell.column === 'catC'
                                        ? 'CAT-C সদস্য যুক্ত'
                                        : '45-OVER সদস্য যুক্ত'}
                                    </span>
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedIpftMatrixCell(null);
                                  setIpftFailedBtyFilter('All');
                                  setIpftNaBtyFilter('All');
                                }}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                                  isLight
                                    ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                                    : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                ফেল ও অনুপস্থিত তালিকা
                              </button>
                            </div>
                          </div>

                          {/* Quick Tag Picker for CAT-C / 45-OVER */}
                          {isIpftQuickTagOpen &&
                            !isGuest &&
                            (selectedIpftMatrixCell.column === 'catC' ||
                              selectedIpftMatrixCell.column === 'over45') && (
                              <div className={`p-3 rounded-lg border space-y-2 ${
                                isLight
                                  ? 'bg-amber-50/70 border-amber-200'
                                  : 'bg-slate-900 border-amber-500/30'
                              }`}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className={`text-xs font-semibold ${isLight ? 'text-amber-900' : 'text-amber-300'}`}>
                                    ডাটাবেজ থেকে{' '}
                                    {selectedIpftMatrixCell.column === 'catC' ? 'CAT-C' : '45-OVER'}{' '}
                                    তালিকায় সদস্য যুক্ত করুন:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setIsIpftQuickTagOpen(false)}
                                    className="text-slate-400 hover:text-white cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  placeholder="সেনা নং বা নাম লিখে খুঁজুন..."
                                  value={ipftQuickTagSearch}
                                  onChange={(e) => setIpftQuickTagSearch(e.target.value)}
                                  className={`w-full px-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 ${
                                    isLight
                                      ? 'bg-white border-slate-300 text-slate-900'
                                      : 'bg-slate-950 border-slate-700 text-white'
                                  }`}
                                />
                                <div className="max-h-40 overflow-y-auto divide-y divide-slate-800/40">
                                  {ipftQuickTagCandidates.map((p) => (
                                    <div
                                      key={p.id}
                                      className="py-1.5 px-2 flex items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="font-mono font-bold text-amber-500 shrink-0">
                                          {p.snkNo}
                                        </span>
                                        <RankBadge rank={p.rk} trade={p.trade} size="sm" />
                                        <span className="truncate font-medium">{p.name}</span>
                                        <span className="text-[10px] opacity-70 shrink-0">
                                          ({getIpftBanglaBattery(p.battery)})
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleIpftCategoryTag(
                                            selectedIpftMatrixCell.column === 'catC'
                                              ? 'catCSnkNos'
                                              : 'over45SnkNos',
                                            p.snkNo || p.id,
                                            p.name,
                                            'add'
                                          )
                                        }
                                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                                      >
                                        + যুক্ত
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                          {/* Battery Filter Pills & Search */}
                          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
                            <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs flex-wrap ${
                              isLight ? 'bg-white border-slate-200' : 'bg-slate-950 border-slate-800'
                            }`}>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectIpftMatrixCell('All', selectedIpftMatrixCell.column)
                                }
                                className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                  selectedIpftMatrixCell.battery === 'All'
                                    ? 'bg-emerald-600 text-white font-semibold'
                                    : isLight
                                    ? 'text-slate-600 hover:text-slate-900'
                                    : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                সব (
                                {(Object.values(ipftCategoryNominalData.countsByBattery) as number[]).reduce(
                                  (a, b) => a + b,
                                  0
                                )}
                                )
                              </button>
                              {IPFT_BATTERY_ORDER.map((b) => {
                                const isSel = selectedIpftMatrixCell.battery === b;
                                return (
                                  <button
                                    key={b}
                                    type="button"
                                    onClick={() =>
                                      handleSelectIpftMatrixCell(
                                        isSel ? 'All' : b,
                                        selectedIpftMatrixCell.column
                                      )
                                    }
                                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                      isSel
                                        ? 'bg-emerald-600 text-white font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {getIpftBanglaBattery(b)} ({ipftCategoryNominalData.countsByBattery[b]})
                                  </button>
                                );
                              })}
                            </div>

                            <div className="relative">
                              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                isLight ? 'text-slate-400' : 'text-slate-500'
                              }`} />
                              <input
                                type="text"
                                placeholder="সেনা নং, পদবী বা নাম খুঁজুন..."
                                value={ipftCatSearch}
                                onChange={(e) => setIpftCatSearch(e.target.value)}
                                className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 w-full xl:w-56 ${
                                  isLight
                                    ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                                    : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                                }`}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead className="sticky top-0 z-10">
                              <tr className={`border-b text-[11px] font-bold ${
                                isLight
                                  ? 'border-slate-200 bg-slate-100 text-slate-700'
                                  : 'border-slate-800 bg-slate-950 text-slate-300'
                              }`}>
                                <th className="py-2.5 px-3 w-12 text-center">ক্র/নং</th>
                                <th className="py-2.5 px-3">সেনা নং</th>
                                <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                                <th className="py-2.5 px-3">পদবী ও ট্রেড</th>
                                <th className="py-2.5 px-3">নাম</th>
                                <th className="py-2.5 px-3 text-center">ব্যাটারী</th>
                                <th className="py-2.5 px-3 text-center">অবস্থান / বিবরণ</th>
                                <th className="py-2.5 px-3 text-center">ক্যাটাগরী</th>
                                <th className="py-2.5 px-3">মন্তব্য (Remarks)</th>
                                {!isGuest &&
                                  (selectedIpftMatrixCell.column === 'catC' ||
                                    selectedIpftMatrixCell.column === 'over45') && (
                                    <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
                                  )}
                              </tr>
                            </thead>
                            <tbody className={`divide-y ${
                              isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                            }`}>
                              {ipftCategoryNominalData.items.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={
                                      !isGuest &&
                                      (selectedIpftMatrixCell.column === 'catC' ||
                                        selectedIpftMatrixCell.column === 'over45')
                                        ? 10
                                        : 9
                                    }
                                    className={`py-10 text-center text-xs ${
                                      isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                  >
                                    {selectedIpftMatrixCell.column === 'catC' ||
                                    selectedIpftMatrixCell.column === 'over45'
                                      ? `ম্যাট্রিক্সে ${padIpftTwoDigits(
                                          ipftCategoryNominalData.matrixCount
                                        )} জন নির্ধারিত আছে — উপরে "+ যুক্ত" বাটনে ক্লিক করে ডাটাবেজ থেকে সদস্য ট্যাগ করুন।`
                                      : 'এই ক্যাটাগরীতে কোনো সদস্য পাওয়া যায়নি।'}
                                  </td>
                                </tr>
                              ) : (
                                ipftCategoryNominalData.items.map((item, idx) => (
                                  <tr
                                    key={item.key}
                                    className={isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}
                                  >
                                    <td className="py-2 px-3 text-center font-semibold">
                                      {toBanglaDigits(idx + 1)}।
                                    </td>
                                    <td className="py-2 px-3 font-mono font-bold text-amber-500 whitespace-nowrap">
                                      {item.snkNo}
                                    </td>
                                    <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                                      {item.person?.batch || '—'}
                                    </td>
                                    <td className="py-2 px-3 whitespace-nowrap">
                                      <RankBadge rank={item.rk} trade={item.trade} size="sm" />
                                    </td>
                                    <td className="py-2 px-3">
                                      {item.person ? (
                                        <button
                                          type="button"
                                          onClick={() => onViewDossier(item.person!)}
                                          className={`hover:text-emerald-500 hover:underline font-medium text-left cursor-pointer ${
                                            isLight ? 'text-slate-900' : 'text-white'
                                          }`}
                                        >
                                          {item.name}
                                        </button>
                                      ) : (
                                        <span>{item.name}</span>
                                      )}
                                    </td>
                                    <td className="py-2 px-3 text-center whitespace-nowrap">
                                      {getIpftBanglaBattery(item.battery)}
                                    </td>
                                    <td className="py-2 px-3 text-center">
                                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] border ${
                                        isLight
                                          ? 'bg-slate-100 text-slate-700 border-slate-200'
                                          : 'bg-slate-800 text-slate-300 border-slate-700'
                                      }`}>
                                        {item.locationOrDetail}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3 text-center whitespace-nowrap">
                                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                        item.categoryLabel.includes('PASS')
                                          ? isLight
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                          : item.categoryLabel.includes('FAIL')
                                          ? isLight
                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                          : isLight
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                      }`}>
                                        {item.categoryLabel}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3">
                                      <InlineRemarksCell
                                        value={
                                          item.person
                                            ? item.person.trgRemarks?.ipft || item.remarks || ''
                                            : item.remarks || ''
                                        }
                                        onSave={(val) => handleQuickSavePersonTrgRemarks(item.person, val, 'ipft')}
                                        isLight={isLight}
                                        readOnly={isGuest || !item.person}
                                        placeholder="+ মন্তব্য"
                                        minWidthClass="w-32 sm:w-40"
                                      />
                                    </td>
                                    {!isGuest &&
                                      (selectedIpftMatrixCell.column === 'catC' ||
                                        selectedIpftMatrixCell.column === 'over45') && (
                                        <td className="py-2 px-3 text-right">
                                          {item.canUntagField && (
                                            <button
                                              type="button"
                                              onClick={() =>
                                                handleToggleIpftCategoryTag(
                                                  item.canUntagField!,
                                                  item.snkNo,
                                                  item.name,
                                                  'remove'
                                                )
                                              }
                                              className="px-2 py-0.5 rounded bg-rose-600/85 hover:bg-rose-500 text-white text-[10px] font-semibold cursor-pointer"
                                            >
                                              বাদ দিন
                                            </button>
                                          )}
                                        </td>
                                      )}
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      <>
                        {/* TABLE 2: FAILED PARTY NOMINAL ROLL */}
                        {(selectedIpftMatrixCell === null ||
                          selectedIpftMatrixCell.column === 'failed') && (
                          <div className={`border rounded-xl overflow-hidden shadow-sm ${
                            isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                          }`}>
                            <div className={`px-4 py-3 border-b space-y-2.5 ${
                              isLight ? 'bg-rose-50/50 border-slate-200' : 'bg-slate-950/60 border-slate-800'
                            }`}>
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                    {buildIpftBanglaSectionTitles(activeIpftState.biannual).failedHeading}
                                  </h3>
                                  <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                    ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি · মোট {toBanglaDigits(activeIpftState.failedList.length)} জন (প্রদর্শিত {toBanglaDigits(filteredIpftFailedList.length)} জন)
                                  </p>
                                </div>

                                {!isGuest && (
                                  <button
                                    type="button"
                                    onClick={handleOpenAddIpftFailedModal}
                                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>ফেল সদস্য যুক্ত করুন</span>
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
                                <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs flex-wrap ${
                                  isLight ? 'bg-white border-slate-200' : 'bg-slate-950 border-slate-800'
                                }`}>
                                  <button
                                    type="button"
                                    onClick={() => setIpftFailedBtyFilter('All')}
                                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                      ipftFailedBtyFilter === 'All'
                                        ? 'bg-rose-600 text-white font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    সব ({activeIpftState.failedList.length})
                                  </button>
                                  {IPFT_BATTERY_ORDER.map((b) => {
                                    const isSel = ipftFailedBtyFilter === b;
                                    return (
                                      <button
                                        key={b}
                                        type="button"
                                        onClick={() => setIpftFailedBtyFilter(isSel ? 'All' : b)}
                                        className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                          isSel
                                            ? 'bg-rose-600 text-white font-semibold'
                                            : isLight
                                            ? 'text-slate-600 hover:text-slate-900'
                                            : 'text-slate-400 hover:text-slate-200'
                                        }`}
                                      >
                                        {getIpftBanglaBattery(b)} ({ipftFailedCountsByBattery[b]})
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="relative">
                                  <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                    isLight ? 'text-slate-400' : 'text-slate-500'
                                  }`} />
                                  <input
                                    type="text"
                                    placeholder="নাম, পদবী, বিষয় বা মন্তব্য..."
                                    value={ipftFailedSearch}
                                    onChange={(e) => setIpftFailedSearch(e.target.value)}
                                    className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-rose-500 w-full xl:w-56 ${
                                      isLight
                                        ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                                        : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                  <tr className={`border-b text-[11px] font-bold ${
                                    isLight
                                      ? 'border-slate-200 bg-slate-100/90 text-slate-700'
                                      : 'border-slate-800 bg-slate-950/70 text-slate-300'
                                  }`}>
                                    <th className="py-2.5 px-2.5 w-12 text-center">ক্র/নং</th>
                                    <th className="py-2.5 px-2.5">পদবী</th>
                                    <th className="py-2.5 px-2.5">নাম</th>
                                    <th className="py-2.5 px-2.5 text-center">ব্যাটারী</th>
                                    <th className="py-2.5 px-2.5 text-center">অংশগ্রহণ করেছে</th>
                                    <th className="py-2.5 px-2.5 text-center">ফেল এর বিষয় সমূহ</th>
                                    <th className="py-2.5 px-2.5 text-center">শারীরিক সমস্যার কারন</th>
                                    <th className="py-2.5 px-2.5 text-center">মন্তব্য</th>
                                    {!isGuest && <th className="py-2.5 px-2.5 text-right">অ্যাকশন</th>}
                                  </tr>
                                </thead>
                                <tbody className={`divide-y ${
                                  isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                                }`}>
                                  {filteredIpftFailedList.length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={isGuest ? 8 : 9}
                                        className={`py-8 text-center text-xs ${
                                          isLight ? 'text-slate-500' : 'text-slate-400'
                                        }`}
                                      >
                                        আইপিএফটি ফেল তালিকায় কোনো সদস্য নেই।
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredIpftFailedList.map((entry, idx) => {
                                      const isInlineEdit = editingIpftFailedId === entry.id;
                                      const linkedPerson = entry.snkNo
                                        ? findPerson(entry.snkNo, entry.personnelId)
                                        : undefined;

                                      if (isInlineEdit) {
                                        return (
                                          <tr
                                            key={entry.id}
                                            className={isLight ? 'bg-rose-50/70' : 'bg-rose-500/10'}
                                          >
                                            <td className="py-2 px-2.5 text-center font-semibold">
                                              {toBanglaDigits(idx + 1)}।
                                            </td>
                                            <td className="py-2 px-1.5">
                                              <input
                                                type="text"
                                                value={inlineIpftFailRankTrade}
                                                onChange={(e) => setInlineIpftFailRankTrade(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-1.5">
                                              <input
                                                type="text"
                                                value={inlineIpftFailName}
                                                onChange={(e) => setInlineIpftFailName(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-1.5">
                                              <select
                                                value={inlineIpftFailBattery}
                                                onChange={(e) => setInlineIpftFailBattery(e.target.value as IpftBatteryKey)}
                                                className={`px-1.5 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              >
                                                {IPFT_BATTERY_ORDER.map((b) => (
                                                  <option key={b} value={b}>
                                                    {getIpftBanglaBattery(b)}
                                                  </option>
                                                ))}
                                              </select>
                                            </td>
                                            <td className="py-2 px-1.5">
                                              <input
                                                type="text"
                                                value={inlineIpftFailAttempts}
                                                onChange={(e) => setInlineIpftFailAttempts(e.target.value)}
                                                className={`w-16 px-1.5 py-1 text-xs rounded border text-center ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-1.5">
                                              <input
                                                type="text"
                                                value={inlineIpftFailSubjects}
                                                onChange={(e) => setInlineIpftFailSubjects(e.target.value)}
                                                placeholder="বিষয়"
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-1.5">
                                              <input
                                                type="text"
                                                value={inlineIpftFailMedical}
                                                onChange={(e) => setInlineIpftFailMedical(e.target.value)}
                                                placeholder="কারন"
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-1.5">
                                              <input
                                                type="text"
                                                value={inlineIpftFailRemarks}
                                                onChange={(e) => setInlineIpftFailRemarks(e.target.value)}
                                                placeholder="মন্তব্য"
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-2.5 text-right whitespace-nowrap">
                                              <div className="inline-flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handleSaveInlineIpftFail(entry.id)}
                                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                                                >
                                                  সেভ
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setEditingIpftFailedId(null)}
                                                  className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                                                    isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-800 text-slate-300'
                                                  }`}
                                                >
                                                  বাতিল
                                                </button>
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      }

                                      return (
                                        <tr
                                          key={entry.id}
                                          className={`transition-colors ${
                                            isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                                          }`}
                                        >
                                          <td className="py-2 px-2.5 text-center font-semibold">
                                            {toBanglaDigits(idx + 1)}।
                                          </td>
                                          <td className="py-2 px-2.5 whitespace-nowrap">
                                            {entry.rankTradeBn}
                                          </td>
                                          <td className="py-2 px-2.5">
                                            {linkedPerson ? (
                                              <button
                                                type="button"
                                                onClick={() => onViewDossier(linkedPerson)}
                                                className={`hover:text-emerald-500 hover:underline cursor-pointer text-left font-medium ${
                                                  isLight ? 'text-slate-900' : 'text-white'
                                                }`}
                                                title={`${linkedPerson.snkNo} — ডসিয়ার দেখতে ক্লিক করুন`}
                                              >
                                                {entry.nameBn}
                                              </button>
                                            ) : (
                                              <span>{entry.nameBn}</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-2.5 text-center whitespace-nowrap">
                                            {getIpftBanglaBattery(entry.battery)}
                                          </td>
                                          <td className="py-2 px-2.5 text-center whitespace-nowrap font-semibold">
                                            {entry.attemptsBn || '৩ বার'}
                                          </td>
                                          <td className="py-2 px-2.5 text-center">
                                            {entry.failedSubjectsBn || (
                                              <span className="text-slate-400">—</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-2.5 text-center">
                                            {entry.medicalReasonBn || (
                                              <span className="text-slate-400">—</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-2.5 text-center">
                                            <InlineRemarksCell
                                              value={entry.remarksBn || ''}
                                              onSave={async (val) => {
                                                const nextList = activeIpftState.failedList.map((f) =>
                                                  f.id === entry.id ? { ...f, remarksBn: val } : f
                                                );
                                                await persistIpftBiannualState(
                                                  {
                                                    ...activeIpftState,
                                                    failedList: nextList,
                                                  },
                                                  'মন্তব্য সংরক্ষণ করা হয়েছে।'
                                                );
                                              }}
                                              isLight={isLight}
                                              readOnly={isGuest}
                                              placeholder="+ মন্তব্য"
                                              align="center"
                                              minWidthClass="w-28 sm:w-36"
                                            />
                                          </td>
                                          {!isGuest && (
                                            <td className="py-2 px-2.5 text-right whitespace-nowrap">
                                              <div className="inline-flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handlePromoteIpftFailToPassed(entry)}
                                                  className="px-2 py-0.5 rounded bg-emerald-600/90 hover:bg-emerald-500 text-white text-[10px] font-semibold cursor-pointer"
                                                  title="উত্তীর্ণ (Pass) হিসেবে আপডেট করুন"
                                                >
                                                  Pass
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleStartInlineEditIpftFail(entry)}
                                                  className={`p-1 rounded transition-colors cursor-pointer ${
                                                    isLight
                                                      ? 'hover:bg-slate-200 text-slate-500 hover:text-slate-800'
                                                      : 'hover:bg-slate-800 text-slate-400 hover:text-white'
                                                  }`}
                                                  title="এডিট করুন"
                                                >
                                                  <Edit3 className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteIpftFailEntry(entry)}
                                                  className={`p-1 rounded transition-colors cursor-pointer ${
                                                    isLight
                                                      ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                                      : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                                  }`}
                                                  title="তালিকা থেকে বাদ দিন"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            </td>
                                          )}
                                        </tr>
                                      );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {/* TABLE 3: NOT ATTENDED PARTY NOMINAL ROLL */}
                        {(selectedIpftMatrixCell === null ||
                          selectedIpftMatrixCell.column === 'notAtnd') && (
                          <div className={`border rounded-xl overflow-hidden shadow-sm ${
                            isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                          }`}>
                            <div className={`px-4 py-3 border-b space-y-2.5 ${
                              isLight ? 'bg-amber-50/50 border-slate-200' : 'bg-slate-950/60 border-slate-800'
                            }`}>
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                    {buildIpftBanglaSectionTitles(activeIpftState.biannual).notAttendedHeading}
                                  </h3>
                                  <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                    ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি · মোট {toBanglaDigits(activeIpftState.nonAttended.length)} জন (প্রদর্শিত {toBanglaDigits(filteredIpftNonAttended.length)} জন)
                                  </p>
                                </div>

                                {!isGuest && (
                                  <button
                                    type="button"
                                    onClick={handleOpenAddIpftNaModal}
                                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>অনুপস্থিত সদস্য যুক্ত করুন</span>
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
                                <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs flex-wrap ${
                                  isLight ? 'bg-white border-slate-200' : 'bg-slate-950 border-slate-800'
                                }`}>
                                  <button
                                    type="button"
                                    onClick={() => setIpftNaBtyFilter('All')}
                                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                      ipftNaBtyFilter === 'All'
                                        ? 'bg-amber-600 text-white font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    সব ({activeIpftState.nonAttended.length})
                                  </button>
                                  {IPFT_BATTERY_ORDER.map((b) => {
                                    const isSel = ipftNaBtyFilter === b;
                                    return (
                                      <button
                                        key={b}
                                        type="button"
                                        onClick={() => setIpftNaBtyFilter(isSel ? 'All' : b)}
                                        className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                          isSel
                                            ? 'bg-amber-600 text-white font-semibold'
                                            : isLight
                                            ? 'text-slate-600 hover:text-slate-900'
                                            : 'text-slate-400 hover:text-slate-200'
                                        }`}
                                      >
                                        {getIpftBanglaBattery(b)} ({ipftNaCountsByBattery[b]})
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="relative">
                                  <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                    isLight ? 'text-slate-400' : 'text-slate-500'
                                  }`} />
                                  <input
                                    type="text"
                                    placeholder="নাম, পদবী বা মন্তব্য..."
                                    value={ipftNaSearch}
                                    onChange={(e) => setIpftNaSearch(e.target.value)}
                                    className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-amber-500 w-full xl:w-56 ${
                                      isLight
                                        ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                                        : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                  <tr className={`border-b text-[11px] font-bold ${
                                    isLight
                                      ? 'border-slate-200 bg-slate-100/90 text-slate-700'
                                      : 'border-slate-800 bg-slate-950/70 text-slate-300'
                                  }`}>
                                    <th className="py-2.5 px-3 w-14 text-center">ক্র/নং</th>
                                    <th className="py-2.5 px-3">পদবী</th>
                                    <th className="py-2.5 px-3">নাম</th>
                                    <th className="py-2.5 px-3 text-center">ব্যাটারী</th>
                                    <th className="py-2.5 px-3 text-center">মন্তব্য</th>
                                    {!isGuest && <th className="py-2.5 px-3 text-right">অ্যাকশন</th>}
                                  </tr>
                                </thead>
                                <tbody className={`divide-y ${
                                  isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                                }`}>
                                  {filteredIpftNonAttended.length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={isGuest ? 5 : 6}
                                        className={`py-8 text-center text-xs ${
                                          isLight ? 'text-slate-500' : 'text-slate-400'
                                        }`}
                                      >
                                        আইপিএফটি না করা কোনো সদস্য নেই।
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredIpftNonAttended.map((entry, idx) => {
                                      const isInlineEdit = editingIpftNaId === entry.id;
                                      const linkedPerson = entry.snkNo
                                        ? findPerson(entry.snkNo, entry.personnelId)
                                        : undefined;

                                      if (isInlineEdit) {
                                        return (
                                          <tr
                                            key={entry.id}
                                            className={isLight ? 'bg-amber-50/70' : 'bg-amber-500/10'}
                                          >
                                            <td className="py-2 px-3 text-center font-semibold">
                                              {toBanglaDigits(idx + 1)}।
                                            </td>
                                            <td className="py-2 px-2">
                                              <input
                                                type="text"
                                                value={inlineIpftNaRankTrade}
                                                onChange={(e) => setInlineIpftNaRankTrade(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-2">
                                              <input
                                                type="text"
                                                value={inlineIpftNaName}
                                                onChange={(e) => setInlineIpftNaName(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-2">
                                              <select
                                                value={inlineIpftNaBattery}
                                                onChange={(e) => setInlineIpftNaBattery(e.target.value as IpftBatteryKey)}
                                                className={`px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              >
                                                {IPFT_BATTERY_ORDER.map((b) => (
                                                  <option key={b} value={b}>
                                                    {getIpftBanglaBattery(b)} ({b})
                                                  </option>
                                                ))}
                                              </select>
                                            </td>
                                            <td className="py-2 px-2">
                                              <input
                                                type="text"
                                                value={inlineIpftNaRemarks}
                                                onChange={(e) => setInlineIpftNaRemarks(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-3 text-right">
                                              <div className="inline-flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handleSaveInlineIpftNa(entry.id)}
                                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                                                >
                                                  সেভ
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setEditingIpftNaId(null)}
                                                  className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                                                    isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-800 text-slate-300'
                                                  }`}
                                                >
                                                  বাতিল
                                                </button>
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      }

                                      return (
                                        <tr
                                          key={entry.id}
                                          className={`transition-colors ${
                                            isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                                          }`}
                                        >
                                          <td className="py-2 px-3 text-center font-semibold">
                                            {toBanglaDigits(idx + 1)}।
                                          </td>
                                          <td className="py-2 px-3 whitespace-nowrap">{entry.rankTradeBn}</td>
                                          <td className="py-2 px-3">
                                            {linkedPerson ? (
                                              <button
                                                type="button"
                                                onClick={() => onViewDossier(linkedPerson)}
                                                className={`hover:text-emerald-500 hover:underline cursor-pointer text-left font-medium ${
                                                  isLight ? 'text-slate-900' : 'text-white'
                                                }`}
                                                title={`${linkedPerson.snkNo} — ডসিয়ার দেখতে ক্লিক করুন`}
                                              >
                                                {entry.nameBn}
                                              </button>
                                            ) : (
                                              <span>{entry.nameBn}</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center whitespace-nowrap">
                                            {getIpftBanglaBattery(entry.battery)}
                                          </td>
                                          <td className="py-2 px-3 text-center">
                                            <InlineRemarksCell
                                              value={entry.remarksBn || ''}
                                              onSave={async (val) => {
                                                const nextList = activeIpftState.nonAttended.map((na) =>
                                                  na.id === entry.id ? { ...na, remarksBn: val } : na
                                                );
                                                await persistIpftBiannualState(
                                                  {
                                                    ...activeIpftState,
                                                    nonAttended: nextList,
                                                  },
                                                  'মন্তব্য সংরক্ষণ করা হয়েছে।'
                                                );
                                              }}
                                              isLight={isLight}
                                              readOnly={isGuest}
                                              placeholder="+ মন্তব্য"
                                              align="center"
                                              minWidthClass="w-28 sm:w-36"
                                            />
                                          </td>
                                          {!isGuest && (
                                            <td className="py-2 px-3 text-right whitespace-nowrap">
                                              <div className="inline-flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handleMarkIpftNaAttended(entry, 'Passed')}
                                                  className="px-2 py-0.5 rounded bg-emerald-600/90 hover:bg-emerald-500 text-white text-[10px] font-semibold cursor-pointer"
                                                >
                                                  Pass
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleMarkIpftNaAttended(entry, 'Failed')}
                                                  className="px-2 py-0.5 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[10px] font-semibold cursor-pointer"
                                                >
                                                  Fail
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleStartInlineEditIpftNa(entry)}
                                                  className={`p-1 rounded transition-colors cursor-pointer ${
                                                    isLight
                                                      ? 'hover:bg-slate-200 text-slate-500 hover:text-slate-800'
                                                      : 'hover:bg-slate-800 text-slate-400 hover:text-white'
                                                  }`}
                                                  title="এডিট করুন"
                                                >
                                                  <Edit3 className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteIpftNaEntry(entry)}
                                                  className={`p-1 rounded transition-colors cursor-pointer ${
                                                    isLight
                                                      ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                                      : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                                  }`}
                                                  title="তালিকা থেকে বাদ দিন"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            </td>
                                          )}
                                        </tr>
                                      );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  {/* Filter Bar inside IPFT Boards View */}
                  <div className={`flex flex-col gap-3 border p-3 rounded-xl ${
                    isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                  }`}>
                    <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs ${
                          isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
                        }`}>
                          {(['All', 'HQ Bty', 'P Bty', 'Q Bty', 'R Bty', 'EME'] as const).map((b) => (
                            <button
                              key={b}
                              onClick={() => setBtyFilter(b)}
                              className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                btyFilter === b
                                  ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                                  : isLight
                                  ? 'text-slate-600 hover:text-slate-900'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {b === 'All' ? 'সব' : b.replace(' Bty', '')}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="relative">
                        <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                          isLight ? 'text-slate-400' : 'text-slate-500'
                        }`} />
                        <input
                          type="text"
                          placeholder="সেনা নং বা নাম লিখুন..."
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 w-full xl:w-52 ${
                            isLight
                              ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                              : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                          }`}
                        />
                      </div>
                    </div>

                    <div className={`flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t ${
                      isLight ? 'border-slate-200' : 'border-slate-800'
                    }`}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-[11px] font-semibold inline-flex items-center gap-1 ${
                          isLight ? 'text-slate-600' : 'text-slate-400'
                        }`}>
                          <Users className="w-3.5 h-3.5 text-emerald-500" />
                          <span>উপস্থিতির সংখ্যা (Times Appeared):</span>
                        </span>
                        {(
                          [
                            { id: 'All', label: 'সব' },
                            { id: '0', label: `0 বার (${appearanceFilterCounts.zero})` },
                            { id: '1', label: `1 বার (${appearanceFilterCounts.one})` },
                            { id: '2', label: `2 বার (${appearanceFilterCounts.two})` },
                            { id: '3+', label: `3+ বার (${appearanceFilterCounts.threePlus})` },
                          ] as { id: IpftAppearanceFilter; label: string }[]
                        ).map((af) => (
                          <button
                            key={af.id}
                            type="button"
                            onClick={() => {
                              setIpftAppearanceFilter(af.id);
                              if (af.id === '0') {
                                setIpftResultFilter('All');
                              }
                            }}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                              ipftAppearanceFilter === af.id
                                ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
                                : isLight
                                ? 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                                : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                            }`}
                          >
                            {af.label}
                          </button>
                        ))}
                      </div>

                      {hasActiveIpftFilters && (
                        <button
                          type="button"
                          onClick={resetIpftFilters}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                            isLight
                              ? 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                          }`}
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>ফিল্টার রিসেট</span>
                        </button>
                      )}
                    </div>
                  </div>

                  <div className={`border rounded-xl overflow-hidden shadow-sm ${
                    isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                  }`}>
                    {renderRecordsTable()}
                  </div>
                </>
              )}
            </div>
            )
          ) : isSpdMarchSelected ? (
            /* ==================== SPD MARCH (OFFICIAL STATE MATRIX + NON-ATTENDED LIST + DATE GROUPS) & GREN FIRING RIGHT PANEL ==================== */
            (() => {
              const activeModCfg = getModuleConfig(selectedModule!);
              const isGrenMod = isGrenFiringModule(selectedModule);
              const showOfficialSpdState = !isGrenMod && spdMarchViewMode === 'state';
              const showFifthSummaryCol =
                isEditingSpdMarchMatrix || activeSpdMarchTotalRow.summary5th > 0;

              return (
                <div className="space-y-3">
                  {/* Top Header Card */}
                  <div className={`border rounded-xl p-4 space-y-3 ${
                    isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
                  }`}>
                    <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b ${
                      isLight ? 'border-slate-200' : 'border-slate-800'
                    }`}>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h2 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                            {showOfficialSpdState
                              ? activeSpdMarchState.title
                              : `${activeModCfg.label} — ${selectedSpdMarchYear}`}
                          </h2>
                          {showOfficialSpdState ? (
                            <>
                              <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                                isLight
                                  ? 'bg-sky-100 text-sky-900 border-sky-300'
                                  : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                              }`}>
                                DATE: {formatSpdStateDateDDMMYYYY(isEditingSpdMarchMatrix ? draftSpdMarchDate : activeSpdMarchState.date)}
                              </span>
                              <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                                isLight
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}>
                                {activeSpdMarchTotalRow.atnd}/{activeSpdMarchTotalRow.present} অংশগ্রহণ · {activeSpdMarchState.nonAttended.length} অনুপস্থিত
                              </span>
                            </>
                          ) : (
                            <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                              isLight
                                ? 'bg-sky-100 text-sky-900 border-sky-300'
                                : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            }`}>
                              {spdMarchFilterCounts.totalDoneSoldiers} জন সম্পন্ন · {spdMarchFilterCounts.totalMarchesInYear} বার
                            </span>
                          )}
                        </div>
                        <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          {showOfficialSpdState
                            ? `১০ মিডিয়াম রেজিমেন্ট আর্টিলারি — ব্যাটারীভিত্তিক স্প্রীড মার্চ স্টেট ও অংশগ্রহণ না করা পার্টির নামীয় তালিকা`
                            : `${selectedSpdMarchYear} সালে প্রতিটি সৈনিক কতবার ${activeModCfg.label} সম্পন্ন করেছে তার বাৎসরিক হিসাব`}
                        </p>
                      </div>

                      {!isGrenMod && (
                        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                          <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs ${
                            isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
                          }`}>
                            <button
                              type="button"
                              onClick={() => setSpdMarchViewMode('state')}
                              className={`px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer ${
                                spdMarchViewMode === 'state'
                                  ? 'bg-sky-600 text-white shadow-xs'
                                  : isLight
                                  ? 'text-slate-600 hover:text-slate-900'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Spd March State শিট
                            </button>
                            <button
                              type="button"
                              onClick={() => setSpdMarchViewMode('groups')}
                              className={`px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer ${
                                spdMarchViewMode === 'groups'
                                  ? 'bg-sky-600 text-white shadow-xs'
                                  : isLight
                                  ? 'text-slate-600 hover:text-slate-900'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              তারিখ ভিত্তিক ({spdMarchRecordsInYear.length})
                            </button>
                          </div>

                          {spdMarchViewMode === 'state' && (
                            <>
                              <button
                                type="button"
                                disabled={isDownloadingSpdMarchPdf}
                                onClick={async () => {
                                  if (isDownloadingSpdMarchPdf) return;
                                  setIsDownloadingSpdMarchPdf(true);
                                  try {
                                    await downloadSpdMarchStatePdf(
                                      isEditingSpdMarchMatrix
                                        ? { ...activeSpdMarchState, date: draftSpdMarchDate, rows: draftSpdMarchRows }
                                        : activeSpdMarchState
                                    );
                                    showNotification('Speed March স্টেট PDF ডাউনলোড সম্পন্ন হয়েছে।');
                                  } catch (err) {
                                    console.error('Speed March PDF download failed:', err);
                                    showNotification('PDF ডাউনলোড ব্যর্থ হয়েছে।');
                                  } finally {
                                    setIsDownloadingSpdMarchPdf(false);
                                  }
                                }}
                                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>{isDownloadingSpdMarchPdf ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  try {
                                    downloadSpdMarchStateExcel(
                                      isEditingSpdMarchMatrix
                                        ? { ...activeSpdMarchState, date: draftSpdMarchDate, rows: draftSpdMarchRows }
                                        : activeSpdMarchState
                                    );
                                    showNotification('Speed March স্টেট Excel ডাউনলোড সম্পন্ন হয়েছে।');
                                  } catch (err) {
                                    console.error('Speed March Excel download failed:', err);
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                <span>Excel</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setIsSpdMarchPrintOpen(true)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                                title="অফিসিয়াল A4 প্রিভিউ ও প্রিন্ট"
                              >
                                <Printer className="w-3.5 h-3.5" />
                                <span>প্রিভিউ / প্রিন্ট</span>
                              </button>
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Year Switcher Row */}
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {spdMarchYears.map((yr) => {
                        const isSel = selectedSpdMarchYear === yr;
                        const yrBadgeCount = !isGrenMod
                          ? Math.max(
                              spdMarchTreeCounts.byYearEntries[yr] || 0,
                              spdMarchStateByYear[yr]
                                ? computeSpdMarchTotalRow(spdMarchStateByYear[yr].rows).atnd
                                : 0
                            )
                          : spdMarchTreeCounts.byYearEntries[yr] || 0;
                        return (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => handleSelectSpdMarchYear(selectedModule!, yr)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                              isSel
                                ? 'bg-sky-600 text-white border-sky-500 font-semibold'
                                : isLight
                                ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                                : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
                            }`}
                          >
                            <span>{yr}</span>
                            <span className={`text-[10px] ${
                              isSel ? 'text-sky-100' : isLight ? 'text-slate-500' : 'text-slate-400'
                            }`}>
                              ({yrBadgeCount})
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    {/* 5 Clickable Frequency Summary Boxes (Shown in Gren Firing & Spd March 'groups' tab) */}
                    {!showOfficialSpdState && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                        {(
                          [
                            {
                              key: '0' as SpdMarchCountFilter,
                              label: 'এখনো করেনি (০ বার)',
                              val: spdMarchFilterCounts.zero,
                              activeCls: 'border-amber-500 bg-amber-500/15 text-amber-400',
                              baseCls: isLight
                                ? 'bg-slate-50 border-slate-200 text-amber-700 hover:border-amber-400'
                                : 'bg-slate-950/70 border-slate-800 text-amber-400 hover:border-amber-500/40',
                            },
                            {
                              key: '1' as SpdMarchCountFilter,
                              label: 'একবার (১ বার)',
                              val: spdMarchFilterCounts.one,
                              activeCls: 'border-sky-500 bg-sky-500/15 text-sky-400',
                              baseCls: isLight
                                ? 'bg-slate-50 border-slate-200 text-sky-700 hover:border-sky-400'
                                : 'bg-slate-950/70 border-slate-800 text-sky-400 hover:border-sky-500/40',
                            },
                            {
                              key: '2' as SpdMarchCountFilter,
                              label: 'দুইবার (২ বার)',
                              val: spdMarchFilterCounts.two,
                              activeCls: 'border-emerald-500 bg-emerald-500/15 text-emerald-400',
                              baseCls: isLight
                                ? 'bg-slate-50 border-slate-200 text-emerald-700 hover:border-emerald-400'
                                : 'bg-slate-950/70 border-slate-800 text-emerald-400 hover:border-emerald-500/40',
                            },
                            {
                              key: '3' as SpdMarchCountFilter,
                              label: 'তিনবার (৩ বার)',
                              val: spdMarchFilterCounts.three,
                              activeCls: 'border-violet-500 bg-violet-500/15 text-violet-400',
                              baseCls: isLight
                                ? 'bg-slate-50 border-slate-200 text-violet-700 hover:border-violet-400'
                                : 'bg-slate-950/70 border-slate-800 text-violet-400 hover:border-violet-500/40',
                            },
                            {
                              key: '4' as SpdMarchCountFilter,
                              label: 'চারবার (৪+ বার)',
                              val: spdMarchFilterCounts.four,
                              activeCls: 'border-rose-500 bg-rose-500/15 text-rose-400',
                              baseCls: isLight
                                ? 'bg-slate-50 border-slate-200 text-rose-700 hover:border-rose-400'
                                : 'bg-slate-950/70 border-slate-800 text-rose-400 hover:border-rose-500/40',
                            },
                          ]
                        ).map((box) => {
                          const isActive = spdMarchCountFilter === box.key;
                          return (
                            <button
                              key={box.key}
                              type="button"
                              onClick={() => setSpdMarchCountFilter(isActive ? 'All' : box.key)}
                              className={`rounded-lg border p-2.5 text-left transition-all cursor-pointer ${
                                isActive ? box.activeCls : box.baseCls
                              }`}
                            >
                              <div className="text-lg font-bold font-mono tabular-nums leading-none">
                                {box.val} <span className="text-xs font-normal">জন</span>
                              </div>
                              <div className={`text-[10px] font-medium mt-1 ${
                                isLight ? 'text-slate-600' : 'text-slate-400'
                              }`}>
                                {box.label}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {showOfficialSpdState ? (
                    <div className="space-y-3">
                      {/* 1. OFFICIAL SPEED MARCH 18-COLUMN BATTERY MATRIX TABLE */}
                      <div className={`border rounded-xl overflow-hidden shadow-sm ${
                        isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                        <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b ${
                          isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/70 border-slate-800'
                        }`}>
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className={`text-xs font-bold tracking-wide ${isLight ? 'text-slate-900' : 'text-white'}`}>
                              {activeSpdMarchState.title}
                            </span>
                            <span className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                              তারিখ:
                            </span>
                            <input
                              type="date"
                              disabled={isGuest}
                              value={isEditingSpdMarchMatrix ? draftSpdMarchDate : activeSpdMarchState.date}
                              onChange={(e) => handleSpdMarchStateDateChange(e.target.value)}
                              className={`px-2 py-1 rounded border text-[11px] font-mono focus:outline-none focus:border-sky-500 ${
                                isLight
                                  ? 'bg-white border-slate-300 text-slate-800'
                                  : 'bg-slate-900 border-slate-700 text-slate-200'
                              }`}
                            />
                          </div>

                          {!isGuest && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={handleSyncSpdMarchMatrixFromLiveDb}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                  isLight
                                    ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                                    : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                                }`}
                                title="মাস্টার পার্সোনেল ও স্প্রীড মার্চ রেকর্ড থেকে সংখ্যা গণনা করুন"
                              >
                                <RefreshCw className="w-3 h-3 text-cyan-500" />
                                <span>Live DB Sync</span>
                              </button>

                              {isEditingSpdMarchMatrix ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setIsEditingSpdMarchMatrix(false)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                      isLight
                                        ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                                    }`}
                                  >
                                    বাতিল
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isSaving}
                                    onClick={handleSaveSpdMarchMatrix}
                                    className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Check className="w-3 h-3" />
                                    <span>সংরক্ষণ</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={handleStartEditSpdMarchMatrix}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                                    isLight
                                      ? 'bg-sky-50 hover:bg-sky-100 text-sky-800 border-sky-300'
                                      : 'bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border-sky-500/30'
                                  }`}
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>সংখ্যা এডিট</span>
                                </button>
                              )}
                            </div>
                          )}
                        </div>

                        {!isEditingSpdMarchMatrix && (
                          <div className={`px-4 py-1.5 border-b text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                            isLight
                              ? 'bg-sky-50/60 border-slate-200 text-sky-900'
                              : 'bg-sky-500/5 border-slate-800 text-sky-300/90'
                          }`}>
                            <span>
                              যেকোনো সংখ্যা বক্সে ক্লিক করলে নিচে সেই ক্যাটাগরীর নমিনাল তালিকা দেখাবে।
                            </span>
                            {selectedSpdMarchMatrixCell !== null && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSpdMarchMatrixCell(null);
                                  setSpdMarchNaBtyFilter('All');
                                }}
                                className={`px-2 py-0.5 rounded font-semibold border cursor-pointer transition-colors ${
                                  isLight
                                    ? 'bg-white border-sky-300 text-sky-800 hover:bg-sky-100'
                                    : 'bg-slate-900 border-sky-500/40 text-sky-300 hover:bg-sky-500/20'
                                }`}
                              >
                                অনুপস্থিত তালিকা (NOT ATND) দেখুন
                              </button>
                            )}
                          </div>
                        )}

                        {/* 18-Column Interactive Battery Matrix (with grouped SUMMARY header) */}
                        <div className="overflow-x-auto">
                          <table className="w-full text-center text-xs border-collapse">
                            <thead>
                              <tr className={`border-b text-[10px] font-mono font-bold uppercase tracking-wider ${
                                isLight
                                  ? 'border-slate-300 bg-slate-100 text-slate-800'
                                  : 'border-slate-700 bg-slate-950 text-slate-200'
                              }`}>
                                <th rowSpan={2} className="py-2 px-2 text-left border-r border-slate-200 dark:border-slate-800">BTY</th>
                                <th rowSpan={2} className="py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70">POSTED</th>
                                <th rowSpan={2} className="py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70">ATTS/OSL</th>
                                <th rowSpan={2} className="py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70">MSN</th>
                                <th rowSpan={2} className="py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70">CAT-C</th>
                                <th rowSpan={2} className="py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70">EXEMPTED</th>
                                <th rowSpan={2} className="py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70">45-OVER</th>
                                <th rowSpan={2} className="py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70">OFFR</th>
                                <th rowSpan={2} className={`py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70 ${isLight ? 'bg-slate-200/70' : 'bg-slate-800/70'}`}>TOTUL OUT</th>
                                <th rowSpan={2} className={`py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70 ${isLight ? 'bg-cyan-50 text-cyan-900' : 'bg-cyan-500/10 text-cyan-300'}`}>PRESENT</th>
                                <th rowSpan={2} className={`py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70 ${isLight ? 'bg-emerald-50 text-emerald-900' : 'bg-emerald-500/10 text-emerald-300'}`}>ATND</th>
                                <th rowSpan={2} className={`py-2 px-1 border-r border-slate-200/70 dark:border-slate-800/70 ${isLight ? 'bg-rose-50 text-rose-900' : 'bg-rose-500/10 text-rose-300'}`}>NOT ATND</th>
                                <th colSpan={5} className={`py-1.5 px-1 border-b border-r border-slate-300 dark:border-slate-700 ${isLight ? 'bg-sky-100/70 text-sky-900' : 'bg-sky-500/10 text-sky-300'}`}>
                                  SUMMARY
                                </th>
                                <th rowSpan={2} className="py-2 px-1.5">RMK</th>
                              </tr>
                              <tr className={`border-b text-[10px] font-mono font-bold ${
                                isLight
                                  ? 'border-slate-300 bg-sky-50/70 text-sky-900'
                                  : 'border-slate-700 bg-sky-950/30 text-sky-300'
                              }`}>
                                <th className="py-1.5 px-1 border-r border-slate-200/70 dark:border-slate-800/70">1st</th>
                                <th className="py-1.5 px-1 border-r border-slate-200/70 dark:border-slate-800/70">2nd</th>
                                <th className="py-1.5 px-1 border-r border-slate-200/70 dark:border-slate-800/70">3rd</th>
                                <th className="py-1.5 px-1 border-r border-slate-200/70 dark:border-slate-800/70">4th</th>
                                <th className="py-1.5 px-1 border-r border-slate-200/70 dark:border-slate-800/70">5th</th>
                              </tr>
                            </thead>
                            <tbody className={`divide-y ${
                              isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800 text-slate-200'
                            }`}>
                              {activeSpdMarchComputedRows.map((row) => {
                                const isFilteredBty = selectedSpdMarchMatrixCell?.battery === row.battery;
                                const isBoxActive = (col: SpdMarchMatrixColumnKey) =>
                                  !isEditingSpdMarchMatrix &&
                                  selectedSpdMarchMatrixCell?.battery === row.battery &&
                                  selectedSpdMarchMatrixCell?.column === col;

                                const renderSpdBox = (
                                  col: SpdMarchMatrixColumnKey,
                                  val: number,
                                  editableField?:
                                    | 'posted'
                                    | 'attsOsl'
                                    | 'msn'
                                    | 'catC'
                                    | 'exempted'
                                    | 'over45'
                                    | 'offr'
                                    | 'atnd'
                                    | 'summary1st'
                                    | 'summary2nd'
                                    | 'summary3rd'
                                    | 'summary4th'
                                    | 'summary5th',
                                  baseBgCls = '',
                                  hideZero = false
                                ) => {
                                  if (isEditingSpdMarchMatrix && editableField) {
                                    return (
                                      <td className={`py-2 px-0.5 ${baseBgCls}`}>
                                        <input
                                          type="number"
                                          min={0}
                                          value={val}
                                          onChange={(e) =>
                                            handleUpdateDraftSpdMarchCell(row.battery, editableField, e.target.value)
                                          }
                                          className={`w-10 px-1 py-0.5 text-center font-mono text-xs rounded border focus:outline-none focus:border-sky-500 ${
                                            isLight
                                              ? 'bg-white border-slate-300 text-slate-900'
                                              : 'bg-slate-950 border-slate-700 text-white'
                                          }`}
                                        />
                                      </td>
                                    );
                                  }
                                  const active = isBoxActive(col);
                                  return (
                                    <td className={`p-0.5 ${baseBgCls}`}>
                                      <button
                                        type="button"
                                        disabled={isEditingSpdMarchMatrix}
                                        onClick={() => handleSelectSpdMarchMatrixCell(row.battery, col)}
                                        title={`${row.battery} — ${SPD_MARCH_MATRIX_COLUMN_META[col].shortLabel} নমিনাল তালিকা দেখতে ক্লিক করুন`}
                                        className={`w-full py-1.5 px-1 rounded font-mono font-semibold tabular-nums transition-all ${
                                          isEditingSpdMarchMatrix
                                            ? 'cursor-default opacity-75'
                                            : 'cursor-pointer hover:ring-1 hover:ring-sky-400/80 hover:bg-sky-500/10'
                                        } ${
                                          active
                                            ? 'ring-2 ring-sky-500 bg-sky-500/20 font-extrabold shadow-xs'
                                            : ''
                                        }`}
                                      >
                                        {hideZero && val === 0 ? '—' : padSpdTwoDigits(val)}
                                      </button>
                                    </td>
                                  );
                                };

                                return (
                                  <tr
                                    key={row.battery}
                                    className={`transition-colors ${
                                      isFilteredBty && !isEditingSpdMarchMatrix
                                        ? isLight
                                          ? 'bg-sky-50/40'
                                          : 'bg-sky-500/5'
                                        : ''
                                    }`}
                                  >
                                    <td className={`py-1.5 px-2 text-left font-bold whitespace-nowrap border-r ${
                                      isLight ? 'border-slate-200 text-slate-900' : 'border-slate-800 text-white'
                                    }`}>
                                      <button
                                        type="button"
                                        disabled={isEditingSpdMarchMatrix}
                                        onClick={() =>
                                          handleSelectSpdMarchMatrixCell(
                                            isFilteredBty ? 'All' : row.battery,
                                            selectedSpdMarchMatrixCell?.column || 'posted'
                                          )
                                        }
                                        className={`text-left font-bold ${
                                          isEditingSpdMarchMatrix ? '' : 'cursor-pointer hover:text-sky-500'
                                        }`}
                                      >
                                        {row.battery}
                                      </button>
                                    </td>
                                    {renderSpdBox('posted', row.posted, 'posted')}
                                    {renderSpdBox('attsOsl', row.attsOsl, 'attsOsl')}
                                    {renderSpdBox('msn', row.msn, 'msn')}
                                    {renderSpdBox('catC', row.catC, 'catC')}
                                    {renderSpdBox('exempted', row.exempted, 'exempted')}
                                    {renderSpdBox('over45', row.over45, 'over45')}
                                    {renderSpdBox('offr', row.offr, 'offr')}
                                    {renderSpdBox(
                                      'totalOut',
                                      row.totalOut,
                                      undefined,
                                      isLight ? 'bg-slate-100/80 text-slate-900' : 'bg-slate-800/40 text-slate-100'
                                    )}
                                    {renderSpdBox(
                                      'present',
                                      row.present,
                                      undefined,
                                      isLight ? 'bg-cyan-50/60 text-cyan-800' : 'bg-cyan-500/5 text-cyan-300'
                                    )}
                                    {renderSpdBox(
                                      'atnd',
                                      row.atnd,
                                      'atnd',
                                      isLight ? 'bg-emerald-50/50 text-emerald-800' : 'bg-emerald-500/5 text-emerald-300'
                                    )}
                                    {renderSpdBox(
                                      'notAtnd',
                                      row.notAtnd,
                                      undefined,
                                      isLight ? 'bg-rose-50/60 text-rose-800' : 'bg-rose-500/10 text-rose-300'
                                    )}
                                    {renderSpdBox(
                                      'summary1st',
                                      row.summary1st,
                                      'summary1st',
                                      isLight ? 'bg-sky-50/40 text-sky-900' : 'bg-sky-500/5 text-sky-300'
                                    )}
                                    {renderSpdBox(
                                      'summary2nd',
                                      row.summary2nd,
                                      'summary2nd',
                                      isLight ? 'bg-sky-50/40 text-sky-900' : 'bg-sky-500/5 text-sky-300'
                                    )}
                                    {renderSpdBox(
                                      'summary3rd',
                                      row.summary3rd,
                                      'summary3rd',
                                      isLight ? 'bg-sky-50/40 text-sky-900' : 'bg-sky-500/5 text-sky-300'
                                    )}
                                    {renderSpdBox(
                                      'summary4th',
                                      row.summary4th,
                                      'summary4th',
                                      isLight ? 'bg-sky-50/40 text-sky-900' : 'bg-sky-500/5 text-sky-300'
                                    )}
                                    {renderSpdBox(
                                      'summary5th',
                                      row.summary5th,
                                      'summary5th',
                                      isLight ? 'bg-sky-50/40 text-sky-900' : 'bg-sky-500/5 text-sky-300',
                                      !showFifthSummaryCol
                                    )}
                                    <td className="py-2 px-1">
                                      {isEditingSpdMarchMatrix ? (
                                        <input
                                          type="text"
                                          value={row.rmk}
                                          onChange={(e) =>
                                            handleUpdateDraftSpdMarchCell(row.battery, 'rmk', e.target.value)
                                          }
                                          placeholder="RMK"
                                          className={`w-14 px-1.5 py-0.5 text-xs rounded border focus:outline-none focus:border-sky-500 ${
                                            isLight
                                              ? 'bg-white border-slate-300 text-slate-900'
                                              : 'bg-slate-950 border-slate-700 text-white'
                                          }`}
                                        />
                                      ) : (
                                        <span className="text-[11px]">{row.rmk || '—'}</span>
                                      )}
                                    </td>
                                  </tr>
                                );
                              })}

                              {/* Total Row */}
                              <tr className={`border-t-2 font-bold ${
                                isLight
                                  ? 'border-slate-300 bg-slate-100 text-slate-900'
                                  : 'border-slate-700 bg-slate-950 text-white'
                              }`}>
                                <td className="py-2 px-2 text-left font-extrabold border-r border-slate-200 dark:border-slate-800">
                                  <button
                                    type="button"
                                    disabled={isEditingSpdMarchMatrix}
                                    onClick={() =>
                                      handleSelectSpdMarchMatrixCell(
                                        'All',
                                        selectedSpdMarchMatrixCell?.column || 'posted'
                                      )
                                    }
                                    className={`font-extrabold ${isEditingSpdMarchMatrix ? '' : 'cursor-pointer hover:text-sky-500'}`}
                                  >
                                    Total
                                  </button>
                                </td>
                                {(
                                  [
                                    { col: 'posted', val: activeSpdMarchTotalRow.posted, cls: '' },
                                    { col: 'attsOsl', val: activeSpdMarchTotalRow.attsOsl, cls: '' },
                                    { col: 'msn', val: activeSpdMarchTotalRow.msn, cls: '' },
                                    { col: 'catC', val: activeSpdMarchTotalRow.catC, cls: '' },
                                    { col: 'exempted', val: activeSpdMarchTotalRow.exempted, cls: '' },
                                    { col: 'over45', val: activeSpdMarchTotalRow.over45, cls: '' },
                                    { col: 'offr', val: activeSpdMarchTotalRow.offr, cls: '' },
                                    { col: 'totalOut', val: activeSpdMarchTotalRow.totalOut, cls: '' },
                                    { col: 'present', val: activeSpdMarchTotalRow.present, cls: 'text-cyan-500' },
                                    { col: 'atnd', val: activeSpdMarchTotalRow.atnd, cls: 'text-emerald-500' },
                                    { col: 'notAtnd', val: activeSpdMarchTotalRow.notAtnd, cls: 'text-rose-500' },
                                    { col: 'summary1st', val: activeSpdMarchTotalRow.summary1st, cls: 'text-sky-500' },
                                    { col: 'summary2nd', val: activeSpdMarchTotalRow.summary2nd, cls: 'text-sky-500' },
                                    { col: 'summary3rd', val: activeSpdMarchTotalRow.summary3rd, cls: 'text-sky-500' },
                                    { col: 'summary4th', val: activeSpdMarchTotalRow.summary4th, cls: 'text-sky-500' },
                                    { col: 'summary5th', val: activeSpdMarchTotalRow.summary5th, cls: 'text-sky-500' },
                                  ] as Array<{ col: SpdMarchMatrixColumnKey; val: number; cls: string }>
                                ).map(({ col, val, cls }) => {
                                  const active =
                                    !isEditingSpdMarchMatrix &&
                                    selectedSpdMarchMatrixCell?.battery === 'All' &&
                                    selectedSpdMarchMatrixCell?.column === col;
                                  const hideEmpty5th = col === 'summary5th' && !showFifthSummaryCol && val === 0;
                                  return (
                                    <td key={col} className={`p-0.5 ${cls}`}>
                                      <button
                                        type="button"
                                        disabled={isEditingSpdMarchMatrix}
                                        onClick={() => handleSelectSpdMarchMatrixCell('All', col)}
                                        title={`Total — ${SPD_MARCH_MATRIX_COLUMN_META[col].shortLabel} নমিনাল তালিকা দেখতে ক্লিক করুন`}
                                        className={`w-full py-2 px-1 rounded font-mono font-extrabold tabular-nums transition-all ${
                                          isEditingSpdMarchMatrix
                                            ? 'cursor-default opacity-75'
                                            : 'cursor-pointer hover:ring-1 hover:ring-sky-400/80 hover:bg-sky-500/15'
                                        } ${
                                          active
                                            ? 'ring-2 ring-sky-500 bg-sky-500/20 shadow-xs'
                                            : ''
                                        }`}
                                      >
                                        {hideEmpty5th ? '—' : padSpdTwoDigits(val)}
                                      </button>
                                    </td>
                                  );
                                })}
                                <td className="py-2 px-1">—</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </div>

                      {/* 2. NOMINAL ROLL SECTION BELOW MATRIX */}
                      <div ref={spdMarchNominalSectionRef} className="space-y-3">
                        {selectedSpdMarchMatrixCell &&
                        selectedSpdMarchMatrixCell.column !== 'notAtnd' &&
                        spdMarchCategoryNominalData ? (
                          <div className={`border rounded-xl overflow-hidden shadow-sm ${
                            isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                          }`}>
                            <div className={`px-4 py-3 border-b space-y-2.5 ${
                              isLight ? 'bg-slate-50/80 border-slate-200' : 'bg-slate-950/60 border-slate-800'
                            }`}>
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                      {SPD_MARCH_MATRIX_COLUMN_META[selectedSpdMarchMatrixCell.column].banglaTitle}
                                    </h3>
                                    <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
                                      isLight
                                        ? 'bg-sky-100 text-sky-900 border-sky-300'
                                        : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                    }`}>
                                      {selectedSpdMarchMatrixCell.battery === 'All'
                                        ? 'সব ব্যাটারী (Total)'
                                        : `${getSpdBanglaBattery(selectedSpdMarchMatrixCell.battery)} (${selectedSpdMarchMatrixCell.battery})`}
                                    </span>
                                    <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                      isLight
                                        ? 'bg-slate-100 text-slate-700 border-slate-300'
                                        : 'bg-slate-800 text-slate-200 border-slate-700'
                                    }`}>
                                      ম্যাট্রিক্স: {padSpdTwoDigits(spdMarchCategoryNominalData.matrixCount)} · নমিনাল: {spdMarchCategoryNominalData.items.length} জন
                                    </span>
                                  </div>
                                  <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                    {SPD_MARCH_MATRIX_COLUMN_META[selectedSpdMarchMatrixCell.column].description}
                                  </p>
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                                  <button
                                    type="button"
                                    disabled={isDownloadingSpdMarchPdf}
                                    onClick={async () => {
                                      setIsDownloadingSpdMarchPdf(true);
                                      try {
                                        await downloadSpdMarchCategoryNominalPdf({
                                          titleBanner: activeSpdMarchState.title,
                                          dateLabel: formatSpdStateDateDDMMYYYY(activeSpdMarchState.date),
                                          title: SPD_MARCH_MATRIX_COLUMN_META[selectedSpdMarchMatrixCell.column].banglaTitle,
                                          categoryShort: SPD_MARCH_MATRIX_COLUMN_META[selectedSpdMarchMatrixCell.column].shortLabel,
                                          batteryLabel:
                                            selectedSpdMarchMatrixCell.battery === 'All'
                                              ? 'সব ব্যাটারী (Total)'
                                              : `${getSpdBanglaBattery(selectedSpdMarchMatrixCell.battery)} (${selectedSpdMarchMatrixCell.battery})`,
                                          items: spdMarchCategoryNominalData.items,
                                        });
                                        showNotification('নমিনাল তালিকা PDF ডাউনলোড সম্পন্ন।');
                                      } finally {
                                        setIsDownloadingSpdMarchPdf(false);
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>PDF</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      downloadSpdMarchCategoryNominalExcel({
                                        titleBanner: activeSpdMarchState.title,
                                        dateLabel: formatSpdStateDateDDMMYYYY(activeSpdMarchState.date),
                                        title: SPD_MARCH_MATRIX_COLUMN_META[selectedSpdMarchMatrixCell.column].banglaTitle,
                                        categoryShort: SPD_MARCH_MATRIX_COLUMN_META[selectedSpdMarchMatrixCell.column].shortLabel,
                                        batteryLabel:
                                          selectedSpdMarchMatrixCell.battery === 'All'
                                            ? 'সব ব্যাটারী (Total)'
                                            : `${getSpdBanglaBattery(selectedSpdMarchMatrixCell.battery)} (${selectedSpdMarchMatrixCell.battery})`,
                                        items: spdMarchCategoryNominalData.items,
                                      });
                                      showNotification('নমিনাল তালিকা Excel ডাউনলোড সম্পন্ন।');
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <FileSpreadsheet className="w-3.5 h-3.5" />
                                    <span>Excel</span>
                                  </button>
                                  {!isGuest &&
                                    (selectedSpdMarchMatrixCell.column === 'catC' ||
                                      selectedSpdMarchMatrixCell.column === 'exempted' ||
                                      selectedSpdMarchMatrixCell.column === 'over45') && (
                                      <button
                                        type="button"
                                        onClick={() => setIsSpdMarchQuickTagOpen((prev) => !prev)}
                                        className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>
                                          {selectedSpdMarchMatrixCell.column === 'catC'
                                            ? 'CAT-C সদস্য যুক্ত'
                                            : selectedSpdMarchMatrixCell.column === 'exempted'
                                            ? 'EXEMPTED সদস্য যুক্ত'
                                            : '45-OVER সদস্য যুক্ত'}
                                        </span>
                                      </button>
                                    )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedSpdMarchMatrixCell(null);
                                      setSpdMarchNaBtyFilter('All');
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                                      isLight
                                        ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                                        : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                                    }`}
                                  >
                                    NOT ATND তালিকা ({activeSpdMarchState.nonAttended.length})
                                  </button>
                                </div>
                              </div>

                              {/* Quick Tag Picker for CAT-C / EXEMPTED / 45-OVER */}
                              {isSpdMarchQuickTagOpen &&
                                !isGuest &&
                                (selectedSpdMarchMatrixCell.column === 'catC' ||
                                  selectedSpdMarchMatrixCell.column === 'exempted' ||
                                  selectedSpdMarchMatrixCell.column === 'over45') && (
                                  <div className={`p-3 rounded-lg border space-y-2 ${
                                    isLight
                                      ? 'bg-amber-50/70 border-amber-200'
                                      : 'bg-slate-900 border-amber-500/30'
                                  }`}>
                                    <div className="flex items-center justify-between gap-2">
                                      <span className={`text-xs font-semibold ${isLight ? 'text-amber-900' : 'text-amber-300'}`}>
                                        ডাটাবেজ থেকে{' '}
                                        {selectedSpdMarchMatrixCell.column === 'catC'
                                          ? 'CAT-C'
                                          : selectedSpdMarchMatrixCell.column === 'exempted'
                                          ? 'EXEMPTED'
                                          : '45-OVER'}{' '}
                                        তালিকায় সদস্য যুক্ত করুন:
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => setIsSpdMarchQuickTagOpen(false)}
                                        className="text-slate-400 hover:text-white cursor-pointer"
                                      >
                                        <X className="w-4 h-4" />
                                      </button>
                                    </div>
                                    <input
                                      type="text"
                                      placeholder="সেনা নং বা নাম লিখে খুঁজুন..."
                                      value={spdMarchQuickTagSearch}
                                      onChange={(e) => setSpdMarchQuickTagSearch(e.target.value)}
                                      className={`w-full px-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-sky-500 ${
                                        isLight
                                          ? 'bg-white border-slate-300 text-slate-900'
                                          : 'bg-slate-950 border-slate-700 text-white'
                                      }`}
                                    />
                                    <div className="max-h-40 overflow-y-auto divide-y divide-slate-800/40">
                                      {spdMarchQuickTagCandidates.map((p) => (
                                        <div
                                          key={p.id}
                                          className="py-1.5 px-2 flex items-center justify-between gap-2 text-xs"
                                        >
                                          <div className="flex items-center gap-2 min-w-0">
                                            <span className="font-mono font-bold text-amber-500 shrink-0">
                                              {p.snkNo}
                                            </span>
                                            <RankBadge rank={p.rk} trade={p.trade} size="sm" />
                                            <span className="truncate font-medium">{p.name}</span>
                                            <span className="text-[10px] opacity-70 shrink-0">
                                              ({getSpdBanglaBattery(p.battery)})
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleToggleSpdMarchCategoryTag(
                                                selectedSpdMarchMatrixCell.column === 'catC'
                                                  ? 'catCSnkNos'
                                                  : selectedSpdMarchMatrixCell.column === 'exempted'
                                                  ? 'exemptedSnkNos'
                                                  : 'over45SnkNos',
                                                p.snkNo || p.id,
                                                p.name,
                                                'add'
                                              )
                                            }
                                            className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                                          >
                                            + যুক্ত
                                          </button>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                              {/* Battery Filter Pills & Search */}
                              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
                                <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs flex-wrap ${
                                  isLight ? 'bg-white border-slate-200' : 'bg-slate-950 border-slate-800'
                                }`}>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleSelectSpdMarchMatrixCell('All', selectedSpdMarchMatrixCell.column)
                                    }
                                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                      selectedSpdMarchMatrixCell.battery === 'All'
                                        ? 'bg-sky-600 text-white font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    সব (
                                    {(Object.values(spdMarchCategoryNominalData.countsByBattery) as number[]).reduce(
                                      (a, b) => a + b,
                                      0
                                    )}
                                    )
                                  </button>
                                  {SPD_MARCH_BATTERY_ORDER.map((b) => {
                                    const isSel = selectedSpdMarchMatrixCell.battery === b;
                                    return (
                                      <button
                                        key={b}
                                        type="button"
                                        onClick={() =>
                                          handleSelectSpdMarchMatrixCell(
                                            isSel ? 'All' : b,
                                            selectedSpdMarchMatrixCell.column
                                          )
                                        }
                                        className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                          isSel
                                            ? 'bg-sky-600 text-white font-semibold'
                                            : isLight
                                            ? 'text-slate-600 hover:text-slate-900'
                                            : 'text-slate-400 hover:text-slate-200'
                                        }`}
                                      >
                                        {getSpdBanglaBattery(b)} ({spdMarchCategoryNominalData.countsByBattery[b]})
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="relative">
                                  <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                    isLight ? 'text-slate-400' : 'text-slate-500'
                                  }`} />
                                  <input
                                    type="text"
                                    placeholder="সেনা নং, পদবী বা নাম খুঁজুন..."
                                    value={spdMarchCatSearch}
                                    onChange={(e) => setSpdMarchCatSearch(e.target.value)}
                                    className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-sky-500 w-full xl:w-56 ${
                                      isLight
                                        ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                                        : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="overflow-x-auto max-h-[520px] overflow-y-auto">
                              <table className="w-full text-left text-xs border-collapse">
                                <thead className="sticky top-0 z-10">
                                  <tr className={`border-b text-[11px] font-bold ${
                                    isLight
                                      ? 'border-slate-200 bg-slate-100 text-slate-700'
                                      : 'border-slate-800 bg-slate-950 text-slate-300'
                                  }`}>
                                    <th className="py-2.5 px-3 w-12 text-center">ক্র/নং</th>
                                    <th className="py-2.5 px-3">সেনা নং</th>
                                    <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                                    <th className="py-2.5 px-3">পদবী ও ট্রেড</th>
                                    <th className="py-2.5 px-3">নাম</th>
                                    <th className="py-2.5 px-3 text-center">ব্যাটারী</th>
                                    <th className="py-2.5 px-3 text-center">অবস্থান / বিবরণ</th>
                                    <th className="py-2.5 px-3 text-center">ক্যাটাগরী</th>
                                    <th className="py-2.5 px-3">মন্তব্য (Remarks)</th>
                                    {!isGuest &&
                                      (selectedSpdMarchMatrixCell.column === 'catC' ||
                                        selectedSpdMarchMatrixCell.column === 'exempted' ||
                                        selectedSpdMarchMatrixCell.column === 'over45') && (
                                        <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
                                      )}
                                  </tr>
                                </thead>
                                <tbody className={`divide-y ${
                                  isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                                }`}>
                                  {spdMarchCategoryNominalData.items.length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={
                                          !isGuest &&
                                          (selectedSpdMarchMatrixCell.column === 'catC' ||
                                            selectedSpdMarchMatrixCell.column === 'exempted' ||
                                            selectedSpdMarchMatrixCell.column === 'over45')
                                            ? 10
                                            : 9
                                        }
                                        className={`py-10 text-center text-xs ${
                                          isLight ? 'text-slate-500' : 'text-slate-400'
                                        }`}
                                      >
                                        {selectedSpdMarchMatrixCell.column === 'catC' ||
                                        selectedSpdMarchMatrixCell.column === 'exempted' ||
                                        selectedSpdMarchMatrixCell.column === 'over45'
                                          ? `ম্যাট্রিক্সে ${padSpdTwoDigits(
                                              spdMarchCategoryNominalData.matrixCount
                                            )} জন নির্ধারিত আছে — উপরে "+ যুক্ত" বাটনে ক্লিক করে ডাটাবেজ থেকে সদস্য ট্যাগ করুন।`
                                          : selectedSpdMarchMatrixCell.column.startsWith('summary')
                                          ? `ম্যাট্রিক্সে ${padSpdTwoDigits(
                                              spdMarchCategoryNominalData.matrixCount
                                            )} জন নির্ধারিত আছে — "তারিখ ভিত্তিক" ট্যাবে তারিখ-ভিত্তিক স্প্রীড মার্চ রেকর্ড যুক্ত করলে এখানে নামীয় তালিকা দেখাবে।`
                                          : 'এই ক্যাটাগরীতে কোনো সদস্য পাওয়া যায়নি।'}
                                      </td>
                                    </tr>
                                  ) : (
                                    spdMarchCategoryNominalData.items.map((item, idx) => (
                                      <tr
                                        key={item.key}
                                        className={isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}
                                      >
                                        <td className="py-2 px-3 text-center font-semibold">
                                          {toBanglaDigits(idx + 1)}।
                                        </td>
                                        <td className="py-2 px-3 font-mono font-bold text-amber-500 whitespace-nowrap">
                                          {item.snkNo}
                                        </td>
                                        <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                                          {item.person?.batch || '—'}
                                        </td>
                                        <td className="py-2 px-3 whitespace-nowrap">
                                          <RankBadge rank={item.rk} trade={item.trade} size="sm" />
                                        </td>
                                        <td className="py-2 px-3">
                                          {item.person ? (
                                            <button
                                              type="button"
                                              onClick={() => onViewDossier(item.person!)}
                                              className={`hover:text-sky-500 hover:underline font-medium text-left cursor-pointer ${
                                                isLight ? 'text-slate-900' : 'text-white'
                                              }`}
                                            >
                                              {item.name}
                                            </button>
                                          ) : (
                                            <span>{item.name}</span>
                                          )}
                                        </td>
                                        <td className="py-2 px-3 text-center whitespace-nowrap">
                                          {getSpdBanglaBattery(item.battery)}
                                        </td>
                                        <td className="py-2 px-3 text-center">
                                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] border ${
                                            isLight
                                              ? 'bg-slate-100 text-slate-700 border-slate-200'
                                              : 'bg-slate-800 text-slate-300 border-slate-700'
                                          }`}>
                                            {item.locationOrDetail}
                                          </span>
                                        </td>
                                        <td className="py-2 px-3 text-center whitespace-nowrap">
                                          <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-mono font-bold border ${
                                            item.categoryLabel.includes('PRESENT') ||
                                            item.categoryLabel.includes('ATND') ||
                                            item.categoryLabel.includes('বার')
                                              ? isLight
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                                : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                              : isLight
                                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                                              : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                          }`}>
                                            {item.categoryLabel}
                                          </span>
                                        </td>
                                        <td className="py-2 px-3">
                                          <InlineRemarksCell
                                            value={
                                              item.person
                                                ? item.person.trgRemarks?.spdMarch || item.remarks || ''
                                                : item.remarks || ''
                                            }
                                            onSave={(val) => handleQuickSavePersonTrgRemarks(item.person, val, 'spdMarch')}
                                            isLight={isLight}
                                            readOnly={isGuest || !item.person}
                                            placeholder="+ মন্তব্য"
                                            minWidthClass="w-32 sm:w-40"
                                          />
                                        </td>
                                        {!isGuest &&
                                          (selectedSpdMarchMatrixCell.column === 'catC' ||
                                            selectedSpdMarchMatrixCell.column === 'exempted' ||
                                            selectedSpdMarchMatrixCell.column === 'over45') && (
                                            <td className="py-2 px-3 text-right">
                                              {item.canUntagField && (
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    handleToggleSpdMarchCategoryTag(
                                                      item.canUntagField!,
                                                      item.snkNo,
                                                      item.name,
                                                      'remove'
                                                    )
                                                  }
                                                  className="px-2 py-0.5 rounded bg-rose-600/85 hover:bg-rose-500 text-white text-[10px] font-semibold cursor-pointer"
                                                >
                                                  বাদ দিন
                                                </button>
                                              )}
                                            </td>
                                          )}
                                      </tr>
                                    ))
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        ) : (
                          /* 3. 7-COLUMN BANGLA NON-ATTENDED PARTY NOMINAL TABLE */
                          <div className={`border rounded-xl overflow-hidden shadow-sm ${
                            isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                          }`}>
                            <div className={`px-4 py-3 border-b space-y-2.5 ${
                              isLight ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-950/60 border-slate-800'
                            }`}>
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div>
                                  <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                    স্প্রীড মার্চ অংশগ্রহণ না করা পার্টির নামীয় তালিকা ({toBanglaDigits(activeSpdMarchState.nonAttended.length)} জন)
                                  </h3>
                                  <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                    ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি · ক্র/নং, পদবী, নাম, ব্যাটারী, না করার কারন, অবস্থান ও মন্তব্য
                                  </p>
                                </div>

                                {!isGuest && (
                                  <button
                                    type="button"
                                    onClick={handleOpenAddSpdMarchNaModal}
                                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>অনুপস্থিত সদস্য যুক্ত করুন</span>
                                  </button>
                                )}
                              </div>

                              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
                                <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs flex-wrap ${
                                  isLight ? 'bg-white border-slate-200' : 'bg-slate-950 border-slate-800'
                                }`}>
                                  <button
                                    type="button"
                                    onClick={() => setSpdMarchNaBtyFilter('All')}
                                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                      spdMarchNaBtyFilter === 'All'
                                        ? 'bg-amber-600 text-white font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    সব ({activeSpdMarchState.nonAttended.length})
                                  </button>
                                  {SPD_MARCH_BATTERY_ORDER.map((b) => {
                                    const isSel = spdMarchNaBtyFilter === b;
                                    return (
                                      <button
                                        key={b}
                                        type="button"
                                        onClick={() => setSpdMarchNaBtyFilter(isSel ? 'All' : b)}
                                        className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                          isSel
                                            ? 'bg-amber-600 text-white font-semibold'
                                            : isLight
                                            ? 'text-slate-600 hover:text-slate-900'
                                            : 'text-slate-400 hover:text-slate-200'
                                        }`}
                                      >
                                        {getSpdBanglaBattery(b)} ({spdMarchNaCountsByBattery[b]})
                                      </button>
                                    );
                                  })}
                                </div>

                                <div className="relative">
                                  <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                    isLight ? 'text-slate-400' : 'text-slate-500'
                                  }`} />
                                  <input
                                    type="text"
                                    placeholder="নাম, পদবী, কারন বা অবস্থান..."
                                    value={spdMarchNaSearch}
                                    onChange={(e) => setSpdMarchNaSearch(e.target.value)}
                                    className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-amber-500 w-full xl:w-56 ${
                                      isLight
                                        ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                                        : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                                    }`}
                                  />
                                </div>
                              </div>
                            </div>

                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                  <tr className={`border-b text-[11px] font-bold ${
                                    isLight
                                      ? 'border-slate-200 bg-slate-100/90 text-slate-700'
                                      : 'border-slate-800 bg-slate-950/70 text-slate-300'
                                  }`}>
                                    <th className="py-2.5 px-3 w-14 text-center">ক্র/নং</th>
                                    <th className="py-2.5 px-3">পদবী</th>
                                    <th className="py-2.5 px-3">নাম</th>
                                    <th className="py-2.5 px-3 text-center">ব্যাটারী</th>
                                    <th className="py-2.5 px-3 text-center">না করার কারন</th>
                                    <th className="py-2.5 px-3 text-center">অবস্থান</th>
                                    <th className="py-2.5 px-3 text-center">মন্তব্য</th>
                                    {!isGuest && <th className="py-2.5 px-3 text-right">অ্যাকশন</th>}
                                  </tr>
                                </thead>
                                <tbody className={`divide-y ${
                                  isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                                }`}>
                                  {filteredSpdMarchNonAttended.length === 0 ? (
                                    <tr>
                                      <td
                                        colSpan={isGuest ? 7 : 8}
                                        className={`py-8 text-center text-xs ${
                                          isLight ? 'text-slate-500' : 'text-slate-400'
                                        }`}
                                      >
                                        স্প্রীড মার্চে অংশগ্রহণ না করা কোনো সদস্য নেই।
                                      </td>
                                    </tr>
                                  ) : (
                                    filteredSpdMarchNonAttended.map((entry, idx) => {
                                      const isInlineEdit = editingSpdMarchNaId === entry.id;
                                      const linkedPerson = entry.snkNo
                                        ? findPerson(entry.snkNo, entry.personnelId)
                                        : undefined;

                                      if (isInlineEdit) {
                                        return (
                                          <tr
                                            key={entry.id}
                                            className={isLight ? 'bg-amber-50/70' : 'bg-amber-500/10'}
                                          >
                                            <td className="py-2 px-3 text-center font-semibold">
                                              {toBanglaDigits(idx + 1)}।
                                            </td>
                                            <td className="py-2 px-2">
                                              <input
                                                type="text"
                                                value={inlineSpdMarchNaRankTrade}
                                                onChange={(e) => setInlineSpdMarchNaRankTrade(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-2">
                                              <input
                                                type="text"
                                                value={inlineSpdMarchNaName}
                                                onChange={(e) => setInlineSpdMarchNaName(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-2">
                                              <select
                                                value={inlineSpdMarchNaBattery}
                                                onChange={(e) =>
                                                  setInlineSpdMarchNaBattery(e.target.value as SpdMarchBatteryKey)
                                                }
                                                className={`px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              >
                                                {SPD_MARCH_BATTERY_ORDER.map((b) => (
                                                  <option key={b} value={b}>
                                                    {getSpdBanglaBattery(b)} ({b})
                                                  </option>
                                                ))}
                                              </select>
                                            </td>
                                            <td className="py-2 px-2">
                                              <input
                                                type="text"
                                                value={inlineSpdMarchNaReason}
                                                onChange={(e) => setInlineSpdMarchNaReason(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-2">
                                              <input
                                                type="text"
                                                value={inlineSpdMarchNaLocation}
                                                onChange={(e) => setInlineSpdMarchNaLocation(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-2">
                                              <input
                                                type="text"
                                                value={inlineSpdMarchNaRemarks}
                                                onChange={(e) => setInlineSpdMarchNaRemarks(e.target.value)}
                                                className={`w-full px-2 py-1 text-xs rounded border ${
                                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                                }`}
                                              />
                                            </td>
                                            <td className="py-2 px-3 text-right">
                                              <div className="inline-flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handleSaveInlineSpdMarchNa(entry.id)}
                                                  className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                                                >
                                                  সেভ
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setEditingSpdMarchNaId(null)}
                                                  className={`px-2 py-1 rounded text-[11px] cursor-pointer ${
                                                    isLight ? 'bg-slate-200 text-slate-700' : 'bg-slate-800 text-slate-300'
                                                  }`}
                                                >
                                                  বাতিল
                                                </button>
                                              </div>
                                            </td>
                                          </tr>
                                        );
                                      }

                                      return (
                                        <tr
                                          key={entry.id}
                                          className={`transition-colors ${
                                            isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                                          }`}
                                        >
                                          <td className="py-2 px-3 text-center font-semibold">
                                            {toBanglaDigits(idx + 1)}।
                                          </td>
                                          <td className="py-2 px-3 whitespace-nowrap">{entry.rankTradeBn}</td>
                                          <td className="py-2 px-3">
                                            {linkedPerson ? (
                                              <button
                                                type="button"
                                                onClick={() => onViewDossier(linkedPerson)}
                                                className={`hover:text-sky-500 hover:underline cursor-pointer text-left font-medium ${
                                                  isLight ? 'text-slate-900' : 'text-white'
                                                }`}
                                                title={`${linkedPerson.snkNo} — ডসিয়ার দেখতে ক্লিক করুন`}
                                              >
                                                {entry.nameBn}
                                              </button>
                                            ) : (
                                              <span>{entry.nameBn}</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center whitespace-nowrap">
                                            {getSpdBanglaBattery(entry.battery)}
                                          </td>
                                          <td className="py-2 px-3 text-center">
                                            {entry.reasonBn ? (
                                              <span className={`inline-block px-2 py-0.5 rounded text-[11px] border ${
                                                isLight
                                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                                  : 'bg-rose-500/10 text-rose-300 border-rose-500/25'
                                              }`}>
                                                {entry.reasonBn}
                                              </span>
                                            ) : (
                                              <span className="text-slate-400">—</span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3 text-center whitespace-nowrap">
                                            <span className={`inline-block px-2 py-0.5 rounded text-[11px] border ${
                                              entry.locationBn === 'হাজির'
                                                ? isLight
                                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                                  : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                                                : isLight
                                                ? 'bg-amber-50 text-amber-800 border-amber-200'
                                                : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                                            }`}>
                                              {entry.locationBn || '—'}
                                            </span>
                                          </td>
                                          <td className="py-2 px-3 text-center text-[11px]">
                                            <InlineRemarksCell
                                              value={entry.remarksBn || ''}
                                              onSave={async (val) => {
                                                const nextList = activeSpdMarchState.nonAttended.map((na) =>
                                                  na.id === entry.id ? { ...na, remarksBn: val } : na
                                                );
                                                await persistSpdMarchYearState(
                                                  {
                                                    ...activeSpdMarchState,
                                                    nonAttended: nextList,
                                                  },
                                                  'মন্তব্য সংরক্ষণ করা হয়েছে।'
                                                );
                                              }}
                                              isLight={isLight}
                                              readOnly={isGuest}
                                              placeholder="+ মন্তব্য"
                                              align="center"
                                              minWidthClass="w-28 sm:w-36"
                                            />
                                          </td>
                                          {!isGuest && (
                                            <td className="py-2 px-3 text-right whitespace-nowrap">
                                              <div className="inline-flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  onClick={() => handleMarkSpdMarchNaAttended(entry)}
                                                  className="px-2 py-0.5 rounded bg-emerald-600/90 hover:bg-emerald-500 text-white text-[10px] font-semibold cursor-pointer"
                                                  title="অংশগ্রহণকারী হিসেবে চিহ্নিত করুন (ATND +1)"
                                                >
                                                  অংশগ্রহণ
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleStartInlineEditSpdMarchNa(entry)}
                                                  className={`p-1 rounded transition-colors cursor-pointer ${
                                                    isLight
                                                      ? 'hover:bg-slate-200 text-slate-500 hover:text-slate-800'
                                                      : 'hover:bg-slate-800 text-slate-400 hover:text-white'
                                                  }`}
                                                  title="এডিট করুন"
                                                >
                                                  <Edit3 className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteSpdMarchNaEntry(entry)}
                                                  className={`p-1 rounded transition-colors cursor-pointer ${
                                                    isLight
                                                      ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                                      : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                                  }`}
                                                  title="তালিকা থেকে বাদ দিন"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            </td>
                                          )}
                                        </tr>
                                      );
                                    })
                                  )}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* Filter Bar + New Group Button inside Date Groups View */}
                      <div className={`flex flex-col gap-3 border p-3 rounded-xl ${
                        isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs ${
                              isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
                            }`}>
                              {(['All', 'HQ Bty', 'P Bty', 'Q Bty', 'R Bty', 'EME'] as const).map((b) => (
                                <button
                                  key={b}
                                  type="button"
                                  onClick={() => setBtyFilter(b)}
                                  className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                    btyFilter === b
                                      ? 'bg-sky-600 text-white font-semibold shadow-xs'
                                      : isLight
                                      ? 'text-slate-600 hover:text-slate-900'
                                      : 'text-slate-400 hover:text-slate-200'
                                  }`}
                                >
                                  {b === 'All' ? 'সব' : b.replace(' Bty', '')}
                                </button>
                              ))}
                            </div>

                            {!isGuest && (
                              <button
                                type="button"
                                onClick={() => {
                                  setNewSpdDateInput(getDefaultDateForSpdMarchYear(selectedSpdMarchYear));
                                  setIsSpdGroupModalOpen(true);
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>নতুন গ্রুপ তৈরি</span>
                              </button>
                            )}
                          </div>

                          <div className="relative">
                            <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                              isLight ? 'text-slate-400' : 'text-slate-500'
                            }`} />
                            <input
                              type="text"
                              placeholder="সেনা নং বা নাম লিখুন..."
                              value={searchQuery}
                              onChange={(e) => setSearchQuery(e.target.value)}
                              className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-sky-500 w-full xl:w-52 ${
                                isLight
                                  ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                                  : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                              }`}
                            />
                          </div>
                        </div>
                      </div>

                      {spdMarchCountFilter === '0' ? (
                        /* 0-count personnel view with 1-click quick add */
                        <div className={`border rounded-xl overflow-hidden shadow-sm ${
                          isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                        }`}>
                          {renderRecordsTable()}
                        </div>
                      ) : (
                        /* Date-wise Groups inside Selected Spd March Year */
                        <div className="space-y-3">
                          {isLoading ? (
                            <div className={`border rounded-xl py-12 text-center text-xs ${
                              isLight ? 'bg-white border-slate-200 text-slate-500' : 'bg-slate-900 border-slate-800 text-slate-400'
                            }`}>
                              Supabase থেকে প্রশিক্ষণ রেকর্ড লোড হচ্ছে...
                            </div>
                          ) : spdMarchDateGroups.length === 0 ? (
                            <div className={`border rounded-xl py-12 px-4 text-center text-xs space-y-2 ${
                              isLight ? 'bg-white border-slate-200 text-slate-500' : 'bg-slate-900 border-slate-800 text-slate-400'
                            }`}>
                              <p className="font-medium">
                                {spdMarchCountFilter === 'All'
                                  ? `${selectedSpdMarchYear} সালে এখনো কোনো তারিখ গ্রুপ বা রেকর্ড পাওয়া যায়নি।`
                                  : `${selectedSpdMarchYear} সালে নির্ধারিত ফিল্টার অনুযায়ী কোনো সৈনিক পাওয়া যায়নি।`}
                              </p>
                              {!isGuest && spdMarchCountFilter === 'All' && (
                                <p className="text-[11px] opacity-80">
                                  উপরের &ldquo;নতুন গ্রুপ তৈরি&rdquo; বাটনে ক্লিক করে তারিখ ভিত্তিক গ্রুপ তৈরি করুন এবং নিচে সৈনিক যুক্ত করুন।
                                </p>
                              )}
                            </div>
                          ) : (
                            spdMarchDateGroups.map((group) => {
                              const isCollapsed = Boolean(collapsedSpdDates[group.date]);
                              const isQuickOpen = activeQuickAddDate === group.date;

                              return (
                                <div
                                  key={group.date}
                                  className={`border rounded-xl overflow-hidden shadow-sm ${
                                    isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                                  }`}
                                >
                                  {/* Date Group Header */}
                                  <div className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b ${
                                    isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/70 border-slate-800'
                                  }`}>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCollapsedSpdDates((prev) => ({
                                          ...prev,
                                          [group.date]: !prev[group.date],
                                        }))
                                      }
                                      className="flex items-center gap-2 text-left cursor-pointer"
                                    >
                                      {isCollapsed ? (
                                        <ChevronRight className={`w-4 h-4 ${isLight ? 'text-slate-500' : 'text-slate-400'}`} />
                                      ) : (
                                        <ChevronDown className={`w-4 h-4 ${isLight ? 'text-slate-500' : 'text-slate-400'}`} />
                                      )}
                                      <Calendar className="w-4 h-4 text-sky-500 shrink-0" />
                                      <span className={`text-sm font-bold tracking-tight ${
                                        isLight ? 'text-slate-900' : 'text-white'
                                      }`}>
                                        {formatSpdDateLabel(group.date)}
                                      </span>
                                      <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                        isLight
                                          ? 'bg-sky-50 text-sky-800 border-sky-200'
                                          : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                      }`}>
                                        {group.records.length} জন
                                      </span>
                                    </button>

                                    {!isGuest && (
                                      <div className="flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (isQuickOpen) {
                                              setActiveQuickAddDate(null);
                                              setQuickAddSearch('');
                                            } else {
                                              setCollapsedSpdDates((prev) => ({ ...prev, [group.date]: false }));
                                              setActiveQuickAddDate(group.date);
                                              setQuickAddSearch('');
                                            }
                                          }}
                                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                            isQuickOpen
                                              ? isLight
                                                ? 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                                                : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                                              : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                          }`}
                                        >
                                          {isQuickOpen ? (
                                            <>
                                              <X className="w-3 h-3" />
                                              <span>বন্ধ করুন</span>
                                            </>
                                          ) : (
                                            <>
                                              <Plus className="w-3 h-3" />
                                              <span>সৈনিক যুক্ত করুন</span>
                                            </>
                                          )}
                                        </button>

                                        {group.records.length === 0 && (
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveEmptySpdDateGroup(group.date)}
                                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                              isLight
                                                ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                                : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                            }`}
                                            title="খালি তারিখ গ্রুপ সরান"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>

                                  {/* Inline Quick-Add Soldier Search & Normal Suggestion Dropdown */}
                                  {!isGuest && isQuickOpen && (
                                    <div className={`px-3.5 py-2.5 border-b space-y-1.5 ${
                                      isLight ? 'bg-emerald-50/50 border-slate-200' : 'bg-emerald-500/5 border-slate-800'
                                    }`}>
                                      <div className="flex items-center gap-2">
                                        <div className="relative flex-1">
                                          <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                            isLight ? 'text-slate-400' : 'text-slate-500'
                                          }`} />
                                          <input
                                            type="text"
                                            autoFocus
                                            placeholder="সেনা নং, পদবি বা নাম লিখুন..."
                                            value={quickAddSearch}
                                            disabled={Boolean(isQuickSavingKey)}
                                            onChange={(e) => setQuickAddSearch(e.target.value)}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Enter') {
                                                e.preventDefault();
                                                if (!quickAddSearch.trim()) return;
                                                const firstAvailable = quickAddCandidates.find((c) => !c.alreadyInDate);
                                                if (firstAvailable) {
                                                  handleQuickAddSoldierToDate(firstAvailable.person, group.date);
                                                } else {
                                                  showNotification('এই নামে নতুন যুক্ত করার মতো কোনো সৈনিক পাওয়া যায়নি।');
                                                }
                                              } else if (e.key === 'Escape') {
                                                setActiveQuickAddDate(null);
                                                setQuickAddSearch('');
                                              }
                                            }}
                                            className={`w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 ${
                                              isLight
                                                ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                                : 'bg-slate-950 border-slate-700 text-slate-100 placeholder-slate-500'
                                            }`}
                                          />
                                          {quickAddSearch && (
                                            <button
                                              type="button"
                                              onClick={() => setQuickAddSearch('')}
                                              className={`absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                                                isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-400 hover:text-white'
                                              }`}
                                              title="ক্লিয়ার করুন"
                                            >
                                              <X className="w-3.5 h-3.5" />
                                            </button>
                                          )}
                                        </div>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setActiveQuickAddDate(null);
                                            setQuickAddSearch('');
                                          }}
                                          className={`p-1.5 rounded-lg border cursor-pointer ${
                                            isLight
                                              ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                                              : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                                          }`}
                                          title="বন্ধ করুন"
                                        >
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>

                                      {quickAddSearch.trim().length > 0 && (
                                        <div className={`border divide-y rounded-xl max-h-56 overflow-y-auto shadow-lg ${
                                          isLight
                                            ? 'bg-white border-slate-200 divide-slate-100'
                                            : 'bg-slate-900 border-slate-700 divide-slate-800'
                                        }`}>
                                          {quickAddCandidates.length > 0 ? (
                                            quickAddCandidates.map(({ person, pKey, alreadyInDate }) => {
                                              const isSavingThis = isQuickSavingKey === `${group.date}::${pKey}`;
                                              return (
                                                <button
                                                  key={pKey}
                                                  type="button"
                                                  disabled={alreadyInDate || isSavingThis}
                                                  onClick={() => handleQuickAddSoldierToDate(person, group.date)}
                                                  className={`w-full p-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                                    alreadyInDate
                                                      ? isLight
                                                        ? 'bg-slate-50 text-slate-400 cursor-default'
                                                        : 'bg-slate-950/60 text-slate-500 cursor-default'
                                                      : isLight
                                                      ? 'hover:bg-emerald-50 text-slate-900 cursor-pointer'
                                                      : 'hover:bg-slate-800 text-slate-200 cursor-pointer'
                                                  }`}
                                                >
                                                  <div className="flex items-center gap-2 min-w-0">
                                                    <span className={`font-mono font-bold shrink-0 ${
                                                      isLight ? 'text-amber-700' : 'text-amber-400'
                                                    }`}>
                                                      {person.snkNo}
                                                    </span>
                                                    <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                                                    <span className="font-semibold truncate">{person.name}</span>
                                                    <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${
                                                      isLight
                                                        ? 'bg-slate-100 border-slate-200 text-slate-600'
                                                        : 'bg-slate-950 border-slate-800 text-slate-400'
                                                    }`}>
                                                      {person.battery}
                                                    </span>
                                                  </div>
                                                  {alreadyInDate ? (
                                                    <span className="text-[10px] font-mono text-emerald-500 inline-flex items-center gap-1 shrink-0">
                                                      <CheckCircle2 className="w-3 h-3" />
                                                      <span>যুক্ত আছে</span>
                                                    </span>
                                                  ) : (
                                                    <span className="text-[10px] font-mono text-emerald-400 shrink-0">
                                                      {isSavingThis ? 'যুক্ত হচ্ছে...' : '+ যুক্ত'}
                                                    </span>
                                                  )}
                                                </button>
                                              );
                                            })
                                          ) : (
                                            <div className={`p-3 text-center text-xs ${
                                              isLight ? 'text-slate-500' : 'text-slate-400'
                                            }`}>
                                              &ldquo;{quickAddSearch}&rdquo; দিয়ে কোনো সৈনিক পাওয়া যায়নি
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}

                                  {/* Date Group Personnel List */}
                                  {!isCollapsed && (
                                    group.records.length === 0 ? (
                                      <div className={`py-6 px-4 text-center text-xs ${
                                        isLight ? 'text-slate-500' : 'text-slate-400'
                                      }`}>
                                        এই তারিখে এখনো কোনো সৈনিক যুক্ত হয়নি। উপরের <span className="font-semibold text-emerald-500">+ সৈনিক যুক্ত করুন</span> বাটনে ক্লিক করে নাম যুক্ত করুন।
                                      </div>
                                    ) : (
                                      <div className="overflow-x-auto">
                                        <table className="w-full text-left text-xs border-collapse">
                                          <thead>
                                            <tr className={`border-b text-[11px] uppercase tracking-wider font-mono ${
                                              isLight
                                                ? 'border-slate-200 bg-slate-100/70 text-slate-700'
                                                : 'border-slate-800 bg-slate-950/50 text-slate-400'
                                            }`}>
                                              <th className="py-2 px-3 w-10 text-center">#</th>
                                              <th className="py-2 px-3">সেনা নং</th>
                                              <th className="py-2 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                                              <th className="py-2 px-3">পদবি, ট্রেড ও নাম</th>
                                              <th className="py-2 px-3">ব্যাটারী</th>
                                              <th className="py-2 px-3 text-center">{selectedSpdMarchYear}-এ সম্পন্ন</th>
                                              <th className="py-2 px-3">মন্তব্য (Remarks)</th>
                                              <th className="py-2 px-3 text-right">অ্যাকশন</th>
                                            </tr>
                                          </thead>
                                          <tbody className={`divide-y ${
                                            isLight
                                              ? 'divide-slate-200 text-slate-800'
                                              : 'divide-slate-800/60 text-slate-200'
                                          }`}>
                                            {group.records.map((item, idx) => {
                                              const person = findPerson(item.snkNo, item.personnelId) || {
                                                id: item.id,
                                                snkNo: item.snkNo,
                                                rk: item.rk,
                                                trade: '-',
                                                name: item.name,
                                                battery: item.battery,
                                                status: 'In Unit',
                                                phone: '',
                                              };
                                              const spdMarchCount = spdMarchCountMap.get(getSoldierKey(item)) || 0;
                                              return (
                                                <tr
                                                  key={item.id || idx}
                                                  className={`transition-colors ${
                                                    isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                                                  }`}
                                                >
                                                  <td className={`py-2 px-3 text-center font-mono text-[11px] ${
                                                    isLight ? 'text-slate-400' : 'text-slate-500'
                                                  }`}>
                                                    {idx + 1}
                                                  </td>
                                                  <td className={`py-2 px-3 font-mono font-bold ${
                                                    isLight ? 'text-sky-700' : 'text-sky-400'
                                                  }`}>
                                                    {item.snkNo}
                                                  </td>
                                                  <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${
                                                    isLight ? 'text-slate-700' : 'text-slate-300'
                                                  }`}>
                                                    {findPerson(item.snkNo, item.personnelId)?.batch || '—'}
                                                  </td>
                                                  <td className="py-2 px-3">
                                                    <div className="flex items-center gap-2">
                                                      <RankBadge rank={item.rk} trade={person.trade} size="sm" />
                                                      <button
                                                        type="button"
                                                        onClick={() => onViewDossier(person)}
                                                        className={`font-medium hover:text-emerald-500 hover:underline cursor-pointer text-left transition-colors ${
                                                          isLight ? 'text-slate-900' : 'text-white'
                                                        }`}
                                                        title="ক্লিক করে ডসিয়ার দেখুন"
                                                      >
                                                        {item.name}
                                                      </button>
                                                    </div>
                                                  </td>
                                                  <td className={`py-2 px-3 font-mono ${
                                                    isLight ? 'text-slate-700' : 'text-slate-300'
                                                  }`}>
                                                    {item.battery}
                                                  </td>
                                                  <td className="py-2 px-3 text-center">
                                                    <span
                                                      className={`inline-block font-mono text-[11px] font-bold px-2 py-0.5 rounded border ${
                                                        spdMarchCount >= 4
                                                          ? isLight
                                                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                                                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                                          : spdMarchCount === 3
                                                          ? isLight
                                                            ? 'bg-violet-50 text-violet-800 border-violet-300'
                                                            : 'bg-violet-500/15 text-violet-300 border-violet-500/30'
                                                          : spdMarchCount === 2
                                                          ? isLight
                                                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                                          : spdMarchCount === 1
                                                          ? isLight
                                                            ? 'bg-sky-50 text-sky-800 border-sky-300'
                                                            : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                                                          : isLight
                                                          ? 'bg-slate-100 text-slate-600 border-slate-200'
                                                          : 'bg-slate-800 text-slate-400 border-slate-700'
                                                      }`}
                                                    >
                                                      {spdMarchCount === 1
                                                        ? 'একবার (১)'
                                                        : spdMarchCount === 2
                                                        ? 'দুইবার (২)'
                                                        : spdMarchCount === 3
                                                        ? 'তিনবার (৩)'
                                                        : spdMarchCount === 4
                                                        ? 'চারবার (৪)'
                                                        : `${spdMarchCount} বার`}
                                                    </span>
                                                  </td>
                                                  <td className="py-2 px-3">
                                                    <InlineRemarksCell
                                                      value={item.remarks || ''}
                                                      onSave={(val) => handleQuickSaveTrgRecordRemarks(item, val)}
                                                      isLight={isLight}
                                                      readOnly={isGuest}
                                                      placeholder="+ মন্তব্য"
                                                      minWidthClass="w-32 sm:w-40"
                                                    />
                                                  </td>
                                                  <td className="py-2 px-3 text-right">
                                                    {!isGuest ? (
                                                      <button
                                                        type="button"
                                                        onClick={() => handleDeleteRecord(item.id, item.name)}
                                                        className={`p-1.5 rounded transition-colors cursor-pointer ${
                                                          isLight
                                                            ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                                            : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                                        }`}
                                                        title="এই তারিখ গ্রুপ থেকে বাদ দিন"
                                                      >
                                                        <Trash2 className="w-3.5 h-3.5" />
                                                      </button>
                                                    ) : (
                                                      <span className="text-[11px] text-slate-500">-</span>
                                                    )}
                                                  </td>
                                                </tr>
                                              );
                                            })}
                                          </tbody>
                                        </table>
                                      </div>
                                    )
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </>
                  )}
                </div>
              );
            })()
          ) : selectedModule === 'RET' ? (
            /* ==================== RET RIGHT PANEL (Official RET STATE Matrix + Non-Attending List + Board Pass/Fail) ==================== */
            <div className="space-y-3">
              {/* Top Header Card: RET STATE Title, Year Switcher, View Mode Tabs & Print/Edit Actions */}
              <div className={`border rounded-xl p-4 space-y-3 ${
                isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
              }`}>
                <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b ${
                  isLight ? 'border-slate-200' : 'border-slate-800'
                }`}>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        RET STATE–{selectedRetYear}
                      </h2>
                      <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                        isLight
                          ? 'bg-amber-100 text-amber-900 border-amber-300'
                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                      }`}>
                        DATE: {formatRetDateDDMMYYYY(isEditingRetMatrix ? draftRetDate : activeRetState.date)}
                      </span>
                      <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                        isLight
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}>
                        {activeRetTotalRow.atnd}/{activeRetTotalRow.present} উপস্থিত · {activeRetState.nonAttended.length} অনুপস্থিত
                      </span>
                    </div>
                    <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      {selectedRetYear} সালের প্রস্তুতি মূল্যায়ন পরীক্ষা (RET) — ব্যাটারীভিত্তিক স্টেট ও অংশগ্রহণ না করা পার্টির নামীয় তালিকা
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      disabled={isDownloadingRetPdf}
                      onClick={async () => {
                        setIsDownloadingRetPdf(true);
                        try {
                          await downloadRetStatePdf(activeRetState);
                          showNotification(`RET STATE–${activeRetState.year} PDF ডাউনলোড সম্পন্ন।`);
                        } finally {
                          setIsDownloadingRetPdf(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isDownloadingRetPdf ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        downloadRetStateExcel(activeRetState);
                        showNotification(`RET STATE–${activeRetState.year} Excel ডাউনলোড সম্পন্ন।`);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shadow-xs"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsRetPrintOpen(true)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        isLight
                          ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                          : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                      }`}
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>প্রিভিউ / প্রিন্ট</span>
                    </button>
                  </div>
                </div>

                {/* Year Switcher + Sub-View Tabs */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {retYears.map((yr) => {
                      const isSel = selectedRetYear === yr;
                      const yrEntries = retYearCounts[yr] || 0;
                      return (
                        <button
                          key={yr}
                          type="button"
                          onClick={() => handleSelectRetYear(yr)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-medium border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                            isSel
                              ? 'bg-amber-600 text-white border-amber-500 font-semibold'
                              : isLight
                              ? 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
                          }`}
                        >
                          <span>{yr}</span>
                          <span className={`text-[10px] ${
                            isSel ? 'text-amber-100' : isLight ? 'text-slate-500' : 'text-slate-400'
                          }`}>
                            ({yrEntries})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <div className={`inline-flex items-center gap-1 p-1 rounded-lg border text-xs ${
                    isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
                  }`}>
                    <button
                      type="button"
                      onClick={() => setRetViewMode('state')}
                      className={`px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer ${
                        retViewMode === 'state'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : isLight
                          ? 'text-slate-600 hover:text-slate-900'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      RET State ও অনুপস্থিত তালিকা
                    </button>
                    <button
                      type="button"
                      onClick={() => setRetViewMode('boards')}
                      className={`px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer ${
                        retViewMode === 'boards'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : isLight
                          ? 'text-slate-600 hover:text-slate-900'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      বোর্ড ও ফলাফল রেকর্ড ({retBoardsInSelectedYear.length})
                    </button>
                  </div>
                </div>

                {/* Official RET State View (PDF Layout) vs Boards View */}
                {retViewMode === 'boards' && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                    {(
                      [
                        {
                          key: 'Appeared' as RetResultFilter,
                          label: 'Appeared (উপস্থিত)',
                          val: retYearStats.appeared,
                          activeCls: 'border-cyan-500 bg-cyan-500/15 text-cyan-400',
                          baseCls: isLight
                            ? 'bg-slate-50 border-slate-200 text-cyan-700 hover:border-cyan-400'
                            : 'bg-slate-950/70 border-slate-800 text-cyan-400 hover:border-cyan-500/40',
                        },
                        {
                          key: 'Passed' as RetResultFilter,
                          label: 'Passed (পাস)',
                          val: retYearStats.passed,
                          activeCls: 'border-emerald-500 bg-emerald-500/15 text-emerald-400',
                          baseCls: isLight
                            ? 'bg-slate-50 border-slate-200 text-emerald-700 hover:border-emerald-400'
                            : 'bg-slate-950/70 border-slate-800 text-emerald-400 hover:border-emerald-500/40',
                        },
                        {
                          key: 'Failed' as RetResultFilter,
                          label: 'Failed (ফেল)',
                          val: retYearStats.failed,
                          activeCls: 'border-rose-500 bg-rose-500/15 text-rose-400',
                          baseCls: isLight
                            ? 'bg-slate-50 border-slate-200 text-rose-700 hover:border-rose-400'
                            : 'bg-slate-950/70 border-slate-800 text-rose-400 hover:border-rose-500/40',
                        },
                        {
                          key: 'Not Appeared' as RetResultFilter,
                          label: 'Not Appeared (অনুপস্থিত)',
                          val: retNotAppearedPersonnel.length,
                          activeCls: 'border-amber-500 bg-amber-500/15 text-amber-400',
                          baseCls: isLight
                            ? 'bg-slate-50 border-slate-200 text-amber-700 hover:border-amber-400'
                            : 'bg-slate-950/70 border-slate-800 text-amber-400 hover:border-amber-500/40',
                        },
                      ]
                    ).map((box) => {
                      const isActive = retResultFilter === box.key;
                      return (
                        <button
                          key={box.key}
                          type="button"
                          onClick={() => setRetResultFilter(isActive ? 'All' : box.key)}
                          className={`rounded-lg border p-2.5 text-left transition-all cursor-pointer ${
                            isActive ? box.activeCls : box.baseCls
                          }`}
                        >
                          <div className="text-lg font-bold font-mono tabular-nums leading-none">
                            {box.val} <span className="text-xs font-normal">জন</span>
                          </div>
                          <div className={`text-[10px] font-medium mt-1 ${
                            isLight ? 'text-slate-600' : 'text-slate-400'
                          }`}>
                            {box.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {retViewMode === 'state' ? (
                <div className="space-y-3">
                  {/* 1. OFFICIAL RET STATE BATTERY MATRIX TABLE */}
                  <div className={`border rounded-xl overflow-hidden shadow-sm ${
                    isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                  }`}>
                    {/* Toolbar above Matrix */}
                    <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 border-b ${
                      isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/70 border-slate-800'
                    }`}>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-xs font-bold tracking-wide ${isLight ? 'text-slate-900' : 'text-white'}`}>
                          RET STATE–{selectedRetYear}
                        </span>
                        <span className={`text-[11px] font-mono ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                          তারিখ:
                        </span>
                        <input
                          type="date"
                          disabled={isGuest}
                          value={isEditingRetMatrix ? draftRetDate : activeRetState.date}
                          onChange={(e) => handleRetStateDateChange(e.target.value)}
                          className={`px-2 py-1 rounded border text-[11px] font-mono focus:outline-none focus:border-amber-500 ${
                            isLight
                              ? 'bg-white border-slate-300 text-slate-800'
                              : 'bg-slate-900 border-slate-700 text-slate-200'
                          }`}
                        />
                      </div>

                      {!isGuest && (
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={handleSyncRetMatrixFromLiveDb}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              isLight
                                ? 'bg-white hover:bg-slate-100 text-slate-700 border-slate-300'
                                : 'bg-slate-900 hover:bg-slate-800 text-slate-200 border-slate-700'
                            }`}
                            title="মাস্টার পার্সোনেল ও RET বোর্ড থেকে সংখ্যা গণনা করুন"
                          >
                            <RefreshCw className="w-3 h-3 text-cyan-500" />
                            <span>Live DB Sync</span>
                          </button>

                          {isEditingRetMatrix ? (
                            <>
                              <button
                                type="button"
                                onClick={() => setIsEditingRetMatrix(false)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                                  isLight
                                    ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                                }`}
                              >
                                বাতিল
                              </button>
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={handleSaveRetMatrix}
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>সংরক্ষণ</span>
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={handleStartEditRetMatrix}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                                isLight
                                  ? 'bg-amber-50 hover:bg-amber-100 text-amber-800 border-amber-300'
                                  : 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/30'
                              }`}
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>সংখ্যা এডিট</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Subtle interactive drill-down hint */}
                    {!isEditingRetMatrix && (
                      <div className={`px-4 py-1.5 border-b text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                        isLight
                          ? 'bg-amber-50/60 border-slate-200 text-amber-900'
                          : 'bg-amber-500/5 border-slate-800 text-amber-300/90'
                      }`}>
                        <span>
                          যেকোনো সংখ্যা বক্সে ক্লিক করলে নিচে সেই ক্যাটাগরীর নমিনাল তালিকা দেখাবে।
                        </span>
                        {selectedRetMatrixCell.column !== 'notAtnd' && (
                          <button
                            type="button"
                            onClick={() => handleSelectRetMatrixCell('All', 'notAtnd')}
                            className={`px-2 py-0.5 rounded font-semibold border cursor-pointer transition-colors ${
                              isLight
                                ? 'bg-white border-amber-300 text-amber-800 hover:bg-amber-100'
                                : 'bg-slate-900 border-amber-500/40 text-amber-300 hover:bg-amber-500/20'
                            }`}
                          >
                            NOT ATND তালিকা ({activeRetState.nonAttended.length}) দেখুন
                          </button>
                        )}
                      </div>
                    )}

                    {/* 14-Column Battery Summary Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-center text-xs border-collapse">
                        <thead>
                          <tr className={`border-b text-[10px] font-mono font-bold uppercase tracking-wider ${
                            isLight
                              ? 'border-slate-300 bg-slate-100 text-slate-800'
                              : 'border-slate-700 bg-slate-950 text-slate-200'
                          }`}>
                            <th className="py-2.5 px-2.5 text-left border-r border-slate-200 dark:border-slate-800">BTY</th>
                            <th className="py-2.5 px-1.5">POSTED</th>
                            <th className="py-2.5 px-1.5">ATTS</th>
                            <th className="py-2.5 px-1.5">MSN</th>
                            <th className="py-2.5 px-1.5">NCE/U</th>
                            <th className="py-2.5 px-1.5">45-OVER</th>
                            <th className="py-2.5 px-1.5">OFFR</th>
                            <th className={`py-2.5 px-1.5 ${isLight ? 'bg-slate-200/70' : 'bg-slate-800/70'}`}>TOTAL OUT</th>
                            <th className={`py-2.5 px-1.5 ${isLight ? 'bg-cyan-50 text-cyan-900' : 'bg-cyan-500/10 text-cyan-300'}`}>PRESENT</th>
                            <th className={`py-2.5 px-1.5 ${isLight ? 'bg-indigo-50 text-indigo-900' : 'bg-indigo-500/10 text-indigo-300'}`}>ATND</th>
                            <th className={`py-2.5 px-1.5 ${isLight ? 'bg-amber-50 text-amber-900' : 'bg-amber-500/10 text-amber-300'}`}>NOT ATND</th>
                            <th className={`py-2.5 px-1.5 ${isLight ? 'bg-emerald-50 text-emerald-900' : 'bg-emerald-500/10 text-emerald-300'}`}>PASSED</th>
                            <th className={`py-2.5 px-1.5 ${isLight ? 'bg-rose-50 text-rose-900' : 'bg-rose-500/10 text-rose-300'}`}>FAILED</th>
                            <th className="py-2.5 px-2">RMK</th>
                          </tr>
                        </thead>
                        <tbody className={`divide-y ${
                          isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800 text-slate-200'
                        }`}>
                          {activeRetComputedRows.map((row) => {
                            const isFilteredBty = selectedRetMatrixCell.battery === row.battery;
                            const isBoxActive = (col: RetMatrixColumnKey) =>
                              !isEditingRetMatrix &&
                              selectedRetMatrixCell.battery === row.battery &&
                              selectedRetMatrixCell.column === col;

                            const renderInteractiveBox = (
                              col: RetMatrixColumnKey,
                              val: number,
                              editableField?: 'posted' | 'atts' | 'msn' | 'nceU' | 'over45' | 'offr' | 'passed' | 'failed',
                              baseBgCls = ''
                            ) => {
                              if (isEditingRetMatrix && editableField) {
                                return (
                                  <td className={`py-2 px-1.5 ${baseBgCls}`}>
                                    <input
                                      type="number"
                                      min={0}
                                      value={val}
                                      onChange={(e) => handleUpdateDraftRetCell(row.battery, editableField, e.target.value)}
                                      className={`w-12 px-1 py-0.5 text-center font-mono text-xs rounded border focus:outline-none focus:border-amber-500 ${
                                        isLight
                                          ? 'bg-white border-slate-300 text-slate-900'
                                          : 'bg-slate-950 border-slate-700 text-white'
                                      }`}
                                    />
                                  </td>
                                );
                              }
                              const active = isBoxActive(col);
                              return (
                                <td className={`p-0.5 ${baseBgCls}`}>
                                  <button
                                    type="button"
                                    disabled={isEditingRetMatrix}
                                    onClick={() => handleSelectRetMatrixCell(row.battery, col)}
                                    title={`${row.battery} — ${RET_MATRIX_COLUMN_META[col].shortLabel} নমিনাল তালিকা দেখতে ক্লিক করুন`}
                                    className={`w-full py-1.5 px-1.5 rounded font-mono font-semibold tabular-nums transition-all ${
                                      isEditingRetMatrix
                                        ? 'cursor-default opacity-75'
                                        : 'cursor-pointer hover:ring-1 hover:ring-amber-400/80 hover:bg-amber-500/10'
                                    } ${
                                      active
                                        ? 'ring-2 ring-amber-500 bg-amber-500/20 font-extrabold shadow-xs'
                                        : ''
                                    }`}
                                  >
                                    {padRetTwoDigits(val)}
                                  </button>
                                </td>
                              );
                            };

                            return (
                              <tr
                                key={row.battery}
                                className={`transition-colors ${
                                  isFilteredBty && !isEditingRetMatrix
                                    ? isLight
                                      ? 'bg-amber-50/40'
                                      : 'bg-amber-500/5'
                                    : ''
                                }`}
                              >
                                <td className={`py-1.5 px-2.5 text-left font-bold whitespace-nowrap border-r ${
                                  isLight ? 'border-slate-200 text-slate-900' : 'border-slate-800 text-white'
                                }`}>
                                  <button
                                    type="button"
                                    disabled={isEditingRetMatrix}
                                    onClick={() =>
                                      handleSelectRetMatrixCell(
                                        isFilteredBty ? 'All' : row.battery,
                                        selectedRetMatrixCell.column
                                      )
                                    }
                                    className={`text-left font-bold ${
                                      isEditingRetMatrix ? '' : 'cursor-pointer hover:text-amber-500'
                                    }`}
                                    title={
                                      !isEditingRetMatrix
                                        ? `${row.battery} (${RET_MATRIX_COLUMN_META[selectedRetMatrixCell.column].shortLabel}) ফিল্টার করুন`
                                        : undefined
                                    }
                                  >
                                    {row.battery}
                                  </button>
                                </td>
                                {renderInteractiveBox('posted', row.posted, 'posted')}
                                {renderInteractiveBox('atts', row.atts, 'atts')}
                                {renderInteractiveBox('msn', row.msn, 'msn')}
                                {renderInteractiveBox('nceU', row.nceU, 'nceU')}
                                {renderInteractiveBox('over45', row.over45, 'over45')}
                                {renderInteractiveBox('offr', row.offr, 'offr')}
                                {renderInteractiveBox(
                                  'totalOut',
                                  row.totalOut,
                                  undefined,
                                  isLight ? 'bg-slate-100/80 text-slate-900' : 'bg-slate-800/40 text-slate-100'
                                )}
                                {renderInteractiveBox(
                                  'present',
                                  row.present,
                                  undefined,
                                  isLight ? 'bg-cyan-50/60 text-cyan-800' : 'bg-cyan-500/5 text-cyan-300'
                                )}
                                {renderInteractiveBox(
                                  'atnd',
                                  row.atnd,
                                  undefined,
                                  isLight ? 'bg-indigo-50/60 text-indigo-800' : 'bg-indigo-500/5 text-indigo-300'
                                )}
                                {renderInteractiveBox(
                                  'notAtnd',
                                  row.notAtnd,
                                  undefined,
                                  isLight ? 'bg-amber-50/70 text-amber-800' : 'bg-amber-500/10 text-amber-300'
                                )}
                                {renderInteractiveBox(
                                  'passed',
                                  row.passed,
                                  'passed',
                                  isLight ? 'bg-emerald-50/50 text-emerald-800' : 'bg-emerald-500/5 text-emerald-300'
                                )}
                                {renderInteractiveBox(
                                  'failed',
                                  row.failed,
                                  'failed',
                                  isLight ? 'bg-rose-50/50 text-rose-800' : 'bg-rose-500/5 text-rose-300'
                                )}
                                <td className="py-2 px-2">
                                  {isEditingRetMatrix ? (
                                    <input
                                      type="text"
                                      value={row.rmk}
                                      onChange={(e) => handleUpdateDraftRetCell(row.battery, 'rmk', e.target.value)}
                                      placeholder="RMK"
                                      className={`w-20 px-1.5 py-0.5 text-xs rounded border focus:outline-none focus:border-amber-500 ${
                                        isLight
                                          ? 'bg-white border-slate-300 text-slate-900'
                                          : 'bg-slate-950 border-slate-700 text-white'
                                      }`}
                                    />
                                  ) : (
                                    <span className="text-[11px]">{row.rmk || '—'}</span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}

                          {/* Total Row (every cell clickable to view all-battery nominal roll for that column) */}
                          <tr className={`border-t-2 font-bold ${
                            isLight
                              ? 'border-slate-300 bg-slate-100 text-slate-900'
                              : 'border-slate-700 bg-slate-950 text-white'
                          }`}>
                            <td className="py-2 px-2.5 text-left font-extrabold border-r border-slate-200 dark:border-slate-800">
                              <button
                                type="button"
                                disabled={isEditingRetMatrix}
                                onClick={() => handleSelectRetMatrixCell('All', selectedRetMatrixCell.column)}
                                className={`font-extrabold ${isEditingRetMatrix ? '' : 'cursor-pointer hover:text-amber-500'}`}
                                title="সব ব্যাটারীর নমিনাল দেখুন"
                              >
                                Total
                              </button>
                            </td>
                            {(
                              [
                                { col: 'posted', val: activeRetTotalRow.posted, cls: '' },
                                { col: 'atts', val: activeRetTotalRow.atts, cls: '' },
                                { col: 'msn', val: activeRetTotalRow.msn, cls: '' },
                                { col: 'nceU', val: activeRetTotalRow.nceU, cls: '' },
                                { col: 'over45', val: activeRetTotalRow.over45, cls: '' },
                                { col: 'offr', val: activeRetTotalRow.offr, cls: '' },
                                { col: 'totalOut', val: activeRetTotalRow.totalOut, cls: '' },
                                { col: 'present', val: activeRetTotalRow.present, cls: 'text-cyan-500' },
                                { col: 'atnd', val: activeRetTotalRow.atnd, cls: 'text-indigo-400' },
                                { col: 'notAtnd', val: activeRetTotalRow.notAtnd, cls: 'text-amber-500' },
                                { col: 'passed', val: activeRetTotalRow.passed, cls: 'text-emerald-500' },
                                { col: 'failed', val: activeRetTotalRow.failed, cls: 'text-rose-500' },
                              ] as Array<{ col: RetMatrixColumnKey; val: number; cls: string }>
                            ).map(({ col, val, cls }) => {
                              const active =
                                !isEditingRetMatrix &&
                                selectedRetMatrixCell.battery === 'All' &&
                                selectedRetMatrixCell.column === col;
                              return (
                                <td key={col} className={`p-0.5 ${cls}`}>
                                  <button
                                    type="button"
                                    disabled={isEditingRetMatrix}
                                    onClick={() => handleSelectRetMatrixCell('All', col)}
                                    title={`Total — ${RET_MATRIX_COLUMN_META[col].shortLabel} নমিনাল তালিকা দেখতে ক্লিক করুন`}
                                    className={`w-full py-2 px-1.5 rounded font-mono font-extrabold tabular-nums transition-all ${
                                      isEditingRetMatrix
                                        ? 'cursor-default opacity-75'
                                        : 'cursor-pointer hover:ring-1 hover:ring-amber-400/80 hover:bg-amber-500/15'
                                    } ${
                                      active
                                        ? 'ring-2 ring-amber-500 bg-amber-500/20 shadow-xs'
                                        : ''
                                    }`}
                                  >
                                    {padRetTwoDigits(val)}
                                  </button>
                                </td>
                              );
                            })}
                            <td className="py-2.5 px-2">—</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* 2. NOMINAL ROLL SECTION BELOW MATRIX (Dynamic by clicked box; defaults to NOT ATND) */}
                  <div ref={retNominalSectionRef}>
                    {selectedRetMatrixCell.column === 'notAtnd' ? (
                      <div className={`border rounded-xl overflow-hidden shadow-sm ${
                        isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                        <div className={`px-4 py-3 border-b space-y-2.5 ${
                          isLight ? 'bg-slate-50/70 border-slate-200' : 'bg-slate-950/60 border-slate-800'
                        }`}>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                আরইটি অংশগ্রহণ না করা পার্টির নামীয় তালিকা
                              </h3>
                              <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি · মোট {toBanglaDigits(activeRetState.nonAttended.length)} জন (প্রদর্শিত {toBanglaDigits(filteredRetNonAttended.length)} জন)
                              </p>
                            </div>

                            {!isGuest && (
                              <button
                                type="button"
                                onClick={handleOpenAddRetNaModal}
                                className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 shadow-xs"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>অনুপস্থিত সদস্য যুক্ত করুন</span>
                              </button>
                            )}
                          </div>

                          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
                            <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs flex-wrap ${
                              isLight ? 'bg-white border-slate-200' : 'bg-slate-950 border-slate-800'
                            }`}>
                              <button
                                type="button"
                                onClick={() => {
                                  setRetNaBtyFilter('All');
                                  setSelectedRetMatrixCell({ battery: 'All', column: 'notAtnd' });
                                }}
                                className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                  retNaBtyFilter === 'All'
                                    ? 'bg-amber-600 text-white font-semibold'
                                    : isLight
                                    ? 'text-slate-600 hover:text-slate-900'
                                    : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                সব ({activeRetState.nonAttended.length})
                              </button>
                              {RET_BATTERY_ORDER.map((b) => {
                                const isSel = retNaBtyFilter === b;
                                return (
                                  <button
                                    key={b}
                                    type="button"
                                    onClick={() => {
                                      const nextB = isSel ? 'All' : b;
                                      setRetNaBtyFilter(nextB);
                                      setSelectedRetMatrixCell({ battery: nextB, column: 'notAtnd' });
                                    }}
                                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                      isSel
                                        ? 'bg-amber-600 text-white font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {getRetBanglaBattery(b)} ({retNaCountsByBattery[b]})
                                  </button>
                                );
                              })}
                            </div>

                            <div className="relative">
                              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                isLight ? 'text-slate-400' : 'text-slate-500'
                              }`} />
                              <input
                                type="text"
                                placeholder="নাম, পদবী, অবস্থান বা মন্তব্য..."
                                value={retNaSearch}
                                onChange={(e) => setRetNaSearch(e.target.value)}
                                className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-amber-500 w-full xl:w-56 ${
                                  isLight
                                    ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                                    : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                                }`}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead>
                              <tr className={`border-b text-[11px] font-bold ${
                                isLight
                                  ? 'border-slate-200 bg-slate-100/90 text-slate-700'
                                  : 'border-slate-800 bg-slate-950/70 text-slate-300'
                              }`}>
                                <th className="py-2.5 px-3 w-14 text-center">ক্র/নং</th>
                                <th className="py-2.5 px-3">পদবী</th>
                                <th className="py-2.5 px-3">নাম</th>
                                <th className="py-2.5 px-3 text-center">ব্যাটারী</th>
                                <th className="py-2.5 px-3 text-center">অবস্থান</th>
                                <th className="py-2.5 px-3 text-center">মন্তব্য</th>
                                {!isGuest && <th className="py-2.5 px-3 text-right">অ্যাকশন</th>}
                              </tr>
                            </thead>
                            <tbody className={`divide-y ${
                              isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                            }`}>
                              {filteredRetNonAttended.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={isGuest ? 6 : 7}
                                    className={`py-10 text-center text-xs ${
                                      isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                  >
                                    {activeRetState.nonAttended.length === 0
                                      ? 'এই বছরে আরইটি অনুপস্থিত তালিকায় কোনো সদস্য নেই।'
                                      : 'নির্ধারিত ফিল্টার অনুযায়ী কোনো সদস্য পাওয়া যায়নি।'}
                                  </td>
                                </tr>
                              ) : (
                                filteredRetNonAttended.map((entry, idx) => {
                                  const isInlineEdit = editingRetNaId === entry.id;
                                  const linkedPerson = entry.snkNo
                                    ? findPerson(entry.snkNo, entry.personnelId)
                                    : undefined;

                                  if (isInlineEdit) {
                                    return (
                                      <tr
                                        key={entry.id}
                                        className={isLight ? 'bg-amber-50/70' : 'bg-amber-500/10'}
                                      >
                                        <td className="py-2 px-3 text-center font-semibold">
                                          {toBanglaDigits(idx + 1)}।
                                        </td>
                                        <td className="py-2 px-2">
                                          <input
                                            type="text"
                                            value={inlineRetNaRankTrade}
                                            onChange={(e) => setInlineRetNaRankTrade(e.target.value)}
                                            className={`w-full px-2 py-1 text-xs rounded border ${
                                              isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                            }`}
                                          />
                                        </td>
                                        <td className="py-2 px-2">
                                          <input
                                            type="text"
                                            value={inlineRetNaName}
                                            onChange={(e) => setInlineRetNaName(e.target.value)}
                                            className={`w-full px-2 py-1 text-xs rounded border ${
                                              isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                            }`}
                                          />
                                        </td>
                                        <td className="py-2 px-2">
                                          <select
                                            value={inlineRetNaBattery}
                                            onChange={(e) => setInlineRetNaBattery(e.target.value as RetBatteryKey)}
                                            className={`px-2 py-1 text-xs rounded border ${
                                              isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                            }`}
                                          >
                                            {RET_BATTERY_ORDER.map((b) => (
                                              <option key={b} value={b}>
                                                {getRetBanglaBattery(b)} ({b})
                                              </option>
                                            ))}
                                          </select>
                                        </td>
                                        <td className="py-2 px-2">
                                          <input
                                            type="text"
                                            value={inlineRetNaLocation}
                                            onChange={(e) => setInlineRetNaLocation(e.target.value)}
                                            className={`w-full px-2 py-1 text-xs rounded border ${
                                              isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                            }`}
                                          />
                                        </td>
                                        <td className="py-2 px-2">
                                          <div className="flex items-center gap-1.5">
                                            <input
                                              type="text"
                                              value={inlineRetNaRemarks}
                                              onChange={(e) => setInlineRetNaRemarks(e.target.value)}
                                              placeholder="মন্তব্য"
                                              className={`w-full px-2 py-1 text-xs rounded border ${
                                                isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700 text-white'
                                              }`}
                                            />
                                            <label className="inline-flex items-center gap-1 text-[10px] shrink-0 cursor-pointer">
                                              <input
                                                type="checkbox"
                                                checked={inlineRetNaBold}
                                                onChange={(e) => setInlineRetNaBold(e.target.checked)}
                                              />
                                              <span>Bold</span>
                                            </label>
                                          </div>
                                        </td>
                                        <td className="py-2 px-3 text-right">
                                          <div className="inline-flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => handleSaveInlineRetNa(entry.id)}
                                              className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                                            >
                                              সেভ
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setEditingRetNaId(null)}
                                              className={`px-2 py-1 rounded text-[11px] border cursor-pointer ${
                                                isLight ? 'bg-white border-slate-300 text-slate-700' : 'bg-slate-800 border-slate-700 text-slate-300'
                                              }`}
                                            >
                                              বাতিল
                                            </button>
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  }

                                  return (
                                    <tr
                                      key={entry.id}
                                      className={`transition-colors ${
                                        entry.isBold ? 'font-bold' : ''
                                      } ${
                                        isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                                      }`}
                                    >
                                      <td className={`py-2 px-3 text-center ${
                                        isLight ? 'text-slate-600' : 'text-slate-400'
                                      }`}>
                                        {toBanglaDigits(idx + 1)}।
                                      </td>
                                      <td className="py-2 px-3 whitespace-nowrap">{entry.rankTradeBn}</td>
                                      <td className="py-2 px-3">
                                        {linkedPerson ? (
                                          <button
                                            type="button"
                                            onClick={() => onViewDossier(linkedPerson)}
                                            className={`hover:text-amber-500 hover:underline cursor-pointer text-left ${
                                              entry.isBold ? 'font-bold' : 'font-medium'
                                            } ${isLight ? 'text-slate-900' : 'text-white'}`}
                                            title={`${linkedPerson.snkNo} — ডসিয়ার দেখতে ক্লিক করুন`}
                                          >
                                            {entry.nameBn}
                                          </button>
                                        ) : (
                                          <span className={isLight ? 'text-slate-900' : 'text-white'}>
                                            {entry.nameBn}
                                          </span>
                                        )}
                                      </td>
                                      <td className="py-2 px-3 text-center whitespace-nowrap">
                                        {getRetBanglaBattery(entry.battery)}
                                      </td>
                                      <td className="py-2 px-3 text-center whitespace-nowrap">
                                        <span className={`inline-block px-2 py-0.5 rounded text-[11px] border ${
                                          entry.locationBn === 'হাজির'
                                            ? isLight
                                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                              : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25'
                                            : isLight
                                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                                            : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                                        }`}>
                                          {entry.locationBn}
                                        </span>
                                      </td>
                                      <td className="py-2 px-3 text-center">
                                        <InlineRemarksCell
                                          value={entry.remarksBn || ''}
                                          onSave={async (val) => {
                                            const nextList = activeRetState.nonAttended.map((na) =>
                                              na.id === entry.id ? { ...na, remarksBn: val } : na
                                            );
                                            await persistRetYearState(
                                              {
                                                ...activeRetState,
                                                nonAttended: nextList,
                                              },
                                              'মন্তব্য সংরক্ষণ করা হয়েছে।'
                                            );
                                          }}
                                          isLight={isLight}
                                          readOnly={isGuest}
                                          placeholder="+ মন্তব্য"
                                          align="center"
                                          minWidthClass="w-28 sm:w-36"
                                        />
                                      </td>
                                      {!isGuest && (
                                        <td className="py-2 px-3 text-right whitespace-nowrap">
                                          <div className="inline-flex items-center gap-1">
                                            <button
                                              type="button"
                                              onClick={() => handleMarkRetNaAttended(entry, 'Passed')}
                                              className="px-2 py-0.5 rounded bg-emerald-600/90 hover:bg-emerald-500 text-white text-[10px] font-semibold cursor-pointer"
                                              title="অংশগ্রহণ ও পাস হিসেবে চিহ্নিত করুন"
                                            >
                                              Pass
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleMarkRetNaAttended(entry, 'Failed')}
                                              className="px-2 py-0.5 rounded bg-rose-600/90 hover:bg-rose-500 text-white text-[10px] font-semibold cursor-pointer"
                                              title="অংশগ্রহণ ও ফেল হিসেবে চিহ্নিত করুন"
                                            >
                                              Fail
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleStartInlineEditRetNa(entry)}
                                              className={`p-1 rounded transition-colors cursor-pointer ${
                                                isLight
                                                  ? 'hover:bg-slate-200 text-slate-500 hover:text-slate-800'
                                                  : 'hover:bg-slate-800 text-slate-400 hover:text-white'
                                              }`}
                                              title="এডিট করুন"
                                            >
                                              <Edit3 className="w-3.5 h-3.5" />
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => handleDeleteRetNaEntry(entry)}
                                              className={`p-1 rounded transition-colors cursor-pointer ${
                                                isLight
                                                  ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                                  : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                              }`}
                                              title="তালিকা থেকে বাদ দিন"
                                            >
                                              <Trash2 className="w-3.5 h-3.5" />
                                            </button>
                                          </div>
                                        </td>
                                      )}
                                    </tr>
                                  );
                                })
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    ) : (
                      /* Dynamic Category Nominal Roll Card when user clicks any other box in the matrix */
                      <div className={`border rounded-xl overflow-hidden shadow-sm ${
                        isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                      }`}>
                        <div className={`px-4 py-3 border-b space-y-2.5 ${
                          isLight ? 'bg-slate-50/80 border-slate-200' : 'bg-slate-950/60 border-slate-800'
                        }`}>
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                  {RET_MATRIX_COLUMN_META[selectedRetMatrixCell.column].banglaTitle}
                                </h3>
                                <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
                                  isLight
                                    ? 'bg-amber-100 text-amber-900 border-amber-300'
                                    : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                }`}>
                                  {selectedRetMatrixCell.battery === 'All'
                                    ? 'সব ব্যাটারী (Total)'
                                    : `${getRetBanglaBattery(selectedRetMatrixCell.battery)} (${selectedRetMatrixCell.battery})`}
                                </span>
                                <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                  isLight
                                    ? 'bg-slate-100 text-slate-700 border-slate-300'
                                    : 'bg-slate-800 text-slate-200 border-slate-700'
                                }`}>
                                  ম্যাট্রিক্স: {padRetTwoDigits(retCategoryNominalData.matrixCount)} · নমিনাল: {retCategoryNominalData.items.length} জন
                                </span>
                              </div>
                              <p className={`text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                {RET_MATRIX_COLUMN_META[selectedRetMatrixCell.column].description}
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                              <button
                                type="button"
                                disabled={isDownloadingRetPdf}
                                onClick={async () => {
                                  setIsDownloadingRetPdf(true);
                                  try {
                                    await downloadRetCategoryNominalPdf({
                                      year: activeRetState.year,
                                      dateLabel: formatRetDateDDMMYYYY(activeRetState.date),
                                      title: RET_MATRIX_COLUMN_META[selectedRetMatrixCell.column].banglaTitle,
                                      categoryShort: RET_MATRIX_COLUMN_META[selectedRetMatrixCell.column].shortLabel,
                                      batteryLabel:
                                        selectedRetMatrixCell.battery === 'All'
                                          ? 'সব ব্যাটারী (Total)'
                                          : `${getRetBanglaBattery(selectedRetMatrixCell.battery)} (${selectedRetMatrixCell.battery})`,
                                      items: retCategoryNominalData.items,
                                    });
                                    showNotification('নমিনাল তালিকা PDF ডাউনলোড সম্পন্ন।');
                                  } finally {
                                    setIsDownloadingRetPdf(false);
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5" />
                                <span>PDF</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  downloadRetCategoryNominalExcel({
                                    year: activeRetState.year,
                                    dateLabel: formatRetDateDDMMYYYY(activeRetState.date),
                                    title: RET_MATRIX_COLUMN_META[selectedRetMatrixCell.column].banglaTitle,
                                    categoryShort: RET_MATRIX_COLUMN_META[selectedRetMatrixCell.column].shortLabel,
                                    batteryLabel:
                                      selectedRetMatrixCell.battery === 'All'
                                        ? 'সব ব্যাটারী (Total)'
                                        : `${getRetBanglaBattery(selectedRetMatrixCell.battery)} (${selectedRetMatrixCell.battery})`,
                                    items: retCategoryNominalData.items,
                                  });
                                  showNotification('নমিনাল তালিকা Excel ডাউনলোড সম্পন্ন।');
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileSpreadsheet className="w-3.5 h-3.5" />
                                <span>Excel</span>
                              </button>
                              {!isGuest &&
                                (selectedRetMatrixCell.column === 'over45' ||
                                  selectedRetMatrixCell.column === 'failed') && (
                                  <button
                                    type="button"
                                    onClick={() => setIsRetQuickTagOpen((prev) => !prev)}
                                    className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>
                                      {selectedRetMatrixCell.column === 'over45'
                                        ? '45-OVER সদস্য যুক্ত'
                                        : 'Failed সদস্য যুক্ত'}
                                    </span>
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => handleSelectRetMatrixCell('All', 'notAtnd')}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                                  isLight
                                    ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                                    : 'bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800'
                                }`}
                              >
                                NOT ATND তালিকা ({activeRetState.nonAttended.length})
                              </button>
                            </div>
                          </div>

                          {/* Quick Tag Picker for 45-OVER / FAILED */}
                          {isRetQuickTagOpen &&
                            !isGuest &&
                            (selectedRetMatrixCell.column === 'over45' ||
                              selectedRetMatrixCell.column === 'failed') && (
                              <div className={`p-3 rounded-lg border space-y-2 ${
                                isLight
                                  ? 'bg-amber-50/70 border-amber-200'
                                  : 'bg-slate-900 border-amber-500/30'
                              }`}>
                                <div className="flex items-center justify-between gap-2">
                                  <span className={`text-xs font-semibold ${isLight ? 'text-amber-900' : 'text-amber-300'}`}>
                                    ডাটাবেজ থেকে{' '}
                                    {selectedRetMatrixCell.column === 'over45' ? '45-OVER' : 'FAILED'}{' '}
                                    তালিকায় সদস্য যুক্ত করুন:
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setIsRetQuickTagOpen(false)}
                                    className="text-slate-400 hover:text-white cursor-pointer"
                                  >
                                    <X className="w-4 h-4" />
                                  </button>
                                </div>
                                <input
                                  type="text"
                                  placeholder="সেনা নং বা নাম লিখে খুঁজুন..."
                                  value={retQuickTagSearch}
                                  onChange={(e) => setRetQuickTagSearch(e.target.value)}
                                  className={`w-full px-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-amber-500 ${
                                    isLight
                                      ? 'bg-white border-slate-300 text-slate-900'
                                      : 'bg-slate-950 border-slate-700 text-white'
                                  }`}
                                />
                                <div className="max-h-40 overflow-y-auto divide-y divide-slate-800/40">
                                  {retQuickTagCandidates.map((p) => (
                                    <div
                                      key={p.id}
                                      className="py-1.5 px-2 flex items-center justify-between gap-2 text-xs"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="font-mono font-bold text-amber-500 shrink-0">
                                          {p.snkNo}
                                        </span>
                                        <RankBadge rank={p.rk} trade={p.trade} size="sm" />
                                        <span className="truncate font-medium">{p.name}</span>
                                        <span className="text-[10px] opacity-70 shrink-0">
                                          ({getRetBanglaBattery(p.battery)})
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleRetCategoryTag(
                                            selectedRetMatrixCell.column === 'over45'
                                              ? 'over45SnkNos'
                                              : 'failedSnkNos',
                                            p.snkNo || p.id,
                                            p.name,
                                            'add'
                                          )
                                        }
                                        className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                                      >
                                        + যুক্ত
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                          {/* Battery Filter Pills & Search */}
                          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2">
                            <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs flex-wrap ${
                              isLight ? 'bg-white border-slate-200' : 'bg-slate-950 border-slate-800'
                            }`}>
                              <button
                                type="button"
                                onClick={() =>
                                  handleSelectRetMatrixCell('All', selectedRetMatrixCell.column)
                                }
                                className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                  selectedRetMatrixCell.battery === 'All'
                                    ? 'bg-amber-600 text-white font-semibold'
                                    : isLight
                                    ? 'text-slate-600 hover:text-slate-900'
                                    : 'text-slate-400 hover:text-slate-200'
                                }`}
                              >
                                সব (
                                {(Object.values(retCategoryNominalData.countsByBattery) as number[]).reduce(
                                  (a, b) => a + b,
                                  0
                                )}
                                )
                              </button>
                              {RET_BATTERY_ORDER.map((b) => {
                                const isSel = selectedRetMatrixCell.battery === b;
                                return (
                                  <button
                                    key={b}
                                    type="button"
                                    onClick={() =>
                                      handleSelectRetMatrixCell(
                                        isSel ? 'All' : b,
                                        selectedRetMatrixCell.column
                                      )
                                    }
                                    className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                                      isSel
                                        ? 'bg-amber-600 text-white font-semibold'
                                        : isLight
                                        ? 'text-slate-600 hover:text-slate-900'
                                        : 'text-slate-400 hover:text-slate-200'
                                    }`}
                                  >
                                    {getRetBanglaBattery(b)} ({retCategoryNominalData.countsByBattery[b]})
                                  </button>
                                );
                              })}
                            </div>

                            <div className="relative">
                              <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                isLight ? 'text-slate-400' : 'text-slate-500'
                              }`} />
                              <input
                                type="text"
                                placeholder="সেনা নং, পদবী, নাম বা অবস্থান..."
                                value={retCatSearch}
                                onChange={(e) => setRetCatSearch(e.target.value)}
                                className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-amber-500 w-full xl:w-60 ${
                                  isLight
                                    ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                                    : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                                }`}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
                          <table className="w-full text-left text-xs border-collapse">
                            <thead className="sticky top-0 z-10">
                              <tr className={`border-b text-[11px] font-bold ${
                                isLight
                                  ? 'border-slate-200 bg-slate-100 text-slate-700'
                                  : 'border-slate-800 bg-slate-950 text-slate-300'
                              }`}>
                                <th className="py-2.5 px-3 w-12 text-center">ক্র/নং</th>
                                <th className="py-2.5 px-3">সেনা নং</th>
                                <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                                <th className="py-2.5 px-3">পদবী ও ট্রেড</th>
                                <th className="py-2.5 px-3">নাম</th>
                                <th className="py-2.5 px-3 text-center">ব্যাটারী</th>
                                <th className="py-2.5 px-3 text-center">অবস্থান / বিবরণ</th>
                                <th className="py-2.5 px-3 text-center">ক্যাটাগরী</th>
                                <th className="py-2.5 px-3">মন্তব্য (Remarks)</th>
                                <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
                              </tr>
                            </thead>
                            <tbody className={`divide-y ${
                              isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                            }`}>
                              {retCategoryNominalData.items.length === 0 ? (
                                <tr>
                                  <td
                                    colSpan={10}
                                    className={`py-10 text-center text-xs space-y-1 ${
                                      isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}
                                  >
                                    <p>
                                      এই ক্যাটাগরীতে ডাটাবেজ বা বোর্ড রেকর্ডে কোনো সদস্য পাওয়া যায়নি।
                                    </p>
                                    {(selectedRetMatrixCell.column === 'over45' ||
                                      selectedRetMatrixCell.column === 'failed') &&
                                      !isGuest && (
                                        <p className="text-[11px] text-amber-500">
                                          উপরের &ldquo;যুক্ত&rdquo; বাটনে ক্লিক করে সরাসরি এই তালিকায় সদস্য ট্যাগ করতে পারবেন।
                                        </p>
                                      )}
                                  </td>
                                </tr>
                              ) : (
                                retCategoryNominalData.items.map((item, idx) => (
                                  <tr
                                    key={item.key}
                                    className={`transition-colors ${
                                      isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                                    }`}
                                  >
                                    <td className={`py-2 px-3 text-center ${
                                      isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}>
                                      {toBanglaDigits(idx + 1)}।
                                    </td>
                                    <td className={`py-2 px-3 font-mono font-bold whitespace-nowrap ${
                                      isLight ? 'text-amber-700' : 'text-amber-400'
                                    }`}>
                                      {item.snkNo}
                                    </td>
                                    <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${
                                      isLight ? 'text-slate-700' : 'text-slate-300'
                                    }`}>
                                      {item.person?.batch || '—'}
                                    </td>
                                    <td className="py-2 px-3 whitespace-nowrap">
                                      <RankBadge rank={item.rk} trade={item.trade} size="sm" />
                                    </td>
                                    <td className="py-2 px-3 font-medium">
                                      {item.person ? (
                                        <button
                                          type="button"
                                          onClick={() => onViewDossier(item.person!)}
                                          className={`hover:text-amber-500 hover:underline cursor-pointer text-left font-medium ${
                                            isLight ? 'text-slate-900' : 'text-white'
                                          }`}
                                          title="সদস্যের পূর্ণাঙ্গ ডসিয়ার দেখুন"
                                        >
                                          {item.name}
                                        </button>
                                      ) : (
                                        <span>{item.name}</span>
                                      )}
                                    </td>
                                    <td className="py-2 px-3 text-center whitespace-nowrap">
                                      {getRetBanglaBattery(item.battery)}
                                    </td>
                                    <td className="py-2 px-3 text-center text-[11px]">
                                      <span className={`inline-block px-2 py-0.5 rounded border ${
                                        isLight
                                          ? 'bg-slate-100 text-slate-700 border-slate-200'
                                          : 'bg-slate-800 text-slate-300 border-slate-700'
                                      }`}>
                                        {item.locationOrDetail}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3 text-center whitespace-nowrap">
                                      <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                        item.categoryLabel.includes('FAILED')
                                          ? isLight
                                            ? 'bg-rose-50 text-rose-700 border-rose-200'
                                            : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                          : item.categoryLabel.includes('PASSED') || item.categoryLabel === 'PRESENT'
                                          ? isLight
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                          : isLight
                                          ? 'bg-amber-50 text-amber-800 border-amber-200'
                                          : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                      }`}>
                                        {item.categoryLabel}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3">
                                      <InlineRemarksCell
                                        value={
                                          item.person
                                            ? item.person.trgRemarks?.ret || item.remarks || ''
                                            : item.remarks || ''
                                        }
                                        onSave={(val) => handleQuickSavePersonTrgRemarks(item.person, val, 'ret')}
                                        isLight={isLight}
                                        readOnly={isGuest || !item.person}
                                        placeholder="+ মন্তব্য"
                                        minWidthClass="w-32 sm:w-40"
                                      />
                                    </td>
                                    <td className="py-2 px-3 text-right whitespace-nowrap">
                                      <div className="inline-flex items-center gap-1">
                                        {item.person && (
                                          <button
                                            type="button"
                                            onClick={() => onViewDossier(item.person!)}
                                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer ${
                                              isLight
                                                ? 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                                                : 'bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700'
                                            }`}
                                          >
                                            ডসিয়ার
                                          </button>
                                        )}
                                        {!isGuest && item.canUntagField && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleToggleRetCategoryTag(
                                                item.canUntagField!,
                                                item.snkNo,
                                                item.name,
                                                'remove'
                                              )
                                            }
                                            className={`p-1 rounded transition-colors cursor-pointer ${
                                              isLight
                                                ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                                : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                            }`}
                                            title="ট্যাগ থেকে বাদ দিন"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        )}
                                      </div>
                                    </td>
                                  </tr>
                                ))
                              )}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <>

              {/* Filter Bar + Create New Board Button */}
              <div className={`flex flex-col gap-3 border p-3 rounded-xl ${
                isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
              }`}>
                <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs ${
                      isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
                    }`}>
                      {(['All', 'HQ Bty', 'P Bty', 'Q Bty', 'R Bty', 'EME'] as const).map((b) => (
                        <button
                          key={b}
                          type="button"
                          onClick={() => setBtyFilter(b)}
                          className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                            btyFilter === b
                              ? 'bg-amber-600 text-white font-semibold shadow-xs'
                              : isLight
                              ? 'text-slate-600 hover:text-slate-900'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {b === 'All' ? 'সব' : b.replace(' Bty', '')}
                        </button>
                      ))}
                    </div>

                    {!isGuest && (
                      <button
                        type="button"
                        onClick={handleOpenNewRetBoardModal}
                        className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>নতুন বোর্ড তৈরি</span>
                      </button>
                    )}

                    {hasActiveRetFilters && (
                      <button
                        type="button"
                        onClick={resetRetFilters}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                          isLight
                            ? 'bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200'
                            : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                        }`}
                      >
                        <RotateCcw className="w-3 h-3" />
                        <span>ফিল্টার রিসেট</span>
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                      isLight ? 'text-slate-400' : 'text-slate-500'
                    }`} />
                    <input
                      type="text"
                      placeholder="সেনা নং বা নাম লিখুন..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className={`pl-8 pr-3 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-amber-500 w-full xl:w-52 ${
                        isLight
                          ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                          : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {retResultFilter === 'Not Appeared' ? (
                /* Not Appeared Personnel View for selected RET Year */
                <div className={`border rounded-xl overflow-hidden shadow-sm ${
                  isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                }`}>
                  {isLoading ? (
                    <div className={`py-12 text-center text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      Supabase থেকে প্রশিক্ষণ রেকর্ড লোড হচ্ছে...
                    </div>
                  ) : retNotAppearedPersonnel.length === 0 ? (
                    <div className={`py-12 text-center text-xs space-y-1 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      <p className="font-medium">
                        {selectedRetYear} সালে অনুপস্থিত কোনো সৈনিক পাওয়া যায়নি (সকলেই কমপক্ষে ১টি RET বোর্ডে অংশগ্রহণ করেছেন)।
                      </p>
                    </div>
                  ) : (
                    <div>
                      {!isGuest && (
                        <div className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 border-b ${
                          isLight ? 'bg-amber-50/70 border-slate-200' : 'bg-amber-500/5 border-slate-800'
                        }`}>
                          <div className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                            {selectedRetYear} সালে RET-তে উপস্থিত হয়নি ({retNotAppearedPersonnel.length} জন) — সরাসরি বোর্ডে পাস/ফেল এন্ট্রি দিন:
                          </div>
                          {retBoardsInSelectedYear.length > 0 && (
                            <div className="flex items-center gap-2">
                              <label className={`text-[11px] font-medium ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                                বোর্ড:
                              </label>
                              <select
                                value={retNotAppearedTargetBoardKey}
                                onChange={(e) => setRetNotAppearedTargetBoardKey(e.target.value)}
                                className={`px-2 py-1 rounded-lg border text-xs focus:outline-none focus:border-amber-500 ${
                                  isLight
                                    ? 'bg-white border-slate-300 text-slate-900'
                                    : 'bg-slate-950 border-slate-700 text-slate-100'
                                }`}
                              >
                                {retBoardsInSelectedYear.map((b) => (
                                  <option key={b.key} value={b.key}>
                                    {b.boardName} {b.boardDate ? `(${b.boardDate})` : ''}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                        </div>
                      )}
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className={`border-b text-[11px] uppercase tracking-wider font-mono ${
                              isLight
                                ? 'border-slate-200 bg-slate-100/90 text-slate-700'
                                : 'border-slate-800 bg-slate-950/70 text-slate-400'
                            }`}>
                              <th className="py-2.5 px-3 w-10 text-center">#</th>
                              <th className="py-2.5 px-3">সেনা নং</th>
                              <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                              <th className="py-2.5 px-3">পদবি, ট্রেড ও নাম</th>
                              <th className="py-2.5 px-3">ব্যাটারী</th>
                              <th className="py-2.5 px-3">অবস্থা ({selectedRetYear})</th>
                              <th className="py-2.5 px-3">মন্তব্য (Remarks)</th>
                              <th className="py-2.5 px-3 text-right">ফলাফল যুক্ত করুন</th>
                            </tr>
                          </thead>
                          <tbody className={`divide-y ${
                            isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'
                          }`}>
                            {retNotAppearedPersonnel.map((person, idx) => {
                              const pKey = person.id
                                ? `id:${person.id}`
                                : `snk:${(person.snkNo || '').trim().toLowerCase()}`;
                              const isBusy =
                                isQuickSavingKey === `ret::not-appeared::${pKey}` ||
                                (retNotAppearedTargetBoardKey &&
                                  isQuickSavingKey === `ret::${retNotAppearedTargetBoardKey}::${pKey}`);
                              return (
                                <tr
                                  key={person.id || idx}
                                  className={`transition-colors ${
                                    isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                                  }`}
                                >
                                  <td className={`py-2.5 px-3 text-center font-mono text-[11px] ${
                                    isLight ? 'text-slate-400' : 'text-slate-500'
                                  }`}>
                                    {idx + 1}
                                  </td>
                                  <td className={`py-2.5 px-3 font-mono font-bold ${
                                    isLight ? 'text-amber-700' : 'text-amber-400'
                                  }`}>
                                    {person.snkNo}
                                  </td>
                                  <td className={`py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap ${
                                    isLight ? 'text-slate-700' : 'text-slate-300'
                                  }`}>
                                    {person.batch || '—'}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <div className="flex items-center gap-2">
                                      <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                                      <button
                                        type="button"
                                        onClick={() => onViewDossier(person)}
                                        className={`font-medium hover:text-emerald-500 hover:underline cursor-pointer text-left transition-colors ${
                                          isLight ? 'text-slate-900' : 'text-white'
                                        }`}
                                      >
                                        {person.name}
                                      </button>
                                    </div>
                                  </td>
                                  <td className={`py-2.5 px-3 font-mono ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                                    {person.battery}
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border ${
                                      isLight
                                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                                        : 'bg-amber-500/10 text-amber-300 border-amber-500/25'
                                    }`}>
                                      Not Appeared
                                    </span>
                                  </td>
                                  <td className="py-2.5 px-3">
                                    <InlineRemarksCell
                                      value={person.trgRemarks?.ret || ''}
                                      onSave={(val) => handleQuickSavePersonTrgRemarks(person, val, 'ret')}
                                      isLight={isLight}
                                      readOnly={isGuest}
                                      placeholder="+ মন্তব্য"
                                      minWidthClass="w-32 sm:w-40"
                                    />
                                  </td>
                                  <td className="py-2.5 px-3 text-right">
                                    {!isGuest ? (
                                      <div className="inline-flex items-center gap-1.5">
                                        <button
                                          type="button"
                                          disabled={Boolean(isBusy)}
                                          onClick={() => handleQuickAddNotAppearedRet(person, 'Passed')}
                                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <CheckCircle2 className="w-3 h-3" />
                                          <span>Passed</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={Boolean(isBusy)}
                                          onClick={() => handleQuickAddNotAppearedRet(person, 'Failed')}
                                          className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <XCircle className="w-3 h-3" />
                                          <span>Failed</span>
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-[11px] text-slate-500">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* Boards List inside Selected RET Year */
                <div className="space-y-3">
                  {isLoading ? (
                    <div className={`border rounded-xl py-12 text-center text-xs ${
                      isLight ? 'bg-white border-slate-200 text-slate-500' : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}>
                      Supabase থেকে প্রশিক্ষণ রেকর্ড লোড হচ্ছে...
                    </div>
                  ) : retBoardCards.length === 0 ? (
                    <div className={`border rounded-xl py-12 px-4 text-center text-xs space-y-2 ${
                      isLight ? 'bg-white border-slate-200 text-slate-500' : 'bg-slate-900 border-slate-800 text-slate-400'
                    }`}>
                      <p className="font-medium">
                        {retResultFilter === 'All' && !searchQuery.trim()
                          ? `${selectedRetYear} সালে এখনো কোনো RET বোর্ড বা রেকর্ড পাওয়া যায়নি।`
                          : `${selectedRetYear} সালে নির্ধারিত ফিল্টার অনুযায়ী কোনো RET ফলাফল পাওয়া যায়নি।`}
                      </p>
                      {!isGuest && retResultFilter === 'All' && !searchQuery.trim() && (
                        <p className="text-[11px] opacity-80">
                          উপরের &ldquo;নতুন বোর্ড তৈরি&rdquo; বাটনে ক্লিক করে বোর্ড তৈরি করুন এবং প্রতিটি বোর্ডে সৈনিক যুক্ত করুন।
                        </p>
                      )}
                    </div>
                  ) : (
                    retBoardCards.map(({ board, records: boardRecs }) => {
                      const isCollapsed = Boolean(collapsedRetBoards[board.key]);
                      const isQuickOpen = activeRetQuickAddBoardKey === board.key;
                      const displayDate = board.boardDate || board.maxDate || '';

                      return (
                        <div
                          key={board.key}
                          className={`border rounded-xl overflow-hidden shadow-sm ${
                            isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                          }`}
                        >
                          {/* Board Card Header */}
                          <div className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 border-b ${
                            isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/70 border-slate-800'
                          }`}>
                            <button
                              type="button"
                              onClick={() =>
                                setCollapsedRetBoards((prev) => ({
                                  ...prev,
                                  [board.key]: !prev[board.key],
                                }))
                              }
                              className="flex items-center gap-2 text-left cursor-pointer flex-wrap"
                            >
                              {isCollapsed ? (
                                <ChevronRight className={`w-4 h-4 ${isLight ? 'text-slate-500' : 'text-slate-400'}`} />
                              ) : (
                                <ChevronDown className={`w-4 h-4 ${isLight ? 'text-slate-500' : 'text-slate-400'}`} />
                              )}
                              <ClipboardList className="w-4 h-4 text-amber-500 shrink-0" />
                              <span className={`text-sm font-bold tracking-tight ${
                                isLight ? 'text-slate-900' : 'text-white'
                              }`}>
                                {board.boardName}
                              </span>
                              {displayDate && (
                                <span className={`text-[11px] font-mono ${
                                  isLight ? 'text-slate-500' : 'text-slate-400'
                                }`}>
                                  ({formatSpdDateLabel(displayDate)})
                                </span>
                              )}
                              <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                isLight
                                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                                  : 'bg-slate-800 text-slate-300 border-slate-700'
                              }`}>
                                মোট {board.appeared} জন
                              </span>
                              <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                isLight
                                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}>
                                Pass: {board.passed}
                              </span>
                              <span className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${
                                isLight
                                  ? 'bg-rose-50 text-rose-800 border-rose-200'
                                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              }`}>
                                Fail: {board.failed}
                              </span>
                            </button>

                            {!isGuest && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (isQuickOpen) {
                                      setActiveRetQuickAddBoardKey(null);
                                      setRetQuickAddSearch('');
                                    } else {
                                      setCollapsedRetBoards((prev) => ({ ...prev, [board.key]: false }));
                                      setActiveRetQuickAddBoardKey(board.key);
                                      setRetQuickAddSearch('');
                                      setRetQuickAddResult('Passed');
                                    }
                                  }}
                                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                                    isQuickOpen
                                      ? isLight
                                        ? 'bg-slate-200 text-slate-800 hover:bg-slate-300'
                                        : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                  }`}
                                >
                                  {isQuickOpen ? (
                                    <>
                                      <X className="w-3 h-3" />
                                      <span>বন্ধ করুন</span>
                                    </>
                                  ) : (
                                    <>
                                      <Plus className="w-3 h-3" />
                                      <span>সৈনিক যুক্ত করুন</span>
                                    </>
                                  )}
                                </button>

                                <button
                                  type="button"
                                  onClick={(e) => handleOpenEditRetBoardModal(board, e)}
                                  className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                    isLight
                                      ? 'hover:bg-slate-200 text-slate-500 hover:text-slate-800'
                                      : 'hover:bg-slate-800 text-slate-400 hover:text-white'
                                  }`}
                                  title="বোর্ডের নাম/তারিখ এডিট করুন"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>

                                {board.boardDefId && board.total === 0 && (
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteEmptyBoard(board, e)}
                                    className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                                      isLight
                                        ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                        : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                    }`}
                                    title="ফাঁকা বোর্ড মুছুন"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {/* Inline Quick-Add Soldier Search & Pass/Fail Suggestion Dropdown */}
                          {!isGuest && isQuickOpen && (
                            <div className={`px-3.5 py-2.5 border-b space-y-1.5 ${
                              isLight ? 'bg-amber-50/40 border-slate-200' : 'bg-amber-500/5 border-slate-800'
                            }`}>
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="relative flex-1 min-w-[200px]">
                                  <Search className={`w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 ${
                                    isLight ? 'text-slate-400' : 'text-slate-500'
                                  }`} />
                                  <input
                                    type="text"
                                    autoFocus
                                    placeholder="সেনা নং, পদবি বা নাম লিখুন..."
                                    value={retQuickAddSearch}
                                    disabled={Boolean(isQuickSavingKey)}
                                    onChange={(e) => setRetQuickAddSearch(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        if (!retQuickAddSearch.trim()) return;
                                        const firstAvailable = retQuickAddCandidates.find((c) => !c.alreadyInBoard);
                                        if (firstAvailable) {
                                          handleQuickAddSoldierToRetBoard(
                                            firstAvailable.person,
                                            board,
                                            retQuickAddResult
                                          );
                                        } else {
                                          showNotification('এই নামে নতুন যুক্ত করার মতো কোনো সৈনিক পাওয়া যায়নি।');
                                        }
                                      } else if (e.key === 'Escape') {
                                        setActiveRetQuickAddBoardKey(null);
                                        setRetQuickAddSearch('');
                                      }
                                    }}
                                    className={`w-full pl-8 pr-8 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-amber-500 ${
                                      isLight
                                        ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                                        : 'bg-slate-950 border-slate-700 text-slate-100 placeholder-slate-500'
                                    }`}
                                  />
                                  {retQuickAddSearch && (
                                    <button
                                      type="button"
                                      onClick={() => setRetQuickAddSearch('')}
                                      className={`absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer ${
                                        isLight ? 'text-slate-400 hover:text-slate-700' : 'text-slate-400 hover:text-white'
                                      }`}
                                      title="ক্লিয়ার করুন"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>

                                <div className={`flex items-center gap-1 p-0.5 rounded-lg border text-[11px] ${
                                  isLight ? 'bg-white border-slate-300' : 'bg-slate-950 border-slate-700'
                                }`}>
                                  {(['Passed', 'Failed'] as IpftResultType[]).map((resOpt) => (
                                    <button
                                      key={resOpt}
                                      type="button"
                                      onClick={() => setRetQuickAddResult(resOpt)}
                                      className={`px-2.5 py-1 rounded font-semibold transition-colors cursor-pointer ${
                                        retQuickAddResult === resOpt
                                          ? resOpt === 'Passed'
                                            ? 'bg-emerald-600 text-white'
                                            : 'bg-rose-600 text-white'
                                          : isLight
                                          ? 'text-slate-600 hover:text-slate-900'
                                          : 'text-slate-400 hover:text-slate-200'
                                      }`}
                                    >
                                      {resOpt}
                                    </button>
                                  ))}
                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setActiveRetQuickAddBoardKey(null);
                                    setRetQuickAddSearch('');
                                  }}
                                  className={`p-1.5 rounded-lg border cursor-pointer ${
                                    isLight
                                      ? 'bg-white border-slate-300 text-slate-600 hover:bg-slate-100'
                                      : 'bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800'
                                  }`}
                                  title="বন্ধ করুন"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              {retQuickAddSearch.trim().length > 0 && (
                                <div className={`border divide-y rounded-xl max-h-56 overflow-y-auto shadow-lg ${
                                  isLight
                                    ? 'bg-white border-slate-200 divide-slate-100'
                                    : 'bg-slate-900 border-slate-700 divide-slate-800'
                                }`}>
                                  {retQuickAddCandidates.length > 0 ? (
                                    retQuickAddCandidates.map(({ person, pKey, alreadyInBoard }) => {
                                      const isSavingThis = isQuickSavingKey === `ret::${board.key}::${pKey}`;
                                      return (
                                        <div
                                          key={pKey}
                                          className={`w-full p-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors ${
                                            alreadyInBoard
                                              ? isLight
                                                ? 'bg-slate-50 text-slate-400'
                                                : 'bg-slate-950/60 text-slate-500'
                                              : isLight
                                              ? 'hover:bg-slate-50 text-slate-900'
                                              : 'hover:bg-slate-800/70 text-slate-200'
                                          }`}
                                        >
                                          <div
                                            onClick={() => {
                                              if (!alreadyInBoard && !isSavingThis) {
                                                handleQuickAddSoldierToRetBoard(person, board, retQuickAddResult);
                                              }
                                            }}
                                            className={`flex items-center gap-2 min-w-0 flex-1 ${
                                              !alreadyInBoard ? 'cursor-pointer' : ''
                                            }`}
                                          >
                                            <span className={`font-mono font-bold shrink-0 ${
                                              isLight ? 'text-amber-700' : 'text-amber-400'
                                            }`}>
                                              {person.snkNo}
                                            </span>
                                            <RankBadge rank={person.rk} trade={person.trade} size="sm" />
                                            <span className="font-semibold truncate">{person.name}</span>
                                            <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border shrink-0 ${
                                              isLight
                                                ? 'bg-slate-100 border-slate-200 text-slate-600'
                                                : 'bg-slate-950 border-slate-800 text-slate-400'
                                            }`}>
                                              {person.battery}
                                            </span>
                                          </div>
                                          {alreadyInBoard ? (
                                            <span className="text-[10px] font-mono text-emerald-500 inline-flex items-center gap-1 shrink-0">
                                              <CheckCircle2 className="w-3 h-3" />
                                              <span>যুক্ত আছে</span>
                                            </span>
                                          ) : (
                                            <div className="flex items-center gap-1 shrink-0">
                                              <button
                                                type="button"
                                                disabled={isSavingThis}
                                                onClick={() =>
                                                  handleQuickAddSoldierToRetBoard(person, board, 'Passed')
                                                }
                                                className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
                                              >
                                                Passed
                                              </button>
                                              <button
                                                type="button"
                                                disabled={isSavingThis}
                                                onClick={() =>
                                                  handleQuickAddSoldierToRetBoard(person, board, 'Failed')
                                                }
                                                className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                                              >
                                                Failed
                                              </button>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })
                                  ) : (
                                    <div className={`p-3 text-center text-xs ${
                                      isLight ? 'text-slate-500' : 'text-slate-400'
                                    }`}>
                                      &ldquo;{retQuickAddSearch}&rdquo; দিয়ে কোনো সৈনিক পাওয়া যায়নি
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {/* Board Personnel List */}
                          {!isCollapsed && (
                            boardRecs.length === 0 ? (
                              <div className={`py-6 px-4 text-center text-xs ${
                                isLight ? 'text-slate-500' : 'text-slate-400'
                              }`}>
                                এই বোর্ডে এখনো কোনো সৈনিক যুক্ত হয়নি। উপরের <span className="font-semibold text-emerald-500">+ সৈনিক যুক্ত করুন</span> বাটনে ক্লিক করে পাস/ফেল ফলাফলসহ সৈনিক যুক্ত করুন।
                              </div>
                            ) : (
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs border-collapse">
                                  <thead>
                                    <tr className={`border-b text-[11px] uppercase tracking-wider font-mono ${
                                      isLight
                                        ? 'border-slate-200 bg-slate-100/70 text-slate-700'
                                        : 'border-slate-800 bg-slate-950/50 text-slate-400'
                                    }`}>
                                      <th className="py-2 px-3 w-10 text-center">#</th>
                                      <th className="py-2 px-3">সেনা নং</th>
                                      <th className="py-2 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                                      <th className="py-2 px-3">পদবি, ট্রেড ও নাম</th>
                                      <th className="py-2 px-3">ব্যাটারী</th>
                                      <th className="py-2 px-3">ফলাফল (Pass / Fail)</th>
                                      <th className="py-2 px-3">মন্তব্য (Remarks)</th>
                                      <th className="py-2 px-3 text-right">অ্যাকশন</th>
                                    </tr>
                                  </thead>
                                  <tbody className={`divide-y ${
                                    isLight
                                      ? 'divide-slate-200 text-slate-800'
                                      : 'divide-slate-800/60 text-slate-200'
                                  }`}>
                                    {boardRecs.map((item, idx) => {
                                      const person = findPerson(item.snkNo, item.personnelId) || {
                                        id: item.id,
                                        snkNo: item.snkNo,
                                        rk: item.rk,
                                        trade: '-',
                                        name: item.name,
                                        battery: item.battery,
                                        status: 'In Unit',
                                        phone: '',
                                      };
                                      const resCat = getIpftResultCategory(item);
                                      const isToggling = isQuickSavingKey === `ret-toggle::${item.id}`;
                                      return (
                                        <tr
                                          key={item.id || idx}
                                          className={`transition-colors ${
                                            isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'
                                          }`}
                                        >
                                          <td className={`py-2 px-3 text-center font-mono text-[11px] ${
                                            isLight ? 'text-slate-400' : 'text-slate-500'
                                          }`}>
                                            {idx + 1}
                                          </td>
                                          <td className={`py-2 px-3 font-mono font-bold ${
                                            isLight ? 'text-amber-700' : 'text-amber-400'
                                          }`}>
                                            {item.snkNo}
                                          </td>
                                          <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${
                                            isLight ? 'text-slate-700' : 'text-slate-300'
                                          }`}>
                                            {findPerson(item.snkNo, item.personnelId)?.batch || '—'}
                                          </td>
                                          <td className="py-2 px-3">
                                            <div className="flex items-center gap-2">
                                              <RankBadge rank={item.rk} trade={person.trade} size="sm" />
                                              <button
                                                type="button"
                                                onClick={() => onViewDossier(person)}
                                                className={`font-medium hover:text-emerald-500 hover:underline cursor-pointer text-left transition-colors ${
                                                  isLight ? 'text-slate-900' : 'text-white'
                                                }`}
                                                title="ক্লিক করে ডসিয়ার দেখুন"
                                              >
                                                {item.name}
                                              </button>
                                            </div>
                                          </td>
                                          <td className={`py-2 px-3 font-mono ${
                                            isLight ? 'text-slate-700' : 'text-slate-300'
                                          }`}>
                                            {item.battery}
                                          </td>
                                          <td className="py-2 px-3">
                                            {resCat === 'Failed' ? (
                                              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold border ${
                                                isLight
                                                  ? 'bg-rose-100 text-rose-800 border-rose-300'
                                                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                              }`}>
                                                <XCircle className="w-3 h-3 text-rose-500" />
                                                <span>Failed</span>
                                              </span>
                                            ) : (
                                              <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold border ${
                                                isLight
                                                  ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                                              }`}>
                                                <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                                                <span>Passed</span>
                                              </span>
                                            )}
                                          </td>
                                          <td className="py-2 px-3">
                                            <InlineRemarksCell
                                              value={item.remarks || ''}
                                              onSave={(val) => handleQuickSaveTrgRecordRemarks(item, val)}
                                              isLight={isLight}
                                              readOnly={isGuest}
                                              placeholder="+ মন্তব্য"
                                              minWidthClass="w-32 sm:w-40"
                                            />
                                          </td>
                                          <td className="py-2 px-3 text-right">
                                            {!isGuest ? (
                                              <div className="inline-flex items-center gap-1">
                                                <button
                                                  type="button"
                                                  disabled={isToggling}
                                                  onClick={() => handleToggleRetRecordResult(item)}
                                                  className={`px-2 py-1 rounded text-[10px] font-semibold border transition-colors cursor-pointer ${
                                                    resCat === 'Failed'
                                                      ? isLight
                                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                                                        : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/20'
                                                      : isLight
                                                      ? 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
                                                      : 'bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/20'
                                                  }`}
                                                  title={
                                                    resCat === 'Failed'
                                                      ? 'Passed-এ পরিবর্তন করুন'
                                                      : 'Failed-এ পরিবর্তন করুন'
                                                  }
                                                >
                                                  {resCat === 'Failed' ? 'Pass করুন' : 'Fail করুন'}
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteRecord(item.id, item.name)}
                                                  className={`p-1.5 rounded transition-colors cursor-pointer ${
                                                    isLight
                                                      ? 'hover:bg-rose-100 text-slate-400 hover:text-rose-600'
                                                      : 'hover:bg-rose-500/20 text-slate-500 hover:text-rose-400'
                                                  }`}
                                                  title="এই বোর্ড থেকে বাদ দিন"
                                                >
                                                  <Trash2 className="w-3.5 h-3.5" />
                                                </button>
                                              </div>
                                            ) : (
                                              <span className="text-[11px] text-slate-500">—</span>
                                            )}
                                          </td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                              </div>
                            )
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              )}
                </>
              )}
            </div>
          ) : (
            /* ==================== RIGHT PANEL FOR FIRING & CUSTOM MODULES ==================== */
            (() => {
              const activeModCfg = getModuleConfig(selectedModule!);
              return (
            <div className="space-y-3">
              {/* Module Header Card */}
              <div className={`border rounded-xl p-4 space-y-3 ${
                isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
              }`}>
                <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b ${
                  isLight ? 'border-slate-200' : 'border-slate-800'
                }`}>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h2 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                        {activeModCfg.title}
                      </h2>
                      <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                        isLight
                          ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                          : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                      }`}>
                        {filteredRecords.length} জন
                      </span>
                    </div>
                    <p className={`text-xs mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                      {activeModCfg.bengaliTitle} — {activeModCfg.description}
                    </p>
                  </div>

                  {!isGuest && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!activeModCfg.isDefault && (
                        <button
                          type="button"
                          onClick={() => handleOpenEditModuleModal(activeModCfg)}
                          className={`p-1.5 rounded-lg border transition-colors cursor-pointer ${
                            isLight
                              ? 'bg-slate-50 hover:bg-slate-100 text-slate-600 border-slate-200'
                              : 'bg-slate-950 hover:bg-slate-800 text-slate-300 border-slate-800'
                          }`}
                          title="মডিউল এডিট বা ডিলিট করুন"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleOpenAddModal(selectedModule)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs shrink-0 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>সৈনিক যুক্ত করুন</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Filter & Search Bar */}
                <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2.5 rounded-lg border ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <div className={`flex items-center gap-1 p-1 rounded-lg border text-xs ${
                      isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
                    }`}>
                      {(['All', 'HQ Bty', 'P Bty', 'Q Bty', 'R Bty', 'EME'] as const).map((b) => (
                        <button
                          key={b}
                          onClick={() => setBtyFilter(b)}
                          className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                            btyFilter === b
                              ? 'bg-emerald-600 text-white font-semibold shadow-xs'
                              : isLight
                              ? 'text-slate-600 hover:text-slate-900'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {b === 'All' ? 'সব' : b.replace(' Bty', '')}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1 text-xs flex-wrap">
                      {[
                        { id: 'All', label: 'সকল' },
                        { id: 'Distinction', label: 'Distinction / 1st Class' },
                        { id: 'Qualified', label: 'Qualified' },
                      ].map((g) => (
                        <button
                          key={g.id}
                          onClick={() => setGradeFilter(g.id)}
                          className={`px-2.5 py-1 rounded text-xs transition-colors cursor-pointer border ${
                            gradeFilter === g.id
                              ? isLight
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-400 font-semibold'
                                : 'bg-slate-800 text-emerald-400 border-emerald-500/40 font-medium'
                              : isLight
                              ? 'bg-white text-slate-600 border-slate-200 hover:text-slate-900'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {g.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="relative">
                    <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${
                      isLight ? 'text-slate-400' : 'text-slate-500'
                    }`} />
                    <input
                      type="text"
                      placeholder="সেনা নং বা নাম লিখুন..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className={`pl-8 pr-2.5 py-1 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 w-full sm:w-52 ${
                        isLight
                          ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                          : 'bg-slate-900 border-slate-800 text-slate-200 placeholder-slate-500'
                      }`}
                    />
                  </div>
                </div>
              </div>

              {/* Records Table Card */}
              <div className={`border rounded-xl overflow-hidden shadow-sm ${
                isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
              }`}>
                {renderRecordsTable()}
              </div>
            </div>
              );
            })()
          )}
        </div>
      </div>

      {/* ==================== MODAL 1: NEW / EDIT BOARD (IPFT & RET) ==================== */}
      {isBoardModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className={`relative w-full max-w-sm border rounded-xl shadow-xl p-5 space-y-4 ${
            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${
              isLight ? 'border-slate-200' : 'border-slate-800'
            }`}>
              <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                <ClipboardList className={`w-4 h-4 ${boardModalModule === 'RET' ? 'text-amber-500' : 'text-emerald-500'}`} />
                <span>
                  {editingBoardDef
                    ? `${boardModalModule} বোর্ড এডিট করুন`
                    : `নতুন ${boardModalModule} বোর্ড তৈরি করুন`}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsBoardModalOpen(false);
                  setEditingBoardDef(null);
                }}
                className={`p-1 rounded cursor-pointer ${
                  isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBoard} className="space-y-3 text-xs">
              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  বোর্ডের নাম (Board Name)
                </label>
                <input
                  type="text"
                  value={boardModalName}
                  onChange={(e) => setBoardModalName(e.target.value)}
                  placeholder="যেমন: Board 1, 2nd Chance Board..."
                  autoFocus
                  className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                  }`}
                  required
                />
              </div>

              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  বোর্ডের তারিখ (Board Date)
                </label>
                <input
                  type="date"
                  value={boardModalDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setBoardModalDate(nextDate);
                    if (boardModalModule === 'IPFT' && nextDate && !editingBoardDef) {
                      setBoardModalBiannual(inferIpftBiannual({ date: nextDate }));
                    }
                  }}
                  className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900'
                      : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                  required
                />
              </div>

              {boardModalModule === 'IPFT' && (
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    বাই-অ্যানুয়াল (Biannual)
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['1st Biannual', '2nd Biannual'] as TrgBiannualType[]).map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => setBoardModalBiannual(b)}
                        className={`py-1.5 rounded-lg font-medium border text-center transition-colors cursor-pointer ${
                          boardModalBiannual === b
                            ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
                            : isLight
                            ? 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        {b}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsBoardModalOpen(false);
                    setEditingBoardDef(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className={`px-4 py-1.5 rounded-lg disabled:opacity-50 text-white font-semibold cursor-pointer shadow-sm ${
                    boardModalModule === 'RET'
                      ? 'bg-amber-600 hover:bg-amber-500'
                      : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  {isSaving ? 'সংরক্ষণ হচ্ছে...' : editingBoardDef ? 'আপডেট করুন' : 'বোর্ড তৈরি করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 2: ADD / EDIT SOLDIER RECORD ==================== */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className={`relative w-full max-w-md max-h-[92vh] overflow-y-auto border rounded-xl shadow-xl p-5 space-y-4 ${
            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${
              isLight ? 'border-slate-200' : 'border-slate-800'
            }`}>
              <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                <Target className="w-4 h-4 text-emerald-500" />
                <span>
                  {editingRecordId
                    ? 'প্রশিক্ষণ রেকর্ড এডিট করুন'
                    : 'নতুন প্রশিক্ষণ রেকর্ড যুক্ত করুন'}
                </span>
              </h3>
              <button
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingRecordId(null);
                }}
                className={`p-1 rounded cursor-pointer ${
                  isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveRecord} className="space-y-3 text-xs">
              {/* Module select (hidden when entering Spd March / Gren Firing so only soldier name is needed) */}
              {!isYearlyDateGroupModule(formModule) && (
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>মডিউল</label>
                  <div className="flex flex-wrap gap-1.5">
                    {modules.map((m) => (
                      <button
                        type="button"
                        key={m.id}
                        onClick={() => {
                          setFormModule(m.id);
                          if (!editingRecordId) {
                            const cfg = getModuleConfig(m.id);
                            const isSpdMod = isSpdMarchModule(m.id);
                            setFormLocation(isSpdMod ? '' : cfg.defaultLocation || '');
                            setFormScore(isSpdMod ? '' : cfg.sampleScores || '');
                            if (m.id === 'IPFT') {
                              setFormIpftResult('Passed');
                              setFormGrade('Passed');
                            } else {
                              setFormGrade(
                                m.id === 'Firing'
                                  ? 'Marksman Shot'
                                  : m.id === 'Gren Firing'
                                  ? 'Qualified (Live Fired)'
                                  : isSpdMod
                                  ? 'Completed'
                                  : 'Qualified (Grade A)'
                              );
                            }
                          } else if (m.id === 'IPFT') {
                            const normalized: IpftResultType =
                              formIpftResult === 'Failed' ? 'Failed' : 'Passed';
                            setFormIpftResult(normalized);
                            setFormGrade(normalized);
                          }
                        }}
                        className={`px-2.5 py-1.5 rounded-lg font-medium border text-center transition-colors cursor-pointer ${
                          formModule === m.id
                            ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
                            : isLight
                            ? 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                            : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Soldier select with quick filter */}
              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>সৈনিক নির্বাচন</label>
                <div className="space-y-1.5">
                  <div className="relative">
                    <Search className={`w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 ${
                      isLight ? 'text-slate-400' : 'text-slate-500'
                    }`} />
                    <input
                      type="text"
                      value={soldierModalSearch}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSoldierModalSearch(val);
                        const q = val.toLowerCase().trim();
                        if (q) {
                          const firstMatch = personnelList.find(
                            (p) =>
                              (p.snkNo || '').toLowerCase().includes(q) ||
                              (p.name || '').toLowerCase().includes(q)
                          );
                          if (firstMatch) setSelectedSoldierSnkNo(firstMatch.snkNo);
                        }
                      }}
                      placeholder="সেনা নং বা নাম লিখে খুঁজুন..."
                      className={`w-full pl-7 pr-2.5 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 ${
                        isLight
                          ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                          : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                      }`}
                    />
                  </div>
                  <select
                    value={selectedSoldierSnkNo}
                    onChange={(e) => setSelectedSoldierSnkNo(e.target.value)}
                    className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                      isLight
                        ? 'bg-slate-50 border-slate-300 text-slate-900'
                        : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                    required
                  >
                    {modalFilteredPersonnel.map((p) => (
                      <option key={p.id} value={p.snkNo}>
                        {p.snkNo} — {formatRankTradeName(p.rk, p.trade, p.name)} ({p.battery})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* IPFT / RET Specific: Biannual (IPFT only), Board Name & Result Status */}
              {(formModule === 'IPFT' || formModule === 'RET') && (
                <div className={`p-3 rounded-lg border space-y-2.5 ${
                  isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/80 border-slate-800'
                }`}>
                  {formModule === 'IPFT' && (
                    <div>
                      <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                        বাই-অ্যানুয়াল (Biannual)
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['1st Biannual', '2nd Biannual'] as TrgBiannualType[]).map((b) => (
                          <button
                            key={b}
                            type="button"
                            onClick={() => setFormBiannual(b)}
                            className={`py-1.5 rounded-lg font-medium border text-center transition-colors cursor-pointer ${
                              formBiannual === b
                                ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
                                : isLight
                                ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                            }`}
                          >
                            {b}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div>
                    <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      বোর্ডের নাম (Board Name)
                    </label>
                    <input
                      type="text"
                      value={formBoardName}
                      onChange={(e) => setFormBoardName(e.target.value)}
                      placeholder="e.g. Board 1, 2nd Chance Board..."
                      className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                        isLight
                          ? 'bg-white border-slate-300 text-slate-900 placeholder-slate-400'
                          : 'bg-slate-900 border-slate-800 text-white placeholder-slate-500'
                      }`}
                    />
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {(formModule === 'RET'
                        ? allRetBoards.filter((b) => b.year === inferIpftYear({ date: formDate }))
                        : allIpftBoards.filter(
                            (b) =>
                              b.biannual === formBiannual &&
                              b.year === inferIpftYear({ date: formDate })
                          )
                      )
                        .slice(0, 6)
                        .map((b) => (
                          <button
                            key={b.key}
                            type="button"
                            onClick={() => {
                              setFormBoardName(b.boardName);
                              if (b.boardDate) setFormDate(b.boardDate);
                            }}
                            className={`px-2 py-0.5 rounded text-[10px] border transition-colors cursor-pointer ${
                              formBoardName === b.boardName
                                ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 font-semibold'
                                : isLight
                                ? 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
                                : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                            }`}
                          >
                            {b.boardName}
                          </button>
                        ))}
                    </div>
                  </div>

                  <div>
                    <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                      {formModule} ফলাফল (Passed / Failed)
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(['Passed', 'Failed'] as IpftResultType[]).map((res) => (
                        <button
                          key={res}
                          type="button"
                          onClick={() => handleIpftResultSelect(res)}
                          className={`py-1.5 rounded-lg font-medium border text-center transition-colors cursor-pointer ${
                            formIpftResult === res
                              ? res === 'Passed'
                                ? 'bg-emerald-600 text-white border-emerald-500 font-semibold'
                                : 'bg-rose-600 text-white border-rose-500 font-semibold'
                              : isLight
                              ? 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                              : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                          }`}
                        >
                          {res}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Grade, Score, Date, Location & Remarks (hidden for Spd March / Gren Firing — only Soldier Name is required) */}
              {!isYearlyDateGroupModule(formModule) && (
                <>
                  {/* Grade (only for non-IPFT/non-RET modules; IPFT & RET strictly use Passed or Failed) */}
                  {formModule !== 'IPFT' && formModule !== 'RET' && (
                    <div>
                      <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>ফলাফল / গ্রেড</label>
                      <input
                        type="text"
                        value={formGrade}
                        onChange={(e) => setFormGrade(e.target.value)}
                        placeholder="e.g. Marksman, Qualified..."
                        className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                          isLight
                            ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                            : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                        }`}
                        required
                      />
                    </div>
                  )}

                  {/* Score / Performance */}
                  <div>
                    <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>স্কোর ও পারফরম্যান্স বিবরণ</label>
                    <input
                      type="text"
                      value={formScore}
                      onChange={(e) => setFormScore(e.target.value)}
                      placeholder="e.g. 1.6km: 5m 30s | Push-ups: 44"
                      className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                        isLight
                          ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                          : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                      }`}
                    />
                  </div>

                  {/* Date & Location */}
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>তারিখ</label>
                      <input
                        type="date"
                        value={formDate}
                        onChange={(e) => {
                          const nextDate = e.target.value;
                          setFormDate(nextDate);
                          if (formModule === 'IPFT' && !editingRecordId && nextDate) {
                            setFormBiannual(inferIpftBiannual({ date: nextDate }));
                          }
                        }}
                        className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                          isLight
                            ? 'bg-slate-50 border-slate-300 text-slate-900'
                            : 'bg-slate-950 border-slate-800 text-white'
                        }`}
                        required
                      />
                    </div>
                    <div>
                      <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>স্থান / ভেন্যু</label>
                      <input
                        type="text"
                        value={formLocation}
                        onChange={(e) => setFormLocation(e.target.value)}
                        placeholder="e.g. Bhatiary / Halishahar..."
                        className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                          isLight
                            ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                            : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                        }`}
                      />
                    </div>
                  </div>

                  {/* Remarks */}
                  <div>
                    <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>মন্তব্য (ঐচ্ছিক)</label>
                    <input
                      type="text"
                      value={formRemarks}
                      onChange={(e) => setFormRemarks(e.target.value)}
                      placeholder="মন্তব্য..."
                      className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                        isLight
                          ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                          : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                      }`}
                    />
                  </div>
                </>
              )}

              {/* Actions */}
              <div className="pt-2 flex items-center justify-end gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setEditingRecordId(null);
                  }}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  বাতিল
                </button>
                {!editingRecordId && (formModule === 'IPFT' || isYearlyDateGroupModule(formModule)) && (
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => saveCurrentRecord(true)}
                    className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer disabled:opacity-50 ${
                      isLight
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                    }`}
                  >
                    সংরক্ষণ ও পরের জন
                  </button>
                )}
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold cursor-pointer shadow-sm"
                >
                  {isSaving
                    ? 'সংরক্ষণ হচ্ছে...'
                    : editingRecordId
                    ? 'আপডেট করুন'
                    : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 3: NEW / EDIT CUSTOM TRAINING MODULE ==================== */}
      {isModuleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className={`relative w-full max-w-md border rounded-xl shadow-xl p-5 space-y-4 ${
            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${
              isLight ? 'border-slate-200' : 'border-slate-800'
            }`}>
              <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                <Layers className="w-4 h-4 text-emerald-500" />
                <span>
                  {editingModuleDef ? 'প্রশিক্ষণ মডিউল এডিট করুন' : 'নতুন প্রশিক্ষণ মডিউল তৈরি করুন'}
                </span>
              </h3>
              <button
                type="button"
                onClick={() => {
                  setIsModuleModalOpen(false);
                  setEditingModuleDef(null);
                  setConfirmDeleteModule(false);
                }}
                className={`p-1 rounded cursor-pointer ${
                  isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveModule} className="space-y-3 text-xs">
              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  মডিউলের নাম (Module Name) *
                </label>
                <input
                  type="text"
                  value={moduleModalName}
                  onChange={(e) => setModuleModalName(e.target.value)}
                  placeholder="যেমন: BPT, Map Reading, Night March, Range Test..."
                  autoFocus
                  className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                  }`}
                  required
                />
              </div>

              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  পূর্ণ নাম / সাবটাইটেল (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={moduleModalFull}
                  onChange={(e) => setModuleModalFull(e.target.value)}
                  placeholder="যেমন: Battle Physical Efficiency Test"
                  className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                  }`}
                />
              </div>

              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  বিবরণ (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  value={moduleModalDesc}
                  onChange={(e) => setModuleModalDesc(e.target.value)}
                  placeholder="প্রশিক্ষণের সংক্ষিপ্ত বিবরণ..."
                  className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    ডিফল্ট স্থান (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    value={moduleModalLocation}
                    onChange={(e) => setModuleModalLocation(e.target.value)}
                    placeholder="10 Med Trg Ground"
                    className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                      isLight
                        ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                        : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    ডিফল্ট স্কোর ফরম্যাট
                  </label>
                  <input
                    type="text"
                    value={moduleModalSampleScore}
                    onChange={(e) => setModuleModalSampleScore(e.target.value)}
                    placeholder="Score: 85/100"
                    className={`w-full rounded-lg p-2 focus:outline-none focus:border-emerald-500 border ${
                      isLight
                        ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                        : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                    }`}
                  />
                </div>
              </div>

              {editingModuleDef && !editingModuleDef.isDefault && confirmDeleteModule && (
                <div className={`p-2.5 rounded-lg border text-[11px] space-y-2 ${
                  isLight ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-rose-950/30 border-rose-500/30 text-rose-200'
                }`}>
                  <p>
                    আপনি কি নিশ্চিত যে <strong>{editingModuleDef.label}</strong> মডিউল এবং এর সকল রেকর্ড মুছে ফেলতে চান?
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteModule(false)}
                      className={`px-2.5 py-1 rounded cursor-pointer ${
                        isLight ? 'bg-white border border-slate-300 text-slate-700' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      না
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={handleDeleteCustomModule}
                      className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                    >
                      হ্যাঁ, মুছুন
                    </button>
                  </div>
                </div>
              )}

              <div className="pt-2 flex items-center justify-between gap-2">
                {editingModuleDef && !editingModuleDef.isDefault ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteModule(true)}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                      isLight
                        ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border-rose-200'
                        : 'bg-rose-950/30 hover:bg-rose-900/40 text-rose-400 border-rose-500/30'
                    }`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>মুছুন</span>
                  </button>
                ) : (
                  <div />
                )}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsModuleModalOpen(false);
                      setEditingModuleDef(null);
                      setConfirmDeleteModule(false);
                    }}
                    className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                      isLight
                        ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                        : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold cursor-pointer shadow-sm"
                  >
                    {isSaving
                      ? 'সংরক্ষণ হচ্ছে...'
                      : editingModuleDef
                      ? 'আপডেট করুন'
                      : 'মডিউল তৈরি করুন'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 4: CREATE SPD MARCH DATE GROUP ==================== */}
      {isSpdGroupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className={`relative w-full max-w-xs border rounded-xl shadow-xl p-5 space-y-4 ${
            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${
              isLight ? 'border-slate-200' : 'border-slate-800'
            }`}>
              <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                <Calendar className="w-4 h-4 text-sky-500" />
                <span>নতুন গ্রুপ তৈরি</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsSpdGroupModalOpen(false)}
                className={`p-1 rounded cursor-pointer ${
                  isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateSpdDateGroup} className="space-y-4 text-xs">
              <div>
                <label className={`block font-medium mb-1.5 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  তারিখ নির্বাচন করুন
                </label>
                <input
                  type="date"
                  autoFocus
                  required
                  value={newSpdDateInput}
                  onChange={(e) => setNewSpdDateInput(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border font-mono focus:outline-none focus:border-sky-500 ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900'
                      : 'bg-slate-950 border-slate-700 text-white'
                  }`}
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsSpdGroupModalOpen(false)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer shadow-sm"
                >
                  তৈরি করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== MODAL 5: ADD RET NON-ATTENDING SOLDIER ==================== */}
      {isRetNaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className={`relative w-full max-w-md max-h-[92vh] overflow-y-auto border rounded-xl shadow-xl p-5 space-y-4 ${
            isLight ? 'bg-white border-slate-300 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${
              isLight ? 'border-slate-200' : 'border-slate-800'
            }`}>
              <h3 className={`text-sm font-bold flex items-center gap-2 ${isLight ? 'text-slate-900' : 'text-white'}`}>
                <Users className="w-4 h-4 text-amber-500" />
                <span>আরইটি অনুপস্থিত সদস্য যুক্ত করুন</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsRetNaModalOpen(false)}
                className={`p-1 rounded cursor-pointer ${
                  isLight ? 'text-slate-400 hover:text-slate-700 hover:bg-slate-100' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewRetNa} className="space-y-3 text-xs">
              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  সৈনিক খুঁজুন (ঐচ্ছিক — ডাটাবেজ থেকে অটো-ফিল)
                </label>
                <div className="relative">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${
                    isLight ? 'text-slate-400' : 'text-slate-500'
                  }`} />
                  <input
                    type="text"
                    value={retNaSoldierSearch}
                    onChange={(e) => setRetNaSoldierSearch(e.target.value)}
                    placeholder="সেনা নং বা নাম লিখুন..."
                    className={`w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-amber-500 ${
                      isLight
                        ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                        : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                    }`}
                  />
                </div>
                {retNaSoldierSearch.trim().length > 0 && (
                  <div className={`mt-1.5 max-h-36 overflow-y-auto rounded-lg border divide-y ${
                    isLight ? 'bg-white border-slate-200 divide-slate-100' : 'bg-slate-950 border-slate-800 divide-slate-800'
                  }`}>
                    {personnelList
                      .filter((p) => {
                        const q = retNaSoldierSearch.toLowerCase().trim();
                        return (
                          (p.snkNo || '').toLowerCase().includes(q) ||
                          (p.name || '').toLowerCase().includes(q) ||
                          (p.battery || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 12)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            handlePickPersonnelForRetNa(p);
                            setRetNaSoldierSearch('');
                          }}
                          className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                            isLight ? 'hover:bg-amber-50 text-slate-800' : 'hover:bg-slate-800 text-slate-200'
                          }`}
                        >
                          <span className="truncate">
                            <span className="font-mono font-bold text-amber-500">{p.snkNo}</span> — {p.rk} {p.name}
                          </span>
                          <span className="text-[10px] font-mono opacity-75 shrink-0">{p.battery}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    পদবী (বাংলায়) *
                  </label>
                  <input
                    type="text"
                    required
                    value={retNaFormRankTradeBn}
                    onChange={(e) => setRetNaFormRankTradeBn(e.target.value)}
                    placeholder="যেমন: সৈনিক (ডিএমটি)"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    ব্যাটারী *
                  </label>
                  <select
                    value={retNaFormBattery}
                    onChange={(e) => setRetNaFormBattery(e.target.value as RetBatteryKey)}
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  >
                    {RET_BATTERY_ORDER.map((b) => (
                      <option key={b} value={b}>
                        {getRetBanglaBattery(b)} ({b})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  নাম (বাংলায়) *
                </label>
                <input
                  type="text"
                  required
                  value={retNaFormNameBn}
                  onChange={(e) => setRetNaFormNameBn(e.target.value)}
                  placeholder="যেমন: মোঃ তুষার"
                  className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    অবস্থান *
                  </label>
                  <input
                    type="text"
                    required
                    value={retNaFormLocationBn}
                    onChange={(e) => setRetNaFormLocationBn(e.target.value)}
                    placeholder="হাজির / এফআইইউ / সিলিভ..."
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    মন্তব্য
                  </label>
                  <input
                    type="text"
                    value={retNaFormRemarksBn}
                    onChange={(e) => setRetNaFormRemarksBn(e.target.value)}
                    placeholder="যেমন: ক্যাটাগরী-সি"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={retNaFormIsBold}
                  onChange={(e) => setRetNaFormIsBold(e.target.checked)}
                />
                <span className={isLight ? 'text-slate-700' : 'text-slate-300'}>
                  প্রিন্ট শিটে সারিটি গাঢ় (Bold) দেখান
                </span>
              </label>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsRetNaModalOpen(false)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold cursor-pointer shadow-sm"
                >
                  {isSaving ? 'সংরক্ষণ হচ্ছে...' : 'তালিকায় যুক্ত করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ADD IPFT FAILED ENTRY MODAL ==================== */}
      {isIpftFailedModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className={`border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden ${
            isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
          }`}>
            <div className={`px-5 py-3.5 border-b flex items-center justify-between ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-slate-800'
            }`}>
              <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                আইপিএফটি ফেল তালিকায় সদস্য যুক্ত করুন
              </h3>
              <button
                type="button"
                onClick={() => setIsIpftFailedModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewIpftFail} className="p-4 space-y-3 text-xs">
              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  সার্ভিস ডাটাবেজ থেকে খুঁজুন (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  placeholder="সেনা নং বা নাম লিখে খুঁজুন..."
                  value={ipftFailSearch}
                  onChange={(e) => setIpftFailSearch(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border focus:outline-none focus:border-rose-500 ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                  }`}
                />
                {ipftFailSearch.trim().length > 0 && (
                  <div className={`mt-1.5 max-h-36 overflow-y-auto rounded-lg border divide-y ${
                    isLight ? 'bg-white border-slate-200 divide-slate-100' : 'bg-slate-950 border-slate-800 divide-slate-800'
                  }`}>
                    {personnelList
                      .filter((p) => {
                        const q = ipftFailSearch.toLowerCase().trim();
                        return (
                          (p.snkNo || '').toLowerCase().includes(q) ||
                          (p.name || '').toLowerCase().includes(q) ||
                          (p.battery || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 12)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            handlePickPersonnelForIpftFail(p);
                            setIpftFailSearch('');
                          }}
                          className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                            isLight ? 'hover:bg-rose-50 text-slate-800' : 'hover:bg-slate-800 text-slate-200'
                          }`}
                        >
                          <span className="truncate">
                            <span className="font-mono font-bold text-rose-500">{p.snkNo}</span> — {p.rk} {p.name}
                          </span>
                          <span className="text-[10px] font-mono opacity-75 shrink-0">{p.battery}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    পদবী (বাংলায়) *
                  </label>
                  <input
                    type="text"
                    required
                    value={ipftFailFormRankTradeBn}
                    onChange={(e) => setIpftFailFormRankTradeBn(e.target.value)}
                    placeholder="যেমন: সৈনিক (গানার)"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-rose-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    ব্যাটারী *
                  </label>
                  <select
                    value={ipftFailFormBattery}
                    onChange={(e) => setIpftFailFormBattery(e.target.value as IpftBatteryKey)}
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-rose-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  >
                    {IPFT_BATTERY_ORDER.map((b) => (
                      <option key={b} value={b}>
                        {getIpftBanglaBattery(b)} ({b})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    নাম (বাংলায়) *
                  </label>
                  <input
                    type="text"
                    required
                    value={ipftFailFormNameBn}
                    onChange={(e) => setIpftFailFormNameBn(e.target.value)}
                    placeholder="যেমন: মোঃ ইমন"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-rose-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    অংশগ্রহণ করেছে
                  </label>
                  <input
                    type="text"
                    value={ipftFailFormAttemptsBn}
                    onChange={(e) => setIpftFailFormAttemptsBn(e.target.value)}
                    placeholder="৩ বার"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-rose-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    ফেল এর বিষয় সমূহ
                  </label>
                  <input
                    type="text"
                    value={ipftFailFormSubjectsBn}
                    onChange={(e) => setIpftFailFormSubjectsBn(e.target.value)}
                    placeholder="যেমন: ১ কিঃ মিঃ দৌড়"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-rose-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    শারীরিক সমস্যার কারন
                  </label>
                  <input
                    type="text"
                    value={ipftFailFormMedicalBn}
                    onChange={(e) => setIpftFailFormMedicalBn(e.target.value)}
                    placeholder="যেমন: হাঁটু ব্যথা"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-rose-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  মন্তব্য
                </label>
                <input
                  type="text"
                  value={ipftFailFormRemarksBn}
                  onChange={(e) => setIpftFailFormRemarksBn(e.target.value)}
                  className={`w-full rounded-lg p-2 border focus:outline-none focus:border-rose-500 ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsIpftFailedModalOpen(false)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white font-semibold cursor-pointer shadow-sm"
                >
                  {isSaving ? 'সংরক্ষণ হচ্ছে...' : 'তালিকায় যুক্ত করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ADD IPFT NOT ATTENDED MODAL ==================== */}
      {isIpftNaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className={`border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden ${
            isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
          }`}>
            <div className={`px-5 py-3.5 border-b flex items-center justify-between ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-slate-800'
            }`}>
              <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                আইপিএফটি অনুপস্থিত তালিকায় সদস্য যুক্ত করুন
              </h3>
              <button
                type="button"
                onClick={() => setIsIpftNaModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewIpftNa} className="p-4 space-y-3 text-xs">
              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  সার্ভিস ডাটাবেজ থেকে খুঁজুন (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  placeholder="সেনা নং বা নাম লিখে খুঁজুন..."
                  value={ipftNaSoldierSearch}
                  onChange={(e) => setIpftNaSoldierSearch(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border focus:outline-none focus:border-amber-500 ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                  }`}
                />
                {ipftNaSoldierSearch.trim().length > 0 && (
                  <div className={`mt-1.5 max-h-36 overflow-y-auto rounded-lg border divide-y ${
                    isLight ? 'bg-white border-slate-200 divide-slate-100' : 'bg-slate-950 border-slate-800 divide-slate-800'
                  }`}>
                    {personnelList
                      .filter((p) => {
                        const q = ipftNaSoldierSearch.toLowerCase().trim();
                        return (
                          (p.snkNo || '').toLowerCase().includes(q) ||
                          (p.name || '').toLowerCase().includes(q) ||
                          (p.battery || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 12)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            handlePickPersonnelForIpftNa(p);
                            setIpftNaSoldierSearch('');
                          }}
                          className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                            isLight ? 'hover:bg-amber-50 text-slate-800' : 'hover:bg-slate-800 text-slate-200'
                          }`}
                        >
                          <span className="truncate">
                            <span className="font-mono font-bold text-amber-500">{p.snkNo}</span> — {p.rk} {p.name}
                          </span>
                          <span className="text-[10px] font-mono opacity-75 shrink-0">{p.battery}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    পদবী (বাংলায়) *
                  </label>
                  <input
                    type="text"
                    required
                    value={ipftNaFormRankTradeBn}
                    onChange={(e) => setIpftNaFormRankTradeBn(e.target.value)}
                    placeholder="যেমন: ল্যাঃ কর্পোঃ (ওসিইউ)"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    ব্যাটারী *
                  </label>
                  <select
                    value={ipftNaFormBattery}
                    onChange={(e) => setIpftNaFormBattery(e.target.value as IpftBatteryKey)}
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  >
                    {IPFT_BATTERY_ORDER.map((b) => (
                      <option key={b} value={b}>
                        {getIpftBanglaBattery(b)} ({b})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    নাম (বাংলায়) *
                  </label>
                  <input
                    type="text"
                    required
                    value={ipftNaFormNameBn}
                    onChange={(e) => setIpftNaFormNameBn(e.target.value)}
                    placeholder="যেমন: মোঃ জাহিদ হাসান"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    মন্তব্য *
                  </label>
                  <input
                    type="text"
                    required
                    value={ipftNaFormRemarksBn}
                    onChange={(e) => setIpftNaFormRemarksBn(e.target.value)}
                    placeholder="হাজির / সিএমএইচ / প্রি-কোর্স..."
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsIpftNaModalOpen(false)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold cursor-pointer shadow-sm"
                >
                  {isSaving ? 'সংরক্ষণ হচ্ছে...' : 'তালিকায় যুক্ত করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== ADD SPD MARCH NOT ATTENDED MODAL ==================== */}
      {isSpdMarchNaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className={`border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden ${
            isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
          }`}>
            <div className={`px-5 py-3.5 border-b flex items-center justify-between ${
              isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/60 border-slate-800'
            }`}>
              <h3 className={`text-sm font-bold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                স্প্রীড মার্চ অনুপস্থিত তালিকায় সদস্য যুক্ত করুন
              </h3>
              <button
                type="button"
                onClick={() => setIsSpdMarchNaModalOpen(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveNewSpdMarchNa} className="p-4 space-y-3 text-xs">
              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  সার্ভিস ডাটাবেজ থেকে খুঁজুন (ঐচ্ছিক)
                </label>
                <input
                  type="text"
                  placeholder="সেনা নং বা নাম লিখে খুঁজুন..."
                  value={spdMarchNaSoldierSearch}
                  onChange={(e) => setSpdMarchNaSoldierSearch(e.target.value)}
                  className={`w-full px-3 py-2 rounded-lg border focus:outline-none focus:border-amber-500 ${
                    isLight
                      ? 'bg-slate-50 border-slate-300 text-slate-900 placeholder-slate-400'
                      : 'bg-slate-950 border-slate-800 text-white placeholder-slate-500'
                  }`}
                />
                {spdMarchNaSoldierSearch.trim().length > 0 && (
                  <div className={`mt-1.5 max-h-36 overflow-y-auto rounded-lg border divide-y ${
                    isLight ? 'bg-white border-slate-200 divide-slate-100' : 'bg-slate-950 border-slate-800 divide-slate-800'
                  }`}>
                    {personnelList
                      .filter((p) => {
                        const q = spdMarchNaSoldierSearch.toLowerCase().trim();
                        return (
                          (p.snkNo || '').toLowerCase().includes(q) ||
                          (p.name || '').toLowerCase().includes(q) ||
                          (p.battery || '').toLowerCase().includes(q)
                        );
                      })
                      .slice(0, 12)
                      .map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            handlePickPersonnelForSpdMarchNa(p);
                            setSpdMarchNaSoldierSearch('');
                          }}
                          className={`w-full px-2.5 py-1.5 text-left flex items-center justify-between gap-2 cursor-pointer ${
                            isLight ? 'hover:bg-amber-50 text-slate-800' : 'hover:bg-slate-800 text-slate-200'
                          }`}
                        >
                          <span className="truncate">
                            <span className="font-mono font-bold text-amber-500">{p.snkNo}</span> — {p.rk} {p.name}
                          </span>
                          <span className="text-[10px] font-mono opacity-75 shrink-0">{p.battery}</span>
                        </button>
                      ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    পদবী (বাংলায়) *
                  </label>
                  <input
                    type="text"
                    required
                    value={spdMarchNaFormRankTradeBn}
                    onChange={(e) => setSpdMarchNaFormRankTradeBn(e.target.value)}
                    placeholder="যেমন: ল্যাঃ কর্পোঃ (ওসিইউ)"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    ব্যাটারী *
                  </label>
                  <select
                    value={spdMarchNaFormBattery}
                    onChange={(e) => setSpdMarchNaFormBattery(e.target.value as SpdMarchBatteryKey)}
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  >
                    {SPD_MARCH_BATTERY_ORDER.map((b) => (
                      <option key={b} value={b}>
                        {getSpdBanglaBattery(b)} ({b})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  নাম (বাংলায়) *
                </label>
                <input
                  type="text"
                  required
                  value={spdMarchNaFormNameBn}
                  onChange={(e) => setSpdMarchNaFormNameBn(e.target.value)}
                  placeholder="যেমন: মোঃ খায়রুল ইসলাম"
                  className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    না করার কারন
                  </label>
                  <input
                    type="text"
                    value={spdMarchNaFormReasonBn}
                    onChange={(e) => setSpdMarchNaFormReasonBn(e.target.value)}
                    placeholder="যেমন: পায়ে সমস্যা / এ্যাথলেটিক্স"
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
                <div>
                  <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    অবস্থান *
                  </label>
                  <input
                    type="text"
                    required
                    value={spdMarchNaFormLocationBn}
                    onChange={(e) => setSpdMarchNaFormLocationBn(e.target.value)}
                    placeholder="হাজির / এফডিএমএন / পিলিভ..."
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className={`block font-medium mb-1 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  মন্তব্য
                </label>
                <input
                  type="text"
                  value={spdMarchNaFormRemarksBn}
                  onChange={(e) => setSpdMarchNaFormRemarksBn(e.target.value)}
                  className={`w-full rounded-lg p-2 border focus:outline-none focus:border-amber-500 ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsSpdMarchNaModalOpen(false)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-300'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-semibold cursor-pointer shadow-sm"
                >
                  {isSaving ? 'সংরক্ষণ হচ্ছে...' : 'তালিকায় যুক্ত করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================== OFFICIAL RET STATE PRINT SHEET ==================== */}
      <RetStatePrintSheet
        isOpen={isRetPrintOpen}
        onClose={() => setIsRetPrintOpen(false)}
        state={
          isEditingRetMatrix
            ? { ...activeRetState, date: draftRetDate, rows: draftRetRows }
            : activeRetState
        }
      />

      {/* ==================== OFFICIAL IPFT STATE PRINT SHEET ==================== */}
      <IpftStatePrintSheet
        isOpen={isIpftPrintOpen}
        onClose={() => setIsIpftPrintOpen(false)}
        state={
          isEditingIpftMatrix
            ? { ...activeIpftState, date: draftIpftDate, rows: draftIpftRows }
            : activeIpftState
        }
      />

      {/* ==================== OFFICIAL SPEED MARCH STATE PRINT SHEET ==================== */}
      <SpdMarchStatePrintSheet
        isOpen={isSpdMarchPrintOpen}
        onClose={() => setIsSpdMarchPrintOpen(false)}
        state={
          isEditingSpdMarchMatrix
            ? { ...activeSpdMarchState, date: draftSpdMarchDate, rows: draftSpdMarchRows }
            : activeSpdMarchState
        }
      />
    </div>
  );
};

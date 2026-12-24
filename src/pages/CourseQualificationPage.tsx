import React, { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../context/AppContext';
import { Battery, Personnel, normalizeBattery, matchesBatteryFilter, formatRankTradeName, formatPersonName } from '../types';
import { RankBadge } from '../components/common/RankBadge';
import { StatusBadge } from '../components/common/StatusBadge';
import { InlineRemarksCell } from '../components/common/InlineRemarksCell';
import {
  COURSE_DEFINITIONS,
  CourseDefinition,
  CourseOrCadreType,
  CourseQualificationRecord,
  inferCourseType,
} from '../data/courseQualificationData';
import {
  fetchCourseCadreFromSupabase,
  upsertCourseCadreToSupabase,
  deleteCourseCadreFromSupabase,
  deleteCourseCadreByCourseIdFromSupabase,
  updateCourseCadreNameInSupabase,
  fetchCourseDefinitionsFromSupabase,
  upsertCourseDefinitionToSupabase,
  deleteCourseDefinitionFromSupabase,
  fetchCourseCadreTypesFromSupabase,
  saveCourseCadreTypesToSupabase,
} from '../lib/supabase';
import {
  GraduationCap,
  Search,
  Plus,
  X,
  Trash2,
  Calendar,
  MapPin,
  Award,
  ChevronRight,
  ChevronDown,
  BookOpen,
  Edit3,
  RotateCcw,
  Check,
  Printer,
  Clock,
  FileSpreadsheet,
  Users,
  Filter,
} from 'lucide-react';
import { exportCourseRosterToPdf } from '../utils/nominalExport';
import { sortBySeniority } from '../utils/seniorityUtils';
import {
  parseRunningCourseDisplay,
  RunningCourseDisplayItem,
  exportRunningCourseRosterToPdf,
  exportRunningCourseRosterToExcel,
} from '../utils/runningCourseExport';

interface CourseQualificationPageProps {
  onViewDossier: (person: Personnel) => void;
  onOpenPrintModal?: () => void;
}

export const CourseQualificationPage: React.FC<CourseQualificationPageProps> = ({
  onViewDossier,
}) => {
  const {
    personnelList,
    showNotification,
    isGuest,
    theme,
    ranksList,
    assignOutOfUnit,
    cancelOutOfUnit,
    updatePersonnel,
  } = useApp();
  const isLight = theme === 'light';

  // 1. Course Definitions (UI interface catalog, overridden/extended by Supabase `course_definitions` if present)
  const [courseDefinitions, setCourseDefinitions] = useState<CourseDefinition[]>(COURSE_DEFINITIONS);
  const [courseTypeOverrides, setCourseTypeOverrides] = useState<Record<string, CourseOrCadreType>>({});
  const [activeDirectoryTab, setActiveDirectoryTab] = useState<CourseOrCadreType | 'running'>('cadre');
  const [selectedRunningCourseFilter, setSelectedRunningCourseFilter] = useState<string>('__all__');

  // 2. Course Cadre records strictly from Supabase `course_cadre`
  const [courseRecords, setCourseRecords] = useState<CourseQualificationRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [tableMissing, setTableMissing] = useState(false);

  const loadFromSupabase = useCallback(async () => {
    const [cadreRes, defsRes, typeMap] = await Promise.all([
      fetchCourseCadreFromSupabase(),
      fetchCourseDefinitionsFromSupabase(),
      fetchCourseCadreTypesFromSupabase(),
    ]);

    setCourseTypeOverrides(typeMap);

    const supabaseRecords = cadreRes.success ? cadreRes.records : [];
    if (cadreRes.success) {
      setCourseRecords(supabaseRecords);
      setTableMissing(false);
    } else if (cadreRes.tableMissing) {
      setCourseRecords([]);
      setTableMissing(true);
    }

    // Build course definitions: Supabase `course_definitions` if populated, else base UI catalog + any custom course_id from `course_cadre`
    const baseDefs =
      defsRes.success && defsRes.definitions.length > 0
        ? defsRes.definitions
        : COURSE_DEFINITIONS;

    const mergedDefs: CourseDefinition[] = baseDefs.map((d) => ({
      ...d,
      type: inferCourseType(d, typeMap),
    }));

    supabaseRecords.forEach((rec) => {
      if (!mergedDefs.some((d) => d.id === rec.courseId)) {
        const draft: CourseDefinition = {
          id: rec.courseId,
          name: rec.courseName || rec.courseId,
          bengaliName: rec.courseName || rec.courseId,
          shortCode: rec.courseId.toUpperCase().slice(0, 10),
          category: 'Artillery Specialist',
          defaultDuration: '4 Weeks',
          defaultLocation: rec.location || '10 Med Regimental Trg Ground',
        };
        draft.type = inferCourseType(draft, typeMap);
        mergedDefs.push(draft);
      }
    });
    setCourseDefinitions(mergedDefs);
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

  const [selectedCourseId, setSelectedCourseId] = useState<string>(() => {
    return COURSE_DEFINITIONS[0]?.id || 'bgc';
  });

  // Safeguard: keep selectedCourseId inside activeDirectoryTab when available
  useEffect(() => {
    if (courseDefinitions.length === 0 || activeDirectoryTab === 'running') return;
    const inTab = courseDefinitions.filter(
      (c) => inferCourseType(c, courseTypeOverrides) === activeDirectoryTab
    );
    if (inTab.length > 0 && !inTab.some((c) => c.id === selectedCourseId)) {
      setSelectedCourseId(inTab[0].id);
    } else if (!courseDefinitions.some((c) => c.id === selectedCourseId)) {
      setSelectedCourseId(courseDefinitions[0].id);
    }
  }, [courseDefinitions, courseTypeOverrides, activeDirectoryTab, selectedCourseId]);

  const [courseSearchQuery, setCourseSearchQuery] = useState('');
  const [rosterSearch, setRosterSearch] = useState('');
  const [btyFilter, setBtyFilter] = useState<Battery | 'All'>('All');
  const [gradeFilter, setGradeFilter] = useState<string>('All');
  const [isGradeDropdownOpen, setIsGradeDropdownOpen] = useState(false);
  const [gradeDropdownSearch, setGradeDropdownSearch] = useState('');
  const [gradeDropdownPos, setGradeDropdownPos] = useState<{ top: number; left: number } | null>(null);
  const gradeDropdownTriggerRef = useRef<HTMLButtonElement>(null);
  const gradeDropdownMenuRef = useRef<HTMLDivElement>(null);
  const [isMobileCourseDropdownOpen, setIsMobileCourseDropdownOpen] = useState(false);
  const mobileCourseDropdownRef = useRef<HTMLDivElement>(null);
  const [isPdfMenuOpen, setIsPdfMenuOpen] = useState(false);
  const pdfMenuRef = useRef<HTMLDivElement>(null);

  // Reset result/grade filter whenever the selected course changes
  useEffect(() => {
    setGradeFilter('All');
    setIsGradeDropdownOpen(false);
    setGradeDropdownSearch('');
  }, [selectedCourseId]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (mobileCourseDropdownRef.current && !mobileCourseDropdownRef.current.contains(target)) {
        setIsMobileCourseDropdownOpen(false);
      }
      if (pdfMenuRef.current && !pdfMenuRef.current.contains(target)) {
        setIsPdfMenuOpen(false);
      }
      if (
        gradeDropdownTriggerRef.current &&
        !gradeDropdownTriggerRef.current.contains(target) &&
        gradeDropdownMenuRef.current &&
        !gradeDropdownMenuRef.current.contains(target)
      ) {
        setIsGradeDropdownOpen(false);
        setGradeDropdownSearch('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsGradeDropdownOpen(false);
        setGradeDropdownSearch('');
      }
    };
    const handleViewportChange = (e: Event) => {
      if (e.type === 'scroll' && gradeDropdownMenuRef.current?.contains(e.target as Node)) {
        return;
      }
      setIsGradeDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportChange);
    window.addEventListener('scroll', handleViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleViewportChange, true);
    };
  }, []);

  const toggleGradeDropdown = () => {
    if (isGradeDropdownOpen) {
      setIsGradeDropdownOpen(false);
      setGradeDropdownSearch('');
      return;
    }
    const trigger = gradeDropdownTriggerRef.current;
    if (trigger) {
      const rect = trigger.getBoundingClientRect();
      const menuWidth = 236;
      const clampedLeft = Math.min(Math.max(8, rect.left), window.innerWidth - menuWidth - 8);
      const estimatedHeight = 290;
      const openAbove = rect.bottom + estimatedHeight > window.innerHeight && rect.top > estimatedHeight;
      setGradeDropdownPos({
        top: openAbove ? Math.max(8, rect.top - estimatedHeight - 6) : rect.bottom + 6,
        left: clampedLeft,
      });
    }
    setIsGradeDropdownOpen(true);
    setGradeDropdownSearch('');
  };

  // Add Soldier Qualification Modal State (Create New only)
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingRecordId, setEditingRecordId] = useState<string | null>(null);
  const [formCourseId, setFormCourseId] = useState(courseDefinitions[0]?.id || 'bgc');
  const [formSoldierSnk, setFormSoldierSnk] = useState('');
  const [soldierSearchQuery, setSoldierSearchQuery] = useState('');
  const [isSoldierSearchFocused, setIsSoldierSearchFocused] = useState(false);
  const [formDate, setFormDate] = useState(new Date().toISOString().slice(0, 10));
  const [formLocation, setFormLocation] = useState('');
  const [formGrade, setFormGrade] = useState('Qualified (Grade A)');
  const [formAuthority, setFormAuthority] = useState('');
  const [formRemarks, setFormRemarks] = useState('');

  // Inline Roster Row Editing State (No separate popup window, matching Nominal Roll)
  const [inlineEditingRecordId, setInlineEditingRecordId] = useState<string | null>(null);
  const [inlineEditDate, setInlineEditDate] = useState('');
  const [inlineEditLocation, setInlineEditLocation] = useState('');
  const [inlineEditGrade, setInlineEditGrade] = useState('');
  const [inlineEditRemarks, setInlineEditRemarks] = useState('');

  // Inline Course Directory Item Editing State
  const [inlineEditingCourseId, setInlineEditingCourseId] = useState<string | null>(null);
  const [inlineCourseName, setInlineCourseName] = useState('');

  // Inline Edit State for Personnel Currently on Course
  const [inlineRunningPersonId, setInlineRunningPersonId] = useState<string | null>(null);
  const [inlineRunningLocation, setInlineRunningLocation] = useState('');
  const [inlineRunningStartDate, setInlineRunningStartDate] = useState('');
  const [inlineRunningEndDate, setInlineRunningEndDate] = useState('');
  const [inlineRunningAuthority, setInlineRunningAuthority] = useState('');
  const [inlineRunningRemarks, setInlineRunningRemarks] = useState('');

  // Assign Soldier to Running Course Modal State
  const [isAssignCourseModalOpen, setIsAssignCourseModalOpen] = useState(false);
  const [assignPersonId, setAssignPersonId] = useState('');
  const [assignSearchQuery, setAssignSearchQuery] = useState('');
  const [isAssignSearchFocused, setIsAssignSearchFocused] = useState(false);
  const [assignCourseLocation, setAssignCourseLocation] = useState('');
  const [assignStartDate, setAssignStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [assignEndDate, setAssignEndDate] = useState('');
  const [assignAuthority, setAssignAuthority] = useState('');
  const [assignRemarks, setAssignRemarks] = useState('');

  // Course Definition Edit / Create Modal State
  const [isCourseEditModalOpen, setIsCourseEditModalOpen] = useState(false);
  const [isCreatingNewCourse, setIsCreatingNewCourse] = useState(false);
  const [courseEditForm, setCourseEditForm] = useState<{
    id: string;
    name: string;
    bengaliName: string;
    shortCode: string;
    category: CourseDefinition['category'];
    defaultDuration: string;
    defaultLocation: string;
    type: CourseOrCadreType;
  }>({
    id: '',
    name: '',
    bengaliName: '',
    shortCode: '',
    category: 'Artillery Specialist',
    defaultDuration: '4 Weeks',
    defaultLocation: '',
    type: 'cadre',
  });

  // Live lookup map for main personnel database
  const personnelMap = useMemo(() => {
    const map = new Map<string, Personnel>();
    (personnelList || []).forEach((p) => {
      if (p.id) map.set(p.id, p);
      if (p.snkNo) map.set(p.snkNo.trim().toLowerCase(), p);
    });
    return map;
  }, [personnelList]);

  // Helper to find soldier by Army / Snk No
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

  // Enrich every course record dynamically with live rank, name, battery, snkNo from main personnel DB
  const syncedCourseRecords = useMemo(() => {
    return courseRecords.map((cr) => {
      const live = findPerson(cr.snkNo, cr.personnelId);
      const rawBty = live?.battery || cr.battery || 'HQ Bty';
      const normalizedBty = (normalizeBattery(rawBty) || rawBty) as Battery;
      if (!live) {
        return {
          ...cr,
          battery: normalizedBty,
        };
      }
      return {
        ...cr,
        personnelId: live.id,
        snkNo: live.snkNo || cr.snkNo,
        name: live.name || cr.name,
        rk: live.rk || cr.rk,
        battery: normalizedBty,
      };
    });
  }, [courseRecords, findPerson]);

  // Matching soldiers when searching in Add Qualification Modal
  const matchingSoldiers = useMemo(() => {
    if (!soldierSearchQuery.trim()) return [];
    const q = soldierSearchQuery.toLowerCase().trim();
    return (personnelList || [])
      .filter((p) => {
        if (!p) return false;
        return (
          (p.snkNo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.rk || '').toLowerCase().includes(q) ||
          (p.trade || '').toLowerCase().includes(q) ||
          (p.battery || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 8);
  }, [personnelList, soldierSearchQuery]);

  // Course qualification counts per course
  const courseCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    courseDefinitions.forEach((c) => {
      counts[c.id] = 0;
    });

    syncedCourseRecords.forEach((cr) => {
      if (counts[cr.courseId] !== undefined) {
        counts[cr.courseId]++;
      } else {
        counts[cr.courseId] = 1;
      }
    });

    return counts;
  }, [courseDefinitions, syncedCourseRecords]);

  const totalQualifications = useMemo(() => {
    return (Object.values(courseCounts) as number[]).reduce((a: number, b: number) => a + b, 0);
  }, [courseCounts]);

  // All personnel currently on Course (live-synced with Parade State / Out Of Unit status)
  const currentlyOnCourseList = useMemo<RunningCourseDisplayItem[]>(() => {
    const raw = (personnelList || []).filter((p) => {
      if (!p) return false;
      const isCourse =
        p.outOfUnitCategory === 'Course' ||
        ((!p.outOfUnitCategory || p.outOfUnitCategory === 'Course') &&
          (p.status === 'Course' || p.status === 'Course/Trg'));
      return isCourse;
    });
    const sorted = sortBySeniority(raw, ranksList);
    return sorted.map(parseRunningCourseDisplay);
  }, [personnelList, ranksList]);

  // Distinct active course titles for Left Panel grouping in 'running' tab
  const runningCourseGroups = useMemo(() => {
    const map = new Map<string, number>();
    currentlyOnCourseList.forEach((item) => {
      const key = item.courseTitle;
      map.set(key, (map.get(key) || 0) + 1);
    });
    const groups = Array.from(map.entries()).map(([title, count]) => ({ title, count }));
    if (!courseSearchQuery.trim()) return groups;
    const q = courseSearchQuery.toLowerCase().trim();
    return groups.filter((g) => g.title.toLowerCase().includes(q));
  }, [currentlyOnCourseList, courseSearchQuery]);

  // Filtered roster for 'Currently on Course' view
  const runningCourseRoster = useMemo(() => {
    let list = currentlyOnCourseList;
    if (selectedRunningCourseFilter && selectedRunningCourseFilter !== '__all__') {
      list = list.filter((item) => item.courseTitle === selectedRunningCourseFilter);
    }
    if (btyFilter !== 'All') {
      list = list.filter((item) => matchesBatteryFilter(item.person.battery, btyFilter));
    }
    if (rosterSearch.trim()) {
      const q = rosterSearch.toLowerCase().trim();
      list = list.filter((item) => {
        const p = item.person;
        return (
          (p.snkNo || '').toLowerCase().includes(q) ||
          (p.name || '').toLowerCase().includes(q) ||
          (p.rk || '').toLowerCase().includes(q) ||
          (p.trade || '').toLowerCase().includes(q) ||
          (p.battery || '').toLowerCase().includes(q) ||
          item.courseTitle.toLowerCase().includes(q) ||
          item.institutionOrDetails.toLowerCase().includes(q) ||
          item.scheduleText.toLowerCase().includes(q) ||
          item.authority.toLowerCase().includes(q) ||
          item.remarks.toLowerCase().includes(q)
        );
      });
    }
    return list;
  }, [currentlyOnCourseList, selectedRunningCourseFilter, btyFilter, rosterSearch]);

  const runningBtyCounts = useMemo(() => {
    const counts: Record<string, number> = {
      All: 0,
      'HQ Bty': 0,
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      EME: 0,
    };
    const base =
      selectedRunningCourseFilter && selectedRunningCourseFilter !== '__all__'
        ? currentlyOnCourseList.filter((i) => i.courseTitle === selectedRunningCourseFilter)
        : currentlyOnCourseList;
    base.forEach((item) => {
      counts.All++;
      const norm = normalizeBattery(item.person.battery);
      if (counts[norm] !== undefined) counts[norm]++;
    });
    return counts;
  }, [currentlyOnCourseList, selectedRunningCourseFilter]);

  const matchingAssignSoldiers = useMemo(() => {
    const q = assignSearchQuery.toLowerCase().trim();
    const eligible = (personnelList || []).filter((p) => {
      if (!p) return false;
      if (p.status === 'Civilian' || p.rk === 'Civilian') return false;
      if (!q) return true;
      return (
        (p.snkNo || '').toLowerCase().includes(q) ||
        (p.name || '').toLowerCase().includes(q) ||
        (p.rk || '').toLowerCase().includes(q) ||
        (p.trade || '').toLowerCase().includes(q) ||
        (p.battery || '').toLowerCase().includes(q)
      );
    });
    return sortBySeniority(eligible, ranksList).slice(0, 10);
  }, [personnelList, assignSearchQuery, ranksList]);

  // Selected Course Definition
  const currentCourseDef: CourseDefinition = useMemo(() => {
    return (
      courseDefinitions.find((c) => c.id === selectedCourseId) ||
      courseDefinitions[0] || {
        id: 'bgc',
        name: 'Basic Gunner Cadre (BGC)',
        bengaliName: 'বেসিক গানার ক্যাডার',
        shortCode: 'BGC',
        category: 'Artillery Specialist',
        defaultDuration: '6 Weeks',
        defaultLocation: '10 Med Regimental Trg Ground',
      }
    );
  }, [courseDefinitions, selectedCourseId]);

  // Unique Result / Grade options for the selected course (counts reflect current battery filter)
  const availableGradeOptions = useMemo(() => {
    const courseRecordsForCourse = syncedCourseRecords.filter((cr) => cr.courseId === selectedCourseId);
    const allGradesSet = new Set<string>();
    const counts = new Map<string, number>();
    let totalMatchingBty = 0;

    courseRecordsForCourse.forEach((cr) => {
      const key = (cr.grade || '').trim() || '__empty__';
      allGradesSet.add(key);
      if (btyFilter === 'All' || matchesBatteryFilter(cr.battery, btyFilter)) {
        totalMatchingBty++;
        counts.set(key, (counts.get(key) || 0) + 1);
      }
    });

    const options = Array.from(allGradesSet)
      .sort((a, b) => {
        if (a === '__empty__') return 1;
        if (b === '__empty__') return -1;
        return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
      })
      .map((value) => ({
        value,
        label: value === '__empty__' ? '(ফাঁকা / নেই)' : value,
        count: counts.get(value) || 0,
      }));

    return { options, totalMatchingBty };
  }, [syncedCourseRecords, selectedCourseId, btyFilter]);

  const filteredGradeOptions = useMemo(() => {
    const q = gradeDropdownSearch.trim().toLowerCase();
    if (!q) return availableGradeOptions.options;
    return availableGradeOptions.options.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q)
    );
  }, [availableGradeOptions.options, gradeDropdownSearch]);

  // Qualified Soldiers list for Selected Course (synced live with main personnel DB)
  const selectedCourseRoster = useMemo(() => {
    let list = syncedCourseRecords.filter((cr) => cr.courseId === selectedCourseId);

    if (btyFilter !== 'All') {
      list = list.filter((cr) => matchesBatteryFilter(cr.battery, btyFilter));
    }

    if (gradeFilter !== 'All') {
      list = list.filter((cr) => {
        const key = (cr.grade || '').trim() || '__empty__';
        return key === gradeFilter;
      });
    }

    if (rosterSearch.trim()) {
      const q = rosterSearch.toLowerCase().trim();
      list = list.filter((cr) => {
        const live = findPerson(cr.snkNo, cr.personnelId);
        const st = (live?.status || '').toLowerCase();
        const cat = (live?.outOfUnitCategory || '').toLowerCase();
        const det = (
          live?.outOfUnitLocation ||
          live?.location ||
          live?.statusDetails ||
          ''
        ).toLowerCase();

        return (
          cr.name.toLowerCase().includes(q) ||
          cr.snkNo.toLowerCase().includes(q) ||
          cr.rk.toLowerCase().includes(q) ||
          cr.grade.toLowerCase().includes(q) ||
          cr.location.toLowerCase().includes(q) ||
          (cr.authority || '').toLowerCase().includes(q) ||
          (cr.remarks || '').toLowerCase().includes(q) ||
          cr.battery.toLowerCase().includes(q) ||
          st.includes(q) ||
          cat.includes(q) ||
          det.includes(q)
        );
      });
    }

    return list;
  }, [syncedCourseRecords, selectedCourseId, btyFilter, gradeFilter, rosterSearch, findPerson]);

  const courseBtyCounts = useMemo(() => {
    const counts: Record<string, number> = {
      All: 0,
      'HQ Bty': 0,
      'P Bty': 0,
      'Q Bty': 0,
      'R Bty': 0,
      EME: 0,
    };
    syncedCourseRecords.forEach((cr) => {
      if (cr.courseId !== selectedCourseId) return;
      counts.All++;
      const normBty = normalizeBattery(cr.battery);
      if (counts[normBty] !== undefined) {
        counts[normBty]++;
      }
    });
    return counts;
  }, [syncedCourseRecords, selectedCourseId]);

  const handlePrintCoursePdf = (explicitBty?: Battery | 'All') => {
    const useCurrentFilter = explicitBty === undefined;
    const effectiveBty = useCurrentFilter ? btyFilter : explicitBty;

    let listToPrint = useCurrentFilter
      ? selectedCourseRoster
      : syncedCourseRecords.filter((cr) => cr.courseId === selectedCourseId);

    if (!useCurrentFilter && effectiveBty !== 'All') {
      listToPrint = listToPrint.filter((cr) => matchesBatteryFilter(cr.battery, effectiveBty));
    }

    setIsPdfMenuOpen(false);

    if (listToPrint.length === 0) {
      showNotification(
        effectiveBty === 'All'
          ? 'এই কোর্সে প্রিন্ট করার মতো কোনো সৈনিক তালিকা নেই।'
          : `${effectiveBty}-তে এই কোর্সের কোনো সৈনিক রেকর্ড নেই।`
      );
      return;
    }

    const items = listToPrint.map((cr) => {
      const live = findPerson(cr.snkNo, cr.personnelId);
      const isRetired =
        !live ||
        (cr.remarks || '').toLowerCase().includes('retired') ||
        (cr.remarks || '').includes('রিটায়ার্ড');
      const currentStatus = live
        ? live.outOfUnitCategory || live.status || 'In Unit'
        : isRetired
        ? 'Retired'
        : 'Out of Roll';
      return {
        snkNo: cr.snkNo,
        rk: cr.rk,
        trade: live?.trade,
        name: cr.name,
        battery: cr.battery,
        currentStatus,
        completionDate: cr.completionDate || '—',
        location: cr.location,
        grade: cr.grade,
        authority: cr.authority,
        remarks: cr.remarks,
      };
    });

    exportCourseRosterToPdf(items, {
      courseName: currentCourseDef.name,
      courseCode: currentCourseDef.shortCode,
      category: currentCourseDef.category,
      duration: currentCourseDef.defaultDuration,
      batteryFilter: effectiveBty,
      searchQuery: useCurrentFilter ? rosterSearch : undefined,
    });

    showNotification(
      `${currentCourseDef.shortCode} (${effectiveBty === 'All' ? 'সব ব্যাটারী' : effectiveBty}) — ${items.length} জনের PDF ডাউনলোড হয়েছে।`
    );
  };

  // Directory type counts (Course vs Cadre)
  const courseTypeCounts = useMemo(() => {
    let course = 0;
    let cadre = 0;
    courseDefinitions.forEach((c) => {
      if (inferCourseType(c, courseTypeOverrides) === 'cadre') cadre++;
      else course++;
    });
    return { course, cadre };
  }, [courseDefinitions, courseTypeOverrides]);

  const handleSwitchDirectoryTab = (tab: CourseOrCadreType | 'running') => {
    setActiveDirectoryTab(tab);
    setRosterSearch('');
    setCourseSearchQuery('');
    setIsPdfMenuOpen(false);
    if (tab === 'running') {
      setSelectedRunningCourseFilter('__all__');
      return;
    }
    const firstInTab = courseDefinitions.find(
      (c) => inferCourseType(c, courseTypeOverrides) === tab
    );
    if (firstInTab) {
      setSelectedCourseId(firstInTab.id);
    }
  };

  // Filtered Course Directory (filtered by active Course/Cadre tab + search query)
  const filteredCourses = useMemo(() => {
    if (activeDirectoryTab === 'running') return [];
    const tabList = courseDefinitions.filter(
      (c) => inferCourseType(c, courseTypeOverrides) === activeDirectoryTab
    );
    if (!courseSearchQuery.trim()) return tabList;
    const q = courseSearchQuery.toLowerCase().trim();
    return tabList.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.bengaliName.toLowerCase().includes(q) ||
        c.shortCode.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q)
    );
  }, [courseDefinitions, courseTypeOverrides, activeDirectoryTab, courseSearchQuery]);

  // Handlers for Currently on Course management
  const handleOpenAssignCourseModal = () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোর্স অ্যাসাইন করা সম্ভব নয়।');
      return;
    }
    setAssignPersonId('');
    setAssignSearchQuery('');
    setIsAssignSearchFocused(false);
    setAssignCourseLocation('');
    setAssignStartDate(new Date().toISOString().slice(0, 10));
    setAssignEndDate('');
    setAssignAuthority('');
    setAssignRemarks('');
    setIsAssignCourseModalOpen(true);
  };

  const handleSaveAssignRunningCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে পরিবর্তন সংরক্ষণ করা যাবে না।');
      return;
    }
    const person = personnelList.find((p) => p.id === assignPersonId);
    if (!person) {
      showNotification('অনুগ্রহ করে একজন সৈনিক/অফিসার নির্বাচন করুন।');
      return;
    }
    if (!assignCourseLocation.trim()) {
      showNotification('অনুগ্রহ করে কোর্স / ক্যাডারের নাম ও স্থান লিখুন।');
      return;
    }
    assignOutOfUnit(person.id, 'Course', {
      location: assignCourseLocation.trim(),
      startDate: assignStartDate || undefined,
      endDate: assignEndDate || undefined,
      authority: assignAuthority.trim() || undefined,
      runningCourseRemarks: assignRemarks.trim() || undefined,
    });
    setIsAssignCourseModalOpen(false);
  };

  const startInlineEditRunningCourse = (item: RunningCourseDisplayItem) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে এন্ট্রি এডিট করা সম্ভব নয়।');
      return;
    }
    const p = item.person;
    setInlineRunningPersonId(p.id);
    const rawLoc = (p.courseName || p.outOfUnitLocation || p.location || '').replace(/^Course\s*[:\-–•]\s*/i, '').trim();
    setInlineRunningLocation(rawLoc || item.courseTitle);
    setInlineRunningStartDate(item.startDate || '');
    setInlineRunningEndDate(item.endDate || '');
    setInlineRunningAuthority(item.authority || '');
    setInlineRunningRemarks(p.runningCourseRemarks || '');
  };

  const saveInlineEditRunningCourse = (person: Personnel) => {
    if (isGuest) return;
    if (!inlineRunningLocation.trim()) {
      showNotification('কোর্সের নাম / স্থান খালি রাখা যাবে না।');
      return;
    }
    assignOutOfUnit(person.id, 'Course', {
      location: inlineRunningLocation.trim(),
      startDate: inlineRunningStartDate || undefined,
      endDate: inlineRunningEndDate || undefined,
      authority: inlineRunningAuthority.trim() || undefined,
      runningCourseRemarks: inlineRunningRemarks.trim() || undefined,
    });
    setInlineRunningPersonId(null);
  };

  const handleReturnFromRunningCourse = (person: Personnel) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে এই পরিবর্তন করা যাবে না।');
      return;
    }
    if (
      window.confirm(
        `${formatRankTradeName(person.rk, person.trade, person.name)}-কে কোর্স থেকে ইউনিটে ফেরত (In Unit) করতে চান?`
      )
    ) {
      cancelOutOfUnit(person.id);
    }
  };

  const handleCompleteRunningCourseToQual = (item: RunningCourseDisplayItem) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোয়ালিফিকেশন যুক্ত করা যাবে না।');
      return;
    }
    const p = item.person;
    const titleLower = item.courseTitle.toLowerCase();
    const matchedDef = courseDefinitions.find(
      (c) =>
        c.name.toLowerCase().includes(titleLower) ||
        c.bengaliName.toLowerCase().includes(titleLower) ||
        c.shortCode.toLowerCase() === titleLower ||
        titleLower.includes(c.shortCode.toLowerCase())
    );
    const targetDef = matchedDef || courseDefinitions[0] || COURSE_DEFINITIONS[0];
    setEditingRecordId(null);
    setFormCourseId(targetDef.id);
    setFormSoldierSnk(p.snkNo);
    setSoldierSearchQuery(`${p.snkNo} — ${formatRankTradeName(p.rk, p.trade, p.name)} (${p.battery})`);
    setIsSoldierSearchFocused(false);
    setFormDate(item.endDate || new Date().toISOString().slice(0, 10));
    setFormLocation(item.institutionOrDetails || item.courseTitle || targetDef.defaultLocation);
    setFormGrade('Qualified (Grade A)');
    setFormAuthority(item.authority || '');
    setFormRemarks(p.runningCourseRemarks || `${item.courseTitle} সম্পন্ন`);
    setIsAddModalOpen(true);
  };

  const handleDownloadRunningPdf = async () => {
    if (runningCourseRoster.length === 0) {
      showNotification('প্রিন্ট করার মতো কোনো চলমান কোর্স সদস্য পাওয়া যায়নি।');
      return;
    }
    await exportRunningCourseRosterToPdf(runningCourseRoster, {
      batteryFilter: btyFilter,
      selectedCourseFilter: selectedRunningCourseFilter,
      searchQuery: rosterSearch,
    });
    showNotification(`বর্তমান চলমান কোর্স (${runningCourseRoster.length} জন) PDF ডাউনলোড হয়েছে।`);
  };

  const handleDownloadRunningExcel = () => {
    if (runningCourseRoster.length === 0) {
      showNotification('এক্সপোর্ট করার মতো কোনো চলমান কোর্স সদস্য পাওয়া যায়নি।');
      return;
    }
    exportRunningCourseRosterToExcel(runningCourseRoster, {
      batteryFilter: btyFilter,
      selectedCourseFilter: selectedRunningCourseFilter,
    });
    showNotification(`বর্তমান চলমান কোর্স (${runningCourseRoster.length} জন) Excel ডাউনলোড হয়েছে।`);
  };

  // Open Add Soldier Qualification Modal
  const handleOpenAddModal = (courseId?: string) => {
    const cId = courseId || selectedCourseId;
    const cDef = courseDefinitions.find((c) => c.id === cId) || courseDefinitions[0] || COURSE_DEFINITIONS[0];
    setEditingRecordId(null);
    setFormCourseId(cId);
    setFormLocation(cDef.defaultLocation);
    setFormGrade('Qualified (Grade A)');
    setFormSoldierSnk(personnelList[0]?.snkNo || '');
    setSoldierSearchQuery('');
    setIsSoldierSearchFocused(false);
    setFormDate(new Date().toISOString().slice(0, 10));
    setFormAuthority('');
    setFormRemarks('');
    setIsAddModalOpen(true);
  };

  // Start Inline Edit for Roster Row (No popup modal)
  const startInlineEditRecord = (record: CourseQualificationRecord) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে এন্ট্রি এডিট করা সম্ভব নয়।');
      return;
    }
    setInlineEditingRecordId(record.id);
    setInlineEditDate(record.completionDate || '');
    setInlineEditLocation(record.location || '');
    setInlineEditGrade(record.grade || 'Qualified (Grade A)');
    setInlineEditRemarks(record.remarks || '');
  };

  const cancelInlineEditRecord = () => {
    setInlineEditingRecordId(null);
  };

  const saveInlineEditRecord = async (record: CourseQualificationRecord) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন সংরক্ষণ করা সম্ভব নয়।');
      return;
    }
    const cleanGrade = inlineEditGrade.trim();
    if (!cleanGrade) {
      showNotification('অনুগ্রহ করে ফলাফল / গ্রেড লিখুন!');
      return;
    }

    const updatedRecord: CourseQualificationRecord = {
      ...record,
      completionDate: inlineEditDate.trim(),
      location: inlineEditLocation.trim() || currentCourseDef.defaultLocation,
      grade: cleanGrade,
      remarks: inlineEditRemarks.trim(),
    };

    setIsSaving(true);
    try {
      const res = await upsertCourseCadreToSupabase(updatedRecord);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`Supabase সংরক্ষণ ব্যর্থ: ${res.error || 'course_cadre টেবিল তৈরি করুন'}`);
        return;
      }
      setCourseRecords((prev) => prev.map((r) => (r.id === record.id ? updatedRecord : r)));
      setInlineEditingRecordId(null);
      showNotification(`${record.name}-এর কোর্স কোয়ালিফিকেশন এন্ট্রি সফলভাবে আপডেট হয়েছে।`);
    } finally {
      setIsSaving(false);
    }
  };

  // Start Inline Edit for Course Directory Name (No popup modal)
  const startInlineEditCourse = (course: CourseDefinition) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন করা সম্ভব নয়।');
      return;
    }
    setInlineEditingCourseId(course.id);
    setInlineCourseName(course.name);
  };

  const cancelInlineEditCourse = () => {
    setInlineEditingCourseId(null);
  };

  const saveInlineEditCourse = async (course: CourseDefinition) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন সংরক্ষণ করা সম্ভব নয়।');
      return;
    }
    const trimmedName = inlineCourseName.trim();
    if (!trimmedName) {
      showNotification('অনুগ্রহ করে কোর্সের নাম প্রদান করুন!');
      return;
    }
    const updatedCourse: CourseDefinition = {
      ...course,
      name: trimmedName,
      bengaliName: course.bengaliName === course.name ? trimmedName : course.bengaliName,
    };
    await upsertCourseDefinitionToSupabase(updatedCourse);
    setCourseDefinitions((prev) =>
      prev.map((c) => (c.id === updatedCourse.id ? updatedCourse : c))
    );
    if (course.name !== updatedCourse.name) {
      await updateCourseCadreNameInSupabase(updatedCourse.id, updatedCourse.name);
      setCourseRecords((prev) =>
        prev.map((cr) =>
          cr.courseId === updatedCourse.id ? { ...cr, courseName: updatedCourse.name } : cr
        )
      );
    }
    setInlineEditingCourseId(null);
    showNotification(`কোর্সের নাম সফলভাবে আপডেট করা হয়েছে: "${updatedCourse.name}"`);
  };

  // Open New Course Modal (or Assign Running Course Modal when on Running tab)
  const handleOpenAddCourse = () => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন করা সম্ভব নয়।');
      return;
    }
    if (activeDirectoryTab === 'running') {
      handleOpenAssignCourseModal();
      return;
    }
    setIsCreatingNewCourse(true);
    setCourseEditForm({
      id: `${activeDirectoryTab === 'cadre' ? 'cadre' : 'course'}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: '',
      bengaliName: '',
      shortCode: '',
      category: 'Artillery Specialist',
      defaultDuration: '4 Weeks',
      defaultLocation: '10 Med Regimental Trg Ground',
      type: activeDirectoryTab,
    });
    setIsCourseEditModalOpen(true);
  };

  // Save Course Definition (Name change or new course)
  const handleSaveCourseDefinition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন সংরক্ষণ করা সম্ভব নয়।');
      return;
    }

    const trimmedName = courseEditForm.name.trim();
    if (!trimmedName) {
      showNotification('অনুগ্রহ করে কোর্স বা ক্যাডারের নাম প্রদান করুন!');
      return;
    }

    const updatedCourse: CourseDefinition = {
      id: courseEditForm.id,
      name: trimmedName,
      bengaliName: courseEditForm.bengaliName.trim() || trimmedName,
      shortCode: courseEditForm.shortCode.trim() || trimmedName.slice(0, 8).toUpperCase(),
      category: courseEditForm.category,
      defaultDuration: courseEditForm.defaultDuration.trim() || '4 Weeks',
      defaultLocation: courseEditForm.defaultLocation.trim() || '10 Med Regimental Trg Ground',
      type: courseEditForm.type,
    };

    const nextTypeMap = {
      ...courseTypeOverrides,
      [updatedCourse.id]: courseEditForm.type,
    };
    setCourseTypeOverrides(nextTypeMap);

    await Promise.all([
      upsertCourseDefinitionToSupabase(updatedCourse),
      saveCourseCadreTypesToSupabase(nextTypeMap),
    ]);

    if (isCreatingNewCourse) {
      setCourseDefinitions((prev) => [...prev, updatedCourse]);
      setActiveDirectoryTab(courseEditForm.type);
      setSelectedCourseId(updatedCourse.id);
      showNotification(`নতুন ${courseEditForm.type === 'cadre' ? 'ক্যাডার' : 'কোর্স'} "${updatedCourse.name}" সফলভাবে যুক্ত করা হয়েছে।`);
    } else {
      const oldCourse = courseDefinitions.find((c) => c.id === updatedCourse.id);
      setCourseDefinitions((prev) =>
        prev.map((c) => (c.id === updatedCourse.id ? updatedCourse : c))
      );

      if (oldCourse && oldCourse.name !== updatedCourse.name) {
        await updateCourseCadreNameInSupabase(updatedCourse.id, updatedCourse.name);
        setCourseRecords((prev) =>
          prev.map((cr) =>
            cr.courseId === updatedCourse.id
              ? { ...cr, courseName: updatedCourse.name }
              : cr
          )
        );
      }
      showNotification(`নাম ও বিবরণ সফলভাবে আপডেট করা হয়েছে: "${updatedCourse.name}"`);
    }

    setIsCourseEditModalOpen(false);
  };

  // Delete Course
  const handleDeleteCourse = async (courseId: string) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে কোর্স মোছা সম্ভব নয়।');
      return;
    }

    const targetCourse = courseDefinitions.find((c) => c.id === courseId);
    if (!targetCourse) return;

    if (courseDefinitions.length <= 1) {
      showNotification('কমপক্ষে একটি কোর্স তালিকায় থাকা আবশ্যক!');
      return;
    }

    const count = courseRecords.filter((cr) => cr.courseId === courseId).length;
    const confirmed = window.confirm(
      `আপনি কি নিশ্চিত যে "${targetCourse.name}" কোর্সটি মুছে ফেলতে চান?` +
        (count > 0 ? `\n\nসতর্কতা: এই কোর্সের অন্তর্ভুক্ত ${count} জন সৈনিকের রেকর্ড রয়েছে, যা Supabase থেকে বাদ পড়বে।` : '')
    );

    if (!confirmed) return;

    await Promise.all([
      deleteCourseDefinitionFromSupabase(courseId),
      deleteCourseCadreByCourseIdFromSupabase(courseId),
    ]);

    setCourseDefinitions((prev) => {
      const nextList = prev.filter((c) => c.id !== courseId);
      if (selectedCourseId === courseId && nextList.length > 0) {
        setSelectedCourseId(nextList[0].id);
      }
      return nextList;
    });

    setCourseRecords((prev) => prev.filter((cr) => cr.courseId !== courseId));
    setIsCourseEditModalOpen(false);
    showNotification(`"${targetCourse.name}" কোর্সটি মুছে ফেলা হয়েছে।`);
  };

  // Reload/Sync Course & Cadre Directory from Supabase + Official Catalog
  const handleResetDefaultCourses = async () => {
    await loadFromSupabase();
    showNotification('কোর্স ও ক্যাডার তালিকা Supabase থেকে রিফ্রেশ করা হয়েছে।');
  };

  // Save Soldier Qualification Record to Supabase `course_cadre`
  const handleSaveQualification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isGuest) {
      showNotification('গেস্ট মোডে কোনো পরিবর্তন সংরক্ষণ করা সম্ভব নয়।');
      return;
    }

    const soldier = personnelList.find(
      (p) => (p.snkNo || '').trim().toLowerCase() === formSoldierSnk.trim().toLowerCase()
    );
    const existingRec = editingRecordId
      ? courseRecords.find((r) => r.id === editingRecordId)
      : undefined;

    if (!soldier && !existingRec) {
      showNotification('অনুগ্রহ করে একজন সঠিক সৈনিক নির্বাচন করুন!');
      return;
    }

    const course =
      courseDefinitions.find((c) => c.id === formCourseId) || courseDefinitions[0] || COURSE_DEFINITIONS[0];

    const newRecord: CourseQualificationRecord = {
      id: editingRecordId || `cq-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      personnelId: soldier?.id || existingRec?.personnelId,
      courseId: course.id,
      courseName: course.name,
      snkNo: soldier?.snkNo || existingRec?.snkNo || formSoldierSnk,
      name: soldier?.name || existingRec?.name || '',
      rk: soldier?.rk || existingRec?.rk || 'Snk',
      battery: (normalizeBattery(soldier?.battery || existingRec?.battery || 'HQ Bty') || 'HQ Bty') as Battery,
      completionDate: formDate,
      location: formLocation || course.defaultLocation,
      grade: formGrade,
      authority: formAuthority || 'Unit Routine Order',
      remarks: formRemarks || '',
    };

    setIsSaving(true);
    try {
      const res = await upsertCourseCadreToSupabase(newRecord);
      if (!res.success) {
        if (res.tableMissing) setTableMissing(true);
        showNotification(`Supabase সংরক্ষণ ব্যর্থ: ${res.error || 'course_cadre টেবিল তৈরি করুন'}`);
        return;
      }
      if (editingRecordId) {
        setCourseRecords((prev) =>
          prev.map((r) => (r.id === editingRecordId ? newRecord : r))
        );
        setSelectedCourseId(course.id);
        setIsAddModalOpen(false);
        setEditingRecordId(null);
        showNotification(
          `${newRecord.name}-এর কোর্স কোয়ালিফিকেশন এন্ট্রি সফলভাবে আপডেট হয়েছে।`
        );
      } else {
        setCourseRecords((prev) => [newRecord, ...prev]);
        setIsAddModalOpen(false);
        showNotification(
          `${newRecord.name}-এর জন্য '${course.shortCode}' কোর্স কোয়ালিফিকেশন Supabase-এ সংরক্ষিত হয়েছে।`
        );
      }
    } finally {
      setIsSaving(false);
    }
  };

  // Delete Record from Supabase `course_cadre`
  const handleDeleteRecord = async (id: string, name: string) => {
    if (isGuest) {
      showNotification('গেস্ট মোডে ডিলিট অনুমোদিত নয়।');
      return;
    }
    const res = await deleteCourseCadreFromSupabase(id);
    if (!res.success) {
      showNotification(`ডিলিট ব্যর্থ: ${res.error || 'Supabase error'}`);
      return;
    }
    setCourseRecords((prev) => prev.filter((r) => r.id !== id));
    showNotification(`${name}-এর কোর্স কোয়ালিফিকেশন রেকর্ড Supabase থেকে মুছে ফেলা হয়েছে।`);
  };

  return (
    <div className="space-y-4 pb-12 animate-fadeIn">
      {/* 1. Header Bar: Minimal, Clean & Distinct */}
      <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 border p-4 rounded-xl shadow-sm ${
        isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-800'
      }`}>
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-500 shrink-0">
            <GraduationCap className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className={`text-lg font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                Course & Cadre Qualification
              </h1>
              <button
                type="button"
                onClick={() => {
                  if (activeDirectoryTab === 'running') {
                    handleSwitchDirectoryTab('cadre');
                  }
                }}
                className={`text-xs font-mono font-bold px-2 py-0.5 rounded border transition-colors cursor-pointer ${
                  isLight ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                }`}
              >
                {totalQualifications} জন কোয়ালিফাইড
              </button>
              <button
                type="button"
                onClick={() => handleSwitchDirectoryTab('running')}
                className={`text-xs font-mono font-bold px-2.5 py-0.5 rounded border inline-flex items-center gap-1.5 transition-all cursor-pointer ${
                  activeDirectoryTab === 'running'
                    ? 'bg-emerald-600 text-white border-emerald-500 shadow-xs'
                    : isLight
                    ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border-emerald-300'
                    : 'bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/30'
                }`}
                title="বর্তমানে যারা কোর্স বা ক্যাডারে আছেন তাদের তালিকা দেখুন"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>{currentlyOnCourseList.length} জন এখন কোর্সে আছে</span>
              </button>
            </div>
            <p className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
              10 Medium Regiment Artillery — রেজিমেন্টাল কোর্স, ক্যাডার, চলমান কোর্স ও বিশেষজ্ঞ যোগ্যতার তালিকা
            </p>
          </div>
        </div>
      </div>

      {tableMissing && (
        <div className={`p-3 rounded-xl border text-xs ${
          isLight ? 'bg-amber-50 border-amber-300 text-amber-900' : 'bg-amber-950/30 border-amber-500/40 text-amber-200'
        }`}>
          Supabase `course_cadre` ডাটাবেজ সংযোগে সমস্যা রয়েছে। অনুগ্রহ করে রিফ্রেশ করুন।
        </div>
      )}

      {/* 2. Main Layout: Two Panels (Course List on Left, Who Did It on Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Panel: Course Directory with Qualified Count on the right */}
        <div className={`lg:col-span-4 border rounded-xl p-3.5 space-y-3 ${
          isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
        }`}>
          <div className={`flex items-center justify-between pb-2 border-b gap-2 ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
            <div className="flex items-center gap-1.5 min-w-0">
              <BookOpen className="w-4 h-4 text-emerald-500 shrink-0" />
              <h2 className={`text-xs font-bold uppercase tracking-wider truncate ${isLight ? 'text-slate-900' : 'text-white'}`}>
                কোর্স ও ক্যাডার তালিকা
              </h2>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleOpenAddCourse}
                className="px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors flex items-center gap-1 cursor-pointer shadow-xs"
                title={activeDirectoryTab === 'running' ? 'কোনো সদস্যকে চলমান কোর্সে পাঠান' : 'নতুন কোর্স বা ক্যাডার তৈরি করুন'}
              >
                <Plus className="w-3 h-3" />
                <span>
                  {activeDirectoryTab === 'running'
                    ? 'কোর্সে পাঠান'
                    : activeDirectoryTab === 'cadre'
                    ? 'নতুন ক্যাডার'
                    : 'নতুন কোর্স'}
                </span>
              </button>
              <button
                type="button"
                onClick={handleResetDefaultCourses}
                className={`p-1 rounded-md text-xs border transition-colors cursor-pointer ${
                  isLight
                    ? 'border-slate-200 text-slate-500 hover:text-slate-800 hover:bg-slate-100'
                    : 'border-slate-800 text-slate-400 hover:text-slate-200 hover:bg-slate-800'
                }`}
                title="Supabase থেকে তালিকা রিফ্রেশ করুন"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Three Toggle Buttons: Course (কোর্স), Cadre (ক্যাডার) & Currently on Course (চলমান) */}
          <div
            className={`grid grid-cols-3 gap-1 p-1 rounded-lg border ${
              isLight ? 'bg-slate-100 border-slate-200' : 'bg-slate-950 border-slate-800'
            }`}
          >
            <button
              type="button"
              onClick={() => handleSwitchDirectoryTab('course')}
              className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                activeDirectoryTab === 'course'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <span>কোর্স</span>
              <span
                className={`text-[10px] font-mono px-1 py-0.5 rounded ${
                  activeDirectoryTab === 'course'
                    ? 'bg-emerald-700/80 text-emerald-50'
                    : isLight
                    ? 'bg-slate-200 text-slate-700'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {courseTypeCounts.course}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchDirectoryTab('cadre')}
              className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                activeDirectoryTab === 'cadre'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
            >
              <span>ক্যাডার</span>
              <span
                className={`text-[10px] font-mono px-1 py-0.5 rounded ${
                  activeDirectoryTab === 'cadre'
                    ? 'bg-emerald-700/80 text-emerald-50'
                    : isLight
                    ? 'bg-slate-200 text-slate-700'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {courseTypeCounts.cadre}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchDirectoryTab('running')}
              className={`px-2 py-1.5 rounded-md text-[11px] font-bold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                activeDirectoryTab === 'running'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : isLight
                  ? 'text-slate-600 hover:text-slate-900 hover:bg-white/80'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900'
              }`}
              title="এখন যারা কোর্সে আছে"
            >
              <span>চলমান</span>
              <span
                className={`text-[10px] font-mono px-1 py-0.5 rounded ${
                  activeDirectoryTab === 'running'
                    ? 'bg-emerald-700/80 text-emerald-50'
                    : isLight
                    ? 'bg-slate-200 text-slate-700'
                    : 'bg-slate-800 text-slate-300'
                }`}
              >
                {currentlyOnCourseList.length}
              </span>
            </button>
          </div>

          {/* Mobile Course Dropdown Selector (< lg) */}
          <div className="lg:hidden relative" ref={mobileCourseDropdownRef}>
            <button
              type="button"
              onClick={() => setIsMobileCourseDropdownOpen((prev) => !prev)}
              className={`w-full p-2.5 rounded-lg border flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                isLight
                  ? 'bg-emerald-50/70 border-emerald-500/60 text-slate-900'
                  : 'bg-slate-950 border-emerald-500/50 text-white'
              }`}
            >
              <div className="min-w-0 flex-1">
                <div
                  className={`text-xs font-bold truncate ${
                    isLight ? 'text-emerald-900' : 'text-emerald-400'
                  }`}
                >
                  {activeDirectoryTab === 'running'
                    ? selectedRunningCourseFilter === '__all__'
                      ? 'সকল চলমান কোর্স / ক্যাডার (এখন কোর্সে আছে)'
                      : selectedRunningCourseFilter
                    : currentCourseDef.name}
                </div>
                <div className={`text-[10px] truncate mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {activeDirectoryTab === 'running'
                    ? 'ইউনিট ডাটাবেস অনুযায়ী বর্তমানে কোর্সে নিয়োজিত'
                    : currentCourseDef.bengaliName}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <span
                  className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded border ${
                    isLight
                      ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                      : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  }`}
                >
                  {activeDirectoryTab === 'running'
                    ? runningCourseRoster.length
                    : courseCounts[currentCourseDef.id] || 0}{' '}
                  জন
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-emerald-500 transition-transform ${isMobileCourseDropdownOpen ? 'rotate-180' : ''}`}
                />
              </div>
            </button>

            {isMobileCourseDropdownOpen && (
              <div
                className={`mt-2 p-2 rounded-xl border shadow-xl space-y-2 ${
                  isLight ? 'bg-white border-slate-200' : 'bg-slate-950 border-slate-800'
                }`}
              >
                <div className="relative">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                  <input
                    type="text"
                    placeholder="কোর্সের নাম বা কোড লিখুন..."
                    value={courseSearchQuery}
                    onChange={(e) => setCourseSearchQuery(e.target.value)}
                    className={`w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 ${
                      isLight
                        ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                        : 'bg-slate-900 border-slate-800 text-slate-200 placeholder-slate-500'
                    }`}
                  />
                </div>

                <div className="space-y-1 max-h-64 overflow-y-auto pr-0.5">
                  {activeDirectoryTab === 'running' ? (
                    <>
                      <div
                        onClick={() => {
                          setSelectedRunningCourseFilter('__all__');
                          setIsMobileCourseDropdownOpen(false);
                        }}
                        className={`p-2 rounded-lg border cursor-pointer flex items-center justify-between gap-2 ${
                          selectedRunningCourseFilter === '__all__'
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-500'
                              : 'bg-slate-800 border-emerald-500/70'
                            : isLight
                            ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                            : 'bg-slate-900/70 border-slate-800 hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="text-xs font-bold truncate">সকল চলমান কোর্স / ক্যাডার</div>
                        <span
                          className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                            selectedRunningCourseFilter === '__all__'
                              ? isLight
                                ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              : isLight
                              ? 'bg-white text-slate-700 border-slate-200'
                              : 'bg-slate-900 text-slate-300 border-slate-800'
                          }`}
                        >
                          {currentlyOnCourseList.length} জন
                        </span>
                      </div>
                      {runningCourseGroups.map((g) => (
                        <div
                          key={g.title}
                          onClick={() => {
                            setSelectedRunningCourseFilter(g.title);
                            setIsMobileCourseDropdownOpen(false);
                          }}
                          className={`p-2 rounded-lg border cursor-pointer flex items-center justify-between gap-2 ${
                            selectedRunningCourseFilter === g.title
                              ? isLight
                                ? 'bg-emerald-50 border-emerald-500'
                                : 'bg-slate-800 border-emerald-500/70'
                              : isLight
                              ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                              : 'bg-slate-900/70 border-slate-800 hover:bg-slate-800/50'
                          }`}
                        >
                          <div className="text-xs font-semibold truncate">{g.title}</div>
                          <span
                            className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                              selectedRunningCourseFilter === g.title
                                ? isLight
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : isLight
                                ? 'bg-white text-slate-700 border-slate-200'
                                : 'bg-slate-900 text-slate-300 border-slate-800'
                            }`}
                          >
                            {g.count} জন
                          </span>
                        </div>
                      ))}
                    </>
                  ) : (
                    filteredCourses.map((c) => {
                    const count = courseCounts[c.id] || 0;
                    const isSelected = selectedCourseId === c.id;

                    if (inlineEditingCourseId === c.id) {
                      return (
                        <div
                          key={c.id}
                          onClick={(e) => e.stopPropagation()}
                          className={`p-2 rounded-lg border flex items-center gap-1.5 ${
                            isLight
                              ? 'bg-amber-50 border-amber-400 shadow-xs'
                              : 'bg-amber-950/40 border-amber-500/70 shadow-xs'
                          }`}
                        >
                          <input
                            type="text"
                            autoFocus
                            value={inlineCourseName}
                            onChange={(e) => setInlineCourseName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveInlineEditCourse(c);
                              if (e.key === 'Escape') cancelInlineEditCourse();
                            }}
                            className={`flex-1 min-w-0 border border-amber-500 rounded px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                              isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                            }`}
                          />
                          <button
                            type="button"
                            onClick={() => saveInlineEditCourse(c)}
                            title="সংরক্ষণ করুন (Enter)"
                            className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              cancelInlineEditCourse();
                              handleDeleteCourse(c.id);
                            }}
                            title="কোর্স মুছুন"
                            className="p-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={cancelInlineEditCourse}
                            title="বাতিল (Esc)"
                            className={`p-1.5 rounded cursor-pointer shrink-0 ${
                              isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={c.id}
                        onClick={() => {
                          setSelectedCourseId(c.id);
                          setRosterSearch('');
                          setIsMobileCourseDropdownOpen(false);
                        }}
                        className={`p-2 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected
                            ? isLight
                              ? 'bg-emerald-50 border-emerald-500'
                              : 'bg-slate-800 border-emerald-500/70'
                            : isLight
                            ? 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                            : 'bg-slate-900/70 border-slate-800 hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div
                            className={`text-xs font-semibold truncate ${
                              isSelected
                                ? isLight
                                  ? 'text-emerald-900 font-bold'
                                  : 'text-emerald-400 font-bold'
                                : isLight
                                ? 'text-slate-900'
                                : 'text-white'
                            }`}
                          >
                            {c.name}
                          </div>
                          <div className={`text-[10px] truncate ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            {c.bengaliName}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-[11px] font-mono font-bold px-1.5 py-0.5 rounded border ${
                              isSelected
                                ? isLight
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : isLight
                                ? 'bg-white text-slate-700 border-slate-200'
                                : 'bg-slate-900 text-slate-300 border-slate-800'
                            }`}
                          >
                            {count} জন
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              startInlineEditCourse(c);
                            }}
                            className={`p-1 rounded cursor-pointer ${
                              isLight ? 'text-slate-500 hover:text-slate-800' : 'text-slate-400 hover:text-white'
                            }`}
                            title="সরাসরি কোর্সের নাম পরিবর্তন করুন"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  }))}
                </div>
              </div>
            )}
          </div>

          {/* Desktop Course List (lg and above) */}
          <div className="hidden lg:block space-y-3">
            {/* Search Courses */}
            <div className="relative">
              <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
              <input
                type="text"
                placeholder={activeDirectoryTab === 'running' ? 'চলমান কোর্সের নাম লিখুন...' : 'কোর্সের নাম বা কোড লিখুন...'}
                value={courseSearchQuery}
                onChange={(e) => setCourseSearchQuery(e.target.value)}
                className={`w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 ${
                  isLight
                    ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                    : 'bg-slate-950 border-slate-800 text-slate-200 placeholder-slate-500'
                }`}
              />
            </div>

            {/* Course Items */}
            <div className="space-y-1.5 max-h-[620px] overflow-y-auto pr-0.5 scrollbar-thin">
              {activeDirectoryTab === 'running' ? (
                <>
                  <div
                    onClick={() => {
                      setSelectedRunningCourseFilter('__all__');
                      setRosterSearch('');
                    }}
                    className={`p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
                      selectedRunningCourseFilter === '__all__'
                        ? isLight
                          ? 'bg-emerald-50 border-emerald-500 shadow-xs'
                          : 'bg-slate-800 border-emerald-500/70 shadow-xs'
                        : isLight
                        ? 'bg-slate-50 border-slate-200 hover:bg-slate-100 hover:border-slate-300'
                        : 'bg-slate-950/60 border-slate-800/80 hover:bg-slate-800/40 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div
                        className={`text-xs font-bold truncate ${
                          selectedRunningCourseFilter === '__all__'
                            ? isLight
                              ? 'text-emerald-900'
                              : 'text-emerald-400'
                            : isLight
                            ? 'text-slate-900'
                            : 'text-white'
                        }`}
                      >
                        সকল চলমান কোর্স / ক্যাডার
                      </div>
                      <div className={`text-[10px] truncate mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        যারা এখন কোর্সে আছে (সকল তালিকা)
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${
                          selectedRunningCourseFilter === '__all__'
                            ? isLight
                              ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : isLight
                            ? 'bg-white text-slate-700 border-slate-200'
                            : 'bg-slate-900 text-slate-300 border-slate-800'
                        }`}
                      >
                        {currentlyOnCourseList.length} জন
                      </span>
                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform ${
                          selectedRunningCourseFilter === '__all__' ? 'text-emerald-500 translate-x-0.5' : isLight ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      />
                    </div>
                  </div>

                  {runningCourseGroups.map((g) => {
                    const isSelected = selectedRunningCourseFilter === g.title;
                    return (
                      <div
                        key={g.title}
                        onClick={() => {
                          setSelectedRunningCourseFilter(g.title);
                          setRosterSearch('');
                        }}
                        className={`p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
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
                          <div
                            className={`text-xs font-semibold truncate ${
                              isSelected
                                ? isLight
                                  ? 'text-emerald-900 font-bold'
                                  : 'text-emerald-400 font-bold'
                                : isLight
                                ? 'text-slate-900'
                                : 'text-white'
                            }`}
                          >
                            {g.title}
                          </div>
                          <div className={`text-[10px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                            চলমান কোর্স / ক্যাডার
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span
                            className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${
                              isSelected
                                ? isLight
                                  ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : isLight
                                ? 'bg-white text-slate-700 border-slate-200'
                                : 'bg-slate-900 text-slate-300 border-slate-800'
                            }`}
                          >
                            {g.count} জন
                          </span>
                          <ChevronRight
                            className={`w-3.5 h-3.5 transition-transform ${
                              isSelected ? 'text-emerald-500 translate-x-0.5' : isLight ? 'text-slate-400' : 'text-slate-600'
                            }`}
                          />
                        </div>
                      </div>
                    );
                  })}
                </>
              ) : (
                filteredCourses.map((c) => {
                const count = courseCounts[c.id] || 0;
                const isSelected = selectedCourseId === c.id;

                if (inlineEditingCourseId === c.id) {
                  return (
                    <div
                      key={c.id}
                      onClick={(e) => e.stopPropagation()}
                      className={`p-2 rounded-lg border flex items-center gap-1.5 ${
                        isLight
                          ? 'bg-amber-50 border-amber-400 shadow-xs'
                          : 'bg-amber-950/40 border-amber-500/70 shadow-xs'
                      }`}
                    >
                      <input
                        type="text"
                        autoFocus
                        value={inlineCourseName}
                        onChange={(e) => setInlineCourseName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') saveInlineEditCourse(c);
                          if (e.key === 'Escape') cancelInlineEditCourse();
                        }}
                        className={`flex-1 min-w-0 border border-amber-500 rounded px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                          isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => saveInlineEditCourse(c)}
                        title="সংরক্ষণ করুন (Enter)"
                        className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer shrink-0"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          cancelInlineEditCourse();
                          handleDeleteCourse(c.id);
                        }}
                        title="কোর্স মুছুন"
                        className="p-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-500 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={cancelInlineEditCourse}
                        title="বাতিল (Esc)"
                        className={`p-1.5 rounded cursor-pointer shrink-0 ${
                          isLight ? 'bg-slate-200 hover:bg-slate-300 text-slate-700' : 'bg-slate-800 hover:bg-slate-700 text-slate-300'
                        }`}
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                }

                return (
                  <div
                    key={c.id}
                    onClick={() => {
                      setSelectedCourseId(c.id);
                      setRosterSearch('');
                    }}
                    className={`group p-2.5 rounded-lg border transition-all cursor-pointer flex items-center justify-between gap-2 ${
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
                      <div className="text-xs font-semibold truncate">
                        <span className={isSelected ? (isLight ? 'text-emerald-900 font-bold' : 'text-emerald-400 font-bold') : (isLight ? 'text-slate-900' : 'text-white')}>
                          {c.name}
                        </span>
                      </div>
                      <div className={`text-[10px] truncate mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                        {c.bengaliName}
                      </div>
                    </div>

                    {/* Right side: Qualified Count and Quick Edit Button */}
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={`text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded border ${
                          isSelected
                            ? isLight
                              ? 'bg-emerald-100 text-emerald-900 border-emerald-300'
                              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                            : isLight
                            ? 'bg-white text-slate-700 border-slate-200'
                            : 'bg-slate-900 text-slate-300 border-slate-800'
                        }`}
                        title="উত্তীর্ণ সৈনিক সংখ্যা"
                      >
                        {count} জন
                      </span>

                      {/* Edit Course Icon Button */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          startInlineEditCourse(c);
                        }}
                        className={`p-1 rounded transition-colors cursor-pointer ${
                          isSelected
                            ? isLight
                              ? 'hover:bg-emerald-200 text-emerald-800'
                              : 'hover:bg-slate-700 text-emerald-300'
                            : isLight
                            ? 'text-slate-400 hover:text-slate-800 hover:bg-slate-200'
                            : 'text-slate-500 hover:text-white hover:bg-slate-800'
                        }`}
                        title="সরাসরি কোর্সের নাম পরিবর্তন করুন"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>

                      <ChevronRight
                        className={`w-3.5 h-3.5 transition-transform ${
                          isSelected ? 'text-emerald-500 translate-x-0.5' : isLight ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      />
                    </div>
                  </div>
                );
              }))}
            </div>
          </div>
        </div>

        {/* Right Panel: Either Currently on Course List OR Selected Qualified Course Roster */}
        <div className={`lg:col-span-8 border rounded-xl p-4 space-y-4 ${
          isLight ? 'bg-white border-slate-200 shadow-sm' : 'bg-slate-900 border-slate-800'
        }`}>
          {activeDirectoryTab === 'running' ? (
            <>
              {/* Header of Currently on Course */}
              <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                      {selectedRunningCourseFilter === '__all__'
                        ? 'যারা এখন কোর্সে আছে (চলমান তালিকা)'
                        : selectedRunningCourseFilter}
                    </h3>
                    <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                      isLight ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    }`}>
                      {runningCourseRoster.length} জন এখন কোর্সে আছে
                    </span>
                    <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                      isLight ? 'bg-slate-100 text-slate-700 border-slate-300' : 'bg-slate-800 text-slate-300 border-slate-700'
                    }`}>
                      Live Unit DB
                    </span>
                  </div>
                  <p className={`text-xs mt-1 ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                    ইউনিটের মূল ডাটাবেস ও প্যারেড স্টেট অনুযায়ী বর্তমানে বিভিন্ন কোর্স/ক্যাডারে নিয়োজিত সদস্যদের সিনিয়রিটি তালিকা
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={handleDownloadRunningPdf}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 shadow-xs cursor-pointer ${
                      isLight
                        ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                    }`}
                  >
                    <Printer className="w-3.5 h-3.5 text-rose-500" />
                    <span>PDF প্রিন্ট</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadRunningExcel}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 shadow-xs cursor-pointer ${
                      isLight
                        ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-300'
                        : 'bg-emerald-950/50 hover:bg-emerald-900/60 text-emerald-300 border-emerald-500/40'
                    }`}
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Excel</span>
                  </button>
                  {!isGuest && (
                    <button
                      type="button"
                      onClick={handleOpenAssignCourseModal}
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>কোর্সে পাঠান</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Filter and Search Bar */}
              <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2.5 rounded-lg border ${
                isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
              }`}>
                <div className="flex items-center gap-1 text-xs flex-wrap">
                  {(['All', 'HQ Bty', 'P Bty', 'Q Bty', 'R Bty', 'EME'] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setBtyFilter(b)}
                      className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer inline-flex items-center gap-1 ${
                        btyFilter === b
                          ? 'bg-emerald-600 text-white font-semibold'
                          : isLight
                          ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                      }`}
                    >
                      <span>{b === 'All' ? 'সব' : b.replace(' Bty', '')}</span>
                      <span className={`text-[10px] font-mono ${btyFilter === b ? 'text-emerald-100' : 'opacity-70'}`}>
                        ({runningBtyCounts[b] || 0})
                      </span>
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                  <input
                    type="text"
                    placeholder="সেনা নং, নাম বা কোর্স খুঁজুন..."
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    className={`pl-8 pr-2.5 py-1 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 w-full sm:w-56 ${
                      isLight
                        ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                        : 'bg-slate-900 border-slate-800 text-slate-200 placeholder-slate-500'
                    }`}
                  />
                </div>
              </div>

              {/* Currently on Course Table */}
              {runningCourseRoster.length === 0 ? (
                <div className="py-12 text-center space-y-2.5">
                  <div className={`w-10 h-10 mx-auto rounded-lg flex items-center justify-center ${
                    isLight ? 'bg-slate-100 text-slate-400' : 'bg-slate-800 text-slate-500'
                  }`}>
                    <Users className="w-5 h-5" />
                  </div>
                  <p className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                    এই ফিল্টারে বর্তমানে কোনো সদস্য কোর্সে নেই।
                  </p>
                  {(btyFilter !== 'All' || rosterSearch.trim() || selectedRunningCourseFilter !== '__all__') && (
                    <button
                      type="button"
                      onClick={() => {
                        setBtyFilter('All');
                        setRosterSearch('');
                        setSelectedRunningCourseFilter('__all__');
                      }}
                      className="px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                    >
                      ফিল্টার রিসেট করুন
                    </button>
                  )}
                </div>
              ) : (
                <div className={`overflow-x-auto rounded-lg border ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className={`border-b text-[11px] uppercase tracking-wider font-mono ${
                        isLight ? 'border-slate-200 bg-slate-100 text-slate-700' : 'border-slate-800 bg-slate-950/70 text-slate-400'
                      }`}>
                        <th className="py-2.5 px-3 w-10 text-center">#</th>
                        <th className="py-2.5 px-3">সেনা নং</th>
                        <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                        <th className="py-2.5 px-3">পদবি, ট্রেড ও নাম</th>
                        <th className="py-2.5 px-3">ব্যাটারী</th>
                        <th className="py-2.5 px-3">চলমান কোর্স / ক্যাডার ও স্থান</th>
                        <th className="py-2.5 px-3">তারিখ / সময়কাল</th>
                        <th className="py-2.5 px-3">অথরিটি</th>
                        <th className="py-2.5 px-3 min-w-[160px]">মন্তব্য (Remarks)</th>
                        <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
                      </tr>
                    </thead>
                    <tbody className={`divide-y ${isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'}`}>
                      {runningCourseRoster.map((item, idx) => {
                        const p = item.person;
                        const isInlineEditing = inlineRunningPersonId === p.id;

                        if (isInlineEditing) {
                          return (
                            <tr
                              key={p.id}
                              className={
                                isLight
                                  ? 'bg-emerald-50 border-y border-emerald-300 shadow-inner'
                                  : 'bg-emerald-950/30 border-y border-emerald-500/60 shadow-inner'
                              }
                            >
                              <td className="py-2 px-3 text-center font-mono text-[11px]">{idx + 1}</td>
                              <td className="py-2 px-3 font-mono font-bold whitespace-nowrap">{p.snkNo}</td>
                              <td className={`py-2 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>{p.batch || '—'}</td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <RankBadge rank={p.rk} trade={p.trade} size="sm" />
                                  <span className="font-semibold">{formatPersonName(p.name)}</span>
                                </div>
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap font-mono">{p.battery}</td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  autoFocus
                                  value={inlineRunningLocation}
                                  onChange={(e) => setInlineRunningLocation(e.target.value)}
                                  placeholder="কোর্স ও প্রতিষ্ঠান"
                                  className={`w-full min-w-[180px] border border-emerald-500 rounded px-2 py-1 text-xs focus:outline-none ${
                                    isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                  }`}
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <div className="flex flex-col gap-1 min-w-[130px]">
                                  <input
                                    type="date"
                                    value={inlineRunningStartDate}
                                    onChange={(e) => setInlineRunningStartDate(e.target.value)}
                                    className={`border border-emerald-500 rounded px-1.5 py-0.5 text-[11px] font-mono ${
                                      isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                    }`}
                                  />
                                  <input
                                    type="date"
                                    value={inlineRunningEndDate}
                                    onChange={(e) => setInlineRunningEndDate(e.target.value)}
                                    className={`border border-emerald-500 rounded px-1.5 py-0.5 text-[11px] font-mono ${
                                      isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                    }`}
                                  />
                                </div>
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={inlineRunningAuthority}
                                  onChange={(e) => setInlineRunningAuthority(e.target.value)}
                                  placeholder="অথরিটি"
                                  className={`w-full min-w-[120px] border border-emerald-500 rounded px-2 py-1 text-[11px] ${
                                    isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                  }`}
                                />
                              </td>
                              <td className="py-1.5 px-2">
                                <input
                                  type="text"
                                  value={inlineRunningRemarks}
                                  onChange={(e) => setInlineRunningRemarks(e.target.value)}
                                  placeholder="মন্তব্য"
                                  className={`w-full min-w-[130px] border border-emerald-500 rounded px-2 py-1 text-[11px] ${
                                    isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                                  }`}
                                />
                              </td>
                              <td className="py-1.5 px-3 text-right whitespace-nowrap">
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => saveInlineEditRunningCourse(p)}
                                    title="সংরক্ষণ করুন"
                                    className="p-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setInlineRunningPersonId(null)}
                                    title="বাতিল"
                                    className={`p-1.5 rounded cursor-pointer ${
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
                            key={p.id}
                            className={`transition-colors ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}`}
                          >
                            <td className="py-2.5 px-3 text-center font-mono text-[11px] text-slate-500">
                              {idx + 1}
                            </td>
                            <td className={`py-2.5 px-3 font-mono font-bold whitespace-nowrap ${isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                              {p.snkNo}
                            </td>
                            <td className={`py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                              {p.batch || '—'}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <div className="flex items-center gap-2">
                                <RankBadge rank={p.rk} trade={p.trade} size="sm" />
                                <button
                                  type="button"
                                  onClick={() => onViewDossier(p)}
                                  className={`font-medium hover:underline cursor-pointer text-left transition-colors ${
                                    isLight ? 'text-slate-900 hover:text-emerald-700' : 'text-white hover:text-emerald-400'
                                  }`}
                                  title="ক্লিক করে ডসিয়ার দেখুন"
                                >
                                  {formatPersonName(p.name)}
                                </button>
                              </div>
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono border ${
                                isLight
                                  ? 'bg-slate-100 text-slate-800 border-slate-300'
                                  : 'bg-slate-800 text-slate-300 border-slate-700'
                              }`}>
                                {p.battery}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className={`font-semibold text-xs ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                {item.courseTitle}
                              </div>
                              {item.institutionOrDetails && (
                                <div className={`flex items-center gap-1 text-[11px] mt-0.5 ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                                  <MapPin className="w-3 h-3 shrink-0" />
                                  <span>{item.institutionOrDetails}</span>
                                </div>
                              )}
                            </td>
                            <td className={`py-2.5 px-3 font-mono whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                              <div className="flex items-center gap-1 text-[11px]">
                                <Calendar className="w-3 h-3 text-emerald-500 shrink-0" />
                                <span>{item.scheduleText || 'চলমান'}</span>
                              </div>
                            </td>
                            <td className={`py-2.5 px-3 text-[11px] max-w-[150px] truncate ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                              {item.authority || '—'}
                            </td>
                            <td className="py-2 px-3">
                              <InlineRemarksCell
                                value={p.runningCourseRemarks || ''}
                                isLight={isLight}
                                readOnly={isGuest}
                                onSave={(val) => {
                                  updatePersonnel(p.id, {
                                    runningCourseRemarks: val || undefined,
                                  });
                                  showNotification('মন্তব্য সফলভাবে সংরক্ষণ করা হয়েছে।');
                                }}
                              />
                            </td>
                            <td className="py-2.5 px-3 text-right whitespace-nowrap">
                              {!isGuest ? (
                                <div className="flex items-center justify-end gap-1">
                                  <button
                                    type="button"
                                    onClick={() => handleCompleteRunningCourseToQual(item)}
                                    className="p-1.5 rounded hover:bg-emerald-500/20 text-emerald-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                    title="সম্পন্ন/উত্তীর্ণ রেকর্ড যুক্ত করুন"
                                  >
                                    <Award className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => startInlineEditRunningCourse(item)}
                                    className="p-1.5 rounded hover:bg-emerald-500/20 text-slate-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                    title="তথ্য এডিট করুন"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleReturnFromRunningCourse(p)}
                                    className="p-1.5 rounded hover:bg-emerald-500/20 text-slate-500 hover:text-emerald-400 transition-colors cursor-pointer"
                                    title="কোর্স শেষে ইউনিটে ফেরত আনুন"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-slate-500 text-xs">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <>
              {/* Header of Selected Course */}
          <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className={`text-base font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
                  {currentCourseDef.name}
                </h3>
                <span className={`text-xs font-mono font-semibold px-2 py-0.5 rounded border ${
                  isLight ? 'bg-emerald-100 text-emerald-900 border-emerald-300' : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                }`}>
                  {selectedCourseRoster.length} জন উত্তীর্ণ / কোয়ালিফাইড
                </span>
                <span className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                  isLight ? 'bg-slate-100 text-slate-700 border-slate-300' : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}>
                  {currentCourseDef.category}
                </span>
              </div>
              <div className={`flex items-center gap-3 text-xs mt-1 flex-wrap ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
                <span>{currentCourseDef.bengaliName}</span>
                <span>·</span>
                <span className="flex items-center gap-1">
                  <MapPin className={`w-3 h-3 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                  <span>{currentCourseDef.defaultLocation}</span>
                </span>
                <span>·</span>
                <span>মেয়াদ: {currentCourseDef.defaultDuration}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {/* PDF Print Menu (Current Filter or Battery-wise) */}
              <div className="relative" ref={pdfMenuRef}>
                <button
                  type="button"
                  onClick={() => setIsPdfMenuOpen((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 shadow-xs cursor-pointer ${
                    isLight
                      ? 'bg-slate-100 hover:bg-slate-200 text-slate-800 border-slate-300'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100 border-slate-700'
                  }`}
                  title="কোর্স তালিকা PDF প্রিন্ট করুন"
                >
                  <Printer className="w-3.5 h-3.5 text-rose-500" />
                  <span>
                    PDF প্রিন্ট{btyFilter !== 'All' ? ` (${btyFilter.replace(' Bty', '')})` : ''}
                  </span>
                  <ChevronDown className={`w-3 h-3 transition-transform ${isPdfMenuOpen ? 'rotate-180' : ''}`} />
                </button>

                {isPdfMenuOpen && (
                  <div
                    className={`absolute right-0 mt-1.5 w-60 rounded-xl border shadow-xl z-40 p-1.5 space-y-1 ${
                      isLight ? 'bg-white border-slate-200' : 'bg-slate-900 border-slate-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => handlePrintCoursePdf()}
                      className={`w-full px-2.5 py-2 rounded-lg text-left text-xs font-semibold flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isLight
                          ? 'bg-rose-50 hover:bg-rose-100 text-rose-900'
                          : 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-200'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <Printer className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        <span className="truncate">
                          বর্তমান তালিকা ({btyFilter === 'All' ? 'সব' : btyFilter.replace(' Bty', '')})
                        </span>
                      </span>
                      <span className="text-[11px] font-mono font-bold shrink-0">
                        {selectedCourseRoster.length} জন
                      </span>
                    </button>

                    <div className={`px-2 pt-1.5 pb-0.5 text-[10px] font-bold uppercase tracking-wider border-t ${
                      isLight ? 'text-slate-500 border-slate-200' : 'text-slate-400 border-slate-800'
                    }`}>
                      ব্যাটারী অনুযায়ী প্রিন্ট করুন
                    </div>

                    {(['All', 'HQ Bty', 'P Bty', 'Q Bty', 'R Bty', 'EME'] as const).map((b) => {
                      const bCount = courseBtyCounts[b] || 0;
                      return (
                        <button
                          key={b}
                          type="button"
                          onClick={() => handlePrintCoursePdf(b)}
                          className={`w-full px-2.5 py-1.5 rounded-lg text-left text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                            btyFilter === b
                              ? isLight
                                ? 'bg-emerald-50 text-emerald-800 font-semibold'
                                : 'bg-emerald-500/15 text-emerald-300 font-semibold'
                              : isLight
                              ? 'hover:bg-slate-100 text-slate-700'
                              : 'hover:bg-slate-800 text-slate-300'
                          }`}
                        >
                          <span>{b === 'All' ? 'সব ব্যাটারী (All)' : b}</span>
                          <span className={`text-[11px] font-mono px-1.5 py-0.5 rounded ${
                            bCount === 0
                              ? isLight ? 'text-slate-400' : 'text-slate-600'
                              : isLight ? 'bg-slate-100 text-slate-700' : 'bg-slate-800 text-slate-300'
                          }`}>
                            {bCount} জন
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleOpenAddModal(selectedCourseId)}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>সৈনিক যুক্ত করুন</span>
              </button>
            </div>
          </div>

          {/* Filter and Search Bar for Roster */}
          <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-2.5 rounded-lg border ${
            isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950 border-slate-800'
          }`}>
            {/* Battery Filter */}
            <div className="flex items-center gap-1 text-xs flex-wrap">
              {(['All', 'HQ Bty', 'P Bty', 'Q Bty', 'R Bty', 'EME'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBtyFilter(b)}
                  className={`px-2 py-1 rounded font-medium transition-colors cursor-pointer ${
                    btyFilter === b
                      ? 'bg-emerald-600 text-white font-semibold'
                      : isLight
                      ? 'text-slate-600 hover:text-slate-900 hover:bg-slate-200/70'
                      : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/70'
                  }`}
                >
                  {b === 'All' ? 'সব' : b.replace(' Bty', '')}
                </button>
              ))}
            </div>

              {/* Roster Search & Active Result Chip */}
              <div className="flex items-center gap-2 flex-wrap">
                {gradeFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setGradeFilter('All')}
                    className={`inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors cursor-pointer ${
                      isLight
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300 hover:bg-emerald-200/80'
                        : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                    }`}
                    title="ফলাফল ফিল্টার সরান"
                  >
                    <Filter className="w-3 h-3" />
                    <span className="max-w-[140px] truncate">
                      {gradeFilter === '__empty__' ? '(ফাঁকা)' : gradeFilter}
                    </span>
                    <X className="w-3 h-3" />
                  </button>
                )}
                <div className="relative">
                  <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
                  <input
                    type="text"
                    placeholder="সেনা নং, নাম বা স্থান খুঁজুন..."
                    value={rosterSearch}
                    onChange={(e) => setRosterSearch(e.target.value)}
                    className={`pl-8 pr-2.5 py-1 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 w-full sm:w-56 ${
                      isLight
                        ? 'bg-white border-slate-200 text-slate-900 placeholder-slate-400'
                        : 'bg-slate-900 border-slate-800 text-slate-200 placeholder-slate-500'
                    }`}
                  />
                </div>
              </div>
          </div>

          {/* Detailed Table */}
          {isLoading ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Supabase `course_cadre` থেকে তথ্য লোড হচ্ছে...
            </div>
          ) : selectedCourseRoster.length === 0 ? (
            <div className="py-12 text-center space-y-2.5">
              <div className={`w-10 h-10 mx-auto rounded-lg flex items-center justify-center ${
                isLight ? 'bg-slate-100 text-slate-400' : 'bg-slate-800 text-slate-500'
              }`}>
                <GraduationCap className="w-5 h-5" />
              </div>
              <p className={`text-xs font-medium ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                {btyFilter !== 'All' || gradeFilter !== 'All' || rosterSearch.trim()
                  ? `${btyFilter !== 'All' ? `${btyFilter}-তে ` : ''}${gradeFilter !== 'All' ? `ফলাফল "${gradeFilter === '__empty__' ? 'ফাঁকা' : gradeFilter}" ` : ''}${rosterSearch.trim() ? `"${rosterSearch.trim()}" অনুযায়ী ` : ''}এই কোর্সের কোনো উত্তীর্ণ সৈনিক পাওয়া যায়নি`
                  : 'Supabase `course_cadre` টেবিলে এই কোর্সের কোনো উত্তীর্ণ সৈনিক তালিকাভুক্ত নেই'}
              </p>
              <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>
                {btyFilter !== 'All' || gradeFilter !== 'All' || rosterSearch.trim()
                  ? `এই কোর্সে মোট ${courseBtyCounts.All || 0} জন তালিকাভুক্ত রয়েছে। ফিল্টার পরিবর্তন করে দেখুন।`
                  : 'উপরে “সৈনিক যুক্ত করুন” বাটনে ক্লিক করে Supabase-এ নতুন কোয়ালিফিকেশন যুক্ত করুন।'}
              </p>
              {(btyFilter !== 'All' || gradeFilter !== 'All' || rosterSearch.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setBtyFilter('All');
                    setGradeFilter('All');
                    setRosterSearch('');
                  }}
                  className="px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white transition-colors cursor-pointer"
                >
                  সব ব্যাটারী / ফিল্টার রিসেট করুন
                </button>
              )}
            </div>
          ) : (
            <div className={`overflow-x-auto rounded-lg border ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className={`border-b text-[11px] uppercase tracking-wider font-mono ${
                    isLight ? 'border-slate-200 bg-slate-100 text-slate-700' : 'border-slate-800 bg-slate-950/70 text-slate-400'
                  }`}>
                    <th className="py-2.5 px-3 w-10 text-center">#</th>
                    <th className="py-2.5 px-3">সেনা নং</th>
                    <th className="py-2.5 px-2 text-center whitespace-nowrap">ব্যাচ নং</th>
                    <th className="py-2.5 px-3">পদবি, ট্রেড ও নাম</th>
                    <th className="py-2.5 px-3">ব্যাটারী</th>
                    <th className="py-2.5 px-3">বর্তমান স্টেটাস</th>
                    <th className="py-2.5 px-3">কবে করেছে (তারিখ)</th>
                    <th className="py-2.5 px-3">কোথায় করেছে (স্থান / প্রতিষ্ঠান)</th>
                    <th className="py-2 px-2.5 whitespace-nowrap">
                      <button
                        ref={gradeDropdownTriggerRef}
                        type="button"
                        onClick={toggleGradeDropdown}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border transition-colors cursor-pointer normal-case tracking-normal font-sans text-[11px] font-bold ${
                          gradeFilter !== 'All'
                            ? isLight
                              ? 'bg-emerald-100 text-emerald-900 border-emerald-400 shadow-xs'
                              : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50 shadow-xs'
                            : isGradeDropdownOpen
                            ? isLight
                              ? 'bg-white text-slate-900 border-emerald-400 shadow-xs'
                              : 'bg-slate-900 text-white border-emerald-500/50 shadow-xs'
                            : isLight
                            ? 'bg-transparent border-transparent text-slate-700 hover:bg-slate-200/80 hover:border-slate-300'
                            : 'bg-transparent border-transparent text-slate-300 hover:bg-slate-800 hover:border-slate-700'
                        }`}
                        title="ফলাফল / গ্রেড অনুযায়ী ফিল্টার করুন"
                      >
                        <span>ফলাফল / গ্রেড</span>
                        {gradeFilter !== 'All' && (
                          <span
                            className={`px-1 py-0.2 rounded text-[10px] font-mono max-w-[70px] truncate ${
                              isLight ? 'bg-emerald-600 text-white' : 'bg-emerald-500/40 text-emerald-100'
                            }`}
                          >
                            {gradeFilter === '__empty__' ? 'ফাঁকা' : gradeFilter}
                          </span>
                        )}
                        <ChevronDown
                          className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                            gradeFilter !== 'All' ? 'text-emerald-600 dark:text-emerald-300' : 'opacity-70'
                          } ${isGradeDropdownOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                    </th>
                    <th className="py-2.5 px-3">মন্তব্য</th>
                    <th className="py-2.5 px-3 text-right">অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody className={`divide-y ${isLight ? 'divide-slate-200 text-slate-800' : 'divide-slate-800/60 text-slate-200'}`}>
                  {selectedCourseRoster.map((item, idx) => {
                    const livePerson = findPerson(item.snkNo, item.personnelId);
                    const isRetired =
                      !livePerson ||
                      (item.remarks || '').toLowerCase().includes('retired') ||
                      (item.remarks || '').includes('রিটায়ার্ড');
                    const person = livePerson || {
                      id: item.id,
                      snkNo: item.snkNo,
                      rk: item.rk,
                      trade: '-',
                      name: item.name,
                      battery: item.battery,
                      status: 'In Unit' as const,
                      phone: '',
                    };
                    const liveLocationDetails = livePerson
                      ? livePerson.outOfUnitLocation ||
                        livePerson.location ||
                        livePerson.leaveAddress ||
                        livePerson.courseName ||
                        livePerson.hospitalName ||
                        livePerson.comdAssignment ||
                        livePerson.statusDetails
                      : undefined;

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
                            {livePerson?.batch || '—'}
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <RankBadge rank={item.rk} trade={person.trade} size="sm" />
                              <span className={`font-medium ${isLight ? 'text-slate-900' : 'text-white'}`}>
                                {formatPersonName(item.name)}
                              </span>
                            </div>
                          </td>
                          <td className="py-2 px-3 whitespace-nowrap">
                            <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono border ${
                              isLight
                                ? 'bg-slate-100 text-slate-800 border-slate-300'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}>
                              {item.battery}
                            </span>
                          </td>
                          <td className="py-2 px-3">
                            {isRetired ? (
                              <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${
                                isLight
                                  ? 'bg-rose-50 text-rose-800 border-rose-300'
                                  : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                              }`}>
                                Retired (রিটায়ার্ড)
                              </span>
                            ) : (
                              <StatusBadge
                                status={person.status}
                                outOfUnitCategory={person.outOfUnitCategory}
                                details={liveLocationDetails}
                                size="sm"
                              />
                            )}
                          </td>
                          <td className="py-1.5 px-2 whitespace-nowrap">
                            <input
                              type="text"
                              autoFocus
                              value={inlineEditDate}
                              onChange={(e) => setInlineEditDate(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEditRecord(item);
                                if (e.key === 'Escape') cancelInlineEditRecord();
                              }}
                              placeholder="তারিখ / সময়কাল"
                              className={`w-full min-w-[125px] border border-amber-500 rounded px-1.5 py-1 text-[11px] font-mono focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={inlineEditLocation}
                              onChange={(e) => setInlineEditLocation(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEditRecord(item);
                                if (e.key === 'Escape') cancelInlineEditRecord();
                              }}
                              placeholder="প্রতিষ্ঠান / স্থান"
                              className={`w-full min-w-[130px] border border-amber-500 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                              }`}
                            />
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              list="course-grade-presets-inline"
                              value={inlineEditGrade}
                              onChange={(e) => setInlineEditGrade(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEditRecord(item);
                                if (e.key === 'Escape') cancelInlineEditRecord();
                              }}
                              placeholder="গ্রেড / ফলাফল"
                              className={`w-full min-w-[110px] border border-amber-500 rounded px-2 py-1 text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
                              }`}
                            />
                            <datalist id="course-grade-presets-inline">
                              <option value="Qualified (Grade A)" />
                              <option value="Distinction" />
                              <option value="1st Class" />
                              <option value="2nd Class" />
                              <option value="Qualified" />
                              <option value="Instructor Grade" />
                              <option value="Pass (পাশ)" />
                              <option value="B+ (বি+)" />
                              <option value="B (বি)" />
                              <option value="A (এ)" />
                            </datalist>
                          </td>
                          <td className="py-1.5 px-2">
                            <input
                              type="text"
                              value={inlineEditRemarks}
                              onChange={(e) => setInlineEditRemarks(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') saveInlineEditRecord(item);
                                if (e.key === 'Escape') cancelInlineEditRecord();
                              }}
                              placeholder="মন্তব্য (e.g. Retired)"
                              className={`w-full min-w-[120px] border border-amber-500 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-amber-400 ${
                                isLight ? 'bg-white text-slate-900' : 'bg-slate-900 text-white'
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
                        className={`transition-colors ${isLight ? 'hover:bg-slate-50' : 'hover:bg-slate-800/40'}`}
                      >
                        <td className={`py-2.5 px-3 text-center font-mono text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-500'}`}>
                          {idx + 1}
                        </td>

                        {/* Army No */}
                        <td className={`py-2.5 px-3 font-mono font-bold whitespace-nowrap ${
                          isRetired
                            ? isLight ? 'text-rose-700' : 'text-rose-400'
                            : isLight ? 'text-emerald-700' : 'text-emerald-400'
                        }`}>
                          {item.snkNo}
                        </td>
                        <td className={`py-2.5 px-2 text-center font-mono text-[11px] whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          {livePerson?.batch || '—'}
                        </td>

                        {/* Rank & Name */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <div className="flex items-center gap-2">
                            <RankBadge rank={item.rk} trade={person.trade} size="sm" />
                            <button
                              type="button"
                              onClick={() => {
                                if (livePerson) {
                                  onViewDossier(livePerson);
                                } else {
                                  showNotification(`${item.name} (${item.snkNo}) বর্তমান ইউনিট নমিনাল রোলে নেই — Retired / অবসরপ্রাপ্ত।`);
                                }
                              }}
                              className={`font-medium hover:underline cursor-pointer text-left transition-colors ${
                                isLight ? 'text-slate-900 hover:text-emerald-700' : 'text-white hover:text-emerald-400'
                              }`}
                              title={livePerson ? 'ক্লিক করে ডসিয়ার দেখুন' : 'রিটায়ার্ড / বর্তমান নমিনালে নেই'}
                            >
                              {formatPersonName(item.name)}
                            </button>
                          </div>
                        </td>

                        {/* Battery */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`inline-block px-2 py-0.5 rounded text-[11px] font-mono border ${
                            isLight
                              ? 'bg-slate-100 text-slate-800 border-slate-300'
                              : 'bg-slate-800 text-slate-300 border-slate-700'
                          }`}>
                            {item.battery}
                          </span>
                        </td>

                        {/* Live Status or Retired Badge */}
                        <td className="py-2.5 px-3">
                          {isRetired ? (
                            <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border whitespace-nowrap ${
                              isLight
                                ? 'bg-rose-50 text-rose-800 border-rose-300'
                                : 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            }`}>
                              Retired (রিটায়ার্ড)
                            </span>
                          ) : (
                            <StatusBadge
                              status={person.status}
                              outOfUnitCategory={person.outOfUnitCategory}
                              details={liveLocationDetails}
                              size="sm"
                            />
                          )}
                        </td>

                        {/* Completion Date */}
                        <td className={`py-2.5 px-3 font-mono whitespace-nowrap ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          <div className="flex items-center gap-1 text-[11px]">
                            <Calendar className="w-3 h-3 text-emerald-500 shrink-0" />
                            <span>{item.completionDate || '—'}</span>
                          </div>
                        </td>

                        {/* Location / Institution */}
                        <td className={`py-2.5 px-3 ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                          <div className="flex items-center gap-1 text-[11px]">
                            <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                            <span className="truncate max-w-[180px]" title={item.location}>
                              {item.location || '—'}
                            </span>
                          </div>
                        </td>

                        {/* Result / Grade */}
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${
                            isLight
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          }`}>
                            <Award className="w-3 h-3 text-emerald-500" />
                            <span>{item.grade}</span>
                          </span>
                        </td>

                        {/* Remarks */}
                        <td className="py-2 px-3">
                          <InlineRemarksCell
                            value={item.remarks || ''}
                            isLight={isLight}
                            readOnly={isGuest}
                            onSave={async (val) => {
                              const updatedRecord: CourseQualificationRecord = {
                                ...item,
                                remarks: val,
                              };
                              const res = await upsertCourseCadreToSupabase(updatedRecord);
                              if (!res.success) {
                                if (res.tableMissing) setTableMissing(true);
                                showNotification(`Supabase সংরক্ষণ ব্যর্থ: ${res.error || 'course_cadre টেবিল তৈরি করুন'}`);
                                return;
                              }
                              setCourseRecords((prev) => prev.map((r) => (r.id === item.id ? updatedRecord : r)));
                              showNotification('মন্তব্য সফলভাবে সংরক্ষণ করা হয়েছে।');
                            }}
                          />
                        </td>

                        {/* Action buttons */}
                        <td className="py-2.5 px-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            {!isGuest ? (
                              <>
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
                                  onClick={() => handleDeleteRecord(item.id, item.name)}
                                  className="p-1.5 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                                  title="কোয়ালিফিকেশন মুছে ফেলুন"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <span className="text-slate-600 text-xs">—</span>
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
            </>
          )}
        </div>
      </div>

      {/* 3. Add Course Qualification Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="relative w-full max-w-md max-h-[90vh] overflow-y-auto bg-slate-900 border border-slate-800 rounded-xl shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-emerald-400" />
                <span>{editingRecordId ? 'কোর্স কোয়ালিফিকেশন এন্ট্রি এডিট করুন' : 'নতুন কোর্স কোয়ালিফিকেশন এন্ট্রি'}</span>
              </h3>
              <button
                onClick={() => {
                  setIsAddModalOpen(false);
                  setEditingRecordId(null);
                }}
                className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveQualification} className="space-y-3 text-xs">
              {/* Select Course */}
              <div>
                <label className="block text-slate-300 font-medium mb-1">কোর্স / ক্যাডার</label>
                <select
                  value={formCourseId}
                  onChange={(e) => {
                    const cId = e.target.value;
                    setFormCourseId(cId);
                    const cDef = courseDefinitions.find((c) => c.id === cId);
                    if (cDef) {
                      setFormLocation(cDef.defaultLocation);
                    }
                  }}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white focus:outline-none focus:border-emerald-500"
                  required
                >
                  {courseDefinitions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.bengaliName})
                    </option>
                  ))}
                </select>
              </div>

              {/* Select Soldier with Instant Search */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-slate-300 font-semibold flex items-center gap-1.5">
                    <span>সৈনিক নির্বাচন (সার্চ করুন)</span>
                    <span className="text-emerald-400 font-mono text-[11px]">*</span>
                  </label>
                  <span className="text-[11px] text-slate-400">
                    সেনা নং বা নাম লিখুন
                  </span>
                </div>

                {/* Instant Search Input */}
                <div className="relative">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={soldierSearchQuery}
                      onChange={(e) => {
                        setSoldierSearchQuery(e.target.value);
                        setIsSoldierSearchFocused(true);
                      }}
                      onFocus={() => setIsSoldierSearchFocused(true)}
                      placeholder="সেনা নং (যেমন 1243723), পদবি বা নাম লিখুন..."
                      className="w-full pl-8 pr-8 py-2 text-xs rounded-lg border bg-slate-950 border-slate-800 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500 shadow-inner"
                    />
                    {soldierSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSoldierSearchQuery('');
                        }}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                        title="ক্লিয়ার করুন"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Dropdown Suggestions List */}
                  {isSoldierSearchFocused && soldierSearchQuery.trim().length > 0 && (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-slate-900 border border-slate-700 divide-y divide-slate-800 rounded-xl z-30 max-h-56 overflow-y-auto shadow-2xl">
                      {matchingSoldiers.length > 0 ? (
                        matchingSoldiers.map((p) => {
                          const isSelected = p.snkNo.trim().toLowerCase() === formSoldierSnk.trim().toLowerCase();
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => {
                                setFormSoldierSnk(p.snkNo);
                                setSoldierSearchQuery(`${p.snkNo} — ${formatRankTradeName(p.rk, p.trade, p.name)} (${p.battery})`);
                                setIsSoldierSearchFocused(false);
                              }}
                              className={`w-full p-2.5 text-left text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected ? 'bg-emerald-950/60 text-emerald-200' : 'hover:bg-slate-800 text-slate-200'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="font-mono font-bold text-amber-400 shrink-0">{p.snkNo}</span>
                                <RankBadge rank={p.rk} trade={p.trade} size="sm" />
                                <span className="font-semibold text-white truncate">{p.name}</span>
                                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded border bg-slate-950 border-slate-800 text-slate-400 shrink-0">
                                  {p.battery}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      ) : (
                        <div className="p-3 text-center text-xs text-slate-400">
                          &ldquo;{soldierSearchQuery}&rdquo; দিয়ে কোনো সৈনিক পাওয়া যায়নি
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Collapsible Full Roster Select Fallback */}
                <div className="mt-2">
                  <details className="text-[11px] text-slate-400">
                    <summary className="cursor-pointer hover:text-slate-300 transition-colors select-none">
                      বা ড্রপডাউন তালিকা থেকে বেছে নিন ({personnelList.length} জন)
                    </summary>
                    <div className="mt-1.5">
                      <select
                        value={formSoldierSnk}
                        onChange={(e) => setFormSoldierSnk(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-xs text-white focus:outline-none focus:border-emerald-500"
                      >
                        {personnelList.map((p) => (
                          <option key={p.id} value={p.snkNo}>
                            {p.snkNo} — {formatRankTradeName(p.rk, p.trade, p.name)} ({p.battery})
                          </option>
                        ))}
                      </select>
                    </div>
                  </details>
                </div>
              </div>

              {/* Completion Date */}
              <div>
                <label className="block text-slate-300 font-medium mb-1">কবে করেছে (তারিখ / সাল)</label>
                <input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              {/* Location / Institute */}
              <div>
                <label className="block text-slate-300 font-medium mb-1">
                  কোথায় করেছে (প্রতিষ্ঠান / স্থান)
                </label>
                <input
                  type="text"
                  value={formLocation}
                  onChange={(e) => setFormLocation(e.target.value)}
                  placeholder="e.g. AC&S Halishahar / SI&T / 10 Med Ground..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              {/* Grade */}
              <div>
                <label className="block text-slate-300 font-medium mb-1">ফলাফল / গ্রেড</label>
                <input
                  type="text"
                  value={formGrade}
                  onChange={(e) => setFormGrade(e.target.value)}
                  placeholder="e.g. Distinction (Grade A), 1st Class, Qualified..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white focus:outline-none focus:border-emerald-500"
                  required
                />
              </div>

              {/* Authority */}
              <div>
                <label className="block text-slate-300 font-medium mb-1">আদেশ / অথরিটি (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={formAuthority}
                  onChange={(e) => setFormAuthority(e.target.value)}
                  placeholder="e.g. AC&S Trg Order 42/25..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Remarks */}
              <div>
                <label className="block text-slate-300 font-medium mb-1">মন্তব্য (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={formRemarks}
                  onChange={(e) => setFormRemarks(e.target.value)}
                  placeholder="মন্তব্য..."
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2 text-white focus:outline-none focus:border-emerald-500"
                />
              </div>

              {/* Actions */}
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setIsAddModalOpen(false);
                    setEditingRecordId(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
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
                    : editingRecordId
                    ? 'পরিবর্তন সংরক্ষণ করুন'
                    : 'সংরক্ষণ করুন'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 4. Course Edit & Creation Modal */}
      {isCourseEditModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-fadeIn">
          <div className="relative w-full max-w-lg bg-slate-900 border border-slate-800 rounded-xl shadow-2xl p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  {isCreatingNewCourse ? <Plus className="w-4 h-4" /> : <Edit3 className="w-4 h-4" />}
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white">
                    {isCreatingNewCourse ? 'নতুন কোর্স যুক্ত করুন' : 'কোর্সের নাম পরিবর্তন করুন'}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {isCreatingNewCourse
                      ? 'শুধুমাত্র কোর্সের নাম লিখে যুক্ত করুন'
                      : 'কোর্সের নাম পরিবর্তন করলে সম্পন্ন করা সকল সৈনিকের ডাটাতেও আপডেট হবে'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCourseEditModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCourseDefinition} className="space-y-4 text-xs">
              {/* Type Selection (Course vs Cadre) */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  তালিকার ধরন (Category Type)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCourseEditForm({ ...courseEditForm, type: 'course' })}
                    className={`py-2 px-3 rounded-lg border font-bold text-xs cursor-pointer transition-colors ${
                      courseEditForm.type === 'course'
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    কোর্স (Course)
                  </button>
                  <button
                    type="button"
                    onClick={() => setCourseEditForm({ ...courseEditForm, type: 'cadre' })}
                    className={`py-2 px-3 rounded-lg border font-bold text-xs cursor-pointer transition-colors ${
                      courseEditForm.type === 'cadre'
                        ? 'bg-emerald-600 border-emerald-500 text-white'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    ক্যাডার (Cadre)
                  </button>
                </div>
              </div>

              {/* Course / Cadre Name */}
              <div>
                <label className="block text-slate-300 font-semibold mb-1.5">
                  {courseEditForm.type === 'cadre' ? 'ক্যাডারের নাম (Cadre Name)' : 'কোর্সের নাম (Course Name)'}{' '}
                  <span className="text-rose-400">*</span>
                </label>
                <input
                  type="text"
                  value={courseEditForm.name}
                  onChange={(e) => setCourseEditForm({ ...courseEditForm, name: e.target.value })}
                  placeholder={
                    courseEditForm.type === 'cadre'
                      ? 'e.g. Kote & Mag Cdr / MG Cadre'
                      : 'e.g. Army Cdo Course / JNGSC'
                  }
                  className="w-full bg-slate-950 border border-slate-800 rounded-lg p-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-500"
                  required
                  autoFocus
                />
              </div>

              {/* Action Buttons */}
              <div className="pt-3 border-t border-slate-800 flex items-center justify-between gap-2">
                {!isCreatingNewCourse ? (
                  <button
                    type="button"
                    onClick={() => handleDeleteCourse(courseEditForm.id)}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>মুছে ফেলুন</span>
                  </button>
                ) : <div />}

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setIsCourseEditModalOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer transition-colors"
                  >
                    বাতিল
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer shadow-sm transition-colors inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>
                      {isCreatingNewCourse
                        ? courseEditForm.type === 'cadre'
                          ? 'ক্যাডার তৈরি করুন'
                          : 'কোর্স তৈরি করুন'
                        : 'পরিবর্তন সংরক্ষণ করুন'}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Assign Personnel to Currently Running Course Modal */}
      {isAssignCourseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className={`relative w-full max-w-md max-h-[90vh] overflow-y-auto border rounded-xl shadow-2xl p-5 space-y-4 ${
            isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-800 text-white'
          }`}>
            <div className={`flex items-center justify-between pb-3 border-b ${isLight ? 'border-slate-200' : 'border-slate-800'}`}>
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-500" />
                <span>সদস্যকে চলমান কোর্সে যুক্ত করুন</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsAssignCourseModalOpen(false)}
                className={`p-1 rounded cursor-pointer ${isLight ? 'text-slate-500 hover:bg-slate-100' : 'text-slate-400 hover:bg-slate-800'}`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveAssignRunningCourse} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold mb-1">সদস্য নির্বাচন করুন (সার্চ) *</label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={assignSearchQuery}
                    onChange={(e) => {
                      setAssignSearchQuery(e.target.value);
                      setIsAssignSearchFocused(true);
                    }}
                    onFocus={() => setIsAssignSearchFocused(true)}
                    placeholder="সেনা নং, পদবি বা নাম লিখুন..."
                    className={`w-full pl-8 pr-8 py-2 rounded-lg border focus:outline-none focus:border-emerald-500 ${
                      isLight
                        ? 'bg-slate-50 border-slate-300 text-slate-900'
                        : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                  {assignSearchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setAssignSearchQuery('');
                        setAssignPersonId('');
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {isAssignSearchFocused && (
                    <div className={`absolute left-0 right-0 top-full mt-1 border divide-y rounded-xl z-30 max-h-52 overflow-y-auto shadow-2xl ${
                      isLight ? 'bg-white border-slate-200 divide-slate-100' : 'bg-slate-900 border-slate-700 divide-slate-800'
                    }`}>
                      {matchingAssignSoldiers.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => {
                            setAssignPersonId(p.id);
                            setAssignSearchQuery(`${p.snkNo} — ${formatRankTradeName(p.rk, p.trade, p.name)} (${p.battery})`);
                            setIsAssignSearchFocused(false);
                          }}
                          className={`w-full p-2 text-left text-xs flex items-center justify-between gap-2 cursor-pointer ${
                            isLight ? 'hover:bg-emerald-50' : 'hover:bg-slate-800'
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-emerald-500 shrink-0">{p.snkNo}</span>
                            <span className="truncate font-medium">{formatRankTradeName(p.rk, p.trade, p.name)}</span>
                          </div>
                          <span className="text-[10px] font-mono opacity-75 shrink-0">{p.battery}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">কোর্স / ক্যাডারের নাম ও প্রতিষ্ঠান *</label>
                <input
                  type="text"
                  list="running-course-name-suggestions"
                  value={assignCourseLocation}
                  onChange={(e) => setAssignCourseLocation(e.target.value)}
                  placeholder="যেমন: JNGSC (AC&S, Halishahar) বা বিটিটি (ডিএমটি)"
                  className={`w-full rounded-lg p-2 border focus:outline-none focus:border-emerald-500 ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                  required
                />
                <datalist id="running-course-name-suggestions">
                  {courseDefinitions.map((c) => (
                    <option key={c.id} value={`${c.name} (${c.defaultLocation})`} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-semibold mb-1">শুরুর তারিখ</label>
                  <input
                    type="date"
                    value={assignStartDate}
                    onChange={(e) => setAssignStartDate(e.target.value)}
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-emerald-500 ${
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
                    className={`w-full rounded-lg p-2 border focus:outline-none focus:border-emerald-500 ${
                      isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold mb-1">অথরিটি / আদেশ (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={assignAuthority}
                  onChange={(e) => setAssignAuthority(e.target.value)}
                  placeholder="e.g. AHQ Trg Letter / Unit Part II Order"
                  className={`w-full rounded-lg p-2 border focus:outline-none focus:border-emerald-500 ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                />
              </div>

              <div>
                <label className="block font-semibold mb-1">মন্তব্য (ঐচ্ছিক)</label>
                <input
                  type="text"
                  value={assignRemarks}
                  onChange={(e) => setAssignRemarks(e.target.value)}
                  placeholder="মন্তব্য লিখুন..."
                  className={`w-full rounded-lg p-2 border focus:outline-none focus:border-emerald-500 ${
                    isLight ? 'bg-slate-50 border-slate-300 text-slate-900' : 'bg-slate-950 border-slate-800 text-white'
                  }`}
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAssignCourseModalOpen(false)}
                  className={`px-3 py-1.5 rounded-lg cursor-pointer ${
                    isLight ? 'bg-slate-200 text-slate-700 hover:bg-slate-300' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold cursor-pointer shadow-sm"
                >
                  কোর্সে যুক্ত করুন
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Searchable Result / Grade Column Filter Dropdown (rendered fixed to avoid table scroll clipping) */}
      {isGradeDropdownOpen && gradeDropdownPos && (
        <div
          ref={gradeDropdownMenuRef}
          style={{ top: gradeDropdownPos.top, left: gradeDropdownPos.left }}
          className={`fixed z-50 w-[236px] rounded-xl border shadow-2xl p-2 space-y-1.5 ${
            isLight ? 'bg-white border-slate-200 text-slate-900' : 'bg-slate-900 border-slate-700 text-slate-100'
          }`}
        >
          <div className="relative">
            <Search className={`w-3.5 h-3.5 absolute left-2 top-1/2 -translate-y-1/2 ${isLight ? 'text-slate-400' : 'text-slate-500'}`} />
            <input
              type="text"
              autoFocus
              value={gradeDropdownSearch}
              onChange={(e) => setGradeDropdownSearch(e.target.value)}
              placeholder="ফলাফল খুঁজুন (A, B+, B...)"
              className={`w-full pl-7 pr-6 py-1.5 text-xs rounded-lg border focus:outline-none focus:border-emerald-500 ${
                isLight
                  ? 'bg-slate-50 border-slate-200 text-slate-900 placeholder-slate-400'
                  : 'bg-slate-950 border-slate-700 text-slate-100 placeholder-slate-500'
              }`}
            />
            {gradeDropdownSearch && (
              <button
                type="button"
                onClick={() => setGradeDropdownSearch('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto space-y-0.5 pr-0.5">
            {!gradeDropdownSearch.trim() && (
              <button
                type="button"
                onClick={() => {
                  setGradeFilter('All');
                  setIsGradeDropdownOpen(false);
                  setGradeDropdownSearch('');
                }}
                className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                  gradeFilter === 'All'
                    ? isLight
                      ? 'bg-emerald-50 text-emerald-900 font-bold'
                      : 'bg-emerald-500/20 text-emerald-300 font-bold'
                    : isLight
                    ? 'hover:bg-slate-100 text-slate-700'
                    : 'hover:bg-slate-800 text-slate-200'
                }`}
              >
                <span className="flex items-center gap-1.5 truncate">
                  {gradeFilter === 'All' && <Check className="w-3 h-3 text-emerald-500 shrink-0" />}
                  <span>সব ফলাফল (All)</span>
                </span>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                    isLight ? 'bg-slate-100 text-slate-700' : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {availableGradeOptions.totalMatchingBty}
                </span>
              </button>
            )}

            {filteredGradeOptions.length === 0 ? (
              <div className={`py-3 text-center text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                কোনো ফলাফল পাওয়া যায়নি
              </div>
            ) : (
              filteredGradeOptions.map((opt) => {
                const isSelected = gradeFilter === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      setGradeFilter(opt.value);
                      setIsGradeDropdownOpen(false);
                      setGradeDropdownSearch('');
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-xs flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected
                        ? isLight
                          ? 'bg-emerald-50 text-emerald-900 font-bold'
                          : 'bg-emerald-500/20 text-emerald-300 font-bold'
                        : isLight
                        ? 'hover:bg-slate-100 text-slate-800'
                        : 'hover:bg-slate-800 text-slate-200'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      {isSelected && <Check className="w-3 h-3 text-emerald-500 shrink-0" />}
                      <span className="truncate">{opt.label}</span>
                    </span>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                        isSelected
                          ? isLight
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-emerald-500/30 text-emerald-200'
                          : isLight
                          ? 'bg-slate-100 text-slate-700'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {opt.count}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

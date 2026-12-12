import { Battery, Personnel, isNCERank, isNCURank, isOfficerRank, matchesBatteryFilter, normalizeBattery } from '../types';

export type RetBatteryKey = 'P Bty' | 'Q Bty' | 'R Bty' | 'HQ Bty' | 'EME';

export const RET_BATTERY_ORDER: RetBatteryKey[] = ['P Bty', 'Q Bty', 'R Bty', 'HQ Bty', 'EME'];

export interface RetBatteryRow {
  battery: RetBatteryKey;
  posted: number;
  atts: number;
  msn: number;
  nceU: number;
  over45: number;
  offr: number;
  passed: number;
  failed: number;
  rmk: string;
}

export interface RetComputedBatteryRow extends RetBatteryRow {
  totalOut: number;
  present: number;
  atnd: number;
  notAtnd: number;
}

export interface RetNonAttendedEntry {
  id: string;
  serialOrder: number;
  personnelId?: string;
  snkNo?: string;
  rankTradeBn: string;
  nameBn: string;
  battery: RetBatteryKey;
  locationBn: string;
  remarksBn: string;
  isBold?: boolean;
}

export type RetMatrixColumnKey =
  | 'posted'
  | 'atts'
  | 'msn'
  | 'nceU'
  | 'over45'
  | 'offr'
  | 'totalOut'
  | 'present'
  | 'atnd'
  | 'notAtnd'
  | 'passed'
  | 'failed';

export interface RetMatrixColumnMeta {
  key: RetMatrixColumnKey;
  shortLabel: string;
  banglaTitle: string;
  description: string;
  accentColor: 'slate' | 'amber' | 'cyan' | 'indigo' | 'emerald' | 'rose';
}

export const RET_MATRIX_COLUMN_META: Record<RetMatrixColumnKey, RetMatrixColumnMeta> = {
  posted: {
    key: 'posted',
    shortLabel: 'POSTED',
    banglaTitle: 'পোস্টেড জনবলের নমিনাল তালিকা',
    description: 'ইউনিটে মোট পোস্টেড সামরিক সদস্য (সিভিলিয়ান ও ইআরই ব্যতীত)',
    accentColor: 'slate',
  },
  atts: {
    key: 'atts',
    shortLabel: 'ATTS',
    banglaTitle: 'সংযুক্ত (ATTS) সদস্যদের নমিনাল তালিকা',
    description: 'অন্যত্র সংযুক্ত (Attached Out) অবস্থায় থাকা সদস্যবৃন্দ',
    accentColor: 'amber',
  },
  msn: {
    key: 'msn',
    shortLabel: 'MSN',
    banglaTitle: 'মিশন (MSN) সদস্যদের নমিনাল তালিকা',
    description: 'জাতিসংঘ / বৈদেশিক মিশনে নিয়োজিত সদস্যবৃন্দ',
    accentColor: 'amber',
  },
  nceU: {
    key: 'nceU',
    shortLabel: 'NCE/U',
    banglaTitle: 'এনসি(ই) ও এনসি(ইউ) নমিনাল তালিকা',
    description: 'অ-যোদ্ধা (Non-Combatant Enrolled / Unenrolled) সদস্যবৃন্দ',
    accentColor: 'amber',
  },
  over45: {
    key: 'over45',
    shortLabel: '45-OVER',
    banglaTitle: '৪৫+ বয়সোর্ধ্ব (45-OVER) নমিনাল তালিকা',
    description: '৪৫ বছরের ঊর্ধ্বে বয়সসীমা অতিক্রান্ত সদস্যবৃন্দ',
    accentColor: 'amber',
  },
  offr: {
    key: 'offr',
    shortLabel: 'OFFR',
    banglaTitle: 'অফিসার (OFFR) নমিনাল তালিকা',
    description: 'কমিশন্ড অফিসারবৃন্দ',
    accentColor: 'indigo',
  },
  totalOut: {
    key: 'totalOut',
    shortLabel: 'TOTAL OUT',
    banglaTitle: 'মোট আউট (TOTAL OUT) নমিনাল তালিকা',
    description: 'ATTS + MSN + NCE/U + 45-OVER + OFFR অন্তর্ভুক্ত সকল সদস্য',
    accentColor: 'slate',
  },
  present: {
    key: 'present',
    shortLabel: 'PRESENT',
    banglaTitle: 'উপস্থিত যোগ্য (PRESENT) নমিনাল তালিকা',
    description: 'POSTED থেকে TOTAL OUT বাদে RET-এর জন্য প্রাপ্য সদস্যবৃন্দ',
    accentColor: 'cyan',
  },
  atnd: {
    key: 'atnd',
    shortLabel: 'ATND',
    banglaTitle: 'অংশগ্রহণকারী (ATND) নমিনাল তালিকা',
    description: 'RET পরীক্ষায় অংশগ্রহণকারী সকল সদস্য (PASSED + FAILED)',
    accentColor: 'indigo',
  },
  notAtnd: {
    key: 'notAtnd',
    shortLabel: 'NOT ATND',
    banglaTitle: 'আরইটি অংশগ্রহণ না করা পার্টির নামীয় তালিকা',
    description: 'RET পরীক্ষায় অংশগ্রহণ না করা সদস্যদের তালিকা',
    accentColor: 'amber',
  },
  passed: {
    key: 'passed',
    shortLabel: 'PASSED',
    banglaTitle: 'উত্তীর্ণ (PASSED) সদস্যদের নমিনাল তালিকা',
    description: 'RET পরীক্ষায় উত্তীর্ণ (Pass) সদস্যবৃন্দ',
    accentColor: 'emerald',
  },
  failed: {
    key: 'failed',
    shortLabel: 'FAILED',
    banglaTitle: 'অনুত্তীর্ণ (FAILED) সদস্যদের নমিনাল তালিকা',
    description: 'RET পরীক্ষায় অনুত্তীর্ণ (Fail) সদস্যবৃন্দ',
    accentColor: 'rose',
  },
};

export interface RetYearStateSnapshot {
  year: string;
  date: string; // YYYY-MM-DD
  rows: RetBatteryRow[];
  nonAttended: RetNonAttendedEntry[];
  over45SnkNos?: string[];
  failedSnkNos?: string[];
  updatedAt?: string;
}

export const computeRetRow = (row: RetBatteryRow): RetComputedBatteryRow => {
  const totalOut =
    (Number(row.atts) || 0) +
    (Number(row.msn) || 0) +
    (Number(row.nceU) || 0) +
    (Number(row.over45) || 0) +
    (Number(row.offr) || 0);
  const present = Math.max(0, (Number(row.posted) || 0) - totalOut);
  const passed = Number(row.passed) || 0;
  const failed = Number(row.failed) || 0;
  const atnd = passed + failed;
  const notAtnd = Math.max(0, present - atnd);
  return {
    ...row,
    totalOut,
    present,
    atnd,
    notAtnd,
  };
};

export const computeRetTotalRow = (rows: RetBatteryRow[]): RetComputedBatteryRow & { label: string } => {
  const computed = rows.map(computeRetRow);
  const sum = computed.reduce(
    (acc, r) => ({
      posted: acc.posted + (Number(r.posted) || 0),
      atts: acc.atts + (Number(r.atts) || 0),
      msn: acc.msn + (Number(r.msn) || 0),
      nceU: acc.nceU + (Number(r.nceU) || 0),
      over45: acc.over45 + (Number(r.over45) || 0),
      offr: acc.offr + (Number(r.offr) || 0),
      totalOut: acc.totalOut + r.totalOut,
      present: acc.present + r.present,
      atnd: acc.atnd + r.atnd,
      notAtnd: acc.notAtnd + r.notAtnd,
      passed: acc.passed + (Number(r.passed) || 0),
      failed: acc.failed + (Number(r.failed) || 0),
    }),
    {
      posted: 0,
      atts: 0,
      msn: 0,
      nceU: 0,
      over45: 0,
      offr: 0,
      totalOut: 0,
      present: 0,
      atnd: 0,
      notAtnd: 0,
      passed: 0,
      failed: 0,
    }
  );

  return {
    battery: 'P Bty',
    label: 'Total',
    rmk: '',
    ...sum,
  };
};

export const padRetTwoDigits = (n: number): string => String(Math.max(0, Math.round(n))).padStart(2, '0');

export const formatRetDateDDMMYYYY = (isoDate?: string): string => {
  if (!isoDate) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate.trim());
  if (!m) return isoDate;
  return `${m[3]}-${m[2]}-${m[1]}`;
};

export const getRetBanglaBattery = (battery?: string): string => {
  const norm = normalizeBattery(battery || '');
  switch (norm) {
    case 'P Bty':
      return 'পাপা';
    case 'Q Bty':
      return 'কিউবেক';
    case 'R Bty':
      return 'রোমিও';
    case 'HQ Bty':
      return 'হেঃকোঃ';
    case 'EME':
      return 'ইএমই';
    default:
      return battery || '—';
  }
};

const RET_RANK_BN: Record<string, string> = {
  MWO: 'মাঃ ওয়াঃ অফিঃ',
  SWO: 'সিঃ ওয়াঃ অফিঃ',
  WO: 'ওয়াঃ অফিঃ',
  Sgt: 'সার্জেন্ট',
  Cpl: 'কর্পোঃ',
  Lcpl: 'ল্যাঃ কর্পোঃ',
  Snk: 'সৈনিক',
  'SNK DMT)': 'সৈনিক',
  'Snk (DMT)': 'সৈনিক',
  'NC(E)': 'এনসি(ই)',
  'NC(U)': 'এনসি(ইউ)',
};

const RET_TRADE_BN: Record<string, string> = {
  Gnr: '(গানার)',
  DMT: '(ডিএমটি)',
  OCU: '(ওসিইউ)',
  TA: '(টিএ)',
  CLK: '(ক্লার্ক)',
  Clk: '(ক্লার্ক)',
  AEC: '(এইসি)',
  TSA: '(টিএসএ)',
  SMT: '(এসএমটি)',
  RMT: '(আরএমটি)',
  MA: '(এমএ)',
  'Ck(U)': 'কুক (ইউ)',
  'Ck(M)': 'কুক (মেস)',
  '-': '',
};

export const buildRetBanglaRankTrade = (rk?: string, trade?: string): string => {
  const cleanRk = (rk || '').trim();
  const cleanTrade = (trade || '').trim();
  const bnRk = RET_RANK_BN[cleanRk] || cleanRk || 'সৈনিক';
  const bnTrade =
    cleanTrade && RET_TRADE_BN[cleanTrade] !== undefined
      ? RET_TRADE_BN[cleanTrade]
      : cleanTrade && cleanTrade !== '-'
      ? `(${cleanTrade})`
      : '';
  return [bnRk, bnTrade].filter(Boolean).join(' ');
};

export const inferRetBanglaLocation = (p: Personnel): string => {
  const st = (p.status || '').trim();
  const cat = (p.outOfUnitCategory || '').trim();
  if (cat === 'CMH' || st === 'CMH' || st === 'CMH/Sick') return 'সিএমএইচ ভর্তি';
  if (cat === 'FDMN' || st === 'FDMN') return 'এফডিএমএন ক্যাম্প';
  if (cat === 'Course' || st === 'Course' || st === 'Course/Trg') return p.courseName || 'কোর্স';
  if (cat === 'C/Lve' || st === 'C/Lve') return 'সিলিভ';
  if (cat === 'P/Lve' || st === 'P/Lve' || st === 'Leave') return 'পিলিভ';
  if (cat === 'Att' || st === 'Att' || st === 'Attached Out') return p.outOfUnitLocation || p.location || 'সংযুক্ত';
  if (cat === 'Comd' || st === 'Comd' || st === 'Temp Duty') return p.comdAssignment || p.outOfUnitLocation || 'কমান্ড ডিউটি';
  if (cat === 'Msn' || st === 'Msn') return 'মিশন';
  return 'হাজির';
};

export const isExplicitOver45Personnel = (p: Personnel, taggedSnkNos: string[] = []): boolean => {
  const snk = (p.snkNo || p.id || '').trim().toLowerCase();
  if (snk && taggedSnkNos.some((s) => s.trim().toLowerCase() === snk)) return true;
  const hay = `${p.statusDetails || ''} ${p.remarks || ''} ${p.outOfUnitRemarks || ''}`;
  return /\b(45\s*[-+]?\s*over|over\s*45)\b|৪৫\s*(বছর|\+|ঊর্ধ্ব|উর্ধ্ব)/i.test(hay);
};

export const buildRetRowsFromLiveDatabase = (
  personnelList: Personnel[],
  existingRows: RetBatteryRow[] | undefined,
  retBoardRecordsInYear: Array<{ battery: Battery; status: string; grade: string }>,
  over45SnkNos: string[] = []
): RetBatteryRow[] => {
  const existingMap = new Map<RetBatteryKey, RetBatteryRow>();
  (existingRows || []).forEach((r) => existingMap.set(r.battery, r));

  return RET_BATTERY_ORDER.map((bty) => {
    const prev = existingMap.get(bty);
    const btyPers = (personnelList || []).filter((p) => {
      if (!matchesBatteryFilter(p.battery, bty)) return false;
      const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
      const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
      return !isCiv && !isEre;
    });

    let atts = 0;
    let msn = 0;
    let nceU = 0;
    let over45 = 0;
    let offr = 0;

    btyPers.forEach((p) => {
      if (isOfficerRank(p.rk)) {
        offr++;
        return;
      }
      if (isNCERank(p.rk, p.trade) || isNCURank(p.rk, p.trade)) {
        nceU++;
        return;
      }
      if (isExplicitOver45Personnel(p, over45SnkNos)) {
        over45++;
        return;
      }
      if (p.status === 'Msn' || p.outOfUnitCategory === 'Msn') {
        msn++;
        return;
      }
      if (p.status === 'Att' || p.outOfUnitCategory === 'Att' || p.status === 'Attached Out') {
        atts++;
      }
    });

    const btyRetRecs = retBoardRecordsInYear.filter((r) => matchesBatteryFilter(r.battery, bty));
    const boardPassed = btyRetRecs.filter(
      (r) => !(r.status || '').toLowerCase().includes('fail') && !(r.grade || '').toLowerCase().includes('fail')
    ).length;
    const boardFailed = btyRetRecs.filter(
      (r) => (r.status || '').toLowerCase().includes('fail') || (r.grade || '').toLowerCase().includes('fail')
    ).length;

    return {
      battery: bty,
      posted: btyPers.length,
      atts,
      msn,
      nceU,
      over45: over45 > 0 ? over45 : (prev?.over45 ?? 0),
      offr,
      passed: btyRetRecs.length > 0 ? boardPassed : (prev?.passed ?? 0),
      failed: btyRetRecs.length > 0 ? boardFailed : (prev?.failed ?? 0),
      rmk: prev?.rmk ?? '',
    };
  });
};

export const createEmptyRetYearState = (year: string): RetYearStateSnapshot => ({
  year,
  date: `${year}-12-07`,
  rows: RET_BATTERY_ORDER.map((battery) => ({
    battery,
    posted: 0,
    atts: 0,
    msn: 0,
    nceU: 0,
    over45: 0,
    offr: 0,
    passed: 0,
    failed: 0,
    rmk: '',
  })),
  nonAttended: [],
});

export const INITIAL_RET_STATE_2026: RetYearStateSnapshot = {
  year: '2026',
  date: '2026-12-07',
  rows: [
    { battery: 'P Bty', posted: 138, atts: 13, msn: 6, nceU: 0, over45: 1, offr: 2, passed: 106, failed: 1, rmk: '' },
    { battery: 'Q Bty', posted: 136, atts: 13, msn: 5, nceU: 0, over45: 1, offr: 1, passed: 104, failed: 6, rmk: '' },
    { battery: 'R Bty', posted: 140, atts: 13, msn: 3, nceU: 0, over45: 2, offr: 2, passed: 109, failed: 4, rmk: '' },
    { battery: 'HQ Bty', posted: 115, atts: 9, msn: 1, nceU: 10, over45: 1, offr: 7, passed: 80, failed: 5, rmk: '' },
    { battery: 'EME', posted: 12, atts: 0, msn: 0, nceU: 0, over45: 1, offr: 0, passed: 11, failed: 0, rmk: '' },
  ],
  nonAttended: [
    {
      id: 'ret-na-2026-01',
      serialOrder: 1,
      snkNo: '1231760',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (টিএ)',
      nameBn: 'মোঃ তুষার',
      battery: 'P Bty',
      locationBn: 'হাজির',
      remarksBn: 'ক্যাটাগরী-সি',
      isBold: false,
    },
    {
      id: 'ret-na-2026-02',
      serialOrder: 2,
      snkNo: '1227853',
      rankTradeBn: 'সার্জেন্ট (ওসিইউ)',
      nameBn: 'হুমায়ুন দেওয়ান',
      battery: 'P Bty',
      locationBn: 'হাজির',
      remarksBn: 'ক্যাটাগরী-সি',
      isBold: false,
    },
    {
      id: 'ret-na-2026-03',
      serialOrder: 3,
      snkNo: '1244557',
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ নিশাত',
      battery: 'P Bty',
      locationBn: 'হাজির',
      remarksBn: 'ক্যাটাগরী-সি',
      isBold: false,
    },
    {
      id: 'ret-na-2026-04',
      serialOrder: 4,
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'মোঃ মেহেদী হাসান',
      battery: 'P Bty',
      locationBn: 'হাজির',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ret-na-2026-05',
      serialOrder: 5,
      snkNo: '1228694',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'মোঃ কামরুল',
      battery: 'P Bty',
      locationBn: 'হাজির',
      remarksBn: 'ক্যাটাগরী-সি',
      isBold: false,
    },
    {
      id: 'ret-na-2026-06',
      serialOrder: 6,
      snkNo: '1234483',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'মোঃ রুবেল হোসেন',
      battery: 'P Bty',
      locationBn: 'হাজির',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ret-na-2026-07',
      serialOrder: 7,
      snkNo: '1240003',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ আসাদুজ্জামান',
      battery: 'P Bty',
      locationBn: 'এফআইইউ',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-08',
      serialOrder: 8,
      snkNo: '1243728',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'আতিকুল ইসলাম',
      battery: 'P Bty',
      locationBn: 'হাজির',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ret-na-2026-09',
      serialOrder: 9,
      snkNo: '1243898',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'সিরাজুল ইসলাম',
      battery: 'P Bty',
      locationBn: 'হাজির',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ret-na-2026-10',
      serialOrder: 10,
      rankTradeBn: 'কর্পোঃ (ওসিইউ)',
      nameBn: 'মোঃ ইলিয়াস আহসান',
      battery: 'Q Bty',
      locationBn: 'এমআইটিকোর্স',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-11',
      serialOrder: 11,
      snkNo: '1240537',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'মোঃ ফারুক হোসাইন',
      battery: 'Q Bty',
      locationBn: 'সংযুক্ত সিএমএইচ',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-12',
      serialOrder: 12,
      snkNo: '1244601',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'আশিকুর রহমান',
      battery: 'Q Bty',
      locationBn: 'এফডিএমএন ক্যাম্প',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-13',
      serialOrder: 13,
      snkNo: '1225491',
      rankTradeBn: 'সার্জেন্ট (গানার)',
      nameBn: 'মোঃ আকরাম উদ্দৌলাহ',
      battery: 'Q Bty',
      locationBn: 'প্রি-কোর্স',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-14',
      serialOrder: 14,
      snkNo: '1228362',
      rankTradeBn: 'সার্জেন্ট (গানার)',
      nameBn: 'শামীমুল ইসলাম',
      battery: 'Q Bty',
      locationBn: 'এফডিএমএন ক্যাম্প',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-15',
      serialOrder: 15,
      snkNo: '1244145',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'মোঃ রফিকুল ইসলাম',
      battery: 'Q Bty',
      locationBn: 'সিলিভ ১৫/১২/২৬',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-16',
      serialOrder: 16,
      snkNo: '1225473',
      rankTradeBn: 'সার্জেন্ট (গানার)',
      nameBn: 'লিটন মিয়া',
      battery: 'R Bty',
      locationBn: 'প্রি-কোর্স',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-17',
      serialOrder: 17,
      snkNo: '1227007',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'মোঃ সেলিম রেজা',
      battery: 'R Bty',
      locationBn: 'হাজির',
      remarksBn: 'ক্যাটাগরী-সি',
      isBold: false,
    },
    {
      id: 'ret-na-2026-18',
      serialOrder: 18,
      snkNo: '1228139',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (গানার)',
      nameBn: 'শেখ আঃ রাজ্জাক',
      battery: 'R Bty',
      locationBn: 'হাজির',
      remarksBn: 'ক্যাটাগরী-সি',
      isBold: false,
    },
    {
      id: 'ret-na-2026-19',
      serialOrder: 19,
      snkNo: '1228218',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (টিএ)',
      nameBn: 'মোঃ মেহেদী হাসান',
      battery: 'R Bty',
      locationBn: 'হাজির',
      remarksBn: 'ক্যাটাগরী-সি',
      isBold: false,
    },
    {
      id: 'ret-na-2026-20',
      serialOrder: 20,
      snkNo: '1241388',
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ রবিউল ইসলাম',
      battery: 'R Bty',
      locationBn: 'এফআইইউ',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ret-na-2026-21',
      serialOrder: 21,
      snkNo: '1238506',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'আব্দুল্লাহ শেখ',
      battery: 'R Bty',
      locationBn: 'এফআইইউ',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ret-na-2026-22',
      serialOrder: 22,
      snkNo: '1242808',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ সুজন মিয়া',
      battery: 'R Bty',
      locationBn: 'সিএমএইচ ভর্তি',
      remarksBn: '',
      isBold: true,
    },
    {
      id: 'ret-na-2026-23',
      serialOrder: 23,
      snkNo: '1246164',
      rankTradeBn: 'সৈনিক (ক্লার্ক)',
      nameBn: 'মোঃ আব্দুল লতিফ',
      battery: 'HQ Bty',
      locationBn: 'হাজির',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ret-na-2026-24',
      serialOrder: 24,
      snkNo: '1241206',
      rankTradeBn: 'সৈনিক কুক (মেস)',
      nameBn: 'মোঃ আকবর হোসেন',
      battery: 'HQ Bty',
      locationBn: 'জিওসি বাংলো',
      remarksBn: '',
      isBold: true,
    },
  ],
};

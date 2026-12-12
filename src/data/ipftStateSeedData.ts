import {
  Personnel,
  isNCERank,
  isNCURank,
  isOfficerRank,
  normalizeBattery,
} from '../types';
import { TrgBiannualType, TrgRecord } from './trgStateData';
import {
  RET_BATTERY_ORDER,
  RetBatteryKey,
  formatRetDateDDMMYYYY,
  getRetBanglaBattery,
  isExplicitOver45Personnel,
  padRetTwoDigits,
} from './retStateSeedData';

export type IpftBatteryKey = RetBatteryKey;
export const IPFT_BATTERY_ORDER: IpftBatteryKey[] = RET_BATTERY_ORDER;

export { formatRetDateDDMMYYYY as formatIpftDateDDMMYYYY, getRetBanglaBattery as getIpftBanglaBattery, padRetTwoDigits as padIpftTwoDigits };

export interface IpftBatteryRow {
  battery: IpftBatteryKey;
  posted: number;
  atts: number;
  msn: number;
  catC: number;
  nceU: number;
  over45: number;
  offr: number;
  passed: number;
  failed: number;
  rmk: string;
}

export interface IpftComputedBatteryRow extends IpftBatteryRow {
  totalOut: number;
  present: number;
  atnd: number;
  notAtnd: number;
}

export interface IpftFailedEntry {
  id: string;
  serialOrder: number;
  personnelId?: string;
  snkNo?: string;
  rankTradeBn: string;
  nameBn: string;
  battery: IpftBatteryKey;
  attemptsBn: string;
  failedSubjectsBn: string;
  medicalReasonBn: string;
  remarksBn: string;
  isBold?: boolean;
}

export interface IpftNonAttendedEntry {
  id: string;
  serialOrder: number;
  personnelId?: string;
  snkNo?: string;
  rankTradeBn: string;
  nameBn: string;
  battery: IpftBatteryKey;
  remarksBn: string;
  isBold?: boolean;
}

export type IpftMatrixColumnKey =
  | 'posted'
  | 'atts'
  | 'msn'
  | 'catC'
  | 'nceU'
  | 'over45'
  | 'offr'
  | 'totalOut'
  | 'present'
  | 'atnd'
  | 'notAtnd'
  | 'passed'
  | 'failed';

export interface IpftMatrixColumnMeta {
  key: IpftMatrixColumnKey;
  shortLabel: string;
  banglaTitle: string;
  description: string;
  accentColor: 'slate' | 'amber' | 'cyan' | 'indigo' | 'emerald' | 'rose';
}

export const IPFT_MATRIX_COLUMN_META: Record<IpftMatrixColumnKey, IpftMatrixColumnMeta> = {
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
  catC: {
    key: 'catC',
    shortLabel: 'CAT-C',
    banglaTitle: 'ক্যাটাগরী-সি (CAT-C) সদস্যদের নমিনাল তালিকা',
    description: 'মেডিকেল ক্যাটাগরী-সি (CAT-C) অন্তর্ভুক্ত সদস্যবৃন্দ',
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
    shortLabel: 'TOTUL OUT',
    banglaTitle: 'মোট আউট (TOTUL OUT) নমিনাল তালিকা',
    description: 'ATTS + MSN + CAT-C + NCE/U + 45-OVER + OFFR অন্তর্ভুক্ত সকল সদস্য',
    accentColor: 'slate',
  },
  present: {
    key: 'present',
    shortLabel: 'PRESENT',
    banglaTitle: 'উপস্থিত যোগ্য (PRESENT) নমিনাল তালিকা',
    description: 'POSTED থেকে TOTUL OUT বাদে IPFT-এর জন্য প্রাপ্য সদস্যবৃন্দ',
    accentColor: 'cyan',
  },
  atnd: {
    key: 'atnd',
    shortLabel: 'ATND',
    banglaTitle: 'অংশগ্রহণকারী (ATND) নমিনাল তালিকা',
    description: 'IPFT পরীক্ষায় অংশগ্রহণকারী সকল সদস্য (PASSED + FAILED)',
    accentColor: 'indigo',
  },
  notAtnd: {
    key: 'notAtnd',
    shortLabel: 'NOT ATND',
    banglaTitle: 'আইপিএফটি না করা পার্টির নামীয় তালিকা',
    description: 'IPFT পরীক্ষায় অংশগ্রহণ না করা সদস্যদের তালিকা',
    accentColor: 'amber',
  },
  passed: {
    key: 'passed',
    shortLabel: 'PASSED',
    banglaTitle: 'উত্তীর্ণ (PASSED) সদস্যদের নমিনাল তালিকা',
    description: 'IPFT পরীক্ষায় উত্তীর্ণ (Pass) সদস্যবৃন্দ',
    accentColor: 'emerald',
  },
  failed: {
    key: 'failed',
    shortLabel: 'FAILED',
    banglaTitle: 'আইপিএফটি ফেল পার্টির নামীয় তালিকা',
    description: 'IPFT পরীক্ষায় অনুত্তীর্ণ (Fail) সদস্যবৃন্দ',
    accentColor: 'rose',
  },
};

export interface IpftBiannualStateSnapshot {
  key: string; // `${year}::${biannual}`
  year: string;
  biannual: TrgBiannualType;
  title: string;
  date: string; // YYYY-MM-DD
  rows: IpftBatteryRow[];
  failedList: IpftFailedEntry[];
  nonAttended: IpftNonAttendedEntry[];
  catCSnkNos?: string[];
  over45SnkNos?: string[];
  updatedAt?: string;
}

export const computeIpftRow = (row: IpftBatteryRow): IpftComputedBatteryRow => {
  const totalOut =
    (Number(row.atts) || 0) +
    (Number(row.msn) || 0) +
    (Number(row.catC) || 0) +
    (Number(row.nceU) || 0) +
    (Number(row.over45) || 0) +
    (Number(row.offr) || 0);
  const posted = Number(row.posted) || 0;
  const present = Math.max(0, posted - totalOut);
  const passed = Number(row.passed) || 0;
  const failed = Number(row.failed) || 0;
  const atnd = passed + failed;
  const notAtnd = Math.max(0, present - atnd);
  return {
    ...row,
    posted,
    atts: Number(row.atts) || 0,
    msn: Number(row.msn) || 0,
    catC: Number(row.catC) || 0,
    nceU: Number(row.nceU) || 0,
    over45: Number(row.over45) || 0,
    offr: Number(row.offr) || 0,
    passed,
    failed,
    totalOut,
    present,
    atnd,
    notAtnd,
  };
};

export const computeIpftTotalRow = (rows: IpftBatteryRow[]): IpftComputedBatteryRow => {
  const computed = rows.map(computeIpftRow);
  return computed.reduce<IpftComputedBatteryRow>(
    (acc, r) => ({
      battery: acc.battery,
      posted: acc.posted + r.posted,
      atts: acc.atts + r.atts,
      msn: acc.msn + r.msn,
      catC: acc.catC + r.catC,
      nceU: acc.nceU + r.nceU,
      over45: acc.over45 + r.over45,
      offr: acc.offr + r.offr,
      totalOut: acc.totalOut + r.totalOut,
      present: acc.present + r.present,
      atnd: acc.atnd + r.atnd,
      notAtnd: acc.notAtnd + r.notAtnd,
      passed: acc.passed + r.passed,
      failed: acc.failed + r.failed,
      rmk: '',
    }),
    {
      battery: 'HQ Bty',
      posted: 0,
      atts: 0,
      msn: 0,
      catC: 0,
      nceU: 0,
      over45: 0,
      offr: 0,
      totalOut: 0,
      present: 0,
      atnd: 0,
      notAtnd: 0,
      passed: 0,
      failed: 0,
      rmk: '',
    }
  );
};

export const isExplicitCatCPersonnel = (
  p: Personnel,
  explicitCatCSnkNos: string[] = []
): boolean => {
  const snkLower = (p.snkNo || p.id || '').trim().toLowerCase();
  if (
    snkLower &&
    explicitCatCSnkNos.some((s) => s.trim().toLowerCase() === snkLower)
  ) {
    return true;
  }
  const fields = [
    p.medicalCategory || '',
    (p as Personnel & { medCat?: string }).medCat || '',
    p.statusDetails || '',
    p.outOfUnitRemarks || '',
    p.remarks || '',
  ];
  return fields.some((val) =>
    /\bcat\s*[-:]?\s*c\b|ক্যাটাগরী\s*[-:]?\s*সি/i.test(val)
  );
};

export const buildIpftTitleForBiannual = (year: string, biannual: TrgBiannualType): string => {
  const prefix = biannual === '1st Biannual' ? '1st' : '2nd';
  return `${prefix} BI-ANNUAL IPFT STATE–${year}`;
};

export const buildIpftBanglaSectionTitles = (biannual: TrgBiannualType) => {
  const ord = biannual === '1st Biannual' ? '১ম' : '২য়';
  return {
    failedHeading: `${ord} অর্ধবাৎসরিক আইপিএফটি ফেল পার্টির নামীয় তালিকা`,
    notAttendedHeading: `${ord} অর্ধবাৎসরিক আইপিএফটি না করা পার্টির নামীয় তালিকা`,
    unitSubheading: '১০ মিডিয়াম রেজিমেন্ট আর্টিলারি',
  };
};

export const buildIpftRowsFromLiveDatabase = (
  personnelList: Personnel[],
  existingRows: IpftBatteryRow[],
  biannualRecords: TrgRecord[],
  nonAttended: IpftNonAttendedEntry[] = [],
  failedList: IpftFailedEntry[] = [],
  explicitCatCSnkNos: string[] = [],
  explicitOver45SnkNos: string[] = []
): IpftBatteryRow[] => {
  const existingMap = new Map(existingRows.map((r) => [r.battery, r]));
  return IPFT_BATTERY_ORDER.map((bty) => {
    const prev = existingMap.get(bty);
    const btyPers = (personnelList || []).filter((p) => {
      const norm = normalizeBattery(p.battery || '');
      if (norm !== bty) return false;
      const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
      const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
      return !isCiv && !isEre;
    });

    let posted = btyPers.length;
    let atts = 0;
    let msn = 0;
    let catC = 0;
    let nceU = 0;
    let over45 = 0;
    let offr = 0;

    btyPers.forEach((p) => {
      if (isOfficerRank(p.rk)) {
        offr++;
      } else if (isNCERank(p.rk, p.trade) || isNCURank(p.rk, p.trade)) {
        nceU++;
      } else if (isExplicitOver45Personnel(p, explicitOver45SnkNos)) {
        over45++;
      } else if (isExplicitCatCPersonnel(p, explicitCatCSnkNos)) {
        catC++;
      } else if (p.status === 'Msn' || p.outOfUnitCategory === 'Msn') {
        msn++;
      } else if (
        p.status === 'Att' ||
        p.outOfUnitCategory === 'Att' ||
        p.status === 'Attached Out'
      ) {
        atts++;
      }
    });

    if (posted === 0 && prev) {
      posted = prev.posted;
      atts = prev.atts;
      msn = prev.msn;
      catC = prev.catC;
      nceU = prev.nceU;
      over45 = prev.over45;
      offr = prev.offr;
    }

    const totalOut = atts + msn + catC + nceU + over45 + offr;
    const present = Math.max(0, posted - totalOut);

    const btyTrg = biannualRecords.filter(
      (r) => normalizeBattery(r.battery || '') === bty
    );
    const btyFailedListCount = failedList.filter((f) => f.battery === bty).length;
    const btyNaCount = nonAttended.filter((n) => n.battery === bty).length;

    let passed = prev?.passed ?? 0;
    let failed = prev?.failed ?? btyFailedListCount;

    if (btyTrg.length > 0) {
      let pCnt = 0;
      let fCnt = 0;
      btyTrg.forEach((r) => {
        const res = `${r.status || ''} ${r.grade || ''}`.toLowerCase();
        if (res.includes('fail')) fCnt++;
        else pCnt++;
      });
      passed = pCnt;
      failed = Math.max(fCnt, btyFailedListCount);
    } else if (btyNaCount > 0 || btyFailedListCount > 0) {
      failed = btyFailedListCount;
      passed = Math.max(0, present - btyNaCount - failed);
    }

    return {
      battery: bty,
      posted,
      atts,
      msn,
      catC,
      nceU,
      over45,
      offr,
      passed,
      failed,
      rmk: prev?.rmk || '',
    };
  });
};

export const createEmptyIpftBiannualState = (
  year: string,
  biannual: TrgBiannualType
): IpftBiannualStateSnapshot => ({
  key: `${year}::${biannual}`,
  year,
  biannual,
  title: buildIpftTitleForBiannual(year, biannual),
  date: biannual === '1st Biannual' ? `${year}-06-15` : `${year}-12-07`,
  rows: IPFT_BATTERY_ORDER.map((battery) => ({
    battery,
    posted: 0,
    atts: 0,
    msn: 0,
    catC: 0,
    nceU: 0,
    over45: 0,
    offr: 0,
    passed: 0,
    failed: 0,
    rmk: '',
  })),
  failedList: [],
  nonAttended: [],
  catCSnkNos: [],
  over45SnkNos: [],
});

/**
 * Exact Seed Data from uploaded official IPFT State document:
 * `2nd BI-ANNUAL IPFT STATE–2026` (DATE: 07-12-2026)
 */
export const INITIAL_IPFT_STATE_2026_2ND: IpftBiannualStateSnapshot = {
  key: '2026::2nd Biannual',
  year: '2026',
  biannual: '2nd Biannual',
  title: '2nd BI-ANNUAL IPFT STATE–2026',
  date: '2026-12-07',
  catCSnkNos: ['1227853', '1244557', '1228694', '1227007', '1228139', '1228218'],
  over45SnkNos: [],
  rows: [
    {
      battery: 'P Bty',
      posted: 138,
      atts: 13,
      msn: 6,
      catC: 5,
      nceU: 0,
      over45: 1,
      offr: 2,
      passed: 105,
      failed: 4,
      rmk: '',
    },
    {
      battery: 'Q Bty',
      posted: 136,
      atts: 13,
      msn: 5,
      catC: 2,
      nceU: 0,
      over45: 1,
      offr: 1,
      passed: 100,
      failed: 11,
      rmk: '',
    },
    {
      battery: 'R Bty',
      posted: 140,
      atts: 13,
      msn: 3,
      catC: 8,
      nceU: 0,
      over45: 2,
      offr: 2,
      passed: 108,
      failed: 3,
      rmk: '',
    },
    {
      battery: 'HQ Bty',
      posted: 115,
      atts: 9,
      msn: 1,
      catC: 0,
      nceU: 10,
      over45: 1,
      offr: 7,
      passed: 84,
      failed: 3,
      rmk: '',
    },
    {
      battery: 'EME',
      posted: 12,
      atts: 0,
      msn: 0,
      catC: 0,
      nceU: 0,
      over45: 1,
      offr: 0,
      passed: 11,
      failed: 0,
      rmk: '',
    },
  ],
  failedList: [
    {
      id: 'ipft-fail-2026-2-01',
      serialOrder: 1,
      snkNo: '1233167',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ওসিইউ)',
      nameBn: 'শান্ত ধর',
      battery: 'P Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-02',
      serialOrder: 2,
      snkNo: '1248928',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'সারোয়ার',
      battery: 'P Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-03',
      serialOrder: 3,
      snkNo: '1241288',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ ইমন',
      battery: 'P Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-04',
      serialOrder: 4,
      snkNo: '1248671',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'সৈকত',
      battery: 'P Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-05',
      serialOrder: 5,
      snkNo: '1233662',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ওসিইউ)',
      nameBn: 'মোঃ মনজুর ইসলাম',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-06',
      serialOrder: 6,
      snkNo: '1239780',
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ মাসুদ রানা',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-07',
      serialOrder: 7,
      snkNo: '1241474',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'আল-আমিন',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-08',
      serialOrder: 8,
      snkNo: '1233469',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'মোঃ বায়জিত',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-09',
      serialOrder: 9,
      snkNo: '1234726',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (গানার)',
      nameBn: 'বিজন কুমার',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-10',
      serialOrder: 10,
      snkNo: '1236062',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (গানার)',
      nameBn: 'ইমদাদুল শেখ',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-11',
      serialOrder: 11,
      snkNo: '1239729',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'তৌহিদ ইসলাম',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-12',
      serialOrder: 12,
      snkNo: '1243346',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ মতিউর রহমান',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-13',
      serialOrder: 13,
      snkNo: '1246473',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'আল-আমিন',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-14',
      serialOrder: 14,
      snkNo: '1248563',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'আজিজ মোল্লা',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-15',
      serialOrder: 15,
      snkNo: '1249906',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'রাহাত আকন্দ',
      battery: 'Q Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-16',
      serialOrder: 16,
      snkNo: '1229540',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'আলীম',
      battery: 'R Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-17',
      serialOrder: 17,
      snkNo: '1249566',
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ মিজানুর রহমান মিল্টন',
      battery: 'R Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-18',
      serialOrder: 18,
      snkNo: '1242808',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ সুজন মিয়া',
      battery: 'R Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-19',
      serialOrder: 19,
      snkNo: '1241008',
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ মিজানুর রহমান',
      battery: 'HQ Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-20',
      serialOrder: 20,
      snkNo: '1245360',
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ শহিদুল',
      battery: 'HQ Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
    {
      id: 'ipft-fail-2026-2-21',
      serialOrder: 21,
      snkNo: '1239287',
      rankTradeBn: 'সৈনিক (কুক)',
      nameBn: 'মোঃ নোবেল হোসেন',
      battery: 'HQ Bty',
      attemptsBn: '৩ বার',
      failedSubjectsBn: '',
      medicalReasonBn: '',
      remarksBn: '',
      isBold: false,
    },
  ],
  nonAttended: [
    {
      id: 'ipft-na-2026-2-01',
      serialOrder: 1,
      snkNo: '1233061',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ওসিইউ)',
      nameBn: 'মোঃ জাহিদ হাসান',
      battery: 'P Bty',
      remarksBn: 'হাজির',
      isBold: false,
    },
    {
      id: 'ipft-na-2026-2-02',
      serialOrder: 2,
      snkNo: '1234483',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'মোঃ রুবেল হোসেন',
      battery: 'P Bty',
      remarksBn: 'হাজির',
      isBold: false,
    },
    {
      id: 'ipft-na-2026-2-03',
      serialOrder: 3,
      snkNo: '1240537',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'মোঃ ফারুক হোসাইন',
      battery: 'Q Bty',
      remarksBn: 'সিএমএইচ',
      isBold: false,
    },
    {
      id: 'ipft-na-2026-2-04',
      serialOrder: 4,
      snkNo: '1225491',
      rankTradeBn: 'সার্জেন্ট (গানার)',
      nameBn: 'মোঃ আকরাম উদ্দৌলাহ',
      battery: 'Q Bty',
      remarksBn: 'প্রি-কোর্স',
      isBold: false,
    },
    {
      id: 'ipft-na-2026-2-05',
      serialOrder: 5,
      snkNo: '1225492',
      rankTradeBn: 'সার্জেন্ট (গানার)',
      nameBn: 'মোঃ মোকলেছার রহমান',
      battery: 'Q Bty',
      remarksBn: 'প্রি-কোর্স',
      isBold: false,
    },
    {
      id: 'ipft-na-2026-2-06',
      serialOrder: 6,
      snkNo: '1229580',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ডিএমটি)',
      nameBn: 'মোঃ মোস্তাক আহম্মেদ',
      battery: 'R Bty',
      remarksBn: '২৩ বেঙ্গল',
      isBold: false,
    },
  ],
};

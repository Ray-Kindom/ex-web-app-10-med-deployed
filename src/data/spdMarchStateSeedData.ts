import {
  Personnel,
  isNCERank,
  isNCURank,
  isOfficerRank,
  isRCORank,
  normalizeBattery,
} from '../types';
import { TrgRecord } from './trgStateData';
import {
  RET_BATTERY_ORDER,
  RetBatteryKey,
  formatRetDateDDMMYYYY,
  getRetBanglaBattery,
  isExplicitOver45Personnel,
  padRetTwoDigits,
} from './retStateSeedData';
import { isExplicitCatCPersonnel } from './ipftStateSeedData';

export type SpdMarchBatteryKey = RetBatteryKey;
export const SPD_MARCH_BATTERY_ORDER: SpdMarchBatteryKey[] = RET_BATTERY_ORDER;

export {
  formatRetDateDDMMYYYY as formatSpdStateDateDDMMYYYY,
  getRetBanglaBattery as getSpdBanglaBattery,
  padRetTwoDigits as padSpdTwoDigits,
};

export interface SpdMarchBatteryRow {
  battery: SpdMarchBatteryKey;
  posted: number;
  attsOsl: number;
  msn: number;
  catC: number;
  exempted: number;
  over45: number;
  offr: number;
  atnd: number;
  summary1st: number;
  summary2nd: number;
  summary3rd: number;
  summary4th: number;
  summary5th: number;
  rmk: string;
}

export interface SpdMarchComputedBatteryRow extends SpdMarchBatteryRow {
  totalOut: number;
  present: number;
  notAtnd: number;
}

export interface SpdMarchNonAttendedEntry {
  id: string;
  serialOrder: number;
  personnelId?: string;
  snkNo?: string;
  rankTradeBn: string;
  nameBn: string;
  battery: SpdMarchBatteryKey;
  reasonBn: string;
  locationBn: string;
  remarksBn: string;
  isBold?: boolean;
}

export type SpdMarchMatrixColumnKey =
  | 'posted'
  | 'attsOsl'
  | 'msn'
  | 'catC'
  | 'exempted'
  | 'over45'
  | 'offr'
  | 'totalOut'
  | 'present'
  | 'atnd'
  | 'notAtnd'
  | 'summary1st'
  | 'summary2nd'
  | 'summary3rd'
  | 'summary4th'
  | 'summary5th';

export interface SpdMarchMatrixColumnMeta {
  key: SpdMarchMatrixColumnKey;
  shortLabel: string;
  banglaTitle: string;
  description: string;
  accentColor: 'slate' | 'amber' | 'cyan' | 'indigo' | 'emerald' | 'rose' | 'sky';
}

export const SPD_MARCH_MATRIX_COLUMN_META: Record<
  SpdMarchMatrixColumnKey,
  SpdMarchMatrixColumnMeta
> = {
  posted: {
    key: 'posted',
    shortLabel: 'POSTED',
    banglaTitle: 'পোস্টেড জনবলের নমিনাল তালিকা',
    description: 'ইউনিটে মোট পোস্টেড সামরিক সদস্য (সিভিলিয়ান ও ইআরই ব্যতীত)',
    accentColor: 'slate',
  },
  attsOsl: {
    key: 'attsOsl',
    shortLabel: 'ATTS/OSL',
    banglaTitle: 'সংযুক্ত / ওএসএল (ATTS/OSL) নমিনাল তালিকা',
    description: 'অন্যত্র সংযুক্ত (Att) ও অনুপস্থিত (AWOL/OSL) সদস্যবৃন্দ',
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
  exempted: {
    key: 'exempted',
    shortLabel: 'EXEMPTED',
    banglaTitle: 'অব্যাহতিপ্রাপ্ত (EXEMPTED) নমিনাল তালিকা',
    description: 'NC(E), NC(U), RCO ও প্রশাসনিক অব্যাহতিপ্রাপ্ত সদস্যবৃন্দ',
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
    description: 'ATTS/OSL + MSN + CAT-C + EXEMPTED + 45-OVER + OFFR অন্তর্ভুক্ত সকল সদস্য',
    accentColor: 'slate',
  },
  present: {
    key: 'present',
    shortLabel: 'PRESENT',
    banglaTitle: 'উপস্থিত যোগ্য (PRESENT) নমিনাল তালিকা',
    description: 'POSTED থেকে TOTUL OUT বাদে স্প্রীড মার্চের জন্য প্রাপ্য সদস্যবৃন্দ',
    accentColor: 'cyan',
  },
  atnd: {
    key: 'atnd',
    shortLabel: 'ATND',
    banglaTitle: 'অংশগ্রহণকারী (ATND) নমিনাল তালিকা',
    description: 'স্প্রীড মার্চে অংশগ্রহণকারী সকল সদস্য',
    accentColor: 'emerald',
  },
  notAtnd: {
    key: 'notAtnd',
    shortLabel: 'NOT ATND',
    banglaTitle: 'স্প্রীড মার্চ অংশগ্রহণ না করা পার্টির নামীয় তালিকা',
    description: 'স্প্রীড মার্চে অংশগ্রহণ না করা সদস্যদের নামীয় তালিকা ও কারন',
    accentColor: 'rose',
  },
  summary1st: {
    key: 'summary1st',
    shortLabel: '1st (SUMMARY)',
    banglaTitle: '১ম বার স্প্রীড মার্চ সম্পন্নকারী নমিনাল তালিকা',
    description: 'উক্ত বছরে ১ বার স্প্রীড মার্চ সম্পন্নকারী সদস্যবৃন্দ',
    accentColor: 'sky',
  },
  summary2nd: {
    key: 'summary2nd',
    shortLabel: '2nd (SUMMARY)',
    banglaTitle: '২য় বার স্প্রীড মার্চ সম্পন্নকারী নমিনাল তালিকা',
    description: 'উক্ত বছরে ২ বার স্প্রীড মার্চ সম্পন্নকারী সদস্যবৃন্দ',
    accentColor: 'emerald',
  },
  summary3rd: {
    key: 'summary3rd',
    shortLabel: '3rd (SUMMARY)',
    banglaTitle: '৩য় বার স্প্রীড মার্চ সম্পন্নকারী নমিনাল তালিকা',
    description: 'উক্ত বছরে ৩ বার স্প্রীড মার্চ সম্পন্নকারী সদস্যবৃন্দ',
    accentColor: 'indigo',
  },
  summary4th: {
    key: 'summary4th',
    shortLabel: '4th (SUMMARY)',
    banglaTitle: '৪র্থ বার স্প্রীড মার্চ সম্পন্নকারী নমিনাল তালিকা',
    description: 'উক্ত বছরে ৪ বার স্প্রীড মার্চ সম্পন্নকারী সদস্যবৃন্দ',
    accentColor: 'amber',
  },
  summary5th: {
    key: 'summary5th',
    shortLabel: '5th (SUMMARY)',
    banglaTitle: '৫ম বার স্প্রীড মার্চ সম্পন্নকারী নমিনাল তালিকা',
    description: 'উক্ত বছরে ৫+ বার স্প্রীড মার্চ সম্পন্নকারী সদস্যবৃন্দ',
    accentColor: 'rose',
  },
};

export interface SpdMarchYearStateSnapshot {
  year: string;
  title: string;
  date: string; // YYYY-MM-DD
  rows: SpdMarchBatteryRow[];
  nonAttended: SpdMarchNonAttendedEntry[];
  catCSnkNos?: string[];
  exemptedSnkNos?: string[];
  over45SnkNos?: string[];
  updatedAt?: string;
}

export const computeSpdMarchRow = (
  row: SpdMarchBatteryRow
): SpdMarchComputedBatteryRow => {
  const attsOsl = Number(row.attsOsl) || 0;
  const msn = Number(row.msn) || 0;
  const catC = Number(row.catC) || 0;
  const exempted = Number(row.exempted) || 0;
  const over45 = Number(row.over45) || 0;
  const offr = Number(row.offr) || 0;
  const totalOut = attsOsl + msn + catC + exempted + over45 + offr;
  const posted = Number(row.posted) || 0;
  const present = Math.max(0, posted - totalOut);
  const summary1st = Number(row.summary1st) || 0;
  const summary2nd = Number(row.summary2nd) || 0;
  const summary3rd = Number(row.summary3rd) || 0;
  const summary4th = Number(row.summary4th) || 0;
  const summary5th = Number(row.summary5th) || 0;
  const atnd = Number(row.atnd) || 0;
  const notAtnd = Math.max(0, present - atnd);

  return {
    ...row,
    posted,
    attsOsl,
    msn,
    catC,
    exempted,
    over45,
    offr,
    totalOut,
    present,
    atnd,
    notAtnd,
    summary1st,
    summary2nd,
    summary3rd,
    summary4th,
    summary5th,
  };
};

export const computeSpdMarchTotalRow = (
  rows: SpdMarchBatteryRow[]
): SpdMarchComputedBatteryRow => {
  const computed = rows.map(computeSpdMarchRow);
  return computed.reduce<SpdMarchComputedBatteryRow>(
    (acc, r) => ({
      battery: acc.battery,
      posted: acc.posted + r.posted,
      attsOsl: acc.attsOsl + r.attsOsl,
      msn: acc.msn + r.msn,
      catC: acc.catC + r.catC,
      exempted: acc.exempted + r.exempted,
      over45: acc.over45 + r.over45,
      offr: acc.offr + r.offr,
      totalOut: acc.totalOut + r.totalOut,
      present: acc.present + r.present,
      atnd: acc.atnd + r.atnd,
      notAtnd: acc.notAtnd + r.notAtnd,
      summary1st: acc.summary1st + r.summary1st,
      summary2nd: acc.summary2nd + r.summary2nd,
      summary3rd: acc.summary3rd + r.summary3rd,
      summary4th: acc.summary4th + r.summary4th,
      summary5th: acc.summary5th + r.summary5th,
      rmk: '',
    }),
    {
      battery: 'HQ Bty',
      posted: 0,
      attsOsl: 0,
      msn: 0,
      catC: 0,
      exempted: 0,
      over45: 0,
      offr: 0,
      totalOut: 0,
      present: 0,
      atnd: 0,
      notAtnd: 0,
      summary1st: 0,
      summary2nd: 0,
      summary3rd: 0,
      summary4th: 0,
      summary5th: 0,
      rmk: '',
    }
  );
};

export const isExplicitExemptedPersonnel = (
  p: Personnel,
  explicitExemptedSnkNos: string[] = []
): boolean => {
  if (isNCERank(p.rk, p.trade) || isNCURank(p.rk, p.trade) || isRCORank(p.rk, p.trade)) {
    return true;
  }
  const snkLower = (p.snkNo || p.id || '').trim().toLowerCase();
  if (
    snkLower &&
    explicitExemptedSnkNos.some((s) => s.trim().toLowerCase() === snkLower)
  ) {
    return true;
  }
  const fields = [p.statusDetails || '', p.outOfUnitRemarks || '', p.remarks || ''];
  return fields.some((val) => /exempt/i.test(val));
};

export const buildSpdMarchTitleForYear = (year: string): string => {
  return `SPEED MARCH STATE–${year}`;
};

export const buildSpdMarchRowsFromLiveDatabase = (
  personnelList: Personnel[],
  existingRows: SpdMarchBatteryRow[],
  yearRecords: TrgRecord[],
  nonAttended: SpdMarchNonAttendedEntry[] = [],
  explicitCatCSnkNos: string[] = [],
  explicitExemptedSnkNos: string[] = [],
  explicitOver45SnkNos: string[] = []
): SpdMarchBatteryRow[] => {
  const existingMap = new Map(existingRows.map((r) => [r.battery, r]));
  const soldierCountByKey = new Map<string, { bty: SpdMarchBatteryKey; count: number }>();

  yearRecords.forEach((rec) => {
    const snk = (rec.snkNo || '').trim().toLowerCase();
    const pid = (rec.personnelId || '').trim().toLowerCase();
    const key = snk || pid || `${rec.name.trim().toLowerCase()}__${rec.battery}`;
    const normBty = (normalizeBattery(rec.battery || '') || 'P Bty') as SpdMarchBatteryKey;
    const prev = soldierCountByKey.get(key);
    soldierCountByKey.set(key, {
      bty: SPD_MARCH_BATTERY_ORDER.includes(normBty) ? normBty : prev?.bty || 'HQ Bty',
      count: (prev?.count || 0) + 1,
    });
  });

  return SPD_MARCH_BATTERY_ORDER.map((bty) => {
    const prev = existingMap.get(bty);
    const btyPers = (personnelList || []).filter((p) => {
      const norm = normalizeBattery(p.battery || '');
      if (norm !== bty) return false;
      const isCiv = p.status === 'Civilian' || p.rk === 'Civilian' || p.trade === 'Civilian';
      const isEre = p.status === 'ERE' || p.outOfUnitCategory === 'ERE';
      return !isCiv && !isEre;
    });

    let posted = btyPers.length;
    let attsOsl = 0;
    let msn = 0;
    let catC = 0;
    let exempted = 0;
    let over45 = 0;
    let offr = 0;

    btyPers.forEach((p) => {
      if (isOfficerRank(p.rk)) {
        offr++;
      } else if (isExplicitExemptedPersonnel(p, explicitExemptedSnkNos)) {
        exempted++;
      } else if (isExplicitOver45Personnel(p, explicitOver45SnkNos)) {
        over45++;
      } else if (isExplicitCatCPersonnel(p, explicitCatCSnkNos)) {
        catC++;
      } else if (p.status === 'Msn' || p.outOfUnitCategory === 'Msn') {
        msn++;
      } else if (
        p.status === 'Att' ||
        p.outOfUnitCategory === 'Att' ||
        p.status === 'Attached Out' ||
        p.status === 'AWOL' ||
        p.status === 'AWOL/OSL'
      ) {
        attsOsl++;
      }
    });

    if (posted === 0 && prev) {
      posted = prev.posted;
      attsOsl = prev.attsOsl;
      msn = prev.msn;
      catC = prev.catC;
      exempted = prev.exempted;
      over45 = prev.over45;
      offr = prev.offr;
    }

    const totalOut = attsOsl + msn + catC + exempted + over45 + offr;
    const present = Math.max(0, posted - totalOut);

    let s1 = 0;
    let s2 = 0;
    let s3 = 0;
    let s4 = 0;
    let s5 = 0;
    soldierCountByKey.forEach((val) => {
      if (val.bty !== bty) return;
      if (val.count === 1) s1++;
      else if (val.count === 2) s2++;
      else if (val.count === 3) s3++;
      else if (val.count === 4) s4++;
      else if (val.count >= 5) s5++;
    });

    const totalFromRecords = s1 + s2 + s3 + s4 + s5;
    const btyNaCount = nonAttended.filter((n) => n.battery === bty).length;

    const summary1st = totalFromRecords > 0 ? s1 : prev?.summary1st ?? 0;
    const summary2nd = totalFromRecords > 0 ? s2 : prev?.summary2nd ?? 0;
    const summary3rd = totalFromRecords > 0 ? s3 : prev?.summary3rd ?? 0;
    const summary4th = totalFromRecords > 0 ? s4 : prev?.summary4th ?? 0;
    const summary5th = totalFromRecords > 0 ? s5 : prev?.summary5th ?? 0;

    let atnd = prev?.atnd ?? Math.max(0, present - btyNaCount);
    if (totalFromRecords > 0) {
      atnd = totalFromRecords;
    } else if (btyNaCount > 0) {
      atnd = Math.max(0, present - btyNaCount);
    }

    return {
      battery: bty,
      posted,
      attsOsl,
      msn,
      catC,
      exempted,
      over45,
      offr,
      atnd,
      summary1st,
      summary2nd,
      summary3rd,
      summary4th,
      summary5th,
      rmk: prev?.rmk || '',
    };
  });
};

export const createEmptySpdMarchYearState = (
  year: string
): SpdMarchYearStateSnapshot => ({
  year,
  title: buildSpdMarchTitleForYear(year),
  date: `${year}-09-14`,
  rows: SPD_MARCH_BATTERY_ORDER.map((battery) => ({
    battery,
    posted: 0,
    attsOsl: 0,
    msn: 0,
    catC: 0,
    exempted: 0,
    over45: 0,
    offr: 0,
    atnd: 0,
    summary1st: 0,
    summary2nd: 0,
    summary3rd: 0,
    summary4th: 0,
    summary5th: 0,
    rmk: '',
  })),
  nonAttended: [],
  catCSnkNos: [],
  exemptedSnkNos: [],
  over45SnkNos: [],
});

/**
 * Exact Seed Data from uploaded official Speed March State document:
 * `SPEED MARCH STATE–2025` (DATE: 14-09-2026)
 */
export const INITIAL_SPD_MARCH_STATE_2026: SpdMarchYearStateSnapshot = {
  year: '2026',
  title: 'SPEED MARCH STATE–2025',
  date: '2026-09-14',
  catCSnkNos: ['1227853', '1244557', '1228694', '1227007', '1228139', '1228218'],
  exemptedSnkNos: [],
  over45SnkNos: [],
  rows: [
    {
      battery: 'P Bty',
      posted: 146,
      attsOsl: 13,
      msn: 7,
      catC: 4,
      exempted: 0,
      over45: 1,
      offr: 2,
      atnd: 114,
      summary1st: 56,
      summary2nd: 46,
      summary3rd: 12,
      summary4th: 0,
      summary5th: 0,
      rmk: '',
    },
    {
      battery: 'Q Bty',
      posted: 143,
      attsOsl: 14,
      msn: 4,
      catC: 2,
      exempted: 0,
      over45: 1,
      offr: 1,
      atnd: 115,
      summary1st: 42,
      summary2nd: 60,
      summary3rd: 11,
      summary4th: 2,
      summary5th: 0,
      rmk: '',
    },
    {
      battery: 'R Bty',
      posted: 142,
      attsOsl: 12,
      msn: 2,
      catC: 8,
      exempted: 0,
      over45: 2,
      offr: 2,
      atnd: 104,
      summary1st: 23,
      summary2nd: 28,
      summary3rd: 35,
      summary4th: 17,
      summary5th: 0,
      rmk: '',
    },
    {
      battery: 'HQ Bty',
      posted: 120,
      attsOsl: 8,
      msn: 1,
      catC: 0,
      exempted: 13,
      over45: 1,
      offr: 7,
      atnd: 84,
      summary1st: 31,
      summary2nd: 39,
      summary3rd: 14,
      summary4th: 0,
      summary5th: 0,
      rmk: '',
    },
    {
      battery: 'EME',
      posted: 12,
      attsOsl: 0,
      msn: 0,
      catC: 0,
      exempted: 0,
      over45: 1,
      offr: 0,
      atnd: 10,
      summary1st: 1,
      summary2nd: 5,
      summary3rd: 4,
      summary4th: 1,
      summary5th: 0,
      rmk: '',
    },
  ],
  nonAttended: [
    {
      id: 'spd-na-2026-01',
      serialOrder: 1,
      snkNo: '1231935',
      rankTradeBn: 'কর্পোঃ (ওসিইউ)',
      nameBn: 'মোঃ খায়রুল ইসলাম',
      battery: 'P Bty',
      reasonBn: 'পায়ে সমস্যা',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-02',
      serialOrder: 2,
      snkNo: '1238014',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (টিএ)',
      nameBn: 'মোঃ মারুফ মিয়া',
      battery: 'P Bty',
      reasonBn: 'লিগারমেন্ট ছিড়া',
      locationBn: 'পিলিভ(১৬-০৯-২৬)',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-03',
      serialOrder: 3,
      snkNo: '1244486',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'মোঃ শাওন শিকদার',
      battery: 'P Bty',
      reasonBn: 'এ্যাথলেটিক্স',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-04',
      serialOrder: 4,
      rankTradeBn: 'সার্জেন্ট (গানার)',
      nameBn: 'মোঃ রাজিব উদ্দিন',
      battery: 'P Bty',
      reasonBn: '',
      locationBn: 'পিলিভ(২৩-০৯-২৬)',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-05',
      serialOrder: 5,
      snkNo: '1247176',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ রুহুল আমিন',
      battery: 'P Bty',
      reasonBn: '',
      locationBn: 'এফডিএমএন',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-06',
      serialOrder: 6,
      snkNo: '1225491',
      rankTradeBn: 'সার্জেন্ট (গানার)',
      nameBn: 'মোঃ আকরামউদ্দৌলা',
      battery: 'Q Bty',
      reasonBn: '',
      locationBn: 'পিলিভ(২০-০৯-২৬)',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-07',
      serialOrder: 7,
      snkNo: '1233662',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ওসিইউ)',
      nameBn: 'মোঃ মনজুর ইসলাম',
      battery: 'Q Bty',
      reasonBn: 'পিএলআইডি (ক্যাটাঃ সি রিকমেন্ড)',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-08',
      serialOrder: 8,
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ জিহাদ আহমেদ',
      battery: 'Q Bty',
      reasonBn: '',
      locationBn: 'এফডিএমএন',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-09',
      serialOrder: 9,
      snkNo: '1239729',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ তৌহিদ ইসলাম',
      battery: 'Q Bty',
      reasonBn: '',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-10',
      serialOrder: 10,
      snkNo: '1247075',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ আরিফুল ইসলাম',
      battery: 'Q Bty',
      reasonBn: 'লিগারমেন্ট অপারেশন',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-11',
      serialOrder: 11,
      snkNo: '1248464',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ মনির হোসেন',
      battery: 'Q Bty',
      reasonBn: 'এ্যাথলেটিক্স',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-12',
      serialOrder: 12,
      snkNo: '1230978',
      rankTradeBn: 'কর্পোঃ (টিএ)',
      nameBn: 'মোঃ মোনারুল',
      battery: 'R Bty',
      reasonBn: 'লিগারমেন্ট ছিড়া',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-13',
      serialOrder: 13,
      snkNo: '1233199',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ওসিইউ)',
      nameBn: 'মোঃ রাকিব হাসান',
      battery: 'R Bty',
      reasonBn: 'লিগারমেন্ট ছিড়া',
      locationBn: 'এসিএন্ডএস',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-14',
      serialOrder: 14,
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'সৌমিক হাসান নুর',
      battery: 'R Bty',
      reasonBn: 'এসিএল অপারেশন',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-15',
      serialOrder: 15,
      snkNo: '1229580',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ডিএমটি)',
      nameBn: 'মোঃ মোস্তাক আহম্মেদ',
      battery: 'R Bty',
      reasonBn: 'পাইলস অপারেশন',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-16',
      serialOrder: 16,
      snkNo: '1235169',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ডিএমটি)',
      nameBn: 'মোঃ সালাউদ্দিন',
      battery: 'R Bty',
      reasonBn: 'পিএলআইডি',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-17',
      serialOrder: 17,
      snkNo: '1240813',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'শাহারিয়ার হোসেন',
      battery: 'R Bty',
      reasonBn: 'পিএলআইডি',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-18',
      serialOrder: 18,
      snkNo: '1241691',
      rankTradeBn: 'সৈনিক (ডিএমটি)',
      nameBn: 'আশিকুর রহমান',
      battery: 'R Bty',
      reasonBn: 'পিএলআইডি',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-19',
      serialOrder: 19,
      rankTradeBn: 'সার্জেন্ট (গানার)',
      nameBn: 'মোঃ আব্দুল বাছেদ',
      battery: 'R Bty',
      reasonBn: 'ইআরই হতে আগমন',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-20',
      serialOrder: 20,
      snkNo: '1229540',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'মোঃ আব্দুল আলীম',
      battery: 'R Bty',
      reasonBn: 'পিএলআইডি (ক্যাটাঃ সি রিকমেন্ড)',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-21',
      serialOrder: 21,
      snkNo: '1230950',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'আশরাফুল আলম',
      battery: 'R Bty',
      reasonBn: 'এ্যাথলেটিক্স',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-22',
      serialOrder: 22,
      snkNo: '1231412',
      rankTradeBn: 'কর্পোঃ (গানার)',
      nameBn: 'মোঃ আসাদুর রহমান',
      battery: 'R Bty',
      reasonBn: 'এ্যাথলেটিক্স',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-23',
      serialOrder: 23,
      snkNo: '1242808',
      rankTradeBn: 'সৈনিক (গানার)',
      nameBn: 'মোঃ সুজন মিয়া',
      battery: 'R Bty',
      reasonBn: 'এসিএল অপারেশন',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-24',
      serialOrder: 24,
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ রাসেদ হোসেন',
      battery: 'HQ Bty',
      reasonBn: 'এ্যাথলেটিক্স',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-25',
      serialOrder: 25,
      snkNo: '1237446',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (ওসিইউ)',
      nameBn: 'মোঃ মুরাদ মিয়া',
      battery: 'HQ Bty',
      reasonBn: 'এ্যাথলেটিক্স',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-26',
      serialOrder: 26,
      snkNo: '1239287',
      rankTradeBn: 'সৈনিক কুক (ইউ)',
      nameBn: 'মোঃ নোবেল আহমেদ',
      battery: 'HQ Bty',
      reasonBn: '',
      locationBn: 'এফডিএমএন',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-27',
      serialOrder: 27,
      snkNo: '1241206',
      rankTradeBn: 'সৈনিক কুক (মেস)',
      nameBn: 'মোঃ আকবর হোসেন',
      battery: 'HQ Bty',
      reasonBn: '',
      locationBn: 'জিওসি বাংলো',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-28',
      serialOrder: 28,
      snkNo: '1245360',
      rankTradeBn: 'সৈনিক (ওসিইউ)',
      nameBn: 'মোঃ শহিদুল ইসলাম',
      battery: 'HQ Bty',
      reasonBn: 'লিগারমেন্ট সমস্যা',
      locationBn: 'হাজির',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-29',
      serialOrder: 29,
      snkNo: '1236899',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (গানার)',
      nameBn: 'মোঃ দিদারুল আলম',
      battery: 'HQ Bty',
      reasonBn: 'নতুন বদলী আগমন',
      locationBn: '১০ আর্টিঃ ব্রিগেড',
      remarksBn: '',
    },
    {
      id: 'spd-na-2026-30',
      serialOrder: 30,
      snkNo: '2415846',
      rankTradeBn: 'ল্যাঃ কর্পোঃ (আরএমটি)',
      nameBn: 'মোঃ সাদ্দাম হোসেন',
      battery: 'EME',
      reasonBn: 'ব্রেন টিউমার',
      locationBn: 'হাজির',
      remarksBn: '',
    },
  ],
};

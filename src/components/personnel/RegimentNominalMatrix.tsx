import React, { useMemo } from 'react';
import {
  Personnel,
  Battery,
  AuthEstablishmentItem,
  isOfficerRank,
  isJCORank,
  isRCORank,
  isCivilianRank,
  normalizeBattery,
  matchesBatteryFilter,
} from '../../types';

export type MatrixMilitaryBattery = 'P Bty' | 'Q Bty' | 'R Bty' | 'HQ Bty' | 'EME';

export type MatrixSubUnitScope =
  | MatrixMilitaryBattery
  | 'REGT_EX_WKSP'
  | 'G_TOTAL';

export type MatrixCatScope = 'ALL' | 'OFFR' | 'JCO' | 'RCO' | 'OR';

export type MatrixColKey =
  | 'ERE'
  | 'POSTED'
  | 'ATTS'
  | 'MSN'
  | 'OUT_OF_UNIT'
  | 'HELD'
  | 'P_LVE'
  | 'C_LVE'
  | 'CMH'
  | 'OSL'
  | 'COURSE'
  | 'COMD'
  | 'TOTAL_OUT'
  | 'PRESENT_IN_UNIT';

export interface ActiveMatrixSelection {
  subUnit: MatrixSubUnitScope;
  cat: MatrixCatScope;
  col: MatrixColKey;
  label: string;
}

const REGIMENT_COMBAT_BATTERIES: Battery[] = ['P Bty', 'Q Bty', 'R Bty', 'HQ Bty'];

export const getMatrixCat = (p: Personnel): 'OFFR' | 'JCO' | 'RCO' | 'OR' => {
  if (isOfficerRank(p.rk)) return 'OFFR';
  if (isJCORank(p.rk)) return 'JCO';
  if (isRCORank(p.rk, p.trade)) return 'RCO';
  return 'OR';
};

export const isMilitaryNominalMember = (p: Personnel): boolean => {
  if (!p) return false;
  if (isCivilianRank(p.rk, p.trade)) return false;
  if (normalizeBattery(p.battery) === 'Civilian') return false;
  return true;
};

export const matchesMatrixColumn = (p: Personnel, col: MatrixColKey): boolean => {
  if (!isMilitaryNominalMember(p)) return false;

  const isEre = p.outOfUnitCategory === 'ERE' || p.status === 'ERE';
  if (col === 'ERE') return isEre;
  if (isEre) return false;

  if (col === 'POSTED') return true;

  const isAtts =
    p.outOfUnitCategory === 'Att' ||
    (!p.outOfUnitCategory && (p.status === 'Att' || p.status === 'Attached Out'));
  const isMsn = p.outOfUnitCategory === 'Msn' || (!p.outOfUnitCategory && p.status === 'Msn');
  const isOutOfUnit = isAtts || isMsn;

  if (col === 'ATTS') return isAtts;
  if (col === 'MSN') return isMsn;
  if (col === 'OUT_OF_UNIT') return isOutOfUnit;

  const isHeld = !isOutOfUnit;
  if (col === 'HELD') return isHeld;
  if (!isHeld) return false;

  const isPLve =
    p.outOfUnitCategory === 'P/Lve' ||
    (!p.outOfUnitCategory && (p.status === 'P/Lve' || (p.status === 'Leave' && p.leaveType !== 'C/Lve')));
  const isCLve =
    p.outOfUnitCategory === 'C/Lve' ||
    (!p.outOfUnitCategory && (p.status === 'C/Lve' || (p.status === 'Leave' && p.leaveType === 'C/Lve')));
  const isCmh =
    p.outOfUnitCategory === 'CMH' ||
    (!p.outOfUnitCategory && (p.status === 'CMH' || p.status === 'CMH/Sick'));
  const isOsl = !p.outOfUnitCategory && (p.status === 'AWOL' || p.status === 'AWOL/OSL');
  const isCourse =
    p.outOfUnitCategory === 'Course' ||
    (!p.outOfUnitCategory && (p.status === 'Course' || p.status === 'Course/Trg'));
  const isComd =
    p.outOfUnitCategory === 'Comd' ||
    p.outOfUnitCategory === 'FDMN' ||
    (!p.outOfUnitCategory &&
      (p.status === 'Comd' || p.status === 'FDMN' || p.status === 'Temp Duty' || Boolean(p.comdAssignment)));

  if (col === 'P_LVE') return isPLve;
  if (col === 'C_LVE') return isCLve;
  if (col === 'CMH') return isCmh;
  if (col === 'OSL') return isOsl;
  if (col === 'COURSE') return isCourse;
  if (col === 'COMD') return isComd;

  const isTotalOut = isPLve || isCLve || isCmh || isOsl || isCourse || isComd;
  if (col === 'TOTAL_OUT') return isTotalOut;

  return !isTotalOut; // PRESENT_IN_UNIT
};

export const matchesMatrixSelection = (p: Personnel, sel: ActiveMatrixSelection): boolean => {
  if (!isMilitaryNominalMember(p)) return false;

  if (sel.subUnit === 'REGT_EX_WKSP') {
    const nb = normalizeBattery(p.battery) as Battery;
    if (!REGIMENT_COMBAT_BATTERIES.includes(nb)) return false;
  } else if (sel.subUnit !== 'G_TOTAL') {
    if (!matchesBatteryFilter(p.battery, sel.subUnit)) return false;
  }

  if (sel.cat !== 'ALL' && getMatrixCat(p) !== sel.cat) return false;

  return matchesMatrixColumn(p, sel.col);
};

interface MatrixRowMetrics {
  auth: number;
  ERE: number;
  POSTED: number;
  ATTS: number;
  MSN: number;
  OUT_OF_UNIT: number;
  HELD: number;
  P_LVE: number;
  C_LVE: number;
  CMH: number;
  OSL: number;
  COURSE: number;
  COMD: number;
  TOTAL_OUT: number;
  PRESENT_IN_UNIT: number;
}

const MATRIX_COLS: {
  key: MatrixColKey;
  label: string;
  subLabel?: string;
  accent?: 'slate' | 'amber' | 'sky' | 'rose' | 'emerald' | 'violet';
}[] = [
  { key: 'ERE', label: 'ERE', accent: 'violet' },
  { key: 'POSTED', label: 'POSTED' },
  { key: 'ATTS', label: 'ATTS', accent: 'amber' },
  { key: 'MSN', label: 'MSN', accent: 'sky' },
  { key: 'OUT_OF_UNIT', label: 'OUT OF', subLabel: 'UNIT', accent: 'amber' },
  { key: 'HELD', label: 'HELD' },
  { key: 'P_LVE', label: 'P Lve+', subLabel: 'Med Lve' },
  { key: 'C_LVE', label: 'C Lve+', subLabel: 'N/p' },
  { key: 'CMH', label: 'CMH', accent: 'rose' },
  { key: 'OSL', label: 'OSL', accent: 'rose' },
  { key: 'COURSE', label: 'Course' },
  { key: 'COMD', label: 'Comd' },
  { key: 'TOTAL_OUT', label: 'TOTAL', subLabel: 'OUT', accent: 'rose' },
  { key: 'PRESENT_IN_UNIT', label: 'PRESENT', subLabel: 'IN UNIT', accent: 'emerald' },
];

const COL_LABEL_MAP: Record<MatrixColKey, string> = {
  ERE: 'ERE',
  POSTED: 'POSTED',
  ATTS: 'ATTS',
  MSN: 'MSN',
  OUT_OF_UNIT: 'OUT OF UNIT',
  HELD: 'HELD',
  P_LVE: 'P Lve+Med Lve',
  C_LVE: 'C Lve+N/p',
  CMH: 'CMH',
  OSL: 'OSL',
  COURSE: 'Course',
  COMD: 'Comd / FDMN',
  TOTAL_OUT: 'TOTAL OUT',
  PRESENT_IN_UNIT: 'PRESENT IN UNIT',
};

const SUBUNIT_DISPLAY: Record<MatrixSubUnitScope, string> = {
  'P Bty': 'P',
  'Q Bty': 'Q',
  'R Bty': 'R',
  'HQ Bty': 'HQ',
  EME: 'WKSP',
  REGT_EX_WKSP: 'Total',
  G_TOTAL: 'G/TOTAL',
};

const SUBUNIT_FULL_LABEL: Record<MatrixSubUnitScope, string> = {
  'P Bty': 'P Bty',
  'Q Bty': 'Q Bty',
  'R Bty': 'R Bty',
  'HQ Bty': 'HQ Bty',
  EME: 'WKSP (EME)',
  REGT_EX_WKSP: 'Regt Total (P+Q+R+HQ)',
  G_TOTAL: 'Grand Total (Full Regt)',
};

const computeMetrics = (list: Personnel[], auth: number): MatrixRowMetrics => {
  const m: MatrixRowMetrics = {
    auth,
    ERE: 0,
    POSTED: 0,
    ATTS: 0,
    MSN: 0,
    OUT_OF_UNIT: 0,
    HELD: 0,
    P_LVE: 0,
    C_LVE: 0,
    CMH: 0,
    OSL: 0,
    COURSE: 0,
    COMD: 0,
    TOTAL_OUT: 0,
    PRESENT_IN_UNIT: 0,
  };
  list.forEach((p) => {
    // ERE is tracked independently between AUTH and POSTED — never added to or subtracted from POSTED or other columns
    if (matchesMatrixColumn(p, 'ERE')) {
      m.ERE++;
      return;
    }
    if (!matchesMatrixColumn(p, 'POSTED')) return;
    m.POSTED++;
    if (matchesMatrixColumn(p, 'ATTS')) {
      m.ATTS++;
      m.OUT_OF_UNIT++;
      return;
    }
    if (matchesMatrixColumn(p, 'MSN')) {
      m.MSN++;
      m.OUT_OF_UNIT++;
      return;
    }
    m.HELD++;
    if (matchesMatrixColumn(p, 'P_LVE')) {
      m.P_LVE++;
      m.TOTAL_OUT++;
    } else if (matchesMatrixColumn(p, 'C_LVE')) {
      m.C_LVE++;
      m.TOTAL_OUT++;
    } else if (matchesMatrixColumn(p, 'CMH')) {
      m.CMH++;
      m.TOTAL_OUT++;
    } else if (matchesMatrixColumn(p, 'OSL')) {
      m.OSL++;
      m.TOTAL_OUT++;
    } else if (matchesMatrixColumn(p, 'COURSE')) {
      m.COURSE++;
      m.TOTAL_OUT++;
    } else if (matchesMatrixColumn(p, 'COMD')) {
      m.COMD++;
      m.TOTAL_OUT++;
    } else {
      m.PRESENT_IN_UNIT++;
    }
  });
  return m;
};

interface RegimentNominalMatrixProps {
  personnelList: Personnel[];
  authEstablishmentList: AuthEstablishmentItem[];
  activeSelection: ActiveMatrixSelection | null;
  onSelectCell: (selection: ActiveMatrixSelection | null) => void;
  isLight: boolean;
}

export const RegimentNominalMatrix: React.FC<RegimentNominalMatrixProps> = ({
  personnelList,
  authEstablishmentList,
  activeSelection,
  onSelectCell,
  isLight,
}) => {
  const getAuthBreakdown = (bty: Battery, emeHasOffr: boolean) => {
    const item = authEstablishmentList.find((a) => a.subUnit === bty);
    if (bty === 'HQ Bty') {
      const offr = item?.offr ?? 9;
      const jco = item?.jco ?? 5;
      const rawOr = item?.or ?? 121;
      const rco = 1;
      const or = Math.max(0, rawOr - rco);
      return { offr, jco, rco, or, total: offr + jco + rco + or };
    }
    if (bty === 'EME') {
      const total = item?.total ?? item?.authorized ?? 29;
      if (emeHasOffr) {
        const offr = item?.offr ?? 0;
        const jco = item?.jco ?? 1;
        const or = Math.max(0, total - offr - jco);
        return { offr, jco, rco: 0, or, total };
      }
      const jco = item && item.jco && item.jco > 0 ? item.jco : 1;
      const or = Math.max(0, total - jco);
      return { offr: 0, jco, rco: 0, or, total };
    }
    const offr = item?.offr ?? 4;
    const jco = item?.jco ?? 3;
    const or = item?.or ?? 151;
    return { offr, jco, rco: 0, or, total: item?.total ?? offr + jco + or };
  };

  const matrixStructure = useMemo(() => {
    const military = personnelList.filter(isMilitaryNominalMember);
    const emeOffrCount = military.filter(
      (p) => matchesBatteryFilter(p.battery, 'EME') && getMatrixCat(p) === 'OFFR'
    ).length;

    const buildBatteryBlock = (bty: MatrixMilitaryBattery) => {
      const btyMembers = military.filter((p) => matchesBatteryFilter(p.battery, bty));
      const auth = getAuthBreakdown(bty, emeOffrCount > 0);

      const catDefs: { cat: 'OFFR' | 'JCO' | 'RCO' | 'OR'; label: string; authVal: number }[] = [];
      if (bty !== 'EME' || emeOffrCount > 0) {
        catDefs.push({ cat: 'OFFR', label: 'OFFR', authVal: auth.offr });
      }
      catDefs.push({ cat: 'JCO', label: 'JCO', authVal: auth.jco });
      if (bty === 'HQ Bty') {
        catDefs.push({ cat: 'RCO', label: 'RCO', authVal: auth.rco });
      }
      catDefs.push({ cat: 'OR', label: 'OR', authVal: auth.or });

      const catRows = catDefs.map((cd) => ({
        cat: cd.cat,
        label: cd.label,
        metrics: computeMetrics(
          btyMembers.filter((p) => getMatrixCat(p) === cd.cat),
          cd.authVal
        ),
      }));

      const totalRow = {
        cat: 'ALL' as MatrixCatScope,
        label: `${SUBUNIT_DISPLAY[bty]} Total`,
        metrics: computeMetrics(btyMembers, auth.total),
      };

      return { bty, catRows, totalRow };
    };

    const pBlock = buildBatteryBlock('P Bty');
    const qBlock = buildBatteryBlock('Q Bty');
    const rBlock = buildBatteryBlock('R Bty');
    const hqBlock = buildBatteryBlock('HQ Bty');
    const wkspBlock = buildBatteryBlock('EME');

    const regtCombatMembers = military.filter((p) =>
      REGIMENT_COMBAT_BATTERIES.includes(normalizeBattery(p.battery) as Battery)
    );
    const regtCombatAuth =
      pBlock.totalRow.metrics.auth +
      qBlock.totalRow.metrics.auth +
      rBlock.totalRow.metrics.auth +
      hqBlock.totalRow.metrics.auth;
    const regtCombatTotal = computeMetrics(regtCombatMembers, regtCombatAuth);

    const gTotalAuth = regtCombatAuth + wkspBlock.totalRow.metrics.auth;
    const gTotal = computeMetrics(military, gTotalAuth);

    return {
      combatBlocks: [pBlock, qBlock, rBlock, hqBlock],
      regtCombatTotal,
      wkspBlock,
      gTotal,
    };
  }, [personnelList, authEstablishmentList]);

  const handleToggleCell = (subUnit: MatrixSubUnitScope, cat: MatrixCatScope, col: MatrixColKey) => {
    const isSame =
      activeSelection?.subUnit === subUnit &&
      activeSelection?.cat === cat &&
      activeSelection?.col === col;

    if (isSame) {
      onSelectCell(null);
      return;
    }

    const catText = cat === 'ALL' ? 'Total (Offr+JCO+OR)' : cat;
    const label = `${SUBUNIT_FULL_LABEL[subUnit]} · ${catText} · ${COL_LABEL_MAP[col]}`;
    onSelectCell({ subUnit, cat, col, label });
  };

  const borderCls = isLight ? 'border-slate-300' : 'border-slate-700';
  const headerBgCls = isLight ? 'bg-slate-100 text-slate-900' : 'bg-slate-950 text-slate-100';

  const renderMetricCell = (
    subUnit: MatrixSubUnitScope,
    cat: MatrixCatScope,
    col: MatrixColKey,
    value: number,
    isSummaryRow: boolean
  ) => {
    const isSelected =
      activeSelection?.subUnit === subUnit &&
      activeSelection?.cat === cat &&
      activeSelection?.col === col;

    const accentColor =
      col === 'PRESENT_IN_UNIT'
        ? isLight
          ? 'text-emerald-700'
          : 'text-emerald-400'
        : col === 'TOTAL_OUT' || col === 'CMH' || col === 'OSL'
        ? isLight
          ? 'text-rose-700'
          : 'text-rose-400'
        : col === 'OUT_OF_UNIT' || col === 'ATTS'
        ? isLight
          ? 'text-amber-700'
          : 'text-amber-300'
        : col === 'MSN'
        ? isLight
          ? 'text-sky-700'
          : 'text-sky-300'
        : col === 'ERE'
        ? isLight
          ? 'text-violet-700'
          : 'text-violet-300'
        : isLight
        ? 'text-slate-900'
        : 'text-slate-100';

    const showBlankForDetailZero =
      !isSummaryRow &&
      value === 0 &&
      ['ERE', 'ATTS', 'MSN', 'P_LVE', 'C_LVE', 'CMH', 'OSL', 'COURSE', 'COMD'].includes(col);

    return (
      <td
        key={col}
        className={`p-0.5 border ${borderCls} text-center align-middle`}
      >
        <button
          type="button"
          onClick={() => handleToggleCell(subUnit, cat, col)}
          title={`ক্লিক করে ${SUBUNIT_FULL_LABEL[subUnit]} (${cat === 'ALL' ? 'Total' : cat}) — ${COL_LABEL_MAP[col]} তালিকা দেখুন (${value} জন)`}
          className={`w-full min-w-[34px] py-1 px-1 rounded text-xs font-mono tabular-nums transition-all cursor-pointer ${
            isSelected
              ? 'bg-rose-600 text-white font-black ring-2 ring-rose-400 shadow-sm'
              : isSummaryRow
              ? isLight
                ? `font-extrabold ${accentColor} hover:bg-amber-200/70`
                : `font-extrabold ${accentColor} hover:bg-amber-500/20`
              : value > 0
              ? isLight
                ? `font-bold ${accentColor} hover:bg-slate-200/80`
                : `font-semibold ${accentColor} hover:bg-slate-800`
              : isLight
              ? 'text-slate-400 hover:bg-slate-100'
              : 'text-slate-600 hover:bg-slate-800/50'
          }`}
        >
          {showBlankForDetailZero ? '' : value}
        </button>
      </td>
    );
  };

  const renderBatteryBlock = (block: {
    bty: MatrixMilitaryBattery;
    catRows: { cat: 'OFFR' | 'JCO' | 'RCO' | 'OR'; label: string; metrics: MatrixRowMetrics }[];
    totalRow: { cat: MatrixCatScope; label: string; metrics: MatrixRowMetrics };
  }) => {
    const totalRowSpan = block.catRows.length + 1;
    const isSubUnitPostedActive =
      activeSelection?.subUnit === block.bty &&
      activeSelection?.cat === 'ALL' &&
      activeSelection?.col === 'POSTED';

    return (
      <React.Fragment key={block.bty}>
        {block.catRows.map((row, idx) => (
          <tr
            key={`${block.bty}-${row.cat}`}
            className={
              isLight
                ? 'bg-white hover:bg-slate-50/80'
                : 'bg-slate-900/90 hover:bg-slate-800/40'
            }
          >
            {idx === 0 && (
              <td
                rowSpan={totalRowSpan}
                className={`border ${borderCls} px-2 py-1 text-center font-extrabold text-sm align-middle ${
                  isLight ? 'bg-slate-50 text-slate-900' : 'bg-slate-950/70 text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleToggleCell(block.bty, 'ALL', 'POSTED')}
                  title={`ক্লিক করে ${block.bty}-এর মোট তালিকা দেখুন`}
                  className={`w-full py-2 px-1 rounded-md transition-colors cursor-pointer ${
                    isSubUnitPostedActive
                      ? 'bg-rose-600 text-white ring-2 ring-rose-400'
                      : isLight
                      ? 'hover:bg-amber-100 text-slate-900'
                      : 'hover:bg-slate-800 text-white'
                  }`}
                >
                  {SUBUNIT_DISPLAY[block.bty]}
                </button>
              </td>
            )}
            <td
              className={`border ${borderCls} px-2 py-1 text-center font-mono font-bold text-[11px] whitespace-nowrap ${
                isLight ? 'text-slate-700' : 'text-slate-300'
              }`}
            >
              <button
                type="button"
                onClick={() => handleToggleCell(block.bty, row.cat, 'POSTED')}
                title={`${block.bty} ${row.label} তালিকা দেখুন`}
                className={`w-full py-0.5 px-1 rounded cursor-pointer transition-colors ${
                  activeSelection?.subUnit === block.bty &&
                  activeSelection?.cat === row.cat &&
                  activeSelection?.col === 'POSTED'
                    ? 'bg-rose-600 text-white'
                    : isLight
                    ? 'hover:bg-slate-200'
                    : 'hover:bg-slate-800'
                }`}
              >
                {row.label}
              </button>
            </td>
            <td
              className={`border ${borderCls} px-2 py-1 text-center font-mono tabular-nums text-xs font-semibold ${
                isLight ? 'text-slate-600 bg-slate-50/50' : 'text-slate-400 bg-slate-950/30'
              }`}
            >
              {row.metrics.auth}
            </td>
            {MATRIX_COLS.map((c) =>
              renderMetricCell(block.bty, row.cat, c.key, row.metrics[c.key], false)
            )}
          </tr>
        ))}

        {/* Battery Total Row (OFFR + JCO + OR Sum) */}
        <tr
          key={`${block.bty}-total`}
          className={
            isLight
              ? 'bg-amber-50/90 border-b-2 border-slate-400'
              : 'bg-amber-950/25 border-b-2 border-slate-600'
          }
        >
          <td
            className={`border ${borderCls} px-2 py-1 text-center font-mono font-extrabold text-[11px] whitespace-nowrap ${
              isLight ? 'text-amber-950' : 'text-amber-300'
            }`}
          >
            <button
              type="button"
              onClick={() => handleToggleCell(block.bty, 'ALL', 'POSTED')}
              title={`ক্লিক করে ${block.bty}-এর মোট (${block.totalRow.metrics.POSTED} জন) তালিকা দেখুন`}
              className={`w-full py-0.5 px-1.5 rounded cursor-pointer transition-colors ${
                isSubUnitPostedActive
                  ? 'bg-rose-600 text-white'
                  : isLight
                  ? 'hover:bg-amber-200'
                  : 'hover:bg-amber-500/20'
              }`}
            >
              Total
            </button>
          </td>
          <td
            className={`border ${borderCls} px-2 py-1 text-center font-mono tabular-nums text-xs font-extrabold ${
              isLight ? 'text-slate-800' : 'text-slate-200'
            }`}
          >
            {block.totalRow.metrics.auth}
          </td>
          {MATRIX_COLS.map((c) =>
            renderMetricCell(block.bty, 'ALL', c.key, block.totalRow.metrics[c.key], true)
          )}
        </tr>
      </React.Fragment>
    );
  };

  return (
    <div
      className={`rounded-2xl border overflow-hidden shadow-lg ${
        isLight ? 'bg-white border-slate-300' : 'bg-slate-900 border-slate-700'
      }`}
    >
      <div
        className={`px-4 py-2.5 border-b flex flex-wrap items-center justify-between gap-2 ${
          isLight ? 'bg-slate-50 border-slate-200' : 'bg-slate-950/90 border-slate-800'
        }`}
      >
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className={`text-sm font-bold tracking-tight ${isLight ? 'text-slate-900' : 'text-white'}`}>
            Regiment Nominal Strength Matrix
          </h2>
          <span className={`text-xs ${isLight ? 'text-slate-400' : 'text-slate-500'}`}>·</span>
          <span className={`text-xs ${isLight ? 'text-slate-600' : 'text-slate-400'}`}>
            যেকোনো বক্স বা ব্যাটারীর Total-এ ক্লিক করলে নিচে সেই তালিকা দেখাবে
          </span>
        </div>

        {activeSelection && (
          <button
            type="button"
            onClick={() => onSelectCell(null)}
            className={`text-xs font-bold px-2.5 py-1 rounded-lg border cursor-pointer transition-colors ${
              isLight
                ? 'bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100'
                : 'bg-rose-950/60 text-rose-300 border-rose-500/40 hover:bg-rose-900/60'
            }`}
          >
            সব দেখুন (Reset Matrix Filter)
          </button>
        )}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr className={`${headerBgCls} border-b-2 ${isLight ? 'border-slate-400' : 'border-slate-600'}`}>
              <th className={`border ${borderCls} px-2 py-2 text-center font-extrabold text-[11px] tracking-wide`}>
                SUB UNIT
              </th>
              <th className={`border ${borderCls} px-2 py-2 text-center font-extrabold text-[11px] tracking-wide`}>
                CAT
              </th>
              <th className={`border ${borderCls} px-2 py-2 text-center font-extrabold text-[11px] tracking-wide`}>
                AUTH
              </th>
              {MATRIX_COLS.map((c) => (
                <th
                  key={c.key}
                  className={`border ${borderCls} px-1.5 py-2 text-center font-extrabold text-[10px] leading-tight tracking-tight whitespace-nowrap ${
                    c.accent === 'emerald'
                      ? isLight
                        ? 'bg-emerald-50 text-emerald-900'
                        : 'bg-emerald-950/40 text-emerald-300'
                      : c.accent === 'rose'
                      ? isLight
                        ? 'bg-rose-50 text-rose-900'
                        : 'bg-rose-950/30 text-rose-300'
                      : c.accent === 'amber'
                      ? isLight
                        ? 'bg-amber-50 text-amber-900'
                        : 'bg-amber-950/30 text-amber-300'
                      : c.accent === 'sky'
                      ? isLight
                        ? 'bg-sky-50 text-sky-900'
                        : 'bg-sky-950/30 text-sky-300'
                      : c.accent === 'violet'
                      ? isLight
                        ? 'bg-violet-50 text-violet-900'
                        : 'bg-violet-950/40 text-violet-300'
                      : ''
                  }`}
                >
                  <div>{c.label}</div>
                  {c.subLabel && <div>{c.subLabel}</div>}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {/* P, Q, R, HQ Batteries */}
            {matrixStructure.combatBlocks.map(renderBatteryBlock)}

            {/* Total Row (P + Q + R + HQ) */}
            <tr
              className={
                isLight
                  ? 'bg-slate-200/80 font-extrabold border-y-2 border-slate-400'
                  : 'bg-slate-800/90 font-extrabold border-y-2 border-slate-600'
              }
            >
              <td
                colSpan={2}
                className={`border ${borderCls} px-2 py-1.5 text-center font-extrabold text-xs ${
                  isLight ? 'text-slate-900' : 'text-white'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleToggleCell('REGT_EX_WKSP', 'ALL', 'POSTED')}
                  className={`w-full py-0.5 rounded cursor-pointer ${
                    activeSelection?.subUnit === 'REGT_EX_WKSP' &&
                    activeSelection?.col === 'POSTED'
                      ? 'bg-rose-600 text-white'
                      : isLight
                      ? 'hover:bg-slate-300'
                      : 'hover:bg-slate-700'
                  }`}
                >
                  Total (P+Q+R+HQ)
                </button>
              </td>
              <td className={`border ${borderCls} px-2 py-1.5 text-center font-mono tabular-nums font-extrabold`}>
                {matrixStructure.regtCombatTotal.auth}
              </td>
              {MATRIX_COLS.map((c) =>
                renderMetricCell(
                  'REGT_EX_WKSP',
                  'ALL',
                  c.key,
                  matrixStructure.regtCombatTotal[c.key],
                  true
                )
              )}
            </tr>

            {/* WKSP (EME) Block */}
            {renderBatteryBlock(matrixStructure.wkspBlock)}

            {/* G/TOTAL Row */}
            <tr
              className={
                isLight
                  ? 'bg-slate-900 text-white font-black'
                  : 'bg-slate-950 text-white font-black border-t-2 border-rose-500/60'
              }
            >
              <td colSpan={2} className={`border ${borderCls} px-2 py-2 text-center font-black text-xs`}>
                <button
                  type="button"
                  onClick={() => handleToggleCell('G_TOTAL', 'ALL', 'POSTED')}
                  className={`w-full py-0.5 rounded cursor-pointer ${
                    activeSelection?.subUnit === 'G_TOTAL' &&
                    activeSelection?.col === 'POSTED'
                      ? 'bg-rose-600 text-white'
                      : 'hover:bg-slate-800'
                  }`}
                >
                  G/TOTAL
                </button>
              </td>
              <td className={`border ${borderCls} px-2 py-2 text-center font-mono tabular-nums font-black text-slate-200`}>
                {matrixStructure.gTotal.auth}
              </td>
              {MATRIX_COLS.map((c) => {
                const isSelected =
                  activeSelection?.subUnit === 'G_TOTAL' &&
                  activeSelection?.cat === 'ALL' &&
                  activeSelection?.col === c.key;
                const val = matrixStructure.gTotal[c.key];
                return (
                  <td key={c.key} className={`p-0.5 border ${borderCls} text-center`}>
                    <button
                      type="button"
                      onClick={() => handleToggleCell('G_TOTAL', 'ALL', c.key)}
                      title={`Full Regiment — ${COL_LABEL_MAP[c.key]} (${val} জন)`}
                      className={`w-full min-w-[34px] py-1 px-1 rounded text-xs font-mono tabular-nums font-black cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-rose-600 text-white ring-2 ring-rose-400'
                          : c.key === 'PRESENT_IN_UNIT'
                          ? 'text-emerald-400 hover:bg-slate-800'
                          : c.key === 'TOTAL_OUT'
                          ? 'text-rose-400 hover:bg-slate-800'
                          : c.key === 'ERE'
                          ? 'text-violet-300 hover:bg-slate-800'
                          : 'text-white hover:bg-slate-800'
                      }`}
                    >
                      {val}
                    </button>
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
};

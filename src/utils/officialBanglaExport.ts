import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import {
  FamilyManRankGroup,
  FamilyManRecord,
  LeaveManagementRecord,
  LivingCategory,
  Personnel,
} from '../types';
import {
  buildBanglaTitleFromPersonnel,
  formatIsoToBanglaShortDate,
  getRemainingDaysInfo,
  inferRankCategory,
  toBanglaDigits,
} from '../data/familyManSeedData';
import { getRetBanglaBattery } from '../data/retStateSeedData';

const RANK_GROUPS: FamilyManRankGroup[] = ['জেসিও', 'অন্যান্য পদবী', 'এনসি (ই)'];

function padBnCount(n: number): string {
  return toBanglaDigits(String(n).padStart(2, '0'));
}

const fitCellText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  maxW: number
): string => {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxW) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(trimmed + '…').width > maxW) {
    trimmed = trimmed.slice(0, -1);
  }
  return trimmed + '…';
};

const drawUnderlinedCenterText = (
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  font: string
) => {
  ctx.save();
  ctx.font = font;
  ctx.fillStyle = '#000000';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, centerX, y);
  const w = ctx.measureText(text).width;
  ctx.beginPath();
  ctx.lineWidth = 2.2;
  ctx.moveTo(centerX - w / 2, y + 6);
  ctx.lineTo(centerX + w / 2, y + 6);
  ctx.stroke();
  ctx.restore();
};

export type FamilyManPrintScope = 'Out Living' | 'In Living' | 'Both';

export async function downloadFamilyManPdf(params: {
  outLivingRecords: FamilyManRecord[];
  inLivingRecords: FamilyManRecord[];
  printScope: FamilyManPrintScope;
  includeRemainingCol: boolean;
}): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const { outLivingRecords, inLivingRecords, printScope, includeRemainingCol } = params;
  const CW = 1654;
  const CH = 2339;
  const MARGIN_X = 64;
  const TABLE_W = CW - MARGIN_X * 2; // 1526
  const BOTTOM_LIMIT = CH - 64;

  const doc = new jsPDF('portrait', 'pt', 'a4');
  const pdfW = doc.internal.pageSize.getWidth();
  const pdfH = doc.internal.pageSize.getHeight();

  const createPageCanvas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = CW;
    canvas.height = CH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    return { canvas, ctx };
  };

  let hasStartedPage = false;

  const renderSection = (list: FamilyManRecord[], type: LivingCategory) => {
    if (hasStartedPage) {
      doc.addPage();
    }
    hasStartedPage = true;

    const isInLiving = type === 'In Living';
    const headingText = isInLiving
      ? 'সপরিবারে সরকারি পারিবারিক বাসস্থানে বসবাসরত সেনাসদস্যদের তালিকা'
      : 'সপরিবারে সেনানিবাসের বাহিরে বসবাসরত সেনাসদস্যদের তালিকা';
    const serialColHeader = isInLiving ? 'ক্রমিক' : 'ক্রঃ';
    const lastColHeader = isInLiving ? 'বাসা নম্বর' : 'মন্তব্য';

    // Total width = 1526
    const cols = includeRemainingCol
      ? isInLiving
        ? [72, 434, 146, 152, 134, 134, 154, 300]
        : [72, 514, 156, 162, 140, 140, 164, 178]
      : isInLiving
      ? [76, 494, 156, 166, 144, 144, 346]
      : [76, 584, 172, 182, 152, 152, 208];

    const headers: string[][] = includeRemainingCol
      ? [
          [serialColHeader],
          ['সেনা নং, পদবী এবং নাম'],
          ['আবেদন এর', 'তারিখ'],
          ['স্টেশন কর্তৃক', 'বরাদ্দের তারিখ'],
          ['দখলের', 'তারিখ'],
          ['খালির', 'তারিখ'],
          ['শেষ হতে', 'বাকি'],
          [lastColHeader],
        ]
      : [
          [serialColHeader],
          ['সেনা নং, পদবী এবং নাম'],
          ['আবেদন এর', 'তারিখ'],
          ['স্টেশন কর্তৃক', 'বরাদ্দের তারিখ'],
          ['দখলের', 'তারিখ'],
          ['খালির', 'তারিখ'],
          [lastColHeader],
        ];

    const grouped = RANK_GROUPS.map((grp) => ({
      grp,
      items: list.filter(
        (r) => (r.rankCategory || inferRankCategory(r.rk, r.banglaFullTitle)) === grp
      ),
    })).filter((g) => g.items.length > 0);

    let { canvas, ctx } = createPageCanvas();
    let y = 78;

    drawUnderlinedCenterText(
      ctx,
      headingText,
      CW / 2,
      y,
      "700 26px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
    );
    y += 28;

    const headerH = 60;
    const rowH = 38;
    const grpH = 36;
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = '#000000';

    const drawHeader = () => {
      let hx = MARGIN_X;
      cols.forEach((colW, i) => {
        ctx.strokeRect(hx, y, colW, headerH);
        ctx.fillStyle = '#000000';
        ctx.font = "700 18px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = 'center';
        const lines = headers[i];
        if (lines.length === 1) {
          ctx.fillText(lines[0], hx + colW / 2, y + 36);
        } else {
          ctx.fillText(lines[0], hx + colW / 2, y + 25);
          ctx.fillText(lines[1], hx + colW / 2, y + 48);
        }
        hx += colW;
      });
      y += headerH;
    };

    const nextPage = () => {
      doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
      doc.addPage();
      const created = createPageCanvas();
      canvas = created.canvas;
      ctx = created.ctx;
      y = 70;
      drawHeader();
    };

    drawHeader();

    if (grouped.length === 0) {
      ctx.strokeRect(MARGIN_X, y, TABLE_W, 56);
      ctx.font = "500 18px 'Noto Sans Bengali', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillText('এই তালিকায় কোনো সেনাসদস্য নেই।', CW / 2, y + 35);
    } else {
      let runningSerial = 0;
      grouped.forEach(({ grp, items }) => {
        if (y + grpH + rowH > BOTTOM_LIMIT) {
          nextPage();
        }
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(MARGIN_X, y, TABLE_W, grpH);
        ctx.strokeRect(MARGIN_X, y, TABLE_W, grpH);
        ctx.fillStyle = '#000000';
        ctx.font = "700 18px 'Noto Sans Bengali', sans-serif";
        ctx.textAlign = 'left';
        ctx.fillText(`${grp}-${padBnCount(items.length)}`, MARGIN_X + 12, y + 24);
        y += grpH;

        items.forEach((rec) => {
          if (y + rowH > BOTTOM_LIMIT) {
            nextPage();
          }
          runningSerial += 1;
          const titleText =
            rec.banglaFullTitle ||
            buildBanglaTitleFromPersonnel({
              snkNo: rec.snkNo,
              rk: rec.rk,
              trade: rec.trade,
              name: rec.name,
            });
          const lastCell = isInLiving
            ? rec.quarterOrAddress || ''
            : [rec.quarterOrAddress, rec.remarks].filter(Boolean).join(' — ');
          const remaining = getRemainingDaysInfo(rec.expiryDate);

          const cells = includeRemainingCol
            ? [
                `${toBanglaDigits(runningSerial)}।`,
                titleText,
                formatIsoToBanglaShortDate(rec.applicationDate),
                formatIsoToBanglaShortDate(rec.allotmentDate),
                formatIsoToBanglaShortDate(rec.sinceDate),
                formatIsoToBanglaShortDate(rec.expiryDate),
                remaining.daysLeft !== null ? remaining.label : '',
                lastCell,
              ]
            : [
                `${toBanglaDigits(runningSerial)}।`,
                titleText,
                formatIsoToBanglaShortDate(rec.applicationDate),
                formatIsoToBanglaShortDate(rec.allotmentDate),
                formatIsoToBanglaShortDate(rec.sinceDate),
                formatIsoToBanglaShortDate(rec.expiryDate),
                lastCell,
              ];

          let rx = MARGIN_X;
          cols.forEach((colW, cIdx) => {
            ctx.strokeRect(rx, y, colW, rowH);
            ctx.fillStyle = '#000000';
            ctx.font = "500 17px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
            const isLeft = cIdx === 1;
            ctx.textAlign = isLeft ? 'left' : 'center';
            const text = fitCellText(ctx, cells[cIdx], colW - 16);
            ctx.fillText(text, isLeft ? rx + 10 : rx + colW / 2, y + 25);
            rx += colW;
          });
          y += rowH;
        });
      });
    }

    doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
  };

  if (printScope === 'Out Living' || printScope === 'Both') {
    renderSection(outLivingRecords, 'Out Living');
  }
  if (printScope === 'In Living' || printScope === 'Both') {
    renderSection(inLivingRecords, 'In Living');
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const scopeSlug = printScope.replace(/\s+/g, '_');
  doc.save(`Family_Man_State_${scopeSlug}_${dateStr}.pdf`);
}

export function downloadFamilyManExcel(params: {
  outLivingRecords: FamilyManRecord[];
  inLivingRecords: FamilyManRecord[];
  printScope: FamilyManPrintScope;
  includeRemainingCol: boolean;
}): void {
  const { outLivingRecords, inLivingRecords, printScope, includeRemainingCol } = params;
  const wb = XLSX.utils.book_new();

  const buildSheet = (list: FamilyManRecord[], type: LivingCategory) => {
    const isInLiving = type === 'In Living';
    const headingText = isInLiving
      ? 'সপরিবারে সরকারি পারিবারিক বাসস্থানে বসবাসরত সেনাসদস্যদের তালিকা'
      : 'সপরিবারে সেনানিবাসের বাহিরে বসবাসরত সেনাসদস্যদের তালিকা';
    const headerRow = includeRemainingCol
      ? [
          isInLiving ? 'ক্রমিক' : 'ক্রঃ',
          'সেনা নং, পদবী এবং নাম',
          'আবেদন এর তারিখ',
          'স্টেশন কর্তৃক বরাদ্দের তারিখ',
          'দখলের তারিখ',
          'খালির তারিখ',
          'শেষ হতে বাকি',
          isInLiving ? 'বাসা নম্বর' : 'মন্তব্য',
        ]
      : [
          isInLiving ? 'ক্রমিক' : 'ক্রঃ',
          'সেনা নং, পদবী এবং নাম',
          'আবেদন এর তারিখ',
          'স্টেশন কর্তৃক বরাদ্দের তারিখ',
          'দখলের তারিখ',
          'খালির তারিখ',
          isInLiving ? 'বাসা নম্বর' : 'মন্তব্য',
        ];

    const rows: any[][] = [[headingText], [], headerRow];
    const grouped = RANK_GROUPS.map((grp) => ({
      grp,
      items: list.filter(
        (r) => (r.rankCategory || inferRankCategory(r.rk, r.banglaFullTitle)) === grp
      ),
    })).filter((g) => g.items.length > 0);

    let serial = 0;
    grouped.forEach(({ grp, items }) => {
      rows.push([`${grp}-${padBnCount(items.length)}`]);
      items.forEach((rec) => {
        serial += 1;
        const titleText =
          rec.banglaFullTitle ||
          buildBanglaTitleFromPersonnel({
            snkNo: rec.snkNo,
            rk: rec.rk,
            trade: rec.trade,
            name: rec.name,
          });
        const lastCell = isInLiving
          ? rec.quarterOrAddress || ''
          : [rec.quarterOrAddress, rec.remarks].filter(Boolean).join(' — ');
        const remaining = getRemainingDaysInfo(rec.expiryDate);
        if (includeRemainingCol) {
          rows.push([
            `${toBanglaDigits(serial)}।`,
            titleText,
            formatIsoToBanglaShortDate(rec.applicationDate),
            formatIsoToBanglaShortDate(rec.allotmentDate),
            formatIsoToBanglaShortDate(rec.sinceDate),
            formatIsoToBanglaShortDate(rec.expiryDate),
            remaining.daysLeft !== null ? remaining.label : '',
            lastCell,
          ]);
        } else {
          rows.push([
            `${toBanglaDigits(serial)}।`,
            titleText,
            formatIsoToBanglaShortDate(rec.applicationDate),
            formatIsoToBanglaShortDate(rec.allotmentDate),
            formatIsoToBanglaShortDate(rec.sinceDate),
            formatIsoToBanglaShortDate(rec.expiryDate),
            lastCell,
          ]);
        }
      });
    });

    return XLSX.utils.aoa_to_sheet(rows);
  };

  if (printScope === 'Out Living' || printScope === 'Both') {
    XLSX.utils.book_append_sheet(wb, buildSheet(outLivingRecords, 'Out Living'), 'Out Living');
  }
  if (printScope === 'In Living' || printScope === 'Both') {
    XLSX.utils.book_append_sheet(wb, buildSheet(inLivingRecords, 'In Living'), 'In Living');
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const scopeSlug = printScope.replace(/\s+/g, '_');
  XLSX.writeFile(wb, `Family_Man_State_${scopeSlug}_${dateStr}.xlsx`);
}

function formatShortDateDDMMYY(iso?: string): string {
  if (!iso) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (m) return toBanglaDigits(`${m[3]}-${m[2]}-${m[1].slice(-2)}`);
  return toBanglaDigits(iso);
}

export async function downloadLeaveStatePdf(params: {
  title: string;
  subtitle?: string;
  records: LeaveManagementRecord[];
  personnelMap: Map<string, Personnel>;
}): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const { title, subtitle = '১০ মিডিয়াম রেজিমেন্ট আর্টিলারি', records, personnelMap } = params;
  const CW = 1654;
  const CH = 2339;
  const MARGIN_X = 64;
  const TABLE_W = CW - MARGIN_X * 2; // 1526
  const BOTTOM_LIMIT = CH - 64;

  const doc = new jsPDF('portrait', 'pt', 'a4');
  const pdfW = doc.internal.pageSize.getWidth();
  const pdfH = doc.internal.pageSize.getHeight();

  const createPageCanvas = () => {
    const canvas = document.createElement('canvas');
    canvas.width = CW;
    canvas.height = CH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CW, CH);
    ctx.fillStyle = '#000000';
    ctx.strokeStyle = '#000000';
    return { canvas, ctx };
  };

  let { canvas, ctx } = createPageCanvas();
  let y = 78;

  drawUnderlinedCenterText(
    ctx,
    title,
    CW / 2,
    y,
    "700 28px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 38;
  drawUnderlinedCenterText(
    ctx,
    subtitle,
    CW / 2,
    y,
    "700 24px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 28;

  const cols = [82, 178, 250, 326, 178, 160, 352]; // Sum = 1526
  const headers = ['ক্র/নং', 'সেনা নং', 'পদবী', 'নাম', 'ছুটির শেষ তারিখ', 'ব্যাটারী', 'মন্তব্য'];
  const headerH = 44;
  const rowH = 38;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#000000';

  const drawHeader = () => {
    let hx = MARGIN_X;
    cols.forEach((colW, i) => {
      ctx.strokeRect(hx, y, colW, headerH);
      ctx.fillStyle = '#000000';
      ctx.font = "700 18px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillText(headers[i], hx + colW / 2, y + 29);
      hx += colW;
    });
    y += headerH;
  };

  drawHeader();

  if (records.length === 0) {
    ctx.strokeRect(MARGIN_X, y, TABLE_W, 56);
    ctx.font = "500 18px 'Noto Sans Bengali', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillText('বর্তমানে ছুটিতে বা নাইট পাসে কোনো সদস্য নেই।', CW / 2, y + 35);
  } else {
    records.forEach((rec, idx) => {
      if (y + rowH > BOTTOM_LIMIT) {
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
        doc.addPage();
        const nextPage = createPageCanvas();
        canvas = nextPage.canvas;
        ctx = nextPage.ctx;
        y = 72;
        drawHeader();
      }

      const person =
        personnelMap.get(rec.personnelId) ||
        personnelMap.get((rec.snkNo || '').toLowerCase());
      const trade = person?.trade && person.trade !== '-' ? ` (${person.trade})` : '';
      const rankTrade = `${rec.rk || ''}${trade}`.trim();
      const remarksText =
        rec.remarks || rec.addressOrDestination || rec.leaveType || 'দলগত ব্যাটারী';

      const cells = [
        `${toBanglaDigits(idx + 1)}।`,
        toBanglaDigits((rec.snkNo || '').replace(/^BJO-/i, 'বিজেও-')),
        rankTrade,
        rec.name || '',
        formatShortDateDDMMYY(rec.endDate || rec.startDate),
        getRetBanglaBattery(rec.battery),
        remarksText,
      ];
      const aligns: CanvasTextAlign[] = [
        'center',
        'center',
        'left',
        'left',
        'center',
        'center',
        'center',
      ];

      let rx = MARGIN_X;
      cols.forEach((colW, cIdx) => {
        ctx.strokeRect(rx, y, colW, rowH);
        ctx.fillStyle = '#000000';
        ctx.font = "500 17px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
        ctx.textAlign = aligns[cIdx];
        const text = fitCellText(ctx, cells[cIdx], colW - 18);
        ctx.fillText(text, aligns[cIdx] === 'left' ? rx + 10 : rx + colW / 2, y + 25);
        rx += colW;
      });
      y += rowH;
    });
  }

  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
  const dateStr = new Date().toISOString().slice(0, 10);
  doc.save(`Leave_State_${dateStr}.pdf`);
}

export function downloadLeaveStateExcel(params: {
  title: string;
  subtitle?: string;
  records: LeaveManagementRecord[];
  personnelMap: Map<string, Personnel>;
}): void {
  const { title, subtitle = '১০ মিডিয়াম রেজিমেন্ট আর্টিলারি', records, personnelMap } = params;
  const rows: any[][] = [
    [title],
    [subtitle],
    [],
    [
      'ক্র/নং',
      'সেনা নং',
      'পদবী',
      'ট্রেড',
      'নাম',
      'ধরন',
      'শুরুর তারিখ',
      'ছুটির শেষ তারিখ',
      'ব্যাটারী',
      'ঠিকানা / গন্তব্য',
      'মন্তব্য',
    ],
    ...records.map((rec, idx) => {
      const person =
        personnelMap.get(rec.personnelId) ||
        personnelMap.get((rec.snkNo || '').toLowerCase());
      return [
        `${toBanglaDigits(idx + 1)}।`,
        rec.snkNo,
        rec.rk,
        person?.trade || '',
        rec.name,
        rec.leaveType,
        rec.startDate,
        rec.endDate || rec.startDate,
        getRetBanglaBattery(rec.battery),
        rec.addressOrDestination || '',
        rec.remarks || '',
      ];
    }),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Leave State');
  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(wb, `Leave_State_${dateStr}.xlsx`);
}

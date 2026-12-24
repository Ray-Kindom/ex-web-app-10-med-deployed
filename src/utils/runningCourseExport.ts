import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import { formatRankTradeName, Personnel } from '../types';
import { formatDateDMY } from './dateUtils';

export interface RunningCourseDisplayItem {
  person: Personnel;
  courseTitle: string;
  institutionOrDetails: string;
  scheduleText: string;
  startDate: string;
  endDate: string;
  authority: string;
  remarks: string;
}

/**
 * Parses live course metadata from a Personnel record whose status is Course / Course/Trg.
 */
export function parseRunningCourseDisplay(person: Personnel): RunningCourseDisplayItem {
  const rawLoc = (
    person.courseName ||
    person.outOfUnitLocation ||
    person.location ||
    person.statusDetails ||
    ''
  ).trim();

  // Strip redundant leading "Course:" / "Course -" prefix
  let cleaned = rawLoc.replace(/^Course\s*[:\-–•]\s*/i, '').trim();
  // Also strip trailing "(X Days)" added by assignOutOfUnit statusDetails
  cleaned = cleaned.replace(/\s*\(\d+\s*Days?\)\s*$/i, '').trim();

  let courseTitle = cleaned || 'চলমান কোর্স / ক্যাডার';
  let institutionOrDetails = '';
  let scheduleText = '';

  // Check if details are inside trailing parentheses e.g. "পিসি কোর্স (এডহক ৪৭ মর্টার রেজিঃ আর্টিলারি, ২৬ জুলাই - ১৭ সেপ্টেম্বর ২০২৬)"
  const parenMatch = cleaned.match(/^(.*?)\s*\(([^()]+)\)\s*$/);
  if (parenMatch && parenMatch[1].trim()) {
    courseTitle = parenMatch[1].trim();
    const inner = parenMatch[2].trim();
    const parts = inner.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const lastPart = parts[parts.length - 1];
      const hasDateLike =
        /[0-9০-৯]|জানু|ফেব্রু|মার্চ|এপ্রিল|মে|জুন|জুলাই|আগস্ট|সেপ্টে|অক্টো|নভে|ডিসে|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec/i.test(
          lastPart
        );
      if (hasDateLike) {
        scheduleText = lastPart;
        institutionOrDetails = parts.slice(0, -1).join(', ');
      } else {
        institutionOrDetails = inner;
      }
    } else {
      institutionOrDetails = inner;
    }
  }

  const startDateRaw = (
    person.courseFrom ||
    person.outOfUnitStartDate ||
    person.startDate ||
    ''
  ).trim();
  const endDateRaw = (
    person.courseTo ||
    person.outOfUnitEndDate ||
    person.endDate ||
    ''
  ).trim();
  const startDate = formatDateDMY(startDateRaw);
  const endDate = formatDateDMY(endDateRaw);

  if (!scheduleText) {
    if (startDate && endDate) {
      scheduleText = `${startDate} → ${endDate}`;
    } else if (startDate) {
      scheduleText = `শুরু: ${startDate}`;
    } else if (endDate) {
      scheduleText = `শেষ: ${endDate}`;
    }
  }

  const authority = (person.outOfUnitAuthority || person.authority || '').trim();
  const remarks = (person.outOfUnitRemarks || person.remarks || '').trim();

  return {
    person,
    courseTitle,
    institutionOrDetails,
    scheduleText,
    startDate,
    endDate,
    authority,
    remarks,
  };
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

export interface RunningCourseExportOptions {
  batteryFilter?: string;
  selectedCourseFilter?: string;
  searchQuery?: string;
}

export async function exportRunningCourseRosterToPdf(
  items: RunningCourseDisplayItem[],
  options: RunningCourseExportOptions = {}
): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const CW = 1654;
  const CH = 2339;
  const MARGIN_X = 72;
  const TABLE_W = CW - MARGIN_X * 2; // 1510
  const BOTTOM_LIMIT = CH - 85;

  const doc = new jsPDF('portrait', 'pt', 'a4');
  const pdfW = doc.internal.pageSize.getWidth();
  const pdfH = doc.internal.pageSize.getHeight();

  const btyScope =
    options.batteryFilter && options.batteryFilter !== 'All'
      ? options.batteryFilter
      : 'সকল ব্যাটারী (All Batteries)';
  const courseScope =
    options.selectedCourseFilter && options.selectedCourseFilter !== '__all__'
      ? options.selectedCourseFilter
      : 'সকল চলমান কোর্স ও ক্যাডার';
  const todayStr = new Date().toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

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
  let pageCount = 1;
  let y = 85;

  const drawHeader = (isFirstPage: boolean) => {
    ctx.save();
    ctx.fillStyle = '#000000';
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px "Plus Jakarta Sans", "Noto Sans Bengali", sans-serif';
    ctx.fillText('10 MEDIUM REGIMENT ARTILLERY', CW / 2, y);
    y += 42;

    ctx.font = 'bold 28px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
    ctx.fillText('বর্তমান চলমান কোর্স ও ক্যাডার তালিকা (যারা এখন কোর্সে আছে)', CW / 2, y);
    const titleW = ctx.measureText('বর্তমান চলমান কোর্স ও ক্যাডার তালিকা (যারা এখন কোর্সে আছে)').width;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(CW / 2 - titleW / 2, y + 7);
    ctx.lineTo(CW / 2 + titleW / 2, y + 7);
    ctx.stroke();
    y += 38;

    if (isFirstPage) {
      ctx.font = 'bold 20px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
      const metaText = `ব্যাটারী: ${btyScope}   |   কোর্স: ${courseScope}   |   মোট: ${items.length} জন   |   তারিখ: ${todayStr}`;
      ctx.fillText(fitCellText(ctx, metaText, TABLE_W), CW / 2, y);
      y += 34;
    } else {
      y += 14;
    }
    ctx.restore();
  };

  const cols = [
    { label: 'ক্র/নং', w: 74, align: 'center' as const },
    { label: 'সেনা নং', w: 148, align: 'center' as const },
    { label: 'পদবি, ট্রেড ও নাম', w: 358, align: 'left' as const },
    { label: 'ব্যাটারী', w: 108, align: 'center' as const },
    { label: 'কোর্স ও প্রতিষ্ঠান / স্থান', w: 432, align: 'left' as const },
    { label: 'সময়কাল / তারিখ', w: 224, align: 'center' as const },
    { label: 'অথরিটি / মন্তব্য', w: 166, align: 'left' as const },
  ]; // Sum = 74+148+358+108+432+224+166 = 1510

  const drawTableHeader = () => {
    const headerH = 54;
    ctx.save();
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(MARGIN_X, y, TABLE_W, headerH);
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.strokeRect(MARGIN_X, y, TABLE_W, headerH);

    let x = MARGIN_X;
    ctx.fillStyle = '#000000';
    ctx.font = 'bold 20px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
    ctx.textBaseline = 'middle';
    cols.forEach((col, i) => {
      if (i > 0) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + headerH);
        ctx.stroke();
      }
      ctx.textAlign = 'center';
      ctx.fillText(col.label, x + col.w / 2, y + headerH / 2);
      x += col.w;
    });
    ctx.restore();
    y += headerH;
  };

  const flushPage = () => {
    ctx.save();
    ctx.font = '18px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'center';
    ctx.fillText(
      `Page ${pageCount} • 10 Medium Regiment Artillery • Currently on Course Nominal Roll`,
      CW / 2,
      CH - 34
    );
    ctx.restore();

    const imgData = canvas.toDataURL('image/png', 1.0);
    if (pageCount > 1) doc.addPage();
    doc.addImage(imgData, 'PNG', 0, 0, pdfW, pdfH);
  };

  drawHeader(true);
  drawTableHeader();

  const ROW_H = 62;

  items.forEach((item, idx) => {
    if (y + ROW_H > BOTTOM_LIMIT) {
      flushPage();
      pageCount++;
      const next = createPageCanvas();
      canvas = next.canvas;
      ctx = next.ctx;
      y = 85;
      drawHeader(false);
      drawTableHeader();
    }

    ctx.save();
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 1.5;
    if (idx % 2 === 1) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(MARGIN_X, y, TABLE_W, ROW_H);
    }
    ctx.strokeRect(MARGIN_X, y, TABLE_W, ROW_H);

    const p = item.person;
    const rankName = formatRankTradeName(p.rk, p.trade, p.name);
    const courseCellMain = item.courseTitle;
    const courseCellSub = item.institutionOrDetails;
    const noteCell = [item.authority, item.remarks].filter(Boolean).join(' • ') || '—';

    const cells = [
      String(idx + 1),
      p.snkNo || '-',
      rankName,
      (p.battery || '-').replace(' Bty', ''),
      courseCellSub ? `${courseCellMain} (${courseCellSub})` : courseCellMain,
      item.scheduleText || 'চলমান',
      noteCell,
    ];

    let x = MARGIN_X;
    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'middle';

    cols.forEach((col, cIdx) => {
      if (cIdx > 0) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + ROW_H);
        ctx.stroke();
      }
      const txt = cells[cIdx];
      ctx.font =
        cIdx === 1 || cIdx === 2
          ? 'bold 19px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif'
          : '19px "Noto Sans Bengali", "Plus Jakarta Sans", sans-serif';

      if (col.align === 'center') {
        ctx.textAlign = 'center';
        ctx.fillText(fitCellText(ctx, txt, col.w - 16), x + col.w / 2, y + ROW_H / 2);
      } else {
        ctx.textAlign = 'left';
        ctx.fillText(fitCellText(ctx, txt, col.w - 20), x + 10, y + ROW_H / 2);
      }
      x += col.w;
    });

    ctx.restore();
    y += ROW_H;
  });

  flushPage();

  const fileSuffix =
    options.batteryFilter && options.batteryFilter !== 'All'
      ? `_${options.batteryFilter.replace(/\s+/g, '_')}`
      : '';
  doc.save(`CURRENTLY_ON_COURSE_10_MED${fileSuffix}_${new Date().toISOString().slice(0, 10)}.pdf`);
}

export function exportRunningCourseRosterToExcel(
  items: RunningCourseDisplayItem[],
  options: RunningCourseExportOptions = {}
): void {
  const rows = items.map((item, idx) => ({
    SL: idx + 1,
    'Army No': item.person.snkNo || '',
    Rank: item.person.rk || '',
    Trade: item.person.trade || '',
    Name: item.person.name || '',
    Battery: item.person.battery || '',
    'Course / Cadre': item.courseTitle,
    'Institution / Details': item.institutionOrDetails || '',
    Schedule: item.scheduleText || 'চলমান',
    'Start Date': item.startDate || '',
    'End Date': item.endDate || '',
    Authority: item.authority || '',
    Remarks: item.remarks || '',
  }));

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 6 },
    { wch: 14 },
    { wch: 10 },
    { wch: 10 },
    { wch: 26 },
    { wch: 10 },
    { wch: 28 },
    { wch: 32 },
    { wch: 28 },
    { wch: 13 },
    { wch: 13 },
    { wch: 20 },
    { wch: 22 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, 'Currently On Course');

  const fileSuffix =
    options.batteryFilter && options.batteryFilter !== 'All'
      ? `_${options.batteryFilter.replace(/\s+/g, '_')}`
      : '';
  XLSX.writeFile(wb, `CURRENTLY_ON_COURSE_10_MED${fileSuffix}_${new Date().toISOString().slice(0, 10)}.xlsx`);
}

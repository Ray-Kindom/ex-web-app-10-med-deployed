import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import {
  RetBatteryKey,
  RetYearStateSnapshot,
  computeRetRow,
  computeRetTotalRow,
  formatRetDateDDMMYYYY,
  getRetBanglaBattery,
  padRetTwoDigits,
} from '../data/retStateSeedData';
import { toBanglaDigits } from '../data/familyManSeedData';

const VERTICAL_COLS: Array<{ key: string; label: string }> = [
  { key: 'posted', label: 'POSTED' },
  { key: 'atts', label: 'ATTS' },
  { key: 'msn', label: 'MSN' },
  { key: 'nceU', label: 'NCE/U' },
  { key: 'over45', label: '45-OVER' },
  { key: 'offr', label: 'OFFR' },
  { key: 'totalOut', label: 'TOTAL OUT' },
  { key: 'present', label: 'PRESENT' },
  { key: 'atnd', label: 'ATND' },
  { key: 'notAtnd', label: 'NOT ATND' },
  { key: 'passed', label: 'PASSED' },
  { key: 'failed', label: 'FAILED' },
  { key: 'rmk', label: 'RMK' },
];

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

export async function downloadRetStatePdf(state: RetYearStateSnapshot): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const computedRows = state.rows.map(computeRetRow);
  const totalRow = computeRetTotalRow(state.rows);
  const sortedNonAttended = [...state.nonAttended].sort(
    (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
  );
  const formattedDate = formatRetDateDDMMYYYY(state.date);

  const CW = 1654;
  const CH = 2339;
  const MARGIN_X = 72;
  const TABLE_W = CW - MARGIN_X * 2; // 1510
  const BOTTOM_LIMIT = CH - 65;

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

  // 1. Top Title
  drawUnderlinedCenterText(
    ctx,
    `RET STATE–${state.year}`,
    CW / 2,
    y,
    "700 32px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif"
  );
  y += 40;
  drawUnderlinedCenterText(
    ctx,
    `DATE: ${formattedDate}`,
    CW / 2,
    y,
    "700 26px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif"
  );
  y += 28;

  // 2. 14-Column Battery Summary Matrix
  const matrixCols = [148, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 96, 210];
  const headerH = 156;
  const rowH = 42;

  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#000000';

  let cx = MARGIN_X;
  matrixCols.forEach((colW, idx) => {
    ctx.strokeRect(cx, y, colW, headerH);
    if (idx === 0) {
      ctx.font = "700 21px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText('BTY', cx + colW / 2, y + 34);
    } else {
      const label = VERTICAL_COLS[idx - 1].label;
      ctx.save();
      ctx.translate(cx + colW / 2 + 7, y + headerH - 14);
      ctx.rotate(-Math.PI / 2);
      ctx.font = "700 19px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'left';
      ctx.fillStyle = '#000000';
      ctx.fillText(label, 0, 0);
      ctx.restore();
    }
    cx += colW;
  });
  y += headerH;

  const allMatrixRows = [
    ...computedRows.map((r) => ({
      label: r.battery,
      vals: [
        padRetTwoDigits(r.posted),
        padRetTwoDigits(r.atts),
        padRetTwoDigits(r.msn),
        padRetTwoDigits(r.nceU),
        padRetTwoDigits(r.over45),
        padRetTwoDigits(r.offr),
        padRetTwoDigits(r.totalOut),
        padRetTwoDigits(r.present),
        padRetTwoDigits(r.atnd),
        padRetTwoDigits(r.notAtnd),
        padRetTwoDigits(r.passed),
        padRetTwoDigits(r.failed),
        r.rmk || '',
      ],
    })),
    {
      label: 'Total',
      vals: [
        padRetTwoDigits(totalRow.posted),
        padRetTwoDigits(totalRow.atts),
        padRetTwoDigits(totalRow.msn),
        padRetTwoDigits(totalRow.nceU),
        padRetTwoDigits(totalRow.over45),
        padRetTwoDigits(totalRow.offr),
        padRetTwoDigits(totalRow.totalOut),
        padRetTwoDigits(totalRow.present),
        padRetTwoDigits(totalRow.atnd),
        padRetTwoDigits(totalRow.notAtnd),
        padRetTwoDigits(totalRow.passed),
        padRetTwoDigits(totalRow.failed),
        totalRow.rmk || '',
      ],
    },
  ];

  allMatrixRows.forEach((mRow, rIdx) => {
    const isTotal = rIdx === allMatrixRows.length - 1;
    cx = MARGIN_X;
    matrixCols.forEach((colW, cIdx) => {
      ctx.strokeRect(cx, y, colW, rowH);
      ctx.fillStyle = '#000000';
      if (cIdx === 0) {
        ctx.font = `${isTotal ? '800' : '700'} 20px 'Plus Jakarta Sans', sans-serif`;
        ctx.textAlign = 'left';
        ctx.fillText(mRow.label, cx + 12, y + 28);
      } else if (cIdx === matrixCols.length - 1) {
        ctx.font = `${isTotal ? '700' : '500'} 18px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(fitCellText(ctx, mRow.vals[cIdx - 1], colW - 14), cx + colW / 2, y + 28);
      } else {
        ctx.font = `${isTotal ? '800' : '700'} 20px 'Plus Jakarta Sans', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(mRow.vals[cIdx - 1], cx + colW / 2, y + 28);
      }
      cx += colW;
    });
    y += rowH;
  });

  y += 42;

  // 3. Bottom Headings
  drawUnderlinedCenterText(
    ctx,
    'আরইটি অংশগ্রহণ না করা পার্টির নামীয় তালিকা',
    CW / 2,
    y,
    "700 24px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 32;
  drawUnderlinedCenterText(
    ctx,
    '১০ মিডিয়াম রেজিমেন্ট আর্টিলারি',
    CW / 2,
    y,
    "700 22px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 22;

  // 4. Non-Attending Nominal Table
  const naCols = [92, 298, 412, 152, 296, 260];
  const naHeaders = ['ক্র/নং', 'পদবী', 'নাম', 'ব্যাটারী', 'অবস্থান', 'মন্তব্য'];
  const naHeaderH = 44;
  const naRowH = 40;

  const drawNaHeader = () => {
    let hx = MARGIN_X;
    naCols.forEach((colW, i) => {
      ctx.strokeRect(hx, y, colW, naHeaderH);
      ctx.font = "700 20px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText(naHeaders[i], hx + colW / 2, y + 29);
      hx += colW;
    });
    y += naHeaderH;
  };

  drawNaHeader();

  if (sortedNonAttended.length === 0) {
    ctx.strokeRect(MARGIN_X, y, TABLE_W, 56);
    ctx.font = "500 19px 'Noto Sans Bengali', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillText('আরইটি-তে অংশগ্রহণ না করা কোনো সদস্য নেই।', CW / 2, y + 35);
  } else {
    sortedNonAttended.forEach((entry, idx) => {
      if (y + naRowH > BOTTOM_LIMIT) {
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
        doc.addPage();
        const nextPage = createPageCanvas();
        canvas = nextPage.canvas;
        ctx = nextPage.ctx;
        y = 72;
        drawNaHeader();
      }

      const weight = entry.isBold ? '700' : '500';
      const cells = [
        `${toBanglaDigits(idx + 1)}।`,
        entry.rankTradeBn || '',
        entry.nameBn || '',
        getRetBanglaBattery(entry.battery),
        entry.locationBn || '',
        entry.remarksBn || '',
      ];
      const aligns: CanvasTextAlign[] = ['center', 'left', 'left', 'center', 'center', 'center'];

      let rx = MARGIN_X;
      naCols.forEach((colW, cIdx) => {
        ctx.strokeRect(rx, y, colW, naRowH);
        ctx.font = `${weight} 19px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
        ctx.fillStyle = '#000000';
        ctx.textAlign = aligns[cIdx];
        const text = fitCellText(ctx, cells[cIdx], colW - 20);
        const tx = aligns[cIdx] === 'left' ? rx + 12 : rx + colW / 2;
        ctx.fillText(text, tx, y + 27);
        rx += colW;
      });
      y += naRowH;
    });
  }

  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
  doc.save(`RET_STATE_${state.year}_${formattedDate}.pdf`);
}

export function downloadRetStateExcel(state: RetYearStateSnapshot): void {
  const computedRows = state.rows.map(computeRetRow);
  const totalRow = computeRetTotalRow(state.rows);
  const sortedNonAttended = [...state.nonAttended].sort(
    (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
  );
  const formattedDate = formatRetDateDDMMYYYY(state.date);

  const summarySheetRows: any[][] = [
    [`RET STATE–${state.year}`, `DATE: ${formattedDate}`],
    [],
    [
      'BTY',
      'POSTED',
      'ATTS',
      'MSN',
      'NCE/U',
      '45-OVER',
      'OFFR',
      'TOTAL OUT',
      'PRESENT',
      'ATND',
      'NOT ATND',
      'PASSED',
      'FAILED',
      'RMK',
    ],
    ...computedRows.map((r) => [
      r.battery,
      r.posted,
      r.atts,
      r.msn,
      r.nceU,
      r.over45,
      r.offr,
      r.totalOut,
      r.present,
      r.atnd,
      r.notAtnd,
      r.passed,
      r.failed,
      r.rmk || '',
    ]),
    [
      'Total',
      totalRow.posted,
      totalRow.atts,
      totalRow.msn,
      totalRow.nceU,
      totalRow.over45,
      totalRow.offr,
      totalRow.totalOut,
      totalRow.present,
      totalRow.atnd,
      totalRow.notAtnd,
      totalRow.passed,
      totalRow.failed,
      totalRow.rmk || '',
    ],
  ];

  const nominalSheetRows: any[][] = [
    ['আরইটি অংশগ্রহণ না করা পার্টির নামীয় তালিকা'],
    ['১০ মিডিয়াম রেজিমেন্ট আর্টিলারি', `DATE: ${formattedDate}`],
    [],
    ['ক্র/নং', 'পদবী', 'নাম', 'ব্যাটারী', 'অবস্থান', 'মন্তব্য'],
    ...sortedNonAttended.map((entry, idx) => [
      `${toBanglaDigits(idx + 1)}।`,
      entry.rankTradeBn,
      entry.nameBn,
      getRetBanglaBattery(entry.battery),
      entry.locationBn,
      entry.remarksBn || '',
    ]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summarySheetRows), 'RET State Matrix');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(nominalSheetRows), 'Not Attended List');
  XLSX.writeFile(wb, `RET_STATE_${state.year}_${formattedDate}.xlsx`);
}

export interface RetNominalExportItem {
  snkNo: string;
  rk: string;
  trade: string;
  name: string;
  battery: RetBatteryKey;
  locationOrDetail: string;
  categoryLabel: string;
  remarks?: string;
}

export async function downloadRetCategoryNominalPdf(params: {
  year: string;
  dateLabel: string;
  title: string;
  categoryShort: string;
  batteryLabel: string;
  items: RetNominalExportItem[];
}): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const { year, dateLabel, title, categoryShort, batteryLabel, items } = params;
  const CW = 1654;
  const CH = 2339;
  const MARGIN_X = 72;
  const TABLE_W = CW - MARGIN_X * 2;
  const BOTTOM_LIMIT = CH - 65;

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
    `RET STATE–${year} (${categoryShort})`,
    CW / 2,
    y,
    "700 30px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif"
  );
  y += 38;
  drawUnderlinedCenterText(
    ctx,
    `${title} · ${batteryLabel}`,
    CW / 2,
    y,
    "700 23px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 32;
  ctx.font = "600 18px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif";
  ctx.textAlign = 'center';
  ctx.fillStyle = '#334155';
  ctx.fillText(`DATE: ${dateLabel}   |   মোট: ${toBanglaDigits(items.length)} জন   |   ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি`, CW / 2, y);
  y += 24;

  const cols = [74, 158, 194, 344, 122, 232, 166, 220]; // Sum = 1510
  const headers = ['ক্র/নং', 'সেনা নং', 'পদবী ও ট্রেড', 'নাম', 'ব্যাটারী', 'অবস্থান / বিবরণ', 'ক্যাটাগরী', 'মন্তব্য'];
  const headerH = 44;
  const rowH = 38;
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = '#000000';

  const drawHeader = () => {
    let hx = MARGIN_X;
    cols.forEach((colW, i) => {
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(hx, y, colW, headerH);
      ctx.strokeRect(hx, y, colW, headerH);
      ctx.fillStyle = '#000000';
      ctx.font = "700 18px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillText(headers[i], hx + colW / 2, y + 28);
      hx += colW;
    });
    y += headerH;
  };

  drawHeader();

  if (items.length === 0) {
    ctx.strokeRect(MARGIN_X, y, TABLE_W, 56);
    ctx.font = "500 18px 'Noto Sans Bengali', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.fillText('এই ক্যাটাগরীতে কোনো সদস্য পাওয়া যায়নি।', CW / 2, y + 35);
  } else {
    items.forEach((item, idx) => {
      if (y + rowH > BOTTOM_LIMIT) {
        doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
        doc.addPage();
        const nextPage = createPageCanvas();
        canvas = nextPage.canvas;
        ctx = nextPage.ctx;
        y = 72;
        drawHeader();
      }

      const rankTrade =
        item.trade && item.trade !== '-' ? `${item.rk} (${item.trade})` : item.rk;
      const cells = [
        `${toBanglaDigits(idx + 1)}।`,
        item.snkNo,
        rankTrade,
        item.name,
        getRetBanglaBattery(item.battery),
        item.locationOrDetail,
        item.categoryLabel,
        item.remarks || '',
      ];
      const aligns: CanvasTextAlign[] = ['center', 'center', 'left', 'left', 'center', 'center', 'center', 'left'];

      let rx = MARGIN_X;
      cols.forEach((colW, cIdx) => {
        ctx.strokeRect(rx, y, colW, rowH);
        ctx.fillStyle = '#000000';
        ctx.font = `${cIdx === 1 || cIdx === 3 ? '600' : '500'} 17px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
        ctx.textAlign = aligns[cIdx];
        const text = fitCellText(ctx, cells[cIdx], colW - 18);
        const tx = aligns[cIdx] === 'left' ? rx + 10 : rx + colW / 2;
        ctx.fillText(text, tx, y + 25);
        rx += colW;
      });
      y += rowH;
    });
  }

  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
  const safeCat = categoryShort.replace(/[^a-zA-Z0-9_-]+/g, '_');
  doc.save(`RET_${year}_${safeCat}_${dateLabel}.pdf`);
}

export function downloadRetCategoryNominalExcel(params: {
  year: string;
  dateLabel: string;
  title: string;
  categoryShort: string;
  batteryLabel: string;
  items: RetNominalExportItem[];
}): void {
  const { year, dateLabel, title, categoryShort, batteryLabel, items } = params;
  const rows: any[][] = [
    [`RET STATE–${year} — ${title}`],
    [`ব্যাটারী: ${batteryLabel}`, `DATE: ${dateLabel}`, `মোট: ${items.length} জন`],
    [],
    ['ক্র/নং', 'সেনা নং', 'পদবী', 'ট্রেড', 'নাম', 'ব্যাটারী', 'অবস্থান / বিবরণ', 'ক্যাটাগরী', 'মন্তব্য'],
    ...items.map((item, idx) => [
      `${toBanglaDigits(idx + 1)}।`,
      item.snkNo,
      item.rk,
      item.trade,
      item.name,
      getRetBanglaBattery(item.battery),
      item.locationOrDetail,
      item.categoryLabel,
      item.remarks || '',
    ]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), categoryShort.slice(0, 31));
  const safeCat = categoryShort.replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(wb, `RET_${year}_${safeCat}_${dateLabel}.xlsx`);
}

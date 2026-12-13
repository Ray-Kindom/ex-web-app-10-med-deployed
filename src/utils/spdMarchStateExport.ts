import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import {
  SpdMarchBatteryKey,
  SpdMarchYearStateSnapshot,
  computeSpdMarchRow,
  computeSpdMarchTotalRow,
  formatSpdStateDateDDMMYYYY,
  getSpdBanglaBattery,
  padSpdTwoDigits,
} from '../data/spdMarchStateSeedData';
import { toBanglaDigits } from '../data/familyManSeedData';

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

export async function downloadSpdMarchStatePdf(
  state: SpdMarchYearStateSnapshot
): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const computedRows = state.rows.map(computeSpdMarchRow);
  const totalRow = computeSpdMarchTotalRow(state.rows);
  const sortedNonAttended = [...state.nonAttended].sort(
    (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
  );
  const formattedDate = formatSpdStateDateDDMMYYYY(state.date);
  const showFifthDigits = totalRow.summary5th > 0;

  const CW = 1654;
  const CH = 2339;
  const MARGIN_X = 72;
  const TABLE_W = CW - MARGIN_X * 2; // 1510
  const BOTTOM_LIMIT = CH - 62;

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
  let y = 70;

  // 1. Top Title
  drawUnderlinedCenterText(
    ctx,
    state.title || `SPEED MARCH STATE–${state.year}`,
    CW / 2,
    y,
    "700 31px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif"
  );
  y += 38;
  drawUnderlinedCenterText(
    ctx,
    `DATE: ${formattedDate}`,
    CW / 2,
    y,
    "700 25px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif"
  );
  y += 24;

  // 2. 18-Column Battery Matrix (134 + 16*76 + 160 = 1510)
  const matrixCols = [
    134, // BTY
    76, 76, 76, 76, 76, 76, 76, 76, 76, 76, 76, // 11 vertical cols (POSTED..NOT ATND)
    76, 76, 76, 76, 76, // 5 SUMMARY cols (1st..5th)
    160, // RMK
  ];
  const headerH = 156;
  const summaryTopH = 44;
  const rowH = 38;

  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#000000';

  const verticalHeaders: Array<{ colIdx: number; label: string; isSummarySub?: boolean }> = [
    { colIdx: 1, label: 'POSTED' },
    { colIdx: 2, label: 'ATTS/OSL' },
    { colIdx: 3, label: 'MSN' },
    { colIdx: 4, label: 'CAT-C' },
    { colIdx: 5, label: 'EXEMPTED' },
    { colIdx: 6, label: '45-OVER' },
    { colIdx: 7, label: 'OFFR' },
    { colIdx: 8, label: 'TOTUL OUT' },
    { colIdx: 9, label: 'PRESENT' },
    { colIdx: 10, label: 'ATND' },
    { colIdx: 11, label: 'NOT ATND' },
    { colIdx: 12, label: '1st', isSummarySub: true },
    { colIdx: 13, label: '2nd', isSummarySub: true },
    { colIdx: 14, label: '3rd', isSummarySub: true },
    { colIdx: 15, label: '4th', isSummarySub: true },
    { colIdx: 16, label: '5th', isSummarySub: true },
    { colIdx: 17, label: 'RMK' },
  ];

  // Draw BTY & RMK & single-span headers + grouped SUMMARY header
  let cx = MARGIN_X;
  const summaryStartX = MARGIN_X + 134 + 11 * 76;
  const summaryW = 5 * 76;

  // Draw grouped SUMMARY top cell
  ctx.strokeRect(summaryStartX, y, summaryW, summaryTopH);
  ctx.font = "700 20px 'Plus Jakarta Sans', sans-serif";
  ctx.textAlign = 'center';
  ctx.fillStyle = '#000000';
  ctx.fillText('SUMMARY', summaryStartX + summaryW / 2, y + 29);

  matrixCols.forEach((colW, idx) => {
    if (idx === 0) {
      ctx.strokeRect(cx, y, colW, headerH);
      ctx.font = "700 21px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText('BTY', cx + colW / 2, y + headerH / 2 + 6);
    } else {
      const def = verticalHeaders.find((v) => v.colIdx === idx)!;
      const cellY = def.isSummarySub ? y + summaryTopH : y;
      const cellH = def.isSummarySub ? headerH - summaryTopH : headerH;
      ctx.strokeRect(cx, cellY, colW, cellH);

      ctx.save();
      ctx.translate(cx + colW / 2 + 6, cellY + cellH - 12);
      ctx.rotate(-Math.PI / 2);
      ctx.font = "700 17.5px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'left';
      ctx.fillStyle = '#000000';
      ctx.fillText(def.label, 0, 0);
      ctx.restore();
    }
    cx += colW;
  });
  y += headerH;

  const allMatrixRows = [
    ...computedRows.map((r) => ({
      label: r.battery,
      vals: [
        padSpdTwoDigits(r.posted),
        padSpdTwoDigits(r.attsOsl),
        padSpdTwoDigits(r.msn),
        padSpdTwoDigits(r.catC),
        padSpdTwoDigits(r.exempted),
        padSpdTwoDigits(r.over45),
        padSpdTwoDigits(r.offr),
        padSpdTwoDigits(r.totalOut),
        padSpdTwoDigits(r.present),
        padSpdTwoDigits(r.atnd),
        padSpdTwoDigits(r.notAtnd),
        padSpdTwoDigits(r.summary1st),
        padSpdTwoDigits(r.summary2nd),
        padSpdTwoDigits(r.summary3rd),
        padSpdTwoDigits(r.summary4th),
        showFifthDigits || r.summary5th > 0 ? padSpdTwoDigits(r.summary5th) : '',
        r.rmk || '',
      ],
    })),
    {
      label: 'Total',
      vals: [
        padSpdTwoDigits(totalRow.posted),
        padSpdTwoDigits(totalRow.attsOsl),
        padSpdTwoDigits(totalRow.msn),
        padSpdTwoDigits(totalRow.catC),
        padSpdTwoDigits(totalRow.exempted),
        padSpdTwoDigits(totalRow.over45),
        padSpdTwoDigits(totalRow.offr),
        padSpdTwoDigits(totalRow.totalOut),
        padSpdTwoDigits(totalRow.present),
        padSpdTwoDigits(totalRow.atnd),
        padSpdTwoDigits(totalRow.notAtnd),
        padSpdTwoDigits(totalRow.summary1st),
        padSpdTwoDigits(totalRow.summary2nd),
        padSpdTwoDigits(totalRow.summary3rd),
        padSpdTwoDigits(totalRow.summary4th),
        showFifthDigits ? padSpdTwoDigits(totalRow.summary5th) : '',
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
        ctx.fillText(mRow.label, cx + 10, y + 26);
      } else if (cIdx === matrixCols.length - 1) {
        ctx.font = `${isTotal ? '700' : '500'} 16.5px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(
          fitCellText(ctx, mRow.vals[cIdx - 1], colW - 12),
          cx + colW / 2,
          y + 26
        );
      } else {
        ctx.font = `${isTotal ? '800' : '700'} 19.5px 'Plus Jakarta Sans', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(mRow.vals[cIdx - 1], cx + colW / 2, y + 26);
      }
      cx += colW;
    });
    y += rowH;
  });

  y += 38;

  // 3. Not-Attended List Section
  const flipPage = () => {
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
    doc.addPage();
    const nextPage = createPageCanvas();
    canvas = nextPage.canvas;
    ctx = nextPage.ctx;
    y = 68;
  };

  if (y + 180 > BOTTOM_LIMIT) {
    flipPage();
  }

  drawUnderlinedCenterText(
    ctx,
    'স্প্রীড মার্চ অংশগ্রহণ না করা পার্টির নামীয় তালিকা',
    CW / 2,
    y,
    "700 23px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 31;
  drawUnderlinedCenterText(
    ctx,
    '১০ মিডিয়াম রেজিমেন্ট আর্টিলারি',
    CW / 2,
    y,
    "700 21px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 20;

  // 7 columns summing to 1510
  const naCols = [74, 240, 290, 126, 360, 250, 170];
  const naHeaders = [
    'ক্র/নং',
    'পদবী',
    'নাম',
    'ব্যাটারী',
    'না করার কারন',
    'অবস্থান',
    'মন্তব্য',
  ];
  const naHeaderH = 42;
  const naRowH = 35;

  const drawNaHeader = () => {
    let hx = MARGIN_X;
    naCols.forEach((colW, i) => {
      ctx.strokeRect(hx, y, colW, naHeaderH);
      ctx.fillStyle = '#000000';
      ctx.font = "700 18px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillText(naHeaders[i], hx + colW / 2, y + 27);
      hx += colW;
    });
    y += naHeaderH;
  };

  drawNaHeader();

  if (sortedNonAttended.length === 0) {
    ctx.strokeRect(MARGIN_X, y, TABLE_W, 48);
    ctx.font = "500 18px 'Noto Sans Bengali', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.fillText('স্প্রীড মার্চ অংশগ্রহণ না করা কোনো সদস্য নেই।', CW / 2, y + 31);
  } else {
    sortedNonAttended.forEach((entry, idx) => {
      if (y + naRowH > BOTTOM_LIMIT) {
        flipPage();
        drawNaHeader();
      }
      const weight = entry.isBold ? '700' : '500';
      const cells = [
        `${toBanglaDigits(idx + 1)}।`,
        entry.rankTradeBn || '',
        entry.nameBn || '',
        getSpdBanglaBattery(entry.battery),
        entry.reasonBn || '',
        entry.locationBn || '',
        entry.remarksBn || '',
      ];
      const aligns: CanvasTextAlign[] = [
        'center',
        'left',
        'left',
        'center',
        'center',
        'center',
        'center',
      ];

      let rx = MARGIN_X;
      naCols.forEach((colW, cIdx) => {
        ctx.strokeRect(rx, y, colW, naRowH);
        ctx.font = `${weight} 17px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
        ctx.fillStyle = '#000000';
        ctx.textAlign = aligns[cIdx];
        const text = fitCellText(ctx, cells[cIdx], colW - 16);
        const tx = aligns[cIdx] === 'left' ? rx + 10 : rx + colW / 2;
        ctx.fillText(text, tx, y + 24);
        rx += colW;
      });
      y += naRowH;
    });
  }

  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
  doc.save(`SPEED_MARCH_STATE_${state.year}_${formattedDate}.pdf`);
}

export function downloadSpdMarchStateExcel(
  state: SpdMarchYearStateSnapshot
): void {
  const computedRows = state.rows.map(computeSpdMarchRow);
  const totalRow = computeSpdMarchTotalRow(state.rows);
  const sortedNonAttended = [...state.nonAttended].sort(
    (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
  );
  const formattedDate = formatSpdStateDateDDMMYYYY(state.date);

  const summarySheetRows: any[][] = [
    [state.title, `DATE: ${formattedDate}`],
    [],
    [
      'BTY',
      'POSTED',
      'ATTS/OSL',
      'MSN',
      'CAT-C',
      'EXEMPTED',
      '45-OVER',
      'OFFR',
      'TOTUL OUT',
      'PRESENT',
      'ATND',
      'NOT ATND',
      '1st',
      '2nd',
      '3rd',
      '4th',
      '5th',
      'RMK',
    ],
    ...computedRows.map((r) => [
      r.battery,
      r.posted,
      r.attsOsl,
      r.msn,
      r.catC,
      r.exempted,
      r.over45,
      r.offr,
      r.totalOut,
      r.present,
      r.atnd,
      r.notAtnd,
      r.summary1st,
      r.summary2nd,
      r.summary3rd,
      r.summary4th,
      r.summary5th,
      r.rmk || '',
    ]),
    [
      'Total',
      totalRow.posted,
      totalRow.attsOsl,
      totalRow.msn,
      totalRow.catC,
      totalRow.exempted,
      totalRow.over45,
      totalRow.offr,
      totalRow.totalOut,
      totalRow.present,
      totalRow.atnd,
      totalRow.notAtnd,
      totalRow.summary1st,
      totalRow.summary2nd,
      totalRow.summary3rd,
      totalRow.summary4th,
      totalRow.summary5th,
      totalRow.rmk || '',
    ],
  ];

  const naSheetRows: any[][] = [
    ['স্প্রীড মার্চ অংশগ্রহণ না করা পার্টির নামীয় তালিকা'],
    ['১০ মিডিয়াম রেজিমেন্ট আর্টিলারি', `DATE: ${formattedDate}`],
    [],
    ['ক্র/নং', 'পদবী', 'নাম', 'ব্যাটারী', 'না করার কারন', 'অবস্থান', 'মন্তব্য'],
    ...sortedNonAttended.map((entry, idx) => [
      `${toBanglaDigits(idx + 1)}।`,
      entry.rankTradeBn,
      entry.nameBn,
      getSpdBanglaBattery(entry.battery),
      entry.reasonBn || '',
      entry.locationBn || '',
      entry.remarksBn || '',
    ]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(summarySheetRows),
    'Speed March Matrix'
  );
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet(naSheetRows),
    'Not Attended List'
  );
  XLSX.writeFile(wb, `SPEED_MARCH_STATE_${state.year}_${formattedDate}.xlsx`);
}

export interface SpdMarchNominalExportItem {
  snkNo: string;
  rk: string;
  trade: string;
  name: string;
  battery: SpdMarchBatteryKey;
  locationOrDetail: string;
  categoryLabel: string;
  remarks?: string;
}

export async function downloadSpdMarchCategoryNominalPdf(params: {
  titleBanner: string;
  dateLabel: string;
  title: string;
  categoryShort: string;
  batteryLabel: string;
  items: SpdMarchNominalExportItem[];
}): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const { titleBanner, dateLabel, title, categoryShort, batteryLabel, items } =
    params;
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
    `${titleBanner} (${categoryShort})`,
    CW / 2,
    y,
    "700 28px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif"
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
  ctx.fillText(
    `DATE: ${dateLabel}   |   মোট: ${toBanglaDigits(items.length)} জন   |   ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি`,
    CW / 2,
    y
  );
  y += 24;

  const cols = [74, 158, 194, 344, 122, 232, 166, 220]; // Sum = 1510
  const headers = [
    'ক্র/নং',
    'সেনা নং',
    'পদবী ও ট্রেড',
    'নাম',
    'ব্যাটারী',
    'অবস্থান / বিবরণ',
    'ক্যাটাগরী',
    'মন্তব্য',
  ];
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
    ctx.fillText('এই ক্যাটাগরীতে কোনো সদস্য পাওয়া যায়নি।', CW / 2, y + 35);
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

      const rkTrade =
        item.trade && item.trade !== '-' ? `${item.rk} (${item.trade})` : item.rk;
      const cells = [
        `${toBanglaDigits(idx + 1)}।`,
        item.snkNo,
        rkTrade,
        item.name,
        getSpdBanglaBattery(item.battery),
        item.locationOrDetail || 'হাজির',
        item.categoryLabel,
        item.remarks || '',
      ];
      const aligns: CanvasTextAlign[] = [
        'center',
        'center',
        'left',
        'left',
        'center',
        'center',
        'center',
        'left',
      ];

      let rx = MARGIN_X;
      cols.forEach((colW, cIdx) => {
        ctx.strokeRect(rx, y, colW, rowH);
        ctx.font = "500 17px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
        ctx.fillStyle = '#000000';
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
  doc.save(`SPEED_MARCH_${categoryShort.replace(/[\s/]+/g, '_')}_${dateLabel}.pdf`);
}

export function downloadSpdMarchCategoryNominalExcel(params: {
  titleBanner: string;
  dateLabel: string;
  title: string;
  categoryShort: string;
  batteryLabel: string;
  items: SpdMarchNominalExportItem[];
}): void {
  const { titleBanner, dateLabel, title, categoryShort, batteryLabel, items } =
    params;
  const rows: any[][] = [
    [`${titleBanner} (${categoryShort})`, `DATE: ${dateLabel}`],
    [`${title} — ${batteryLabel}`, `মোট: ${items.length} জন`],
    [],
    ['ক্র/নং', 'সেনা নং', 'পদবী', 'ট্রেড', 'নাম', 'ব্যাটারী', 'অবস্থান / বিবরণ', 'ক্যাটাগরী', 'মন্তব্য'],
    ...items.map((item, idx) => [
      `${toBanglaDigits(idx + 1)}।`,
      item.snkNo,
      item.rk,
      item.trade,
      item.name,
      getSpdBanglaBattery(item.battery),
      item.locationOrDetail || 'হাজির',
      item.categoryLabel,
      item.remarks || '',
    ]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Nominal List');
  XLSX.writeFile(
    wb,
    `SPEED_MARCH_${categoryShort.replace(/[\s/]+/g, '_')}_${dateLabel}.xlsx`
  );
}

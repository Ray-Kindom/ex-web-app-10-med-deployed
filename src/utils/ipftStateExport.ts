import jsPDF from 'jspdf';
import * as XLSX from 'xlsx';
import {
  IpftBatteryKey,
  IpftBiannualStateSnapshot,
  buildIpftBanglaSectionTitles,
  computeIpftRow,
  computeIpftTotalRow,
  formatIpftDateDDMMYYYY,
  getIpftBanglaBattery,
  padIpftTwoDigits,
} from '../data/ipftStateSeedData';
import { toBanglaDigits } from '../data/familyManSeedData';

const VERTICAL_COLS: Array<{ key: string; label: string }> = [
  { key: 'posted', label: 'POSTED' },
  { key: 'atts', label: 'ATTS' },
  { key: 'msn', label: 'MSN' },
  { key: 'catC', label: 'CAT-C' },
  { key: 'nceU', label: 'NCE/U' },
  { key: 'over45', label: '45-OVER' },
  { key: 'offr', label: 'OFFR' },
  { key: 'totalOut', label: 'TOTUL OUT' },
  { key: 'present', label: 'PRESENT' },
  { key: 'atnd', label: 'ATND' },
  { key: 'notAtnd', label: 'NOT ATND' },
  { key: 'passed', label: 'PASSED' },
  { key: 'failed', label: 'FAILED' },
  { key: 'rmk', label: 'Rmk' },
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

export async function downloadIpftStatePdf(state: IpftBiannualStateSnapshot): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const computedRows = state.rows.map(computeIpftRow);
  const totalRow = computeIpftTotalRow(state.rows);
  const sortedFailed = [...state.failedList].sort(
    (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
  );
  const sortedNonAttended = [...state.nonAttended].sort(
    (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
  );
  const formattedDate = formatIpftDateDDMMYYYY(state.date);
  const titles = buildIpftBanglaSectionTitles(state.biannual);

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
  let y = 72;

  // 1. Top Title
  drawUnderlinedCenterText(
    ctx,
    state.title || `2nd BI-ANNUAL IPFT STATE–${state.year}`,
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

  // 2. 15-Column Battery Summary Matrix (142 + 13*90 + 198 = 1510)
  const matrixCols = [142, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 90, 198];
  const headerH = 148;
  const rowH = 38;

  ctx.lineWidth = 1.8;
  ctx.strokeStyle = '#000000';

  let cx = MARGIN_X;
  matrixCols.forEach((colW, idx) => {
    ctx.strokeRect(cx, y, colW, headerH);
    if (idx === 0) {
      ctx.font = "700 21px 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      ctx.fillStyle = '#000000';
      ctx.fillText('BTY', cx + colW / 2, y + headerH / 2 + 6);
    } else {
      const label = VERTICAL_COLS[idx - 1].label;
      ctx.save();
      ctx.translate(cx + colW / 2 + 7, y + headerH - 12);
      ctx.rotate(-Math.PI / 2);
      ctx.font = "700 18.5px 'Plus Jakarta Sans', sans-serif";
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
        padIpftTwoDigits(r.posted),
        padIpftTwoDigits(r.atts),
        padIpftTwoDigits(r.msn),
        padIpftTwoDigits(r.catC),
        padIpftTwoDigits(r.nceU),
        padIpftTwoDigits(r.over45),
        padIpftTwoDigits(r.offr),
        padIpftTwoDigits(r.totalOut),
        padIpftTwoDigits(r.present),
        padIpftTwoDigits(r.atnd),
        padIpftTwoDigits(r.notAtnd),
        padIpftTwoDigits(r.passed),
        padIpftTwoDigits(r.failed),
        r.rmk || '',
      ],
    })),
    {
      label: 'Total',
      vals: [
        padIpftTwoDigits(totalRow.posted),
        padIpftTwoDigits(totalRow.atts),
        padIpftTwoDigits(totalRow.msn),
        padIpftTwoDigits(totalRow.catC),
        padIpftTwoDigits(totalRow.nceU),
        padIpftTwoDigits(totalRow.over45),
        padIpftTwoDigits(totalRow.offr),
        padIpftTwoDigits(totalRow.totalOut),
        padIpftTwoDigits(totalRow.present),
        padIpftTwoDigits(totalRow.atnd),
        padIpftTwoDigits(totalRow.notAtnd),
        padIpftTwoDigits(totalRow.passed),
        padIpftTwoDigits(totalRow.failed),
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
        ctx.fillText(mRow.label, cx + 12, y + 26);
      } else if (cIdx === matrixCols.length - 1) {
        ctx.font = `${isTotal ? '700' : '500'} 17px 'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(fitCellText(ctx, mRow.vals[cIdx - 1], colW - 14), cx + colW / 2, y + 26);
      } else {
        ctx.font = `${isTotal ? '800' : '700'} 20px 'Plus Jakarta Sans', sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(mRow.vals[cIdx - 1], cx + colW / 2, y + 26);
      }
      cx += colW;
    });
    y += rowH;
  });

  y += 38;

  // 3. Failed List Section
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
    titles.failedHeading,
    CW / 2,
    y,
    "700 23px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 31;
  drawUnderlinedCenterText(
    ctx,
    titles.unitSubheading,
    CW / 2,
    y,
    "700 21px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 20;

  // 8 columns summing to 1510
  const failedCols = [76, 254, 334, 134, 166, 176, 226, 144];
  const failedHeaderLines: string[][] = [
    ['ক্র/নং'],
    ['পদবী'],
    ['নাম'],
    ['ব্যাটারী'],
    ['অংশগ্রহণ', 'করেছে'],
    ['ফেল এর', 'বিষয় সমূহ'],
    ['শারীরিক সমস্যার কারন'],
    ['মন্তব্য'],
  ];
  const failedHeaderH = 54;
  const failedRowH = 35;

  const drawFailedHeader = () => {
    let hx = MARGIN_X;
    failedCols.forEach((colW, i) => {
      ctx.strokeRect(hx, y, colW, failedHeaderH);
      ctx.fillStyle = '#000000';
      ctx.font = "700 18px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
      ctx.textAlign = 'center';
      const lines = failedHeaderLines[i];
      if (lines.length === 1) {
        ctx.fillText(lines[0], hx + colW / 2, y + 33);
      } else {
        ctx.fillText(lines[0], hx + colW / 2, y + 23);
        ctx.fillText(lines[1], hx + colW / 2, y + 45);
      }
      hx += colW;
    });
    y += failedHeaderH;
  };

  drawFailedHeader();

  if (sortedFailed.length === 0) {
    ctx.strokeRect(MARGIN_X, y, TABLE_W, 48);
    ctx.font = "500 18px 'Noto Sans Bengali', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillStyle = '#000000';
    ctx.fillText('আইপিএফটি ফেল তালিকায় কোনো সদস্য নেই।', CW / 2, y + 31);
    y += 48;
  } else {
    sortedFailed.forEach((entry, idx) => {
      if (y + failedRowH > BOTTOM_LIMIT) {
        flipPage();
        drawFailedHeader();
      }
      const weight = entry.isBold ? '700' : '500';
      const cells = [
        `${toBanglaDigits(idx + 1)}।`,
        entry.rankTradeBn || '',
        entry.nameBn || '',
        getIpftBanglaBattery(entry.battery),
        entry.attemptsBn || '৩ বার',
        entry.failedSubjectsBn || '',
        entry.medicalReasonBn || '',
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
        'center',
      ];
      let rx = MARGIN_X;
      failedCols.forEach((colW, cIdx) => {
        ctx.strokeRect(rx, y, colW, failedRowH);
        ctx.font = `${weight} 17.5px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
        ctx.fillStyle = '#000000';
        ctx.textAlign = aligns[cIdx];
        const text = fitCellText(ctx, cells[cIdx], colW - 18);
        const tx = aligns[cIdx] === 'left' ? rx + 10 : rx + colW / 2;
        ctx.fillText(text, tx, y + 24);
        rx += colW;
      });
      y += failedRowH;
    });
  }

  y += 38;

  // 4. Not-Attended List Section
  if (y + 180 > BOTTOM_LIMIT) {
    flipPage();
  }

  drawUnderlinedCenterText(
    ctx,
    titles.notAttendedHeading,
    CW / 2,
    y,
    "700 23px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 31;
  drawUnderlinedCenterText(
    ctx,
    titles.unitSubheading,
    CW / 2,
    y,
    "700 21px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif"
  );
  y += 20;

  // 5 columns summing to 1510
  const naCols = [96, 340, 484, 230, 360];
  const naHeaders = ['ক্র/নং', 'পদবী', 'নাম', 'ব্যাটারী', 'মন্তব্য'];
  const naHeaderH = 42;
  const naRowH = 36;

  const drawNaHeader = () => {
    let hx = MARGIN_X;
    naCols.forEach((colW, i) => {
      ctx.strokeRect(hx, y, colW, naHeaderH);
      ctx.fillStyle = '#000000';
      ctx.font = "700 18.5px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif";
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
    ctx.fillText('আইপিএফটি না করা কোনো সদস্য নেই।', CW / 2, y + 31);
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
        getIpftBanglaBattery(entry.battery),
        entry.remarksBn || '',
      ];
      const aligns: CanvasTextAlign[] = ['center', 'left', 'left', 'center', 'center'];

      let rx = MARGIN_X;
      naCols.forEach((colW, cIdx) => {
        ctx.strokeRect(rx, y, colW, naRowH);
        ctx.font = `${weight} 18px 'Noto Sans Bengali', 'Plus Jakarta Sans', sans-serif`;
        ctx.fillStyle = '#000000';
        ctx.textAlign = aligns[cIdx];
        const text = fitCellText(ctx, cells[cIdx], colW - 20);
        const tx = aligns[cIdx] === 'left' ? rx + 12 : rx + colW / 2;
        ctx.fillText(text, tx, y + 24);
        rx += colW;
      });
      y += naRowH;
    });
  }

  doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, pdfW, pdfH);
  const biSlug = state.biannual === '1st Biannual' ? '1st' : '2nd';
  doc.save(`IPFT_STATE_${state.year}_${biSlug}_${formattedDate}.pdf`);
}

export function downloadIpftStateExcel(state: IpftBiannualStateSnapshot): void {
  const computedRows = state.rows.map(computeIpftRow);
  const totalRow = computeIpftTotalRow(state.rows);
  const sortedFailed = [...state.failedList].sort(
    (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
  );
  const sortedNonAttended = [...state.nonAttended].sort(
    (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
  );
  const formattedDate = formatIpftDateDDMMYYYY(state.date);
  const titles = buildIpftBanglaSectionTitles(state.biannual);

  const summarySheetRows: any[][] = [
    [state.title, `DATE: ${formattedDate}`],
    [],
    [
      'BTY',
      'POSTED',
      'ATTS',
      'MSN',
      'CAT-C',
      'NCE/U',
      '45-OVER',
      'OFFR',
      'TOTUL OUT',
      'PRESENT',
      'ATND',
      'NOT ATND',
      'PASSED',
      'FAILED',
      'Rmk',
    ],
    ...computedRows.map((r) => [
      r.battery,
      r.posted,
      r.atts,
      r.msn,
      r.catC,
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
      totalRow.catC,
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

  const failedSheetRows: any[][] = [
    [titles.failedHeading],
    [titles.unitSubheading, `DATE: ${formattedDate}`],
    [],
    ['ক্র/নং', 'পদবী', 'নাম', 'ব্যাটারী', 'অংশগ্রহণ করেছে', 'ফেল এর বিষয় সমূহ', 'শারীরিক সমস্যার কারন', 'মন্তব্য'],
    ...sortedFailed.map((entry, idx) => [
      `${toBanglaDigits(idx + 1)}।`,
      entry.rankTradeBn,
      entry.nameBn,
      getIpftBanglaBattery(entry.battery),
      entry.attemptsBn || '৩ বার',
      entry.failedSubjectsBn || '',
      entry.medicalReasonBn || '',
      entry.remarksBn || '',
    ]),
  ];

  const naSheetRows: any[][] = [
    [titles.notAttendedHeading],
    [titles.unitSubheading, `DATE: ${formattedDate}`],
    [],
    ['ক্র/নং', 'পদবী', 'নাম', 'ব্যাটারী', 'মন্তব্য'],
    ...sortedNonAttended.map((entry, idx) => [
      `${toBanglaDigits(idx + 1)}।`,
      entry.rankTradeBn,
      entry.nameBn,
      getIpftBanglaBattery(entry.battery),
      entry.remarksBn || '',
    ]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(summarySheetRows), 'IPFT State Matrix');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(failedSheetRows), 'Failed List');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(naSheetRows), 'Not Attended List');
  const biSlug = state.biannual === '1st Biannual' ? '1st' : '2nd';
  XLSX.writeFile(wb, `IPFT_STATE_${state.year}_${biSlug}_${formattedDate}.xlsx`);
}

export interface IpftNominalExportItem {
  snkNo: string;
  rk: string;
  trade: string;
  name: string;
  battery: IpftBatteryKey;
  locationOrDetail: string;
  categoryLabel: string;
  remarks?: string;
}

export async function downloadIpftCategoryNominalPdf(params: {
  titleBanner: string;
  dateLabel: string;
  title: string;
  categoryShort: string;
  batteryLabel: string;
  items: IpftNominalExportItem[];
}): Promise<void> {
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const { titleBanner, dateLabel, title, categoryShort, batteryLabel, items } = params;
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
        getIpftBanglaBattery(item.battery),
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
  doc.save(`IPFT_${safeCat}_${dateLabel}.pdf`);
}

export function downloadIpftCategoryNominalExcel(params: {
  titleBanner: string;
  dateLabel: string;
  title: string;
  categoryShort: string;
  batteryLabel: string;
  items: IpftNominalExportItem[];
}): void {
  const { titleBanner, dateLabel, title, categoryShort, batteryLabel, items } = params;
  const rows: any[][] = [
    [`${titleBanner} — ${title}`],
    [`ব্যাটারী: ${batteryLabel}`, `DATE: ${dateLabel}`, `মোট: ${items.length} জন`],
    [],
    ['ক্র/নং', 'সেনা নং', 'পদবী', 'ট্রেড', 'নাম', 'ব্যাটারী', 'অবস্থান / বিবরণ', 'ক্যাটাগরী', 'মন্তব্য'],
    ...items.map((item, idx) => [
      `${toBanglaDigits(idx + 1)}।`,
      item.snkNo,
      item.rk,
      item.trade,
      item.name,
      getIpftBanglaBattery(item.battery),
      item.locationOrDetail,
      item.categoryLabel,
      item.remarks || '',
    ]),
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), categoryShort.slice(0, 31));
  const safeCat = categoryShort.replace(/[^a-zA-Z0-9_-]+/g, '_');
  XLSX.writeFile(wb, `IPFT_${safeCat}_${dateLabel}.xlsx`);
}

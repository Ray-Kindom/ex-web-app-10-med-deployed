import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, Printer, X } from 'lucide-react';
import {
  SpdMarchYearStateSnapshot,
  computeSpdMarchRow,
  computeSpdMarchTotalRow,
  formatSpdStateDateDDMMYYYY,
  getSpdBanglaBattery,
  padSpdTwoDigits,
} from '../../data/spdMarchStateSeedData';
import { toBanglaDigits } from '../../data/familyManSeedData';
import {
  downloadSpdMarchStateExcel,
  downloadSpdMarchStatePdf,
} from '../../utils/spdMarchStateExport';

interface SpdMarchStatePrintSheetProps {
  isOpen: boolean;
  onClose: () => void;
  state: SpdMarchYearStateSnapshot;
}

const MAIN_VERTICAL_COLS = [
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
];

const SUMMARY_SUB_COLS = ['1st', '2nd', '3rd', '4th', '5th'];

export const SpdMarchStatePrintSheet: React.FC<SpdMarchStatePrintSheetProps> = ({
  isOpen,
  onClose,
  state,
}) => {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-spd-march-state');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const computedRows = useMemo(
    () => state.rows.map(computeSpdMarchRow),
    [state.rows]
  );
  const totalRow = useMemo(
    () => computeSpdMarchTotalRow(state.rows),
    [state.rows]
  );
  const sortedNonAttended = useMemo(
    () =>
      [...state.nonAttended].sort(
        (a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)
      ),
    [state.nonAttended]
  );

  const formattedDate = formatSpdStateDateDDMMYYYY(state.date);
  const showFifthDigits = totalRow.summary5th > 0;

  const handlePrint = () => {
    document.body.classList.add('printing-spd-march-state');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-spd-march-state');
    }, 800);
  };

  const handleDownloadPdf = async () => {
    if (isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    try {
      await downloadSpdMarchStatePdf(state);
    } catch (err) {
      console.error('Speed March PDF generation error:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    try {
      downloadSpdMarchStateExcel(state);
    } catch (err) {
      console.error('Speed March Excel generation error:', err);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      id="spd-march-state-print-portal"
      className="fixed inset-0 z-[100] bg-slate-900/80 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 print:p-0 print:bg-white print:static"
    >
      {/* Print Controls Toolbar (Hidden on actual print) */}
      <div className="max-w-[210mm] mx-auto mb-3 bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white shadow-xl print:hidden">
        <div className="text-xs sm:text-sm font-semibold">
          {state.title} (অফিসিয়াল প্রিন্ট ও ডাউনলোড — A4 Portrait)
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={isGeneratingPdf}
            onClick={handleDownloadPdf}
            className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isGeneratingPdf ? 'তৈরি হচ্ছে...' : 'PDF ডাউনলোড'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadExcel}
            className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Excel</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            title="প্রিন্টার প্রিভিউ খুলুন"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>প্রিন্ট</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white cursor-pointer"
            title="বন্ধ করুন"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* A4 Official Sheet */}
      <div
        className="max-w-[210mm] mx-auto bg-white text-black shadow-2xl print:shadow-none px-5 py-6 print:p-0"
        style={{
          fontFamily: "'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif",
        }}
      >
        {/* Top Title */}
        <div className="text-center mb-2.5">
          <h1 className="text-[17px] font-extrabold tracking-wide underline underline-offset-4 leading-tight">
            {state.title}
          </h1>
          <div className="text-[14px] font-extrabold tracking-wide underline underline-offset-4 mt-1">
            DATE: {formattedDate}
          </div>
        </div>

        {/* 18-Column Summary Matrix Table */}
        <table
          className="w-full border-collapse text-[10px] text-black mb-4"
          style={{ border: '1.2px solid #000' }}
        >
          <thead>
            <tr>
              <th
                rowSpan={2}
                className="border border-black px-1.5 py-1.5 text-center font-extrabold align-middle"
                style={{ width: '62px' }}
              >
                BTY
              </th>
              {MAIN_VERTICAL_COLS.map((label) => (
                <th
                  key={label}
                  rowSpan={2}
                  className="border border-black px-0.5 py-2 text-center font-extrabold align-bottom"
                  style={{ height: '78px', minWidth: '24px' }}
                >
                  <div
                    className="mx-auto leading-none whitespace-nowrap font-extrabold text-[9.5px]"
                    style={{
                      writingMode: 'vertical-rl',
                      transform: 'rotate(180deg)',
                    }}
                  >
                    {label}
                  </div>
                </th>
              ))}
              <th
                colSpan={5}
                className="border border-black px-1 py-1 text-center font-extrabold text-[10.5px]"
              >
                SUMMARY
              </th>
              <th
                rowSpan={2}
                className="border border-black px-0.5 py-2 text-center font-extrabold align-bottom"
                style={{ minWidth: '50px' }}
              >
                <div
                  className="mx-auto leading-none whitespace-nowrap font-extrabold text-[9.5px]"
                  style={{
                    writingMode: 'vertical-rl',
                    transform: 'rotate(180deg)',
                  }}
                >
                  RMK
                </div>
              </th>
            </tr>
            <tr>
              {SUMMARY_SUB_COLS.map((label) => (
                <th
                  key={label}
                  className="border border-black px-0.5 py-1.5 text-center font-extrabold align-bottom"
                  style={{ height: '54px', minWidth: '24px' }}
                >
                  <div
                    className="mx-auto leading-none whitespace-nowrap font-extrabold text-[9.5px]"
                    style={{
                      writingMode: 'vertical-rl',
                      transform: 'rotate(180deg)',
                    }}
                  >
                    {label}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {computedRows.map((row) => (
              <tr key={row.battery}>
                <td className="border border-black px-1.5 py-0.5 text-left font-bold whitespace-nowrap">
                  {row.battery}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.posted)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.attsOsl)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.msn)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.catC)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.exempted)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.over45)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.offr)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.totalOut)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.present)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.atnd)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.notAtnd)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.summary1st)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.summary2nd)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.summary3rd)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {padSpdTwoDigits(row.summary4th)}
                </td>
                <td className="border border-black px-0.5 py-0.5 text-center font-bold tabular-nums">
                  {showFifthDigits || row.summary5th > 0
                    ? padSpdTwoDigits(row.summary5th)
                    : ''}
                </td>
                <td className="border border-black px-1 py-0.5 text-center text-[9.5px]">
                  {row.rmk}
                </td>
              </tr>
            ))}

            {/* Total Row */}
            <tr>
              <td className="border border-black px-1.5 py-0.5 text-left font-extrabold">
                Total
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.posted)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.attsOsl)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.msn)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.catC)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.exempted)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.over45)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.offr)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.totalOut)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.present)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.atnd)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.notAtnd)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.summary1st)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.summary2nd)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.summary3rd)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {padSpdTwoDigits(totalRow.summary4th)}
              </td>
              <td className="border border-black px-0.5 py-0.5 text-center font-extrabold tabular-nums">
                {showFifthDigits ? padSpdTwoDigits(totalRow.summary5th) : ''}
              </td>
              <td className="border border-black px-1 py-0.5 text-center">
                {totalRow.rmk}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Bangla Non-Attended List Heading */}
        <div className="text-center mb-2">
          <div className="text-[13px] font-bold underline underline-offset-4 leading-snug">
            স্প্রীড মার্চ অংশগ্রহণ না করা পার্টির নামীয় তালিকা
          </div>
          <div className="text-[12.5px] font-bold underline underline-offset-4 leading-snug mt-0.5">
            ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি
          </div>
        </div>

        {/* 7-Column Bangla Non-Attended Table */}
        <table
          className="w-full border-collapse text-[10.5px] text-black"
          style={{ border: '1.2px solid #000' }}
        >
          <thead>
            <tr>
              <th className="border border-black px-1.5 py-1 text-center font-bold w-10">
                ক্র/নং
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold">
                পদবী
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold">
                নাম
              </th>
              <th className="border border-black px-1.5 py-1 text-center font-bold w-16">
                ব্যাটারী
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold">
                না করার কারন
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold">
                অবস্থান
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold">
                মন্তব্য
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedNonAttended.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="border border-black px-3 py-4 text-center"
                >
                  স্প্রীড মার্চ অংশগ্রহণ না করা কোনো সদস্য নেই।
                </td>
              </tr>
            ) : (
              sortedNonAttended.map((entry, idx) => (
                <tr
                  key={entry.id}
                  className={entry.isBold ? 'font-bold' : 'font-normal'}
                >
                  <td className="border border-black px-1 py-0.5 text-center">
                    {toBanglaDigits(idx + 1)}।
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-left whitespace-nowrap">
                    {entry.rankTradeBn}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-left">
                    {entry.nameBn}
                  </td>
                  <td className="border border-black px-1 py-0.5 text-center whitespace-nowrap">
                    {getSpdBanglaBattery(entry.battery)}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-center">
                    {entry.reasonBn}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-center">
                    {entry.locationBn}
                  </td>
                  <td className="border border-black px-1.5 py-0.5 text-center">
                    {entry.remarksBn}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>,
    document.body
  );
};

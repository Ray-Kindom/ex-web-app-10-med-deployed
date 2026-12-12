import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, Printer, X } from 'lucide-react';
import {
  RetYearStateSnapshot,
  computeRetRow,
  computeRetTotalRow,
  formatRetDateDDMMYYYY,
  getRetBanglaBattery,
  padRetTwoDigits,
} from '../../data/retStateSeedData';
import { toBanglaDigits } from '../../data/familyManSeedData';
import { downloadRetStateExcel, downloadRetStatePdf } from '../../utils/retStateExport';

interface RetStatePrintSheetProps {
  isOpen: boolean;
  onClose: () => void;
  state: RetYearStateSnapshot;
}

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

export const RetStatePrintSheet: React.FC<RetStatePrintSheetProps> = ({
  isOpen,
  onClose,
  state,
}) => {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-ret-state');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const computedRows = useMemo(() => state.rows.map(computeRetRow), [state.rows]);
  const totalRow = useMemo(() => computeRetTotalRow(state.rows), [state.rows]);

  const sortedNonAttended = useMemo(
    () =>
      [...state.nonAttended].sort((a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)),
    [state.nonAttended]
  );

  const formattedDate = formatRetDateDDMMYYYY(state.date);

  const handlePrint = () => {
    document.body.classList.add('printing-ret-state');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-ret-state');
    }, 800);
  };

  const handleDownloadPdf = async () => {
    if (isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    try {
      await downloadRetStatePdf(state);
    } catch (err) {
      console.error('RET PDF generation error:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    try {
      downloadRetStateExcel(state);
    } catch (err) {
      console.error('RET Excel generation error:', err);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      id="ret-state-print-portal"
      className="fixed inset-0 z-[100] bg-slate-900/80 backdrop-blur-xs overflow-y-auto p-4 sm:p-6 print:p-0 print:bg-white print:static"
    >
      {/* Print Controls Toolbar (Hidden on actual print) */}
      <div className="max-w-[210mm] mx-auto mb-3 bg-slate-900 border border-slate-700 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white shadow-xl print:hidden">
        <div className="text-xs sm:text-sm font-semibold">
          RET STATE–{state.year} (অফিসিয়াল প্রিন্ট ও ডাউনলোড — A4 Portrait)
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
        className="max-w-[210mm] mx-auto bg-white text-black shadow-2xl print:shadow-none px-6 py-7 print:p-0"
        style={{
          fontFamily: "'Plus Jakarta Sans', 'Noto Sans Bengali', sans-serif",
        }}
      >
        {/* Top Title */}
        <div className="text-center mb-2.5">
          <h1 className="text-[18px] font-extrabold tracking-wide underline underline-offset-4 leading-tight">
            RET STATE–{state.year}
          </h1>
          <div className="text-[15px] font-extrabold tracking-wide underline underline-offset-4 mt-1">
            DATE: {formattedDate}
          </div>
        </div>

        {/* Summary Matrix Table */}
        <table
          className="w-full border-collapse text-[11px] text-black mb-4"
          style={{ border: '1.2px solid #000' }}
        >
          <thead>
            <tr>
              <th
                className="border border-black px-2 py-2 text-center font-extrabold align-top"
                style={{ width: '74px' }}
              >
                BTY
              </th>
              {VERTICAL_COLS.map((col) => (
                <th
                  key={col.key}
                  className="border border-black px-1 py-2 text-center font-extrabold align-bottom"
                  style={{ height: '78px', minWidth: col.key === 'rmk' ? '64px' : '32px' }}
                >
                  <div
                    className="mx-auto leading-none whitespace-nowrap font-extrabold text-[10.5px]"
                    style={{
                      writingMode: 'vertical-rl',
                      transform: 'rotate(180deg)',
                    }}
                  >
                    {col.label}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {computedRows.map((row) => (
              <tr key={row.battery}>
                <td className="border border-black px-2 py-1 text-left font-bold whitespace-nowrap">
                  {row.battery}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.posted)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.atts)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.msn)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.nceU)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.over45)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.offr)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.totalOut)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.present)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.atnd)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.notAtnd)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.passed)}
                </td>
                <td className="border border-black px-1 py-1 text-center font-bold tabular-nums">
                  {padRetTwoDigits(row.failed)}
                </td>
                <td className="border border-black px-1.5 py-1 text-center text-[10px]">
                  {row.rmk || ''}
                </td>
              </tr>
            ))}

            {/* Total Row */}
            <tr className="font-extrabold">
              <td className="border border-black px-2 py-1 text-left font-extrabold">Total</td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.posted)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.atts)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.msn)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.nceU)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.over45)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.offr)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.totalOut)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.present)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.atnd)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.notAtnd)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.passed)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padRetTwoDigits(totalRow.failed)}
              </td>
              <td className="border border-black px-1.5 py-1 text-center font-extrabold">
                {totalRow.rmk || ''}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Bottom Table Heading */}
        <div
          className="text-center mb-2"
          style={{
            fontFamily: "'Noto Sans Bengali', 'SolaimanLipi', 'Kalpurush', sans-serif",
          }}
        >
          <h2 className="text-[13.5px] font-bold underline underline-offset-4">
            আরইটি অংশগ্রহণ না করা পার্টির নামীয় তালিকা
          </h2>
          <div className="text-[13px] font-bold underline underline-offset-4 mt-0.5">
            ১০ মিডিয়াম রেজিমেন্ট আর্টিলারি
          </div>
        </div>

        {/* Non-Attending Nominal Table */}
        <table
          className="w-full border-collapse text-[11px] leading-[1.35] text-black"
          style={{
            border: '1.2px solid #000',
            fontFamily: "'Noto Sans Bengali', 'SolaimanLipi', 'Kalpurush', sans-serif",
          }}
        >
          <thead>
            <tr>
              <th className="border border-black px-1.5 py-1 text-center font-bold" style={{ width: '44px' }}>
                ক্র/নং
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold" style={{ width: '132px' }}>
                পদবী
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold">
                নাম
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold" style={{ width: '68px' }}>
                ব্যাটারী
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold" style={{ width: '120px' }}>
                অবস্থান
              </th>
              <th className="border border-black px-2 py-1 text-center font-bold" style={{ width: '110px' }}>
                মন্তব্য
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedNonAttended.length === 0 ? (
              <tr>
                <td colSpan={6} className="border border-black px-3 py-4 text-center text-slate-600">
                  আরইটি-তে অংশগ্রহণ না করা কোনো সদস্য নেই।
                </td>
              </tr>
            ) : (
              sortedNonAttended.map((entry, idx) => (
                <tr
                  key={entry.id || idx}
                  className={`break-inside-avoid ${entry.isBold ? 'font-bold' : ''}`}
                >
                  <td className="border border-black px-1.5 py-0.5 text-center align-middle">
                    {toBanglaDigits(idx + 1)}।
                  </td>
                  <td className="border border-black px-2 py-0.5 text-left align-middle">
                    {entry.rankTradeBn}
                  </td>
                  <td className="border border-black px-2 py-0.5 text-left align-middle">
                    {entry.nameBn}
                  </td>
                  <td className="border border-black px-2 py-0.5 text-center align-middle">
                    {getRetBanglaBattery(entry.battery)}
                  </td>
                  <td className="border border-black px-2 py-0.5 text-center align-middle">
                    {entry.locationBn}
                  </td>
                  <td className="border border-black px-2 py-0.5 text-center align-middle">
                    {entry.remarksBn || ''}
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

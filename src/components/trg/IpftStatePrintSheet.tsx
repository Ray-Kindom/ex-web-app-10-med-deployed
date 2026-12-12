import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, FileSpreadsheet, Printer, X } from 'lucide-react';
import {
  IpftBiannualStateSnapshot,
  buildIpftBanglaSectionTitles,
  computeIpftRow,
  computeIpftTotalRow,
  formatIpftDateDDMMYYYY,
  getIpftBanglaBattery,
  padIpftTwoDigits,
} from '../../data/ipftStateSeedData';
import { toBanglaDigits } from '../../data/familyManSeedData';
import { downloadIpftStateExcel, downloadIpftStatePdf } from '../../utils/ipftStateExport';

interface IpftStatePrintSheetProps {
  isOpen: boolean;
  onClose: () => void;
  state: IpftBiannualStateSnapshot;
}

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

export const IpftStatePrintSheet: React.FC<IpftStatePrintSheetProps> = ({
  isOpen,
  onClose,
  state,
}) => {
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-ipft-state');
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      cleanup();
    };
  }, []);

  const computedRows = useMemo(() => state.rows.map(computeIpftRow), [state.rows]);
  const totalRow = useMemo(() => computeIpftTotalRow(state.rows), [state.rows]);

  const sortedFailed = useMemo(
    () =>
      [...state.failedList].sort((a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)),
    [state.failedList]
  );

  const sortedNonAttended = useMemo(
    () =>
      [...state.nonAttended].sort((a, b) => (a.serialOrder || 0) - (b.serialOrder || 0)),
    [state.nonAttended]
  );

  const formattedDate = formatIpftDateDDMMYYYY(state.date);
  const titles = useMemo(() => buildIpftBanglaSectionTitles(state.biannual), [state.biannual]);

  const handlePrint = () => {
    document.body.classList.add('printing-ipft-state');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-ipft-state');
    }, 800);
  };

  const handleDownloadPdf = async () => {
    if (isGeneratingPdf) return;
    setIsGeneratingPdf(true);
    try {
      await downloadIpftStatePdf(state);
    } catch (err) {
      console.error('IPFT PDF generation error:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const handleDownloadExcel = () => {
    try {
      downloadIpftStateExcel(state);
    } catch (err) {
      console.error('IPFT Excel generation error:', err);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div
      id="ipft-state-print-portal"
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

        {/* 15-Column Summary Matrix Table */}
        <table
          className="w-full border-collapse text-[10.5px] text-black mb-4"
          style={{ border: '1.2px solid #000' }}
        >
          <thead>
            <tr>
              <th
                className="border border-black px-1.5 py-1.5 text-center font-extrabold align-middle"
                style={{ width: '68px' }}
              >
                BTY
              </th>
              {VERTICAL_COLS.map((col) => (
                <th
                  key={col.key}
                  className="border border-black px-0.5 py-2 text-center font-extrabold align-bottom"
                  style={{ height: '76px', minWidth: col.key === 'rmk' ? '58px' : '28px' }}
                >
                  <div
                    className="mx-auto leading-none whitespace-nowrap font-extrabold text-[10px]"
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
                <td className="border border-black px-1.5 py-0.5 text-left font-bold whitespace-nowrap">
                  {row.battery}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.posted)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.atts)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.msn)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.catC)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.nceU)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.over45)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.offr)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.totalOut)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.present)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.atnd)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.notAtnd)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.passed)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center font-bold tabular-nums">
                  {padIpftTwoDigits(row.failed)}
                </td>
                <td className="border border-black px-1 py-0.5 text-center text-[10px]">
                  {row.rmk}
                </td>
              </tr>
            ))}

            {/* Total Row */}
            <tr>
              <td className="border border-black px-1.5 py-1 text-left font-extrabold">
                Total
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.posted)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.atts)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.msn)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.catC)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.nceU)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.over45)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.offr)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.totalOut)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.present)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.atnd)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.notAtnd)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.passed)}
              </td>
              <td className="border border-black px-1 py-1 text-center font-extrabold tabular-nums">
                {padIpftTwoDigits(totalRow.failed)}
              </td>
              <td className="border border-black px-1 py-1 text-center text-[10px]">
                {totalRow.rmk}
              </td>
            </tr>
          </tbody>
        </table>

        {/* Table 2: Failed Nominal Roll */}
        <div
          style={{
            fontFamily: "'Noto Sans Bengali', 'SolaimanLipi', 'Kalpurush', sans-serif",
          }}
          className="mb-4"
        >
          <div className="text-center mb-1.5">
            <h2 className="text-[13.5px] font-bold underline underline-offset-4 leading-snug">
              {titles.failedHeading}
            </h2>
            <h3 className="text-[13px] font-bold underline underline-offset-4 leading-snug">
              {titles.unitSubheading}
            </h3>
          </div>

          <table
            className="w-full border-collapse text-[10px] leading-[1.3] text-black"
            style={{ border: '1.2px solid #000' }}
          >
            <thead className="table-header-group">
              <tr>
                <th className="border border-black px-1 py-1 text-center font-bold w-[34px]">
                  ক্র/নং
                </th>
                <th className="border border-black px-1.5 py-1 text-center font-bold w-[124px]">
                  পদবী
                </th>
                <th className="border border-black px-1.5 py-1 text-center font-bold">
                  নাম
                </th>
                <th className="border border-black px-1.5 py-1 text-center font-bold w-[62px]">
                  ব্যাটারী
                </th>
                <th className="border border-black px-1 py-1 text-center font-bold w-[72px]">
                  অংশগ্রহণ
                  <br />
                  করেছে
                </th>
                <th className="border border-black px-1 py-1 text-center font-bold w-[82px]">
                  ফেল এর
                  <br />
                  বিষয় সমূহ
                </th>
                <th className="border border-black px-1.5 py-1 text-center font-bold w-[104px]">
                  শারীরিক সমস্যার কারন
                </th>
                <th className="border border-black px-1.5 py-1 text-center font-bold w-[66px]">
                  মন্তব্য
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedFailed.length === 0 ? (
                <tr>
                  <td colSpan={8} className="border border-black px-3 py-4 text-center">
                    আইপিএফটি ফেল তালিকায় কোনো সদস্য নেই।
                  </td>
                </tr>
              ) : (
                sortedFailed.map((entry, idx) => (
                  <tr
                    key={entry.id}
                    className={`break-inside-avoid ${entry.isBold ? 'font-bold' : 'font-normal'}`}
                  >
                    <td className="border border-black px-1 py-0.5 text-center align-middle">
                      {toBanglaDigits(idx + 1)}।
                    </td>
                    <td className="border border-black px-1.5 py-0.5 text-left align-middle whitespace-nowrap">
                      {entry.rankTradeBn}
                    </td>
                    <td className="border border-black px-1.5 py-0.5 text-left align-middle">
                      {entry.nameBn}
                    </td>
                    <td className="border border-black px-1.5 py-0.5 text-center align-middle whitespace-nowrap">
                      {getIpftBanglaBattery(entry.battery)}
                    </td>
                    <td className="border border-black px-1 py-0.5 text-center align-middle whitespace-nowrap">
                      {entry.attemptsBn || '৩ বার'}
                    </td>
                    <td className="border border-black px-1.5 py-0.5 text-center align-middle">
                      {entry.failedSubjectsBn}
                    </td>
                    <td className="border border-black px-1.5 py-0.5 text-center align-middle">
                      {entry.medicalReasonBn}
                    </td>
                    <td className="border border-black px-1.5 py-0.5 text-center align-middle">
                      {entry.remarksBn}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Table 3: Not Attended Nominal Roll */}
        <div
          style={{
            fontFamily: "'Noto Sans Bengali', 'SolaimanLipi', 'Kalpurush', sans-serif",
          }}
        >
          <div className="text-center mb-1.5">
            <h2 className="text-[13.5px] font-bold underline underline-offset-4 leading-snug">
              {titles.notAttendedHeading}
            </h2>
            <h3 className="text-[13px] font-bold underline underline-offset-4 leading-snug">
              {titles.unitSubheading}
            </h3>
          </div>

          <table
            className="w-full border-collapse text-[10.5px] leading-[1.35] text-black"
            style={{ border: '1.2px solid #000' }}
          >
            <thead className="table-header-group">
              <tr>
                <th className="border border-black px-1.5 py-1 text-center font-bold w-[42px]">
                  ক্র/নং
                </th>
                <th className="border border-black px-2 py-1 text-center font-bold w-[155px]">
                  পদবী
                </th>
                <th className="border border-black px-2 py-1 text-center font-bold">
                  নাম
                </th>
                <th className="border border-black px-2 py-1 text-center font-bold w-[108px]">
                  ব্যাটারী
                </th>
                <th className="border border-black px-2 py-1 text-center font-bold w-[150px]">
                  মন্তব্য
                </th>
              </tr>
            </thead>
            <tbody>
              {sortedNonAttended.length === 0 ? (
                <tr>
                  <td colSpan={5} className="border border-black px-3 py-4 text-center">
                    আইপিএফটি না করা কোনো সদস্য নেই।
                  </td>
                </tr>
              ) : (
                sortedNonAttended.map((entry, idx) => (
                  <tr
                    key={entry.id}
                    className={`break-inside-avoid ${entry.isBold ? 'font-bold' : 'font-normal'}`}
                  >
                    <td className="border border-black px-1.5 py-0.5 text-center align-middle">
                      {toBanglaDigits(idx + 1)}।
                    </td>
                    <td className="border border-black px-2 py-0.5 text-left align-middle whitespace-nowrap">
                      {entry.rankTradeBn}
                    </td>
                    <td className="border border-black px-2 py-0.5 text-left align-middle">
                      {entry.nameBn}
                    </td>
                    <td className="border border-black px-2 py-0.5 text-center align-middle whitespace-nowrap">
                      {getIpftBanglaBattery(entry.battery)}
                    </td>
                    <td className="border border-black px-2 py-0.5 text-center align-middle">
                      {entry.remarksBn}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>,
    document.body
  );
};

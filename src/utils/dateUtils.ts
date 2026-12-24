export interface YmdDiff {
  years: number;
  months: number;
  days: number;
}

export const parseLocalDate = (raw?: string | null): Date | null => {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // YYYY-MM-DD or YYYY/MM/DD (with optional ISO time suffix)
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s].*)?$/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return new Date(year, month - 1, day);
    }
  }

  // DD-MM-YYYY or DD/MM/YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    if (year >= 1900 && month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return new Date(year, month - 1, day);
    }
  }

  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return null;
};

export const formatDateDMY = (raw?: string | null): string => {
  if (!raw) return '';
  const d = parseLocalDate(raw);
  if (!d) return String(raw);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const yyyy = d.getFullYear();
  return `${dd}-${mm}-${yyyy}`;
};

export const calculateYmdDiff = (fromDate: Date, toDate: Date): YmdDiff => {
  let start = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate());
  let end = new Date(toDate.getFullYear(), toDate.getMonth(), toDate.getDate());
  if (end < start) {
    const tmp = start;
    start = end;
    end = tmp;
  }

  let years = end.getFullYear() - start.getFullYear();
  let months = end.getMonth() - start.getMonth();
  let days = end.getDate() - start.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthEnd = new Date(end.getFullYear(), end.getMonth(), 0);
    days += prevMonthEnd.getDate();
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  return {
    years: Math.max(0, years),
    months: Math.max(0, months),
    days: Math.max(0, days),
  };
};

export const formatYmdBangla = (diff: YmdDiff, zeroFallback = '0 দিন'): string => {
  const parts: string[] = [];
  if (diff.years > 0) parts.push(`${diff.years} বছর`);
  if (diff.months > 0) parts.push(`${diff.months} মাস`);
  if (diff.days > 0) parts.push(`${diff.days} দিন`);
  return parts.length > 0 ? parts.join(' ') : zeroFallback;
};

export const formatYmdEnglish = (diff: YmdDiff, zeroFallback = '0 d'): string => {
  const parts: string[] = [];
  if (diff.years > 0) parts.push(`${diff.years}y`);
  if (diff.months > 0) parts.push(`${diff.months}m`);
  if (diff.days > 0) parts.push(`${diff.days}d`);
  return parts.length > 0 ? parts.join(' ') : zeroFallback;
};

export interface OutOfUnitDurationInfo {
  startFormatted: string;
  endFormatted: string;
  dateRangeText: string;
  dateRangeTextEn: string;
  totalTextBn: string;
  totalTextEn: string;
  statusTextBn: string;
  statusTextEn: string;
  singleTextBn: string;
  singleTextEn: string;
  statusKind: 'remaining' | 'today' | 'overdue' | 'ongoing' | 'none';
}

export const computeOutOfUnitDuration = (
  startStr?: string | null,
  endStr?: string | null,
  admissionStr?: string | null
): OutOfUnitDurationInfo => {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  const effectiveStartRaw = startStr || admissionStr || '';
  const startDate = parseLocalDate(effectiveStartRaw);
  const endDate = parseLocalDate(endStr);

  const startFormatted = startDate ? formatDateDMY(effectiveStartRaw) : '';
  const endFormatted = endDate ? formatDateDMY(endStr) : '';

  let dateRangeText = 'চলমান';
  let dateRangeTextEn = 'Ongoing';
  if (startFormatted && endFormatted) {
    dateRangeText = `${startFormatted} → ${endFormatted}`;
    dateRangeTextEn = `${startFormatted} - ${endFormatted}`;
  } else if (startFormatted) {
    dateRangeText = admissionStr && !startStr
      ? `ভর্তি: ${startFormatted}`
      : `${startFormatted} → চলমান`;
    dateRangeTextEn = admissionStr && !startStr
      ? `Adm: ${startFormatted}`
      : `${startFormatted} - Ongoing`;
  } else if (endFormatted) {
    dateRangeText = `যোগদান: ${endFormatted}`;
    dateRangeTextEn = `Join: ${endFormatted}`;
  }

  let totalTextBn = '';
  let totalTextEn = '';
  let statusTextBn = '';
  let statusTextEn = '';
  let statusKind: OutOfUnitDurationInfo['statusKind'] = 'none';

  if (startDate && endDate) {
    const totalDiff = calculateYmdDiff(startDate, endDate);
    // Treat same-day span as 1 day
    const isSameDay = startDate.getTime() === endDate.getTime();
    totalTextBn = isSameDay ? '1 দিন' : formatYmdBangla(totalDiff);
    totalTextEn = isSameDay ? '1d' : formatYmdEnglish(totalDiff);
  } else if (startDate) {
    if (today.getTime() >= startDate.getTime()) {
      const elapsedDiff = calculateYmdDiff(startDate, today);
      totalTextBn = elapsedDiff.years === 0 && elapsedDiff.months === 0 && elapsedDiff.days === 0
        ? '1 দিন'
        : formatYmdBangla(elapsedDiff);
      totalTextEn = elapsedDiff.years === 0 && elapsedDiff.months === 0 && elapsedDiff.days === 0
        ? '1d'
        : formatYmdEnglish(elapsedDiff);
      statusTextBn = 'চলমান';
      statusTextEn = 'Ongoing';
      statusKind = 'ongoing';
    } else {
      const untilStart = calculateYmdDiff(today, startDate);
      statusTextBn = `${formatYmdBangla(untilStart)} পর শুরু`;
      statusTextEn = `Starts in ${formatYmdEnglish(untilStart)}`;
      statusKind = 'remaining';
    }
  }

  if (endDate) {
    if (endDate.getTime() > today.getTime()) {
      const remDiff = calculateYmdDiff(today, endDate);
      statusTextBn = `${formatYmdBangla(remDiff)} বাকি`;
      statusTextEn = `${formatYmdEnglish(remDiff)} left`;
      statusKind = 'remaining';
    } else if (endDate.getTime() === today.getTime()) {
      statusTextBn = 'আজ যোগদান';
      statusTextEn = 'Due Today';
      statusKind = 'today';
    } else {
      const overDiff = calculateYmdDiff(endDate, today);
      statusTextBn = `${formatYmdBangla(overDiff)} অতিরিক্ত`;
      statusTextEn = `${formatYmdEnglish(overDiff)} over`;
      statusKind = 'overdue';
    }
  }

  const singleTextBn =
    statusKind === 'ongoing'
      ? totalTextBn || statusTextBn || 'চলমান'
      : statusTextBn || totalTextBn || '—';
  const singleTextEn =
    statusKind === 'ongoing'
      ? totalTextEn || statusTextEn || 'Ongoing'
      : statusTextEn || totalTextEn || '-';

  return {
    startFormatted,
    endFormatted,
    dateRangeText,
    dateRangeTextEn,
    totalTextBn,
    totalTextEn,
    statusTextBn,
    statusTextEn,
    singleTextBn,
    singleTextEn,
    statusKind,
  };
};

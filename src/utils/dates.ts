const INDIA_TIMEZONE = 'Asia/Kolkata';

export interface BudgetCycleRange {
  startDate: string; // YYYY-MM-DD inclusive
  endDate: string; // YYYY-MM-DD inclusive
  label: string;
  anchorYear: number;
  anchorMonth: number; // 1..12
  cycleStartDay: number; // 1..28
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function getDaysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseIsoParts(isoDate: string): { year: number; month: number; day: number } | null {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

function formatMonthYear(year: number, month: number): string {
  const utcMidday = new Date(Date.UTC(year, month - 1, 15, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    month: 'short',
    year: 'numeric',
  }).format(utcMidday);
}

function formatShortDayMonth(isoDate: string, includeYear: boolean): string {
  const parts = parseIsoParts(isoDate);
  if (!parts) return isoDate;
  const utcMidday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
    ...(includeYear ? { year: 'numeric' } : {}),
  }).format(utcMidday);
}

function buildCycleForAnchor(
  anchorYear: number,
  anchorMonth: number,
  cycleStartDay: number
): BudgetCycleRange {
  const safeStartDay = Math.max(1, Math.min(28, Math.floor(cycleStartDay)));
  const startDate = toIsoDate(anchorYear, anchorMonth, safeStartDay);

  let endYear = anchorYear;
  let endMonth = anchorMonth;
  let endDay = getDaysInMonth(anchorYear, anchorMonth);

  if (safeStartDay > 1) {
    if (anchorMonth === 12) {
      endYear = anchorYear + 1;
      endMonth = 1;
    } else {
      endMonth = anchorMonth + 1;
    }
    endDay = safeStartDay - 1;
  }

  const endDate = toIsoDate(endYear, endMonth, endDay);
  const label =
    safeStartDay === 1
      ? formatMonthYear(anchorYear, anchorMonth)
      : `${formatShortDayMonth(startDate, anchorYear !== endYear)} – ${formatShortDayMonth(endDate, true)}`;

  return {
    startDate,
    endDate,
    label,
    anchorYear,
    anchorMonth,
    cycleStartDay: safeStartDay,
  };
}

/**
 * Returns today's date as "YYYY-MM-DD" in India Standard Time (Asia/Kolkata).
 */
export function getTodayIst(referenceDate: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: INDIA_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(referenceDate);
}

/**
 * Computes the active budget cycle date range containing referenceIsoDate.
 */
export function getBudgetCycleRange(
  referenceIsoDate: string,
  cycleStartDay: number = 1
): BudgetCycleRange {
  const parts = parseIsoParts(referenceIsoDate) ?? parseIsoParts(getTodayIst())!;
  const safeStartDay = Math.max(1, Math.min(28, Math.floor(cycleStartDay)));

  let anchorYear = parts.year;
  let anchorMonth = parts.month;

  if (parts.day < safeStartDay) {
    if (anchorMonth === 1) {
      anchorYear -= 1;
      anchorMonth = 12;
    } else {
      anchorMonth -= 1;
    }
  }

  return buildCycleForAnchor(anchorYear, anchorMonth, safeStartDay);
}

/**
 * Returns the budget cycle immediately preceding the provided cycle.
 */
export function getPreviousBudgetCycle(cycle: BudgetCycleRange): BudgetCycleRange {
  const anchorYear = cycle.anchorMonth === 1 ? cycle.anchorYear - 1 : cycle.anchorYear;
  const anchorMonth = cycle.anchorMonth === 1 ? 12 : cycle.anchorMonth - 1;
  return buildCycleForAnchor(anchorYear, anchorMonth, cycle.cycleStartDay);
}

/**
 * Stable key for caching or selecting a budget cycle (e.g. "2026-11-01").
 */
export function getBudgetCycleKey(cycle: BudgetCycleRange): string {
  return cycle.startDate;
}

/**
 * Generates the current cycle followed by (count - 1) preceding cycles for the month picker.
 */
export function buildRecentBudgetCycles(
  currentCycle: BudgetCycleRange,
  count: number = 18
): BudgetCycleRange[] {
  const cycles: BudgetCycleRange[] = [currentCycle];
  let cursor = currentCycle;
  for (let i = 1; i < count; i += 1) {
    cursor = getPreviousBudgetCycle(cursor);
    cycles.push(cursor);
  }
  return cycles;
}

export function isDateInRange(isoDate: string, startDate: string, endDate: string): boolean {
  return isoDate >= startDate && isoDate <= endDate;
}

/**
 * Returns the calendar date N days before isoDate ("YYYY-MM-DD").
 */
export function subtractDaysIso(isoDate: string, days: number): string {
  const parts = parseIsoParts(isoDate);
  if (!parts) return isoDate;
  const safeDays = Number.isFinite(days) ? Math.trunc(days) : 0;
  const targetMs = Date.UTC(parts.year, parts.month - 1, parts.day) - safeDays * 86_400_000;
  const target = new Date(targetMs);
  return toIsoDate(target.getUTCFullYear(), target.getUTCMonth() + 1, target.getUTCDate());
}

/**
 * Returns the calendar date N days after isoDate ("YYYY-MM-DD").
 */
export function addDaysIso(isoDate: string, days: number): string {
  return subtractDaysIso(isoDate, -days);
}

/**
 * Returns the signed number of calendar days from fromIso to toIso (0 if same day, 30 if 30 days later).
 */
export function daysBetweenIso(fromIso: string, toIso: string): number {
  const from = parseIsoParts(fromIso);
  const to = parseIsoParts(toIso);
  if (!from || !to) return 0;
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toMs - fromMs) / 86_400_000);
}

/**
 * Returns the calendar date immediately preceding isoDate ("YYYY-MM-DD").
 */
export function getPreviousIsoDate(isoDate: string): string {
  return subtractDaysIso(isoDate, 1);
}

/**
 * Formats a "YYYY-MM-DD" string into a friendly readable date like "Fri, 27 Nov 2026".
 */
export function formatDisplayDate(isoDate: string): string {
  const parts = parseIsoParts(isoDate);
  if (!parts) return isoDate;

  const utcMidday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(utcMidday);
}

/**
 * Formats a "YYYY-MM-DD" string into a short label for compact controls (e.g. "Today", "26 Nov").
 */
export function formatCompactDateLabel(isoDate: string, todayIso: string): string {
  if (isoDate === todayIso) return 'Today';
  const parts = parseIsoParts(isoDate);
  if (!parts) return isoDate;

  const utcMidday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12, 0, 0));
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'short',
  }).format(utcMidday);
}

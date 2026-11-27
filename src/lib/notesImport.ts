import type {
  CategoryRule,
  Expense,
  ExpenseCategory,
  LearnedCategoryMap,
} from '../types/models';
import {
  normalizeItemKey,
  parseExpense,
  SEED_CATEGORY_RULES,
} from './parseExpense';

export interface ParsedNoteRow {
  rowId: string;
  lineNumber: number;
  rawLine: string;
  date: string; // YYYY-MM-DD
  item: string;
  amountPaise: number;
  amountNote?: string;
  category: ExpenseCategory;
}

export interface SkippedNoteLine {
  lineNumber: number;
  rawLine: string;
  reason: string;
}

export interface NotesParseResult {
  rows: ParsedNoteRow[];
  skipped: SkippedNoteLine[];
}

export interface ParseNotesOptions {
  year: number;
  rules?: CategoryRule[];
  learnedCategories?: LearnedCategoryMap;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const SKIP_PREFIXES = ['total', 'month budget', 'remaining'];

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return false;
  if (!Number.isInteger(month) || month < 1 || month > 12) return false;
  if (!Number.isInteger(day) || day < 1 || day > 31) return false;
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Matches a date heading line such as:
 * - "9 November"
 * - "09 Nov"
 * - "9th November:"
 * - "November 9"
 * - "9 November 2025"
 * Returns YYYY-MM-DD or null if the line is not a standalone date heading.
 */
export function parseNoteDateHeading(rawLine: string, defaultYear: number): string | null {
  const cleaned = rawLine
    .trim()
    .replace(/[:.,-]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) return null;

  // Pattern 1: "9 November" / "9th Nov" / "9 November 2025"
  const dayFirst = cleaned.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]+)(?:\s+(\d{4}))?$/);
  if (dayFirst) {
    const day = Number(dayFirst[1]);
    const month = MONTH_MAP[dayFirst[2].toLowerCase()];
    const year = dayFirst[3] ? Number(dayFirst[3]) : defaultYear;
    if (month && isValidCalendarDate(year, month, day)) {
      return toIsoDate(year, month, day);
    }
    return null;
  }

  // Pattern 2: "November 9" / "Nov 9th" / "November 9 2025"
  const monthFirst = cleaned.match(/^([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?$/);
  if (monthFirst) {
    const month = MONTH_MAP[monthFirst[1].toLowerCase()];
    const day = Number(monthFirst[2]);
    const year = monthFirst[3] ? Number(monthFirst[3]) : defaultYear;
    if (month && isValidCalendarDate(year, month, day)) {
      return toIsoDate(year, month, day);
    }
    return null;
  }

  return null;
}

function isSummarySkipLine(trimmedLine: string): boolean {
  const withoutBullet = trimmedLine.replace(/^(?:[-•*]\s+|\d+\s*[.)]\s+)/, '').trim().toLowerCase();
  return SKIP_PREFIXES.some((prefix) => {
    if (!withoutBullet.startsWith(prefix)) return false;
    const nextChar = withoutBullet[prefix.length];
    return nextChar === undefined || /[\s:=.\-(₹0-9]/.test(nextChar);
  });
}

function stripLeadingListPrefix(trimmedLine: string): string {
  return trimmedLine.replace(/^(?:\d+\s*[.)]|[-•*])\s+/, '').trim();
}

/**
 * Parses pasted Notes text into previewable expense rows plus a transparent list of skipped lines.
 */
export function parseNotesText(rawText: string, options: ParseNotesOptions): NotesParseResult {
  const lines = rawText.split(/\r?\n/);
  const rows: ParsedNoteRow[] = [];
  const skipped: SkippedNoteLine[] = [];

  const rules = options.rules ?? SEED_CATEGORY_RULES;
  const learnedCategories = options.learnedCategories ?? {};
  let currentDate: string | null = null;

  for (let i = 0; i < lines.length; i += 1) {
    const lineNumber = i + 1;
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      continue;
    }

    // Check summary/header skip prefixes first
    if (isSummarySkipLine(trimmed)) {
      skipped.push({
        lineNumber,
        rawLine: trimmed,
        reason: 'Summary or budget line',
      });
      continue;
    }

    // Check if this line starts a new date
    const headingDate = parseNoteDateHeading(trimmed, options.year);
    if (headingDate) {
      currentDate = headingDate;
      continue;
    }

    if (!currentDate) {
      skipped.push({
        lineNumber,
        rawLine: trimmed,
        reason: 'No date heading above this line (e.g. "9 November")',
      });
      continue;
    }

    const candidateText = stripLeadingListPrefix(trimmed);
    const parsed = parseExpense(candidateText, {
      rules,
      learnedCategories,
    });

    if (!parsed.ok) {
      skipped.push({
        lineNumber,
        rawLine: trimmed,
        reason: parsed.error,
      });
      continue;
    }

    rows.push({
      rowId: `note-${lineNumber}-${rows.length}`,
      lineNumber,
      rawLine: trimmed,
      date: currentDate,
      item: parsed.item,
      amountPaise: parsed.amountPaise,
      amountNote: parsed.amountNote,
      category: parsed.category,
    });
  }

  return { rows, skipped };
}

/**
 * Canonical duplicate key matching same date + normalized item name + exact paise amount.
 */
export function makeExpenseDuplicateKey(
  entry: Pick<Expense, 'date' | 'item' | 'amountPaise'>
): string {
  return `${entry.date}|${normalizeItemKey(entry.item)}|${Math.round(entry.amountPaise)}`;
}

/**
 * Filters candidate import entries against existing expenses (and earlier duplicates in the same batch).
 */
export function partitionDuplicateEntries<
  T extends Pick<Expense, 'date' | 'item' | 'amountPaise'>
>(
  candidates: T[],
  existingExpenses: ReadonlyArray<Pick<Expense, 'date' | 'item' | 'amountPaise'>>
): { unique: T[]; duplicateCount: number } {
  const seen = new Set<string>(existingExpenses.map(makeExpenseDuplicateKey));
  const unique: T[] = [];
  let duplicateCount = 0;

  for (const candidate of candidates) {
    const key = makeExpenseDuplicateKey(candidate);
    if (seen.has(key)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(key);
    unique.push(candidate);
  }

  return { unique, duplicateCount };
}

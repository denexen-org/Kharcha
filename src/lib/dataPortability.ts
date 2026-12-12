import {
  DEFAULT_EXPENSE_CATEGORIES,
  MAX_CATEGORIES,
  MAX_CATEGORY_NAME_LENGTH,
  MAX_FAVORITES,
  MAX_NOTE_LENGTH,
  type CategoryConfig,
  type CategoryRule,
  type Expense,
  type FavoriteItem,
  type LearnedCategoryMap,
  type UserSettings,
} from '../types/models';
import { MAX_ITEM_LENGTH, SEED_CATEGORY_RULES } from './parseExpense';
import {
  MAX_AMOUNT_PAISE,
  isDateMoreThanOneDayInFuture,
  isValidIsoDate,
} from './validation';

export interface KharchaBackupSettings {
  monthlyBudgetPaise: number;
  cycleStartDay: number;
  categories: CategoryConfig[];
  favorites: FavoriteItem[];
  categoryRules: CategoryRule[];
  learnedCategories: LearnedCategoryMap;
}

export interface KharchaBackupExpense {
  id: string;
  date: string;
  item: string;
  amountPaise: number;
  amountNote?: string;
  note?: string;
  category: string;
  potId?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface KharchaBackupV1 {
  version: 1;
  app: 'kharcha';
  exportedAt: string;
  settings: KharchaBackupSettings;
  expenses: KharchaBackupExpense[];
}

export type ParseBackupResult =
  | {
      ok: true;
      backup: KharchaBackupV1;
      totalPaise: number;
      earliestDate: string | null;
      latestDate: string | null;
      skippedInvalidExpenses: number;
      futureDateCount: number;
    }
  | {
      ok: false;
      error: string;
    };

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

function formatCsvRupees(amountPaise: number): string {
  const rupees = amountPaise / 100;
  return amountPaise % 100 === 0 ? String(Math.round(rupees)) : rupees.toFixed(2);
}

function escapeCsvText(value: string): string {
  // Guard against spreadsheet formula injection on text columns while preserving normal text cleanly
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

/**
 * Generates RFC 4180 CSV with columns: date,item,category,amount
 * Amounts are unformatted numeric ₹ values (e.g. 10 or 149.50) so Google Sheets parses them as numbers.
 */
export function buildExpensesCsv(expenses: ReadonlyArray<Expense>): string {
  const header = 'date,item,category,amount';
  const sorted = [...expenses].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });

  const lines = sorted.map((expense) => {
    return [
      escapeCsvText(expense.date),
      escapeCsvText(expense.item),
      escapeCsvText(expense.category),
      formatCsvRupees(expense.amountPaise),
    ].join(',');
  });

  return [header, ...lines].join('\r\n');
}

export function buildBackupPayload(
  settings: UserSettings,
  expenses: ReadonlyArray<Expense>,
  exportedAt: string = new Date().toISOString()
): KharchaBackupV1 {
  const sorted = [...expenses].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });

  return {
    version: 1,
    app: 'kharcha',
    exportedAt,
    settings: {
      monthlyBudgetPaise: settings.monthlyBudgetPaise,
      cycleStartDay: settings.cycleStartDay,
      categories: settings.categories,
      favorites: settings.favorites,
      categoryRules: settings.categoryRules,
      learnedCategories: settings.learnedCategories,
    },
    expenses: sorted.map((expense) => ({
      id: expense.id,
      date: expense.date,
      item: expense.item,
      amountPaise: expense.amountPaise,
      ...(expense.amountNote ? { amountNote: expense.amountNote } : {}),
      ...(expense.note ? { note: expense.note } : {}),
      category: expense.category,
      ...(expense.potId ? { potId: expense.potId } : {}),
      createdAt: expense.createdAt,
      updatedAt: expense.updatedAt,
    })),
  };
}

function sanitizeBackupCategoryName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = Array.from(raw.trim()).slice(0, MAX_CATEGORY_NAME_LENGTH).join('');
  return trimmed.length > 0 ? trimmed : null;
}

function sanitizeBackupCategories(raw: unknown): CategoryConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return DEFAULT_EXPENSE_CATEGORIES.map((name) => ({ name, hidden: false }));
  }
  const seen = new Set<string>();
  const cleaned: CategoryConfig[] = [];
  for (const item of raw.slice(0, MAX_CATEGORIES)) {
    let name: string | null = null;
    let hidden = false;
    if (typeof item === 'string') {
      name = sanitizeBackupCategoryName(item);
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      name = sanitizeBackupCategoryName(rec.name);
      hidden = Boolean(rec.hidden);
    }
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push({ name, hidden: key === 'other' ? false : hidden });
  }
  if (!seen.has('other')) {
    cleaned.push({ name: 'Other', hidden: false });
  }
  return cleaned;
}

function sanitizeBackupFavorites(raw: unknown): FavoriteItem[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: FavoriteItem[] = [];
  for (let i = 0; i < Math.min(raw.length, MAX_FAVORITES); i += 1) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const label =
      typeof rec.label === 'string'
        ? Array.from(rec.label.trim()).slice(0, MAX_ITEM_LENGTH).join('')
        : '';
    const amountPaise =
      typeof rec.defaultAmountPaise === 'number' && Number.isFinite(rec.defaultAmountPaise)
        ? Math.round(rec.defaultAmountPaise)
        : 0;
    const category = sanitizeBackupCategoryName(rec.category) ?? 'Other';
    const rawId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `fav-${i + 1}`;
    if (label && amountPaise > 0 && amountPaise <= MAX_AMOUNT_PAISE) {
      cleaned.push({
        id: rawId.slice(0, 64),
        label,
        defaultAmountPaise: amountPaise,
        category,
      });
    }
  }
  return cleaned;
}

function sanitizeBackupRules(raw: unknown): CategoryRule[] {
  if (!Array.isArray(raw)) return SEED_CATEGORY_RULES;
  const cleaned: CategoryRule[] = [];
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const keyword = typeof rec.keyword === 'string' ? rec.keyword.trim().slice(0, 60) : '';
    const category = sanitizeBackupCategoryName(rec.category);
    if (keyword && category) {
      cleaned.push({ keyword, category });
    }
  }
  return cleaned;
}

function sanitizeBackupLearned(raw: unknown): LearnedCategoryMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: LearnedCategoryMap = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>).slice(0, 200)) {
    const cleanKey = key.trim().toLowerCase().slice(0, 60);
    const category = sanitizeBackupCategoryName(value);
    if (cleanKey && category) {
      result[cleanKey] = category;
    }
  }
  return result;
}

/**
 * Validates and normalizes an uploaded Kharcha JSON backup file before showing the restore preview.
 */
export function parseBackupJson(rawText: string, todayIst?: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      error: 'This file is not valid JSON. Please choose a Kharcha backup file.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Backup file format is invalid.' };
  }

  const record = parsed as Record<string, unknown>;
  if (record.app !== 'kharcha' || record.version !== 1) {
    return {
      ok: false,
      error: 'Unrecognized backup format. Please select a Kharcha v1 JSON backup file.',
    };
  }

  if (!record.settings || typeof record.settings !== 'object' || Array.isArray(record.settings)) {
    return { ok: false, error: 'Backup is missing settings data.' };
  }

  if (!Array.isArray(record.expenses)) {
    return { ok: false, error: 'Backup is missing expenses list.' };
  }

  const rawSettings = record.settings as Record<string, unknown>;
  const monthlyBudgetPaise =
    typeof rawSettings.monthlyBudgetPaise === 'number' &&
    Number.isFinite(rawSettings.monthlyBudgetPaise) &&
    rawSettings.monthlyBudgetPaise >= 0
      ? Math.min(MAX_AMOUNT_PAISE, Math.round(rawSettings.monthlyBudgetPaise))
      : 500_000;

  const cycleStartDay =
    typeof rawSettings.cycleStartDay === 'number' && Number.isFinite(rawSettings.cycleStartDay)
      ? Math.max(1, Math.min(28, Math.floor(rawSettings.cycleStartDay)))
      : 1;

  const settings: KharchaBackupSettings = {
    monthlyBudgetPaise,
    cycleStartDay,
    categories: sanitizeBackupCategories(rawSettings.categories),
    favorites: sanitizeBackupFavorites(rawSettings.favorites),
    categoryRules: sanitizeBackupRules(rawSettings.categoryRules),
    learnedCategories: sanitizeBackupLearned(rawSettings.learnedCategories),
  };

  const expenses: KharchaBackupExpense[] = [];
  let skippedInvalidExpenses = 0;
  let futureDateCount = 0;
  let totalPaise = 0;
  let earliestDate: string | null = null;
  let latestDate: string | null = null;

  for (let i = 0; i < record.expenses.length; i += 1) {
    const rawItem = record.expenses[i];
    if (!rawItem || typeof rawItem !== 'object') {
      skippedInvalidExpenses += 1;
      continue;
    }
    const exp = rawItem as Record<string, unknown>;
    const date = typeof exp.date === 'string' ? exp.date.trim() : '';
    const item =
      typeof exp.item === 'string'
        ? Array.from(exp.item.trim()).slice(0, MAX_ITEM_LENGTH).join('')
        : '';
    const amountPaise =
      typeof exp.amountPaise === 'number' && Number.isFinite(exp.amountPaise)
        ? Math.round(exp.amountPaise)
        : 0;
    const category = sanitizeBackupCategoryName(exp.category) ?? 'Other';

    if (!isValidIsoDate(date) || !item || amountPaise <= 0 || amountPaise > MAX_AMOUNT_PAISE) {
      skippedInvalidExpenses += 1;
      continue;
    }

    if (todayIst && isDateMoreThanOneDayInFuture(date, todayIst)) {
      futureDateCount += 1;
    }

    const id =
      typeof exp.id === 'string' && VALID_DOC_ID_RE.test(exp.id)
        ? exp.id
        : `restored_${Date.now()}_${i}`;

    const amountNote =
      typeof exp.amountNote === 'string' && exp.amountNote.trim().length > 0
        ? Array.from(exp.amountNote.trim()).slice(0, 60).join('')
        : undefined;

    const note =
      typeof exp.note === 'string' && exp.note.trim().length > 0
        ? Array.from(exp.note.trim()).slice(0, MAX_NOTE_LENGTH).join('')
        : undefined;

    const potId =
      typeof exp.potId === 'string' && VALID_DOC_ID_RE.test(exp.potId)
        ? exp.potId
        : undefined;

    expenses.push({
      id,
      date,
      item,
      amountPaise,
      ...(amountNote ? { amountNote } : {}),
      ...(note ? { note } : {}),
      category,
      ...(potId ? { potId } : {}),
      createdAt: typeof exp.createdAt === 'string' ? exp.createdAt : undefined,
      updatedAt: typeof exp.updatedAt === 'string' ? exp.updatedAt : undefined,
    });

    totalPaise += amountPaise;
    if (!earliestDate || date < earliestDate) earliestDate = date;
    if (!latestDate || date > latestDate) latestDate = date;
  }

  return {
    ok: true,
    backup: {
      version: 1,
      app: 'kharcha',
      exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : new Date().toISOString(),
      settings,
      expenses,
    },
    totalPaise,
    earliestDate,
    latestDate,
    skippedInvalidExpenses,
    futureDateCount,
  };
}

export function triggerFileDownload(filename: string, content: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

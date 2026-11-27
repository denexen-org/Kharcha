export type TabId = 'today' | 'history' | 'summary' | 'settings';

export const EXPENSE_CATEGORIES = [
  'Mess & Meals',
  'Snacks & Drinks',
  'Groceries',
  'Transport',
  'Rent & Bills',
  'Shopping',
  'Personal & Household',
  'Study',
  'Fun & Trips',
  'Other',
] as const;

export const DEFAULT_EXPENSE_CATEGORIES = EXPENSE_CATEGORIES;

export type DefaultExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

// Users can add or rename categories (1-40 chars) in Settings.
export type ExpenseCategory = string;

export const MAX_CATEGORY_NAME_LENGTH = 40;
export const MAX_NOTE_LENGTH = 100;
export const MAX_CATEGORIES = 40;
export const MAX_FAVORITES = 30;

export interface CategoryConfig {
  name: string;
  hidden?: boolean;
}

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD in India time (IST)
  item: string;
  amountPaise: number;
  amountNote?: string;
  note?: string;
  category: ExpenseCategory;
  createdAt: string;
  updatedAt: string;
}

export interface FavoriteItem {
  id: string;
  label: string;
  defaultAmountPaise: number;
  category: ExpenseCategory;
}

export interface CategoryRule {
  keyword: string;
  category: ExpenseCategory;
}

export type LearnedCategoryMap = Record<string, ExpenseCategory>;

export interface UserSettings {
  uid: string;
  monthlyBudgetPaise: number;
  cycleStartDay: number; // 1..28
  categories: CategoryConfig[];
  favorites: FavoriteItem[];
  categoryRules: CategoryRule[];
  learnedCategories: LearnedCategoryMap;
  setupCompleted: boolean;
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'error';

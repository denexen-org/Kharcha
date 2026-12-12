export type TabId = 'today' | 'history' | 'summary' | 'money' | 'settings';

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
export const MAX_POT_NAME_LENGTH = 40;
export const MAX_CATEGORIES = 40;
export const MAX_FAVORITES = 30;
export const MAX_HIDDEN_AUTO_FAVORITES = 100;
export const MAX_POTS = 30;
export const MAX_RECURRING_BILLS = 30;
export const MAX_RECURRING_NAME_LENGTH = 60;

export type PotKind = 'account' | 'cash' | 'savings' | 'other';

export interface MoneyPot {
  id: string;
  name: string;
  kind: PotKind;
  anchorBalancePaise: number; // Integer paise (may be negative, zero, or positive)
  anchorDate: string; // YYYY-MM-DD in India time (IST)
  anchorSetAt: string; // ISO timestamp when the anchor balance was set
  spendable: boolean;
  archived: boolean;
  isDefault?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type MovementType = 'received' | 'transfer';

export interface MoneyMovement {
  id: string;
  date: string; // YYYY-MM-DD in India time (IST)
  type: MovementType;
  fromPotId?: string; // Required for transfer, absent for received
  toPotId: string; // Required for both received and transfer
  amountPaise: number; // Integer paise > 0
  note?: string;
  createdAt: string;
}

export interface RecurringBill {
  id: string;
  name: string; // 1..60 chars
  amountPaise: number; // Integer paise > 0
  category: ExpenseCategory;
  dayOfMonth: number; // 1..31
  potId?: string; // Missing means default pot ("Main account")
  active: boolean;
  lastLoggedCycle?: string; // YYYY-MM-DD cycle start key when logged
  lastSkippedCycle?: string; // YYYY-MM-DD cycle start key when skipped
  createdAt: string;
  updatedAt: string;
}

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
  potId?: string; // Missing means default pot ("Main account")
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
export type LearnedPotMap = Record<string, string>;
export type CategoryBudgetMap = Record<string, number>; // Category name -> positive integer limitPaise

export interface UserSettings {
  uid: string;
  monthlyBudgetPaise: number;
  cycleStartDay: number; // 1..28
  categories: CategoryConfig[];
  categoryBudgets: CategoryBudgetMap;
  favorites: FavoriteItem[];
  autoFavoritesEnabled: boolean;
  hiddenAutoFavorites: string[];
  categoryRules: CategoryRule[];
  learnedCategories: LearnedCategoryMap;
  learnedPots: LearnedPotMap;
  lastBackupAt?: string; // YYYY-MM-DD IST date of last export/backup
  backupNudgeSnoozedUntil?: string; // YYYY-MM-DD IST date until which banner stays dismissed
  setupCompleted: boolean;
}

export type SyncStatus = 'idle' | 'saving' | 'saved' | 'offline-pending' | 'error';

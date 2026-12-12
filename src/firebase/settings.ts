import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  DEFAULT_EXPENSE_CATEGORIES,
  MAX_CATEGORIES,
  MAX_CATEGORY_NAME_LENGTH,
  MAX_FAVORITES,
  MAX_HIDDEN_AUTO_FAVORITES,
  type CategoryBudgetMap,
  type CategoryConfig,
  type CategoryRule,
  type ExpenseCategory,
  type FavoriteItem,
  type LearnedCategoryMap,
  type LearnedPotMap,
  type UserSettings,
} from '../types/models';
import type { KharchaBackupSettings } from '../lib/dataPortability';
import { SAMPLE_FAVORITES } from '../data/sampleData';
import { SEED_CATEGORY_RULES } from '../lib/parseExpense';
import { MAX_AMOUNT_PAISE, isValidIsoDate } from '../lib/validation';
import { db } from './client';
import { OperationType, handleFirestoreError } from './errors';

export const DEFAULT_MONTHLY_BUDGET_PAISE = 500_000; // ₹5,000
export const DEFAULT_CYCLE_START_DAY = 1;
const MAX_LEARNED_CATEGORIES = 200;
const MAX_BUDGET_PAISE = MAX_AMOUNT_PAISE;

export function settingsDocPath(uid: string): string {
  return `users/${uid}/settings/main`;
}

export function buildDefaultCategories(): CategoryConfig[] {
  return DEFAULT_EXPENSE_CATEGORIES.map((name) => ({ name, hidden: false }));
}

export function buildDefaultSettings(uid: string): UserSettings {
  return {
    uid,
    monthlyBudgetPaise: DEFAULT_MONTHLY_BUDGET_PAISE,
    cycleStartDay: DEFAULT_CYCLE_START_DAY,
    categories: buildDefaultCategories(),
    categoryBudgets: {},
    favorites: SAMPLE_FAVORITES,
    autoFavoritesEnabled: true,
    hiddenAutoFavorites: [],
    categoryRules: SEED_CATEGORY_RULES,
    learnedCategories: {},
    learnedPots: {},
    setupCompleted: false,
  };
}

function sanitizeCategoryName(raw: unknown): ExpenseCategory | null {
  if (typeof raw !== 'string') return null;
  const trimmed = Array.from(raw.trim()).slice(0, MAX_CATEGORY_NAME_LENGTH).join('');
  return trimmed.length > 0 ? trimmed : null;
}

export function sanitizeCategories(raw: unknown): CategoryConfig[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return buildDefaultCategories();
  }

  const seen = new Set<string>();
  const cleaned: CategoryConfig[] = [];

  for (const item of raw.slice(0, MAX_CATEGORIES)) {
    let name: string | null = null;
    let hidden = false;

    if (typeof item === 'string') {
      name = sanitizeCategoryName(item);
    } else if (item && typeof item === 'object') {
      const record = item as Record<string, unknown>;
      name = sanitizeCategoryName(record.name);
      hidden = Boolean(record.hidden);
    }

    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    cleaned.push({
      name,
      hidden: key === 'other' ? false : hidden,
    });
  }

  if (!seen.has('other')) {
    cleaned.push({ name: 'Other', hidden: false });
  }

  return cleaned.length > 0 ? cleaned : buildDefaultCategories();
}

export function sanitizeFavorites(raw: unknown): FavoriteItem[] {
  if (!Array.isArray(raw)) return SAMPLE_FAVORITES;
  const cleaned: FavoriteItem[] = [];
  for (const item of raw.slice(0, MAX_FAVORITES)) {
    if (
      item &&
      typeof item === 'object' &&
      typeof item.id === 'string' &&
      typeof item.label === 'string' &&
      typeof item.defaultAmountPaise === 'number' &&
      Number.isFinite(item.defaultAmountPaise)
    ) {
      const safeLabel = Array.from(item.label.trim()).slice(0, 60).join('');
      const safeCategory = sanitizeCategoryName(item.category) ?? 'Other';
      if (safeLabel && item.defaultAmountPaise > 0) {
        cleaned.push({
          id: item.id.slice(0, 64),
          label: safeLabel,
          defaultAmountPaise: Math.max(1, Math.min(MAX_BUDGET_PAISE, Math.round(item.defaultAmountPaise))),
          category: safeCategory,
        });
      }
    }
  }
  return cleaned;
}

function sanitizeCategoryRules(raw: unknown): CategoryRule[] {
  if (!Array.isArray(raw)) return SEED_CATEGORY_RULES;
  const cleaned: CategoryRule[] = [];
  for (const rule of raw.slice(0, 100)) {
    if (rule && typeof rule === 'object' && typeof rule.keyword === 'string') {
      const safeKeyword = rule.keyword.trim().slice(0, 60);
      const safeCategory = sanitizeCategoryName(rule.category);
      if (safeKeyword && safeCategory) {
        cleaned.push({
          keyword: safeKeyword,
          category: safeCategory,
        });
      }
    }
  }
  return cleaned;
}

function sanitizeLearnedCategories(raw: unknown): LearnedCategoryMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: LearnedCategoryMap = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, MAX_LEARNED_CATEGORIES);
  for (const [key, value] of entries) {
    const cleanKey = key.trim().toLowerCase().slice(0, 60);
    const safeCategory = sanitizeCategoryName(value);
    if (cleanKey && safeCategory) {
      result[cleanKey] = safeCategory;
    }
  }
  return result;
}

function sanitizeLearnedPots(raw: unknown): LearnedPotMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: LearnedPotMap = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, MAX_LEARNED_CATEGORIES);
  for (const [key, value] of entries) {
    const cleanKey = key.trim().toLowerCase().slice(0, 60);
    if (
      cleanKey &&
      typeof value === 'string' &&
      /^[a-zA-Z0-9_-]{1,128}$/.test(value)
    ) {
      result[cleanKey] = value;
    }
  }
  return result;
}

export function sanitizeHiddenAutoFavorites(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const key = Array.from(item.replace(/\s+/g, ' ').trim().toLowerCase())
      .slice(0, 60)
      .join('');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    cleaned.push(key);
    if (cleaned.length >= MAX_HIDDEN_AUTO_FAVORITES) break;
  }
  return cleaned;
}

export function sanitizeCategoryBudgets(raw: unknown): CategoryBudgetMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: CategoryBudgetMap = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, MAX_CATEGORIES);
  for (const [key, value] of entries) {
    const safeCategory = sanitizeCategoryName(key);
    if (
      safeCategory &&
      typeof value === 'number' &&
      Number.isFinite(value) &&
      value > 0
    ) {
      result[safeCategory] = Math.max(1, Math.min(MAX_BUDGET_PAISE, Math.round(value)));
    }
  }
  return result;
}

function sanitizeOptionalIsoDate(raw: unknown): string | undefined {
  return typeof raw === 'string' && isValidIsoDate(raw) ? raw : undefined;
}

function parseSettingsDoc(uid: string, data: Record<string, unknown>): UserSettings {
  const defaults = buildDefaultSettings(uid);
  const monthlyBudgetPaise =
    typeof data.monthlyBudgetPaise === 'number' && Number.isFinite(data.monthlyBudgetPaise)
      ? Math.max(0, Math.min(MAX_BUDGET_PAISE, Math.round(data.monthlyBudgetPaise)))
      : defaults.monthlyBudgetPaise;

  const cycleStartDay =
    typeof data.cycleStartDay === 'number' && Number.isFinite(data.cycleStartDay)
      ? Math.max(1, Math.min(28, Math.floor(data.cycleStartDay)))
      : defaults.cycleStartDay;

  return {
    uid,
    monthlyBudgetPaise,
    cycleStartDay,
    categories: sanitizeCategories(data.categories),
    categoryBudgets: sanitizeCategoryBudgets(data.categoryBudgets),
    favorites: sanitizeFavorites(data.favorites),
    autoFavoritesEnabled: data.autoFavoritesEnabled !== false,
    hiddenAutoFavorites: sanitizeHiddenAutoFavorites(data.hiddenAutoFavorites),
    categoryRules: sanitizeCategoryRules(data.categoryRules),
    learnedCategories: sanitizeLearnedCategories(data.learnedCategories),
    learnedPots: sanitizeLearnedPots(data.learnedPots),
    lastBackupAt: sanitizeOptionalIsoDate(data.lastBackupAt),
    backupNudgeSnoozedUntil: sanitizeOptionalIsoDate(data.backupNudgeSnoozedUntil),
    setupCompleted: data.setupCompleted === true,
  };
}

/**
 * Ensures users/{uid}/settings/main exists with default Pune student favorites and keyword rules
 * on first login.
 */
export async function ensureDefaultSettings(uid: string): Promise<UserSettings> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return parseSettingsDoc(uid, snap.data() as Record<string, unknown>);
    }

    const defaults = buildDefaultSettings(uid);
    await setDoc(ref, {
      uid,
      monthlyBudgetPaise: defaults.monthlyBudgetPaise,
      cycleStartDay: defaults.cycleStartDay,
      categories: defaults.categories.slice(0, MAX_CATEGORIES),
      favorites: defaults.favorites.slice(0, MAX_FAVORITES),
      autoFavoritesEnabled: true,
      hiddenAutoFavorites: [],
      categoryRules: defaults.categoryRules.slice(0, 100),
      learnedCategories: {},
      setupCompleted: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return defaults;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserSettings(
  uid: string,
  onData: (settings: UserSettings) => void,
  onError: (error: unknown) => void
): Unsubscribe {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  return onSnapshot(
    ref,
    (snapshot) => {
      if (snapshot.exists()) {
        onData(parseSettingsDoc(uid, snapshot.data() as Record<string, unknown>));
      }
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export async function updateLearnedCategoriesDoc(
  uid: string,
  learnedCategories: LearnedCategoryMap
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');
  const bounded = sanitizeLearnedCategories(learnedCategories);

  try {
    await updateDoc(ref, {
      learnedCategories: bounded,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLearnedPotsDoc(
  uid: string,
  learnedPots: LearnedPotMap
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');
  const bounded = sanitizeLearnedPots(learnedPots);

  try {
    await updateDoc(ref, {
      learnedPots: bounded,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBudgetAndCycleDoc(
  uid: string,
  monthlyBudgetPaise: number,
  cycleStartDay: number
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');
  const safeBudget = Math.max(0, Math.min(MAX_BUDGET_PAISE, Math.round(monthlyBudgetPaise)));
  const safeStartDay = Math.max(1, Math.min(28, Math.floor(cycleStartDay)));

  try {
    await updateDoc(ref, {
      monthlyBudgetPaise: safeBudget,
      cycleStartDay: safeStartDay,
      setupCompleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function dismissFirstRunSetupDoc(uid: string): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  try {
    await updateDoc(ref, {
      setupCompleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCategoriesDoc(
  uid: string,
  categories: CategoryConfig[]
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');
  const safeCategories = sanitizeCategories(categories);

  try {
    await updateDoc(ref, {
      categories: safeCategories,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateCategoryBudgetsDoc(
  uid: string,
  categoryBudgets: CategoryBudgetMap
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');
  const safeBudgets = sanitizeCategoryBudgets(categoryBudgets);

  try {
    await updateDoc(ref, {
      categoryBudgets: safeBudgets,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateLastBackupAtDoc(uid: string, isoDate: string): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  try {
    await updateDoc(ref, {
      lastBackupAt: isoDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateBackupNudgeSnoozedUntilDoc(
  uid: string,
  snoozedUntilIso: string
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  try {
    await updateDoc(ref, {
      backupNudgeSnoozedUntil: snoozedUntilIso,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSettingsAfterCategoryRenameDoc(
  uid: string,
  payload: {
    categories: CategoryConfig[];
    categoryBudgets: CategoryBudgetMap;
    favorites: FavoriteItem[];
    categoryRules: CategoryRule[];
    learnedCategories: LearnedCategoryMap;
  }
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  try {
    await updateDoc(ref, {
      categories: sanitizeCategories(payload.categories),
      categoryBudgets: sanitizeCategoryBudgets(payload.categoryBudgets),
      favorites: sanitizeFavorites(payload.favorites),
      categoryRules: sanitizeCategoryRules(payload.categoryRules),
      learnedCategories: sanitizeLearnedCategories(payload.learnedCategories),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFavoritesDoc(
  uid: string,
  favorites: FavoriteItem[]
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');
  const safeFavorites = sanitizeFavorites(favorites);

  try {
    await updateDoc(ref, {
      favorites: safeFavorites,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateAutoFavoritesEnabledDoc(
  uid: string,
  enabled: boolean
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  try {
    await updateDoc(ref, {
      autoFavoritesEnabled: Boolean(enabled),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateHiddenAutoFavoritesDoc(
  uid: string,
  hiddenKeys: string[]
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');
  const safeHidden = sanitizeHiddenAutoFavorites(hiddenKeys);

  try {
    await updateDoc(ref, {
      hiddenAutoFavorites: safeHidden,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateFavoritesAndHiddenDoc(
  uid: string,
  favorites: FavoriteItem[],
  hiddenKeys: string[]
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  try {
    await updateDoc(ref, {
      favorites: sanitizeFavorites(favorites),
      hiddenAutoFavorites: sanitizeHiddenAutoFavorites(hiddenKeys),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function restoreUserSettingsDoc(
  uid: string,
  restored: KharchaBackupSettings
): Promise<void> {
  const path = settingsDocPath(uid);
  const ref = doc(db, 'users', uid, 'settings', 'main');

  try {
    await updateDoc(ref, {
      monthlyBudgetPaise: Math.max(
        0,
        Math.min(MAX_BUDGET_PAISE, Math.round(restored.monthlyBudgetPaise))
      ),
      cycleStartDay: Math.max(1, Math.min(28, Math.floor(restored.cycleStartDay))),
      categories: sanitizeCategories(restored.categories),
      favorites: sanitizeFavorites(restored.favorites),
      categoryRules: sanitizeCategoryRules(restored.categoryRules),
      learnedCategories: sanitizeLearnedCategories(restored.learnedCategories),
      setupCompleted: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}


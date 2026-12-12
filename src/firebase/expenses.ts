import {
  Timestamp,
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  type Expense,
  type ExpenseCategory,
} from '../types/models';
import type { BudgetCycleRange } from '../utils/dates';
import {
  MAX_AMOUNT_PAISE,
  MAX_ITEM_NAME_LENGTH,
  isValidIsoDate,
} from '../lib/validation';
import { db } from './client';
import { OperationType, handleFirestoreError } from './errors';

const VALID_DOC_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export interface ExpenseEditPatch {
  date: string;
  item: string;
  amountPaise: number;
  amountNote?: string;
  note?: string;
  category: ExpenseCategory;
  potId?: string;
}

function sanitizeCategoryName(raw: unknown): ExpenseCategory {
  if (typeof raw !== 'string') return 'Other';
  const trimmed = Array.from(raw.trim()).slice(0, MAX_CATEGORY_NAME_LENGTH).join('');
  return trimmed.length > 0 ? trimmed : 'Other';
}

export function expensesCollectionPath(uid: string): string {
  return `users/${uid}/expenses`;
}

export function expenseDocPath(uid: string, expenseId: string): string {
  return `users/${uid}/expenses/${expenseId}`;
}

export function generateExpenseId(uid: string): string {
  return doc(collection(db, 'users', uid, 'expenses')).id;
}

function toIsoTimestamp(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

function mapSnapshotDoc(snapshot: QueryDocumentSnapshot): Expense {
  const data = snapshot.data();

  return {
    id: snapshot.id,
    date: typeof data.date === 'string' ? data.date : '',
    item: typeof data.item === 'string' ? data.item : '',
    amountPaise:
      typeof data.amountPaise === 'number' && Number.isFinite(data.amountPaise)
        ? Math.round(data.amountPaise)
        : 0,
    amountNote:
      typeof data.amountNote === 'string' && data.amountNote.length > 0
        ? data.amountNote
        : undefined,
    note:
      typeof data.note === 'string' && data.note.trim().length > 0
        ? data.note
        : undefined,
    category: sanitizeCategoryName(data.category),
    potId:
      typeof data.potId === 'string' && VALID_DOC_ID_RE.test(data.potId)
        ? data.potId
        : undefined,
    createdAt: toIsoTimestamp(data.createdAt),
    updatedAt: toIsoTimestamp(data.updatedAt),
  };
}

export function sortExpensesNewestFirst(expenses: Expense[]): Expense[] {
  return [...expenses].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export interface SnapshotSyncMeta {
  hasPendingWrites: boolean;
  fromCache: boolean;
}

/**
 * Attaches a live listener strictly scoped to the active budget cycle date range.
 */
export function subscribeCycleExpenses(
  uid: string,
  cycle: BudgetCycleRange,
  onData: (expenses: Expense[]) => void,
  onError: (error: unknown) => void,
  onMeta?: (meta: SnapshotSyncMeta) => void
): Unsubscribe {
  const path = expensesCollectionPath(uid);
  const q = query(
    collection(db, 'users', uid, 'expenses'),
    where('date', '>=', cycle.startDate),
    where('date', '<=', cycle.endDate),
    orderBy('date', 'desc')
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const items = snapshot.docs.map(mapSnapshotDoc);
      onData(sortExpensesNewestFirst(items));
      onMeta?.({
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
        fromCache: snapshot.metadata.fromCache,
      });
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

/**
 * Fetches expenses for a specific bounded date range on demand (e.g. older History/Summary cycles).
 */
export async function fetchExpensesForRange(
  uid: string,
  startDate: string,
  endDate: string
): Promise<Expense[]> {
  const path = expensesCollectionPath(uid);
  const q = query(
    collection(db, 'users', uid, 'expenses'),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc')
  );

  try {
    const snapshot = await getDocs(q);
    return sortExpensesNewestFirst(snapshot.docs.map(mapSnapshotDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createExpenseDoc(uid: string, expense: Expense): Promise<void> {
  const path = expenseDocPath(uid, expense.id);
  const ref = doc(db, 'users', uid, 'expenses', expense.id);

  if (!isValidIsoDate(expense.date)) {
    throw new Error('Expense date must be a valid calendar date.');
  }
  const safeItem = Array.from(expense.item.trim()).slice(0, MAX_ITEM_NAME_LENGTH).join('');
  if (!safeItem) {
    throw new Error('Expense item name cannot be empty.');
  }
  const roundedAmount = Math.round(expense.amountPaise);
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || roundedAmount > MAX_AMOUNT_PAISE) {
    throw new Error('Expense amount must be between ₹0.01 and ₹10,00,000.');
  }

  const safeCategory = sanitizeCategoryName(expense.category);
  const safeAmountNote = expense.amountNote
    ? Array.from(expense.amountNote.trim()).slice(0, 60).join('')
    : undefined;
  const safeUserNote = expense.note
    ? Array.from(expense.note.trim()).slice(0, MAX_NOTE_LENGTH).join('')
    : undefined;

  const payload: Record<string, unknown> = {
    uid,
    date: expense.date,
    item: safeItem,
    amountPaise: roundedAmount,
    category: safeCategory,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (safeAmountNote) {
    payload.amountNote = safeAmountNote;
  }
  if (safeUserNote) {
    payload.note = safeUserNote;
  }
  if (expense.potId && VALID_DOC_ID_RE.test(expense.potId)) {
    payload.potId = expense.potId;
  }

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpenseDoc(
  uid: string,
  expenseId: string,
  patch: ExpenseEditPatch
): Promise<void> {
  const path = expenseDocPath(uid, expenseId);
  const ref = doc(db, 'users', uid, 'expenses', expenseId);

  if (!isValidIsoDate(patch.date)) {
    throw new Error('Expense date must be a valid calendar date.');
  }
  const safeItem = Array.from(patch.item.trim()).slice(0, MAX_ITEM_NAME_LENGTH).join('');
  if (!safeItem) {
    throw new Error('Expense item name cannot be empty.');
  }
  const roundedAmount = Math.round(patch.amountPaise);
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || roundedAmount > MAX_AMOUNT_PAISE) {
    throw new Error('Expense amount must be between ₹0.01 and ₹10,00,000.');
  }

  const safeCategory = sanitizeCategoryName(patch.category);
  const safeAmountNote = patch.amountNote
    ? Array.from(patch.amountNote.trim()).slice(0, 60).join('')
    : undefined;
  const safeUserNote = patch.note
    ? Array.from(patch.note.trim()).slice(0, MAX_NOTE_LENGTH).join('')
    : undefined;

  const safePotId =
    patch.potId && VALID_DOC_ID_RE.test(patch.potId) ? patch.potId : undefined;

  const payload: Record<string, unknown> = {
    date: patch.date,
    item: safeItem,
    amountPaise: roundedAmount,
    category: safeCategory,
    amountNote: safeAmountNote ?? deleteField(),
    note: safeUserNote ?? deleteField(),
    potId: safePotId ?? deleteField(),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpenseDoc(uid: string, expenseId: string): Promise<void> {
  const path = expenseDocPath(uid, expenseId);
  const ref = doc(db, 'users', uid, 'expenses', expenseId);

  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/**
 * Updates stored expenses whose category matches oldName when the user renames a category in Settings.
 */
export async function renameCategoryAcrossExpenses(
  uid: string,
  oldName: string,
  newName: string
): Promise<void> {
  const path = expensesCollectionPath(uid);
  const safeOld = sanitizeCategoryName(oldName);
  const safeNew = sanitizeCategoryName(newName);
  if (safeOld === safeNew) return;

  try {
    const q = query(
      collection(db, 'users', uid, 'expenses'),
      where('category', '==', safeOld)
    );
    const snapshot = await getDocs(q);
    if (snapshot.empty) return;

    const docs = snapshot.docs;
    const chunkSize = 400;
    for (let i = 0; i < docs.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const docSnap of docs.slice(i, i + chunkSize)) {
        batch.update(docSnap.ref, {
          category: safeNew,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/**
 * Fetches all expenses for the user on demand (used ONLY for Export All CSV, Backup JSON, Restore, or Import duplicate checks).
 */
export async function fetchAllExpenses(uid: string): Promise<Expense[]> {
  const path = expensesCollectionPath(uid);
  const q = query(
    collection(db, 'users', uid, 'expenses'),
    orderBy('date', 'desc')
  );

  try {
    const snapshot = await getDocs(q);
    return sortExpensesNewestFirst(snapshot.docs.map(mapSnapshotDoc));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface BatchExpenseInput {
  id?: string;
  date: string;
  item: string;
  amountPaise: number;
  amountNote?: string;
  note?: string;
  category: ExpenseCategory;
  potId?: string;
}

/**
 * Creates multiple expenses in chunked Firestore batches (max 400 per batch), strictly adhering to security rules.
 */
export async function batchCreateExpenses(
  uid: string,
  entries: ReadonlyArray<BatchExpenseInput>
): Promise<number> {
  if (entries.length === 0) return 0;
  const path = expensesCollectionPath(uid);

  try {
    const chunkSize = 400;
    let createdCount = 0;

    for (let i = 0; i < entries.length; i += chunkSize) {
      const batch = writeBatch(db);
      const chunk = entries.slice(i, i + chunkSize);

      for (const entry of chunk) {
        const docId =
          entry.id && VALID_DOC_ID_RE.test(entry.id)
            ? entry.id
            : generateExpenseId(uid);
        const ref = doc(db, 'users', uid, 'expenses', docId);

        const safeItem = Array.from(entry.item.trim()).slice(0, MAX_ITEM_NAME_LENGTH).join('');
        const roundedAmount = Math.round(entry.amountPaise);
        const safeCategory = sanitizeCategoryName(entry.category);
        const safeAmountNote = entry.amountNote
          ? Array.from(entry.amountNote.trim()).slice(0, 60).join('')
          : undefined;
        const safeUserNote = entry.note
          ? Array.from(entry.note.trim()).slice(0, MAX_NOTE_LENGTH).join('')
          : undefined;

        if (
          !safeItem ||
          !isValidIsoDate(entry.date) ||
          !Number.isFinite(roundedAmount) ||
          roundedAmount <= 0 ||
          roundedAmount > MAX_AMOUNT_PAISE
        ) {
          continue;
        }

        const payload: Record<string, unknown> = {
          uid,
          date: entry.date,
          item: safeItem,
          amountPaise: roundedAmount,
          category: safeCategory,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        if (safeAmountNote) {
          payload.amountNote = safeAmountNote;
        }
        if (safeUserNote) {
          payload.note = safeUserNote;
        }
        if (entry.potId && VALID_DOC_ID_RE.test(entry.potId)) {
          payload.potId = entry.potId;
        }

        batch.set(ref, payload);
        createdCount += 1;
      }

      await batch.commit();
    }

    return createdCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Deletes expenses in chunked batches (used only when user confirms Full Restore overwrite).
 */
export async function batchDeleteExpenses(
  uid: string,
  expenseIds: ReadonlyArray<string>
): Promise<void> {
  if (expenseIds.length === 0) return;
  const path = expensesCollectionPath(uid);

  try {
    const chunkSize = 400;
    for (let i = 0; i < expenseIds.length; i += chunkSize) {
      const batch = writeBatch(db);
      for (const id of expenseIds.slice(i, i + chunkSize)) {
        if (!VALID_DOC_ID_RE.test(id)) continue;
        batch.delete(doc(db, 'users', uid, 'expenses', id));
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}


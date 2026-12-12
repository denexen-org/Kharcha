import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  MAX_CATEGORY_NAME_LENGTH,
  MAX_RECURRING_BILLS,
  MAX_RECURRING_NAME_LENGTH,
  type ExpenseCategory,
  type RecurringBill,
} from '../types/models';
import { MAX_AMOUNT_PAISE, isValidIsoDate } from '../lib/validation';
import { db } from './client';
import { OperationType, handleFirestoreError } from './errors';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;

export function recurringCollectionPath(uid: string): string {
  return `users/${uid}/recurring`;
}

export function generateRecurringId(uid: string): string {
  return doc(collection(db, 'users', uid, 'recurring')).id;
}

function timestampToIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') {
    return value;
  }
  return new Date().toISOString();
}

function sanitizeName(raw: string): string {
  return Array.from(raw.replace(/\s+/g, ' ').trim())
    .slice(0, MAX_RECURRING_NAME_LENGTH)
    .join('');
}

function sanitizeCategory(raw: string): ExpenseCategory {
  const cleaned = Array.from(raw.trim()).slice(0, MAX_CATEGORY_NAME_LENGTH).join('');
  return cleaned || 'Other';
}

function sanitizeAmountPaise(raw: number): number {
  return Math.max(1, Math.min(MAX_AMOUNT_PAISE, Math.round(raw)));
}

function sanitizeDayOfMonth(raw: number): number {
  return Math.max(1, Math.min(31, Math.floor(raw)));
}

function sanitizePotId(raw: unknown): string | undefined {
  return typeof raw === 'string' && VALID_ID_RE.test(raw) ? raw : undefined;
}

function parseRecurringDoc(id: string, data: Record<string, unknown>): RecurringBill | null {
  const name = typeof data.name === 'string' ? sanitizeName(data.name) : '';
  const amountPaise =
    typeof data.amountPaise === 'number' && Number.isFinite(data.amountPaise)
      ? Math.round(data.amountPaise)
      : 0;
  const category = typeof data.category === 'string' ? sanitizeCategory(data.category) : 'Other';
  const dayOfMonth =
    typeof data.dayOfMonth === 'number' && Number.isFinite(data.dayOfMonth)
      ? sanitizeDayOfMonth(data.dayOfMonth)
      : 1;

  if (!name || amountPaise < 1 || amountPaise > MAX_AMOUNT_PAISE) {
    return null;
  }

  const lastLoggedCycle =
    typeof data.lastLoggedCycle === 'string' && isValidIsoDate(data.lastLoggedCycle)
      ? data.lastLoggedCycle
      : undefined;
  const lastSkippedCycle =
    typeof data.lastSkippedCycle === 'string' && isValidIsoDate(data.lastSkippedCycle)
      ? data.lastSkippedCycle
      : undefined;

  return {
    id,
    name,
    amountPaise,
    category,
    dayOfMonth,
    potId: sanitizePotId(data.potId),
    active: data.active !== false,
    lastLoggedCycle,
    lastSkippedCycle,
    createdAt: timestampToIso(data.createdAt),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

export function sortRecurringBills(bills: ReadonlyArray<RecurringBill>): RecurringBill[] {
  return [...bills].sort((a, b) => {
    if (a.active !== b.active) return a.active ? -1 : 1;
    if (a.dayOfMonth !== b.dayOfMonth) return a.dayOfMonth - b.dayOfMonth;
    return a.name.localeCompare(b.name);
  });
}

export function subscribeRecurringBills(
  uid: string,
  onData: (bills: RecurringBill[]) => void,
  onError: (error: unknown) => void,
  onMeta?: (meta: { hasPendingWrites: boolean }) => void
): Unsubscribe {
  const path = recurringCollectionPath(uid);
  const q = query(collection(db, 'users', uid, 'recurring'), limit(MAX_RECURRING_BILLS));

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      onMeta?.({ hasPendingWrites: snapshot.metadata.hasPendingWrites });
      const items: RecurringBill[] = [];
      for (const docSnap of snapshot.docs) {
        const parsed = parseRecurringDoc(docSnap.id, docSnap.data() as Record<string, unknown>);
        if (parsed) items.push(parsed);
      }
      onData(sortRecurringBills(items));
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

export interface RecurringBillInput {
  name: string;
  amountPaise: number;
  category: ExpenseCategory;
  dayOfMonth: number;
  potId?: string;
  active: boolean;
}

export async function createRecurringBillDoc(
  uid: string,
  id: string,
  input: RecurringBillInput
): Promise<void> {
  const path = `${recurringCollectionPath(uid)}/${id}`;
  const ref = doc(db, 'users', uid, 'recurring', id);
  const potId = sanitizePotId(input.potId);

  try {
    await setDoc(ref, {
      uid,
      name: sanitizeName(input.name),
      amountPaise: sanitizeAmountPaise(input.amountPaise),
      category: sanitizeCategory(input.category),
      dayOfMonth: sanitizeDayOfMonth(input.dayOfMonth),
      ...(potId ? { potId } : {}),
      active: Boolean(input.active),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateRecurringBillDoc(
  uid: string,
  id: string,
  input: RecurringBillInput
): Promise<void> {
  const path = `${recurringCollectionPath(uid)}/${id}`;
  const ref = doc(db, 'users', uid, 'recurring', id);
  const potId = sanitizePotId(input.potId);

  try {
    await updateDoc(ref, {
      name: sanitizeName(input.name),
      amountPaise: sanitizeAmountPaise(input.amountPaise),
      category: sanitizeCategory(input.category),
      dayOfMonth: sanitizeDayOfMonth(input.dayOfMonth),
      potId: potId ?? deleteField(),
      active: Boolean(input.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setRecurringBillActiveDoc(
  uid: string,
  id: string,
  active: boolean
): Promise<void> {
  const path = `${recurringCollectionPath(uid)}/${id}`;
  const ref = doc(db, 'users', uid, 'recurring', id);

  try {
    await updateDoc(ref, {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markRecurringBillLoggedDoc(
  uid: string,
  id: string,
  cycleKey: string
): Promise<void> {
  const path = `${recurringCollectionPath(uid)}/${id}`;
  const ref = doc(db, 'users', uid, 'recurring', id);

  try {
    await updateDoc(ref, {
      lastLoggedCycle: cycleKey,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function restoreRecurringBillLastLoggedDoc(
  uid: string,
  id: string,
  previousCycleKey: string | undefined
): Promise<void> {
  const path = `${recurringCollectionPath(uid)}/${id}`;
  const ref = doc(db, 'users', uid, 'recurring', id);

  try {
    await updateDoc(ref, {
      lastLoggedCycle: previousCycleKey ?? deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markRecurringBillSkippedDoc(
  uid: string,
  id: string,
  cycleKey: string
): Promise<void> {
  const path = `${recurringCollectionPath(uid)}/${id}`;
  const ref = doc(db, 'users', uid, 'recurring', id);

  try {
    await updateDoc(ref, {
      lastSkippedCycle: cycleKey,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteRecurringBillDoc(uid: string, id: string): Promise<void> {
  const path = `${recurringCollectionPath(uid)}/${id}`;
  const ref = doc(db, 'users', uid, 'recurring', id);

  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function renameCategoryAcrossRecurringBills(
  uid: string,
  oldName: string,
  newName: string
): Promise<number> {
  const safeOld = oldName.trim();
  const safeNew = sanitizeCategory(newName);
  if (!safeOld || !safeNew || safeOld === safeNew) return 0;

  const path = recurringCollectionPath(uid);
  const q = query(
    collection(db, 'users', uid, 'recurring'),
    where('category', '==', safeOld),
    limit(MAX_RECURRING_BILLS)
  );

  try {
    const snap = await getDocs(q);
    if (snap.empty) return 0;
    const batch = writeBatch(db);
    for (const docSnap of snap.docs) {
      batch.update(docSnap.ref, {
        category: safeNew,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return snap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  limit,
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
  MAX_NOTE_LENGTH,
  MAX_POT_NAME_LENGTH,
  MAX_POTS,
  type MoneyMovement,
  type MoneyPot,
  type MovementType,
  type PotKind,
} from '../types/models';
import { MAX_AMOUNT_PAISE, isValidIsoDate } from '../lib/validation';
import { db } from './client';
import { OperationType, handleFirestoreError } from './errors';

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_POT_KINDS: ReadonlySet<string> = new Set(['account', 'cash', 'savings', 'other']);

export function potsCollectionPath(uid: string): string {
  return `users/${uid}/pots`;
}

export function potDocPath(uid: string, potId: string): string {
  return `users/${uid}/pots/${potId}`;
}

export function movementsCollectionPath(uid: string): string {
  return `users/${uid}/movements`;
}

export function movementDocPath(uid: string, movementId: string): string {
  return `users/${uid}/movements/${movementId}`;
}

export function generatePotId(uid: string): string {
  return doc(collection(db, 'users', uid, 'pots')).id;
}

export function generateMovementId(uid: string): string {
  return doc(collection(db, 'users', uid, 'movements')).id;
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

function sanitizePotKind(raw: unknown): PotKind {
  return typeof raw === 'string' && VALID_POT_KINDS.has(raw) ? (raw as PotKind) : 'other';
}

function sanitizePotName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return Array.from(raw.trim()).slice(0, MAX_POT_NAME_LENGTH).join('');
}

function mapPotSnapshotDoc(snapshot: QueryDocumentSnapshot): MoneyPot {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    name: sanitizePotName(data.name) || 'Account',
    kind: sanitizePotKind(data.kind),
    anchorBalancePaise:
      typeof data.anchorBalancePaise === 'number' && Number.isFinite(data.anchorBalancePaise)
        ? Math.round(data.anchorBalancePaise)
        : 0,
    anchorDate: typeof data.anchorDate === 'string' ? data.anchorDate : '',
    anchorSetAt: toIsoTimestamp(data.anchorSetAt),
    spendable: data.spendable === true,
    archived: data.archived === true,
    isDefault: data.isDefault === true ? true : undefined,
    createdAt: toIsoTimestamp(data.createdAt),
    updatedAt: toIsoTimestamp(data.updatedAt),
  };
}

function mapMovementSnapshotDoc(snapshot: QueryDocumentSnapshot): MoneyMovement {
  const data = snapshot.data();
  const type: MovementType = data.type === 'transfer' ? 'transfer' : 'received';
  return {
    id: snapshot.id,
    date: typeof data.date === 'string' ? data.date : '',
    type,
    fromPotId:
      type === 'transfer' && typeof data.fromPotId === 'string' && data.fromPotId.length > 0
        ? data.fromPotId
        : undefined,
    toPotId: typeof data.toPotId === 'string' ? data.toPotId : '',
    amountPaise:
      typeof data.amountPaise === 'number' && Number.isFinite(data.amountPaise)
        ? Math.round(data.amountPaise)
        : 0,
    note:
      typeof data.note === 'string' && data.note.trim().length > 0 ? data.note : undefined,
    createdAt: toIsoTimestamp(data.createdAt),
  };
}

export function sortPotsDisplayOrder(pots: ReadonlyArray<MoneyPot>): MoneyPot[] {
  return [...pots].sort((a, b) => {
    if (Boolean(a.archived) !== Boolean(b.archived)) return a.archived ? 1 : -1;
    if (Boolean(a.isDefault) !== Boolean(b.isDefault)) return a.isDefault ? -1 : 1;
    if (a.spendable !== b.spendable) return a.spendable ? -1 : 1;
    return a.createdAt.localeCompare(b.createdAt);
  });
}

export function sortMovementsNewestFirst(movements: ReadonlyArray<MoneyMovement>): MoneyMovement[] {
  return [...movements].sort((a, b) => {
    if (a.date !== b.date) return b.date.localeCompare(a.date);
    return b.createdAt.localeCompare(a.createdAt);
  });
}

export interface MoneySnapshotMeta {
  hasPendingWrites: boolean;
  fromCache: boolean;
}

/**
 * Live listener on users/{uid}/pots (bounded to MAX_POTS).
 */
export function subscribeUserPots(
  uid: string,
  onData: (pots: MoneyPot[]) => void,
  onError: (error: unknown) => void,
  onMeta?: (meta: MoneySnapshotMeta) => void
): Unsubscribe {
  const path = potsCollectionPath(uid);
  const q = query(collection(db, 'users', uid, 'pots'), limit(MAX_POTS));

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const items = snapshot.docs.map(mapPotSnapshotDoc);
      onData(sortPotsDisplayOrder(items));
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
 * Live listener strictly scoped to movements dated on or after earliestAnchorDate.
 */
export function subscribeMovementsSince(
  uid: string,
  earliestAnchorDate: string,
  onData: (movements: MoneyMovement[]) => void,
  onError: (error: unknown) => void,
  onMeta?: (meta: MoneySnapshotMeta) => void
): Unsubscribe {
  const path = movementsCollectionPath(uid);
  const q = query(
    collection(db, 'users', uid, 'movements'),
    where('date', '>=', earliestAnchorDate),
    orderBy('date', 'desc')
  );

  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snapshot) => {
      const items = snapshot.docs.map(mapMovementSnapshotDoc);
      onData(sortMovementsNewestFirst(items));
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

export interface CreatePotInput {
  id: string;
  name: string;
  kind: PotKind;
  anchorBalancePaise: number;
  anchorDate: string;
  spendable: boolean;
  isDefault?: boolean;
}

export async function createPotsBatch(
  uid: string,
  potsToCreate: ReadonlyArray<CreatePotInput>
): Promise<void> {
  if (potsToCreate.length === 0) return;
  const path = potsCollectionPath(uid);

  const batch = writeBatch(db);
  for (const pot of potsToCreate) {
    const safeName = sanitizePotName(pot.name);
    if (!safeName) throw new Error('Pot name cannot be empty.');
    if (!isValidIsoDate(pot.anchorDate)) throw new Error('Anchor date must be a valid date.');
    const roundedBalance = Math.round(pot.anchorBalancePaise);
    if (!Number.isFinite(roundedBalance) || Math.abs(roundedBalance) > MAX_AMOUNT_PAISE) {
      throw new Error('Balance must be between -₹10,00,000 and ₹10,00,000.');
    }

    const ref = doc(db, 'users', uid, 'pots', pot.id);
    const payload: Record<string, unknown> = {
      uid,
      name: safeName,
      kind: sanitizePotKind(pot.kind),
      anchorBalancePaise: roundedBalance,
      anchorDate: pot.anchorDate,
      anchorSetAt: serverTimestamp(),
      spendable: Boolean(pot.spendable),
      archived: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (pot.isDefault) {
      payload.isDefault = true;
    }
    batch.set(ref, payload);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function createPotDoc(uid: string, pot: CreatePotInput): Promise<void> {
  const path = potDocPath(uid, pot.id);
  const safeName = sanitizePotName(pot.name);
  if (!safeName) throw new Error('Pot name cannot be empty.');
  if (!isValidIsoDate(pot.anchorDate)) throw new Error('Anchor date must be a valid date.');
  const roundedBalance = Math.round(pot.anchorBalancePaise);
  if (!Number.isFinite(roundedBalance) || Math.abs(roundedBalance) > MAX_AMOUNT_PAISE) {
    throw new Error('Balance must be between -₹10,00,000 and ₹10,00,000.');
  }

  const ref = doc(db, 'users', uid, 'pots', pot.id);
  const payload: Record<string, unknown> = {
    uid,
    name: safeName,
    kind: sanitizePotKind(pot.kind),
    anchorBalancePaise: roundedBalance,
    anchorDate: pot.anchorDate,
    anchorSetAt: serverTimestamp(),
    spendable: Boolean(pot.spendable),
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (pot.isDefault) {
    payload.isDefault = true;
  }

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Re-anchors a pot to an actual observed balance without rewriting past expenses or movements.
 */
export async function reanchorPotDoc(
  uid: string,
  potId: string,
  anchorBalancePaise: number,
  anchorDate: string
): Promise<void> {
  const path = potDocPath(uid, potId);
  if (!isValidIsoDate(anchorDate)) throw new Error('Anchor date must be a valid date.');
  const roundedBalance = Math.round(anchorBalancePaise);
  if (!Number.isFinite(roundedBalance) || Math.abs(roundedBalance) > MAX_AMOUNT_PAISE) {
    throw new Error('Balance must be between -₹10,00,000 and ₹10,00,000.');
  }

  try {
    await updateDoc(doc(db, 'users', uid, 'pots', potId), {
      anchorBalancePaise: roundedBalance,
      anchorDate,
      anchorSetAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function editPotMetaDoc(
  uid: string,
  potId: string,
  patch: { name: string; kind: PotKind; spendable: boolean }
): Promise<void> {
  const path = potDocPath(uid, potId);
  const safeName = sanitizePotName(patch.name);
  if (!safeName) throw new Error('Pot name cannot be empty.');

  try {
    await updateDoc(doc(db, 'users', uid, 'pots', potId), {
      name: safeName,
      kind: sanitizePotKind(patch.kind),
      spendable: Boolean(patch.spendable),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function setPotArchivedDoc(
  uid: string,
  potId: string,
  archived: boolean
): Promise<void> {
  const path = potDocPath(uid, potId);
  try {
    await updateDoc(doc(db, 'users', uid, 'pots', potId), {
      archived: Boolean(archived),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createMovementDoc(uid: string, movement: MoneyMovement): Promise<void> {
  const path = movementDocPath(uid, movement.id);
  if (!isValidIsoDate(movement.date)) {
    throw new Error('Movement date must be a valid calendar date.');
  }
  const roundedAmount = Math.round(movement.amountPaise);
  if (!Number.isFinite(roundedAmount) || roundedAmount <= 0 || roundedAmount > MAX_AMOUNT_PAISE) {
    throw new Error('Amount must be between ₹0.01 and ₹10,00,000.');
  }
  if (!VALID_ID_RE.test(movement.toPotId)) {
    throw new Error('Please select a destination pot.');
  }
  if (movement.type === 'transfer') {
    if (!movement.fromPotId || !VALID_ID_RE.test(movement.fromPotId)) {
      throw new Error('Please select a source pot.');
    }
    if (movement.fromPotId === movement.toPotId) {
      throw new Error('From pot and To pot must be different.');
    }
  }

  const safeNote = movement.note
    ? Array.from(movement.note.trim()).slice(0, MAX_NOTE_LENGTH).join('')
    : undefined;

  const payload: Record<string, unknown> = {
    uid,
    date: movement.date,
    type: movement.type,
    toPotId: movement.toPotId,
    amountPaise: roundedAmount,
    createdAt: serverTimestamp(),
  };

  if (movement.type === 'transfer' && movement.fromPotId) {
    payload.fromPotId = movement.fromPotId;
  }
  if (safeNote) {
    payload.note = safeNote;
  }

  try {
    await setDoc(doc(db, 'users', uid, 'movements', movement.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteMovementDoc(uid: string, movementId: string): Promise<void> {
  const path = movementDocPath(uid, movementId);
  try {
    await deleteDoc(doc(db, 'users', uid, 'movements', movementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

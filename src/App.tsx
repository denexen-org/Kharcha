import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  Expense,
  FavoriteItem,
  LearnedCategoryMap,
  LearnedPotMap,
  MoneyMovement,
  MoneyPot,
  MovementType,
  PotKind,
  SyncStatus,
  TabId,
  UserSettings,
} from './types/models';
import {
  getBudgetCycleRange,
  getPreviousIsoDate,
  getTodayIst,
  isDateInRange,
} from './utils/dates';
import { formatInr } from './utils/money';
import { normalizeItemKey, type ParsedExpenseSuccess } from './lib/parseExpense';
import {
  calculateBudgetAndMoneyMetrics,
  calculateMoneyOverview,
  getEarliestAnchorDate,
} from './lib/moneyPots';
import { useAuth } from './hooks/useAuth';
import { usePWAUpdate } from './hooks/usePWAUpdate';
import { useSheetBackNavigation } from './hooks/useSheetBackNavigation';
import {
  buildDefaultSettings,
  dismissFirstRunSetupDoc,
  ensureDefaultSettings,
  restoreUserSettingsDoc,
  subscribeUserSettings,
  updateBudgetAndCycleDoc,
  updateCategoriesDoc,
  updateFavoritesDoc,
  updateLearnedCategoriesDoc,
  updateLearnedPotsDoc,
  updateSettingsAfterCategoryRenameDoc,
} from './firebase/settings';
import {
  createExpenseDoc,
  deleteExpenseDoc,
  fetchExpensesForRange,
  generateExpenseId,
  renameCategoryAcrossExpenses,
  sortExpensesNewestFirst,
  subscribeCycleExpenses,
  updateExpenseDoc,
  type ExpenseEditPatch,
} from './firebase/expenses';
import {
  createMovementDoc,
  createPotDoc,
  createPotsBatch,
  deleteMovementDoc,
  editPotMetaDoc,
  generateMovementId,
  generatePotId,
  reanchorPotDoc,
  setPotArchivedDoc,
  sortMovementsNewestFirst,
  subscribeMovementsSince,
  subscribeUserPots,
} from './firebase/money';
import { getFriendlyFirestoreMessage } from './firebase/errors';
import { AppShell } from './components/AppShell';
import { ExpenseEditModal } from './components/ExpenseEditModal';
import { FirstRunSetupModal } from './components/FirstRunSetupModal';
import { HowCalculatedModal } from './components/HowCalculatedModal';
import {
  ManualExpenseModal,
  type ManualExpenseSubmission,
} from './components/ManualExpenseModal';
import { SignInScreen } from './components/SignInScreen';
import { UndoToast } from './components/UndoToast';
import { TodayPage } from './pages/TodayPage';
import { MoneyPage } from './pages/MoneyPage';
import { HistoryPage } from './pages/HistoryPage';
import { SummaryPage } from './pages/SummaryPage';
import { SettingsPage } from './pages/SettingsPage';

const THEME_STORAGE_KEY = 'kharcha-theme';
const UNDO_TOAST_DURATION_MS = 5000;
const SAVED_BADGE_DURATION_MS = 2500;

type UndoToastState =
  | { kind: 'added'; expenseId: string; message: string }
  | { kind: 'deleted'; expense: Expense; message: string }
  | { kind: 'deleted-movement'; movement: MoneyMovement; message: string };

type PendingOp =
  | {
      id: string;
      expenseId: string;
      kind: 'create';
      expense: Expense;
      nextLearnedPots?: LearnedPotMap;
    }
  | {
      id: string;
      expenseId: string;
      kind: 'edit';
      patch: ExpenseEditPatch;
      updatedExpense: Expense;
      nextLearned?: LearnedCategoryMap;
      nextLearnedPots?: LearnedPotMap;
    }
  | { id: string; expenseId: string; kind: 'delete' };

function getInitialDarkPreference(): boolean {
  if (typeof window === 'undefined') return false;
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'dark') return true;
  if (saved === 'light') return false;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export default function App() {
  const {
    user,
    loading: authLoading,
    signingIn,
    authError,
    isIosStandalone,
    signInWithGoogle,
    signInWithGoogleRedirect,
    signOut,
  } = useAuth();
  const { updateAvailable, applyUpdate, dismissUpdate } = usePWAUpdate();
  const [todayDate, setTodayDate] = useState<string>(() => getTodayIst());
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [hasPendingExpenseWrites, setHasPendingExpenseWrites] = useState<boolean>(false);
  const [hasPendingPotWrites, setHasPendingPotWrites] = useState<boolean>(false);
  const [hasPendingMovementWrites, setHasPendingMovementWrites] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [selectedDate, setSelectedDate] = useState<string>(() => getTodayIst());
  const [isDark, setIsDark] = useState<boolean>(getInitialDarkPreference);

  const [settings, setSettings] = useState<UserSettings>(() => buildDefaultSettings('pending'));
  const [settingsLoaded, setSettingsLoaded] = useState<boolean>(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsRetryTick, setSettingsRetryTick] = useState<number>(0);

  const [cycleExpenses, setCycleExpenses] = useState<Expense[]>([]);
  const [loadingCycle, setLoadingCycle] = useState<boolean>(false);
  const [cycleError, setCycleError] = useState<string | null>(null);
  const [cycleRetryTick, setCycleRetryTick] = useState<number>(0);

  // Scoped single-date expenses when viewing a date outside the active budget cycle
  const [outOfCycleExpenses, setOutOfCycleExpenses] = useState<Record<string, Expense[]>>({});
  const [loadingOutOfCycle, setLoadingOutOfCycle] = useState<boolean>(false);
  const [outOfCycleRetryTick, setOutOfCycleRetryTick] = useState<number>(0);

  // Money pots & scoped movements (zero extra listeners when no pots exist)
  const [pots, setPots] = useState<MoneyPot[]>([]);
  const [loadingPots, setLoadingPots] = useState<boolean>(false);
  const [potsError, setPotsError] = useState<string | null>(null);
  const [potsRetryTick, setPotsRetryTick] = useState<number>(0);

  const [movements, setMovements] = useState<MoneyMovement[]>([]);
  const [loadingMovements, setLoadingMovements] = useState<boolean>(false);
  const [movementsError, setMovementsError] = useState<string | null>(null);
  const [movementsRetryTick, setMovementsRetryTick] = useState<number>(0);
  const [optimisticMovementAdds, setOptimisticMovementAdds] = useState<
    Record<string, MoneyMovement>
  >({});
  const [optimisticMovementDeletes, setOptimisticMovementDeletes] = useState<Record<string, true>>(
    {}
  );

  // In-memory cache for expenses dated between earliestAnchorDate and currentCycle.startDate - 1
  const [preCycleExpensesCache, setPreCycleExpensesCache] = useState<Record<string, Expense[]>>({});

  // Optimistic local state overlays
  const [optimisticAdds, setOptimisticAdds] = useState<Record<string, Expense>>({});
  const [optimisticEdits, setOptimisticEdits] = useState<Record<string, Expense>>({});
  const [optimisticDeletes, setOptimisticDeletes] = useState<Record<string, true>>({});
  const [failedOps, setFailedOps] = useState<PendingOp[]>([]);
  const [inFlightCount, setInFlightCount] = useState<number>(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);

  // Shared Edit modal, Manual Add sheet, HowCalculated sheet & Undo toast
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [manualAddState, setManualAddState] = useState<{
    initialItem: string;
    focusField: 'item' | 'amount';
  } | null>(null);
  const [showHowCalculated, setShowHowCalculated] = useState<boolean>(false);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const savedTimerRef = useRef<number | null>(null);
  const opChainByIdRef = useRef<Record<string, Promise<unknown>>>({});
  const prevTodayRef = useRef<string>(todayDate);

  // Keep India time (Asia/Kolkata) "today" live across midnight without needing a reload
  useEffect(() => {
    const syncIstToday = () => {
      const nextToday = getTodayIst();
      setTodayDate((current) => {
        if (current === nextToday) return current;
        return nextToday;
      });
    };

    const intervalId = window.setInterval(syncIstToday, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncIstToday();
      }
    };
    window.addEventListener('focus', syncIstToday);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncIstToday);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // When IST date rolls past midnight, advance selectedDate if user was viewing "today"
  useEffect(() => {
    if (prevTodayRef.current !== todayDate) {
      const previousToday = prevTodayRef.current;
      prevTodayRef.current = todayDate;
      setSelectedDate((current) => (current === previousToday ? todayDate : current));
    }
  }, [todayDate]);

  // Track browser online/offline state for clear UI feedback
  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      window.localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    } else {
      root.classList.remove('dark');
      window.localStorage.setItem(THEME_STORAGE_KEY, 'light');
    }
    const themeColor = isDark ? '#0F172A' : '#FFFFFF';
    const themeMetas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
    themeMetas.forEach((meta) => {
      meta.content = themeColor;
    });
  }, [isDark]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (savedTimerRef.current !== null) window.clearTimeout(savedTimerRef.current);
    };
  }, []);

  const clearToastTimer = () => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
  };

  const dismissToast = () => {
    clearToastTimer();
    setUndoToast(null);
  };

  const showUndoToast = (nextToast: UndoToastState) => {
    clearToastTimer();
    setUndoToast(nextToast);
    toastTimerRef.current = window.setTimeout(() => {
      setUndoToast(null);
      toastTimerRef.current = null;
    }, UNDO_TOAST_DURATION_MS);
  };

  const markSavedBriefly = useCallback(() => {
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    setSyncStatus('saved');
    setSyncError(null);
    savedTimerRef.current = window.setTimeout(() => {
      setSyncStatus((current) => (current === 'saved' ? 'idle' : current));
      savedTimerRef.current = null;
    }, SAVED_BADGE_DURATION_MS);
  }, []);

  // Reset user-scoped state on sign-out or account switch
  useEffect(() => {
    if (!user) {
      setSettings(buildDefaultSettings('pending'));
      setSettingsLoaded(false);
      setSettingsError(null);
      setCycleExpenses([]);
      setCycleError(null);
      setOutOfCycleExpenses({});
      setPots([]);
      setLoadingPots(false);
      setPotsError(null);
      setMovements([]);
      setLoadingMovements(false);
      setMovementsError(null);
      setOptimisticMovementAdds({});
      setOptimisticMovementDeletes({});
      setPreCycleExpensesCache({});
      setOptimisticAdds({});
      setOptimisticEdits({});
      setOptimisticDeletes({});
      setFailedOps([]);
      setInFlightCount(0);
      setHasPendingExpenseWrites(false);
      setHasPendingPotWrites(false);
      setHasPendingMovementWrites(false);
      setSyncStatus('idle');
      setSyncError(null);
      setEditingExpense(null);
      setManualAddState(null);
      setShowHowCalculated(false);
      setActiveTab('today');
      setSelectedDate(getTodayIst());
      dismissToast();
      return;
    }

    let cancelled = false;
    setSettings(buildDefaultSettings(user.uid));
    setSettingsLoaded(false);
    setSettingsError(null);

    void ensureDefaultSettings(user.uid)
      .then((initialSettings) => {
        if (!cancelled) {
          setSettings(initialSettings);
          setSettingsLoaded(true);
          setSettingsError(null);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          const message = getFriendlyFirestoreMessage(error);
          setSettingsError(message);
          setSyncStatus('error');
          setSyncError(message);
        }
      });

    const unsubscribeSettings = subscribeUserSettings(
      user.uid,
      (liveSettings) => {
        if (!cancelled) {
          setSettings(liveSettings);
          setSettingsLoaded(true);
          setSettingsError(null);
        }
      },
      (error) => {
        if (!cancelled) {
          const message = getFriendlyFirestoreMessage(error);
          setSettingsError(message);
          setSyncStatus('error');
          setSyncError(message);
        }
      }
    );

    return () => {
      cancelled = true;
      unsubscribeSettings();
    };
  }, [user, settingsRetryTick]);

  const currentCycle = useMemo(
    () => getBudgetCycleRange(todayDate, settings.cycleStartDay),
    [todayDate, settings.cycleStartDay]
  );

  // Live listener strictly scoped to the current budget cycle
  useEffect(() => {
    if (!user) return;

    setLoadingCycle(true);
    setCycleError(null);
    const unsubscribe = subscribeCycleExpenses(
      user.uid,
      currentCycle,
      (items) => {
        setCycleExpenses(items);
        setLoadingCycle(false);
        setCycleError(null);
        setOptimisticAdds((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const item of items) {
            if (next[item.id]) {
              delete next[item.id];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
        setOptimisticEdits((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const item of items) {
            const pending = next[item.id];
            if (
              pending &&
              pending.date === item.date &&
              pending.item === item.item &&
              pending.amountPaise === item.amountPaise &&
              pending.category === item.category &&
              (pending.amountNote ?? undefined) === (item.amountNote ?? undefined) &&
              (pending.note ?? undefined) === (item.note ?? undefined) &&
              (pending.potId ?? undefined) === (item.potId ?? undefined)
            ) {
              delete next[item.id];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      (error) => {
        const message = getFriendlyFirestoreMessage(error);
        setLoadingCycle(false);
        setCycleError(message);
        setSyncStatus('error');
        setSyncError(message);
      },
      (meta) => {
        setHasPendingExpenseWrites(meta.hasPendingWrites);
      }
    );

    return unsubscribe;
  }, [user, currentCycle, cycleRetryTick]);

  // Live listener on user's money pots (bounded to MAX_POTS)
  useEffect(() => {
    if (!user) return;
    setLoadingPots(true);
    setPotsError(null);

    const unsubscribe = subscribeUserPots(
      user.uid,
      (livePots) => {
        setPots(livePots);
        setLoadingPots(false);
        setPotsError(null);
      },
      (error) => {
        const message = getFriendlyFirestoreMessage(error);
        setLoadingPots(false);
        setPotsError(message);
      },
      (meta) => {
        setHasPendingPotWrites(meta.hasPendingWrites);
      }
    );

    return unsubscribe;
  }, [user, potsRetryTick]);

  const earliestAnchorDate = useMemo(() => getEarliestAnchorDate(pots), [pots]);

  // Scoped movements listener: ONLY active when at least one non-archived pot exists, reading date >= earliestAnchorDate
  useEffect(() => {
    if (!user || !earliestAnchorDate) {
      setMovements([]);
      setLoadingMovements(false);
      setMovementsError(null);
      return;
    }

    setLoadingMovements(true);
    setMovementsError(null);

    const unsubscribe = subscribeMovementsSince(
      user.uid,
      earliestAnchorDate,
      (liveMovements) => {
        setMovements(liveMovements);
        setLoadingMovements(false);
        setMovementsError(null);
        setOptimisticMovementAdds((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const item of liveMovements) {
            if (next[item.id]) {
              delete next[item.id];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      (error) => {
        const message = getFriendlyFirestoreMessage(error);
        setLoadingMovements(false);
        setMovementsError(message);
      },
      (meta) => {
        setHasPendingMovementWrites(meta.hasPendingWrites);
      }
    );

    return unsubscribe;
  }, [user, earliestAnchorDate, movementsRetryTick]);

  const preCycleGapRange = useMemo(() => {
    if (!earliestAnchorDate || earliestAnchorDate >= currentCycle.startDate) {
      return null;
    }
    const endDate = getPreviousIsoDate(currentCycle.startDate);
    if (!endDate || endDate < earliestAnchorDate) return null;
    return {
      key: `${earliestAnchorDate}_${endDate}`,
      startDate: earliestAnchorDate,
      endDate,
    };
  }, [earliestAnchorDate, currentCycle.startDate]);

  // Fetch & cache expenses between earliestAnchorDate and day before currentCycle.startDate ONLY if needed
  useEffect(() => {
    if (!user || !preCycleGapRange) return;
    if (preCycleExpensesCache[preCycleGapRange.key] !== undefined) return;

    let cancelled = false;
    void fetchExpensesForRange(user.uid, preCycleGapRange.startDate, preCycleGapRange.endDate)
      .then((items) => {
        if (!cancelled) {
          setPreCycleExpensesCache((prev) => ({ ...prev, [preCycleGapRange.key]: items }));
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setSyncStatus('error');
          setSyncError(getFriendlyFirestoreMessage(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, preCycleGapRange, preCycleExpensesCache]);

  const selectedDateInCurrentCycle = isDateInRange(
    selectedDate,
    currentCycle.startDate,
    currentCycle.endDate
  );

  // If user selects a date outside the current cycle on Today screen, load ONLY that single date on demand
  useEffect(() => {
    if (!user || selectedDateInCurrentCycle) return;
    if (outOfCycleExpenses[selectedDate] !== undefined) return;

    let cancelled = false;
    setLoadingOutOfCycle(true);
    void fetchExpensesForRange(user.uid, selectedDate, selectedDate)
      .then((items) => {
        if (!cancelled) {
          setOutOfCycleExpenses((prev) => ({ ...prev, [selectedDate]: items }));
          setLoadingOutOfCycle(false);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setLoadingOutOfCycle(false);
          setSyncStatus('error');
          setSyncError(getFriendlyFirestoreMessage(error));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user, selectedDate, selectedDateInCurrentCycle, outOfCycleExpenses, outOfCycleRetryTick]);

  const enqueueForExpenseId = useCallback(
    (expenseId: string, task: () => Promise<void>): Promise<void> => {
      // When offline with Firestore persistent local cache, do not wait for an
      // earlier server ACK before queueing a subsequent edit/delete locally.
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return task();
      }
      const prior = opChainByIdRef.current[expenseId] ?? Promise.resolve();
      const next = prior.catch(() => undefined).then(task);
      opChainByIdRef.current[expenseId] = next;
      void next.finally(() => {
        if (opChainByIdRef.current[expenseId] === next) {
          delete opChainByIdRef.current[expenseId];
        }
      });
      return next;
    },
    []
  );

  const runOperation = useCallback(
    async (uid: string, op: PendingOp): Promise<boolean> => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
        savedTimerRef.current = null;
      }
      setInFlightCount((c) => c + 1);
      setSyncStatus(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'offline-pending' : 'saving'
      );
      setSyncError(null);

      try {
        await enqueueForExpenseId(op.expenseId, async () => {
          if (op.kind === 'create') {
            const promises: Promise<void>[] = [createExpenseDoc(uid, op.expense)];
            if (op.nextLearnedPots) {
              promises.push(updateLearnedPotsDoc(uid, op.nextLearnedPots));
            }
            await Promise.all(promises);
            if (!isDateInRange(op.expense.date, currentCycle.startDate, currentCycle.endDate)) {
              setOutOfCycleExpenses((prev) => {
                const existing = prev[op.expense.date] ?? [];
                const deduped = existing.filter((e) => e.id !== op.expense.id);
                return {
                  ...prev,
                  [op.expense.date]: sortExpensesNewestFirst([op.expense, ...deduped]),
                };
              });
              setPreCycleExpensesCache({});
            }
          } else if (op.kind === 'edit') {
            const promises: Promise<void>[] = [
              updateExpenseDoc(uid, op.expenseId, op.patch),
            ];
            if (op.nextLearned) {
              promises.push(updateLearnedCategoriesDoc(uid, op.nextLearned));
            }
            if (op.nextLearnedPots) {
              promises.push(updateLearnedPotsDoc(uid, op.nextLearnedPots));
            }
            await Promise.all(promises);

            // Sync outOfCycle cache if date moved into or out of cached out-of-cycle dates
            setOutOfCycleExpenses((prev) => {
              const keys = Object.keys(prev);
              if (keys.length === 0) return prev;
              let changed = false;
              const next: Record<string, Expense[]> = {};
              for (const dateKey of keys) {
                const filtered = prev[dateKey].filter((e) => e.id !== op.expenseId);
                if (dateKey === op.updatedExpense.date) {
                  next[dateKey] = sortExpensesNewestFirst([op.updatedExpense, ...filtered]);
                  changed = true;
                } else {
                  if (filtered.length !== prev[dateKey].length) changed = true;
                  next[dateKey] = filtered;
                }
              }
              return changed ? next : prev;
            });
            setPreCycleExpensesCache({});
          } else if (op.kind === 'delete') {
            await deleteExpenseDoc(uid, op.expenseId);
            setOutOfCycleExpenses((prev) => {
              let changed = false;
              const next: Record<string, Expense[]> = {};
              for (const [dateKey, list] of Object.entries(prev)) {
                const filtered = list.filter((e) => e.id !== op.expenseId);
                if (filtered.length !== list.length) changed = true;
                next[dateKey] = filtered;
              }
              return changed ? next : prev;
            });
            setPreCycleExpensesCache({});
          }
        });

        setFailedOps((prev) => prev.filter((item) => item.id !== op.id));
        return true;
      } catch (error) {
        const friendly = getFriendlyFirestoreMessage(error);
        setSyncStatus('error');
        setSyncError(friendly);
        setFailedOps((prev) => {
          const exists = prev.some((item) => item.id === op.id);
          return exists ? prev : [...prev, op];
        });
        return false;
      } finally {
        setInFlightCount((prevCount) => Math.max(0, prevCount - 1));
      }
    },
    [currentCycle, enqueueForExpenseId]
  );

  // Merge any server list + optimistic overlays for a given cycle range
  const applyOptimisticForRange = useCallback(
    (baseExpenses: Expense[], range: { startDate: string; endDate: string }): Expense[] => {
      const byId = new Map<string, Expense>();
      for (const expense of baseExpenses) {
        if (optimisticDeletes[expense.id]) continue;
        const edited = optimisticEdits[expense.id];
        if (edited) {
          if (isDateInRange(edited.date, range.startDate, range.endDate)) {
            byId.set(edited.id, edited);
          }
        } else if (isDateInRange(expense.date, range.startDate, range.endDate)) {
          byId.set(expense.id, expense);
        }
      }

      for (const edited of Object.values(optimisticEdits)) {
        if (optimisticDeletes[edited.id]) continue;
        if (isDateInRange(edited.date, range.startDate, range.endDate)) {
          byId.set(edited.id, edited);
        }
      }

      for (const added of Object.values(optimisticAdds)) {
        if (optimisticDeletes[added.id]) continue;
        const resolved = optimisticEdits[added.id] ?? added;
        if (isDateInRange(resolved.date, range.startDate, range.endDate)) {
          byId.set(resolved.id, resolved);
        }
      }

      return sortExpensesNewestFirst(Array.from(byId.values()));
    },
    [optimisticAdds, optimisticEdits, optimisticDeletes]
  );

  const mergedCycleExpenses = useMemo(
    () => applyOptimisticForRange(cycleExpenses, currentCycle),
    [applyOptimisticForRange, cycleExpenses, currentCycle]
  );

  const cycleSpentPaise = useMemo(
    () => mergedCycleExpenses.reduce((sum, item) => sum + item.amountPaise, 0),
    [mergedCycleExpenses]
  );

  const mergedMovements = useMemo(() => {
    const byId = new Map<string, MoneyMovement>();
    for (const m of movements) {
      if (!optimisticMovementDeletes[m.id]) {
        byId.set(m.id, m);
      }
    }
    for (const added of Object.values(optimisticMovementAdds)) {
      if (!optimisticMovementDeletes[added.id]) {
        byId.set(added.id, added);
      }
    }
    return sortMovementsNewestFirst(Array.from(byId.values()));
  }, [movements, optimisticMovementAdds, optimisticMovementDeletes]);

  const expensesForBalances = useMemo(() => {
    if (!earliestAnchorDate) return [];
    if (!preCycleGapRange) return mergedCycleExpenses;

    const preCycleBase = preCycleExpensesCache[preCycleGapRange.key] ?? [];
    const mergedPreCycle = applyOptimisticForRange(preCycleBase, {
      startDate: preCycleGapRange.startDate,
      endDate: preCycleGapRange.endDate,
    });

    const byId = new Map<string, Expense>();
    for (const item of mergedPreCycle) byId.set(item.id, item);
    for (const item of mergedCycleExpenses) byId.set(item.id, item);
    return Array.from(byId.values());
  }, [
    earliestAnchorDate,
    preCycleGapRange,
    preCycleExpensesCache,
    applyOptimisticForRange,
    mergedCycleExpenses,
  ]);

  const moneyOverview = useMemo(
    () =>
      calculateMoneyOverview({
        pots,
        movements: mergedMovements,
        expenses: expensesForBalances,
        todayDate,
      }),
    [pots, mergedMovements, expensesForBalances, todayDate]
  );

  const activePots = useMemo(
    () => moneyOverview.activePotBalances.map((row) => row.pot),
    [moneyOverview.activePotBalances]
  );

  const potNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const pot of pots) {
      map.set(pot.id, pot.name);
    }
    return map;
  }, [pots]);

  const budgetMetrics = useMemo(
    () =>
      calculateBudgetAndMoneyMetrics({
        monthlyBudgetPaise: settings.monthlyBudgetPaise,
        spentCyclePaise: cycleSpentPaise,
        cycle: currentCycle,
        todayDate,
        moneyOverview,
      }),
    [settings.monthlyBudgetPaise, cycleSpentPaise, currentCycle, todayDate, moneyOverview]
  );

  const visibleCategoryNames = useMemo(
    () => settings.categories.filter((c) => !c.hidden).map((c) => c.name),
    [settings.categories]
  );

  const allCategoryNames = useMemo(
    () => settings.categories.map((c) => c.name),
    [settings.categories]
  );

  const expensesForSelectedDate = useMemo(() => {
    if (selectedDateInCurrentCycle) {
      return mergedCycleExpenses.filter((expense) => expense.date === selectedDate);
    }
    const base = outOfCycleExpenses[selectedDate] ?? [];
    return applyOptimisticForRange(base, { startDate: selectedDate, endDate: selectedDate });
  }, [
    selectedDateInCurrentCycle,
    mergedCycleExpenses,
    selectedDate,
    outOfCycleExpenses,
    applyOptimisticForRange,
  ]);

  const executeAndFinalize = useCallback(
    async (uid: string, op: PendingOp) => {
      const ok = await runOperation(uid, op);
      if (ok) {
        setFailedOps((currentFailed) => {
          if (currentFailed.length === 0) {
            markSavedBriefly();
          }
          return currentFailed;
        });
      }
    },
    [runOperation, markSavedBriefly]
  );

  const handleRetrySync = async () => {
    if (!user) return;

    const needsSettingsRetry = Boolean(settingsError) || !settingsLoaded;
    const needsCycleRetry = Boolean(cycleError);
    const needsOutOfCycleRetry =
      !selectedDateInCurrentCycle && outOfCycleExpenses[selectedDate] === undefined;

    if (failedOps.length === 0) {
      setSyncError(null);
      setSyncStatus('idle');
      if (needsSettingsRetry) setSettingsRetryTick((t) => t + 1);
      if (needsCycleRetry) setCycleRetryTick((t) => t + 1);
      if (needsOutOfCycleRetry) setOutOfCycleRetryTick((t) => t + 1);
      return;
    }

    const opsToRetry = [...failedOps];
    let allOk = true;
    for (const op of opsToRetry) {
      const ok = await runOperation(user.uid, op);
      if (!ok) allOk = false;
    }
    if (needsSettingsRetry) setSettingsRetryTick((t) => t + 1);
    if (needsCycleRetry) setCycleRetryTick((t) => t + 1);
    if (needsOutOfCycleRetry) setOutOfCycleRetryTick((t) => t + 1);
    if (allOk && !needsSettingsRetry && !needsCycleRetry && !needsOutOfCycleRetry) {
      markSavedBriefly();
    }
  };

  const createAndPersistExpense = (input: {
    date: string;
    item: string;
    amountPaise: number;
    amountNote?: string;
    note?: string;
    category: string;
    potId?: string;
    nextLearnedPots?: LearnedPotMap;
  }) => {
    if (!user) return;
    const now = new Date().toISOString();
    const id = generateExpenseId(user.uid);
    const newExpense: Expense = {
      id,
      date: input.date,
      item: input.item,
      amountPaise: input.amountPaise,
      amountNote: input.amountNote,
      note: input.note,
      category: input.category,
      potId: input.potId,
      createdAt: now,
      updatedAt: now,
    };

    setOptimisticAdds((prev) => ({ ...prev, [id]: newExpense }));
    void executeAndFinalize(user.uid, {
      id: `create-${id}`,
      expenseId: id,
      kind: 'create',
      expense: newExpense,
      nextLearnedPots: input.nextLearnedPots,
    });
  };

  const handleAddExpense = (parsed: ParsedExpenseSuccess) => {
    createAndPersistExpense({
      date: selectedDate,
      item: parsed.item,
      amountPaise: parsed.amountPaise,
      amountNote: parsed.amountNote,
      category: parsed.category,
    });
  };

  const handleSaveManualExpense = (submission: ManualExpenseSubmission) => {
    let nextLearnedPots: LearnedPotMap | undefined;
    if (submission.potId) {
      const key = normalizeItemKey(submission.item);
      const currentLearned = key ? settings.learnedPots[key] : undefined;
      const isNonDefault = submission.potId !== moneyOverview.defaultPotId;
      if (key && (isNonDefault || (currentLearned && currentLearned !== submission.potId))) {
        nextLearnedPots = { ...settings.learnedPots, [key]: submission.potId };
        setSettings((prev) => ({ ...prev, learnedPots: nextLearnedPots! }));
      }
    }

    createAndPersistExpense({
      date: submission.date,
      item: submission.item,
      amountPaise: submission.amountPaise,
      note: submission.note,
      category: submission.category,
      potId:
        submission.potId && submission.potId !== moneyOverview.defaultPotId
          ? submission.potId
          : undefined,
      nextLearnedPots,
    });
    if (submission.date !== selectedDate) {
      setSelectedDate(submission.date);
    }
  };

  const handleOpenManualAdd = (options?: {
    initialItem?: string;
    focusField?: 'item' | 'amount';
  }) => {
    setManualAddState({
      initialItem: options?.initialItem ?? '',
      focusField: options?.focusField ?? 'item',
    });
  };

  const handleSelectFavorite = (favorite: FavoriteItem) => {
    if (!user) return;
    const now = new Date().toISOString();
    const key = normalizeItemKey(favorite.label);
    const category = settings.learnedCategories[key] ?? favorite.category;
    const id = generateExpenseId(user.uid);

    const newExpense: Expense = {
      id,
      date: selectedDate,
      item: favorite.label,
      amountPaise: favorite.defaultAmountPaise,
      category,
      createdAt: now,
      updatedAt: now,
    };

    setOptimisticAdds((prev) => ({ ...prev, [id]: newExpense }));
    void executeAndFinalize(user.uid, {
      id: `create-${id}`,
      expenseId: id,
      kind: 'create',
      expense: newExpense,
    });

    showUndoToast({
      kind: 'added',
      expenseId: id,
      message: `Added ${favorite.label} · ${formatInr(favorite.defaultAmountPaise)}`,
    });
  };

  const handleSaveEditedExpense = (
    expenseId: string,
    patch: ExpenseEditPatch,
    originalExpense: Expense
  ) => {
    if (!user) return;
    const now = new Date().toISOString();
    const updatedExpense: Expense = {
      ...originalExpense,
      ...patch,
      updatedAt: now,
    };

    let nextLearned: LearnedCategoryMap | undefined;
    const categoryChanged = patch.category !== originalExpense.category;
    if (categoryChanged) {
      const key = normalizeItemKey(patch.item);
      if (key) {
        nextLearned = { ...settings.learnedCategories, [key]: patch.category };
        setSettings((prev) => ({ ...prev, learnedCategories: nextLearned! }));
      }
    }

    let nextLearnedPots: LearnedPotMap | undefined;
    const prevEffectivePot = originalExpense.potId ?? moneyOverview.defaultPotId ?? undefined;
    const nextEffectivePot = patch.potId ?? moneyOverview.defaultPotId ?? undefined;
    if (nextEffectivePot && nextEffectivePot !== prevEffectivePot) {
      const key = normalizeItemKey(patch.item);
      if (key) {
        nextLearnedPots = { ...settings.learnedPots, [key]: nextEffectivePot };
        setSettings((prev) => ({ ...prev, learnedPots: nextLearnedPots! }));
      }
    }

    setOptimisticEdits((prev) => ({ ...prev, [expenseId]: updatedExpense }));
    setEditingExpense(null);

    void executeAndFinalize(user.uid, {
      id: `edit-${expenseId}-${Date.now()}`,
      expenseId,
      kind: 'edit',
      patch,
      updatedExpense,
      nextLearned,
      nextLearnedPots,
    });
  };

  const handleDeleteExpense = (expense: Expense, showToast: boolean = true) => {
    if (!user) return;
    setEditingExpense((current) => (current?.id === expense.id ? null : current));
    setOptimisticDeletes((prev) => ({ ...prev, [expense.id]: true }));
    setOptimisticAdds((prev) => {
      if (!prev[expense.id]) return prev;
      const next = { ...prev };
      delete next[expense.id];
      return next;
    });
    setOptimisticEdits((prev) => {
      if (!prev[expense.id]) return prev;
      const next = { ...prev };
      delete next[expense.id];
      return next;
    });

    void executeAndFinalize(user.uid, {
      id: `delete-${expense.id}-${Date.now()}`,
      expenseId: expense.id,
      kind: 'delete',
    });

    if (showToast) {
      showUndoToast({
        kind: 'deleted',
        expense,
        message: `Deleted ${expense.item} · ${formatInr(expense.amountPaise)}`,
      });
    }
  };

  const handleUndoToastAction = () => {
    if (!user || !undoToast) return;
    const currentToast = undoToast;
    dismissToast();

    if (currentToast.kind === 'added') {
      const targetId = currentToast.expenseId;
      const existing =
        optimisticAdds[targetId] ??
        cycleExpenses.find((e) => e.id === targetId);
      if (existing) {
        handleDeleteExpense(existing, false);
      } else {
        setOptimisticDeletes((prev) => ({ ...prev, [targetId]: true }));
        void executeAndFinalize(user.uid, {
          id: `delete-${targetId}-${Date.now()}`,
          expenseId: targetId,
          kind: 'delete',
        });
      }
    } else if (currentToast.kind === 'deleted') {
      const restored = currentToast.expense;
      setOptimisticDeletes((prev) => {
        if (!prev[restored.id]) return prev;
        const next = { ...prev };
        delete next[restored.id];
        return next;
      });
      setOptimisticAdds((prev) => ({ ...prev, [restored.id]: restored }));

      void executeAndFinalize(user.uid, {
        id: `restore-${restored.id}-${Date.now()}`,
        expenseId: restored.id,
        kind: 'create',
        expense: restored,
      });
    } else if (currentToast.kind === 'deleted-movement') {
      const restored = currentToast.movement;
      setOptimisticMovementDeletes((prev) => {
        if (!prev[restored.id]) return prev;
        const next = { ...prev };
        delete next[restored.id];
        return next;
      });
      setOptimisticMovementAdds((prev) => ({ ...prev, [restored.id]: restored }));
      void createMovementDoc(user.uid, restored)
        .then(() => {
          markSavedBriefly();
        })
        .catch((error) => {
          setOptimisticMovementAdds((prev) => {
            const next = { ...prev };
            delete next[restored.id];
            return next;
          });
          setSyncStatus('error');
          setSyncError(getFriendlyFirestoreMessage(error));
        });
    }
  };

  // Money pot & movement handlers
  const handleSetupInitialPots = async (
    presets: Array<{
      name: string;
      kind: PotKind;
      spendable: boolean;
      anchorBalancePaise: number;
      isDefault?: boolean;
    }>
  ): Promise<void> => {
    if (!user) return;
    try {
      await createPotsBatch(
        user.uid,
        presets.map((preset) => ({
          id: generatePotId(user.uid),
          name: preset.name,
          kind: preset.kind,
          spendable: preset.spendable,
          anchorBalancePaise: preset.anchorBalancePaise,
          anchorDate: todayDate,
          isDefault: preset.isDefault,
        }))
      );
      markSavedBriefly();
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleCreatePot = async (input: {
    name: string;
    kind: PotKind;
    spendable: boolean;
    anchorBalancePaise: number;
  }): Promise<void> => {
    if (!user) return;
    try {
      await createPotDoc(user.uid, {
        id: generatePotId(user.uid),
        name: input.name,
        kind: input.kind,
        spendable: input.spendable,
        anchorBalancePaise: input.anchorBalancePaise,
        anchorDate: todayDate,
        isDefault: pots.length === 0 ? true : undefined,
      });
      markSavedBriefly();
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleReanchorPot = async (
    potId: string,
    newAnchorBalancePaise: number
  ): Promise<void> => {
    if (!user) return;
    try {
      await reanchorPotDoc(user.uid, potId, newAnchorBalancePaise, todayDate);
      markSavedBriefly();
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleEditPot = async (
    potId: string,
    patch: { name: string; kind: PotKind; spendable: boolean }
  ): Promise<void> => {
    if (!user) return;
    try {
      await editPotMetaDoc(user.uid, potId, patch);
      markSavedBriefly();
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleToggleArchivePot = async (potId: string, archived: boolean): Promise<void> => {
    if (!user) return;
    try {
      await setPotArchivedDoc(user.uid, potId, archived);
      markSavedBriefly();
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleCreateMovement = async (input: {
    type: MovementType;
    fromPotId?: string;
    toPotId: string;
    amountPaise: number;
    date: string;
    note?: string;
  }): Promise<void> => {
    if (!user) return;
    const id = generateMovementId(user.uid);
    const movement: MoneyMovement = {
      id,
      date: input.date,
      type: input.type,
      fromPotId: input.type === 'transfer' ? input.fromPotId : undefined,
      toPotId: input.toPotId,
      amountPaise: input.amountPaise,
      note: input.note,
      createdAt: new Date().toISOString(),
    };

    setOptimisticMovementAdds((prev) => ({ ...prev, [id]: movement }));
    try {
      await createMovementDoc(user.uid, movement);
      markSavedBriefly();
    } catch (error) {
      setOptimisticMovementAdds((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleDeleteMovement = (movement: MoneyMovement) => {
    if (!user) return;
    setOptimisticMovementDeletes((prev) => ({ ...prev, [movement.id]: true }));
    setOptimisticMovementAdds((prev) => {
      if (!prev[movement.id]) return prev;
      const next = { ...prev };
      delete next[movement.id];
      return next;
    });

    const toName = potNameById.get(movement.toPotId) ?? 'Account';
    const label =
      movement.type === 'transfer'
        ? `Deleted transfer · ${formatInr(movement.amountPaise)}`
        : `Deleted received (${toName}) · ${formatInr(movement.amountPaise)}`;

    showUndoToast({
      kind: 'deleted-movement',
      movement,
      message: label,
    });

    void deleteMovementDoc(user.uid, movement.id)
      .then(() => {
        markSavedBriefly();
      })
      .catch((error) => {
        setOptimisticMovementDeletes((prev) => {
          const next = { ...prev };
          delete next[movement.id];
          return next;
        });
        setSyncStatus('error');
        setSyncError(getFriendlyFirestoreMessage(error));
      });
  };

  const handleSaveBudgetAndCycle = async (
    monthlyBudgetPaise: number,
    cycleStartDay: number
  ): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({
      ...prev,
      monthlyBudgetPaise,
      cycleStartDay,
      setupCompleted: true,
    }));
    try {
      await updateBudgetAndCycleDoc(user.uid, monthlyBudgetPaise, cycleStartDay);
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleSkipFirstRunSetup = async (): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({ ...prev, setupCompleted: true }));
    try {
      await dismissFirstRunSetupDoc(user.uid);
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleAddCategory = async (name: string): Promise<void> => {
    if (!user) return;
    const otherIndex = settings.categories.findIndex((c) => c.name.toLowerCase() === 'other');
    const nextCategories = [...settings.categories];
    if (otherIndex >= 0) {
      nextCategories.splice(otherIndex, 0, { name, hidden: false });
    } else {
      nextCategories.push({ name, hidden: false });
    }
    setSettings((prev) => ({ ...prev, categories: nextCategories }));
    try {
      await updateCategoriesDoc(user.uid, nextCategories);
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleRenameCategory = async (oldName: string, newName: string): Promise<void> => {
    if (!user) return;
    const nextCategories = settings.categories.map((c) =>
      c.name === oldName ? { ...c, name: newName } : c
    );
    const nextFavorites = settings.favorites.map((fav) =>
      fav.category === oldName ? { ...fav, category: newName } : fav
    );
    const nextRules = settings.categoryRules.map((rule) =>
      rule.category === oldName ? { ...rule, category: newName } : rule
    );
    const nextLearned: LearnedCategoryMap = {};
    for (const [key, cat] of Object.entries(settings.learnedCategories)) {
      nextLearned[key] = cat === oldName ? newName : cat;
    }

    setSettings((prev) => ({
      ...prev,
      categories: nextCategories,
      favorites: nextFavorites,
      categoryRules: nextRules,
      learnedCategories: nextLearned,
    }));

    // Immediately reflect rename in loaded cycle expenses
    setCycleExpenses((prev) =>
      prev.map((item) => (item.category === oldName ? { ...item, category: newName } : item))
    );

    try {
      await Promise.all([
        updateSettingsAfterCategoryRenameDoc(user.uid, {
          categories: nextCategories,
          favorites: nextFavorites,
          categoryRules: nextRules,
          learnedCategories: nextLearned,
        }),
        renameCategoryAcrossExpenses(user.uid, oldName, newName),
      ]);
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleToggleCategoryHidden = async (name: string, hidden: boolean): Promise<void> => {
    if (!user) return;
    const nextCategories = settings.categories.map((c) =>
      c.name === name && c.name.toLowerCase() !== 'other' ? { ...c, hidden } : c
    );
    setSettings((prev) => ({ ...prev, categories: nextCategories }));
    try {
      await updateCategoriesDoc(user.uid, nextCategories);
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleSaveFavorites = async (nextFavorites: FavoriteItem[]): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({ ...prev, favorites: nextFavorites }));
    try {
      await updateFavoritesDoc(user.uid, nextFavorites);
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleRestoreSettings = async (
    restored: Omit<UserSettings, 'uid' | 'setupCompleted' | 'learnedPots'>
  ): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({
      uid: user.uid,
      ...restored,
      learnedPots: prev.learnedPots,
      setupCompleted: true,
    }));
    try {
      await restoreUserSettingsDoc(user.uid, restored);
    } catch (error) {
      throw new Error(getFriendlyFirestoreMessage(error));
    }
  };

  const handleDataMutated = useCallback(() => {
    setOutOfCycleExpenses({});
    setPreCycleExpensesCache({});
    setOptimisticAdds({});
    setOptimisticEdits({});
    setOptimisticDeletes({});
  }, []);

  const hasPendingOfflineWrites =
    hasPendingExpenseWrites || hasPendingPotWrites || hasPendingMovementWrites;

  const effectiveSyncStatus: SyncStatus =
    syncStatus === 'error' || failedOps.length > 0
      ? 'error'
      : isOffline && (inFlightCount > 0 || hasPendingOfflineWrites)
        ? 'offline-pending'
        : inFlightCount > 0 || hasPendingOfflineWrites
          ? 'saving'
          : syncStatus;

  const showFirstRunSetup = Boolean(user && settingsLoaded && !settings.setupCompleted);
  const hasAnyOpenSheet = Boolean(
    editingExpense || manualAddState || showHowCalculated || showFirstRunSetup
  );

  useSheetBackNavigation(hasAnyOpenSheet, () => {
    if (editingExpense) {
      setEditingExpense(null);
    } else if (manualAddState) {
      setManualAddState(null);
    } else if (showHowCalculated) {
      setShowHowCalculated(false);
    } else if (showFirstRunSetup) {
      void handleSkipFirstRunSetup();
    }
  });

  if (authLoading) {
    return (
      <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-50 flex items-center justify-center p-4">
        <div className="inline-flex items-center gap-2.5 text-sm font-medium text-slate-600 dark:text-slate-400">
          <Loader2 className="w-4 h-4 animate-spin text-teal-700 dark:text-teal-400" aria-hidden="true" />
          <span>Loading Kharcha…</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        signingIn={signingIn}
        error={authError}
        isDark={isDark}
        isIosStandalone={isIosStandalone}
        updateAvailable={updateAvailable}
        onApplyUpdate={applyUpdate}
        onDismissUpdate={dismissUpdate}
        onToggleTheme={() => setIsDark((prev) => !prev)}
        onSignIn={() => void signInWithGoogle()}
        onSignInRedirect={() => void signInWithGoogleRedirect()}
      />
    );
  }

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      isDark={isDark}
      isOffline={isOffline}
      hasPendingOfflineWrites={hasPendingOfflineWrites}
      updateAvailable={updateAvailable}
      onApplyUpdate={applyUpdate}
      onDismissUpdate={dismissUpdate}
      onToggleTheme={() => setIsDark((prev) => !prev)}
    >
      {activeTab === 'today' && (
        <TodayPage
          todayDate={todayDate}
          selectedDate={selectedDate}
          currentCycle={currentCycle}
          budgetMetrics={budgetMetrics}
          expensesForDate={expensesForSelectedDate}
          loadingExpenses={selectedDateInCurrentCycle ? loadingCycle : loadingOutOfCycle}
          favorites={settings.favorites}
          categoryRules={settings.categoryRules}
          learnedCategories={settings.learnedCategories}
          potNameById={potNameById}
          defaultPotId={moneyOverview.defaultPotId}
          syncStatus={effectiveSyncStatus}
          syncError={syncError}
          onRetrySync={() => void handleRetrySync()}
          onDateChange={setSelectedDate}
          onAddExpense={handleAddExpense}
          onOpenManualAdd={handleOpenManualAdd}
          onSelectFavorite={handleSelectFavorite}
          onEditExpense={setEditingExpense}
          onDeleteExpense={(expense) => handleDeleteExpense(expense, true)}
          onOpenSettings={() => setActiveTab('settings')}
          onOpenMoney={() => setActiveTab('money')}
          onOpenHowCalculated={() => setShowHowCalculated(true)}
        />
      )}

      {activeTab === 'money' && (
        <MoneyPage
          todayDate={todayDate}
          pots={pots}
          loadingPots={loadingPots}
          potsError={potsError}
          onRetryPots={() => setPotsRetryTick((t) => t + 1)}
          movements={mergedMovements}
          loadingMovements={loadingMovements}
          movementsError={movementsError}
          onRetryMovements={() => setMovementsRetryTick((t) => t + 1)}
          moneyOverview={moneyOverview}
          budgetMetrics={budgetMetrics}
          onSetupInitialPots={handleSetupInitialPots}
          onCreatePot={handleCreatePot}
          onReanchorPot={handleReanchorPot}
          onEditPot={handleEditPot}
          onToggleArchivePot={handleToggleArchivePot}
          onCreateMovement={handleCreateMovement}
          onDeleteMovement={handleDeleteMovement}
          onOpenHowCalculated={() => setShowHowCalculated(true)}
        />
      )}

      {activeTab === 'history' && (
        <HistoryPage
          uid={user.uid}
          currentCycle={currentCycle}
          currentCycleExpenses={mergedCycleExpenses}
          loadingCurrentCycle={loadingCycle}
          currentCycleError={cycleError}
          onRetryCurrentCycle={() => setCycleRetryTick((t) => t + 1)}
          availableCategories={allCategoryNames}
          applyOptimisticForRange={applyOptimisticForRange}
          onEditExpense={setEditingExpense}
        />
      )}

      {activeTab === 'summary' && (
        <SummaryPage
          uid={user.uid}
          todayDate={todayDate}
          monthlyBudgetPaise={settings.monthlyBudgetPaise}
          currentCycle={currentCycle}
          currentCycleExpenses={mergedCycleExpenses}
          loadingCurrentCycle={loadingCycle}
          currentCycleError={cycleError}
          onRetryCurrentCycle={() => setCycleRetryTick((t) => t + 1)}
          applyOptimisticForRange={applyOptimisticForRange}
          onEditExpense={setEditingExpense}
        />
      )}

      {activeTab === 'settings' && (
        <SettingsPage
          uid={user.uid}
          todayDate={todayDate}
          userDisplayName={user.displayName}
          userEmail={user.email}
          settings={settings}
          loadingSettings={!settingsLoaded && !settingsError}
          settingsError={settingsError}
          onRetrySettings={() => setSettingsRetryTick((t) => t + 1)}
          currentCycle={currentCycle}
          currentCycleExpenses={mergedCycleExpenses}
          visibleCategories={visibleCategoryNames}
          moneyOverview={moneyOverview}
          onOpenMoney={() => setActiveTab('money')}
          onSaveBudgetAndCycle={handleSaveBudgetAndCycle}
          onAddCategory={handleAddCategory}
          onRenameCategory={handleRenameCategory}
          onToggleCategoryHidden={handleToggleCategoryHidden}
          onSaveFavorites={handleSaveFavorites}
          onRestoreSettings={handleRestoreSettings}
          onDataMutated={handleDataMutated}
          onSignOut={() => void signOut()}
        />
      )}

      {showFirstRunSetup && (
        <FirstRunSetupModal
          todayDate={todayDate}
          initialBudgetPaise={settings.monthlyBudgetPaise}
          initialCycleStartDay={settings.cycleStartDay}
          onSave={handleSaveBudgetAndCycle}
          onSkip={handleSkipFirstRunSetup}
        />
      )}

      {showHowCalculated && (
        <HowCalculatedModal onClose={() => setShowHowCalculated(false)} />
      )}

      {manualAddState && (
        <ManualExpenseModal
          todayDate={todayDate}
          defaultDate={selectedDate}
          initialItem={manualAddState.initialItem}
          initialFocus={manualAddState.focusField}
          availableCategories={visibleCategoryNames}
          categoryRules={settings.categoryRules}
          learnedCategories={settings.learnedCategories}
          activePots={activePots}
          defaultPotId={moneyOverview.defaultPotId}
          learnedPots={settings.learnedPots}
          onSaveExpense={handleSaveManualExpense}
          onClose={() => setManualAddState(null)}
        />
      )}

      {editingExpense && (
        <ExpenseEditModal
          expense={editingExpense}
          todayDate={todayDate}
          availableCategories={visibleCategoryNames}
          pots={pots}
          defaultPotId={moneyOverview.defaultPotId}
          onSave={handleSaveEditedExpense}
          onDelete={(expense) => handleDeleteExpense(expense, true)}
          onClose={() => setEditingExpense(null)}
        />
      )}

      {undoToast && (
        <UndoToast
          message={undoToast.message}
          onUndo={handleUndoToastAction}
          onDismiss={dismissToast}
        />
      )}
    </AppShell>
  );
}

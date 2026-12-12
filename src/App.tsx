import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  CategoryBudgetMap,
  Expense,
  FavoriteItem,
  LearnedCategoryMap,
  LearnedPotMap,
  MoneyMovement,
  MoneyPot,
  MovementType,
  PotKind,
  RecurringBill,
  SyncStatus,
  TabId,
  UserSettings,
} from './types/models';
import {
  addDaysIso,
  getBudgetCycleRange,
  getPreviousIsoDate,
  getTodayIst,
  isDateInRange,
  subtractDaysIso,
} from './utils/dates';
import { formatInr } from './utils/money';
import { normalizeItemKey, type ParsedExpenseSuccess } from './lib/parseExpense';
import {
  AUTO_FAVORITES_WINDOW_DAYS,
  buildHistoryItemStats,
  computeAutoFavorites,
  SMART_SUGGESTION_WINDOW_DAYS,
  type DisplayFavoriteChip,
} from './lib/historySuggestions';
import {
  BACKUP_NUDGE_SNOOZE_DAYS,
  calculateSpendingPace,
  evaluateCategoryBudgets,
  evaluateRecurringBills,
  shouldShowBackupNudge,
  type EvaluatedRecurringBill,
} from './lib/spendingInsights';
import type { KharchaBackupSettings } from './lib/dataPortability';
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
  updateAutoFavoritesEnabledDoc,
  updateBackupNudgeSnoozedUntilDoc,
  updateBudgetAndCycleDoc,
  updateCategoriesDoc,
  updateCategoryBudgetsDoc,
  updateFavoritesAndHiddenDoc,
  updateFavoritesDoc,
  updateHiddenAutoFavoritesDoc,
  updateLastBackupAtDoc,
  updateLearnedCategoriesDoc,
  updateLearnedPotsDoc,
  updateSettingsAfterCategoryRenameDoc,
} from './firebase/settings';
import {
  createRecurringBillDoc,
  deleteRecurringBillDoc,
  generateRecurringId,
  markRecurringBillLoggedDoc,
  markRecurringBillSkippedDoc,
  renameCategoryAcrossRecurringBills,
  restoreRecurringBillLastLoggedDoc,
  setRecurringBillActiveDoc,
  subscribeRecurringBills,
  updateRecurringBillDoc,
  type RecurringBillInput,
} from './firebase/recurring';
import {
  batchCreateExpenses,
  batchDeleteExpenses,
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
import { RepeatDayModal } from './components/RepeatDayModal';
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
  | {
      kind: 'logged-recurring';
      expenseId: string;
      billId: string;
      previousLastLoggedCycle: string | undefined;
      message: string;
    }
  | { kind: 'repeated'; expenseIds: string[]; message: string }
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
  const [hasPendingRecurringWrites, setHasPendingRecurringWrites] = useState<boolean>(false);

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

  // Recurring monthly bills (users/{uid}/recurring/{id})
  const [recurringBills, setRecurringBills] = useState<RecurringBill[]>([]);
  const [loadingRecurring, setLoadingRecurring] = useState<boolean>(false);
  const [recurringError, setRecurringError] = useState<string | null>(null);
  const [recurringRetryTick, setRecurringRetryTick] = useState<number>(0);

  // In-memory cache for expenses dated between earliestAnchorDate and currentCycle.startDate - 1
  const [preCycleExpensesCache, setPreCycleExpensesCache] = useState<Record<string, Expense[]>>({});

  // One-time bounded cache of prior expenses in the last 90 days (zero extra DB reads per keystroke)
  const [recentHistoryCache, setRecentHistoryCache] = useState<Record<string, Expense[]>>({});

  // Optimistic local state overlays
  const [optimisticAdds, setOptimisticAdds] = useState<Record<string, Expense>>({});
  const [optimisticEdits, setOptimisticEdits] = useState<Record<string, Expense>>({});
  const [optimisticDeletes, setOptimisticDeletes] = useState<Record<string, true>>({});
  const [failedOps, setFailedOps] = useState<PendingOp[]>([]);
  const [inFlightCount, setInFlightCount] = useState<number>(0);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [olderCacheVersion, setOlderCacheVersion] = useState<number>(0);

  // Shared Edit modal, Manual Add sheet, Repeat Day sheet, HowCalculated sheet & Undo toast
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [manualAddState, setManualAddState] = useState<{
    initialItem: string;
    focusField: 'item' | 'amount';
  } | null>(null);
  const [repeatDayState, setRepeatDayState] = useState<{
    sourceDate: string;
    expenses: Expense[];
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

  /**
   * With Firestore persistent local cache enabled, write promises do not resolve
   * until the device reconnects even though the mutation is queued locally in
   * IndexedDB and reflected immediately in local snapshot listeners. When offline,
   * dispatch the write without hanging modal Save/Add buttons, while keeping full
   * await + inline error reporting when online.
   */
  const commitWrite = useCallback(
    async (
      writePromise: Promise<unknown>,
      options?: { onRollback?: () => void; markSaved?: boolean }
    ): Promise<void> => {
      const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
      if (offlineNow) {
        setSyncStatus('offline-pending');
        setSyncError(null);
        void writePromise
          .then(() => {
            if (options?.markSaved !== false) {
              markSavedBriefly();
            }
          })
          .catch((error) => {
            options?.onRollback?.();
            const friendly = getFriendlyFirestoreMessage(error);
            setSyncStatus('error');
            setSyncError(friendly);
          });
        return;
      }

      try {
        await writePromise;
        if (options?.markSaved !== false) {
          markSavedBriefly();
        }
      } catch (error) {
        options?.onRollback?.();
        throw new Error(getFriendlyFirestoreMessage(error));
      }
    },
    [markSavedBriefly]
  );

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
      setRecurringBills([]);
      setLoadingRecurring(false);
      setRecurringError(null);
      setPreCycleExpensesCache({});
      setRecentHistoryCache({});
      setOptimisticAdds({});
      setOptimisticEdits({});
      setOptimisticDeletes({});
      setFailedOps([]);
      setInFlightCount(0);
      setHasPendingExpenseWrites(false);
      setHasPendingPotWrites(false);
      setHasPendingMovementWrites(false);
      setHasPendingRecurringWrites(false);
      setSyncStatus('idle');
      setSyncError(null);
      setEditingExpense(null);
      setManualAddState(null);
      setRepeatDayState(null);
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

  // Live listener on user's recurring bills (bounded to MAX_RECURRING_BILLS)
  useEffect(() => {
    if (!user) return;
    setLoadingRecurring(true);
    setRecurringError(null);

    const unsubscribe = subscribeRecurringBills(
      user.uid,
      (liveBills) => {
        setRecurringBills(liveBills);
        setLoadingRecurring(false);
        setRecurringError(null);
      },
      (error) => {
        setLoadingRecurring(false);
        setRecurringError(getFriendlyFirestoreMessage(error));
      },
      (meta) => {
        setHasPendingRecurringWrites(meta.hasPendingWrites);
      }
    );

    return unsubscribe;
  }, [user, recurringRetryTick]);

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

  // Bounded 90-day pre-cycle window for in-memory smart suggestions & 30-day auto favorites (fetched once, zero per-keystroke reads)
  const history90dGapRange = useMemo(() => {
    const startDate = subtractDaysIso(todayDate, SMART_SUGGESTION_WINDOW_DAYS - 1);
    if (startDate >= currentCycle.startDate) return null;
    const endDate = getPreviousIsoDate(currentCycle.startDate);
    if (!endDate || endDate < startDate) return null;
    return {
      key: `${startDate}_${endDate}`,
      startDate,
      endDate,
    };
  }, [todayDate, currentCycle.startDate]);

  useEffect(() => {
    if (!user || !history90dGapRange) return;
    if (recentHistoryCache[history90dGapRange.key] !== undefined) return;

    let cancelled = false;
    void fetchExpensesForRange(
      user.uid,
      history90dGapRange.startDate,
      history90dGapRange.endDate
    )
      .then((items) => {
        if (!cancelled) {
          setRecentHistoryCache((prev) => ({ ...prev, [history90dGapRange.key]: items }));
        }
      })
      .catch(() => {
        // Non-blocking: live cycle expenses still power suggestions without surfacing spurious errors
      });

    return () => {
      cancelled = true;
    };
  }, [user, history90dGapRange, recentHistoryCache]);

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
              setOptimisticAdds((prev) => {
                if (!prev[op.expense.id]) return prev;
                const next = { ...prev };
                delete next[op.expense.id];
                return next;
              });
              setPreCycleExpensesCache({});
              setRecentHistoryCache({});
              setOlderCacheVersion((v) => v + 1);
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
            setRecentHistoryCache({});
            setOlderCacheVersion((v) => v + 1);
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
            setRecentHistoryCache({});
            setOlderCacheVersion((v) => v + 1);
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

  // Combined in-memory 90-day expense pool (current live cycle + one-time cached prior days)
  const expensesLast90Days = useMemo(() => {
    const byId = new Map<string, Expense>();
    if (history90dGapRange) {
      const priorBase = recentHistoryCache[history90dGapRange.key] ?? [];
      const mergedPrior = applyOptimisticForRange(priorBase, {
        startDate: history90dGapRange.startDate,
        endDate: history90dGapRange.endDate,
      });
      for (const item of mergedPrior) {
        byId.set(item.id, item);
      }
    }
    for (const item of mergedCycleExpenses) {
      byId.set(item.id, item);
    }
    return Array.from(byId.values());
  }, [history90dGapRange, recentHistoryCache, applyOptimisticForRange, mergedCycleExpenses]);

  const historyStats90d = useMemo(
    () => buildHistoryItemStats(expensesLast90Days, todayDate, SMART_SUGGESTION_WINDOW_DAYS),
    [expensesLast90Days, todayDate]
  );

  const historyStats30d = useMemo(
    () => buildHistoryItemStats(expensesLast90Days, todayDate, AUTO_FAVORITES_WINDOW_DAYS),
    [expensesLast90Days, todayDate]
  );

  const autoFavoritesState = useMemo(
    () =>
      computeAutoFavorites({
        stats30d: historyStats30d,
        pinnedFavorites: settings.favorites,
        hiddenKeys: settings.hiddenAutoFavorites,
        autoFavoritesEnabled: settings.autoFavoritesEnabled,
      }),
    [
      historyStats30d,
      settings.favorites,
      settings.hiddenAutoFavorites,
      settings.autoFavoritesEnabled,
    ]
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

  const activePotIdSet = useMemo(() => new Set(activePots.map((pot) => pot.id)), [activePots]);

  const resolveActiveNonDefaultPotId = useCallback(
    (candidatePotId?: string): string | undefined => {
      if (!candidatePotId) return undefined;
      if (!activePotIdSet.has(candidatePotId)) return undefined;
      if (candidatePotId === moneyOverview.defaultPotId) return undefined;
      return candidatePotId;
    },
    [activePotIdSet, moneyOverview.defaultPotId]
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

  const spendingPace = useMemo(
    () =>
      calculateSpendingPace({
        expenses: expensesLast90Days,
        cycle: currentCycle,
        todayDate,
        spentCyclePaise: cycleSpentPaise,
        monthlyBudgetPaise: settings.monthlyBudgetPaise,
        daysLeft: budgetMetrics.daysLeft,
      }),
    [
      expensesLast90Days,
      currentCycle,
      todayDate,
      cycleSpentPaise,
      settings.monthlyBudgetPaise,
      budgetMetrics.daysLeft,
    ]
  );

  const categoryBudgetEval = useMemo(
    () =>
      evaluateCategoryBudgets({
        expenses: mergedCycleExpenses,
        categoryBudgets: settings.categoryBudgets,
      }),
    [mergedCycleExpenses, settings.categoryBudgets]
  );

  const recurringEval = useMemo(
    () =>
      evaluateRecurringBills({
        bills: recurringBills,
        cycle: currentCycle,
        todayDate,
      }),
    [recurringBills, currentCycle, todayDate]
  );

  const backupNudge = useMemo(
    () =>
      shouldShowBackupNudge({
        todayDate,
        lastBackupAt: settings.lastBackupAt,
        backupNudgeSnoozedUntil: settings.backupNudgeSnoozedUntil,
        hasExpenses: settingsLoaded && expensesLast90Days.length > 0,
      }),
    [
      todayDate,
      settings.lastBackupAt,
      settings.backupNudgeSnoozedUntil,
      settingsLoaded,
      expensesLast90Days.length,
    ]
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
    const key = normalizeItemKey(parsed.item);
    const learnedPotId = key ? settings.learnedPots[key] : undefined;
    createAndPersistExpense({
      date: selectedDate,
      item: parsed.item,
      amountPaise: parsed.amountPaise,
      amountNote: parsed.amountNote,
      category: parsed.category,
      potId: resolveActiveNonDefaultPotId(learnedPotId),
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
      potId: resolveActiveNonDefaultPotId(submission.potId),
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

  const handleSelectFavorite = (favorite: DisplayFavoriteChip) => {
    if (!user) return;
    const now = new Date().toISOString();
    const key = normalizeItemKey(favorite.label);
    const category = settings.learnedCategories[key] ?? favorite.category;
    const potId = resolveActiveNonDefaultPotId(
      (key ? settings.learnedPots[key] : undefined) ?? favorite.potId
    );
    const id = generateExpenseId(user.uid);

    const newExpense: Expense = {
      id,
      date: selectedDate,
      item: favorite.label,
      amountPaise: favorite.defaultAmountPaise,
      category,
      potId,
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

  const handleOpenRepeatDay = (sourceDate: string, expenses: Expense[]) => {
    if (expenses.length === 0) return;
    setRepeatDayState({ sourceDate, expenses });
  };

  const handleConfirmRepeatDay = async (
    targetDate: string,
    selectedExpenses: Expense[]
  ): Promise<void> => {
    if (!user || selectedExpenses.length === 0) return;

    const nowMs = Date.now();
    const createdExpenses: Expense[] = selectedExpenses.map((source, index) => {
      const id = generateExpenseId(user.uid);
      const ts = new Date(nowMs + index).toISOString();
      return {
        id,
        date: targetDate,
        item: source.item,
        amountPaise: source.amountPaise,
        amountNote: source.amountNote,
        note: source.note,
        category: source.category,
        potId: resolveActiveNonDefaultPotId(source.potId),
        createdAt: ts,
        updatedAt: ts,
      };
    });

    const createdIds = createdExpenses.map((expense) => expense.id);
    const totalPaise = createdExpenses.reduce((sum, expense) => sum + expense.amountPaise, 0);

    setOptimisticAdds((prev) => {
      const next = { ...prev };
      for (const expense of createdExpenses) {
        next[expense.id] = expense;
      }
      return next;
    });

    if (activeTab === 'today' && targetDate !== selectedDate) {
      setSelectedDate(targetDate);
    }

    const rollbackRepeat = () => {
      setOptimisticAdds((prev) => {
        const next = { ...prev };
        for (const id of createdIds) {
          delete next[id];
        }
        return next;
      });
    };

    const finalizeOutOfCycle = () => {
      if (!isDateInRange(targetDate, currentCycle.startDate, currentCycle.endDate)) {
        setOutOfCycleExpenses((prev) => {
          const existing = prev[targetDate] ?? [];
          const idSet = new Set(createdIds);
          const deduped = existing.filter((e) => !idSet.has(e.id));
          return {
            ...prev,
            [targetDate]: sortExpensesNewestFirst([...createdExpenses, ...deduped]),
          };
        });
        setPreCycleExpensesCache({});
        setRecentHistoryCache({});
        setOlderCacheVersion((v) => v + 1);
      }
    };

    const writePromise = batchCreateExpenses(
      user.uid,
      createdExpenses.map((expense) => ({
        id: expense.id,
        date: expense.date,
        item: expense.item,
        amountPaise: expense.amountPaise,
        amountNote: expense.amountNote,
        note: expense.note,
        category: expense.category,
        potId: expense.potId,
      }))
    );

    const offlineNow = typeof navigator !== 'undefined' && !navigator.onLine;
    setInFlightCount((c) => c + 1);
    setSyncStatus(offlineNow ? 'offline-pending' : 'saving');
    setSyncError(null);

    if (offlineNow) {
      finalizeOutOfCycle();
      showUndoToast({
        kind: 'repeated',
        expenseIds: createdIds,
        message: `Added ${createdExpenses.length} ${createdExpenses.length === 1 ? 'expense' : 'expenses'} · ${formatInr(totalPaise)}`,
      });
      void writePromise
        .then(() => {
          markSavedBriefly();
        })
        .catch((error) => {
          rollbackRepeat();
          const friendly = getFriendlyFirestoreMessage(error);
          setSyncStatus('error');
          setSyncError(friendly);
        })
        .finally(() => {
          setInFlightCount((prevCount) => Math.max(0, prevCount - 1));
        });
      return;
    }

    try {
      await writePromise;
      finalizeOutOfCycle();
      markSavedBriefly();
      showUndoToast({
        kind: 'repeated',
        expenseIds: createdIds,
        message: `Added ${createdExpenses.length} ${createdExpenses.length === 1 ? 'expense' : 'expenses'} · ${formatInr(totalPaise)}`,
      });
    } catch (error) {
      rollbackRepeat();
      const friendly = getFriendlyFirestoreMessage(error);
      setSyncStatus('error');
      setSyncError(friendly);
      throw new Error(friendly);
    } finally {
      setInFlightCount((prevCount) => Math.max(0, prevCount - 1));
    }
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
    } else if (currentToast.kind === 'logged-recurring') {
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
      setRecurringBills((prev) =>
        prev.map((bill) =>
          bill.id === currentToast.billId
            ? { ...bill, lastLoggedCycle: currentToast.previousLastLoggedCycle }
            : bill
        )
      );
      void restoreRecurringBillLastLoggedDoc(
        user.uid,
        currentToast.billId,
        currentToast.previousLastLoggedCycle
      ).catch((error) => {
        setSyncStatus('error');
        setSyncError(getFriendlyFirestoreMessage(error));
      });
    } else if (currentToast.kind === 'repeated') {
      const targetIds = currentToast.expenseIds;
      const targetIdSet = new Set(targetIds);
      setOptimisticDeletes((prev) => {
        const next = { ...prev };
        for (const id of targetIds) next[id] = true;
        return next;
      });
      setOptimisticAdds((prev) => {
        const next = { ...prev };
        for (const id of targetIds) delete next[id];
        return next;
      });
      setOptimisticEdits((prev) => {
        const next = { ...prev };
        for (const id of targetIds) delete next[id];
        return next;
      });
      setOutOfCycleExpenses((prev) => {
        let changed = false;
        const next: Record<string, Expense[]> = {};
        for (const [dateKey, list] of Object.entries(prev)) {
          const filtered = list.filter((e) => !targetIdSet.has(e.id));
          if (filtered.length !== list.length) changed = true;
          next[dateKey] = filtered;
        }
        return changed ? next : prev;
      });
      setPreCycleExpensesCache({});
      setRecentHistoryCache({});

      setInFlightCount((c) => c + 1);
      setSyncStatus(
        typeof navigator !== 'undefined' && !navigator.onLine ? 'offline-pending' : 'saving'
      );
      void batchDeleteExpenses(user.uid, targetIds)
        .then(() => {
          markSavedBriefly();
        })
        .catch((error) => {
          setOptimisticDeletes((prev) => {
            const next = { ...prev };
            for (const id of targetIds) delete next[id];
            return next;
          });
          setSyncStatus('error');
          setSyncError(getFriendlyFirestoreMessage(error));
        })
        .finally(() => {
          setInFlightCount((prevCount) => Math.max(0, prevCount - 1));
        });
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
    await commitWrite(
      createPotsBatch(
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
      )
    );
  };

  const handleCreatePot = async (input: {
    name: string;
    kind: PotKind;
    spendable: boolean;
    anchorBalancePaise: number;
  }): Promise<void> => {
    if (!user) return;
    await commitWrite(
      createPotDoc(user.uid, {
        id: generatePotId(user.uid),
        name: input.name,
        kind: input.kind,
        spendable: input.spendable,
        anchorBalancePaise: input.anchorBalancePaise,
        anchorDate: todayDate,
        isDefault: pots.length === 0 ? true : undefined,
      })
    );
  };

  const handleReanchorPot = async (
    potId: string,
    newAnchorBalancePaise: number
  ): Promise<void> => {
    if (!user) return;
    await commitWrite(reanchorPotDoc(user.uid, potId, newAnchorBalancePaise, todayDate));
  };

  const handleEditPot = async (
    potId: string,
    patch: { name: string; kind: PotKind; spendable: boolean }
  ): Promise<void> => {
    if (!user) return;
    await commitWrite(editPotMetaDoc(user.uid, potId, patch));
  };

  const handleToggleArchivePot = async (potId: string, archived: boolean): Promise<void> => {
    if (!user) return;
    await commitWrite(setPotArchivedDoc(user.uid, potId, archived));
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
    await commitWrite(createMovementDoc(user.uid, movement), {
      onRollback: () => {
        setOptimisticMovementAdds((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      },
    });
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
    await commitWrite(updateBudgetAndCycleDoc(user.uid, monthlyBudgetPaise, cycleStartDay), {
      markSaved: false,
    });
  };

  const handleSkipFirstRunSetup = async (): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({ ...prev, setupCompleted: true }));
    await commitWrite(dismissFirstRunSetupDoc(user.uid), { markSaved: false });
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
    await commitWrite(updateCategoriesDoc(user.uid, nextCategories), { markSaved: false });
  };

  const handleRenameCategory = async (oldName: string, newName: string): Promise<void> => {
    if (!user) return;
    const nextCategories = settings.categories.map((c) =>
      c.name === oldName ? { ...c, name: newName } : c
    );
    const nextCategoryBudgets: CategoryBudgetMap = {};
    for (const [catName, limitPaise] of Object.entries(settings.categoryBudgets)) {
      nextCategoryBudgets[catName === oldName ? newName : catName] = limitPaise;
    }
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
      categoryBudgets: nextCategoryBudgets,
      favorites: nextFavorites,
      categoryRules: nextRules,
      learnedCategories: nextLearned,
    }));

    // Immediately reflect rename in loaded cycle expenses and recurring bills
    setCycleExpenses((prev) =>
      prev.map((item) => (item.category === oldName ? { ...item, category: newName } : item))
    );
    setRecurringBills((prev) =>
      prev.map((bill) => (bill.category === oldName ? { ...bill, category: newName } : bill))
    );
    setOlderCacheVersion((v) => v + 1);

    try {
      await Promise.all([
        updateSettingsAfterCategoryRenameDoc(user.uid, {
          categories: nextCategories,
          categoryBudgets: nextCategoryBudgets,
          favorites: nextFavorites,
          categoryRules: nextRules,
          learnedCategories: nextLearned,
        }),
        renameCategoryAcrossExpenses(user.uid, oldName, newName),
        renameCategoryAcrossRecurringBills(user.uid, oldName, newName),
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
    await commitWrite(updateCategoriesDoc(user.uid, nextCategories), { markSaved: false });
  };

  const handleSaveCategoryBudgets = async (
    nextCategoryBudgets: CategoryBudgetMap
  ): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({ ...prev, categoryBudgets: nextCategoryBudgets }));
    await commitWrite(updateCategoryBudgetsDoc(user.uid, nextCategoryBudgets));
  };

  // Recurring bills handlers (no background jobs; only logs on explicit user tap)
  const handleAddDueRecurringBill = async (evaluated: EvaluatedRecurringBill): Promise<void> => {
    if (!user) return;
    const { bill } = evaluated;
    const cycleKey = recurringEval.cycleKey;
    if (bill.lastLoggedCycle === cycleKey) return;

    const now = new Date().toISOString();
    const expenseId = generateExpenseId(user.uid);
    const resolvedPotId = resolveActiveNonDefaultPotId(bill.potId);
    const newExpense: Expense = {
      id: expenseId,
      date: todayDate,
      item: bill.name,
      amountPaise: bill.amountPaise,
      category: bill.category,
      potId: resolvedPotId,
      createdAt: now,
      updatedAt: now,
    };

    const previousLastLoggedCycle = bill.lastLoggedCycle;
    setOptimisticAdds((prev) => ({ ...prev, [expenseId]: newExpense }));
    setRecurringBills((prev) =>
      prev.map((item) => (item.id === bill.id ? { ...item, lastLoggedCycle: cycleKey } : item))
    );

    await commitWrite(
      Promise.all([
        createExpenseDoc(user.uid, newExpense),
        markRecurringBillLoggedDoc(user.uid, bill.id, cycleKey),
      ]),
      {
        onRollback: () => {
          setOptimisticAdds((prev) => {
            const next = { ...prev };
            delete next[expenseId];
            return next;
          });
          setRecurringBills((prev) =>
            prev.map((item) =>
              item.id === bill.id
                ? { ...item, lastLoggedCycle: previousLastLoggedCycle }
                : item
            )
          );
        },
      }
    );

    showUndoToast({
      kind: 'logged-recurring',
      expenseId,
      billId: bill.id,
      previousLastLoggedCycle,
      message: `Added ${bill.name} · ${formatInr(bill.amountPaise)}`,
    });
  };

  const handleSkipDueRecurringBill = async (evaluated: EvaluatedRecurringBill): Promise<void> => {
    if (!user) return;
    const { bill } = evaluated;
    const cycleKey = recurringEval.cycleKey;
    const previousLastSkipped = bill.lastSkippedCycle;
    setRecurringBills((prev) =>
      prev.map((item) => (item.id === bill.id ? { ...item, lastSkippedCycle: cycleKey } : item))
    );
    await commitWrite(markRecurringBillSkippedDoc(user.uid, bill.id, cycleKey), {
      onRollback: () => {
        setRecurringBills((prev) =>
          prev.map((item) =>
            item.id === bill.id ? { ...item, lastSkippedCycle: previousLastSkipped } : item
          )
        );
      },
    });
  };

  const handleCreateRecurringBill = async (input: RecurringBillInput): Promise<void> => {
    if (!user) return;
    const id = generateRecurringId(user.uid);
    await commitWrite(createRecurringBillDoc(user.uid, id, input));
  };

  const handleUpdateRecurringBill = async (
    id: string,
    input: RecurringBillInput
  ): Promise<void> => {
    if (!user) return;
    await commitWrite(updateRecurringBillDoc(user.uid, id, input));
  };

  const handleToggleRecurringBillActive = async (
    id: string,
    active: boolean
  ): Promise<void> => {
    if (!user) return;
    await commitWrite(setRecurringBillActiveDoc(user.uid, id, active));
  };

  const handleDeleteRecurringBill = async (id: string): Promise<void> => {
    if (!user) return;
    await commitWrite(deleteRecurringBillDoc(user.uid, id));
  };

  const handleRecordBackup = () => {
    if (!user) return;
    setSettings((prev) => ({ ...prev, lastBackupAt: todayDate }));
    void updateLastBackupAtDoc(user.uid, todayDate).catch(() => {
      // Non-blocking: download already succeeded
    });
  };

  const handleSnoozeBackupNudge = () => {
    if (!user) return;
    const snoozedUntil = addDaysIso(todayDate, BACKUP_NUDGE_SNOOZE_DAYS);
    setSettings((prev) => ({ ...prev, backupNudgeSnoozedUntil: snoozedUntil }));
    void updateBackupNudgeSnoozedUntilDoc(user.uid, snoozedUntil).catch(() => {
      // Non-blocking UI dismissal
    });
  };

  const handleOpenExportFromNudge = () => {
    setActiveTab('settings');
    window.setTimeout(() => {
      document
        .getElementById('settings-data-section')
        ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleSaveFavorites = async (nextFavorites: FavoriteItem[]): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({ ...prev, favorites: nextFavorites }));
    await commitWrite(updateFavoritesDoc(user.uid, nextFavorites), { markSaved: false });
  };

  const handleToggleAutoFavorites = async (enabled: boolean): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({ ...prev, autoFavoritesEnabled: enabled }));
    await commitWrite(updateAutoFavoritesEnabledDoc(user.uid, enabled), { markSaved: false });
  };

  const handlePinAutoFavorite = async (candidate: DisplayFavoriteChip): Promise<void> => {
    if (!user) return;
    const key = normalizeItemKey(candidate.label);
    if (settings.favorites.some((fav) => normalizeItemKey(fav.label) === key)) {
      return;
    }
    const pinned: FavoriteItem = {
      id: `fav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: candidate.label,
      defaultAmountPaise: candidate.defaultAmountPaise,
      category: candidate.category,
    };
    const nextFavorites = [...settings.favorites, pinned];
    const nextHidden = settings.hiddenAutoFavorites.filter((k) => k !== key);
    const hiddenChanged = nextHidden.length !== settings.hiddenAutoFavorites.length;

    setSettings((prev) => ({
      ...prev,
      favorites: nextFavorites,
      hiddenAutoFavorites: nextHidden,
    }));
    await commitWrite(
      hiddenChanged
        ? updateFavoritesAndHiddenDoc(user.uid, nextFavorites, nextHidden)
        : updateFavoritesDoc(user.uid, nextFavorites),
      { markSaved: false }
    );
  };

  const handleHideAutoFavorite = async (itemKey: string): Promise<void> => {
    if (!user) return;
    const cleanKey = normalizeItemKey(itemKey);
    if (!cleanKey || settings.hiddenAutoFavorites.includes(cleanKey)) return;
    const nextHidden = [...settings.hiddenAutoFavorites, cleanKey];
    setSettings((prev) => ({ ...prev, hiddenAutoFavorites: nextHidden }));
    await commitWrite(updateHiddenAutoFavoritesDoc(user.uid, nextHidden), { markSaved: false });
  };

  const handleUnhideAutoFavorite = async (itemKey: string): Promise<void> => {
    if (!user) return;
    const cleanKey = normalizeItemKey(itemKey);
    const nextHidden = settings.hiddenAutoFavorites.filter((k) => k !== cleanKey);
    setSettings((prev) => ({ ...prev, hiddenAutoFavorites: nextHidden }));
    await commitWrite(updateHiddenAutoFavoritesDoc(user.uid, nextHidden), { markSaved: false });
  };

  const handleRestoreSettings = async (restored: KharchaBackupSettings): Promise<void> => {
    if (!user) return;
    setSettings((prev) => ({
      uid: user.uid,
      ...restored,
      categoryBudgets: prev.categoryBudgets,
      autoFavoritesEnabled: prev.autoFavoritesEnabled,
      hiddenAutoFavorites: prev.hiddenAutoFavorites,
      learnedPots: prev.learnedPots,
      lastBackupAt: prev.lastBackupAt,
      backupNudgeSnoozedUntil: prev.backupNudgeSnoozedUntil,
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
    setRecentHistoryCache({});
    setOptimisticAdds({});
    setOptimisticEdits({});
    setOptimisticDeletes({});
    setOlderCacheVersion((v) => v + 1);
  }, []);

  const hasPendingOfflineWrites =
    hasPendingExpenseWrites ||
    hasPendingPotWrites ||
    hasPendingMovementWrites ||
    hasPendingRecurringWrites;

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
    editingExpense || manualAddState || repeatDayState || showHowCalculated || showFirstRunSetup
  );

  useSheetBackNavigation(hasAnyOpenSheet, () => {
    if (editingExpense) {
      setEditingExpense(null);
    } else if (manualAddState) {
      setManualAddState(null);
    } else if (repeatDayState) {
      setRepeatDayState(null);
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
          spendingPace={spendingPace}
          categoryAlertChips={categoryBudgetEval.alertChips}
          dueRecurringBills={recurringEval.dueBills}
          backupNudge={backupNudge}
          expensesForDate={expensesForSelectedDate}
          loadingExpenses={selectedDateInCurrentCycle ? loadingCycle : loadingOutOfCycle}
          favorites={autoFavoritesState.mergedChips}
          historyStats90d={historyStats90d}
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
          onRepeatDay={handleOpenRepeatDay}
          onAddDueRecurringBill={handleAddDueRecurringBill}
          onSkipDueRecurringBill={handleSkipDueRecurringBill}
          onOpenSettings={() => setActiveTab('settings')}
          onOpenSummary={() => setActiveTab('summary')}
          onOpenExport={handleOpenExportFromNudge}
          onSnoozeBackupNudge={handleSnoozeBackupNudge}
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
          cacheVersion={olderCacheVersion}
          availableCategories={allCategoryNames}
          applyOptimisticForRange={applyOptimisticForRange}
          onEditExpense={setEditingExpense}
          onRepeatDay={handleOpenRepeatDay}
        />
      )}

      {activeTab === 'summary' && (
        <SummaryPage
          uid={user.uid}
          todayDate={todayDate}
          monthlyBudgetPaise={settings.monthlyBudgetPaise}
          categoryBudgets={settings.categoryBudgets}
          currentCycle={currentCycle}
          currentCycleExpenses={mergedCycleExpenses}
          loadingCurrentCycle={loadingCycle}
          currentCycleError={cycleError}
          onRetryCurrentCycle={() => setCycleRetryTick((t) => t + 1)}
          cacheVersion={olderCacheVersion}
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
          autoFavoriteCandidates={autoFavoritesState.autoCandidates}
          moneyOverview={moneyOverview}
          activePots={activePots}
          potNameById={potNameById}
          recurringBills={recurringBills}
          recurringEvaluatedById={recurringEval.byId}
          loadingRecurring={loadingRecurring}
          recurringError={recurringError}
          onRetryRecurring={() => setRecurringRetryTick((t) => t + 1)}
          onCreateRecurringBill={handleCreateRecurringBill}
          onUpdateRecurringBill={handleUpdateRecurringBill}
          onToggleRecurringBillActive={handleToggleRecurringBillActive}
          onDeleteRecurringBill={handleDeleteRecurringBill}
          onOpenMoney={() => setActiveTab('money')}
          onSaveBudgetAndCycle={handleSaveBudgetAndCycle}
          onAddCategory={handleAddCategory}
          onRenameCategory={handleRenameCategory}
          onToggleCategoryHidden={handleToggleCategoryHidden}
          onSaveCategoryBudgets={handleSaveCategoryBudgets}
          onSaveFavorites={handleSaveFavorites}
          onToggleAutoFavorites={handleToggleAutoFavorites}
          onPinAutoFavorite={handlePinAutoFavorite}
          onHideAutoFavorite={handleHideAutoFavorite}
          onUnhideAutoFavorite={handleUnhideAutoFavorite}
          onRestoreSettings={handleRestoreSettings}
          onBackupExported={handleRecordBackup}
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

      {repeatDayState && (
        <RepeatDayModal
          sourceDate={repeatDayState.sourceDate}
          expenses={repeatDayState.expenses}
          todayDate={todayDate}
          potNameById={potNameById}
          defaultPotId={moneyOverview.defaultPotId}
          onConfirmRepeat={handleConfirmRepeatDay}
          onClose={() => setRepeatDayState(null)}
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

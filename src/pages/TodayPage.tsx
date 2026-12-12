import type {
  CategoryRule,
  Expense,
  LearnedCategoryMap,
  SyncStatus,
} from '../types/models';
import type { BudgetCycleRange } from '../utils/dates';
import type { ParsedExpenseSuccess } from '../lib/parseExpense';
import type { CombinedBudgetAndMoneyMetrics } from '../lib/moneyPots';
import type { DisplayFavoriteChip, HistoryItemStat } from '../lib/historySuggestions';
import type {
  BackupNudgeStatus,
  CategoryBudgetStatus,
  EvaluatedRecurringBill,
  SpendingPaceEstimate,
} from '../lib/spendingInsights';
import { TodayHeader } from '../components/TodayHeader';
import { BudgetCard } from '../components/BudgetCard';
import { QuickAddBar } from '../components/QuickAddBar';
import { FavoriteChips } from '../components/FavoriteChips';
import { ExpenseList } from '../components/ExpenseList';
import { DueRecurringCard } from '../components/DueRecurringCard';
import { CategoryBudgetChips } from '../components/CategoryBudgetChips';
import { BackupNudgeBanner } from '../components/BackupNudgeBanner';

interface TodayPageProps {
  todayDate: string;
  selectedDate: string;
  currentCycle: BudgetCycleRange;
  budgetMetrics: CombinedBudgetAndMoneyMetrics;
  spendingPace: SpendingPaceEstimate;
  categoryAlertChips: CategoryBudgetStatus[];
  dueRecurringBills: EvaluatedRecurringBill[];
  backupNudge: BackupNudgeStatus;
  expensesForDate: Expense[];
  loadingExpenses: boolean;
  favorites: DisplayFavoriteChip[];
  historyStats90d: HistoryItemStat[];
  categoryRules: CategoryRule[];
  learnedCategories: LearnedCategoryMap;
  potNameById?: Map<string, string>;
  defaultPotId?: string | null;
  syncStatus: SyncStatus;
  syncError: string | null;
  onRetrySync: () => void;
  onDateChange: (date: string) => void;
  onAddExpense: (parsed: ParsedExpenseSuccess) => void;
  onOpenManualAdd: (options?: { initialItem?: string; focusField?: 'item' | 'amount' }) => void;
  onSelectFavorite: (favorite: DisplayFavoriteChip) => void;
  onEditExpense: (expense: Expense) => void;
  onDeleteExpense: (expense: Expense) => void;
  onRepeatDay: (sourceDate: string, expenses: Expense[]) => void;
  onAddDueRecurringBill: (evaluated: EvaluatedRecurringBill) => Promise<void>;
  onSkipDueRecurringBill: (evaluated: EvaluatedRecurringBill) => Promise<void>;
  onOpenSettings: () => void;
  onOpenSummary: () => void;
  onOpenExport: () => void;
  onSnoozeBackupNudge: () => void;
  onOpenMoney: () => void;
  onOpenHowCalculated: () => void;
}

export function TodayPage({
  todayDate,
  selectedDate,
  currentCycle,
  budgetMetrics,
  spendingPace,
  categoryAlertChips,
  dueRecurringBills,
  backupNudge,
  expensesForDate,
  loadingExpenses,
  favorites,
  historyStats90d,
  categoryRules,
  learnedCategories,
  potNameById,
  defaultPotId,
  syncStatus,
  syncError,
  onRetrySync,
  onDateChange,
  onAddExpense,
  onOpenManualAdd,
  onSelectFavorite,
  onEditExpense,
  onDeleteExpense,
  onRepeatDay,
  onAddDueRecurringBill,
  onSkipDueRecurringBill,
  onOpenSettings,
  onOpenSummary,
  onOpenExport,
  onSnoozeBackupNudge,
  onOpenMoney,
  onOpenHowCalculated,
}: TodayPageProps) {
  const totalPaise = expensesForDate.reduce((sum, expense) => sum + expense.amountPaise, 0);

  return (
    <div className="space-y-4">
      {backupNudge.show && (
        <BackupNudgeBanner
          daysSinceBackup={backupNudge.daysSinceBackup}
          onOpenExport={onOpenExport}
          onSnooze={onSnoozeBackupNudge}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start">
        {/* Left column on laptop; top stack on phone */}
        <div className="lg:col-span-5 space-y-4 lg:space-y-5">
          <TodayHeader
            selectedDate={selectedDate}
            todayDate={todayDate}
            totalPaise={totalPaise}
            entryCount={expensesForDate.length}
            syncStatus={syncStatus}
            syncError={syncError}
            onRetrySync={onRetrySync}
          />

          <BudgetCard
            cycle={currentCycle}
            metrics={budgetMetrics}
            spendingPace={spendingPace}
            onOpenSettings={onOpenSettings}
            onOpenMoney={onOpenMoney}
            onOpenHowCalculated={onOpenHowCalculated}
          />

          <CategoryBudgetChips
            alertChips={categoryAlertChips}
            onOpenSummary={onOpenSummary}
          />

          <DueRecurringCard
            dueBills={dueRecurringBills}
            todayDate={todayDate}
            potNameById={potNameById}
            defaultPotId={defaultPotId}
            onAddBill={onAddDueRecurringBill}
            onSkipBill={onSkipDueRecurringBill}
          />

          <QuickAddBar
            todayDate={todayDate}
            selectedDate={selectedDate}
            categoryRules={categoryRules}
            learnedCategories={learnedCategories}
            historyStats90d={historyStats90d}
            onDateChange={onDateChange}
            onAddExpense={onAddExpense}
            onOpenManualAdd={onOpenManualAdd}
          />

          <FavoriteChips
            favorites={favorites}
            onSelectFavorite={onSelectFavorite}
          />
        </div>

        {/* Right column on laptop; bottom list on phone */}
        <div className="lg:col-span-7">
          {loadingExpenses && expensesForDate.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
              <div className="h-4 w-32 rounded bg-slate-200 dark:bg-slate-800 animate-pulse" />
              <div className="h-12 w-full rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
              <div className="h-12 w-full rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
            </div>
          ) : (
            <ExpenseList
              expenses={expensesForDate}
              selectedDate={selectedDate}
              todayDate={todayDate}
              potNameById={potNameById}
              defaultPotId={defaultPotId}
              onEditExpense={onEditExpense}
              onDeleteExpense={onDeleteExpense}
              onRepeatDay={onRepeatDay}
              onResetToToday={() => onDateChange(todayDate)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

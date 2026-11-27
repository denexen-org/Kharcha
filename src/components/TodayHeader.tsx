import type { SyncStatus } from '../types/models';
import { formatDisplayDate } from '../utils/dates';
import { formatInr } from '../utils/money';
import { SyncStatusIndicator } from './SyncStatusIndicator';

interface TodayHeaderProps {
  selectedDate: string;
  todayDate: string;
  totalPaise: number;
  entryCount: number;
  syncStatus: SyncStatus;
  syncError: string | null;
  onRetrySync: () => void;
}

export function TodayHeader({
  selectedDate,
  todayDate,
  totalPaise,
  entryCount,
  syncStatus,
  syncError,
  onRetrySync,
}: TodayHeaderProps) {
  const isToday = selectedDate === todayDate;
  const formattedDate = formatDisplayDate(selectedDate);

  return (
    <section
      aria-label="Daily spending summary"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400">
            {isToday ? `Today · ${formattedDate}` : formattedDate}
          </p>
          <p className="mt-2 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-400">
            {isToday ? 'Spent today' : 'Spent on this day'}
          </p>
          <h1
            data-testid="spent-today-total"
            className="mt-0.5 text-3xl sm:text-4xl font-bold tracking-tight tabular-nums text-slate-900 dark:text-slate-50"
          >
            {formatInr(totalPaise)}
          </h1>
        </div>

        <div className="text-right shrink-0 pt-0.5 flex flex-col items-end gap-1">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums">
            {entryCount} {entryCount === 1 ? 'entry' : 'entries'}
          </span>
          {syncStatus !== 'error' && (
            <SyncStatusIndicator status={syncStatus} />
          )}
        </div>
      </div>

      {syncStatus === 'error' && (
        <SyncStatusIndicator
          status="error"
          errorMessage={syncError}
          onRetry={onRetrySync}
        />
      )}
    </section>
  );
}

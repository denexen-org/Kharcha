import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  DatabaseBackup,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import type { Expense, UserSettings } from '../../types/models';
import {
  buildRecentBudgetCycles,
  getBudgetCycleKey,
  type BudgetCycleRange,
} from '../../utils/dates';
import { formatInr } from '../../utils/money';
import {
  buildBackupPayload,
  buildExpensesCsv,
  parseBackupJson,
  triggerFileDownload,
  type KharchaBackupSettings,
  type KharchaBackupV1,
  type ParseBackupResult,
} from '../../lib/dataPortability';
import { partitionDuplicateEntries } from '../../lib/notesImport';
import {
  batchCreateExpenses,
  batchDeleteExpenses,
  fetchAllExpenses,
  fetchExpensesForRange,
} from '../../firebase/expenses';
import { getFriendlyFirestoreMessage } from '../../firebase/errors';

interface DataManagementSectionProps {
  uid: string;
  todayDate: string;
  settings: UserSettings;
  currentCycle: BudgetCycleRange;
  currentCycleExpenses: Expense[];
  onRestoreSettings: (settings: KharchaBackupSettings) => Promise<void>;
  onBackupExported: () => void;
  onDataMutated: () => void;
}

type RestoreMode = 'merge' | 'replace';

export function DataManagementSection({
  uid,
  todayDate,
  settings,
  currentCycle,
  currentCycleExpenses,
  onRestoreSettings,
  onBackupExported,
  onDataMutated,
}: DataManagementSectionProps) {
  const cycleOptions = useMemo(() => buildRecentBudgetCycles(currentCycle, 18), [currentCycle]);
  const currentCycleKey = getBudgetCycleKey(currentCycle);

  const [exportScope, setExportScope] = useState<string>(currentCycleKey);
  const [exportingCsv, setExportingCsv] = useState(false);
  const [backingUp, setBackingUp] = useState(false);

  useEffect(() => {
    setExportScope((prev) => (prev === 'all' ? 'all' : currentCycleKey));
  }, [uid, currentCycleKey]);

  const [pendingRestore, setPendingRestore] = useState<{
    filename: string;
    parsed: Extract<ParseBackupResult, { ok: true }>;
  } | null>(null);
  const [restoreMode, setRestoreMode] = useState<RestoreMode>('merge');
  const [restoring, setRestoring] = useState(false);

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportCsv = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setExportingCsv(true);

    try {
      let expenses: Expense[];
      let fileSuffix: string;

      if (exportScope === 'all') {
        expenses = await fetchAllExpenses(uid);
        fileSuffix = `all-${todayDate}`;
      } else if (exportScope === currentCycleKey) {
        expenses = currentCycleExpenses;
        fileSuffix = `${currentCycle.startDate}-to-${currentCycle.endDate}`;
      } else {
        const chosen = cycleOptions.find((c) => getBudgetCycleKey(c) === exportScope) ?? currentCycle;
        expenses = await fetchExpensesForRange(uid, chosen.startDate, chosen.endDate);
        fileSuffix = `${chosen.startDate}-to-${chosen.endDate}`;
      }

      const csvContent = buildExpensesCsv(expenses);
      triggerFileDownload(
        `kharcha-expenses-${fileSuffix}.csv`,
        csvContent,
        'text/csv;charset=utf-8;'
      );
      onBackupExported();
      setStatusMessage(
        `Exported ${expenses.length} ${expenses.length === 1 ? 'expense' : 'expenses'} to CSV.`
      );
    } catch (error) {
      setErrorMessage(getFriendlyFirestoreMessage(error));
    } finally {
      setExportingCsv(false);
    }
  };

  const handleBackupJson = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setBackingUp(true);

    try {
      const allExpenses = await fetchAllExpenses(uid);
      const payload = buildBackupPayload(settings, allExpenses);
      const jsonText = JSON.stringify(payload, null, 2);
      triggerFileDownload(
        `kharcha-backup-${todayDate}.json`,
        jsonText,
        'application/json;charset=utf-8;'
      );
      onBackupExported();
      setStatusMessage(
        `Backed up ${allExpenses.length} ${allExpenses.length === 1 ? 'expense' : 'expenses'} and all settings.`
      );
    } catch (error) {
      setErrorMessage(getFriendlyFirestoreMessage(error));
    } finally {
      setBackingUp(false);
    }
  };

  const handleBackupFileSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const text = await file.text();
      const result = parseBackupJson(text, todayDate);
      if (!result.ok) {
        setPendingRestore(null);
        setErrorMessage(result.error);
        return;
      }
      setPendingRestore({ filename: file.name, parsed: result });
      setRestoreMode('merge');
    } catch {
      setErrorMessage('Could not read the selected backup file.');
    }
  };

  const handleConfirmRestore = async (backup: KharchaBackupV1) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setRestoring(true);

    try {
      const existingExpenses = await fetchAllExpenses(uid);

      if (restoreMode === 'replace' && existingExpenses.length > 0) {
        await batchDeleteExpenses(
          uid,
          existingExpenses.map((e) => e.id)
        );
      }

      await onRestoreSettings(backup.settings);

      let toCreate = backup.expenses;
      let duplicateCount = 0;

      if (restoreMode === 'merge') {
        const partitioned = partitionDuplicateEntries(backup.expenses, existingExpenses);
        toCreate = partitioned.unique;
        duplicateCount = partitioned.duplicateCount;
      }

      const createdCount = await batchCreateExpenses(
        uid,
        toCreate.map((exp) => ({
          id: restoreMode === 'replace' ? exp.id : undefined,
          date: exp.date,
          item: exp.item,
          amountPaise: exp.amountPaise,
          amountNote: exp.amountNote,
          note: exp.note,
          category: exp.category,
          potId: exp.potId,
        }))
      );

      onDataMutated();
      setPendingRestore(null);

      if (restoreMode === 'replace') {
        setStatusMessage(
          `Restored settings and ${createdCount} ${createdCount === 1 ? 'expense' : 'expenses'} from backup.`
        );
      } else {
        const dupText =
          duplicateCount > 0
            ? ` (${duplicateCount} ${duplicateCount === 1 ? 'duplicate' : 'duplicates'} skipped)`
            : '';
        setStatusMessage(
          `Restored settings and imported ${createdCount} ${createdCount === 1 ? 'expense' : 'expenses'}${dupText}.`
        );
      }
    } catch (error) {
      setErrorMessage(getFriendlyFirestoreMessage(error));
    } finally {
      setRestoring(false);
    }
  };

  return (
    <section
      id="settings-data-section"
      aria-label="Data export and backup"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5 scroll-mt-20"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Data
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Export spreadsheets for Google Sheets, download a complete JSON backup, or restore from a backup file.
          </p>
        </div>
        {settings.lastBackupAt && (
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
            Last export: {settings.lastBackupAt}
          </span>
        )}
      </div>

      {/* Export CSV */}
      <div className="space-y-2.5">
        <label
          htmlFor="settings-csv-scope"
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          Export CSV (date, item, category, amount in ₹)
        </label>
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            id="settings-csv-scope"
            value={exportScope}
            onChange={(event) => setExportScope(event.target.value)}
            className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
          >
            <option value="all" className="bg-white dark:bg-slate-900">
              All data (every expense)
            </option>
            {cycleOptions.map((cycle, index) => {
              const key = getBudgetCycleKey(cycle);
              return (
                <option
                  key={key}
                  value={key}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {index === 0 ? `${cycle.label} (Current cycle)` : cycle.label}
                </option>
              );
            })}
          </select>

          <button
            type="button"
            disabled={exportingCsv}
            onClick={() => void handleExportCsv()}
            className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-teal-600 dark:hover:border-teal-400 disabled:opacity-60 text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            {exportingCsv ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            )}
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Backup & Restore buttons */}
      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <button
            type="button"
            disabled={backingUp}
            onClick={() => void handleBackupJson()}
            className="flex-1 min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            {backingUp ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Backup everything (JSON)</span>
          </button>

          <button
            type="button"
            disabled={restoring}
            onClick={() => fileInputRef.current?.click()}
            className="flex-1 min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:border-teal-600 dark:hover:border-teal-400 disabled:opacity-60 text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <Upload className="w-4 h-4 text-teal-700 dark:text-teal-400" aria-hidden="true" />
            <span>Restore from backup</span>
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleBackupFileSelected(e)}
            className="sr-only"
            aria-label="Choose Kharcha JSON backup file"
          />
        </div>

        {/* Restore Preview & Explicit Confirmation (never overwrites silently) */}
        {pendingRestore && (
          <div
            role="region"
            aria-label="Restore backup preview"
            data-testid="restore-preview-card"
            className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-3.5"
          >
            <div className="flex items-start gap-2.5">
              <DatabaseBackup
                className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-50">
                  Preview backup before restoring
                </h3>
                <p className="text-xs text-slate-700 dark:text-slate-300 break-all">
                  File: <span className="font-medium">{pendingRestore.filename}</span>
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div>
                <p className="text-slate-500 dark:text-slate-400">Expenses</p>
                <p className="font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {pendingRestore.parsed.backup.expenses.length}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Total amount</p>
                <p className="font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {formatInr(pendingRestore.parsed.totalPaise)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Budget</p>
                <p className="font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  {formatInr(pendingRestore.parsed.backup.settings.monthlyBudgetPaise)}
                </p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400">Cycle start</p>
                <p className="font-bold tabular-nums text-slate-900 dark:text-slate-50">
                  Day {pendingRestore.parsed.backup.settings.cycleStartDay}
                </p>
              </div>
            </div>

            {pendingRestore.parsed.earliestDate && pendingRestore.parsed.latestDate && (
              <p className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                Date range: {pendingRestore.parsed.earliestDate} to {pendingRestore.parsed.latestDate}
                {' · '}
                {pendingRestore.parsed.backup.settings.categories.length} categories
                {' · '}
                {pendingRestore.parsed.backup.settings.favorites.length} favorites
              </p>
            )}

            {pendingRestore.parsed.skippedInvalidExpenses > 0 && (
              <p className="text-xs text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {pendingRestore.parsed.skippedInvalidExpenses} invalid entries in the file will be ignored.
                </span>
              </p>
            )}

            {pendingRestore.parsed.futureDateCount > 0 && (
              <p
                role="status"
                className="text-xs text-amber-900 dark:text-amber-200 flex items-center gap-1.5"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>
                  Heads up: {pendingRestore.parsed.futureDateCount}{' '}
                  {pendingRestore.parsed.futureDateCount === 1 ? 'entry has a date' : 'entries have dates'} more than 1 day in the future.
                </span>
              </p>
            )}

            <fieldset className="space-y-2 pt-1">
              <legend className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                How should this backup be restored?
              </legend>
              <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer min-h-[44px] py-2">
                <input
                  type="radio"
                  name="restore-mode"
                  value="merge"
                  checked={restoreMode === 'merge'}
                  onChange={() => setRestoreMode('merge')}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <span className="font-semibold">Merge safely:</span> restore settings and add backup expenses while skipping duplicates.
                </span>
              </label>
              <label className="flex items-start gap-2.5 text-xs text-slate-800 dark:text-slate-200 cursor-pointer min-h-[44px] py-2">
                <input
                  type="radio"
                  name="restore-mode"
                  value="replace"
                  checked={restoreMode === 'replace'}
                  onChange={() => setRestoreMode('replace')}
                  className="mt-0.5 accent-teal-700"
                />
                <span>
                  <span className="font-semibold">Replace all data:</span> remove existing expenses in this account and recreate the exact backup snapshot.
                </span>
              </label>
            </fieldset>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={restoring}
                onClick={() => void handleConfirmRestore(pendingRestore.parsed.backup)}
                className="min-h-[44px] px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap"
              >
                {restoring && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
                <span>{restoring ? 'Restoring…' : 'Confirm restore'}</span>
              </button>
              <button
                type="button"
                disabled={restoring}
                onClick={() => setPendingRestore(null)}
                className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-sm font-medium whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-teal-900 dark:text-teal-200"
        >
          <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
          {errorMessage}
        </p>
      )}
    </section>
  );
}

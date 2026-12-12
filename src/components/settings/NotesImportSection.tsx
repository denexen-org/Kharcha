import { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ClipboardPaste,
  Loader2,
  Upload,
} from 'lucide-react';
import type { CategoryRule, LearnedCategoryMap } from '../../types/models';
import { getTodayIst } from '../../utils/dates';
import { formatInr } from '../../utils/money';
import {
  isDateMoreThanOneDayInFuture,
  keepInputVisibleOnMobile,
} from '../../lib/validation';
import {
  parseNotesText,
  partitionDuplicateEntries,
} from '../../lib/notesImport';
import { batchCreateExpenses, fetchAllExpenses } from '../../firebase/expenses';
import { getFriendlyFirestoreMessage } from '../../firebase/errors';

interface NotesImportSectionProps {
  uid: string;
  todayDate: string;
  categoryRules: CategoryRule[];
  learnedCategories: LearnedCategoryMap;
  onImportComplete: () => void;
}

const SAMPLE_NOTE_PLACEHOLDER = `9 November
1. Milk = 10.
2. Bun Kebab = 25
Total Spending = 45.`;

export function NotesImportSection({
  uid,
  todayDate,
  categoryRules,
  learnedCategories,
  onImportComplete,
}: NotesImportSectionProps) {
  const defaultYear = Number(todayDate.slice(0, 4)) || Number(getTodayIst().slice(0, 4));
  const yearOptions = useMemo(
    () => [defaultYear + 1, defaultYear, defaultYear - 1, defaultYear - 2, defaultYear - 3],
    [defaultYear]
  );

  const [selectedYear, setSelectedYear] = useState<number>(defaultYear);
  const [notesText, setNotesText] = useState<string>('');
  const [uncheckedIds, setUncheckedIds] = useState<Record<string, true>>({});
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const parsed = useMemo(
    () =>
      parseNotesText(notesText, {
        year: selectedYear,
        rules: categoryRules,
        learnedCategories,
      }),
    [notesText, selectedYear, categoryRules, learnedCategories]
  );

  const selectedRows = useMemo(
    () => parsed.rows.filter((row) => !uncheckedIds[row.rowId]),
    [parsed.rows, uncheckedIds]
  );

  const selectedTotalPaise = useMemo(
    () => selectedRows.reduce((sum, row) => sum + row.amountPaise, 0),
    [selectedRows]
  );

  const futureDateCount = useMemo(
    () => selectedRows.filter((row) => isDateMoreThanOneDayInFuture(row.date, todayDate)).length,
    [selectedRows, todayDate]
  );

  const allSelected = parsed.rows.length > 0 && selectedRows.length === parsed.rows.length;

  const handleToggleRow = (rowId: string) => {
    setUncheckedIds((prev) => {
      const next = { ...prev };
      if (next[rowId]) {
        delete next[rowId];
      } else {
        next[rowId] = true;
      }
      return next;
    });
  };

  const handleToggleAll = () => {
    if (allSelected) {
      const allOff: Record<string, true> = {};
      for (const row of parsed.rows) {
        allOff[row.rowId] = true;
      }
      setUncheckedIds(allOff);
    } else {
      setUncheckedIds({});
    }
  };

  const handleImport = async () => {
    if (selectedRows.length === 0) return;
    setImporting(true);
    setImportError(null);
    setImportResult(null);

    try {
      const existingExpenses = await fetchAllExpenses(uid);
      const { unique, duplicateCount } = partitionDuplicateEntries(
        selectedRows,
        existingExpenses
      );

      const importedCount = await batchCreateExpenses(
        uid,
        unique.map((row) => ({
          date: row.date,
          item: row.item,
          amountPaise: row.amountPaise,
          amountNote: row.amountNote,
          category: row.category,
        }))
      );

      onImportComplete();
      setNotesText('');
      setUncheckedIds({});

      const dupSummary =
        duplicateCount > 0
          ? ` (${duplicateCount} ${duplicateCount === 1 ? 'duplicate' : 'duplicates'} skipped)`
          : '';

      if (importedCount === 0 && duplicateCount > 0) {
        setImportResult(
          `No new entries added — all ${duplicateCount} selected ${duplicateCount === 1 ? 'entry was' : 'entries were'} already in Kharcha (${duplicateCount} skipped).`
        );
      } else {
        setImportResult(
          `Imported ${importedCount} ${importedCount === 1 ? 'expense' : 'expenses'}${dupSummary}.`
        );
      }
    } catch (error) {
      setImportError(getFriendlyFirestoreMessage(error));
    } finally {
      setImporting(false);
    }
  };

  return (
    <section
      aria-label="Import expenses from Notes"
      data-testid="notes-import-section"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Import from Notes
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Paste your Notes lines under date headings like &ldquo;9 November&rdquo; and preview before importing.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label
            htmlFor="notes-import-year"
            className="text-xs font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap"
          >
            Year
          </label>
          <select
            id="notes-import-year"
            value={selectedYear}
            onChange={(event) => {
              setSelectedYear(Number(event.target.value));
              setUncheckedIds({});
            }}
            className="min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
          >
            {yearOptions.map((year) => (
              <option
                key={year}
                value={year}
                className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
              >
                {year}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="notes-import-textarea"
            className="text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Paste Notes text
          </label>
          {!notesText.trim() && (
            <button
              type="button"
              onClick={() => {
                setNotesText(SAMPLE_NOTE_PLACEHOLDER);
                setUncheckedIds({});
                setImportResult(null);
                setImportError(null);
              }}
              className="min-h-[44px] px-2.5 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
            >
              <ClipboardPaste className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Try sample</span>
            </button>
          )}
        </div>

        <textarea
          id="notes-import-textarea"
          rows={6}
          value={notesText}
          onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
          onChange={(event) => {
            setNotesText(event.target.value);
            setUncheckedIds({});
            if (importResult) setImportResult(null);
            if (importError) setImportError(null);
          }}
          placeholder={SAMPLE_NOTE_PLACEHOLDER}
          className="w-full p-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20"
        />
      </div>

      {/* Live Preview Table */}
      {(parsed.rows.length > 0 || parsed.skipped.length > 0) && (
        <div className="space-y-3.5 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p
              data-testid="notes-preview-summary"
              className="text-slate-700 dark:text-slate-300 tabular-nums"
            >
              <span className="font-semibold text-slate-900 dark:text-slate-50">
                {selectedRows.length} of {parsed.rows.length} selected
              </span>
              {' · '}
              Total:{' '}
              <span className="font-bold text-slate-900 dark:text-slate-50">
                {formatInr(selectedTotalPaise)}
              </span>
              {parsed.skipped.length > 0 && (
                <span className="text-slate-500 dark:text-slate-400">
                  {' · '}
                  {parsed.skipped.length} skipped
                </span>
              )}
            </p>

            {parsed.rows.length > 0 && (
              <button
                type="button"
                onClick={handleToggleAll}
                className="min-h-[44px] px-2.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline whitespace-nowrap"
              >
                {allSelected ? 'Untick all' : 'Select all'}
              </button>
            )}
          </div>

          {futureDateCount > 0 && (
            <div
              role="status"
              data-testid="notes-import-future-warning"
              className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
              <span>
                Heads up: {futureDateCount} selected {futureDateCount === 1 ? 'entry is' : 'entries are'} more than 1 day in the future. Check the selected Year ({selectedYear}).
              </span>
            </div>
          )}

          {parsed.rows.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="bg-slate-50 dark:bg-slate-950/70 border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 pl-3 pr-2 w-10">
                        <span className="sr-only">Include</span>
                      </th>
                      <th className="py-2.5 px-2 whitespace-nowrap">Date</th>
                      <th className="py-2.5 px-2">Item</th>
                      <th className="py-2.5 px-2">Category</th>
                      <th className="py-2.5 pl-2 pr-3 text-right whitespace-nowrap">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsed.rows.map((row) => {
                      const isChecked = !uncheckedIds[row.rowId];
                      return (
                        <tr
                          key={row.rowId}
                          className={
                            isChecked
                              ? 'bg-white dark:bg-slate-900/60'
                              : 'bg-slate-50/60 dark:bg-slate-950/40 opacity-55'
                          }
                        >
                          <td className="py-1 pl-2 pr-1">
                            <label className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center cursor-pointer">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleRow(row.rowId)}
                                aria-label={`Include ${row.item} (${formatInr(row.amountPaise)})`}
                                className="w-4 h-4 rounded accent-teal-700"
                              />
                            </label>
                          </td>
                          <td className="py-2 px-2 tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {row.date}
                          </td>
                          <td className="py-2 px-2 font-medium text-slate-900 dark:text-slate-100">
                            {row.item}
                          </td>
                          <td className="py-2 px-2 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                            {row.category}
                          </td>
                          <td className="py-2 pl-2 pr-3 text-right font-semibold tabular-nums text-slate-900 dark:text-slate-50 whitespace-nowrap">
                            {formatInr(row.amountPaise)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {parsed.skipped.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2">
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                Skipped lines ({parsed.skipped.length})
              </p>
              <ul className="space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
                {parsed.skipped.map((entry) => (
                  <li key={`${entry.lineNumber}-${entry.rawLine}`} className="break-words">
                    <span className="font-mono text-slate-500 dark:text-slate-500 mr-1.5">
                      L{entry.lineNumber}:
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {entry.rawLine}
                    </span>
                    <span className="text-slate-500 dark:text-slate-400"> — {entry.reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {parsed.rows.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={importing || selectedRows.length === 0}
                onClick={() => void handleImport()}
                className="min-h-[44px] px-5 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold whitespace-nowrap transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                {importing ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {importing
                    ? 'Importing…'
                    : `Import ${selectedRows.length} ${selectedRows.length === 1 ? 'expense' : 'expenses'}`}
                </span>
              </button>

              <button
                type="button"
                disabled={importing}
                onClick={() => {
                  setNotesText('');
                  setUncheckedIds({});
                }}
                className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}

      {importResult && (
        <div
          role="status"
          data-testid="notes-import-result"
          className="rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/40 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-teal-900 dark:text-teal-200"
        >
          <CheckCircle2 className="w-4 h-4 text-teal-700 dark:text-teal-400 shrink-0" aria-hidden="true" />
          <span>{importResult}</span>
        </div>
      )}

      {importError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-3.5 py-2.5 flex items-center gap-2 text-xs font-medium text-rose-800 dark:text-rose-200"
        >
          <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-400 shrink-0" aria-hidden="true" />
          <span>{importError}</span>
        </div>
      )}
    </section>
  );
}

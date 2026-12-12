import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { AlertTriangle, Plus } from 'lucide-react';
import type { CategoryRule, LearnedCategoryMap } from '../types/models';
import {
  formatItemName,
  MAX_ITEM_LENGTH,
  parseExpense,
  type ParsedExpenseSuccess,
} from '../lib/parseExpense';
import {
  buildSuggestedInputValue,
  extractQuickAddSuggestionContext,
  formatSuggestionLabel,
  matchSmartSuggestions,
  SMART_SUGGESTION_MAX_RESULTS,
  type HistoryItemStat,
} from '../lib/historySuggestions';
import {
  isDateMoreThanOneDayInFuture,
  isValidIsoDate,
  keepInputVisibleOnMobile,
} from '../lib/validation';
import { formatInr } from '../utils/money';

interface QuickAddBarProps {
  todayDate: string;
  selectedDate: string;
  categoryRules: CategoryRule[];
  learnedCategories: LearnedCategoryMap;
  historyStats90d?: HistoryItemStat[];
  onDateChange: (date: string) => void;
  onAddExpense: (parsed: ParsedExpenseSuccess) => void;
  onOpenManualAdd: (options?: { initialItem?: string; focusField?: 'item' | 'amount' }) => void;
}

export function QuickAddBar({
  todayDate,
  selectedDate,
  categoryRules,
  learnedCategories,
  historyStats90d = [],
  onDateChange,
  onAddExpense,
  onOpenManualAdd,
}: QuickAddBarProps) {
  const [inputValue, setInputValue] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [pendingConfirmation, setPendingConfirmation] = useState<ParsedExpenseSuccess | null>(null);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [suggestionsDismissed, setSuggestionsDismissed] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const suggestionsRef = useRef<HTMLUListElement>(null);
  const blurTimerRef = useRef<number | null>(null);

  const clearBlurTimer = () => {
    if (blurTimerRef.current !== null) {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      clearBlurTimer();
    };
  }, []);

  const isFutureDateWarning = isDateMoreThanOneDayInFuture(selectedDate, todayDate);

  const suggestionContext = useMemo(
    () => extractQuickAddSuggestionContext(inputValue),
    [inputValue]
  );

  const suggestions = useMemo(
    () => matchSmartSuggestions(historyStats90d, inputValue, SMART_SUGGESTION_MAX_RESULTS),
    [historyStats90d, inputValue]
  );

  const showSuggestions =
    isInputFocused &&
    !suggestionsDismissed &&
    !pendingConfirmation &&
    suggestions.length > 0;

  const commitExpense = (parsed: ParsedExpenseSuccess) => {
    clearBlurTimer();
    onAddExpense(parsed);
    setInputValue('');
    setErrorMessage(null);
    setPendingConfirmation(null);
    setSuggestionsDismissed(false);
    setHighlightedIndex(-1);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const handlePickSuggestion = (suggestion: HistoryItemStat) => {
    clearBlurTimer();
    const nextValue = buildSuggestedInputValue(suggestion, inputValue);
    setInputValue(nextValue);
    setErrorMessage(null);
    setPendingConfirmation(null);
    setSuggestionsDismissed(true);
    setHighlightedIndex(-1);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextValue.length, nextValue.length);
      }
    });
  };

  const handleInputKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!showSuggestions) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setSuggestionsDismissed(true);
      setHighlightedIndex(-1);
    } else if (event.key === 'Enter' && highlightedIndex >= 0 && highlightedIndex < suggestions.length) {
      event.preventDefault();
      handlePickSuggestion(suggestions[highlightedIndex]);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSuggestionsDismissed(true);
    setHighlightedIndex(-1);

    if (!isValidIsoDate(selectedDate)) {
      setPendingConfirmation(null);
      setErrorMessage('Please choose a valid date before adding an expense.');
      return;
    }

    const result = parseExpense(inputValue, {
      rules: categoryRules,
      learnedCategories,
    });
    if (!result.ok) {
      setPendingConfirmation(null);
      if (result.reason === 'no-amount') {
        const strippedItem = inputValue
          .trim()
          .replace(/\.+$/, '')
          .replace(/\s*[=:\-–—]\s*$/, '')
          .trim();
        const prefilledItem = formatItemName(strippedItem);
        if (prefilledItem && Array.from(prefilledItem).length <= MAX_ITEM_LENGTH) {
          setInputValue('');
          setErrorMessage(null);
          onOpenManualAdd({ initialItem: prefilledItem, focusField: 'amount' });
          return;
        }
      }
      setErrorMessage(result.error);
      inputRef.current?.focus();
      return;
    }

    if (result.needsConfirmation) {
      setErrorMessage(null);
      setPendingConfirmation(result);
      return;
    }

    commitExpense(result);
  };

  const handleCancelConfirmation = () => {
    setPendingConfirmation(null);
    requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  return (
    <section
      aria-label="Quick add expense"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 sm:p-4"
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
        <div className="flex items-stretch gap-2">
          <div className="flex-1 min-w-0">
            <label htmlFor="quick-add-input" className="sr-only">
              Expense item and amount
            </label>
            <input
              ref={inputRef}
              id="quick-add-input"
              type="text"
              inputMode="text"
              autoComplete="off"
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={showSuggestions}
              aria-controls={showSuggestions ? 'quick-add-suggestions' : undefined}
              aria-activedescendant={
                showSuggestions && highlightedIndex >= 0
                  ? `quick-add-suggestion-${highlightedIndex}`
                  : undefined
              }
              value={inputValue}
              onFocus={(event) => {
                clearBlurTimer();
                setIsInputFocused(true);
                keepInputVisibleOnMobile(event.currentTarget);
              }}
              onBlur={(event) => {
                const nextFocused = event.relatedTarget as Node | null;
                if (nextFocused && suggestionsRef.current?.contains(nextFocused)) {
                  return;
                }
                clearBlurTimer();
                blurTimerRef.current = window.setTimeout(() => {
                  setIsInputFocused(false);
                  setHighlightedIndex(-1);
                  blurTimerRef.current = null;
                }, 120);
              }}
              onKeyDown={handleInputKeyDown}
              onChange={(event) => {
                setInputValue(event.target.value);
                setSuggestionsDismissed(false);
                setHighlightedIndex(-1);
                if (errorMessage) setErrorMessage(null);
                if (pendingConfirmation) setPendingConfirmation(null);
              }}
              placeholder="milk 10"
              aria-invalid={errorMessage ? 'true' : 'false'}
              aria-describedby={errorMessage ? 'quick-add-error' : 'quick-add-hint'}
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 focus:ring-2 focus:ring-teal-600/20 dark:focus:ring-teal-400/20"
            />
          </div>

          <button
            type="submit"
            className="min-h-[44px] min-w-[76px] px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 active:scale-[0.98] dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold whitespace-nowrap shrink-0 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Add</span>
          </button>
        </div>

        {showSuggestions && (
          <ul
            ref={suggestionsRef}
            id="quick-add-suggestions"
            role="listbox"
            aria-label="Recent item suggestions"
            data-testid="quick-add-suggestions"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 divide-y divide-slate-100 dark:divide-slate-800 overflow-hidden shadow-sm"
          >
            {suggestions.map((suggestion, index) => {
              const isHighlighted = index === highlightedIndex;
              const suggestionText = formatSuggestionLabel(suggestion);
              return (
                <li
                  key={suggestion.key}
                  id={`quick-add-suggestion-${index}`}
                  role="option"
                  aria-selected={isHighlighted}
                >
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onPointerDown={(event) => {
                      clearBlurTimer();
                      if (event.pointerType === 'mouse') {
                        event.preventDefault();
                      }
                    }}
                    onClick={() => handlePickSuggestion(suggestion)}
                    className={`w-full min-h-[44px] px-3.5 py-2 flex items-center justify-between gap-2 text-left transition-colors ${
                      isHighlighted
                        ? 'bg-teal-50 dark:bg-teal-950/60'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-900'
                    }`}
                  >
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate tabular-nums">
                      {suggestionText}
                    </span>
                    <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 truncate max-w-[40%]">
                      {suggestionContext.hasUserAmount
                        ? 'Keeps your amount'
                        : suggestion.category}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-2 min-h-[44px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 cursor-pointer focus-within:border-teal-600 dark:focus-within:border-teal-400 focus-within:ring-2 focus-within:ring-teal-600/20">
            <span className="text-xs font-medium shrink-0">Date</span>
            <input
              type="date"
              aria-label="Expense date"
              value={selectedDate}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => {
                const nextDate = event.target.value;
                if (isValidIsoDate(nextDate)) {
                  if (errorMessage) setErrorMessage(null);
                  onDateChange(nextDate);
                }
              }}
              className="bg-transparent text-sm font-medium text-slate-900 dark:text-slate-100 focus:outline-none tabular-nums cursor-pointer"
            />
          </label>

          <button
            type="button"
            data-testid="add-manually-button"
            onClick={() => onOpenManualAdd({ focusField: 'item' })}
            className="min-h-[44px] px-3.5 inline-flex items-center justify-center gap-1.5 rounded-xl border border-teal-600/40 dark:border-teal-500/50 bg-teal-50/70 dark:bg-teal-950/40 hover:bg-teal-100/80 dark:hover:bg-teal-950/70 text-teal-800 dark:text-teal-300 text-sm font-semibold whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Add manually</span>
          </button>
        </div>

        {errorMessage ? (
          <p
            id="quick-add-error"
            role="alert"
            className="text-xs font-medium text-rose-700 dark:text-rose-400"
          >
            {errorMessage}
          </p>
        ) : (
          <p
            id="quick-add-hint"
            className="text-xs text-slate-600 dark:text-slate-400"
          >
            Try &ldquo;tea 15&rdquo;, &ldquo;₹15 tea&rdquo;, or &ldquo;metro round 14+10&rdquo;
          </p>
        )}

        {isFutureDateWarning && (
          <div
            role="status"
            data-testid="quick-add-future-date-warning"
            className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 flex items-center gap-2 text-xs font-medium text-amber-900 dark:text-amber-200"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
            <span>Heads up: {selectedDate} is more than 1 day in the future.</span>
          </div>
        )}

        {pendingConfirmation && (
          <div
            role="alertdialog"
            aria-label="Confirm large expense"
            className="rounded-xl border border-amber-300 dark:border-amber-700/80 bg-amber-50 dark:bg-amber-950/40 p-3.5 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle
                className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="text-sm text-amber-950 dark:text-amber-100 leading-snug">
                <p className="font-semibold">
                  Confirm large amount ({formatInr(pendingConfirmation.amountPaise)})
                </p>
                <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-200/90">
                  Save &ldquo;{pendingConfirmation.item}&rdquo; under {pendingConfirmation.category}?
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => commitExpense(pendingConfirmation)}
                className="min-h-[44px] px-4 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 text-white text-sm font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                Save {formatInr(pendingConfirmation.amountPaise)}
              </button>
              <button
                type="button"
                onClick={handleCancelConfirmation}
                className="min-h-[44px] px-4 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-sm font-medium whitespace-nowrap hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </form>
    </section>
  );
}

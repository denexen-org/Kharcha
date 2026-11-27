import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import {
  MAX_FAVORITES,
  type ExpenseCategory,
  type FavoriteItem,
} from '../../types/models';
import { formatItemName, MAX_ITEM_LENGTH } from '../../lib/parseExpense';
import {
  keepInputVisibleOnMobile,
  validateExpenseAmountPaise,
} from '../../lib/validation';
import { formatInr } from '../../utils/money';

interface FavoritesSettingsSectionProps {
  favorites: FavoriteItem[];
  availableCategories: ExpenseCategory[];
  onSaveFavorites: (nextFavorites: FavoriteItem[]) => Promise<void>;
}

export function FavoritesSettingsSection({
  favorites,
  availableCategories,
  onSaveFavorites,
}: FavoritesSettingsSectionProps) {
  const [labelInput, setLabelInput] = useState('');
  const [amountInput, setAmountInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<ExpenseCategory>(
    availableCategories[0] ?? 'Other'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCategory = availableCategories.includes(categoryInput)
    ? categoryInput
    : (availableCategories[0] ?? 'Other');

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= favorites.length) return;
    setError(null);
    const next = [...favorites];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);

    setBusy(true);
    try {
      await onSaveFavorites(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not reorder favorites.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (id: string) => {
    setError(null);
    const next = favorites.filter((fav) => fav.id !== id);
    setBusy(true);
    try {
      await onSaveFavorites(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove favorite.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (favorites.length >= MAX_FAVORITES) {
      setError(`You can save up to ${MAX_FAVORITES} favorite chips.`);
      return;
    }

    const formattedLabel = formatItemName(labelInput);
    if (!formattedLabel) {
      setError('Enter an item name for the favorite chip.');
      return;
    }
    if (Array.from(formattedLabel).length > MAX_ITEM_LENGTH) {
      setError(`Keep favorite names under ${MAX_ITEM_LENGTH} characters.`);
      return;
    }

    const cleanedAmount = amountInput.trim().replace(/[₹,\s]+/g, '');
    if (!/^\d+(?:\.\d{1,2})?$/.test(cleanedAmount)) {
      setError('Enter a valid amount in ₹ (up to 2 decimal places).');
      return;
    }

    const amountPaise = Math.round(Number(cleanedAmount) * 100);
    const amountError = validateExpenseAmountPaise(amountPaise);
    if (amountError) {
      setError(amountError);
      return;
    }

    const newFav: FavoriteItem = {
      id: `fav-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      label: formattedLabel,
      defaultAmountPaise: amountPaise,
      category: selectedCategory,
    };

    setBusy(true);
    try {
      await onSaveFavorites([...favorites, newFav]);
      setLabelInput('');
      setAmountInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add favorite.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Favorite chips settings"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Quick-add favorites
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Add, remove, or reorder the one-tap chips shown on your Today screen.
          </p>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
          {favorites.length}/{MAX_FAVORITES}
        </span>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}

      {favorites.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-400">
          No favorites yet. Add your frequent daily purchases below.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
          {favorites.map((fav, index) => (
            <li
              key={fav.id}
              className="px-3.5 py-2 bg-white dark:bg-slate-900/60 flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1 py-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {fav.label}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                  {formatInr(fav.defaultAmountPaise)} · {fav.category}
                </p>
              </div>

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  disabled={busy || index === 0}
                  onClick={() => void handleMove(index, -1)}
                  aria-label={`Move ${fav.label} up`}
                  className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <ArrowUp className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={busy || index === favorites.length - 1}
                  onClick={() => void handleMove(index, 1)}
                  aria-label={`Move ${fav.label} down`}
                  className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemove(fav.id)}
                  aria-label={`Remove favorite ${fav.label}`}
                  className="min-h-[44px] min-w-[40px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-rose-700 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={(e) => void handleAdd(e)} noValidate className="space-y-2.5 pt-1">
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
          <div className="sm:col-span-5">
            <label htmlFor="settings-fav-label" className="sr-only">
              Favorite item name
            </label>
            <input
              id="settings-fav-label"
              type="text"
              maxLength={MAX_ITEM_LENGTH}
              value={labelInput}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => {
                setLabelInput(event.target.value);
                if (error) setError(null);
              }}
              placeholder="Item (e.g. Poha)"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="settings-fav-amount" className="sr-only">
              Favorite amount in rupees
            </label>
            <input
              id="settings-fav-amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              max="1000000"
              step="0.5"
              value={amountInput}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => {
                setAmountInput(event.target.value);
                if (error) setError(null);
              }}
              placeholder="Amount ₹"
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm tabular-nums text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
            />
          </div>

          <div className="sm:col-span-4">
            <label htmlFor="settings-fav-category" className="sr-only">
              Favorite category
            </label>
            <select
              id="settings-fav-category"
              value={selectedCategory}
              onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
              onChange={(event) => setCategoryInput(event.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
            >
              {availableCategories.map((category) => (
                <option
                  key={category}
                  value={category}
                  className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
                >
                  {category}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="w-full sm:w-auto min-h-[44px] px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add favorite</span>
        </button>
      </form>
    </section>
  );
}

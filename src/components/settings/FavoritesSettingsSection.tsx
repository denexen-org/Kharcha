import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, Pin, PinOff, Plus } from 'lucide-react';
import {
  MAX_FAVORITES,
  type ExpenseCategory,
  type FavoriteItem,
} from '../../types/models';
import type { DisplayFavoriteChip } from '../../lib/historySuggestions';
import { formatItemName, MAX_ITEM_LENGTH, normalizeItemKey } from '../../lib/parseExpense';
import {
  keepInputVisibleOnMobile,
  validateExpenseAmountPaise,
} from '../../lib/validation';
import { formatInr } from '../../utils/money';

interface FavoritesSettingsSectionProps {
  favorites: FavoriteItem[];
  autoFavoritesEnabled: boolean;
  hiddenAutoFavorites: string[];
  autoCandidates: DisplayFavoriteChip[];
  availableCategories: ExpenseCategory[];
  onSaveFavorites: (nextFavorites: FavoriteItem[]) => Promise<void>;
  onToggleAutoFavorites: (enabled: boolean) => Promise<void>;
  onPinAutoFavorite: (candidate: DisplayFavoriteChip) => Promise<void>;
  onHideAutoFavorite: (itemKey: string) => Promise<void>;
  onUnhideAutoFavorite: (itemKey: string) => Promise<void>;
}

export function FavoritesSettingsSection({
  favorites,
  autoFavoritesEnabled,
  hiddenAutoFavorites,
  autoCandidates,
  availableCategories,
  onSaveFavorites,
  onToggleAutoFavorites,
  onPinAutoFavorite,
  onHideAutoFavorite,
  onUnhideAutoFavorite,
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

  const handleToggleAuto = async () => {
    setError(null);
    setBusy(true);
    try {
      await onToggleAutoFavorites(!autoFavoritesEnabled);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update auto favorites.');
    } finally {
      setBusy(false);
    }
  };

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

  const handleUnpin = async (id: string) => {
    setError(null);
    const next = favorites.filter((fav) => fav.id !== id);
    setBusy(true);
    try {
      await onSaveFavorites(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not unpin favorite.');
    } finally {
      setBusy(false);
    }
  };

  const handlePinCandidate = async (candidate: DisplayFavoriteChip) => {
    setError(null);
    if (favorites.length >= MAX_FAVORITES) {
      setError(`You can pin up to ${MAX_FAVORITES} favorite chips.`);
      return;
    }
    setBusy(true);
    try {
      await onPinAutoFavorite(candidate);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not pin favorite.');
    } finally {
      setBusy(false);
    }
  };

  const handleHideCandidate = async (itemKey: string) => {
    setError(null);
    setBusy(true);
    try {
      await onHideAutoFavorite(itemKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not hide item.');
    } finally {
      setBusy(false);
    }
  };

  const handleUnhide = async (itemKey: string) => {
    setError(null);
    setBusy(true);
    try {
      await onUnhideAutoFavorite(itemKey);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not restore hidden item.');
    } finally {
      setBusy(false);
    }
  };

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (favorites.length >= MAX_FAVORITES) {
      setError(`You can pin up to ${MAX_FAVORITES} favorite chips.`);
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

    const newKey = normalizeItemKey(formattedLabel);
    if (favorites.some((fav) => normalizeItemKey(fav.label) === newKey)) {
      setError(`"${formattedLabel}" is already in your pinned favorites.`);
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
      aria-label="Favorites settings"
      data-testid="settings-favorites-section"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Favorites
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Pinned favorites appear first on Today, followed by your top 6 frequent items from the last 30 days.
          </p>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
          {favorites.length}/{MAX_FAVORITES} pinned
        </span>
      </div>

      {/* Auto favorites toggle */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Auto favorites
          </p>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Automatically show your top 6 most frequent items from the last 30 days with their most common amount.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={autoFavoritesEnabled}
          aria-label="Toggle auto favorites"
          data-testid="auto-favorites-toggle"
          disabled={busy}
          onClick={() => void handleToggleAuto()}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 disabled:opacity-60 ${
            autoFavoritesEnabled
              ? 'bg-teal-700 dark:bg-teal-500'
              : 'bg-slate-300 dark:bg-slate-700'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
              autoFavoritesEnabled ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}

      {/* Pinned favorites */}
      <div className="space-y-2.5">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Pinned favorites
        </h3>

        {favorites.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">
            No pinned favorites yet. Pin an item from your recent history below or add one manually.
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
                    onClick={() => void handleUnpin(fav.id)}
                    aria-label={`Unpin ${fav.label}`}
                    title="Unpin"
                    className="min-h-[44px] px-2.5 inline-flex items-center gap-1 rounded-xl text-xs font-medium text-slate-600 hover:text-rose-700 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    <PinOff className="w-4 h-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Unpin</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Add pinned favorite */}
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
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base sm:text-sm text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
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
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base sm:text-sm tabular-nums text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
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
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-base sm:text-sm font-medium text-slate-900 dark:text-slate-50 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400 cursor-pointer"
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
          <span>Add pinned favorite</span>
        </button>
      </form>

      {/* Auto favorites list (top 6 of last 30 days) */}
      <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Frequent in last 30 days
          </h3>
          {!autoFavoritesEnabled && (
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Auto favorites off
            </span>
          )}
        </div>

        {autoCandidates.length === 0 ? (
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Your top 6 most frequent non-pinned items from the last 30 days will appear here automatically.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
            {autoCandidates.map((item) => (
              <li
                key={item.id}
                className="px-3.5 py-2 bg-white dark:bg-slate-900/60 flex items-center justify-between gap-2"
              >
                <div className="min-w-0 flex-1 py-1">
                  <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.label}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {formatInr(item.defaultAmountPaise)} · {item.category}
                    {item.count30d ? ` · ${item.count30d}×` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={busy || favorites.length >= MAX_FAVORITES}
                    onClick={() => void handlePinCandidate(item)}
                    aria-label={`Pin ${item.label}`}
                    className="min-h-[44px] px-2.5 inline-flex items-center gap-1 rounded-xl text-xs font-semibold text-teal-700 dark:text-teal-400 hover:bg-teal-50 dark:hover:bg-teal-950/50 disabled:opacity-40"
                  >
                    <Pin className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Pin</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleHideCandidate(item.itemKey)}
                    aria-label={`Hide ${item.label} from auto favorites`}
                    className="min-h-[44px] px-2.5 inline-flex items-center gap-1 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40"
                  >
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Hide</span>
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Hidden auto favorites */}
      {hiddenAutoFavorites.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Hidden items ({hiddenAutoFavorites.length})
          </h3>
          <div className="flex flex-wrap gap-2">
            {hiddenAutoFavorites.map((key) => {
              const display = formatItemName(key) || key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={busy}
                  onClick={() => void handleUnhide(key)}
                  aria-label={`Unhide ${display}`}
                  className="min-h-[44px] px-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:border-teal-600 dark:hover:border-teal-400 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                >
                  <span>{display}</span>
                  <Eye className="w-3.5 h-3.5 text-teal-700 dark:text-teal-400" aria-hidden="true" />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { DisplayFavoriteChip } from '../lib/historySuggestions';
import { formatInr } from '../utils/money';
import {
  FAVORITE_DOUBLE_TAP_COOLDOWN_MS,
  shouldAllowFavoriteTap,
} from '../lib/validation';

interface FavoriteChipsProps {
  favorites: DisplayFavoriteChip[];
  onSelectFavorite: (favorite: DisplayFavoriteChip) => void;
}

export function FavoriteChips({ favorites, onSelectFavorite }: FavoriteChipsProps) {
  const lastTapByIdRef = useRef<Record<string, number>>({});
  const cooldownTimersRef = useRef<Record<string, number>>({});
  const [recentlyTappedId, setRecentlyTappedId] = useState<string | null>(null);

  useEffect(() => {
    const timers = cooldownTimersRef.current;
    return () => {
      for (const id of Object.values(timers)) {
        window.clearTimeout(id);
      }
    };
  }, []);

  const handleChipClick = (favorite: DisplayFavoriteChip) => {
    const allowed = shouldAllowFavoriteTap(
      lastTapByIdRef.current,
      favorite.id,
      Date.now(),
      FAVORITE_DOUBLE_TAP_COOLDOWN_MS
    );
    if (!allowed) return;

    onSelectFavorite(favorite);
    setRecentlyTappedId(favorite.id);

    const existingTimer = cooldownTimersRef.current[favorite.id];
    if (existingTimer !== undefined) {
      window.clearTimeout(existingTimer);
    }
    cooldownTimersRef.current[favorite.id] = window.setTimeout(() => {
      setRecentlyTappedId((current) => (current === favorite.id ? null : current));
      delete cooldownTimersRef.current[favorite.id];
    }, FAVORITE_DOUBLE_TAP_COOLDOWN_MS);
  };

  if (favorites.length === 0) {
    return null;
  }

  return (
    <section aria-label="Quick add favorites" className="space-y-2.5">
      <div className="flex items-center justify-between px-0.5">
        <h2 className="text-sm font-semibold text-slate-700 dark:text-slate-300">
          Quick add
        </h2>
        <span className="text-xs text-slate-600 dark:text-slate-400">
          Tap to log
        </span>
      </div>

      <div
        data-testid="favorite-chips-row"
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible"
      >
        {favorites.map((favorite) => {
          const priceLabel = formatInr(favorite.defaultAmountPaise);
          const isCoolingDown = recentlyTappedId === favorite.id;
          return (
            <button
              key={favorite.id}
              type="button"
              data-chip-kind={favorite.isAuto ? 'auto' : 'pinned'}
              onClick={() => handleChipClick(favorite)}
              aria-label={`Add ${favorite.label} ${priceLabel}`}
              className={`min-h-[44px] px-3.5 py-2 inline-flex items-center gap-2 rounded-xl border active:scale-[0.98] whitespace-nowrap shrink-0 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                isCoolingDown
                  ? 'border-teal-600 dark:border-teal-400 bg-teal-50/70 dark:bg-teal-950/50'
                  : favorite.isAuto
                    ? 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-900/70 hover:border-teal-600 dark:hover:border-teal-400 hover:bg-teal-50/50 dark:hover:bg-teal-950/30'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-teal-600 dark:hover:border-teal-400 hover:bg-teal-50/50 dark:hover:bg-teal-950/30'
              }`}
            >
              <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                {favorite.label}
              </span>
              <span className="text-sm font-semibold tabular-nums text-teal-700 dark:text-teal-400">
                {priceLabel}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

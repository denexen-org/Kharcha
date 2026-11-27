import { useState, type FormEvent } from 'react';
import { Check, Eye, EyeOff, Pencil, Plus, X } from 'lucide-react';
import {
  MAX_CATEGORIES,
  MAX_CATEGORY_NAME_LENGTH,
  type CategoryConfig,
} from '../../types/models';
import { keepInputVisibleOnMobile } from '../../lib/validation';

interface CategorySettingsSectionProps {
  categories: CategoryConfig[];
  onAddCategory: (name: string) => Promise<void>;
  onRenameCategory: (oldName: string, newName: string) => Promise<void>;
  onToggleCategoryHidden: (name: string, hidden: boolean) => Promise<void>;
}

export function CategorySettingsSection({
  categories,
  onAddCategory,
  onRenameCategory,
  onToggleCategoryHidden,
}: CategorySettingsSectionProps) {
  const [newName, setNewName] = useState('');
  const [editingName, setEditingName] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visibleCount = categories.filter((c) => !c.hidden).length;

  const handleAdd = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const trimmed = newName.replace(/\s+/g, ' ').trim();
    if (!trimmed) {
      setError('Enter a category name.');
      return;
    }
    if (Array.from(trimmed).length > MAX_CATEGORY_NAME_LENGTH) {
      setError(`Category name must be ${MAX_CATEGORY_NAME_LENGTH} characters or less.`);
      return;
    }
    if (categories.length >= MAX_CATEGORIES) {
      setError(`You can have up to ${MAX_CATEGORIES} categories.`);
      return;
    }
    if (categories.some((c) => c.name.toLowerCase() === trimmed.toLowerCase())) {
      setError(`"${trimmed}" already exists.`);
      return;
    }

    setBusyKey('__add__');
    try {
      await onAddCategory(trimmed);
      setNewName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add category.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleStartRename = (category: CategoryConfig) => {
    setError(null);
    setEditingName(category.name);
    setRenameText(category.name);
  };

  const handleSaveRename = async (oldName: string) => {
    setError(null);
    const trimmed = renameText.replace(/\s+/g, ' ').trim();
    if (!trimmed) {
      setError('Category name cannot be empty.');
      return;
    }
    if (Array.from(trimmed).length > MAX_CATEGORY_NAME_LENGTH) {
      setError(`Category name must be ${MAX_CATEGORY_NAME_LENGTH} characters or less.`);
      return;
    }
    if (trimmed === oldName) {
      setEditingName(null);
      return;
    }
    if (
      categories.some(
        (c) =>
          c.name.toLowerCase() !== oldName.toLowerCase() &&
          c.name.toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setError(`"${trimmed}" already exists.`);
      return;
    }

    setBusyKey(oldName);
    try {
      await onRenameCategory(oldName, trimmed);
      setEditingName(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not rename category.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleToggleHidden = async (category: CategoryConfig) => {
    setError(null);
    setBusyKey(category.name);
    try {
      await onToggleCategoryHidden(category.name, !category.hidden);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update category.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <section
      aria-label="Categories settings"
      className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
    >
      <div className="flex items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Categories
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            Add, rename, or hide categories. Hidden categories stay on past expenses.
          </p>
        </div>
        <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
          {visibleCount} active
        </span>
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-rose-700 dark:text-rose-400">
          {error}
        </p>
      )}

      <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden">
        {categories.map((category) => {
          const isOther = category.name.toLowerCase() === 'other';
          const isEditing = editingName === category.name;
          const isBusy = busyKey === category.name;

          return (
            <li
              key={category.name}
              className="px-3.5 py-2 bg-white dark:bg-slate-900/60 flex items-center justify-between gap-2"
            >
              {isEditing ? (
                <div className="flex-1 flex items-center gap-2 min-w-0">
                  <label htmlFor={`rename-${category.name}`} className="sr-only">
                    Rename {category.name}
                  </label>
                  <input
                    id={`rename-${category.name}`}
                    type="text"
                    maxLength={MAX_CATEGORY_NAME_LENGTH}
                    value={renameText}
                    onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
                    onChange={(event) => setRenameText(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void handleSaveRename(category.name);
                      } else if (event.key === 'Escape') {
                        setEditingName(null);
                      }
                    }}
                    className="flex-1 min-w-0 min-h-[44px] px-3 rounded-xl border border-teal-600 dark:border-teal-400 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-50 focus:outline-none"
                    autoFocus
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSaveRename(category.name)}
                    aria-label={`Save name for ${category.name}`}
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 text-white shrink-0"
                  >
                    <Check className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => setEditingName(null)}
                    aria-label="Cancel rename"
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 shrink-0"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="min-w-0 flex-1 py-1">
                    <p
                      className={`text-sm font-medium truncate ${
                        category.hidden
                          ? 'text-slate-500 dark:text-slate-400 line-through'
                          : 'text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {category.name}
                    </p>
                    {category.hidden && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">Hidden</p>
                    )}
                    {isOther && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">Default fallback</p>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {!isOther && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleStartRename(category)}
                          aria-label={`Rename ${category.name}`}
                          className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="w-4 h-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleToggleHidden(category)}
                          aria-label={category.hidden ? `Show ${category.name}` : `Hide ${category.name}`}
                          className="min-h-[44px] px-2.5 inline-flex items-center justify-center gap-1 rounded-xl text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                        >
                          {category.hidden ? (
                            <>
                              <Eye className="w-4 h-4" aria-hidden="true" />
                              <span>Show</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-4 h-4" aria-hidden="true" />
                              <span>Hide</span>
                            </>
                          )}
                        </button>
                      </>
                    )}
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>

      <form onSubmit={(e) => void handleAdd(e)} noValidate className="flex items-stretch gap-2">
        <label htmlFor="settings-new-category" className="sr-only">
          New category name
        </label>
        <input
          id="settings-new-category"
          type="text"
          maxLength={MAX_CATEGORY_NAME_LENGTH}
          value={newName}
          onFocus={(event) => keepInputVisibleOnMobile(event.currentTarget)}
          onChange={(event) => {
            setNewName(event.target.value);
            if (error) setError(null);
          }}
          placeholder="Add category (e.g. Gym, Hostel)..."
          className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-50 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:outline-none focus:border-teal-600 dark:focus:border-teal-400"
        />
        <button
          type="submit"
          disabled={busyKey === '__add__'}
          className="min-h-[44px] px-4 inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 dark:bg-teal-600 dark:hover:bg-teal-500 disabled:opacity-60 text-white text-sm font-semibold whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Add</span>
        </button>
      </form>
    </section>
  );
}

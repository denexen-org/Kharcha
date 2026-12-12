import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Expense, FavoriteItem } from '../types/models';
import {
  buildHistoryItemStats,
  buildSuggestedInputValue,
  computeAutoFavorites,
  extractQuickAddSuggestionContext,
  formatSuggestionLabel,
  matchSmartSuggestions,
  runHistorySelfTests,
} from './historySuggestions';

function makeExpense(
  id: string,
  date: string,
  item: string,
  amountPaise: number,
  category = 'Groceries',
  createdAt?: string,
  potId?: string
): Expense {
  const ts = createdAt ?? `${date}T10:00:00.000Z`;
  return {
    id,
    date,
    item,
    amountPaise,
    category,
    potId,
    createdAt: ts,
    updatedAt: ts,
  };
}

describe('historySuggestions', () => {
  const today = '2026-12-12';

  it('offers "Milk · ₹10" after five "Milk 10" entries when typing "mi"', () => {
    const expenses = [
      makeExpense('1', '2026-12-08', 'Milk', 1000),
      makeExpense('2', '2026-12-09', 'milk', 1000),
      makeExpense('3', '2026-12-10', 'MILK', 1000),
      makeExpense('4', '2026-12-11', '  Milk  ', 1000),
      makeExpense('5', '2026-12-12', 'Milk', 1000),
    ];

    const stats = buildHistoryItemStats(expenses, today, 90);
    assert.equal(stats.length, 1);
    assert.equal(stats[0].count, 5);
    assert.equal(stats[0].mostCommonAmountPaise, 1000);

    const suggestions = matchSmartSuggestions(stats, 'mi');
    assert.equal(suggestions.length, 1);
    assert.equal(formatSuggestionLabel(suggestions[0]), 'Milk · ₹10');
    assert.equal(buildSuggestedInputValue(suggestions[0], 'mi'), 'Milk 10');
  });

  it('ranks by frequency first, then recency (date + createdAt) on ties', () => {
    const expenses = [
      makeExpense('1', '2026-12-12', 'Mint', 1000, 'Groceries'),
      makeExpense('2', '2026-11-20', 'Milk', 1000, 'Groceries'),
      makeExpense('3', '2026-11-21', 'Milk', 1000, 'Groceries'),
      makeExpense('4', '2026-11-22', 'Milk', 1000, 'Groceries'),
      makeExpense('5', '2026-12-01', 'Mix fruit', 4000, 'Groceries', '2026-12-01T09:00:00.000Z'),
      makeExpense('6', '2026-12-01', 'Mix fruit', 4000, 'Groceries', '2026-12-01T11:00:00.000Z'),
      makeExpense('7', '2026-12-01', 'Mithai', 5000, 'Snacks & Drinks', '2026-12-01T08:00:00.000Z'),
      makeExpense('8', '2026-12-01', 'Mithai', 5000, 'Snacks & Drinks', '2026-12-01T15:00:00.000Z'),
    ];

    const stats = buildHistoryItemStats(expenses, today, 90);
    const matches = matchSmartSuggestions(stats, 'mi');
    assert.deepEqual(
      matches.map((m) => m.displayLabel),
      ['Milk', 'Mithai', 'Mix fruit', 'Mint']
    );
  });

  it('picks the most common amount when amounts vary and breaks ties by most recent', () => {
    const expenses = [
      makeExpense('1', '2026-12-01', 'Chai', 1000, 'Snacks & Drinks'),
      makeExpense('2', '2026-12-02', 'Chai', 1500, 'Snacks & Drinks'),
      makeExpense('3', '2026-12-03', 'Chai', 1000, 'Snacks & Drinks'),
      makeExpense('4', '2026-12-04', 'Chai', 2000, 'Snacks & Drinks'),
      makeExpense('5', '2026-12-05', 'Chai', 1250, 'Snacks & Drinks'),
      // Tie: 2500 twice (Dec 1, 2) vs 3000 twice (Dec 3, 10) -> 3000 wins
      makeExpense('6', '2026-12-01', 'Auto', 2500, 'Transport'),
      makeExpense('7', '2026-12-02', 'Auto', 2500, 'Transport'),
      makeExpense('8', '2026-12-03', 'Auto', 3000, 'Transport'),
      makeExpense('9', '2026-12-10', 'Auto', 3000, 'Transport'),
    ];

    const stats = buildHistoryItemStats(expenses, today, 90);
    const chai = stats.find((s) => s.key === 'chai');
    const auto = stats.find((s) => s.key === 'auto');
    assert.equal(chai?.mostCommonAmountPaise, 1000);
    assert.equal(auto?.mostCommonAmountPaise, 3000);
  });

  it('matches the start of any word (case-insensitive) after 2+ letters and rejects mid-word matches', () => {
    const expenses = [
      makeExpense('1', '2026-12-10', 'Bun Maska and Tea', 6500, 'Snacks & Drinks'),
      makeExpense('2', '2026-12-11', 'Cold Coffee', 8000, 'Snacks & Drinks'),
      makeExpense('3', '2026-12-12', 'Milk', 1000, 'Groceries'),
    ];
    const stats = buildHistoryItemStats(expenses, today, 90);

    assert.equal(matchSmartSuggestions(stats, 'm').length, 0);
    assert.equal(matchSmartSuggestions(stats, 'il').length, 0);
    assert.deepEqual(
      matchSmartSuggestions(stats, 'MA').map((m) => m.displayLabel),
      ['Bun Maska and Tea']
    );
    assert.deepEqual(
      matchSmartSuggestions(stats, 'co').map((m) => m.displayLabel),
      ['Cold Coffee']
    );
    assert.deepEqual(
      matchSmartSuggestions(stats, 'bun m').map((m) => m.displayLabel),
      ['Bun Maska and Tea']
    );
  });

  it('preserves user-typed amount when selecting a suggestion', () => {
    const expenses = [makeExpense('1', '2026-12-12', 'Milk', 1000, 'Groceries')];
    const stats = buildHistoryItemStats(expenses, today, 90);

    const trailingMatches = matchSmartSuggestions(stats, 'mi 25');
    assert.equal(trailingMatches.length, 1);
    assert.equal(buildSuggestedInputValue(trailingMatches[0], 'mi 25'), 'Milk 25');

    const leadingMatches = matchSmartSuggestions(stats, '₹25 mi');
    assert.equal(leadingMatches.length, 1);
    assert.equal(buildSuggestedInputValue(leadingMatches[0], '₹25 mi'), 'Milk ₹25');

    const sumMatches = matchSmartSuggestions(stats, 'mi 7+7');
    assert.equal(sumMatches.length, 1);
    assert.equal(buildSuggestedInputValue(sumMatches[0], 'mi 7+7'), 'Milk 7+7');

    const eqContext = extractQuickAddSuggestionContext('mi = 30');
    assert.equal(eqContext.itemQuery, 'mi');
    assert.equal(eqContext.userAmountRaw, '30');
  });

  it('formats paise decimals cleanly in quick-add fill and INR label', () => {
    const expenses = [makeExpense('1', '2026-12-12', 'Face wash', 14950, 'Personal & Household')];
    const stats = buildHistoryItemStats(expenses, today, 90);
    assert.equal(formatSuggestionLabel(stats[0]), 'Face wash · ₹149.50');
    assert.equal(buildSuggestedInputValue(stats[0], 'fa'), 'Face wash 149.50');
  });

  it('computes auto favorites: pinned first, top 6 of last 30 days, excluding pinned and hidden', () => {
    const expenses: Expense[] = [];
    for (let i = 1; i <= 8; i += 1) {
      for (let c = 0; c < 10 - i; c += 1) {
        expenses.push(makeExpense(`e-${i}-${c}`, '2026-12-10', `Item ${i}`, i * 1000, 'Other'));
      }
    }
    // Outside 30-day window
    expenses.push(makeExpense('old-1', '2026-10-01', 'Ancient Item', 9900, 'Other'));

    const stats30d = buildHistoryItemStats(expenses, today, 30);
    const pinned: FavoriteItem[] = [
      { id: 'p1', label: 'Item 1', defaultAmountPaise: 1000, category: 'Other' },
      { id: 'p2', label: 'Custom Pin', defaultAmountPaise: 5000, category: 'Study' },
    ];

    const res = computeAutoFavorites({
      stats30d,
      pinnedFavorites: pinned,
      hiddenKeys: ['item 2'],
      autoFavoritesEnabled: true,
    });

    assert.equal(res.pinnedChips.length, 2);
    assert.equal(res.autoChips.length, 6);
    assert.deepEqual(
      res.mergedChips.map((c) => c.label),
      ['Item 1', 'Custom Pin', 'Item 3', 'Item 4', 'Item 5', 'Item 6', 'Item 7', 'Item 8']
    );

    const disabledRes = computeAutoFavorites({
      stats30d,
      pinnedFavorites: pinned,
      hiddenKeys: ['item 2'],
      autoFavoritesEnabled: false,
    });
    assert.equal(disabledRes.autoChips.length, 0);
    assert.equal(disabledRes.mergedChips.length, 2);
  });

  it('handles empty history safely and passes all built-in self-tests', () => {
    assert.deepEqual(buildHistoryItemStats([], today, 90), []);
    assert.deepEqual(matchSmartSuggestions([], 'mi'), []);

    const selfResults = runHistorySelfTests();
    assert.equal(selfResults.length, 8);
    for (const r of selfResults) {
      assert.equal(r.passed, true, `Self-test failed: ${r.label} (${r.actualSummary})`);
    }
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import type { Expense, UserSettings } from '../types/models';
import {
  parseNoteDateHeading,
  parseNotesText,
  partitionDuplicateEntries,
} from './notesImport';
import {
  buildBackupPayload,
  buildExpensesCsv,
  parseBackupJson,
} from './dataPortability';

const SAMPLE_EXPENSES: Expense[] = [
  {
    id: 'exp-1',
    date: '2026-11-09',
    item: 'Milk',
    amountPaise: 1000,
    category: 'Groceries',
    createdAt: '2026-11-09T08:00:00.000Z',
    updatedAt: '2026-11-09T08:00:00.000Z',
  },
  {
    id: 'exp-2',
    date: '2026-11-09',
    item: 'Bun Kebab',
    amountPaise: 2500,
    category: 'Snacks & Drinks',
    createdAt: '2026-11-09T18:00:00.000Z',
    updatedAt: '2026-11-09T18:00:00.000Z',
  },
  {
    id: 'exp-3',
    date: '2026-11-10',
    item: 'Face wash, Mint',
    amountPaise: 14950,
    category: 'Personal & Household',
    createdAt: '2026-11-10T10:00:00.000Z',
    updatedAt: '2026-11-10T10:00:00.000Z',
  },
];

const SAMPLE_SETTINGS: UserSettings = {
  uid: 'user-1',
  monthlyBudgetPaise: 818_000,
  cycleStartDay: 10,
  categories: [
    { name: 'Mess & Meals', hidden: false },
    { name: 'Groceries', hidden: false },
    { name: 'Gym', hidden: false },
    { name: 'Other', hidden: false },
  ],
  categoryBudgets: {},
  favorites: [
    { id: 'f1', label: 'Milk', defaultAmountPaise: 1000, category: 'Groceries' },
  ],
  autoFavoritesEnabled: true,
  hiddenAutoFavorites: [],
  categoryRules: [{ keyword: 'milk', category: 'Groceries' }],
  learnedCategories: { poha: 'Mess & Meals' },
  learnedPots: {},
  setupCompleted: true,
};

test('parseNotesText parses the exact user sample into 2 entries and skips Total line', () => {
  const sampleNote = `9 November
1. Milk = 10.
2. Bun Kebab = 25
Total Spending = 45.`;

  const result = parseNotesText(sampleNote, { year: 2026 });
  assert.equal(result.rows.length, 2);
  assert.deepEqual(
    result.rows.map((r) => ({
      date: r.date,
      item: r.item,
      amountPaise: r.amountPaise,
      category: r.category,
    })),
    [
      { date: '2026-11-09', item: 'Milk', amountPaise: 1000, category: 'Groceries' },
      { date: '2026-11-09', item: 'Bun Kebab', amountPaise: 2500, category: 'Snacks & Drinks' },
    ]
  );

  assert.equal(result.skipped.length, 1);
  assert.equal(result.skipped[0].rawLine, 'Total Spending = 45.');
});

test('parseNotesText handles multiple dates, +/- sums, skip prefixes, and invalid lines', () => {
  const multiNote = `Month Budget = 8180
Remaining = 5000
8 Nov
1. Metro Round Ticket = 14+10
2. random gibberish line
9 November
1) Tea 15
2. Milk = 0
Total = 39`;

  const result = parseNotesText(multiNote, { year: 2026 });
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].date, '2026-11-08');
  assert.equal(result.rows[0].item, 'Metro Round Ticket');
  assert.equal(result.rows[0].amountPaise, 2400);
  assert.equal(result.rows[0].category, 'Transport');

  assert.equal(result.rows[1].date, '2026-11-09');
  assert.equal(result.rows[1].item, 'Tea');
  assert.equal(result.rows[1].amountPaise, 1500);
  assert.equal(result.rows[1].category, 'Snacks & Drinks');

  // Skipped: Month Budget, Remaining, random gibberish, Milk = 0, Total = 39
  assert.equal(result.skipped.length, 5);
});

test('parseNoteDateHeading validates calendar dates and respects selected year', () => {
  assert.equal(parseNoteDateHeading('9 November', 2026), '2026-11-09');
  assert.equal(parseNoteDateHeading('9th Nov:', 2025), '2025-11-09');
  assert.equal(parseNoteDateHeading('November 9', 2026), '2026-11-09');
  assert.equal(parseNoteDateHeading('31 November', 2026), null);
  assert.equal(parseNoteDateHeading('29 February', 2025), null);
  assert.equal(parseNoteDateHeading('29 February', 2024), '2024-02-29');
});

test('partitionDuplicateEntries skips duplicates matching same date + item + amount', () => {
  const candidates = [
    { date: '2026-11-09', item: 'milk', amountPaise: 1000 }, // duplicate of existing Milk
    { date: '2026-11-09', item: 'Milk', amountPaise: 1400 }, // different amount -> unique
    { date: '2026-11-09', item: 'Bun Kebab', amountPaise: 2500 }, // duplicate of existing
    { date: '2026-11-09', item: 'Chai', amountPaise: 1500 }, // unique
    { date: '2026-11-09', item: 'Chai', amountPaise: 1500 }, // duplicate within batch
  ];

  const { unique, duplicateCount } = partitionDuplicateEntries(candidates, SAMPLE_EXPENSES);
  assert.equal(duplicateCount, 3);
  assert.equal(unique.length, 2);
  assert.equal(unique[0].amountPaise, 1400);
  assert.equal(unique[1].item, 'Chai');
});

test('buildExpensesCsv outputs date,item,category,amount with pure numeric amounts for Google Sheets', () => {
  const csv = buildExpensesCsv(SAMPLE_EXPENSES);
  const lines = csv.split('\r\n');
  assert.equal(lines[0], 'date,item,category,amount');
  assert.equal(lines[1], '2026-11-10,"Face wash, Mint",Personal & Household,149.50');
  assert.equal(lines[2], '2026-11-09,Bun Kebab,Snacks & Drinks,25');
  assert.equal(lines[3], '2026-11-09,Milk,Groceries,10');
});

test('JSON backup and parseBackupJson round-trip preserves settings and expenses accurately', () => {
  const expensesWithNote: Expense[] = [
    { ...SAMPLE_EXPENSES[0], note: 'Morning packet from dairy' },
    ...SAMPLE_EXPENSES.slice(1),
  ];
  const backup = buildBackupPayload(SAMPLE_SETTINGS, expensesWithNote, '2026-11-27T10:00:00.000Z');
  const serialized = JSON.stringify(backup, null, 2);
  const parsed = parseBackupJson(serialized);

  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.backup.settings.monthlyBudgetPaise, 818_000);
    assert.equal(parsed.backup.settings.cycleStartDay, 10);
    assert.equal(parsed.backup.settings.categories.length, 4);
    assert.equal(parsed.backup.settings.favorites.length, 1);
    assert.equal(parsed.backup.settings.learnedCategories.poha, 'Mess & Meals');
    assert.equal(parsed.backup.expenses.length, 3);
    assert.equal(
      parsed.backup.expenses.find((expense) => expense.id === 'exp-1')?.note,
      'Morning packet from dairy'
    );
    assert.equal(parsed.totalPaise, 18_450);
    assert.equal(parsed.earliestDate, '2026-11-09');
    assert.equal(parsed.latestDate, '2026-11-10');
    assert.equal(parsed.skippedInvalidExpenses, 0);
  }

  // Rejects invalid / unrelated JSON
  const invalid = parseBackupJson('{"hello":"world"}');
  assert.equal(invalid.ok, false);
});

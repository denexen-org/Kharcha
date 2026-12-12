import test from 'node:test';
import assert from 'node:assert/strict';
import { runMoneySelfTests } from './moneySelfTests';
import {
  calculateMoneyOverview,
  getDefaultSpendableForKind,
  getEarliestAnchorDate,
  resolveDefaultPotId,
} from './moneyPots';
import type { MoneyMovement, MoneyPot } from '../types/models';

test('all 14 built-in money & budget self-test cases pass', () => {
  const results = runMoneySelfTests();
  assert.ok(results.length >= 12);
  for (const result of results) {
    assert.equal(
      result.passed,
      true,
      `Money self-test "${result.id}" failed: expected=${result.expectedSummary}, actual=${result.actualSummary}`
    );
  }
});

test('received movements increase target pot balance and respect anchorDate & anchorSetAt', () => {
  const main: MoneyPot = {
    id: 'main',
    name: 'Main account',
    kind: 'account',
    anchorBalancePaise: 100_000,
    anchorDate: '2026-12-05',
    anchorSetAt: '2026-12-05T10:00:00.000Z',
    spendable: true,
    archived: false,
    isDefault: true,
    createdAt: '2026-12-05T10:00:00.000Z',
    updatedAt: '2026-12-05T10:00:00.000Z',
  };

  const movements: MoneyMovement[] = [
    {
      id: 'm-before',
      date: '2026-12-05',
      type: 'received',
      toPotId: 'main',
      amountPaise: 50_000,
      createdAt: '2026-12-05T09:00:00.000Z', // before anchorSetAt -> ignored
    },
    {
      id: 'm-after',
      date: '2026-12-05',
      type: 'received',
      toPotId: 'main',
      amountPaise: 250_000,
      createdAt: '2026-12-05T11:00:00.000Z', // after anchorSetAt -> counted
    },
    {
      id: 'm-next-day',
      date: '2026-12-06',
      type: 'received',
      toPotId: 'main',
      amountPaise: 50_000,
      createdAt: '2026-12-06T08:00:00.000Z',
    },
  ];

  const overview = calculateMoneyOverview({
    pots: [main],
    movements,
    expenses: [],
    todayDate: '2026-12-06',
  });

  assert.equal(overview.remainingBalancePaise, 400_000);
  assert.equal(overview.earliestAnchorDate, '2026-12-05');
});

test('getEarliestAnchorDate ignores archived pots and resolves default pot safely', () => {
  const pots: MoneyPot[] = [
    {
      id: 'old',
      name: 'Old bank',
      kind: 'account',
      anchorBalancePaise: 50_000,
      anchorDate: '2026-01-01',
      anchorSetAt: '2026-01-01T00:00:00.000Z',
      spendable: true,
      archived: true,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    },
    {
      id: 'cash',
      name: 'Cash',
      kind: 'cash',
      anchorBalancePaise: 20_000,
      anchorDate: '2026-12-08',
      anchorSetAt: '2026-12-08T00:00:00.000Z',
      spendable: true,
      archived: false,
      createdAt: '2026-12-08T00:00:00.000Z',
      updatedAt: '2026-12-08T00:00:00.000Z',
    },
    {
      id: 'main',
      name: 'Main account',
      kind: 'account',
      anchorBalancePaise: 200_000,
      anchorDate: '2026-12-03',
      anchorSetAt: '2026-12-03T00:00:00.000Z',
      spendable: true,
      archived: false,
      isDefault: true,
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
    },
  ];

  assert.equal(getEarliestAnchorDate(pots), '2026-12-03');
  assert.equal(resolveDefaultPotId(pots), 'main');
  assert.equal(getDefaultSpendableForKind('savings'), false);
  assert.equal(getDefaultSpendableForKind('account'), true);
  assert.equal(getDefaultSpendableForKind('cash'), true);
  assert.equal(getDefaultSpendableForKind('other'), true);
});

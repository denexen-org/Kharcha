import type { Expense, FavoriteItem } from '../types/models';

export const SAMPLE_FAVORITES: FavoriteItem[] = [
  { id: 'fav-milk', label: 'Milk', defaultAmountPaise: 1000, category: 'Groceries' },
  { id: 'fav-biscuit', label: 'Biscuit', defaultAmountPaise: 1000, category: 'Snacks & Drinks' },
  { id: 'fav-metro', label: 'Metro Round', defaultAmountPaise: 2800, category: 'Transport' },
  { id: 'fav-auto', label: 'Auto', defaultAmountPaise: 3000, category: 'Transport' },
  { id: 'fav-bus', label: 'Bus', defaultAmountPaise: 2000, category: 'Transport' },
  { id: 'fav-tea', label: 'Tea', defaultAmountPaise: 1500, category: 'Snacks & Drinks' },
];

export function createSampleExpenses(todayIso: string): Expense[] {
  const now = new Date().toISOString();
  return [
    {
      id: 'exp-1',
      date: todayIso,
      item: 'Mess Monthly Pass',
      amountPaise: 115000,
      category: 'Mess & Meals',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'exp-2',
      date: todayIso,
      item: 'Metro Round Ticket',
      amountPaise: 2800,
      amountNote: '14+14',
      category: 'Transport',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'exp-3',
      date: todayIso,
      item: 'Auto to College',
      amountPaise: 3000,
      category: 'Transport',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'exp-4',
      date: todayIso,
      item: 'Milk',
      amountPaise: 1000,
      category: 'Groceries',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'exp-5',
      date: todayIso,
      item: 'Tea & Biscuit',
      amountPaise: 1600,
      category: 'Snacks & Drinks',
      createdAt: now,
      updatedAt: now,
    },
  ];
}

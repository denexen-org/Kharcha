import type { Expense, ExpenseCategory, FavoriteItem } from '../types/models';
import { subtractDaysIso } from '../utils/dates';
import { formatInr } from '../utils/money';
import { formatItemName, normalizeItemKey } from './parseExpense';

export const SMART_SUGGESTION_WINDOW_DAYS = 90;
export const SMART_SUGGESTION_MAX_RESULTS = 5;
export const AUTO_FAVORITES_WINDOW_DAYS = 30;
export const AUTO_FAVORITES_MAX_COUNT = 6;
export const HISTORY_SELF_TEST_COUNT = 8;

export interface HistoryItemStat {
  key: string;
  displayLabel: string;
  count: number;
  lastDate: string;
  lastCreatedAt: string;
  mostCommonAmountPaise: number;
  category: ExpenseCategory;
  potId?: string;
}

export interface DisplayFavoriteChip extends FavoriteItem {
  isAuto: boolean;
  itemKey: string;
  count30d?: number;
  potId?: string;
}

export interface QuickAddSuggestionContext {
  itemQuery: string;
  letterCount: number;
  hasUserAmount: boolean;
  userAmountRaw: string | null;
}

export interface HistorySelfTestResult {
  id: string;
  label: string;
  expectedSummary: string;
  actualSummary: string;
  passed: boolean;
}

interface AmountBucket {
  count: number;
  lastDate: string;
  lastCreatedAt: string;
}

interface ItemAccumulator {
  key: string;
  displayLabel: string;
  count: number;
  lastDate: string;
  lastCreatedAt: string;
  category: ExpenseCategory;
  potId?: string;
  amounts: Map<number, AmountBucket>;
}

function isNewerOccurrence(
  dateA: string,
  createdAtA: string,
  dateB: string,
  createdAtB: string
): boolean {
  if (dateA !== dateB) return dateA > dateB;
  return createdAtA > createdAtB;
}

/**
 * Formats integer paise as a clean numeric rupee token for Quick Add input (e.g. 1000 -> "10", 1250 -> "12.50").
 */
export function formatPaiseForQuickAdd(amountPaise: number): string {
  const safe = Number.isFinite(amountPaise) ? Math.max(1, Math.round(amountPaise)) : 100;
  if (safe % 100 === 0) {
    return String(safe / 100);
  }
  return (safe / 100).toFixed(2);
}

/**
 * Aggregates expenses within the last `windowDays` (inclusive of `todayDate`) by normalized item name.
 * Ranks items by frequency (desc), then recency (date desc, createdAt desc), then key (asc).
 * For each item, picks the most common amount (breaking ties by most recent occurrence).
 */
export function buildHistoryItemStats(
  expenses: ReadonlyArray<Expense>,
  todayDate: string,
  windowDays: number = SMART_SUGGESTION_WINDOW_DAYS
): HistoryItemStat[] {
  if (!expenses || expenses.length === 0) return [];

  const safeWindowDays = Math.max(1, Math.floor(windowDays));
  const startDate = subtractDaysIso(todayDate, safeWindowDays - 1);
  const grouped = new Map<string, ItemAccumulator>();

  for (const expense of expenses) {
    if (!expense || typeof expense.item !== 'string' || typeof expense.date !== 'string') {
      continue;
    }
    if (expense.date < startDate || expense.date > todayDate) {
      continue;
    }
    const roundedAmount = Math.round(expense.amountPaise);
    if (!Number.isFinite(roundedAmount) || roundedAmount <= 0) {
      continue;
    }

    const key = normalizeItemKey(expense.item);
    if (!key) continue;

    const label = formatItemName(expense.item) || expense.item.trim();
    const createdAt = typeof expense.createdAt === 'string' ? expense.createdAt : '';
    const existing = grouped.get(key);

    if (!existing) {
      const amounts = new Map<number, AmountBucket>();
      amounts.set(roundedAmount, {
        count: 1,
        lastDate: expense.date,
        lastCreatedAt: createdAt,
      });
      grouped.set(key, {
        key,
        displayLabel: label,
        count: 1,
        lastDate: expense.date,
        lastCreatedAt: createdAt,
        category: expense.category || 'Other',
        potId: expense.potId,
        amounts,
      });
    } else {
      existing.count += 1;
      if (isNewerOccurrence(expense.date, createdAt, existing.lastDate, existing.lastCreatedAt)) {
        existing.lastDate = expense.date;
        existing.lastCreatedAt = createdAt;
        existing.displayLabel = label;
        existing.category = expense.category || existing.category;
        existing.potId = expense.potId;
      }

      const amountBucket = existing.amounts.get(roundedAmount);
      if (!amountBucket) {
        existing.amounts.set(roundedAmount, {
          count: 1,
          lastDate: expense.date,
          lastCreatedAt: createdAt,
        });
      } else {
        amountBucket.count += 1;
        if (
          isNewerOccurrence(
            expense.date,
            createdAt,
            amountBucket.lastDate,
            amountBucket.lastCreatedAt
          )
        ) {
          amountBucket.lastDate = expense.date;
          amountBucket.lastCreatedAt = createdAt;
        }
      }
    }
  }

  const stats: HistoryItemStat[] = [];

  for (const acc of grouped.values()) {
    let bestAmount = 0;
    let bestCount = -1;
    let bestDate = '';
    let bestCreatedAt = '';

    for (const [amountPaise, bucket] of acc.amounts.entries()) {
      const isBetter =
        bucket.count > bestCount ||
        (bucket.count === bestCount &&
          isNewerOccurrence(bucket.lastDate, bucket.lastCreatedAt, bestDate, bestCreatedAt)) ||
        (bucket.count === bestCount &&
          bucket.lastDate === bestDate &&
          bucket.lastCreatedAt === bestCreatedAt &&
          amountPaise < bestAmount);

      if (isBetter) {
        bestAmount = amountPaise;
        bestCount = bucket.count;
        bestDate = bucket.lastDate;
        bestCreatedAt = bucket.lastCreatedAt;
      }
    }

    stats.push({
      key: acc.key,
      displayLabel: acc.displayLabel,
      count: acc.count,
      lastDate: acc.lastDate,
      lastCreatedAt: acc.lastCreatedAt,
      mostCommonAmountPaise: bestAmount,
      category: acc.category,
      potId: acc.potId,
    });
  }

  stats.sort((a, b) => {
    if (b.count !== a.count) return b.count - a.count;
    if (b.lastDate !== a.lastDate) return b.lastDate.localeCompare(a.lastDate);
    if (b.lastCreatedAt !== a.lastCreatedAt) {
      return b.lastCreatedAt.localeCompare(a.lastCreatedAt);
    }
    return a.key.localeCompare(b.key);
  });

  return stats;
}

function isCurrencyWord(token: string): boolean {
  return /^(?:₹|rs\.?|inr)$/i.test(token.trim());
}

function looksLikeNumericChunk(token: string): boolean {
  const stripped = token
    .trim()
    .replace(/\.+$/, '')
    .replace(/^(?:₹|rs\.?|inr)/i, '')
    .replace(/(?:₹|rs\.?|inr)\.?$/i, '')
    .replace(/[₹,]/g, '');
  if (!stripped) return false;
  return /\d/.test(stripped) && /^[0-9.+\-*/()]+$/.test(stripped);
}

function isOperatorToken(token: string): boolean {
  return token === '+' || token === '-';
}

function countLetters(text: string): number {
  const matches = text.match(/\p{L}/gu);
  return matches ? matches.length : 0;
}

/**
 * Separates the item text query from any user-typed amount in Quick Add so smart suggestions
 * can match while preserving a custom amount the user has already typed.
 */
export function extractQuickAddSuggestionContext(rawInput: string): QuickAddSuggestionContext {
  const trimmed = typeof rawInput === 'string' ? rawInput.trim() : '';
  if (!trimmed) {
    return { itemQuery: '', letterCount: 0, hasUserAmount: false, userAmountRaw: null };
  }

  // 1. Check explicit separators ('=', ':', or spaced ' - ' / ' – ' / ' — ')
  const eqIndex = trimmed.lastIndexOf('=');
  if (eqIndex !== -1) {
    const left = trimmed.slice(0, eqIndex).trim();
    const right = trimmed.slice(eqIndex + 1).trim();
    const hasAmount = /\d/.test(right);
    return {
      itemQuery: left,
      letterCount: countLetters(left),
      hasUserAmount: hasAmount,
      userAmountRaw: hasAmount ? right : null,
    };
  }

  const colonIndex = trimmed.lastIndexOf(':');
  if (colonIndex !== -1) {
    const left = trimmed.slice(0, colonIndex).trim();
    const right = trimmed.slice(colonIndex + 1).trim();
    const hasAmount = /\d/.test(right);
    return {
      itemQuery: left,
      letterCount: countLetters(left),
      hasUserAmount: hasAmount,
      userAmountRaw: hasAmount ? right : null,
    };
  }

  const spacedDashRe = /\s+[-–—]\s+/g;
  let lastDash: RegExpExecArray | null = null;
  let dashMatch = spacedDashRe.exec(trimmed);
  while (dashMatch !== null) {
    lastDash = dashMatch;
    dashMatch = spacedDashRe.exec(trimmed);
  }
  if (lastDash && lastDash.index > 0) {
    const left = trimmed.slice(0, lastDash.index).trim();
    const right = trimmed.slice(lastDash.index + lastDash[0].length).trim();
    const leftTokens = left.split(/\s+/);
    const lastLeftToken = leftTokens[leftTokens.length - 1] ?? '';
    if (!looksLikeNumericChunk(lastLeftToken) && !isCurrencyWord(lastLeftToken)) {
      const hasAmount = /\d/.test(right);
      return {
        itemQuery: left,
        letterCount: countLetters(left),
        hasUserAmount: hasAmount,
        userAmountRaw: hasAmount ? right : null,
      };
    }
  }

  // 2. Token-based trailing or leading amount detection
  const tokens = trimmed.split(/\s+/);

  // Trailing amount (e.g. "mi 25", "mi ₹25", "mi rs. 25", "mi 10+15")
  let splitIndex = tokens.length;
  let numericEndIndex = tokens.length;

  if (
    numericEndIndex >= 2 &&
    isCurrencyWord(tokens[numericEndIndex - 1]) &&
    looksLikeNumericChunk(tokens[numericEndIndex - 2])
  ) {
    numericEndIndex -= 1;
  }

  if (numericEndIndex > 0 && looksLikeNumericChunk(tokens[numericEndIndex - 1])) {
    splitIndex = numericEndIndex - 1;
    while (splitIndex > 0) {
      const prev = tokens[splitIndex - 1];
      const curr = tokens[splitIndex];

      if (isCurrencyWord(prev)) {
        splitIndex -= 1;
        continue;
      }
      if (isOperatorToken(prev)) {
        if (splitIndex - 2 >= 0 && looksLikeNumericChunk(tokens[splitIndex - 2])) {
          splitIndex -= 2;
          continue;
        }
        if (
          splitIndex - 3 >= 0 &&
          isCurrencyWord(tokens[splitIndex - 2]) &&
          looksLikeNumericChunk(tokens[splitIndex - 3])
        ) {
          splitIndex -= 3;
          continue;
        }
        splitIndex -= 1;
        break;
      }
      if (looksLikeNumericChunk(prev) && /[+-]$/.test(prev) && looksLikeNumericChunk(curr)) {
        splitIndex -= 1;
        continue;
      }
      if (looksLikeNumericChunk(prev) && /^[+-]/.test(curr)) {
        splitIndex -= 1;
        continue;
      }
      break;
    }
  }

  if (splitIndex > 0 && splitIndex < tokens.length) {
    const itemPart = tokens.slice(0, splitIndex).join(' ').trim();
    const amountPart = tokens.slice(splitIndex).join(' ').trim();
    return {
      itemQuery: itemPart,
      letterCount: countLetters(itemPart),
      hasUserAmount: /\d/.test(amountPart),
      userAmountRaw: /\d/.test(amountPart) ? amountPart : null,
    };
  }

  // Leading amount (e.g. "25 mi", "₹25 mi", "rs 25 mi")
  let leadIndex = 0;
  if (tokens.length >= 2 && isCurrencyWord(tokens[0]) && looksLikeNumericChunk(tokens[1])) {
    leadIndex = 1;
  }

  if (leadIndex < tokens.length && looksLikeNumericChunk(tokens[leadIndex])) {
    let endIndex = leadIndex + 1;
    while (endIndex < tokens.length) {
      const next = tokens[endIndex];
      const prev = tokens[endIndex - 1];
      if (isCurrencyWord(next)) {
        endIndex += 1;
        continue;
      }
      if (isOperatorToken(next)) {
        if (endIndex + 1 < tokens.length && looksLikeNumericChunk(tokens[endIndex + 1])) {
          endIndex += 2;
          continue;
        }
        if (
          endIndex + 2 < tokens.length &&
          isCurrencyWord(tokens[endIndex + 1]) &&
          looksLikeNumericChunk(tokens[endIndex + 2])
        ) {
          endIndex += 3;
          continue;
        }
      }
      if (looksLikeNumericChunk(prev) && /[+-]$/.test(prev) && looksLikeNumericChunk(next)) {
        endIndex += 1;
        continue;
      }
      if (looksLikeNumericChunk(next) && /^[+-]/.test(next)) {
        endIndex += 1;
        continue;
      }
      break;
    }

    if (endIndex < tokens.length) {
      const amountPart = tokens.slice(0, endIndex).join(' ').trim();
      const itemPart = tokens.slice(endIndex).join(' ').trim();
      return {
        itemQuery: itemPart,
        letterCount: countLetters(itemPart),
        hasUserAmount: /\d/.test(amountPart),
        userAmountRaw: /\d/.test(amountPart) ? amountPart : null,
      };
    }

    return { itemQuery: '', letterCount: 0, hasUserAmount: true, userAmountRaw: trimmed };
  }

  return {
    itemQuery: trimmed,
    letterCount: countLetters(trimmed),
    hasUserAmount: false,
    userAmountRaw: null,
  };
}

function splitWords(normalizedText: string): string[] {
  return normalizedText
    .split(/[\s/&,+()-]+/)
    .map((w) => w.trim())
    .filter(Boolean);
}

/**
 * Matches up to `limit` past items where any word starts with the query (case-insensitive),
 * preserving the frequency-then-recency order of `stats`. Requires 2+ letters in the item query.
 */
export function matchSmartSuggestions(
  stats: ReadonlyArray<HistoryItemStat>,
  rawInput: string,
  limit: number = SMART_SUGGESTION_MAX_RESULTS
): HistoryItemStat[] {
  if (!stats || stats.length === 0) return [];
  const context = extractQuickAddSuggestionContext(rawInput);
  if (context.letterCount < 2) return [];

  const normalizedQuery = normalizeItemKey(context.itemQuery);
  if (!normalizedQuery) return [];
  const queryTokens = splitWords(normalizedQuery);
  if (queryTokens.length === 0) return [];

  const matches: HistoryItemStat[] = [];
  for (const stat of stats) {
    const words = splitWords(stat.key);
    if (words.length === 0) continue;

    const matched =
      queryTokens.length === 1
        ? words.some((word) => word.startsWith(queryTokens[0]))
        : queryTokens.every((token) => words.some((word) => word.startsWith(token)));

    if (matched) {
      matches.push(stat);
      if (matches.length >= limit) break;
    }
  }

  return matches;
}

/**
 * Produces the Quick Add input text when the user taps a smart suggestion.
 * Preserves the user's own typed amount if they already included one; otherwise fills the most common amount.
 */
export function buildSuggestedInputValue(
  suggestion: HistoryItemStat,
  rawInput: string
): string {
  const context = extractQuickAddSuggestionContext(rawInput);
  if (context.hasUserAmount && context.userAmountRaw) {
    return `${suggestion.displayLabel} ${context.userAmountRaw}`;
  }
  return `${suggestion.displayLabel} ${formatPaiseForQuickAdd(suggestion.mostCommonAmountPaise)}`;
}

/**
 * Formats a smart suggestion label like "Milk · ₹10".
 */
export function formatSuggestionLabel(suggestion: HistoryItemStat): string {
  return `${suggestion.displayLabel} · ${formatInr(suggestion.mostCommonAmountPaise)}`;
}

export interface AutoFavoritesResult {
  pinnedChips: DisplayFavoriteChip[];
  autoChips: DisplayFavoriteChip[];
  mergedChips: DisplayFavoriteChip[];
  autoCandidates: DisplayFavoriteChip[];
}

/**
 * Combines pinned (manual) favorites with top 6 most frequent items of the last 30 days.
 * Pinned favorites always appear first; auto favorites omit duplicates of pinned items and hidden items.
 */
export function computeAutoFavorites(params: {
  stats30d: ReadonlyArray<HistoryItemStat>;
  pinnedFavorites: ReadonlyArray<FavoriteItem>;
  hiddenKeys: ReadonlyArray<string>;
  autoFavoritesEnabled: boolean;
  maxAuto?: number;
}): AutoFavoritesResult {
  const maxAuto = params.maxAuto ?? AUTO_FAVORITES_MAX_COUNT;
  const pinnedKeySet = new Set<string>();
  const pinnedChips: DisplayFavoriteChip[] = params.pinnedFavorites.map((fav) => {
    const key = normalizeItemKey(fav.label);
    if (key) pinnedKeySet.add(key);
    return {
      ...fav,
      isAuto: false,
      itemKey: key,
    };
  });

  const hiddenSet = new Set<string>(
    params.hiddenKeys.map((key) => normalizeItemKey(key)).filter(Boolean)
  );

  const autoCandidates: DisplayFavoriteChip[] = [];
  for (const stat of params.stats30d) {
    if (pinnedKeySet.has(stat.key) || hiddenSet.has(stat.key)) continue;
    autoCandidates.push({
      id: `auto:${stat.key}`,
      label: stat.displayLabel,
      defaultAmountPaise: stat.mostCommonAmountPaise,
      category: stat.category,
      potId: stat.potId,
      isAuto: true,
      itemKey: stat.key,
      count30d: stat.count,
    });
    if (autoCandidates.length >= maxAuto) break;
  }

  const autoChips = params.autoFavoritesEnabled ? autoCandidates : [];
  return {
    pinnedChips,
    autoChips,
    mergedChips: [...pinnedChips, ...autoChips],
    autoCandidates,
  };
}

function makeTestExpense(
  id: string,
  date: string,
  item: string,
  amountPaise: number,
  category: ExpenseCategory = 'Groceries',
  createdAt?: string
): Expense {
  const ts = createdAt ?? `${date}T10:00:00.000Z`;
  return {
    id,
    date,
    item,
    amountPaise,
    category,
    createdAt: ts,
    updatedAt: ts,
  };
}

/**
 * In-app self-test cases for smart suggestions ranking, most-common-amount mode,
 * word-start matching, user-amount precedence, and auto-favorites.
 */
export function runHistorySelfTests(): HistorySelfTestResult[] {
  const today = '2026-12-12';
  const results: HistorySelfTestResult[] = [];

  // 1. Five "Milk 10" entries -> typing "mi" offers "Milk · ₹10"
  {
    const expenses = [
      makeTestExpense('1', '2026-12-08', 'Milk', 1000),
      makeTestExpense('2', '2026-12-09', 'milk', 1000),
      makeTestExpense('3', '2026-12-10', 'MILK', 1000),
      makeTestExpense('4', '2026-12-11', 'Milk', 1000),
      makeTestExpense('5', '2026-12-12', 'Milk', 1000),
    ];
    const stats = buildHistoryItemStats(expenses, today, 90);
    const matches = matchSmartSuggestions(stats, 'mi');
    const firstLabel = matches[0] ? formatSuggestionLabel(matches[0]) : 'none';
    const passed =
      matches.length === 1 &&
      matches[0].count === 5 &&
      firstLabel === 'Milk · ₹10';
    results.push({
      id: 'hist-five-milk-mi',
      label: '5× "Milk 10" + typing "mi" offers "Milk · ₹10" (duplicates merged)',
      expectedSummary: '1 match · Milk · ₹10 (count=5)',
      actualSummary: `${matches.length} match · ${firstLabel} (count=${matches[0]?.count ?? 0})`,
      passed,
    });
  }

  // 2. Ranked by frequency first, then recency on ties
  {
    const expenses = [
      makeTestExpense('1', '2026-12-12', 'Mint tea', 1500, 'Snacks & Drinks'),
      makeTestExpense('2', '2026-12-01', 'Milk', 1000, 'Groceries'),
      makeTestExpense('3', '2026-12-02', 'Milk', 1000, 'Groceries'),
      makeTestExpense('4', '2026-12-03', 'Milk', 1000, 'Groceries'),
      makeTestExpense('5', '2026-12-10', 'Mithai', 5000, 'Snacks & Drinks'),
      makeTestExpense('6', '2026-12-11', 'Mithai', 5000, 'Snacks & Drinks'),
      makeTestExpense('7', '2026-12-05', 'Mineral water', 2000, 'Snacks & Drinks'),
      makeTestExpense('8', '2026-12-06', 'Mineral water', 2000, 'Snacks & Drinks'),
    ];
    const stats = buildHistoryItemStats(expenses, today, 90);
    const matches = matchSmartSuggestions(stats, 'mi');
    const actualOrder = matches.map((m) => m.displayLabel).join(' > ');
    const expectedOrder = 'Milk > Mithai > Mineral water > Mint tea';
    results.push({
      id: 'hist-ranking-freq-recency',
      label: 'Suggestions ranked by frequency first, then recency on ties',
      expectedSummary: expectedOrder,
      actualSummary: actualOrder,
      passed: actualOrder === expectedOrder,
    });
  }

  // 3. Most common amount chosen when amounts vary (and tie breaks by most recent)
  {
    const expenses = [
      makeTestExpense('1', '2026-12-01', 'Tea', 1000, 'Snacks & Drinks'),
      makeTestExpense('2', '2026-12-02', 'Tea', 1500, 'Snacks & Drinks'),
      makeTestExpense('3', '2026-12-03', 'Tea', 1000, 'Snacks & Drinks'),
      makeTestExpense('4', '2026-12-04', 'Tea', 2000, 'Snacks & Drinks'),
      makeTestExpense('5', '2026-12-01', 'Auto', 2500, 'Transport'),
      makeTestExpense('6', '2026-12-10', 'Auto', 3000, 'Transport'),
    ];
    const stats = buildHistoryItemStats(expenses, today, 90);
    const tea = stats.find((s) => s.key === 'tea');
    const auto = stats.find((s) => s.key === 'auto');
    const passed =
      tea?.mostCommonAmountPaise === 1000 && auto?.mostCommonAmountPaise === 3000;
    results.push({
      id: 'hist-most-common-amount',
      label: 'Most common amount selected (ties pick most recent)',
      expectedSummary: 'Tea ₹10 (mode) · Auto ₹30 (recent tie-break)',
      actualSummary: `Tea ${tea ? formatInr(tea.mostCommonAmountPaise) : 'none'} · Auto ${auto ? formatInr(auto.mostCommonAmountPaise) : 'none'}`,
      passed,
    });
  }

  // 4. Word-start matching on any word (and rejects mid-word or <2 letters)
  {
    const expenses = [
      makeTestExpense('1', '2026-12-10', 'Bun Maska', 4000, 'Snacks & Drinks'),
      makeTestExpense('2', '2026-12-11', 'Milk', 1000, 'Groceries'),
    ];
    const stats = buildHistoryItemStats(expenses, today, 90);
    const secondWordMatch = matchSmartSuggestions(stats, 'ma');
    const midWordMatch = matchSmartSuggestions(stats, 'il');
    const singleLetter = matchSmartSuggestions(stats, 'm');
    const passed =
      secondWordMatch.length === 1 &&
      secondWordMatch[0].displayLabel === 'Bun Maska' &&
      midWordMatch.length === 0 &&
      singleLetter.length === 0;
    results.push({
      id: 'hist-word-start-matching',
      label: 'Matches start of any word after 2+ letters (ignores mid-word)',
      expectedSummary: '"ma" -> Bun Maska · "il" -> 0 · "m" -> 0',
      actualSummary: `"ma" -> ${secondWordMatch[0]?.displayLabel ?? 'none'} · "il" -> ${midWordMatch.length} · "m" -> ${singleLetter.length}`,
      passed,
    });
  }

  // 5. User-typed amount wins over suggested default amount
  {
    const expenses = [makeTestExpense('1', '2026-12-12', 'Milk', 1000, 'Groceries')];
    const stats = buildHistoryItemStats(expenses, today, 90);
    const matches = matchSmartSuggestions(stats, 'mi 25');
    const filledWithUserAmount = matches[0]
      ? buildSuggestedInputValue(matches[0], 'mi 25')
      : '';
    const filledDefault = matches[0] ? buildSuggestedInputValue(matches[0], 'mi') : '';
    const passed = filledWithUserAmount === 'Milk 25' && filledDefault === 'Milk 10';
    results.push({
      id: 'hist-user-amount-wins',
      label: 'User-typed amount wins when picking a suggestion',
      expectedSummary: '"mi 25" -> "Milk 25" · "mi" -> "Milk 10"',
      actualSummary: `"mi 25" -> "${filledWithUserAmount}" · "mi" -> "${filledDefault}"`,
      passed,
    });
  }

  // 6. Cap smart suggestions at 5 results and ignore entries older than 90 days
  {
    const expenses = [
      makeTestExpense('1', '2026-12-12', 'Chai one', 1000, 'Snacks & Drinks'),
      makeTestExpense('2', '2026-12-11', 'Chai two', 1000, 'Snacks & Drinks'),
      makeTestExpense('3', '2026-12-10', 'Chai three', 1000, 'Snacks & Drinks'),
      makeTestExpense('4', '2026-12-09', 'Chai four', 1000, 'Snacks & Drinks'),
      makeTestExpense('5', '2026-12-08', 'Chai five', 1000, 'Snacks & Drinks'),
      makeTestExpense('6', '2026-12-07', 'Chai six', 1000, 'Snacks & Drinks'),
      makeTestExpense('7', '2026-06-01', 'Chai ancient', 1000, 'Snacks & Drinks'),
    ];
    const stats = buildHistoryItemStats(expenses, today, 90);
    const matches = matchSmartSuggestions(stats, 'ch');
    const hasAncient = stats.some((s) => s.key === 'chai ancient');
    const passed = matches.length === 5 && !hasAncient;
    results.push({
      id: 'hist-cap-and-window',
      label: 'Caps suggestions at 5 and scopes index to last 90 days',
      expectedSummary: '5 matches · 90+ day entry excluded',
      actualSummary: `${matches.length} matches · ancientExcluded=${!hasAncient}`,
      passed,
    });
  }

  // 7. Auto favorites: pinned first, then top 6 of last 30 days, excluding pinned & hidden
  {
    const expenses = [
      makeTestExpense('1', '2026-12-12', 'Milk', 1000, 'Groceries'),
      makeTestExpense('2', '2026-12-11', 'Milk', 1000, 'Groceries'),
      makeTestExpense('3', '2026-12-10', 'Chai', 1500, 'Snacks & Drinks'),
      makeTestExpense('4', '2026-12-09', 'Chai', 1500, 'Snacks & Drinks'),
      makeTestExpense('5', '2026-12-08', 'Auto', 3000, 'Transport'),
      makeTestExpense('6', '2026-12-07', 'Bread', 4000, 'Groceries'),
      makeTestExpense('7', '2026-10-01', 'Old item', 5000, 'Other'), // >30 days ago
    ];
    const stats30d = buildHistoryItemStats(expenses, today, 30);
    const pinned: FavoriteItem[] = [
      { id: 'fav-1', label: 'Milk', defaultAmountPaise: 1000, category: 'Groceries' },
    ];
    const auto = computeAutoFavorites({
      stats30d,
      pinnedFavorites: pinned,
      hiddenKeys: ['chai'],
      autoFavoritesEnabled: true,
    });
    const labels = auto.mergedChips.map((c) => c.label).join(', ');
    const passed =
      auto.pinnedChips.length === 1 &&
      auto.autoChips.length === 2 &&
      labels === 'Milk, Auto, Bread';
    results.push({
      id: 'hist-auto-favorites-merge',
      label: 'Auto favorites show pinned first, skip duplicates & hidden, 30-day window',
      expectedSummary: 'Milk, Auto, Bread (Chai hidden, Old item >30d)',
      actualSummary: labels,
      passed,
    });
  }

  // 8. Empty history handles gracefully with zero errors
  {
    const stats = buildHistoryItemStats([], today, 90);
    const matches = matchSmartSuggestions(stats, 'mi');
    const auto = computeAutoFavorites({
      stats30d: stats,
      pinnedFavorites: [],
      hiddenKeys: [],
      autoFavoritesEnabled: true,
    });
    const passed = stats.length === 0 && matches.length === 0 && auto.mergedChips.length === 0;
    results.push({
      id: 'hist-empty-safe',
      label: 'Empty history returns empty suggestions & auto favorites cleanly',
      expectedSummary: '0 stats · 0 matches · 0 chips',
      actualSummary: `${stats.length} stats · ${matches.length} matches · ${auto.mergedChips.length} chips`,
      passed,
    });
  }

  return results;
}

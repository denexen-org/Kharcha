import type {
  CategoryRule,
  DefaultExpenseCategory,
  ExpenseCategory,
  LearnedCategoryMap,
} from '../types/models';
import { MAX_AMOUNT_PAISE } from './validation';

export const MAX_ITEM_LENGTH = 60;
export const CONFIRM_THRESHOLD_PAISE = 10_000_000; // ₹1,00,000
export { MAX_AMOUNT_PAISE };

const SEED_CATEGORY_KEYWORDS: Record<Exclude<DefaultExpenseCategory, 'Other'>, string[]> = {
  'Mess & Meals': ['mess', 'breakfast', 'lunch', 'dinner', 'thali'],
  'Snacks & Drinks': [
    'tea',
    'chai',
    'biscuit',
    'bun',
    'samosa',
    'chips',
    'pepsi',
    'juice',
    'maggie',
    'burger',
    'chocolate',
    'ice cream',
    'peanut',
    'kebab',
    'shawarma',
    'sandwich',
    'chole',
    'fried rice',
    'banana',
  ],
  Groceries: ['milk', 'bread', 'sugar', 'curd'],
  Transport: ['metro', 'bus', 'auto', 'fare', 'rickshaw', 'cab', 'pass'],
  'Rent & Bills': ['rent', 'electricity', 'recharge', 'wifi'],
  Shopping: ['jeans', 'bag', 'shirt', 'shoes'],
  'Personal & Household': ['face wash', 'shave', 'gillette', 'soap', 'surf'],
  Study: ['notebook', 'pen', 'print'],
  'Fun & Trips': ['trip', 'movie', 'park'],
};

export const SEED_CATEGORY_RULES: CategoryRule[] = (
  Object.entries(SEED_CATEGORY_KEYWORDS) as [Exclude<DefaultExpenseCategory, 'Other'>, string[]][]
).flatMap(([category, keywords]) =>
  keywords.map((keyword) => ({
    keyword,
    category,
  }))
);

export type ParseErrorReason =
  | 'empty'
  | 'no-item'
  | 'no-amount'
  | 'invalid-amount'
  | 'non-positive'
  | 'amount-too-large'
  | 'item-too-long';

export interface ParsedExpenseSuccess {
  ok: true;
  item: string;
  amountPaise: number;
  amountNote?: string;
  category: ExpenseCategory;
  needsConfirmation: boolean;
}

export interface ParsedExpenseError {
  ok: false;
  error: string;
  reason: ParseErrorReason;
}

export type ParseExpenseResult = ParsedExpenseSuccess | ParsedExpenseError;

export interface ParseExpenseOptions {
  rules?: CategoryRule[];
  learnedCategories?: LearnedCategoryMap;
}

export function normalizeItemKey(item: string): string {
  return item.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function formatItemName(rawItem: string): string {
  const collapsed = rawItem.replace(/\s+/g, ' ').trim();
  if (!collapsed) return '';
  const chars = Array.from(collapsed);
  chars[0] = chars[0].toLocaleUpperCase();
  return chars.join('');
}

export function inferExpenseCategory(
  item: string,
  rules: CategoryRule[] = SEED_CATEGORY_RULES,
  learnedCategories: LearnedCategoryMap = {}
): ExpenseCategory {
  const key = normalizeItemKey(item);
  if (!key) return 'Other';

  const remembered = learnedCategories[key];
  if (remembered) {
    return remembered;
  }

  for (const rule of rules) {
    const keyword = rule.keyword.trim().toLowerCase();
    if (keyword && key.includes(keyword)) {
      return rule.category;
    }
  }

  return 'Other';
}

interface AmountEvalSuccess {
  ok: true;
  paise: number;
  note?: string;
}

interface AmountEvalError {
  ok: false;
  reason: 'invalid-amount' | 'non-positive' | 'amount-too-large';
}

/**
 * Strips standalone or attached currency markers (₹, rs, rs., inr) around numbers in an amount expression.
 */
function stripCurrencyMarkers(rawExpression: string): string {
  return rawExpression
    .trim()
    .replace(/\.+$/, '')
    .replace(/(?:^|[\s+-])(?:rs\.?|inr)(?=\s*\d|\s*$)/gi, (match) => {
      const first = match[0];
      return first === '+' || first === '-' ? first : '';
    })
    .replace(/(?<=\d)\s*(?:rs\.?|inr)\b\.?/gi, '')
    .replace(/[₹,\s]+/g, '');
}

/**
 * Evaluates a simple +/- rupee expression (e.g. "10", "7+7", "14 + 10", "50-10", "₹15", "rs. 15", "15rs", "149.50").
 * Supports only + and -, ignores spaces, ₹/Rs/INR markers, commas, and trailing full stops.
 */
export function evaluatePlusMinusExpression(rawExpression: string): AmountEvalSuccess | AmountEvalError {
  const cleaned = stripCurrencyMarkers(rawExpression);

  if (!cleaned) {
    return { ok: false, reason: 'invalid-amount' };
  }

  // Allow only digits, decimal points, '+', and '-'
  if (!/^[0-9.+-]+$/.test(cleaned)) {
    return { ok: false, reason: 'invalid-amount' };
  }

  let index = 0;
  let totalPaise = 0;
  let operandCount = 0;
  const noteParts: string[] = [];

  while (index < cleaned.length) {
    let sign = 1;
    if (cleaned[index] === '+' || cleaned[index] === '-') {
      sign = cleaned[index] === '-' ? -1 : 1;
      index += 1;
    } else if (operandCount > 0) {
      return { ok: false, reason: 'invalid-amount' };
    }

    const start = index;
    while (index < cleaned.length && cleaned[index] !== '+' && cleaned[index] !== '-') {
      index += 1;
    }

    const numToken = cleaned.slice(start, index);
    if (!/^\d+(?:\.\d{1,2})?$/.test(numToken)) {
      return { ok: false, reason: 'invalid-amount' };
    }

    const numericValue = Number(numToken);
    if (!Number.isFinite(numericValue)) {
      return { ok: false, reason: 'invalid-amount' };
    }
    if (numericValue > 1_000_000_000) {
      return { ok: false, reason: 'amount-too-large' };
    }

    const paise = Math.round(numericValue * 100);
    totalPaise += sign * paise;

    if (operandCount === 0) {
      noteParts.push(sign === -1 ? `-${numToken}` : numToken);
    } else {
      noteParts.push(`${sign === -1 ? '-' : '+'}${numToken}`);
    }
    operandCount += 1;
  }

  if (operandCount === 0) {
    return { ok: false, reason: 'invalid-amount' };
  }

  if (totalPaise <= 0) {
    return { ok: false, reason: 'non-positive' };
  }

  if (totalPaise > MAX_AMOUNT_PAISE) {
    return { ok: false, reason: 'amount-too-large' };
  }

  return {
    ok: true,
    paise: totalPaise,
    note: operandCount > 1 ? noteParts.join('') : undefined,
  };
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

/**
 * Finds an explicit separator between item and amount:
 * - '=' (last occurrence)
 * - ':' (last occurrence)
 * - ' - ' / ' – ' / ' — ' (spaced dash where the left side does NOT end with a number,
 *   so "tea - 15" splits as item="tea", amount="15", while "milk 50 - 10" stays a subtraction sum
 *   and "tea -5" stays a negative amount rejection).
 */
function splitByExplicitSeparator(cleaned: string): { itemRaw: string; amountRaw: string } | null {
  const eqIndex = cleaned.lastIndexOf('=');
  if (eqIndex !== -1) {
    return {
      itemRaw: cleaned.slice(0, eqIndex).trim(),
      amountRaw: cleaned.slice(eqIndex + 1).trim(),
    };
  }

  const colonIndex = cleaned.lastIndexOf(':');
  if (colonIndex !== -1) {
    return {
      itemRaw: cleaned.slice(0, colonIndex).trim(),
      amountRaw: cleaned.slice(colonIndex + 1).trim(),
    };
  }

  const spacedDashRe = /\s+[-–—]\s+/g;
  let lastMatch: RegExpExecArray | null = null;
  let match: RegExpExecArray | null = spacedDashRe.exec(cleaned);
  while (match !== null) {
    lastMatch = match;
    match = spacedDashRe.exec(cleaned);
  }

  if (lastMatch && lastMatch.index > 0) {
    const left = cleaned.slice(0, lastMatch.index).trim();
    const right = cleaned.slice(lastMatch.index + lastMatch[0].length).trim();
    const leftTokens = left.split(/\s+/);
    const lastLeftToken = leftTokens[leftTokens.length - 1] ?? '';
    if (!looksLikeNumericChunk(lastLeftToken) && !isCurrencyWord(lastLeftToken)) {
      return { itemRaw: left, amountRaw: right };
    }
  }

  return null;
}

/**
 * Parses a quick-add expense string into a structured expense or a friendly validation error.
 * Never throws on arbitrary input.
 */
export function parseExpense(
  rawInput: unknown,
  options: ParseExpenseOptions = {}
): ParseExpenseResult {
  try {
    const safeText = typeof rawInput === 'string' ? rawInput : '';
    const cleaned = safeText.trim().replace(/\.+$/, '').trim();

    if (!cleaned) {
      return {
        ok: false,
        reason: 'empty',
        error: 'Type an item and amount, like "milk 10" or "metro 14+10".',
      };
    }

    let itemRaw = '';
    let amountRaw = '';

    const explicitSplit = splitByExplicitSeparator(cleaned);
    if (explicitSplit) {
      itemRaw = explicitSplit.itemRaw;
      amountRaw = explicitSplit.amountRaw;

      if (!itemRaw && !amountRaw) {
        return {
          ok: false,
          reason: 'no-item',
          error: 'Add an item name and amount, like "milk = 10".',
        };
      }
      if (!itemRaw) {
        return {
          ok: false,
          reason: 'no-item',
          error: 'Please include an item name before the amount, like "milk 10".',
        };
      }
      if (!amountRaw) {
        return {
          ok: false,
          reason: 'no-amount',
          error: 'Please add an amount after the item, like "milk 10".',
        };
      }
    } else {
      // Check if the entire string is a pure numeric/expression attempt with no item name (e.g. "10", "15", "₹15", "14+10", "-5")
      const wholeEval = evaluatePlusMinusExpression(cleaned);
      if (wholeEval.ok || wholeEval.reason === 'non-positive' || wholeEval.reason === 'amount-too-large') {
        return {
          ok: false,
          reason: 'no-item',
          error: 'Please include an item name before the amount, like "milk 10".',
        };
      }

      const tokens = cleaned.split(/\s+/);

      // 1. Scan tokens from the right (Item first, amount at end — e.g. "tea 15", "tea rs. 15", "tea 15rs", "bun maska and tea 65")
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

        // Continue walking left across "+ 14" / "- 10" / "14 +" / currency prefixes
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
            // Unary leading +/- before a number (e.g. "milk - 5" or "- 5")
            splitIndex -= 1;
            break;
          }

          // Handle cases like "milk 14+ 10" where previous token ends with + or -
          if (looksLikeNumericChunk(prev) && /[+-]$/.test(prev) && looksLikeNumericChunk(curr)) {
            splitIndex -= 1;
            continue;
          }

          // Handle cases like "milk 14 +10" where current token starts with + or -
          if (looksLikeNumericChunk(prev) && /^[+-]/.test(curr)) {
            splitIndex -= 1;
            continue;
          }

          break;
        }
      }

      if (splitIndex > 0 && splitIndex < tokens.length) {
        itemRaw = tokens.slice(0, splitIndex).join(' ').trim();
        amountRaw = tokens.slice(splitIndex).join(' ').trim();
      } else if (splitIndex === 0) {
        return {
          ok: false,
          reason: 'no-item',
          error: 'Please include an item name before the amount, like "milk 10".',
        };
      } else {
        // 2. Try leading amount (Amount first, item after — e.g. "15 tea", "₹15 tea", "rs. 15 tea", "15rs tea")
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
            amountRaw = tokens.slice(0, endIndex).join(' ').trim();
            itemRaw = tokens.slice(endIndex).join(' ').trim();
          } else {
            return {
              ok: false,
              reason: 'no-item',
              error: 'Please include an item name before the amount, like "milk 10".',
            };
          }
        } else {
          return {
            ok: false,
            reason: 'no-amount',
            error: 'Please include an amount, like "milk 10" or "metro 14+10".',
          };
        }
      }
    }

    const formattedItem = formatItemName(itemRaw);
    if (!formattedItem) {
      return {
        ok: false,
        reason: 'no-item',
        error: 'Please include an item name before the amount, like "milk 10".',
      };
    }

    if (Array.from(formattedItem).length > MAX_ITEM_LENGTH) {
      return {
        ok: false,
        reason: 'item-too-long',
        error: `Keep item names under ${MAX_ITEM_LENGTH} characters.`,
      };
    }

    const evaluated = evaluatePlusMinusExpression(amountRaw);
    if (!evaluated.ok) {
      if (evaluated.reason === 'non-positive') {
        return {
          ok: false,
          reason: 'non-positive',
          error: 'Amount must be more than ₹0.',
        };
      }
      if (evaluated.reason === 'amount-too-large') {
        return {
          ok: false,
          reason: 'amount-too-large',
          error: 'Amount cannot exceed ₹10,00,000.',
        };
      }
      return {
        ok: false,
        reason: 'invalid-amount',
        error: 'Amount can only use numbers, +, and - (for example, 14+10).',
      };
    }

    const category = inferExpenseCategory(
      formattedItem,
      options.rules ?? SEED_CATEGORY_RULES,
      options.learnedCategories ?? {}
    );

    return {
      ok: true,
      item: formattedItem,
      amountPaise: evaluated.paise,
      amountNote: evaluated.note,
      category,
      needsConfirmation: evaluated.paise > CONFIRM_THRESHOLD_PAISE,
    };
  } catch {
    return {
      ok: false,
      reason: 'invalid-amount',
      error: 'Could not read that entry. Try something like "milk 10".',
    };
  }
}

export interface ParserSelfTestCase {
  id: string;
  label?: string;
  input: string;
  learnedCategories?: LearnedCategoryMap;
  expected:
    | {
        ok: true;
        item: string;
        amountPaise: number;
        category: ExpenseCategory;
        needsConfirmation?: boolean;
      }
    | {
        ok: false;
        reason?: ParseErrorReason;
      };
}

export interface ParserSelfTestResult {
  testCase: ParserSelfTestCase;
  actual: ParseExpenseResult;
  passed: boolean;
}

const LONG_ITEM_61 = 'A'.repeat(61);

export const PARSER_SELF_TEST_CASES: ParserSelfTestCase[] = [
  {
    id: 'basic-space',
    input: 'milk 10',
    expected: { ok: true, item: 'Milk', amountPaise: 1000, category: 'Groceries' },
  },
  {
    id: 'equals-spaces',
    input: 'Milk = 10',
    expected: { ok: true, item: 'Milk', amountPaise: 1000, category: 'Groceries' },
  },
  {
    id: 'equals-tight',
    input: 'milk=10',
    expected: { ok: true, item: 'Milk', amountPaise: 1000, category: 'Groceries' },
  },
  {
    id: 'simple-sum',
    input: 'milk 7+7',
    expected: { ok: true, item: 'Milk', amountPaise: 1400, category: 'Groceries' },
  },
  {
    id: 'metro-sum-equals',
    input: 'metro round ticket = 14+10',
    expected: { ok: true, item: 'Metro round ticket', amountPaise: 2400, category: 'Transport' },
  },
  {
    id: 'auto-rickshaw-fare',
    input: 'Auto Rickshaw Fare = 30',
    expected: { ok: true, item: 'Auto Rickshaw Fare', amountPaise: 3000, category: 'Transport' },
  },
  {
    id: 'subtraction-trailing-dot',
    input: 'samosa = 50 - 10.',
    expected: { ok: true, item: 'Samosa', amountPaise: 4000, category: 'Snacks & Drinks' },
  },
  {
    id: 'extra-spaces-and-dot',
    input: '  chai   15.  ',
    expected: { ok: true, item: 'Chai', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'mess-meals',
    input: 'dinner thali 80',
    expected: { ok: true, item: 'Dinner thali', amountPaise: 8000, category: 'Mess & Meals' },
  },
  {
    id: 'personal-decimals',
    input: 'face wash = 149.50',
    expected: { ok: true, item: 'Face wash', amountPaise: 14950, category: 'Personal & Household' },
  },
  {
    id: 'bills-wifi',
    input: 'wifi recharge 499',
    expected: { ok: true, item: 'Wifi recharge', amountPaise: 49900, category: 'Rent & Bills' },
  },
  {
    id: 'study-notebook',
    input: 'notebook 45',
    expected: { ok: true, item: 'Notebook', amountPaise: 4500, category: 'Study' },
  },
  {
    id: 'fun-movie',
    input: 'movie 250',
    expected: { ok: true, item: 'Movie', amountPaise: 25000, category: 'Fun & Trips' },
  },
  {
    id: 'shopping-shoes',
    input: 'shoes = 1200',
    expected: { ok: true, item: 'Shoes', amountPaise: 120000, category: 'Shopping' },
  },
  {
    id: 'learned-override',
    label: 'Remembered category ("poha 25" -> Mess & Meals)',
    input: 'poha 25',
    learnedCategories: { poha: 'Mess & Meals' },
    expected: { ok: true, item: 'Poha', amountPaise: 2500, category: 'Mess & Meals' },
  },
  {
    id: 'confirm-over-lakh',
    input: 'laptop 150000',
    expected: {
      ok: true,
      item: 'Laptop',
      amountPaise: 15000000,
      category: 'Other',
      needsConfirmation: true,
    },
  },
  {
    id: 'invalid-no-amount',
    input: 'milk',
    expected: { ok: false, reason: 'no-amount' },
  },
  {
    id: 'invalid-no-item',
    input: '10',
    expected: { ok: false, reason: 'no-item' },
  },
  {
    id: 'invalid-zero',
    input: 'milk 0',
    expected: { ok: false, reason: 'non-positive' },
  },
  {
    id: 'invalid-negative-diff',
    input: 'milk 5-10',
    expected: { ok: false, reason: 'non-positive' },
  },
  {
    id: 'invalid-multiply',
    input: 'milk 10*2',
    expected: { ok: false, reason: 'invalid-amount' },
  },
  {
    id: 'invalid-too-long',
    label: '61-char item name + " 50"',
    input: `${LONG_ITEM_61} 50`,
    expected: { ok: false, reason: 'item-too-long' },
  },
  {
    id: 'invalid-empty',
    label: 'Empty / spaces',
    input: '   ',
    expected: { ok: false, reason: 'empty' },
  },
  {
    id: 'invalid-too-large',
    input: 'bike 1000001',
    expected: { ok: false, reason: 'amount-too-large' },
  },
  {
    id: 'emoji-safe',
    input: '☕ 15',
    expected: { ok: true, item: '☕', amountPaise: 1500, category: 'Other' },
  },
  // Forgiving quick-add parser formats
  {
    id: 'forgiving-tea-space',
    input: 'tea 15',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-tea-equals',
    input: 'tea = 15',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-amount-first',
    input: '15 tea',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-rupee-symbol-after',
    input: 'tea ₹15',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-rupee-symbol-first',
    input: '₹15 tea',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-rs-space',
    input: 'tea rs 15',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-rs-dot-space',
    input: 'tea rs. 15',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-rs-suffix',
    input: 'tea 15rs',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-dash-separator',
    input: 'tea - 15',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-colon-separator',
    input: 'tea: 15',
    expected: { ok: true, item: 'Tea', amountPaise: 1500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-metro-round-sum',
    input: 'metro round 14+10',
    expected: { ok: true, item: 'Metro round', amountPaise: 2400, category: 'Transport' },
  },
  {
    id: 'forgiving-multi-word-item',
    input: 'bun maska and tea 65',
    expected: { ok: true, item: 'Bun maska and tea', amountPaise: 6500, category: 'Snacks & Drinks' },
  },
  {
    id: 'forgiving-invalid-tea-only',
    input: 'tea',
    expected: { ok: false, reason: 'no-amount' },
  },
  {
    id: 'forgiving-invalid-amount-only',
    input: '15',
    expected: { ok: false, reason: 'no-item' },
  },
  {
    id: 'forgiving-invalid-tea-zero',
    input: 'tea 0',
    expected: { ok: false, reason: 'non-positive' },
  },
  {
    id: 'forgiving-invalid-tea-negative',
    input: 'tea -5',
    expected: { ok: false, reason: 'non-positive' },
  },
];

export function runParserSelfTest(
  cases: ParserSelfTestCase[] = PARSER_SELF_TEST_CASES
): ParserSelfTestResult[] {
  return cases.map((testCase) => {
    const actual = parseExpense(testCase.input, {
      learnedCategories: testCase.learnedCategories,
    });

    let passed = false;
    if (testCase.expected.ok) {
      const expectedConfirm = testCase.expected.needsConfirmation ?? false;
      passed =
        actual.ok &&
        actual.item === testCase.expected.item &&
        actual.amountPaise === testCase.expected.amountPaise &&
        actual.category === testCase.expected.category &&
        actual.needsConfirmation === expectedConfirm;
    } else {
      passed =
        !actual.ok &&
        (testCase.expected.reason === undefined || actual.reason === testCase.expected.reason);
    }

    return {
      testCase,
      actual,
      passed,
    };
  });
}

export const MAX_AMOUNT_RUPEES = 1_000_000; // ₹10,00,000
export const MAX_AMOUNT_PAISE = MAX_AMOUNT_RUPEES * 100; // 100,000,000 paise
export const MAX_ITEM_NAME_LENGTH = 60;
export const FAVORITE_DOUBLE_TAP_COOLDOWN_MS = 1000;

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Strictly validates that isoDate is YYYY-MM-DD and represents a real calendar date (2000..2100).
 */
export function isValidIsoDate(isoDate: string): boolean {
  if (typeof isoDate !== 'string') return false;
  const match = isoDate.match(ISO_DATE_RE);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

/**
 * Computes (toIso - fromIso) in whole calendar days, or null if either date is invalid.
 */
export function diffIsoDays(fromIso: string, toIso: string): number | null {
  if (!isValidIsoDate(fromIso) || !isValidIsoDate(toIso)) return null;
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

/**
 * Returns true if isoDate is more than 1 calendar day ahead of todayIst (Asia/Kolkata).
 */
export function isDateMoreThanOneDayInFuture(isoDate: string, todayIst: string): boolean {
  const diff = diffIsoDays(todayIst, isoDate);
  return diff !== null && diff > 1;
}

/**
 * Validates an expense amount in paise (> 0 and <= ₹10,00,000).
 * Returns a friendly error message or null when valid.
 */
export function validateExpenseAmountPaise(amountPaise: number): string | null {
  if (!Number.isFinite(amountPaise) || amountPaise <= 0) {
    return 'Amount must be more than ₹0.';
  }
  if (Math.round(amountPaise) > MAX_AMOUNT_PAISE) {
    return 'Amount cannot exceed ₹10,00,000.';
  }
  return null;
}

/**
 * Parses and validates a monthly budget text input in rupees (₹0 .. ₹10,00,000).
 */
export function validateBudgetRupeesInput(
  rawText: string
): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = rawText.trim().replace(/[₹,\s]+/g, '');
  if (cleaned === '') {
    return { ok: true, paise: 0 };
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    return { ok: false, error: 'Enter a valid monthly budget in ₹ (up to 2 decimal places).' };
  }
  const rupees = Number(cleaned);
  if (!Number.isFinite(rupees) || rupees < 0) {
    return { ok: false, error: 'Monthly budget cannot be negative.' };
  }
  const paise = Math.round(rupees * 100);
  if (paise > MAX_AMOUNT_PAISE) {
    return { ok: false, error: 'Monthly budget cannot exceed ₹10,00,000.' };
  }
  return { ok: true, paise };
}

/**
 * Parses and validates a signed pot balance in rupees (-₹10,00,000 .. ₹10,00,000, up to 2 decimals).
 */
export function validateSignedBalanceRupeesInput(
  rawText: string
): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = rawText.trim().replace(/[₹,\s]+/g, '');
  if (cleaned === '') {
    return { ok: false, error: 'Please enter a balance in ₹ (use 0 if empty).' };
  }
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    return {
      ok: false,
      error: 'Enter a valid amount in ₹ with up to 2 decimals (e.g. 5000, 0, or -250.50).',
    };
  }
  const rupees = Number(cleaned);
  if (!Number.isFinite(rupees)) {
    return { ok: false, error: 'Enter a valid balance in ₹.' };
  }
  const paise = Math.round(rupees * 100);
  if (Math.abs(paise) > MAX_AMOUNT_PAISE) {
    return { ok: false, error: 'Balance must be between -₹10,00,000 and ₹10,00,000.' };
  }
  return { ok: true, paise };
}

/**
 * Parses and validates a strictly positive rupee amount (> 0, <= ₹10,00,000, up to 2 decimals).
 */
export function validatePositiveRupeesInput(
  rawText: string
): { ok: true; paise: number } | { ok: false; error: string } {
  const cleaned = rawText.trim().replace(/[₹,\s]+/g, '');
  if (!cleaned) {
    return { ok: false, error: 'Please enter an amount in ₹.' };
  }
  if (cleaned.startsWith('-')) {
    return { ok: false, error: 'Amount must be greater than ₹0.' };
  }
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) {
    return {
      ok: false,
      error: 'Enter a valid amount with up to 2 decimals (e.g. 500 or 149.50).',
    };
  }
  const rupees = Number(cleaned);
  if (!Number.isFinite(rupees)) {
    return { ok: false, error: 'Enter a valid amount in ₹.' };
  }
  const paise = Math.round(rupees * 100);
  const capError = validateExpenseAmountPaise(paise);
  if (capError) {
    return { ok: false, error: capError };
  }
  return { ok: true, paise };
}

/**
 * Validates a cycle start day (integer 1..28).
 */
export function validateCycleStartDayInput(
  day: number
): { ok: true; day: number } | { ok: false; error: string } {
  if (!Number.isInteger(day) || day < 1 || day > 28) {
    return { ok: false, error: 'Cycle start day must be a whole number from 1 to 28.' };
  }
  return { ok: true, day };
}

/**
 * Guards against accidental double-taps on a favorite chip within cooldownMs (default 1000ms).
 * Mutates lastTapById with the accepted timestamp when allowed.
 */
export function shouldAllowFavoriteTap(
  lastTapById: Record<string, number>,
  favoriteId: string,
  nowMs: number,
  cooldownMs: number = FAVORITE_DOUBLE_TAP_COOLDOWN_MS
): boolean {
  const previous = lastTapById[favoriteId];
  if (previous !== undefined && nowMs - previous < cooldownMs) {
    return false;
  }
  lastTapById[favoriteId] = nowMs;
  return true;
}

/**
 * Keeps focused form inputs visible above the mobile soft keyboard without causing jank on desktop.
 */
export function keepInputVisibleOnMobile(element: HTMLElement | null): void {
  if (!element || typeof window === 'undefined') return;
  const isNarrowOrTouch =
    window.innerWidth < 768 ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches);
  if (!isNarrowOrTouch) return;

  window.setTimeout(() => {
    try {
      element.scrollIntoView({ block: 'center', behavior: 'smooth' });
    } catch {
      // Ignore environments without smooth scrollIntoView support
    }
  }, 180);
}

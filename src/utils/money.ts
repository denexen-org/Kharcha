const inrIntegerFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Formats integer paise into Indian Rupee notation (e.g. 123400 -> "₹1,234", 1250 -> "₹12.50").
 */
export function formatInr(amountPaise: number): string {
  const safePaise = Number.isFinite(amountPaise) ? Math.round(amountPaise) : 0;
  const isNegative = safePaise < 0;
  const absPaise = Math.abs(safePaise);
  const rupees = absPaise / 100;
  const hasPaise = absPaise % 100 !== 0;

  const formatted = hasPaise
    ? inrDecimalFormatter.format(rupees)
    : inrIntegerFormatter.format(rupees);

  return `${isNegative ? '-' : ''}₹${formatted}`;
}

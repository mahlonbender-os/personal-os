/** Full dollars and cents. No compact notation and no plus or minus sign. */
export function money(value: unknown): string {
  const n = parseFloat(String(value ?? ''));
  if (!Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(n));
}

export function signedMoney(value: unknown): string {
  const n = parseFloat(String(value ?? ''));
  if (!Number.isFinite(n)) return '—';
  const body = money(n);
  if (n > 0) return `+${body}`;
  if (n < 0) return `-${body}`;
  return body;
}

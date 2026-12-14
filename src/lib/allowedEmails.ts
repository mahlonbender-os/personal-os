/** Comma-separated allowlist from ALLOWED_EMAILS. Unset or empty fails closed. */
export function isAllowedEmail(email?: string | null): boolean {
  const raw = process.env.ALLOWED_EMAILS;
  if (typeof raw !== 'string' || !raw.trim()) return false;
  const allowed = raw
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part.length > 0);
  if (allowed.length === 0) return false;
  const value = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!value) return false;
  return allowed.includes(value);
}

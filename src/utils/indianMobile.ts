/**
 * An Indian mobile number as 10 digits, or null when it is not one.
 *
 * Spaces, dashes, brackets, a +91 / 91 country code and a leading 0 are dropped;
 * what is left must start with 6 to 9. The website applies the same rule. The
 * pass goes to this number on WhatsApp, so it must be a real mobile.
 */
export function indianMobile(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!/^\+?[\d\s()-]+$/.test(text)) return null;
  let digits = text.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0'))
    digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

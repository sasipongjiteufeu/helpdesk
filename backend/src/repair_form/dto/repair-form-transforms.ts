import type { TransformFnParams } from 'class-transformer';

/** Trims strings; leaves other values for the validators to reject. */
export const trimString = ({ value }: TransformFnParams) => (typeof value === 'string' ? value.trim() : value);

/** Trims strings and turns empty text into null (for optional fields). */
export const trimOrNull = ({ value }: TransformFnParams) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
};

/** Removes spaces and dashes from a phone number ("081-234-5678" -> "0812345678"); empty -> null. */
export const phoneDigitsOrNull = ({ value }: TransformFnParams) => {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') return value;
  const digits = value.replace(/[\s-]/g, '');
  return digits === '' ? null : digits;
};

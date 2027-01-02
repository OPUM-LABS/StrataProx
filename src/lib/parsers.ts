// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { z } from 'zod';

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

/** Builds a text-input parser from a Zod schema (input is trimmed first). */
export function zodParser<T>(
  schema: z.ZodType<T>,
  transform: (s: string) => unknown = (s) => s.trim(),
) {
  return (text: string): ParseResult<T> => {
    const r = schema.safeParse(transform(text));
    return r.success
      ? { ok: true, value: r.data }
      : { ok: false, error: r.error.issues[0]?.message ?? 'Invalid value' };
  };
}

/** VLAN ID field: empty = untagged (`null`), otherwise 1–4094. */
export function parseVlanId(text: string): ParseResult<number | null> {
  const t = text.trim();
  if (t === '' || t.toLowerCase() === 'untagged') return { ok: true, value: null };
  if (!/^\d+$/.test(t)) return { ok: false, error: 'VLAN ID must be a number' };
  const n = Number(t);
  if (n < 1 || n > 4094) return { ok: false, error: 'VLAN ID must be between 1 and 4094' };
  return { ok: true, value: n };
}

export const formatVlanId = (id: number | null) => (id === null ? '' : String(id));

/**
 * Decimal number field (accepts `1,92` as well as `1.92`). With `emptyAs`, an empty field
 * is valid and commits that value (e.g. 0 = "not specified").
 */
export function decimalParser(
  min: number,
  max: number,
  { unit = '', emptyAs }: { unit?: string; emptyAs?: number } = {},
) {
  return (text: string): ParseResult<number> => {
    const t = text.trim().replace(',', '.');
    if (t === '' && emptyAs !== undefined) return { ok: true, value: emptyAs };
    if (!/^\d+(\.\d+)?$/.test(t)) return { ok: false, error: 'Enter a number, e.g. 1.92' };
    const n = Number(t);
    if (n < min || n > max)
      return { ok: false, error: `Must be between ${min} and ${max}${unit ? ` ${unit}` : ''}` };
    return { ok: true, value: n };
  };
}

/** Whole numbers in a range; with `emptyAs`, an empty field means that value. */
export function integerParser(min: number, max: number, { emptyAs }: { emptyAs?: number } = {}) {
  return (text: string): ParseResult<number> => {
    const t = text.trim();
    if (t === '' && emptyAs !== undefined) return { ok: true, value: emptyAs };
    if (!/^\d+$/.test(t)) return { ok: false, error: 'Enter a whole number' };
    const n = Number(t);
    if (n < min || n > max) return { ok: false, error: `Must be between ${min} and ${max}` };
    return { ok: true, value: n };
  };
}

/** The same for a field that has to say what it is, as it stands in a table without a label. */
export function intParser(min: number, max: number, what: string) {
  return (text: string): ParseResult<number> => {
    const t = text.trim();
    if (!/^\d+$/.test(t)) return { ok: false, error: `${what} must be a whole number` };
    const n = Number(t);
    return n < min || n > max
      ? { ok: false, error: `${what} must be between ${min} and ${max}` }
      : { ok: true, value: n };
  };
}

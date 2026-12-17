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

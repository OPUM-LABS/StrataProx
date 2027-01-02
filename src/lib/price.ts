// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ParseResult } from './parsers.ts';

/**
 * A price as people write it: `1650`, `1'650.50`, `1.650,50 €`, `€1,650`. Three digits behind the
 * only point or comma are thousands, as no price has a tenth of a cent.
 */
export function priceOf(text: string, max: number): ParseResult<number> {
  const plain = text.replace(/€|CHF|USD|EUR|GBP|Fr\.|[$£'’\s]|\.[-–]$/gi, '');
  const m =
    /^(\d{1,3}(?:([.,])\d{3})(?:\2\d{3})*)(?:(?!\2)[.,](\d{1,2}))?$/.exec(plain) ??
    /^(\d+)()(?:[.,](\d{1,2}))?$/.exec(plain);
  if (!m) return { ok: false, error: 'Enter a price, such as 1650 or 12.50' };
  const n = Number(`${m[1]!.replace(/[.,]/g, '')}.${m[3] ?? '0'}`);
  return n <= max ? { ok: true, value: n } : { ok: false, error: `Must be between 0 and ${max}` };
}

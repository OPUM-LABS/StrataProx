import type { BomLine } from '../engine/billOfMaterials.ts';

/**
 * The tick “all of it is ordered”, for exactly this list: with another part or another number of
 * them it is another key, so the step is open again.
 */
export function orderKey(lines: readonly BomLine[]): string {
  let h = 5381;
  for (const c of lines.map((l) => `${l.count} ${l.item} ${l.model ?? ''}`).join('\n'))
    h = (Math.imul(h, 33) ^ c.codePointAt(0)!) >>> 0;
  return `order.${h.toString(36)}`;
}

/** Nothing to buy, or somebody said that it is ordered. */
export const isOrdered = (lines: readonly BomLine[], ticks: Record<string, boolean>): boolean =>
  lines.length === 0 || ticks[orderKey(lines)] === true;

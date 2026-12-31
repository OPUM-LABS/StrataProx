import type { BomLine } from '../engine/billOfMaterials.ts';

/**
 * The tick “all of it is ordered”. What was ordered is kept with its numbers (`order.ordered`), so
 * that a later edit of the design does not forget it, but says what is missing now.
 */

/** The tick as it was kept before: for exactly one list. */
export function orderKey(lines: readonly BomLine[]): string {
  let h = 5381;
  for (const c of lines.map((l) => `${l.count} ${l.item} ${l.model ?? ''}`).join('\n'))
    h = (Math.imul(h, 33) ^ c.codePointAt(0)!) >>> 0;
  return `order.${h.toString(36)}`;
}

type Ordered = Record<string, number> | undefined;

/** How many of each line are ordered when all of these are. */
export const orderedNow = (lines: readonly BomLine[]): Record<string, number> =>
  Object.fromEntries(lines.map((l) => [l.id, l.count]));

/** What the design needs beyond what was ordered, with the number that is missing. */
export const beyondOrder = (lines: readonly BomLine[], ordered: Ordered): BomLine[] =>
  !ordered
    ? []
    : lines.flatMap((l) => {
        const missing = l.count - (ordered[l.id] ?? 0);
        return missing > 0 ? [{ ...l, count: missing }] : [];
      });

/** Nothing to buy, or somebody said that it is ordered. */
export const isOrdered = (
  lines: readonly BomLine[],
  ticks: Record<string, boolean>,
  ordered?: Ordered,
): boolean =>
  lines.length === 0 ||
  ticks[orderKey(lines)] === true ||
  (ordered !== undefined && beyondOrder(lines, ordered).length === 0);

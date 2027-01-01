import { omit } from './omit.ts';
import type { BomLine } from '../engine/billOfMaterials.ts';
import type { Sent } from '../model/schema.ts';

/**
 * What was ordered, for a new installation and for a change alike (`order.sent`, `change.sent`): each
 * line with its number, its words of that day and what it had to be. So a later edit of the design
 * does not forget the order, but says what it lacks, what is another article now, and what is too
 * many. Everybody who asks whether something is ordered asks here. Pure.
 */

/** The tick as it was kept until 2026: for exactly one list. */
export function orderKey(lines: readonly BomLine[]): string {
  let h = 5381;
  for (const c of lines.map((l) => `${l.count} ${l.item} ${l.model ?? ''}`).join('\n'))
    h = (Math.imul(h, 33) ^ c.codePointAt(0)!) >>> 0;
  return `order.${h.toString(36)}`;
}

export interface Kept {
  sent?: Sent | undefined;
  /** As it was kept until January 2027: only how many of each. */
  ordered?: Record<string, number> | undefined;
}

/** All of these are ordered: to be kept. */
export const sentNow = (lines: readonly BomLine[]): Sent =>
  Object.fromEntries(
    lines.map((l) => [l.id, { count: l.count, item: l.item.slice(0, 200), ...(l.as && { as: l.as.slice(0, 200) }) }]), // prettier-ignore
  );

export interface OrderState {
  /** Nothing is missing in it. */
  ordered: boolean;
  /** Somebody has ordered once. */
  begun: boolean;
  /** To be ordered still, with the number that is missing. */
  more: BomLine[];
  /** Ordered, and the design needs fewer of it or none. */
  less: { count: number; item: string }[];
}

/** Of these lines, as many as are missing in the order; how many go into each server is no longer said. */
export const onlyMissing = (lines: readonly BomLine[], more: readonly BomLine[]): BomLine[] =>
  lines.flatMap((x) => {
    const m = more.find((y) => y.id === x.id);
    return m ? [{ ...omit(x, 'perServer', 'each'), count: m.count }] : [];
  });

export function orderState(
  lines: readonly BomLine[],
  { sent, ordered }: Kept,
  ticks: Record<string, boolean> = {},
): OrderState {
  const begun = sent !== undefined || ordered !== undefined;
  const was = (l: BomLine): number => {
    if (!sent) return ordered?.[l.id] ?? 0;
    const s = sent[l.id];
    // Another size, class or tier under the same line: what was ordered is not it.
    return !s || (s.as !== undefined && l.as !== undefined && s.as !== l.as) ? 0 : s.count;
  };
  const more = !begun ? [] : lines.flatMap((l) => (l.count > was(l) ? [{ ...l, count: l.count - was(l) }] : [])); // prettier-ignore
  const less = Object.entries(sent ?? {}).flatMap(([id, s]) => {
    const now = lines.find((l) => l.id === id);
    const needs = now && (s.as === undefined || now.as === undefined || s.as === now.as) ? now.count : 0; // prettier-ignore
    return s.count > needs ? [{ count: s.count - needs, item: s.item }] : [];
  });
  const all = lines.length === 0 || ticks[orderKey(lines)] === true || (begun && more.length === 0);
  return { ordered: all, begun, more: all ? [] : more, less: begun ? less : [] };
}

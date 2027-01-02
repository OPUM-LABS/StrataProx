// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { omit } from './omit.ts';
import { priceKey, type BomLine } from '../engine/billOfMaterials.ts';
import type { Change, ChangeLog, ProjectData, Sent } from '../model/schema.ts';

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
    lines.map((l) => [l.id, { count: l.count, item: l.item.slice(0, 200), ...(l.as && { as: l.as.slice(0, 200) }), paid: priceKey(l).slice(0, 200) }]), // prettier-ignore
  );

/** The price of what is ordered stands, also where the design wants more in it since (round 30). */
export const paidAsSent = (
  lines: readonly BomLine[],
  sent: Sent | undefined,
  prices: Readonly<Record<string, number>> | undefined,
): BomLine[] =>
  lines.map((l) => {
    const was = sent?.[l.id]?.paid;
    return was && prices?.[was] !== undefined && prices[priceKey(l)] === undefined ? { ...l, paid: was } : l; // prettier-ignore
  });

/** Somebody has said that it arrived, or was cancelled. */
export const arrivedKey = (h: Pick<ChangeLog, 'startedAt'>) => `order:${h.startedAt}`.slice(0, 200);
/**
 * Ordered for a change that is no more, and on its way still. An order is in one place only: a change
 * that begins takes the last one over, or one order counted as two (round 31).
 */
export const onTheWay = (p: Partial<Pick<ProjectData, 'history' | 'handover'>>): ChangeLog[] =>
  (p.history ?? []).filter((h) => Object.keys(h.sent ?? {}).length > 0 && !p.handover?.points?.[arrivedKey(h)]?.settled); // prettier-ignore

/** The order an open change goes by: one it took over, only when it needs something of it. */
export const sentOf = (
  change: Pick<Change, 'sent' | 'sentFor'>,
  lines: readonly BomLine[],
): Sent | undefined =>
  // prettier-ignore
  change.sentFor === undefined || lines.some((l) => l.group !== 'own' && change.sent?.[l.id])
    ? change.sent
    : undefined;

/** Without the lines of one's own that were ordered for a change that is no more. */
export function withoutOnTheWay(
  lines: readonly BomLine[],
  p: Parameters<typeof onTheWay>[0],
): BomLine[] {
  const sent = onTheWay(p).map((h) => h.sent!);
  return lines.filter((l) => l.group !== 'own' || !sent.some((s) => (s[l.id]?.count ?? 0) >= l.count)); // prettier-ignore
}

/** What these cost, as far as somebody has entered it. */
export const costOf = (
  list: readonly { count: number; paid?: string | undefined; cost?: number | undefined }[],
  prices: Readonly<Record<string, number>> | undefined,
): number => list.reduce((n, x) => n + x.count * (x.cost ?? prices?.[x.paid ?? ''] ?? 0), 0);

export interface ArrivalSum {
  pieces: number;
  came: number;
  /** By the agreed prices, and with what was paid in the end. */
  agreed: number;
  total: number;
  /** Of `total`, what has not arrived. */
  still: number;
  /** Something cost another price than agreed. */
  otherPrice: boolean;
  /** So many lines have no price at all. */
  noPrice: number;
}
/** What of an order is there, what is still to come, and what it costs. */
export function arrivals(
  sent: Sent,
  prices: Readonly<Record<string, number>> | undefined,
): ArrivalSum {
  const out = { pieces: 0, came: 0, agreed: 0, total: 0, still: 0, otherPrice: false, noPrice: 0 };
  for (const x of Object.values(sent)) {
    const agreed = prices?.[x.paid ?? ''];
    const one = x.cost ?? agreed;
    const came = Math.min(x.came ?? 0, x.count);
    out.pieces += x.count;
    out.came += came;
    out.agreed += x.count * (agreed ?? 0);
    out.total += x.count * (one ?? 0);
    out.still += (x.count - came) * (one ?? 0);
    if (x.cost !== undefined && x.cost !== agreed) out.otherPrice = true;
    if (one === undefined) out.noPrice++;
  }
  return out;
}

export interface OrderState {
  /** Nothing is missing in it. */
  ordered: boolean;
  /** Somebody has ordered once. */
  begun: boolean;
  /** To be ordered still, with the number that is missing. */
  more: BomLine[];
  /** Ordered, and the design needs fewer of it or none. */
  less: { id: string; count: number; item: string; paid?: string | undefined }[];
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
  /** Of a line whose class or size is open again, what was ordered is still right (round 30). */
  const same = (l: BomLine, as: string | undefined) => as === undefined || l.as === undefined || as === l.as || (l.open !== undefined && l.as.split(' ').every((w) => w === 'open' || as.split(' ').includes(w))); // prettier-ignore
  const was = (l: BomLine): number => {
    if (!sent) return ordered?.[l.id] ?? 0;
    const s = sent[l.id];
    // Another size, class or tier under the same line: what was ordered is not it.
    return !s || !same(l, s.as) ? 0 : s.count;
  };
  const more = !begun ? [] : lines.flatMap((l) => (l.count > was(l) ? [{ ...l, count: l.count - was(l) }] : [])); // prettier-ignore
  const less = Object.entries(sent ?? {}).flatMap(([id, s]) => {
    const now = lines.find((l) => l.id === id);
    const needs = now && same(now, s.as) ? now.count : 0;
    return s.count > needs ? [{ id, count: s.count - needs, item: s.item, paid: s.paid }] : [];
  });
  const all = lines.length === 0 || ticks[orderKey(lines)] === true || (begun && more.length === 0);
  return { ordered: all, begun, more: all ? [] : more, less: begun ? less : [] };
}

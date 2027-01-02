// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { licensing } from '../model/licensing.ts';
import type { Currency, ProjectConfig } from '../model/schema.ts';
import { isMachine, priceOfLine, toOrder, type BomGroup, type BomLine } from './billOfMaterials.ts';

/**
 * What the design costs, as far as somebody has entered it: the prices of the order list, once and
 * per year. The only prices StrataProx knows itself are the list prices of the Proxmox
 * subscriptions, in euros; with another currency they stay apart. Pure.
 */

/** Lines that are paid every year. */
const YEARLY: ReadonlySet<string> = new Set(['pve-subscription', 'pbs-subscription']);
export const isYearly = (l: Pick<BomLine, 'id'>): boolean => YEARLY.has(l.id);

/** Servers with everything in them, then what stands beside them. */
export type CostGroup = 'servers' | 'network' | 'rack' | 'other' | 'own' | 'licences';
const GROUP: Record<BomGroup, CostGroup> = {
  ...{ servers: 'servers', disks: 'servers', network: 'network', cables: 'network' },
  ...{ rack: 'rack', other: 'other', own: 'own', licences: 'licences' },
};

export interface Budget {
  currency: Currency;
  /** Paid once, by group, in the order of the list. */
  once: { group: CostGroup; sum: number }[];
  onceTotal: number;
  /** Lines without a price, of those paid once. */
  missing: BomLine[];
  lines: number;
  /** Per year in the chosen currency; the part with list prices only when that is the euro. */
  perYear: number;
  /** Some of the price per year is the list price of Proxmox, which has no VAT in it. */
  netList: boolean;
  /** Somebody gave one price for a server with everything in it. */
  whole: boolean;
  /** The servers have a price and some of their parts as well: it may be counted twice. */
  double: boolean;
  /** List prices per year that are not in it, in euros. */
  listEuro: number;
}

export function budget(
  config: ProjectConfig,
  lines: readonly BomLine[],
  /** Of a change: only the licences on its list are new. */
  onlyNew = false,
): Budget {
  const priceOf = (l: BomLine) => priceOfLine(config, l);
  const currency = config.order?.currency ?? 'EUR';
  const groups = new Map<CostGroup, number>();
  const missing: BomLine[] = [];
  const wanted = toOrder(lines);
  const single = wanted.filter((l) => !isYearly(l));
  const machines = single.some((l) => isMachine(l.id) && priceOf(l) !== undefined);
  const whole = machines && !single.some((l) => l.perServer && !isMachine(l.id) && priceOf(l) !== undefined); // prettier-ignore
  const double = machines && !whole;
  for (const l of single) {
    const price = priceOf(l);
    // The servers can be bought with everything in them: then their parts need no price. With a
    // price for one of the parts they are not.
    if (price === undefined) {
      if (!(l.perServer && whole && !isMachine(l.id))) missing.push(l);
      continue;
    }
    groups.set(GROUP[l.group], (groups.get(GROUP[l.group]) ?? 0) + price * l.count);
  }
  const { pve, pbs, sockets } = licensing(config);
  let perYear = 0;
  let listEuro = 0;
  let netList = false;
  for (const [id, whole, all] of [
    ['pve-subscription', pve.perYear, sockets],
    ['pbs-subscription', pbs?.perYear ?? 0, 1],
  ] as const) {
    const line = lines.find((l) => l.id === id);
    const own = line && priceOf(line);
    const list = onlyNew ? (line && all ? (whole / all) * line.count : 0) : whole;
    if (line && own !== undefined) perYear += own * line.count;
    // A list price has no VAT in it: with prices that have, it is a sum of its own.
    else if (currency === 'EUR' && config.order?.vat !== 'with') {
      perYear += list;
      netList ||= list > 0;
    } else listEuro += list;
  }
  const once = [...groups].map(([group, sum]) => ({ group, sum }));
  return {
    // As many as the list has, those with a list price among them.
    ...{
      currency,
      once,
      missing,
      lines: wanted.length,
      perYear,
      listEuro,
      netList: netList || listEuro > 0,
      whole,
      double,
    },
    onceTotal: Math.round(once.reduce((a, b) => a + b.sum, 0) * 100) / 100,
  };
}

/** `CHF 12’400`, with cents only where there are some. */
export const money = (amount: number, currency: Currency, locale: 'en' | 'de'): string =>
  new Intl.NumberFormat(locale, {
    ...{ style: 'currency', currency },
    ...(Number.isInteger(Math.round(amount * 100) / 100)
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: 2, maximumFractionDigits: 2 }),
  }).format(amount);

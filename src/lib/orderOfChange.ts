// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { toOrder, type BomLine } from '../engine/billOfMaterials.ts';
import { onlyMissing, orderState, paidAsSent, sentOf } from './ordered.ts';
import { changeOrder, withBootRead } from '../engine/changePlan.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Change, ProjectConfig, ProjectData } from '../model/schema.ts';
import { formatTb } from '../engine/cephCapacity.ts';
import { dataPools } from '../engine/poolRepair.ts';
import { currentReads, type ServerDisk } from '../model/serverFacts.ts';
import { repairNeeds } from './repairNeeds.ts';

interface Of {
  config: ProjectConfig;
  servers: ProjectData['servers'];
  guests: ProjectData['guests'];
}

/** The disks that report trouble; of a mirror both, as nobody read which one failed. */
export function failedDisks(change: Change, servers: ProjectData['servers']): ServerDisk[] {
  const { repair } = change;
  const facts = repair && currentReads(servers)[String(repair.node)];
  if (!facts) return [];
  if (repair.kind === 'boot-disk') {
    const system = facts.diskUse?.find((u) => u.kind === 'system')?.disks ?? [];
    return facts.disks.filter((d) => system.includes(d.name));
  }
  if (repair.kind === 'osd') {
    // Which one failed the step finds out; where all of them are alike, that is what to order.
    const own = facts.diskUse?.find((u) => u.kind === 'ceph')?.disks ?? [];
    const all = facts.disks.filter((d) => own.includes(d.name));
    return new Set(all.map((d) => `${d.model} ${d.sizeBytes}`)).size === 1 ? all.slice(0, 1) : [];
  }
  if (repair.kind !== 'pool-disk') return [];
  const pool = dataPools([facts]).find((p) => !repair.pool || p.name === repair.pool);
  return facts.disks.filter((d) => pool?.suspects.some((x) => x.name === d.name));
}

/**
 * What of it is still to be ordered: once an order has gone out, only what it lacks. Whoever gives a
 * list to a dealer takes it from here, else everything is asked for twice (round 29).
 */
export function leftToOrder(change: Change, of: Of, locale: Locale, forSales = false): BomLine[] {
  const all = orderOfChange(change, of, locale, forSales);
  const wanted = toOrder(orderOfChange(change, of, locale));
  const { begun, more } = orderState(wanted, { sent: sentOf(change, wanted) });
  return begun ? onlyMissing(all, more) : all;
}

/**
 * Everything an open change needs beyond the cluster that runs: the parts of a repair first, then
 * what the target has more of. Every page and every file takes it from here. Pure.
 */
export function orderOfChange(
  change: Change,
  { config, servers, guests }: Of,
  locale: Locale,
  forSales = false,
): BomLine[] {
  const o = MESSAGES[locale].output.order;
  const part = (id: string, count: number, item: string): BomLine => ({ id, group: 'disks', count, item, reason: '', there: false }); // prettier-ignore
  const failed = failedDisks(change, servers);
  const [first] = failed;
  // One of the mirror: the larger one fits in place of either.
  const largest = failed.reduce((a, d) => (d.sizeBytes > (a?.sizeBytes ?? 0) ? d : a), first);
  const failedParts = !largest
    ? []
    : change.repair?.kind === 'boot-disk'
      ? [part('failed-disk', 1, o.likeFor(largest.model, formatTb(largest.sizeBytes / 1e12)))]
      : failed.map((d, i) => part(`failed-disk-${i + 1}`, 1, o.likeFor(d.model, formatTb(d.sizeBytes / 1e12)))); // prettier-ignore
  const needs = change.repair?.kind === 'server' ? repairNeeds({ config, servers, guests, change }, change.repair.node, locale) : []; // prettier-ignore
  return paidAsSent([
    ...needs.map((n, i) => part(i === 0 ? 'boot-new' : `boot-new-${i + 1}`, n.count, n.item)),
    ...failedParts,
    ...changeOrder(withBootRead(change.before, servers), withBootRead(config, servers), locale, forSales, servers), // prettier-ignore
  ], change.sent, config.order?.prices); // prettier-ignore
}

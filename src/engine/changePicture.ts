// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { poolSize } from './poolSize.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import type { Change, ProjectConfig } from '../model/schema.ts';
import { orderBefore } from '../model/serverOrder.ts';
import type { ChangeItem } from './changePlan.ts';
import { roomName, siteOf, siteRoom, type Room } from '../model/derive.ts';
import { nameableDevices } from '../model/naming.ts';
import { deviceLabel, deviceList } from './deviceList.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { sameMain } from './storageChange.ts';
import { guestFacts } from './guestFacts.ts';
import type { Guest } from '../model/guests.ts';
import { addressFacts, summaryFacts, withUsable } from './summaryFacts.ts';

/** Before and after a change at a glance: its servers, and the facts that differ. Pure. */

/** `disk`: it runs, but one of its disks has failed. */
export type ServerFate = 'failed' | 'disk' | 'stays' | 'new' | 'gone' | 'replaced' | 'changed';

export interface ChangePicture {
  before: { host: string; fate: ServerFate }[];
  after: { host: string; fate: ServerFate }[];
  /** `null` = there is none on that side. */
  facts: { group: string; label: string; from: string | null; to: string | null }[];
}

export function changePicture(
  before: ProjectConfig,
  target: ProjectConfig,
  items: readonly ChangeItem[],
  { repair, moved }: Pick<Change, 'repair' | 'moved'>,
  locale: Locale,
  /** The steps of the plan: only a server that has one of its own is worked on. */
  steps?: readonly { id: string }[],
  /** As read: a pool is then as large as the servers say. */
  reads: Record<string, ServerFacts> = {},
  /** The guests before and after; without them nothing is said of any. */
  guests?: { before: readonly Guest[]; after: readonly Guest[] },
): ChangePicture {
  const was = allNodes(before);
  const is = allNodes(target);
  const touched = new Set<number>();
  for (const i of items) {
    if (i.kind === 'hardware' || i.kind === 'osd') touched.add(i.index);
    // Every server gets its new network or version, one after the other.
    if (i.kind === 'upgrade' || (i.kind === 'network' && i.risk !== 'none'))
      for (const n of is)
        if (i.kind === 'upgrade' || !steps || steps.some((s) => s.id === `change.net.${n.hostname}`)) touched.add(n.index); // prettier-ignore
    if (i.kind === 'sites') for (const m of i.moves) touched.add(m.index);
  }
  const fate = (index: number): ServerFate =>
    index > is.length
      ? 'gone'
      : index > was.length
        ? 'new'
        : repair?.node === index
          ? repair.kind === 'server'
            ? 'replaced'
            : 'changed'
          : touched.has(index)
            ? 'changed'
            : 'stays';

  const facts = (c: ProjectConfig) =>
    new Map(
      [...summaryFacts(c, planNetwork(c), locale), addressFacts(c, locale)].flatMap((g) =>
        g.facts.map(([label, value]) => [`${g.title}|${label}`, value] as const),
      ),
    );
  // Another storage for new VMs changes no storage: only that is said.
  const same = sameMain(before, target);
  const a = facts(same.before);
  const b = facts(same.after);
  const t = MESSAGES[locale].engine.summary;
  // What the servers say of a pool counts, not what is reckoned; other disks make it larger or
  // smaller in the same measure.
  for (const { id } of before.storage.extra) {
    const key = `${t.groups.storage}|${t.labels.extra(id)}` as const;
    for (const [m, c] of [
      [a, before],
      [b, target],
    ] as const) {
      const text = m.get(key);
      const size = poolSize(c, reads, id, before);
      if (text && size) m.set(key, withUsable(text, Math.round(size.sizeTb), locale));
    }
  }
  const places = (c: ProjectConfig) =>
    new Map([
      ...allNodes(c).map((n) => [`server-${n.index}`, [n.hostname, siteRoom(siteOf(c, n.index))]] as const), // prettier-ignore
      ...deviceList(c, locale).flatMap(({ key, name }) => {
        const room = nameableDevices(c).find((d) => d.key === key)?.room;
        return room ? [[key, [name || deviceLabel(c, key, locale), room]] as const] : [];
      }),
    ]);
  const [stood, stands] = [places(before), places(target)];
  const roomOf = (c: ProjectConfig, r: Room) =>
    MESSAGES[locale].wizard.cluster.sites.roomOption(roomName(c, r));
  /** Whatever stands in another room now. */
  const moves = [...stands].flatMap(([key, [name, room]]) => {
    const old = stood.get(key)?.[1];
    return old && old !== room
      ? [{ group: MESSAGES[locale].common.steps.rooms.title, label: name as string, from: roomOf(before, old as Room), to: roomOf(target, room as Room) }] // prettier-ignore
      : [];
  });
  const said = (c: ProjectConfig) => (c.cluster.haRequired ? MESSAGES[locale].engine.report.yes : MESSAGES[locale].engine.report.no); // prettier-ignore
  const ha = said(before) === said(target) ? [] : [{ group: t.groups.cluster, label: t.labels.ha, from: said(before), to: said(target) }]; // prettier-ignore
  const mark = same.mark && [{ group: t.groups.storage, label: t.labels.primary, ...same.mark }];
  return {
    before: orderBefore(was.length, moved)
      .map((i) => was[i - 1]!)
      .map((n) => ({
        host: n.hostname,
        // What will be done to a server stands on the other side.
        fate:
          repair?.node === n.index
            ? repair.kind === 'server'
              ? 'failed'
              : 'disk'
            : fate(n.index) === 'gone'
              ? 'gone'
              : 'stays',
      })),
    after: is.map((n) => ({ host: n.hostname, fate: fate(n.index) })),
    facts: [
      // What it does stands before what follows from it, such as the room for guests (round 30).
      ...ha,
      ...(mark ?? []),
      ...moves,
      ...[...new Set([...a.keys(), ...b.keys()])]
        .filter((k) => a.get(k) !== b.get(k))
        .map((k) => {
          const at = k.indexOf('|');
          return {
            group: k.slice(0, at),
            label: k.slice(at + 1),
            from: a.get(k) ?? null,
            to: b.get(k) ?? null,
          };
        }),
      // Who gets in, and which VMs HA watches: no size, and still a part of what differs.
      ...[
        [t.labels.accounts, ...[before, target].map((c) => c.security.admins.join(', '))] as const, // prettier-ignore
        [t.labels.haOf, ...[guests?.before, guests?.after].map((g) => (g ?? []).filter((x) => x.ha && !x.draft).map((x) => x.name || String(x.id)).join(', '))] as const, // prettier-ignore
      ].flatMap(([label, from, to]) => (from === to ? [] : [{ group: t.groups.backup, label: label!, from: from || null, to: to || null }])), // prettier-ignore
      ...(guests
        ? guestFacts(target, guests.before, guests.after, locale).map(({ label, from, to }) => ({ group: MESSAGES[locale].guests.title, label, from, to })) // prettier-ignore
        : []),
    ],
  };
}

/**
 * Whether there is a cluster to change. A plan nobody has built yet is simply edited. Read
 * servers tell it, or the ticks of the deployment plan.
 */
export function isBuilt(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  ticks: Record<string, boolean>,
  /** Its deployment has ended with everything done; a single server shows it by nothing else. */
  deployed?: { complete: boolean } | undefined,
): boolean {
  if (config.meta.running || deployed?.complete) return true;
  const reads = Object.values(currentReads(servers));
  const { deployment, nodeCount } = config.cluster;
  if (deployment !== 'cluster') return config.install.done && reads.length > 0;
  const created = ticks['cluster.create'] === true;
  if (created && ticks['cluster.join'] === true) return true;
  // The first server has created it and the others still join: it is only being built.
  return reads.some((f) => f.cluster && (!created || f.cluster.nodes.length >= nodeCount));
}

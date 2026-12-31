import { planStorages } from '../model/extraStorage.ts';
import { spaceOf } from './storageCapacity.ts';
import { poolRead } from './storageFill.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import type { Change, ProjectConfig } from '../model/schema.ts';
import { orderBefore } from '../model/serverOrder.ts';
import type { ChangeItem } from './changePlan.ts';
import { roomName, siteOf, siteRoom, type Room } from '../model/derive.ts';
import { nameableDevices } from '../model/naming.ts';
import { deviceList } from './deviceList.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { sameMain } from './storageChange.ts';
import { addressFacts, summaryFacts, withUsable } from './summaryFacts.ts';

/** Before and after a change at a glance: its servers, and the facts that differ. Pure. */

export type ServerFate = 'failed' | 'stays' | 'new' | 'gone' | 'replaced' | 'changed';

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
    const read = poolRead(reads, id);
    const spaces = [before, target].map((c) => {
      const p = planStorages(c).find((x) => x.id === id);
      return (p && spaceOf(c, p)?.usableTb) ?? 0;
    });
    if (!read || !spaces[0]) continue;
    const key = `${t.groups.storage}|${t.labels.extra(id)}` as const;
    for (const [m, tb] of [
      [a, spaces[0]],
      [b, spaces[1]!],
    ] as const) {
      const text = m.get(key);
      if (text) m.set(key, withUsable(text, Math.round((read.sizeTb * tb) / spaces[0]), locale));
    }
  }
  const places = (c: ProjectConfig) =>
    new Map([
      ...allNodes(c).map((n) => [`server-${n.index}`, [n.hostname, siteRoom(siteOf(c, n.index))]] as const), // prettier-ignore
      ...deviceList(c, locale).flatMap(({ key, name }) => {
        const room = nameableDevices(c).find((d) => d.key === key)?.room;
        return room ? [[key, [name, room]] as const] : [];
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
  const mark = same.mark && [{ group: t.groups.storage, label: t.labels.primary, ...same.mark }];
  return {
    before: orderBefore(was.length, moved)
      .map((i) => was[i - 1]!)
      .map((n) => ({
        host: n.hostname,
        // What will be done to a server stands on the other side.
        fate: repair?.node === n.index ? 'failed' : fate(n.index) === 'gone' ? 'gone' : 'stays',
      })),
    after: is.map((n) => ({ host: n.hostname, fate: fate(n.index) })),
    facts: [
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

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL, switchesActAsOne } from '../model/derive.ts';
import { holdsDisks } from '../model/extraStorage.ts';
import { isRouterDevice, routerOf } from '../model/router.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { networkSwitches, switchId, switchIndex } from '../model/switches.ts';
import { cableName, switchFaces } from './switchFaces.ts';
import { peerCables, peerPairs, plainLinks } from './cables.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { qdeviceNet, reachedFrom, switchPairs, type SwitchPair } from './switchNet.ts';
import {
  backupHosts,
  backupSwitches,
  qdeviceSwitches,
  routerSwitches,
  serverCablings,
  storageSwitches,
  switchedStorages,
  type FailureEffect,
} from './switchFailure.ts';
import { switchWord } from './switchNames.ts';

/**
 * The cable between two switches breaks. Where the two cannot act as one this is the quietest and the
 * worst failure: every cable of the servers stays up, so nothing changes over, and whatever is used
 * on the other switch is out of reach (round 28). Pure.
 */

const same = (a: SwitchPair, b: SwitchPair) => a.toSorted().join() === b.toSorted().join();

/** Every pair of switches with a cable between them, and how many there are. */
export function linkedPairs(config: ProjectConfig): { pair: SwitchPair; cables: number }[] {
  const out: { pair: SwitchPair; cables: number }[] = [];
  const add = (pair: SwitchPair, n: number) => {
    const there = out.find((x) => same(x.pair, pair));
    if (there) there.cables += n;
    else out.push({ pair, cables: n });
  };
  for (const p of peerPairs(config)) add(p, peerCables(config));
  for (const l of plainLinks(config)) add(l.pair, 1);
  const real = networkSwitches(config);
  return out.filter((x) => x.pair.every((i) => real.includes(i)));
}

/**
 * What changes when a server uses its other cable from now on (the one in use has failed): then it is
 * on another switch than the rest, and everything goes over the cable between the two. Null = nothing
 * does: one switch, a bundle over both, or a cable as fast as its own.
 */
export function otherSwitch(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
  name: string,
): { to: string; from: string; line: string | null } | null {
  const server = serverCablings(config, plan).find((s) => s.index === node);
  const link = server?.plan.links.find((l) => l.name === name);
  const [at, next] = server?.cabling[name] ?? [];
  if (!link || at === undefined || next === undefined || at === next) return null;
  if (link.bondMode !== 'active-backup') return null;
  if (peerPairs(config).some((p) => same(p, [at, next]))) return null;
  const words = { from: switchWord(config, at), to: switchWord(config, next) };
  if (!reachedFrom(switchPairs(config), next).has(at)) return { ...words, line: null };
  const cables = switchFaces(config, plan, {}, 'en', true)
    .find((f) => f.id === switchId(next))
    ?.cables.filter((c) => c.far?.on === switchId(at) && c.speed);
  const slow = cables?.length ? cables.reduce((n, c) => n + NIC_SPEED_GBPS[c.speed!], 0) : Infinity;
  if (slow >= NIC_SPEED_GBPS[link.members[0]!.speed]) return null;
  const { length: n } = cables!;
  return { ...words, line: `${n > 1 ? `${n} × ` : ''}${NIC_SPEED_LABEL[cables![0]!.speed!]}` };
}

/** The switch most servers use for what they ask this device for; null = it does not matter which. */
export function preferredSwitch(
  config: ProjectConfig,
  plan: NetworkPlan,
  device: 'storage' | 'backup' | 'qdevice',
): number | null {
  if (switchesActAsOne(config) || networkSwitches(config).length < 2) return null;
  const roles: TrafficRole[] = device === 'storage' ? ['storage', 'management'] : device === 'backup' ? ['backup', 'management'] : [qdeviceNet(config, plan)?.role ?? 'management']; // prettier-ignore
  for (const role of roles) {
    const count = new Map<number, number>();
    for (const s of serverCablings(config, plan)) {
      const link = s.plan.assignments.find((x) => x.role === role)?.link;
      const at = link ? s.cabling[link]?.[0] : undefined;
      if (at !== undefined) count.set(at, (count.get(at) ?? 0) + 1);
    }
    const [most] = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    if (most) return most[0];
  }
  return null;
}

export function peerEffects(
  config: ProjectConfig,
  plan: NetworkPlan,
  pair: SwitchPair,
  locale: Locale,
): FailureEffect[] {
  const M = MESSAGES[locale];
  const t = M.engine.topology.failure.peer;
  const names = M.common.labels.trafficRole;
  const [a, b] = pair.map((i) => switchWord(config, i)) as [string, string];
  const cables = linkedPairs(config).find((x) => same(x.pair, pair))?.cables ?? 1;
  if (cables > 1) return [{ severity: 'info', text: t.another(cables - 1) }];
  const left = switchPairs(config).filter((p) => !same(p, pair));
  const here = reachedFrom(left, pair[0]);
  // Over a third switch they still reach each other.
  if (here.has(pair[1])) return [{ severity: 'info', text: t.otherWay }];
  if (switchesActAsOne(config) && peerPairs(config).some((p) => same(p, pair)))
    return [{ severity: 'warning', text: t.asOne(a, b) }];

  const effects: FailureEffect[] = [];
  const add = (severity: FailureEffect['severity'], text: string, cuts = false) =>
    effects.push({ severity, text, ...(cuts && { cuts: true as const }) });
  const side = (i: number): 0 | 1 => (here.has(i) ? 0 : 1);
  const word = (s: 0 | 1) => switchWord(config, pair[s]);
  const servers = serverCablings(config, plan);
  const hosts = allNodes(config);
  /** The switch each server uses for this network: that of the first port of its bond. */
  const active = (role: TrafficRole) =>
    servers.flatMap((s) => {
      const link = s.plan.assignments.find((x) => x.role === role)?.link;
      const at = link ? s.cabling[link]?.[0] : undefined;
      return at === undefined ? [] : [{ host: s.hostname, side: side(at) }];
    });
  const apart = (role: TrafficRole) => {
    const all = active(role);
    const few = ([0, 1] as const).map((x) => all.filter((y) => y.side === x)).toSorted((x, y) => x.length - y.length)[0]!; // prettier-ignore
    return { all, few: few.length < all.length ? few.map((x) => x.host) : [] };
  };
  add('info', t.stays);
  const rings = (['corosync0', 'corosync1'] as const).map(apart).filter((r) => r.all.length > 0);
  // One ring on which all of them still meet is enough.
  if (hosts.length > 1 && rings.length > 0 && rings.every((r) => r.few.length > 0))
    add('critical', M.engine.topology.failure.ringsApart(rings[0]!.few.join(', '), config.cluster.haRequired)); // prettier-ignore
  for (const role of [
    'vm',
    'cephPublic',
    'cephCluster',
    'storage',
    'migration',
    'management',
  ] as const) {
    // prettier-ignore
    const { few } = apart(role);
    if (few.length === 0) continue;
    const soft = role === 'management' || role === 'migration';
    add(soft ? 'warning' : 'critical', t.net(few.join(', '), names[role]), soft);
  }

  /** Where the servers look for a device: the side most of them use for its network. */
  const from = (...roles: TrafficRole[]): 0 | 1 => {
    for (const role of roles) {
      const all = active(role);
      if (all.length > 0) return all.filter((x) => x.side === 0).length * 2 >= all.length ? 0 : 1;
    }
    return 0;
  };
  const way = (at: readonly number[], s: 0 | 1) => {
    const sides = new Set(at.map(side));
    return !sides.has(s) ? 'cut' : sides.size > 1 ? 'either' : 'well';
  };
  const s = from('storage', 'management');
  for (const p of switchedStorages(config)) {
    const w = way(storageSwitches(config, p), s);
    const disks = holdsDisks(p);
    if (w === 'cut') add(disks ? 'critical' : 'warning', disks ? t.storage(p.id, word(s)) : t.files(p.id, word(s)), !disks); // prettier-ignore
    if (w === 'either') add('warning', t.either(p.id, word(s), word(s === 0 ? 1 : 0), disks), true);
  }
  const sends = from('backup', 'management');
  const saves = backupHosts(config).map((h) => way(backupSwitches(config, h), sends));
  if (saves.includes('cut')) add('warning', t.backup, true);
  // As with a NAS: active on the other side, nobody reaches it, and nothing says so.
  else if (saves.includes('either')) add('warning', t.backupEither(word(sends), word(sends === 0 ? 1 : 0)), true); // prettier-ignore
  if (config.cluster.qdevice === 'available') {
    // By the network its address is in, as everywhere else: most often not that of Corosync (round 31).
    const asks = from(qdeviceNet(config, plan)?.role ?? 'management');
    const at = way(qdeviceSwitches(config), asks);
    if (at === 'cut') add('warning', t.qdevice);
    if (at === 'either')
      add('warning', t.qdeviceEither(word(asks), word(asks === 0 ? 1 : 0)), true);
  }
  const router = routerOf(config);
  if (router && isRouterDevice(router)) {
    const at = routerSwitches(config);
    if (way(at, from('vm')) === 'cut') add('critical', t.routerVms(word(from('vm'))));
    else {
      // Plugged in on the side of the router, a server is reached as before.
      const ways = new Set(at.map(side));
      const all = active('management');
      const cut = all.filter((x) => !ways.has(x.side));
      if (cut.length > 0) add('warning', t.routerManagement(word(cut[0]!.side), cut.length < all.length ? cut.map((x) => x.host).join(', ') : ''), true); // prettier-ignore
    }
    // What else is plugged in on the side without the router: cameras, an access point, the remote
    // maintenance of some servers.
    const far = new Set(at.map(side)).size === 1 ? ((1 - side(at[0]!)) as 0 | 1) : null;
    if (far !== null) {
      const there = switchFaces(config, plan, {}, locale).filter((f) => side(switchIndex(f.id)) === far).flatMap((f) => f.cables); // prettier-ignore
      const own = there.filter((c) => c.of === 'own' && !c.far).map(cableName);
      const mgmt = there.filter((c) => c.of === 'mgmt').map((c) => c.device);
      const list = [...new Set([...own, ...(mgmt.length > 0 ? [t.maintenance([...new Set(mgmt)].join(', '))] : [])])]; // prettier-ignore
      if (list.length > 0) add('warning', t.others(word(far), list.join('; ')), true);
      // Whoever goes there with a laptop has to know what is out of reach from that side (round 32).
      const near = switchFaces(config, plan, {}, locale).filter((f) => side(switchIndex(f.id)) === side(at[0]!)).flatMap((f) => f.cables).filter((c) => c.of === 'mgmt').map((c) => c.device); // prettier-ignore
      if (mgmt.length > 0 && near.length > 0) add('warning', t.otherConsoles(word(far), [...new Set(near)].join(', ')), true); // prettier-ignore
    }
  }
  if (effects.length === 1) add('info', t.nothing);
  add('warning', t.second);
  return effects;
}

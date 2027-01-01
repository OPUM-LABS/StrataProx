import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { switchesActAsOne } from '../model/derive.ts';
import { holdsDisks } from '../model/extraStorage.ts';
import { isRouterDevice, routerOf } from '../model/router.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { networkSwitches } from '../model/switches.ts';
import { peerCables, peerPairs, plainLinks } from './cables.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { reachedFrom, switchPairs, type SwitchPair } from './switchNet.ts';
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
  const m = from('management');
  if (backupHosts(config).some((h) => way(backupSwitches(config, h), from('backup', 'management')) === 'cut')) add('warning', t.backup, true); // prettier-ignore
  if (config.cluster.qdevice === 'available' && way(qdeviceSwitches(config), from('corosync0', 'management')) === 'cut') add('warning', t.qdevice); // prettier-ignore
  const router = routerOf(config);
  if (router && isRouterDevice(router)) {
    const at = routerSwitches(config);
    if (way(at, from('vm')) === 'cut') add('critical', t.routerVms(word(from('vm'))));
    else if (way(at, m) === 'cut') add('warning', t.routerManagement, true);
  }
  if (effects.length === 1) add('info', t.nothing);
  add('warning', t.second);
  return effects;
}

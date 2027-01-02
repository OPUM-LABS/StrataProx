// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { checkOf, isOpenWarning } from './designCheck.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { allNodes } from './networkRenderer.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS } from '../model/derive.ts';
import { inactiveReason } from '../model/inactive.ts';
import { nodesWithOwnPorts } from '../model/nicNames.ts';
import { NIC_SPEEDS, type NicSpeed, type PortRole, type ProjectConfig, type ProjectData, type TrafficRole } from '../model/schema.ts'; // prettier-ignore
import { networkSwitches, switchId } from '../model/switches.ts';
import { serversApart } from './cables.ts';
import { planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { explicitLayout, ROLE_OF, sameOutcome, withAutoPorts, withLayout } from './portPlan.ts';
import { type Finding } from './rulesEngine.ts';
import { serverPorts } from './cables.ts';
import { plannedServersJack } from '../model/jacks.ts';
import { asOneOpen } from './haveAnswers.ts';
import {
  slowSlots,
  slowPorts,
  loosened,
  switchFaces,
  type Plugged,
  type SwitchFace,
} from './switchFaces.ts';

/**
 * The start of the Networking page: whole ways to cable the servers, each worked out with what is
 * there, so that somebody can choose one instead of designing it. Pure.
 */

/** `direct`: the storage from server to server; `few`: as few cables as possible. */
export const WAY_IDS = ['direct', 'switched', 'few'] as const;
export type WayId = (typeof WAY_IDS)[number];

/** With more servers than that, each would need too many ports for the others. */
const MOST_DIRECT = 5;
const STORAGE: readonly TrafficRole[] = [
  ...(['storage', 'storage2', 'cephPublic', 'cephCluster', 'migration'] as const),
];

/** Nothing arranged by hand any more, on no server. */
function arrangedAnew(before: ProjectConfig): ProjectConfig {
  const c = loosened(before);
  const next = withAutoPorts(c);
  if (!c.network.nodePorts) return next;
  const nodePorts = Object.fromEntries(
    Object.entries(c.network.nodePorts).map(([node, own]) => {
      const rest = { ...own };
      delete rest.portLayout;
      return [node, rest];
    }),
  );
  return { ...next, network: { ...next.network, nodePorts } };
}

const withTopology = (
  c: ProjectConfig,
  storageTopology: ProjectConfig['storage']['storageTopology'],
): ProjectConfig => ({ ...c, storage: { ...c.storage, storageTopology } });

function direct(c: ProjectConfig): ProjectConfig | null {
  const { nodeCount } = c.cluster;
  if (inactiveReason(c, 'storage.storageTopology') !== null) return null;
  if (nodeCount < 2 || nodeCount > MOST_DIRECT || serversApart(c)) return null;
  // One port for each of the others, as fast as storage needs it, and one for everything else.
  for (let node = 1; node <= nodeCount; node++) {
    const ports = serverPorts(c, node);
    const fast = ports.filter((p) => NIC_SPEED_GBPS[p.speed] >= 10);
    if (fast.length < nodeCount - 1 || ports.length < nodeCount) return null;
  }
  return arrangedAnew(withTopology(c, 'full-mesh'));
}

const switched = (c: ProjectConfig): ProjectConfig => arrangedAnew(withTopology(c, 'switched'));

/** The ports of the storage are left empty: it runs where the VMs are. */
function few(c: ProjectConfig): ProjectConfig | null {
  if (nodesWithOwnPorts(c).length > 0) return null;
  const own = switched(c);
  // Nobody wants a network of its own for it then.
  const base = { ...own, storage: { ...own.storage, dedicatedStorageNetwork: false } };
  const plan = planNetwork(base);
  const home = plan.links.find((l) => l.name === plan.bridges[0]?.port);
  if (!home) return null;
  const moving = new Set<PortRole>(STORAGE.flatMap((r) => ROLE_OF[r] ?? []));
  const isHome = (ports: readonly string[]) => ports.includes(home.members[0]!.ref);
  const layout = explicitLayout(base, plan);
  const from = layout.filter((l) => !isHome(l.ports) && l.roles.length > 0 && l.roles.every((r) => moving.has(r))); // prettier-ignore
  if (from.length === 0) return null;
  const gone = new Set(from.flatMap((l) => l.roles));
  return withLayout(
    base,
    layout.map((l) =>
      from.includes(l)
        ? { ...l, roles: [] }
        : isHome(l.ports)
          ? { ...l, roles: [...l.roles, ...gone] }
          : l,
    ),
  );
}

const MAKE: Record<WayId, (c: ProjectConfig) => ProjectConfig | null> = { direct, switched, few };

/** The design cabled that way; null = not possible with it. */
export const withNetworkWay = (c: ProjectConfig, id: WayId): ProjectConfig | null => MAKE[id](c);

const isSame = (c: ProjectConfig, way: ProjectConfig): boolean =>
  c.storage.storageTopology === way.storage.storageTopology && sameOutcome(c, way);

/** The way it is cabled now; null = somebody arranged the ports another way. */
export function wayNow(c: ProjectConfig): WayId | null {
  return (
    WAY_IDS.find((id) => {
      const way = withNetworkWay(c, id);
      return way !== null && isSame(c, way);
    }) ?? null
  );
}

/** Another answer to what is there: the way somebody chose stays, with the ports there are now. */
export function withWayKept(
  c: ProjectConfig,
  edit: (c: ProjectConfig) => ProjectConfig,
): ProjectConfig {
  const next = loosened(edit(c));
  // What StrataProx arranges follows by itself.
  if (!c.network.portLayout) return next;
  const id = wayNow(c);
  return id ? (withNetworkWay(next, id) ?? switched(next)) : next;
}

export interface NetworkWay {
  id: WayId;
  config: ProjectConfig;
  now: boolean;
  /** `no`: something is missing or does not work; `warn`: it works, with a drawback. */
  tone: 'yes' | 'warn' | 'no';
  /** The storage has ports of its own; null = no storage traffic on these ports. */
  apart: boolean | null;
  /** The ports that count, on all switches: this fast or faster. `of` is null while nobody has said them. */
  ports: { speed: NicSpeed; used: number; of: number | null };
  /** So many cables of each speed go to the switch that has the most of them. */
  needs: { speed: NicSpeed; count: number }[];
  /** Ports this fast for what would do with a slower one, such as the backup server. */
  better: { speed: NicSpeed; count: number; names: string[] } | null;
  /** Who has the fast ports, beside the servers. */
  others: { name: string; count: number }[];
  /** Switches with every port in use, by their title. */
  full: string[];
  /** What the VMs of a server have to the switches. */
  vms: { count: number; speed: NicSpeed } | null;
  /** Servers with ports of their own where this is otherwise. */
  unlike: { hosts: string[]; apart: boolean | null; vms: NetworkWay['vms'] }[];
  /** The servers have slots and these switches have jacks: no cable fits both. */
  mixed: string[];
  /** So many cables go into a slot of a switch only with a module, which is on the order list. */
  modules: number;
  /** What the switches pass to each other, where it is slower than what a server has. */
  between: { count: number; speed: NicSpeed } | null;
  /** Devices that get slower ports than the servers, as no fast one is left. */
  slower: { speed: NicSpeed; names: string[] } | null;
  /** What does not work in any of the ways: no reason to choose, and none to call one of them good. */
  stuck: Finding[];
  /** It needs switches that act as one, and nobody has said that they can. */
  asOne: boolean;
  /** Cables that find no port, by speed. */
  missing: { speed: NicSpeed; count: number }[];
  /** The cards also run in the slower slots of these switches: none of them has to be faster. */
  slots: NicSpeed | null;
  /** What speaks against it and not against each of the ways. */
  against: Finding[];
}

/** With one of these the plan does not work, however it is cabled. */
const STUCK: readonly string[] = [
  ...['network.no-vlan', 'network.vlan-mixed', 'sdn.vlan-switch'],
  ...['network.vlan-aware-without-8021q', 'network.collision'],
];

type Project = Pick<ProjectData, 'riskAcceptances' | 'servers' | 'guests' | 'moves'>;

const RANK = { yes: 0, warn: 1, no: 2 } as const;
const gbps = (s: NicSpeed) => NIC_SPEED_GBPS[s];

/** Whether the storage of the servers goes over these ports, and over some of its own. */
function storageApart(plan: NetworkPlan): boolean | null {
  if (plan.mesh) return true;
  const on = plan.assignments.filter((a) => STORAGE.includes(a.role) && a.role !== 'migration');
  if (on.length === 0) return null;
  return on.every((a) => a.link !== plan.bridges[0]?.port);
}

/** Of a pair where one takes over from the other, one works at a time. */
function vmPorts(
  plan: NetworkPlan,
  config?: ProjectConfig,
  node = 0,
  slow?: ReadonlyMap<string, NicSpeed>,
): NetworkWay['vms'] {
  const home = plan.links.find((l) => l.name === plan.bridges[0]?.port);
  // Of one server: without the ports that have no cable, and as fast as the ports they are in.
  const cabled = home?.members.filter((m) => !config || !isWithoutCable(config, node, m.ref)) ?? [];
  if (!home || cabled.length === 0) return null;
  return {
    count: home.bondMode === 'active-backup' ? 1 : cabled.length,
    speed: cabled
      .map((m) => slow?.get(`server-${node}/${m.ref}`) ?? m.speed)
      .reduce((a, b) => (NIC_SPEED_GBPS[b] < NIC_SPEED_GBPS[a] ? b : a)),
  };
}

/** What is not so on servers with other ports; those that are alike together. */
function differing(config: ProjectConfig, plan: NetworkPlan): NetworkWay['unlike'] {
  const usual = JSON.stringify([storageApart(plan), vmPorts(plan)]);
  const out = new Map<string, NetworkWay['unlike'][number]>();
  /** Cables in a port of the switch that is slower than the one of the server. */
  const slow = new Map(slowPorts(switchFaces(config, plan)).map(({ port }) => [port.cable!.key, port.speed])); // prettier-ignore
  for (const { index, hostname } of allNodes(config)) {
    if (!config.network.nodePorts?.[String(index)]) continue;
    const own = planForNode(config, index, plan);
    const [apart, vms] = [storageApart(own), vmPorts(own, config, index, slow)];
    const key = JSON.stringify([apart, vms]);
    if (key === usual) continue;
    out.set(key, { hosts: [...(out.get(key)?.hosts ?? []), hostname], apart, vms });
  }
  return [...out.values()];
}

/** As fast as the ports of the switches its cables are in. */
function atPorts(
  vms: NetworkWay['vms'],
  faces: readonly SwitchFace[],
  plan: NetworkPlan,
): NetworkWay['vms'] {
  const home = plan.links.find((l) => l.name === plan.bridges[0]?.port)?.name;
  const slow = faces.flatMap((f) => f.ports.filter((p) => p.slow && p.cable?.of === 'server' && p.cable.row?.link === home)); // prettier-ignore
  const speed = slow.map((p) => p.speed).sort((a, b) => gbps(a) - gbps(b))[0];
  return vms && speed && gbps(speed) < gbps(vms.speed) ? { ...vms, speed } : vms;
}

/** The ways there are for this design, the best one first. */
export function networkWays(
  c: ProjectConfig,
  project: Project = { riskAcceptances: {}, servers: {}, guests: [], moves: undefined },
  locale: Locale = 'en',
): NetworkWay[] {
  const made = WAY_IDS.flatMap((id) => {
    const config = withNetworkWay(c, id);
    // As it is cabled now, with every cable where it is.
    return config ? [{ id, config: isSame(c, config) ? c : config }] : [];
  });
  // Two that come to the same are one.
  const all = made.filter((w, i) => !made.slice(0, i).some((x) => isSame(x.config, w.config)));
  const seen = all.map(({ id, config }) => {
    const plan = planNetwork(config);
    const { score, findings } = checkOf({ ...project, config }, locale);
    const open = findings.filter((f) => f.step === 'network' && isOpenWarning(f) && !f.live);
    const there = new Set(networkSwitches(config).map(switchId));
    const faces = switchFaces(config, plan, project.servers, locale, true).filter((f) => there.has(f.id)); // prettier-ignore
    return { id, config, plan, score, open, faces };
  });
  /** It speaks against none of them in particular. With one way only, what works is enough. */
  const everywhere = (f: Finding) =>
    seen.length === 1 ? f.severity !== 'critical' : seen.every((x) => x.open.some((o) => o.ruleId === f.ruleId && o.severity === f.severity)); // prettier-ignore
  /** The speed that is short, if one is: the fastest a server has on a switch, in any of the ways. */
  const cables = seen.flatMap((x) =>
    x.faces.flatMap((f) => f.cables.filter((k) => k.of === 'server')),
  );
  const top = cables.reduce((a, k) => (k.speed && gbps(k.speed) > gbps(a) ? k.speed : a), '1G' as NicSpeed); // prettier-ignore
  const speed: NicSpeed = gbps(top) >= 10 ? '10G' : '1G';
  const rows = seen.map(({ id, config, plan, score, open, faces }) => {
    const missing = new Map<NicSpeed, number>();
    for (const k of faces.flatMap((f) => f.homeless))
      missing.set(k.speed ?? '1G', (missing.get(k.speed ?? '1G') ?? 0) + 1);
    const told = faces.length > 0 && faces.every((f) => !f.guessed);
    const inFast = faces.map((f) => f.ports.filter((p) => gbps(p.speed) >= gbps(speed)));
    const used = inFast.map((ports) => ports.filter((p) => p.cable).length);
    const against = open.filter((f) => !everywhere(f) && !(missing.size > 0 && f.ruleId === 'network.switch-ports')); // prettier-ignore
    const mixed =
      plannedServersJack(config) !== 'sfp'
        ? []
        : faces
            .filter(
              (f) =>
                f.unfit.some((k) => k.of === 'server') ||
                (f.ten === 'rj45' &&
                  (f.guessed || f.ports.every((p) => p.speed !== '10G' || p.plug === 'rj45')) &&
                  f.cables.some(
                    (k) => k.of === 'server' && k.speed === '10G' && k.plug !== 'rj45',
                  )),
            ) // prettier-ignore
            .map((f) => f.title);
    const modules = faces.flatMap((f) => f.ports.filter((p) => p.misfit === 'module')).length;
    const stuck = open.filter((f) => STUCK.includes(f.ruleId) && everywhere(f));
    /** The fastest a server has there: what the switches have for each other is held against it. */
    const best = Math.max(1, ...faces.flatMap((f) => f.cables).filter((k) => k.of === 'server').map((k) => gbps(k.speed ?? '1G'))); // prettier-ignore
    const peers = (faces[0]?.cables ?? []).filter((k) => k.of === 'peer' && k.speed);
    const slowest = peers.map((k) => k.speed!).sort((a, b) => gbps(a) - gbps(b))[0];
    const behind = best < 10 ? [] : faces.filter((f) => !f.guessed).flatMap((f) => f.cables.filter((k) => k.of === 'device' && k.speed !== null && gbps(k.speed) < 10 && /^(?:router|pbs|veeam)/.test(k.key) && !(/^router/.test(k.key) && config.network.router?.kind !== 'firewall') && config.order?.cables?.[k.order?.key ?? '']?.speed === undefined)); // prettier-ignore
    const full = faces.filter((f) => !f.guessed && f.ports.every((p) => p.cable)).map((f) => f.title); // prettier-ignore
    /** Of a device nobody has said the ports of: a slower port does it as well. */
    const flexible = (k: Plugged) =>
      k.of === 'device' && k.speed !== null && gbps(k.speed) >= 10 && /^(?:router|pbs|veeam)/.test(k.key) && config.order?.cables?.[k.order?.key ?? '']?.speed === undefined; // prettier-ignore
    const most = (count: (f: SwitchFace) => number) => Math.max(0, ...faces.map(count));
    const extra = most((f) => f.cables.filter(flexible).length);
    const others = new Map<string, number>();
    for (const p of inFast.flat())
      if (p.cable && p.cable.of !== 'server')
        others.set(p.cable.of === 'peer' ? '' : p.cable.device, (others.get(p.cable.of === 'peer' ? '' : p.cable.device) ?? 0) + 1); // prettier-ignore
    const tone: NetworkWay['tone'] =
      mixed.length > 0 || missing.size > 0 || against.some((f) => f.severity === 'critical')
        ? 'no'
        : against.length > 0 ||
            full.length > 0 ||
            stuck.length > 0 ||
            modules > 0 ||
            asOneOpen(config)
          ? 'warn'
          : 'yes';
    return {
      score,
      way: {
        ...{ id, config, now: isSame(c, config), tone, apart: storageApart(plan), against },
        ports: {
          speed,
          used: used.reduce((a, b) => a + b, 0),
          of: told ? inFast.reduce((n, p) => n + p.length, 0) : null,
        },
        ...{ mixed, modules, stuck, full, asOne: asOneOpen(config) },
        between: slowest && gbps(slowest) < best ? { count: peers.length, speed: slowest } : null,
        slower:
          behind.length > 0
            ? { speed: behind[0]!.speed!, names: [...new Set(behind.map((k) => k.device))] }
            : null,
        others: [...others].map(([name, count]) => ({ name, count })),
        vms: atPorts(vmPorts(plan), faces, plan),
        unlike: differing(config, plan),
        better:
          extra > 0
            ? {
                ...{ speed: '10G' as const, count: extra },
                names: [...new Set(faces.flatMap((f) => f.cables.filter(flexible).map((k) => k.device)))], // prettier-ignore
              }
            : null,
        needs: NIC_SPEEDS.flatMap((s) => {
          const count = most(
            (f) => f.cables.filter((k) => (flexible(k) ? '1G' : (k.speed ?? '1G')) === s).length,
          );
          return count > 0 ? [{ speed: s, count }] : [];
        }),
        slots: faces.some((f) => f.homeless.length > 0) && faces.every((f) => f.homeless.length === 0 || slowSlots(f)) ? '10G' : null, // prettier-ignore
        missing: [...missing]
          .map(([s, count]) => ({ speed: s, count }))
          .sort((a, b) => gbps(b.speed) - gbps(a.speed)),
      } satisfies NetworkWay,
    };
  });
  // Up to three servers a cable to each of the others is simple; then the switches grow better.
  const usual: WayId[] = c.cluster.nodeCount <= 3 ? ['direct', 'switched', 'few'] : ['switched', 'direct', 'few']; // prettier-ignore
  return rows
    .sort(
      (a, b) =>
        RANK[a.way.tone] - RANK[b.way.tone] ||
        b.score - a.score ||
        usual.indexOf(a.way.id) - usual.indexOf(b.way.id),
    )
    .map((r) => r.way);
}

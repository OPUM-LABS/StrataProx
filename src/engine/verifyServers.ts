// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { sizesApart } from './guestSpace.ts';
import { jobsApart } from './jobsApart.ts';
import { plannedHearers } from './notifications.ts';
import { powers, quorateNow, serverStates, type Known } from './serverState.ts';
import { netAddress } from './networkGenerator.ts';
import { unplannedNets } from './serverNets.ts';
import { timeServers } from './timeServers.ts';
import { hasBackup, usesPbs } from '../model/backupTargets.ts';
import type { HelpId } from './lineHelp.ts';
import type { WizardStep } from '../lib/routes.ts';
import { NIC_SPEED_GBPS, nodeCompute } from '../model/derive.ts';
import {
  hasCeph,
  mainStorageId,
  planStorages,
  storageNodes,
  ZFS_POOL,
  type PlanStorage,
} from '../model/extraStorage.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { DiskSet, ProjectConfig, TrafficRole } from '../model/schema.ts';
import { configForNode } from '../model/nicNames.ts';
import { diskDifferences } from './realStorage.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { formatTb, osdLayout } from './cephCapacity.ts';
import { installedRamGb } from './collector.ts';
import { nodeStepKey } from './deploymentPlan.ts';
import { checkCabling } from './cabling.ts';
import { bridgeOnServer } from './mainBridge.ts';
import { unplannedBridges } from './moreBridges.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, nodeCidr, nodeIp, roleIp, type NodeInfo } from './networkRenderer.ts';

/**
 * Checks a read of the servers against the plan (PLAN.md v1.5 item 3): the version and the
 * hardware, addresses on the planned ports, bonds up at the planned speed, jumbo frames, pings
 * between the servers, time sync, repository, cluster, Ceph and every storage. Each group of
 * checks proves one plan step; a step passes when all its checks pass.
 *
 * It asks what a server does, not what its interfaces are called: on a cluster that was built
 * without StrataProx an address can be on `vmbr1` where the plan says `eno1`, over the same port.
 */

/** What Ceph says while it is told to leave its data where it is. */
export const NOOUT_SET = 'noout flag(s) set';

export type CheckState = 'pass' | 'fail' | 'unknown';
export interface CheckLine {
  state: CheckState;
  text: string;
  /** For a list on a page: the text without its many names, which open with a click. */
  brief?: { text: string; names: string[] };
  /** What to run on its server. */
  command?: string;
  /** The one server it is about. */
  host?: string;
  /** Names the matter when the text also counts, e.g. hours. */
  key?: string;
  /** What it means and what to do, for a red line of a running cluster. */
  help?: HelpId;
  /** ZFS pools in trouble there. */
  pools?: string[];
  /** Another server did not answer it; until that one is set up too, it cannot. */
  ping?: true;
  /** StrataProx cannot look there at all, so nothing failed. */
  aside?: true;
  /** It was not there at the read of the day before (lib/sinceThen.ts). */
  fresh?: true;
  /** Where the design says how it should be. */
  go?: { step: WizardStep; field?: string };
  /** The step of the plan that sets it up, by its key. */
  step?: string;
  /** What the design can take over from the server. */
  take?: Taken;
  /** Says only that servers are off. */
  offline?: true;
  /** Nothing but ports without a link: they may have no cable on purpose. */
  noLink?: string[];
}
/** Parts of the design that can be set to what a server reports. */
export type Taken =
  'version' | 'hardware' | 'bootDisk' | 'repository' | 'bridge' | 'moreBridges' | 'serverNets';
/** What the design says and no read tells, or StrataProx does not look at. */
export type NotCompared = 'bondMode' | 'ha' | 'sdn' | 'firewall' | 'backupJob' | 'mesh' | 'guests';
export interface ServerCheck {
  node: NodeInfo;
  /** When the server was read; '' = not read. */
  collectedAt: string;
  lines: CheckLine[];
}
export interface VerifyReport {
  servers: ServerCheck[];
  cluster: CheckLine[];
  /** Plan step keys whose checks all pass. */
  passing: string[];
  /** Step keys with at least one failing check. */
  failing: string[];
  /** Per step key that does not pass: what is wrong or not known. */
  reasons: Record<string, string[]>;
  notCompared: NotCompared[];
  /** When the oldest of these reads was made; '' = none. */
  oldest: string;
}

/** Every address the servers should answer on, with its MTU, for `--peers`. */
export function checkPeers(config: ProjectConfig, base: NetworkPlan): string[] {
  const out = new Set<string>();
  for (const node of allNodes(config)) {
    const plan = planForNode(config, node.index, base);
    for (const a of plan.assignments) {
      if (!a.hostAddressed || a.sharesAddressWith) continue;
      const ip =
        a.link === 'mesh' && plan.mesh
          ? nodeIp(node, plan.mesh.role, plan.mesh.subnet)
          : roleIp(plan, a.role, node);
      const mtu = a.link === 'mesh' && plan.mesh ? plan.mesh.mtu : a.mtu;
      if (ip) out.add(mtu === 1500 ? ip : `${ip}:${mtu}`);
    }
  }
  const gw = config.network.addressing.gateway;
  if (gw) out.add(gw);
  return [...out];
}

/** The collector command for the check: every server, every planned address. */
export function checkCommand(config: ProjectConfig, base: NetworkPlan, file: string): string {
  const cluster = allNodes(config).length > 1 ? ' --cluster' : '';
  return `bash ${file}${cluster} --peers ${checkPeers(config, base).join(',')}`;
}

export function verifyServers(
  config: ProjectConfig,
  base: NetworkPlan,
  allReads: Record<string, ServerFacts>,
  locale: Locale = 'en',
  /** The project they belong to: which server is out for work, replaced, or newer than the read. */
  known: Known = {},
): VerifyReport {
  const servers = currentReads(allReads);
  const t = MESSAGES[locale].engine.verify;
  const roles = MESSAGES[locale].common.labels.trafficRole;
  const num = MESSAGES[locale].common.num;
  const gbe = (gbps: number) => `${num(String(gbps))} GbE`;
  const nodes = allNodes(config);
  const groups = new Map<string, CheckState[]>();
  const reasons: Record<string, string[]> = {};
  const add = (
    lines: CheckLine[],
    key: string | null,
    state: CheckState,
    text: string,
    go?: CheckLine['go'],
    take?: Taken,
  ) => {
    const differs = state === 'fail';
    lines.push({
      ...{ state, text },
      ...(differs && go && { go }),
      ...(differs && take && { take }),
      ...(differs && key && { step: key }),
    });
    if (key) groups.set(key, [...(groups.get(key) ?? []), state]);
    if (key && state !== 'pass') reasons[key] = [...(reasons[key] ?? []), text];
  };

  const differ = diskDifferences(config, servers);
  const read = nodes.map((n) => servers[String(n.index)]).filter((f): f is ServerFacts => !!f);
  const cabling = checkCabling(config, base, servers);
  /** Off by now: one line says so, and the rest that follows from it is no difference. */
  const states = serverStates({ ...known, config, servers: allReads });
  const isOf = new Map(states.map((s) => [s.node, s.is]));
  /** Which reads tell nothing any more: also of a server that was switched off from here since. */
  const offHosts: ReadonlySet<string> = new Set([
    ...powers(allReads).off,
    ...states.filter((s) => s.is === 'out').map((s) => s.host),
  ]);
  /** The server an open change puts in place of a dead one: its disks are a later step of it. */
  const replacing = known.change?.repair?.kind === 'server' ? known.change.repair.node : 0;
  const offIps = new Set([
    ...read.filter((f) => offHosts.has(f.host)).flatMap((f) => f.live.ifaces.flatMap((i) => i.addrs.map((a) => a.split('/')[0]!))), // prettier-ignore
    ...nodes.filter((n) => offHosts.has(n.hostname)).flatMap((n) => base.assignments.flatMap((a) => roleIp(base, a.role, n)?.split('/')[0] ?? [])), // prettier-ignore
  ]);
  const serverChecks = nodes.map((node): ServerCheck => {
    const f = servers[String(node.index)];
    const lines: CheckLine[] = [];
    if (!f) return { node, collectedAt: '', lines };
    if (offHosts.has(node.hostname)) {
      add(lines, null, 'unknown', t.serverOff);
      return { node, collectedAt: f.collectedAt, lines };
    }
    const key = (id: string) => nodeStepKey(id, node.index);
    const live = f.live;
    if (live.ifaces.length === 0) {
      add(lines, key('network.deploy'), 'unknown', t.oldRead);
      return { node, collectedAt: f.collectedAt, lines };
    }
    const plan = planForNode(config, node.index, base);
    const iface = (name: string) => live.ifaces.find((i) => i.name === name);
    const nic = (name: string) => f.nics.find((n) => n.name === name);
    /** The cards an interface runs over in the end. */
    const cardsUnder = (name: string, depth = 0): string[] => {
      const i = iface(name);
      if (!i || depth > 5) return [];
      if (i.kind === 'nic') return [name];
      const base = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : '';
      const below = base ? [base] : live.ifaces.filter((x) => x.master === name).map((x) => x.name);
      return [...new Set(below.flatMap((x) => cardsUnder(x, depth + 1)))].sort();
    };
    const tagOf = (name: string) => /\.(\d+)$/.exec(name)?.[1] ?? null;
    // `nicN` is the plan's placeholder, but also what Proxmox VE 9 calls pinned ports.
    // One of them is enough: the others are ports the design has and this server has not.
    const named = plan.links.some((l) =>
      l.members.some((m) => m.name !== m.slot || iface(m.name)?.kind === 'nic'),
    );

    // Every server has at least the storage `local`: an empty list was not read.
    const storages = live.storageStatus?.length ? live.storageStatus : null;
    // What the same read says elsewhere of storages on this server: such a one is not missing.
    const pbsHere = f.stored?.find((s) => s.type === 'pbs')?.storage;
    const seenHere = new Set([
      ...(f.diskUse ?? []).flatMap((u) => u.storages),
      ...(f.stored ?? []).map((s) => s.storage),
    ]);

    // The machine itself.
    const major = Number(f.pveVersion.split('.')[0]);
    if (major) {
      const right = major === config.meta.pveVersion;
      add(
        lines,
        null,
        right ? 'pass' : 'fail',
        right
          ? t.version(f.pveVersion)
          : t.versionWrong(f.pveVersion, String(config.meta.pveVersion)),
        undefined,
        // Not while the servers differ from each other, as in the middle of an upgrade.
        (major === 8 || major === 9) &&
          read.every((r) => Number(r.pveVersion.split('.')[0]) === major)
          ? 'version'
          : undefined,
      );
    }
    const planned = nodeCompute(config, node.index);
    if (planned.cores > 0) {
      const cores = f.cpu ? f.cpu.sockets * f.cpu.coresPerSocket : 0;
      if (cores === 0) add(lines, null, 'unknown', t.coresUnknown);
      else if (cores >= planned.cores) add(lines, null, 'pass', t.cores(cores, planned.cores));
      else
        add(
          lines,
          null,
          'fail',
          t.coresFewer(cores, planned.cores),
          { step: 'cluster', field: 'cluster.compute.coresPerSocket' },
          'hardware',
        );
    }
    if (planned.ramPerNodeGb > 0) {
      const ram = f.memGib ? installedRamGb(f.memGib) : 0;
      if (ram === 0) add(lines, null, 'unknown', t.ramUnknown);
      else if (ram >= planned.ramPerNodeGb)
        // Much more is no reserve but another design: the papers would name the wrong number (round 27).
        if (ram >= planned.ramPerNodeGb * 1.1 && config.meta.running)
          add(lines, null, 'fail', t.ram(ram, planned.ramPerNodeGb), { step: 'cluster', field: 'cluster.compute.ramPerNodeGb' }, 'hardware'); // prettier-ignore
        else add(lines, null, 'pass', t.ram(ram, planned.ramPerNodeGb));
      else
        add(
          lines,
          null,
          'fail',
          t.ramLess(ram, planned.ramPerNodeGb),
          { step: 'cluster', field: 'cluster.compute.ramPerNodeGb' },
          'hardware',
        );
    }
    if (f.bootDisk) {
      const disks = MESSAGES[locale].engine.inventory.bootDisks;
      const right = f.bootDisk === config.storage.bootDisk;
      add(
        lines,
        null,
        right ? 'pass' : 'fail',
        right
          ? t.boot(disks[f.bootDisk])
          : t.bootWrong(disks[f.bootDisk], disks[config.storage.bootDisk]),
        { step: 'storage', field: 'storage.bootDisk' },
        read.every((r) => r.bootDisk === f.bootDisk) ? 'bootDisk' : undefined,
      );
    }

    // How many ports of each speed there are, and the disks of the pools: both can be counted
    // without a name.
    const wanted = configForNode(config, node.index).network.nicGroups;
    const speeds = f.nics.map((n) => n.maxMbps ?? n.speedMbps);
    /** Told by their number: each port that is missing would only say it again. */
    let fewer = false;
    if (config.meta.running && speeds.length > 0 && speeds.every((s) => s !== null && s > 0)) {
      const gbps = [...new Set([...wanted.map((g) => NIC_SPEED_GBPS[g.speed]), ...speeds.map((s) => s! / 1000)])].sort((a, b) => a - b); // prettier-ignore
      const say = (count: (g: number) => number) =>
        gbps.flatMap((g) => (count(g) > 0 ? [`${count(g)} × ${g} GbE`] : [])).join(' + ');
      const has = say((g) => speeds.filter((s) => s === g * 1000).length);
      const should = say((g) => wanted.filter((x) => NIC_SPEED_GBPS[x.speed] === g).reduce((n, x) => n + x.count, 0)); // prettier-ignore
      const at = { step: 'network', field: 'network.nicGroups' } as const;
      if (has === should) add(lines, null, 'pass', t.portCount(has));
      else {
        add(lines, null, 'fail', t.portCountOther(has, should), at);
        fewer = speeds.length < wanted.reduce((n, x) => n + x.count, 0);
      }
    }
    for (const d of config.meta.running ? differ.filter((x) => x.node === node.index) : []) {
      const { media, group } = MESSAGES[locale].storage.disks;
      const say = (s: DiskSet) => group(s.disks, MESSAGES[locale].common.num(formatTb(s.sizeTb)), media[s.media]); // prettier-ignore
      add(lines, null, 'fail', t.disksOther(d.id, say(d.real), d.design ? say(d.design) : t.none), { step: 'storage' }); // prettier-ignore
    }

    // Addresses on the planned interfaces.
    for (const a of plan.assignments) {
      if (!a.hostAddressed || a.sharesAddressWith) continue;
      const label = [
        a.role,
        ...plan.assignments.filter((b) => b.sharesAddressWith === a.role).map((b) => b.role),
      ]
        .map((r: TrafficRole) => roles[r])
        .join(', ');
      if (a.link === 'mesh' && plan.mesh) {
        const ip = nodeIp(node, plan.mesh.role, plan.mesh.subnet);
        const on = live.ifaces.find((i) => i.addrs.some((x) => x.startsWith(`${ip}/`)));
        if (on) add(lines, key('network.deploy'), 'pass', t.address(label, `${ip}`, on.name));
        else add(lines, key('network.deploy'), 'fail', t.addressMissing(label, `${ip}`));
        continue;
      }
      const cidr = nodeCidr(node, a.role, a.subnet);
      if (!cidr) continue;
      const step = key('network.deploy');
      const net = { step: 'network' } as const;
      const ip = cidr.split('/')[0]!;
      const i = live.ifaces.find((x) => x.addrs.some((y) => y.split('/')[0] === ip));
      if (!i) {
        const there = iface(a.iface);
        const has = there?.addrs.join(', ');
        add(
          lines,
          step,
          'fail',
          has ? t.addressWrong(label, a.iface, cidr, has) : t.addressMissing(label, cidr),
          net,
        );
        continue;
      }
      if (!i.addrs.includes(cidr)) {
        const has = i.addrs.find((y) => y.split('/')[0] === ip)!;
        add(lines, step, 'fail', t.addressWrong(label, i.name, cidr, has), net);
        continue;
      }
      if (!i.up) {
        add(lines, step, 'fail', t.ifaceDown(i.name));
        continue;
      }
      // What counts is the way it takes, whatever it is called.
      const same = i.name === a.iface;
      const [has, wants] = [tagOf(i.name), tagOf(a.iface)];
      const under = cardsUnder(i.name);
      const cards = (plan.links.find((l) => l.name === a.link)?.members ?? [])
        .map((m) => m.name)
        .sort();
      if (has !== wants)
        add(lines, step, 'fail', t.otherVlan(label, i.name, has ?? t.none, wants ?? t.none), net);
      else if (named && under.length > 0 && under.join() !== cards.join())
        add(
          lines,
          step,
          'fail',
          t.otherPorts(label, i.name, under.join(', '), cards.join(', ')),
          net,
        );
      else
        add(lines, step, 'pass', same ? t.address(label, cidr, i.name) : t.addressAs(label, cidr, i.name, a.iface)); // prettier-ignore
      if (!same && a.mtu === 9000 && i.mtu < 9000)
        add(lines, key('network.mtu'), 'fail', t.mtuWrong(i.name, i.mtu, 9000), net);
    }

    // Networks of the servers with a job of their own.
    const cardsOf = (link: string) =>
      (plan.links.find((l) => l.name === link)?.members ?? []).map((m) => m.name).sort();
    const otherCards = (name: string, link: string) => {
      const under = cardsUnder(name);
      return under.length > 0 && under.join() !== cardsOf(link).join();
    };
    for (const n of plan.nets) {
      const cidr = netAddress(n, node);
      if (!cidr) continue;
      const label = n.name || `VLAN ${n.vlan}`;
      const at = { step: 'network', field: 'network.serverNets' } as const;
      const i = live.ifaces.find((x) => x.addrs.includes(cidr));
      if (!i) add(lines, key('network.deploy'), 'fail', t.addressMissing(label, cidr), at);
      else if (!i.up) add(lines, key('network.deploy'), 'fail', t.ifaceDown(i.name));
      else if (tagOf(i.name) !== `${n.vlan}`)
        add(lines, key('network.deploy'), 'fail', t.otherVlan(label, i.name, tagOf(i.name) ?? t.none, `${n.vlan}`), at); // prettier-ignore
      else if (i.name === n.iface)
        add(lines, key('network.deploy'), 'pass', t.address(label, cidr, i.name));
      else if (named && otherCards(i.name, n.link))
        add(lines, key('network.deploy'), 'fail', t.otherPorts(label, i.name, cardsUnder(i.name).join(', '), cardsOf(n.link).join(', ')), at); // prettier-ignore
      else add(lines, key('network.deploy'), 'pass', t.addressAs(label, cidr, i.name, n.iface));
    }

    // The bridge the guests hang on.
    for (const b of plan.bridges) {
      const there = iface(b.name);
      if (there?.kind === 'bridge') add(lines, key('network.deploy'), 'pass', t.bridge(b.name));
      else if (b.more)
        add(lines, key('network.deploy'), 'fail', t.bridgeMissing(b.name), {
          step: 'network',
          field: 'network.bridges',
        });
      else {
        const called = bridgeOnServer(config, node.index, f);
        const at = { step: 'network', field: 'network.bridge' } as const;
        if (called)
          add(lines, key('network.deploy'), 'fail', t.bridgeCalled(called, b.name), at, 'bridge'); // prettier-ignore
        else add(lines, key('network.deploy'), 'fail', t.bridgeMissing(b.name), at);
      }
    }

    // Ticked is not done: the server itself says who gets in.
    const byPassword = f.setup?.sshPasswords;
    if (config.security.sshKeysOnly && typeof byPassword === 'boolean')
      add(lines, 'security.ssh', byPassword ? 'fail' : 'pass', byPassword ? t.sshPasswords : t.sshKeys); // prettier-ignore

    // Where the cables go, as far as the switches say who they are.
    const lldp = key('features.lldp');
    if (config.network.lldp && live.neighbours === null) add(lines, lldp, 'fail', t.lldpMissing);
    else if (config.network.lldp && live.neighbours?.length === 0)
      add(lines, lldp, 'unknown', t.lldpSilent);
    else if (config.network.lldp && live.neighbours) add(lines, lldp, 'pass', t.lldp);
    if (cabling) {
      const ports = { step: 'network', field: 'network.portLayout' } as const;
      const on = <T extends { node: number }>(list: T[]) =>
        list.filter((x) => x.node === node.index);
      for (const x of on(cabling.oneSwitch))
        add(lines, null, 'fail', t.oneSwitch(x.link, x.name), ports);
      for (const x of on(cabling.corosync))
        add(lines, null, 'fail', t.ringsTogether(x.name), ports);
      // A running cluster keeps its cables, as long as a switch can fail.
      const wrong = config.meta.running ? [] : on(cabling.wrong);
      for (const x of wrong) add(lines, null, 'fail', t.plugged(x.nic, x.name, x.wants), ports);
      const right = cabling.right.get(node.index) ?? 0;
      if (right > 0) add(lines, null, 'pass', t.cabled(right));
    }

    // The main bridge under another name is told above.
    const called = bridgeOnServer(config, node.index, f);
    const more = unplannedBridges(config, f.live.ifaces).filter((i) => i.name !== called);
    if (more.length > 0)
      add(
        lines,
        null,
        'fail',
        t.moreBridges(more.map((i) => i.name).join(', ')),
        { step: 'network', field: 'network.bridges' },
        'moreBridges',
      );

    const nets = unplannedNets(config, node.index, f);
    if (nets.length > 0)
      add(
        lines,
        null,
        'fail',
        t.serverNets(nets.map((n) => n.iface).join(', ')),
        { step: 'network', field: 'network.serverNets' },
        'serverNets',
      );

    // Ports and bonds: up, in the right bond, at the planned speed or faster.
    if (!named) add(lines, null, 'unknown', t.portsUnnamed);
    for (const l of named ? plan.links : []) {
      if (l.purposes.length === 1 && l.purposes[0] === 'unused') continue;
      if (fewer && l.members.every((m) => !iface(m.name))) continue;
      const step = key(l.kind === 'bond' ? 'network.bonds' : 'network.deploy');
      const isMeant = (m: (typeof l.members)[number]) =>
        iface(m.name)?.up === false && isWithoutCable(config, node.index, m.ref);
      const meant = l.members.filter(isMeant);
      if (meant.length > 0)
        add(lines, step, 'pass', t.noCable(meant.map((m) => m.name).join(', ')));
      if (meant.length === l.members.length) continue;
      const problems: string[] = [];
      const dark: string[] = [];
      let fastest = l.gbps;
      if (l.kind === 'bond') {
        const b = iface(l.name);
        if (!b || b.kind !== 'bond') {
          add(lines, step, 'fail', t.bondMissing(l.name), { step: 'network' });
          continue;
        }
      }
      for (const m of l.members.filter((x) => !isMeant(x))) {
        const port = iface(m.name);
        const speed = nic(m.name)?.speedMbps ?? null;
        if (!port) problems.push(t.portMissing(m.name));
        else if (l.kind === 'bond' && port.master !== l.name)
          problems.push(t.notInBond(m.name, l.name));
        else if (!port.up) {
          dark.push(m.name);
          problems.push(t.portDown(m.name));
        } else if (speed !== null && speed < l.gbps * 1000)
          problems.push(t.portSpeed(m.name, gbe(speed / 1000), gbe(l.gbps)));
        else if (speed !== null) fastest = Math.max(fastest, speed / 1000);
      }
      const there = l.members.filter((m) => !isMeant(m));
      const names = there.map((m) => m.name).join(', ');
      // Virtual cards tell no speed: up, but not proven to run as planned.
      const told = there.every((m) => (nic(m.name)?.speedMbps ?? null) !== null);
      // Faster than planned is no fault.
      const speed = !told
        ? null
        : fastest > l.gbps
          ? t.faster(gbe(fastest), gbe(l.gbps))
          : gbe(l.gbps);
      if (problems.length > 0) {
        // A single port is named in its own problem already.
        const single = l.kind === 'nic' && l.members.length === 1;
        const onlyDown = dark.length === problems.length;
        add(
          lines,
          step,
          'fail',
          single ? problems.join('; ') : `${l.name}: ${problems.join('; ')}`,
          { step: 'network', ...(onlyDown && { field: 'network.noCable' }) },
        );
        if (onlyDown) lines.at(-1)!.noLink = dark;
      } else
        add(
          lines,
          step,
          'pass',
          l.kind === 'bond' ? t.bondUp(l.name, names, speed) : t.portUp(names, speed),
        );
    }

    // Jumbo frames: MTU on the interfaces, and pings that get through unfragmented.
    const jumbo = [
      ...plan.links.filter((l) => l.mtu === 9000).map((l) => l.name),
      ...plan.bridges.filter((b) => b.mtu === 9000).map((b) => b.name),
    ];
    for (const name of jumbo) {
      const found = iface(name);
      if (!found) continue; // reported as missing above
      const mtu = found.mtu;
      if (mtu >= 9000) add(lines, key('network.mtu'), 'pass', t.mtu(name, mtu));
      else add(lines, key('network.mtu'), 'fail', t.mtuWrong(name, mtu, 9000));
    }
    // Without pings the jumbo frames are not proven: the switch may still drop them.
    if (live.pings === null)
      add(lines, jumbo.length > 0 ? key('network.mtu') : null, 'unknown', t.noPings);
    else {
      const failed = live.pings.filter((p) => !p.ok && !offIps.has(p.target));
      for (const p of failed) {
        add(lines, p.mtu > 1500 ? key('network.mtu') : null, 'fail', t.pingFailed(p.target, p.mtu));
        lines.at(-1)!.ping = true;
      }
      const ok = live.pings.filter((p) => p.ok);
      if (ok.length > 0) add(lines, null, 'pass', t.pingsOk(ok.length));
      if (ok.some((p) => p.mtu > 1500))
        groups.set(key('network.mtu'), [...(groups.get(key('network.mtu')) ?? []), 'pass']);
    }

    // The installer sets it once; the setup script brings a change.
    const { dnsServer } = config.network.addressing;
    if (f.dns === null) add(lines, null, 'unknown', t.dnsUnknown);
    else if (f.dns === dnsServer) add(lines, null, 'pass', t.dns(dnsServer));
    // It asks a service of its own, such as systemd-resolved, and that one whoever it was told.
    else if (/^127\.|^::1$/.test(f.dns)) add(lines, null, 'unknown', t.dnsSelf(f.dns));
    else
      add(
        lines,
        null,
        'fail',
        (config.meta.running ? t.dnsDiffers : t.dnsWrong)(dnsServer, f.dns),
        {
          step: 'network',
          field: 'network.addressing.dnsServer',
        },
      );

    // Time and repository.
    const time = timeServers(config);
    if (time.length > 0 && f.timeServers) {
      const missing = time.filter((x) => !f.timeServers!.includes(x));
      if (missing.length === 0)
        add(lines, key('repos.time-servers'), 'pass', t.timeServers(time.join(', ')));
      else
        add(lines, key('repos.time-servers'), 'fail', t.timeServersWrong(missing.join(', ')), {
          step: 'network',
          field: 'network.addressing.timeServers',
        });
    }
    if (live.timeSynced === null) add(lines, key('repos.time'), 'unknown', t.timeUnknown);
    else
      add(
        lines,
        key('repos.time'),
        live.timeSynced ? 'pass' : 'fail',
        live.timeSynced ? t.timeOk : t.timeOff,
      );
    const repo = config.backup.repository;
    if (f.repository === repo) add(lines, key('repos.configure'), 'pass', t.repository(repo));
    else
      add(
        lines,
        key('repos.configure'),
        'fail',
        t.repositoryWrong(repo, f.repository),
        { step: 'cluster', field: 'backup.repository' },
        f.repository && read.every((r) => r.repository === f.repository) ? 'repository' : undefined,
      );

    // Every storage the plan has on this server, as Proxmox VE sees it.
    const { primary, zfs, bootDisk } = config.storage;
    const zfsMain =
      primary === 'zfs-replication' && (zfs.place === 'own' || bootDisk === 'zfs-mirror');
    const stepOf = (p: PlanStorage): string | null =>
      p.main
        ? p.kind === 'ceph'
          ? 'storage.ceph-osd'
          : p.kind === 'shared-file'
            ? 'storage.nas'
            : p.kind === 'shared-block'
              ? p.blockProtocol.startsWith('nvme')
                ? 'storage.nvme-lvm'
                : 'storage.shared-lvm'
              : primary === 'local'
                ? 'storage.local'
                : null
        : `storage.extra.${p.id}`;
    for (const p of planStorages(config)) {
      if (!storageNodes(config, p).includes(node.index) || (p.main && zfsMain)) continue;
      const found = storages?.find((s) => s.id === p.id);
      const go = { step: 'storage', field: p.main ? 'storage.primary' : 'storage.extra' } as const;
      if (storages === null) add(lines, stepOf(p), 'unknown', t.storageUnknown);
      else if (!found && seenHere.has(p.id))
        add(lines, stepOf(p), 'unknown', t.storageUnlisted(p.id));
      else if (!found) add(lines, stepOf(p), 'fail', t.storageMissing(p.id), go);
      else if (found.active) add(lines, stepOf(p), 'pass', t.storageActive(p.id));
      else add(lines, stepOf(p), 'fail', t.storageInactive(p.id));
    }
    if (hasCeph(config)) {
      const want = osdLayout(config, node.index).osdsPerNode;
      const osds = read.find((r) => r.cephCluster)?.cephCluster?.osds;
      const up = osds?.filter((o) => o.host === f.host && o.up && o.in).length;
      if (up === undefined) add(lines, 'storage.ceph-osd', 'unknown', t.osdsUnknown);
      else if (up >= want) add(lines, 'storage.ceph-osd', 'pass', t.osds(up, want));
      else if (node.index === replacing)
        add(lines, 'storage.ceph-osd', 'unknown', MESSAGES[locale].engine.change.checks.osdsNext(f.host, up, want)); // prettier-ignore
      else
        add(lines, 'storage.ceph-osd', 'fail', t.osdsFewer(up, want), {
          step: 'storage',
          field: 'storage.ceph.osdsPerNode',
        });
    }

    // The ZFS pool of the guests, and its storage in Proxmox VE.
    if (zfsMain && storageNodes(config).includes(node.index)) {
      const step = 'storage.zfs-pools';
      const id = mainStorageId(config);
      const pools = f.setup?.zpools;
      // An imported cluster may call its storage and pool otherwise.
      const pool = pools?.find((p) => p.name === id);
      if (pools && (pool || id === ZFS_POOL)) {
        if (!pool) add(lines, step, 'fail', t.poolMissing(id));
        else if (!pool.health) add(lines, step, 'unknown', t.poolHealthUnknown(id));
        else add(lines, step, pool.health === 'ONLINE' ? 'pass' : 'fail', t.pool(id, pool.health));
      }
      const storage = storages?.find((s) => s.id === id);
      if (storages === null) add(lines, step, 'unknown', t.storageUnknown);
      else if (!storage && seenHere.has(id)) add(lines, step, 'unknown', t.storageUnlisted(id));
      else if (!storage) add(lines, step, 'fail', t.storageMissing(id));
      else
        add(
          lines,
          step,
          storage.active ? 'pass' : 'fail',
          storage.active ? t.storageActive(id) : t.storageInactive(id),
        );
    }

    // Backup storage reachable from this server.
    if (usesPbs(config)) {
      const pbs = (storages ?? []).filter((s) => s.type === 'pbs');
      if (storages === null) add(lines, 'backup.pbs-connect', 'unknown', t.storageUnknown);
      else if (pbs.length === 0 && pbsHere)
        add(lines, 'backup.pbs-connect', 'unknown', t.storageUnlisted(pbsHere));
      else if (pbs.length === 0) add(lines, 'backup.pbs-connect', 'fail', t.pbsMissing);
      else
        for (const s of pbs)
          add(
            lines,
            'backup.pbs-connect',
            s.active ? 'pass' : 'fail',
            s.active ? t.pbsActive(s.id) : t.pbsInactive(s.id),
          );
    }
    return { node, collectedAt: f.collectedAt, lines };
  });

  // Cluster-wide: membership, quorum, Corosync links, Ceph health.
  const cluster: CheckLine[] = [];
  if (nodes.length > 1 && read.length > 0) {
    const name = config.cluster.clusterName;
    const all = read.length === nodes.length;
    if (!all) add(cluster, 'cluster.verify', 'unknown', t.notAllRead(read.length, nodes.length));
    const wrong = read
      .filter((f) => !offHosts.has(f.host))
      .filter(
        // One that is off may be out of the cluster already, as while it is replaced.
        (f) => f.cluster?.name !== name || f.cluster.nodes.length > nodes.length || nodes.some((n) => isOf.get(n.index) !== 'new' && !offHosts.has(n.hostname) && !f.cluster!.nodes.includes(n.hostname)), // prettier-ignore
      );
    /** Of the design, and in no cluster yet: the others are where they belong. */
    /** Added after that read, which cannot know them. */
    const isNewer = (n: NodeInfo) => isOf.get(n.index) === 'new';
    if (nodes.some(isNewer)) add(cluster, 'cluster.verify', 'unknown', t.notReadYet(nodes.filter(isNewer).map((n) => n.hostname).join(', '))); // prettier-ignore
    const outside = nodes.filter((n) => !isNewer(n) && !offHosts.has(n.hostname) && !read.some((f) => f.host === n.hostname || f.cluster?.nodes.includes(n.hostname))); // prettier-ignore
    const named = wrong.filter((f) => f.cluster?.name !== name || f.cluster.nodes.length > nodes.length || nodes.some((n) => !isNewer(n) && !offHosts.has(n.hostname) && !outside.includes(n) && !f.cluster!.nodes.includes(n.hostname))); // prettier-ignore
    if (wrong.length > 0 && named.length === 0)
      add(cluster, 'cluster.verify', 'fail', t.notJoinedYet(outside.map((n) => n.hostname).join(', '), name)); // prettier-ignore
    else if (wrong.length > 0)
      add(
        cluster,
        'cluster.verify',
        'fail',
        t.clusterWrong(name, nodes.length, named.map((f) => f.host).join(', ')),
      );
    else add(cluster, 'cluster.verify', 'pass', t.clusterOk(name, nodes.length));
    // What one server knows to be wrong counts, whatever another one did not tell.
    const quorum = quorateNow(servers);
    if (quorum === false) add(cluster, 'cluster.verify', 'fail', t.notQuorate);
    else if (quorum === null) add(cluster, 'cluster.verify', 'unknown', t.quorumUnknown);
    else add(cluster, 'cluster.verify', 'pass', t.quorate);
    const off = nodes.filter((n) => ['off', 'dead'].includes(isOf.get(n.index)!));
    for (const n of nodes.filter((x) => isOf.get(x.index) === 'out'))
      add(cluster, 'cluster.verify', 'unknown', MESSAGES[locale].engine.change.checks.outNow(n.hostname)); // prettier-ignore
    if (powers(allReads).members === null)
      add(cluster, 'cluster.verify', 'unknown', t.onlineUnknown); // prettier-ignore
    else if (states.every((s) => s.is === 'on'))
      add(cluster, 'cluster.verify', 'pass', t.allOnline(nodes.length));
    else if (off.length > 0) {
      add(cluster, 'cluster.verify', 'fail', t.offline(off.map((n) => n.hostname).join(', ')));
      cluster.at(-1)!.offline = true;
    }
    const broken = brokenLinks(read);
    if (broken && offHosts.size > 0)
      add(cluster, 'cluster.verify', 'unknown', t.followsOff(t.corosyncDown(broken))); // prettier-ignore
    else if (broken) add(cluster, 'cluster.verify', 'fail', t.corosyncDown(broken));
    else if (broken === null) add(cluster, 'cluster.verify', 'unknown', t.corosyncUnknown);
    else add(cluster, 'cluster.verify', 'pass', t.corosyncOk);
  }
  // One file for the whole cluster: the newest read of it counts.
  const heard = read.filter((f) => !offHosts.has(f.host) && f.setup?.hearers !== undefined).toSorted((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0]?.setup?.hearers; // prettier-ignore
  const wanted = plannedHearers(config);
  if (heard !== undefined && wanted !== null && wanted !== '')
    add(cluster, 'alerts.target', heard === wanted ? 'pass' : 'fail', heard === wanted ? t.hearersOk : heard === '' ? t.hearersNone : t.hearersOther, { step: 'operations', field: 'notifications.channel' }); // prettier-ignore
  if (hasCeph(config) && read.length > 0) {
    const health = worstHealth(read);
    const problems = read.map((f) => f.cephCluster?.problems ?? []).find((p) => p.length > 0) ?? [];
    if (!health) add(cluster, null, 'unknown', t.cephUnknown);
    else if (health === 'HEALTH_WARN' && replacing > 0) {
      const c = MESSAGES[locale].engine.change.checks;
      const host = nodes.find((n) => n.index === replacing)?.hostname;
      const up = read.map((f) => f.cephCluster?.osds).find(Boolean)?.filter((o) => o.host === host && o.up && o.in).length ?? 0; // prettier-ignore
      add(cluster, null, 'unknown', up < osdLayout(config, replacing).osdsPerNode ? c.cephFollowsNew(health) : c.cephDuring(health)); // prettier-ignore
    } else if (health !== 'HEALTH_OK' && offHosts.size > 0)
      add(cluster, null, 'unknown', t.followsOff(t.ceph(health))); // prettier-ignore
    // Somebody has asked for it while a server is out: that is no difference to put right.
    else if (
      health === 'HEALTH_WARN' &&
      problems.length > 0 &&
      problems.every((p) => p === NOOUT_SET)
    )
      // prettier-ignore
      add(cluster, null, 'unknown', t.cephNoout);
    else add(cluster, null, health === 'HEALTH_OK' ? 'pass' : 'fail', t.ceph(health));
  }

  const passing: string[] = [];
  const failing: string[] = [];
  for (const [k, states] of groups) {
    if (states.includes('fail')) failing.push(k);
    else if (states.every((s) => s === 'pass')) passing.push(k);
  }
  const notCompared: NotCompared[] = [
    ...(base.links.some((l) => l.kind === 'bond') ? (['bondMode'] as const) : []),
    ...(base.mesh ? (['mesh'] as const) : []),
    ...(config.cluster.haRequired ? (['ha'] as const) : []),
    ...(config.network.stack === 'sdn' ? (['sdn'] as const) : []),
    'firewall',
    ...(hasBackup(config) && jobsApart(config, allReads, locale) === null ? (['backupJob'] as const) : []), // prettier-ignore
    'guests',
  ];
  // The oldest one says how old the result is.
  const oldest = (read.some((f) => !offHosts.has(f.host)) ? read.filter((f) => !offHosts.has(f.host)) : read).map((f) => f.collectedAt).sort()[0] ?? ''; // prettier-ignore
  // The networks of the VMs are bridges of their own on the servers once SDN is applied. Without this,
  // one that was only ticked counted as there (round 29). A zone can leave servers out, so it is
  // missing when no server has it.
  if (config.network.stack === 'sdn' && config.network.sdn.vnets.length > 0) {
    const seen = read.filter((f) => f.live.ifaces.some((i) => i.kind === 'bridge'));
    const has = new Set(seen.flatMap((f) => f.live.ifaces.map((i) => i.name)));
    const gone = config.network.sdn.vnets.map((v) => v.id).filter((id) => !has.has(id));
    const at = { step: 'network', field: 'network.sdn.vnets' } as const;
    if (seen.length > 0 && gone.length > 0)
      add(cluster, null, 'fail', t.vnetsMissing(gone.join(', ')), at);
    else if (seen.length > 0) add(cluster, null, 'pass', t.vnets);
    // One too many: of a change that was cancelled, or made by hand. “Everything matches” was said of it.
    const known2 = new Set([...config.network.sdn.vnets.map((v) => v.id), ...base.bridges.map((b) => b.name), ...(config.network.bridges ?? []).map((b) => b.name)]); // prettier-ignore
    const more = [...new Set(seen.flatMap((f) => f.live.ifaces.filter((i) => i.kind === 'bridge' && /^vnet\d+$/.test(i.name)).map((i) => i.name)))].filter((n) => !known2.has(n)); // prettier-ignore
    if (more.length > 0) add(cluster, null, 'fail', t.vnetsMore(more.join(', ')), at);
  }
  const sizes = sizesApart(config, allReads);
  if (sizes) add(cluster, null, 'fail', t.sizeApart(sizes.id, MESSAGES[locale].common.num(formatTb(sizes.realTb)), MESSAGES[locale].common.num(formatTb(sizes.designTb))), { step: 'storage' }); // prettier-ignore
  const apart = jobsApart(config, allReads, locale);
  for (const text of apart ?? []) add(cluster, null, 'fail', text, { step: 'backup', field: 'backup.schedule' }); // prettier-ignore
  if (apart?.length === 0 && hasBackup(config)) add(cluster, null, 'pass', t.jobs.same);
  return { servers: serverChecks, cluster, passing, failing, reasons, notCompared, oldest };
}

/**
 * Corosync links that are down, 0 = none, null = some server did not tell and no other one
 * reports any. Both ends of a link count it.
 */
export function brokenLinks(read: readonly ServerFacts[]): number | null {
  const down = read.map((f) => f.live.corosyncDown);
  const told = down.filter((d): d is number => d !== null);
  const sum = told.reduce((a, b) => a + b, 0);
  if (sum > 0) return Math.max(Math.ceil(sum / 2), Math.ceil(Math.max(...told) / 2));
  return told.length < down.length || down.length === 0 ? null : 0;
}

/** Ceph is one for all servers, so the worst answer counts; null = none was given. */
export function worstHealth(read: readonly ServerFacts[]): string | null {
  const all = read.flatMap((f) => f.live.cephHealth ?? []);
  const rank = (h: string) => (h === 'HEALTH_OK' ? 0 : h === 'HEALTH_WARN' ? 1 : 2);
  return [...all].sort((a, b) => rank(b) - rank(a))[0] ?? null;
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withServerNets } from './serverNets.ts';
import { nodeCompute } from '../model/derive.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { ipToInt, networkCidr, parseCidr } from '../lib/ipv4.ts';
import {
  HostLabelSchema,
  MAX_SOCKETS,
  MAX_START_NUMBER,
  NamePatternSchema,
  MAX_NODES,
  ProjectConfigSchema,
  type ProjectConfig,
} from '../model/schema.ts';
import type { Taken } from './verifyServers.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { dataDisksOf } from './bareDisks.ts';
import { timeServers, timeServersOf } from './timeServers.ts';
import { installedRamGb } from './collector.ts';
import {
  applyInventory,
  compareInventory,
  effectiveLayout,
  nicSummary,
  type InventoryLine,
} from './inventory.ts';
import { configForNode, namedNics } from '../model/nicNames.ts';
import { hostName, namePattern, patternNumber, withPattern } from '../model/naming.ts';
import { bridgeOnServer, withBridge } from './mainBridge.ts';
import { withServerBridges } from './moreBridges.ts';
import { nodeInfo } from './networkRenderer.ts';

/**
 * A collected server against the plan (PLAN.md v1.4 item 1): which planned server it is,
 * what differs, and the plan with the server's facts applied. Beyond ports and disks
 * (inventory.ts) it covers host names and domain, Proxmox VE version, management address,
 * gateway and DNS, CPU and RAM for compute sizing, and the boot disks.
 */

export interface ServerReport {
  node: number;
  lines: InventoryLine[];
  changes: number;
}

const addressing = ProjectConfigSchema.shape.network.shape.addressing.shape;
const nodeCountOf = (c: ProjectConfig) =>
  c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;

/**
 * The pattern behind a host name: abc-pve-001 → abc-pve-###, 1. With several numbers in the
 * name, the one that changes between the known servers counts, else the last one.
 */
export function inferPattern(
  host: string,
  others: readonly string[] = [],
): { pattern: string; number: number } | null {
  const runs = [...host.matchAll(/\d+/g)].map((m) => ({
    before: host.slice(0, m.index),
    digits: m[0],
    after: host.slice(m.index + m[0].length),
  }));
  const alike = (r: (typeof runs)[number]) =>
    others.flatMap((o) => {
      if (o === host || !o.startsWith(r.before) || !o.endsWith(r.after)) return [];
      const digits = o.slice(r.before.length, o.length - r.after.length);
      return /^\d+$/.test(digits) ? [digits] : [];
    });
  const run = runs.findLast((r) => alike(r).length > 0) ?? runs.at(-1);
  if (!run || run.digits.length > 4) return null;
  // Only a leading zero tells the number of digits: 12 can be “#” or “##”.
  const padded = [run.digits, ...alike(run)].find((d) => d.length > 1 && d.startsWith('0'));
  const pattern = `${run.before}${'#'.repeat(padded?.length ?? 1)}${run.after}`;
  return NamePatternSchema.safeParse(pattern).success
    ? { pattern, number: Number(run.digits) }
    : null;
}

const hostOf = (facts: ServerFacts) => facts.host.toLowerCase();

/** The planned server a collected server is: by planned host name, else by its number. */
export function matchNode(config: ProjectConfig, facts: ServerFacts): number | null {
  const n = nodeCountOf(config);
  for (let i = 1; i <= n; i++) {
    const info = nodeInfo(config, i);
    if (hostOf(facts) === info.hostname || facts.fqdn === info.fqdn) return i;
  }
  const number = inferPattern(hostOf(facts))?.number ?? 0;
  return number >= 1 && number <= n ? number : null;
}

/** How many servers these host names stand for: their count, or more when numbers are missing. */
export function serversNamed(config: ProjectConfig, hosts: readonly string[]): number {
  const { start } = config.network.naming;
  const numbers = hosts.flatMap((h) => {
    const n = inferPattern(h.toLowerCase(), hosts)?.number;
    return n === undefined ? [] : [n];
  });
  if (numbers.length === 0) return hosts.length;
  const lowest = Math.min(...numbers);
  const first = lowest > hosts.length ? lowest : Math.min(Math.max(start, 1), lowest);
  return Math.max(hosts.length, Math.max(...numbers) - Math.max(first, 1) + 1);
}

/**
 * The plan's names once server `node` is called as it really is. A running server keeps its
 * name, so the plan follows: another pattern or start number while that fits the servers read
 * before, else a name of its own. Unchanged when it is another planned server's name.
 */
function withHostName(
  config: ProjectConfig,
  node: number,
  facts: ServerFacts,
  known: Record<string, ServerFacts>,
): ProjectConfig {
  const host = hostOf(facts);
  // Without Proxmox VE it has no name of its own yet.
  if (facts.bare) return config;
  if (host === hostName(config, node) || !HostLabelSchema.safeParse(host).success) return config;
  const { network } = config;
  const count = nodeCountOf(config);
  const others = Object.entries(known)
    .map(([k, f]) => ({ node: Number(k), host: hostOf(f) }))
    .filter((o) => o.node !== node && o.node <= count);
  const fitting = others.filter((o) => o.host === hostName(config, o.node));

  const own = { ...network.naming.own };
  delete own[String(node)];
  const keepOwn = (): ProjectConfig => ({
    ...config,
    network: {
      ...network,
      naming: { ...network.naming, own: { ...network.naming.own, [String(node)]: host } },
    },
  });
  const follow = (pattern: string | null, number: number): ProjectConfig => {
    const base = pattern === null ? network : { ...network, ...withPattern(network, pattern) };
    const from = pattern === null ? network.naming.start : 1;
    const planned = number - from + 1;
    // Out of the planned numbers: the servers start somewhere else.
    const start = planned >= 1 && planned <= count ? from : Math.max(0, number - node + 1);
    // A name like pve9999 is a name, not the first number of a row.
    if (start > MAX_START_NUMBER) return keepOwn();
    const next = { ...config, network: { ...base, naming: { ...base.naming, start, own } } };
    return fitting.every((o) => o.host === hostName(next, o.node)) ? next : keepOwn();
  };

  const number = patternNumber(config, node, host);
  if (number !== null) return follow(null, number);
  // A pattern with the room or type in it was typed on purpose: it stays.
  if (namePattern(config).includes('{')) return keepOwn();
  const found = inferPattern(
    host,
    others.map((o) => o.host),
  );
  return found ? follow(found.pattern, found.number) : keepOwn();
}

const domainOf = (facts: ServerFacts) => {
  const d = facts.fqdn.includes('.') ? facts.fqdn.slice(facts.fqdn.indexOf('.') + 1) : '';
  return addressing.domain.safeParse(d).success ? d : null;
};

/** Management subnet and the first server's host number, from this server's address. */
function managementOf(facts: ServerFacts, node: number, config?: ProjectConfig) {
  const m = facts.management;
  if (!m || !/^\d+\.\d+\.\d+\.\d+\/\d+$/.test(m.cidr)) return null;
  const subnet = networkCidr(m.cidr);
  const firstHostId = ipToInt(m.cidr.split('/')[0]!) - parseCidr(m.cidr).network - (node - 1);
  // An address of its own (v1.35) is no reason to renumber the others.
  const a = config?.network.addressing;
  if (a && a.own?.[String(node)]?.management === m.cidr.split('/')[0])
    return { subnet, firstHostId: a.firstHostId, gateway: m.gateway };
  if (a?.hostIds?.[String(node)] === firstHostId + node - 1)
    return { subnet, firstHostId: a.firstHostId, gateway: m.gateway };
  const ok = addressing.firstHostId.safeParse(firstHostId).success;
  return { subnet, firstHostId: ok ? firstHostId : null, gateway: m.gateway };
}

/** Physical cores, installed RAM (with other servers known, the smallest) and CPU sockets. */
function computeOf(facts: ServerFacts, others: ServerFacts[]) {
  const all = [facts, ...others];
  const cores = all
    .map((f) => (f.cpu ? f.cpu.sockets * f.cpu.coresPerSocket : 0))
    .filter((c) => c > 0);
  const ram = all.map((f) => (f.memGib ? installedRamGb(f.memGib) : 0)).filter((r) => r > 0);
  // The most of all: every occupied socket needs a licence.
  const sockets = Math.min(MAX_SOCKETS, Math.max(0, ...all.map((f) => f.cpu?.sockets ?? 0)));
  return {
    // Spread over that many CPUs, the plan never has more cores than the smallest server.
    coresPerSocket: cores.length ? Math.max(1, Math.floor(Math.min(...cores) / sockets)) : 0,
    ram: ram.length ? Math.min(...ram) : 0,
    sockets,
    differ: new Set(cores).size > 1 || new Set(ram).size > 1,
  };
}

/** The other known servers that share the plan's hardware with `node`; none for its own one. */
function sharing(config: ProjectConfig, node: number, known: Record<string, ServerFacts>) {
  const own = config.cluster.compute.nodes;
  if (own?.[String(node)]) return [];
  return Object.entries(known)
    .filter(([k]) => Number(k) !== node && Number(k) <= nodeCountOf(config) && !own?.[k])
    .map(([, f]) => f);
}

/** CPU and RAM of one server as the plan holds them. */
export const hardwareOf = (cpu: NonNullable<ServerFacts['cpu']>, memGib: number) => ({
  coresPerSocket: cpu.coresPerSocket,
  socketsPerNode: Math.min(MAX_SOCKETS, Math.max(1, cpu.sockets)),
  ramPerNodeGb: installedRamGb(memGib),
});

/** One line about the machine itself: vendor, model, serial, CPU, RAM, version. */
export function identity(facts: ServerFacts, locale: Locale): string {
  const t = MESSAGES[locale].engine.inventory;
  const h = facts.hardware;
  return [
    [h.vendor, h.product].filter(Boolean).join(' '),
    h.serial && t.serial(h.serial),
    facts.cpu && facts.cpu.sockets > 0 && t.cpu(facts.cpu.sockets, facts.cpu.model),
    facts.memGib && t.ram(installedRamGb(facts.memGib)),
    facts.pveVersion && `Proxmox VE ${facts.pveVersion}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function compareServer(
  config: ProjectConfig,
  node: number,
  facts: ServerFacts,
  known: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
): ServerReport {
  const t = MESSAGES[locale].engine.inventory;
  const lines: InventoryLine[] = [];
  const change = (text: string) => lines.push({ kind: 'change', text });
  const same = (text: string) => lines.push({ kind: 'same', text });
  const note = (text: string) => lines.push({ kind: 'note', text });
  const a = config.network.addressing;

  // Situations this mode does not plan for, and settings to fix on the server first.
  if (!facts.virtualization) note(t.noVirtualization);
  // An imported cluster (v1.29) is known to be in use.
  if (!config.meta.running) {
    if (facts.guests.count > 0) note(t.guests(facts.guests.count));
    if (facts.cluster) note(t.inCluster(facts.cluster.name, facts.cluster.nodes.length));
    if (facts.ceph) note(t.cephConfigured);
  }

  // Names
  const planned = hostName(config, node);
  const named = withHostName(config, node, facts, known);
  if (named.network.naming.own[String(node)] !== config.network.naming.own[String(node)])
    change(t.hostOwn(planned, hostName(named, node)));
  else if (named !== config) change(t.hostNames(hostName(config, 1), hostName(named, 1)));
  else if (hostOf(facts) !== planned)
    note(
      HostLabelSchema.safeParse(hostOf(facts)).success
        ? t.hostNumber(facts.host, planned)
        : t.hostUnusual(facts.host, planned),
    );
  const domain = domainOf(facts);
  if (domain && domain !== a.domain) change(t.domain(a.domain, domain));

  // Proxmox VE
  const major = Number(facts.pveVersion.split('.')[0]);
  if ((major === 8 || major === 9) && major !== config.meta.pveVersion)
    change(t.pveVersion(config.meta.pveVersion, major));

  // Management network
  const mgmt = managementOf(facts, node, config);
  if (mgmt) {
    const vlan = a.vlans.management;
    const planIp = `${vlan?.subnet ?? ''}, .${a.firstHostId}`;
    const serverIp = `${mgmt.subnet}, .${mgmt.firstHostId ?? '?'}`;
    if (vlan && vlan.subnet !== mgmt.subnet) change(t.management(planIp, serverIp));
    else if (mgmt.firstHostId !== null && mgmt.firstHostId !== a.firstHostId)
      change(t.management(planIp, serverIp));
    else same(t.managementSame(mgmt.subnet));
    if (mgmt.firstHostId === null) note(t.hostIdOutOfRange(facts.management!.cidr));
    if (mgmt.gateway && mgmt.gateway !== a.gateway) change(t.gateway(a.gateway, mgmt.gateway));
  }
  if (facts.dns && facts.dns !== a.dnsServer && addressing.dnsServer.safeParse(facts.dns).success)
    change(t.dns(a.dnsServer, facts.dns));
  // One that asks only those of Debian has nothing to say against the plan.
  const time = timeServersOf(facts);
  const entered = timeServers(config);
  if (time.length > 0 && !time.every((x) => entered.includes(x)))
    change(t.timeServers(entered.join(', ') || '–', time.join(', ')));

  // Compute
  const comp = computeOf(facts, sharing(config, node, known));
  const cores = comp.coresPerSocket * comp.sockets;
  const c = nodeCompute(config, node);
  const plannedCores = c.cores;
  if (cores > 0 || comp.ram > 0) {
    const plan = t.compute(plannedCores || '–', c.ramPerNodeGb || '–');
    const server = t.compute(cores || '–', comp.ram || '–');
    if ((cores && cores !== plannedCores) || (comp.ram && comp.ram !== c.ramPerNodeGb))
      change(t.computeChange(plan, server));
    else same(t.computeSame(server));
    if (comp.differ) note(t.computeDiffers);
  }
  if (comp.sockets && comp.sockets !== c.socketsPerNode)
    change(t.sockets(c.socketsPerNode, comp.sockets));

  // Boot disks
  if (facts.bootDisk && facts.bootDisk !== config.storage.bootDisk)
    change(t.bootDisk(t.bootDisks[config.storage.bootDisk], t.bootDisks[facts.bootDisk]));

  lines.push(...compareInventory(config, node, facts, locale));
  return { node, lines, changes: lines.filter((l) => l.kind === 'change').length };
}

/** The plan with this server's facts applied (see `compareServer` for what changes). */
export function applyServer(
  config: ProjectConfig,
  node: number,
  facts: ServerFacts,
  known: Record<string, ServerFacts> = {},
): ProjectConfig {
  const next = applyInventory(withHostName(config, node, facts, known), node, facts);
  const a = next.network.addressing;
  const domain = domainOf(facts);
  if (domain) a.domain = domain;
  const major = Number(facts.pveVersion.split('.')[0]);
  if (major === 8 || major === 9) next.meta.pveVersion = major;
  const mgmt = managementOf(facts, node, config);
  if (mgmt) {
    const vlan = a.vlans.management;
    if (vlan) vlan.subnet = mgmt.subnet;
    if (mgmt.firstHostId !== null && mgmt.firstHostId <= 254 - MAX_NODES)
      a.firstHostId = mgmt.firstHostId;
    if (mgmt.gateway && addressing.gateway.safeParse(mgmt.gateway).success)
      a.gateway = mgmt.gateway;
  }
  if (facts.dns && addressing.dnsServer.safeParse(facts.dns).success) a.dnsServer = facts.dns;
  if (timeServersOf(facts).length > 0) a.timeServers = timeServersOf(facts);
  const comp = computeOf(facts, sharing(config, node, known));
  // A server with hardware of its own (v1.35) changes only that.
  const compute = next.cluster.compute.nodes?.[String(node)] ?? next.cluster.compute;
  if (comp.coresPerSocket) compute.coresPerSocket = comp.coresPerSocket;
  if (comp.sockets) compute.socketsPerNode = comp.sockets;
  if (comp.ram) compute.ramPerNodeGb = comp.ram;
  if (facts.bootDisk) next.storage.bootDisk = facts.bootDisk;
  return next;
}

/** The design with one part set to what this server reports, and nothing else touched. */
export function takeFromServer(
  config: ProjectConfig,
  node: number,
  facts: ServerFacts,
  what: Taken,
  known: Record<string, ServerFacts> = {},
): ProjectConfig {
  const next = structuredClone(config);
  if (what === 'version') {
    const major = Number(facts.pveVersion.split('.')[0]);
    if (major === 8 || major === 9) next.meta.pveVersion = major;
  } else if (what === 'bootDisk') {
    if (facts.bootDisk) next.storage.bootDisk = facts.bootDisk;
  } else if (what === 'repository') {
    if (facts.repository) next.backup.repository = facts.repository;
  } else if (what === 'bridge') {
    const name = bridgeOnServer(config, node, facts);
    return name ? withBridge(next, name) : next;
  } else if (what === 'moreBridges') {
    return withServerBridges(next, node, facts);
  } else if (what === 'serverNets') {
    return withServerNets(next, node, facts);
  } else {
    const others = sharing(config, node, known);
    const comp = computeOf(facts, others);
    // Of a cluster that runs, one unlike the others is written down as what it is: the smallest of
    // all would leave everything as it was, and the button did nothing (round 28).
    if (config.meta.running && others.length > 0 && comp.differ && facts.cpu && facts.memGib) {
      const own = hardwareOf(facts.cpu, facts.memGib);
      next.cluster.compute.nodes = { ...next.cluster.compute.nodes, [String(node)]: own };
      return next;
    }
    const compute = next.cluster.compute.nodes?.[String(node)] ?? next.cluster.compute;
    if (comp.coresPerSocket) compute.coresPerSocket = comp.coresPerSocket;
    if (comp.sockets) compute.socketsPerNode = comp.sockets;
    if (comp.ram) compute.ramPerNodeGb = comp.ram;
  }
  return next;
}

// ---------------------------------------------------------------------------
// “From server” marks
// ---------------------------------------------------------------------------

export interface FieldMark {
  /** from: the plan holds what the servers reported; differs: a server reports something else. */
  state: 'from' | 'differs';
  /** Servers behind the mark (host names). */
  hosts: string[];
  /** For differs: what the (first) server reports, ready to show. */
  value?: string;
}

interface Tracked {
  field: string;
  provided: (f: ServerFacts, node: number, config: ProjectConfig) => boolean;
  /** The value as shown, per planned server (`node`). */
  show: (c: ProjectConfig, node: number) => string;
}

const layout = (c: ProjectConfig, node: number) => effectiveLayout(c, node);
const freeDisks = (f: ServerFacts, _node: number, { storage }: ProjectConfig) =>
  !f.ceph &&
  (f.bare
    ? dataDisksOf(f.disks, storage.bootDisk) !== null
    : f.disks.some((d) => !d.used && d.transport !== 'usb'));

const TRACKED: Tracked[] = [
  {
    field: 'network.addressing.gateway',
    provided: (f) => !!f.management?.gateway,
    show: (c) => c.network.addressing.gateway,
  },
  {
    field: 'network.addressing.dnsServer',
    provided: (f) => !!f.dns,
    show: (c) => c.network.addressing.dnsServer,
  },
  {
    field: 'network.addressing.timeServers',
    provided: (f) => timeServersOf(f).length > 0,
    show: (c) => timeServers(c).join(', '),
  },
  {
    field: 'network.addressing.domain',
    provided: (f) => domainOf(f) !== null,
    show: (c) => c.network.addressing.domain,
  },
  {
    field: 'network.naming.pattern',
    provided: (f) => !f.bare && HostLabelSchema.safeParse(hostOf(f)).success,
    show: hostName,
  },
  {
    field: 'network.addressing.firstHostId',
    provided: (f, node, c) => managementOf(f, node, c)?.firstHostId != null,
    show: (c) => String(c.network.addressing.firstHostId),
  },
  {
    field: 'network.addressing.vlans.management.subnet',
    provided: (f) => f.management !== null,
    show: (c) => c.network.addressing.vlans.management?.subnet ?? '',
  },
  {
    field: 'cluster.compute.coresPerSocket',
    provided: (f) => !!f.cpu?.sockets,
    show: (c, node) => String(nodeCompute(c, node).coresPerSocket),
  },
  {
    field: 'cluster.compute.socketsPerNode',
    provided: (f) => !!f.cpu?.sockets,
    show: (c, node) => String(nodeCompute(c, node).socketsPerNode),
  },
  {
    field: 'cluster.compute.ramPerNodeGb',
    provided: (f) => !!f.memGib,
    show: (c, node) => `${nodeCompute(c, node).ramPerNodeGb} GB`,
  },
  {
    field: 'storage.bootDisk',
    provided: (f) => f.bootDisk !== null,
    show: (c) => c.storage.bootDisk,
  },
  {
    field: 'network.nicGroups',
    provided: (f) => f.nics.length > 0,
    show: (c, node) => nicSummary(configForNode(c, node).network.nicGroups, 'en'),
  },
  {
    field: 'network.nicNames',
    provided: (f) => f.nics.length > 0,
    show: (c, node) =>
      namedNics(c, node)
        .map((n) => n.name)
        .join(', '),
  },
  {
    field: 'storage.ceph.osdsPerNode',
    provided: freeDisks,
    show: (c, node) => String(layout(c, node).osdsPerNode),
  },
  {
    field: 'storage.ceph.osdSizeTb',
    provided: freeDisks,
    show: (c, node) => `${layout(c, node).osdSizeTb} TB`,
  },
  { field: 'storage.ceph.media', provided: freeDisks, show: (c, node) => layout(c, node).media },
];

const CEPH_FIELDS = new Set([
  'storage.ceph.osdsPerNode',
  'storage.ceph.osdSizeTb',
  'storage.ceph.media',
]);

/**
 * Which wizard fields hold values from the collected servers, and where a server reports
 * something else than the plan (the plan was changed after reading, or servers differ).
 */
export function serverMarks(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): Record<string, FieldMark> {
  const marks: Record<string, FieldMark> = {};
  const count = nodeCountOf(config);
  for (const [key, facts] of Object.entries(servers)) {
    const node = Number(key);
    if (node > count) continue;
    const applied = applyServer(config, node, facts, servers);
    for (const t of TRACKED) {
      if (CEPH_FIELDS.has(t.field) && config.storage.primary !== 'ceph') continue;
      if (!t.provided(facts, node, config)) continue;
      const now = t.show(config, node);
      const server = t.show(applied, node);
      const mark = (marks[t.field] ??= { state: 'from', hosts: [] });
      if (now !== server) {
        if (mark.state === 'from') {
          mark.state = 'differs';
          mark.hosts = [];
          mark.value = server;
        }
        mark.hosts.push(facts.host);
      } else if (mark.state === 'from') mark.hosts.push(facts.host);
    }
  }
  return marks;
}

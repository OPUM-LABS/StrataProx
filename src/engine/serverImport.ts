import { coresPerServer } from '../model/derive.ts';
import { MESSAGES, type Locale } from '../i18n/index.ts';
import { ipToInt, networkCidr, parseCidr } from '../lib/ipv4.ts';
import {
  MAX_SOCKETS,
  MAX_NODES,
  ProjectConfigSchema,
  type ProjectConfig,
} from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { installedRamGb } from './collector.ts';
import {
  applyInventory,
  compareInventory,
  effectiveLayout,
  nicSummary,
  type InventoryLine,
} from './inventory.ts';
import { namedNics } from '../model/nicNames.ts';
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

/** Host name as prefix + number (pve1 → pve, 1), when it has that form. */
export function splitHostname(host: string): { prefix: string; number: number } | null {
  const m = /^([a-z][a-z0-9-]*?)-?(\d+)$/.exec(host.toLowerCase());
  if (!m || !addressing.nodeNamePrefix.safeParse(m[1]).success) return null;
  return { prefix: m[1]!, number: Number(m[2]) };
}

/** The planned server a collected server is: by planned host name, else by its number. */
export function matchNode(config: ProjectConfig, facts: ServerFacts): number | null {
  const n = nodeCountOf(config);
  for (let i = 1; i <= n; i++) {
    const info = nodeInfo(config, i);
    if (facts.host === info.hostname || facts.fqdn === info.fqdn) return i;
  }
  const split = splitHostname(facts.host);
  return split && split.number >= 1 && split.number <= n ? split.number : null;
}

const domainOf = (facts: ServerFacts) => {
  const d = facts.fqdn.includes('.') ? facts.fqdn.slice(facts.fqdn.indexOf('.') + 1) : '';
  return addressing.domain.safeParse(d).success ? d : null;
};

/** Management subnet and the first server's host number, from this server's address. */
function managementOf(facts: ServerFacts, node: number) {
  const m = facts.management;
  if (!m || !/^\d+\.\d+\.\d+\.\d+\/\d+$/.test(m.cidr)) return null;
  const subnet = networkCidr(m.cidr);
  const firstHostId = ipToInt(m.cidr.split('/')[0]!) - parseCidr(m.cidr).network - (node - 1);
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
  if (facts.guests.count > 0) note(t.guests(facts.guests.count));
  if (facts.cluster) note(t.inCluster(facts.cluster.name, facts.cluster.nodes.length));
  if (facts.ceph) note(t.cephConfigured);

  // Names
  const split = splitHostname(facts.host);
  const planned = nodeInfo(config, node).hostname;
  if (!split) note(t.hostUnusual(facts.host, planned));
  else if (split.prefix !== a.nodeNamePrefix)
    change(t.hostNames(`${a.nodeNamePrefix}1`, `${split.prefix}1`));
  else if (split.number !== node) note(t.hostNumber(facts.host, planned));
  const domain = domainOf(facts);
  if (domain && domain !== a.domain) change(t.domain(a.domain, domain));

  // Proxmox VE
  const major = Number(facts.pveVersion.split('.')[0]);
  if ((major === 8 || major === 9) && major !== config.meta.pveVersion)
    change(t.pveVersion(config.meta.pveVersion, major));

  // Management network
  const mgmt = managementOf(facts, node);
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

  // Compute
  const others = Object.entries(known)
    .filter(([k]) => Number(k) !== node && Number(k) <= nodeCountOf(config))
    .map(([, f]) => f);
  const comp = computeOf(facts, others);
  const cores = comp.coresPerSocket * comp.sockets;
  const plannedCores = coresPerServer(config);
  const c = config.cluster.compute;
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
  const next = applyInventory(config, node, facts);
  const a = next.network.addressing;
  const split = splitHostname(facts.host);
  if (split) a.nodeNamePrefix = split.prefix;
  const domain = domainOf(facts);
  if (domain) a.domain = domain;
  const major = Number(facts.pveVersion.split('.')[0]);
  if (major === 8 || major === 9) next.meta.pveVersion = major;
  const mgmt = managementOf(facts, node);
  if (mgmt) {
    const vlan = a.vlans.management;
    if (vlan) vlan.subnet = mgmt.subnet;
    if (mgmt.firstHostId !== null && mgmt.firstHostId <= 254 - MAX_NODES)
      a.firstHostId = mgmt.firstHostId;
    if (mgmt.gateway && addressing.gateway.safeParse(mgmt.gateway).success)
      a.gateway = mgmt.gateway;
  }
  if (facts.dns && addressing.dnsServer.safeParse(facts.dns).success) a.dnsServer = facts.dns;
  const others = Object.entries(known)
    .filter(([k]) => Number(k) !== node && Number(k) <= nodeCountOf(config))
    .map(([, f]) => f);
  const comp = computeOf(facts, others);
  if (comp.coresPerSocket) next.cluster.compute.coresPerSocket = comp.coresPerSocket;
  if (comp.sockets) next.cluster.compute.socketsPerNode = comp.sockets;
  if (comp.ram) next.cluster.compute.ramPerNodeGb = comp.ram;
  if (facts.bootDisk) next.storage.bootDisk = facts.bootDisk;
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
  provided: (f: ServerFacts, node: number) => boolean;
  /** The value as shown, per planned server (`node`). */
  show: (c: ProjectConfig, node: number) => string;
}

const layout = (c: ProjectConfig, node: number) => effectiveLayout(c, node);
const freeDisks = (f: ServerFacts) => f.disks.some((d) => !d.used && d.transport !== 'usb');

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
    field: 'network.addressing.domain',
    provided: (f) => domainOf(f) !== null,
    show: (c) => c.network.addressing.domain,
  },
  {
    field: 'network.addressing.nodeNamePrefix',
    provided: (f) => splitHostname(f.host) !== null,
    show: (c) => c.network.addressing.nodeNamePrefix,
  },
  {
    field: 'network.addressing.firstHostId',
    provided: (f, node) => managementOf(f, node)?.firstHostId != null,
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
    show: (c) => String(c.cluster.compute.coresPerSocket),
  },
  {
    field: 'cluster.compute.socketsPerNode',
    provided: (f) => !!f.cpu?.sockets,
    show: (c) => String(c.cluster.compute.socketsPerNode),
  },
  {
    field: 'cluster.compute.ramPerNodeGb',
    provided: (f) => !!f.memGib,
    show: (c) => `${c.cluster.compute.ramPerNodeGb} GB`,
  },
  {
    field: 'storage.bootDisk',
    provided: (f) => f.bootDisk !== null,
    show: (c) => c.storage.bootDisk,
  },
  {
    field: 'network.nicGroups',
    provided: (f) => f.nics.length > 0,
    show: (c) => nicSummary(c.network.nicGroups, 'en'),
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
      if (!t.provided(facts, node)) continue;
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

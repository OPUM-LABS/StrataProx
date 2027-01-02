// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { bootDiskGb, disksOn, planStorages } from '../model/extraStorage.ts';
import { usualHardware, withHardwareOn, withUsualHardware } from '../model/hardware.ts';
import { withModel } from '../model/order.ts';
import { hostName } from '../model/naming.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../model/schema.ts';
import { EMPTY_LIVE, type ServerFacts } from '../model/serverFacts.ts';
import { withDisks, withDisksOn } from '../model/storageEdit.ts';
import { bootCard, bootDisksOf, dataDisksOf } from './bareDisks.ts';
import { installedRamGb } from './collector.ts';
import { applyInventory, inventoryNicGroups, nicSummary } from './inventory.ts';
import { hardwareOf } from './serverImport.ts';

/**
 * Servers without Proxmox VE, read by the installer ISO (service/readings.ts): what of a read counts,
 * which planned server a machine becomes, and the design with their hardware in it. Pure.
 */

/** Cards that are none: the management controller shows itself to the server over USB. */
const NO_CARD = /^(cdc_|rndis|usbnet|ax88179|r8152)/;

/**
 * Only the hardware. Name, addresses and all the rest are those of the installer, which runs in
 * memory, and would be taken for how the server is set up.
 */
export function bareFacts(facts: ServerFacts): ServerFacts {
  const { collectedAt, hardware, cpu, memGib, uefi, virtualization, disks, raid, devices } = facts;
  return {
    ...{ collectedAt, host: '', fqdn: '', hardware, pveVersion: '', cpu, memGib, uefi },
    ...{ virtualization, iommu: false, nics: facts.nics.filter((n) => !NO_CARD.test(n.driver)) },
    disks,
    ...{ management: null, dns: null, bootDisk: null, cluster: null, ceph: false, storages: [] },
    guests: { count: 0, vcpu: 0, ramGb: 0, list: null },
    repository: null,
    live: structuredClone(EMPTY_LIVE),
    // Empty = its cards were looked at, and none of them keeps the disks to itself.
    ...((raid ?? devices) && { raid: raid ?? [] }),
    bare: true,
  };
}

/** By its network cards: other machines never have them, and names or serial numbers can be missing. */
interface Cards {
  nics: readonly { mac: string }[];
}
export function sameMachine(a: Cards, b: Cards): boolean {
  const mine = new Set(a.nics.map((n) => n.mac.toLowerCase()).filter(Boolean));
  return b.nics.some((n) => mine.has(n.mac.toLowerCase()));
}

/** Whether a machine that was read again is still as it was; its clock and its links do not count. */
export function sameHardware(a: ServerFacts, b: ServerFacts): boolean {
  const of = ({ cpu, memGib, nics, disks, raid }: ServerFacts) =>
    JSON.stringify([
      ...[cpu, installedRamGb(memGib ?? 0), raid?.length ? raid : null],
      nics.map((n) => [n.name, n.mac, n.maxMbps]),
      disks.map((d) => [d.name, d.model, d.serial, d.sizeBytes]),
    ]);
  return of(a) === of(b);
}

type Reads = Record<string, ServerFacts>;
export interface BareRead {
  id: string;
  facts: ServerFacts;
}

/** The server a machine is in the design already; null = none. */
export function placeOf(servers: Reads, facts: Cards, count: number): number | null {
  const at = Object.entries(servers).find(([n, f]) => Number(n) <= count && sameMachine(f, facts));
  return at ? Number(at[0]) : null;
}

/**
 * Which server each machine becomes: what was chosen by hand, then what it is already, then the
 * free ones in the order the machines reported. Numbers beyond the plan are servers to be added.
 */
export function placesFor(
  machines: readonly BareRead[],
  servers: Reads,
  count: number,
  chosen: Readonly<Record<string, number>> = {},
): Record<string, number> {
  const places: Record<string, number> = {};
  const taken = new Set<number>();
  const give = (id: string, node: number) => {
    places[id] = node;
    taken.add(node);
  };
  for (const m of machines) if (chosen[m.id]) give(m.id, chosen[m.id]!);
  for (const m of machines) {
    const now = places[m.id] ? null : placeOf(servers, m.facts, count);
    if (now && !taken.has(now)) give(m.id, now);
  }
  let next = 1;
  for (const m of machines) {
    if (places[m.id]) continue;
    // One that was read some other way stays who it is.
    while (taken.has(next) || (next <= count && servers[String(next)])) next++;
    give(m.id, next);
  }
  return places;
}

function most<T>(values: readonly T[], key: (v: T) => string): T | null {
  const count = new Map<string, { n: number; v: T }>();
  for (const v of values) {
    const k = key(v);
    count.set(k, { n: (count.get(k)?.n ?? 0) + 1, v: count.get(k)?.v ?? v });
  }
  return [...count.values()].sort((a, b) => b.n - a.n)[0]?.v ?? null;
}

export interface Placed {
  node: number;
  facts: ServerFacts;
}

/** The reads without those of machines that become another server: one machine is one server. */
export const withoutMoved = (servers: Reads, list: readonly Placed[]): Reads =>
  Object.fromEntries(
    Object.entries(servers).filter(
      ([n, f]) => !list.some((x) => x.node !== Number(n) && sameMachine(x.facts, f)),
    ),
  );

/**
 * What was found out at a machine goes with it when it becomes another server: which socket is which
 * port, and what the switches said at its ports. What stood at its place goes with that machine.
 */
export function withMachinesMoved(
  config: ProjectConfig,
  servers: Reads,
  list: readonly Placed[],
): {
  config: ProjectConfig;
  heard: Record<string, NonNullable<ServerFacts['live']['neighbours']>>;
} {
  const from = new Map(list.map((x) => [x.node, placeOf(servers, x.facts, Infinity)]));
  const heard = Object.fromEntries(
    [...from].flatMap(([node, at]) => {
      const said = at ? servers[String(at)]?.live.neighbours : null;
      return said ? [[String(node), said] as const] : [];
    }),
  );
  const moved = [...from].filter(([node, at]) => at !== null && at !== node);
  if (moved.length === 0) return { config, heard };
  const was = config.network.sockets ?? {};
  const touched = new Set(moved.flatMap(([node, at]) => [String(node), String(at)]));
  const sockets = Object.fromEntries([
    ...Object.entries(was).filter(([k]) => !touched.has(k)),
    ...moved.flatMap(([node, at]) => (was[String(at)] ? [[String(node), was[String(at)]!] as const] : [])), // prettier-ignore
  ]);
  const network = { ...config.network, sockets };
  if (Object.keys(sockets).length === 0) delete (network as Partial<typeof network>).sockets;
  return { config: { ...config, network }, heard };
}

/** The read as the project keeps it: under the name the server gets. */
export const keptAs = (config: ProjectConfig, { node, facts }: Placed): ServerFacts => {
  const host = hostName(config, node);
  return { ...facts, host, fqdn: host };
};

/**
 * The design with the hardware of these servers. What most of them have is the usual, the others keep
 * their own. With others read before (`known`), the usual stays and only these change.
 */
export function withBareServers(
  config: ProjectConfig,
  list: readonly Placed[],
  known: Reads = {},
): ProjectConfig {
  const mine = new Set(list.map((x) => x.node));
  const count = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  const all = list.filter((x) => x.node <= count).sort((a, b) => a.node - b.node);
  const first = !Object.keys(known).some((n) => Number(n) <= count && !mine.has(Number(n)));
  let c = config;
  /** What a server says must fit into a project, or it could not be opened again. */
  const to = (next: ProjectConfig) => {
    if (ProjectConfigSchema.safeParse(next).success) c = next;
  };

  // Processors and memory
  const hardware = all.flatMap(({ node, facts: f }) =>
    f.cpu?.sockets && f.memGib ? [{ node, own: hardwareOf(f.cpu, f.memGib) }] : [],
  );
  const key = (own: unknown) => JSON.stringify(own);
  const shared = first ? most(hardware, (h) => key(h.own)) : null;
  if (shared) to(withUsualHardware(c, shared.own));
  for (const { node, own } of hardware) {
    const { coresPerSocket, socketsPerNode, ramPerNodeGb } = usualHardware(c);
    const usual = key({ coresPerSocket, socketsPerNode, ramPerNodeGb });
    to(withHardwareOn(c, node, key(own) === usual ? null : own));
  }

  // Ports: those most of them have, then the names of each one.
  const withPorts = all.filter((x) => x.facts.nics.length > 0);
  const kind = (f: ServerFacts) => nicSummary(inventoryNicGroups({ ...f, disks: [] }), 'en');
  const lead = first ? most(withPorts, (x) => kind(x.facts)) : null;
  const ports = (x: Placed) => applyInventory(c, x.node, { ...x.facts, disks: [], ceph: true });
  if (lead) to(ports(lead));
  for (const x of withPorts) {
    if (x === lead) continue;
    const { nodePorts, ...network } = c.network;
    const key = String(x.node);
    if (kind(x.facts) === nicSummary(c.network.nicGroups, 'en')) {
      const others = Object.fromEntries(Object.entries(nodePorts ?? {}).filter(([n]) => n !== key));
      const some = Object.keys(others).length > 0;
      const shares = { ...c, network: { ...network, ...(some && { nodePorts: others }) } };
      to(applyInventory(shares, x.node, { ...x.facts, disks: [], ceph: true }));
      continue;
    }
    const nodeNicNames = Object.fromEntries(
      Object.entries(network.nodeNicNames ?? {}).filter(([n]) => n !== key),
    );
    const own = { nicGroups: inventoryNicGroups({ ...x.facts, disks: [] }) };
    const next = { ...network, nodePorts: { ...nodePorts, [key]: own } };
    if (Object.keys(nodeNicNames).length > 0) next.nodeNicNames = nodeNicNames;
    else delete next.nodeNicNames;
    to({ ...c, network: next });
  }

  // Disks: a card made to start from mirrors by itself.
  const boots = all.map((x) => bootDisksOf(x.facts.disks, c.storage.bootDisk)[0]);
  if (first && all.length > 0) {
    if (all.every((x) => bootCard(x.facts.disks)))
      to({ ...c, storage: { ...c.storage, bootDisk: 'hw-raid' } });
    const gb = most(
      boots.flatMap((d) => (d ? [Math.round(d.sizeBytes / 1e9)] : [])),
      String,
    );
    if (gb && !bootDiskGb(c).on) to({ ...c, storage: { ...c.storage, bootDiskGb: gb } });
  }
  const sets = all.flatMap((x) => {
    const data = dataDisksOf(x.facts.disks, c.storage.bootDisk);
    return data ? [{ node: x.node, set: data.set }] : [];
  });
  // The first storage that has disks of its own in the servers.
  const place = () => planStorages(c).find((p) => all.some((x) => disksOn(c, p, x.node)));
  const usual = first ? most(sets, (s) => key(s.set)) : null;
  if (usual && place()) to(withDisks(c, place()!, usual.set));
  for (const { node, set } of sets) {
    const p = place();
    if (!p) break;
    const alone = withDisksOn(c, p, node, null);
    const same = key(disksOn(alone, p, node)) === key(disksOn(withDisks(c, p, set), p, node));
    to(same ? alone : withDisksOn(c, p, node, set));
  }

  // The model, for the order list and the documents, where nobody has written one.
  const model = first
    ? most(
        all.flatMap(({ facts: { hardware: h } }) => {
          const name = [h.vendor, h.product].filter(Boolean).join(' ');
          return h.product ? [name.slice(0, 160)] : [];
        }),
        String,
      )
    : null;
  if (model && !c.order?.models?.servers) to(withModel(c, 'servers', model));
  return c;
}

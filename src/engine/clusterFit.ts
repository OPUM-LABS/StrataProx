// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import type { FitLink } from '../lib/customerFit.ts';
import { containsIp, overlaps, parseCidr } from '../lib/ipv4.ts';
import type { WizardStep } from '../lib/routes.ts';
import { plannedJobs, storageOfJob, usesPbs } from '../model/backupTargets.ts';
import { pbsStore } from '../model/derive.ts';
import type { ProjectConfig, ProjectData, TrafficRole } from '../model/schema.ts';
import { FIRST_NET, withFreeStart, type FreeStart } from '../model/freeStart.ts';
import { namePattern } from '../model/naming.ts';
import { MAX_START_NUMBER } from '../model/schema.ts';
import { planDevices } from './addressPlan.ts';
import { minutesOf, NIGHT_GAP } from './backupNight.ts';
import { backupSize } from './backupSize.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';

/**
 * How the clusters of one customer get along: what two of them use at the same time and what gets
 * in the way later. Only within a customer, and only the projects somebody lets in: a test lab or a
 * second version of a design would double everything. Pure.
 */

export interface FitCluster {
  id: string;
  name: string;
  config: ProjectConfig;
  /** VMs and containers, planned or read. */
  guestIds: readonly number[];
}

export const FIT_KINDS = [
  ...(['backup', 'backupRoot', 'backupSpace', 'backupNight', 'storage'] as const),
  ...(['address', 'network', 'vlan', 'host', 'cluster', 'vmid'] as const),
];
export type FitKind = (typeof FIT_KINDS)[number];

/** What a network is for: a role of the design, a VLAN or VNet of the guests, or maintenance. */
export type NetUse = TrafficRole | 'guests' | 'oob';

export interface FitPlace {
  project: string;
  /** What it is there: a server or device by its name, or a network. */
  label?: string;
  use?: NetUse;
}
export interface FitItem {
  /** The address, network, name or number that is there more than once. */
  what: string;
  in: FitPlace[];
}
export interface FitFinding {
  /** Stays the same while the finding is about the same thing. */
  key: string;
  kind: FitKind;
  severity: 'critical' | 'warning' | 'info';
  items: FitItem[];
  /** A mark of all details: once they change, an acceptance no longer counts. */
  print: string;
  /** The setting that ends it, in each of the projects. */
  at: { step: WizardStep; field: string };
  /** `backup`: VM IDs in both; `backupSpace`: TB needed and there. */
  ids?: number;
  needTb?: number;
  hasTb?: number;
}

/** VMs and containers of a project, planned or on its servers. */
export function guestIdsOf(p: Pick<ProjectData, 'guests' | 'servers'>): number[] {
  const live = Object.values(p.servers ?? {}).flatMap((s) => (s.guests.list ?? []).map((g) => g.id)); // prettier-ignore
  const planned = (p.guests ?? []).filter((g) => !g.draft).map((g) => g.id);
  return [...new Set([...planned, ...live])].sort((a, b) => a - b);
}

interface Net {
  use: NetUse;
  subnet: string;
  vlan: number | null;
  /** Reached from other networks, so its addresses count beyond its own wire. */
  routed: boolean;
}
const ROUTED: readonly NetUse[] = ['management', 'vm', 'guests', 'oob'];

/** The networks of a cluster, one entry each. */
function netsOf(c: ProjectConfig): Net[] {
  const out: Net[] = [];
  const add = (use: NetUse, subnet: string, vlan: number | null) => {
    if (subnet && !out.some((n) => n.subnet === subnet && n.vlan === vlan))
      out.push({ use, subnet, vlan, routed: ROUTED.includes(use) });
  };
  for (const a of planNetwork(c).assignments)
    if (!a.sharesAddressWith) add(a.vnet ? 'guests' : a.role, a.subnet, a.vlan);
  for (const v of c.network.guestVlans ?? []) add('guests', v.subnet, v.vlan);
  if (c.network.oob.placement !== 'none' && !inManagement(c))
    add('oob', c.network.oob.subnet, c.network.oob.vlan);
  return out;
}

/** Devices two clusters can share on purpose; two different ones on an address never. */
const SHARED = ['pbs', 'offsite', 'nas', 'portal', 'qdevice', 'pdm'];

interface Owner {
  ip: string;
  vlan: number | null | undefined;
  label: string;
  kind: string;
}
function addressesOf(c: ProjectConfig): Owner[] {
  const plan = planNetwork(c);
  const servers = allNodes(c).flatMap((n) =>
    plan.assignments.flatMap((a): Owner[] => {
      const ip = a.hostAddressed && !a.sharesAddressWith ? roleIp(plan, a.role, n) : null;
      return ip ? [{ ip, vlan: a.vlan, label: n.hostname, kind: 'server' }] : [];
    }),
  );
  const devices = planDevices(c, plan).flatMap((d): Owner[] =>
    d.address
      ? [
          {
            ip: d.address,
            vlan: d.network ? d.network.vlan : d.place?.vlan,
            label: d.label,
            kind: d.ref.kind,
          },
        ]
      : [],
  );
  return [...servers, ...devices];
}

/** Everything that is there for more than one cluster, by a key. */
function doubled<T>(
  clusters: readonly FitCluster[],
  list: (c: FitCluster) => readonly T[],
  key: (x: T) => string,
): Map<string, { c: FitCluster; x: T }[]> {
  const all = new Map<string, { c: FitCluster; x: T }[]>();
  for (const c of clusters)
    for (const x of list(c)) all.set(key(x), [...(all.get(key(x)) ?? []), { c, x }]);
  for (const [k, v] of all) if (new Set(v.map((e) => e.c.id)).size < 2) all.delete(k);
  return all;
}

/** A short mark of a text: the same as long as the text is (FNV-1a, two of them). */
function printOf(text: string): string {
  let [a, b] = [0x811c9dc5, 0x01000193];
  for (let i = 0; i < text.length; i++) {
    a = Math.imul(a ^ text.charCodeAt(i), 0x01000193) >>> 0;
    b = Math.imul(b ^ text.charCodeAt(i), 0x5bd1e995) >>> 0;
  }
  return a.toString(36) + b.toString(36);
}

const store = (c: ProjectConfig) => `${pbsStore(c)}@${c.backup.pbsAddress}`;
const spaceName = (c: ProjectConfig) => c.backup.pbsNamespace ?? '';
const shared = (a: readonly number[], b: readonly number[]) => a.filter((x) => b.includes(x));

function backupFindings(
  clusters: readonly FitCluster[],
  oneDevice: (address: string) => boolean,
): Omit<FitFinding, 'print'>[] {
  const out: Omit<FitFinding, 'print'>[] = [];
  const onPbs = clusters.filter(
    ({ config: c }) => usesPbs(c) && c.backup.pbsAddress && oneDevice(c.backup.pbsAddress),
  );
  const in_ = (list: readonly FitCluster[]) => list.map((c): FitPlace => ({ project: c.id }));
  const by = (of: (c: FitCluster) => string) => {
    const groups = new Map<string, FitCluster[]>();
    for (const c of onPbs) groups.set(of(c), [...(groups.get(of(c)) ?? []), c]);
    return [...groups].filter(([, list]) => list.length > 1);
  };
  const at = { step: 'backup', field: 'backup.pbsNamespace' } as const;
  for (const [what, list] of by((c) => `${store(c.config)}/${spaceName(c.config)}`)) {
    const ids = new Set(
      list.flatMap((a, i) => list.slice(i + 1).flatMap((b) => shared(a.guestIds, b.guestIds))),
    );
    out.push({
      ...{ key: `backup:${what}`, kind: 'backup', at, ids: ids.size },
      severity: ids.size > 0 ? 'critical' : 'warning',
      items: [{ what: what.replace(/\/$/, ''), in: in_(list) }],
    });
  }
  for (const [what, list] of by((c) => store(c.config))) {
    const root = list.filter((c) => spaceName(c.config) === '');
    // The rules of the whole datastore reach into every namespace.
    if (root.length > 0 && root.length < list.length)
      out.push({
        ...{ key: `backupRoot:${what}`, kind: 'backupRoot', severity: 'warning', at },
        items: [{ what, in: in_(root) }],
      });
    const sizes = list.map((c) => backupSize(c.config)?.usualTb ?? null);
    const hasTb = Math.max(...list.map((c) => c.config.backup.pbsDiskTb));
    if (hasTb > 0 && sizes.every((x) => x !== null)) {
      const needTb = sizes.reduce((a, b) => a + b, 0);
      if (needTb > hasTb)
        out.push({
          ...{ key: `backupSpace:${what}`, kind: 'backupSpace', severity: 'warning' },
          ...{ needTb, hasTb, items: [{ what, in: in_(list) }] },
          at: { step: 'backup', field: 'backup.pbsDiskTb' },
        });
    }
  }
  for (const [address, list] of by((c) => c.config.backup.pbsAddress)) {
    const starts = list.flatMap((c) =>
      plannedJobs(c.config)
        .filter((j) => !storageOfJob(c.config, j))
        .flatMap((j) => {
          const at = minutesOf(j.schedule);
          return at === null ? [] : [{ c, at, when: j.schedule }];
        }),
    );
    const near = (a: number, b: number) =>
      Math.min(Math.abs(a - b), 1440 - Math.abs(a - b)) < NIGHT_GAP;
    const close = starts.filter((x) => starts.some((y) => y.c.id !== x.c.id && near(x.at, y.at)));
    if (close.length > 0)
      out.push({
        ...{ key: `backupNight:${address}`, kind: 'backupNight', severity: 'info' },
        at: { step: 'backup', field: 'backup.schedule' },
        items: [{ what: address, in: close.map((x) => ({ project: x.c.id, label: x.when })) }],
      });
  }
  return out;
}

function networkItems(clusters: readonly FitCluster[], link: FitLink): FitItem[] {
  const items: FitItem[] = [];
  const nets = clusters.map((c) => ({ c, nets: netsOf(c.config).filter((n) => n.routed) }));
  nets.forEach(({ c, nets: mine }, i) => {
    for (const { c: other, nets: theirs } of nets.slice(i + 1))
      for (const a of mine)
        for (const b of theirs) {
          if (!overlaps(a.subnet, b.subnet)) continue;
          // One network for both on the same wire is a choice, not a mistake.
          if (link === 'lan' && a.subnet === b.subnet && a.vlan === b.vlan) continue;
          const what = a.subnet === b.subnet ? a.subnet : `${a.subnet}, ${b.subnet}`;
          const places: FitPlace[] = [
            { project: c.id, use: a.use },
            { project: other.id, use: b.use },
          ];
          const same = items.find((x) => x.what === what);
          if (!same) items.push({ what, in: places });
          else
            for (const p of places)
              if (!same.in.some((q) => q.project === p.project && q.use === p.use)) same.in.push(p);
        }
  });
  return items;
}

const AT: Record<Exclude<FitKind, `backup${string}`>, FitFinding['at']> = {
  storage: { step: 'storage', field: 'storage.extra' },
  address: { step: 'network', field: 'network.addressing.vlans' },
  network: { step: 'network', field: 'network.addressing.vlans' },
  vlan: { step: 'network', field: 'network.addressing.vlans' },
  host: { step: 'servers', field: 'cluster.deployment' },
  cluster: { step: 'servers', field: 'cluster.clusterName' },
  vmid: { step: 'cluster', field: 'cluster.vmIds' },
};

/**
 * What two or more of these clusters have at the same time, the worst first. As long as nobody said
 * how they are connected, only what never depends on it.
 */
export function clusterFit(clusters: readonly FitCluster[], link: FitLink | null): FitFinding[] {
  if (clusters.length < 2) return [];
  const owners = new Map(clusters.map((c) => [c.id, addressesOf(c.config)]));
  const meeting = link === 'line' || link === 'lan' ? networkItems(clusters, link) : [];
  /**
   * An address in a network that two sites have each for itself is another device in each; that
   * the networks are the same is the finding then. Without a way between them it always is.
   */
  const oneDevice = (address: string) =>
    link === 'lan' ||
    (link === 'line' &&
      !meeting.some((m) => m.what.split(', ').some((subnet) => containsIp(subnet, address))));
  const out = backupFindings(clusters, oneDevice);
  const add = (
    kind: Exclude<FitKind, `backup${string}`>,
    severity: FitFinding['severity'],
    items: FitItem[],
  ) => items.length > 0 && out.push({ key: kind, kind, severity, items, at: AT[kind] });
  const places = <T>(list: { c: FitCluster; x: T }[], label?: (x: T) => Partial<FitPlace>) =>
    list
      .map(({ c, x }): FitPlace => ({ project: c.id, ...label?.(x) }))
      .filter((p, i, all) => all.findIndex((q) => JSON.stringify(q) === JSON.stringify(p)) === i);

  const disks = doubled(
    clusters,
    (c) =>
      owners.get(c.id)!.filter((o) => (o.kind === 'nas' || o.kind === 'portal') && oneDevice(o.ip)),
    (o) => o.ip,
  );
  add('storage', 'warning', [...disks].map(([what, list]) => ({ what, in: places(list, (o) => ({ label: o.label })) }))); // prettier-ignore

  if (link === 'lan') {
    const ips = doubled(clusters, (c) => owners.get(c.id)!, (o) => o.ip); // prettier-ignore
    add(
      'address',
      'critical',
      [...ips]
        .filter(([, list]) => {
          const [first] = list;
          // The same backup server or NAS for both is one device.
          if (list.every((e) => SHARED.includes(e.x.kind) && e.x.kind === first!.x.kind))
            return false;
          // So is a device of one's own that both call the same.
          if (list.every((e) => e.x.kind === 'own' && e.x.label === first!.x.label)) return false;
          // On another VLAN it is another wire; what the design cannot say counts as the same.
          return list.some(
            (a) =>
            list.some((b) => a.c.id !== b.c.id && (a.x.vlan === undefined || b.x.vlan === undefined || a.x.vlan === b.x.vlan)), // prettier-ignore
          );
        })
        .sort(([a], [b]) => parseCidr(a).network - parseCidr(b).network)
        .map(([what, list]) => ({ what, in: places(list, (o) => ({ label: o.label })) })),
    );
    const vlans = doubled(
      clusters,
      (c) => netsOf(c.config).filter((n) => n.vlan !== null),
      (n) => String(n.vlan),
    );
    add(
      'vlan',
      'warning',
      [...vlans]
        .filter(([, list]) => new Set(list.map((e) => e.x.subnet)).size > 1)
        .map(([vlan, list]) => ({
          what: vlan,
          in: places(list, (n) => ({ use: n.use, label: n.subnet })),
        })),
    );
  }
  add('network', 'warning', meeting);

  const hosts = doubled(clusters, (c) => allNodes(c.config).map((n) => n.hostname), (h) => h.toLowerCase()); // prettier-ignore
  add(
    'host',
    'info',
    [...hosts].map(([what, list]) => ({ what, in: places(list) })),
  );
  const names = doubled(
    clusters,
    ({ config: c }) => (c.cluster.deployment === 'cluster' ? [c.cluster.clusterName] : []),
    (n) => n.toLowerCase(),
  );
  add(
    'cluster',
    'info',
    [...names].map(([what, list]) => ({ what, in: places(list) })),
  );
  const ids = doubled(clusters, (c) => c.guestIds, String);
  add(
    'vmid',
    'info',
    [...ids].map(([what, list]) => ({ what, in: places(list) })),
  );

  const rank = { critical: 0, warning: 1, info: 2 };
  return out
    .map((f) => ({
      ...f,
      print: printOf(JSON.stringify([f.items, f.ids ?? 0])),
    })) // prettier-ignore
    .sort((a, b) => rank[a.severity] - rank[b.severity]);
}

// ---------------------------------------------------------------- side by side

export const FIT_ROWS = ['servers', 'management', 'vm', 'vmid', 'pbs', 'night', 'manager'] as const;
export type FitRow = (typeof FIT_ROWS)[number];

/** `100–148`, or one number; '' = none. */
export const rangeOf = (ids: readonly number[]): string =>
  ids.length === 0 ? '' : ids[0] === ids.at(-1) ? `${ids[0]}` : `${ids[0]}–${ids.at(-1)}`;

/** One cell of the table; '' = nothing to say. */
export function fitCell(c: FitCluster, row: FitRow): string {
  const { config } = c;
  const subnetOf = (...uses: NetUse[]) =>
    netsOf(config)
      .filter((n) => uses.includes(n.use))
      .map((n) => (n.vlan === null ? n.subnet : `${n.subnet} (VLAN ${n.vlan})`))
      .join(', ');
  switch (row) {
    case 'servers':
      return allNodes(config).map((n) => n.hostname).join(', '); // prettier-ignore
    case 'management':
      return subnetOf('management');
    case 'vm':
      return subnetOf('vm', 'guests');
    case 'vmid': {
      const { vmIds } = config.cluster;
      return rangeOf(c.guestIds) || (vmIds ? `${vmIds.from}–${vmIds.to}` : '');
    }
    case 'pbs':
      return usesPbs(config) && config.backup.pbsAddress
        ? `${config.backup.pbsAddress}, ${pbsStore(config)}${config.backup.pbsNamespace ? `/${config.backup.pbsNamespace}` : ''}`
        : '';
    case 'manager':
      return config.manager?.address ?? '';
    case 'night':
      return plannedJobs(config).map((j) => j.schedule).join(', '); // prettier-ignore
  }
}

/** Which findings a cell of the table belongs to. */
export const ROW_KINDS: Record<FitRow, readonly FitKind[]> = {
  servers: ['host', 'address'],
  management: ['network', 'vlan'],
  vm: ['network', 'vlan'],
  vmid: ['vmid'],
  pbs: ['backup', 'backupRoot', 'backupSpace'],
  night: ['backupNight'],
  manager: [],
};

// ---------------------------------------------------------------- what is free

const VLAN_STEP = 200;
const ID_BLOCK = 1000;
/** Of a design nobody has named (model/defaults.ts). */
const USUAL_PATTERN = 'pve#';

/**
 * Where a company has a pattern of its own, the next cluster keeps to it and counts on from the
 * highest number. Null = the names are those StrataProx begins with: they get another prefix.
 */
export function nextStart(others: readonly FitCluster[], fresh: ProjectConfig): number | null {
  const pattern = namePattern(fresh);
  if (pattern === USUAL_PATTERN) return null;
  const { start, types } = fresh.network.naming;
  const name = pattern.replace('{type}', types.pve).replace('{room}', '[a-z0-9-]+');
  const like = new RegExp(`^${name.replace(/#+/, '(\\d{1,4})')}$`);
  const used = others.flatMap((c) =>
    allNodes(c.config).flatMap((n) => {
      const found = like.exec(n.hostname.toLowerCase());
      return found ? [Number(found[1])] : [];
    }),
  );
  return Math.min(MAX_START_NUMBER, Math.max(start, ...used.map((x) => x + 1)));
}

export function freeStart(
  others: readonly FitCluster[],
  /** The new design, as it begins without others. */
  fresh: ProjectConfig,
): FreeStart {
  const nets = others.flatMap((c) => netsOf(c.config));
  let net = FIRST_NET;
  while (net < 255 && nets.some((n) => overlaps(n.subnet, `10.${net}.0.0/16`))) net++;
  const mine = netsOf(fresh).flatMap((n) => (n.vlan === null ? [] : [n.vlan]));
  const used = new Set(nets.map((n) => n.vlan));
  let vlans = 0;
  while (vlans <= 3800 && mine.some((v) => used.has(v + vlans))) vlans += VLAN_STEP;
  const hosts = others.flatMap((c) => allNodes(c.config).map((n) => n.hostname.toLowerCase()));
  const clusters = new Set(others.map((c) => c.config.cluster.clusterName.toLowerCase()));
  const base = fresh.network.addressing.nodeNamePrefix;
  const { clusterName } = fresh.cluster;
  const start = nextStart(others, fresh);
  let n = 1;
  const named = (i: number) => (i === 1 ? { prefix: base, cluster: clusterName } : { prefix: `${base}${i}-`, cluster: `${clusterName}-${i}` }); // prettier-ignore
  while (
    (start === null &&
    hosts.some((h) => h.startsWith(named(n).prefix) && /^\d+$/.test(h.slice(named(n).prefix.length)))) || // prettier-ignore
    clusters.has(named(n).cluster)
  )
    n++;
  const ids = others.flatMap((c) => c.guestIds);
  const ranges = others.flatMap((c) => c.config.cluster.vmIds ?? []);
  // Those of a cluster without a range of its own begin at 100, also when it has no guests yet.
  let from = ID_BLOCK;
  while (
    ids.some((id) => id >= from && id < from + ID_BLOCK) ||
    ranges.some((r) => r.from < from + ID_BLOCK && r.to >= from)
  )
    from += ID_BLOCK;
  return {
    ...{ net, vlans: vlans > 3800 ? 0 : vlans },
    ...{ prefix: start === null ? named(n).prefix : base, clusterName: named(n).cluster },
    ...(start !== null && { start }),
    vmIds: { from, to: from + ID_BLOCK - 1 },
  };
}

/** The same for one row of the table; '' = there is nothing to propose. */
export function freeCell(
  free: FreeStart,
  others: readonly FitCluster[],
  fresh: ProjectConfig,
  row: FitRow,
): string {
  const next: FitCluster = {
    ...{ id: '', name: '', guestIds: [] },
    config: withFreeStart(fresh, free),
  };
  if (row === 'pbs' || row === 'manager') return '';
  if (row !== 'night') return fitCell(next, row);
  const taken = others.flatMap((c) =>
    plannedJobs(c.config).flatMap((j) => minutesOf(j.schedule) ?? []),
  );
  const near = (a: number, b: number) =>
    Math.min(Math.abs(a - b), 1440 - Math.abs(a - b)) < NIGHT_GAP;
  // From the evening into the morning, in steps that keep them apart.
  for (let at = 21 * 60; at < 30 * 60; at += NIGHT_GAP + 30)
    if (!taken.some((x) => near(x, at % 1440)))
      return `${String(Math.floor((at % 1440) / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
  return '';
}

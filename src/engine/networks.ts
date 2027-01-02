// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { networkCidr, overlaps } from '../lib/ipv4.ts';
import { DEFAULT_VLANS } from '../model/defaults.ts';
import { hasCeph } from '../model/extraStorage.ts';
import { DEFAULT_OOB, type ProjectConfig, type TrafficRole, type Vlan } from '../model/schema.ts';
import { onlyForMaintenance } from '../model/switches.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';

/**
 * The networks of the IP plan: which ones this design needs, on which port each one runs, which
 * traffic goes along in the network of another, and which two cannot be told apart. Pure.
 */

/** In the order of the table. Backups have no network of their own: they use the management one. */
const ROLES: readonly TrafficRole[] = [
  ...(['management', 'corosync0', 'corosync1', 'vm', 'storage', 'storage2'] as const),
  ...(['cephPublic', 'cephCluster', 'migration'] as const),
];

/** Why traffic is in the network of another one. */
export type SharedBecause =
  /** Chosen here, or read like this from a running cluster. */
  | 'chosen'
  /** The switches cannot keep two networks on one port apart. */
  | 'noVlans'
  /** On the cables between the servers there is one network. */
  | 'mesh'
  /** No port is left for a second network of Ceph. */
  | 'noPort';

export type NetworkRow = { role: TrafficRole } & (
  | {
      kind: 'own';
      /** Interface it runs on, `mesh`, or null when it is on no port. */
      link: string | null;
      /**
       * `tagged`: the server sets the VLAN. `port`: the port has only this network, so the switch
       * puts it into the VLAN. `untagged`: no VLAN at all.
       */
      wire: 'tagged' | 'port' | 'untagged';
      collision: NetworkCollision | null;
    }
  | { kind: 'shared'; with: TrafficRole; because: SharedBecause }
  /** The guests' networks are those of the SDN. */
  | { kind: 'vnets' }
  /** No second Corosync link. */
  | { kind: 'none' }
);

export interface NetworkCollision {
  role: TrafficRole;
  with: TrafficRole;
  /** The VLAN both have; null = both have none, on the same port. */
  vlan: number | null;
}

const sameSubnet = (a: Vlan, b: Vlan) => networkCidr(a.subnet) === networkCidr(b.subnet);

/** Networks with a line of their own that are really used, in the order of the table. */
const ownRoles = (plan: NetworkPlan): TrafficRole[] =>
  ROLES.filter((r) =>
    plan.assignments.some((a) => a.role === r && !a.sharesAddressWith && a.vnet === undefined),
  );

/**
 * Two networks with different addresses in one VLAN, or both without one on the same port: the
 * switch sees a single network. StrataProx then leaves out the second one's addresses.
 */
export function networkCollisions(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
): NetworkCollision[] {
  const { vlans, uses } = config.network.addressing;
  // Without VLANs all networks of a port are one; `network.no-vlan` says so.
  if (!config.network.switch.vlan8021q) return [];
  const out: NetworkCollision[] = [];
  const add = (c: NetworkCollision) => {
    if (!sameSubnet(vlans[c.role], vlans[c.with]) && !out.some((x) => x.role === c.role))
      out.push(c);
  };
  for (const m of plan.merged) add({ role: m.role, with: m.into, vlan: m.vlan });
  // What a running cluster's guests have for addresses is a guess.
  const guests = !config.meta.running && uses?.vm === undefined;
  const own = ownRoles(plan).filter((r) => r !== 'vm' || guests);
  own.forEach((role, i) => {
    const at = plan.assignments.find((a) => a.role === role)!;
    for (const other of own.slice(0, i)) {
      const there = plan.assignments.find((a) => a.role === other)!;
      // The guests' VLAN is on no wire while their bridge knows no VLANs.
      const idOf = (r: TrafficRole, a: typeof at) => (r === 'vm' ? a.vlan : vlans[r].id);
      const [mine, its] = [idOf(role, at), idOf(other, there)];
      // Both untagged on one port, whatever VLAN the switch gives it.
      const onePort = at.link === there.link && at.link !== 'mesh' && at.vlan === null && there.vlan === null; // prettier-ignore
      const id = onePort && mine !== its ? null : mine;
      if (onePort || (mine === its && mine !== null))
        // The guests' network is the one that gives way.
        add(
          other === 'vm' ? { role: other, with: role, vlan: id } : { role, with: other, vlan: id },
        );
    }
  });
  return out.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
}

/** The networks this design needs, and what carries them. */
export function networkRows(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
): NetworkRow[] {
  const { network } = config;
  const { vlans, uses = {} } = network.addressing;
  const collisions = networkCollisions(config, plan);
  return ROLES.flatMap((role): NetworkRow[] => {
    const at = plan.assignments.find((a) => a.role === role);
    if (role === 'vm') {
      if (network.stack === 'sdn') return [{ role, kind: 'vnets' }];
      if (at && uses.vm === 'management')
        return [{ role, kind: 'shared', with: 'management', because: 'chosen' }];
    }
    if (role === 'corosync1' && plan.derived.isCluster && network.oneCorosyncLink)
      return [{ role, kind: 'none' }];
    if (role === 'cephCluster' && !at)
      return hasCeph(config) && plan.assignments.some((a) => a.role === 'cephPublic')
        ? [
            {
              ...{ role, kind: 'shared', with: 'cephPublic' },
              because: uses.cephCluster ? 'chosen' : plan.mesh ? 'mesh' : 'noPort',
            },
          ]
        : [];
    const merge = plan.merged.find((m) => m.role === role);
    const collision = collisions.find((c) => c.role === role) ?? null;
    if (!at && !merge) return [];
    const owner = at?.sharesAddressWith ?? merge?.into;
    if (owner && !collision)
      return [
        {
          ...{ role, kind: 'shared', with: owner },
          because:
            // One number and one subnet are one network, whatever port it is on.
            uses[role] || ((merge || config.meta.running) && sameSubnet(vlans[role], vlans[owner]))
              ? 'chosen'
              : at?.link === 'mesh'
                ? 'mesh'
                : 'noVlans',
        },
      ];
    const link = at?.link ?? plan.assignments.find((a) => a.role === owner)?.link ?? null;
    return [
      {
        ...{ role, kind: 'own', link, collision },
        wire:
          at && at.vlan !== null
            ? 'tagged'
            : role !== 'vm' && link !== 'mesh' && vlans[role].id !== null && !collision
              ? 'port'
              : 'untagged',
      },
    ];
  });
}

/** Whose network this traffic could use instead of one of its own; the best one first. */
export function sharePartners(
  config: ProjectConfig,
  role: TrafficRole,
  plan: NetworkPlan = planNetwork(config),
): TrafficRole[] {
  // The second path is there to be apart from the first.
  if (role === 'management' || role === 'storage2') return [];
  if (role === 'vm') return ['management'];
  if (role === 'cephCluster') return ['cephPublic'];
  const { uses = {} } = config.network.addressing;
  // The network on the cables between the servers stays, and only storage traffic goes there.
  if (plan.mesh?.role === role) return [];
  const corosync = role === 'corosync0' || role === 'corosync1';
  return (
    corosync
      ? (['management', 'migration', 'storage', 'cephPublic'] as const)
      : (['cephPublic', 'storage', 'migration', 'management'] as const)
  ).filter(
    (r) =>
      r !== role &&
      !uses[r] &&
      plan.assignments.some((a) => a.role === r && !a.sharesAddressWith) &&
      !(corosync && plan.mesh?.role === r) &&
      // Two links in one network are one.
      !(role === 'corosync1' && uses.corosync0 === r),
  );
}

/**
 * Whose network solves a collision: the other one's, or none for a second Corosync link that
 * would end up in the network of the first.
 */
export function sharedWith(c: ProjectConfig, p: NetworkCollision): TrafficRole | null {
  const partners = sharePartners(c, p.role);
  return partners.includes(p.with) ? p.with : p.role === 'corosync1' ? null : (partners[0] ?? null);
}

const withAddressing = (
  c: ProjectConfig,
  patch: Partial<ProjectConfig['network']['addressing']>,
): ProjectConfig => ({
  ...c,
  network: { ...c.network, addressing: { ...c.network.addressing, ...patch } },
});

function withUses(
  c: ProjectConfig,
  uses: Partial<Record<TrafficRole, TrafficRole>>,
): ProjectConfig {
  const next = withAddressing(c, { uses });
  if (Object.keys(uses).length === 0) delete next.network.addressing.uses;
  return next;
}

/**
 * Takes a network out of the plan: its traffic goes into that of `owner`, along with what used it.
 * Null: the second Corosync link goes without a replacement.
 */
export function withoutNetwork(
  c: ProjectConfig,
  role: TrafficRole,
  owner: TrafficRole | null,
): ProjectConfig {
  const uses = { ...c.network.addressing.uses };
  if (owner === null) {
    delete uses[role];
    const next = withUses(c, uses);
    return { ...next, network: { ...next.network, oneCorosyncLink: true } };
  }
  for (const [r, o] of Object.entries(uses) as [TrafficRole, TrafficRole][])
    if (o === role) uses[r] = owner;
  uses[role] = owner;
  delete uses[owner];
  if (uses.corosync1 && uses.corosync1 === uses.corosync0)
    delete uses[role === 'corosync1' ? 'corosync0' : 'corosync1'];
  const next = withUses(c, uses);
  if (role === 'corosync1') delete next.network.oneCorosyncLink;
  return next;
}

/** Everything that has a VLAN or a subnet, apart from the network of `role`. */
function others(c: ProjectConfig, role: TrafficRole): { id: number | null; subnet: string }[] {
  const { addressing, stack, sdn, oob } = c.network;
  const plan = planNetwork(c);
  return [
    ...ROLES.filter(
      (r) =>
        r !== role &&
        !addressing.uses?.[r] &&
        (plan.assignments.some((a) => a.role === r && a.vnet === undefined) ||
          plan.merged.some((m) => m.role === r)),
    ).map((r) => addressing.vlans[r]),
    ...(stack === 'sdn' ? sdn.vnets.map((v) => ({ id: v.tag, subnet: v.subnet })) : []),
    ...(c.network.guestVlans ?? []).map((v) => ({ id: v.vlan, subnet: v.subnet })),
    ...(oob.placement === 'none' || inManagement(c) ? [] : [{ id: oob.vlan, subnet: oob.subnet }]), // prettier-ignore
    ...(c.network.serverNets ?? []).map((n) => ({ id: n.vlan, subnet: n.subnet })),
  ];
}

/** Another network has its VLAN or its addresses already. */
export function isTaken(c: ProjectConfig, role: TrafficRole): boolean {
  const { id, subnet } = c.network.addressing.vlans[role];
  return others(c, role).some((n) => (id !== null && n.id === id) || (subnet !== '' && n.subnet !== '' && overlaps(n.subnet, subnet))); // prettier-ignore
}

/** The usual VLAN of this traffic, or the next free one. */
export function freeVlan(c: ProjectConfig, role: TrafficRole): number {
  const taken = new Set(others(c, role).map((n) => n.id));
  const usual = DEFAULT_VLANS[role].id;
  if (usual !== null && !taken.has(usual)) return usual;
  let id = 10;
  while (taken.has(id)) id++;
  return id;
}

/** Gives a network a VLAN no other one has. */
export function withFreeVlan(c: ProjectConfig, role: TrafficRole): ProjectConfig {
  const { vlans } = c.network.addressing;
  const next = withAddressing(c, {
    vlans: { ...vlans, [role]: { ...vlans[role], id: freeVlan(c, role) } },
  });
  // The guests' bridge has to know VLANs for it.
  return role === 'vm'
    ? {
        ...next,
        backup: { ...next.backup, features: { ...next.backup.features, vlanAwareBridges: true } },
      }
    : next;
}

/** Gives traffic a network of its own (again), with a VLAN and addresses nothing else has. */
export function withOwnNetwork(c: ProjectConfig, role: TrafficRole): ProjectConfig {
  const uses = { ...c.network.addressing.uses };
  delete uses[role];
  let next = withUses(c, uses);
  if (role === 'corosync1') {
    next = { ...next, network: { ...next.network } };
    delete next.network.oneCorosyncLink;
  }
  const rest = others(next, role).filter((n) => n.subnet);
  const free = (subnet: string) => !rest.some((n) => overlaps(n.subnet, subnet));
  const { vlans } = next.network.addressing;
  const { id, subnet } = vlans[role];
  const candidates = [
    ...[subnet, DEFAULT_VLANS[role].subnet],
    ...Array.from({ length: 254 }, (_, i) => `10.10.${i + 1}.0/24`),
  ];
  next = withAddressing(next, {
    vlans: { ...vlans, [role]: { id, subnet: candidates.find(free) ?? subnet } },
  });
  return id === null || rest.some((n) => n.id === id) ? withFreeVlan(next, role) : next;
}

/**
 * A network with another VLAN or subnet. Traffic that shares it (same VLAN, same subnet) goes
 * along: a server cannot have one subnet on two interfaces.
 */
export function withVlan(c: ProjectConfig, role: TrafficRole, patch: Partial<Vlan>): ProjectConfig {
  const { vlans } = c.network.addressing;
  const was = vlans[role];
  const next = { ...vlans, [role]: { ...was, ...patch } };
  for (const other of ROLES)
    // The network of the guests stays: those on the servers do not move by themselves.
    if (other !== role && other !== 'vm' && role !== 'vm')
      if (vlans[other].id === was.id && sameSubnet(vlans[other], was))
        next[other] = { ...vlans[other], ...patch };
  return withAddressing(c, { vlans: next });
}

/** Out of the network of the management again: with what it had, where nothing else has that now. */
export function withOwnMaintenanceNet(c: ProjectConfig): ProjectConfig {
  const before = { ...c.network.oob };
  delete before.uses;
  delete before.hosts;
  const all = [...others(c, 'management'), c.network.addressing.vlans.management];
  const isFree = (subnet: string) => !all.some((n) => n.subnet && overlaps(n.subnet, subnet));
  const like = c.network.addressing.vlans.management.subnet.split('.').slice(0, 2).join('.');
  const subnets = [before.subnet, ...Array.from({ length: 255 }, (_, i) => `${like}.${(99 + i) % 256}.0/24`)]; // prettier-ignore
  const taken = new Set(all.map((n) => n.id));
  let vlan = before.vlan ?? DEFAULT_OOB.vlan ?? 99;
  while (taken.has(vlan)) vlan = vlan >= 4094 ? 2 : vlan + 1;
  const oob = { ...before, subnet: subnets.find(isFree) ?? before.subnet, vlan };
  return { ...c, network: { ...c.network, oob } };
}

/**
 * Another network in the VLAN of the remote maintenance, with other addresses: the switches see one
 * network then. With the next free number.
 */
export function oobCollision(
  c: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): { name: string; vlan: number; free: number } | null {
  const { oob, stack, sdn, guestVlans, addressing } = c.network;
  if (oob.placement === 'none' || inManagement(c) || onlyForMaintenance(c) || oob.vlan === null) return null; // prettier-ignore
  const role = MESSAGES[locale].common.labels.trafficRole;
  const all = [
    ...networkRows(c, plan).flatMap((r) =>
      r.kind === 'own' ? [{ ...addressing.vlans[r.role], name: role[r.role] }] : [],
    ),
    ...(stack === 'sdn'
      ? sdn.zoneType === 'vlan'
        ? sdn.vnets.map((v) => ({ id: v.tag, subnet: v.subnet, name: v.alias || v.id }))
        : []
      : []),
    ...(guestVlans ?? []).map((v) => ({ id: v.vlan, subnet: v.subnet, name: v.name || `VLAN ${v.vlan}` })), // prettier-ignore
  ];
  const other = all.find((n) => n.id === oob.vlan && (!n.subnet || networkCidr(n.subnet) !== networkCidr(oob.subnet))); // prettier-ignore
  if (!other) return null;
  const taken = new Set(all.map((n) => n.id));
  let free = DEFAULT_OOB.vlan ?? 99;
  while (taken.has(free)) free = free >= 4094 ? 2 : free + 1;
  return { name: other.name, vlan: oob.vlan, free };
}

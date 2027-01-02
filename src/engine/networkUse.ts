// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { overlaps } from '../lib/ipv4.ts';
import type { Guest } from '../model/guests.ts';
import { jumboInEffect } from '../model/inactive.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { guestNetworkIds } from './guestList.ts';
import { guestVlans } from './guestVlans.ts';
import { mainBridge } from './mainBridge.ts';
import { networkRows } from './networks.ts';
import { planForNode, planNetwork, type Link, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, rangeOf } from './networkRenderer.ts';

/**
 * What the table of the networks says beside a choice: who has a VLAN or a subnet already, what
 * runs on a port, and which VMs are on a bridge. Pure.
 */

interface Used {
  /** Which line of the table it is. */
  key: string;
  name: string;
  /** null = without a number, or a tunnel. */
  vlan: number | null;
  subnet: string;
}

/** Every network of the design, by the line it has. */
export function networksUsed(c: ProjectConfig, locale: Locale): Used[] {
  const label = MESSAGES[locale].common.labels.trafficRole;
  const { addressing, stack, sdn, oob, serverNets = [] } = c.network;
  const rows = networkRows(c, planNetwork(c)).filter((r) => r.kind === 'own');
  const onBridge = stack === 'sdn' && sdn.zoneType === 'vlan';
  return [
    ...rows.map((r) => ({
      ...{ key: r.role, name: label[r.role] },
      ...{ vlan: addressing.vlans[r.role].id, subnet: addressing.vlans[r.role].subnet },
    })),
    ...(stack === 'sdn'
      ? sdn.vnets.map((v, i) => ({
          ...{ key: `vnet:${i}`, name: v.alias || v.id, vlan: onBridge ? v.tag : null },
          subnet: v.subnet,
        }))
      : []),
    ...guestVlans(c).map((v, i) => ({
      ...{ key: `vlan:${i}`, name: v.name || `VLAN ${v.vlan}`, vlan: v.vlan },
      subnet: v.subnet,
    })),
    ...serverNets.map((n, i) => ({
      ...{ key: `net:${i}`, name: n.name || `VLAN ${n.vlan}`, vlan: n.vlan, subnet: n.subnet },
    })),
    ...(oob.placement === 'none' || inManagement(c)
      ? []
      : [{ key: 'oob', name: MESSAGES[locale].wizard.network.oobNetwork, vlan: oob.vlan, subnet: oob.subnet }]), // prettier-ignore
  ];
}

/** Who has this VLAN already, and the next number that is free; null = nobody. */
export function vlanUsed(
  c: ProjectConfig,
  vlan: number,
  except: string,
  locale: Locale,
  /** Only networks of the servers: one of the VMs may have it as well. */
  servers = false,
): { by: string; free: number } | null {
  const ofVms = (key: string) => key === 'vm' || /^(?:vnet|vlan):/.test(key);
  const all = networksUsed(c, locale).filter((n) => n.key !== except && !(servers && ofVms(n.key)));
  const by = all.find((n) => n.vlan === vlan);
  if (!by) return null;
  const taken = new Set(all.map((n) => n.vlan));
  let free = vlan;
  while (taken.has(free)) free = free >= 4094 ? 2 : free + 1;
  return { by: by.name, free };
}

/** Another network of the VMs with these addresses; null = none. */
export const subnetUsed = (
  c: ProjectConfig,
  subnet: string,
  except: string,
  locale: Locale,
): string | null =>
  networksUsed(c, locale).find(
    (n) => n.key !== except && /^(?:vnet|vlan):/.test(n.key) && n.subnet && overlaps(n.subnet, subnet),
  )?.name ?? null; // prettier-ignore

/** What runs on a port or bond; empty = it is free. */
export function usesOf(c: ProjectConfig, plan: NetworkPlan, link: Link, locale: Locale): string[] {
  const M = MESSAGES[locale];
  const label = M.common.labels.trafficRole;
  const note = (name: string) => c.network.bridges?.find((b) => b.name === name)?.note;
  const main = plan.bridges[0];
  return [
    ...(link.bridge && link.bridge !== main?.name ? [[link.bridge, note(link.bridge)].filter(Boolean).join(' ')] : []), // prettier-ignore
    ...(main?.port === link.name ? [M.wizard.bridges.forVmsShort] : []),
    ...new Set(
      plan.assignments
        .filter((a) => a.link === link.name && a.role !== 'vm' && !a.sharesAddressWith)
        .map((a) => label[a.role]),
    ),
    ...plan.nets.filter((n) => n.link === link.name).map((n) => n.name || `VLAN ${n.vlan}`),
    ...(link.to ? [M.engine.router.box.router] : []),
  ];
}

const STORAGE: ReadonlySet<TrafficRole> = new Set(['storage', 'storage2', 'cephPublic', 'cephCluster', 'migration']); // prettier-ignore

/** Servers whose storage shares its ports, where that is not so on all of them. */
export function storageSharedOn(c: ProjectConfig, base: NetworkPlan): string[] {
  const all = allNodes(c);
  const on = all.filter((n) => {
    const plan = planForNode(c, n.index, base);
    const at = new Set(plan.assignments.filter((a) => STORAGE.has(a.role) && a.role !== 'migration').map((a) => a.link)); // prettier-ignore
    return plan.assignments.some((a) => at.has(a.link) && !STORAGE.has(a.role) && !a.sharesAddressWith) || plan.bridges.some((b) => at.has(b.port)); // prettier-ignore
  });
  return on.length < all.length ? on.map((n) => n.hostname) : [];
}

/** What else runs on the ports of the storage, on whichever server; empty = they are its own. */
export function besideStorage(c: ProjectConfig, base: NetworkPlan, locale: Locale): string[] {
  const label = MESSAGES[locale].common.labels.trafficRole;
  const out = new Set<string>();
  for (const n of allNodes(c)) {
    const plan = planForNode(c, n.index, base);
    // Moving VMs alone is no storage.
    const at = new Set(plan.assignments.filter((a) => STORAGE.has(a.role) && a.role !== 'migration').map((a) => a.link)); // prettier-ignore
    for (const a of plan.assignments)
      if (at.has(a.link) && !STORAGE.has(a.role) && !a.sharesAddressWith && a.link !== 'mesh') out.add(label[a.role]); // prettier-ignore
    for (const x of plan.nets) if (at.has(x.link)) out.add(x.name || `VLAN ${x.vlan}`);
  }
  return [...out];
}

/** Links where large packets are wanted and cannot be, as the servers' own network is untagged there. */
export function jumboBlocked(
  c: ProjectConfig,
  base: NetworkPlan,
): { link: string; hosts: string[] }[] {
  if (!jumboInEffect(c)) return [];
  const out = new Map<string, string[]>();
  for (const n of allNodes(c)) {
    const plan = planForNode(c, n.index, base);
    for (const l of plan.links) {
      const here = plan.assignments.filter((a) => a.link === l.name);
      const wants = here.some((a) => STORAGE.has(a.role) && a.role !== 'migration' && a.sharesAddressWith !== 'management'); // prettier-ignore
      if (wants && l.mtu < 9000 && here.some((a) => a.role === 'management' && a.vlan === null))
        out.set(l.name, [...(out.get(l.name) ?? []), n.hostname]);
    }
  }
  return [...out].map(([link, hosts]) => ({ link, hosts }));
}

/** VMs on a bridge, directly, in a VLAN on it, or through a VNet. */
export function guestsOn(c: ProjectConfig, bridge: string, guests: readonly Guest[]): Guest[] {
  const { stack, sdn } = c.network;
  const vnets = new Set(
    stack === 'sdn' && sdn.zoneType === 'vlan' && bridge === mainBridge(c) ? sdn.vnets.map((v) => v.id) : [], // prettier-ignore
  );
  const here = (id: string) => id === bridge || id.startsWith(`${bridge} VLAN `) || vnets.has(id);
  return guests.filter((g) => guestNetworkIds(g).some(here));
}

/** The addresses the servers get in a network, e.g. `10.10.75.11 – .13`; null = none. */
export const addressesIn = (
  c: ProjectConfig,
  of: (node: ReturnType<typeof allNodes>[number]) => string | null,
): string | null => rangeOf(allNodes(c).map((n) => of(n)?.split('/')[0] ?? null));

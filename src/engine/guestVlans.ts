// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import type { Guest } from '../model/guests.ts';
import { MAX_GUEST_VLANS, type GuestVlan, type ProjectConfig } from '../model/schema.ts';
import { wasThere } from './guestCompare.ts';
import { mainBridge } from './mainBridge.ts';
import { networkRows } from './networks.ts';
import { guestNetwork, planNetwork } from './networkGenerator.ts';
import { networkCidr } from '../lib/ipv4.ts';

/**
 * Further networks for VMs, without SDN or beside its VNets: a VLAN on the bridge that is there. The servers need no
 * change for it, only the switch ports have to let the VLAN through, and each guest gets its tag
 * (a port group, in VMware's words). Pure.
 */

export const guestVlans = (c: ProjectConfig): GuestVlan[] => c.network.guestVlans ?? [];

/**
 * A cluster that runs has VMs in a VLAN of the bridge that is no network of its design: it becomes
 * one, as the switches have to let it through. Beside an SDN nothing said so until round 31, and a
 * new network was offered with that very number. The same config when nothing is missing.
 */
export function withVlansInUse(c: ProjectConfig, guests: readonly Guest[]): ProjectConfig {
  if (!c.meta.running) return c;
  const there = guests.filter((g) => !g.draft && wasThere(g));
  const taken = takenVlans(c);
  if (c.network.stack === 'linux') taken.add(guestNetwork(c).id ?? 0);
  const more = [...new Set(usedByGuests(c, there))].filter((v) => v >= 1 && v <= 4094 && !taken.has(v)); // prettier-ignore
  if (more.length === 0) return c;
  const subnet = (vlan: number) => {
    const nets = guestsIn(c, vlan, there).flatMap((g) => (g.network === guestVlanId(c, vlan) && /^\d+(?:\.\d+){3}\/\d+$/.test(g.address) ? [networkCidr(g.address)] : [])); // prettier-ignore
    return nets.every((n) => n === nets[0]) ? (nets[0] ?? '') : '';
  };
  const list = [...guestVlans(c), ...more.sort((a, b) => a - b).map((vlan) => ({ vlan, name: '', subnet: subnet(vlan) }))]; // prettier-ignore
  return withVlans(c, list.slice(0, MAX_GUEST_VLANS));
}

/** How a guest names it, as the servers do: the bridge and the tag. */
export const guestVlanId = (c: ProjectConfig, vlan: number): string =>
  `${mainBridge(c)} VLAN ${vlan}`;

/** Guests in this VLAN on the main bridge. */
export const guestsIn = (c: ProjectConfig, vlan: number, guests: readonly Guest[]): Guest[] => {
  const id = guestVlanId(c, vlan);
  return guests.filter((g) => g.network === id || g.nets.some((n) => n.network === id));
};

/** VLANs guests are in, whether the design has them as a network or not. */
export function usedByGuests(c: ProjectConfig, guests: readonly Guest[]): number[] {
  const start = `${mainBridge(c)} VLAN `;
  return guests
    .flatMap((g) => [g.network, ...g.nets.map((n) => n.network)])
    .flatMap((id) => (id.startsWith(start) ? Number(id.slice(start.length)) || [] : []));
}

/** VLANs that something else has already, apart from the further network `except`. */
export function takenVlans(c: ProjectConfig, except?: number): Set<number> {
  const { vlans } = c.network.addressing;
  const own = networkRows(c, planNetwork(c)).flatMap((r) =>
    r.kind === 'own' ? (vlans[r.role].id ?? []) : [],
  );
  return new Set([
    ...own,
    ...(c.network.oob.placement === 'none' || inManagement(c) || !c.network.oob.vlan ? [] : [c.network.oob.vlan]), // prettier-ignore
    ...(c.network.guestVlans ?? []).flatMap((v) => (v.vlan === except ? [] : [v.vlan])),
    ...(c.network.serverNets ?? []).map((n) => n.vlan),
    ...(c.network.stack === 'sdn' && c.network.sdn.zoneType === 'vlan'
      ? c.network.sdn.vnets.map((v) => v.tag)
      : []),
  ]);
}

const withVlans = (c: ProjectConfig, list: GuestVlan[]): ProjectConfig => {
  const network = { ...c.network, guestVlans: list };
  if (list.length === 0) Reflect.deleteProperty(network, 'guestVlans');
  return { ...c, network };
};

/** One more, with the next free VLAN from 200 on; one that guests are in already is not free. */
export function addGuestVlan(c: ProjectConfig, guests: readonly Guest[] = []): ProjectConfig {
  const list = c.network.guestVlans ?? [];
  if (list.length >= MAX_GUEST_VLANS) return c;
  const taken = new Set([...takenVlans(c), ...usedByGuests(c, guests)]);
  let vlan = 200;
  while (taken.has(vlan) && vlan < 4094) vlan++;
  return withVlans(c, [...list, { vlan, name: '', subnet: '' }]);
}

/**
 * A subnet that was named after the VLAN goes along with it: 10.10.110.0/24 of VLAN 110 becomes
 * 10.10.30.0/24 of VLAN 30. Any other stays. Null = nothing to change.
 */
export function subnetAlong(subnet: string | undefined, was: number, now: number): string | null {
  const m = /^(\d+\.\d+)\.(\d+)\.(\d+\/2[4-9])$/.exec(subnet ?? '');
  return m && Number(m[2]) === was && now <= 255 ? `${m[1]}.${now}.${m[3]}` : null;
}

/** Its gateway goes with it, or the network would have a router outside of itself. */
export const gatewayAlong = (
  gateway: string | undefined,
  was: number,
  now: number,
): string | null => {
  const m = /^(\d+\.\d+)\.(\d+)\.(\d+)$/.exec(gateway ?? '');
  return m && Number(m[2]) === was ? `${m[1]}.${now}.${m[3]}` : null;
};

export const changeGuestVlan = (
  c: ProjectConfig,
  vlan: number,
  patch: Partial<GuestVlan>,
): ProjectConfig =>
  patch.vlan !== undefined && patch.vlan !== vlan && takenVlans(c, vlan).has(patch.vlan)
    ? c
    : withVlans(
        c,
        (c.network.guestVlans ?? []).map((v) => (v.vlan === vlan ? { ...v, ...patch } : v)),
      );

export const removeGuestVlan = (c: ProjectConfig, vlan: number): ProjectConfig =>
  withVlans(
    c,
    (c.network.guestVlans ?? []).filter((v) => v.vlan !== vlan),
  );

/**
 * The guests once this network has another number. Those that are only planned go along; one that
 * is on the servers stays where it is, as nothing there has changed.
 */
export const guestsInNewVlan = (guests: Guest[], from: string, to: string): Guest[] =>
  guests.map((g) =>
    wasThere(g)
      ? g
      : {
          ...g,
          network: g.network === from ? to : g.network,
          nets: g.nets.map((n) => (n.network === from ? { ...n, network: to } : n)),
        },
  );

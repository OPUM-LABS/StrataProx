import type { Guest } from '../model/guests.ts';
import { MAX_GUEST_VLANS, type GuestVlan, type ProjectConfig } from '../model/schema.ts';
import { wasThere } from './guestCompare.ts';
import { mainBridge } from './mainBridge.ts';
import { networkRows } from './networks.ts';
import { planNetwork } from './networkGenerator.ts';

/**
 * Further networks for VMs without SDN: a VLAN on the bridge that is there. The servers need no
 * change for it, only the switch ports have to let the VLAN through, and each guest gets its tag
 * (a port group, in VMware's words). Pure.
 */

export const guestVlans = (c: ProjectConfig): GuestVlan[] =>
  c.network.stack === 'linux' ? (c.network.guestVlans ?? []) : [];

/** How a guest names it, as the servers do: the bridge and the tag. */
export const guestVlanId = (c: ProjectConfig, vlan: number): string =>
  `${mainBridge(c)} VLAN ${vlan}`;

/** Guests in this VLAN on the main bridge. */
export const guestsIn = (c: ProjectConfig, vlan: number, guests: readonly Guest[]): Guest[] => {
  const id = guestVlanId(c, vlan);
  return guests.filter((g) => g.network === id || g.nets.some((n) => n.network === id));
};

/** VLANs guests are in, whether the design has them as a network or not. */
function usedByGuests(c: ProjectConfig, guests: readonly Guest[]): number[] {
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
    ...(c.network.oob.placement === 'none' || !c.network.oob.vlan ? [] : [c.network.oob.vlan]),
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

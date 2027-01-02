// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { containsIp } from '../lib/ipv4.ts';
import type { GuestVlan, ProjectConfig, Vnet } from '../model/schema.ts';
import { MAX_GUEST_VLANS, MAX_VNETS } from '../model/schema.ts';
import { guestVlanId } from './guestVlans.ts';
import { mainBridge } from './mainBridge.ts';
import { guestVnet, untouchedVnets } from './sdnGenerator.ts';

/**
 * The networks of the VMs go along from SDN to plain bridges and back: they are VLANs on the switches
 * either way, and what is there now counts, not what was there before. Tunnels (VXLAN, EVPN) have no
 * VLAN, so theirs stay where they are. Pure.
 */
export function withStack(c: ProjectConfig, stack: 'sdn' | 'linux'): ProjectConfig {
  const { network } = c;
  if (network.stack === stack) return c;
  if (network.sdn.zoneType !== 'vlan') return { ...c, network: { ...network, stack } };
  return stack === 'linux' ? onBridges(c) : inSdn(c);
}

/** One of the networks is the one the bridge itself stands for: the usual one, else the first. */
function onBridges(c: ProjectConfig): ProjectConfig {
  const { network } = c;
  const { sdn, addressing } = network;
  const { vm } = addressing.vlans;
  const vnets = sdn.vnets.filter((v) => v.tag <= 4094);
  const main =
    vnets.find((v) => v.id === sdn.mainVnet) ??
    vnets.find((v) => v.tag === vm.id) ??
    // Guests in the network of the servers have none of their own to take one from.
    (addressing.uses?.vm === 'management' ? undefined : vnets[0]);
  const more = vnets
    .filter((v) => v !== main)
    .map((v): GuestVlan => ({ vlan: v.tag, name: v.alias || v.id, subnet: v.subnet }));
  const beside = (network.guestVlans ?? []).filter((v) => !vnets.some((x) => x.tag === v.vlan));
  const guestVlans = [...more, ...beside].slice(0, MAX_GUEST_VLANS);
  const next = { ...network, stack: 'linux' as const, guestVlans };
  if (guestVlans.length === 0) delete (next as Partial<typeof next>).guestVlans;
  if (main) {
    // Its number says it, as long as that is the usual one.
    if (main.tag !== vm.id || sdn.mainVnet) next.sdn = { ...sdn, mainVnet: main.id };
    next.addressing = {
      ...addressing,
      vlans: { ...addressing.vlans, vm: { id: main.tag, subnet: main.subnet || vm.subnet } },
    };
  }
  return { ...c, network: next };
}

/** With this number and these addresses; a gateway of other addresses is none any more. */
function fitted(v: Vnet, tag: number, subnet: string): Vnet {
  // Without addresses there, it had none here either.
  const now = v.tag === tag && !v.subnet ? '' : subnet;
  const gateway = v.gateway && now && containsIp(now, v.gateway) ? v.gateway : '';
  return { ...v, tag, subnet: now, gateway: now === v.subnet ? v.gateway : gateway };
}

function inSdn(c: ProjectConfig): ProjectConfig {
  const { network } = c;
  const { sdn, addressing } = network;
  const { vm } = addressing.vlans;
  const old = untouchedVnets(sdn.vnets) ? [guestVnet(addressing.vlans)] : sdn.vnets;
  const main = old.find((v) => v.id === sdn.mainVnet) ?? old.find((v) => v.tag === vm.id);
  const now = network.guestVlans ?? [];
  const rest = old.filter((v) => v !== main);
  const nameOf = (o: GuestVlan) => o.name.replace(/[^\p{L}\p{N}\s()._-]/gu, ' ').trim();
  // The one with this number, else the one with this name that has another number now.
  const known = new Map<GuestVlan, Vnet>();
  for (const same of [
    (o: GuestVlan, v: Vnet) => v.tag === o.vlan,
    (o: GuestVlan, v: Vnet) => (v.alias || v.id) === nameOf(o),
  ])
    for (const o of now) {
      const v = rest.find((x) => ![...known.values()].includes(x) && same(o, x));
      if (!known.has(o) && v) known.set(o, v);
    }
  const taken = new Set([...(main ? [main.id] : []), ...[...known.values()].map((v) => v.id)]);
  const idFor = (vlan: number) => {
    const id = `vnet${vlan}`;
    if (!taken.has(id)) return id;
    // Eight characters at most.
    return ['a', 'b', 'c', 'd'].map((x) => `vn${vlan}${x}`).find((x) => !taken.has(x)) ?? id;
  };
  const vnets = [
    ...(main ? [fitted(main, vm.id ?? main.tag, vm.subnet)] : []),
    ...now.map((o): Vnet => {
      const v = known.get(o);
      const id = v?.id ?? idFor(o.vlan);
      taken.add(id);
      const alias = v && !v.alias && nameOf(o) === v.id ? '' : nameOf(o);
      const there = v ?? { id, alias, tag: o.vlan, subnet: o.subnet, gateway: '', snat: false };
      return { ...fitted(there, o.vlan, o.subnet), alias };
    }),
  ].slice(0, MAX_VNETS);
  const next = { ...network, stack: 'sdn' as const, sdn: { ...sdn, vnets } };
  // Kept in one place only, so that nothing comes back that was removed.
  delete next.guestVlans;
  return { ...c, network: next };
}

/** What a guest calls its network, by VLAN: it is another word once the stack changes. */
export function vmNetworkIds(c: ProjectConfig): Map<number, string> {
  const { stack, sdn, addressing, guestVlans } = c.network;
  if (stack === 'sdn')
    return new Map([
      ...(guestVlans ?? []).map((v) => [v.vlan, guestVlanId(c, v.vlan)] as const),
      ...(sdn.zoneType === 'vlan' ? sdn.vnets.map((v) => [v.tag, v.id] as const) : []),
    ]);
  const main = addressing.vlans.vm.id;
  return new Map([
    ...(guestVlans ?? []).map((v) => [v.vlan, guestVlanId(c, v.vlan)] as const),
    ...(main === null ? [] : [[main, mainBridge(c)] as const]),
  ]);
}

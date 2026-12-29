import type { GuestVlan, ProjectConfig, Vnet } from '../model/schema.ts';
import { MAX_GUEST_VLANS, MAX_VNETS } from '../model/schema.ts';
import { guestVlanId } from './guestVlans.ts';
import { mainBridge } from './mainBridge.ts';
import { guestVnet, untouchedVnets } from './sdnGenerator.ts';

/**
 * The networks of the VMs go along from SDN to plain bridges and back: they are VLANs on the switches
 * either way. Tunnels (VXLAN, EVPN) have no VLAN, so theirs stay where they are. Pure.
 */
export function withStack(c: ProjectConfig, stack: 'sdn' | 'linux'): ProjectConfig {
  const { network } = c;
  if (network.stack === stack) return c;
  const { sdn, addressing } = network;
  const main = addressing.vlans.vm.id;
  const old = network.guestVlans ?? [];
  if (stack === 'linux') {
    if (sdn.zoneType !== 'vlan') return { ...c, network: { ...network, stack } };
    const fresh = sdn.vnets
      .filter((v) => v.tag !== main && v.tag <= 4094 && !old.some((o) => o.vlan === v.tag))
      .map((v): GuestVlan => ({ vlan: v.tag, name: v.alias || v.id, subnet: v.subnet }));
    const guestVlans = [...old, ...fresh].slice(0, MAX_GUEST_VLANS);
    return {
      ...c,
      network: { ...network, stack, ...(guestVlans.length > 0 && { guestVlans }) },
    };
  }
  const vnets = untouchedVnets(sdn.vnets) ? [guestVnet(addressing.vlans)] : sdn.vnets;
  const ids = new Set(vnets.map((v) => v.id));
  const fresh = old
    .filter((o) => !vnets.some((v) => v.tag === o.vlan) && !ids.has(`vnet${o.vlan}`))
    .map((o): Vnet => ({
      ...{ id: `vnet${o.vlan}`, tag: o.vlan, subnet: o.subnet, gateway: '', snat: false },
      // Proxmox VE takes only these here.
      alias: o.name.replace(/[^\w\s().-]/g, ' ').trim(),
    }));
  return {
    ...c,
    network: { ...network, stack, sdn: { ...sdn, vnets: [...vnets, ...fresh].slice(0, MAX_VNETS) } }, // prettier-ignore
  };
}

/** What a guest calls its network, by VLAN: it is another word once the stack changes. */
export function vmNetworkIds(c: ProjectConfig): Map<number, string> {
  const { stack, sdn, addressing, guestVlans } = c.network;
  if (stack === 'sdn')
    return new Map(sdn.zoneType === 'vlan' ? sdn.vnets.map((v) => [v.tag, v.id]) : []);
  const main = addressing.vlans.vm.id;
  return new Map([
    ...(guestVlans ?? []).map((v) => [v.vlan, guestVlanId(c, v.vlan)] as const),
    ...(main === null ? [] : [[main, mainBridge(c)] as const]),
  ]);
}

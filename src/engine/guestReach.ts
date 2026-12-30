import type { Guest } from '../model/guests.ts';
import { configForNode } from '../model/nicNames.ts';
import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { guestNetworkIds } from './guestList.ts';
import { mainBridge } from './mainBridge.ts';
import { guestNetwork, planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { linkVlans } from './switchPortPlan.ts';

/**
 * Which network the VMs come out in, and what an edit makes of it: a bridge that loses its port, or
 * gets the port of another network, takes its VMs along without anybody touching them. Pure.
 */

interface Wire {
  /** null = nothing leaves the server, or it ends at the switch. */
  vlan: number | 'native' | 'zone' | null;
  /** The network of the servers that is in the same place, untagged. */
  with: TrafficRole | null;
}

/** Where a network of the VMs comes out on one server; null = the design does not have it. */
function wireOf(c: ProjectConfig, plan: NetworkPlan, id: string): Wire | null {
  const { stack, sdn } = c.network;
  const main = mainBridge(c);
  const vnet = stack === 'sdn' ? sdn.vnets.find((v) => v.id === id) : undefined;
  if (vnet && sdn.zoneType !== 'vlan') return { vlan: 'zone', with: null };
  const [, on, number] = /^(\S+) VLAN (\d+)$/.exec(id) ?? [];
  const bridge = vnet ? main : (on ?? id);
  if (!plan.bridges.some((b) => b.name === bridge)) return null;
  const link = plan.links.find((l) => l.bridge === bridge);
  if (!link) return { vlan: null, with: null };
  const { untagged, tagged } = linkVlans(c, plan, link);
  // Without SDN the main bridge stands for the first network of the VMs.
  const first = id === main && stack === 'linux' && plan.bridges[0]?.vlanAware ? guestNetwork(c).id : null; // prettier-ignore
  const tag = vnet?.tag ?? (number ? Number(number) : first);
  if (tag !== null && tag !== untagged)
    return { vlan: tagged.includes(tag) ? tag : null, with: null };
  const own = plan.assignments.find(
    (a) => a.link === link.name && a.role !== 'vm' && a.vlan === null && !a.sharesAddressWith,
  );
  // The VMs were put into the network of the servers, whatever port that one is on.
  const chosen = first === null && id === main && stack === 'linux' && c.network.addressing.uses?.vm === 'management'; // prettier-ignore
  return { vlan: untagged, with: chosen ? 'management' : (own?.role ?? null) };
}

export interface MovedGuest {
  guest: Guest;
  /** The network it is in, as the guest calls it. */
  id: string;
  /** null = it reaches nothing any more, else the network of the servers it comes out in. */
  into: TrafficRole | null;
}

/** VMs that lose their network, or come out in one of the servers, once `after` is built. */
export function movedGuests(
  before: ProjectConfig,
  after: ProjectConfig,
  guests: readonly Guest[],
): MovedGuest[] {
  // From bridges to SDN and back every VM gets another network, and the plan says how.
  if (guests.length === 0 || before.network.stack !== after.network.stack) return [];
  const [was, is] = [planNetwork(before), planNetwork(after)];
  const nodes = allNodes(after).map((n) => n.index);
  const servers = allNodes(before).filter((n) => nodes.includes(n.index));
  const seen = new Map<string, TrafficRole | null | undefined>();
  const whereTo = (id: string): TrafficRole | null | undefined => {
    let into: TrafficRole | undefined;
    for (const { index } of servers) {
      const at = (c: ProjectConfig, base: NetworkPlan) =>
        wireOf(configForNode(c, index), planForNode(c, index, base), id);
      const old = at(before, was);
      if (!old || old.vlan === null) continue;
      const now = at(after, is);
      if (!now || now.vlan === null) return null;
      if (now.with && now.with !== old.with) into = now.with;
    }
    return into;
  };
  return guests.flatMap((guest) =>
    guest.draft
      ? []
      : guestNetworkIds(guest).flatMap((id) => {
          if (!seen.has(id)) seen.set(id, whereTo(id));
          const into = seen.get(id);
          return into === undefined ? [] : [{ guest, id, into }];
        }),
  );
}

export const guestCalled = (g: Guest): string => g.name || String(g.id);

/** Their names, each once. */
export const namesOf = (list: readonly MovedGuest[]): string =>
  [...new Set(list.map((m) => guestCalled(m.guest)))].join(', ');

/** VMs that are in another network of the design now, by where they were and where they go. */
export function guestsSwitched(
  before: readonly Guest[],
  now: readonly Guest[],
): { from: string; to: string; guests: Guest[] }[] {
  const out = new Map<string, { from: string; to: string; guests: Guest[] }>();
  const nets = (g: Guest) => [g.network, ...g.nets.map((n) => n.network)];
  for (const g of now) {
    const old = before.find((b) => b.id === g.id);
    if (!old || !(g.seen ?? g.adopted)) continue;
    const [was, is] = [nets(old), nets(g)];
    is.forEach((to, i) => {
      const from = was[i];
      if (!from || !to || from === to) return;
      const key = `${from}|${to}`;
      const known = out.get(key) ?? { from, to, guests: [] };
      if (!known.guests.includes(g)) known.guests.push(g);
      out.set(key, known);
    });
  }
  return [...out.values()];
}

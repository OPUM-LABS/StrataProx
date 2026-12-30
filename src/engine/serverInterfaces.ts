import type { ProjectConfig, TrafficRole } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { interfacesRead } from './perServer.ts';

/**
 * Which interface of the servers has their address in a network, and what it is there: the bridge
 * itself, a VLAN on it, a bond or a port. As read where all servers agree, else as planned. Pure.
 */

export type InterfaceKind = 'bridge' | 'vlan' | 'bond' | 'port';
export interface ServerInterface {
  /** Of each server, each once. */
  names: string[];
  /** null = something else, such as the cables between the servers. */
  kind: InterfaceKind | null;
}

const KINDS: Record<string, InterfaceKind> = {
  ...({ bridge: 'bridge', vlan: 'vlan', bond: 'bond', nic: 'port' } as const),
};

export function serverInterfaces(
  config: ProjectConfig,
  base: NetworkPlan,
  servers: Record<string, ServerFacts>,
): Map<TrafficRole, ServerInterface> {
  const read = interfacesRead(config, base, servers);
  const facts = Object.values(currentReads(servers));
  const plans = allNodes(config).map((n) => planForNode(config, n.index, base));
  const planned = (name: string): InterfaceKind | null => {
    if (plans.some((p) => p.bridges.some((b) => b.name === name))) return 'bridge';
    if (/\.\d+$/.test(name)) return 'vlan';
    const link = plans.flatMap((p) => p.links).find((l) => l.name === name);
    return link ? (link.kind === 'bond' ? 'bond' : 'port') : null;
  };
  const out = new Map<TrafficRole, ServerInterface>();
  for (const { role, hostAddressed, sharesAddressWith } of base.assignments) {
    if (!hostAddressed || sharesAddressWith || out.has(role)) continue;
    const there = read.get(role);
    const names = there
      ? [there]
      : [...new Set(plans.flatMap((p) => p.assignments.find((a) => a.role === role)?.iface ?? []))];
    // One that was read can have any name: `lan99` is a VLAN as well.
    const said = there && facts.flatMap((f) => f.live.ifaces.find((i) => i.name === there)?.kind ?? [])[0]; // prettier-ignore
    out.set(role, { names, kind: (said && KINDS[said]) || planned(names[0] ?? '') });
  }
  return out;
}

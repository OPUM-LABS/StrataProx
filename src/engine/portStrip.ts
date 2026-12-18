import type { NicSpeed, ProjectConfig } from '../model/schema.ts';
import { planForNode, planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { linkTraffic, type Traffic } from './topology.ts';

/**
 * The port strip of the health sidebar (PLAN.md v1.11 item 6): one row per server, one block
 * per NIC port, sized by speed and coloured by the traffic its link carries. Built from the
 * same network plan as the live topology, so both always agree. Pure.
 */

export interface StripPort {
  /** Interface name on this server (the user's name, else `nicN`). */
  name: string;
  speed: NicSpeed;
  gbps: number;
  /** Traffic the port carries; empty = not used. */
  traffic: Traffic[];
  /** Bond or NIC carrying it, or `mesh`; null when unused. */
  link: string | null;
  /** Block width in px: grows with the logarithm of the speed (1G 10px … 100G 50px). */
  width: number;
}

export interface StripRow {
  node: number;
  hostname: string;
  ports: StripPort[];
}

export const portWidth = (gbps: number): number =>
  Math.round(10 + 6 * Math.log2(Math.max(gbps, 1)));

function portsOf(plan: NetworkPlan, cephPublic: boolean): StripPort[] {
  return plan.nics.map((nic) => {
    const base = { name: nic.name, speed: nic.speed, gbps: nic.gbps, width: portWidth(nic.gbps) };
    if (plan.mesh?.ports.includes(nic.name))
      return {
        ...base,
        traffic: [plan.mesh.role === 'cephPublic' ? 'ceph' : 'storage'],
        link: 'mesh',
      };
    const link = plan.links.find((l) => l.members.some((m) => m.slot === nic.slot));
    if (!link || link.purposes.includes('unused')) return { ...base, traffic: [], link: null };
    return { ...base, traffic: linkTraffic(link, plan, cephPublic), link: link.name };
  });
}

export function portStrip(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
): StripRow[] {
  const cephPublic = config.storage.primary === 'ceph';
  return allNodes(config).map((n) => ({
    node: n.index,
    hostname: n.hostname,
    ports: portsOf(planForNode(config, n.index, plan), cephPublic),
  }));
}

import type { Locale } from '../i18n/types.ts';
import { describeNics } from '../model/derive.ts';
import { configForNode, nodesWithOwnPorts } from '../model/nicNames.ts';
import type { PlanStorage } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * Servers that differ (PLAN.md v1.35): an imported cluster keeps the ports and the hardware
 * each server really has. These helpers word what was one value for all of them. Pure.
 */

/** One text when it is the same for every server, else `… (pve1, pve2); … (pve3)`. */
export function byServer(config: ProjectConfig, textOf: (node: number) => string): string {
  const groups = new Map<string, string[]>();
  for (const n of allNodes(config)) {
    const text = textOf(n.index);
    groups.set(text, [...(groups.get(text) ?? []), n.hostname]);
  }
  return groups.size === 1
    ? [...groups.keys()][0]!
    : [...groups].map(([text, hosts]) => `${text} (${hosts.join(', ')})`).join('; ');
}

/** The network ports, e.g. `2× 10 GbE + 2× 1 GbE`, by server where they differ. */
export const nicsByServer = (config: ProjectConfig, locale: Locale = 'en'): string =>
  byServer(config, (node) => describeNics(configForNode(config, node), locale));

/** The names of the servers a storage is limited to, or null when all have it. */
export const storageHosts = (
  config: ProjectConfig,
  p: Pick<PlanStorage, 'nodes'>,
): string | null =>
  p.nodes
    ? allNodes(config)
        .filter((n) => p.nodes!.includes(n.index))
        .map((n) => n.hostname)
        .join(', ')
    : null;

export interface PortGroup {
  /** Servers with these ports; '' = all of them. */
  hosts: string;
  plan: NetworkPlan;
}

/** The network plan of the servers, once for those that share one and once for each other. */
export function portGroups(config: ProjectConfig, plan: NetworkPlan): PortGroup[] {
  const own = new Set(nodesWithOwnPorts(config));
  if (own.size === 0) return [{ hosts: '', plan }];
  const nodes = allNodes(config);
  const shared = nodes.filter((n) => !own.has(n.index));
  return [
    ...(shared.length ? [{ hosts: shared.map((n) => n.hostname).join(', '), plan }] : []),
    ...nodes
      .filter((n) => own.has(n.index))
      .map((n) => ({ hosts: n.hostname, plan: planForNode(config, n.index, plan) })),
  ];
}

/** Heading of a group's table: the title, with the servers when they differ. */
export const groupTitle = (title: string, g: PortGroup): string =>
  g.hosts ? `${title}: ${g.hosts}` : title;

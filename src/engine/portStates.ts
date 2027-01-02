// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import { isWithoutCable } from '../model/noCable.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';

/** Whether each port of the servers has a link, as the last read found it. Pure. */

export type PortState =
  | 'up'
  | 'down'
  /** Without a link, and somebody said that it is to be so. */
  | 'noCable'
  | 'unread';

export interface PortLook {
  node: number;
  host: string;
  /** Ports without a link that carry something, those of one link together. */
  refs: string[];
  names: string[];
}

export interface PortStates {
  /** By `portKey`; a free port is there only when it has a link. */
  states: ReadonlyMap<string, PortState>;
  looks: PortLook[];
}

export const portKey = (node: number, ref: string): string => `${node}/${ref}`;

/** null = no server was read. */
export function portStates(
  config: ProjectConfig,
  base: NetworkPlan,
  servers: Record<string, ServerFacts>,
): PortStates | null {
  const reads = currentReads(servers);
  const nodes = allNodes(config);
  if (!nodes.some((n) => reads[String(n.index)])) return null;
  const states = new Map<string, PortState>();
  const looks: PortLook[] = [];
  for (const { index: node, hostname: host } of nodes) {
    const facts = reads[String(node)];
    const plan = planForNode(config, node, base);
    const stateOf = (ref: string, name: string): PortState => {
      const iface = facts?.live.ifaces.find((i) => i.name === name);
      if (!iface) return 'unread';
      if (iface.up) return 'up';
      return isWithoutCable(config, node, ref) ? 'noCable' : 'down';
    };
    const mesh = plan.nics.filter((n) => plan.mesh?.ports.includes(n.name));
    for (const { members, free } of [
      ...plan.links.map((l) => ({ members: l.members, free: l.purposes.includes('unused') })),
      { members: mesh, free: false },
    ]) {
      const down = members.filter((m) => {
        const state = stateOf(m.ref, m.name);
        // Nobody misses a link where nothing runs.
        if (!free || state === 'up') states.set(portKey(node, m.ref), state);
        return !free && state === 'down';
      });
      if (down.length > 0)
        looks.push({ node, host, refs: down.map((m) => m.ref), names: down.map((m) => m.name) });
    }
  }
  return { states, looks };
}

/** What several servers that share a picture have at one port: the worst, and which of them. */
export function stateOfAll(
  states: ReadonlyMap<string, PortState>,
  nodes: readonly { index: number; hostname: string }[],
  ref: string,
  locale: Locale = 'en',
): { state: PortState; hosts: string } | null {
  const all = nodes.flatMap((n) => {
    const state = states.get(portKey(n.index, ref));
    return state ? [{ state, host: n.hostname }] : [];
  });
  const state = (['down', 'noCable', 'unread', 'up'] as const).find((s) => all.some((x) => x.state === s)); // prettier-ignore
  if (!state) return null;
  const mine = all.filter((x) => x.state === state);
  const list = new Intl.ListFormat(locale, { type: 'unit' }).format(mine.map((x) => x.host));
  return { state, hosts: mine.length === nodes.length ? '' : list };
}

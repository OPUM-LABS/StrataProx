// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { DEFAULT_BRIDGE, BridgeNameSchema } from '../model/schema.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { Guest } from '../model/guests.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { planForNode, planNetwork } from './networkGenerator.ts';

/**
 * The bridge that carries the guests: `vmbr0` as the installer calls it, or as it is called on a
 * cluster that was built without StrataProx. Pure.
 */
export const mainBridge = (config: ProjectConfig): string =>
  config.network.bridge ?? DEFAULT_BRIDGE;

/** The design with this bridge; the usual name is not written down. */
export function withBridge(config: ProjectConfig, name: string): ProjectConfig {
  const network = { ...config.network, bridge: name };
  if (name === DEFAULT_BRIDGE) Reflect.deleteProperty(network, 'bridge');
  return { ...config, network };
}

/** What the bridge on the planned ports is called on a server; null = there is none, or no telling. */
export function bridgeOnServer(
  config: ProjectConfig,
  node: number,
  facts: ServerFacts,
): string | null {
  const plan = planForNode(config, node, planNetwork(config));
  const link = plan.links.find((l) => l.name === plan.bridges[0]?.port);
  const ifaces = facts.live?.ifaces ?? [];
  const by = new Map(ifaces.map((i) => [i.name, i]));
  const bridgeOf = (port: string) => {
    let at = by.get(port);
    for (let depth = 0; at?.master && depth < 4; depth++) {
      at = by.get(at.master);
      if (at?.kind === 'bridge') return at.name;
    }
    return null;
  };
  const found = (link?.members ?? []).map((m) => bridgeOf(m.name)).find((b) => b !== null);
  return found && BridgeNameSchema.safeParse(found).success ? found : null;
}

/**
 * The guests once the bridge has another name in the design. With SDN on a running cluster they
 * name the bridges of the servers, not the one of the design, so they stay.
 */
export function guestsOnBridge(guests: Guest[], before: ProjectConfig, after: ProjectConfig) {
  const [was, is] = [mainBridge(before), mainBridge(after)];
  if (was === is || (before.network.stack === 'sdn' && before.meta.running)) return guests;
  const moved = (id: string) =>
    id === was ? is : id.startsWith(`${was} VLAN `) ? `${is}${id.slice(was.length)}` : id;
  return guests.map((g) => ({
    ...g,
    network: moved(g.network),
    nets: g.nets.map((n) => ({ ...n, network: moved(n.network) })),
  }));
}

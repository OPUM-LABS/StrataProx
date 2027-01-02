// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { allNodes } from './networkRenderer.ts';
import type { NicGroup, NicSpeed, ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { nicSpeed } from './inventory.ts';

/** The answers to “the servers that run have …: is the new one to have the same?”. Pure. */
const withGroups = (c: ProjectConfig, node: number, nicGroups: NicGroup[]): ProjectConfig => ({
  ...c,
  network: {
    ...c.network,
    nodePorts: {
      ...c.network.nodePorts,
      ...Object.fromEntries(
        newFrom(c, node).map((n) => [n, { nicGroups: structuredClone(nicGroups) }]),
      ),
    },
  },
});
/** The question is about the first new server, and the answer for all that come with it (round 32). */
const newFrom = (c: ProjectConfig, node: number): string[] =>
  allNodes(c).map((n) => String(n.index)).filter((k) => Number(k) === node || (Number(k) > node && !c.network.nodePorts?.[k])); // prettier-ignore

/** With the ports the others really have. */
export function withPortsAsRead(
  c: ProjectConfig,
  node: number,
  servers: Record<string, ServerFacts>,
): ProjectConfig {
  const [first] = Object.values(currentReads(servers));
  const count = new Map<NicSpeed, number>();
  for (const n of first?.nics ?? []) {
    const speed = nicSpeed(n);
    if (speed) count.set(speed, (count.get(speed) ?? 0) + 1);
  }
  return count.size === 0 ? c : withGroups(c, node, [...count].map(([speed, n]) => ({ count: n, speed }))); // prettier-ignore
}

/** With those of the design, whatever the others have. */
export const withPortsAsPlanned = (c: ProjectConfig, node: number): ProjectConfig =>
  withGroups(c, node, structuredClone(c.network.nicGroups));

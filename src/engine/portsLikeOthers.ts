import type { NicGroup, NicSpeed, ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { nicSpeed } from './inventory.ts';

/** The answers to “the servers that run have …: is the new one to have the same?”. Pure. */
const withGroups = (c: ProjectConfig, node: number, nicGroups: NicGroup[]): ProjectConfig => ({
  ...c,
  network: {
    ...c.network,
    nodePorts: { ...c.network.nodePorts, [String(node)]: { nicGroups } },
  },
});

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

import { planStorages } from '../model/extraStorage.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { allNodes } from './networkRenderer.ts';
import type { NetworkPlan } from './networkGenerator.ts';

/**
 * What the design has and no server that was read: bridges of the VMs, and storages. The design of
 * a cluster that runs is shown as how it runs, so it has to be said where that is not so. Pure.
 */
export function notThere(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
): { bridges: ReadonlySet<string>; storages: ReadonlySet<string> } {
  const reads = Object.values(currentReads(servers));
  const none = { bridges: new Set<string>(), storages: new Set<string>() };
  if (reads.length < allNodes(config).length || reads.length === 0) return none;
  const ifaces = new Set(reads.flatMap((f) => f.live.ifaces.map((i) => i.name)));
  // Whatever one of them knows of a storage, in whichever part of the read.
  const known = new Set(
    reads.flatMap((f) => [
      ...f.storages.map((s) => s.id),
      ...(f.live.storageStatus ?? []).map((s) => s.id),
      ...(f.diskUse ?? []).flatMap((u) => u.storages),
      ...(f.stored ?? []).map((s) => s.storage),
    ]),
  );
  return {
    bridges: ifaces.size === 0 ? none.bridges : new Set(plan.bridges.map((b) => b.name).filter((n) => !ifaces.has(n))), // prettier-ignore
    storages: known.size === 0 ? none.storages : new Set(planStorages(config).filter((p) => p.kind !== 'ceph').map((p) => p.id).filter((id) => !known.has(id))), // prettier-ignore
  };
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { usesPbs } from '../model/backupTargets.ts';
import { planStorages, storageNodes } from '../model/extraStorage.ts';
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
): { bridges: ReadonlySet<string>; storages: ReadonlySet<string>; backupServer: boolean } {
  const reads = Object.values(currentReads(servers));
  const none = { bridges: new Set<string>(), storages: new Set<string>(), backupServer: false };
  if (reads.length === 0) return none;
  // One that belongs to the cluster and was not read may be the one that has it; a new server that
  // nobody has read yet changes nothing of what the others say.
  const members = new Set(reads.flatMap((f) => f.cluster?.nodes ?? []));
  const unread = allNodes(config).filter((n) => !currentReads(servers)[String(n.index)]);
  if (unread.some((n) => members.size === 0 || members.has(n.hostname))) return none;
  const left = new Set(unread.map((n) => n.index));
  /** It is meant for servers of which none was read. */
  const onlyUnread = (on: readonly number[]) => on.length > 0 && on.every((n) => left.has(n));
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
  /** Planned, and no server has a storage for it, in whichever part of the read. */
  const backupServer =
    usesPbs(config) &&
    known.size > 0 &&
    !reads.some(
      (f) =>
        f.storages.some((s) => s.type === 'pbs') ||
        f.live.storageStatus?.some((s) => s.type === 'pbs') ||
        f.stored?.some((s) => s.type === 'pbs'),
    );
  return {
    backupServer,
    bridges: ifaces.size === 0 ? none.bridges : new Set(plan.bridges.map((b) => b.name).filter((n) => !ifaces.has(n))), // prettier-ignore
    storages: known.size === 0 ? none.storages : new Set(planStorages(config).filter((p) => p.kind !== 'ceph' && !onlyUnread(storageNodes(config, p))).map((p) => p.id).filter((id) => !known.has(id))), // prettier-ignore
  };
}

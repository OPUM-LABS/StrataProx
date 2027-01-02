// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { BackupServerFacts } from '../model/backupFacts.ts';
import { isMetro } from '../model/derive.ts';
import { planStorages } from '../model/extraStorage.ts';
import { namedNics } from '../model/nicNames.ts';
import { isWithoutCable } from '../model/noCable.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { ownDatastore } from './backupServerView.ts';
import { openQuestions } from './confirm.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { isBeside, placeName, realUses } from './realStorage.ts';
import { cephFill, shareOf, storageFills } from './storageFill.ts';
import { switchCabling, uplinksOf } from './switchFailure.ts';
import { poolId, type LightState, type Looks, type PoolLook } from './topologyFront.ts';
import type { LiveState } from './topologySigns.ts';

/** The pools and folders of every server that Proxmox VE knows nothing of. */
export const poolsOf = (config: ProjectConfig, servers: Record<string, ServerFacts>): PoolLook[] =>
  allNodes(config).flatMap(({ index: node }) =>
    (realUses(servers, node) ?? []).filter(isBeside).map((u) => ({
      ...{ id: poolId(node, placeName(u)), node, name: placeName(u) },
      ...{ kind: u.kind, layout: u.layout, set: u.set },
      share: shareOf(u),
    })),
  );

/**
 * The lights and fill levels of the drawing, from the last read of the servers. A device nothing
 * was read about has no light: a guess would look like a fact. Pure.
 */
export function liveLooks(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  live: LiveState | null,
  backupServer?: BackupServerFacts,
): Looks | undefined {
  if (!live) return undefined;
  const reads = currentReads(servers);
  const facts = Object.values(reads);
  const lights: Record<string, LightState> = {};
  const fills: Record<string, number> = {};
  const disks: Record<number, number> = {};

  // ---- Servers, and what is plugged into which switch
  const cabled = !openQuestions(config).includes('switches');
  /** Of each switch: the servers with a port that is up there, and those with one at all. */
  const seen = new Map<number, { up: Set<number>; all: Set<number> }>();
  for (const { index: node, hostname } of allNodes(config)) {
    const own = reads[String(node)];
    const mine = live.signs.filter((s) => 'node' in s.place && s.place.node === node);
    const down = mine.some((s) => s.place.on === 'server');
    lights[`server-${node}`] = down
      ? 'down'
      : live.unread.includes(own?.host || hostname)
        ? 'unread'
        : mine.length > 0
          ? 'partly'
          : 'up';
    if (!own) continue;
    disks[node] = own.disks.filter((x) => x.transport !== 'usb' && x.sizeBytes > 0).length;
    if (!cabled || down) continue;
    const mineToo = planForNode(config, node, plan);
    const cabling = switchCabling(config, mineToo, node);
    const names = namedNics(config, node);
    for (const link of uplinksOf(mineToo))
      link.members.forEach((m, i) => {
        const at = cabling[link.name]?.[i];
        const name = names.find((n) => n.slot === m.slot)?.name ?? m.name;
        const port = own.live.ifaces.find((x) => x.name === name);
        if (at === undefined || !port) return;
        if (!port.up && isWithoutCable(config, node, m.ref)) return;
        const sw = seen.get(at) ?? { up: new Set(), all: new Set() };
        sw.all.add(node);
        if (port.up) sw.up.add(node);
        seen.set(at, sw);
      });
  }
  for (const [index, { up, all }] of seen)
    if (up.size > 0) lights[`switch${index}`] = 'up';
    // With one server alone it may as well be its cable.
    else if (all.size > 1) lights[`switch${index}`] = 'down';

  // ---- Storages
  const shares = storageFills(servers);
  for (const p of planStorages(config)) {
    if (p.kind === 'ceph') {
      const fill = cephFill(servers);
      if (fill) fills.ceph = fill.share;
      const health = facts.flatMap((f) => f.live.cephHealth ?? []);
      const says = (word: string) => health.some((h) => h.includes(word));
      if (health.length > 0) lights.ceph = says('ERR') ? 'down' : says('WARN') ? 'partly' : 'up';
      continue;
    }
    if (p.kind !== 'shared-file' && p.kind !== 'shared-block') continue;
    const id = p.main ? 'shared-storage' : `extra-${p.index}`;
    const fill = shares.find((s) => s.id === p.id && s.host === '');
    if (fill) fills[id] = fill.share;
    // Which of two mirrored arrays it is, no server tells.
    if (p.main && isMetro(config.storage)) continue;
    const told = facts.flatMap((f) => (f.live.storageStatus ?? []).filter((s) => s.id === p.id));
    const active = told.filter((s) => s.active).length;
    if (told.length > 0)
      lights[id] = active === told.length ? 'up' : active > 0 ? 'partly' : 'down';
  }

  // ---- Pools and folders beside Proxmox VE, under the server they are in
  const pools = poolsOf(config, servers);
  for (const p of pools) {
    const pool = reads[String(p.node)]?.zfs?.find((z) => p.kind === 'zfs' && z.name === p.name);
    if (pool) lights[p.id] = pool.well ? 'up' : 'partly';
  }

  // ---- The backup server
  if (backupServer) {
    const store = ownDatastore(config, backupServer);
    if (store && !store.failed && store.totalBytes > 0)
      fills.pbs = store.usedBytes / store.totalBytes;
    lights.pbs = backupServer.datastores.some((x) => x.failed) ? 'partly' : 'up';
  }
  return { lights, fills, disks, pools };
}

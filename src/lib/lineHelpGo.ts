// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { HelpId } from '../engine/lineHelp.ts';
import type { Part } from './places.ts';
import { allNodes } from '../engine/networkRenderer.ts';
import type { CheckLine } from '../engine/verifyServers.ts';
import type { Change, ProjectConfig } from '../model/schema.ts';
import type { Route } from './routes.ts';

/** Where a red line leads: to a part of Operation, or to a page. Nothing where only a server helps. */
export const LINE_GO: Partial<Record<HelpId, { part: Part } | { route: Route; at?: string }>> = {
  offline: { route: { view: 'trouble' } },
  offlineOut: { route: { view: 'change' } },
  guestGone: { route: { view: 'change' } },
  guestsGone: { route: { view: 'guests' } },
  serviceOff: { route: { view: 'trouble' } },
  notQuorate: { route: { view: 'trouble' } },
  storageOff: { route: { view: 'trouble' } },
  ceph: { route: { view: 'ceph' } },
  osdsMissing: { route: { view: 'ceph' } },
  noout: { route: { view: 'updates' } },
  cephFullNow: { route: { view: 'ceph' } },
  cephFull: { route: { view: 'ceph' } },
  cephTight: { route: { view: 'ceph' } },
  osdSlow: { route: { view: 'ceph' } },
  zfs: { route: { view: 'change' }, at: '[data-change-card="pool-disk"]' },
  moveLate: { route: { view: 'moves' } },
  uncovered: { part: 'guest-backups' },
  backupFailed: { part: 'guest-backups' },
  storedNone: { part: 'guest-backups' },
  storedOld: { part: 'guest-backups' },
  storedNowhere: { part: 'guest-backups' },
  storedDamaged: { part: 'guest-backups' },
  storeGone: { part: 'backup-server' },
  storeFull: { part: 'backup-server' },
  jobSync: { part: 'backup-server' },
  jobVerify: { part: 'backup-server' },
  jobPrune: { part: 'backup-server' },
  jobGc: { part: 'backup-server' },
  noGc: { part: 'backup-server' },
  noVerify: { part: 'backup-server' },
  testCopy: { route: { view: 'restore-test' } },
  attacked: { route: { view: 'security' } },
  oldKey: { part: 'connected-servers' },
};

/** The same for one line: a server that is named opens with it, or its repair if that has begun. */
export function lineGo(
  line: CheckLine,
  config: ProjectConfig,
  change: Change | undefined,
): (typeof LINE_GO)[HelpId] {
  const go = line.help && LINE_GO[line.help];
  // The pool it names, on its server: never the first one of a list (round 32).
  if (line.help === 'zfs' && line.host && line.pools?.length) {
    const at = allNodes(config).find((n) => n.hostname === line.host)?.index;
    if (!at) return go;
    const system = line.pools.includes('rpool');
    const repair = system ? { kind: 'boot-disk' as const, node: at } : { kind: 'pool-disk' as const, node: at, pool: line.pools[0]! }; // prettier-ignore
    const r = change?.repair;
    if (r?.node === at && r.kind === repair.kind && (system || r.pool === repair.pool)) return { route: { view: 'change' } }; // prettier-ignore
    return { route: { view: 'change', repair }, at: `[data-change-card="${repair.kind}"]` };
  }
  if (line.help !== 'offline' || !line.host) return go;
  const node = allNodes(config).find((n) => n.hostname === line.host)?.index;
  if (!node) return go;
  const { repair } = change ?? {};
  return {
    route:
      repair?.kind === 'server' && repair.node === node
        ? { view: 'change' }
        : { view: 'trouble', node },
  };
}

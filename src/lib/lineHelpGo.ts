import type { HelpId } from '../engine/lineHelp.ts';
import type { Part } from './places.ts';
import type { Route } from './routes.ts';

/** Where a red line leads: to a part of Operation, or to a page. Nothing where only a server helps. */
export const LINE_GO: Partial<Record<HelpId, { part: Part } | { route: Route; at?: string }>> = {
  offline: { route: { view: 'trouble' } },
  serviceOff: { route: { view: 'trouble' } },
  notQuorate: { route: { view: 'trouble' } },
  storageOff: { route: { view: 'trouble' } },
  ceph: { route: { view: 'change' } },
  noout: { route: { view: 'updates' } },
  cephFullNow: { route: { view: 'ceph' } },
  cephFull: { route: { view: 'ceph' } },
  cephTight: { route: { view: 'ceph' } },
  osdSlow: { route: { view: 'ceph' } },
  zfs: { route: { view: 'change' }, at: '[data-change-card="pool-disk"]' },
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
  attacked: { route: { view: 'security' } },
  oldKey: { part: 'connected-servers' },
};

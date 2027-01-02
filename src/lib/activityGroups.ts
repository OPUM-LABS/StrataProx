// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ActivityItem } from './serviceTypes.ts';
import type { Route } from './routes.ts';

/** What of it belongs to the open project, and where each thing is on its pages. Pure. */

export interface ActivityGroups {
  waiting: ActivityItem[];
  running: ActivityItem[];
  finished: ActivityItem[];
  /** Of other projects, only what goes on. */
  others: ActivityItem[];
}

export function groupActivity(
  items: readonly ActivityItem[],
  /** Its ID, and the connections it uses; null = no project is open. */
  project: { id: string; connections: ReadonlySet<string> } | null,
  /** What somebody has put away; only what has ended can be. */
  hidden: ReadonlySet<string> = new Set(),
  /** The connection through the server that is out for maintenance: that it is silent is no news. */
  away = '',
): ActivityGroups {
  // Neither: it is StrataProx's own, such as an ISO, or a server that is only being connected.
  const mine = (i: ActivityItem) =>
    i.project !== undefined
      ? i.project === project?.id
      : i.server === undefined || !!project?.connections.has(i.server);
  const own = items.filter(mine).filter((i) => {
    // Each try to read adds one: only how the last one went is of use to anybody.
    if (i.kind !== 'read' || i.end === undefined) return true;
    const later = items.some((x) => x.kind === 'read' && x.server === i.server && (x.end ?? '') > (i.end ?? '')); // prettier-ignore
    return !later && (i.state !== 'failed' || i.server !== away);
  });
  return {
    waiting: own.filter((i) => i.state === 'waiting'),
    running: own.filter((i) => i.state === 'running'),
    finished: own.filter((i) => i.end !== undefined && !hidden.has(i.id)),
    others: items.filter((i) => !mine(i) && i.end === undefined),
  };
}

/** The part of StrataProx it comes from, by the name of its page. */
export function areaOf({
  kind,
}: ActivityItem): 'connections' | 'security' | 'deployment' | 'guests' | 'operation' | 'backup' {
  switch (kind) {
    case 'read':
    case 'readOnce':
    case 'connect':
      return 'connections';
    case 'security':
      return 'security';
    case 'guest':
    case 'oldVms':
      return 'guests';
    case 'round':
      return 'operation';
    case 'backup':
    case 'backupCopy':
    case 'restore':
      return 'backup';
    case 'deploy':
    case 'machine':
    case 'install':
    case 'dhcp':
    case 'isoDownload':
    case 'isoUpload':
    case 'isoBuild':
      return 'deployment';
  }
}

export interface ActivityPlace {
  route: Route;
  /** What to go to on the page. */
  at?: string;
}
/** `runs`: the cluster is there, so its reads are about how it is and no longer about its design. */
export function placeOf(i: ActivityItem, runs: boolean): ActivityPlace | null {
  const section = (id: string) => `[data-section="${id}"]`;
  switch (i.kind) {
    case 'read':
      if (i.of === 'device') return { route: { view: 'connections' }, at: section('connected-devices') }; // prettier-ignore
      // What is wrong with it is put right there.
      if (i.state === 'failed' || i.state === 'stopped') return { route: { view: 'connections' }, at: section('connected-servers') }; // prettier-ignore
      return runs ? { route: { view: 'operation' }, at: section('op-health') } : { route: { view: 'wizard', step: 'servers' }, at: '[data-field="inventory"]' }; // prettier-ignore
    case 'security':
      return { route: { view: 'security' } };
    case 'guest':
      return { route: { view: 'guests', ...(i.guest ? { guest: i.guest } : {}) } };
    case 'round':
      return { route: { view: i.round === 'nics' ? 'nic-names' : i.round === 'updates' ? 'updates' : i.round === 'services' ? 'services' : i.round === 'guest' ? 'trouble' : i.round === 'backups' ? 'loss' : 'restore-test' } as Route, ...(i.round === 'backups' && i.state !== 'running' ? { at: section('guest-backups') } : i.does && { at: `[data-run="${i.does}"]` }) }; // prettier-ignore
    case 'install':
    case 'deploy':
      return {
        route: { view: 'output', tab: 'node' },
        at: i.question?.kind === 'unlock' ? section('deploy-locked') : `[data-guide="host ${i.name}"]`, // prettier-ignore
      };
    case 'isoDownload':
    case 'isoUpload':
    case 'isoBuild':
    case 'dhcp':
      if (i.reading)
        return { route: { view: 'wizard', step: 'servers' }, at: '[data-guide="reading"]' };
      return { route: { view: 'output', tab: 'node' }, at: section('deploy-auto') };
    case 'machine':
      return { route: { view: 'output', tab: 'node' }, at: '[data-guide="machines"]' };
    case 'oldVms':
      return { route: { view: 'moves' } };
    case 'backup':
    case 'backupCopy':
    case 'restore':
      return { route: { view: 'backups' } };
    // They end on the page they were started on.
    case 'readOnce':
    case 'connect':
      return null;
  }
}

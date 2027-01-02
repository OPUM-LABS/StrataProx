// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { allNodes } from '../engine/networkRenderer.ts';
import { moveProgress } from '../engine/moves.ts';
import { currentServer } from '../engine/updateRound.ts';
import type { ProjectData, UpdateRound } from '../model/schema.ts';
import { waitingChanges } from './pausedChange.ts';
import type { Route } from './routes.ts';

export interface OpenRound {
  kind: 'updates' | 'maintenance' | 'nicNames' | 'restore' | 'change' | 'waits' | 'moves';
  since?: string;
  /** Whose turn it is, or what it is called. */
  name: string;
  /** Something has failed and is replaced. */
  repair?: true;
  /** VMs that are off on the old platform and do not run here either. */
  halfway?: string;
  /** Nothing of it is on a server yet. */
  begun?: false;
  /** Of a change that waits: the one that comes before it. */
  after?: string;
  /** The day it waits for, and what for. */
  waits?: { until: string; what: string };
  route: Route;
}

type Rounds = Pick<
  ProjectData,
  'config' | 'updateRound' | 'nicRound' | 'restoreTests' | 'change' | 'moves'
>;

/**
 * What somebody has begun on the running cluster and not finished. A server may be empty
 * meanwhile, and Ceph told not to repair: whoever looks at the cluster has to know. Pure.
 */
export function openRounds(p: Rounds): OpenRound[] {
  const host = (round: UpdateRound) => {
    const n = currentServer(round);
    return n === null ? '' : (allNodes(p.change?.before ?? p.config)[n - 1]?.hostname ?? '');
  };
  const { updateRound, nicRound, change } = p;
  const test = p.restoreTests?.open;
  const out: OpenRound[] = [];
  if (updateRound)
    out.push({
      kind: updateRound.for ?? 'updates',
      ...{ since: updateRound.startedAt, name: host(updateRound) },
      // Under the server it is about, where it was begun.
      route: updateRound.for === 'maintenance' ? { view: 'maintenance', node: currentServer(updateRound) ?? updateRound.order[0]! } : { view: 'updates' }, // prettier-ignore
    });
  if (nicRound)
    out.push({
      ...{ kind: 'nicNames', since: nicRound.startedAt, name: host(nicRound) },
      route: { view: 'nic-names' },
    });
  if (test)
    out.push({ kind: 'restore', name: `${test.name} (${test.guest})`, ...(test.part === 'restore' && !test.there && { begun: false as const }), route: { view: 'restore-test' } }); // prettier-ignore
  // Once the first one is over, until somebody has confirmed the last.
  const { over, back, confirmed, all, halfway } = moveProgress(p.moves ?? []);
  if (over + back + halfway.length > 0 && confirmed < all)
    out.push({
      ...{ kind: 'moves', name: `${confirmed}/${all}`, route: { view: 'moves' } },
      ...(halfway.length > 0 && { halfway: halfway.join(', ') }),
    });
  if (change)
    out.push({
      ...{ kind: 'change', since: change.startedAt, name: change.name },
      ...(change.repair && { repair: true as const }),
      ...(change.waitUntil && { waits: { until: change.waitUntil, what: change.waitFor ?? '' } }),
      route: { view: 'change' },
    });
  let before = change?.name ?? '';
  for (const { change: c } of waitingChanges(change)) {
    out.push({ ...{ kind: 'waits', since: c.startedAt, name: c.name, after: before }, route: { view: 'change' } }); // prettier-ignore
    before = c.name;
  }
  return out;
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { BackupKeep, RestoreChoice, RestoreView } from './backupTypes.ts';

/** What is chosen on the page before a backup of StrataProx is restored. Pure. */

export type RestoreWay = 'merge' | 'overwrite';

/**
 * `merge`: only what is missing here. `overwrite`: what is in both becomes as it was then. Neither
 * brings back what was deleted here since, or somebody who cannot sign in here any more: that may
 * be so on purpose.
 */
export function restoreDefaults(v: RestoreView, way: RestoreWay): RestoreChoice {
  const over = way === 'overwrite';
  const changed = (state: string) => state === 'new' || (over && state === 'different');
  return {
    customers: v.customers.filter((c) => changed(c.state)).map((c) => c.id),
    projects: Object.fromEntries(
      v.projects
        .filter((p) => changed(p.state) || (over && (p.state === 'older' || p.state === 'newer')))
        .map((p) => [p.id, 'backup' as const]),
    ),
    connections: v.connections.filter((c) => c.state === 'new' || c.nights > 0).map((c) => c.id),
    people: v.fresh
      ? Object.fromEntries(
          v.people
            .filter((p) => p.state === 'new')
            .map((p) => [p.name, v.logins && p.ready ? ('login' as const) : ('invite' as const)]),
        )
      : {},
    settings: v.settings.filter((s) => changed(s.state)).map((s) => s.id),
    log: v.log > 0,
    files: v.files.count > v.files.lost,
    snippets: v.snippets > 0,
    deployments: v.deployments.map((d) => d.id),
  };
}

/** Whether something in it could be done one way or the other. */
export const hasConflicts = (v: RestoreView): boolean =>
  [...v.customers, ...v.projects, ...v.settings].some((x) =>
    ['older', 'newer', 'different'].includes(x.state),
  );

export type Counted = 'projects' | 'customers' | 'connections' | 'people' | 'settings' | 'deployments' | 'files' | 'snippets' | 'log'; // prettier-ignore

/** How much of each is chosen; what is not chosen at all is not in it. */
/** `files` and `snippets` = how many of them can be brought back. */
export function countChoice(c: RestoreChoice, files = 0, snippets = 0): [Counted, number][] {
  const all: [Counted, number][] = [
    ['projects', Object.keys(c.projects).length],
    ['customers', c.customers.length],
    ['connections', c.connections.length],
    ['people', Object.keys(c.people).length],
    ['settings', c.settings.length],
    ['deployments', c.deployments.length],
    ['files', c.files ? files : 0],
    ['snippets', c.snippets ? snippets : 0],
    ['log', c.log ? 1 : 0],
  ];
  return all.filter(([, n]) => n > 0);
}

/** So many scheduled backups there are at most: one can be the newest of its week and month too. */
export const mostKept = ({ last, weeks, months }: BackupKeep): number => last + weeks + months;

/** Without letters that are easily taken for each other; about 100 random bits. */
export function suggestPassphrase(
  random = (n: number) => crypto.getRandomValues(new Uint8Array(n)),
): string {
  // prettier-ignore
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  let out = '';
  while (out.length < 20) {
    // The last few values of a byte would make some letters more likely.
    for (const b of random(32)) if (b < 248 && out.length < 20) out += letters[b % 31];
  }
  return out.match(/.{5}/g)!.join('-');
}

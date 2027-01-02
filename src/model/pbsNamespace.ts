// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { pbsStore } from './derive.ts';
import type { ProjectConfig } from './schema.ts';

/**
 * The part of the datastore a cluster has for itself. With one, it also has a token and jobs of its
 * own on the backup server: another cluster is there already or can come later, and neither may
 * touch what belongs to the other. Without one, everything is called as it always was. Pure.
 */

type Backup = Pick<ProjectConfig, 'backup'>;

export const pbsSpace = (c: Backup): string => c.backup.pbsNamespace ?? '';

/** Of a job or a token: `a/b` is no part of a name. */
const nameOf = (space: string) => space.replaceAll('/', '-').slice(0, 24);

/** The token of the cluster, without its user. */
export const pbsTokenName = (c: Backup): string => nameOf(pbsSpace(c)) || 'cluster';
export const pbsToken = (c: Backup): string => `pve@pbs!${pbsTokenName(c)}`;
export const pbsJobId = (c: Backup, job: 'keep' | 'verify'): string =>
  [job, nameOf(pbsSpace(c))].filter(Boolean).join('-');

/** Where the rights of the cluster count. */
export const pbsPath = (c: ProjectConfig): string =>
  `/datastore/${[pbsStore(c), pbsSpace(c)].filter(Boolean).join('/')}`;

/** The namespaces to make, from the outer one in, each with its parent. */
export const pbsLevels = (c: Backup): { full: string; name: string; parent: string }[] =>
  pbsSpace(c)
    .split('/')
    .filter(Boolean)
    .map((name, i, all) => ({
      ...{ name, parent: all.slice(0, i).join('/') },
      full: all.slice(0, i + 1).join('/'),
    }));

/** On the backup server as root: the client would need a password for it. */
export const namespaceCommand = (
  c: ProjectConfig,
  { name, parent }: { name: string; parent: string },
): string =>
  `proxmox-backup-debug api create /admin/datastore/${pbsStore(c)}/namespace --name ${name}${parent ? ` --parent ${parent}` : ''}`;
export const namespaceCommands = (c: ProjectConfig): string[] =>
  pbsLevels(c).map((l) => namespaceCommand(c, l));

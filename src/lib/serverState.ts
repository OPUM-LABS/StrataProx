// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';

/** How far the servers are: not bought, there without Proxmox VE, or installed. */
export const SERVER_STATES = ['planned', 'bare', 'installed'] as const;
export type ServerState = (typeof SERVER_STATES)[number];

type Kept = {
  meta: Pick<ProjectConfig['meta'], 'mode'>;
  install: Pick<ProjectConfig['install'], 'done'>;
};

export const serverState = ({ meta, install }: Kept): ServerState =>
  meta.mode === 'new' ? 'planned' : install.done ? 'installed' : 'bare';

/** The settings that keep the answer. */
export const keptAs = (state: ServerState): Kept => ({
  meta: { mode: state === 'planned' ? 'new' : 'existing' },
  install: { done: state === 'installed' },
});

/** Those read over SSH, and not by the installer ISO before there was Proxmox VE on them. */
export const readOverSsh = (servers: Record<string, ServerFacts>): number =>
  Object.values(servers).filter((f) => !f.bare).length;

/** Whether the Servers step reads them: once Proxmox VE is there, or what was read is kept. */
export const readsServers = (config: ProjectConfig, read: number): boolean =>
  config.meta.running === true ||
  serverState(config) === 'installed' ||
  (serverState(config) === 'bare' && read > 0);

/** Proxmox VE was seen on it. */
export const isInstalled = (f: ServerFacts | undefined): boolean => f !== undefined && !f.bare;

/** On every server of the design, whatever somebody said when it began. */
export const allInstalled = (
  config: Pick<ProjectConfig, 'cluster'>,
  servers: Record<string, ServerFacts>,
): boolean => {
  const { deployment, nodeCount } = config.cluster;
  const count = deployment === 'cluster' ? nodeCount : 1;
  return Array.from({ length: count }, (_, i) => servers[String(i + 1)]).every(isInstalled);
};

import type { ProjectConfig } from '../model/schema.ts';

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

/** Whether the Servers step reads them: once Proxmox VE is there, or what was read is kept. */
export const readsServers = (config: ProjectConfig, read: number): boolean =>
  config.meta.running === true ||
  serverState(config) === 'installed' ||
  (serverState(config) === 'bare' && read > 0);

import type { ProjectConfig } from '../model/schema.ts';

/**
 * The time servers somebody entered. chrony, which Proxmox VE comes with, reads further ones from
 * this folder; the ones of Debian stay beside them and are asked when none of these answers. Pure.
 */
export const TIME_FILE = '/etc/chrony/sources.d/strataprox.sources';

export const timeServers = (config: ProjectConfig): string[] =>
  config.network.addressing.timeServers ?? [];

export const timeSources = (config: ProjectConfig): string =>
  timeServers(config)
    .map((s) => `server ${s} iburst prefer`)
    .join('\n');

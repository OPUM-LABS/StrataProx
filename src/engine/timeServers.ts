// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MAX_TIME_SERVERS, TimeServerSchema, type ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';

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

/** Those a server asks, as far as the design can hold them; a server without any says nothing. */
export const timeServersOf = (facts: ServerFacts): string[] =>
  (facts.timeServers ?? [])
    .filter((x) => TimeServerSchema.safeParse(x).success)
    .slice(0, MAX_TIME_SERVERS);

/** Bash: true when chrony is told elsewhere to ask every one of them. */
export const asksAlready = (config: ProjectConfig, root = ''): string => {
  const files = `${root}/etc/chrony/chrony.conf ${root}/etc/chrony/conf.d/*.conf`;
  return timeServers(config)
    .map(
      (x) =>
        `grep -qsE '^[[:space:]]*(server|pool|peer)[[:space:]]+${x.replaceAll('.', '\\.')}([[:space:]]|$)' ${files}`,
    )
    .join(' && ');
};

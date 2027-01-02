// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { LiveGuest, ServerFacts } from '../model/serverFacts.ts';

/** The guest that is the backup server; `sure` by its address or host name, else a guess. */
export interface BackupServerGuest {
  guest: LiveGuest;
  sure: boolean;
}

/** The backup servers' addresses in the storages of the servers read. */
export const backupServersOf = (servers: readonly ServerFacts[]): Set<string> =>
  new Set(servers.flatMap((s) => s.setup?.backupServers ?? []));

/** Looks for the backup server (`servers`: its addresses in the storages) among the guests. */
export function backupServerGuest(
  guests: readonly LiveGuest[],
  servers: ReadonlySet<string>,
): BackupServerGuest | null {
  if (servers.size === 0) return null;
  const names = new Set([...servers].map((s) => s.split('.')[0]!.toLowerCase()));
  const on = guests.filter((g) => g.running);
  const sure = on.find(
    (g) => g.check?.addresses?.some((ip) => servers.has(ip)) || names.has(g.name.toLowerCase()),
  );
  if (sure) return { guest: sure, sure: true };
  // Of a VM with DHCP only the name gives a hint.
  const guess = on.find((g) => /(^|[^a-z])(pbs|bkp|backup)([^a-z]|$)/i.test(g.name));
  return guess ? { guest: guess, sure: false } : null;
}

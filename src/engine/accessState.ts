// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { AccessFacts, KeptAccess } from '../model/accessFacts.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/** Firewall rules and permissions of a cluster from the reads of its servers. Pure. */

type Servers = Record<string, ServerFacts>;

export const EMPTY_ACCESS: AccessFacts = {
  ...{ users: [], groups: [], roles: [], acl: [], pools: [], tokens: [], realms: [] },
};

/** Null = no read tells about either. */
export function keptAccess(servers: Servers): KeptAccess | null {
  const reads = Object.values(currentReads(servers)).sort((a, b) =>
    b.collectedAt.localeCompare(a.collectedAt),
  );
  const access = reads.find((f) => f.access)?.access;
  const told = reads.filter((f) => f.firewallRules);
  if (!access && told.length === 0) return null;
  const guests = new Map<number, string>();
  // The newest read of a guest that moved counts.
  for (const f of told)
    for (const g of f.firewallRules!.guests) if (!guests.has(g.id)) guests.set(g.id, g.text);
  return {
    ...(access && { access }),
    ...(told.length > 0 && {
      rules: {
        cluster: told[0]!.firewallRules!.cluster,
        hosts: told
          .filter((f) => f.firewallRules!.host)
          .map((f) => ({ host: f.host, text: f.firewallRules!.host }))
          .sort((a, b) => a.host.localeCompare(b.host)),
        guests: [...guests].sort((a, b) => a[0] - b[0]).map(([id, text]) => ({ id, text })),
        left: [...new Set(told.flatMap((f) => f.firewallRules!.left))].sort(),
      },
    }),
  };
}

/** Lines that let something through or stop it. */
export const ruleCount = (text: string): number =>
  text.split('\n').filter((l) => /^\s*\|?\s*(IN|OUT|FORWARD|GROUP)\s/i.test(l)).length;

export interface Who {
  /** A user or a token. */
  id: string;
  on: boolean;
  until: number;
  token: boolean;
  may: { role: string; path: string; group: string }[];
}

/** What each user and token may do, also through its groups; those with the most rights first. */
export function whoMay(a: AccessFacts): Who[] {
  const groupsOf = (user: string) => a.groups.filter((g) => g.users.includes(user)).map((g) => g.id); // prettier-ignore
  const may = (id: string, groups: string[]) =>
    a.acl.flatMap((x) => {
      const group = groups.find((g) => x.who === `@${g}`);
      return x.who === id || group ? [{ role: x.role, path: x.path, group: group ?? '' }] : [];
    });
  const users = new Map(a.users.map((u) => [u.id, u]));
  const all: Who[] = [
    ...a.users.map((u) => ({
      ...{ id: u.id, on: u.on, until: u.until, token: false },
      may:
        u.id === 'root@pam'
          ? [{ role: 'Administrator', path: '/', group: '' }]
          : may(u.id, groupsOf(u.id)),
    })),
    ...a.tokens.map((t) => {
      const user = t.id.split('!')[0]!;
      const owner = users.get(user);
      return {
        ...{ id: t.id, on: owner?.on ?? true, until: 0, token: true },
        // Without rights of its own it has those of its user.
        may: t.privsep
          ? may(t.id, [])
          : user === 'root@pam'
            ? [{ role: 'Administrator', path: '/', group: '' }]
            : may(user, groupsOf(user)),
      };
    }),
  ];
  return all.sort((x, y) => Number(isAdmin(y)) - Number(isAdmin(x)) || x.id.localeCompare(y.id));
}

export const isAdmin = (w: Who): boolean =>
  w.on && w.may.some((m) => m.role === 'Administrator' && m.path === '/');

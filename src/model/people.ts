// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig, SecurityConfig } from './schema.ts';

/**
 * Who has access to Proxmox VE, and from where. `security.admins` lists the names, all with every
 * right and from the realm of the design; `security.about` keeps only where somebody differs. Pure.
 */

type Config = ProjectConfig;

/** Every right, the VMs and containers with what they need, or only looking. */
export const PERSON_ROLES = ['all', 'vms', 'look'] as const;
export type PersonRole = (typeof PERSON_ROLES)[number];

export interface Person {
  name: string;
  realm: string;
  role: PersonRole;
}

/** People with their password in Proxmox VE itself. */
export const OWN_REALM = 'pve';

/** Groups in Proxmox VE, with the roles they have for everything (`/`). */
export const GROUP_OF: Record<PersonRole, { group: string; roles: string[] }> = {
  all: { group: 'admins', roles: ['Administrator'] },
  // A disk needs room on a storage, a network card its network.
  vms: { group: 'vm-operators', roles: ['PVEVMAdmin', 'PVEDatastoreUser', 'PVESDNUser'] },
  look: { group: 'viewers', roles: ['PVEAuditor'] },
};

export const MAX_PEOPLE = 32;

const personOf = ({ realm, about }: SecurityConfig, name: string): Person => ({
  name,
  realm: about?.[name]?.realm ?? realm,
  role: about?.[name]?.role ?? 'all',
});
export const peopleOf = ({ security: s }: Pick<Config, 'security'>): Person[] =>
  s.admins.map((name) => personOf(s, name));

export const userId = (p: Pick<Person, 'name' | 'realm'>): string => `${p.name}@${p.realm}`;

/** Somebody beside root can do everything. */
export const hasAdmin = (c: Pick<Config, 'security'>): boolean =>
  peopleOf(c).some((p) => p.role === 'all');

/** The roles somebody has, in their order. */
export const rolesUsed = (people: readonly Person[]): PersonRole[] =>
  PERSON_ROLES.filter((r) => people.some((p) => p.role === r));

/** The directories people sign in with. */
export const directoriesOf = (c: Pick<Config, 'security'>): string[] => [
  ...new Set(peopleOf(c).flatMap((p) => (p.realm === OWN_REALM ? [] : [p.realm]))),
];

/** The design with exactly these people; only what differs from most is said of each. */
export function withPeople<C extends Pick<Config, 'security'>>(c: C, people: readonly Person[]): C {
  const realms = [...new Set(people.map((p) => p.realm))];
  // One source for all of them is the one of the design.
  const realm = realms.length === 1 ? realms[0]! : c.security.realm;
  const about = Object.fromEntries(
    people.flatMap((p) => {
      const own = {
        ...(p.role === 'all' ? {} : { role: p.role }),
        ...(p.realm === realm ? {} : { realm: p.realm }),
      };
      return Object.keys(own).length > 0 ? [[p.name, own]] : [];
    }),
  );
  const security = { ...c.security, admins: people.map((p) => p.name), realm };
  delete security.about;
  if (Object.keys(about).length > 0) security.about = about;
  return { ...c, security };
}

export const withPerson = (c: Config, person: Person): Config =>
  c.security.admins.length >= MAX_PEOPLE || c.security.admins.includes(person.name)
    ? c
    : withPeople(c, [...peopleOf(c), person]);

/** One of them changed; a name somebody else has is refused. */
export function withPersonAs(c: Config, name: string, patch: Partial<Person>): Config {
  if (patch.name && patch.name !== name && c.security.admins.includes(patch.name)) return c;
  return withPeople(
    c,
    peopleOf(c).map((p) => (p.name === name ? { ...p, ...patch } : p)),
  );
}

export const withoutPerson = (c: Config, name: string): Config =>
  withPeople(
    c,
    peopleOf(c).filter((p) => p.name !== name),
  );

export interface Source {
  cidr: string;
  /** What it is, `VPN`; '' = nobody said. */
  name: string;
}

/** Where the web interface and SSH may be reached from; empty = the management network. */
export const sourcesOf = ({ security: s }: Pick<Config, 'security'>): Source[] =>
  s.adminSources.map((cidr) => ({ cidr, name: s.sourceNames?.[cidr] ?? '' }));

export function withSources(c: Config, sources: readonly Source[]): Config {
  const names = Object.fromEntries(sources.flatMap((s) => (s.name ? [[s.cidr, s.name]] : [])));
  const security = { ...c.security, adminSources: [...new Set(sources.map((s) => s.cidr))] };
  delete security.sourceNames;
  if (Object.keys(names).length > 0) security.sourceNames = names;
  return { ...c, security };
}

/**
 * One more network. While the list was empty the management network counted: it stays allowed, or
 * the servers could no longer be reached from it.
 */
export function withSource(c: Config, source: Source, management: string): Config {
  const now = sourcesOf(c);
  const first = now.length === 0 && management ? [{ cidr: management, name: '' }] : now;
  return withSources(c, [...first.filter((s) => s.cidr !== source.cidr), source]);
}
/** Only the management network left is the same as no list, and then goes along with the plan. */
export function withoutSource(c: Config, cidr: string, management: string): Config {
  const left = sourcesOf(c).filter((s) => s.cidr !== cidr);
  const onlyOwn = left.length === 1 && left[0]!.cidr === management;
  return withSources(c, onlyOwn ? [] : left);
}
export const withSourceName = (c: Config, cidr: string, name: string): Config =>
  withSources(
    c,
    sourcesOf(c).map((s) => (s.cidr === cidr ? { ...s, name } : s)),
  );

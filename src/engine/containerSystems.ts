// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  CONTAINER_SYSTEMS,
  type ContainerSystem,
  type Guest,
  TEMPLATE_VOLUME,
} from '../model/guests.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/** What a new container is made of: the templates of Proxmox VE, or one on a storage. Pure. */

interface SystemInfo {
  label: string;
  /** Beginning of the template's name in `pveam available`; several versions = the newest. */
  template: string;
  /** Updates the system in the container. */
  update: string;
  /** It has an SSH server that lets root in with a key. */
  ssh: boolean;
}
const APT = { update: 'apt update && apt full-upgrade', ssh: true };
const DNF = { update: 'dnf upgrade', ssh: false };
export const SYSTEMS: Record<ContainerSystem, SystemInfo> = {
  'debian-13': { label: 'Debian 13', template: 'debian-13-standard', ...APT },
  'debian-12': { label: 'Debian 12', template: 'debian-12-standard', ...APT },
  'ubuntu-26.04': { label: 'Ubuntu 26.04 LTS', template: 'ubuntu-26.04-standard', ...APT },
  'ubuntu-24.04': { label: 'Ubuntu 24.04 LTS', template: 'ubuntu-24.04-standard', ...APT },
  alpine: { label: 'Alpine Linux', template: 'alpine-', update: 'apk -U upgrade', ssh: false },
  'almalinux-10': { label: 'AlmaLinux 10', template: 'almalinux-10-default', ...DNF },
  'rockylinux-10': { label: 'Rocky Linux 10', template: 'rockylinux-10-default', ...DNF },
  fedora: { label: 'Fedora', template: 'fedora-', ...DNF },
  opensuse: { label: 'openSUSE Leap', template: 'opensuse-', update: 'zypper up', ssh: false },
  archlinux: { label: 'Arch Linux', template: 'archlinux-base', update: 'pacman -Syu', ssh: false },
};
export const DEFAULT_SYSTEM: ContainerSystem = 'debian-13';
/** Their label names no version, so the newest one is meant. */
export const isNewest = (s: ContainerSystem): boolean => SYSTEMS[s].template.endsWith('-');

export interface TemplateChoice {
  /** `local:vztmpl/…`, as Proxmox VE names it. */
  value: string;
  /** Servers that reach it. */
  nodes: string[];
}
/** The container templates on the storages; null = no server was asked for them. */
export function templateChoices(servers: Record<string, ServerFacts>): TemplateChoice[] | null {
  const reads = Object.values(currentReads(servers)).filter((f) => f.containerTemplates);
  if (reads.length === 0) return null;
  const found = new Map<string, string[]>();
  for (const f of reads)
    for (const t of f.containerTemplates!) found.set(t, [...(found.get(t) ?? []), f.host]);
  return [...found]
    .map(([value, nodes]) => ({ value, nodes }))
    .sort((a, b) => a.value.localeCompare(b.value, 'en', { numeric: true }));
}

export interface ChosenSystem {
  /** null = a template on a storage. */
  id: ContainerSystem | null;
  /** `debian-13`, or the name of the template. */
  key: string;
  /** The template on a storage; null = the newest one is downloaded. */
  volume: string | null;
  label: string;
  /** What is known of the system in it; null = nothing. */
  info: SystemInfo | null;
}

/** The file's name without what it ends with: `debian-12-standard_12.7-1`. */
const nameOf = (volume: string) =>
  volume.split('vztmpl/')[1]!.replace(/(?:_amd64)?\.tar\.\w+$/, '');

const FAMILIES: Record<string, string> = {
  debian: 'Debian',
  devuan: 'Devuan',
  ubuntu: 'Ubuntu',
  alpine: 'Alpine Linux',
  almalinux: 'AlmaLinux',
  rockylinux: 'Rocky Linux',
  centos: 'CentOS',
  fedora: 'Fedora',
  opensuse: 'openSUSE Leap',
  archlinux: 'Arch Linux',
  gentoo: 'Gentoo',
};

export function chosenSystem(guest: Pick<Guest, 'system'>): ChosenSystem {
  const chosen = guest.system ?? DEFAULT_SYSTEM;
  if (!TEMPLATE_VOLUME.test(chosen)) {
    const id = CONTAINER_SYSTEMS.find((s) => s === chosen) ?? DEFAULT_SYSTEM;
    return { id, key: id, volume: null, label: SYSTEMS[id].label, info: SYSTEMS[id] };
  }
  const key = nameOf(chosen);
  const [, family = '', version = ''] = /^([a-z]+)-(\d+(?:\.\d+)?)?/.exec(key) ?? [];
  const known = FAMILIES[family];
  const alike = known && CONTAINER_SYSTEMS.find((s) => s.startsWith(family));
  return {
    id: null,
    key,
    volume: chosen,
    label: known ? `${known} ${version}`.trim() : key,
    info: alike ? SYSTEMS[alike] : null,
  };
}

/** Finds the newest template and downloads it; `$TEMPLATE` is its name then. */
export const downloadTemplate = (system: ContainerSystem, storage: string): string[] => [
  'pveam update',
  // The list has every template for ARM too.
  `TEMPLATE=$(pveam available --section system | awk '$2 ~ /^${SYSTEMS[system].template.replaceAll('.', '[.]')}.*_amd64[.]/ { print $2 }' | sort -V | tail -n 1)`,
  `pveam download ${storage} "$TEMPLATE"`,
];

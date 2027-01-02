// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import type { Guest } from '../model/guests.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { chosenSystem } from './containerSystems.ts';
import { templatesOf } from './deviceChoice.ts';
import { sameKind } from './guestCompare.ts';
import { chosenImage } from './guestImages.ts';
import { updatesUntil } from './systemSupport.ts';

/** Which operating system a guest has: what it says itself, else what was chosen here. Pure. */

type Servers = Record<string, ServerFacts>;

export interface GuestOs {
  /** “Debian 13”; '' = nothing is known. */
  name: string;
  /**
   * `guest`: the guest said so. `project`: chosen here. `type`: only the kind that is set in
   * Proxmox VE, which can be wrong or old.
   */
  from: 'guest' | 'project' | 'type';
  /** The last day with free security updates, 2028-06-30; null = not known. */
  until: string | null;
  /** The template a linked clone needs. */
  template: { id: number; name: string } | null;
}

/** The kinds Proxmox VE knows, named as its interface does. */
const TYPES: Record<string, string> = {
  l24: 'Linux',
  l26: 'Linux',
  win11: 'Windows 11/2022/2025',
  win10: 'Windows 10/2016/2019',
  win8: 'Windows 8/2012',
  win7: 'Windows 7/2008 R2',
  w2k8: 'Windows Vista/2008',
  wvista: 'Windows Vista/2008',
  wxp: 'Windows XP/2003',
  w2k3: 'Windows XP/2003',
  w2k: 'Windows 2000',
  solaris: 'Solaris',
  debian: 'Debian',
  devuan: 'Devuan',
  ubuntu: 'Ubuntu',
  centos: 'CentOS',
  fedora: 'Fedora',
  opensuse: 'openSUSE',
  archlinux: 'Arch Linux',
  alpine: 'Alpine Linux',
  gentoo: 'Gentoo',
  nixos: 'NixOS',
};

/** Debian calls itself “Debian GNU/Linux 13 (trixie)”; everybody says Debian 13. */
const short = (name: string) =>
  name
    .replace(/^Microsoft /, '')
    .replace(' GNU/Linux', '')
    .replace(/ v(?=\d)/, ' ')
    .replace(/ \([^)]*\)$/, '');

/** What the guest said at the last read of its server; undefined = it was off or did not answer. */
function toldBy(live: LiveGuest, servers: Servers) {
  const told = Object.values(currentReads(servers))
    .filter((f) => f.guestSystems)
    .sort(
      (a, b) =>
        // Servers without a cluster can have the same ID twice.
        Number(b.host === live.node) - Number(a.host === live.node) ||
        (Date.parse(b.collectedAt) || 0) - (Date.parse(a.collectedAt) || 0),
    );
  for (const f of told) {
    const found = f.guestSystems!.find((s) => s.id === live.id);
    if (found) return found;
    // Its own server was asked and has no answer; another one can only know an older guest.
    if (f.host === live.node && !f.cluster) return undefined;
  }
  return undefined;
}

/**
 * The guest agent is switched on and did not answer while the VM ran; null = not told, as for one
 * that is off.
 */
export function agentSilent(live: LiveGuest, servers: Servers): boolean | null {
  if (live.type !== 'vm' || !live.running || !live.check?.agent) return null;
  const asked = Object.values(currentReads(servers)).find((f) => f.host === live.node);
  return asked?.silentAgents ? asked.silentAgents.includes(live.id) : null;
}

/** By the beginning of an image or template: `debian-13`, `alpine-3.24-default_20261105`. */
function supportOf(key: string): string | null {
  const [, family = '', version = ''] = /^([a-z]+)-(\d+(?:\.\d+)?)/.exec(key) ?? [];
  const id = { rockylinux: 'rocky', opensuse: 'opensuse-leap' }[family] ?? family;
  return updatesUntil(id, version);
}

function chosenOs(guest: Guest, servers: Servers): Pick<GuestOs, 'name' | 'until'> {
  if (guest.kind === 'container') {
    const { key, label } = chosenSystem(guest);
    return { name: label, until: supportOf(key) };
  }
  if (guest.kind === 'cloud') {
    const { image, found, template } = chosenImage(guest, servers);
    return image
      ? { name: image.label, until: supportOf(image.name) }
      : { name: found?.name || String(template), until: null };
  }
  return { name: guest.kind === 'windows' ? 'Windows' : 'Linux', until: null };
}

/** `live` is the guest as last read, null when it is not on the servers. */
export function guestOs(guest: Guest, live: LiveGuest | null, servers: Servers): GuestOs {
  if (live && sameKind(guest, live)) {
    const id = live.check?.template;
    const template =
      id === undefined
        ? null
        : { id, name: templatesOf(servers)?.find((t) => t.id === id)?.name ?? '' };
    const told = toldBy(live, servers);
    if (told)
      return {
        name: short(told.name),
        from: 'guest',
        until: updatesUntil(told.os, told.version, told.name),
        template,
      };
    // Of a guest that was there before the project, nothing was chosen here.
    if (guest.kind === 'container' ? guest.system : guest.kind === 'cloud' && guest.image)
      return { ...chosenOs(guest, servers), from: 'project', template };
    const type = TYPES[live.check?.ostype ?? ''] ?? '';
    return { name: type, from: 'type', until: null, template };
  }
  if (guest.adopted) return { name: '', from: 'type', until: null, template: null };
  return { ...chosenOs(guest, servers), from: 'project', template: null };
}

/** Of a guest as last read, for the check of the cluster; undefined = its end is not known. */
export function endOfUpdates(live: LiveGuest, servers: Servers) {
  const told = toldBy(live, servers);
  const until = told && updatesUntil(told.os, told.version, told.name);
  return told && until ? { name: short(told.name), until } : undefined;
}

/** Whether `until` has passed at `at`, the time of the read. */
export const isOver = (until: string, at: string): boolean => until < at.slice(0, 10);

/** “June 2028” */
export const monthOf = (day: string, locale: Locale): string =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

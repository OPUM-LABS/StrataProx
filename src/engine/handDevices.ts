// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { type DeviceMaker, deviceMaker, DEVICE_MAKERS, makerSaying, versionSaid } from './deviceMakers.ts'; // prettier-ignore
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { NightItem } from '../lib/nightly.ts';
import type { Device, HandDevice, ProjectData } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/**
 * Devices StrataProx has no way into: somebody looks after them, and StrataProx helps by knowing the
 * version where a server sees it, by reminding, and by saying when something of the same maker is
 * attacked. It never says that one of them is well. Pure.
 */

/** An entry of the list of CISA: a hole that is known to be used in attacks. */
export interface KnownAttack {
  id: string;
  maker: string;
  product: string;
  title: string;
  /** The day it was added. */
  day: string;
}

export const LOOK_EVERY = [30, 90, 180, 365] as const;
const DAY = 24 * 3600_000;

type Reads = Pick<ProjectData, 'servers'>;
const factsOf = ({ servers }: Reads): ServerFacts[] => Object.values(currentReads(servers));
/** What some makers of boards never fill in. */
const EMPTY = /^(?:system (?:manufacturer|product name)|to be filled.*|default string|o\.e\.m\.?|not (?:specified|applicable)|n\/a|none|unknown)$/i; // prettier-ignore
const told = (text: string) => (EMPTY.test(text.trim()) ? '' : text.trim());
/** `2.1.5 · 05/02/2025` */
const biosVersion = (f: ServerFacts) => f.hardware.bios.split(' · ')[0]!.trim();

/** What is known without anybody typing it, by the key it is kept under. */
export interface Seen {
  key: string;
  kind: 'switch' | 'bios';
  /** Name of the switch, or model of the servers. */
  name: string;
  maker: DeviceMaker | undefined;
  model: string;
  /** '' = not told. Several, when the servers differ. */
  version: string;
  /** As the switch describes itself. */
  about: string;
  /** The servers that see it, or that it is in. */
  hosts: string[];
}

export function seenDevices(project: Reads): Seen[] {
  const out = new Map<string, Seen & { versions: Set<string> }>();
  const add = (s: Omit<Seen, 'version' | 'hosts'>, version: string, host: string) => {
    const one = out.get(s.key) ?? { ...s, version: '', hosts: [], versions: new Set<string>() };
    if (version) one.versions.add(version);
    if (!one.hosts.includes(host)) one.hosts.push(host);
    out.set(s.key, one);
  };
  const facts = factsOf(project);
  const short = (host: string) => host.toLowerCase().split('.')[0]!;
  const servers = new Set(facts.map((f) => short(f.host)));
  for (const f of facts) {
    for (const { name, about = '' } of f.live?.neighbours ?? []) {
      // Another server with a bridge is no switch.
      if ((!name && !about) || servers.has(short(name)) || /Debian|Proxmox/i.test(about)) continue;
      add({ key: `switch:${name || about}`.slice(0, 300), kind: 'switch', name, maker: makerSaying(`${about} ${name}`), model: '', about }, versionSaid(about), f.host); // prettier-ignore
    }
    const { vendor, product, board } = f.hardware;
    const model = told(product) || told(board);
    const by = told(vendor) || told(board);
    // In a test the servers themselves can be VMs.
    if (!by || /^(?:QEMU|innotek|VMware|Xen)/i.test(by)) continue;
    add({ key: `bios:${by} ${model}`.slice(0, 300), kind: 'bios', name: model || by, maker: makerSaying(`${by} ${told(board)}`), model, about: by }, biosVersion(f), f.host); // prettier-ignore
  }
  return [...out.values()].map(({ versions, ...s }) => ({ ...s, version: [...versions].sort().join(', ') })); // prettier-ignore
}

/** Those nobody looks after yet. */
export const notNoted = (project: Reads & Pick<ProjectData, 'devices'>): Seen[] => {
  const noted = new Set((project.devices ?? []).flatMap((d) => d.hand?.seen ?? []));
  return seenDevices(project).filter((s) => !noted.has(s.key));
};

/** What a server saw last counts more than what was typed in. */
export function versionOf(
  device: HandDevice,
  seen: readonly Seen[],
): { version: string; read: boolean } {
  // prettier-ignore
  const now = device.seen ? seen.find((s) => s.key === device.seen)?.version : '';
  return now ? { version: now, read: true } : { version: device.version, read: false };
}

export const makerNameOf = (d: HandDevice): string => deviceMaker(d.maker)?.name ?? d.makerName;

/** Attacks on something of its maker, the newest first. */
export function attacksOn(device: HandDevice, all: readonly KnownAttack[]): KnownAttack[] {
  const known = deviceMaker(device.maker);
  const own = device.makerName.trim().toLowerCase();
  const fits = (a: KnownAttack) =>
    known
      ? known.attacked.test(a.maker) && !known.not?.test(a.product)
      : own.length > 2 && a.maker.toLowerCase().startsWith(own);
  return all.filter(fits).sort((a, b) => b.day.localeCompare(a.day) || b.id.localeCompare(a.id));
}

/** Only these reach the page: the list has every maker of software there is. */
export const isOfDevice = (maker: string, names: readonly string[] = []): boolean =>
  DEVICE_MAKERS.some((m) => m.attacked.test(maker)) ||
  names.some((n) => n.trim().length > 2 && maker.toLowerCase().startsWith(n.trim().toLowerCase()));

/**
 * An entry can reach the list days after the day it carries: one of the week before the last look
 * counts as well, unless it was there then (`known`).
 */
const LATE = 7 * DAY;
const dayBefore = (day: string, ms: number) =>
  new Date(Date.parse(day) - ms).toISOString().slice(0, 10);
export function newAttacks(device: HandDevice, all: readonly KnownAttack[]): KnownAttack[] {
  const from = dayBefore(device.looked, LATE);
  return attacksOn(device, all).filter((a) => a.day >= from && !device.known?.includes(a.id));
}

/** Somebody has looked today, with these attacks before their eyes. */
export function lookedToday(
  device: HandDevice,
  all: readonly KnownAttack[],
  today: string,
): HandDevice {
  // prettier-ignore
  const from = dayBefore(today, LATE);
  const known = attacksOn(device, all).flatMap((a) => (a.day >= from ? [a.id] : [])).slice(0, 100); // prettier-ignore
  return { ...device, looked: today, known };
}

export interface HandState {
  /** The day to look again. */
  next: string;
  due: boolean;
  /** Added since somebody last looked. */
  attacks: KnownAttack[];
}
export function stateOf(device: HandDevice, all: readonly KnownAttack[], today: string): HandState {
  const next = new Date(Date.parse(device.looked) + device.every * DAY).toISOString().slice(0, 10);
  return {
    next,
    due: next <= today,
    attacks: newAttacks(device, all),
  };
}

export const handDevices = (devices: readonly Device[] | undefined): HandDevice[] =>
  (devices ?? []).flatMap((d) => d.hand ?? []);

/** For the mail after the nightly read: whose day has come. */
export function lookAgain(
  devices: readonly HandDevice[],
  today: string,
  locale: Locale,
): NightItem[] {
  // prettier-ignore
  const t = MESSAGES[locale].security.mail;
  return devices.flatMap((d) => {
    const { due, next } = stateOf(d, [], today);
    const about = [makerNameOf(d), d.model, d.version].filter(Boolean).join(' ');
    return due ? [{ key: `look:${d.name}:${next}`, text: t.lookAgain(d.name, about) }] : [];
  });
}

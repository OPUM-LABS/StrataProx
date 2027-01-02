// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  type FreeBsdHole,
  freeBsdHole,
  type OpnNotice,
  opnNotices,
  pfFiles,
  type PfNotice,
  pfNotice,
} from '../src/engine/firewallNotices.ts';
import { euPage, type EuNotice } from '../src/engine/euvd.ts';
import { UNIFI } from '../src/engine/unifi.ts';
import type { FirewallLists } from '../src/engine/firewallCheck.ts';
import { unbzip2 } from './bzip2.ts';
import { unzstd } from './zstd.ts';

/** Fetches what is known about firewalls: always whole lists, whatever somebody has. */

const FREEBSD = 'https://vuxml.freebsd.org/freebsd/vuln.xml.bz2';
const OPNSENSE = 'https://api.github.com/repos/opnsense/core/security-advisories?state=published&per_page=100'; // prettier-ignore
const OFFERS = 'https://pkg.opnsense.org/FreeBSD:';
const NETGATE = 'https://docs.netgate.com/';

const EUVD = 'https://euvdservices.enisa.europa.eu/api/search?size=100';
const IPFIRE = 'https://www.ipfire.org/downloads';
/** The newest firmware of everything Ubiquiti makes, so nobody learns what somebody has. */
const UBIQUITI = 'https://fw-update.ui.com/api/firmware-latest?filter=eq~~channel~~release';

const MB = 1024 * 1024;
const DAY = 24 * 3600_000;
/** So long the file of an advisory is looked at again each week. */
const YOUNG = 60 * DAY;
const LOOKS_DIFFERENT = 'the advisories look different now';

/** `freebsd`, `opnsense`, `pfsense`, `ipfire`, `unifi`, or what OPNsense offers: `opnsense-26.7-15`. */
export type FirewallKey = string;
export type KeptFirewall =
  | { kind: 'freebsd'; holes: FreeBsdHole[] }
  | { kind: 'opnsense'; notices: OpnNotice[] }
  | { kind: 'pfsense'; files: Record<string, { at: number; notice: PfNotice }> }
  | { kind: 'ipfire'; notices: EuNotice[]; newest: string }
  | { kind: 'unifi'; notices: EuNotice[]; newest: Record<string, string> }
  | { kind: 'offers'; line: string; packages: [string, string][] };
type Get = (url: string, max: number) => Promise<Buffer>;

async function freebsd(get: Get): Promise<KeptFirewall> {
  const holes: FreeBsdHole[] = [];
  let rest = '';
  let all = 0;
  const decoder = new TextDecoder();
  for await (const part of unbzip2(await get(FREEBSD, 30 * MB))) {
    rest += decoder.decode(part, { stream: true });
    for (let end = rest.indexOf('</vuln>'); end >= 0; end = rest.indexOf('</vuln>')) {
      const begin = rest.indexOf('<vuln ');
      const hole = begin >= 0 && begin < end ? freeBsdHole(rest.slice(begin, end)) : null;
      all++;
      if (hole) holes.push(hole);
      rest = rest.slice(end + 7);
    }
    if (rest.length > 5 * MB) throw new Error(LOOKS_DIFFERENT);
  }
  // Cut off, it must not look like “no holes”.
  if (!rest.includes('</vuxml>') || holes.length < 5000 || holes.length < all * 0.95)
    throw new Error('not the list that was expected');
  return { kind: 'freebsd', holes };
}

async function opnsense(get: Get): Promise<KeptFirewall> {
  const notices: OpnNotice[] = [];
  const text = (await get(OPNSENSE, 20 * MB)).toString('utf8');
  notices.push(...(opnNotices(text) ?? []));
  if (notices.length < 30 || notices.filter((n) => n.parts.some((p) => p.affected.length + p.fixed.length > 0)).length < notices.length * 0.8) throw new Error(LOOKS_DIFFERENT); // prettier-ignore
  return { kind: 'opnsense', notices };
}

async function pfsense(get: Get, kept: KeptFirewall | null, now: number): Promise<KeptFirewall> {
  const page = (await get(`${NETGATE}advisories/index.html`, 10 * MB)).toString('utf8');
  const names = pfFiles(page);
  if (names.length < 100) throw new Error(LOOKS_DIFFERENT);
  const before = kept?.kind === 'pfsense' ? kept.files : {};
  const files: Extract<KeptFirewall, { kind: 'pfsense' }>['files'] = {};
  const due = names.filter((name) => {
    const f = before[name];
    if (!f) return true;
    files[name] = f;
    return now - Date.parse(f.notice.day) < YOUNG && now - f.at > 7 * DAY;
  });
  // A few at a time: it is the first time that there are many.
  const work = async () => {
    for (let name = due.shift(); name; name = due.shift()) {
      const text = (await get(`${NETGATE}downloads/${name}.asc`, MB)).toString('utf8');
      if (!text.includes('Security Advisory')) throw new Error(LOOKS_DIFFERENT);
      files[name] = { at: now, notice: pfNotice(text, name) };
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  if (Object.values(files).filter((f) => f.notice.unread).length > names.length * 0.1) throw new Error(LOOKS_DIFFERENT); // prettier-ignore
  return { kind: 'pfsense', files };
}

/** Everything that is reported about one maker, page after page. */
async function reported(get: Get, vendor: string, least: number): Promise<EuNotice[]> {
  const notices: EuNotice[] = [];
  const ids = new Set<string>();
  for (let page = 0; page < 50; page++) {
    const got = euPage((await get(`${EUVD}&vendor=${vendor}&page=${page}`, 20 * MB)).toString('utf8')); // prettier-ignore
    if (!got) throw new Error(LOOKS_DIFFERENT);
    const before = ids.size;
    got.ids.forEach((id) => ids.add(id));
    notices.push(...got.notices);
    if (ids.size >= got.total || ids.size === before) {
      // One that is missing would look like no hole.
      if (ids.size < got.total || notices.filter((n) => n.affects.some((a) => a.op !== '?')).length < least) throw new Error('not the list that was expected'); // prettier-ignore
      return notices;
    }
  }
  throw new Error(LOOKS_DIFFERENT);
}

async function ipfire(get: Get): Promise<KeptFirewall> {
  const page = (await get(IPFIRE, 5 * MB)).toString('utf8');
  const m = /IPFire (\d+\.\d+) - Core Update (\d+)/.exec(page);
  if (!m) throw new Error('the download page looks different now');
  return { kind: 'ipfire', notices: await reported(get, 'ipfire', 15), newest: `${m[1]}-core${m[2]}` }; // prettier-ignore
}

async function unifi(get: Get): Promise<KeptFirewall> {
  const d = JSON.parse((await get(UBIQUITI, 20 * MB)).toString('utf8')) as { _embedded?: { firmware?: unknown } }; // prettier-ignore
  const all = Array.isArray(d._embedded?.firmware) ? (d._embedded.firmware as Record<string, unknown>[]) : []; // prettier-ignore
  const newest = Object.fromEntries(
    all.flatMap((f) => {
      const version = /^v?(\d+(?:\.\d+)+)/.exec(String(f.version))?.[1];
      return version ? [[`${String(f.product)}/${String(f.platform)}`, version]] : [];
    }),
  );
  const mine = UNIFI.filter((u) => newest[u.firmware]);
  if (mine.length < UNIFI.length * 0.7) throw new Error('not the list that was expected');
  return {
    ...{ kind: 'unifi', notices: await reported(get, 'Ubiquiti', 100) },
    newest: Object.fromEntries(mine.map((u) => [u.firmware, newest[u.firmware]!])),
  };
}

/** One file of a tar archive. */
function fromTar(tar: Buffer, wanted: string): string | null {
  const text = (from: number, to: number) => tar.subarray(from, to).toString('latin1').replace(/\0[\s\S]*$/, ''); // prettier-ignore
  for (let at = 0; at + 512 <= tar.length;) {
    const name = text(at, at + 100);
    const size = parseInt(text(at + 124, at + 136).trim(), 8);
    if (!name || !Number.isFinite(size)) return null;
    if (name === wanted) return tar.subarray(at + 512, at + 512 + size).toString('utf8');
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return null;
}

async function offers(get: Get, line: string, abi: string): Promise<KeptFirewall> {
  const packed = await get(`${OFFERS}${abi}:amd64/${line}/latest/packagesite.pkg`, 20 * MB);
  const list = fromTar(unzstd(packed, 100 * MB), 'packagesite.yaml') ?? '';
  const packages = list.split('\n').flatMap((l): [string, string][] => {
    if (!l.startsWith('{')) return [];
    const p = JSON.parse(l) as { name?: unknown; version?: unknown };
    return typeof p.name === 'string' && typeof p.version === 'string' ? [[p.name, p.version]] : [];
  });
  if (packages.length < 300 || !packages.some(([n]) => n === 'opnsense'))
    throw new Error('not the list that was expected');
  return { kind: 'offers', line, packages };
}

export function fetchFirewallList(
  key: FirewallKey,
  get: Get,
  kept: KeptFirewall | null,
  now: number,
): Promise<KeptFirewall> {
  // prettier-ignore
  if (key === 'freebsd') return freebsd(get);
  if (key === 'opnsense') return opnsense(get);
  if (key === 'pfsense') return pfsense(get, kept, now);
  if (key === 'ipfire') return ipfire(get);
  if (key === 'unifi') return unifi(get);
  const m = /^opnsense-(\d{2}\.[17])-(\d{2})$/.exec(key);
  if (!m) return Promise.reject(new Error(`no such list: ${key}`));
  return offers(get, m[1]!, m[2]!);
}

export function firewallListsOf(all: readonly (KeptFirewall | null)[]): FirewallLists {
  const lists: { -readonly [K in keyof FirewallLists]: FirewallLists[K] } = {};
  for (const k of all) {
    if (k?.kind === 'freebsd') lists.freebsd = k.holes;
    if (k?.kind === 'opnsense') lists.opnsense = k.notices;
    if (k?.kind === 'pfsense') lists.pfsense = Object.values(k.files).map((f) => f.notice);
    if (k?.kind === 'ipfire') lists.ipfire = k;
    if (k?.kind === 'unifi') lists.unifi = k;
    if (k?.kind === 'offers') lists.offers = { ...lists.offers, [k.line]: new Map(k.packages) };
  }
  return lists;
}
export const firewallCves = (l: FirewallLists): string[] =>
  [
    ...(l.freebsd ?? []),
    ...(l.opnsense ?? []),
    ...(l.pfsense ?? []),
    ...(l.ipfire?.notices ?? []),
    ...(l.unifi?.notices ?? []),
  ].flatMap((n) => n.cves);

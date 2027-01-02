// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CheckedMachine, Hole } from '../model/securityFacts.ts';
import { rate, Findings } from './findings.ts';
import type { Bound, FreeBsdHole, OpnNotice, PfNotice, PfRange } from './firewallNotices.ts';
import type { EuNotice } from './euvd.ts';
import { type FirewallFacts, ipFireName, opnEdition } from './firewallRead.ts';
import { compareNumbers } from './nasCheck.ts';
import { uniFiOf } from './unifi.ts';
import { comparePkg } from './packageVersion.ts';

/**
 * Which holes concern a firewall: its own code by the advisories of its maker, its packages and the
 * FreeBSD below by the list of FreeBSD, compared as `pkg audit` does. Whether a repair can be had
 * already is seen from what OPNsense offers. What cannot be told is named. Pure.
 */

export interface FirewallLists {
  freebsd?: readonly FreeBsdHole[];
  opnsense?: readonly OpnNotice[];
  pfsense?: readonly PfNotice[];
  /** The reports about each, and the newest version: of UniFi by its name in the list of firmware. */
  ipfire?: { notices: readonly EuNotice[]; newest: string };
  unifi?: { notices: readonly EuNotice[]; newest: Readonly<Record<string, string>> };
  /** What OPNsense offers for a version line, by name: `26.7`. Not for the business edition. */
  offers?: Readonly<Record<string, ReadonlyMap<string, string>>>;
}
type Ratings = Parameters<typeof rate>[1];
type Checked = Pick<CheckedMachine, 'findings' | 'minor' | 'elsewhere' | 'checked'> & {
  unknown?: 'list';
  quietSince?: string;
  noBase?: true;
  noApps?: true;
  noList?: true;
  newest?: string;
  look: { id: string; title: string; url: string }[];
};
type Got = { state: 'update' | 'newer' | 'waiting'; fixed?: string } | 'look' | null;

/** `26.7` of `26.7.10p2`. */
export const lineOf = (version: string): string => /^\d+\.\d+/.exec(version)?.[0] ?? '';

/** Where OPNsense lays its packages for this one; null = nowhere for everybody. */
export function offerOf(facts: FirewallFacts): { line: string; abi: string } | null {
  const abi = /^(1[4-9]|2\d)\./.exec(facts.base || facts.running)?.[1];
  const line = /^\d{2}\.[17]$/.exec(lineOf(facts.version))?.[0];
  return facts.maker === 'opnsense' && facts.edition === 'community' && abi && line
    ? { line, abi }
    : null;
}

const holds = (installed: string, [op, version]: Bound): boolean => {
  const c = comparePkg(installed, version);
  return { lt: c < 0, le: c <= 0, gt: c > 0, ge: c >= 0, eq: c === 0 }[op] ?? false;
};
const inRange = (installed: string, ranges: readonly (readonly Bound[])[]) =>
  ranges.find((r) => r.length > 0 && r.every((b) => holds(installed, b)));

// ------------------------------------------------------------------ OPNsense itself

const QUIET = 548 * 24 * 3600_000;

/** An advisory names versions of both editions side by side; each only stands for its own. */
function askOpn(
  n: OpnNotice,
  version: string,
  /** What can be done about anything: a newer version is out. */
  behind: 'update' | 'newer' | null,
  now: number,
): Got {
  const edition = opnEdition(version);
  const line = lineOf(version);
  const [year = '', month = ''] = line.split('.');
  const mine = (v: string) => opnEdition(v) === edition;
  let got: Got = null;
  let isNamed = false;
  for (const p of n.parts) {
    const affected = p.affected.filter(([, v]) => mine(v));
    const fixes = p.fixed.filter(mine).sort(comparePkg);
    if (affected.length + fixes.length === 0) continue;
    isNamed = true;
    // “>= 26.7.1”: what is older never had it.
    if (affected.some(([op, v]) => (op === 'ge' || op === 'gt') && !holds(version, [op, v]))) continue; // prettier-ignore
    const own = fixes.filter((f) => lineOf(f) === line);
    const fixed = own.at(-1) ?? fixes.find((f) => comparePkg(version, f) < 0);
    if (fixed) {
      if (comparePkg(version, fixed) >= 0) continue;
      if (typeof got === 'object' && got?.fixed && comparePkg(got.fixed, fixed) >= 0) continue;
      got = { state: lineOf(fixed) === line ? 'update' : 'newer', fixed };
    } else if (fixes.length === 0) {
      // Nobody wrote down which version repairs it.
      const known = affected.some(([op, v]) => comparePkg(version, v) <= 0 || op === 'ge' || op === 'gt'); // prettier-ignore
      if (known) got = typeof got === 'object' && got ? got : { state: behind ?? 'waiting' };
      else if (now - Date.parse(n.day) < QUIET) got ??= 'look';
    }
  }
  // Only the other edition is named: what came out before this line is part of it.
  return !isNamed && n.day >= `20${year}-${month.padStart(2, '0')}-01` ? 'look' : got;
}

// ------------------------------------------------------------------ pfSense itself

/** The newest version Netgate speaks of as one that is out. */
export function newestPf(notices: readonly PfNotice[], edition: PfRange['edition']): string {
  return (
    notices
      .flatMap((n) => n.affects)
      .filter((a) => a.edition === edition)
      .map((a) => a.version)
      .sort(comparePf)
      .at(-1) ?? ''
  );
}
const comparePf = (a: string, b: string) => comparePkg(a.replace('-p', 'p'), b.replace('-p', 'p'));

function askPf(n: PfNotice, facts: FirewallFacts, newest: string, now: number): Got {
  if (n.unread) return now - Date.parse(n.day) < QUIET ? 'look' : null;
  let got: Got = null;
  for (const a of n.affects) {
    if (a.edition !== facts.edition) continue;
    const c = comparePf(facts.version, a.version);
    if (a.op === '<' ? c >= 0 : a.op === '<=' ? c > 0 : c !== 0) continue;
    if (a.with) {
      const part = a.with;
      if (!facts.packages) {
        got ??= 'look';
        continue;
      }
      const p = facts.packages.find((x) => x.name === part.name);
      if (!p || comparePkg(p.version, part.before) >= 0) continue;
    }
    if (a.read) {
      got ??= 'look';
      continue;
    }
    const later = n.fixed[a.edition].filter((v) => comparePf(v, a.version) > 0).sort(comparePf)[0];
    const fixed = a.op === '<' ? a.version : later;
    // The advisory can name a version that is not out yet.
    const out = fixed !== undefined && comparePf(fixed, newest) <= 0;
    got = out
      ? { state: 'update', fixed }
      : comparePf(newest, a.version) > 0
        ? { state: 'update', fixed: newest }
        : { state: 'waiting' };
  }
  return got;
}

// ------------------------------------------------------------------ FreeBSD and its packages

/** `15.1-RELEASE-p7` as the list of FreeBSD writes it: `15.1_7`. */
const baseVersion = (release: string) => {
  const m = /^(\d+\.\d+)-RELEASE(?:-p(\d+))?$/.exec(release);
  return m ? m[1]! + (m[2] ? `_${m[2]}` : '') : '';
};
const releaseName = (v: string) => v.replace(/^(\d+\.\d+)(?:_(\d+))?$/, (_, r: string, p?: string) => `${r}-RELEASE${p ? `-p${p}` : ''}`); // prettier-ignore
const BASE = /^FreeBSD(?:-kernel)?$/;

/** Since when the list no longer names this release of FreeBSD, though others go on; null = it does. */
function quietBase(holes: readonly FreeBsdHole[], release: string): string | null {
  const about = holes.filter((h) => h.affects.some((a) => a.names.some((n) => BASE.test(n))));
  const names = (h: FreeBsdHole) =>
    h.affects.some((a) => a.ranges.some((r) => r.some(([, v]) => v.split('_')[0] === release)));
  const last = about.filter(names).reduce((d, h) => (h.day > d ? h.day : d), '');
  return about.filter((h) => h.day > last).length >= 3 ? last : null;
}

// ------------------------------------------------------------------ IPFire and UniFi

/** Of IPFire the number of the core update counts, which goes on over all versions. */
function compareOwn(a: string, b: string): number {
  const [x, y] = [a, b].map((v) => /-core(\d+)$/.exec(v)?.[1]);
  return x !== undefined && y !== undefined ? Math.sign(Number(x) - Number(y)) : compareNumbers(a.split('-core')[0]!, b.split('-core')[0]!); // prettier-ignore
}

function askEu(
  n: EuNotice,
  names: readonly string[],
  version: string,
  newest: string,
  now: number,
): Got {
  // prettier-ignore
  let got: Got = null;
  for (const a of n.affects) {
    if (!names.includes(a.product)) continue;
    if (a.op === '?') {
      if (now - Date.parse(n.day) < QUIET) got ??= 'look';
      continue;
    }
    const c = compareOwn(version, a.version);
    if (a.op === '<' ? c >= 0 : c > 0) {
      // One version by itself was tried; the ones after it can have it too. The number tells its age.
      const tried = Date.UTC(Number(/-(\d{4})-/.exec(n.id)?.[1] ?? 0) + 1, 0);
      if (a.op === '=' && now - tried < QUIET) got ??= 'look';
      continue;
    }
    if (a.from && compareOwn(version, a.from) < 0) {
      // “6.1.79 <6.2.72”: some mean the last one affected with the first number, not the first one.
      got ??= 'look';
      continue;
    }
    if (a.op === '<') {
      if (typeof got === 'object' && got?.fixed && compareOwn(got.fixed, a.version) >= 0) continue;
      got = { state: 'update', fixed: a.version };
    } else if (typeof got !== 'object' || got === null)
      got = { state: newest && compareOwn(newest, a.version) > 0 ? 'update' : 'waiting' };
  }
  return got;
}

function checkEu(
  facts: FirewallFacts,
  lists: FirewallLists,
  ratings: Ratings,
  now: number,
): Checked {
  // prettier-ignore
  const thing = uniFiOf(facts.model ?? '');
  const own = facts.maker === 'ipfire' ? lists.ipfire : lists.unifi;
  const look: Checked['look'] = [];
  if (!own) return { findings: [], minor: 0, elsewhere: [], checked: 0, look, unknown: 'list' };
  const name = facts.maker === 'ipfire' ? 'IPFire' : facts.model!;
  const names = facts.maker === 'ipfire' ? ['ipfire'] : (thing?.reported ?? []);
  const newest = typeof own.newest === 'string' ? own.newest : (own.newest[thing?.firmware ?? ''] ?? ''); // prettier-ignore
  const out = new Findings(compareOwn);
  const shown = (v: string) => (facts.maker === 'ipfire' ? ipFireName(v).slice(7) : v);
  for (const n of own.notices) {
    const got = askEu(n, names, facts.version, newest, now);
    if (got === 'look') look.push({ id: n.id, title: n.title, url: n.url });
    else if (got)
      out.add(
        name,
        shown(facts.version),
        facts.maker,
        got,
        { id: n.id, title: n.title, url: n.url, ...(n.cves.length > 1 ? { cves: n.cves } : {}), ...rate(n.cves, ratings) }, // prettier-ignore
      );
  }
  return {
    findings: out.all().map((f) => (f.fixed ? { ...f, fixed: shown(f.fixed) } : f)),
    ...{ minor: 0, elsewhere: [], checked: 1, look },
    ...(newest && compareOwn(newest, facts.version) > 0 ? { newest: shown(newest) } : {}),
    ...(facts.maker === 'ipfire' ? { noList: true as const } : {}),
    ...(thing?.os ? { noApps: true as const } : {}),
  };
}

/** Packages of the maker itself that nobody has a list for. */
const OWN = /^(?:os-|pfSense-pkg-)/;

export function checkFirewall(
  facts: FirewallFacts,
  lists: FirewallLists,
  ratings: Ratings,
  now: number,
): Checked {
  if (facts.maker === 'ipfire' || facts.maker === 'unifi')
    return checkEu(facts, lists, ratings, now);
  const out = new Findings(comparePkg);
  const look: Checked['look'] = [];
  const nothing = { findings: [], minor: 0, elsewhere: [], checked: 0, look };
  const own = lists[facts.maker];
  if (!own || !lists.freebsd) return { ...nothing, unknown: 'list' };
  const system = facts.maker === 'opnsense' ? 'OPNsense' : 'pfSense';
  const hole = (n: Pick<FreeBsdHole, 'id' | 'title' | 'url' | 'cves'>): Hole => ({
    ...{ id: n.id, title: n.title, url: n.url },
    ...(n.cves.length > 0 && n.cves[0] !== n.id ? { cves: n.cves } : {}),
    ...rate(n.cves, ratings),
  });

  const newest = facts.maker === 'pfsense' && facts.edition !== 'development' ? newestPf(lists.pfsense!, facts.edition as PfRange['edition']) : ''; // prettier-ignore
  // A newer version of the firewall is out: only with it come packages and a FreeBSD of its own.
  const offers = lists.offers?.[lineOf(facts.version)];
  const lines = (lists.opnsense ?? [])
    .flatMap((n) => n.parts.flatMap((p) => [...p.fixed, ...p.affected.map(([, v]) => v)]))
    .filter((v) => opnEdition(v) === facts.edition);
  const top = lines.sort(comparePkg).at(-1) ?? '';
  /** Only another line of versions can have what the own one lacks. */
  const isOldLine = top !== '' && comparePkg(lineOf(top), lineOf(facts.version)) > 0;
  const behind: 'update' | 'newer' | null =
    facts.maker === 'pfsense'
      ? newest && comparePf(facts.version, newest) < 0
        ? 'update'
        : null
      : offers && comparePkg(offers.get('opnsense') ?? '0', facts.version) > 0
        ? 'update'
        : isOldLine
          ? 'newer'
          : !offers && top && comparePkg(top, facts.version) > 0
            ? 'update'
            : null;

  if (facts.edition !== 'development')
    for (const n of own) {
      const got =
        facts.maker === 'opnsense'
          ? askOpn(n as OpnNotice, facts.version, behind, now)
          : askPf(n as PfNotice, facts, newest, now);
      if (got === 'look') look.push({ id: n.id, title: n.title, url: n.url });
      else if (got) out.add(system, facts.version, facts.maker, got, hole(n));
    }

  const byName = new Map<string, { hole: FreeBsdHole; ranges: Bound[][] }[]>();
  for (const h of lists.freebsd)
    for (const a of h.affects)
      for (const name of a.names) {
        const list = byName.get(name);
        if (list) list.push({ hole: h, ranges: a.ranges });
        else byName.set(name, [{ hole: h, ranges: a.ranges }]);
      }
  for (const { name, version } of facts.packages ?? [])
    for (const { hole: h, ranges } of BASE.test(name) ? [] : (byName.get(name) ?? [])) {
      const range = inRange(version, ranges);
      if (!range) continue;
      const fixed = range.find(([op]) => op === 'lt')?.[1];
      const offered = offers?.get(name);
      const there = offered !== undefined && comparePkg(offered, version) > 0 && !inRange(offered, ranges); // prettier-ignore
      const state = offers
        ? there
          ? 'update'
          : isOldLine
            ? 'newer'
            : 'waiting'
        : (behind ?? 'waiting');
      // Repaired in FreeBSD already, but not here: a version would look like something to install.
      const has = state === 'waiting' ? undefined : (fixed ?? (there ? offered : undefined));
      out.add(name, version, 'freebsd', { state, ...(has ? { fixed: has } : {}) }, hole(h));
    }

  // pfSense is built from the development branch of FreeBSD, which no advisory gives versions for.
  const kernel = baseVersion(facts.kernel);
  const base = baseVersion(facts.base);
  const isListed = facts.maker === 'opnsense' && base !== '' && kernel !== '';
  let quiet: string | null = null;
  if (isListed) {
    const runs = baseVersion(facts.running) || kernel;
    for (const [name, label, installed, now_] of [
      ['FreeBSD', 'FreeBSD', base, base],
      ['FreeBSD-kernel', 'FreeBSD kernel', kernel, runs],
    ] as const)
      for (const { hole: h, ranges } of byName.get(name) ?? []) {
        const range = inRange(now_, ranges);
        if (!range) continue;
        const fixed = range.find(([op]) => op === 'lt')?.[1];
        const state = !inRange(installed, ranges) ? 'restart' : (behind ?? 'waiting');
        out.add(label, releaseName(now_), 'freebsd', { state, ...(fixed && state !== 'waiting' ? { fixed: releaseName(fixed) } : {}) }, hole(h)); // prettier-ignore
      }
    quiet = quietBase(lists.freebsd, base.split('_')[0]!);
  }
  const others = (facts.packages ?? []).filter((p) => OWN.test(p.name));
  const ahead = facts.edition === 'development' ? [`${system} ${facts.version}`] : [];
  return {
    findings: out.all(),
    minor: 0,
    elsewhere: [...ahead, ...others.map((p) => p.name).sort()],
    checked: 1 - ahead.length + (facts.packages?.length ?? 0) - others.length,
    look,
    ...(behind ? { newest: facts.maker === 'pfsense' ? newest : behind === 'update' ? (offers?.get('opnsense') ?? top) : top } : {}), // prettier-ignore
    ...(quiet === null ? {} : { quietSince: quiet }),
    ...(isListed ? {} : { noBase: true as const }),
    ...(facts.packages ? {} : { noApps: true as const }),
  };
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  type CheckedMachine,
  type Finding,
  type Hole,
  HOLE_STATES,
  type HoleState,
} from '../model/securityFacts.ts';
import type { InstalledPackage, PackageList } from './installedPackages.ts';
import { Findings, rate } from './findings.ts';
import { debianKernel, kernelName } from './guestKernel.ts';
import { checkByMaker, isRpm, type MakerList, makerOf } from './makers.ts';
import type { FirewallLists } from './firewallCheck.ts';
import type { NasLists } from './nasCheck.ts';
import { compareDeb } from './packageVersion.ts';
import type { Advisory, AdvisoryFix } from './proxmoxAdvisories.ts';

/**
 * Which known holes the installed packages have, only by what the maker of each package says: the
 * security tracker of Debian for its packages, the advisories of Proxmox for its own. Neither is
 * applied to the packages of the other, as both repair holes without raising the version number
 * the world knows. What nobody has a list for is named, never counted as safe. Pure.
 */

/** One hole in a source package of a Debian release. */
export interface DebianHole {
  id: string;
  title: string;
  /** Repaired from this version on; missing = not yet. */
  fixed?: string;
  /** Debian repairs it with the next bigger update only. */
  minor: boolean;
}

/** Releases the tracker of Debian follows; older ones get no fixes from Debian any more. */
export const DEBIAN_RELEASES: readonly string[] = ['bookworm', 'trixie', 'forky'];
const OLDEST_DEBIAN = 12;

const TRACKER = 'https://security-tracker.debian.org/tracker';

/** What the tracker says about one hole in one release; null = it does not concern it. */
export function debianHole(id: string, entry: unknown, release: string): DebianHole | null {
  const e = entry as {
    description?: unknown;
    releases?: Record<
      string,
      { status?: string; fixed_version?: string; urgency?: string; nodsa?: string }
    >;
  } | null;
  const r = e?.releases?.[release];
  // “unimportant”: Debian sees no danger in it, or does not build that part.
  if (!r || r.urgency === 'unimportant' || r.status === 'undetermined') return null;
  if (r.status !== 'open' && r.status !== 'resolved') return null;
  // 0 = this release never had it.
  if (r.status === 'resolved' && (!r.fixed_version || r.fixed_version === '0')) return null;
  return {
    id,
    title: typeof e?.description === 'string' ? e.description.slice(0, 300) : '',
    ...(r.status === 'resolved' ? { fixed: r.fixed_version! } : {}),
    minor: r.status === 'open' && r.nodsa !== undefined,
  };
}

export interface SecurityLists {
  /** Never fetched so far: nothing may look well for lack of them. */
  missing?: readonly ('proxmox' | 'attacked')[];
  /** By release and source package; a release that is missing has no list. */
  debian: Readonly<Record<string, ReadonlyMap<string, readonly DebianHole[]>>>;
  /** All source packages of a release, to tell which ones come from elsewhere. */
  debianSources: Readonly<Record<string, ReadonlySet<string>>>;
  /** `alpine-3.22`, `ubuntu-noble`; one that is missing has no list. */
  makers: Readonly<Record<string, MakerList>>;
  /** Of the makers of NAS; missing = none was needed. */
  nas?: NasLists;
  /** Of firewalls and of the FreeBSD below them. */
  firewall?: FirewallLists;
  advisories: readonly Advisory[];
  attacked: ReadonlySet<string>;
  likely: ReadonlyMap<string, number>;
}

/** Built by Proxmox: their versions say so, or their names. */
const PROXMOX_VERSION = /pve|pmx|pbs|pmg|proxmox/i;
const PROXMOX_NAME =
  /(?:^|-)(?:lib)?(?:pve|proxmox|pmg|pbs)(?:-|$|\d)|^lib(?:pve|proxmox|pmg)|^(?:qemu-server|vncterm|spiceterm|dab|extjs|libjs-extjs|libjs-sencha-touch|fonts-font-logos|fonts-phosphor-icons|ksm-control-daemon|librados2-perl)$/;
export const fromProxmox = (p: InstalledPackage): boolean =>
  PROXMOX_VERSION.test(p.sourceVersion) || PROXMOX_NAME.test(p.source) || PROXMOX_NAME.test(p.name);

/**
 * Repositories others add for Debian; their versions have nothing to do with the list of Debian.
 * `1.27.5-1~bookworm` is how nginx and many others name theirs, `+rpt1` is of the Raspberry Pi.
 */
const OTHER_MAKER =
  /ubuntu|nodesource|docker|sury|pgdg|percona|~bpo|\+bpo|mariadb|dotdeb|\+maria|~(?:bullseye|bookworm|trixie|forky)|[+~]rp[it]\d/i;

const majorOf = (version: string) => Number(/^(?:\d+:)?(\d+)/.exec(version)?.[1] ?? 0);

/** Repaired in later releases of Debian only: this one stays open, and nobody says so. */
function onlyLater(
  installed: string,
  fixes: readonly AdvisoryFix[],
  release: string,
): { state: HoleState; fixed: string } | null {
  const place = DEBIAN_RELEASES.indexOf(release);
  const later = fixes
    .filter((f) => DEBIAN_RELEASES.indexOf(f.release ?? '') > place)
    .filter((f) => compareDeb(f.version, installed) > 0)
    .sort((a, b) => compareDeb(a.version, b.version))[0];
  return place >= 0 && later ? { state: 'newer', fixed: later.version } : null;
}

/** null = it has the repair, or never needed it. */
function askAdvisory(
  installed: string,
  fixes: readonly AdvisoryFix[],
  release: string,
): { state: HoleState; fixed: string } | null {
  const mine = fixes.filter((f) => !f.release || f.release === release);
  if (mine.length === 0) return onlyLater(installed, fixes, release);
  const sorted = [...mine].sort((a, b) => compareDeb(a.version, b.version));
  const same = sorted.filter((f) => majorOf(f.version) === majorOf(installed)).at(-1);
  if (same)
    return compareDeb(installed, same.version) >= 0
      ? null
      : { state: 'update', fixed: same.version };
  // Only an older release had to be repaired, or only a newer one was.
  const newest = sorted.at(-1)!;
  return majorOf(newest.version) < majorOf(installed)
    ? null
    : {
        state: 'newer',
        fixed: sorted.find((f) => majorOf(f.version) > majorOf(installed))!.version,
      };
}

const seriesOf = (kernel: string) => /^(\d+\.\d+)\./.exec(kernel)?.[1] ?? '';
/** `6.17.4-2-pve` → `6.17.4-2` */
const kernelVersion = (kernel: string) => /^\d+\.\d+\.\d+-\d+/.exec(kernel)?.[0] ?? '';

/** Of the kernel counts what runs, not only what is installed. */
function askKernel(
  running: string,
  installed: readonly string[],
  fixes: readonly AdvisoryFix[],
  release: string,
): { state: HoleState; fixed: string } | null {
  const kernels = fixes.filter((f) => f.package.startsWith('proxmox-kernel-'));
  const mine = kernels.filter((f) => !f.release || f.release === release);
  const version = kernelVersion(running);
  if (mine.length === 0 || !version) return version ? onlyLater(version, kernels, release) : null;
  const series = seriesOf(running);
  const repaired = (v: string) =>
    mine.some((f) => seriesOf(f.version) === seriesOf(v) && compareDeb(v, f.version) >= 0) ||
    mine.every((f) => compareDeb(seriesOf(f.version), seriesOf(v)) < 0);
  if (repaired(version)) return null;
  const ready = installed.map(kernelVersion).filter((v) => v && repaired(v));
  if (ready.length > 0) return { state: 'restart', fixed: ready.sort(compareDeb).at(-1)! };
  const same = mine
    .filter((f) => seriesOf(f.version) === series)
    .sort((a, b) => compareDeb(a.version, b.version))
    .at(-1);
  if (same) return { state: 'update', fixed: same.version };
  const newer = mine
    .filter((f) => compareDeb(seriesOf(f.version), series) > 0)
    .sort((a, b) => compareDeb(a.version, b.version))[0];
  return newer ? { state: 'newer', fixed: newer.version } : null;
}

export interface MachineOf {
  kind: CheckedMachine['kind'];
  id?: number;
  node: string;
  name: string;
  system: string;
  /** `uname -r` of a server, or of a VM with a kernel of Proxmox. */
  kernel?: string;
}

/** Attacked ones first, then by how likely an attack is. */
export const urgencyOf = (h: Hole): number => (h.attacked ? 2 : 0) + (h.likely ?? 0);
/**
 * Of a package. Proxmox writes an advisory only for what matters on its servers, and a new one is
 * not rated for some days: so these come before what is merely not unlikely.
 */
export const urgencyOfFinding = (f: Pick<Finding, 'from' | 'holes'>): number =>
  Math.max(f.from === 'proxmox' ? 0.5 : 0, ...f.holes.map(urgencyOf));

/** The most urgent first, also inside of each. */
function inOrder(findings: Finding[]): Finding[] {
  for (const f of findings)
    f.holes.sort((a, b) => urgencyOf(b) - urgencyOf(a) || b.id.localeCompare(a.id));
  return findings.sort(
    (a, b) =>
      HOLE_STATES.indexOf(a.state) - HOLE_STATES.indexOf(b.state) ||
      urgencyOfFinding(b) - urgencyOfFinding(a) ||
      a.package.localeCompare(b.package),
  );
}

export function checkMachine(
  machine: MachineOf,
  list: PackageList,
  lists: SecurityLists,
): CheckedMachine {
  const { kernel, ...about } = machine;
  const out: CheckedMachine = {
    ...about,
    ...{ checked: 0, findings: [], minor: 0, elsewhere: [], docker: list.docker },
    ...(list.cut ? { cut: true } : {}),
    ...(lists.missing?.includes('proxmox') && list.packages.some(fromProxmox)
      ? { noAdvisories: true }
      : {}),
  };
  if (list.failed && list.failed !== 'files') return { ...out, unknown: list.failed };
  const maker = makerOf(list);
  if (list.app && !list.os) return { ...out, unknown: 'image' };
  if (list.os !== 'debian' && !maker) return { ...out, unknown: 'system' };
  if (list.packages.length === 0)
    return {
      ...out,
      unknown: list.app
        ? maker && isRpm(maker.maker)
          ? 'database'
          : 'image'
        : machine.kind === 'vm'
          ? 'files'
          : machine.kind === 'container' && maker && isRpm(maker.maker)
            ? 'database'
            : 'packages',
    };
  if (maker) {
    const theirs = lists.makers[maker.key];
    if (!theirs) return { ...out, unknown: 'list' };
    const got = checkByMaker(list, theirs, lists);
    return { ...out, ...got, findings: inOrder(got.findings), onlyFixed: true };
  }
  const debian = lists.debian[list.codename];
  const known = lists.debianSources[list.codename];
  if (!DEBIAN_RELEASES.includes(list.codename))
    // One that is newer than this StrataProx is not old.
    return { ...out, unknown: Number(list.version) < OLDEST_DEBIAN ? 'old' : 'system' };
  if (!debian || !known) return { ...out, unknown: 'list' };

  const found = new Findings(compareDeb);
  const elsewhere = new Set<string>();
  const sources = new Map<string, InstalledPackage>();
  for (const p of list.packages) {
    if (fromProxmox(p)) continue;
    if (!known.has(p.source) || OTHER_MAKER.test(p.sourceVersion)) elsewhere.add(p.name);
    // Its kernel comes below; a container runs the one of its server.
    else if (!/^linux(?:-signed-\w+)?$/.test(p.source))
      sources.set(`${p.source} ${p.sourceVersion}`, p);
  }
  for (const { source, sourceVersion } of sources.values())
    for (const h of debian.get(source) ?? []) {
      if (h.fixed && compareDeb(sourceVersion, h.fixed) >= 0) continue;
      if (h.minor) {
        out.minor++;
        continue;
      }
      found.add(
        source,
        sourceVersion,
        'debian',
        h.fixed ? { state: 'update', fixed: h.fixed } : { state: 'waiting' },
        { id: h.id, title: h.title, ...rate([h.id], lists), url: `${TRACKER}/${h.id}` },
      );
    }

  const plain = list.vm || (machine.kind === 'server' && !!kernel && !kernel.endsWith('-pve'));
  const own = plain ? debianKernel(list) : null;
  // One of another maker: nobody here can tell.
  if (plain && !own && !kernel?.endsWith('-pve')) elsewhere.add(kernelName(list));
  for (const h of own ? (debian.get('linux') ?? []) : []) {
    const answer = own!.ask(h.fixed);
    if (answer && h.minor) out.minor++;
    else if (answer)
      found.add('linux', own!.version, 'debian', answer, { id: h.id, title: h.title, ...rate([h.id], lists), url: `${TRACKER}/${h.id}` }); // prettier-ignore
  }

  const names = new Map(list.packages.map((p) => [p.name, p.version]));
  const kernels = list.packages.flatMap(
    (p) => /^(?:proxmox|pve)-kernel-(\d+\.\d+\.\d+-\d+)/.exec(p.name)?.[1] ?? [],
  );
  for (const a of lists.advisories) {
    const hole: Hole = {
      id: a.id.replace(/-\d+$/, ''),
      title: a.title,
      ...(a.cves.length > 0 ? { cves: [...a.cves] } : {}),
      ...rate(a.cves, lists),
      url: a.url,
    };
    if (kernel && machine.kind !== 'container') {
      const answer = askKernel(kernel, kernels, a.fixes, list.codename);
      if (answer) found.add('proxmox-kernel', kernelVersion(kernel), 'proxmox', answer, hole);
    }
    for (const name of new Set(a.fixes.map((f) => f.package))) {
      const version = names.get(name);
      if (!version || name.startsWith('proxmox-kernel-')) continue;
      const answer = askAdvisory(
        version,
        a.fixes.filter((f) => f.package === name),
        list.codename,
      );
      if (answer) found.add(name, version, 'proxmox', answer, hole);
    }
  }

  return {
    ...out,
    checked: list.packages.filter((p) => !elsewhere.has(p.name)).length,
    findings: inOrder(found.all()),
    elsewhere: [...elsewhere].sort(),
  };
}

/**
 * Advisories about something that is installed, but whose fix for it no program can read. Where
 * the same one also names a fix for another package of that machine, that one already tells.
 */
export const advisoriesToLookAt = (
  advisories: readonly Advisory[],
  lists: readonly PackageList[],
): Advisory[] => {
  const machines = lists.map((l) => l.packages.map((p) => p.name));
  return advisories.filter((a) => {
    const open = a.packages.filter((n) => !a.fixes.some((f) => f.package.startsWith(n)));
    return machines.some(
      (names) =>
        names.some((p) => open.some((n) => p === n || p.startsWith(`${n}-`))) &&
        !a.fixes.some((f) => names.some((p) => p.startsWith(f.package))),
    );
  });
};

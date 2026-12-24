import type { CheckedMachine, Hole } from '../model/securityFacts.ts';
import { Findings, rate } from './findings.ts';
import type { InstalledPackage, PackageList } from './installedPackages.ts';
import { kernelName, packagedKernel, ubuntuKernel, ubuntuKernels } from './guestKernel.ts';
import { compareApk, compareDeb, compareRpm } from './packageVersion.ts';

/**
 * Alpine, Ubuntu, AlmaLinux and Rocky Linux: each by the list of its own maker, which names what
 * was repaired and from which version on. What has no repair yet is in none of them. Pure.
 */

export const MAKERS = ['alpine', 'ubuntu', 'almalinux', 'rocky'] as const;
export type Maker = (typeof MAKERS)[number];

/** One repair, as the list of a maker is kept. */
export interface MakerFix {
  /** CVE, or the number of the advisory. */
  id: string;
  title: string;
  cves: string[];
  /** Repaired from this version on. */
  fixed: string;
  /** Names of the packages: the source for Alpine, what is installed for all others. */
  names: string[];
  /** Ubuntu gives it only to those with Ubuntu Pro. */
  pro?: true;
  /** `nodejs:18`: only for who has this stream. */
  module?: string;
  /** The version is that of a running kernel, `0:6.8.0-35`; which ones, as a pattern for its name. */
  kernel?: string;
}
export interface MakerList {
  /** By name of a package. */
  fixes: ReadonlyMap<string, readonly MakerFix[]>;
  /** All packages of the maker; missing = the packages say themselves who made them. */
  known?: ReadonlySet<string>;
}

/**
 * Which list a machine needs; null = there is none for its system. It becomes part of an address,
 * so only what a release can look like comes through.
 */
export function makerOf(list: PackageList): { maker: Maker; release: string; key: string } | null {
  const maker = MAKERS.find((m) => m === list.os);
  const release =
    maker === 'alpine'
      ? /^(3\.\d{1,2})\.\d+$/.exec(list.version)?.[1]
      : maker === 'ubuntu'
        ? /^[a-z]{4,12}$/.exec(list.codename)?.[0]
        : /^(9|[1-9]\d)(?:\.\d+)?$/.exec(list.version)?.[1];
  return maker && release ? { maker, release, key: `${maker}-${release}` } : null;
}

/** Under this name lie the fixes of the kernel of Ubuntu. */
export const KERNEL = 'linux';

/** What to ask the list for. */
export const askedNames = (list: PackageList): string[] => [
  ...list.packages.map((p) => (list.os === 'alpine' ? p.source : p.name)),
  ...(list.vm ? [KERNEL] : []),
];

/** Repositories others add for Ubuntu. */
const OTHER_MAKER = /~ppa|nodesource|docker|sury|pgdg|percona|\+maria|~jammy|~noble|~focal/i;
const VENDOR: Partial<Record<Maker, RegExp>> = { almalinux: /almalinux/i, rocky: /rocky/i };

const urlOf: Record<Maker, (id: string, release: string) => string> = {
  alpine: (id) => `https://security.alpinelinux.org/vuln/${id}`,
  ubuntu: (id) => `https://ubuntu.com/security/notices/${id}`,
  almalinux: (id, r) => `https://errata.almalinux.org/${r}/${id.replace(':', '-')}.html`,
  rocky: (id) => `https://errata.rockylinux.org/${id}`,
};

export function checkByMaker(
  list: PackageList,
  makerList: MakerList,
  ratings: Parameters<typeof rate>[1],
): Pick<CheckedMachine, 'checked' | 'elsewhere' | 'findings'> {
  const { maker, release } = makerOf(list)!;
  const compare = { alpine: compareApk, ubuntu: compareDeb, almalinux: compareRpm, rocky: compareRpm }[maker]; // prettier-ignore
  const out = new Findings(compare);
  const elsewhere = new Set<string>();
  const isOurs = (p: InstalledPackage) =>
    VENDOR[maker]
      ? VENDOR[maker].test(p.vendor ?? '')
      : !!makerList.known?.has(p.name) &&
        !(maker === 'ubuntu' && (OTHER_MAKER.test(p.version) || p.version.includes(`~${release}`)));
  const holeOf = (f: MakerFix): Hole => ({
    id: f.id,
    title: f.title,
    ...(f.cves.length > 0 && f.cves[0] !== f.id ? { cves: f.cves } : {}),
    ...rate(f.cves, ratings),
    url: urlOf[maker](f.id, release),
  });
  // Its own kernel: what runs counts. One nobody has a list for is named.
  if (list.vm && maker !== 'ubuntu') {
    const own = packagedKernel(list);
    const theirs = own && list.packages.find((p) => p.name === own.name)!;
    if (own && theirs && isOurs(theirs)) {
      for (const f of makerList.fixes.get(maker === 'alpine' ? theirs.source : own.name) ?? []) {
        const answer = f.module ? null : own.ask(f.fixed);
        if (answer) out.add(KERNEL, own.version, maker, answer, holeOf(f));
      }
    } else elsewhere.add(kernelName(list));
  }
  if (list.vm && maker === 'ubuntu') {
    const installed = ubuntuKernels(list);
    // The one that runs always stays installed.
    if (list.uname ? !installed.includes(list.uname) : installed.length === 0)
      elsewhere.add(kernelName(list));
  }
  if (list.vm && maker === 'ubuntu')
    for (const f of makerList.fixes.get(KERNEL) ?? []) {
      const answer = f.kernel ? ubuntuKernel(list, f) : null;
      if (answer)
        out.add(KERNEL, list.uname || ubuntuKernels(list).at(-1)!, maker, answer, holeOf(f));
    }
  for (const p of list.packages) {
    if (!isOurs(p)) {
      elsewhere.add(p.name);
      continue;
    }
    // The headers of a kernel do no harm, and a container runs the one of its server.
    if (/^(?:linux|kernel)(?:-|$)/.test(p.source) && p.source !== 'linux-base') continue;
    for (const f of makerList.fixes.get(maker === 'alpine' ? p.source : p.name) ?? []) {
      if (f.kernel || f.module !== p.module || compare(p.version, f.fixed) >= 0) continue;
      const state = f.pro ? 'pro' : 'update';
      out.add(p.source, p.version, maker, { state, fixed: f.fixed }, holeOf(f));
    }
  }
  return {
    checked: list.packages.filter((p) => !elsewhere.has(p.name)).length,
    elsewhere: [...elsewhere].sort(),
    findings: out.all(),
  };
}

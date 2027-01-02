// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Readable } from 'node:stream';
import { createGunzip, gunzipSync } from 'node:zlib';
import { KERNEL, type Maker, type MakerFix } from '../src/engine/makers.ts';
import { unbzip2 } from './bzip2.ts';
import { unzstd } from './zstd.ts';

/** Fetches the lists of the makers (engine/makers.ts) and brings them into one form. */

export interface KeptMakerList {
  fixes: MakerFix[];
  known?: string[];
  /** When the names were fetched, if that is not each time. */
  knownAt?: number;
  /** RHEL: up to when the notices are there, and when all of them were fetched. */
  until?: string;
  wholeAt?: number;
}
/** The whole file, at most this many bytes. */
export type Get = (url: string, max: number) => Promise<Buffer>;

const MB = 1024 * 1024;
const CVE = /^CVE-\d{4}-\d{4,}$/;
const short = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 300);
/** Some mirrors compress what is compressed already, so the file itself says how often. */
function unpack(file: Buffer): string {
  let b = file;
  for (let i = 0; i < 3 && b[0] === 0x1f && b[1] === 0x8b; i++)
    b = gunzipSync(b, { maxOutputLength: 300 * MB });
  if (b.length > 4 && b.readUInt32LE(0) === 0xfd2fb528) b = unzstd(b, 300 * MB);
  return b.toString('utf8');
}
const unexpected = () => new Error('not the list that was expected');

/** `{packages: [{pkg: {name, secfixes: {version: ["CVE-1 XSA-2"]}}}]}`; version 0 = never had it. */
export function alpineFixes(text: string): MakerFix[] {
  const d = JSON.parse(text) as {
    packages?: { pkg?: { name?: unknown; secfixes?: Record<string, unknown> } }[];
  };
  return (d.packages ?? []).flatMap(({ pkg }) =>
    Object.entries(pkg?.secfixes ?? {}).flatMap(([version, ids]) => {
      const fixed = version.split(' ')[0]!;
      if (fixed === '0' || !Array.isArray(ids)) return [];
      return ids.flatMap((x) => {
        const words = String(x).split(/\s+/);
        const cves = words.filter((w) => CVE.test(w));
        const id = cves[0] ?? words[0];
        return id ? [{ id, title: '', cves, fixed, names: [String(pkg!.name)] }] : [];
      });
    }),
  );
}

async function alpine(release: string, get: Get): Promise<KeptMakerList> {
  const parts = ['main', 'community'];
  const all = await Promise.all(
    parts.map(async (part) => ({
      fixes: alpineFixes(
        (await get(`https://secdb.alpinelinux.org/v${release}/${part}.json`, 30 * MB)).toString('utf8'), // prettier-ignore
      ),
      index: unpack(
        await get(
          `https://dl-cdn.alpinelinux.org/alpine/v${release}/${part}/x86_64/APKINDEX.tar.gz`,
          30 * MB,
        ),
      ),
    })),
  );
  const known = all.flatMap((a) => [...a.index.matchAll(/^P:(\S+)$/gm)].map((m) => m[1]!));
  const fixes = all.flatMap((a) => a.fixes);
  if (known.length < 3000 || fixes.length < 500) throw unexpected();
  return { fixes, known };
}

/**
 * The OVAL of Ubuntu, line by line. A definition is one notice; its criteria lead by a test to the
 * names of the packages and to the version below which they have the holes.
 */
export async function ubuntuFixes(blocks: AsyncIterable<Buffer>): Promise<MakerFix[]> {
  interface Notice {
    id: string;
    title: string;
    cves: string[];
    /** Its tests, and whether they are about the kernel or only for Ubuntu Pro. */
    tests: { id: string; pro: boolean; kernel: string }[];
  }
  const notices: Notice[] = [];
  const versions = new Map<string, string>();
  const names = new Map<string, string[]>();
  /** The test of a notice names its object and its state, the object its variable. */
  const [objectOf, stateOf, variableOf] = [new Map(), new Map(), new Map()] as Map<
    string,
    string
  >[];
  const patterns = new Map<string, string>();
  let running = '';
  let notice: Notice | null = null;
  let at = '';
  const line = (l: string) => {
    let m: RegExpExecArray | null;
    if ((m = /<title>(USN-[\d-]+) -- ([^<]*)<\/title>/.exec(l))) {
      const text = m[2]!.replaceAll('&amp;', '&').replaceAll('&lt;', '<').replaceAll('&gt;', '>');
      notices.push((notice = { id: m[1]!, title: short(text), cves: [], tests: [] }));
    } else if (notice && (m = /<reference source="CVE" ref_id="([^"]+)"/.exec(l)))
      notice.cves.push(m[1]!);
    else if (notice && (m = /<criterion test_ref="([^"]+)" comment="([^"]*)"/.exec(l))) {
      const text = m[2]!;
      // Which kernel it is about stands in the line before it.
      if (/^Is kernel '/.test(text)) running = m[1]!;
      else if (/^'[^']+' kernel in /.test(text) || / package in /.test(text))
        notice.tests.push({ id: m[1]!, pro: / in esm-/.test(text), kernel: text.startsWith("'") ? running : '' }); // prettier-ignore
    } else if (l.includes('</definition>')) notice = null;
    else if ((m = /<(?:[\w-]+:)?(?:\w+_(?:test|object|state|variable)) id="([^"]+)"/.exec(l)))
      at = m[1]!;
    else if ((m = /object_ref="([^"]+)"/.exec(l))) objectOf!.set(at, m[1]!);
    else if ((m = /state_ref="([^"]+)"/.exec(l))) stateOf!.set(at, m[1]!);
    else if ((m = /<[\w-]+:name var_ref="([^"]+)"/.exec(l))) variableOf!.set(at, m[1]!);
    else if ((m = /operation="pattern match">([^<]+)</.exec(l))) patterns.set(at, m[1]!);
    else if ((m = /operation="less than"[^>]*>([^<]+)</.exec(l))) versions.set(at, m[1]!);
    else if ((m = /^\s*<value>([^<]+)<\/value>/.exec(l))) {
      const list = names.get(at);
      if (list) list.push(m[1]!);
      else names.set(at, [m[1]!]);
    }
  };
  let rest = '';
  for await (const b of blocks) {
    const lines = (rest + b.toString('latin1')).split('\n');
    rest = lines.pop()!;
    lines.forEach(line);
  }
  if (!rest.includes('</oval_definitions>') && rest.trim()) throw unexpected();
  return notices.flatMap(({ id, title, cves, tests }) =>
    tests.flatMap((t): MakerFix[] => {
      const about = { id, title, cves, ...(t.pro ? { pro: true as const } : {}) };
      const fixed = versions.get(stateOf!.get(t.id) ?? '');
      if (!fixed) return [];
      if (t.kernel) {
        const kernel = patterns.get(stateOf!.get(t.kernel) ?? '');
        return kernel ? [{ ...about, fixed, names: [KERNEL], kernel }] : [];
      }
      const mine = names.get(variableOf!.get(objectOf!.get(t.id) ?? '') ?? '');
      return mine ? [{ ...about, fixed, names: mine }] : [];
    }),
  );
}

/** The site with the names is often slow, and new names in a release are rare. */
const NAMES_FRESH = 30 * 24 * 3600_000;

async function ubuntuNames(release: string, get: Get): Promise<string[]> {
  const index = await get(`https://packages.ubuntu.com/${release}/allpackages?format=txt.gz`, 60 * MB); // prettier-ignore
  const names = [...unpack(index).matchAll(/^([a-z0-9][\w.+-]+) (?:\(|\[|virtual)/gm)].map((m) => m[1]!); // prettier-ignore
  if (names.length < 20_000) throw unexpected();
  return names;
}

async function ubuntu(
  release: string,
  get: Get,
  before: KeptMakerList | null,
  now: number,
): Promise<KeptMakerList> {
  const old = before?.known ? { known: before.known, knownAt: before.knownAt ?? 0 } : null;
  const names = async () => {
    if (old && now - old.knownAt < NAMES_FRESH) return old;
    try {
      return { known: await ubuntuNames(release, get), knownAt: now };
    } catch (e) {
      if (old) return old;
      throw e;
    }
  };
  const [fixes, known] = await Promise.all([
    get(`https://security-metadata.canonical.com/oval/com.ubuntu.${release}.usn.oval.xml.bz2`, 60 * MB).then((oval) => ubuntuFixes(unbzip2(oval))), // prettier-ignore
    names(),
  ]);
  if (fixes.length < 20) throw unexpected();
  return { fixes, ...known };
}

/** Only for finding mistakes in a program. */
const DEBUG = /-debug(?:info|source)(?:-common)?$/;

const attribute = (tag: string, name: string) =>
  new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? '';

/**
 * What `dnf` itself goes by: the notices in a repository of the maker. (The copy of them at OSV
 * lacks some of Rocky Linux, and names the sources instead of what is installed.)
 */
export function rpmFixes(xml: string): MakerFix[] {
  const out: MakerFix[] = [];
  for (const [, head, body] of xml.matchAll(/<update\b([^>]*)>(.*?)<\/update>/gs)) {
    if (attribute(head!, 'type') !== 'security') continue;
    const text = (tag: string) => new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(body!)?.[1] ?? '';
    const id = text('id');
    // Fedora puts only the name of the package into the title.
    const own = text('title');
    const title = short((/\.fc\d+/.test(own) ? text('summary') || own : own).replaceAll('&amp;', '&')); // prettier-ignore
    const cves = [
      ...new Set(
        [...body!.matchAll(/<reference\b([^>]*)>/g)]
          // Fedora names the entry in its tracker, and the hole in the title of it.
          .flatMap((m) => [
            attribute(m[1]!, 'id'),
            ...(attribute(m[1]!, 'title').match(/CVE-\d{4}-\d{4,}/g) ?? []),
          ])
          .filter((c) => CVE.test(c)),
      ),
    ];
    for (const [, collection] of body!.matchAll(/<collection\b[^>]*>(.*?)<\/collection>/gs)) {
      const module = /<module\b([^>]*)>/.exec(collection!)?.[1];
      const stream = module && `${attribute(module, 'name')}:${attribute(module, 'stream')}`;
      const by = new Map<string, MakerFix>();
      for (const [, p] of collection!.matchAll(/<package\b([^>]*)>/g)) {
        const [name, arch] = [attribute(p!, 'name'), attribute(p!, 'arch')];
        if (!name || DEBUG.test(name) || !/^(?:x86_64|aarch64|noarch)$/.test(arch)) continue;
        const fixed = `${attribute(p!, 'epoch') || '0'}:${attribute(p!, 'version')}-${attribute(p!, 'release')}`; // prettier-ignore
        const fix = by.get(fixed) ?? {
          ...{ id, title, cves, fixed, names: [] },
          ...(stream ? { module: stream } : {}),
        };
        if (!fix.names.includes(name)) fix.names.push(name);
        by.set(fixed, fix);
      }
      out.push(...by.values());
    }
  }
  return out;
}

/**
 * Some notices lie in the wrong stream: “nodejs:22 security update” under nodejs:18. dnf goes by
 * that, which is a false alarm for the one and hides the hole from the other. The title is right.
 */
export function rightStreams(fixes: readonly MakerFix[]): MakerFix[] {
  const said = (f: MakerFix) => {
    const name = f.module?.split(':')[0];
    const words = f.title.split(/\s+/);
    return name ? words.find((w) => w.startsWith(`${name}:`) && w.length > name.length + 1) : undefined; // prettier-ignore
  };
  const good = new Set(fixes.filter((f) => said(f) === f.module).map((f) => f.id));
  return fixes.flatMap((f) => {
    const module = said(f);
    if (!module || module === f.module) return [f];
    return good.has(f.id) ? [] : [{ ...f, module }];
  });
}

/** The same repair from two repositories, with the names of both. */
function oneOfEach(fixes: readonly MakerFix[]): MakerFix[] {
  const by = new Map<string, MakerFix>();
  for (const f of fixes) {
    const key = [f.id, f.fixed, f.module].join(' ');
    const known = by.get(key);
    by.set(key, known ? { ...known, names: [...new Set([...known.names, ...f.names])] } : f);
  }
  return [...by.values()];
}

const REPOSITORY = {
  almalinux: 'https://repo.almalinux.org/almalinux',
  rocky: 'https://dl.rockylinux.org/pub/rocky',
};
/** The notices of one repository; which file they are in stands in its index. */
async function repository(at: string, get: Get): Promise<MakerFix[]> {
  const index = (await get(`${at}repodata/repomd.xml`, MB)).toString('utf8');
  const data = /<data type="updateinfo">.*?<\/data>/s.exec(index)?.[0] ?? '';
  const file = /href="(repodata\/[\w.-]+\.(?:gz|zst))"/.exec(data)?.[1];
  if (!file) throw unexpected();
  return rpmFixes(unpack(await get(at + file, 60 * MB)));
}

async function rpm(maker: 'almalinux' | 'rocky', release: string, get: Get) {
  const parts = ['BaseOS', 'AppStream', release === '8' ? 'PowerTools' : 'CRB'];
  const of = (part: string, arch: string) =>
    repository(`${REPOSITORY[maker]}/${release}/${part}/${arch}/os/`, get);
  // The versions are the same, but now and then a notice is only in one of the two.
  const all = await Promise.all([
    ...parts.map((p) => of(p, 'x86_64')),
    ...parts.map((p) => of(p, 'aarch64').catch(() => [])),
  ]);
  const fixes = rightStreams(oneOfEach(all.flat()));
  if (fixes.length < 100) throw unexpected();
  return { fixes };
}

const FEDORA = 'https://dl.fedoraproject.org/pub';
async function fedora(release: string, get: Get): Promise<KeptMakerList> {
  const part = `fedora/linux/updates/${release}/Everything/x86_64/`;
  // Some time after its end a release moves into the archive.
  const fixes = await repository(`${FEDORA}/${part}`, get).catch(() => repository(`${FEDORA}/archive/${part}`, get)); // prettier-ignore
  if (fixes.length < 20) throw unexpected();
  return { fixes };
}

// ------------------------------------------------------------------ RHEL

const RED_HAT = 'https://access.redhat.com/hydra/rest/securitydata/csaf.json';
/** When each version came out, so that nothing before it is asked for. */
const RHEL_SINCE: Record<string, string> = { '8': '2019-05-01', '9': '2022-05-01', '10': '2025-05-01' }; // prettier-ignore
const PAGE = 5000;
const DAY = 24 * 3600_000;
/** Notices can still change some days later; all of them are fetched anew once in a while. */
const OVERLAP = 14 * DAY;
const WHOLE_FRESH = 45 * DAY;

interface RedHatNotice {
  RHSA?: unknown;
  severity?: unknown;
  released_on?: unknown;
  CVEs?: unknown;
  released_packages?: unknown;
}

/**
 * `openssl-libs-1:3.5.10-1.el9_9.x86_64`, and of a stream
 * `nodejs-1:26.15.1-2.module+el9.9.0+25661+8685f9e9.x86_64::nodejs:26`. Other products of Red Hat have
 * a mark of their own behind it (`el9ap`), or in front (`rhaos4.16.el9`); one of them is enough, as
 * the rest of such a notice can have the names of RHEL.
 */
const OTHER_PRODUCT = /rhaos|\.assembly\.|\.el\d+[a-z]/;
const RED_HAT_PACKAGE = /^(.+)-(\d+):([^-\s]+)-([^-\s]+)\.(?:x86_64|aarch64|noarch)(?:::([\w.+-]+:[\w.+-]+))?$/; // prettier-ignore
/** `el9_9.8` and `module+el9.9.0+…` are of 9.9; the 2 of `el9.2` is only a counter. */
const DIST = /(?:^|\.)(?:el(\d+)(?:_(\d+))?|module\+el(\d+)\.(\d+))(?:[.+][\w.+]*)?$/;

export function redHatFixes(
  notices: readonly RedHatNotice[],
  release: string,
): (MakerFix & { day: string })[] {
  // prettier-ignore
  return notices.flatMap((n) => {
    const id = /^RH[SBE]A-\d{4}:\d+$/.exec(String(n.RHSA))?.[0];
    const day = /^\d{4}-\d\d-\d\d/.exec(String(n.released_on))?.[0];
    if (!id || !day || !Array.isArray(n.released_packages)) return [];
    if (n.released_packages.some((x) => OTHER_PRODUCT.test(String(x)))) return [];
    const cves = (Array.isArray(n.CVEs) ? n.CVEs : []).map(String).filter((c) => CVE.test(c));
    const by = new Map<string, MakerFix & { day: string }>();
    let first = '';
    for (const x of n.released_packages) {
      const [, name = '', epoch = '', version = '', rest = '', module] = RED_HAT_PACKAGE.exec(String(x)) ?? []; // prettier-ignore
      if (!name || DEBUG.test(name) ) continue;
      const [, plain, plainMinor, ofModule, moduleMinor] = DIST.exec(rest) ?? [];
      const [major, minor] = [plain ?? ofModule, plainMinor ?? moduleMinor];
      if (major !== release) continue;
      first ||= name;
      const fixed = `${epoch}:${version}-${rest}`;
      const key = `${fixed} ${module ?? ''}`;
      const fix = by.get(key) ?? {
        ...{ id, title: '', cves, fixed, names: [], day },
        ...(module ? { module } : {}),
        ...(minor ? { minor: Number(minor) } : {}),
      };
      if (!fix.names.includes(name)) fix.names.push(name);
      by.set(key, fix);
    }
    const severity = String(n.severity ?? '');
    const title = short(`${severity.charAt(0).toUpperCase()}${severity.slice(1)}: ${first}`);
    return [...by.values()].map((f) => ({ ...f, title }));
  });
}

/**
 * From when a newer minor version is there, what comes for the older one is only for those who stay
 * on it. That day follows from the notices for the newer one: a few, as a single one can be early.
 * Some are built for the older one and meant for all: then the newer one gets none for the same hole.
 */
export function markMinors<T extends MakerFix & { day: string }>(fixes: readonly T[]): T[] {
  const days = new Map<number, Map<string, string>>();
  for (const { minor, day, id } of fixes)
    if (minor !== undefined) days.set(minor, (days.get(minor) ?? new Map<string, string>()).set(id, day)); // prettier-ignore
  const from = [...days].flatMap(([minor, all]) => {
    const day = [...all.values()].sort()[4];
    return day ? [[minor, day] as const] : [];
  });
  /** `gmp-6.1.2-11.el8` names none: it is of the one that was the newest that day. */
  const minorOf = (f: T) =>
    f.minor ?? Math.max(0, ...from.filter(([, day]) => day <= f.day).map(([m]) => m));
  /** By name and hole: the newest minor version that got a repair. */
  const newest = new Map<string, number>();
  for (const f of fixes) {
    const minor = minorOf(f);
    for (const n of f.names)
      for (const c of f.cves) newest.set(`${n} ${c}`, Math.max(newest.get(`${n} ${c}`) ?? 0, minor)); // prettier-ignore
  }
  return fixes.map((f) => {
    const { minor, day, names, cves } = f;
    const marked = { ...f };
    delete marked.eus;
    if (minor === undefined) return marked;
    const next = from.filter(([m]) => m > minor).map(([, d]) => d).sort()[0]; // prettier-ignore
    const late = next !== undefined && day > next;
    const hasNewer = names.some((n) => cves.some((c) => newest.get(`${n} ${c}`)! > minor));
    return late && hasNewer ? { ...marked, eus: true as const } : marked;
  });
}

async function redHat(
  release: string,
  get: Get,
  before: KeptMakerList | null,
  now: number,
): Promise<KeptMakerList> {
  // prettier-ignore
  const since = RHEL_SINCE[release];
  if (!since) throw new Error('not known yet');
  const old = before?.until && now - (before.wholeAt ?? 0) < WHOLE_FRESH ? before : null;
  const after = old ? new Date(Date.parse(old.until!) - OVERLAP).toISOString().slice(0, 10) : since;
  const got: (MakerFix & { day: string })[] = [];
  let until = old?.until ?? since;
  for (let page = 1; page < 60; page++) {
    const text = (await get(`${RED_HAT}?after=${after}&per_page=${PAGE}&page=${page}`, 200 * MB)).toString('utf8'); // prettier-ignore
    const notices = JSON.parse(text) as RedHatNotice[];
    if (!Array.isArray(notices)) throw unexpected();
    got.push(...redHatFixes(notices, release));
    for (const n of notices) {
      const day = String(n.released_on).slice(0, 10);
      if (/^\d{4}-\d\d-\d\d$/.test(day) && day > until) until = day;
    }
    if (notices.length < PAGE) break;
  }
  const ids = new Set(got.map((f) => f.id));
  const kept = ((old?.fixes ?? []) as typeof got).filter((f) => !ids.has(f.id));
  const fixes = markMinors([...kept, ...got]);
  if (fixes.length < 100) throw unexpected();
  return { fixes, until, wholeAt: old?.wholeAt ?? now };
}

// ------------------------------------------------------------------ SLES and openSUSE

/**
 * The OVAL of SUSE, line by line, as it is up to 200 MB. A definition is one notice; its tests lead
 * to the name of a package and to the version below which it has the holes. Tumbleweed has no
 * notices, only the holes that a package has no more from a version on (`byHole`); elsewhere such
 * definitions just say how a package came with the system.
 */
export async function suseFixes(
  blocks: AsyncIterable<Buffer>,
  byHole = false,
): Promise<MakerFix[]> {
  const notices: { id: string; title: string; cves: string[]; tests: string[] }[] = [];
  const [objectOf, stateOf, nameOf, versionOf] = [new Map(), new Map(), new Map(), new Map()] as Map<string, string>[]; // prettier-ignore
  let notice: (typeof notices)[number] | null = null;
  let at = '';
  let whole = false;
  const line = (l: string) => {
    let m: RegExpExecArray | null;
    if (l.includes('<definition ')) notice = { id: '', title: '', cves: [], tests: [] };
    else if (l.includes('</definition>')) {
      if (notice?.id) notices.push(notice);
      else if (notice && byHole)
        for (const id of notice.cves) notices.push({ ...notice, id, title: '', cves: [id] });
      notice = null;
    } else if (notice) {
      if ((m = /<title>([^<]*)<\/title>/.exec(l)))
        notice.title = short(m[1]!.replaceAll('&amp;', '&'));
      else if ((m = /ref_id="([^"]+)"[^>]*source="([\w-]+)"/.exec(l))) {
        if (m[2] === 'CVE' && CVE.test(m[1]!)) notice.cves.push(m[1]!);
        else if (m[2] === 'SUSE-SU' && /^(?:open)?SUSE-[A-Z]+-\d{4}:[\d-]+$/.test(m[1]!)) notice.id = m[1]!; // prettier-ignore
      } else if ((m = /<criterion test_ref="([^"]+)"/.exec(l))) notice.tests.push(m[1]!);
    } else if ((m = /<rpminfo_(?:test|object|state) id="([^"]+)"/.exec(l))) at = m[1]!;
    else if ((m = /object_ref="([^"]+)"/.exec(l))) objectOf!.set(at, m[1]!);
    else if ((m = /state_ref="([^"]+)"/.exec(l))) stateOf!.set(at, m[1]!);
    else if ((m = /<name>([^<]+)<\/name>/.exec(l))) nameOf!.set(at, m[1]!);
    else if ((m = /<evr [^>]*operation="less than"[^>]*>([^<]+)</.exec(l)))
      versionOf!.set(at, m[1]!);
    else if (l.includes('</oval_definitions>')) whole = true;
  };
  let rest = '';
  for await (const b of blocks) {
    const lines = (rest + b.toString('latin1')).split('\n');
    rest = lines.pop()!;
    lines.forEach(line);
  }
  line(rest);
  if (!whole) throw unexpected();
  return notices.flatMap(({ tests, ...about }) => {
    const by = new Map<string, MakerFix>();
    for (const t of tests) {
      const name = nameOf!.get(objectOf!.get(t) ?? '');
      const fixed = versionOf!.get(stateOf!.get(t) ?? '');
      // Whether the system is the one it is about has no version.
      if (!name || !fixed) continue;
      const fix = by.get(fixed) ?? { ...about, fixed, names: [] };
      if (!fix.names.includes(name)) fix.names.push(name);
      by.set(fixed, fix);
    }
    return [...by.values()];
  });
}

const SUSE = 'https://ftp.suse.com/pub/projects/security/oval';
async function suse(maker: 'suse' | 'opensuse', release: string, get: Get): Promise<KeptMakerList> {
  const [major, minor] = release.split('.');
  const name =
    release === 'tumbleweed'
      ? 'opensuse.tumbleweed'
      : maker === 'opensuse'
        ? `opensuse.leap.${release}`
        : `suse.linux.enterprise.${major === '15' ? `15-sp${minor}` : release}`;
  const file = await get(`${SUSE}/${name}-patch.xml.gz`, 100 * MB);
  const zip = createGunzip();
  Readable.from([file])
    .on('error', (e) => zip.destroy(e))
    .pipe(zip);
  const fixes = await suseFixes(zip as AsyncIterable<Buffer>, release === 'tumbleweed');
  if (fixes.length < 100) throw unexpected();
  return { fixes };
}

export function fetchMakerList(
  maker: Maker,
  release: string,
  get: Get,
  before: KeptMakerList | null = null,
  now = Date.now(),
): Promise<KeptMakerList> {
  switch (maker) {
    case 'alpine':
      return alpine(release, get);
    case 'ubuntu':
      return ubuntu(release, get, before, now);
    case 'almalinux':
    case 'rocky':
      return rpm(maker, release, get);
    case 'fedora':
      return fedora(release, get);
    case 'rhel':
      return redHat(release, get, before, now);
    case 'suse':
    case 'opensuse':
      return suse(maker, release, get);
  }
}

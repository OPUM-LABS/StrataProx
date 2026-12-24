import { gunzipSync } from 'node:zlib';
import { KERNEL, type Maker, type MakerFix } from '../src/engine/makers.ts';
import { unbzip2 } from './bzip2.ts';

/** Fetches the lists of Alpine, Ubuntu, AlmaLinux and Rocky Linux and brings them into one form. */

export interface KeptMakerList {
  fixes: MakerFix[];
  known?: string[];
  /** When the names were fetched, if that is not each time. */
  knownAt?: number;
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
    const title = short(text('title').replaceAll('&amp;', '&'));
    const cves = [
      ...new Set(
        [...body!.matchAll(/<reference\b([^>]*)>/g)]
          .map((m) => attribute(m[1]!, 'id'))
          .filter((c) => CVE.test(c)),
      ),
    ];
    for (const [, collection] of body!.matchAll(/<collection\b[^>]*>(.*?)<\/collection>/gs)) {
      const module = /<module\b([^>]*)>/.exec(collection!)?.[1];
      const stream = module && `${attribute(module, 'name')}:${attribute(module, 'stream')}`;
      const by = new Map<string, MakerFix>();
      for (const [, p] of collection!.matchAll(/<package\b([^>]*)>/g)) {
        const [name, arch] = [attribute(p!, 'name'), attribute(p!, 'arch')];
        if (!name || !/^(?:x86_64|noarch)$/.test(arch)) continue;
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

const REPOSITORY = {
  almalinux: 'https://repo.almalinux.org/almalinux',
  rocky: 'https://dl.rockylinux.org/pub/rocky',
};
async function rpm(maker: 'almalinux' | 'rocky', release: string, get: Get) {
  const parts = await Promise.all(
    ['BaseOS', 'AppStream', 'CRB'].map(async (part) => {
      const at = `${REPOSITORY[maker]}/${release}/${part}/x86_64/os/`;
      const index = (await get(`${at}repodata/repomd.xml`, MB)).toString('utf8');
      const data = /<data type="updateinfo">.*?<\/data>/s.exec(index)?.[0] ?? '';
      const file = /href="(repodata\/[\w.-]+\.gz)"/.exec(data)?.[1];
      if (!file) throw unexpected();
      return rpmFixes(unpack(await get(at + file, 60 * MB)));
    }),
  );
  const fixes = rightStreams(parts.flat());
  if (fixes.length < 100) throw unexpected();
  return { fixes };
}

export const fetchMakerList = (
  maker: Maker,
  release: string,
  get: Get,
  before: KeptMakerList | null = null,
  now = Date.now(),
): Promise<KeptMakerList> =>
  maker === 'alpine'
    ? alpine(release, get)
    : maker === 'ubuntu'
      ? ubuntu(release, get, before, now)
      : rpm(maker, release, get);

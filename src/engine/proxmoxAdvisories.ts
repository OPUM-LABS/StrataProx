// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The security advisories of Proxmox, which are posts in its forum with a fixed form: subject,
 * date, packages, details, “Fixed in”, references. What does not follow it is kept as `unread`, so
 * that somebody looks at it: nothing is ever counted as safe for want of understanding. Pure.
 */

export interface AdvisoryFix {
  package: string;
  version: string;
  /** Only for this Debian release, `bookworm`; missing = not told. */
  release?: string;
}
export interface Advisory {
  /** PSA-2026-00148-1 */
  id: string;
  title: string;
  /** 2026-12-23 */
  date: string;
  url: string;
  cves: string[];
  /** Any of these versions or newer has the repair; several of one package are for several releases. */
  fixes: AdvisoryFix[];
  /** The packages it names, for those without a fix that could be read. */
  packages: string[];
}

export const ADVISORY_THREADS = {
  pve: 'proxmox-virtual-environment-security-advisories.149331',
  pbs: 'proxmox-backup-server-security-advisories.149332',
  pmg: 'proxmox-mail-gateway-security-advisories.149333',
  pom: 'proxmox-offline-mirror-security-advisories.149334',
  pdm: 'proxmox-datacenter-manager-security-advisories.179160',
} as const;
/** Without a single advisory in these the page looks different than expected. */
export const MUST_HAVE: readonly string[] = [ADVISORY_THREADS.pve, ADVISORY_THREADS.pbs];
export const FORUM = 'https://forum.proxmox.com';

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ' };
/** The text of a post, one line per line of it. */
const plain = (html: string) =>
  html
    .replace(/<(?:br|\/li|\/p|\/div|\/h\d)\b[^>]*>/g, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d: string, x: string, name: string) =>
      d
        ? String.fromCodePoint(Number(d))
        : x
          ? String.fromCodePoint(parseInt(x, 16))
          : (ENTITIES[name] ?? all),
    )
    .replace(/[\u200b\r]/g, '')
    .replace(/[ \t]+/g, ' ');

const NAME = '[a-z][a-z0-9.+-]*[a-z0-9+](?:\\(-[a-z]+\\))?';
/** `a, b >= 1.2-3`, `a (>= 1.2-3)` */
const FIX = new RegExp(`((?:${NAME},\\s*)*${NAME})\\s*\\(?\\s*(?:>=|≥)\\s*v?(\\d[^\\s,;)]*)`, 'g');
/** `pve-manager 9.1.5 (PVE 9.x)`, `libpve-storage-perl version 8.2.6`: a line of the list. */
const PLAIN_FIX = new RegExp(
  `^[ \\t]*(?:[-*•][ \\t]*)?(?:Package )?(${NAME}) (?:in )?(?:version )?v?(\\d[^\\s,;)]*)(?: or (?:later|newer)| \\(|[ \\t]*$)`,
  'gm',
);
/**
 * Of the kernel the version is in the name: `proxmox-kernel-6.17.13-7-pve(-signed)`. Its package
 * is the series, `proxmox-kernel-6.17`.
 */
const KERNEL = /\bproxmox-kernel-(\d+\.\d+)(\.\d+-\d+)(?:-bpo\d+)?-pve\b/g;
/** `proxmox-backup-client(-static)` is two packages. */
const both = (name: string) => {
  const m = /^(.*)\((-[a-z]+)\)$/.exec(name);
  return m ? [m[1]!, m[1]! + m[2]!] : [name];
};

/** Which release a line is about, by its words; both or none tell nothing. */
function releaseOf(line: string): string | undefined {
  const old = /bookworm|bpo12|\b(?:PVE|VE|PMG|Gateway) 8\b|\b(?:PBS|Backup Server) 3\b/i.test(line);
  const now = /trixie|\b(?:PVE|VE|PMG|Gateway) 9\b|\b(?:PBS|Backup Server) 4\b/i.test(line);
  return old === now ? undefined : old ? 'bookworm' : 'trixie';
}

function readFixes(part: string): AdvisoryFix[] {
  const lines = part.split('\n');
  // Without any `>=` the versions stand behind the names.
  const plainOnly = !lines.some((l) => l.replace(KERNEL, '').match(FIX));
  let section: string | undefined;
  const out: AdvisoryFix[] = [];
  for (const line of lines) {
    // “For Debian Bookworm based releases, like …:” is about the lines after it.
    if (/:\s*$/.test(line)) section = releaseOf(line);
    const release = releaseOf(line) ?? section;
    const add = (name: string, version: string) => {
      if (!out.some((f) => f.package === name && f.version === version))
        out.push({ package: name, version, ...(release ? { release } : {}) });
    };
    for (const m of line.matchAll(KERNEL)) add(`proxmox-kernel-${m[1]}`, `${m[1]}${m[2]}`);
    for (const m of line.replace(KERNEL, '').matchAll(plainOnly ? PLAIN_FIX : FIX))
      for (const name of m[1]!.split(/,\s*/).flatMap(both)) add(name, m[2]!.replace(/\.+$/, ''));
  }
  return out;
}

function readPost(text: string, url: string): Advisory | null {
  const head = /\bPSA-\d{4}-\d{5}-\d+\b:?\s*([^\n]*)/.exec(text);
  const id = /\bPSA-\d{4}-\d{5}-\d+\b/.exec(text)?.[0];
  const date = /\b(?:Advisory|Publication) date:\s*(\d{4}-\d{2}-\d{2})/i.exec(text)?.[1];
  // The first post of a thread explains it; one without a date is an answer to another one.
  if (!id || !head || !date) return null;
  const from = /^[ \t]*(?:Fixed(?: in| versions?| packages?)?|Fixes)\b[^\n:]*:/im.exec(text);
  const after = from ? text.slice(from.index + from[0].length) : '';
  const end = /^[ \t]*(?:References?|Mitigations?|Workarounds?|Timeline|EDIT)\b/im.exec(after);
  const part = end ? after.slice(0, end.index) : after;
  const fixes = readFixes(part);
  const named = /^[ \t]*Packages?(?:\(s\))?:([\s\S]*?)^[ \t]*Details\b/im.exec(text)?.[1] ?? '';
  return {
    id,
    title: head[1]!.trim(),
    date,
    url,
    cves: [...new Set(text.match(/\bCVE-\d{4}-\d{4,}\b/g) ?? [])],
    fixes,
    packages: [
      ...new Set(
        [...named.matchAll(new RegExp(NAME, 'g'))]
          .flatMap((m) => both(m[0]))
          .filter((n) => n.includes('-')),
      ),
    ],
  };
}

export interface AdvisoryPage {
  advisories: Advisory[];
  /** Pages of the thread. */
  pages: number;
}

/** null = this is not a page of such a thread, or it is built in another way now. */
export function readAdvisoryPage(html: string, thread: string): AdvisoryPage | null {
  const posts = html.split(/data-content="post-(?=\d+")/).slice(1);
  if (posts.length === 0) return null;
  const pages = [...html.matchAll(new RegExp(`${thread.replace('.', '\\.')}/page-(\\d+)`, 'g'))];
  return {
    advisories: posts.flatMap((p) => {
      const body = /<div class="bbWrapper">([\s\S]*?)<div class="js-selectToQuoteEnd/.exec(p)?.[1];
      const id = /^\d+/.exec(p)![0];
      return (body && readPost(plain(body), `${FORUM}/threads/${thread}/post-${id}`)) || [];
    }),
    pages: Math.max(1, ...pages.map((m) => Number(m[1]))),
  };
}

/** The newest version of each advisory: `PSA-2026-00019-2` takes the place of `-1`. */
export function newestAdvisories(all: readonly Advisory[]): Advisory[] {
  const by = new Map<string, Advisory>();
  const revision = (a: Advisory) => Number(a.id.split('-').at(-1));
  for (const a of all) {
    const key = a.id.replace(/-\d+$/, '');
    const known = by.get(key);
    if (!known || revision(a) > revision(known)) by.set(key, a);
  }
  return [...by.values()].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
}

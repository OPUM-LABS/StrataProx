// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * What is known about OPNsense, pfSense and the packages of FreeBSD both are built from: the list
 * `pkg audit` uses (VuXML), the advisories of OPNsense on GitHub, and the files of Netgate. Pure.
 */

/** Bounds of a range: `ge`, `gt`, `lt`, `le`, `eq`, with the version. All have to fit. */
export type Bound = readonly [op: string, version: string];
export interface FreeBsdHole {
  id: string;
  title: string;
  url: string;
  day: string;
  cves: string[];
  affects: { names: string[]; ranges: Bound[][] }[];
}
/** An advisory of OPNsense: each part with what is affected and what is repaired. */
export interface OpnNotice {
  id: string;
  title: string;
  url: string;
  day: string;
  cves: string[];
  parts: { affected: Bound[]; fixed: string[] }[];
}
export interface PfRange {
  edition: 'ce' | 'plus';
  op: '<' | '<=' | '=';
  version: string;
  /** Only with this package in an older version. */
  with?: { name: string; before: string };
  /** There is a condition no program can check. */
  read?: true;
}
export interface PfNotice {
  id: string;
  title: string;
  url: string;
  day: string;
  cves: string[];
  affects: PfRange[];
  /** The versions named as repaired, by edition. */
  fixed: { ce: string[]; plus: string[] };
  /** What it is about could not be told apart. */
  unread?: true;
}

const plain = (xml: string) =>
  xml
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
const inside = (xml: string, tag: string) =>
  [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => m[1]!);
const CVE = /CVE-\d{4}-\d{4,}/g;
const cvesIn = (text: string) => [...new Set(text.match(CVE) ?? [])];

/** One entry of VuXML; null = withdrawn, or not of this form. */
export function freeBsdHole(xml: string): FreeBsdHole | null {
  const vid = /<vuln vid="([0-9a-f-]{36})"/.exec(xml)?.[1];
  const affects = inside(xml, 'affects')[0];
  if (!vid || !affects) return null;
  const references = inside(xml, 'references')[0] ?? '';
  const cves = cvesIn(inside(references, 'cvename').join(' '));
  const own = plain(inside(references, 'freebsdsa')[0] ?? '');
  return {
    // The entry has no short name; one that stands for a single hole has the name of that.
    id: own ? `FreeBSD-${own}` : cves.length === 1 ? cves[0]! : `VuXML ${vid.slice(0, 8)}`,
    title: plain(inside(xml, 'topic')[0] ?? '').slice(0, 300),
    url: `https://vuxml.freebsd.org/freebsd/${vid}.html`,
    day: plain(inside(xml, 'entry')[0] ?? ''),
    cves,
    affects: inside(affects, 'package').map((p) => ({
      names: inside(p, 'name').map(plain),
      ranges: inside(p, 'range').map((r) =>
        [...r.matchAll(/<(lt|le|gt|ge|eq)>([^<]+)</g)].map((m) => [m[1]!, m[2]!.trim()] as const),
      ),
    })),
  };
}

const OPN = /(<=|>=|<|>|=)?\s*(\d{2}\.\d{1,2}(?:\.\d+)?(?:p\d+)?(?:_\d+)?)(?![\d.])/g;
const OPS: Record<string, string> = { '<=': 'le', '<': 'lt', '>=': 'ge', '>': 'gt', '=': 'eq' };
/** The advisories as GitHub hands them out; null = not that. */
export function opnNotices(json: string): OpnNotice[] | null {
  const all = JSON.parse(json) as unknown;
  if (!Array.isArray(all)) return null;
  return all.flatMap((x): OpnNotice[] => {
    const a = x as Record<string, unknown>;
    const s = (k: string) => (typeof a[k] === 'string' ? a[k] : '');
    if (!/^GHSA(?:-\w{4}){3}$/.test(s('ghsa_id')) || a.withdrawn_at || s('state') !== 'published') return []; // prettier-ignore
    const parts = Array.isArray(a.vulnerabilities) ? (a.vulnerabilities as Record<string, unknown>[]) : []; // prettier-ignore
    const versions = (v: unknown) => (typeof v === 'string' ? [...v.matchAll(OPN)] : []);
    return [
      {
        id: s('cve_id') || s('ghsa_id'),
        title: s('summary').slice(0, 300),
        url: `https://github.com/opnsense/core/security/advisories/${s('ghsa_id')}`,
        day: s('published_at').slice(0, 10),
        cves: cvesIn(s('cve_id')),
        parts: parts.map((p) => ({
          affected: versions(p.vulnerable_version_range).map((m) => [OPS[m[1] ?? '='] ?? 'eq', m[2]!] as const), // prettier-ignore
          fixed: versions(p.patched_versions).map((m) => m[2]!),
        })),
      },
    ];
  });
}

/** The names of the files on the page of Netgate. */
export const pfFiles = (html: string): string[] =>
  [...new Set([...html.matchAll(/\/downloads\/(pfSense-SA-\d\d_\d+\.[\w.-]+?)\.asc\b/g)].map((m) => m[1]!))]; // prettier-ignore

const VERSION = String.raw`\d+\.\d+(?:\.\d+)?(?:[-_]p?\d+)?`;
/** `2.3.2_1` is 2.3.2-p1. */
const pfVersion = (v: string) => v.replace(/_(\d)/, '-p$1');

/** One file of Netgate: a head of fixed form, then prose. */
export function pfNotice(text: string, file: string): PfNotice {
  const head = text.replace(/\r/g, '').split(/^(?:0|I)\.\s/m)[0]!;
  /** A line of the head with those below it that belong to it. */
  const field = (name: string) =>
    [...head.matchAll(new RegExp(`^${name}:[ \\t]*(.*(?:\\n[ \\t]+\\S.*)*)`, 'gm'))]
      .map((m) => m[1]!.split('\n').map((l) => l.trim()))
      .flat();
  const affects: PfRange[] = [];
  let odd = false;
  /** “… containing”, or a line of its own: about a package. */
  let open: PfRange | null = null;
  for (const line of field('Affects')) {
    const own = /^pfSense(?: (Plus|CE))?(?: software)?(?: versions?)? (?=[<>=\d])(.*)$/i.exec(line);
    if (own) {
      const edition = /plus/i.test(own[1] ?? '') ? 'plus' : 'ce';
      const bounds = [...own[2]!.matchAll(new RegExp(`(<=|<)\\s*(${VERSION})`, 'g'))];
      const exact = new RegExp(`^(${VERSION})(?!\\.x)(.*)$`).exec(own[2]!);
      open = null;
      for (const [, op, v] of bounds)
        affects.push((open = { edition, op: op as '<', version: pfVersion(v!) }));
      if (bounds.length === 0 && exact)
        affects.push((open = { edition, op: '=', version: pfVersion(exact[1]!), ...(exact[2]!.trim() ? { read: true as const } : {}) })); // prettier-ignore
      if (!/containing$/.test(line)) open = null;
      else if (open) open.read = true;
      if (bounds.length === 0 && !exact) odd = true;
      continue;
    }
    const about = /^(pfSense-[\w-]+)(?: base)?(?: package)?(?: versions?)? < ([\w.]+)$/.exec(line);
    if (about && open) {
      open.with = { name: about[1]!, before: about[2]! };
      delete open.read;
      open = null;
    } else if (!affects.some((a) => a.read)) odd = true;
  }
  const fixed: PfNotice['fixed'] = { ce: [], plus: [] };
  for (const line of field('Corrected'))
    for (const m of line.matchAll(new RegExp(`(?<![\\w.])(${VERSION})(?![\\w.]*x\\b|[-_.]?[pP]?X|\\.\\d)`, 'gi'))) // prettier-ignore
      if (/pfSense|for Plus|for CE/.test(line)) fixed[/Plus/.test(line) ? 'plus' : 'ce'].push(pfVersion(m[1]!)); // prettier-ignore
  return {
    id: file,
    title: field('Topic').join(' ').slice(0, 300),
    url: `https://docs.netgate.com/downloads/${file}.asc`,
    day: /\d{4}-\d\d-\d\d/.exec(field('Announced').join(' '))?.[0] ?? `20${/SA-(\d\d)/.exec(file)?.[1] ?? '00'}-01-01`, // prettier-ignore
    cves: cvesIn(head),
    affects,
    fixed,
    ...(affects.length === 0 || (odd && affects.every((a) => a.read)) ? { unread: true as const } : {}), // prettier-ignore
  };
}

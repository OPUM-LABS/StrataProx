// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The advisories of the makers of NAS, as they publish them. Read is only what a program can be sure
 * of; the rest is kept as it is, so that somebody can be sent there. Pure.
 */

export interface NasNotice {
  id: string;
  title: string;
  url: string;
  /** The day it was published, or last changed. */
  day: string;
  cves: string[];
  /** Synology: a row for each product. */
  rows?: { product: string; severity: string; fix: string }[];
  /**
   * QNAP: its table as running text, as it comes without its cells; `list`: older ones only name the
   * versions that are repaired. Without both, no program can tell which versions it is about.
   */
  text?: string;
  list?: string;
  /** Nothing is affected, or nothing has to be done. */
  none?: true;
  /** Its page looks different than all others, so nobody knows what it is about. */
  unread?: true;
}

/** TrueNAS: one hole in one version of the system. */
export interface TrueNasHole {
  cve: string;
  /** The version it is about, and the one that has the repair ('' = none yet). */
  version: string;
  fixed: string;
  risk: 'Low' | 'Medium' | 'High' | 'Critical';
  part: string;
  title: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', ndash: '–', mdash: '—', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', apos: "'" }; // prettier-ignore
const plain = (html: string): string =>
  html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(#x?[0-9a-f]+|\w+);/gi, (all, e: string) => {
      if (!e.startsWith('#')) return ENTITIES[e.toLowerCase()] ?? all;
      const n = /^#x/i.test(e) ? Number.parseInt(e.slice(2), 16) : Number(e.slice(1));
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ' ';
    })
    .replace(/[\s\u00a0]+/g, ' ')
    .trim();
const cvesIn = (text: string) => [...new Set(text.match(/CVE-\d{4}-\d{4,7}/g) ?? [])];
const SYNOLOGY = 'https://www.synology.com/en-global/security/advisory/';

/** What there is, from the feed: the pages are fetched one by one. */
export function synologyFeed(xml: string): { key: string; id: string; day: string }[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, item]) => {
    const key = /<link>[^<]*\/(Synology_SA_\d\d_\d+)<\/link>/.exec(item!)?.[1];
    const at = Date.parse(/<pubDate>([^<]*)<\/pubDate>/.exec(item!)?.[1] ?? '');
    return key && at
      ? [{ key, id: key.replace(/_(\d\d)_(\d+)$/, '-$1:$2').replace('_', '-'), day: new Date(at).toISOString().slice(0, 10) }] // prettier-ignore
      : [];
  });
}

/** null = the page looks different than all the others do. */
export function synologyPage(html: string, key: string): NasNotice | null {
  const table = [...html.matchAll(/<table[\s\S]*?<\/table>/g)]
    .map(([t]) =>
      [...t.matchAll(/<tr[\s\S]*?<\/tr>/g)].map(([r]) =>
        [...r.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => plain(c[1]!)),
      ),
    )
    .find((rows) => rows[0]?.[0] === 'Product' && /^Fixed Release/.test(rows[0][2] ?? ''));
  const text = plain(html);
  const [, id, title] = /(Synology-SA-\d\d:\d+) (.{1,200}?) Publish Time/.exec(text) ?? [];
  const day = /Last Updated: (\d{4}-\d\d-\d\d)/.exec(text)?.[1];
  if (!table || !id || !day || id !== key.replace(/_(\d\d)_(\d+)$/, '-$1:$2').replace('_', '-'))
    return null;
  const rows = table
    .slice(1)
    .filter((r) => r[0])
    .map(([product = '', severity = '', fix = '']) => ({ product, severity, fix }));
  // “The vulnerability documented by this CVE requires no customer action to resolve.”
  const none = rows.length === 0 && /requires no customer action/.test(text);
  return rows.length > 0 || none
    ? {
        id,
        title: title!,
        url: SYNOLOGY + key,
        day,
        cves: cvesIn(text),
        rows,
        ...(none ? { none } : {}),
      }
    : null;
}

/** All of QNAP come in one file. */
export function qnapNotices(json: string): NasNotice[] {
  const { items } = JSON.parse(json) as { items?: unknown };
  return (Array.isArray(items) ? items : []).flatMap((x: Record<string, unknown>) => {
    const s = (k: string) => (typeof x[k] === 'string' ? x[k] : '');
    const id = /^QSA-\d\d-\d+$/.exec(s('bulletin_id'))?.[0];
    const day = /^\d{4}-\d\d-\d\d/.exec(s('last_update_date') || s('publication_date'))?.[0];
    if (!id || !day) return [];
    const text = plain(s('summary'));
    // The table stands between its head and what to do.
    const between = (from: RegExpExecArray | undefined | null) => {
      const rest = from ? text.slice(from.index + from[0].length) : '';
      const end = rest.search(/ ?(?:Recommendation|Mitigation|Note:|Updating |To fix )/);
      return (end < 0 ? rest : rest.slice(0, end)).trim();
    };
    const table = between([...text.matchAll(/Affected [Pp]roducts? ?(?:Status ?)?Fixed [Vv]ersions?/g)].at(-1)); // prettier-ignore
    const list = between(
      /fixed (?:the|this|these) [^:]{0,120}?following[^:]{0,120}?:/i.exec(text) ??
        /fixed (?:the|this|these) (?:issues?|vulnerabilit\w+) in /i.exec(text),
    );
    return [
      {
        ...{ id, title: plain(s('title')), day },
        url: `https://www.qnap.com/en/security-advisory/${id.toLowerCase()}`,
        cves: cvesIn(`${s('cve_list')} ${text}`),
        ...(table ? { text: table } : /\d/.test(list) ? { list } : {}),
        ...(/^(?:Not Affected|None)$/.test(s('severity')) || s('status') === 'Not Affected' ? { none: true as const } : {}), // prettier-ignore
      },
    ];
  });
}

const RISKS = ['Low', 'Medium', 'High', 'Critical'] as const;
/** Without what TrueNAS calls a false alarm. `versions`: all that were looked into. */
export function trueNasHoles(json: string): { versions: string[]; holes: TrueNasHole[] } {
  const all = JSON.parse(json) as unknown;
  const versions = new Set<string>();
  const holes = (Array.isArray(all) ? all : []).flatMap((x: Record<string, unknown>) => {
    const s = (k: string) => (typeof x[k] === 'string' ? x[k].trim() : '');
    const version = s('productVersionImpacted').replace(/^CORE-/, '');
    const cve = /^CVE-\d{4}-\d{4,7}$/.exec(s('reference'))?.[0];
    if (!/^\d+\.\d/.test(version)) return [];
    versions.add(version);
    const told = s('truenasSecurityRisk');
    if (!cve || /false positive/i.test(`${told} ${s('productVersionResolvedIn')}`)) return [];
    const part = plain(s('component'));
    return [
      {
        ...{ cve, version, part: part.slice(0, 120), title: plain(s('description')).slice(0, 300) },
        // “Dragonfish 24.10”, “CORE-13.3-U2”, but not “Pending (kernel 6.18.66)” or “partial fix in …”.
        fixed: /pending|partial|not yet/i.test(s('productVersionResolvedIn')) ? '' : (/\d+\.\d[\w.-]*/.exec(s('productVersionResolvedIn'))?.[0] ?? ''), // prettier-ignore
        // Not rated is not harmless.
        risk: RISKS.find((r) => r === told) ?? 'Medium',
      },
    ];
  });
  return { versions: [...versions], holes };
}

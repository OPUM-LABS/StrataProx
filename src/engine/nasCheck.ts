// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CheckedMachine, Hole } from '../model/securityFacts.ts';
import { Findings, rate } from './findings.ts';
import type { NasNotice, TrueNasHole } from './nasNotices.ts';
import type { NasApp, NasFacts } from './nasRead.ts';

/**
 * Which advisories of its maker concern a NAS and its apps. Where a program cannot tell, it says so:
 * the advisory is then one to read, never one that was dealt with. Pure.
 */

export interface NasLists {
  synology?: readonly NasNotice[];
  qnap?: readonly NasNotice[];
  truenas?: { versions: readonly string[]; holes: readonly TrueNasHole[] };
}
type Ratings = Parameters<typeof rate>[1];
type Got =
  { state: 'update' | 'newer' | 'waiting'; fixed?: string } | 'fine' | 'look' | 'older' | null;
type Checked = Pick<CheckedMachine, 'findings' | 'minor' | 'elsewhere' | 'checked'> & {
  unknown?: 'list' | 'release';
  /** Since when the maker names its version no more. */
  quietSince?: string;
  look: { id: string; title: string; url: string }[];
};

/** Numbers one after the other; what is not told counts as 0. */
export function compareNumbers(a: string, b: string): number {
  const split = (v: string) => (v.match(/\d+/g) ?? []).map(Number);
  const [x, y] = [split(a), split(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return Math.sign(d);
  }
  return 0;
}

/** A line of versions the maker has not named for so long is no longer looked after. */
const QUIET = 548 * 24 * 3600_000;

// ------------------------------------------------------------------ Synology

/** Of DSM the number of the build counts: 7.3-81180 is older than 7.3.2-86009. */
const buildOf = (dsm: string) => /-(\d+(?:-\d+)?)$/.exec(dsm)?.[1] ?? '';
const releaseOf = (dsm: string) => dsm.split('-')[0]!;
const lineOf = (release: string) => release.split('.').slice(0, 2).join('.');
const NO_FIX = /^(?:Will not fix|No fix)/i;

/** `7.2` stands for 7.2.1 too, unless that has a row of its own. */
function rowFor<T extends { release: string }>(rows: readonly T[], release: string): T | undefined {
  return rows
    .filter((r) => release === r.release || release.startsWith(`${r.release}.`))
    .sort((a, b) => b.release.length - a.release.length)[0];
}

function askDsm(notice: NasNotice, installed: string): Got {
  const rows = notice.rows!.flatMap((r) => {
    const release = /^DSM (\d+\.\d+(?:\.\d+)?)$/.exec(r.product)?.[1];
    return release ? [{ ...r, release }] : [];
  });
  if (rows.length === 0) return null;
  const release = releaseOf(installed);
  const newest = () =>
    rows
      .filter((r) => compareNumbers(r.release, release) > 0)
      .flatMap((r) => fixesOf(r.fix, installed))
      .sort((a, b) => compareNumbers(buildOf(a), buildOf(b)))[0];
  const mine = rowFor(rows, release);
  if (!mine) {
    // 7.2 without a row of its own, but 7.2.1 has one: the way to the repair leads there.
    const later = rows.some((r) => lineOf(r.release) === lineOf(release) && !/^Not affected/i.test(r.severity)); // prettier-ignore
    const fixed = later && newest();
    return fixed ? { state: 'newer', fixed } : null;
  }
  if (/^Not affected/i.test(mine.severity)) return 'fine';
  if (NO_FIX.test(mine.fix)) {
    const fixed = newest();
    return fixed ? { state: 'newer', fixed } : { state: 'waiting' };
  }
  const fixes = fixesOf(mine.fix, installed);
  if (fixes.length === 0) return /^(?:Ongoing|Pending)/i.test(mine.fix) ? { state: 'waiting' } : 'look'; // prettier-ignore
  const exact = fixes.filter((f) => releaseOf(f) === release);
  const got = against(buildOf(installed), exact.length > 0 ? exact : fixes, buildOf);
  return typeof got === 'object' && got?.fixed && lineOf(releaseOf(got.fixed)) !== lineOf(release)
    ? { ...got, state: 'newer' }
    : got;
}

/** With several repairs for one version it is only sure above all, or below all of them. */
function against(installed: string, fixes: readonly string[], of = (v: string) => v): Got {
  const older = fixes.filter((f) => compareNumbers(installed, of(f)) < 0);
  if (older.length === 0) return 'fine';
  return older.length === fixes.length
    ? { state: 'update', fixed: [...fixes].sort((a, b) => compareNumbers(of(a), of(b)))[0]! }
    : 'look';
}

/** “Upgrade to 3.0.4-21435 or above. (DSM 7.2 or above) Upgrade to 2.4.8-10948 or above. (DSM 7.0 – 7.1)” */
function fixesOf(text: string, dsm: string): string[] {
  const release = releaseOf(dsm);
  return text
    .split(/(?=Upgrade (?:DSM [\d.]+ )?to )/)
    .flatMap((part) => {
      const fix = /^Upgrade (?:DSM [\d.]+ )?to (\d[\w.-]*\d)/.exec(part)?.[1];
      if (!fix) return [];
      const about = /\((DSM [^)]*)\)/.exec(part)?.[1];
      if (!about) return [fix];
      const [low, high] = about.match(/\d+\.\d+(?:\.\d+)?/g) ?? [];
      const within = (v: string) => release === v || release.startsWith(`${v}.`);
      if (!low || /Enterprise/.test(about)) return [];
      if (/or above/.test(about)) return within(low) || compareNumbers(release, low) >= 0 ? [fix] : [];
      if (high) return within(high) || (compareNumbers(release, low) >= 0 && compareNumbers(release, high) <= 0) ? [fix] : []; // prettier-ignore
      return within(low) ? [fix] : [];
    }); // prettier-ignore
}

const nameOf = (name: string) =>
  name
    .replace(/^Synology /i, '')
    .trim()
    .toLowerCase();

function askSynologyApp(notice: NasNotice, app: NasApp, dsm: string): Got {
  const release = releaseOf(dsm);
  const rows = notice.rows!.flatMap((r) => {
    const [, name = '', on = '', of = ''] = /^(.*?)(?: for (DSM|SRM|BeeStation OS|DSM Enterprise) ([\d.]+))?$/.exec(r.product) ?? []; // prettier-ignore
    return nameOf(name) === nameOf(app.name) && (!on || on === 'DSM') ? [{ ...r, release: of }] : []; // prettier-ignore
  });
  if (rows.length === 0) return null;
  const mine = rowFor(rows.filter((r) => r.release), release) ?? rows.find((r) => !r.release); // prettier-ignore
  // Its maker names this app only for other versions of DSM.
  if (!mine) return rows.some((r) => lineOf(r.release) === lineOf(release)) ? 'look' : null;
  if (/^Not affected/i.test(mine.severity)) return 'fine';
  if (NO_FIX.test(mine.fix) || /^(?:Ongoing|Pending)/i.test(mine.fix)) return { state: 'waiting' };
  const fixes = fixesOf(mine.fix, dsm);
  return fixes.length === 0 ? 'look' : against(app.version, fixes);
}

// ------------------------------------------------------------------ QNAP

interface QnapRow {
  /** `5.2.x`, `5.2.7`, and whether everything before it counts too. */
  about: string;
  earlier: boolean;
  /** For these systems only: “QTS 5.2.x, QuTS hero h5.2.x”. */
  only: string;
  fixed: string | null;
  fine: boolean;
}
const SYSTEM = /^(?:QTS|QuTS hero|QuTScloud)$/;
const escaped = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The rows of one product. The cells come without anything between them, but each begins with the
 * name of the product: “QTS 5.2.xQTS 5.2.8.3350 build 20251216 and later”. null = not named at all.
 */
export function qnapRows(given: string, product: string): QnapRow[] | 'look' | null {
  const isSystem = SYSTEM.test(product);
  const text = given
    .replace(/(?<=later|\d{8}) (?:QTS|QuTS)[^()]*? not affected\.?/g, '')
    // “Download Station 5.10.x (for QTS 5.2.1)” is about the app.
    .replace(isSystem ? /\(for [^)]*\)/gi : /$^/, '');
  const name = escaped(product)
    .replace(/ /g, ' ?')
    .replace(/^QuTScloud$/, 'QuTS ?cloud');
  const one = new RegExp(
    `${name}(?: version)? ?[hc]?(\\d+(?:\\.\\d+)*(?:\\.x)?)((?: ?\\([^)]*\\))*)( build \\d{8})?((?: and (?:earlier|later))*)`,
    'gi',
  );
  const cells = [...text.matchAll(one)].map((m, i, all) => ({
    version: m[1]! + (m[3] ?? ''),
    notes: m[2] ?? '',
    later: /later/i.test(m[4] ?? ''),
    earlier: /earlier/i.test(m[4] ?? ''),
    after: text.slice(m.index + m[0].length, all[i + 1]?.index).trim(),
  }));
  if (cells.length === 0) return null;
  // A column of its own that says on which systems an app runs.
  if (
    isSystem &&
    cells.every((c) => !c.later && !c.version.includes('build')) &&
    /and later/.test(text)
  )
    return null;
  const rows: QnapRow[] = [];
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i]!;
    if (c.later) return 'look';
    const only = /for ([^)]*)/i.exec(c.notes)?.[1] ?? '';
    const row = { about: c.version, earlier: c.earlier, only };
    if (/^Not affected/i.test(c.after)) rows.push({ ...row, fixed: null, fine: true });
    else if (/^(?:Fixing|Ongoing|Investigating|Pending|In progress|To be)/i.test(c.after))
      rows.push({ ...row, fixed: null, fine: false });
    else {
      const f = cells[++i];
      if (!f || f.earlier) return 'look';
      const day = /\((\d{4})\/(\d\d)\/(\d\d)\)/.exec(f.notes);
      rows.push({ ...row, fixed: f.version + (day && !f.version.includes('build') ? ` build ${day.slice(1).join('')}` : ''), fine: false }); // prettier-ignore
    }
  }
  return rows;
}

/**
 * Older ones only name what is repaired: “QTS 5.0.1.2346 build 20230322 and laterQTS 4.5.4…”, and of
 * apps “QTS 4.5.4: QUSBCam2 1.1.4 (2021/07/30) and later”. Each stands for its line of versions.
 */
export function qnapFixes(list: string, product: string): QnapRow[] | null {
  const name = escaped(product)
    .replace(/ /g, ' ?')
    .replace(/^QuTScloud$/, 'QuTS ?cloud');
  const one = new RegExp(
    `(?:((?:QTS|QuTS ?hero|QuTS ?cloud) [hc]?\\d+\\.\\d+(?:\\.\\d+)?): ?)?${name}(?: version)? ?[hc]?(\\d+(?:\\.\\d+)*)(?: ?\\( ?(\\d{4})/(\\d\\d)/(\\d\\d) ?\\)|( build \\d{8}))?( ?:)?`,
    'gi',
  );
  const all = [...list.matchAll(one)].filter((m) => !m[7]);
  if (all.length === 0) return null;
  const lines = all.map((m) => lineOf(m[2]!));
  return all.map(([, only = '', version = '', y, m, d, build = ''], i) => ({
    // 4.3.3, 4.3.4 and 4.3.6 are looked after side by side.
    about:
      SYSTEM.test(product) && lines.filter((l) => l === lines[i]).length > 1
        ? version.split('.').slice(0, 3).join('.')
        : `${lineOf(version)}.x`,
    ...{ earlier: false, only, fine: false },
    fixed: version + (y ? ` build ${y}${m}${d}` : build),
  }));
}

/** The system a row of an app is for: this one, else the next one below it. */
function forSystem(rows: QnapRow[], system: { name: string; version: string }): QnapRow[] {
  const same = (n: string) => n.replace(/ /g, '').toLowerCase() === system.name.replace(/ /g, '').toLowerCase(); // prettier-ignore
  const line = lineOf(system.version);
  const of = (r: QnapRow) =>
    [...r.only.matchAll(/(QTS|QuTS ?hero|QuTS ?cloud) [hc]?(\d+\.\d+)/gi)].flatMap(([, n, v]) =>
      same(n!) && compareNumbers(v!, line) <= 0 ? [v!] : [],
    );
  if (rows.every((r) => !/QTS|QuTS/i.test(r.only))) return rows;
  const best = rows.flatMap(of).sort(compareNumbers).at(-1);
  return rows.filter(
    (r) => !/QTS|QuTS/i.test(r.only) || (best !== undefined && of(r).includes(best)),
  );
}

/** null = the repair names a build, but the NAS did not tell its own. */
function compareQnap(installed: string, fixed: string): number | null {
  const [x = '', dayA = ''] = installed.split(' build ');
  const [y = '', dayB = ''] = fixed.split(' build ');
  const long = Math.min(x.split('.').length, y.split('.').length);
  const head = (v: string) => v.split('.').slice(0, long).join('.');
  const first = compareNumbers(head(x), head(y));
  if (first !== 0) return first;
  if (dayA && dayB) return Math.sign(Number(dayA) - Number(dayB));
  // “h5.2.9” stands for every build of it, but 5.2.9 need not be 5.2.9.3499 yet.
  const rest = y.split('.').slice(long).map(Number);
  return rest.some((n) => n > 0) ? null : 0;
}

function askQnap(
  notice: NasNotice,
  product: string,
  installed: string,
  system: { name: string; version: string } | null,
): Got {
  // prettier-ignore
  const all = notice.list ? qnapFixes(notice.list, product) : qnapRows(notice.text ?? '', product);
  if (all === null || all === 'look') return all;
  const rows = system ? forSystem(all, system) : all;
  const plainVersion = installed.split(' build ')[0]!;
  const line = lineOf(plainVersion);
  const patch = plainVersion.split('.').slice(0, 3).join('.');
  const exact = !system && rows.some((r) => r.about === patch);
  const fits = (r: QnapRow) => {
    if (exact) return r.about === patch;
    const about = r.about.split(' build ')[0]!;
    if (r.earlier && compareNumbers(plainVersion, about.replace(/x$/, '99999')) <= 0) return true;
    if (about.endsWith('.x')) return `${plainVersion}.`.startsWith(about.slice(0, -1));
    return lineOf(about) === line;
  };
  const mine = rows.filter(fits);
  if (rows.length === 0) return null;
  if (mine.length === 0 && system)
    // Between what was looked at and the repair: 2.3.0, when 2.2.x is repaired with 2.3.1.
    mine.push(
      ...rows.filter(
        (r) =>
          r.fixed &&
          compareNumbers(plainVersion, r.about) > 0 &&
          (compareQnap(installed, r.fixed) ?? 0) < 0,
      ),
    );
  if (mine.length === 0) {
    // An app has one line: what is older than all that is named was not looked at any more.
    const older = system && rows.every((r) => !r.fine && compareNumbers(plainVersion, r.about) < 0);
    return older ? 'older' : null;
  }
  let got: Got = 'fine';
  for (const r of mine) {
    if (r.fine) continue;
    if (r.fixed === null) return { state: 'waiting' };
    const c = compareQnap(installed, r.fixed);
    if (c === null) return 'look';
    if (c >= 0) continue;
    const state = lineOf(r.fixed) === line || system ? 'update' : 'newer';
    if (
      got === 'fine' ||
      (typeof got === 'object' && got && compareNumbers(r.fixed, got.fixed!) > 0)
    )
      got = { state, fixed: r.fixed };
  }
  return got;
}

// ------------------------------------------------------------------ all of them

function checkNotices(
  facts: NasFacts,
  notices: readonly NasNotice[],
  ratings: Ratings,
  now: number,
): Checked {
  // prettier-ignore
  const out = new Findings(compareNumbers);
  const look = new Map<string, NasNotice>();
  /** About a newer line of an app: only worth a word where nothing asks for an update anyway. */
  const older: { name: string; n: NasNotice }[] = [];
  const named = new Set<string>();
  const synology = facts.maker === 'synology';
  const line = lineOf(releaseOf(facts.version));
  let last = '';
  for (const n of notices) {
    if (n.none) continue;
    if (n.unread) {
      if (now - Date.parse(n.day) < QUIET) look.set(n.id, n);
      continue;
    }
    const hole: Hole = {
      ...{ id: n.id, title: n.title, url: n.url },
      ...(n.cves.length > 0 ? { cves: n.cves } : {}),
      ...rate(n.cves, ratings),
    };
    const take = (name: string, version: string, got: Got) => {
      if (got === 'look') look.set(n.id, n);
      else if (got === 'older') older.push({ name, n });
      else if (got && got !== 'fine') out.add(name, version, facts.maker, got, hole);
    };
    const own = synology ? askDsm(n, facts.version) : askQnap(n, facts.system, facts.version, null);
    take(facts.system, facts.version, own);
    const rows = synology
      ? null
      : n.list
        ? qnapFixes(n.list, facts.system)
        : qnapRows(n.text ?? '', facts.system);
    const names = synology
      ? n.rows!.some((r) => r.product === `DSM ${line}` || r.product.startsWith(`DSM ${line}.`))
      : Array.isArray(rows) &&
        rows.some((r) => lineOf(r.about) === line || r.about === `${line}.x`);
    if (names && n.day > last) last = n.day;
    for (const app of facts.apps ?? []) {
      const got = synology
        ? askSynologyApp(n, app, facts.version)
        : askQnap(n, app.name, app.version, { name: facts.system, version: facts.version });
      if (got) named.add(app.name);
      take(app.name, app.version, got);
    }
    if (synology || n.text || n.list) continue;
    // “All QNAP x86-based NAS models”: about all of them, but without a version.
    const about = /\bQTS\b|QuTS|Linux Kernel|Ransomware|Miner/i.test(n.title);
    if (about && now - Date.parse(n.day) < QUIET) look.set(n.id, n);
    else if (facts.apps?.some((a) => n.title.includes(a.name))) look.set(n.id, n);
  }
  const updates = new Set(out.all().flatMap((f) => (f.state === 'waiting' ? [] : [f.package])));
  for (const { name, n } of older) if (!updates.has(name)) look.set(n.id, n);
  const elsewhere = (facts.apps ?? []).filter((a) => a.foreign && !named.has(a.name));
  return {
    findings: out.all(),
    minor: 0,
    elsewhere: elsewhere.map((a) => a.name).sort(),
    checked: 1 + (facts.apps?.length ?? 0) - elsewhere.length,
    look: [...look.values()].map(({ id, title, url }) => ({ id, title, url })),
    ...(last && now - Date.parse(last) > QUIET ? { quietSince: last } : {}),
    ...(last ? {} : { quietSince: '' }),
  };
}

const trainOf = (v: string) => v.split(/[.-]/).slice(0, 2).join('.');

function checkTrueNas(
  facts: NasFacts,
  lists: NonNullable<NasLists['truenas']>,
  ratings: Ratings,
): Checked {
  // prettier-ignore
  const out = new Findings(compareNumbers);
  const none = { minor: 0, elsewhere: [], checked: 1, look: [] };
  // Each version is looked into by itself, so nothing can be said about one that is not there.
  if (!lists.versions.includes(facts.version)) return { ...none, checked: 0, findings: [], unknown: 'release' }; // prettier-ignore
  const minor = new Set<string>();
  for (const h of lists.holes) {
    if (h.version !== facts.version) continue;
    const fixed = h.fixed && compareNumbers(h.fixed, facts.version) > 0 ? h.fixed : '';
    const rating = rate([h.cve], ratings);
    if (!fixed && h.risk === 'Low' && !rating.attacked) {
      minor.add(h.cve);
      continue;
    }
    out.add(
      facts.system,
      facts.version,
      'truenas',
      fixed
        ? { state: trainOf(fixed) === trainOf(facts.version) ? 'update' : 'newer', fixed }
        : { state: 'waiting' },
      { id: h.cve, title: `${h.part}: ${h.title}`, ...rating, url: `https://nvd.nist.gov/vuln/detail/${h.cve}` }, // prettier-ignore
    );
  }
  return { ...none, findings: out.all(), minor: minor.size };
}

export function checkNas(facts: NasFacts, lists: NasLists, ratings: Ratings, now: number): Checked {
  const nothing = { findings: [], minor: 0, elsewhere: [], checked: 0, look: [] };
  if (facts.maker === 'truenas')
    return lists.truenas ? checkTrueNas(facts, lists.truenas, ratings) : { ...nothing, unknown: 'list' }; // prettier-ignore
  const notices = lists[facts.maker];
  return notices ? checkNotices(facts, notices, ratings, now) : { ...nothing, unknown: 'list' };
}

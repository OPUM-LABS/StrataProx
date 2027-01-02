// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { get as getHttps } from 'node:https';
import type { IncomingMessage } from 'node:http';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, gunzipSync, gzipSync } from 'node:zlib';
import {
  ADVISORY_THREADS,
  MUST_HAVE,
  type Advisory,
  FORUM,
  newestAdvisories,
  readAdvisoryPage,
} from '../src/engine/proxmoxAdvisories.ts';
import {
  DEBIAN_RELEASES,
  debianHole,
  type DebianHole,
  type SecurityLists,
} from '../src/engine/securityCheck.ts';
import type { MakerFix, MakerList, makerOf } from '../src/engine/makers.ts';
import type { ListId, ListState } from '../src/lib/serviceTypes.ts';
import type { KnownAttack } from '../src/engine/handDevices.ts';
import { NAS_MAKERS, type NasMaker } from '../src/engine/nasRead.ts';
import { fetchMakerList, type KeptMakerList } from './makerLists.ts';
import {
  fetchFirewallList,
  firewallCves,
  type FirewallKey,
  firewallListsOf,
  type KeptFirewall,
} from './firewallLists.ts';
import { fetchNasList, type KeptNas, nasCves, nasListOf } from './nasLists.ts';
import { readPrivate, writePrivate } from './privateFile.ts';

/**
 * The public lists of known holes. They are downloaded whole and compared here, so nobody outside
 * learns which packages somebody has. They lie in `security/` of the data folder as they came.
 */

const TRACKER = 'https://security-tracker.debian.org/tracker/data/json';
const ATTACKED =
  'https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json';
/** Before December 2026 there were only the numbers, in `attacked.json`. */
const ATTACKS = 'attacks.json';
const LIKELY = 'https://epss.empiricalsecurity.com/epss_scores-current.csv.gz';
const sourcesUrl = (release: string, part: string) =>
  `https://deb.debian.org/debian/dists/${release}/${part}/source/Sources.gz`;
/** What Debian itself keeps in its repository, with the firmware. */
const PARTS = ['main', 'contrib', 'non-free', 'non-free-firmware'];

const HOUR = 3600_000;
const OVERDUE = 3 * 24 * HOUR;
/** Once a night is enough; the time of the read moves a little. */
const FRESH = 20 * HOUR;
/** New source packages in a stable release are rare. */
const SOURCES_FRESH = 30 * 24 * HOUR;
/** Old pages of advisories change when one is corrected. */
const PAGES_FRESH = 14 * 24 * HOUR;
type MakerRelease = NonNullable<ReturnType<typeof makerOf>>;
/** A container says itself what it is; nobody has more than that. */
const MAX_MAKERS = 20;
/** For one download; the largest takes seconds. */
const LONGEST = 5 * 60_000;
const MAX_BYTES = 300 * 1024 * 1024;

export interface Download {
  /** The body as it came over the line, and whether it is compressed. */
  body: Readable;
  gzip: boolean;
}
export type Fetch = (url: string) => Promise<Download>;

/** With `Accept-Encoding`, and without undoing it: the tracker is 18 MB instead of 105. */
export const download: Fetch = (url) =>
  new Promise((resolve, reject) => {
    const ask = (at: string, left: number) => {
      const request = getHttps(
        at,
        {
          headers: { 'Accept-Encoding': 'gzip', 'User-Agent': 'StrataProx' },
          timeout: 60_000,
        },
        (r: IncomingMessage) => {
          const { statusCode = 0, headers } = r;
          if (statusCode >= 300 && statusCode < 400 && headers.location && left > 0) {
            r.resume();
            const next = new URL(headers.location, at);
            if (next.protocol !== 'https:') reject(new Error('redirected away from https'));
            else ask(next.href, left - 1);
          } else if (statusCode !== 200) {
            r.resume();
            reject(new Error(`answer ${statusCode}`));
          } else
            resolve({
              body: r,
              gzip: headers['content-encoding'] === 'gzip' || new URL(at).pathname.endsWith('.gz'),
            });
        },
      );
      request.on('timeout', () => request.destroy(new Error('no answer')));
      request.on('error', reject);
    };
    ask(url, 5);
  });

/**
 * Reads `{ package: { hole: {…} } }` one hole after the other: as a whole the list of Debian
 * needs half a gigabyte of memory.
 */
export async function eachHole(
  json: AsyncIterable<Buffer>,
  wanted: (name: string) => boolean,
  take: (name: string, hole: string, entry: unknown) => void,
): Promise<number> {
  let depth = 0;
  let inText = false;
  let escaped = false;
  let packages = 0;
  /** The text that is being read, for the names. */
  let text: Buffer[] = [];
  let [name, hole] = ['', ''];
  let want = false;
  let kept: Buffer[] = [];
  let keeping = false;
  const done = () => JSON.parse(Buffer.concat(text).toString('utf8')) as string;
  for await (const chunk of json) {
    let from = keeping ? 0 : -1;
    let textFrom = inText && depth < 3 ? 0 : -1;
    for (let i = 0; i < chunk.length; i++) {
      const c = chunk[i]!;
      if (inText) {
        if (escaped) escaped = false;
        else if (c === 0x5c) escaped = true;
        else if (c === 0x22) {
          inText = false;
          if (depth < 3) {
            text.push(chunk.subarray(textFrom, i + 1));
            if (depth === 1) {
              name = done();
              want = wanted(name);
              packages++;
            } else hole = done();
            text = [];
            textFrom = -1;
          }
        }
      } else if (c === 0x22) {
        inText = true;
        if (depth < 3) textFrom = i;
      } else if (c === 0x7b) {
        depth++;
        if (depth === 3 && want) {
          keeping = true;
          from = i;
        }
      } else if (c === 0x7d) {
        depth--;
        if (depth === 2 && keeping) {
          kept.push(chunk.subarray(from, i + 1));
          take(name, hole, JSON.parse(Buffer.concat(kept).toString('utf8')));
          kept = [];
          keeping = false;
          from = -1;
        }
      }
    }
    if (keeping) kept.push(chunk.subarray(from));
    if (textFrom >= 0) text.push(chunk.subarray(textFrom));
  }
  if (depth !== 0 || inText) throw new Error('the list is not complete');
  return packages;
}

interface Kept {
  /** When it was last fetched, and when it last failed. */
  at?: number;
  error?: string;
}
interface Pages {
  [thread: string]: { [page: string]: { at: number; advisories: Advisory[] } };
}

export class SecurityListStore {
  private readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly fetch: Fetch;
  private readonly now: () => number;
  private readonly kept: Record<string, Kept>;
  private readonly running = new Map<string, Promise<void>>();
  private readonly active = new Set<Readable>();
  private stopped = false;

  constructor(
    dataDir: string,
    log: (line: string) => void,
    { fetch = download, now = Date.now }: { fetch?: Fetch; now?: () => number } = {},
  ) {
    this.dir = join(dataDir, 'security');
    this.log = log;
    this.fetch = fetch;
    this.now = now;
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    const isKept = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
    this.kept = (readPrivate(this.path('lists.json'), log, isKept) as Record<string, Kept>) ?? {};
  }

  private path = (name: string) => join(this.dir, name);

  /** A download that ends by itself, however the other side behaves, and when it is switched off. */
  private async ask(url: string): Promise<Download> {
    if (this.stopped) throw new Error('switched off');
    const got = await this.fetch(url);
    const { body } = got;
    const timer = setTimeout(() => body.destroy(new Error('took too long')), LONGEST);
    timer.unref();
    // Whoever reads it gets the error as well.
    body.on('error', () => undefined);
    body.once('close', () => {
      clearTimeout(timer);
      this.active.delete(body);
    });
    this.active.add(body);
    if (this.stopped) body.destroy(new Error('switched off'));
    return got;
  }

  private note(name: string, kept: Kept) {
    if (this.stopped) return;
    this.kept[name] = { ...this.kept[name], ...kept };
    if (!kept.error) delete this.kept[name].error;
    writePrivate(this.path('lists.json'), JSON.stringify(this.kept));
  }

  private isFresh = (name: string, time: number) =>
    this.now() - (this.kept[name]?.at ?? 0) < time && existsSync(this.path(name));

  /** Fetches one list unless it is there; an old one stays when the new one cannot be had. */
  private renew(name: string, time: number, work: () => Promise<void>): Promise<void> {
    // Two servers that are compared at once wait for the same download.
    const running = this.running.get(name);
    if (running) return running;
    const job = this.fetchList(name, time, work).finally(() => this.running.delete(name));
    this.running.set(name, job);
    return job;
  }
  private async fetchList(name: string, time: number, work: () => Promise<void>) {
    if (this.stopped || this.isFresh(name, time)) return;
    try {
      // One hiccup of a mirror should not cost a day.
      await work().catch(work);
      this.note(name, { at: this.now() });
    } catch (e) {
      if (this.stopped) return;
      const error = e instanceof Error ? e.message : String(e);
      this.note(name, { error });
      this.log(`Security list ${name} not fetched: ${error}`);
    }
  }

  /** Writes a download next to its place, checks it, and only then puts it there. */
  private async store(url: string, file: string, check: (path: string) => Promise<void>) {
    const part = this.path(`${file}.${randomUUID()}.part`);
    try {
      const { body, gzip } = await this.ask(url);
      let size = 0;
      body.on('data', (c: Buffer) => {
        size += c.length;
        if (size > MAX_BYTES) body.destroy(new Error('too large'));
      });
      await pipeline(body, createWriteStream(part, { mode: 0o600 }));
      if (!gzip) {
        writeFileSync(part, gzipSync(readFileSync(part)), { mode: 0o600 });
      }
      await check(part);
      if (this.stopped) throw new Error('switched off');
      renameSync(part, this.path(file));
    } finally {
      rmSync(part, { force: true });
    }
  }

  private open = (file: string, at = this.path(file)) => {
    const zip = createGunzip();
    createReadStream(at).on('error', (e) => zip.destroy(e)).pipe(zip); // prettier-ignore
    return zip as AsyncIterable<Buffer>;
  };

  private async bytesOf(url: string, max: number): Promise<Buffer> {
    const { body, gzip } = await this.ask(url);
    const parts: Buffer[] = [];
    let size = 0;
    // A file that is compressed itself stays as it is.
    const packed = gzip && !new URL(url).href.endsWith('.gz');
    const collect = async (from: AsyncIterable<unknown>) => {
      for await (const c of from) {
        size += (c as Buffer).length;
        if (size > max) throw new Error('too large');
        parts.push(c as Buffer);
      }
    };
    // `pipe` alone would wait for ever when the line breaks.
    if (packed) await pipeline(body, createGunzip(), collect);
    else await pipeline(body, collect);
    if (this.stopped) throw new Error('switched off');
    return Buffer.concat(parts);
  }
  private textOf = async (url: string) =>
    (await this.bytesOf(url, 30 * 1024 * 1024)).toString('utf8');

  private packed(key: string): unknown {
    try {
      return JSON.parse(gunzipSync(readFileSync(this.path(`maker-${key}.json.gz`))).toString('utf8')); // prettier-ignore
    } catch {
      return null;
    }
  }
  private keptMaker = (key: string) => this.packed(key) as KeptMakerList | null;
  private pack = (key: string, list: unknown) =>
    writeFileSync(this.path(`maker-${key}.json.gz`), gzipSync(JSON.stringify(list)), {
      mode: 0o600,
    });

  /** Everything that is not fresh, for the releases of Debian and the others the machines have. */
  async refresh(
    releases: readonly string[],
    makers: readonly MakerRelease[] = [],
    nas: readonly NasMaker[] = [],
    firewalls: readonly FirewallKey[] = [],
  ): Promise<void> {
    const mine = DEBIAN_RELEASES.filter((r) => releases.includes(r));
    if (mine.length > 0)
      await this.renew('debian.json.gz', FRESH, () =>
        this.store(TRACKER, 'debian.json.gz', async (part) => {
          // A list that is cut off or built in another way must not look like “no holes”.
          let holes = 0;
          const packages = await eachHole(this.open('', part), (n) => n === 'openssl', (_, id, e) => { if (debianHole(id, e, mine[0]!)) holes++; }); // prettier-ignore
          if (packages < 1000 || holes < 10) throw new Error('not the list that was expected');
        }),
      );
    for (const release of mine)
      await this.renew(`sources-${release}.txt`, SOURCES_FRESH, async () => {
        const names = new Set<string>();
        for (const part of PARTS) {
          const file = `sources-${release}-${part}.gz`;
          await this.store(sourcesUrl(release, part), file, async () => undefined);
          let rest = '';
          for await (const c of this.open(file)) {
            const lines = (rest + c.toString('latin1')).split('\n');
            rest = lines.pop()!;
            for (const l of lines) if (l.startsWith('Package: ')) names.add(l.slice(9).trim());
          }
          rmSync(this.path(file), { force: true });
        }
        if (names.size < 10_000) throw new Error('not the list that was expected');
        writePrivate(this.path(`sources-${release}.txt`), [...names].join('\n'));
      });
    // At the same time, so that a slow mirror holds up nobody else.
    const theirs = makers.slice(0, MAX_MAKERS).map(({ maker, release, key }) =>
      this.renew(`maker-${key}.json.gz`, FRESH, async () => {
        const get = (url: string, max: number) => this.bytesOf(url, max);
        this.pack(key, await fetchMakerList(maker, release, get, this.keptMaker(key), this.now()));
      }),
    );
    for (const maker of NAS_MAKERS.filter((m) => nas.includes(m)))
      theirs.push(
        this.renew(`maker-${maker}.json.gz`, FRESH, async () => {
          const get = (url: string, max: number) => this.bytesOf(url, max);
          const kept = this.packed(maker) as KeptNas | null;
          this.pack(maker, await fetchNasList(maker, get, kept, this.now()));
        }),
      );
    for (const key of firewalls.slice(0, MAX_MAKERS))
      theirs.push(
        this.renew(`maker-${key}.json.gz`, FRESH, async () => {
          const get = (url: string, max: number) => this.bytesOf(url, max);
          const kept = this.packed(key) as KeptFirewall | null;
          this.pack(key, await fetchFirewallList(key, get, kept, this.now()));
        }),
      );
    await this.renew('advisories.json', FRESH, () => this.fetchAdvisories());
    await this.refreshAttacks();
    await this.renew('likely.csv.gz', FRESH, () =>
      this.store(LIKELY, 'likely.csv.gz', async (part) => {
        if (statSync(part).size < 100_000) throw new Error('not the list that was expected');
      }),
    );
    await Promise.all(theirs);
  }

  /** What is used in attacks; also by itself, for devices nobody can read. */
  refreshAttacks = (): Promise<void> =>
    this.renew(ATTACKS, FRESH, async () => {
      const d = JSON.parse(await this.textOf(ATTACKED)) as { vulnerabilities?: unknown[] };
      const all = (d.vulnerabilities ?? []).flatMap((v): KnownAttack[] => {
        const s = (k: string) => String((v as Record<string, unknown>)[k] ?? '').slice(0, 200);
        const id = s('cveID');
        if (!/^CVE-\d{4}-\d+$/.test(id)) return [];
        return [{ id, maker: s('vendorProject'), product: s('product'), title: s('vulnerabilityName'), day: s('dateAdded').slice(0, 10) }]; // prettier-ignore
      });
      if (all.length < 500) throw new Error('not the list that was expected');
      writePrivate(this.path(ATTACKS), JSON.stringify(all));
      rmSync(this.path('attacked.json'), { force: true });
    });
  attacks = (): KnownAttack[] =>
    existsSync(this.path(ATTACKS))
      ? (JSON.parse(readFileSync(this.path(ATTACKS), 'utf8')) as KnownAttack[])
      : [];

  /** Only pages that are new or old enough to have changed: it is somebody's forum. */
  private async fetchAdvisories() {
    const file = 'advisories.json';
    const pages: Pages = existsSync(this.path(file))
      ? (JSON.parse(readFileSync(this.path(file), 'utf8')) as Pages)
      : {};
    for (const thread of Object.values(ADVISORY_THREADS)) {
      const known = (pages[thread] ??= {});
      let last = Math.max(1, ...Object.keys(known).map(Number));
      for (let n = 1; n <= last && n < 200; n++) {
        const newest = n === last;
        if (!newest && this.now() - (known[n]?.at ?? 0) < PAGES_FRESH) continue;
        const html = await this.textOf(`${FORUM}/threads/${thread}/${n > 1 ? `page-${n}` : ''}`);
        const page = readAdvisoryPage(html, thread);
        // Two of the products have hardly any so far.
        if (!page || (n === 1 && page.advisories.length === 0 && MUST_HAVE.includes(thread)))
          throw new Error('the advisories look different now');
        known[n] = { at: this.now(), advisories: page.advisories };
        last = Math.max(last, page.pages);
      }
    }
    writePrivate(this.path(file), JSON.stringify(pages));
  }

  /** The lists for these packages; what could not be had is missing in them. */
  async read(
    wanted: Readonly<Record<string, ReadonlySet<string>>>,
    /** By key: the names to look for. */
    others: Readonly<Record<string, ReadonlySet<string>>> = {},
    nasMakers: readonly NasMaker[] = [],
    firewalls: readonly FirewallKey[] = [],
  ): Promise<SecurityLists> {
    const nas = Object.assign(
      {},
      ...nasMakers.map((m) => {
        const kept = this.packed(m) as KeptNas | null;
        return kept ? nasListOf(kept) : {};
      }),
    ) as NonNullable<SecurityLists['nas']>;
    const firewall = firewallListsOf(firewalls.map((k) => this.packed(k) as KeptFirewall | null));
    const makers: Record<string, MakerList> = {};
    for (const [key, names] of Object.entries(others)) {
      const kept = this.keptMaker(key);
      if (!kept) continue;
      const fixes = new Map<string, MakerFix[]>();
      for (const f of kept.fixes)
        for (const n of f.names) {
          if (!names.has(n)) continue;
          const list = fixes.get(n);
          if (list) list.push(f);
          else fixes.set(n, [f]);
        }
      makers[key] = { fixes, ...(kept.known ? { known: new Set(kept.known) } : {}) };
    }
    const releases = DEBIAN_RELEASES.filter((r) => wanted[r]);
    const debian: Record<string, Map<string, DebianHole[]>> = {};
    if (releases.length > 0 && existsSync(this.path('debian.json.gz'))) {
      for (const r of releases) debian[r] = new Map();
      await eachHole(
        this.open('debian.json.gz'),
        (name) => releases.some((r) => wanted[r]!.has(name)),
        (name, id, entry) => {
          for (const r of releases) {
            const h = wanted[r]!.has(name) && debianHole(id, entry, r);
            if (!h) continue;
            const list = debian[r]!.get(name);
            if (list) list.push(h);
            else debian[r]!.set(name, [h]);
          }
        },
      );
    }
    const lines = (file: string) =>
      existsSync(this.path(file)) ? readFileSync(this.path(file), 'utf8').split('\n') : null;
    const debianSources: Record<string, ReadonlySet<string>> = {};
    for (const r of releases) {
      const names = lines(`sources-${r}.txt`);
      if (names) debianSources[r] = new Set(names);
    }
    const json = <T>(file: string, none: T): T =>
      existsSync(this.path(file)) ? (JSON.parse(readFileSync(this.path(file), 'utf8')) as T) : none;
    const advisories = newestAdvisories(
      Object.values(json<Pages>('advisories.json', {}))
        .flatMap((t) => Object.values(t))
        .flatMap((p) => p.advisories),
    );
    // Of 300 000 rated ones only those that can come up.
    const asked = new Set([
      ...Object.values(debian).flatMap((m) => [...m.values()].flatMap((l) => l.map((h) => h.id))),
      ...advisories.flatMap((a) => a.cves),
      ...Object.values(makers).flatMap((m) =>
        [...m.fixes.values()].flatMap((l) => l.flatMap((f) => f.cves)),
      ),
      ...nasCves(nas),
      ...firewallCves(firewall),
    ]);
    const likely = new Map<string, number>();
    if (existsSync(this.path('likely.csv.gz'))) {
      let rest = '';
      for await (const c of this.open('likely.csv.gz')) {
        const rows = (rest + c.toString('latin1')).split('\n');
        rest = rows.pop()!;
        for (const l of rows) {
          const [id = '', score = ''] = l.split(',');
          if (asked.has(id) && Number(score) >= 0) likely.set(id, Number(score));
        }
      }
    }
    return {
      missing: (
        [
          ['proxmox', 'advisories.json'],
          ['attacked', ATTACKS],
        ] as const
      ).flatMap(([id, file]) => (existsSync(this.path(file)) ? [] : [id])),
      debian,
      debianSources,
      makers,
      nas,
      firewall,
      advisories,
      attacked: new Set(this.attacks().map((a) => a.id)),
      likely,
    };
  }

  /** How old each list is, for the page. */
  private of = (name: string): ListState => {
    const { at, error } = this.kept[name] ?? {};
    return {
      at: at ? new Date(at).toISOString() : null,
      ...(error ? { error } : {}),
    };
  };
  /** Those of Alpine, Ubuntu, AlmaLinux and Rocky Linux that were needed so far. */
  makers = (): Record<string, ListState> =>
    Object.fromEntries(
      Object.keys(this.kept).flatMap((n) => {
        const key = /^maker-(.+)\.json\.gz$/.exec(n)?.[1];
        return key ? [[key, this.of(n)]] : [];
      }),
    );
  state(): Record<ListId, ListState> {
    const { of } = this;
    return {
      debian: of('debian.json.gz'),
      proxmox: of('advisories.json'),
      attacked: of(ATTACKS),
      likely: of('likely.csv.gz'),
    };
  }

  /** Changes when a list does: then what was compared with the old one is no longer true. */
  stamp = (): string => JSON.stringify(Object.entries(this.kept).map(([n, k]) => [n, k.at]));

  /** Those that were needed and are not from the last days, by the name the page has for them. */
  overdue(): string[] {
    return Object.entries({ ...this.state(), ...this.makers() }).flatMap(([name, { at, error }]) =>
      error && (!at || this.now() - Date.parse(at) > OVERDUE) ? [name] : [],
    );
  }

  /** May be fetched again. */
  allow() {
    this.stopped = false;
  }

  /** Takes them off the disk again, and ends what is being fetched. */
  clear() {
    this.stopped = true;
    for (const body of this.active) body.destroy(new Error('switched off'));
    rmSync(this.dir, { recursive: true, force: true });
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    for (const k of Object.keys(this.kept)) delete this.kept[k];
  }
}

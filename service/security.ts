import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { arr, num, obj, str, type Json } from '../src/engine/collector.ts';
import { type PackageList, packageLists } from '../src/engine/installedPackages.ts';
import { ALLOWED_TAG } from '../src/engine/allowVms.ts';
import { askedNames, makerOf } from '../src/engine/makers.ts';
import { advisoriesToLookAt, checkMachine } from '../src/engine/securityCheck.ts';
import { withoutAccepted } from '../src/engine/securityAccept.ts';
import { urgentLines } from '../src/engine/securityReport.ts';
import { processorHoles, staleFacts } from '../src/engine/staleFacts.ts';
import { updatesUntil } from '../src/engine/systemSupport.ts';
import type { Locale } from '../src/i18n/types.ts';
import type { NightItem } from '../src/lib/nightly.ts';
import type { SecurityState } from '../src/lib/serviceTypes.ts';
import type { CheckedMachine, SecurityReport } from '../src/model/securityFacts.ts';
import { writePrivate } from './privateFile.ts';
import { SecurityMemory } from './securityMemory.ts';
import { type Fetch, SecurityListStore } from './securityLists.ts';
import { ServiceError, type Servers } from './servers.ts';

/**
 * Compares what is installed on the servers and in their guests with the public lists of known
 * holes. Off until an administrator switches it on, as it downloads those lists; nothing about
 * the own network ever goes out.
 */

/** Goes up when the comparison itself changes, so that old results are made anew. */
const RULES = 6;

interface Kept {
  stamp: string;
  report: SecurityReport;
}
type Root = Record<string, Json>;

/** Every server in a read, also a backup server, which is no server of the cluster. */
function rootsOf(text: string): Root[] {
  const d = obj(JSON.parse(text) as Json);
  return d.strataprox === 'collector-bundle' ? arr(d.servers).map(obj) : [d];
}

const SYSTEMS: Record<string, string> = {
  debian: 'Debian',
  alpine: 'Alpine',
  ubuntu: 'Ubuntu',
  almalinux: 'AlmaLinux',
  rocky: 'Rocky Linux',
};
const systemOf = (l: PackageList) => (l.os ? `${SYSTEMS[l.os] ?? l.os} ${l.version}`.trim() : '');

/** Containers of Docker with the same image and the same packages in one place count once. */
function oneOfEach(lists: readonly PackageList[]): { list: PackageList; name: string }[] {
  const by = new Map<string, { list: PackageList; names: string[] }>();
  lists.forEach((list, i) => {
    const key = list.app ? JSON.stringify([list.id, list.app.image, list.packages]) : String(i);
    const one = by.get(key);
    if (one) one.names.push(list.app!.name);
    else by.set(key, { list, names: list.app ? [list.app.name] : [] });
  });
  return [...by.values()].map(({ list, names }) => ({ list, name: names.sort().join(', ') }));
}

/** What keeps StrataProx from looking into a VM. */
function whyNot(
  id: number,
  tags: string,
  roots: readonly Root[],
): SecurityReport['unread'][number]['why'] & string {
  if (tags.split(/[ ,;]+/).includes(ALLOWED_TAG)) return 'soon';
  const told = roots
    .flatMap((r) => arr(r.guestSystems).map(obj))
    .find((s) => num(s.id) === id && !s.silent);
  if (!told) return 'agent';
  return ['debian', 'ubuntu', 'alpine'].includes(str(told.os)) ? 'allow' : 'system';
}

export class Security {
  private readonly file: string;
  private readonly dir: string;
  private readonly log: (line: string) => void;
  private readonly servers: Pick<Servers, 'newest' | 'state'>;
  private readonly lists: SecurityListStore;
  private readonly now: () => number;
  private readonly memory: SecurityMemory;
  private on: boolean;
  /** By server: what is being compared. */
  private readonly working = new Map<string, Promise<void>>();

  constructor(
    dataDir: string,
    log: (line: string) => void,
    servers: Pick<Servers, 'newest' | 'state'>,
    { fetch, now = Date.now }: { fetch?: Fetch; now?: () => number } = {},
  ) {
    this.file = join(dataDir, 'security.json');
    this.dir = join(dataDir, 'security');
    this.log = log;
    this.servers = servers;
    this.now = now;
    this.lists = new SecurityListStore(dataDir, log, { now, ...(fetch ? { fetch } : {}) });
    this.memory = new SecurityMemory(dataDir, log, now);
    this.on = existsSync(this.file) && readFileSync(this.file, 'utf8').includes('"on":true');
  }

  get isOn() {
    return this.on;
  }

  /** Off also takes the lists and the results away. */
  switch(on: boolean) {
    this.on = on;
    writePrivate(this.file, JSON.stringify({ on }));
    if (!on) this.lists.clear();
    this.log(`Search for known holes: ${on ? 'on' : 'off'}`);
  }

  private path = (id: string) => join(this.dir, `report-${id}.json`);
  private known(id: string): Kept | null {
    try {
      return JSON.parse(readFileSync(this.path(id), 'utf8')) as Kept;
    } catch {
      return null;
    }
  }
  private stampOf(id: string) {
    const last = this.servers.state().servers.find((s) => s.id === id)?.last;
    return JSON.stringify([RULES, last?.at ?? '', this.lists.stamp()]);
  }

  /** What the page shows; an old result until the new one is there. */
  state(id: string): SecurityState {
    if (!this.servers.state().servers.some((s) => s.id === id)) throw new ServiceError('notFound');
    const known = this.on ? this.known(id) : null;
    return {
      on: this.on,
      working: this.working.has(id),
      lists: this.lists.state(),
      makers: this.lists.makers(),
      report: known?.report ?? null,
      accepted: this.on ? this.memory.accepted(id) : [],
      fresh: known?.stamp === this.stampOf(id),
    };
  }

  /** Fetches what is not fresh and compares; one at a time for each server. */
  check(id: string): Promise<void> {
    if (!this.on) throw new ServiceError('closed');
    const running = this.working.get(id);
    if (running) return running;
    const job = this.compare(id)
      .catch((e: unknown) => this.log(`Search for known holes: ${String(e)}`))
      .finally(() => this.working.delete(id));
    this.working.set(id, job);
    return job;
  }

  private async compare(id: string) {
    const text = this.servers.newest(id).toString('utf8');
    const roots = rootsOf(text);
    const machines = roots.map((root) => ({ root, lists: packageLists(root) }));
    const all = machines.flatMap((m) => m.lists ?? []);
    const wanted: Record<string, Set<string>> = {};
    const makers: Record<string, Set<string>> = {};
    const releases = new Map<string, NonNullable<ReturnType<typeof makerOf>>>();
    for (const l of all) {
      const maker = makerOf(l);
      if (maker && l.packages.length > 0) {
        releases.set(maker.key, maker);
        const set = (makers[maker.key] ??= new Set());
        for (const n of askedNames(l)) set.add(n);
      }
      if (l.os !== 'debian' || !l.codename) continue;
      const set = (wanted[l.codename] ??= new Set());
      for (const p of l.packages) set.add(p.source);
      if (l.vm || (l.id === undefined && !l.app)) set.add('linux');
    }
    await this.lists.refresh(Object.keys(wanted), [...releases.values()]);
    // Switched off, or the server removed in the meantime.
    if (!this.on || !this.servers.state().servers.some((s) => s.id === id)) return;
    const stamp = this.stampOf(id);
    const lists = await this.lists.read(wanted, makers);

    const guests = new Map(
      machines
        .flatMap((m) => arr(m.root.guests).map(obj))
        .map((g) => [num(g.vmid) ?? 0, g] as const),
    );
    const guestName = (gid: number) => str(guests.get(gid)?.name) || String(gid);
    const checked: CheckedMachine[] = [];
    const oldVms: SecurityReport['oldVms'] = [];
    for (const { root, lists: mine } of machines) {
      const node = str(obj(root.system).hostname);
      const kernel = str(obj(root.system).kernel).trim();
      const still = staleFacts(root);
      const cpu = processorHoles(
        root,
        mine?.find((l) => l.id === undefined && !l.app),
      );
      for (const vm of still?.vms ?? [])
        oldVms.push({ id: vm, name: str(guests.get(vm)?.name) || String(vm), node });
      if (!mine) {
        const nothing = { system: '', checked: 0, findings: [], minor: 0, elsewhere: [], docker: false }; // prettier-ignore
        checked.push({ kind: 'server', node, name: node, ...nothing, unknown: 'packages' });
        continue;
      }
      const read = new Set(mine.flatMap((l) => (l.app ? [l.id] : [])));
      for (const { list: l, name: app } of oneOfEach(mine)) {
        const server = l.id === undefined && !l.app;
        const until = updatesUntil(l.os, l.version);
        const stale =
          still && !l.vm && !l.app && (server ? still.server : (still.containers.get(l.id!) ?? []));
        checked.push({
          ...checkMachine(
            server
              ? { kind: 'server', node, name: node, system: systemOf(l), kernel }
              : {
                  kind: l.app ? 'app' : l.vm ? 'vm' : 'container',
                  ...(l.id === undefined ? {} : { id: l.id }),
                  node,
                  name: l.app ? app : guestName(l.id!),
                  ...(l.app
                    ? { image: l.app.image, inside: l.id === undefined ? '' : guestName(l.id) }
                    : {}),
                  system: systemOf(l),
                  ...(l.uname?.endsWith('-pve') ? { kernel: l.uname } : {}),
                },
            { ...l, docker: l.docker && !l.app && !read.has(l.id) },
            lists,
          ),
          ...(until && until < new Date(this.now()).toISOString().slice(0, 10)
            ? { ended: until }
            : {}),
          ...(stale ? { stale } : {}),
          ...(server && cpu ? { cpu } : {}),
        });
      }
    }
    const seen = new Set(checked.flatMap((m) => m.id ?? []));
    const report = this.memory.note(id, {
      at: new Date(this.now()).toISOString(),
      readAt: str(roots[0]?.collectedAt),
      machines: checked,
      unread: [...guests]
        .filter(([gid, g]) => str(g.status) === 'running' && !g.template && !seen.has(gid))
        .map(([gid, g]) => ({
          id: gid,
          name: str(g.name),
          ...(str(g.type) === 'lxc'
            ? { kind: 'container' as const }
            : { kind: 'vm' as const, why: whyNot(gid, str(g.tags), roots) }),
          node: str(g.node),
        }))
        .sort((a, b) => a.id - b.id),
      oldVms: oldVms.sort((a, b) => a.id - b.id),
      look: advisoriesToLookAt(lists.advisories, all).map(({ id: a, title, url }) => ({
        id: a,
        title,
        url,
      })),
    } satisfies SecurityReport);
    writePrivate(this.path(id), JSON.stringify({ stamp, report } satisfies Kept));
    const holes = checked.reduce((n, m) => n + m.findings.length, 0);
    this.log(`Known holes: ${checked.length} machines compared, ${holes} packages with some`);
  }

  private mustKnow(id: string) {
    if (!this.on) throw new ServiceError('closed');
    if (!this.servers.state().servers.some((s) => s.id === id)) throw new ServiceError('notFound');
  }
  accept(id: string, given: Record<string, unknown>, by: string) {
    this.mustKnow(id);
    this.memory.accept(id, given, by);
  }
  takeBack(id: string, key: unknown) {
    this.mustKnow(id);
    this.memory.takeBack(id, key);
  }

  /** What belongs into the mail after the nightly read; the key stays the same for one hole. */
  urgent(id: string, locale: Locale): NightItem[] {
    const report = this.on ? this.known(id)?.report : undefined;
    if (!report) return [];
    const now = new Date(this.now()).toISOString();
    return urgentLines(withoutAccepted(report, this.memory.accepted(id), now).report, locale);
  }

  /** After the nightly read: all of them, one after the other. */
  async night(): Promise<void> {
    if (!this.on) return;
    for (const s of this.servers.state().servers) if (s.last) await this.check(s.id);
  }

  /** A server that was removed leaves nothing behind. */
  forget(id: string) {
    rmSync(this.path(id), { force: true });
    this.memory.forget(id);
  }
}

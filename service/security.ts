// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { localDay } from '../src/lib/routines.ts';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { arr, num, obj, str, type Json } from '../src/engine/collector.ts';
import { type PackageList, packageLists } from '../src/engine/installedPackages.ts';
import { ALLOWED_TAG } from '../src/engine/allowVms.ts';
import { askedNames, makerOf } from '../src/engine/makers.ts';
import { checkNas } from '../src/engine/nasCheck.ts';
import type { NasFacts } from '../src/engine/nasRead.ts';
import { checkFirewall, offerOf } from '../src/engine/firewallCheck.ts';
import { type FirewallFacts, firewallName } from '../src/engine/firewallRead.ts';
import {
  isOfDevice,
  type KnownAttack,
  makerNameOf,
  newAttacks,
} from '../src/engine/handDevices.ts';
import { summarizeSecurity } from '../src/engine/securitySummary.ts';
import { guestMacs, openHoles } from '../src/engine/onceEach.ts';
import {
  advisoriesToLookAt,
  checkMachine,
  DEBIAN_RELEASES,
  type SecurityLists,
} from '../src/engine/securityCheck.ts';
import { urgentLines } from '../src/engine/securityReport.ts';
import { processorHoles, staleFacts } from '../src/engine/staleFacts.ts';
import { updatesUntil } from '../src/engine/systemSupport.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import type { Locale } from '../src/i18n/types.ts';
import type { NightItem } from '../src/lib/nightly.ts';
import type { SecurityState } from '../src/lib/serviceTypes.ts';
import type { HandDevice } from '../src/model/schema.ts';
import type { CheckedMachine, SecurityReport } from '../src/model/securityFacts.ts';
import type { Activity } from './activity.ts';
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
const RULES = 11;
/** So long nobody waits for a slow mirror: then the page shows what there is, and the rest later. */
const PATIENCE = 20_000;
/** One comparison must never hold up the reads of the next night. */
const LONGEST = 30 * 60_000;

interface Kept {
  stamp: string;
  report: SecurityReport;
}
type Root = Record<string, Json>;

/**
 * Every server in a read, also a backup server, which is no server of the cluster; and those that
 * could not be read.
 */
function rootsOf(text: string): { roots: Root[]; failed: string[] } {
  const d = obj(JSON.parse(text) as Json);
  if (d.strataprox !== 'collector-bundle') return { roots: [d], failed: [] };
  const failed = arr(d.errors).map((e) => str(obj(e).host).slice(0, 253));
  return { roots: arr(d.servers).map(obj), failed: failed.filter(Boolean) };
}

const SYSTEMS = new Map(
  Object.entries({
    debian: 'Debian',
    alpine: 'Alpine',
    ubuntu: 'Ubuntu',
    almalinux: 'AlmaLinux',
    rocky: 'Rocky Linux',
    rhel: 'RHEL',
    fedora: 'Fedora',
    sles: 'SLES',
    sles_sap: 'SLES for SAP',
    sled: 'SLED',
    'opensuse-leap': 'openSUSE Leap',
    'opensuse-tumbleweed': 'openSUSE Tumbleweed',
  }),
);
const systemOf = (l: PackageList) =>
  l.os ? `${SYSTEMS.get(l.os) ?? l.os} ${l.version}`.trim() : '';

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

/** A NAS tells its version and those of its apps instead of packages. */
const nasOf = (root: Root) => (root.strataprox === 'nas' ? (root.nas as NasFacts) : null);
const firewallOf = (root: Root) =>
  root.strataprox === 'firewall' ? (root.firewall as unknown as FirewallFacts) : null;
/** Which lists it needs. */
const firewallKeys = (f: FirewallFacts | null): string[] => {
  if (!f) return [];
  if (f.maker === 'ipfire' || f.maker === 'unifi') return [f.maker];
  const offer = offerOf(f);
  return ['freebsd', f.maker, ...(offer ? [`opnsense-${offer.line}-${offer.abi}`] : [])];
};

/** What keeps StrataProx from looking into a VM. */
function whyNot(
  id: number,
  tags: string,
  running: boolean,
  roots: readonly Root[],
): SecurityReport['unread'][number]['why'] & string {
  if (!running) return 'off';
  if (tags.split(/[ ,;]+/).includes(ALLOWED_TAG)) return 'soon';
  const told = roots
    .flatMap((r) => arr(r.guestSystems).map(obj))
    .find((s) => num(s.id) === id && !s.silent);
  if (!told) return 'agent';
  return ['debian', 'ubuntu', 'alpine'].includes(str(told.os)) ? 'allow' : 'system';
}

/** Nobody gets at the containers of Docker in a VM, but its packages tell that it is there. */
const DOCKER = /^(?:docker(?:-ce|\.io)?|podman|containerd(?:\.io)?)$/;

export class Security {
  /** Where it says what it does; none in most tests. */
  activity: Activity | null = null;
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
  /** Why the last comparison ended without a result. */
  private readonly broken = new Map<string, string>();
  private readonly patience: number;

  constructor(
    dataDir: string,
    log: (line: string) => void,
    servers: Pick<Servers, 'newest' | 'state'>,
    {
      fetch,
      now = Date.now,
      patience = PATIENCE,
    }: { fetch?: Fetch; now?: () => number; patience?: number } = {},
  ) {
    this.file = join(dataDir, 'security.json');
    this.dir = join(dataDir, 'security');
    this.log = log;
    this.servers = servers;
    this.now = now;
    this.patience = patience;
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
    if (on) this.lists.allow();
    else {
      this.lists.clear();
      this.broken.clear();
    }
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
  private readOf = (id: string) => this.servers.state().servers.find((s) => s.id === id)?.last?.at;
  private stampOf = (id: string, read = this.readOf(id)) =>
    JSON.stringify([RULES, read ?? '', this.lists.stamp()]);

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
      ...(this.broken.has(id) ? { broken: this.broken.get(id)! } : {}),
      fresh: known?.stamp === this.stampOf(id),
    };
  }

  /** Fetches what is not fresh and compares; one at a time for each server. */
  check(id: string): Promise<void> {
    if (!this.on) throw new ServiceError('closed');
    // Not read yet: there is nothing to compare, which is no failure.
    if (this.servers.state().servers.some((s) => s.id === id && !s.last)) return Promise.resolve();
    const running = this.working.get(id);
    if (running) return running;
    const last = this.servers.state().servers.find((s) => s.id === id);
    const name = last?.last?.name || last?.address || '';
    const ended = this.activity?.begin({ kind: 'security', server: id, name });
    const job = this.compareNewest(id)
      .then(() => {
        this.broken.delete(id);
        ended?.('done');
      })
      .catch((e: unknown) => {
        ended?.('failed', e instanceof Error ? e.message : String(e));
        this.broken.set(id, e instanceof Error ? e.message : String(e));
        this.log(`Search for known holes: ${String(e)}`);
      })
      .finally(() => {
        this.working.delete(id);
        // Whatever was written after it was switched off goes too.
        if (!this.on) this.lists.clear();
      });
    this.working.set(id, job);
    return job;
  }

  /** A read that arrives in the meantime is compared as well. */
  private async compareNewest(id: string) {
    for (let i = 0; i < 3; i++) {
      const read = this.readOf(id);
      await this.compare(id, read);
      if (!this.on || this.readOf(id) === read) return;
    }
  }

  private async compare(id: string, readAt: string | undefined) {
    const { roots, failed } = rootsOf(this.servers.newest(id).toString('utf8'));
    const machines = roots.map((root) => ({ root, lists: packageLists(root) }));
    const all = machines.flatMap((m) => m.lists ?? []);
    // What a container calls its system must not meet anything that is already there.
    const wanted = Object.create(null) as Record<string, Set<string>>;
    const makers = Object.create(null) as Record<string, Set<string>>;
    const releases = new Map<string, NonNullable<ReturnType<typeof makerOf>>>();
    for (const l of all) {
      const maker = makerOf(l);
      if (maker && l.packages.length > 0) {
        releases.set(maker.key, maker);
        const set = (makers[maker.key] ??= new Set());
        for (const n of askedNames(l)) set.add(n);
      }
      if (l.os !== 'debian' || !DEBIAN_RELEASES.includes(l.codename)) continue;
      const set = (wanted[l.codename] ??= new Set());
      for (const p of l.packages) set.add(p.source);
      if (l.vm || (l.id === undefined && !l.app)) set.add('linux');
    }
    const nas = [...new Set(roots.flatMap((r) => nasOf(r)?.maker ?? []))];
    const firewalls = [...new Set(roots.flatMap((r) => firewallKeys(firewallOf(r))))];
    const fetched = this.lists.refresh(Object.keys(wanted), [...releases.values()], nas, firewalls); // prettier-ignore
    /** false = there was nothing to say yet. */
    const write = async (last: boolean): Promise<boolean> => {
      // Switched off, or the server removed in the meantime.
      if (!this.on || !this.servers.state().servers.some((s) => s.id === id)) return true;
      const stamp = last ? this.stampOf(id, readAt) : '';
      const lists = await this.lists.read(wanted, makers, nas, firewalls);
      const report = this.reportOf(machines, failed, all, lists);
      if (!this.on) return true;
      if (!last && report.machines.every((m) => m.unknown)) return false;
      const kept = { stamp, report: this.memory.note(id, report) } satisfies Kept;
      writePrivate(this.path(id), JSON.stringify(kept));
      const holes = report.machines.reduce((n, m) => n + m.findings.length, 0);
      this.log(
        `Known holes: ${report.machines.length} machines compared, ${holes} packages with some`,
      );
      return true;
    };
    // As long as not even one list is there, it looks again and again.
    for (let shown = false; !shown;) {
      const timer = new Promise<'late'>((late) => setTimeout(() => late('late'), this.patience).unref()); // prettier-ignore
      if ((await Promise.race([fetched, timer])) !== 'late') break;
      shown = await write(false);
    }
    await fetched;
    await write(true);
  }

  private reportOf(
    machines: readonly { root: Root; lists: PackageList[] | null }[],
    failed: readonly string[],
    all: readonly PackageList[],
    lists: SecurityLists,
  ): SecurityReport {
    const roots = machines.map((m) => m.root);
    const guests = new Map(
      machines
        .flatMap((m) => arr(m.root.guests).map(obj))
        .map((g) => [num(g.vmid) ?? 0, g] as const),
    );
    const nothing = { system: '', checked: 0, findings: [], minor: 0, elsewhere: [], docker: false }; // prettier-ignore
    const guestName = (gid: number) => str(guests.get(gid)?.name) || String(gid);
    const checked: CheckedMachine[] = [];
    const oldVms: SecurityReport['oldVms'] = [];
    const macs = guestMacs(roots);
    const look: SecurityReport['look'] = [];
    for (const { root, lists: mine } of machines) {
      const node = str(obj(root.system).hostname);
      const nas = nasOf(root);
      if (nas) {
        const { look: more, ...got } = checkNas(nas, lists.nas ?? {}, lists, this.now());
        look.push(...more);
        checked.push({
          ...{ kind: 'device', nas: nas.maker, node, name: node, docker: nas.docker },
          system: `${nas.system} ${nas.version}`,
          ...got,
          ...(nas.apps === null && nas.maker !== 'truenas' ? { noApps: true } : {}),
        });
        continue;
      }
      const firewall = firewallOf(root);
      if (firewall) {
        const { look: more, ...got } = checkFirewall(firewall, lists.firewall ?? {}, lists, this.now()); // prettier-ignore
        look.push(...more);
        checked.push({
          ...{ kind: 'device', firewall: firewall.maker, node, name: node, docker: false },
          system: firewallName(firewall),
          ...got,
        });
        continue;
      }
      const device = root.strataprox === 'machine';
      const itself = device ? ('device' as const) : ('server' as const);
      const kernel = str(obj(root.system).kernel).trim();
      const still = staleFacts(root);
      const cpu = processorHoles(
        root,
        // Another system has another name for the updates of the processor.
        mine?.find((l) => l.id === undefined && !l.app && (!device || l.kind === 'dpkg')),
      );
      for (const vm of still?.vms ?? [])
        oldVms.push({ id: vm, name: str(guests.get(vm)?.name) || String(vm), node });
      if (!mine) {
        checked.push({ kind: itself, node, name: node, ...nothing, unknown: 'packages' });
        continue;
      }
      const read = new Set(mine.flatMap((l) => (l.app ? [l.id] : [])));
      for (const { list: l, name: app } of oneOfEach(mine)) {
        const server = l.id === undefined && !l.app;
        const until = updatesUntil(l.os, l.version);
        const stale =
          still &&
          (device || !l.vm) &&
          !l.app &&
          (server ? still.server : (still.containers.get(l.id!) ?? []));
        checked.push({
          ...checkMachine(
            server
              ? { kind: itself, node, name: node, system: systemOf(l), kernel }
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
            { ...l, docker: (l.docker || (!!l.vm && !device && l.packages.some((p) => DOCKER.test(p.name)))) && !l.app && !read.has(l.id) }, // prettier-ignore
            lists,
          ),
          ...(until && until < localDay(new Date(this.now())) ? { ended: until } : {}),
          ...(stale ? { stale } : {}),
          ...(server && cpu ? { cpu } : {}),
          // A backup server can be a VM of this very cluster: then it is looked at from the inside.
          ...(server ? { macs: device ? arr(root.macs).map(str) : arr(obj(root.network).nics).map((n) => str(obj(n).permMac) || str(obj(n).mac)).filter(Boolean) } : {}), // prettier-ignore
          ...(l.id && !l.app && macs.has(l.id) ? { macs: macs.get(l.id)! } : {}),
        });
      }
    }
    for (const host of failed)
      checked.push({ kind: 'server', node: host, name: host, ...nothing, unknown: 'unread' });
    const seen = new Set(checked.flatMap((m) => (m.kind === 'app' ? [] : (m.id ?? []))));
    const appsLeft = all.reduce((n, l) => n + (l.appsLeft ?? 0), 0);
    const appsOther = roots.reduce((n, r) => n + (num(r.appsOther) ?? 0), 0);
    return {
      at: new Date(this.now()).toISOString(),
      readAt: str(roots[0]?.collectedAt),
      machines: checked,
      unread: [...guests]
        .filter(([gid, g]) => !g.template && !seen.has(gid))
        .map(([gid, g]) => ({
          id: gid,
          name: str(g.name),
          ...(str(g.type) === 'lxc'
            ? {
                kind: 'container' as const,
                ...(str(g.status) === 'running' ? {} : { why: 'off' as const }),
              }
            : {
                kind: 'vm' as const,
                why: whyNot(gid, str(g.tags), str(g.status) === 'running', roots),
              }),
          node: str(g.node),
          ...(macs.has(gid) ? { macs: macs.get(gid)! } : {}),
        }))
        .sort((a, b) => a.id - b.id),
      oldVms: oldVms.sort((a, b) => a.id - b.id),
      look: [
        ...advisoriesToLookAt(lists.advisories, all).map(({ id: a, title, url }) => ({ id: a, title, url })), // prettier-ignore
        ...look,
      ],
      ...(lists.missing?.length ? { missing: [...lists.missing] } : {}),
      ...(appsLeft > 0 ? { appsLeft } : {}),
      ...(appsOther > 0 ? { appsOther } : {}),
    };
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

  /**
   * What belongs into the mail after the nightly read, for all connections of a project; the key
   * stays the same for one hole.
   */
  urgent(ids: readonly string[], locale: Locale, byHand: readonly HandDevice[] = []): NightItem[] {
    if (!this.on || ids.length + byHand.length === 0) return [];
    const t = MESSAGES[locale].security.mail;
    const all = ids.flatMap((id) => {
      const report = this.known(id)?.report;
      return report ? [{ report, accepted: this.memory.accepted(id) }] : [];
    });
    const now = new Date(this.now()).toISOString();
    // Silence would look like safety.
    const old = this.lists.overdue();
    return [
      ...ids
        .filter((id) => this.broken.has(id))
        .slice(0, 1)
        .map((id) => ({ key: `holes-broken:${id}`, text: t.broken })),
      ...(old.length > 0
        ? [{ key: `holes-lists:${old.join()}`, text: t.lists(old.join(', ')) }]
        : []),
      ...urgentLines(
        openHoles(all, now).reports.flatMap((r) => r.machines),
        locale,
      ),
      // Hardly anybody reports holes of these: a newer version is worth a word.
      ...openHoles(all, now)
        .reports.flatMap((r) => r.machines)
        .flatMap((m) =>
          m.newest && (m.firewall === 'ipfire' || m.firewall === 'unifi')
            ? [{ key: `newest:${m.name}:${m.newest}`, text: t.newest(m.name, m.system, m.newest) }]
            : [],
        ),
      ...this.attackedByHand(byHand, locale),
    ];
  }

  /** How many wait on the page, for the number beside its name. */
  count(ids: readonly string[]): {
    on: boolean;
    attacked: number;
    repair: number;
    waiting: number;
  } {
    if (!this.on) return { on: false, attacked: 0, repair: 0, waiting: 0 };
    const all = ids.flatMap((id) => {
      const report = this.known(id)?.report;
      return report ? [{ report, accepted: this.memory.accepted(id) }] : [];
    });
    const { reports } = openHoles(all, new Date(this.now()).toISOString());
    const sum = summarizeSecurity(reports);
    // Not compared yet, or never able to: that is no good news.
    const waiting = ids.length - all.length;
    return { on: true, attacked: sum.attacked.holes, repair: sum.repair.packages, waiting };
  }

  /** Nobody knows whether its version is concerned, only that something of its maker is attacked. */
  private attackedByHand(devices: readonly HandDevice[], locale: Locale): NightItem[] {
    const t = MESSAGES[locale].security.mail;
    const known = devices.length > 0 ? this.lists.attacks() : [];
    return devices.flatMap((d) =>
      newAttacks(d, known).map((a) => ({
        key: `attack:${d.name}:${a.id}`,
        text: t.attack(a.id, `${a.maker} ${a.product}`, `${d.name} (${[makerNameOf(d), d.model].filter(Boolean).join(' ')})`), // prettier-ignore
      })),
    );
  }

  /**
   * What is attacked of makers of devices, for the page. `names`: of makers StrataProx does not know.
   * Fetched by itself, as a project can have nothing but such devices.
   */
  attacks(names: readonly string[] = []): {
    on: boolean;
    at: string | null;
    attacks: KnownAttack[];
  } {
    if (!this.on) return { on: false, at: null, attacks: [] };
    void this.lists.refreshAttacks();
    const attacks = this.lists.attacks().filter((a) => isOfDevice(a.maker, names));
    return { on: true, at: this.lists.state().attacked.at, attacks };
  }

  /** After the nightly read: all of them, one after the other. */
  async night(): Promise<void> {
    if (!this.on) return;
    await this.lists.refreshAttacks();
    for (const s of this.servers.state().servers) {
      if (!s.last) continue;
      const late = new Promise<void>((done) => setTimeout(done, LONGEST).unref());
      await Promise.race([this.check(s.id), late]);
    }
  }

  /** A server that was removed leaves nothing behind. */
  forget(id: string) {
    rmSync(this.path(id), { force: true });
    this.broken.delete(id);
    this.memory.forget(id);
  }
}

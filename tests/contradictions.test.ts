// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { addressList, subnetProblems } from '../src/engine/addressPlan.ts';
import { withOwnMaintenanceNet } from '../src/engine/networks.ts';
import { oobPlan } from '../src/engine/oobPlan.ts';
import { inManagement, withManagementNet } from '../src/model/maintenance.ts';
import { jobsApart } from '../src/engine/jobsApart.ts';
import { securityConcept } from '../src/engine/securityConcept.ts';
import { describe, expect, it } from 'vitest';
import { describedProject } from '../src/engine/asBuilt.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { coverOf, guestCover, guestsRead, needsBackup } from '../src/engine/guestCover.ts';
import { nodeCompute } from '../src/model/derive.ts';
import { checkOfRunning, isOpenWarning } from '../src/engine/designCheck.ts';
import { openQuestions, withAnswer } from '../src/engine/confirm.ts';
import { failureOptions } from '../src/engine/failures.ts';
import { onServers, simulateReal } from '../src/engine/onServers.ts';
import { SAID_BY_READ } from '../src/engine/rulesEngine.ts';
import { nightReport } from '../src/lib/nightly.ts';
import { localDay, neverDone, tasksOf } from '../src/lib/routines.ts';
import { addBridge, moveBridge } from '../src/engine/moreBridges.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { buildReport, contextOf } from '../src/engine/report/build.ts';
import { openPoints } from '../src/engine/report/openPoints.ts';
import { serverViews } from '../src/engine/serverView.ts';
import { liveState } from '../src/engine/topologySigns.ts';
import {
  currentServer,
  nextPart,
  serverDone,
  startMaintenance,
} from '../src/engine/updateRound.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { besideDesign, operationOf, runningState, statesOf } from '../src/lib/operation.ts';
import { projectCard } from '../src/lib/projectCard.ts';
import { halfDone, homeEvents, homeFacts } from '../src/lib/projectHome.ts';
import { unfinished } from '../src/lib/unfinished.ts';
import { formatTb } from '../src/engine/cephCapacity.ts';
import { logLines } from '../src/engine/changeLog.ts';
import { guestSpace } from '../src/engine/guestSpace.ts';
import { notHereYet } from '../src/engine/moves.ts';
import { onTheWay } from '../src/lib/ordered.ts';
import { offNow } from '../src/engine/serverState.ts';
import { wereOn } from '../src/engine/deadServer.ts';
import { repairProof } from '../src/engine/repairProof.ts';
import { MoveSchema } from '../src/model/schema.ts';
import { currentReads } from '../src/model/serverFacts.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema, type ProjectData } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/**
 * Plays what happens to a cluster in no order at all (a server fails, is taken out, comes back, a
 * change is begun, given up, finished, somebody reads or forgets to) and asks every page and paper
 * after each step. They have to say the same, and right after a read what is true. What a run found
 * can be played again with its number. `RUNS=500` plays more of them.
 */

const RUNS = Number(process.env.RUNS ?? 28);
const FROM = Number(process.env.FROM ?? 1);
const STEPS = 14;
/** So the runs begin, in turn: chance alone rarely gets to where it hurts. The rest is chance. */
const BEGINS = [
  ['maintenance begins', 'its guests leave', 'the maintenance is given up', 'somebody reads all'],
  ['maintenance begins', 'its guests leave', 'it is switched off from here', 'somebody reads all'],
  ['a change begins', 'a step of it is done', 'it is cancelled'],
  ['a server fails', 'somebody reads all', 'a dead server is replaced'],
  ['two servers fail, and a read'],
  ['a change begins', 'it is finished'],
  ['a Ceph disk is to be replaced', 'its disk is taken out', 'somebody reads all', 'it is cancelled', 'somebody reads all', 'it goes back in', 'somebody reads all'], // prettier-ignore
  ['VMs of an old platform are put on the list', 'VMs of an old platform are put on the list', 'one of them moves here, and nobody has read it'],
  ['a change begins', 'the parts for a change are ordered', 'it is cancelled', 'a change begins', 'it is cancelled', 'a change begins', 'it is finished'], // prettier-ignore
];
const MINUTE = 60_000;

/** The same numbers each time for the same run (mulberry32). */
const dice = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let x = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
  return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
};

const IMPORTED = (() => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  p.config.meta.running = true;
  // Somebody has said that there are two switches: only then a paper tells what happens without one.
  p.config = withAnswer(p.config, 'switches', 'yes');
  return p;
})();
/** The same with a bridge in the design that no server has, and a guest planned on it. */
const WITH_BRIDGE = (() => {
  const p = structuredClone(IMPORTED);
  p.config.network.nicGroups = [...p.config.network.nicGroups, { count: 1, speed: '10G' }];
  const had = new Set(planNetwork(p.config).bridges.map((b) => b.name));
  const more = addBridge(p.config);
  const name = [...Array(9).keys()].map((n) => `vmbr${n}`).find((n) => !had.has(n))!;
  p.config = moveBridge(more, name, `${p.config.network.nicGroups.length - 1}.0`);
  p.guests[0] = { ...p.guests[0]!, network: name };
  return p;
})();

/** The cluster as it really is; nothing of the app is asked for it. */
class World {
  now = Date.parse('2027-01-04T08:00:00Z');
  on = new Map(['pve1', 'pve2', 'pve3'].map((h) => [h, true]));
  /** It runs, and its cable to the cluster is out. */
  cut = new Set<string>();
  guests = (IMPORTED.servers['1']!.guests.list ?? []).map((g) => ({ ...g }));
  store = createProjectStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined }, () => new Date(this.now)); // prettier-ignore
  /** Where each guest belongs: moved off for a maintenance, it is to come back. */
  home = new Map(this.guests.map((g) => [g.id, g.node]));
  /** GB in each server, and the nights: when the last one ended, and whom it missed. */
  ram = new Map(this.hosts.map((h) => [h, 251]));
  saved = new Map(this.guests.filter((g) => g.check?.backup).map((g) => [g.id, 0]));
  missed = new Set<number>();
  nights = new Map<string, { end: number; result: 'ok' | 'failed' }>();
  /** The disks of Ceph, by number: where each is, and whether it is in. */
  osds = new Map([0, 1, 2, 3, 4, 5, 6, 7, 8].map((id) => [id, { host: `pve${Math.floor(id / 3) + 1}`, in: true }])); // prettier-ignore
  nextOsd = 9;
  /** When the backup job on the servers runs, and whether they have the storage for it. */
  jobTime = '22:30';
  store1 = true;
  /** What was ordered, whatever becomes of the change it was for. */
  ordered = false;
  log: string[] = [];
  /** Somebody has read all that answers, and nothing happened since. */
  fresh = false;
  random: () => number;

  constructor(seed: number) {
    this.random = dice(seed);
    this.store.getState().loadProject(structuredClone(seed % 3 === 0 ? WITH_BRIDGE : IMPORTED));
    this.night();
    this.read();
  }
  get hosts() {
    return [...this.on.keys()];
  }
  get up() {
    return this.hosts.filter((h) => this.on.get(h));
  }
  /** Those the cluster sees. */
  get inside() {
    return this.up.filter((h) => !this.cut.has(h));
  }
  pick<T>(list: readonly T[]): T | undefined {
    return list[Math.floor(this.random() * list.length)];
  }
  iso = () => new Date(this.now).toISOString();
  get project(): ProjectData {
    return pickProjectData(this.store.getState());
  }

  // ------------------------------------------------------------------ what can happen

  read(some = this.up) {
    const servers: Record<string, ServerFacts> = { ...this.store.getState().servers };
    for (const host of some) {
      const key = String(this.hosts.indexOf(host) + 1);
      const f = structuredClone(servers[key] ?? IMPORTED.servers[key]!);
      this.now += 3000;
      f.collectedAt = this.iso();
      f.live.online = this.cut.has(host) ? [host] : [...this.inside];
      f.live.quorate = f.live.online.length * 2 > this.hosts.length;
      f.guests.list = this.guests.map((g) => ({
        ...g,
        running: g.running && this.on.get(g.node)!,
      }));
      f.memGib = this.ram.get(host)!;
      f.backupJobs = structuredClone(IMPORTED.servers[key]!.backupJobs!).map((j) => ({ ...j, schedule: this.jobTime })); // prettier-ignore
      const disks = IMPORTED.servers[key]!.storages;
      f.storages = this.store1 ? disks : [...disks.filter((x) => x.type !== 'pbs'), { id: 'local', type: 'dir' }]; // prettier-ignore
      const night = this.nights.get(host);
      f.backups = night ? [{ guest: null, ...night }] : [];
      f.stored = !this.store1 ? [] : [{ storage: 'backup1', type: 'pbs', guests: [...this.saved].flatMap(([id, newest]) => (newest ? [{ id, count: 7, newest, verified: null, lastGood: null, damaged: 0 }] : [])) }] as never; // prettier-ignore
      f.cephCluster = { ...f.cephCluster!, osds: [...this.osds].map(([id, o]) => ({ id, host: o.host, up: this.on.get(o.host)!, in: o.in })) }; // prettier-ignore
      // Ceph says itself how large it is and how full.
      f.live.storageStatus = [{ id: 'ceph_vms', type: 'rbd', active: true, totalBytes: 2e12, usedBytes: this.guests.reduce((n, g) => n + g.diskGb, 0) * 2 ** 30 }] as never; // prettier-ignore
      servers[key] = f;
    }
    for (const [node, f] of Object.entries(servers)) if (some.includes(f.host)) this.store.getState().storeServer(Number(node), f); // prettier-ignore
    this.fresh = some.length === this.up.length && some.length > 0;
  }
  /** The jobs run where the guests are; with `failing` they miss one of that server. */
  night(failing = '') {
    this.now = Math.ceil((this.now + 1) / 86_400_000) * 86_400_000 + 7 * 3_600_000;
    const end = this.now / 1000 - 8 * 3600;
    for (const host of this.inside) {
      const here = [...this.saved.keys()].filter((id) => this.guests.find((g) => g.id === id)?.node === host); // prettier-ignore
      if (here.length === 0) continue;
      const missed = host === failing ? here[0] : undefined;
      this.nights.set(host, { end, result: missed === undefined ? 'ok' : 'failed' });
      for (const id of here) {
        this.missed.delete(id);
        if (id === missed) this.missed.add(id);
        else this.saved.set(id, end - 600);
      }
    }
    this.fresh = false;
  }
  off(host: string) {
    this.on.set(host, false);
    this.cut.delete(host);
    this.fresh = false;
  }

  /** `wanted`: this one, where it can happen now. */
  play(wanted?: string): void {
    const s = this.store.getState();
    const round = s.updateRound;
    const turn = round ? currentServer(round) : null;
    const out = turn === null ? undefined : this.hosts[turn - 1];
    const moves: [string, boolean, () => void][] = [
      ['somebody reads all', this.up.length > 0, () => this.read()],
      ['somebody reads one', this.up.length > 0, () => this.read([this.pick(this.up)!])],
      ['hours pass', true, () => void (this.now += Math.floor(this.random() * 300) * MINUTE)],
      ['days pass', true, () => void (this.now += 3 * 86_400_000)],
      ['a night passes', true, () => this.night()],
      ['a backup fails that night', true, () => this.night(this.pick(this.inside))],
      ['one server gets more memory', true, () => {
        this.ram.set(this.pick(this.hosts)!, this.pick([251, 376, 502])!);
        this.fresh = false;
      }], // prettier-ignore
      ['somebody types another size', !s.change, () => {
        // As it is typed: first the field is empty.
        const size = this.pick([256, 384, 512])!;
        for (const ramPerNodeGb of [0, size]) this.store.getState().updateCompute({ ramPerNodeGb });
        if (this.store.getState().held) this.store.getState().answerHeld('runs');
      }], // prettier-ignore
      ['ten nights without a backup, and a read', this.up.length > 0, () => {
        this.now += 10 * 86_400_000;
        this.read();
      }], // prettier-ignore
      ['a question is answered', !s.change, () => {
        // The remote maintenance has answers of its own.
        const id = this.pick(openQuestions(s.config).filter((q) => q !== 'oob'))!;
        s.answerQuestion(id, this.random() < 0.5 ? 'yes' : 'no');
      }], // prettier-ignore
      ['somebody changes the backup job on a server', true, () => {
        this.jobTime = this.pick(['22:30', '21:15', '02:00'])!;
        this.fresh = false;
      }], // prettier-ignore
      ['the storage for the backups goes, or comes back', true, () => {
        this.store1 = !this.store1;
        this.fresh = false;
      }], // prettier-ignore
      ['a change of the backup time, ticked and perhaps done', !s.change && !round, () => {
        s.startChange('Another time');
        const now = this.store.getState();
        const jobs = now.config.backup.jobs;
        if (jobs?.length) now.updateBackup({ jobs: [{ ...jobs[0]!, schedule: '19:00' }, ...jobs.slice(1)] });
        else now.updateBackup({ schedule: '19:00' });
        s.setChecklistStep('change.backup.job', true);
        if (this.random() < 0.5) this.jobTime = '19:00';
        this.fresh = false;
      }], // prettier-ignore
      ['the remote maintenance goes into the network of the management, or out of it', true, () => s.changeSwitches((c) => (inManagement(c) ? withOwnMaintenanceNet(c) : withManagementNet(c)))], // prettier-ignore
      ['a server fails', this.up.length > 1, () => this.off(this.pick(this.up)!)],
      ['two servers fail, and a read', this.up.length === 3 && this.cut.size === 0, () => {
        // Minutes after a read in which all was well: the older one must not win (round 30).
        this.read();
        this.off('pve2');
        this.off('pve3');
        this.now += 4 * MINUTE;
        this.read();
      }], // prettier-ignore
      ['VMs of an old platform are put on the list', !s.change, () => s.setMoves((all) => [...all, ...[1, 2].map((k) => MoveSchema.parse({ id: `m${all.length + k}`, name: `old${all.length + k}`, disks: [this.pick([40, 200, 900])!] }))])], // prettier-ignore
      ['one of them moves here, and nobody has read it', (s.moves ?? []).some((m) => m.state === 'planned'), () => {
        const one = this.pick((s.moves ?? []).filter((m) => m.state === 'planned'))!;
        s.setMoves((all) => all.map((m) => (m.id === one.id ? { ...m, state: 'moved', vmid: 7000 + Number(m.id.slice(1)) } : m)));
      }], // prettier-ignore
      ['the parts for a change are ordered', !!s.change && !s.change.repair && !this.ordered, () => {
        s.setOrdered({ servers: { count: 1, item: '1 server' } });
        this.ordered = true;
      }], // prettier-ignore
      ['a VM is to have another storage', true, () => {
        const g = this.pick(s.guests.filter((x) => !x.draft))!;
        s.saveGuest({ ...g, storage: g.storage === 'local-zfs' ? 'ceph_vms' : 'local-zfs' });
      }], // prettier-ignore
      ['a Ceph disk is to be replaced', !s.change && !round && this.up.length === 3, () => s.startRepair('Replace a disk', { kind: 'osd', node: Math.ceil(this.random() * 3) })], // prettier-ignore
      ['its disk is taken out', s.change?.repair?.kind === 'osd' && [...this.osds.values()].every((o) => o.in), () => { // prettier-ignore
        const host = `pve${s.change!.repair!.node}`;
        [...this.osds.values()].find((o) => o.host === host)!.in = false;
        s.setChecklistStep(`change.repair.${host}.osd.out`, true);
        this.fresh = false;
      }], // prettier-ignore
      ['it goes back in', [...this.osds.values()].some((o) => !o.in), () => {
        const [id, o] = [...this.osds].find(([, x]) => !x.in)!;
        // As it was, or destroyed and made anew: then it has another number.
        if (this.random() < 0.5) this.osds.delete(id);
        this.osds.set(this.osds.has(id) ? id : this.nextOsd++, { host: o.host, in: true });
        this.fresh = false;
      }], // prettier-ignore
      ['a server is cut off', this.inside.length > 1, () => {
        this.cut.add(this.pick(this.inside)!);
        this.fresh = false;
      }], // prettier-ignore
      ['the cable is back', this.cut.size > 0, () => {
        this.cut.clear();
        this.fresh = false;
      }], // prettier-ignore
      ['a server comes back', this.up.length < 3, () => {
        this.on.set(this.pick(this.hosts.filter((h) => !this.on.get(h)))!, true);
        this.fresh = false;
      }], // prettier-ignore
      ['maintenance begins', !round && !s.change?.repair, () => {
        const host = this.pick(this.hosts)!;
        const r = startMaintenance(runningState(this.project).config, s.servers, this.hosts.indexOf(host) + 1, new Date(this.now)); // prettier-ignore
        s.setUpdateRound(r);
        this.log.push(`  (${host})`);
      }], // prettier-ignore
      ['its guests leave', round?.part === 'empty', () => {
        const to = this.up.find((h) => h !== out);
        for (const g of this.guests) if (g.node === out && g.running && to) g.node = to;
        s.setUpdateRound(nextPart(round!, s.config, new Date(this.now)));
        this.fresh = false;
      }], // prettier-ignore
      ['it is switched off from here', round?.part === 'update' && !round.away && this.on.get(out!)!, () => {
        this.off(out!);
        s.setUpdateRound({ ...round!, away: this.iso() });
      }], // prettier-ignore
      ['the next part', !!round && round.part !== 'empty' && turn !== null, () => s.setUpdateRound(nextPart(round!, s.config, new Date(this.now)))], // prettier-ignore
      ['the maintenance ends', turn !== null && this.on.get(out!)!, () => {
        for (const g of this.guests) if (this.home.get(g.id) === out) g.node = out!;
        this.fresh = false;
        const r = serverDone(round!, s.config, new Date(this.now));
        s.setUpdateRound(currentServer(r) === null ? undefined : r);
      }], // prettier-ignore
      ['the maintenance is given up', !!round, () => s.giveUpRound()],
      ['a change begins', !s.change, () => {
        s.startChange(`Change ${this.log.length}`);
        const now = this.store.getState();
        this.pick([
          () => now.updateCompute({ ramPerNodeGb: 256 + 64 * Math.ceil(this.random() * 8) }),
          () => now.updateSwitch({ redundantSwitches: false }),
          () => now.updateCluster({ haRequired: !now.config.cluster.haRequired }),
          () => now.updateStorage({ bootDisk: 'zfs-mirror' }),
        ])!();
      }], // prettier-ignore
      ['a step of it is done', !!s.change, () => s.setChecklistStep(`change.hw.pve${Math.ceil(this.random() * 3)}`, true)], // prettier-ignore
      ['it is cancelled', !!s.change, () => s.cancelChange(['More memory for pve1'])],
      ['it is finished', !!s.change, () => {
        const open = this.random() < 0.5 ? 1 : 0;
        s.finishChange('Before', open, [], open ? ['Look at the cluster again'] : []);
      }], // prettier-ignore
      ['a dead server is replaced', !s.change?.repair && !round && this.up.length === 2, () => {
        const host = this.hosts.find((h) => !this.on.get(h))!;
        s.startRepair(`Replace ${host}`, { kind: 'server', node: this.hosts.indexOf(host) + 1 });
      }], // prettier-ignore
      ['somebody accepts a warning', true, () => {
        const f = this.pick(checkOfRunning(this.project).findings.filter((x) => isOpenWarning(x) && x.overridable)); // prettier-ignore
        if (f) s.acceptRisk(f.ruleId, { reason: 'Known', fingerprint: f.fingerprint, ...(this.random() < 0.5 && { review: localDay(new Date(this.now + 86_400_000)) }) }); // prettier-ignore
      }], // prettier-ignore
      ['somebody takes a point, with a day', true, () => {
        const point = this.pick(openPoints(contextOf(describedProject(this.project), 'en', this.now), this.now)); // prettier-ignore
        if (point) s.setOpenPoint(point.key, { who: 'Anna', until: localDay(new Date(this.now + 2 * 86_400_000)) }); // prettier-ignore
      }], // prettier-ignore
      ['a routine is done', true, () => {
        const steps = contextOf(describedProject(this.project), 'en', this.now).deployment().operate;
        const step = this.pick(steps.filter((x) => x.every));
        if (step) s.recordRoutine(step.key, localDay(new Date(this.now)), { title: step.title, who: 'Ben', result: this.random() < 0.3 ? 'problem' : 'ok' }); // prettier-ignore
      }], // prettier-ignore
      ['the page is loaded again', true, () => {
        const kept = ProjectDataSchema.parse(JSON.parse(JSON.stringify(this.project)));
        this.store.getState().loadProject(kept);
      }], // prettier-ignore
    ];
    // What is begun goes on more often than not: else no maintenance ever gets to its end.
    const can = moves.filter((m) => m[1]);
    const first = can.find((m) => m[0] === wanted);
    const on = can.filter((m) => round && /guests leave|switched off from here|next part|maintenance (ends|is given up)|reads all/.test(m[0])); // prettier-ignore
    const [name, , run] = first ?? this.pick(on.length > 0 && this.random() < 0.6 ? on : can)!;
    this.now += MINUTE + Math.floor(this.random() * 5) * MINUTE;
    this.log.push(name);
    run();
  }
}

// ------------------------------------------------------------------ what the app says

const T = MESSAGES.en;
/** Names behind a phrase: `Offline: pve1, pve3`. */
const named = (texts: readonly string[], phrase: (hosts: string) => string): string[] => {
  const [before] = phrase('§').split('§') as [string];
  return [...new Set(texts.filter((x) => x.startsWith(before)).flatMap((x) => x.slice(before.length).match(/pve\d+/g) ?? []))].sort(); // prettier-ignore
};

function contradictions(w: World): string[] {
  const p = w.project;
  const now = new Date(w.now);
  const found: string[] = [];
  const same = (what: string, by: Record<string, unknown>) => {
    const all = Object.entries(by).map(([k, v]) => [k, JSON.stringify(v)] as const);
    if (new Set(all.map(([, v]) => v)).size > 1)
      found.push(`${what}: ${all.map(([k, v]) => `${k} ${v}`).join(' | ')}`);
  };

  const states = statesOf(p);
  const hostsThat = (...is: string[]) => states.filter((s) => is.includes(s.is)).map((s) => s.host).sort(); // prettier-ignore
  const runs = runningState(p);
  const views = serverViews(runs.config, runs.servers, 'en', p);
  const today = operationOf(p, w.now, 'en');
  const beside = besideDesign(p, 'en');
  const drawn = liveState(runs.config, planNetwork(runs.config), runs.servers, 'en', p)!;
  const facts = homeFacts(p, w.now);
  const card = projectCard(p, now, 'en');
  const paper = describedProject(p);
  const reports = (['page', 'overview', 'design', 'full', 'emergency'] as const).map((level) => ({
    level,
    state: buildReport({ ...paper, config: { ...paper.config, report: { ...paper.config.report, level } } }, { now }).report.chapters.find((c) => c.id === 'state'), // prettier-ignore
  }));
  const points = openPoints(contextOf(paper, 'en'), w.now);

  // Who is off, and whether somebody has to do something about it.
  const C = T.engine.change.checks;
  const lines = [...today.health, ...today.backups];
  const texts = (state: string) => lines.filter((l) => l.state === state).map((l) => l.text);
  const beside1 = (state: string) => beside.cluster.filter((l) => l.state === state).map((l) => l.text); // prettier-ignore
  const inPaper = points.map((x) => x.text);
  same('a fault that it is off', {
    state: hostsThat('off', 'dead'),
    servers: views.filter((v) => v.is === 'off' || v.is === 'dead').map((v) => v.host).sort(), // prettier-ignore
    today: named(texts('fail'), C.offline),
    beside: named(beside1('fail'), T.engine.verify.offline),
    handover: named(inPaper, C.offline),
  });
  same('off, out for the work', {
    state: hostsThat('out'),
    today: lines.filter((l) => l.text === C.outNow(l.host ?? '')).map((l) => l.host).sort(), // prettier-ignore
    beside: hostsThat('on', 'off', 'out', 'dead', 'new', 'outside', 'unread').filter((h) => beside1('unknown').includes(C.outNow(h))), // prettier-ignore
  });
  same('down in the drawing', {
    state: hostsThat('off', 'dead', 'out'),
    drawing: drawn.signs.flatMap((s) => (s.kind === 'down' && s.place.on === 'server' ? [allNodes(runs.config)[s.place.node - 1]!.hostname] : [])).sort(), // prettier-ignore
  });
  same('how many are online', { state: hostsThat('on').length, home: facts.online });

  // What differs from the design: the page for it, the papers, and how the cluster “runs”.
  const fails = beside.servers.flatMap((x) => x.lines.filter((l) => l.state === 'fail').map((l) => `${x.node.hostname}: ${l.text}`)); // prettier-ignore
  const paperFails = points.filter((x) => x.kind === 'missing' && /GB RAM/.test(x.text)).length > 0; // prettier-ignore
  same('memory differs', { beside: fails.some((x) => /GB RAM/.test(x)), handover: paperFails });
  if (/\b0–|\b0 GB/.test(JSON.stringify(card.config.cluster.compute)))
    found.push('a server with 0 GB');
  const sizes = allNodes(card.config).map((n) => nodeCompute(card.config, n.index).ramPerNodeGb);
  if (sizes.includes(0)) found.push(`the running cluster has a server with 0 GB: ${sizes.join()}`);

  // No two things of the plan have one address, wherever the remote maintenance is.
  const addresses = addressList(p.config, planNetwork(p.config)).map((r) => r.address.split('/')[0]!); // prettier-ignore
  const twice = oobPlan(p.config).ports.filter((x) => x.address && addresses.filter((ip) => ip === x.address).length > 1); // prettier-ignore
  if (twice.length > 0) found.push(`an address twice: ${twice.map((x) => `${x.device} ${x.address}`).join()}`); // prettier-ignore
  if (inManagement(p.config) && subnetProblems(p.config, planNetwork(p.config)).some((x) => x.code === 'overlap' && [x.a, x.b].includes('oob'))) found.push('the remote maintenance overlaps with its own network'); // prettier-ignore

  // What was begun and not finished.
  const kinds = unfinished(p).map((u) => u.kind);
  same('unfinished', { list: kinds.length, home: halfDone(p).length, card: card.left.length });
  for (const u of unfinished(p)) {
    const word = u.kind === 'strays' ? u.strays.host : u.kind === 'leaves' ? u.host : u.entry.name;
    if (!points.some((x) => x.text.includes(word)))
      found.push(`${u.kind} ${word} is missing in the handover`);
    for (const { level, state } of reports)
      if (!JSON.stringify(state ?? '').includes(word))
        found.push(`${u.kind} ${word} is missing in the paper “${level}”`);
  }

  // A paper never calls a server off that is not, in whatever words it has.
  for (const { level, state } of reports)
    for (const phrase of [C.offline, T.engine.verify.offline]) {
      const [before] = phrase('§').split('§') as [string];
      const text = JSON.stringify(state ?? '');
      for (const m of text.matchAll(new RegExp(`(?<![\\w ])${before}((?:pve\\d+(?:, )?)+)`, 'g')))
        for (const host of m[1]!.match(/pve\d+/g)!)
          if (!hostsThat('off', 'dead').includes(host))
            found.push(`the paper “${level}” calls ${host} off`);
    }

  // Nobody is cut off: then whoever does not answer is off, also where too few are left for a majority.
  if (w.fresh && w.cut.size === 0)
    same('who is off', { world: w.hosts.filter((h) => !w.on.get(h)), app: hostsThat('off', 'dead', 'out') }); // prettier-ignore
  // Right after a read of everything that answers, by the side with the majority, it is the truth.
  if (w.fresh && w.inside.length * 2 > w.hosts.length) {
    same('what is true', { world: w.hosts.filter((h) => !w.inside.includes(h)), app: hostsThat('off', 'dead', 'out') }); // prettier-ignore
    const running = w.guests.filter((g) => g.running && w.on.get(g.node)).length;
    if (!p.updateRound) {
      const strays = unfinished(p).flatMap((u) =>
        u.kind === 'strays' ? u.strays.guests.map((g) => g.id) : [],
      );
      same('guests that are not back', { world: w.guests.filter((g) => g.node !== w.home.get(g.id)).map((g) => g.id).sort(), app: strays.sort() }); // prettier-ignore
    }
    // Whom the last night missed, wherever they run now. One that is off since says nothing of it.
    if (w.inside.length === 3 && w.store1) {
      const reads = Object.values(p.servers);
      const missed = [...w.missed].filter((id) => w.saved.get(id)! > 0);
      const told = coverOf(guestsRead(reads) ?? [], reads, w.now).filter((c) => c.missed).map((c) => c.guest.id); // prettier-ignore
      same('missed by the last night', { world: missed.sort(), app: told.sort() });
    }
    same('guests that run', { world: running, home: facts.guests.on });
  }
  return found;
}

/** What the security concept says is in place. */
const securityOf = (c: ReturnType<typeof contextOf>, p: ProjectData): string => {
  const real = onServers(c.config, c.plan, p.servers);
  return securityConcept(c.config, c.plan, c.evaluation, 'en', false, [], real).flatMap((r) => r.planned).join(' '); // prettier-ignore
};

/** What more than one place works out: counts, tasks, failures, backups (the root of round 28). */
function counted(w: World): string[] {
  const p = w.project;
  const now = new Date(w.now);
  const found: string[] = [];
  const same = (what: string, by: Record<string, unknown>) => {
    const all = Object.entries(by).map(([k, v]) => [k, JSON.stringify(v)] as const);
    if (new Set(all.map(([, v]) => v)).size > 1)
      found.push(`${what}: ${all.map(([k, v]) => `${k} ${v}`).join(' | ')}`);
  };
  const runs = runningState(p);
  const card = projectCard(p, now, 'en');
  const night = nightReport(p, now, 'en', (d) => d);
  const paper = contextOf(describedProject(p), 'en', w.now);
  const check = checkOfRunning(p);
  const ids = (e: typeof check) => e.findings.filter(isOpenWarning).map((f) => `${f.ruleId} ${f.title}`).sort(); // prettier-ignore

  // The check of the design as the cluster runs: the page, the cards and every paper.
  const mine = ids(check);
  const theirs = ids(paper.evaluation);
  const only = (a: string[], b: string[]) => a.filter((x) => !b.includes(x));
  same('warnings', { page: only(mine, theirs), paper: only(theirs, mine) });
  same('how many warnings', { page: check.counts.critical + check.counts.warning, card: card.critical + card.warnings, paper: paper.evaluation.counts.critical + paper.evaluation.counts.warning }); // prettier-ignore
  same('the score', { page: check.score, card: card.score, paper: paper.evaluation.score });
  // The handover leaves out what the read says above it, and names how many.
  const points = openPoints(paper, w.now);
  const said = check.findings.filter((f) => isOpenWarning(f) && SAID_BY_READ.has(f.ruleId)).length;
  same('warnings in the handover', { page: mine.length, handover: points.filter((x) => x.kind === 'warning').length + said }); // prettier-ignore

  // Tasks: the cards, the nightly mail and the papers.
  same('tasks that are due', { card: card.due, mail: night.due.length });
  const open = neverDone(tasksOf(p, paper.deployment().operate, localDay(now)), p.checklistState);
  same('routines nobody has done', { tasks: open.length, handover: points.filter((x) => x.key.startsWith('missing:never:')).length }); // prettier-ignore

  // How much data there is, with the VMs still to come: the design, the backups and the papers.
  const gb = w.guests.reduce((n, g) => n + g.diskGb, 0) + (p.moves ?? []).reduce((n, m) => n + m.disks.reduce((x, d) => x + d, 0), 0); // prettier-ignore
  const size = (n: number) => Math.round((n * 2 ** 30) / 1e9) / 1000;
  const sizes = runs.config.cluster.compute.counted;
  same('the data of the guests', { world: size(gb), design: sizes?.allTb ?? 0 }); // prettier-ignore
  const full = JSON.stringify(buildReport({ ...paper.project, config: { ...paper.config, report: { ...paper.config.report, level: 'full' } } }, { now }).report.chapters); // prettier-ignore
  const overview = JSON.stringify(buildReport({ ...paper.project, config: { ...paper.config, report: { ...paper.config.report, level: 'overview' } } }, { now }).report.chapters); // prettier-ignore
  const stored = T.engine.report.running.stored;
  const row = (text: string) => new RegExp(`"${stored}[^"]*"\\}\\],\\[\\{"text":"([\\d.]+ .B)`).exec(text)?.[1]; // prettier-ignore
  same('the data in the papers', { design: formatTb(sizes!.mainTb), overview: row(overview), full: row(full) }); // prettier-ignore
  // Whether it fits: the page of the guests, and the design check.
  const space = guestSpace(runs.config, p.guests, runs.servers, p.moves ?? []);
  const roomless = check.findings.some(
    (f) => f.ruleId === 'storage.moves-room' && f.status === 'open',
  );
  const accepted = check.findings.some((f) => f.ruleId === 'storage.moves-room' && f.status === 'accepted'); // prettier-ignore
  same('the VMs to move fit', { page: !space || space.moves.count === 0 || space.fits === 'well', check: !roomless && !accepted }); // prettier-ignore

  // How many of the old platform are still to come: the list, the sum, and the papers (round 31).
  const planned = (p.moves ?? []).filter((m) => m.state === 'planned').length;
  same('the VMs still to come', { world: planned, list: notHereYet(p.moves ?? [], new Set(p.guests.map((g) => g.id))).length, ...(space && { sum: space.moves.count }) }); // prettier-ignore

  // One order is in one place, or it is counted twice; a change that is finished has used it.
  const orders = onTheWay(p).length + (p.change?.sent ? 1 : 0) + (p.change?.paused?.change.sent ? 1 : 0); // prettier-ignore
  if (orders > (w.ordered ? 1 : 0)) found.push(`one order stands in ${orders} places`);

  // Where the disk of a VM is the servers decide, not who wants it elsewhere.
  for (const g of p.guests)
    if (g.storageWas !== undefined && paper.project.guests?.find((x) => x.id === g.id)?.storage === g.storage && g.storage !== g.storageWas) // prettier-ignore
      found.push(`the papers say that ${g.name} lies where somebody wants it`);

  // The emergency sheet promises no more failures than the cluster can take, and says who stays off.
  const red = JSON.stringify(buildReport({ ...paper.project, config: { ...paper.config, report: { ...paper.config.report, level: 'emergency' } } }, { now }).report.chapters); // prettier-ignore
  const offs = [...offNow(runs.servers)];
  const spent = offs.length > 0 && offs.length >= planNetwork(runs.config).derived.survives;
  same('another failure can be taken', { servers: !spent, sheet: !red.includes('the cluster has no majority. Then') }); // prettier-ignore
  const E1 = T.engine.report.emergency.cases;
  for (const host of w.hosts) {
    if (spent && !offs.includes(host) && red.includes(E1.againWith(host, '').slice(0, 30))) found.push(`the sheet promises HA for ${host} while ${offs.join()} is off`); // prettier-ignore
  }
  const dead = p.change?.repair?.kind === 'server' ? w.hosts[p.change.repair.node - 1]! : '';
  if (dead && offs.includes(dead) && !red.includes(E1.replaced(dead).slice(0, 40))) found.push(`the sheet does not say that ${dead} has to stay off`); // prettier-ignore

  // When it failed: Home names every server that is off and was seen alive before.
  const events = homeEvents(p).flatMap((e) => (e.kind === 'serverFailed' ? [e.name] : []));
  for (const host of offs) {
    const node = w.hosts.indexOf(host) + 1;
    if (wereOn(runs.config, runs.servers, node) && p.updateRound === undefined && !events.includes(host)) found.push(`Home does not say when ${host} failed`); // prettier-ignore
  }

  // A disk that was taken out for a change that was given up: the page, Home and the papers.
  for (const h of p.history ?? []) {
    if (!h.left || h.replaced?.kind !== 'osd') continue;
    const [line] = logLines(h, 'en', p);
    const open = unfinished(p).some((u) => u.kind === 'left' && u.entry.startedAt === h.startedAt);
    same('a cancelled change is left over', { home: open, page: line!.includes('still'), paper: full.includes(line!) ? line!.includes('still') : 'another line' }); // prettier-ignore
    const back = [...w.osds.values()].every((o) => o.in);
    if (w.fresh && w.up.length === 3 && w.cut.size === 0) same('the disk is back', { world: back, app: !open }); // prettier-ignore
  }
  // No step of a disk counts as done that the servers have not done.
  if (p.change?.repair?.kind === 'osd') {
    const proof = repairProof(p.change, p.config, currentReads(p.servers), `change.repair.pve${p.change.repair.node}.osd.out`); // prettier-ignore
    const out = [...w.osds.values()].some((o) => !o.in);
    if (w.fresh && w.up.length === 3) same('the disk is out', { world: out, app: proof === true });
  }

  // When the backups run: the page for what differs, the papers, and the world (round 30).
  const apart = jobsApart(runs.config, runs.servers, 'en');
  const lines = besideDesign(p, 'en').cluster.filter((l) => l.text.startsWith('Backup job ')).length; // prettier-ignore
  const has = onServers(runs.config, planNetwork(runs.config), runs.servers).plan.derived.hasBackup;
  const differently = full.includes('The servers do it differently');
  same('the backup jobs differ', { jobs: (apart ?? []).length > 0, page: lines > 0, ...(has && { paper: differently }) }); // prettier-ignore
  if (w.fresh && w.up.length === 3 && w.cut.size === 0) {
    const wanted = (runs.config.backup.jobs?.[0] ?? runs.config.backup).schedule;
    same('when the backups run', {
      world: w.jobTime === wanted,
      app: (apart ?? ['?']).length === 0,
    });
    same('there is a storage for the backups', { world: w.store1, app: has });
  }
  // Nothing says that backups are made while no server has the storage for them.
  const notYet = T.engine.report.summary.backups.notYet;
  same('backups are made', { app: has, overview: !overview.includes(notYet) }); // prettier-ignore

  if (!has && securityOf(paper, p).includes(T.engine.report.security.planned.backup))
    found.push('the security concept says that backups are made');

  // Who would be lost: the case of a loss, and the papers.
  const cover = guestCover(runs.config, runs.servers, w.now, p) ?? [];
  const told = cover.some((c) => c.worth !== 'unknown');
  const sheet = JSON.stringify(buildReport({ ...paper.project, config: { ...paper.config, report: { ...paper.config.report, level: 'overview' } } }, { now }).report.chapters); // prettier-ignore
  if (told && has && runs.config.backup.solution !== 'none') {
    const well = T.engine.report.summary.backups.read(cover.filter((c) => !needsBackup(c)).length, cover.length); // prettier-ignore
    if (!sheet.includes(well)) found.push(`the overview does not say “${well}” of the backups`);
  }

  // What fails: the drawing with its simulation, and the table in the papers.
  const plan = planNetwork(runs.config);
  const real = onServers(runs.config, plan, runs.servers, runs.guests);
  const E = T.engine.report.failures;
  const word = { outage: E.effect.stop, partly: E.effect.part, degraded: E.effect.none, ok: E.effect.none }; // prettier-ignore
  const sims = failureOptions(runs.config, plan, 'en', true)
    .filter((o) => o.scenario.kind === 'switch')
    .map((o) => simulateReal(runs.config, plan, real, o.scenario));
  const verdicts = sims.map((x) => x.verdict);
  const worst = (['outage', 'partly', 'degraded', 'ok'] as const).find((v) => verdicts.includes(v));
  if (worst && !openQuestions(runs.config).includes('switches')) {
    const row = new RegExp(`"(?:${E.switch}|${E.onlySwitch})".{0,80}?"(${Object.values(E.effect).join('|')})"`).exec(sheet); // prettier-ignore
    if (row) same('a switch fails', { drawing: word[worst], paper: row[1] });
    // For a guest on a bridge nobody has, the papers say that nobody can tell: so has the drawing.
    for (const [bridge, names] of Object.entries(real.whom ?? {}))
      if (names.length > 0 && sheet.includes(E.switchNowhere(bridge, names.join(', '))))
        same(`${names.join()} when a switch fails`, { paper: sims.map(() => true), drawing: sims.map((x) => x.unknown === true && x.effects.some((e) => e.text.includes(names[0]!))) }); // prettier-ignore
  }
  return found;
}

describe('pages and papers', () => {
  it(
    `say the same, whatever happens (${RUNS} runs)`,
    () => {
      const all: string[] = [];
      const met = new Set<string>();
      for (let run = FROM; run < FROM + RUNS; run++) {
        const w = new World(run);
        for (let step = 0; step < STEPS; step++) {
          w.play(BEGINS[run % BEGINS.length]![step]);
          for (const x of statesOf(w.project)) met.add(x.is);
          for (const x of unfinished(w.project)) met.add(x.kind);
          // The papers take their time: each run compares the counts three times.
          const wrong = [...contradictions(w), ...(step % 5 === run % 5 ? counted(w) : [])];
          if (wrong.length > 0) {
            all.push(`run ${run}: ${w.log.join(' → ')}\n    ${wrong.join('\n    ')}`);
            break;
          }
        }
      }
      // What no run has met, nothing was said about.
      if (RUNS >= 24)
        expect([...met].sort()).toEqual(expect.arrayContaining(['dead', 'left', 'off', 'on', 'out', 'strays', 'undone'])); // prettier-ignore
      expect(all.slice(0, 12).join('\n\n'), `${all.length} of ${RUNS} runs`).toBe('');
    },
    process.env.RUNS ? 3_600_000 : 300_000,
  );
});

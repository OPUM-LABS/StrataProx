// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  canConnect,
  chosenPath,
  deployGuide,
  firstStart,
  isoAgain,
  leftCluster,
  installChoice,
  installPath,
  readsOfBefore,
  serverWay,
  toInstall,
  underWay,
  type GuideInput,
} from '../src/lib/deployGuide.ts';
import { keptAs } from '../src/lib/serverState.ts';
import { DEFAULT_INSTALL } from '../src/model/schema.ts';
import type { Deployment, DeployRun, InstallMachine } from '../src/lib/serviceTypes.ts';

const NOW = Date.UTC(2027, 0, 4, 12);
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

/** Runs in the order they happened; the service lists the newest first. */
const runs = (...list: (Partial<DeployRun> & Pick<DeployRun, 'server' | 'step'>)[]): DeployRun[] =>
  list
    .map((r, i) => ({
      n: i + 1,
      at: ago(30),
      end: ago(29),
      result: 'ok' as const,
      refused: null,
      detail: '',
      ...r,
    }))
    .reverse();

const deployment = (fingerprints: boolean[], list: DeployRun[] = []): Deployment => ({
  project: 'Test',
  cluster: fingerprints.length > 1 ? 'test' : '',
  createdAt: ago(300),
  publicKey: '',
  open: true,
  servers: fingerprints.map((f, i) => ({
    index: i + 1,
    hostname: `node${i + 1}`,
    address: `192.0.2.${i + 1}`,
    fingerprint: f ? 'SHA256:x' : null,
  })),
  runs: list,
});

const machine = (server: number | null, more: Partial<InstallMachine> = {}): InstallMachine =>
  ({
    id: `m${server}`,
    firstSeen: ago(60),
    lastSeen: ago(60),
    serial: '',
    vendor: '',
    model: '',
    nics: [],
    assigned: server && {
      server,
      managementMac: '',
      bootDisks: { property: 'list', pattern: 'sda' },
      at: ago(5),
    },
    answeredAt: null,
    reported: null,
    firstBootAt: null,
    ...more,
  }) as InstallMachine;
const installed = {
  answeredAt: ago(20),
  reported: { at: ago(10), fqdn: '', bootDisks: [] },
  firstBootAt: ago(8),
};

const guide = (i: Partial<GuideInput> & Pick<GuideInput, 'deployment'>) =>
  deployGuide({
    path: 'iso',
    password: true,
    machines: [],
    network: true,
    iso: true,
    now: NOW,
    ...i,
  });
const nowAt = (g: ReturnType<typeof guide>) => [
  g.steps.find((s) => s.state === 'now')!.id,
  g.action,
  g.host,
];

describe('the guide through a deployment', () => {
  const two = deployment([false, false]);

  it('asks first how the servers get Proxmox VE, unless it shows already', () => {
    expect(nowAt(guide({ deployment: two, path: null }))).toEqual(['install', 'path', '']);
    const none = { password: false, machines: [] };
    expect(installPath(null, two, none)).toBeNull();
    expect(installPath(null, two, { ...none, password: true })).toBe('iso');
    expect(installPath(null, deployment([true, false]), none)).toBe('have');
    expect(installPath('iso', deployment([true, false]), none)).toBe('iso');
    // The answer is kept with the plan; what a new project starts with is none.
    const start = { ...DEFAULT_INSTALL };
    expect(chosenPath(start)).toBeNull();
    for (const path of ['iso', 'have'] as const)
      expect(chosenPath({ ...start, ...installChoice(path) })).toBe(path);
  });

  it('has no step for the installation when Proxmox VE is on the servers already', () => {
    // As in the lab: it began with the ISO, then the design said “installed”.
    const begun = { deployment: two, password: true, iso: true };
    expect(nowAt(guide({ ...begun, path: 'iso' }))[0]).toBe('install');
    const g = guide({ ...begun, path: 'have', already: true });
    expect(g.steps.map((s) => s.id)).toEqual([
      'start',
      'connect',
      'setup',
      'cluster',
      'storage',
      'finish',
    ]);
    expect(nowAt(g)).toEqual(['connect', 'connect', 'node1']);
    // Chosen in the deployment only: the step stays, done, so the choice can be changed there.
    expect(guide({ ...begun, path: 'have' }).steps[1]).toMatchObject({
      id: 'install',
      state: 'done',
    });
    // The answer of the design counts more than the way chosen before.
    const { meta, install } = keptAs('installed');
    expect(chosenPath({ ...DEFAULT_INSTALL, ...installChoice('iso'), ...install }, meta.mode)).toBe(
      'have',
    );
  });

  it('leaves a server alone on its first start, but not forever', () => {
    const starts = machine(1, { ...installed, firstBootAt: null });
    // Installed 10 minutes ago.
    expect(firstStart(1, [starts], NOW)).toBe(20 * 60_000);
    expect(firstStart(2, [starts], NOW)).toBe(0);
    expect(firstStart(1, [machine(1, installed)], NOW)).toBe(0);
    expect(firstStart(1, [starts], NOW + 21 * 60_000)).toBe(0);
  });

  it('says of every server without Proxmox VE what it waits for', () => {
    const { servers } = deployment([true, false, false, false, false]);
    const three = machine(3, { lastSeen: ago(2) });
    const list = [machine(1, installed), three, machine(4, { answeredAt: ago(1) })];
    const of3 = (m: InstallMachine) => toInstall(servers, new Set([1]), [m], NOW).get(3);
    expect(of3(machine(3))).toBe('silent');
    expect(of3({ ...three, occupied: true })).toBe('occupied');
    expect(nowAt(guide({ deployment: two, machines: [machine(1, { occupied: true })] }))[1]).toBe('occupied'); // prettier-ignore
    expect([...toInstall(servers, new Set([1]), list, NOW)]).toEqual([
      [2, 'next'],
      [3, 'assigned'],
      [4, 'installing'],
      [5, 'waits'],
    ]);
    expect(toInstall(servers.slice(0, 1), new Set([1]), list).size).toBe(0);
  });

  it('says when an installed machine started from the ISO again', () => {
    // It asked for its answer before it was installed 10 minutes ago.
    const first = machine(1, { ...installed, firstBootAt: null, lastSeen: ago(20) });
    expect(isoAgain(first, NOW)).toBe(false);
    const again = { ...first, lastSeen: ago(1) };
    expect(isoAgain(again, NOW)).toBe(true);
    expect(nowAt(guide({ deployment: two, machines: [again] }))).toEqual([
      'install',
      'isoAgain',
      'node1',
    ]);
    // Also after a later restart; not any more once it is away from the ISO for a while.
    expect(isoAgain(machine(1, { ...installed, lastSeen: ago(1) }), NOW)).toBe(true);
    expect(isoAgain(machine(1, { ...installed, lastSeen: ago(9) }), NOW)).toBe(false);
    expect(isoAgain(again, NOW + 20 * 60_000)).toBe(false);
    expect(isoAgain(machine(1, { lastSeen: ago(1) }), NOW)).toBe(false);
    // What ran on it since then ran from its disk: the ISO is out of the way.
    const after = [{ server: 1, result: 'ok', end: ago(0.5) }] as unknown as DeployRun[];
    expect(isoAgain(again, NOW, after)).toBe(false);
    const before = [{ server: 1, result: 'ok', end: ago(5) }] as unknown as DeployRun[];
    expect(isoAgain(again, NOW, before)).toBe(true);
    expect(isoAgain(again, NOW, [{ ...after[0]!, server: 2 }])).toBe(true);
  });

  it('knows the machines an installation from the ISO left behind', () => {
    const waits = machine(1);
    const answered = machine(2, { answeredAt: ago(3) });
    expect(underWay([waits, answered, machine(null), machine(3, installed)])).toEqual([
      waits,
      answered,
    ]);
  });

  it('opens the parts of the installation one after the other', () => {
    const at = (i: Partial<GuideInput>) => guide({ deployment: two, ...i });
    const none = at({ password: false, network: false, iso: false });
    expect(none.parts).toEqual({
      password: 'now',
      network: 'later',
      iso: 'later',
      machines: 'later',
    });
    expect(at({ network: false, iso: false }).action).toBe('network');
    expect(at({ iso: false }).action).toBe('iso');
    expect(at({}).action).toBe('machines');
    // The DHCP server stopped with StrataProx: without it the next machine gets no address.
    expect(at({ network: false }).action).toBe('network');
  });

  it('follows a machine from its question to its first start', () => {
    const at = (m: InstallMachine) => nowAt(guide({ deployment: two, machines: [m] })).slice(1);
    expect(at(machine(null))).toEqual(['assign', '']);
    // It asks by itself; not heard for long, someone has to look.
    expect(at(machine(1, { lastSeen: ago(2) }))).toEqual(['asks', 'node1']);
    expect(at(machine(1))).toEqual(['silent', 'node1']);
    const late = machine(1);
    late.assigned!.at = ago(121);
    expect(at(late)).toEqual(['expired', 'node1']);
    // With its answer the time no longer matters.
    expect(at({ ...late, answeredAt: ago(1) })).toEqual(['installing', 'node1']);
    expect(at(machine(1, { ...installed, firstBootAt: null }))).toEqual(['firstBoot', 'node1']);
    // The next one nobody took yet, by its name.
    expect(at(machine(1, installed))).toEqual(['machines', 'node2']);
  });

  it('goes from connecting to the storage, for a cluster', () => {
    const both = [machine(1, installed), machine(2, installed)];
    const at = (...list: Parameters<typeof runs>) =>
      nowAt(guide({ deployment: deployment([true, true], runs(...list)), machines: both }));
    const checks = [
      { server: 1, step: 'check' as const },
      { server: 2, step: 'check' as const },
    ];
    const setups = [
      { server: 1, step: 'setup' as const, apply: true },
      { server: 2, step: 'setup' as const, apply: true },
    ];
    const create = { server: 1, step: 'cluster' as const, apply: true };
    const join = { server: 2, step: 'join' as const, apply: true };
    expect(at()).toEqual(['connect', 'connect', 'node1']);
    expect(at(checks[0]!)).toEqual(['connect', 'connect', 'node2']);
    expect(at(...checks)).toEqual(['setup', 'setup', 'node1']);
    expect(at(...checks, setups[0]!)).toEqual(['setup', 'setup', 'node2']);
    // The first one works: the others can follow it by themselves afterwards.
    const works = { ...setups[0]!, end: null, result: null };
    expect(at(...checks, works)).toEqual(['setup', 'running', 'node1']);
    expect(at(...checks, setups[1]!, works)).toEqual(['setup', 'running', 'node1']);
    expect(at(...checks, ...setups)).toEqual(['cluster', 'create', 'node1']);
    expect(at(...checks, ...setups, create)).toEqual(['cluster', 'join', 'node2']);
    expect(at(...checks, ...setups, create, join)).toEqual(['storage', 'services', 'node1']);
    expect(at(...checks, ...setups, create, join, create)).toEqual(['finish', 'finish', '']);
    // A script that asks does not go on by itself.
    const asks = { ...create, end: null, result: null, question: { id: 1, kind: 'erase' as const, host: 'node1', text: '?' } }; // prettier-ignore
    expect(at(...checks, ...setups, create, join, asks)).toEqual(['storage', 'question', 'node1']);
    // Everything through, and an old disk is cleared meanwhile: not the end while it asks or works.
    const clears = { server: 2, step: 'disks' as const, end: null, result: null };
    const through = [...checks, ...setups, create, join, create];
    expect(at(...through, clears)).toEqual(['finish', 'running', 'node2']);
    expect(at(...through, { ...clears, question: { ...asks.question, host: 'node2' } })).toEqual(['finish', 'question', 'node2']); // prettier-ignore
    // A question left empty: its step is still open, so it is not the end yet.
    const left = guide({ deployment: deployment([true, true], runs(...checks, ...setups, create, join, create)), machines: both, later: 1 }); // prettier-ignore
    expect(nowAt(left)).toEqual(['finish', 'leftOut', 'node1']);
    expect(left.steps.find((s) => s.id === 'storage')!.state).toBe('open');
    // Disks somebody said no to are no fault; a real problem comes first.
    const no = { ...create, leftOut: 2 };
    expect(at(...checks, ...setups, create, join, no)).toEqual(['finish', 'leftOut', 'node1']);
    expect(at(...checks, ...setups, create, join, { ...no, problems: 1 })).toEqual([
      'finish',
      'left',
      'node1',
    ]);
  });

  it('does not end while a server is being replaced', () => {
    const both = [machine(1, installed), machine(2, installed)];
    const cluster = { server: 1, step: 'cluster' as const, apply: true };
    const list = runs(
      { server: 1, step: 'check' },
      { server: 2, step: 'check' },
      { server: 1, step: 'setup', apply: true },
      { server: 2, step: 'setup', apply: true },
      cluster,
      { server: 2, step: 'join', apply: true },
      cluster,
    );
    const d = deployment([true, true], list);
    expect(nowAt(guide({ deployment: d, machines: both }))[0]).toBe('finish');
    // Another machine in its place starts from the ISO.
    const asks = [both[0]!, machine(2, { ...installed, lastSeen: ago(1) })];
    const hangs = guide({ deployment: d, machines: asks });
    expect(nowAt(hangs)).toEqual(['cluster', 'isoAgain', 'node2']);
    expect(hangs.allDone).toBe(false);
    // Taken out of the cluster, as a read since shows.
    const read = (nodes: string[], minutes: number) => ({
      collectedAt: ago(minutes),
      cluster: { name: 'test', nodes },
    });
    expect(leftCluster(d, [read(['node1', 'node2'], 5)])).toEqual(new Set());
    expect(leftCluster(d, [read(['node1'], 40)])).toEqual(new Set());
    const gone = leftCluster(d, [read(['node1', 'node2'], 20), read(['node1'], 5)]);
    expect(gone).toEqual(new Set([2]));
    expect(nowAt(guide({ deployment: d, machines: both, gone }))).toEqual([
      'cluster',
      'reinstall',
      'node2',
    ]);
  });

  it('brings the guests of a lost cluster back before it ends', () => {
    const machines = [machine(1, installed)];
    const upTo = runs(
      { server: 1, step: 'check' },
      { server: 1, step: 'setup', apply: true },
      { server: 1, step: 'cluster', apply: true },
    );
    const at = (list: DeployRun[], restore = true) => {
      const g = guide({ deployment: deployment([true], list), machines, restore });
      return [...nowAt(g), g.allDone];
    };
    expect(at(upTo, false)).toEqual(['finish', 'finish', '', true]);
    expect(at(upTo)).toEqual(['guests', 'guests', 'node1', false]);
    const restored = (over: Partial<DeployRun>) =>
      runs(...[...upTo].reverse(), { server: 1, step: 'restore', ...over });
    // A dry run that still has something to do is not the end; one with nothing left is.
    expect(at(restored({ apply: false }))[0]).toBe('guests');
    expect(at(restored({ apply: false, nothing: true }))[3]).toBe(true);
    expect(at(restored({ apply: true }))).toEqual(['finish', 'finish', '', true]);
  });

  it('has no cluster step for one server, and leaves the ISO out when it is installed', () => {
    const g = guide({ deployment: deployment([false]), path: 'have', password: false });
    expect(g.steps.map((s) => s.id)).not.toContain('cluster');
    expect(nowAt(g)).toEqual(['connect', 'connect', 'node1']);
    expect(nowAt(guide({ deployment: { ...two, open: false } }))[1]).toBe('unlock');
  });

  it('goes back when a server is installed again', () => {
    const d = deployment([true], runs({ server: 1, step: 'check' }));
    expect(guide({ deployment: d, machines: [machine(1, installed)] }).action).toBe('setup');
    const g = guide({ deployment: d, machines: [machine(1)] });
    expect([g.action, g.host, g.installed.size]).toEqual(['silent', 'node1', 0]);
  });
});

describe('servers installed anew', () => {
  const three = deployment([true, false, false]);
  const before = (machines: InstallMachine[], d = three, path: 'iso' | 'have' = 'iso') =>
    readsOfBefore(d, path, guide({ deployment: d, machines }).installed, machines);

  it('takes reads as outdated only for those still to be installed', () => {
    expect(before([])).toEqual([2, 3]);
    expect(before([machine(1)])).toEqual([1, 2, 3]);
    expect(before([machine(1, installed)])).toEqual([2, 3]);
    expect(before([], three, 'have')).toEqual([]);
    // Read in this deployment: that is how it is now.
    const read = deployment([true, false, false], runs({ server: 2, step: 'read' }));
    expect(before([], read)).toEqual([3]);
  });

  it('can be connected by hand once installed, also when the first start does not report', () => {
    const waits = machine(1, { ...installed, firstBootAt: null });
    expect(guide({ deployment: deployment([true, false]), machines: [waits] }).installed.size).toBe(
      0,
    );
    expect(canConnect(1, 'iso', new Set(), [waits])).toBe(true);
    expect(canConnect(2, 'iso', new Set(), [waits])).toBe(false);
    expect(canConnect(1, 'iso', new Set(), [machine(1)])).toBe(false);
  });

  it('shows the way of each one', () => {
    const way = (first: boolean, cluster: boolean, there: boolean, stage: 'setup' | 'done') =>
      serverWay({ stage, next: true, waits: null }, first, cluster, there).map(
        (w) => `${w.id} ${w.state}`,
      );
    expect(way(true, true, true, 'setup')).toEqual([
      'installed done',
      'connect done',
      'setup now',
      'create later',
      'services later',
    ]);
    expect(way(false, true, false, 'setup')[0]).toBe('installed now');
    expect(way(false, true, true, 'done').at(-1)).toBe('join done');
    expect(way(true, false, true, 'done').map((x) => x.split(' ')[0])).toEqual([
      'installed',
      'connect',
      'setup',
      'services',
    ]);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { plannedIn } from '../service/deploy.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { readCollectorFile } from '../src/engine/collector.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { summarize, type DaySummary } from '../src/engine/readHistory.ts';
import { startNicRound } from '../src/engine/nicRename.ts';
import { startRound } from '../src/engine/updateRound.ts';
import { nightsOf, rebuildFrom, suggestedNight } from '../src/engine/rebuild.ts';
import { provenKeys } from '../src/engine/scriptSteps.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { untouched } from '../src/lib/untouched.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { ProjectDataSchema, type ProjectData } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

const NOW = new Date('2026-12-24T08:00:00Z');
const AT = '2026-12-22T01:30:00Z';

const facts = (raw = fakeCluster()): Record<string, ServerFacts> =>
  Object.fromEntries(
    raw.map((r, i) => {
      const [f] = readCollectorFile(JSON.stringify(r));
      return [String(i + 1), f!.parse.ok ? f!.parse.value : (null as never)];
    }),
  );
/** The cluster of the fixture, once imported. */
const imported = (): ProjectData => {
  const r = importCluster(fakeCluster() as never, createDefaultProject(NOW));
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const rebuild = (lost: ProjectData, servers = facts()) =>
  rebuildFrom(lost, { servers, at: AT, day: '2026-12-22' }, { name: 'prod again', now: NOW });

describe('the project to set a lost cluster up again', () => {
  it('can be deployed, also for an imported cluster', () => {
    const lost = imported();
    expect(() => plannedIn(serializeProject(lost))).toThrow('running');
    const { project } = rebuild(lost);
    expect(ProjectDataSchema.safeParse(project).success).toBe(true);
    const planned = plannedIn(serializeProject(project));
    expect(planned.servers.map((s) => [s.hostname, s.address])).toEqual([
      ['pve1', '192.168.10.11'],
      ['pve2', '192.168.10.12'],
      ['pve3', '192.168.10.13'],
    ]);
    expect(project.config.meta).toMatchObject({ name: 'prod again', mode: 'new', pveVersion: 9 });
    expect(project.config.meta.running).toBeUndefined();
    expect(project.config.install).toMatchObject({ done: false });
    expect(untouched(project.config)).toBe(false);
    expect(project.rebuild).toEqual({
      of: 'prod',
      at: AT,
      day: '2026-12-22',
      nodes: { '100': 'pve1', '101': 'pve2', '200': 'pve3' },
    });
    // It survives being saved.
    const again = parseProjectFile(serializeProject(project));
    expect(again.ok && again.project.rebuild).toEqual(project.rebuild);
  });

  it('starts with nothing done: the old reads would tick the steps', () => {
    const lost = imported();
    lost.checklistState = { 'cluster.create': true };
    lost.follows = '0123456789abcdef';
    lost.taskLog = [];
    const { project } = rebuild(lost);
    const plan = planNetwork(project.config);
    const deployment = buildDeploymentPlan(project.config, plan);
    const keys = [...deployment.perNode.flat(), ...deployment.cluster].map((s) => s.key);
    const proven = (servers: ProjectData['servers']) =>
      provenKeys(keys, verifyServers(project.config, plan, servers).passing, null, new Map());
    expect(proven(facts()).length).toBeGreaterThan(0);
    expect(proven(project.servers)).toEqual([]);
    expect(project.checklistState).toEqual({});
    expect([project.follows, project.taskLog]).toEqual([undefined, undefined]);
  });

  it('leaves the lost one as it is', () => {
    const lost = imported();
    const before = structuredClone(lost);
    rebuild(lost);
    expect(lost).toEqual(before);
  });

  it('forgets the names of the old cards, which the script gives anew on Proxmox VE 9', () => {
    const lost = imported();
    expect(lost.config.network.nicGroups[0]!.names).toEqual(['eno1', 'eno2']);
    lost.config.network.nodeNicNames = { '2': [['x1', 'x2']] };
    const { network } = rebuild(lost).project.config;
    expect(network.nicGroups.every((g) => g.names === undefined)).toBe(true);
    expect(network.nodeNicNames).toBeUndefined();
    // Version 8 cannot name them.
    const old = imported();
    old.config.meta.pveVersion = 8;
    const eight = Object.fromEntries(
      Object.entries(facts()).map(([k, f]) => [k, { ...f, pveVersion: '8.4.1' }]),
    );
    expect(rebuild(old, eight).project.config.network.nicGroups[0]!.names).toEqual([
      'eno1',
      'eno2',
    ]);
  });

  it('takes the hardware of that night, and tells what else differs', () => {
    const lost = imported();
    lost.config.cluster.compute.ramPerNodeGb = 512;
    lost.config.meta.pveVersion = 8;
    lost.config.storage.ceph.osdsPerNode = 5;
    const r = rebuild(lost);
    expect(r.project.config.cluster.compute.ramPerNodeGb).toBe(256);
    expect(r.project.config.meta.pveVersion).toBe(9);
    expect(r.taken.map((t) => [t.hosts, t.line.take])).toEqual([
      [['pve1', 'pve2', 'pve3'], 'version'],
      [['pve1', 'pve2', 'pve3'], 'hardware'],
    ]);
    expect(r.open.some((o) => o.line.go?.step === 'storage')).toBe(true);
    expect(r.unread).toEqual([]);
    const two = facts();
    delete two['3'];
    expect(rebuild(lost, two).unread).toEqual(['pve3']);
  });

  it('has the guests of that night: new ones too, without those deleted before', () => {
    const lost = imported();
    const [web, ...rest] = lost.guests;
    // Made in Proxmox VE and never taken over: 101. Deleted on the servers: 900. An idea: 901.
    lost.guests = [
      { ...web!, cores: 1, purpose: 'Shop' },
      ...rest.filter((g) => g.id !== 101),
      { ...web!, id: 900, name: 'old', seen: true, adopted: false },
      { ...web!, id: 901, name: 'idea', seen: undefined, adopted: false, draft: true },
    ];
    const r = rebuild(lost);
    expect(r.added.map((g) => g.id)).toEqual([101]);
    expect(r.gone.map((g) => g.id)).toEqual([900]);
    expect(r.project.guests.map((g) => [g.id, g.seen])).toEqual([
      [100, false],
      [101, false],
      [200, false],
      [901, false],
    ]);
    // As it was that night, with what only the project knows.
    expect(r.project.guests[0]).toMatchObject({ cores: 4, purpose: 'Shop' });
  });

  it('knows the datastore of the backup server, and which guests HA watched', () => {
    const lost = imported();
    // Imported before StrataProx kept its name.
    const store = lost.config.backup.datastore;
    expect(store).toBeDefined();
    delete lost.config.backup.datastore;
    lost.guests = lost.guests.map((g) => ({ ...g, ha: !g.ha }));
    const source = { servers: facts(), at: AT, datastore: store! };
    const { project } = rebuildFrom(lost, source, { name: 'x', now: NOW });
    expect(project.config.backup.datastore).toBe(store);
    expect(project.guests.filter((g) => g.ha).map((g) => g.id)).toEqual([100]);
  });

  it('takes the design as it ran, not an open change or edits', () => {
    const lost = imported();
    lost.asRuns = structuredClone(lost.config);
    lost.config.network.addressing.gateway = '192.168.10.254';
    const { project } = rebuild(lost);
    expect(project.config.network.addressing.gateway).toBe('192.168.10.1');
    expect(project.asRuns).toBeUndefined();
  });
});

describe('a project in the store', () => {
  it('keeps every part it has, and none of the one before', () => {
    const lost = imported();
    const full: Required<ProjectData> = {
      ...lost,
      testResults: {},
      routinesDone: {},
      recordSigned: '2026-12-01',
      handover: { points: {} },
      approval: { name: 'Kim', company: '', at: AT, config: lost.config, guests: [] },
      taskLog: [],
      change: { name: 'More disks', startedAt: AT, before: lost.config } as never,
      prepared: [
        { id: 'p1', name: 'Later', at: AT, by: '', base: lost.config, config: lost.config },
      ],
      asRuns: lost.config,
      history: [],
      follows: '0123456789abcdef',
      rebuild: { of: 'prod', at: AT },
      deployed: { at: AT, complete: true },
      ranWith: { cluster: '0123456789abcdef' },
      ready: {},
      followsBackup: '0123456789abcdef',
      devices: [
        { connection: '0123456789abcdef', of: 'qdevice' },
        { hand: { name: 'core', maker: 'cisco', makerName: '', model: '', version: '1', every: 90, looked: '2026-12-01', known: [] }, of: 'switch-0' }, // prettier-ignore
      ],
      backupServer: { collectedAt: AT, host: 'pbs', version: '4', datastores: [], jobs: [] },
      updateRound: startRound(lost.config, lost.servers, NOW),
      leftRound: startRound(lost.config, lost.servers, NOW),
      nicRound: startNicRound(lost.config, lost.servers, {}, NOW),
      restoreTests: { done: [] },
      moves: [],
      services: [{ id: 's1', name: 'ERP', guests: [101], needs: [], contact: '', note: '' }],
    };
    // A new part of a project belongs in here, and in `pickProjectData`.
    const parts = Object.keys(
      (ProjectDataSchema as unknown as { out: { shape: object } }).out.shape,
    ).sort();
    expect(Object.keys(full).sort()).toEqual(parts);
    const store = createProjectStore(undefined);
    store.getState().loadProject(full);
    expect(Object.keys(pickProjectData(store.getState())).sort()).toEqual(parts);
    store.getState().loadProject(createDefaultProject(NOW));
    expect(Object.keys(pickProjectData(store.getState())).sort()).toEqual(
      ['checklistState', 'config', 'guests', 'riskAcceptances', 'servers'].sort(),
    );
  });
});

describe('the last good night', () => {
  const day = (n: number, over: Partial<DaySummary> = {}): DaySummary => {
    const at = new Date(2026, 11, n, 2, 30);
    return { ...summarize(JSON.stringify(fakeCluster()[0]), at), ...over };
  };
  const guests = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      id: 100 + i,
      name: `g${i}`,
      type: 'vm' as const,
      node: 'pve1',
    }));
  const hosts = (...names: string[]) => names.map((host) => ({ host, pve: '9.1', kernel: '' }));
  const well = { hosts: hosts('pve1', 'pve2', 'pve3'), guests: guests(10) };
  const suggested = (days: DaySummary[]) => suggestedNight(nightsOf(days))?.day ?? null;

  it('is the newest while nothing happened, also when one guest was deleted', () => {
    expect(suggested([])).toBeNull();
    const days = [day(1, well), day(2, well), day(3, { ...well, guests: guests(9) })];
    expect(suggested(days)).toBe('2026-12-03');
    expect(nightsOf(days).map((n) => [n.day, n.guests, n.bad])).toEqual([
      ['2026-12-03', 9, false],
      ['2026-12-02', 10, false],
      ['2026-12-01', 10, false],
    ]);
  });

  it('is the one before many guests or a server were gone', () => {
    const less = { ...well, guests: guests(4) };
    const broken = { hosts: hosts('pve1'), guests: guests(1) };
    expect(suggested([day(1, well), day(2, well), day(3, less), day(4, broken)])).toBe(
      '2026-12-02',
    );
    expect(suggested([day(1, well), day(2, { ...well, hosts: hosts('pve1', 'pve2') })])).toBe(
      '2026-12-01',
    );
  });

  it('is not from long ago when the cluster was made smaller then', () => {
    const small = { ...well, guests: guests(3) };
    const days = [day(1, well), ...Array.from({ length: 10 }, (_, i) => day(i + 2, small))];
    expect(suggested(days)).toBe('2026-12-11');
  });
});

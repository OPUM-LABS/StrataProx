// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan, changeOrder } from '../src/engine/changePlan.ts';
import { documentProject } from '../src/engine/report/documentProject.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { blankValue, blanksIn, fillBlanks } from '../src/lib/blanks.ts';
import { doneOf } from '../src/lib/pausedChange.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { parseHash } from '../src/lib/routes.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { backupNowWay } from '../src/engine/backupNow.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { changedSince } from '../src/engine/changeGuests.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { notThere } from '../src/engine/notThere.ts';
import { roundScript } from '../src/engine/roundScript.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import type { Guest } from '../src/model/guests.ts';
import { SAMPLES } from '../src/model/samples.ts';

const imported = (): ProjectData => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};
/** A cluster that runs, with a fourth server under way: two of its steps are done. */
function open() {
  let time = Date.parse('2026-12-31T08:00:00Z');
  const store = createProjectStore(undefined, () => new Date((time += 1000)));
  const s = () => store.getState();
  s().loadProject(imported());
  s().startChange('Add pve4');
  s().updateCluster({ nodeCount: 4 });
  for (const k of ['change.before.health', 'change.add.pve4', 'change.net.pve2']) s().setChecklistStep(k, true); // prettier-ignore
  return { s, saved: () => pickProjectData(s()) };
}
const DEAD = { kind: 'server', node: 2 } as const;

describe('a failure while a change is open', () => {
  it('comes first, on the cluster as it was, and the change waits', () => {
    const { s, saved } = open();
    const target = s().config;
    s().startRepair('Replace pve2', DEAD);
    expect(s().config.cluster.nodeCount).toBe(3);
    expect(s().change).toMatchObject({ name: 'Replace pve2', repair: DEAD, paused: { change: { name: 'Add pve4' } } }); // prettier-ignore
    expect(doneOf(s().change!.paused!)).toBe(2);
    // The ticks of the one are none of the other.
    expect(Object.keys(s().checklistState).filter((k) => k.startsWith('change.'))).toEqual([]);
    const plan = buildChangePlan(s().config, s().change!, 'en', s().servers);
    expect(plan.change[0]!.id).toMatch(/^change\.repair\..+\.dead$/);
    expect(plan.items).toEqual([]);
    // Saved and read again, all of it is still there.
    const read = parseProjectFile(serializeProject(saved(), new Date()));
    expect(read.ok && read.project.change?.paused?.config.cluster.nodeCount).toBe(4);
    expect(documentProject(saved()).config.cluster.nodeCount).toBe(3);
    s().cancelChange();
    expect(s().change).toMatchObject({ name: 'Add pve4' });
    expect(s().change!.paused).toBeUndefined();
    expect(s().config.cluster).toEqual(target.cluster);
    expect(s().config.network).toEqual(target.network);
    expect(s().checklistState).toMatchObject({ 'change.add.pve4': true, 'change.net.pve2': true }); // prettier-ignore
  });

  it('lets it go on once it is repaired: with what was edited, and without the steps of the new server', () => {
    const { s } = open();
    s().startRepair('Replace pve2', DEAD);
    s().updateReport({ customer: 'Somebody' });
    s().changeHardware((c) => ({ ...c, cluster: { ...c.cluster, compute: { ...c.cluster.compute, ramPerNodeGb: 777 } } })); // prettier-ignore
    // Nobody edits the design by accident while a server is being replaced.
    expect(s().config.cluster.compute.ramPerNodeGb).not.toBe(777);
    s().answerHeld('join');
    const before = s().finishChange('Before the repair', 0)!;
    expect(before.change).toBeUndefined();
    expect(s().history!.at(-1)).toMatchObject({
      name: 'Replace pve2',
      replaced: { kind: 'server' },
    });
    expect(s().change!.name).toBe('Add pve4');
    expect(s().config.cluster.nodeCount).toBe(4);
    expect(s().config.cluster.compute.ramPerNodeGb).toBe(777);
    expect(s().change!.before.cluster.compute.ramPerNodeGb).toBe(777);
    expect(s().change!.before.cluster.nodeCount).toBe(3);
    expect(s().config.report.customer).toBe('Somebody');
    // The new pve2 has nothing of it yet, and the health is looked at again.
    expect(s().checklistState['change.net.pve2']).toBeUndefined();
    expect(s().checklistState['change.before.health']).toBeUndefined();
    expect(s().checklistState['change.add.pve4']).toBe(true);
  });

  it('stays out of a shared link, and is the same change after it', () => {
    const { s, saved } = open();
    const was = saved();
    s().startRepair('Replace pve2', DEAD);
    const during = saved();
    expect(JSON.stringify(sharedProject(during))).not.toContain('Add pve4');
    s().finishChange('x', 0);
    const after = saved();
    expect(was.change!.name).toBe(after.change!.name);
    expect(during.change!.paused!.change.startedAt).toBe(after.change!.startedAt);
  });

  it('starts at once when nothing else is open', () => {
    const { s } = open();
    s().cancelChange();
    s().startRepair('Replace pve2', DEAD);
    expect(s().change!.paused).toBeUndefined();
    expect(s().change!.repair).toEqual(DEAD);
  });
});

describe('a prepared change', () => {
  it('is prepared again when it is started and cancelled', () => {
    const { s } = open();
    s().cancelChange();
    const id = s().prepareChange('A fifth server', 'Vera')!;
    s().updateCluster({ nodeCount: 5 });
    s().leavePrepared();
    expect(s().startPrepared(id)).toBe(true);
    expect(s().prepared).toBeUndefined();
    s().updateCluster({ nodeCount: 6 });
    s().cancelChange();
    expect(s().change).toBeUndefined();
    expect(s().config.cluster.nodeCount).toBe(3);
    // With what was edited while it was open.
    expect(s().prepared).toHaveLength(1);
    expect(s().prepared![0]).toMatchObject({ id, name: 'A fifth server', by: 'Vera' });
    expect(s().prepared![0]!.config.cluster.nodeCount).toBe(6);
    expect(s().startPrepared(id)).toBe(true);
    s().finishChange('x', 0);
    expect(s().prepared).toBeUndefined();
  });
});

describe('a disk of a ZFS pool', () => {
  const broken = () => {
    const p = imported();
    const f = p.servers['1']!;
    f.disks = [{ ...f.disks[0]!, name: 'sdx', serial: 'S-OLD', used: true, rotational: true, wear: { used: null, hours: 9, written: null, healthy: null, errors: 3, recent: null } }]; // prettier-ignore
    f.diskUse = [{ kind: 'zfs', name: 'tank', storages: [], disks: ['sdx'], layout: 'raidz2' }];
    f.zfs = [{ name: 'tank', well: false }];
    return p;
  };

  it('has steps to tick, with its pool in the commands', () => {
    const store = createProjectStore(undefined, () => new Date('2026-12-31T08:00:00Z'));
    store.getState().loadProject(broken());
    store.getState().startRepair('x', { kind: 'pool-disk', node: 1, pool: 'tank' });
    const { config, change, servers } = store.getState();
    const plan = buildChangePlan(config, change!, 'en', servers);
    const host = servers['1']!.host;
    expect(plan.change.map((s) => s.id)).toEqual(['find', 'swap', 'replace', 'wait'].map((x) => `change.repair.${host}.pool.${x}`)); // prettier-ignore
    expect(plan.change[0]!.commands).toContain('grep S-OLD');
    expect(parseHash('#/change/pool-disk-1')).toEqual({ view: 'change', repair: { kind: 'pool-disk', node: 1 } }); // prettier-ignore
  });

  it('takes the names somebody enters into its commands, and nothing that would do more', () => {
    const line =
      'zpool replace tank <OLD-DISK> /dev/disk/by-id/<NEW-DISK>   # <NEW-DISK> is the new one';
    expect(blanksIn(line)).toEqual(['OLD-DISK', 'NEW-DISK']);
    expect(fillBlanks(line, { 'OLD-DISK': 'sdx', 'NEW-DISK': '/dev/disk/by-id/ata-X_1' })).toBe(
      'zpool replace tank sdx /dev/disk/by-id/ata-X_1   # <NEW-DISK> is the new one',
    );
    for (const bad of ['a b', 'x; reboot', '$(reboot)', '`x`', '-f', 'x|y', ''])
      expect(blankValue(bad), bad).toBeNull();
    expect(fillBlanks(line, { 'OLD-DISK': 'x; reboot' })).toBe(line);
  });
});

describe('the order of a change', () => {
  const running = () => {
    const p = SAMPLES.find((x) => x.id === 'ceph-3-node')!.build(new Date('2026-12-01T08:00:00Z'));
    Object.assign(p.config.meta, { running: true, unread: [] });
    p.config.storage.extra = [{ ...newExtraStorage(p.config, 'local-zfs'), id: 'tank', nodes: [1], disks: { count: 0, media: 'hdd', sizeTb: 18, disks: 8 } } as never]; // prettier-ignore
    return p;
  };
  it('names the ports of the switches faster cables need, also after a second edit', () => {
    const p = running();
    p.config.network.nicGroups = [
      { count: 2, speed: '1G' },
      { count: 4, speed: '10G' },
    ];
    const store = createProjectStore(undefined, () => new Date('2026-12-31T08:00:00Z'));
    const s = () => store.getState();
    s().loadProject(p);
    s().startChange('Faster');
    const faster = s().config.network.nicGroups.map((g, i) => (i === 1 ? { ...g, speed: '25G' as const } : g)); // prettier-ignore
    s().changeSwitches((c) => ({ ...c, network: { ...c.network, nicGroups: faster } }));
    const ports = () => changeOrder(s().change!.before, s().config).filter((l) => l.id.startsWith('switch-port-')); // prettier-ignore
    const first = ports();
    expect(first.length).toBeGreaterThan(0);
    expect(first[0]!.item).toMatch(/^25 GbE port, SFP28, on Switch/);
    expect(first[0]!.open).toBeDefined();
    s().updateReport({ customer: 'x' });
    s().updateCompute({ ramPerNodeGb: 1024 });
    expect(ports()).toEqual(first);
    // Nothing of it without another cable.
    s().cancelChange();
    s().startChange('Only RAM');
    s().updateCompute({ ramPerNodeGb: 1024 });
    expect(ports()).toEqual([]);
  });
});

it('servers that are there already are bought what the design wants in them since then', () => {
  const store = createProjectStore(undefined, () => new Date('2026-12-31T08:00:00Z'));
  const s = () => store.getState();
  s().loadProject(SAMPLES.find((x) => x.id === 'ceph-3-node')!.build(new Date('2026-12-01T08:00:00Z'))); // prettier-ignore
  const ram = () => billOfMaterials(s().config, planNetwork(s().config)).find((l) => l.id === `ram-${s().config.cluster.compute.ramPerNodeGb}`)!; // prettier-ignore
  s().setServerThere(1, true);
  expect(ram().count).toBe(2);
  s().updateCompute({ ramPerNodeGb: 1024 });
  expect(ram().count).toBe(3);
});

it('what is changed in a change is told apart from what was different before it', () => {
  const g = (id: number, cores: number) => ({ id, name: `g${id}`, cores }) as unknown as Guest;
  expect([...changedSince([g(100, 2), g(101, 4), g(102, 1)], [g(100, 2), g(101, 2)])]).toEqual([101, 102]); // prettier-ignore
});

it('bridges and storages no server has are named, and those that are there are not', () => {
  const p = imported();
  const plan = planNetwork(p.config);
  expect(notThere(p.config, plan, p.servers).bridges.size).toBe(0);
  for (const f of Object.values(p.servers)) f.live.storageStatus = [{ id: 'NAS_iso', active: true }] as never; // prettier-ignore
  p.config.storage.extra.push({ ...newExtraStorage(p.config, 'shared-file'), id: 'not-made' });
  expect([...notThere(p.config, planNetwork(p.config), p.servers).storages]).toEqual(['not-made']);
  // A new one that nobody has read yet hides nothing; without one that belongs to it nobody can tell.
  const more = structuredClone(p.config);
  more.cluster.nodeCount += 1;
  expect([...notThere(more, planNetwork(more), p.servers).storages]).toEqual(['not-made']);
  expect(notThere(p.config, plan, { 1: p.servers['1']! }).storages.size).toBe(0);
});

it('a backup right now goes where the last one is, on the server of the guest', () => {
  const p = imported();
  const guest = p.servers['1']!.guests.list!.find((x) => x.node === p.servers['1']!.host)!;
  const stored = [{ storage: 'store1', type: 'dir', guests: [{ id: guest.id, count: 1, newest: 1, verified: null, lastGood: null, damaged: 0 }] }]; // prettier-ignore
  for (const f of Object.values(p.servers)) f.stored = stored as never;
  expect(backupNowWay(p.config, p.servers, guest.id)).toMatchObject({ storage: 'store1' });
  const task = { kind: 'backups', step: 'save', guest: guest.id } as const;
  expect(roundScript(p, { ...task, server: 1 }, 'en')!.script).toContain(`vzdump ${guest.id} --storage store1 --mode snapshot`); // prettier-ignore
  // Not on another server, and never with a name that is no name.
  expect(roundScript(p, { ...task, server: 2 }, 'en')).toBeNull();
  for (const f of Object.values(p.servers)) f.stored = [{ ...stored[0]!, storage: 'x; reboot' }] as never; // prettier-ignore
  expect(roundScript(p, { ...task, server: 1 }, 'en')).toBeNull();
});

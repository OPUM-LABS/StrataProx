// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { backupLines } from '../src/engine/changeChecks.ts';
import { coverOf, guestsRead } from '../src/engine/guestCover.ts';
import { besideDesign, runningState } from '../src/lib/operation.ts';
import { nodeCompute } from '../src/model/derive.ts';
import { openPoints } from '../src/engine/report/openPoints.ts';
import { describedProject } from '../src/engine/asBuilt.ts';
import { startMaintenance } from '../src/engine/updateRound.ts';
import { pointRoutines } from '../src/lib/agreed.ts';
import { nightReport } from '../src/lib/nightly.ts';
import { allStrays } from '../src/lib/strays.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { cableTables } from '../src/engine/cableTable.ts';
import { handoverPackage } from '../src/engine/handoverPackage.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { powers, quorateNow, serverStates } from '../src/engine/serverState.ts';
import { first } from '../src/engine/report/emergency.ts';
import { contextOf } from '../src/engine/report/build.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ChangeSchema, type ProjectData } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** What the testers of round 28 found that could do harm. */

const START = '2027-01-01T12:00:00.000Z';
function cluster(): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  p.config.meta.running = true;
  return p;
}
const store = (p: ProjectData, now = START) => {
  const s = createProjectStore({ getItem: () => null, setItem: () => undefined, removeItem: () => undefined }, () => new Date(now)); // prettier-ignore
  s.getState().loadProject(structuredClone(p));
  return s;
};

describe('how a server is', () => {
  const reads = () => cluster().servers;
  it('is said by the side with the majority, not by one that is cut off', () => {
    const servers = reads();
    for (const [k, f] of Object.entries(servers)) {
      f.collectedAt = `2027-01-01T12:0${k}:00Z`;
      f.live.online = k === '3' ? ['pve3'] : ['pve1', 'pve2'];
      f.live.quorate = k !== '3';
    }
    expect([...powers(servers).off]).toEqual(['pve3']);
    expect(quorateNow(servers)).toBe(true);
  });
  it('comes from the newest word, not from any read', () => {
    const servers = reads();
    servers['1']!.collectedAt = '2026-12-30T12:00:00Z';
    servers['1']!.live.online = ['pve1', 'pve2'];
    for (const k of ['2', '3']) servers[k]!.collectedAt = '2027-01-01T12:00:00Z';
    expect(serverStates({ config: cluster().config, servers }).map((s) => s.is)).toEqual(['on', 'on', 'on']); // prettier-ignore
  });
});

describe('new network ports', () => {
  it('leave the old VLANs on the switches while a server lacks the ports', () => {
    const before = SAMPLES.find((x) => x.id === 'ceph-3-node')!.build().config;
    const target = structuredClone(before);
    target.network.addressing.vlans.migration = { ...before.network.addressing.vlans.migration!, id: 77 }; // prettier-ignore
    const change = ChangeSchema.parse({ name: 'Ports', startedAt: START, before });
    const reads = structuredClone(cluster().servers);
    const names = planNetwork(before).links.flatMap((l) => l.members.map((m) => m.name));
    for (const f of Object.values(reads)) {
      const like = f.live.ifaces.find((x) => x.kind === 'nic')!;
      f.live.ifaces = names.map((name) => ({ ...like, name }));
    }
    const old = (servers: ProjectData['servers']) => buildChangePlan(target, change, 'en', servers).change.find((s) => s.id === 'change.vlans.switch-remove'); // prettier-ignore
    const lacks = structuredClone(reads);
    lacks['2']!.live.ifaces.pop();
    const [whole, waits] = [old(reads), old(lacks)];
    expect(whole?.commands).toBeTruthy();
    expect(waits?.commands).toBeUndefined();
    expect(waits?.detail).toMatch(/Not yet: pve2/);
  });
});

describe('a pool that was repaired', () => {
  it('is no longer “known to be broken” in the papers', () => {
    const p = cluster();
    for (const f of Object.values(p.servers)) f.collectedAt = '2026-12-31T12:00:00Z';
    p.servers['1']!.zfs = [{ name: 'tank', well: false } as never];
    p.config.storage.bootDisk = 'zfs-mirror';
    const sheet = (x: ProjectData) => JSON.stringify(first(contextOf(x, 'en')));
    expect(sheet(p)).toContain('tank (pve1)');
    const s = store(p);
    s.getState().startRepair('Disk of tank', { kind: 'pool-disk', node: 1, pool: 'tank' });
    s.getState().finishChange('Before');
    expect(sheet(pickProjectData(s.getState()))).not.toContain('tank (pve1)');
  });
});

describe('what is bought', () => {
  it('for a change that is cancelled goes with it', () => {
    const s = store(cluster());
    s.getState().setOrderModel('servers', 'Old one');
    s.getState().startChange('More memory');
    s.getState().setOrderModel('servers', 'New one');
    s.getState().cancelChange();
    expect(s.getState().config.order?.models?.servers).toBe('Old one');
  });
  it('stays out of the package for the new team', async () => {
    const p = cluster();
    p.config.order = { ...p.config.order, prices: { servers: 24680.35 } } as never;
    const files = await handoverPackage(p, { locale: 'en', name: 'Harbour', picture: async () => null, scan: null } as never); // prettier-ignore
    const text = files.map((f) => (typeof f.data === 'string' ? f.data : new TextDecoder().decode(f.data as never))).join('\n'); // prettier-ignore
    expect(text).toContain('"app": "strataprox"');
    expect(text).not.toContain('24680');
  });
});

describe('a NAS on two links', () => {
  it('takes the same packets on both', () => {
    const c = SAMPLES.map((x) => x.build().config).find((x) => x.storage.primary === 'shared-file')!; // prettier-ignore
    const role = planNetwork(c).assignments.find((a) => a.role === 'storage')!;
    expect(role.mtu).toBe(9000);
    // Two links, one to each controller, and each of its ports with the network of the storage.
    const port = { untagged: role.vlan!, tagged: [] };
    c.network.portVlans = { 'nas-nas-vm': port, 'nas-nas-vm/2': port } as never;
    const rows = cableTables(c, planNetwork(c)).flatMap((t) => t.rows).filter((r) => r.key.startsWith('nas-')); // prettier-ignore
    expect(rows.map((r) => r.untagged)).toContain(role.vlan);
    expect([...new Set(rows.filter((r) => r.untagged === role.vlan).map((r) => r.mtu))]).toEqual([9000]); // prettier-ignore
  });
});

describe('a guest whose backup failed', () => {
  const NOW = Date.parse('2027-01-01T17:00:00Z');
  const night = NOW / 1000 - 18 * 3600;
  const reads = (moved: boolean) => {
    const { servers } = cluster();
    for (const f of Object.values(servers)) {
      f.collectedAt = '2027-01-01T17:00:00Z';
      f.backups = [{ end: night, guest: null, result: f.host === 'pve1' ? 'failed' : 'ok' }];
      const at = (id: number, newest: number) => ({ id, count: 7, newest, verified: null, lastGood: null, damaged: 0 }); // prettier-ignore
      f.stored = [{ storage: 'backup1', type: 'pbs', guests: [at(100, night - 86_400 - 600), at(101, night - 600), at(200, night - 600)] }]; // prettier-ignore
      f.guests.list = f.guests.list!.map((g) => (g.id === 100 && moved ? { ...g, node: 'pve2' } : g)); // prettier-ignore
    }
    return servers;
  };
  it('keeps its name and is not counted as saved when it runs on another server', () => {
    for (const moved of [false, true]) {
      const all = Object.values(reads(moved));
      const cover = coverOf(guestsRead(all)!, all, NOW);
      expect(cover.filter((c) => c.missed).map((c) => [c.guest.id, c.missedOn])).toEqual([[100, 'pve1']]); // prettier-ignore
      const lines = backupLines(cluster().config, reads(moved), NOW, 'en').map((l) => l.text);
      expect(lines.join('\n'), `moved: ${moved}`).toMatch(/pve1: the last backup failed.*\(100\)/);
    }
  });
});

describe('a server with other memory than the rest', () => {
  const running = (ram = 251) => {
    const p = cluster();
    p.servers['1']!.memGib = ram;
    return p;
  };
  const about = (p: ProjectData) => besideDesign(p, 'en').servers.flatMap((s) => s.lines.filter((l) => l.state === 'fail' && /GB RAM/.test(l.text)).map((l) => `${s.node.hostname}: ${l.text}`)); // prettier-ignore
  const inPaper = (p: ProjectData) => openPoints(contextOf(describedProject(p), 'en'), Date.parse(START)).filter((x) => /GB RAM/.test(x.text)).length; // prettier-ignore

  it('is taken over into the design as what it is, and only for that server', () => {
    const s = store(running(376));
    expect(about(pickProjectData(s.getState()))).toHaveLength(1);
    s.getState().takeFromServers([{ node: 1, what: 'hardware' }]);
    const { config } = s.getState();
    expect([1, 2, 3].map((n) => nodeCompute(config, n).ramPerNodeGb)).toEqual([384, 256, 256]);
    expect(about(pickProjectData(s.getState()))).toEqual([]);
  });
  it('never becomes one with 0 GB while somebody types', () => {
    const s = store(running());
    for (const ramPerNodeGb of [0, 3, 38, 384]) s.getState().updateCompute({ ramPerNodeGb });
    const runs = runningState(pickProjectData(s.getState())).config;
    expect(nodeCompute(runs, 1).ramPerNodeGb).toBe(256);
  });
  it('is no deviation while an open change wants it', () => {
    const p = running(376);
    const s = store(p);
    s.getState().startChange('More memory');
    s.getState().updateCompute({ ramPerNodeGb: 384 });
    const now = pickProjectData(s.getState());
    expect(about(now)).toEqual([]);
    expect(inPaper(now)).toBe(0);
    s.getState().cancelChange();
    const after = pickProjectData(s.getState());
    expect(about(after)).toHaveLength(1);
    expect(inPaper(after)).toBe(1);
  });
});

describe('two maintenances that were given up', () => {
  it('both remember their guests, and each is brought back by itself', () => {
    const s = store(cluster());
    const move = (id: number, to: string) => {
      const servers = structuredClone(s.getState().servers);
      for (const f of Object.values(servers)) for (const g of f.guests.list ?? []) if (g.id === id) g.node = to; // prettier-ignore
      s.setState({ servers });
    };
    for (const [node, id] of [
      [1, 100],
      [2, 101],
    ] as const) {
      // prettier-ignore
      const { config, servers } = s.getState();
      s.getState().setUpdateRound(startMaintenance(config, servers, node, new Date(START)));
      move(id, 'pve3');
      s.getState().giveUpRound();
    }
    const left = () => allStrays(pickProjectData(s.getState())).map((x) => [x.host, x.guests.map((g) => g.id)]); // prettier-ignore
    expect(left()).toEqual([['pve2', [101]], ['pve1', [100]]]); // prettier-ignore
    s.getState().resumeLeft(1);
    expect(s.getState().updateRound).toMatchObject({ order: [1], part: 'check' });
    expect(left()).toEqual([['pve2', [101]]]);
  });
});

describe('the handover', () => {
  it('brings what was agreed on back on its day, in tasks, mail and calendar', () => {
    const s = store(cluster());
    const points = () => openPoints(contextOf(describedProject(pickProjectData(s.getState())), 'en'), Date.parse(START)); // prettier-ignore
    const one = points().find((x) => x.key.startsWith('missing:away:sheet'))!;
    s.getState().setOpenPoint(one.key, { who: 'Paul', until: '2027-01-15' });
    const at = (day: string) => pointRoutines(pickProjectData(s.getState()), new Date(`${day}T12:00:00Z`), 'en'); // prettier-ignore
    expect(at('2027-01-02')).toMatchObject([{ state: 'later', due: '2027-01-15', step: { who: 'Paul' } }]); // prettier-ignore
    expect(at('2027-01-15')[0]!.state).toBe('today');
    expect(at('2027-01-16')[0]!.state).toBe('overdue');
    const night = nightReport(pickProjectData(s.getState()), new Date('2027-01-16T12:00:00Z'), 'en', (d) => d); // prettier-ignore
    expect(night.due.map((x) => x.text).join()).toMatch(/Paul/);
    s.getState().setOpenPoint(one.key, { settled: START });
    expect(at('2027-01-16')).toEqual([]);
  });
  it('names a rescue file of before the last edit', () => {
    const p = cluster();
    p.ready = { sheet: START, notes: START, file: '2026-12-30T12:00:00.000Z' } as never;
    p.config.meta.updatedAt = START;
    const all = openPoints(contextOf(p, 'en'), Date.parse(START))
      .map((x) => x.text)
      .join();
    expect(all).toContain('The rescue file is from before the last edit');
  });
});

describe('an edit that is no work on the servers', () => {
  it('stays when a change made afterwards is cancelled', () => {
    const s = store(cluster());
    const edit = (c: ProjectData['config']) => ({ ...c, storage: { ...c.storage, ceph: { ...c.storage.ceph, plannedDataTb: 1.83 } } }); // prettier-ignore
    s.getState().changeStorages(edit);
    expect(s.getState().asRuns).toBeUndefined();
    s.getState().updateCompute({ ramPerNodeGb: 512 });
    s.getState().startChange('More memory', { fromEdits: true });
    expect(s.getState().change?.before.storage.ceph.plannedDataTb).toBe(1.83);
    s.getState().cancelChange();
    expect(s.getState().config.storage.ceph.plannedDataTb).toBe(1.83);
    expect(nodeCompute(s.getState().config, 1).ramPerNodeGb).toBe(256);
  });
});

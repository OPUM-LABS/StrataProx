// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { backupLines, guestsLost } from '../src/engine/changeChecks.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { withCovered, type CoverWay } from '../src/engine/coverGuests.ts';
import { knownDead } from '../src/engine/deadServer.ts';
import { liveGuests } from '../src/engine/guestCompare.ts';
import { lastRun } from '../src/engine/guestCover.ts';
import { plannedTwice } from '../src/engine/moves.ts';
import { openItems } from '../src/engine/openItems.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { anyServer } from '../src/engine/updateRound.ts';
import { noticesOf } from '../src/lib/notices.ts';
import { readBeforeChange } from '../src/lib/readBefore.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import type { Change, Move, ProjectData } from '../src/model/schema.ts';
import { ChangeSchema } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

const READ = '2026-12-30T10:00:00.000Z';
const DIED = Date.parse('2026-12-30T12:00:00Z');
const NOW = Date.parse('2026-12-30T14:00:00Z');

function cluster(): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  delete p.asRuns;
  p.config.meta.running = true;
  for (const f of Object.values(p.servers)) f.collectedAt = READ;
  return p;
}
/** What the others tell once pve2 is dead: its guests are off, and later its folder is gone. */
function later(p: ProjectData, folderGone = false) {
  const servers = structuredClone(p.servers);
  for (const [key, f] of Object.entries(servers)) {
    if (f.host === 'pve2') continue;
    f.collectedAt = new Date(DIED + Number(key) * 1000).toISOString();
    f.live.online = ['pve1', 'pve3'];
    f.guests.list = (f.guests.list ?? [])
      .filter((g) => !folderGone || g.node !== 'pve2')
      .map((g) => (g.node === 'pve2' ? { ...g, running: false } : g));
    if (folderGone && f.cluster) f.cluster.nodes = f.cluster.nodes.filter((n) => n !== 'pve2');
  }
  return servers;
}

describe('the plan for a dead server', () => {
  const p = cluster();
  const planWith = (atStart: ProjectData['servers'], now: ProjectData['servers']) => {
    const known = knownDead(p.config, atStart, 2);
    expect(known).not.toBeNull();
    const change = ChangeSchema.parse({
      ...{ name: 'Replace pve2', startedAt: new Date(DIED + 60_000).toISOString() },
      ...{ before: p.config, guests: p.guests, repair: { kind: 'server', node: 2 }, known },
    });
    return buildChangePlan(p.config, change, 'en', now, undefined, p.guests).change;
  };

  it('stays the same, whatever is read while it is worked through', () => {
    const start = later(p);
    const first = planWith(start, start);
    expect(first.length).toBeGreaterThan(4);
    expect(planWith(start, later(p, true))).toEqual(first);
  });

  it('knows that a guest ran, though a read after the failure says that it is off', () => {
    const known = knownDead(p.config, later(p), 2)!;
    expect(known.guests).toMatchObject([{ id: 101, running: true }]);
    expect(known.unsure).toBeUndefined();
    // Never read while it was alive: then nobody knows it, and the plan has to say so.
    const never = later(p);
    delete never['2'];
    expect(knownDead(p.config, never, 2)).toMatchObject({ unsure: true });
  });

  it('names at the end which VMs are missing and which are still off', () => {
    const start = later(p);
    const known = knownDead(p.config, start, 2)!;
    const change = { before: p.config, guests: p.guests, known } as unknown as Change;
    const lost = (servers: ProjectData['servers']) =>
      guestsLost(change, servers, p.guests, 2, 'en').map((l) => l.text);
    expect(lost(start).join()).toContain('gpu (101)');
    // Its folder is gone and it has not joined again: nobody else has the guest either.
    const away = guestsLost(change, later(p, true), p.guests, 3, 'en').map((l) => l.text);
    expect(away).toEqual([expect.stringContaining('gpu (101) is on no server any more')]);
    const back = later(p);
    for (const f of Object.values(back))
      f.guests.list = (f.guests.list ?? []).map((g) => ({ ...g, running: true }));
    expect(lost(back)).toEqual([]);
  });

  it('does not count the guests of a former member twice', () => {
    const servers = later(p, true);
    const list = liveGuests(servers, 2)!.guests.map((g) => g.id);
    expect(list).toEqual([...new Set(list)]);
    expect(list).not.toContain(101);
  });
});

describe('the last night of the backups', () => {
  const night = { end: 1000, result: 'failed' as const, guest: null };
  const hand = { end: 2000, result: 'ok' as const, guest: 100 };
  it('stays a failed one when somebody saves a VM by hand', () => {
    expect(lastRun({ backups: [hand, night] }, [100, 101])).toEqual(night);
    // A failed one by hand counts, but only for a guest that is in a job.
    const bad = { ...hand, result: 'failed' as const };
    expect(lastRun({ backups: [bad, { ...night, result: 'ok' }] }, [100])).toEqual(bad);
    expect(lastRun({ backups: [bad, { ...night, result: 'ok' }] }, [101])?.guest).toBeNull();
  });

  it('is told as failed on the pages, too', () => {
    const p = cluster();
    const at = Math.round(NOW / 1000);
    for (const f of Object.values(p.servers)) {
      f.collectedAt = new Date(NOW).toISOString();
      f.backups = [
        { end: at - 600, result: 'ok', guest: 100 },
        { end: at - 36_000, result: 'failed', guest: null },
      ];
      for (const g of f.guests.list ?? []) if (g.check) g.check.backup = true;
    }
    const lines = backupLines(p.config, p.servers, NOW, 'en').filter((l) => l.state === 'fail');
    expect(lines.map((l) => l.text).join()).toMatch(/pve1/);
  });
});

describe('small things that led somewhere wrong', () => {
  it('real disks are not taken from a read that is older than the last change', () => {
    const p = cluster();
    const history = [{ name: 'New disks', finishedAt: '2026-12-30T11:00:00.000Z' }] as never;
    expect(readBeforeChange({ servers: p.servers, history })).toBe('New disks');
    expect(readBeforeChange({ servers: later(p), history })).toBeNull();
    expect(readBeforeChange({ servers: p.servers, history: undefined })).toBeNull();
  });

  it('what any server can do is asked of one that is online', () => {
    const p = cluster();
    const servers = later(p);
    for (const f of Object.values(servers)) f.live.online = f.host === 'pve2' ? null : ['pve3'];
    expect(anyServer(p.config, p.servers)?.host).toBe('pve1');
    expect(anyServer(p.config, servers)?.host).toBe('pve3');
  });

  it('a VM in both lists is named', () => {
    const move = (name: string, more: Partial<Move> = {}) =>
      ({ id: name, name, state: 'planned', ...more }) as Move;
    const guests = [{ id: 100, name: 'FS01' }];
    expect(plannedTwice([move('fs01 '), move('DC01')], guests)).toEqual(['fs01 ']);
    // The one that StrataProx itself keeps for it is the same VM.
    expect(plannedTwice([move('FS01', { vmid: 100 })], guests)).toEqual([]);
    expect(plannedTwice([move('FS01', { state: 'confirmed' })], guests)).toEqual([]);
  });

  it('a design without a single VM asks for them', () => {
    const c = createDefaultConfig();
    const asks = () => openItems(c, [], 0).some((i) => i.kind === 'confirm' && i.id === 'vms');
    expect(asks()).toBe(true);
    c.cluster.compute.plannedRamGb = 64;
    expect(asks()).toBe(false);
    c.cluster.compute.plannedRamGb = 0;
    c.meta.confirmed = ['vms'];
    expect(asks()).toBe(false);
  });

  it('a check that cannot apply does not stand under “In order”', () => {
    const c = createDefaultConfig();
    const passed = () => evaluate(c).passed.map((x) => x.id);
    c.network.oob.placement = 'none';
    expect(passed()).not.toContain('network.oob-shared');
    c.cluster.haRequired = true;
    expect(passed()).not.toContain('storage.local-single');
  });

  it('a guest put into a job keeps the time, so that nobody is alarmed before the next run', () => {
    const c = createDefaultConfig();
    const job = { id: 'backup-main', guests: [100], all: false, storage: 'pbs' };
    c.backup.jobs = [job] as never;
    const way = { way: 'add', job } as unknown as CoverWay;
    const next = withCovered(c, way, [101], new Date(NOW));
    expect(next.backup.joined).toEqual({ '101': new Date(NOW).toISOString() });
    expect(next.backup.jobs![0]!.guests).toEqual([100, 101]);
  });

  it('a server that is out for maintenance is no error of the connection', () => {
    const error = { at: READ, kind: 'unreachable', detail: '' };
    const server = { id: 'a', address: '192.0.2.11', error, reading: null, outdated: false };
    const count = (away: string) => noticesOf([server] as never, [], null, null, away).length;
    expect(count('')).toBe(1);
    expect(count('a')).toBe(0);
  });

  it('an open change can get another name, but not none', () => {
    const store = createProjectStore();
    const s = () => store.getState();
    s().startChange('More disks');
    s().nameChange('  Larger disks ');
    expect(s().change?.name).toBe('Larger disks');
    s().nameChange('   ');
    expect(s().change?.name).toBe('Larger disks');
  });
});

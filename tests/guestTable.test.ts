// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { liveGuests } from '../src/engine/guestCompare.ts';
import { newGuest } from '../src/engine/guestList.ts';
import { guestOs } from '../src/engine/guestOs.ts';
import { guestStatus } from '../src/engine/guestStatus.ts';
import {
  guestTable,
  sortTable,
  TABLE_COLUMNS,
  TABLE_VIEWS,
  type TableSort,
} from '../src/engine/guestTable.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const GB = 2 ** 30;
const READ = Date.parse('2026-12-19T10:00:00Z') / 1000;
const backups = (guests: object[]) => (s: Raw) => {
  s.operations.stored = [{ storage: 'backup1', type: 'pbs', guests }];
};
const backup = (id: number, daysAgo: number, more: object = {}) => ({
  ...{ id, count: 3, newest: READ - daysAgo * 86_400, verified: null, lastGood: null, damaged: 0 },
  ...more,
});

const table = (
  change: (s: Raw) => void = () => {},
  edit: (p: ReturnType<typeof newProject>) => void = () => {},
  warnings = new Map<number, string[]>(),
) => {
  const r = importCluster(fakeCluster(change), newProject());
  if (!r.ok) throw new Error(r.error);
  const p = r.project;
  edit(p);
  const live = liveGuests(p.servers, p.config.cluster.nodeCount);
  const rows = p.guests.map((guest) => {
    const status = guestStatus(guest, live);
    return {
      guest,
      ...status,
      system: guestOs(guest, status.check?.live ?? null, p.servers).name,
    };
  });
  return guestTable(rows, p.config, planNetwork(p.config), p.servers, warnings);
};
const cellsOf = (t: ReturnType<typeof table>, id: number) =>
  t.find((r) => r.row.guest.id === id)!.cells;

describe('the table of all guests', () => {
  it('has every column in some choice, and no choice without the server', () => {
    const { all, overview, resources, network, protection } = TABLE_VIEWS;
    expect([...all]).toEqual([...TABLE_COLUMNS]);
    for (const v of [overview, resources, network, protection]) {
      expect(v).toContain('node');
      expect(new Set(v).size).toBe(v.length);
    }
  });

  it('tells what the servers say of each guest', () => {
    const web = cellsOf(table(), 100);
    expect(web.node.text).toBe('pve1');
    expect(web.power.text).toBe('running');
    expect(web.cores).toEqual({ text: '4', sort: 4 });
    expect(web.onboot.text).toBe('yes');
    expect(web.ha.text).toBe('yes');
    expect(web.cpuType.text).toBe('x86-64-v2-AES');
    expect(web.agent.text).toBe('on');
    const dns = cellsOf(table(), 200);
    expect(dns.address.text).toContain('10.0.200.5');
    expect(dns.agent).toMatchObject({ text: '–', sort: null });
    expect(cellsOf(table(), 100).swap.sort).toBeNull();
  });

  it('shows how much of its size a guest uses', () => {
    const t = table((s) => {
      s.guestUsage = [{ id: 100, days: 30, cpuPeak: 1, cpuHigh: 0.5, memPeak: 6 * GB }];
    });
    expect(cellsOf(t, 100).cpuPeak).toMatchObject({ text: '25 %', sort: 0.25 });
    expect(cellsOf(t, 100).ramPeak).toMatchObject({
      text: '75 %',
      title: 'At most 6 of 8 GB in the last month',
    });
    expect(cellsOf(t, 200).ramPeak.sort).toBeNull();
  });

  it('marks backups that are old, damaged or missing', () => {
    const t = table(backups([backup(100, 1), backup(101, 20)]));
    expect(cellsOf(t, 100).lastBackup.tone).toBeUndefined();
    expect(cellsOf(t, 101).lastBackup.tone).toBe('warn');
    expect(cellsOf(t, 200).lastBackup).toMatchObject({ text: 'none', tone: 'warn' });
    const bad = table(backups([backup(100, 1, { verified: false })]));
    expect(cellsOf(bad, 100).lastBackup).toMatchObject({ tone: 'warn', title: 'Damaged, in backup1' }); // prettier-ignore
    // Nobody looked at the storages: that is not the same as no backup.
    expect(cellsOf(table(), 100).lastBackup.sort).toBeNull();
  });

  it('marks where the project and the server differ', () => {
    const t = table(undefined, (p) => {
      p.guests = p.guests.map((g) => (g.id === 100 ? { ...g, cores: 6 } : g));
    });
    expect(cellsOf(t, 100).cores).toMatchObject({ text: '6', tone: 'warn', title: 'On the server: 4' }); // prettier-ignore
    expect(cellsOf(t, 100).memory.tone).toBeUndefined();
  });

  it('knows of a planned guest only what was planned', () => {
    const t = table(undefined, (p) => {
      p.guests.push({ ...newGuest('container', p.guests), id: 300, name: 'new' });
    });
    const planned = cellsOf(t, 300);
    expect(planned.system.text).toBe('Debian 13');
    expect(planned.swap.text).toBe('512');
    expect(planned.onboot.text).toBe('yes');
    for (const c of ['node', 'power', 'backup', 'lastBackup', 'snapshots', 'cpuPeak'] as const)
      expect(planned[c].sort, c).toBeNull();
  });

  it('counts the warnings, with their texts', () => {
    const t = table(undefined, undefined, new Map([[100, ['One.', 'Two.']]]));
    expect(cellsOf(t, 100).notes).toEqual({
      text: '2',
      sort: 2,
      tone: 'warn',
      title: 'One.\nTwo.',
    });
    expect(cellsOf(t, 101).notes).toMatchObject({ text: '0', tone: 'muted' });
  });
});

describe('sorting it', () => {
  const t = table(backups([backup(100, 3), backup(200, 1)]));
  const ids = (by: TableSort, down = false) => sortTable(t, by, down).map((r) => r.row.guest.id);

  it('sorts numbers as numbers, words as words, both ways', () => {
    expect(ids('cores')).toEqual([200, 100, 101]);
    expect(ids('cores', true)).toEqual([101, 100, 200]);
    expect(ids('name')).toEqual([200, 101, 100]);
    expect(ids('id', true)).toEqual([200, 101, 100]);
  });

  it('keeps what is not known at the end, whichever way', () => {
    expect(ids('address').at(-1)).toBe(100);
    expect(ids('address', true).at(-1)).toBe(100);
  });

  it('sorts dates by time, and equal ones by ID', () => {
    expect(ids('lastBackup')).toEqual([101, 100, 200]);
    expect(ids('power')).toEqual([100, 101, 200]);
    expect(ids('power', true)).toEqual([100, 101, 200]);
  });
});

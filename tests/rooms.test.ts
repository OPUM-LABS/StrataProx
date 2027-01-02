// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { managementOnBoth } from '../src/engine/portPlan.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { backupSwitch, qdeviceSwitch, storageSwitch } from '../src/engine/switchFailure.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { topologySvg } from '../src/engine/topologySvg.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import {
  backupRoom,
  isTwoSites,
  qdeviceRoom,
  roomInUse,
  serversAt,
  storageRoom,
  switchRoom,
  twoRoomsInUse,
} from '../src/model/derive.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, splitRooms } from './helpers.ts';
import type { DeepPartial } from './helpers.ts';

/** Four servers with an iSCSI SAN, two switches, a QDevice and a PBS with an offsite copy. */
const planOnOne = (patch: DeepPartial<ProjectConfig> = {}) =>
  cleanConfig({
    ...patch,
    cluster: {
      deployment: 'cluster',
      nodeCount: 4,
      haRequired: true,
      qdevice: 'available',
      ...patch.cluster,
    },
    rooms: { ...splitRooms(2, 2), ...patch.rooms },
    storage: {
      primary: 'shared-block',
      sharedBlockProtocol: 'iscsi',
      multipathPaths: 2,
      ...patch.storage,
    },
    backup: {
      solution: 'pbs',
      pbsPlacement: 'dedicated',
      offsiteCopy: true,
      ...patch.backup,
    },
    network: { switch: { redundantSwitches: true }, ...patch.network },
  });
/** With the management on both switches: else a QDevice is out of reach when the one it is on fails. */
const plan = (...a: Parameters<typeof planOnOne>) => {
  const c = planOnOne(...a);
  return managementOnBoth(c) ?? c;
};
const roomDown = (c: ProjectConfig, site: 0 | 1) =>
  simulateFailure(c, planNetwork(c), { kind: 'site', site });
const effects = (c: ProjectConfig, site: 0 | 1) =>
  roomDown(c, site)
    .effects.map((e) => e.text)
    .join(' ');
/** Everything in room A. */
const oneRoom = { servers: [] as 'a'[], switches: ['a', 'a'] as ['a', 'a'] };
const hit = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id);

describe('rooms (v1.14)', () => {
  it('loads older projects with every part in its usual room', () => {
    const raw = structuredClone(plan()) as unknown as Record<string, unknown>;
    delete raw.rooms;
    const extra = { ...newExtraStorage(plan(), 'shared-file') } as Record<string, unknown>;
    delete extra.room;
    (raw.storage as { extra: unknown[] }).extra = [extra];
    const c = ProjectConfigSchema.parse(raw);
    expect(c.rooms).toEqual({
      names: ['', '', '', ''],
      servers: [],
      switches: ['a', 'a'],
      storage: 'a',
      backup: 'a',
      qdevice: 'c',
      oob: 'a',
      offsite: 'external',
    });
    expect(c.storage.extra[0]!.room).toBe('a');
  });

  it('counts a room once something stands in it', () => {
    const one = plan({ rooms: oneRoom });
    expect([roomInUse(one, 'a'), roomInUse(one, 'b'), isTwoSites(one)]).toEqual([
      true,
      false,
      false,
    ]);
    // Every switch in one room keeps the usual ones: the QDevice on A, the backup server on B.
    expect([qdeviceSwitch(one), backupSwitch(one), storageSwitch(one)]).toEqual([0, 1, 0]);
    // Only a switch in room B: two rooms in use, but no stretched cluster.
    const sw = plan({ rooms: { ...oneRoom, switches: ['a', 'b'] } });
    expect([twoRoomsInUse(sw), isTwoSites(sw)]).toEqual([true, false]);
    expect(failureOptions(sw, planNetwork(sw)).map((o) => o.label)).toContain('Room B fails');
    expect(effects(sw, 1)).toContain('Room B is down; no server stands in it.');
    // Each server picks its own room, in any order.
    const mixed = plan({ rooms: { servers: ['b', 'a', 'b', 'a'] } });
    expect([serversAt(mixed, 0), serversAt(mixed, 1)]).toEqual([
      [2, 4],
      [1, 3],
    ]);
    expect([
      switchRoom(mixed, 1),
      storageRoom(mixed),
      backupRoom(mixed),
      qdeviceRoom(mixed),
    ]).toEqual(['b', 'a', 'a', 'c']);
  });

  it('hangs the hosts and the storage on the switch in their own room', () => {
    const c = plan({ rooms: { storage: 'b', backup: 'a', qdevice: 'b' } });
    expect([qdeviceSwitch(c), backupSwitch(c), storageSwitch(c)]).toEqual([1, 0, 1]);
    expect(backupRoom(plan({ backup: { pbsPlacement: 'remote' } }))).toBe('offsite');
    expect(backupRoom(plan({ backup: { pbsPlacement: 'vm' } }))).toBeNull();
  });

  it('takes the QDevice and its votes with its room', () => {
    // The SAN stands in room B, so only the votes decide.
    const inC = plan({ rooms: { storage: 'b' } });
    expect(effects(inC, 0)).not.toContain('The QDevice stands in room');
    const inA = plan({ rooms: { storage: 'b', qdevice: 'a' } });
    expect(effects(inA, 0)).toContain('The QDevice stands in room A');
    // 2 of 5 votes left: the cluster stops, where the QDevice in room C kept it running.
    expect(roomDown(inA, 0).verdict).toBe('outage');
    expect(roomDown(inC, 0).verdict).not.toBe('outage');
    // Losing room A stops it (a warning: room B alone would not).
    expect(hit(inA, 'quorum.site-loss')!.title).toBe('Losing room A stops the cluster');
    expect(hit(inC, 'quorum.site-loss')).toBeUndefined();
  });

  it('takes the switches with their room', () => {
    const both = plan({ rooms: { switches: ['a', 'a'] } });
    expect(effects(both, 0)).toContain('Every switch stands in room A');
    expect(roomDown(both, 0).lost.cutOff.map((x) => x.node)).toEqual([3, 4]);
    const split = plan();
    expect(effects(split, 0)).toContain('Switch A stands in room A');
    expect(roomDown(split, 0).lost.cutOff).toEqual([]);
  });

  it('takes the backup server and the storage with their room', () => {
    const c = plan({ rooms: { backup: 'b', storage: 'b' } });
    expect(effects(c, 1)).toContain('The backup server stands in room B');
    expect(roomDown(c, 1).lost.storage).toContain('shared');
    expect(roomDown(c, 0).lost.storage).not.toContain('shared');
    expect(effects(plan({ rooms: { backup: 'b' } }), 0)).not.toContain('backup server stands');
  });

  it('notes a QDevice in the servers’ room and an offsite copy in the building', () => {
    const one = plan({ cluster: { nodeCount: 2 }, rooms: oneRoom });
    expect(hit(one, 'quorum.qdevice-room')).toBeUndefined();
    const sameRoom = plan({
      cluster: { nodeCount: 2 },
      rooms: { ...oneRoom, qdevice: 'a' },
    });
    expect(hit(sameRoom, 'quorum.qdevice-room')!.severity).toBe('info');
    expect(hit(plan(), 'backup.offsite-building')).toBeUndefined();
    expect(hit(plan({ rooms: { offsite: 'building' } }), 'backup.offsite-building')!.severity).toBe(
      'info',
    );
  });
});

describe('rooms in the diagram', () => {
  const wide = (c: ProjectConfig, failure?: { kind: 'site'; site: 0 | 1 }) =>
    buildTopology(c, undefined, 'en', { width: 1000, failure });
  const box = (t: ReturnType<typeof wide>, id: string) => t.boxes.find((b) => b.id === id)!;
  const inside = (
    r: { x: number; y: number; w: number; h: number },
    b: { x: number; y: number; w: number; h: number },
  ) => b.x >= r.x && b.x + b.w <= r.x + r.w && b.y >= r.y && b.y + b.h <= r.y + r.h;

  it('draws every room as an area around what stands in it', () => {
    const t = wide(plan({ rooms: { storage: 'b', offsite: 'building' } }));
    expect(t.rooms.map((r) => r.id)).toEqual(['room-c', 'room-building', 'room-a', 'room-b']);
    const room = (id: string) => t.rooms.find((r) => r.id === id)!;
    expect(inside(room('room-c'), box(t, 'qdevice'))).toBe(true);
    expect(inside(room('room-building'), box(t, 'offsite'))).toBe(true);
    expect(inside(room('room-a'), box(t, 'switch0'))).toBe(true);
    expect(inside(room('room-a'), box(t, 'pbs'))).toBe(true);
    expect(inside(room('room-b'), box(t, 'switch1'))).toBe(true);
    expect(inside(room('room-b'), box(t, 'shared-storage'))).toBe(true);
    for (const n of t.nodes)
      expect(inside(room(n.id === 'node1' || n.id === 'node2' ? 'room-a' : 'room-b'), n)).toBe(
        true,
      );
    // No two areas overlap.
    for (const a of t.rooms)
      for (const b of t.rooms)
        if (a !== b)
          expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(
            true,
          );
    expect(room('room-building').label).toBe('Other room in the building');
    expect(topologySvg(t, 'plan')).toContain('Other room in the building');
  });

  it('draws one room as one area, and room C only when something stands in it', () => {
    const t = wide(plan({ rooms: { ...oneRoom, qdevice: 'a' } }));
    expect(t.rooms.map((r) => r.id)).toEqual(['room-external', 'room-a']);
    expect(t.rooms[1]!.label).toBe('Room A · 4 servers');
    const narrow = buildTopology(plan(), undefined, 'en', { width: 420 });
    expect(narrow.rooms).toEqual([]);
  });

  it('draws each server in its own room, whatever its number', () => {
    const t = wide(plan({ rooms: { servers: ['b', 'a', 'b', 'a'] } }));
    expect(t.nodes.map((n) => n.id)).toEqual(['node2', 'node4', 'node1', 'node3']);
    const room = (id: string) => t.rooms.find((r) => r.id === id)!;
    for (const n of t.nodes)
      expect(inside(room(n.id === 'node2' || n.id === 'node4' ? 'room-a' : 'room-b'), n)).toBe(
        true,
      );
  });

  it('gives a room without servers an area of its own', () => {
    const t = wide(plan({ rooms: { ...oneRoom, switches: ['a', 'b'] } }));
    const room = (id: string) => t.rooms.find((r) => r.id === id)!;
    expect(room('room-b').label).toBe('Room B');
    expect(inside(room('room-b'), box(t, 'switch1'))).toBe(true);
    expect(inside(room('room-a'), box(t, 'switch0'))).toBe(true);
    for (const n of t.nodes) expect(inside(room('room-a'), n)).toBe(true);
    // Everything in room B: one area, named B.
    const allB = wide(
      plan({
        rooms: { servers: ['b', 'b', 'b', 'b'], switches: ['b', 'b'], storage: 'b', backup: 'b' },
      }),
    );
    expect(allB.rooms.map((r) => r.id)).toEqual(['room-c', 'room-external', 'room-b']);
  });

  it('marks the failed room with its switch and hosts', () => {
    const t = wide(plan({ rooms: { backup: 'a', qdevice: 'c' } }), { kind: 'site', site: 0 });
    expect(t.rooms.find((r) => r.id === 'room-a')!.failed).toBe(true);
    expect(t.rooms.find((r) => r.id === 'room-b')!.failed).toBeUndefined();
    expect(box(t, 'switch0').failed).toBe(true);
    expect(box(t, 'switch1').failed).toBeUndefined();
    expect(box(t, 'pbs').failed).toBe(true);
    expect(box(t, 'offsite').failed).toBe(true);
    expect(box(t, 'qdevice').failed).toBeUndefined();
  });

  it('keeps every cable of the hosts inside the drawing', () => {
    for (const c of [
      plan({ rooms: { switches: ['b', 'a'], qdevice: 'b', backup: 'b' } }),
      plan({
        cluster: { qdeviceDualUplink: true },
        backup: { dualUplink: true, solution: 'pbs+veeam', pbsPlacement: 'remote' },
        rooms: { switches: ['a', 'a'], backup: 'b' },
      }),
    ]) {
      const t = wide(c);
      for (const e of t.edges) {
        expect(e.d).not.toMatch(/NaN|undefined/);
        for (const n of e.d.match(/-?\d+(\.\d+)?/g)!.map(Number)) {
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThanOrEqual(Math.max(t.width, t.height));
        }
      }
      for (const b of t.boxes) expect(b.x + b.w).toBeLessThanOrEqual(t.width);
    }
  });
});

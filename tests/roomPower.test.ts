// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import {
  outletsDo,
  plugsOn,
  powerFiles,
  powerPlan,
  roomWatts,
  serverPower,
  stripsOf,
  vaFor,
} from '../src/engine/power.ts';
import { rackDevices, rackPlan } from '../src/engine/rackPlan.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { nameableDevices } from '../src/model/naming.ts';
import { roomFixed, withDeviceRoom } from '../src/model/roomEdit.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { renumberServers, withoutGoneServers } from '../src/model/serverOrder.ts';
import { withStorageId } from '../src/model/storageEdit.ts';
import { planStorages } from '../src/model/extraStorage.ts';
import {
  leastRuntime,
  upsKind,
  upsRooms,
  withNewUps,
  withoutUps,
  withRuntime,
  withServerWatts,
  withUps,
  withUpsRoom,
  withWatts,
} from '../src/model/ups.ts';
import { cleanConfig } from './helpers.ts';

/** Three servers, the third one in room B, both switches apart. */
const split = (power: Partial<ProjectConfig['power']> = {}) => {
  const c = cleanConfig({
    rooms: { servers: ['a', 'a', 'b'], switches: ['a', 'b'] },
    backup: { solution: 'pbs', pbsPlacement: 'dedicated' },
  });
  c.power = { ...c.power, ...power };
  return c;
};
const one = () => {
  const c = split();
  c.rooms.servers = [];
  return c;
};
const finding = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id);

describe('a UPS in each room', () => {
  it('is the same everywhere until one room says otherwise', () => {
    const c = split({ ups: 'one' });
    expect(upsRooms(c).map((r) => r.names)).toEqual([['ups-a1'], ['ups-b1']]);
    const only = withoutUps(c, 'b', 0);
    expect(only.power.ups).toBe('one');
    expect(upsRooms(only).map((r) => r.room)).toEqual(['a']);
    // Back to the same, nothing is kept.
    expect(withNewUps(only, 'b')).toEqual(c);
    expect(withoutUps(only, 'a', 0).power).toEqual({ ...c.power, ups: 'none' });
    expect(ProjectConfigSchema.safeParse(only).success).toBe(true);
  });

  it('holds two in one room and one in the other, never three', () => {
    const c = withNewUps(split({ ups: 'one' }), 'a');
    expect(c.power.ups).toBe('two');
    expect([upsKind(c, 'a'), upsKind(c, 'b')]).toEqual(['two', 'one']);
    expect(powerPlan(c)!.count).toBe(3);
    expect(nameableDevices(c).filter((d) => d.type === 'ups')).toHaveLength(3);
    expect(withNewUps(c, 'a')).toBe(c);
  });

  it('has each its own size, time, address and outlets', () => {
    let c = split({ ups: 'two' });
    c = withUps(c, 'a', 0, { va: 3000, address: '192.0.2.41', outlets: 8 });
    c = withUps(c, 'a', 1, { va: 1500, runtimeMin: 8 });
    expect(upsRooms(c)[0]!.units).toEqual([
      { name: 'ups-a1', va: 3000, runtimeMin: 15, address: '192.0.2.41', outlets: 8 },
      { name: 'ups-a2', va: 1500, runtimeMin: 8, address: '', outlets: null },
    ]);
    expect(leastRuntime(c)).toBe(8);
    expect(ProjectConfigSchema.parse(c).power).toEqual(c.power);
    const code = powerFiles(c, planNetwork(c)).map((f) => f.code).join(); // prettier-ignore
    expect(code).toContain('port = 192.0.2.41');
    expect(code).toContain('port = <IP-ups-a2>');
  });

  it('goes to the other room with all that is known about it', () => {
    let c = withNewUps(withNewUps(one(), 'a'), 'a');
    c = withUps(c, 'a', 1, { va: 1500, address: '192.0.2.42' });
    expect(roomFixed(c, 'ups2')).toBeNull();
    const next = withDeviceRoom(c, 'ups2', 'b');
    expect(next).toEqual(withUpsRoom(c, 'a', 1, 'b'));
    expect(upsRooms(next).map((r) => [r.room, r.units.length])).toEqual([['a', 1], ['b', 1]]); // prettier-ignore
    expect(upsRooms(next)[1]!.units[0]).toMatchObject({ va: 1500, address: '192.0.2.42' });
    const full = split({ ups: 'two' });
    expect(roomFixed(full, 'ups-a1')).toBe('ups');
    expect(withDeviceRoom(full, 'ups-a1', 'b')).toBe(full);
  });

  it('reads files that had one size for both of a room', () => {
    const c = split({ ups: 'two' });
    const old = { ...c, power: { ...c.power, rooms: { a: { va: 2000, runtimeMin: 20, addresses: ['192.0.2.41', '192.0.2.42'] } } } }; // prettier-ignore
    const units = upsRooms(ProjectConfigSchema.parse(old))[0]!.units;
    expect(units.map((u) => [u.va, u.runtimeMin, u.address])).toEqual([
      [2000, 20, '192.0.2.41'],
      [2000, 20, '192.0.2.42'],
    ]);
  });

  it('can stand in a room without servers, and is none of theirs', () => {
    const c = withNewUps(withNewUps(one(), 'a'), 'b');
    expect(upsRooms(c).map((r) => r.names)).toEqual([['ups1'], ['ups-b1']]);
    expect(serverPower(c)!.rooms.map((r) => r.room)).toEqual(['a']);
    const files = powerFiles(c, planNetwork(c));
    expect(files.map((f) => f.code).join()).not.toContain('ups-b1');
    const alone = withNewUps(one(), 'b');
    expect(serverPower(alone)).toBeNull();
    expect(powerFiles(alone, planNetwork(alone))).toEqual([]);
    const steps = buildDeploymentPlan(alone, planNetwork(alone)).cluster.map((s) => s.id);
    expect(steps).not.toContain('power.ups');
  });

  it('keeps the shutdown of the servers that still have one', () => {
    const before = split({ ups: 'one' });
    const c = withoutUps(before, 'b', 0);
    const step = buildDeploymentPlan(c, planNetwork(c)).cluster.find((s) => s.id === 'power.ups')!;
    expect(step.commands).toMatch(/nut-snmp\s+# on pve1, pve2/);
    expect(step.files.map((f) => f.code).join()).not.toContain('ups-b1');
    const plan = buildChangePlan(c, { name: 'x', startedAt: '2026-12-27T00:00:00.000Z', before });
    expect(JSON.stringify(plan)).toContain('Stop the shutdown by the UPS on pve3');
  });

  it('has one time for all, or its own', () => {
    let c = withUps(split({ ups: 'one' }), 'b', 0, { runtimeMin: 8 });
    expect([c.power.runtimeMin, leastRuntime(c)]).toEqual([15, 8]);
    expect(finding(c, 'power.short-runtime')).toBeDefined();
    c = withRuntime(c, 20);
    expect([c.power.runtimeMin, c.power.rooms]).toEqual([20, undefined]);
    // The only one there is sets the time of the design.
    expect(withUps(withNewUps(one(), 'a'), 'a', 0, { runtimeMin: 30 }).power).toMatchObject({ ups: 'one', runtimeMin: 30 }); // prettier-ignore
  });
});

describe('the outlets of a UPS', () => {
  // Two servers, a switch and the backup server, with two power supplies each.
  const racks = (c: ProjectConfig): ProjectConfig => ({ ...c, racks: { use: 'existing' } });
  const pdu = (c: ProjectConfig) => billOfMaterials(c, planNetwork(c)).find((l) => l.id === 'pdu');
  const inA = (c: ProjectConfig) => {
    const plan = rackPlan(c)!;
    return stripsOf(
      c,
      plan,
      plan.racks.find((r) => r.room === 'a')!,
    );
  };

  it('get one plug of every device', () => {
    const c = split({ ups: 'two' });
    const plugs = plugsOn(c, 'a', 0);
    expect(plugs).toBe(rackDevices(c).filter((d) => d.room === 'a' && d.feeds > 0).length);
    // One with a single power supply is in the first only.
    const both = rackDevices(c).filter((d) => d.room === 'a' && d.feeds === 2).length;
    expect([plugs - both, plugsOn(c, 'a', 1)]).toEqual([1, both]);
    const [unit] = upsRooms(withUps(c, 'a', 0, { outlets: plugs }))[0]!.units;
    expect([outletsDo(unit!, plugs), outletsDo(unit!, plugs + 1)]).toEqual([true, false]);
  });

  it('spare a power strip where there are enough of them', () => {
    const c = racks(split({ ups: 'two' }));
    const plugs = plugsOn(c, 'a', 0);
    expect(inA(c).count).toBe(2);
    // What is left holds the plugs of its own side.
    expect(inA(withUps(c, 'a', 0, { outlets: plugs }))).toEqual({
      count: 1,
      outlets: plugsOn(c, 'a', 1),
    });
    expect(inA(withUps(c, 'a', 0, { outlets: plugs - 1 })).count).toBe(2);
    const both = withUps(withUps(c, 'a', 0, { outlets: plugs }), 'a', 1, { outlets: plugs });
    expect(inA(both)).toEqual({ count: 0, outlets: 0 });
    expect(pdu(both)!.count).toBe(pdu(c)!.count - 2);
    // With one UPS the other side still hangs on the mains.
    const single = racks(split({ ups: 'one' }));
    expect(inA(withUps(single, 'a', 0, { outlets: 20 })).count).toBe(1);
  });

  it('that are too few need a power strip, also without a rack', () => {
    const c = split({ ups: 'one' });
    expect(pdu(c)).toBeUndefined();
    expect(pdu(withUps(c, 'a', 0, { outlets: 2 }))!.count).toBe(1);
    expect(pdu(withUps(c, 'a', 0, { outlets: 20 }))).toBeUndefined();
  });
});

describe('the watts of a room', () => {
  it('are those of the devices, and the rest as one number', () => {
    let c = split({ ups: 'one', serverWatts: 400, otherWatts: 100 });
    expect([roomWatts(c, 'a'), roomWatts(c, 'b')]).toEqual([900, 500]);
    c = withWatts(withWatts(c, 'server-1', 600), 'switch-1', 80);
    expect([roomWatts(c, 'a'), roomWatts(c, 'b')]).toEqual([1100, 580]);
    expect(powerPlan(c)!.rooms[0]!.need).toBe(vaFor(1100));
    expect(withServerWatts(c, 500).power.watts).toEqual({ 'switch-1': 80 });
    expect(withWatts(withWatts(c, 'server-1', 0), 'switch-1', 0).power.watts).toBeUndefined();
  });

  it('are open as long as one server has none', () => {
    const c = split({ ups: 'one' });
    expect(roomWatts(withWatts(c, 'server-1', 600), 'a')).toBeNull();
    expect(roomWatts(withWatts(c, 'server-3', 600), 'b')).toBe(600);
  });

  it('follow their server and their storage', () => {
    const c = withWatts(split(), 'server-3', 700);
    expect(renumberServers(c, [3, 1, 2]).power.watts).toEqual({ 'server-1': 700 });
    c.cluster.nodeCount = 2;
    expect(withoutGoneServers(c).power.watts).toEqual({});
    const nas = cleanConfig({ storage: { primary: 'shared-file' } });
    const [main] = planStorages(nas);
    const named = withStorageId(withWatts(nas, `nas-${main!.id}`, 90), main!, 'vault');
    expect(named.power.watts).toEqual({ 'nas-vault': 90 });
  });
});

describe('the checks of the power', () => {
  it('say when a UPS that is there is too small', () => {
    const c = split({ ups: 'one', serverWatts: 450, otherWatts: 200 });
    expect(finding(c, 'power.ups-small')).toBeUndefined();
    expect(finding(withUps(c, 'a', 0, { va: 1000 }), 'power.ups-small')).toMatchObject({
      severity: 'warning',
      field: 'power.ups.ups-a1',
    });
    expect(finding(withUps(c, 'a', 0, { va: 1300 }), 'power.ups-small')!.severity).toBe('info');
    expect(finding(withUps(c, 'a', 0, { va: 3000 }), 'power.ups-small')).toBeUndefined();
  });

  it('say when only one of two rooms has a UPS', () => {
    const c = withNewUps(one(), 'a');
    expect(finding(c, 'power.room-without-ups')).toMatchObject({ field: 'power.ups.b' });
    expect(finding(withNewUps(c, 'b'), 'power.room-without-ups')).toBeUndefined();
    expect(finding(one(), 'power.room-without-ups')).toBeUndefined();
  });

  it('one that is given is on the order list with its own size', () => {
    const c = withUps(split({ ups: 'one', serverWatts: 450 }), 'a', 0, { va: 3000 });
    const lines = billOfMaterials(c, planNetwork(c)).filter((l) => /^(ups|own-ups.*)$/.test(l.id));
    expect(lines.map((l) => [l.id, l.count])).toEqual([
      ['ups', 1],
      ['own-ups-a1', 1],
    ]);
    expect(lines[1]!.item).toContain('3000 VA');
  });
});

describe('a device in the other room', () => {
  it('is what the design says for its kind', () => {
    const c = split();
    c.racks = { use: 'existing', own: [{ id: 'rack.1', name: '', room: 'a', units: 1, feeds: 0 }] };
    const room = (x: ProjectConfig, key: string) => rackDevices(x).find((d) => d.key === key)?.room;
    for (const key of ['server-1', 'switch-0', 'pbs', 'rack.1']) {
      expect(room(c, key), key).toBe('a');
      expect(room(withDeviceRoom(c, key, 'b'), key), key).toBe('b');
    }
    c.cluster.qdevice = 'available';
    expect(withDeviceRoom(c, 'qdevice', 'a').rooms.qdevice).toBe('a');
    expect(withDeviceRoom(c, 'switch-0', 'c')).toBe(c);
  });

  it('leaves its place in the rack, and the others keep theirs', () => {
    const c = split();
    c.racks = { use: 'existing', place: { 'server-1': { rack: 0, at: 5 }, 'server-2': { rack: 0, at: 9 } } }; // prettier-ignore
    const next = withDeviceRoom(c, 'server-1', 'b');
    expect(next.racks!.place).toEqual({ 'server-2': { rack: 0, at: 9 } });
    const there = rackPlan(next)!.racks.find((r) => r.room === 'b')!;
    expect(there.devices.map((d) => d.key)).toContain('server-1');
  });

  it('finds a rack in a room that is still empty', () => {
    const c = one();
    c.rooms.switches = ['a', 'a'];
    c.racks = { use: 'new' };
    expect(rackPlan(c)!.racks.map((r) => r.room)).toEqual(['a']);
    c.racks = { use: 'new', rooms: { b: [{ units: 24, name: '' }] } };
    expect(rackPlan(c)!.racks.map((r) => [r.room, r.units])).toEqual([['a', 42], ['b', 24]]); // prettier-ignore
  });
});

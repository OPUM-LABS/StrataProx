import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { powerFiles, powerPlan, roomWatts, serverPower, vaFor } from '../src/engine/power.ts';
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
  withRoomUps,
  withRuntime,
  withServerWatts,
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
    const only = withRoomUps(c, 'b', { ups: 'none' });
    expect(only.power.ups).toBe('one');
    expect(upsRooms(only).map((r) => r.room)).toEqual(['a']);
    // Back to the same, nothing is kept.
    expect(withRoomUps(only, 'b', { ups: 'one' })).toEqual(c);
    expect(withRoomUps(only, 'a', { ups: 'none' }).power).toEqual({ ...c.power, ups: 'none' });
    expect(ProjectConfigSchema.safeParse(only).success).toBe(true);
  });

  it('holds two in one room and one in the other', () => {
    const c = withRoomUps(split({ ups: 'one' }), 'a', { ups: 'two' });
    expect(c.power.ups).toBe('two');
    expect([upsKind(c, 'a'), upsKind(c, 'b')]).toEqual(['two', 'one']);
    expect(powerPlan(c)!.count).toBe(3);
    expect(nameableDevices(c).filter((d) => d.type === 'ups')).toHaveLength(3);
  });

  it('can stand in a room without servers, and is none of theirs', () => {
    const c = withRoomUps(withRoomUps(one(), 'a', { ups: 'one' }), 'b', { ups: 'one' });
    expect(upsRooms(c).map((r) => r.names)).toEqual([['ups1'], ['ups-b1']]);
    expect(serverPower(c)!.rooms.map((r) => r.room)).toEqual(['a']);
    const files = powerFiles(c, planNetwork(c));
    expect(files.map((f) => f.code).join()).not.toContain('ups-b1');
    const alone = withRoomUps(one(), 'b', { ups: 'one' });
    expect(serverPower(alone)).toBeNull();
    expect(powerFiles(alone, planNetwork(alone))).toEqual([]);
    const steps = buildDeploymentPlan(alone, planNetwork(alone)).cluster.map((s) => s.id);
    expect(steps).not.toContain('power.ups');
  });

  it('puts its address into the files, and asks for those that are missing', () => {
    const c = withRoomUps(split({ ups: 'one' }), 'a', { addresses: ['192.0.2.41'] });
    const code = powerFiles(c, planNetwork(c))
      .map((f) => f.code)
      .join('\n');
    expect(code).toContain('port = 192.0.2.41');
    expect(code).toContain('port = <IP-ups-b1>');
  });

  it('keeps the shutdown of the servers that still have one', () => {
    const c = withRoomUps(split({ ups: 'one' }), 'b', { ups: 'none' });
    const step = buildDeploymentPlan(c, planNetwork(c)).cluster.find((s) => s.id === 'power.ups')!;
    expect(step.commands).toMatch(/nut-snmp\s+# on pve1, pve2/);
    expect(step.files.map((f) => f.code).join()).not.toContain('ups-b1');
    const before = split({ ups: 'one' });
    const plan = buildChangePlan(c, { name: 'x', startedAt: '2026-12-27T00:00:00.000Z', before });
    expect(JSON.stringify(plan)).toContain('Stop the shutdown by the UPS on pve3');
  });

  it('has one time for all, or its own', () => {
    let c = withRoomUps(split({ ups: 'one' }), 'b', { runtimeMin: 8 });
    expect([c.power.runtimeMin, leastRuntime(c)]).toEqual([15, 8]);
    expect(finding(c, 'power.short-runtime')).toBeDefined();
    c = withRuntime(c, 20);
    expect([c.power.runtimeMin, c.power.rooms]).toEqual([20, undefined]);
    // The only one there is sets the time of the design.
    expect(withRoomUps(withRoomUps(one(), 'a', { ups: 'one' }), 'a', { runtimeMin: 30 }).power).toMatchObject({ ups: 'one', runtimeMin: 30 }); // prettier-ignore
  });
});

describe('the watts of a room', () => {
  it('are those of the devices, and the rest as one number', () => {
    let c = split({ ups: 'one', serverWatts: 400, otherWatts: 100 });
    expect([roomWatts(c, 'a'), roomWatts(c, 'b')]).toEqual([900, 500]);
    c = withWatts(withWatts(c, 'server-1', 600), 'switch-1', 80);
    expect([roomWatts(c, 'a'), roomWatts(c, 'b')]).toEqual([1100, 580]);
    expect(powerPlan(c)!.rooms[0]!.va).toBe(vaFor(1100));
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
    expect(finding(withRoomUps(c, 'a', { va: 1000 }), 'power.ups-small')).toMatchObject({
      severity: 'warning',
      field: 'power.ups.a',
    });
    expect(finding(withRoomUps(c, 'a', { va: 1300 }), 'power.ups-small')!.severity).toBe('info');
    expect(finding(withRoomUps(c, 'a', { va: 3000 }), 'power.ups-small')).toBeUndefined();
  });

  it('say when only one of two rooms has a UPS', () => {
    const c = withRoomUps(one(), 'a', { ups: 'one' });
    expect(finding(c, 'power.room-without-ups')).toMatchObject({ field: 'power.ups.b' });
    expect(finding(withRoomUps(c, 'b', { ups: 'one' }), 'power.room-without-ups')).toBeUndefined();
    expect(finding(one(), 'power.room-without-ups')).toBeUndefined();
  });

  it('one that is given is on the order list with its own size', () => {
    const c = withRoomUps(split({ ups: 'one', serverWatts: 450 }), 'a', { va: 3000 });
    const lines = billOfMaterials(c, planNetwork(c)).filter((l) => /^ups(-[ab])?$/.test(l.id));
    expect(lines.map((l) => [l.id, l.count])).toEqual([
      ['ups', 1],
      ['ups-a', 1],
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

  it('is refused where it belongs to something else', () => {
    const c = withRoomUps(split(), 'a', { ups: 'one' });
    expect(roomFixed(c, 'ups-a1')).toBe('ups');
    expect(withDeviceRoom(c, 'ups-a1', 'b')).toBe(c);
    expect(roomFixed(c, 'server-1')).toBeNull();
  });
});

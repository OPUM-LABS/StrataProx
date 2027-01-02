// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cableChange } from '../src/engine/cableChange.ts';
import { cableTables } from '../src/engine/cableTable.ts';
import { cableToSwitch } from '../src/engine/cables.ts';
import { changePicture } from '../src/engine/changePicture.ts';
import { oobPlan } from '../src/engine/oobPlan.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { deviceNames, nameableDevices } from '../src/model/naming.ts';
import { withoutServers } from '../src/model/serverEdit.ts';
import { buildChangePlan, diffProjects } from '../src/engine/changePlan.ts';
import { withOwnNetwork } from '../src/engine/networks.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { failoverTests } from '../src/engine/failoverTests.ts';
import { namedNics, withPortNamed } from '../src/model/nicNames.ts';
import { socketOf, withSocket } from '../src/model/sockets.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { withLinkAt, withPairCables, withWaysKept } from '../src/engine/plugIn.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { switchFaces, withDrawn } from '../src/engine/switchFaces.ts';
import { withNetworkMoved } from '../src/engine/addressesKept.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { planStorages } from '../src/model/extraStorage.ts';
import { withDeviceRoom, withOneRoom, withSecondRoom } from '../src/model/roomEdit.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { withKind, withNewStorage } from '../src/model/storageEdit.ts';
import { withAbility, withSwitchCount } from '../src/model/switchEdit.ts';
import { upsRooms, withNewUps } from '../src/model/ups.ts';
import { withUpsRemoved } from '../src/model/upsKept.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

/** What five people found on 2026-12-30: a running cluster that is changed, and cables. */

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};
const sample = (id: string) =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(new Date(0)));
/** Three servers that run, with a storage only the first one has. */
function running(edit: (c: ProjectConfig) => void = () => undefined) {
  const p = sample('ceph-3-node');
  Object.assign(p.config.meta, { running: true, unread: [] });
  p.config.storage.ceph.release = 'tentacle';
  p.config.storage.extra = withNewStorage(p.config, 'local-zfs').storage.extra.map((e) => ({
    ...e,
    ...{ id: 'archive', nodes: [1] },
  }));
  edit(p.config);
  const store = createProjectStore(memory());
  store.getState().loadProject(p);
  return store.getState;
}
type Get = ReturnType<typeof running>;
const steps = (s: Get) => buildChangePlan(s().config, s().change!, 'en').change;
const ids = (s: Get) => steps(s).map((x) => x.id);
const facesOf = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
const linked = (c: ProjectConfig) => {
  const [a, b] = facesOf(c);
  const port = a!.ports.filter((p) => !p.cable).at(-1)!;
  return withLinkAt(withDrawn(c.switchFaces, a!), a!, port, b!);
};
const peers = (c: ProjectConfig) =>
  cableTables(c, planNetwork(c)).flatMap((t) =>
    t.rows.filter((r) => r.to !== undefined && r.to > t.index).map((r) => `${t.index}-${r.to}`),
  );
const rules = (c: ProjectConfig) => evaluate(c).findings.map((f) => f.ruleId);

describe('cancelling a change', () => {
  const edits: Record<string, (s: Get) => void> = {
    'a cable between switches': (s) => s().setSwitchFaces(linked(s().config)),
    'the name of a switch': (s) => s().setDeviceName('switch-0', 'core-1'),
    racks: (s) => s().updateRacks({ use: 'existing' }),
    watts: (s) => s().changeRooms((c) => ({ ...c, power: { ...c.power, serverWatts: 444 } }), true),
    'a colour': (s) => s().setVlanColor('30', '#ff0000'),
  };
  it.each(Object.entries(edits))('takes %s back too', (_, edit) => {
    const s = running();
    const now = () => structuredClone({ ...s().config, meta: null });
    const was = now();
    s().startChange('Try');
    edit(s);
    expect(now()).not.toEqual(was);
    s().cancelChange();
    expect(now()).toEqual(was);
  });
  it('keeps what is only written on the documents', () => {
    const s = running();
    s().startChange('Try');
    s().updateReport({ level: 'page' });
    s().cancelChange();
    expect(s().config.report.level).toBe('page');
  });
});

describe('cables on a running cluster', () => {
  it('are asked about when one between two switches comes, and get a step', () => {
    const s = running();
    s().setSwitchFaces(linked(s().config));
    expect(s().held).toBeDefined();
    s().answerHeld('change', 'One more');
    expect(diffProjects(s().change!.before, s().config).items).toEqual([
      { kind: 'cables', added: 1, removed: 0, moved: 0 },
    ]);
    expect(ids(s)).toEqual(['change.cables.add']);
  });
  it('are not pulled because a server or a switch gets another name', () => {
    const s = running();
    s().startChange('Names');
    s().setDeviceName('server-1', 'harbour-1');
    s().setDeviceName('switch-1', 'core-2');
    expect(ids(s).filter((id) => /cables/.test(id))).toEqual([]);
  });
  it('lose one, not both, when the switches no longer act as one', () => {
    const s = running();
    s().startChange('Apart');
    s().changeSwitches((c) => withWaysKept(c, withAbility(c, 0, { with: null })));
    const cables = steps(s).filter((x) => /cables/.test(x.id));
    expect(cables.map((x) => x.id)).toEqual(['change.cables.remove']);
    expect(cables[0]!.commands!.split('\n')).toHaveLength(1);
  });
  it('stay in the backup server until its new place is planned', () => {
    const s = running((c) => {
      c.backup.solution = 'pbs';
      c.backup.pbsPlacement = 'dedicated';
    });
    s().startChange('As a VM');
    s().updateBackup({ pbsPlacement: 'vm' });
    expect(steps(s).find((x) => x.id === 'change.cables.remove')?.commands ?? '').toBe('');
  });
  it('are told apart by their ports, and moved ones are named', () => {
    const before = running()().config;
    const known = { ...before, switchFaces: linked(before) };
    const at = known.switchFaces.faces['0']!;
    const [key, port] = Object.entries(at.place ?? {}).find(([k]) => k.startsWith('server-'))!;
    const free = facesOf(known)[0]!
      .ports.filter((p) => !p.cable)
      .at(-1)!.number;
    const after = structuredClone(known);
    after.switchFaces.faces['0']!.place![key] = free;
    const of = (config: ProjectConfig) => ({ config, plan: planNetwork(config) });
    const c = cableChange(of(known), of(after));
    expect([c.added.length, c.removed.length]).toEqual([0, 0]);
    expect(c.moved.map((m) => [m.from.row.at, m.to.row.at])).toEqual([[`${port}`, `${free}`]]);
  });
});

describe('servers of a running cluster', () => {
  it('all go to another room: each has its step, and the way is measured after the first', () => {
    const s = running();
    s().startChange('Move');
    s().changeRooms(withSecondRoom);
    for (const n of [1, 2, 3]) s().changeRooms((c) => withDeviceRoom(c, `server-${n}`, 'b'));
    expect(ids(s).filter((id) => /sites/.test(id))).toEqual([
      ...['change.sites.move.pve1', 'change.sites.latency'],
      ...['change.sites.move.pve2', 'change.sites.move.pve3'],
    ]);
    const ping = steps(s).find((x) => x.id === 'change.sites.latency')!.commands!;
    expect(ping).toContain('on pve2, to pve1');
  });
  it('leave with the storage only they have, emptied before', () => {
    const s = running((c) => void (c.cluster.nodeCount = 4));
    s().startRemoval('Remove pve1', 1);
    expect(planStorages(s().config).map((p) => p.id)).not.toContain('archive');
    const list = ids(s);
    expect(list).toContain('change.extra.archive.guests');
    expect(list.indexOf('change.extra.archive.remove')).toBeLessThan(
      list.indexOf('change.remove.pve1.guests'),
    );
    // Nothing is ordered for the others.
    expect(buildChangePlan(s().config, s().change!, 'en').order).toEqual([]);
  });
  it('are back with it when the number goes up again', () => {
    const s = running((c) => {
      c.cluster.nodeCount = 4;
      c.storage.extra[0]!.nodes = [4];
    });
    const was = structuredClone(s().config.storage);
    s().startChange('Fewer');
    s().updateCluster({ nodeCount: 3 });
    expect(planStorages(s().config).map((p) => p.id)).not.toContain('archive');
    s().updateCluster({ nodeCount: 4 });
    expect(s().config.storage).toEqual(was);
  });
});

describe('a storage that is there', () => {
  it('stays on the network of its address when the storage gets one of its own', () => {
    const c = sample('ceph-3-node').config;
    c.meta.running = true;
    c.network.addressing.uses = { ...c.network.addressing.uses, storage: 'management' };
    const nas = withNewStorage(c, 'shared-file');
    const at = nas.storage.extra.findIndex((e) => e.kind === 'shared-file');
    const gateway = c.network.addressing.gateway;
    nas.storage.extra[at]!.addresses = [gateway.replace(/\d+$/, '30')];
    const ports = (x: ProjectConfig) =>
      cableTables(x, planNetwork(x)).flatMap((t) =>
        t.rows.filter((r) => r.key.startsWith('nas-')).map((r) => [r.untagged, r.speed, r.mtu]),
      );
    const own = withOwnNetwork(nas, 'storage');
    expect(ports(nas).length).toBeGreaterThan(0);
    expect(ports(own)).toEqual(ports(nas));
    expect(rules(own)).toContain('network.storage-beside');
  });
  it('beside a SAN with two networks is said to take its paths together', () => {
    const c = sample('san-4-node').config;
    c.storage.sharedBlockProtocol = 'iscsi';
    c.storage.twoNetworks = true;
    expect(rules(c)).not.toContain('storage.paths-one-bond');
    const text = (x: ProjectConfig) => planNetwork(x).notes.join(' ');
    expect(text(c)).toMatch(/in no bond/);
    const both = withNewStorage(c, 'shared-file');
    expect(rules(both)).toContain('storage.paths-one-bond');
    expect(text(both)).not.toMatch(/in no bond/);
  });
});

describe('switches', () => {
  const three = () => {
    let c = createDefaultConfig();
    c.cluster.nodeCount = 3;
    c.network.nicGroups = [
      { ...c.network.nicGroups[0]!, count: 2, speed: '1G' },
      { ...c.network.nicGroups[0]!, count: 4, speed: '10G' },
    ];
    c = withSwitchCount(c, 2);
    return withWaysKept(c, withSwitchCount(c, 3));
  };
  it('keep a cable between them when one is without LACP, and are a pair again with it', () => {
    const c = three();
    const pair = (x: ProjectConfig) => peers(x).filter((p) => p === '0-1').length;
    expect(pair(c)).toBe(2);
    const off = withWaysKept(c, withAbility(c, 0, { lacp: false }));
    expect(pair(off)).toBe(1);
    const on = withWaysKept(off, withAbility(off, 0, { lacp: true }));
    expect(pair(on)).toBe(2);
    expect(planNetwork(on).links.map((l) => l.bondMode)).toEqual(
      planNetwork(c).links.map((l) => l.bondMode),
    );
  });
  it('in a loop are named, two that act as one with a LAG are not', () => {
    const c = three();
    const [a, b, third] = facesOf(c);
    const plug = (x: ProjectConfig, from: typeof a) => {
      const f = facesOf(x).find((y) => y.id === from!.id)!;
      const free = f.ports.filter((p) => !p.cable && p.speed === '1G').at(-1) ?? f.ports.filter((p) => !p.cable).at(-1)!; // prettier-ignore
      return { ...x, switchFaces: withLinkAt(withDrawn(x.switchFaces, f), f, free, third!) };
    };
    const bare = { ...c };
    delete bare.switchFaces;
    const both = plug(plug(bare, a), b);
    expect(rules(both)).not.toContain('network.switch-loop');
    const plain = withWaysKept(both, withAbility(both, 0, { with: null }));
    expect(rules(plain)).toContain('network.switch-loop');
  });
});

describe('names and addresses', () => {
  it('the UPS that stays keeps its name, its place and its cable', () => {
    let c = createDefaultConfig();
    c = withNewUps(withNewUps(c, 'a', { va: 1000 }), 'a', { va: 5000 });
    const [north, south] = upsRooms(c)[0]!.names as [string, string];
    c.network.naming.devices = { [north]: 'North', [south]: 'South' };
    c.racks = { use: 'new', place: { [north]: { rack: 0, at: 1 }, [south]: { rack: 0, at: 9 } } }; // prettier-ignore
    const next = withUpsRemoved(c, 'a', 0);
    const [left] = upsRooms(next)[0]!.units;
    expect(left!.va).toBe(5000);
    expect(next.network.naming.devices).toEqual({ [left!.name]: 'South' });
    expect(next.racks!.place).toEqual({ [left!.name]: { rack: 0, at: 9 } });
  });
  it('a time server never becomes the address of a server', () => {
    const before = createDefaultConfig();
    before.cluster.nodeCount = 3;
    const { management } = before.network.addressing.vlans;
    const time = management.subnet.replace(/\d+\/\d+$/, '27');
    before.network.addressing.timeServers = [time];
    const after = structuredClone(before);
    after.network.addressing.vlans.management.subnet = management.subnet.replace('/24', '/28');
    const moved = withNetworkMoved(before, after, 'management').network.addressing.timeServers;
    expect(moved).toEqual([time]);
    // One somebody enters like that is named.
    before.network.addressing.timeServers = [management.subnet.replace(/\d+\/\d+$/, '11')];
    expect(rules(before)).toContain('network.time-server-here');
  });
});

describe('the length of a cable', () => {
  it('between the rooms is asked once, and those within a room keep theirs', () => {
    const c = sample('metro-4-node').config;
    c.rooms.distanceM = 80;
    const [here, there] = [cableToSwitch(c, '0.0', '10G', 1, 0), cableToSwitch(c, '0.0', '10G', 3, 0)]; // prettier-ignore
    expect([here.lengthM, there.lengthM]).toEqual([3, 80]);
  });
  it('that no DAC has is a finding', () => {
    const c = sample('ceph-3-node').config;
    expect(rules(c)).not.toContain('network.cable-too-long');
    c.network.cables = { '0.0': { kind: 'dac', lengthM: 20 } };
    expect(rules(c)).toContain('network.cable-too-long');
  });
});

describe('smaller things', () => {
  it('two kinds of devices with one short name are counted together', () => {
    const c = withSwitchCount(createDefaultConfig(), 3);
    c.network.naming.devicePattern = 'rt-{type}-##';
    c.network.naming.types = { ...c.network.naming.types, oob: 'sw', sw: 'sw' };
    const names = deviceNames(c).map((d) => d.name);
    expect(new Set(names).size).toBe(names.length);
  });
  it('everything of the second room goes back into the first', () => {
    const two = sample('ceph-3-node').config;
    two.rooms.servers = ['a', 'a', 'b'];
    two.rooms.switches = ['a', 'b'];
    const c = withOneRoom(two);
    expect(new Set(c.rooms.servers)).toEqual(new Set(['a']));
    expect(nameableDevices(c).filter((d) => d.room === 'b')).toEqual([]);
  });
  it('the console of a server is on a switch in its room, and stays when another one leaves', () => {
    const c = sample('ceph-3-node').config;
    c.network.oob.placement = 'shared';
    const at = (x: ProjectConfig) =>
      Object.fromEntries(oobPlan(x).ports.map((p) => [p.device, p.switch]));
    const before = at(c);
    const after = at(withoutServers(c, [1]));
    for (const host of ['pve2', 'pve3']) expect(after[host], host).toBe(before[host]);
    const two = structuredClone(c);
    two.rooms.servers = ['a', 'a', 'b'];
    two.rooms.switches = ['a', 'b'];
    expect(at(two)).toMatchObject({ pve1: 0, pve2: 0, pve3: 1 });
  });
  it('a change names what stands in another room, and a new UPS brings its steps', () => {
    const s = running();
    s().startChange('Room and UPS');
    s().changeRooms(withSecondRoom);
    s().changeRooms((c) => withDeviceRoom(c, 'server-3', 'b'));
    s().changeRooms((c) => withNewUps(c, 'a', { va: 3000 }));
    const { facts } = changePicture(s().change!.before, s().config, [], {}, 'en');
    expect(facts).toContainEqual(expect.objectContaining({ label: 'pve3', from: 'Room A', to: 'Room B' })); // prettier-ignore
    expect(ids(s)).toEqual(expect.arrayContaining(['change.prep.power', 'change.validate.power']));
  });
  it('Ceph is taken apart before its network goes', () => {
    const s = running();
    s().startChange('To a SAN');
    s().changeStorages((c) => withKind(c, planStorages(c)[0]!, 'shared-block'));
    const list = ids(s);
    const gone = list.findIndex((id) => /net-last|vlans.switch-remove/.test(id));
    expect(gone).toBeGreaterThan(-1);
    expect(list.indexOf('change.ceph-apart')).toBeGreaterThan(-1);
    expect(list.indexOf('change.ceph-apart')).toBeLessThan(gone);
  });
  it('the documentation names the time servers', () => {
    const p = sample('ceph-3-node');
    p.config.report.level = 'full';
    p.config.network.addressing.timeServers = ['192.0.2.7'];
    const text = JSON.stringify(buildReport(p));
    expect(text).toContain('192.0.2.7');
  });
});

describe('one cable less between two switches that act as one', () => {
  const pair = () => {
    const c = sample('ceph-3-node').config;
    // Somebody arranged both switches.
    const faces = facesOf(c).slice(0, 2);
    c.switchFaces = faces.reduce((all, f) => withDrawn(all, f), c.switchFaces);
    for (const f of faces)
      c.switchFaces!.faces[f.id]!.place = Object.fromEntries(
        f.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.number]] : [])),
      );
    return c;
  };
  const ports = (c: ProjectConfig) =>
    facesOf(c)[0]!.ports.filter((p) => p.cable?.key.startsWith('peer/')).map((p) => p.number); // prettier-ignore
  it('takes out the one that was chosen, and the other stays in its port', () => {
    const c = pair();
    const at = (key: string) => facesOf(c)[0]!.ports.find((p) => p.cable?.key === key)!.number;
    const [first, second] = [at('peer/1'), at('peer/2')];
    const less = (key: string) => ports(withPairCables(c, facesOf(c)[0]!, key));
    expect(less('peer/1')).toEqual([second]);
    expect(less('peer/2')).toEqual([first]);
  });
  it('is a warning with a way back, and on a running cluster a change', () => {
    const c = withPairCables(pair(), facesOf(pair())[0]!, 'peer/2');
    expect(rules(c)).toContain('network.pair-one-cable');
    expect(peers(withPairCables(c, facesOf(c)[0]!, null))).toHaveLength(2);
    const s = running();
    s().changeSwitches((x) => withPairCables(x, facesOf(x)[0]!, 'peer/2'), true);
    expect(s().held).toBeDefined();
    s().answerHeld('change', 'One less');
    expect(ids(s)).toEqual(['change.cables.remove']);
  });
});

describe('what a failure is tried with', () => {
  const tests = (c: ProjectConfig) => failoverTests(c, planNetwork(c)).map((t) => t.id);
  it('has a room where the cluster survives it, and a path to the SAN', () => {
    expect(tests(sample('metro-4-node').config)).toEqual(
      expect.arrayContaining(['validate.fail-room-a', 'validate.fail-room-b']),
    );
    const c = sample('san-4-node').config;
    expect(tests(c)).not.toContain('validate.fail-san-path');
    c.storage.sharedBlockProtocol = 'iscsi';
    c.storage.twoNetworks = true;
    expect(tests(c)).toContain('validate.fail-san-path');
  });
});

describe('the sockets at the back', () => {
  it('stay with the port, not with its use, and are in the documents', () => {
    const p = sample('ceph-3-node');
    const [a, b] = namedNics(p.config, 1);
    let c = withSocket(p.config, 1, a!.name, '2');
    c = withPortNamed(c, 1, b!.group, b!.position, a!.name);
    expect(socketOf(c, 1, a!.name)).toBe('2');
    // Two ports cannot be one socket.
    c = withSocket(c, 1, b!.name, '2');
    expect(socketOf(c, 1, a!.name)).toBe('');
    p.config = c;
    p.config.report.level = 'full';
    expect(JSON.stringify(buildReport(p))).toContain('Sockets at the back');
    expect(withSocket(c, 1, b!.name, '').network.sockets).toBeUndefined();
  });
  it('and what the switches say goes into the picture of the switches', () => {
    const p = sample('ceph-3-node');
    const [nic] = namedNics(p.config, 1);
    const facts = { live: { ifaces: [], neighbours: null } } as unknown as ServerFacts;
    const s = createProjectStore(memory());
    s.getState().loadProject(p);
    s.setState({ servers: { '1': facts } });
    s.getState().hearSwitches(1, [{ nic: nic!.name, name: 'sw-office', port: '12' }]);
    const { config, servers } = s.getState();
    const read = switchFaces(config, planNetwork(config), servers).flatMap((f) => f.cables.map((x) => x.read)); // prettier-ignore
    expect(read).toContain('12');
  });
});

it('without racks the devices still need power cables', () => {
  const c = sample('ceph-3-node').config;
  const count = (use: 'none' | 'new') => {
    const x = { ...c, racks: { use } };
    return billOfMaterials(x, planNetwork(x)).find((l) => l.id === 'power-cable')?.count;
  };
  expect(count('none')).toBeGreaterThan(5);
  expect(count('none')).toBe(count('new'));
});

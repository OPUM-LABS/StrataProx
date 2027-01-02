// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { newGuest } from '../src/engine/guestList.ts';
import { withSwitchOwned } from '../src/model/order.ts';
/// <reference types="node" />
import { seats } from '../src/engine/serverNets.ts';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bareFacts } from '../src/engine/bareServers.ts';
import { factsOf } from '../src/engine/collector.ts';
import { withPerson } from '../src/model/people.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { withSwitchCopy } from '../src/engine/switchCopy.ts';
import { switchFaces, withDrawn } from '../src/engine/switchFaces.ts';
import { withBackupNas } from '../src/model/backupEdit.ts';
import { withoutRoom, withSecondRoom } from '../src/model/roomEdit.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { withNewStorage } from '../src/model/storageEdit.ts';
import { withoutSwitches, withSwitchCount } from '../src/model/switchEdit.ts';
import { withNewUps } from '../src/model/ups.ts';
import { createDesignHistory } from '../src/store/designHistory.ts';
import {
  createProjectStore,
  pickProjectData,
  type ProjectState,
} from '../src/store/projectStore.ts';
import { collected, machine } from './bareMachines.ts';

/**
 * Every edit the pages of the design can make has a way back. An edit that has none is worse than
 * a missing button: “Undo” then takes back an older one, on another page.
 */

type S = () => ProjectState;
/** What has to be there first, and the edit. */
type Edit = (s: S) => unknown;
const risk = { reason: 'Known', fingerprint: 'x' } as never;

const EDITS: Record<string, Edit | { first: Edit; edit: Edit }> = {
  watchGuests: {
    first: (s) => s().saveGuest(newGuest('linux', s().guests)),
    edit: (s) =>
      s().watchGuests(
        s().guests.map((g) => g.id),
        true,
      ),
  },
  acceptRisk: (s) => s().acceptRisk('power.no-ups', risk),
  revokeRisk: {
    first: (s) => s().acceptRisk('power.no-ups', risk),
    edit: (s) => s().revokeRisk('power.no-ups'),
  },
  hideCheck: (s) => s().hideCheck('power.no-ups', 'x'),
  confirmDesign: (s) => s().confirmDesign('servers'),
  solve: (s) => s().solve({ ...s().config, power: { ...s().config.power, ups: 'one' } }, null),
  addBridge: (s) => s().addBridge(),
  addServerNet: (s) => s().addServerNet(),
  changeServerNet: {
    first: (s) => s().addServerNet(),
    edit: (s) => s().changeServerNet('net1', { name: 'Replication' }),
  },
  removeServerNet: {
    first: (s) => s().addServerNet(),
    edit: (s) => s().removeServerNet('net1'),
  },
  moveServerNetwork: {
    first: (s) => s().addServerNet(),
    edit: (s) =>
      s().moveServerNetwork(
        { net: 'net1' },
        seats(s().config).find((x) => 'link' in x)!,
      ),
  },
  addVlanInstead: (s) => s().addVlanInstead('vmbr0', 77, seats(s().config)[0]!),
  changeBridge: {
    first: (s) => s().addBridge(),
    edit: (s) => s().changeBridge(s().config.network.bridges![0]!.name, { note: 'DMZ' }),
  },
  removeBridge: {
    first: (s) => s().addBridge(),
    edit: (s) => s().removeBridge(s().config.network.bridges![0]!.name),
  },
  setBridge: (s) => s().setBridge('vmbr7'),
  addDevice: (s) => s().addDevice({ name: 'Printer' }, '192.0.2.60'),
  renameDevice: {
    first: (s) => s().addDevice({ name: 'Printer' }, '192.0.2.60'),
    edit: (s) => s().renameDevice('device.1', 'Camera'),
  },
  removeDevice: {
    first: (s) => s().addDevice({ name: 'Printer' }, '192.0.2.60'),
    edit: (s) => s().removeDevice('device.1'),
  },
  setStack: (s) => s().setStack(s().config.network.stack === 'sdn' ? 'linux' : 'sdn'),
  setDeviceCable: (s) => s().setDeviceCable('pbs', { kind: 'dac' }),
  setVlanColor: (s) => s().setVlanColor('20', '#123456'),
  setServerAddress: (s) => s().setServerAddress(2, '10.10.10.40'),
  setBmcAddress: (s) => s().setBmcAddress(1, '10.10.99.40'),
  setOwnPort: (s) => s().setOwnPort('bmc-pbs', false),
  swapMaintenancePorts: (s) => s().swapMaintenancePorts('bmc-1', 'bmc-2'),
  setMaintenancePort: (s) => s().setMaintenancePort('switch-0', '10.10.99.41'),
  addGuestVlan: (s) => s().addGuestVlan(),
  changeGuestVlan: {
    first: (s) => s().addGuestVlan(),
    edit: (s) => s().changeGuestVlan(s().config.network.guestVlans![0]!.vlan, { name: 'Office' }),
  },
  removeGuestVlan: {
    first: (s) => s().addGuestVlan(),
    edit: (s) => s().removeGuestVlan(s().config.network.guestVlans![0]!.vlan),
  },
  addNicGroup: (s) => s().addNicGroup(),
  updateNicGroup: (s) => s().updateNicGroup(0, { count: 3 }),
  removeNicGroup: (s) => s().removeNicGroup(1),
  addVnet: (s) => s().addVnet(),
  updateVnet: { first: (s) => s().addVnet(), edit: (s) => s().updateVnet(0, { alias: 'Office' }) },
  removeServers: (s) => s().removeServers([2]),
  removeVnet: { first: (s) => s().addVnet(), edit: (s) => s().removeVnet(0) },
  changeAdmin: (s) =>
    s().changeAdmin((c) => withPerson(c, { name: 'erin', realm: 'pve', role: 'look' })),
  changeBackup: (s) => s().changeBackup(withBackupNas),
  changeHardware: (s) => s().changeHardware((c) => ({ ...c, windows: { ...c.windows, vms: 7 } })),
  changeRooms: (s) => s().changeRooms((c) => withNewUps(c, 'b')),
  changeStorages: (s) => s().changeStorages((c) => withNewStorage(c, 'shared-file')),
  changeSwitches: (s) => s().changeSwitches((c) => withSwitchCount(c, 4)),
  changeOrder: (s) => s().changeOrder((c) => withSwitchOwned(c, 0, true)),
  setOrderThere: (s) => s().setOrderThere('switches', true, false),
  setSwitchFaces: (s) => {
    const [face] = switchFaces(s().config, planNetwork(s().config));
    s().setSwitchFaces(withDrawn(undefined, face!));
  },
  ownNetwork: {
    first: (s) => s().removeNetwork('migration', 'management'),
    edit: (s) => s().ownNetwork('migration'),
  },
  removeNetwork: (s) => s().removeNetwork('migration', 'management'),
  setDeviceAddresses: (s) =>
    s().setDeviceAddresses([{ ref: { kind: 'pbs' }, address: '192.0.2.77' }]),
  setDeviceName: (s) => s().setDeviceName('server-1', 'alpha'),
  setDevices: (s) => s().setDevices([{ connection: 'x' } as never]),
  setNicName: (s) => s().setNicName(0, 0, 'eno1'),
  namePort: (s) => s().namePort(1, 0, 0, 'eno9'),
  setSocket: (s) => s().setSocket(1, 'nic0', '1'),
  setNodeNicName: (s) => s().setNodeNicName(1, 0, 0, 'eno9'),
  setOrderModel: (s) => s().setOrderModel('servers', 'Example 1000'),
  setPortCables: (s) => s().setPortCables(['nic0'], { kind: 'cat6a' } as never),
  setNoCable: (s) => s().setNoCable(1, '0.0', true),
  setPortLayout: (s) => s().setPortLayout([{ ports: ['nic0'], roles: ['management'] } as never]),
  setRouter: (s) => s().setRouter({ kind: 'firewall' } as never),
  takeBareServers: (s) =>
    s().takeBareServers([{ node: 2, facts: bareFacts(factsOf(JSON.parse(collected(machine(2))) as never)) }]), // prettier-ignore
  planServersIn: (s) =>
    s().planServersIn(
      { subnet: '192.0.2.0/24', gateway: '192.0.2.1', dns: '192.0.2.1' },
      '192.0.2.21',
    ),
  updateAddressing: (s) => s().updateAddressing({ domain: 'example.org' }),
  updateBackup: (s) => s().updateBackup({ encrypt: !s().config.backup.encrypt }),
  updateCluster: (s) => s().updateCluster({ nodeCount: 5 }),
  updateCompute: (s) => s().updateCompute({ ramPerNodeGb: 777 }),
  updateFeatures: (s) => s().updateFeatures({ nestedVirt: true }),
  updateInstall: (s) => s().updateInstall({ keyboard: 'fr' }),
  hearSwitches: {
    first: (s) =>
      s().takeBareServers([{ node: 2, facts: bareFacts(factsOf(JSON.parse(collected(machine(2))) as never)) }]), // prettier-ignore
    edit: (s) => s().hearSwitches(2, [{ nic: 'nic0', name: 'sw-office', port: '12' }]),
  },
  updateMeta: (s) => s().updateMeta({ mode: 'existing' }),
  updateMigration: (s) => s().updateMigration({ source: 'vmware' }),
  updateMonitoring: (s) => s().updateMonitoring({ system: 'influxdb' }),
  takeStartValues: (s) => s().takeStartValues({ pattern: 'abc-pve-###', domain: 'example.com' }),
  updateNetwork: (s) => s().updateNetwork({ lldp: true }),
  updateNotifications: (s) => s().updateNotifications({ mailto: 'team@example.org' }),
  updateOperations: (s) => s().updateOperations({ updateEvery: 'quarter' }),
  updatePower: (s) => s().updatePower({ connection: 'usb' }),
  updateRacks: (s) => s().updateRacks({ use: 'new' }),
  updateRooms: (s) => s().updateRooms({ names: ['North', '', '', ''] }),
  updateSdn: (s) => s().updateSdn({ zoneType: 'evpn' } as never),
  updateSecurity: (s) => s().updateSecurity({ sshKeysOnly: !s().config.security.sshKeysOnly }),
  updateStorage: (s) => s().updateStorage({ bootDiskGb: 960 }),
  setBridgeNumber: {
    first: (s) => {
      s().addBridge();
      s().addNicGroup({ count: 1, speed: '2.5G' });
      s().moveBridge('vmbr1', `${s().config.network.nicGroups.length - 1}.0`);
    },
    edit: (s) => s().setBridgeNumber('vmbr1', 50),
  },
  updateVlan: (s) => s().updateVlan('storage', { subnet: '192.0.2.0/24' }),
  updateWindows: (s) => s().updateWindows({ vms: 3 }),
};

/** Not edits of the design as somebody makes them, with the reason. */
const NOT_HERE: Record<string, string> = {
  startRemoval: 'begins a change of the cluster, which can be cancelled as a whole',
  answerQuestion: 'only a cluster that was read has questions; config.meta like confirmDesign',
  applyServer: 'takes a read into the design; reading again is the way to another one',
  forgetServer: 'the read of a server, not the design',
  moveBridge: 'the ports, as setPortLayout',
  separateNetwork: 'only where two networks share a VLAN; the networks, as updateVlan',
  setChecklistStep: 'a tick of the deployment',
  setMoves: 'the page of the move, not the design',
  saveGuest: 'the page of the guests, not the design',
  takeServerSettings: 'only with a backup server that was read; as updateBackup',
};

function setup() {
  let time = Date.parse('2026-12-27T12:00:00Z');
  const now = () => new Date((time += 5000));
  const store = createProjectStore(undefined, now);
  store.getState().loadProject(SAMPLES.find((x) => x.id === 'ceph-3-node')!.build(now()));
  const history = createDesignHistory(store, () => 'rooms', now);
  const project = () =>
    JSON.parse(
      JSON.stringify(pickProjectData(store.getState()), (k, v: unknown) =>
        k === 'updatedAt' ? undefined : v,
      ),
    ) as unknown;
  return { s: () => store.getState(), history, project };
}

describe('every edit of the design has a way back', () => {
  for (const [name, what] of Object.entries(EDITS))
    it(name, () => {
      const { s, history, project } = setup();
      const { first, edit } = typeof what === 'function' ? { first: null, edit: what } : what;
      first?.(s);
      const before = project();
      const count = history.view().count;
      edit(s);
      const after = project();
      expect(after).not.toEqual(before);
      expect(history.view().count).toBe(count + 1);
      history.undo();
      expect(project()).toEqual(before);
      history.redo();
      expect(project()).toEqual(after);
    });

  it('and none that the pages use is missing here', () => {
    const used = new Set<string>();
    for (const dir of ['wizard', 'health', 'reading'])
      for (const f of readdirSync(`src/components/${dir}`))
        for (const m of readFileSync(`src/components/${dir}/${f}`, 'utf8').matchAll(
          /(?:useProject\(\s*\(\w+\) => \w+|getState\(\))\.(\w+)/g,
        ))
          used.add(m[1]!);
    const { s } = setup();
    const actions = [...used].filter((k) => typeof s()[k as keyof ProjectState] === 'function');
    expect(actions.length).toBeGreaterThan(50);
    expect(actions.filter((k) => !(k in EDITS) && !(k in NOT_HERE))).toEqual([]);
  });

  it('also a room without anything in it, with its name and its rack', () => {
    const { s, history, project } = setup();
    const start = project();
    s().changeRooms(withSecondRoom, true);
    s().updateRooms({ names: ['', 'South', '', ''] });
    s().updateRacks({ use: 'existing', rooms: { b: [{ units: 24, name: 'R1' }] } });
    const there = project();
    s().changeRooms((c) => withoutRoom(c, 'b'), true);
    expect(s().config.rooms.names[1]).toBe('');
    expect(s().config.rooms.both).toBeUndefined();
    expect(s().config.racks!.rooms).toBeUndefined();
    history.undo();
    expect(project()).toEqual(there);
    for (let i = 0; i < 3; i++) history.undo();
    expect(project()).toEqual(start);
  });

  it('also a read server that has what is planned already, and one that becomes another', () => {
    const { s, history, project } = setup();
    const facts = (n: number) => bareFacts(factsOf(JSON.parse(collected(machine(n))) as never));
    const states = [project()];
    // Three alike: the second one changes nothing but the reads. Then the first moves to the last.
    for (const [node, n] of [
      [1, 1],
      [2, 2],
      [3, 1],
    ] as const) {
      // prettier-ignore
      s().takeBareServers([{ node, facts: facts(n) }]);
      states.push(project());
    }
    expect(Object.keys(s().servers)).toEqual(['2', '3']);
    expect(history.view().count).toBe(3);
    for (const state of states.slice(0, -1).reverse()) {
      history.undo();
      expect(project()).toEqual(state);
    }
  });

  it('also a switch that was duplicated', () => {
    const { s, history, project } = setup();
    const start = project();
    const [face] = switchFaces(s().config, planNetwork(s().config), {}, 'en', true);
    s().changeSwitches((c) => withSwitchCopy(c, face!));
    expect(project()).not.toEqual(start);
    history.undo();
    expect(project()).toEqual(start);
  });

  it('also a switch with everything that was set on it', () => {
    const { s, history, project } = setup();
    s().changeSwitches((c) => withSwitchCount(c, 4));
    s().setDeviceName('switch-3', 'backbone');
    const there = project();
    s().changeSwitches((c) => withoutSwitches(c, [3]));
    expect(JSON.stringify(project())).not.toContain('backbone');
    history.undo();
    expect(project()).toEqual(there);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  addressList,
  addressNetworks,
  deviceConflicts,
  freeAddressIn,
  networkName,
  outsideDevices,
  placeOf,
  planDevices,
} from '../src/engine/addressPlan.ts';
import { clusterFit } from '../src/engine/clusterFit.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, roleIp } from '../src/engine/networkRenderer.ts';
import { oobPlan } from '../src/engine/oobPlan.ts';
import { withAddedDevice, withoutAddress } from '../src/engine/ownDevices.ts';
import { deviceOfItem, devicesThere } from '../src/engine/switchItems.ts';
import { configWithoutNames } from '../src/lib/withoutNames.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import {
  addOwnDevice,
  removeOwnDevice,
  withBmcAddress,
  withServerAddress,
} from '../src/model/ownDevices.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';

/** Devices of one's own with an address, and servers whose address does not count up (2026-12-29). */

const base = (): ProjectConfig => {
  const c = createDefaultConfig(new Date(0));
  c.cluster.deployment = 'cluster';
  c.cluster.nodeCount = 3;
  return c;
};
const printer = (address: string, c = base()) => withAddedDevice(c, { name: 'Printer' }, address);
const rowOf = (c: ProjectConfig, device: string) =>
  addressList(c, planNetwork(c)).find((r) => r.device === device);
const managementOf = (c: ProjectConfig) =>
  allNodes(c).map((n) => roleIp(planNetwork(c), 'management', n));

describe('a device of one’s own', () => {
  it('is in the network its address is in', () => {
    expect(rowOf(printer('10.10.10.60'), 'Printer')?.network).toBe('management');
    expect(rowOf(printer('10.10.99.60'), 'Printer')?.network).toBe('oob');
    const c = base();
    c.network.stack = 'linux';
    c.network.guestVlans = [{ vlan: 230, name: 'Office', subnet: '192.0.2.0/24' }];
    const row = rowOf(printer('192.0.2.60', c), 'Printer')!;
    expect(row).toMatchObject({ network: { vnet: 'Office' }, vlan: 230, subnet: '192.0.2.0/24' });
    const away = rowOf(printer('198.51.100.7'), 'Printer')!;
    expect([away.subnet, networkName(away, 'en')]).toEqual([null, 'Not in this plan']);
  });

  it('is saved and read again, and its address is not given to another one', () => {
    const c = printer('10.10.10.5');
    expect(ProjectConfigSchema.parse(JSON.parse(JSON.stringify(c))).network.devices).toEqual([
      { id: 'device.1', name: 'Printer', address: '10.10.10.5' },
    ]);
    const plan = planNetwork(c);
    const { subnet } = addressNetworks(c, plan).find((n) => n.network === 'management')!;
    // .6 is what StrataProx suggests for the backup server.
    expect(planDevices(c, plan).map((d) => d.suggestion)).toContain('10.10.10.6');
    expect(freeAddressIn(c, plan, subnet)).toBe('10.10.10.7');
  });

  it('is told when something else has its address, but never as outside of its network', () => {
    const c = printer('10.10.10.11');
    expect(deviceConflicts(c, planNetwork(c))).toEqual([
      {
        key: 'device.1',
        address: '10.10.10.11',
        device: 'Printer',
        other: allNodes(c)[0]!.hostname,
      },
    ]);
    const away = printer('198.51.100.7');
    expect(outsideDevices(away, planNetwork(away))).toEqual([]);
  });

  it('can be plugged into a switch, and leaves its name there when it goes', () => {
    const c = printer('10.10.10.60');
    expect(devicesThere(c, 'en')).toContainEqual({ key: 'device.1', name: 'Printer' });
    c.switchFaces = {
      faces: { '0': { groups: [{ count: 24, speed: '1G', name: '' }] } },
      own: [{ id: 'port.1', on: '0', name: '', device: 'device.1', note: 'x' }],
    };
    expect(deviceOfItem(c, c.switchFaces.own![0]!, 'en')?.name).toBe('Printer');
    const gone = removeOwnDevice(c, 'device.1');
    expect(gone.network).not.toHaveProperty('devices');
    expect(gone.switchFaces!.own).toEqual([{ id: 'port.1', on: '0', name: 'Printer', note: 'x' }]);
  });

  it('gets a number nobody had', () => {
    const two = addOwnDevice(printer('10.10.10.60'), { name: 'Camera', address: '' });
    const left = removeOwnDevice(two, 'device.1');
    expect(addOwnDevice(left, { name: 'C', address: '' }).network.devices!.map((d) => d.id)).toEqual(['device.2', 'device.3']); // prettier-ignore
  });

  it('has no name in a link without names', () => {
    expect(configWithoutNames(printer('10.10.10.60')).network.devices).toEqual([
      { id: 'device.1', name: 'Device 1', address: '10.10.10.60' },
    ]);
  });

  it('may be the same one in two clusters of one network', () => {
    const other = base();
    other.network.addressing.firstHostId = 101;
    other.network.oob.placement = 'none';
    const fit = (name: string) =>
      clusterFit(
        [
          { id: 'a', name: 'a', guestIds: [], config: printer('10.10.10.60') },
          { id: 'b', name: 'b', guestIds: [], config: withAddedDevice(other, { name }, '10.10.10.60') }, // prettier-ignore
        ],
        'lan',
      )
        .filter((f) => f.kind === 'address')
        .flatMap((f) => f.items.map((i) => i.what));
    expect(fit('Camera')).toContain('10.10.10.60');
    expect(fit('Printer')).not.toContain('10.10.10.60');
  });
});

describe('an address given in the network of the remote maintenance', () => {
  it('is not counted for something else', () => {
    const free = oobPlan(base()).ports.find((p) => p.id === 'switch-0')!.address!;
    const c = printer(free);
    expect(oobPlan(c).ports.map((p) => p.address)).not.toContain(free);
    expect(deviceConflicts(c, planNetwork(c))).toEqual([]);
  });

  it('is that of the switch it was given to, and stands there once', () => {
    const c = base();
    c.network.oob.placement = 'none';
    const next = withAddedDevice(c, { name: 'Switch A', device: 'switch-0' }, '10.10.99.77');
    next.network.oob.placement = 'separate';
    expect(oobPlan(next).ports.find((p) => p.id === 'switch-0')!.address).toBe('10.10.99.77');
    expect(addressList(next, planNetwork(next)).filter((r) => r.address === '10.10.99.77')).toHaveLength(1); // prettier-ignore
    expect(deviceConflicts(next, planNetwork(next))).toEqual([]);
  });
});

describe('a device of the design without an address', () => {
  it('is offered until it has one', () => {
    const c = base();
    c.network.oob.placement = 'none';
    const [sw] = withoutAddress(c, 'en');
    expect(sw!.key).toBe('switch-0');
    const next = withAddedDevice(c, { name: sw!.name, device: sw!.key }, '10.10.10.70');
    expect(withoutAddress(next, 'en').map((d) => d.key)).not.toContain('switch-0');
    expect(planDevices(next, planNetwork(next)).at(-1)?.label).toMatch(/^Switch/);
    // With a remote maintenance, the switches have one there.
    expect(withoutAddress(base(), 'en').map((d) => d.key)).not.toContain('switch-0');
  });

  it('never offers a server, or what has a line already', () => {
    const c = base();
    c.backup.solution = 'pbs';
    c.cluster.qdevice = 'available';
    const keys = withoutAddress(c, 'en').map((d) => d.key);
    expect(keys.filter((k) => /^(server-|pbs|qdevice)/.test(k))).toEqual([]);
  });

  it('may be the router with the address of the gateway', () => {
    const c = base();
    c.network.router = { kind: 'firewall', place: 'device', pair: false, guests: [] };
    const key = withoutAddress(c, 'en').find((d) => d.key === 'router');
    expect(key).toBeDefined();
    const { gateway } = c.network.addressing;
    const next = withAddedDevice(c, { name: 'fw', device: 'router' }, gateway);
    expect(deviceConflicts(next, planNetwork(next))).toEqual([]);
  });

  it('a UPS keeps its address where the UPS is', () => {
    const c = base();
    c.power.ups = 'one';
    c.power.connection = 'network';
    const ups = withoutAddress(c, 'en').find((d) => d.key.startsWith('ups'))!;
    const next = withAddedDevice(c, { name: ups.name, device: ups.key }, '10.10.10.80');
    expect(next.network.devices).toBeUndefined();
    expect(planDevices(next, planNetwork(next)).map((d) => d.address)).toContain('10.10.10.80');
  });
});

describe('the network in the table', () => {
  it('is the one of the address, not the one the device belongs in', () => {
    const c = base();
    c.backup.solution = 'pbs';
    const place = (address: string) => {
      c.backup.pbsAddress = address;
      const plan = planNetwork(c);
      return placeOf(
        c,
        plan,
        planDevices(c, plan).find((d) => d.key === 'pbs')!,
      ).network;
    };
    expect(['', '10.10.10.5', '10.10.99.90', '198.51.100.7'].map(place)).toEqual(['management', 'management', 'oob', 'outside']); // prettier-ignore
  });
});

describe('the address of one server', () => {
  it('counts in every network, and can go back', () => {
    const c = withServerAddress(base(), 2, '10.10.10.40');
    expect(managementOf(c)).toEqual(['10.10.10.11', '10.10.10.40', '10.10.10.13']);
    expect(roleIp(planNetwork(c), 'corosync0', allNodes(c)[1]!)).toMatch(/\.40$/);
    expect(withServerAddress(c, 2, '10.10.10.12')).toEqual(base());
    expect(withServerAddress(c, 2, null)).toEqual(base());
  });

  it('of one read from the servers changes only there', () => {
    const c = base();
    c.network.addressing.own = { '2': { management: '10.10.10.30', corosync0: '10.10.20.77' } };
    const next = withServerAddress(c, 2, '10.10.10.31').network.addressing;
    expect(next.own).toEqual({ '2': { management: '10.10.10.31', corosync0: '10.10.20.77' } });
    expect(next).not.toHaveProperty('hostIds');
    expect(withServerAddress(c, 2, null)).toEqual(base());
  });

  it('and of its management controller', () => {
    const c = withBmcAddress(base(), 1, '10.10.99.40');
    expect(oobPlan(c).ports.find((p) => p.id === 'bmc-1')?.address).toBe('10.10.99.40');
    expect(withBmcAddress(c, 1, null)).toEqual(base());
  });
});

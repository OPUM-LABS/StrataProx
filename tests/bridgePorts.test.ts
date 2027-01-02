// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  bridgePlaces,
  bridgeVlans,
  guestsWithoutVlan,
  withBridgeOn,
} from '../src/engine/bridgePorts.ts';
import { addBridge } from '../src/engine/moreBridges.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { addServerNet, withSeat } from '../src/engine/serverNets.ts';
import { portSets, withLinks, withoutDefaultVlan } from '../src/engine/serverPorts.ts';
import { GuestSchema } from '../src/model/guests.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

/** vmbr1 without a port, and one port nothing runs on. */
const base = () => {
  const c = cleanConfig({});
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
  return { c: addBridge(c), ref: `${c.network.nicGroups.length - 1}.0` };
};
const vlans = (c: ProjectConfig, name: string) => bridgeVlans(c, planNetwork(c), name);
const portOf = (c: ProjectConfig, name: string, node = 1) =>
  planForNode(c, node, planNetwork(c)).bridges.find((b) => b.name === name)?.port;

describe('the port of a bridge, in the table of the networks', () => {
  it('is chosen among those no other bridge has, or taken away', () => {
    const { c, ref } = base();
    const [place] = bridgePlaces(c, 'vmbr1');
    expect(place!.now).toBeNull();
    expect(place!.options.map((o) => o.name)).not.toContain(portOf(c, 'vmbr0'));
    const on = withBridgeOn(c, place!.at, 'vmbr1', ref);
    expect(bridgePlaces(on, 'vmbr1')[0]!.now).toBe(ref);
    expect(bridgePlaces(on, 'vmbr0')[0]!.options.map((o) => o.ref)).not.toContain(ref);
    const off = withBridgeOn(on, place!.at, 'vmbr1', null);
    expect(portOf(off, 'vmbr1')).toBeFalsy();
  });

  it('moves the bridge of the VMs, which always has one', () => {
    const { c, ref } = base();
    const { at } = bridgePlaces(c, 'vmbr0')[0]!;
    expect(withBridgeOn(c, at, 'vmbr0', null)).toBe(c);
    const moved = withBridgeOn(c, at, 'vmbr0', ref);
    expect(bridgePlaces(moved, 'vmbr0')[0]!.now).toBe(ref);
    expect(vlans(moved, 'vmbr0')).toEqual(expect.arrayContaining([100]));
  });

  it('is asked for once for each kind of server', () => {
    const { c, ref } = base();
    c.network.nodePorts = { '2': structuredClone({ nicGroups: c.network.nicGroups }) };
    const places = bridgePlaces(c, 'vmbr1');
    expect(places.map((p) => p.hosts.length)).toEqual([2, 1]);
    const own = places.find((p) => p.at.own)!;
    const next = withBridgeOn(c, own.at, 'vmbr1', ref);
    expect(portOf(next, 'vmbr1', 2)).toBeTruthy();
    expect(portOf(next, 'vmbr1', 1)).toBeFalsy();
  });
});

describe('the VLANs a bridge carries', () => {
  it('are none without a port, and the untagged one with one', () => {
    const { c, ref } = base();
    expect(vlans(c, 'vmbr1')).toBeNull();
    const on = withBridgeOn(c, bridgePlaces(c, 'vmbr1')[0]!.at, 'vmbr1', ref);
    expect(vlans(on, 'vmbr1')).toEqual(['native']);
  });

  it('name each Linux VLAN on it', () => {
    const { c, ref } = base();
    const on = addServerNet(withBridgeOn(c, bridgePlaces(c, 'vmbr1')[0]!.at, 'vmbr1', ref));
    const a = withSeat(on, { net: 'net1' }, { bridge: 'vmbr1' });
    expect(vlans(a, 'vmbr1')).toEqual(['native', 60]);
    const b = withSeat(a, 'migration', { bridge: 'vmbr1' });
    expect(vlans(b, 'vmbr1')).toContain(c.network.addressing.vlans.migration.id);
    expect(vlans(b, 'vmbr0')).not.toContain(60);
  });

  it('says which VMs lose their network when nothing goes untagged any more', () => {
    const { c, ref } = base();
    const guest = (id: number, network: string) =>
      GuestSchema.parse({
        ...{ id, name: `vm${id}`, storage: '', kind: 'cloud', cores: 2, memoryGb: 4, diskGb: 20 },
        ...{ network, address: '', gateway: '', onboot: true, ha: false, device: 'none' },
        folders: [],
      });
    const guests = [guest(100, 'vmbr1'), guest(101, 'vmbr1 VLAN 70')];
    const cut = (x: ProjectConfig) => guestsWithoutVlan(x, planNetwork(x), 'vmbr1', guests);
    const on = withBridgeOn(c, bridgePlaces(c, 'vmbr1')[0]!.at, 'vmbr1', ref);
    // Nobody said anything about the VLAN of this port yet, also with a tagged network beside it.
    expect(cut(on)).toEqual([]);
    expect(cut(withSeat(on, 'migration', { bridge: 'vmbr1' }))).toEqual([]);
    const none = withoutDefaultVlan(on, ref);
    if ('no' in none) throw new Error(none.no);
    const said = withLinks(on, portSets(on)[0]!, () => none.layout);
    expect(cut(said).map((g) => g.id)).toEqual([100]);
  });
});

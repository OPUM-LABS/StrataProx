import { describe, expect, it } from 'vitest';
import { diffNetwork } from '../src/engine/networkChange.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;
const diff = (id: string, edit: (c: ProjectConfig) => void) => {
  const before = sample(id);
  const after = structuredClone(before);
  edit(after);
  return diffNetwork(before, after);
};

describe('network changes on a running cluster (v1.9 item 2)', () => {
  it('finds nothing when the network is the same, or only the switch size changes', () => {
    expect(diff('ceph-3-node', () => {})).toEqual({ changes: [], unplanned: [] });
    expect(diff('ceph-3-node', (c) => void (c.network.switch.portsPerSwitch = 48))).toEqual({
      changes: [],
      unplanned: [],
    });
  });

  it('classes a new VNet as no interruption, and its removal too', () => {
    const before = sample('ceph-3-node');
    expect(before.network.stack).toBe('sdn');
    const after = structuredClone(before);
    after.network.sdn.vnets.push({ ...before.network.sdn.vnets[0]!, id: 'vnet300', tag: 300 });
    expect(diffNetwork(before, after).changes).toEqual([
      { change: { area: 'vnet', op: 'add', id: 'vnet300' }, risk: 'none' },
    ]);
    expect(diffNetwork(after, before).changes).toEqual([
      { change: { area: 'vnet', op: 'remove', id: 'vnet300' }, risk: 'none' },
    ]);
  });

  it('classes MTU, ports, bonds and the gateway as one server at a time', () => {
    const d = diff('ceph-3-node', (c) => {
      c.network.jumboFramesStorage = !c.network.jumboFramesStorage;
      c.network.switch.lacp8023ad = !c.network.switch.lacp8023ad;
      c.network.addressing.gateway = '10.10.10.254';
    });
    expect(d.changes.map((x) => [x.change.area, x.risk])).toEqual([
      ['gateway', 'server'],
      ['ports', 'server'],
      ['mtu', 'server'],
    ]);
  });

  it('classes addresses and Corosync networks as the whole cluster', () => {
    const d = diff('ceph-3-node', (c) => {
      c.network.addressing.firstHostId = 21;
      c.network.addressing.vlans.corosync1 = { id: 22, subnet: '10.10.22.0/24' };
    });
    expect(d.changes).toEqual([
      { change: { area: 'addresses' }, risk: 'cluster' },
      { change: { area: 'corosync' }, risk: 'cluster' },
    ]);
  });

  it('moves from Linux bridges to SDN with every VNet new', () => {
    const before = sample('standalone');
    expect(before.network.stack).toBe('linux');
    const after = structuredClone(before);
    after.network.stack = 'sdn';
    after.network.sdn.vnets = [
      { id: 'vnet100', alias: 'VMs', tag: 100, subnet: '', gateway: '', snat: false },
    ];
    expect(diffNetwork(before, after).changes.map((x) => x.change)).toEqual([
      { area: 'stack', to: 'sdn' },
      { area: 'vnet', op: 'add', id: 'vnet100' },
    ]);
  });

  it('does not plan a new Ceph subnet, server names or switching VLANs off, and says why', () => {
    const d = diff('ceph-3-node', (c) => {
      c.network.addressing.vlans.cephCluster = { id: 31, subnet: '10.20.31.0/24' };
      c.network.addressing.nodeNamePrefix = 'node';
      c.network.switch.vlan8021q = false;
    });
    expect(d.unplanned).toEqual(['switchVlans', 'rename', 'cephNetwork']);
    // Only a new tag on the same Ceph subnet is a change one server at a time.
    const tag = diff('ceph-3-node', (c) => {
      c.network.addressing.vlans.cephCluster = {
        ...c.network.addressing.vlans.cephCluster!,
        id: 99,
      };
    });
    expect(tag.changes).toEqual([
      { change: { area: 'vlan', op: 'change', role: 'cephCluster' }, risk: 'server' },
    ]);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { subnetProblems, addressList } from '../src/engine/addressPlan.ts';
import { addBridge, moreBridges, moveBridge } from '../src/engine/moreBridges.ts';
import { diffNetwork } from '../src/engine/networkChange.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { networkStages } from '../src/engine/networkStages.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { netPorts } from '../src/engine/perServer.ts';
import { netKey, routedNetworks } from '../src/engine/router.ts';
import {
  addServerNet,
  asVlan,
  changeServerNet,
  onCables,
  removeServerNet,
  seatName,
  seatNow,
  seats,
  serverNets,
  vlanInstead,
  withSeat,
  withServerNets,
} from '../src/engine/serverNets.ts';
import { portSets, serverVlans, setServerVlan } from '../src/engine/serverPorts.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

/** vmbr0, a further bridge vmbr1 on a port of its own, and two bonds or more. */
const base = () => {
  const c = cleanConfig({});
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
  const ref = `${c.network.nicGroups.length - 1}.0`;
  return moveBridge(addBridge(c), 'vmbr1', ref);
};
const FIREWALL = { kind: 'firewall' as const, place: 'device' as const, pair: false, guests: [] };
const on = (c: ProjectConfig, name: string) => seats(c).find((s) => seatName(s) === name)!;
const file = (c: ProjectConfig, node = 0) =>
  renderInterfaces(c, planNetwork(c), allNodes(c)[node]!);
const stanza = (text: string, name: string) =>
  text.split('\n\n').find((s) => s.includes(`iface ${name} inet`)) ?? '';

describe('a further network of the servers', () => {
  it('is a Linux VLAN on the main bridge with an address on every server', () => {
    const c = changeServerNet(addServerNet(base()), 'net1', {
      name: 'Replication',
      vlan: 77,
      subnet: '192.0.2.0/24',
    });
    expect(ProjectConfigSchema.parse(c)).toEqual(c);
    for (const [i, n] of allNodes(c).entries())
      expect(stanza(file(c, i), 'vmbr0.77')).toContain(`address 192.0.2.${n.hostId}/24`);
    expect(planNetwork(c).bridges[0]!.vlanAware).toBe(true);
    const listed = addressList(c, planNetwork(c)).filter((r) => r.subnet === '192.0.2.0/24');
    expect(listed.map((r) => r.port)).toEqual(allNodes(c).map(() => 'vmbr0.77'));
    expect(netPorts(c, planNetwork(c), 'en')[0]).toMatchObject({ iface: 'vmbr0.77', vlan: 77 });
    expect(file(removeServerNet(c, 'net1'))).toBe(file(base()));
  });

  it('moves to another bridge or bond with its number, and back', () => {
    const c = changeServerNet(addServerNet(base()), 'net1', { vlan: 77 });
    const there = withSeat(c, { net: 'net1' }, on(c, 'vmbr1'));
    expect(stanza(file(there), 'vmbr1.77')).not.toBe('');
    expect(stanza(file(there), 'vmbr0.77')).toBe('');
    expect(seatNow(there, { net: 'net1' })).toEqual({ bridge: 'vmbr1' });
    const link = seats(c).find((s) => 'link' in s)!;
    const bond = withSeat(there, { net: 'net1' }, link);
    expect(stanza(file(bond), `${seatName(link)}.77`)).not.toBe('');
    const back = withSeat(bond, { net: 'net1' }, on(c, 'vmbr0'));
    expect(file(back)).toBe(file(c));
  });

  it('goes along when its bridge gets another port', () => {
    const c = withSeat(addServerNet(base()), { net: 'net1' }, { bridge: 'vmbr1' });
    const free = planNetwork(c).links.find((l) => !l.bridge)!.members[0]!.ref;
    const moved = moveBridge(c, 'vmbr1', free);
    expect(planNetwork(moved).nets[0]!.iface).toBe(planNetwork(c).nets[0]!.iface);
  });

  it('is on the port in the picture, always with a tag, and moves by a tick', () => {
    const c = changeServerNet(addServerNet(base()), 'net1', { vlan: 77 });
    const plan = planNetwork(c);
    const main = plan.links.find((l) => l.bridge === 'vmbr0')!.members[0]!.ref;
    const other = plan.links.find((l) => l.bridge === 'vmbr1')!.members[0]!.ref;
    const at = (ref: string) => serverVlans(c, plan, ref, [77]).find((v) => v.vlan === 77)!;
    expect(at(main)).toMatchObject({ as: 'tagged', fixed: 'network', at: null });
    expect(at(other)).toMatchObject({ as: null, at: plan.nets[0]!.link });
    expect(setServerVlan(c, main, 77, null)).toEqual({ no: 'network' });
    expect(setServerVlan(c, main, 77, 'untagged')).toEqual({ no: 'netTagged' });
    const r = setServerVlan(c, other, 77, 'tagged');
    expect('layout' in r && r.layout?.find((l) => l.ports.includes(other))?.nets).toEqual(['net1']);
  });

  it('says when its addresses or its VLAN belong to something else', () => {
    const c = addServerNet(base());
    const { cephPublic, management } = c.network.addressing.vlans;
    expect(changeServerNet(c, 'net1', { vlan: cephPublic.id! })).toBe(c);
    const twice = changeServerNet(c, 'net1', { subnet: management.subnet });
    expect(subnetProblems(c, planNetwork(c))).toEqual([]);
    expect(subnetProblems(twice, planNetwork(twice)).map((p) => p.code)).toContain('bridgeOverlap');
  });

  it('is routed by nobody until somebody says so', () => {
    const c = addServerNet(base());
    c.network.router = { ...FIREWALL };
    const keys = (x: ProjectConfig) => routedNetworks(x, planNetwork(x)).map((n) => n.key);
    expect(keys(c)).not.toContain(netKey('net1'));
    c.network.router = { ...FIREWALL, routes: { [netKey('net1')]: 'router' } };
    expect(keys(c)).toContain(netKey('net1'));
    expect(removeServerNet(c, 'net1').network.router?.routes).toEqual({});
  });

  it('stands in the documentation', () => {
    const p = createDefaultProject();
    p.config = changeServerNet(addServerNet(base()), 'net1', { name: 'Replication' });
    expect(exportMarkdown(p)).toContain('Replication');
  });
});

describe('moving a network of the servers', () => {
  it('turns vmbr0.x into vmbr1.x and keeps the number', () => {
    const c = base();
    const { id } = c.network.addressing.vlans.migration;
    const to = withSeat(c, 'migration', on(c, 'vmbr1'));
    const a = planNetwork(to).assignments.find((x) => x.role === 'migration')!;
    expect(a.iface).toBe(`vmbr1.${id}`);
    expect(seatNow(to, 'migration')).toEqual({ bridge: 'vmbr1' });
  });

  it('works on servers with other ports, for bridges all of them have', () => {
    const c = base();
    c.network.nodePorts = {
      '2': structuredClone({ nicGroups: c.network.nicGroups, portLayout: c.network.portLayout! }),
    };
    expect(portSets(c).length).toBeGreaterThan(1);
    // Ports every server has by the same name can be chosen as well.
    for (const s of seats(c))
      if ('link' in s)
        for (const [i] of allNodes(c).entries())
          expect(planForNode(c, i + 1, planNetwork(c)).links.map((l) => l.name)).toContain(s.link);
    const to = withSeat(addServerNet(c), { net: 'net1' }, { bridge: 'vmbr1' });
    for (const [i] of allNodes(to).entries()) expect(file(to, i)).toContain('iface vmbr1.60');
  });

  it('gives it to a server that had no port for it so far', () => {
    const c = cleanConfig({});
    const more = [...c.network.nicGroups, { count: 2, speed: '25G' as const }];
    c.network.nodePorts = { '1': structuredClone({ nicGroups: c.network.nicGroups }) };
    c.network.nicGroups = more;
    const to = withSeat(c, 'cephCluster', { bridge: 'vmbr0' });
    const { id } = c.network.addressing.vlans.cephCluster;
    for (const n of allNodes(to))
      expect(
        planForNode(to, n.index, planNetwork(to)).assignments.find((a) => a.role === 'cephCluster')
          ?.iface,
      ).toBe(`vmbr0.${id}`);
  });

  it('leaves what runs on the cables between the servers', () => {
    const c = SAMPLES.find((s) => s.id === 'mesh-3-node')!.build(new Date(0)).config;
    expect(onCables(c, 'cephPublic')).toBe(true);
    expect(withSeat(c, 'cephPublic', { bridge: 'vmbr0' })).toBe(c);
  });

  it('does not offer a bridge without a port', () => {
    const c = addBridge(cleanConfig({}));
    expect(seats(c).map(seatName)).not.toContain('vmbr1');
  });
});

describe('a VLAN as the name of a bridge', () => {
  it('is recognised, with the reason when it cannot be made', () => {
    const c = base();
    expect(asVlan(c, 'vmbr1')).toBeNull();
    expect(asVlan(c, 'vmbr1.88')).toMatchObject({ on: 'vmbr1', vlan: 88, no: null });
    expect(asVlan(c, 'vmbr9.88')).toMatchObject({ no: 'unknown' });
    expect(asVlan(c, `vmbr1.${c.network.addressing.vlans.cephPublic.id}`)!.no).toBe('taken');
    expect(asVlan(addBridge(c), 'vmbr2.88')).toMatchObject({ no: 'noPort' });
  });

  it('becomes a network of the servers, and the empty bridge goes', () => {
    const c = addBridge(base());
    const next = vlanInstead(c, 88, on(c, 'vmbr1'), 'vmbr2', []);
    expect(planNetwork(next).nets[0]!.iface).toBe('vmbr1.88');
    expect(moreBridges(next).map((b) => b.name)).toEqual(['vmbr1']);
    // One that is used stays.
    const kept = vlanInstead(c, 88, on(c, 'vmbr1'), 'vmbr1', []);
    expect(moreBridges(kept).map((b) => b.name)).toEqual(['vmbr1', 'vmbr2']);
  });
});

describe('on a running cluster', () => {
  it('is a change, and each server gets it in its file', () => {
    const c = base();
    const next = changeServerNet(addServerNet(c), 'net1', { name: 'Replication' });
    expect(diffNetwork(c, next).changes.map((x) => x.change)).toEqual([
      { area: 'serverNet', op: 'add', vlan: 60, name: 'Replication' },
    ]);
    expect(diffNetwork(next, changeServerNet(next, 'net1', { name: 'Copy' })).changes).toEqual([]);
    const moved = withSeat(next, { net: 'net1' }, { bridge: 'vmbr1' });
    expect(diffNetwork(next, moved).changes.length).toBeGreaterThan(0);
    for (const n of allNodes(c)) {
      const stages = networkStages(c, next, n.index, []);
      expect(stages.first ?? stages.last).toContain('iface vmbr0.60');
    }
  });

  /** Every server with one more Linux VLAN than the plan knows, the second one maybe elsewhere. */
  const withVlan = (on: string, second = on) =>
    fakeCluster().map((f) => {
      const net = (f as { network?: { links: unknown[]; addresses: unknown[] } }).network;
      if (!net) return f;
      const text = JSON.stringify(net);
      const id = /192\.168\.30\.(\d+)/.exec(text)![1]!;
      const base = id === '12' ? second : on;
      const copy = (x: unknown) =>
        JSON.parse(
          JSON.stringify(x)
            .replaceAll('bond0.30', `${base}.77`)
            .replaceAll('"bond0"', `"${base}"`)
            .replaceAll('192.168.30.', '192.0.2.')
            .replaceAll('"id":30', '"id":77'),
        ) as unknown;
      const like = (list: unknown[]) => list.find((x) => JSON.stringify(x).includes('bond0.30'));
      net.links.push(copy(like(net.links)));
      net.addresses.push(copy(like(net.addresses)));
      return f;
    });
  const read = (files: ReturnType<typeof fakeCluster>) => {
    const r = importCluster(files, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    return r.project;
  };
  const about = (p: ReturnType<typeof read>, config = p.config) =>
    verifyServers(config, planNetwork(config), p.servers).servers.map((s) =>
      s.lines.filter((l) => /\b77\b/.test(l.text)),
    );

  it('is read from the servers, and fits what they have then', () => {
    expect(serverNets(read(fakeCluster()).config)).toEqual([]);
    for (const on of ['vmbr0', 'vmbr1']) {
      const p = read(withVlan(on));
      expect(serverNets(p.config)).toEqual([
        { id: 'net1', name: '', vlan: 77, subnet: '192.0.2.0/24' },
      ]);
      expect(planNetwork(p.config).nets[0]!.iface).toBe(`${on}.77`);
      for (const lines of about(p)) expect(lines.map((l) => l.state)).toEqual(['pass']);
    }
  });

  it('says which server has it somewhere else', () => {
    const lines = about(read(withVlan('vmbr0', 'vmbr1')));
    expect(lines.map((l) => l.map((x) => x.state))).toEqual([['pass'], ['fail'], ['pass']]);
  });

  it('can be taken over from a server into a design without it', () => {
    const p = read(withVlan('vmbr1'));
    const bare = removeServerNet(p.config, 'net1');
    for (const lines of about(p, bare)) expect(lines.map((l) => l.take)).toEqual(['serverNets']);
    const next = withServerNets(bare, 1, Object.values(p.servers)[0]!);
    expect(planNetwork(next).nets[0]!.iface).toBe('vmbr1.77');
  });
});

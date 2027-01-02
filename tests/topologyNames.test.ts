// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildTopology, type Topology } from '../src/engine/topology.ts';
import { exportTopologySvg } from '../src/engine/topologySvg.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

/** Servers of different makes: each calls its ports otherwise, and not each has every network. */
function different(): ProjectConfig {
  const c = createDefaultConfig();
  c.cluster.nodeCount = 3;
  c.network.nicGroups = [
    { speed: '1G', count: 1, names: ['enp43s0'] },
    { speed: '10G', count: 2, names: ['enp34s0f0', 'enp34s0f1'] },
  ];
  c.network.bridge = 'vmbr1';
  c.network.bridges = ['vmbr0', 'vmbr99', 'vmbr7'].map((name) => ({
    name,
    note: '',
    vlanAware: true,
    subnet: '',
  }));
  c.network.portLayout = [
    { ports: ['0.0'], roles: [], bridge: 'vmbr0' },
    { ports: ['1.0'], roles: ['frontend', 'management', 'storage'] },
    { ports: ['1.1'], roles: [], bridge: 'vmbr99' },
  ];
  c.network.nodePorts = {
    '2': {
      nicGroups: [
        { speed: '1G', count: 1, names: ['eno1'] },
        { speed: '10G', count: 2, names: ['enp1s0f0', 'enp1s0f1'] },
      ],
      // The other way round than on the first server.
      portLayout: [
        { ports: ['0.0'], roles: [], bridge: 'vmbr0' },
        { ports: ['1.0'], roles: [], bridge: 'vmbr99' },
        { ports: ['1.1'], roles: ['frontend', 'management', 'storage'] },
      ],
    },
    '3': {
      nicGroups: [
        { speed: '2.5G', count: 1, names: ['nic0'] },
        { speed: '10G', count: 1, names: ['nic1'] },
      ],
      portLayout: [
        { ports: ['0.0'], roles: [], bridge: 'vmbr0' },
        { ports: ['1.0'], roles: ['frontend', 'management', 'storage'] },
      ],
    },
  };
  return c;
}
const draw = (c: ProjectConfig, width = 1200) => buildTopology(c, planNetwork(c), 'en', { width });
/** The label of the lane each port of a server ends on, by where its line really goes. */
const wired = (topo: Topology, node: number) => {
  const card = topo.nodes.find((n) => n.servers.includes(node))!;
  return Object.fromEntries(
    card.ports.map((p) => {
      const line = topo.edges.find((e) => e.id === `${card.id}-${p.label}`)!;
      const y = Number(/V([\d.]+)$/.exec(line.d)![1]);
      const lane = topo.lanes.find((l) => l.y === y)!;
      expect(p.x).toBeGreaterThanOrEqual(lane.x1);
      expect(p.x).toBeLessThanOrEqual(lane.x2);
      expect([p.link, line.link]).toEqual([lane.link, lane.link]);
      return [p.label, lane.label.split(' ')[0]];
    }),
  );
};

describe('servers that call their ports differently', () => {
  it('have every port on the line of its own network', () => {
    const topo = draw(different());
    expect(wired(topo, 1)).toEqual({ enp43s0: 'vmbr0', enp34s0f0: 'vmbr1', enp34s0f1: 'vmbr99' });
    expect(wired(topo, 2)).toEqual({ eno1: 'vmbr0', enp1s0f0: 'vmbr99', enp1s0f1: 'vmbr1' });
    expect(wired(topo, 3)).toEqual({ nic0: 'vmbr0', nic1: 'vmbr1' });
  });

  it('share lines named by the network, and each names its own ports', () => {
    const topo = draw(different());
    // The speed only where it is the same everywhere.
    expect(topo.lanes.map((l) => l.label)).toEqual(['vmbr0', 'vmbr1 10G', 'vmbr99 10G']);
    const text = topo.lanes.map((l) => `${l.label} ${l.detail} ${l.detail2 ?? ''}`).join();
    expect(text).not.toMatch(/en[op]|nic/);
    const rows = topo.nodes.map((n) => n.rows.map((r) => `${r.label} ${r.detail}`));
    expect(rows).toEqual([
      ['enp43s0 1G vmbr0', 'enp34s0f0 10G vmbr1', 'enp34s0f1 10G vmbr99'],
      ['eno1 1G vmbr0', 'enp1s0f1 10G vmbr1', 'enp1s0f0 10G vmbr99'],
      ['nic0 2.5G vmbr0', 'nic1 10G vmbr1'],
    ]);
  });

  it('get a line of their own for a network the others do not have', () => {
    const c = different();
    const third = c.network.nodePorts!['3']!;
    third.nicGroups[1] = { speed: '10G', count: 2, names: ['nic1', 'nic2'] };
    third.portLayout!.push({ ports: ['1.1'], roles: [], bridge: 'vmbr7' });
    const topo = draw(c);
    expect(wired(topo, 3)).toEqual({ nic0: 'vmbr0', nic1: 'vmbr1', nic2: 'vmbr7' });
    expect(topo.lanes.map((l) => l.label)).toContain('vmbr7 10G');
    // It is plugged in as well, and no other server is on it.
    const lane = topo.lanes.find((l) => l.label.startsWith('vmbr7'))!;
    expect(topo.edges.filter((e) => e.link === lane.link).map((e) => e.id.replace(/-.*/, ''))).toEqual(['sw0', 'node3']); // prettier-ignore
    expect(new Set(topo.lanes.map((l) => l.id)).size).toBe(topo.lanes.length);
    expect(topo.nodes[0]!.y).toBeGreaterThan(lane.y);
  });

  it('with other names only, too', () => {
    const c = different();
    delete c.network.nodePorts;
    c.network.nodeNicNames = { '2': [['eno1'], ['ens1', 'ens2']] };
    const topo = draw(c);
    expect(wired(topo, 2)).toEqual({ eno1: 'vmbr0', ens1: 'vmbr1', ens2: 'vmbr99' });
    expect(topo.nodes[1]!.rows.map((r) => r.label)).toEqual(['eno1 1G', 'ens1 10G', 'ens2 10G']);
  });

  it('are drawn like this on a narrow page and in the documents', () => {
    const c = different();
    expect(draw(c, 400).lanes.map((l) => l.label)).toEqual(['vmbr0', 'vmbr1', 'vmbr99']);
    // They share a card there: it names the networks, not the ports of one of them.
    c.cluster.nodeCount = 7;
    const card = draw(c, 400).nodes[0]!;
    expect(card.servers).toHaveLength(7);
    expect(card.rows.map((r) => r.label)).toEqual(['vmbr0', 'vmbr1 10G', 'vmbr99 10G']);
    expect(card.ports.map((p) => p.label)).toEqual(['vmbr0', 'vmbr1', 'vmbr99']);
    const three = different();
    const svg = exportTopologySvg(three, planNetwork(three), 'en');
    expect(svg).toContain('vmbr99 10G');
    expect(svg).toContain('enp1s0f0');
  });
});

describe('servers with the same names', () => {
  it('keep them on the lines, and the cards short', () => {
    const c = different();
    delete c.network.nodePorts;
    const topo = draw(c);
    expect(topo.lanes.map((l) => l.label)).toEqual([
      'enp43s0 1G',
      'enp34s0f0 10G',
      'enp34s0f1 10G',
    ]);
    expect(topo.lanes[2]!.detail).toBe('vmbr99 · VMs');
    expect(topo.nodes.map((n) => n.rows)).toEqual([[], [], []]);
  });
});

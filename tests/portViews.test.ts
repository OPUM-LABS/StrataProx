// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { portCable } from '../src/engine/cables.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { moveBridge } from '../src/engine/moreBridges.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { planNotes, portGroups, portsOfNetwork, portViews, trafficPorts } from '../src/engine/perServer.ts'; // prettier-ignore
import { moveNetwork, portCards } from '../src/engine/portPlan.ts';
import { portStrip } from '../src/engine/portStrip.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { withPortCables } from '../src/model/order.ts';
import { withPortSettings } from '../src/model/nicNames.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';

/** Three servers of different makes, as an import finds them. */
function different(): ProjectConfig {
  const c = createDefaultConfig();
  c.cluster.nodeCount = 3;
  c.network.nicGroups = [
    { speed: '1G', count: 1, names: ['enp43s0'] },
    { speed: '10G', count: 3, names: ['enp34s0f0', 'enp34s0f1', 'enp36s0'] },
  ];
  c.network.bridge = 'vmbr1';
  c.network.bridges = ['vmbr0', 'vmbr99'].map((name) => ({
    ...{ name, note: '', vlanAware: true, subnet: '' },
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
      portLayout: [
        { ports: ['0.0'], roles: [], bridge: 'vmbr0' },
        { ports: ['1.0'], roles: [], bridge: 'vmbr99' },
        { ports: ['1.1'], roles: ['frontend', 'management', 'storage'] },
      ],
    },
    '3': {
      nicGroups: [
        { speed: '1G', count: 1, names: ['nic0'] },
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
/** The same cards in all, but one server gives them other names. */
function renamed(): ProjectConfig {
  const c = createDefaultConfig();
  c.cluster.nodeCount = 3;
  c.network.nicGroups = [{ speed: '10G', count: 2, names: ['ens1f0', 'ens1f1'] }];
  c.network.nodeNicNames = { '2': [['enp5s0f0', 'enp5s0f1']] };
  return c;
}
const views = (c: ProjectConfig) => portViews(c, planNetwork(c));
const names = (c: ProjectConfig) =>
  views(c).map((v) => [v.hosts, portCards(v.config, v.plan).map((x) => x.ports.map((p) => p.name))]); // prettier-ignore

describe('the ports to arrange', () => {
  it('are one picture when all servers are alike', () => {
    expect(views(createDefaultConfig())).toMatchObject([{ node: 1, alike: '' }]);
  });

  it('are shown for each server under the names it has', () => {
    expect(names(different())).toEqual([
      ['pve1', [['enp43s0'], ['enp34s0f0'], ['enp34s0f1'], ['enp36s0']]],
      ['pve2', [['eno1'], ['enp1s0f0'], ['enp1s0f1']]],
      ['pve3', [['nic0'], ['nic1']]],
    ]);
    expect(views(different()).map((v) => v.alike)).toEqual(['', '', '']);
  });

  it('say which servers a move changes when only the names differ', () => {
    expect(views(renamed()).map((v) => [v.node, v.hosts, v.alike])).toEqual([
      [1, 'pve1, pve3', 'pve1, pve2, pve3'],
      [2, 'pve2', 'pve1, pve2, pve3'],
    ]);
  });

  it('move on the server they are on, and nowhere else', () => {
    const c = different();
    const { config } = views(c)[1]!;
    const next = withPortSettings(c, { portLayout: moveNetwork(config, 'management', '0.0') }, 2);
    expect(next.network.portLayout).toEqual(c.network.portLayout);
    expect(next.network.nodePorts!['3']).toEqual(c.network.nodePorts!['3']);
    const on = portsOfNetwork(next, planNetwork(next), 'management').map((x) => [x.hosts, x.name]);
    expect(on).toEqual([
      ['pve1', 'enp34s0f0'],
      ['pve2', 'eno1'],
      ['pve3', 'nic1'],
    ]);
    // Back to what StrataProx chooses, without a trace of the arrangement.
    expect(withPortSettings(next, { portLayout: undefined }, 2).network.nodePorts!['2']).toEqual({
      nicGroups: c.network.nodePorts!['2']!.nicGroups,
    });
    // A server without ports of its own changes those the others share.
    const all = withPortSettings(renamed(), { portLayout: [] }, 2);
    expect(all.network.portLayout).toEqual([]);
  });

  it('have the cable of their server', () => {
    const c = withPortCables(different(), ['1.0'], { lengthM: 7 }, 2);
    const long = (node: number) => portCable(c, '1.0', '10G', node).lengthM;
    expect([1, 2, 3].map(long)).toEqual([3, 7, 3]);
    expect(c.network.cables).toBeUndefined();
    expect(ProjectConfigSchema.parse(c).network.nodePorts!['2']!.cables).toEqual({
      '1.0': { lengthM: 7 },
    });
  });

  it('take another bridge on one server only', () => {
    const next = moveBridge(different(), 'vmbr99', null, 2);
    const on = views(next).map(
      (v) => portCards(v.config, v.plan).find((x) => x.link?.bridge === 'vmbr99')?.link?.name,
    );
    expect(on).toEqual(['enp34s0f1', undefined, undefined]);
  });
});

describe('elsewhere', () => {
  it('a table names the ports of every server', () => {
    const c = different();
    const rows = trafficPorts(c, planNetwork(c), 'en', (p) => p);
    expect(rows.find((r) => r.a.role === 'management')!.carrier).toMatch(
      /enp34s0f0.*\(pve1\); .*enp1s0f1.*\(pve2\); .*nic1.*\(pve3\)/,
    );
    expect(portGroups(c, planNetwork(c)).map((g) => g.hosts)).toEqual(['pve1', 'pve2', 'pve3']);
    // Other names are other ports, also when the cards are the same.
    const r = renamed();
    expect(portGroups(r, planNetwork(r)).map((g) => g.hosts)).toEqual(['pve1, pve3', 'pve2']);
    const md = exportMarkdown({ ...createDefaultProject(), config: r });
    expect(md).toContain('enp5s0f0');
  });

  it('a note names the server whose port it is about', () => {
    const c = different();
    const notes = planNotes(c, planNetwork(c), 'en');
    expect(notes.filter((n) => n.includes('enp36s0'))).toEqual([
      expect.stringMatching(/^pve1: enp36s0 is not assigned/),
    ]);
    expect(new Set(notes).size).toBe(notes.length);
  });

  it('pointing at a port lights the same network on every server and in the diagram', () => {
    const c = different();
    const plan = planNetwork(c);
    const lanes = buildTopology(c, plan, 'en', { width: 1200 }).lanes;
    const main = lanes.find((l) => l.label.startsWith('vmbr1 '))!.link;
    const lit = portStrip(c, plan).map((r) =>
      r.ports.filter((p) => (p.lane ?? p.link) === main).map((p) => p.name),
    );
    expect(lit).toEqual([['enp34s0f0'], ['enp1s0f1'], ['nic1']]);
  });

  it('the facts and the findings say on which server a port is called that', () => {
    const c = different();
    c.network.nodePorts!['2']!.nicGroups[1]!.count = 2;
    c.network.nodePorts!['2']!.portLayout = [
      { ports: ['0.0'], roles: ['management'] },
      { ports: ['1.0', '1.1'], roles: ['frontend', 'storage'] },
    ];
    const facts = summaryFacts(c, planNetwork(c)).flatMap((g) => g.facts);
    expect(facts.map(([, v]) => v).join('\n')).toMatch(/none \(pve1, pve3\); bond0.*\(pve2\)/i);
    const r = renamed();
    r.storage.primary = 'shared-block';
    r.storage.sharedBlockProtocol = 'nvme-roce';
    r.network.portLayout = [
      { ports: ['0.0'], roles: ['frontend', 'management'] },
      { ports: ['0.1'], roles: ['storage'] },
    ];
    const f = evaluate(r).findings.find((x) => x.ruleId === 'storage.roce-rdma')!;
    expect(f.detail).toContain('ens1f1');
    expect(f.detail).toContain('The port names are those on pve1, pve3');
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { cableTables } from '../src/engine/cableTable.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import {
  ownPortGroups,
  sharedPortNodes,
  withMoreOwnRow,
  withOwnPorts,
  withOwnRow,
  withoutOwnRow,
  withSharedPorts,
} from '../src/engine/ownPorts.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withServerPortOn } from '../src/engine/serverCabling.ts';
import { asDrawn, switchFaces, withDrawn } from '../src/engine/switchFaces.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { namedNics } from '../src/model/nicNames.ts';
import { withPortCables } from '../src/model/order.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';

/** Servers with other ports than the rest, entered in the design (2026-12-29). */

const design = (): ProjectConfig => {
  const c = createDefaultProject().config;
  c.cluster.nodeCount = 5;
  c.network.nicGroups = [
    { count: 2, speed: '1G' },
    { count: 2, speed: '25G' },
  ];
  return c;
};
const facesOf = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
const speeds = (c: ProjectConfig, node: number) => namedNics(c, node).map((n) => n.speed);
const valid = (c: ProjectConfig) => ProjectConfigSchema.safeParse(c).success;
/** Server 4 has 4 × 10 GbE, server 5 only two of them: what three testers could not enter. */
const mixed = () => {
  let c = withOwnPorts(design(), 4);
  c = withOwnRow(c, [4], 1, { speed: '10G', count: 4 });
  c = withoutOwnRow(c, [4], 0);
  c = withOwnPorts(c, 5, 4);
  return withOwnRow(c, [5], 0, { count: 2 });
};

describe('a server with ports of its own', () => {
  it('begins with what all of them have: nothing moves', () => {
    const c = design();
    c.network.nicGroups[0]!.names = ['eno1', 'eno2'];
    c.network.nodeNicNames = { '2': [['enp1s0']] };
    const next = withOwnPorts(c, 2);
    expect(valid(next)).toBe(true);
    expect(namedNics(next, 2).map((n) => n.name)).toEqual(namedNics(c, 2).map((n) => n.name));
    expect(next.network.nodeNicNames).toBeUndefined();
    expect(facesOf(next).map((f) => f.cables.map((x) => x.key))).toEqual(facesOf(c).map((f) => f.cables.map((x) => x.key))); // prettier-ignore
    expect(withOwnPorts(next, 2)).toBe(next);
    // And back again there is nothing left of it.
    expect(withSharedPorts(next, 2)).toEqual(c);
  });

  it('has other rows, and the others keep theirs', () => {
    const c = mixed();
    expect(valid(c)).toBe(true);
    expect([1, 4, 5].map((n) => speeds(c, n))).toEqual([
      ['1G', '1G', '25G', '25G'],
      ['10G', '10G', '10G', '10G'],
      ['10G', '10G'],
    ]);
    expect(sharedPortNodes(c)).toEqual([1, 2, 3]);
    expect(ownPortGroups(c).map((g) => g.nodes)).toEqual([[4], [5]]);
    const plan = (n: number) => planForNode(c, n, planNetwork(c));
    // Each has a network of its own kind, with everything on it.
    for (const n of [4, 5])
      expect(new Set(plan(n).assignments.map((a) => a.role)).has('management')).toBe(true);
    // Every cable is in the table and on the order list, as fast as it is.
    const rows = cableTables(c, planNetwork(c)).flatMap((t) => t.rows);
    expect(rows.filter((r) => r.node === 4).every((r) => r.speed === '10G')).toBe(true);
    expect(rows.filter((r) => r.node === 1 && r.speed === '25G')).toHaveLength(2);
    expect(billOfMaterials(c, planNetwork(c), 'en').some((l) => /DAC cable SFP\+, 10 GbE/.test(l.item))).toBe(true); // prettier-ignore
  });

  it('is looked at by itself in the design check', () => {
    let c = withOwnPorts(design(), 3);
    c = withoutOwnRow(c, [3], 0);
    c = withOwnRow(c, [3], 0, { count: 1 });
    const hit = evaluate(c).findings.find((f) => f.ruleId === 'spof.single-nic');
    expect(hit?.detail).toContain('pve3');
  });
});

describe('servers with the same other ports', () => {
  it('stand together, and a change counts for each of them', () => {
    let c = withOwnPorts(design(), 4);
    c = withOwnRow(c, [4], 0, { speed: '10G' });
    c = withOwnPorts(c, 5, 4);
    expect(ownPortGroups(c).map((g) => g.nodes)).toEqual([[4, 5]]);
    c = withMoreOwnRow(c, [4, 5]);
    expect(ownPortGroups(c)).toMatchObject([{ nodes: [4, 5], nicGroups: [{}, {}, { count: 2, speed: '10G' }] }]); // prettier-ignore
    // Names are of one server and make no other kind of it.
    c.network.nodePorts!['5']!.nicGroups[0]!.names = ['ens1', 'ens2'];
    expect(ownPortGroups(c)).toHaveLength(1);
    // Another cable does.
    c = withPortCables(c, ['0.0', '0.1'], { kind: 'copper' }, 5);
    expect(ownPortGroups(c).map((g) => g.nodes)).toEqual([[4], [5]]);
  });

  it('do not take over the names of the one they are like', () => {
    let c = withOwnPorts(design(), 4);
    c.network.nodePorts!['4']!.nicGroups[0]!.names = ['eno1', 'eno2'];
    c = withOwnPorts(c, 5, 4);
    expect(namedNics(c, 5).some((n) => n.custom)).toBe(false);
  });
});

describe('what was said about single ports', () => {
  const said = () => {
    let c = withOwnPorts(design(), 2);
    const [a] = facesOf(c);
    c = { ...c, switchFaces: asDrawn(withDrawn(c.switchFaces, a!), a!) };
    const fast = planForNode(c, 2, planNetwork(c)).links.find((l) => l.kind === 'bond')!;
    c = withServerPortOn(c, 2, fast.members[0]!.ref, 1);
    return withPortCables(c, ['1.0'], { kind: 'multimode' }, 2);
  };
  const place = (c: ProjectConfig, key: string) => c.switchFaces!.faces['0']!.place![key];

  it('goes along when a row before it goes', () => {
    const c = said();
    const other = place(c, 'server-1/1.0');
    const next = withoutOwnRow(c, [2], 0);
    expect(valid(next)).toBe(true);
    expect(next.network.nodePorts!['2']!.cables).toEqual({ '0.0': { kind: 'multimode' } });
    expect(Object.keys(next.network.nodeSwitches!['2']!)).toEqual(['0.0']);
    expect(place(next, 'server-2/0.0')).toBe(place(c, 'server-2/1.0'));
    expect(place(next, 'server-2/1.0')).toBeUndefined();
    // Nothing of another server is touched.
    expect(place(next, 'server-1/1.0')).toBe(other);
  });

  it('goes for ports that the common ones do not have', () => {
    const c = withOwnRow(said(), [2], 0, { speed: '10G' });
    const next = withSharedPorts(c, 2);
    expect(next.network.nodePorts).toBeUndefined();
    // The first row has another speed now; the second one is the same.
    expect(place(next, 'server-2/0.0')).toBeUndefined();
    expect(place(next, 'server-2/1.0')).toBe(place(c, 'server-2/1.0'));
    expect(next.network.nodeSwitches).toEqual(c.network.nodeSwitches);
  });
});

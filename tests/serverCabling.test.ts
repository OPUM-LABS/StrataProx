// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { simulateFailure } from '../src/engine/failures.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { portGroups, portViews } from '../src/engine/perServer.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withPortOnAll, withServerPortOn } from '../src/engine/serverCabling.ts';
import { switchCabling, uplinksOf } from '../src/engine/switchFailure.ts';
import { allRows, switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { switchesWithoutRow } from '../src/model/noCable.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { renumberServers, movedLast, withoutGoneServers } from '../src/model/serverOrder.ts';
import { withoutSwitch, withSwitchCount } from '../src/model/switchEdit.ts';

/** A cable of one server that goes to another switch than those of the others (2026-12-29). */

const design = (edit: (c: ProjectConfig) => void = () => undefined): ProjectConfig => {
  const c = createDefaultProject().config;
  c.cluster.nodeCount = 3;
  c.network.switch.redundantSwitches = true;
  c.network.nicGroups = [
    { count: 2, speed: '1G' },
    { count: 2, speed: '10G' },
  ];
  edit(c);
  return c;
};
const cabling = (c: ProjectConfig, node?: number) =>
  switchCabling(c, node ? planForNode(c, node, planNetwork(c)) : planNetwork(c), node);
const bondOf = (c: ProjectConfig) => planNetwork(c).links.find((l) => l.kind === 'bond')!;
/** Its bond on the first switch only. */
const onOne = (c: ProjectConfig, node: number) =>
  withServerPortOn(c, node, bondOf(c).members[1]!.ref, 0);

describe('the switch of a port on one server', () => {
  it('is its own, and that of the others stays', () => {
    const c = design();
    const single = uplinksOf(planNetwork(c)).find((l) => l.members.length === 1)!;
    const { ref } = single.members[0]!;
    const was = cabling(c)[single.name]![0]!;
    const next = withServerPortOn(c, 2, ref, 1 - was);
    expect([1, 2, 3].map((n) => cabling(next, n)[single.name]![0])).toEqual([was, 1 - was, was]);
    // Every other cable of the server stays as well.
    const rest = (x: Record<string, number[]>) => Object.entries(x).filter(([name]) => name !== single.name); // prettier-ignore
    expect(rest(cabling(next, 2))).toEqual(rest(cabling(c, 2)));
    expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
    // Back again: no entry is left.
    expect(withServerPortOn(next, 2, ref, was)).toEqual(c);
    expect(withServerPortOn(next, 2, ref, null)).toEqual(c);
  });

  it('is the rule once all of them go there, and no other port moves', () => {
    const c = design();
    const single = uplinksOf(planNetwork(c)).find((l) => l.members.length === 1)!;
    const { ref } = single.members[0]!;
    const to = 1 - cabling(c)[single.name]![0]!;
    const one = withServerPortOn(c, 1, ref, to);
    for (const all of [
      withServerPortOn(withServerPortOn(one, 2, ref, to), 3, ref, to),
      withPortOnAll(one, 1, ref),
    ]) {
      expect(all.network.nodeSwitches).toBeUndefined();
      expect(cabling(all)).toEqual({ ...cabling(c), [single.name]: [to] });
    }
  });

  it('is in the port plan of the switches', () => {
    const c = design();
    const next = onOne(c, 1);
    const { ref } = bondOf(c).members[1]!;
    const at = (x: ProjectConfig) =>
      switchPortPlan(x, planNetwork(x)).switches.map((s) => allRows(s).filter((r) => r.key.endsWith(`/${ref}`)).map((r) => r.node)); // prettier-ignore
    expect(at(c)).toEqual([[], [1, 2, 3]]);
    expect(at(next)).toEqual([[1], [2, 3]]);
  });

  it('sets the servers apart in the documents and in the picture, not in the table of bridges', () => {
    const c = onOne(design(), 1);
    const plan = planNetwork(c);
    expect(portGroups(c, plan, true).map((g) => g.hosts)).toEqual(['pve1', 'pve2, pve3']);
    expect(portViews(c, plan, true).map((v) => v.hosts)).toEqual(['pve1', 'pve2, pve3']);
    expect(portViews(c, plan)).toHaveLength(1);
  });

  it('is a switch its lane reaches in the main drawing', () => {
    const c = design();
    const single = uplinksOf(planNetwork(c)).find((l) => l.members.length === 1)!;
    const lanes = (x: ProjectConfig) => buildTopology(x).edges.filter((e) => /^sw\d-/.test(e.id)).length; // prettier-ignore
    const to = 1 - cabling(c)[single.name]![0]!;
    expect(lanes(withServerPortOn(c, 1, single.members[0]!.ref, to))).toBe(lanes(c) + 1);
  });
});

describe('a server with all cables of a link on one switch', () => {
  it('is named by the check and by the failure of that switch', () => {
    const c = design();
    const next = onOne(c, 2);
    const link = bondOf(c).name;
    const found = (x: ProjectConfig) => evaluate(x).findings.find((f) => f.ruleId === 'spof.single-uplink'); // prettier-ignore
    expect(found(c)?.title ?? '').not.toContain('pve2');
    expect(found(next)?.title).toContain(`${link} on pve2`);
    const fails = (x: ProjectConfig, index: number) =>
      simulateFailure(x, planNetwork(x), { kind: 'switch', index }).effects.map((e) => e.text).join(' '); // prettier-ignore
    expect(fails(next, 0)).toContain(`pve2: ${link} is down, as all of its cables go there.`);
    expect(fails(next, 1)).not.toContain('pve2');
    expect(fails(c, 0)).not.toContain('pve2');
  });
});

describe('what belongs to a server, a switch or a row of ports', () => {
  it('follows the server, and goes with it', () => {
    const c = onOne(design(), 2);
    const entry = c.network.nodeSwitches!['2'];
    expect(renumberServers(c, movedLast(3, 2)).network.nodeSwitches).toEqual({ '3': entry });
    const less = structuredClone(onOne(design(), 3));
    less.cluster.nodeCount = 2;
    expect(Object.keys(withoutGoneServers(less).network.nodeSwitches ?? {})).toEqual([]);
  });

  it('goes with the switch', () => {
    const c = withSwitchCount(design(), 4);
    const next = withServerPortOn(c, 1, bondOf(c).members[1]!.ref, 3);
    expect(Object.values(next.network.nodeSwitches!['1']!)).toEqual(['3']);
    expect(withoutSwitch(next, 3).network.nodeSwitches).toBeUndefined();
  });

  it('keeps its port when a row before it goes', () => {
    const c = design((x) => {
      x.network.portSwitch = { '0.0': 'b', '1.0': '1' };
      x.network.nodeSwitches = { '1': { '0.1': '0', '1.1': '0' } };
    });
    expect(switchesWithoutRow(c, 0)).toEqual({ portSwitch: { '0.0': '1' }, nodeSwitches: { '1': { '0.1': '0' } } }); // prettier-ignore
  });
});

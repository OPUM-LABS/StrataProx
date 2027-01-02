// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { withBridgeOn } from '../src/engine/bridgePorts.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { networkMoves } from '../src/engine/changedDevices.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { addBridge, changeBridge } from '../src/engine/moreBridges.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { withOwnPorts } from '../src/engine/ownPorts.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { addServerNet, asVlan, seatName, seats } from '../src/engine/serverNets.ts';
import {
  createBond,
  portSets,
  setServerVlan,
  withLinks,
  withPortTo,
} from '../src/engine/serverPorts.ts';
import { routerLinks, switchCabling } from '../src/engine/switchFailure.ts';
import { allRows, switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

/** A bridge for the internet line on a port of its own, as a firewall VM needs it. */
const wan = (from: ProjectConfig = cleanConfig({})): { c: ProjectConfig; ref: string } => {
  const c = structuredClone(from);
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '2.5G' }];
  const ref = `${c.network.nicGroups.length - 1}.0`;
  const on = changeBridge(addBridge(c), 'vmbr1', { note: 'Internet' });
  return { c: withBridgeOn(on, portSets(on)[0]!, 'vmbr1', ref), ref };
};
const toRouter = (c: ProjectConfig, ref: string, to: 'router' | null = 'router') =>
  portSets(c).reduce((x, at) => withLinks(x, at, (v) => withPortTo(v, ref, to)), c);
const rows = (c: ProjectConfig, name: string) =>
  switchPortPlan(c, planNetwork(c))
    .switches.flatMap(allRows)
    .filter((r) => r.port === name);
const nameOf = (c: ProjectConfig, ref: string) => planNetwork(c).nics.find((n) => n.ref === ref)!.name; // prettier-ignore

describe('a port that goes to the internet router', () => {
  it('is on no switch, and back on one when that is chosen again', () => {
    const { c, ref } = wan();
    const name = nameOf(c, ref);
    expect(rows(c, name)).toHaveLength(3);
    const next = toRouter(c, ref);
    expect(ProjectConfigSchema.parse(next)).toEqual(next);
    expect(routerLinks(planNetwork(next)).map((l) => l.name)).toEqual([name]);
    expect(rows(next, name)).toEqual([]);
    expect(switchCabling(next, planNetwork(next))[name]).toBeUndefined();
    const back = toRouter(next, ref, null);
    expect(rows(back, name)).toHaveLength(3);
  });

  it('changes nothing in the files of the servers, nor any other cable', () => {
    const { c, ref } = wan();
    const next = toRouter(c, ref);
    const file = (x: ProjectConfig) =>
      allNodes(x).map((n) => renderInterfaces(x, planNetwork(x), n));
    expect(file(next)).toEqual(file(c));
    const others = (x: ProjectConfig) =>
      Object.entries(switchCabling(x, planNetwork(x))).filter(([k]) => k !== nameOf(c, ref));
    expect(others(next)).toEqual(others(c));
  });

  it('is only for a bridge beside the main one, and ends with it', () => {
    const { c, ref } = wan();
    const main = planNetwork(c).links.find((l) => l.name === planNetwork(c).bridges[0]!.port)!;
    expect(routerLinks(planNetwork(toRouter(c, main.members[0]!.ref)))).toEqual([]);
    const next = toRouter(c, ref);
    const off = withBridgeOn(next, portSets(next)[0]!, 'vmbr1', null);
    expect(routerLinks(planNetwork(off))).toEqual([]);
    // Its cable would leave the router without a word: such a bond is not made.
    const bond = withLinks(next, portSets(next)[0]!, (v) => createBond(v, [ref, '0.0']));
    expect(routerLinks(planNetwork(bond))).toHaveLength(1);
  });

  it('is no place for a network of the servers', () => {
    const { c, ref } = wan();
    const next = toRouter(c, ref);
    expect(seats(c).map(seatName)).toContain('vmbr1');
    expect(seats(next).map(seatName)).not.toContain('vmbr1');
    expect(asVlan(next, 'vmbr1.60')!.no).toBe('router');
    const r = setServerVlan(next, ref, 40, 'tagged');
    if ('no' in r) throw new Error(r.no);
    const wrong = withLinks(next, portSets(next)[0]!, () => r.layout);
    const hit = (x: ProjectConfig) => evaluate(x).findings.find((f) => f.ruleId === 'network.router-port'); // prettier-ignore
    expect(hit(wrong)?.severity).toBe('critical');
    expect(hit(next)).toBeUndefined();
  });

  it('has a cable on the order list, one for each server', () => {
    const { c, ref } = wan();
    const next = toRouter(c, ref);
    const count = (x: ProjectConfig, use: string) =>
      cableRuns(x, planNetwork(x)).filter((r) => r.use === use).reduce((n, r) => n + r.count, 0); // prettier-ignore
    expect(count(next, 'direct')).toBe(3);
    expect(count(next, 'server')).toBe(count(c, 'server') - 3);
    const list = JSON.stringify(billOfMaterials(next, planNetwork(next), 'en'));
    expect(list).toContain('server to internet router');
  });

  it('is in the documents and in the plan of a change', () => {
    const { c, ref } = wan();
    const next = toRouter(c, ref);
    const name = nameOf(c, ref);
    expect(exportMarkdown({ ...createDefaultProject(), config: next })).toContain('→ Internet router'); // prettier-ignore
    expect(networkMoves(c, next, MESSAGES.en)).toMatchObject([{ to: 'Internet router' }]);
    const change = { name: 'x', startedAt: '2026-12-30T10:00:00.000Z', before: c };
    const plan = buildChangePlan(next, change, 'en');
    // One step: the cable is pulled out here and goes there.
    const move = plan.change.find((s) => s.id === 'change.cables.move')!;
    expect(move.commands).toMatch(new RegExp(`# pve1 ${name}: from Switch .* to Internet router`));
  });

  it('is drawn from the router to the servers, in every sample and width', () => {
    const drawn = new Set<string>();
    for (const s of SAMPLES)
      for (const router of [undefined, 'router', 'firewall'] as const) {
        const { c, ref } = wan(s.build(new Date('2026-12-30T10:00:00Z')).config);
        if (router) c.network.router = { kind: router, place: 'vm', pair: false, guests: [] };
        const next = toRouter(c, ref);
        // There the new port is the one of the VMs, which has to stay on a switch.
        if (planNetwork(c).bridges[0]!.port === nameOf(c, ref)) continue;
        drawn.add(s.id);
        for (const width of [380, 760, 1200]) {
          const topo = buildTopology(next, planNetwork(next), 'en', { width });
          const what = `${s.id} ${router} ${width}`;
          const edge = topo.edges.find((e) => e.id.startsWith('internet-'));
          expect(edge, what).toBeDefined();
          const box = router === 'router' ? 'router' : 'internet';
          expect(edge!.joins![0], what).toBe(box);
          expect(
            topo.boxes.filter((b) => b.id === box),
            what,
          ).toHaveLength(1);
          expect(topo.edges.some((e) => /^sw\d/.test(e.id) && e.link === edge!.link), what).toBe(false); // prettier-ignore
        }
      }
    expect(drawn.size).toBeGreaterThan(4);
  });

  it('can be so on one server only', () => {
    const { c, ref } = wan();
    const own = withOwnPorts(c, 2);
    const at = portSets(own).find((p) => p.own)!;
    const next = withLinks(own, at, (v) => withPortTo(v, ref, 'router'));
    expect(rows(next, nameOf(c, ref)).map((r) => r.host)).toEqual(['pve1', 'pve3']);
    expect(addServerNet(next).network.serverNets).toHaveLength(1);
    expect(() => buildTopology(next, planNetwork(next))).not.toThrow();
  });
});

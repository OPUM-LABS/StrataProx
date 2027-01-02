// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { withBridgeOn } from '../src/engine/bridgePorts.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { cableTables, cableTablesCsv, cableTablesText } from '../src/engine/cableTable.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { addBridge, changeBridge } from '../src/engine/moreBridges.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { portLanes, pullEffects } from '../src/engine/portLanes.ts';
import { portCards } from '../src/engine/portPlan.ts';
import { roomLinks } from '../src/engine/roomLinks.ts';
import { bridgeWay, routedByAll, routedNetworks, wayOf } from '../src/engine/router.ts';
import { routerCablesOf } from '../src/engine/routerCables.ts';
import {
  createBond,
  portSets,
  bondProblem,
  withLinks,
  withPortTo,
} from '../src/engine/serverPorts.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { portUsage } from '../src/components/wizard/portUsage.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { nameableDevices } from '../src/model/naming.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

/** Round 14 (2026-12-30): the cable to the internet router was known in some places, not in all. */
const wan = (): { c: ProjectConfig; refs: string[] } => {
  const c = cleanConfig({});
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '2.5G' }];
  const refs = [`${c.network.nicGroups.length - 1}.0`];
  const on = changeBridge(addBridge(c), 'vmbr1', { note: 'Internet' });
  return { c: withBridgeOn(on, portSets(on)[0]!, 'vmbr1', refs[0]!), refs };
};
const each = (
  c: ProjectConfig,
  edit: (v: ProjectConfig) => ProjectConfig['network']['portLayout'],
) =>
  // prettier-ignore
  portSets(c).reduce((x, at) => withLinks(x, at, edit), c);
const toRouter = (c: ProjectConfig, ref: string) => each(c, (v) => withPortTo(v, ref, 'router'));
const cables = (c: ProjectConfig) => routerCablesOf(c, planNetwork(c)).map((x) => x.host);

describe('a cable straight to the internet router', () => {
  it('is on the list of the cables, for the step, the file and the document', () => {
    const { c, refs } = wan();
    const next = toRouter(c, refs[0]!);
    const t = MESSAGES.en.engine.checklist['prep.switches'];
    expect(cableTables(c, planNetwork(c)).some((x) => x.index < 0)).toBe(false);
    const tables = cableTables(next, planNetwork(next));
    expect(tables.at(-1)).toMatchObject({ index: -1, title: 'Internet router' });
    expect(tables.at(-1)!.rows.map((r) => r.host)).toEqual(['pve1', 'pve2', 'pve3']);
    expect(cableTablesText(tables, t.ports)).toMatch(/# Internet router: 3 ports[^#]*pve3 +nic\d/);
    expect(cableTablesCsv(tables, t.csvHeader, t.ports.native).match(/^Internet router/gm)).toHaveLength(3); // prettier-ignore
    expect(exportMarkdown({ ...createDefaultProject(), config: next })).toMatch(/Internet router: 3 ports/); // prettier-ignore
  });

  it('stays there: such a port is in no bond', () => {
    const { c } = wan();
    const own = c.network.nicGroups.push({ count: 1, speed: '2.5G' }) - 1;
    const refs = [`${own - 1}.0`, `${own}.0`];
    const problem = (x: ProjectConfig) => bondProblem(portCards(x, planNetwork(x)), refs);
    expect(problem(c)).toBeNull();
    const next = toRouter(c, refs[0]!);
    expect(problem(next)).toBe('router');
    expect(cables(each(next, (v) => createBond(v, refs)))).toHaveLength(3);
  });

  it('is missed when it is pulled', () => {
    const { c, refs } = wan();
    const out = new Set(refs);
    const effects = (x: ProjectConfig) => pullEffects(portLanes(x, planNetwork(x)), out);
    expect(effects(toRouter(c, refs[0]!))).toEqual(['noInternet']);
    expect(effects(c)).toEqual(['bridgeOffline']);
  });

  it('is routed by nobody else, whoever routes the other networks', () => {
    const { c, refs } = wan();
    const next = toRouter(c, refs[0]!);
    for (const kind of ['firewall', 'router', 'switch'] as const) {
      next.network.router = routedByAll(next, kind);
      const plan = planNetwork(next);
      expect(bridgeWay(next, 'vmbr1')).toBe('line');
      expect(wayOf(next, plan, 'bridge:vmbr1')).toBe('line');
      expect(routedNetworks(next, plan).map((n) => n.key)).not.toContain('bridge:vmbr1');
    }
    expect(bridgeWay({ ...c, network: { ...c.network, router: routedByAll(c, 'firewall') } }, 'vmbr1')).toBe('router'); // prettier-ignore
  });

  it('is not called unused', () => {
    const { c, refs } = wan();
    const next = toRouter(c, refs[0]!);
    const { name } = planNetwork(next).nics.find((n) => n.ref === refs[0])!;
    expect(portUsage(planNetwork(next), name, MESSAGES.en)).toBe('vmbr1, Internet router');
    expect(portUsage(planNetwork(c), name, MESSAGES.en)).toBe('vmbr1');
  });

  it('counts in the line between the rooms, and the router has one', () => {
    const { c, refs } = wan();
    const next = toRouter(c, refs[0]!);
    next.rooms.both = true;
    next.rooms.servers = { ...next.rooms.servers, '2': 'b' } as typeof next.rooms.servers;
    const direct = (x: ProjectConfig) => roomLinks(x, planNetwork(x))!.lines.filter((l) => l.use === 'direct'); // prettier-ignore
    const n = direct(next).reduce((s, l) => s + l.count, 0);
    const other = structuredClone(next);
    other.rooms.router = 'b';
    const m = direct(other).reduce((s, l) => s + l.count, 0);
    expect(n + m).toBe(3);
    expect(Math.min(n, m)).toBeGreaterThan(0);
    expect(nameableDevices(other).find((d) => d.key === 'router')).toMatchObject({ room: 'b' });
    expect(nameableDevices(c).some((d) => d.key === 'router')).toBe(false);
    const total = cableRuns(next, planNetwork(next)).filter((r) => r.use === 'direct');
    expect(total.reduce((s, r) => s + r.count, 0)).toBe(3);
  });

  it('is moved in one step, not plugged in before it is pulled out', () => {
    const { c, refs } = wan();
    const next = toRouter(c, refs[0]!);
    for (const [from, to, says] of [
      [c, next, /# pve1 nic\d: from Switch A[^\n]* to Internet router/],
      [next, c, /# pve1 nic\d: from Internet router to Switch A/],
    ] as const) {
      const plan = buildChangePlan(to, { name: 'x', startedAt: '2026-12-30', before: from });
      const cable = plan.change.filter((s) => s.id.startsWith('change.cables.'));
      expect(cable.map((s) => s.id)).toEqual(['change.cables.move']);
      expect(cable[0]!.commands).toMatch(says);
    }
  });

  it('is down with the router, and goes on when a switch or the firewall fails', () => {
    const { c, refs } = wan();
    const next = toRouter(c, refs[0]!);
    const down = (x: ProjectConfig, failure: NonNullable<Parameters<typeof buildTopology>[3]>['failure']) => // prettier-ignore
      buildTopology(x, planNetwork(x), 'en', { failure }).edges.filter((e) => e.id.startsWith('internet-') && e.failed).length; // prettier-ignore
    next.network.router = routedByAll(next, 'router');
    expect(down(next, { kind: 'router' })).toBe(1);
    expect(down(next, { kind: 'switch', index: 0 })).toBe(0);
    next.network.router = routedByAll(next, 'firewall');
    expect(down(next, { kind: 'router' })).toBe(0);
  });
});

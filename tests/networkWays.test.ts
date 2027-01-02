// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { deviceCables } from '../src/engine/cables.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { networkWays, wayNow, withNetworkWay, withWayKept } from '../src/engine/networkWays.ts';
import { answeredRouter, ROUTER_ANSWERS, routerAnswer, routerSpeed } from '../src/engine/router.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { portSets, withMoreServerPorts } from '../src/engine/serverPorts.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type NicSpeed, type ProjectConfig } from '../src/model/schema.ts';
import { withSwitchCount } from '../src/model/switchEdit.ts';

/** The start of the Networking page: what somebody has, and the ways to cable it. */

/** Three servers with Ceph and two switches, each with 24 ports of 1 GbE and so many of 10 GbE. */
function office(fast = 4, tenG = 4): ProjectConfig {
  const c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
  c.network.nicGroups = [
    { count: 2, speed: '1G' },
    { count: tenG, speed: '10G' },
  ];
  c.network.router = { kind: 'firewall', place: 'device', pair: false, guests: [], bothSwitches: true }; // prettier-ignore
  const groups = [
    { count: 24, speed: '1G' as const, name: '' },
    { count: fast, speed: '10G' as const, name: '' },
  ];
  if (fast) c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
  return c;
}
const byId = (c: ProjectConfig) => Object.fromEntries(networkWays(c).map((w) => [w.id, w]));

describe('the ways to cable the servers', () => {
  it('put the one that fits first, and say how many ports the others lack', () => {
    const c = office();
    const ways = networkWays(c);
    expect(ways.map((w) => [w.id, w.tone, w.now])).toEqual([
      // It works if the switches can act as one, and nobody has said that they can.
      ['direct', 'warn', false],
      ['few', 'warn', false],
      ['switched', 'no', true],
    ]);
    expect(ways[2]!.missing).toEqual([{ speed: '10G', count: 4 }]);
    // Chosen, nothing about the ports is left to say.
    const next = ways[0]!.config;
    expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
    expect(wayNow(next)).toBe('direct');
    const open = evaluate(next).findings.map((f) => f.ruleId);
    expect(open).not.toContain('network.switch-ports');
    expect(open).not.toContain('ceph.dedicated-network');
  });

  it('say what a switch would need while nobody has said its ports', () => {
    const { switched, direct } = byId(office(0));
    expect(switched!.ports.of).toBeNull();
    const fast = (w: typeof switched) => w!.needs.find((n) => n.speed === '10G')!.count;
    expect(fast(switched)).toBeGreaterThan(fast(direct));
  });

  it('are only those that are possible', () => {
    // Too many servers for a cable to each, or no storage that could use one.
    const many = office(0);
    many.cluster.nodeCount = 6;
    expect(byId(many).direct).toBeUndefined();
    const nas = office(0);
    nas.storage.primary = 'shared-file';
    expect(byId(nas).direct).toBeUndefined();
    const single = office(0);
    Object.assign(single.cluster, { deployment: 'standalone', nodeCount: 1 });
    single.storage.primary = 'local';
    // What there is to say about the firewall says nothing about the cables.
    expect(evaluate(single).findings.map((f) => f.ruleId)).toContain('spof.single-router');
    expect(networkWays(single).map((w) => [w.id, w.against])).toEqual([['switched', []]]);
    // With two fast ports the storage is where the VMs are anyway: the two would be the same.
    expect(byId(office(0, 2)).few).toBeUndefined();
  });

  it('leave ports of the storage empty for as few cables as possible, and stay chosen', () => {
    const c = withNetworkWay(office(0), 'few')!;
    const plan = planNetwork(c);
    const on = (role: string) => plan.assignments.find((a) => a.role === role)?.link;
    expect(on('cephPublic')).toBe(plan.bridges[0]!.port);
    expect(plan.links.filter((l) => l.purposes.includes('unused'))).not.toEqual([]);
    expect(wayNow(c)).toBe('few');
    const more = withWayKept(c, (x) => withMoreServerPorts(x, portSets(x)[0]!, '10G', 2));
    expect(more.network.nicGroups.map((g) => g.count)).toEqual([2, 6]);
    expect(wayNow(more)).toBe('few');
  });

  it('are none of them once somebody arranged the ports, and what was arranged is not lost', () => {
    const c = office(0);
    c.network.portLayout = [
      { ports: ['0.0'], roles: ['management', 'corosync'] },
      { ports: ['1.0'], roles: ['storage'], bridge: 'vmbr0' },
    ];
    expect(wayNow(c)).toBeNull();
    expect(networkWays(c).some((w) => w.now)).toBe(false);
    const kept = withWayKept(c, (x) => withMoreServerPorts(x, portSets(x)[0]!, '25G', 1));
    expect(kept.network.portLayout?.some((l) => l.roles.includes('storage'))).toBe(true);
  });

  it('work for every example, and the one in use is there', () => {
    for (const s of SAMPLES) {
      const { config } = s.build(new Date(0));
      for (const w of networkWays(config)) {
        expect(ProjectConfigSchema.safeParse(w.config).success, `${s.id} ${w.id}`).toBe(true);
        expect(wayNow(w.config), `${s.id} ${w.id}`).not.toBeNull();
      }
    }
  });
});

describe('the ports of a firewall', () => {
  const slowest = (c: ProjectConfig) =>
    switchFaces(c, planNetwork(c)).flatMap((f) => [...f.homeless, ...f.ports.filter((p) => p.slow)]); // prettier-ignore

  it('are what is free while nobody has said it, and as said from then on', () => {
    const c = withNetworkWay(office(), 'direct')!;
    expect(routerSpeed(c, planNetwork(c))).toBe('1G');
    expect(slowest(c)).toEqual([]);
    // With room for it, as fast as before.
    const roomy = withNetworkWay(office(8), 'direct')!;
    expect(routerSpeed(roomy, planNetwork(roomy))).toBe('10G');
    c.order = { cables: { router: { speed: '10G' } } };
    expect(routerSpeed(c, planNetwork(c))).toBe('10G');
  });

  it('are as fast as the port somebody put its cable into', () => {
    const c = withNetworkWay(office(8), 'direct')!;
    c.switchFaces!.faces['0']!.place = { router: 7 };
    expect(routerSpeed(c, planNetwork(c))).toBe('1G');
    expect(slowest(c)).toEqual([]);
  });

  it('count the same on the order list and at the switch, for a backup server too', () => {
    const c = office();
    const plan = planNetwork(c);
    const speeds = new Map<string, NicSpeed>(deviceCables(c, plan).map((d) => [d.device!, d.speed])); // prettier-ignore
    expect([speeds.get('router'), speeds.get('pbs')]).toEqual(['1G', '1G']);
    // Said to be faster, it is a finding: that is no guess any more.
    c.order = { cables: { pbs: { speed: '10G' } } };
    const homeless = switchFaces(c, plan).flatMap((f) => f.homeless.map((x) => x.key));
    expect(homeless.some((k) => k.startsWith('pbs/'))).toBe(true);
  });

  it('come with one answer about what leads to the internet', () => {
    let c = office(0);
    for (const a of ROUTER_ANSWERS) {
      const router = answeredRouter(c, a)!;
      c = { ...c, network: { ...c.network, router } };
      expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
      expect(routerAnswer(c)).toBe(a);
    }
    expect(answeredRouter(c, null)).toBeUndefined();
  });
});

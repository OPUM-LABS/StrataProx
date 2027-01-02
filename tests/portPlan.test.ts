// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { diffNetwork } from '../src/engine/networkChange.ts';
import { planNetwork, portLayoutProblems } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { networkCollisions, withoutNetwork } from '../src/engine/networks.ts';
import {
  corosyncAlone,
  explicitLayout,
  meshHasRoom,
  moveNetwork,
  movePort,
  pairMode,
  portCards,
  samePorts,
  type PortCard,
} from '../src/engine/portPlan.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import {
  ProjectConfigSchema,
  type PortLink,
  type ProjectConfig,
  type TrafficRole,
} from '../src/model/schema.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const sample = (id = 'zfs-3-node'): ProjectConfig =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(NOW).config);
const withLayout = (c: ProjectConfig, portLayout: PortLink[] | undefined): ProjectConfig => {
  const network = { ...c.network };
  if (portLayout) network.portLayout = portLayout;
  else delete network.portLayout;
  return { ...c, network };
};
const nameOf = (c: PortCard) => c.link?.name ?? 'mesh';
/** Which networks are on which ports, by the first port of each. */
const places = (c: ProjectConfig) =>
  Object.fromEntries(
    portCards(c).flatMap((x) =>
      x.networks.map((n) => [n.role, x.ports.map((p) => p.ref).join('+')]),
    ),
  );
const cardOf = (c: ProjectConfig, role: TrafficRole) =>
  portCards(c).find((x) => x.networks.some((n) => n.role === role))!;

describe('the picture of the ports', () => {
  it('shows every port once, and every network of the plan', () => {
    for (const s of SAMPLES) {
      const c = s.build(NOW).config;
      const plan = planNetwork(c);
      const cards = portCards(c, plan);
      expect(cards.flatMap((x) => x.ports.map((p) => p.ref)).sort(), s.id).toEqual(
        plan.nics.map((n) => n.ref).sort(),
      );
      const shown = new Set(cards.flatMap((x) => [...x.networks, ...x.along].map((n) => n.role)));
      for (const a of plan.assignments) expect(shown, `${s.id} ${a.role}`).toContain(a.role);
    }
  });

  it('names the traffic that goes along in another network, on that one’s ports', () => {
    const c = withoutNetwork(sample(), 'migration', 'management');
    expect(cardOf(c, 'management').along).toEqual([{ role: 'migration', with: 'management' }]);
    // Free ports are no bond: each stands for itself.
    for (const nic of ['nic4', 'nic5']) expect(portCards(c).find((x) => nameOf(x) === nic)!.networks).toEqual([]); // prettier-ignore
  });

  it('binds the network of a full mesh to its cables', () => {
    const mesh = portCards(sample('mesh-3-node')).at(-1)!;
    expect(mesh.link).toBeNull();
    expect(mesh.networks).toEqual([
      { role: 'cephPublic', movable: false },
      { role: 'cephCluster', movable: false, inside: 'cephPublic' },
      { role: 'migration', movable: true, inside: 'cephPublic' },
    ]);
  });
});

describe('moving a network', () => {
  it('takes only that one, for every network and place of every sample, and back again', () => {
    let tried = 0;
    for (const s of SAMPLES) {
      const c = s.build(NOW).config;
      delete c.network.portLayout;
      const before = places(c);
      for (const from of portCards(c))
        for (const { role, movable } of from.networks) {
          if (!movable) continue;
          for (const to of portCards(c)) {
            if (to === from || to.link === null) continue;
            const what = `${s.id}: ${role} to ${nameOf(to)}`;
            const next = withLayout(c, moveNetwork(c, role, to.ref));
            tried++;
            expect(ProjectConfigSchema.safeParse(next).success, what).toBe(true);
            const at = to.ports.map((p) => p.ref).join('+');
            // Without a port of its own, Ceph's inner network goes where the other one is.
            const inner =
              role === 'cephPublic' &&
              !planNetwork(c).assignments.some((a) => a.role === 'cephCluster');
            expect(places(next), what).toEqual({
              ...before,
              ...(inner ? { cephCluster: at } : {}),
              [role]: at,
            });
            expect(portLayoutProblems(next), what).toEqual([]);
            for (const n of allNodes(next)) {
              const text = renderInterfaces(next, planNetwork(next), n);
              const names = [...text.matchAll(/^iface (\S+)/gm)].map((m) => m[1]);
              expect(new Set(names).size, what).toBe(names.length);
            }
            // Ceph's inner network has no port of its own in some samples, so it stays apart.
            if (role !== 'cephCluster')
              expect(moveNetwork(next, role, from.ref), what).toBeUndefined();
          }
        }
    }
    expect(tried).toBeGreaterThan(40);
  });

  it('gives Ceph’s inner network a port of its own', () => {
    const c = sample('ceph-3-node');
    const free = portCards(c).find((x) => !x.networks.some((n) => n.role === 'cephPublic'))!;
    const next = withLayout(c, moveNetwork(c, 'cephCluster', free.ref));
    const plan = planNetwork(next);
    const at = plan.assignments.find((a) => a.role === 'cephCluster')!;
    expect(at.link).toBe(nameOf(free));
    expect(at.sharesAddressWith).toBeUndefined();
  });

  it('separates networks of switches without VLANs by their ports', () => {
    const c = sample();
    c.network.switch.vlan8021q = false;
    c.network.nicGroups = [{ speed: '10G', count: 3 }];
    const start = cardOf(c, 'management');
    expect(start.networks.length).toBeGreaterThan(1);
    const target = portCards(c).find((x) => x !== start)!;
    const next = withLayout(c, moveNetwork(c, 'migration', target.ref));
    expect(cardOf(next, 'migration').ref).toBe(target.ref);
  });

  it('can take the migration off the cables between the servers, and put it back', () => {
    const c = sample('mesh-3-node');
    const vm = cardOf(c, 'vm');
    const next = withLayout(c, moveNetwork(c, 'migration', vm.ref));
    expect(planNetwork(next).assignments.find((a) => a.role === 'migration')!.link).toBe(nameOf(vm)); // prettier-ignore
    expect(planNetwork(next).mesh).toEqual(planNetwork(c).mesh);
    const mesh = portCards(next).at(-1)!;
    expect(moveNetwork(next, 'migration', mesh.ref)).toBeUndefined();
  });

  it('collides like any other, and says so', () => {
    const c = sample();
    c.network.addressing.vlans.migration.id = null;
    const next = withLayout(c, moveNetwork(c, 'migration', cardOf(c, 'management').ref));
    expect(networkCollisions(next)).toEqual([
      { role: 'migration', with: 'management', vlan: null },
    ]);
  });
});

describe('moving a port', () => {
  it('leaves every network somewhere, for every port and place of every sample', () => {
    let tried = 0;
    for (const s of SAMPLES) {
      const c = s.build(NOW).config;
      const roles = Object.keys(places(c)).sort();
      for (const nic of planNetwork(c).nics)
        for (const to of [...portCards(c), null]) {
          const mesh = portCards(c).find((x) => x.link === null);
          if (to?.link === null || mesh?.ports.some((p) => p.ref === nic.ref)) continue;
          const what = `${s.id}: ${nic.name} to ${to ? nameOf(to) : 'its own'}`;
          const next = withLayout(c, movePort(c, nic.ref, to?.ref ?? null));
          tried++;
          expect(ProjectConfigSchema.safeParse(next).success, what).toBe(true);
          expect(Object.keys(places(next)).sort(), what).toEqual(roles);
          expect(
            portLayoutProblems(next).filter((p) => p.code !== 'mixedSpeeds'),
            what,
          ).toEqual([]);
          const at = portCards(next).find((x) => x.ports.some((p) => p.ref === nic.ref))!;
          if (to)
            expect(
              at.ports.map((p) => p.ref),
              what,
            ).toContain(to.ref);
          else expect(at.ports, what).toHaveLength(1);
        }
    }
    expect(tried).toBeGreaterThan(60);
  });

  it('takes the networks along when it was the only one', () => {
    const c = sample();
    const from = cardOf(c, 'corosync0');
    const to = cardOf(c, 'management');
    expect(from.ports).toHaveLength(1);
    const next = withLayout(c, movePort(c, from.ref, to.ref));
    const pair = cardOf(next, 'corosync0');
    expect(pair.ports).toHaveLength(2);
    expect(pair).toEqual(cardOf(next, 'management'));
  });

  it('splits a pair, and the network stays with the other port', () => {
    const c = sample();
    const [first, second] = cardOf(c, 'migration').ports;
    const next = withLayout(c, movePort(c, second!.ref, null));
    expect(cardOf(next, 'migration').ports.map((p) => p.ref)).toEqual([first!.ref]);
    expect(portCards(next).find((x) => x.ref === second!.ref)!.networks).toEqual([]);
    // Back together it is what StrataProx chose.
    expect(movePort(next, second!.ref, first!.ref)).toBeUndefined();
  });

  it('fills up the cables between the servers, and no more', () => {
    const c = sample('mesh-3-node');
    expect(meshHasRoom(c, planNetwork(c))).toBe(false);
    const cable = portCards(c).at(-1)!.ports[0]!;
    const next = withLayout(c, movePort(c, cable.ref, null));
    expect(portLayoutProblems(next)).toContainEqual({ code: 'meshPorts', expected: 2, got: 1 });
    expect(meshHasRoom(next, planNetwork(next))).toBe(true);
  });
});

describe('how a pair works', () => {
  it('follows the switches until someone chooses', () => {
    const c = sample();
    const pair = cardOf(c, 'migration');
    expect(pair.link!.bondMode).toBe('802.3ad');
    const next = withLayout(c, pairMode(c, pair.ref, 'active-backup'));
    expect(cardOf(next, 'migration').link!.bondMode).toBe('active-backup');
    expect(cardOf(next, 'vm').link!.bondMode).toBe('802.3ad');
    expect(pairMode(next, pair.ref, '802.3ad')).toBeUndefined();
  });
});

describe('Corosync beside busy networks', () => {
  const ids = (c: ProjectConfig) => evaluate(c).findings.map((f) => `${f.severity}:${f.ruleId}`);
  const RULE = 'corosync.no-dedicated-link';

  it('is reported once both links share their ports, and solved by StrataProx’s own choice', () => {
    const c = sample();
    const one = withLayout(c, moveNetwork(c, 'migration', cardOf(c, 'corosync0').ref));
    // The other link still has a quiet port.
    expect(ids(one).join()).not.toContain(RULE);
    expect(corosyncAlone(planNetwork(one), 'nic0')).toBe(false);
    const both = withLayout(one, moveNetwork(one, 'corosync1', cardOf(one, 'vm').ref));
    expect(ids(both)).toContain(`warning:${RULE}`);
    const f = evaluate(both).findings.find((x) => x.ruleId === RULE)!;
    expect(f.detail).toContain('Migration');
    expect(f.field).toBe('network.portLayout');
    const project = { ...createDefaultProject(NOW), config: both };
    expect(fixesFor(project, f, 'en').map((x) => x.id)).toContain('autoPorts');
  });

  it('is not said of what StrataProx arranges itself', () => {
    for (const s of SAMPLES) {
      const c = s.build(NOW).config;
      expect(ids(c).join(), s.id).not.toContain(RULE);
      expect(ids(withLayout(c, explicitLayout(c))).join(), s.id).not.toContain(RULE);
    }
  });
});

describe('an assignment from before', () => {
  /** As the manual assignment kept it: one role for all storage traffic. */
  const old = (): ProjectConfig => {
    const c = sample('nas-3-node');
    const plan = planNetwork(c);
    return withLayout(
      c,
      plan.links.map((l) => ({
        ports: l.members.map((m) => m.ref),
        roles: l.purposes.flatMap((p) =>
          p === 'unused' || p === 'bridge' || p === 'server' ? [] : [p],
        ),
      })),
    );
  };

  it('means what it meant', () => {
    const c = old();
    expect(places(c)).toEqual(places(sample('nas-3-node')));
    expect(samePorts(c, c.network.portLayout, explicitLayout(c))).toBe(true);
  });

  it('moves one storage network without the others', () => {
    const c = old();
    const vm = cardOf(c, 'vm');
    const next = withLayout(c, moveNetwork(c, 'migration', vm.ref));
    expect(cardOf(next, 'migration').ref).toBe(vm.ref);
    expect(cardOf(next, 'storage').ref).toBe(cardOf(c, 'storage').ref);
  });
});

describe('on a cluster that runs', () => {
  it('only another plan is a change, not another way to write it', () => {
    const before = sample();
    const areas = (after: ProjectConfig) => diffNetwork(before, after).changes.map((c) => c.change);
    expect(areas(withLayout(before, explicitLayout(before)))).toEqual([]);
    const moved = withLayout(before, moveNetwork(before, 'migration', cardOf(before, 'vm').ref));
    expect(areas(moved)).toEqual([{ area: 'ports' }]);
  });
});

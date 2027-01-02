// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { addBridge, changeBridge, moveBridge } from '../src/engine/moreBridges.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { withPlacesKept } from '../src/engine/placesKept.ts';
import { withCablesOn, withLinkAt, withWaysKept } from '../src/engine/plugIn.ts';
import { misfitOf } from '../src/engine/plugs.ts';
import { withFastStorage } from '../src/engine/portPlan.ts';
import { portVlans } from '../src/engine/portVlans.ts';
import { roomLinks } from '../src/engine/roomLinks.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withPortOnAll, withServerPortOn } from '../src/engine/serverCabling.ts';
import { switchCabling, uplinksOf } from '../src/engine/switchFailure.ts';
import { withSwitchCopy } from '../src/engine/switchCopy.ts';
import {
  asDrawn,
  switchFaces,
  withDrawn,
  withItems,
  withoutItems,
  withPortCount,
} from '../src/engine/switchFaces.ts';
import { reachedFrom, runsBetween } from '../src/engine/switchNet.ts';
import { withStack } from '../src/engine/vmStack.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectConfigSchema, type ProjectConfig, type SwitchId } from '../src/model/schema.ts';
import { withSecondRoom } from '../src/model/roomEdit.ts';
import {
  withAbility,
  withMaintenance,
  withOneMore,
  withSwitchCount,
  withSwitchRoom,
} from '../src/model/switchEdit.ts';
import { networkSwitches } from '../src/model/switches.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

/** What four testers and a stress run found in Networking on 2026-12-29, each as it must not come back. */

const design = (edit: (c: ProjectConfig) => void = () => undefined): ProjectConfig => {
  const c = createDefaultProject().config;
  c.cluster.nodeCount = 3;
  c.network.nicGroups = [
    { count: 2, speed: '1G' },
    { count: 2, speed: '10G' },
  ];
  edit(c);
  return c;
};
const facesOf = (c: ProjectConfig) => switchFaces(c, planNetwork(c), {}, 'en', true);
const face = (c: ProjectConfig, id: SwitchId) => facesOf(c).find((f) => f.id === id)!;
const hit = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id);
const portOf = (c: ProjectConfig, id: SwitchId, key: string) =>
  face(c, id).ports.find((p) => p.cable?.key === key)?.number;
const vlansOn = (c: ProjectConfig, id: SwitchId, key: string) =>
  portVlans(c, planNetwork(c), facesOf(c)).get(id)!.get(key);
const ring0 = (c: ProjectConfig) =>
  planNetwork(c).links.find((l) => l.purposes.includes('corosync'))!.members[0]!.ref;
/** Switch D hangs behind Switch B, and one server has its first Corosync link there. */
const chain = () => {
  let c = withSwitchCount(design(), 4);
  const [d, b] = [face(c, '3'), face(c, '1')];
  c = { ...c, switchFaces: withLinkAt(withDrawn(c.switchFaces, d), d, d.ports[7]!, b) };
  return withServerPortOn(c, 1, ring0(c), 3);
};

describe('networks over several switches', () => {
  it('run on every cable on the way, also where the switch between has nothing in them', () => {
    const pairs = [
      [0, 1],
      [1, 3],
    ] as const;
    expect(runsBetween(pairs, [0, 1], new Set([0, 3]))).toBe(true);
    expect(runsBetween(pairs, [1, 3], new Set([0, 1]))).toBe(false);
    expect([...reachedFrom(pairs, 3)].sort()).toEqual([0, 1, 3]);
    const c = chain();
    const far = c.switchFaces!.own!;
    expect(vlansOn(c, '3', 'server-1/0.0')).toEqual({ untagged: 20, tagged: [] });
    for (const o of far) expect(vlansOn(c, o.on, o.id)?.tagged).toContain(20);
    expect(vlansOn(c, '0', 'peer/1')?.tagged).toContain(20);
    expect(hit(c, 'network.switches-apart')).toBeUndefined();
  });

  it('are gone for a server behind a switch that fails', () => {
    const c = chain();
    const sim = simulateFailure(c, planNetwork(c), { kind: 'switch', index: 1 });
    const texts = sim.effects.map((e) => e.text).join(' ');
    expect(texts).toMatch(/Corosync: .* no longer reaches the other servers/);
    expect(texts).not.toMatch(/Corosync keeps quorum/);
    expect(sim.verdict).toBe('outage');
    expect(sim.lost.cutOff).toContainEqual({ node: 1, why: 'quorum' });
  });

  it('need a cable where switches act as one no longer: it stays, or it is said', () => {
    const c = design();
    const bare = withAbility(c, 0, { with: null });
    expect(hit(c, 'network.switches-apart')).toBeUndefined();
    expect(hit(bare, 'network.switches-apart')).toMatchObject({ severity: 'warning' });
    const kept = withWaysKept(c, bare);
    expect(hit(kept, 'network.switches-apart')).toBeUndefined();
    const runs = (x: ProjectConfig) =>
      cableRuns(x, planNetwork(x)).flatMap((r) => (r.use === 'peer' || r.use === 'link' ? [[r.use, r.count, r.speed]] : [])); // prettier-ignore
    expect(runs(c)).toEqual([['peer', 2, '10G']]);
    expect(runs(kept)).toEqual([['link', 1, '10G']]);
    // Acting as one again they have their own cables, and the plain one goes.
    expect(runs(withWaysKept(kept, withAbility(kept, 0, { with: 1 })))).toEqual([['peer', 2, '10G']]); // prettier-ignore
  });

  it('do not reach a switch that has only a device of the user', () => {
    const c = withSwitchCount(design(), 4);
    const d = face(c, '3');
    const next = { ...c, switchFaces: withItems(withDrawn(c.switchFaces, d), d, [d.ports[0]!]) };
    expect(hit(next, 'network.switch-alone')).toBeUndefined();
    expect(hit(next, 'network.switches-apart')?.title).toMatch(/Switch|D/);
  });

  it('have two names where only one switch knows VLANs', () => {
    const c = design();
    expect(hit(c, 'network.vlan-mixed')).toBeUndefined();
    expect(hit(withAbility(c, 0, { vlan: false }), 'network.vlan-mixed')?.severity).toBe(
      'critical',
    );
  });
});

describe('networks that are one without looking like it', () => {
  it('several without a number, on ports of their own', () => {
    const c = design((x) => {
      x.network.addressing.vlans.management.id = null;
      x.network.addressing.vlans.corosync0.id = null;
    });
    expect(hit(c, 'network.no-number')?.title).toBe('2 networks are one on the switch');
    // What was read says nothing about the VLAN the switch gives a port.
    c.meta.running = true;
    expect(hit(c, 'network.no-number')).toBeUndefined();
  });

  it('Corosync in the VLAN of the VMs', () => {
    const c = design((x) => {
      x.network.stack = 'sdn';
      x.network.addressing.vlans.corosync0.id = x.network.sdn.vnets[0]!.tag;
    });
    expect(hit(c, 'sdn.overlap')?.detail).toMatch(/corosync/i);
  });

  it('a further bridge on the port of the cluster, and one with the subnet of the servers', () => {
    const c = addBridge(design());
    const name = c.network.bridges![0]!.name;
    expect(hit(moveBridge(c, name, '0.0'), 'network.bridge-port')?.severity).toBe('warning');
    const { subnet } = c.network.addressing.vlans.management;
    const twice = hit(changeBridge(c, name, { subnet }), 'network.subnets');
    expect(twice?.severity).toBe('critical');
    expect(twice?.detail).toContain('two addresses in one network');
  });

  it('remote maintenance in the VLAN of another network', () => {
    const c = withMaintenance(design(), 0);
    c.network.oob.vlan = 99;
    expect(hit(c, 'network.oob-vlan')).toBeUndefined();
    c.network.oob.vlan = c.network.addressing.vlans.storage.id;
    c.network.oob.vlan = c.network.addressing.vlans.migration.id;
    expect(hit(c, 'network.oob-vlan')?.severity).toBe('warning');
  });

  it('a VNet with the name of a bridge or a port', () => {
    const c = design((x) => void (x.network.stack = 'sdn'));
    c.network.sdn.vnets[0]!.id = 'vmbr0';
    expect(hit(c, 'sdn.config')?.detail).toContain('vmbr0 is already the name');
  });
});

describe('plugs', () => {
  it('for 40 and 100 GbE are twice as wide as SFP', () => {
    const slot = (speed: '10G' | '25G' | '100G') => ({ plug: 'sfp' as const, speed });
    expect(misfitOf({ plug: 'sfp', speed: '25G' }, slot('100G'))).toBe('no');
    expect(misfitOf({ plug: 'sfp', speed: '100G' }, slot('25G'))).toBe('no');
    expect(misfitOf({ plug: 'sfp', speed: '25G' }, slot('10G'))).toBeNull();
    // A module for fibre has one speed; the one of a device is bought for its port.
    const fibre = { plug: 'sfp' as const, speed: '25G' as const, kind: 'multimode' as const };
    expect(misfitOf({ ...fibre, of: 'server' }, slot('10G'))).toBe('optics');
    expect(misfitOf({ ...fibre, of: 'device' }, slot('10G'))).toBeNull();
  });

  it('of a cable between two switches fit both ends, and it is one cable', () => {
    const c = chain();
    const link = cableRuns(c, planNetwork(c)).find((r) => r.use === 'link')!;
    // Switch D has 1 GbE only: RJ45 at both ends, and no word about faster ports.
    expect([link.count, link.speed, link.cable.kind]).toEqual([1, '1G', 'copper']);
    expect(hit(c, 'network.slow-switch-ports')).toBeUndefined();
    expect(hit(c, 'network.plug-fits')).toBeUndefined();
  });

  it('of devices somebody plugged in are on the order list', () => {
    const c = design();
    const a = face(c, '0');
    const free = a.ports.filter((p) => !p.cable).slice(0, 2);
    const next = { ...c, switchFaces: withItems(withDrawn(c.switchFaces, a), a, free) };
    expect(cableRuns(next, planNetwork(next)).filter((r) => r.use === 'own').reduce((n, r) => n + r.count, 0)).toBe(2); // prettier-ignore
    const line = billOfMaterials(next, planNetwork(next), 'en').some((l) => /other devices you plugged in/.test(l.reason)); // prettier-ignore
    expect(line).toBe(true);
  });
});

describe('two rooms', () => {
  it('count when only a switch stands in the second one', () => {
    const c = withSwitchRoom(withSecondRoom(design()), 1, 'b');
    const runs = cableRuns(c, planNetwork(c));
    expect(runs.filter((r) => r.use === 'peer' || (r.use === 'server' && r.speed === '10G')).map((r) => r.cable.kind).toSorted()).toEqual(['dac', 'multimode', 'multimode']); // prettier-ignore
    expect(roomLinks(c, planNetwork(c))!.lines.length).toBeGreaterThan(0);
    const one = design();
    expect(cableRuns(one, planNetwork(one)).some((r) => r.cable.kind === 'multimode')).toBe(false);
    expect(roomLinks(one, planNetwork(one))).toBeNull();
  });
});

describe('cables that nobody moved stay', () => {
  const ownPorts = (
    c: ProjectConfig,
    node: number,
    nicGroups: ProjectConfig['network']['nicGroups'],
  ) => {
    // prettier-ignore
    c.network.nodePorts = { ...c.network.nodePorts, [String(node)]: { nicGroups } };
    return c;
  };
  const cabling = (c: ProjectConfig, node: number) => {
    const plan = planForNode(c, node, planNetwork(c));
    const at = switchCabling(c, plan, node);
    return Object.fromEntries(uplinksOf(plan).flatMap((l) => l.members.map((m, i) => [m.ref, at[l.name]![i]]))); // prettier-ignore
  };

  it('on servers with ports of their own, whatever moves', () => {
    const c = ownPorts(design(), 2, [
      { count: 3, speed: '1G' },
      { count: 1, speed: '10G' },
      { count: 1, speed: '2.5G' },
    ]);
    for (const node of [1, 2, 3])
      for (const ref of Object.keys(cabling(c, node)))
        for (const to of [0, 1]) {
          for (const next of [
            withServerPortOn(c, node, ref, to),
            withPortOnAll(withServerPortOn(c, node, ref, to), node, ref),
          ]) {
            // prettier-ignore
            expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
            expect(cabling(next, node)[ref]).toBe(to);
            for (const n of [1, 2, 3])
              for (const [r, was] of Object.entries(cabling(c, n)))
                if (r !== ref) expect([n, r, cabling(next, n)[r]]).toEqual([n, r, was]);
          }
        }
  });

  it('when a row of server ports goes', () => {
    const store = createProjectStore();
    const { getState: s } = store;
    s().changeHardware((x) => ({ ...x, network: { ...x.network, nicGroups: design().network.nicGroups } })); // prettier-ignore
    const c = s().config;
    const a = face(c, '0');
    s().setSwitchFaces(asDrawn(withDrawn(c.switchFaces, a), a));
    const was = portOf(s().config, '0', 'server-1/1.0');
    expect(was).toBeGreaterThan(8);
    s().removeNicGroup(0);
    expect(portOf(s().config, '0', 'server-1/0.0')).toBe(was);
    expect(hit(s().config, 'network.plug-fits')).toBeUndefined();
  });

  it('when they came later and something else is taken away', () => {
    let c = design();
    const a = face(c, '0');
    const free = a.ports.find((p) => !p.cable)!;
    c = { ...c, switchFaces: withItems(withDrawn(c.switchFaces, a), a, [free]) };
    const item = c.switchFaces!.own![0]!.id;
    c = withPlacesKept({ ...c, cluster: { ...c.cluster, nodeCount: 5 } });
    const at = (x: ProjectConfig) => Object.fromEntries(face(x, '0').ports.flatMap((p) => (p.cable && p.cable.key !== item ? [[p.cable.key, p.number]] : []))); // prettier-ignore
    const next = { ...c, switchFaces: withoutItems(c.switchFaces!, [item]) };
    expect(at(next)).toEqual(at(c));
    // Where nobody arranged anything, nothing is written down.
    const plain = design();
    expect(withPlacesKept(plain)).toBe(plain);
  });

  it('and one that comes back does not take the port another one has got', () => {
    const c = design((x) => {
      x.switchFaces = { faces: { '0': { groups: [{ count: 30, speed: '10G', name: '' }], place: { 'server-1/0.0': 1, 'server-9/0.0': 1, 'server-8/0.0': 25 } } } }; // prettier-ignore
    });
    const { place } = withPlacesKept(c).switchFaces!.faces['0']!;
    expect(place!['server-1/0.0']).toBe(1);
    expect(place).not.toHaveProperty(['server-9/0.0']);
    // Its port is still free: there it goes when the server is planned again.
    expect(place!['server-8/0.0']).toBe(25);
  });

  it('when a switch comes while the second one is not there', () => {
    let c = design((x) => void (x.network.switch.redundantSwitches = false));
    c.network.switch.third = true;
    expect(networkSwitches(c)).toEqual([0, 2]);
    expect(networkSwitches(withOneMore(c))).toEqual([0, 2, 3]);
    c = withServerPortOn(c, 1, ring0(c), 2);
    expect(cabling(withSwitchCopy(c, face(c, '0')), 2)).toEqual(cabling(c, 2));
  });
});

describe('more ports at the end of a switch', () => {
  it('are like the last one', () => {
    const c = design();
    const a = face(c, '0');
    const faces = withDrawn(c.switchFaces, a);
    faces.faces['0'] = { ...faces.faces['0']!, speeds: { [a.ports.length]: '25G' } };
    const drawn = { ...c, switchFaces: faces };
    const next = { ...c, switchFaces: withPortCount(faces, face(drawn, '0'), a.ports.length + 4) };
    expect(face(next, '0').ports.slice(-5).map((p) => p.speed)).toEqual(Array(5).fill('25G')); // prettier-ignore
  });
});

describe('the networks of the VMs', () => {
  it('go along from SDN to bridges and back', () => {
    const c = design((x) => void (x.network.stack = 'sdn'));
    const [first] = c.network.sdn.vnets;
    c.network.addressing.vlans.vm.id = first!.tag;
    c.network.sdn.vnets.push({ id: 'phones', alias: 'Phones', tag: 110, subnet: '192.0.2.0/24', gateway: '', snat: false }); // prettier-ignore
    const linux = withStack(c, 'linux');
    expect(linux.network.guestVlans).toEqual([{ vlan: 110, name: 'Phones', subnet: '192.0.2.0/24' }]); // prettier-ignore
    linux.network.guestVlans!.push({ vlan: 200, name: 'Lab', subnet: '' });
    const back = withStack(linux, 'sdn');
    expect(back.network.sdn.vnets.map((v) => [v.id, v.tag])).toEqual([[first!.id, first!.tag], ['phones', 110], ['vnet200', 200]]); // prettier-ignore
    expect(ProjectConfigSchema.safeParse(back).success).toBe(true);
  });
});

describe('the ports of the servers', () => {
  it('give the storage the fast ones when that is asked for', () => {
    const c = design((x) => {
      delete x.network.storageFirst;
      x.storage.primary = 'ceph';
      x.network.nicGroups = [
        { count: 2, speed: '1G' },
        { count: 2, speed: '25G' },
        { count: 2, speed: '100G' },
      ];
    });
    expect(hit(c, 'network.storage-behind')).toMatchObject({ severity: 'info' });
    const next = withFastStorage(c)!;
    const speed = (role: string) => {
      const plan = planNetwork(next);
      const at = plan.assignments.find((a) => a.role === role)?.link;
      return plan.links.find((l) => l.name === at)?.members[0]!.speed;
    };
    expect([speed('cephPublic'), speed('vm')]).toEqual(['100G', '25G']);
    expect(hit(next, 'network.storage-behind')).toBeUndefined();
    expect(hit(next, 'network.port-layout')).toBeUndefined();
  });
});

describe('a cable that goes to another switch', () => {
  it('goes there in a mesh as well, where a server has ports of its own', () => {
    const c = design((x) => {
      x.storage.primary = 'ceph';
      x.storage.meshMode = 'frr-openfabric';
      x.network.nodePorts = { '3': { nicGroups: [{ count: 2, speed: '100G' }, { count: 3, speed: '2.5G' }, { count: 3, speed: '1G' }] } }; // prettier-ignore
    });
    const from = face(c, '0');
    for (const cable of from.cables.filter((x) => x.of === 'server')) {
      const next = withCablesOn(c, { from: '0', keys: [cable.key], to: '1' });
      expect(face(next, '1').cables.some((x) => x.key === cable.key)).toBe(true);
    }
  });
});

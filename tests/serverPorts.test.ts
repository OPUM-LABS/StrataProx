// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cableTables } from '../src/engine/cableTable.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { withOwnPorts } from '../src/engine/ownPorts.ts';
import { portCards } from '../src/engine/portPlan.ts';
import { changedVlans, freePortKey, linkKey, portVlans, withPortVlans } from '../src/engine/portVlans.ts'; // prettier-ignore
import {
  bondModeFor,
  bondProblem,
  createBond,
  portSets,
  serverVlans,
  setServerVlan,
  splitBond,
  withLinks,
  withoutDefaultVlan,
  withoutServerPorts,
  withServerPortCount,
  withServerPorts,
  type VlanKey,
} from '../src/engine/serverPorts.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { isWork } from '../src/lib/inUse.ts';
import { configForNode, namedNics } from '../src/model/nicNames.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { withPortVlansMoved } from '../src/model/vlanColors.ts';

const ceph = () => structuredClone(SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date(0))).config; // prettier-ignore
const all = (c: ProjectConfig) => portSets(c)[0]!;
const links = (c: ProjectConfig) => planNetwork(c).links.map((l) => `${l.name}:${l.members.map((m) => m.name).join('+')}`).sort(); // prettier-ignore
const ref = (c: ProjectConfig, name: string) => planNetwork(c).nics.find((n) => n.name === name)!.ref; // prettier-ignore
/** `nic1` → `-|21`: untagged, then the tagged ones, as the switch has to let them through. */
const vlans = (c: ProjectConfig, port: string) => {
  const r = cableTables(c, planNetwork(c)).flatMap((t) => t.rows).find((x) => x.host === 'pve1' && x.port === port)!; // prettier-ignore
  return `${r.untagged ?? ''}|${r.tagged.join()}`;
};
const set = (c: ProjectConfig, port: string, vlan: VlanKey, as: 'untagged' | 'tagged' | null) => {
  const r = setServerVlan(c, ref(c, port), vlan, as);
  return 'no' in r ? r.no : withLinks(c, all(c), () => r.layout);
};
const put = (...a: Parameters<typeof set>) => set(...a) as ProjectConfig;
const isRight = (c: ProjectConfig) => expect(ProjectConfigSchema.safeParse(c).success).toBe(true);

describe('the ports of the servers', () => {
  it('are more or fewer, and what is said about the others stays', () => {
    const c = ceph();
    expect(c.network.nicGroups.map((g) => g.count)).toEqual([2, 4]);
    const more = withServerPortCount(c, all(c), 8);
    expect(namedNics(more).map((n) => n.speed)).toEqual([...Array(2).fill('1G'), ...Array(6).fill('25G')]); // prettier-ignore
    expect(withServerPortCount(more, all(c), 6)).toEqual(c);
    expect(withServerPortCount(c, all(c), 0)).toBe(c);
    expect(namedNics(withServerPortCount(c, all(c), 1))).toHaveLength(1);
  });
  it('one of them gets another speed: names, cables and switches go along', () => {
    const c = ceph();
    c.network.nicGroups[1]!.names = ['a', 'b', 'c', 'd'];
    c.network.nodeNicNames = { '2': [[], ['', '', 'x']] };
    c.network.cables = { '1.2': { kind: 'multimode' } };
    c.network.noCable = { '1': ['1.3'] };
    const next = withServerPorts(c, all(c), ['1.1'], { speed: '10G' });
    isRight(next);
    expect(next.network.nicGroups).toEqual([
      { count: 2, speed: '1G' },
      { count: 1, speed: '25G', names: ['a'] },
      { count: 1, speed: '10G', names: ['b'] },
      { count: 2, speed: '25G', names: ['c', 'd'] },
    ]);
    expect(next.network.cables).toEqual({ '3.0': { kind: 'multimode' } });
    expect(next.network.noCable).toEqual({ '1': ['3.1'] });
    expect(namedNics(next, 2).find((n) => n.name === 'x')!.defaultName).toBe('c');
    // And back again, all is as before.
    expect(withServerPorts(next, all(next), ['2.0'], { speed: '25G' })).toEqual(c);
  });
  it('a port that goes takes only itself along', () => {
    const c = ceph();
    c.network.nicGroups[1]!.names = ['a', 'b', 'c', 'd'];
    const next = withoutServerPorts(c, all(c), ['1.0']);
    expect(next.network.nicGroups[1]).toEqual({ count: 3, speed: '25G', names: ['b', 'c', 'd'] });
    expect(withoutServerPorts(c, all(c), c.network.nicGroups.flatMap((g, i) => Array.from({ length: g.count }, (_, k) => `${i}.${k}`)))).toBe(c); // prettier-ignore
  });
  it('many kinds in turn still fit', () => {
    let c = withServerPortCount(ceph(), all(ceph()), 16);
    const at = all(c);
    for (let i = 0; i < 16; i += 2) c = withServerPorts(c, at, [`${namedNics(c)[i]!.group}.${namedNics(c)[i]!.position}`], { speed: i % 4 ? '10G' : '100G' }); // prettier-ignore
    isRight(c);
    expect(namedNics(c)).toHaveLength(16);
  });
  it('one server differs: the others stay as they are', () => {
    const c = withOwnPorts(ceph(), 2);
    const [shared, own] = portSets(c);
    expect([shared!.nodes, own!.nodes]).toEqual([[1, 3], [2]]);
    const next = withServerPortCount(c, own!, 4);
    expect(next.network.nicGroups).toEqual(c.network.nicGroups);
    expect(namedNics(next, 2)).toHaveLength(4);
    const bond = withLinks(next, own!, (v) => createBond(v, ['0.0', '0.1']));
    expect(planNetwork(bond, 2).links.some((l) => l.members.map((m) => m.ref).join() === '0.0,0.1')).toBe(true); // prettier-ignore
    expect(links(bond)).toEqual(links(c));
  });
});

describe('a bond', () => {
  it('is made of ports that are chosen, with all that ran on them', () => {
    const c = ceph();
    const refs = [ref(c, 'nic0'), ref(c, 'nic1')];
    const next = withLinks(c, all(c), (v) => createBond(v, refs));
    isRight(next);
    expect(links(next).filter((l) => l.endsWith('nic0+nic1'))).toHaveLength(1);
    // Corosync link0 (20) was alone and untagged, management has no number, link1 is 21.
    expect(vlans(next, 'nic0')).toBe('native|20,21');
    expect(vlans(next, 'nic1')).toBe('native|20,21');
    // Split again: all of it stays on the first port.
    const apart = withLinks(next, all(c), (v) => splitBond(v, refs[0]!));
    expect(links(apart)).toEqual(links(c));
    expect(vlans(apart, 'nic0')).toBe('native|20,21');
    // Nothing runs on the other one: no cable goes into it.
    expect(planNetwork(apart).links.find((l) => l.name === 'nic1')!.purposes).toEqual(['unused']);
  });
  it('takes one port out of another bond: the networks stay there', () => {
    const c = ceph();
    const next = withLinks(c, all(c), (v) => createBond(v, [ref(c, 'nic1'), ref(c, 'nic5')]));
    expect(vlans(next, 'nic4')).toBe(vlans(c, 'nic4'));
    expect(vlans(next, 'nic5')).toBe('native|21');
  });
  it('says why there is none, and how it would work', () => {
    const c = ceph();
    const plan = planNetwork(c);
    const cards = portCards(c, plan);
    const nics = (...names: string[]) => plan.nics.filter((n) => names.includes(n.name));
    const why = (...names: string[]) => bondProblem(cards, nics(...names).map((n) => n.ref)); // prettier-ignore
    expect([why('nic0'), why('nic2', 'nic3'), why('nic0', 'nic1')]).toEqual(['one', 'already', null]); // prettier-ignore
    expect(bondModeFor(c, nics('nic0', 'nic1'))).toEqual({ mode: '802.3ad', because: null });
    expect(bondModeFor(c, nics('nic1', 'nic2'))).toEqual({ mode: 'active-backup', because: 'speeds' }); // prettier-ignore
    c.network.switch.lacp8023ad = false;
    expect(bondModeFor(c, nics('nic0', 'nic1')).because).toBe('switches');
  });
});

describe('the VLANs of a port of the servers', () => {
  it('a network of the servers moves to the port it is ticked on', () => {
    const c = ceph();
    expect([vlans(c, 'nic0'), vlans(c, 'nic4')]).toEqual(['20|', '|30,40']);
    const next = put(c, 'nic0', 40, 'tagged');
    isRight(next);
    // Nothing else changes its tag.
    expect([vlans(next, 'nic0'), vlans(next, 'nic4'), vlans(next, 'nic5')]).toEqual(['20|40', '|30', '|30']); // prettier-ignore
    // And back: nothing of it is left.
    expect(put(next, 'nic4', 40, 'tagged')).toEqual(c);
  });
  it('cannot be taken off, as it would run nowhere', () => {
    const c = ceph();
    expect(set(c, 'nic4', 30, null)).toBe('network');
    expect(set(c, 'nic2', 100, null)).toBe('vms');
    expect(set(c, 'nic2', 100, 'untagged')).toBe('vmsTagged');
  });
  it('one of them is the default, or none', () => {
    const c = ceph();
    const next = put(c, 'nic4', 30, 'untagged');
    expect(vlans(next, 'nic4')).toBe('30|40');
    // On the server it has no tag either.
    expect(planNetwork(next).assignments.find((a) => a.role === 'cephPublic')).toMatchObject({ iface: 'bond1', vlan: null }); // prettier-ignore
    const other = put(next, 'nic4', 40, 'untagged');
    expect(vlans(other, 'nic4')).toBe('40|30');
    const none = withoutDefaultVlan(other, ref(c, 'nic4')) as { layout: undefined };
    expect(withLinks(other, all(c), () => none.layout)).toEqual(c);
    // Corosync alone on its port, now with a tag.
    const tagged = put(c, 'nic0', 20, 'tagged');
    expect(vlans(tagged, 'nic0')).toBe('|20');
    expect(planNetwork(tagged).assignments.find((a) => a.role === 'corosync0')!.iface).toBe('nic0.20'); // prettier-ignore
  });
  it('a network without a number stays untagged', () => {
    const c = ceph();
    expect(set(c, 'nic1', 21, 'untagged')).toBe('noNumber');
    expect(set(c, 'nic1', 'native', 'tagged')).toBe('noNumber');
    const moved = put(c, 'nic0', 'native', 'untagged');
    expect(vlans(moved, 'nic0')).toBe('native|20');
    expect(vlans(moved, 'nic1')).toBe('|21');
  });
  it('further ones are let through, on as many ports as somebody wants', () => {
    const c = ceph();
    const one = put(put(c, 'nic0', 300, 'tagged'), 'nic4', 300, 'tagged');
    expect([vlans(one, 'nic0'), vlans(one, 'nic4'), vlans(one, 'nic5')]).toEqual(['20|300', '|30,40,300', '|30,40,300']); // prettier-ignore
    expect(put(put(one, 'nic0', 300, null), 'nic4', 300, null)).toEqual(c);
    // It gets another number, or goes.
    expect(vlans(withPortVlansMoved(one, 300, 301), 'nic0')).toBe('20|301');
    expect(vlans(withPortVlansMoved(one, 300, null), 'nic0')).toBe('20|');
    const list = serverVlans(one, planNetwork(one), ref(c, 'nic0'), [30, 100]);
    expect(list.map((v) => [v.vlan, v.as, v.at])).toEqual([
      ...([[20, 'untagged', null], [30, null, 'bond1'], [100, null, null], [300, 'tagged', null]]), // prettier-ignore
    ]);
  });
  it('are the same after each server is planned by itself', () => {
    const c = put(ceph(), 'nic4', 30, 'untagged');
    expect(planNetwork(configForNode(c, 2), 2).links.map((l) => l.native)).toContain(30);
  });
});

describe('the VLANs of other cables and free ports', () => {
  const at = (c: ProjectConfig) => {
    const plan = planNetwork(c);
    const faces = switchFaces(c, plan, {}, 'en', true);
    return { faces, vlans: portVlans(c, plan, faces), needs: portVlans(c, plan, faces, true) };
  };
  it('a free port gets some, and the cables between the switches carry them where needed', () => {
    const c = ceph();
    const free = (i: number) => at(c).faces[i]!.ports.find((p) => !p.cable)!.number;
    const [a, b] = [freePortKey('0', free(0)), freePortKey('1', free(1))];
    const next = withPortVlans(c, [a, b], { untagged: 300, tagged: [301] });
    isRight(next);
    const { faces, vlans: v } = at(next);
    expect(v.get('0')!.get(a)).toEqual({ untagged: 300, tagged: [301] });
    const peer = faces[0]!.cables.find((x) => x.of === 'peer')!;
    expect(v.get('0')!.get(peer.key)!.tagged).toEqual(expect.arrayContaining([300, 301]));
    expect(withPortVlans(next, [a, b], null)).toEqual(c);
  });
  it('the network of what is plugged in is always there', () => {
    const c = ceph();
    const { needs } = at(c);
    const pbs = needs.get('0')!.get('pbs/1')!;
    expect(pbs).toEqual({ untagged: 'native', tagged: [] });
    expect(changedVlans(pbs, pbs, 30, 'untagged')).toEqual({ no: 'noNumber' });
    expect(changedVlans(pbs, pbs, 'native', null)).toEqual({ no: 'needed' });
    const more = changedVlans(pbs, pbs, 30, 'tagged') as { untagged: 'native'; tagged: number[] };
    expect(more).toEqual({ untagged: 'native', tagged: [30] });
    const next = withPortVlans(c, ['pbs/1', 'pbs/2'], more, pbs);
    expect(at(next).vlans.get('0')!.get('pbs/1')).toEqual(more);
    const row = cableTables(next, planNetwork(next))[0]!.rows.find((r) => r.key === 'pbs/1')!;
    expect(row.tagged).toEqual([30]);
    expect(withPortVlans(next, ['pbs/1', 'pbs/2'], pbs, pbs)).toEqual(c);
  });
  it('one default at a time: what was untagged goes tagged', () => {
    expect(changedVlans({ untagged: 10, tagged: [20] }, undefined, 20, 'untagged')).toEqual({ untagged: 20, tagged: [10] }); // prettier-ignore
    expect(changedVlans({ untagged: 10, tagged: [20] }, undefined, null, null)).toEqual({ untagged: null, tagged: [10, 20] }); // prettier-ignore
  });
  it('more go over the cables between two switches, on both ends', () => {
    const c = withPortVlans(ceph(), [linkKey('1', '0')], { untagged: null, tagged: [400] });
    const { faces, vlans: v } = at(c);
    for (const f of faces.slice(0, 2)) for (const x of f.cables.filter((k) => k.of === 'peer')) expect(v.get(f.id)!.get(x.key)!.tagged).toContain(400); // prettier-ignore
  });
});

describe('VLANs on a cluster that runs', () => {
  const steps = (edit: (c: ProjectConfig) => ProjectConfig) => {
    const before = ceph();
    before.meta.running = true;
    const after = edit(before);
    expect(isWork(before, after)).toBe(true);
    const { change } = buildChangePlan(after, { before } as never, 'en');
    return Object.fromEntries(change.map((s) => [s.id, s.commands ?? '']));
  };
  it('of the servers: the switches first, and what only changes its tag is neither new nor gone', () => {
    const moved = steps((c) => put(c, 'nic0', 40, 'tagged'));
    expect(Object.keys(moved)[0]).toBe('change.vlans.switch-add');
    expect(moved['change.vlans.switch-add']).toContain('nic0 to pve1: VLAN 40');
    expect(Object.keys(moved).at(-1)).toBe('change.vlans.switch-remove');
    for (const all of [
      steps((c) => put(c, 'nic4', 30, 'untagged')),
      steps((c) => put(c, 'nic0', 20, 'tagged')),
    ])
      expect(Object.keys(all).filter((id) => id.startsWith('change.vlans'))).toEqual([]);
  });
  it('of other cables and free ports: a step of their own, and nothing on the servers', () => {
    const all = steps(
      (c) =>
      withPortVlans(withPortVlans(c, ['pbs/1'], { untagged: 'native', tagged: [30] }), ['port/0/5'], { untagged: 300, tagged: [] }), // prettier-ignore
    );
    expect(Object.keys(all)).toEqual(expect.arrayContaining(['change.vlans.ports']));
    expect(Object.keys(all).some((id) => id.startsWith('change.net.'))).toBe(false);
    expect(all['change.vlans.ports']).toContain('Proxmox Backup Server');
    expect(all['change.vlans.ports']).toMatch(/port 5: untagged VLAN 300/);
  });
});

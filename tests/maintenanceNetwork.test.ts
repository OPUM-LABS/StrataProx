// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { withMaintenanceKept, withNetworkMoved } from '../src/engine/addressesKept.ts';
import {
  addressList,
  addressMissing,
  addressNetworks,
  deviceConflicts,
  planDevices,
  withDeviceAddresses,
  subnetProblems,
} from '../src/engine/addressPlan.ts';
import { withAnswer } from '../src/engine/confirm.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, roleIp } from '../src/engine/networkRenderer.ts';
import { withOwnMaintenanceNet } from '../src/engine/networks.ts';
import { networksUsed } from '../src/engine/networkUse.ts';
import { oobPlan, realPorts } from '../src/engine/oobPlan.ts';
import { withWaysKept } from '../src/engine/plugIn.ts';
import { portVlans } from '../src/engine/portVlans.ts';
import { routedNetworks } from '../src/engine/router.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { switchesApart } from '../src/engine/switchNet.ts';
import {
  inManagement,
  maintenanceNet,
  sharesAddressesOnly,
  withManagementNet,
} from '../src/model/maintenance.ts';
import { withoutSwitches } from '../src/model/switchEdit.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;
const PLACES = ['shared', 'separate'] as const;
const design = (id: string, placement: (typeof PLACES)[number]) => {
  const c = sample(id);
  c.network.oob = { ...c.network.oob, placement };
  return c;
};
const inside = (c: ProjectConfig) => withWaysKept(c, withManagementNet(c));
const hit = (c: ProjectConfig, id: string) => evaluate(c).findings.find((r) => r.ruleId === id);
const addressOf = (c: ProjectConfig, id: string) =>
  oobPlan(c).ports.find((p) => p.id === id)!.address;

describe('remote maintenance in the network of the management', () => {
  for (const { id } of SAMPLES)
    for (const placement of PLACES)
      it(`${id}, ${placement}: one network, and every address once`, () => {
        const c = inside(design(id, placement));
        const plan = planNetwork(c);
        const { management } = c.network.addressing.vlans;
        expect(ProjectConfigSchema.parse(c).network.oob.uses).toBe('management');
        expect(maintenanceNet(c)).toEqual({ id: management.id, subnet: management.subnet });
        const ports = oobPlan(c).ports.map((p) => p.address);
        expect(ports).not.toContain(null);
        const all = [...ports, ...allNodes(c).map((n) => roleIp(plan, 'management', n)), c.network.addressing.gateway]; // prettier-ignore
        expect(new Set(all).size).toBe(all.length);
        // Nothing else of the plan has one of them either, suggestions included.
        const rows = addressList(c, plan).map((r) => r.address.split('/')[0]!);
        for (const ip of ports) expect(rows.filter((x) => x === ip)).toHaveLength(1);
        expect(subnetProblems(c, plan)).toEqual(subnetProblems(design(id, placement), plan));
        expect(deviceConflicts(c, plan)).toEqual([]);
        // It is no further network anywhere.
        expect(networksUsed(c, 'en').map((n) => n.key)).not.toContain('oob');
        expect(routedNetworks(c, plan).map((n) => n.key)).not.toContain('oob');
        expect(addressNetworks(c, plan).map((n) => n.network)).not.toContain('oob');
      });

  it('puts its ports into the VLAN of the management, also on a switch of its own', () => {
    for (const placement of PLACES) {
      const c = inside(design('ceph-3-node', placement));
      const plan = planNetwork(c);
      const faces = switchFaces(c, plan, {}, 'en', true);
      const at = portVlans(c, plan, faces);
      const mine = faces.flatMap((f) =>
        f.cables.filter((x) => x.of === 'mgmt').map((x) => at.get(f.id)!.get(x.key)!.untagged),
      );
      expect(mine.length).toBeGreaterThan(0);
      expect(new Set(mine)).toEqual(
        new Set([c.network.addressing.vlans.management.id ?? 'native']),
      );
      // A switch for it alone gets its cable to the others.
      expect(switchesApart(c, faces, at)).toEqual([]);
    }
  });

  it('says once what that means, and a warning only when others are in there too', () => {
    const c = inside(design('ceph-3-node', 'shared'));
    expect(hit(c, 'network.oob-vlan')?.severity).toBe('info');
    expect(hit(c, 'network.subnets')).toBeUndefined();
    c.network.stack = 'linux';
    c.network.addressing.uses = { ...c.network.addressing.uses, vm: 'management' };
    expect(hit(c, 'network.oob-vlan')?.severity).toBe('warning');
  });

  it('gets there in one step without any remote maintenance so far, and by the question', () => {
    const c = design('ceph-3-node', 'shared');
    c.network.oob.placement = 'none';
    expect(withManagementNet(c).network.oob).toMatchObject({ placement: 'shared', uses: 'management' }); // prettier-ignore
    c.meta.running = true;
    const answered = withAnswer(c, 'oob', 'shared');
    expect(inManagement(answered)).toBe(true);
    expect(subnetProblems(answered, planNetwork(answered))).toEqual([]);
  });

  it('is the same when somebody types in the very same network', () => {
    const c = design('ceph-3-node', 'shared');
    const { id, subnet } = c.network.addressing.vlans.management;
    c.network.oob = { ...c.network.oob, subnet };
    expect(sharesAddressesOnly(c)).toBe(true);
    expect(inManagement(c)).toBe(false);
    c.network.oob.vlan = id;
    expect(inManagement(c)).toBe(true);
    expect(subnetProblems(c, planNetwork(c))).toEqual([]);
    expect(sharesAddressesOnly(c)).toBe(false);
  });

  it('leaves the numbers alone when something comes beside them', () => {
    const c = inside(design('ceph-3-node', 'shared'));
    expect(addressOf(c, 'bmc-1')).toBe('10.10.10.111');
    const more = structuredClone(c);
    more.network.devices = [{ id: 'd1', name: 'printer', address: '10.10.10.112' }] as never;
    const kept = withMaintenanceKept(c, more);
    expect(addressOf(kept, 'bmc-1')).toBe('10.10.10.111');
    expect(addressOf(kept, 'bmc-3')).toBe('10.10.10.113');
    expect(addressOf(kept, 'bmc-2')).not.toBe('10.10.10.112');
    expect(addressOf(kept, 'switch-0')).toBe(addressOf(c, 'switch-0'));
  });

  it('follows the management into another subnet, with the addresses somebody entered', () => {
    const c = inside(design('ceph-3-node', 'shared'));
    c.network.oob.addresses = { 1: '10.10.10.201' };
    const after = structuredClone(c);
    after.network.addressing.vlans.management.subnet = '192.0.2.0/24';
    const moved = withNetworkMoved(c, after, 'management');
    expect(addressOf(moved, 'bmc-1')).toBe('192.0.2.201');
    expect(addressOf(moved, 'bmc-2')).toBe('192.0.2.112');
  });

  it('keeps the address somebody entered for a switch, whatever goes beside it', () => {
    const store = createProjectStore();
    store.getState().changeSwitches(() => inside(design('ceph-3-node', 'shared')));
    const at = (id: string) => addressOf(store.getState().config, id);
    const counted = at('switch-0');
    store.getState().setMaintenancePort('switch-1', '10.10.10.250');
    expect([at('switch-0'), at('switch-1')]).toEqual([counted, '10.10.10.250']);
    // Switch A goes: B keeps its own, under the number it has now.
    store.getState().changeSwitches((c) => withoutSwitches(c, [0]));
    expect(oobPlan(store.getState().config).ports.find((p) => p.device.includes('witch'))?.address).toBe('10.10.10.250'); // prettier-ignore
    const only = oobPlan(store.getState().config).ports.find((p) => p.device.includes('witch'))!.id;
    store.getState().setMaintenancePort(only, null);
    expect(at(only)).not.toBe('10.10.10.250');
  });

  it('asks nothing when the open address of a running cluster is filled in, and names a real change', () => {
    const store = createProjectStore();
    store.getState().changeSwitches(() => inside(design('ceph-3-node', 'shared')));
    store.setState((s) => ({ config: { ...s.config, meta: { ...s.config.meta, running: true } } }));
    store.getState().setMaintenancePort('switch-0', '10.10.10.250');
    store.getState().setBmcAddress(1, '10.10.10.201');
    expect(store.getState().held).toBeFalsy();
    expect(realPorts(store.getState().config).map((p) => p.address)).toEqual(['10.10.10.201', '10.10.10.250']); // prettier-ignore
    const before = pickProjectData(store.getState());
    store.getState().setBmcAddress(1, '10.10.10.202');
    expect(store.getState().held ?? store.getState().change).toBeTruthy();
    const after = structuredClone(before);
    after.config.network.oob.addresses = { 1: '10.10.10.202' };
    const told = whatChanged(before, after, MESSAGES.en);
    expect(JSON.stringify(told)).toContain('pve1 (BMC)');
    expect(JSON.stringify(told)).toContain('10.10.10.202');
  });

  it('names only real addresses on a cluster others have set up', () => {
    const c = inside(design('ceph-3-node', 'shared'));
    c.meta.running = true;
    expect(realPorts(c)).toEqual([]);
    c.network.oob.addresses = { 1: '10.10.10.201' };
    c.network.oob.given = { 'switch-0': '10.10.10.250' };
    expect(realPorts(c).map((p) => p.address)).toEqual(['10.10.10.201', '10.10.10.250']);
  });

  it('finds a controller that has the address of a server', () => {
    const c = inside(design('ceph-3-node', 'shared'));
    c.network.oob.addresses = { 1: '10.10.10.12' };
    expect(deviceConflicts(c, planNetwork(c)).map((x) => x.address)).toEqual(['10.10.10.12']);
  });

  it('lets a NAS have one address for its files and for looking after it', () => {
    const c = inside(SAMPLES.map((s) => s.build().config).find((x) => oobPlan(x).ports.some((p) => p.id.startsWith('nas-')))!); // prettier-ignore
    const port = oobPlan(c).ports.find((p) => p.id.startsWith('nas-'))!;
    const nas = planDevices(c, planNetwork(c)).find((d) => d.label === port.device)!;
    c.network.oob.given = { [port.id]: '10.10.10.30' };
    const both = withDeviceAddresses(c, [{ ref: nas.ref, address: '10.10.10.30' }]);
    expect(deviceConflicts(both, planNetwork(both))).toEqual([]);
    both.network.oob.given = { 'switch-0': '10.10.10.30' };
    expect(deviceConflicts(both, planNetwork(both))).not.toEqual([]);
  });

  it('gives it a network of its own again: the one it had, or a free one', () => {
    const before = design('ceph-3-node', 'shared');
    const back = withOwnMaintenanceNet(inside(before));
    expect(back.network.oob).toMatchObject({ subnet: before.network.oob.subnet, vlan: before.network.oob.vlan }); // prettier-ignore
    expect(inManagement(back)).toBe(false);
    const typed = design('ceph-3-node', 'shared');
    const { id, subnet } = typed.network.addressing.vlans.management;
    typed.network.oob = { ...typed.network.oob, subnet, vlan: id };
    const own = withOwnMaintenanceNet(typed);
    expect(inManagement(own)).toBe(false);
    expect(subnetProblems(own, planNetwork(own))).toEqual([]);
  });

  it('never takes the controller of a server for a missing address of that server', () => {
    const c = inside(design('ceph-3-node', 'shared'));
    const rows = addressList(c, planNetwork(c)).filter((r) => r.maintenance);
    expect(rows.every((r) => r.network === 'management')).toBe(true);
    expect(rows.some(addressMissing(c, {}))).toBe(false);
  });

  it('says it in the step for the cables', () => {
    const text = (c: ProjectConfig) => JSON.stringify(generateChecklist(c));
    expect(text(inside(design('ceph-3-node', 'shared')))).toContain(
      'the network of the management',
    );
    expect(text(design('ceph-3-node', 'shared'))).not.toContain('This is the network of the management'); // prettier-ignore
  });
});

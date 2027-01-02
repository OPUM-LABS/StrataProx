// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { withBridgeOn } from '../src/engine/bridgePorts.ts';
import { guestReach, reachLines } from '../src/engine/guestReach.ts';
import { addBridge, changeBridge, removeBridge } from '../src/engine/moreBridges.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { withoutNetwork, withVlan } from '../src/engine/networks.ts';
import { withOwnPorts } from '../src/engine/ownPorts.ts';
import { withBridgeNumber, withNumber } from '../src/engine/plainVlans.ts';
import { portSets, withLinks, withPortTo } from '../src/engine/serverPorts.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withStack } from '../src/engine/vmStack.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { GuestSchema } from '../src/model/guests.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { cleanConfig } from './helpers.ts';

/**
 * Round 14 (2026-12-30): edits that put VMs into another network without a word. Where a VM comes
 * out is worked out in one place, for each server.
 */
const vm = (id: number, network: string) =>
  GuestSchema.parse({
    ...{ id, name: `vm${id}`, storage: '', kind: 'cloud', cores: 2, memoryGb: 4, diskGb: 20 },
    ...{ network, address: '', gateway: '', onboot: true, ha: false, device: 'none' },
    ...{ folders: [], seen: true },
  });
const design = (): ProjectConfig => {
  const c = withStack(cleanConfig({}), 'linux');
  c.backup.features.vlanAwareBridges = true;
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
  const on = changeBridge(addBridge(c), 'vmbr1', { note: 'DMZ' });
  return withBridgeOn(on, portSets(on)[0]!, 'vmbr1', `${c.network.nicGroups.length - 1}.0`);
};
const VMS = [vm(100, 'vmbr0'), vm(101, 'vmbr1')];
const port = (c: ProjectConfig) => planNetwork(c).links.find((l) => l.bridge === 'vmbr1')!.members[0]!.ref; // prettier-ignore
const toRouter = (c: ProjectConfig) =>
  portSets(c).reduce((x, at) => withLinks(x, at, (v) => withPortTo(v, port(c), 'router')), c);
const reach = (a: ProjectConfig, b: ProjectConfig) =>
  guestReach(a, b, VMS).moved.map((m) => [m.guest.id, m.into]);

describe('VMs that come out somewhere else', () => {
  it('are named when their network goes, whether the servers have a number or not', () => {
    for (const c of [design(), withNumber(design(), 'management', 10)])
      expect(reach(c, withoutNetwork(c, 'vm', 'management'))).toEqual([[100, 'management']]);
  });

  it('are named when their VLAN gets another number, or none', () => {
    const c = design();
    expect(reach(c, withVlan(c, 'vm', { id: 101 }))).toEqual([[100, 'vlan:101']]);
    expect(reach(c, withVlan(c, 'vm', { id: null }))).toEqual([[100, 'plain']]);
  });

  it('are named when the servers or other VMs come into their VLAN', () => {
    const c = design();
    const { id } = c.network.addressing.vlans.vm;
    expect(reach(c, withNumber(c, 'management', id))).toEqual([[100, 'management']]);
    expect(reach(c, withBridgeNumber(c, 'vmbr1', id))).toEqual([[101, `vlan:${id}`]]);
  });

  it('stay where they are when a number is only written down', () => {
    const c = design();
    for (const next of [withBridgeNumber(c, 'vmbr1', 50), withNumber(c, 'management', 10)])
      expect(reach(c, next)).toEqual([]);
    const numbered = withBridgeNumber(c, 'vmbr1', 50);
    expect(reach(numbered, withBridgeNumber(numbered, 'vmbr1', null))).toEqual([]);
    expect(reach(numbered, withBridgeNumber(numbered, 'vmbr1', 51))).toEqual([[101, 'vlan:51']]);
  });

  it('are named when their bridge goes to the internet router, and back', () => {
    const c = design();
    expect(reach(c, toRouter(c))).toEqual([[101, 'router']]);
    expect(reach(toRouter(c), c)).toEqual([[101, 'plain']]);
  });

  it('are named when the bridge goes that has no port', () => {
    const c = changeBridge(addBridge(design()), 'vmbr2', { note: 'Lab' });
    const on = [vm(102, 'vmbr2')];
    expect(guestReach(c, removeBridge(c, 'vmbr2'), on).moved).toMatchObject([{ into: null }]);
  });

  it('only cannot go to a server they do not run on', () => {
    const c = withOwnPorts(design(), 3);
    const at = portSets(c).find((p) => p.own)!;
    const next = withBridgeOn(c, at, 'vmbr1', null);
    const homes = new Map([[101, 1]]);
    const { moved, elsewhere } = guestReach(c, next, VMS, { homes });
    expect(moved).toEqual([]);
    expect(elsewhere).toMatchObject([{ guest: { id: 101 }, hosts: ['pve3'], into: null }]);
    expect(reachLines({ moved, elsewhere }, 'en')).toEqual([
      'Their network is not on pve3 as before, so they cannot be moved there: vm101',
    ]);
    // On its own server, or when nobody knows where it runs, it is without a network.
    for (const h of [new Map([[101, 3]]), new Map<number, number>()])
      expect(guestReach(c, next, VMS, { homes: h }).moved).toMatchObject([{ into: null }]);
  });

  it('are in the design check of a change', () => {
    const c = design();
    const next = toRouter(c);
    const f = evaluate(next, {}, undefined, 'en', {}, VMS, [], c).findings.find((x) => x.ruleId === 'network.vms-moved')!; // prettier-ignore
    expect(f.items).toMatchObject([
      { guest: 101, note: 'vmbr1 is straight on the internet line, before any firewall then' },
    ]);
  });
});

describe('the question before an edit', () => {
  const opened = (running: boolean) => {
    const store = createProjectStore();
    const project = createDefaultProject();
    project.config = ProjectConfigSchema.parse(design());
    project.config.meta.running = running;
    project.guests = VMS;
    store.getState().loadProject(project);
    const asked: string[][] = [];
    let answer = true;
    store.guard.vms = (r) => (asked.push(reachLines(r, 'en')), answer);
    return { store, s: store.getState, asked, no: () => void (answer = false) };
  };

  it('comes wherever the edit is made, once a change is open', () => {
    const { s, asked, no } = opened(true);
    s().startChange('x');
    no();
    const was = s().config;
    const { id } = was.network.addressing.vlans.vm;
    s().updateVlan('vm', { id: null });
    s().updateVlan('vm', { id: 101 });
    s().updateVlan('management', { id });
    s().setBridgeNumber('vmbr1', id);
    s().removeNetwork('vm', 'management');
    s().removeBridge('vmbr1');
    s().changeHardware(toRouter);
    expect(asked).toHaveLength(7);
    expect(s().config).toEqual(was);
    // Nothing happens to them by these.
    s().changeBridge('vmbr1', { name: 'vmbr5' });
    s().setBridge('vmbr9');
    s().setBridgeNumber('vmbr5', 50);
    expect(asked).toHaveLength(7);
    expect(s().guests.map((g) => g.network)).toEqual(['vmbr9', 'vmbr5']);
  });

  it('does not come while numbers are still being planned', () => {
    const { s, asked } = opened(false);
    s().updateVlan('vm', { id: 101 });
    expect(asked).toEqual([]);
    s().removeNetwork('vm', 'management');
    expect(asked).toHaveLength(1);
  });

  it('is part of what is asked anyway on a cluster that is set up, also for vmbr0', () => {
    const { s, asked } = opened(true);
    s().setBridge('vmbr9');
    expect(s().held).toBeDefined();
    expect(s().config.network.bridge).toBeUndefined();
    s().answerHeld('change', 'Rename');
    expect(s().config.network.bridge).toBe('vmbr9');
    expect(s().change!.before.network.bridge).toBeUndefined();
    expect(s().guests[0]!.network).toBe('vmbr9');
    expect(asked).toEqual([]);
  });

  it('is not asked a second time once the edit is a change', () => {
    const { s, asked } = opened(true);
    s().removeNetwork('vm', 'management');
    expect(s().held).toBeDefined();
    s().answerHeld('change', 'Without VM traffic');
    expect(s().config.network.addressing.uses?.vm).toBe('management');
    expect(asked).toEqual([]);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { withBridgeOn } from '../src/engine/bridgePorts.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { addBridge, changeBridge } from '../src/engine/moreBridges.ts';
import { planForNode, planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { withOwnPorts } from '../src/engine/ownPorts.ts';
import {
  bridgeNumber,
  taggedBy,
  untaggedBeside,
  withBridgeNumber,
  withNumber,
  withTaggedBy,
} from '../src/engine/plainVlans.ts';
import { planVlans } from '../src/engine/portVlans.ts';
import { seats, seatName, withSeat } from '../src/engine/serverNets.ts';
import { portSets } from '../src/engine/serverPorts.ts';
import { allRows, switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { isWork } from '../src/lib/inUse.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

/** The VLAN of a network the switch sets, written down for whoever sets up the switch. */

const files = (c: ProjectConfig) =>
  allNodes(c).map((n) => renderInterfaces(c, planForNode(c, n.index, planNetwork(c)), n));
const port = (c: ProjectConfig, name: string, host = 'pve1') =>
  switchPortPlan(c, planNetwork(c)).switches.flatMap(allRows).find((r) => r.host === host && r.port === name)!; // prettier-ignore
const idOf = (c: ProjectConfig, role: 'management' | 'corosync0') => c.network.addressing.vlans[role].id; // prettier-ignore

/** A bridge for a DMZ on a port of its own. */
const dmz = () => {
  const c = cleanConfig({});
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
  const on = changeBridge(addBridge(c), 'vmbr1', { note: 'DMZ' });
  return withBridgeOn(on, portSets(on)[0]!, 'vmbr1', `${c.network.nicGroups.length - 1}.0`);
};
const dmzPort = (c: ProjectConfig) => planNetwork(c).links.find((l) => l.bridge === 'vmbr1')!.name;

describe('the number of an untagged network', () => {
  it('changes nothing on the servers, and stands at the port of the switch', () => {
    const c = cleanConfig({});
    expect(idOf(c, 'management')).toBeNull();
    expect(taggedBy(c, 'management')).toBeUndefined();
    const at = planNetwork(c).assignments.find((a) => a.role === 'management')!.link;
    expect(port(c, at).untagged).toBe('native');
    const next = withNumber(c, 'management', 10);
    expect(files(next)).toEqual(files(c));
    expect(port(next, at)).toMatchObject({ untagged: 10, tagged: port(c, at).tagged });
    expect(taggedBy(next, 'management')).toBe('switch');
    expect(ProjectConfigSchema.parse(next)).toEqual(next);
    const back = withNumber(next, 'management', null);
    expect(files(back)).toEqual(files(c));
  });

  it('holds for every sample, also where one server has other ports', () => {
    for (const s of SAMPLES) {
      const { config: c } = s.build(new Date('2026-12-30T10:00:00Z'));
      const several = planNetwork(c).derived.nodeCount > 1;
      for (const x of several ? [c, withOwnPorts(c, 2)] : [c]) {
        if (idOf(x, 'management') !== null) continue;
        const next = withNumber(x, 'management', 15);
        expect(files(next), s.id).toEqual(files(x));
        expect(isWork(x, next), s.id).toBe(false);
        expect(isWork(next, x), s.id).toBe(false);
      }
    }
  });

  it('goes to the server as a tag when that is chosen, and back', () => {
    const c = withNumber(cleanConfig({}), 'management', 10);
    const tagged = withTaggedBy(c, 'management', 'server');
    const iface = (x: ProjectConfig) => planNetwork(x).assignments.find((a) => a.role === 'management')!.iface; // prettier-ignore
    expect(iface(tagged)).toBe(`${iface(c)}.10`);
    expect(taggedBy(tagged, 'management')).toBe('server');
    expect(port(tagged, iface(c)).tagged).toContain(10);
    expect(isWork(c, tagged)).toBe(true);
    const back = withTaggedBy(tagged, 'management', 'switch');
    expect(files(back)).toEqual(files(c));
    // Tagged it stays so with another number.
    expect(iface(withNumber(tagged, 'management', 12))).toBe(`${iface(c)}.12`);
  });

  it('says what else is untagged on that port', () => {
    const c = cleanConfig({});
    expect(untaggedBeside(c, 'corosync1')).toEqual({ role: 'management', stays: true });
    const next = withNumber(c, 'management', 10);
    expect(untaggedBeside(next, 'corosync1')).toEqual({ role: 'management', stays: false });
    const other = withTaggedBy(next, 'corosync1', 'switch');
    expect(taggedBy(other, 'corosync1')).toBe('switch');
    expect(taggedBy(other, 'management')).toBe('server');
    expect(taggedBy(c, 'corosync0')).toBe('switch');
  });

  it('leaves the others alone when the network moves', () => {
    const c = withNumber(cleanConfig({}), 'management', 10);
    const facts = (x: ProjectConfig) => new Map(planNetwork(x).assignments.filter((a) => a.role !== 'vm' && a.role !== 'management' && !a.sharesAddressWith).map((a) => [a.role, a.iface])); // prettier-ignore
    for (const s of seats(c))
      expect(facts(withSeat(c, 'management', s)), seatName(s)).toEqual(facts(c));
  });

  it('is in the documents', () => {
    const project = createDefaultProject();
    project.config = withNumber(cleanConfig({}), 'management', 10);
    const text = exportMarkdown(project);
    expect(text).toMatch(/\| Management \| .* \| 10 \(untagged\) \|/);
    expect(text).toMatch(/\| Corosync link0 \| .* \| 20 \(untagged\) \|/);
  });
});

describe('the number of a bridge', () => {
  it('stands at its port of the switch, by what the bridge is for', () => {
    const c = dmz();
    expect(bridgeNumber(c, 'vmbr1')).toEqual({ vlan: null, role: null });
    const next = withBridgeNumber(c, 'vmbr1', 50);
    expect(files(next)).toEqual(files(c));
    expect(port(next, dmzPort(c))).toMatchObject({ untagged: 50, tagged: [] });
    expect(bridgeNumber(next, 'vmbr1')).toEqual({ vlan: 50, role: null });
    expect(planVlans(next, planNetwork(next)).find((v) => v.key === '50')!.names).toEqual(['DMZ']);
    expect(isWork(c, next)).toBe(false);
    // Another one is work at the switch.
    expect(isWork(next, withBridgeNumber(next, 'vmbr1', 60))).toBe(true);
    const back = withBridgeNumber(next, 'vmbr1', null);
    expect(port(back, dmzPort(c)).untagged).toBe('native');
  });

  it('is that of a network of the servers where one is untagged there', () => {
    const c = withSeat(dmz(), 'management', { bridge: 'vmbr1' });
    expect(bridgeNumber(c, 'vmbr1')).toEqual({ vlan: null, role: 'management' });
    expect(withBridgeNumber(c, 'vmbr1', 50)).toEqual(c);
    expect(bridgeNumber(c, 'vmbr9')).toBeNull();
  });

  it('can be that of a network of the VMs, which then stays what it is', () => {
    const c = dmz();
    const next = withBridgeNumber(c, 'vmbr1', 100);
    expect(files(next)).toEqual(files(c));
    expect(port(next, dmzPort(c)).untagged).toBe(100);
  });
});

describe('on a running cluster', () => {
  const NOW = new Date('2026-12-30T10:00:00Z');
  const running = () => {
    const project = createDefaultProject();
    project.config = ProjectConfigSchema.parse(dmz());
    project.config.meta.running = true;
    const store = createProjectStore(undefined, () => NOW);
    store.getState().loadProject(project);
    return store.getState;
  };

  it('a number is written down without a question, a tag on the servers is asked about', () => {
    const s = running();
    s().updateVlan('management', { id: 10 });
    s().setBridgeNumber('vmbr1', 50);
    expect([s().held, s().change, s().asRuns]).toEqual([undefined, undefined, undefined]);
    expect(taggedBy(s().config, 'management')).toBe('switch');
    expect(bridgeNumber(s().config, 'vmbr1')!.vlan).toBe(50);
    s().changeHardware((c) => withTaggedBy(c, 'management', 'server'));
    expect(s().held).toBeDefined();
  });

  it('a new read of the servers finds nothing wrong with a number', () => {
    const r = importCluster(fakeCluster(), createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const { config, servers } = r.project;
    const lines = (c: ProjectConfig) =>
      verifyServers(c, planNetwork(c), servers).servers.flatMap((x) =>
        x.lines.map((l) => `${x.node} ${l.state}`),
      );
    const role =
      config.network.addressing.vlans.management.id === null ? 'management' : 'corosync0';
    const next = withNumber(config, role, 15);
    expect(taggedBy(next, role)).toBe('switch');
    expect(lines(next)).toEqual(lines(config));
  });

  it('a number alone is no step at the switch in the plan of a change', () => {
    const before = dmz();
    const target = withBridgeNumber(withNumber(before, 'management', 10), 'vmbr1', 50);
    const change = { name: 'x', startedAt: NOW.toISOString(), before };
    const plan = buildChangePlan(target, change, 'en');
    expect(plan.items).toEqual([]);
    expect(plan.change.filter((s) => /^change\.(net|vlans)/.test(s.id))).toEqual([]);
  });
});

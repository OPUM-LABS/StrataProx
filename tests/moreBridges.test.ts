// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { diffNetwork } from '../src/engine/networkChange.ts';
import { guestNetworks, networkCalled } from '../src/engine/guestGuide.ts';
import {
  addBridge,
  bridgeNameTaken,
  changeBridge,
  guestsRenamed,
  moreBridges,
  moveBridge,
  removeBridge,
  subnetFrom,
  unplannedBridges,
} from '../src/engine/moreBridges.ts';
import { cableTables } from '../src/engine/cableTable.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { movePort, portCards } from '../src/engine/portPlan.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { configWithoutNames } from '../src/lib/withoutNames.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

/** A design with a free port, and the reference of it. */
const base = () => {
  const c = cleanConfig({});
  c.network.nicGroups = [...c.network.nicGroups, { count: 1, speed: '10G' }];
  const ref = `${c.network.nicGroups.length - 1}.0`;
  const start = planNetwork(c);
  const layout = start.links
    .filter((l) => !l.members.some((m) => m.ref === ref))
    .map((l) => ({
      ports: l.members.map((m) => m.ref),
      roles: l.purposes.filter((p) => p !== 'unused' && p !== 'bridge' && p !== 'server'),
    }));
  c.network.portLayout = layout;
  return { c, ref };
};
const file = (c: ProjectConfig, node = 0) =>
  renderInterfaces(c, planNetwork(c), allNodes(c)[node]!);
const stanza = (text: string, name: string) =>
  text.split('\n\n').find((s) => s.includes(`iface ${name} inet`)) ?? '';

describe('a further bridge for guests', () => {
  it('starts without a port, only inside the server', () => {
    const c = addBridge(base().c);
    expect(moreBridges(c)).toEqual([{ name: 'vmbr1', note: '', vlanAware: false, subnet: '' }]);
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    expect(stanza(file(c), 'vmbr1')).toContain('bridge-ports none');
    expect(moreBridges(addBridge(c)).at(-1)!.name).toBe('vmbr2');
  });

  it('is what the port plan calls its port, and never by the name of another network', () => {
    const { c, ref } = base();
    c.network.addressing.vlans.management.id = null;
    const next = moveBridge(changeBridge(addBridge(c), 'vmbr1', { note: 'DMZ' }), 'vmbr1', ref);
    const plan = planNetwork(next);
    const link = plan.links.find((l) => l.bridge === 'vmbr1')!;
    const rows = cableTables(next, plan)
      .flatMap((x) => x.rows)
      .filter((r) => r.node > 0);
    const its = rows.filter((r) => r.link === link.name);
    expect(its.length).toBeGreaterThan(0);
    for (const r of its) expect(r.net).toBe('vmbr1, DMZ');
    expect(rows.some((r) => r.net?.includes('Management'))).toBe(true);
  });

  it('goes onto a port, which is then in use', () => {
    const { c, ref } = base();
    const next = moveBridge(changeBridge(addBridge(c), 'vmbr1', { note: 'WAN' }), 'vmbr1', ref);
    const plan = planNetwork(next);
    const link = plan.links.find((l) => l.members.some((m) => m.ref === ref))!;
    expect(link).toMatchObject({ bridge: 'vmbr1', purposes: ['bridge'] });
    // The main bridge and what is on it stay as they were.
    expect(plan.bridges[0]!.name).toBe('vmbr0');
    expect(plan.assignments).toEqual(planNetwork(c).assignments);
    const wan = stanza(file(next), 'vmbr1');
    expect(wan).toContain(`bridge-ports ${link.name}`);
    expect(wan).toContain('WAN');
    expect(wan).toContain('inet manual');
    expect(stanza(file(next), link.name)).not.toContain(`auto ${link.name}`);
    // Off the port again.
    const off = planNetwork(moveBridge(next, 'vmbr1', null));
    expect(off.links.find((l) => l.name === link.name)!.purposes).toEqual(['unused']);
  });

  it('gives each server its address on it', () => {
    const { c, ref } = base();
    const subnet = '192.0.2.0/24';
    const next = moveBridge(changeBridge(addBridge(c), 'vmbr1', { subnet }), 'vmbr1', ref);
    const [a, b] = allNodes(next);
    expect(stanza(file(next, 0), 'vmbr1')).toContain(`address 192.0.2.${a!.hostId}/24`);
    expect(stanza(file(next, 1), 'vmbr1')).toContain(`address 192.0.2.${b!.hostId}/24`);
    expect(stanza(file(next), 'vmbr1')).not.toContain('gateway');
  });

  it('goes along when its port or its name changes', () => {
    const { c, ref } = base();
    const on = moveBridge(addBridge(c), 'vmbr1', ref);
    const renamed = changeBridge(on, 'vmbr1', { name: 'wan' });
    expect(planNetwork(renamed).links.some((l) => l.bridge === 'wan')).toBe(true);
    expect(removeBridge(renamed, 'wan').network).not.toHaveProperty('bridges');
    expect(JSON.stringify(removeBridge(renamed, 'wan').network.portLayout)).not.toContain('wan');
    // A name in use is refused.
    expect(bridgeNameTaken(on, 'vmbr0')).toBe(true);
    expect(changeBridge(on, 'vmbr1', { name: 'vmbr0' })).toBe(on);
    const card = portCards(on).find((x) => x.ref !== ref && x.link?.purposes.includes('unused'));
    if (card) {
      const pair = movePort(on, ref, card.ref)!;
      expect(pair.find((l) => l.ports.includes(ref))!.bridge).toBe('vmbr1');
    }
  });

  it('is a network for guests, with every VLAN if it passes them on', () => {
    const c = changeBridge(addBridge(base().c), 'vmbr1', { note: 'DMZ' });
    const nets = guestNetworks(c, planNetwork(c));
    expect(networkCalled(nets, 'vmbr1')).toMatchObject({ bridge: 'vmbr1', tag: null });
    expect(networkCalled(nets, 'vmbr1')!.label).toBe('vmbr1 · DMZ');
    expect(networkCalled(nets, 'vmbr1 VLAN 20')).toBeUndefined();
    const aware = changeBridge(c, 'vmbr1', { vlanAware: true });
    expect(networkCalled(guestNetworks(aware, planNetwork(aware)), 'vmbr1 VLAN 20')).toMatchObject({
      bridge: 'vmbr1',
      tag: 20,
    });
    expect(stanza(file(aware), 'vmbr1')).toContain('bridge-vlan-aware yes');
  });

  it('is a change of the servers, but its note is not', () => {
    const c = addBridge(base().c);
    const areas = (a: ProjectConfig, b: ProjectConfig) =>
      diffNetwork(a, b).changes.map((x) => x.change.area);
    expect(areas(base().c, c)).toEqual(['moreBridges']);
    expect(areas(c, changeBridge(c, 'vmbr1', { note: 'WAN' }))).toEqual([]);
  });

  it('keeps no name in a link without names', () => {
    const { c, ref } = base();
    const own = changeBridge(addBridge(c), 'vmbr1', { name: 'zebra', note: 'Zebra AG' });
    const plain = configWithoutNames(moveBridge(own, 'zebra', ref));
    expect(JSON.stringify(plain)).not.toMatch(/zebra/i);
    expect(planNetwork(plain).links.some((l) => l.purposes.includes('bridge'))).toBe(true);
  });

  it('takes the guests along to its new name', () => {
    const store = createProjectStore();
    const { project } = { project: createDefaultProject() };
    store.getState().loadProject({ ...project, config: addBridge(base().c) });
    const guest = { network: 'vmbr1', nets: [{ network: 'vmbr1 VLAN 5', address: '' }] };
    expect(guestsRenamed([guest as never], 'vmbr1', 'wan')[0]).toMatchObject({
      network: 'wan',
      nets: [{ network: 'wan VLAN 5' }],
    });
    store.getState().changeBridge('vmbr1', { name: 'wan' });
    expect(moreBridges(store.getState().config)[0]!.name).toBe('wan');
  });
});

describe('the bridges of running servers', () => {
  it('know a network whose numbers count up', () => {
    expect(subnetFrom('192.0.2.11/24', 11)).toBe('192.0.2.0/24');
    expect(subnetFrom('192.0.2.12/24', 11)).toBe('');
    expect(subnetFrom(undefined, 11)).toBe('');
  });

  it('can be taken into a design that does not have them', () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const { project } = r;
    const full = structuredClone(project.config);
    for (const b of moreBridges(project.config))
      project.config = removeBridge(project.config, b.name);
    const check = (c: ProjectConfig) =>
      verifyServers(c, planNetwork(c), project.servers).servers[0]!.lines.filter(
        (l) => l.take === 'moreBridges',
      );
    expect(check(project.config).map((l) => l.text)).toEqual([
      'Not in the design: the bridges vmbr1',
    ]);
    expect(unplannedBridges(full, project.servers['1']!.live.ifaces)).toEqual([]);
    const store = createProjectStore();
    store.getState().loadProject(project);
    store
      .getState()
      .takeFromServers([1, 2, 3].map((node) => ({ node, what: 'moreBridges' as const })));
    const { config } = pickProjectData(store.getState());
    expect(check(config)).toEqual([]);
    expect(planNetwork(config).links.map((l) => [l.name, l.bridge])).toEqual(
      planNetwork(full).links.map((l) => [l.name, l.bridge]),
    );
  });
});

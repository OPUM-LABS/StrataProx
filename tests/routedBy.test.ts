// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { changeBridge, moveBridge, removeBridge } from '../src/engine/moreBridges.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { bridgeWay, routedByAll, routedNetworks, routingFact } from '../src/engine/router.ts';
import { configWithoutNames } from '../src/lib/withoutNames.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig, type RouterConfig } from '../src/model/schema.ts';

const read = (name: string) => readFileSync(`src/components/wizard/${name}.tsx`, 'utf8');

describe('who routes the networks', () => {
  it('is asked in one place: the table', () => {
    // The kinds are in the list of a network, for this one or for all of them …
    expect(read('RoutedBy')).toMatch(/t\.this[\s\S]*t\.all/);
    // … and no more beside it.
    expect(read('RouterQuestion')).not.toMatch(/setRouter\([^)]*kind/);
    expect(read('RouterQuestion')).not.toContain('router-');
  });
  it('a link to it leads somewhere, whatever routes', () => {
    expect(read('RouterQuestion')).toContain('field="network.router"');
    expect(read('NetworksSection')).toContain("'data-field': 'network.router'");
    // To the list itself, in a line the link opens, and not only to the table (round 32).
    expect(read('NetworkTable')).toMatch(
      /linked=\{management\}[\s\S]*<RoutedField[^>]*'network\.router'/,
    );
  });
});

describe('the network of a bridge beside the main one', () => {
  const design = (routes?: RouterConfig['routes']): ProjectConfig => {
    const { config } = structuredClone(SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date(0))); // prettier-ignore
    const bridge = (name: string, note: string) => ({ name, note, vlanAware: false, subnet: '' });
    config.network.bridges = [bridge('vmbr1', 'Lab'), bridge('vmbr2', '')];
    config.network.router = { kind: 'firewall', place: 'device', pair: false, guests: [], ...(routes && { routes }) }; // prettier-ignore
    const free = planNetwork(config).links.find((l) => !l.bridge)!.members[0]!.ref;
    return moveBridge(config, 'vmbr1', free);
  };
  const by = (c: ProjectConfig) => routedNetworks(c, planNetwork(c)).flatMap((n) => (n.key.startsWith('bridge:') ? [`${n.vnet} ${n.by}`] : [])); // prettier-ignore

  it('is not said yet, and one without a port is not routed', () => {
    const c = design();
    expect([bridgeWay(c, 'vmbr1'), bridgeWay(c, 'vmbr2')]).toEqual([null, 'none']);
    // No document says more than somebody did.
    expect(by(c)).toEqual([]);
    delete c.network.router;
    expect(bridgeWay(c, 'vmbr2')).toBeNull();
  });
  it('goes the way somebody says', () => {
    const c = design({ 'bridge:vmbr1': 'router', 'bridge:vmbr2': 'none' });
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    expect(by(c)).toEqual(['Lab router', 'vmbr2 none']);
    expect(routingFact(c, planNetwork(c), 'en')).toContain('vmbr2');
    // On a switch that routes there is no firewall.
    c.network.router!.kind = 'switch';
    expect(bridgeWay(c, 'vmbr1')).toBe('switch');
  });
  it('for all networks counts for those with a port', () => {
    const c = design({ management: 'none', 'bridge:vmbr2': 'none' });
    const next = routedByAll(c, 'firewall');
    expect(next.routes).toEqual({ 'bridge:vmbr1': 'router' });
  });
  it('keeps its way under another name, and leaves nothing behind', () => {
    const c = design({ 'bridge:vmbr1': 'router' });
    const renamed = changeBridge(c, 'vmbr1', { name: 'vmbr9' });
    expect(renamed.network.router!.routes).toEqual({ 'bridge:vmbr9': 'router' });
    expect(removeBridge(renamed, 'vmbr9').network.router!.routes).toEqual({});
  });
  it('is not named in a link without names, nor is a VNet', () => {
    const c = design({ 'bridge:vmbr1': 'none', 'vnet:secret': 'none', management: 'none' });
    c.network.sdn.vnets[0]!.id = 'secret';
    c.network.bridges![0]!.name = 'vmbr77';
    c.network.router!.routes = { 'bridge:vmbr77': 'none', 'vnet:secret': 'none', management: 'none' }; // prettier-ignore
    const { router } = configWithoutNames(c).network;
    expect(router!.routes).toEqual({ 'bridge:vmbr1': 'none', 'vnet:vnet1': 'none', management: 'none' }); // prettier-ignore
  });
});

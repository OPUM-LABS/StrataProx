// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork, portLayoutProblems } from '../src/engine/networkGenerator.ts';
import { explicitLayout } from '../src/engine/portPlan.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { PortLink, ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const withLayout = (config: ProjectConfig, portLayout: PortLink[]): ProjectConfig => ({
  ...config,
  network: { ...config.network, portLayout },
});

/** One of the samples has its ports arranged by hand. */
const automatic = (c: ProjectConfig) => {
  delete c.network.portLayout;
  return c;
};
const ceph4x10 = cleanConfig({ network: { nicGroups: [{ count: 4, speed: '10G' }] } });

describe('manual port layout', () => {
  it.each(SAMPLES.map((s) => [s.title, automatic(s.build().config)] as const))(
    '%s: taking over the automatic layout changes nothing',
    (_, config) => {
      const auto = planNetwork(config);
      const manual = planNetwork(withLayout(config, explicitLayout(config, auto)));
      // What a link is there for is said in more detail.
      const links = (p: typeof auto) => p.links.map((l) => ({ ...l, purposes: [] }));
      expect(links(manual)).toEqual(links(auto));
      expect(manual.bridges).toEqual(auto.bridges);
      expect(manual.assignments).toEqual(auto.assignments);
      expect(manual.mesh).toEqual(auto.mesh);
      expect(manual.notes.filter((n) => !auto.notes.includes(n))).toHaveLength(1);
      expect(portLayoutProblems(withLayout(config, explicitLayout(config, auto)))).toEqual([]);
    },
  );

  it('bonds any ports the user groups together', () => {
    const config = withLayout(ceph4x10, [
      { ports: ['0.0', '0.1', '0.2'], roles: ['frontend', 'management', 'storage'] },
      { ports: ['0.3'], roles: ['corosync'] },
    ]);
    const plan = planNetwork(config);
    expect(plan.links.map((l) => [l.name, l.members.map((m) => m.slot), l.purposes])).toEqual([
      ['bond0', ['nic0', 'nic1', 'nic2'], ['frontend', 'management', 'storage']],
      ['nic3', ['nic3'], ['corosync']],
    ]);
    const on = (role: string) => plan.assignments.find((a) => a.role === role)?.link;
    expect(on('cephPublic')).toBe('bond0');
    expect(on('corosync0')).toBe('nic3');
    expect(on('corosync1')).toBe('bond0');
    expect(portLayoutProblems(config)).toEqual([]);
  });

  it('keeps unassigned ports unused and honours the bond mode', () => {
    const config = withLayout(ceph4x10, [
      { ports: ['0.0', '0.1'], roles: ['frontend'], bondMode: 'active-backup' },
    ]);
    const plan = planNetwork(config);
    expect(plan.links[0]).toMatchObject({ name: 'bond0', bondMode: 'active-backup' });
    expect(plan.links.filter((l) => l.purposes.includes('unused')).map((l) => l.name)).toEqual([
      'nic2',
      'nic3',
    ]);
    expect(plan.assignments.find((a) => a.role === 'management')?.link).toBe('bond0');
  });

  it('reports what does not add up', () => {
    const mixed = cleanConfig({
      network: {
        nicGroups: [
          { count: 1, speed: '1G' },
          { count: 1, speed: '10G' },
        ],
        switch: { lacp8023ad: false },
      },
    });
    const config = withLayout(mixed, [
      { ports: ['0.0', '1.0', '2.0'], roles: ['management'], bondMode: '802.3ad' },
    ]);
    expect(portLayoutProblems(config)).toEqual([
      { code: 'missingPorts', count: 1 },
      { code: 'noFrontend' },
      { code: 'mixedSpeeds', link: 'bond0' },
      { code: 'lacpUnsupported', links: ['bond0'], apart: false },
    ]);
    // The plan still has a VM bridge.
    expect(planNetwork(config).bridges[0]?.port).toBe('bond0');
    const finding = evaluate(config, {}).findings.find((f) => f.ruleId === 'network.port-layout');
    expect(finding?.severity).toBe('critical');
  });

  it('checks the number of full-mesh ports', () => {
    const config0 = SAMPLES.map((s) => s.build().config).find((c) => planNetwork(c).mesh)!;
    const auto = planNetwork(config0);
    const layout = explicitLayout(config0, auto).map((l) =>
      l.mesh ? { ...l, ports: l.ports.slice(1) } : l,
    );
    const config = withLayout(config0, layout);
    expect(portLayoutProblems(config)).toContainEqual({ code: 'meshPorts', expected: 2, got: 1 });
    expect(planNetwork(config).mesh).toBeUndefined();
  });
});

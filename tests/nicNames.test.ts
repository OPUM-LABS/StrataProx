// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderFrr, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { namedNics, nicNameConflict, nicNameProblems } from '../src/model/nicNames.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

/** 2× 1G onboard (eno1, eno2) + 4× 25G add-in card. */
function named(names25: string[] = [], names1: string[] = ['eno1', 'eno2']): ProjectConfig {
  return cleanConfig({
    network: {
      nicGroups: [
        { count: 4, speed: '25G', names: names25 },
        { count: 2, speed: '1G', names: names1 },
      ],
    },
  });
}

const FULL = ['enp65s0f0np0', 'enp65s0f1np1', 'enp66s0f0np0', 'enp66s0f1np1'];

describe('namedNics', () => {
  it('orders slowest first and keeps names with their group', () => {
    const nics = namedNics(named(FULL));
    expect(nics.map((n) => `${n.slot}=${n.name}`)).toEqual([
      'nic0=eno1',
      'nic1=eno2',
      'nic2=enp65s0f0np0',
      'nic3=enp65s0f1np1',
      'nic4=enp66s0f0np0',
      'nic5=enp66s0f1np1',
    ]);
    expect(nics[0]).toMatchObject({ group: 1, position: 0, custom: true });
  });

  it('falls back to nicN for missing or empty names', () => {
    const nics = namedNics(named(['', 'enp65s0f1np1'], []));
    expect(nics.map((n) => n.name)).toEqual([
      'nic0',
      'nic1',
      'nic2',
      'enp65s0f1np1',
      'nic4',
      'nic5',
    ]);
  });

  it('ignores names beyond the group count', () => {
    const c = named([...FULL, 'spare0']);
    expect(namedNics(c).map((n) => n.name)).not.toContain('spare0');
  });
});

describe('name conflicts', () => {
  it('accepts unique names', () => {
    expect(nicNameProblems(named(FULL))).toEqual([]);
  });

  it('rejects duplicates and clashes with automatic or generated names', () => {
    const nics = namedNics(named([], []));
    expect(nicNameConflict('nic3', nics[0]!, nics)).toContain('unnamed nic3');
    expect(nicNameConflict('vmbr0', nics[0]!, nics)).toContain('generated');
    expect(nicNameConflict('bond1', nics[0]!, nics)).toContain('generated');
    expect(nicNameConflict('nic0', nics[0]!, nics)).toBeNull();

    const dup = named(['eno1']);
    expect(nicNameProblems(dup)).toHaveLength(2);
  });

  it('reports conflicts as a critical finding that cannot be accepted', () => {
    const f = evaluate(named(['eno1']), {}).findings.find((x) => x.ruleId === 'network.nic-names');
    expect(f?.severity).toBe('critical');
    expect(f?.overridable).toBe(false);
    expect(evaluate(named(FULL), {}).findings.some((x) => x.ruleId === 'network.nic-names')).toBe(
      false,
    );
  });

  it('rejects invalid names in imported files', () => {
    for (const bad of ['eth0.20', '1eth', 'a-very-long-interface-name', 'en p1']) {
      expect(ProjectConfigSchema.safeParse(named([bad])).success, bad).toBe(false);
    }
    expect(ProjectConfigSchema.safeParse(named(FULL)).success).toBe(true);
  });
});

describe('names in generated output', () => {
  it('uses the names in /etc/network/interfaces and the bond members', () => {
    const c = named(FULL);
    const plan = planNetwork(c);
    const text = renderInterfaces(c, plan, allNodes(c)[0]!);
    expect(text).toContain('iface enp65s0f0np0 inet manual');
    expect(text).toMatch(/bond-slaves .*enp65s0f0np0/);
    expect(text).not.toMatch(/\bnic\d\b/);
    expect(text).toContain('verify them with `ip -br link`');
  });

  it('lists only the unnamed NICs in the header', () => {
    const c = named([], ['eno1', 'eno2']);
    const text = renderInterfaces(c, planNetwork(c), allNodes(c)[0]!);
    expect(text).toContain('# Replace nic2, nic3, nic4, nic5 with');
  });

  it('uses the names as mesh ports in FRR', () => {
    const c = cleanConfig({
      network: {
        nicGroups: [
          { count: 2, speed: '1G', names: ['eno1', 'eno2'] },
          { count: 2, speed: '25G', names: ['ens1f0', 'ens1f1'] },
        ],
      },
      storage: { storageTopology: 'full-mesh', meshMode: 'frr-openfabric' },
    });
    const plan = planNetwork(c);
    expect(plan.mesh?.ports).toEqual(['ens1f0', 'ens1f1']);
    const frr = renderFrr(plan, allNodes(c)[0]!);
    expect(JSON.stringify(frr)).toContain('interface ens1f0');
  });

  it('adapts the checklist step to the naming state', () => {
    const step = (c: ProjectConfig) =>
      generateChecklist(c).find((s) => s.id === 'network.pinning')!;
    expect(step(cleanConfig()).title).toBe('Pin NIC names');
    expect(step(named(FULL)).title).toBe('Verify NIC names');
    expect(step(named(FULL)).detail).toContain('eno1, eno2, enp65s0f0np0');
    expect(step(named([])).title).toBe('Map the remaining NIC names');
  });
});

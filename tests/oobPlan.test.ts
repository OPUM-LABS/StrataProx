// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { oobCables, oobPlan } from '../src/engine/oobPlan.ts';
import { switchPortPlan } from '../src/engine/switchPortPlan.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;

describe('out-of-band management', () => {
  it('gives every server a BMC with its own host number, and each switch a management port', () => {
    const c = sample('ceph-3-node');
    const p = oobPlan(c);
    expect(p.placement).toBe('separate');
    const bmcs = p.ports.filter((x) => /^bmc-\d/.test(x.id));
    expect(bmcs.map((x) => x.address)).toEqual(['10.10.99.11', '10.10.99.12', '10.10.99.13']);
    const sw = p.ports.filter((x) => x.id.startsWith('switch-'));
    expect(sw.map((x) => x.address)).toEqual(['10.10.99.2', '10.10.99.3']);
    expect(new Set(p.ports.map((x) => x.address)).size).toBe(p.ports.length);
    expect(p.ports.every((x) => x.switch === null && x.cabled)).toBe(true);
  });

  it('counts both controllers of a SAN', () => {
    const p = oobPlan(sample('san-4-node'));
    const san = p.ports.filter((x) => x.id.startsWith('san-'));
    expect(san).toHaveLength(2);
    expect(san.map((x) => x.port)).toEqual(['Controller A', 'Controller B']);
  });

  it('puts the ports on the cluster switches when shared, and manages the switches in-band', () => {
    const c = sample('san-4-node');
    c.network.oob.placement = 'shared';
    const p = oobPlan(c);
    expect(p.ports.filter((x) => x.id.startsWith('switch-')).every((x) => !x.cabled)).toBe(true);
    const ports = switchPortPlan(c, planNetwork(c));
    const a = ports.switches[0]!;
    expect(a.oob).toBeGreaterThan(0);
    expect(a.total).toBe(a.rows.length + a.oob);
    expect(ports.switches.reduce((s, x) => s + x.oob, 0)).toBe(oobCables(p));
  });

  it('adds a management switch and cables to the parts list', () => {
    const c = sample('ceph-3-node');
    const ids = (cfg: ProjectConfig) => billOfMaterials(cfg, planNetwork(cfg)).map((l) => l.id);
    const remote = (cfg: ProjectConfig) =>
      billOfMaterials(cfg, planNetwork(cfg)).some((l) => l.group !== 'servers' && l.reason.includes('remote maintenance')); // prettier-ignore
    expect(ids(c)).toContain('oob-switch');
    expect(remote(c)).toBe(true);
    c.network.oob.placement = 'shared';
    expect(ids(c)).not.toContain('oob-switch');
    expect(remote(c)).toBe(true);
    c.network.oob.placement = 'none';
    expect(remote(c)).toBe(false);
    expect(oobPlan(c).ports.every((x) => x.address === null)).toBe(true);
  });

  it('lists the addresses in the firmware step', () => {
    const c = sample('ceph-3-node');
    const step = generateChecklist(c, planNetwork(c)).find((s) => s.id === 'prep.firmware')!;
    expect(step.commands).toContain('10.10.99.11');
    expect(step.detail).toContain('10.10.99.0/24');
    c.network.oob.placement = 'none';
    expect(
      generateChecklist(c, planNetwork(c)).find((s) => s.id === 'prep.firmware')!.commands,
    ).toBeUndefined();
  });

  it('reports lost BMC access when the shared switch fails', () => {
    const c = sample('ceph-3-node');
    const texts = () =>
      simulateFailure(c, planNetwork(c), { kind: 'switch', index: 0 }).effects.map((e) => e.text);
    expect(texts().some((x) => x.includes('Out-of-band'))).toBe(false);
    c.network.oob.placement = 'shared';
    expect(texts().find((x) => x.includes('Out-of-band'))).toContain('pve1');
  });
});

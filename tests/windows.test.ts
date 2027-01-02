// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { DATACENTER_FROM, windowsLicensing } from '../src/model/windowsLicensing.ts';
import type { ProjectConfig, WindowsConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const plan = (windows: Partial<WindowsConfig>, cores = 16, sockets = 1): ProjectConfig => {
  const c = cleanConfig({
    cluster: { nodeCount: 3, compute: { socketsPerNode: sockets, coresPerSocket: cores } },
  });
  Object.assign(c.windows, windows);
  return c;
};
const total = (...a: Parameters<typeof plan>) => windowsLicensing(plan(...a))!.total;
const rules = (c: ProjectConfig) => evaluate(c, {}).findings.map((f) => f.ruleId);
const step = (c: ProjectConfig, id: string) => {
  const p = buildDeploymentPlan(c, planNetwork(c));
  return [...p.prepare, ...p.operate].find((s) => s.id === id);
};

describe('Windows Server licences', () => {
  it('licenses every core of every server, with the minimums', () => {
    expect(windowsLicensing(plan({}))).toBeNull();
    expect(total({ vms: 2 })).toBe(3 * 16);
    expect(total({ vms: 2 }, 8)).toBe(3 * 16); // 16 per server
    expect(total({ vms: 2 }, 4, 4)).toBe(3 * 32); // 8 per CPU
    expect(total({ vms: 2 }, 24, 2)).toBe(3 * 48);
    expect(total({ vms: 2 }, 0)).toBeNull();
  });

  it('covers two VMs per set with Standard, any number with Datacenter', () => {
    expect(total({ vms: 5 })).toBe(3 * 16 * 3);
    expect(total({ vms: 50, edition: 'datacenter' })).toBe(3 * 16);
    expect(total({ vms: 6, maxPerServer: 3 })).toBe(3 * 16 * 2);
    expect(DATACENTER_FROM).toBe(11);
  });

  it('counts by VM only with a subscription or Software Assurance', () => {
    const byVm = { vms: 3, basis: 'vms', vcpusPerVm: 4 } as const;
    expect(total({ ...byVm, channel: 'subscription' })).toBe(24);
    expect(total({ ...byVm, vms: 1, channel: 'subscription' })).toBe(16);
    expect(total({ ...byVm, channel: 'volume' })).toBe(3 * 16 * 2);
  });

  it('warns about KMS with too few servers and licences that end with a failure', () => {
    expect(rules(plan({ vms: 4, activation: 'kms' }))).toContain('windows.kms-count');
    expect(rules(plan({ vms: 5, activation: 'kms' }))).not.toContain('windows.kms-count');
    expect(rules(plan({ vms: 4, activation: 'kms', channel: 'oem' }))).not.toContain(
      'windows.kms-count',
    );
    expect(rules(plan({ vms: 6, maxPerServer: 2 }))).toContain('windows.after-failure');
    expect(rules(plan({ vms: 6, maxPerServer: 3 }))).not.toContain('windows.after-failure');
  });

  it('lists them in the parts list and the steps', () => {
    const c = plan({ vms: 4, cals: 30, rdsCals: 5, channel: 'oem' });
    const bom = billOfMaterials(c, planNetwork(c));
    expect(bom.find((l) => l.id === 'windows-cores')?.count).toBe(96);
    expect(bom.find((l) => l.id === 'windows-cals')?.count).toBe(30);
    expect(bom.find((l) => l.id === 'windows-rds')?.count).toBe(5);
    expect(step(c, 'prep.windows-licences')!.detail).toContain('96 core licences');
    expect(step(c, 'operate.windows-activation')!.commands).toContain('KEY-ON-THE-STICKER');
    expect(step(plan({}), 'operate.windows-activation')).toBeUndefined();
  });
});

describe('moving from Hyper-V', () => {
  it('has its own steps, in order, without those of VMware', () => {
    const c = plan({});
    c.migration.source = 'hyperv';
    c.migration.vsan = true;
    const ids = buildDeploymentPlan(c, planNetwork(c)).operate.map((s) => s.id);
    expect(ids.filter((i) => i.startsWith('migrate.'))).toEqual([
      'migrate.inventory',
      'migrate.hyperv-prepare',
      'migrate.hyperv-connect',
      'migrate.pilot',
      'migrate.hyperv-waves',
      'migrate.hyperv-after',
      'migrate.hyperv-finish',
    ]);
    expect(rules(c)).not.toContain('migration.vsan');
    expect(step(c, 'migrate.pilot')!.title).toMatch(/^Hyper-V/);
    expect(step(c, 'migrate.hyperv-waves')!.commands).toContain('D:\\export');
  });
});

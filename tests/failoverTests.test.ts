// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { failoverTests } from '../src/engine/failoverTests.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;
const tests = (c: ProjectConfig) => failoverTests(c, planNetwork(c));
const ids = (c: ProjectConfig) => tests(c).map((s) => s.id);
const find = (c: ProjectConfig, id: string) => tests(c).find((s) => s.id === id)!;

describe('failover tests', () => {
  it('open the Verify stage, before the restore test', () => {
    const c = sample('ceph-3-node');
    const validate = generateChecklist(c, planNetwork(c)).filter((s) => s.phase === 'validate');
    expect(validate.map((s) => s.id)).toEqual([
      'validate.fail-switch-a',
      'validate.fail-switch-b',
      'validate.fail-server',
      'validate.fail-osd',
      'validate.fail-bond-bond0',
      'validate.fail-bond-bond1',
      'validate.restore',
      'validate.document',
    ]);
  });

  it('expect what the simulation reports', () => {
    const a = find(sample('ceph-3-node'), 'validate.fail-switch-a');
    expect(a.detail).toContain('Expect: bond0 runs on 1 of 2 ports');
    expect(a.detail).toContain('Corosync keeps quorum over nic1.');
    expect(a.detail).toContain('both Corosync links are connected');
    expect(a.commands).toContain('corosync-cfgtool -s');
  });

  it('test no Corosync rings, Ceph or HA the plan does not have', () => {
    for (const s of SAMPLES) {
      const c = s.build().config;
      const plan = planNetwork(c);
      const rings = plan.assignments.filter((a) => a.role.startsWith('corosync')).length;
      const cluster = c.cluster.deployment === 'cluster';
      for (const step of failoverTests(c, plan)) {
        const text = `${step.detail}\n${step.commands ?? ''}`;
        if (rings < 2) expect(text, `${s.id} ${step.id}`).not.toContain('both Corosync links');
        if (!cluster) expect(text).not.toMatch(/corosync|pvecm/);
        if (c.storage.primary !== 'ceph') expect(text).not.toMatch(/ceph/i);
        if (!(cluster && c.cluster.haRequired)) expect(text).not.toContain('ha-manager');
      }
      expect(ids(c).includes('validate.fail-mesh')).toBe(plan.mesh !== undefined);
      expect(ids(c).includes('validate.fail-osd')).toBe(c.storage.primary === 'ceph');
    }
  });

  it('leave out failures that are an outage by design', () => {
    const standalone = sample('standalone');
    expect(ids(standalone)).not.toContain('validate.fail-server');
    standalone.network.switch.redundantSwitches = false;
    expect(ids(standalone).some((id) => id.startsWith('validate.fail-switch'))).toBe(false);
    const homelab = sample('homelab-2-node');
    homelab.cluster.qdevice = 'none';
    expect(ids(homelab)).not.toContain('validate.fail-server');
  });

  it('watch from a server that stays up, or from the console when management is down', () => {
    const c = sample('ceph-3-node');
    expect(find(c, 'validate.fail-server').commands!.split('\n')[0]).toBe('# on pve2');
    // Management runs on nic1, a single port cabled to Switch B.
    expect(find(c, 'validate.fail-switch-b').commands!.split('\n')[0]).toBe(
      '# on pve1, at its screen or its remote maintenance (management is down)',
    );
    expect(find(c, 'validate.fail-switch-a').commands!.split('\n')[0]).toBe('# on pve1');
  });

  it('check the mesh by its routing and the peer address', () => {
    const c = sample('mesh-3-node');
    const step = find(c, 'validate.fail-mesh');
    expect(step.commands).toContain("vtysh -c 'show openfabric topology'");
    expect(step.commands).toContain('ping -c 3 10.10.30.12');
    c.storage.meshMode = 'routed-simple';
    // Without rerouting the cable is an outage by design: no test, the rules flag it.
    expect(ids(c)).not.toContain('validate.fail-mesh');
  });

  it('test the boot disk by its layout when there is no Ceph', () => {
    const c = sample('san-4-node');
    expect(find(c, 'validate.fail-boot-disk').commands).toContain('zpool offline rpool <DISK>');
    c.storage.bootDisk = 'hw-raid';
    expect(find(c, 'validate.fail-boot-disk').commands).toBeUndefined();
    c.storage.bootDisk = 'single';
    expect(ids(c)).not.toContain('validate.fail-boot-disk');
  });
});

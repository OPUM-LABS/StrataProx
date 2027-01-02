// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { buildDeploymentPlan, planProgress } from '../src/engine/deploymentPlan.ts';
import { exportFiles } from '../src/engine/exportBundle.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { DEFAULT_OPERATIONS, ProjectConfigSchema } from '../src/model/schema.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;
const operate = (c: ProjectConfig) => buildDeploymentPlan(c, planNetwork(c)).operate;
const ids = (c: ProjectConfig) => operate(c).map((s) => s.id);
const step = (c: ProjectConfig, id: string) => operate(c).find((s) => s.id === id)!;

describe('the Operation page', () => {
  it('holds every routine of the operate phase, each with its interval', () => {
    for (const s of SAMPLES) {
      const c = s.build().config;
      const phase = generateChecklist(c, planNetwork(c)).filter((x) => x.phase === 'operate');
      const after = ['security.2fa', 'ha.resources'];
      expect(ids(c).filter((id) => !after.includes(id)), s.id).toEqual(phase.map((x) => x.id)); // prettier-ignore
      // One-time steps come first, then routines, each with an interval.
      const oneTime = operate(c).filter((x) => !x.every);
      const ha = c.cluster.haRequired && c.cluster.deployment === 'cluster';
      expect(oneTime.map((x) => x.id)).toEqual([
        ...['operate.firewall-on', 'security.2fa'],
        ...(c.notifications.channel !== 'none' ? ['operate.test-message'] : []),
        ...(ha ? ['ha.resources'] : []),
      ]);
      expect(operate(c)[0]!.id).toBe('operate.firewall-on');
    }
  });

  it('follows the plan: Ceph, backups and HA only where they are planned', () => {
    expect(ids(sample('ceph-3-node'))).toEqual([
      'operate.firewall-on',
      'security.2fa',
      'operate.test-message',
      'ha.resources',
      'operate.updates',
      'operate.backup-check',
      'operate.pbs-check',
      'operate.restore-test',
      'operate.ceph-health',
      'operate.disk-health',
      'operate.capacity',
      'operate.lifecycle',
    ]);
    // On a cluster that ran before, nobody asks for them.
    const used = sample('ceph-3-node');
    used.meta.running = true;
    expect(ids(used)).not.toContain('security.2fa');
    expect(ids(used)).not.toContain('ha.resources');
    const standalone = ids(sample('standalone'));
    expect(standalone).not.toContain('operate.ceph-health');
    expect(standalone).not.toContain('operate.capacity');
    const none = sample('san-4-node');
    none.backup.solution = 'none';
    expect(ids(none)).not.toContain('operate.backup-check');
    expect(ids(none)).not.toContain('operate.restore-test');
  });

  it('takes the update and restore test intervals from the project', () => {
    const c = sample('ceph-3-node');
    expect(step(c, 'operate.updates').every).toBe('month');
    expect(step(c, 'operate.restore-test').every).toBe('quarter');
    c.operations = { updateEvery: 'week', restoreTestEvery: 'year' };
    expect(step(c, 'operate.updates').every).toBe('week');
    expect(step(c, 'operate.restore-test').every).toBe('year');
  });

  it('updates with maintenance mode and noout only where HA and Ceph exist', () => {
    const ceph = step(sample('ceph-3-node'), 'operate.updates').commands!;
    expect(ceph).toContain('ha-manager crm-command node-maintenance enable pve1');
    expect(ceph).toContain('ceph osd set noout');
    const single = step(sample('standalone'), 'operate.updates');
    expect(single.commands).not.toMatch(/ha-manager|ceph/);
    expect(single.detail).toMatch(/maintenance window/);
  });

  it('uses the plan’s own numbers', () => {
    // 3 × 4 × 3.84 TB with 3 copies and as many servers as copies: one OSD lost of four.
    expect(step(sample('ceph-3-node'), 'operate.ceph-health').detail).toContain('below 64 %');
    expect(step(sample('ceph-3-node'), 'operate.capacity').detail).toMatch(/below \d+ GB/);
  });

  it('does not count in the progress of the plan, and goes into the ZIP', () => {
    const c = sample('ceph-3-node');
    const plan = buildDeploymentPlan(c, planNetwork(c));
    const state = Object.fromEntries(plan.operate.map((s) => [s.key, true]));
    // The page Operation has them; the plan is done without.
    expect(planProgress(plan, state).done).toBe(0);
    const project = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build();
    // The routines carry no files yet; the folder appears once items 3–6 add some.
    expect(exportFiles(project).some((f) => f.path.includes('/5-operate/'))).toBe(false);
  });

  it('loads older projects with the default intervals', () => {
    const c = structuredClone(sample('standalone')) as Partial<ProjectConfig>;
    delete c.operations;
    const parsed = ProjectConfigSchema.safeParse(c);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.operations).toEqual(DEFAULT_OPERATIONS);
  });
});

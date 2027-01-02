// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { buildDeploymentPlan, planProgress } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { liveWarnings, operationOf, problemsOf, unknownOf } from '../src/lib/operation.ts';
import { parseHash, toHash } from '../src/lib/hashNav.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

const NOW = Date.parse('2026-12-22T12:30:00Z');
const well = (s: Raw) => {
  s.collectedAt = '2026-12-22T02:30:00Z';
  s.checks.corosync = 'nodeid:          2:	connected';
  s.operations.backups = [{ end: NOW / 1000 - 9 * 3600, guest: null, result: 'ok' }];
};
const read = (change: (s: Raw, i: number) => void = () => {}) =>
  Object.fromEntries(
    fakeCluster((s, i) => {
      well(s);
      change(s, i);
    }).map((s, i) => [String(i + 1), factsOf(s as never)]),
  ) as Record<string, ServerFacts>;
const config = (() => {
  const r = importCluster(fakeCluster(well) as never, createDefaultProject());
  if (!r.ok) throw new Error('import');
  return r.project.config;
})();

describe('how the cluster is', () => {
  it('finds nothing wrong with a healthy one', () => {
    const o = operationOf({ config, servers: read() }, NOW, 'en');
    expect(o).toMatchObject({ readAt: '2026-12-22T02:30:00Z', stale: false });
    expect(problemsOf(o)).toEqual([]);
    expect(o.health.length).toBeGreaterThan(3);
  });

  it('says what is wrong, and when the read is too old to tell', () => {
    const servers = read((s) => {
      s.storage.cephStatus.health.status = 'HEALTH_ERR';
      s.operations.backups[0].result = 'failed';
    });
    const o = operationOf({ config, servers }, NOW, 'en');
    expect(problemsOf(o).map((l) => l.text)).toEqual([
      // What is broken comes before what is missing.
      'Ceph is not healthy: HEALTH_ERR',
      expect.stringMatching(/^pve1: the last backup failed/),
      expect.stringMatching(/^pve2: the last backup failed/),
      expect.stringMatching(/^pve3: the last backup failed/),
    ]);
    expect(operationOf({ config, servers }, NOW + 3 * 86_400_000, 'en').stale).toBe(true);
    expect(operationOf({ config, servers: {} }, NOW, 'en')).toEqual({
      ...{ readAt: '', stale: false, backups: [], health: [] },
    });
  });

  it('looks at the cluster as it runs, not at a change or an edit of the design', () => {
    const target = structuredClone(config);
    target.cluster.nodeCount = 4;
    const change = { name: 'x', startedAt: '2026-12-22T12:00:00Z', before: config };
    const servers = read();
    const missing = (p: Parameters<typeof operationOf>[0]) =>
      problemsOf(operationOf(p, NOW, 'en')).map((l) => l.text);
    // Not in the cluster is not the same as offline.
    expect(missing({ config: target, servers })).toEqual([]);
    const unknown = unknownOf(operationOf({ config: target, servers }, NOW, 'en'));
    expect(unknown.map((l) => l.text)).toContain('Not in the cluster yet: pve4');
    expect(missing({ config: target, servers, change })).toEqual([]);
    expect(missing({ config: target, servers, asRuns: config })).toEqual([]);
  });

  it('adds what the review finds on the servers, but nothing twice', () => {
    const servers = read((s) => {
      s.storage.cephStatus.health.status = 'HEALTH_WARN';
      s.operations.services =
        'Id=pveproxy.service\nActiveState=failed\nSubState=failed\nNRestarts=0';
    });
    const { findings } = evaluate(config, {}, undefined, 'en', servers, []);
    const ids = liveWarnings(findings).map((f) => f.ruleId);
    expect(findings.map((f) => f.ruleId)).toContain('live.ceph-health');
    expect(ids).toContain('live.services');
    expect(ids).not.toContain('live.ceph-health');
    expect(ids.every((id) => id.startsWith('live.'))).toBe(true);
  });
});

describe('the Operation page', () => {
  it('has an address of its own, also for links to the stage it was before', () => {
    expect(toHash({ view: 'operation' })).toBe('#/operation');
    expect(parseHash('#/operation')).toEqual({ view: 'operation' });
    expect(parseHash('#/output/operate')).toEqual({ view: 'operation' });
  });

  it('is no part of the progress of the deployment plan', () => {
    const c = cleanConfig();
    const plan = buildDeploymentPlan(c, planNetwork(c));
    const ticks = Object.fromEntries(plan.operate.map((s) => [s.key, true]));
    expect(planProgress(plan, ticks).done).toBe(0);
  });

  it('never tells an imported cluster to switch on a firewall nobody has read', () => {
    const operate = (c: typeof config) => buildDeploymentPlan(c, planNetwork(c)).operate;
    const running = operate(config);
    expect(running[0]!.id).toBe('operate.firewall-check');
    expect(running[0]!.commands).toContain('pve-firewall status');
    expect(running.map((s) => s.commands ?? '').join('\n')).not.toMatch(/--enable 1/);
    const planned = operate(cleanConfig());
    expect(planned[0]!.id).toBe('operate.firewall-on');
    expect(planned.map((s) => s.id)).not.toContain('operate.firewall-check');
  });
});

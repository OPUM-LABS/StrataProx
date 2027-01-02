// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { compareProjects } from '../src/engine/compareProjects.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { parseHash, START_WITH, toHash } from '../src/lib/hashNav.ts';
import { freeName, projectCard } from '../src/lib/projectCard.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const NOW = new Date(2026, 11, 22, 12, 0);
const raw = (change: (s: Raw) => void = () => {}) =>
  fakeCluster((s) => {
    s.collectedAt = new Date(NOW.getTime() - 3_600_000).toISOString();
    s.checks.corosync = 'nodeid:          2:	connected';
    s.operations.backups = [{ end: NOW.getTime() / 1000 - 3600, guest: null, result: 'ok' }];
    change(s);
  });
const running = (change?: (s: Raw) => void): ProjectData => {
  const r = importCluster(raw(change) as never, createDefaultProject());
  if (!r.ok) throw new Error('import');
  const servers = Object.fromEntries(
    raw(change).map((s, i) => [String(i + 1), factsOf(s as never)]),
  );
  return { ...r.project, servers };
};
const card = (p: ProjectData, deploying = false) => projectCard(p, NOW, 'en', deploying);

describe('what a project card says', () => {
  it('tells a plan from one that is being set up', () => {
    const p = createDefaultProject(NOW);
    expect(card(p)).toMatchObject({ state: 'planned', inUse: false, problems: 0, due: 0 });
    const plan = buildDeploymentPlan(p.config, planNetwork(p.config));
    const begun = { ...p, checklistState: { [plan.prepare[0]!.key]: true } };
    expect(card(begun)).toMatchObject({ state: 'building', progress: { done: 1 } });
    expect(card(p, true).state).toBe('building');

    // The cluster stands with steps left, then all of them but the checks are done.
    const keys = [plan.prepare, ...plan.perNode, plan.cluster].flat().map((s) => s.key);
    const formed = { ...p, checklistState: { 'cluster.create': true, 'cluster.join': true } };
    expect(card({ ...p, checklistState: { 'cluster.create': true } }).inUse).toBe(false);
    expect(card(formed)).toMatchObject({ state: 'building', inUse: true });
    const all = { ...p, checklistState: Object.fromEntries(keys.map((k) => [k, true])) };
    expect(card(all).state).toBe('running');
    expect(card(all, true).state).toBe('building');
  });

  it('says what is wrong and due in a running cluster, but not from an old read', () => {
    const p = running();
    expect(card(p)).toMatchObject({ state: 'running', problems: 0, due: 0, stale: false });
    const bad = running((s) => (s.storage.cephStatus.health.status = 'HEALTH_ERR'));
    bad.routinesDone = { 'operate.ceph-health': '2026-12-01' };
    expect(card(bad)).toMatchObject({ problems: 1, due: 1 });
    const later = new Date(NOW.getTime() + 5 * 86_400_000);
    expect(projectCard(bad, later, 'en')).toMatchObject({ problems: 1, stale: true });
  });

  it('shows the cluster as it runs while a change is open', () => {
    const p = running();
    const config = structuredClone(p.config);
    config.cluster.nodeCount = 4;
    const change = { name: 'Add pve4', startedAt: NOW.toISOString(), before: p.config };
    const c = card({ ...p, config, change });
    expect(c.change).toBe('Add pve4');
    expect(c.config.cluster.nodeCount).toBe(3);
  });
});

describe('around it', () => {
  it('finds a free name', () => {
    expect(freeName('A', [])).toBe('A');
    expect(freeName('A', ['A', 'A 2', 'B'])).toBe('A 3');
  });

  it('has an address', () => {
    expect(toHash({ view: 'projects' })).toBe('#/projects');
    expect(parseHash('#/projects')).toEqual({ view: 'projects' });
    for (const with_ of START_WITH)
      expect(parseHash(toHash({ view: 'start', with: with_ }))).toEqual({
        view: 'start',
        with: with_,
      });
    expect(parseHash('#/start/other')).toEqual({ view: 'start' });
    // An old link to servers that are there.
    expect(parseHash('#/start/existing')).toEqual({ view: 'start', with: 'new' });
  });

  it('compares the steps of plans, not those of a running cluster', () => {
    const steps = (a: ProjectData, b: ProjectData) =>
      compareProjects(a, b)[0]!.rows.find((r) => / done$/.test(`${r.a ?? ''}${r.b ?? ''}`));
    const plan = createDefaultProject(NOW);
    expect(steps(plan, plan)?.a).toMatch(/^0 of \d+ done$/);
    expect(steps(running(), running())).toBeUndefined();
    expect(steps(running(), plan)).toMatchObject({ a: null });
  });
});

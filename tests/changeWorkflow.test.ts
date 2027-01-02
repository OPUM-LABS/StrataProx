// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { approvalOf } from '../src/engine/approval.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { exportFiles } from '../src/engine/exportBundle.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { FILED, handoverList } from '../src/lib/handover.ts';
import { asTemplate, filedBefore, isHandedOver, isInUse } from '../src/lib/inUse.ts';
import { nightReport } from '../src/lib/nightly.ts';
import { projectCard } from '../src/lib/projectCard.ts';
import { homeOfProject, type HomeInput } from '../src/lib/projectHome.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectData } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** While a change is open, the project holds its target; the cluster still runs as before it. */

const NOW = new Date('2026-12-27T12:00:00Z');
const LATER = new Date('2027-06-27T12:00:00Z');
const planOf = (p: ProjectData) =>
  buildDeploymentPlan(p.config, planNetwork(p.config), 'en', p.servers);
const empty = () =>
  createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW);

/** Set up by StrataProx, tested, signed and filed. */
function built(sample = 'ceph-3-node') {
  const store = empty();
  const s = () => store.getState();
  const project = () => pickProjectData(s());
  s().loadProject(SAMPLES.find((x) => x.id === sample)!.build(NOW));
  const plan = planOf(project());
  for (const x of [...plan.prepare, ...plan.perNode.flat(), ...plan.cluster, ...plan.verify])
    s().setChecklistStep(x.key, true);
  s().setDeployed({ at: NOW.toISOString(), complete: true });
  s().setRecordSigned('2026-12-20');
  return { s, project };
}
function imported() {
  const store = empty();
  const r = importCluster(
    fakeCluster((raw) => void Object.assign(raw as object, { collectedAt: NOW.toISOString() })),
    createDefaultProject(),
  );
  if (!('project' in r)) throw new Error('not read');
  r.project.config.meta.unread = [];
  store.getState().loadProject(r.project);
  return { s: () => store.getState(), project: () => pickProjectData(store.getState()) };
}
const scripts = (p: ProjectData) =>
  exportFiles(p, { now: NOW })
    .filter((f) => f.path.endsWith('.sh'))
    .map((f) => f.path.split('/').at(-1));

describe('while a change is open', () => {
  it('reminds of every task of the cluster as it runs', () => {
    const { s, project } = built();
    for (const r of planOf(project()).operate.filter((x) => x.every))
      s().recordRoutine(r.key, '2026-12-01');
    const due = () => nightReport(project(), LATER, 'en', (d) => d).due.map((x) => x.key);
    const before = due();
    const tile = projectCard(project(), LATER, 'en');
    expect(before.length).toBeGreaterThan(3);
    s().startChange('Other storage');
    s().updateStorage({ primary: 'zfs-replication' });
    s().updateBackup({ solution: 'none' });
    expect(due()).toEqual(before);
    const now = projectCard(project(), LATER, 'en');
    expect([now.due, now.score, now.critical]).toEqual([tile.due, tile.score, tile.critical]);
  });

  it('is a running cluster, also with a server more in the target and after it', () => {
    const { s, project } = built();
    s().startChange('A fourth server');
    s().updateCluster({ nodeCount: 4 });
    const card = projectCard(project(), NOW, 'en');
    expect([card.state, card.change]).toEqual(['running', 'A fourth server']);
    expect(card.progress.done).toBe(card.progress.total);
    s().finishChange('Before');
    const after = projectCard(project(), NOW, 'en');
    expect(after.state).toBe('running');
    expect(after.progress.done).toBe(after.progress.total);
  });

  it('is not set up again from the beginning', () => {
    const { s, project } = built();
    s().startChange('Open');
    s().resetChecklist();
    expect(isInUse(project())).toBe(true);
    s().cancelChange();
    s().resetChecklist();
    expect(isInUse(project())).toBe(false);
  });

  it('keeps the approval as long as the cluster is the one approved', () => {
    const { s, project } = built();
    s().approvePlan({ name: 'A. Muster', company: '' });
    s().startChange('Open');
    expect(approvalOf(project())!.changed).toEqual([]);
    s().updateCluster({ nodeCount: 4 });
    expect(approvalOf(project())!.changed).toEqual([]);
    s().cancelChange();
    expect(approvalOf(project())!.changed).toEqual([]);
    s().startChange('Again');
    s().updateCluster({ nodeCount: 4 });
    s().finishChange('Before');
    expect(approvalOf(project())!.changed).toContain('config.cluster.nodeCount');
  });
});

describe('after a change', () => {
  it('asks for new documents until they are filed', () => {
    const { s, project } = built();
    expect(filedBefore(project())).toBeUndefined();
    s().startChange('A fourth server');
    s().updateCluster({ nodeCount: 4 });
    s().finishChange('Before');
    expect(filedBefore(project())).toBe('A fourth server');
    // It is handed over all the same: its plan stays under the changes.
    expect(isHandedOver(project())).toBe(true);
    const filed = () => {
      const p = project();
      return handoverList({
        ...{ plan: planOf(p), ticks: p.checklistState, routinesDone: {}, findings: 0 },
        ...{ deployment: null, ready: [0, 0], signed: true, running: false, change: false },
        outdated: filedBefore(p) !== undefined,
      }).find((i) => i.id === 'filed')!.done;
    };
    expect(filed()).toBe(false);
    expect(ProjectDataSchema.parse(project()).history!.at(-1)!.unfiled).toBe(true);
    s().fileAgain();
    expect([filed(), filedBefore(project())]).toEqual([true, undefined]);
  });

  it('says nothing of it where nothing was filed', () => {
    const { s, project } = built();
    s().setRecordSigned(null);
    s().setChecklistStep(FILED, false);
    s().startChange('A fourth server');
    s().updateCluster({ nodeCount: 4 });
    s().finishChange('Before');
    expect(filedBefore(project())).toBeUndefined();
  });

  it('stands on the first page', () => {
    const input: HomeInput = {
      ...{ state: 'running', inUse: true, begun: true, problems: [], warnings: [], rounds: [] },
      ...{ readAt: NOW.toISOString(), doubt: false, design: [], failed: false, due: 0 },
      ...{ planLeft: false, loss: { open: 0, total: 9 }, refile: 'A fourth server' },
      counts: { critical: 0, warning: 0 },
    };
    expect(homeOfProject(input).next).toEqual({ kind: 'refile', change: 'A fourth server' });
    expect(homeOfProject({ ...input, refile: undefined }).next).toBeNull();
  });

  it('keeps the state before as a cluster in use, and a copy of it as a plan', () => {
    const { s } = built();
    s().startChange('A fourth server');
    s().updateCluster({ nodeCount: 4 });
    const kept = s().finishChange('Before')!;
    expect(isInUse(kept)).toBe(true);
    expect(scripts(kept)).toEqual(['strataprox-collect.sh']);
    const copy = asTemplate(kept);
    expect([copy.recordSigned, copy.checklistState]).toEqual([undefined, {}]);
    expect(projectCard(copy, NOW, 'en').state).toBe('planned');
  });
});

describe('a copy of an imported cluster', () => {
  it('has how it runs, without the open change', () => {
    const { s, project } = imported();
    const nodes = project().config.cluster.nodeCount;
    s().startChange('One more');
    s().updateCluster({ nodeCount: nodes + 1 });
    s().setChecklistStep('change.before.backup', true);
    const copy = asTemplate(project());
    expect(copy.change).toBeUndefined();
    expect(copy.config.cluster.nodeCount).toBe(nodes);
    expect(Object.keys(copy.servers)).toHaveLength(nodes);
    expect(Object.keys(copy.checklistState).filter((k) => k.startsWith('change.'))).toEqual([]);
    expect(nightReport(copy, LATER, 'en', (d) => d).stalled).toEqual([]);
    // The original goes on with it.
    expect(project().change?.name).toBe('One more');
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it, vi } from 'vitest';
import { isBuilt } from '../src/engine/changePicture.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { FILED } from '../src/lib/handover.ts';
import { isHandedOver, isInUse, isSettled, isSetUp } from '../src/lib/inUse.ts';
import { topTab } from '../src/lib/places.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { createDesignHistory } from '../src/store/designHistory.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

/** From plan to cluster: once it is set up, the design says how it runs. */

const NOW = new Date('2026-12-27T12:00:00Z');
const planOf = (s: ReturnType<ReturnType<typeof createProjectStore>['getState']>) =>
  buildDeploymentPlan(s.config, planNetwork(s.config), 'en', s.servers);
function open(deployed = true) {
  const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
  const s = () => store.getState();
  s().loadProject(SAMPLES.find((x) => x.id === 'ceph-3-node')!.build(NOW));
  if (deployed) {
    const plan = planOf(s());
    for (const x of [...plan.prepare, ...plan.perNode.flat(), ...plan.cluster]) s().setChecklistStep(x.key, true); // prettier-ignore
    s().setDeployed({ at: NOW.toISOString(), complete: true });
  }
  return { store, s, design: () => JSON.stringify(s().config) };
}

describe('the design of a cluster that is set up', () => {
  it('is edited freely as long as it is a plan', () => {
    const { s } = open(false);
    expect([isInUse(s()), isSettled(s())]).toEqual([false, false]);
    s().updateCluster({ nodeCount: 5 });
    expect(s().config.cluster.nodeCount).toBe(5);
    expect(s().held).toBeUndefined();
    // Ended early it is no cluster yet.
    s().setDeployed({ at: NOW.toISOString(), complete: false });
    s().updateCluster({ nodeCount: 4 });
    expect(s().config.cluster.nodeCount).toBe(4);
  });

  it('does not change before somebody has said what the edit is', () => {
    const { s, design } = open();
    const before = design();
    const edits = [
      () => s().updateCluster({ nodeCount: 4 }),
      () => s().updateSwitch({ redundantSwitches: !s().config.network.switch.redundantSwitches }),
      () => s().updateStorage({ primary: 'zfs-replication' }),
      () => s().setDeviceName('server-1', 'other'),
    ];
    for (const edit of edits) {
      edit();
      expect(s().held, String(edit)).toBeDefined();
      expect(design(), String(edit)).toBe(before);
      s().answerHeld('leave');
      expect(s().held).toBeUndefined();
      expect(design()).toBe(before);
    }
    expect(s().change).toBeUndefined();
  });

  it('becomes a change with the edit in it, and then goes on being edited', () => {
    const { s } = open();
    s().updateCluster({ nodeCount: 4 });
    s().answerHeld('change', 'Servers: 4');
    expect(s().change).toMatchObject({ name: 'Servers: 4' });
    expect(s().change!.before.cluster.nodeCount).toBe(3);
    expect(s().config.cluster.nodeCount).toBe(4);
    s().updateCluster({ nodeCount: 5 });
    expect(s().held).toBeUndefined();
    expect(s().config.cluster.nodeCount).toBe(5);
  });

  it('can be corrected, when it was wrong about what is there', () => {
    const { s } = open();
    s().updateCluster({ nodeCount: 4 });
    s().answerHeld('runs');
    expect(s().config.cluster.nodeCount).toBe(4);
    expect([s().change, s().asRuns, s().held]).toEqual([undefined, undefined, undefined]);
  });

  it('asks nothing for what is no work on the servers', () => {
    const { s } = open();
    s().updateMeta({ name: 'Renamed' });
    s().updateReport({ customer: 'Nord AG' });
    s().setDeviceName('switch-0', 'Core');
    s().setOrderDelivery({ note: 'ring twice' });
    expect(s().held).toBeUndefined();
    expect(s().config.meta.name).toBe('Renamed');
    expect(s().config.report.customer).toBe('Nord AG');
  });

  it('does not wait in the saved project, nor in another one', () => {
    const { s } = open();
    s().updateCluster({ nodeCount: 4 });
    expect(pickProjectData(s())).not.toHaveProperty('held');
    s().loadProject(SAMPLES[0]!.build(NOW));
    expect(s().held).toBeUndefined();
  });

  it('is not changed by undoing what was edited before', () => {
    const { store, s, design } = open(false);
    let time = NOW.getTime();
    const history = createDesignHistory(store, () => 'cluster', () => new Date((time += 5000))); // prettier-ignore
    s().updateCluster({ nodeCount: 4 });
    expect(history.view().count).toBe(1);
    s().setDeployed({ at: NOW.toISOString(), complete: true });
    const before = design();
    expect(history.undo()).toBeNull();
    expect(design()).toBe(before);
  });

  it('gets its solutions as changes', () => {
    const { s } = open();
    const { findings } = evaluate(s().config, {}, undefined, 'en');
    const f = findings.find((x) => x.ruleId === 'ceph.min-nodes')!;
    const [fix] = fixesFor(pickProjectData(s()), f);
    expect(fix?.asChange).toBe(true);
    s().solve(fix!.config, 'A fourth server');
    expect(s().change?.name).toBe('A fourth server');
    expect(s().config.cluster.nodeCount).toBe(4);
  });

  it('has its pages for a single server too, which nobody has read yet', () => {
    const { s } = open(false);
    s().loadProject(SAMPLES.find((x) => x.id === 'standalone')!.build(NOW));
    const built = () => isBuilt(s().config, s().servers, s().checklistState, s().deployed);
    expect(built()).toBe(false);
    s().setDeployed({ at: NOW.toISOString(), complete: true });
    expect(built()).toBe(true);
  });

  it('is a plan again when it is set up from the beginning', () => {
    const { s } = open();
    s().resetChecklist();
    expect(isInUse(s())).toBe(false);
    s().updateCluster({ nodeCount: 4 });
    expect(s().config.cluster.nodeCount).toBe(4);
  });
});

describe('the plan of a deployment that has ended', () => {
  it('ends with the last step that sets something up; checks and tests come later', () => {
    const { s } = open(false);
    const plan = planOf(s());
    expect(isSetUp(plan, {})).toBe(false);
    const steps = [...plan.perNode.flat(), ...plan.cluster].filter((x) => x.kind !== 'check');
    const ticks = Object.fromEntries(steps.map((x) => [x.key, true]));
    expect(isSetUp(plan, ticks)).toBe(true);
    expect(isSetUp(plan, { ...ticks, [steps.at(-1)!.key]: false })).toBe(false);
  });

  it('goes under the changes once it is handed over', () => {
    const { s } = open();
    expect(isHandedOver(s())).toBe(false);
    s().setRecordSigned('2026-12-27');
    s().setChecklistStep(FILED, true);
    expect(isHandedOver(s())).toBe(true);
    const tab = (t: 'overview' | 'export') => topTab({ view: 'output', tab: t }, isHandedOver(s()));
    expect([tab('overview'), tab('export')]).toEqual(['change', 'docs']);
  });

  it('has no open steps again after a change was finished', () => {
    const { s } = open();
    const open1 = () => [...planOf(s()).perNode.flat(), ...planOf(s()).cluster].filter((x) => x.kind !== 'check' && !s().checklistState[x.key]).length; // prettier-ignore
    expect(open1()).toBe(0);
    s().updateCluster({ nodeCount: 4 });
    s().answerHeld('change', 'Fourth');
    expect(open1()).toBeGreaterThan(0);
    s().finishChange('Before');
    expect(s().config.cluster.nodeCount).toBe(4);
    expect(open1()).toBe(0);
    expect(isSettled(s())).toBe(true);
  });
});

describe('the name of whoever did a task', () => {
  it('is only the one of the login where nobody was asked, never one the browser remembers', async () => {
    const kept = new Map([['strataprox:recorded-by', 'Nina']]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => kept.get(k) ?? null,
      setItem: (k: string, v: string) => void kept.set(k, v),
      removeItem: (k: string) => void kept.delete(k),
    });
    vi.resetModules();
    const m = await import('../src/lib/recordedBy.ts');
    // What an earlier version kept is gone.
    expect([...kept.keys()]).toEqual([]);
    expect([m.signedInAs(), m.recordedBy()]).toEqual(['', '']);
    m.rememberRecordedBy('Max');
    // In a field that shows it, but not with a click.
    expect([m.signedInAs(), m.recordedBy()]).toEqual(['', 'Max']);
    m.calledNow('admin');
    expect(m.signedInAs()).toBe('');
    m.calledNow('Eva');
    expect([m.signedInAs(), m.recordedBy()]).toEqual(['Eva', 'Eva']);
    vi.unstubAllGlobals();
  });

  it('can be taken out, and what was done stays', () => {
    const { s } = open();
    const task = (id: string, who: string) => s().recordRoutine(id, '2026-12-27', { title: id, who }); // prettier-ignore
    task('operate.updates', 'Nina');
    task('operate.firewall', 'Eva');
    s().forgetName('Nina');
    expect(s().taskLog!.map((e) => [e.title, e.who])).toEqual([['operate.updates', ''], ['operate.firewall', 'Eva']]); // prettier-ignore
  });

  it('has its texts in both languages', () => {
    for (const l of ['en', 'de'] as const) {
      expect(MESSAGES[l].output.view.ended.title('prod', '27 Dec 2026')).toMatch(/prod.*2026/);
      expect(MESSAGES[l].output.operation.log.forget('Nina')).toContain('Nina');
    }
  });
});

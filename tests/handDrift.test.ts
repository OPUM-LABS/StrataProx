// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { scriptOfDesign } from '../src/engine/scriptOfDesign.ts';
import { handScripts, hasRun, noted, toRunAgain } from '../src/lib/handDrift.ts';
import { isInUse, isSettled } from '../src/lib/inUse.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { sayInUse } from '../src/store/endSetup.ts';
import { createProjectStore, pickProjectData, projectStore } from '../src/store/projectStore.ts';

/** Until the deployment has ended, whatever is to be different is an edit of the design. */

const NOW = new Date('2026-12-27T12:00:00Z');
const design = (): ProjectConfig => SAMPLES.find((x) => x.id === 'ceph-3-node')!.build(NOW).config;
const planOf = (c: ProjectConfig, locale: 'en' | 'de' = 'en') =>
  buildDeploymentPlan(c, planNetwork(c), locale, {});
const scriptsOf = (c: ProjectConfig) => handScripts(planOf(c));
const ticked = (c: ProjectConfig, ...keys: string[]) =>
  Object.fromEntries(
    scriptsOf(c)
      .filter((s) => keys.includes(s.key))
      .flatMap((s) => s.steps.map((x) => [x.key, true])),
  );
const NEVER: ReadonlySet<string> = new Set();
const keys = (c: ProjectConfig, ran: Record<string, string>) =>
  toRunAgain(scriptsOf(c), c, ran).map((s) => s.key);

describe('a deployment by hand', () => {
  it('knows every script and its steps', () => {
    const list = scriptsOf(design());
    expect(list.map((s) => s.key)).toEqual(['setup@1', 'setup@2', 'setup@3', 'backup', 'cluster']);
    for (const s of list) expect(s.steps.length, s.key).toBeGreaterThan(0);
  });

  it('names the scripts an edit has changed since they ran, and only those', () => {
    const c = design();
    const ran = noted(scriptsOf(c), ticked(c, 'setup@1', 'setup@2'), c, {}, NEVER);
    expect(Object.keys(ran)).toEqual(['setup@1', 'setup@2']);
    expect(keys(c, ran)).toEqual([]);
    const edited = structuredClone(c);
    edited.network.jumboFramesStorage = !c.network.jumboFramesStorage;
    // The third one has not run yet: it gets the new design anyway.
    expect(keys(edited, ran)).toEqual(['setup@1', 'setup@2']);
    // Put back as it was, nothing has to run again.
    expect(keys(structuredClone(c), ran)).toEqual([]);
  });

  it('notices what only the cluster script does', () => {
    const c = design();
    const all = ['setup@1', 'setup@2', 'setup@3', 'backup', 'cluster'];
    const ran = noted(scriptsOf(c), ticked(c, ...all), c, {}, NEVER);
    const edited = structuredClone(c);
    edited.notifications.mailto = 'it@example.com';
    expect(keys(edited, ran)).toEqual(['cluster']);
  });

  it('takes a script as run again once its open steps are ticked, not before', () => {
    const c = design();
    const ticks = ticked(c, 'setup@1');
    const ran = noted(scriptsOf(c), ticks, c, {}, NEVER);
    const edited = structuredClone(c);
    edited.network.jumboFramesStorage = !c.network.jumboFramesStorage;
    const list = scriptsOf(edited);
    const through = new Set(list.filter((s) => hasRun(s, ticks)).map((s) => s.key));
    // Through before the edit as after it: nothing says that it ran.
    expect(through.has('setup@1')).toBe(true);
    expect(noted(list, ticks, edited, ran, through)).toBe(ran);
    const again = noted(list, ticked(edited, 'setup@1'), edited, ran, NEVER);
    expect(again['setup@1']).toBe(scriptOfDesign(edited, 'setup', 1));
    expect(keys(edited, again)).toEqual([]);
    // Set up from the beginning: what ran is of before.
    expect(noted(list, {}, edited, ran, NEVER)).toEqual({});
  });

  it('is the same in every language and with whatever was read', () => {
    const c = design();
    expect(scriptOfDesign(c, 'cluster')).toMatch(/^[0-9a-f]{16}$/);
    expect(scriptOfDesign(c, 'setup', 9)).toBe('');
    expect(handScripts(planOf(c, 'de')).map((s) => s.key)).toEqual(scriptsOf(c).map((s) => s.key));
  });
});

describe('the end of a deployment', () => {
  it('comes when somebody says that the cluster is in use', () => {
    const s = () => projectStore.getState();
    s().loadProject(SAMPLES.find((x) => x.id === 'ceph-3-node')!.build(NOW));
    s().setRanWith({ cluster: '0123456789abcdef' });
    expect(isInUse(s())).toBe(false);
    const plan = planOf(s().config);
    sayInUse(plan, 'en');
    expect([isInUse(s()), isSettled(s()), s().ranWith]).toEqual([true, true, undefined]);
    for (const x of plan.cluster)
      expect(s().checklistState[x.key], x.key).toBe(x.kind === 'check' ? undefined : true);
  });

  it('is not taken back by cancelling a repair that was open meanwhile', () => {
    const store = createProjectStore(
      { getItem: () => null, setItem: () => {}, removeItem: () => {} },
      () => NOW,
    );
    const s = () => store.getState();
    s().loadProject(SAMPLES.find((x) => x.id === 'ceph-3-node')!.build(NOW));
    s().startChange('pve2 is dead', { repair: { kind: 'server', node: 2 } });
    s().setDeployed({ at: NOW.toISOString(), complete: true });
    s().cancelChange();
    const { config } = pickProjectData(s());
    expect([config.meta.mode, config.install.done]).toEqual(['existing', true]);
  });
});

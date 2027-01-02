// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { renderClusterScript } from '../src/engine/clusterScript.ts';
import { buildDeploymentPlan, type DeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { renderPbsScript } from '../src/engine/pbsScript.ts';
import { provenKeys, stepsDoneIn, tellsSteps } from '../src/engine/scriptSteps.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { planNext, type PlanNextInput } from '../src/lib/planNext.ts';
import type { Deployment, DeployRun } from '../src/lib/serviceTypes.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const run = (n: number, r: Partial<DeployRun>): DeployRun => ({
  n,
  server: 1,
  step: 'setup',
  apply: true,
  at: '',
  end: 'x',
  result: 'ok',
  refused: null,
  detail: '',
  ...r,
});
const deployment = (runs: DeployRun[]): Deployment => ({
  project: 'Test',
  cluster: 'test',
  createdAt: '',
  publicKey: '',
  open: true,
  servers: [1, 2].map((index) => ({
    index,
    hostname: `node${index}`,
    address: `192.0.2.${index}`,
    fingerprint: 'SHA256:x',
  })),
  runs,
});

describe('steps the output of a script shows as done', () => {
  for (const locale of ['en', 'de'] as const)
    it(`takes a section with a problem or something left out as open (${locale})`, () => {
      const e = MESSAGES[locale].engine;
      const s = e.script.sections;
      const out = [
        `== ${s.repos} ==`,
        '= x',
        `== ${s.upgrade} ==`,
        e.script.msg.upgradeHint,
        `== ${s.hosts} ==`,
        '> run',
        '! something',
        `== ${s.nics} ==`,
        '= y',
      ].join('\r\n');
      expect(stepsDoneIn('setup', out)).toEqual(['repos.configure', 'network.pinning']);
      const c = e.clusterScript;
      const later = [
        `== ${c.sections.admins} ==`,
        `== ${c.sections.sdn} ==`,
        `== ${c.sections.notifications} ==`,
        `== ${c.sections.ssh} ==`,
        `== ${c.sections.shares} ==`,
        `== ${c.sections.firewall} ==`,
        c.msg.later,
        '  pveum passwd someone@pve',
        `  ${c.later.sdn}`,
        `  ${c.later.notify}`,
        `  ${c.later.sshKeys('192.0.2.1')}`,
        `  ${c.later.storage('nas1')}`,
      ].join('\n');
      expect(stepsDoneIn('cluster', later)).toEqual(['security.firewall']);
    });

  for (const [locale, { engine: e }] of Object.entries(MESSAGES))
    it(`leaves the steps open that a refusal is about (${locale})`, () => {
      const { sections, msg } = e.script;
      const ran = (...parts: string[]) =>
        [
          ...[sections.repos, sections.upgrade, sections.nics, sections.network].map((s) => `== ${s} ==`), // prettier-ignore
          msg.settled,
          msg.stillOpen.replace('%s', parts.join(', ')),
        ].join('\n');
      const { updates, network, restart } = msg.open;
      expect(stepsDoneIn('setup', ran(updates))).toEqual(['repos.configure', 'network.pinning', 'network.deploy']); // prettier-ignore
      expect(stepsDoneIn('setup', ran(updates, network))).toEqual(['repos.configure']);
      expect(stepsDoneIn('setup', ran(restart))).not.toContain('repos.upgrade');
    });

  it('knows the section of every step a script carries out', () => {
    // Joining and the second backup server are not told by the output of these scripts.
    const untold = new Set(['cluster.join', 'backup.offsite']);
    for (const sample of SAMPLES) {
      const { config } = sample.build(new Date('2026-12-18T12:00:00Z'));
      const plan = planNetwork(config);
      const told = (step: 'setup' | 'cluster' | 'backup', code: string) => {
        const titles = [...code.matchAll(/^ *section '(.+)'$/gm)].map((m) => `== ${m[1]} ==`);
        return stepsDoneIn(step, titles.join('\n'));
      };
      const check = (
        step: 'setup' | 'cluster' | 'backup',
        s: { code: string; covers: string[] },
      ) => {
        const done = told(step, s.code);
        for (const id of s.covers) {
          if (untold.has(id)) continue;
          const any = done.includes('storage.') && /^storage\.(?!ceph-|zfs-)/.test(id);
          expect(done.includes(id) || any, `${sample.id}: ${id}`).toBe(true);
        }
      };
      check('setup', renderSetupScript(config, plan, allNodes(config)[0]!));
      check('cluster', renderClusterScript(config, plan, {}));
      const pbs = renderPbsScript(config, plan);
      if (pbs) check('backup', pbs);
    }
  });

  it('counts only runs that changed the server or had nothing to change', () => {
    expect(tellsSteps(run(1, {}))).toBe(true);
    expect(tellsSteps(run(1, { apply: false }))).toBe(false);
    expect(tellsSteps(run(1, { apply: false, nothing: true }))).toBe(true);
    expect(tellsSteps(run(1, { result: 'failed' }))).toBe(false);
    expect(tellsSteps(run(1, { end: null, result: null }))).toBe(false);
    expect(tellsSteps(run(1, { step: 'read' }))).toBe(false);
  });
});

describe('ticks that follow the servers', () => {
  const keys = [
    'repos.upgrade@1',
    'repos.upgrade@2',
    'network.pinning@1',
    'network.deploy@1',
    'cluster.join',
    'storage.nas',
    'storage.ceph-osd',
  ];
  const did = new Map([
    [1, ['repos.upgrade', 'network.pinning', 'network.deploy']],
    [2, ['storage.']],
  ]);

  it('ticks per server, and leaves the network to what was read', () => {
    const d = deployment([run(2, { step: 'cluster' }), run(1, {})]);
    expect(provenKeys(keys, [], d, did)).toEqual(['repos.upgrade@1', 'storage.nas']);
    expect(provenKeys(keys, ['network.deploy@1'], d, did)).toEqual([
      'repos.upgrade@1',
      'network.pinning@1',
      'network.deploy@1',
      'storage.nas',
    ]);
    expect(provenKeys(keys, [], null, did)).toEqual([]);
  });

  it('ticks the joining once every server is in the cluster', () => {
    const both = [run(2, { step: 'join', server: 2 }), run(1, { step: 'cluster' })];
    expect(provenKeys(keys, [], deployment(both), new Map())).toEqual(['cluster.join']);
    expect(provenKeys(keys, [], deployment(both.slice(1)), new Map())).toEqual([]);
  });

  it('leaves a tick that was taken off, and forgets those of a server installed anew', () => {
    const store = createProjectStore({
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    const s = store.getState();
    const shown = ['repos.time@1', 'repos.time@2', 'cluster.join', 'ha.policy'];
    // Ticked by mistake before anything ran, and taken off: that says nothing about later.
    s.setChecklistStep('ha.policy', true);
    s.setChecklistStep('ha.policy', false);
    expect(store.getState().checklistState).toEqual({});
    s.tickSteps(shown);
    // Taken off once it was shown to be done, it stays off.
    s.setChecklistStep('repos.time@1', false);
    s.tickSteps(shown);
    expect(store.getState().checklistState).toEqual({
      'repos.time@1': false,
      'repos.time@2': true,
      'cluster.join': true,
      'ha.policy': true,
    });
    s.forgetSetup(2);
    expect(store.getState().checklistState).toEqual({ 'repos.time@1': false, 'ha.policy': true });
  });
});

describe('reads of an installation that is replaced', () => {
  it('are kept as outdated, without the ticks they gave, until they count again', () => {
    const store = createProjectStore({
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    });
    const facts = { collectedAt: '2026-12-01T00:00:00Z', guests: { list: null } } as never;
    store.getState().storeServer(1, facts);
    store.getState().tickSteps(['storage.zfs-pools', 'prep.firmware']);
    store.getState().setOutdated([1, 2], true, ['storage.zfs-pools']);
    expect(store.getState().servers).toEqual({
      '1': { collectedAt: '2026-12-01T00:00:00Z', guests: { list: null }, outdated: true },
    });
    expect(store.getState().checklistState).toEqual({ 'prep.firmware': true });
    store.getState().setOutdated([1], false);
    expect(store.getState().servers['1']!.outdated).toBeUndefined();
    store.getState().setOutdated([1], true);
    store.getState().storeServer(1, facts);
    expect(store.getState().servers['1']!.outdated).toBeUndefined();
  });
});

describe('where the whole plan stands', () => {
  const { config } = createDefaultProject();
  const plan = buildDeploymentPlan(config, planNetwork(config), 'en', {}, true);
  const byHand = buildDeploymentPlan(config, planNetwork(config));
  const tick = (...lists: DeploymentPlan['prepare'][]) =>
    Object.fromEntries(lists.flat().map((s) => [s.key, true]));
  const at = (i: Partial<PlanNextInput>) =>
    planNext({ plan, ticks: {}, fromApp: true, deployment: false, failing: [], ...i });
  const states = (n: ReturnType<typeof planNext>) => n.stages.map((s) => s.state).join(' ');
  const scripted = plan.cluster.filter((s) => s.kind === 'script');

  it('starts with the preparation, then sets up the servers', () => {
    expect(at({}).task).toMatchObject({ kind: 'step', step: { id: 'prep.firmware' } });
    expect(at({ ticks: tick(plan.prepare) }).task).toEqual({ kind: 'deploy' });
    // Begun without ticking the preparation: it is named as still open.
    const begun = at({ deployment: true });
    expect([begun.at, states(begun)]).toEqual(['node', 'open now later later later']);
  });

  it('goes on after the deployment, also once it has ended', () => {
    const ticks = tick(plan.prepare, ...plan.perNode, scripted);
    const after = at({ ticks, deployment: true });
    // Its last step is to end it: nobody pulls plugs while its key is on the servers.
    expect([after.at, after.task]).toEqual(['node', { kind: 'deploy' }]);
    const ended = at({ ticks });
    expect([ended.at, states(ended)]).toEqual(['cluster', 'done done now later later']);
    // What a script left out is a step like those by hand.
    const left = { ...ticks, 'alerts.target': false, 'ha.resources': true };
    const ids = plan.cluster.filter((s) => s.kind === 'hand').map((s) => [s.key, true]);
    expect(
      at({ ticks: { ...left, ...Object.fromEntries(ids) }, deployed: true }).task,
    ).toMatchObject({ kind: 'step', step: { id: 'alerts.target' } });
  });

  it('checks before the failover tests, and ends when all is ticked', () => {
    const ticks = tick(plan.prepare, ...plan.perNode, plan.cluster);
    const checks = [...plan.perNode.flat(), ...plan.cluster].filter((s) => s.kind === 'check');
    const without = { ...ticks, ...Object.fromEntries(checks.map((s) => [s.key, false])) };
    expect(at({ ticks: without })).toMatchObject({ at: 'verify', task: { kind: 'check' } });
    expect(at({ ticks }).task).toMatchObject({ step: { id: 'validate.fail-switch-a' } });
    expect(at({ ticks, failing: ['network.deploy@1'] }).task).toEqual({
      kind: 'failing',
      keys: ['network.deploy@1'],
    });
    const all = at({ ticks: { ...ticks, ...tick(plan.verify, plan.operate) } });
    expect([all.at, all.task.kind, states(all)]).toEqual([
      null,
      'done',
      'done done done done done',
    ]);
  });

  it('names the script of each server by hand', () => {
    const start = tick(byHand.prepare, byHand.perNode[0]!);
    const install = { 'install.nodes@2': true };
    expect(at({ plan: byHand, fromApp: false, ticks: { ...start, ...install } }).task).toEqual({
      kind: 'script',
      script: 'server',
      node: 2,
    });
    const ticks = tick(byHand.prepare, ...byHand.perNode);
    expect(at({ plan: byHand, fromApp: false, ticks }).task).toEqual({
      kind: 'script',
      script: 'cluster',
      node: 1,
    });
  });
});

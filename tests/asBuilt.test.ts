// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { asBuilt, builtConfig, describedProject, planOfBuilt } from '../src/engine/asBuilt.ts';
import { approvalNow } from '../src/engine/approval.ts';
import { billOfMaterials, toOrder } from '../src/engine/billOfMaterials.ts';
import { openQuestions } from '../src/engine/confirm.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { exportFiles, isInUse } from '../src/engine/exportBundle.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { ONLY_WHEN_BUILDING } from '../src/engine/rules/running.ts';
import { searchEntries } from '../src/engine/search.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { projectCard } from '../src/lib/projectCard.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData, ReportLevel } from '../src/model/schema.ts';
import { createProjectLibrary } from '../src/store/projectLibrary.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

/** A cluster that StrataProx has set up is one in use everywhere, not a plan. */

const NOW = new Date('2026-12-27T12:00:00Z');
const memory = () => {
  const kept = new Map<string, string>();
  return {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  };
};
function open(sample = 'ceph-3-node', deployed = true) {
  const storage = memory();
  const store = createProjectStore(storage, () => NOW);
  const s = () => store.getState();
  s().loadProject(SAMPLES.find((x) => x.id === sample)!.build(NOW));
  if (deployed) s().setDeployed({ at: NOW.toISOString(), complete: true });
  return { storage, store, s, project: () => pickProjectData(s()) };
}
const documentOf = (p: ProjectData, level: ReportLevel, locale: 'en' | 'de' = 'en') => {
  const d = describedProject(p);
  const all = { ...d.config.report.chapters[level], security: true };
  const report = {
    ...d.config.report,
    level,
    chapters: { ...d.config.report.chapters, [level]: all },
  };
  return buildReport({ ...d, config: { ...d.config, report } }, { locale, now: NOW }).report;
};

describe('a cluster that StrataProx has set up', () => {
  it('counts as running, with nothing unknown, and the project itself stays as it is', () => {
    const p = open().project();
    const { meta } = asBuilt(p).config;
    expect([meta.running, meta.built, meta.unread]).toEqual([true, true, []]);
    expect(p.config.meta.running).toBeUndefined();
    expect(openQuestions(asBuilt(p).config)).toEqual([]);
    expect(planOfBuilt(asBuilt(p).config)).toEqual(p.config);
    const plan = open('ceph-3-node', false).project();
    expect(asBuilt(plan)).toBe(plan);
    // Ended early, it is no cluster yet.
    const early = { deployed: { at: NOW.toISOString(), complete: false } };
    expect(builtConfig(plan.config, early)).toBe(plan.config);
  });

  it.each(SAMPLES.map((x) => x.id))('%s: no file sets it up again', (id) => {
    const p = open(id).project();
    expect(isInUse(p)).toBe(true);
    const files = exportFiles(p, { now: NOW });
    const scripts = files.filter((f) => f.path.endsWith('.sh')).map((f) => f.path.split('/').at(-1)); // prettier-ignore
    expect(scripts).toEqual(['strataprox-collect.sh']);
    expect(files.some((f) => f.path.includes('/1-prepare/'))).toBe(false);
    const setup = buildDeploymentPlan(p.config, planNetwork(p.config), 'en', {}).scripts;
    expect(setup.length).toBeGreaterThan(0);
    for (const f of files) for (const x of setup) expect(f.path).not.toContain(x.filename);
  });

  it('has nothing left to order', () => {
    const p = open().project();
    const lines = (c: ProjectData['config']) =>
      toOrder(billOfMaterials(c, planNetwork(c), 'en', { forSales: true }));
    expect(lines(p.config).length).toBeGreaterThan(0);
    expect(lines(asBuilt(p).config)).toEqual([]);
  });

  it('is described as it runs, without claiming that somebody read it', () => {
    const p = open().project();
    const titles = documentOf(p, 'full').chapters.map((c) => c.title);
    expect(titles).toContain('The installation at a glance');
    for (const x of ['What is needed', 'Setup', 'The solution at a glance'])
      expect(titles).not.toContain(x);
    for (const [locale, claims] of [
      ['en', /read on the servers|as read|found on the servers/i],
      ['de', /auf den Servern gelesen|auf den Servern gefunden/i],
    ] as const)
      for (const level of ['page', 'overview', 'design', 'full', 'emergency'] as const)
        expect(reportMarkdown(documentOf(p, level, locale)), level).not.toMatch(claims);
    const plan = open('ceph-3-node', false).project();
    expect(documentOf(plan, 'full').chapters.map((c) => c.title)).toContain('What is needed');
  });

  it('keeps its approval when it is set up', () => {
    const plan = open('ceph-3-node', false);
    const before = approvalNow(plan.project(), { name: 'A. Muster', company: '' }, NOW.toISOString()); // prettier-ignore
    const after = approvalNow(open().project(), { name: 'A. Muster', company: '' }, NOW.toISOString()); // prettier-ignore
    expect(after.config.meta.running).toBe(before.config.meta.running);
  });

  it.each(SAMPLES.map((x) => x.id))('%s: gets no tip for before building', (id) => {
    const p = open(id).project();
    const { findings } = evaluate(asBuilt(p).config);
    expect(findings.filter((f) => ONLY_WHEN_BUILDING.has(f.ruleId))).toEqual([]);
    // The tile of the project counts the same ones.
    const { counts, score } = evaluate(asBuilt(p).config, p.riskAcceptances, undefined, 'en', p.servers, p.guests); // prettier-ignore
    const card = projectCard(p, NOW, 'en', false);
    expect([card.score, card.critical, card.warnings]).toEqual([
      score,
      counts.critical,
      counts.warning,
    ]);
  });

  it('is not asked in the search how far its servers are', () => {
    const entries = (p: ProjectData) => {
      const plan = buildDeploymentPlan(p.config, planNetwork(p.config), 'en', p.servers);
      const has = { service: true, deploy: true, admin: true, built: true, ceph: true };
      return searchEntries(asBuilt(p).config, p.guests, plan, 'en', has as never, []);
    };
    const question = MESSAGES.en.wizard.mode.question;
    const found = (p: ProjectData) => entries(p).filter((e) => e.title === question).length;
    expect(found(open('ceph-3-node', false).project())).toBeGreaterThan(0);
    expect(found(open().project())).toBe(0);
    expect(entries(open().project()).some((e) => /^plan-(prepare|node|cluster)\./.test(e.id))).toBe(
      false,
    );
  });
});

describe('a copy', () => {
  const copyOf = (o: ReturnType<typeof open>) => {
    const library = createProjectLibrary(o.store, o.storage);
    expect(library.duplicate('Branch').ok).toBe(true);
    return o.project();
  };

  it('of a cluster that is set up is a plan for another one', () => {
    const o = open();
    o.store.setState({
      follows: '0123456789abcdef',
      followsBackup: '0123456789abcdee',
      recordSigned: '2026-12-20',
      checklistState: { 'validate.document': true },
    });
    const design = o.project().config;
    const copy = copyOf(o);
    expect(copy.config.meta.name).toBe('Branch');
    expect([copy.config.meta.mode, copy.config.install.done]).toEqual(['new', false]);
    for (const k of [
      'deployed',
      'follows',
      'followsBackup',
      'recordSigned',
      'approval',
      'taskLog',
    ] as const)
      // prettier-ignore
      expect(copy[k], k).toBeUndefined();
    expect([copy.checklistState, copy.servers]).toEqual([{}, {}]);
    expect(copy.config.network).toEqual(design.network);
    expect(copy.config.storage).toEqual(design.storage);
    expect(isInUse(copy)).toBe(false);
  });

  it('of any other project keeps its state, but follows no servers', () => {
    const o = open('ceph-3-node', false);
    o.store.setState({
      follows: '0123456789abcdef',
      checklistState: { 'validate.document': true },
    });
    const copy = copyOf(o);
    expect(copy.follows).toBeUndefined();
    expect(copy.checklistState).toEqual({ 'validate.document': true });
  });
});

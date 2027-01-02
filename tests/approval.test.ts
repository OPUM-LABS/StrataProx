// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { describe, expect, it } from 'vitest';
import { approvalNow, approvalOf, validApproval } from '../src/engine/approval.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportDocx } from '../src/engine/report/docx.ts';
import { documentProject } from '../src/engine/report/documentProject.ts';
import { reportHtml } from '../src/engine/report/html.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import type { Brand } from '../src/engine/report/brand.ts';
import { homeEvents } from '../src/lib/projectHome.ts';
import { withoutNotes } from '../src/lib/withoutNotes.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';

const AT = '2026-12-26T10:00:00.000Z';
const KIM = { name: ' Kim Muster ', company: 'Muster AG' };
const project = (): ProjectData => SAMPLES[0]!.build(new Date('2026-12-01T10:00:00Z'));
const approved = (p = project()): ProjectData => ({ ...p, approval: approvalNow(p, KIM, AT) });
const changed = (p: ProjectData, change: (p: ProjectData) => void) => {
  const next = structuredClone(p);
  change(next);
  return approvalOf(next)!.changed;
};
const document = (p: ProjectData, level: 'overview' | 'design' | 'full' | 'page' | 'emergency' = 'overview', locale: 'en' | 'de' = 'en', brand: Brand | null = null) =>
  buildReport(documentProject({ ...p, config: { ...p.config, report: { ...p.config.report, level } } }), { locale, brand }).report; // prettier-ignore

describe('an approval', () => {
  it('counts as long as the design is the one that was approved', () => {
    const p = approved();
    expect(approvalOf(project())).toBeNull();
    expect(validApproval(p)).toMatchObject({ name: 'Kim Muster', company: 'Muster AG', at: AT });
    expect(changed(p, (x) => (x.config.cluster.nodeCount = 4))).toEqual(['config.cluster.nodeCount']); // prettier-ignore
    expect(changed(p, (x) => (x.config.network.addressing.gateway = '192.0.2.254'))).toHaveLength(1); // prettier-ignore
    expect(changed(p, (x) => (x.config.security.sshKeysOnly = !x.config.security.sshKeysOnly))).toHaveLength(1); // prettier-ignore
    // Undone, it is the approved one again.
    const back = structuredClone(p);
    back.config.cluster.nodeCount = 4;
    expect(validApproval(back)).toBeNull();
    back.config.cluster.nodeCount = p.config.cluster.nodeCount;
    expect(validApproval(back)).not.toBeNull();
  });

  it('is not about the name, the look of the documents, the installation or the work', () => {
    const still = changed(approved(), (x) => {
      x.config.meta.name = 'Another name';
      x.config.meta.updatedAt = '2027-01-01T00:00:00.000Z';
      Object.assign(x.config.report, { language: 'de', level: 'full' });
      x.config.install.done = !x.config.install.done;
      x.checklistState = { 'cluster.create': true };
      x.taskLog = [];
    });
    expect(still).toEqual([]);
  });

  it('is about the words somebody puts above it', () => {
    expect(changed(approved(), (x) => (x.config.report.intro = 'All was tested'))).toEqual(['config.report']); // prettier-ignore
  });

  it('is about planned VMs, but not about those of a cluster that runs', () => {
    const guest = { id: 100, kind: 'cloud', name: 'web', cores: 2, memoryGb: 4 } as never;
    const p = project();
    p.guests = [guest];
    const plan = approved(p);
    expect(changed(plan, (x) => (x.guests[0]!.cores = 8))).toEqual(['guests']);
    // That a read saw it changes nothing of the plan.
    expect(changed(plan, (x) => (x.guests[0]!.seen = true))).toEqual([]);
    p.config.meta.running = true;
    expect(changed(approved(p), (x) => (x.guests = []))).toEqual([]);
    // Built as it was approved, it still counts.
    expect(changed(plan, (x) => (x.config.meta.running = true))).toEqual([]);
  });

  it('is about the cluster as it runs while a change is open', () => {
    const p = approved();
    p.change = { name: 'More servers', startedAt: AT, before: structuredClone(p.config) } as never;
    p.config = structuredClone(p.config);
    p.config.cluster.nodeCount = 5;
    expect(validApproval(p)).not.toBeNull();
    // Finished, the design is another one.
    delete p.change;
    expect(validApproval(p)).toBeNull();
  });
});

describe('the documents', () => {
  const NONE = 'This plan comes without warranty.';
  const BY = 'Checked and approved by Kim Muster, Muster AG, on 26 December 2026.';

  it('say who approved the plan instead of that there is no warranty', () => {
    expect(document(project()).footer.disclaimer).toBe(NONE);
    for (const level of ['overview', 'design', 'page', 'emergency'] as const)
      expect(document(approved(), level).footer.disclaimer, level).toBe(BY);
    const r = document(approved());
    expect(r.facts).toContainEqual(['Checked and approved', 'Kim Muster, Muster AG, 26 December 2026']); // prettier-ignore
    for (const text of [
      reportHtml(r),
      reportMarkdown(r),
      Buffer.from(reportDocx(r)).toString('utf8'),
    ]) {
      expect(text).toContain(BY);
      expect(text).not.toContain(NONE);
    }
    expect(document(approved(), 'overview', 'de').footer.disclaimer).toBe(
      'Geprüft und freigegeben von Kim Muster, Muster AG, am 26. Dezember 2026.',
    );
    // With the own logo and without the line of StrataProx as well.
    const brand: Brand = { logo: null, color: '', credit: false };
    expect(document(approved(), 'overview', 'en', brand).footer.disclaimer).toBe(BY);
  });

  it('say again that there is none once the design has changed', () => {
    const p = approved();
    p.config = structuredClone(p.config);
    p.config.cluster.nodeCount = 4;
    const r = document(p);
    expect(r.footer.disclaimer).toBe(NONE);
    expect(JSON.stringify(r)).not.toContain('Kim Muster');
  });

  it('keep the warning beside the commands', () => {
    const { disclaimer } = document(approved(), 'full').footer;
    expect(disclaimer.startsWith(BY)).toBe(true);
    expect(disclaimer).toContain('Check every generated command before you run it');
  });
});

describe('around it', () => {
  it('is kept in the file, and one that cannot be read is none', () => {
    const p = approved();
    const read = parseProjectFile(serializeProject(p));
    expect(read.ok && validApproval(read.project)).toMatchObject({ name: 'Kim Muster' });
    const broken = structuredClone(p) as unknown as { approval: { config: unknown } };
    broken.approval.config = { nothing: true };
    const other = parseProjectFile(serializeProject(broken as unknown as ProjectData));
    expect(other.ok && other.project.approval).toBeUndefined();
    expect(other.ok).toBe(true);
  });

  it('does not go along in a link', async () => {
    const r = await decodeShare(await encodeShare(approved()));
    expect(r.ok && 'approval' in r.project).toBe(false);
  });

  it('tells an outsider no prices, and not that it counts when it does not', () => {
    const p = approved();
    p.config = structuredClone(p.config);
    p.config.order = { prices: { server: 9999 } };
    // An order after the approval ends it, for whoever does not see the order too.
    expect(validApproval(p)).toBeNull();
    expect(withoutNotes(p).approval).toBeUndefined();
    const with9999 = withoutNotes(approved({ ...p, approval: undefined }));
    expect(validApproval(with9999)).not.toBeNull();
    expect(JSON.stringify(with9999)).not.toContain('9999');
  });

  it('is given and taken back in the store, and told on the home of the project', () => {
    const store = createProjectStore(undefined);
    store.getState().loadProject(project());
    store.getState().approvePlan(KIM);
    const p = pickProjectData(store.getState());
    expect(validApproval(p)).toMatchObject({ company: 'Muster AG' });
    expect(homeEvents(p)[0]).toMatchObject({ kind: 'approved', who: 'Kim Muster, Muster AG' });
    store.getState().approvePlan(null);
    expect('approval' in pickProjectData(store.getState())).toBe(false);
  });
});

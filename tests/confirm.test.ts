// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import {
  answerOf,
  askedQuestions,
  openQuestions,
  QUESTION_IDS,
  questionOptions,
  questionSetting,
  withAnswer,
} from '../src/engine/confirm.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport, chapterOn } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { FIELDS_OF_DESIGN } from './helpers.ts';
import { securityConcept } from '../src/engine/securityConcept.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { REPORT_LEVELS, type ProjectData, type ReportLevel } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

const imported = (): ProjectData => {
  const r = importCluster(fakeCluster(), createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};
const NOW = new Date('2026-12-22T12:00:00Z');
const text = (
  p: ProjectData,
  level: ReportLevel,
  locale: 'en' | 'de' = 'en',
  chapters: Record<string, boolean> = { security: true, handover: true },
) => {
  const q = structuredClone(p);
  Object.assign(q.config.report, { level, chapters: { [level]: chapters } });
  return reportMarkdown(buildReport(q, { locale, now: NOW }).report);
};
const row = (md: string, start: string) => md.split('\n').find((l) => l.includes(`| ${start} |`));

describe('questions nobody can read from a server', () => {
  it('are not asked for a planned installation, whose documents name nothing as unconfirmed', () => {
    for (const s of SAMPLES) {
      const p = s.build();
      expect(openQuestions(p.config)).toEqual([]);
      for (const level of REPORT_LEVELS)
        for (const locale of ['en', 'de'] as const)
          expect(text(p, level, locale)).not.toContain(MESSAGES[locale].engine.confirm.unknown);
    }
  });

  it('take every answer, and take it back', () => {
    const { config } = imported();
    // As if the files had told less.
    config.meta.unread!.push('read.boot-disk', 'read.schedule', 'read.retention');
    config.meta.unread!.push('security.ssh-passwords');
    for (const id of QUESTION_IDS)
      for (const option of questionOptions(id)) {
        // Only local ZFS can be replicated or not.
        if (id === 'replication') config.storage.primary = 'zfs-replication';
        const next = withAnswer(config, id, option);
        expect(answerOf(next, id), `${id} ${option}`).toBe(option);
        expect(openQuestions(next)).not.toContain(id);
        expect(askedQuestions(next, () => true)).toContain(id);
        const back = withAnswer(next, id, 'unknown');
        if (openQuestions(config).includes(id)) expect(openQuestions(back), id).toContain(id);
      }
  });

  it('are answered by a change of the setting too', () => {
    const { config } = imported();
    expect(openQuestions(config)).toContain('offsite');
    config.backup.offsiteCopy = true;
    expect(openQuestions(config)).not.toContain('offsite');
  });

  it('are asked only where a chosen chapter needs them', () => {
    const { config } = imported();
    expect(askedQuestions(config, (id) => id === 'backup')).toEqual([
      'backupPlace',
      'offsite',
      'restoreTest',
    ]);
    expect(askedQuestions(config, (id) => id === 'guests')).toEqual([]);
    expect(askedQuestions(config, () => true).length).toBeGreaterThan(12);
  });

  it('are few for the emergency sheet', () => {
    const { config } = imported();
    config.report.level = 'emergency';
    expect(askedQuestions(config, (id) => chapterOn(config.report, id, true))).toEqual([
      'switches',
      'ups',
    ]);
  });

  it('lead to fields of the design', () => {
    for (const id of QUESTION_IDS) {
      const field = questionSetting(id)?.field;
      if (field) expect(FIELDS_OF_DESIGN(), id).toContain(`'${field}'`);
    }
  });

  it('stay in the project file', () => {
    const p = imported();
    p.config = withAnswer(p.config, 'secondFactor', 'yes');
    const again = parseProjectFile(serializeProject(p));
    expect(again.ok && again.project.config.meta.answers).toEqual({ secondFactor: 'yes' });
  });
});

describe('documents of a running cluster', () => {
  it('claim nothing that was neither read nor confirmed', () => {
    const md = text(imported(), 'design');
    for (const claim of [
      'sign in with a second factor',
      'A firewall lets only',
      'One network switch can fail',
      'The second switch takes over',
      'There is no UPS',
      'Restoring is tested',
      'Failures are reported automatically',
      'Updates are installed',
      'Stored backups are checked',
      'but not delete them',
      'are not encrypted',
      'only on the servers themselves',
      'its own certificate',
      'planned design',
    ])
      expect(md, claim).not.toContain(claim);
    expect(row(md, 'Stored on')).toContain('Not confirmed');
    expect(row(md, 'Second copy')).toContain('Not confirmed');
    expect(row(md, 'Restore is tested')).toContain('Not confirmed');
    expect(row(md, '**One network switch**')).toContain('Not confirmed');
    expect(row(md, '**A longer power failure**')).toContain('Not confirmed');
    expect(row(md, 'Offsite copy')).toContain('Not confirmed');
  });

  it('say what was answered, good or bad', () => {
    const p = imported();
    const answered = (yes: boolean) => {
      const q = structuredClone(p);
      for (const id of QUESTION_IDS) {
        const options = questionOptions(id) as readonly string[];
        const a = yes ? 'yes' : 'no';
        if (options.includes(a)) q.config = withAnswer(q.config, id, a as 'yes' | 'no');
      }
      q.config = withAnswer(q.config, 'backupPlace', 'own');
      q.config = withAnswer(q.config, 'oob', yes ? 'separate' : 'none');
      return q;
    };
    const good = text(answered(true), 'design');
    expect(good).toContain('Administrators sign in with a second factor.');
    expect(good).toContain('A firewall limits who reaches the administration.');
    // Its management is on a bridge of its own, with one cable: the second switch cannot take over.
    expect(row(good, '**One network switch**')).toContain('the only cable of vmbr1');
    expect(row(good, 'Second copy')).toContain('In another building');
    const bad = text(answered(false), 'design');
    expect(bad).toContain('Not every administrator signs in with a second factor.');
    expect(bad).toContain('There is no UPS: a power failure stops all servers hard.');
    expect(row(bad, '**A longer power failure**')).toContain('Outage');
    expect(bad).toContain('Restoring is not tested regularly.');
    expect(row(bad, 'Restore is tested')).toContain('| No |');
    // Every answer given: nothing is left as unconfirmed.
    expect(openQuestions(answered(false).config)).toEqual([]);
    expect(bad).not.toContain('| Not confirmed |\n| **');
  });

  it('put each topic either in place, open or not confirmed, never twice', () => {
    const p = imported();
    const plan = planNetwork(p.config);
    const rows = securityConcept(p.config, plan, evaluate(p.config));
    const labels = rows.flatMap((r) => r.unknown);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels).toHaveLength(openQuestions(p.config).length);
  });

  it('have the date of the read, and name servers that were not', () => {
    const p = imported();
    const { report } = buildReport(p, { now: NOW });
    expect(report.facts.map(([k]) => k)).toContain('Servers read on');
    delete p.servers!['3'];
    const some = buildReport(p, { now: NOW }).report.facts.find(([k]) => k === 'Servers read on');
    expect(some![1]).toContain('not read: pve3');
    // A plan nobody read has none.
    const planned = buildReport(SAMPLES[0]!.build(), { now: NOW }).report.facts;
    expect(planned.map(([k]) => k)).not.toContain('Servers read on');
  });

  it('leave out what is to buy and to set up, until someone wants it', () => {
    const p = imported();
    const ids = (chapters: Record<string, boolean>) => {
      Object.assign(p.config.report, { level: 'full', chapters: { full: chapters } });
      return buildReport(p, { now: NOW }).report.chapters.map((c) => c.id);
    };
    expect(ids({})).not.toEqual(expect.arrayContaining(['parts']));
    expect(ids({})).not.toEqual(expect.arrayContaining(['setup']));
    expect(ids({})).toContain('operate');
    expect(ids({ setup: true, parts: true })).toEqual(expect.arrayContaining(['parts', 'setup']));
    const full = text(p, 'full', 'en', { parts: true });
    expect(full).toContain('## Hardware and subscriptions');
    expect(full).not.toContain('What is needed');
  });

  it('promise a restart only for the guests under HA', () => {
    const p = imported();
    const list = Object.values(p.servers!).flatMap((f) => f.guests.list ?? []);
    const md = text(p, 'overview');
    expect(p.config.cluster.haRequired).toBe(true);
    expect(md).toMatch(/under high availability \(1 of 3\)/);
    expect(row(md, '**One server**')).toContain('Some of its guests stop');
    for (const g of list) if (g.check) g.check.ha = true;
    expect(text(p, 'overview')).toContain('restart on the other servers on their own');
    expect(text(p, 'overview')).not.toContain('under high availability');
  });

  it('are complete in both languages, with every chapter on', () => {
    const p = imported();
    const all = { security: true, handover: true, parts: true, setup: true, costs: true };
    for (const locale of ['en', 'de'] as const)
      for (const level of REPORT_LEVELS)
        expect(text(p, level, locale, all)).not.toMatch(/undefined|NaN|\[object/);
  });
});

describe('what the import did not find', () => {
  it('is asked, when a server could have told it', () => {
    const files = fakeCluster() as { cluster: { jobs?: unknown }; storage: unknown }[];
    for (const f of files) f.cluster.jobs = '';
    const r = importCluster(files as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    expect(r.project.config.meta.unread).toContain('read.schedule');
    expect(openQuestions(r.project.config)).toContain('schedule');
    expect(imported().config.meta.unread).not.toContain('read.schedule');
  });
});

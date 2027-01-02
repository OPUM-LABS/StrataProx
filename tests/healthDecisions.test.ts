// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { beforeEach, describe, expect, it } from 'vitest';
import { healthParts } from '../src/components/health/healthParts.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { questionOfRule, questionOptions, withAnswer } from '../src/engine/confirm.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { UNREAD_RULES } from '../src/engine/rules/unread.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { calendarFile } from '../src/lib/calendarFile.ts';
import { nightReport } from '../src/lib/nightly.ts';
import { reviewDue, riskRoutines } from '../src/lib/risks.ts';
import { dueNow } from '../src/lib/routines.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

const TODAY = '2026-12-22';
const NOW = new Date(`${TODAY}T12:00:00`);
const RULE = 'backup.no-offsite';

const risky = () => {
  const config = cleanConfig();
  config.backup.offsiteCopy = false;
  return config;
};
/** A project whose missing copy elsewhere is accepted. */
const accepted = (more: { by?: string; review?: string } = {}): ProjectData => {
  const config = risky();
  const f = evaluate(config).findings.find((x) => x.ruleId === RULE)!;
  return {
    ...createDefaultProject(),
    config,
    riskAcceptances: {
      [RULE]: {
        ...{ reason: 'Moves next year', acceptedAt: '2026-01-05T08:00:00.000Z' },
        ...{ fingerprint: f.fingerprint, ...more },
      },
    },
  };
};
const check = (p: ProjectData) =>
  evaluate(p.config, p.riskAcceptances, undefined, 'en', p.servers, p.guests);
const imported = (): ProjectData => {
  const r = importCluster(fakeCluster(), createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};

describe('an accepted risk with a day', () => {
  it('is due from that day on, and still accepted', () => {
    const { findings, score } = check(accepted({ review: TODAY }));
    const f = findings.find((x) => x.ruleId === RULE)!;
    expect(f.status).toBe('accepted');
    expect(score).toBe(check(accepted()).score);
    expect(reviewDue(f, '2026-12-21')).toBe(false);
    expect(reviewDue(f, TODAY)).toBe(true);
    expect(reviewDue(f, '2027-01-01')).toBe(true);
    expect(riskRoutines(findings, '2026-12-21', 'en')[0]!.state).toBe('later');
    expect(riskRoutines(findings, TODAY, 'en')[0]!.state).toBe('today');
    expect(riskRoutines(findings, '2027-01-01', 'en')[0]!.state).toBe('overdue');
  });

  it('without one never is, as those from before', () => {
    const { findings } = check(accepted());
    expect(riskRoutines(findings, '2099-01-01', 'en')).toEqual([]);
    expect(healthParts(check(accepted())).accepted).toHaveLength(1);
  });

  it('is no task once the settings behind it changed', () => {
    const p = accepted({ review: '2026-01-01' });
    p.config.backup.offsiteCopy = true;
    expect(dueNow(riskRoutines(check(p).findings, TODAY, 'en'))).toEqual([]);
  });

  it('stands in the nightly mail and in the calendar, with who decided', () => {
    const p = accepted({ by: 'Kim', review: '2026-12-01' });
    const { due } = nightReport(p, NOW, 'en', (d) => d);
    const line = due.find((d) => d.key.startsWith(`risk.${RULE}`))!;
    expect(line.text).toContain('decide again');
    expect(line.text).toContain('Kim');
    expect(
      nightReport(accepted({ review: '2027-12-01' }), NOW, 'en', (d) => d).due.some((d) =>
        d.key.startsWith('risk.'),
      ),
    ).toBe(false);
    const later = riskRoutines(check(accepted({ review: '2027-03-01' })).findings, TODAY, 'en');
    const ics = calendarFile(later, {
      ...{ project: 'p', of: 'x', today: TODAY, now: NOW, text: (who) => who },
    });
    expect(ics).toContain('DTSTART;VALUE=DATE:20270301');
    expect(ics).not.toContain('RRULE');
  });

  it('says in the documents who decided and when it is looked at again', () => {
    const p = accepted({ by: 'Kim', review: '2027-03-01' });
    p.config.report.level = 'full';
    const report = reportMarkdown(buildReport(p, { locale: 'en', now: NOW }).report);
    for (const text of [report, exportMarkdown(p, { locale: 'en' })]) {
      expect(text).toContain('Decided by Kim');
      expect(text).toContain('To look at again on');
    }
  });

  it('does not name anyone in a link', async () => {
    const p = accepted({ by: 'Kim', review: '2027-03-01' });
    const read = await decodeShare(await encodeShare(p, { now: NOW }));
    if (!read.ok) throw new Error(read.error.kind);
    const a = read.project.riskAcceptances[RULE]!;
    expect(a.reason).toBe('Moves next year');
    expect(a.by).toBeUndefined();
    expect(a.review).toBe('2027-03-01');
  });
});

describe('the questions', () => {
  it('cover everything the health check does not know', () => {
    for (const id of UNREAD_RULES) expect(questionOfRule(id), id).toBeDefined();
    const p = imported();
    p.config.meta.unread!.push('read.boot-disk', 'read.retention');
    const { unknown } = check(p);
    expect(unknown.length).toBeGreaterThan(3);
    for (const u of unknown) expect(questionOfRule(u.ruleId), u.ruleId).toBeDefined();
  });

  it('settle a check with every answer', () => {
    const p = imported();
    p.config.meta.unread!.push('read.boot-disk', 'read.retention');
    for (const u of check(p).unknown) {
      const id = questionOfRule(u.ruleId)!;
      for (const answer of questionOptions(id)) {
        const next = check({ ...p, config: withAnswer(p.config, id, answer) });
        expect(
          next.unknown.map((x) => x.ruleId),
          `${id} ${answer}`,
        ).not.toContain(u.ruleId);
      }
    }
  });

  it('do not call a system disk in order that nobody has read', () => {
    const p = imported();
    p.config.storage.bootDisk = 'zfs-mirror';
    const ids = () => ({
      unknown: check(p).unknown.map((u) => u.ruleId),
      passed: check(p).passed.map((c) => c.id),
    });
    p.config.meta.unread = p.config.meta.unread!.filter((x) => x !== 'read.boot-disk');
    expect(ids().passed).toContain('spof.boot-disk');
    p.config.meta.unread.push('read.boot-disk');
    expect(ids().passed).not.toContain('spof.boot-disk');
    expect(ids().unknown).toContain('spof.boot-disk');
    p.config = withAnswer(p.config, 'bootDisk', 'single');
    expect(check(p).findings.map((f) => f.ruleId)).toContain('spof.boot-disk');
  });
});

describe('a hidden recommendation', () => {
  const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
  const s = () => store.getState();
  const now = () => check(s());
  beforeEach(() => s().loadProject(imported()));

  it('counts nowhere and comes back by hand', () => {
    const before = now();
    const f = before.findings.find((x) => x.severity === 'info')!;
    s().hideCheck(f.ruleId, f.fingerprint);
    expect(now().hidden.map((x) => x.ruleId)).toEqual([f.ruleId]);
    expect(now().findings.map((x) => x.ruleId)).not.toContain(f.ruleId);
    expect(now().counts.info).toBe(before.counts.info - 1);
    expect(now().score).toBe(before.score);
    // It is no edit of the cluster that runs.
    expect(s().asRuns).toBeUndefined();
    s().hideCheck(f.ruleId, null);
    expect(now().hidden).toEqual([]);
    expect(s().config.meta.hidden).toBeUndefined();
  });

  it('comes back when what is behind it is another', () => {
    const f = now().findings.find((x) => x.severity === 'info')!;
    s().hideCheck(f.ruleId, `${f.fingerprint};other`);
    expect(now().findings.map((x) => x.ruleId)).toContain(f.ruleId);
  });

  it('never hides a warning', () => {
    const p = { ...createDefaultProject(), config: risky() };
    const f = check(p).findings.find((x) => x.ruleId === RULE)!;
    p.config.meta.hidden = { [RULE]: f.fingerprint };
    expect(check(p).findings.map((x) => x.ruleId)).toContain(RULE);
  });

  it('stays hidden when a change is cancelled', () => {
    s().startChange('Later');
    const f = now().findings.find((x) => x.severity === 'info')!;
    s().hideCheck(f.ruleId, f.fingerprint);
    s().cancelChange();
    expect(now().hidden.map((x) => x.ruleId)).toContain(f.ruleId);
  });
});

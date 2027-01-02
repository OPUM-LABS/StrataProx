// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { scoreVerdict } from '../src/components/health/severity.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { openQuestions, questionOptions, withAnswer } from '../src/engine/confirm.ts';
import { evaluate, penaltyOf } from '../src/engine/rulesEngine.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, ProjectData } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

/** Telling the truth never lowers the score (round 32). */

const NOW = new Date('2027-01-02T12:00:00Z');

/** Every sample as a cluster somebody else set up, of which nobody has answered anything. */
const clusters = (): [string, ProjectData][] => {
  const d = createDefaultConfig();
  const out: [string, ProjectData][] = SAMPLES.flatMap((s) =>
    (['production', 'homelab'] as const).map((purpose): [string, ProjectData] => {
      const p = structuredClone(s.build(NOW));
      const c = p.config;
      Object.assign(c.meta, { running: true, mode: 'existing', purpose });
      delete c.meta.answers;
      c.meta.unread = ['backup.no-offsite', 'backup.pbs-in-cluster', 'operations.only-root', 'operations.no-alerts', 'security.ssh-passwords', 'network.oob-none', 'spof.single-switch', 'power.no-ups', 'read.boot-disk', 'read.replication', 'read.schedule', 'read.retention']; // prettier-ignore
      c.backup = { ...c.backup, offsiteCopy: false, pbsPlacement: 'dedicated', schedule: d.backup.schedule, retention: d.backup.retention }; // prettier-ignore
      c.security = { ...c.security, admins: [], sshKeysOnly: false };
      c.power = { ...c.power, ups: 'none' };
      c.network.oob = { ...c.network.oob, placement: 'none' };
      c.network.switch.redundantSwitches = true;
      c.storage.bootDisk = d.storage.bootDisk;
      if (c.notifications.channel === 'none') c.notifications.channel = 'smtp';
      return [`${s.id}, ${purpose}`, p];
    }),
  );
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return [...out, ['an imported one', r.project]];
};

const judge = (p: ProjectData, c: ProjectConfig) =>
  evaluate(c, p.riskAcceptances, undefined, 'en', p.servers, p.guests);
/** Below 0 as well, where the score itself ends. */
const cost = (p: ProjectData, c: ProjectConfig) => {
  const e = judge(p, c);
  return penaltyOf(e.findings) + e.questions.points;
};

describe('the score and the open questions', () => {
  it.each(clusters())('never falls by an answer: %s', (_, p) => {
    // Always the same numbers, so that a failure can be seen again.
    let seed = 7;
    const pick = <T>(list: readonly T[]): T => list[(seed = (seed * 48271) % 2147483647) % list.length]!; // prettier-ignore
    for (let round = 0; round < 12; round++) {
      let c = p.config;
      let was = cost(p, c);
      const said: string[] = [];
      for (let open = openQuestions(c); open.length > 0; open = openQuestions(c)) {
        const id = pick(open);
        const answer = pick(questionOptions(id));
        c = withAnswer(c, id, answer);
        said.push(`${id}=${answer}`);
        const now = cost(p, c);
        expect(now, said.join(', ')).toBeLessThanOrEqual(was);
        was = now;
      }
      expect(judge(p, c).questions).toEqual({ open: 0, points: 0 });
    }
  });

  it('counts them from the start, and a good answer raises it', () => {
    const [, p] = clusters()[0]!;
    const before = judge(p, p.config);
    expect(before.questions.open).toBeGreaterThan(4);
    expect(before.questions.points).toBeGreaterThan(0);
    const after = judge(p, withAnswer(p.config, 'offsite', 'yes'));
    expect(after.score).toBe(before.score + 8);
    expect(after.questions.open).toBe(before.questions.open - 1);
    // The worst answer costs what it did already.
    expect(judge(p, withAnswer(p.config, 'offsite', 'no')).score).toBe(before.score);
  });

  it('says that questions are open, not that the cluster is at risk', () => {
    const [, p] = clusters()[0]!;
    const e = judge(p, p.config);
    // As many as the page asks.
    expect(e.questions.open).toBe(e.unknown.length);
    const verdict = (asked: number) => scoreVerdict(e.score, false, false, asked).verdict;
    expect(verdict(0)).toBe('atRisk');
    expect(verdict(e.questions.points)).toBe('questions');
    // What is wrong besides is still said.
    expect(scoreVerdict(20, false, false, 8).verdict).toBe('atRisk');
    expect(scoreVerdict(20, true, false, 80).verdict).toBe('critical');
  });

  it('a plan has no such questions', () => {
    const p = SAMPLES[0]!.build(NOW);
    expect(judge(p, p.config).questions).toEqual({ open: 0, points: 0 });
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { byConsequence, healthParts, namesOf } from '../src/components/health/healthParts.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import {
  byImportance,
  consequenceIds,
  consequenceOf,
  CONSEQUENCES,
} from '../src/engine/rules/consequence.ts';
import { ONLY_WHEN_BUILDING } from '../src/engine/rules/running.ts';
import { stepOfRule } from '../src/engine/rules/stepOfRule.ts';
import { evaluate, PENALTY, registry } from '../src/engine/rulesEngine.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { parseHash, toHash } from '../src/lib/hashNav.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

const imported = (change: (s: Raw) => void = () => {}) => {
  const raw = fakeCluster(change);
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error('import');
  const servers = Object.fromEntries(raw.map((s, i) => [String(i + 1), factsOf(s as never)]));
  return { ...r.project, servers };
};
const check = (p: ReturnType<typeof imported>, locale: 'en' | 'de' = 'en') =>
  evaluate(p.config, {}, undefined, locale, p.servers, p.guests);

describe('the order of the findings', () => {
  it('knows the consequence of every check, each once', () => {
    const ids = consequenceIds();
    expect([...ids].sort()).toEqual(registry.map((r) => r.id).sort());
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('goes by severity, then by what can happen, then by what is so already', () => {
    const f = (ruleId: string, severity: 'critical' | 'warning', live?: 'servers') => ({
      ...{ ruleId, severity },
      ...(live ? { live } : {}),
    });
    const list = [
      f('ceph.network-speed', 'warning'),
      f('spof.boot-disk', 'warning'),
      f('live.services', 'warning', 'servers'),
      f('backup.no-offsite', 'warning'),
      f('spof.single-nic', 'critical'),
    ];
    expect(list.sort(byImportance).map((x) => x.ruleId)).toEqual([
      ...['spof.single-nic', 'backup.no-offsite', 'live.services', 'spof.boot-disk'],
      'ceph.network-speed',
    ]);
  });

  it('is that of the evaluation too', () => {
    const c = cleanConfig();
    c.storage.bootDisk = 'single';
    c.backup.offsiteCopy = false;
    const open = evaluate(c).findings.filter((f) => f.severity === 'warning');
    expect(open.map((f) => f.ruleId)).toEqual(['backup.no-offsite', 'spof.boot-disk']);
    expect(open.map((f) => consequenceOf(f.ruleId))).toEqual(['data', 'outage']);
  });
});

describe('the parts of the page', () => {
  it('keep the running servers apart from the design, and leave nothing out', () => {
    const p = imported((s) => {
      s.operations.services =
        'Id=pveproxy.service\nActiveState=failed\nSubState=failed\nNRestarts=0';
    });
    const e = check(p);
    const parts = healthParts(e);
    expect([parts.first!, ...parts.live].map((f) => f.ruleId)).toContain('live.services');
    expect(parts.design.every((f) => !f.live)).toBe(true);
    const shown = [
      // Where to begin stands at the top only.
      parts.first!,
      ...parts.live,
      ...parts.design,
      ...parts.recommendations,
      ...parts.accepted,
    ];
    expect(shown.length).toBe(e.findings.length);
    expect(new Set(shown).size).toBe(shown.length);
    expect(parts.first).toBe(e.findings[0]);
    // The score adds up from what is shown.
    expect(e.score).toBe(
      Math.max(
        0,
        100 -
          e.counts.critical * PENALTY.critical -
          e.counts.warning * PENALTY.warning -
          e.questions.points,
      ),
    );
  });

  it('have no beginning when there are only recommendations', () => {
    const parts = healthParts(evaluate(cleanConfig()));
    expect(parts.first).toBeNull();
    expect(parts.design).toEqual([]);
  });

  it('stand under what happens, critical ones by themselves and first', () => {
    const c = cleanConfig();
    c.storage.bootDisk = 'single';
    c.backup.offsiteCopy = false;
    const [data, outage] = evaluate(c).findings.filter((f) => f.severity === 'warning');
    const critical = { ...outage!, severity: 'critical' as const };
    const groups = byConsequence([critical, data!, outage!]);
    expect(groups.map((g) => [g.of, g.findings.length])).toEqual([
      ['critical', 1],
      ['data', 1],
      ['outage', 1],
    ]);
    expect(byConsequence([])).toEqual([]);
  });

  it('name in one line whom a finding is about', () => {
    const items = (...names: string[]) => names.map((name) => ({ name, note: 'x' }));
    expect(namesOf([])).toBe('');
    expect(namesOf([{ name: 'pve2', note: '28 of 31 GB' }])).toBe('pve2 · 28 of 31 GB');
    expect(namesOf([{ name: 'pve2' }])).toBe('pve2');
    expect(namesOf(items('a', 'b', 'c', 'd'))).toBe('a, b, c, d');
    expect(namesOf(items('a', 'b', 'c', 'd', 'e'))).toBe('a, b, c +2');
    // The same folder in two containers is one name.
    expect(namesOf(items('a', 'a', 'b'))).toBe('a, b');
  });

  it('put every check into a step', () => {
    for (const r of registry) expect(stepOfRule(r.id), r.id).toMatch(/^[a-z]+$/);
    expect(stepOfRule('ceph.dedicated-network')).toBe('network');
    expect(parseHash(toHash({ view: 'health' }))).toEqual({ view: 'health' });
  });
});

describe('a cluster that runs already', () => {
  const find = (c: ProjectConfig, id: string, locale: 'en' | 'de' = 'en') =>
    evaluate(c, {}, undefined, locale).findings.find((f) => f.ruleId === id);

  it('gets advice it can follow, in both languages', () => {
    const c = cleanConfig();
    c.storage.bootDisk = 'single';
    expect(find(c, 'spof.boot-disk')!.detail).toMatch(/selectable in the installer/);
    const running = structuredClone(c);
    running.meta.running = true;
    const f = find(running, 'spof.boot-disk')!;
    expect(f.detail).toMatch(/one server at a time/);
    // An accepted risk stays accepted.
    expect(f.fingerprint).toBe(find(c, 'spof.boot-disk')!.fingerprint);
    expect(find(running, 'spof.boot-disk', 'de')!.detail).toMatch(/Server für Server/);
  });

  it('gets no notes that only help when building, and no plans', () => {
    const e = check(imported());
    const ids = [...e.findings.map((f) => f.ruleId), ...e.passed.map((p) => p.id)];
    expect(ids.filter((id) => ONLY_WHEN_BUILDING.has(id))).toEqual([]);
    const titles = [...e.findings, ...e.unknown].map((f) => f.title).join('\n');
    expect(titles).not.toMatch(/planned/);
    expect(e.unknown.map((u) => u.title)).toContain('No UPS');
  });

  it('is spoken of with other words only for checks that exist, and only notes are left out', () => {
    const ids = new Set(registry.map((r) => r.id));
    for (const id of [...Object.keys(MESSAGES.en.rules.running), ...ONLY_WHEN_BUILDING])
      expect(ids.has(id), id).toBe(true);
    expect(Object.keys(MESSAGES.de.rules.running)).toEqual(Object.keys(MESSAGES.en.rules.running));
    expect(CONSEQUENCES).toHaveLength(Object.keys(MESSAGES.en.health.consequence).length);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  afterUpdate,
  backBlocks,
  currentServer,
  emptyBlocks,
  nextPart,
  partsOf,
  startMaintenance,
} from '../src/engine/updateRound.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { readiness } from '../src/engine/readiness.ts';
import { openRounds } from '../src/lib/openRounds.ts';
import { operationPage, topTab } from '../src/lib/places.ts';
import { parseHash, toHash, type Route } from '../src/lib/routes.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema, type ProjectData } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const NOW = new Date('2026-12-22T12:30:00Z');
const cluster = (change: (s: Raw, i: number) => void = () => {}): ProjectData => {
  const raw = fakeCluster((s, i) => {
    s.collectedAt = '2026-12-22T12:00:00Z';
    change(s, i);
  });
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error('import');
  const servers = Object.fromEntries(
    raw.map((s, i) => [String(i + 1), factsOf(s as never)]),
  ) as Record<string, ServerFacts>;
  return { ...r.project, servers };
};

describe('a server taken out for maintenance', () => {
  const p = cluster();
  const round = startMaintenance(p.config, p.servers, 2, NOW);

  it('is one server on the way of an update round, and is kept in the project', () => {
    expect(round).toMatchObject({ for: 'maintenance', order: [2], part: 'empty' });
    expect(ProjectDataSchema.safeParse({ ...p, updateRound: round }).success).toBe(true);
    expect(openRounds({ ...p, updateRound: round })).toMatchObject([
      { kind: 'maintenance', name: 'pve2', route: { view: 'maintenance', node: 2 } },
    ]);
  });

  it('gives its guests away and gets the same ones back', () => {
    const away = emptyBlocks(round, 'pve2', p.config).flatMap((b) => b.commands.split('\n'));
    const back = backBlocks(round, 'pve2', p.config).flatMap((b) => b.commands.split('\n'));
    const ids = (list: string[], verb: RegExp) => list.filter((l) => verb.test(l)).map((l) => l.split(' ')[2]).sort(); // prettier-ignore
    expect(away.length).toBeGreaterThan(0);
    expect(ids(back, / migrate /)).toEqual(ids(away, / migrate /));
    expect(ids(back, / start /)).toEqual(ids(away, / shutdown /));
  });

  it('ends after its one server, and does not ask for updates', () => {
    let r = round;
    for (const part of partsOf(p.config)) {
      expect(r.part).toBe(part);
      r = nextPart(r, p.config, NOW);
    }
    expect(currentServer(r)).toBeNull();
    const later = cluster((s) => {
      s.collectedAt = '2026-12-22T14:00:00Z';
    });
    const lines = afterUpdate(round, 2, later.config, later.servers, 'en').map((l) => l.text);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join()).not.toMatch(/update/i);
  });
});

describe('the emergency pages', () => {
  it('belong to Operation and have addresses of their own', () => {
    const routes: Route[] = [
      { view: 'trouble' },
      { view: 'trouble', guest: 304 },
      { view: 'bring-back', guest: 304 },
      { view: 'maintenance', node: 2 },
    ];
    for (const r of routes) {
      expect(parseHash(toHash(r))).toEqual(r);
      expect(topTab(r, true)).toBe('operation');
    }
    expect(operationPage('bring-back')).toBe('loss');
    expect(operationPage('maintenance')).toBe('servers');
  });

  it('find every chapter in the sheet, whatever level the documents have', () => {
    for (const locale of ['en', 'de'] as const) {
      const p = cluster();
      p.config.report = { ...p.config.report, level: 'emergency' };
      const ids = buildReport(p, { locale }).report.chapters.map((c) => c.id);
      for (const id of ['emFirst', 'emAddresses', 'emCases', 'emOff', 'emOn'] as const)
        expect(ids).toContain(id);
    }
  });
});

describe('ready for a loss', () => {
  const item = (p: ProjectData, id: string) =>
    readiness(p, { now: NOW.getTime(), service: false }).find((i) => i.id === id);

  it('asks for the emergency sheet on paper once a year', () => {
    const p = cluster();
    expect(item(p, 'sheet')).toMatchObject({ state: 'missing' });
    p.ready = { sheet: '2026-12-01' };
    expect(item(p, 'sheet')).toMatchObject({ state: 'ok' });
    p.ready = { sheet: '2025-01-01' };
    expect(item(p, 'sheet')).toMatchObject({ state: 'old' });
  });

  it('does not take a copy in the same building for one that survives', () => {
    const p = cluster();
    p.config.backup = { ...p.config.backup, solution: 'pbs', offsiteCopy: true };
    p.config.rooms.offsite = 'external';
    expect(item(p, 'offsite')).toMatchObject({ state: 'ok' });
    p.config.rooms.offsite = 'building';
    expect(item(p, 'offsite')).toMatchObject({ state: 'missing', why: 'sameBuilding' });
  });
});

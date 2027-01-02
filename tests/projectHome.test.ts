// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { openItems } from '../src/engine/openItems.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import type { Finding } from '../src/engine/rulesEngine.ts';
import type { HelpId } from '../src/engine/lineHelp.ts';
import type { CheckLine } from '../src/engine/verifyServers.ts';
import type { OpenRound } from '../src/lib/openRounds.ts';
import {
  editDays,
  editedKeys,
  homeEvents,
  homeFacts,
  homeOfProject,
  type HomeInput,
  type HomeItem,
} from '../src/lib/projectHome.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { homeOf, namedProject, newProject } from '../src/store/newProject.ts';
import { fakeCluster } from './clusterFixture.ts';

const line = (help: HelpId): CheckLine => ({ state: 'fail', help, text: help });
const round = (kind: OpenRound['kind'], waits?: OpenRound['waits']): OpenRound => ({
  ...{ kind, name: 'pve2', route: { view: 'updates' } },
  ...(waits && { waits }),
});
const worn = { title: 'SSD worn', severity: 'warning' } as Finding;
const running: HomeInput = {
  ...{ state: 'running', inUse: true, begun: true },
  ...{ problems: [], rounds: [], warnings: [], design: [], counts: { critical: 0, warning: 0 } },
  ...{ readAt: '2026-12-25T06:00:00.000Z', doubt: false, due: 0, planLeft: false },
  loss: { open: 0, total: 8 },
};
const planned: HomeInput = { ...running, state: 'planned', inUse: false, readAt: '', doubt: true };
const config = createDefaultProject(new Date(0)).config;
const design = openItems(config, evaluate(config, {}).findings, 0);
const name = (i: HomeItem | null) =>
  !i ? null : i.kind === 'problem' ? i.line.text : i.kind === 'round' ? i.round.kind : i.kind;
const all = (p: HomeInput) => {
  const { next, open } = homeOfProject(p);
  return [name(next), ...open.map(name)];
};

describe('the next step of a project', () => {
  it('begins with the first question, then finishes the design before anything is set up', () => {
    expect(all({ ...planned, begun: false, planLeft: true, design })).toEqual(['begin']);
    expect(design.length).toBeGreaterThan(2);
    const open = homeOfProject({ ...planned, planLeft: true, design });
    expect(open.next).toEqual({ kind: 'design', item: design[0] });
    // Nothing of an unfinished design leads to the deployment.
    expect(open.open.map((i) => i.kind)).not.toContain('plan');
    expect(open.open).toHaveLength(design.length - 1);
    expect(all({ ...planned, planLeft: true })).toEqual(['plan']);
  });

  it('is the plan while the servers are set up, and what the design lacks comes after', () => {
    const p = {
      ...planned,
      state: 'building' as const,
      planLeft: true,
      design: design.slice(0, 1),
    };
    expect(all(p)).toEqual(['plan', 'design']);
  });

  it('takes what cannot wait first, then what somebody began', () => {
    const p: HomeInput = {
      ...running,
      problems: [line('filling'), line('backupFailed'), line('offline')],
      ...{ rounds: [round('change'), round('updates')], due: 2, planLeft: true, warnings: [worn] },
      ...{ design, loss: { open: 3, total: 8 }, counts: { critical: 0, warning: 2 } },
    };
    const names = all(p);
    expect(names.slice(0, 9)).toEqual(['offline', 'updates', 'backupFailed', 'due', 'change', 'plan', 'filling', 'warning', 'findings']); // prettier-ignore
    expect(names.at(-1)).toBe('loss');
  });

  it('names the open change, not the one that waits behind it, and a repair before all', () => {
    const waiting = { ...running, rounds: [round('waits'), round('change')] };
    expect(all(waiting)).toEqual(['change', 'waits']);
    const p = { ...waiting, rounds: [round('waits'), round('updates'), { ...round('change'), repair: true as const }] }; // prettier-ignore
    expect(all(p)).toEqual(['change', 'updates', 'waits']);
  });

  it('asks for a new read first, and keeps what the old one found, with its date', () => {
    const p: HomeInput = { ...running, doubt: true, problems: [line('offline')], warnings: [worn] };
    expect(all({ ...p, due: 1 })).toEqual(['read', 'offline', 'due']);
    expect(homeOfProject(p).open[0]).toMatchObject({ kind: 'problem', asOf: running.readAt });
    expect(homeOfProject(p).next).toEqual({ kind: 'read', never: false, failed: false });
    expect(homeOfProject({ ...p, failed: true }).next).toMatchObject({ failed: true });
    expect(homeOfProject({ ...p, readAt: '', problems: [] }).next).toMatchObject({ never: true });
    expect(all({ ...p, rounds: [round('updates')] })).toEqual(['updates', 'read', 'offline']);
  });

  it('leaves a running cluster in peace with what it can live with', () => {
    expect(homeOfProject(running)).toEqual({ next: null, open: [] });
    const waits = round('change', { until: '2027-01-10', what: 'the disks' });
    const counts = { critical: 0, warning: 2 };
    const p = { ...running, design, counts, loss: { open: 3, total: 8 }, rounds: [waits] };
    const { next, open } = homeOfProject(p);
    expect(next).toBeNull();
    expect(open.map((i) => i.kind)).toEqual(expect.arrayContaining(['findings', 'loss', 'round']));
    // An answer missing in the design is no fault of the cluster either.
    const missing = design.filter((i) => i.kind !== 'finding').slice(0, 1);
    expect(homeOfProject({ ...running, design: missing }).next).toBeNull();
  });
});

describe('where a project opens', () => {
  it('is its first question as long as nothing is answered, then its home', () => {
    const first = { view: 'wizard', step: 'servers' };
    expect(homeOf(newProject())).toEqual(first);
    const named = namedProject({ name: 'Office', purpose: 'homelab', servers: 'installed' });
    expect(homeOf(named)).toEqual(first);
    const one = structuredClone(named);
    one.config.cluster.nodeCount = 5;
    expect(homeOf(one)).toEqual({ view: 'home' });
    for (const s of SAMPLES) expect(homeOf(s.build()), s.id).toEqual({ view: 'home' });
  });
});

describe('what happened last', () => {
  const project = (): ProjectData => {
    const p = createDefaultProject(new Date(2026, 11, 1, 9, 0));
    p.taskLog = [
      ...[{ task: 'a', title: 'Look at the UPS', day: '2026-12-20', who: 'Kim' }],
      ...[{ task: 'b', title: '', day: '2026-12-24', who: '', by: 'read' as const }],
    ].map((e) => ({ ...e, result: 'ok' as const, note: '' }));
    p.history = [
      {
        ...{ name: 'More memory', startedAt: new Date(2026, 11, 18).toISOString() },
        ...{ finishedAt: new Date(2026, 11, 20, 15, 0).toISOString() },
        ...{ added: [], removed: [], areas: [], open: 0, note: '' },
      },
    ];
    p.restoreTests = {
      done: [{ guest: 100, name: 'web', day: '2026-12-22', result: 'problem', minutes: null }],
    };
    return p;
  };

  it('is told with the newest first, without what a read ticked by itself', () => {
    const list = homeEvents(project());
    expect(list.map((e) => e.kind)).toEqual(['restore', 'changeDone', 'task', 'created']);
    expect(list[0]).toMatchObject({ ok: false, name: 'web' });
    expect(list[2]).toMatchObject({ who: 'Kim', ok: true });
  });

  it('compares the last version of a day with the one before it', () => {
    const at = (d: number, h: number) => new Date(2026, 11, d, h, 0).toISOString();
    const v = (revision: number | null, d: number, h: number, by?: string) => ({
      ...{ revision, savedAt: at(d, h) },
      ...(by === 'read' ? { byRead: true } : { by }),
    });
    const versions = [
      v(null, 25, 10, 'Kim'),
      ...[v(8, 25, 9, 'Alex'), v(7, 25, 2, 'read'), v(6, 24, 2, 'read')],
      ...[v(5, 20, 11, 'Kim'), v(4, 20, 10, 'Kim')],
    ];
    const days = editDays(versions);
    expect(days.map((d) => [d.after.revision, d.before.map((v) => v.revision), d.who])).toEqual([
      // Each beside what they did themselves (round 29).
      [null, [8], 'Kim'],
      [8, [7], 'Alex'],
      [5, [4], 'Kim'],
    ]);
    // A single version has nothing to be compared with.
    expect(editDays([v(null, 25, 10)])).toEqual([]);
    expect(editDays([])).toEqual([]);
  });

  it('does not tell the same twice', () => {
    expect(editedKeys(['config.storage.primary', 'taskLog', 'history', 'guests'])).toEqual(['config.storage.primary', 'guests']); // prettier-ignore
  });
});

describe('the cluster at a glance', () => {
  it('counts what the last read saw, and only the plan without one', () => {
    const now = new Date(2026, 11, 22, 12, 0);
    const raw = fakeCluster((s) => (s.collectedAt = now.toISOString()));
    const r = importCluster(raw as never, createDefaultProject());
    if (!r.ok) throw new Error('import');
    const servers = Object.fromEntries(raw.map((s, i) => [String(i + 1), factsOf(s as never)]));
    const f = homeFacts({ ...r.project, servers }, now.getTime());
    expect(f.servers).toBe(3);
    expect(f.online).toBe(3);
    expect(f.guests.all).toBeGreaterThan(0);
    expect(f.guests.on).toBeLessThanOrEqual(f.guests.all!);

    const plan = homeFacts(createDefaultProject(now), now.getTime());
    expect(plan).toMatchObject({ online: null, fullest: null, services: { on: 0, all: 0 } });
    expect(plan.guests).toMatchObject({ planned: 0, all: null });
  });
});

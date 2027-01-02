// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { LINE_HELP, type HelpId } from '../src/engine/lineHelp.ts';
import { serverViews } from '../src/engine/serverView.ts';
import type { CheckLine } from '../src/engine/verifyServers.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { LINE_GO } from '../src/lib/lineHelpGo.ts';
import { operationOf, problemsOf } from '../src/lib/operation.ts';
import { PARTS } from '../src/lib/places.ts';
import { parseHash, toHash } from '../src/lib/routes.ts';
import { byUrgency, verdictOf } from '../src/lib/verdict.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const NOW = Date.parse('2026-12-22T12:30:00Z');
const read = (change: (s: Raw, i: number) => void = () => {}) => {
  const raw = fakeCluster((s, i) => {
    s.collectedAt = '2026-12-22T02:30:00Z';
    change(s, i);
  });
  const servers = Object.fromEntries(
    raw.map((s, i) => [String(i + 1), factsOf(s as never)]),
  ) as Record<string, ServerFacts>;
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error('import');
  return { config: r.project.config, servers };
};

describe('the first sentence of the day', () => {
  const line = (help: HelpId): CheckLine => ({ state: 'fail', text: help, help });
  const none = { problems: [], warnings: 0, due: 0, unknown: 0, doubt: false };

  it('is good only when everything was read, and never after a doubtful read', () => {
    expect(verdictOf(none)).toMatchObject({ level: 'good', says: 'good' });
    expect(verdictOf({ ...none, unknown: 2 })).toMatchObject({ level: 'good', says: 'mostly' });
    expect(verdictOf({ ...none, doubt: true })).toMatchObject({ level: 'unknown' });
    // A fault that was read says nothing about now either.
    const old = verdictOf({ ...none, doubt: true, problems: [line('ceph')] });
    expect(old).toMatchObject({ level: 'unknown', counts: { now: 1 } });
  });

  it('goes by the most urgent, and counts the rest', () => {
    const of = (...ids: HelpId[]) => verdictOf({ ...none, due: 1, problems: ids.map(line) });
    expect(of('noGc')).toMatchObject({ level: 'warn', says: 'week', counts: { week: 1 }, due: 1 });
    expect(of('noGc', 'storedDamaged')).toMatchObject({ level: 'warn', says: 'today' });
    expect(of('noGc', 'storageOff')).toMatchObject({ level: 'bad', says: 'now' });
    expect(of('notQuorate')).toMatchObject({ level: 'bad', says: 'stands' });
    expect(byUrgency([line('noGc'), line('zfs'), line('ceph')]).map((l) => l.text)).toEqual([
      ...['ceph', 'zfs', 'noGc'],
    ]);
  });
});

describe('a red line', () => {
  it('always says what it means and what to do', () => {
    const { config, servers } = read((s) => {
      s.storage.cephStatus.health.status = 'HEALTH_ERR';
      s.operations.backups = [{ end: NOW / 1000, guest: null, result: 'failed' }];
      s.cluster.jobs = '';
    });
    const bad = problemsOf(operationOf({ config, servers }, NOW, 'en'));
    expect(bad.length).toBeGreaterThan(1);
    expect(bad.filter((l) => !l.help).map((l) => l.text)).toEqual([]);
  });

  it('leads to a part that exists', () => {
    for (const id of Object.keys(LINE_HELP) as HelpId[]) {
      const go = LINE_GO[id];
      if (go && 'part' in go) expect(PARTS[go.part], id).toBeDefined();
      if (go && 'route' in go) expect(parseHash(toHash(go.route)), id).toEqual(go.route);
      for (const m of Object.values(MESSAGES))
        expect(m.engine.lineHelp.lines[id].todo.length, id).toBeGreaterThan(20);
    }
  });
});

describe('a server in one place', () => {
  it('has its address, state, guests and machine from the read', () => {
    const { config, servers } = read();
    const [one] = serverViews(config, servers, 'en');
    expect(one).toMatchObject({ node: 1, host: 'pve1', is: 'on', addressRead: true });
    expect(one!.address).toBe(servers['1']!.management!.cidr.split('/')[0]);
    expect(one!.guests!.every((g) => g.node === 'pve1')).toBe(true);
    expect(one!.guestGb).toBe(
      one!.guests!.filter((g) => g.running).reduce((sum, g) => sum + g.memoryGb, 0),
    );
  });

  it('says what is only planned or not known, instead of zero', () => {
    const [one] = serverViews(createDefaultConfig(), {}, 'en');
    expect(one).toMatchObject({
      ...{ addressRead: false, is: 'unread', guests: null, guestGb: null, updates: null },
      facts: null,
    });
    expect(one!.address).toMatch(/^10\.10\.10\./);
  });

  it('has an address of its own in the app', () => {
    expect(parseHash('#/servers/3')).toEqual({ view: 'servers', node: 3 });
    expect(toHash({ view: 'servers', node: 3 })).toBe('#/servers/3');
    expect(parseHash('#/servers/x')).toEqual({ view: 'servers' });
  });
});

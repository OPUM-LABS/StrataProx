// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { factsOf } from '../src/engine/collector.ts';
import { keepKnown, measuredPower, wattsToPlan } from '../src/engine/measuredPower.ts';
import { applyRead } from '../src/engine/applyRead.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const base = factsOf(fakeCluster()[0] as never);
const read = (now: number | null, high = now, since = '2026-12-22', more = {}): ServerFacts => ({
  ...base,
  ...more,
  power: { now, high, since },
});

describe('the highest watts', () => {
  it('stay from read to read, with the day of the first', () => {
    const first = read(300, 410, '2026-11-01');
    const next = keepKnown(first, read(220, 250));
    expect(next.power).toEqual({ now: 220, high: 410, since: '2026-11-01' });
    expect(keepKnown(next, read(520)).power).toEqual({ now: 520, high: 520, since: '2026-11-01' });
  });

  it('stay when one read does not tell them', () => {
    const silent = read(1);
    delete silent.power;
    expect(keepKnown(read(300), silent).power?.high).toBe(300);
    expect(keepKnown(read(300), read(null)).power?.high).toBe(300);
    expect(keepKnown(undefined, silent).power).toBeUndefined();
  });

  it('are not those of another machine at the same place', () => {
    const other = read(200, 200, '2026-12-22', { hardware: { ...base.hardware, serial: 'NEW1' } });
    expect(keepKnown(read(500), other).power?.high).toBe(200);
  });

  it('are kept by the page and by the nightly read alike', () => {
    const raw = fakeCluster();
    const r = importCluster(raw, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const project = structuredClone(r.project);
    project.servers['1'] = {
      ...project.servers['1']!,
      power: { now: 300, high: 480, since: '2026-11-01' },
    };
    const night = applyRead(project, JSON.stringify(raw[0]))!;
    expect(night.servers['1']!.power?.high).toBe(480);
    const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
    store.getState().loadProject(project);
    store.getState().storeServer(1, factsOf(raw[0] as never));
    expect(store.getState().servers['1']).toEqual(night.servers['1']);
    store.getState().applyServer(1, factsOf(raw[0] as never));
    expect(store.getState().servers['1']!.power?.high).toBe(480);
  });
});

describe('what the design shows of it', () => {
  it('is the highest of all servers, and who does not tell', () => {
    const servers = {
      '1': read(200, 390),
      '2': read(210, 412, '2026-12-01', { host: 'pve2' }),
      '3': { ...read(null, null, '', { host: 'pve3' }), power: { now: null, high: null, since: '', toolMissing: true } }, // prettier-ignore
      '4': read(null, null, '', { host: 'pve4' }),
      '9': read(900, 900, '', { host: 'gone' }),
    };
    expect(measuredPower(servers, 4)).toEqual({
      high: { watts: 412, host: 'pve2', since: '2026-12-01' },
      toolMissing: ['pve3'],
      silent: ['pve4'],
    });
    expect(wattsToPlan(412)).toBe(420);
    expect(wattsToPlan(420)).toBe(420);
    expect(measuredPower({ '1': base }, 3)).toBeNull();
  });
});

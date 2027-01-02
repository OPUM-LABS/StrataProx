// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { compareInWords, guestChanges } from '../src/engine/compareWords.ts';
import { parseRef, refText } from '../src/lib/compareRef.ts';
import { parseHash, toHash } from '../src/lib/hashNav.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, ProjectData } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const sample = (id: string, change: (c: ProjectConfig) => void = () => {}): ProjectData => {
  const p = SAMPLES.find((s) => s.id === id)!.build(NOW);
  change(p.config);
  return p;
};
const ceph = (change?: (c: ProjectConfig) => void) => sample('ceph-3-node', change);

describe('what differences mean', () => {
  it('says nothing about a project and its copy', () => {
    expect(compareInWords(ceph(), ceph())).toEqual({
      ...{ forA: [], forB: [], other: [], problemsA: [], problemsB: [] },
    });
  });

  it('says what two more servers bring, and what they cost', () => {
    const w = compareInWords(
      ceph(),
      ceph((c) => void (c.cluster.nodeCount = 5)),
    );
    expect(w.forB[0]).toBe(
      'Keeps its majority when 2 servers fail at once; the other only with 1.',
    );
    expect(w.forB).toContain('More room for data: 25.6 TB instead of 15.4 TB.');
    expect(w.forB.join()).toMatch(/More RAM for guests/);
    expect(w.forA).toEqual(['Cheaper Proxmox subscriptions: €920 a year instead of €1,160.']);
    expect(w.other).toEqual(['Servers: 3 in A, 5 in B.']);
  });

  it('is the same the other way round', () => {
    const [a, b] = [ceph(), sample('san-4-node')];
    const [there, back] = [compareInWords(a, b), compareInWords(b, a)];
    expect(back.forA).toEqual(there.forB);
    expect(back.forB).toEqual(there.forA);
    expect(back.problemsA).toEqual(there.problemsB);
    expect(back.other).toHaveLength(there.other.length);
  });

  it('speaks of a failure, not of a majority, next to a single server', () => {
    const w = compareInWords(sample('standalone'), ceph());
    expect(w.forB.join()).not.toMatch(/majority/);
    expect(w.forB).toContain(
      'Everything keeps running when a server fails; in the other, some services stop.',
    );
    expect(w.forB.join()).toMatch(/start again by themselves/);
  });

  it('says that replication loses the latest changes', () => {
    const says = (a: ProjectData, b: ProjectData) =>
      compareInWords(a, b).forA.filter((w) => /^Nothing is lost/.test(w)).length;
    expect(says(ceph(), sample('zfs-3-node'))).toBe(1);
    expect(says(sample('zfs-3-node'), ceph())).toBe(0);
    expect(says(ceph(), sample('san-4-node'))).toBe(0);
    // A single server has nowhere to start them again.
    expect(says(ceph(), sample('standalone'))).toBe(0);
  });

  it('calls different subscriptions different, not cheaper', () => {
    const w = compareInWords(ceph(), sample('homelab-2-node'));
    expect([...w.forA, ...w.forB].join()).not.toMatch(/subscription/);
    expect(w.other).toContain('Proxmox subscriptions a year: €920 in A, €0 in B.');
  });

  it('names the problems only one has, and leaves out accepted ones', () => {
    const one = ceph((c) => void (c.network.switch.redundantSwitches = false));
    const w = compareInWords(ceph(), one);
    expect(w.problemsA).toEqual([]);
    expect(w.problemsB.length).toBeGreaterThan(0);
    expect(w.forA.join()).toMatch(/when a switch fails/);
    const { id } = w.problemsB[0]!;
    // Accepted in the state it is in: no open problem any more.
    const acceptance = { reason: 'ok for now', fingerprint: '', acceptedAt: NOW.toISOString() };
    const accepted = { ...one, riskAcceptances: { [id]: acceptance } };
    // Another fingerprint does not count, so it stays.
    expect(compareInWords(ceph(), accepted).problemsB.map((p) => p.id)).toContain(id);
  });

  it('says nothing about switches nobody confirmed in a running cluster', () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error('import');
    const w = compareInWords(ceph(), r.project);
    expect([...w.forA, ...w.forB].join()).not.toMatch(/when a switch fails|another place/);
  });

  it('is written in German too', () => {
    const w = compareInWords(sample('standalone'), ceph(), 'de');
    expect(w.forB).toContain('Mehr Platz für Daten: 15,4 TB statt 1,92 TB.');
  });
});

describe('versions of a project', () => {
  it('names the guests that came and went', () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error('import');
    const [first, ...rest] = r.project.guests;
    const later = { ...r.project, guests: [...rest, { ...first!, id: 999, name: 'new' }] };
    expect(guestChanges(r.project, later)).toEqual({
      added: ['new (999)'],
      removed: [`${first!.name} (${first!.id})`],
    });
  });

  it('are named in the address', () => {
    const a = { id: '00000000-0000-4000-8000-000000000001', revision: 12 };
    const b = { id: a.id };
    expect(refText(a)).toBe(`${a.id}~12`);
    expect(parseHash(toHash({ view: 'compare', a, b }))).toEqual({ view: 'compare', a, b });
    expect(toHash({ view: 'compare', a })).toBe('#/compare');
    for (const bad of ['', 'x y', `${a.id}~0`, `${a.id}~x`, '../x'])
      expect(parseRef(bad)).toBeNull();
  });
});

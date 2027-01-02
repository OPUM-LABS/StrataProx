// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { readBeforeChange } from '../src/lib/readBefore.ts';
import { sameWork } from '../src/lib/withoutReads.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { fakeCluster } from './clusterFixture.ts';

function cluster(readAt: string): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  for (const f of Object.values(p.servers)) f.collectedAt = readAt;
  return p;
}
const log = (finishedAt: string, open = 0) =>
  ({ name: 'More RAM', startedAt: '2026-12-31T09:00:00.000Z', finishedAt, open, added: [], removed: [], areas: [], note: '' }); // prettier-ignore

describe('reading again after a change', () => {
  const p = cluster('2026-12-31T10:00:00.000Z');
  const said = (finishedAt: string, open = 0) =>
    readBeforeChange({ servers: p.servers, history: [log(finishedAt, open)] as never });
  it('is not asked for when a read has just confirmed it', () => {
    expect(said('2026-12-31T10:00:40.000Z')).toBeNull();
    // With a step left, or later, nobody knows.
    expect(said('2026-12-31T10:00:40.000Z', 1)).toBe('More RAM');
    expect(said('2026-12-31T10:30:00.000Z')).toBe('More RAM');
  });
});

describe('two copies of a project', () => {
  it('are the same work when only a read lies between them', () => {
    const a = cluster('2026-12-31T10:00:00.000Z');
    const b = cluster('2026-12-31T22:00:00.000Z');
    b.config.meta = { ...a.config.meta };
    b.guests = structuredClone(a.guests);
    expect(sameWork(a, b)).toBe(true);
    b.guests[0]!.memoryGb += 1;
    expect(sameWork(a, b)).toBe(false);
  });
  it('are not when somebody has ticked something', () => {
    const a = cluster('2026-12-31T10:00:00.000Z');
    const b = structuredClone(a);
    b.checklistState = { 'operate.restore-test': true };
    expect(sameWork(a, b)).toBe(false);
  });
});

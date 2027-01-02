// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { compareProjects } from '../src/engine/compareProjects.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { parseHash, toHash } from '../src/lib/hashNav.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
const sample = (id: string): ProjectData => SAMPLES.find((s) => s.id === id)!.build(NOW);

describe('variant comparison', () => {
  it('shows no difference between a project and its copy', () => {
    const a = sample('ceph-3-node');
    const groups = compareProjects(a, structuredClone(a));
    expect(groups[0]!.title).toBe('Design check');
    expect(groups.flatMap((g) => g.rows).some((r) => r.differs)).toBe(false);
  });

  it('marks what a changed variant does differently', () => {
    const a = sample('ceph-3-node');
    const b = structuredClone(a);
    b.config.cluster.nodeCount = 5;
    b.checklistState = { 'prep.firmware': true };
    const rows = compareProjects(a, b).flatMap((g) => g.rows);
    const differs = rows.filter((r) => r.differs).map((r) => r.label);
    expect(differs).toContain('Steps in the deployment plan');
    expect(differs.length).toBeGreaterThan(1);
    expect(rows.find((r) => r.label === 'Steps in the deployment plan')!.b).toMatch(/^1 of /);
  });

  it('lists facts only one project has, with nothing on the other side', () => {
    const groups = compareProjects(sample('ceph-3-node'), sample('standalone'));
    const rows = groups.flatMap((g) => g.rows);
    const oneSided = rows.filter((r) => r.a === null || r.b === null);
    expect(oneSided.length).toBeGreaterThan(0);
    expect(oneSided.every((r) => r.differs)).toBe(true);
  });

  it('is written in the chosen language and copes with an unreadable project', () => {
    const groups = compareProjects(sample('ceph-3-node'), null, 'de');
    expect(groups[0]!.title).toBe('Zustand');
    expect(groups[0]!.rows.every((r) => r.b === null)).toBe(true);
  });

  it('has its own address', () => {
    expect(parseHash('#/compare')).toEqual({ view: 'compare' });
    expect(toHash({ view: 'compare' })).toBe('#/compare');
  });
});

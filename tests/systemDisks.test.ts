// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { operationOf } from '../src/lib/operation.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { fakeCluster } from './clusterFixture.ts';

/** Beside Ceph, ZFS is only on the disks Proxmox VE is installed on. */
describe('ZFS in the health of a cluster', () => {
  const now = new Date('2026-12-27T12:00:00Z');
  const lines = (pools: { name: string; well: boolean }[]) => {
    const r = importCluster(
      fakeCluster((raw) => void Object.assign(raw as object, { collectedAt: now.toISOString() })),
      createDefaultProject(),
    );
    if (!('project' in r)) throw new Error('not read');
    for (const f of Object.values(r.project.servers)) f.zfs = pools;
    return operationOf(r.project, now.getTime(), 'en')
      .health.map((l) => `${l.state}: ${l.text}`)
      .filter((l) => l.includes('ZFS'));
  };
  it('names the system disks when they are all there is', () => {
    expect(lines([{ name: 'rpool', well: true }])).toEqual([
      'pass: The system disks are online and without errors (ZFS).',
    ]);
    expect(lines([{ name: 'rpool', well: false }])[0]).toMatch(
      /^fail: .*rpool \(the system disks\)/,
    );
  });
  it('speaks of pools when there are others', () => {
    const both = [
      { name: 'rpool', well: true },
      { name: 'tank', well: true },
    ];
    expect(lines(both)).toEqual(['pass: Every ZFS pool is online and without errors.']);
    expect(lines([both[0]!, { name: 'tank', well: false }])[0]).toMatch(/errors: tank$/);
  });
});

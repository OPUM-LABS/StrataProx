import { describe, expect, it } from 'vitest';
import { diffProjects } from '../src/engine/changePlan.ts';
import { diffStorage } from '../src/engine/storageChange.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { SAMPLES } from '../src/model/samples.ts';

const NOW = new Date('2026-12-18T10:00:00Z');
const sample = (id: string): ProjectConfig =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(NOW).config);
const changed = (before: ProjectConfig, edit: (c: ProjectConfig) => void) => {
  const after = structuredClone(before);
  edit(after);
  return diffStorage(before, after);
};

describe('storage changes by what they do to the data (v1.10 item 2)', () => {
  it('maps every storage field to a class, a listed reason, or nothing on purpose', () => {
    const ceph = sample('ceph-3-node');
    const san = sample('san-4-node');
    const kinds = (d: ReturnType<typeof diffStorage>) => [
      ...d.changes.map((c) => `${c.change.area}:${c.class}`),
      ...d.unplanned,
    ];
    expect(kinds(changed(ceph, (c) => (c.storage.primary = 'zfs-replication')))).toEqual([
      'primary:move',
    ]);
    expect(kinds(changed(ceph, (c) => (c.storage.ceph.replicas = 2)))).toEqual([
      'replicas:rewrite',
    ]);
    expect(kinds(changed(ceph, (c) => (c.storage.ceph.osdsPerNode += 1)))).toEqual([
      'osds:rewrite',
    ]);
    expect(kinds(changed(ceph, (c) => (c.storage.storageTopology = 'full-mesh')))).toEqual([
      'storageNetwork',
    ]);
    expect(
      kinds(
        changed(
          ceph,
          (c) => (c.storage.dedicatedStorageNetwork = !c.storage.dedicatedStorageNetwork),
        ),
      ),
    ).toEqual(['storageNetwork']);
    expect(san.storage.primary).toBe('shared-block');
    expect(kinds(changed(san, (c) => (c.storage.sharedBlockProtocol = 'fc')))).toEqual([
      'blockProtocol:move',
    ]);
    expect(kinds(changed(san, (c) => (c.storage.multipathPaths += 2)))).toEqual([
      'multipath:settings',
    ]);
    const nas = changed(san, (c) => (c.storage.primary = 'shared-file'));
    expect(kinds(nas)).toEqual(['primary:move']);
    // Not a change to the running cluster: sizing, boot disks of servers still to install,
    // and the protocol of a storage type not in use.
    expect(kinds(changed(ceph, (c) => (c.storage.ceph.plannedDataTb = 99)))).toEqual([]);
    expect(kinds(changed(ceph, (c) => (c.storage.bootDisk = 'single')))).toEqual([]);
    expect(kinds(changed(ceph, (c) => (c.storage.sharedFileProtocol = 'smb')))).toEqual([]);
  });

  it('checks the space where the data ends up, before anything moves', () => {
    const before = sample('ceph-3-node');
    const cap = (c: ProjectConfig) => diffStorage(before, c).changes[0]!.space!;
    // 2 → 3 copies with little data: fits.
    const small = structuredClone(before);
    small.storage.ceph.replicas = before.storage.ceph.replicas === 3 ? 2 : 3;
    small.storage.ceph.plannedDataTb = 1;
    expect(cap(small)).toMatchObject({ state: 'ok', dataTb: 1 });
    // More data than Ceph can hold with room to heal: flagged, and past the full ratio.
    const big = structuredClone(small);
    big.storage.ceph.plannedDataTb = 10_000;
    expect(cap(big)).toMatchObject({ state: 'over', full: true });
    // No data given: unknown, with the reason.
    const none = structuredClone(small);
    none.storage.ceph.plannedDataTb = 0;
    const was = structuredClone(before);
    was.storage.ceph.plannedDataTb = 0;
    expect(diffStorage(was, none).changes[0]!.space).toEqual({
      state: 'unknown',
      reason: 'noData',
    });
    // Moving to a NAS: its space is not modelled.
    const nas = structuredClone(before);
    nas.storage.primary = 'shared-file';
    expect(cap(nas)).toEqual({ state: 'unknown', reason: 'notModelled' });
    // Settings only: no space check.
    const san = sample('san-4-node');
    const paths = structuredClone(san);
    paths.storage.multipathPaths += 2;
    expect(diffStorage(san, paths).changes[0]!.space).toBeUndefined();
  });

  it('feeds the change plan as storage items', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.storage.primary = 'zfs-replication';
    const d = diffProjects(before, target);
    expect(d.items.filter((i) => i.kind === 'storage')).toHaveLength(1);
    expect(d.unplanned).toEqual([]);
  });
});

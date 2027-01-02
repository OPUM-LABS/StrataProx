// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { backupDataTb } from '../src/engine/backupSize.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import {
  describeZfs,
  storageCapacity,
  zfsEfficiency,
  zpoolCreate,
} from '../src/engine/storageCapacity.ts';
import { diffStorage } from '../src/engine/storageChange.ts';
import { StorageSchema, type ProjectConfig } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { cleanConfig, nodes } from './helpers.ts';

const zfs = (
  n: number,
  patch: Partial<ProjectConfig['storage']['zfs']> = {},
  plannedDataTb = 0,
): ProjectConfig => {
  const c = cleanConfig(nodes(n));
  c.storage.primary = 'zfs-replication';
  c.storage.plannedDataTb = plannedDataTb;
  Object.assign(c.storage.zfs, patch);
  return c;
};
const shared = (primary: 'shared-block' | 'shared-file', capacity: number, planned = 0) => {
  const c = cleanConfig(nodes(3));
  c.storage.primary = primary;
  c.storage.sharedCapacityTb = capacity;
  c.storage.plannedDataTb = planned;
  return c;
};
const finding = (c: ProjectConfig) =>
  evaluate(c, {}).findings.find((f) => f.ruleId === 'storage.capacity');

describe('space of ZFS, SAN and NAS', () => {
  it('halves for the mirror and again for the replica', () => {
    expect(storageCapacity(zfs(3))).toMatchObject({
      kind: 'zfs',
      rawTb: 23.04,
      poolTb: 3.84,
      replicated: true,
      usableTb: 5.76,
      recommendedTb: 4.61,
      plannedTb: null,
    });
    expect(storageCapacity(zfs(1))).toMatchObject({ replicated: false, usableTb: 3.84 });
  });

  it('counts what a VM disk really takes on RAIDZ', () => {
    // 16K in 4K sectors: RAIDZ1 on 3 disks 4 + 2 parity = 6 sectors; on 4 disks padded to 6.
    expect(zfsEfficiency('raidz1', 3)).toBeCloseTo(2 / 3);
    expect(zfsEfficiency('raidz1', 4)).toBeCloseTo(2 / 3);
    expect(zfsEfficiency('raidz1', 8)).toBeCloseTo(2 / 3);
    expect(zfsEfficiency('raidz2', 4)).toBeCloseTo(4 / 9);
    expect(zfsEfficiency('raidz2', 6)).toBeCloseTo(2 / 3);
    expect(zfsEfficiency('mirror', 5)).toBeCloseTo(0.4);
    expect(zfsEfficiency('mirror', 4)).toBe(0.5);
  });

  it('takes the boot disks when the VMs live there, and nothing when no size is given', () => {
    const c = zfs(2, { place: 'system', systemDiskTb: 2 });
    c.storage.bootDisk = 'zfs-mirror';
    expect(storageCapacity(c)).toMatchObject({ rawTb: 8, poolTb: 2, usableTb: 2 });
    c.storage.bootDisk = 'single';
    expect(storageCapacity(c)).toMatchObject({ rawTb: 4, usableTb: 2 });
    expect(storageCapacity(zfs(2, { place: 'system', systemDiskTb: 0 }))).toBeNull();
  });

  it('takes a SAN or NAS as given, a mirrored pair once', () => {
    const san = shared('shared-block', 20, 12);
    expect(storageCapacity(san)).toMatchObject({ kind: 'san', rawTb: null, usableTb: 20 });
    san.storage.sanMirror.mode = 'metro';
    expect(storageCapacity(san)?.usableTb).toBe(20);
    expect(storageCapacity(shared('shared-file', 0, 12))).toBeNull();
    expect(storageCapacity(cleanConfig(nodes(3)))?.kind).not.toBe('san');
  });

  it('warns above 80 % and is critical when the data does not fit', () => {
    expect(finding(shared('shared-block', 20, 16))).toBeUndefined();
    expect(finding(shared('shared-block', 20, 17))?.severity).toBe('warning');
    expect(finding(shared('shared-file', 20, 21))?.severity).toBe('critical');
    expect(finding(shared('shared-file', 0, 21))).toBeUndefined();
    expect(finding(zfs(3, {}, 5))?.detail).toContain('one replica per VM');
  });
});

describe('ZFS disks in the plan', () => {
  it('loads older projects as VMs on the boot disks, without disks nobody entered', () => {
    const { zfs: z, sharedCapacityTb, plannedDataTb, ...old } = zfs(2).storage;
    expect([z.place, sharedCapacityTb, plannedDataTb]).toEqual(['own', 0, 0]);
    const c = { ...zfs(2), storage: StorageSchema.parse(old) };
    expect(c.storage.zfs.place).toBe('system');
    expect(storageCapacity(c)).toBeNull();
    const parts = billOfMaterials(c, planNetwork(c));
    expect(JSON.stringify(parts)).not.toContain('ZFS pool');
  });

  it('creates the pool in its layout, under the name the storage has', () => {
    expect(zpoolCreate('mirror', 4, 'vm-zfs')).toBe(
      'zpool create -o ashift=12 vm-zfs \\\n' +
        '  mirror /dev/disk/by-id/<DISK-1> /dev/disk/by-id/<DISK-2> \\\n' +
        '  mirror /dev/disk/by-id/<DISK-3> /dev/disk/by-id/<DISK-4>',
    );
    const c = zfs(3, { layout: 'raidz1', disksPerNode: 3 });
    const step = generateChecklist(c, planNetwork(c)).find((s) => s.id === 'storage.zfs-pools')!;
    expect(step.commands).toContain('raidz1 /dev/disk/by-id/<DISK-1>');
    expect(step.commands).toContain('pvesm add zfspool vm-zfs --pool vm-zfs');
    expect(describeZfs(c)).toBe('3 × 1.92 TB SATA/SAS SSD per server (RAIDZ1)');
  });

  it('checks the space of a move to ZFS, and leaves rebuilding a pool to the user', () => {
    const ceph = cleanConfig(nodes(3));
    ceph.storage.primary = 'ceph';
    ceph.storage.ceph.plannedDataTb = 5;
    const space = (after: ProjectConfig) => diffStorage(ceph, after).changes[0]!.space;
    expect(space(zfs(3, {}, 4))).toMatchObject({ state: 'ok', dataTb: 4 });
    expect(space(zfs(3))).toMatchObject({ state: 'over', dataTb: 5, full: false });
    expect(space(shared('shared-file', 0))).toEqual({ state: 'unknown', reason: 'notModelled' });
    expect(diffStorage(zfs(3), zfs(3, { layout: 'raidz1' })).unplanned).toEqual(['zfsDisks']);
    expect(diffStorage(zfs(3), zfs(3, {}, 4)).unplanned).toEqual([]);
  });

  it('takes a pool of its own out of Proxmox VE, never deleting it', () => {
    const before = zfs(3);
    const after = structuredClone(before);
    after.storage.primary = 'ceph';
    const steps = buildChangePlan(after, {
      name: 't',
      startedAt: '2026-12-19T10:00:00Z',
      before,
    }).change;
    const retire = steps.find((s) => s.id === 'change.retire')!;
    expect(retire.commands).toContain('pvesm remove vm-zfs');
    expect(retire.commands).not.toContain('zpool destroy');
  });
});

describe('ZFS on hardware RAID', () => {
  it('warns only when the VMs are on the boot disks', () => {
    const found = (place: 'own' | 'system', bootDisk: ProjectConfig['storage']['bootDisk']) => {
      const c = zfs(3, { place });
      c.storage.bootDisk = bootDisk;
      return evaluate(c, {}).findings.some((f) => f.ruleId === 'storage.zfs-hw-raid');
    };
    expect(found('system', 'hw-raid')).toBe(true);
    expect(found('system', 'zfs-mirror')).toBe(false);
    expect(found('own', 'hw-raid')).toBe(false);
  });
});

describe('planned data', () => {
  it('follows the guests when the storage type changes, and sizes the backups', () => {
    const saved = new Map<string, string>();
    const projectStore = createProjectStore({
      getItem: (k) => saved.get(k) ?? null,
      setItem: (k, v) => void saved.set(k, v),
      removeItem: (k) => void saved.delete(k),
    });
    const { updateStorage, updateCeph } = projectStore.getState();
    const storage = () => projectStore.getState().config.storage;
    updateStorage({ primary: 'ceph' });
    updateCeph({ plannedDataTb: 7 });
    updateStorage({ primary: 'shared-file' });
    expect(storage().plannedDataTb).toBe(7);
    updateStorage({ plannedDataTb: 9 });
    expect(backupDataTb(projectStore.getState().config)).toBe(9);
    updateStorage({ primary: 'zfs-replication' });
    updateStorage({ primary: 'ceph' });
    expect(storage().ceph.plannedDataTb).toBe(9);
  });
});

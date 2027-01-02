// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { guestStorages } from '../src/engine/guestGuide.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { storageCapacity } from '../src/engine/storageCapacity.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { mainStorageId, newExtraStorage, planStorages } from '../src/model/extraStorage.ts';
import { StorageSchema, type LocalStorage, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, nodes } from './helpers.ts';

const local = (patch: Partial<LocalStorage> = {}, n = 3): ProjectConfig => {
  const c = cleanConfig(nodes(n));
  c.storage.primary = 'local';
  c.storage.bootDisk = 'hw-raid';
  c.cluster.haRequired = false;
  Object.assign(c.storage.local, patch);
  return c;
};
const step = (c: ProjectConfig) =>
  generateChecklist(c, planNetwork(c)).find((s) => s.id === 'storage.local');
const finding = (c: ProjectConfig, id: string) =>
  evaluate(c, {}).findings.find((f) => f.ruleId === id);

describe('local disks as the main storage', () => {
  it('has the names Proxmox VE uses, and its own on disks of its own', () => {
    expect(mainStorageId(local())).toBe('local-lvm');
    expect(mainStorageId(local({ type: 'dir' }))).toBe('local');
    expect(mainStorageId(local({ place: 'own' }))).toBe('vm-lvm');
    expect(mainStorageId(local({ type: 'dir', place: 'own' }))).toBe('vm-dir');
    expect(planStorages(local())[0]).toMatchObject({ main: true, kind: 'local-lvm' });
    expect(guestStorages(local({ type: 'dir' }), true).map((s) => s.id)).toEqual(['local']);
  });

  it('loads projects without the setting', () => {
    const older: Record<string, unknown> = { ...cleanConfig().storage };
    delete older.local;
    expect(StorageSchema.parse(older).local).toEqual({
      type: 'lvm-thin',
      place: 'system',
      sizeTb: 0,
    });
  });

  it('adds up the space of the servers, without copies', () => {
    expect(storageCapacity(local())).toBeNull();
    expect(storageCapacity(local({ sizeTb: 2 }))).toMatchObject({
      kind: 'local',
      usableTb: 6,
      replicated: false,
    });
  });

  it('is set up on every server, or only checked when the installer made it', () => {
    expect(step(local())!.commands).toMatch(/^pvesm status --storage local-lvm /);
    expect(step(local({ type: 'dir' }))!.commands).toContain(
      'pvesm set local --content images,rootdir',
    );
    expect(step(local({ place: 'own' }))!.commands).toContain('pvesm add lvmthin vm-lvm');
    expect(step(local({ type: 'dir', place: 'own' }))!.commands).toContain(
      'pvesm add dir vm-dir --path /mnt/pve/vm-dir --is_mountpoint 1',
    );
    const ids = (c: ProjectConfig) =>
      billOfMaterials(c, planNetwork(c)).map((p) => (p as { id: string }).id);
    expect(ids(local({ place: 'own' }))).toContain('local');
    expect(ids(local())).not.toContain('local');
  });

  it('says what a failed server means, with and without HA', () => {
    const c = local();
    const down = (x: ProjectConfig) =>
      simulateFailure(x, planNetwork(x), { kind: 'server', node: 1 });
    // Its guests are down: that is not “everything keeps running”.
    expect(down(c).verdict).toBe('outage');
    expect(
      down(c)
        .effects.map((e) => e.text)
        .join(),
    ).toContain('exist only on');
    expect(finding(c, 'storage.local-single')?.severity).toBe('info');
    expect(finding(local({}, 1), 'storage.local-single')).toBeUndefined();
    c.cluster.haRequired = true;
    expect(down(c).verdict).toBe('outage');
    expect(finding(c, 'storage.local-ha')?.severity).toBe('critical');
    expect(finding(c, 'storage.extra-local-ha')).toBeUndefined();
    expect(finding(c, 'storage.local-single')).toBeUndefined();
  });

  it('warns about LVM-thin on ZFS boot disks', () => {
    const c = local();
    c.storage.bootDisk = 'zfs-mirror';
    expect(finding(c, 'storage.local-zfs-boot')?.severity).toBe('warning');
    c.storage.local.place = 'own';
    expect(finding(c, 'storage.local-zfs-boot')).toBeUndefined();
  });

  it('is drawn once, next to an extra directory', () => {
    const c = local();
    c.storage.extra = [newExtraStorage(c, 'local-dir')];
    const boxes = buildTopology(c, planNetwork(c)).boxes;
    expect(boxes.filter((b) => b.id === 'local-label')).toHaveLength(1);
    expect(boxes.find((b) => b.id === 'extra-0')?.title).toContain('scratch-dir');
  });

  it('can be changed to and from', () => {
    const text = (before: ProjectConfig, target: ProjectConfig) =>
      JSON.stringify(
        buildChangePlan(target, { name: 't', startedAt: '2026-12-19T10:00:00Z', before }),
      );
    const nas = local();
    nas.storage.primary = 'shared-file';
    expect(text(local(), nas)).toContain('pvesm set local-lvm --disable 1');
    expect(text(local({ type: 'dir' }), nas)).toContain(
      'pvesm set local --content iso,vztmpl,backup',
    );
    expect(text(nas, local({ place: 'own' }))).toContain('pvesm add lvmthin vm-lvm');
  });
});

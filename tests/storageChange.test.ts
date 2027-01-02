// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan, diffProjects } from '../src/engine/changePlan.ts';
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

describe('Ceph replica count (v1.10 item 3)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }).change;
  const copies = (n: 2 | 3, dataTb: number) => {
    const c = sample('ceph-3-node');
    c.storage.ceph.replicas = n;
    c.storage.ceph.plannedDataTb = dataTb;
    return c;
  };

  it('2 → 3: space first, recovery throttled, pool size and min_size, then HEALTH_OK', () => {
    const steps = change(copies(2, 1), copies(3, 1));
    const s = steps.find((x) => x.id === 'change.ceph.replicas')!;
    expect(s.title).toBe('Ceph: 2 → 3 copies of every object');
    const lines = s.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/^ceph df /)).toBe(0);
    expect(at(/high_client_ops/)).toBeLessThan(at(/^ceph osd pool set vm-pool size 3$/));
    expect(at(/^ceph osd pool set vm-pool min_size 2$/)).toBeGreaterThan(at(/size 3$/));
    expect(at(/^ceph -s /)).toBeLessThan(at(/^ceph config rm osd osd_mclock_profile/));
    expect(lines.at(-1)).toMatch(/^ceph osd pool get vm-pool size {3}# size: 3$/);
  });

  it('3 → 2 only deletes copies: no recovery throttle', () => {
    const s = change(copies(3, 1), copies(2, 1)).find((x) => x.id === 'change.ceph.replicas')!;
    expect(s.commands).toContain('ceph osd pool set vm-pool size 2');
    expect(s.commands).not.toContain('osd_mclock_profile');
    expect(s.detail).toMatch(/only one lost copy/);
  });

  it('refuses a count whose data would pass the full ratio', () => {
    const s = change(copies(2, 10_000), copies(3, 10_000)).find(
      (x) => x.id === 'change.ceph.replicas',
    )!;
    expect(s.title).toBe('Not possible yet: 3 copies');
    expect(s.commands).toBeUndefined();
  });
});

describe('shared storage added or replaced (v1.10 item 4)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }).change;
  const ids = (before: ProjectConfig, target: ProjectConfig) =>
    change(before, target)
      .map((s) => s.id)
      .filter((id) => id.startsWith('change.shared.'));

  it('adds an NFS storage next to Ceph, then checks it on every server', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.storage.primary = 'shared-file';
    target.storage.sharedFileProtocol = 'nfs';
    expect(ids(before, target)).toEqual(['change.shared.nas', 'change.shared.check']);
    const steps = change(before, target);
    const nas = steps.find((s) => s.id === 'change.shared.nas')!;
    expect(nas.commands).toContain('pvesm add nfs nas-vm --server <NAS-IP>');
    expect(nas.detail).toMatch(/nothing moves yet/);
    const check = steps.find((s) => s.id === 'change.shared.check')!;
    expect(check.commands!.match(/^pvesm status --storage nas-vm$/gm)).toHaveLength(3);
    expect(check.commands).toContain('# on pve3:');
  });

  it('replaces iSCSI with FC under names of their own, with multipath', () => {
    const before = sample('san-4-node');
    const target = structuredClone(before);
    target.storage.sharedBlockProtocol = 'fc';
    expect(ids(before, target)).toEqual([
      'change.shared.fc',
      'change.shared.multipath',
      'change.shared.shared-lvm',
      'change.shared.check',
    ]);
    const steps = change(before, target);
    const lvm = steps.find((s) => s.id === 'change.shared.shared-lvm')!;
    expect(lvm.commands).toContain('vgcreate vg-san-fc /dev/mapper/<mpath>');
    expect(lvm.commands).toContain('pvesm add lvm san-lvm-fc --vgname vg-san-fc');
    expect(steps.find((s) => s.id === 'change.shared.fc')!.detail).toMatch(/next to the old/);
    expect(steps.find((s) => s.id === 'change.shared.check')!.commands).toContain(
      'pvesm status --storage san-lvm-fc',
    );
  });

  it('more SAN paths: only the paths are checked, on every server', () => {
    const before = sample('san-4-node');
    const target = structuredClone(before);
    target.storage.multipathPaths = before.storage.multipathPaths + 2;
    expect(ids(before, target)).toEqual(['change.shared.paths']);
    const s = change(before, target).find((x) => x.id === 'change.shared.paths')!;
    expect(s.commands!.match(/^multipath -ll /gm)).toHaveLength(4);
    expect(s.commands).toContain(`# ${target.storage.multipathPaths} paths per LUN`);
  });
});

describe('guests moved to the new storage (v1.10 item 5)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }).change;
  const toCeph = () => {
    const before = sample('homelab-2-node');
    expect(before.storage.primary).toBe('zfs-replication');
    before.storage.zfs.place = 'system';
    const target = structuredClone(before);
    target.storage.primary = 'ceph';
    return change(before, target);
  };

  it('lists the guests, moves one at a time with the old copy kept, frees it last', () => {
    const steps = toCeph();
    const ids = steps.map((s) => s.id);
    expect(ids.filter((id) => id.startsWith('change.moves.'))).toEqual([
      'change.moves.list',
      'change.moves.guest',
      'change.moves.cleanup',
    ]);
    expect(steps.find((s) => s.id === 'change.moves.list')!.commands).toContain(
      'pvesm list local-zfs',
    );
    const guest = steps.find((s) => s.id === 'change.moves.guest')!;
    expect(guest.title).toBe('Move each guest from local-zfs to vm-pool');
    const lines = guest.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    // From ZFS: the replication job goes before the disks leave.
    expect(at(/^pvesr delete <VMID>-0/)).toBeLessThan(at(/^qm disk move/));
    expect(lines[at(/^qm disk move/)]).toMatch(/^qm disk move <VMID> <DISK> vm-pool --delete 0 /);
    expect(at(/^pct shutdown/)).toBeLessThan(
      at(/^pct move-volume <CTID> <VOLUME> vm-pool --delete 0/),
    );
    expect(at(/^pct start/)).toBeGreaterThan(at(/^pct move-volume/));
    expect(guest.commands).not.toContain('pvesr create-local-job');
    const cleanup = steps.find((s) => s.id === 'change.moves.cleanup')!;
    expect(cleanup.commands).toContain('qm disk unlink <VMID> --idlist unused0');
    expect(cleanup.detail).toMatch(/Only once every guest/);
  });

  it('to ZFS: replication set up again after the move', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.storage.primary = 'zfs-replication';
    target.storage.zfs.place = 'system';
    const guest = change(before, target).find((s) => s.id === 'change.moves.guest')!;
    expect(guest.title).toBe('Move each guest from vm-pool to local-zfs');
    expect(guest.commands).not.toContain('pvesr delete');
    expect(guest.commands).toContain('pvesr create-local-job <VMID>-0 pve2 --schedule "*/15"');
  });

  it('a new protocol: from the old storage to the one added next to it', () => {
    const before = sample('san-4-node');
    const target = structuredClone(before);
    target.storage.sharedBlockProtocol = 'fc';
    const guest = change(before, target).find((s) => s.id === 'change.moves.guest')!;
    expect(guest.title).toBe('Move each guest from san-lvm to san-lvm-fc');
  });

  it('nothing moves for settings or rewrites', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.storage.ceph.replicas = 2;
    expect(change(before, target).some((s) => s.id.startsWith('change.moves.'))).toBe(false);
  });
});

describe('a new primary storage as one plan (v1.10 item 6)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }).change;
  const storageIds = (steps: { id: string }[]) =>
    steps.map((s) => s.id).filter((id) => /^change\.(setup|shared|moves|retire)/.test(id));

  it('ZFS → Ceph: Ceph ready and checked, then the guests, then ZFS out of use', () => {
    const before = sample('ceph-3-node');
    before.storage.primary = 'zfs-replication';
    before.storage.zfs.place = 'system';
    const target = sample('ceph-3-node');
    const steps = change(before, target);
    expect(storageIds(steps)).toEqual([
      'change.setup.ceph-install',
      'change.setup.ceph-init',
      'change.setup.ceph-osd',
      'change.setup.check',
      'change.moves.list',
      'change.moves.guest',
      'change.moves.cleanup',
      'change.retire',
    ]);
    const osd = steps.find((s) => s.id === 'change.setup.ceph-install')!;
    expect(osd.detail).toMatch(/On new disks only/);
    expect(steps.find((s) => s.id === 'change.setup.ceph-osd')!.commands).toContain(
      'pveceph pool create vm-pool',
    );
    const check = steps.find((s) => s.id === 'change.setup.check')!;
    expect(check.commands).toMatch(/^ceph -s /);
    expect(check.commands!.match(/^pvesm status --storage vm-pool$/gm)).toHaveLength(3);
    const retire = steps.find((s) => s.id === 'change.retire')!;
    expect(retire.title).toBe('Take local-zfs out of use');
    expect(retire.commands).toContain('pvesm set local-zfs --disable 1');
    expect(retire.commands).not.toMatch(/zpool destroy|rpool/);
  });

  it('Ceph → NAS: the pool goes last, Ceph itself stays', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.storage.primary = 'shared-file';
    const steps = change(before, target);
    expect(storageIds(steps)).toEqual([
      'change.shared.nas',
      'change.shared.check',
      'change.moves.list',
      'change.moves.guest',
      'change.moves.cleanup',
      'change.retire',
    ]);
    const retire = steps.find((s) => s.id === 'change.retire')!;
    const lines = retire.commands!.split('\n');
    expect(lines[0]).toMatch(/^pvesm list vm-pool /);
    expect(lines.at(-1)).toBe('pveceph pool destroy vm-pool --remove_storages');
    expect(retire.detail).toMatch(/Ceph itself \(OSDs, monitors\) stays/);
  });

  it('iSCSI → FC: the old SAN storage leaves after its guests', () => {
    const before = sample('san-4-node');
    const target = structuredClone(before);
    target.storage.sharedBlockProtocol = 'fc';
    const retire = change(before, target).find((s) => s.id === 'change.retire')!;
    expect(retire.commands).toContain('pvesm remove san-lvm');
    expect(retire.commands).toContain('pvesm remove san-iscsi');
    expect(retire.commands).not.toContain('san-lvm-fc');
  });
});

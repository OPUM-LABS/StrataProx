// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterEach, describe, expect, it } from 'vitest';
import {
  canClearDisks,
  DATA_DISKS,
  renderDiskScript,
  usedDisksIn,
} from '../src/engine/diskScript.ts';
import { oldDisks, type DeployRun } from '../src/lib/serviceTypes.ts';
import { usedDisksOf } from '../src/lib/usedDisks.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { diskSandbox, type FakeDisk, type FakeServer } from './diskSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';

const GB = 1e9;
const disk = (serial: string, more: FakeDisk = {}): FakeDisk => ({
  ...{ size: 40 * GB, tran: 'sata', model: 'QEMU HARDDISK', serial, ...more },
});
/** Boots from a ZFS mirror on sda and sdb; the boot partition of sdb is not mounted. */
const zfsRoot = (disks: FakeServer['disks'] = {}): FakeServer => ({
  root: { fs: 'zfs', source: 'rpool/ROOT/pve-1' },
  pools: ['sda3', 'sdb3'],
  disks: {
    sda: disk('S0', {
      parts: { sda2: { fs: 'vfat', uuid: 'AAAA-1' }, sda3: { fs: 'zfs_member', label: 'rpool' } },
    }),
    sdb: disk('S1', {
      parts: { sdb2: { fs: 'vfat', uuid: 'AAAA-2' }, sdb3: { fs: 'zfs_member', label: 'rpool' } },
    }),
    ...disks,
  },
});
const oldPool = (serial: string, n: string): FakeDisk =>
  disk(serial, { parts: { [`${n}1`]: { fs: 'zfs_member', label: 'tank' }, [`${n}9`]: {} } });
const oldOsd = (serial: string): FakeDisk =>
  disk(serial, {
    ...{ fs: 'LVM2_member', label: 'ceph-1a2b' },
    on: [{ name: 'ceph--1a2b-osd--block', type: 'lvm' }],
  });

let box: ReturnType<typeof diskSandbox>;
afterEach(() => box?.done());
const script = renderDiskScript('pve1');
/** What the check on the server says. */
const found = (server: FakeServer, prepare?: () => void) => {
  box = diskSandbox(server);
  prepare?.();
  const r = box.bash(`set -u\nROOT=$STRATAPROX_ROOT\n${DATA_DISKS}\nused_disks`);
  expect(r.stderr).toBe('');
  return usedDisksIn(r.stdout);
};

describe('which disks are offered', SCRIPT_TEST, () => {
  it('those that hold something from before, no empty ones and never the system', () => {
    expect(
      found(zfsRoot({ sdc: oldPool('S2', 'sdc'), sdd: oldOsd('S3'), sde: disk('S4') })),
    ).toEqual(['sdc', 'sdd']);
    box.done();
    expect(found(zfsRoot({ sdc: disk('S2') }))).toEqual([]);
  });

  it('never the disks of a system on LVM, nor the rest of its volume group', () => {
    const server: FakeServer = {
      root: { fs: 'ext4', source: '/dev/pve-root' },
      disks: {
        sda: disk('S0', {
          parts: {
            sda2: { fs: 'vfat', mount: '/boot/efi' },
            sda3: {
              ...{ fs: 'LVM2_member', label: 'pve' },
              on: [{ name: 'pve-root', type: 'lvm', mount: '/' }],
            },
          },
        }),
        sdb: disk('S1', { fs: 'LVM2_member', label: 'pve' }),
        sdc: disk('S2', { fs: 'ext4', label: 'old' }),
      },
    };
    expect(found(server)).toEqual(['sdc']);
  });

  it('never one of an imported pool, a mounted one, or one of a running OSD', () => {
    const server = zfsRoot({
      sdc: oldPool('S2', 'sdc'),
      sdd: disk('S3', { fs: 'xfs', mount: '/mnt/data' }),
      sde: oldOsd('S4'),
      sdf: oldPool('S5', 'sdf'),
    });
    server.pools!.push('sdc1');
    expect(found(server, () => box.put('var/lib/ceph/osd/ceph-0/block'))).toEqual(['sde', 'sdf']);
    box.done();
    // The link of a running OSD leads to its volume.
    expect(
      found(server, () => {
        box.put('var/lib/ceph/osd/ceph-0/block');
        box.stub(
          'readlink',
          'case "${@: -1}" in */block) echo /dev/ceph--1a2b-osd--block ;; *) echo "${@: -1}" ;; esac',
        );
      }),
    ).toEqual(['sdf']);
  });

  it('knows a mirrored boot disk by its boot partition when the pool does not name it', () => {
    const server = zfsRoot();
    server.pools = ['sda3'];
    expect(found(server)).toEqual(['sdb']);
    box.done();
    expect(
      found(server, () => box.put('etc/kernel/proxmox-boot-uuids', 'AAAA-1\nAAAA-2\n')),
    ).toEqual([]);
  });

  it('none over a network, a SAN or USB, with two paths, held by a RAID, or read-only', () => {
    const old = { fs: 'ext4' };
    const no: Record<string, FakeDisk> = {
      sdc: disk('A', { ...old, tran: 'iscsi' }),
      sdd: disk('B', { ...old, tran: 'fc' }),
      sde: disk('C', { ...old, tran: 'usb' }),
      sdf: disk('D', { ...old, rm: 1 }),
      sdg: disk('E', { ...old, ro: 1 }),
      sdh: disk('F', { ...old, tran: 'sas', wwn: '0x5000' }),
      sdi: disk('F', { ...old, tran: 'sas', wwn: '0x5000' }),
      sdj: disk('G', { fs: 'linux_raid_member', on: [{ name: 'md0', type: 'raid1' }] }),
      sdk: disk('H', { fs: 'mpath_member', on: [{ name: 'mpatha', type: 'mpath' }] }),
      rbd0: disk('I', old),
      zd0: disk('J', old),
    };
    expect(found(zfsRoot({ ...no, sdz: disk('Z', { ...old, tran: 'sas' }) }))).toEqual(['sdz']);
    box.done();
    // A disk that does not say how it is attached, on a server with a Fibre Channel card.
    const plain = { sdc: disk('A', { ...old, tran: '' }) };
    expect(found(zfsRoot(plain))).toEqual(['sdc']);
    box.done();
    expect(found(zfsRoot(plain), () => box.put('sys/class/fc_host/host1/x'))).toEqual([]);
  });

  it('NVMe only when every one is in the server', () => {
    const server = zfsRoot({ nvme0n1: disk('N', { tran: 'nvme', fs: 'ext4' }) });
    const at =
      (...kinds: string[]) =>
      () =>
        kinds.forEach((k, i) => box.put(`sys/class/nvme/nvme${i}/transport`, `${k}\n`));
    expect(found(server, at('pcie', 'pcie'))).toEqual(['nvme0n1']);
    box.done();
    expect(found(server, at('pcie', 'tcp'))).toEqual([]);
  });

  it('none at all when the disks of the system cannot be told', async () => {
    const lost = zfsRoot({ sdc: oldPool('S2', 'sdc') });
    lost.pools = [];
    expect(found(lost)).toBeUndefined();
    const r = await box.apply(script, () => 'sdc');
    expect([r.code, r.asked, box.log()]).toEqual([1, null, []]);
    expect(r.out).toContain('could not be told apart');
  });
});

describe('clearing them', SCRIPT_TEST, () => {
  const server = () =>
    zfsRoot({ sdc: oldPool('S2', 'sdc'), sdd: oldOsd('S3'), sde: disk('S4', { fs: 'ext4' }) });

  it('clears the chosen ones only, and tells what is left', async () => {
    box = diskSandbox(server());
    const r = await box.apply(script, () => 'sdc sdd');
    expect(r.asked!.split(' ')[0]).toBe('disks:pve1');
    expect(usedDisksOf(r.asked!.slice('disks:pve1 '.length))).toEqual([
      expect.objectContaining({
        ...{ name: 'sdc', bytes: 40 * GB, model: 'QEMU HARDDISK', serial: 'S2' },
        holds: [{ kind: 'zfs', name: 'tank', type: 'zfs_member' }],
      }),
      expect.objectContaining({ name: 'sdd', holds: [{ kind: 'ceph' }] }),
      expect.objectContaining({ name: 'sde', holds: [{ kind: 'fs', type: 'ext4', name: '' }] }),
    ]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('> sdc is empty now (serial number S2).');
    expect(usedDisksIn(r.out)).toEqual(['sde']);
    expect(['sdc', 'sdc1', 'sdd', 'sde'].map(box.fsOf)).toEqual(['', null, '', 'ext4']);
    expect(['sda3', 'sdb3'].map(box.fsOf)).toEqual(['zfs_member', 'zfs_member']);
    // Nothing was written anywhere else.
    expect(box.log().filter((l) => !/\bsd[cd]\d?\b/.test(l))).toEqual(['vgchange -an ceph-1a2b']);
    expect(
      box.log().filter((l) => /^(wipefs|dd|zpool)/.test(l) && /\bsd[abe]\d?\b/.test(l)),
    ).toEqual([]);
  });

  it('changes nothing without a choice, or for a disk that was not in the list', async () => {
    box = diskSandbox(server());
    const none = await box.apply(script, () => '');
    expect([none.code, box.log()]).toEqual([0, []]);
    expect(none.out).toContain('No disk was chosen');
    box.done();
    for (const answer of ['sda', 'sda sdb', 'sdc; reboot', '../sda', '*', '-a']) {
      box = diskSandbox(server());
      const r = await box.apply(script, () => answer);
      expect([answer, r.code, box.log()]).toEqual([answer, 1, []]);
      box.done();
    }
  });

  it('looks again before it clears: another disk, other contents or in use now is left alone', async () => {
    const changes: ((m: FakeServer) => void)[] = [
      (m) => (m.disks.sdc!.serial = 'OTHER'),
      (m) => (m.disks.sdc!.parts!.sdc1!.label = 'new'),
      (m) => m.pools!.push('sdc1'),
      (m) => (m.disks.sdc!.parts!.sdc1!.mount = '/mnt/x'),
    ];
    for (const change of changes) {
      box = diskSandbox(server());
      const r = await box.apply(script, () => (box.change(change), 'sdc'));
      expect([r.code, box.log()]).toEqual([1, []]);
      expect(r.out).toContain('is not as it was shown any more');
      box.done();
    }
  });

  it('reports a disk that something holds or that fails, and goes on with the others', async () => {
    box = diskSandbox(server());
    box.change((m) => Object.assign(m, { stuck: 'ceph-1a2b', broken: 'sdc1' }));
    const r = await box.apply(script, () => 'sdc sdd sde');
    expect(r.code).toBe(1);
    expect(r.out).toMatch(/! sdc could not be cleared/);
    expect(r.out).toMatch(/! sdd could not be cleared/);
    expect(r.out).toContain('> sde is empty now');
    expect(usedDisksIn(r.out)).toEqual(['sdc', 'sdd']);
    expect(box.log().filter((l) => /^(wipefs|dd)/.test(l) && l.includes('sdd'))).toEqual([]);
  });

  it('runs only from the app, on the planned server, and not in a cluster', async () => {
    box = diskSandbox(server());
    expect(box.bash(script).status).toBe(1);
    expect(box.bash(script, ['--apply']).status).toBe(1);
    const other = await box.apply(renderDiskScript('pve2'), () => 'sdc');
    expect([other.code, other.asked]).toEqual([1, null]);
    box.put('etc/pve/corosync.conf');
    const r = await box.apply(script, () => 'sdc');
    expect([r.code, r.asked, box.log()]).toEqual([1, null, []]);
  });

  it('offers in a cluster only what belongs to none of its storages', async () => {
    let said = '';
    const asked = async (files: Record<string, string>, lvs?: string) => {
      box = diskSandbox(server());
      for (const [path, text] of Object.entries({ 'etc/pve/corosync.conf': '', ...files }))
        box.put(path, text);
      if (lvs !== undefined) box.stub('lvs', lvs);
      const r = await box.apply(script, () => '');
      said = r.out;
      const list = r.asked && usedDisksOf(r.asked.slice('disks:pve1 '.length));
      box.done();
      return list && list.map((d) => d.name);
    };
    const none = { 'etc/pve/storage.cfg': 'dir: local\n\tpath /var/lib/vz\n' };
    expect(await asked(none)).toEqual(['sdc', 'sdd', 'sde']);
    // An OSD can be down: with Ceph there, what looks like one is never offered.
    expect(await asked({ ...none, 'etc/pve/ceph.conf': '[global]\n' })).toEqual(['sdc', 'sde']);
    expect(said).toContain('Not offered: sdd.');
    // One of an earlier cluster names the ID of that one, and only then it is.
    const ours = { ...none, 'etc/pve/ceph.conf': '[global]\n\tfsid = 11111111-aaaa\n' };
    const osd = (fsid: string, on = 'sdd') =>
      `printf '%s\\n' '  /dev/${on}(0) ceph.block_device=/dev/x,ceph.cluster_fsid=${fsid},ceph.type=block'`;
    expect(await asked(ours, osd('22222222-bbbb'))).toEqual(['sdc', 'sdd', 'sde']);
    expect(await asked(ours, osd('11111111-aaaa'))).toEqual(['sdc', 'sde']);
    // Not said, said of another disk, a second volume of ours, or no ID to compare with.
    for (const lvs of [
      osd(''),
      osd('22222222-bbbb', 'sdd10x'),
      osd('22222222-bbbb', 'sdg'),
      `${osd('22222222-bbbb')}; ${osd('11111111-aaaa')}`,
    ])
      // prettier-ignore
      expect(await asked(ours, lvs)).toEqual(['sdc', 'sde']);
    expect(await asked({ ...none, 'etc/pve/ceph.conf': '[global]\n' }, osd('22222222-bbbb'))).toEqual(['sdc', 'sde']); // prettier-ignore
    // A pool that a storage names, though it is not imported now.
    const pool = { 'etc/pve/storage.cfg': 'zfspool: vm-zfs\n\tpool tank\n' };
    expect(await asked(pool)).toEqual(['sdd', 'sde']);
    // Without the settings of the cluster it is not known, so nothing is.
    expect(await asked({})).toBeNull();
    box = diskSandbox(server());
  });

  it('has nothing to ask when no disk holds data', async () => {
    box = diskSandbox(zfsRoot({ sdc: disk('S2') }));
    const r = await box.apply(renderDiskScript('pve1', 'de'), () => 'sdc');
    expect([r.code, r.asked, usedDisksIn(r.out)]).toEqual([0, null, []]);
  });
});

describe('when the step is there', () => {
  const run = (n: number, r: Partial<DeployRun>): DeployRun => ({
    ...{ n, server: 1, step: 'check', at: '', end: 'x', result: 'ok', refused: null, detail: '' },
    ...r,
  });
  it('goes by the latest check, and ends with the cluster or its storage', () => {
    const check = run(1, { usedDisks: ['sdc'], inCluster: false });
    expect(oldDisks([], 1)).toEqual([]);
    expect(oldDisks([check], 1)).toEqual(['sdc']);
    expect(oldDisks([check], 2)).toEqual([]);
    expect(oldDisks([run(2, { step: 'setup', apply: true }), check], 1)).toEqual(['sdc']);
    expect(oldDisks([run(2, { step: 'disks', apply: true, usedDisks: [] }), check], 1)).toEqual([]);
    // Joining the cluster changes nothing on them; one that was in it at the check has its own there.
    expect(oldDisks([run(2, { step: 'join', apply: true }), check], 1)).toEqual(['sdc']);
    expect(oldDisks([run(1, { usedDisks: ['sdc'], inCluster: true })], 1)).toEqual([]);
    // The cluster script left it alone, as it was not empty: then it can still be cleared.
    expect(oldDisks([run(2, { step: 'join', apply: true }), check], 1, ['3 of 4 (NVMe). Not empty: sdc (X)'])).toEqual(['sdc']); // prettier-ignore
    expect(
      oldDisks([run(2, { step: 'cluster', apply: true, result: 'failed' }), check], 1),
    ).toEqual([]);
  });

  it('is not in a plan with a SAN', () => {
    const config = (id: string) => SAMPLES.find((s) => s.id === id)!.build(new Date(0)).config;
    expect(canClearDisks(config('ceph-3-node'))).toBe(true);
    const san = SAMPLES.map((s) => s.build(new Date(0)).config).filter(
      (c) => c.storage.primary === 'shared-block',
    );
    expect(san.length).toBeGreaterThan(0);
    expect(san.some(canClearDisks)).toBe(false);
  });
});

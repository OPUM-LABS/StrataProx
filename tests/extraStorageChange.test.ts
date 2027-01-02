// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { diffStorage } from '../src/engine/storageChange.ts';
import { changeBlockProtocol, newExtraStorage } from '../src/model/extraStorage.ts';
import type { ExtraKind, ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const NOW = new Date('2026-12-18T10:00:00Z');
const base = () =>
  cleanConfig({
    storage: { primary: 'shared-block', sharedBlockProtocol: 'iscsi' },
    cluster: { haRequired: true },
  });
const withExtra = (c: ProjectConfig, kind: ExtraKind, edit?: (e: ProjectConfig) => void) => {
  const next = structuredClone(c);
  next.storage.extra.push(newExtraStorage(next, kind));
  edit?.(next);
  return next;
};
const plan = (before: ProjectConfig, target: ProjectConfig, locale: 'en' | 'de' = 'en') =>
  buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }, locale);
const ids = (before: ProjectConfig, target: ProjectConfig) =>
  plan(before, target).change.map((s) => s.id);
const stepOf = (before: ProjectConfig, target: ProjectConfig, id: string) =>
  plan(before, target).change.find((s) => s.id === id)!;
/** Every storage step of the change has commands to run, so each one can be checked. */
const allChecked = (before: ProjectConfig, target: ProjectConfig) =>
  plan(before, target)
    .change.filter((s) => s.id.startsWith('change.extra.'))
    .every((s) => (s.commands ?? '').trim().length > 0);

const nfs = withExtra(base(), 'shared-file');
const fcSan = withExtra(base(), 'shared-block', (c) => {
  c.storage.extra[0] = changeBlockProtocol(c.storage.extra[0]!, 'fc');
});

describe('an extra storage as a change (v1.13 item 6)', () => {
  it('classes an added storage as settings and a removed one with disks as a move', () => {
    expect(diffStorage(base(), nfs).changes).toEqual([
      {
        change: { area: 'extra', op: 'add', id: 'nas', kind: 'shared-file', disks: false },
        class: 'settings',
      },
    ]);
    const removed = diffStorage(fcSan, base()).changes[0]!;
    expect(removed.change).toMatchObject({ area: 'extra', op: 'remove', id: 'san2' });
    expect(removed.class).toBe('move');
  });

  it('adds an NFS share: its pvesm step, then a check on every server, nothing moved', () => {
    expect(ids(base(), nfs)).toEqual(
      expect.arrayContaining(['change.extra.nas.setup', 'change.extra.nas.check']),
    );
    const setup = stepOf(base(), nfs, 'change.extra.nas.setup');
    expect(setup.commands).toContain(
      'pvesm add nfs nas --server <NAS-IP> --export /export/nas --content iso,vztmpl,backup',
    );
    expect(setup.detail).toContain('nothing moves yet');
    const check = stepOf(base(), nfs, 'change.extra.nas.check');
    expect(check.commands!.match(/pvesm status --storage nas/g)).toHaveLength(4);
    expect(ids(base(), nfs).some((id) => id.startsWith('change.moves'))).toBe(false);
    expect(allChecked(base(), nfs)).toBe(true);
  });

  it('removes an NFS share: its uses, files, backups, then pvesm remove and a check', () => {
    const steps = ids(nfs, base()).filter((id) => id.startsWith('change.extra.'));
    expect(steps).toEqual([
      'change.extra.nas.uses',
      'change.extra.nas.files',
      'change.extra.nas.backups',
      'change.extra.nas.remove',
      'change.extra.nas.gone',
    ]);
    expect(stepOf(nfs, base(), 'change.extra.nas.uses').commands).toContain('pvesm list nas');
    expect(stepOf(nfs, base(), 'change.extra.nas.backups').title).toBe(
      'Send the backups to pbs1 instead of nas',
    );
    const remove = stepOf(nfs, base(), 'change.extra.nas.remove').commands!;
    expect(remove.indexOf('pvesm list nas')).toBeLessThan(remove.indexOf('pvesm remove nas'));
    expect(stepOf(nfs, base(), 'change.extra.nas.gone').commands).toContain(
      'pvesm status | grep -w nas',
    );
    expect(allChecked(nfs, base())).toBe(true);
  });

  it('adds a second SAN with its host side and shared LVM, then checks it', () => {
    const setup = stepOf(base(), fcSan, 'change.extra.san2.setup');
    expect(setup.commands).toContain('/sys/class/fc_host/host*/port_name');
    expect(setup.commands).toContain('pvesm add lvm san2 --vgname vg-san2 --shared 1');
    expect(ids(base(), fcSan)).toContain('change.extra.san2.check');
    expect(allChecked(base(), fcSan)).toBe(true);
  });

  it('removes a second SAN after its guests move to the main one', () => {
    const steps = ids(fcSan, base()).filter((id) => id.startsWith('change.extra.'));
    expect(steps).toEqual([
      'change.extra.san2.uses',
      'change.extra.san2.guests',
      'change.extra.san2.remove',
      'change.extra.san2.gone',
    ]);
    const guests = stepOf(fcSan, base(), 'change.extra.san2.guests').commands!;
    expect(guests).toContain('qm disk move <VMID> <DISK> san-lvm --delete 0');
    expect(guests).toContain('pvesm list san2 --content images,rootdir');
    const remove = stepOf(fcSan, base(), 'change.extra.san2.remove').commands!;
    expect(remove).toContain('vgremove vg-san2');
    expect(remove.match(/multipath -f <san2-mpath>/g)).toHaveLength(3);
    // The main storage's own move and retire steps stay out of it.
    expect(ids(fcSan, base()).some((id) => id.startsWith('change.moves'))).toBe(false);
    expect(ids(fcSan, base())).not.toContain('change.retire');
    expect(allChecked(fcSan, base())).toBe(true);
  });

  it('moves the guests to a storage added for them in the same change', () => {
    const scratch = withExtra(base(), 'local-zfs');
    const target = withExtra(base(), 'shared-block', (c) => {
      c.storage.extra[0]!.id = 'san3';
    });
    const p = plan(scratch, target).change.map((s) => s.id);
    expect(p.indexOf('change.extra.san3.check')).toBeLessThan(
      p.indexOf('change.extra.scratch-zfs.guests'),
    );
    expect(stepOf(scratch, target, 'change.extra.scratch-zfs.guests').commands).toContain(
      'qm disk move <VMID> <DISK> san3 --delete 0',
    );
    expect(stepOf(scratch, target, 'change.extra.scratch-zfs.remove').commands).toContain(
      'zpool destroy scratch-zfs',
    );
  });

  it('changes what a storage holds, checking first that the dropped content is gone', () => {
    const target = structuredClone(nfs);
    target.storage.extra[0]!.content = ['iso'];
    const s = stepOf(nfs, target, 'change.extra.nas.content');
    expect(s.commands).toBe(
      [
        'pvesm list nas --content vztmpl,backup   # nothing left',
        'pvesm set nas --content iso',
        'pvesm status --storage nas   # Status: active, with its size',
      ].join('\n'),
    );
  });

  it('sets up Ceph for an extra Ceph, unless Ceph runs already', () => {
    const ceph = withExtra(base(), 'ceph');
    expect(ids(base(), ceph)).toEqual(
      expect.arrayContaining([
        'change.extra.ceph-vm.ceph-install',
        'change.extra.ceph-vm.ceph-osd',
        'change.extra.ceph-vm.check',
      ]),
    );
    expect(stepOf(base(), ceph, 'change.extra.ceph-vm.ceph-osd').commands).toContain(
      'pveceph pool create ceph-vm',
    );
    expect(stepOf(ceph, base(), 'change.extra.ceph-vm.remove').commands).toContain(
      'pveceph pool destroy ceph-vm --remove_storages',
    );
  });

  it('does not plan the same ID on another kind', () => {
    const target = structuredClone(nfs);
    target.storage.extra[0]!.kind = 'local-zfs';
    target.storage.extra[0]!.content = ['images'];
    expect(diffStorage(nfs, target).unplanned).toEqual(['extraReplaced']);
  });

  it('reads in German', () => {
    const s = plan(nfs, base(), 'de').change.find((x) => x.id === 'change.extra.nas.uses')!;
    expect(s.title).toBe('Finden, was nas noch nutzt');
  });
});

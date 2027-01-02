// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { simulateFailure, type FailureScenario } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { portStrip } from '../src/engine/portStrip.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { changeBlockProtocol, newExtraStorage } from '../src/model/extraStorage.ts';
import type { ExtraKind, ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, splitRooms, type DeepPartial } from './helpers.ts';

/** A plan with extra storages added as the wizard adds them. */
const plan = (patch: DeepPartial<ProjectConfig>, kinds: ExtraKind[]) => {
  const c = cleanConfig(patch);
  for (const k of kinds) c.storage.extra.push(newExtraStorage(c, k));
  return c;
};
const fc = { storage: { primary: 'shared-block' as const, sharedBlockProtocol: 'fc' as const } };
const iscsi = {
  storage: { primary: 'shared-block' as const, sharedBlockProtocol: 'iscsi' as const },
};
const twoSites = { cluster: { nodeCount: 4 }, rooms: splitRooms(2, 2) };

const steps = (c: ProjectConfig) => generateChecklist(c);
const step = (c: ProjectConfig, id: string) => steps(c).find((s) => s.id === id);
const findings = (c: ProjectConfig) => evaluate(c).findings;
const finding = (c: ProjectConfig, id: string) => findings(c).find((f) => f.ruleId === id);
const sim = (c: ProjectConfig, s: FailureScenario) => simulateFailure(c, planNetwork(c), s);

describe('extra storages in the checklist (v1.13 item 5)', () => {
  it('adds the NFS share with its content after the main storage, before HA', () => {
    const c = plan({ storage: { primary: 'ceph' }, cluster: { haRequired: true } }, [
      'shared-file',
    ]);
    const all = steps(c);
    const at = all.findIndex((s) => s.id === 'storage.extra.nas');
    expect(all[at]!.commands).toMatch(
      /^pvesm add nfs nas --server <NAS-IP> --export \/export\/nas --content iso,vztmpl,backup {3}# --export: the path as the NAS shows it/,
    );
    expect(all[at]!.detail).toContain('ISO');
    expect(all[at - 1]!.phase).toBe('storage');
    expect(all.findIndex((s) => s.id === 'storage.ceph-osd')).toBeLessThan(at);
    expect(all[at + 1]!.phase).not.toBe('storage');
    expect(step(c, 'storage.ceph-osd')!.commands).toContain('pveceph pool create vm-pool');
  });

  it('runs the Ceph steps for an extra Ceph, its pool named after it', () => {
    const c = plan(fc, ['ceph']);
    expect(step(c, 'storage.ceph-install')).toBeDefined();
    expect(step(c, 'storage.ceph-osd')!.commands).toContain('pveceph pool create ceph-vm');
    expect(step(c, 'prep.hba')).toBeDefined();
    expect(step(c, 'storage.extra.ceph-vm')).toBeUndefined();
  });

  it('creates a local ZFS pool on every node and adds it once', () => {
    const c = plan(fc, ['local-zfs']);
    const s = step(c, 'storage.extra.scratch-zfs')!;
    expect(s.commands).toContain('zpool create -o ashift=12 scratch-zfs mirror');
    expect(s.commands).toContain(
      'pvesm add zfspool scratch-zfs --pool scratch-zfs --sparse 1 --content images,rootdir',
    );
    expect(step(c, 'prep.hba')).toBeDefined();
  });

  it('creates an LVM-thin pool for local LVM-thin', () => {
    const s = step(plan(fc, ['local-lvm']), 'storage.extra.scratch-lvm')!;
    expect(s.commands).toContain('lvcreate -l 95%FREE --thinpool data vg-scratch-lvm');
    expect(s.commands).toContain('pvesm add lvmthin scratch-lvm --vgname vg-scratch-lvm');
  });

  it('gives a second SAN its own host side, multipath and shared LVM', () => {
    const c = plan(iscsi, ['shared-block']);
    c.storage.extra[0] = changeBlockProtocol(c.storage.extra[0]!, 'fc');
    const s = step(c, 'storage.extra.san2')!;
    expect(s.title).toBe('Add san2, the SAN over Fibre Channel');
    expect(s.commands).toContain('/sys/class/fc_host/host*/port_name');
    expect(s.commands).toContain('vgcreate vg-san2 /dev/mapper/<san2-mpath>');
    expect(s.commands).toContain('pvesm add lvm san2 --vgname vg-san2 --shared 1');
    // The main SAN keeps its own steps and names.
    expect(step(c, 'storage.shared-lvm')!.commands).toContain('vg-san ');
  });

  it('connects every path of an NVMe/TCP SAN', () => {
    const c = plan(fc, ['shared-block']);
    c.storage.extra[0] = { ...changeBlockProtocol(c.storage.extra[0]!, 'nvme-tcp') };
    c.storage.extra[0].multipathPaths = 4;
    const s = step(c, 'storage.extra.san2')!;
    expect(s.commands!.match(/-t tcp -a <SAN2-PORTAL-\d> -s 8009/g)).toHaveLength(4);
    expect(s.commands).toContain('pvcreate /dev/disk/by-id/nvme-eui.<EUI>');
  });

  it('reads in German too', () => {
    const c = plan({ storage: { primary: 'ceph' } }, ['shared-file']);
    const s = generateChecklist(c, planNetwork(c), 'de').find((x) => x.id === 'storage.extra.nas')!;
    expect(s.title).toBe('nas hinzufügen, die NFS-Freigabe');
  });
});

describe('extra storages in the rules (v1.13 item 5)', () => {
  it('warns that guests on local storage are not under HA', () => {
    const c = plan({ ...fc, cluster: { haRequired: true } }, ['local-zfs']);
    const f = finding(c, 'storage.extra-local-ha')!;
    expect(f.severity).toBe('warning');
    expect(f.title).toContain('scratch-zfs');
    expect(f.detail).toContain('replication jobs');
    expect(
      finding(
        plan({ ...fc, cluster: { haRequired: false } }, ['local-zfs']),
        'storage.extra-local-ha',
      ),
    ).toBeUndefined();
  });

  it('warns when one storage holds guest disks and their backups', () => {
    const c = plan(fc, ['shared-file']);
    expect(finding(c, 'backup.same-storage')).toBeUndefined();
    c.storage.extra[0]!.content = ['images', 'backup'];
    const f = finding(c, 'backup.same-storage')!;
    expect(f.severity).toBe('warning');
    expect(f.title).toBe('nas holds guest disks and their backups');
  });

  it('names two storages competing for one link', () => {
    const c = plan(iscsi, ['shared-file']);
    const f = finding(c, 'storage.shared-storage-link')!;
    expect(f.title).toMatch(/san-lvm, nas/);
    expect(finding(plan(fc, ['local-zfs']), 'storage.shared-storage-link')).toBeUndefined();
  });

  it('applies Ceph’s own limits to an extra Ceph', () => {
    const c = plan(fc, ['ceph']);
    c.storage.ceph.replicas = 2;
    expect(finding(c, 'ceph.replicas')).toBeDefined();
    expect(finding(plan(fc, []), 'ceph.replicas')).toBeUndefined();
  });
});

describe('extra storages in the failure simulation (v1.13 item 5)', () => {
  it('loses an extra NAS and SAN with site A, and draws them red', () => {
    const c = plan({ ...fc, ...twoSites }, ['shared-file', 'shared-block']);
    c.storage.extra[1] = changeBlockProtocol(c.storage.extra[1]!, 'fc');
    const s = sim(c, { kind: 'site', site: 0 });
    expect(s.lost.storage).toEqual(expect.arrayContaining(['shared', 'extra-0', 'extra-1']));
    expect(s.lost.extraPaths).toEqual({ nas: [3, 4], san2: [3, 4] });
    const texts = s.effects.map((e) => e.text).join('\n');
    expect(texts).toContain('nas stands in room A: what it holds');
    expect(texts).toContain('san2 stands in room A: the guests with disks on it stop');
    const topo = buildTopology(c, planNetwork(c), 'en', { failure: s.scenario });
    const failed = new Set([...topo.boxes, ...topo.edges].filter((x) => x.failed).map((x) => x.id));
    // The NAS hangs off the switches: its own cables go red; the FC SAN's wiring too.
    for (const id of ['extra-0', 'sw0-storage-extra-0', 'sw1-storage-extra-0', 'node4-extra-1'])
      expect(failed).toContain(id);
    // The extra SAN's HBA ports go red on the servers left; the site B array has none.
    const row = portStrip(c, planNetwork(c), s.lost).find((r) => r.node === 3)!;
    expect(row.ports.filter((p) => p.storage === 'san2').every((p) => p.lost)).toBe(true);
  });

  it('keeps site B’s extra storages when site B fails', () => {
    const c = plan({ ...fc, ...twoSites }, ['shared-file']);
    const s = sim(c, { kind: 'site', site: 1 });
    expect(s.lost.storage).toEqual([]);
    expect(s.lost.extraPaths).toEqual({});
  });

  it('cuts the extra NAS when the storage network goes down, not the FC SAN', () => {
    const c = plan({ ...fc, network: { switch: { redundantSwitches: false } } }, ['shared-file']);
    const s = sim(c, { kind: 'switch', index: 0 });
    expect(s.lost.extraPaths.nas).toEqual([1, 2, 3]);
    expect(s.lost.storagePaths).toEqual([]);
    expect(s.effects.map((e) => e.text).join('\n')).toContain('the storage network to nas is gone');
  });

  it('stops an extra Ceph without touching the main SAN’s paths', () => {
    const c = plan({ ...fc, network: { switch: { redundantSwitches: false } } }, ['ceph']);
    const s = sim(c, { kind: 'switch', index: 0 });
    expect(s.lost.storage).toContain('ceph');
    expect(s.lost.extraPaths['ceph-vm']).toEqual([1, 2, 3]);
    expect(s.lost.storagePaths).toEqual([]);
  });

  it('says guests on local storage wait for their server', () => {
    const c = plan({ ...fc, cluster: { haRequired: true } }, ['local-lvm']);
    const s = sim(c, { kind: 'server', node: 2 });
    expect(s.effects.map((e) => e.text)).toContain(
      "Guests with disks on scratch-lvm, pve2's own disks, stay down until it is back: HA cannot start them elsewhere.",
    );
  });

  it('runs the OSD failure for an extra Ceph', () => {
    const c = plan(fc, ['ceph']);
    const s = sim(c, { kind: 'disk', node: 1 });
    expect(s.lost.osds).toEqual([{ node: 1, all: false }]);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { changePicture } from '../src/engine/changePicture.ts';
import { buildChangePlan, diffProjects } from '../src/engine/changePlan.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { plannedOsds, plannedZfsDisks, renderClusterScript } from '../src/engine/clusterScript.ts';
import { dataDisksInWords } from '../src/engine/installSheet.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { spaceOf } from '../src/engine/storageCapacity.ts';
import { simulateSwitchFailure, storageSwitches } from '../src/engine/switchFailure.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import {
  disksOn,
  mainStorageId,
  planStorages,
  storageDetails,
  type PlanStorage,
} from '../src/model/extraStorage.ts';
import { ProjectConfigSchema, type ExtraKind, type ProjectConfig } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import {
  idTaken,
  kindBlockedAt,
  kindOf,
  mainBlocked,
  removeBlocked,
  withContent,
  withCopies,
  withData,
  withDisks,
  withDisksOn,
  withKind,
  withLayout,
  withMain,
  withMainNamed,
  withNewStorage,
  withoutStorage,
  withPaths,
  withPlace,
  withServers,
  withSize,
  withSsd,
  withStorageId,
  withUplink,
} from '../src/model/storageEdit.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const KINDS: ExtraKind[] = [
  ...(['local-zfs', 'local-lvm', 'local-dir', 'ceph', 'shared-block', 'shared-file'] as const),
];
const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
};
const start = () => createDefaultConfig();
const main = (c: ProjectConfig) => planStorages(c)[0]!;
const by = (c: ProjectConfig, id: string) => planStorages(c).find((p) => p.id === id)!;
const ids = (c: ProjectConfig) => planStorages(c).map((p) => p.id);
const of = (kind: ExtraKind) => withKind(start(), main(start()), kind);
/** Everything the design says about a storage, wherever the file keeps it. */
const said = (c: ProjectConfig, p: PlanStorage) => {
  const d = storageDetails(c, p);
  return {
    ...{ id: p.id, kind: kindOf(p), content: p.content, addresses: p.addresses, nodes: p.nodes },
    ...{ paths: p.kind === 'shared-block' && p.paths, dataTb: d.dataTb, room: d.room },
    ...{ place: d.place, layout: kindOf(p) === 'local-zfs' && d.layout, disks: d.disks },
    ...{ diskNodes: d.diskNodes, ssd: d.ssd },
    uplink: p.kind.startsWith('shared') && d.uplink,
    space: p.kind === 'ceph' ? null : (spaceOf(c, p)?.recommendedTb ?? null),
  };
};

describe('storages as equal ones', () => {
  it('moves the mark for new VMs without losing anything about either', () => {
    for (const kind of KINDS)
      for (const other of KINDS) {
        let c = of(kind);
        if (kindBlockedAt(c, null, other)) continue;
        c = withData(withNewStorage(c, other), main(c), 3);
        c = withData(c, planStorages(c)[1]!, 2);
        c = withSize(c, planStorages(c)[1]!, planStorages(c)[1]!.kind.startsWith('shared') ? 40 : 0); // prettier-ignore
        c = withContent(c, planStorages(c)[1]!, ['images', 'rootdir']);
        const [a, b] = planStorages(c);
        const swapped = withMain(c, 0, { inUse: true });
        expect(ProjectConfigSchema.safeParse(swapped).error, `${kind} ${other}`).toBeUndefined();
        expect(ids(swapped)).toEqual([b!.id, a!.id]);
        const bNow = said(swapped, by(swapped, b!.id));
        const aNow = said(swapped, by(swapped, a!.id));
        // ZFS with copies counts them; without, twice as much fits.
        expect({ ...bNow, space: 0 }, `${kind} ${other}`).toEqual({ ...said(c, b!), space: 0 });
        expect({ ...aNow, space: 0 }, `${kind} ${other}`).toEqual({ ...said(c, a!), space: 0 });
        const back = withMain(swapped, 0, { inUse: true });
        expect(said(back, main(back)), `${kind} ${other}`).toEqual(said(c, a!));
        expect(said(back, by(back, b!.id)), `${kind} ${other}`).toEqual(said(c, b!));
      }
  });

  it('keeps every random edit a design that can be saved, with names used once', () => {
    let seed = 7;
    const int = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    let c = start();
    for (let i = 0; i < 1500; i++) {
      const all = planStorages(c);
      const p = all[int(all.length)]!;
      const kind = KINDS[int(6)]!;
      const local = kindOf(p).startsWith('local');
      const edits: (() => ProjectConfig)[] = [
        () => (c.storage.extra.length < 6 && !kindBlockedAt(c, null, kind) ? withNewStorage(c, kind) : c), // prettier-ignore
        () => withKind(c, p, kind),
        () => (p.index === undefined ? c : withMain(c, p.index)),
        () => (removeBlocked(c, p) ? c : withoutStorage(c, p)),
        () => withData(c, p, int(50)),
        () => (kindOf(p).startsWith('shared') ? withSize(c, p, int(90)) : c),
        () => withPaths(c, p, 1 + int(4)),
        () => withContent(c, p, ['images', 'iso', 'backup']),
        () => withUplink(c, p, { dual: int(2) === 0, pick: int(2) ? 'a' : 'b' }),
        () => withSsd(c, p, (['consumer', 'enterprise', undefined] as const)[int(3)]),
        () => (local ? withPlace(c, p, int(2) ? 'own' : 'system') : c),
        () => (local ? withServers(c, p, int(2) ? [1 + int(3)] : undefined) : c),
        () => (kindOf(p) === 'local-zfs' ? withLayout(c, p, (['mirror', 'raidz1', 'raidz2'] as const)[int(3)]!) : c), // prettier-ignore
        () => (storageDetails(c, p).disks ? withDisks(c, p, { disks: 1 + int(9), sizeTb: 1 + int(8), media: 'nvme' }) : c), // prettier-ignore
        () => (storageDetails(c, p).disks ? withDisksOn(c, p, 1 + int(3), int(3) ? { disks: 1 + int(9), sizeTb: 3.84, media: 'hdd' } : null) : c), // prettier-ignore
        () => (storageDetails(c, p).place === 'own' && !idTaken(c, p, `name-${int(40)}`) ? withStorageId(c, p, `name-${int(40) + 100 * i}`) : c), // prettier-ignore
      ];
      const which = int(edits.length);
      const next = edits[which]!();
      const parsed = ProjectConfigSchema.safeParse(next);
      expect(parsed.error?.issues, `${i}: ${which}`).toBeUndefined();
      expect(parsed.data, `${i}: ${which}`).toEqual(next);
      const names = ids(next).filter((id) => !id.startsWith('local'));
      expect(new Set(names).size, `${i}: ${which} ${names.join()}`).toBe(names.length);
      expect(main(next).content).toContain('images');
      c = next;
      if (i % 60 === 0) {
        const plan = planNetwork(c);
        expect(JSON.stringify(billOfMaterials(c, plan))).not.toMatch(/undefined|NaN/);
        expect(JSON.stringify(generateChecklist(c, plan))).not.toMatch(/undefined|NaN/);
        expect(renderClusterScript(c, plan).code).not.toMatch(/undefined|NaN/);
        evaluate(c, {});
      }
    }
  });

  it('gives the storage of new VMs the name somebody chose, in every step', () => {
    for (const kind of KINDS) {
      const c = withStorageId(of(kind), main(of(kind)), 'prod');
      expect(mainStorageId(c)).toBe('prod');
      const text = JSON.stringify(generateChecklist(c, planNetwork(c)));
      expect(text, kind).toMatch(/\bprod\b/);
      expect(text, kind).not.toMatch(/vm-pool|vm-zfs|vm-lvm|vm-dir|nas-vm|san-lvm|vg-san\b/);
    }
  });

  it('says what cannot go: the last storage for VMs, and a mirrored pair of SANs', () => {
    let c = withNewStorage(of('ceph'), 'shared-file');
    expect(removeBlocked(c, main(c))).toBe('last');
    // It can become the one, and holds disks of VMs from then on.
    expect(main(withMain(c, 0)).content).toEqual(['images', 'rootdir', 'iso', 'vztmpl', 'backup']);
    c = withContent(c, by(c, 'nas'), ['images', 'iso']);
    expect(removeBlocked(c, main(c))).toBeNull();
    const without = withoutStorage(c, main(c));
    expect(ids(without)).toEqual(['nas']);
    expect(main(without).content).toEqual(['images', 'iso']);
    const metro = withNewStorage(of('shared-block'), 'local-zfs');
    metro.storage.sanMirror = { mode: 'metro', vendor: 'other', witness: true };
    expect(mainBlocked(metro, 0)).toBe('metro');
  });
});

describe('each storage with its own disks, size and switches', () => {
  it('counts ZFS with other disks in one server, with and without copies', () => {
    let c = withDisks(of('local-zfs'), main(of('local-zfs')), { disks: 2, sizeTb: 2, media: 'ssd' }); // prettier-ignore
    expect(spaceOf(c, main(c))).toMatchObject({ rawTb: 12, poolTb: 2, usableTb: 3 });
    c = withDisksOn(c, main(c), 2, { disks: 4, sizeTb: 4, media: 'ssd' });
    // 2, 8 and 2 TB: the copies of the large one only fit on the small ones.
    expect(spaceOf(c, main(c))).toMatchObject({ mixed: true, usableTb: 4 });
    expect(spaceOf(withCopies(c, false), main(c))!.usableTb).toBe(12);
    const step = generateChecklist(c, planNetwork(c)).find((s) => s.id === 'storage.zfs-pools')!;
    expect(step.commands).toContain('# on the other servers');
    expect(step.commands).toMatch(/mirror [^\n]*<DISK-3>[^\n]*<DISK-4>[^\n]*# on pve2/);
    const disks = billOfMaterials(c, planNetwork(c)).filter((l) => l.id.startsWith('zfs'));
    expect(disks.map((l) => l.count)).toEqual([4, 4]);
  });

  it('orders the disks of every storage, and tells the installer to leave them alone', () => {
    let c = withNewStorage(of('ceph'), 'local-zfs');
    c = withDisks(c, by(c, 'scratch-zfs'), { disks: 2, sizeTb: 3.84, media: 'nvme' });
    const line = billOfMaterials(c, planNetwork(c)).find((l) => l.id === 'local-scratch-zfs')!;
    expect(line).toMatchObject({ count: 6, item: 'NVMe SSD, 3.84 TB (ZFS pool)' });
    expect(dataDisksInWords(c, 1, 'en')).toMatch(/^4 × 1.92 TB \+ 2 × 3.84 TB$/);
  });

  it('warns about an additional storage that is too full, or a SAN on one path', () => {
    let c = withNewStorage(of('ceph'), 'shared-block');
    const san = () => planStorages(c)[1]!;
    c = withData(withSize(c, san(), 10), san(), 9.5);
    c = withPaths(c, san(), 1);
    const found = evaluate(c, {}).findings;
    expect(found.find((f) => f.ruleId === 'storage.capacity')?.title).toMatch(/^san: 9.5 TB/);
    expect(found.find((f) => f.ruleId === 'storage.multipath')?.title).toMatch(/^san: /);
  });

  it('hangs a NAS on other switches than the SAN beside it', () => {
    let c = withNewStorage(of('shared-file'), 'shared-block');
    c.network.switch.redundantSwitches = true;
    c = withUplink(c, main(c), { dual: false, pick: 'a' });
    expect(storageSwitches(c, main(c))).toEqual([0]);
    expect(storageSwitches(c, planStorages(c)[1]!)).toEqual([0, 1]);
    const lost = JSON.stringify(simulateSwitchFailure(c, planNetwork(c), [0], 'en'));
    expect(lost).toMatch(/nas-vm/);
  });
});

describe('the cluster script', () => {
  const disk = (name: string, tb: number, transport: 'nvme' | 'sata') => ({
    ...{ name, sizeBytes: tb * 1e12, transport, rotational: false, used: false },
    ...{ serial: `S-${name}`, model: 'Test' },
  });
  const read = (...disks: ReturnType<typeof disk>[]) =>
    Object.fromEntries(['1', '2', '3'].map((k) => [k, { disks } as unknown as ServerFacts]));

  it('never gives one disk to two storages', () => {
    let c = withNewStorage(of('ceph'), 'local-zfs');
    c = withDisks(c, main(c), { disks: 2, sizeTb: 1.92, media: 'nvme' });
    const zfs = () => by(c, 'scratch-zfs');
    c = withDisks(c, zfs(), { disks: 2, sizeTb: 3.84, media: 'nvme' });
    const servers = read(
      ...[disk('nvme0n1', 3.84, 'nvme'), disk('nvme1n1', 1.92, 'nvme')],
      ...[disk('nvme2n1', 3.84, 'nvme'), disk('nvme3n1', 1.92, 'nvme')],
    );
    expect(plannedOsds(c, servers).filter((o) => o.node === 1).map((o) => o.disk.name)).toEqual(['nvme1n1', 'nvme3n1']); // prettier-ignore
    expect(plannedZfsDisks(c, servers, zfs()).pve1!.map((d) => d.name)).toEqual(['nvme0n1', 'nvme2n1']); // prettier-ignore
    // Of one size for both, the first ones go to Ceph and the pool gets what is left.
    c = withDisks(c, zfs(), { disks: 2, sizeTb: 1.92, media: 'nvme' });
    const three = read(...[0, 1, 2].map((i) => disk(`nvme${i}n1`, 1.92, 'nvme')));
    expect(plannedOsds(c, three).filter((o) => o.node === 1)).toHaveLength(2);
    expect(plannedZfsDisks(c, three, zfs())).toEqual({});
  });

  it('makes every ZFS pool, only on the servers that have it', () => {
    let c = withNewStorage(of('shared-file'), 'local-zfs');
    c = withServers(c, by(c, 'scratch-zfs'), [1, 3]);
    const servers = read(disk('sda', 1.92, 'sata'), disk('sdb', 1.92, 'sata'));
    const { code } = renderClusterScript(c, planNetwork(c), servers);
    expect(code).toContain('run pve1 zpool create -o ashift=12 scratch-zfs mirror');
    expect(code).not.toContain('run pve2 zpool create');
    expect(code).toContain('elif [ "$POOLS" -eq 2 ]; then');
    expect(code).toMatch(/pvesm add zfspool scratch-zfs .* --nodes pve1,pve3/);
    expect(disksOn(c, by(c, 'scratch-zfs'), 2)).toBeNull();
  });
});

describe('on a running cluster', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'x', before, startedAt: '2026-12-27T10:00:00Z' } as never);
  const text = (before: ProjectConfig, target: ProjectConfig) =>
    JSON.stringify(change(before, target));
  const DESTROYS = /zpool destroy|pool destroy|pvesm remove|zpool create|osd create/;

  it('only says where new VMs go when the mark moves', () => {
    for (const kind of KINDS)
      for (const other of KINDS) {
        const c = of(kind);
        if (kindBlockedAt(c, null, other)) continue;
        let two = withNewStorage(c, other);
        two = withContent(two, planStorages(two)[1]!, ['images']);
        const moved = withMain(two, 0, { inUse: true });
        const { items, unplanned } = diffProjects(two, moved);
        expect(unplanned, `${kind} ${other}`).toEqual([]);
        expect(items.map((i) => i.kind === 'storage' && i.change.area), `${kind} ${other}`).toEqual(['mark']); // prettier-ignore
        expect(text(two, moved), `${kind} ${other}`).not.toMatch(DESTROYS);
      }
  });

  it('shows only the new mark, and none of the storages as gone', () => {
    let two = withNewStorage(of('local-zfs'), 'shared-file');
    two = withContent(two, planStorages(two)[1]!, ['images', 'rootdir', 'iso']);
    const { facts } = changePicture(two, withMainNamed(two, 'nas', true), [], {}, 'en');
    expect(facts).toEqual([{ group: 'Storage', label: 'For new VMs', from: 'vm-zfs', to: 'nas' }]);
  });

  it('asks nothing when the mark moves on servers that run; in a change it is part of it', () => {
    const s = createProjectStore(memory()).getState;
    s().changeStorages((c) => withNewStorage(withKind(c, main(c), 'local-zfs'), 'ceph'));
    s().changeStorages((c) => ({ ...c, meta: { ...c.meta, running: true, unread: [] } }), true);
    s().changeStorages((c) => withMainNamed(c, 'ceph-vm', true), true);
    expect([s().held, s().asRuns, s().change]).toEqual([undefined, undefined, undefined]);
    expect(ids(s().config)).toEqual(['ceph-vm', 'vm-zfs']);
    s().startChange('More');
    s().changeStorages((c) => withMainNamed(c, 'vm-zfs', true), true);
    expect(diffProjects(s().change!.before, s().config).items).toMatchObject([
      { kind: 'storage', class: 'settings', change: { area: 'mark', to: 'vm-zfs' } },
    ]);
    // Cancelling takes it back, as everything else of the change.
    s().cancelChange();
    expect(ids(s().config)).toEqual(['ceph-vm', 'vm-zfs']);
  });

  it('adds a storage, moves the mark there, and keeps the old one', () => {
    for (const kind of KINDS)
      for (const other of KINDS) {
        const c = of(kind);
        if (kindBlockedAt(c, null, other)) continue;
        let next = withNewStorage(c, other);
        next = withContent(next, planStorages(next)[1]!, ['images']);
        const id = planStorages(next)[1]!.id;
        next = withMain(next, 0);
        const plan = text(c, next);
        expect(plan, `${kind} ${other}`).toContain(`change.extra.${id}.check`);
        expect(plan, `${kind} ${other}`).not.toMatch(/pool destroy|pvesm remove|change\.retire/);
      }
  });

  it('names what is there by the same names wherever the mark is', () => {
    const lines = (c: ProjectConfig) =>
      generateChecklist(c, planNetwork(c))
        .filter((s) => s.phase === 'storage')
        .flatMap((s) => (s.commands ?? '').split('\n'))
        .filter((l) => /^pvesm add |vgcreate|pool create/.test(l))
        .map((l) => l.replace(/ {3}#.*| \\$/, '').trim())
        .sort();
    for (const kind of ['shared-block', 'shared-file', 'local-zfs'] as const) {
      const two = withNewStorage(of(kind), 'ceph');
      const moved = withMainNamed(two, 'ceph-vm', true);
      const names = (c: ProjectConfig) => lines(c).map((l) => l.split(' ').slice(0, 5).join(' ').replace(/<.*/, '')); // prettier-ignore
      expect(names(moved), kind).toEqual(names(two));
    }
  });

  it('destroys a Ceph pool only by the name the cluster has for it', () => {
    const c = of('ceph');
    c.storage.ceph.pool = 'vmdata';
    expect(text(c, withKind(c, main(c), 'shared-file'))).toContain('pveceph pool destroy vmdata');
    const two = withContent(withNewStorage(c, 'shared-file'), planStorages(withNewStorage(c, 'shared-file'))[1]!, ['images']); // prettier-ignore
    expect(text(two, withoutStorage(two, main(two)))).toContain('pveceph pool destroy vmdata');
    expect(withKind(c, main(c), 'shared-file').storage.ceph.pool).toBeUndefined();
  });

  it('takes the old one away after its guests when it leaves the design', () => {
    let two = withNewStorage(of('local-zfs'), 'shared-file');
    two = withContent(two, planStorages(two)[1]!, ['images', 'rootdir']);
    const next = withoutStorage(two, main(two));
    const plan = text(two, next);
    expect(plan).toContain('change.extra.vm-zfs.guests');
    expect(plan).toContain('qm disk move <VMID> <DISK> nas');
    expect(plan).not.toMatch(/pvesm add nfs|zpool create/);
  });

  it('plans the copies of the VMs on ZFS when they are switched on or off', () => {
    const on = of('local-zfs');
    const off = withCopies(on, false);
    expect(text(on, off)).toContain('pvesr delete');
    expect(text(off, on)).toContain('pvesr create-local-job');
    // In a new design they are on; servers that run do not copy by themselves.
    const two = withNewStorage(of('ceph'), 'local-zfs');
    expect(withMain(two, 0).storage.zfs.replicated).toBeUndefined();
    expect(withMain(two, 0, { inUse: true }).storage.zfs.replicated).toBe(false);
  });

  it('says that a storage cannot be renamed, and that other disks are work of their own', () => {
    const c = of('local-zfs');
    const named = withStorageId(c, main(c), 'prod');
    expect(diffProjects(c, named).unplanned).toContain('storageRenamed');
    const two = withNewStorage(of('ceph'), 'local-zfs');
    const more = withDisks(two, planStorages(two)[1]!, { disks: 4, sizeTb: 1.92, media: 'ssd' });
    expect(diffProjects(two, more).unplanned).toContain('zfsDisks');
  });
});

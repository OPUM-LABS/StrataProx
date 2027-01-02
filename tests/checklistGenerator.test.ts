// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { PHASES, checklistProgress, generateChecklist } from '../src/engine/checklistGenerator.ts';
import { cleanConfig, nodes } from './helpers.ts';

const ids = (c: ReturnType<typeof cleanConfig>) => generateChecklist(c).map((s) => s.id);

describe('checklist generator', () => {
  it('has unique ids and keeps phase order', () => {
    const steps = generateChecklist(cleanConfig());
    expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length);
    const order = PHASES.map((p) => p.id);
    const phases = steps.map((s) => order.indexOf(s.phase));
    expect(phases).toEqual([...phases].sort((a, b) => a - b));
  });

  it('includes Ceph steps only for Ceph', () => {
    expect(ids(cleanConfig())).toContain('storage.ceph-init');
    expect(ids(cleanConfig({ storage: { primary: 'zfs-replication' } }))).not.toContain(
      'storage.ceph-init',
    );
  });

  it('tailors storage steps', () => {
    expect(ids(cleanConfig({ storage: { primary: 'zfs-replication' } }))).toContain(
      'storage.zfs-replication',
    );
    const san = ids(
      cleanConfig({ storage: { primary: 'shared-block', sharedBlockProtocol: 'fc' } }),
    );
    expect(san).toEqual(
      expect.arrayContaining(['storage.fc', 'storage.multipath', 'storage.shared-lvm']),
    );
    expect(san).not.toContain('storage.iscsi');
    expect(ids(cleanConfig({ storage: { primary: 'shared-file' } }))).toContain('storage.nas');
  });

  it('omits cluster and HA steps on a standalone node', () => {
    const s = ids(cleanConfig(nodes(1, { haRequired: false })));
    expect(s.some((i) => i.startsWith('cluster.') || i.startsWith('ha.'))).toBe(false);
  });

  it('adds QDevice steps only with a QDevice', () => {
    expect(ids(cleanConfig(nodes(4, { qdevice: 'available' })))).toContain('cluster.qdevice');
    expect(ids(cleanConfig(nodes(4)))).not.toContain('cluster.qdevice');
  });

  it('uses real addresses in cluster commands', () => {
    const create = generateChecklist(cleanConfig()).find((s) => s.id === 'cluster.create')!;
    expect(create.commands).toBe(
      'pvecm create pve-cluster --link0 10.10.20.11 --link1 10.10.21.11',
    );
    const join = generateChecklist(cleanConfig()).find((s) => s.id === 'cluster.join')!;
    expect(join.commands?.split('\n')).toHaveLength(2);
  });

  it('emits deb822 repos on PVE 9 and one-line repos on PVE 8', () => {
    const repo9 = generateChecklist(
      cleanConfig({ backup: { repository: 'no-subscription' } }),
    ).find((s) => s.id === 'repos.configure')!;
    expect(repo9.commands).toContain('Suites: trixie');
    expect(repo9.commands).toContain('debian/ceph-tentacle');
    const repo8 = generateChecklist(
      cleanConfig({ meta: { pveVersion: 8 }, backup: { repository: 'no-subscription' } }),
    ).find((s) => s.id === 'repos.configure')!;
    expect(repo8.commands).toContain('bookworm pve-no-subscription');
  });

  it('uses HA rules on PVE 9 and HA groups on PVE 8', () => {
    const ha9 = generateChecklist(cleanConfig()).find((s) => s.id === 'ha.resources')!;
    expect(ha9.commands).not.toContain('groupadd');
    const ha8 = generateChecklist(cleanConfig({ meta: { pveVersion: 8 } })).find(
      (s) => s.id === 'ha.resources',
    )!;
    expect(ha8.commands).toContain('ha-manager groupadd');
  });

  it('lists mesh cabling and FRR steps for a mesh', () => {
    const c = cleanConfig({
      meta: { pveVersion: 8 },
      network: {
        nicGroups: [
          { count: 2, speed: '1G' },
          { count: 2, speed: '25G' },
        ],
      },
      storage: { storageTopology: 'full-mesh' },
    });
    const steps = generateChecklist(c);
    expect(steps.find((s) => s.id === 'prep.mesh-cabling')?.commands?.split('\n')).toHaveLength(3);
    expect(steps.find((s) => s.id === 'network.mesh')?.commands).toContain(
      'show openfabric topology',
    );
  });

  it('computes progress over current steps only', () => {
    const steps = generateChecklist(cleanConfig());
    const p = checklistProgress(steps, { [steps[0]!.id]: true, 'removed.step': true });
    expect(p.done).toBe(1);
    expect(p.total).toBe(steps.length);
  });

  it('never renders undefined values', () => {
    for (const c of [
      cleanConfig(),
      cleanConfig(nodes(1, { haRequired: false })),
      cleanConfig({ storage: { primary: 'shared-block' } }),
    ]) {
      for (const s of generateChecklist(c))
        expect(`${s.title} ${s.detail} ${s.commands ?? ''}`).not.toMatch(/undefined|null|\?\s/);
    }
  });
});

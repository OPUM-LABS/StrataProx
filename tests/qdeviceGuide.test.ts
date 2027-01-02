// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { qdeviceGuide } from '../src/engine/qdeviceGuide.ts';
import { ProjectConfigSchema } from '../src/model/schema.ts';
import { cleanConfig, nodes } from './helpers.ts';

describe('QDevice guide', () => {
  it('rates applicability by node count', () => {
    expect(qdeviceGuide(cleanConfig(nodes(1, { haRequired: false }))).applicability).toBe(
      'not-applicable',
    );
    expect(qdeviceGuide(cleanConfig(nodes(2))).applicability).toBe('required');
    expect(qdeviceGuide(cleanConfig(nodes(4))).applicability).toBe('recommended');
    expect(qdeviceGuide(cleanConfig(nodes(3))).applicability).toBe('discouraged');
  });

  it('counts votes with the QDevice', () => {
    expect(qdeviceGuide(cleanConfig(nodes(2))).votes).toEqual({ nodes: 2, total: 3, quorum: 2 });
    expect(qdeviceGuide(cleanConfig(nodes(4))).votes).toEqual({ nodes: 4, total: 5, quorum: 3 });
    expect(qdeviceGuide(cleanConfig(nodes(3))).votes).toEqual({ nodes: 3, total: 5, quorum: 3 });
  });

  it('fills in the witness address, or a placeholder', () => {
    const empty = qdeviceGuide(cleanConfig(nodes(2, { qdevice: 'available' })));
    expect(empty.witness).toBe('<QDEVICE-IP>');
    expect(empty.sections.find((s) => s.id === 'witness')?.warning).toBeTruthy();
    const set = qdeviceGuide(
      cleanConfig(nodes(2, { qdevice: 'available', qdeviceAddress: '10.10.10.5' })),
    );
    const setup = set.sections.find((s) => s.id === 'setup')!;
    expect(setup.commands?.[0]?.code).toBe('pvecm qdevice setup 10.10.10.5');
    expect(set.sections.find((s) => s.id === 'witness')?.warning).toBeUndefined();
  });

  it('installs the client on every node', () => {
    const g = qdeviceGuide(cleanConfig(nodes(2)));
    expect(g.sections.find((s) => s.id === 'nodes-install')?.commands?.map((c) => c.on)).toEqual([
      'pve1',
      'pve2',
    ]);
  });

  it('shows the expected pvecm status for two nodes', () => {
    const verify = qdeviceGuide(cleanConfig(nodes(2))).sections.find((s) => s.id === 'verify')!;
    expect(verify.commands?.[0]?.code).toContain('Expected votes:   3');
    expect(verify.commands?.[0]?.code).toContain('Quorate Qdevice');
  });

  it('adds the HA section with replication for 2-node ZFS', () => {
    const g = qdeviceGuide(cleanConfig({ ...nodes(2), storage: { primary: 'zfs-replication' } }));
    const ha = g.sections.find((s) => s.id === 'ha')!;
    expect(ha.title).toBe('HA with two servers');
    expect(ha.commands?.[0]?.code).toContain('pvesr create-local-job 100-0 pve2');
    expect(
      g.sections.find((s) => s.id === 'test')?.bullets?.some((b) => b.includes('loses quorum')),
    ).toBe(true);
  });

  it('omits HA steps when HA is not required', () => {
    const g = qdeviceGuide(cleanConfig(nodes(2, { haRequired: false })));
    expect(g.sections.some((s) => s.id === 'ha')).toBe(false);
  });

  it('suggests the PBS host as witness when PBS is dedicated', () => {
    const g = qdeviceGuide(cleanConfig(nodes(2)));
    expect(g.sections.find((s) => s.id === 'witness')?.bullets?.[0]).toContain(
      'Proxmox Backup Server',
    );
  });

  it('accepts old projects without a witness address and rejects invalid ones', () => {
    const base = cleanConfig();
    const { qdeviceAddress: _omit, ...oldCluster } = base.cluster;
    void _omit;
    const c = { ...base, cluster: oldCluster };
    const parsed = ProjectConfigSchema.safeParse(c);
    expect(parsed.success && parsed.data.cluster.qdeviceAddress).toBe('');
    expect(
      ProjectConfigSchema.safeParse({
        ...c,
        cluster: { ...c.cluster, qdeviceAddress: '10.1.1.300' },
      }).success,
    ).toBe(false);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { createDefaultConfig } from '../model/defaults.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { computeSizing, formatRatio, formatShare } from './computeSizing.ts';

function config(patch: (c: ProjectConfig) => void): ProjectConfig {
  const c = createDefaultConfig();
  patch(c);
  return c;
}

describe('compute sizing', () => {
  it('reports nothing until hardware and load are given', () => {
    const s = computeSizing(createDefaultConfig());
    expect(s.ramUse).toBeNull();
    expect(s.vcpuRatio).toBeNull();
  });

  it('reserves RAM for Proxmox VE, the ZFS ARC and Ceph', () => {
    const s = computeSizing(
      config((c) => {
        c.cluster.deployment = 'cluster';
        c.cluster.nodeCount = 4;
        c.storage.primary = 'ceph';
        c.storage.bootDisk = 'zfs-mirror';
        c.storage.ceph.osdsPerNode = 4;
        c.cluster.compute = {
          coresPerSocket: 32,
          socketsPerNode: 1,
          ramPerNodeGb: 256,
          plannedVcpu: 0,
          plannedRamGb: 0,
        };
      }),
    );
    // 4 (PVE) + 16 (ARC, capped) + 4 × 4 (OSDs) + 2 (MON/MGR on nodes 1–3)
    expect(s.hosts.map((h) => h.guestGb)).toEqual([218, 218, 218, 220]);
    expect(s.reservedGb).toBe(38);
  });

  it('gives small servers 10 % of RAM as ARC', () => {
    const s = computeSizing(
      config((c) => {
        c.storage.primary = 'zfs-replication';
        c.cluster.compute.ramPerNodeGb = 64;
      }),
    );
    expect(s.hosts[0]!.zfsGb).toBeCloseTo(6.4);
  });

  it('checks the load with the largest server down', () => {
    const s = computeSizing(
      config((c) => {
        c.cluster.deployment = 'cluster';
        c.cluster.nodeCount = 3;
        c.cluster.haRequired = true;
        c.storage.primary = 'shared-file';
        c.storage.bootDisk = 'single';
        c.cluster.compute = {
          coresPerSocket: 16,
          socketsPerNode: 1,
          ramPerNodeGb: 104,
          plannedVcpu: 96,
          plannedRamGb: 150,
        };
      }),
    );
    expect(s.ha).toBe(true);
    expect(s.guestRamGb).toBe(300);
    expect(s.guestRamAfterFailureGb).toBe(200);
    expect(s.ramUse).toBeCloseTo(0.5);
    expect(s.ramUseAfterFailure).toBeCloseTo(0.75);
    expect(s.vcpuRatio).toBe(2);
    expect(s.vcpuRatioAfterFailure).toBe(3);
  });

  it('has no failure case on a single server', () => {
    const s = computeSizing(
      config((c) => {
        c.cluster.deployment = 'standalone';
        c.cluster.compute = {
          coresPerSocket: 8,
          socketsPerNode: 1,
          ramPerNodeGb: 64,
          plannedVcpu: 8,
          plannedRamGb: 32,
        };
      }),
    );
    expect(s.ramUseAfterFailure).toBeNull();
    expect(s.vcpuRatioAfterFailure).toBeNull();
  });

  it('formats ratios and shares', () => {
    expect(formatRatio(3)).toBe('3 : 1');
    expect(formatRatio(2.25)).toBe('2.3 : 1');
    expect(formatShare(0.784)).toBe('78 %');
    expect(formatShare(Infinity)).toBe('> 999 %');
  });
});

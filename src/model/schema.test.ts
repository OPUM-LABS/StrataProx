// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { createDefaultConfig, createDefaultProject } from './defaults.ts';
import { ProjectConfigSchema, ProjectDataSchema } from './schema.ts';

describe('ProjectConfigSchema', () => {
  it('accepts the default project', () => {
    expect(ProjectDataSchema.safeParse(createDefaultProject()).success).toBe(true);
  });

  it('rejects a standalone deployment with more than one node', () => {
    const c = createDefaultConfig();
    c.cluster = { ...c.cluster, deployment: 'standalone', nodeCount: 3 };
    const r = ProjectConfigSchema.safeParse(c);
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual(['cluster', 'nodeCount']);
  });

  it('rejects a cluster with a single node', () => {
    const c = createDefaultConfig();
    c.cluster.nodeCount = 1;
    expect(ProjectConfigSchema.safeParse(c).success).toBe(false);
  });

  it("allows risky but possible designs (those are the rule engine's job)", () => {
    const c = createDefaultConfig();
    c.cluster.nodeCount = 2; // 2-node Ceph with HA and no QDevice
    c.network.nicGroups = [{ count: 1, speed: '1G' }];
    c.storage.bootDisk = 'single';
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
  });

  it.each([
    [
      'cluster name too long',
      (c: ReturnType<typeof createDefaultConfig>) =>
        (c.cluster.clusterName = 'a-very-long-cluster-name'),
    ],
    [
      'cluster name with spaces',
      (c: ReturnType<typeof createDefaultConfig>) => (c.cluster.clusterName = 'my cluster'),
    ],
    [
      'VLAN id out of range',
      (c: ReturnType<typeof createDefaultConfig>) => (c.network.addressing.vlans.storage.id = 4095),
    ],
    [
      'invalid subnet',
      (c: ReturnType<typeof createDefaultConfig>) =>
        (c.network.addressing.vlans.storage.subnet = '10.0.0.0'),
    ],
    [
      'invalid gateway',
      (c: ReturnType<typeof createDefaultConfig>) => (c.network.addressing.gateway = '10.0.0.300'),
    ],
    ['no NIC groups', (c: ReturnType<typeof createDefaultConfig>) => (c.network.nicGroups = [])],
    [
      'unknown NIC speed',
      (c: ReturnType<typeof createDefaultConfig>) =>
        ((c.network.nicGroups[0] as { speed: string }).speed = '5G'),
    ],
    [
      'uppercase hostname prefix',
      (c: ReturnType<typeof createDefaultConfig>) => (c.network.addressing.nodeNamePrefix = 'PVE'),
    ],
  ])('rejects %s', (_, mutate) => {
    const c = createDefaultConfig();
    mutate(c);
    expect(ProjectConfigSchema.safeParse(c).success).toBe(false);
  });
});

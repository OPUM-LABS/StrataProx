// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { withVlan } from '../src/engine/networks.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { subnetProblems } from '../src/engine/addressPlan.ts';
import { cephLimit, fillLines } from '../src/engine/storageFill.ts';
import { operationOf } from '../src/lib/operation.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const TB = 1e12;
function read(stores: Raw[]): ProjectData {
  const r = importCluster(
    fakeCluster((s: Raw) => {
      s.checks.storageStatus = stores;
    }) as never,
    createDefaultProject(),
  );
  if (!r.ok) throw new Error(r.error);
  return r.project;
}
const store = (storage: string, type: string, share: number) => ({
  ...{ storage, type, active: 1, used: share * 10 * TB, total: 10 * TB },
});
const lines = (stores: Raw[]) => {
  const p = read(stores);
  return fillLines(p.config, p.servers, 'en');
};

describe('how full the storages are', () => {
  it('is a warning for Ceph long before it is full, once for the whole cluster', () => {
    const [line, ...more] = lines([store('ceph_vms', 'rbd', 0.87), store('ceph_iso', 'cephfs', 0.8)]); // prettier-ignore
    expect(more).toEqual([]);
    expect(line).toMatchObject({ state: 'fail', help: 'cephFull' });
    expect(line!.text).toMatch(/^Ceph is almost full: ceph_vms at 87 %/);
    expect(lines([store('ceph_vms', 'rbd', 0.95)])[0]!.help).toBe('cephFullNow');
  });

  it('is one when a failed server would no longer fit, and none below that', () => {
    const limit = cephLimit(read([]).config)!;
    expect(limit).toBeGreaterThan(0.2);
    expect(limit).toBeLessThan(0.85);
    expect(lines([store('ceph_vms', 'rbd', (limit + 0.85) / 2)])[0]!.help).toBe('cephTight');
    expect(lines([store('ceph_vms', 'rbd', limit - 0.05)])).toEqual([]);
  });

  it('is told for each server where the storage is its own', () => {
    const found = lines([store('local', 'dir', 0.9), store('nas', 'nfs', 0.95)]);
    expect(found.map((l) => l.text)).toEqual([
      'nas is 95 % full',
      'pve1 local is 90 % full',
      'pve2 local is 90 % full',
      'pve3 local is 90 % full',
    ]);
    // The backup server tells it itself.
    expect(lines([store('backup', 'pbs', 0.99)])).toEqual([]);
  });

  it('counts among what is wrong with the cluster', () => {
    const p = read([store('ceph_vms', 'rbd', 0.87)]);
    const at = Date.parse(Object.values(p.servers)[0]!.collectedAt);
    expect(operationOf(p, at, 'en').health.map((l) => l.help)).toContain('cephFull');
  });
});

describe('a network several kinds of traffic share', () => {
  const { config } = read([]);
  config.network.addressing.vlans.cephPublic = { ...config.network.addressing.vlans.storage };

  it('gets another VLAN as a whole, so no server has one subnet twice', () => {
    const next = withVlan(config, 'storage', { id: 77 });
    expect(next.network.addressing.vlans.cephPublic.id).toBe(77);
    // The guests stay where they are.
    expect(next.network.addressing.vlans.vm).toEqual(config.network.addressing.vlans.vm);
  });

  it('is an error in two VLANs, also on a running cluster', () => {
    const c = structuredClone(config);
    c.meta.running = true;
    const { vlans } = c.network.addressing;
    vlans.corosync0 = { ...vlans.management, id: 88 };
    delete c.network.addressing.uses;
    expect(subnetProblems(c, planNetwork(c))).toContainEqual({ code: 'overlap', a: 'management', b: 'corosync0' }); // prettier-ignore
    vlans.corosync0.id = vlans.management.id;
    expect(subnetProblems(c, planNetwork(c)).filter((p) => p.code === 'overlap')).toEqual([]);
  });
});

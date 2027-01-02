// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cephCapacity, describeHosts, maxData } from '../src/engine/cephCapacity.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderFrr, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { namedNics, nicNameProblems, nodesWithOwnNicNames } from '../src/model/nicNames.ts';
import { ProjectConfigSchema, type OsdLayout, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, nodes } from './helpers.ts';

const hit = (c: ProjectConfig, id: string) => evaluate(c, {}).findings.find((f) => f.ruleId === id);

function withNodes(c: ProjectConfig, layouts: Record<string, OsdLayout>): ProjectConfig {
  c.storage.ceph.nodes = layouts;
  return c;
}

describe('maxData', () => {
  it('equals raw ÷ copies for identical hosts', () => {
    expect(maxData([10, 10, 10], 3)).toBeCloseTo(10);
    expect(maxData([10, 10, 10, 10], 3)).toBeCloseTo(40 / 3);
  });

  it('is limited by the smaller hosts', () => {
    expect(maxData([10, 1, 1], 3)).toBe(1);
    expect(maxData([10, 10, 1, 1], 3)).toBe(2);
    // The big host takes one copy per object; the other two copies need 2 × D ≤ 30.
    expect(maxData([20, 10, 10, 10], 3)).toBe(15);
    expect(maxData([30, 10, 10, 10], 3)).toBe(15);
  });

  it('is zero with fewer hosts than copies', () => {
    expect(maxData([10, 10], 3)).toBe(0);
  });
});

describe('uneven Ceph nodes', () => {
  // Default: 4 × 1.92 TB SSD = 7.68 TB per node.
  it('keeps the uniform results when no node is customised', () => {
    const cap = cephCapacity(cleanConfig());
    expect(cap.uniform).toBe(true);
    expect(cap.usableTb).toBeCloseTo(7.68);
    expect(cap.strandedTb).toBe(0);
  });

  it('caps a 3-node cluster at the smallest node and reports stranded raw capacity', () => {
    const c = withNodes(cleanConfig(), { '3': { osdsPerNode: 8, osdSizeTb: 1.92, media: 'ssd' } });
    const cap = cephCapacity(c);
    expect(cap.uniform).toBe(false);
    expect(cap.rawTb).toBeCloseTo(30.72);
    expect(cap.usableTb).toBeCloseTo(7.68);
    expect(cap.strandedTb).toBeCloseTo(7.68);
    expect(cap.osdCount).toBe(16);
    // OSD loss on the 4-disk nodes is the limit: 0.85 × 3 × 1.92.
    expect(cap.limit).toBe('osd-loss');
    expect(cap.recommendedTb).toBeCloseTo(4.9, 1);
    expect(describeHosts(cap)).toBe(
      'pve1–pve2: 4 × 1.92 TB SATA/SAS SSD · pve3: 8 × 1.92 TB SATA/SAS SSD',
    );
    const f = hit(c, 'ceph.uneven');
    expect(f?.severity).toBe('warning');
    expect(f?.title).toContain('7.68 TB');
  });

  it('plans for losing the largest node in self-healing clusters', () => {
    const c = withNodes(cleanConfig(nodes(4)), {
      '4': { osdsPerNode: 8, osdSizeTb: 1.92, media: 'ssd' },
    });
    const cap = cephCapacity(c);
    expect(cap.limit).toBe('node-loss');
    expect(cap.limitingNode?.hostname).toBe('pve4');
    // Without pve4: three 7.68 TB nodes → 7.68 TB of data, × 0.85.
    expect(cap.recommendedTb).toBeCloseTo(6.53, 2);
  });

  it('notes mixed disk types', () => {
    const c = withNodes(cleanConfig(nodes(4)), {
      '4': { osdsPerNode: 4, osdSizeTb: 1.92, media: 'nvme' },
    });
    const f = hit(c, 'ceph.uneven');
    expect(f?.severity).toBe('info');
    expect(f?.detail).toContain('device classes');
  });

  it('applies OSD-count and media rules per node', () => {
    const c = withNodes(cleanConfig(), {
      '2': { osdsPerNode: 1, osdSizeTb: 8, media: 'hdd' },
    });
    expect(hit(c, 'ceph.osd-count')?.title).toBe('One OSD on pve2');
    expect(hit(c, 'ceph.media')).toBeDefined();
  });

  it('ignores layouts for nodes beyond the node count', () => {
    const c = withNodes(cleanConfig(), { '7': { osdsPerNode: 1, osdSizeTb: 1, media: 'hdd' } });
    expect(cephCapacity(c).uniform).toBe(true);
  });

  it('lists per-node disks in the summary and checklist', () => {
    const c = withNodes(cleanConfig(), { '3': { osdsPerNode: 6, osdSizeTb: 3.84, media: 'nvme' } });
    const storage = summaryFacts(c, planNetwork(c)).find((g) => g.title === 'Storage')!;
    expect(Object.fromEntries(storage.facts)['Ceph OSDs']).toBe(
      '14 OSDs — pve1–pve2: 4 × 1.92 TB SATA/SAS SSD · pve3: 6 × 3.84 TB NVMe',
    );
    const osd = generateChecklist(c).find((s) => s.id === 'storage.ceph-osd')!;
    expect(osd.commands).toContain('#   pve3: 6 disks (6 × 3.84 TB NVMe)');
  });

  it('validates per-node layouts in imported files', () => {
    const c = cleanConfig();
    const bad = structuredClone(c) as unknown as { storage: { ceph: { nodes: unknown } } };
    bad.storage.ceph.nodes = { x: { osdsPerNode: 2, osdSizeTb: 1, media: 'ssd' } };
    expect(ProjectConfigSchema.safeParse(bad).success).toBe(false);
    bad.storage.ceph.nodes = { '2': { osdsPerNode: 0, osdSizeTb: 1, media: 'ssd' } };
    expect(ProjectConfigSchema.safeParse(bad).success).toBe(false);
  });
});

describe('per-node NIC names', () => {
  /** 2× 1G (eno1, eno2) + 2× 25G full mesh; pve3 has a newer card. */
  function mesh(): ProjectConfig {
    const c = cleanConfig({
      network: {
        nicGroups: [
          { count: 2, speed: '1G', names: ['eno1', 'eno2'] },
          { count: 2, speed: '25G', names: ['ens1f0', 'ens1f1'] },
        ],
      },
      storage: { storageTopology: 'full-mesh', meshMode: 'frr-openfabric' },
    });
    c.network.nodeNicNames = { '3': [[], ['ens1f0np0', 'ens1f1np1']] };
    return c;
  }

  it('resolves node names over defaults', () => {
    const c = mesh();
    expect(nodesWithOwnNicNames(c)).toEqual([3]);
    expect(namedNics(c, 3).map((n) => n.name)).toEqual(['eno1', 'eno2', 'ens1f0np0', 'ens1f1np1']);
    expect(namedNics(c, 3)[2]).toMatchObject({ nodeSpecific: true, defaultName: 'ens1f0' });
    expect(namedNics(c, 1).map((n) => n.name)).toEqual(['eno1', 'eno2', 'ens1f0', 'ens1f1']);
  });

  it('uses each node’s names in its interfaces, FRR config and the cabling plan', () => {
    const c = mesh();
    const plan = planNetwork(c);
    const [pve1, , pve3] = allNodes(c);
    expect(renderInterfaces(c, plan, pve3!)).toContain('iface ens1f0np0 inet manual');
    expect(renderInterfaces(c, plan, pve1!)).not.toContain('np0');
    expect(JSON.stringify(renderFrr(plan, pve3!, c))).toContain('interface ens1f0np0');
    const cables = plan.mesh!.cabling.map((x) => `${x.a.node}:${x.a.port}-${x.b.node}:${x.b.port}`);
    expect(cables).toEqual(['1:ens1f0-2:ens1f0', '1:ens1f1-3:ens1f0np0', '2:ens1f1-3:ens1f1np1']);
  });

  it('mentions node names in the checklist', () => {
    const step = generateChecklist(mesh()).find((s) => s.id === 'network.pinning')!;
    expect(step.detail).toContain('pve3 uses its own names');
  });

  it('reports conflicts caused by a node’s own names, once', () => {
    const c = mesh();
    c.network.nodeNicNames = { '2': [['eno2']] };
    const problems = nicNameProblems(c);
    expect(problems.map((p) => `${p.node}:${p.nic.slot}`)).toEqual(['2:nic0', '2:nic1']);
    const f = hit(c, 'network.nic-names');
    expect(f?.detail).toContain('pve2 nic0');
    // A default conflict is reported for all nodes, not repeated per node.
    c.network.nicGroups[0]!.names = ['eno1', 'eno1'];
    c.network.nodeNicNames = { '3': [[], ['x0', 'x1']] };
    expect(nicNameProblems(c).every((p) => p.node === null)).toBe(true);
  });

  it('ignores names for nodes beyond the node count', () => {
    const c = mesh();
    c.network.nodeNicNames = { '9': [['bad', 'bad']] };
    expect(nodesWithOwnNicNames(c)).toEqual([]);
    expect(nicNameProblems(c)).toEqual([]);
  });
});

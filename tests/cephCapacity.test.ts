// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  CEPH_NEARFULL,
  cephCapacity,
  formatTb,
  formatTib,
  limitExplanation,
} from '../src/engine/cephCapacity.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { exportMarkdown } from '../src/engine/markdownExport.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { cleanConfig, nodes } from './helpers.ts';

const ceph = (patch: Partial<ReturnType<typeof cleanConfig>['storage']['ceph']>) => ({
  storage: { ceph: patch },
});

const hit = (config: ReturnType<typeof cleanConfig>, ruleId: string) =>
  evaluate(config, {}).findings.find((f) => f.ruleId === ruleId);

describe('cephCapacity', () => {
  it('computes raw and usable capacity', () => {
    const cap = cephCapacity(cleanConfig(ceph({ osdsPerNode: 4, osdSizeTb: 3.84 })));
    expect(cap.osdCount).toBe(12);
    expect(cap.rawTb).toBeCloseTo(46.08);
    expect(cap.usableTb).toBeCloseTo(15.36);
    expect(cap.size).toBe(3);
    expect(cap.minSize).toBe(2);
  });

  it('limits 3-node clusters by single-disk loss within a node', () => {
    const cap = cephCapacity(cleanConfig(ceph({ osdsPerNode: 4, osdSizeTb: 3.84 })));
    expect(cap.selfHealing).toBe(false);
    expect(cap.limit).toBe('osd-loss');
    expect(cap.safeRatio).toBeCloseTo((CEPH_NEARFULL * 3) / 4);
    expect(cap.recommendedTb).toBeCloseTo(9.79, 1);
    expect(limitExplanation(cap)).toContain('other 3 OSDs');
  });

  it('uses the 80 % target when a single OSD per server leaves nothing to rebalance onto', () => {
    const cap = cephCapacity(cleanConfig(ceph({ osdsPerNode: 1 })));
    expect(cap.limit).toBe('fill-target');
    expect(cap.safeRatio).toBe(0.8);
  });

  it('limits self-healing clusters by node loss', () => {
    const cap = cephCapacity(cleanConfig({ ...nodes(5), ...ceph({ osdsPerNode: 4 }) }));
    expect(cap.selfHealing).toBe(true);
    expect(cap.limit).toBe('node-loss');
    expect(cap.safeRatio).toBeCloseTo(0.68);
  });

  it('reaches the 80 % target on large clusters', () => {
    const cap = cephCapacity(cleanConfig(nodes(20)));
    expect(cap.limit).toBe('fill-target');
    expect(cap.safeRatio).toBe(0.8);
  });

  it('halves raw capacity with two copies', () => {
    const cap = cephCapacity(cleanConfig(ceph({ replicas: 2, osdSizeTb: 2, osdsPerNode: 2 })));
    expect(cap.usableTb).toBe(6);
  });

  it('reports the planned fill level', () => {
    const none = cephCapacity(cleanConfig());
    expect(none.plannedTb).toBeNull();
    const cap = cephCapacity(cleanConfig(ceph({ plannedDataTb: 3, osdSizeTb: 2.5 })));
    expect(cap.plannedFill).toBeCloseTo(0.3);
  });

  it('formats decimal and binary units', () => {
    expect(formatTb(0.48)).toBe('480 GB');
    expect(formatTb(15.36)).toBe('15.4 TB');
    expect(formatTb(184.32)).toBe('184 TB');
    expect(formatTib(1)).toBe('931 GiB');
    expect(formatTib(15.36)).toBe('14 TiB');
  });
});

describe('Ceph capacity rules', () => {
  // Default layout: 3 nodes × 4 × 1.92 TB SSD → 7.68 TB usable, 4.9 TB recommended.
  it('passes when the planned data fits with headroom', () => {
    expect(hit(cleanConfig(ceph({ plannedDataTb: 4 })), 'ceph.capacity')).toBeUndefined();
  });

  it('warns when the planned data eats into the failure headroom', () => {
    const f = hit(cleanConfig(ceph({ plannedDataTb: 6 })), 'ceph.capacity');
    expect(f?.severity).toBe('warning');
    expect(f?.detail).toContain('disk failure');
  });

  it('is critical above nearfull and when the data does not fit', () => {
    expect(hit(cleanConfig(ceph({ plannedDataTb: 7 })), 'ceph.capacity')?.severity).toBe(
      'critical',
    );
    const f = hit(cleanConfig(ceph({ plannedDataTb: 9 })), 'ceph.capacity');
    expect(f?.severity).toBe('critical');
    expect(f?.title).toContain('does not fit');
  });

  it('voids an accepted capacity risk when the disks change', () => {
    const config = cleanConfig(ceph({ plannedDataTb: 6 }));
    const f = hit(config, 'ceph.capacity')!;
    const acceptances = {
      'ceph.capacity': {
        reason: 'buying disks soon',
        acceptedAt: '2026-01-01T00:00:00Z',
        fingerprint: f.fingerprint,
      },
    };
    expect(
      evaluate(config, acceptances).findings.find((x) => x.ruleId === 'ceph.capacity')?.status,
    ).toBe('accepted');
    const changed = cleanConfig(ceph({ plannedDataTb: 6, osdSizeTb: 1.6 }));
    const again = evaluate(changed, acceptances).findings.find((x) => x.ruleId === 'ceph.capacity');
    expect(again?.status).toBe('open');
    expect(again?.acceptanceVoided).toBe(true);
  });

  it('flags size=2 pools, single OSDs and HDDs', () => {
    expect(hit(cleanConfig(ceph({ replicas: 2 })), 'ceph.replicas')?.severity).toBe('critical');
    expect(hit(cleanConfig(), 'ceph.replicas')).toBeUndefined();
    expect(hit(cleanConfig(ceph({ osdsPerNode: 1 })), 'ceph.osd-count')?.severity).toBe('warning');
    expect(hit(cleanConfig(ceph({ media: 'hdd' })), 'ceph.media')?.severity).toBe('info');
  });

  it('escalates NVMe on 10 GbE to a warning', () => {
    const tenGig = { network: { nicGroups: [{ count: 4, speed: '10G' as const }] } };
    expect(
      hit(cleanConfig({ ...tenGig, ...ceph({ media: 'nvme' }) }), 'ceph.network-speed')?.severity,
    ).toBe('warning');
    expect(
      hit(cleanConfig({ ...tenGig, ...ceph({ media: 'ssd' }) }), 'ceph.network-speed')?.severity,
    ).toBe('info');
  });

  it('ignores Ceph settings when Ceph is not used', () => {
    const config = cleanConfig({
      storage: {
        primary: 'shared-file',
        ceph: { replicas: 2, osdsPerNode: 1, plannedDataTb: 999 },
      },
    });
    const ids = evaluate(config, {}).findings.map((f) => f.ruleId);
    expect(ids).not.toContain('ceph.replicas');
    expect(ids).not.toContain('ceph.capacity');
    expect(ids).not.toContain('ceph.osd-count');
  });
});

describe('Ceph capacity in outputs', () => {
  it('adds capacity facts to the summary', () => {
    const config = cleanConfig(ceph({ plannedDataTb: 4 }));
    const storage = summaryFacts(config, planNetwork(config)).find((g) => g.title === 'Storage')!;
    const facts = Object.fromEntries(storage.facts);
    expect(facts['Ceph OSDs']).toBe('12 × 1.92 TB SATA/SAS SSD (4 OSDs per server)');
    expect(facts['Ceph capacity']).toContain('7.68 TB usable (size 3/min 2)');
    expect(facts['Planned data']).toBe('4 TB (52 % of usable)');
  });

  it('puts the pool size into the checklist', () => {
    const config = cleanConfig(ceph({ replicas: 3, osdsPerNode: 6 }));
    const steps = generateChecklist(config);
    const osd = steps.find((s) => s.id === 'storage.ceph-osd')!;
    expect(osd.commands).toContain('pveceph pool create vm-pool --size 3 --min_size 2');
    expect(osd.detail).toContain('6 OSDs per server');
  });

  it('loads older projects without Ceph settings', () => {
    const data = createDefaultProject(new Date('2026-01-01T00:00:00Z'));
    const legacy = structuredClone(data) as unknown as {
      config: { storage: Record<string, unknown> };
    };
    delete legacy.config.storage.ceph;
    const parsed = ProjectDataSchema.parse(legacy);
    expect(parsed.config.storage.ceph.osdsPerNode).toBe(4);
    expect(exportMarkdown(parsed, { now: new Date('2026-01-01T00:00:00Z') })).toContain(
      'Ceph capacity',
    );
  });
});

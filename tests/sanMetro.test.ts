// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { portStrip } from '../src/engine/portStrip.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { diffStorage } from '../src/engine/storageChange.ts';
import { summaryFacts } from '../src/engine/summaryFacts.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { ProjectConfigSchema, type ProjectConfig, type SanProtocol } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

const metro = (
  sharedBlockProtocol: SanProtocol = 'fc',
  mirror: Partial<ProjectConfig['storage']['sanMirror']> = {},
) =>
  cleanConfig({
    storage: {
      primary: 'shared-block',
      sharedBlockProtocol,
      multipathPaths: 2,
      sanMirror: { mode: 'metro', vendor: 'huawei-hypermetro', witness: true, ...mirror },
    },
  });
const hit = (c: ProjectConfig, id: string) => evaluate(c).findings.find((f) => f.ruleId === id);

describe('mirrored SAN arrays (metro pair, v1.12 item 4)', () => {
  it('loads older projects as one array', () => {
    const c = cleanConfig({ storage: { primary: 'shared-block' } });
    const raw = structuredClone(c) as { storage: Record<string, unknown> };
    delete raw.storage.sanMirror;
    expect(ProjectConfigSchema.parse(raw).storage.sanMirror.mode).toBe('single');
  });

  it('pairs the arrays, then prefers paths by ALUA (SCSI) or checks ANA (NVMe)', () => {
    const ids = (c: ProjectConfig) => generateChecklist(c).map((s) => s.id);
    const fc = generateChecklist(metro('fc'));
    const pair = fc.find((s) => s.id === 'storage.metro-arrays')!;
    expect(pair.title).toContain('Huawei HyperMetro');
    expect(pair.detail).toContain('HyperMetro quorum server');
    expect(fc.find((s) => s.id === 'storage.metro-alua')!.commands).toContain('prio alua');
    expect(fc.find((s) => s.id === 'storage.multipath')!.detail).toContain(
      '4 paths per LUN: 2 to each array',
    );
    expect(ids(metro('nvme-tcp'))).toContain('storage.metro-ana');
    expect(ids(metro('nvme-tcp'))).not.toContain('storage.metro-alua');
    const single = cleanConfig({ storage: { primary: 'shared-block', sharedBlockProtocol: 'fc' } });
    expect(ids(single).filter((id) => id.startsWith('storage.metro'))).toEqual([]);
  });

  it('is not offered over SAS, which is cabled to one array', () => {
    const c = metro('sas');
    expect(generateChecklist(c).some((s) => s.id.startsWith('storage.metro'))).toBe(false);
    expect(buildTopology(c).boxes.some((b) => b.id === 'san-b')).toBe(false);
  });

  it('lists two arrays and the witness, with the same HBA ports zoned to both', () => {
    const c = metro('fc');
    const lines = billOfMaterials(c, planNetwork(c));
    expect(lines.find((l) => l.id === 'san')!.count).toBe(2);
    expect(lines.find((l) => l.id === 'metro-witness')!.item).toBe('HyperMetro quorum server');
    const fc = lines.find((l) => l.id === 'fc')!;
    expect(fc.count).toBe(c.cluster.nodeCount * 2);
    expect(fc.reason).toContain('both arrays');
    expect(portStrip(c)[0]!.ports.filter((p) => p.kind === 'hba')).toHaveLength(2);
    const noWitness = metro('fc', { witness: false });
    expect(
      billOfMaterials(noWitness, planNetwork(noWitness)).some((l) => l.id === 'metro-witness'),
    ).toBe(false);
  });

  it('draws both arrays, the mirror link and the witness', () => {
    const t = buildTopology(metro('fc'));
    expect(t.boxes.filter((b) => /^san-[ab]$/.test(b.id))).toHaveLength(2);
    expect(t.edges.find((e) => e.id === 'san-mirror')!.label!.text).toBe('HyperMetro');
    expect(t.boxes.some((b) => b.id === 'san-witness')).toBe(true);
    expect(
      buildTopology(metro('fc', { witness: false })).boxes.some((b) => b.id === 'san-witness'),
    ).toBe(false);
  });

  it('names the pair in the summary', () => {
    const c = metro('fc', { vendor: 'other' });
    const storage = summaryFacts(c, planNetwork(c)).find((g) => g.title === 'Storage')!;
    expect(storage.facts.find(([k]) => k === 'SAN')![1]).toContain('two arrays mirrored (metro)');
  });

  it('is no longer a single point of failure', () => {
    const single = cleanConfig({ storage: { primary: 'shared-block', sharedBlockProtocol: 'fc' } });
    expect(hit(single, 'spof.nas')).toBeDefined();
    expect(hit(metro(), 'spof.nas')).toBeUndefined();
  });

  it('warns without a witness or with one path to each array', () => {
    expect(hit(metro(), 'storage.metro-witness')).toBeUndefined();
    expect(hit(metro('fc', { witness: false }), 'storage.metro-witness')?.severity).toBe('warning');
    const one = metro();
    one.storage.multipathPaths = 1;
    expect(hit(one, 'storage.metro-paths')?.severity).toBe('warning');
    expect(hit(metro(), 'storage.metro-paths')).toBeUndefined();
  });

  it('plans adding or removing the pair; another vendor stays unplanned', () => {
    const before = cleanConfig({ storage: { primary: 'shared-block', sharedBlockProtocol: 'fc' } });
    const after = structuredClone(before);
    after.storage.sanMirror.mode = 'metro';
    expect(diffStorage(before, after).changes.map((c) => c.change)).toEqual([
      { area: 'mirror', to: 'metro' },
    ]);
    const other = structuredClone(after);
    other.storage.sanMirror.vendor = 'ibm-hyperswap';
    after.storage.sanMirror.vendor = 'huawei-hypermetro';
    expect(diffStorage(after, other).unplanned).toContain('sanMirror');
  });
});

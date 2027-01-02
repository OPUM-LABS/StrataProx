// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildChangePlan, diffProjects } from '../src/engine/changePlan.ts';
import { computeSizing } from '../src/engine/computeSizing.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { windowsGuests } from '../src/engine/guestLoad.ts';
import { newGuest } from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { orderDocument } from '../src/engine/orderDocument.ts';
import { suggestedServerUnits } from '../src/engine/rackPlan.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import {
  modelOf,
  ownModels,
  passthroughServers,
  withCardOn,
  withCardsInAll,
  withHardwareOn,
  withLineModel,
  withUsualHardware,
} from '../src/model/hardware.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { renumberServers, withoutGoneServers } from '../src/model/serverOrder.ts';

const start = (): ProjectConfig =>
  withUsualHardware(createDefaultConfig(new Date(0)), {
    coresPerSocket: 16,
    socketsPerNode: 1,
    ramPerNodeGb: 256,
  });
const scripts = (c: ProjectConfig) =>
  buildDeploymentPlan(c, planNetwork(c)).scripts.map((s) => s.code.includes('vfio_pci'));

describe('hardware per server', () => {
  it('gives one server other hardware by hand, and takes it back', () => {
    const c = withHardwareOn(start(), 3, { ramPerNodeGb: 512 });
    expect(c.cluster.compute.nodes).toEqual({
      '3': { coresPerSocket: 16, socketsPerNode: 1, ramPerNodeGb: 512 },
    });
    expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
    const s = computeSizing(c);
    expect(s.hosts[2]!.guestGb).toBeGreaterThan(s.hosts[0]!.guestGb);
    expect([s.cores, s.coresAfterFailure]).toEqual([48, 32]);
    expect(withHardwareOn(c, 3, null)).toEqual(start());
  });

  it('orders a server of another model on a line of its own', () => {
    let c = withLineModel(start(), 'servers', 'Usual R1');
    c = withLineModel(withLineModel(c, 'server-2', 'Large R9'), 'server-3', 'Large R9');
    expect([1, 2, 3].map((n) => modelOf(c, n))).toEqual(['Usual R1', 'Large R9', 'Large R9']);
    const lines = billOfMaterials(c, planNetwork(c)).filter((l) => /^servers?(-\d+)?$/.test(l.id));
    expect(lines.map((l) => [l.id, l.count, l.model])).toEqual([
      ['servers', 1, 'Usual R1'],
      ['server-2', 2, 'Large R9'],
    ]);
    const doc = orderDocument(c, billOfMaterials(c, planNetwork(c)), 'en');
    const counts = doc.blocks.flatMap((b) => b.rows.filter((l) => l.model).map((l) => [l.model, l.count])); // prettier-ignore
    expect(counts).toEqual([['Usual R1', 1], ['Large R9', 2]]); // prettier-ignore
    // Another model at the line is meant for both.
    c = withLineModel(c, 'server-2', 'Larger R10');
    expect(ownModels(c)).toEqual([{ model: 'Larger R10', nodes: [2, 3] }]);
  });

  it('keeps a model and a card with their server when it changes places or leaves', () => {
    let c = withCardOn(withLineModel(start(), 'server-1', 'Large R9'), 1, true);
    expect(c.backup.features.gpuServers).toEqual([1]);
    c = renumberServers(c, [2, 3, 1]);
    expect([modelOf(c, 3), passthroughServers(c)]).toEqual(['Large R9', [3]]);
    c.cluster.nodeCount = 2;
    c = withoutGoneServers(c);
    expect([ownModels(c), passthroughServers(c), c.backup.features.gpuPassthrough]).toEqual([[], [], false]); // prettier-ignore
  });
});

describe('a card for passthrough', () => {
  it('means every server where a design names none', () => {
    const c = start();
    expect(passthroughServers(c)).toEqual([]);
    c.backup.features.gpuPassthrough = true;
    expect(passthroughServers(c)).toEqual([1, 2, 3]);
    expect(scripts(c)).toEqual([true, true, true]);
    expect(withCardsInAll(start(), true)).toEqual(c);
    expect(withCardOn(withCardOn(c, 2, false), 2, true)).toEqual(c);
  });

  it('prepares only the servers that have one', () => {
    const c = withCardOn(start(), 3, true);
    expect(scripts(c)).toEqual([false, false, true]);
    const steps = buildDeploymentPlan(c, planNetwork(c)).perNode;
    expect(steps.map((s) => s.some((x) => x.id === 'features.iommu'))).toEqual([
      false,
      false,
      true,
    ]);
    expect(steps[2]!.find((x) => x.id === 'features.iommu')!.detail).toContain('Only on pve3');
    expect([1, 3].map((n) => suggestedServerUnits(c, n))).toEqual([1, 2]);
    expect(evaluate(c, {}).findings.map((f) => f.ruleId)).toContain('operations.gpu-ha');
    expect(withCardOn(c, 3, false).backup.features.gpuPassthrough).toBe(false);
  });

  it('plans a card that comes or goes for its server alone', () => {
    const plan = (before: ProjectConfig, after: ProjectConfig) =>
      JSON.stringify(
        buildChangePlan(after, { name: 'x', before, startedAt: '2026-12-27T10:00:00Z' } as never),
      );
    const one = withCardOn(start(), 3, true);
    expect(diffProjects(start(), one).items).toEqual([{ kind: 'setting', area: 'gpuOn' }]);
    expect(plan(start(), one)).toContain('passthrough (pve3)');
    const other = withCardOn(withCardOn(one, 2, true), 3, false);
    expect(diffProjects(one, other).items).toHaveLength(2);
    expect(plan(one, other)).toContain('passthrough (pve2)');
    expect(plan(one, other)).toContain('Undo GPU passthrough on pve3');
    expect(plan(withCardsInAll(start(), true), start())).toContain('(every server)');
  });
});

describe('the Windows VMs for the licences', () => {
  it('counts those of the project and those still to move, each once', () => {
    const windows = { ...newGuest('windows', []), id: 101 };
    const guests = [windows, { ...windows, id: 102, draft: true }, { ...newGuest('linux', []), id: 103 }]; // prettier-ignore
    const move = (id: string, os: string, vmid?: number) => ({ id, os, vmid }) as never;
    const moves = [move('m1', 'Microsoft Windows Server 2022'), move('m2', 'Windows Server 2019', 101), move('m3', 'Debian')]; // prettier-ignore
    expect(windowsGuests(guests, start(), {}, moves)).toBe(2);
  });
});

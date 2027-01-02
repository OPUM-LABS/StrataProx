// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import {
  backupSwitch,
  qdeviceSwitch,
  simulateSwitchFailure,
  storageSwitch,
  switchCabling,
  uplinksOf,
} from '../src/engine/switchFailure.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { cleanConfig, nodes } from './helpers.ts';

describe('switch cabling', () => {
  it('splits every bond over both switches and the Corosync rings too', () => {
    const c = cleanConfig();
    const plan = planNetwork(c);
    const cabling = switchCabling(c, plan);
    for (const l of uplinksOf(plan))
      if (l.members.length > 1) expect(new Set(cabling[l.name])).toEqual(new Set([0, 1]));
    const ring = (role: 'corosync0' | 'corosync1') =>
      plan.assignments.find((a) => a.role === role)!.link;
    const r0 = ring('corosync0');
    const r1 = ring('corosync1');
    if (r0 !== r1 && cabling[r0]!.length === 1 && cabling[r1]!.length === 1)
      expect(cabling[r0]).not.toEqual(cabling[r1]);
  });

  it('puts everything on the only switch', () => {
    const c = cleanConfig({ network: { switch: { redundantSwitches: false } } });
    const plan = planNetwork(c);
    for (const ports of Object.values(switchCabling(c, plan)))
      expect(ports.every((s) => s === 0)).toBe(true);
  });
});

describe('switch failure', () => {
  it('keeps every sample with two switches running', () => {
    for (const sample of SAMPLES) {
      const c = sample.build().config;
      if (!c.network.switch.redundantSwitches) continue;
      const plan = planNetwork(c);
      for (const failed of [0, 1]) {
        const f = simulateSwitchFailure(c, plan, failed);
        expect(f.verdict, `${sample.id}, switch ${failed}`).not.toBe('outage');
        // Single ports on the failed switch go down; bonds only lose a member.
        for (const l of uplinksOf(plan))
          if (l.members.length > 1) expect(f.links[l.name]).toBe('degraded');
      }
    }
  });

  it('stops everything when the only switch fails', () => {
    const c = cleanConfig({ network: { switch: { redundantSwitches: false } } });
    const f = simulateSwitchFailure(c, planNetwork(c), 0);
    expect(f.verdict).toBe('outage');
    expect(Object.values(f.links).every((s) => s === 'down')).toBe(true);
    expect(f.effects[0]!.severity).toBe('critical');
    expect(f.effects.some((e) => e.text.includes('lose quorum'))).toBe(true);
  });

  it('names the external hosts on the failed switch', () => {
    const c = cleanConfig(nodes(2, { qdevice: 'available', qdeviceAddress: '10.10.10.5' }));
    c.backup.dualUplink = false;
    c.cluster.qdeviceDualUplink = false;
    const plan = planNetwork(c);
    expect(simulateSwitchFailure(c, plan, 0).effects.map((e) => e.text)).toEqual(
      expect.arrayContaining([expect.stringContaining('QDevice (connected to Switch A)')]),
    );
    expect(simulateSwitchFailure(c, plan, 1).effects.map((e) => e.text)).toEqual(
      expect.arrayContaining([expect.stringContaining('backup server (connected to Switch B)')]),
    );
  });

  it('hangs a single uplink on the switch picked for it', () => {
    const c = cleanConfig(nodes(2, { qdevice: 'available', qdeviceAddress: '10.10.10.5' }));
    Object.assign(c.backup, { solution: 'pbs', pbsPlacement: 'dedicated' });
    c.storage.primary = 'shared-file';
    // Both switches picked: the pick is only kept for later.
    c.cluster.qdeviceUplink = 'b';
    expect(qdeviceSwitch(c)).toBe(0);
    Object.assign(c.cluster, { qdeviceDualUplink: false, qdeviceUplink: 'b' });
    Object.assign(c.backup, { dualUplink: false, uplink: 'a' });
    Object.assign(c.storage, { sharedDualUplink: false, sharedUplink: 'b' });
    expect([qdeviceSwitch(c), backupSwitch(c), storageSwitch(c)]).toEqual([1, 0, 1]);
    const texts = (sw: number) =>
      simulateSwitchFailure(c, planNetwork(c), sw)
        .effects.map((e) => e.text)
        .join(' ');
    expect(texts(1)).toContain('QDevice (connected to Switch B)');
    expect(texts(0)).toContain('backup server (connected to Switch A)');
    // One switch: everything on it, whatever was picked.
    c.network.switch.redundantSwitches = false;
    expect([qdeviceSwitch(c), backupSwitch(c), storageSwitch(c)]).toEqual([0, 0, 0]);
  });

  it('marks the failed switch and its lines in the diagram', () => {
    const c = cleanConfig();
    const t = buildTopology(c, undefined, 'en', { failure: { kind: 'switch', index: 0 } });
    expect(t.failure?.scenario).toEqual({ kind: 'switch', index: 0 });
    expect(t.boxes.find((b) => b.id === 'switch0')?.failed).toBe(true);
    expect(t.boxes.find((b) => b.id === 'switch1')?.failed).toBeUndefined();
    const drops = t.edges.filter((e) => e.id.startsWith('sw0-'));
    expect(drops.length).toBeGreaterThan(0);
    expect(drops.every((e) => e.failed)).toBe(true);
    expect(t.edges.filter((e) => e.id.startsWith('sw1-')).some((e) => e.failed)).toBe(false);
    // No failure asked for: nothing is marked.
    const plain = buildTopology(c);
    expect(plain.failure).toBeUndefined();
    expect([...plain.edges, ...plain.lanes, ...plain.boxes].some((p) => p.failed)).toBe(false);
    expect(
      plain.failureOptions.filter((o) => o.scenario.kind === 'switch').map((s) => s.label),
    ).toEqual(['Switch A fails', 'Switch B fails']);
  });

  it('draws a single switch failure as everything down', () => {
    const c = cleanConfig({ network: { switch: { redundantSwitches: false } } });
    const t = buildTopology(c, undefined, 'en', { failure: { kind: 'switch', index: 0 } });
    expect(t.lanes.every((l) => l.failed)).toBe(true);
    expect(
      t.failureOptions.filter((o) => o.scenario.kind === 'switch').map((s) => s.label),
    ).toEqual(['The switch fails']);
  });
});

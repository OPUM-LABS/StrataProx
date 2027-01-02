// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { explicitLayout, moveNetwork, withLayout } from '../src/engine/portPlan.ts';
import { serverInterfaces } from '../src/engine/serverInterfaces.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig, TrafficRole } from '../src/model/schema.ts';
import { factsOf } from '../src/engine/collector.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { fakeCluster } from './clusterFixture.ts';

const design = () => structuredClone(SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date(0))).config; // prettier-ignore
const of = (c: ProjectConfig, role: TrafficRole) => {
  const i = serverInterfaces(c, planNetwork(c), {}).get(role);
  return i && `${i.names.join()} ${i.kind}`;
};

describe('the interface a network has on the servers', () => {
  it('is a port, or a Linux VLAN on what carries several', () => {
    const c = design();
    expect(of(c, 'corosync0')).toBe('nic0 port');
    expect(of(c, 'corosync1')).toBe('nic1.21 vlan');
    expect(of(c, 'cephPublic')).toBe('bond1.30 vlan');
    // The VMs have no address of the servers.
    expect(of(c, 'vm')).toBeUndefined();
  });
  it('is the bridge itself, or a VLAN on it, when it runs with the VMs', () => {
    const c = design();
    const main = planNetwork(c).bridges[0]!;
    const port = planNetwork(c).links.find((l) => l.name === main.port)!.members[0]!.ref;
    let next = withLayout(c, moveNetwork(c, 'management', port) ?? explicitLayout(c));
    next = withLayout(next, moveNetwork(next, 'migration', port) ?? explicitLayout(next));
    expect(of(next, 'management')).toBe(`${main.name} bridge`);
    expect(of(next, 'migration')).toBe(`${main.name}.40 vlan`);
  });
  it('is called as the servers call it, once they were read', () => {
    const raw = fakeCluster();
    const r = importCluster(raw as never, createDefaultProject());
    if (!r.ok) throw new Error('import');
    const { config } = r.project;
    const facts = Object.fromEntries(raw.map((s, i) => [String(i + 1), factsOf(s as never)]));
    const plan = planNetwork(config);
    const found = serverInterfaces(config, plan, facts);
    for (const [, i] of found) {
      const there = facts['1']!.live.ifaces.find((x) => x.name === i.names[0]);
      if (there && i.names.length === 1) expect(i.kind).toBe(there.kind === 'nic' ? 'port' : there.kind); // prettier-ignore
    }
    expect([...found.values()].some((i) => i.kind === 'vlan')).toBe(true);
  });
});

describe('reading and stopping', () => {
  it('has one button to stop, however many are read at once', () => {
    const line = readFileSync('src/components/service/ReadLine.tsx', 'utf8');
    expect(line.match(/<StopRead/g)).toHaveLength(1);
    expect(line).not.toMatch(/\.map\(\(s\) => <StopRead/);
  });
});

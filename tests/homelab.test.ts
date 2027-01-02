// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { haReadiness } from '../src/engine/haReadiness.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { evaluate, type Severity } from '../src/engine/rulesEngine.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import { SCRIPT_TEST } from './helpers.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

type Ports = ProjectConfig['network']['nicGroups'];
type Purpose = ProjectConfig['meta']['purpose'];

function design(
  ports: Ports,
  switches: 1 | 2,
  nodes: number,
  primary: ProjectConfig['storage']['primary'],
  purpose?: Purpose,
): ProjectConfig {
  const c = createDefaultConfig(new Date(0));
  if (purpose) c.meta.purpose = purpose;
  c.network.nicGroups = structuredClone(ports);
  c.network.switch.redundantSwitches = switches === 2;
  c.cluster.nodeCount = nodes;
  c.cluster.deployment = nodes === 1 ? 'standalone' : 'cluster';
  c.cluster.haRequired = nodes > 1 && primary !== 'local';
  c.cluster.qdevice = nodes === 2 ? 'available' : 'none';
  c.storage.primary = primary;
  return c;
}
const ONE: Ports = [{ count: 1, speed: '1G' }];
const severity = (c: ProjectConfig, id: string): Severity | undefined =>
  evaluate(c).findings.find((f) => f.ruleId === id)?.severity;

describe('one port per server and one switch', () => {
  const small = (purpose?: Purpose) => design(ONE, 1, 3, 'zfs-replication', purpose);

  it('is critical in production, also in a project from before the question', () => {
    for (const c of [small(), small('production')]) {
      expect(severity(c, 'spof.single-nic')).toBe('critical');
      expect(severity(c, 'spof.single-switch')).toBe('warning');
      expect(haReadiness(c, planNetwork(c).derived, evaluate(c)).status).toBe('blocked');
    }
  });

  it('is only noted in a homelab, and never hidden', () => {
    const c = small('homelab');
    for (const id of [
      ...['spof.single-nic', 'spof.single-switch', 'corosync.single-link'],
      'corosync.no-dedicated-link',
    ])
      expect(severity(c, id), id).toBe('info');
    expect(evaluate(c).counts.critical).toBe(0);
    expect(haReadiness(c, planNetwork(c).derived, evaluate(c)).status).not.toBe('blocked');
  });

  it('keeps a warning where it is felt: Ceph and Corosync on one slow port', () => {
    const c = design(ONE, 1, 3, 'ceph', 'homelab');
    expect(severity(c, 'ceph.network-speed')).toBe('warning');
    expect(severity(c, 'corosync.no-dedicated-link')).toBe('warning');
  });

  it('is as strict in a homelab about data and quorum', () => {
    const c = design(ONE, 1, 2, 'zfs-replication', 'homelab');
    c.cluster.qdevice = 'none';
    c.backup.solution = 'none';
    expect(severity(c, 'quorum.two-node-no-qdevice')).toBe('critical');
    expect(severity(c, 'backup.none')).toBe('critical');
    // Guests start on another server without a backup too: HA is not at risk by it alone.
    const none = createDefaultConfig(new Date(0));
    none.backup.solution = 'none';
    const e = evaluate(none);
    expect(e.findings.some((f) => f.ruleId === 'backup.none' && f.status === 'open')).toBe(true);
    const others = e.findings.filter((f) => f.severity === 'critical' && f.category !== 'backup');
    expect(others).toEqual([]);
    expect(haReadiness(none, planNetwork(none).derived, e).status).toBe('ready-with-warnings');
    // Whoever runs it can take the responsibility, there and in production.
    for (const id of ['quorum.two-node-no-qdevice', 'backup.none'])
      expect(evaluate(c).findings.find((f) => f.ruleId === id)?.overridable, id).toBe(true);
  });

  it('takes an accepted risk back up when it is production again', () => {
    const c = small();
    const f = evaluate(c).findings.find((x) => x.ruleId === 'spof.single-switch')!;
    const accepted = {
      [f.ruleId]: { reason: 'x', acceptedAt: '', fingerprint: f.fingerprint },
    } as unknown as Parameters<typeof evaluate>[1];
    const of = (p: ProjectConfig) =>
      evaluate(p, accepted).findings.find((x) => x.ruleId === f.ruleId)!;
    expect(of(small('homelab'))).toMatchObject({ status: 'open', acceptanceVoided: false });
    expect(of(c).status).toBe('accepted');
  });
});

describe('few ports, in all combinations', () => {
  const PORTS: Ports[] = [
    ONE,
    [{ count: 1, speed: '10G' }],
    [{ count: 2, speed: '1G' }],
    [...ONE, { count: 1, speed: '10G' }],
    [{ count: 3, speed: '1G' }],
  ];

  it(
    'give a network every server can come up with, and no critical port or switch',
    SCRIPT_TEST,
    () => {
      let count = 0;
      for (const ports of PORTS)
        for (const switches of [1, 2] as const)
          for (const vlan of [true, false])
            for (const lacp of [true, false])
              for (const stack of ['sdn', 'linux'] as const)
                for (const nodes of [1, 2, 3])
                  for (const primary of [
                    'ceph',
                    'zfs-replication',
                    'local',
                    'shared-file',
                  ] as const) {
                    if (primary === 'ceph' && nodes < 3) continue;
                    const c = design(ports, switches, nodes, primary, 'homelab');
                    Object.assign(c.network.switch, { vlan8021q: vlan, lacp8023ad: lacp });
                    c.network.stack = stack;
                    const id = JSON.stringify([ports, switches, vlan, lacp, stack, nodes, primary]);
                    const plan = planNetwork(c);
                    // Every kind of traffic has a link, and no port is used twice.
                    for (const a of plan.assignments)
                      expect(
                        plan.links.some((l) => l.name === a.link),
                        `${id} ${a.role}`,
                      ).toBe(true);
                    const used = plan.links.flatMap((l) => l.members.map((m) => m.name));
                    expect(new Set(used).size, id).toBe(used.length);
                    const file = renderInterfaces(c, plan, allNodes(c)[0]!);
                    const ifaces = [...file.matchAll(/^iface (\S+)/gm)].map((m) => m[1]);
                    expect(new Set(ifaces).size, id).toBe(ifaces.length);
                    expect(file.match(/^\s*gateway /gm), id).toHaveLength(1);
                    buildDeploymentPlan(c, plan);
                    billOfMaterials(c, plan);
                    const bad = evaluate(c).findings.filter((f) => f.severity === 'critical');
                    expect(
                      bad.map((f) => f.ruleId),
                      id,
                    ).toEqual([]);
                    count++;
                  }
      expect(count).toBe(5 * 2 * 2 * 2 * 2 * 10);
    },
  );
});

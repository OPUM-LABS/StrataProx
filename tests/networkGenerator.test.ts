// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import {
  allNodes,
  openFabricNet,
  renderCephInit,
  renderClusterCommands,
  renderDatacenterCfg,
  renderFrr,
  renderHosts,
  renderInterfaces,
  renderSdnFabricSteps,
} from '../src/engine/networkRenderer.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig, nodes } from './helpers.ts';

/** Reference layouts from PLAN.md §7.2 plus edge cases. */
const PROFILES: Record<string, ProjectConfig> = {
  'single NIC standalone': cleanConfig({
    ...nodes(1, { haRequired: false }),
    network: { nicGroups: [{ count: 1, speed: '1G' }], stack: 'linux' },
    storage: { primary: 'zfs-replication' },
  }),
  '2× same speed (ZFS replication)': cleanConfig({
    network: { nicGroups: [{ count: 2, speed: '10G' }] },
    storage: { primary: 'zfs-replication', dedicatedStorageNetwork: false },
  }),
  '2× 1G + 2× 10G Ceph': cleanConfig({
    network: {
      nicGroups: [
        { count: 2, speed: '1G' },
        { count: 2, speed: '10G' },
      ],
    },
    storage: { dedicatedStorageNetwork: false },
  }),
  '4× 10G Ceph': cleanConfig({ network: { nicGroups: [{ count: 4, speed: '10G' }] } }),
  '2× 1G + 4× 25G Ceph': cleanConfig(),
  '3-node FRR OpenFabric mesh': cleanConfig({
    network: {
      nicGroups: [
        { count: 2, speed: '1G' },
        { count: 2, speed: '25G' },
      ],
    },
    storage: { storageTopology: 'full-mesh', meshMode: 'frr-openfabric' },
  }),
  '3-node FRR OSPF mesh (PVE 8)': cleanConfig({
    meta: { pveVersion: 8 },
    network: {
      nicGroups: [
        { count: 2, speed: '1G' },
        { count: 2, speed: '25G' },
      ],
    },
    storage: { storageTopology: 'full-mesh', meshMode: 'frr-ospf' },
  }),
  '3-node routed-simple mesh': cleanConfig({
    network: {
      nicGroups: [
        { count: 2, speed: '1G' },
        { count: 2, speed: '25G' },
      ],
    },
    storage: { storageTopology: 'full-mesh', meshMode: 'routed-simple' },
  }),
  'no VLANs, no LACP, NFS': cleanConfig({
    network: {
      switch: { vlan8021q: false, lacp8023ad: false },
      nicGroups: [{ count: 2, speed: '10G' }],
      stack: 'linux',
    },
    storage: { primary: 'shared-file' },
    backup: { features: { vlanAwareBridges: false } },
  }),
  'tagged management, iSCSI': cleanConfig({
    network: {
      nicGroups: [{ count: 4, speed: '10G' }],
      addressing: {
        vlans: {
          ...cleanConfig().network.addressing.vlans,
          management: { id: 10, subnet: '10.10.10.0/24' },
        },
      },
    },
    storage: { primary: 'shared-block', sharedBlockProtocol: 'iscsi', multipathPaths: 2 },
  }),
};

function renderAll(c: ProjectConfig) {
  const plan = planNetwork(c);
  const node1 = allNodes(c)[0]!;
  return [
    '## assignments',
    ...plan.assignments.map(
      (a) =>
        `${a.role} → ${a.iface} (link ${a.link}, vlan ${a.vlan ?? '-'}, mtu ${a.mtu}${a.sharesAddressWith ? `, shares ${a.sharesAddressWith}` : ''})`,
    ),
    '## notes',
    ...plan.notes,
    '## interfaces (node 1)',
    renderInterfaces(c, plan, node1),
    '## frr',
    renderFrr(plan, node1)?.frrConf ?? '-',
    '## sdn',
    renderSdnFabricSteps(c, plan) ?? '-',
    '## cluster',
    renderClusterCommands(c, plan) ?? '-',
    renderDatacenterCfg(c, plan) ?? '-',
    renderCephInit(c, plan) ?? '-',
    renderHosts(c, plan),
  ].join('\n');
}

describe('network profiles (snapshots)', () => {
  it.each(Object.entries(PROFILES))('%s', (_name, config) => {
    expect(ProjectConfigSchema.safeParse(config).success).toBe(true);
    expect(renderAll(config)).toMatchSnapshot();
  });
});

describe('the line that loads the SDN', () => {
  it.each(Object.entries(PROFILES))('ends the network file: %s', (_, config) => {
    const file = renderInterfaces(config, planNetwork(config), allNodes(config)[0]!);
    expect(file.trimEnd().split('\n').at(-1)).toBe('source /etc/network/interfaces.d/*');
  });
});

describe('layout decisions', () => {
  const plan = (name: string) => planNetwork(PROFILES[name]!);
  const role = (name: string, r: string) => plan(name).assignments.find((a) => a.role === r);

  it('dedicates the slowest NIC to Corosync when a faster link exists', () => {
    expect(role('2× 1G + 2× 10G Ceph', 'corosync0')?.iface).toBe('nic0');
    expect(role('2× 1G + 2× 10G Ceph', 'corosync1')?.link).not.toBe('nic0');
  });

  it('separates frontend and Ceph on two bonds with 4× 10G', () => {
    expect(role('4× 10G Ceph', 'vm')?.link).toBe('bond0');
    expect(role('4× 10G Ceph', 'cephPublic')?.link).toBe('bond1');
    expect(role('4× 10G Ceph', 'corosync0')?.link).not.toBe(role('4× 10G Ceph', 'corosync1')?.link);
  });

  it('puts Ceph on the mesh and keeps Corosync off it', () => {
    const p = plan('3-node FRR OpenFabric mesh');
    expect(p.mesh?.ports).toEqual(['nic2', 'nic3']);
    expect(p.assignments.find((a) => a.role === 'cephPublic')?.link).toBe('mesh');
    expect(
      p.assignments.filter((a) => a.role.startsWith('corosync')).every((a) => a.link !== 'mesh'),
    ).toBe(true);
  });

  it('cables every node pair exactly once', () => {
    const c = cleanConfig({
      ...nodes(4, { qdevice: 'available' }),
      network: {
        nicGroups: [
          { count: 2, speed: '1G' },
          { count: 3, speed: '25G' },
        ],
      },
      storage: { storageTopology: 'full-mesh' },
    });
    const mesh = planNetwork(c).mesh!;
    expect(mesh.cabling).toHaveLength(6);
    const ports = new Set(
      mesh.cabling.flatMap((x) => [`${x.a.node}:${x.a.port}`, `${x.b.node}:${x.b.port}`]),
    );
    expect(ports.size).toBe(12); // every port used once
  });

  it('falls back to a switched layout when the mesh lacks ports', () => {
    const c = cleanConfig({
      network: { nicGroups: [{ count: 2, speed: '25G' }] },
      storage: { storageTopology: 'full-mesh' },
    });
    const p = planNetwork(c);
    expect(p.mesh).toBeUndefined();
    expect(p.notes.some((n) => n.includes('switched layout'))).toBe(true);
  });

  it('omits Corosync link1 when it would duplicate link0', () => {
    const p = plan('no VLANs, no LACP, NFS');
    expect(p.assignments.find((a) => a.role === 'corosync1')).toBeUndefined();
    expect(p.notes.some((n) => n.includes('link1 is omitted'))).toBe(true);
    expect(p.notes.some((n) => n.startsWith('Both Corosync links share'))).toBe(false);
  });

  it('uses active-backup without LACP', () => {
    expect(plan('no VLANs, no LACP, NFS').links[0]?.bondMode).toBe('active-backup');
  });

  it('skips jumbo frames when untagged management shares the storage link', () => {
    const p = plan('2× same speed (ZFS replication)');
    expect(p.links[0]?.mtu).toBe(1500);
    expect(p.notes.some((n) => n.startsWith('Jumbo frames are not set'))).toBe(true);
  });

  it('puts the gateway on the tagged management interface', () => {
    const c = PROFILES['tagged management, iSCSI']!;
    const text = renderInterfaces(c, planNetwork(c), allNodes(c)[0]!);
    expect(text).toMatch(
      /iface vmbr0\.10 inet static\n\s+address 10\.10\.10\.11\/24\n\s+gateway 10\.10\.10\.1/,
    );
    expect(text).toMatch(/iface vmbr0 inet manual/);
  });

  it('derives unique OpenFabric NETs from the node address', () => {
    expect(openFabricNet('10.10.30.11')).toBe('49.0001.0100.1003.0011.00');
    expect(openFabricNet('10.10.30.12')).not.toBe(openFabricNet('10.10.30.11'));
  });
});

describe('invariants over many configurations', () => {
  const speeds = ['1G', '2.5G', '10G', '25G', '100G'] as const;
  const primaries = ['zfs-replication', 'ceph', 'shared-block', 'shared-file'] as const;

  // Deterministic pseudo-random generator so failures are reproducible.
  let seed = 42;
  const rand = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed % n;
  };

  const configs = Array.from({ length: 300 }, () => {
    const nodeCount = 1 + rand(7);
    return cleanConfig({
      ...nodes(nodeCount, {
        haRequired: nodeCount > 2 && rand(2) === 0,
        qdevice: rand(2) ? 'available' : 'none',
      }),
      network: {
        nicGroups: Array.from({ length: 1 + rand(3) }, () => ({
          count: 1 + rand(4),
          speed: speeds[rand(speeds.length)]!,
        })),
        switch: {
          vlan8021q: rand(4) > 0,
          lacp8023ad: rand(2) === 0,
          redundantSwitches: rand(2) === 0,
        },
        jumboFramesStorage: rand(2) === 0,
      },
      storage: {
        primary: primaries[rand(primaries.length)]!,
        storageTopology: rand(3) === 0 ? 'full-mesh' : 'switched',
        meshMode: (['frr-openfabric', 'frr-ospf', 'routed-simple', 'broadcast-bond'] as const)[
          rand(4)
        ]!,
      },
      backup: { features: { vlanAwareBridges: rand(2) === 0 } },
    });
  });

  it.each(configs.map((c, i) => [i, c] as const))('config #%i', (_i, c) => {
    const plan = planNetwork(c);

    // Every NIC belongs to exactly one link or the mesh.
    const used = [
      ...plan.links.flatMap((l) => l.members.map((m) => m.name)),
      ...(plan.mesh?.ports ?? []),
    ];
    expect(used.sort()).toEqual(plan.nics.map((n) => n.name).sort());

    // Management and VM traffic always exist; clusters always have Corosync link0.
    const roles = plan.assignments.map((a) => a.role);
    expect(roles).toContain('management');
    expect(roles).toContain('vm');
    if (c.cluster.deployment === 'cluster') expect(roles).toContain('corosync0');

    // No two roles claim the same interface with different addresses.
    const owners = plan.assignments.filter(
      (a) => a.hostAddressed && !a.sharesAddressWith && a.link !== 'mesh',
    );
    expect(new Set(owners.map((a) => a.iface)).size).toBe(owners.length);

    // Rendering never throws and only references interfaces it defines.
    for (const node of allNodes(c)) {
      const text = renderInterfaces(c, plan, node);
      expect(text).not.toContain('undefined');
      expect(text).not.toContain('does not fit');
      expect(text.match(/gateway /g)?.length ?? 0).toBe(1);
    }
  });
});

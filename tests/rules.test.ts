// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/engine/rulesEngine.ts';
import type { Severity } from '../src/engine/rules/types.ts';
import { cleanConfig, nodes } from './helpers.ts';

type Config = ReturnType<typeof cleanConfig>;
const sev = (c: Config, id: string): Severity | undefined =>
  evaluate(c).findings.find((f) => f.ruleId === id)?.severity;

/** [description, config, ruleId, expected severity or undefined = must not fire] */
type Case = [string, Config, string, Severity | undefined];

const cases: Case[] = [
  // --- version ---
  [
    'A new plan on PVE 8',
    { ...cleanConfig(nodes(3)), meta: { ...cleanConfig(nodes(3)).meta, pveVersion: 8 } },
    'cluster.pve-eol',
    'warning',
  ],
  ['A new plan on PVE 9', cleanConfig(nodes(3)), 'cluster.pve-eol', undefined],
  // --- quorum ---
  [
    'HA on standalone',
    cleanConfig(nodes(1, { haRequired: true })),
    'quorum.ha-single-node',
    'critical',
  ],
  [
    'HA off on standalone',
    cleanConfig(nodes(1, { haRequired: false })),
    'quorum.ha-single-node',
    undefined,
  ],
  ['2 nodes + HA, no QDevice', cleanConfig(nodes(2)), 'quorum.two-node-no-qdevice', 'critical'],
  [
    '2 nodes, no HA, no QDevice',
    cleanConfig(nodes(2, { haRequired: false })),
    'quorum.two-node-no-qdevice',
    'warning',
  ],
  [
    '2 nodes + QDevice',
    cleanConfig(nodes(2, { qdevice: 'available' })),
    'quorum.two-node-no-qdevice',
    undefined,
  ],
  ['4 nodes + HA, no QDevice', cleanConfig(nodes(4)), 'quorum.even-no-qdevice', 'warning'],
  [
    '4 nodes, no HA',
    cleanConfig(nodes(4, { haRequired: false })),
    'quorum.even-no-qdevice',
    'info',
  ],
  [
    '4 nodes + QDevice',
    cleanConfig(nodes(4, { qdevice: 'available' })),
    'quorum.even-no-qdevice',
    undefined,
  ],
  ['3 nodes', cleanConfig(nodes(3)), 'quorum.even-no-qdevice', undefined],
  [
    'QDevice on 3 nodes',
    cleanConfig(nodes(3, { qdevice: 'available' })),
    'quorum.qdevice-odd',
    'warning',
  ],
  [
    'QDevice on 4 nodes',
    cleanConfig(nodes(4, { qdevice: 'available' })),
    'quorum.qdevice-odd',
    undefined,
  ],
  [
    'QDevice on 4 nodes: placement note',
    cleanConfig(nodes(4, { qdevice: 'available' })),
    'quorum.qdevice-placement',
    'info',
  ],
  [
    'QDevice on one switch',
    cleanConfig(nodes(2, { qdevice: 'available', qdeviceDualUplink: false })),
    'quorum.qdevice-single-uplink',
    'warning',
  ],
  [
    'QDevice on both switches',
    cleanConfig(nodes(2, { qdevice: 'available' })),
    'quorum.qdevice-single-uplink',
    undefined,
  ],
  [
    'QDevice with one switch',
    cleanConfig({
      ...nodes(2, { qdevice: 'available', qdeviceDualUplink: false }),
      network: { switch: { redundantSwitches: false } },
    }),
    'quorum.qdevice-single-uplink',
    undefined,
  ],
  ['17 nodes', cleanConfig(nodes(17)), 'quorum.large-cluster', 'warning'],
  ['16 nodes', cleanConfig(nodes(16, { qdevice: 'available' })), 'quorum.large-cluster', undefined],

  // --- network / corosync ---
  [
    'single NIC + HA',
    cleanConfig({ network: { nicGroups: [{ count: 1, speed: '10G' }] } }),
    'spof.single-nic',
    'critical',
  ],
  [
    'single NIC, cluster without HA',
    cleanConfig({
      cluster: { haRequired: false },
      network: { nicGroups: [{ count: 1, speed: '10G' }] },
    }),
    'spof.single-nic',
    'critical',
  ],
  [
    'single NIC standalone',
    cleanConfig({
      ...nodes(1, { haRequired: false }),
      network: { nicGroups: [{ count: 1, speed: '10G' }] },
    }),
    'spof.single-nic',
    'info',
  ],
  [
    '2 NICs, Ceph + HA',
    cleanConfig({ network: { nicGroups: [{ count: 2, speed: '25G' }] } }),
    'corosync.no-dedicated-link',
    'critical',
  ],
  [
    '2 NICs, ZFS repl + HA',
    cleanConfig({
      network: { nicGroups: [{ count: 2, speed: '10G' }] },
      storage: { primary: 'zfs-replication' },
    }),
    'corosync.no-dedicated-link',
    'warning',
  ],
  [
    '3 NICs',
    cleanConfig({
      network: {
        nicGroups: [
          { count: 1, speed: '1G' },
          { count: 2, speed: '25G' },
        ],
      },
    }),
    'corosync.no-dedicated-link',
    undefined,
  ],
  [
    '1 NIC cluster: single corosync link',
    cleanConfig({ network: { nicGroups: [{ count: 1, speed: '25G' }] } }),
    'corosync.single-link',
    'warning',
  ],
  ['OOB planned', cleanConfig(), 'network.oob-none', undefined],
  [
    'OOB not planned',
    cleanConfig({ network: { oob: { placement: 'none' } } }),
    'network.oob-none',
    'info',
  ],
  [
    'OOB on the cluster switches',
    cleanConfig({ network: { oob: { placement: 'shared' } } }),
    'network.oob-shared',
    'info',
  ],
  [
    'HA without redundant switches',
    cleanConfig({ network: { switch: { redundantSwitches: false } } }),
    'spof.single-switch',
    'warning',
  ],
  [
    'one switch without HA',
    cleanConfig({
      cluster: { haRequired: false },
      network: { switch: { redundantSwitches: false } },
    }),
    'spof.single-switch',
    'warning',
  ],
  ['every link on both switches', cleanConfig(), 'spof.single-uplink', undefined],
  [
    'management on both switches',
    cleanConfig({ network: { nicGroups: [{ count: 4, speed: '25G' }] } }),
    'network.management-one-switch',
    undefined,
  ],
  [
    'management on a port of its own',
    cleanConfig({
      network: {
        nicGroups: [
          { count: 2, speed: '1G' },
          { count: 2, speed: '25G' },
        ],
      },
    }),
    'network.management-one-switch',
    'info',
  ],
  [
    'full mesh leaves one uplink',
    cleanConfig({
      network: { nicGroups: [{ count: 3, speed: '100G' }] },
      storage: { storageTopology: 'full-mesh' },
    }),
    'spof.single-uplink',
    'warning',
  ],
  [
    'VMs on a single port',
    cleanConfig({
      network: {
        nicGroups: [
          { count: 2, speed: '1G' },
          { count: 1, speed: '10G' },
        ],
      },
    }),
    'spof.single-uplink',
    'warning',
  ],
  [
    'no VLANs, too few NICs',
    cleanConfig({
      network: { switch: { vlan8021q: false }, nicGroups: [{ count: 2, speed: '25G' }] },
      backup: { features: { vlanAwareBridges: false } },
    }),
    'network.no-vlan',
    'warning',
  ],
  [
    'no VLANs, enough NICs',
    cleanConfig({
      network: { switch: { vlan8021q: false } },
      backup: { features: { vlanAwareBridges: false } },
    }),
    'network.no-vlan',
    undefined,
  ],
  [
    'dedicated storage net with 2 NICs',
    cleanConfig({ network: { nicGroups: [{ count: 2, speed: '25G' }] } }),
    'network.dedicated-storage-ports',
    'warning',
  ],
  [
    'NAS over 1 GbE',
    cleanConfig({
      network: { nicGroups: [{ count: 4, speed: '1G' }] },
      storage: { primary: 'shared-file' },
    }),
    'network.slow-links',
    'warning',
  ],
  [
    'NAS over 10 GbE',
    cleanConfig({
      network: { nicGroups: [{ count: 4, speed: '10G' }] },
      storage: { primary: 'shared-file' },
    }),
    'network.slow-links',
    undefined,
  ],
  [
    'no LACP',
    cleanConfig({ network: { switch: { lacp8023ad: false } } }),
    'network.lacp-unsupported',
    'info',
  ],
  [
    'MLAG without LACP',
    cleanConfig({ network: { switch: { lacp8023ad: false } } }),
    'network.mlag-without-lacp',
    'info',
  ],
  ['SDN', cleanConfig({ network: { stack: 'sdn' } }), 'network.sdn', 'info'],
  [
    'VLAN-aware bridge without 802.1Q',
    cleanConfig({ network: { switch: { vlan8021q: false } } }),
    'network.vlan-aware-without-8021q',
    'warning',
  ],

  // --- Ceph ---
  [
    'Ceph on 2 nodes',
    cleanConfig(nodes(2, { qdevice: 'available' })),
    'ceph.min-nodes',
    'critical',
  ],
  ['Ceph on 3 nodes', cleanConfig(), 'ceph.min-nodes', 'info'],
  ['Ceph on 5 nodes', cleanConfig(nodes(5)), 'ceph.min-nodes', undefined],
  [
    'Ceph on 2.5 GbE',
    cleanConfig({ network: { nicGroups: [{ count: 4, speed: '2.5G' }] } }),
    'ceph.network-speed',
    'critical',
  ],
  [
    'Ceph on 10 GbE',
    cleanConfig({ network: { nicGroups: [{ count: 4, speed: '10G' }] } }),
    'ceph.network-speed',
    'info',
  ],
  ['Ceph on 25 GbE', cleanConfig(), 'ceph.network-speed', undefined],
  [
    'Ceph without dedicated net, sharing the VMs’ ports',
    cleanConfig({
      storage: { dedicatedStorageNetwork: false },
      network: { nicGroups: [{ count: 2, speed: '25G' }] },
    }),
    'ceph.dedicated-network',
    'warning',
  ],
  [
    'Ceph on ports of its own, whatever the switch says',
    cleanConfig({ storage: { dedicatedStorageNetwork: false } }),
    'ceph.dedicated-network',
    undefined,
  ],
  [
    'Ceph mesh counts as dedicated',
    cleanConfig({ storage: { dedicatedStorageNetwork: false, storageTopology: 'full-mesh' } }),
    'ceph.dedicated-network',
    undefined,
  ],

  // --- storage ---
  [
    'ZFS replication standalone',
    cleanConfig({ ...nodes(1, { haRequired: false }), storage: { primary: 'zfs-replication' } }),
    'storage.zfs-replication-standalone',
    'info',
  ],
  [
    'ZFS replication + HA',
    cleanConfig({ storage: { primary: 'zfs-replication' } }),
    'storage.zfs-replication-rpo',
    'info',
  ],
  [
    'ZFS replication 5 nodes',
    cleanConfig({ ...nodes(5), storage: { primary: 'zfs-replication' } }),
    'storage.zfs-replication-scale',
    'warning',
  ],
  [
    'SAN single path',
    cleanConfig({ storage: { primary: 'shared-block', multipathPaths: 1 } }),
    'storage.multipath',
    'warning',
  ],
  [
    'SAN two paths',
    cleanConfig({ storage: { primary: 'shared-block', multipathPaths: 2 } }),
    'storage.multipath',
    undefined,
  ],
  ['NAS + HA', cleanConfig({ storage: { primary: 'shared-file' } }), 'spof.nas', 'warning'],
  [
    'single boot disk',
    cleanConfig({ storage: { bootDisk: 'single' } }),
    'spof.boot-disk',
    'warning',
  ],

  // --- full mesh ---
  [
    '3-node mesh, 2 NICs',
    cleanConfig({
      network: { nicGroups: [{ count: 2, speed: '25G' }] },
      storage: { storageTopology: 'full-mesh' },
    }),
    'mesh.port-count',
    'critical',
  ],
  [
    '3-node mesh, 6 NICs',
    cleanConfig({ storage: { storageTopology: 'full-mesh' } }),
    'mesh.port-count',
    undefined,
  ],
  [
    '4-node mesh',
    cleanConfig({
      ...nodes(4, { qdevice: 'available' }),
      storage: { storageTopology: 'full-mesh' },
    }),
    'mesh.node-count',
    'info',
  ],
  [
    '6-node mesh',
    cleanConfig({
      ...nodes(6, { qdevice: 'available' }),
      network: { nicGroups: [{ count: 8, speed: '25G' }] },
      storage: { storageTopology: 'full-mesh' },
    }),
    'mesh.node-count',
    'critical',
  ],
  [
    'routed-simple mesh',
    cleanConfig({ storage: { storageTopology: 'full-mesh', meshMode: 'routed-simple' } }),
    'mesh.routing-mode',
    'warning',
  ],
  [
    'broadcast mesh',
    cleanConfig({ storage: { storageTopology: 'full-mesh', meshMode: 'broadcast-bond' } }),
    'mesh.routing-mode',
    'info',
  ],
  [
    'FRR mesh',
    cleanConfig({ storage: { storageTopology: 'full-mesh', meshMode: 'frr-ospf' } }),
    'mesh.routing-mode',
    undefined,
  ],
  [
    'mesh ignored on standalone',
    cleanConfig({ ...nodes(1, { haRequired: false }), storage: { storageTopology: 'full-mesh' } }),
    'mesh.corosync',
    undefined,
  ],

  // --- backup / operations ---
  ['no backup', cleanConfig({ backup: { solution: 'none' } }), 'backup.none', 'critical'],
  [
    'PBS as VM',
    cleanConfig({ backup: { pbsPlacement: 'vm' } }),
    'backup.pbs-in-cluster',
    'warning',
  ],
  ['no offsite', cleanConfig({ backup: { offsiteCopy: false } }), 'backup.no-offsite', 'warning'],
  [
    'remote PBS is offsite',
    cleanConfig({ backup: { offsiteCopy: false, pbsPlacement: 'remote' } }),
    'backup.no-offsite',
    undefined,
  ],
  [
    'Veeam without offsite',
    cleanConfig({ backup: { solution: 'veeam', offsiteCopy: false, pbsPlacement: 'remote' } }),
    'backup.no-offsite',
    'warning',
  ],
  [
    'much data over a slow port',
    cleanConfig({ backup: { dataTb: 12 } }),
    'backup.slow-line',
    'warning',
  ],
  ['little data over a slow port', cleanConfig({ backup: { dataTb: 1 } }), 'backup.slow-line', undefined], // prettier-ignore
  [
    'much data to a PBS elsewhere',
    cleanConfig({ backup: { dataTb: 12, pbsPlacement: 'remote' } }),
    'backup.slow-line',
    undefined,
  ],
  [
    'backup server on one switch',
    cleanConfig({ backup: { dualUplink: false } }),
    'backup.single-uplink',
    'warning',
  ],
  ['backup server on both switches', cleanConfig(), 'backup.single-uplink', undefined],
  [
    'one switch only',
    cleanConfig({
      backup: { dualUplink: false },
      network: { switch: { redundantSwitches: false } },
    }),
    'backup.single-uplink',
    undefined,
  ],
  [
    'PBS as VM on one link',
    cleanConfig({ backup: { dualUplink: false, pbsPlacement: 'vm' } }),
    'backup.single-uplink',
    undefined,
  ],
  [
    'remote PBS',
    cleanConfig({ backup: { dualUplink: false, pbsPlacement: 'remote' } }),
    'backup.single-uplink',
    undefined,
  ],
  [
    'NAS on one switch',
    cleanConfig({ storage: { primary: 'shared-file', sharedDualUplink: false } }),
    'storage.shared-single-uplink',
    'warning',
  ],
  [
    'NAS on both switches',
    cleanConfig({ storage: { primary: 'shared-file' } }),
    'storage.shared-single-uplink',
    undefined,
  ],
  [
    'FC SAN needs no switch',
    cleanConfig({
      storage: { primary: 'shared-block', sharedBlockProtocol: 'fc', sharedDualUplink: false },
    }),
    'storage.shared-single-uplink',
    undefined,
  ],
  ['Veeam note', cleanConfig({ backup: { solution: 'pbs+veeam' } }), 'backup.veeam', 'info'],
  [
    'no-subscription + HA',
    cleanConfig({ backup: { repository: 'no-subscription' } }),
    'operations.no-subscription',
    'info',
  ],
  [
    'GPU + HA',
    cleanConfig({ backup: { features: { gpuPassthrough: true } } }),
    'operations.gpu-ha',
    'warning',
  ],
  [
    'GPU without HA',
    cleanConfig({ cluster: { haRequired: false }, backup: { features: { gpuPassthrough: true } } }),
    'operations.gpu-ha',
    undefined,
  ],
  [
    'nested virt in cluster',
    cleanConfig({ backup: { features: { nestedVirt: true } } }),
    'operations.nested-virt',
    'info',
  ],
];

describe('rules', () => {
  it.each(cases)('%s → %s %s', (_desc, config, ruleId, expected) => {
    expect(sev(config, ruleId)).toBe(expected);
  });
});

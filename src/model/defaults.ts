// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  DEFAULT_INSTALL,
  DEFAULT_NAMING,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_OPERATIONS,
  DEFAULT_RETENTION,
  DEFAULT_SECURITY,
  DEFAULT_CEPH,
  DEFAULT_COMPUTE,
  DEFAULT_SDN,
  DEFAULT_LOCAL,
  DEFAULT_ZFS,
  DEFAULT_OOB,
  DEFAULT_SAN_MIRROR,
  DEFAULT_MIGRATION,
  DEFAULT_MONITORING,
  DEFAULT_POWER,
  DEFAULT_WINDOWS,
  DEFAULT_REPORT,
  DEFAULT_ROOMS,
  type ProjectConfig,
  type ProjectData,
  type TrafficRole,
  type Vlan,
} from './schema.ts';

/**
 * Default VLAN plan (PLAN.md §7.4). Management is untagged by default so a node is
 * reachable on a plain access port during installation. Storage (NAS, Ethernet SAN) and Ceph
 * public differ: with Ceph on a full mesh they are two interfaces on every server.
 */
export const DEFAULT_VLANS: Record<TrafficRole, Vlan> = {
  management: { id: null, subnet: '10.10.10.0/24' },
  corosync0: { id: 20, subnet: '10.10.20.0/24' },
  corosync1: { id: 21, subnet: '10.10.21.0/24' },
  storage: { id: 32, subnet: '10.10.32.0/24' },
  storage2: { id: 33, subnet: '10.10.33.0/24' },
  cephPublic: { id: 30, subnet: '10.10.30.0/24' },
  cephCluster: { id: 31, subnet: '10.10.31.0/24' },
  migration: { id: 40, subnet: '10.10.40.0/24' },
  backup: { id: 50, subnet: '10.10.50.0/24' },
  vm: { id: 100, subnet: '10.10.100.0/24' },
};

/**
 * A sensible starting point: a 3-node hyper-converged Ceph cluster with 2×1 GbE + 2×10 GbE.
 * The rule engine will point out what to improve, which doubles as onboarding.
 */
export function createDefaultConfig(now: Date = new Date()): ProjectConfig {
  const timestamp = now.toISOString();
  return {
    meta: {
      name: 'New Proxmox VE project',
      pveVersion: 9,
      mode: 'new',
      createdAt: timestamp,
      updatedAt: timestamp,
    },
    cluster: {
      deployment: 'cluster',
      nodeCount: 3,
      haRequired: true,
      qdevice: 'none',
      qdeviceAddress: '',
      qdeviceDualUplink: true,
      qdeviceUplink: null,
      clusterName: 'pve-cluster',
      compute: { ...DEFAULT_COMPUTE },
    },
    network: {
      storageFirst: true,
      nicGroups: [
        { count: 2, speed: '1G' },
        { count: 2, speed: '10G' },
      ],
      switch: { vlan8021q: true, lacp8023ad: true, redundantSwitches: true, portsPerSwitch: 0 },
      stack: 'sdn',
      sdn: structuredClone(DEFAULT_SDN),
      oob: { ...DEFAULT_OOB },
      jumboFramesStorage: true,
      naming: structuredClone(DEFAULT_NAMING),
      addressing: {
        gateway: '10.10.10.1',
        dnsServer: '10.10.10.1',
        domain: 'home.arpa',
        nodeNamePrefix: 'pve',
        firstHostId: 11,
        vlans: structuredClone(DEFAULT_VLANS),
      },
    },
    storage: {
      primary: 'ceph',
      sharedBlockProtocol: 'iscsi',
      sanPortSpeed: '32G',
      sanMirror: { ...DEFAULT_SAN_MIRROR },
      multipathPaths: 2,
      sharedFileProtocol: 'nfs',
      bootDisk: 'zfs-mirror',
      bootDiskGb: 480,
      dedicatedStorageNetwork: false,
      sharedDualUplink: true,
      sharedUplink: null,
      sharedAddresses: [],
      storageTopology: 'switched',
      meshMode: 'frr-openfabric',
      ceph: structuredClone(DEFAULT_CEPH),
      zfs: { ...DEFAULT_ZFS },
      local: { ...DEFAULT_LOCAL },
      sharedCapacityTb: 0,
      plannedDataTb: 0,
      extra: [],
    },
    backup: {
      solution: 'pbs',
      pbsPlacement: 'dedicated',
      pbsAddress: '',
      offsiteCopy: false,
      dualUplink: true,
      uplink: null,
      schedule: '21:00',
      retention: { ...DEFAULT_RETENTION },
      encrypt: true,
      dataTb: 0,
      changeRatePct: 2,
      pbsDiskTb: 0,
      repository: 'no-subscription',
      subscription: 'community',
      pbsSubscription: 'none',
      features: { gpuPassthrough: false, nestedVirt: false, vlanAwareBridges: true },
    },
    install: { ...DEFAULT_INSTALL },
    operations: { ...DEFAULT_OPERATIONS },
    security: { ...DEFAULT_SECURITY },
    notifications: { ...DEFAULT_NOTIFICATIONS },
    rooms: structuredClone(DEFAULT_ROOMS),
    report: structuredClone(DEFAULT_REPORT),
    migration: { ...DEFAULT_MIGRATION },
    power: { ...DEFAULT_POWER },
    windows: { ...DEFAULT_WINDOWS },
    monitoring: { ...DEFAULT_MONITORING },
  };
}

export function createDefaultProject(now: Date = new Date()): ProjectData {
  return {
    config: createDefaultConfig(now),
    riskAcceptances: {},
    checklistState: {},
    servers: {},
    guests: [],
  };
}

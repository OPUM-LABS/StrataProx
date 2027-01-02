// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Finding, Severity } from './types.ts';

/**
 * What happens if a finding is left as it is, the worst first. It puts the findings of one
 * severity in order, so that the health page can say where to begin.
 */
export const CONSEQUENCES = ['data', 'outage', 'security', 'blocked', 'slow', 'effort'] as const;
export type Consequence = (typeof CONSEQUENCES)[number];

const BY: Record<Consequence, readonly string[]> = {
  /** Data can be lost for good. */
  data: [
    ...['ceph.min-nodes', 'ceph.replicas', 'storage.zfs-hw-raid', 'storage.metro-witness'],
    ...['storage.zfs-replication-standalone', 'storage.zfs-replication-rpo'],
    ...['backup.none', 'backup.same-storage', 'backup.pbs-in-cluster', 'backup.no-offsite'],
    ...['backup.offsite-building', 'backup.short-retention', 'backup.datastore-size'],
    ...['backup.storage-size', 'backup.night', 'backup.guest-left-out', 'backup.vm-space'],
    ...['live.guest-backup', 'live.guest-disks', 'live.folder-backup', 'live.backup-server'],
    ...['live.raidz1-large', 'live.raid'],
    ...[
      'live.folder-optional',
      'live.ssd-wear',
      'live.ceph-health',
      'power.no-ups',
      'power.ups-small',
      'power.room-without-ups',
    ],
    ...['live.ceph-copies', 'live.unknown-disks'],
  ],
  /** Guests or the whole cluster stop. */
  outage: [
    ...['quorum.site-loss', 'quorum.ha-single-node', 'quorum.two-node-no-qdevice'],
    ...['quorum.even-no-qdevice', 'quorum.qdevice-odd', 'quorum.qdevice-room'],
    ...['quorum.qdevice-placement', 'quorum.qdevice-single-uplink'],
    ...['compute.ram-fit', 'compute.ha-headroom', 'compute.guest-fit', 'windows.after-failure'],
    'compute.load-list',
    // How long everybody waits after a loss: whoever pays asks about that first.
    'backup.slow-line',
    ...['compute.room-headroom', 'live.ceph-monitors', 'live.replication'],
    ...['spof.single-nic', 'spof.single-switch', 'spof.single-uplink', 'spof.nas'],
    ...['spof.boot-disk', 'corosync.no-dedicated-link', 'corosync.single-link'],
    ...['ceph.dedicated-network', 'ceph.capacity', 'ceph.osd-count', 'mesh.routing-mode'],
    ...[
      'storage.guest-data',
      'storage.moves-room',
      'storage.capacity',
      'storage.local-ha',
      'storage.local-single',
      'storage.multipath',
    ],
    ...[
      'storage.san-one-network',
      'storage.paths-one-bond',
      'network.switch-loop',
      'network.pair-one-cable',
    ],
    ...['storage.sites-single-array', 'storage.sites-ceph', 'storage.extra-local-ha'],
    ...['storage.shared-single-uplink', 'storage.metro-paths', 'backup.single-uplink'],
    ...[
      'network.vms-moved',
      'network.mtu-differs',
      'network.router-port',
      'network.plain-together',
      'network.router-many',
    ],
    ...['network.address-conflict', 'operations.no-alerts', 'operations.ceph-alerts'],
    ...['power.short-runtime', 'live.corosync-link', 'live.single-port', 'live.ram'],
    ...['live.killed', 'live.swap', 'live.swap-zfs'],
    ...['live.services', 'live.ups', 'live.ups-others', 'live.old-copy', 'live.snapshots'],
    ...[
      'live.autostart',
      'network.oob-shared',
      'network.management-one-switch',
      'network.firewall-vm',
      'spof.single-router',
    ],
    ...['spof.router-one-switch', 'network.switches-apart', 'corosync.busy-link'],
    ...['live.firewall-together', 'live.firewall-start'],
  ],
  /** Someone can get in, or read what they should not. */
  security: [
    ...['network.bridge-port', 'network.oob-vlan', 'network.no-number'],
    ...['cluster.pve-eol', 'live.pve-eol', 'backup.unencrypted', 'security.wide-sources'],
    ...['security.ssh-passwords', 'operations.only-root', 'live.folder-pool'],
    ...['live.guest-eol'],
  ],
  /** It cannot be built or does not work like this. */
  blocked: [
    ...[
      'network.subnets',
      'network.collision',
      'network.address-outside',
      'network.cable-too-long',
      'network.time-server-here',
      'network.guest-outside',
      'network.switch-more-ports',
      'network.vm-cut-off',
      'network.host-names',
      'network.switch-alone',
      'network.nic-names',
    ],
    ...['network.port-layout', 'network.switch-ports', 'network.dedicated-storage-ports'],
    ...['network.vlan-aware-without-8021q', 'network.jumbo-frames', 'network.sdn'],
    ...[
      'sdn.config',
      'sdn.overlap',
      'sdn.vlan-switch',
      'mesh.port-count',
      'mesh.unlike-ports',
      'mesh.node-count',
    ],
    ...['storage.local-zfs-boot', 'storage.sites-sas', 'storage.extra-id', 'storage.extra-ceph'],
    ...[
      'storage.roce-rdma',
      'storage.shared-lvm',
      'ceph.hardware',
      'windows.kms-count',
      'windows.edition',
      'cluster.ha-off',
    ],
    ...['security.acme-domain', 'migration.vsan', 'operations.gpu-iommu', 'backup.veeam'],
    ...['operations.nested-virt', 'live.versions', 'rooms.rack-full'],
    ...['rooms.between', 'network.plug-fits', 'network.plugged-nowhere', 'network.vlan-mixed'],
  ],
  /** Everything works, but slowly. */
  slow: [
    ...[
      'compute.vcpu-ratio',
      'network.slow-links',
      'network.slow-migration',
      'network.slow-switch-ports',
      'network.switch-vlan',
      'network.no-vlan',
      'sdn.slow-tunnels',
      'network.storage-behind',
      'network.storage-beside',
    ],
    ...['network.lacp-unsupported', 'network.mlag-without-lacp', 'ceph.network-speed'],
    ...['ceph.media', 'ceph.consumer-ssd', 'storage.zfs-hdd', 'storage.consumer-zfs'],
    ...['storage.shared-storage-link', 'storage.nvme-speed', 'storage.roce-shared-link'],
    ...['live.backup-copy', 'live.cpu-type'],
  ],
  /** More work later. */
  effort: [
    ...[
      'quorum.large-cluster',
      'network.oob-none',
      'network.oob-unrouted',
      'network.sdn-for-cluster',
      'ceph.uneven',
    ],
    ...['storage.zfs-replication-scale', 'storage.consumer-boot', 'mesh.corosync'],
    ...['operations.no-subscription', 'operations.gpu-ha', 'live.agent'],
    ...['live.agent-silent', 'live.swap-limits', 'live.nic-names', 'power.ups-idle'],
  ],
};

const OF = new Map(CONSEQUENCES.flatMap((c) => BY[c].map((id) => [id, c] as const)));

/** Tested to know every rule. */
export const consequenceOf = (ruleId: string): Consequence => OF.get(ruleId) ?? 'effort';
export const consequenceIds = (): string[] => CONSEQUENCES.flatMap((c) => [...BY[c]]);

const SEVERITY: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

/** Where to begin: the severity, then what can happen, and of equals what is so already. */
export const byImportance = (
  a: Pick<Finding, 'ruleId' | 'severity' | 'live'>,
  b: Pick<Finding, 'ruleId' | 'severity' | 'live'>,
): number =>
  SEVERITY[a.severity] - SEVERITY[b.severity] ||
  CONSEQUENCES.indexOf(consequenceOf(a.ruleId)) - CONSEQUENCES.indexOf(consequenceOf(b.ruleId)) ||
  Number(!a.live) - Number(!b.live);

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { WizardStep } from '../../lib/routes.ts';
import type { Derived } from '../../model/derive.ts';
import type { Locale } from '../../i18n/types.ts';
import type { Messages } from '../../i18n/messages.ts';
import type { Guest } from '../../model/guests.ts';
import type { LiveCluster } from '../liveCluster.ts';
import type { RaidTrouble } from '../raidControllers.ts';
import type { ProjectConfig, RiskAcceptance, Move } from '../../model/schema.ts';

export type Severity = 'critical' | 'warning' | 'info';

export type RuleCategory =
  | 'quorum'
  | 'network'
  | 'corosync'
  | 'storage'
  | 'ceph'
  | 'mesh'
  | 'spof'
  | 'backup'
  | 'operations';

/** Health-check texts of the active language (src/i18n/<lang>/rules). */
export type RuleTexts = Messages['rules'];

export interface RuleContext {
  config: ProjectConfig;
  /** The servers as they are, where `config` is that of one kind of them (`ports`). */
  whole?: ProjectConfig;
  /** The cluster as it runs, while the design has a change of it; undefined = nobody knows. */
  before?: ProjectConfig | undefined;
  d: Derived;
  /** The servers as last read; null = not read. */
  live: LiveCluster | null;
  /** Servers whose RAID controller bundles disks that ZFS or Ceph needs one by one. */
  raid: RaidTrouble[];
  /** The project's VMs and containers. */
  guests: readonly Guest[];
  /** The server each of them ran on when the servers were last read. */
  homes: ReadonlyMap<number, number>;
  /** VMs that are still to move here. */
  moves: readonly Move[];
  /** Texts for the findings, in the language being evaluated. */
  t: RuleTexts;
  locale: Locale;
}

/** One of the guests, servers or disks a finding is about. */
export interface FindingItem {
  name: string;
  /** ID of the guest, when it is one. */
  guest?: number;
  note?: string;
}

/** Pages that lead through repairing something. */
export type Guide = 'ups' | 'nic-names';

/** What a rule reports when it fires. */
export interface RuleHit {
  severity: Severity;
  title: string;
  /** One or two sentences: what is wrong and why it matters, in Proxmox terms. */
  detail: string;
  /** What it is about, one by one; the detail explains and names none of them. */
  items?: FindingItem[];
  /**
   * The input values that caused this hit. They form the fingerprint of a risk acceptance:
   * if any of them changes, the acceptance no longer applies and the finding reappears.
   */
  inputs: Record<string, string | number | boolean>;
  /** Optional override of the rule's default field to jump to. */
  field?: string;
  /** Only this server: its own ports are what to look at. */
  server?: number;
  /** The same value in another step, where somebody may just have entered it. */
  also?: readonly { step: WizardStep; field: string }[];
  /** A page of the app that helps to repair it. */
  guide?: Guide;
}

export interface Rule {
  /** Stable id, `category.short-name`. Used as the key for risk acceptances — never rename. */
  id: string;
  category: RuleCategory;
  /** Wizard step and `data-field` that resolve the finding. */
  step: WizardStep;
  field?: string;
  docs?: string;
  /**
   * `false` for findings describing something that cannot work at all (as opposed to a
   * risky but possible design); those can only be fixed, never accepted. Default `true`: also a
   * critical finding can be accepted, by someone who takes the responsibility with their name.
   */
  overridable?: boolean;
  /**
   * A gap on the running servers (v1.30), not in the plan: only a new read makes it go away.
   * `guests` are shown on the page of the guests instead of a wizard step.
   */
  live?: 'guests' | 'servers';
  /** Looks at the ports: checked once per kind of server when they differ (v1.36). */
  ports?: boolean;
  /** null = checked and fine, undefined = cannot be told. */
  evaluate: (ctx: RuleContext) => RuleHit | null | undefined;
}

/** A rule that ran and reported nothing, with its label in the evaluated language. */
export interface PassedCheck {
  id: string;
  category: RuleCategory;
  label: string;
}

/** A check on something the servers did not tell; it does not count. */
export interface UnknownCheck {
  ruleId: string;
  /** What the plan assumes until someone answers it. */
  title: string;
  step: WizardStep;
  field?: string;
}

export interface Finding {
  /** Only this server: its own ports are what to look at. */
  server?: number;
  /** Where else its setting stands. */
  also?: readonly { step: WizardStep; field: string }[];
  ruleId: string;
  category: RuleCategory;
  severity: Severity;
  title: string;
  detail: string;
  items: FindingItem[];
  step: WizardStep;
  field?: string;
  docs?: string;
  guide?: Guide;
  live?: 'guests' | 'servers';
  /** When the servers were read, for `live` findings. */
  readAt?: string;
  overridable: boolean;
  fingerprint: string;
  /** `accepted` = the user accepted this exact risk; `open` otherwise. */
  status: 'open' | 'accepted';
  acceptance?: Omit<RiskAcceptance, 'fingerprint'>;
  /**
   * True when an earlier acceptance exists but no longer applies: the inputs or how severe it is
   * changed, so somebody has to decide again.
   */
  acceptanceVoided: boolean;
}

const PVE = 'https://pve.proxmox.com/pve-docs/';
const PBS = 'https://pbs.proxmox.com/docs/';
const WIKI = 'https://pve.proxmox.com/wiki/';

/**
 * Documentation links used by the rules. Every link points to the exact section, never to a
 * chapter start or a home page; anchors were checked against the PVE 9.3 / PBS 4.2 docs.
 * tests/docsLinks.test.ts rejects links without an anchor.
 */
export const DOCS = {
  guestSystems: `${PVE}chapter-pct.html#pct_supported_distributions`,
  haRequirements: `${PVE}chapter-ha-manager.html#_requirements`,
  qdevice: `${PVE}chapter-pvecm.html#_corosync_external_vote_support`,
  qdeviceSupported: `${PVE}chapter-pvecm.html#_supported_setups`,
  qdeviceSetup: `${PVE}chapter-pvecm.html#_qdevice_net_setup`,
  clusterNetwork: `${PVE}chapter-pvecm.html#pvecm_cluster_network_requirements`,
  corosyncRedundancy: `${PVE}chapter-pvecm.html#pvecm_redundancy`,
  migrationNetwork: `${PVE}chapter-pvecm.html#pvecm_migration_network`,
  bond: `${PVE}chapter-sysadmin.html#sysadmin_network_bond`,
  vlan: `${PVE}chapter-sysadmin.html#sysadmin_network_vlan`,
  networkChoice: `${PVE}chapter-sysadmin.html#_choosing_a_network_configuration`,
  networkConfig: `${PVE}chapter-sysadmin.html#sysadmin_network_configuration`,
  preparingNodes: `${PVE}chapter-pvecm.html#_preparing_nodes`,
  nicNames: `${PVE}chapter-sysadmin.html#_naming_conventions`,
  nicPinning: `${PVE}chapter-sysadmin.html#_using_the_pve_network_interface_pinning_tool`,
  noSubscription: `${PVE}chapter-sysadmin.html#sysadmin_no_subscription_repo`,
  userManagement: `${PVE}chapter-pveum.html#pveum_users`,
  sshCluster: `${PVE}chapter-pvecm.html#_role_of_ssh_in_proxmox_ve_clusters`,
  certificates: `${PVE}chapter-sysadmin.html#sysadmin_certificate_management`,
  firewallIpSets: `${PVE}chapter-pve-firewall.html#pve_firewall_ip_sets`,
  windows: 'https://www.microsoft.com/licensing/guidance/Windows-Server-2025',
  kms: 'https://learn.microsoft.com/en-us/windows-server/get-started/kms-create-host#complete-the-configuration',
  haRules: `${PVE}chapter-ha-manager.html#ha_manager_rules`,
  migrate: 'https://pve.proxmox.com/wiki/Migrate_to_Proxmox_VE#Migration',
  shutdownPolicy: `${PVE}chapter-ha-manager.html#ha_manager_shutdown_policy`,
  pbsEncryption: `${PBS}backup-client.html#client-side-encryption`,
  sdnZones: `${PVE}chapter-pvesdn.html#pvesdn_config_zone`,
  sdnVnets: `${PVE}chapter-pvesdn.html#pvesdn_config_vnet`,
  sdnSubnets: `${PVE}chapter-pvesdn.html#pvesdn_config_subnet`,
  sdnVlanZone: `${PVE}chapter-pvesdn.html#pvesdn_zone_plugin_vlan`,
  sdnVxlanZone: `${PVE}chapter-pvesdn.html#pvesdn_zone_plugin_vxlan`,
  cephRecommendations: `${PVE}chapter-pveceph.html#_recommendations_for_a_healthy_ceph_cluster`,
  cephPools: `${PVE}chapter-pveceph.html#pve_ceph_pools`,
  cephOsds: `${PVE}chapter-pveceph.html#pve_ceph_osds`,
  cephDeviceClasses: `${PVE}chapter-pveceph.html#pve_ceph_device_classes`,
  replicationJobs: `${PVE}chapter-pvesr.html#_managing_jobs`,
  replicationSchedule: `${PVE}chapter-pvesr.html#pvesr_schedule_time_format`,
  replicationNetwork: `${PVE}chapter-pvesr.html#_network`,
  storageTypes: `${PVE}chapter-pvesm.html#_storage_types`,
  multipath: `${PVE}chapter-pvesm.html#storage_multipath`,
  sharedLvm: `${PVE}chapter-pvesm.html#storage_multipath_setup`,
  zfsSpace: `${PVE}chapter-sysadmin.html#sysadmin_zfs_raid_size_space_usage_redundancy`,
  storage: `${PVE}chapter-pvesm.html#_storage_types`,
  diskHealth: `${PVE}chapter-sysadmin.html#disk_health_monitoring`,
  zfs: `${PVE}chapter-sysadmin.html#chapter_zfs`,
  installerZfs: `${PVE}chapter-pve-installation.html#advanced_zfs_options`,
  swap: `${PVE}chapter-sysadmin.html#zfs_swap`,
  containerMemory: `${PVE}chapter-pct.html#pct_memory`,
  qmMemory: `${PVE}chapter-qm.html#qm_memory`,
  guestAgent: `${PVE}chapter-qm.html#qm_qemu_agent`,
  guestStartup: `${PVE}chapter-qm.html#qm_startup_and_shutdown`,
  snapshots: `${PVE}chapter-qm.html#qm_snapshots`,
  containerBackup: `${PVE}chapter-pct.html#_backup_of_container_mount_points`,
  bindMounts: `${PVE}chapter-pct.html#_bind_mount_points`,
  /** systemctl: how to see why a unit failed, and how to clear it. */
  services:
    'https://manpages.debian.org/trixie/systemd/systemctl.1.en.html#Unit_Commands_(Introspection_and_Modification)',
  updates: `${PVE}chapter-sysadmin.html#system_software_updates`,
  timeSync: `${PVE}chapter-sysadmin.html#_time_synchronization`,
  /** The table of supported versions and their end of life. */
  pveSupport: `${WIKI}FAQ#faq-support-table`,
  qmCpu: `${PVE}chapter-qm.html#qm_cpu`,
  passthroughRequirements: `${PVE}chapter-qm.html#_general_requirements`,
  passthroughClusters: `${PVE}chapter-qm.html#_use_in_clusters`,
  backupModes: `${PVE}chapter-vzdump.html#_backup_modes`,
  backupJobs: `${PVE}chapter-vzdump.html#vzdump_jobs`,
  pbsOnPve: `${PBS}installation.html#install-proxmox-backup-server-on-proxmox-ve`,
  pbsSync: `${PBS}managing-remotes.html#sync-jobs`,
  pbsPrune: `${PBS}maintenance.html#pruning`,
  notificationMatchers: `${PVE}chapter-notifications.html#notification_matchers`,
  notificationEvents: `${PVE}chapter-notifications.html#notification_events`,
  pbsGc: `${PBS}maintenance.html#garbage-collection`,
  veeam: 'https://helpcenter.veeam.com/docs/vbr/userguide/pve_system_requirements.html',
  fullMesh: `${WIKI}Full_Mesh_Network_for_Ceph_Server#Introduction`,
  fullMeshFailures: `${WIKI}Full_Mesh_Network_for_Ceph_Server#Failure_Scenarios`,
  nested: `${WIKI}Nested_Virtualization#Enable_Nested_Hardware-assisted_Virtualization`,
} as const;

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { pathedSans } from '../model/inactive.ts';
import { hasBackup, plannedJobs, usesOther, usesPbs } from '../model/backupTargets.ts';
import { channelsOf } from './notifications.ts';
import { zfsHelps } from './zfsAdvice.ts';
import { asksBootSsd, asksDataSsd } from './ssdWear.ts';
import { hasCeph, onEthernet, planStorages, storageDetails } from '../model/extraStorage.ts';
import type { Messages } from '../i18n/messages.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { kindOf, PRIMARY_OF } from '../model/storageEdit.ts';
import type { WizardStep } from '../lib/routes.ts';

/**
 * Every setting the search finds (PLAN.md v1.37): its field in the wizard, its label and words
 * people use for it that the label does not hold. tests/search.test.ts compares the list with
 * the `field="…"` marks in the wizard, so a new setting cannot be forgotten here.
 */
export interface SearchField {
  field: string;
  step: WizardStep;
  label: (t: Messages) => string;
  /** More words, in both languages. */
  words?: string;
  /** The choice that has to be made first; the search goes there while the field is not shown. */
  via?: string;
  /** Whether the plan uses it now, where that is simple to tell. */
  on?: (c: ProjectConfig) => boolean;
  /** No choice brings it back, so the search does not offer it. */
  gone?: (c: ProjectConfig) => boolean;
  /** Where it stands, when that is not the step. */
  place?: (t: Messages) => string;
}

const pbs = { via: 'backup.solution', on: usesPbs };
const ceph = { via: 'storage.primary', on: hasCeph };
const primary = (...kinds: ProjectConfig['storage']['primary'][]) => ({
  via: 'storage.primary',
  on: (c: ProjectConfig) => planStorages(c).some((p) => kinds.includes(PRIMARY_OF[kindOf(p)])),
});
const zfs = primary('zfs-replication');
const zfsOn = (place: 'own' | 'system') => ({
  via: 'storage.zfs.place',
  on: (c: ProjectConfig) =>
    planStorages(c).some(
      (p) =>
        (p.kind === 'zfs-replication' || p.kind === 'local-zfs') &&
        storageDetails(c, p).place === place,
    ),
});
const zfsOwn = zfsOn('own');
const cluster = {
  via: 'cluster.deployment',
  on: (c: ProjectConfig) => c.cluster.deployment === 'cluster',
};
const sdn = { via: 'network.stack', on: (c: ProjectConfig) => c.network.stack === 'sdn' };
const oob = {
  via: 'network.oob.placement',
  on: (c: ProjectConfig) => c.network.oob.placement !== 'none',
};
const migration = {
  place: (t: Messages) => t.moves.title,
  via: 'migration.source',
  on: (c: ProjectConfig) => c.migration.source !== 'none',
};
const ups = { via: 'power.ups', on: (c: ProjectConfig) => c.power.ups !== 'none' };
const windows = { via: 'windows.vms', on: (c: ProjectConfig) => c.windows.vms > 0 };

export const SEARCH_FIELDS: readonly SearchField[] = [
  // Cluster & compute
  {
    field: 'cluster.deployment',
    step: 'servers',
    label: (t) => t.wizard.guide.titles.servers,
    words: 'standalone single einzeln cluster quorum',
  },
  {
    field: 'cluster.clusterName',
    step: 'servers',
    label: (t) => t.wizard.cluster.clusterName,
    words: 'cluster name corosync',
    ...cluster,
  },
  {
    field: 'cluster.vmIds',
    step: 'cluster',
    label: (t) => t.wizard.load.vmIds,
    words: 'vmid next id number range nummer bereich container',
  },
  {
    field: 'cluster.nodeCount',
    step: 'servers',
    label: (t) => t.wizard.cluster.nodeCount,
    words: 'nodes hosts knoten',
    ...cluster,
  },
  {
    field: 'meta.pveVersion',
    step: 'servers',
    label: (t) => t.app.topBar.pveVersion,
    words: 'pve 8 9 release ausgabe trixie bookworm',
  },
  {
    field: 'cluster.qdevice',
    step: 'servers',
    label: () => 'QDevice',
    words: 'qdevice witness vote quorum tie breaker stimme zeuge raspberry',
    ...cluster,
  },
  {
    field: 'cluster.qdeviceAddress',
    step: 'servers',
    label: (t) => `QDevice: ${t.backups.address}`,
    words: 'qdevice witness ip address zeuge',
    via: 'cluster.qdevice',
    on: (c) => cluster.on(c) && c.cluster.qdevice === 'available',
  },
  {
    field: 'cluster.qdeviceDualUplink',
    step: 'servers',
    label: (t) => t.wizard.cluster.qdeviceDualLabel,
    words: 'qdevice uplink',
    via: 'cluster.qdevice',
    on: (c) => cluster.on(c) && c.cluster.qdevice === 'available',
  },
  {
    field: 'meta.mode',
    step: 'servers',
    label: (t) => t.wizard.mode.question,
    words: 'existing new installed bare metal vorhanden bestehend neu installiert installation',
    gone: (c) => c.meta.running === true,
  },
  {
    field: 'meta.purpose',
    step: 'servers',
    label: (t) => t.wizard.purpose.question,
    words: 'homelab lab test testing production enterprise produktion produktiv unternehmen firma',
  },
  {
    field: 'cluster.haRequired',
    step: 'cluster',
    label: (t) => t.wizard.cluster.haRequired,
    words: 'ha high availability hochverfügbarkeit failover restart ausfall',
    ...cluster,
  },
  {
    field: 'guests.ha',
    step: 'cluster',
    label: (t) => t.wizard.load.watchLabel,
    words: 'ha high availability hochverfügbarkeit guests vms gäste watch überwachen auswählen',
    ...cluster,
  },
  {
    field: 'order.models.servers',
    step: 'cluster',
    label: (t) => t.wizard.compute.model,
    words: 'server model vendor hersteller dell hpe lenovo supermicro order bestellen',
  },
  {
    field: 'cluster.compute.socketsPerNode',
    step: 'cluster',
    label: (t) => t.wizard.compute.sockets,
    words: 'cpu socket prozessor processor',
  },
  {
    field: 'cluster.compute.coresPerSocket',
    step: 'cluster',
    label: (t) => t.wizard.compute.cores,
    words: 'cpu core kern prozessor',
  },
  {
    field: 'cluster.compute.ramPerNodeGb',
    step: 'cluster',
    label: (t) => t.wizard.compute.ram,
    words: 'memory arbeitsspeicher hardware',
  },
  {
    field: 'cluster.compute.loadFrom',
    step: 'cluster',
    label: (t) => t.wizard.compute.loadFrom,
    words: 'load last gäste guests vm sum summe',
  },
  {
    field: 'cluster.compute.plannedVcpu',
    step: 'cluster',
    label: (t) => t.wizard.compute.vcpu,
    words: 'cpu load last gäste guests',
  },
  {
    field: 'cluster.compute.plannedRamGb',
    step: 'cluster',
    label: (t) => t.wizard.compute.guestRam,
    words: 'memory arbeitsspeicher load last gäste guests',
  },
  {
    field: 'rooms.servers',
    step: 'rooms',
    label: (t) => t.wizard.cluster.sites.placeTitle,
    words: 'room name move device site fire datacenter raum brandabschnitt standort rechenzentrum',
  },
  {
    field: 'backup.repository',
    step: 'cluster',
    label: (t) => t.engine.summary.labels.subscriptions,
    words: 'subscription licence license support enterprise repository lizenz kosten price preis',
  },
  {
    field: 'backup.pbsSubscription',
    step: 'cluster',
    label: (t) => t.wizard.licensing.pbs,
    words: 'subscription licence license lizenz backup server',
    ...pbs,
    via: 'backup.repository',
  },
  {
    field: 'windows.vms',
    step: 'cluster',
    label: (t) => t.wizard.windows.vms,
    words: 'microsoft windows server licence license lizenz',
  },
  {
    field: 'windows.channel',
    step: 'cluster',
    label: (t) => t.wizard.windows.channel,
    words: 'windows oem volume licence license lizenz',
    ...windows,
  },
  {
    field: 'windows.edition',
    step: 'cluster',
    label: (t) => t.wizard.windows.edition,
    words: 'windows standard datacenter',
    ...windows,
  },
  {
    field: 'windows.activation',
    step: 'cluster',
    label: (t) => t.wizard.windows.activation,
    words: 'windows kms mak active directory aktivierung',
    ...windows,
  },
  {
    field: 'windows.calType',
    step: 'cluster',
    label: (t) => t.wizard.windows.calType,
    words: 'windows cal client access licence zugriffslizenz',
    ...windows,
  },

  // Network
  {
    field: 'network.nicGroups',
    step: 'network',
    label: (t) => t.wizard.network.portsTitle,
    words:
      'nic ethernet 10gbe 25gbe netzwerkkarte network card rdma speed rj45 sfp sfp+ dac copper fibre connector anschluss kupfer glasfaser kabel cable',
  },
  {
    field: 'network.nodePorts',
    step: 'network',
    label: (t) => t.wizard.ownServers.otherIn.replace(/ …$/, ''),
    words:
      'other ports single server different unequal older nic andere ports einzelner server unterschiedlich ungleich anders',
    via: 'network.nicGroups',
    on: (c) => c.cluster.deployment === 'cluster' && c.cluster.nodeCount > 1,
  },
  {
    field: 'network.portLayout',
    step: 'network',
    label: (t) => t.common.search.portUse,
    words: 'bond lacp bridge vmbr0 corosync traffic aggregate verkehr',
  },
  {
    field: 'network.noCable',
    step: 'network',
    label: (t) => t.common.search.noCable,
    words: 'unused port no link down unplugged cable kabel unbenutzt kein link ausgesteckt',
  },
  {
    field: 'network.router',
    step: 'network',
    label: (t) => t.wizard.router.title,
    words:
      'firewall opnsense pfsense router gateway internet routing layer 3 vrrp carp ha fortigate sophos unifi',
  },
  {
    field: 'network.router.speed',
    step: 'network',
    label: (t) => t.wizard.router.speed,
    words: 'firewall ports speed 1gbe 10gbe geschwindigkeit tempo',
    via: 'network.router',
    on: (c) => c.network.router?.kind === 'firewall' && c.network.router.place === 'device',
  },
  {
    field: 'network.way',
    step: 'network',
    label: (t) => t.netStart.ways.title,
    words:
      'layout full mesh direct cable dac few cables switch ports proposal wizard vorschlag direkt verkabeln verkabelung wenig kabel',
    gone: (c) => c.meta.running === true || c.meta.kept !== undefined,
  },
  {
    field: 'network.nicNames',
    step: 'network',
    label: (t) => t.wizard.nicNames.title,
    words:
      'nic interface names namen eno1 enp schnittstelle which port is which find blink socket light welcher port ist welcher blinken buchse finden',
  },
  {
    field: 'network.lldp',
    step: 'network',
    label: (t) => t.wizard.network.lldpLabel,
    words: 'lldp lldpd cabling neighbour verkabelung nachbar switch port',
  },
  {
    field: 'network.switch.vlan8021q',
    step: 'network',
    label: (t) => t.wizard.network.vlanLabel,
    words: 'vlan 802.1q tagging trunk support unterstützung',
  },
  {
    field: 'network.switch.lacp8023ad',
    step: 'network',
    label: (t) => t.wizard.network.lacpLabel,
    words: 'lacp 802.3ad bond link aggregation',
  },
  {
    field: 'network.switch.redundantSwitches',
    step: 'network',
    label: (t) => t.wizard.network.switchCount,
    words: 'mlag stack two switches zwei redundanz',
  },
  {
    field: 'network.switch.portsPerSwitch',
    step: 'network',
    label: (t) => t.wizard.network.portsPerSwitch,
    words: 'switch port',
  },
  {
    field: 'network.vlanColors',
    step: 'network',
    label: (t) => t.wizard.faces.vlans.color,
    words: 'vlan color colour farbe tagged untagged getaggt ungetaggt switch port',
  },
  {
    field: 'network.add',
    step: 'network',
    label: (t) => t.wizard.guestVlans.addSearch,
    words:
      'add vlan new vlan network for vms new network port group portgroup vnet linux vlan bridge vswitch vlan hinzufügen neues vlan netz für vms neues netz portgruppe',
  },
  {
    field: 'network.addressing.networks',
    step: 'network',
    label: (t) => t.wizard.ipPlan.networksSearch,
    words:
      'ip plan ip-plan vlan subnet subnetz corosync management migration ceph public ip address adresse',
  },
  {
    field: 'network.oob.placement',
    step: 'network',
    label: (t) => t.wizard.network.oobTitle,
    words: 'oob out-of-band bmc ipmi idrac ilo fernwartung',
  },
  {
    field: 'network.oob.uses',
    step: 'network',
    label: (t) => `${t.wizard.network.oobTitle}: ${t.wizard.network.oobUsesLabel}`,
    words: 'oob bmc ipmi idrac ilo management network same netz gleiches',
  },
  {
    field: 'network.oob.subnet',
    step: 'network',
    label: (t) => `${t.wizard.network.oobTitle}: ${t.wizard.network.oobSubnet}`,
    words: 'oob bmc ipmi idrac ilo',
    ...oob,
  },
  {
    field: 'network.oob.vlan',
    step: 'network',
    label: (t) => `${t.wizard.network.oobTitle}: ${t.wizard.network.oobVlan}`,
    words: 'oob bmc ipmi idrac ilo',
    ...oob,
  },
  {
    field: 'network.stack',
    step: 'network',
    label: (t) => t.wizard.network.stackLabel,
    words: 'sdn linux bridge open vswitch ovs software-defined',
  },
  {
    field: 'network.jumboFramesStorage',
    step: 'network',
    label: (t) => t.wizard.network.jumboLabel,
    words: 'mtu 9000 jumbo',
  },
  {
    field: 'network.sdn',
    step: 'network',
    label: (t) => t.wizard.sdn.title,
    words: 'zone vnet vxlan evpn vlan software-defined',
    ...sdn,
  },
  {
    field: 'network.sdn.corePeers',
    step: 'network',
    label: (t) => t.wizard.sdn.corePeers,
    words: 'bgp evpn router asn frr',
    ...sdn,
    via: 'network.sdn',
    on: (c) => sdn.on(c) && c.network.sdn.zoneType === 'evpn',
  },
  {
    field: 'network.naming.pattern',
    step: 'servers',
    label: (t) => t.wizard.names.patternLabel,
    words: 'hostname server name naming convention namenskonvention',
  },
  {
    field: 'network.naming.devices',
    step: 'servers',
    label: (t) => t.wizard.names.devices,
    words:
      'device name gerätename switch nas san ups usv backup label rename umbenennen kürzel type',
  },
  {
    field: 'network.naming.start',
    step: 'servers',
    label: (t) => t.wizard.names.start,
    words: 'hostname number nummer',
    via: 'network.naming.pattern',
  },
  {
    field: 'network.addressing.domain',
    step: 'servers',
    label: (t) => t.wizard.network.dnsDomain,
    words: 'dns fqdn domain domäne home.arpa',
  },
  {
    field: 'network.addressing.gateway',
    step: 'network',
    label: (t) => t.wizard.network.gateway,
    words: 'router default route',
  },
  {
    field: 'network.addressing.dnsServer',
    step: 'network',
    label: (t) => t.wizard.network.dnsServer,
    words: 'nameserver',
  },
  {
    field: 'network.addressing.timeServers',
    step: 'network',
    label: (t) => t.wizard.network.timeServers,
    words: 'ntp chrony time server clock zeit uhrzeit uhr',
  },
  {
    field: 'network.addressing.firstHostId',
    step: 'network',
    label: (t) => t.wizard.network.firstHost,
    words: 'server ip address adresse',
  },
  {
    field: 'network.addressing.devices',
    step: 'network',
    label: (t) => t.wizard.ipPlan.devices,
    words: 'ip plan ip-plan ipam qdevice pbs nas san switch address adresse',
    via: 'network.addressing.firstHostId',
  },
  {
    field: 'network.devices',
    step: 'network',
    label: (t) => t.wizard.addressTable.add,
    words: 'own device ip address printer access point camera eigenes gerät drucker kamera adresse',
  },

  // Storage
  {
    field: 'storage.primary',
    step: 'storage',
    label: (t) => t.storage.list.kindQuestion,
    words: 'storage ceph san nas zfs lvm local lokal shared datastore disk festplatte speicher',
  },
  {
    field: 'storage.sharedBlockProtocol',
    step: 'storage',
    label: (t) => t.storage.step.sanTransport,
    words: 'san iscsi fibre channel fc sas nvme tcp roce lun',
    ...primary('shared-block'),
  },
  {
    field: 'storage.multipathPaths',
    step: 'storage',
    label: (t) => t.storage.step.multipathLabel,
    words: 'san multipath path pfad',
    ...primary('shared-block'),
  },
  {
    field: 'storage.sanMirror',
    step: 'storage',
    label: (t) => t.storage.step.metro.arrays,
    words: 'metro mirror hypermetro hyperswap activecluster spiegel',
    ...primary('shared-block'),
  },
  {
    field: 'storage.sharedDualUplink',
    step: 'storage',
    label: (t) => t.storage.step.sharedDualLabel(true, true),
    words: 'nas san uplink switch',
    via: 'storage.primary',
    on: (c) => planStorages(c).some(onEthernet),
  },
  {
    field: 'storage.nasControllers',
    step: 'storage',
    label: (t) => t.storage.step.nasControllers,
    words: 'nas controller redundant failover ausfall',
    ...primary('shared-file'),
  },
  {
    field: 'storage.sharedCapacityTb',
    step: 'storage',
    label: (t) => t.storage.capacity.sharedCapacity,
    words: 'san nas size capacity grösse kapazität',
    ...primary('shared-block', 'shared-file'),
  },
  {
    field: 'storage.arrayDisks',
    step: 'storage',
    label: (t) => t.storage.list.arrayDisks,
    words: 'san nas disks raid shelf spare hot spare platten',
    ...primary('shared-block', 'shared-file'),
  },
  {
    field: 'storage.ceph.osdsPerNode',
    step: 'storage',
    label: (t) => t.storage.ceph.osdsPerNode,
    words: 'ceph osd disk',
    ...ceph,
  },
  {
    field: 'storage.ceph.osdSizeTb',
    step: 'storage',
    label: (t) => `Ceph: ${t.storage.ceph.diskSize}`,
    words: 'osd size grösse',
    ...ceph,
  },
  {
    field: 'storage.ceph.media',
    step: 'storage',
    label: (t) => `Ceph: ${t.storage.ceph.diskType}`,
    words: 'osd nvme ssd hdd',
    ...ceph,
  },
  {
    field: 'storage.ceph.replicas',
    step: 'storage',
    label: (t) => `Ceph: ${t.storage.ceph.replicas}`,
    words: 'size min_size copies kopien replica',
    ...ceph,
  },
  {
    field: 'storage.ceph.plannedDataTb',
    step: 'storage',
    label: (t) => `Ceph: ${t.storage.ceph.plannedLabel}`,
    words: 'data capacity daten',
    ...ceph,
  },
  {
    field: 'storage.ceph.nodes',
    step: 'storage',
    label: (t) => t.storage.ceph.perNodeTitle,
    words: 'ceph osd uneven ungleich',
    ...ceph,
    via: 'storage.ceph.osdsPerNode',
  },
  {
    field: 'storage.zfs.place',
    step: 'storage',
    label: (t) => `ZFS: ${t.storage.capacity.place}`,
    words: 'pool rpool',
    ...zfs,
  },
  {
    field: 'storage.zfs.layout',
    step: 'storage',
    label: (t) => `ZFS: ${t.storage.capacity.layout}`,
    words: 'pool raid raidz mirror spiegel',
    ...zfsOwn,
  },
  {
    field: 'storage.zfs.disksPerNode',
    step: 'storage',
    label: (t) => `ZFS: ${t.storage.capacity.disks}`,
    words: 'pool',
    ...zfsOwn,
  },
  {
    field: 'storage.zfs.diskSizeTb',
    step: 'storage',
    label: (t) => `ZFS: ${t.storage.ceph.diskSize}`,
    words: 'pool size grösse',
    ...zfsOwn,
  },
  {
    field: 'storage.zfs.media',
    step: 'storage',
    label: (t) => `ZFS: ${t.storage.ceph.diskType}`,
    words: 'pool nvme ssd hdd',
    ...zfsOwn,
  },
  {
    field: 'storage.zfs.systemDiskTb',
    step: 'storage',
    label: (t) => `ZFS: ${t.storage.capacity.systemDisk}`,
    words: 'pool rpool boot',
    ...zfsOn('system'),
  },
  {
    field: 'storage.local.place',
    step: 'storage',
    label: (t) => `${t.storage.capacity.localTitle}: ${t.storage.capacity.place}`,
    words: 'local lokal',
    ...primary('local'),
  },
  {
    field: 'storage.local.sizeTb',
    step: 'storage',
    label: (t) => t.storage.capacity.localSize,
    words: 'local lokal size grösse',
    ...primary('local'),
  },
  {
    field: 'storage.plannedDataTb',
    step: 'storage',
    label: (t) => t.storage.ceph.plannedLabel,
    words: 'data capacity daten kapazität',
    ...primary('shared-block', 'shared-file', 'zfs-replication', 'local'),
  },
  {
    field: 'storage.extra',
    step: 'storage',
    label: (t) => t.storage.step.extra.title,
    words: 'second storage nas iso zweiter weiterer',
  },
  {
    field: 'storage.bootDiskGb',
    step: 'storage',
    label: (t) => t.storage.step.bootSize,
    words: 'boot disk size system disk gb kapazität grösse order bestellen',
  },
  {
    field: 'storage.bootDisk',
    step: 'storage',
    label: (t) => t.storage.step.bootLabel,
    words: 'system disk raid mirror installer',
  },
  {
    field: 'storage.dataSsd',
    step: 'storage',
    label: (t) => t.storage.step.ssd.data,
    words:
      'ssd consumer enterprise plp power-loss wear endurance tbw dwpd qlc tlc verschleiss lebensdauer homelab',
    via: 'storage.primary',
    on: asksDataSsd,
  },
  {
    field: 'storage.bootSsd',
    step: 'storage',
    label: (t) => t.storage.step.ssd.boot,
    words:
      'ssd consumer enterprise plp power-loss wear endurance tbw dwpd verschleiss lebensdauer homelab',
    via: 'storage.bootDisk',
    on: asksBootSsd,
  },
  {
    field: 'storage.measuredWear',
    step: 'storage',
    label: (t) => t.storage.step.ssdWear.title,
    words:
      'ssd wear smart smartctl endurance tbw percentage used verschleiss lebensdauer gemessen disk health hard disk hdd festplatte sektoren bad sectors gesundheit',
    via: 'storage.bootSsd',
  },
  {
    field: 'storage.zfsAdvice',
    step: 'storage',
    label: (t) => t.storage.step.zfsCache.title,
    words:
      'arc l2arc slog zil log special device vdev metadata ram memory arbeitsspeicher cache zfs_arc_max',
    via: 'storage.primary',
    on: zfsHelps,
  },
  {
    field: 'storage.dedicatedStorageNetwork',
    step: 'network',
    label: (t) => t.storage.step.dedicatedLabel,
    words: 'storage network speichernetz',
  },
  {
    field: 'storage.twoNetworks',
    step: 'network',
    label: (t) => t.storage.step.twoNetworks,
    words: 'iscsi multipath san pfad path netz network',
    via: 'storage.dedicatedStorageNetwork',
    on: (c) => pathedSans(c).length > 0,
  },
  {
    field: 'storage.storageTopology',
    step: 'network',
    label: (t) => t.storage.step.fullMesh,
    words: 'full mesh switchless direkt',
    via: 'storage.dedicatedStorageNetwork',
  },
  {
    field: 'storage.meshMode',
    step: 'network',
    label: (t) => t.storage.step.meshModeLabel,
    words: 'full mesh frr openfabric ospf rstp broadcast',
    via: 'storage.storageTopology',
    on: (c) => c.storage.storageTopology === 'full-mesh',
  },

  // Backup & operations
  {
    field: 'backup.solution',
    step: 'backup',
    label: (t) => t.wizard.guide.titles.backup,
    words:
      'backup solution target pbs proxmox backup server veeam bacula bareos commvault nakivo acronis nas andere sicherung ziel',
  },
  {
    field: 'backup.product',
    step: 'backup',
    label: (t) => t.wizard.backup.product,
    words: 'bacula bareos commvault nakivo acronis name',
    via: 'backup.solution',
    on: usesOther,
  },
  {
    field: 'backup.productAway',
    step: 'backup',
    label: (t) => t.wizard.backup.productAway,
    words: 'bacula other building offsite place ort anderes gebäude standort',
    via: 'backup.solution',
    on: usesOther,
  },
  {
    field: 'backup.pbsPlacement',
    step: 'backup',
    label: (t) => t.backups.place,
    words: 'pbs backup server location placement ort standort',
    ...pbs,
  },
  {
    field: 'backup.pbsAddress',
    step: 'backup',
    label: (t) => `${t.backups.kinds.pbs}: ${t.backups.address}`,
    words: 'pbs backup server ip address adresse',
    ...pbs,
  },
  {
    field: 'backup.offsiteAddress',
    step: 'backup',
    label: (t) => `${t.backups.offsite}: ${t.backups.address}`,
    words: 'offsite ip address adresse extern',
    via: 'backup.offsiteCopy',
    on: (c) => usesPbs(c) && c.backup.offsiteCopy,
  },
  {
    field: 'backup.dualUplink',
    step: 'backup',
    label: (t) => t.backups.switches,
    words: 'pbs backup server switch uplink',
    via: 'backup.solution',
  },
  {
    field: 'backup.offsiteCopy',
    step: 'backup',
    label: (t) => t.backups.offsite,
    words: 'offsite 3-2-1 tape remote sync extern auslagern',
    via: 'backup.solution',
    on: hasBackup,
  },
  {
    field: 'backup.offsiteDiskTb',
    step: 'backup',
    label: (t) => `${t.backups.offsite}: ${t.backups.size}`,
    words: 'offsite datastore size grösse extern',
    via: 'backup.offsiteCopy',
    on: (c) => usesPbs(c) && c.backup.offsiteCopy,
  },
  {
    field: 'backup.schedule',
    step: 'backup',
    label: (t) => t.wizard.backup.schedule,
    words: 'backup job time zeit uhrzeit',
    via: 'backup.solution',
    on: (c) => plannedJobs(c).length > 0,
  },
  {
    field: 'backup.retention',
    step: 'backup',
    label: (t) => t.wizard.backup.retention,
    words: 'prune retention keep daily weekly behalten aufbewahren aufbewahrung',
    via: 'backup.solution',
    on: (c) => plannedJobs(c).length > 0,
  },
  {
    field: 'backup.times',
    step: 'backup',
    label: (t) => t.backups.night.title,
    words: 'prune garbage collection verify sync time order night nacht zeiten',
    ...pbs,
  },
  {
    field: 'backup.encrypt',
    step: 'backup',
    label: (t) => t.backups.encrypt,
    words: 'encryption key schlüssel verschlüsseln',
    ...pbs,
  },
  {
    field: 'backup.dataTb',
    step: 'backup',
    label: (t) => t.backups.data,
    words: 'backup datastore size grösse',
    via: 'backup.solution',
    on: (c) => plannedJobs(c).length > 0,
  },
  {
    field: 'backup.changeRatePct',
    step: 'backup',
    label: (t) => t.backups.change,
    words: 'backup datastore change rate',
    ...pbs,
  },
  {
    field: 'backup.pbsNamespace',
    step: 'backup',
    label: (t) => t.backups.namespace.label,
    words: 'pbs datastore namespace several clusters mehrere cluster',
    via: 'backup.solution',
    on: usesPbs,
  },
  {
    field: 'backup.pbsDiskTb',
    step: 'backup',
    label: (t) => `${t.backups.kinds.pbs}: ${t.backups.size}`,
    words: 'backup datastore size grösse',
    ...pbs,
  },
  {
    field: 'operations.updateEvery',
    step: 'operations',
    label: (t) => t.wizard.backup.updateEvery,
    words: 'update patch maintenance wartung',
  },
  {
    field: 'operations.restoreTestEvery',
    step: 'operations',
    label: (t) => t.wizard.backup.restoreTestEvery,
    words: 'restore test wiederherstellung',
    via: 'backup.solution',
    on: hasBackup,
  },
  {
    field: 'notifications.channel',
    step: 'operations',
    label: (t) => t.wizard.guide.titles.alerts,
    words: 'alert mail smtp gotify webhook alarm',
  },
  {
    field: 'notifications.mailto',
    step: 'operations',
    label: (t) => t.wizard.backup.alertMailto,
    words: 'alert e-mail address alarm recipient empfänger',
    via: 'notifications.channel',
    on: (c) => channelsOf(c).includes('smtp'),
  },
  {
    field: 'notifications.smtpServer',
    step: 'operations',
    label: (t) => t.wizard.backup.alertServer,
    words: 'smtp mail server host relay',
    via: 'notifications.channel',
    on: (c) => channelsOf(c).includes('smtp'),
  },
  {
    field: 'notifications.gotifyUrl',
    step: 'operations',
    label: (t) => t.wizard.backup.gotifyUrl,
    words: 'gotify url address push token',
    via: 'notifications.channel',
    on: (c) => channelsOf(c).includes('gotify'),
  },
  {
    field: 'notifications.updates',
    step: 'operations',
    label: (t) => t.admin.told.hears,
    words: 'alert mail update',
    via: 'notifications.channel',
    on: (c) => channelsOf(c).length > 0,
  },
  {
    field: 'monitoring.system',
    step: 'operations',
    label: (t) => t.wizard.backup.monitoring.system,
    words: 'grafana influxdb graphite prometheus zabbix metrics überwachung',
  },
  {
    field: 'monitoring.server',
    step: 'operations',
    label: (t) => t.wizard.backup.monitoring.server,
    words: 'metrics influxdb graphite',
    via: 'monitoring.system',
    on: (c) => c.monitoring.system !== 'none',
  },
  {
    field: 'manager.place',
    step: 'operations',
    label: (t) => t.wizard.guide.titles.manager,
    words: 'pdm datacenter manager multi cluster several mehrere zentral central',
  },
  {
    field: 'manager.address',
    step: 'operations',
    label: (t) => `${t.wizard.guide.titles.manager}: ${t.backups.address}`,
    words: 'pdm ip',
    via: 'manager.place',
    on: (c) => c.manager !== undefined,
  },
  {
    field: 'racks.use',
    step: 'rooms',
    label: (t) => t.rooms.racks,
    words:
      'rack cabinet serverschrank schrank höheneinheit he units u pdu steckdosenleiste rails schienen',
  },
  {
    field: 'power.ups',
    step: 'rooms',
    label: (t) => t.wizard.backup.power.ups,
    words: 'ups usv power strom outage stromausfall nut',
  },
  {
    field: 'power.serverWatts',
    step: 'rooms',
    label: (t) => t.wizard.backup.power.serverWatts,
    words: 'ups usv watt power strom',
  },
  {
    field: 'power.otherWatts',
    step: 'rooms',
    label: (t) => t.rooms.power.rest,
    words: 'ups usv watt power strom',
  },
  {
    field: 'power.runtimeMin',
    step: 'rooms',
    label: (t) => t.rooms.ups.runtime,
    words: 'ups usv battery batterie akku',
    ...ups,
  },
  {
    field: 'power.connection',
    step: 'rooms',
    label: (t) => t.wizard.backup.power.connection,
    words: 'ups usv usb snmp nut',
    ...ups,
  },
  {
    field: 'security.admins',
    step: 'operations',
    label: (t) => t.wizard.guide.titles.admins,
    words: 'user account login benutzer konto root',
  },
  {
    field: 'security.realm',
    step: 'operations',
    label: (t) => t.wizard.backup.realm,
    words: 'ldap active directory openid sso 2fa login role rights rechte rolle',
    via: 'security.admins',
    on: (c) => c.security.admins.length > 0,
  },
  {
    field: 'security.adminSources',
    step: 'operations',
    label: (t) => t.admin.sources.title,
    words: 'firewall subnet access zugriff netz vpn admin sources network',
  },
  {
    field: 'security.sshKeysOnly',
    step: 'operations',
    label: (t) => t.wizard.backup.sshLabel,
    words: 'ssh key password passwort schlüssel',
  },
  {
    field: 'security.osdEncryption',
    step: 'operations',
    label: (t) => t.wizard.backup.osdEncryptLabel,
    words: 'ceph osd encryption verschlüsselung',
    ...ceph,
  },
  {
    field: 'security.certificate',
    step: 'operations',
    label: (t) => t.wizard.backup.certificate,
    words: 'tls ssl https acme let’s encrypt zertifikat',
  },
  {
    field: 'security.syslogServer',
    step: 'operations',
    label: (t) => t.admin.protect.names.log,
    words: 'log rsyslog siem protokoll',
  },
  {
    field: 'migration.source',
    step: 'cluster',
    label: (t) => t.wizard.backup.migration.source,
    words: 'vmware esxi hyper-v import p2v umzug migrieren',
  },
  {
    field: 'migration.vms',
    step: 'cluster',
    label: (t) => t.wizard.backup.migration.vms,
    words: 'vmware esxi hyper-v umzug',
    ...migration,
  },
  {
    field: 'migration.oldPerYear',
    step: 'cluster',
    label: (t) => t.wizard.backup.migration.oldPerYear,
    words: 'vmware broadcom price cost licence renewal preis kosten lizenz verlängerung',
    ...migration,
  },
  {
    field: 'migration.link',
    step: 'cluster',
    label: (t) => t.wizard.backup.migration.link,
    words: 'vmware hyper-v speed umzug',
    ...migration,
  },
  {
    field: 'backup.features.gpuPassthrough',
    step: 'cluster',
    label: (t) => t.wizard.backup.gpuLabel,
    words: 'gpu pci passthrough iommu vfio nvidia durchreichen',
  },
  {
    field: 'backup.features.nestedVirt',
    step: 'cluster',
    label: (t) => t.wizard.backup.nestedLabel,
    words: 'nested virtualization vm in vm verschachtelt',
  },
  {
    field: 'network.bridge',
    step: 'network',
    label: (t) => t.wizard.network.bridge,
    words: 'vmbr0 vmbr1 bridge name rename umbenennen',
  },
  {
    field: 'network.guestVlans',
    step: 'network',
    label: (t) => t.wizard.guestVlans.title,
    words: 'new add vlan port group portgroup vm network neues vlan netz hinzufügen portgruppe',
    on: (c) => c.network.stack === 'linux',
    via: 'network.stack',
  },
  {
    field: 'network.serverNets',
    step: 'network',
    label: (t) => t.wizard.serverNets.title,
    words:
      'linux vlan vmbr0.30 vmbr1.99 server network replication add servernetz replikation neues netz',
  },
  {
    field: 'network.bridges',
    step: 'network',
    label: (t) => t.wizard.bridges.title,
    words:
      'further bridges weitere bridges vmbr1 vmbr2 wan dmz bridge internal intern firewall router second zweite',
  },
  {
    field: 'backup.features.vlanAwareBridges',
    step: 'network',
    label: (t) => t.wizard.backup.vlanAwareLabel,
    words: 'vlan aware bridge vmbr0',
  },
];

/** Fields the search leaves out on purpose, with the reason. */
export const NOT_SEARCHED: Record<string, string> = {
  'network.have': 'the first question of a plan; the section is found',
  'network.have.asOne': 'a part of the first question',
  'network.have.addresses': 'a part of the first question',
  'network.have.router': 'a part of the first question',
  'network.switch.cables': 'only on a switch without a cable to the others',
  'racks.rooms': 'only once racks are planned; the section is found',
  inventory: 'only for installed servers; the section is found',
  'install.method': 'the section is found',
  'install.keyboard': 'the section is found',
  'install.country': 'the section is found',
  'install.timezone': 'the section is found',
  'install.mailto': 'the section is found',
  'network.addressing.vlans.management.subnet': 'a mark in the table of networks',
  'network.addressing.own': 'only after an import',
  'cluster.compute.nodes': 'with the hardware of all servers',
  'migration.vsan': 'a follow-up question',
  'migration.windows': 'a follow-up question',
  'storage.sanMirror.vendor': 'a follow-up question',
  'storage.sanMirror.witness': 'a follow-up question',
  'windows.basis': 'a follow-up question',
  'rooms.between': 'only with two rooms',
  'rooms.distanceM': 'only with two rooms',
  'rooms.offsite': 'part of the offsite copy',
};

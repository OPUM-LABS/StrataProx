import type { Derived } from '../model/derive.ts';
import { derive } from '../model/derive.ts';
import { nodesWithOwnNicNames } from '../model/nicNames.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp, roleSubnet, type NodeInfo } from './networkRenderer.ts';
import { cephCapacity, describeHosts, describeLayout } from './cephCapacity.ts';
import { SDN_ZONE_LABEL, renderSdnCommands } from './sdnGenerator.ts';
import { switchCabling, switchLetter, uplinksOf } from './switchFailure.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';

/**
 * Implementation checklist generator (PLAN.md §8).
 *
 * Every step has a stable `id` so the user's ticked state survives regeneration. Steps
 * are defined declaratively below; `when` decides whether a step applies to the project.
 * To add a step, append it to the right phase in STEPS.
 */

export const PHASES = [
  { id: 'prep', title: 'Preparation & hardware' },
  { id: 'install', title: 'Proxmox VE installation' },
  { id: 'repos', title: 'Repositories & updates' },
  { id: 'network', title: 'Network configuration' },
  { id: 'cluster', title: 'Cluster formation' },
  { id: 'storage', title: 'Storage' },
  { id: 'ha', title: 'High availability' },
  { id: 'backup', title: 'Backup' },
  { id: 'features', title: 'Optional features' },
  { id: 'validate', title: 'Validation & handover' },
] as const;

export type PhaseId = (typeof PHASES)[number]['id'];

/** PHASES with titles in the given language (ids unchanged). */
export function localizedPhases(locale: Locale = 'en'): { id: PhaseId; title: string }[] {
  const t = MESSAGES[locale].engine.checklist.phases;
  return PHASES.map((p) => ({ id: p.id, title: t[p.id] }));
}

export interface ChecklistStep {
  id: string;
  phase: PhaseId;
  title: string;
  detail: string;
  commands?: string;
}

interface Ctx {
  c: ProjectConfig;
  d: Derived;
  plan: NetworkPlan;
  nodes: NodeInfo[];
  first: NodeInfo;
  pve9: boolean;
  ceph: boolean;
  noSub: boolean;
  locale: Locale;
  t: CT;
  num: (formatted: string) => string;
}

type CT = (typeof MESSAGES)['en']['engine']['checklist'];

interface StepDef {
  id: string;
  phase: PhaseId;
  when?: (x: Ctx) => boolean;
  build: (x: Ctx) => Omit<ChecklistStep, 'id' | 'phase'>;
}

const nodeList = (x: Ctx) =>
  x.nodes.length === 1 ? x.first.hostname : `${x.first.hostname} … ${x.nodes.at(-1)!.hostname}`;

const STEPS: StepDef[] = [
  // ------------------------------------------------------------------ prep
  {
    id: 'prep.firmware',
    phase: 'prep',
    build: ({ t }) => ({
      title: t['prep.firmware'].title,
      detail: t['prep.firmware'].detail,
    }),
  },
  {
    id: 'prep.virtualization',
    phase: 'prep',
    build: (x) => ({
      title: x.t['prep.virtualization'].title(x.c.backup.features.gpuPassthrough),
      detail: x.t['prep.virtualization'].detail,
    }),
  },
  {
    id: 'prep.hba',
    phase: 'prep',
    when: (x) =>
      x.ceph || x.c.storage.primary === 'zfs-replication' || x.c.storage.bootDisk === 'zfs-mirror',
    build: (x) => ({
      title: x.t['prep.hba'].title,
      detail: x.t['prep.hba'].detail(x.ceph),
    }),
  },
  {
    id: 'prep.switches',
    phase: 'prep',
    build: (x) => {
      const t = x.t['prep.switches'];
      const items = [
        x.c.network.switch.vlan8021q && t.vlanTrunks,
        x.c.network.switch.lacp8023ad &&
          x.plan.links.some((l) => l.bondMode === '802.3ad') &&
          t.lacp,
        x.c.network.switch.redundantSwitches && t.mlag,
        x.plan.links.some((l) => l.mtu === 9000) && t.jumbo,
        t.portDescriptions,
      ].filter((i): i is string => typeof i === 'string');
      if (!x.c.network.switch.redundantSwitches) return { title: t.title, detail: t.detail(items) };
      // The cabling rule the topology diagram's failure simulation relies on.
      const cabling = switchCabling(x.c, x.plan);
      return {
        title: t.title,
        detail: `${t.detail(items)} ${t.cablingNote}`,
        commands: uplinksOf(x.plan)
          .flatMap((l) =>
            l.members.map((m, i) =>
              t.cable(m.name, l.kind === 'bond' ? l.name : '', switchLetter(cabling[l.name]![i]!)),
            ),
          )
          .join('\n'),
      };
    },
  },
  {
    id: 'prep.mesh-cabling',
    phase: 'prep',
    when: (x) => x.plan.mesh !== undefined,
    build: (x) => {
      const t = x.t['prep.mesh-cabling'];
      const prefix = x.c.network.addressing.nodeNamePrefix;
      return {
        title: t.title,
        detail: t.detail,
        commands: x.plan
          .mesh!.cabling.map((cab, i) =>
            t.cable(
              i + 1,
              `${prefix}${cab.a.node}:${cab.a.port}`,
              `${prefix}${cab.b.node}:${cab.b.port}`,
            ),
          )
          .join('\n'),
      };
    },
  },
  {
    id: 'prep.dns-ntp',
    phase: 'prep',
    build: (x) => ({
      title: x.t['prep.dns-ntp'].title,
      detail: x.t['prep.dns-ntp'].detail(nodeList(x), x.c.network.addressing.domain, x.ceph),
    }),
  },
  {
    id: 'prep.qdevice-host',
    phase: 'prep',
    when: (x) => x.d.hasQDevice,
    build: ({ t }) => ({
      title: t['prep.qdevice-host'].title,
      detail: t['prep.qdevice-host'].detail,
    }),
  },

  // ------------------------------------------------------------------ install
  {
    id: 'install.iso',
    phase: 'install',
    build: (x) => ({
      title: x.t['install.iso'].title(x.c.meta.pveVersion),
      detail: x.t['install.iso'].detail,
    }),
  },
  {
    id: 'install.nodes',
    phase: 'install',
    build: (x) => ({
      title: x.t['install.nodes'].title(nodeList(x)),
      detail: x.t['install.nodes'].detail(x.c.storage.bootDisk),
      commands: x.nodes
        .map(
          (n) =>
            `# ${n.fqdn.padEnd(24)} ${roleIp(x.plan, 'management', n) ?? '?'}  gw ${x.c.network.addressing.gateway}  dns ${x.c.network.addressing.dnsServer}`,
        )
        .join('\n'),
    }),
  },

  // ------------------------------------------------------------------ repos
  {
    id: 'repos.configure',
    phase: 'repos',
    build: (x) => {
      const t = x.t['repos.configure'];
      return {
        title: x.noSub ? t.titleNoSub : t.titleSub,
        detail: x.noSub ? t.detailNoSub : t.detailSub,
        commands: x.noSub ? noSubRepoCommands(x) : `pvesubscription set <KEY>   ${t.subComment}`,
      };
    },
  },
  {
    id: 'repos.upgrade',
    phase: 'repos',
    build: ({ t }) => ({
      title: t['repos.upgrade'].title,
      detail: t['repos.upgrade'].detail,
      commands: 'apt update && apt full-upgrade\nreboot',
    }),
  },
  {
    id: 'repos.time',
    phase: 'repos',
    build: ({ t }) => ({
      title: t['repos.time'].title,
      detail: t['repos.time'].detail,
      commands: 'chronyc tracking\nchronyc sources',
    }),
  },

  // ------------------------------------------------------------------ network
  {
    id: 'network.pinning',
    phase: 'network',
    build: (x) => {
      const t = x.t['network.pinning'];
      const own = nodesWithOwnNicNames(x.c).map(
        (n) => `${x.c.network.addressing.nodeNamePrefix}${n}`,
      );
      const ownNote = own.length ? t.ownNames(own) : '';
      const auto = x.plan.nics.filter((n) => n.name === n.slot);
      const identify = `ip -br link\nethtool -P <iface>   ${t.macComment}`;
      if (auto.length === 0)
        return {
          title: t.verifyTitle,
          detail: `${t.verifyDetail(x.plan.nics.map((n) => n.name).join(', '))}${ownNote}`,
          commands: identify,
        };
      if (auto.length < x.plan.nics.length)
        return {
          title: t.remainingTitle,
          detail: `${t.remainingDetail(auto.map((n) => n.name).join(', '))}${ownNote}`,
          commands: identify,
        };
      return {
        title: x.pve9 ? t.pinTitle : t.mapTitle,
        detail: x.pve9 ? t.pinDetail : t.mapDetail,
        commands: x.pve9 ? `pve-network-interface-pinning generate\n${t.pinComment}` : identify,
      };
    },
  },
  {
    id: 'network.deploy',
    phase: 'network',
    build: ({ t }) => ({
      title: t['network.deploy'].title,
      detail: t['network.deploy'].detail,
      commands: `cp /etc/network/interfaces /etc/network/interfaces.bak\n${t['network.deploy'].pasteComment}\nifreload -a\nip -br addr`,
    }),
  },
  {
    id: 'network.hosts',
    phase: 'network',
    when: (x) => x.d.isCluster,
    build: ({ t }) => ({
      title: t['network.hosts'].title,
      detail: t['network.hosts'].detail,
    }),
  },
  {
    id: 'network.bonds',
    phase: 'network',
    when: (x) => x.plan.links.some((l) => l.kind === 'bond'),
    build: (x) => ({
      title: x.t['network.bonds'].title,
      detail: x.t['network.bonds'].detail(x.c.network.switch.lacp8023ad),
      commands: x.plan.links
        .filter((l) => l.kind === 'bond')
        .map((l) => `cat /proc/net/bonding/${l.name}`)
        .join('\n'),
    }),
  },
  {
    id: 'network.mtu',
    phase: 'network',
    when: (x) => x.plan.links.some((l) => l.mtu === 9000) || (x.plan.mesh?.mtu ?? 0) === 9000,
    build: (x) => {
      const t = x.t['network.mtu'];
      const role = x.plan.mesh
        ? x.plan.mesh.role
        : x.plan.assignments.find((a) => a.mtu === 9000 && a.hostAddressed)?.role;
      const peer = role && x.nodes[1] ? roleIp(x.plan, role, x.nodes[1]) : null;
      return {
        title: t.title,
        detail: t.detail,
        commands: `ping -M do -s 8972 -c 3 ${peer ?? t.peerPlaceholder}`,
      };
    },
  },
  {
    id: 'network.mesh',
    phase: 'network',
    when: (x) => x.plan.mesh !== undefined && x.plan.mesh.mode.startsWith('frr'),
    build: (x) => {
      const t = x.t['network.mesh'];
      return {
        title: x.pve9 ? t.titleFabric : t.titleFrr,
        detail: x.pve9 ? t.detailFabric : t.detailFrr,
        commands: x.pve9
          ? `ping -c 3 ${roleIp(x.plan, x.plan.mesh!.role, x.nodes[1] ?? x.first)}`
          : `apt install frr\n${t.frrComment}\nsystemctl restart frr\nvtysh -c '${x.plan.mesh!.mode === 'frr-openfabric' ? 'show openfabric topology' : 'show ip ospf neighbor'}'`,
      };
    },
  },

  // ------------------------------------------------------------------ cluster
  {
    id: 'cluster.create',
    phase: 'cluster',
    when: (x) => x.d.isCluster,
    build: (x) => {
      const l0 = roleIp(x.plan, 'corosync0', x.first);
      const l1 = x.plan.assignments.some((a) => a.role === 'corosync1')
        ? roleIp(x.plan, 'corosync1', x.first)
        : null;
      return {
        title: x.t['cluster.create'].title(x.first.hostname),
        detail: x.t['cluster.create'].detail,
        commands: `pvecm create ${x.c.cluster.clusterName}${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}`,
      };
    },
  },
  {
    id: 'cluster.join',
    phase: 'cluster',
    when: (x) => x.d.isCluster,
    build: (x) => {
      const t = x.t['cluster.join'];
      return {
        title: t.title,
        detail: t.detail,
        commands: x.nodes
          .slice(1)
          .map((n) => {
            const l0 = roleIp(x.plan, 'corosync0', n);
            const l1 = x.plan.assignments.some((a) => a.role === 'corosync1')
              ? roleIp(x.plan, 'corosync1', n)
              : null;
            return `pvecm add ${roleIp(x.plan, 'management', x.first)}${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}   ${t.onNode(n.hostname)}`;
          })
          .join('\n'),
      };
    },
  },
  {
    id: 'cluster.verify',
    phase: 'cluster',
    when: (x) => x.d.isCluster,
    build: (x) => ({
      title: x.t['cluster.verify'].title,
      detail: x.t['cluster.verify'].detail(x.d.nodeCount, x.d.hasQDevice),
      commands: 'pvecm status\ncorosync-cfgtool -s',
    }),
  },
  {
    id: 'cluster.qdevice',
    phase: 'cluster',
    when: (x) => x.d.hasQDevice,
    build: (x) => {
      const t = x.t['cluster.qdevice'];
      return {
        title: t.title,
        detail: t.detail,
        commands: `${t.onWitness}\napt install corosync-qnetd\n${t.onEveryNode}\napt install corosync-qdevice\n${t.onceOnOneNode}\npvecm qdevice setup ${x.c.cluster.qdeviceAddress || '<QDEVICE-IP>'}\npvecm status   ${t.statusComment}`,
      };
    },
  },
  {
    id: 'cluster.migration-net',
    phase: 'cluster',
    when: (x) =>
      x.d.isCluster && roleSubnet(x.plan, 'migration') !== roleSubnet(x.plan, 'management'),
    build: (x) => ({
      title: x.t['cluster.migration-net'].title,
      detail: x.t['cluster.migration-net'].detail(x.c.storage.primary === 'zfs-replication'),
      commands: `migration: secure,network=${roleSubnet(x.plan, 'migration')}`,
    }),
  },

  // ------------------------------------------------------------------ storage
  {
    id: 'storage.ceph-install',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => ({
      title: x.t['storage.ceph-install'].title,
      detail: x.t['storage.ceph-install'].detail,
      commands: `pveceph install --repository ${x.noSub ? 'no-subscription' : 'enterprise'}   ${x.t['storage.ceph-install'].onEveryNode}`,
    }),
  },
  {
    id: 'storage.ceph-init',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => {
      const t = x.t['storage.ceph-init'];
      const pub = roleSubnet(x.plan, 'cephPublic');
      const cl = x.plan.assignments.some((a) => a.role === 'cephCluster')
        ? roleSubnet(x.plan, 'cephCluster')
        : null;
      const monHosts = x.nodes
        .slice(0, 3)
        .map((n) => n.hostname)
        .join(', ');
      return {
        title: t.title,
        detail: t.detail(Math.min(3, x.d.nodeCount) === 3),
        commands: `pveceph init --network ${pub}${cl && cl !== pub ? ` --cluster-network ${cl}` : ''}\npveceph mon create   ${t.monComment(monHosts)}\npveceph mgr create   ${t.mgrComment}`,
      };
    },
  },
  {
    id: 'storage.ceph-osd',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => {
      const t = x.t['storage.ceph-osd'];
      const ceph = x.c.storage.ceph;
      const cap = cephCapacity(x.c);
      const perNode = cap.uniform
        ? t.repeatComment(ceph.osdsPerNode)
        : cap.hosts
            .map((h) =>
              t.hostComment(h.hostname, h.osdsPerNode, x.num(describeLayout(h, x.locale))),
            )
            .join('\n');
      return {
        title: t.title,
        detail: cap.uniform
          ? t.detailUniform(ceph.osdsPerNode, ceph.replicas)
          : t.detailMixed(x.num(describeHosts(cap, x.locale)), ceph.replicas),
        commands: `ceph-volume lvm zap /dev/<disk> --destroy   ${t.zapComment}\npveceph osd create /dev/<disk>\n${perNode}\npveceph pool create vm-pool --size ${ceph.replicas} --min_size 2 --add_storages\nceph -s   ${t.healthComment}\nceph df   ${t.dfComment}`,
      };
    },
  },
  {
    id: 'storage.zfs-pools',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'zfs-replication',
    build: (x) => ({
      title: x.t['storage.zfs-pools'].title,
      detail: x.t['storage.zfs-pools'].detail(x.d.isCluster),
    }),
  },
  {
    id: 'storage.zfs-replication',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'zfs-replication' && x.d.isCluster,
    build: (x) => ({
      title: x.t['storage.zfs-replication'].title,
      detail: x.t['storage.zfs-replication'].detail,
      commands: `pvesr create-local-job 100-0 ${x.nodes[1]?.hostname ?? 'pve2'} --schedule "*/15"\npvesr status`,
    }),
  },
  {
    id: 'storage.iscsi',
    phase: 'storage',
    when: (x) =>
      x.c.storage.primary === 'shared-block' && x.c.storage.sharedBlockProtocol === 'iscsi',
    build: ({ t }) => ({
      title: t['storage.iscsi'].title,
      detail: t['storage.iscsi'].detail,
      commands:
        'pvesm add iscsi san-iscsi --portal <PORTAL-IP> --target <IQN> --content none\niscsiadm -m session',
    }),
  },
  {
    id: 'storage.fc',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block' && x.c.storage.sharedBlockProtocol === 'fc',
    build: ({ t }) => ({
      title: t['storage.fc'].title,
      detail: t['storage.fc'].detail,
      commands: `cat /sys/class/fc_host/host*/port_name   ${t['storage.fc'].wwpnComment}`,
    }),
  },
  {
    id: 'storage.multipath',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block',
    build: (x) => ({
      title: x.t['storage.multipath'].title,
      detail: x.t['storage.multipath'].detail(x.c.storage.multipathPaths),
      commands: `apt install multipath-tools\n/lib/udev/scsi_id -g -u -d /dev/sdX   ${x.t['storage.multipath'].wwidComment}\nmultipath -a <WWID>\nsystemctl restart multipathd\nmultipath -ll`,
    }),
  },
  {
    id: 'storage.shared-lvm',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block',
    build: ({ t }) => ({
      title: t['storage.shared-lvm'].title,
      detail: t['storage.shared-lvm'].detail,
      commands:
        'pvcreate /dev/mapper/<mpath>\nvgcreate vg-san /dev/mapper/<mpath>\npvesm add lvm san-lvm --vgname vg-san --shared 1 --content images,rootdir',
    }),
  },
  {
    id: 'storage.nas',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-file',
    build: (x) => ({
      title: x.t['storage.nas'].title(
        x.c.storage.sharedFileProtocol === 'nfs' ? 'NFS' : 'SMB/CIFS',
      ),
      detail: x.t['storage.nas'].detail,
      commands:
        x.c.storage.sharedFileProtocol === 'nfs'
          ? 'pvesm add nfs nas-vm --server <NAS-IP> --export /export/pve --content images,rootdir'
          : 'pvesm add cifs nas-vm --server <NAS-IP> --share pve --username <user> --password --content images,rootdir',
    }),
  },

  // ------------------------------------------------------------------ ha
  {
    id: 'ha.policy',
    phase: 'ha',
    when: (x) => x.c.cluster.haRequired && x.d.isCluster,
    build: ({ t }) => ({
      title: t['ha.policy'].title,
      detail: t['ha.policy'].detail,
      commands: '# /etc/pve/datacenter.cfg\nha: shutdown_policy=migrate',
    }),
  },
  {
    id: 'ha.resources',
    phase: 'ha',
    when: (x) => x.c.cluster.haRequired && x.d.isCluster,
    build: (x) => {
      const t = x.t['ha.resources'];
      return {
        title: x.pve9 ? t.titleRules : t.titleGroups,
        detail: x.pve9 ? t.detailRules : t.detailGroups,
        commands: x.pve9
          ? 'ha-manager add vm:100 --state started\nha-manager status'
          : `ha-manager groupadd prefer-${x.first.hostname} --nodes "${x.nodes.map((n, i) => `${n.hostname}:${x.nodes.length - i}`).join(',')}"\nha-manager add vm:100 --state started --group prefer-${x.first.hostname}\nha-manager status`,
      };
    },
  },

  // ------------------------------------------------------------------ backup
  {
    id: 'backup.pbs-install',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: (x) => {
      const t = x.t['backup.pbs-install'];
      const where = x.c.backup.pbsPlacement;
      return {
        title: t.title(
          where === 'vm'
            ? t.placement.vm
            : where === 'remote'
              ? t.placement.remote
              : t.placement.dedicated,
        ),
        detail: t.detail,
        commands: 'proxmox-backup-manager datastore create store1 /mnt/datastore/store1',
      };
    },
  },
  {
    id: 'backup.pbs-connect',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: ({ t }) => ({
      title: t['backup.pbs-connect'].title,
      detail: t['backup.pbs-connect'].detail,
      commands: `pvesm add pbs pbs1 --server <PBS-IP> --datastore store1 --username backup@pbs --password --fingerprint <PBS-FINGERPRINT>\n${t['backup.pbs-connect'].jobComment}`,
    }),
  },
  {
    id: 'backup.pbs-maintenance',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: ({ t }) => ({
      title: t['backup.pbs-maintenance'].title,
      detail: t['backup.pbs-maintenance'].detail,
    }),
  },
  {
    id: 'backup.offsite',
    phase: 'backup',
    when: (x) => x.c.backup.offsiteCopy,
    build: (x) => ({
      title: x.t['backup.offsite'].title,
      detail: x.d.usesPbs ? x.t['backup.offsite'].detailPbs : x.t['backup.offsite'].detailVeeam,
    }),
  },
  {
    id: 'backup.veeam',
    phase: 'backup',
    when: (x) => x.d.usesVeeam,
    build: ({ t }) => ({
      title: t['backup.veeam'].title,
      detail: t['backup.veeam'].detail,
    }),
  },

  // ------------------------------------------------------------------ features
  {
    id: 'features.iommu',
    phase: 'features',
    when: (x) => x.c.backup.features.gpuPassthrough,
    build: ({ t }) => ({
      title: t['features.iommu'].title,
      detail: t['features.iommu'].detail,
      commands:
        'dmesg | grep -e DMAR -e IOMMU\nprintf "vfio\\nvfio_iommu_type1\\nvfio_pci\\n" >> /etc/modules\nupdate-initramfs -u -k all\nreboot',
    }),
  },
  {
    id: 'features.nested',
    phase: 'features',
    when: (x) => x.c.backup.features.nestedVirt,
    build: ({ t }) => ({
      title: t['features.nested'].title,
      detail: t['features.nested'].detail,
      commands: `cat /sys/module/kvm_intel/parameters/nested   ${t['features.nested'].checkComment}\nqm set <VMID> --cpu host`,
    }),
  },
  {
    id: 'features.sdn',
    phase: 'features',
    when: (x) => x.c.network.stack === 'sdn',
    build: (x) => {
      const sdn = x.c.network.sdn;
      return {
        title: x.t['features.sdn'].title,
        detail: x.t['features.sdn'].detail(
          SDN_ZONE_LABEL[sdn.zoneType],
          sdn.zoneId,
          sdn.vnets.length,
        ),
        commands: renderSdnCommands(x.c, x.plan, x.locale) ?? undefined,
      };
    },
  },

  // ------------------------------------------------------------------ validate
  {
    id: 'validate.link-failure',
    phase: 'validate',
    when: (x) => x.d.isCluster,
    build: ({ t }) => ({
      title: t['validate.link-failure'].title,
      detail: t['validate.link-failure'].detail,
      commands: 'corosync-cfgtool -s\npvecm status',
    }),
  },
  {
    id: 'validate.node-failure',
    phase: 'validate',
    when: (x) => x.c.cluster.haRequired && x.d.isCluster,
    build: (x) => ({
      title: x.t['validate.node-failure'].title,
      detail: x.t['validate.node-failure'].detail(x.ceph),
      commands: x.ceph ? 'ha-manager status\nceph -s' : 'ha-manager status',
    }),
  },
  {
    id: 'validate.restore',
    phase: 'validate',
    when: (x) => x.d.hasBackup,
    build: ({ t }) => ({
      title: t['validate.restore'].title,
      detail: t['validate.restore'].detail,
    }),
  },
  {
    id: 'validate.document',
    phase: 'validate',
    build: ({ t }) => ({
      title: t['validate.document'].title,
      detail: t['validate.document'].detail,
    }),
  },
];

function noSubRepoCommands(x: Ctx): string {
  if (x.pve9) {
    const lines = [
      '# /etc/apt/sources.list.d/proxmox.sources',
      'Types: deb',
      'URIs: http://download.proxmox.com/debian/pve',
      'Suites: trixie',
      'Components: pve-no-subscription',
      'Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg',
      '',
      x.t['repos.configure'].disableEnterprise,
      '# /etc/apt/sources.list.d/pve-enterprise.sources',
    ];
    if (x.ceph) {
      lines.push(
        '',
        '# /etc/apt/sources.list.d/ceph.sources',
        'Types: deb',
        'URIs: http://download.proxmox.com/debian/ceph-squid',
        'Suites: trixie',
        'Components: no-subscription',
        'Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg',
      );
    }
    return lines.join('\n');
  }
  const lines = [
    "sed -i 's/^deb/# deb/' /etc/apt/sources.list.d/pve-enterprise.list",
    'echo "deb http://download.proxmox.com/debian/pve bookworm pve-no-subscription" > /etc/apt/sources.list.d/pve-no-subscription.list',
  ];
  if (x.ceph)
    lines.push(
      'echo "deb http://download.proxmox.com/debian/ceph-squid bookworm no-subscription" > /etc/apt/sources.list.d/ceph.list',
    );
  return lines.join('\n');
}

export function generateChecklist(
  config: ProjectConfig,
  plan: NetworkPlan = planNetwork(config),
  locale: Locale = 'en',
): ChecklistStep[] {
  const nodes = allNodes(config);
  const x: Ctx = {
    c: config,
    d: derive(config),
    plan,
    nodes,
    first: nodes[0]!,
    pve9: config.meta.pveVersion === 9,
    ceph: config.storage.primary === 'ceph',
    noSub: config.backup.repository === 'no-subscription',
    locale,
    t: MESSAGES[locale].engine.checklist,
    num: MESSAGES[locale].common.num,
  };
  const order = PHASES.map((p) => p.id);
  return STEPS.filter((s) => !s.when || s.when(x))
    .map((s) => ({ id: s.id, phase: s.phase, ...s.build(x) }))
    .sort((a, b) => order.indexOf(a.phase) - order.indexOf(b.phase));
}

/** Progress over the steps that currently apply (stale ticks from removed steps are ignored). */
export function checklistProgress(steps: ChecklistStep[], state: Record<string, boolean>) {
  const done = steps.filter((s) => state[s.id]).length;
  return {
    done,
    total: steps.length,
    percent: steps.length ? Math.round((done / steps.length) * 100) : 0,
  };
}

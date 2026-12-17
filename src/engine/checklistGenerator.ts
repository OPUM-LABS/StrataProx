import type { Derived } from '../model/derive.ts';
import { derive } from '../model/derive.ts';
import { nodesWithOwnNicNames } from '../model/nicNames.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp, roleSubnet, type NodeInfo } from './networkRenderer.ts';
import { cephCapacity, describeHosts, describeLayout } from './cephCapacity.ts';
import { SDN_ZONE_LABEL, renderSdnCommands } from './sdnGenerator.ts';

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
}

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
    build: () => ({
      title: 'Update BIOS/UEFI, BMC and NIC/HBA firmware',
      detail:
        'Bring every node to the same, current firmware level before installing. Configure the BMC/IPMI on a separate management network for out-of-band access.',
    }),
  },
  {
    id: 'prep.virtualization',
    phase: 'prep',
    build: (x) => ({
      title: `Enable CPU virtualization (VT-x/AMD-V)${x.c.backup.features.gpuPassthrough ? ' and IOMMU (VT-d/AMD-Vi)' : ''} in the BIOS`,
      detail:
        'Required for KVM. Also disable unneeded power-saving C-states if you see latency issues, and make sure all nodes use identical CPU settings.',
    }),
  },
  {
    id: 'prep.hba',
    phase: 'prep',
    when: (x) =>
      x.ceph || x.c.storage.primary === 'zfs-replication' || x.c.storage.bootDisk === 'zfs-mirror',
    build: (x) => ({
      title: 'Put disk controllers in HBA / IT mode',
      detail: `${x.ceph ? 'Ceph' : 'ZFS'} needs direct access to the disks — no hardware RAID volumes. Prefer enterprise SSDs/NVMe with power-loss protection${x.ceph ? ' for OSDs' : ''}.`,
    }),
  },
  {
    id: 'prep.switches',
    phase: 'prep',
    build: (x) => {
      const items = [
        x.c.network.switch.vlan8021q && 'VLAN trunks with the VLANs from the network matrix',
        x.c.network.switch.lacp8023ad &&
          x.plan.links.some((l) => l.bondMode === '802.3ad') &&
          'LACP port-channels (802.3ad) for each bond',
        x.c.network.switch.redundantSwitches && 'MLAG/MC-LAG or stacking across both switches',
        x.plan.links.some((l) => l.mtu === 9000) && 'MTU 9000 (jumbo frames) on all storage ports',
        'port descriptions with node and NIC names',
      ].filter(Boolean);
      return {
        title: 'Configure switch ports',
        detail: `Prepare: ${items.join('; ')}.`,
      };
    },
  },
  {
    id: 'prep.mesh-cabling',
    phase: 'prep',
    when: (x) => x.plan.mesh !== undefined,
    build: (x) => ({
      title: 'Cable the full mesh',
      detail: 'Connect the mesh ports directly (DAC/fibre), no switch in between:',
      commands: x.plan
        .mesh!.cabling.map(
          (cab, i) =>
            `# cable ${i + 1}: ${x.c.network.addressing.nodeNamePrefix}${cab.a.node}:${cab.a.port}  ⇄  ${x.c.network.addressing.nodeNamePrefix}${cab.b.node}:${cab.b.port}`,
        )
        .join('\n'),
    }),
  },
  {
    id: 'prep.dns-ntp',
    phase: 'prep',
    build: (x) => ({
      title: 'Reserve IPs, create DNS records, provide NTP',
      detail: `Create A/PTR records for ${nodeList(x)} in ${x.c.network.addressing.domain} and make sure an NTP source is reachable — Corosync${x.ceph ? ' and Ceph need' : ' needs'} accurate time.`,
    }),
  },
  {
    id: 'prep.qdevice-host',
    phase: 'prep',
    when: (x) => x.d.hasQDevice,
    build: () => ({
      title: 'Prepare the QDevice host',
      detail:
        'A small Debian-based machine outside the cluster (not a VM on it), reachable from all nodes on TCP 5403, with SSH root login allowed temporarily for the setup.',
    }),
  },

  // ------------------------------------------------------------------ install
  {
    id: 'install.iso',
    phase: 'install',
    build: (x) => ({
      title: `Download and verify the Proxmox VE ${x.c.meta.pveVersion} ISO`,
      detail:
        'Get the ISO from proxmox.com, verify its SHA256 checksum and write it to a USB stick (e.g. with `dd` or Etcher — not in ISO mode with Rufus).',
    }),
  },
  {
    id: 'install.nodes',
    phase: 'install',
    build: (x) => ({
      title: `Install Proxmox VE on ${nodeList(x)}`,
      detail: `Target disk: ${x.c.storage.bootDisk === 'zfs-mirror' ? 'Options → ZFS (RAID1) across both boot disks' : 'single disk (ext4 or ZFS RAID0)'}. Use the FQDN and management IP of each node; the installer creates a simple vmbr0 that the generated network config replaces later.`,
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
    build: (x) => ({
      title: x.noSub
        ? 'Switch to the no-subscription repository'
        : 'Activate the subscription (enterprise repository)',
      detail: x.noSub
        ? 'Disable the enterprise repository and enable pve-no-subscription (GUI: Node → Updates → Repositories). Repeat on every node.'
        : 'Upload the subscription key on every node (GUI: Node → Subscription); the enterprise repository is enabled by default.',
      commands: x.noSub
        ? noSubRepoCommands(x)
        : 'pvesubscription set <KEY>   # on every node, its own key',
    }),
  },
  {
    id: 'repos.upgrade',
    phase: 'repos',
    build: () => ({
      title: 'Install all updates and reboot',
      detail:
        'Use full-upgrade (never plain `apt upgrade`) so dependencies change correctly. Reboot into the new kernel.',
      commands: 'apt update && apt full-upgrade\nreboot',
    }),
  },
  {
    id: 'repos.time',
    phase: 'repos',
    build: () => ({
      title: 'Verify time synchronization',
      detail:
        'Proxmox VE uses chrony. All nodes should show a synchronized source with small offset.',
      commands: 'chronyc tracking\nchronyc sources',
    }),
  },

  // ------------------------------------------------------------------ network
  {
    id: 'network.pinning',
    phase: 'network',
    build: (x) => {
      const own = nodesWithOwnNicNames(x.c).map(
        (n) => `${x.c.network.addressing.nodeNamePrefix}${n}`,
      );
      const ownNote = own.length
        ? ` ${own.join(', ')} ${own.length === 1 ? 'uses' : 'use'} ${own.length === 1 ? 'its' : 'their'} own names (see each node's config).`
        : '';
      const auto = x.plan.nics.filter((n) => n.name === n.slot);
      const identify = 'ip -br link\nethtool -P <iface>   # permanent MAC, to label ports';
      if (auto.length === 0)
        return {
          title: 'Verify NIC names',
          detail: `The generated config uses the interface names you entered (${x.plan.nics.map((n) => n.name).join(', ')}). Check that every node has exactly these names and that each is cabled as planned.${ownNote}`,
          commands: identify,
        };
      if (auto.length < x.plan.nics.length)
        return {
          title: 'Map the remaining NIC names',
          detail: `Some NICs have no name yet. Identify the ports and replace ${auto.map((n) => n.name).join(', ')} in the generated config (or enter the names in the Networking step).${ownNote}`,
          commands: identify,
        };
      return {
        title: x.pve9 ? 'Pin NIC names' : 'Map NIC names',
        detail: x.pve9
          ? 'Pin stable interface names so they match the generated config (nic0 … nicN, ordered slowest to fastest — check the mapping before rebooting). Alternatively enter the real names in the Networking step.'
          : 'Identify each port (`ip -br link`, `ethtool <if>`) and replace nic0 … nicN in the generated config with the real names — or enter them in the Networking step.',
        commands: x.pve9
          ? 'pve-network-interface-pinning generate\n# review /etc/systemd/network/*.link, then reboot'
          : identify,
      };
    },
  },
  {
    id: 'network.deploy',
    phase: 'network',
    build: () => ({
      title: 'Deploy /etc/network/interfaces on every node',
      detail:
        'Copy each node’s file from the Config preview tab. Apply from the console or BMC, not over an SSH session on the interface being changed.',
      commands:
        'cp /etc/network/interfaces /etc/network/interfaces.bak\n# paste the generated file\nifreload -a\nip -br addr',
    }),
  },
  {
    id: 'network.hosts',
    phase: 'network',
    when: (x) => x.d.isCluster,
    build: () => ({
      title: 'Add all nodes to /etc/hosts',
      detail:
        'Copy the generated /etc/hosts block to every node so names resolve even when DNS is down.',
    }),
  },
  {
    id: 'network.bonds',
    phase: 'network',
    when: (x) => x.plan.links.some((l) => l.kind === 'bond'),
    build: (x) => ({
      title: 'Verify bonds',
      detail: `Every member should be up${x.c.network.switch.lacp8023ad ? ' and LACP partners must be negotiated (same aggregator ID)' : ''}.`,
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
      const role = x.plan.mesh
        ? x.plan.mesh.role
        : x.plan.assignments.find((a) => a.mtu === 9000 && a.hostAddressed)?.role;
      const peer = role && x.nodes[1] ? roleIp(x.plan, role, x.nodes[1]) : null;
      return {
        title: 'Test jumbo frames end to end',
        detail:
          'A failing large ping with working small pings means an MTU mismatch somewhere on the path.',
        commands: `ping -M do -s 8972 -c 3 ${peer ?? '<peer storage IP>'}`,
      };
    },
  },
  {
    id: 'network.mesh',
    phase: 'network',
    when: (x) => x.plan.mesh !== undefined && x.plan.mesh.mode.startsWith('frr'),
    build: (x) => ({
      title: x.pve9 ? 'Create the mesh as an SDN Fabric' : 'Install and configure FRR for the mesh',
      detail: x.pve9
        ? 'Datacenter → SDN → Fabrics: add the fabric and all nodes as shown in the Config preview, then Apply. Verify that every node reaches the others’ router IPs.'
        : 'Install FRR, enable the routing daemon, deploy each node’s frr.conf and restart FRR.',
      commands: x.pve9
        ? `ping -c 3 ${roleIp(x.plan, x.plan.mesh!.role, x.nodes[1] ?? x.first)}`
        : `apt install frr\n# enable the daemon in /etc/frr/daemons, deploy frr.conf\nsystemctl restart frr\nvtysh -c '${x.plan.mesh!.mode === 'frr-openfabric' ? 'show openfabric topology' : 'show ip ospf neighbor'}'`,
    }),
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
        title: `Create the cluster on ${x.first.hostname}`,
        detail:
          'Create it before any guests exist on the joining nodes — a node with guests cannot join.',
        commands: `pvecm create ${x.c.cluster.clusterName}${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}`,
      };
    },
  },
  {
    id: 'cluster.join',
    phase: 'cluster',
    when: (x) => x.d.isCluster,
    build: (x) => ({
      title: 'Join the remaining nodes',
      detail: 'Run on each joining node, one at a time; wait until each join finishes.',
      commands: x.nodes
        .slice(1)
        .map((n) => {
          const l0 = roleIp(x.plan, 'corosync0', n);
          const l1 = x.plan.assignments.some((a) => a.role === 'corosync1')
            ? roleIp(x.plan, 'corosync1', n)
            : null;
          return `pvecm add ${roleIp(x.plan, 'management', x.first)}${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}   # on ${n.hostname}`;
        })
        .join('\n'),
    }),
  },
  {
    id: 'cluster.verify',
    phase: 'cluster',
    when: (x) => x.d.isCluster,
    build: (x) => ({
      title: 'Verify quorum and Corosync links',
      detail: `Expect ${x.d.nodeCount} nodes${x.d.hasQDevice ? ' (+ QDevice after the next step)' : ''}, "Quorate: Yes", and every knet link connected.`,
      commands: 'pvecm status\ncorosync-cfgtool -s',
    }),
  },
  {
    id: 'cluster.qdevice',
    phase: 'cluster',
    when: (x) => x.d.hasQDevice,
    build: (x) => ({
      title: 'Add the QDevice',
      detail:
        'Install corosync-qnetd on the witness and corosync-qdevice on every node, then run the setup once from any node. The QDevice guide tab has the full walkthrough incl. SSH, firewall and failover tests.',
      commands: `# on the witness host\napt install corosync-qnetd\n# on every cluster node\napt install corosync-qdevice\n# once, on one node\npvecm qdevice setup ${x.c.cluster.qdeviceAddress || '<QDEVICE-IP>'}\npvecm status   # Qdevice listed, expected votes +1`,
    }),
  },
  {
    id: 'cluster.migration-net',
    phase: 'cluster',
    when: (x) =>
      x.d.isCluster && roleSubnet(x.plan, 'migration') !== roleSubnet(x.plan, 'management'),
    build: (x) => ({
      title: 'Set the migration network',
      detail: `Datacenter → Options → Migration Settings, or in /etc/pve/datacenter.cfg.${x.c.storage.primary === 'zfs-replication' ? ' Storage replication uses this network too.' : ''}`,
      commands: `migration: secure,network=${roleSubnet(x.plan, 'migration')}`,
    }),
  },

  // ------------------------------------------------------------------ storage
  {
    id: 'storage.ceph-install',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => ({
      title: 'Install Ceph on all nodes',
      detail:
        'Or use the GUI wizard (Node → Ceph). Use the same repository type as for Proxmox VE.',
      commands: `pveceph install --repository ${x.noSub ? 'no-subscription' : 'enterprise'}   # on every node`,
    }),
  },
  {
    id: 'storage.ceph-init',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => {
      const pub = roleSubnet(x.plan, 'cephPublic');
      const cl = x.plan.assignments.some((a) => a.role === 'cephCluster')
        ? roleSubnet(x.plan, 'cephCluster')
        : null;
      return {
        title: 'Initialise Ceph, create monitors and managers',
        detail: `Run init once. Create ${Math.min(3, x.d.nodeCount) === 3 ? 'three monitors (on three different nodes)' : 'a monitor on each node'} and at least two managers.`,
        commands: `pveceph init --network ${pub}${cl && cl !== pub ? ` --cluster-network ${cl}` : ''}\npveceph mon create   # on ${x.nodes
          .slice(0, 3)
          .map((n) => n.hostname)
          .join(', ')}\npveceph mgr create   # on at least two nodes`,
      };
    },
  },
  {
    id: 'storage.ceph-osd',
    phase: 'storage',
    when: (x) => x.ceph,
    build: (x) => {
      const ceph = x.c.storage.ceph;
      const cap = cephCapacity(x.c);
      const disks = (k: number) => `${k} disk${k === 1 ? '' : 's'}`;
      const perNode = cap.uniform
        ? `#   repeat for each of the ${disks(ceph.osdsPerNode)} on every node`
        : cap.hosts
            .map((h) => `#   ${h.hostname}: ${disks(h.osdsPerNode)} (${describeLayout(h)})`)
            .join('\n');
      return {
        title: 'Create OSDs and the VM pool',
        detail: `${
          cap.uniform
            ? `${ceph.osdsPerNode} OSD${ceph.osdsPerNode === 1 ? '' : 's'} per node, one per data disk, same layout on every node.`
            : `One OSD per data disk: ${describeHosts(cap)}.`
        } Pool size=${ceph.replicas}/min_size=2 with the "host" failure domain; let the PG autoscaler manage placement groups.`,
        commands: `ceph-volume lvm zap /dev/<disk> --destroy   # only if the disk was used before\npveceph osd create /dev/<disk>\n${perNode}\npveceph pool create vm-pool --size ${ceph.replicas} --min_size 2 --add_storages\nceph -s   # expect HEALTH_OK\nceph df   # check raw and usable capacity`,
      };
    },
  },
  {
    id: 'storage.zfs-pools',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'zfs-replication',
    build: (x) => ({
      title: 'Create identical ZFS pools on every node',
      detail: `Node → Disks → ZFS → Create (mirror or RAIDZ as needed). The pool and storage name must be identical on all nodes${x.d.isCluster ? ' for replication to work' : ''}; add the storage once at datacenter level.`,
    }),
  },
  {
    id: 'storage.zfs-replication',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'zfs-replication' && x.d.isCluster,
    build: (x) => ({
      title: 'Create replication jobs',
      detail: `For each guest, replicate to every node HA may move it to. Choose the schedule from your acceptable data-loss window (minimum every minute).`,
      commands: `pvesr create-local-job 100-0 ${x.nodes[1]?.hostname ?? 'pve2'} --schedule "*/15"\npvesr status`,
    }),
  },
  {
    id: 'storage.iscsi',
    phase: 'storage',
    when: (x) =>
      x.c.storage.primary === 'shared-block' && x.c.storage.sharedBlockProtocol === 'iscsi',
    build: () => ({
      title: 'Connect the iSCSI targets',
      detail: 'Log in to the target on every node through each storage path.',
      commands:
        'pvesm add iscsi san-iscsi --portal <PORTAL-IP> --target <IQN> --content none\niscsiadm -m session',
    }),
  },
  {
    id: 'storage.fc',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block' && x.c.storage.sharedBlockProtocol === 'fc',
    build: () => ({
      title: 'Zone the FC fabric and present the LUNs',
      detail:
        'Zone each node’s HBA WWPNs to the array on both fabrics and map the LUNs to all nodes.',
      commands: 'cat /sys/class/fc_host/host*/port_name   # WWPNs for zoning',
    }),
  },
  {
    id: 'storage.multipath',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block',
    build: (x) => ({
      title: 'Configure multipath',
      detail: `Install multipath-tools, add the LUN WWIDs and verify ${x.c.storage.multipathPaths} active paths per LUN.`,
      commands:
        'apt install multipath-tools\n/lib/udev/scsi_id -g -u -d /dev/sdX   # WWID\nmultipath -a <WWID>\nsystemctl restart multipathd\nmultipath -ll',
    }),
  },
  {
    id: 'storage.shared-lvm',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-block',
    build: () => ({
      title: 'Create shared LVM on the multipath device',
      detail: 'On ONE node only, then add the storage as shared. Thick LVM — not LVM-thin.',
      commands:
        'pvcreate /dev/mapper/<mpath>\nvgcreate vg-san /dev/mapper/<mpath>\npvesm add lvm san-lvm --vgname vg-san --shared 1 --content images,rootdir',
    }),
  },
  {
    id: 'storage.nas',
    phase: 'storage',
    when: (x) => x.c.storage.primary === 'shared-file',
    build: (x) => ({
      title: `Add the ${x.c.storage.sharedFileProtocol === 'nfs' ? 'NFS' : 'SMB/CIFS'} storage`,
      detail: 'Add once at datacenter level; it is mounted on every node automatically.',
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
    build: () => ({
      title: 'Set the HA shutdown policy',
      detail:
        'With "migrate", HA guests are live-migrated away when a node is shut down or rebooted for maintenance.',
      commands: '# /etc/pve/datacenter.cfg\nha: shutdown_policy=migrate',
    }),
  },
  {
    id: 'ha.resources',
    phase: 'ha',
    when: (x) => x.c.cluster.haRequired && x.d.isCluster,
    build: (x) => ({
      title: x.pve9 ? 'Add HA resources and node affinity rules' : 'Add HA groups and resources',
      detail: x.pve9
        ? 'Proxmox VE 9 replaces HA groups with HA rules: define node/resource affinity under Datacenter → HA → Affinity Rules, then add guests as HA resources.'
        : 'Create HA groups for node preferences, then add guests as HA resources.',
      commands: x.pve9
        ? 'ha-manager add vm:100 --state started\nha-manager status'
        : `ha-manager groupadd prefer-${x.first.hostname} --nodes "${x.nodes.map((n, i) => `${n.hostname}:${x.nodes.length - i}`).join(',')}"\nha-manager add vm:100 --state started --group prefer-${x.first.hostname}\nha-manager status`,
    }),
  },

  // ------------------------------------------------------------------ backup
  {
    id: 'backup.pbs-install',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: (x) => ({
      title: `Install Proxmox Backup Server (${x.c.backup.pbsPlacement === 'vm' ? 'VM' : x.c.backup.pbsPlacement === 'remote' ? 'remote site' : 'dedicated host'})`,
      detail:
        'Install from the PBS ISO, configure its repositories like PVE, and create a datastore on fast, preferably SSD-backed storage.',
      commands: 'proxmox-backup-manager datastore create store1 /mnt/datastore/store1',
    }),
  },
  {
    id: 'backup.pbs-connect',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: () => ({
      title: 'Add PBS to the cluster and create backup jobs',
      detail:
        'Use a dedicated PBS user/API token with the DatastoreBackup role. Consider client-side encryption — keep the key in a safe place outside the cluster.',
      commands:
        'pvesm add pbs pbs1 --server <PBS-IP> --datastore store1 --username backup@pbs --password --fingerprint <PBS-FINGERPRINT>\n# Datacenter → Backup → Add: schedule, mode "snapshot", all/selected guests',
    }),
  },
  {
    id: 'backup.pbs-maintenance',
    phase: 'backup',
    when: (x) => x.d.usesPbs,
    build: () => ({
      title: 'Configure prune, garbage collection and verify jobs on PBS',
      detail:
        'Retention via prune jobs, regular GC to free space, and periodic verify jobs to detect bit rot.',
    }),
  },
  {
    id: 'backup.offsite',
    phase: 'backup',
    when: (x) => x.c.backup.offsiteCopy,
    build: (x) => ({
      title: 'Set up the offsite copy',
      detail: x.d.usesPbs
        ? 'On the offsite PBS, add the primary PBS as a remote and create a sync job (pull).'
        : 'Create a Veeam backup copy job to the offsite repository.',
    }),
  },
  {
    id: 'backup.veeam',
    phase: 'backup',
    when: (x) => x.d.usesVeeam,
    build: () => ({
      title: 'Connect Veeam Backup & Replication',
      detail:
        'Install the Proxmox VE plug-in on the Veeam server (B&R 12.2+), add the cluster, deploy a worker VM on each node and create backup jobs.',
    }),
  },

  // ------------------------------------------------------------------ features
  {
    id: 'features.iommu',
    phase: 'features',
    when: (x) => x.c.backup.features.gpuPassthrough,
    build: () => ({
      title: 'Enable IOMMU and vfio for PCIe passthrough',
      detail:
        'On kernels ≥ 6.8 Intel IOMMU is enabled by default; older setups need intel_iommu=on. Check that the GPU sits in its own IOMMU group, then create a PCI resource mapping (Datacenter → Resource Mappings) for HA/migration-aware assignment.',
      commands:
        'dmesg | grep -e DMAR -e IOMMU\nprintf "vfio\\nvfio_iommu_type1\\nvfio_pci\\n" >> /etc/modules\nupdate-initramfs -u -k all\nreboot',
    }),
  },
  {
    id: 'features.nested',
    phase: 'features',
    when: (x) => x.c.backup.features.nestedVirt,
    build: () => ({
      title: 'Enable nested virtualization',
      detail: 'Usually already on. Give nested-hypervisor guests CPU type "host".',
      commands:
        'cat /sys/module/kvm_intel/parameters/nested   # or kvm_amd — expect Y/1\nqm set <VMID> --cpu host',
    }),
  },
  {
    id: 'features.sdn',
    phase: 'features',
    when: (x) => x.c.network.stack === 'sdn',
    build: (x) => {
      const sdn = x.c.network.sdn;
      return {
        title: 'Create SDN zones and VNets',
        detail: `Create the ${SDN_ZONE_LABEL[sdn.zoneType]} zone “${sdn.zoneId}” and its ${sdn.vnets.length} VNet${sdn.vnets.length === 1 ? '' : 's'} (full commands in the Config preview, or Datacenter → SDN in the GUI), then Apply. Attach guests to the VNets instead of vmbr0 with a VLAN tag.`,
        commands: renderSdnCommands(x.c, x.plan) ?? undefined,
      };
    },
  },

  // ------------------------------------------------------------------ validate
  {
    id: 'validate.link-failure',
    phase: 'validate',
    when: (x) => x.d.isCluster,
    build: () => ({
      title: 'Test link failures',
      detail:
        'Unplug one bond member and one Corosync link at a time; the cluster must stay quorate and guests reachable.',
      commands: 'corosync-cfgtool -s\npvecm status',
    }),
  },
  {
    id: 'validate.node-failure',
    phase: 'validate',
    when: (x) => x.c.cluster.haRequired && x.d.isCluster,
    build: (x) => ({
      title: 'Test HA failover',
      detail: `Hard power-off one node via the BMC. After the fencing delay (~2 min) HA guests must start elsewhere${x.ceph ? ' and Ceph must report degraded but available PGs' : ''}. Power it back on and verify recovery.`,
      commands: x.ceph ? 'ha-manager status\nceph -s' : 'ha-manager status',
    }),
  },
  {
    id: 'validate.restore',
    phase: 'validate',
    when: (x) => x.d.hasBackup,
    build: () => ({
      title: 'Test a restore',
      detail:
        'Restore one VM (and one file via file-level restore) to prove backups are usable. Document how long it took.',
    }),
  },
  {
    id: 'validate.document',
    phase: 'validate',
    build: () => ({
      title: 'Export and file the documentation',
      detail:
        'Export this plan as Markdown/PDF, include accepted risks, and store credentials, subscription keys and encryption keys in your password vault.',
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
      '# disable the enterprise repo: add "Enabled: no" to',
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

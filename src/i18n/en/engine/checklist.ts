import type { PhaseId } from '../../../engine/checklistGenerator.ts';
import type { ProjectConfig } from '../../../model/schema.ts';

type BootDisk = ProjectConfig['storage']['bootDisk'];

const BOOT_TARGET: Record<BootDisk, string> = {
  'zfs-mirror': 'Options → ZFS (RAID1) across both boot disks',
  single: 'single disk (ext4 or ZFS RAID0)',
  'hw-raid': 'the RAID 1 volume of the boot kit, with ext4 or xfs (not ZFS on hardware RAID)',
};

const disks = (k: number) => `${k} disk${k === 1 ? '' : 's'}`;

/**
 * Texts produced by src/engine/checklistGenerator.ts, keyed by checklist step id.
 * Lines starting with `#` are comment lines inside command snippets; the commands themselves
 * stay in the generator. Backticks mark inline code and must be kept in translations.
 */
export const checklist = {
  phases: {
    prep: 'Preparation & hardware',
    install: 'Proxmox VE installation',
    repos: 'Repositories & updates',
    network: 'Network configuration',
    cluster: 'Cluster formation',
    storage: 'Storage',
    ha: 'High availability',
    backup: 'Backup',
    features: 'Optional features',
    validate: 'Validation & handover',
  } satisfies Record<PhaseId, string>,

  // ---------------------------------------------------------------- prep
  'prep.firmware': {
    title: 'Update BIOS/UEFI, BMC and NIC/HBA firmware',
    detail:
      'Bring every node to the same, current firmware level before installing. Configure the BMC/IPMI on a separate management network for out-of-band access.',
  },
  'prep.virtualization': {
    title: (iommu: boolean) =>
      `Enable CPU virtualization (VT-x/AMD-V)${iommu ? ' and IOMMU (VT-d/AMD-Vi)' : ''} in the BIOS`,
    detail:
      'Required for KVM. Also disable unneeded power-saving C-states if you see latency issues, and make sure all nodes use identical CPU settings.',
  },
  'prep.hba': {
    title: 'Put disk controllers in HBA / IT mode',
    detail: (ceph: boolean) =>
      `${ceph ? 'Ceph' : 'ZFS'} needs direct access to the disks — no hardware RAID volumes. Prefer enterprise SSDs/NVMe with power-loss protection${ceph ? ' for OSDs' : ''}.`,
  },
  'prep.switches': {
    title: 'Configure switch ports',
    vlanTrunks: 'VLAN trunks with the VLANs from the port and VLAN plan',
    lacp: 'LACP port-channels (802.3ad) for each bond',
    mlag: 'MLAG/MC-LAG or stacking across both switches',
    jumbo: 'MTU 9000 (jumbo frames) on all storage ports',
    portDescriptions: 'port descriptions with node and NIC names',
    detail: (items: string[]) => `Prepare: ${items.join('; ')}.`,
    cablingNote:
      'Cable every server the same way, so each bond and one Corosync ring survive either switch failing. One row per cable (also as a CSV file):',
    cablingNoteSingle: 'One row per cable (also as a CSV file):',
    ports: {
      columns: [
        'server',
        'port',
        'link',
        'LAG',
        'speed',
        'untagged',
        'tagged',
        'MTU',
        'description',
      ],
      heading: (name: string, total: number, speeds: string) =>
        `${name}: ${total} port${total === 1 ? '' : 's'} (${speeds})`,
      switchName: (letter: string, single: boolean) => (single ? 'Switch' : `Switch ${letter}`),
      native: 'native',
    },
    csvHeader: [
      'switch',
      'server',
      'port',
      'link',
      'LAG',
      'speed',
      'untagged VLAN',
      'tagged VLANs',
      'MTU',
      'description',
    ],
    listingTitle: 'Port plan',
  },
  'prep.mesh-cabling': {
    title: 'Cable the full mesh',
    detail: 'Connect the mesh ports directly (DAC/fibre), no switch in between:',
    cable: (n: number, a: string, b: string) => `# cable ${n}: ${a}  ⇄  ${b}`,
  },
  'prep.dns-ntp': {
    title: 'Reserve IPs, create DNS records, provide NTP',
    detail: (nodes: string, domain: string, ceph: boolean) =>
      `Create A/PTR records for ${nodes} in ${domain} and make sure an NTP source is reachable — Corosync${ceph ? ' and Ceph need' : ' needs'} accurate time.`,
  },
  'prep.qdevice-host': {
    title: 'Prepare the QDevice host',
    detail:
      'A small Debian-based machine outside the cluster (not a VM on it), reachable from all nodes on TCP 5403, with SSH root login allowed temporarily for the setup.',
  },

  // ---------------------------------------------------------------- install
  'install.iso': {
    title: (version: number) => `Download and verify the Proxmox VE ${version} ISO`,
    detail:
      'Get the ISO from proxmox.com, verify its SHA256 checksum and write it to a USB stick (e.g. with `dd` or Etcher — not in ISO mode with Rufus).',
  },
  'install.nodes': {
    title: (nodes: string) => `Install Proxmox VE on ${nodes}`,
    detail: (bootDisk: BootDisk) =>
      `Target disk: ${BOOT_TARGET[bootDisk]}. Use the FQDN and management IP of each node; the installer creates a simple vmbr0 that the generated network config replaces later.`,
  },

  // ---------------------------------------------------------------- repos
  'repos.configure': {
    titleNoSub: 'Switch to the no-subscription repository',
    titleSub: 'Activate the subscription (enterprise repository)',
    detailNoSub:
      'Disable the enterprise repository and enable pve-no-subscription (GUI: Node → Updates → Repositories). Repeat on every node.',
    detailSub:
      'Upload the subscription key on every node (GUI: Node → Subscription); the enterprise repository is enabled by default.',
    subComment: '# on every node, its own key',
    disableEnterprise: '# disable the enterprise repo: add "Enabled: no" to',
  },
  'repos.upgrade': {
    title: 'Install all updates and reboot',
    detail:
      'Use full-upgrade (never plain `apt upgrade`) so dependencies change correctly. Reboot into the new kernel.',
  },
  'repos.time': {
    title: 'Verify time synchronization',
    detail:
      'Proxmox VE uses chrony. All nodes should show a synchronized source with small offset.',
  },

  // ---------------------------------------------------------------- network
  'network.pinning': {
    /** Appended to the detail, with a leading space. */
    ownNames: (nodes: string[]) =>
      ` ${nodes.join(', ')} ${nodes.length === 1 ? 'uses' : 'use'} ${nodes.length === 1 ? 'its' : 'their'} own names (see each node's config).`,
    macComment: '# permanent MAC, to label ports',
    verifyTitle: 'Verify NIC names',
    verifyDetail: (names: string) =>
      `The generated config uses the interface names you entered (${names}). Check that every node has exactly these names and that each is cabled as planned.`,
    remainingTitle: 'Map the remaining NIC names',
    remainingDetail: (names: string) =>
      `Some NICs have no name yet. Identify the ports and replace ${names} in the generated config (or enter the names in the Networking step).`,
    pinTitle: 'Pin NIC names',
    mapTitle: 'Map NIC names',
    pinDetail:
      'Pin stable interface names so they match the generated config (nic0 … nicN, ordered slowest to fastest — check the mapping before rebooting). Alternatively enter the real names in the Networking step.',
    mapDetail:
      'Identify each port (`ip -br link`, `ethtool <if>`) and replace nic0 … nicN in the generated config with the real names — or enter them in the Networking step.',
    pinComment: '# review /etc/systemd/network/*.link, then reboot',
  },
  'network.deploy': {
    title: 'Deploy /etc/network/interfaces on every node',
    detail:
      'Each node gets its own generated file. Apply from the console or BMC, not over an SSH session on the interface being changed.',
    pasteComment: '# paste the generated file',
  },
  'network.hosts': {
    title: 'Add all nodes to /etc/hosts',
    detail:
      'Copy the generated /etc/hosts block to every node so names resolve even when DNS is down.',
  },
  'network.bonds': {
    title: 'Verify bonds',
    detail: (lacp: boolean) =>
      `Every member should be up${lacp ? ' and LACP partners must be negotiated (same aggregator ID)' : ''}.`,
  },
  'network.mtu': {
    title: 'Test jumbo frames end to end',
    detail:
      'A failing large ping with working small pings means an MTU mismatch somewhere on the path.',
    peerPlaceholder: '<peer storage IP>',
  },
  'network.mesh': {
    titleFabric: 'Create the mesh as an SDN Fabric',
    titleFrr: 'Install and configure FRR for the mesh',
    detailFabric:
      'Datacenter → SDN → Fabrics: add the fabric and all nodes with the settings listed in the plan, then Apply. Verify that every node reaches the others’ router IPs.',
    detailFrr:
      'Install FRR, enable the routing daemon, deploy each node’s frr.conf and restart FRR.',
    frrComment: '# enable the daemon in /etc/frr/daemons, deploy frr.conf',
    fabricFile: 'SDN fabric settings',
  },

  // ---------------------------------------------------------------- cluster
  'cluster.create': {
    title: (host: string) => `Create the cluster on ${host}`,
    detail:
      'Create it before any guests exist on the joining nodes — a node with guests cannot join.',
  },
  'cluster.join': {
    title: 'Join the remaining nodes',
    detail: 'Run on each joining node, one at a time; wait until each join finishes.',
    onNode: (host: string) => `# on ${host}`,
  },
  'cluster.verify': {
    title: 'Verify quorum and Corosync links',
    detail: (nodes: number, qdevice: boolean) =>
      `Expect ${nodes} nodes${qdevice ? ' (+ QDevice after the next step)' : ''}, "Quorate: Yes", and every knet link connected.`,
  },
  'cluster.qdevice': {
    title: 'Add the QDevice',
    detail:
      'Install corosync-qnetd on the witness and corosync-qdevice on every node, then run the setup once from any node. The QDevice guide has the full walkthrough incl. SSH, firewall and failover tests.',
    onWitness: '# on the witness host',
    onEveryNode: '# on every cluster node',
    onceOnOneNode: '# once, on one node',
    statusComment: '# Qdevice listed, expected votes +1',
  },
  'cluster.migration-net': {
    title: 'Set the migration network',
    detail: (replication: boolean) =>
      `Datacenter → Options → Migration Settings, or in /etc/pve/datacenter.cfg.${replication ? ' Storage replication uses this network too.' : ''}`,
  },

  // ---------------------------------------------------------------- storage
  'storage.ceph-install': {
    title: 'Install Ceph on all nodes',
    detail: 'Or use the GUI wizard (Node → Ceph). Use the same repository type as for Proxmox VE.',
    onEveryNode: '# on every node',
  },
  'storage.ceph-init': {
    title: 'Initialise Ceph, create monitors and managers',
    detail: (threeMonitors: boolean) =>
      `Run init once. Create ${threeMonitors ? 'three monitors (on three different nodes)' : 'a monitor on each node'} and at least two managers.`,
    monComment: (hosts: string) => `# on ${hosts}`,
    mgrComment: '# on at least two nodes',
  },
  'storage.ceph-osd': {
    title: 'Create OSDs and the VM pool',
    detailUniform: (osds: number, replicas: number) =>
      `${osds} OSD${osds === 1 ? '' : 's'} per node, one per data disk, same layout on every node. Pool size=${replicas}/min_size=2 with the "host" failure domain; let the PG autoscaler manage placement groups.`,
    detailMixed: (hosts: string, replicas: number) =>
      `One OSD per data disk: ${hosts}. Pool size=${replicas}/min_size=2 with the "host" failure domain; let the PG autoscaler manage placement groups.`,
    zapComment: '# only if the disk was used before',
    repeatComment: (osds: number) => `#   repeat for each of the ${disks(osds)} on every node`,
    hostComment: (host: string, osds: number, layout: string) =>
      `#   ${host}: ${disks(osds)} (${layout})`,
    healthComment: '# expect HEALTH_OK',
    dfComment: '# check raw and usable capacity',
  },
  'storage.zfs-pools': {
    title: 'Create identical ZFS pools on every node',
    detail: (cluster: boolean) =>
      `Node → Disks → ZFS → Create (mirror or RAIDZ as needed). The pool and storage name must be identical on all nodes${cluster ? ' for replication to work' : ''}; add the storage once at datacenter level.`,
  },
  'storage.zfs-replication': {
    title: 'Create replication jobs',
    detail:
      'For each guest, replicate to every node HA may move it to. Choose the schedule from your acceptable data-loss window (minimum every minute).',
  },
  'storage.iscsi': {
    title: 'Connect the iSCSI targets',
    detail: 'Log in to the target on every node through each storage path.',
  },
  'storage.fc': {
    title: 'Zone the FC fabric and present the LUNs',
    detail:
      'Zone each node’s HBA WWPNs to the array on both fabrics and map the LUNs to all nodes.',
    wwpnComment: '# WWPNs for zoning',
  },
  'storage.multipath': {
    title: 'Configure multipath',
    detail: (paths: number) =>
      `Install multipath-tools, add the LUN WWIDs and verify ${paths} active paths per LUN.`,
    wwidComment: '# WWID',
  },
  'storage.shared-lvm': {
    title: 'Create shared LVM on the multipath device',
    detail: 'On ONE node only, then add the storage as shared. Thick LVM — not LVM-thin.',
  },
  'storage.nas': {
    title: (protocol: string) => `Add the ${protocol} storage`,
    detail: 'Add once at datacenter level; it is mounted on every node automatically.',
  },

  // ---------------------------------------------------------------- ha
  'ha.policy': {
    title: 'Set the HA shutdown policy',
    detail:
      'With "migrate", HA guests are live-migrated away when a node is shut down or rebooted for maintenance.',
  },
  'ha.resources': {
    titleRules: 'Add HA resources and node affinity rules',
    titleGroups: 'Add HA groups and resources',
    detailRules:
      'Proxmox VE 9 replaces HA groups with HA rules: define node/resource affinity under Datacenter → HA → Affinity Rules, then add guests as HA resources.',
    detailGroups: 'Create HA groups for node preferences, then add guests as HA resources.',
  },

  // ---------------------------------------------------------------- backup
  'backup.pbs-install': {
    placement: { vm: 'VM', remote: 'remote site', dedicated: 'dedicated host' },
    title: (placement: string) => `Install Proxmox Backup Server (${placement})`,
    detail:
      'Install from the PBS ISO, configure its repositories like PVE, and create a datastore on fast, preferably SSD-backed storage.',
  },
  'backup.pbs-connect': {
    title: 'Add PBS to the cluster and create backup jobs',
    detail:
      'Use a dedicated PBS user/API token with the DatastoreBackup role. Consider client-side encryption — keep the key in a safe place outside the cluster.',
    jobComment: '# Datacenter → Backup → Add: schedule, mode "snapshot", all/selected guests',
  },
  'backup.pbs-maintenance': {
    title: 'Configure prune, garbage collection and verify jobs on PBS',
    detail:
      'Retention via prune jobs, regular GC to free space, and periodic verify jobs to detect bit rot.',
  },
  'backup.offsite': {
    title: 'Set up the offsite copy',
    detailPbs: 'On the offsite PBS, add the primary PBS as a remote and create a sync job (pull).',
    detailVeeam: 'Create a Veeam backup copy job to the offsite repository.',
  },
  'backup.veeam': {
    title: 'Connect Veeam Backup & Replication',
    detail:
      'Install the Proxmox VE plug-in on the Veeam server (B&R 12.2+), add the cluster, deploy a worker VM on each node and create backup jobs.',
  },

  // ---------------------------------------------------------------- features
  'features.iommu': {
    title: 'Enable IOMMU and vfio for PCIe passthrough',
    detail:
      'On kernels ≥ 6.8 Intel IOMMU is enabled by default; older setups need intel_iommu=on. Check that the GPU sits in its own IOMMU group, then create a PCI resource mapping (Datacenter → Resource Mappings) for HA/migration-aware assignment.',
  },
  'features.nested': {
    title: 'Enable nested virtualization',
    detail: 'Usually already on. Give nested-hypervisor guests CPU type "host".',
    checkComment: '# or kvm_amd — expect Y/1',
  },
  'features.sdn': {
    title: 'Create SDN zones and VNets',
    detail: (zone: string, zoneId: string, vnets: number) =>
      `Create the ${zone} zone “${zoneId}” and its ${vnets} VNet${vnets === 1 ? '' : 's'} (full commands below, or Datacenter → SDN in the GUI), then Apply. Attach guests to the VNets instead of vmbr0 with a VLAN tag.`,
  },

  // ---------------------------------------------------------------- validate
  'validate.failover': {
    expect: 'Expect:',
    on: (host: string) => `# on ${host}`,
    onConsole: (host: string) => `# on ${host}, from its BMC console (management is down)`,
    switch: {
      title: (letter: string) => `Failover test: Switch ${letter} fails`,
      action: (letter: string) =>
        `In a maintenance window, power Switch ${letter} off (or pull all its server cables).`,
      recover: (letter: string, rings: boolean) =>
        `Power Switch ${letter} back on and check that every bond is back on all its ports${rings ? ' and both Corosync links are connected' : ''}.`,
    },
    server: {
      title: (host: string) => `Failover test: ${host} fails`,
      action: (host: string) =>
        `Power ${host} off hard through its BMC (not a clean shutdown), and watch from another server.`,
      recover: (host: string, ceph: boolean) =>
        `Power ${host} back on; it must rejoin the cluster${ceph ? ' and `ceph -s` must return to HEALTH_OK' : ''}. Note how long HA took.`,
    },
    osd: {
      title: (host: string) => `Failover test: an OSD on ${host} fails`,
      action: (host: string) =>
        `On ${host}, pick one OSD from \`ceph osd tree\`, stop it and mark it out, as if its disk had failed.`,
      recover:
        'Afterwards `ceph osd in <ID>` and `systemctl start ceph-osd@<ID>`, then wait for HEALTH_OK.',
    },
    bootDisk: {
      title: (host: string) => `Failover test: a boot disk on ${host} fails`,
      action: (host: string) =>
        `On ${host}, take one disk of the boot mirror offline (or pull it, if it is hot-swap).`,
      actionRaid: (host: string) =>
        `On ${host}, pull one disk of the boot RAID (hot-swap) and watch the controller's status in the BMC.`,
      recover: 'Afterwards `zpool online rpool <DISK>` and wait until the resilver has finished.',
      recoverRaid: 'Put the disk back and wait until the controller has rebuilt the mirror.',
    },
    bond: {
      title: (link: string, host: string) => `Failover test: a ${link} cable on ${host} fails`,
      action: (link: string, host: string) =>
        `Pull one cable of ${link} on ${host} while a guest on it keeps pinging out.`,
      recover: (link: string) =>
        `Plug it back in; both ports of ${link} must show \`MII Status: up\` again.`,
    },
    mesh: {
      title: (a: string, b: string) => `Failover test: the mesh cable ${a}–${b} fails`,
      action: (a: string, b: string, port: string) =>
        `Pull the mesh cable between ${a} and ${b} (${port} on ${a}).`,
      recover: 'Plug it back in; the direct route must return within seconds.',
    },
  },
  'validate.restore': {
    title: 'Test a restore',
    detail:
      'Restore one VM (and one file via file-level restore) to prove backups are usable. Document how long it took.',
  },
  'validate.document': {
    title: 'Export and file the documentation',
    detail:
      'Export this plan as Markdown/PDF, include accepted risks, and store credentials, subscription keys and encryption keys in your password vault.',
  },

  /**
   * Wording for the deployment plan's "Per server" stage, where a step is shown once per
   * server with that server's own files (the Markdown export keeps the texts above).
   */
  perServer: {
    installDetail: (bootDisk: BootDisk) =>
      `Target disk: ${BOOT_TARGET[bootDisk]}. Use this server’s FQDN and management IP (below); the installer creates a simple vmbr0 that the generated network config replaces later.`,
    reposNoSub:
      'Disable the enterprise repository and enable pve-no-subscription (GUI: Node → Updates → Repositories).',
    reposSub:
      'Upload this server’s subscription key (GUI: Node → Subscription); the enterprise repository is enabled by default.',
    subComment: '# this server’s own key',
    time: 'Proxmox VE uses chrony. This server should show a synchronized source with a small offset.',
    deployTitle: 'Deploy /etc/network/interfaces',
    deployDetail:
      'This server’s own file is below. Apply from the console or BMC, not over an SSH session on the interface being changed.',
    hostsDetail: 'Add the block below on this server so names resolve even when DNS is down.',
    frrDetail:
      'Install FRR, enable the routing daemon, deploy this server’s frr.conf (below) and restart FRR.',
  },
};

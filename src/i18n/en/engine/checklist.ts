// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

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
    security: 'Security',
    alerts: 'Notifications',
    monitoring: 'Monitoring',
    power: 'Power and UPS',
    validate: 'Validation & handover',
    operate: 'Operation',
  } satisfies Record<PhaseId, string>,

  // ---------------------------------------------------------------- prep
  'prep.firmware': {
    title: 'Update BIOS/UEFI, BMC and NIC/HBA firmware',
    detail: (oob: string) =>
      `Bring every server to the same, current firmware level before installing. ${oob}`,
    oobNone: 'Configure the BMC/IPMI on a separate management network for out-of-band access.',
    /** `vlan`: only where the switch carries other traffic too. */
    oobSeparate: (subnet: string, letter: string, vlan?: number | null) =>
      `Cable every BMC and management port below to Switch ${letter}${vlan === undefined ? '' : vlan === null ? ', untagged,' : ` in VLAN ${vlan}`} and give it its address in ${subnet}; change the factory passwords.`,
    oobShared: (subnet: string, vlan: number | null) =>
      `Cable every BMC and management port below to the cluster switches, ${vlan === null ? 'untagged' : `in VLAN ${vlan}`}, and give it its address in ${subnet}; change the factory passwords.`,
    oobInManagement:
      'This is the network of the management: no address here may be one of a server, the router or another device.',
    toSwitch: (letter: string, single: boolean) => (single ? 'switch' : `Switch ${letter}`),
    inBand: 'in-band, no cable',
    listingTitle: 'Out-of-band addresses',
    columns: ['device', 'port', 'address', 'cabled to'],
  },
  'prep.power': {
    title: 'Connect power supplies and UPS',
    detail: (two: boolean, minutes: number) =>
      `${two ? 'Every server has two power supplies, each on its own UPS and, if possible, its own circuit: one UPS can fail or be serviced without anything stopping.' : 'Every server has two power supplies: one on the UPS, one straight on the mains, so a failed UPS stops nothing.'} Switches, the storage and the line to the internet belong on the UPS too. Order a battery that lasts ${minutes} minutes at full load. Plug servers with a single power supply into the UPS.`,
    listing: 'Power plan',
    room: (name: string) => `room ${name}`,
    size: (ups: string, va: number, watts: number) =>
      `${ups}: at least ${va} VA (${watts} W, at most 80 % load)`,
    sizeOwn: (ups: string, va: number, watts: number | null) =>
      `${ups}: ${va} VA${watts === null ? '' : ` for ${watts} W`}`,
    unknownSize: (ups: string) => `${ups}: size open, the watts of the servers are not entered`,
    supply: (n: number, ups: string) => `power supply ${n} of every device -> ${ups}`,
    mains: 'power supply 2 of every device -> mains',
  },
  'prep.windows-licences': {
    title: 'Order the Windows Server licences',
    open: 'The number of core licences is open: enter the cores per CPU first.',
    order: (total: string, datacenter: boolean) =>
      `${total} core licences for Windows Server ${datacenter ? 'Datacenter' : 'Standard'}; the parts list shows how they are counted.`,
    byVm: 'Counted by VM, the licences may move with their VM inside the cluster.',
    perServer: (vms: number | null, limited: boolean) =>
      `**Every server needs its own licences**, because VMs move and a licence may change servers only every 90 days.${vms === null ? '' : ` Each is licensed for ${vms} Windows VMs at a time.${limited ? ' Keep to that limit, for example with HA node affinity rules.' : ''}`}`,
    channels: {
      oem: 'OEM and ROK licences belong to the server they were bought with: order them per server and from the same vendor, and keep the stickers. They do not move to a replacement server, unless Software Assurance was added within 90 days of buying.',
      volume:
        'Licences without Software Assurance cover this version and older ones, not the next.',
      subscription:
        'With a subscription or Software Assurance, note the renewal date: the rights end with it.',
    },
    cals: 'Every user or device that uses a Windows server also needs a CAL, of the server’s version or newer; remote desktops need an RDS CAL on top. Have the reseller confirm the numbers in writing.',
  },
  'prep.virtualization': {
    title: (iommu: boolean) =>
      `Enable CPU virtualization (VT-x/AMD-V)${iommu ? ' and IOMMU (VT-d/AMD-Vi)' : ''} in the BIOS`,
    detail:
      'Required for KVM. Also disable unneeded power-saving C-states if you see latency issues, and make sure all servers use identical CPU settings.',
  },
  'prep.hba': {
    title: 'Put disk controllers in HBA / IT mode',
    detail: (ceph: boolean, consumer: boolean) =>
      `${ceph ? 'Ceph' : 'ZFS'} needs direct access to the disks — no hardware RAID volumes. Prefer enterprise SSDs/NVMe with power-loss protection${ceph ? ' for OSDs' : ''}.${consumer ? ' The consumer SSDs planned here work, with less speed and a shorter life.' : ''}`,
  },
  'prep.switches': {
    title: 'Configure switch ports',
    vlanTrunks: 'VLAN trunks with the VLANs from the port and VLAN plan',
    lacp: 'LACP port-channels (802.3ad) for each bond',
    lacpFirst:
      'and until a server is set up its port has to work without LACP too, as the installer knows none (often called LACP fallback or force-up)',
    mlag: 'MLAG/MC-LAG or stacking across both switches',
    links: 'the cables between switches bundled as in the column “LAG” (a stack does that itself)',
    jumbo: 'MTU 9000 (jumbo frames) on all storage ports',
    portDescriptions: 'port descriptions with server and NIC names',
    detail: (items: string[]) => `Prepare: ${items.join('; ')}.`,
    cablingNote:
      'Cable every server the same way, so each bond and one Corosync ring survive either switch failing. One row per cable (also as a CSV file):',
    cablingNoteSingle: 'One row per cable (also as a CSV file):',
    ports: {
      columns: [
        'switch port',
        'connected',
        'port there',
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
      native: 'no number',
      proposed:
        'proposed by StrataProx, and can move with the next edit until you press “Keep these ports” under Networking',
    },
    csvHeader: [
      'switch',
      'switch port',
      'connected',
      'port there',
      'link',
      'LAG',
      'speed',
      'untagged VLAN',
      'tagged VLANs',
      'MTU',
      'description',
    ],
    cable: 'cable and module',
    statusTitle: 'status',
    unread: 'its server has not been read yet',
    workedOut: 'worked out from the design, not read: check it on the switch',
    notThere: 'not on the server at the last read',
    placeWorkedOut:
      'the port was read on the server; which switch and port it goes to is worked out from the design: check it there',
    csvNotes: (settled: boolean) => [
      '“no number”: frames without a VLAN number. The switch port puts them into the VLAN that is set there as its untagged or native one.',
      ...(settled
        ? []
        : [
            'A switch port is proposed until somebody has pressed “Keep these ports”, and can move with an edit of the design. Use the newest file.',
          ]),
    ],
    suggested:
      'A port in brackets is what StrataProx suggests, as in its picture: nobody has entered yet which ports the switch really has. Do that under Networking → Switches & cables before you plug in the cables.',
    assumedAll:
      'Nobody has said yet which ports the switches have, so these tables name none: enter them under Networking → Switches & cables.',
    assumed:
      'Without a number in the first column nobody has said yet which ports the switch has: enter them under Networking → Switches & cables.',
    spares:
      '“none (spare)”: the device has two cables, and one of them waits for the other to fail. No LAG on the switch for it; in the device, both ports go into a bond “active-backup”.',
    sparesFirst:
      'In the device, set the port marked “preferred” as its primary one: then it stays within reach when the cable between the switches breaks.',
    controllers:
      'The NAS has two controllers: a bond for the two ports of each, never one over both. The ports say which controller they belong to.',
    noWayOut: (letter: string) =>
      `No cable leads from Switch ${letter} to the others or to the router: without one, nobody reaches the remote maintenance from outside. Plan it under Networking → Switches & cables.`,
    listingTitle: 'Port plan',
  },
  'prep.mesh-cabling': {
    title: 'Cable the full mesh',
    detail: (jacks: boolean) =>
      `Connect the mesh ports directly with ${jacks ? 'network cables (Cat 6A)' : 'DAC or fibre cables, as on the order list'}, no switch in between:`,
    cable: (n: number, a: string, b: string) => `# cable ${n}: ${a}  ⇄  ${b}`,
  },
  'prep.dns-ntp': {
    title: 'Reserve IPs, create DNS records, provide NTP',
    detail: (nodes: string, domain: string, ceph: boolean, time: string[]) =>
      `Create A/PTR records for ${nodes} in ${domain}. Corosync${ceph ? ' and Ceph need' : ' needs'} accurate time: ${time.length > 0 ? `make sure ${time.join(', ')} ${time.length === 1 ? 'answers' : 'answer'} on UDP port 123.` : 'the servers get it from the internet, so UDP port 123 has to be open on the way out. Without internet access, enter a time server under Networking → Networks.'}`,
  },
  'prep.gateway': {
    title: 'Have a gateway until the firewall VM runs',
    detail: (gateway: string) =>
      `The servers ask ${gateway} for their way to the internet, and in this design that is the firewall VM, which comes only once the cluster is there. Until then something else has to have this address: the router of the internet line, the firewall you had so far, or a small computer that passes the traffic on. It gives the address back when the VM starts.`,
  },
  'prep.qdevice-host': {
    title: 'Prepare the QDevice host',
    detail:
      'A small Debian-based machine outside the cluster (not a VM on it), reachable from all servers on TCP 5403, with SSH root login allowed temporarily for the setup.',
  },

  // ---------------------------------------------------------------- install
  'install.iso': {
    title: (version: number) => `Download and verify the Proxmox VE ${version} ISO`,
    detail:
      'Get the ISO from proxmox.com/downloads and compare its SHA256 checksum with the one shown there: `Get-FileHash <file>` in Windows PowerShell, `shasum -a 256 <file>` on a Mac, `sha256sum <file>` on Linux.',
  },
  /** The ISO the self-hosted service builds, in place of the three steps around it. */
  'install.service': {
    title: 'Build the installer ISO in the app',
    mediaTitle: 'Write the installation USB stick',
    media:
      'One stick for all servers, the ISO built by StrataProx. A server that starts from it waits until you assign it on the page “Set up the servers”; only then it erases the chosen disks and installs. Remove the stick afterwards. It needs at least 4 GB, and everything on it is erased. Windows: balenaEtcher, or Rufus in DD mode (answer No to its GRUB question). Mac: balenaEtcher or `dd`. Linux: `dd`. Without a stick: attach the ISO as virtual media in the server’s BMC (iDRAC, iLO, XCC).',
  },
  'install.machine': {
    title: 'Set up a machine that builds the ISOs',
    detail: (debian: number, space: number) =>
      `Proxmox’s tool for this runs only on Debian, on a 64-bit Intel or AMD processor; there is no version for Windows or macOS. Use one of these: Debian ${debian} on a PC or in a VM; on Windows 10 or 11, Debian in WSL (Windows Subsystem for Linux); or a Proxmox VE ${debian === 13 ? 9 : 8} server you already have. On a Mac with an Apple chip, use another computer or an existing server. It needs root rights, internet access and about ${space} GB of free space. Not an everyday Debian PC: its updates would then also come from Proxmox.`,
  },
  'install.answers': {
    title: 'Complete the answer files and build one ISO per server',
    detail:
      'Two things are left for you in each file: the hash of the root password, and the boot disks, so the installer never erases a disk nobody chose. A file does not validate until both are set. Check the network port too. In WSL, the Windows downloads are under `/mnt/c/Users/<name>/Downloads`.',
  },
  'install.media': {
    title: 'Write the installation USB sticks',
    detail: (auto: boolean) =>
      `${auto ? 'One stick per server, each with its own ISO, and labelled: a server that starts from it erases the chosen disks and installs without asking. Remove the stick afterwards.' : 'One stick is enough for all servers, one after the other.'} It needs at least 4 GB, and everything on it is erased. Windows: balenaEtcher, or Rufus in DD mode (answer No to its GRUB question). Mac: balenaEtcher or \`dd\`. Linux: \`dd\`. Without a stick: attach the ISO as virtual media in the server’s BMC (iDRAC, iLO, XCC).`,
  },
  'install.nodes': {
    title: (nodes: string) => `Install Proxmox VE on ${nodes}`,
    detail: (bootDisk: BootDisk) =>
      `Target disk: ${BOOT_TARGET[bootDisk]}. Use the FQDN and management IP of each server; the installer creates a simple vmbr0 that the generated network config replaces later.`,
  },

  // ---------------------------------------------------------------- repos
  'repos.configure': {
    titleNoSub: 'Switch to the no-subscription repository',
    titleSub: 'Activate the subscription (enterprise repository)',
    detailNoSub:
      'Disable the enterprise repository and enable pve-no-subscription (GUI: Node → Updates → Repositories). Repeat on every server.',
    detailSub:
      'Upload the subscription key on every server (GUI: Node → Subscription); the enterprise repository is enabled by default.',
    subComment: '# on every server, its own key',
    disableEnterprise: '# disable the enterprise repo: add "Enabled: no" to',
  },
  'repos.upgrade': {
    title: 'Install all updates and reboot',
    detail:
      'Use full-upgrade (never plain `apt upgrade`) so dependencies change correctly. Reboot into the new kernel.',
  },
  'repos.time-servers': {
    title: 'Enter the time servers',
    detail: (servers: string, pbs: boolean) =>
      `chrony asks ${servers} first. The time servers of Debian on the internet stay as a reserve.${pbs ? ' The backup server needs the same time: its own script enters them there, or do the same by hand.' : ''}`,
  },
  'repos.time': {
    title: 'Verify time synchronization',
    detail:
      'Proxmox VE uses chrony. All servers should show a synchronized source with small offset.',
  },

  // ---------------------------------------------------------------- network
  'network.pinning': {
    /** Appended to the detail, with a leading space. */
    ownNames: (nodes: string[]) =>
      ` ${nodes.join(', ')} ${nodes.length === 1 ? 'uses' : 'use'} ${nodes.length === 1 ? 'its' : 'their'} own names (see each server's config).`,
    macComment: '# permanent MAC, to label ports',
    verifyTitle: 'Verify NIC names',
    verifyDetail: (names: string) =>
      `The generated config uses the interface names you entered (${names}). Check that every server has exactly these names and that each is cabled as planned.`,
    remainingTitle: 'Map the remaining NIC names',
    remainingDetail: (names: string) =>
      `Some NICs have no name yet. Identify the ports and replace ${names} in the generated config (or enter the names in the Networking step).`,
    pinTitle: 'Pin NIC names',
    mapTitle: 'Map NIC names',
    pinDetail:
      'Pin stable interface names so they match the generated config (nic0 … nicN, ordered slowest to fastest — check the mapping before rebooting). Alternatively enter the real names in the Networking step.',
    mapDetail:
      'Identify each port (`ip -br link`, `ethtool <if>`) and replace nic0 … nicN in the generated config with the real names — or enter them in the Networking step.',
    pinComment: '# review /usr/local/lib/systemd/network/*.link, then reboot',
  },
  'network.deploy': {
    title: 'Deploy /etc/network/interfaces on every server',
    detail:
      'Each server gets its own generated file. Apply from the console or BMC, not over an SSH session on the interface being changed.',
    pasteComment: '# paste the generated file',
  },
  'network.hosts': {
    title: 'Add all servers to /etc/hosts',
    detail:
      'Copy the generated /etc/hosts block to every server so names resolve even when DNS is down.',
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
    frrPackages: '# on every server, before the fabric is applied',
    titleFabric: 'Create the mesh as an SDN Fabric',
    titleFrr: 'Install and configure FRR for the mesh',
    detailFabric:
      'Datacenter → SDN → Fabrics: add the fabric and all servers with the settings listed in the plan, then Apply. Verify that every server reaches the others’ router IPs.',
    detailFrr:
      'Install FRR, enable the routing daemon, deploy each server’s frr.conf and restart FRR.',
    frrComment: '# enable the daemon in /etc/frr/daemons, deploy frr.conf',
    fabricFile: 'SDN fabric settings',
  },

  // ---------------------------------------------------------------- cluster
  'cluster.sites-latency': {
    title: 'Check the latency between the rooms',
    detail:
      'Corosync needs LAN latency on every link between the rooms: keep the round trip well below 5 ms, ideally under 2 ms, with no loss. Test before you create the cluster, on every Corosync link.',
    fromTo: (from: string, to: string, site: string) =>
      `# on ${from}, to ${to} in room ${site}: avg and max, 0 % loss`,
  },
  'cluster.create': {
    title: (host: string) => `Create the cluster on ${host}`,
    detail:
      'Create it before any guests exist on the joining servers — a server with guests cannot join.',
  },
  'cluster.join': {
    title: 'Join the remaining servers',
    detail: 'Run on each joining server, one at a time; wait until each join finishes.',
    onNode: (host: string) => `# on ${host}`,
  },
  'cluster.verify': {
    title: 'Verify quorum and Corosync links',
    detail: (nodes: number, qdevice: boolean) =>
      `Expect ${nodes} servers${qdevice ? ' (+ QDevice after the next step)' : ''}, "Quorate: Yes", and every knet link connected.`,
  },
  'cluster.qdevice': {
    title: 'Add the QDevice',
    detail:
      'Install corosync-qnetd on the witness and corosync-qdevice on every server, then run the setup once from any server. The QDevice guide has the full walkthrough incl. SSH, firewall and failover tests.',
    onWitness: '# on the witness host',
    onEveryNode: '# on every server of the cluster',
    onceOnOneNode: '# once, on one server',
    statusComment: '# Qdevice listed, expected votes include its votes',
    thirdSite:
      'With two rooms, the witness stands in a third room, reachable from both rooms without passing through either.',
  },
  'cluster.migration-net': {
    title: 'Set the migration network',
    detail: (replication: boolean) =>
      `Datacenter → Options → Migration Settings, or in /etc/pve/datacenter.cfg.${replication ? ' Storage replication uses this network too.' : ''}`,
  },

  'cluster.vm-ids': {
    title: 'Set the numbers for new VMs',
    detail: (from: number, to: number) =>
      `Proxmox VE then offers numbers from ${from} to ${to} for new VMs and containers, so that no other cluster of yours has them. Guests that are there keep theirs. In the GUI: Datacenter → Options → Next Free VMID Range.`,
  },

  // ---------------------------------------------------------------- storage
  'storage.ceph-install': {
    title: 'Install Ceph on all servers',
    detail: 'Or use the GUI wizard (Node → Ceph). Use the same repository type as for Proxmox VE.',
    onEveryNode: '# on every server',
  },
  'storage.ceph-init': {
    title: 'Initialise Ceph, create monitors and managers',
    detail: (threeMonitors: boolean) =>
      `Run init once. Create ${threeMonitors ? 'three monitors (on three different servers)' : 'a monitor on each server'} and at least two managers.`,
    monComment: (hosts: string) => `# on ${hosts}`,
    mgrComment: '# on at least two servers',
  },
  'storage.ceph-osd': {
    encrypted:
      'Each OSD is encrypted; Ceph’s monitors hold the keys. If all monitors are lost, so is the data.',
    title: 'Create OSDs and the VM pool',
    detailUniform: (osds: number, replicas: number) =>
      `${osds} OSD${osds === 1 ? '' : 's'} per server, one per data disk, same layout on every server. Pool size=${replicas}/min_size=2 with the "host" failure domain; let the PG autoscaler manage placement groups.`,
    detailMixed: (hosts: string, replicas: number) =>
      `One OSD per data disk: ${hosts}. Pool size=${replicas}/min_size=2 with the "host" failure domain; let the PG autoscaler manage placement groups.`,
    whichComment:
      '# which disks: by size, model and serial number; a free one has no FSTYPE, nor have the lines below it',
    repeatComment: (osds: number) => `#   repeat for each of the ${disks(osds)} on every server`,
    hostComment: (host: string, osds: number, layout: string) =>
      `#   ${host}: ${disks(osds)} (${layout})`,
    healthComment: '# expect HEALTH_OK',
    dfComment: '# check raw and usable capacity',
  },
  'storage.local': {
    everyNode: '# on every server: active',
    once: '# once',
    titleOwn: (id: string) => `Create ${id} on every server`,
    detailOwn: {
      'lvm-thin':
        'The VMs go on disks of their own. Create the volume group and thin pool with the same names on every server (or Node → Disks → LVM-Thin), then add the storage once at datacenter level.',
      dir: 'The VMs go on disks of their own. Create the directory with the same name on every server (or Node → Disks → Directory), then add the storage once at datacenter level.',
    },
    titleSystem: (id: string) => `Check ${id} on every server`,
    detailSystem: {
      'lvm-thin':
        'The installer created this LVM-thin pool on the boot disk (with ext4 or xfs). It must be active on every server.',
      dir: 'The directory /var/lib/vz on the boot disk is there from the start; allow disks of VMs and containers on it.',
    },
  },
  'storage.zfs-pools': {
    titleSystem: 'Check the ZFS pool on every server',
    detailSystem:
      'The VMs go on the pool the installer created on the mirrored boot disks. It must be ONLINE on every server.',
    detailOwn: (disks: string, cluster: boolean) =>
      `${disks}. Create the pool with the same name on every server${cluster ? ', as replication needs it' : ''}, then add the storage once for the whole cluster.`,
    everyNode: '# on every server',
    otherNodes: '# on the other servers',
    once: '# once',
    title: 'Create identical ZFS pools on every server',
    detail: (cluster: boolean) =>
      `Node → Disks → ZFS → Create (mirror or RAIDZ as needed). The pool and storage name must be identical on all servers${cluster ? ' for replication to work' : ''}; add the storage once at datacenter level.`,
  },
  'storage.zfs-ram': {
    title: 'Limit the RAM ZFS takes',
    detail:
      'On every server. Without a limit, ZFS takes half of the RAM or more for its cache, and the guests run short. The installer sets one only since Proxmox VE 8.1. The commands set 10 % of the RAM, at most 16 GiB, as this plan counts on; a limit that is already there stays.',
    ssd: 'The pool is on SSDs: it needs no L2ARC and no special device.',
    hdd: 'The pool is on hard disks: before adding an SSD for L2ARC, SLOG or metadata, check that it fits the load.',
    look: '# shows a limit that is already set',
    set: '# only if there is none:',
    min: '# with this much RAM, the default minimum would be above the limit',
    boot: '# also valid from the next start',
  },
  'storage.ssd-care': {
    title: 'Go easy on the consumer SSDs',
    detail:
      'TRIM tells the SSD which space is free, so it has to move less data. Debian’s scheduled TRIM leaves out many SATA SSDs; the first command includes the whole pool. Keep at least 20 % of the pool free, put no swap on ZFS, and leave `sync` at its default: with `sync=disabled`, a crash loses the last seconds of data.',
    everyNode: '# on every server',
    trimNow: '# once now; slows the disks for a while',
    relatime: '# relatime on (or atime off): reading does not cause a write each time',
  },
  'storage.zfs-replication': {
    title: 'Create replication jobs',
    detail:
      'For each guest, replicate to every server HA may move it to. Choose the schedule from your acceptable data-loss window (minimum every minute).',
    rooms: (a: string, hostsA: string, b: string, hostsB: string) =>
      `The copy has to be in the other room: guests on ${hostsA} (room ${a}) go to a server in room ${b}, guests on ${hostsB} to one in room ${a}. A copy next door is lost together with the room.`,
    onRoom: (hosts: string) => `# guest 100 or 101 stands for a guest on ${hosts}`,
    wear: 'Each run also writes on the target: on consumer SSDs, replicate no more often than needed.',
  },
  'storage.iscsi': {
    title: 'Connect the iSCSI targets',
    detail: 'Log in to the target on every server through each storage path.',
    twoNetworks:
      'One portal is entered; the SAN tells the servers the other one, in the second network. If a server has only one session afterwards, the SAN does not tell: enter the second portal the same way.',
  },
  'storage.fc': {
    title: 'Zone the FC fabric and present the LUNs',
    detail:
      'Zone each server’s HBA WWPNs to the array on both fabrics and map the LUNs to all servers.',
    wwpnComment: '# WWPNs for zoning',
  },
  'storage.sas': {
    title: 'Cable the SAS paths and present the LUNs',
    detail:
      'Cable each server’s HBA ports to both array controllers, one port per controller, and map the LUNs to every server by its SAS address. Each LUN then shows once per path.',
    addressComment: '# SAS addresses for the LUN mapping',
  },
  'storage.nvme-host': {
    title: 'Install nvme-cli and give the array the host NQN',
    detail:
      'On every server. The package creates the host NQN; map each server’s NQN to the subsystem on the array, so every server sees the same namespace.',
    nqnComment: '# host NQN for the array’s host mapping',
  },
  'storage.nvme-roce': {
    title: 'Make the storage network lossless for RoCE',
    detail:
      'On the switches: PFC (priority flow control) and ECN for the storage VLAN’s traffic class, on every port of the storage link, the same on both switches. On every server: the storage NICs must show as RDMA devices, and the nvme-rdma module loads at boot.',
    rdmaComment: '# an RDMA device per storage port',
  },
  'storage.nvme-fc': {
    title: 'Zone the FC fabric for NVMe/FC',
    detail:
      'Zone each server’s HBA WWPNs to the array’s NVMe/FC ports on both fabrics, and make sure the HBA driver has FC-NVMe enabled (a driver option on some HBAs). Then map the namespace to every server’s host NQN.',
  },
  'storage.nvme-connect': {
    title: (transport: string) => `Connect the NVMe/${transport} paths, also after a reboot`,
    detail: (paths: number) =>
      `On every server: one discovery entry per path (${paths}), with the portal address the array gives for that path. nvme-cli reads them at boot (nvmf-autoconnect).`,
    titleFc: 'Connect the NVMe/FC paths, also after a reboot',
    detailFc:
      'On every server: once zoned and mapped, NVMe/FC connects by itself, at boot too, through the nvmefc-boot-connections service.',
    connectComment: '# connects every path in discovery.conf',
    listComment: '# the namespace, once per server',
  },
  'storage.nvme-multipath': {
    title: 'Check native NVMe multipath',
    detail:
      'NVMe has its own multipath in the kernel: one device per namespace, every path under it. Do not set up multipath-tools for NVMe; if it runs for other storage, keep it off the NVMe devices (blacklist devnode "^nvme").',
    nativeComment: '# Y = native NVMe multipath',
    pathsComment: (paths: number) => `# ${paths} paths per namespace, all “live”`,
  },
  'storage.nvme-lvm': {
    title: 'Create shared LVM on the namespace',
    detail:
      'On ONE server only, then add the storage as shared. Use the namespace’s stable name (EUI), as the /dev/nvmeXnY numbers differ between servers. Thick LVM — not LVM-thin.',
    euiComment: '# the namespace’s stable name',
  },
  'storage.metro-arrays': {
    title: (feature: string) => `Pair the arrays with ${feature}`,
    other: 'the metro mirroring',
    sites: (siteA: string, siteB: string, a: string, b: string) =>
      `Each server prefers the array in its own room: ${a} the array in room ${siteA}, ${b} the one in room ${siteB} (the host's site or preferred-path setting on the array).`,
    witness: 'the witness',
    detail: (witness: string | null): string =>
      `On the arrays, before any host connects: set up the mirror link between them, create the mirrored LUN or namespace on both, and present it to every server from both arrays with the same identity. ${witness ? `Run ${witness} in a third room, reachable from both arrays and not through either of them.` : 'No witness is planned: decide in advance which array stops when the mirror link fails.'} Then set which array each host prefers.`,
  },
  'storage.metro-alua': {
    title: 'Prefer the paths the array marks best (ALUA)',
    detail:
      'On every server. Path groups by ALUA priority: I/O goes to the preferred array’s paths, the other array’s paths wait in a second group, and return when the preferred array is back. `overrides` takes precedence over the built-in settings for the array.',
    groupsComment: '# two groups per LUN: “active” (preferred array), “enabled” (the other)',
  },
  'storage.metro-ana': {
    title: 'Check the preferred paths (ANA)',
    detail:
      'On every server. NVMe takes the preference from the arrays (ANA): paths to the preferred array are “optimized”, the others “non-optimized”, and native multipath uses the optimized ones.',
    anaComment: '# paths to both arrays: “optimized” to the preferred one',
    policyComment: '# numa or round-robin: either keeps to optimized paths',
  },
  'storage.multipath': {
    title: 'Configure multipath',
    detail: (paths: number) =>
      `Install multipath-tools, add the LUN WWIDs and verify ${paths} active paths per LUN.`,
    detailOneNetwork:
      'Install multipath-tools and add the LUN WWIDs. Both paths go over one network, so with one address on each side only one path shows. Give each path a network of its own first (Networking) for two.',
    detailMetro: (paths: number) =>
      `Install multipath-tools, add the LUN WWIDs and verify ${paths * 2} paths per LUN: ${paths} to each array.`,
    wwidComment: '# WWID',
  },
  'storage.shared-lvm': {
    title: 'Create shared LVM on the multipath device',
    detail: 'On ONE server only, then add the storage as shared. Thick LVM — not LVM-thin.',
  },
  'storage.nas': {
    title: (protocol: string) => `Add the ${protocol} storage`,
    detail: 'Add once at datacenter level; it is mounted on every server automatically.',
  },
  'storage.extra': {
    nasPath:
      '# --export: the path as the NAS shows it; this one is only a suggestion. Make the share there first, for the addresses of the servers',
    nasTitle: (id: string, protocol: string) => `Add ${id}, the ${protocol} share`,
    nasDetail: (holds: string) =>
      `It holds ${holds}. Add it once at datacenter level; every server mounts it automatically.`,
    sanTitle: (id: string, protocol: string) => `Add ${id}, the SAN over ${protocol}`,
    sanDetail: (holds: string, paths: number) =>
      `It holds ${holds}. Present its LUN to every server, with ${paths} path${paths === 1 ? '' : 's'} each, and add the WWID to multipath on every server. Then, on ONE server only, create the volume group and add it as shared storage (thick LVM, not LVM-thin).`,
    sanDetailNvme: (holds: string, paths: number) =>
      `It holds ${holds}. Map the host NQN of every server on the array and connect its ${paths} path${paths === 1 ? '' : 's'} on every server; native NVMe multipath joins them. Then, on ONE server only, create the volume group and add it as shared storage (thick LVM).`,
    zfsTitle: (id: string) => `Create ${id}, a ZFS pool on every server`,
    zfsDetail: (holds: string) =>
      `It holds ${holds}. Create the pool with the same name on every server (or Node → Disks → ZFS), then add the storage once at datacenter level. It is local: HA cannot restart guests from it on another server.`,
    dirTitle: (id: string) => `Create ${id}, a directory storage on every server`,
    dirDetail: (holds: string) =>
      `It holds ${holds}. Create the directory with the same name on every server (or Node → Disks → Directory), then add the storage once at datacenter level. It is local: HA cannot restart guests from it on another server.`,
    lvmTitle: (id: string) => `Create ${id}, an LVM-thin pool on every server`,
    lvmDetail: (holds: string) =>
      `It holds ${holds}. Create the volume group and thin pool with the same names on every server (or Node → Disks → LVM-Thin), then add the storage once at datacenter level. It is local: HA cannot restart guests from it on another server.`,
    systemTitle: (id: string) => `Use ${id} on the boot disks`,
    systemDetail: (holds: string) =>
      `The installer made it on the boot disks of every server. It holds ${holds}. It is local: HA cannot restart guests from it on another server.`,
    everyNode: '# on every server',
    oneNode: '# on ONE server',
    once: '# once, at datacenter level',
    onNodes: (hosts: string) => `on ${hosts}`,
    metaComment: '# leaves room for the pool’s metadata',
  },

  // ---------------------------------------------------------------- ha
  'ha.policy': {
    title: 'Set the HA shutdown policy',
    detail:
      'With "migrate", HA guests are live-migrated away when a server is shut down or rebooted for maintenance.',
  },
  'ha.resources': {
    titleRules: 'Add HA resources and node affinity rules',
    titleGroups: 'Add HA groups and resources',
    detailRules:
      'Proxmox VE 9 replaces HA groups with HA rules: define node/resource affinity under Datacenter → HA → Affinity Rules, then add guests as HA resources. For VMs made here with HA switched on, the resource is added with them.',
    detailGroups: 'Create HA groups for server preferences, then add guests as HA resources.',
  },

  // ---------------------------------------------------------------- backup
  'backup.pbs-install': {
    placement: { vm: 'VM', remote: 'remote site', dedicated: 'dedicated host' },
    title: (placement: string) => `Install Proxmox Backup Server (${placement})`,
    detail:
      'Install from the PBS ISO, configure its repositories like PVE, and create a datastore on fast, preferably SSD-backed storage.',
    detailScript: (store: string) =>
      `Install it from the PBS ISO. Then set up its data disks in the web interface (Administration → Storage / Disks, Directory or ZFS) with the name ${store}, on fast, preferably SSD-backed storage. The backup server script does the rest. A disk that still has old backups is only mounted at \`/mnt/datastore/${store}\`, not created anew: that would erase them.`,
    size: (disk: string, stored: string, data: string, rate: string) =>
      `Size the datastore for about ${disk}: the kept backups hold up to ${stored} for ${data} of data at ${rate} % change per day, and 20 % stay free for garbage collection (upper estimate: one backup a day, no compression counted).`,
    sizeUnknown:
      'Enter the data to back up in the design (Backup step) to get an estimate of the datastore size.',
  },
  'backup.pbs-connect': {
    title: 'Add PBS to the cluster',
    detail:
      'The cluster backs up with an API token that may only write backups to this datastore, never with root.',
    onPbs: '# on the Proxmox Backup Server',
    spaceComment: '# the part of the datastore for this cluster',
    secretComment: '# shows the secret once: keep it in the vault',
    onPve: '# on the first server',
    passwordComment: '# asks for the token secret',
  },
  'backup.encryption': {
    title: 'Encrypt the backups, and keep the key outside the cluster',
    detail:
      'Backups are encrypted on the servers before they leave, so neither the PBS nor the offsite copy can read them. Without the key nothing can be restored: print the paper key and keep it with a copy of the key file in the vault, away from the cluster. If the cluster was lost and is set up again, use the old key instead of a new one: `pvesm set pbs1 --encryption-key <file>`.',
    autogenComment: '# before the first backup',
    paperComment: '# print it and file it',
  },
  'backup.job': {
    title: 'Create the backup job',
    detail: (schedule: string) =>
      `All guests, in snapshot mode (no downtime), at ${schedule}. New guests are included automatically. The retention is kept by the prune job on the PBS.`,
    detailJobs: (n: number) =>
      `${n === 1 ? 'One job' : `${n} jobs`} as in the plan, in snapshot mode (no downtime). A job that lists its guests leaves new ones out until they are added.`,
    detailStorage:
      'Backups to a storage are full copies. There the job itself deletes the old ones.',
    listComment: '# the job and its next run',
  },
  'backup.pbs-maintenance': {
    title: 'Prune, garbage collection and verify on the PBS',
    detail: (encrypt: boolean) =>
      `The prune job keeps the planned retention, garbage collection frees the chunks no backup needs any more, and the verify job reads every new backup once a week to find bit rot${encrypt ? ' (it checks the encrypted chunks without the key)' : ''}.`,
    onPbs: '# on the Proxmox Backup Server',
  },
  'backup.offsite': {
    title: 'Set up the offsite copy',
    detailPbs: (encrypt: boolean) =>
      `The offsite PBS pulls the backups every night with a read-only token, and keeps the same retention${encrypt ? '. The backups stay encrypted there: the second site never sees the data' : ''}.`,
    detailStorage:
      'Have the NAS copy its backups to a second device at the other place (replication or snapshots sent there), and check that they arrive.',
    detailVeeam: 'Create a Veeam backup copy job to the offsite repository.',
    detailOther:
      'Let the backup solution keep a second copy at the other location, and check that it arrives there.',
    onPrimary: '# on the primary PBS: a read-only token for the offsite copy',
    secretComment: '# shows the secret once: keep it in the vault',
    onOffsite: '# on the offsite PBS',
    remoteComment: (ip: string) =>
      `# Configuration → Remotes → Add: name primary, ${ip}, auth ID sync@pbs!offsite, the token secret, the fingerprint`,
  },
  'backup.other': {
    title: (name: string) => `Set up the backups with ${name || 'your backup solution'}`,
    detail:
      'StrataProx does not set this product up. Its manual says how it gets at the guests: through its own connection to Proxmox VE, with an agent inside each guest, or by collecting the files a backup job of Proxmox VE writes to a storage. Put every guest into a job as soon as there are some, and give the product no more rights on the servers than it needs.',
  },
  'backup.veeam': {
    title: 'Connect Veeam Backup & Replication',
    detail:
      'Install the Proxmox VE plug-in on the Veeam server (B&R 12.2+), add the cluster, deploy a worker VM on each server and create backup jobs.',
  },

  // ---------------------------------------------------------------- features
  'features.iommu': {
    title: 'Enable IOMMU and vfio for PCIe passthrough',
    detail:
      'On kernels ≥ 6.8 Intel IOMMU is enabled by default; older setups need intel_iommu=on. Check that the GPU sits in its own IOMMU group, then create a PCI resource mapping (Datacenter → Resource Mappings) for HA/migration-aware assignment.',
    only: (hosts: string) => `Only on ${hosts}: the servers with a card for it.`,
  },
  'features.nested': {
    title: 'Enable nested virtualization',
    detail: 'Usually already on. Give nested-hypervisor guests CPU type "host".',
    checkComment: '# or kvm_amd — expect Y/1',
  },
  'features.lldp': {
    title: 'Let the servers and switches say who they are',
    detail:
      'lldpd tells the switch at each port the name of the server, and learns the name of the switch. With it, the comparison of servers and design sees whether the cables are plugged as planned. LLDP has to be on at the switches too. Some Intel cards (X710 and the like) keep the answers to themselves: ethtool --set-priv-flags <PORT> disable-fw-lldp on.',
    checkComment: '# the switch at each port, after half a minute',
  },
  'features.sdn': {
    title: 'Create SDN zones and VNets',
    detail: (zone: string, zoneId: string, vnets: number) =>
      `Create the ${zone} zone “${zoneId}” and its ${vnets} VNet${vnets === 1 ? '' : 's'} (full commands below, or Datacenter → SDN in the GUI), then Apply. Attach guests to the VNets instead of the bridge with a VLAN tag.`,
  },

  // ---------------------------------------------------------------- validate
  'validate.failover': {
    expect: 'Expect:',
    nothing: 'nothing changes, everything goes on running.',
    on: (host: string) => `# on ${host}`,
    onConsole: (host: string) =>
      `# on ${host}, at its screen or its remote maintenance (management is down)`,
    switch: {
      title: (letter: string) => `Failover test: Switch ${letter} fails`,
      action: (letter: string) =>
        `In a maintenance window, power Switch ${letter} off (or pull all its server cables).`,
      recover: (letter: string, rings: boolean) =>
        `Power Switch ${letter} back on and check that every bond is back on all its ports${rings ? ' and both Corosync links are connected' : ''}.`,
    },
    server: {
      title: (host: string) => `Failover test: ${host} fails`,
      action: (host: string, bmc: boolean) =>
        `${bmc ? `Power ${host} off hard through its BMC` : `Hold the power button of ${host} until it is off`} (not a clean shutdown), and watch from another server.`,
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
    zfsDisk: {
      title: (host: string) => `Failover test: a VM disk (ZFS) on ${host} fails`,
      action: (host: string) =>
        `On ${host}, take one disk of the VMs' ZFS pool offline (or pull it, if it is hot-swap).`,
      recover: (pool: string) =>
        `Afterwards \`zpool online ${pool} <DISK>\` and wait until the resilver has finished.`,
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
    peer: {
      title: (a: string, b: string) => `Failover test: a cable between Switch ${a} and ${b} breaks`,
      action: (a: string, b: string) =>
        `In a maintenance window, pull one cable between Switch ${a} and ${b}. No server reports it, so look at what still answers.`,
      recover: 'Plug it back in, and look at both switches whether the link is up again.',
    },
    controller: {
      title: (id: string) => `Failover test: a controller of ${id} fails`,
      action:
        'In a maintenance window, let the active controller hand over in the web interface of the storage, or pull its cables. Keep a VM on it writing.',
      recover: 'Give it back in the web interface; both controllers must be healthy.',
    },
    bond: {
      title: (link: string, host: string) => `Failover test: a ${link} cable on ${host} fails`,
      action: (link: string, host: string) =>
        `Pull one cable of ${link} on ${host} while a guest on it, or the server itself, keeps pinging out.`,
      recover: (link: string) =>
        `Plug it back in; both ports of ${link} must show \`MII Status: up\` again.`,
    },
    room: {
      title: (room: string) => `Failover test: ${room} fails`,
      action: (room: string, sw: boolean, storage: boolean) =>
        `In a maintenance window, power off everything in ${room} at once: its servers hard through their BMC${sw && storage ? ', its switch and its storage' : sw ? ' and its switch' : storage ? ' and its storage' : ''}. Watch from the other room.`,
      recover: (room: string, ceph: boolean) =>
        `Power ${room} back on, the switch first, then the servers; all must rejoin the cluster${ceph ? ' and `ceph -s` must return to HEALTH_OK' : ''}.`,
    },
    path: {
      title: (host: string) => `Failover test: one path of ${host} to the SAN fails`,
      action: (link: string, host: string) =>
        `Pull the cable of ${link} on ${host} while a VM on the SAN writes, for example copies a large file.`,
      expect:
        'the VM halts for a few seconds at most and goes on; `multipath -ll` shows one path as failed and one as active.',
      recover: (link: string) =>
        `Plug ${link} back in; after about a minute both paths must be active again.`,
    },
    firewall: {
      title: 'Failover test: one firewall fails',
      action:
        'Switch off the firewall that is active, while a guest keeps pinging an address in the internet.',
      recover: 'Switch it on again and wait until both show the same state.',
    },
    mesh: {
      title: (a: string, b: string) => `Failover test: the mesh cable ${a}–${b} fails`,
      action: (a: string, b: string, port: string) =>
        `Pull the mesh cable between ${a} and ${b} (${port} on ${a}).`,
      recover: 'Plug it back in; the direct route must return within seconds.',
    },
  },
  'monitoring.metrics': {
    title: 'Send the figures to the monitoring server',
    detail: (influx: boolean, pbs: boolean) =>
      `Proxmox VE then reports CPU, RAM, storage and network of every server and guest by itself; a tool like Grafana draws the history. ${influx ? 'Create the organisation, the bucket and a token that may only write to it in InfluxDB first. Without a trusted certificate on that server, Proxmox VE sends nothing: use `--influxdbproto http` only in a network you trust.' : 'Graphite has no login: let only the Proxmox servers reach its port.'}${pbs ? ' The Proxmox Backup Server has the same setting of its own (Configuration → Metric Server).' : ''}`,
    checkComment: '# shows the entry; the first figures arrive within a minute',
  },
  'monitoring.agent': {
    title: 'Give the monitoring system read access',
    detail: (server: string) =>
      `Systems like Zabbix, Checkmk or PRTG ask the Proxmox API. They get a user of their own that can see everything but change nothing. The token is shown once: enter it in the monitoring system and keep it in the vault. ${server ? `The firewall lets ${server} reach the API.` : 'No address is entered for the monitoring system, so the firewall blocks it: add it in the design or to the admin sources.'}`,
    roleComment: '# read only',
    tokenComment: '# shows the token once',
  },
  'monitoring.manager-install': {
    title: (vm: boolean): string =>
      vm
        ? 'Install the Proxmox Datacenter Manager in a VM'
        : 'Install the Proxmox Datacenter Manager',
    detail: (vm: boolean, address: string) =>
      `Install it from its ISO (proxmox.com/downloads) with 2 cores, 4 GB RAM and 40 GB of disk or more, ${address ? `with the address ${address}` : 'with an address in the management network'}. ${vm ? 'Take the VM into the backup. If this cluster stands still, the view of the others is gone too, but they run on.' : 'Use two mirrored disks.'} It needs no licence of its own. The web interface is on port 8443.`,
  },
  'monitoring.manager-connect': {
    title: 'Add the cluster to the Datacenter Manager',
    detail: (address: string, pbs: boolean) =>
      `Open it at ${address ? `https://${address}:8443` : 'its address on port 8443'} and add this cluster under Remotes as Proxmox VE, with the address of a server. Compare the fingerprint it shows with the one from the command before you accept it. Afterwards, look whether all servers of the cluster are listed.${pbs ? ' Add the backup server the same way, as Proxmox Backup Server.' : ''} It uses an API token that may manage the servers, so give few people access to it, and only with a second factor. ${address ? `The firewall lets ${address} reach the servers.` : 'No address is entered in the design, so the firewall blocks it once it is on.'}`,
    onServer: '# on the server you enter',
    onPbs: '# on the backup server',
  },
  'monitoring.watch': {
    title: 'Set up what is watched',
    detail:
      'Figures alone help nobody: set an alarm for each line and trigger one of them as a test. The notifications of Proxmox VE report failed jobs; these are for what fills up or wears out slowly.',
    listing: 'What to watch',
    lines: {
      reach: 'server does not answer: at once',
      quorum: 'cluster without quorum, or a Corosync link down: at once',
      space: (percent: number) => `storage above ${percent} % full: plan more space`,
      ram: (ha: boolean): string =>
        ha
          ? 'RAM: the guests no longer fit on the servers left after a failure'
          : 'RAM of a server above 90 %',
      disks: 'SMART errors, or SSD wear above 80 %',
      ceph: 'Ceph not HEALTH_OK for more than 15 minutes',
      backup: 'last good backup of a guest older than 2 days',
      ups: 'UPS on battery, or its battery needs replacing',
      certificate: 'certificate expires in less than 14 days',
    },
  },
  'power.ups': {
    title: 'Shut down in time when the power fails',
    detail: (usb: boolean) =>
      `${usb ? 'One server hears from the UPS over USB and tells the others over the network.' : 'Every server asks the network card of the UPS itself; that card and the switch it is plugged into must be on the UPS too.'} Network UPS Tools (NUT) starts the shutdown when the battery has 10 minutes left. Install it, then put the files below in place and replace everything in angle brackets, then start it.`,
    rooms:
      'While the other room has power, the servers of a room only shut down themselves, and HA moves their guests there first.',
    ha: 'While the power is out, HA must not move guests to servers that are about to stop as well; the script sets that, and it is set back afterwards.',
    sharedNote:
      'The central storage must run longer than the servers: shut it down after them, with the tools of its vendor.',
    lowComment: (minutes: number) => `start the shutdown with ${minutes} minutes of battery left`,
    each: '# on every server',
    eachOf: (hosts: string) => `# on ${hosts}`,
    filesFirst: '# after the files below are in place',
    usbComment: '# the first two only on the server with the USB cable',
    statusComment: (where: string) =>
      `# ${where ? `${where}: ` : ''}OL = on mains, OB = on battery`,
    room: (name: string) => `servers in room ${name}`,
    script: {
      why: (ceph: boolean): string =>
        ceph
          ? 'The script stops the guests first and waits for the other servers, because the guests’ disks need Ceph to the end.'
          : 'A small script tells the cluster before the servers stop.',
      head: 'Called by upsmon when the battery is nearly empty.',
      otherRoom: 'The other room has power: only this server stops, HA moves its guests there.',
      freeze: 'HA keeps the guests where they are until their server is back.',
      remember: 'Remember what runs, to start it again later.',
      stop: 'Stop the guests here, then wait (3 minutes at most) for those on the other servers.',
    },
  },
  'validate.power': {
    title: 'Test the power failure',
    detail: (cluster: boolean, rooms: string[], several: boolean) =>
      `In a maintenance window, before the VMs matter. First pull the mains plug of the UPS for a minute: the status must change to OB and nothing may stop. ${rooms.length > 0 ? `Then shut down ${rooms.length > 1 ? 'one room' : rooms[0]} alone, with its plugs out: its guests must start in the other room. ${rooms.length > 1 ? '' : 'Not the other room: without it the cluster stops. '}At last, ` : several ? 'Do not shut down a single room to try it: this design does not survive that. Then, ' : 'Then, '}with the plugs of all UPSs out, start the real shutdown${cluster ? ' on all servers at the same time' : ''} and measure the time; it must stay well below 10 minutes. If the mains comes back before the battery is empty, the servers stay off: switch them on from their BMC.`,
    runtimeComment: '# seconds the battery lasts at the current load',
    fsdComment: '# on every server: shuts down as if the battery were empty',
    back: '# once the power is back and all servers are up:',
    cephComment: '# all OSDs up; only the noout warning is left',
    policyComment: '# planned restarts move the guests again',
    startComment: '# on every server: starts what ran before',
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
  'security.admins': {
    title: 'Create the admin users',
    detail: (count: number, local: boolean) =>
      `${count > 0 ? 'One named account per person' : 'The design has no names of admins, so only root signs in. For a test lab that is fine: tick it. Otherwise enter the names in the design, Administration step, and run the cluster script again. One named account per person'}, in a group with the Administrator role, so every change in the task log has a name${local ? '' : ' (the accounts come from the directory, which keeps the passwords)'}. root@pam stays for the console and emergencies: a long password, kept in the vault, not used day to day.`,
    realmComment: (realm: string) =>
      `# the realm ${realm} must exist first: Datacenter → Permissions → Realms`,
    groupComments: {
      all: 'Proxmox VE administrators',
      vms: 'People who look after VMs and containers',
      look: 'People who only look',
    },
    rights:
      'Those with fewer rights are in groups of their own: “vm-operators” may do everything with VMs and containers, but change nothing about the servers; “viewers” only look. Somebody who has an account already keeps the rights they have.',
    passwdComment: '# asks for the password: it is never written down',
  },
  'security.2fa': {
    title: 'Add a second factor for every admin and root',
    detail:
      'After the first sign-in, every admin adds TOTP (an authenticator app) or WebAuthn (a security key) under their user menu → TFA, and so does root@pam. Keep the recovery keys in the vault. WebAuthn needs the name the GUI is reached by, once.',
    webauthnComment: '# only for WebAuthn',
    listComment: '# every admin and root@pam has an entry',
  },

  'security.firewall': {
    title: 'Write the firewall rules, switched off',
    detail: (sources: string, byDefault: boolean, cluster: boolean) =>
      `The file below holds an IP set per network and the ports each needs${cluster ? ' (API and SSH between the servers, Corosync, migration, Ceph where planned)' : ''}. The GUI and SSH stay reachable from ${sources}${byDefault ? ' (the management network; set other admin sources in the design, Administration step)' : ''}. It is written with enable: 0, so nothing changes yet; it is switched on later, on the page “Operation”.`,
    statusComment: '# Status: disabled',
  },
  'security.ssh': {
    title: 'Allow SSH with keys only (every server)',
    detail: (cluster: boolean) =>
      `First put the SSH key of every admin on the servers and test it; only then switch the passwords off, with a second session open. root stays allowed with a key${cluster ? ', because the servers reach each other that way (migration, replication, consoles); the keys are shared in the cluster, so copying to one server is enough' : ''}. If a login fails, the console of the server still takes the password. The buttons of StrataProx that ask for the root password no longer work then: it shows the commands to run yourself instead. What is read over a connection goes on.`,
    fromWindows: (key: string, copy: string) =>
      `**From a computer with Windows** there is no \`ssh-copy-id\`. In its PowerShell, first \`${key}\`, then \`${copy}\`. What stands below runs on a server.`,
    copy: '# from the computer of each admin, with their own key',
    tryKey: '# must show the host name without asking for the root password',
    apply: '# on every server',
    check: '# passwordauthentication no; permitrootlogin without-password or prohibit-password',
  },
  'security.syslog': {
    title: 'Send the logs to the log server (every server)',
    detail: (server: string) =>
      `Every server sends a copy of its log to ${server} over TCP 514, sign-ins and started tasks included, and keeps it in a queue while the log server is away. The log server has to accept this and should not be a guest of this cluster. The lines travel unencrypted: use the management network.`,
    journal: '# on every server: hand the journal to rsyslog',
    forward: '# on every server',
    test: '# on every server: the line must arrive at the log server',
  },
  'security.certificate': {
    title: 'Trusted certificate for the web interface (every server)',
    detailAcme:
      'Let’s Encrypt checks the domain through a DNS record, so the servers need not be reachable from the internet. Account and DNS plugin are set up once, the certificate is ordered on every server and renews itself. Server names in certificates are public.',
    detailCustom:
      'Have a certificate issued for the full name of every server, with the whole chain in the file. Copy both files to /root on that server, install them, then delete the key there. Note the expiry date: nothing renews it.',
    account: '# once, on one server; asks for the directory and the terms of Let’s Encrypt',
    plugin: '# once; the file holds the API access to the DNS, delete it afterwards',
    order: '# on every server',
    upload: '# on every server',
    check: '# issuer and expiry date',
  },
  'security.pbs': {
    title: 'Keep the backups out of reach of the cluster',
    detail: (vm: boolean, offsite: boolean) =>
      `Someone who takes over the cluster must not be able to delete the backups. The token of the cluster may only write; pruning runs on the backup server. Give the backup server admin accounts and passwords of its own, not stored on the cluster, with a second factor${offsite ? ', and the offsite backup server different ones again' : ''}.${vm ? ' This backup server is a VM in the cluster, so a cluster admin can delete it with everything on it: only a copy outside the cluster protects against that.' : ''}`,
    onPbs: '# on the Proxmox Backup Server',
    permissions: '# must show Datastore.Backup, but neither Datastore.Prune nor Datastore.Modify',
    others: '# nobody else with more rights than needed',
  },
  'alerts.target': {
    title: 'Set up the notifications',
    detail: (channels: readonly string[], updates: boolean) =>
      `Failed backups, fenced servers, failed replications and mails to root (such as a dying disk) are sent ${channels.map((c) => (c === 'smtp' ? 'by mail' : c === 'gotify' ? 'to Gotify' : 'to the webhook')).join(' and ')}${updates ? ', and pending updates once a day' : ''}. Add the entries below to the end of the files (or create them under Datacenter → Notifications); the passwords and tokens go into the root-only file under priv, in place of the placeholders. Then send a test message.`,
    notAll:
      'Not everybody is told the same: the entries of the rules (matcher) say who hears about what.',
    targetComment: 'StrataProx: alerts for the team',
    errorsComment: 'failed backups, fencing, failed replication',
    systemComment: 'mails to root, such as a dying disk or a ZFS pool with errors',
    updatesComment: 'pending package updates',
    addComment: '# add the entries below to the end of both files',
    webhookName: (name: string) =>
      `Datacenter → Notifications → Add → Webhook: name ${name}, method POST,`,
    webhookGui: [
      'the URL of your chat or ticket system, header Content-Type: application/json,',
      'body e.g. {"text": "{{ title }}: {{ message }}"}; then add the matchers below',
    ],
    ifMissing: '# only if it is not there yet',
    testComment: '# sends a test message',
    appendSuffix: '(add to the end)',
  },
  'alerts.ceph': {
    title: 'Mail Ceph’s health warnings',
    detail:
      'The Proxmox VE notifications do not cover Ceph’s own health. Ceph’s alerts module mails a warning when the health changes, checked every 5 minutes. On a new cluster its script sets it up; on one that runs, run these lines. The password goes in as a placeholder: replace it when you run the line.',
    sslComment: '# the module speaks SSL only, no STARTTLS',
    testComment: '# mails the current health as a test',
  },

  'operate.router-rules': {
    title: 'Keep the networks apart in the firewall',
    detail:
      'VLANs alone do not separate them: the firewall connects them, and only its rules decide what passes. Block the way to the network of the servers first, then allow what is needed one by one, and try it from a device in each network.',
    line: (network: string, servers: string) =>
      `# ${network}: to the internet as needed${servers ? `, not to the servers (${servers})` : ''}`,
  },
  'operate.root-password': {
    title: 'Give every server a root password of its own',
    detail:
      'The installation gave all of them the same one. Set a new one on each server and write it down where the cluster does not take it along. In the web interface: the server → Shell, then `passwd`.',
  },
  'operate.test-message': {
    title: 'Send a test message, and see whether it arrives',
    detail:
      'Everything is set up, but only a message that arrived shows that an alarm would reach you. Under Datacenter → Notifications, choose the target, then Test; or run the lines on any server. If nothing arrives within a few minutes, look into the spam folder, then at the address, the server and the password there.',
    ceph: '# the same for the mails of Ceph',
    cephSsl:
      'Ceph sends its mails by itself, over port 465 with SSL, as it knows no STARTTLS: the mail server has to accept that too.',
  },
  'operate.windows-activation': {
    title: 'Activate the Windows servers',
    ways: {
      oem: 'Install from the vendor’s medium and use the key on the sticker of the server the VM runs on. Some of these media check the vendor and stop in a VM: Proxmox VE can show the VM the vendor of the real server (VM → Options → SMBIOS settings), which is only right on the server the licence came with.',
      mak: 'Each VM activates once with Microsoft, over the internet or by phone. The key has a limited number of activations; a restored or copied VM can use up another one.',
      kms: 'One or two Windows servers become the KMS host and renew the others, which ask it at least every 180 days. It starts activating servers once 5 have asked. Allow TCP 1688 to it, and do not let the internet reach it.',
      ad: 'Servers in the domain activate themselves as long as they reach a domain controller at least every 180 days. Servers outside the domain need a KMS host or a MAK.',
    },
    avma: 'Automatic activation by the host (AVMA) works only on Hyper-V, not on Proxmox VE.',
    sticker: 'KEY-ON-THE-STICKER',
    host: '# on the KMS host, in PowerShell',
    dc: '# on a domain controller, in PowerShell',
    kmsTool: '# choose KMS, enter the KMS host key of the contract',
    adTool: '# choose Active Directory-Based Activation, enter the KMS host key of the contract',
    everyVm:
      '# in a VM that does not activate itself; GVLK = the public key for its edition, from Microsoft’s list',
    check: '# shows whether it is activated',
    dns: '# must name the KMS host',
  },
  'migrate.inventory': {
    title: (from: string) => `${from}: list the VMs and plan the order`,
    detail: (vms: number) =>
      `One line per VM${vms ? ` (${vms} planned)` : ''}. StrataProx reads the list from the old platform, plans the evenings and has the commands for each VM: VMs & containers → Move VMs here.
- **Network settings:** note them now. The network adapter changes, and they must be entered again.
- **Order:** the unimportant ones first, databases last. VMs that depend on each other move on the same evening.
- **Domain controllers** are not moved but built anew here.`,
    listing: 'List of VMs',
    columns: [
      'VM',
      'system',
      'firmware (BIOS/UEFI) or generation (1/2)',
      'disks (GB)',
      'IP, VLAN',
      'depends on',
      'group',
      'downtime allowed',
      'moved on',
      'checked by',
    ],
    example: ['web1', 'Debian 12', 'UEFI', '40', '10.10.40.21, VLAN 40', 'db1', '1', '1 h', '', ''],
  },
  'migrate.prepare': {
    title: 'VMware: prepare every VM',
    detail: (vsan: boolean, windows: boolean) =>
      `Best in the days before, while the VMs go on running.
- **Backup:** make a last one of each.
- **Snapshots:** delete them, they slow the import down.
- **Addresses:** write down address, gateway and DNS, but leave them in the VM: switched off, it is your way back.${windows ? '\n- **Windows:** install the VirtIO drivers while it still runs.' : ''}
- **Encrypted disks** cannot be imported: remove the encryption policy first.
- **Virtual TPM:** it does not come along. Have the recovery keys ready (BitLocker), or pause the disk encryption in the VM.${vsan ? '\n- **The importer cannot read vSAN:** move the disks to another datastore first (Storage vMotion to NFS or local VMFS).' : ''}
- **VMware Tools:** remove them last, right before the VM is shut down. Later it is hard to do.`,
  },
  'migrate.connect': {
    title: 'VMware: add the ESXi host as a source',
    detail: `Once for each ESXi host, by clicking or with the commands below.
1. Open the web interface of Proxmox VE and click “Datacenter”, at the top of the tree on the left.
2. Storage → Add → ESXi
3. ID: \`esxi1\`, for further hosts \`esxi2\` and so on. The commands of StrataProx use this name.
4. Server: the address of the ESXi host itself. Not vCenter, which is much slower.
5. Username \`root\` and its password. Tick “Skip Certificate Verification” if the host has a certificate it made itself.
6. Click “Add”. Below each server on the left, \`esxi1\` appears. Click it: do you see your VMs? Then the way is open.
Tested by Proxmox from ESXi 6.5 to 8.0.`,
    certComment: '# asks for the password; the option is for ESXi’s own certificate',
    listComment: '# lists the VMs it can import',
  },
  'migrate.pilot': {
    title: (from: string) => `${from}: move one unimportant VM as a test`,
    detail: (backup: boolean) =>
      `Do every step with it, and measure the time. Only then set the dates for the others.
- It starts. BIOS stays SeaBIOS, UEFI becomes OVMF.
- It has its network, and a user can sign in.${backup ? '\n- It is in the next backup and can be restored.' : ''}`,
  },
  'migrate.waves': {
    title: 'VMware: move the VMs group by group',
    detail: (disks: number, hours: [number, number] | null) =>
      `For each VM:
1. Shut it down in VMware.
2. Select it in the ESXi storage and click Import.
3. Choose storage and network as in the command below, and start the import.
4. Start the VM here.

Keep in mind:
- **Never run a VM on both sides.**
- At most ${disks} disks at the same time, or the ESXi host blocks.${hours ? `\n- Reckon with about ${hours[0]} to ${hours[1]} hours for all the data.` : ''}
- “Live import” starts the VM during the copy and shortens the downtime. If it fails, everything written since is lost, so try it on the test VM first.
- **The way back:** shut it down in Proxmox VE and start it in VMware. Install VMware Tools again if it has no network. What changed since is lost.`,
    importComment: '# the same on the command line, names from the list above',
  },
  'migrate.after': {
    title: 'VMware: finish every VM',
    detail: (windows: boolean, ha: boolean, backup: boolean) =>
      `For each VM, once it runs here:
- Enter the network settings again. The adapter has a new name and MAC address: adjust DHCP reservations.
- Install the QEMU guest agent.${windows ? '\n- For Windows, tick “Prepare for VirtIO-SCSI” in the import window (tab “Advanced”), so that it starts for sure. Change the disk to VirtIO afterwards.' : ''}${ha ? '\n- Add the VM to HA.' : ''}${backup ? '\n- Check that it is in the next backup.' : ''}
- Have someone who uses it confirm that it works.`,
    agentComment: '# the agent must also be installed in the VM',
    haComment: '# restarts on another server when one fails',
    replicaComment: '# first: a copy on another server, or HA cannot start it there',
  },
  'migrate.finish': {
    title: 'VMware: switch the old environment off',
    detail: `Not in a hurry. The old VMs stay switched off, but are not deleted:
- for at least two weeks,
- and until every moved VM was restored from a new backup once.

Then:
1. Remove the source here, with the command below.
2. Take the hosts out of monitoring, DNS and the old backup jobs.
3. Erase the old disks.
4. Cancel the VMware licences; mind the notice period.
Keep the old backup software if you still need to read old backups.`,
  },

  'migrate.hyperv-prepare': {
    title: 'Hyper-V: prepare every VM',
    detail: (windows: boolean) =>
      `Best in the days before, while the VMs go on running. The commands below show what is there.
- **Backup:** make a last one of each.
- **Checkpoints:** delete all of them and wait until Hyper-V has merged them, or the disk lacks the newest data.
- **Addresses:** write down address, gateway and DNS, but leave them in the VM: switched off, it is your way back.
- **Generation:** note it. 1 starts with BIOS, 2 with UEFI.
- **Dynamic memory:** note the most it may use. Here it gets that much, or less as minimum.
- **Hyper-V Replica:** end it for a VM before it moves.
- **Virtual TPM:** it does not come along. Have the recovery keys ready (BitLocker), or pause the disk encryption in the VM.
- **Shielded VMs** cannot move this way.${windows ? '\n- **Windows:** install the VirtIO drivers while it still runs. VMs that the host activates (AVMA) lose their activation: have a key ready.' : ''}`,
    where: '# on the Hyper-V host, in PowerShell as administrator',
    checkpoints: '# must be empty',
    allHosts: '# all hosts of a failover cluster, or this one',
  },
  'migrate.hyperv-connect': {
    title: 'Hyper-V: a share for the exported VMs',
    detail: `Proxmox VE has no importer for Hyper-V. So each VM is exported to a folder, and its disks are read from there over the network. You set this up once.
1. Choose a folder with room for at least the largest VM. It may be on any Windows server. In a failover cluster, take one on a cluster volume that every host reaches, such as \`C:\\ClusterStorage\\Volume1\\export\`, instead of \`D:\\export\`.
2. Create a user of its own for it, only for the move.
3. On the Hyper-V host, share the folder for this user: the first commands below.
4. On a Proxmox VE server, add the share: the commands after that. They ask for the password.
5. The last command shows the folder. No error? Then the way is open.`,
    onHyperv: '# on the Hyper-V host, in PowerShell as administrator',
    onServer: '# on a Proxmox VE server; asks for the password',
  },
  'migrate.hyperv-waves': {
    title: 'Hyper-V: move the VMs group by group',
    detail: (hours: [number, number] | null) =>
      `For each VM:
1. In a failover cluster, take it out of the cluster roles, so that no other host starts it.
2. Shut it down and export it.
3. Create an empty VM here, with the same firmware.
4. Import every disk: the first to sata0, further ones to sata1, sata2 and so on.
5. Start it.

Keep in mind:
- **Never run a VM on both sides.**
- The VM is down from the export to the start.${hours ? ` Reckon with about ${hours[0]} to ${hours[1]} hours for all the data, the export and the import together.` : ' The data is copied twice, by the export and by the import.'}
- It starts into the UEFI shell? Add its boot file in the UEFI menu (Esc at the start → Boot Maintenance Manager).
- **The way back:** shut it down in Proxmox VE and start it in Hyper-V. What changed since is lost.`,
    onHyperv: '# on the Hyper-V host, in PowerShell as administrator',
    generation2: '# on a Proxmox VE server: generation 2 (UEFI)',
    generation1: '# or generation 1 (BIOS)',
    disks: '# then for both; the network above is the first one of the design',
  },
  'migrate.hyperv-after': {
    title: 'Hyper-V: finish every VM',
    detail: (windows: boolean, ha: boolean, backup: boolean) =>
      `For each VM, once it runs here:
- Enter the network settings again. The adapter has a new name and MAC address: adjust DHCP reservations.
- Install the QEMU guest agent.${windows ? '\n- Windows: change the disk from SATA to VirtIO. Add a small VirtIO disk first, so that Windows loads the driver.\n- Windows: check the activation.' : ''}${ha ? '\n- Add the VM to HA.' : ''}${backup ? '\n- Check that it is in the next backup.' : ''}
- Have someone who uses it confirm that it works, then delete its export.`,
  },
  'migrate.hyperv-finish': {
    title: 'Hyper-V: switch the old environment off',
    detail: (windows: boolean) =>
      `Not in a hurry. The old VMs stay switched off, but are not deleted:
- for at least two weeks,
- and until every moved VM was restored from a new backup once.

Then:
1. Remove the share here, with the command below, and on the Hyper-V host, with its user.
2. End the failover cluster, if there is one: \`Remove-Cluster -CleanupAD\`
3. Take the hosts out of the domain, monitoring, DNS and the old backup jobs.
4. Erase their disks.
${windows ? 'The Windows licences of the old hosts may be used on the new servers if they are not OEM licences and were not moved within the last 90 days.\n' : ''}Keep the old backup software if you still need to read old backups.`,
  },
  'operate.firewall-check': {
    title: 'Read what the firewall lets through',
    detail:
      'Operation → Today shows from the last read whether it is on; the commands show it on a server. If it is on, read whether the rules still fit, then tick this step. If it is off, do not just switch it on: from then on Proxmox VE blocks everything that comes in to the servers, apart from a few services from their own local network. Write rules for every service and every admin network first, and switch it on only with a console on a server open (IPMI/iDRAC or the screen).',
    statusComment: '# “enabled/running” = it is on',
    rulesComment: '# the rules of the cluster; no such file = none',
    compileComment: '# what it blocks and allows in the end; changes nothing',
  },
  'operate.firewall-on': {
    title: 'Switch the firewall on',
    detail:
      'Once, with a way back: keep a console on the first server open (IPMI/iDRAC or the screen) and an SSH session. Read the compiled rules, switch it on, then check from an admin machine that the GUI and SSH still work, and from any other machine that they do not. The next read of the servers ticks this step.',
    consoleComment: '# keep the console and this SSH session open',
    compileComment: '# the rules it would load: read them first',
    statusComment: '# Status: enabled/running',
    testComment: '# GUI and SSH from an admin machine: still work; from elsewhere: blocked',
    lockedOutComment: '# if you are locked out, on the console:',
  },

  'operate.updates': {
    title: 'Install updates, one server at a time',
    detailHa:
      'Put one server into maintenance mode, so HA moves its guests to the others, update and reboot it, take it out again and wait until everything is healthy before the next one.',
    detailCluster:
      'Move the guests off one server (live migration), update and reboot it, then the next. Without HA nothing moves by itself.',
    detailSingle:
      'Plan a maintenance window: the guests stop while the server reboots after a kernel update.',
    bound: (storages: string) =>
      `Guests with a disk on ${storages} cannot move: tell whoever works with them, shut them down before the restart, and start them again after it.`,
    eachServer: '# on each server in turn',
    nooutComment: '# once, before the first server: no rebalancing while one reboots',
    rebootComment: '# only when a new kernel was installed',
    healthComment: '# before the next server: all OSDs up, only the noout warning is left',
    unsetComment: '# once, after the last server',
  },
  'operate.backup-check': {
    title: 'Check the backups',
    detail:
      'Look at the results of the backup jobs (Datacenter → Backup and the task log): every guest has a recent backup and no job failed.',
    detailOther: (name: string) =>
      `Look at the results of the backup jobs in ${name || 'your backup solution'}: every guest has a recent backup and no job failed.`,
  },
  'operate.pbs-check': {
    title: 'Check the backup server',
    detail:
      'On the Proxmox Backup Server, check that verify jobs pass, garbage collection runs and the datastore has room. Once the backup server is connected too, StrataProx reads this every night.',
  },
  'operate.restore-test': {
    title: 'Test a restore',
    detail:
      'Restore one guest under a spare ID, with its network unplugged so it cannot clash with the original, start it, check its data, and delete it again. Note how long it took.',
    isolateComment: '# copy its net0 line, then add link_down=1',
  },
  'operate.ceph-health': {
    title: 'Check Ceph',
    detail: (safe: string, more: boolean) =>
      `Ceph should be HEALTH_OK; read any warning with \`ceph health detail\`. Keep the data below ${safe} of the usable space, so that Ceph can still make the copies of a failed disk elsewhere${more ? ', or those of a whole server' : ''}.`,
  },
  'operate.disk-health': {
    title: 'Check the disks',
    detail: (zfs: boolean, ceph: boolean) =>
      `SMART health of every disk${zfs ? ', ZFS pools without errors' : ''}${ceph ? ', and Ceph’s view of its devices' : ''}. Replace a disk that reports errors before it fails.`,
    wear: 'On consumer SSDs also the wear: “Percentage Used” on NVMe counts up to 100, the wear values of SATA SSDs usually count down from 100. Plan a replacement from 80 % used.',
  },
  'operate.capacity': {
    title: 'Check the room for a failed server',
    detail: (room: string | null) =>
      room
        ? `HA needs the guests to fit on the remaining servers. Keep the guests’ RAM below ${room}, the room left with the largest server down (at 90 %).`
        : 'HA needs the guests to fit on the remaining servers. Compare the guests’ RAM with what all servers but the largest offer.',
  },
  'operate.lifecycle': {
    title: 'Check the support status',
    detail: (version: number, subscription: boolean) =>
      `${version === 9 ? 'Proxmox had not named an end date for version 9 by December 2026; version 8 ended about three years after its release. ' : ''}Look up when Proxmox VE ${version} stops getting updates (pve.proxmox.com/wiki/FAQ) and plan the upgrade to the next major version in time${subscription ? '; renew the subscriptions' : ''}.`,
  },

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

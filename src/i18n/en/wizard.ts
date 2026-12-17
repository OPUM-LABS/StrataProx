import type { SdnZoneType } from '../../model/schema.ts';
import type { WizardStep } from '../../lib/hashNav.ts';

/** English texts — namespace "wizard". Keys are referenced as t.wizard.<key>. */
export const wizard = {
  cluster: {
    deploymentType: 'Deployment type',
    howManyHosts: 'How many Proxmox VE hosts?',
    standaloneLabel: 'Standalone node',
    standaloneDescription:
      'A single host. No Corosync, no quorum, no live migration between hosts.',
    clusterLabel: 'Multi-node cluster',
    clusterDescription:
      'Hosts joined with pvecm. Shared configuration (pmxcfs), live migration, optional HA.',
    nodeCount: 'Number of nodes',
    nodeCountHintLarge:
      'Large cluster: Corosync needs dedicated, redundant links and careful tuning.',
    nodeCountHintOdd: 'Odd node counts (3, 5, 7…) keep a clear majority without a QDevice.',
    clusterName: 'Cluster name',
    clusterNameHint: 'Max. 15 characters; cannot be changed after creation.',
    highAvailability: 'High availability',
    haRequired: 'High Availability (HA) required',
    haDescription:
      'ha-manager restarts guests on surviving nodes after a node failure. Needs a quorate cluster (≥ 3 votes), fencing via watchdog, and shared or replicated storage.',
    qdeviceAvailable: 'External QDevice / witness available?',
    qdeviceYes: 'Yes, available',
    qdeviceNo: 'No',
    qdeviceHintEven:
      'With an even number of nodes a split leaves both halves without a majority. A small external host running corosync-qnetd (VM elsewhere, Raspberry Pi, PBS host) adds the tie-breaking vote.',
    qdeviceHintOdd:
      'With an odd node count a QDevice is not recommended — it adds no tie-break value.',
    qdeviceAddress: 'Witness (QDevice) IP',
    qdeviceAddressHint: 'Optional. Fills the commands in the QDevice guide and checklist.',
    qdeviceAddressPlaceholder: 'e.g. 10.10.10.5',
    quorumLabel: 'Quorum:',
    quorumVotes: (votes: number, withQDevice: boolean, needed: number) =>
      `${votes} votes${withQDevice ? ' (incl. QDevice)' : ''}, ${needed} needed for quorum — the cluster survives`,
    nodeFailures: (n: number) => `${n} node failure${n === 1 ? '' : 's'}`,
    quorumEnd: '.',
    qdeviceGuide: 'QDevice & 2-node HA guide →',
  },
  network: {
    nicsTitle: 'Physical NICs per node',
    nicsDescription:
      'All nodes are assumed to have the same NICs. Add one row per speed class, e.g. 2× 1 GbE onboard + 2× 10 GbE add-in card.',
    nicCountAria: (row: number) => `Number of NICs in row ${row}`,
    nicSpeedAria: (row: number) => `NIC speed in row ${row}`,
    removeRowAria: (row: number) => `Remove row ${row}`,
    addNicRow: 'Add NIC row',
    nicsPerNode: (n: number) => `${n} NIC${n === 1 ? '' : 's'} per node`,
    switchTitle: 'Switch capabilities',
    vlanLabel: 'VLAN support (IEEE 802.1Q)',
    vlanDescription:
      'Tagged VLANs let several traffic types share a link. Without them every traffic type needs its own NIC.',
    lacpLabel: 'LACP / link aggregation (IEEE 802.3ad)',
    lacpDescription:
      'Enables bond-mode 802.3ad. Without it, bonds fall back to active-backup (failover only).',
    redundantLabel: 'Redundant switches (MLAG / MC-LAG / stacking)',
    redundantDescription:
      'Two switches that can form one LACP bond across both. Removes the switch as a single point of failure.',
    stackTitle: 'Network stack',
    stackLabel: 'Preferred configuration approach',
    linuxLabel: 'Linux bridges & bonds',
    linuxDescription:
      'Classic /etc/network/interfaces (ifupdown2). Simple, well understood, works everywhere.',
    sdnLabel: 'Proxmox SDN',
    sdnDescription:
      'Zones, VNets and subnets managed cluster-wide in the GUI. Still built on bridges/bonds defined per node.',
    jumboLabel: 'Jumbo frames (MTU 9000) for storage traffic',
    jumboDescription:
      'Lower CPU overhead for Ceph/iSCSI/NFS. Must be configured end to end: NICs, bonds, bridges and every switch port.',
    advancedTitle: 'Advanced: addressing & VLANs',
    advancedNote: 'Used for generated configs',
    gateway: 'Default gateway',
    dnsServer: 'DNS server',
    dnsDomain: 'DNS domain',
    dnsDomainHint: 'home.arpa is reserved for home networks (RFC 8375).',
    hostnamePrefix: 'Hostname prefix',
    hostnamePrefixHint: (first: string, last: string) => `Nodes: ${first} … ${last}`,
    firstHost: 'First host address',
    firstHostHint: (range: string) => `Node IPs end in ${range} in every subnet.`,
    colTraffic: 'Traffic',
    colVlanId: 'VLAN ID',
    colSubnet: 'Subnet',
    untagged: 'untagged',
    vlanIdAria: (role: string) => `${role} VLAN ID`,
    subnetAria: (role: string) => `${role} subnet`,
    vlanTableNote:
      'Leave the VLAN ID empty for untagged traffic. Roles that end up on a dedicated NIC ignore the VLAN ID.',
  },
  nicNames: {
    title: 'Interface names (optional)',
    descriptionPve9:
      'Leave empty to keep nic0 … nicN and pin them with pve-network-interface-pinning, or enter the names the nodes already use. They appear in every generated config.',
    descriptionPve8:
      'Enter the names the nodes use (see ip -br link), e.g. eno1 or enp65s0f0np0. Empty rows keep the placeholder nicN.',
    identifyTitle: 'Which port is which? Commands for a freshly installed node',
    identifyIntro:
      'Run on each node after the base installation, before applying the generated config.',
    identifyCommands: [
      '# All interfaces with link state and MAC address',
      'ip -br link',
      '# Network cards in the server, with PCI address and model',
      "lspci | grep -iE 'ethernet|network'",
      '# PCI address behind every interface (which card, which port)',
      'ls -l /sys/class/net/*/device',
      '# Driver, firmware and current speed of one port',
      'ethtool -i eno1',
      "ethtool eno1 | grep -E 'Speed|Link detected'",
      '# Blink the port LED for 10 seconds to find it at the back of the server',
      'ethtool -p eno1 10',
      '# Plug or unplug a cable and watch which interface changes',
      'ip monitor link',
    ].join('\n'),
    namesFor: 'Names for:',
    allNodes: 'All nodes',
    ownNames: ' (own names)',
    nodeNote: (host: string) =>
      `Only names that differ on ${host} — e.g. after a NIC or mainboard change. Empty fields use the name for all nodes (shown greyed out).`,
    colNic: 'NIC',
    colSpeed: 'Speed',
    colUsedFor: 'Used for',
    colNameOn: (host: string) => `Name on ${host}`,
    colNameOnHost: 'Name on the host',
    meshPort: 'Full-mesh port',
    unused: 'unused',
    nameOnNodeAria: (slot: string, host: string) => `Interface name for ${slot} on ${host}`,
    nameAria: (slot: string, speed: string) => `Interface name for ${slot} (${speed})`,
  },
  sdn: {
    title: 'SDN zone & VNets',
    description:
      'Guest networks managed cluster-wide by Proxmox SDN. The commands are generated in the Config preview.',
    zoneType: 'Zone type',
    zoneDescription: {
      vlan: 'Tags guest traffic with 802.1Q VLANs on the VM bridge. Simplest choice when the switches carry the VLANs.',
      vxlan:
        'Layer-2 tunnels between the nodes over the existing network; no switch VLANs needed. Guests need a 50-byte smaller MTU.',
      evpn: 'VXLAN plus BGP-EVPN: routed VNets with an anycast gateway on every node. For larger multi-tenant setups.',
      simple:
        'An isolated bridge per node with optional SNAT. No cross-node traffic — for labs and single hosts.',
    } satisfies Record<SdnZoneType, string>,
    recommended: 'Recommended',
    zoneId: 'Zone ID',
    zoneIdHint: 'Up to 8 lowercase letters/digits.',
    asn: 'BGP AS number',
    asnHint: 'Private range 64512–65534 or 4200000000+.',
    vrfVni: 'VRF VNI',
    vrfVniHint: 'Routes between the VNets; must differ from VNet VNIs.',
    vlanBefore: 'VNets are created on ',
    vlanAfter: '; allow their VLAN tags on the switch ports.',
    tunnelsBefore: 'Tunnels run between the management addresses ',
    tunnelsMtu: '; guest MTU ',
    tunnelsEnd: '.',
    exitNodes: (nodes: string) => ` Exit nodes: ${nodes} (route traffic out of the overlay).`,
    simpleNote: 'Each node gets its own isolated bridge; the gateway lives on the node itself.',
    vnets: 'VNets',
    noVnets: 'No VNets yet — add one for each guest network.',
    addVnet: 'Add VNet',
    vnetId: 'VNet ID',
    vnetDescription: 'Description',
    aliasPlaceholder: 'Servers',
    vni: 'VNI',
    vlanTag: 'VLAN tag',
    subnetOptional: 'Subnet (optional)',
    gateway: 'Gateway',
    gatewayIpamOnly: 'Gateway (IPAM only)',
    removeVnetAria: (n: number) => `Remove VNet ${n}`,
  },
  backup: {
    title: 'Backup',
    solution: 'Backup solution',
    pbsDescription:
      'Native, incremental, deduplicated backups with live-restore and file-level restore.',
    veeamDescription: 'Veeam B&R 12.2+ with the Proxmox VE plug-in; worker VMs run on the cluster.',
    pbsVeeamDescription:
      'PBS for fast operational restores, Veeam for existing enterprise backup policies.',
    noneLabel: 'No backup planned',
    noneDescription: 'Not recommended for anything but throw-away labs.',
    placement: 'PBS placement',
    dedicatedLabel: 'Dedicated server',
    dedicatedDescription: 'Separate physical host — survives a cluster outage.',
    vmLabel: 'VM in this cluster',
    vmDescription: 'Cheap, but lost together with the cluster.',
    remoteLabel: 'Remote / offsite',
    remoteDescription: 'Different site or hosted PBS.',
    offsiteLabel: 'Offsite copy (3-2-1 rule)',
    offsitePbs: 'A second PBS (or tape/S3 target) at another location, fed by PBS sync jobs.',
    offsiteOther: 'Backup copy job to a second location or cloud repository.',
    repoTitle: 'Package repository',
    repoLabel: 'Proxmox VE repository',
    enterpriseLabel: 'Enterprise (subscription)',
    enterpriseDescription:
      'Most thoroughly tested updates and access to support. Recommended for production.',
    noSubLabel: 'No-subscription',
    noSubDescription:
      'Free, publicly available updates; tested less extensively. Fine for labs and homelabs.',
    featuresTitle: 'Optional workloads & features',
    gpuLabel: 'GPU / PCIe passthrough',
    gpuDescription:
      'Needs VT-d/AMD-Vi, clean IOMMU groups and vfio. Guests with passthrough cannot live-migrate.',
    nestedLabel: 'Nested virtualization',
    nestedDescription:
      'Run hypervisors inside VMs (labs, CI). Requires CPU type host, which limits live migration to identical CPUs.',
    vlanAwareLabel: 'VLAN-aware VM bridges',
    vlanAwareDescription:
      'One bridge carries many VLANs; set the VLAN tag per VM NIC instead of one bridge per VLAN.',
  },
  topology: {
    title: 'Live topology',
    collapsedHint: 'Updates as you change options',
    hint: {
      cluster: 'Highlighted: nodes, votes and the quorum witness.',
      network: 'Highlighted: switches and every uplink, coloured by the traffic it carries.',
      storage: 'Highlighted: storage paths, mesh cabling, Ceph and shared storage.',
      backup: 'Highlighted: backup targets and the offsite copy.',
    } satisfies Record<WizardStep, string>,
    diagramAria: (caption: string) => `Topology diagram: ${caption}`,
  },
};

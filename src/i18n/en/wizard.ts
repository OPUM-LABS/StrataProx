import type { PortRole, SdnZoneType } from '../../model/schema.ts';
import type { WizardStep } from '../../lib/routes.ts';

/** English texts — namespace "wizard". Keys are referenced as t.wizard.<key>. */
export const wizard = {
  /** Why an option does nothing with the current choices (v1.13 item 1). */
  uplinks: {
    option: (sw: string, room: string) => `Switch ${sw} · ${room}`,
  },
  inactive: {
    noStorageTraffic: 'No effect here: no storage traffic runs over the network in this plan.',
    hbaOnly:
      'No effect here: the SAN is reached through FC or SAS cards, not over the Ethernet network.',
    fullMesh: 'No effect here: the full mesh already is a storage network of its own.',
    meshNeedsCephOrZfs:
      'No effect here: a full mesh carries Ceph or ZFS replication between the servers; a SAN or NAS needs switched paths.',
    standalone: 'No effect here: a single server has no other server to connect to.',
    sasOneArray:
      'No effect here: a mirrored pair (e.g. HyperMetro) needs the servers on FC or Ethernet, through two switches to both arrays; SAS connects a server straight to one array.',
  },
  cluster: {
    nodeCount: 'Number of nodes',
    nodeCountHintLarge:
      'Large cluster: Corosync needs dedicated, redundant links and careful tuning.',
    nodeCountHintOdd: 'Odd node counts (3, 5, 7…) keep a clear majority without a QDevice.',
    clusterName: 'Cluster name',
    clusterNameHint: 'Max. 15 characters; cannot be changed after creation.',
    haRequired: 'High Availability (HA) required',
    qdeviceAvailable: 'External QDevice / witness available?',
    qdeviceYes: 'Yes, available',
    qdeviceNo: 'No',
    qdeviceHintEven:
      'With an even number of nodes a split leaves both halves without a majority. A small external host running corosync-qnetd (VM elsewhere, Raspberry Pi, PBS host) adds the tie-breaking vote.',
    qdeviceHintOdd: (votes: number) =>
      `Optional with an odd count: the QDevice then holds ${votes} votes (Proxmox's last-man-standing mode). It helps a stretched cluster whose rooms are uneven, e.g. 2 + 1 servers, survive losing either room; otherwise it adds little and becomes a point of failure for quorum.`,
    qdeviceGuide: 'QDevice & 2-node HA guide →',
    qdeviceDualLabel: 'QDevice connected to',
    qdeviceDualDescription:
      'Both picked: a second NIC on the other switch, so a switch failure does not cost the tie-break vote.',
    sites: {
      title: 'Rooms',
      description:
        'A room has its own power and fire protection: a server room, a rack room or a building. Whatever stands in a room fails with it. With servers in rooms A and B the cluster survives losing one room; the QDevice then belongs in room C.',
      namesTitle: 'Names',
      name: (letter: string) => `Room ${letter}`,
      namePlaceholder: (letter: string) =>
        `e.g. ${({ A: 'DC North', B: 'DC South', C: 'Utility room', D: 'Branch office' } as Record<string, string>)[letter] ?? ''}`,
      roomHint: {
        a: 'Servers, switches, storage, backup',
        b: 'Servers, switches, storage, backup',
        c: 'Only for the QDevice',
        d: 'Only for the offsite copy',
      },
      namesHint:
        'Optional. The plan, the diagram and the failure scenarios use the names; left empty, the letter stays. A room counts once something stands in it.',
      roomOption: (name: string) => (name.length === 1 ? `Room ${name}` : name),
      placeTitle: 'What stands where?',
      placeHint:
        'The diagram draws every room in use as an area; a room failure takes everything in it.',
      serversLabel: 'Servers',
      parts: {
        switch: 'Switch',
        switchOf: (letter: string) => `Switch ${letter}`,
        oob: 'Out-of-band switch',
        backup: 'Backup server',
        qdevice: 'QDevice',
        offsite: (room: string) => `Offsite copy (${room})`,
      },
      offsiteBuilding: 'In the building',
      offsiteExternal: 'Outside',
    },
  },
  serverMark: {
    from: 'from server',
    fromTitle: (hosts: string) => `Read from ${hosts}`,
    differs: (hosts: string, count: number, value: string) =>
      `${hosts} ${count === 1 ? 'reports' : 'report'} ${value}`,
  },
  install: {
    question: 'Is Proxmox VE installed on the servers?',
    yes: 'Yes, on every server',
    no: 'Not yet',
    later:
      'The values, files and steps for the installation are in the deployment plan. Come back here afterwards to read the servers.',
    open: 'Open the installation',
  },
  purpose: {
    question: 'What is it for?',
    production: 'Production',
    productionDescription:
      'Others rely on it. A single cable or switch that can stop everything is rated as critical or as a warning.',
    homelab: 'Homelab or testing',
    homelabDescription:
      'Downtime is acceptable. One port, one switch or one boot disk is fine and only noted. Backups and quorum are checked as strictly as in production.',
    onePort: 'One port per server is common in a homelab, but critical in production.',
    itIsHomelab: 'This is a homelab',
  },
  mode: {
    question: 'Are the servers already there?',
    newLabel: 'Plan new infrastructure',
    newDescription: 'For planning or quoting hardware that does not exist yet.',
    existingLabel: 'My servers are already there',
    existingDescription:
      'Read each server first; the design starts from what is installed. For fresh installs; a running cluster begins under Projects → New project.',
  },
  inventory: {
    stepTitle: 'Read your servers',
    railRead: (read: number, planned: number) => `${read} of ${planned} read`,
    open: 'Read from servers…',
    title: 'Read from servers',
    intro:
      'Run the collector once for all servers and load its file here. You see per server what differs from the plan before you apply it: host names and addresses, CPU and RAM, ports and their names, boot and Ceph disks.',
    collected: 'Already collected',
    forget: (host: string) => `Forget the collected data of ${host}`,
    script: 'Collector script',
    steps: {
      run: '1. Run the collector on a server, as root',
      cluster: '# One server of a cluster reads all of them:',
      hosts: '# Before there is a cluster, name the other servers:',
      scriptHint:
        'Copy it to the server, or download it. If yours is older than this version, take this one: it reads more.',
      privacy:
        'It only reads and changes nothing. It writes one file to /root and prints its name: copy that file to this computer. It holds names, addresses, MAC addresses and serial numbers, but no passwords or keys. It is read in your browser only; nothing is uploaded.',
      load: '2. Load its file',
    },
    drop: 'Drop the collector files here (several at once)',
    choose: 'Choose files',
    paste: 'Or paste the output of bash strataprox-collect.sh --stdout',
    pasted: 'Pasted output',
    read: 'Read',
    moreServers: (read: number, planned: number) =>
      `You read ${read} servers, but the plan has ${planned}.`,
    planServers: (n: number) => `Plan ${n} ${n === 1 ? 'server' : 'servers'}`,
    loadAs: 'Load as',
    remove: (name: string) => `Remove ${name}`,
    kind: { change: 'Change', same: 'Matches', note: 'Note' },
    errors: {
      empty: 'The file is empty.',
      notJson:
        'This is not JSON. Load the file the collector wrote, or paste everything it printed with --stdout.',
      project:
        'This is a saved project, not a file read from servers. Open it with “Import…” in the “Projects” menu in the top bar.',
      notCollector: 'This JSON does not come from the StrataProx collector.',
      version:
        'This file comes from another version of the collector. Download the script above again and run it.',
      noNics: 'The file lists no network ports. Did the collector run on the Proxmox server?',
      unreachable: (detail: string) =>
        `The collector could not read this server${detail ? `: ${detail}` : ''}. Check that it is on and reachable over SSH as root, then run it again or run the collector on this server itself.`,
    },
    apply: (n: number) => `Apply ${n} ${n === 1 ? 'change' : 'changes'}`,
    applyAll: (n: number) => `Apply all ${n} servers`,
    nothingToApply: 'Nothing to apply',
    applied: (host: string) => `Applied as ${host}.`,
    close: 'Close',
  },

  compute: {
    description: 'Optional. Leave empty what you do not know yet.',
    hardwareTitle: 'Hardware per server',
    loadTitle: 'Planned load (optional)',
    loadFrom: 'Where does the load come from?',
    fromGuests: 'Sum of the guests',
    fromOwn: 'Own number',
    noGuests: 'No guests yet',
    guestSum: (count: number, cores: number, ram: string) =>
      `${count} ${count === 1 ? 'guest' : 'guests'}: ${cores} vCPUs, ${ram} RAM`,
    guestSumNote:
      'Follows the VMs and containers of this project: running and planned ones, without drafts and without those that are switched off. For a reserve, choose “Own number”.',
    loadNote: 'If known: checks that all guests can run, with HA also when a server fails.',
    cores: 'Cores per CPU',
    coresHint: 'Physical cores as in the data sheet, not threads (Hyper-Threading/SMT).',
    sockets: 'CPUs per server',
    socketsHint: 'Occupied sockets, not cores. Proxmox VE is licensed by them.',
    ram: 'RAM per server (GB)',
    vcpu: 'vCPUs of all guests',
    vcpuHint: 'VMs and containers together.',
    guestRam: 'RAM of all guests (GB)',
    guestRamHint: 'Configured memory, VMs and containers together.',
    unit: 'GB',
  },
  /** The Proxmox subscriptions and what they cost (model/licensing.ts). */
  licensing: {
    description:
      'Every subscription unlocks the enterprise repository: more thoroughly tested updates. All servers of a cluster need the same level.',
    pve: (cpus: number) => `Proxmox VE (for ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'})`,
    pbs: 'Proxmox Backup Server (for 1 server)',
    none: 'None',
    noneDetail: 'No-subscription repository, no support. Fine for labs and homelabs.',
    noTickets: 'Enterprise repository, no support',
    tickets: (n: number | null) => (n === null ? 'Unlimited tickets' : `${n} tickets per year`),
    response: {
      '1d': 'answer in 1 business day',
      '4h': 'critical cases answered in 4 h',
      '2h': 'critical cases answered in 2 h',
    },
    perYear: (price: string) => `${price} / year`,
    free: 'Free',
    costTitle: 'Cost per year',
    /** `cpus` = per server; null = the servers differ, then `sockets` is all of them. */
    pveLine: (servers: number, cpus: number | null, sockets: number, price: string) =>
      cpus === null
        ? `${sockets} CPUs in ${servers} servers × ${price}`
        : `${servers} ${servers === 1 ? 'server' : 'servers'} × ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'} × ${price}`,
    pbsLine: (price: string) => `1 backup server × ${price}`,
    total: 'Total per year',
    asOf: (date: string) =>
      `List prices from proxmox.com as of ${date}, net of VAT. Current prices:`,
    excluded: 'Not included: Veeam, Windows Server (below), and a second PBS for the offsite copy.',
  },
  /** Licences and activation of the Windows Server VMs (model/windowsLicensing.ts). */
  windows: {
    vms: 'Windows Server VMs',
    maxPerServer: 'Most on one server at a time',
    vcpusPerVm: 'vCPUs per VM',
    cals: 'CALs',
    rdsCals: 'RDS CALs',
    hints: {
      vms: '0 = none. Only Windows Server, not Windows 11.',
      maxPerServer:
        '0 = all of them. A limit saves licences, but you must keep to it, e.g. with HA node affinity rules.',
      vcpusPerVm: 'On average. At least 8 are counted per VM.',
      cals: 'One per user or device. 0 = open.',
      rdsCals: 'For remote desktops, on top.',
    },
    channel: 'Kind of licence',
    channels: {
      oem: {
        label: 'OEM / ROK',
        description: 'Bought with the server and bound to it. Key on a sticker.',
      },
      volume: { label: 'Volume licence', description: 'Bought once, without Software Assurance.' },
      subscription: { label: 'Subscription or SA', description: 'Also allows counting by VM.' },
    },
    licences: 'Core licences',
    basis: 'Counted by',
    bases: { cores: 'Physical cores', vms: 'VM' },
    basisNote: 'By VM, the licences may move with the VM inside the cluster.',
    edition: 'Edition',
    cheaper: (from: number) =>
      `By Microsoft’s US list price, Datacenter is cheaper from ${from} Windows VMs per server on. It covers any number.`,
    noCores: 'Enter the cores per CPU above to get the number of licences.',
    total: (n: string) => `${n} core licences`,
    byStandard: (servers: number, cores: string, sets: number, vms: number) =>
      `${servers} ${servers === 1 ? 'server' : 'servers'} × ${cores} cores × ${sets}: Standard covers two VMs each time all cores are licensed, and ${servers === 1 ? `${vms} run here` : `up to ${vms} can run on every server`}.`,
    byDatacenter: (servers: number, cores: string) =>
      `${servers} ${servers === 1 ? 'server' : 'servers'} × ${cores} cores, for any number of VMs.`,
    byVm: (vms: number, cores: number) => `${vms} VMs × ${cores} virtual cores.`,
    activation: 'Activation',
    activations: {
      ad: { label: 'Active Directory', description: 'Servers in the domain activate themselves.' },
      kms: { label: 'KMS host', description: 'Also without a domain. Needs at least 5 servers.' },
      mak: { label: 'MAK', description: 'Each VM once with Microsoft. Good for a few.' },
    },
    access: 'Client access licences (CAL)',
    calType: 'Per',
    calTypes: { user: 'User', device: 'Device' },
    disclaimer:
      'A planning aid: your contract with Microsoft decides. Have the reseller confirm the numbers.',
    guide: 'Windows Server 2025',
    virtualGuide: 'Virtual environments',
  },
  names: {
    title: 'Names',
    question: 'How are your servers and devices called?',
    description: 'One pattern for all of them; the number counts up by itself.',
    pattern: 'Name pattern',
    patternLabel: 'Pattern',
    legend:
      '# is the number, one # per digit: ### gives 001. {type} is the kind of device, {room} the name of its room. Servers are numbered across all rooms.',
    start: 'First server number',
    startHint: 'For example 5 when 1 to 4 are already in use elsewhere.',
    examples: 'Examples:',
    servers: 'Server names',
    own: 'Names of their own',
    ownNote: 'Only for servers that do not follow the pattern. Empty = the name shown.',
    server: (n: number) => `Server ${n}`,
    ownAria: (n: number) => `Own name of server ${n}`,
    devicesOff:
      'Put {type} into the pattern to name switches, storage, backup server and QDevice too, e.g. abc-{type}-###.',
    devices: 'Device names',
    typesNote:
      'The short name replaces {type}. The devices appear with their names in the IP plan, the switch port plan, the diagram and the documents.',
    colType: 'Device',
    colShort: 'Short name',
    colNames: 'Names',
    shortAria: (device: string) => `Short name for ${device}`,
    types: {
      pve: 'Servers',
      pbs: 'Proxmox Backup Server',
      veeam: 'Veeam server',
      nas: 'NAS',
      san: 'SAN',
      sw: 'Switches',
      qdevice: 'QDevice',
    },
  },
  ownServers: {
    reset: 'Same as the others',
    resetAria: (host: string) => `${host}: same as the others`,
    ports: 'Servers with other ports',
    portsNote:
      'Read from the cluster. The fields above count for all other servers; the checks look at every server.',
    link: (name: string, use: string) => `${name}: ${use}`,
    unused: (names: string) => `Not used: ${names}`,
    compute: 'Servers with other hardware',
    computeNote: 'Read from the cluster. The sums and checks count each server with what it has.',
    hardware: (cpus: number, cores: number, ram: number) =>
      `${cpus} × ${cores} cores, ${ram} GB RAM`,
    addresses: 'Servers with addresses of their own',
    addressesNote:
      'Read from the cluster: these do not count up from the first server. The documents and commands use them.',
  },
  ipPlan: {
    title: 'IP plan',
    question: 'Which addresses does everything get?',
    description: 'Used in the generated configs and commands.',
    networks: 'Networks',
    vnetsDefine: 'Defined by the VNets',
    servers: 'Servers',
    serverRange: (range: string) => `Management addresses: ${range}`,
    devices: 'Other devices',
    suggestionNote:
      'A suggestion is free in this plan, but not checked in your network. Until you use it, the commands keep a placeholder.',
    devicesNote: 'Devices you plan later appear here on their own.',
    colDevice: 'Device',
    colNetwork: 'Network',
    colAddress: 'IP address',
    suggestion: (ip: string) => `e.g. ${ip}`,
    addressAria: (device: string) => `IP address of ${device}`,
    useSuggestions: (n: number) => (n === 1 ? 'Use suggestion' : `Use ${n} suggestions`),
  },
  network: {
    nicsDescription:
      'All nodes are assumed to have the same NICs. Add one row per speed class, e.g. 2× 1 GbE onboard + 2× 10 GbE add-in card.',
    nicCountAria: (row: number) => `Number of NICs in row ${row}`,
    nicSpeedAria: (row: number) => `NIC speed in row ${row}`,
    rdmaAria: (row: number) => `NICs in row ${row} support RDMA (RoCE v2)`,
    rdmaHint: 'RDMA-capable NICs (RoCE v2), as NVMe/RoCE needs on the storage link.',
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
    portsPerSwitch: 'Free ports per switch',
    portsPerSwitchHint:
      'Optional. For the servers (and out-of-band ports on these switches); leave empty if not known yet.',
    oobTitle: 'Out-of-band management',
    oobDescription:
      'The BMCs of the servers (iDRAC, iLO, IPMI) and the management ports of storage controllers and switches. Proxmox VE does not need them to run, but they are the way back in when a server’s network is gone.',
    oobLabel: 'Where do the BMCs and management ports go?',
    oobSeparate: 'Management switch of its own',
    oobSeparateDescription: 'A small 1 GbE switch. Stays reachable when a cluster switch fails.',
    oobShared: 'On the cluster switches',
    oobSharedDescription:
      'A VLAN of its own on the switches the servers use. No extra switch, but a failed switch takes the console of the servers on it.',
    oobNone: 'Not planned',
    oobNoneDescription:
      'No out-of-band network. A server without network can then only be fixed on site.',
    oobSubnet: 'Out-of-band subnet',
    oobSubnetHint:
      'Each BMC keeps its server’s host number; other devices take free numbers from .2.',
    oobVlan: 'Out-of-band VLAN',
    oobVlanHint: 'On the cluster switches; empty = untagged.',
    switchCount: 'Number of switches',
    switchCountHint:
      'For the servers. With two, one of them can fail; the plan can place no more than two.',
    lacpTwoSwitches:
      'Bonds use both links at once. With two switches, those must act as one for it: MLAG, MC-LAG or stacking. If yours cannot, switch this off: a bond then uses one link at a time, which works across any two switches.',
    stackTitle: 'Network stack',
    stackLabel: 'Preferred configuration approach',
    linuxLabel: 'Linux bridges & bonds',
    linuxDescription:
      'Guest VLANs set up on each server in /etc/network/interfaces. Simple and enough for a single server.',
    sdnLabel: 'Proxmox SDN',
    sdnDescription:
      'Guest VLANs defined once for the whole cluster and written to every server, so each server offers the same networks. Bonds, bridges and host addresses stay in each server’s file.',
    recommendedCluster: 'Recommended for a cluster',
    recommendedSingle: 'Recommended for one server',
    jumboLabel: 'Jumbo frames (MTU 9000) for storage traffic',
    jumboDescription:
      'Lower CPU overhead for Ceph/iSCSI/NFS. Must be configured end to end: NICs, bonds, bridges and every switch port.',
    gateway: 'Default gateway',
    dnsServer: 'DNS server',
    dnsDomain: 'DNS domain',
    dnsDomainHint: 'home.arpa is reserved for home networks (RFC 8375).',
    firstHost: 'First host address',
    firstHostHint: (range: string) => `Node IPs end in ${range} in every subnet.`,
    colTraffic: 'Traffic',
    colVlanId: 'VLAN ID',
    oneCorosync: 'Corosync runs on one link only, as read from the cluster.',
    addCorosync: 'Plan a second link',
    colSubnet: 'Subnet',
    untagged: 'untagged',
    vlanIdAria: (role: string) => `${role} VLAN ID`,
    subnetAria: (role: string) => `${role} subnet`,
    vlanTableNote:
      'Leave the VLAN ID empty for untagged traffic. Roles that end up on a dedicated NIC ignore the VLAN ID.',
  },
  /** Wizard redesign (v1.2): step intros, outcome chips and step-rail results. */
  guide: {
    intro: {
      servers: 'Read each server once; the answers in the next steps start from what is there.',
      cluster: 'The main questions are open; the rest has a safe default and is folded.',
      network: 'Tell us the ports and switches; the layout follows from them and from the storage.',
      storage: 'Where VM disks live and how the servers boot.',
      backup: 'How you get data back after a mistake or a failure.',
      operations: 'Who looks after it, who hears about failures, and where everything stands.',
    },
    outcome: {
      roomUnknown: 'Enter RAM and cores to see the room for guests',
      roomRam: (gb: string, ha: boolean) =>
        `Room for guests: ${gb} RAM${ha ? ', even with 1 server down' : ''}`,
      roomVcpu: (n: number, perCore: number, ha: boolean) =>
        `Up to ${n} vCPUs (${perCore} per core)${ha ? ', even with 1 server down' : ''}`,
      ramFits: (use: string) => `RAM ${use} used`,
      ramNoFit: (use: string) => `RAM does not fit (${use})`,
      fitsAfterFailure: (use: string) => `Fits with 1 server down (RAM ${use})`,
      noFitAfterFailure: (use: string) => `Does not fit with 1 server down (RAM ${use})`,
      vcpu: (ratio: string) => `vCPU ${ratio}`,
      reserved: (gb: string) => `${gb} per server kept for the host`,
      singleServer: 'Single server: no cluster',
      survives: (n: number) =>
        n === 0
          ? 'A server failure stops the cluster'
          : n === 1
            ? 'Survives 1 server failure'
            : `Survives ${n} server failures`,
      quorum: (q: number, v: number) => `Quorum ${q} of ${v} votes`,
      needsQdevice: 'Needs a QDevice',
      haNeedsCluster: 'HA needs at least 2 servers',
      haRestart: 'VMs restart on another server within ~2 min',
      noHa: 'A failed server stops its VMs until you act',
      bonds: (n: number) => (n === 1 ? '1 bond' : `${n} bonds`),
      corosyncOwn: 'Corosync gets its own port',
      corosyncShared: 'Corosync shares a link',
      storageOwn: 'Storage traffic on its own link',
      storageShared: 'Storage shares the VM link',
      fullMesh: 'Full mesh for storage',
      switchRedundant: 'Survives a switch failure',
      oobPorts: (ports: number) =>
        `${ports} out-of-band port${ports === 1 ? '' : 's'}, addresses in the checklist`,
      oobSeparate: 'Console and power stay reachable when a cluster switch fails',
      oobShared: 'A switch failure also takes the console of the servers on it',
      oobNone: 'A server without network can only be fixed on site',
      switchPorts: (ports: number, switches: number) =>
        `${ports} port${ports === 1 ? '' : 's'} ${switches === 1 ? 'on the switch' : 'per switch'}`,
      switchPortsShort: (needed: number, free: number) =>
        `Needs ${needed} ports, only ${free} free`,
      switchSingle: 'One switch: all servers depend on it',
      noLacp: 'Bonds in active-backup (no LACP)',
      cephUsable: (tb: string) => `${tb} usable`,
      cephCopies: (n: number) => `${n} copies of every block`,
      replicationLoss: 'HA may lose the last minutes of writes',
      replicationCopies: 'Copies to another server every few minutes',
      localDown: 'VMs of a failed server are off until it is back',
      sharedSpof: 'Needs a SAN/NAS with redundant controllers',
      bootSurvives: 'Survives a boot disk failure',
      bootMonitor: 'Monitor the RAID controller',
      bootSingle: 'A boot disk failure stops the server',
      noBackup: 'No way back after deletion or ransomware',
      pbsDedup: 'Deduplicated backups you can verify',
      offsite: '3-2-1: a copy outside the building',
      noOffsite: 'All copies in one building',
    },
    /** What a step still needs, above its questions. */
    status: {
      open: (n: number) =>
        n === 1 ? '1 thing open in this step' : `${n} things open in this step`,
      clear: 'Nothing is open in this step.',
      complete: 'The design is complete: nothing is open.',
      goOn: (step: string, n: number) => `Go on: ${step} (${n} open)`,
      missing: {
        inventory: {
          title: 'Read the servers',
          text: 'The other steps start from what is in them.',
        },
        hardware: {
          title: 'Enter CPU and RAM of the servers',
          text: 'Then you see how much fits, also after a failure.',
        },
        mailto: {
          title: 'Enter who gets the notifications',
          text: 'Without an address nobody hears about a failure.',
        },
      },
      confirm: {
        addresses: {
          title: 'Check the addresses',
          text: 'They are still the examples. They must fit your network before anything is installed.',
          right: 'They are right',
        },
      },
    },
    /** What a change means for an open deployment. */
    drift: {
      go: 'To the deployment',
      none: 'none',
      wrongTitle: 'The open deployment no longer matches this design',
      count: (was: string, now: string) => `Servers: ${was}, now ${now}`,
      cluster: (was: string, now: string) => `Cluster name: ${was}, now ${now}`,
      name: (was: string, now: string) => `Server ${was} is now called ${now}`,
      address: (host: string, was: string, now: string) => `Address of ${host}: ${was}, now ${now}`,
      backup: (was: string, now: string) => `Backup server: ${was}, now ${now}`,
      wrongText:
        'Its scripts refuse to run like this. Put it back as it was, or end the deployment and start a new one.',
      againTitle: (hosts: string) => `The setup of ${hosts} is not up to date any more`,
      againText:
        'The design was changed since, or a newer StrataProx does the setup differently. Do the dry run of the setup script again under “Check or repeat a step”: it shows the difference, or that there is none.',
    },
    /** The card after the last step. */
    overview: {
      title: 'Your design',
      complete: 'Nothing is open. The deployment plan is made from this.',
      open: (n: number) => (n === 1 ? '1 thing is still open.' : `${n} things are still open.`),
      capacity: 'Space for VMs',
      rest: 'Everything not listed here is as StrataProx suggests it.',
    },
    /** A section in one line, while it is folded. */
    summary: {
      none: 'none',
      notGiven: 'not given yet',
      oneRoom: 'everything in one room',
      twoRooms: (a: string, b: string) => `in two rooms: ${a} and ${b}`,
      compute: (sockets: number, cores: number, ram: number) =>
        `${sockets === 1 ? '' : `${sockets}× `}${cores} cores · ${ram} GB RAM per server`,
      noSub: 'without subscription',
      enterprise: (tier: string) => `enterprise repository, ${tier}`,
      vms: (n: number) => (n === 1 ? '1 VM' : `${n} VMs`),
      switches: (n: number) => (n === 1 ? '1 switch' : `${n} switches`),
      asOne: 'act as one (MLAG or stacking)',
      namesAuto: 'nic0, nic1 … set by the script',
      namesGiven: (n: number) => (n === 1 ? '1 name entered' : `${n} names entered`),
      jumbo: 'jumbo frames for storage',
      vnets: (zone: string, n: number) => `${zone} · ${n === 1 ? '1 network' : `${n} networks`}`,
      addresses: (subnet: string, gateway: string) => `${subnet} · gateway ${gateway}`,
      usable: (tb: string) => `${tb} usable`,
      ownNetwork: 'its own network',
      sharedNetwork: 'shares the network of the VMs',
      jobs: (n: number) => (n === 1 ? '1 job' : `${n} jobs`),
      keeps: (n: number) => `keeps ${n} backups`,
      encrypted: 'encrypted',
      data: (tb: string) => `${tb} to back up`,
      upkeep: (updates: string, restore: string) => `updates ${updates} · restore test ${restore}`,
      noAddress: 'no address yet',
      ups: (n: number) => (n === 1 ? '1 UPS' : `${n} UPSs`),
      onlyRoot: 'only root',
      sshPassword: 'SSH with password',
      certificate: (name: string) => `certificate: ${name}`,
    },
    rail: {
      servers: (n: number) => (n === 1 ? '1 server' : `${n} servers`),
      ha: 'HA',
      survives: (n: number) => `survives ${n}`,
      ports: (n: number) => (n === 1 ? '1 port' : `${n} ports`),
      vlans: 'VLANs',
      usable: (tb: string) => `${tb} usable`,
      bootMirror: 'mirrored boot',
      bootHwRaid: 'RAID boot',
      bootSingle: 'single boot disk',
      noBackup: 'No backup',
      offsite: 'offsite copy',
      admins: (n: number) => (n === 0 ? 'only root' : n === 1 ? '1 admin' : `${n} admins`),
    },
    /** Section titles; the question of the same name stands under each. */
    titles: {
      purpose: 'Production or homelab',
      servers: 'Servers & quorum',
      mode: 'New or existing',
      ha: 'High availability (HA)',
      compute: 'CPU & RAM',
      licensing: 'Licences & cost',
      windows: 'Windows Server licences',
      install: 'Installation status',
      ports: 'Network ports',
      switches: 'Switches',
      storage: 'VM storage',
      boot: 'Boot disks',
      backup: 'Backup solution',
      retention: 'Schedule & retention',
      datastore: 'Datastore size',
      operate: 'Maintenance',
      alerts: 'Notifications',
      admins: 'Admin access',
      security: 'Security',
      monitoring: 'Monitoring',
      power: 'Power & UPS',
      migration: 'Moving existing VMs',
    },
    questions: {
      servers: 'How many Proxmox servers?',
      ha: 'Should VMs restart on another server when one fails?',
      haYes: 'Yes, automatically',
      haNo: 'No, I restart them myself',
      ports: 'Which network ports does each server have?',
      switches: 'What can your switches do?',
      storage: 'Where should VM disks live?',
      boot: 'How are the boot disks set up?',
      backup: 'How do you back up?',
      retention: 'When do backups run, and how long are they kept?',
      datastore: 'How big must the datastore be?',
      operate: 'How often is it looked after?',
      alerts: 'Who hears about failures?',
      admins: 'Who manages it, and from where?',
      security: 'How is access hardened?',
      monitoring: 'What records and watches the servers?',
      power: 'What happens in a power failure?',
      migration: 'Where do the VMs come from?',
      compute: 'How much fits on the servers?',
      licensing: 'Which Proxmox subscription, and what does it cost?',
      windows: 'Do Windows Server VMs run here, and which licences do they need?',
    },
  },
  portLayout: {
    description: 'Which port carries which traffic. Ports on the same link are bonded.',
    modeLabel: 'Assignment',
    auto: 'Automatic',
    autoDesc: 'Bonds ports of the same speed and spreads the traffic.',
    manual: 'Manual',
    manualDesc: 'You pick the link for each port; starts from the automatic layout.',
    meshPort: 'Full-mesh port',
    meshTitle: 'Full-mesh ports',
    traffic: 'Traffic',
    carries: (roles: string) => `Carries: ${roles}`,
    noTraffic: 'Carries no traffic.',
    bondMode: 'Bond mode',
    lacp: 'LACP (802.3ad)',
    activeBackup: 'Active-backup',
    switchNoLacp: 'The switch has no LACP.',
    newLink: 'New link / bond',
    summary: (bonds: number, single: number, mesh: boolean) =>
      [
        ...(bonds ? [bonds === 1 ? '1 bond' : `${bonds} bonds`] : []),
        ...(single ? [`${single} standalone`] : []),
        ...(mesh ? ['full mesh'] : []),
      ].join(' · ') || 'no links',
    portsOf: (iface: string) => `Ports of ${iface}`,
    addPort: 'Add port',
    addPortAria: (iface: string) => `Add port to ${iface}`,
    removePortAria: (port: string, iface: string) => `Remove ${port} from ${iface}`,
    noPortsLeft: 'No other ports',
    otherSpeed: 'other speed',
    unassigned: 'unassigned',
    unassignedLabel: 'Unassigned:',
    mixed: (speeds: string) => `${speeds} in one bond: it runs at the slowest port's speed.`,
    singlePort: 'Single port',
    meshMode: 'Direct cables, no switch',
    roleShort: {
      frontend: 'VM (vmbr0)',
      management: 'Mgmt',
      storage: 'Storage',
      cephCluster: 'Ceph cluster',
      corosync: 'Corosync',
    } satisfies Record<PortRole, string>,
    autoTag: (role: string) => `+ ${role} (auto)`,
    autoHint: 'Placed here by the plan because no link carries it on its own.',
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
      'The networks of the virtual machines, defined once for the whole cluster. The servers’ own networks (management, Corosync, storage) are in the IP plan.',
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
    corePeers: 'Core routers (BGP)',
    corePeersHint:
      'Up to 4 addresses, separated by commas. The exit nodes announce the VNet subnets to them. Empty = no peering.',
    coreAsn: 'AS number of the core',
    coreAsnHint: 'Different from the cluster’s = eBGP, the same = iBGP.',
    corePeersError: 'Enter up to 4 IPv4 addresses, separated by commas',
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
    dualUplinkLabel: 'Backup server connected to',
    dualUplinkDescription:
      'Both picked: a second NIC on the other switch, so a switch failure does not cut off the backup server.',
    offsiteLabel: 'Offsite copy (3-2-1 rule)',
    offsitePbs: 'A second PBS (or tape/S3 target) at another location, fed by PBS sync jobs.',
    offsiteOther: 'Backup copy job to a second location or cloud repository.',
    schedule: 'Backup time',
    scheduleHint: 'A Proxmox schedule: 21:00 every day, or mon..fri 22:30.',
    jobs: 'Backup jobs',
    jobsNote:
      'Read from the cluster. A job that lists its guests leaves new ones out until they are added.',
    jobDetail: (storage: string, keep: string) => `To: ${storage} · The job keeps: ${keep}`,
    jobScheduleAria: (n: number) => `Schedule of backup job ${n}`,
    removeJobAria: (n: number) => `Remove backup job ${n}`,
    oneJob: 'Plan one job for all guests',
    retention: 'Keep',
    keep: { last: 'Last', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' },
    span: (points: number, days: number) =>
      `${points} backups, reaching back ${days >= 730 ? `${Math.round(days / 365)} years` : days >= 60 ? `${Math.round(days / 30)} months` : `${days} days`}.`,
    keepAll: 'Nothing is pruned: every backup is kept and the datastore grows without end.',
    encryptLabel: 'Encrypt the backups',
    encryptDescription:
      'On the servers, before they leave. Neither the PBS nor the offsite copy can read them; without the key nothing can be restored.',
    dataTb: 'Data to back up (TB)',
    dataTbHint: 'All guest disks together. Empty: the planned data of the storage.',
    changeRate: 'Change per day (%)',
    changeRateHint: 'Typical: 1–5 %.',
    pbsDiskTb: 'PBS datastore (TB)',
    pbsDiskTbHint: 'Usable space, if known.',
    estimate: (disk: string) => `Plan about ${disk} TB for the datastore.`,
    estimateDetail: (stored: string, data: string, rate: string, points: number) =>
      `${points} backups of ${data} TB at ${rate} % change per day hold up to ${stored} TB; 20 % stay free for garbage collection. An upper estimate: one backup a day, changes spread over the disks, compression not counted.`,
    estimateNoData: 'Enter the data to back up to get an estimate.',
    channel: 'Notification channel',
    channels: {
      smtp: {
        label: 'Email (SMTP)',
        description: 'Through your mail server, with login. Ceph health can be mailed too.',
      },
      gotify: { label: 'Gotify', description: 'Push messages to a Gotify server.' },
      webhook: {
        label: 'Webhook',
        description: 'A chat or ticket system that takes HTTP requests (Teams, Slack, Matrix …).',
      },
      none: {
        label: 'Not now',
        description:
          'Only the default mail to root, sent by the server itself — often never arrives.',
      },
    },
    alertMailto: 'Send to',
    alertMailtoHint: 'A team address rather than one person’s.',
    alertUpdates: 'Also tell about pending updates',
    alertUpdatesDescription: 'A daily note when package updates are waiting.',
    updateEvery: 'Updates',
    updateEveryHint: 'One server at a time, in the page “Operation”.',
    restoreTestEvery: 'Restore test',
    restoreTestEveryHint: 'Restore one guest and check it: the only proof that backups work.',
    admins: 'Admin users',
    adminsHint:
      'One account per person, separated by commas; each gets the Administrator role and a second factor. root stays for the console.',
    realm: 'Realm',
    realmHint: 'pve, or your LDAP/AD realm.',
    adminSources: 'Admin sources',
    adminSourcesHint: (management: string) =>
      `Addresses or subnets allowed to reach the GUI and SSH once the firewall is on, separated by commas. Empty: the management network${management ? ` (${management})` : ''}.`,
    sshLabel: 'SSH with keys only',
    sshDescription:
      'Passwords no longer work for SSH, so they cannot be guessed. The servers keep using their own keys among each other.',
    osdEncryptLabel: 'Encrypt the Ceph disks',
    osdEncryptDescription:
      'A disk that is replaced or stolen cannot be read. The keys are on the monitors, so a whole stolen server is not covered. Costs some CPU.',
    diskEncryptionZfs:
      'Disk encryption is not offered for ZFS: Proxmox calls it experimental, with known problems in replication and snapshots. Self-encrypting disks are an alternative.',
    diskEncryptionLocal:
      'Proxmox VE offers no encryption for local disks. Self-encrypting disks are an alternative.',
    diskEncryptionShared:
      'Disk encryption is set on the SAN or NAS itself; Proxmox does not see it.',
    certificate: 'Certificate of the web interface',
    certificates: {
      'self-signed': { label: 'Proxmox’s own', description: 'Works at once; the browser warns.' },
      acme: {
        label: 'Let’s Encrypt',
        description:
          'Trusted and renewed automatically. Needs a public domain and API access to its DNS.',
      },
      custom: {
        label: 'Your own CA',
        description: 'From your company’s certificate authority; you renew it.',
      },
    },
    syslog: 'Log server',
    syslogHint:
      'IPv4 address, optional. Gets a copy of every server’s log (syslog, TCP 514), so an intruder cannot erase the traces.',
    migration: {
      source: 'Source of the VMs',
      sources: {
        none: { label: 'New VMs', description: 'Nothing has to move.' },
        hyperv: {
          label: 'From Hyper-V',
          description: 'Exported there, the disks are imported here, group by group.',
        },
        vmware: {
          label: 'From VMware',
          description: 'Moved with the importer of Proxmox VE, group by group.',
        },
      },
      vms: 'Number of VMs',
      vmsHint: '0 = not known yet.',
      link: 'Line to the old hosts',
      data: (tb: string, hours: string) =>
        `${tb} TB need at least ${hours} hours over this line; in practice clearly more.`,
      noData: 'Enter the planned data in the Storage step to see how long the copy takes at least.',
      vsan: 'The disks are on vSAN',
      vsanDescription: 'The importer cannot read vSAN: they need a detour over another datastore.',
      windows: 'Windows among them',
      windowsDescription: 'Adds the VirtIO drivers to the steps.',
    },
    power: {
      ups: 'UPS',
      options: {
        none: { label: 'No UPS', description: 'A power failure stops everything hard.' },
        one: { label: 'One', description: 'One power supply on the UPS, one on the mains.' },
        two: { label: 'Two', description: 'Each power supply on its own UPS; one can fail.' },
      },
      perRoom: 'This many in each of the two rooms.',
      connection: 'How the servers hear from it',
      network: 'Network card',
      usb: 'USB to one server',
      connectionHint: 'A network card does not depend on one server running.',
      serverWatts: 'Watts per server',
      serverWattsHint:
        'Under load: as measured, or from the vendor’s power calculator. Empty: size stays open.',
      measured: {
        high: (watts: string, host: string, day: string) =>
          `Highest value so far: ${watts} W on ${host}, watched since ${day}.`,
        grows:
          'StrataProx keeps the highest of all reads. A single read says little: let it watch for a few weeks, or read while the servers are busy.',
        take: (watts: string) => `Take over ${watts} W`,
        below: 'The value above is lower than what was measured.',
        toolMissing: (hosts: string) =>
          `These servers have a management controller, but not the program that asks it: ${hosts}. Install it there, then read again:`,
        silent: (hosts: string) =>
          `These servers do not tell what they draw: ${hosts}. A power meter at the socket does.`,
      },
      otherWatts: 'Other devices (W)',
      otherWattsHint: 'Switches, storage, router; per room.',
      runtime: 'Minutes on battery',
      runtimeHint: 'At full load. The servers need the last 10 to shut down.',
      size: (count: number, va: string) =>
        `${count === 1 ? 'A UPS' : `${count} UPSs, each`} with at least ${va} VA.`,
      sizeOpen: 'Enter the watts per server to get the size.',
    },
    monitoring: {
      system: 'Monitoring system',
      options: {
        none: {
          label: 'None',
          description: 'Only the notifications above and the built-in graphs.',
        },
        influxdb: {
          label: 'InfluxDB',
          description: 'Proxmox sends its figures there, e.g. for Grafana.',
        },
        graphite: { label: 'Graphite', description: 'The same, for an existing Graphite.' },
        agent: {
          label: 'Zabbix, Checkmk, PRTG …',
          description: 'The system asks the Proxmox API, read only.',
        },
      },
      server: 'Address of the system',
      serverHint: 'IPv4. Run it outside this cluster, or it fails with it.',
    },
    featuresTitle: 'Special workloads',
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
    expand: 'Full-width view',
    closeExpanded: 'Close',
    title: 'Live topology',
    show: 'Open the diagram',
    hint: {
      servers: 'No diagram yet: the servers come first.',
      cluster: 'Highlighted: nodes, votes and the quorum witness.',
      network: 'Highlighted: switches and every uplink, coloured by the traffic it carries.',
      storage: 'Highlighted: storage paths, mesh cabling, Ceph and shared storage.',
      backup: 'Highlighted: backup targets and the offsite copy.',
      operations: 'The whole installation, with its rooms.',
    } satisfies Record<WizardStep, string>,
    filterLabel: 'Highlight traffic',
    filterHint: 'Hover or focus a kind of traffic to highlight it; click to keep it highlighted.',
    diagramAria: (caption: string) => `Topology diagram: ${caption}`,
  },
};

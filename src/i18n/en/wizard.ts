// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { PullEffect } from '../../engine/portLanes.ts';
import type { SdnZoneType } from '../../model/schema.ts';
import type { WizardStep } from '../../lib/routes.ts';

/** English texts — namespace "wizard". Keys are referenced as t.wizard.<key>. */
export const wizard = {
  /** Why an option does nothing with the current choices (v1.13 item 1). */
  uplinks: {
    ways: (letters: string, n: number) => (n === 1 ? `Switch ${letters}` : `Switches ${letters}`),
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
    nodeCount: 'Number of servers',
    nodeCountHintLarge:
      'Large cluster: Corosync needs dedicated, redundant links and careful tuning.',
    suggested: {
      one: 'For one server StrataProx suggests ZFS on its own disks, without HA.',
      two: 'For two servers StrataProx suggests ZFS that copies the guests to the other server, and a QDevice as tie-breaker.',
      more: 'From three servers on StrataProx suggests Ceph with HA.',
      follows: 'This follows the number of servers until you choose something else.',
    },
    clusterName: 'Cluster name',
    clusterNameHint: 'Max. 15 characters; cannot be changed after creation.',
    haRequired: 'High Availability (HA) required',
    qdeviceHintEven:
      'With an even number of servers a split leaves both halves without a majority. A small external host running corosync-qnetd (VM elsewhere, Raspberry Pi, PBS host) adds the tie-breaking vote.',
    qdeviceHintOdd: (votes: number) =>
      `Optional with an odd count: the QDevice then holds ${votes} votes (Proxmox's last-man-standing mode). It helps a stretched cluster whose rooms are uneven, e.g. 2 + 1 servers, survive losing either room; otherwise it adds little and becomes a point of failure for quorum.`,
    qdeviceGuide: 'When a QDevice helps, and what two servers need for HA',
    qdeviceGuideText: 'To read; the commands are in the deployment plan',
    qdeviceDualLabel: 'QDevice connected to',
    qdeviceDualDescription:
      'Both picked: a second NIC on the other switch, so a switch failure does not cost the tie-break vote.',
    sites: {
      title: 'Rooms',
      description:
        'A room has its own power and fire protection: a server room, a rack room or a building. Whatever stands in a room fails with it. With servers in rooms A and B the cluster survives losing one room; the QDevice then belongs in room C.',
      name: (letter: string) => `Room ${letter}`,
      namePlaceholder: (letter: string) =>
        `e.g. ${({ A: 'DC North', B: 'DC South', C: 'Utility room', D: 'Branch office' } as Record<string, string>)[letter] ?? ''}`,
      /** The place of the copy, while nobody has given it a name. */
      elsewhere: 'Another place',
      roomOption: (name: string) => (name.length === 1 ? `Room ${name}` : name),
      howMany: 'In how many rooms do the servers stand?',
      howManyHint:
        'Two also when they are two buildings. The switches, the cables, the QDevice and the backup server follow from it. Which device stands where is said under Rooms & power.',
      howManyOf: { one: 'One', two: 'Two' },
      placeTitle: 'What stands where?',
      parts: {
        switch: 'Switch',
        switchOf: (letter: string) => `Switch ${letter}`,
        backup: 'Backup server',
        qdevice: 'QDevice',
        pdm: 'Datacenter Manager',
        router: 'Firewall or router',
        offsite: (room: string) => `Offsite copy (${room})`,
      },
      between: {
        title: 'What connects the two rooms?',
        text: (fibres: number, other: number) =>
          `The plan has ${[fibres ? `${fibres} single fibres` : '', other ? `${other} ${other === 1 ? 'copper or ready-made cable' : 'copper or ready-made cables'}` : ''].filter(Boolean).join(' and ')} between room A and B:`,
        none: 'No cable of the plan goes from one room to the other.',
        line: (n: number, what: string, kind: string) => `${n} × ${what} (${kind})`,
        servers: 'server to switch',
        mesh: 'between the servers',
        ways: {
          direct: {
            label: 'Cables laid straight through',
            text: 'The rooms are close together in one building, and the cables of the plan reach.',
          },
          fibre: {
            label: 'Fibres of the building',
            text: 'A line with patch panels at both ends, as between two buildings.',
          },
          none: { label: 'Nothing yet', text: 'It has to be laid or rented first.' },
        },
        fibres: 'Free single fibres',
        fibresHint: 'As told by whoever looks after the line; empty = not known.',
        less: 'Every server has a cable to both switches, so these cross. Two switches in each room, joined by two or four fibres, need far fewer lines; StrataProx plans two switches in all, so ask your network supplier for it.',
      },
    },
  },
  serverMark: {
    assumed: 'assumed',
    assumedTitle:
      'No server tells this. It is what StrataProx assumes until you confirm or change it.',
    right: 'It is right',
    from: 'from server',
    fromTitle: (hosts: string) => `Read from ${hosts}`,
    differs: (hosts: string, count: number, value: string) =>
      `${hosts} ${count === 1 ? 'reports' : 'report'} ${value}`,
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
    question: 'How far are the servers?',
    /** Where StrataProx can read them itself. */
    bareReadLine: 'Read from a USB stick, or entered by hand',
    bareRead:
      'StrataProx reads their hardware from a USB stick, or you enter it by hand. The same stick installs Proxmox VE later.',
    states: {
      planned: {
        label: 'Not bought yet',
        description:
          'You plan everything and enter the hardware by hand. The servers are on the order list; if some are there already, tick them there.',
        line: 'They go on the order list',
      },
      bare: {
        label: 'There, without Proxmox VE',
        description:
          'Nothing to prepare: enter what you know of their hardware. The deployment plan installs Proxmox VE, then StrataProx compares the real hardware with your design.',
        line: 'You enter their hardware',
      },
      installed: {
        label: 'Proxmox VE is installed',
        description:
          'StrataProx reads the hardware from the servers. The installation drops out of the deployment plan.',
        line: 'StrataProx reads their hardware',
      },
    },
  },
  inventory: {
    stepTitle: 'Read your servers',
    railRead: (read: number, planned: number) => `${read} of ${planned} read`,
    open: 'Read from servers…',
    title: 'Read from servers',
    intro:
      'Read the servers that are there already. You see per server what differs from the plan before you apply it: host names and addresses, CPU and RAM, ports and their names, boot and Ceph disks.',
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
        'It only reads and changes nothing. It writes one file to /root and prints its name: copy that file to this computer. It holds names, addresses, MAC addresses and serial numbers, the names of the accounts and what they may do, the firewall rules and who gets the notifications, but no passwords or keys. On the website your browser reads it and sends it nowhere; a StrataProx of your own keeps what was read on its machine.',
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
        'This is a saved project, not a file read from servers. Open it with Projects → New project → A project file.',
      notCollector: 'This JSON does not come from the StrataProx collector.',
      version:
        'This file comes from another version of the collector. Download the script above again and run it.',
      backupServer: 'This is a backup server, not a server of the cluster.',
      noNics: 'The file lists no network ports. Did the collector run on the Proxmox server?',
      unreachable: (detail: string) =>
        `The collector could not read this server${detail ? `: ${detail}` : ''}. Check that it is on and reachable over SSH as root, then run it again or run the collector on this server itself.`,
    },
    apply: (n: number) => `Apply ${n} ${n === 1 ? 'change' : 'changes'}`,
    applyAll: (n: number) => `Apply all ${n} servers`,
    readAt: (time: string) => `Read on ${time}`,
    kept: 'The plan says the same. The project uses this read now.',
    useRead: 'Use this read',
    olderLeftOut: 'An older read of this server was loaded too. This newer one stays.',
    newerThere: 'The project has a newer read of this server.',
    applied: (host: string) => `Applied as ${host}.`,
    close: 'Close',
  },

  compute: {
    model: 'Server model',
    modelHint: 'For the order list. StrataProx does not check what fits into it.',
    description: 'Leave empty what you do not know yet: it stays an open point until you do.',
    loadFrom: 'Where does the load come from?',
    fromGuests: 'Sum of the guests',
    fromOwn: 'Own number',
    noGuests: 'No guests yet',
    guestSum: (count: number, cores: number, ram: string) =>
      `${count} ${count === 1 ? 'guest' : 'guests'}: ${cores} vCPUs, ${ram} RAM`,
    guestSumNote:
      'Follows the VMs and containers of this project: running and planned ones, without drafts and without those that are switched off. For a reserve, choose “Own number”.',
    cores: 'Cores per CPU',
    coresHint: 'Physical cores as in the data sheet, not threads (Hyper-Threading/SMT).',
    sockets: 'CPUs per server',
    ram: 'RAM per server (GB)',
    vcpu: 'vCPUs of all guests',
    vcpuHint: 'VMs and containers together.',
    count: 'How many VMs will there be?',
    countOwn: 'The sums below are your own, so this number does not change them.',
    countHint: (ram: number, vcpus: number) =>
      `Only if you do not know the sums yet: StrataProx then enters ${ram} GB of RAM and ${vcpus} vCPUs for each, as an office server usually has. Correct the two sums afterwards.`,
    guestRam: 'RAM of all guests (GB)',
    guestRamHint: 'Configured memory, VMs and containers together.',
    unit: 'GB',
  },
  /** What is in the servers (v2.2). */
  hardware: {
    every: 'In every server',
    one: 'In the server',
    offer: (cores: number, ram: number) =>
      `For what is to run, ${cores} cores and ${ram} GB of RAM in each server are enough, also with one server down.`,
    takeOffer: 'Take these',
    everyHint:
      'What is entered here counts for all servers. Where one differs, say so at that server.',
    perServer: 'Server by server',
    coresEach: 'cores each',
    model: 'Model, e.g. vendor and type',
    card: 'Card for passthrough',
    other: 'Differs from the others',
    edit: 'Change its hardware',
    otherOn: (host: string) => `The hardware of ${host} differs from the others`,
    otherIn: 'A server differs …',
    differs: 'differs from the others',
    ports: 'Its network ports differ …',
    cpu: (cpus: number, cores: number) => `${cpus} × ${cores} cores`,
    cpuOpen: 'cores open',
    ramOpen: 'RAM open',
    forGuests: (gb: string) => `${gb} for VMs`,
    found: (names: string) => `Found in it: ${names}`,
    parts: { pve: 'Proxmox VE', zfs: 'ZFS', ceph: 'Ceph', guests: 'for VMs and containers' },
    partsHint:
      'Reckoned with: 4 GB for Proxmox VE, 10 % of the RAM for ZFS (at most 16 GB), 4 GB for each Ceph disk and 2 GB for a monitor.',
  },
  /** What the guests need, and what happens when a server fails (v2.2). */
  load: {
    noHardware: 'Enter the cores and the RAM of the servers above to see what fits on them.',
    of: (used: string, all: string) => `${used} of ${all} planned`,
    room: (all: string) => `room for ${all}`,
    less: (n: string) => `${n} with one server down`,
    perCore: (n: number) => `${n} vCPUs per core`,
    ha: 'Restart VMs on another server when one fails (HA)',
    haHint:
      'The room of one server then has to stay free: the bars above show up to where. Without it, you start the VMs again yourself. HA watches those you choose below, and only helps where their disks are on a storage the other servers reach.',
    watchLabel: 'Which guests high availability watches',
    watch: {
      title: (on: number, all: number) => `Whom does it watch? ${on} of ${all} that can move`,
      all: (n: number) => `Watch the other ${n} as well`,
      bound: (names: string) =>
        `These it cannot start elsewhere, as no other server reaches their disks: ${names}`,
    },
    vmIds: 'Number range of the VMs (optional)',
    vmIdsHint:
      'Proxmox VE gives every VM and container a number, from 100 on. You need a range of its own only with several clusters: then no number exists twice, a VM can move to another cluster, and backups never meet. Guests that are there keep their number.',
    vmIdsExample: 'e.g. 2000-2999',
    from: 'Where do the VMs come from?',
    sources: { none: 'New VMs', vmware: 'VMware', hyperv: 'Hyper-V' },
  },
  /** The Proxmox subscriptions and what they cost (model/licensing.ts). */
  licensing: {
    choose: 'Choose …',
    cpus: (n: number) => `for ${n} ${n === 1 ? 'CPU' : 'CPUs'}`,
    oneServer: 'for 1 server',
    pricesOf: (name: string) => `Prices of ${name}`,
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
    ask: 'Choose one for the servers. “None” is an answer too: then they use the free repository.',
    /** `cpus` = per server; null = the servers differ, then `sockets` is all of them. */
    pveLine: (servers: number, cpus: number | null, sockets: number, price: string) =>
      cpus === null
        ? `${sockets} CPUs in ${servers} servers × ${price}`
        : `${servers} ${servers === 1 ? 'server' : 'servers'} × ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'} × ${price}`,
    pbsLine: (price: string) => `1 backup server × ${price}`,
    total: 'Proxmox per year',
    asOf: (date: string) =>
      `List prices from proxmox.com as of ${date}, net of VAT. Current prices:`,
    excluded:
      'Not included: Veeam or another backup product, Windows Server, whose price depends on your reseller, and a second PBS for the offsite copy.',
  },
  /** Licences and activation of the Windows Server VMs (model/windowsLicensing.ts). */
  windows: {
    none: 'no VMs with it',
    details: 'Details',
    coresOpen: 'cores open',
    onList: (n: number) => `Your list has ${n} with Windows: take over`,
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
    byVm: (vms: number, cores: number) =>
      `${vms === 1 ? '1 VM' : `${vms} VMs`} × ${cores} virtual cores.`,
    activation: 'Activation',
    activations: {
      ad: { label: 'Active Directory', description: 'Servers in the domain activate themselves.' },
      kms: { label: 'KMS host', description: 'Also without a domain. Needs at least 5 servers.' },
      mak: { label: 'MAK', description: 'Each VM once with Microsoft. Good for a few.' },
    },
    access: 'Client access licences (CAL)',
    calType: 'CALs per',
    calTypes: { user: 'User', device: 'Device' },
    disclaimer:
      'A planning aid: your contract with Microsoft decides. Have the reseller confirm the numbers.',
    guide: 'Windows Server 2025',
    virtualGuide: 'Virtual environments',
  },
  names: {
    title: 'Names',
    question: 'What are the servers and the other devices called?',
    patternLabel: 'Name pattern',
    legend:
      '# is the number, one # per digit: ### gives 001. {room} is the name of the room. Servers are numbered across all rooms.',
    start: 'First server number',
    startHint: 'For example 5 when 1 to 4 are already in use elsewhere.',
    examples: 'Examples:',
    servers: 'Servers',
    ownNote: 'A single server gets another name in the list above, with the pencil.',
    server: (n: number) => `Server ${n}`,
    ownAria: (n: number) => `Own name of server ${n}`,
    devices: 'Names of the other devices',
    devicesHow:
      'Type a name for any of them. Some come up only later in the design, such as a NAS. Empty = the grey one from the pattern, or none. The diagram and the racks take names, too: click a device there.',
    noName: 'no name',
    nameOf: (device: string) => `Name of ${device}`,
    name: 'Name',
    count: 'Name them all by a pattern',
    noPattern: 'no names',
    ownPattern: 'Another pattern and short names',
    devicePatternLabel: 'Pattern for devices',
    devicePatternHint:
      '{type} is the short name of the kind from the list below, # the number, {room} the room.',
    typesNote: 'The short name stands for {type}.',
    colType: 'Device',
    colShort: 'Short name',
    colNames: 'Names',
    shortAria: (device: string) => `Short name for ${device}`,
    card: {
      names: 'All names and patterns',
      setting: 'Go to the setting',
      close: 'Close',
    },
    types: {
      pve: 'Servers',
      pbs: 'Proxmox Backup Server',
      veeam: 'Veeam server',
      nas: 'NAS',
      san: 'SAN',
      sw: 'Switches',
      qdevice: 'QDevice',
      pdm: 'Datacenter Manager',
      oob: 'Switch for remote maintenance',
      fc: 'Fibre Channel switches',
      ups: 'UPS',
      fw: 'Firewalls and routers',
      offsite: 'Offsite copy',
      witness: 'Witness of the mirrored SAN',
    },
  },
  ownServers: {
    reset: 'Same as the others',
    resetAria: (host: string) => `${host}: same as the others`,
    resetOne: (host: string) => `${host} same as the others`,
    otherIn: 'A server differs …',
    hasOther: 'has other ports',
    haveOther: 'have other ports',
    portsOf: (hosts: string) => `Ports of ${hosts}`,
    also: 'Same ports in …',
    alsoIn: (hosts: string) => `Same ports as ${hosts} in`,
  },
  addressTable: {
    table: 'All addresses',
    groups: { servers: 'Servers', devices: 'Other devices', oob: 'Remote maintenance' },
    each: 'Each server',
    eachAria: 'Address of each server',
    eachOob: (n: number) => (n === 1 ? '1 port' : `${n} ports`),
    swap: (device: string) => `Swap the two: ${device} gets the other one`,
    noOwnPort: 'No port of its own',
    ownPort: 'A port of its own',
    overOwn: 'over its other ports',
    oobAria: 'Each address of the remote maintenance',
    oobPorts: 'Management controllers and ports',
    serverRange: (from: string, to: string) => `Enter an address from ${from} to ${to}`,
    inUse: (who: string) => `${who} has this address already`,
    like: 'Count it from the first one again',
    likeAria: (host: string) => `${host}: count the address from the first one again`,
    ownNote:
      'A server with an address of its own keeps that number in every other network as well.',
    none: 'No other device has an address yet.',
    open: 'no address yet',
    add: 'Add a device',
    addTitle: 'A device with an address',
    which: 'Which device?',
    another: 'Another device',
    ofDesign: 'In your design',
    name: 'Name',
    namePlaceholder: 'e.g. Printer, access point',
    nameNeeded: 'Enter a name',
    nameAria: (device: string) => `Name of ${device}`,
    inNetwork: 'In which network?',
    otherNetwork: 'In another network',
    free: 'The next address that is free in this plan. It is not checked in your network.',
    save: 'Add',
    cancel: 'Cancel',
    removeAria: (device: string) => `Remove ${device}`,
  },
  ipPlan: {
    networks: 'All networks',
    networksSearch: 'All networks: VLAN, subnet, bridge',
    /** The networks this design needs, one line each. */
    table: {
      groups: {
        servers: 'Networks of the servers',
        vms: 'VLANs for VMs',
        vnets: 'VNets',
        bridges: 'Bridges',
        oob: 'Remote maintenance',
      },
      /** What the lists are. */
      about: {
        servers:
          'The servers have an address of their own in each of these. “On the servers” names the interface that has it: the bridge itself, or a Linux VLAN such as vmbr0.30, which is a VLAN for the server alone. VMs do not use it.',
        vnets:
          'A VNet is a network for VMs, made once for the whole cluster (SDN). In a VM you choose it by its name, and Proxmox VE sets the VLAN. The servers need no address in it.',
        vms: 'Networks for VMs on the bridge: each VM gets the VLAN as a tag at its network card. The servers need no address in it.',
      },
      kinds: { bridge: 'bridge', vlan: 'Linux VLAN', bond: 'bond', port: 'port' },
      onServers: 'On the servers',
      stackSdn: (zone: string) => `SDN, ${zone} zone`,
      stackLinux: 'Linux bridges',
      details: (network: string) => `Settings of ${network}`,
      usesLabel: 'Uses the network of',
      vlanOrTag: 'VLAN / tag',
      remove: (network: string) => `Remove the network ${network}`,
      usesOf: 'uses the network of',
      usesAria: (traffic: string) => `Network that ${traffic} uses`,
      noSecondLink: 'no second link',
      stays: 'Every server needs it, so it cannot be removed.',
      own: 'Own network',
      because: {
        noVlans: (other: string) =>
          `In the network of ${other}: without VLANs the switches cannot tell two networks on one port apart.`,
        mesh: (other: string) => `In the network of ${other}, on the cables between the servers.`,
        noPort: (other: string) => `In the network of ${other}: no further fast port is free.`,
      },
      sameWire: (other: string) =>
        `${other} is untagged on the same port. One port carries only one untagged network, so these addresses would be left out.`,
      sameVlan: (other: string, vlan: number) =>
        `${other} is in VLAN ${vlan} too. Two networks need two VLANs.`,
      useVlan: (vlan: number) => `Use VLAN ${vlan}`,
      share: (other: string) => `Use the network of ${other}`,
    },
    servers: 'Servers',
    devices: 'Addresses of other devices',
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
    bridge: 'Name of the bridge',
    bridgeHint: 'Usually vmbr0. Only change it if your servers call it something else.',
    portsTitle: 'Ports of the servers',
    rdmaHint: 'RDMA (RoCE v2): needed only for NVMe/RoCE storage.',
    nicsPerNode: (n: number) => `${n} port${n === 1 ? '' : 's'} per server`,
    lldpLabel: 'Servers and switches say who they are (LLDP)',
    lldpDescription:
      'Then StrataProx sees after the setup whether every cable is plugged as planned. It installs a small program on the servers that tells the switches their names and versions. Off if your network should not carry that.',
    vlanLabel: 'VLAN',
    vlanDescription:
      'Several networks then share one port. Every managed switch can do this. Without it, each network needs a port of its own.',
    lacpLabel: 'LACP',
    lacpDescription:
      'Two ports then carry traffic together. Without it, the second one only takes over when the first fails.',
    portsPerSwitch: 'Ports of a switch',
    oobTitle: 'Remote maintenance',
    oobDescription:
      'The management ports of the servers (iDRAC, iLO, IPMI), storage systems and switches. Proxmox VE runs without them, but they are the way in when the network of a server is gone.',
    oobSeparate: 'All on one switch',
    /** In the list: a switch the servers are not on. */
    oobAlone: (name: string) => `${name} (no other network of the servers)`,
    oobElse: 'Otherwise',
    oobHint:
      'Best all on one switch that carries nothing else for the servers: it stays reachable when another fails. Spread, a switch that fails takes the console of its servers with it.',
    oobShared: 'Spread over the switches of the servers',
    oobNone: 'Not planned',
    oobPlan: 'Plan it',
    oobNetwork: 'Remote maintenance',
    oobSubnet: 'Subnet',
    oobSubnetHint:
      'Each one ends in the same number as its server; other devices take free numbers from .2.',
    oobRealHint:
      'Enter the addresses they have. What you leave open is not made up in any document.',
    oobUsesLabel: 'Which network',
    oobUses: 'in the network of Management',
    oobUseManagement: 'Use the network of Management',
    oobSame:
      'These are the addresses of the network Management, in another VLAN: the devices would not reach each other.',
    oobBesideHint:
      'In the network of Management each one is 100 or 50 above its server (.11 → .111) where that is free; other devices take free numbers from .2. Enter the real ones where they differ.',
    oobVlan: 'VLAN ID',
    switchCount: 'Number of switches',
    switchCountHint:
      'The servers go to the first two, so that one can fail. What goes to another one, you choose under Server ports.',
    stackLabel: 'How do VMs reach their networks?',
    /** The page in the order somebody stages it (components/wizard/NetworkStep.tsx). */
    blocks: {
      plan: { title: 'Plan', text: 'Networks and addresses, before anything is set up' },
      switches: { title: 'Switches', text: 'Ready before a server is plugged in' },
      servers: { title: 'Servers', text: 'Their ports, bonds and VLANs' },
    },
    linuxLabel: 'On each server (Linux bridges)',
    linuxDescription: 'Simple, and enough for a single server.',
    sdnLabel: 'Once for the cluster (Proxmox SDN)',
    sdnDescription: 'Every server then has the same networks, so a VM can move to any of them.',
    recommendedCluster: 'Recommended for a cluster',
    recommendedSingle: 'Recommended for one server',
    jumboLabel: 'Large packets for storage (jumbo frames, MTU 9000)',
    jumboDescription: 'Less work for the CPU. Every switch port on the way has to allow it.',
    gateway: 'Default gateway',
    dnsServer: 'DNS server',
    timeServers: 'Time servers (NTP)',
    timeServersHint:
      'Cluster and Ceph need the same time on every server. Empty: the servers get it from the internet. Without internet access, enter your own, such as the domain controllers or the firewall. Separate several with commas.',
    timeServersEmpty: 'from the internet',
    dnsDomain: 'DNS domain',
    dnsDomainHint: 'home.arpa is reserved for home networks (RFC 8375).',
    firstHost: 'First address',
    firstHostWrong: (from: string, to: string) =>
      `Enter an address of the management network, from ${from} to ${to}`,
    firstHostHint: (range: string) =>
      `The servers count up from there: they end in ${range} in every network.`,
    colTraffic: 'Network',
    colVlanId: 'VLAN ID',
    oneCorosync: 'Corosync runs on one link only.',
    addCorosync: 'Plan a second link',
    colSubnet: 'Subnet',
    untagged: 'untagged',
    /** Who gives the packets of a network their VLAN. */
    tagBy: {
      label: 'Tag set by',
      hint: 'By the server: its interface is a Linux VLAN such as nic1.10, and the switch port lets the VLAN through with a tag. By the switch: the server sends without a tag, and the switch port puts it into this VLAN (access or native VLAN).',
      server: 'the server (tagged)',
      switch: 'the switch (untagged)',
      number:
        'The VLAN this network is in. As long as the switch sets the tag, the number changes nothing on the servers: it is there for the switch ports and the documents. Leave it empty when you do not know it.',
      gives: (other: string) =>
        `Only one network of a port can be untagged: ${other} then gets a tag.`,
      stays: (other: string) =>
        `${other} is untagged on this port without a number. Give it one first, then it can get a tag.`,
    },
    vlanTableNote:
      'Only the networks this design needs. A network without a VLAN ID is untagged, and nobody has said its number yet. When you remove one, its traffic uses another network. Backups use the management network.',
  },
  /** Wizard redesign (v1.2): step intros, outcome chips and step-rail results. */
  guide: {
    intro: {
      servers:
        'What it is for, which servers there are, what they are called, and how many votes the cluster needs.',
      cluster:
        'What is in the servers, whether everything fits on them, and which licences it takes.',
      network:
        'First the plan of networks and addresses, then the switches, then the ports of the servers.',
      storage: 'Which storages there are, and which disks are in the servers.',
      backup: 'How you get data back after a mistake or a failure.',
      rooms: 'Where everything stands, in which rack, and what happens without power.',
      operations: 'Who looks after it, and who hears about failures.',
    },
    outcome: {
      survivesCephNot: 'A server failure stops part of the data in Ceph',
      haLocal: 'HA has nothing to start: the disks are on one server only',
      haNoMajority: 'HA cannot act: without one server there is no majority',
      switchStops: 'A switch failure stops services',
      offsiteBuilding: 'A second copy, but in the same building',
      offsiteRemote: 'The backups are at another site',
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
      haRestart: 'VMs with HA restart on another server within ~2 min',
      haNobody: 'HA is on, and no guest is chosen for it yet',
      noHa: 'A failed server stops its VMs until you act',
      bonds: (n: number) => (n === 1 ? '1 bond' : `${n} bonds`),
      corosyncOwn: 'Corosync gets its own port',
      corosyncShared: 'Corosync shares a link',
      storageOwn: 'Storage traffic on its own link',
      storageBeside: (others: string) => `Storage shares its link with ${others}`,
      storageShared: 'Storage shares the VM link',
      fullMesh: 'Full mesh for storage',
      switchRedundant: 'Survives a switch failure',
      switchPartly: 'The VMs survive a switch failure, the rest only in part',
      oobPorts: (ports: number) => `${ports} port${ports === 1 ? '' : 's'} for remote maintenance`,
      oobSeparate: 'Console and power stay reachable when a cluster switch fails',
      oobShared: 'A switch failure also takes the console of the servers on it',
      oobNone: 'A server without network can only be fixed on site',
      switchPorts: (ports: number, switches: number) =>
        `${switches === 1 ? '' : 'Up to '}${ports} port${ports === 1 ? '' : 's'} in use ${switches === 1 ? 'on the switch' : 'on one switch'}`,
      switchPortsShort: (needed: number, free: number) =>
        `Needs ${needed} ports, only ${free} free`,
      switchSingle: 'One switch: all servers depend on it',
      assumed: (text: string) => `${text} (assumed)`,
      noLacp: 'Bonds in active-backup (no LACP)',
      space: (plan: string, all: string) => `${plan} to use (of ${all})`,
      cephCopies: (n: number) => `${n} copies of every block`,
      replicationLoss: 'HA may lose the last minutes of writes',
      replicationCopies: 'Copies to another server every few minutes',
      localDown: 'VMs of a failed server are off until it is back',
      copiesUnknown: 'Whether they are copied to another server is not known',
      sharedSpof: 'Needs a SAN/NAS with redundant controllers',
      bootSurvives: 'Survives a boot disk failure',
      bootMonitor: 'Monitor the RAID controller',
      bootSingle: 'A boot disk failure stops the server',
      noBackup: 'No way back after deletion or ransomware',
      pbsDedup: 'Deduplicated backups you can verify',
      otherBackup: 'Backups run outside StrataProx',
      offsite: '3-2-1: a copy outside the building',
      noOffsite: 'All copies in one building',
      fullCopies: 'Every backup is a full copy',
    },
    /** What a step still needs, above its questions. */
    status: {
      open: (n: number) =>
        n === 1 ? '1 thing open in this step' : `${n} things open in this step`,
      also: 'Open besides',
      troubles: (n: number) =>
        `Nothing to enter here, but the servers report ${n === 1 ? 'a problem' : `${n} problems`}`,
      clear: 'Nothing is open in this step.',
      later: 'Go on: what you do not know yet is asked again before anything is set up.',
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
        subscription: {
          title: 'Decide on the Proxmox subscription',
          text: 'It brings the tested packages and support. “None” is an answer too.',
        },
        backupAddress: {
          title: 'Enter the address of the backup server',
          text: 'Then StrataProx sets it up together with the cluster. Without it, the backups are connected by hand afterwards.',
        },
        vmGateway: {
          title: 'Which address has the firewall in the network of the VMs?',
          text: 'It is the gateway of the VMs. The list of addresses lacks it until then. Open the network there and enter it under “Gateway”.',
        },
        ssdClass: {
          title: 'Which class are the SSDs of the VMs?',
          text: 'Ceph and ZFS need enterprise SSDs with power-loss protection. Without the class a supplier offers any.',
        },
        bootClass: {
          title: 'Which class are the SSDs the servers start from?',
          text: 'Proxmox VE writes to them all day. Without the class a supplier offers any.',
        },
        roomDistance: {
          title: 'How far apart are the rooms?',
          text: 'The cables that go from one to the other have no length yet, and nobody can order them like this.',
        },
        roomLink: {
          title: 'Say what connects the two rooms',
          text: 'The plan has cables between them. Between two buildings somebody has to lay or rent them first.',
        },
        mailto: {
          title: 'Enter who gets the notifications',
          text: 'Without an address nobody hears about a failure.',
        },
        gotify: {
          title: 'Enter the address of the Gotify server',
          text: 'Without it nobody hears about a failure.',
        },
      },
      confirm: {
        jacks: {
          title: 'RJ45 or SFP+: which sockets do the 10 GbE ports have?',
          text: 'Planned with SFP+ until somebody says it. A cable for the one does not go into the other.',
        },
        asOne: {
          title: 'Can your switches act as one?',
          text: 'It is planned as if they can. Look for MLAG, MC-LAG or stacking on the data sheet; “No” works with any two switches.',
        },
        addresses: {
          title: 'Which addresses does your network use?',
          text: 'The servers still have those of the example, 10.10.10.0/24. Enter the address of your router: they get theirs beside it.',
          right: 'Take the example',
        },
        dns: {
          title: 'Check the DNS server',
          text: 'It is still the example 10.10.10.1, though your networks have other addresses. Without a DNS server that answers, the servers get no updates.',
          right: 'It is right',
        },
        disks: {
          title: 'Check the disks for the VMs',
          text: 'They are still the examples of a new design. The space, the parts to order and the price come from them.',
          right: 'They are right',
        },
        vms: {
          title: 'Which VMs are to run?',
          text: 'Nobody has said it yet, so nobody knows whether the servers are large enough. Enter the VMs, or what they need in all.',
          right: 'I do not know yet',
        },
        rack: {
          title: 'Is there a rack?',
          text: 'Rails, power cables and power strips come onto the list to order only once this is said.',
          right: 'There is none',
        },
        ports: {
          title: 'Check the network ports of the servers',
          text: 'They are still the examples of a new design. Cables, switches and the use of every port come from them.',
          right: 'They are right',
        },
      },
    },
    /** What a change means for an open deployment. */
    drift: {
      toEnd: 'To “End the deployment”',
      look: 'Do the dry run now',
      none: 'none',
      wrongTitle: 'The open deployment no longer matches this design',
      count: (was: string, now: string) => `Servers: ${was}, now ${now}`,
      cluster: (was: string, now: string) => `Cluster name: ${was}, now ${now}`,
      name: (was: string, now: string) => `Server ${was} is now called ${now}`,
      address: (host: string, was: string, now: string) => `Address of ${host}: ${was}, now ${now}`,
      backup: (was: string, now: string) => `Backup server: ${was}, now ${now}`,
      wrongText:
        'Its scripts refuse to run like this. Put it back as it was, or end the deployment and start a new one.',
      againTitle: (scripts: string) => `Changed since it ran: ${scripts}`,
      againText:
        'The design was changed, or StrataProx was updated. A dry run shows whether anything is different on the server; it changes nothing.',
      script: {
        setup: (host: string) => `the setup script of ${host}`,
        cluster: () => 'the cluster script',
        backup: () => 'the script of the backup server',
      },
      /** Of a deployment by hand. */
      handText: (file: string) =>
        `The design was changed, or StrataProx was updated. Download the script again and run it once more: \`bash ${file}\` shows what is different and changes nothing, with \`--apply\` it makes the changes.`,
      leaves:
        'The cluster script adds what is new. What the design no longer has, it leaves in place: remove that by hand.',
      download: 'Download the script',
      ranAgain: 'It has run again',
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
      networks: (n: number) => (n === 1 ? '1 network' : `${n} networks`),
      none: 'none',
      notGiven: 'not given yet',
      oneRoom: 'everything in one room',
      twoRooms: (a: string, b: string) => `in two rooms: ${a} and ${b}`,
      rooms: (n: number) => `in ${n} rooms`,
      compute: (sockets: number, cores: number, ram: number | string) =>
        `${sockets === 1 ? '' : `${sockets}× `}${cores} cores · ${ram} GB RAM per server`,
      noSub: 'without subscription',
      enterprise: (tier: string) => `enterprise repository, ${tier}`,
      vms: (n: number) => (n === 1 ? '1 VM' : `${n} VMs`),
      switches: (n: number) => (n === 1 ? '1 switch' : `${n} switches`),
      otherPorts: (n: number) =>
        n === 1 ? '1 server has other ports' : `${n} servers have other ports`,
      bonds: (n: number) => (n === 0 ? '' : n === 1 ? '1 bond' : `${n} bonds`),
      asOne: 'act as one (MLAG or stacking)',
      namesAuto: 'nic0, nic1 … set by the script',
      namesGiven: (n: number) => (n === 1 ? '1 name entered' : `${n} names entered`),
      jumbo: 'large packets (MTU 9000)',
      addresses: (subnet: string, gateway: string) => `${subnet} · gateway ${gateway}`,
      ownNetwork: 'has ports of its own',
      besideNetwork: (others: string) => `shares its ports with ${others}`,
      sharedNetwork: 'shares the ports of the VMs',
      jobs: (n: number) => (n === 1 ? '1 job' : `${n} jobs`),
      keeps: (n: number) => `keeps ${n} backups`,
      encrypted: 'encrypted',
      data: (tb: string) => `${tb} to back up`,
      upkeep: (updates: string, restore: string) =>
        `updates ${updates}${restore && ` · restore test ${restore}`}`,
      noAddress: 'no address yet',
      ups: (n: number) => (n === 1 ? '1 UPS' : `${n} UPSs`),
      onlyRoot: 'only root',
      sshPassword: 'SSH with password',
      certificate: (name: string) => `certificate: ${name}`,
    },
    rail: {
      servers: (n: number) => (n === 1 ? '1 server' : `${n} servers`),
      ha: 'HA',
      noHa: 'without HA',
      hardwareOpen: 'CPU and RAM open',
      survives: (n: number) => `survives ${n}`,
      ports: (n: number) => (n === 1 ? '1 port' : `${n} ports`),
      vlans: 'VLANs',
      bootMirror: 'mirrored boot',
      bootHwRaid: 'RAID boot',
      bootSingle: 'single boot disk',
      noBackup: 'No backup',
      offsite: 'offsite copy',
      oneRoom: 'one room',
      twoRooms: 'two rooms',
      rooms: (n: number) => `${n} rooms`,
      racks: (n: number) => (n === 1 ? '1 rack' : `${n} racks`),
      noUps: 'no UPS',
      ups: 'UPS',
      admins: (n: number) => (n === 0 ? 'only root' : n === 1 ? '1 admin' : `${n} admins`),
    },
    /** Section titles; the question of the same name stands under each. */
    titles: {
      networks: 'Networks',
      addresses: 'Addresses',
      purpose: 'Basics',
      servers: 'Servers',
      quorum: 'Votes',
      compute: 'Hardware of the servers',
      load: 'What runs on them',
      licensing: 'Licences',
      ports: 'Server ports',
      storage: 'Storages',
      disks: 'Where the storages are',
      backup: 'Where the backups go',
      retention: 'What is backed up, and when',
      operate: 'Maintenance',
      alerts: 'Who is told what',
      admins: 'Who has access',
      security: 'Protection',
      monitoring: 'Monitoring',
      manager: 'Datacenter Manager',
      switchPorts: 'Switches & cables',
    },
    questions: {
      networks:
        'Which networks are there, with which VLAN and subnet, and who routes between them?',
      addresses: 'Which address does each server and device get?',
      servers: 'How many Proxmox servers?',
      ports: 'Which ports do the servers have, and what does each carry?',
      switchPorts: 'Which switches are there, and what is plugged in where?',
    },
  },
  /** The cables of the ports, in the port picture and on the order list. */
  cable: {
    title: 'Cables of',
    open: 'length open',
    kinds: {
      copper: 'Copper (RJ45)',
      dac: 'DAC (copper, fixed plugs)',
      aoc: 'AOC (fibre, fixed plugs)',
      multimode: 'Fibre, multimode + transceivers',
      singlemode: 'Fibre, single-mode + transceivers',
    },
    short: {
      copper: 'RJ45',
      dac: 'DAC',
      aoc: 'AOC',
      multimode: 'Fibre multimode',
      singlemode: 'Fibre single-mode',
    },
    /** After the connector: `SFP+, DAC`. */
    withModule: 'RJ45 cable with a module (10GBASE-T)',
    row: {
      copper: 'copper cable',
      dac: 'DAC',
      aoc: 'AOC',
      multimode: 'fibre multimode',
      singlemode: 'fibre single-mode',
    },
    copperCat: (cat: string) => `copper cable, Cat ${cat}`,
    kindAria: (name: string) => `Kind of cable: ${name}`,
    lengthAria: (name: string) => `Length in metres: ${name}`,
    tooFar: (m: number) => `At this speed it usually reaches ${m} m.`,
  },
  /** What is plugged in where on the switches. */
  faces: {
    orderRack: 'From top to bottom, as they stand in the rack.',
    orderHere: 'From top to bottom, as you put them.',
    inRack: (rack: string, unit: number) => `${rack}, unit ${unit}`,
    notInRack: 'Has no place in a rack yet',
    toRack: 'Show in the rack',
    higher: (name: string) => `Move ${name} up`,
    lower: (name: string) => `Move ${name} down`,
    rename: (name: string) => `Give ${name} another name`,
    nameDone: 'Done',
    guessed: 'Ports assumed',
    guessedText:
      'StrataProx took ports that would do for this design. Enter above how many your switch has, or say that it has these.',
    guessedRight: 'It has these ports',
    maintained: 'Remote maintenance is plugged in here',
    modules: 'Management ports need modules here',
    portsOf: (name: string) => `${name}: number of ports`,
    countAria: (name: string, row: number) => `${name}: number of ports, block ${row}`,
    speeds: 'Ports by speed',
    selectSpeed: 'Select these ports',
    speedHow:
      'Set the speed in the picture: draw a frame around several ports, or click a single one.',
    speedTouch: (button: string) =>
      `Set the speed in the picture: tap a port, or “${button}” below for more than one.`,
    asOne: 'Acts as one switch with',
    asOneNone: 'none',
    asOneMore: (names: string) => `Also with ${names}.`,
    asOneHint:
      'MLAG or stacking. The two ports of a bond can then go to both and work at once. Otherwise the second one takes over when the first fails, which works with any two switches.',
    /** Before switches go that somebody has set up. */
    going: {
      which: (n: number) => (n === 1 ? 'Which switch goes?' : `Which ${n} switches go?`),
      one: (name: string) => `Remove ${name}?`,
      inUse: (ports: number) =>
        ports === 0
          ? 'Nothing is plugged in.'
          : ports === 1
            ? '1 port in use.'
            : `${ports} ports in use.`,
      lost: (list: string) => `You have set: ${list}.`,
      nothing: 'Nothing was set on it.',
      maintenance: 'Remote maintenance runs over it.',
      needed: 'The design cannot do without this one.',
      parts: {
        name: 'its name',
        ports: 'its ports',
        cables: 'where the cables are plugged in',
        devices: 'devices you added',
        uplinks: 'cables that belong on this one',
        abilities: 'what it can do',
        rack: 'its place in the rack',
        room: 'its room',
        watts: 'its watts',
      },
      after:
        'All of that goes with it, and what was plugged into it is arranged on the others. “Undo” brings it back.',
      remove: (names: string) => (names ? `Remove ${names}` : 'Remove'),
      keep: 'Keep all',
    },
    how: 'Drag a cable to another port, also of another switch, or click a port. On a port in use, the two change places; on another switch, what was there gets a free port. With the keyboard, the arrows go from port to port, and with Shift the cable comes along.',
    howSeveral: (key: string) =>
      `To change several at once, hold ${key} and click them, hold Shift for a range, or draw a frame around them.`,
    several: 'Select several',
    severalHint: 'Each click then selects one more port, and dragging draws a frame.',
    portsTitle: (n: number) => (n === 1 ? '1 port selected' : `${n} ports selected`),
    portsSpeed: 'Speed of these ports',
    different: 'different',
    dragTogether: 'Drag one of the cables, and the others move with it.',
    slowSome: (n: number) =>
      n === 1 ? 'One cable is faster than its port.' : `${n} cables are faster than their ports.`,
    itemsName: (n: number) => (n === 1 ? 'Name of your device' : `Name of your ${n} devices`),
    itemsNumbered: 'They get a number each, in the order of the ports.',
    addItems: (n: number) =>
      n === 1 ? 'Add a device in the free port' : `Add a device in ${n} free ports`,
    removeItems: (n: number) => (n === 1 ? 'Remove your device' : `Remove your ${n} devices`),
    movedMany: (n: number, ports: string) => `${n} cables are now in ports ${ports}`,
    howRead: 'Where a switch says who it is, its real ports are taken over.',
    byYou: 'Arranged by you',
    byYouText: 'The cables stay where you put them.',
    byApp: 'Proposal',
    byAppText:
      'StrataProx arranged the cables; nothing was read from the switch. Every edit can move them to other ports. Keep them, and they stay where they are: before a plan is printed, or once they are plugged in like this.',
    isSo: 'Keep these ports',
    giveBack: 'Let StrataProx arrange it',
    usage: (used: number, all: number, free: number) =>
      `${used} of ${all} ports in use, ${free === 1 ? '1 is' : `${free} are`} free`,
    summary: (used: number, all: number) => `${used} of ${all} ports in use`,
    settings: 'Settings',
    settingsOf: (name: string) => `Ports of ${name}`,
    count: 'Ports',
    name: 'Name before the number',
    nameHint:
      'A block stands apart in the picture and can have a name, as the switch calls its ports: ether, sfp-sfpplus. Empty = only numbers.',
    morePorts: 'More ports to the right',
    block: (ports: string) => `Ports ${ports}`,
    addGroup: 'Add a block of ports',
    removeGroup: (n: number) => `Remove block ${n}`,
    startOver: 'Start over',
    startOverHint: 'Suggested ports, arranged by StrataProx. The devices you added stay.',
    copy: 'Duplicate',
    copyHint:
      'Another switch with the same ports and speeds. Cables, name and your own devices stay here.',
    copyFull: (most: number) => `There are ${most} switches already, more are not possible.`,
    copied: (name: string) => `Another switch like ${name} was added`,
    remove: 'Remove this switch',
    addItem: 'Add a device',
    portAria: (port: string, what: string) => `Port ${port}: ${what}`,
    free: 'free',
    portTitle: (port: string) => `Port ${port}`,
    goesTo: 'In port',
    putHere: 'Plug in here',
    groups: {
      here: 'On this switch already: move it here',
      elsewhere: 'On another switch: bring it here',
      switches: 'Connect to another switch',
      devices: 'One more cable of a device',
    },
    otherEnd: 'The other end is in a free port over there. You can move it there.',
    onSwitch: 'On switch',
    connector: 'Connector',
    itsCable: 'Its cable',
    atServer: 'Show at the server',
    theirCables: 'Cable, for all between these switches',
    slotsOnly: 'From 25 GbE on, switches have slots only.',
    misfit: {
      module: (cable: string, port: string) =>
        `${cable} cable in an ${port} slot: it needs a copper module (RJ45) there.`,
      no: (cable: string, port: string) => `An ${cable} plug does not go into an ${port} port.`,
      optics: (cable: string, port: string) =>
        `A fibre module for ${cable} gives no link in an ${port} port: both ends need the same speed.`,
    },
    noFit: (cable: string, port: string) => `Does not fit: ${cable} into ${port}`,
    needsModuleHere: 'with a copper module',
    portIs: (plug: string) => `This port is ${plug}`,
    cables: (n: number) => `${n} cables`,
    alsoOnOthers: (port: string, n: number) =>
      n === 1
        ? `Move ${port} of the other server too`
        : `Move ${port} of the other ${n} servers too`,
    movedTo: (what: string, sw: string) => `Moved to ${sw}: ${what}.`,
    toPort: (what: string, sw: string, port: string) => `${what} → ${sw}, port ${port}`,
    /** Why a cable cannot be moved to another switch by itself. */
    stays: {
      maintenance: 'Remote maintenance goes to one switch: choose it above',
      switches: 'It connects two switches',
      both: 'It has a cable to each switch, so that one can fail',
      room: 'It goes to the switch in its room: change that under Rooms & power',
      only: 'Only for remote maintenance',
    },
    vlans: {
      title: 'VLANs on the ports',
      line: 'untagged',
      square: 'tagged',
      native: 'untagged, without a number',
      how: 'Click one or more to see only their ports. The colours are set in the table of networks. A cable between two switches shows the VLANs that are needed on both sides. A device StrataProx knows no address of shows none.',
      alsoAlike: (n: number) =>
        `Counts for both ends of the cable, on all ${n} servers that are alike.`,
      oneByOne: 'What runs on the servers is set at one port at a time: select a single one.',
      differ: 'The ports differ: ticked is what all of them have.',
      change: (vlan: string) => `Colour of ${vlan}`,
      usual: (vlan: string) => `Usual colour for ${vlan}`,
      usualShort: 'usual colour',
      color: 'Colour of a VLAN',
      show: 'Show only its ports',
      all: 'Show all',
      onPorts: (n: number) => (n === 1 ? 'on 1 port' : `on ${n} ports`),
    },
    choose: 'Choose …',
    noPort: 'no port yet',
    untagged: (vlan: string) => `untagged ${vlan}`,
    tagged: (vlans: string) => `tagged ${vlans}`,
    itemName: 'Name',
    itemNote: 'Note',
    itemNoteHint: 'For example the room, or the socket in the wall.',
    removeItem: (name: string) => `Remove ${name}`,
    peerTwo:
      'The two switches act as one, and StrataProx plans two cables between them, so that one can fail.',
    peerOne:
      'The two switches act as one, but only over this cable: if it fails, they are two again.',
    peerSecond: 'Plan a second one',
    removeCable: 'Remove this cable',
    slow: (port: string, cable: string) => `The port has ${port}, the cable ${cable}.`,
    noRoom:
      'No free port is fast enough for these and has the right connector. The design check has ways to solve it, or change the ports of the switch:',
    differs: 'The switch says something else, as last read:',
    differsRow: (cable: string, there: string, here: string) =>
      `${cable} is in ${there}, not in ${here}`,
    alone: 'Nothing connects it to the other switches.',
    slower: 'Use slower ports that are free',
    linkIt: 'Plug in a cable to them',
    takeRead: 'Take over what the switch says',
    moved: (cable: string, port: string) => `${cable} is now in port ${port}`,
    portSpeed: 'Speed of this port',
    rows: 'The ports stand in',
    fromTop: 'Two rows, 1 at the top',
    fromBelow: 'Two rows, 1 at the bottom',
    oneRow: 'One row',
    oob: 'Remote maintenance is plugged in here: the management controllers (BMC) of the servers and the management ports of the other devices, all RJ45 with 1 GbE.',
    needsModule:
      'Management ports are RJ45. In an SFP port each needs a module; a small switch for them is the other way.',
    oobGo: 'Use another switch',
  },
  racks: {
    options: {
      none: { label: 'No rack', description: 'On a shelf or a desk, or planned by someone else.' },
      existing: {
        label: 'In a rack that is there',
        description: 'StrataProx looks whether there is room.',
      },
      new: { label: 'In a new rack', description: 'The rack goes on the order list, too.' },
    },
    summary: (racks: number, used: number, units: number) =>
      `${racks === 1 ? '1 rack' : `${racks} racks`} · ${used} of ${units} units in use`,
    unitsFree: (n: number, from: number, to: number) => `${n} units free (${from}–${to})`,
    bandsOff: 'Show every unit',
    bandsOn: (n: number) => `Show ${n} and more free units as one`,
    unitShort: 'U',
    how: 'Drag a device to another place, or click it to change its height and more. Heights are suggestions until you know the models.',
    byApp: 'Arranged by StrataProx',
    byYou: 'Arranged by hand',
    giveBack: 'Let StrataProx arrange it',
    usage: (used: number, units: number) => `${used} of ${units} units in use`,
    freeUnits: (all: number, largest: number) =>
      all === 0
        ? 'No unit is free'
        : `${all} ${all === 1 ? 'unit is' : 'units are'} free${largest < all ? `, at most ${largest} in one piece` : ''}`,
    strips: (count: number, outlets: number) =>
      `${count === 1 ? '1 power strip' : `${count} power strips`}, ${outlets} outlet${outlets === 1 ? '' : 's'} in use${count === 1 ? '' : ' on each'}`,
    name: 'Name of the rack',
    height: 'Height of the rack (units)',
    settingsShort: 'Settings',
    settings: (rack: string) => `Settings of ${rack}`,
    addRack: 'Add a rack',
    removeRack: (rack: string) => `Remove ${rack}`,
    deviceAria: (name: string, rack: string, from: number, to: number) =>
      `${name}, ${rack}, ${from === to ? `unit ${from}` : `units ${from} to ${to}`}`,
    units: 'Height (units)',
    allServers: 'Same height for all servers',
    feeds: 'Power supplies',
    place: 'Place',
    inRack: 'Rack',
    from: (at: number) => `from unit ${at}`,
    up: 'Up',
    down: 'Down',
    moved: (name: string, rack: string, at: number) => `${name} is now in ${rack}, from unit ${at}`,
    noRoom: 'No room for these: add a rack or choose a higher one.',
    own: 'More in the rack',
    ownText:
      'What the design does not know, such as patch panels or devices that are there. It is not ordered. A placeholder stands for what does not belong to this project: it only takes up room, so that you see how much is left.',
    addOwn: 'Add a device',
    addTaken: 'Add a placeholder',
    newTaken: 'Occupied',
    newOwn: 'Patch panel',
    ownName: 'Name',
    remove: (name: string) => `Remove ${name}`,
    orderHint:
      'Rails, power cables and power strips are not on the list: nobody has said whether there is a rack.',
    orderGo: 'Plan the rack',
  },
  guestVlans: {
    title: 'Further networks for VMs',
    add: 'Add a network',
    addSearch: 'Add a network for VMs or for the servers',
    forVms: 'for VMs',
    full: 'No more networks are possible.',
    addVlan: 'VLAN',
    addVnet: 'VNet',
    addHere: (bridge: string) => `on ${bridge}`,
    addBridge: 'for VMs, a network apart with a port of its own or none',
    subnetOpen: 'optional',
    name: 'Name',
    namePlaceholder: 'e.g. Helpdesk',
    remove: (name: string) => `Remove the network ${name}`,
    taken: (by: string, vlan: number, free: number) =>
      `${by} has VLAN ${vlan} already. ${free} is free.`,
    subnetTaken: (by: string) => `${by} has these addresses already`,
    notANetwork: (subnet: string) => `That is one address. The network is ${subnet}`,
    useSubnet: (subnet: string) => `Use ${subnet}`,
    inPve: (name: string) => `In Proxmox VE: ${name}`,
    vlanNeeded: 'A number from 1 to 4094',
    guestsInIt: (guests: string) =>
      `VMs on the servers are in this network: ${guests}. Add a new network, then move them one by one.`,
  },
  /** Linux VLANs: networks of the servers, and what each sits on. */
  serverNets: {
    title: 'Further networks of the servers',
    addSub: 'for the servers: each gets an address in it',
    namePlaceholder: 'e.g. Replication',
    sitsOn: 'Sits on',
    hint: 'It moves on every server. A bridge without a port is not in the list: the servers would not reach each other there.',
    differs: 'differs from server to server',
    free: 'free',
    addresses: (range: string) => `Addresses of the servers: ${range}`,
    isVlan: {
      can: (text: string, on: string, vlan: number) =>
        `${text} is not a bridge but a Linux VLAN: VLAN ${vlan} on ${on}, for the servers.`,
      under: (text: string, on: string, vlan: number) =>
        `${text.split('.')[0]} belongs to the bridge ${on}, so the Linux VLAN sits on that: ${on}.${vlan}.`,
      unknown: (text: string, on: string) =>
        `${text} would be a Linux VLAN, but there is no ${on} on every server.`,
      noPort: (text: string, on: string) =>
        `${text} would be a Linux VLAN, but ${on} has no port on every server. Choose its port first.`,
      router: (text: string, on: string) =>
        `${text} would be a Linux VLAN, but the cable of ${on} goes to the internet router: the servers would not reach each other there.`,
      taken: (text: string, _on: string, vlan: number) =>
        `${text} would be a Linux VLAN, but something else has VLAN ${vlan} already.`,
    },
    make: (text: string) => `Create the Linux VLAN ${text}`,
  },
  bridges: {
    title: 'Bridges',
    text: 'Every bridge of the servers. A VM is on a bridge, directly or through a VNet. “internal” = it has no port: VMs on it reach only each other, on the same server.',
    aware: 'VLAN-aware',
    name: 'Name',
    taken: 'Another bridge or network has this name.',
    note: 'What for',
    notePlaceholder: 'e.g. WAN',
    noPort: 'internal',
    notThere: 'not on the servers',
    subnetHint:
      'Subnet: with one, the servers get an address on this bridge. For the VMs on it, none is needed.',
    noSubnet: 'servers have no address',
    remove: (name: string) => `Remove the bridge ${name}`,
    /** Before an edit that takes the network from VMs nobody touched. */
    sure: 'Do it all the same?',
    addressOf: (network: string) =>
      `The servers have their address in the network ${network} on this bridge itself.`,
    forVms: 'for VMs',
    /** What runs on a port, beside the networks of the servers. */
    forVmsShort: 'VMs',
    count: (n: number) => (n === 1 ? '1 VM' : `${n} VMs`),
    onIt: 'VMs on it',
    nobody: 'none',
    moreOnIt: (n: number) => `and ${n} more`,
    awareNeeded: 'needed for the Linux VLANs on it',
    stays: 'This bridge carries the networks of the VMs, so it cannot be removed.',
    number:
      'The VLAN the switch gives what the VMs here send without a tag. It changes nothing on the servers: it is there for the switch port and the documents.',
    noneFree: 'No port is free.',
    morePorts: 'Add one at the server ports',
    sitsOnAt: (hosts: string) => `Sits on, on ${hosts}`,
    noDefault: (guests: string) =>
      `${guests} use this bridge without a tag, but its port has no default VLAN: what they send ends at the switch.`,
    toPort: 'Choose it at the port',
    sitsOnMain:
      'The VLANs of the VMs go with it, and so do further Linux VLANs that sit on it. Management, Corosync, storage and migration stay on their port.',
    sitsOnHint:
      'VMs reach the network over this port. Without one, they only reach each other on the same server. Further Linux VLANs that sit on the bridge go along.',
    internal: 'No port (internal)',
  },
  router: {
    title: 'Who routes between the networks?',
    /** Of the table of the networks. */
    column: 'Routed by',
    open: 'not said yet',
    text: 'What passes traffic between the networks and to the internet. StrataProx shows what depends on it; its rules stay in the device itself.',
    kinds: {
      router: {
        label: 'The internet router',
        text: 'The device of the internet line. Often it knows only one network.',
      },
      firewall: {
        label: 'A firewall',
        text: 'It decides what may pass from one network to another, such as OPNsense, pfSense or a UniFi gateway.',
      },
      switch: {
        label: 'A layer 3 switch',
        text: 'A switch that routes (layer 3): fast, but it filters little.',
      },
    },
    /** Of the lists in the table. */
    this: 'This network',
    all: 'All networks',
    /** The same choice, for every network at once. */
    forAll: (device: string) => `${device}, for all networks`,
    gatewayTitle: 'Gateway, DNS and time servers',
    known: {
      title: (names: string) => `Is this it? ${names}`,
      address: 'This VM has the address of the default gateway.',
      name: 'A VM on the cluster has the name of a firewall.',
      device: 'StrataProx knows this firewall from the page Security.',
      take: 'Yes, take it over',
    },
    clear: 'Leave it open',
    place: 'Where does it run?',
    device: 'A device of its own',
    vm: 'As a VM on this cluster',
    pair: 'There are two, and one takes over when the other fails (HA)',
    pairText:
      'Each then needs an address of its own in every network, and both share a third one: the gateway. Both also need a way to the internet line.',
    both: 'It is connected to both switches',
    bothText:
      'Two cables, one to each switch: as LACP when the switches act as one, otherwise as a failover pair. Then it goes on when a switch fails.',
    which: (n: number): string => (n === 0 ? 'Which VM is it?' : 'Which is the second one?'),
    whichHint: 'Then its server and its start are checked with every read.',
    noGuest: 'Not chosen',
    speed: 'How fast are its ports?',
    networksNote:
      'Networks of storage, Ceph and Corosync are not routed: they stay among themselves.',
    by: {
      router: 'Internet router',
      firewall: 'Firewall',
      switch: 'Layer 3 switch',
      none: 'Not routed',
      line: 'Internet router, straight',
    },
    bySdn: 'The servers themselves (SDN zone)',
    bySdnShort: 'The servers (SDN)',
    wayOf: (network: string) => `Who routes ${network}`,
  },
  portTable: {
    hasNoLink: (ports: string) => `no link on ${ports}`,
    on: (state: string, hosts: string) => `${state} on ${hosts}`,
    states: {
      up: 'has a link',
      down: 'no link',
      noCable: 'no cable, on purpose',
      unread: 'not known',
    },
    confirm: 'No cable, on purpose',
    takeBack: 'Take it back',
    downText: 'The last read found no link: there is no cable, or the other end is off.',
    noCableText: 'You said that it is to be so. That ends by itself once a read finds a link.',
  },
  /** The VLANs of a port: the default one, and those that go with a tag. */
  portVlans: {
    default: 'Default VLAN (untagged)',
    none: 'None: everything is tagged',
    noNumber: 'without a number',
    tagged: 'Tagged VLANs',
    at: (link: string) => `now on ${link}`,
    noVlans: 'The switches know no VLANs: switch that on at the switch first.',
    add: 'Another VLAN',
    number: 'VLAN ID',
    numberWrong: 'Enter a number from 1 to 4094',
    name: 'What for',
    namePlaceholder: 'e.g. Printers',
    save: 'Add',
    remove: (vlan: string) => `Remove VLAN ${vlan} from every port`,
    movedTo: (network: string, link: string, from: string) =>
      `${network} now runs on ${link}, not on ${from} any more.`,
    no: {
      network: (name: string) =>
        `${name} has to run somewhere. Tick it on the port it should go to, and it leaves this one.`,
      vms: (name: string) => `The VMs reach ${name} over the bridge on this port.`,
      vmsTagged: (name: string) =>
        `${name} is a network of the VMs: they get their VLAN as a tag, so it cannot be the default here.`,
      netTagged: (name: string) =>
        `${name} is a Linux VLAN of the servers: its number is the tag, so it cannot be the default here.`,
      noNumber: (name: string) =>
        `${name} has no VLAN ID, so it has to stay the default here. Give it one under Networks, or make it the default of another port.`,
      switch: () => 'The switches know no VLANs: switch that on at the switch first.',
      needed: (name: string) => `What is plugged in here is in ${name}.`,
    },
  },
  serverPorts: {
    portsInOrder: (hosts: string) => `Switch ports in this order: ${hosts}.`,
    ports: 'Ports',
    countAria: (hosts: string) => `Number of ports of ${hosts}`,
    alike: (n: number) => (n === 1 ? '' : `${n} servers with the same ports`),
    pick: 'Names and cables of:',
    how: 'Click a port to set its VLANs, bridge, speed and cable. Select several to make a bond of them.',
    howInfo: (key: string) =>
      `To select several, hold ${key} and click them, or draw a frame around them. Point at a port, and the other end of its cable lights up at the switch.`,
    several: 'Select several',
    portAria: (name: string, what: string) => `${name}: ${what}`,
    nothing: 'nothing runs here',
    noNetwork: 'nothing is planned for this port: neither a VLAN nor a network',
    free: 'free',
    selected: (n: number) => (n === 1 ? '1 port selected' : `${n} ports selected`),
    createBond: 'Create a bond',
    vmsOn: (bridge: string) => `VMs on ${bridge}`,
    renamed: (list: string) =>
      `Ports are numbered from the slowest to the fastest, so they are called otherwise now: ${list}. A list of the cables you have printed is out of date.`,
    jumboNot: (link: string, hosts: string, numbered: boolean) =>
      `Not on ${link}${hosts && ` of ${hosts}`}: the management network runs there untagged, and it needs normal packets. Put it on another port, or ${numbered ? 'let the server set its tag (Networks → Management → “Tag set by”)' : 'give it a VLAN ID and let the server set its tag'}.`,
    bondText: {
      lacp: 'They then work as one port, both at once (LACP). The switch ports become a LAG.',
      speeds:
        'They then work as one port. As their speeds differ, one works and the others are spare (active-backup).',
      switches:
        'They then work as one port. As the switches cannot do LACP together, one works and the others are spare (active-backup).',
    },
    noBond: {
      one: 'Select one more port for a bond.',
      already: 'These are one bond already.',
      mesh: 'Ports with a cable straight to another server cannot be in a bond.',
      bridges: 'Two of them have a bridge each. A bond can have only one: take one off first.',
      router:
        'The cable of one of them goes to the internet router, which knows no bond. Choose a switch for it first.',
    },
    splitBond: 'Split the bond',
    splitText: 'Its networks stay on the first port.',
    eachPort: 'Each port by itself',
    cableOut: 'Leave its cable out',
    cableIn: 'Plug it in again',
    isOut: 'no cable, on purpose',
    made: (ports: string) => `${ports} are one bond now`,
    speed: 'Speed',
    connector: 'Connector and cable',
    rdma: 'RDMA (RoCE v2)',
    remove: (n: number) => (n === 1 ? 'Remove this port' : `Remove these ${n} ports`),
    toSwitch: 'Show at the switch',
    bridge: 'Bridge',
    noBridge: 'none',
    newBridge: 'New bridge',
    bridgeHint: 'VMs are on a bridge, and reach the network over its port.',
    mainStays: (name: string) =>
      `${name} carries the networks of the VMs. To move it, choose it at another port.`,
    giveBack: 'Let StrataProx arrange it',
    byApp: 'Arranged by StrataProx',
    byYou: 'Arranged by you',
    unused:
      'No network runs on it yet, so no cable is planned. Tick one below, or put a bridge on it.',
  },
  devicePorts: {
    title: 'Backup server, NAS and SAN',
    text: 'Their ports, as they are plugged into the switches. A NAS or a backup server with several is planned as one bond, as it has one address.',
    portsOf: (name: string) => `Ports of ${name}`,
    port: (n: number) => `Port ${n}`,
    paths: (n: number) => (n === 1 ? '1 port' : `${n} ports, one for each path`),
    san: 'A SAN needs no bond: the servers use each path by itself (multipath). How many there are, you choose under Storage.',
    bondText:
      'They then work as one port. What the device is reached at stays on the bond with its first port.',
    noPort: 'It is in no port of the switch yet: give it one there first.',
    allAlike: 'Speed and cable count for all ports of the device.',
    goesTo: 'Cables go to',
  },
  portLayout: {
    meshTitle: 'Cables between the servers',
    meshCables: (n: number) =>
      n === 1
        ? 'One port to the other server, no switch'
        : `One port for each of the other ${n} servers, no switch`,
    switchAuto: 'As StrataProx arranges it',
    switchLikeOthers: 'As on the other servers',
    switchTo: (letters: string, n: number) =>
      n === 1 ? `Switch ${letters}` : `Switches ${letters}`,
    oneSwitch: 'if it fails, all are down',
    together: 'Both at once',
    spare: 'One as a spare',
    switchNoLacp: 'switches cannot',
    mixed: (speeds: string) => `${speeds} together run at the lowest speed.`,
    lanes: {
      betweenRooms: (m: number) =>
        `The cables to the other room are ${m} m long, as entered under Rooms & power.`,
      assumed:
        'Which switch each cable goes to is assumed: the servers do not tell it. Say it under Switches before you rely on it.',
      morePorts: 'More ports to the right',
      pair: (link: string, how: string, gbps: number) => `${link}: ${how}, ${gbps} Gbit/s`,
      oneCable: 'only one of its cables is there',
      noCable: 'none of its cables is there',
      without: (ports: string) => `Without a cable, on purpose: ${ports}`,
      goesTo: 'Cable goes to',
      router: 'Internet router, not a switch',
      routerNot: (nets: string) => `Internet router: first move ${nets} to another port`,
      routerText: (n: number) =>
        `${n === 1 ? 'The router needs one free port for it.' : `The router needs ${n} free ports, one for each server.`} A firewall VM has the internet only on servers with this cable.`,
      how: 'The ports work',
      cableLength: 'Length of the cable',
      pull: 'What if a cable is pulled?',
      pullEnd: 'Put the cables back',
      pullAria: (port: string) => `Pull the cable of ${port}`,
      pullHow: 'Click a port to pull its cable. Nothing of this is kept.',
      out: 'cable out',
      goesOn: (link: string, gbps: number) => `${link} goes on with ${gbps} Gbit/s.`,
      outNoHa:
        'The server drops out of the cluster. Its VMs run on, but nobody can start or change one there until it is back.',
      fine: 'Everything goes on over the other ports.',
      effects: {
        outOfCluster:
          'The server drops out of the cluster: with HA it restarts, and its VMs start on the others.',
        noStorage: 'The server no longer reaches the storage: the VMs on it stop.',
        vmsOffline: 'The VMs on this server have no network.',
        noInternet:
          'What goes straight to the internet router is cut off: a firewall VM on this server has no internet, and with it everybody behind it.',
        bridgeOffline: 'The VMs on the further bridge of this port have no network.',
        noManagement: 'The web interface and SSH of this server cannot be reached.',
        oneHeartbeat: 'The cluster goes on over the other Corosync link.',
        noBackup: 'Backups of this server fail.',
        noFiles:
          'The server no longer reaches the storage for backups and files; the VMs go on running.',
        noMoving: 'VMs cannot be moved to or from this server.',
        oneNeighbour:
          'Traffic to one neighbour takes another way, or none, depending on the full mesh.',
      } satisfies Record<PullEffect, string>,
    },
  },
  nicNames: {
    title: 'Names of the network ports',
    descriptionPve9:
      'Leave empty to keep nic0 … nicN and pin them with pve-network-interface-pinning, or enter the names the servers already use. They appear in every generated config.',
    descriptionPve8:
      'Enter the names the servers use (see ip -br link), e.g. eno1 or enp65s0f0np0. Empty rows keep the placeholder nicN.',
    identifyTitle: 'Which port is which? Commands for a freshly installed server',
    identifyIntro:
      'Run on each server after the base installation, before applying the generated config.',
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
    allNodes: 'All servers',
    ownNames: ' (own names)',
    nodeNote: (host: string) =>
      `Only names that differ on ${host} — e.g. after a NIC or mainboard change. Empty fields use the name for all servers (shown greyed out).`,
    ownPortsNote: (host: string) =>
      `${host} has ports of its own, and these names count only there. An empty field keeps nic0, nic1 and so on.`,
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
    title: 'Networks of the VMs (VNets)',
    zoneType: 'Zone type',
    zoneDescription: {
      vlan: 'Tags guest traffic with 802.1Q VLANs on the VM bridge. Simplest choice when the switches carry the VLANs.',
      vxlan:
        'Layer-2 tunnels between the servers over the existing network; no switch VLANs needed. Guests need a 50-byte smaller MTU.',
      evpn: 'VXLAN plus BGP-EVPN: routed VNets with an anycast gateway on every server. For larger multi-tenant setups.',
      simple:
        'An isolated bridge per server with optional SNAT. No cross-server traffic — for labs and single hosts.',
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
    simpleNote: 'Each server gets its own isolated bridge; the gateway lives on the server itself.',
    noVnets: 'No VNets yet — add one for each guest network.',
    vnetId: 'VNet ID',
    vni: 'VNI',
    vlanTag: 'VLAN tag',
    gateway: 'Gateway',
    gatewayIpamOnly:
      'Gateway (for the address list and the SDN; the router has it, not the servers)',
    removeVnetAria: (n: number) => `Remove VNet ${n}`,
  },
  backup: {
    title: 'Backup',
    product: 'Name of the product',
    productAway: 'It stands in another building',
    productAwayHint: 'Then the backups survive a fire here, and no second copy is asked for.',
    productHint: 'It stands in the plan and in the documents.',
    productExample: 'e.g. Bacula',
    offsiteLabel: 'Offsite copy (3-2-1 rule)',
    schedule: 'Backup time',
    scheduleHint: 'A Proxmox schedule: 21:00 every day, or mon..fri 22:30.',
    retention: 'Keep',
    keep: { last: 'Last', daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly' },
    span: (points: number, days: number, most: number): string => {
      const months = (d: number) => Math.round(d / 30.4);
      const [from, to] = most >= 60 ? [months(days), months(most)] : [days, most];
      const range = from === to ? `${to}` : `${from} to ${to}`;
      return `${points} backups. The oldest is ${range} ${most >= 60 ? (to === 1 ? 'month' : 'months') : to === 1 ? 'day' : 'days'} old, depending on the date.`;
    },
    estimateDetail: (stored: string, data: string, rate: string, points: number) =>
      `${points} backups of ${data} TB at ${rate} % change per day hold up to ${stored} TB; 20 % stay free for garbage collection. That is the most: one backup a day, every change in another place, nothing compressed. Usually half of the changes hit the same places again and compression saves about 30 %; films, pictures and encrypted data compress hardly at all.`,
    leftComing: (n: number) =>
      `${n === 1 ? 'One VM that is' : `${n} VMs that are`} still to move here ${n === 1 ? 'is' : 'are'} counted in it. A job for all guests takes ${n === 1 ? 'it' : 'them'} in by itself; for one with single guests, add ${n === 1 ? 'it' : 'them'} once ${n === 1 ? 'it runs' : 'they run'} here.`,
    guestsLeft: (n: number) => (n === 1 ? '1 guest is in no job.' : `${n} guests are in no job.`),
    /** The backup server as it runs, in the Backup step of an imported cluster. */
    server: {
      fillOf: (id: string, percent: number) => `${id} is ${percent} % full.`,
      fillUnknown: 'How full it is, the last read does not tell.',
      title: 'Backup server now',
      question: 'What does the backup server itself say?',
      why: 'Connected, the backup server tells how long the space lasts, how its jobs ended and what it keeps. StrataProx then takes its settings over into the design instead of asking you. It only reads.',
      connect: 'Connect the backup server',
      byHand:
        'This version in the browser has no connection to your servers. Run the collector script on the backup server too and load its file, as you do with the servers.',
      readAt: (at: string) => `Read on ${at}`,
      store: (name: string) => `Datastore ${name}`,
      which: 'Which datastore holds the backups of this cluster?',
      whichHint:
        'The server has several, and none is called as in the design. In Proxmox VE it stands in Datacenter → Storage.',
      choose: 'Choose …',
      storeFailed: (name: string) => `The datastore ${name} does not answer.`,
      others: 'Other datastores:',
      used: 'In use',
      usedOf: (used: string, all: string) => `${used} of ${all}`,
      dedup: 'Deduplication',
      dedupSaves: (all: string, disk: string) => `${all} of backups in ${disk}`,
      dedupLater: 'known after the first garbage collection',
      growth: 'Grows by',
      perDay: 'a day, over the last month',
      none: 'nothing',
      steady: 'over the last month',
      later: 'needs some weeks of figures',
      full: 'Full',
      never: 'not in sight',
      fullBasis: 'if it goes on like this',
      differs: 'Set otherwise on the server',
      differsHead: ['Setting', 'In the design', 'On the server'],
      open: 'not confirmed',
      datastore: 'Datastore',
      size: 'Size of the datastore',
      sends: 'yes, it sends to another server',
      take: 'Take over into the design',
      takeNote:
        'Nothing changes on the server. As it runs like that already, this is no change to plan.',
      same: 'There is nothing to take over into the design.',
      jobs: 'Jobs of the backup server',
      jobsHead: ['Job', 'Datastore', 'When', 'Last time'],
      noJobs: 'The server has no jobs: nothing is checked, deleted or copied.',
      kinds: {
        send: 'Copies to another server',
        fetch: 'Fetches from another server',
        local: 'Copies within the server',
        verify: 'Checks the backups',
        prune: 'Deletes old backups',
        gc: 'Frees the space',
      },
      part: 'only a namespace',
      notPlanned: 'not scheduled',
      well: 'ended well',
      failed: 'failed',
      twoRules: (own: string, server: string) =>
        `Two places delete here: Proxmox VE by its backup job (keeps ${own}), and the backup server (keeps ${server}). A backup is gone as soon as one of them drops it, so the shorter rule counts. If only the backup server is to decide, set “Keep all backups” in the job of Proxmox VE.`,
      neverRan: 'never ran',
    },
    /** The backups that are there, by guest. */
    there: {
      title: 'On the servers now',
      look: 'What is backed up and how full it is, you see under Operation.',
      full: (host: string, percent: number) => `${host} is ${percent} % full.`,
    },
    stored: {
      now: {
        title: 'Make a backup now',
        mayNotFit: (needs: string, free: string, storage: string) =>
          `It may not fit: its disks are ${needs}, and ${storage} has ${free} free`,
        mayNotFitText:
          'Only what is written on them counts, but a storage that runs full ends the backups of everybody. Look first how much of its disks is used, or make room.',
        text: 'Without waiting for the next run. The VM goes on running meanwhile.',
        which: 'Of which one?',
        choose: 'Choose …',
        steps: (guest: string, host: string, storage: string, pbs: boolean) =>
          `1. Open the web interface of ${host} and click ${guest} on the left.
2. Click “Backup” in the list beside it, then “Backup now” at the top.
3. Storage: \`${storage}\`, Mode: “Snapshot”. Click “Backup”, and wait for “TASK OK”.
${
  pbs
    ? '4. Have it checked: in the same list, choose the storage at the top right, click the new backup, then “Verify” if your version shows it. Otherwise on the backup server: Datastore → Content → the guest → the tick “Verify”.'
    : '4. Look whether the new backup is in the list, with a size like the others.'
}
5. Read the servers here once more: the red line is gone when all is well.`,
        command: (host: string) => `As a command, on ${host}`,
        to: (host: string, storage: string) => `From ${host} to ${storage}.`,
        inPve: 'Or in Proxmox VE, step by step',
        next: (guest: string) => `Next: ${guest}`,
        done: (guest: string) => `The backup of ${guest} is made.`,
      },
      title: 'Backups of the VMs and containers',
      question: 'Which of them would come back?',
      sum: (well: number, all: number) =>
        well === all
          ? `${all === 1 ? 'The only VM or container has' : `All ${all} VMs and containers have`} a backup.`
          : `${well} of ${all} VMs and containers have a recent backup that is not known to be damaged.`,
      notTold: 'Which backups there are, the last read does not tell.',
      job: 'In a job',
      yes: 'yes',
      noJob: 'in none',
      withoutDisks: (disks: string) => `without ${disks}`,
      none: 'no backup',
      missed: 'the last run failed',
      daysOld: (n: number) => `${n} days old at the last read`,
      copies: (n: number) => (n === 1 ? '1 backup' : `${n} backups`),
      goneTitle: (n: number) =>
        n === 1 ? 'Backups of 1 VM that is gone' : `Backups of ${n} VMs that are gone`,
      goneText: 'They are on no server any more, but their backups still take space.',
      guest: 'VM or container',
      storage: 'Storage',
      size: 'Size',
      count: 'Backups',
      newest: 'Newest',
      checked: 'Check of it',
      unknown: 'Unknown guest',
      sound: 'sound',
      damaged: 'damaged',
      notYet: 'not yet',
      cover: {
        title: (n: number) =>
          n === 1 ? 'No backup job covers 1 guest' : `No backup job covers ${n} guests`,
        readFirst:
          'So the servers may have them in a job by now. Read the servers first: otherwise they could end up in two jobs.',
        which: 'Which of them get a backup from now on?',
        tooLarge: (free: string) => `(does not fit beside the others: ${free} free there)`,
        add: (id: string, schedule: string, storage: string, n: number) =>
          `They get into the job ${id}, which saves ${n === 1 ? '1 guest' : `${n} guests`} at ${schedule} to ${storage}. The others in it stay.`,
        make: (schedule: string, storage: string) =>
          `They get a job of their own, at ${schedule} to ${storage}, as the other jobs leave them out.`,
        asCounted: 'as Proxmox VE counts',
        tooSmall: (free: string) => `It does not fit: ${free} are free there.`,
        fits: (free: string) => `${free} are free there.`,
        room: (tb: string, storage: string) =>
          `Their disks are ${tb} together. The first backup needs up to that much on ${storage}.`,
        look: 'Look whether it is free there.',
        none: 'StrataProx knows no storage for backups here. Add one in Proxmox VE and read the servers again.',
        byHand: 'Or run the command yourself, on any server',
        done: 'They are in the job. The first backup is made at its next run. Read the servers again, so that every page knows it.',
      },
      showAll: (n: number) => `Show all ${n}`,
      fewer: 'Show fewer',
      dedupNote:
        'The size is that of the newest backup before deduplication. How much one guest really takes on the backup server cannot be said, as guests share their data there.',
    },
    channelTest:
      'Running already? Proxmox VE sends a test: Datacenter → Notifications → choose the target → Test.',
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
    alertServer: 'Mail server',
    gotifyUrl: 'Address of the Gotify server',
    gotifyUrlHint:
      'With https, else the token travels unencrypted. The cluster script asks for the token of the application; it is not kept here.',
    gotifyUrlRunning:
      'With https, else the token travels unencrypted. You enter the token in Proxmox VE: Datacenter → Notifications.',
    webhookNote:
      'You enter the address in Proxmox VE itself, under Datacenter → Notifications. It often contains the secret (Slack, Teams), so StrataProx does not keep it.',
    showStep: 'Show the step in the deployment plan',
    passwords:
      'The cluster script asks for a first password for each user. It goes straight to Proxmox VE and is kept nowhere here. Left empty, the script names the command to set it later on a server.',
    passwordsRunning:
      'You set the passwords in Proxmox VE: Datacenter → Permissions → Users. StrataProx never sees them.',
    updateEvery: 'Updates',
    updateEveryHint: 'One server at a time, in the page “Operation”.',
    restoreTestEvery: 'Restore test',
    restoreTestEveryHint: 'Restore one guest and check it: the only proof that backups work.',
    realm: 'Realm',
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
    syslogHint:
      'IPv4 address, optional. Gets a copy of every server’s log (syslog, TCP 514), so an intruder cannot erase the traces.',
    migration: {
      stepsTitle: (n: number) => `The move, step by step (${n})`,
      stepsText: 'To read now; you tick it off under Operation once the cluster runs.',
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
      data: (tb: string, from: number, to: number) =>
        `Reckon with about ${from} to ${to} hours to copy ${tb} TB, spread over several evenings. The first VM shows how fast it really goes.`,
      oldPerYear: 'What it costs today, per year',
      oldPerYearHint: (currency: string) =>
        `Licences and support, in ${currency}. Shown on the one-page summary beside the new price; 0 = left out.`,
      noData: 'Enter the planned data in the Storage step to see how long the copy takes.',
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
      connection: 'How the servers hear from it',
      network: 'Network card',
      usb: 'USB to one server',
      connectionHint: 'A network card does not depend on one server running.',
      serverWatts: 'Watts per server',
      serverWattsHint: 'Under load: as measured, or from the vendor’s power calculator.',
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
      runtime: 'Minutes on battery',
      size: (count: number, va: string) =>
        `${count === 1 ? 'A UPS' : `${count} UPSs, each`} with at least ${va} VA.`,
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
    moreRight: 'More on the right',
    save: 'Save as picture',
    saveFailed: 'The picture could not be made',
    expand: 'Full-width view',
    size: 'Size',
    smaller: 'Smaller',
    larger: 'Larger',
    closeExpanded: 'Close',
    title: 'Live topology',
    show: 'Open the diagram',
    hint: {
      servers: 'Highlighted: servers, votes and the quorum witness.',
      cluster: 'Highlighted: servers, votes and the quorum witness.',
      network: 'Highlighted: switches and every uplink, coloured by the traffic it carries.',
      storage: 'Highlighted: storage paths, mesh cabling, Ceph and shared storage.',
      backup: 'Highlighted: backup targets and the offsite copy.',
      rooms: 'The whole installation, with its rooms.',
      operations: 'The whole installation.',
    } satisfies Record<WizardStep, string>,
    filterLabel: 'Highlight traffic',
    filterHint: 'Hover or focus a kind of traffic to highlight it; click to keep it highlighted.',
    diagramAria: (caption: string) => `Topology diagram: ${caption}`,
  },
};

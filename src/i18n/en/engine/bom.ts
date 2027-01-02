// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Texts of the order list (src/engine/billOfMaterials.ts): counts, prices only for subscriptions. */
export const bom = {
  title: 'What to order',
  intro: 'Everything this design needs, with the reason. Prices are up to you.',
  download: 'Download as CSV',
  colCount: 'Count',
  colItem: 'Item',
  colReason: 'Why',
  groups: {
    servers: 'Servers',
    disks: 'Disks',
    network: 'Network',
    cables: 'Cables and transceivers',
    rack: 'Rack and power',
    other: 'Other machines',
    licences: 'Licences and subscriptions',
    own: 'Own lines',
  },
  csvHeader: [
    ...['group', 'count', 'per server', 'item', 'model', 'reason'],
    ...['article no.', 'unit price'],
  ],
  isThere: (what: string) => `already there: ${what}`,
  servers: 'Proxmox VE server',
  upgrades: (n: number, hosts: string) => `${n} of them for ${hosts}, already there with less`,
  serversCluster: (n: number) => `${n}-server cluster`,
  serversSingle: 'standalone server',
  serverNeeds:
    'two power supplies; remote maintenance (iDRAC, iLO or IPMI) with screen and virtual CD',
  serverHeight: (units: number) => `${units} rack unit${units === 1 ? '' : 's'} high`,
  rails: 'Rail kit',
  railsReason: 'made for the model of the server',
  railsBackup: 'Rail kit for the backup server',
  rack: (units: number) => `Server rack, ${units} units`,
  rackReason: '19 inches, deep enough for the servers and their cables (usually 1000 to 1200 mm)',
  shelf: 'Rack shelf, 1 unit',
  shelfReason: 'for the small machine with the QDevice',
  pdu: (outlets: number) => `Power strip for the rack (PDU), at least ${outlets} × C13`,
  pduForUps: 'The UPS has fewer outlets than plugs',
  pduReason: (two: boolean, ups: 'none' | 'one' | 'two') =>
    [
      ...(two ? ['one for each of the two power supplies of a device, so one can fail'] : []),
      ...(two && ups === 'one' ? ['one on the UPS, one on the mains'] : []),
      ...(two && ups === 'two' ? ['each on its own UPS'] : []),
      `the plug must fit ${ups === 'none' ? 'the socket' : ups === 'two' ? 'the UPS' : 'the UPS or the socket'}`,
    ].join('; '),
  powerCableRoom: 'Power cable with C13, for the socket in the room or the UPS',
  powerCableRoomReason:
    'one per power supply; often in the box of the device; above 2000 W a server may need C19',
  powerCable: 'Power cable C13 to C14, about 1.5 m',
  powerCableReason: (without: boolean) =>
    `one per power supply, counted with two for each server, switch and backup server${without ? ', without those that are there already' : ''}; above 2000 W a server may need C19`,
  cpu: (cores: number) => `CPU with ${cores} cores`,
  ram: (gb: string) => `${gb} GB RAM`,
  ramMore: (more: string, from: string, to: string) =>
    `${more} GB RAM more, from ${from} to ${to} GB in a server`,
  ramMoreReason:
    'on top of what is in there, if slots are free; otherwise larger modules for all of it. Of the same kind as the modules in the server',
  /** Of a running cluster: what a change needs, and nobody knows whether it is free. */
  switchPort: (speed: string, plug: string, title: string) => `${speed} port, ${plug}, on ${title}`,
  switchPortReason:
    'for the new cables: look whether the switch has them free. If not, it takes an expansion or another switch',
  cpuOpen: 'CPU, cores open',
  ramOpen: 'RAM, size open',
  notEntered: 'not entered in the design',
  sizeOpen: 'size open',
  sizeReckoned: (usual: string, most: string) =>
    `size open: ${most} TB usable to be on the safe side, at least ${usual} TB`,
  roomLink: (fibres: number, copper: number) =>
    `Line between the two rooms: ${[fibres ? `${fibres} single fibres` : '', copper ? `${copper} copper cables` : ''].filter(Boolean).join(', ') || 'open'}`,
  roomLinkReason:
    'to be laid or rented before the cables are ordered; with patch panels at both ends the patch cables double',
  offsiteAsLarge: 'as large as the backups it takes',
  lengthOpen: 'length open',
  nicPorts: (speed: string, plug: string) => `${speed} network port, ${plug}`,
  rdmaNicPorts: (speed: string, plug: string) =>
    `${speed} network port, ${plug}, RDMA-capable (RoCE v2)`,
  bootSsd: (size: string) => `Boot SSD, ${size}`,
  bootKit: (size: string) => `Boot kit with RAID 1 (e.g. BOSS card), 2 × ${size}`,
  askAsOne: 'may the two switches act as one (stacking or MLAG)?',
  askModel:
    'The dealer needs the make and model of the one that is there: enter it under Networking → What do you have?',
  askClass: 'which class, consumer or enterprise with power-loss protection?',
  askModules: 'do the network cards of the servers take these modules?',
  askAlsoAt: (card: string, port: string) =>
    `does the card with ${card} run at ${port} as well, as the port of the switch does?`,
  askDeviceModule: 'does this device take these modules?',
  /** Where a module goes that is not in a server: `2 into the firewall`. */
  moduleAt: {
    pbs: 'the backup server',
    veeam: 'the Veeam server',
    pdm: 'the machine with the Datacenter Manager',
    qdevice: 'the witness',
    nas: 'the NAS',
    san: 'the SAN',
    router: 'the firewall or router',
    ups: 'the UPS',
  },
  askWhichSwitch: (title: string) =>
    `which make and model is ${title}? The module has to be approved for it.`,
  modelFollows: 'make and model follow',
  modelOfFollows: (title: string) =>
    `we still have to tell you the make and model of ${title}: the module has to be approved for it`,
  switchCalled: (title: string) => `in our plan it is called “${title}”`,
  switchPortPlain: 'port',
  pbsFast:
    '10 GbE, as the backups of all servers arrive at the same time; 1 GbE works as well and takes longer',
  pbsWaits: 'its ports can still change with the answer whether the two switches act as one',
  switchMust: (ports: string) => `Must have: ${ports}.`,
  switchUsed: (what: string) => `Of these in use: ${what}.`,
  askJack: 'which sockets do the network cards have, SFP+ or RJ45?',
  switchPorts: (ports: string, switches: number) =>
    `${switches === 1 ? '' : 'each '}${ports} for the servers (see the port plan)`,
  switchOthers: (n: number, switches: number) =>
    `${n} for the backup server, storage and the like${switches === 1 ? '' : ', on both together'}`,
  switchRouter: (n: number, switches: number) =>
    `${n} for the firewall or router${switches === 1 ? '' : ', on both together'}`,
  switchCopper: (n: number) =>
    `${n} of them are copper (RJ45): take a switch that has such ports too, a copper module for each, or plan them on another switch that has them`,
  switchBetween: (n: number, port: string) => `plus ${n} × ${port} to the other switch`,
  switchUplinks:
    'plus free ports for the way to other switches or to the provider, where there is one',
  switchEntered: (letter: string | null, ports: string) =>
    `${letter ? `Switch ${letter} with` : 'with'} ${ports}`,
  copper: (cat: string) => `Patch cable RJ45 Cat ${cat}`,
  dac: (plug: string, speed: string) => `DAC cable ${plug}, ${speed}`,
  aoc: (plug: string, speed: string) => `Active optical cable (AOC) ${plug}, ${speed}`,
  multimode: (plug: string) => `Fibre patch cable ${plug}, multimode OM4`,
  singlemode: 'Fibre patch cable LC, single-mode OS2',
  use: {
    server: 'server to switch',
    direct: 'server to internet router',
    oob: 'remote maintenance (BMCs and management ports)',
    link: 'between two switches',
    own: 'other devices you plugged in',
    peer: 'between switches that act as one (MLAG/stacking), speed as the vendor advises',
  },
  device: {
    pbs: () => 'backup server to switch',
    veeam: () => 'Veeam server to switch',
    pdm: () => 'Datacenter Manager to switch',
    qdevice: () => 'QDevice to switch',
    nas: (id: string) => `NAS ${id} to switch`,
    san: (id: string) => `SAN ${id} to switch`,
    router: () => 'firewall or router to switch',
    ups: () => 'network card of the UPS to switch',
  },
  transceiver: (name: string) => `Transceiver ${name}`,
  asItsPort: ', for the port it is in',
  serverModuleReason: (n: number) =>
    `${n} into SFP+ slots of the servers, for RJ45 cables; ask whether the network cards take them`,
  copperModuleReason: (n: number, name: string) =>
    `${n} into ${name}, for RJ45 cables in its slots; approved for that switch`,
  transceiverReason: 'one at each end of a fibre cable; approved for the device it goes into',
  fcSwitch: (speed: string) => `Fibre Channel switch, ${speed}`,
  fcSwitchReason: (ports: number) =>
    `${ports} ports each, one switch per path group; not needed when the servers are cabled straight to the array`,
  fcCableReason: 'Fibre Channel: servers and arrays to the switches',
  fcModule: (speed: string, short: boolean) =>
    `${speed} Fibre Channel, ${short ? 'short wave' : 'long wave'}`,
  fcModuleReason: 'for the Fibre Channel switches; HBAs and arrays usually come with theirs',
  datastore: (tb: string) => `datastore ${tb} TB usable`,
  usable: (tb: string) => `${tb} TB usable`,
  /** `3`, or `3/2/4` when the servers differ. */
  perServer: (n: string) => `${n} per server`,
  ssdClass: {
    consumer: 'consumer class',
    enterprise: 'enterprise class with power-loss protection',
  },
  bootMirror: '2 per server, ZFS mirror',
  bootSingle: '1 per server, no redundancy',
  bootKitReason: '1 per server, mirrored by the controller',
  media: { nvme: 'NVMe SSD', ssd: 'SATA/SAS SSD', hdd: 'HDD' },
  osd: (media: string, sizeTb: string) => `${media}, ${sizeTb} TB (Ceph OSD)`,
  zfsDisk: (media: string, sizeTb: string) => `${media}, ${sizeTb} TB (ZFS pool)`,
  localDisk: (media: string, sizeTb: string) => `${media}, ${sizeTb} TB (local storage)`,
  jackOpen: 'RJ45 or SFP+: nobody has said yet which the devices have',
  hba: 'connected directly (HBA), not through a RAID controller',
  osdEven: (perNode: number) => `${perNode} per server`,
  osdServers: (servers: number) => `on ${servers} server${servers === 1 ? '' : 's'}`,
  switch: 'Switch',
  switchRoutes: 'has to route between the VLANs: take a layer 3 switch',
  switchesRedundant: 'Switch with MLAG/MC-LAG or stacking',
  oobPorts: (n: number) => `plus ${n} out-of-band port${n === 1 ? '' : 's'} (BMCs, controllers)`,
  oobSwitch: 'Switch for remote maintenance, 1 GbE',
  oobSwitchReason: (ports: number) =>
    `out-of-band management: ${ports} port${ports === 1 ? '' : 's'} (BMCs, storage controllers, switch management)`,
  oobWayOut:
    'plus one port to reach it from your network: its cable is not on this list, as the design does not say yet where it goes',
  alsoAt: (speeds: string) =>
    `the card must also run at ${speeds}, as the port of the switch does: ask for it`,
  meshReason: (servers: number) =>
    `full mesh: one cable between each pair of the ${servers} servers`,
  fcPorts: (speed: string) => `Fibre Channel HBA port, ${speed}`,
  nvmeFcPorts: (speed: string) => `Fibre Channel HBA port with FC-NVMe, ${speed}`,
  sasPorts: (speed: string) => `SAS HBA port (external), ${speed}`,
  sasCable: (speed: string) => `External SAS cable (Mini-SAS HD), ${speed}`,
  sasCableReason: 'One per HBA port, to one array controller; mind the short maximum length',
  fcReason: (ports: number, paths: number, metro: boolean) =>
    `${ports} per server for ${paths === 1 ? '1 path' : `${paths} paths`} to the SAN${metro ? ', each zoned to both arrays' : ''}`,
  ups: (va: number) => (va ? `UPS, at least ${va} VA` : 'UPS, size open'),
  upsOwn: (va: number) => `UPS, ${va} VA`,
  upsReason: (minutes: number) => `${minutes} minutes at full load`,
  upsCard: 'Network card for the UPS (SNMP)',
  upsCardReason: 'tells the servers when to shut down; one per UPS',
  windowsCores: (edition: string) => `Windows Server 2025 ${edition}, core licence`,
  windowsOpen: (edition: string) => `Windows Server 2025 ${edition}, number of core licences open`,
  windowsOpenReason: 'the cores per CPU are not entered',
  windowsByCore: (servers: number, cores: string, sets: number) =>
    `${servers} × ${cores} cores${sets > 1 ? ` × ${sets}, once per two VMs` : ''}; sold in packs of 2 and 16`,
  windowsByVm: (vms: number, cores: number) =>
    `${vms === 1 ? '1 VM' : `${vms} VMs`} × ${cores} virtual cores; needs a subscription or Software Assurance`,
  cal: (type: 'user' | 'device', rds: boolean): string =>
    `Windows Server 2025 ${rds ? 'RDS ' : ''}CAL, ${type === 'user' ? 'user' : 'device'}`,
  calOpen: 'Client access licences (CAL) for Windows Server',
  calOpenReason: 'one per user or device: nobody has said how many',
  calReason: 'one per user or device that uses a Windows server',
  rdsReason: 'for remote desktops, in addition to the CAL',
  manager: 'Server for the Proxmox Datacenter Manager, 2 cores, 4 GB RAM, two disks from 40 GB',
  managerReason: 'one view of all clusters; no licence of its own',
  qdevice: 'QDevice host',
  qdeviceReason: 'tie-break vote; any small Linux machine outside the cluster',
  firewall: (speed: string) => `Firewall, network ports with ${speed}`,
  firewallReason: (networks: number) =>
    `connects ${networks === 1 ? '1 network' : `${networks} networks`} with the internet, so it needs VLANs and enough throughput with its rules switched on`,
  firewallPair:
    'two of the same model, as one takes over from the other; both need a port to the internet line, over a small switch or a VLAN',
  pbs: 'Proxmox Backup Server',
  pbsDedicated: 'dedicated host with its own disks',
  pbsRemote: 'at the remote site',
  /** As Proxmox recommends it. */
  pbsNeeds: (ram: string) =>
    `at least 4 cores and ${ram} GB RAM; SSDs, or hard disks with two SSDs beside them for the index; no RAID controller`,
  notThere: (storages: string) => `no server has the storage ${storages}`,
  designOnly: (what: string) =>
    `Counted from the design. The last read of the servers says otherwise: ${what}.`,
  othersHave: (ports: string) => `the servers that run have ${ports}`,
  askLikeOthers: (ports: string) =>
    `the servers that run have ${ports}. Is the new one to have the same?`,
  pbsBmc: 'remote maintenance (iDRAC, iLO or IPMI) with screen and virtual CD',
  veeam: 'Veeam Backup & Replication server',
  veeamReason: 'runs Veeam and its Proxmox VE worker VMs',
  dualNics: 'two NICs, one per switch',
  mixedPorts:
    'as the switches have them, nobody has entered it; two alike are easier to buy: change it under Networking → Switches & cables',
  hostPorts: (ports: string) => `with ${ports} for the network`,
  switchOther: (there: string, asOne: boolean) =>
    `the other one is there already (${there})${asOne ? '; both have to be able to act as one with each other, so ask the vendor whether this model does it with the one that is there' : ''}`,
  cableUnfit: (n: number) =>
    `do not order yet: ${n === 1 ? 'one goes' : `${n} go`} into no port of the switch, it has RJ45 there`,
  bothSwitches: 'ports on both switches',
  offsite: 'Offsite backup target',
  offsiteReason: 'second PBS or storage for the offsite copy',
  san: 'SAN with 2 controllers',
  nas: 'NAS',
  twoControllers: 'with two controllers',
  sharedReason: 'shared storage for the VM disks',
  forStorage: (id: string, reason: string) => `${id}: ${reason}`,
  localZfs: 'Disk set for a local ZFS pool (one per server)',
  localDir: 'Disk set for a local directory storage (one per server)',
  localLvm: 'Disk set for local LVM-thin (one per server)',
  localReason: (holds: string) => `${holds}; not shared, sized per server`,
  sanMetroReason: (feature: string) => `two arrays mirrored with ${feature}, one per room`,
  metroOther: 'metro mirroring',
  metroWitness: 'Witness for the mirrored arrays',
  metroWitnessReason: 'in a third room: decides which array carries on when the mirror link fails',
  subscription: (product: string, tier: string) => `${product} ${tier} subscription, 1 year`,
  perSocket: (servers: number, cpus: number | null) =>
    `one per CPU socket: ${servers} server${servers === 1 ? '' : 's'}${cpus === null ? '' : ` × ${cpus}`}`,
  perBackupServer: 'one per backup server',
  listPrice: (price: string, all: string) =>
    `${price}${all ? ' each' : ''} per year, list price without VAT${all ? `; ${all} in all` : ''}`,
  /** Instead of the texts above, in the document for the sales department (forSales). */
  sales: {
    servers: 'Server',
    upgrades: (n: number) => `${n} of them to upgrade servers we have already`,
    serversCluster: (n: number) => `for Proxmox VE (Linux); ${n} servers form one cluster`,
    serversSingle: 'for Proxmox VE (Linux)',
    serverHeight: (units: number) => `at most ${units} rack unit${units === 1 ? '' : 's'} high`,
    shelfReason: 'for the mini PC',
    notEntered: 'not decided yet',
    switchPorts: (ports: string, switches: number) =>
      `${switches === 1 ? '' : 'each '}${ports} for the servers`,
    mixedPorts: 'two alike are fine too, and easier to buy: then ask us',
    bootMirror: 'for the operating system; mirrored by software, no RAID controller',
    bootSingle: 'for the operating system',
    bootKitReason: 'for the operating system; mirrored by its own controller',
    osd: (media: string, sizeTb: string) => `${media}, ${sizeTb} TB`,
    zfsDisk: (media: string, sizeTb: string) => `${media}, ${sizeTb} TB`,
    localDisk: (media: string, sizeTb: string) => `${media}, ${sizeTb} TB`,
    osdEven: () => 'for the data; connected directly (HBA), not through a RAID controller',
    osdServers: () => 'for the data; connected directly (HBA), not through a RAID controller',
    device: {
      pbs: () => 'backup server to switch',
      veeam: () => 'Veeam server to switch',
      pdm: () => 'management server to switch',
      qdevice: () => 'mini PC to switch',
      nas: () => 'NAS to switch',
      san: () => 'SAN to switch',
      router: () => 'firewall or router to switch',
      ups: () => 'network card of the UPS to switch',
    },
    manager: 'Small server for the central management, 2 cores, 4 GB RAM, two disks from 40 GB',
    managerReason: 'shows all clusters in one place',
    qdevice: 'Mini PC or small server',
    qdeviceReason: 'for Linux; has the deciding vote in the cluster',
    pbs: 'Server for backups (Proxmox Backup Server)',
    datastore: (tb: string) => `${tb} TB usable`,
    oobSwitchReason: (ports: number) =>
      `for remote maintenance: ${ports} port${ports === 1 ? '' : 's'}`,
    offsiteReason: 'a second backup server or storage in another place',
    forStorage: (_id: string, reason: string) => reason,
  },
  /** The document for the sales department (src/engine/orderDocument.ts). */
  document: {
    exactHead: 'Exactly this',
    exactly: 'exactly this, no equivalent',
    title: 'Request for a quotation',
    project: 'Project',
    to: 'To',
    critical: (what: string) => `Do not order yet, the plan is still to be changed: ${what}`,
    customer: 'Customer',
    company: 'Prepared by',
    date: 'Date',
    contact: 'Contact',
    address: 'Delivery address',
    deliverBy: 'Deliver by',
    note: 'Note',
    titleAgreed: 'Order',
    guideAgreed: (money: string) =>
      `We order the following parts at the agreed prices, each for one piece in ${money}. A line without a price is still to be confirmed.`,
    titlePrices: 'Parts with prices',
    /** The change it is for, or that it is the rest of an order. */
    about: 'For',
    rest: (what: string) => `${what}: what is missing in the order`,
    openOwn: 'Still open',
    money: (currency: string, vat: 'open' | 'with' | 'without') =>
      `${currency || 'your currency (please name it)'}${vat === 'open' ? '' : vat === 'with' ? ', with VAT' : ', without VAT'}`,
    prices: 'Prices in',
    guide: (money: string) =>
      `Every line says what is needed. The columns for article number and price are for you to fill in: the price of one piece in ${money}.`,
    guidePrices: (money: string) =>
      `For your own company, not for a dealer: the prices entered in StrataProx, each for one piece, in ${money}. What has none is missing in the sums.`,
    check:
      'Please check with the manufacturer that the parts fit together, e.g. with its configurator.',
    open: 'Still open: please say so in your quotation, or ask us',
    servers: (n: number) => (n === 1 ? '1 server with' : `${n} identical servers, together`),
    serversOf: (type: string, n: number) =>
      `Server type ${type}: ${n === 1 ? '1 server with' : `${n} identical servers, together`}`,
    parts: 'Parts for servers that are there already',
    changeParts: 'Servers and parts',
    own: 'More',
    each: (n: number) => `${n} per server`,
    model: 'Model',
    columns: {
      pos: 'No.',
      count: 'Count',
      each: 'Per server',
      item: 'What is needed',
      model: 'Model',
      purpose: 'What for',
      swap: 'Alternatives',
      article: 'Article no.',
      price: 'Unit price',
      total: 'Total',
    },
    sum: 'Paid once',
    sumYearly: 'Per year',
    swap: {
      any: 'anything that matches',
      equivalent: 'equivalent is fine',
      exact: 'exactly this',
    },
    gaps: {
      load: 'Nobody has said yet which VMs are to run, so nobody knows whether the servers are large enough.',
      dataClass:
        'The class of the SSDs for the VMs is open: consumer, or enterprise with power-loss protection?',
      subscription:
        'Whether subscriptions for Proxmox are wanted, and which level, is not decided yet.',
      rack: 'Rails, power cables and power strips are not in this list: nobody has said whether there is a rack.',
    },
    page: 'Page',
    disclaimer: 'Counts and descriptions come from the plan; no warranty that they are complete.',
  },
};

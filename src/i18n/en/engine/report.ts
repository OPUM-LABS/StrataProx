import type { ReportChapter, ReportLevel } from '../../../model/schema.ts';

const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * Texts of the documents (src/engine/report/build.ts). The overview is read by customers and
 * management: plain words, no product terms that are not explained, nobody addressed directly.
 */
export const report = {
  levels: {
    overview: 'Overview',
    design: 'Technical design',
    full: 'Complete plan',
  } satisfies Record<ReportLevel, string>,
  chapters: {
    summary: 'The solution at a glance',
    diagram: 'Architecture',
    failures: 'When something fails',
    capacity: 'Performance and storage',
    backup: 'Backup and recovery',
    facts: 'Technical data',
    network: 'Network',
    addresses: 'IP addresses',
    switchPorts: 'Switch ports',
    review: 'Design review',
    risks: 'Accepted risks',
    parts: 'What is needed',
    costs: 'Licence costs',
    qdevice: 'QDevice guide',
    setup: 'Setup',
    operate: 'Operation',
    files: 'Files and scripts',
  } satisfies Record<ReportChapter, string>,
  customer: 'For',
  company: 'Prepared by',
  date: 'Date',
  createdWith: (app: string) => `Created with ${app} by`,
  disclaimer: 'This plan comes without warranty.',
  yes: 'Yes',
  no: 'No',

  summary: {
    cluster: (servers: number) =>
      `${servers} servers work together as one system (a cluster) and run all virtual machines.`,
    single: 'One server runs all virtual machines.',
    platform: (version: number) =>
      `They run on Proxmox VE ${version}, an open-source platform for virtual machines and containers.`,
    platformSingle: (version: number) =>
      `It runs Proxmox VE ${version}, an open-source platform for virtual machines and containers.`,
    rooms: (a: string, b: string) => `The servers stand in two separate rooms: ${a} and ${b}.`,
    ha: 'If a server fails, its virtual machines restart on the other servers on their own.',
    noHa: 'If a server fails, its virtual machines are started on another server by hand.',
    storage: {
      ceph: (copies: number) =>
        `The data is stored ${copies} times, on different servers, without a separate storage system.`,
      zfsCluster:
        'Each server stores the data on its own disks and regularly copies it to another server.',
      zfsSingle: 'The data is stored on the server’s own disks.',
      san: 'The data is stored on a central storage system (SAN) that all servers use.',
      nas: 'The data is stored on a central file storage (NAS) that all servers use.',
      metro:
        'The data is stored on two central storage systems that mirror each other at all times.',
    },
    backup: 'Backups are made regularly and allow lost data to be restored.',
    noBackup: 'Backups are not part of this plan.',
  },

  failures: {
    intro: 'What the planned design does in the most common failures:',
    head: ['What fails', 'Effect', 'What happens'],
    effect: {
      none: 'Keeps running',
      short: 'Short interruption',
      stop: 'Outage',
      restore: 'Restore from backup',
    },
    server: 'One server',
    theServer: 'The server',
    serverSingle: 'All systems stop until the server is repaired or replaced.',
    serverHa:
      'The virtual machines of this server restart on the other servers, usually within a few minutes.',
    roomUnknown: 'This needs enough free memory on the other servers.',
    serverManual:
      'The virtual machines of this server stop. They are started on another server by hand.',
    serverStop:
      'The remaining servers cannot take over everything: some or all systems stop until the server is repaired.',
    replicaLoss: 'Changes made since the last copy, usually a few minutes, are lost.',
    localDisks: (names: string) =>
      `Virtual machines on the server’s own extra storage (${names}) stay off until it is back.`,
    dataDisk: 'One data disk',
    dataDiskPool:
      'No data is lost, because the other disks of the server hold it as well. The disk is replaced while everything keeps running.',
    dataDiskText:
      'No data is lost, because more copies exist. The disk is replaced while everything keeps running.',
    systemDisk: 'One boot disk',
    systemDiskMirror: 'The second, mirrored disk takes over. The failed one is replaced.',
    systemDiskSingle: 'The whole server fails, with the effects described above.',
    switch: 'One network switch',
    onlySwitch: 'The network switch',
    switchNone: 'The second switch takes over. Until the repair, speed and protection are reduced.',
    switchStop: 'Connections are lost: some or all systems cannot be reached until it is replaced.',
    storage: 'The central storage',
    storageStop: 'All virtual machines on it stop until it is repaired or restored elsewhere.',
    storageMetro: 'The second, mirrored storage system takes over.',
    storageMetroManual:
      'The mirrored data is safe, but the second storage system does not take over on its own.',
    room: 'A whole room',
    roomHa: 'The virtual machines of this room restart in the other room.',
    roomManual:
      'The systems in the other room keep running. Those of the failed room are started there by hand.',
    roomStop: 'Some or all systems stop until the room is back.',
    data: 'Data is deleted or encrypted by malware',
    dataRestore: 'The affected systems are restored from a backup.',
    dataReach: (span: string) => `The oldest backups go back ${span}.`,
    dataLost: 'The data is lost, because backups are not part of this plan.',
  },

  capacity: {
    servers: 'Servers',
    perServer: 'Each server',
    hardware: (cores: number, ram: string) =>
      [cores ? n(cores, 'processor core') : '', ram ? `${ram} memory` : '']
        .filter(Boolean)
        .join(', '),
    network: 'Network ports per server',
    room: 'Room for virtual machines',
    roomText: (ram: string, vcpus: number | null) =>
      [ram ? `${ram} memory` : '', vcpus ? n(vcpus, 'virtual processor') : '']
        .filter(Boolean)
        .join(', '),
    roomHa: 'One failed server is already allowed for.',
    storage: 'Usable storage',
    storageText: (tb: string) => `${tb} recommended at most, so that a failure can be absorbed`,
    storageReserve: (tb: string) => `${tb} recommended at most, so that there is room for growth`,
    planned: 'Planned data',
  },

  backup: {
    none: 'Backups are not part of this plan. Deleted or damaged data cannot be restored.',
    software: 'Software',
    schedule: 'When',
    daily: (time: string) => `Every day at ${time}`,
    keep: 'Kept',
    last: (c: number) => `the last ${c}`,
    levels: {
      daily: (c: number) => `${c} daily`,
      weekly: (c: number) => `${c} weekly`,
      monthly: (c: number) => `${c} monthly`,
      yearly: (c: number) => `${c} yearly`,
    },
    keepAll: 'All backups',
    reach: 'Goes back',
    days: (d: number) => n(d, 'day'),
    months: (m: number) => `about ${n(m, 'month')}`,
    years: (y: number) => `about ${n(y, 'year')}`,
    place: 'Stored on',
    places: {
      dedicated: 'A separate backup server',
      vm: 'A virtual machine on the same servers',
      remote: 'A backup server at another site',
    },
    offsite: 'Second copy in another place',
    encrypted: 'Encrypted',
    test: 'Restore is tested',
    every: { month: 'Every month', quarter: 'Every quarter', year: 'Every year' },
  },

  addressesHead: ['IP address', 'Device', 'Port', 'Network', 'VLAN', 'Subnet'],
  suggested: (address: string) => `${address} (suggested)`,
  risksIntro: 'These points differ from common best practice and were accepted on purpose.',
  noReview: 'All checks passed.',
  costsHead: ['Product', 'Level', 'Quantity', 'Per year'],
  costsTotal: 'Total',
  costsNote: (date: string) =>
    `List prices without VAT, as of ${date}. Hardware, installation and other software are not included.`,
  perCpu: (cpus: number) => `${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'}`,
  perServer: (servers: number) => n(servers, 'server'),
  seeNetwork: 'See the chapters Network and Switch ports.',
  seeGuide: 'See the chapter QDevice guide.',
  filesLeftOut: 'The contents of files and scripts are left out of this document.',
};

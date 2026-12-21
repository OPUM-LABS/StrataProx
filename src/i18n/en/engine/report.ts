import type { OrgTopic, SecurityTopic } from '../../../engine/securityConcept.ts';
import type { ReportChapter, ReportLevel, SecurityFramework } from '../../../model/schema.ts';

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
    security: 'Security concept',
    migration: 'Moving the existing VMs',
    windows: 'Windows Server licences',
    guests: 'Virtual machines and containers',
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
    handover: 'Handover record',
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
      localCluster: 'Each server stores the data of its virtual machines on its own disks only.',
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
    power: 'A longer power failure',
    powerText:
      'The battery (UPS) lets the servers shut down cleanly, so no data is damaged. All systems stop until the power is back.',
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
    serverLocal:
      'The virtual machines of this server stop until it is repaired, or are restored from the backup on another server.',
    serverStop:
      'The remaining servers cannot take over everything: some or all systems stop until the server is repaired.',
    replicaLoss: 'Changes made since the last copy, usually a few minutes, are lost.',
    localDisks: (names: string) =>
      `Virtual machines on the server’s own extra storage (${names}) stay off until it is back.`,
    dataDisk: 'One data disk',
    dataDiskLocal:
      'The virtual machines on this disk stop. The disk is replaced and they are restored from the backup; changes since then are lost. A hardware RAID avoids this.',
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
    jobs: 'Backup jobs',
    jobsHead: ['When', 'What', 'To', 'Kept by the job'],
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

  security: {
    intro:
      'This chapter sums up what the plan does for information security and which points are still open. It describes the plan, not the finished installation.',
    frameworkIntro: {
      iso27001:
        'The references point to ISO/IEC 27001:2022: numbers with an A to Annex A, the others to the chapters of the standard.',
      grundschutz:
        'The references point to the building blocks of the BSI IT-Grundschutz Compendium, Edition 2023, and to the BSI standards 200-2 and 200-3.',
      nis2: 'The references point to the NIS2 Directive, (EU) 2022/2555. Whether it applies depends on the country, the sector and the size of the organisation.',
      dsv: 'The references point to the articles of the Swiss Data Protection Act (DSG, SR 235.1) and its Ordinance (DSV, SR 235.11, as at 1 December 2025). They concern personal data.',
    } satisfies Record<SecurityFramework, string>,
    reference: 'Reference',
    nothing: '—',
    accepted: (title: string) => `${title} (accepted risk).`,
    planTitle: 'In the plan',
    planHead: ['Topic', 'Planned', 'Still open'],
    topics: {
      access: 'Access',
      network: 'Network protection',
      encryption: 'Encryption',
      backup: 'Backups',
      availability: 'Availability',
      logging: 'Logs and alerts',
      updates: 'Updates',
    } satisfies Record<SecurityTopic, string>,
    every: { week: 'every week', month: 'every month', quarter: 'every quarter' },
    planned: {
      admins: 'Every administrator has an account of their own.',
      adminsDirectory:
        'Every administrator has an account of their own, from the directory of the organisation.',
      secondFactor: 'Administrators sign in with a second factor.',
      sshKeys: 'Remote access to the servers (SSH) works only with keys, not with passwords.',
      vlans: 'The kinds of network traffic are separated from each other.',
      firewall: (from: string) =>
        `A firewall lets only these addresses reach the administration: ${from}.`,
      oob: 'The remote maintenance of the servers has a network of its own.',
      backupsEncrypted: 'Backups are encrypted before they leave the servers.',
      disksEncrypted: 'The Ceph data disks are encrypted.',
      certificate: 'The web interface has a trusted certificate.',
      backup: 'Backups are made regularly.',
      offsite: 'A second copy is kept in another place.',
      remote: 'The backups are kept in another place.',
      backupRights: 'The servers can write backups, but not delete them.',
      backupVerified: 'Stored backups are checked for damage.',
      restoreTest: (every: string) => `Restoring is tested: ${every.toLowerCase()}.`,
      serverHa: 'If a server fails, its virtual machines restart on the others.',
      serverManual: 'If a server fails, its virtual machines are started on another one by hand.',
      switches: 'One network switch can fail.',
      bootDisks: 'The system disks of the servers are mirrored.',
      copies: 'Ceph stores the data several times, on different servers.',
      mirrored: 'Two central storage systems mirror each other.',
      rooms: (a: string, b: string) => `One of the two rooms (${a}, ${b}) can fail.`,
      ups: 'A UPS lets the servers shut down cleanly in a power failure.',
      monitoring: 'A monitoring system records and watches the servers.',
      taskLog: 'Changes to the platform are logged with the name of the administrator.',
      syslog: (server: string) => `The logs are also kept on a separate server (${server}).`,
      alerts: 'Failures are reported automatically.',
      updates: (every: string, cluster: boolean) =>
        `Updates are installed ${every}${cluster ? ', one server at a time' : ''}.`,
      enterprise: 'They come from the tested enterprise source, with a subscription.',
      lifecycle: 'The end of support of the platform is checked regularly.',
    },
    open: {
      centralEncryption: 'The encryption of the central storage is set on the storage itself.',
      disksPlain: 'The data disks in the servers are not encrypted.',
      disksPartly: 'Only the Ceph data disks are encrypted, the other ones are not.',
      ownCertificate: 'The web interface uses its own certificate, which browsers warn about.',
      veeamEncryption: 'The encryption of the Veeam backups is set in Veeam.',
      server: 'If a server fails, some or all systems stop.',
      single: 'There is only one server: if it fails, all systems stop.',
      switch: 'If a network switch fails, connections are lost.',
      centralStorage: 'If the whole central storage fails, the virtual machines on it stop.',
      bootDisk: 'The system disk of each server is not mirrored.',
      room: 'If one of the two rooms fails, some or all systems stop.',
      noUps: 'There is no UPS: a power failure stops all servers hard.',
      noSyslog: 'The logs are only on the servers themselves.',
    },
    orgTitle: 'To be settled by the organisation',
    orgIntro:
      'No technical plan can cover these points. They are listed so that none is forgotten.',
    orgHead: ['Topic', 'To settle'],
    org: {
      responsibility: {
        title: 'Responsibility',
        text: 'Who is responsible for information security, and who for running the platform?',
      },
      risk: {
        title: 'Risks and need for protection',
        text: 'Which data and systems are there, and how well must they be protected? Review this regularly.',
      },
      incident: {
        title: 'Security incidents',
        text: 'Who decides in an incident, who is informed, and which reports to authorities are required?',
      },
      physical: {
        title: 'Access to the rooms',
        text: 'Who may enter the server rooms? Power, cooling, fire and water protection.',
      },
      guests: {
        title: 'Virtual machines',
        text: 'Updates, malware protection, accounts and logs inside the virtual machines and applications.',
      },
      training: {
        title: 'Training',
        text: 'Staff and administrators know the rules and typical attacks.',
      },
      suppliers: {
        title: 'Service providers',
        text: 'Contracts with everyone who has access to the systems or stores backups.',
      },
      disposal: {
        title: 'Deletion and disposal',
        text: 'How long data is kept, and how disks are erased or destroyed.',
      },
    } satisfies Record<OrgTopic, { title: string; text: string }>,
    dsvLogs:
      'Where Article 4 DSV requires logging, the logs of the processing are kept for at least one year, separate from the system. That concerns the applications; the storage time is set on the log server.',
    noCompliance:
      'This chapter is neither a certificate nor legal advice. It does not confirm that a standard or law is met.',
  },

  migration: {
    intro: (from: string) =>
      `The virtual machines move from ${from} to the new servers one group after another, not all at once.`,
    vms: 'Virtual machines',
    data: 'Data',
    time: 'Time to copy all the data',
    timeText: (hours: string) =>
      `at least ${hours} hours over the network line, in practice clearly more`,
    open: 'still open',
    stepsTitle: 'How it goes',
    steps: [
      'All virtual machines are listed, with what depends on them and how long they may be down.',
      'One unimportant machine moves first as a test. It shows how long the others will take.',
      'The others follow group by group, at agreed times. Each one is switched off, copied and started on the new servers.',
      'Someone who works with the system confirms that it runs.',
      'The old environment stays switched off but available for at least two weeks.',
    ],
    downtime:
      'Every virtual machine is down while it moves. How long depends on its size; the test shows it.',
    back: 'Until the old environment is dismantled, there is a way back for each machine. What changed on the new servers in the meantime would then be lost.',
    vsan: 'The data is on VMware vSAN and must first be copied to another storage. That needs extra space and time.',
  },

  guests: {
    intro: (count: number, cores: number, memory: string, disk: string) =>
      `${count === 1 ? 'One virtual machine or container is' : `${count} virtual machines and containers are`} recorded, with ${cores} virtual cores, ${memory} of memory and ${disk} of disk space in total.`,
    id: 'ID',
    name: 'Name',
    purpose: 'Purpose',
    system: 'Type',
    cores: 'Cores',
    memory: 'Memory',
    disk: 'Disk',
    storage: 'Storage',
    networkTitle: 'Network and operation',
    network: 'Network',
    address: 'IP address',
    gateway: 'Gateway',
    pool: 'Pool',
    onboot: 'Starts at boot',
    ha: 'High availability',
    disksTitle: 'Further disks',
    path: 'Folder in the guest',
    backup: 'In backups',
    extrasTitle: 'Devices and shared folders',
    device: 'Device of the host',
    folders: 'Shared folders (host → guest)',
    tag: (tag: string) =>
      `Guests created with the commands of this plan carry the tag \`${tag}\` in Proxmox VE.`,
    foldersNote: (names: string) =>
      `Shared folders are not part of the backup of these guests and need one of their own: ${names}.`,
    unknown: (names: string) =>
      `Taken over from a server, so part of the details is not recorded (–): ${names}.`,
  },

  windows: {
    intro:
      'The virtual machines with Windows Server need licences from Microsoft. They are not part of the Proxmox subscription.',
    vms: 'Virtual machines with Windows Server',
    edition: 'Edition',
    channel: 'Kind of licence',
    channels: {
      oem: 'OEM or ROK, bought with the servers',
      volume: 'Volume licence',
      subscription: 'Subscription, or with Software Assurance',
    },
    licences: 'Core licences',
    counted: 'Counted as',
    byCore: (servers: number, cores: string, sets: number) =>
      `${servers} × ${cores} cores${sets > 1 ? ` × ${sets} (once per two virtual machines)` : ''}`,
    byVm: (vms: number, cores: number) => `${vms} virtual machines × ${cores} virtual cores`,
    activation: 'Activation',
    activations: {
      oem: 'Key on the sticker of each server',
      ad: 'Through Active Directory',
      kms: 'Own KMS host',
      mak: 'Multiple activation key (MAK)',
    },
    cals: 'Client access licences (CAL)',
    rds: 'Remote desktop CALs',
    calTypes: { user: 'per user', device: 'per device' },
    open: 'still open',
    moves: (vms: number | null) =>
      `Virtual machines can move to any server, while a licence may change servers only every 90 days. That is why every server is licensed${vms === null ? ', for any number of virtual machines' : ` for ${vms} virtual machines with Windows Server at a time`}.`,
    movesByVm:
      'Counted by virtual machine, the licences may move with it inside the cluster, as long as the subscription or Software Assurance lasts.',
    oem: 'OEM and ROK licences belong to the server they were bought with and do not move to a replacement.',
    disclaimer:
      'This count helps with planning. Binding are the contract with Microsoft and the confirmation of the reseller.',
  },

  handover: {
    intro:
      'This record is filled in and signed when the installation is handed over. The checks are those of the plan.',
    checksTitle: 'Checks',
    checksHead: ['Check', 'Passed', 'Date', 'Remarks'],
    passed: 'yes',
    failed: 'no',
    openTitle: 'Open points',
    noOpen: 'The plan has no open warnings and no accepted risks.',
    openPoint: 'open',
    accepted: 'accepted risk',
    ownPoints: 'Further open points, with who settles them and by when:',
    ownHead: ['Point', 'Who', 'By when'],
    givenTitle: 'Handed over',
    givenHead: ['What', 'Received'],
    given: {
      docs: 'Documentation: technical design and complete plan',
      project: 'Project file and configuration files',
      passwords: 'Passwords of the servers (root) and of their remote management',
      accounts: 'Administrator accounts with a second factor',
      backupKey: 'Key of the encrypted backups, kept outside the installation',
      licences: 'Subscription keys and their expiry dates',
      windows: 'Proof of the Windows Server licences and CALs, with their keys',
      routines: 'Routines for running it (updates, checks, restore tests) explained',
      contacts: 'Contacts for support and emergencies',
    },
    signTitle: 'Signatures',
    signHead: ['', 'Name', 'Date', 'Signature'],
    customer: 'Customer',
    contractor: 'Contractor',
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

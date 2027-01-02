// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Texts produced by src/engine/summaryFacts.ts and src/engine/haReadiness.ts. */
export const summary = {
  dash: '—',
  groups: {
    cluster: 'Cluster & compute',
    network: 'Network',
    storage: 'Storage',
    backup: 'Backup & operations',
  },
  labels: {
    accounts: 'Accounts of the admins',
    haOf: 'Watched by HA',
    timeServers: 'Time servers',
    topology: 'Topology',
    nodes: 'Servers',
    quorum: 'Quorum',
    toleratedFailures: 'Failures without losing the majority',
    perServer: 'Per server',
    guestRoom: 'Room for guests',
    windows: 'Windows Server',
    plannedLoad: 'Planned load',
    job: (id: string) => `Backup job ${id}`,
    ha: 'High availability',
    guestRam: 'Guest RAM',
    vcpuRatio: 'vCPU per core',
    pve: 'Proxmox VE',
    subscriptions: 'Subscriptions',
    nicsPerNode: 'NICs per server',
    bonds: 'Bonds',
    vlans: 'VLANs',
    corosync: 'Corosync',
    stack: 'Stack',
    routing: 'Connects the networks',
    sdn: 'SDN',
    primary: 'For new VMs',
    san: 'SAN',
    extra: (id: string) => `Storage ${id}`,
    protocol: 'Protocol',
    storageNetwork: 'Storage network',
    bootDisks: 'Boot disks',
    bootSsd: 'Boot SSDs',
    dataSsd: 'SSDs for the VMs',
    localType: 'Local storage',
    zfsDisks: 'ZFS disks',
    capacity: 'Capacity',
    cephOsds: 'Ceph OSDs',
    cephCapacity: 'Ceph capacity',
    plannedData: 'Planned data',
    backup: 'Backup',
    pbsPlacement: 'PBS placement',
    offsiteCopy: 'Offsite copy',
    messages: 'Messages about failures go to',
    security: 'Security',
    ups: 'UPS',
    monitoring: 'Monitoring',
    manager: 'Datacenter Manager',
    features: 'Features',
  },
  values: {
    onlyAway: 'no: the only backups are at another site',
    onlyOn: (hosts: string) => `only on ${hosts}`,
    backupsEncrypted: 'encrypted backups',
    osdsEncrypted: 'encrypted Ceph disks',
    sshKeys: 'SSH with keys only',
    syslog: (ip: string) => `logs to ${ip}`,
    certAcme: 'Let’s Encrypt certificate',
    windows: (vms: number, edition: string, licences: string | null) =>
      `${vms === 1 ? '1 VM' : `${vms} VMs`} · ${edition}${licences ? ` · ${licences} core licences` : ''}`,
    certCustom: 'certificate of the own CA',
    ups: (count: number, minutes: number) => `${count}× for ${minutes} minutes at full load`,
    manager: {
      own: 'on a machine of its own',
      vm: 'in a VM of this cluster',
      elsewhere: 'at another place',
    },
    monitoring: {
      influxdb: 'InfluxDB',
      graphite: 'Graphite',
      agent: 'another system, through the API',
    },
    hardware: (cores: string, ram: string) => `${cores} cores · ${ram} RAM`,
    load: (vcpu: string, ram: string) => `${vcpu} vCPU · ${ram} RAM`,
    vcpus: (n: number, perCore: number) => `${n} vCPU (${perCore} per core)`,
    guestRoom: (room: string, ha: boolean) => `${room}${ha ? ' · with 1 server down' : ''}`,
    ramUse: (use: string, after: string | null) =>
      `${use} used${after ? ` · ${after} with 1 server down` : ''}`,
    ratio: (ratio: string, after: string | null) =>
      `${ratio}${after ? ` · ${after} with 1 server down` : ''}`,
    cluster: (nodes: number, name: string) => `${nodes}-server cluster “${name}”`,
    standalone: 'Single server',
    /** `address` is empty when no QDevice address is known. */
    quorum: (votes: number, hasQDevice: boolean, address: string, required: number) =>
      `${votes} votes${hasQDevice ? ` (incl. QDevice${address ? ` ${address}` : ''})` : ''}, ${required} required`,
    nodeCount: (n: number) => plural(n, 'server'),
    pveSubscription: (tier: string, cpus: number) =>
      `Proxmox VE ${tier} (${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'})`,
    subscriptions: (list: string, price: string) => `${list} · ${price} per year (list price, net)`,
    pve: (version: number, enterprise: boolean) =>
      `${version}.x · ${enterprise ? 'enterprise' : 'no-subscription'} repository`,
    bond: (name: string, ports: number, speed: string, mode: string) =>
      `${name} (${ports}× ${speed}, ${mode})`,
    timeDebian: 'those of Debian, on the internet',
    dnsSelf: (ip: string) =>
      `${ip} (only in the design: the servers ask a service of their own, and which one that asks was not read)`,
    dnsOther: (ip: string, read: string) => `${ip} (the servers use ${read})`,
    timeOpen: 'not entered',
    none: 'none',
    noneUsed: 'none used',
    notAvailable: 'not available',
    /** `link` is `link0` or `link1`. */
    corosyncOn: (link: string, iface: string) => `${link} on ${iface}`,
    stackSdn: 'Proxmox SDN on Linux bridges',
    stackLinux: 'Linux bridges & bonds',
    san: (protocol: string, paths: number) => `${protocol}, ${plural(paths, 'path')}`,
    sanMetro: (protocol: string, feature: string, paths: number) =>
      `${protocol}, two arrays mirrored (${feature}), ${plural(paths, 'path')} to each`,
    metroOther: 'metro',
    fullMesh: (mode: string) => `Full mesh, ${mode}`,
    dedicated: 'Apart from the VM traffic',
    partly: (hosts: string) => `Apart from the VM traffic, but not on ${hosts}`,
    shared: 'Together with the VM traffic',
    withVms: (link: string) => `${link}, together with the VMs`,
    bootZfsMirror: 'ZFS RAID1 mirror',
    bootSingle: 'Single disk',
    bootHwRaid: 'Hardware RAID 1 (boot kit)',
    yes: 'Yes',
    no: 'No',
    gpuPassthrough: 'GPU passthrough',
    nestedVirt: 'nested virtualization',
    vlanAwareBridges: 'VLAN-aware bridges',
    osdsUniform: (count: number, size: string, media: string, perNode: number) =>
      `${count} × ${size} ${media} (${plural(perNode, 'OSD')} per server)`,
    osdsMixed: (count: number, hosts: string) => `${count} OSDs — ${hosts}`,
    /** `stranded` is null when no raw capacity is stranded. */
    cephCapacity: (
      raw: string,
      usable: string,
      size: number,
      minSize: number,
      plan: string,
      stranded: string | null,
    ) =>
      `${raw} raw · ${usable} usable (size ${size}/min ${minSize}) · plan ≤ ${plan}${stranded ? ` · ${stranded} raw unusable (uneven servers)` : ''}`,
    /** `raw` is null for a SAN or NAS. */
    capacity: (raw: string | null, usable: string, plan: string, replicated: boolean) =>
      `${raw ? `${raw} raw · ` : ''}${usable} usable${replicated ? ' (one replica per VM)' : ''} · plan ≤ ${plan}`,
    plannedData: (tb: string, fill: string) => `${tb} (${fill} of usable)`,
  },
  ha: {
    notRequested: {
      label: 'HA not requested',
      detail: 'Guests are not restarted automatically after a server failure.',
    },
    impossible: {
      label: 'HA not possible',
      detailCluster: (votes: number) =>
        `${votes} votes cannot keep quorum after a server failure — add a server or a QDevice.`,
      detailStandalone: 'A single server cannot fail over to anything.',
    },
    blocked: {
      label: 'HA at risk',
      detail: (critical: number) =>
        `${critical} critical issue${critical === 1 ? '' : 's'} must be resolved.`,
    },
    readyWithWarnings: {
      label: 'HA ready, with warnings',
      detail: (failures: number, warnings: number) =>
        `Survives ${failures} server failure${failures === 1 ? '' : 's'}; ${warnings} ${warnings === 1 ? 'warning remains' : 'warnings remain'}.`,
    },
    ready: {
      label: 'HA ready',
      detail: (failures: number) =>
        `Survives ${failures} server failure${failures === 1 ? '' : 's'} with quorum.`,
      accepted: (n: number) =>
        n === 1 ? '1 critical risk is accepted.' : `${n} critical risks are accepted.`,
    },
  },
};

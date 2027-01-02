// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { summary as en } from '../../en/engine/summary.ts';
import type { Translation } from '../../types.ts';

export const summary: Translation<typeof en> = {
  dash: '—',
  groups: {
    cluster: 'Cluster & Compute',
    network: 'Netzwerk',
    storage: 'Speicher',
    backup: 'Backup & Betrieb',
  },
  labels: {
    accounts: 'Konten der Admins',
    haOf: 'Von HA überwacht',
    timeServers: 'Zeitserver',
    topology: 'Topologie',
    nodes: 'Server',
    quorum: 'Quorum',
    toleratedFailures: 'Ausfälle ohne Verlust der Mehrheit',
    perServer: 'Pro Server',
    guestRoom: 'Platz für Gäste',
    windows: 'Windows Server',
    plannedLoad: 'Geplante Last',
    job: (id) => `Backup-Job ${id}`,
    ha: 'Hochverfügbarkeit',
    guestRam: 'Gast-RAM',
    vcpuRatio: 'vCPU pro Kern',
    pve: 'Proxmox VE',
    subscriptions: 'Subscriptions',
    nicsPerNode: 'NICs pro Server',
    bonds: 'Bonds',
    vlans: 'VLANs',
    corosync: 'Corosync',
    stack: 'Netzwerk-Stack',
    routing: 'Verbindet die Netze',
    sdn: 'SDN',
    primary: 'Für neue VMs',
    san: 'SAN',
    extra: (id) => `Speicher ${id}`,
    protocol: 'Protokoll',
    storageNetwork: 'Speichernetzwerk',
    bootSsd: 'Boot-SSDs',
    dataSsd: 'SSDs für die VMs',
    bootDisks: 'Boot-Disks',
    localType: 'Lokaler Speicher',
    zfsDisks: 'ZFS-Disks',
    capacity: 'Kapazität',
    cephOsds: 'Ceph-OSDs',
    cephCapacity: 'Ceph-Kapazität',
    plannedData: 'Geplante Daten',
    backup: 'Backup',
    pbsPlacement: 'PBS-Platzierung',
    offsiteCopy: 'Externe Kopie',
    messages: 'Meldungen über Ausfälle gehen an',
    security: 'Sicherheit',
    ups: 'USV',
    monitoring: 'Monitoring',
    manager: 'Datacenter Manager',
    features: 'Funktionen',
  },
  values: {
    onlyAway: 'nein: Die einzigen Backups liegen an einem anderen Standort',
    onlyOn: (hosts) => `nur auf ${hosts}`,
    backupsEncrypted: 'verschlüsselte Backups',
    osdsEncrypted: 'verschlüsselte Ceph-Disks',
    sshKeys: 'SSH nur mit Schlüsseln',
    syslog: (ip) => `Logs an ${ip}`,
    certAcme: 'Let’s-Encrypt-Zertifikat',
    windows: (vms, edition, licences) =>
      `${vms === 1 ? '1 VM' : `${vms} VMs`} · ${edition}${licences ? ` · ${licences} Core-Lizenzen` : ''}`,
    certCustom: 'Zertifikat der eigenen CA',
    ups: (count, minutes) => `${count}× für ${minutes} Minuten bei voller Last`,
    manager: {
      own: 'auf eigener Maschine',
      vm: 'in einer VM dieses Clusters',
      elsewhere: 'an einem anderen Ort',
    },
    monitoring: {
      influxdb: 'InfluxDB',
      graphite: 'Graphite',
      agent: 'anderes System, über die API',
    },
    hardware: (cores, ram) => `${cores} Kerne · ${ram} RAM`,
    load: (vcpu, ram) => `${vcpu} vCPU · ${ram} RAM`,
    vcpus: (n, perCore) => `${n} vCPU (${perCore} pro Kern)`,
    guestRoom: (room, ha) => `${room}${ha ? ' · mit 1 ausgefallenen Server' : ''}`,
    ramUse: (use, after) => `${use} belegt${after ? ` · ${after} mit 1 ausgefallenen Server` : ''}`,
    ratio: (ratio, after) => `${ratio}${after ? ` · ${after} mit 1 ausgefallenen Server` : ''}`,
    cluster: (nodes, name) => `${nodes}-Server-Cluster „${name}“`,
    standalone: 'Einzelner Server',
    quorum: (votes, hasQDevice, address, required) =>
      `${votes} Stimmen${hasQDevice ? ` (inkl. QDevice${address ? ` ${address}` : ''})` : ''}, ${required} erforderlich`,
    nodeCount: (n) => `${n} Server`,
    pveSubscription: (tier, cpus) => `Proxmox VE ${tier} (${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'})`,
    subscriptions: (list, price) => `${list} · ${price} pro Jahr (Listenpreis, netto)`,
    pve: (version, enterprise) =>
      `${version}.x · ${enterprise ? 'Enterprise' : 'No-Subscription'}-Repository`,
    bond: (name, ports, speed, mode) => `${name} (${ports}× ${speed}, ${mode})`,
    timeDebian: 'die von Debian, im Internet',
    dnsSelf: (ip) =>
      `${ip} (nur in der Planung: Die Server fragen einen eigenen Dienst, und wen dieser fragt, wurde nicht gelesen)`,
    dnsOther: (ip, read) => `${ip} (die Server nutzen ${read})`,
    timeOpen: 'nicht eingetragen',
    none: 'keine',
    noneUsed: 'keine verwendet',
    notAvailable: 'nicht verfügbar',
    corosyncOn: (link, iface) => `${link} auf ${iface}`,
    stackSdn: 'Proxmox SDN auf Linux-Bridges',
    stackLinux: 'Linux-Bridges & Bonds',
    san: (protocol, paths) => `${protocol}, ${paths} ${paths === 1 ? 'Pfad' : 'Pfade'}`,
    sanMetro: (protocol, feature, paths) =>
      `${protocol}, zwei gespiegelte Arrays (${feature}), ${paths} ${paths === 1 ? 'Pfad' : 'Pfade'} zu jedem`,
    metroOther: 'Metro',
    fullMesh: (mode) => `Full Mesh, ${mode}`,
    dedicated: 'Getrennt vom Verkehr der VMs',
    partly: (hosts) => `Getrennt vom Verkehr der VMs, aber nicht auf ${hosts}`,
    shared: 'Zusammen mit dem Verkehr der VMs',
    withVms: (link) => `${link}, zusammen mit den VMs`,
    bootZfsMirror: 'ZFS-RAID1-Spiegel',
    bootSingle: 'Einzelne Disk',
    bootHwRaid: 'Hardware-RAID 1 (Boot-Kit)',
    yes: 'Ja',
    no: 'Nein',
    gpuPassthrough: 'GPU-Passthrough',
    nestedVirt: 'verschachtelte Virtualisierung',
    vlanAwareBridges: 'VLAN-fähige Bridges',
    osdsUniform: (count, size, media, perNode) =>
      `${count} × ${size} ${media} (${perNode} ${perNode === 1 ? 'OSD' : 'OSDs'} pro Server)`,
    osdsMixed: (count, hosts) => `${count} OSDs – ${hosts}`,
    cephCapacity: (raw, usable, size, minSize, plan, stranded) =>
      `${raw} brutto · ${usable} nutzbar (size ${size}/min ${minSize}) · Planung ≤ ${plan}${stranded ? ` · ${stranded} brutto nicht nutzbar (ungleiche Server)` : ''}`,
    capacity: (raw, usable, plan, replicated) =>
      `${raw ? `${raw} brutto · ` : ''}${usable} nutzbar${replicated ? ' (ein Replikat pro VM)' : ''} · Planung ≤ ${plan}`,
    plannedData: (tb, fill) => `${tb} (${fill} der nutzbaren Kapazität)`,
  },
  ha: {
    notRequested: {
      label: 'HA nicht gewünscht',
      detail: 'Gäste werden nach einem Serverausfall nicht automatisch neu gestartet.',
    },
    impossible: {
      label: 'HA nicht möglich',
      detailCluster: (votes) =>
        `${votes} Stimmen können das Quorum nach einem Serverausfall nicht halten – einen Server oder ein QDevice ergänzen.`,
      detailStandalone: 'Ein einzelner Server hat nichts, worauf er ausweichen kann.',
    },
    blocked: {
      label: 'HA gefährdet',
      detail: (critical) =>
        `${critical} ${critical === 1 ? 'kritisches Problem muss' : 'kritische Probleme müssen'} behoben werden.`,
    },
    readyWithWarnings: {
      label: 'HA bereit, mit Warnungen',
      detail: (failures, warnings) =>
        `Übersteht ${failures} ${failures === 1 ? 'Serverausfall' : 'Serverausfälle'}; ${warnings} ${warnings === 1 ? 'Warnung bleibt' : 'Warnungen bleiben'} offen.`,
    },
    ready: {
      label: 'HA bereit',
      detail: (failures) =>
        `Übersteht ${failures} ${failures === 1 ? 'Serverausfall' : 'Serverausfälle'} mit Quorum.`,
      accepted: (n) =>
        n === 1 ? '1 kritisches Risiko ist akzeptiert.' : `${n} kritische Risiken sind akzeptiert.`,
    },
  },
};

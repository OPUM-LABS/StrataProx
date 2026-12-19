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
    topology: 'Topologie',
    nodes: 'Knoten',
    quorum: 'Quorum',
    toleratedFailures: 'Tolerierte Ausfälle',
    perServer: 'Pro Server',
    guestRoom: 'Platz für Gäste',
    plannedLoad: 'Geplante Last',
    guestRam: 'Gast-RAM',
    vcpuRatio: 'vCPU pro Kern',
    pve: 'Proxmox VE',
    subscriptions: 'Subskriptionen',
    nicsPerNode: 'NICs pro Knoten',
    bonds: 'Bonds',
    vlans: 'VLANs',
    corosync: 'Corosync',
    stack: 'Netzwerk-Stack',
    sdn: 'SDN',
    primary: 'Primärer Speicher',
    san: 'SAN',
    extra: (id) => `Weiterer: ${id}`,
    protocol: 'Protokoll',
    storageNetwork: 'Speichernetzwerk',
    bootDisks: 'Boot-Disks',
    zfsDisks: 'ZFS-Disks',
    capacity: 'Kapazität',
    cephOsds: 'Ceph-OSDs',
    cephCapacity: 'Ceph-Kapazität',
    plannedData: 'Geplante Daten',
    backup: 'Backup',
    pbsPlacement: 'PBS-Platzierung',
    offsiteCopy: 'Externe Kopie',
    features: 'Funktionen',
  },
  values: {
    hardware: (cores, ram) => `${cores} Kerne · ${ram} RAM`,
    load: (vcpu, ram) => `${vcpu} vCPU · ${ram} RAM`,
    vcpus: (n, perCore) => `${n} vCPU (${perCore} pro Kern)`,
    guestRoom: (room, ha) => `${room}${ha ? ' · mit 1 ausgefallenen Server' : ''}`,
    ramUse: (use, after) => `${use} belegt${after ? ` · ${after} mit 1 ausgefallenen Server` : ''}`,
    ratio: (ratio, after) => `${ratio}${after ? ` · ${after} mit 1 ausgefallenen Server` : ''}`,
    cluster: (nodes, name) => `${nodes}-Knoten-Cluster „${name}“`,
    standalone: 'Einzelner Knoten',
    quorum: (votes, hasQDevice, address, required) =>
      `${votes} Stimmen${hasQDevice ? ` (inkl. QDevice${address ? ` ${address}` : ''})` : ''}, ${required} erforderlich`,
    nodeCount: (n) => `${n} Knoten`,
    pveSubscription: (tier, cpus) => `Proxmox VE ${tier} (${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'})`,
    subscriptions: (list, price) => `${list} · ${price} pro Jahr (Listenpreis, netto)`,
    pve: (version, enterprise) =>
      `${version}.x · ${enterprise ? 'Enterprise' : 'No-Subscription'}-Repository`,
    bond: (name, speed, mode) => `${name} (2× ${speed}, ${mode})`,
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
    dedicated: 'Dediziert',
    shared: 'Gemeinsam mit anderem Verkehr',
    bootZfsMirror: 'ZFS-RAID1-Spiegel',
    bootSingle: 'Einzelne Disk',
    bootHwRaid: 'Hardware-RAID 1 (Boot-Kit)',
    yes: 'Ja',
    no: 'Nein',
    gpuPassthrough: 'GPU-Passthrough',
    nestedVirt: 'verschachtelte Virtualisierung',
    vlanAwareBridges: 'VLAN-fähige Bridges',
    osdsUniform: (count, size, media, perNode) =>
      `${count} × ${size} ${media} (${perNode} ${perNode === 1 ? 'OSD' : 'OSDs'} pro Knoten)`,
    osdsMixed: (count, hosts) => `${count} OSDs – ${hosts}`,
    cephCapacity: (raw, usable, size, minSize, plan, stranded) =>
      `${raw} brutto · ${usable} nutzbar (size ${size}/min ${minSize}) · Planung ≤ ${plan}${stranded ? ` · ${stranded} brutto nicht nutzbar (ungleiche Knoten)` : ''}`,
    capacity: (raw, usable, plan, replicated) =>
      `${raw ? `${raw} brutto · ` : ''}${usable} nutzbar${replicated ? ' (ein Replikat pro VM)' : ''} · Planung ≤ ${plan}`,
    plannedData: (tb, fill) => `${tb} (${fill} der nutzbaren Kapazität)`,
  },
  ha: {
    notRequested: {
      label: 'HA nicht gewünscht',
      detail: 'Gäste werden nach einem Knotenausfall nicht automatisch neu gestartet.',
    },
    impossible: {
      label: 'HA nicht möglich',
      detailCluster: (votes) =>
        `${votes} Stimmen können das Quorum nach einem Knotenausfall nicht halten – einen Knoten oder ein QDevice ergänzen.`,
      detailStandalone: 'Ein einzelner Knoten hat nichts, worauf er ausweichen kann.',
    },
    blocked: {
      label: 'HA gefährdet',
      detail: (critical) =>
        `${critical} ${critical === 1 ? 'kritisches Problem muss' : 'kritische Probleme müssen'} behoben oder ausdrücklich akzeptiert werden.`,
    },
    readyWithWarnings: {
      label: 'HA bereit, mit Warnungen',
      detail: (failures, warnings) =>
        `Übersteht ${failures} ${failures === 1 ? 'Knotenausfall' : 'Knotenausfälle'}; ${warnings} ${warnings === 1 ? 'Warnung bleibt' : 'Warnungen bleiben'} offen.`,
    },
    ready: {
      label: 'HA bereit',
      detail: (failures) =>
        `Übersteht ${failures} ${failures === 1 ? 'Knotenausfall' : 'Knotenausfälle'} mit Quorum.`,
    },
  },
};

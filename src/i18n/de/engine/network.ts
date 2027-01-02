// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { network as en } from '../../en/engine/network.ts';
import type { Translation } from '../../types.ts';

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export const network: Translation<typeof en> = {
  notes: {
    manualLayout: 'Die Ports sind von Hand verteilt, nicht von StrataProx.',
    fibreChannel:
      'Fibre-Channel-Speicher läuft über die FC-Fabric (HBAs), nicht über diese Ethernet-NICs.',
    roceNics:
      'NVMe/RoCE: Die NICs des Speicher-Links müssen RDMA-fähig sein (RoCE v2), die Switches für das Speicher-VLAN verlustfrei (PFC und ECN).',
    sasStorage:
      'SAS-Speicher ist von den HBAs direkt mit den Array-Controllern verkabelt, nicht über diese Ethernet-NICs.',
    meshTooFewNics: (ports, available) =>
      `Ein Full Mesh braucht ${ports} Ports pro Server und mindestens einen für Management — es sind nur ${available} NICs vorhanden, daher wird stattdessen ein Layout mit Switches erzeugt.`,
    unusedLinks: (names) =>
      `${names.join(', ')} ${plural(names.length, 'trägt', 'tragen')} keinen Verkehr — freie Kapazität, z. B. für ein eigenes Backup-Netz.`,
    corosyncSharedPath:
      'Beide Corosync-Links laufen über denselben physischen Pfad; eine zweite NIC oder ein zweiter Bond bringt echte Link-Redundanz.',
    corosyncLink1Omitted:
      'Corosync link1 entfällt: Er hätte dieselbe Adresse wie link0. 802.1Q aktivieren oder eine NIC ergänzen.',
    jumboNotSet: (link) =>
      `Jumbo Frames sind auf ${link} nicht gesetzt: Ungetaggter Management-Verkehr teilt sich den Link. Management taggen (VLAN-ID) oder dem Speicher einen eigenen Link geben, um MTU 9000 zu nutzen.`,
    cephSingleNetwork:
      'Ceph nutzt ein Netz für Public- und Cluster-Verkehr (OSD-Replikation) — für die meisten Cluster ausreichend; ein separates Cluster-Netz braucht einen weiteren schnellen Link.',
    backupOnManagement:
      'Backup-Verkehr zum Backup-Server läuft über das Management-Netz, sofern er nicht anders geroutet wird.',
    iscsiTwoNetworks:
      'Die zwei Pfade zum SAN sind getrennt: Jeder hat einen eigenen Port, ein eigenes Netz und einen eigenen Switch. Multipath führt sie zusammen, darum sind diese Ports in keinem Bond.',
    iscsiMultipath:
      'iSCSI-Multipath funktioniert am besten mit zwei Interfaces ohne Bond in getrennten Subnetzen (eines pro SAN-Pfad). Den Speicher-Link entsprechend anpassen, wenn das SAN zwei Fabrics nutzt.',
    sdnPhysicalLayer:
      'Mit Proxmox SDN bleibt diese Datei die physische Ebene (Bonds, Bridges, Host-Adressen). Die Gast-VLANs werden nicht hier eingerichtet: Sie sind die VNets der SDN-Zone, einmal für den Cluster festgelegt und beim Anwenden der SDN-Konfiguration auf jeden Server geschrieben.',
    fullMesh: (ports) => `Full Mesh (${ports})`,
    vlanPerGuestNic: 'VLAN pro Gast-NIC gesetzt (tag=…)',
    untaggedGuest: 'Ungetaggter Gastverkehr',
  },
  link: {
    nic: (name, speed) => `${name} (${speed})`,
    bond: (name, members, speed, mode) => `${name} = ${members} (2× ${speed}, ${mode})`,
  },
  renderer: {
    source: '# Proxmox SDN legt seine Netze in diesem Ordner ab. Die Zeile am Ende stehen lassen.',
    generatedBy: (pveVersion) =>
      `# Erzeugt von StrataProx für Proxmox VE ${pveVersion}. Vor dem Anwenden mit \`ifreload -a\` prüfen.`,
    namesAsEntered:
      '# Interface-Namen wie in StrataProx eingegeben — vor dem Anwenden mit `ip -br link` prüfen.',
    namesPinning: (list) =>
      `# NIC-Namen ${list} lassen sich mit \`pve-network-interface-pinning generate\` festlegen; sonst passend zu \`ip link\` umbenennen.`,
    namesReplace: (list) =>
      `# ${list} durch die Interface-Namen dieses Hosts ersetzen (siehe \`ip link\`).`,
    nicNotUsed: (nic, speed) => `# ${nic} (${speed}) — nicht verwendet`,
    speedDedicated: (speed) => `${speed}, dediziert`,
    nicMemberOf: (nic, speed, bond) => `# ${nic} (${speed}) — Mitglied von ${bond}`,
    nicPortOf: (nic, speed, bridge) => `# ${nic} (${speed}) — Port von ${bridge}`,
    bondPortOf: (mode, bridge) => `${mode}, Port von ${bridge}`,
    vmBridge: 'VM-Bridge',
    moreBridge: 'Weitere Bridge',
    meshHeader: (mode, links) =>
      `# --- Full Mesh (${mode}) — ${links} ${plural(links, 'direkter Link', 'direkte Links')} zu den anderen Servern ---`,
    meshOpenFabric: (port, peer) =>
      `# ${port} → Knoten ${peer} (geroutet von FRR OpenFabric; Adresse liegt auf lo in frr.conf)`,
    meshOspf: (port, peer) => `# ${port} → Knoten ${peer} (OSPF Point-to-Point, unnumbered /32)`,
    meshRouted: (port, peer) => `# ${port} → Knoten ${peer} (statische Route, kein Failover)`,
    meshBondMember: (port) => `# ${port} — Mitglied von bond-mesh`,
    meshBroadcastBond: '# Broadcast-Bond über alle Mesh-Ports',
    fabricTitle:
      '# Proxmox VE 9: Mesh als SDN Fabric verwalten, statt frr.conf von Hand zu bearbeiten',
    fabricAdd: (proto) => `# Rechenzentrum → SDN → Fabrics → Hinzufügen → ${proto}`,
    fabricFields: (area, prefix) =>
      `#   Name: mesh${area ? '   Area: 0' : ''}   IPv4-Präfix: ${prefix}`,
    fabricAddNodes: '# Danach jeden Server zur Fabric hinzufügen:',
    fabricNode: (host, ip, ifaces) => `#   ${host}: Router-IP ${ip}  Interfaces ${ifaces}`,
    fabricApply:
      '# Zum Schluss: Rechenzentrum → SDN → Anwenden. Nicht zusätzlich eine manuelle frr.conf ausrollen.',
    hostsHeader: '# /etc/hosts — auf jedem Server ergänzen',
    createCluster: (host) => `# 1) Auf ${host}: Cluster erstellen`,
    joinCluster:
      '# 2) Auf jedem weiteren Server: über die Management-IP des ersten Servers beitreten',
    onNode: (host) => `# auf ${host}`,
    verify: '# 3) Prüfen',
    qdeviceWitness: '# 4) QDevice — auf dem externen Witness-Host:',
    qdeviceEveryNode: '#    auf jedem Server des Clusters:',
    qdeviceOneNode: '#    danach auf einem Server des Clusters:',
    qdeviceGuideTab: '# siehe QDevice-Anleitung im Bereitstellungsplan',
    datacenterHeader:
      '# /etc/pve/datacenter.cfg — oder Rechenzentrum → Optionen → Migrationseinstellungen',
    migrationAndReplication: '# Live-Migration und Speicher-Replikation nutzen dieses Netz:',
    migrationOnly: '# Live-Migration nutzt dieses Netz:',
    cephInit: '# Einmal auf dem ersten Server ausführen, nach `pveceph install` auf allen Servern:',
  },
  sdn: {
    header: (zoneType, zoneId, vnets) =>
      `# Proxmox SDN — ${zoneType}-Zone „${zoneId}“ mit ${vnets} ${plural(vnets, 'VNet', 'VNets')}`,
    clusterWide:
      '# Clusterweit: einmal auf einem beliebigen Server ausführen (oder in der Weboberfläche unter Rechenzentrum → SDN).',
    evpnTools: '# EVPN braucht die Python-Tools von FRR auf jedem Server:',
    onNodes: (hosts) => `# auf ${hosts.length === 1 ? 'dem Server' : hosts.join(', ')}`,
    evpnController: '# BGP-EVPN-Controller (Peers = Management-Adressen aller Server)',
    coreController: (peers, asn, ebgp) =>
      `# BGP zu den Core-Routern ${peers} (AS ${asn}, ${ebgp ? 'eBGP' : 'iBGP'}): die Exit-Knoten melden die VNet-Subnetze`,
    coreSide: (exits, asn) =>
      `# Auf den Core-Routern: ein BGP-Nachbar je Exit-Knoten (${exits}), Remote-AS ${asn}`,
    zone: '# Zone',
    apply: '# Anwenden (lädt das Netzwerk auf jedem Server neu), danach Status prüfen',
    summaryVlan: (zoneType, zoneId, bridge, vnets, tags) =>
      `${zoneType}-Zone ${zoneId} auf ${bridge} · ${vnets} ${plural(vnets, 'VNet', 'VNets')} (${tags})`,
    summarySimple: (zoneType, zoneId, vnets) =>
      `${zoneType}-Zone ${zoneId} (pro Server) · ${vnets} ${plural(vnets, 'VNet', 'VNets')}`,
    summaryOverlay: (zoneType, zoneId, peers, mtu, vnets, tags) =>
      `${zoneType}-Zone ${zoneId} über ${peers} ${plural(peers, 'Peer', 'Peers')}, MTU ${mtu} · ${vnets} ${plural(vnets, 'VNet', 'VNets')} (${tags})`,
  },
  ceph: {
    layout: (osds, size, media) => `${osds} × ${size} ${media}`,
    nodeLossUniform: (remaining, nearfull) =>
      `Fällt ein Server aus, erzeugt Ceph seine Kopien auf den verbleibenden ${remaining} Servern neu; diese müssen danach weiterhin unter der Nearfull-Marke von ${nearfull} bleiben.`,
    nodeLossHost: (host, nearfull) =>
      `Fällt ${host} aus, erzeugt Ceph seine Kopien auf den anderen Servern neu; diese müssen danach weiterhin unter der Nearfull-Marke von ${nearfull} bleiben.`,
    osdLossUniform: (nodes, size, osds, nearfull) =>
      `Bei ${nodes} Servern und ${size} Kopien können die Daten einer ausgefallenen Disk nur auf ${plural(osds, 'das andere OSD', `die anderen ${osds} OSDs`)} desselben Servers wandern, ${plural(osds, 'das', 'die')} unter der Nearfull-Marke von ${nearfull} bleiben ${plural(osds, 'muss', 'müssen')}.`,
    osdLossHost: (nodes, size, osds, host, nearfull) =>
      `Bei ${nodes} Servern und ${size} Kopien können die Daten einer ausgefallenen Disk nur auf ${plural(osds, 'das andere OSD', `die anderen ${osds} OSDs`)} in ${host} wandern, ${plural(osds, 'das', 'die')} unter der Nearfull-Marke von ${nearfull} bleiben ${plural(osds, 'muss', 'müssen')}.`,
    fillTarget: (nearfull) =>
      `Hält den Normalbetrieb unter der Nearfull-Warnung von ${nearfull}, mit Reserve für Wachstum und Umverteilen.`,
  },
  /** The IP plan: devices, the address list and its CSV. */
  standby: 'Ersatzpaar, ohne LACP',
  ipPlan: {
    qdevice: 'QDevice (Witness)',
    portal: (san, n) => `${san}, Portal${n === null ? '' : ` ${n}`}`,
    gateway: 'Gateway',
    notEntered: 'noch nicht eingetragen: die Adresse der Firewall in diesem Netz',
    vnetGateway: (id) => `Gateway von ${id}`,
    oob: 'Fernwartung',
    elsewhere: 'Anderer Standort',
    outside: 'Nicht in diesem Plan',
    suggested: 'Vorschlag',
    storageNotThere: 'beim letzten Lesen auf den Servern nicht als Speicher eingerichtet',
    unread: 'sein Server wurde noch nicht gelesen',
    noStorage: 'beim letzten Lesen auf den Servern nicht als Speicher eingerichtet',
    notThere: 'beim letzten Lesen nicht auf dem Server',
    csvHeader: ['IP-Adresse', 'Gerät', 'Port', 'Netz', 'VLAN', 'Subnetz', 'Status'],
  },
  oob: {
    switchName: (letter, single) => (single ? 'Switch' : `Switch ${letter}`),
    bmc: 'BMC',
    mgmt: 'Management',
    inBand: 'In-Band (VLAN-Interface)',
    controller: (c) => `Controller ${c}`,
    nas: (id) => `NAS ${id}`,
    san: (id, array) => `SAN ${id}${array ? ` (Array ${array})` : ''}`,
    backupHost: { pbs: 'Proxmox Backup Server', veeam: 'Veeam-Server' },
    offsite: 'Externe Kopie der Backups',
  },
  nicGroup: (count, speed) => `${count}× ${speed}`,
};

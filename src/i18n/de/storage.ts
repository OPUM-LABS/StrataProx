import type { storage as en } from '../en/storage.ts';
import type { Translation } from '../types.ts';

export const storage: Translation<typeof en> = {
  step: {
    primaryLabel: 'Wo liegen die VM-Disks?',
    primaryDesc: {
      'zfs-replication':
        'Jeder Knoten hat einen eigenen ZFS-Pool; pvesr repliziert Gäste asynchron (Intervall ≥ 1 min). Beim Failover können die letzten Schreibvorgänge verloren gehen.',
      ceph: 'Verteilter Speicher auf den Cluster-Knoten selbst. Benötigt ≥ 3 Knoten, ein schnelles Netzwerk und Disks an HBA/IT-Mode.',
      'shared-block':
        'LUNs über iSCSI, Fibre Channel oder SAS, oder NVMe over Fabrics, mit Multipath und gemeinsamem LVM darauf.',
      'shared-file':
        'NFS- oder SMB/CIFS-Freigabe für alle Knoten. Einfach, aber das NAS muss selbst hochverfügbar sein.',
    },
    metro: {
      arrays: 'Arrays',
      single: 'Ein Array',
      metro: 'Gespiegeltes Paar (Metro)',
      hint: 'Zwei Arrays spiegeln jeden Schreibvorgang synchron und zeigen den Hosts eine LUN bzw. einen Namespace, mit Pfaden zu beiden. Fällt ein Array aus, übernimmt das andere ohne Neustart.',
      vendor: 'Spiegelungsfunktion',
      other: 'Andere (Metro / Active-Active)',
      witness: (name) => `${name} an einem dritten Standort`,
      witnessOther: 'Witness',
      witnessDesc:
        'Entscheidet, welches Array weiterläuft, wenn sich die beiden nicht mehr sehen. Ohne ihn halten beide an oder laufen beide weiter: Die Daten stehen still oder laufen auseinander.',
      pathsLabel: 'Pfade zu jedem Array',
      pathsHint:
        'Jeder Server erreicht beide Arrays: so viele Pfade zu jedem, insgesamt also doppelt so viele.',
    },
    sanFamily: 'SAN-Protokoll',
    sanFamilies: { scsi: 'SCSI', nvme: 'NVMe over Fabrics' },
    sanTransport: 'Transport',
    sanTransports: {
      iscsi: 'iSCSI',
      fc: 'Fibre Channel',
      sas: 'SAS',
      'nvme-tcp': 'TCP',
      'nvme-roce': 'RoCE (RDMA)',
      'nvme-fc': 'Fibre Channel',
    },
    roceHint:
      'Braucht RDMA-fähige NICs (RoCE v2) im Speichernetz und verlustfreie Switches (PFC und ECN im Speicher-VLAN).',
    sanSpeed: 'Geschwindigkeit je HBA-Port',
    sanSpeedHint: {
      fc: 'Fibre-Channel-Generation der HBAs und der Fabric; die langsamere Seite bestimmt das Tempo.',
      sas: 'SAS-3 (12G) oder SAS-4 (24G); jeder Pfad ist ein HBA-Port, verkabelt mit einem Controller des Arrays.',
      'nvme-fc':
        'Fibre-Channel-Generation der HBAs und der Fabric; NVMe/FC braucht HBAs und ein Array mit FC-NVMe.',
    },
    multipathLabel: 'Pfade zum SAN (Multipath)',
    multipathHint:
      'Unabhängige Pfade über getrennte NICs/HBAs und Switches, Fabrics oder Array-Controller.',
    fileProtocol: 'Dateiprotokoll',
    bootLabel: 'Proxmox-VE-Systemdisk',
    bootMirror: 'ZFS-RAID1-Mirror',
    bootMirrorDesc: 'Zwei Disks, im Installer auswählbar. Übersteht einen Disk-Ausfall.',
    bootSingle: 'Einzelne Disk',
    bootSingleDesc: 'ext4/xfs oder ZFS auf einer Disk. Ein Disk-Ausfall legt den Knoten lahm.',
    bootHwRaid: 'Hardware-RAID 1 / Boot-Kit',
    bootHwRaidDesc:
      'Gespiegeltes Boot-Laufwerk des Herstellers (z. B. Dell BOSS, HPE NS204i). Darauf ext4/xfs installieren – kein ZFS auf Hardware-RAID – und den Controller überwachen.',
    recommended: 'Empfohlen',
    networkTitle: 'Speichernetzwerk',
    dedicatedLabel: 'Eigenes Speichernetzwerk vorhanden',
    dedicatedDesc:
      'Separate NICs (idealerweise auch Switches) nur für Replikations-, Ceph-, iSCSI- oder NFS-Verkehr.',
    topologyLabel: 'Topologie des Speichernetzwerks',
    switched: 'Über Switches',
    switchedDesc:
      'Jeder Knoten ist an Speicher-Switches angeschlossen. Skaliert auf beliebig viele Knoten.',
    fullMesh: 'Full Mesh (direkt verkabelt)',
    fullMeshDesc: (ports) =>
      `Knoten direkt miteinander verkabelt, ohne Speicher-Switch. Jeder Knoten benötigt ${ports} Mesh-${ports === 1 ? 'Port' : 'Ports'}. Typisch für Ceph mit 3 Knoten.`,
    meshModeLabel: 'Routing-Methode im Mesh',
    meshModeDesc: {
      'frr-openfabric':
        'Geroutetes Mesh mit fabricd. Fällt ein Kabel aus, läuft der Verkehr über den dritten Knoten.',
      'frr-ospf': 'Gleiche Ausfallsicherheit mit OSPF (ospfd) — vertraut für Netzwerker.',
      'routed-simple': 'Statische /32-Routen je Gegenstelle. Kein Failover bei einem Kabelbruch.',
      'broadcast-bond':
        'bond-mode broadcast über die Mesh-Ports. Einfach, aber jedes Paket wird dupliziert.',
    },
    pve9Before: 'Proxmox VE 9 kann OpenFabric-/OSPF-Meshes nativ als',
    pve9Fabric: 'SDN-Fabric',
    pve9After:
      'verwalten (Rechenzentrum → SDN → Fabrics); der Plan enthält sowohl die GUI-Schritte als auch die entsprechende FRR-Konfiguration.',
    pve8Install: 'Unter Proxmox VE 8 wird das Mesh manuell eingerichtet:',
    pve8Enable: ' installieren, den Daemon in',
    pve8Deploy: 'aktivieren und je Knoten eine',
    pve8After: 'ausrollen (im Plan erzeugt).',
    corosyncOff: 'Corosync nicht über die reinen Mesh-Verbindungen führen.',
  },
  ceph: {
    title: 'Ceph-Disks & Kapazität',
    description:
      'Das Standard-OSD-Layout gilt für jeden Knoten, sofern unten kein eigenes festgelegt ist. Die Berechnung geht von einem replizierten Pool mit Failure Domain „host“ aus.',
    osdsPerNodeDefault: 'OSD-Disks pro Knoten (Standard)',
    osdsPerNode: 'OSD-Disks pro Knoten',
    osdsHint: 'Ein OSD pro Datendisk; Bootdisks nicht mitgezählt.',
    diskSize: 'Disk-Größe (TB)',
    diskSizeHint: 'Wie auf dem Laufwerk angegeben, z. B. 1,92, 3,84 oder 7,68.',
    diskType: 'Disk-Typ',
    replicas: 'Kopien pro Objekt (Pool-Size)',
    replicas3: '3 (Size 3 / Min 2)',
    replicas2: '2 (Size 2 / Min 2)',
    plannedLabel: 'Zu speichernde Daten (TB, optional)',
    plannedHint:
      'Summe aller Gast-Disks inklusive erwartetem Wachstum. Leer lassen, um die Prüfung zu überspringen.',
    plannedPlaceholder: 'z. B. 8',
    raw: 'Brutto',
    rawUniform: (osds, size) => `${osds} OSDs × ${size}`,
    rawMixed: (osds, nodes) => `${osds} OSDs auf ${nodes} Knoten`,
    usable: 'Nutzbar',
    usableSub: (copies, tib) => `÷ ${copies} Kopien · ${tib}`,
    planAtMost: 'Höchstens einplanen',
    planAtMostSub: (percent, tib) => `${percent} der nutzbaren Kapazität · ${tib}`,
    plannedData: 'Geplante Daten',
    notSpecified: 'nicht angegeben',
    ofUsable: (percent) => `${percent} der nutzbaren Kapazität`,
    barScale: (safe, nearfull, full) => `sicher ${safe} · nearfull ${nearfull} · full ${full}`,
    noSelfHealing: (nodes, copies) =>
      `Mit ${nodes} Knoten und ${copies} Kopien kann ein ausgefallener Knoten nicht anderswo wiederhergestellt werden; die Daten bleiben degradiert, bis er zurückkehrt.`,
    stranded: (tb) =>
      `${tb} Brutto-Kapazität auf den größeren Knoten sind nie nutzbar: Jeder Knoten hält höchstens eine Kopie jedes Objekts.`,
    perNodeTitle: 'Knoten mit abweichenden Disks',
    customisedCount: (custom, nodes) => `${custom} von ${nodes} angepasst`,
    allDefault: 'alle Knoten nutzen den Standard',
    colNode: 'Knoten',
    colOsds: 'OSD-Disks',
    colSize: 'Größe (TB)',
    colType: 'Typ',
    colRaw: 'Brutto',
    colActions: 'Aktionen',
    osdsOn: (host) => `OSD-Disks auf ${host}`,
    sizeOn: (host) => `Disk-Größe auf ${host} in TB`,
    typeOn: (host) => `Disk-Typ auf ${host}`,
    defaultLayout: (layout) => `Standard · ${layout}`,
    useDefaultFor: (host) => `Standard-Disks für ${host} verwenden`,
    customiseFor: (host) => `Disks von ${host} anpassen`,
    useDefault: 'Standard verwenden',
    customise: 'Anpassen',
  },
};

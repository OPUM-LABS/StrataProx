import type { wizard as en } from '../en/wizard.ts';
import type { Translation } from '../types.ts';

export const wizard: Translation<typeof en> = {
  cluster: {
    deploymentType: 'Bereitstellungsart',
    howManyHosts: 'Wie viele Proxmox-VE-Hosts?',
    standaloneLabel: 'Einzelner Knoten',
    standaloneDescription:
      'Ein einzelner Host. Kein Corosync, kein Quorum, keine Live-Migration zwischen Hosts.',
    clusterLabel: 'Cluster mit mehreren Knoten',
    clusterDescription:
      'Mit pvecm verbundene Hosts. Gemeinsame Konfiguration (pmxcfs), Live-Migration, optional HA.',
    nodeCount: 'Anzahl Knoten',
    nodeCountHintLarge:
      'Großer Cluster: Corosync braucht eigene, redundante Links und sorgfältiges Tuning.',
    nodeCountHintOdd:
      'Eine ungerade Knotenanzahl (3, 5, 7 …) sichert eine klare Mehrheit ohne QDevice.',
    clusterName: 'Clustername',
    clusterNameHint: 'Max. 15 Zeichen; nach dem Erstellen nicht mehr änderbar.',
    highAvailability: 'Hochverfügbarkeit',
    haRequired: 'Hochverfügbarkeit (HA) erforderlich',
    haDescription:
      'ha-manager startet Gäste nach einem Knotenausfall auf den verbleibenden Knoten neu. Erfordert einen Cluster mit Quorum (≥ 3 Stimmen), Fencing per Watchdog sowie gemeinsamen oder replizierten Speicher.',
    qdeviceAvailable: 'Externes QDevice / Witness verfügbar?',
    qdeviceYes: 'Ja, verfügbar',
    qdeviceNo: 'Nein',
    qdeviceHintEven:
      'Bei einer geraden Knotenanzahl bleiben nach einer Teilung beide Hälften ohne Mehrheit. Ein kleiner externer Host mit corosync-qnetd (VM an anderer Stelle, Raspberry Pi, PBS-Host) liefert die entscheidende Stimme.',
    qdeviceHintOdd:
      'Bei einer ungeraden Knotenanzahl wird kein QDevice empfohlen — es bringt keinen Vorteil beim Patt.',
    qdeviceAddress: 'Witness-IP (QDevice)',
    qdeviceAddressHint: 'Optional. Ergänzt die Befehle in der QDevice-Anleitung und Checkliste.',
    qdeviceAddressPlaceholder: 'z. B. 10.10.10.5',
    quorumLabel: 'Quorum:',
    quorumVotes: (votes, withQDevice, needed) =>
      `${votes} Stimmen${withQDevice ? ' (inkl. QDevice)' : ''}, ${needed} für das Quorum erforderlich — der Cluster übersteht`,
    nodeFailures: (n) => `${n} ${n === 1 ? 'Knotenausfall' : 'Knotenausfälle'}`,
    quorumEnd: '.',
    qdeviceGuide: 'Anleitung QDevice & 2-Knoten-HA →',
  },
  network: {
    nicsTitle: 'Physische NICs pro Knoten',
    nicsDescription:
      'Es wird angenommen, dass alle Knoten dieselben NICs haben. Eine Zeile pro Geschwindigkeitsklasse hinzufügen, z. B. 2× 1 GbE onboard + 2× 10 GbE Steckkarte.',
    nicCountAria: (row) => `Anzahl NICs in Zeile ${row}`,
    nicSpeedAria: (row) => `NIC-Geschwindigkeit in Zeile ${row}`,
    removeRowAria: (row) => `Zeile ${row} entfernen`,
    addNicRow: 'NIC-Zeile hinzufügen',
    nicsPerNode: (n) => `${n} ${n === 1 ? 'NIC' : 'NICs'} pro Knoten`,
    switchTitle: 'Switch-Funktionen',
    vlanLabel: 'VLAN-Unterstützung (IEEE 802.1Q)',
    vlanDescription:
      'Mit getaggten VLANs teilen sich mehrere Verkehrsarten einen Link. Ohne sie braucht jede Verkehrsart eine eigene NIC.',
    lacpLabel: 'LACP / Link-Aggregation (IEEE 802.3ad)',
    lacpDescription:
      'Ermöglicht den Bond-Modus 802.3ad. Ohne LACP fallen Bonds auf active-backup zurück (nur Failover).',
    redundantLabel: 'Redundante Switches (MLAG / MC-LAG / Stacking)',
    redundantDescription:
      'Zwei Switches, über die sich ein gemeinsamer LACP-Bond bilden lässt. Der Switch ist damit kein Single Point of Failure mehr.',
    stackTitle: 'Netzwerk-Stack',
    stackLabel: 'Bevorzugte Konfigurationsart',
    linuxLabel: 'Linux-Bridges & -Bonds',
    linuxDescription:
      'Klassisch über /etc/network/interfaces (ifupdown2). Einfach, bewährt, funktioniert überall.',
    sdnLabel: 'Proxmox SDN',
    sdnDescription:
      'Zonen, VNets und Subnetze clusterweit in der GUI verwaltet. Baut weiterhin auf Bridges/Bonds pro Knoten auf.',
    jumboLabel: 'Jumbo Frames (MTU 9000) für Speicherverkehr',
    jumboDescription:
      'Weniger CPU-Last für Ceph/iSCSI/NFS. Muss durchgängig konfiguriert sein: NICs, Bonds, Bridges und jeder Switch-Port.',
    advancedTitle: 'Erweitert: Adressierung & VLANs',
    advancedNote: 'Für die erzeugten Konfigurationen',
    gateway: 'Standard-Gateway',
    dnsServer: 'DNS-Server',
    dnsDomain: 'DNS-Domain',
    dnsDomainHint: 'home.arpa ist für Heimnetze reserviert (RFC 8375).',
    hostnamePrefix: 'Hostname-Präfix',
    hostnamePrefixHint: (first, last) => `Knoten: ${first} … ${last}`,
    firstHost: 'Erste Host-Adresse',
    firstHostHint: (range) => `Die Knoten-IPs enden in jedem Subnetz auf ${range}.`,
    colTraffic: 'Verkehr',
    colVlanId: 'VLAN-ID',
    colSubnet: 'Subnetz',
    untagged: 'ungetaggt',
    vlanIdAria: (role) => `VLAN-ID für ${role}`,
    subnetAria: (role) => `Subnetz für ${role}`,
    vlanTableNote:
      'VLAN-ID für ungetaggten Verkehr leer lassen. Rollen auf einer eigenen NIC ignorieren die VLAN-ID.',
  },
  nicNames: {
    title: 'Interface-Namen (optional)',
    descriptionPve9:
      'Leer lassen, um nic0 … nicN zu behalten und mit pve-network-interface-pinning festzulegen, oder die bereits verwendeten Namen der Knoten eingeben. Sie erscheinen in jeder erzeugten Konfiguration.',
    descriptionPve8:
      'Die Namen eingeben, die die Knoten verwenden (siehe ip -br link), z. B. eno1 oder enp65s0f0np0. Leere Zeilen behalten den Platzhalter nicN.',
    identifyTitle: 'Welcher Port ist welcher? Befehle für einen frisch installierten Knoten',
    identifyIntro:
      'Auf jedem Knoten nach der Grundinstallation ausführen, bevor die erzeugte Konfiguration angewendet wird.',
    identifyCommands: [
      '# Alle Interfaces mit Link-Status und MAC-Adresse',
      'ip -br link',
      '# Netzwerkkarten im Server mit PCI-Adresse und Modell',
      "lspci | grep -iE 'ethernet|network'",
      '# PCI-Adresse hinter jedem Interface (welche Karte, welcher Port)',
      'ls -l /sys/class/net/*/device',
      '# Treiber, Firmware und aktuelle Geschwindigkeit eines Ports',
      'ethtool -i eno1',
      "ethtool eno1 | grep -E 'Speed|Link detected'",
      '# Port-LED 10 Sekunden blinken lassen, um ihn hinten am Server zu finden',
      'ethtool -p eno1 10',
      '# Kabel ein- oder ausstecken und beobachten, welches Interface sich ändert',
      'ip monitor link',
    ].join('\n'),
    namesFor: 'Namen für:',
    allNodes: 'Alle Knoten',
    ownNames: ' (eigene Namen)',
    nodeNote: (host) =>
      `Nur Namen, die auf ${host} abweichen — z. B. nach einem NIC- oder Mainboard-Tausch. Leere Felder verwenden den Namen für alle Knoten (grau angezeigt).`,
    colNic: 'NIC',
    colSpeed: 'Geschwindigkeit',
    colUsedFor: 'Verwendet für',
    colNameOn: (host) => `Name auf ${host}`,
    colNameOnHost: 'Name auf dem Host',
    meshPort: 'Full-Mesh-Port',
    unused: 'ungenutzt',
    nameOnNodeAria: (slot, host) => `Interface-Name für ${slot} auf ${host}`,
    nameAria: (slot, speed) => `Interface-Name für ${slot} (${speed})`,
  },
  sdn: {
    title: 'SDN-Zone & VNets',
    description:
      'Gastnetze, clusterweit von Proxmox SDN verwaltet. Die Befehle werden in der Konfigurationsvorschau erzeugt.',
    zoneType: 'Zonentyp',
    zoneDescription: {
      vlan: 'Taggt den Gastverkehr mit 802.1Q-VLANs auf der VM-Bridge. Die einfachste Wahl, wenn die Switches die VLANs führen.',
      vxlan:
        'Layer-2-Tunnel zwischen den Knoten über das bestehende Netz; keine Switch-VLANs nötig. Gäste brauchen eine um 50 Byte kleinere MTU.',
      evpn: 'VXLAN plus BGP-EVPN: geroutete VNets mit Anycast-Gateway auf jedem Knoten. Für größere Multi-Tenant-Umgebungen.',
      simple:
        'Eine isolierte Bridge pro Knoten mit optionalem SNAT. Kein Verkehr zwischen Knoten — für Labore und Einzelhosts.',
    },
    recommended: 'Empfohlen',
    zoneId: 'Zonen-ID',
    zoneIdHint: 'Bis zu 8 Kleinbuchstaben/Ziffern.',
    asn: 'BGP-AS-Nummer',
    asnHint: 'Privater Bereich 64512–65534 oder ab 4200000000.',
    vrfVni: 'VRF-VNI',
    vrfVniHint: 'Routet zwischen den VNets; muss sich von den VNIs der VNets unterscheiden.',
    vlanBefore: 'VNets werden auf ',
    vlanAfter: ' angelegt; ihre VLAN-Tags auf den Switch-Ports zulassen.',
    tunnelsBefore: 'Die Tunnel verlaufen zwischen den Management-Adressen ',
    tunnelsMtu: '; Gast-MTU ',
    tunnelsEnd: '.',
    exitNodes: (nodes) => ` Exit-Knoten: ${nodes} (leiten Verkehr aus dem Overlay heraus).`,
    simpleNote:
      'Jeder Knoten erhält eine eigene isolierte Bridge; das Gateway liegt auf dem Knoten selbst.',
    vnets: 'VNets',
    noVnets: 'Noch keine VNets — für jedes Gastnetz eines hinzufügen.',
    addVnet: 'VNet hinzufügen',
    vnetId: 'VNet-ID',
    vnetDescription: 'Beschreibung',
    aliasPlaceholder: 'Server',
    vni: 'VNI',
    vlanTag: 'VLAN-Tag',
    subnetOptional: 'Subnetz (optional)',
    gateway: 'Gateway',
    gatewayIpamOnly: 'Gateway (nur IPAM)',
    removeVnetAria: (n) => `VNet ${n} entfernen`,
  },
  backup: {
    title: 'Backup',
    solution: 'Backup-Lösung',
    pbsDescription:
      'Native, inkrementelle, deduplizierte Backups mit Live-Restore und Wiederherstellung einzelner Dateien.',
    veeamDescription:
      'Veeam B&R 12.2+ mit dem Proxmox-VE-Plug-in; Worker-VMs laufen auf dem Cluster.',
    pbsVeeamDescription:
      'PBS für schnelle Wiederherstellungen im Betrieb, Veeam für bestehende Backup-Richtlinien im Unternehmen.',
    noneLabel: 'Kein Backup geplant',
    noneDescription: 'Nur für Wegwerf-Labore vertretbar.',
    placement: 'PBS-Standort',
    dedicatedLabel: 'Eigener Server',
    dedicatedDescription: 'Separater physischer Host — übersteht einen Clusterausfall.',
    vmLabel: 'VM in diesem Cluster',
    vmDescription: 'Günstig, geht aber mit dem Cluster verloren.',
    remoteLabel: 'Entfernt / extern',
    remoteDescription: 'Anderer Standort oder gehosteter PBS.',
    offsiteLabel: 'Externe Kopie (3-2-1-Regel)',
    offsitePbs:
      'Ein zweiter PBS (oder Band-/S3-Ziel) an einem anderen Standort, befüllt per PBS-Sync-Jobs.',
    offsiteOther: 'Backup-Kopierjob an einen zweiten Standort oder in ein Cloud-Repository.',
    repoTitle: 'Paket-Repository',
    repoLabel: 'Proxmox-VE-Repository',
    enterpriseLabel: 'Enterprise (Subskription)',
    enterpriseDescription:
      'Am gründlichsten getestete Updates und Zugang zum Support. Empfohlen für den Produktivbetrieb.',
    noSubLabel: 'No-Subscription',
    noSubDescription:
      'Kostenlose, öffentlich verfügbare Updates; weniger umfassend getestet. Gut für Labore und Homelabs.',
    featuresTitle: 'Optionale Workloads & Funktionen',
    gpuLabel: 'GPU- / PCIe-Passthrough',
    gpuDescription:
      'Erfordert VT-d/AMD-Vi, saubere IOMMU-Gruppen und vfio. Gäste mit Passthrough können nicht live migriert werden.',
    nestedLabel: 'Verschachtelte Virtualisierung',
    nestedDescription:
      'Hypervisoren in VMs betreiben (Labore, CI). Erfordert CPU-Typ host, was die Live-Migration auf identische CPUs beschränkt.',
    vlanAwareLabel: 'VLAN-fähige VM-Bridges',
    vlanAwareDescription:
      'Eine Bridge führt viele VLANs; den VLAN-Tag pro VM-NIC setzen statt einer Bridge pro VLAN.',
  },
  topology: {
    title: 'Live-Topologie',
    collapsedHint: 'Aktualisiert sich bei jeder Änderung',
    hint: {
      cluster: 'Hervorgehoben: Knoten, Stimmen und der Quorum-Witness.',
      network: 'Hervorgehoben: Switches und alle Uplinks, eingefärbt nach ihrem Verkehr.',
      storage: 'Hervorgehoben: Speicherpfade, Mesh-Verkabelung, Ceph und gemeinsamer Speicher.',
      backup: 'Hervorgehoben: Backup-Ziele und die externe Kopie.',
    },
    diagramAria: (caption) => `Topologiediagramm: ${caption}`,
  },
};

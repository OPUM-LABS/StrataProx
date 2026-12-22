import type { wizard as en } from '../en/wizard.ts';
import type { Translation } from '../types.ts';

export const wizard: Translation<typeof en> = {
  uplinks: {
    option: (sw, room) => `Switch ${sw} · ${room}`,
  },
  inactive: {
    noStorageTraffic: 'Hier ohne Wirkung: In diesem Plan läuft kein Speicherverkehr über das Netz.',
    hbaOnly:
      'Hier ohne Wirkung: Das SAN wird über FC- oder SAS-Karten erreicht, nicht über das Ethernet-Netz.',
    fullMesh: 'Hier ohne Wirkung: Der Full Mesh ist bereits ein eigenes Speichernetz.',
    meshNeedsCephOrZfs:
      'Hier ohne Wirkung: Ein Full Mesh trägt Ceph oder ZFS-Replikation zwischen den Servern; ein SAN oder NAS braucht geswitchte Pfade.',
    standalone: 'Hier ohne Wirkung: Ein einzelner Server hat keinen anderen Server zum Verbinden.',
    sasOneArray:
      'Hier ohne Wirkung: Ein gespiegeltes Paar (z. B. HyperMetro) braucht die Server über FC oder Ethernet, über zwei Switches zu beiden Arrays; SAS verbindet einen Server direkt mit einem Array.',
  },
  cluster: {
    nodeCount: 'Anzahl Knoten',
    nodeCountHintLarge:
      'Großer Cluster: Corosync braucht eigene, redundante Links und sorgfältiges Tuning.',
    nodeCountHintOdd:
      'Eine ungerade Knotenanzahl (3, 5, 7 …) sichert eine klare Mehrheit ohne QDevice.',
    clusterName: 'Clustername',
    clusterNameHint: 'Max. 15 Zeichen; nach dem Erstellen nicht mehr änderbar.',
    haRequired: 'Hochverfügbarkeit (HA) erforderlich',
    qdeviceAvailable: 'Externes QDevice / Witness verfügbar?',
    qdeviceYes: 'Ja, verfügbar',
    qdeviceNo: 'Nein',
    qdeviceHintEven:
      'Bei einer geraden Knotenanzahl bleiben nach einer Teilung beide Hälften ohne Mehrheit. Ein kleiner externer Host mit corosync-qnetd (VM an anderer Stelle, Raspberry Pi, PBS-Host) liefert die entscheidende Stimme.',
    qdeviceHintOdd: (votes) =>
      `Optional bei ungerader Anzahl: Das QDevice hält dann ${votes} Stimmen (Proxmox' Last-Man-Standing-Modus). Es hilft einem gestreckten Cluster mit ungleichen Räumen, z. B. 2 + 1 Server, den Verlust jedes Raums zu überstehen; sonst bringt es wenig und wird zu einem Ausfallpunkt für das Quorum.`,
    qdeviceGuide: 'Anleitung QDevice & 2-Knoten-HA →',
    qdeviceDualLabel: 'QDevice angeschlossen an',
    qdeviceDualDescription:
      'Beide gewählt: eine zweite NIC am anderen Switch, so bleibt die Tie-Break-Stimme bei einem Switch-Ausfall erhalten.',
    sites: {
      title: 'Räume',
      description:
        'Ein Raum hat eigene Stromversorgung und eigenen Brandschutz: ein Serverraum, ein Rack-Raum oder ein Gebäude. Was in einem Raum steht, fällt mit ihm aus. Stehen Server in Raum A und B, übersteht der Cluster den Verlust eines Raums; das QDevice gehört dann in Raum C.',
      namesTitle: 'Namen',
      name: (letter) => `Raum ${letter}`,
      namePlaceholder: (letter) =>
        `z. B. ${({ A: 'RZ Nord', B: 'RZ Süd', C: 'Technikraum', D: 'Außenstelle' } as Record<string, string>)[letter] ?? ''}`,
      roomHint: {
        a: 'Server, Switches, Speicher, Backup',
        b: 'Server, Switches, Speicher, Backup',
        c: 'Nur für das QDevice',
        d: 'Nur für die Offsite-Kopie',
      },
      namesHint:
        'Optional. Plan, Diagramm und Ausfall-Szenarien verwenden die Namen; leer bleibt der Buchstabe. Ein Raum zählt, sobald etwas darin steht.',
      roomOption: (name) => (name.length === 1 ? `Raum ${name}` : name),
      placeTitle: 'Was steht wo?',
      placeHint:
        'Das Diagramm zeichnet jeden genutzten Raum als Bereich; fällt ein Raum aus, fällt alles darin aus.',
      serversLabel: 'Server',
      parts: {
        switch: 'Switch',
        switchOf: (letter) => `Switch ${letter}`,
        oob: 'Out-of-Band-Switch',
        backup: 'Backup-Server',
        qdevice: 'QDevice',
        offsite: (room) => `Offsite-Kopie (${room})`,
      },
      offsiteBuilding: 'Im Gebäude',
      offsiteExternal: 'Außerhalb',
    },
  },
  serverMark: {
    from: 'vom Server',
    fromTitle: (hosts) => `Gelesen von ${hosts}`,
    differs: (hosts, count, value) => `${hosts} ${count === 1 ? 'meldet' : 'melden'} ${value}`,
  },
  install: {
    question: 'Ist Proxmox VE auf den Servern installiert?',
    yes: 'Ja, auf jedem Server',
    no: 'Noch nicht',
    later:
      'Die Werte, Dateien und Schritte für die Installation stehen im Bereitstellungsplan. Danach hier die Server einlesen.',
    open: 'Installation öffnen',
  },
  purpose: {
    question: 'Wofür ist es?',
    production: 'Produktion',
    productionDescription:
      'Andere verlassen sich darauf. Ein einzelnes Kabel oder ein einzelner Switch, der alles stoppen kann, gilt als kritisch oder als Warnung.',
    homelab: 'Homelab oder Test',
    homelabDescription:
      'Ein Ausfall ist verkraftbar. Ein Port, ein Switch oder eine Boot-Disk ist in Ordnung und wird nur vermerkt. Backups und Quorum werden so streng geprüft wie in der Produktion.',
    onePort: 'Ein Port pro Server ist im Homelab üblich, in der Produktion aber kritisch.',
    itIsHomelab: 'Das ist ein Homelab',
  },
  mode: {
    question: 'Sind die Server schon da?',
    newLabel: 'Neue Infrastruktur planen',
    newDescription: 'Zum Planen oder Offerieren von Hardware, die es noch nicht gibt.',
    existingLabel: 'Meine Server sind schon da',
    existingDescription:
      'Zuerst jeden Server einlesen; die Planung geht von dem aus, was installiert ist. Für Neuinstallationen; ein laufender Cluster beginnt unter Projekte → Neues Projekt.',
  },
  inventory: {
    stepTitle: 'Deine Server einlesen',
    railRead: (read, planned) => `${read} von ${planned} gelesen`,
    open: 'Von Servern lesen …',
    title: 'Von Servern lesen',
    intro:
      'Den Collector einmal für alle Server ausführen und seine Datei hier laden. Pro Server siehst du, was vom Plan abweicht, bevor du es übernimmst: Hostnamen und Adressen, CPU und RAM, Ports und ihre Namen, Boot- und Ceph-Disks.',
    collected: 'Bereits gelesen',
    forget: (host) => `Gelesene Daten von ${host} vergessen`,
    script: 'Collector-Skript',
    steps: {
      run: '1. Den Collector auf einem Server ausführen, als root',
      cluster: '# Ein Server eines Clusters liest alle:',
      hosts: '# Solange es keinen Cluster gibt, die anderen Server nennen:',
      scriptHint:
        'Kopiere es auf den Server oder lade es herunter. Ist deines älter als diese Version, nimm dieses: Es liest mehr.',
      privacy:
        'Es liest nur und ändert nichts. Es schreibt eine Datei nach /root und zeigt ihren Namen: Kopiere diese Datei auf deinen Computer. Sie enthält Namen, Adressen, MAC-Adressen und Seriennummern, aber keine Passwörter oder Schlüssel. Sie wird nur in deinem Browser gelesen; nichts wird hochgeladen.',
      load: '2. Seine Datei laden',
    },
    drop: 'Collector-Dateien hier ablegen (mehrere auf einmal)',
    choose: 'Dateien wählen',
    paste: 'Oder die Ausgabe von bash strataprox-collect.sh --stdout einfügen',
    pasted: 'Eingefügte Ausgabe',
    read: 'Lesen',
    moreServers: (read, planned) => `Du hast ${read} Server gelesen, der Plan hat ${planned}.`,
    planServers: (n) => `${n} Server planen`,
    loadAs: 'Laden als',
    remove: (name) => `${name} entfernen`,
    kind: { change: 'Änderung', same: 'Passt', note: 'Hinweis' },
    errors: {
      empty: 'Die Datei ist leer.',
      notJson:
        'Das ist kein JSON. Die Datei des Collectors laden oder alles einfügen, was er mit --stdout ausgegeben hat.',
      project:
        'Das ist ein gespeichertes Projekt und keine Datei, die von Servern gelesen wurde. Öffne es mit „Importieren…“ im Menü „Projekte“ oben in der Leiste.',
      notCollector: 'Dieses JSON stammt nicht vom StrataProx-Collector.',
      version:
        'Diese Datei stammt von einer anderen Version des Collectors. Das Skript oben erneut herunterladen und ausführen.',
      noNics: 'Die Datei enthält keine Netzwerk-Ports. Lief der Collector auf dem Proxmox-Server?',
      unreachable: (detail) =>
        `Der Collector konnte diesen Server nicht lesen${detail ? `: ${detail}` : ''}. Prüfen, ob er läuft und per SSH als root erreichbar ist, dann erneut ausführen oder den Collector direkt auf diesem Server laufen lassen.`,
    },
    apply: (n) => `${n} ${n === 1 ? 'Änderung' : 'Änderungen'} übernehmen`,
    applyAll: (n) => `Alle ${n} Server übernehmen`,
    nothingToApply: 'Nichts zu übernehmen',
    applied: (host) => `Als ${host} übernommen.`,
    close: 'Schließen',
  },

  compute: {
    description: 'Optional. Leer lassen, was du noch nicht kennst.',
    hardwareTitle: 'Hardware pro Server',
    loadTitle: 'Geplante Last (optional)',
    loadFrom: 'Woher kommt die Last?',
    fromGuests: 'Summe der Gäste',
    fromOwn: 'Eigene Zahl',
    noGuests: 'Noch keine Gäste',
    guestSum: (count, cores, ram) =>
      `${count} ${count === 1 ? 'Gast' : 'Gäste'}: ${cores} vCPUs, ${ram} RAM`,
    guestSumNote:
      'Folgt den VMs und Containern dieses Projekts: laufende und geplante, ohne Entwürfe und ohne ausgeschaltete. Für eine Reserve wähle „Eigene Zahl“.',
    loadNote:
      'Falls bekannt: prüft, ob alle Gäste laufen können, mit HA auch bei einem Serverausfall.',
    cores: 'Kerne pro CPU',
    coresHint: 'Physische Kerne laut Datenblatt, keine Threads (Hyper-Threading/SMT).',
    sockets: 'CPUs pro Server',
    socketsHint: 'Bestückte Sockel, nicht Kerne. Danach wird Proxmox VE lizenziert.',
    ram: 'RAM pro Server (GB)',
    vcpu: 'vCPUs aller Gäste',
    vcpuHint: 'VMs und Container zusammen.',
    guestRam: 'RAM aller Gäste (GB)',
    guestRamHint: 'Konfigurierter Speicher, VMs und Container zusammen.',
    unit: 'GB',
  },
  licensing: {
    description:
      'Jede Subskription schaltet das Enterprise-Repository frei: gründlicher getestete Updates. Alle Server eines Clusters brauchen dieselbe Stufe.',
    pve: (cpus) => `Proxmox VE (für ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'})`,
    pbs: 'Proxmox Backup Server (für 1 Server)',
    none: 'Keine',
    noneDetail: 'No-Subscription-Repository, kein Support. Gut für Labore und Homelabs.',
    noTickets: 'Enterprise-Repository, kein Support',
    tickets: (n) => (n === null ? 'Unbegrenzt Tickets' : `${n} Tickets pro Jahr`),
    response: {
      '1d': 'Antwort in 1 Arbeitstag',
      '4h': 'bei kritischen Fällen Antwort in 4 Std.',
      '2h': 'bei kritischen Fällen Antwort in 2 Std.',
    },
    perYear: (price) => `${price} / Jahr`,
    free: 'Kostenlos',
    costTitle: 'Kosten pro Jahr',
    pveLine: (servers, cpus, sockets, price) =>
      cpus === null
        ? `${sockets} CPUs in ${servers} Servern × ${price}`
        : `${servers} Server × ${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'} × ${price}`,
    pbsLine: (price) => `1 Backup-Server × ${price}`,
    total: 'Summe pro Jahr',
    asOf: (date) =>
      `Listenpreise von proxmox.com, Stand ${date}, netto ohne MwSt. Aktuelle Preise:`,
    excluded:
      'Nicht enthalten: Veeam, Windows Server (unten) und ein zweiter PBS für die Offsite-Kopie.',
  },
  windows: {
    vms: 'Windows-Server-VMs',
    maxPerServer: 'Höchstens gleichzeitig auf einem Server',
    vcpusPerVm: 'vCPUs pro VM',
    cals: 'CALs',
    rdsCals: 'RDS-CALs',
    hints: {
      vms: '0 = keine. Nur Windows Server, nicht Windows 11.',
      maxPerServer:
        '0 = alle. Eine Grenze spart Lizenzen, du musst sie aber einhalten, z. B. mit HA-Regeln (Node Affinity).',
      vcpusPerVm: 'Im Durchschnitt. Pro VM zählen mindestens 8.',
      cals: 'Eine pro Benutzer oder Gerät. 0 = offen.',
      rdsCals: 'Für Remotedesktops, zusätzlich.',
    },
    channel: 'Art der Lizenz',
    channels: {
      oem: {
        label: 'OEM / ROK',
        description: 'Mit dem Server gekauft und an ihn gebunden. Schlüssel auf einem Aufkleber.',
      },
      volume: { label: 'Volumenlizenz', description: 'Einmal gekauft, ohne Software Assurance.' },
      subscription: { label: 'Abo oder SA', description: 'Erlaubt auch das Zählen nach VM.' },
    },
    licences: 'Core-Lizenzen',
    basis: 'Gezählt nach',
    bases: { cores: 'Physischen Kernen', vms: 'VM' },
    basisNote: 'Nach VM gezählt dürfen die Lizenzen innerhalb des Clusters mit der VM umziehen.',
    edition: 'Edition',
    cheaper: (from) =>
      `Nach dem US-Listenpreis von Microsoft ist Datacenter ab ${from} Windows-VMs pro Server günstiger. Es deckt beliebig viele ab.`,
    noCores: 'Gib oben die Kerne pro CPU ein, um die Anzahl Lizenzen zu erhalten.',
    total: (n) => `${n} Core-Lizenzen`,
    byStandard: (servers, cores, sets, vms) =>
      `${servers} Server × ${cores} Kerne × ${sets}: Standard deckt zwei VMs ab, sooft alle Kerne lizenziert sind, und ${servers === 1 ? `hier laufen ${vms}` : `auf jedem Server können bis zu ${vms} laufen`}.`,
    byDatacenter: (servers, cores) => `${servers} Server × ${cores} Kerne, für beliebig viele VMs.`,
    byVm: (vms, cores) => `${vms} VMs × ${cores} virtuelle Kerne.`,
    activation: 'Aktivierung',
    activations: {
      ad: {
        label: 'Active Directory',
        description: 'Server in der Domäne aktivieren sich selbst.',
      },
      kms: { label: 'KMS-Host', description: 'Auch ohne Domäne. Braucht mindestens 5 Server.' },
      mak: { label: 'MAK', description: 'Jede VM einmal bei Microsoft. Gut für wenige.' },
    },
    access: 'Zugriffslizenzen (CAL)',
    calType: 'Pro',
    calTypes: { user: 'Benutzer', device: 'Gerät' },
    disclaimer:
      'Eine Planungshilfe: Es gilt dein Vertrag mit Microsoft. Lass dir die Zahlen vom Händler bestätigen.',
    guide: 'Windows Server 2025',
    virtualGuide: 'Virtuelle Umgebungen',
  },
  names: {
    title: 'Namen',
    question: 'Wie heissen deine Server und Geräte?',
    description: 'Ein Muster für alle; die Nummer zählt von selbst hoch.',
    pattern: 'Namensmuster',
    patternLabel: 'Muster',
    legend:
      '# ist die Nummer, ein # pro Stelle: ### ergibt 001. {type} ist die Geräteart, {room} der Name des Raums. Server werden über alle Räume durchnummeriert.',
    start: 'Nummer des ersten Servers',
    startHint: 'Zum Beispiel 5, wenn 1 bis 4 anderswo schon vergeben sind.',
    examples: 'Beispiele:',
    servers: 'Servernamen',
    own: 'Eigene Namen',
    ownNote: 'Nur für Server, die nicht ins Muster passen. Leer = der angezeigte Name.',
    server: (n) => `Server ${n}`,
    ownAria: (n) => `Eigener Name von Server ${n}`,
    devicesOff:
      'Mit {type} im Muster bekommen auch Switches, Speicher, Backup-Server und QDevice Namen, z. B. abc-{type}-###.',
    devices: 'Gerätenamen',
    typesNote:
      'Das Kürzel ersetzt {type}. Die Geräte erscheinen mit ihren Namen im IP-Plan, im Switch-Port-Plan, im Diagramm und in den Dokumenten.',
    colType: 'Gerät',
    colShort: 'Kürzel',
    colNames: 'Namen',
    shortAria: (device) => `Kürzel für ${device}`,
    types: {
      pve: 'Server',
      pbs: 'Proxmox Backup Server',
      veeam: 'Veeam-Server',
      nas: 'NAS',
      san: 'SAN',
      sw: 'Switches',
      qdevice: 'QDevice',
    },
  },
  ownServers: {
    reset: 'Wie die anderen',
    resetAria: (host) => `${host}: wie die anderen`,
    ports: 'Server mit anderen Ports',
    portsNote:
      'Aus dem Cluster gelesen. Die Felder oben gelten für alle anderen Server; die Prüfungen schauen auf jeden Server.',
    link: (name, use) => `${name}: ${use}`,
    unused: (names) => `Nicht genutzt: ${names}`,
    compute: 'Server mit anderer Hardware',
    computeNote:
      'Aus dem Cluster gelesen. Summen und Prüfungen rechnen jeden Server mit dem, was er hat.',
    hardware: (cpus, cores, ram) => `${cpus} × ${cores} Kerne, ${ram} GB RAM`,
    addresses: 'Server mit eigenen Adressen',
    addressesNote:
      'Aus dem Cluster gelesen: Diese zählen nicht vom ersten Server an hoch. Dokumente und Befehle verwenden sie.',
  },
  ipPlan: {
    title: 'IP-Plan',
    question: 'Welche Adressen bekommt was?',
    description: 'Landet in den erzeugten Konfigurationen und Befehlen.',
    networks: 'Netze',
    vnetsDefine: 'Durch die VNets festgelegt',
    servers: 'Server',
    serverRange: (range) => `Management-Adressen: ${range}`,
    devices: 'Andere Geräte',
    suggestionNote:
      'Ein Vorschlag ist im Plan frei, aber nicht in deinem Netz geprüft. Bis du ihn übernimmst, behalten die Befehle einen Platzhalter.',
    devicesNote: 'Später geplante Geräte erscheinen hier von selbst.',
    colDevice: 'Gerät',
    colNetwork: 'Netz',
    colAddress: 'IP-Adresse',
    suggestion: (ip) => `z. B. ${ip}`,
    addressAria: (device) => `IP-Adresse von ${device}`,
    useSuggestions: (n) => (n === 1 ? 'Vorschlag übernehmen' : `${n} Vorschläge übernehmen`),
  },
  network: {
    nicsDescription:
      'Es wird angenommen, dass alle Knoten dieselben NICs haben. Eine Zeile pro Geschwindigkeitsklasse hinzufügen, z. B. 2× 1 GbE onboard + 2× 10 GbE Steckkarte.',
    nicCountAria: (row) => `Anzahl NICs in Zeile ${row}`,
    nicSpeedAria: (row) => `NIC-Geschwindigkeit in Zeile ${row}`,
    rdmaAria: (row) => `NICs in Zeile ${row} können RDMA (RoCE v2)`,
    rdmaHint: 'RDMA-fähige NICs (RoCE v2), wie NVMe/RoCE sie auf dem Speicher-Link braucht.',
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
    portsPerSwitch: 'Freie Ports pro Switch',
    portsPerSwitchHint:
      'Optional. Für die Server (und Out-of-Band-Ports auf diesen Switches); leer lassen, wenn noch unbekannt.',
    oobTitle: 'Out-of-Band-Management',
    oobDescription:
      'Die BMCs der Server (iDRAC, iLO, IPMI) und die Management-Ports von Speicher-Controllern und Switches. Proxmox VE braucht sie nicht zum Laufen, aber sie sind der Weg zurück, wenn das Netzwerk eines Servers weg ist.',
    oobLabel: 'Wohin gehen die BMCs und Management-Ports?',
    oobSeparate: 'Eigener Management-Switch',
    oobSeparateDescription:
      'Ein kleiner 1-GbE-Switch. Bleibt erreichbar, wenn ein Cluster-Switch ausfällt.',
    oobShared: 'Auf den Cluster-Switches',
    oobSharedDescription:
      'Ein eigenes VLAN auf den Switches der Server. Kein zusätzlicher Switch, aber ein ausgefallener Switch nimmt die Konsole der Server daran mit.',
    oobNone: 'Nicht geplant',
    oobNoneDescription:
      'Kein Out-of-Band-Netz. Ein Server ohne Netzwerk lässt sich dann nur vor Ort reparieren.',
    oobSubnet: 'Out-of-Band-Subnetz',
    oobSubnetHint:
      'Jedes BMC behält die Host-Nummer seines Servers; andere Geräte nehmen freie Nummern ab .2.',
    oobVlan: 'Out-of-Band-VLAN',
    oobVlanHint: 'Auf den Cluster-Switches; leer = untagged.',
    switchCount: 'Anzahl Switches',
    switchCountHint:
      'Für die Server. Mit zweien darf einer ausfallen; mehr als zwei kann der Plan nicht aufstellen.',
    lacpTwoSwitches:
      'Bonds nutzen beide Leitungen gleichzeitig. Bei zwei Switches müssen diese dafür als einer arbeiten: MLAG, MC-LAG oder Stacking. Können deine das nicht, schalte es aus: Ein Bond nutzt dann nur eine Leitung auf einmal, das geht über zwei beliebige Switches.',
    stackTitle: 'Netzwerk-Stack',
    stackLabel: 'Bevorzugte Konfigurationsart',
    linuxLabel: 'Linux-Bridges & -Bonds',
    linuxDescription:
      'Gast-VLANs auf jedem Server in /etc/network/interfaces eingerichtet. Einfach und genug für einen einzelnen Server.',
    sdnLabel: 'Proxmox SDN',
    recommendedCluster: 'Empfohlen für einen Cluster',
    recommendedSingle: 'Empfohlen für einen Server',
    sdnDescription:
      'Gast-VLANs einmal für den ganzen Cluster festgelegt und auf jeden Server geschrieben, sodass jeder Server dieselben Netze anbietet. Bonds, Bridges und Host-Adressen bleiben in der Datei jedes Servers.',
    jumboLabel: 'Jumbo Frames (MTU 9000) für Speicherverkehr',
    jumboDescription:
      'Weniger CPU-Last für Ceph/iSCSI/NFS. Muss durchgängig konfiguriert sein: NICs, Bonds, Bridges und jeder Switch-Port.',
    gateway: 'Standard-Gateway',
    dnsServer: 'DNS-Server',
    dnsDomain: 'DNS-Domain',
    dnsDomainHint: 'home.arpa ist für Heimnetze reserviert (RFC 8375).',
    firstHost: 'Erste Host-Adresse',
    firstHostHint: (range) => `Die Knoten-IPs enden in jedem Subnetz auf ${range}.`,
    colTraffic: 'Verkehr',
    colVlanId: 'VLAN-ID',
    oneCorosync: 'Corosync läuft nur über einen Link, so aus dem Cluster gelesen.',
    addCorosync: 'Zweiten Link planen',
    colSubnet: 'Subnetz',
    untagged: 'ungetaggt',
    vlanIdAria: (role) => `VLAN-ID für ${role}`,
    subnetAria: (role) => `Subnetz für ${role}`,
    vlanTableNote:
      'VLAN-ID für ungetaggten Verkehr leer lassen. Rollen auf einer eigenen NIC ignorieren die VLAN-ID.',
  },
  guide: {
    intro: {
      servers:
        'Jeden Server einmal einlesen; die Antworten in den nächsten Schritten gehen von dem aus, was da ist.',
      cluster:
        'Die wichtigsten Fragen sind offen; der Rest hat sichere Vorgaben und ist eingeklappt.',
      network: 'Ports und Switches angeben; die Aufteilung ergibt sich daraus.',
      storage: 'Wo VM-Disks liegen und wie die Server booten.',
      backup: 'Wie du Daten nach einem Fehler oder Ausfall zurückbekommst.',
      operations: 'Wer sich darum kümmert, wer von Ausfällen erfährt und wo alles steht.',
    },
    outcome: {
      roomUnknown: 'RAM und Kerne eintragen, um den Platz für Gäste zu sehen',
      roomRam: (gb, ha) =>
        `Platz für Gäste: ${gb} RAM${ha ? ', auch mit 1 ausgefallenen Server' : ''}`,
      roomVcpu: (n, perCore, ha) =>
        `Bis ${n} vCPUs (${perCore} pro Kern)${ha ? ', auch mit 1 ausgefallenen Server' : ''}`,
      ramFits: (use) => `RAM zu ${use} belegt`,
      ramNoFit: (use) => `RAM reicht nicht (${use})`,
      fitsAfterFailure: (use) => `Passt auch mit 1 ausgefallenen Server (RAM ${use})`,
      noFitAfterFailure: (use) => `Passt nicht mit 1 ausgefallenen Server (RAM ${use})`,
      vcpu: (ratio) => `vCPU ${ratio}`,
      reserved: (gb) => `${gb} pro Server bleiben für den Host`,
      singleServer: 'Einzelner Server: kein Cluster',
      survives: (n) =>
        n === 0
          ? 'Ein Serverausfall stoppt den Cluster'
          : n === 1
            ? 'Übersteht 1 Serverausfall'
            : `Übersteht ${n} Serverausfälle`,
      quorum: (q, v) => `Quorum ${q} von ${v} Stimmen`,
      needsQdevice: 'Braucht ein QDevice',
      haNeedsCluster: 'HA braucht mindestens 2 Server',
      haRestart: 'VMs starten in ~2 Min. auf einem anderen Server',
      noHa: 'Ein ausgefallener Server stoppt seine VMs, bis du handelst',
      bonds: (n) => (n === 1 ? '1 Bond' : `${n} Bonds`),
      corosyncOwn: 'Corosync bekommt einen eigenen Port',
      corosyncShared: 'Corosync teilt sich einen Link',
      storageOwn: 'Speicherverkehr auf eigenem Link',
      storageShared: 'Speicher teilt sich den VM-Link',
      fullMesh: 'Full Mesh für den Speicher',
      switchRedundant: 'Übersteht einen Switch-Ausfall',
      oobPorts: (ports) =>
        `${ports} Out-of-Band-Port${ports === 1 ? '' : 's'}, Adressen in der Checkliste`,
      oobSeparate: 'Konsole und Strom bleiben erreichbar, wenn ein Cluster-Switch ausfällt',
      oobShared: 'Ein Switch-Ausfall nimmt auch die Konsole der Server daran mit',
      oobNone: 'Ein Server ohne Netzwerk lässt sich nur vor Ort reparieren',
      switchPorts: (ports, switches) =>
        `${ports} Port${ports === 1 ? '' : 's'} ${switches === 1 ? 'am Switch' : 'pro Switch'}`,
      switchPortsShort: (needed, free) => `Braucht ${needed} Ports, nur ${free} frei`,
      switchSingle: 'Ein Switch: alle Server hängen davon ab',
      noLacp: 'Bonds als Active-Backup (kein LACP)',
      cephUsable: (tb) => `${tb} nutzbar`,
      cephCopies: (n) => `${n} Kopien jedes Blocks`,
      replicationLoss: 'HA kann die letzten Minuten Schreibzugriffe verlieren',
      replicationCopies: 'Kopiert alle paar Minuten auf einen anderen Server',
      localDown: 'VMs eines ausgefallenen Servers stehen, bis er zurück ist',
      sharedSpof: 'Braucht ein SAN/NAS mit redundanten Controllern',
      bootSurvives: 'Übersteht einen Boot-Disk-Ausfall',
      bootMonitor: 'RAID-Controller überwachen',
      bootSingle: 'Ein Boot-Disk-Ausfall stoppt den Server',
      noBackup: 'Kein Weg zurück nach Löschung oder Ransomware',
      pbsDedup: 'Deduplizierte, prüfbare Backups',
      offsite: '3-2-1: eine Kopie außer Haus',
      noOffsite: 'Alle Kopien in einem Gebäude',
    },
    status: {
      open: (n) =>
        n === 1 ? '1 Punkt offen in diesem Schritt' : `${n} Punkte offen in diesem Schritt`,
      clear: 'In diesem Schritt ist nichts offen.',
      complete: 'Die Planung ist vollständig: Nichts ist offen.',
      goOn: (step, n) => `Weiter: ${step} (${n} offen)`,
      missing: {
        inventory: {
          title: 'Lies die Server ein',
          text: 'Die anderen Schritte gehen von dem aus, was in ihnen steckt.',
        },
        hardware: {
          title: 'Gib CPU und RAM der Server an',
          text: 'Dann siehst du, wie viel darauf passt, auch nach einem Ausfall.',
        },
        mailto: {
          title: 'Gib an, wer die Meldungen bekommt',
          text: 'Ohne Adresse erfährt niemand von einem Ausfall.',
        },
      },
      confirm: {
        addresses: {
          title: 'Prüfe die Adressen',
          text: 'Es sind noch die Beispiele. Sie müssen zu deinem Netzwerk passen, bevor etwas installiert wird.',
          right: 'Sie stimmen',
        },
      },
    },
    drift: {
      go: 'Zur Bereitstellung',
      none: 'keiner',
      wrongTitle: 'Die offene Bereitstellung passt nicht mehr zu dieser Planung',
      count: (was, now) => `Server: ${was}, jetzt ${now}`,
      cluster: (was, now) => `Clustername: ${was}, jetzt ${now}`,
      name: (was, now) => `Server ${was} heisst jetzt ${now}`,
      address: (host, was, now) => `Adresse von ${host}: ${was}, jetzt ${now}`,
      backup: (was, now) => `Backup-Server: ${was}, jetzt ${now}`,
      wrongText:
        'So verweigern ihre Skripte die Ausführung. Stell es wieder so ein, wie es war, oder beende die Bereitstellung und starte eine neue.',
      againTitle: (hosts) => `Die Einrichtung von ${hosts} ist nicht mehr aktuell`,
      againText:
        'Die Planung wurde seither geändert, oder ein neueres StrataProx richtet anders ein. Mach den Probelauf des Einrichtungsskripts unter „Einen Schritt prüfen oder wiederholen“ nochmals: Er zeigt den Unterschied, oder dass es keinen gibt.',
    },
    overview: {
      title: 'Deine Planung',
      complete: 'Nichts ist offen. Daraus entsteht der Bereitstellungsplan.',
      open: (n) => (n === 1 ? '1 Punkt ist noch offen.' : `${n} Punkte sind noch offen.`),
      capacity: 'Platz für VMs',
      rest: 'Alles, was hier nicht steht, ist so, wie StrataProx es vorschlägt.',
    },
    summary: {
      none: 'keine',
      notGiven: 'noch nicht angegeben',
      oneRoom: 'alles in einem Raum',
      twoRooms: (a, b) => `in zwei Räumen: ${a} und ${b}`,
      compute: (sockets, cores, ram) =>
        `${sockets === 1 ? '' : `${sockets}× `}${cores} Kerne · ${ram} GB RAM pro Server`,
      noSub: 'ohne Subscription',
      enterprise: (tier) => `Enterprise-Repository, ${tier}`,
      vms: (n) => (n === 1 ? '1 VM' : `${n} VMs`),
      switches: (n) => (n === 1 ? '1 Switch' : `${n} Switches`),
      asOne: 'arbeiten als einer (MLAG oder Stacking)',
      namesAuto: 'nic0, nic1 … vom Skript gesetzt',
      namesGiven: (n) => (n === 1 ? '1 Name eingetragen' : `${n} Namen eingetragen`),
      jumbo: 'Jumbo Frames für den Speicher',
      vnets: (zone, n) => `${zone} · ${n === 1 ? '1 Netz' : `${n} Netze`}`,
      addresses: (subnet, gateway) => `${subnet} · Gateway ${gateway}`,
      usable: (tb) => `${tb} nutzbar`,
      ownNetwork: 'eigenes Netz',
      sharedNetwork: 'teilt das Netz der VMs',
      jobs: (n) => (n === 1 ? '1 Job' : `${n} Jobs`),
      keeps: (n) => `behält ${n} Backups`,
      encrypted: 'verschlüsselt',
      data: (tb) => `${tb} zu sichern`,
      upkeep: (updates, restore) => `Updates ${updates} · Restore-Test ${restore}`,
      noAddress: 'noch keine Adresse',
      ups: (n) => (n === 1 ? '1 USV' : `${n} USVs`),
      onlyRoot: 'nur root',
      sshPassword: 'SSH mit Passwort',
      certificate: (name) => `Zertifikat: ${name}`,
    },
    rail: {
      servers: (n) => (n === 1 ? '1 Server' : `${n} Server`),
      ha: 'HA',
      survives: (n) => `übersteht ${n}`,
      ports: (n) => (n === 1 ? '1 Port' : `${n} Ports`),
      vlans: 'VLANs',
      usable: (tb) => `${tb} nutzbar`,
      bootMirror: 'gespiegelter Boot',
      bootHwRaid: 'RAID-Boot',
      bootSingle: 'einzelne Boot-Disk',
      noBackup: 'Kein Backup',
      offsite: 'externe Kopie',
      admins: (n) => (n === 0 ? 'nur root' : n === 1 ? '1 Admin' : `${n} Admins`),
    },
    /** Section titles; the question of the same name stands under each. */
    titles: {
      purpose: 'Produktion oder Homelab',
      servers: 'Server & Quorum',
      mode: 'Neu oder bestehend',
      ha: 'Hochverfügbarkeit (HA)',
      compute: 'CPU & RAM',
      licensing: 'Lizenzen & Kosten',
      windows: 'Windows-Server-Lizenzen',
      install: 'Installationsstand',
      ports: 'Netzwerkports',
      switches: 'Switches',
      storage: 'VM-Speicher',
      boot: 'Boot-Disks',
      backup: 'Backup-Lösung',
      retention: 'Zeitplan & Aufbewahrung',
      datastore: 'Datastore-Größe',
      operate: 'Wartung',
      alerts: 'Benachrichtigungen',
      admins: 'Admin-Zugriff',
      security: 'Sicherheit',
      monitoring: 'Monitoring',
      power: 'Strom & USV',
      migration: 'Umzug bestehender VMs',
    },
    questions: {
      servers: 'Wie viele Proxmox-Server?',
      ha: 'Sollen VMs auf einem anderen Server neu starten, wenn einer ausfällt?',
      haYes: 'Ja, automatisch',
      haNo: 'Nein, ich starte sie selbst',
      ports: 'Welche Netzwerkports hat jeder Server?',
      switches: 'Was können deine Switches?',
      storage: 'Wo sollen die VM-Disks liegen?',
      boot: 'Wie sind die Boot-Disks eingerichtet?',
      backup: 'Wie sicherst du?',
      retention: 'Wann laufen die Backups, und wie lange werden sie aufbewahrt?',
      datastore: 'Wie groß muss der Datastore sein?',
      operate: 'Wie oft wird er gepflegt?',
      alerts: 'Wer erfährt von Ausfällen?',
      admins: 'Wer verwaltet ihn, und von wo?',
      security: 'Wie wird der Zugriff abgesichert?',
      monitoring: 'Was zeichnet die Werte der Server auf und überwacht sie?',
      power: 'Was passiert bei einem Stromausfall?',
      migration: 'Woher kommen die VMs?',
      compute: 'Wie viel passt auf die Server?',
      licensing: 'Welche Proxmox-Subskription, und was kostet sie?',
      windows: 'Laufen hier VMs mit Windows Server, und welche Lizenzen brauchen sie?',
    },
  },
  portLayout: {
    description: 'Welcher Port welchen Verkehr trägt. Ports am selben Link werden gebündelt.',
    modeLabel: 'Zuweisung',
    auto: 'Automatisch',
    autoDesc: 'Bündelt gleich schnelle Ports und verteilt den Verkehr.',
    manual: 'Manuell',
    manualDesc: 'Du wählst den Link für jeden Port; Ausgangspunkt ist die automatische Aufteilung.',
    meshPort: 'Full-Mesh-Port',
    meshTitle: 'Full-Mesh-Ports',
    traffic: 'Verkehr',
    carries: (roles) => `Trägt: ${roles}`,
    noTraffic: 'Trägt keinen Verkehr.',
    bondMode: 'Bond-Modus',
    lacp: 'LACP (802.3ad)',
    activeBackup: 'Active-Backup',
    switchNoLacp: 'Der Switch kann kein LACP.',
    newLink: 'Neuer Link / Bond',
    summary: (bonds, single, mesh) =>
      [
        ...(bonds ? [bonds === 1 ? '1 Bond' : `${bonds} Bonds`] : []),
        ...(single ? [`${single} einzeln`] : []),
        ...(mesh ? ['Full Mesh'] : []),
      ].join(' · ') || 'keine Links',
    portsOf: (iface) => `Ports von ${iface}`,
    addPort: 'Port hinzufügen',
    addPortAria: (iface) => `Port hinzufügen zu ${iface}`,
    removePortAria: (port, iface) => `${port} aus ${iface} entfernen`,
    noPortsLeft: 'Keine weiteren Ports',
    otherSpeed: 'andere Geschwindigkeit',
    unassigned: 'nicht zugewiesen',
    unassignedLabel: 'Nicht zugewiesen:',
    mixed: (speeds) =>
      `${speeds} in einem Bond: Er läuft mit der Geschwindigkeit des langsamsten Ports.`,
    singlePort: 'Einzelner Port',
    meshMode: 'Direkte Kabel, kein Switch',
    roleShort: {
      frontend: 'VM (vmbr0)',
      management: 'Mgmt',
      storage: 'Speicher',
      cephCluster: 'Ceph-Cluster',
      corosync: 'Corosync',
    },
    autoTag: (role) => `+ ${role} (auto)`,
    autoHint: 'Vom Plan hierher gelegt, weil kein Link ihn eigens trägt.',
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
      'Die Netze der virtuellen Maschinen, einmal für den ganzen Cluster festgelegt. Die eigenen Netze der Server (Management, Corosync, Speicher) stehen im IP-Plan.',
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
    corePeers: 'Core-Router (BGP)',
    corePeersHint:
      'Bis zu 4 Adressen, durch Kommas getrennt. Die Exit-Knoten melden ihnen die VNet-Subnetze. Leer = kein Peering.',
    coreAsn: 'AS-Nummer des Core',
    coreAsnHint: 'Anders als die des Clusters = eBGP, gleich = iBGP.',
    corePeersError: 'Bis zu 4 IPv4-Adressen eingeben, durch Kommas getrennt',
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
    dualUplinkLabel: 'Backup-Server angeschlossen an',
    dualUplinkDescription:
      'Beide gewählt: eine zweite NIC am anderen Switch, so bleibt der Backup-Server bei einem Switch-Ausfall erreichbar.',
    offsiteLabel: 'Externe Kopie (3-2-1-Regel)',
    offsitePbs:
      'Ein zweiter PBS (oder Band-/S3-Ziel) an einem anderen Standort, befüllt per PBS-Sync-Jobs.',
    offsiteOther: 'Backup-Kopierjob an einen zweiten Standort oder in ein Cloud-Repository.',
    schedule: 'Backup-Zeit',
    scheduleHint: 'Ein Proxmox-Zeitplan: 21:00 jeden Tag oder mon..fri 22:30.',
    jobs: 'Backup-Jobs',
    jobsNote:
      'Aus dem Cluster gelesen. Ein Job mit einer Liste von Gästen lässt neue aus, bis du sie einträgst.',
    jobDetail: (storage, keep) => `Nach: ${storage} · Der Job behält: ${keep}`,
    jobScheduleAria: (n) => `Zeitplan von Backup-Job ${n}`,
    removeJobAria: (n) => `Backup-Job ${n} entfernen`,
    oneJob: 'Einen Job für alle Gäste planen',
    retention: 'Aufbewahren',
    keep: {
      last: 'Letzte',
      daily: 'Täglich',
      weekly: 'Wöchentlich',
      monthly: 'Monatlich',
      yearly: 'Jährlich',
    },
    span: (points, days) =>
      `${points} Backups, ${days >= 730 ? `${Math.round(days / 365)} Jahre` : days >= 60 ? `${Math.round(days / 30)} Monate` : `${days} Tage`} zurück.`,
    keepAll: 'Nichts wird gelöscht: Jedes Backup bleibt, und der Datastore wächst ohne Ende.',
    encryptLabel: 'Backups verschlüsseln',
    encryptDescription:
      'Auf den Servern, bevor sie sie verlassen. Weder der PBS noch die Offsite-Kopie kann sie lesen; ohne Schlüssel lässt sich nichts wiederherstellen.',
    dataTb: 'Zu sichernde Daten (TB)',
    dataTbHint: 'Alle Gast-Disks zusammen. Leer: die geplanten Daten des Speichers.',
    changeRate: 'Änderung pro Tag (%)',
    changeRateHint: 'Üblich: 1–5 %.',
    pbsDiskTb: 'PBS-Datastore (TB)',
    pbsDiskTbHint: 'Nutzbarer Platz, falls bekannt.',
    estimate: (disk) => `Etwa ${disk} TB für den Datastore einplanen.`,
    estimateDetail: (stored, data, rate, points) =>
      `${points} Backups von ${data} TB bei ${rate} % Änderung pro Tag belegen bis zu ${stored} TB; 20 % bleiben für die Garbage Collection frei. Eine obere Schätzung: ein Backup pro Tag, Änderungen über die Disks verteilt, Kompression nicht gerechnet.`,
    estimateNoData: 'Die zu sichernden Daten eintragen, um eine Schätzung zu erhalten.',
    channel: 'Benachrichtigungskanal',
    channels: {
      smtp: {
        label: 'E-Mail (SMTP)',
        description: 'Über deinen Mailserver, mit Anmeldung. Auch Cephs Zustand lässt sich mailen.',
      },
      gotify: { label: 'Gotify', description: 'Push-Nachrichten an einen Gotify-Server.' },
      webhook: {
        label: 'Webhook',
        description:
          'Ein Chat- oder Ticketsystem, das HTTP-Anfragen annimmt (Teams, Slack, Matrix …).',
      },
      none: {
        label: 'Noch nicht',
        description:
          'Nur die Standard-Mail an root, vom Server selbst verschickt — kommt oft nie an.',
      },
    },
    alertMailto: 'Senden an',
    alertMailtoHint: 'Lieber eine Team-Adresse als die einer Person.',
    alertUpdates: 'Auch über anstehende Updates informieren',
    alertUpdatesDescription: 'Ein täglicher Hinweis, wenn Paket-Updates warten.',
    updateEvery: 'Updates',
    updateEveryHint: 'Ein Server nach dem anderen, auf der Seite „Betrieb“.',
    restoreTestEvery: 'Wiederherstellungstest',
    restoreTestEveryHint:
      'Einen Gast wiederherstellen und prüfen: der einzige Beweis, dass die Backups funktionieren.',
    admins: 'Admin-Benutzer',
    adminsHint:
      'Ein Konto pro Person, durch Kommas getrennt; jedes bekommt die Rolle Administrator und einen zweiten Faktor. root bleibt für die Konsole.',
    realm: 'Realm',
    realmHint: 'pve oder dein LDAP/AD-Realm.',
    adminSources: 'Admin-Quellen',
    adminSourcesHint: (management) =>
      `Adressen oder Subnetze, die GUI und SSH erreichen dürfen, sobald die Firewall an ist, durch Kommas getrennt. Leer: das Management-Netz${management ? ` (${management})` : ''}.`,
    sshLabel: 'SSH nur mit Schlüsseln',
    sshDescription:
      'Passwörter funktionieren für SSH nicht mehr und lassen sich so nicht erraten. Die Server nutzen untereinander weiter ihre eigenen Schlüssel.',
    osdEncryptLabel: 'Ceph-Disks verschlüsseln',
    osdEncryptDescription:
      'Eine ersetzte oder gestohlene Disk lässt sich nicht lesen. Die Schlüssel liegen auf den Monitoren, ein ganzer gestohlener Server ist also nicht abgedeckt. Kostet etwas CPU.',
    diskEncryptionZfs:
      'Für ZFS gibt es hier keine Disk-Verschlüsselung: Proxmox nennt sie experimentell, mit bekannten Problemen bei Replikation und Snapshots. Selbstverschlüsselnde Disks sind eine Alternative.',
    diskEncryptionLocal:
      'Für lokale Disks bietet Proxmox VE keine Verschlüsselung. Selbstverschlüsselnde Disks sind eine Alternative.',
    diskEncryptionShared:
      'Die Disk-Verschlüsselung stellst du am SAN oder NAS selbst ein; Proxmox sieht sie nicht.',
    certificate: 'Zertifikat der Weboberfläche',
    certificates: {
      'self-signed': {
        label: 'Das von Proxmox',
        description: 'Funktioniert sofort; der Browser warnt.',
      },
      acme: {
        label: 'Let’s Encrypt',
        description:
          'Vertrauenswürdig und automatisch erneuert. Braucht eine öffentliche Domain und API-Zugriff auf deren DNS.',
      },
      custom: {
        label: 'Eigene CA',
        description: 'Von der CA deiner Firma; du erneuerst es.',
      },
    },
    syslog: 'Log-Server',
    syslogHint:
      'IPv4-Adresse, optional. Bekommt eine Kopie der Logs jedes Servers (Syslog, TCP 514), damit ein Eindringling die Spuren nicht löschen kann.',
    migration: {
      source: 'Herkunft der VMs',
      sources: {
        none: { label: 'Neue VMs', description: 'Es muss nichts umziehen.' },
        hyperv: {
          label: 'Von Hyper-V',
          description: 'Dort exportiert, die Disks hier importiert, Gruppe für Gruppe.',
        },
        vmware: {
          label: 'Von VMware',
          description: 'Umzug mit dem Import von Proxmox VE, Gruppe für Gruppe.',
        },
      },
      vms: 'Anzahl VMs',
      vmsHint: '0 = noch nicht bekannt.',
      link: 'Leitung zu den alten Hosts',
      data: (tb, hours) =>
        `${tb} TB brauchen über diese Leitung mindestens ${hours} Stunden; in der Praxis deutlich mehr.`,
      noData:
        'Gib im Schritt Speicher die geplanten Daten ein, um zu sehen, wie lange das Kopieren mindestens dauert.',
      vsan: 'Die Disks liegen auf vSAN',
      vsanDescription:
        'Der Import kann vSAN nicht lesen: Sie brauchen einen Umweg über einen anderen Datastore.',
      windows: 'Windows ist dabei',
      windowsDescription: 'Ergänzt die Schritte um die VirtIO-Treiber.',
    },
    power: {
      ups: 'USV',
      options: {
        none: { label: 'Keine USV', description: 'Ein Stromausfall stoppt alles hart.' },
        one: { label: 'Eine', description: 'Ein Netzteil an der USV, eines am Stromnetz.' },
        two: {
          label: 'Zwei',
          description: 'Jedes Netzteil an einer eigenen USV; eine darf ausfallen.',
        },
      },
      perRoom: 'So viele in jedem der beiden Räume.',
      connection: 'Wie die Server von ihr hören',
      network: 'Netzwerkkarte',
      usb: 'USB an einem Server',
      connectionHint: 'Eine Netzwerkkarte hängt nicht davon ab, dass ein bestimmter Server läuft.',
      serverWatts: 'Watt pro Server',
      serverWattsHint:
        'Unter Last: wie gemessen oder aus dem Rechner des Herstellers. Leer: Die Grösse bleibt offen.',
      measured: {
        high: (watts, host, day) =>
          `Höchster Wert bisher: ${watts} W auf ${host}, beobachtet seit ${day}.`,
        grows:
          'StrataProx behält den höchsten Wert von allen Lesungen. Eine einzelne sagt wenig: Lass es ein paar Wochen beobachten oder lies die Server, während sie viel zu tun haben.',
        take: (watts) => `${watts} W übernehmen`,
        below: 'Der Wert oben ist tiefer als das, was gemessen wurde.',
        toolMissing: (hosts) =>
          `Diese Server haben einen Management-Controller, aber nicht das Programm, das ihn fragt: ${hosts}. Installiere es dort und lies die Server nochmals:`,
        silent: (hosts) =>
          `Diese Server sagen nicht, was sie verbrauchen: ${hosts}. Ein Messgerät an der Steckdose sagt es.`,
      },
      otherWatts: 'Andere Geräte (W)',
      otherWattsHint: 'Switches, Speicher, Router; pro Raum.',
      runtime: 'Minuten auf Batterie',
      runtimeHint: 'Bei voller Last. Die letzten 10 brauchen die Server zum Herunterfahren.',
      size: (count, va) =>
        `${count === 1 ? 'Eine USV' : `${count} USVs, jede`} mit mindestens ${va} VA.`,
      sizeOpen: 'Gib die Watt pro Server ein, um die Grösse zu erhalten.',
    },
    monitoring: {
      system: 'Monitoring-System',
      options: {
        none: {
          label: 'Keines',
          description: 'Nur die Benachrichtigungen oben und die eingebauten Grafiken.',
        },
        influxdb: {
          label: 'InfluxDB',
          description: 'Proxmox sendet seine Werte dorthin, z. B. für Grafana.',
        },
        graphite: { label: 'Graphite', description: 'Dasselbe für ein vorhandenes Graphite.' },
        agent: {
          label: 'Zabbix, Checkmk, PRTG …',
          description: 'Das System fragt die Proxmox-API ab, nur lesend.',
        },
      },
      server: 'Adresse des Systems',
      serverHint: 'IPv4. Betreibe es ausserhalb dieses Clusters, sonst fällt es mit ihm aus.',
    },
    featuresTitle: 'Besondere Workloads',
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
    expand: 'Breite Ansicht',
    closeExpanded: 'Schliessen',
    title: 'Live-Topologie',
    show: 'Diagramm öffnen',
    hint: {
      servers: 'Noch kein Diagramm: Zuerst kommen die Server.',
      cluster: 'Hervorgehoben: Knoten, Stimmen und der Quorum-Witness.',
      network: 'Hervorgehoben: Switches und alle Uplinks, eingefärbt nach ihrem Verkehr.',
      storage: 'Hervorgehoben: Speicherpfade, Mesh-Verkabelung, Ceph und gemeinsamer Speicher.',
      backup: 'Hervorgehoben: Backup-Ziele und die externe Kopie.',
      operations: 'Die ganze Installation, mit ihren Räumen.',
    },
    filterLabel: 'Verkehr hervorheben',
    filterHint:
      'Eine Verkehrsart überfahren oder fokussieren hebt sie hervor; ein Klick hält sie fest.',
    diagramAria: (caption) => `Topologiediagramm: ${caption}`,
  },
};

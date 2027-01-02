// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { checklist as en } from '../../en/engine/checklist.ts';
import type { Translation } from '../../types.ts';
import type { ProjectConfig } from '../../../model/schema.ts';

type BootDisk = ProjectConfig['storage']['bootDisk'];

const BOOT_TARGET: Record<BootDisk, string> = {
  'zfs-mirror': 'Options → ZFS (RAID1) über beide Boot-Disks',
  single: 'einzelne Disk (ext4 oder ZFS RAID0)',
  'hw-raid': 'das RAID-1-Volume des Boot-Kits, mit ext4 oder xfs (kein ZFS auf Hardware-RAID)',
};

const disks = (k: number) => `${k} ${k === 1 ? 'Disk' : 'Disks'}`;

export const checklist: Translation<typeof en> = {
  phases: {
    prep: 'Vorbereitung & Hardware',
    install: 'Installation von Proxmox VE',
    repos: 'Repositories & Updates',
    network: 'Netzwerkkonfiguration',
    cluster: 'Cluster-Bildung',
    storage: 'Speicher',
    ha: 'Hochverfügbarkeit',
    backup: 'Backup',
    features: 'Optionale Funktionen',
    security: 'Sicherheit',
    alerts: 'Benachrichtigungen',
    monitoring: 'Monitoring',
    power: 'Strom und USV',
    validate: 'Validierung & Übergabe',
    operate: 'Betrieb',
  },

  // ---------------------------------------------------------------- prep
  'prep.firmware': {
    title: 'BIOS/UEFI-, BMC- und NIC/HBA-Firmware aktualisieren',
    detail: (oob) =>
      `Alle Server vor der Installation auf denselben, aktuellen Firmware-Stand bringen. ${oob}`,
    oobNone: 'Das BMC/IPMI für die Fernwartung in einem separaten Management-Netz einrichten.',
    oobSeparate: (subnet, letter, vlan) =>
      `Jeden BMC- und Management-Port unten mit Switch ${letter}${vlan === undefined ? '' : vlan === null ? ', ungetaggt,' : ` in VLAN ${vlan}`} verkabeln und ihm seine Adresse in ${subnet} geben; die Werkspasswörter ändern.`,
    oobShared: (subnet, vlan) =>
      `Jeden BMC- und Management-Port unten mit den Cluster-Switches verkabeln, ${vlan === null ? 'ungetaggt' : `in VLAN ${vlan}`}, und ihm seine Adresse in ${subnet} geben; die Werkspasswörter ändern.`,
    oobInManagement:
      'Das ist das Netz des Managements: Keine Adresse hier darf die eines Servers, des Routers oder eines anderen Geräts sein.',
    toSwitch: (letter, single) => (single ? 'Switch' : `Switch ${letter}`),
    inBand: 'In-Band, kein Kabel',
    listingTitle: 'Adressen der Fernwartung',
    columns: ['Gerät', 'Port', 'Adresse', 'verkabelt mit'],
  },
  'prep.power': {
    title: 'Netzteile und USV anschliessen',
    detail: (two, minutes) =>
      `${two ? 'Jeder Server hat zwei Netzteile, jedes an einer eigenen USV und wenn möglich an einem eigenen Stromkreis: Eine USV kann ausfallen oder gewartet werden, ohne dass etwas stillsteht.' : 'Jeder Server hat zwei Netzteile: eines an der USV, eines direkt am Stromnetz. So legt eine defekte USV nichts lahm.'} Auch Switches, Speicher und der Internetanschluss gehören an die USV. Eine Batterie bestellen, die bei voller Last ${minutes} Minuten hält. Server mit nur einem Netzteil kommen an die USV.`,
    listing: 'Stromplan',
    room: (name) => `Raum ${name}`,
    size: (ups, va, watts) => `${ups}: mindestens ${va} VA (${watts} W, höchstens 80 % Last)`,
    sizeOwn: (ups, va, watts) => `${ups}: ${va} VA${watts === null ? '' : ` für ${watts} W`}`,
    unknownSize: (ups) => `${ups}: Grösse offen, der Verbrauch der Server ist nicht eingetragen`,
    supply: (n, ups) => `Netzteil ${n} von jedem Gerät -> ${ups}`,
    mains: 'Netzteil 2 von jedem Gerät -> Stromnetz',
  },
  'prep.windows-licences': {
    title: 'Windows-Server-Lizenzen bestellen',
    open: 'Die Anzahl der Core-Lizenzen ist offen: zuerst die Kerne pro CPU eintragen.',
    order: (total, datacenter) =>
      `${total} Core-Lizenzen für Windows Server ${datacenter ? 'Datacenter' : 'Standard'}; die Stückliste zeigt, wie sie gezählt sind.`,
    byVm: 'Nach VM gezählt dürfen die Lizenzen innerhalb des Clusters mit ihrer VM umziehen.',
    perServer: (vms, limited) =>
      `**Jeder Server braucht eigene Lizenzen**, denn VMs ziehen um, und eine Lizenz darf nur alle 90 Tage den Server wechseln.${vms === null ? '' : ` Jeder ist für ${vms} Windows-VMs gleichzeitig lizenziert.${limited ? ' Diese Grenze einhalten, zum Beispiel mit HA-Regeln (Node Affinity).' : ''}`}`,
    channels: {
      oem: 'OEM- und ROK-Lizenzen gehören zu dem Server, mit dem sie gekauft wurden: pro Server und beim selben Hersteller bestellen und die Aufkleber aufbewahren. Auf einen Ersatzserver ziehen sie nicht um, ausser Software Assurance kam innert 90 Tagen nach dem Kauf dazu.',
      volume:
        'Lizenzen ohne Software Assurance gelten für diese Version und ältere, nicht für die nächste.',
      subscription:
        'Bei Abonnement oder Software Assurance das Verlängerungsdatum notieren: Die Rechte enden damit.',
    },
    cals: 'Jeder Benutzer oder jedes Gerät, das einen Windows-Server nutzt, braucht zudem eine CAL, in der Version des Servers oder neuer; für Remotedesktops kommt eine RDS-CAL dazu. Die Zahlen vom Händler schriftlich bestätigen lassen.',
  },
  'prep.virtualization': {
    title: (iommu: boolean) =>
      `CPU-Virtualisierung (VT-x/AMD-V)${iommu ? ' und IOMMU (VT-d/AMD-Vi)' : ''} im BIOS aktivieren`,
    detail:
      'Für KVM erforderlich. Bei Latenzproblemen unnötige Energiespar-C-States deaktivieren und auf allen Servern identische CPU-Einstellungen verwenden.',
  },
  'prep.hba': {
    title: 'Disk-Controller in den HBA-/IT-Modus versetzen',
    detail: (ceph: boolean, consumer: boolean) =>
      `${ceph ? 'Ceph' : 'ZFS'} braucht direkten Zugriff auf die Disks — keine Hardware-RAID-Volumes. Enterprise-SSDs/NVMe mit Power-Loss-Protection bevorzugen${ceph ? ' (für OSDs)' : ''}.${consumer ? ' Die hier geplanten Consumer-SSDs gehen auch, mit weniger Tempo und kürzerer Lebensdauer.' : ''}`,
  },
  'prep.switches': {
    title: 'Switch-Ports konfigurieren',
    vlanTrunks: 'VLAN-Trunks mit den VLANs aus dem Port- und VLAN-Plan',
    lacp: 'LACP-Port-Channels (802.3ad) für jeden Bond',
    lacpFirst:
      'und bis ein Server eingerichtet ist, muss sein Port auch ohne LACP gehen, denn der Installer kennt keines (oft LACP-Fallback oder Force-up genannt)',
    mlag: 'MLAG/MC-LAG oder Stacking über beide Switches',
    links:
      'die Kabel zwischen Switches gebündelt wie in der Spalte „LAG“ (ein Stack macht das selbst)',
    jumbo: 'MTU 9000 (Jumbo Frames) auf allen Speicher-Ports',
    portDescriptions: 'Port-Beschreibungen mit Server- und NIC-Namen',
    detail: (items: string[]) => `Vorbereiten: ${items.join('; ')}.`,
    cablingNote:
      'Jeden Server gleich verkabeln, damit jeder Bond und ein Corosync-Ring den Ausfall eines Switches überstehen. Eine Zeile pro Kabel (auch als CSV-Datei):',
    cablingNoteSingle: 'Eine Zeile pro Kabel (auch als CSV-Datei):',
    ports: {
      columns: [
        'Switch-Port',
        'Verbunden',
        'Port dort',
        'Link',
        'LAG',
        'Geschwindigkeit',
        'ungetaggt',
        'getaggt',
        'MTU',
        'Beschreibung',
      ],
      heading: (name, total, speeds) =>
        `${name}: ${total} Port${total === 1 ? '' : 's'} (${speeds})`,
      native: 'ohne Nummer',
      proposed:
        'Vorschlag von StrataProx, kann sich mit der nächsten Änderung verschieben, bis du unter Netzwerk auf „Diese Ports behalten“ klickst',
    },
    csvHeader: [
      'Switch',
      'Switch-Port',
      'Verbunden',
      'Port dort',
      'Link',
      'LAG',
      'Geschwindigkeit',
      'VLAN ungetaggt',
      'VLANs getaggt',
      'MTU',
      'Beschreibung',
    ],
    cable: 'Kabel und Modul',
    statusTitle: 'Status',
    unread: 'sein Server wurde noch nicht gelesen',
    workedOut: 'aus der Planung abgeleitet, nicht gelesen: Prüf es am Switch',
    placeWorkedOut:
      'Der Port wurde auf dem Server gelesen; an welchen Switch und Port er geht, ist aus der Planung gerechnet: dort prüfen',
    csvNotes: (settled: boolean) => [
      '„ohne Nummer“: Frames ohne VLAN-Nummer. Der Switch-Port gibt sie in das VLAN, das dort als ungetaggtes oder natives eingestellt ist.',
      ...(settled
        ? []
        : [
            'Ein Switch-Port ist ein Vorschlag, bis jemand „Diese Ports behalten“ klickt, und kann sich mit einer Änderung an der Planung verschieben. Nimm die neuste Datei.',
          ]),
    ],
    notThere: 'beim letzten Lesen nicht auf dem Server',
    suggested:
      'Ein Port in Klammern ist ein Vorschlag von StrataProx, wie im Bild: Noch niemand hat eingetragen, welche Ports der Switch wirklich hat. Hol das unter Netzwerk → Switches & Kabel nach, bevor du die Kabel einsteckst.',
    assumedAll:
      'Noch niemand hat gesagt, welche Ports die Switches haben, darum nennen diese Tabellen keine: Trag sie unter Netzwerk → Switches & Kabel ein.',
    assumed:
      'Steht in der ersten Spalte keine Nummer, ist noch nicht bekannt, welche Ports der Switch hat: Trag sie unter Netzwerk → Switches & Kabel ein.',
    spares:
      '„keine (Reserve)“: Das Gerät hat zwei Kabel, und eines wartet, bis das andere ausfällt. Dafür keine LAG am Switch; im Gerät kommen beide Ports in einen Bond „active-backup“.',
    sparesFirst:
      'Stell im Gerät den Port mit „bevorzugt“ als den ersten (primary) ein: Dann bleibt es erreichbar, wenn das Kabel zwischen den Switches ausfällt.',
    controllers:
      'Das NAS hat zwei Controller: je ein Bond für die beiden Ports eines Controllers, nie einer über beide. Bei den Ports steht, zu welchem Controller sie gehören.',
    noWayOut: (letter) =>
      `Von Switch ${letter} führt kein Kabel zu den anderen oder zum Router: Ohne eines erreicht niemand die Fernwartung von aussen. Plan es unter Netzwerk → Switches & Kabel.`,
    listingTitle: 'Port-Plan',
  },
  'prep.mesh-cabling': {
    title: 'Full Mesh verkabeln',
    detail: (jacks) =>
      `Die Mesh-Ports direkt mit ${jacks ? 'Netzwerkkabeln (Cat 6A)' : 'DAC- oder Glasfaserkabeln, wie auf der Bestellliste,'} verbinden, ohne Switch dazwischen:`,
    cable: (n: number, a: string, b: string) => `# Kabel ${n}: ${a}  ⇄  ${b}`,
  },
  'prep.dns-ntp': {
    title: 'IPs reservieren, DNS-Einträge anlegen, NTP bereitstellen',
    detail: (nodes, domain, ceph, time) =>
      `A/PTR-Einträge für ${nodes} in ${domain} anlegen. Corosync${ceph ? ' und Ceph brauchen' : ' braucht'} eine genaue Uhrzeit: ${time.length > 0 ? `Stell sicher, dass ${time.join(', ')} auf UDP-Port 123 ${time.length === 1 ? 'antwortet' : 'antworten'}.` : 'Die Server holen sie aus dem Internet, also muss der UDP-Port 123 nach draussen offen sein. Ohne Internet trägst du unter Netzwerk → Netze einen Zeitserver ein.'}`,
  },
  'prep.gateway': {
    title: 'Bis die Firewall-VM läuft, ein Gateway bereithalten',
    detail: (gateway) =>
      `Die Server fragen ${gateway} nach dem Weg ins Internet, und das ist in dieser Planung die Firewall-VM, die es erst gibt, wenn der Cluster steht. Bis dahin muss etwas anderes diese Adresse haben: der Router des Internetanschlusses, die bisherige Firewall oder ein kleiner Computer, der den Verkehr weitergibt. Wenn die VM startet, gibt er die Adresse zurück.`,
  },
  'prep.qdevice-host': {
    title: 'QDevice-Host vorbereiten',
    detail:
      'Ein kleiner Debian-basierter Rechner ausserhalb des Clusters (keine VM darauf), von allen Servern über TCP 5403 erreichbar, mit vorübergehend erlaubtem SSH-Root-Login für die Einrichtung.',
  },

  // ---------------------------------------------------------------- install
  'install.iso': {
    title: (version: number) => `ISO von Proxmox VE ${version} herunterladen und prüfen`,
    detail:
      'Das ISO von proxmox.com/downloads laden und seine SHA256-Prüfsumme mit der dort angezeigten vergleichen: `Get-FileHash <Datei>` in der Windows PowerShell, `shasum -a 256 <Datei>` auf dem Mac, `sha256sum <Datei>` unter Linux.',
  },
  'install.service': {
    title: 'Das Installations-ISO in der App bauen',
    mediaTitle: 'Den USB-Stick für die Installation schreiben',
    media:
      'Ein Stick für alle Server, mit dem ISO, das StrataProx gebaut hat. Ein Server, der davon startet, wartet, bis du ihn auf der Seite „Server einrichten“ zuweist; erst dann löscht er die gewählten Disks und installiert. Den Stick danach abziehen. Er braucht mindestens 4 GB, und alles darauf wird gelöscht. Windows: balenaEtcher, oder Rufus im DD-Modus (die Frage zu GRUB mit Nein beantworten). Mac: balenaEtcher oder `dd`. Linux: `dd`. Ohne Stick: das ISO im BMC des Servers (iDRAC, iLO, XCC) als virtuelles Medium einbinden.',
  },
  'install.machine': {
    title: 'Einen Rechner einrichten, der die ISOs baut',
    detail: (debian, space) =>
      `Das Werkzeug von Proxmox läuft nur unter Debian, auf einem 64-Bit-Prozessor von Intel oder AMD; für Windows oder macOS gibt es keine Version. Eine dieser Möglichkeiten wählen: Debian ${debian} auf einem PC oder in einer VM; unter Windows 10 oder 11 Debian in WSL (Windows-Subsystem für Linux); oder ein vorhandener Server mit Proxmox VE ${debian === 13 ? 9 : 8}. Bei einem Mac mit Apple-Chip einen anderen Rechner oder einen vorhandenen Server verwenden. Nötig sind root-Rechte, Internetzugang und rund ${space} GB freier Platz. Kein Debian-PC für den Alltag: Seine Updates kämen danach auch von Proxmox.`,
  },
  'install.answers': {
    title: 'Die Antwortdateien ausfüllen und pro Server ein ISO bauen',
    detail:
      'Zwei Angaben fehlen in jeder Datei noch: der Hash des root-Passworts und die Boot-Disks, damit der Installer nie eine Disk löscht, die niemand gewählt hat. Eine Datei validiert erst, wenn beides gesetzt ist. Auch den Netzwerk-Port prüfen. In WSL liegen die Windows-Downloads unter `/mnt/c/Users/<Name>/Downloads`.',
  },
  'install.media': {
    title: 'Die USB-Sticks für die Installation schreiben',
    detail: (auto) =>
      `${auto ? 'Ein Stick pro Server, jeder mit seinem eigenen ISO und beschriftet: Ein Server, der davon startet, löscht die gewählten Disks und installiert ohne Rückfrage. Den Stick danach abziehen.' : 'Ein Stick reicht für alle Server, einen nach dem anderen.'} Er braucht mindestens 4 GB, und alles darauf wird gelöscht. Windows: balenaEtcher, oder Rufus im DD-Modus (die Frage zu GRUB mit Nein beantworten). Mac: balenaEtcher oder \`dd\`. Linux: \`dd\`. Ohne Stick: das ISO im BMC des Servers (iDRAC, iLO, XCC) als virtuelles Medium einbinden.`,
  },
  'install.nodes': {
    title: (nodes: string) => `Proxmox VE auf ${nodes} installieren`,
    detail: (bootDisk) =>
      `Zieldisk: ${BOOT_TARGET[bootDisk]}. FQDN und Management-IP des jeweiligen Servers verwenden; der Installer legt eine einfache vmbr0 an, die später durch die generierte Netzwerkkonfiguration ersetzt wird.`,
  },

  // ---------------------------------------------------------------- repos
  'repos.configure': {
    titleNoSub: 'Auf das No-Subscription-Repository umstellen',
    titleSub: 'Subscription aktivieren (Enterprise-Repository)',
    detailNoSub:
      'Das Enterprise-Repository deaktivieren und pve-no-subscription aktivieren (Weboberfläche: Knoten → Updates → Repositories). Auf jedem Server wiederholen.',
    detailSub:
      'Den Subscription-Key auf jedem Server hochladen (Weboberfläche: Knoten → Subscription); das Enterprise-Repository ist standardmässig aktiv.',
    subComment: '# auf jedem Server, jeweils eigener Key',
    disableEnterprise: '# Enterprise-Repo deaktivieren: "Enabled: no" ergänzen in',
  },
  'repos.upgrade': {
    title: 'Alle Updates installieren und neu starten',
    detail:
      'full-upgrade verwenden (nie nur `apt upgrade`), damit sich Abhängigkeiten korrekt ändern. In den neuen Kernel neu starten.',
  },
  'repos.time-servers': {
    title: 'Zeitserver eintragen',
    detail: (servers, pbs) =>
      `chrony fragt zuerst ${servers}. Die Zeitserver von Debian im Internet bleiben als Reserve.${pbs ? ' Der Backup-Server braucht dieselbe Zeit: Sein eigenes Skript trägt sie dort ein, oder du machst dort dasselbe von Hand.' : ''}`,
  },
  'repos.time': {
    title: 'Zeitsynchronisation prüfen',
    detail:
      'Proxmox VE verwendet chrony. Alle Server sollten eine synchronisierte Quelle mit kleinem Offset anzeigen.',
  },

  // ---------------------------------------------------------------- network
  'network.pinning': {
    ownNames: (nodes: string[]) =>
      ` ${nodes.join(', ')} ${nodes.length === 1 ? 'verwendet eigene Namen (siehe Konfiguration des Servers).' : 'verwenden eigene Namen (siehe Konfiguration der Server).'}`,
    macComment: '# permanente MAC, zum Beschriften der Ports',
    verifyTitle: 'NIC-Namen prüfen',
    verifyDetail: (names: string) =>
      `Die generierte Konfiguration verwendet die eingegebenen Interface-Namen (${names}). Prüfen, dass jeder Server genau diese Namen hat und jedes Interface wie geplant verkabelt ist.`,
    remainingTitle: 'Restliche NIC-Namen zuordnen',
    remainingDetail: (names: string) =>
      `Einige NICs haben noch keinen Namen. Die Ports identifizieren und ${names} in der generierten Konfiguration ersetzen (oder die Namen im Schritt Netzwerk eingeben).`,
    pinTitle: 'NIC-Namen festlegen (Pinning)',
    mapTitle: 'NIC-Namen zuordnen',
    pinDetail:
      'Stabile Interface-Namen festlegen, damit sie zur generierten Konfiguration passen (nic0 … nicN, von der langsamsten zur schnellsten sortiert — Zuordnung vor dem Neustart prüfen). Alternativ die echten Namen im Schritt Netzwerk eingeben.',
    mapDetail:
      'Jeden Port identifizieren (`ip -br link`, `ethtool <if>`) und nic0 … nicN in der generierten Konfiguration durch die echten Namen ersetzen — oder diese im Schritt Netzwerk eingeben.',
    pinComment: '# /usr/local/lib/systemd/network/*.link prüfen, dann neu starten',
  },
  'network.deploy': {
    title: '/etc/network/interfaces auf jedem Server einspielen',
    detail:
      'Jeder Server bekommt seine eigene, generierte Datei. Über die Konsole oder das BMC anwenden, nicht über eine SSH-Sitzung auf dem Interface, das gerade geändert wird.',
    pasteComment: '# generierte Datei einfügen',
  },
  'network.hosts': {
    title: 'Alle Server in /etc/hosts eintragen',
    detail:
      'Den generierten /etc/hosts-Block auf jeden Server kopieren, damit Namen auch bei ausgefallenem DNS aufgelöst werden.',
  },
  'network.bonds': {
    title: 'Bonds prüfen',
    detail: (lacp: boolean) =>
      `Jedes Mitglied sollte aktiv sein${lacp ? ' und die LACP-Partner müssen ausgehandelt sein (gleiche Aggregator-ID)' : ''}.`,
  },
  'network.mtu': {
    title: 'Jumbo Frames durchgängig testen',
    detail:
      'Scheitert ein grosser Ping, während kleine Pings funktionieren, gibt es irgendwo auf dem Pfad eine abweichende MTU.',
    peerPlaceholder: '<Storage-IP des Gegenübers>',
  },
  'network.mesh': {
    frrPackages: '# auf jedem Server, bevor die Fabric angewendet wird',
    titleFabric: 'Mesh als SDN-Fabric anlegen',
    titleFrr: 'FRR für das Mesh installieren und konfigurieren',
    detailFabric:
      'Rechenzentrum → SDN → Fabrics: die Fabric und alle Server mit den im Plan aufgeführten Einstellungen anlegen, dann Anwenden. Prüfen, dass jeder Server die Router-IPs der anderen erreicht.',
    detailFrr:
      'FRR installieren, den Routing-Daemon aktivieren, die frr.conf jedes Servers einspielen und FRR neu starten.',
    frrComment: '# Daemon in /etc/frr/daemons aktivieren, frr.conf einspielen',
    fabricFile: 'SDN-Fabric-Einstellungen',
  },

  // ---------------------------------------------------------------- cluster
  'cluster.sites-latency': {
    title: 'Die Latenz zwischen den Räumen prüfen',
    detail:
      'Corosync braucht LAN-Latenz auf jedem Link zwischen den Räumen: die Umlaufzeit deutlich unter 5 ms halten, am besten unter 2 ms, ohne Verluste. Vor dem Anlegen des Clusters testen, auf jedem Corosync-Link.',
    fromTo: (from, to, site) => `# auf ${from}, zu ${to} in Raum ${site}: avg und max, 0 % Verlust`,
  },
  'cluster.create': {
    title: (host: string) => `Cluster auf ${host} erstellen`,
    detail:
      'Erstellen, bevor auf den beitretenden Servern Gäste existieren — ein Server mit Gästen kann nicht beitreten.',
  },
  'cluster.join': {
    title: 'Restliche Server hinzufügen',
    detail:
      'Auf jedem beitretenden Server ausführen, einen nach dem anderen; jeweils warten, bis der Beitritt abgeschlossen ist.',
    onNode: (host: string) => `# auf ${host}`,
  },
  'cluster.verify': {
    title: 'Quorum und Corosync-Links prüfen',
    detail: (nodes: number, qdevice: boolean) =>
      `Erwartet: ${nodes} Server${qdevice ? ' (+ QDevice nach dem nächsten Schritt)' : ''}, "Quorate: Yes" und jeder knet-Link verbunden.`,
  },
  'cluster.qdevice': {
    title: 'QDevice hinzufügen',
    detail:
      'corosync-qnetd auf dem Witness und corosync-qdevice auf jedem Server installieren, dann das Setup einmal von einem beliebigen Server ausführen. Die QDevice-Anleitung enthält die vollständige Anleitung inkl. SSH, Firewall und Ausfalltests.',
    onWitness: '# auf dem Witness-Host',
    onEveryNode: '# auf jedem Server des Clusters',
    onceOnOneNode: '# einmal, auf einem Server',
    statusComment: '# Qdevice aufgeführt, erwartete Stimmen enthalten seine Stimmen',
    thirdSite:
      'Mit zwei Räumen steht der Witness in einem dritten Raum, von beiden Räumen erreichbar, ohne durch einen von ihnen zu laufen.',
  },
  'cluster.migration-net': {
    title: 'Migrationsnetz festlegen',
    detail: (replication: boolean) =>
      `Rechenzentrum → Optionen → Migrationseinstellungen oder in /etc/pve/datacenter.cfg.${replication ? ' Die Speicher-Replikation nutzt dieses Netz ebenfalls.' : ''}`,
  },

  'cluster.vm-ids': {
    title: 'Nummern für neue VMs festlegen',
    detail: (from, to) =>
      `Proxmox VE schlägt dann für neue VMs und Container Nummern von ${from} bis ${to} vor, damit sie kein anderer Cluster von dir hat. Vorhandene Gäste behalten ihre. In der Oberfläche: Rechenzentrum → Optionen → Nächster freier VMID-Bereich.`,
  },

  // ---------------------------------------------------------------- storage
  'storage.ceph-install': {
    title: 'Ceph auf allen Servern installieren',
    detail:
      'Oder den Assistenten der Weboberfläche verwenden (Knoten → Ceph). Denselben Repository-Typ wie für Proxmox VE verwenden.',
    onEveryNode: '# auf jedem Server',
  },
  'storage.ceph-init': {
    title: 'Ceph initialisieren, Monitore und Manager anlegen',
    detail: (threeMonitors: boolean) =>
      `init einmal ausführen. ${threeMonitors ? 'Drei Monitore (auf drei verschiedenen Servern)' : 'Einen Monitor auf jedem Server'} und mindestens zwei Manager anlegen.`,
    monComment: (hosts: string) => `# auf ${hosts}`,
    mgrComment: '# auf mindestens zwei Servern',
  },
  'storage.ceph-osd': {
    encrypted:
      'Jede OSD ist verschlüsselt; Cephs Monitore halten die Schlüssel. Gehen alle Monitore verloren, sind auch die Daten verloren.',
    title: 'OSDs und den VM-Pool anlegen',
    detailUniform: (osds: number, replicas: number) =>
      `${osds} ${osds === 1 ? 'OSD' : 'OSDs'} pro Server, eines pro Daten-Disk, auf jedem Server dasselbe Layout. Pool size=${replicas}/min_size=2 mit der Failure-Domain "host"; die Placement Groups verwaltet der PG-Autoscaler.`,
    detailMixed: (hosts: string, replicas: number) =>
      `Ein OSD pro Daten-Disk: ${hosts}. Pool size=${replicas}/min_size=2 mit der Failure-Domain "host"; die Placement Groups verwaltet der PG-Autoscaler.`,
    whichComment:
      '# welche Disks: nach Grösse, Modell und Seriennummer; eine freie hat keinen FSTYPE, auch nicht in den Zeilen darunter',
    repeatComment: (osds: number) => `#   für jede der ${disks(osds)} auf jedem Server wiederholen`,
    hostComment: (host: string, osds: number, layout: string) =>
      `#   ${host}: ${disks(osds)} (${layout})`,
    healthComment: '# HEALTH_OK erwartet',
    dfComment: '# Brutto- und nutzbare Kapazität prüfen',
  },
  'storage.local': {
    everyNode: '# auf jedem Server: active',
    once: '# einmal',
    titleOwn: (id) => `${id} auf jedem Server anlegen`,
    detailOwn: {
      'lvm-thin':
        'Die VMs liegen auf eigenen Disks. Volume Group und Thin-Pool auf jedem Server mit denselben Namen anlegen (oder Knoten → Disks → LVM-Thin), dann den Speicher einmal für den ganzen Cluster hinzufügen (Rechenzentrum → Storage).',
      dir: 'Die VMs liegen auf eigenen Disks. Das Verzeichnis auf jedem Server mit demselben Namen anlegen (oder Knoten → Disks → Directory), dann den Speicher einmal für den ganzen Cluster hinzufügen (Rechenzentrum → Storage).',
    },
    titleSystem: (id) => `${id} auf jedem Server prüfen`,
    detailSystem: {
      'lvm-thin':
        'Der Installer hat diesen LVM-Thin-Pool auf der Boot-Disk angelegt (mit ext4 oder xfs). Er muss auf jedem Server aktiv sein.',
      dir: 'Das Verzeichnis /var/lib/vz auf der Boot-Disk gibt es von Anfang an; Disks von VMs und Containern darauf erlauben.',
    },
  },
  'storage.zfs-pools': {
    titleSystem: 'Den ZFS-Pool auf jedem Server prüfen',
    detailSystem:
      'Die VMs liegen auf dem Pool, den der Installer auf den gespiegelten Boot-Disks angelegt hat. Er muss auf jedem Server ONLINE sein.',
    detailOwn: (disks: string, cluster: boolean) =>
      `${disks}. Den Pool auf jedem Server unter demselben Namen anlegen${cluster ? ', das braucht die Replikation' : ''}, dann den Speicher einmal für den ganzen Cluster hinzufügen.`,
    everyNode: '# auf jedem Server',
    otherNodes: '# auf den anderen Servern',
    once: '# einmal',
    title: 'Identische ZFS-Pools auf jedem Server anlegen',
    detail: (cluster: boolean) =>
      `Knoten → Disks → ZFS → Erstellen (Mirror oder RAIDZ nach Bedarf). Pool- und Speichername müssen auf allen Servern identisch sein${cluster ? ', damit die Replikation funktioniert' : ''}; den Speicher einmal auf Rechenzentrumsebene hinzufügen.`,
  },
  'storage.zfs-ram': {
    title: 'Den RAM für ZFS begrenzen',
    detail:
      'Auf jedem Server. Ohne Grenze nimmt ZFS die Hälfte des RAM oder mehr für seinen Cache, und den Gästen fehlt er. Der Installer setzt erst seit Proxmox VE 8.1 eine. Die Befehle setzen 10 % des RAM, höchstens 16 GiB, womit dieser Plan rechnet; eine vorhandene Grenze bleibt.',
    ssd: 'Der Pool liegt auf SSDs: Er braucht kein L2ARC und kein Special Device.',
    hdd: 'Der Pool liegt auf Festplatten: Vor einer SSD für L2ARC, SLOG oder Metadaten prüfen, ob sie zur Last passt.',
    look: '# zeigt eine bereits gesetzte Grenze',
    set: '# nur wenn es keine gibt:',
    min: '# bei so viel RAM läge das Standard-Minimum über der Grenze',
    boot: '# gilt auch ab dem nächsten Start',
  },
  'storage.ssd-care': {
    title: 'Die Consumer-SSDs schonen',
    detail:
      'TRIM sagt der SSD, welcher Platz frei ist, so muss sie weniger Daten umschichten. Das geplante TRIM von Debian lässt viele SATA-SSDs aus; der erste Befehl nimmt den ganzen Pool auf. Mindestens 20 % des Pools frei lassen, keinen Swap auf ZFS legen und `sync` auf dem Standard lassen: Mit `sync=disabled` fehlen nach einem Absturz die letzten Sekunden an Daten.',
    everyNode: '# auf jedem Server',
    trimNow: '# einmal jetzt; bremst die Disks eine Weile',
    relatime: '# relatime on (oder atime off): Lesen löst nicht jedes Mal ein Schreiben aus',
  },
  'storage.zfs-replication': {
    title: 'Replikationsjobs anlegen',
    detail:
      'Jeden Gast auf jeden Server replizieren, auf den HA ihn verschieben kann. Den Zeitplan nach dem akzeptablen Datenverlust-Fenster wählen (minimal jede Minute).',
    rooms: (a, hostsA, b, hostsB) =>
      `Die Kopie muss im anderen Raum liegen: Gäste auf ${hostsA} (Raum ${a}) gehen auf einen Server in Raum ${b}, Gäste auf ${hostsB} auf einen in Raum ${a}. Eine Kopie nebenan geht mit dem Raum verloren.`,
    onRoom: (hosts) => `# Gast 100 oder 101 steht für einen Gast auf ${hosts}`,
    wear: 'Jeder Lauf schreibt auch auf dem Ziel: Auf Consumer-SSDs nicht öfter als nötig replizieren.',
  },
  'storage.iscsi': {
    title: 'iSCSI-Targets verbinden',
    detail: 'Auf jedem Server über jeden Speicherpfad am Target anmelden.',
    twoNetworks:
      'Eingetragen wird ein Portal; das andere im zweiten Netz nennt das SAN den Servern selbst. Hat ein Server danach nur eine Sitzung, nennt das SAN es nicht: Trag das zweite Portal genauso ein.',
  },
  'storage.fc': {
    title: 'FC-Fabric zonen und die LUNs bereitstellen',
    detail:
      'Die HBA-WWPNs jedes Servers auf beiden Fabrics zum Array zonen und die LUNs allen Servern zuordnen.',
    wwpnComment: '# WWPNs für das Zoning',
  },
  'storage.sas': {
    title: 'SAS-Pfade verkabeln und die LUNs bereitstellen',
    detail:
      'Die HBA-Ports jedes Servers mit beiden Array-Controllern verkabeln, ein Port pro Controller, und die LUNs jedem Server über seine SAS-Adresse zuordnen. Jede LUN erscheint dann einmal pro Pfad.',
    addressComment: '# SAS-Adressen für die LUN-Zuordnung',
  },
  'storage.nvme-host': {
    title: 'nvme-cli installieren und dem Array die Host-NQN geben',
    detail:
      'Auf jedem Server. Das Paket legt die Host-NQN an; die NQN jedes Servers auf dem Array dem Subsystem zuordnen, damit alle Server denselben Namespace sehen.',
    nqnComment: '# Host-NQN für die Host-Zuordnung auf dem Array',
  },
  'storage.nvme-roce': {
    title: 'Das Speichernetz für RoCE verlustfrei machen',
    detail:
      'Auf den Switches: PFC (Priority Flow Control) und ECN für die Verkehrsklasse des Speicher-VLANs, an jedem Port des Speicher-Links, auf beiden Switches gleich. Auf jedem Server: Die Speicher-NICs müssen als RDMA-Geräte erscheinen, und das Modul nvme-rdma lädt beim Start.',
    rdmaComment: '# ein RDMA-Gerät pro Speicher-Port',
  },
  'storage.nvme-fc': {
    title: 'Die FC-Fabric für NVMe/FC zonen',
    detail:
      'Die HBA-WWPNs jedes Servers auf beiden Fabrics zu den NVMe/FC-Ports des Arrays zonen und sicherstellen, dass der HBA-Treiber FC-NVMe aktiviert hat (bei manchen HBAs eine Treiberoption). Dann den Namespace der Host-NQN jedes Servers zuordnen.',
  },
  'storage.nvme-connect': {
    title: (transport) => `Die NVMe/${transport}-Pfade verbinden, auch nach einem Neustart`,
    detail: (paths) =>
      `Auf jedem Server: ein Discovery-Eintrag pro Pfad (${paths}), mit der Portal-Adresse, die das Array für diesen Pfad nennt. nvme-cli liest sie beim Start (nvmf-autoconnect).`,
    titleFc: 'Die NVMe/FC-Pfade verbinden, auch nach einem Neustart',
    detailFc:
      'Auf jedem Server: Einmal gezont und zugeordnet, verbindet sich NVMe/FC von selbst, auch beim Start, über den Dienst nvmefc-boot-connections.',
    connectComment: '# verbindet jeden Pfad aus discovery.conf',
    listComment: '# der Namespace, einmal pro Server',
  },
  'storage.nvme-multipath': {
    title: 'Natives NVMe-Multipath prüfen',
    detail:
      'NVMe hat sein eigenes Multipath im Kernel: ein Gerät pro Namespace, jeder Pfad darunter. multipath-tools nicht für NVMe einrichten; läuft es für anderen Speicher, es von den NVMe-Geräten fernhalten (blacklist devnode "^nvme").',
    nativeComment: '# Y = natives NVMe-Multipath',
    pathsComment: (paths) => `# ${paths} Pfade pro Namespace, alle „live“`,
  },
  'storage.nvme-lvm': {
    title: 'Gemeinsames LVM auf dem Namespace anlegen',
    detail:
      'Nur auf EINEM Server, dann den Speicher als gemeinsam hinzufügen. Den stabilen Namen des Namespace (EUI) verwenden, da sich die Nummern /dev/nvmeXnY zwischen den Servern unterscheiden. Thick-LVM – nicht LVM-thin.',
    euiComment: '# der stabile Name des Namespace',
  },
  'storage.metro-arrays': {
    title: (feature) => `Die Arrays mit ${feature} koppeln`,
    other: 'der Metro-Spiegelung',
    sites: (siteA, siteB, a, b) =>
      `Jeder Server bevorzugt das Array in seinem eigenen Raum: ${a} das Array in Raum ${siteA}, ${b} das in Raum ${siteB} (die Standort- bzw. Pfadpräferenz des Hosts auf dem Array).`,
    witness: 'den Witness',
    detail: (witness) =>
      `Auf den Arrays, bevor sich ein Host verbindet: die Spiegelverbindung zwischen ihnen einrichten, die gespiegelte LUN bzw. den Namespace auf beiden anlegen und jedem Server von beiden Arrays mit derselben Identität bereitstellen. ${witness ? `${witness.charAt(0).toUpperCase()}${witness.slice(1)} in einem dritten Raum betreiben, von beiden Arrays erreichbar und nicht über eines von ihnen.` : 'Es ist kein Witness geplant: vorab festlegen, welches Array anhält, wenn die Spiegelverbindung ausfällt.'} Dann festlegen, welches Array jeder Host bevorzugt.`,
  },
  'storage.metro-alua': {
    title: 'Die vom Array als beste markierten Pfade bevorzugen (ALUA)',
    detail:
      'Auf jedem Server. Pfadgruppen nach ALUA-Priorität: I/O läuft über die Pfade des bevorzugten Arrays, die Pfade des anderen warten in einer zweiten Gruppe und übernehmen zurück, sobald das bevorzugte Array wieder da ist. `overrides` geht den eingebauten Einstellungen für das Array vor.',
    groupsComment: '# zwei Gruppen pro LUN: „active“ (bevorzugtes Array), „enabled“ (das andere)',
  },
  'storage.metro-ana': {
    title: 'Die bevorzugten Pfade prüfen (ANA)',
    detail:
      'Auf jedem Server. NVMe übernimmt die Bevorzugung von den Arrays (ANA): Pfade zum bevorzugten Array sind „optimized“, die anderen „non-optimized“, und natives Multipath nutzt die optimierten.',
    anaComment: '# Pfade zu beiden Arrays: „optimized“ zum bevorzugten',
    policyComment: '# numa oder round-robin: beide bleiben bei optimierten Pfaden',
  },
  'storage.multipath': {
    title: 'Multipath konfigurieren',
    detail: (paths: number) =>
      `multipath-tools installieren, die WWIDs der LUNs hinzufügen und ${paths} aktive Pfade pro LUN prüfen.`,
    detailOneNetwork:
      'multipath-tools installieren und die WWIDs der LUNs hinzufügen. Beide Pfade gehen über ein Netz, mit einer Adresse auf jeder Seite erscheint also nur ein Pfad. Für zwei gib zuerst jedem Pfad ein eigenes Netz (Netzwerk).',
    detailMetro: (paths: number) =>
      `multipath-tools installieren, die WWIDs der LUNs hinzufügen und ${paths * 2} Pfade pro LUN prüfen: ${paths} zu jedem Array.`,
    wwidComment: '# WWID',
  },
  'storage.shared-lvm': {
    title: 'Shared LVM auf dem Multipath-Device anlegen',
    detail:
      'Nur auf EINEM Server, dann den Speicher als shared hinzufügen. Thick LVM — kein LVM-thin.',
  },
  'storage.nas': {
    title: (protocol: string) => `${protocol}-Speicher hinzufügen`,
    detail:
      'Einmal auf Rechenzentrumsebene hinzufügen; er wird automatisch auf jedem Server eingebunden.',
  },
  'storage.extra': {
    nasPath:
      '# --export: der Pfad, wie ihn das NAS zeigt; dieser ist nur ein Vorschlag. Leg die Freigabe zuerst dort an, für die Adressen der Server',
    nasTitle: (id, protocol) => `${id} hinzufügen, die ${protocol}-Freigabe`,
    nasDetail: (holds) =>
      `Darauf liegen ${holds}. Einmal für den ganzen Cluster hinzufügen (Rechenzentrum → Storage); jeder Server bindet sie automatisch ein.`,
    sanTitle: (id, protocol) => `${id} hinzufügen, das SAN über ${protocol}`,
    sanDetail: (holds, paths) =>
      `Darauf liegen ${holds}. Seine LUN jedem Server zuweisen, mit ${paths} ${paths === 1 ? 'Pfad' : 'Pfaden'} je Server, und die WWID auf jedem Server in Multipath eintragen. Dann auf NUR einem Server die Volume Group anlegen und als gemeinsamen Speicher hinzufügen (Thick-LVM, nicht LVM-Thin).`,
    sanDetailNvme: (holds, paths) =>
      `Darauf liegen ${holds}. Die Host-NQN jedes Servers auf dem Array eintragen und auf jedem Server seine ${paths} ${paths === 1 ? 'Pfad' : 'Pfade'} verbinden; natives NVMe-Multipath fasst sie zusammen. Dann auf NUR einem Server die Volume Group anlegen und als gemeinsamen Speicher hinzufügen (Thick-LVM).`,
    zfsTitle: (id) => `${id} anlegen, ein ZFS-Pool auf jedem Server`,
    zfsDetail: (holds) =>
      `Darauf liegen ${holds}. Den Pool auf jedem Server mit demselben Namen anlegen (oder Knoten → Disks → ZFS), dann den Speicher einmal für den ganzen Cluster hinzufügen (Rechenzentrum → Storage). Er ist lokal: HA kann Gäste darauf nicht auf einem anderen Server neu starten.`,
    dirTitle: (id) => `${id} anlegen, ein Verzeichnis auf jedem Server`,
    dirDetail: (holds) =>
      `Darauf liegen ${holds}. Das Verzeichnis auf jedem Server mit demselben Namen anlegen (oder Knoten → Disks → Directory), dann den Speicher einmal für den ganzen Cluster hinzufügen (Rechenzentrum → Storage). Er ist lokal: HA kann Gäste darauf nicht auf einem anderen Server neu starten.`,
    lvmTitle: (id) => `${id} anlegen, ein LVM-Thin-Pool auf jedem Server`,
    lvmDetail: (holds) =>
      `Darauf liegen ${holds}. Volume Group und Thin-Pool auf jedem Server mit denselben Namen anlegen (oder Knoten → Disks → LVM-Thin), dann den Speicher einmal für den ganzen Cluster hinzufügen (Rechenzentrum → Storage). Er ist lokal: HA kann Gäste darauf nicht auf einem anderen Server neu starten.`,
    systemTitle: (id) => `${id} auf den Boot-Disks nutzen`,
    systemDetail: (holds) =>
      `Der Installer hat ihn auf den Boot-Disks jedes Servers angelegt. Darauf liegen ${holds}. Er ist lokal: HA kann Gäste darauf nicht auf einem anderen Server neu starten.`,
    everyNode: '# auf jedem Server',
    onNodes: (hosts) => `auf ${hosts}`,
    oneNode: '# auf NUR einem Server',
    once: '# einmal, für den ganzen Cluster',
    metaComment: '# lässt Platz für die Metadaten des Pools',
  },

  // ---------------------------------------------------------------- ha
  'ha.policy': {
    title: 'HA-Shutdown-Policy festlegen',
    detail:
      'Mit "migrate" werden HA-Gäste live migriert, wenn ein Server zur Wartung heruntergefahren oder neu gestartet wird.',
  },
  'ha.resources': {
    titleRules: 'HA-Ressourcen und Knoten-Affinitätsregeln hinzufügen',
    titleGroups: 'HA-Gruppen und Ressourcen hinzufügen',
    detailRules:
      'Proxmox VE 9 ersetzt HA-Gruppen durch HA-Regeln: Knoten-/Ressourcen-Affinität unter Rechenzentrum → HA → Affinitätsregeln festlegen, dann Gäste als HA-Ressourcen hinzufügen. Bei VMs, die hier mit eingeschalteter HA entstehen, ist die Ressource schon dabei.',
    detailGroups:
      'HA-Gruppen für Serverpräferenzen anlegen, dann Gäste als HA-Ressourcen hinzufügen.',
  },

  // ---------------------------------------------------------------- backup
  'backup.pbs-install': {
    placement: { vm: 'VM', remote: 'Remote-Standort', dedicated: 'dedizierter Host' },
    title: (placement: string) => `Proxmox Backup Server installieren (${placement})`,
    detail:
      'Vom PBS-ISO installieren, die Repositories wie bei PVE einrichten und einen Datastore auf schnellem, möglichst SSD-basiertem Speicher anlegen.',
    detailScript: (store) =>
      `Vom PBS-ISO installieren. Dann in der Weboberfläche (Administration → Storage / Disks, Verzeichnis oder ZFS) die Daten-Disks mit dem Namen ${store} einrichten, auf schnellem, möglichst SSD-basiertem Speicher. Den Rest erledigt das Skript für den Backup-Server. Eine Disk, auf der noch alte Backups sind, nur unter \`/mnt/datastore/${store}\` einhängen und nicht neu einrichten: Das würde sie löschen.`,
    size: (disk, stored, data, rate) =>
      `Den Datastore für etwa ${disk} auslegen: Die aufbewahrten Backups belegen bis zu ${stored} für ${data} Daten bei ${rate} % Änderung pro Tag, und 20 % bleiben für die Garbage Collection frei (obere Schätzung: ein Backup pro Tag, ohne Kompression gerechnet).`,
    sizeUnknown:
      'Die zu sichernden Daten in der Planung (Schritt Backup) eintragen, um eine Schätzung der Datastore-Grösse zu erhalten.',
  },
  'backup.pbs-connect': {
    title: 'PBS zum Cluster hinzufügen',
    detail:
      'Der Cluster sichert mit einem API-Token, das nur Backups in diesen Datastore schreiben darf, nie mit root.',
    onPbs: '# auf dem Proxmox Backup Server',
    spaceComment: '# der Teil des Datastores für diesen Cluster',
    secretComment: '# zeigt das Secret einmal: im Tresor ablegen',
    onPve: '# auf dem ersten Server',
    passwordComment: '# fragt nach dem Token-Secret',
  },
  'backup.encryption': {
    title: 'Backups verschlüsseln und den Schlüssel ausserhalb des Clusters aufbewahren',
    detail:
      'Die Backups werden auf den Servern verschlüsselt, bevor sie sie verlassen; weder der PBS noch die Offsite-Kopie kann sie lesen. Ohne Schlüssel lässt sich nichts wiederherstellen: den Papierschlüssel ausdrucken und mit einer Kopie der Schlüsseldatei im Tresor ablegen, getrennt vom Cluster. Ging der Cluster verloren und wird neu eingerichtet, den alten Schlüssel nehmen statt eines neuen: `pvesm set pbs1 --encryption-key <Datei>`.',
    autogenComment: '# vor dem ersten Backup',
    paperComment: '# ausdrucken und ablegen',
  },
  'backup.job': {
    title: 'Backup-Job anlegen',
    detail: (schedule) =>
      `Alle Gäste, im Snapshot-Modus (ohne Unterbruch), um ${schedule}. Neue Gäste sind automatisch dabei. Die Aufbewahrung hält der Prune-Job auf dem PBS.`,
    detailJobs: (n) =>
      `${n === 1 ? 'Ein Job' : `${n} Jobs`} wie im Plan, im Snapshot-Modus (ohne Unterbruch). Ein Job mit einer Liste von Gästen lässt neue aus, bis sie eingetragen sind.`,
    detailStorage:
      'Backups auf einen Speicher sind volle Kopien. Dort löscht der Job selbst die alten.',
    listComment: '# der Job und sein nächster Lauf',
  },
  'backup.pbs-maintenance': {
    title: 'Prune, Garbage Collection und Verify auf dem PBS',
    detail: (encrypt) =>
      `Der Prune-Job hält die geplante Aufbewahrung, die Garbage Collection gibt Chunks frei, die kein Backup mehr braucht, und der Verify-Job liest jedes neue Backup einmal pro Woche, um Bit Rot zu finden${encrypt ? ' (er prüft die verschlüsselten Chunks ohne Schlüssel)' : ''}.`,
    onPbs: '# auf dem Proxmox Backup Server',
  },
  'backup.offsite': {
    title: 'Offsite-Kopie einrichten',
    detailPbs: (encrypt) =>
      `Der Offsite-PBS holt die Backups jede Nacht mit einem Nur-Lese-Token und hält dieselbe Aufbewahrung${encrypt ? '. Die Backups bleiben dort verschlüsselt: Der Offsite-Standort sieht die Daten nie' : ''}.`,
    detailStorage:
      'Lass das NAS seine Backups auf ein zweites Gerät am anderen Ort kopieren (Replikation oder dorthin gesendete Snapshots), und prüf, dass sie dort ankommen.',
    detailVeeam: 'Einen Veeam-Backup-Copy-Job zum Offsite-Repository anlegen.',
    detailOther:
      'Die Backup-Lösung eine zweite Kopie am anderen Standort halten lassen und prüfen, dass sie dort ankommt.',
    onPrimary: '# auf dem primären PBS: ein Nur-Lese-Token für die Offsite-Kopie',
    secretComment: '# zeigt das Secret einmal: im Tresor ablegen',
    onOffsite: '# auf dem Offsite-PBS',
    remoteComment: (ip) =>
      `# Konfiguration → Remotes → Hinzufügen: Name primary, ${ip}, Auth-ID sync@pbs!offsite, das Token-Secret, der Fingerprint`,
  },
  'backup.other': {
    title: (name) => `Die Backups mit ${name || 'deiner Backup-Lösung'} einrichten`,
    detail:
      'StrataProx richtet dieses Produkt nicht ein. Seine Anleitung sagt, wie es an die Gäste kommt: über eine eigene Anbindung an Proxmox VE, mit einem Agenten in jedem Gast oder indem es die Dateien abholt, die ein Backup-Job von Proxmox VE auf einen Storage schreibt. Jeden Gast in einen Job aufnehmen, sobald es welche gibt, und dem Produkt auf den Servern nicht mehr Rechte geben, als es braucht.',
  },
  'backup.veeam': {
    title: 'Veeam Backup & Replication anbinden',
    detail:
      'Das Proxmox-VE-Plug-in auf dem Veeam-Server installieren (B&R 12.2+), den Cluster hinzufügen, auf jedem Server eine Worker-VM bereitstellen und Backup-Jobs anlegen.',
  },

  // ---------------------------------------------------------------- features
  'features.iommu': {
    title: 'IOMMU und vfio für PCIe-Passthrough aktivieren',
    detail:
      'Ab Kernel 6.8 ist Intel-IOMMU standardmässig aktiv; ältere Systeme brauchen intel_iommu=on. Prüfen, dass die GPU in einer eigenen IOMMU-Gruppe liegt, dann ein PCI-Resource-Mapping anlegen (Rechenzentrum → Ressourcen-Mappings), damit die Zuordnung HA und Migration berücksichtigt.',
    only: (hosts) => `Nur auf ${hosts}: den Servern mit einer Karte dafür.`,
  },
  'features.nested': {
    title: 'Nested Virtualization aktivieren',
    detail:
      'Meist bereits aktiv. Gästen mit verschachteltem Hypervisor den CPU-Typ "host" zuweisen.',
    checkComment: '# bzw. kvm_amd — Y/1 erwartet',
  },
  'features.lldp': {
    title: 'Server und Switches sagen lassen, wer sie sind',
    detail:
      'lldpd nennt dem Switch an jedem Port den Namen des Servers und erfährt den des Switches. Damit sieht der Vergleich von Servern und Planung, ob die Kabel wie geplant stecken. LLDP muss auch an den Switches an sein. Manche Intel-Karten (X710 und ähnliche) behalten die Antworten für sich: ethtool --set-priv-flags <PORT> disable-fw-lldp on.',
    checkComment: '# der Switch an jedem Port, nach einer halben Minute',
  },
  'features.sdn': {
    title: 'SDN-Zonen und VNets anlegen',
    detail: (zone: string, zoneId: string, vnets: number) =>
      `Die ${zone}-Zone „${zoneId}“ und ${vnets === 1 ? 'ihr VNet' : `ihre ${vnets} VNets`} anlegen (vollständige Befehle unten oder in der Weboberfläche unter Rechenzentrum → SDN), dann Anwenden. Gäste an die VNets anbinden statt an die Bridge mit VLAN-Tag.`,
  },

  // ---------------------------------------------------------------- validate
  'validate.failover': {
    expect: 'Erwartet:',
    nothing: 'Nichts ändert sich, alles läuft weiter.',
    on: (host) => `# auf ${host}`,
    onConsole: (host) =>
      `# auf ${host}, am Bildschirm oder über die Fernwartung (Management ist ausgefallen)`,
    switch: {
      title: (letter) => `Failover-Test: Switch ${letter} fällt aus`,
      action: (letter) =>
        `In einem Wartungsfenster Switch ${letter} ausschalten (oder alle seine Server-Kabel ziehen).`,
      recover: (letter, rings) =>
        `Switch ${letter} wieder einschalten und prüfen, dass jeder Bond wieder auf allen Ports läuft${rings ? ' und beide Corosync-Links verbunden sind' : ''}.`,
    },
    server: {
      title: (host) => `Failover-Test: ${host} fällt aus`,
      action: (host, bmc) =>
        `${bmc ? `${host} über sein BMC hart ausschalten` : `Den Netzschalter von ${host} gedrückt halten, bis er aus ist`} (kein sauberes Herunterfahren), und von einem anderen Server aus beobachten.`,
      recover: (host, ceph) =>
        `${host} wieder einschalten; er muss dem Cluster wieder beitreten${ceph ? ' und `ceph -s` muss wieder HEALTH_OK zeigen' : ''}. Notieren, wie lange HA gebraucht hat.`,
    },
    osd: {
      title: (host) => `Failover-Test: Ein OSD auf ${host} fällt aus`,
      action: (host) =>
        `Auf ${host} ein OSD aus \`ceph osd tree\` wählen, stoppen und als out markieren, als wäre seine Disk ausgefallen.`,
      recover:
        'Danach `ceph osd in <ID>` und `systemctl start ceph-osd@<ID>`, dann auf HEALTH_OK warten.',
    },
    zfsDisk: {
      title: (host) => `Failover-Test: Eine VM-Disk (ZFS) auf ${host} fällt aus`,
      action: (host) =>
        `Auf ${host} eine Disk des ZFS-Pools der VMs offline nehmen (oder ziehen, wenn sie Hot-Swap ist).`,
      recover: (pool) =>
        `Danach \`zpool online ${pool} <DISK>\` und warten, bis das Resilvering fertig ist.`,
    },
    bootDisk: {
      title: (host) => `Failover-Test: Eine Boot-Disk auf ${host} fällt aus`,
      action: (host) =>
        `Auf ${host} eine Disk des Boot-Mirrors offline nehmen (oder ziehen, wenn sie Hot-Swap ist).`,
      actionRaid: (host) =>
        `Auf ${host} eine Disk des Boot-RAIDs ziehen (Hot-Swap) und den Status des Controllers im BMC beobachten.`,
      recover: 'Danach `zpool online rpool <DISK>` und warten, bis das Resilvering fertig ist.',
      recoverRaid:
        'Die Disk wieder einsetzen und warten, bis der Controller den Mirror neu aufgebaut hat.',
    },
    peer: {
      title: (a, b) => `Ausfalltest: Ein Kabel zwischen Switch ${a} und ${b} fällt aus`,
      action: (a, b) =>
        `In einem Wartungsfenster ein Kabel zwischen Switch ${a} und ${b} ziehen. Kein Server meldet es, darum selbst schauen, was noch antwortet.`,
      recover: 'Wieder einstecken und an beiden Switches schauen, ob die Verbindung wieder steht.',
    },
    controller: {
      title: (id) => `Ausfalltest: Ein Controller von ${id} fällt aus`,
      action:
        'In einem Wartungsfenster den aktiven Controller in der Weboberfläche des Speichers übergeben lassen, oder seine Kabel ziehen. Dabei soll eine VM darauf schreiben.',
      recover: 'In der Weboberfläche zurückgeben; beide Controller müssen gesund sein.',
    },
    bond: {
      title: (link, host) => `Failover-Test: Ein ${link}-Kabel an ${host} fällt aus`,
      action: (link, host) =>
        `Ein Kabel von ${link} an ${host} ziehen, während ein Gast darauf oder der Server selbst weiter nach aussen pingt.`,
      recover: (link) =>
        `Wieder einstecken; beide Ports von ${link} müssen wieder \`MII Status: up\` zeigen.`,
    },
    room: {
      title: (room) => `Failover-Test: ${room} fällt aus`,
      action: (room, sw, storage) =>
        `In einem Wartungsfenster alles in ${room} auf einmal ausschalten: die Server hart über ihr BMC${sw && storage ? ', den Switch und den Speicher dort' : sw ? ' und den Switch dort' : storage ? ' und den Speicher dort' : ''}. Vom anderen Raum aus zusehen.`,
      recover: (room, ceph) =>
        `${room} wieder einschalten, zuerst den Switch, dann die Server; alle müssen in den Cluster zurückkommen${ceph ? ' und `ceph -s` muss wieder HEALTH_OK melden' : ''}.`,
    },
    path: {
      title: (host) => `Failover-Test: ein Pfad von ${host} zum SAN fällt aus`,
      action: (link, host) =>
        `Das Kabel von ${link} an ${host} ziehen, während eine VM auf dem SAN schreibt, zum Beispiel eine grosse Datei kopiert.`,
      expect:
        'Die VM hält höchstens einige Sekunden an und läuft weiter; `multipath -ll` zeigt einen Pfad als failed und einen als active.',
      recover: (link) =>
        `${link} wieder einstecken; nach etwa einer Minute müssen beide Pfade wieder active sein.`,
    },
    firewall: {
      title: 'Failover-Test: Eine Firewall fällt aus',
      action:
        'Die aktive Firewall ausschalten, während ein Gast weiter eine Adresse im Internet pingt.',
      recover: 'Wieder einschalten und warten, bis beide denselben Stand zeigen.',
    },
    mesh: {
      title: (a, b) => `Failover-Test: Das Mesh-Kabel ${a}–${b} fällt aus`,
      action: (a, b, port) => `Das Mesh-Kabel zwischen ${a} und ${b} ziehen (${port} an ${a}).`,
      recover: 'Wieder einstecken; die direkte Route muss in Sekunden zurück sein.',
    },
  },
  'monitoring.metrics': {
    title: 'Messwerte an den Monitoring-Server senden',
    detail: (influx, pbs) =>
      `Proxmox VE meldet dann CPU, RAM, Speicher und Netzwerk jedes Servers und Gastes von selbst; ein Werkzeug wie Grafana zeichnet den Verlauf. ${influx ? 'Zuerst in InfluxDB die Organisation, den Bucket und ein Token anlegen, das nur dort schreiben darf. Ohne vertrauenswürdiges Zertifikat auf jenem Server sendet Proxmox VE nichts: `--influxdbproto http` nur in einem Netz verwenden, dem man vertraut.' : 'Graphite kennt keine Anmeldung: Nur die Proxmox-Server sollen seinen Port erreichen.'}${pbs ? ' Der Proxmox Backup Server hat dieselbe Einstellung nochmals für sich (Configuration → Metric Server).' : ''}`,
    checkComment: '# zeigt den Eintrag; die ersten Werte kommen innert einer Minute',
  },
  'monitoring.agent': {
    title: 'Dem Monitoring-System Lesezugriff geben',
    detail: (server) =>
      `Systeme wie Zabbix, Checkmk oder PRTG fragen die Proxmox-API ab. Sie erhalten einen eigenen Benutzer, der alles sieht, aber nichts ändern kann. Das Token wird einmal angezeigt: im Monitoring-System eintragen und im Passwort-Tresor ablegen. ${server ? `Die Firewall lässt ${server} an die API.` : 'Für das Monitoring-System ist keine Adresse eingetragen, deshalb sperrt die Firewall es aus: in der Planung eintragen oder zu den Admin-Quellen hinzufügen.'}`,
    roleComment: '# nur lesen',
    tokenComment: '# zeigt das Token einmal',
  },
  'monitoring.manager-install': {
    title: (vm) =>
      vm
        ? 'Proxmox Datacenter Manager in einer VM installieren'
        : 'Proxmox Datacenter Manager installieren',
    detail: (vm, address) =>
      `Installiere ihn von seinem ISO (proxmox.com/downloads) mit 2 Kernen, 4 GB RAM und ab 40 GB Disk, ${address ? `mit der Adresse ${address}` : 'mit einer Adresse im Management-Netz'}. ${vm ? 'Nimm die VM ins Backup auf. Steht dieser Cluster still, fehlt auch die Übersicht der anderen, sie laufen aber weiter.' : 'Nimm zwei gespiegelte Disks.'} Er braucht keine eigene Lizenz. Die Weboberfläche ist auf Port 8443.`,
  },
  'monitoring.manager-connect': {
    title: 'Den Cluster in den Datacenter Manager aufnehmen',
    detail: (address, pbs) =>
      `Öffne ihn unter ${address ? `https://${address}:8443` : 'seiner Adresse auf Port 8443'} und füge diesen Cluster unter Remotes als Proxmox VE hinzu, mit der Adresse eines Servers. Vergleiche den angezeigten Fingerprint mit dem aus dem Befehl, bevor du ihn annimmst. Schau danach, ob alle Server des Clusters aufgeführt sind.${pbs ? ' Füge den Backup-Server ebenso hinzu, als Proxmox Backup Server.' : ''} Er nutzt einen API-Token, der die Server verwalten darf: Gib nur wenigen Zugriff darauf, und nur mit zweitem Faktor. ${address ? `Die Firewall lässt ${address} an die Server.` : 'In der Planung ist keine Adresse eingetragen, darum sperrt ihn die Firewall aus, sobald sie an ist.'}`,
    onServer: '# auf dem Server, den du einträgst',
    onPbs: '# auf dem Backup-Server',
  },
  'monitoring.watch': {
    title: 'Einrichten, was überwacht wird',
    detail:
      'Messwerte allein nützen niemandem: für jede Zeile einen Alarm einrichten und einen davon zum Test auslösen. Die Benachrichtigungen von Proxmox VE melden fehlgeschlagene Jobs; hier geht es um das, was sich langsam füllt oder abnutzt.',
    listing: 'Was überwacht wird',
    lines: {
      reach: 'Server antwortet nicht: sofort',
      quorum: 'Cluster ohne Quorum oder ein Corosync-Link unterbrochen: sofort',
      space: (percent) => `Speicher über ${percent} % voll: mehr Platz planen`,
      ram: (ha) =>
        ha
          ? 'RAM: Die Gäste passen nach einem Ausfall nicht mehr auf die übrigen Server'
          : 'RAM eines Servers über 90 %',
      disks: 'SMART-Fehler oder SSD-Abnutzung über 80 %',
      ceph: 'Ceph länger als 15 Minuten nicht HEALTH_OK',
      backup: 'letztes gutes Backup eines Gastes älter als 2 Tage',
      ups: 'USV läuft auf Batterie, oder ihre Batterie muss ersetzt werden',
      certificate: 'Zertifikat läuft in weniger als 14 Tagen ab',
    },
  },
  'power.ups': {
    title: 'Bei Stromausfall rechtzeitig herunterfahren',
    detail: (usb) =>
      `${usb ? 'Ein Server hört über USB von der USV und sagt es den anderen über das Netzwerk.' : 'Jeder Server fragt die Netzwerkkarte der USV selbst ab; diese Karte und der Switch, an dem sie steckt, müssen ebenfalls an der USV hängen.'} Die Network UPS Tools (NUT) starten das Herunterfahren, wenn die Batterie noch 10 Minuten hält. Installieren, dann die Dateien unten ablegen und alles in spitzen Klammern ersetzen, dann starten.`,
    rooms:
      'Solange der andere Raum Strom hat, fahren die Server eines Raums nur sich selbst herunter, und HA verschiebt ihre Gäste vorher dorthin.',
    ha: 'Bei Stromausfall darf HA keine Gäste auf Server verschieben, die ebenfalls gleich stoppen; das stellt das Skript um, und danach wird es zurückgestellt.',
    sharedNote:
      'Der zentrale Speicher muss länger laufen als die Server: nach ihnen herunterfahren, mit den Werkzeugen des Herstellers.',
    lowComment: (minutes) => `mit ${minutes} Minuten Restlaufzeit herunterfahren`,
    each: '# auf jedem Server',
    eachOf: (hosts) => `# auf ${hosts}`,
    filesFirst: '# nachdem die Dateien unten abgelegt sind',
    usbComment: '# die ersten zwei nur auf dem Server mit dem USB-Kabel',
    statusComment: (where) => `# ${where ? `${where}: ` : ''}OL = am Netz, OB = auf Batterie`,
    room: (name) => `Server in Raum ${name}`,
    script: {
      why: (ceph) =>
        ceph
          ? 'Das Skript stoppt zuerst die Gäste und wartet auf die anderen Server, weil die Disks der Gäste Ceph bis zum Schluss brauchen.'
          : 'Ein kleines Skript sagt es dem Cluster, bevor die Server stoppen.',
      head: 'Wird von upsmon aufgerufen, wenn die Batterie fast leer ist.',
      otherRoom:
        'Der andere Raum hat Strom: Nur dieser Server stoppt, HA verschiebt seine Gäste dorthin.',
      freeze: 'HA lässt die Gäste, wo sie sind, bis ihr Server zurück ist.',
      remember: 'Merken, was läuft, um es später wieder zu starten.',
      stop: 'Gäste hier stoppen, dann (höchstens 3 Minuten) auf die der anderen Server warten.',
    },
  },
  'validate.power': {
    title: 'Den Stromausfall testen',
    detail: (cluster, rooms, several) =>
      `In einem Wartungsfenster, bevor die VMs wichtig sind. Zuerst für eine Minute den Netzstecker der USV ziehen: Der Status muss auf OB wechseln, und nichts darf stoppen. ${rooms.length > 0 ? `Danach ${rooms.length > 1 ? 'einen Raum' : rooms[0]} allein herunterfahren, die Stecker dort gezogen: Die Gäste müssen im anderen Raum starten. ${rooms.length > 1 ? '' : 'Nicht den anderen Raum: Ohne ihn stoppt der Cluster. '}Zuletzt` : several ? 'Keinen einzelnen Raum zur Probe herunterfahren: Das übersteht diese Planung nicht. Danach' : 'Danach'} die Stecker aller USVs ziehen, das echte Herunterfahren${cluster ? ' auf allen Servern gleichzeitig' : ''} auslösen und die Zeit messen; sie muss deutlich unter 10 Minuten liegen. Kommt der Strom zurück, bevor die Batterie leer ist, bleiben die Server aus: über ihr BMC einschalten.`,
    runtimeComment: '# so viele Sekunden hält die Batterie bei der jetzigen Last',
    fsdComment: '# auf jedem Server: fährt herunter, als wäre die Batterie leer',
    back: '# sobald der Strom zurück ist und alle Server laufen:',
    cephComment: '# alle OSDs sind up; nur die noout-Warnung bleibt',
    policyComment: '# geplante Neustarts verschieben die Gäste wieder',
    startComment: '# auf jedem Server: startet, was vorher lief',
  },
  'validate.restore': {
    title: 'Wiederherstellung testen',
    detail:
      'Eine VM (und eine Datei per File-Level-Restore) wiederherstellen, um zu belegen, dass die Backups brauchbar sind. Die benötigte Zeit dokumentieren.',
  },
  'validate.document': {
    title: 'Dokumentation exportieren und ablegen',
    detail:
      'Diesen Plan als Markdown/PDF exportieren, akzeptierte Risiken beilegen und Zugangsdaten, Subscription-Keys und Verschlüsselungsschlüssel im Passwort-Tresor ablegen.',
  },

  'security.admins': {
    title: 'Admin-Benutzer anlegen',
    detail: (count, local) =>
      `${count > 0 ? 'Ein persönliches Konto pro Person' : 'Die Planung hat keine Namen von Admins, also meldet sich nur root an. In einem Testlabor genügt das. Sonst die Namen in der Planung eintragen, Schritt Administration, und das Cluster-Skript erneut ausführen. Ein persönliches Konto pro Person'}, in einer Gruppe mit der Rolle Administrator, damit jede Änderung im Task-Log einen Namen hat${local ? '' : ' (die Konten kommen aus dem Verzeichnis, das auch die Passwörter hält)'}. root@pam bleibt für die Konsole und Notfälle: ein langes Passwort im Tresor, nicht für den Alltag.`,
    realmComment: (realm) =>
      `# den Realm ${realm} zuerst einrichten: Rechenzentrum → Berechtigungen → Realms`,
    groupComments: {
      all: 'Proxmox-VE-Administratoren',
      vms: 'Personen, die VMs und Container betreuen',
      look: 'Personen, die nur schauen',
    },
    rights:
      'Wer weniger Rechte hat, ist in einer eigenen Gruppe: „vm-operators“ darf mit VMs und Containern alles, ändert aber nichts an den Servern; „viewers“ schaut nur. Wer schon ein Konto hat, behält seine Rechte.',
    passwdComment: '# fragt nach dem Passwort: es wird nirgends aufgeschrieben',
  },
  'security.2fa': {
    title: 'Zweiten Faktor für jeden Admin und root einrichten',
    detail:
      'Nach der ersten Anmeldung richtet jeder Admin TOTP (eine Authenticator-App) oder WebAuthn (einen Sicherheitsschlüssel) im Benutzermenü → TFA ein, ebenso root@pam. Die Wiederherstellungsschlüssel im Tresor ablegen. WebAuthn braucht einmal den Namen, unter dem die Weboberfläche erreicht wird.',
    webauthnComment: '# nur für WebAuthn',
    listComment: '# jeder Admin und root@pam hat einen Eintrag',
  },

  'security.firewall': {
    title: 'Firewall-Regeln schreiben, ausgeschaltet',
    detail: (sources, byDefault, cluster) =>
      `Die Datei unten enthält ein IP-Set pro Netz und die Ports, die jedes braucht${cluster ? ' (API und SSH zwischen den Servern, Corosync, Migration, Ceph wo geplant)' : ''}. Weboberfläche und SSH bleiben erreichbar von ${sources}${byDefault ? ' (dem Management-Netz; andere Admin-Quellen in der Planung, Schritt Administration)' : ''}. Sie wird mit enable: 0 geschrieben, es ändert sich also noch nichts; eingeschaltet wird sie später, auf der Seite „Betrieb“.`,
    statusComment: '# Status: disabled',
  },
  'security.ssh': {
    title: 'SSH nur mit Schlüsseln erlauben (jeder Server)',
    detail: (cluster) =>
      `Zuerst den SSH-Schlüssel jedes Admins auf die Server bringen und testen; erst dann die Passwörter abschalten, mit einer zweiten offenen Sitzung. root bleibt mit Schlüssel erlaubt${cluster ? ', weil sich die Server so untereinander erreichen (Migration, Replikation, Konsolen); die Schlüssel gelten im ganzen Cluster, ein Server genügt also zum Kopieren' : ''}. Klappt eine Anmeldung nicht, nimmt die Konsole des Servers weiterhin das Passwort. Die Knöpfe von StrataProx, die nach dem root-Passwort fragen, gehen dann nicht mehr: Es zeigt stattdessen die Befehle, die du selbst ausführst. Was über eine Verbindung gelesen wird, läuft weiter.`,
    fromWindows: (key, copy) =>
      `**Unter Windows** gibt es kein \`ssh-copy-id\`. In seiner PowerShell zuerst \`${key}\`, dann \`${copy}\`. Was unten steht, läuft auf einem Server.`,
    copy: '# vom Computer jedes Admins, mit dem eigenen Schlüssel',
    tryKey: '# muss den Hostnamen zeigen, ohne nach dem root-Passwort zu fragen',
    apply: '# auf jedem Server',
    check: '# passwordauthentication no; permitrootlogin without-password oder prohibit-password',
  },
  'security.syslog': {
    title: 'Logs an den Log-Server senden (jeder Server)',
    detail: (server) =>
      `Jeder Server sendet eine Kopie seines Logs über TCP 514 an ${server}, auch Anmeldungen und gestartete Aufgaben, und behält sie in einer Warteschlange, solange der Log-Server fehlt. Der Log-Server muss das annehmen und sollte kein Gast dieses Clusters sein. Die Zeilen sind unverschlüsselt unterwegs: das Management-Netz verwenden.`,
    journal: '# auf jedem Server: das Journal an rsyslog weitergeben',
    forward: '# auf jedem Server',
    test: '# auf jedem Server: die Zeile muss beim Log-Server ankommen',
  },
  'security.certificate': {
    title: 'Vertrauenswürdiges Zertifikat für die Weboberfläche (jeder Server)',
    detailAcme:
      'Let’s Encrypt prüft die Domain über einen DNS-Eintrag, die Server müssen also nicht aus dem Internet erreichbar sein. Konto und DNS-Plugin werden einmal eingerichtet, das Zertifikat wird auf jedem Server bestellt und erneuert sich selbst. Servernamen in Zertifikaten sind öffentlich.',
    detailCustom:
      'Ein Zertifikat für den vollen Namen jedes Servers ausstellen lassen, mit der ganzen Kette in der Datei. Beide Dateien nach /root auf diesem Server kopieren, installieren und den Schlüssel dort löschen. Das Ablaufdatum notieren: Nichts erneuert es.',
    account: '# einmal, auf einem Server; fragt nach Verzeichnis und Bedingungen von Let’s Encrypt',
    plugin: '# einmal; die Datei enthält den API-Zugriff auf das DNS, danach löschen',
    order: '# auf jedem Server',
    upload: '# auf jedem Server',
    check: '# Aussteller und Ablaufdatum',
  },
  'security.pbs': {
    title: 'Die Backups vor dem Cluster schützen',
    detail: (vm, offsite) =>
      `Wer den Cluster übernimmt, darf die Backups nicht löschen können. Das Token des Clusters darf nur schreiben; aufgeräumt wird auf dem Backup-Server. Dem Backup-Server eigene Admin-Konten und Passwörter geben, nicht auf dem Cluster gespeichert, mit zweitem Faktor${offsite ? ', und dem externen Backup-Server nochmals andere' : ''}.${vm ? ' Dieser Backup-Server ist eine VM im Cluster, ein Cluster-Admin kann ihn also samt Inhalt löschen: Davor schützt nur eine Kopie ausserhalb des Clusters.' : ''}`,
    onPbs: '# auf dem Proxmox Backup Server',
    permissions: '# muss Datastore.Backup zeigen, aber weder Datastore.Prune noch Datastore.Modify',
    others: '# niemand sonst mit mehr Rechten als nötig',
  },
  'alerts.target': {
    title: 'Benachrichtigungen einrichten',
    detail: (channels, updates) =>
      `Fehlgeschlagene Backups, vom Cluster zwangsweise neu gestartete Server, fehlgeschlagene Replikationen und Mails an root (etwa eine sterbende Disk) werden ${channels.map((c) => (c === 'smtp' ? 'per Mail' : c === 'gotify' ? 'an Gotify' : 'an den Webhook')).join(' und ')} gemeldet${updates ? ', anstehende Updates einmal am Tag' : ''}. Die Einträge unten ans Ende der Dateien anfügen (oder unter Rechenzentrum → Benachrichtigungen anlegen); Passwörter und Tokens gehören anstelle der Platzhalter in die nur für root lesbare Datei unter priv. Dann eine Testnachricht senden.`,
    notAll:
      'Nicht alle erfahren dasselbe: Die Einträge der Regeln (matcher) sagen, wer was erfährt.',
    targetComment: 'StrataProx: Alarme für das Team',
    errorsComment:
      'fehlgeschlagene Backups, zwangsweise neu gestartete Server, fehlgeschlagene Replikation',
    systemComment: 'Mails an root, etwa eine sterbende Disk oder ein ZFS-Pool mit Fehlern',
    updatesComment: 'anstehende Paket-Updates',
    addComment: '# die Einträge unten ans Ende beider Dateien anfügen',
    webhookName: (name) =>
      `Rechenzentrum → Benachrichtigungen → Hinzufügen → Webhook: Name ${name}, Methode POST,`,
    webhookGui: [
      'die URL des Chat- oder Ticketsystems, Header Content-Type: application/json,',
      'Body z. B. {"text": "{{ title }}: {{ message }}"}; dann die Matcher unten anfügen',
    ],
    ifMissing: '# nur, wenn es das noch nicht gibt',
    testComment: '# sendet eine Testnachricht',
    appendSuffix: '(ans Ende anfügen)',
  },
  'alerts.ceph': {
    title: 'Cephs Zustandswarnungen mailen',
    detail:
      'Die Proxmox-VE-Benachrichtigungen decken Cephs eigenen Zustand nicht ab. Cephs Alerts-Modul mailt eine Warnung, wenn sich der Zustand ändert, geprüft alle 5 Minuten. Das Passwort steht als Platzhalter da: beim Ausführen der Zeile ersetzen.',
    sslComment: '# das Modul kann nur SSL, kein STARTTLS',
    testComment: '# mailt den aktuellen Zustand als Test',
  },

  'operate.router-rules': {
    title: 'Die Netze in der Firewall auseinanderhalten',
    detail:
      'VLANs allein trennen sie nicht: Die Firewall verbindet sie, und nur ihre Regeln entscheiden, was durchkommt. Sperr zuerst den Weg ins Netz der Server, erlaub dann einzeln, was nötig ist, und probier es von einem Gerät in jedem Netz aus.',
    line: (network, servers) =>
      `# ${network}: ins Internet nach Bedarf${servers ? `, nicht zu den Servern (${servers})` : ''}`,
  },
  'operate.root-password': {
    title: 'Jedem Server ein eigenes Root-Passwort geben',
    detail:
      'Die Installation gab allen dasselbe. Setz auf jedem Server ein neues und schreib es dort auf, wo es der Cluster nicht mitnimmt. In der Weboberfläche: der Server → Shell, dann `passwd`.',
  },
  'operate.test-message': {
    title: 'Eine Testnachricht senden und sehen, ob sie ankommt',
    detail:
      'Eingerichtet ist alles, aber erst eine angekommene Nachricht zeigt, dass ein Alarm dich erreichen würde. Unter Rechenzentrum → Benachrichtigungen das Ziel wählen, dann Testen; oder die Zeilen auf einem der Server ausführen. Kommt nach ein paar Minuten nichts, schau in den Spam-Ordner, dann auf die Adresse, den Server und das Passwort dort.',
    ceph: '# dasselbe für die Mails von Ceph',
    cephSsl:
      'Ceph verschickt seine Mails selbst, über Port 465 mit SSL, denn STARTTLS kennt es nicht: Der Mailserver muss auch das annehmen.',
  },
  'operate.windows-activation': {
    title: 'Die Windows-Server aktivieren',
    ways: {
      oem: 'Vom Medium des Herstellers installieren und den Schlüssel auf dem Aufkleber des Servers verwenden, auf dem die VM läuft. Manche dieser Medien prüfen den Hersteller und brechen in einer VM ab: Proxmox VE kann der VM den Hersteller des echten Servers zeigen (VM → Options → SMBIOS settings). Das ist nur auf dem Server richtig, mit dem die Lizenz kam.',
      mak: 'Jede VM aktiviert sich einmal bei Microsoft, über das Internet oder per Telefon. Der Schlüssel hat eine begrenzte Anzahl Aktivierungen; eine wiederhergestellte oder kopierte VM kann eine weitere verbrauchen.',
      kms: 'Ein oder zwei Windows-Server werden zum KMS-Host und erneuern die anderen, die sich mindestens alle 180 Tage melden. Er aktiviert Server erst, wenn 5 angefragt haben. TCP 1688 zu ihm erlauben und ihn nicht aus dem Internet erreichbar machen.',
      ad: 'Server in der Domäne aktivieren sich selbst, solange sie mindestens alle 180 Tage einen Domänencontroller erreichen. Server ausserhalb der Domäne brauchen einen KMS-Host oder einen MAK.',
    },
    avma: 'Die automatische Aktivierung durch den Host (AVMA) geht nur mit Hyper-V, nicht mit Proxmox VE.',
    sticker: 'SCHLUESSEL-AUF-DEM-AUFKLEBER',
    host: '# auf dem KMS-Host, in der PowerShell',
    dc: '# auf einem Domänencontroller, in der PowerShell',
    kmsTool: '# KMS wählen, den KMS-Host-Schlüssel des Vertrags eingeben',
    adTool:
      '# Active Directory-Based Activation wählen, den KMS-Host-Schlüssel des Vertrags eingeben',
    everyVm:
      '# in einer VM, die sich nicht selbst aktiviert; GVLK = der öffentliche Schlüssel ihrer Edition aus der Liste von Microsoft',
    check: '# zeigt, ob sie aktiviert ist',
    dns: '# muss den KMS-Host nennen',
  },
  'migrate.inventory': {
    title: (from) => `${from}: VMs auflisten und Reihenfolge planen`,
    detail: (vms) =>
      `Eine Zeile pro VM${vms ? ` (${vms} geplant)` : ''}. StrataProx liest die Liste von der alten Plattform, plant die Abende und hat die Befehle für jede VM: VMs & Container → VMs herüberholen.
- **Netzwerkeinstellungen:** jetzt notieren. Der Netzwerkadapter ändert sich, und sie müssen neu eingetragen werden.
- **Reihenfolge:** zuerst die unwichtigen, Datenbanken zuletzt. VMs, die voneinander abhängen, ziehen am selben Abend um.
- **Domänencontroller** ziehen nicht um, sondern werden hier neu gebaut.`,
    listing: 'Liste der VMs',
    columns: [
      'VM',
      'System',
      'Firmware (BIOS/UEFI) oder Generation (1/2)',
      'Disks (GB)',
      'IP, VLAN',
      'hängt ab von',
      'Gruppe',
      'erlaubter Unterbruch',
      'umgezogen am',
      'geprüft von',
    ],
    example: ['web1', 'Debian 12', 'UEFI', '40', '10.10.40.21, VLAN 40', 'db1', '1', '1 h', '', ''],
  },
  'migrate.prepare': {
    title: 'VMware: jede VM vorbereiten',
    detail: (vsan, windows) =>
      `Am besten in den Tagen davor, während die VMs weiterlaufen.
- **Backup:** von jeder ein letztes machen.
- **Snapshots:** löschen, sie bremsen den Import.
- **Adressen:** Adresse, Gateway und DNS notieren, aber in der VM lassen: Ausgeschaltet ist sie der Weg zurück.${windows ? '\n- **Windows:** die VirtIO-Treiber installieren, solange es noch läuft.' : ''}
- **Verschlüsselte Disks** lassen sich nicht importieren: zuerst die Verschlüsselungsrichtlinie entfernen.
- **Virtuelles TPM:** Es kommt nicht mit. Die Wiederherstellungsschlüssel bereithalten (BitLocker) oder die Disk-Verschlüsselung in der VM aussetzen.${vsan ? '\n- **Der Import kann vSAN nicht lesen:** die Disks zuerst auf einen anderen Datastore verschieben (Storage vMotion auf NFS oder lokales VMFS).' : ''}
- **VMware Tools:** zuletzt entfernen, direkt bevor die VM herunterfährt. Später ist das schwierig.`,
  },
  'migrate.connect': {
    title: 'VMware: den ESXi-Host als Quelle hinzufügen',
    detail: `Einmal für jeden ESXi-Host, mit Klicken oder mit den Befehlen unten.
1. Die Weboberfläche von Proxmox VE öffnen und links ganz oben auf „Rechenzentrum“ klicken.
2. Storage → Hinzufügen → ESXi
3. ID: \`esxi1\`, für weitere Hosts \`esxi2\` und so weiter. Die Befehle von StrataProx benutzen diesen Namen.
4. Server: die Adresse des ESXi-Hosts selbst. Nicht vCenter, das ist viel langsamer.
5. Benutzername \`root\` und sein Passwort. „Skip Certificate Verification“ (Zertifikat nicht prüfen) anhaken, wenn der Host sein Zertifikat selbst gemacht hat.
6. Auf „Hinzufügen“ klicken. Links unter jedem Server erscheint \`esxi1\`. Anklicken: Sind die VMs zu sehen? Dann ist der Weg offen.
Von Proxmox getestet mit ESXi 6.5 bis 8.0.`,
    certComment: '# fragt nach dem Passwort; die Option ist für das eigene Zertifikat von ESXi',
    listComment: '# zeigt die VMs, die sich importieren lassen',
  },
  'migrate.pilot': {
    title: (from) => `${from}: eine unwichtige VM zum Test umziehen`,
    detail: (backup) =>
      `Mit ihr jeden Schritt machen und die Zeit messen. Erst dann die Termine für die anderen festlegen.
- Sie startet. BIOS bleibt SeaBIOS, UEFI wird OVMF.
- Sie hat ihr Netzwerk, und jemand kann sich anmelden.${backup ? '\n- Sie ist im nächsten Backup und lässt sich wiederherstellen.' : ''}`,
  },
  'migrate.waves': {
    title: 'VMware: die VMs gruppenweise herüberholen',
    detail: (disks, hours) =>
      `Für jede VM:
1. In VMware herunterfahren.
2. Im ESXi-Speicher auswählen und auf Import klicken.
3. Speicher und Netzwerk wie im Befehl unten wählen und den Import starten.
4. Die VM hier starten.

Daran denken:
- **Eine VM nie auf beiden Seiten laufen lassen.**
- Höchstens ${disks} Disks gleichzeitig, sonst blockiert der ESXi-Host.${hours ? `\n- Mit etwa ${hours[0]} bis ${hours[1]} Stunden für alle Daten rechnen.` : ''}
- „Live import“ startet die VM schon während des Kopierens und verkürzt den Unterbruch. Schlägt er fehl, ist alles seither Geschriebene verloren, deshalb zuerst mit der Test-VM ausprobieren.
- **Der Weg zurück:** in Proxmox VE herunterfahren und in VMware starten. Die VMware Tools neu installieren, falls sie kein Netz hat. Was sich seither geändert hat, ist verloren.`,
    importComment: '# dasselbe auf der Kommandozeile, Namen aus der Liste oben',
  },
  'migrate.after': {
    title: 'VMware: jede VM fertigstellen',
    detail: (windows, ha, backup) =>
      `Für jede VM, sobald sie hier läuft:
- Die Netzwerkeinstellungen neu eintragen. Der Adapter hat einen neuen Namen und eine neue MAC-Adresse: DHCP-Reservierungen anpassen. Hängt etwas an der alten MAC-Adresse, etwa eine Lizenz, muss sie bleiben: Die Liste der VMs nennt diese.
- Den QEMU Guest Agent installieren.${windows ? '\n- Für Windows im Importfenster (Reiter „Erweitert“) „Prepare for VirtIO-SCSI“ anhaken, damit es sicher startet. Die Disk danach auf VirtIO umstellen.' : ''}${ha ? '\n- Die VM zu HA hinzufügen.' : ''}${backup ? '\n- Prüfen, dass sie im nächsten Backup ist.' : ''}
- Jemanden, der sie benutzt, bestätigen lassen, dass sie funktioniert.`,
    agentComment: '# der Agent muss auch in der VM installiert sein',
    haComment: '# startet auf einem anderen Server neu, wenn einer ausfällt',
    replicaComment:
      '# zuerst: eine Kopie auf einem anderen Server, sonst kann HA sie dort nicht starten',
  },
  'migrate.finish': {
    title: 'VMware: die alte Umgebung abschalten',
    detail: `Ohne Eile. Die alten VMs bleiben ausgeschaltet, werden aber nicht gelöscht:
- mindestens zwei Wochen,
- und bis jede umgezogene VM einmal aus einem neuen Backup wiederhergestellt wurde.

Danach:
1. Hier die Quelle entfernen, mit dem Befehl unten.
2. Die Hosts aus Überwachung, DNS und den alten Backup-Aufträgen nehmen.
3. Die alten Disks löschen.
4. Die VMware-Lizenzen kündigen; die Kündigungsfrist beachten.
Die alte Backup-Software behalten, falls alte Backups noch gelesen werden müssen.`,
  },

  'migrate.hyperv-prepare': {
    title: 'Hyper-V: jede VM vorbereiten',
    detail: (windows) =>
      `Am besten in den Tagen davor, während die VMs weiterlaufen. Die Befehle unten zeigen, was da ist.
- **Backup:** von jeder ein letztes machen.
- **Prüfpunkte:** alle löschen und warten, bis Hyper-V sie zusammengeführt hat, sonst fehlen der Disk die neusten Daten.
- **Adressen:** Adresse, Gateway und DNS notieren, aber in der VM lassen: Ausgeschaltet ist sie der Weg zurück.
- **Generation:** notieren. 1 startet mit BIOS, 2 mit UEFI.
- **Dynamischer Arbeitsspeicher:** das Maximum notieren. So viel bekommt sie hier, mit weniger als Minimum.
- **Hyper-V-Replikat:** für eine VM beenden, bevor sie umzieht.
- **Virtuelles TPM:** Es kommt nicht mit. Die Wiederherstellungsschlüssel bereithalten (BitLocker) oder die Disk-Verschlüsselung in der VM aussetzen.
- **Abgeschirmte VMs** lassen sich so nicht umziehen.${windows ? '\n- **Windows:** die VirtIO-Treiber installieren, solange es noch läuft. VMs, die der Host aktiviert (AVMA), verlieren ihre Aktivierung: einen Schlüssel bereithalten.' : ''}`,
    where: '# auf dem Hyper-V-Host, in der PowerShell als Administrator',
    checkpoints: '# muss leer sein',
    allHosts: '# alle Hosts eines Failover-Clusters oder dieser',
  },
  'migrate.hyperv-connect': {
    title: 'Hyper-V: eine Freigabe für die exportierten VMs',
    detail: `Proxmox VE hat keinen Import für Hyper-V. Darum wird jede VM in einen Ordner exportiert, und ihre Disks werden von dort über das Netzwerk gelesen. Das wird einmal eingerichtet.
1. Einen Ordner wählen, in dem mindestens die grösste VM Platz hat. Er darf auf irgendeinem Windows-Server liegen. Bei einem Failover-Cluster statt \`D:\\export\` einen auf einem Cluster-Volume nehmen, den jeder Host erreicht, etwa \`C:\\ClusterStorage\\Volume1\\export\`.
2. Dafür einen eigenen Benutzer anlegen, nur für den Umzug.
3. Auf dem Hyper-V-Host den Ordner für diesen Benutzer freigeben: die ersten Befehle unten.
4. Auf einem Proxmox-VE-Server die Freigabe hinzufügen: die Befehle danach. Sie fragen nach dem Passwort.
5. Der letzte Befehl zeigt den Ordner. Kein Fehler? Dann ist der Weg offen.`,
    onHyperv: '# auf dem Hyper-V-Host, in der PowerShell als Administrator',
    onServer: '# auf einem Proxmox-VE-Server; fragt nach dem Passwort',
  },
  'migrate.hyperv-waves': {
    title: 'Hyper-V: die VMs gruppenweise herüberholen',
    detail: (hours) =>
      `Für jede VM:
1. Bei einem Failover-Cluster aus den Clusterrollen nehmen, damit kein anderer Host sie startet.
2. Herunterfahren und exportieren.
3. Hier eine leere VM mit derselben Firmware anlegen.
4. Jede Disk importieren: die erste an sata0, weitere an sata1, sata2 und so weiter.
5. Starten.

Daran denken:
- **Eine VM nie auf beiden Seiten laufen lassen.**
- Die VM steht vom Export bis zum Start still.${hours ? ` Mit etwa ${hours[0]} bis ${hours[1]} Stunden für alle Daten rechnen, Export und Import zusammen.` : ' Die Daten werden zweimal kopiert, beim Export und beim Import.'}
- Sie startet in die UEFI-Shell? Ihre Boot-Datei im UEFI-Menü eintragen (Esc beim Start → Boot Maintenance Manager).
- **Der Weg zurück:** in Proxmox VE herunterfahren und in Hyper-V starten. Was sich seither geändert hat, ist verloren.`,
    onHyperv: '# auf dem Hyper-V-Host, in der PowerShell als Administrator',
    generation2: '# auf einem Proxmox-VE-Server: Generation 2 (UEFI)',
    generation1: '# oder Generation 1 (BIOS)',
    disks: '# danach für beide; das Netz oben ist das erste der Planung',
  },
  'migrate.hyperv-after': {
    title: 'Hyper-V: jede VM fertigstellen',
    detail: (windows, ha, backup) =>
      `Für jede VM, sobald sie hier läuft:
- Die Netzwerkeinstellungen neu eintragen. Der Adapter hat einen neuen Namen und eine neue MAC-Adresse: DHCP-Reservierungen anpassen. Hängt etwas an der alten MAC-Adresse, etwa eine Lizenz, muss sie bleiben: Die Liste der VMs nennt diese.
- Den QEMU Guest Agent installieren.${windows ? '\n- Windows: die Disk von SATA auf VirtIO umstellen. Vorher eine kleine VirtIO-Disk hinzufügen, damit Windows den Treiber lädt.\n- Windows: die Aktivierung prüfen.' : ''}${ha ? '\n- Die VM zu HA hinzufügen.' : ''}${backup ? '\n- Prüfen, dass sie im nächsten Backup ist.' : ''}
- Jemanden, der sie benutzt, bestätigen lassen, dass sie funktioniert, dann ihren Export löschen.`,
  },
  'migrate.hyperv-finish': {
    title: 'Hyper-V: die alte Umgebung abschalten',
    detail: (windows) =>
      `Ohne Eile. Die alten VMs bleiben ausgeschaltet, werden aber nicht gelöscht:
- mindestens zwei Wochen,
- und bis jede umgezogene VM einmal aus einem neuen Backup wiederhergestellt wurde.

Danach:
1. Die Freigabe entfernen: hier mit dem Befehl unten, und auf dem Hyper-V-Host samt Benutzer.
2. Den Failover-Cluster auflösen, falls es einen gibt: \`Remove-Cluster -CleanupAD\`
3. Die Hosts aus Domäne, Überwachung, DNS und den alten Backup-Aufträgen nehmen.
4. Ihre Disks löschen.
${windows ? 'Die Windows-Lizenzen der alten Hosts dürfen auf den neuen Servern genutzt werden, wenn es keine OEM-Lizenzen sind und sie in den letzten 90 Tagen nicht umgezogen sind.\n' : ''}Die alte Backup-Software behalten, falls alte Backups noch gelesen werden müssen.`,
  },
  'operate.firewall-check': {
    title: 'Nachlesen, was die Firewall durchlässt',
    detail:
      'Betrieb → Heute zeigt aus dem letzten Lesen, ob sie an ist; die Befehle zeigen es auf einem Server. Ist sie an, prüfen, ob die Regeln noch passen, dann diesen Schritt abhaken. Ist sie aus, sie nicht einfach einschalten: Proxmox VE sperrt dann alles, was bei den Servern hereinkommt, ausser ein paar Diensten aus ihrem eigenen lokalen Netz. Zuerst Regeln für jeden Dienst und jedes Admin-Netz schreiben, und sie nur mit offener Konsole auf einem Server (IPMI/iDRAC oder Bildschirm) einschalten.',
    statusComment: '# „enabled/running“ = sie ist an',
    rulesComment: '# die Regeln des Clusters; fehlt die Datei, gibt es keine',
    compileComment: '# was sie am Ende sperrt und erlaubt; ändert nichts',
  },
  'operate.firewall-on': {
    title: 'Firewall einschalten',
    detail:
      'Einmal, mit einem Weg zurück: eine Konsole auf dem ersten Server offen halten (IPMI/iDRAC oder Bildschirm) und eine SSH-Sitzung. Die kompilierten Regeln lesen, einschalten, dann von einem Admin-Rechner prüfen, dass Weboberfläche und SSH noch gehen, und von einem anderen Rechner, dass sie es nicht tun. Das nächste Lesen der Server hakt diesen Schritt ab.',
    consoleComment: '# Konsole und diese SSH-Sitzung offen halten',
    compileComment: '# die Regeln, die sie laden würde: zuerst lesen',
    statusComment: '# Status: enabled/running',
    testComment: '# Weboberfläche und SSH vom Admin-Rechner: gehen noch; von anderswo: gesperrt',
    lockedOutComment: '# falls ausgesperrt, auf der Konsole:',
  },

  'operate.updates': {
    title: 'Updates einspielen, ein Server nach dem anderen',
    detailHa:
      'Einen Server in den Wartungsmodus setzen, damit HA seine Gäste auf die anderen verschiebt, aktualisieren und neu starten, wieder aus dem Wartungsmodus nehmen und warten, bis alles gesund ist, bevor der nächste folgt.',
    detailCluster:
      'Die Gäste von einem Server wegschieben (Live-Migration), ihn aktualisieren und neu starten, dann den nächsten. Ohne HA bewegt sich nichts von selbst.',
    detailSingle:
      'Ein Wartungsfenster einplanen: Die Gäste stehen, während der Server nach einem Kernel-Update neu startet.',
    bound: (storages) =>
      `Gäste mit einer Disk auf ${storages} können nicht umziehen: Sag es denen, die damit arbeiten, fahr sie vor dem Neustart herunter und starte sie danach wieder.`,
    eachServer: '# auf jedem Server der Reihe nach',
    nooutComment: '# einmal, vor dem ersten Server: kein Umverteilen während eines Neustarts',
    rebootComment: '# nur, wenn ein neuer Kernel installiert wurde',
    healthComment: '# vor dem nächsten Server: alle OSDs up, nur die noout-Warnung bleibt',
    unsetComment: '# einmal, nach dem letzten Server',
  },
  'operate.backup-check': {
    title: 'Backups prüfen',
    detail:
      'Die Ergebnisse der Backup-Jobs ansehen (Rechenzentrum → Backup und das Protokoll der Aufgaben): Jeder Gast hat ein aktuelles Backup und kein Job ist fehlgeschlagen.',
    detailOther: (name) =>
      `Die Ergebnisse der Backup-Jobs in ${name || 'deiner Backup-Lösung'} ansehen: Jeder Gast hat ein aktuelles Backup und kein Job ist fehlgeschlagen.`,
  },
  'operate.pbs-check': {
    title: 'Backup-Server prüfen',
    detail:
      'Auf dem Proxmox Backup Server prüfen, dass die Verify-Jobs bestehen, die Garbage Collection läuft und der Datastore Platz hat. Ist auch der Backup-Server verbunden, liest StrataProx das jede Nacht aus.',
  },
  'operate.restore-test': {
    title: 'Wiederherstellung testen',
    detail:
      'Einen Gast unter einer freien ID wiederherstellen, mit getrenntem Netzwerk, damit er dem Original nicht in die Quere kommt, starten, seine Daten prüfen und wieder löschen. Notieren, wie lange es gedauert hat.',
    isolateComment: '# seine net0-Zeile kopieren, dann link_down=1 anhängen',
  },
  'operate.ceph-health': {
    title: 'Ceph prüfen',
    detail: (safe, more) =>
      `Ceph sollte HEALTH_OK melden; Warnungen mit \`ceph health detail\` lesen. Die Daten unter ${safe} des nutzbaren Platzes halten, damit Ceph die Kopien einer ausgefallenen Disk noch anderswo anlegen kann${more ? ', oder die eines ganzen Servers' : ''}.`,
  },
  'operate.disk-health': {
    title: 'Disks prüfen',
    detail: (zfs, ceph) =>
      `SMART-Zustand jeder Disk${zfs ? ', ZFS-Pools ohne Fehler' : ''}${ceph ? ' und Cephs Sicht auf seine Geräte' : ''}. Eine Disk, die Fehler meldet, tauschen, bevor sie ausfällt.`,
    wear: 'Bei Consumer-SSDs auch die Abnutzung: „Percentage Used“ bei NVMe zählt hoch bis 100, die Werte von SATA-SSDs zählen meist von 100 herunter. Ab 80 % Abnutzung den Ersatz planen.',
  },
  'operate.capacity': {
    title: 'Platz für einen ausgefallenen Server prüfen',
    detail: (room) =>
      room
        ? `HA braucht Platz für die Gäste auf den übrigen Servern. Den RAM der Gäste unter ${room} halten, dem Platz, der bei Ausfall des grössten Servers bleibt (bei 90 %).`
        : 'HA braucht Platz für die Gäste auf den übrigen Servern. Den RAM der Gäste mit dem vergleichen, was alle Server ausser dem grössten bieten.',
  },
  'operate.lifecycle': {
    title: 'Support-Status prüfen',
    detail: (version, subscription) =>
      `${version === 9 ? 'Für Version 9 hatte Proxmox bis Dezember 2026 kein Ende genannt; Version 8 endete rund drei Jahre nach dem Erscheinen. ' : ''}Nachsehen, bis wann Proxmox VE ${version} Updates bekommt (pve.proxmox.com/wiki/FAQ), und das Upgrade auf die nächste Hauptversion rechtzeitig planen${subscription ? '; die Subscriptions verlängern' : ''}.`,
  },

  perServer: {
    installDetail: (bootDisk) =>
      `Zieldisk: ${BOOT_TARGET[bootDisk]}. FQDN und Management-IP dieses Servers verwenden (unten); der Installer legt eine einfache vmbr0 an, die später durch die generierte Netzwerkkonfiguration ersetzt wird.`,
    reposNoSub:
      'Das Enterprise-Repository deaktivieren und pve-no-subscription aktivieren (Weboberfläche: Knoten → Updates → Repositories).',
    reposSub:
      'Den Subscription-Key dieses Servers hochladen (Weboberfläche: Knoten → Subscription); das Enterprise-Repository ist standardmässig aktiv.',
    subComment: '# eigener Key dieses Servers',
    time: 'Proxmox VE verwendet chrony. Dieser Server sollte eine synchronisierte Quelle mit kleinem Offset anzeigen.',
    deployTitle: '/etc/network/interfaces einspielen',
    deployDetail:
      'Die eigene Datei dieses Servers steht unten. Über die Konsole oder das BMC anwenden, nicht über eine SSH-Sitzung auf dem Interface, das gerade geändert wird.',
    hostsDetail:
      'Den Block unten auf diesem Server eintragen, damit Namen auch bei ausgefallenem DNS aufgelöst werden.',
    frrDetail:
      'FRR installieren, den Routing-Daemon aktivieren, die frr.conf dieses Servers (unten) einspielen und FRR neu starten.',
  },
};

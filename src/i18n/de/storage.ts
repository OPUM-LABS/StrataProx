// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { storage as en } from '../en/storage.ts';
import type { Translation } from '../types.ts';

export const storage: Translation<typeof en> = {
  step: {
    suits: {
      'zfs-replication':
        'Passt zu 2 bis 5 Servern, kleinem Budget und VMs, die beim Ausfall eines Servers die letzten Minuten verlieren dürfen.',
      local: 'Passt zu einem einzelnen Server oder zu VMs, die sich selbst absichern.',
      ceph: 'Passt ab 3 Servern mit schnellen SSDs und Ports ab 10 GbE, besser 25 GbE, wenn nichts verloren gehen darf.',
      'shared-block': 'Passt, wenn es schon ein SAN gibt oder jemand eines für dich betreibt.',
      'shared-file': 'Passt, wenn es schon ein gutes NAS gibt, und zu VMs, die wenig schreiben.',
    },
    twoRooms: {
      'zfs-replication': 'Deine zwei Räume: geht gut, über gewöhnliche Leitungen.',
      local: 'Deine zwei Räume: möglich, aber was in einem verlorenen Raum steht, ist mit ihm weg.',
      ceph: 'Deine zwei Räume: wird hier nicht geplant. Der Verlust eines Raums kann alles stoppen.',
      'shared-block': 'Deine zwei Räume: nur mit einem gespiegelten Paar, eines in jedem Raum.',
      'shared-file': 'Deine zwei Räume: Das NAS steht in einem davon, und mit ihm steht alles.',
    },
    primaryDesc: {
      'zfs-replication':
        'Jeder Server hat einen eigenen ZFS-Pool; pvesr repliziert Gäste asynchron (Intervall ≥ 1 min). Beim Failover können die letzten Schreibvorgänge verloren gehen.',
      local:
        'Jeder Server hat seine VMs auf den eigenen Disks (LVM-thin oder ein Verzeichnis), ohne Kopien. Einfach, aber fällt ein Server aus, stehen seine VMs.',
      ceph: 'Verteilter Speicher auf den Servern des Clusters selbst. Benötigt ≥ 3 Server, ein schnelles Netzwerk und Disks an HBA/IT-Mode.',
      'shared-block':
        'LUNs über iSCSI, Fibre Channel oder SAS, oder NVMe over Fabrics, mit Multipath und gemeinsamem LVM darauf.',
      'shared-file':
        'NFS- oder SMB/CIFS-Freigabe für alle Server. Einfach, aber das NAS muss selbst hochverfügbar sein.',
    },
    extra: {
      title: 'Weitere Speicher',
      add: 'Speicher hinzufügen',
      remove: (id) => `${id} entfernen`,
      kinds: {
        'shared-file': 'NAS',
        'shared-block': 'SAN',
        ceph: 'Ceph',
        'local-zfs': 'Lokales ZFS',
        'local-lvm': 'Lokales LVM-thin',
        'local-dir': 'Lokales Verzeichnis',
      },
      kindDesc: {
        'shared-file': 'Eine NFS- oder SMB-Freigabe, die alle Server einbinden',
        'shared-block': 'Ein weiteres Array: LUNs mit gemeinsamem LVM darauf',
        ceph: 'Ceph auf den eigenen Disks der Server',
        'local-zfs': 'Ein ZFS-Pool auf jedem Server, nicht geteilt',
        'local-lvm': 'LVM-thin auf den Disks jedes Servers, nicht geteilt',
        'local-dir': 'Ein Ordner auf einer Disk jedes Servers, nicht geteilt',
      },
      blocked: {
        oneCeph: 'Ein Ceph-Cluster pro Proxmox-Cluster: Der Plan hat bereits Ceph.',
        cephCluster: 'Ceph braucht einen Cluster aus mehreren Servern.',
      },
      id: 'Speicher-ID',
      idFormat: 'ein Kleinbuchstabe, dann Kleinbuchstaben, Ziffern und Bindestriche (höchstens 32)',
      idProblem: {
        reserved: (id) => `${id} ist bereits von Proxmox VE oder einem anderen Speicher belegt.`,
        duplicate: (id) => `${id} ist doppelt vergeben.`,
      },
      content: 'Enthält',
      servers: 'Vorhanden auf',
      contents: {
        images: 'VM-Disks',
        rootdir: 'Container-Disks',
        iso: 'ISO-Images',
        vztmpl: 'Container-Vorlagen',
        backup: 'Backups',
        snippets: 'Snippets',
      },
    },
    metro: {
      arrays: 'Arrays',
      single: 'Ein Array',
      metro: 'Gespiegeltes Paar (Metro)',
      hint: 'Zwei Arrays spiegeln jeden Schreibvorgang synchron und zeigen den Hosts eine LUN bzw. einen Namespace, mit Pfaden zu beiden. Fällt ein Array aus, übernimmt das andere ohne Neustart.',
      vendor: 'Spiegelungsfunktion',
      other: 'Andere (Metro / Active-Active)',
      witness: (name) => `${name} in einem dritten Raum`,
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
    sasTwoSites:
      'SAS gibt es bei zwei Räumen nicht: Seine Kabel reichen nur innerhalb eines Raums.',
    roceHint:
      'Braucht RDMA-fähige NICs (RoCE v2) im Speichernetz und verlustfreie Switches (PFC und ECN im Speicher-VLAN).',
    sanSpeed: 'Geschwindigkeit je HBA-Port',
    sanSpeedHint: {
      fc: 'Fibre-Channel-Generation der HBAs und der Fabric; die langsamere Seite bestimmt die Geschwindigkeit.',
      sas: 'SAS-3 (12G) oder SAS-4 (24G); jeder Pfad ist ein HBA-Port, verkabelt mit einem Controller des Arrays.',
      'nvme-fc':
        'Fibre-Channel-Generation der HBAs und der Fabric; NVMe/FC braucht HBAs und ein Array mit FC-NVMe.',
    },
    multipathLabel: 'Pfade zum SAN (Multipath)',
    multipathHint:
      'Unabhängige Pfade über getrennte NICs/HBAs und Switches, Fabrics oder Array-Controller. Vier Pfade über Fibre Channel sind zwei Ports pro Server, die je beide Controller erreichen.',
    nasControllers: 'Es hat zwei Controller',
    nasControllersText:
      'Fällt einer aus, übernimmt der andere nach einigen Sekunden seine Adresse. Jeder bekommt eigene Anschlüsse an beiden Switches, denn ein Bündel geht nicht über zwei Controller: vier Kabel.',
    fileProtocol: 'Dateiprotokoll',
    zfsCache: {
      title: 'ZFS-Cache',
      description:
        'Was ZFS schneller macht, in der Reihenfolge zum Ausprobieren. Das sind Ratschläge für deinen Plan; nichts davon wird von selbst bestellt oder eingerichtet.',
      parts: {
        ram: 'RAM (ARC)',
        slog: 'SLOG (Log-Disk)',
        special: 'Special Device (Metadaten)',
        l2arc: 'L2ARC (Cache-SSD)',
      },
      verdicts: {
        open: 'RAM nicht eingegeben',
        ok: 'Wie geplant',
        more: 'Mehr geben',
        maybe: 'Nur in manchen Fällen',
        no: 'Nicht nötig',
      },
      ram: {
        unknown:
          'ZFS behält im RAM, was oft gelesen wird. Das bringt mehr als jede zusätzliche Disk, also zuerst hier ansetzen. Gib den RAM pro Server unter „Hardware & Lizenzen“ ein, um zu sehen, ob er reicht.',
        enough: (planned, rule) =>
          `Der Plan hält dafür ${planned} pro Server frei${rule ? `; die Faustregel verlangt ${rule}` : ''}. Ist das Lesen später langsam, zuerst RAM nachrüsten und dann erst an eine Cache-SSD denken.`,
        short: (planned, rule) =>
          `Der Plan hält dafür ${planned} pro Server frei, die Faustregel für diesen Pool verlangt aber ${rule}. Es geht auch mit weniger, dann wird mehr von den Disks gelesen. Erhöhe die Grenze, wenn die Gäste Platz lassen, oder plane mehr RAM.`,
      },
      slog: {
        ssd: 'Er nimmt die synchronen Schreibvorgänge von Datenbanken und NFS auf. Der Pool liegt schon auf SSDs, darum macht ihn ein eigenes Log selten schneller.',
        hdd: 'Beschleunigt synchrone Schreibvorgänge, wie sie Datenbanken und NFS machen, und sonst nichts. Nur SSDs mit Power-Loss-Protection verwenden; ein paar GB reichen. Ein Spiegel erhält das Tempo und die letzten Schreibvorgänge, wenn eine ausfällt.',
      },
      slogWeak:
        'Eine kleine SSD mit Power-Loss-Protection würde den Consumer-SSDs die synchronen Schreibvorgänge abnehmen: Sie werden schneller und nutzen sich weniger ab. Bessere Daten-Disks bringen mehr; ein SLOG lohnt sich, wenn du die vorhandenen behalten willst. Nie eine Consumer-SSD dafür nehmen.',
      special: {
        ssd: 'Es hält Metadaten auf schnelleren Disks. Hier liegt schon alles auf SSDs.',
        hdd: 'Hält Metadaten und auf Wunsch kleine Blöcke auf SSDs: gut für viele kleine Dateien, wenig Nutzen für VM-Disks. Immer als Spiegel: Geht es verloren, ist der ganze Pool verloren. Als dauerhaft planen, denn oft lässt es sich nicht mehr entfernen.',
      },
      l2arc: {
        ssd: 'Eine Cache-SSD ist nicht schneller als der Pool selbst, braucht RAM für ihr Verzeichnis und nutzt sich ab.',
        hdd: 'Hilft nur, wenn der Server nicht mehr RAM aufnehmen kann und dieselben Daten immer wieder gelesen werden. Sein Verzeichnis nimmt dem schnelleren Cache RAM weg. Fällt es aus, geht nichts verloren.',
      },
    },
    ssdWear: {
      count: (n) => (n === 1 ? '1 Disk' : `${n} Disks`),
      title: 'Gesundheit der Disks',
      description:
        'Was die Disks über sich selbst melden (S.M.A.R.T.), Stand beim letzten Lesen deiner Server.',
      notRead:
        'Deine Server wurden gelesen, bevor StrataProx die Gesundheit der Disks lesen konnte. Lade das Skript neu herunter, führ es aus und lade die neue Datei.',
      disk: 'Disk',
      used: 'Was sie meldet',
      life: (percent) => `${percent} % der Lebensdauer verbraucht`,
      noBad: 'keine defekten Sektoren',
      pending: (n) => (n === '1' ? '1 Sektor nicht lesbar' : `${n} Sektoren nicht lesbar`),
      moved: (n) => (n === '1' ? '1 defekter Sektor ersetzt' : `${n} defekte Sektoren ersetzt`),
      unasked:
        'Die Festplatten wurden noch nicht gefragt: Ihre Server wurden mit einem älteren Sammelskript gelesen. Richte sie einmal neu ein und lies dann nochmals.',
      written: (tb) => `${tb} TB geschrieben`,
      errors: (n) => `${n} Lesefehler`,
      now: (gb) => `zurzeit ${gb} GB pro Tag`,
      average: (gb) => `im Schnitt ${gb} GB pro Tag`,
      nowAndAverage: (gb, average) => `zurzeit ${gb} GB pro Tag, im Schnitt ${average}`,
      on: (years) => `${years} ${years === '1' ? 'Jahr' : 'Jahre'} in Betrieb`,
      state: 'Urteil',
      left: (n) => `noch etwa ${n} ${n === '1' ? 'Jahr' : 'Jahre'}`,
      leftLong: 'noch mehr als 10 Jahre',
      states: {
        failing: 'Meldet ein Problem',
        worn: 'Ersetzen',
        soon: 'Ersatz einplanen',
        errors: 'Hatte Lesefehler',
        watch: 'Im Auge behalten',
        ok: 'Gut',
        asleep: 'Schläft, nicht geweckt',
        unknown: 'Sagt nichts',
      },
      writers: {
        title: 'Was darauf schreibt',
        since: (days) =>
          `Anteil an allem, was seit dem Start des Servers vor ${days} ${days === '1' ? 'Tag' : 'Tagen'} geschrieben wurde, und GB pro Tag.`,
        vm: (name) => `VM ${name}`,
        vms: 'alle VMs zusammen',
        container: (name) => `Container ${name}`,
        service: (name) => `Dienst ${name}`,
        backup: 'geplante Backups und Replikation',
        log: 'Systemlog des Servers',
        user: 'von Hand gestartete Programme',
        other: 'alles andere',
        rest: 'nicht zuzuordnen',
        perDay: (gb) => `${gb} GB`,
        backupTip:
          'Backups lesen normalerweise nur. Sie schreiben hier, wenn ein Container auf einem Storage ohne Snapshots liegt und darum zuerst ganz kopiert wird, oder wenn die Backups selbst auf dieser SSD liegen.',
        logTip:
          'So siehst du, welcher Dienst so viel loggt: `journalctl --since "1 hour ago" -o short | awk \'{print $5}\' | sort | uniq -c | sort -rn | head`',
        restTip:
          '„Nicht zuzuordnen“ ist, was der Kernel selbst schreibt, zum Beispiel für ZFS und das Dateisystem; es gehört zu keinem Dienst oder Gast.',
      },
      hint: 'Die verbleibenden Jahre ergeben sich aus der Menge, die seit dem letzten Start des Servers pro Tag geschrieben wird, wenn er mindestens eine Woche her ist; sonst aus dem Schnitt über die Lebenszeit der SSD. Bei 100 % hat eine SSD die Lebensdauer erreicht, die der Hersteller angibt; sie kann weiterlaufen, aber verlass dich nicht darauf. Eine Festplatte wird nach ihren defekten Sektoren beurteilt. Disks hinter einem RAID-Controller, manche an einem USB-Adapter und virtuelle sagen nichts.',
    },
    ssd: {
      description:
        'Enterprise-SSDs schreiben bei einem Stromausfall fertig; im Datenblatt heisst das Power-Loss-Protection (PLP). Consumer-SSDs werden bei vielen kleinen Schreibvorgängen langsam und nutzen sich mit ZFS und Ceph schneller ab.',
      data: 'Art der SSDs für die VMs',
      boot: 'Art der Boot-SSDs',
      options: {
        consumer: 'Consumer',
        enterprise: 'Enterprise (mit PLP)',
        unknown: 'Nicht bekannt',
      },
      consumerHint:
        'Der Plan prüft dann jeden Monat die Abnutzung und hat bei ZFS einen Schritt für TRIM. Eine gebrauchte Enterprise-SSD kostet oft nicht mehr als eine neue Consumer-SSD; prüf vor dem Kauf ihre Abnutzung.',
    },
    bootSize: 'Grösse einer Boot-Disk (GB)',
    bootSizeHint: 'Proxmox VE selbst braucht wenig; 480 GB lassen Platz für Logs und ISO-Dateien.',
    bootLabel: 'Proxmox-VE-Boot-Disk',
    bootMirror: 'ZFS-Spiegel (RAID1)',
    bootMirrorDesc: 'Zwei Disks, im Installer auswählbar. Übersteht einen Disk-Ausfall.',
    bootSingle: 'Einzelne Disk',
    bootSingleDesc: 'ext4/xfs oder ZFS auf einer Disk. Ein Disk-Ausfall legt den Server lahm.',
    bootHwRaid: 'Hardware-RAID 1 / Boot-Kit',
    bootHwRaidDesc:
      'Gespiegeltes Boot-Laufwerk des Herstellers (z. B. Dell BOSS, HPE NS204i). Darauf ext4/xfs installieren – kein ZFS auf Hardware-RAID – und den Controller überwachen.',
    recommended: 'Empfohlen',
    networkTitle: 'Speicherverkehr',
    dedicatedLabel: 'Speicherverkehr bekommt eigene Ports',
    dedicatedDesc: 'Replikation, Ceph, iSCSI und NFS bremsen dann die VMs nicht aus.',
    twoNetworks: 'Zwei Netze für das SAN, eines je Pfad',
    twoNetworksText:
      'Jeder Pfad bekommt einen eigenen Port, ein eigenes Netz und einen eigenen Switch, wie Proxmox es für Multipath empfiehlt. Diese Ports sind dann in keinem Bond: Ziehen VMs von Server zu Server um, geht das nur über einen davon.',
    dedicatedSame:
      'Mit diesen Ports macht es keinen Unterschied: Sie sind so oder so gleich verteilt.',
    sharedDualLabel: (nas, san) =>
      `${nas && san ? 'NAS und SAN' : san ? 'SAN' : 'NAS'} angeschlossen an`,
    sharedDualDesc:
      'Beide gewählt: jedes NAS und jedes iSCSI- oder NVMe/TCP-SAN hat einen Port an jedem Switch und bleibt bei einem Switch-Ausfall erreichbar.',
    topologyLabel: 'Wie erreichen sich die Server dafür?',
    switched: 'Über die Switches',
    switchedDesc: 'Geht mit beliebig vielen Servern.',
    fullMesh: 'Direkt per Kabel (Full Mesh)',
    fullMeshDesc: (ports) =>
      `Jeder Server ist mit jedem anderen verkabelt, ohne Switch. Das braucht ${ports} ${ports === 1 ? 'Port' : 'Ports'} in jedem. Typisch für Ceph mit 3 Servern.`,
    meshModeLabel: 'Wie finden die Pakete ihren Weg?',
    meshModeDesc: {
      'frr-openfabric':
        'Ein Routing-Protokoll für kleine Fabrics (IS-IS-Familie, FRR fabricd). Jeder Server meldet eine Adresse, die Kabel brauchen keine. Bricht ein Kabel, läuft der Verkehr innerhalb von Sekunden über den dritten Server.',
      'frr-ospf':
        'Das Routing-Protokoll, das die meisten Netzwerk-Teams schon betreiben (FRR ospfd). Gleiches Ergebnis wie OpenFabric, aber jeder Mesh-Port trägt zusätzlich die Adresse des Servers; nur IPv4.',
      'routed-simple': 'Statische /32-Routen je Gegenstelle. Kein Failover bei einem Kabelbruch.',
      'broadcast-bond':
        'bond-mode broadcast über die Mesh-Ports. Einfach, aber jedes Paket wird dupliziert.',
    },
    meshCompareTitle: 'OpenFabric oder OSPF?',
    meshCompare:
      'Beide routen das Mesh mit FRR und verhalten sich für den Speicher- und Migrationsverkehr darauf gleich: Jeder Server ist unter einer Adresse erreichbar, und ein gebrochenes Kabel wird über den dritten Server umgangen. OpenFabric braucht weniger Konfiguration und ist, was die Proxmox-Anleitungen verwenden, deshalb die Voreinstellung. Nimm OSPF, wenn dein Team es kennt und seine gewohnten Werkzeuge nutzen will oder das Mesh in ein bestehendes OSPF-Netz passen muss. Statische Routen und der Broadcast-Bond haben kein solches Failover. FRR für die VM-Netze Richtung Core ist etwas anderes: eine EVPN-Zone (Netzwerk → Netze für VMs).',
    pve9Before: 'Proxmox VE 9 kann OpenFabric-/OSPF-Meshes nativ als',
    pve9Fabric: 'SDN-Fabric',
    pve9After:
      'verwalten (Rechenzentrum → SDN → Fabrics); der Plan enthält sowohl die Schritte in der Weboberfläche als auch die entsprechende FRR-Konfiguration.',
    pve8Install: 'Unter Proxmox VE 8 wird das Mesh manuell eingerichtet:',
    pve8Enable: ' installieren, den Daemon in',
    pve8Deploy: 'aktivieren und je Server eine',
    pve8After: 'ausrollen (im Plan erzeugt).',
    corosyncOff: 'Corosync nicht über die reinen Mesh-Verbindungen führen.',
  },
  list: {
    kinds: {
      'local-zfs': 'ZFS in jedem Server',
      'local-lvm': 'LVM-thin in jedem Server',
      'local-dir': 'Verzeichnis in jedem Server',
      ceph: 'Ceph über die Server verteilt',
      'shared-block': 'SAN',
      'shared-file': 'NAS',
    },
    kindQuestion: 'Welche Art von Speicher?',
    kindLine: {
      'local-zfs': 'Eigene Disks, auf einen anderen Server kopiert',
      'local-lvm': 'Eigene Disks, ohne Kopien',
      'local-dir': 'Ein Ordner auf eigenen Disks, ohne Kopien',
      ceph: 'Die Disks aller Server als ein Speicher',
      'shared-block': 'Ein Array für alle Server',
      'shared-file': 'Geteilte Ordner über das Netzwerk',
    },
    changeKind: 'Typ ändern',
    cancel: 'Abbrechen',
    newVms: 'Hierhin kommen neue VMs',
    newVmsHint:
      'StrataProx schlägt diesen Speicher für neue VMs vor und prüft die Hochverfügbarkeit danach. Proxmox VE selbst kennt keine solche Markierung: Jede VM kann auf jedem Speicher liegen.',
    makeMain: 'Für neue VMs nutzen',
    noMain: {
      metro: 'Ein gespiegeltes Paar von SANs muss der Speicher für neue VMs bleiben.',
    },
    noRemove: {
      last: 'Neue VMs brauchen einen Speicher. Füge zuerst einen anderen für sie hinzu, oder ändere den Typ von diesem.',
      metro:
        'Ein gespiegeltes Paar von SANs muss der Speicher für neue VMs bleiben. Stelle es zuerst auf ein Array um.',
    },
    rename: (id) => `${id} umbenennen`,
    nameDone: 'Fertig',
    nameSystem: 'Diesen Namen vergibt der Installer; er ist auf jedem Server gleich.',
    nameThere:
      'Der Speicher ist unter diesem Namen eingerichtet, und Proxmox VE kann keinen umbenennen. Ist dir der Name wichtig, füge einen neuen hinzu und zieh die VMs dorthin um.',
    sizeOpen: 'Grösse nicht angegeben',
    usable: (tb) => `${tb} nutzbar`,
    planned: (data, tb, state) =>
      `${data} von ${tb} geplant${state === 'full' ? ': passt nicht' : state === 'over' ? ': zu wenig Reserve' : ''}`,
    atMost: (tb) => `Höchstens ${tb} einplanen`,
    max: (n) => `Höchstens ${n} Speicher.`,
    staysLocal:
      'Die VMs darauf liegen nur auf dem Server, auf dem sie laufen: Fällt er aus, stehen sie, bis er zurück ist.',
    copies: 'Die VMs auf einen anderen Server kopieren',
    copiesHint:
      'ZFS-Replikation, alle 15 Minuten: Fällt ein Server aus, starten die VMs auf einem anderen mit der letzten Kopie.',
    arrayDisks: 'Disks darin (optional)',
    arrayDisksHint:
      'Eine Notiz für Menschen. Sie steht im Bild, in der Bestellliste und in den Dokumenten. StrataProx rechnet nicht damit: Den nutzbaren Platz kennt nur das Gerät selbst.',
    arrayDisksExample: 'z. B. 12 × 8 TB, RAID 6, 1 Spare',
    cacheNotNeeded: 'Keine zusätzliche Disk für einen Cache nötig',
    address: 'Adresse',
    portal: (n) => `Adresse von Pfad ${n}`,
    addressHint: 'Dieselbe wie unter Netzwerk → Adressen.',
  },
  disks: {
    inServers: 'In den Servern',
    beside: 'Daneben, für alle Server',
    every: 'In jedem Server',
    one: 'Im Server',
    everyHint:
      'Gilt für alle Server. Hat einer andere Disks, sag es bei diesem Server, unten bei „Wo die Speicher sind“.',
    other: 'Ein Server ist anders …',
    edit: 'Seine Disks ändern',
    otherOn: (host) => `Die Disks von ${host} weichen von den anderen ab`,
    close: 'Schliessen',
    differs: 'weicht von den anderen ab',
    same: (n) => `${n} gleiche Server:`,
    otherIn: 'Ein Server weicht ab …',
    except: (hosts, n) =>
      `Ausser ${hosts}: ${n === 1 ? 'hat' : 'haben'} andere Disks, siehe unten.`,
    asOthers: 'Wie die anderen',
    system: 'System',
    systemIs: 'Proxmox VE selbst',
    asSystem: 'Die Disks von „System“, weiter unten.',
    boot: { 'zfs-mirror': '2 Disks, gespiegelt', 'hw-raid': 'Hardware-RAID 1', single: '1 Disk' },
    alsoHolds: (id) => `darauf liegt auch ${id}`,
    sizeShared: (id) =>
      `Die VMs von ${id} liegen auf denselben Disks: Die Grösse gilt für beides. Auch Proxmox VE selbst braucht etwas davon.`,
    media: { nvme: 'NVMe', ssd: 'SSD', hdd: 'HDD' },
    grade: { enterprise: 'Enterprise', consumer: 'Consumer', unknown: 'Klasse offen' },
    gradeAria: (id) => `Klasse der SSDs: ${id}`,
    consumerNote: 'nutzt sich schneller ab',
    countAria: (id, where) => `Disks für ${id}, ${where}`,
    sizeAria: (id, where) => `Grösse einer Disk für ${id} in TB, ${where}`,
    mediaAria: (id, where) => `Art der Disks für ${id}, ${where}`,
    enter: 'Disks eingeben',
    notGiven: 'Disks nicht angegeben',
    group: (n, size, kind) => `${n} × ${size} ${kind}`,
  },
  real: {
    differs: 'Die Server haben andere Disks, als die Planung sagt',
    difference: (host, real, design) =>
      `auf ${host}: ${real}${design ? `, laut Planung ${design}` : ', noch nicht in der Planung'}`,
    take: 'Echte Disks übernehmen',
    kinds: { zfs: 'ZFS-Pool', folder: 'Ordner', volume: 'Volume Group' },
    layouts: {
      stripe: 'ohne Redundanz',
      mirror: 'Spiegel',
      raidz1: 'RAIDZ1, eine Disk darf ausfallen',
      raidz2: 'RAIDZ2, zwei Disks dürfen ausfallen',
      raidz3: 'RAIDZ3, drei Disks dürfen ausfallen',
      other: 'verschiedene Layouts',
    },
    usb: '(USB)',
    disksOpen: 'Disks nicht bekannt: Lies die Server neu',
    spaceOpen: 'Platz nicht bekannt',
    used: (used, all, percent) => `${used} von ${all} · ${percent} %`,
    usedBy: (names) => `Gebraucht von ${names}.`,
    noBackupText:
      'Die Backup-Jobs von Proxmox VE lassen diese Ordner aus: Sichere sie auf einem anderen Weg.',
    unclearTitle: (n) =>
      n === 1
        ? 'Was auf 1 Disk liegt, sagt das Lesen nicht'
        : `Was auf ${n} Disks liegt, sagt das Lesen nicht`,
    unclear: 'Schau nach, bevor du sie brauchst oder ausbaust: `lsblk -f` auf dem Server.',
    unclearDisk: (host, name, model, serial) =>
      `${host} ${[name, model, serial].filter(Boolean).join(', ')}`,
    unused: (disks) => `Nicht gebraucht, soweit man es sieht: ${disks}`,
    readAgain:
      'Lies die Server neu: Dann erscheint jeder mit seinen echten Disks und seinen ZFS-Pools.',
    proxmox: 'Proxmox VE selbst',
    shared: 'für alle Server',
    short: {
      stripe: 'ohne Redundanz',
      mirror: 'Spiegel',
      raidz1: 'RAIDZ1',
      raidz2: 'RAIDZ2',
      raidz3: 'RAIDZ3',
      other: 'verschieden',
    },
    looks: (n) => (n === 1 ? '1 Sache ansehen' : `${n} Dinge ansehen`),
    on: (what, host) => `${what} auf ${host}`,
    oddCeph: (carry, used) =>
      `${carry} Disks tragen etwas von Ceph, und es nutzt ${used}: Der Rest ist von einem anderen Cluster. Schau ihn an, bevor ihn jemand löscht`,
    isFull: (percent) => `${percent} % voll`,
    poolBad: 'der Pool meldet Fehler, oder ihm fehlt eine Disk',
    look: 'ansehen',
    notHere: 'nicht auf diesem Server',
    unread: 'nicht gelesen',
    fullest: (host) => `Am vollsten, ${host}:`,
    settings: 'Einstellungen',
    settingsOf: (name) => `Einstellungen von ${name}`,
    allDisks: 'Alle Disks und ihre Gesundheit',
    disksAre: (n, state) => `${n === 1 ? '1 Disk' : `${n} Disks`}: ${state}`,
  },
  capacity: {
    localTitle: 'Lokale Disks & Kapazität',
    localType: 'Art des Speichers',
    localTypes: { 'lvm-thin': 'LVM-thin', dir: 'Verzeichnis' },
    localPlaces: { own: 'auf eigenen Disks', system: 'auf den Boot-Disks' },
    localTypeDesc: {
      'lvm-thin': 'Schnell, mit Snapshots; nimmt nur Disks von VMs und Containern auf.',
      dir: 'Dateien in einem Ordner; nimmt auch ISO-Images und Backups auf. Snapshots brauchen qcow2-Disks.',
    },
    localSize: 'Nutzbarer Platz pro Server (TB, optional)',
    localSizeHint: 'Was Proxmox VE als Grösse des Speichers anzeigt.',
    place: 'Auf welchen Disks?',
    placeOwn: 'Eigene Disks',
    placeOwnDesc: 'Getrennt vom System: einfacher zu erweitern und zu ersetzen.',
    placeSystem: 'Die Boot-Disks',
    placeSystemDesc:
      'Keine zusätzlichen Disks. Für kleine Umgebungen; Speicher und System teilen sich den Platz.',
    disks: 'Disks pro Server',
    oddDisks: 'Spiegel brauchen Paare: Eine Disk bleibt ungenutzt.',
    layout: 'Pool-Aufbau',
    layouts: { mirror: 'Spiegel', raidz1: 'RAIDZ1', raidz2: 'RAIDZ2' },
    layoutDesc: {
      mirror: 'Disks in Paaren. Am schnellsten für VMs; eine Disk pro Paar darf ausfallen.',
      raidz1: 'Ab 3 Disks. Langsamer für VMs; eine beliebige Disk darf ausfallen.',
      raidz2: 'Ab 4 Disks. Langsamer für VMs; zwei beliebige Disks dürfen ausfallen.',
    },
    systemDisk: 'Grösse einer Boot-Disk (TB, optional)',
    sharedCapacity: 'Nutzbare Kapazität (TB, optional)',
    sharedCapacityHint: 'Nach RAID, aus dem Datenblatt oder der Weboberfläche des Speichers.',
    sharedMetroHint: 'Von einem Array: Beide enthalten dieselben Daten.',
    rawSub: (servers, pool) =>
      servers === 1 ? `${pool} im Pool` : `${servers} Server, je Pool ${pool}`,
    rawMixed: (servers) => `${servers} Server mit verschiedenen Pools`,
    asRead: 'Wie beim letzten Lesen: seine Grösse und was darauf ist.',
    asReadOther:
      'Seine Grösse ist die vom letzten Lesen, vergrössert oder verkleinert im Mass der anderen Disks, die du planst; was darauf ist, wie gelesen.',
    usableReplicated: 'mit einem Replikat pro VM',
    usableTwoRooms: 'jeder Raum fasst alle VMs',
    usableAlone: 'für VMs',
    noteTwoRooms:
      'Die Server stehen in zwei Räumen. Damit alles weiterläuft, wenn einer ausfällt, braucht jeder Raum Platz für alle VMs: Der kleinere bestimmt die Grenze.',
    noteReplica:
      'Die Replikation speichert jede VM ein zweites Mal auf einem anderen Server: Das braucht die Hälfte des Platzes. Jedes weitere Replikat braucht noch einmal gleich viel.',
    noteRaidz:
      'RAIDZ lässt VM-Disks höchstens zwei Drittel des Platzes, egal wie viele Disks es sind: Jeder 16K-Block bekommt seine eigene Parität.',
    noteSystem: 'Einen Teil davon braucht Proxmox VE selbst.',
    noteReserve: 'Die Reserve ist für Wachstum und Snapshots.',
    noteZfsFull: 'ZFS wird ausserdem langsamer, je voller es ist.',
    onBootDisks: 'Auf den Boot-Disks',
    pool: (n, size, media, layout, alone = false) =>
      `${n} × ${size} ${media}${alone ? '' : ' pro Server'} (${layout})`,
  },
  ceph: {
    osdsPerNode: 'OSD-Disks pro Server',
    diskSize: 'Disk-Grösse (TB)',
    diskType: 'Disk-Typ',
    replicas: 'Kopien pro Objekt (Pool-Size)',
    replicas3: '3 (Size 3 / Min 2)',
    replicas2: '2 (Size 2 / Min 2)',
    plannedLabel: 'Zu speichernde Daten (TB, optional)',
    plannedHint:
      'Summe aller Gast-Disks inklusive erwartetem Wachstum. Leer lassen, um die Prüfung zu überspringen.',
    fromGuests: (size, gb) =>
      `Disks der Gäste übernehmen: ${size} (${gb} GB, wie Proxmox VE zählt)`,
    plannedPlaceholder: 'z. B. 8',
    raw: 'Brutto',
    rawUniform: (osds, size) => `${osds} OSDs × ${size}`,
    rawMixed: (osds, nodes) => `${osds} OSDs auf ${nodes} Servern`,
    usable: 'Nutzbar',
    usableSub: (copies, tib) => `÷ ${copies} Kopien · ${tib}`,
    planAtMost: 'Höchstens einplanen',
    barScale: (safe, nearfull, full) => `sicher ${safe} · nearfull ${nearfull} · full ${full}`,
    noSelfHealing: (nodes, copies) =>
      `Mit ${nodes} Servern und ${copies} Kopien kann ein ausgefallener Server nicht anderswo wiederhergestellt werden; die Daten bleiben degradiert, bis er zurückkehrt.`,
    stranded: (tb) =>
      `${tb} Brutto-Kapazität auf den grösseren Servern sind nie nutzbar: Jeder Server hält höchstens eine Kopie jedes Objekts.`,
    perNodeTitle: 'Server mit abweichenden Disks',
  },
};

import type { report as en } from '../../en/engine/report.ts';
import type { Translation } from '../../types.ts';

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Like the English texts: for customers, so neutral wording instead of the app's “du”. */
export const report: Translation<typeof en> = {
  levels: {
    overview: 'Übersicht',
    design: 'Technisches Konzept',
    full: 'Vollständiger Plan',
  },
  chapters: {
    summary: 'Die Lösung auf einen Blick',
    diagram: 'Aufbau',
    failures: 'Wenn etwas ausfällt',
    capacity: 'Leistung und Speicherplatz',
    backup: 'Backup und Wiederherstellung',
    security: 'Sicherheitskonzept',
    migration: 'Umzug der bestehenden VMs',
    windows: 'Windows-Server-Lizenzen',
    guests: 'Virtuelle Maschinen und Container',
    facts: 'Technische Daten',
    network: 'Netzwerk',
    addresses: 'IP-Adressen',
    switchPorts: 'Switch-Ports',
    review: 'Prüfung des Konzepts',
    risks: 'Akzeptierte Risiken',
    parts: 'Was benötigt wird',
    costs: 'Lizenzkosten',
    qdevice: 'QDevice-Anleitung',
    setup: 'Einrichtung',
    operate: 'Betrieb',
    handover: 'Übergabeprotokoll',
    files: 'Dateien und Skripte',
  },
  customer: 'Für',
  company: 'Erstellt von',
  date: 'Datum',
  createdWith: (app) => `Erstellt mit ${app} von`,
  disclaimer: 'Dieser Plan ist ohne Gewähr.',
  yes: 'Ja',
  no: 'Nein',

  summary: {
    cluster: (servers) =>
      `${servers} Server arbeiten als ein System zusammen (ein Cluster) und betreiben alle virtuellen Maschinen.`,
    single: 'Ein Server betreibt alle virtuellen Maschinen.',
    platform: (version) =>
      `Auf ihnen läuft Proxmox VE ${version}, eine Open-Source-Plattform für virtuelle Maschinen und Container.`,
    platformSingle: (version) =>
      `Auf ihm läuft Proxmox VE ${version}, eine Open-Source-Plattform für virtuelle Maschinen und Container.`,
    rooms: (a, b) => `Die Server stehen in zwei getrennten Räumen: ${a} und ${b}.`,
    ha: 'Fällt ein Server aus, starten seine virtuellen Maschinen von selbst auf den anderen Servern neu.',
    noHa: 'Fällt ein Server aus, werden seine virtuellen Maschinen von Hand auf einem anderen Server gestartet.',
    storage: {
      ceph: (copies) =>
        `Die Daten werden ${copies}-mal auf verschiedenen Servern gespeichert, ohne separates Speichersystem.`,
      zfsCluster:
        'Jeder Server speichert die Daten auf eigenen Disks und kopiert sie regelmäßig auf einen anderen Server.',
      localCluster:
        'Jeder Server speichert die Daten seiner virtuellen Maschinen nur auf den eigenen Disks.',
      zfsSingle: 'Die Daten liegen auf den eigenen Disks des Servers.',
      san: 'Die Daten liegen auf einem zentralen Speichersystem (SAN), das alle Server nutzen.',
      nas: 'Die Daten liegen auf einem zentralen Dateispeicher (NAS), den alle Server nutzen.',
      metro:
        'Die Daten liegen auf zwei zentralen Speichersystemen, die sich ständig gegenseitig spiegeln.',
    },
    backup:
      'Es werden regelmäßig Backups erstellt, aus denen sich verlorene Daten wiederherstellen lassen.',
    noBackup: 'Backups sind nicht Teil dieses Plans.',
  },

  failures: {
    power: 'Der Strom, für längere Zeit',
    powerText:
      'Dank der Batterie (USV) fahren die Server sauber herunter, und es werden keine Daten beschädigt. Alle Systeme stehen still, bis der Strom zurück ist.',
    intro: 'So verhält sich der geplante Aufbau bei den häufigsten Ausfällen:',
    head: ['Was ausfällt', 'Auswirkung', 'Was passiert'],
    effect: {
      none: 'Läuft weiter',
      short: 'Kurze Unterbrechung',
      stop: 'Ausfall',
      restore: 'Aus dem Backup',
    },
    server: 'Ein Server',
    theServer: 'Der Server',
    serverSingle: 'Alle Systeme stehen still, bis der Server repariert oder ersetzt ist.',
    serverHa:
      'Die virtuellen Maschinen dieses Servers starten auf den anderen Servern neu, meist innerhalb weniger Minuten.',
    roomUnknown: 'Dafür muss auf den anderen Servern genug Arbeitsspeicher frei sein.',
    serverManual:
      'Die virtuellen Maschinen dieses Servers stehen still. Sie werden von Hand auf einem anderen Server gestartet.',
    serverLocal:
      'Die virtuellen Maschinen dieses Servers stehen still, bis er repariert ist, oder werden auf einem anderen Server aus dem Backup wiederhergestellt.',
    serverStop:
      'Die übrigen Server können nicht alles übernehmen: Einige oder alle Systeme stehen still, bis der Server repariert ist.',
    replicaLoss: 'Änderungen seit der letzten Kopie, meist wenige Minuten, gehen verloren.',
    localDisks: (names) =>
      `Virtuelle Maschinen auf dem eigenen Zusatzspeicher des Servers (${names}) bleiben aus, bis er zurück ist.`,
    dataDisk: 'Eine Daten-Disk',
    dataDiskLocal:
      'Die virtuellen Maschinen auf dieser Disk stehen still. Die Disk wird ersetzt und sie werden aus dem Backup wiederhergestellt; Änderungen seither gehen verloren. Ein Hardware-RAID vermeidet das.',
    dataDiskPool:
      'Es gehen keine Daten verloren, weil die anderen Disks des Servers sie ebenfalls enthalten. Die Disk wird im laufenden Betrieb ersetzt.',
    dataDiskText:
      'Es gehen keine Daten verloren, weil es weitere Kopien gibt. Die Disk wird im laufenden Betrieb ersetzt.',
    systemDisk: 'Eine Boot-Disk',
    systemDiskMirror: 'Die zweite, gespiegelte Disk übernimmt. Die defekte wird ersetzt.',
    systemDiskSingle: 'Der ganze Server fällt aus, mit den oben beschriebenen Folgen.',
    switch: 'Ein Netzwerk-Switch',
    onlySwitch: 'Der Netzwerk-Switch',
    switchNone:
      'Der zweite Switch übernimmt. Bis zur Reparatur sind Geschwindigkeit und Ausfallschutz geringer.',
    switchStop:
      'Verbindungen gehen verloren: Einige oder alle Systeme sind nicht erreichbar, bis er ersetzt ist.',
    storage: 'Der zentrale Speicher',
    storageStop:
      'Alle virtuellen Maschinen darauf stehen still, bis er repariert oder anderswo wiederhergestellt ist.',
    storageMetro: 'Das zweite, gespiegelte Speichersystem übernimmt.',
    storageMetroManual:
      'Die gespiegelten Daten sind sicher, aber das zweite Speichersystem übernimmt nicht von selbst.',
    room: 'Ein ganzer Raum',
    roomHa: 'Die virtuellen Maschinen dieses Raums starten im anderen Raum neu.',
    roomManual:
      'Die Systeme im anderen Raum laufen weiter. Die des ausgefallenen Raums werden dort von Hand gestartet.',
    roomStop: 'Einige oder alle Systeme stehen still, bis der Raum wieder verfügbar ist.',
    data: 'Daten werden gelöscht oder von Schadsoftware verschlüsselt',
    dataRestore: 'Die betroffenen Systeme werden aus einem Backup wiederhergestellt.',
    dataReach: (span) => `Die ältesten Backups reichen ${span} zurück.`,
    dataLost: 'Die Daten sind verloren, weil Backups nicht Teil dieses Plans sind.',
  },

  capacity: {
    servers: 'Server',
    perServer: 'Jeder Server',
    hardware: (cores, ram) =>
      [
        cores ? n(cores, 'Prozessorkern', 'Prozessorkerne') : '',
        ram ? `${ram} Arbeitsspeicher` : '',
      ]
        .filter(Boolean)
        .join(', '),
    network: 'Netzwerkanschlüsse pro Server',
    room: 'Platz für virtuelle Maschinen',
    roomText: (ram, vcpus) =>
      [
        ram ? `${ram} Arbeitsspeicher` : '',
        vcpus ? n(vcpus, 'virtueller Prozessor', 'virtuelle Prozessoren') : '',
      ]
        .filter(Boolean)
        .join(', '),
    roomHa: 'Der Ausfall eines Servers ist schon eingerechnet.',
    storage: 'Nutzbarer Speicherplatz',
    storageText: (tb) => `höchstens ${tb} empfohlen, damit ein Ausfall aufgefangen werden kann`,
    storageReserve: (tb) => `höchstens ${tb} empfohlen, damit Platz für Wachstum bleibt`,
    planned: 'Geplante Daten',
  },

  backup: {
    none: 'Backups sind nicht Teil dieses Plans. Gelöschte oder beschädigte Daten lassen sich nicht wiederherstellen.',
    software: 'Software',
    schedule: 'Wann',
    jobs: 'Backup-Jobs',
    jobsHead: ['Wann', 'Was', 'Wohin', 'Vom Job aufbewahrt'],
    daily: (time) => `Jeden Tag um ${time}`,
    keep: 'Aufbewahrt werden',
    last: (c) => `die letzten ${c}`,
    levels: {
      daily: (c) => n(c, 'tägliches', 'tägliche'),
      weekly: (c) => n(c, 'wöchentliches', 'wöchentliche'),
      monthly: (c) => n(c, 'monatliches', 'monatliche'),
      yearly: (c) => n(c, 'jährliches', 'jährliche'),
    },
    keepAll: 'Alle Backups',
    reach: 'Reicht zurück',
    days: (d) => n(d, 'Tag', 'Tage'),
    months: (m) => `etwa ${n(m, 'Monat', 'Monate')}`,
    years: (y) => `etwa ${n(y, 'Jahr', 'Jahre')}`,
    place: 'Gespeichert auf',
    places: {
      dedicated: 'Einem eigenen Backup-Server',
      vm: 'Einer virtuellen Maschine auf denselben Servern',
      remote: 'Einem Backup-Server an einem anderen Standort',
    },
    offsite: 'Zweite Kopie an einem anderen Ort',
    encrypted: 'Verschlüsselt',
    test: 'Wiederherstellung wird getestet',
    every: { month: 'Jeden Monat', quarter: 'Jedes Quartal', year: 'Jedes Jahr' },
  },

  security: {
    intro:
      'Dieses Kapitel fasst zusammen, was der Plan für die Informationssicherheit vorsieht und welche Punkte noch offen sind. Es beschreibt den Plan, nicht die fertige Installation.',
    frameworkIntro: {
      iso27001:
        'Die Verweise beziehen sich auf ISO/IEC 27001:2022: Nummern mit A auf den Anhang A, die übrigen auf die Kapitel der Norm.',
      grundschutz:
        'Die Verweise beziehen sich auf die Bausteine des BSI-IT-Grundschutz-Kompendiums, Edition 2023, und auf die BSI-Standards 200-2 und 200-3.',
      nis2: 'Die Verweise beziehen sich auf die NIS-2-Richtlinie (EU) 2022/2555. Ob sie gilt, hängt von Land, Branche und Grösse der Organisation ab.',
      dsv: 'Die Verweise beziehen sich auf die Artikel des Schweizer Datenschutzgesetzes (DSG, SR 235.1) und der Datenschutzverordnung (DSV, SR 235.11, Stand 1. Dezember 2025). Sie betreffen Personendaten.',
    },
    reference: 'Verweis',
    nothing: '—',
    accepted: (title) => `${title} (akzeptiertes Risiko).`,
    planTitle: 'Im Plan',
    planHead: ['Thema', 'Vorgesehen', 'Noch offen'],
    topics: {
      access: 'Zugriff',
      network: 'Schutz des Netzwerks',
      encryption: 'Verschlüsselung',
      backup: 'Backups',
      availability: 'Verfügbarkeit',
      logging: 'Protokolle und Meldungen',
      updates: 'Updates',
    },
    every: { week: 'jede Woche', month: 'jeden Monat', quarter: 'jedes Quartal' },
    planned: {
      admins: 'Jede Person in der Administration hat ein eigenes Konto.',
      adminsDirectory:
        'Jede Person in der Administration hat ein eigenes Konto aus dem Verzeichnis der Organisation.',
      secondFactor: 'Die Anmeldung zur Administration braucht einen zweiten Faktor.',
      sshKeys:
        'Der Fernzugriff auf die Server (SSH) geht nur mit Schlüsseln, nicht mit Passwörtern.',
      vlans: 'Die Arten von Netzwerkverkehr sind voneinander getrennt.',
      firewall: (from) => `Eine Firewall lässt nur diese Adressen an die Administration: ${from}.`,
      oob: 'Die Fernwartung der Server hat ein eigenes Netz.',
      backupsEncrypted: 'Backups werden verschlüsselt, bevor sie die Server verlassen.',
      disksEncrypted: 'Die Datendisks von Ceph sind verschlüsselt.',
      certificate: 'Die Weboberfläche hat ein vertrauenswürdiges Zertifikat.',
      backup: 'Backups werden regelmässig erstellt.',
      offsite: 'Eine zweite Kopie liegt an einem anderen Ort.',
      remote: 'Die Backups liegen an einem anderen Ort.',
      backupRights: 'Die Server können Backups schreiben, aber nicht löschen.',
      backupVerified: 'Gespeicherte Backups werden auf Schäden geprüft.',
      restoreTest: (every) =>
        `Die Wiederherstellung wird getestet: ${every.charAt(0).toLowerCase()}${every.slice(1)}.`,
      serverHa: 'Fällt ein Server aus, starten seine virtuellen Maschinen auf den anderen neu.',
      serverManual:
        'Fällt ein Server aus, werden seine virtuellen Maschinen von Hand auf einem anderen gestartet.',
      switches: 'Ein Netzwerk-Switch darf ausfallen.',
      bootDisks: 'Die Systemdisks der Server sind gespiegelt.',
      copies: 'Ceph speichert die Daten mehrfach, auf verschiedenen Servern.',
      mirrored: 'Zwei zentrale Speichersysteme spiegeln sich gegenseitig.',
      rooms: (a, b) => `Einer der beiden Räume (${a}, ${b}) darf ausfallen.`,
      ups: 'Bei Stromausfall fahren die Server dank einer USV sauber herunter.',
      monitoring: 'Ein Monitoring-System zeichnet die Werte der Server auf und überwacht sie.',
      taskLog: 'Änderungen an der Plattform werden mit dem Namen der Person protokolliert.',
      syslog: (server) =>
        `Die Protokolle liegen zusätzlich auf einem separaten Server (${server}).`,
      alerts: 'Ausfälle werden automatisch gemeldet.',
      updates: (every, cluster) =>
        `Updates werden ${every} installiert${cluster ? ', ein Server nach dem anderen' : ''}.`,
      enterprise: 'Sie kommen aus der geprüften Enterprise-Quelle, mit Subscription.',
      lifecycle: 'Das Support-Ende der Plattform wird regelmässig geprüft.',
    },
    open: {
      centralEncryption:
        'Die Verschlüsselung des zentralen Speichers wird am Speicher selbst eingestellt.',
      disksPlain: 'Die Datendisks in den Servern sind nicht verschlüsselt.',
      disksPartly: 'Nur die Datendisks von Ceph sind verschlüsselt, die übrigen nicht.',
      ownCertificate: 'Die Weboberfläche verwendet ihr eigenes Zertifikat, vor dem Browser warnen.',
      veeamEncryption: 'Die Verschlüsselung der Veeam-Backups wird in Veeam eingestellt.',
      server: 'Fällt ein Server aus, stehen einige oder alle Systeme still.',
      single: 'Es gibt nur einen Server: Fällt er aus, stehen alle Systeme still.',
      switch: 'Fällt ein Netzwerk-Switch aus, gehen Verbindungen verloren.',
      centralStorage:
        'Fällt der zentrale Speicher ganz aus, stehen die virtuellen Maschinen darauf still.',
      bootDisk: 'Die Systemdisk jedes Servers ist nicht gespiegelt.',
      room: 'Fällt einer der beiden Räume aus, stehen einige oder alle Systeme still.',
      noUps: 'Es ist keine USV geplant: Ein Stromausfall stoppt alle Server hart.',
      noSyslog: 'Die Protokolle liegen nur auf den Servern selbst.',
    },
    orgTitle: 'Von der Organisation zu regeln',
    orgIntro:
      'Diese Punkte kann kein technischer Plan abdecken. Sie sind aufgeführt, damit keiner vergessen geht.',
    orgHead: ['Thema', 'Zu regeln'],
    org: {
      responsibility: {
        title: 'Verantwortung',
        text: 'Wer ist für die Informationssicherheit verantwortlich, wer für den Betrieb der Plattform?',
      },
      risk: {
        title: 'Risiken und Schutzbedarf',
        text: 'Welche Daten und Systeme gibt es, und wie gut müssen sie geschützt sein? Regelmässig überprüfen.',
      },
      incident: {
        title: 'Sicherheitsvorfälle',
        text: 'Wer entscheidet bei einem Vorfall, wer wird informiert, und welche Meldungen an Behörden sind Pflicht?',
      },
      physical: {
        title: 'Zugang zu den Räumen',
        text: 'Wer darf in die Serverräume? Strom, Kühlung, Brand- und Wasserschutz.',
      },
      guests: {
        title: 'Virtuelle Maschinen',
        text: 'Updates, Schutz vor Schadsoftware, Konten und Protokolle in den virtuellen Maschinen und Anwendungen.',
      },
      training: {
        title: 'Schulung',
        text: 'Mitarbeitende und Administration kennen die Regeln und typische Angriffe.',
      },
      suppliers: {
        title: 'Dienstleister',
        text: 'Verträge mit allen, die Zugriff auf die Systeme haben oder Backups aufbewahren.',
      },
      disposal: {
        title: 'Löschen und Entsorgen',
        text: 'Wie lange Daten aufbewahrt und wie Disks gelöscht oder zerstört werden.',
      },
    },
    dsvLogs:
      'Wo Artikel 4 DSV eine Protokollierung verlangt, werden die Protokolle der Bearbeitung mindestens ein Jahr lang getrennt vom System aufbewahrt. Das betrifft die Anwendungen; die Aufbewahrungsdauer wird am Log-Server eingestellt.',
    noCompliance:
      'Dieses Kapitel ist weder ein Zertifikat noch eine Rechtsberatung. Es bestätigt nicht, dass eine Norm oder ein Gesetz erfüllt ist.',
  },

  migration: {
    intro: (from) =>
      `Die virtuellen Maschinen ziehen Gruppe für Gruppe von ${from} auf die neuen Server um, nicht alle auf einmal.`,
    vms: 'Virtuelle Maschinen',
    data: 'Daten',
    time: 'Zeit, um alle Daten zu kopieren',
    timeText: (hours) =>
      `mindestens ${hours} Stunden über die Netzwerkleitung, in der Praxis deutlich mehr`,
    open: 'noch offen',
    stepsTitle: 'So läuft es ab',
    steps: [
      'Alle virtuellen Maschinen werden aufgelistet, mit ihren Abhängigkeiten und dem erlaubten Unterbruch.',
      'Zuerst zieht eine unwichtige Maschine als Test um. Sie zeigt, wie lange die anderen brauchen.',
      'Die anderen folgen Gruppe für Gruppe zu vereinbarten Zeiten. Jede wird ausgeschaltet, kopiert und auf den neuen Servern gestartet.',
      'Jemand, der mit dem System arbeitet, bestätigt, dass es läuft.',
      'Die alte Umgebung bleibt mindestens zwei Wochen ausgeschaltet, aber verfügbar.',
    ],
    downtime:
      'Jede virtuelle Maschine steht still, während sie umzieht. Wie lange, hängt von ihrer Grösse ab; der Test zeigt es.',
    back: 'Bis die alte Umgebung abgebaut ist, gibt es für jede Maschine einen Weg zurück. Was sich inzwischen auf den neuen Servern geändert hat, wäre dann verloren.',
    vsan: 'Die Daten liegen auf VMware vSAN und müssen zuerst auf einen anderen Speicher kopiert werden. Das braucht zusätzlich Platz und Zeit.',
  },

  guests: {
    intro: (count, cores, memory, disk) =>
      `${count === 1 ? 'Eine virtuelle Maschine oder ein Container ist' : `${count} virtuelle Maschinen und Container sind`} erfasst, zusammen mit ${cores} virtuellen Kernen, ${memory} RAM und ${disk} Speicherplatz.`,
    id: 'ID',
    name: 'Name',
    purpose: 'Zweck',
    system: 'Art',
    cores: 'Kerne',
    memory: 'RAM',
    disk: 'Disk',
    storage: 'Speicher',
    networkTitle: 'Netzwerk und Betrieb',
    network: 'Netzwerk',
    address: 'IP-Adresse',
    gateway: 'Gateway',
    pool: 'Pool',
    onboot: 'Startet beim Booten',
    ha: 'Hochverfügbarkeit',
    disksTitle: 'Weitere Disks',
    path: 'Ordner im Gast',
    backup: 'In Backups',
    extrasTitle: 'Geräte und geteilte Ordner',
    device: 'Gerät des Hosts',
    folders: 'Geteilte Ordner (Host → Gast)',
    tag: (tag) =>
      `Gäste, die mit den Befehlen dieses Plans angelegt wurden, tragen in Proxmox VE den Tag \`${tag}\`.`,
    foldersNote: (names) =>
      `Geteilte Ordner sind nicht im Backup dieser Gäste und brauchen ein eigenes: ${names}.`,
    unknown: (names) =>
      `Von einem Server übernommen, deshalb ist ein Teil der Angaben nicht erfasst (–): ${names}.`,
  },

  windows: {
    intro:
      'Die virtuellen Maschinen mit Windows Server brauchen Lizenzen von Microsoft. Sie sind nicht Teil der Proxmox-Subskription.',
    vms: 'Virtuelle Maschinen mit Windows Server',
    edition: 'Edition',
    channel: 'Art der Lizenz',
    channels: {
      oem: 'OEM oder ROK, mit den Servern gekauft',
      volume: 'Volumenlizenz',
      subscription: 'Abonnement oder mit Software Assurance',
    },
    licences: 'Core-Lizenzen',
    counted: 'Gezählt als',
    byCore: (servers, cores, sets) =>
      `${servers} × ${cores} Kerne${sets > 1 ? ` × ${sets} (einmal pro zwei virtuelle Maschinen)` : ''}`,
    byVm: (vms, cores) => `${vms} virtuelle Maschinen × ${cores} virtuelle Kerne`,
    activation: 'Aktivierung',
    activations: {
      oem: 'Schlüssel auf dem Aufkleber jedes Servers',
      ad: 'Über Active Directory',
      kms: 'Eigener KMS-Host',
      mak: 'Mehrfachaktivierungsschlüssel (MAK)',
    },
    cals: 'Zugriffslizenzen (CAL)',
    rds: 'Remotedesktop-CALs',
    calTypes: { user: 'pro Benutzer', device: 'pro Gerät' },
    open: 'noch offen',
    moves: (vms) =>
      `Virtuelle Maschinen können auf jeden Server umziehen, eine Lizenz darf den Server aber nur alle 90 Tage wechseln. Deshalb ist jeder Server lizenziert${vms === null ? ', für beliebig viele virtuelle Maschinen' : ` für ${vms} virtuelle Maschinen mit Windows Server gleichzeitig`}.`,
    movesByVm:
      'Nach virtueller Maschine gezählt dürfen die Lizenzen mit ihr innerhalb des Clusters umziehen, solange das Abonnement oder die Software Assurance läuft.',
    oem: 'OEM- und ROK-Lizenzen gehören zu dem Server, mit dem sie gekauft wurden, und ziehen nicht auf einen Ersatz um.',
    disclaimer:
      'Diese Zählung hilft beim Planen. Verbindlich sind der Vertrag mit Microsoft und die Bestätigung des Händlers.',
  },

  handover: {
    intro:
      'Dieses Protokoll wird bei der Übergabe der Installation ausgefüllt und unterschrieben. Die Prüfungen sind die des Plans.',
    checksTitle: 'Prüfungen',
    checksHead: ['Prüfung', 'Bestanden', 'Datum', 'Bemerkungen'],
    passed: 'ja',
    failed: 'nein',
    openTitle: 'Offene Punkte',
    noOpen: 'Der Plan hat keine offenen Warnungen und keine akzeptierten Risiken.',
    openPoint: 'offen',
    accepted: 'akzeptiertes Risiko',
    ownPoints: 'Weitere offene Punkte, wer sie erledigt und bis wann:',
    ownHead: ['Punkt', 'Wer', 'Bis wann'],
    givenTitle: 'Übergeben',
    givenHead: ['Was', 'Erhalten'],
    given: {
      docs: 'Dokumentation: technisches Konzept und vollständiger Plan',
      project: 'Projektdatei und Konfigurationsdateien',
      passwords: 'Passwörter der Server (root) und ihrer Fernwartung',
      accounts: 'Administratorkonten mit zweitem Faktor',
      backupKey: 'Schlüssel der verschlüsselten Backups, ausserhalb der Installation aufbewahrt',
      licences: 'Subscription-Schlüssel und ihre Ablaufdaten',
      windows: 'Nachweis der Windows-Server-Lizenzen und CALs, mit ihren Schlüsseln',
      routines: 'Routinen für den Betrieb (Updates, Kontrollen, Restore-Tests) erklärt',
      contacts: 'Ansprechpersonen für Support und Notfälle',
    },
    signTitle: 'Unterschriften',
    signHead: ['', 'Name', 'Datum', 'Unterschrift'],
    customer: 'Auftraggeber',
    contractor: 'Auftragnehmer',
  },

  addressesHead: ['IP-Adresse', 'Gerät', 'Port', 'Netz', 'VLAN', 'Subnetz'],
  suggested: (address) => `${address} (Vorschlag)`,
  risksIntro: 'Diese Punkte weichen von bewährter Praxis ab und wurden bewusst akzeptiert.',
  noReview: 'Alle Prüfungen bestanden.',
  costsHead: ['Produkt', 'Stufe', 'Menge', 'Pro Jahr'],
  costsTotal: 'Summe',
  costsNote: (date) =>
    `Listenpreise ohne Mehrwertsteuer, Stand ${date}. Hardware, Installation und weitere Software sind nicht enthalten.`,
  perCpu: (cpus) => `${cpus} ${cpus === 1 ? 'CPU' : 'CPUs'}`,
  perServer: (servers) => `${servers} Server`,
  seeNetwork: 'Siehe die Kapitel Netzwerk und Switch-Ports.',
  seeGuide: 'Siehe das Kapitel QDevice-Anleitung.',
  filesLeftOut: 'Der Inhalt von Dateien und Skripten ist in diesem Dokument weggelassen.',
};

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
    serverStop:
      'Die übrigen Server können nicht alles übernehmen: Einige oder alle Systeme stehen still, bis der Server repariert ist.',
    replicaLoss: 'Änderungen seit der letzten Kopie, meist wenige Minuten, gehen verloren.',
    localDisks: (names) =>
      `Virtuelle Maschinen auf dem eigenen Zusatzspeicher des Servers (${names}) bleiben aus, bis er zurück ist.`,
    dataDisk: 'Eine Daten-Disk',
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

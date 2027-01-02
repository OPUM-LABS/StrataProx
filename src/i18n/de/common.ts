// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { common as en } from '../en/common.ts';
import type { Translation } from '../types.ts';

export const common: Translation<typeof en> = {
  language: 'Sprache',
  none: 'keine',
  yes: 'Ja',
  no: 'Nein',
  // Not the points of a price, which is formatted already: `1.110 €`.
  num: (formatted) => formatted.replace(/(\d)\.(\d)(?![\d.]*\s?(?:€|EUR|CHF|USD|\$))/g, '$1,$2'),
  outOfRange: (text, min, max) => `${text} geht nicht: von ${min} bis ${max}.`,
  notTakenAs: (text, why, is) =>
    `„${text}“ wurde nicht übernommen: ${why.replace(/\.$/, '')}. Es gilt weiterhin ${is || 'nichts'}.`,
  notTaken: (text, is) =>
    `„${text}“ geht nicht und wurde nicht übernommen: Es gilt weiterhin ${is || 'nichts'}.`,
  validationError: (message: string) => translateValidation(message),
  /** The search over everything (components/search). */
  search: {
    open: 'Suchen',
    placeholder: 'Einstellungen, Gäste, Planschritte suchen …',
    title: (keys) => `Alles durchsuchen (${keys})`,
    none: (query) => `Nichts gefunden zu „${query}“.`,
    noneHint: 'Versuch ein anderes Wort oder weniger Wörter. Deutsch und Englisch gehen beide.',
    off: 'In diesem Plan noch nicht genutzt. Öffnet die Auswahl, von der es abhängt.',
    later: 'Zeigt etwas, sobald es einen Cluster gibt.',
    portUse: 'Wofür jeder Port da ist',
    noCable: 'Ports ohne Kabel',
    groups: {
      action: 'Aktionen',
      server: 'Server',
      guest: 'VMs und Container',
      setting: 'Einstellungen',
      page: 'Seiten und Abschnitte',
      step: 'Planschritte',
      guide: 'Ratgeber',
      snippet: 'Snippets',
    },
    close: 'Schliessen',
    inGerman: 'Sprache: Deutsch',
    inEnglish: 'Sprache: Englisch',
    results: (n) => `${n} Treffer`,
  },
  close: 'Schliessen',
  discardTyped: 'Schliessen und verwerfen, was du eingegeben hast?',
  backTo: (page) => `Zurück zu ${page}`,
  steps: {
    servers: { title: 'Server' },
    cluster: { title: 'Hardware & Lizenzen' },
    network: { title: 'Netzwerk' },
    storage: { title: 'Speicher' },
    backup: { title: 'Backup' },
    rooms: { title: 'Räume & Strom' },
    operations: { title: 'Administration' },
  },
  glossary: {
    qdevice:
      'Ein kleiner Dienst auf einer separaten Maschine, der nur mitstimmt und Patt-Situationen auflöst – so darf die Hälfte der Server ausfallen, ohne dass der Cluster stehen bleibt.',
    quorum:
      'Die Stimmenmehrheit, die ein Cluster zum Weiterlaufen braucht; ohne sie ändern die Server nichts mehr, um widersprüchliche Entscheidungen zu vermeiden.',
    corosync:
      'Der Herzschlag des Clusters: Die Server prüfen einander mehrmals pro Sekunde, deshalb braucht er eine ruhige Verbindung mit geringer Latenz. Link0 und Link1 sind zwei Wege dafür: Fällt einer aus, hält der andere den Cluster zusammen.',
    ha: 'Hochverfügbarkeit: Fällt ein Server aus, starten seine VMs automatisch auf den übrigen Servern neu.',
    ceph: 'Speicher aus den Disks in den Servern; jeder Block liegt auf mehreren Servern.',
    osd: 'Cephs Name für eine Daten-Disk; jedes OSD speichert einen Teil der Daten.',
    zfsReplication:
      'Jeder Server hält VM-Disks auf eigenen Disks und kopiert Änderungen alle paar Minuten auf einen anderen Server.',
    bond: 'Mehrere Ports als ein Link – für mehr Bandbreite oder als Reserve, wenn ein Kabel oder Switch ausfällt.',
    lacp: 'Ein Switch-Protokoll (802.3ad), mit dem beide Seiten alle Ports eines Bonds gleichzeitig nutzen.',
    mlag: 'Zwei Switches, die für Bonds wie einer wirken – so übersteht ein Bond den Ausfall eines ganzen Switches.',
    bmc: 'Ein kleiner Computer auf dem Mainboard (iDRAC, iLO, IPMI) mit eigenem Netzwerk-Port: Remote-Konsole und Strom, auch wenn der Server selbst nicht läuft.',
    vlan: 'Eine Markierung, die Verkehrsarten auf demselben Kabel trennt, als wären es eigene Netze.',
    jumbo: 'Grössere Pakete (MTU 9000), die Speicherverkehr mit weniger Overhead übertragen.',
    fullMesh: 'Server direkt miteinander verkabelt, ohne Switch; geht für 2–4 Server.',
    pbs: 'Proxmox Backup Server: hält deduplizierte Backups deiner VMs, die er prüfen kann.',
    offsite:
      'Eine weitere Kopie der Backups in einem anderen Gebäude, damit Feuer oder Ransomware nicht beide zerstören.',
    room: 'Ein Ort mit eigener Stromversorgung und eigenem Brandschutz: ein Serverraum, ein Rack-Raum oder ein Gebäude. Was in einem Raum steht, fällt mit ihm aus.',
    bridge:
      'Worin die VMs eines Servers stecken, wie ein Switch in ihm drin (vmbr0). Mit einem Port erreichen sie das Netz, ohne einen nur einander.',
    linuxVlan:
      'Ein VLAN für die Server selbst, zum Beispiel vmbr0.30: Jeder Server bekommt darin eine Adresse. VMs nutzen es nicht.',
    vnet: 'Ein Netz für VMs, das das SDN auf jedem Server unter einem Namen anlegt; eine VM wählt es wie eine Bridge. Seine Zone sagt, wie es zwischen den Servern läuft: meist als VLAN.',
    guest: 'Eine virtuelle Maschine oder ein Container: alles, was auf den Servern läuft.',
    retention:
      'Welche Backups bleiben. „Prune“ entfernt die, die keine Regel mehr behält; der Platz kommt mit der nächsten Garbage Collection zurück.',
    garbageCollection:
      'Backups teilen sich ihre Datenblöcke. Dieser Job löscht die Blöcke, die kein Backup mehr braucht; bis er gelaufen ist, geben entfernte Backups keinen Platz frei.',
    realm:
      'Woher ein Konto kommt: „pam“ sind die Linux-Benutzer der Server, „pve“ die Benutzer von Proxmox VE selbst, andere ein Verzeichnis wie Active Directory. Er steht hinter dem Namen: root@pam.',
    collector:
      'Ein Skript, das liest, wie ein Server eingerichtet ist, und es in eine Datei schreibt. Es ändert nichts und liest keine Passwörter oder Schlüssel.',
    sdn: 'Software-defined Networking: Netze für VMs (Zonen, VNets) für den ganzen Cluster in der Weboberfläche verwaltet.',
  },
  termsLabel: 'Erklärt:',
  explain: 'Erklären',
  termName: {
    qdevice: 'QDevice',
    quorum: 'Quorum',
    corosync: 'Corosync',
    ha: 'HA',
    ceph: 'Ceph',
    osd: 'OSD',
    zfsReplication: 'ZFS-Replikation',
    bond: 'Bond',
    lacp: 'LACP',
    mlag: 'MLAG',
    bmc: 'BMC',
    vlan: 'VLAN',
    jumbo: 'Jumbo Frames',
    fullMesh: 'Full Mesh',
    pbs: 'PBS',
    offsite: 'Externe Kopie',
    room: 'Raum',
    bridge: 'Bridge',
    linuxVlan: 'Linux VLAN',
    vnet: 'VNet und Zone',
    guest: 'Gast',
    retention: 'Prune',
    garbageCollection: 'Garbage Collection',
    realm: 'Realm',
    collector: 'Sammelskript',
    sdn: 'SDN',
  },
  termAria: (term) => `Was ist ${term}?`,
  infoAria: (label) => `Zu: ${label}`,
  more: 'Mehr dazu',
  sections: {
    isDefault: 'Vorgabe',
    list: (step) => `Abschnitte in ${step}`,
    onThisPage: 'Auf dieser Seite',
    toTop: 'Nach oben',
    collapseAll: 'Alle einklappen',
    expandAll: 'Alle ausklappen',
    critical: 'Kritischer Befund in diesem Abschnitt',
    warning: 'Warnung in diesem Abschnitt',
    question: 'Eine offene Frage in diesem Abschnitt',
  },
  stepOf: (n, total) => `Schritt ${n} von ${total}`,
  viewDeploymentPlan: 'Bereitstellungsplan anzeigen',
  labels: {
    place: {
      role: (network) => `im Netz ${network}`,
      vlan: (vlan) => `im VLAN ${vlan}`,
      plain: 'in einem ungetaggten Netz ohne Nummer',
      router: 'direkt an der Internetleitung, vor jeder Firewall',
      none: 'ohne Netz',
      then: (where, guests) => `Dann ${where}: ${guests}`,
      notThere: (hosts, guests) =>
        `Ihr Netz ist auf ${hosts} nicht mehr wie bisher, darum lassen sie sich nicht dorthin umziehen: ${guests}`,
    },
    trafficRole: {
      management: 'Management',
      corosync0: 'Corosync link0',
      corosync1: 'Corosync link1',
      vm: 'VM-Verkehr',
      storage: 'Speicher',
      storage2: 'Speicher, zweiter Pfad',
      cephPublic: 'Ceph Public',
      cephCluster: 'Ceph Cluster',
      migration: 'Migration',
      backup: 'Backup',
    },
    /** With one server there is nobody to replicate to. */
    zfsAlone: 'Lokales ZFS',
    primaryStorage: {
      'zfs-replication': 'Lokales ZFS + Replikation',
      local: 'Lokale Disks',
      ceph: 'Ceph (hyperkonvergent)',
      'shared-block': 'Gemeinsamer Blockspeicher (SAN)',
      'shared-file': 'Gemeinsamer Dateispeicher (NAS)',
    },
    meshMode: {
      'frr-openfabric': 'FRR OpenFabric',
      'frr-ospf': 'FRR OSPF',
      'routed-simple': 'Geroutet (einfach)',
      'broadcast-bond': 'Broadcast-Bond',
    },
    backupSolution: {
      none: 'Keine',
      pbs: 'Proxmox Backup Server',
      veeam: 'Veeam Backup & Replication',
      'pbs+veeam': 'PBS + Veeam',
      other: 'Andere Backup-Lösung',
      'pbs+other': 'PBS + andere Lösung',
      storage: 'Backups von Proxmox VE',
    },
    pbsPlacement: {
      dedicated: 'Eigener Server',
      vm: 'VM in diesem Cluster',
      remote: 'Entfernt / extern',
    },
    ssdClass: { consumer: 'Consumer', enterprise: 'Enterprise mit PLP' },
    cephMedia: { nvme: 'NVMe', ssd: 'SATA/SAS-SSD', hdd: 'HDD' },
    severity: { critical: 'Kritisch', warning: 'Warnung', info: 'Empfehlung' },
  },
};

const FIXED: Record<string, string> = {
  'At most 60 characters': 'Höchstens 60 Zeichen',
  'At most 63 characters': 'Höchstens 63 Zeichen',
  'Use letters, digits, dots, dashes or underscores, e.g. production':
    'Buchstaben, Ziffern, Punkte, Binde- oder Unterstriche verwenden, z. B. produktion',
  'Two guests have the same ID': 'Zwei Gäste haben dieselbe ID',
  'A schedule like 21:00 or mon..fri 22:30': 'Ein Zeitplan wie 21:00 oder mon..fri 22:30',
  'User names: letters, digits, dots, dashes or underscores, e.g. alice':
    'Benutzernamen: Buchstaben, Ziffern, Punkte, Binde- oder Unterstriche, z. B. alice',
  'A realm name like pve or corp': 'Ein Realm-Name wie pve oder corp',
  'Use pve or your LDAP/AD realm, not pam': 'pve oder dein LDAP/AD-Realm verwenden, nicht pam',
  'Enter IPv4 addresses or subnets, e.g. 10.10.10.0/24, 192.0.2.7':
    'IPv4-Adressen oder Subnetze eingeben, z. B. 10.10.10.0/24, 192.0.2.7',
  'Enter an email address': 'E-Mail-Adresse eingeben',
  'Without #': 'Ohne #',
  'Two numbers from 100 on, such as 2000-2999': 'Zwei Zahlen ab 100, etwa 2000-2999',
  'At most 100 characters': 'Höchstens 100 Zeichen',
  'Letters, digits, dots, dashes or underscores':
    'Buchstaben, Ziffern, Punkte, Striche oder Unterstriche',
  'Without |': 'Ohne |',
  'At most 80 characters': 'Höchstens 80 Zeichen',
  'The short name of the plugin, such as cf': 'Der Kurzname des Plugins, etwa cf',
  'Letters, digits, spaces, dots, dashes': 'Buchstaben, Ziffern, Leerzeichen, Punkte, Striche',
  'Up to 32 letters and digits, such as 1, Gb2 or PCIe 3 / port B':
    'Bis zu 32 Buchstaben und Ziffern, etwa 1, Gb2 oder PCIe 3 / Port B',
  'Enter a price, such as 1650 or 12.50': 'Einen Preis eingeben, etwa 1650 oder 12,50',
  'Enter a whole number': 'Ganze Zahl eingeben',
  'At most 24 characters': 'Höchstens 24 Zeichen',
  'Letters, digits, spaces and . _ ( ) / & , + - only':
    'Nur Buchstaben, Ziffern, Leerzeichen und . _ ( ) / & , + -',
  'Use 1–15 letters, digits or dashes (Proxmox cluster name rules)':
    '1–15 Buchstaben, Ziffern oder Bindestriche (Regeln für Proxmox-Clusternamen)',
  'A letter, then letters, digits, dots, dashes or underscores':
    'Ein Buchstabe, dann Buchstaben, Ziffern, Punkte, Bindestriche oder Unterstriche',
  'Lowercase letters, digits and dashes; no dash at the start or end':
    'Kleinbuchstaben, Ziffern und Bindestriche; kein Bindestrich am Anfang oder Ende',
  'At most 15 characters': 'Höchstens 15 Zeichen',
  'At most 40 characters': 'Höchstens 40 Zeichen',
  'One group of 1 to 4 # for the number, e.g. abc-pve-###':
    'Eine Gruppe von 1 bis 4 # für die Nummer, z. B. abc-pve-###',
  'Lowercase letters, digits, dashes, {type} and {room}; no dash at the start or end':
    'Kleinbuchstaben, Ziffern, Bindestriche, {type} und {room}; kein Bindestrich am Anfang oder Ende',
  'Lowercase letters, digits and dashes; must start with a letter':
    'Kleinbuchstaben, Ziffern und Bindestriche; muss mit einem Buchstaben beginnen',
  'Enter a valid DNS domain, e.g. home.arpa': 'Gültige DNS-Domain eingeben, z. B. home.arpa',
  'Enter an IPv4 subnet in CIDR notation, e.g. 10.10.20.0/24':
    'IPv4-Subnetz in CIDR-Schreibweise eingeben, z. B. 10.10.20.0/24',
  'Enter an IPv4 subnet in CIDR notation, e.g. 10.20.0.0/24':
    'IPv4-Subnetz in CIDR-Schreibweise eingeben, z. B. 10.20.0.0/24',
  'Use 1–15 letters, digits, - or _, starting with a letter':
    '1–15 Buchstaben, Ziffern, - oder _, beginnend mit einem Buchstaben',
  'Project name is required': 'Projektname ist erforderlich',
  'Name the change': 'Die Änderung benennen',
  'Enter an IPv4 address': 'IPv4-Adresse eingeben',
  'Enter an address or a name such as ntp.example.com':
    'Gib eine Adresse oder einen Namen wie ntp.example.com ein',
  'At most 4 time servers': 'Höchstens 4 Zeitserver',
  'Enter an address the servers reach, not 127.x':
    'Eine Adresse eingeben, die die Server erreichen, nicht 127.x',
  'Enter a public SSH key, e.g. ssh-ed25519 AAAA…':
    'Öffentlichen SSH-Schlüssel eingeben, z. B. ssh-ed25519 AAAA…',
  'Enter an IPv4 address with prefix, e.g. 10.10.100.20/24':
    'IPv4-Adresse mit Präfix eingeben, z. B. 10.10.100.20/24',
  'Another folder already uses this path': 'Diesen Pfad nutzt schon ein anderer Ordner',
  'Enter a path without spaces, e.g. /mnt/media':
    'Pfad ohne Leerzeichen eingeben, z. B. /mnt/media',
  'Never share a system folder; use one of its own, e.g. /mnt/bindmounts/media':
    'Nie einen Systemordner teilen; nimm einen eigenen, z. B. /mnt/bindmounts/media',
  'Use letters, digits and hyphens only': 'Nur Buchstaben, Ziffern und Bindestriche verwenden',
  'Up to 8 lowercase letters or digits, starting with a letter':
    'Bis zu 8 Kleinbuchstaben oder Ziffern, beginnend mit einem Buchstaben',
  'Letters, digits, spaces and ( ) - _ . only':
    'Nur Buchstaben, Ziffern, Leerzeichen und ( ) - _ .',
  'At least 0.1 TB': 'Mindestens 0,1 TB',
  'At most 300 TB': 'Höchstens 300 TB',
  'Give a short justification': 'Bitte kurz begründen',
  'Invalid value': 'Ungültiger Wert',
  'Invalid name': 'Ungültiger Name',
  'VLAN ID must be a number': 'Die VLAN-ID muss eine Zahl sein',
  'VLAN ID must be between 1 and 4094': 'Die VLAN-ID muss zwischen 1 und 4094 liegen',
  'Enter a number, e.g. 1.92': 'Zahl eingeben, z. B. 1,92',
};

const WHAT: Record<string, string> = {
  'VLAN tag': 'Der VLAN-Tag',
  VNI: 'Die VNI',
  'AS number': 'Die AS-Nummer',
};

/** German for the English validation messages; unknown messages stay English. */
function translateValidation(message: string): string {
  if (message.startsWith('Not valid JSON')) return 'Die Datei ist abgeschnitten oder beschädigt.';
  if (/quota/i.test(message))
    return 'Dieser Browser hat keinen Platz mehr. Lösch Projekte, die du nicht mehr brauchst, und versuch es noch einmal.';
  const limit = /^(\S+): Too (small|big): expected \S+ to be [<>]=?(\S+)$/.exec(message);
  if (limit)
    return `${limit[1]}: muss ${limit[2] === 'small' ? 'mindestens' : 'höchstens'} ${limit[3]} sein`;
  const fixed = FIXED[message];
  if (fixed) return fixed;
  let m = /^Must be between (\S+) and (\S+)( TB)?$/.exec(message);
  if (m)
    return `Muss zwischen ${m[1]} und ${m[2]}${m[3] ?? ''} liegen`.replace(/(\d)\.(\d)/g, '$1,$2');
  m = /^(.+) must be a whole number$/.exec(message);
  if (m) return `${WHAT[m[1]!] ?? m[1]} muss eine ganze Zahl sein`;
  m = /^(.+) must be between (\d+) and (\d+)$/.exec(message);
  if (m) return `${WHAT[m[1]!] ?? m[1]} muss zwischen ${m[2]} und ${m[3]} liegen`;
  m = /^“(.+)” is used for a generated bond, bridge or loopback$/.exec(message);
  if (m) return `„${m[1]}“ ist für ein erzeugtes Bond-, Bridge- oder Loopback-Interface reserviert`;
  m = /^“(.+)” is already used by another NIC$/.exec(message);
  if (m) return `„${m[1]}“ wird bereits von einer anderen NIC verwendet`;
  m = /^“(.+)” is already used by the unnamed (\S+)$/.exec(message);
  if (m) return `„${m[1]}“ ist bereits der automatische Name von ${m[2]}`;
  return message;
}

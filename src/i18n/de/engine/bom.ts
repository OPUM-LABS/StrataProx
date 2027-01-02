// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../../types.ts';
import type { bom as en } from '../../en/engine/bom.ts';

/** Texte der Bestellliste (src/engine/billOfMaterials.ts). */
export const bom: Translation<typeof en> = {
  title: 'Was zu bestellen ist',
  intro: 'Alles, was diese Planung braucht, mit Grund. Die Preise sind deine Sache.',
  download: 'Als CSV herunterladen',
  colCount: 'Anzahl',
  colItem: 'Position',
  colReason: 'Wofür',
  groups: {
    servers: 'Server',
    disks: 'Disks',
    network: 'Netzwerk',
    cables: 'Kabel und Transceiver',
    rack: 'Rack und Strom',
    other: 'Weitere Maschinen',
    licences: 'Lizenzen und Subscriptions',
    own: 'Eigene Zeilen',
  },
  csvHeader: [
    ...['Gruppe', 'Anzahl', 'pro Server', 'Position', 'Modell', 'Grund'],
    ...['Artikelnummer', 'Stückpreis'],
  ],
  isThere: (what) => `schon vorhanden: ${what}`,
  servers: 'Proxmox-VE-Server',
  upgrades: (n, hosts) => `davon ${n} für ${hosts}, schon da, aber mit weniger`,
  serversCluster: (n) => `Cluster mit ${n} Servern`,
  serversSingle: 'einzelner Server',
  serverNeeds:
    'zwei Netzteile; Fernwartung (iDRAC, iLO oder IPMI) mit Bildschirm und virtueller CD',
  serverHeight: (units) => `${units} ${units === 1 ? 'Höheneinheit' : 'Höheneinheiten'} hoch`,
  rails: 'Schienen-Set',
  railsReason: 'passend zum Modell des Servers',
  railsBackup: 'Schienen-Set für den Backup-Server',
  rack: (units) => `Serverrack, ${units} Höheneinheiten`,
  rackReason: '19 Zoll, tief genug für die Server und ihre Kabel (meist 1000 bis 1200 mm)',
  shelf: 'Rack-Tablar, 1 Höheneinheit',
  shelfReason: 'für den kleinen Rechner mit dem QDevice',
  pdu: (outlets) => `Steckdosenleiste fürs Rack (PDU), mindestens ${outlets} × C13`,
  pduForUps: 'Die USV hat weniger Steckdosen als Stecker',
  pduReason: (two, ups) =>
    [
      ...(two
        ? ['eine für jedes der beiden Netzteile eines Geräts, damit eine ausfallen darf']
        : []),
      ...(two && ups === 'one' ? ['eine an der USV, eine am Netz'] : []),
      ...(two && ups === 'two' ? ['jede an ihrer eigenen USV'] : []),
      `der Stecker muss ${ups === 'none' ? 'in die Steckdose' : ups === 'two' ? 'zur USV' : 'zur USV oder in die Steckdose'} passen`,
    ].join('; '),
  powerCableRoom: 'Stromkabel mit C13, für die Steckdose im Raum oder die USV',
  powerCableRoomReason:
    'eines pro Netzteil; liegt oft beim Gerät; über 2000 W braucht ein Server vielleicht C19',
  powerCable: 'Stromkabel C13 auf C14, etwa 1.5 m',
  powerCableReason: (without) =>
    `eines pro Netzteil, gezählt mit zwei je Server, Switch und Backup-Server${without ? ', ohne die, die schon da sind' : ''}; über 2000 W braucht ein Server vielleicht C19`,
  cpu: (cores) => `CPU mit ${cores} Kernen`,
  ram: (gb) => `${gb} GB RAM`,
  ramMore: (more, from, to) => `${more} GB RAM mehr, von ${from} auf ${to} GB in einem Server`,
  ramMoreReason:
    'zusätzlich zu dem, was drin ist, wenn Steckplätze frei sind; sonst grössere Module für alles. Von derselben Art wie die Module im Server',
  switchPort: (speed, plug, title) => `${speed}-Port, ${plug}, an ${title}`,
  switchPortReason:
    'für die neuen Kabel: Schau, ob der Switch sie frei hat. Wenn nicht, braucht es eine Erweiterung oder einen anderen Switch',
  cpuOpen: 'CPU, Kerne offen',
  ramOpen: 'RAM, Grösse offen',
  notEntered: 'in der Planung nicht eingetragen',
  sizeOpen: 'Grösse offen',
  sizeReckoned: (usual, most) =>
    `Grösse offen: ${most} TB nutzbar, um sicher zu sein, mindestens ${usual} TB`,
  roomLink: (fibres, copper) =>
    `Leitung zwischen den beiden Räumen: ${[fibres ? `${fibres} einzelne Fasern` : '', copper ? `${copper} Kupferkabel` : ''].filter(Boolean).join(', ') || 'offen'}`,
  roomLinkReason:
    'zu verlegen oder zu mieten, bevor die Kabel bestellt werden; mit Patchfeldern an beiden Enden verdoppeln sich die Patchkabel',
  offsiteAsLarge: 'so gross wie die Backups, die es aufnimmt',
  lengthOpen: 'Länge offen',
  nicPorts: (speed, plug) => `${speed.replace(' ', '-')}-Netzwerkport, ${plug}`,
  rdmaNicPorts: (speed, plug) =>
    `${speed.replace(' ', '-')}-Netzwerkport, ${plug}, RDMA-fähig (RoCE v2)`,
  bootSsd: (size) => `Boot-SSD, ${size}`,
  bootKit: (size) => `Boot-Kit mit RAID 1 (z. B. BOSS-Karte), 2 × ${size}`,
  askAsOne: 'Sollen die beiden Switches als einer arbeiten (Stacking oder MLAG)?',
  askModel:
    'Der Händler braucht Marke und Modell des vorhandenen Switches: Trag sie unter Netzwerk → Was hast du? ein.',
  askClass: 'Welche Klasse, Consumer oder Enterprise mit Power-Loss Protection?',
  askModules: 'Nehmen die Netzwerkkarten der Server diese Module?',
  askAlsoAt: (card, port) =>
    `Läuft die Karte mit ${card} auch mit ${port}, wie der Port des Switches?`,
  askDeviceModule: 'Nimmt dieses Gerät diese Module?',
  moduleAt: {
    pbs: 'den Backup-Server',
    veeam: 'den Veeam-Server',
    pdm: 'die Maschine mit dem Datacenter Manager',
    qdevice: 'den Zeugen',
    nas: 'das NAS',
    san: 'das SAN',
    router: 'die Firewall oder den Router',
    ups: 'die USV',
  },
  askWhichSwitch: (title) =>
    `Welche Marke und welches Modell ist ${title}? Das Modul muss dafür freigegeben sein.`,
  modelFollows: 'Marke und Modell folgen',
  modelOfFollows: (title) =>
    `Marke und Modell von ${title} müssen wir noch nennen: Das Modul muss dafür freigegeben sein`,
  switchCalled: (title) => `in unserem Plan heisst er „${title}“`,
  switchPortPlain: 'Port',
  pbsFast:
    '10 GbE, weil die Backups aller Server gleichzeitig ankommen; mit 1 GbE geht es auch und dauert länger',
  pbsWaits:
    'seine Anschlüsse können sich noch ändern, je nachdem ob die beiden Switches als einer arbeiten können',
  switchMust: (ports) => `Muss haben: ${ports}.`,
  switchUsed: (what) => `Davon belegt: ${what}.`,
  askJack: 'Welche Anschlüsse haben die Netzwerkkarten, SFP+ oder RJ45?',
  switchPorts: (ports, switches) =>
    `${switches === 1 ? '' : 'je '}${ports} für die Server (Port für Port auf der Seite „Switches & Kabel“ und im Dokument unter „Switch-Ports“)`,
  switchOthers: (n, switches) =>
    `${n} für Backup-Server, Speicher und Ähnliches${switches === 1 ? '' : ', auf beiden zusammen'}`,
  switchRouter: (n, switches) =>
    `${n} für die Firewall oder den Router${switches === 1 ? '' : ', auf beiden zusammen'}`,
  switchCopper: (n) =>
    `${n} davon sind Kupfer (RJ45): Nimm einen Switch, der auch solche Ports hat, ein Kupfermodul für jeden, oder plane sie auf einem anderen Switch, der sie hat`,
  switchBetween: (n, port) => `dazu ${n} × ${port} zum anderen Switch`,
  switchUplinks:
    'dazu freie Ports für den Weg zu weiteren Switches oder zum Provider, wo es ihn gibt',
  switchEntered: (letter, ports) => `${letter ? `Switch ${letter} mit` : 'mit'} ${ports}`,
  copper: (cat) => `Patchkabel RJ45 Cat ${cat}`,
  dac: (plug, speed) => `DAC-Kabel ${plug}, ${speed}`,
  aoc: (plug, speed) => `Aktives optisches Kabel (AOC) ${plug}, ${speed}`,
  multimode: (plug) => `Glasfaser-Patchkabel ${plug}, Multimode OM4`,
  singlemode: 'Glasfaser-Patchkabel LC, Singlemode OS2',
  use: {
    server: 'Server zum Switch',
    direct: 'Server zum Internet-Router',
    oob: 'Fernwartung (BMCs und Management-Ports)',
    link: 'zwischen zwei Switches',
    own: 'andere Geräte, die du eingesteckt hast',
    peer: 'zwischen Switches, die als einer arbeiten (MLAG/Stacking), Geschwindigkeit nach Angabe des Herstellers',
  },
  device: {
    pbs: () => 'Backup-Server zum Switch',
    veeam: () => 'Veeam-Server zum Switch',
    pdm: () => 'Datacenter Manager zum Switch',
    qdevice: () => 'QDevice zum Switch',
    nas: (id) => `NAS ${id} zum Switch`,
    san: (id) => `SAN ${id} zum Switch`,
    router: () => 'Firewall oder Router zum Switch',
    ups: () => 'Netzwerkkarte der USV zum Switch',
  },
  transceiver: (name) => `Transceiver ${name}`,
  asItsPort: ', passend zum Port, in dem es steckt',
  serverModuleReason: (n) =>
    `${n} in SFP+-Schächte der Server, für RJ45-Kabel; frag nach, ob die Netzwerkkarten sie nehmen`,
  copperModuleReason: (n, name) =>
    `${n} in ${name}, für RJ45-Kabel in seinen Schächten; freigegeben für diesen Switch`,
  transceiverReason:
    'einer an jedem Ende eines Glasfaserkabels; freigegeben für das Gerät, in dem er steckt',
  fcSwitch: (speed) => `Fibre-Channel-Switch, ${speed}`,
  fcSwitchReason: (ports) =>
    `je ${ports} Ports, ein Switch pro Pfadgruppe; nicht nötig, wenn die Server direkt am Array hängen`,
  fcCableReason: 'Fibre Channel: Server und Arrays zu den Switches',
  fcModule: (speed, short) => `${speed} Fibre Channel, ${short ? 'Kurzwelle' : 'Langwelle'}`,
  fcModuleReason: 'für die Fibre-Channel-Switches; HBAs und Arrays bringen ihre meist mit',
  datastore: (tb) => `Datastore ${tb} TB nutzbar`,
  usable: (tb) => `${tb} TB nutzbar`,
  perServer: (n) => `${n} pro Server`,
  ssdClass: {
    consumer: 'Consumer-Klasse',
    enterprise: 'Enterprise-Klasse mit Power-Loss-Protection',
  },
  bootMirror: '2 pro Server, ZFS-Mirror',
  bootSingle: '1 pro Server, ohne Redundanz',
  bootKitReason: '1 pro Server, vom Controller gespiegelt',
  media: { nvme: 'NVMe-SSD', ssd: 'SATA/SAS-SSD', hdd: 'HDD' },
  osd: (media, sizeTb) => `${media}, ${sizeTb} TB (Ceph-OSD)`,
  zfsDisk: (media, sizeTb) => `${media}, ${sizeTb} TB (ZFS-Pool)`,
  localDisk: (media, sizeTb) => `${media}, ${sizeTb} TB (lokaler Speicher)`,
  jackOpen: 'RJ45 oder SFP+: Noch hat niemand gesagt, was die Geräte haben',
  hba: 'direkt angeschlossen (HBA), nicht über einen RAID-Controller',
  osdEven: (perNode) => `${perNode} pro Server`,
  osdServers: (servers) => `auf ${servers} Server${servers === 1 ? '' : 'n'}`,
  switch: 'Switch',
  switchRoutes: 'muss zwischen den VLANs routen: nimm einen Layer-3-Switch',
  switchesRedundant: 'Switch mit MLAG/MC-LAG oder Stacking',
  oobPorts: (n) => `dazu ${n} Port${n === 1 ? '' : 's'} für die Fernwartung (BMCs, Controller)`,
  oobSwitch: 'Switch für die Fernwartung, 1 GbE',
  oobSwitchReason: (ports) =>
    `Fernwartung: ${ports} Port${ports === 1 ? '' : 's'} (BMCs, Speicher-Controller, Switch-Management)`,
  oobWayOut:
    'dazu ein Port, um ihn von eurem Netz aus zu erreichen: Dessen Kabel steht nicht in dieser Liste, denn die Planung sagt noch nicht, wohin es geht',
  alsoAt: (speeds) =>
    `die Karte muss auch mit ${speeds} laufen, so schnell ist der Port des Switches: frag danach`,
  meshReason: (servers) => `Full Mesh: ein Kabel zwischen je zwei der ${servers} Server`,
  fcPorts: (speed) => `Fibre-Channel-HBA-Port, ${speed}`,
  nvmeFcPorts: (speed) => `Fibre-Channel-HBA-Port mit FC-NVMe, ${speed}`,
  sasPorts: (speed) => `SAS-HBA-Port (extern), ${speed}`,
  sasCable: (speed) => `Externes SAS-Kabel (Mini-SAS HD), ${speed}`,
  sasCableReason: 'Eines pro HBA-Port, zu einem Array-Controller; die kurze Maximallänge beachten',
  fcReason: (ports, paths, metro) =>
    `${ports} pro Server für ${paths === 1 ? '1 Pfad' : `${paths} Pfade`} zum SAN${metro ? ', jeder zu beiden Arrays gezont' : ''}`,
  ups: (va) => (va ? `USV, mindestens ${va} VA` : 'USV, Grösse offen'),
  upsOwn: (va) => `USV, ${va} VA`,
  upsReason: (minutes) => `${minutes} Minuten bei voller Last`,
  upsCard: 'Netzwerkkarte für die USV (SNMP)',
  upsCardReason: 'sagt den Servern, wann sie herunterfahren; eine pro USV',
  windowsCores: (edition) => `Windows Server 2025 ${edition}, Core-Lizenz`,
  windowsOpen: (edition) => `Windows Server 2025 ${edition}, Anzahl Core-Lizenzen offen`,
  windowsOpenReason: 'die Kerne pro CPU sind nicht eingetragen',
  windowsByCore: (servers, cores, sets) =>
    `${servers} × ${cores} Kerne${sets > 1 ? ` × ${sets}, einmal pro zwei VMs` : ''}; erhältlich in Paketen zu 2 und 16`,
  windowsByVm: (vms, cores) =>
    `${vms === 1 ? '1 VM' : `${vms} VMs`} × ${cores} virtuelle Kerne; braucht ein Abonnement oder Software Assurance`,
  cal: (type, rds) =>
    `Windows Server 2025 ${rds ? 'RDS-' : ''}CAL, ${type === 'user' ? 'Benutzer' : 'Gerät'}`,
  calOpen: 'Zugriffslizenzen (CAL) für Windows Server',
  calOpenReason: 'eine pro Benutzer oder Gerät: noch hat niemand gesagt, wie viele',
  calReason: 'eine pro Benutzer oder Gerät, das einen Windows-Server nutzt',
  rdsReason: 'für Remotedesktops, zusätzlich zur CAL',
  manager: 'Server für den Proxmox Datacenter Manager, 2 Kerne, 4 GB RAM, zwei Disks ab 40 GB',
  managerReason: 'alle Cluster auf einen Blick; keine eigene Lizenz nötig',
  qdevice: 'QDevice-Host',
  qdeviceReason:
    'zusätzliche Stimme im Cluster; jede kleine Linux-Maschine ausserhalb des Clusters',
  firewall: (speed) => `Firewall, Netzwerkports mit ${speed}`,
  firewallReason: (networks) =>
    `verbindet ${networks === 1 ? '1 Netz' : `${networks} Netze`} mit dem Internet, braucht also VLANs und genug Durchsatz mit eingeschalteten Regeln`,
  firewallPair:
    'zwei vom selben Modell, weil eine die andere ablöst; beide brauchen einen Port zum Internetanschluss, über einen kleinen Switch oder ein VLAN',
  pbs: 'Proxmox Backup Server',
  pbsDedicated: 'eigener Server mit eigenen Disks',
  pbsRemote: 'am entfernten Standort',
  pbsNeeds: (ram) =>
    `mindestens 4 Kerne und ${ram} GB RAM; SSDs, oder Festplatten mit zwei SSDs daneben für das Verzeichnis; kein RAID-Controller`,
  notThere: (storages) => `den Speicher ${storages} hat kein Server`,
  designOnly: (what) =>
    `Gezählt nach der Planung. Das letzte Lesen der Server sagt etwas anderes: ${what}.`,
  othersHave: (ports) => `die laufenden Server haben ${ports}`,
  askLikeOthers: (ports) => `Die laufenden Server haben ${ports}. Soll der neue dasselbe haben?`,
  pbsBmc: 'Fernwartung (iDRAC, iLO oder IPMI) mit Bildschirm und virtueller CD',
  veeam: 'Veeam-Backup-&-Replication-Server',
  veeamReason: 'betreibt Veeam und seine Proxmox-VE-Worker-VMs',
  dualNics: 'zwei NICs, eine pro Switch',
  mixedPorts:
    'so wie die Switches sie haben, eingetragen hat es niemand; zwei gleiche sind leichter zu bekommen: Änder es unter Netzwerk → Switches & Kabel',
  hostPorts: (ports) => `mit ${ports} für das Netzwerk`,
  switchOther: (there, asOne) =>
    `der andere ist schon da (${there})${asOne ? '; beide müssen miteinander als einer arbeiten können: bitte beim Hersteller klären, ob dieses Modell das mit dem kann, der schon da ist' : ''}`,
  cableUnfit: (n) =>
    `noch nicht bestellen: ${n === 1 ? 'eines passt' : `${n} passen`} in keinen Port des Switches, er hat dort RJ45`,
  bothSwitches: 'Ports an beiden Switches',
  offsite: 'Externes Backup-Ziel',
  offsiteReason: 'zweiter PBS oder Speicher für die externe Kopie',
  san: 'SAN mit 2 Controllern',
  nas: 'NAS',
  twoControllers: 'mit zwei Controllern',
  sharedReason: 'gemeinsamer Speicher für die VM-Disks',
  forStorage: (id, reason) => `${id}: ${reason}`,
  localZfs: 'Disk-Satz für einen lokalen ZFS-Pool (einer pro Server)',
  localDir: 'Disk-Satz für ein lokales Verzeichnis (einer pro Server)',
  localLvm: 'Disk-Satz für lokales LVM-thin (einer pro Server)',
  localReason: (holds) => `${holds}; nicht geteilt, pro Server bemessen`,
  sanMetroReason: (feature) => `zwei Arrays gespiegelt mit ${feature}, eines pro Raum`,
  metroOther: 'Metro-Spiegelung',
  metroWitness: 'Witness für die gespiegelten Arrays',
  metroWitnessReason:
    'in einem dritten Raum: entscheidet, welches Array weiterläuft, wenn die Spiegelverbindung ausfällt',
  subscription: (product, tier) => `${product} ${tier}, Subscription für 1 Jahr`,
  perSocket: (servers, cpus) =>
    `eine pro CPU-Sockel: ${servers} Server${cpus === null ? '' : ` × ${cpus}`}`,
  perBackupServer: 'eine pro Backup-Server',
  listPrice: (price, all) =>
    `${all ? 'je ' : ''}${price} pro Jahr, Listenpreis ohne MwSt.${all ? `; ${all} insgesamt` : ''}`,
  sales: {
    servers: 'Server',
    upgrades: (n) => `davon ${n} zum Aufrüsten von Servern, die wir schon haben`,
    serversCluster: (n) => `für Proxmox VE (Linux); ${n} Server bilden einen Cluster`,
    serversSingle: 'für Proxmox VE (Linux)',
    serverHeight: (units) =>
      `höchstens ${units} ${units === 1 ? 'Höheneinheit' : 'Höheneinheiten'} hoch`,
    shelfReason: 'für den Mini-PC',
    notEntered: 'noch nicht entschieden',
    switchPorts: (ports, switches) => `${switches === 1 ? '' : 'je '}${ports} für die Server`,
    mixedPorts: 'zwei gleiche gehen auch und sind leichter zu bekommen: dann bitte nachfragen',
    bootMirror: 'für das Betriebssystem; per Software gespiegelt, kein RAID-Controller',
    bootSingle: 'für das Betriebssystem',
    bootKitReason: 'für das Betriebssystem; vom eigenen Controller gespiegelt',
    osd: (media, sizeTb) => `${media}, ${sizeTb} TB`,
    zfsDisk: (media, sizeTb) => `${media}, ${sizeTb} TB`,
    localDisk: (media, sizeTb) => `${media}, ${sizeTb} TB`,
    osdEven: () => 'für die Daten; direkt angeschlossen (HBA), nicht über einen RAID-Controller',
    osdServers: () => 'für die Daten; direkt angeschlossen (HBA), nicht über einen RAID-Controller',
    device: {
      pbs: () => 'Backup-Server zum Switch',
      veeam: () => 'Veeam-Server zum Switch',
      pdm: () => 'Verwaltungsserver zum Switch',
      qdevice: () => 'Mini-PC zum Switch',
      nas: () => 'NAS zum Switch',
      san: () => 'SAN zum Switch',
      router: () => 'Firewall oder Router zum Switch',
      ups: () => 'Netzwerkkarte der USV zum Switch',
    },
    manager: 'Kleiner Server für die zentrale Verwaltung, 2 Kerne, 4 GB RAM, zwei Disks ab 40 GB',
    managerReason: 'zeigt alle Cluster an einem Ort',
    qdevice: 'Mini-PC oder kleiner Server',
    qdeviceReason: 'für Linux; hat die entscheidende Stimme im Cluster',
    pbs: 'Server für Backups (Proxmox Backup Server)',
    datastore: (tb) => `${tb} TB nutzbar`,
    oobSwitchReason: (ports) => `für die Fernwartung: ${ports} Port${ports === 1 ? '' : 's'}`,
    offsiteReason: 'ein zweiter Backup-Server oder Speicher an einem anderen Ort',
    forStorage: (_id, reason) => reason,
  },
  document: {
    exactHead: 'Genau dieses',
    exactly: 'genau dieses, kein gleichwertiges',
    title: 'Anfrage für eine Offerte',
    project: 'Projekt',
    to: 'An',
    critical: (what) => `Noch nicht bestellen, die Planung wird noch geändert: ${what}`,
    customer: 'Kunde',
    company: 'Erstellt von',
    date: 'Datum',
    contact: 'Kontakt',
    address: 'Lieferadresse',
    deliverBy: 'Lieferung bis',
    note: 'Hinweis',
    titleAgreed: 'Bestellung',
    guideAgreed: (money) =>
      `Wir bestellen die folgenden Teile zu den vereinbarten Preisen, je für ein Stück in ${money}. Eine Zeile ohne Preis ist noch zu bestätigen.`,
    titlePrices: 'Teile mit Preisen',
    about: 'Für',
    rest: (what) => `${what}: was in der Bestellung fehlt`,
    openOwn: 'Noch offen',
    money: (currency, vat) =>
      `${currency || 'Ihrer Währung (bitte angeben)'}${vat === 'open' ? '' : vat === 'with' ? ', mit MWST' : ', ohne MWST'}`,
    prices: 'Preise in',
    guide: (money) =>
      `Jede Zeile sagt, was gebraucht wird. Die Spalten für Artikelnummer und Preis sind zum Ausfüllen: der Preis pro Stück in ${money}.`,
    guidePrices: (money) =>
      `Für die eigene Firma, nicht für einen Händler: die in StrataProx eingetragenen Preise, je pro Stück, in ${money}. Was keinen hat, fehlt in den Summen.`,
    check:
      'Bitte beim Hersteller prüfen, ob die Teile zusammenpassen, z. B. mit dessen Konfigurator.',
    open: 'Noch offen: Bitte sagen Sie es in Ihrer Offerte, oder fragen Sie uns',
    servers: (n) => (n === 1 ? '1 Server mit' : `${n} gleiche Server, zusammen`),
    serversOf: (type, n) =>
      `Servertyp ${type}: ${n === 1 ? '1 Server mit' : `${n} gleiche Server, zusammen`}`,
    parts: 'Teile für Server, die schon da sind',
    changeParts: 'Server und Teile',
    own: 'Weiteres',
    each: (n) => `${n} pro Server`,
    model: 'Modell',
    columns: {
      pos: 'Nr.',
      count: 'Anzahl',
      each: 'Pro Server',
      item: 'Was gebraucht wird',
      model: 'Modell',
      purpose: 'Wofür',
      swap: 'Alternativen',
      article: 'Artikelnr.',
      price: 'Stückpreis',
      total: 'Total',
    },
    sum: 'Einmalig',
    sumYearly: 'Pro Jahr',
    swap: {
      any: 'alles, was passt',
      equivalent: 'Gleichwertiges geht',
      exact: 'genau dieses',
    },
    gaps: {
      load: 'Noch niemand hat gesagt, welche VMs laufen sollen: Ob die Server gross genug sind, ist offen.',
      dataClass:
        'Die Klasse der SSDs für die VMs ist offen: Consumer oder Enterprise mit Power-Loss Protection?',
      subscription:
        'Ob Subscriptions für Proxmox gewünscht sind, und welche Stufe, ist noch nicht entschieden.',
      rack: 'Schienen, Stromkabel und Steckerleisten sind nicht in dieser Liste: Niemand hat gesagt, ob es ein Rack gibt.',
    },
    page: 'Seite',
    disclaimer:
      'Mengen und Beschreibungen stammen aus der Planung; ohne Gewähr auf Vollständigkeit.',
  },
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { change as en } from '../../en/engine/change.ts';
import type { Translation } from '../../types.ts';
import { storage } from '../storage.ts';

const ex = storage.step.extra;
const contentNames = (list: readonly (keyof typeof ex.contents)[]) =>
  list.map((c) => ex.contents[c]).join(', ');
const kindName = (kind: string, primary: Record<string, string>) =>
  (ex.kinds as Record<string, string>)[kind] ?? primary[kind] ?? kind;

export const change: Translation<typeof en> = {
  before: {
    backup: {
      title: 'Sicherstellen, dass jeder Gast ein frisches Backup hat',
      detail:
        'Eine Änderung an einem laufenden Cluster kann schiefgehen. Prüfen, dass kein Gast ohne Backup-Job ist, den Backup-Job jetzt einmal ausführen (Rechenzentrum → Backup, Knopf „Jetzt ausführen“) und prüfen, dass er ohne Fehler endete.',
      notBackedUp: '# Gäste, die kein Backup-Job abdeckt: sollten keine sein',
    },
    health: {
      title: 'Vor dem Start prüfen, dass der Cluster gesund ist',
      detail: (ceph, ha) =>
        `Nur von einem gesunden Cluster aus beginnen: jeder Server im Quorum${ceph ? ', Ceph ohne Warnungen' : ''}${ha ? ', kein HA-Dienst im Fehlerzustand' : ''}. Was nicht stimmt, zuerst beheben.`,
      quorum: '# Quorate: Yes, und jeder Server aufgeführt',
      ceph: '# HEALTH_OK',
      ha: '# kein Dienst im Zustand „error“',
      pool: '# auf jedem Server: all pools are healthy',
      poolIll: '# auf jedem Server: nur der Pool der Disk, die ersetzt wird, darf erscheinen',
      poolKnown: (pools, ill) =>
        `# auf jedem Server: ${ill ? 'neben dem der Disk, die ersetzt wird, ' : ''}darf nur erscheinen, was schon bekannt ist: ${pools}`,
    },
    failed: {
      whereNow: '# jeden auf dem Server, auf dem er jetzt läuft:',
      backup: (server, unsaved = '') =>
        `Bis das Teil ersetzt ist, kostet ein weiterer Ausfall mehr als sonst. Prüfen, dass kein Gast ohne Backup-Job ist und dass das letzte Backup jedes Gastes ohne Fehler endete.${server ? ' Vom ausgefallenen Server lassen sich jene wieder sichern, die jetzt anderswo laufen; für die übrigen zählt das letzte Backup.' : ''}${unsaved && ` Diese haben keines, oder ihr letztes schlug fehl: Sichere sie jetzt: ${unsaved}.`}`,
      title: 'Prüfen, dass sonst nichts kaputt ist',
      detail:
        'Das Teil, das ersetzt wird, kann sich hier zeigen, und der Cluster gilt dann nicht als gesund. Alles andere muss es sein. Was sonst nicht stimmt, zuerst beheben.',
      waits: (changes) =>
        `Bekannt, und danach an der Reihe: worum es in ${changes} geht. Hier trotzdem weitermachen.`,
      quorum: (host) => `# Quorate: Yes, und jeder Server ausser ${host} aufgeführt`,
      noMajority: '# Quorate: No ist hier zu erwarten: einer von zwei Servern hat keine Mehrheit',
      cephDisk: '# HEALTH_WARN ist zu erwarten: nur die Disk, die ersetzt wird, darf „down“ sein',
      cephServer: (host) =>
        `# HEALTH_WARN ist zu erwarten: nur die Disks und der Monitor von ${host} dürfen fehlen`,
      ha: (host) => `# nur ${host} fehlt; kein Dienst im Zustand „error“`,
    },
  },
  after: {
    health: {
      title: 'Nach der Änderung prüfen, dass der Cluster gesund ist',
      detail: (servers) =>
        `Dieselben Prüfungen wie vor der Änderung, für ${servers === 1 ? 'den einen Server' : `alle ${servers} Server`}. Nach geänderten Disks oder Servern braucht Ceph eine Weile zum Umverteilen: auf HEALTH_OK warten.`,
      nodes: '# alle geplanten Server und keine anderen',
    },
    verify: {
      title: 'Den Cluster mit der Planung vergleichen',
      detail:
        'Die Server oben mit „StrataProx prüfen lassen“ neu lesen: Das vergleicht sie Verbindung für Verbindung mit dem Ziel.',
    },
    finish: {
      title: 'Die Änderung in StrataProx abschliessen',
      detail:
        'Läuft der Cluster so, wie das Ziel sagt, die Änderung abschliessen (Schaltfläche oben): Das Ziel bleibt dein Projekt, und das Projekt, wie es vorher war, bleibt als eigener Eintrag erhalten, zum Nachsehen oder Vergleichen.',
    },
  },
  createCluster: {
    title: (cluster, host) => `Den Cluster ${cluster} auf ${host} anlegen`,
    detail:
      'Der einzelne Server wird das erste Mitglied eines Clusters. Seine Gäste bleiben, wo sie sind; die Server, die beitreten, dürfen keine Gäste haben.',
  },
  maintenance: {
    net: (subnet, vlan) => `# das Netz: ${subnet}, ${vlan === null ? 'ungetaggt' : `VLAN ${vlan}`}`,
    gateway: (ip) => `# das Gateway: ${ip}`,
    noGateway: '# das Gateway: noch keines; in der Planung routet niemand dieses Netz',
    line: (device, from, to) => `# ${device}: ${from} → ${to}`,
    unknown: 'die Adresse, die es hat',
    open: 'eine neue (trag sie unter Netzwerk → Adressen ein)',
  },
  haGuests: {
    title: 'Ändern, wen die Hochverfügbarkeit überwacht',
    detail:
      'Diese Gäste kommen unter HA oder verlassen es; was läuft, läuft weiter. Führ das auf irgendeinem Server aus.',
  },
  addServer: {
    secureTitle: (host) => `${host} wie die anderen Server absichern`,
    secureDetail:
      'Die Sicherheitseinstellungen, die der Cluster schon hat, für den neuen Server. Jede Zeile auf ihm ausführen; die SSH-Schlüssel der Admins kamen mit dem Cluster.',
    bridgesOnly: (bridges) =>
      `Sein Einrichtungsskript richtet ${bridges} ein, was keiner der laufenden Server hat. Eine VM daran könnte auf keinen anderen Server verschoben werden: Richt es auf allen Servern ein, oder nimm es zuerst aus der Planung.`,
    portsOnly: (ports) =>
      `Die laufenden Server haben andere Ports, als die Planung sagt: ${ports}. Vergleich den neuen mit ihnen, bevor du ihn verkabelst.`,
    prepareTitle: (host) => `${host} vorbereiten`,
    prepareDetail: (host) =>
      `1. Verkabel ${host} wie unten: seine Zeilen aus dem Switch-Port-Plan.\n2. Installier Proxmox VE direkt am Server: von einem USB-Stick mit der ISO, am Bildschirm oder über die Fernwartung. Gleiche Version, Name und Adresse gemäss Plan. Die Antworten für eine automatische Installation stehen unten.\n3. Kopier sein Einrichtungsskript darauf (ebenfalls unten), und führ es einmal ohne und einmal mit \`--apply\` aus.\n\nEr tritt dem Cluster leer bei: keine Gäste darauf.`,
    portsTitle: (host) => `Switch-Ports für ${host}`,
    portsFree:
      'Niemand hat eingetragen, welches Kabel in welchem Port des Switches steckt: Nimm für jedes einen freien Port der richtigen Art, schreib auf, welcher es ist, und lass die Kabel, die schon stecken, in Ruhe.',
    portsAbsent: (host, ports) =>
      `Geplant und auf ${host} nicht gelesen: ${ports}. Was nur geplant ist, steht nicht in der Tabelle. Hat der neue Server sie auch nicht, nimm sie zuerst aus der Planung, sonst bricht sein Skript bei ihnen ab; hat er sie, steck sie ein, wie die Planung es sagt.`,
    portsBack:
      'Niemand hat eingetragen, welches Kabel in welchem Port des Switches steckt: Steck jedes wieder dorthin, wo es war, und schau dir die Beschriftungen an, bevor du eines ziehst.',
    title: (host) => `${host} dem Cluster hinzufügen`,
    detail: (host, first) =>
      `Den Beitritt auf ${host} ausführen. Er fragt nach dem root-Passwort von ${first} und übernimmt die Cluster-Konfiguration; danach erscheint ${host} in der Weboberfläche jedes Servers.`,
    join: (first) => `# auf dem neuen Server; fragt nach dem root-Passwort von ${first}`,
  },
  cephAdd: {
    mgr: '# auch einen Manager, damit ein anderer übernehmen kann',
    title: (hosts) => `${hosts} behutsam zu Ceph hinzufügen`,
    detail:
      'Zuerst jedes neue OSD anlegen, mit angehaltenem Umverteilen, dann Ceph die Daten einmal verschieben lassen. Während es verschiebt, geht der Disk-Verkehr der Gäste vor (mClock-Profil high_client_ops); danach gilt wieder die Vorgabe. Das Verschieben kann Stunden dauern; der Cluster bleibt die ganze Zeit nutzbar.',
    release: (name) =>
      `# muss ${name} melden; sonst unten nach --version die gemeldete Version einsetzen`,
    pause: '# noch keine Daten verschieben: zuerst jedes neue OSD anlegen',
    onHost: (host) => `# auf ${host}:`,
    mon: '# auch einen Monitor, da der Cluster weniger als drei hat',
    osd: (count, size) => `# einmal pro OSD-Disk: ${count} × ${size}`,
    anyFirst: '# auf einem beliebigen Server:',
    anyServer: '# dann auf einem beliebigen Server:',
    clientsFirst: '# Gäste vor der Wiederherstellung, solange Daten wandern',
    resume: '# jetzt verschiebt Ceph Daten auf die neuen OSDs',
    watch: '# wiederholen bis HEALTH_OK; ceph progress zeigt den Fortschritt',
    reset: '# erst wenn ceph -s wieder HEALTH_OK meldet: zurück zum Vorgabe-Profil',
  },
  shared: {
    nextTo:
      'Er kommt neben den alten Speicher, unter eigenem Namen: die Gäste laufen auf dem alten weiter, bis sie umziehen.',
    newStorage: 'Ein neuer Speicher neben dem, den die Gäste jetzt nutzen: noch zieht nichts um.',
    checkTitle: (name) => `${name} auf jedem Server prüfen`,
    checkDetail:
      'Jeder Server muss den neuen Speicher als aktiv sehen, bevor ein Gast darauf umzieht; ein Server ohne ihn könnte diese Gäste nicht ausführen.',
    active: '# Status: active, mit seiner Grösse',
    onHost: (host) => `# auf ${host}:`,
    pathsTitle: (from, to) => `SAN-Pfade: ${from} → ${to}`,
    pathsDetail:
      'Die Pfade zuerst am SAN und in der Fabric anschliessen oder entfernen (Kabel, Zoning, Target-Portale); multipathd übernimmt sie selbst. Die Gäste laufen die ganze Zeit weiter.',
    paths: (n) => `# ${n} Pfade pro LUN, jeder active ready running`,
  },
  extra: {
    room: (tb) => `# muss mehr frei haben als ${tb}`,
    checkDetail:
      'Jeder Server muss ihn als aktiv sehen, bevor etwas darauf kommt; ein Server ohne ihn könnte Gäste mit Disks darauf nicht ausführen.',
    copiesOffTitle: 'Die VMs nicht mehr auf einen anderen Server kopieren',
    copiesOffDetail:
      'Die Replikations-Jobs fallen weg und mit ihnen die Kopien auf den anderen Servern. Danach liegen die VMs nur noch auf dem Server, auf dem sie laufen: HA kann sie nicht woanders starten.',
    markTitle: (id) => `Neue VMs kommen ab jetzt auf ${id}`,
    markDetail: (from) =>
      `Auf den Servern ändert sich nichts: Beide Speicher sind da. StrataProx schlägt für neue VMs diesen vor. Die Gäste auf ${from} bleiben, wo sie sind.`,
    contentTitle: (id) => `Ändern, was ${id} hält`,
    contentDetail:
      'Nichts wird verschoben: Proxmox VE bietet den Speicher ab jetzt nur für anderen Inhalt an.',
    contentDetailDropped:
      'Zuerst sicherstellen, dass vom Inhalt, den er abgibt, nichts mehr darauf liegt (umziehen wie bei einem entfernten Speicher), dann die Inhaltstypen ändern.',
    nothingLeft: '# nichts mehr übrig',
    spreadTitle: (id, host) => `${id} auf ${host} einrichten`,
    spreadDetail: (id, host) =>
      `Den Speicher ${id} gibt es schon auf einem anderen Server. ${host} bekommt dafür eigene Disks: Es wird nichts von selbst kopiert. Nenn nur Disks, die leer sind.`,
    spreadList: (id) => `# ab jetzt sucht Proxmox VE ${id} auf diesen Servern`,
    spreadLook: '# auch auf diesem Server „active“',
    growTitle: (pool, host) => `Grössere Disks in ${pool} auf ${host} einbauen`,
    growBroken:
      'Der Pool hat schon eine Disk verloren. Beginn mit dieser: Bis sie ersetzt ist, kann das Entfernen einer weiteren alles darauf kosten.',
    growDetail: (disks) =>
      `Der Pool läuft weiter. Alle ${disks} Disks werden getauscht, eine nach der anderen, und die nächste erst, wenn der Pool wieder gesund ist; das Kopieren dauert pro Disk Stunden, oft einen Tag. Der Platz wächst mit der letzten. Hab vorher ein frisches Backup von allem darauf.`,
    growLook: '# überall „ONLINE“, sonst zuerst, was nicht stimmt',
    growLookSick: '# überall „ONLINE“, ausser bei der Disk, die schon als defekt bekannt ist',
    growAlready: 'schon grösser',
    growUnsaved: (guests) => `Darauf ohne brauchbares Backup: ${guests}.`,
    growExpand: '# nach der letzten Disk nimmt er sich den neuen Platz selbst',
    growNames: '# die Namen der Disks, mit ihren Seriennummern',
    growOutdated: (read, now) =>
      `Das letzte Lesen ist von vor den Disks mit ${now}, es nennt noch jene mit ${read}: Lies zuerst die Server, dann stehen hier ihre Namen und Seriennummern.`,
    growCount: (done, all) => `${done} von ${all} Disks sind getauscht, wie zuletzt gelesen`,
    growEach: (disks) => `die Zeilen von hier bis „status“ einmal für jede der ${disks} Disks:`,
    growSwap:
      'die alte Disk nach ihrer Seriennummer herausnehmen, die neue einsetzen, ihren Namen nachschlagen',
    growWait: '# auf „resilvered … with 0 errors“ und ONLINE warten, dann die nächste Disk',
    growLast: 'nach der letzten:',
    growDone: '# SIZE ist gewachsen; sonst: zpool online -e mit dem Namen jeder Disk',
    pathsTitle: (id, from, to) => `Pfade zu ${id}: ${from} → ${to}`,
    usesTitle: (id) => `Finden, was ${id} noch nutzt`,
    usesDetail:
      'Bevor er geht: alles, was darauf liegt, die Gäste, deren Konfiguration ihn nennt (Disks, ein eingelegtes ISO-Image), und die Backup-Jobs, die darauf schreiben. Die nächsten Schritte ziehen alles davon um.',
    everything: '# alles darauf: Disks, ISO-Images, Vorlagen, Backups',
    guests: '# Gäste mit einer Disk oder einem ISO-Image darauf',
    jobs: '# Backup-Jobs, die darauf schreiben',
    filesTitle: (id) => `ISO-Images und Vorlagen von ${id} wegbringen`,
    filesDetail: (to) =>
      to
        ? `Was noch gebraucht wird, nach ${to} kopieren (in den Pfad, den pvesm path zeigt), und ISO-Images auswerfen, die Gäste noch von dort eingelegt haben.`
        : 'Kein anderer Speicher hält ISO-Images oder Vorlagen: Was noch gebraucht wird, zuerst anderswohin kopieren, und ISO-Images auswerfen, die Gäste noch von dort eingelegt haben.',
    fileList: '# die Dateien darauf',
    eject: '# einmal je VM mit einem ISO-Image von dort',
    target: '# wohin die kopierte Datei kommt',
    noneLeft: '# kein Gast nennt ihn mehr',
    backupsTitle: (id, to) => `Backups nach ${to} statt nach ${id} schreiben`,
    backupsDetail:
      'Jeden Backup-Job auf den anderen Speicher umstellen und dort ein Backup laufen lassen, bevor dieser geht. Die alten Backups gehen mit ihm: ihn behalten, bis sie abgelaufen sind, oder die nötigen kopieren.',
    perJob: '# einmal je Backup-Job',
    oldBackups: '# die alten Backups: behalten oder kopiert?',
    cephDf: (pool) => `# ${pool}: STORED 0`,
    cephStays: '# Ceph selbst (OSDs, Monitore) bleibt',
    unmap: '# danach die LUN auf dem Array freigeben',
    saveTitle: (id) => `Retten, was sonst noch in ${id} liegt`,
    saveDetail: (hosts) =>
      `Proxmox VE zeigt nur seine eigenen Disks und Dateien. Was jemand daneben abgelegt hat, etwa einen freigegebenen Ordner, liegt auf ${hosts} und sonst nirgends, und der nächste Schritt löscht es endgültig. Schau nach, frag, wem es gehört, kopier auf einen anderen Speicher, was noch gebraucht wird, und schau die Kopie an. Hak das erst ab, wenn niemand mehr etwas davon braucht.`,
    unmounts: '# die Dateien bleiben auf der Disk',
    stillUsed: 'HALT: Darauf liegen noch Disks von Gästen',
    freesDisks: '# gibt seine Disks frei',
    removeDetail: {
      ceph: 'Erst wenn nichts mehr darauf liegt. Pool und Speicher gehen; Ceph selbst (OSDs, Monitore) bleibt, bis du es bewusst entfernst.',
      local:
        'Erst wenn nichts mehr darauf liegt. Der Speicher verlässt Proxmox VE, dann löscht jeder Server seinen Pool, was die Disks freigibt.',
      shared:
        'Erst wenn nichts mehr darauf liegt. Der Speicher verlässt Proxmox VE; die Daten auf dem SAN oder NAS bleiben, bis du sie dort löschst.',
    },
    goneTitle: (id) => `Prüfen, dass ${id} überall weg ist`,
    goneDetail: 'Kein Server führt ihn mehr, damit nichts versehentlich darauf landet.',
    nothing: '# keine Ausgabe',
  },
  cephApart: {
    title: 'Ceph abbauen, bevor sein Netz wegfällt',
    detail:
      'Auf Ceph liegt nichts mehr, aber seine Monitore und OSDs laufen noch, und die nächsten Schritte nehmen das Netz weg, über das sie sprechen. Das löscht die Disks von Ceph. Soll Ceph für etwas anderes bleiben, halte hier an und behalte sein Netz in der Planung.',
    empty: '# STORED 0 in jedem Pool; sonst hier anhalten',
    monitors: '# dann die Monitore, einer nach dem anderen, auch der letzte:',
    server: 'Server',
    purge: '# auf jedem Server: seine Einstellungen und Schlüssel',
  },
  retire: {
    newDisks:
      'Nur auf neuen Disks: nie auf denen, auf denen die Gäste noch laufen, denn das Löschen (zap) zerstört, was darauf ist.',
    title: (from) => `${from} ausser Betrieb nehmen`,
    detail: {
      ceph: 'Erst wenn kein Gast mehr darauf ist. Der Pool und sein Speicher gehen; Ceph selbst (OSDs, Monitore) bleibt, bis du es bewusst entfernst (pveceph osd destroy, pveceph mon destroy, pveceph purge), was seine Disks freigibt.',
      zfs: 'Erst wenn kein Gast mehr darauf ist. Der Speicher wird abgeschaltet, nicht gelöscht: sein Pool ist der Boot-Pool der Server (rpool), der bleibt.',
      local:
        'Erst wenn kein Gast mehr darauf liegt. Proxmox VE nutzt ihn nicht mehr für Gäste; die Disks bleiben, wie sie sind, es wird nichts gelöscht.',
      zfsOwn:
        'Erst wenn kein Gast mehr darauf liegt. Der Speicher verlässt Proxmox VE. Der Pool und seine Disks bleiben, wie sie sind; um die Disks wiederzuverwenden, den Pool auf jedem Server von Hand löschen (zpool destroy), was alles darauf löscht.',
      shared:
        'Erst wenn kein Gast mehr darauf ist. Der Speicher verlässt Proxmox VE; die Daten auf dem SAN oder NAS bleiben, bis du sie dort löschst.',
    },
    empty: '# nichts mehr übrig',
    cephDf: (pool) => `# ${pool}: STORED 0`,
    noJobs: '# kein Replikationsjob mehr',
    zfsOwnKeep: '# der Pool auf jedem Server bleibt',
    zfsKeep: '# für Gäste aus; der Pool bleibt',
    vg: '# auf einem Server: die LUN ist danach frei',
    lun: '# auf jedem Server: danach die LUN am SAN abmelden und ihre WWID entfernen (multipath -w <WWID>)',
    nvmeDisconnect:
      '# auf jedem Server; danach seine Zeilen in /etc/nvme/discovery.conf löschen (TCP, RoCE)',
    nvmeGone: '# das Subsystem ist weg; danach den Namespace auf dem Array abmelden',
    nas: '# der Export auf dem NAS bleibt: dort löschen, wenn er nicht mehr gebraucht wird',
  },
  moves: {
    listTitle: (from) => `Die Gäste auf ${from} auflisten`,
    listDetail:
      'StrataProx kennt deine Gäste nicht mit ID: diese zwei Listen zeigen, welche Gäste Disks auf dem alten Speicher haben, ob jeder eine VM oder ein Container ist und wo er läuft. Im nächsten Schritt einen nach dem anderen verschieben.',
    listKnown:
      'Laut Planung haben diese Gäste Disks auf dem alten Speicher. Die zwei Listen zeigen, was wirklich da ist, ob jeder eine VM oder ein Container ist und wo er läuft. Im nächsten Schritt einen nach dem anderen verschieben.',
    volumes: '# jede Disk auf dem alten Speicher, mit ihrer VMID',
    which: '# qemu = VM, lxc = Container, und der Server, auf dem jeder läuft',
    guestTitle: (from, to) => `Jeden Gast von ${from} nach ${to} verschieben`,
    guestDetail:
      'Ein Gast nach dem anderen, auf dem Server, auf dem er läuft: eine VM zieht im laufenden Betrieb um, ein Container hält dafür an. Die alte Kopie bleibt bis zum Aufräumschritt als ungenutzte Disk, ein misslungener Umzug kostet also nichts: der Gast läuft weiter vom alten Speicher. Jeden Gast prüfen, bevor der nächste kommt.',
    jobs: '# die Replikationsjobs: einer pro Gast',
    jobDelete:
      '# bevor seine Disks ZFS verlassen; entfernt auch sein Replikat auf dem anderen Server',
    vm: '# eine VM:',
    disks: '# ihre Disks auf dem alten Speicher: scsi0, virtio1, efidisk0 …',
    perDisk: '# einmal pro Disk; die VM läuft weiter',
    check: '# jede Disk auf dem neuen Speicher, und der Gast funktioniert',
    ct: '# ein Container:',
    perVolume: '# rootfs, mp0 …: einmal pro Volume',
    jobCreate: '# wieder Replikation, jetzt von den neuen ZFS-Disks',
    cleanupTitle: (from) => `Die alten Kopien auf ${from} freigeben`,
    cleanupDetail:
      'Erst wenn jeder Gast vom neuen Speicher läuft und geprüft ist: bis dahin sind die alten Kopien der Weg zurück. Jeder Gast führt seine alten Disks als unused0, unused1 …; sie zu entfernen, gibt den Platz frei.',
    left: '# was auf dem alten Speicher übrig ist',
    unlink: '# einmal pro ungenutzter Disk: entfernt sie vom alten Speicher',
    empty: '# jetzt leer',
  },
  replicas: {
    title: (from, to) => `Ceph: ${from} → ${to} Kopien jedes Objekts`,
    detail: (more) =>
      more
        ? 'Ceph schreibt die zusätzliche Kopie jedes Objekts, während die Gäste weiterlaufen, ihr Disk-Verkehr zuerst. Das kann Stunden dauern und braucht den Platz, den die Prüfung oben ermittelt hat; der Cluster bleibt die ganze Zeit nutzbar.'
        : 'Ceph löscht eine Kopie jedes Objekts: schnell, und es macht Platz frei, aber der Pool übersteht danach nur noch eine verlorene Kopie, bevor er nicht mehr schreibt.',
    df: (to) =>
      `# MAX AVAIL des Pools muss seine STORED-Daten ${to === 3 ? 'noch einmal zur Hälfte' : 'noch einmal'} fassen`,
    pools: '# jeder Pool und seine Grösse; .mgr kann bleiben, wie er ist',
    otherPools: '# dieselben zwei Zeilen für jeden weiteren Pool, den du angelegt hast',
    check: (to) => `# size: ${to}`,
    tight:
      'Die Platzprüfung hat die Daten über der empfohlenen Füllung gefunden: Ceph heilt nach einem Ausfall womöglich nicht vollständig, bis mehr Disks dazukommen.',
    refusedTitle: (to) => `Noch nicht möglich: ${to} Kopien`,
    refused:
      'Mit so vielen Kopien kämen die Daten über die Full-Ratio von Ceph (95 %), und dort schreibt Ceph nicht mehr. Zuerst Disks oder Server im Ziel ergänzen, oder die Kopien lassen, wie sie sind.',
  },
  qdevice: {
    removeForNowTitle: 'Das QDevice vorübergehend entfernen',
    removeForNowDetail:
      'Server treten dem Cluster bei oder verlassen ihn. Mit eingerichtetem QDevice wird das nicht unterstützt: es zuerst entfernen und nach der Änderung der Mitglieder wieder einrichten (ein Schritt weiter unten).',
    removeTitle: 'Das QDevice entfernen',
    removeDetail: (odd) =>
      `Das Ziel hat kein QDevice. ${odd ? 'Mit einer ungeraden Anzahl Server behält der Cluster seine Mehrheit auch ohne.' : 'Mit einer geraden Anzahl Server darf dann nicht mehr die Hälfte ausfallen: Was das heisst, sagt die Prüfung.'} Schalte danach corosync-qnetd auf dem Witness-Host ab oder behalte es für einen anderen Cluster.`,
    byHand:
      'pvecm qdevice remove verweigert, solange ein Server aus ist, deshalb wird der Eintrag von Hand aus corosync.conf entfernt. Hat der Cluster zwei Server, fehlt dem verbliebenen die Mehrheit, sobald die Datei an ihrem Platz ist: Führ die nächste Zeile sofort aus.',
    byHandEdit:
      '# in quorum { }: den ganzen Block device { } löschen; config_version um eins erhöhen',
    byHandEvery: '# auf jedem Server, der noch läuft:',
    byHandStatus: '# jede Verbindung zu den Servern, die noch laufen, steht',
    setupAgainTitle: 'Das QDevice wieder einrichten',
    setupTitle: 'Das QDevice einrichten',
    setupDetail: (witness) =>
      `Der Zeuge unter ${witness} braucht corosync-qnetd (siehe QDevice-Anleitung). Jeder Server, auch die neuen, braucht corosync-qdevice; dann die Einrichtung einmal, von einem beliebigen Server.`,
    everyServer: '# auf jedem Server',
    once: '# einmal, auf einem Server',
    statusComment: '# Stimmen und Qdevice wie erwartet',
  },
  removeServer: {
    monsNow:
      '# welche Server einen Monitor haben: Drei müssen bleiben, wenn so viele Server Ceph haben',
    monAdd:
      '# wenn weniger blieben: auf einem Server, der bleibt und keinen hat, vor allem anderen',
    monNew: '# ein Monitor anstelle des abgehenden',
    localTitle: (host) => `Retten, was es nur auf ${host} gibt`,
    localDetail: (host, what) =>
      `Das liegt auf Disks von ${host} und sonst nirgends: ${what}. Geht der Server, geht es mit ihm, mit oder ohne Backup. Frag, wem es gehört, kopier auf einen anderen Speicher, was noch gebraucht wird, und schau die Kopie an, bevor hier etwas anderes geschieht. Hak das erst ab, wenn niemand mehr etwas davon braucht.`,
    localPool: '# was im Pool liegt',
    localStorage: '# was in diesem Speicher liegt',
    guestsTitle: (host) => `Jeden Gast von ${host} wegziehen`,
    guestsDetail: (host, ha, replication) =>
      `${ha ? `Der Wartungsmodus zieht die HA-Gäste von ${host} weg und hält neue fern; jeden anderen Gast von Hand migrieren.` : `Jeden Gast von ${host} migrieren.`}${replication ? ` Replikationsjobs von oder zu ${host} müssen auch weg: löschen und neue zu einem Server anlegen, der bleibt.` : ''} Erst weitermachen, wenn auf ${host} nichts mehr läuft.`,
    maintenance: '# HA-Gäste ziehen auf die anderen Server',
    migrate: '# andere Gäste: Massenmigration in der Weboberfläche, oder qm migrate <VMID> <Ziel>',
    replication: (host) => `# Jobs von oder zu ${host}: löschen`,
    onHost: (host) => `# auf ${host}:`,
    empty: '# beide leer',
    cephTitle: (hosts) => `Die Ceph-Daten von ${hosts} wegziehen`,
    cephDetail:
      'Seine OSDs auf „out“ setzen und Ceph ihre Daten auf die bleibenden Server kopieren lassen. Nichts wird gelöscht, bevor Ceph wieder HEALTH_OK meldet und bestätigt, dass die OSDs gefahrlos gelöscht werden können. Die übrigen OSDs füllen sich: vorher prüfen, dass sie deutlich unter 80 % bleiben.',
    fill: (factor) => `# %USE heute × ${factor} ist, was bleibt; es muss unter 80 % bleiben`,
    osdList: '# seine OSD-IDs',
    osdOut: '# Ceph kopiert ihre Daten anderswohin',
    waitHealthy: '# vor dem Weitermachen auf HEALTH_OK warten',
    safeToDestroy: '# muss jedes OSD als gefahrlos löschbar melden',
    osdDestroy: '# für jedes seiner OSDs, auf diesem Server',
    monDestroy: '# falls er einen Monitor hat (ceph mon stat)',
    crushRemove: '# sein leerer Eintrag in der CRUSH-Map',
    title: (host) => `${host} aus dem Cluster nehmen`,
    detail: (host, stays) =>
      `${host} endgültig herunterfahren, dann auf einem bleibenden Server (${stays}) entfernen. Er darf nie mit seiner alten Konfiguration wieder online gehen: vor erneuter Nutzung neu installieren.`,
    shutdown: (host, stays) => `# ${host} herunterfahren, dann auf ${stays}:`,
    quorum: '# Quorate: Yes, ohne ihn',
    cleanupTitle: (host) => `Die Reste von ${host} entfernen`,
    cleanupDetail: (host) =>
      `Der Cluster behält ein paar Spuren von ${host}: seinen Ordner in /etc/pve/nodes, seinen SSH-Host-Schlüssel und jeden Speicher, jede HA-Regel oder jeden Schlüssel, der ihn noch nennt. Entfernen, was die Suche zeigt, oder diese Speicher auf die bleibenden Server beschränken.`,
    cleanup: '# sein Konfigurationsordner',
    references: '# was ihn noch nennt',
  },
  osd: {
    title: (host) => `Die Ceph-Disks von ${host} ändern`,
    more: (host, count, size) =>
      `${host} bekommt ${count} ${count === 1 ? 'weiteres OSD' : 'weitere OSDs'} (je ${size}). Eines nach dem anderen anlegen; Ceph verschiebt Daten im Hintergrund darauf.`,
    fewer: (host, count) =>
      `${host} verliert ${count === 1 ? 'ein OSD' : `${count} OSDs`}. Jedes auf „out“ setzen, warten, bis Ceph seine Daten anderswohin kopiert hat (HEALTH_OK), dann löschen.`,
    replace: (host) =>
      `Die Disks von ${host} ändern Grösse oder Art. Eine nach der anderen ersetzen: das neue OSD anlegen, ein altes auf „out“ setzen, auf HEALTH_OK warten, es löschen.`,
    create: '# einmal pro neuer Disk',
  },
  names: {
    vm: (name) => name,
    container: (name) => `${name}, ein Container: startet auf dem neuen Server neu`,
    off: (name) => `${name}, ausgeschaltet`,
    template: (name) => `${name}, eine Vorlage`,
    copies: 'seine Disks werden übers Netzwerk kopiert, bei einigen TB dauert das Stunden',
    nowhere: (guest) =>
      `# ${guest} hat seine Disks auf einem Speicher, den kein anderer Server hat: Verschieb sie zuerst auf einen anderen Speicher, oder plan diesen Speicher auf einem anderen Server`,
    bound: (guest) =>
      `# ${guest} nutzt Hardware dieses Servers: herunterfahren, die Hardware entfernen, dann migrieren`,
    onlyHere: (guest, storage) =>
      `# ${guest} kann nicht wechseln: Seine Disks liegen auf ${storage}, das nur dieser Server hat. Herunterfahren, solange der Server weg ist; geht der Server ganz, zuerst die Disks verschieben`,
    waits: (guests) =>
      `diese können nicht wechseln und stehen solange still, vorher herunterfahren: ${guests}`,
    lostHardware: (guest) =>
      `${guest} nutzte Hardware des toten Servers: sie aus seinen Einstellungen entfernen, dann starten`,
    noOthers: (ha) =>
      ha ? 'keine Gäste ausser denen unter HA, wie gelesen' : 'keine Gäste darauf, wie gelesen',
    running: (guests) => `seine anderen laufenden Gäste migrieren, wie gelesen: ${guests}`,
    disk: (what) => `${what}: mit ls -l /dev/disk/by-id/ vergleichen`,
    osdDestroy: '# jedes seiner OSDs, auf diesem Server',
  },
  checks: {
    veeam: 'Veeam macht die Backups: in Veeam prüfen, dass jeder Gast ein frisches hat.',
    otherBackup: (name) =>
      `${name || 'Eine andere Backup-Lösung'} macht die Backups: dort prüfen, dass jeder Gast ein frisches hat.`,
    answersAgain: (host) =>
      `${host} antwortet wieder. Geht es ihm gut, und ist noch nichts von ihm entfernt? Dann brich diese Änderung ab: Es gibt nichts zu ersetzen.`,
    guestsUnknown: 'Die Gäste liessen sich nicht lesen.',
    noGuests: 'Es gibt keine Gäste zu sichern.',
    uncovered: (guests) => `In keinem Backup-Job: ${guests}`,
    uncoveredCount: (n) => `${n} Gäste sind in keinem Backup-Job`,
    coverageUnknown: 'Die Backup-Jobs sagen nicht klar, ob sie jeden Gast umfassen.',
    covered: (n) => `Ein Backup-Job umfasst jeden Gast (${n}).`,
    hours: (n) => (n <= 1 ? 'in der letzten Stunde' : `vor ${n} Stunden`),
    days: (n) => `vor ${n} Tagen`,
    on: (day) => `am ${day}`,
    backupsUnread: (host) =>
      `${host}: Die letzten Backups wurden nicht gelesen. Der Server ist nicht verbunden, oder sein Schlüssel nutzt noch ein älteres Skript.`,
    noBackupYet: (host) => `${host}: Kein beendetes Backup gefunden.`,
    backupFailed: (host, age, guests) =>
      `${host}: Das letzte Backup ist fehlgeschlagen (${age})${guests && `; seither kein neues Backup: ${guests}`}.`,
    backupCaughtUp: (host, age) =>
      `${host}: Der letzte Lauf des Backup-Jobs schlug fehl (${age}), aber jeder Gast hat seither ein neueres Backup.`,
    backupWarnings: (host, age) => `${host}: Das letzte Backup endete mit Warnungen (${age}).`,
    backupOk: (host, age) => `${host}: Das letzte Backup endete gut (${age}).`,
    backupOld: (host, age) => `${host}: Das letzte Backup endete gut, ist aber älter (${age}).`,
    notRead: 'Die Server wurden noch nicht gelesen.',
    serversUnread: (hosts) => `Nicht gelesen: ${hosts}`,
    notQuorate: 'Der Cluster hat keine Mehrheit (nicht quorat).',
    quorumUnknown: 'Das Quorum liess sich nicht lesen.',
    quorate: 'Der Cluster hat eine Mehrheit (quorat).',
    notJoined: (hosts) => `Noch nicht im Cluster: ${hosts}`,
    offline: (hosts) => `Offline: ${hosts}`,
    guestGone: (guest) => `${guest} ist auf keinem Server mehr, war aber vor der Änderung da.`,
    guestOff: (guest) => `${guest} ist aus. Vor dem Ausfall lief er.`,
    onlineLeft: (n, dead) =>
      n === 1
        ? `Der Server, der bleibt, ist online; ${dead} fehlt.`
        : `Die ${n} Server, die bleiben, sind online; ${dead} fehlt.`,
    online: (n) => (n === 1 ? 'Der Server ist online.' : `Alle ${n} Server sind online.`),
    linksUnknown: 'Die Corosync-Links liessen sich nicht lesen.',
    linksFollow:
      'Corosync-Links sind unten, wie die zum Server, der aus ist. Schau nochmals, sobald er zurück ist.',
    linksDown: 'Mindestens ein Corosync-Link ist unterbrochen.',
    linksOk: 'Jeder Corosync-Link steht.',
    cephUnknown: 'Der Zustand von Ceph liess sich nicht lesen.',
    cephOk: 'Ceph ist gesund (HEALTH_OK).',
    cephNoout:
      'Ceph ist gesund. Bis diese Runde vorbei ist, lässt es seine Daten liegen (noout): Darum hat StrataProx gebeten.',
    cephNooutLeft: 'Ceph soll seine Daten immer noch liegen lassen (noout).',
    cephExpected: (what) => `Ceph meldet den Ausfall. Steht da noch etwas anderes? ${what}`,
    cephDuring: (what) =>
      `Ceph ist im Moment nicht gesund. Das ist normal, solange es Daten verschiebt: ${what}`,
    cephWaits: (what, host) =>
      `Ceph hat weniger Kopien, als es haben soll, und Warten bringt sie nicht: Sie entstehen, sobald die Disks von ${host} wieder in Ceph sind. Starte bis dahin keinen anderen Server neu. ${what}`,
    cephBad: (what) => `Ceph ist nicht gesund: ${what}`,
    outNow: (host) => `${host} ist aus, weil daran gearbeitet wird.`,
    cephHeld:
      'Ceph verschiebt im Moment keine Daten (norebalance), weil ein Schritt der offenen Änderung es so verlangt. Die letzten Zeilen dieses Schritts beenden das.',
    cephFollows: (what) =>
      `Ceph fehlen die Disks des Servers, der aus ist: ${what}. Sobald er zurück ist, wird es wieder gesund.`,
    cephFollowsNew: (what) =>
      `Ceph fehlen noch die Disks des Servers, der ersetzt wird: ${what}. Es wird gesund, sobald die offene Änderung sie eingesetzt hat.`,
    stillOut: (host) =>
      `${host} ist noch draussen: Seine Gäste sind anderswo, und Ceph soll stillhalten. Beende zuerst seine Wartung.`,
    poolStillIll: (pool) => `Dem Pool ${pool} fehlt noch eine Disk, oder er hat Fehler`,
    byChange: (what, change) => `${what}: so will es die offene Änderung „${change}“`,
    sameDisks: (host) => `${host} hat noch dieselben Disks wie zu Beginn, keine davon ist neu`,
    readSays: (what) => `Das letzte Lesen der Server sagt etwas anderes: ${what}.`,
    osdsNext: (host, has, want) =>
      `${has} von ${want} geplanten Disks von ${host} sind in Ceph: Ein Schritt dieses Plans setzt sie ein.`,
    osdsMissing: (host, has, want) => `${host}: ${has} von ${want} geplanten Disks sind in Ceph`,
    haBad: (what) => `HA hat Probleme: ${what}`,
    haOk: 'Kein HA-Dienst ist in einem Fehlerzustand.',
    storageOff: (host, ids) => `${host}: Speicher nicht aktiv: ${ids}`,
  },
  guestFacts: {
    gb: (n) => `${n} GB`,
    cores: 'vCPUs',
    ram: 'RAM',
    disk: 'Disks',
    storage: 'Speicher',
    network: 'Netzwerk',
    ha: 'Hochverfügbarkeit',
    onboot: 'beim Booten starten',
  },
  disks: {
    use: (what, pool) =>
      ({
        system: 'auf ihr lag das System',
        ceph: 'sie ist in Ceph',
        pool: `sie ist im Pool ${pool}`,
        data: 'auf ihr liegen Daten',
        unclear: 'niemand weiss, was darauf ist',
        free: 'sie war frei',
      })[what],
    lost: (disk, host, use) =>
      `${disk} ist nicht mehr in ${host}, und sie war nicht die, die ersetzt wird (${use}): Setz sie wieder ein`,
    missed: (ill, host, gone) =>
      `${ill} meldet Probleme und ist noch in ${host}; stattdessen kam ${gone} heraus`,
    empty: (disks, host) =>
      `Die neue Disk in ${host} trägt noch nicht, was die alte trug: ${disks}`,
    swapNow: (host) =>
      `Beim Lesen war noch keine neue Disk in ${host}. Sobald die alte nicht mehr gebraucht wird, tausch sie aus und lies neu.`,
    noDisk: (name, host) => `Das letzte Lesen fand in ${host} keine Disk ${name}.`,
    partition: (name) =>
      `Gemeint ist der Name der Partition, wie ihn „zpool status“ zeigt, etwa ${/\d$/.test(name) ? `${name}p3` : `${name}3`}.`,
    isThat: (disk) => `Das ist ${disk}.`,
    onlyNumber: 'Nur die Nummer, etwa 5',
    noOsd: (id) => `Beim letzten Lesen gab es kein osd.${id}.`,
    otherOsd: (id, host) => `osd.${id} ist eine Disk von ${host}, und dort läuft sie.`,
    byId: 'Gib ihren Namen aus /dev/disk/by-id an, mit der Seriennummer: Ein kurzer Name kann nach dem nächsten Start der einer anderen Disk sein.',
    carries: (disk, use) => `Nicht diese: ${disk}. Beim letzten Lesen: ${use}.`,
    wasThere: (disk, use) =>
      `Diese war schon im Server, als die Reparatur begann, ist also nicht die neue: ${disk} (${use}).`,
    inOther: (serial, host) => `Beim letzten Lesen war ${serial} in ${host}.`,
    hasLeft: (disk, host) => `Diese steckt nicht mehr in ${host}: ${disk}.`,
    stillIn: (disk, gone) => `Diese läuft und steckt noch im Server: ${disk}. Weg ist ${gone}.`,
    dropped: (disk, host) =>
      `${disk} steckt noch in ${host}, gehört aber nicht mehr zum Spiegel des Systems: Das System liegt jetzt auf weniger Disks. Schau dir zuerst „zpool status rpool“ an`,
    twice: 'In beiden Feldern steht dieselbe Disk: Eine davon läuft, die andere ist ausgefallen.',
    works: (disk, ill) =>
      `Diese läuft: ${disk}. Dem Pool fehlt schon eine Disk, und Probleme meldet ${ill}.`,
  },
  log: {
    added: (hosts) => `Hinzugefügt: ${hosts}`,
    removed: (hosts) => `Entfernt: ${hosts}`,
    replaced: (kind, host) =>
      kind === 'server'
        ? `Ersetzt: ${host}`
        : kind === 'pool-disk'
          ? `Disk eines ZFS-Pools auf ${host} ersetzt`
          : kind === 'osd'
            ? `Ceph-Disk auf ${host} ersetzt`
            : `Boot-Disk auf ${host} ersetzt`,
    failed: (from, until) => `Ausgefallen zwischen ${from} und ${until}`,
    disks: (out, come) =>
      `Heraus: ${out || 'nicht gelesen'}. Hinein: ${come || 'laut letztem Lesen noch keine'}`,
    version: (from, to) => `Proxmox VE ${from} → ${to}`,
    also: (areas) => `Geändert: ${areas}`,
    areas: {
      hardware: 'Hardware',
      disks: 'Ceph-Disks',
      network: 'Netzwerk',
      storage: 'Speicher',
      qdevice: 'QDevice',
      rooms: 'Räume',
      settings: 'Einstellungen',
    },
    left: (n, settled) =>
      n === 0
        ? 'Abgebrochen, ohne dass ein Schritt abgehakt war'
        : settled
          ? `Abgebrochen nach ${n === 1 ? '1 Schritt' : `${n} Schritten`}`
          : n === 1
            ? 'Abgebrochen nach 1 Schritt, der auf den Servern noch gemacht ist'
            : `Abgebrochen nach ${n} Schritten, die auf den Servern noch gemacht sind`,
    leftOut: (host) =>
      `Abgebrochen, ohne dass ein Schritt abgehakt war, aber eine Ceph-Disk von ${host} ist nicht mehr in Ceph`,
    settled: (who, day) =>
      `Seither erledigt${day ? `: notiert am ${day}` : ''}${who ? `, darum gekümmert hat sich ${who}` : ''}`,
    byHand: (steps) => `nicht in diesen Befehlen, nimm es selbst zurück: ${steps}`,
    unseen: (steps) => `Von Hand abgehakt, kein Lesen hat es gezeigt: ${steps}`,
    open: (n) => (n === 1 ? '1 Schritt war nicht abgehakt' : `${n} Schritte waren nicht abgehakt`),
  },
  firewall: {
    oldTitle: 'Nicht mehr nötige Firewall-Regeln entfernen',
    title: 'Die Firewall-Regeln anpassen',
    detail:
      'Hier steht nur, was sich ändert: nie die ganze Datei durch eine aus einem Plan ersetzen. Gibt es die Datei nicht oder ist die Firewall aus, diesen Schritt überspringen. Bei eigenen Regeln dieselben Adressen überall dort ergänzen oder entfernen, wo die anderen Server stehen.',
    status: '# „disabled“: diesen Schritt überspringen',
    now: '# was jetzt da ist',
    file: 'Was sich in /etc/pve/firewall/cluster.fw ändert',
  },
  hardware: {
    off: '# dieser Server geht aus',
    title: (host) => `Die neuen Teile in ${host} einbauen`,
    detail: (host, parts, cluster) =>
      `${parts}. ${host} wird dafür ausgeschaltet${cluster ? ', deshalb ziehen seine Gäste zuerst um. Ein Server nach dem anderen: erst beginnen, wenn der vorherige zurück und gesund ist.' : ', und seine Gäste sind so lange aus.'}`,
    ram: (from, to) => `RAM: ${from} → ${to} GB`,
    cores: (from, to) => `CPU-Kerne: ${from} → ${to}`,
    ports: (count, speed) => `Neue Netzwerkports: ${count}× ${speed}`,
    cardsDetail: (host) =>
      `Ist ein Steckplatz frei, die alte Netzwerkkarte drin lassen, bis das neue Netzwerk läuft (nächster Schritt). Sonst startet ${host} ohne sein Netzwerk: seine Konsole offen haben (IPMI) und die Datei des nächsten Schritts von dort aus schreiben.`,
    stopGuests: '# zuerst jeden Gast herunterfahren',
    nothingRuns: '# nichts ist mehr „running“',
    noout: '# Ceph wartet auf den Server, statt seine Daten zu kopieren',
    unsetNoout: '# der Server ist zurück',
    shutdown: '# die Teile einbauen und ihn wieder einschalten, dann:',
    ramCheck: (gb) => `# total: knapp ${gb}`,
    coresCheck: (cores) => `# ${cores} Kerne in allen Sockeln zusammen`,
    cardsCheck: '# die neuen Ports: Ihre Namen müssen die der Planung sein (Schritt Netzwerk)',
  },
  blocked: {
    corosyncLinks: (links) =>
      links > 1
        ? 'Alle Corosync-Links bekommen gleichzeitig andere Adressen. Die Server würden einander verlieren, bevor alle die neuen kennen, und die Änderung erreichte sie nicht mehr.'
        : 'Der einzige Corosync-Link bekommt andere Adressen. Die Server würden einander verlieren, bevor alle die neuen kennen, und die Änderung erreichte sie nicht mehr.',
    keepNumbers:
      'Lass die Adresse des ersten Servers, wie sie ist: Mit einer anderen ändern sich alle Adressen jedes Servers gleichzeitig, und dafür hat StrataProx keine sicheren Schritte.',
    oneLink:
      'Ändere jetzt das Netz des einen Links und lass den anderen, wie er ist. Schliess diese Änderung ab, dann ändere den anderen.',
    secondLink:
      'Füg zuerst einen zweiten Corosync-Link hinzu, als eigene Änderung. Ändere dann den ersten, während der zweite den Cluster zusammenhält.',
    cephNetwork: (vlan, subnet) =>
      `Ceph bekäme ein anderes Netz. Jetzt ist es ${subnet}${vlan === null ? '' : ` im VLAN ${vlan}`}. Die Server wechseln einer nach dem anderen, und die bereits umgestellten erreichen die übrigen nicht mehr: Die Monitore verlieren ihre Mehrheit, und jede VM auf Ceph steht still. StrataProx hat dafür keine sicheren Schritte.`,
    keepCephNetwork:
      'Lass das Netz von Ceph, wie es ist, und ändere nur die anderen. Teilt es sich mit dem Speicherverkehr, gib diesem zuerst ein eigenes Netz.',
    cephGuide:
      "Oder zieh Ceph für sich um, nach der Ceph-Dokumentation, „Changing a Monitor's IP address“, mit Zugang zur Konsole und allen Gästen aus.",
    networkOverlap: (hosts) =>
      `Das neue Netzwerk braucht Ports, die auf ${hosts} noch den alten Speicher oder den Cluster tragen. Beides geht nicht gleichzeitig, aber die Gäste brauchen das alte, bis sie umgezogen sind.`,
    storageFirst:
      'Mach zwei Änderungen daraus: zuerst den Speicher oder die Server, mit den Ports, wie sie sind; dann das Netzwerk.',
    ownPorts:
      'Oder verteile die Ports in der Planung von Hand (Schritt Netzwerk), sodass das alte Netz seine Ports behält.',
    title: 'Diese Änderung kann nicht funktionieren',
    cephCopies: (hosts, stays, size) =>
      `Ceph hält ${size} Kopien von allem, jede auf einem anderen Server. Ohne ${hosts} ${stays === 1 ? 'bleibt nur ein Server mit Ceph-Disks' : `bleiben nur ${stays} Server mit Ceph-Disks`}. Ceph würde nie wieder gesund, und nichts dürfte mehr ausfallen, ohne dass die Gäste stehen bleiben.`,
    cephMonitors: (host) =>
      `Von zwei Servern mit Ceph ist ${host} tot. Der verbliebene Ceph-Monitor hat keine Mehrheit, also steht Ceph still und beantwortet keinen Befehl. StrataProx hat dafür keine sicheren Schritte.`,
    wayOut: 'Was du tun kannst',
    addServer: 'Zuerst einen weiteren Server hinzufügen, als eigene Änderung.',
    fewerCopies: (stays, size) =>
      `Oder die Kopien in der Planung von ${size} auf ${stays} senken (Schritt Speicher). Nicht empfohlen: Der Speicher steht dann still, sobald ein Server aus ist.`,
    repairHost: (host) =>
      `Sind die Disks von ${host} in Ordnung, ihn reparieren, sodass er wieder startet: Dann muss nichts ersetzt werden.`,
    restoreMonitor:
      'Sonst den Monitor nach der Ceph-Dokumentation wiederherstellen, „Removing Monitors from an Unhealthy Cluster“.',
    newCluster:
      'Oder einen neuen Cluster aufsetzen und die Gäste aus den Backups wiederherstellen.',
  },
  repair: {
    onHost: (host) => `# auf ${host}:`,
    swapNow: '# jetzt die Disk tauschen, und das Nächste erst danach ausführen',
    swap: '# die Disk tauschen, dann:',
    osdOutTitle: (host) => `Die Disk auf ${host} aus Ceph nehmen`,
    osdOutDetail:
      '„out“ lässt Ceph ihre Daten auf die anderen Disks kopieren. Bei einer ausgefallenen macht Ceph das nach zehn Minuten von selbst. Geh erst weiter, wenn Ceph wieder HEALTH_OK meldet und sagt, dass es gefahrlos geht; bei grossen Disks dauert das Stunden.',
    osdDestroyTitle: 'Ihr OSD löschen',
    osdDestroyDetail:
      'Damit vergisst Ceph die Disk, und sie wird gelöscht. Es hält von selbst an, falls Ceph die Daten darauf noch braucht.',
    swapTitle: (host) => `Die Disk in ${host} tauschen`,
    swapDetail:
      'Vergleich die Seriennummer mit dem Etikett, bevor du sie ziehst. Bei den meisten Servern geht das im Betrieb; wenn nicht, verschieb zuerst seine Gäste. Lies danach die Server neu: StrataProx sieht die neue Disk und trägt sie unten ein.',
    pullThis: (disk) => `Zieh diese: ${disk}.`,
    pullOneOf:
      'Seit ihr OSD gelöscht wurde, hat niemand die Server gelesen: Lies sie jetzt, und StrataProx nennt die Disk hier.',
    pull: '# zieh diese und keine andere (Name, Grösse, Modell, Seriennummer):',
    pullList: '# es ist eine von diesen (Name, Grösse, Modell, Seriennummer):',
    osdCreateTitle: 'Die neue Disk in Ceph aufnehmen',
    osdCreateDetail: 'Ceph füllt sie im Hintergrund, und alles läuft weiter.',
    osdFind: '# ein ausgefallenes mit seiner ID; leer = alle laufen',
    osdSerial:
      '# jede Disk mit Seriennummer, wie auf dem Etikett, und ihrem OSD: genau diese ziehen',
    disksRead: (host) =>
      `# die Disks von ${host} beim letzten Lesen (Name, Grösse, Modell, Seriennummer):`,
    osdOut: '# nur wenn es zu diesem Server gehört',
    osdRecovered:
      '# auf HEALTH_OK warten: Die Kopien entstehen anderswo neu, und eine laufende Disk hilft dabei',
    osdDestroy: '# wenn --cleanup auf der toten Disk scheitert: ohne',
    newDisk:
      '# die neue Disk: kein FSTYPE in ihrer Zeile und in denen darunter, und ihre Seriennummer steht auf dem Etikett',
    osdCreate: '# das neue OSD',
    bootSwapTitle: (host) => `Die Boot-Disk von ${host} tauschen`,
    bootSwapDetail: (host) =>
      `${host} läuft auf der anderen Disk seines ZFS-Spiegels weiter. Gib unten den Namen der Partition ein, und StrataProx sagt, welche Disk das ist. Geht die alte Disk noch? Dann führ „zpool offline“ aus den Befehlen aus, bevor du sie ziehst. Vergleich die Seriennummer mit dem Etikett: Danach ist die andere Disk die einzige, die noch da ist.`,
    bootNames: '# die Namen für <HEALTHY-DISK> und <NEW-DISK>: Du findest sie an den Seriennummern',
    bootCopyTitle: 'Das System auf die neue Disk kopieren',
    bootCopyDetail:
      'Zuerst die Partitionstabelle der gesunden Disk, dann kopiert ZFS die Daten (Resilver). Wie in der Proxmox-VE-Anleitung „Changing a failed bootable device“.',
    bootEspTitle: 'Die neue Disk bootfähig machen',
    bootEspDetail: (host) =>
      `Ohne das startet ${host} nicht mehr, wenn als Nächstes die andere Disk ausfällt. Kein Lesen sieht es: Hak es ab, sobald der letzte Befehl beide Disks aufführt.`,
    bootStatus: '# beide Disks sind aufgeführt',
    bootFind: '# der Name ihrer Partition; eine ausgefallene meldet FAULTED, UNAVAIL oder REMOVED',
    bootOffline: '# nur wenn die alte Disk noch geht: bevor du sie ziehst',
    bootSerial: '# ihre Seriennummer, wie auf dem Etikett: diese ziehen und keine andere',
    bootOld: '# der ausgefallene Teil des Spiegels: ZFS nennt ihn, niemand muss ihn eingeben',
    bootNoOld:
      'in rpool ist keine Disk ausgefallen, oder die neue ist schon darin: sieh dir zpool status rpool an',
    bootCopy: '# die Partitionstabelle, von der gesunden Disk auf die neue',
    bootGuids: '# neue GUIDs für die neue Disk',
    bootReplace: '# ZFS kopiert die Daten auf die neue Disk',
    bootResilver: '# warten, bis der Resilver fertig ist',
    bootEsp: '# ihre Boot-Partition',
    bootInit: '# „grub“ anhängen, wenn er mit GRUB im Legacy-BIOS-Modus startet',
    bootClean: '# die Boot-Partition der alten Disk vergessen',
    aloneTitle: (host) => `${host} neu installieren und seine Gäste wiederherstellen`,
    aloneDetail: (host) =>
      `${host} ist der einzige Server: seine Gäste kommen aus den Backups zurück. Proxmox VE mit seinem Namen und seiner Adresse aus dem Plan installieren und sein Einrichtungsskript ausführen (Etappen Vorbereiten und Proxmox VE des Plans), den Backup-Speicher wieder hinzufügen, dann jeden Gast wiederherstellen.`,
    aloneInstall: '# Proxmox VE installieren, sein Einrichtungsskript ausführen',
    aloneStorage: '# der Backup-Speicher ist da und aktiv',
    aloneRestore: '# jeden Gast wiederherstellen: Backup-Speicher → Backups → Wiederherstellen',
    deadTitle: (host) => `Prüfen, ob ${host} wirklich tot ist`,
    deadDetail: (host) =>
      `Die nächsten Schritte nehmen ${host} endgültig aus dem Cluster. Prüf zuerst:\n1. seinen Bildschirm oder seine Fernwartung\n2. Netzteile und Stromkabel\n3. Netzwerkkabel und Switch\n4. falls er hängt: einmal aus- und wieder einschalten und zehn Minuten warten\n\nIst er wieder da? Hör hier auf, und brich diese Änderung ab; seine Gäste starten von selbst oder lassen sich wie gewohnt starten.`,
    deadPing: (host) => `# antwortet ${host}?`,
    deadNodes: (host) =>
      `# auf einem anderen Server: Solange ${host} aus ist, fehlt er in der Liste`,
    offTitle: (host) => `Sicherstellen, dass ${host} aus bleibt`,
    offDetail: (host, ha) =>
      `Ein Server, der mit seiner alten Konfiguration zurückkommt, kann dem Cluster schaden. Schalte ${host} endgültig aus und zieh seine Stromkabel. ${ha ? 'HA startet seine HA-Gäste von selbst auf den anderen Servern, sobald es ihn abgegrenzt (Fencing) hat.' : 'Seine Gäste bleiben bis zum nächsten Schritt aus.'}`,
    offPower: (host) =>
      `# ${host} ausschalten (oder über IPMI) und vom Strom trennen; dann auf einem anderen Server:`,
    quorum: '# Quorate: Yes, ohne ihn',
    haRecovered: '# seine HA-Gäste anderswo gestartet',
    expected: (host) =>
      `# zwei Server: einer allein hat keine Mehrheit. Nur solange ${host} ausgeschaltet bleibt`,
    osdDetailStuck: (host) =>
      `Es ist die einzige Ceph-Disk von ${host}, und jeder andere Server hat schon eine Kopie: Ceph kann die fehlenden Kopien nirgends neu erstellen, also vor dem Tausch nicht auf HEALTH_OK warten. Die Gäste laufen mit den anderen Kopien weiter. Keinen anderen Server neu starten, bis Ceph wieder gesund ist.`,
    allActive: '# jede PG „active“; „undersized“ und „degraded“ sind zu erwarten',
    cephDetailStuck: (host, stays, copies) =>
      `Für ${copies} Kopien sind nur noch ${stays} Server mit Ceph-Disks da: Ceph kann die fehlenden erst erstellen, wenn ${host} zurück ist, also hier nicht auf HEALTH_OK warten. Die Gäste laufen mit den anderen Kopien weiter. Keinen anderen Server neu starten, bis Ceph wieder gesund ist: Der nächste Ausfall würde den Speicher anhalten.`,
    stillWarn: (host) => `# HEALTH_WARN ist zu erwarten, bis die Disks des neuen ${host} drin sind`,
    guestsTitle: (host) => `Die Gäste von ${host} anderswo starten`,
    guestsDetail: (host, disks, ha) =>
      `${ha ? 'HA-Gäste laufen schon wieder. ' : ''}${disks === 'shared' ? `Die Disks der Gäste von ${host} liegen auf gemeinsamem Speicher: ihre Konfiguration auf einen bleibenden Server verschieben und sie dort starten.` : disks === 'local' ? `Die Disks der Gäste von ${host} lagen nur auf ${host}: die Gäste auf einem bleibenden Server aus den Backups wiederherstellen, statt ihre Konfiguration zu verschieben.` : 'Mit ZFS-Replikation sind die Disks eines Gastes auf einem anderen Server ein Replikat: seine Konfiguration auf den Server mit dem Replikat verschieben und ihn dort starten; was sich seit der letzten Replikation geändert hat, ist verloren. Gäste ohne Replikat kommen aus den Backups zurück.'}${ha ? ' Keinen Gast verschieben, den HA schon gestartet hat.' : ''}`,
    someLost: (host) =>
      `Nicht für alle: Was auf den Disks von ${host} selbst liegt, ist mit ihm nicht erreichbar. Die unten genannten kommen jetzt aus einem Backup, oder mit ihren Disks, sobald ${host} neu installiert ist: Ein späterer Schritt holt sie zurück.`,
    restoreEach:
      'jeden Gast, den du jetzt brauchst, auf diesem Server aus einem Backup wiederherstellen; die anderen kommen in einem späteren Schritt mit ihren Disks zurück',
    fromBackup: (guest, storage, size) =>
      `Gast ${guest} lag auf ${storage}, auf den eigenen Disks: Falls du nicht warten kannst, stell ihn unter einer neuen VM ID aus einem Backup wieder her${size && `, wo ${size} frei sind`}, und verschieb seine Konfiguration nicht`,
    noBackup: (guest, storage) =>
      `Gast ${guest} lag auf ${storage}, auf den eigenen Disks, und kein Backup davon ist bekannt: Es gibt nur diese Disks. Behalt sie: Ein späterer Schritt holt ihn zurück.`,
    wasOff: (guest) => `${guest} war aus: aus lassen`,
    ranUnknown: 'ob er vor dem Ausfall lief, hat niemand gelesen: weglassen, wenn er aus war',
    guestsList: '# seine Gäste',
    guestsMove: '# einer pro Gast',
    guestsStart: (host) => `# auf ${host}`,
    cephTitle: (host) => `Die Ceph-Disks und den Monitor von ${host} entfernen`,
    cephDetail:
      'Seine OSDs sind down; Ceph setzt sie von selbst auf „out“ und erstellt ihre Kopien auf den anderen Servern neu. Sie erst löschen (purge), wenn Ceph wieder HEALTH_OK meldet. Ein Monitor, der auf ihm lief, kommt aus der Monitor-Map und aus ceph.conf.',
    purge: '# für jedes seiner OSDs: aus Ceph, Schlüssel und CRUSH-Map',
    osdOutStuck:
      '# sie zählen nicht mehr; die fehlenden Kopien entstehen, sobald der neue Server seine Disks hat',
    monRemove: '# sein Monitor, falls er einen hatte (ceph mon stat)',
    monConf: (host) => `# den Abschnitt [mon.${host}] und seine Adresse in mon_host entfernen`,
    leaveTitle: (host) => `${host} aus dem Cluster entfernen`,
    leaveDetail: (host, stays) =>
      `Auf ${stays}: ${host} verlässt den Cluster, während er aus ist. Die Konfiguration der Gäste, die noch in seinem Ordner liegt, wird zuerst kopiert, dann kommt der Ordner weg.`,
    keepConfig: '# die Konfiguration seiner Gäste, aufbewahrt auf diesem Server',
    keepLook: (files) =>
      `# muss ${files} zeigen: sonst hör hier auf. Weitere Gäste, die noch da sind, kommen auf demselben Weg zurück`,
    keepLookAny: '# wer noch in seinem Ordner liegt, ist in der Kopie: vergleiche sie',
    quoted: (step) => `„${step}“`,
    touched: (change, host, steps) =>
      `„${change}“ hat ${host} schon verändert: ${steps}. Schau zuerst dort nach, es kann der Grund sein.`,
    asBefore: (change, host, steps) =>
      `„${change}“ hatte auf ${host} schon das gemacht: ${steps}. Hier wird ${host} so eingerichtet, wie er davor war, also müssen auch seine Kabel und Switch-Ports wieder sein wie unten; sobald diese Reparatur abgeschlossen ist, sind jene Schritte wieder offen.`,
    disksTitle: (host) => `Die Daten-Disks von ${host} behalten`,
    disksDetail:
      'Die Installation löscht die Disks, die sie bekommt: Nimm die Disks unten heraus, bevor sie beginnt, und beschrifte sie.',
    disksData: (storages) =>
      `Die Disks von ${storages}: Notier von jeder den Schacht und setz sie wieder ein, sobald Proxmox VE installiert ist.`,
    disksSystem: (storages) =>
      `Auf den Boot-Disks liegen Gäste (${storages}): Installiere auf neue und steck die alten danach in freie Schächte. Nur wenn jeder Gast darauf aus einem Backup wiederhergestellt und angeschaut ist, dürfen sie gelöscht werden.`,
    disksNotRead: 'welche Disks, hat niemand gelesen: schau an der Maschine nach',
    disksUnknown:
      'Einige Disks sind in Gebrauch, und nichts Gelesenes sagt wofür. Nimm auch sie heraus und schau sie an, bevor jemand sie löscht.',
    disksUnknownList: 'in Gebrauch, niemand weiss wofür:',
    disksGuests: (host) => `darauf können Gäste von ${host} liegen`,
    disksNoGuests: 'kein Gast darauf, wie gelesen',
    zapStop: 'STOPP: Diese Disk muss bleiben',
    zapInUse: 'Bleibt, wie sie ist: Dieses Ceph braucht sie schon',
    ofThis: 'dieses Ceph',
    ofOther: 'EIN ANDERES Ceph: behalten',
    disksForeign:
      'Eine seiner Ceph-Disks gehört zu einem anderen Ceph und ist vielleicht die einzige Kopie von etwas: Behalte alle unten genannten, bis du weisst, welche es ist.',
    zapOther:
      'Bleibt, wie sie ist: Nichts darauf gehört zu diesem Ceph. Mach nur mit ihr weiter, wenn sie leer ist',
    zapOdd: (there, had) =>
      `ZUERST NACHSEHEN: ${there} Disks tragen etwas von Ceph, aber dieses Ceph hatte hier nur ${had}. Eine, die nicht dazugehört, kann die einzige Kopie von etwas sein: Die Liste oben nennt zu jeder die „cluster fsid“, und ceph fsid die von diesem Cluster`,
    oddNow:
      '# jetzt notieren: Eine Ceph-Disk des toten Servers, die in dieser Liste fehlt, gehört zu einem anderen Ceph. Nach den nächsten Zeilen kann das niemand mehr sagen',
    oneOdd:
      'eine von diesen gehört zu einem anderen Ceph; `ceph-volume lvm list` auf dem Server sagt welche:',
    oddToo: (there, had, disks) =>
      `Noch eine ist zu behalten, bis du sie kennst: ${there} Disks tragen etwas von Ceph, und dieses Ceph hatte hier ${had}. Nimm keine davon für das System: ${disks}.`,
    zapList: '# die Disks, die noch ein altes OSD tragen: nur diese',
    zapGuess: 'nach Grösse und Anzahl waren es diese, vergleich sie mit der Liste:',
    newBoot: (size) =>
      `Neue Disk für das System${size ? `, mindestens ${size}` : ''}: Auf den alten Boot-Disks liegen Gäste, und die bleiben erhalten`,
    needsBoot: (n) =>
      `Leg ${n === 1 ? 'eine neue Disk' : `${n} neue Disks`} für das System bereit, bevor du beginnst: Auf den alten Boot-Disks liegen Gäste, und sie bleiben erhalten.`,
    bootWere: (host) =>
      `Die Boot-Disks von ${host}, wie zuletzt gelesen; ein neuer Server hat andere:`,
    bootNew: (host) =>
      `Neue Disks: Was auf den alten Boot-Disks von ${host} liegt, muss bleiben. Nimm die alten zuerst heraus.`,
    bootNot: 'NIE diese, was darauf liegt, wäre weg:',
    zapNever: 'NIE diese, was darauf liegt, wäre weg:',
    keptMaybe: 'Boot-Disk, darauf können Gäste liegen',
    notInUse:
      'Die inzwischen in diesem Ceph laufen, sind nicht gemeint, lass sie drin: Der Befehl unten sagt zu jeder, zu welchem Ceph sie gehört.',
    oneOf: (disks) => `und die eines anderen Ceph, eine von ${disks}`,
    lastTitle: (host) => `Über die Disks von ${host} entscheiden, die niemand kennt`,
    lastDetail:
      'Bevor der alte Server ersetzt wurde, waren sie in Gebrauch, und kein Lesen sagte wofür. Schau sie an einem anderen Computer an, bevor sie gelöscht oder wieder gebraucht werden: Was darauf ist, gibt es nur einmal.',
    keptUnknown: 'in Gebrauch, niemand weiss wofür',
    serial: (n) => `Seriennummer ${n}`,
    bySerial:
      'Richte dich nach den Seriennummern, denn die neuen Disks können dieselben kurzen Namen bekommen',
    systemNew: (never) =>
      `Das System kommt auf neue Disks${never ? `, nie auf eine von diesen: ${never}` : ''}.`,
    systemAsBefore: (boot, never) =>
      `Das System kommt wie vorher auf die Boot-Disks${boot ? ` (${boot})` : ''}${never ? `, nie auf eine von diesen: ${never}` : ''}.`,
    zap: '# einmal für jede davon: löscht sie, die Kopien liegen auf den anderen Servern',
    backTitle: (host) => `Zurückholen, was es nur auf ${host} gab`,
    backPools:
      'Die alten Disks stecken wieder: Beim letzten Lesen lag kein Gast darauf, es kommen also nur die Pools zurück. Lässt sich einer nicht importieren, bleibt nur, was ein Backup hat.',
    backDetail:
      'Die alten Disks stecken wieder: zuerst die Pools, dann die aufbewahrte Konfiguration der Gäste, dann die Gäste. Lass aus, wer inzwischen aus einem Backup wiederhergestellt ist. Lässt sich ein Pool nicht importieren, bleibt nur das Backup.',
    importList:
      '# zuerst nur diese Zeile: Sie zeigt die Pools auf den wieder eingesetzten Disks, jeden mit seiner Nummer (id)',
    importPool: '# -f, weil zuletzt die alte Installation ihn benutzt hat',
    importOther: (storage) =>
      `# ${storage}: Seine Disks sind wieder da; LVM erscheint von selbst, ein Verzeichnis braucht seinen Mount-Punkt`,
    importSystem: '# der Pool der alten Boot-Disks, unter einem anderen Namen',
    exportSystem:
      '# nimm die alten Boot-Disks heraus und behalte sie, bis jeder Gast darauf ein Backup hat, das du angeschaut hast',
    storageActive: '# muss active sagen',
    homeWatched: 'unter HA: nur die, die keine Regel von selbst zurückgebracht hat',
    homeTitle: (host) => `Die Gäste zurück auf ${host} verschieben`,
    homeDetail: (host) =>
      `Verschieb die Gäste, die woanders gestartet wurden, zurück, sobald ${host} wieder gesund ist. HA verschiebt seine eigenen Gäste selbst, wo eine Regel es sagt. Eine VM zieht um, während sie läuft, ein Container startet neu.`,
    delnode: '# er ist aus',
    leftovers: '# sein Ordner; nur mit der Kopie von oben',
    updatecerts: '# der neue Host-Schlüssel des neu installierten Servers, für jeden Server',
  },
  upgrade: {
    meshTitle: 'Das Full Mesh für Proxmox VE 9 vorbereiten',
    meshDetail:
      'Das Mesh wurde von Hand mit FRR eingerichtet. Zwei Dinge darin funktionieren mit Proxmox VE 9 nicht mehr: Die erste Änderung am SDN schaltet das Routing aus, und die alte Zeile, die FRR neu startet, blockiert den Start des Servers. Beides wird hier berichtigt, bevor der erste Server neu startet.',
    meshDaemon: '# bleibt an, was immer das SDN schreibt',
    meshBoot: '# startet FRR nur neu, wenn es läuft',
    meshCheck: '# die geänderte Zeile, falls es eine gab, und die neue Datei',
    linksBefore: '# Namen und MAC-Adressen der Netzwerkkarten',
    linksAfter:
      '# nur der Zustand darf sich unterscheiden: Heisst eine Karte anders, gehört das in /etc/network/interfaces',
    console: '# mit offener Konsole (IPMI): Eine Netzwerkkarte kann einen anderen Namen bekommen',
    cephNoout: '# nur die Warnung zu noout bleibt, bis nach dem letzten Server',
    readyTitle: 'Jeden Server für Proxmox VE 9 vorbereiten',
    readyDetail:
      'Jeder Server braucht Proxmox VE 8.4.1 oder neuer, Platz auf seiner Root-Disk und einen sauberen Bericht des Prüfprogramms; mit Ceph Ceph 19 Squid. In tmux über SSH oder an der Konsole (IPMI) arbeiten, nie in der Shell der Weboberfläche. Ein getestetes Backup jedes Gastes haben. Beheben, was das Prüfprogramm meldet, und es erneut ausführen, bis es keine Fehler mehr meldet.',
    everyServer: '# auf jedem Server:',
    minVersion: '# mindestens 8.4.1',
    cephVersion: '# 19.x (squid); 18 (reef): zuerst der nächste Schritt',
    space: '# mindestens 5 GB frei, besser 10 GB',
    check: '# bis es keine Fehler mehr meldet',
    cephTitle: 'Ceph auf Squid vor Proxmox VE 9',
    cephDetail:
      'Proxmox VE 9 braucht Ceph 19 Squid. Ein von StrataProx geplanter Cluster läuft schon mit Squid; diesen Schritt überspringen, wenn ceph --version 19 meldet. Sonst zuerst Ceph aktualisieren, nach der Anleitung „Ceph Reef to Squid“: alle Pakete, dann Monitore, Manager und OSDs der Reihe nach neu starten.',
    cephOnlyReef: '# nur wenn ceph --version 18 (reef) meldet',
    once: '# einmal, auf einem beliebigen Server',
    monitors: '# Monitore, ein Server nach dem anderen, bis ceph -s in Ordnung ist:',
    monRelease: '# min_mon_release 19 (squid)',
    managers: '# Manager, auf jedem Server:',
    osds: '# OSDs, ein Server nach dem anderen, bis ceph -s in Ordnung ist:',
    requireRelease: '# sobald jedes OSD 19.2 läuft',
    cephfs: '# mit CephFS: hier die Schritte der Anleitung für die Metadaten-Server',
    serverTitle: (host) => `${host} auf Proxmox VE 9 aktualisieren`,
    serverDetail: (host, cluster) =>
      `${cluster ? `Ein Server nach dem anderen: mit ${host} erst beginnen, wenn der Server davor wieder da ist, im Cluster und gesund. Seine Gäste ziehen zuerst auf die anderen; von 8 nach 9 klappt das immer, zurück von 9 nach 8 wird nicht unterstützt. ` : ''}Die Paketquellen mit den Dateien unten auf Debian 13 (trixie) umstellen, aktualisieren und neu starten. Antworten auf die Fragen von apt: /etc/issue und /etc/default/grub im Zweifel behalten; die neue lvm.conf, sshd_config und chrony.conf nehmen, wenn du sie nie geändert hast.`,
    maintenance: '# seine HA-Gäste ziehen weg',
    migrate:
      '# seine anderen Gäste migrieren: Massenmigration in der Weboberfläche, oder qm migrate <VMID> <Ziel>',
    noout: '# einmal, vor dem ersten Server: kein Umverteilen, während Server neu starten',
    writeFiles: '# die Paketquellen-Dateien unten schreiben, dann:',
    oldLists: '# die Paketquellen-Dateien von Proxmox VE 8',
    policy: '# keine Fehler, nur trixie',
    grub: '# nur UEFI mit GRUB',
    prompts: '# Antworten: siehe oben',
    recheck: '# erneut, nach dem Upgrade',
    afterReboot: '# wenn er wieder da ist:',
    nine: '# 9.x',
    afterTitle: 'Nach dem letzten Server',
    afterDetail: (ceph, ha) =>
      `Jeder Server läuft mit Proxmox VE 9: das Prüfprogramm auf jedem noch einmal ausführen.${ceph ? ' Ceph wieder umverteilen lassen. Nach dem ersten Neustart eines Monitors kann ein HEALTH_ERR zu unsicheren Schlüsseltypen erscheinen; die Anleitung erklärt ihn und das Umstellen der Schlüssel, sobald jeder Server 9 läuft.' : ''}${ha ? ' HA-Gruppen werden von selbst zu HA-Regeln, sobald jeder Server 9 läuft; prüfen, dass sie da sind.' : ''} Die Weboberfläche ohne Cache neu laden (Cmd+Alt+R oder Strg+Umschalt+R).`,
    everyServerClean: '# auf jedem Server: keine Fehler',
    unsetNoout: '# Umverteilen wieder erlaubt',
    insecureKeys: '# HEALTH_OK (oder die Warnung zu unsicheren Schlüsseln, siehe oben)',
    haRules: '# auf dem Server mit dem HA-Manager: Gruppen zu Regeln umgezogen, keine Fehler',
    modernize: '# optional: die übrigen .list-Dateien im neuen Format',
    pbsTitle: 'Proxmox Backup Server von 3 auf 4 aktualisieren',
    pbsDetail:
      'Auf dem Backup-Server, in einem eigenen Wartungsfenster und nach der Anleitung „Upgrade from 3 to 4“: Version 3.4.2 oder neuer, ein sauberer Bericht des Prüfprogramms, eine Kopie seiner Konfiguration und 10 GB frei. Der Datastore ist so lange nur lesbar, Backups pausieren.',
    pbsMin: '# mindestens 3.4.2',
    pbsConfig: '# eine Kopie seiner Konfiguration',
    pbsSpace: '# mindestens 10 GB frei',
    readOnly: '# Backups pausieren, Wiederherstellen geht weiter',
    writeFilesPbs:
      '# die Paketquellen-Datei unten schreiben, die alte PBS-Zeile (.list) entfernen, dann:',
    running: '# active (running)',
  },
  settings: {
    everyServer: {
      title: (title) => `${title} (jeder Server)`,
      detail: (detail) => `Auf jedem Server, einer nach dem anderen. ${detail}`,
    },
    toEnterprise:
      'In der Weboberfläche unter Server → Updates → Repositories die Enterprise-Repositories aktivieren und die No-Subscription-Repositories deaktivieren, auch für Ceph, falls im Einsatz.',
    toNoSubscription:
      'In der Weboberfläche unter Server → Updates → Repositories prüfen, dass nur die No-Subscription-Repositories aktiv sind.',
    onEvery: '# auf jedem Server',
    sshOff: {
      title: 'SSH mit Passwort wieder erlauben',
      detail:
        'Die Einstellung von Proxmox VE gilt wieder: root kann sich per SSH mit Passwort anmelden.',
    },
    syslogOff: {
      title: 'Logs nicht mehr senden',
      detail: 'Ab jetzt liegen die Logs nur noch auf den Servern selbst.',
    },
    acmeOff: {
      title: 'Let’s-Encrypt-Erneuerung stoppen',
      detail: 'Sonst würde die nächste Erneuerung das alte Zertifikat zurückbringen.',
    },
    certificateOff: {
      title: 'Zurück zum Zertifikat von Proxmox VE',
      detail:
        'Die Weboberfläche verwendet wieder ihr eigenes Zertifikat, und Browser warnen davor.',
    },
    haOff: {
      title: 'Hochverfügbarkeit ausschalten',
      detail:
        'Die Gäste verlassen die HA-Verwaltung und laufen weiter; nach einem Serverausfall startet sie niemand anderswo neu. Übrige HA-Regeln oder -Gruppen lassen sich in der Weboberfläche löschen (Rechenzentrum → HA).',
      list: '# zeigt die Gäste unter HA',
      remove: '# einmal pro Gast; er läuft weiter',
      policy: '# /etc/pve/datacenter.cfg: die Zeile "ha: shutdown_policy=migrate" entfernen',
    },
    timeCheck: '# nach einer Minute: der mit * ist der, der gilt',
    timeOff: {
      pbs: 'Der Backup-Server fragt weiter die alten: Nimm sie dort ebenfalls aus /etc/chrony/sources.d und führ chronyc reload sources aus.',
      title: 'Zurück zu den Zeitservern von Debian',
      detail:
        'Die Server holen die Zeit wieder aus dem Internet: Der UDP-Port 123 muss für sie nach draussen offen sein.',
    },
    lldpOff: {
      title: 'lldpd entfernen',
      detail:
        'Die Server sagen den Switches nicht mehr, wer sie sind, und die Verkabelung wird nicht mehr geprüft.',
    },
    gpuOff: {
      title: (hosts) =>
        hosts
          ? `GPU-Passthrough auf ${hosts} zurücknehmen`
          : 'GPU-Passthrough zurücknehmen (jeder Server)',
      detail:
        'Zuerst die durchgereichten Geräte aus den Gästen entfernen (Hardware → PCI Device). Danach ein Server nach dem anderen, seine Gäste vorher verschoben.',
      reboot: '# ein Server nach dem anderen, Gäste vorher verschoben',
    },
    nestedOff: {
      title: 'Verschachtelte Virtualisierung zurücknehmen',
      detail:
        'Den Gästen statt „host“ wieder einen allgemeinen CPU-Typ geben, damit sie zwischen Servern mit verschiedenen CPUs wechseln können. Das gilt, sobald der Gast heruntergefahren und neu gestartet wurde.',
      each: '# pro Gast mit dem Typ „host“',
    },
    managerOff: {
      title: 'Den Cluster aus dem Datacenter Manager nehmen',
      detail:
        'Zuerst den Cluster dort unter Remotes entfernen, damit er nicht mehr abgefragt wird. Dann den Token löschen, den er hier angelegt hat: Wer ihn hat, könnte die Server weiterhin verwalten.',
      list: '# zeigt die Tokens; der des Datacenter Managers heisst meist pdm-…',
      token: '# mit dem Namen aus der Liste',
    },
    monitoringOff: {
      title: 'Die alte Art der Überwachung entfernen',
      detail:
        'Erst wenn die neue Werte zeigt, falls es eine gibt. Der Verlauf auf dem Monitoring-Server bleibt.',
    },
    upsRoomOff: {
      title: (hosts) => `Das Herunterfahren durch die USV auf ${hosts} beenden`,
      detail: (hosts) =>
        `Dort ist keine USV mehr geplant. Danach stoppt ein längerer Stromausfall ${hosts} hart.`,
      on: (hosts) => `# auf ${hosts}`,
    },
    upsOff: {
      title: 'Das Herunterfahren durch die USV beenden',
      detail: 'Auf jedem Server. Danach stoppt ein längerer Stromausfall die Server hart.',
    },
    alertsOff: {
      title: 'Benachrichtigungsziel entfernen',
      detail:
        'Zuerst die Regeln, dann das Ziel, auf das sie zeigen. Danach erfährt niemand von einem fehlgeschlagenen Backup oder einem Server, den der Cluster zwangsweise neu gestartet hat, ausser das eingebaute Mail-Ziel erreicht jemanden.',
    },
    alertsFewer: {
      title: 'Ein Benachrichtigungsziel entfernen',
      detail:
        'Die Regeln gehen weiter an die Ziele, die bleiben; dann wird das entfernt, das nicht mehr geplant ist.',
    },
    maintenanceNet: {
      title: 'Die Fernwartung umziehen, ein Gerät nach dem anderen',
      detail:
        'Die Server und ihre VMs laufen die ganze Zeit weiter. In dieser Reihenfolge sperrt sich niemand aus:\n1. Das neue VLAN ist auf den Switches, und der Router kennt das Netz (die Schritte zum Netzwerk, vor diesem).\n2. Melde dich beim Controller eines Servers an der alten Adresse an und schau, ob seine Konsole aufgeht: Dann gibt es einen Weg zurück.\n3. Trag dort die neue Adresse, die Netzmaske und das Gateway ein und speichere. Die Seite antwortet nicht mehr: Das ist richtig.\n4. Nimm am Switch den Port dieses Controllers ungetaggt ins neue VLAN.\n5. Öffne den Controller an der neuen Adresse und dort die Konsole. Erst dann der nächste Server.\n6. Die Switches kommen zuletzt, einer nach dem anderen, mit jemandem vor Ort oder einem seriellen Kabel zur Hand: Gib dem Switch die neue Adresse neben der alten, melde dich dort an, und erst dann nimm die alte weg und speichere.',
    },
    cephAlertsOff: {
      title: 'E-Mail-Alarme von Ceph ausschalten',
      detail:
        'Die eigenen E-Mails von Ceph brauchen den SMTP-Server, den das Ziel nicht mehr nutzt.',
    },
    pbsNamespace: {
      title: (space) => `Backups in den Namespace ${space} schicken`,
      titleOff: 'Backups in den Datastore selbst schicken',
      detail:
        'Die bisherigen Backups bleiben, wo sie sind, neue gehen an den neuen Ort. Das erste jedes Gastes liest alles, braucht aber kaum mehr Platz, da der Datastore gleiche Daten nur einmal hält. In der Liste der Backups zeigt Proxmox VE dann nur den neuen Ort: Um ein älteres wiederherzustellen, sieh in der Weboberfläche des Backup-Servers nach oder stell kurz den alten Ort wieder ein. Sobald kein altes Backup mehr gebraucht wird, lösch sie dort.',
      onPbs: '# auf dem Backup-Server',
      onPve: '# auf einem Server des Clusters',
      status: '# muss „active“ sagen',
      runNow: '# danach Rechenzentrum → Backup → Jetzt ausführen, und schauen, ob es gut endet',
    },
    pbsOff: {
      title: 'Proxmox Backup Server ausser Betrieb nehmen',
      detail:
        'Erst wenn die neuen Backups laufen und testweise wiederhergestellt wurden. Der Job und der Speichereintrag gehen; die Backups bleiben auf dem Backup-Server. Ihn behalten, bis das letzte noch benötigte Backup abgelaufen ist.',
      list: '# zeigt die Jobs mit ihrer ID',
      storage: '# entfernt nur den Eintrag, nicht die Backups',
    },
    storageJobsOff: {
      title: (ids) => `Backups nach ${ids} beenden`,
      detail:
        'Erst wenn die neuen Backups laufen und zur Probe wiederhergestellt wurden. Die Jobs fallen weg; die Backups auf dem Speicher bleiben, bis du sie löschst.',
    },
    veeamOff: {
      title: 'Veeam ausser Betrieb nehmen',
      detail:
        'Erst wenn die neuen Backups laufen und testweise wiederhergestellt wurden. Die Jobs in der Veeam-Konsole deaktivieren, dort die Proxmox-VE-Server und ihre Worker entfernen und das Repository behalten, bis das letzte noch benötigte Backup abgelaufen ist.',
    },
    otherBackupOff: {
      title: (name) => `${name || 'Bisherige Backup-Lösung'} ausser Betrieb nehmen`,
      detail:
        'Erst wenn die neuen Backups laufen und testweise wiederhergestellt wurden. Ihre Jobs anhalten, ihren Zugang zu den Servern und ihre Agenten in den Gästen entfernen und ihren Speicher behalten, bis das letzte noch benötigte Backup abgelaufen ist.',
    },
    offsiteOff: {
      title: 'Externe Kopie beenden',
      detail:
        'Es verlassen keine neuen Kopien mehr das Gebäude: Ein Brand oder Ransomware trifft dann die einzigen Backups. Bestehende Kopien bleiben, bis sie gelöscht werden. Bei Veeam den Backup-Copy-Job in der Konsole deaktivieren.',
      onOffsite: '# auf dem externen Backup-Server:',
      onPrimary: '# auf dem Backup-Server hier:',
    },
    encryptionOff: {
      title: 'Backup-Verschlüsselung ausschalten',
      detail:
        'Neue Backups werden unverschlüsselt geschrieben, und das erste überträgt alles neu. Den Schlüssel behalten: Ohne ihn lassen sich die bisherigen Backups nicht wiederherstellen.',
      copy: '# auch ausserhalb des Clusters aufbewahren',
    },
  },
  update: {
    jobId: '# die ID des vorhandenen Jobs',
    allGroups:
      '# ersetzt alle Gruppen des Benutzers: andere, in denen er ist, mit Kommas dazuschreiben',
    userGone: '# nicht mehr geplant; ohne das Konto meldet sich damit niemand mehr an',
    jobGone: '# nicht mehr geplant; seine Backups bleiben',
    whole: (detail) =>
      `Andere haben diesen Cluster eingerichtet, und niemand hat gelesen, ob er das schon hat. Darum steht der Schritt ganz hier: Er legt an, was fehlt, und darf nochmals laufen, wo es schon da ist. Der Schritt wie geplant: ${detail}`,
    haPick:
      'niemand hat welche gewählt: Diese laufen jetzt und können umziehen. Welche die HA überwacht, wählst du auf der Seite jeder VM: „Bei einem Ausfall auf einem anderen Server neu starten (HA)“',
    messages:
      'Führ das auf einem beliebigen Server aus. Es legt an, was an Ziel und Regeln fehlt, setzt Vorhandenes auf deine Angaben und schickt eine Testmeldung. Passwort oder Token setzt du selbst ein; es bleibt nur auf den Servern. Schau danach, ob die Meldung angekommen ist.',
    groupThere: '# meldet, dass es sie gibt, wo es sie gibt: dann weiter',
    keepKey: '# nur wenn die Backups verschlüsselt sind: Mit dem Eintrag geht auch der Schlüssel',
    storageStays: '# die Adresse eines Eintrags ist fest; die Backups bleiben auf dem Server',
    keyBack: '# nur wenn die Backups verschlüsselt sind',
    job: 'Den Backup-Job ändern',
    title: (title) => `Anpassen: ${title}`,
    detail: (detail) =>
      `Dieser Schritt ist im Ziel anders. Nur der Unterschied steht hier: die Zeilen, die jetzt auszuführen sind, und die nicht mehr geplanten als Kommentar; eine Datei steht ganz da. Was schon besteht, wird geändert (pvesh set oder in der Weboberfläche), nicht ein zweites Mal angelegt. Der Schritt wie geplant: ${detail}`,
    removed: (line) => `# nicht mehr geplant: ${line}`,
  },
  interruption: {
    title: 'Unterbruch:',
    none: 'keiner. Kein Gast steht still oder verliert sein Netz.',
    byHand:
      'nicht bekannt. Einen Teil dieser Änderung plant StrataProx nicht, siehe unten: Was stillsteht, hängt davon ab, wie du es machst.',
    guestNetwork:
      'Jeder Gast verliert sein Netzwerk für ein paar Sekunden, wenn er in sein neues Netz wechselt, einer nach dem anderen.',
    reload:
      'Jeder Server verliert sein Netzwerk für ein paar Sekunden, einer nach dem anderen. Die Gäste bleiben, wo sie sind; plan es ausserhalb der Arbeitszeit.',
    servers:
      'Ein Server nach dem anderen fehlt, je etwa 30 Minuten. VMs ziehen vorher um und laufen weiter; Container starten beim Umzug neu. Was nur ein Server ausführen kann, steht solange still.',
    repair:
      'Nur was ersetzt wird, ist weg. Die Schritte unten bringen es zurück und fassen sonst nichts an.',
    leaves:
      'Der Server, der geht, ist danach weg, die anderen laufen weiter. VMs ziehen zuerst auf sie um und laufen dabei weiter; Container starten beim Umzug neu.',
    repairMore:
      'Was ersetzt wird, ist weg. In diesem Plan steht mehr als die Reparatur: Die Planung wurde inzwischen bearbeitet, und diese Schritte betreffen auch andere Server.',
    slower:
      'keiner, aber kein Grund zur Sorglosigkeit: Die Gäste laufen langsamer, während die Daten auf andere Disks kopiert werden, und bis die letzte Kopie gemacht ist, kann ein weiterer Ausfall Daten kosten.',
    restarts: (n) =>
      n === 1
        ? '1 VM muss heruntergefahren und wieder gestartet werden.'
        : `${n} VMs müssen heruntergefahren und wieder gestartet werden.`,
    slowerToo:
      'Gäste laufen ausserdem langsamer, solange die Daten auf andere Disks kopiert werden, und bis die letzte Kopie da ist, kann ein weiterer Ausfall Daten kosten.',
    guestEdits:
      'Auch VMs wurden bearbeitet. Manche Einstellung, etwa Kerne, RAM oder die Art einer Disk, gilt erst, wenn die VM heruntergefahren und neu gestartet wurde.',
    vms: (names) => `Betroffene VMs: ${names}.`,
  },
  prune: {
    list: '# die Regeln des Backup-Servers heute, und wie sie heissen',
    onlyMore: '# nur, wenn die Regel dort nicht mehr behält als das: Eine kürzere löscht Backups',
    onPurpose: '# nur, wenn du ältere Backups endgültig löschen willst:',
    unknown:
      'Wie lange der Backup-Server heute Backups behält, wurde nicht gelesen. Schau zuerst seine Regel an: Eine, die weniger behält, löscht noch in derselben Nacht Backups.',
    keepsAll: (host, wanted) =>
      `${host} löscht heute kein Backup. Die Planung behält ${wanted}: Mit dieser Regel wird alles Ältere gelöscht. Der Befehl steht darum als Kommentar da; führ ihn nur aus, wenn du das willst.`,
    several: (host, n) =>
      `${host} hat ${n} Regeln für diesen Datastore, oder eine für einen Teil davon. Ändere die richtige, und keine ungewollt auf weniger, als sie jetzt behält: Das löscht Backups.`,
    today: (host, now, then) => `Heute behält ${host} ${now}. Danach ${then}.`,
    less: (wanted) =>
      `Die Planung behält stellenweise weniger (${wanted}). Damit kein Backup ungefragt gelöscht wird, bleibt die grössere Zahl; die kürzere Regel steht als Kommentar da.`,
    jobsToo: (keep) =>
      `Auch Proxmox VE löscht: Seine Backup-Jobs behalten ${keep}, und was sie löschen, ist weg, egal was der Backup-Server behalten würde. Um weiter zurückzukommen, ändere auch die Aufbewahrung dieser Jobs (Rechenzentrum → Backup → Bearbeiten → Retention).`,
  },
  storage: {
    cls: {
      settings: 'Nur Einstellungen',
      rewrite: 'Daten neu geschrieben',
      move: 'Daten verschoben',
    },
    clsHint: {
      settings: 'Nichts wird verschoben: die Gäste laufen auf ihrem Speicher weiter.',
      rewrite:
        'Die Daten bleiben in ihrem Speicher: Ceph legt Kopien an, löscht oder verschiebt sie, oder ZFS schreibt eine neue Disk voll. Solange kopiert wird, sind die Gäste langsamer.',
      move: 'Gast-Disks ziehen auf anderen Speicher um, ein Gast nach dem anderen; die alte Kopie bleibt, bis der Gast geprüft ist.',
    },
    planned: 'Unten geplant.',
    describe: (c, primary) => {
      const proto = {
        iscsi: 'iSCSI',
        fc: 'Fibre Channel',
        sas: 'SAS',
        'nvme-tcp': 'NVMe/TCP',
        'nvme-roce': 'NVMe/RoCE',
        'nvme-fc': 'NVMe/FC',
        nfs: 'NFS',
        smb: 'SMB',
      } as Record<string, string>;
      switch (c.area) {
        case 'primary':
          return `Speicher für neue VMs: ${primary[c.from]} → ${primary[c.to]}`;
        case 'blockProtocol':
        case 'fileProtocol':
          return `Protokoll: ${proto[c.from]} → ${proto[c.to]}`;
        case 'multipath':
          return `Pfade zum SAN: ${c.from} → ${c.to}`;
        case 'replicas':
          return `Ceph-Kopien jedes Objekts: ${c.from} → ${c.to}`;
        case 'osds':
          return `OSDs auf ${c.hosts.join(', ')}`;
        case 'mirror':
          return c.to === 'metro'
            ? 'SAN: ein Array → gespiegeltes Paar'
            : 'SAN: gespiegeltes Paar → ein Array';
        case 'extra':
          return `${c.op === 'add' ? 'Speicher hinzugefügt' : 'Speicher entfernt'}: ${c.id} (${kindName(c.kind, primary)})`;
        case 'extraContent':
          return `${c.id} hält: ${contentNames(c.from)} → ${contentNames(c.to)}`;
        case 'copies':
          return c.on
            ? 'ZFS: Die VMs werden auf einen anderen Server kopiert'
            : 'ZFS: Die VMs werden nicht mehr auf einen anderen Server kopiert';
        case 'mark':
          return `Neue VMs kommen auf: ${c.from} → ${c.to}`;
        case 'grow':
          return `Grössere Disks in ${c.id}: ${c.disks} × ${c.from} TB → ${c.disks} × ${c.to} TB`;
        case 'spread':
          return `${c.id} auch auf ${c.hosts.join(', ')}`;
        case 'extraPaths':
          return `Pfade zu ${c.id}: ${c.from} → ${c.to}`;
      }
    },
    space: (s, tb) =>
      s.state === 'unknown'
        ? s.reason === 'noData'
          ? 'Platz: unbekannt. Die Datenmenge der Gäste eintragen (Schritt Speicher, geplante Daten), um ihn zu prüfen.'
          : 'Platz: nicht geprüft. Die Kapazität des neuen Speichers steht nicht im Plan; prüfen, dass er die Gäste fasst.'
        : s.state === 'ok'
          ? `Platz: passt. ${tb(s.dataTb)} Daten, bis ${tb(s.safeTb)} bleibt genug Reserve.`
          : `Platz: passt nicht. ${tb(s.dataTb)} Daten, aber nur bis ${tb(s.safeTb)} bleibt genug Reserve${s.full ? ', und über 95 % schreibt Ceph nicht mehr' : ''}. Vor dem Start mehr Platz einplanen.`,
  },
  mirror: {
    onHost: (host) => `# auf ${host}, ein Server nach dem anderen:`,
    existing:
      'Die LUN bzw. der Namespace, den die Gäste jetzt nutzen, wird der gespiegelte: Die Arrays kopieren ihn auf das zweite Array, während die Gäste weiterlaufen. Warten, bis die erste Kopie vollständig ist, bevor sich ein Server mit dem zweiten Array verbindet.',
    pathsTitle: 'Jeden Server mit dem zweiten Array verbinden',
    pathsDetail:
      'Ein Server nach dem anderen: Seine Pfade zum zweiten Array kommen zum selben Gerät hinzu, die Gäste merken nichts. Die Pfadzahl vor dem nächsten Server prüfen.',
    zoneFirst:
      'Zuerst die Ports jedes Servers auf beiden Fabrics zu den Ports des zweiten Arrays zonen.',
    rescan: '# findet die neuen Pfade',
    pathsBoth: (paths) => `# ${paths * 2} Pfade pro LUN: ${paths} zu jedem Array`,
    pathsOne: (paths) => `# ${paths} Pfade pro LUN, alle zu Array A`,
    preferATitle: 'Alle I/O auf Array A legen',
    preferADetail:
      'Auf den Arrays: jeden Server Array A bevorzugen lassen, damit die Pfade zu Array B nichts mehr tragen. Auf jedem Server prüfen, bevor ein Pfad entfernt wird.',
    optimizedA: '# nur die Pfade zu Array A „optimized“',
    activeA: '# die aktive Gruppe: die Pfade zu Array A',
    unpathsTitle: 'Die Pfade zu Array B entfernen',
    unpathsDetail:
      'Zuerst auf Array B die LUN bzw. den Namespace von jedem Server abmelden. Dann auf jedem Server die übrigen Pfade entfernen, damit keine toten Pfade bleiben.',
    failedPaths: '# die Pfade zu Array B erscheinen jetzt als ausgefallen',
    perPath: '# einmal für jeden davon',
    arrayB: '# die Controller von Array B',
    perController: '# einmal für jeden davon',
    discovery: '# seine Discovery-Einträge (TCP, RoCE)',
    splitTitle: 'Das Spiegelpaar auf den Arrays auflösen',
    splitDetail:
      'Auf den Arrays: das Spiegelpaar beenden, sodass Array A die LUN allein hält, und den Witness dafür entfernen. Die Kopie auf Array B wird nicht mehr genutzt; löschen, sobald sie nicht mehr gebraucht wird.',
  },
  sites: {
    moveTitle: (host, letter) => `${host} in Raum ${letter} umziehen`,
    moveDetail: (ha) =>
      `Ein Server nach dem anderen und nur, solange der Cluster gesund ist: Zuerst ziehen seine Gäste um, dann wird er heruntergefahren, umgezogen, im neuen Raum an dieselben Switch-Ports angeschlossen und gestartet. ${ha ? 'Der Wartungsmodus lässt HA die Gäste verschieben und hält sie fern, bis der Server zurück ist.' : 'Ohne HA seine Gäste selbst migrieren.'} Vor dem nächsten Server auf das Quorum warten.`,
    maintenance: '# seine Gäste ziehen zu den anderen',
    empty: (host) => `# ${host} im Wartungsmodus, keine Gäste mehr`,
    latencyFirst:
      'Corosync braucht LAN-Latenz auf jedem Link zwischen den Räumen: Hin und zurück deutlich unter 5 ms, am besten unter 2 ms, ohne Verlust. Prüf es auf jedem Corosync-Link, bevor der erste Server umzieht.',
    latencyMoved: (host, more) =>
      `Corosync braucht LAN-Latenz auf jedem Link zwischen den Räumen: Hin und zurück deutlich unter 5 ms, am besten unter 2 ms, ohne Verlust. ${host} steht als Erster dort, jetzt lässt es sich messen. Ist es langsamer, bring ${host} zurück${more ? ', bevor der nächste Server umzieht' : ''}.`,
    migrate: (host) =>
      `# jeden Gast von ${host} wegbringen: qm migrate <VMID> <Ziel> --online, Container mit pct migrate <CTID> <Ziel> --restart`,
    shutdown: (host, letter) => `# auf ${host}; dann in Raum ${letter} umziehen und starten`,
    back: (host) => `# ${host} zurück, Quorate: Yes`,
  },
  addresses: {
    restart: '# der Cluster nennt diesen Server ab jetzt mit der neuen Adresse',
    hosts: '# die neue /etc/hosts (unten) schreiben',
    updatecerts: '# sein Zertifikat und Host-Schlüssel für die neue Adresse, auf jedem Server',
    detail: (host) =>
      `Die Management-Adresse von ${host} ändert sich: die SSH-Sitzung endet beim Neuladen, also an der Konsole weitermachen oder mit der neuen Adresse verbinden. Jeder Server braucht die neue /etc/hosts.`,
  },
  migrationNetwork: {
    title: 'Dem Cluster sagen, über welches Netz Gäste umziehen',
    newOne:
      'Erst wenn jeder Server seine Adresse im neuen Netz hat. Bis dahin nennen Migration und ZFS-Replikation noch das alte und können fehlschlagen; verschieb solange keinen Gast.',
    management:
      'Bevor der erste Server seine Adresse im alten Netz verliert. Ohne diesen Eintrag nutzen Migration und ZFS-Replikation das Management-Netz.',
    check: '# keine Zeile „migration:“ = das Management-Netz',
  },
  meshOff: {
    title: 'Das Routing des Full Mesh ausschalten',
    detailFabric:
      'Nichts nutzt das Mesh zwischen den Servern mehr. Seine SDN-Fabric geht, einmal für den ganzen Cluster; die Kabel können nach den nächsten Schritten weg.',
    detailFrr:
      'Nichts nutzt das Mesh zwischen den Servern mehr. FRR wird auf jedem Server ausgeschaltet; die Kabel können nach den nächsten Schritten weg.',
    fabric: '# Rechenzentrum → SDN → Fabrics: die Fabric „mesh“ löschen, dann SDN → Apply',
    everyServer: '# auf jedem Server',
  },
  corosync: {
    whyCorosync: 'Die Corosync-Links ändern sich.',
    whyNetwork: 'Jeder Server lädt sein Netzwerk neu.',
    whyLonely:
      'Ist einer von zwei Servern aus, hat der andere keine Mehrheit. HA würde ihn ebenfalls neu starten, mit allen Gästen darauf.',
    whileOff: (other, host) => `# auf ${other}, sobald ${host} aus ist:`,
    alone: (host) =>
      `# ${host} ist aus, und einer von zweien hat keine Mehrheit; wird von selbst wieder normal, sobald ${host} zurück ist`,
    haOffTitle: 'HA pausieren',
    haOffDetail:
      'Ein Server, der bei aktivem HA das Quorum verliert, startet sich nach etwa einer Minute selbst neu (Fencing). Das Stoppen der HA-Dienste auf jedem Server schaltet das ab; die Gäste laufen weiter, aber nichts wird anderswo neu gestartet, bis HA wieder läuft.',
    everyServerFirst: '# zuerst auf jedem Server:',
    thenEveryServer: '# dann auf jedem Server:',
    haOnTitle: 'HA wieder starten',
    haOnDetail: 'Sobald jeder Link verbunden und der Cluster seine Mehrheit hat.',
    confTitle: 'Die Corosync-Links in corosync.conf ändern',
    confDetail:
      'Der dokumentierte Weg: Eine Kopie wird bearbeitet, ihre config_version um eins erhöht und in einem Zug an ihren Platz verschoben; Corosync übernimmt die neue Datei auf jedem Server. Ein Link behält durchgehend seine Adressen, so bleibt die Mehrheit erhalten.',
    edit: '# in der nodelist, pro Server:',
    nodeLine: (host, l0, l1) => `#   ${host}: ring0_addr: ${l0}${l1 ? `, ring1_addr: ${l1}` : ''}`,
    addInterface: '#   totem: interface { linknumber: 1 } hinzufügen',
    removeInterface: '#   totem: interface { linknumber: 1 } und jede ring1_addr entfernen',
    version: '#   totem: config_version eins höher als jetzt',
    links: '# auf jedem Server: jeder Link mit jedem anderen Server verbunden',
  },
  ports: {
    together:
      '# die Switch-Seite, im selben Fenster (Konsole offen: der Server ist abgeschnitten, bis beide passen):',
    line: (sw, port, lag, untagged, tagged, mtu) =>
      `#   Switch ${sw}, ${port}: ${lag ? `in ${lag} (LACP)` : 'kein LAG'}, ${untagged === null ? 'kein ungetaggtes VLAN' : untagged === 'native' ? 'ungetaggt, VLAN ohne Nummer' : `ungetaggt VLAN ${untagged}`}${tagged ? `, tagged ${tagged}` : ''}${mtu !== 1500 ? `, MTU ${mtu}` : ''}`,
    unused: (sw, port) => `#   Switch ${sw}, ${port}: nicht mehr genutzt`,
    bondCheck: (mode, members) =>
      `# Bonding Mode: ${mode}; ${members} Mitglieder, jedes MII Status: up`,
    detail: (host) =>
      `Auch seine Ports ändern sich: die im Schritt aufgeführten Switch-Ports direkt bevor ${host} neu lädt ändern, denn beide Seiten funktionieren erst, wenn sie zusammenpassen. Legt der Timer die alte Datei zurück, auch die Switch-Ports zurückstellen.`,
  },
  mtu: {
    switchTitle: 'Jumbo Frames auf den Switch-Ports erlauben',
    switchDetail:
      'Bevor ein Server MTU 9000 nutzt: die MTU dieser Ports auf das Maximum des Switches setzen (oft 9216), auf beiden Switches; bei einem LACP-Bond auf seinem Port-Channel. Ein Switch-Port mit grösserer MTU als sein Server schadet nicht.',
    switchLine: (sw, port, bond, host) =>
      `# Switch ${sw}, ${port}${bond ? ` (${bond})` : ''} zu ${host}: MTU 9216 (oder das Maximum des Switches)`,
    checkTitle: (mtu) => `MTU ${mtu} durchgängig prüfen`,
    checkDetail: (mtu, size) =>
      `Sobald jeder Server sein neues Netzwerk hat: von jedem Server ein Ping mit ${size} Bytes (MTU ${mtu} minus 28 Bytes Header), der nicht fragmentiert werden darf, zu jedem anderen Server in jedem Netz, das sich ändert. Jeder Ping muss antworten.${mtu > 1500 ? ' „Message too long“ oder keine Antwort heisst, ein Server oder Switch-Port hat noch die alte MTU.' : ''}`,
  },
  cables: {
    addTitle: 'Neue Kabel, und wohin jedes gehört',
    addDetail:
      'Das ist die Liste für die Schritte darunter: Jedes Kabel kommt mit seinem Gerät oder seiner Netzwerkkarte hinein, nicht vorher. Hak es ab, sobald du die Kabel bereit hast. Die Ports eines Switches stehen nur dort, wo die Planung sie kennt.',
    access: (vlan, mtu) => `VLAN ${vlan} ungetaggt${mtu > 1500 ? `, MTU ${mtu}` : ''}`,
    trunk: (lag, untagged, tagged, mtu) =>
      [
        lag && `LACP ${lag}`,
        typeof untagged === 'number' && `VLAN ${untagged} ungetaggt`,
        untagged === 'native' && 'ungetaggt, VLAN ohne Nummer',
        tagged.length > 0 && `getaggt ${tagged.join(', ')}`,
        mtu > 1500 && `MTU ${mtu}`,
      ]
        .filter(Boolean)
        .join(', '),
    lagFirst:
      'Mehrere Kabel zwischen zwei Switches brauchen ihre LAG auf beiden Seiten, bevor das zweite eingesteckt wird: Ohne sie sind sie eine Schleife.',
    moveTitle: 'Kabel an einen anderen Port umstecken',
    moveDetail:
      'Eines nach dem anderen. Gib dem neuen Port zuerst seine VLANs, wie im Portplan; ein Server mit einem Bond bleibt über sein anderes Kabel erreichbar.',
    moveLine: (sw, from, at, to) => `# ${sw}: ${to} von Port ${from} an Port ${at}`,
    place: (device, port) => (port ? `${device}, Port ${port}` : device),
    moveAway: (what, from, to) => `# ${what}: von ${from} zu ${to}`,
    removeTitle: 'Die Kabel ausstecken, die nichts mehr nutzt',
    removeDetail:
      'Zuletzt, wenn die Schritte davor erledigt sind. Vor dem Ausstecken beide Enden ansehen: Es zählt das Etikett, nicht die Farbe.',
    neverThere:
      'beim letzten Lesen hatte der Server keinen solchen Port: Dann gibt es nichts zu ziehen',
    oldCable: (speed) => `das alte Kabel mit ${speed}; der Name ist der von vor dieser Änderung`,
    notThat: (port) => `das neue Kabel in ${port} stecken lassen: Es ist in Gebrauch`,
    nowCalled: (port) => `dieser Port heisst inzwischen ${port}`,
    line: (sw, port, to, old = false) =>
      port
        ? `# ${sw}, Port ${port}: ${to}`
        : old
          ? `# ${sw}: ${to}`
          : `# ${sw}, ein freier Port: ${to}`,
  },
  vlans: {
    guestAddTitle: (name) => `Das neue Netz ${name} benutzen`,
    guestAddDetail: (vlan, subnet) =>
      `Auf den Servern ändert sich nichts: Ihre Bridge trägt schon jedes VLAN. Gib VLAN ${vlan} zuerst sein Gateway auf dem Router oder der Firewall${subnet ? ` (${subnet})` : ''}, und DHCP, falls Gäste Adressen bekommen sollen. Für eine VM, die hinein soll, wähl das Netz zuerst auf ihrer Seite in StrataProx: Dann hat dieser Plan den Befehl für sie, und die Seite nennt sie nicht abweichend. Von Hand: Hardware → Network Device → VLAN Tag ${vlan}. Sein Netzwerk ist kurz weg.`,
    guestSet: '# oder je Gast, auf seinem Server:',
    guestCt: '# seine übrigen Werte behalten: siehe pct config <CTID>',
    guestRemoveTitle: (name) => `Das Netz ${name} verlassen`,
    guestRemoveDetail: (vlan) =>
      `Kein Gast darf VLAN ${vlan} noch benutzen. Die Suche zeigt, wer es noch tut; gib diesen zuerst ein anderes Netz.`,
    guestFind: '# darf nichts ausgeben',
    inDesign: (names) => `# in StrataProx sind das: ${names}`,
    takenTitle: 'Diese VMs behalten ihr Netz nicht',
    takenDetail:
      'Niemand zieht sie um, aber das, worauf sie liegen, ändert sich. Willst du das nicht, geh zurück zur Planung. Sonst sag es denen, die sie nutzen, und mach es, wenn sie darauf verzichten können.',
    takenLine: (guest, network, where) => `# ${guest}, auf ${network}: danach ${where}`,
    switchedTitle: 'Die VMs auf das andere Netz legen',
    switchedDetail:
      'Ihre Bridge heisst jetzt anders, oder sie sind in der Planung woanders. Bis das erledigt ist, haben sie kein Netz. Die Befehle behalten die MAC-Adresse und alles andere der Netzwerkkarte.',
    switchedWhere: '# auf jedem Server; wo eine VM nicht ist, passiert nichts',
    switchedLine: (names, from, to) => `# ${names}: ${from} → ${to}`,
    bridgesTitle: 'Die Gäste vom SDN auf die Bridges umstellen',
    bridgesDetail:
      'Die Server bleiben, wie sie sind: Ihre Bridges tragen schon jedes VLAN. Hänge die Netzwerkkarte jedes Gastes von seinem VNet an die Bridge, ein Gast nach dem anderen; sein Netz ist kurz weg. Danach gehen die VNets und die Zone.',
    onVnet: (id) => `# Gäste im VNet ${id}`,
    trunkLine: (sw, host, port, bond, vlans, at = '') =>
      `# Switch ${sw}, ${at ? `Anschluss ${at}: ` : ''}${port}${bond ? ` (${bond})` : ''} zu ${host}: VLAN ${vlans} getaggt`,
    targetPorts: 'Port-Plan des Ziels',
    switchAddTitle: 'Die neuen VLANs auf den Switch-Trunks hinzufügen',
    switchAddDetail:
      'Bevor ein Server oder Gast ein neues VLAN nutzt, es auf jedem Trunk zu den Servern und zwischen den Switches als tagged erlauben. Bei einem LACP-Bond auf seinem Port-Channel, nicht auf den einzelnen Ports. Der Port-Plan des Ziels steht unten; der unter „Vorbereiten“ zeigt den Stand vor dieser Änderung.',
    switchAddRouter: (at) =>
      `Der Port zum Router oder zur Firewall braucht sie auch, sonst kommt daraus nichts aus dem Haus${at ? `: ${at}` : ''}. Der Router selbst braucht in jedem neuen Netz eine Adresse, das Gateway seiner VMs, und die Regeln, wer was erreichen darf.`,
    portsTitle: 'Die VLANs dieser Switch-Ports einstellen',
    portsDetail:
      'So, wie die Planung sie jetzt hat. Neben den Servern merkt es nur, was dort eingesteckt ist.',
    portLine: (sw, port, what, vlans) =>
      `# ${sw}${port ? `, Port ${port}` : ''}${what ? ` (${what})` : ''}: ${vlans}`,
    portNone: 'kein VLAN mehr eingestellt',
    switchRemoveTitle: 'Die alten VLANs von den Switch-Trunks entfernen',
    switchRemoveWaits: (hosts) =>
      `Noch nicht: ${hosts} kann das neue Netzwerk nicht bekommen, wie der Schritt dafür sagt, und nutzt die alten VLANs weiter. Sobald jener Schritt eine Datei hat, nennt dieser die Ports.`,
    switchRemoveDetail:
      'Zuletzt: sobald kein Server und kein Gast diese VLANs mehr nutzt, sie von den Trunks zu den Servern nehmen.',
    sdnTitle: 'Die SDN-Zone und ihre VNets anlegen',
    sdnDetail:
      'Einmal für den ganzen Cluster, in der Shell irgendeines Servers (in der Weboberfläche: den Server anklicken, dann „Shell“): die Zone, ihre VNets und Subnetze, dann auf jeden Server angewendet. Danach das Netzwerkgerät jedes Gastes von der Bridge auf sein VNet umstellen, ein Gast nach dem anderen; sein Netzwerk ist kurz weg.',
    moveGuests:
      '# dann pro Gast sein Netzwerkgerät auf das VNet (oder in der Weboberfläche: Hardware → Netzwerkgerät):',
    moveGuest:
      '# alle übrigen Optionen dazu, die er hat (MAC, firewall=1, rate): siehe qm config <VMID>',
    vnetsTitle: 'Die VNets anlegen, ändern oder entfernen',
    vnetsDetail:
      'Einmal für den ganzen Cluster, in der Shell irgendeines Servers (in der Weboberfläche: den Server anklicken, dann „Shell“), und am Ende auf jeden Server angewendet. Ein VNet wird erst entfernt, wenn kein Gast es mehr nutzt: die Suche davor darf nichts ausgeben.',
    vnetAdd: (id) => `# neues VNet ${id}:`,
    vnetChange: (id) => `# VNet ${id} ändert sich:`,
    subnetChange: (id) =>
      `# auch sein Subnetz oder Gateway ändert sich: Rechenzentrum → SDN → VNets → ${id} → Subnetze`,
    vnetRemove: (id) => `# VNet ${id} fällt weg:`,
    unused: '# darf nichts ausgeben: kein Gast nutzt es mehr',
    apply: '# wendet es auf jeden Server an',
    guestsTitle: (tag) => `Die Gäste von VLAN ${tag} wegziehen`,
    guestsDetail: (tag, next) =>
      `VLAN ${tag} fällt weg${next ? `; Gäste bekommen stattdessen VLAN ${next}` : ''}. Jeden Gast finden, der es noch nutzt, und sein Netzwerkgerät ${next ? 'auf das neue Tag ' : ''}ändern, ein Gast nach dem anderen.`,
    onTag: (tag) => `# Gäste in VLAN ${tag}`,
    fixedToo:
      '# eine feste Adresse gehört zum alten Netz: gib ihr eine aus dem neuen, in der VM oder mit pct set <CTID> --net0',
    retag:
      '# pro Gast; alle übrigen Optionen dazu, die er hat (MAC, firewall=1, rate): siehe qm config <VMID>',
  },
  network: {
    stays: '# noch in Gebrauch: verschwindet am Ende der Änderung',
    staysDetail:
      'Die Datei enthält noch die alten Netze, da sie bis später in dieser Änderung gebraucht werden; ein Schritt am Ende nimmt sie heraus.',
    lastTitle: (host) => `Alte Netze von ${host} entfernen`,
    lastDetail: 'Nichts nutzt die alten Netze mehr, das ist also die endgültige Datei.',
    risk: {
      none: 'Ohne Unterbruch',
      server: 'Ein Server nach dem anderen',
      cluster: 'Der ganze Cluster',
    },
    riskHint: {
      none: 'Nichts verliert sein Netzwerk.',
      server:
        'Jeder Server verliert kurz sein Netzwerk: einer nach dem anderen, mit Konsolenzugang.',
      cluster:
        'Jeder Server ist beteiligt und das Quorum steht auf dem Spiel: ein Wartungsfenster planen.',
    },
    planned: 'Unten geplant: ein Schritt pro Server, jeder mit Sicherheitsnetz.',
    plannedOnce: 'Unten geplant, einmal für den ganzen Cluster.',
    plannedNone: 'Unten geplant: zuerst die Switch-Trunks, dann die Netze für VMs.',
    plannedCluster:
      'Unten geplant: HA pausiert, jeder Server mit Sicherheitsnetz, Corosync auf dem dokumentierten Weg geändert.',
    zonePending:
      'Eine Änderung der SDN-Zone selbst ist noch nicht geplant: in der Weboberfläche erledigen (Rechenzentrum → SDN → Zonen).',
    stepTitle: (host) => `Neues Netzwerk auf ${host}`,
    stepDetail: (host, minutes) =>
      `Erst, wenn der Server davor wieder da und gesund ist. Bevor ${host} sein Netzwerk neu lädt, wird eine Kopie der Datei behalten und ein Timer gestartet: verliert ${host} sein Netzwerk, legt der Timer nach ${minutes} Minuten die alte Datei zurück und ${host} kommt von selbst wieder. Sind alle Prüfungen bestanden, den Timer stoppen, um das neue Netzwerk zu behalten. Scheitert eine Prüfung, nichts tun und warten, oder das alte Netzwerk sofort zurückholen mit systemctl start strataprox-netback.service.`,
    console: (host) => `# die Konsole von ${host} offen haben (IPMI), falls sein Netzwerk wegfällt`,
    copy: '# der Weg zurück',
    timer: (minutes) => `# legt sie in ${minutes} Minuten zurück, ausser er wird gestoppt`,
    writeFile: '# die neue /etc/network/interfaces (unten) schreiben, dann:',
    gateway: '# das Gateway antwortet',
    keep: '# erst wenn alle Prüfungen oben bestanden sind: das neue Netzwerk behalten',
    vmsNow: '# danach gleich die VMs dieses Servers; wo eine VM nicht ist, passiert nichts',
    vmsDetail: (names) =>
      `Die VMs davon, die hier laufen, sind vom Neuladen bis zu den letzten Befehlen dieses Schritts ohne Netz: ${names}. Geh ihn ohne Pause durch.`,
    cardsTitle: (host) => `Die Namen der Netzwerkkarten von ${host} berichtigen`,
    cards: (host, names) =>
      `Laut letztem Lesen hat ${host} kein ${names}: Seine Karten heissen anders als in der Planung. Mit dieser Datei verlöre er sein Netzwerk, darum gibt StrataProx keine. Trag die Namen, die er hat, unter Netzwerk → Namen der Netzwerkports ein, oder lies die Server neu aus, falls die Karten seither umbenannt wurden.`,
    cardsFew: (host, names) =>
      `Laut letztem Lesen hat ${host} weniger Netzwerkports als die Planung: ${names} fehlt darin. Bestell die Karte und bau sie zuerst ein, dann lies die Server neu. Oder nimm diese Ports unter Netzwerk → Serverports aus der Planung. Bis dahin gibt StrataProx keine Datei, denn damit verlöre ${host} sein Netzwerk.`,
    cardsList: '# die Namen, die die Karten haben',
    minutesLabel: 'Sicherheitsnetz: altes Netzwerk zurücklegen nach (Minuten)',
    pending:
      'StrataProx plant diese Schritte noch nicht (v1.9): von Hand erledigen, ein Server nach dem anderen, mit Konsolenzugang und einer Kopie von /etc/network/interfaces.',
    describe: (c, role) => {
      switch (c.area) {
        case 'vlan':
          return c.op === 'add'
            ? `Neues VLAN für ${role}`
            : c.op === 'remove'
              ? `VLAN für ${role} entfernt`
              : `VLAN für ${role}: anderes Tag oder Subnetz`;
        case 'vnet':
          return c.op === 'add'
            ? `Neues VNet ${c.id}`
            : c.op === 'remove'
              ? `VNet ${c.id} entfernt`
              : `VNet ${c.id} geändert`;
        case 'zone':
          return 'Die SDN-Zone (Typ, Name oder EVPN-Einstellungen)';
        case 'stack':
          return c.to === 'sdn'
            ? 'Von Linux-Bridges zu Proxmox SDN'
            : 'Von Proxmox SDN zu Linux-Bridges';
        case 'mtu':
          return c.on
            ? 'Jumbo Frames (MTU 9000) in den Speichernetzen'
            : 'Zurück zu MTU 1500 in den Speichernetzen';
        case 'ports':
          return 'Netzwerkports, Bonds oder Bond-Modi';
        case 'bridges':
          return c.vlanAware
            ? 'VM-Bridges werden VLAN-aware'
            : 'VM-Bridges sind nicht mehr VLAN-aware';
        case 'guestVlan':
          return `Netz für VMs ${c.name ? `${c.name} (VLAN ${c.vlan})` : `VLAN ${c.vlan}`}: ${c.op === 'add' ? 'neu' : c.op === 'remove' ? 'entfernt' : 'geändert'}`;
        case 'portVlans':
          return 'VLANs anderer Kabel oder freier Switch-Ports';
        case 'serverNet':
          return `Netz der Server ${c.name ? `${c.name} (VLAN ${c.vlan})` : `VLAN ${c.vlan}`}: ${c.op === 'add' ? 'neu' : c.op === 'remove' ? 'entfernt' : 'geändert'}`;
        case 'moreBridges':
          return c.what ? `Bridges für VMs: ${c.what}` : 'Weitere Bridges für VMs';
        case 'gateway':
          return 'Standard-Gateway oder DNS-Server';
        case 'addresses':
          return 'Die Management-Adressen oder die Domäne der Server';
        case 'corosync':
          return 'Die Netze der Corosync-Links';
      }
    },
  },
  unplanned: {
    osdEncryption:
      'Die Verschlüsselung der Ceph-Disks: Ein OSD wird beim Anlegen verschlüsselt. Neue OSDs folgen dem Ziel; bestehende einzeln ersetzen, mit „Eine ausgefallene Disk ersetzen“, und dazwischen auf HEALTH_OK warten.',
    ssdClass:
      'Die Art der SSDs: Die Disks einzeln ersetzen, mit „Eine ausgefallene Disk ersetzen“, und jedes Mal warten, bis die Daten wieder vollständig sind.',
    bootDisk:
      'Die Boot-Disks der Server: Ein anderer Aufbau bedeutet, den Server neu zu installieren. Einen Server nach dem anderen, mit „Einen ausgefallenen Server ersetzen“.',
    oob: 'Die Fernwartung (wie die BMCs angeschlossen sind): Das sind Verkabelung und Einstellungen an den BMCs. Einen Server nach dem anderen ändern und seine Fernkonsole testen, bevor der nächste folgt.',
    pbsPlacement:
      'Der Ort des Proxmox Backup Servers: Den neuen neben dem alten aufsetzen, die Backups mit einem Sync-Job übernehmen lassen, dann den Speichereintrag auf ihn richten.',
    hostUplinks:
      'Die Kabel von QDevice, Backup-Server oder Speicher zu den Switches: ein Port oder einer an jedem Switch. Einstecken und den Bond auf dem Gerät selbst einrichten.',
    serverUplinks:
      'Die Kabel der Server gehen an andere Switches. Ein Kabel nach dem anderen umstecken und warten, bis sein Bond wieder beide Links hat; vorher am neuen Port die VLANs einstellen.',
    switchCount:
      'Die Anzahl der Switches: einen neuen einbauen, mit den anderen verbinden und ihm seine VLANs geben, bevor das erste Kabel umzieht. Einer, der wegfällt, kommt zuletzt weg.',
    storageAddress:
      'Die Adresse des NAS oder SAN: Proxmox VE nutzt weiter die alte. Die Gäste darauf stoppen oder verschieben, bevor der Speichereintrag mit der neuen Adresse neu angelegt wird.',
    rooms:
      'Switches, Speicher, Backup-Server oder QDevice ziehen in einen anderen Raum um. Ein Gerät nach dem anderen, und im laufenden Betrieb nur, was einen redundanten Partner hat.',
    cephExtra:
      'Die Kopien oder Disks von Ceph neben dem Speicher für neue VMs. StrataProx plant sie nur, solange neue VMs auf Ceph kommen; vor dem Senken oder Erhöhen den freien Platz prüfen.',
    cephNetwork:
      'Die Adressen der Server im öffentlichen oder im Cluster-Netz von Ceph ändern sich (anderes Subnetz oder erste Host-ID): damit ändert sich die Adresse jedes Monitors, was die Ceph-Dokumentation als Umzug der Monitore behandelt. StrataProx plant das nicht; die Adressen behalten oder der Ceph-Anleitung mit Konsolenzugang folgen.',
    rename:
      'Die Servernamen ändern sich: ein Server in einem Proxmox-VE-Cluster kann nicht umbenannt werden. Die Namen behalten oder die Server einzeln unter dem neuen Namen ersetzen (Einen ausgefallenen Server ersetzen).',
    switchVlans:
      'Die Switches wechseln zwischen VLANs und keinen VLANs: jedes Netz jedes Servers ändert sich auf einmal. Als neuen Cluster planen oder die Switch-Einstellung behalten.',
    storageNetwork:
      'Das Speichernetz (ein eigenes Netz, oder der Full Mesh und sein Routing): es ändert die Verkabelung und verlegt den Speicherverkehr. Nicht von StrataProx geplant; mit Ceph zieht es auch die Monitore um.',
    storageServers:
      'Auf welchen Servern ein lokaler oder ZFS-Speicher liegt. StrataProx plant das nicht: die Disks auf dem neuen Server einrichten, den Server beim Speicher eintragen (Rechenzentrum → Storage → Bearbeiten → Knoten) und die Gäste umziehen, bevor einer wegfällt.',
    extraReplaced:
      'Ein weiterer Speicher behält seine ID, wechselt aber Typ oder Protokoll: Das ist ein anderer Speicher unter altem Namen. Zuerst den alten entfernen (Gäste und Backups vorher umgezogen), dann den neuen unter einer eigenen ID hinzufügen.',
    localDisks:
      'Der lokale Speicher der Server (LVM-thin oder Verzeichnis, und auf welchen Disks). Den Umbau plant StrataProx nicht: einen neuen Speicher hinzufügen, die Gäste umziehen, dann den alten entfernen.',
    storageRenamed:
      'Der Name eines Speichers: Proxmox VE kann keinen umbenennen. Einen neuen Speicher unter dem neuen Namen hinzufügen, die Gäste umziehen, dann den alten entfernen; oder den bisherigen Namen behalten.',
    zfsDisks:
      'Der ZFS-Pool der Server (seine Disks, sein Aufbau oder der Ort der VMs). Den Umbau eines Pools plant StrataProx nicht. Ein Mirror lässt sich um weitere Paare erweitern; ein anderer Aufbau bedeutet einen neuen Pool und den Umzug der Gäste.',
    sanMirror:
      'Das gespiegelte Paar wechselt zu einer anderen Spiegelungsfunktion: Das bedeutet andere Arrays. Als neues SAN mit eigenem Protokoll oder Namen planen und die Gäste dorthin umziehen.',
    clusterName:
      'Der Cluster-Name: Ein Proxmox-VE-Cluster lässt sich nicht umbenennen. Den alten Namen behalten oder einen neuen Cluster bauen und die Gäste umziehen.',
    downgrade:
      'Zurück auf eine ältere Proxmox-VE-Version geht nicht: die Server stattdessen neu installieren.',
  },
};

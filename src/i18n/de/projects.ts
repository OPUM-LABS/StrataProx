// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { projects as en } from '../en/projects.ts';
import type { Translation } from '../types.ts';

export const projects: Translation<typeof en> = {
  menu: 'Projekte',
  menuTitle: 'Projekte öffnen, anlegen oder vergleichen',
  list: 'Letzte Projekte',
  all: (n) => `Alle Projekte (${n})`,
  start: {
    title: 'Neues Projekt',
    text: 'Deine anderen Projekte bleiben, wie sie sind.',
    welcome: 'Willkommen bei StrataProx',
    customers: 'Kümmerst du dich um mehrere Kunden?',
    toCustomers: 'Füge sie zuerst hinzu',
    /** On the website, at once: what it can do and what not. */
    webOnly:
      'Hier im Browser plant es und macht die Dokumente und Befehle. Um Server zu lesen, zu installieren und zu überwachen, braucht es das selbst betriebene StrataProx, das auch kostenlos ist.',
    webGet: 'So bekommst du es',
    welcomeText:
      'Es plant Proxmox-VE-Cluster, richtet sie mit dir ein und kümmert sich um sie. Alles gehört zu einem Projekt; wähl, wie dein erstes beginnt.',
    newName: 'Neues Proxmox-VE-Projekt',
    question: 'Wie möchtest du beginnen?',
    back: 'Alle Projekte',
    notYet: 'noch nicht erstellt',
    fileName: 'Name des Projekts',
    fileNameHint: 'Leer: so, wie es in der Datei heisst.',
    backTo: (name) => `Zurück zu „${name}“`,
    ways: {
      new: {
        title: 'Ein neuer Cluster',
        text: 'Du planst alles, vom Netzwerk bis zum Backup, auch für VMs von VMware oder Hyper-V.',
      },
      running: {
        title: 'Ein laufender Cluster',
        text: 'StrataProx liest ihn und zeigt, wie er gebaut ist und was fehlt. Es ändert nichts.',
      },
      sample: {
        title: 'Noch nichts, nur schauen',
        text: 'Ein fertiges Beispiel öffnen und alles damit ausprobieren.',
      },
      file: {
        title: 'Eine Projektdatei',
        text: 'Aus StrataProx exportiert oder vom Sammelskript geschrieben.',
      },
    },
    next: {
      new: {
        title: 'Ein neuer Cluster',
        text: 'Diese Antworten kannst du später ändern. Danach kommt, wie viele Server es sind; der Rest hat sichere Vorgaben.',
        go: 'Planung beginnen',
      },
      sample: {
        title: 'Beispiel wählen',
        text: 'Es öffnet sich als eigenes Projekt. Ändere oder lösch es, wie du willst.',
      },
      file: { title: 'Datei laden', text: 'StrataProx erkennt selbst, um welche Art es geht.' },
    },
    name: 'Name des Projekts',
    nameHint: 'Du kannst ihn jederzeit ändern.',
    drop: 'Datei hier ablegen',
  },
  page: {
    title: 'Projekte',
    compare: 'Vergleichen',
    choose: 'Wähl zwei Projekte zum Vergleichen.',
    chooseOther: 'Wähl jetzt das andere.',
    pick: 'Wählen',
    chosen: 'Gewählt',
    find: 'Nach Name oder Nummer suchen',
    notFound: (name) => `Kein Projekt hat „${name}“ im Namen oder in der Nummer.`,
    states: { planned: 'Geplant', building: 'Wird eingerichtet', running: 'In Betrieb' },
    change: (name) => `Änderung: ${name}`,
    goOn: 'Weiter',
    save: 'Speichern',
    cancel: 'Abbrechen',
    rename: (name) => `${name} umbenennen`,
    duplicate: (name) => `${name} als Variante duplizieren`,
    export: (name) => `${name} als Datei exportieren`,
    reset: (name) => `${name} auf die Vorgaben zurücksetzen`,
    score: (score) => `Planung ${score} von 100`,
    steps: (done, total) => `${done} von ${total} Schritten erledigt`,
    problemsThen: (n) =>
      n === 1
        ? 'Beim letzten Lesen stimmte 1 Ding nicht'
        : `Beim letzten Lesen stimmten ${n} Dinge nicht`,
    neverDone: (n) =>
      n === 1 ? '1 Aufgabe wurde noch nie erledigt' : `${n} Aufgaben wurden noch nie erledigt`,
    problems: (n) => (n === 1 ? '1 Sache stimmt nicht' : `${n} Sachen stimmen nicht`),
    due: (n) => (n === 1 ? '1 Aufgabe ist fällig' : `${n} Aufgaben sind fällig`),
    kept: (n) => (n === 1 ? '1 aufbewahrter Stand' : `${n} aufbewahrte Stände`),
    keptText: 'Cluster, wie sie vor einer Änderung waren, zum Nachschauen oder Vergleichen.',
    keptOf: (name) => `Aufbewahrter Stand von ${name}`,
    unsentOf: (name) => `Arbeit an ${name}, die nicht gespeichert werden konnte`,
    unsentText:
      'Das ist der neueste Stand aus diesem Browser, und das Projekt dazu wurde anderswo geändert oder gelöscht. Nimm daraus, was du brauchst, oder mach damit weiter.',
    keptTile: 'Wie es vor der Änderung war. Nichts hier sagt, wie es dem Cluster jetzt geht.',
    well: 'Alles in Ordnung',
    notDue: 'Keine Aufgabe ist fällig',
    mostWell: 'Nichts Falsches gefunden, aber nicht alles konnte gelesen werden',
    readAt: (at, old) =>
      old ? `Zuletzt gelesen ${at}: zu alt, um zu sagen, wie es steht` : `Zuletzt gelesen ${at}`,
    neverRead: 'Die Server wurden noch nicht gelesen',
  },
  open: 'Öffnen',
  current: 'jetzt offen',
  changed: (date) => `geändert ${date}`,
  create: 'Neues Projekt',
  duplicate: 'Als Variante duplizieren',
  duplicateName: (name) => `${name} – Variante`,
  compare: 'Projekte vergleichen…',
  compareNeedsTwo: 'Braucht zwei Projekte: dieses zuerst als Variante duplizieren.',
  remove: (name) => `${name} löschen`,
  removeConfirm: (name) =>
    `Das Projekt „${name}“ löschen? Es ist dann aus diesem Browser entfernt; vorher exportieren, falls es noch gebraucht wird.`,
  versions: {
    menu: 'Versionen dieses Projekts',
    save: 'Jetzt eine Version sichern',
    saveName: 'Name der Version',
    savePlaceholder: 'z. B. Vor den neuen Switches',
    savedAs: (name) => `Behalten als „${name}“. Du findest sie in dieser Liste.`,
    by: (name) => `von ${name}`,
    compare: 'Mit jetzt vergleichen',
    title: (name) => `Versionen von „${name}“`,
    close: 'Schliessen',
    intro:
      'StrataProx behält die neusten Versionen jedes Projekts, dann eine für alle zehn Minuten, jede Stunde und jeden Tag, 30 Tage lang. Die vor einem Zurücksetzen, einer Wiederherstellung, dem Ende einer Änderung oder dem Lesen anderer Server bleiben länger, und am längsten die, die du mit einem Namen sicherst. Stellst du eine wieder her, wird sie zur aktuellen Version. Die ersetzte bleibt in dieser Liste, so lässt sich auch das rückgängig machen.',
    loading: 'Wird geladen …',
    none: 'Noch keine älteren Versionen: Sie entstehen mit den nächsten Änderungen.',
    named: (name) => `damals „${name}“ benannt`,
    byRead: 'Server vom nächtlichen Lesen aktualisiert',
    withChange: (change) => `mit der offenen Änderung „${change}“`,
    marked:
      'Vor einem Zurücksetzen, einer Wiederherstellung, dem Ende einer Änderung oder anderen Servern',
    openCopy: 'Als Kopie hinzufügen',
    restore: 'Wiederherstellen',
    restoreConfirm: (at, label) =>
      `Die Version${label ? ` „${label}“` : ''} vom ${at} zur aktuellen machen? Die aktuelle Version bleibt in der Liste.`,
    restored: (at) => `Die Version vom ${at} ist jetzt die aktuelle.`,
    changedMeanwhile:
      'Das Projekt wurde inzwischen in einem anderen Browser geändert. Es zeigt jetzt diesen Stand; nichts wurde wiederhergestellt.',
    viewOnly: 'Nichts wurde wiederhergestellt: Du darfst dieses Projekt nur ansehen.',
    copyName: (name, at) => `${name} (${at})`,
    copied: (name, customer) =>
      customer
        ? `„${name}“ wurde zu den Projekten von ${customer} hinzugefügt.`
        : `„${name}“ wurde zu deinen Projekten hinzugefügt.`,
    deletedTitle: 'Gelöschte Projekte',
    noneDeleted: 'Keine. StrataProx behält die letzten 50 gelöschten Projekte.',
    deletedAt: (at) => `gelöscht ${at}`,
    bringBack: 'Zurückholen',
    broughtBack: (name) => `„${name}“ ist zurück, mit allem darin.`,
    unreachable: 'StrataProx ist nicht erreichbar. Versuche es gleich noch einmal.',
  },
  numbers: {
    customers: 'Kundennummer',
    projects: 'Projektnummer',
    both: 'Kundennummer und Projektnummer',
    of: (code) => `Nr. ${code}`,
    hint: 'Von StrataProx ausgefüllt. Schreib deine eigene hin, wenn du schon Nummern hast.',
    wrong: (max) => `Bis zu ${max} Ziffern oder Buchstaben, dazwischen auch Bindestriche.`,
    change: (name) => `Name oder Nummer von ${name} ändern`,
  },
  customers: {
    title: 'Kunden und Projekte',
    forWhom: 'Für welchen Kunden?',
    choose: 'Wählen …',
    others: 'Projekte',
    own: 'Eigene',
    add: 'Neuer Kunde',
    name: 'Name des Kunden',
    nameHint: 'Seine Projekte, Verbindungen, Berichte und die Rechte dafür gehören zusammen.',
    known: 'Einen Kunden mit diesem Namen gibt es schon.',
    create: 'Kunden hinzufügen',
    cancel: 'Abbrechen',
    projects: (n) => (n === 0 ? 'kein Projekt' : n === 1 ? '1 Projekt' : `${n} Projekte`),
    needs: (n) => (n === 1 ? '1 Projekt braucht dich' : `${n} Projekte brauchen dich`),
    noProject: 'Noch kein Projekt.',
    newProject: 'Neues Projekt',
    overview: 'Übersicht',
    rename: 'Name',
    save: 'Speichern',
    saved: 'Gespeichert.',
    move: 'Zu einem anderen Kunden verschieben',
    moveTo: (project) => `Wem gehört „${project}“?`,
    moveText:
      'Wer Rechte für den neuen Kunden hat, sieht es ab dann, die anderen nicht mehr. Seine Verbindungen gehen mit.',
    moved: (project, customer) => `„${project}“ gehört jetzt zu ${customer}.`,
    connections: 'Verbindungen',
    noConnections: 'Keine. Du richtest sie auf der Seite Verbindungen eines Projekts ein.',
    people: 'Wer Zugriff hat',
    peopleText:
      'Die Administration sieht alles. Die anderen änderst du unter Einstellungen → Personen.',
    onlyAdmins: 'Nur die Administration.',
    toPeople: 'Zu den Personen',
    mail: {
      title: 'Bericht für diesen Kunden',
      text: 'Nach dem nächtlichen Lesen: was in seinen Projekten nicht stimmt und was fällig ist, und nichts über andere. Er geht zusätzlich zur E-Mail für dein eigenes Team hinaus.',
      to: 'Geht an',
      nobody: 'Noch niemand.',
      language: 'Sprache',
      noServer: 'Richte zuerst unter Einstellungen → E-Mail den Mailserver ein.',
      toServer: 'Zum Mailserver',
    },
    leave: {
      title: 'Dieser Kunde geht',
      text: 'Gib ihm zuerst seine Dokumente. Dann kann alles von ihm endgültig weg.',
      handOver: 'Projekte → öffnen → Dokumentation → Export & Übergabe',
      go: 'Alles von ihm löschen',
      list: (projects, deleted, servers, files, snippets) =>
        `Endgültig gelöscht werden: ${projects} ${projects === 1 ? 'Projekt' : 'Projekte'} mit allen Versionen${deleted ? `, ${deleted} früher gelöschte` : ''}, ${servers} ${servers === 1 ? 'Verbindung' : 'Verbindungen'} mit allem, was gelesen wurde${files ? `, ${files} ${files === 1 ? 'Datei' : 'Dateien'}` : ''}${snippets ? `, ${snippets} ${snippets === 1 ? 'Snippet' : 'Snippets'}` : ''}, und der Bericht per E-Mail. Das lässt sich nicht zurückholen.`,
      first: (hosts) =>
        `Der Schlüssel von StrataProx bleibt auf seinen Servern: ${hosts}. Nimm ihn zuerst weg, solange die Verbindung da ist: Einstellungen → Verbindungen → „Entfernen, auch auf dem Server“.`,
      people: 'Diese Personen haben keinen anderen Kunden. Auch entfernen:',
      type: (name) => `Gib „${name}“ ein, um es zu bestätigen`,
      confirm: 'Endgültig löschen',
      running: 'Eine Bereitstellung von ihm ist noch offen. Beende sie zuerst.',
      done: (name) => `${name} ist aus StrataProx weg.`,
      keys: (hosts) =>
        `Der Schlüssel von StrataProx ist noch auf: ${hosts}. Damit konnte StrataProx nur lesen, und es liest nicht mehr. Wer diese Server betreut, entfernt ihn mit: bash /root/strataprox-reader.sh --remove`,
    },
  },
  openNamed: (name) => `Projekt „${name}“ öffnen`,
  openCustomer: (name) => `Zum Kunden „${name}“`,
  whatChanged: {
    portsOf: (host) => `Ports von ${host}`,
    withoutCable: (host) => `Absichtlich ohne Kabel, auf ${host}`,
    cableOf: (port) => `Kabel von ${port}`,
    title: 'Was geändert wurde',
    every: 'Jede Einstellung, die abweicht',
    differs: 'weicht ab',
    after: 'Was danach geändert wurde',
    hide: 'Ausblenden',
    then: (who, what) => `Danach${who && `, von ${who}`}: ${what}`,
    nothing: 'Nichts, was zählt.',
    more: (n) => `und ${n} weitere`,
    other: 'Etwas anderes',
    parts: {
      ...{ riskAcceptances: 'Akzeptierte Risiken', checklistState: 'Haken im Plan' },
      ...{ testResults: 'Ergebnisse der Tests', routinesDone: 'Erledigte Aufgaben' },
      ...{
        recordSigned: 'Übergabeprotokoll',
        handover: 'Offene Punkte der Übergabe',
        taskLog: 'Protokoll der Aufgaben',
      },
      approval: 'Freigabe der Dokumente',
      ...{ servers: 'Was auf den Servern gelesen wurde', guests: 'VMs und Container' },
      ...{
        change: 'Die offene Änderung',
        asRuns: 'Die Planung, wie sie läuft',
        history: 'Abgeschlossene Änderungen',
      },
      ...{ follows: 'Verbindung zum Cluster', followsBackup: 'Verbindung zum Backup-Server' },
      ...{ devices: 'Geräte neben dem Cluster', backupServer: 'Was der Backup-Server sagt' },
      ...{
        prepared: 'Vorbereitete Änderungen',
        updateRound: 'Update-Runde',
        leftRound: 'Gäste, die nicht auf ihrem Server sind',
        nicRound: 'Namen der Netzwerkkarten',
      },
      ...{ restoreTests: 'Tests der Backups', ready: 'Bereit für einen Verlust' },
      ...{ deployed: 'Ende der Bereitstellung', rebuild: 'Nach einem Verlust neu aufgesetzt' },
      ranWith: 'Skripte, die liefen',
      ...{ moves: 'VMs, die hierher umziehen', services: 'Dienste' },
    },
    devices: {
      ports: (name) => `${name}: Ports`,
      bridge: (name) => `Port von ${name}`,
      bridgeName: 'Name der Bridge',
      cableOf: (port) => `Kabel von ${port}`,
      bonds: 'Bonds',
      vlansOf: (port) => `VLANs auf ${port}`,
      plain: 'ungetaggt',
      rows: (name) => `${name}: Reihenfolge der Ports`,
      ...{ oneRow: 'eine Reihe', fromTop: 'von oben links', fromBelow: 'von unten links' },
      untagged: 'ungetaggt',
      tagged: 'getaggt',
      port: (name, port) => `${name}, Port ${port}`,
      cables: 'Kabel',
      moved: (n) => `${n} an einem anderen Platz`,
      many: (n) => `${n} geändert`,
      ...{ otherDevice: 'Name eines Geräts', otherDevices: 'Deine eigenen Geräte' },
      actsWith: (name) => `${name} arbeitet als Einheit mit`,
      units: (n) => `${n} HE`,
      inRack: (rack, from, to) =>
        from === to ? `${rack}, HE ${from}` : `${rack}, HE ${from}–${to}`,
      noRoom: 'kein Platz im Rack',
      places: 'Plätze im Rack',
      feeds: (name) => `${name}: Netzteile`,
      ups: 'USV',
      outlets: (n) => (n === 1 ? '1 Steckdose' : `${n} Steckdosen`),
      watts: (name) => `${name}: Leistung`,
      room: (name) => `${name}: Raum`,
    },
    order: {
      model: (what) => `Modell: ${what}`,
      there: (what) => `Schon vorhanden: ${what}`,
      price: (what) => `Preis: ${what}`,
      other: 'Bestellliste: Lieferung, eigene Zeilen und Ähnliches',
      changed: 'geändert',
    },
    withModule: ' mit einem RJ45-Modul',
    guest: (name) => `VM oder Container ${name}`,
    switchOf: (port) => `Switch von ${port}`,
    areas: {
      manager: 'Proxmox Datacenter Manager',
      'network.switch': 'Switches zwischen den Servern',
      'network.jacks': 'Anschlüsse der Server und Switches (RJ45 oder SFP+)',
      'network.portVlans': 'Standard-VLAN und getaggte VLANs von Ports',
      'network.vlanNames': 'Wofür VLANs sind',
      'network.devicePorts': 'Ports von Backup-Server und NAS',
      'network.serverNets': 'Weitere Netze der Server',
      'network.portSwitch': 'Welcher Port an welchen Switch geht',
      'network.nodeSwitches': 'Welcher Port eines einzelnen Servers an welchen Switch geht',
      'network.cables': 'Kabel',
      'network.sockets': 'Buchsen hinten an den Servern',
      'network.noCable': 'Ports ohne Kabel, mit Absicht',
      'network.nodePorts': 'Server mit anderen Ports',
      'network.storageFirst': 'Welcher Port was trägt',
      'network.nodeNicNames': 'Namen der Netzwerkkarten',
      'network.naming': 'Namen von Servern und Geräten',
      'network.addressing': 'Adressen',
      'network.devices': 'Eigene Geräte mit Adresse',
      'network.vlanColors': 'Farben der VLANs',
      'storage.ceph': 'Ceph',
      'network.storageApart': 'Ports des Speichers',
      'network.jackOn': 'An welchem Switch ein Gerät steckt',
      'network.jackKept': 'An welchem Switch ein Gerät steckt',
      'network.oneCorosyncLink': 'Nur ein Corosync-Link',
      'network.oob': 'Fernwartung',
      'backup.joined': 'In den Backup-Job aufgenommene Gäste',
      'backup.datastore': 'Datastore des Backup-Servers',
      'backup.pbsStorage': 'Name des Backup-Speichers',
      'backup.uplink': 'Switch des Backup-Servers',
      'backup.veeamAddress': 'Adresse des Veeam-Servers',
      'backup.subscription': 'Subscription von Proxmox VE',
      'backup.features': 'Backup: besondere Funktionen',
      'storage.mainName': 'Name des Speichers für neue VMs',
      'storage.mainNodes': 'Server mit dem Speicher für neue VMs',
      'storage.mainContent': 'Was der Speicher für neue VMs enthält',
      'storage.sanPortSpeed': 'Geschwindigkeit der SAN-Ports',
      'storage.sharedFileProtocol': 'Protokoll des NAS',
      'storage.sharedUplink': 'Switch des NAS oder SAN',
      'storage.sharedAddresses': 'Adressen des NAS oder SAN',
      'storage.zfs': 'ZFS-Disks',
      'storage.local': 'Lokale Disks',
      'cluster.qdeviceUplink': 'Switch des QDevice',
      'cluster.compute': 'Hardware der Server',
      'notifications.mails': 'Wer welche Meldung bekommt',
      'install.mailto': 'Mailadresse bei der Installation',
      'power.watts': 'Leistung der Geräte',
      'power.rooms': 'USV der Räume',
      'backup.jobs': 'Backup-Jobs',
      'rooms.switches': 'In welchem Raum etwas steht',
      'rooms.names': 'Namen der Räume',
      'racks.own': 'Eigenes im Rack',
      'switchFaces.own': 'Deine eigenen Geräte an den Switches',
      'switchFaces.faces': 'Ports der Switches',
      'rooms.storage': 'In welchem Raum etwas steht',
      'rooms.moreSwitches': 'In welchem Raum etwas steht',
      'rooms.backup': 'In welchem Raum etwas steht',
      'rooms.qdevice': 'In welchem Raum etwas steht',
      'rooms.oob': 'In welchem Raum etwas steht',
      'rooms.router': 'In welchem Raum etwas steht',
      'windows.maxPerServer': 'Windows-VMs höchstens gleichzeitig auf einem Server',
      'rooms.both': 'Ein zweiter Raum',
      ...{ meta: 'Über das Projekt', cluster: 'Server und Cluster', network: 'Netzwerk' },
      ...{ storage: 'Speicher', backup: 'Backup', install: 'Installation' },
      ...{ operations: 'Aufgaben', security: 'Sicherheit', notifications: 'Benachrichtigungen' },
      ...{ rooms: 'Räume', report: 'Dokumente', migration: 'Umzug von einer anderen Plattform' },
      ...{ windows: 'Windows-Lizenzen', power: 'Strom und USV', monitoring: 'Überwachung' },
      ...{ order: 'Bestellliste', racks: 'Racks', switchFaces: 'Switches' },
    },
  },
  sync: {
    otherIn: (name) =>
      `In diesem Browser ist jetzt ${name} angemeldet. Dieser Tab zeigte vorher die Arbeit von jemand anderem und wurde neu geladen. Was du hier tust, steht im Protokoll unter ${name}.`,
    otherInTitle: 'Jetzt ist jemand anderes angemeldet',
    arrived: (name) =>
      `„${name}“ entstand, während StrataProx nicht antwortete, und ist jetzt gespeichert. Du findest es unter Projekte.`,
    wentAway:
      'Das Projekt, das du zuletzt offen hattest, ist nicht mehr unter deinen: Jemand hat es gelöscht, oder es ist nicht mehr für dich freigegeben. Schau unter „Gelöschte Projekte“ nach.',
    dropMine:
      'Schliessen, und deine eigenen Werte sind endgültig weg? Sie stehen in keinem älteren Stand:',
    stored:
      'In StrataProx gespeichert: Du siehst dieselben Projekte in jedem Browser, in dem du dich anmeldest. Ältere Stände jedes Projekts bleiben erhalten.',
    yours: 'Was du ansehen darfst. Das legt die Administration fest.',
    removeConfirm: (name) =>
      `Das Projekt „${name}“ löschen? Es ist dann für jeden Browser weg; StrataProx behält eine Kopie: Du findest sie unter „Gelöschte Projekte“.`,
    variant: (name) => `${name} (aus diesem Browser)`,
    offline:
      'StrataProx ist nicht erreichbar. Deine Änderungen bleiben in diesem Browser und werden gesendet, sobald er wieder da ist.',
    conflict: (name, variant, who) =>
      `${who} hat „${name}“ inzwischen geändert. Es zeigt jetzt diesen Stand; deine Änderungen sind als „${variant}“ erhalten.`,
    deleted: (name, variant) =>
      `Jemand hat „${name}“ inzwischen gelöscht. Deine Änderungen waren noch nicht gespeichert, darum sind sie als „${variant}“ unter deinen Projekten erhalten.`,
    gone: (name) =>
      `Jemand hat „${name}“ gelöscht, das hier offen war. Du findest es unter „Gelöschte Projekte“.`,
    purged: (name) => `„${name}“ war hier offen und wurde endgültig gelöscht.`,
    missing: (name) =>
      `StrataProx hat „${name}“ nicht mehr, obwohl niemand es gelöscht hat. In diesem Browser ist es noch: Übernimm es, damit es dort wieder erhalten ist.`,
    closed: (name) =>
      `Du hast keinen Zugriff mehr auf „${name}“, das hier offen war. Die Administration kann dir sagen, warum.`,
    cancelled: (name, change, who) =>
      `${who} hat die Änderung „${change}“ von „${name}“ abgebrochen: Das Projekt ist wieder wie davor. Was darin war, steht unter Projekte → „Versionen dieses Projekts“.`,
    waits: (user, n) =>
      `Bevor du dich angemeldet hast, hat ${user} in diesem Browser gearbeitet, und ${n === '1' ? 'ein Projekt war' : `${n} Projekte waren`} noch nicht in StrataProx gespeichert. Das wartet hier, bis sich ${user} in diesem Browser wieder anmeldet. Du siehst nicht, was es ist.`,
    notSaved: (name) =>
      `Du darfst „${name}“ jetzt nur noch ansehen. Das wurde nicht mehr gespeichert:`,
    notSavedText: 'Was du geschrieben hattest',
    renumbered: (name, from, to) =>
      `Dein „${name}“ hat jetzt die Nummer ${to}: ${from} wurde im selben Moment vergeben.`,
    lost: (names, who) =>
      `${who} hat ${names} im selben Moment entfernt, deine Änderung daran ist also weg.`,
    removed: (what, mine, who) =>
      `${what}: ${who} hat ${mine || 'das, was du offen hattest,'} entfernt`,
    somebody: 'Jemand',
    theirs: (who) => `${who} hat dieses Projekt gerade geändert:`,
    wentBack: (who, at) => `${who} ist zur Version vom ${at} zurückgegangen. Das ändert sich:`,
    atOnce: (who, name) => `${who} und du habt „${name}“ gleichzeitig geändert`,
    merged: (who, name) =>
      `${who} und du habt „${name}“ gleichzeitig geändert. Beides zählt. ${who} hat geändert:`,
    clash: (who) => `Das habt ihr beide geändert. Es gilt jetzt, was ${who} eingetragen hat:`,
    clashLine: (what, theirs, mine) => (theirs && mine ? `${what}: ${theirs} (du: ${mine})` : what),
    takeMine: 'Meines nehmen',
    tookMine: 'Jetzt gilt deines.',
    here: (names) => `${names} ${names.includes(',') ? 'haben' : 'hat'} dieses Projekt auch offen`,
    hereToo: (names) => `auch hier: ${names}`,
    older: (name, variant) =>
      `StrataProx ist bei „${name}“ auf einen älteren Stand zurückgegangen, zum Beispiel aus einem Backup. Der neuere aus diesem Browser ist hier als „${variant}“ erhalten.`,
    repaired: (name, variant) =>
      variant
        ? `Die Kopie von „${name}“ in diesem Browser war beschädigt. Es zeigt wieder den Stand von StrataProx; was inzwischen offen war, ist hier als „${variant}“ erhalten.`
        : `Die Kopie von „${name}“ in diesem Browser war beschädigt. Es zeigt wieder den Stand von StrataProx.`,
    outdated: 'StrataProx wurde aktualisiert',
    outdatedText:
      'Diese Seite ist noch die alte, darum speichert sie deine Änderungen nicht mehr in StrataProx. Lade sie neu; was du geändert hast, bleibt in diesem Browser und wird dann gesendet.',
    reload: 'Seite neu laden',
    failed: 'Die Projekte liessen sich nicht mit StrataProx abgleichen',
    failedText: (reason) =>
      `Es wird von selbst nochmals versucht. Bis dahin sind deine Änderungen nur in diesem Browser. Grund: ${reason}`,
    refused: (names) => `StrataProx nimmt nicht an: ${names}`,
    refusedText:
      'Etwas darin liegt ausserhalb des Erlaubten, oder es ist zu gross. Mach die letzte Änderung rückgängig. Bis dahin sind deine Änderungen nur in diesem Browser.',
    unreadable: (names) => `Diese Seite kann nicht lesen: ${names}`,
    unreadableText:
      'Sie wurden von einem neueren StrataProx gespeichert oder sind beschädigt. Die anderen Projekte funktionieren wie gewohnt.',
    waitsTitle: 'Jemand anders hat in diesem Browser gearbeitet',
    noticeTitle: 'Anderswo geändert',
    dismiss: 'Verstanden',
    localTitle: (n) =>
      n === 1 ? 'Ein Projekt nur in diesem Browser' : `${n} Projekte nur in diesem Browser`,
    localText:
      'Andere Browser sehen sie nicht. Übernimm sie in StrataProx, oder lösch, was du nicht mehr brauchst.',
    localStays:
      'Andere Browser sehen sie nicht. Du darfst für diesen Kunden keine Projekte anlegen, darum lassen sie sich nicht übernehmen.',
    onlyHere: 'nur in diesem Browser',
    show: 'Auf der Seite Projekte zeigen',
    moveInAll: (n) => `Alle ${n} übernehmen`,
    moveIn: 'Übernehmen',
    discard: 'Löschen',
    discardConfirm: (name) =>
      `„${name}“ aus diesem Browser löschen? StrataProx hatte es nie, es ist also endgültig weg.`,
  },
  stored:
    'Nur in diesem Browser gespeichert. Ein Projekt exportieren, um es aufzubewahren oder weiterzugeben.',
  deployments: {
    open: 'Bereitstellung offen',
    removeWarning:
      'Seine Bereitstellung ist noch offen. Seine Server behalten den Bereitstellungsschlüssel, bis du sie beendest: Öffne das Projekt und beende sie zuerst, oder beende sie später unter Projekte → „Bereitstellungen ohne Projekt“.',
    title: 'Bereitstellungen ohne Projekt',
    intro:
      'Ihr Projekt wurde gelöscht, oder sie wurden gestartet, bevor StrataProx die Projekte behielt. In keinem Projekt erscheint etwas davon; beende sie hier. Beim Beenden wird der Bereitstellungsschlüssel von ihren Servern entfernt, dafür braucht es die Passphrase; ohne sie bleibt der Schlüssel dort.',
    started: (name, at) => `„${name}“, gestartet ${at}`,
    servers: (hosts) => `Server: ${hosts}.`,
    running: (n) =>
      n === 1
        ? 'Ein Skript gilt noch als laufend; das Beenden hört auf, darauf zu warten.'
        : `${n} Skripte gelten noch als laufend; das Beenden hört auf, darauf zu warten.`,
    passphrase: 'Passphrase',
    unlock: 'Entsperren',
    end: 'Beenden und Schlüssel entfernen',
    force: 'Ohne die Server beenden, die nicht antworten',
    forget: 'Beenden, ohne den Schlüssel zu entfernen',
    confirm: (name) =>
      `Die Bereitstellung von „${name}“ beenden? Ihr Schlüssel und die Ausgabe aller Läufe werden gelöscht.`,
    ended: (name) => `Die Bereitstellung von „${name}“ ist beendet.`,
    endedWithout: (name, hosts) =>
      `Die Bereitstellung von „${name}“ ist beendet. Ihr Schlüssel ist vielleicht noch auf: ${hosts}. Bei einem Server, den du neu installierst, spielt das keine Rolle; auf jedem anderen führ dort als root „bash /root/strataprox-deploy.sh --remove“ aus.`,
    left: (hosts) =>
      `Der Schlüssel liess sich nicht entfernen von: ${hosts}. Die Bereitstellung bleibt; beende sie ohne diese, wenn es sie nicht mehr gibt.`,
  },
  nameLong: (n) => `Höchstens 80 Zeichen; das sind ${n}.`,
  nameNone: 'Ein Projekt braucht einen Namen.',
  failed: 'Das hat nicht geklappt',
  failedBody: (reason) => `Es wurde nichts geändert. Grund: ${reason}`,
  imported: (name) => `„${name}“ wurde zu den Projekten hinzugefügt und geöffnet.`,
  /** Richtet einen verlorenen Cluster neu ein. */
  rebuild: {
    title: 'Nach einem Verlust neu einrichten',
    section: 'Nach einem Verlust',
    all: 'Der ganze Cluster ist verloren?',
    sectionText:
      'Der ganze Cluster ist verloren? Fang bei einer Nacht an, in der alles gut war. Ist nur ein Server oder eine Disk ausgefallen, nimm die Seite „Änderung“.',
    intro:
      'Wenn der Cluster verloren ist, zum Beispiel nach einem Angriff oder Brand: StrataProx macht aus dieser Planung und dem Stand einer Nacht, die du wählst, ein neues Projekt. Dieses Projekt und deine Backups bleiben, wie sie sind.',
    back: 'Zurück',
    name: (lost) => `${lost} neu`,
    guide: 'In drei Schritten',
    steps: {
      night: 'Den Stand wählen, der zurückgeholt wird',
      look: 'Ansehen, was zurückkommt',
      create: 'Das neue Projekt erstellen',
    },
    now: {
      night: {
        title: 'Jetzt: die letzte gute Nacht wählen',
        text: 'Nimm nach einem Angriff eine Nacht vor seinem Beginn. Weisst du nicht, wann das war, nimm lieber eine frühere.',
      },
      look: {
        title: 'Jetzt: ansehen, was zurückkommt',
        text: 'Und was nicht: Manches hatte StrataProx nie.',
      },
      create: {
        title: 'Jetzt: dem neuen Projekt einen Namen geben und es erstellen',
        text: 'Danach richtest du es ein wie einen neuen Cluster, Schritt für Schritt.',
      },
    },
    locked: {
      look: 'Öffnet sich, wenn ein Stand gewählt ist.',
      create: 'Öffnet sich nach Schritt 2.',
    },
    nightText:
      'StrataProx weiss nicht, wann ein Angriff begann. Es schlägt die Nacht vor, nach der Server oder viele Gäste weg waren; du entscheidest.',
    loading: 'Die Nächte werden gesucht …',
    failed: 'Die Nächte liessen sich nicht laden. Versuch es nochmals.',
    onlyLast:
      'Hier gibt es keine Nächte zur Auswahl. Das Projekt hat aber noch das letzte Lesen seiner Server.',
    onlyDesign:
      'Die Server dieses Projekts wurden nie gelesen. Das neue Projekt hat dann nur, was in der Planung steht.',
    last: (at) => `Zuletzt gelesen: ${at}`,
    design: 'Nur die Planung',
    suggested: 'Vorschlag',
    had: (servers, guests) => `${servers} Server, ${guests === 1 ? '1 Gast' : `${guests} Gäste`}`,
    serversGone: (hosts) => `Antwortete nicht mehr: ${hosts}`,
    guestsGone: (n, names) => `${n === 1 ? '1 Gast war' : `${n} Gäste waren`} weg: ${names}`,
    guestsNew: (n, names) => `${n === 1 ? '1 neuer Gast' : `${n} neue Gäste`}: ${names}`,
    older: (n) => (n === 1 ? '1 ältere Nacht zeigen' : `${n} ältere Nächte zeigen`),
    take: (day) => `${day} nehmen`,
    goOn: 'Weiter',
    returns: {
      title: 'Das kommt zurück',
      design: (servers) =>
        `Die Planung ${servers === 1 ? 'des Servers' : `der ${servers} Server`}: Netzwerk, Speicher, Backup und Einstellungen`,
      guests: (n) =>
        n === 1
          ? '1 VM oder Container in der Liste. Die Daten kommen aus den Backups.'
          : `${n} VMs und Container in der Liste. Ihre Daten kommen aus den Backups.`,
      bare: (names) =>
        `Kein Backup, Stand des letzten Lesens: ${names}. Sie kommen leer zurück, ohne das, was darin war.`,
      added: (n, names) =>
        `${n === 1 ? '1 davon war' : `${n} davon waren`} nicht in diesem Projekt: ${names}`,
      gone: (n, names) => `Weggelassen, weil schon vorher gelöscht (${n}): ${names}`,
      taken: (what) => `Gesetzt wie in jener Nacht. ${what}`,
      access:
        'Die Benutzer, Rechte und Firewall-Regeln jener Nacht. Sie kommen mit den Gästen, und die Firewall bleibt aus, bis du sie einschaltest.',
    },
    look: {
      title: 'Schau dir das im neuen Projekt an',
      text: 'Hier war es in jener Nacht anders als in der Planung, oder die Planung kann es nicht zeigen.',
    },
    unread: (hosts) =>
      `In jener Nacht nicht gelesen: ${hosts}. Für sie hat das neue Projekt nur, was in der Planung steht.`,
    never: {
      title: 'Das hatte StrataProx nie',
      text: 'Es muss von anderswo kommen oder von Hand eingerichtet werden:',
      lines: [
        'die Daten der VMs und Container: nur aus den Backups',
        'Passwörter, zweite Faktoren, Schlüssel, Zertifikate und die Werte von API-Tokens',
      ],
      access:
        'Benutzer, Rechte und Firewall-Regeln, die in Proxmox VE erstellt wurden: Das letzte Lesen hat sie nicht',
    },
    createText: (lost) =>
      `„${lost}“ bleibt, wie es ist, mit allen Nächten. Ist davon noch eine Bereitstellung offen, beende sie zuerst: Zwei können nicht dieselben Server einrichten.`,
    create: 'Projekt erstellen',
    guests: {
      title: 'Gäste zurückholen',
      text: (at) =>
        `Zuletzt, wenn Cluster, Speicher und Backup-Server eingerichtet sind. Jeder Gast bekommt sein neuestes Backup von vor dem ${at}.`,
      textNewest:
        'Zuletzt, wenn Cluster, Speicher und Backup-Server eingerichtet sind. Jeder Gast bekommt sein neuestes Backup.',
      back: (n, all) =>
        n === all ? `Alle ${all} Gäste sind zurück` : `${n} von ${all} Gästen sind zurück`,
      unread: 'Noch wurden keine Gäste gelesen',
      missing: (names) => `Es fehlen noch: ${names}`,
      differs: (names) => `Anders als in jener Nacht: ${names}`,
      then: 'Wenn alle laufen, führ das Skript des Backup-Servers nochmals aus und sag es ihm: Bis dahin löscht es kein altes Backup.',
      toServers: 'Zu den Servern',
      toList: 'Zur Liste der Gäste',
      noScript:
        'Dafür hat StrataProx kein Skript, weil diese Planung keinen Proxmox Backup Server hat. Hol sie von Hand aus deinen Backups zurück.',
      byHand: (host) =>
        `Führ dieses Skript auf ${host} aus: zuerst so, um zu sehen, welches Backup jeder Gast bekommt, dann mit --apply. Es startet keinen Gast und fasst keinen an, der da ist.`,
    },
    note: {
      title: (lost, at) => `Richtet „${lost}“ neu ein, wie es am ${at} war`,
      titleDesign: (lost) => `Richtet „${lost}“ neu ein`,
      text: 'Bevor das erste Skript läuft:',
      lines: [
        'Nach einem Angriff: Finde heraus, wie er begann, und halte die neuen Server bis dahin vom alten Netz fern.',
        'Ebenfalls dann: neue Installationsdateien von Proxmox und überall neue Passwörter und Schlüssel, auch für StrataProx. Lass die alten Disks in Ruhe, wenn noch jemand den Vorfall untersuchen muss.',
        'Halte den Schlüssel der verschlüsselten Backups bereit. Ohne ihn sind sie nicht lesbar.',
        'Andere Hardware? Ändere zuerst Server, Netzwerkkarten und Disks in der Planung.',
      ],
    },
  },
  /** Was fehlen würde, ginge der Cluster heute verloren. */
  ready: {
    title: 'Bereit für einen Verlust?',
    text: 'Was du morgen bräuchtest, wäre heute Nacht der ganze Cluster weg. StrataProx prüft, was es kann; den Rest bestätigst du.',
    nothingOpen: 'Nichts ist offen, aber es gibt keine Backups',
    noBackupText:
      'Mit dem, was hier ist, lassen sich die Server neu einrichten, aber nicht die Gäste: Ihre Daten wären weg. Dieses Risiko hast du akzeptiert.',
    allReady: 'Du bist bereit',
    allReadyText:
      'Alles, was es für den Neuaufbau braucht, ist da. Schau nach grösseren Änderungen wieder hin.',
    open: (n, all) => `${n} von ${all} Punkten ${n === 1 ? 'ist' : 'sind'} offen`,
    openText: 'Am besten von oben nach unten: Die ersten wiegen am schwersten.',
    inOrder: (n) => (n === 1 ? '1 Punkt ist in Ordnung' : `${n} Punkte sind in Ordnung`),
    acceptedRisks: (n) =>
      n === 1
        ? '1 Punkt fehlt, als akzeptiertes Risiko'
        : `${n} Punkte fehlen, als akzeptierte Risiken`,
    states: {
      ok: 'in Ordnung',
      missing: 'fehlt',
      old: 'veraltet',
      unknown: 'nicht bekannt',
      later: 'später',
    },
    takeBack: 'Zurücknehmen',
    act: {
      reads: 'Den Server wählen',
      read: 'Server lesen',
      look: 'Ansehen',
      setting: 'Zur Einstellung',
      key: 'Ausgedruckt und weggelegt',
      fileThere: 'Sie liegt auf einem anderen Computer',
      file: 'Rettungsdatei herunterladen',
      guests: 'Jeder Gast ist in einem Job',
      notes: 'Ist aufgeschrieben',
      guide: 'So geht das Üben',
      sheet: 'Es hängt dort',
      self: 'Backup einrichten',
      offsite: 'Es gibt eine',
      noOffsite: 'Es gibt keine',
      sheetGo: 'Zum Blatt',
      rehearsal: 'Heute geübt',
    },
    items: {
      reads: {
        title: 'Ein Stand zum Zurückholen',
        ok: (at) => `Zuletzt gelesen am ${at}.`,
        missing:
          'Dieses Projekt folgt keinem Server, darum behält StrataProx keine Nächte. Wähl einen, dann liest es den Cluster jede Nacht.',
        byHand:
          'Lies die Server ab und zu: Ein Neuaufbau beginnt beim letzten Lesen. Ein eigenes StrataProx im Netz macht es jede Nacht.',
        old: (at) => `Zuletzt gelesen am ${at}, seither nicht mehr.`,
      },
      guests: {
        title: 'Ein Backup von jeder VM und jedem Container',
        noGuests:
          'Es gibt noch keine VM und keinen Container. Das kommt mit dem ersten Gast an die Reihe.',
        ok: 'Jeder Gast ist in einem Backup-Job, und die letzten endeten gut.',
        notTold:
          'Jeder Gast ist in einem Backup-Job. Ob die letzten Backups gut endeten, ist nicht bekannt: Beim letzten Lesen war es nicht zu sehen.',
        missing: 'Kein Lesen sagt, ob jeder Gast gesichert wird.',
        unusable: (names) =>
          `Kein Backup, das sich wiederherstellen liesse, weil es fehlt, zu alt oder beschädigt ist: ${names}`,
        without: (names) => `Ohne Backup, und nach einem Verlust weg: ${names}`,
        byHand: (names) =>
          `In keinem Backup-Job. Es gibt ein Backup, aber von selbst kommt kein neues: ${names}`,
        failed: (names) => `Das letzte Backup schlug fehl auf ${names}.`,
        none: 'Diese Planung hat keine Backups. Nach einem Verlust wären alle Daten weg.',
        accepted: (at) =>
          `Bewusst ohne Backup: Das Risiko wurde am ${at} akzeptiert. Nach einem Verlust wären alle Daten weg.`,
        looked: (at) =>
          `Am ${at} in deiner Backup-Lösung nachgesehen. StrataProx fragt nach einem Quartal wieder.`,
        veeam: 'StrataProx sieht die Jobs von Veeam nicht. Schau dort, ob jeder Gast in einem ist.',
        other:
          'StrataProx sieht die Jobs deiner Backup-Lösung nicht. Schau dort, ob jeder Gast in einem ist.',
      },
      offsite: {
        title: 'Backups, die den Verlust überstehen',
        ok: 'Eine Kopie der Backups ist an einem anderen Ort.',
        missing:
          'Alle Backups sind dort, wo der Cluster ist. Ein Brand oder Angriff kann beides treffen. Eine Kopie an einem anderen Ort, die vom Cluster aus niemand löschen kann, übersteht das.',
        unknown:
          'Kein Lesen der Server sagt, ob eine Kopie der Backups an einem anderen Ort ist. Gibt es eine?',
        sameBuilding:
          'Die Kopie ist im selben Gebäude: Feuer oder Wasser können beide treffen. Eine Kopie in einem anderen Gebäude überlebt.',
        copyFailed:
          'Der Backup-Server kopiert an einen anderen Ort, aber die letzte Kopie schlug fehl oder ist zu alt. Schau dir seinen Sync-Job an.',
        inCluster:
          'Der Backup-Server ist eine VM dieses Clusters: Er ginge mit ihm verloren, und alle Backups auch.',
        none: 'Es gibt keine Backups zum Kopieren.',
        accepted: (at) => `Bewusst ohne: Das Risiko wurde am ${at} akzeptiert.`,
      },
      key: {
        title: 'Der Schlüssel der Backups, auf Papier',
        ok: (at) => `Bestätigt am ${at}. Druck ihn neu aus, falls der Schlüssel je ändert.`,
        missing: (storage) =>
          `Ohne ihn ist kein verschlüsseltes Backup lesbar, und StrataProx hat ihn nie. Auf einem Server: \`proxmox-backup-client key paperkey /etc/pve/priv/storage/${storage || '<STORAGE>'}.enc --output-format text\`.${storage ? '' : ' <STORAGE> ist der Name deines Backup-Storage.'}`,
      },
      self: {
        title: 'Das Backup von StrataProx selbst',
        ok: 'StrataProx sichert sich jede Nacht, und ein Verlust seiner Disk nimmt die Backups nicht mit.',
        here: 'StrataProx sichert sich, aber nur auf seine eigene Disk. Geht sie verloren, sind auch die Backups weg. Eine Kopie auf einem anderen Computer übersteht das.',
        missing:
          'Geht auch StrataProx verloren, sind alle Projekte und alle behaltenen Nächte weg. Es kann sich jede Nacht selbst sichern, mit einer Kopie auf einem anderen Computer.',
        old: 'Das letzte Backup von StrataProx oder seine Kopie hat nicht geklappt.',
        later:
          'StrataProx ist so eingerichtet, dass es sich jede Nacht sichert. Die erste Nacht steht noch aus.',
      },
      file: {
        title: 'Eine Rettungsdatei ausserhalb des Clusters',
        ok: (at) => `Seit ${at} ausserhalb des Clusters.`,
        missing:
          'Die Planung, das letzte Lesen und die Liste der Gäste in einer Datei. Damit kann jedes StrataProx den Neuaufbau beginnen, auch ein neues. Namen und Adressen stehen darin, aber keine Passwörter.',
        old: (at) => `Die letzte ist vom ${at}. Lade eine neue herunter.`,
        changed: 'Die Planung wurde seit der letzten geändert. Lade eine neue herunter.',
      },
      notes: {
        title: 'Passwörter, Zertifikate und zweite Faktoren',
        ok: (at) => `Bestätigt am ${at}.`,
        missing:
          'StrataProx hat sie nie. Schreib sie auf oder sichere sie ausserhalb des Clusters, auch die Werte von API-Tokens.',
        old: (at) => `Bestätigt am ${at}, vor über einem Jahr. Stimmt es noch?`,
      },
      sheet: {
        title: 'Das Notfallblatt auf Papier',
        ok: (at) => `Gedruckt am ${at}. Druck es neu, wenn Server oder Adressen ändern.`,
        missing:
          'Ist alles aus, ist auch StrataProx nicht da. Ein Notfallblatt auf Papier neben den Servern sagt, wo man sich anmeldet und was zuerst zu tun ist.',
        old: (at) => `Gedruckt am ${at}, vor mehr als einem Jahr. Stimmt es noch?`,
      },
      rehearsal: {
        title: 'Eine Übung',
        noGuests:
          'Sie kommt mit dem ersten Gast an die Reihe: Erst dann gibt es etwas zurückzuholen.',
        ok: (at) => `Geübt am ${at}.`,
        missing:
          'Nur eine Übung zeigt, ob alles klappt: den Cluster auf anderen Maschinen in einem eigenen Netz neu einrichten und ein paar Gäste zurückholen.',
        old: (at) => `Geübt am ${at}, vor über einem Jahr. Zeit für die nächste.`,
      },
    },
  },
  importCluster: {
    title: 'Cluster importieren',
    intro:
      'Macht aus einem laufenden Proxmox-VE-Cluster oder einem einzelnen Server ein neues Projekt: Server, Netzwerke, Speicher, Backup und alle Gäste. Wie die Server eingerichtet sind, ändert sich nicht, und deine anderen Projekte bleiben, wie sie sind.',
    guide: {
      title: 'In drei Schritten',
      steps: {
        read: 'Cluster lesen',
        check: 'Prüfen, was erkannt wurde',
        create: 'Projekt anlegen',
      },
      now: {
        read: {
          title: 'Jetzt: den Cluster lesen',
          text: 'Wähl unten einen der Wege. Ein Server genügt, er kennt die anderen.',
        },
        check: {
          title: 'Jetzt: prüfen, was erkannt wurde',
          text: 'Sieh dir an, was unklar ist und wo Lücken sein können. Du kannst später alles ändern.',
        },
        create: {
          title: 'Jetzt: das Projekt benennen und anlegen',
          text: 'Danach öffnet es sich, mit einer Liste, was noch anzusehen ist.',
        },
      },
      locked: {
        check: 'Öffnet sich, sobald der Cluster gelesen ist.',
        create: 'Öffnet sich nach dem Prüfen.',
      },
    },
    way: 'Wie soll er gelesen werden?',
    ways: {
      live: {
        title: 'StrataProx liest ihn',
        text: 'Der einfachste Weg: die Adresse eines Servers und sein root-Passwort, einmal verwendet.',
      },
      script: {
        title: 'Mit einem Skript',
        text: 'Du führst das Sammelskript auf einem Server aus und lädst seine Datei hier.',
      },
      file: { title: 'Ich habe die Datei', text: 'Vom Sammelskript geschrieben.' },
    },
    checkText: 'Das wird das Projekt enthalten. Es ist nur hier, bis du es anlegst.',
    goOn: 'Stimmt so, weiter',
    toOperation: 'Zur Seite Betrieb',
    drop: 'Die Datei hier ablegen: eine Projektdatei oder eine oder mehrere Dateien des Sammelskripts',
    liveText:
      'StrataProx meldet sich einmal mit dem root-Passwort eines Servers an. Das Sammelskript liest nur, die anderen Server über das eigene SSH des Clusters. Das Passwort dient nur dieser einen Verbindung und wird nirgends gespeichert.',
    stay: 'Verbunden bleiben',
    stayText:
      'Dann kann StrataProx den Cluster ohne Passwort neu lesen und tut das auch jede Nacht. Dafür hinterlässt es zwei Dinge auf diesem Server: das Sammelskript und einen Schlüssel, der nur das Sammelskript starten kann. Beides kannst du jederzeit wieder wegnehmen.',
    onceText:
      'Auf den Servern bleibt nichts zurück. Um sie neu zu lesen, gibst du das Passwort wieder ein.',
    address: 'Adresse eines Servers des Clusters',
    showFingerprint: 'Seinen Fingerabdruck zeigen',
    readCluster: 'Cluster lesen',
    readFailed: 'Das Sammelskript lief nicht durch:',
    notOurs: (name) =>
      `${name} ist keine Datei von StrataProx: weder ein Projekt noch eine Datei des Sammelskripts.`,
    broken: (name) =>
      `${name} ist ein Projekt von StrataProx, aber abgeschnitten oder beschädigt. Speichere es noch einmal als Datei.`,
    dropHint: 'Zum Importieren ablegen: eine Projektdatei oder eine Datei des Sammelskripts',
    dropped: 'Das ist eine Datei des Sammelskripts',
    droppedText:
      'Mach ein neues Projekt aus ihrem Cluster, oder lade sie dort, wofür sie gedacht ist: die Hardware neuer Server in der Planung, die Prüfung nach dem Aufbau oder die Gäste.',
    droppedNew: 'Neues Projekt daraus machen',
    back: 'Zurück',
    loaded: (files) => `Geladen: ${files}`,
    clear: 'Entfernen',
    notRead: 'Nicht alle Server konnten gelesen werden',
    failed: 'Daraus lässt sich kein Projekt machen',
    errors: {
      none: 'In diesen Dateien war kein Server lesbar.',
      mixed:
        'Diese Dateien stammen aus verschiedenen Clustern oder von Servern, die in keinem gemeinsamen Cluster sind. Ein Projekt enthält einen Cluster oder einen einzelnen Server: Lade sie nacheinander.',
      tooMany: 'Der Cluster hat mehr Server, als ein Projekt aufnehmen kann.',
      invalid: 'Ein Wert in der Datei passt nicht ins Projekt. Bitte melde diese Zeile:',
    },
    todo: 'Was übernommen wurde',
    counts: (found, unclear, missing) =>
      `${found} erkannt · ${unclear} unklar · ${missing} nicht bekannt`,
    create: 'Projekt anlegen',
    createHint: 'Du kannst danach alles ändern. Auf deinen Servern wird nichts geändert.',
    check: 'Bitte prüfen',
    checkHint:
      'Gelbes Dreieck: Dein Cluster ist anders, als der Plan es zeigen kann. Fragezeichen: Die Server sagen es nicht.',
    gaps: 'Mögliche Lücken',
    gapsHint: (score) =>
      `Was die Prüfung an diesem Cluster findet.${score === null ? '' : ` Die Planung: ${score} von 100; was nicht bekannt ist, zählt als schlechteste Antwort, bis du sagst, wie es ist.`}`,
    gapsCreated: 'Die Prüfung im Projekt zeigt dasselbe, mit Links.',
    noGaps: 'Nichts gefunden.',
    found: 'Erkannt',
    foundHint: 'Übernommen, wie es auf den Servern ist.',
    areas: {
      cluster: 'Cluster',
      network: 'Netzwerk',
      storage: 'Storage',
      guests: 'Gäste',
      backup: 'Backup',
    },
    states: { found: 'Erkannt', unclear: 'Unklar', missing: 'Nicht bekannt' },
    show: 'Zeigen',
    showLabel: (text) => `In der Planung zeigen: ${text}`,
    created: (name) => `Das Projekt „${name}“ ist angelegt und offen`,
    createdText:
      'Geh die offenen Punkte unten durch. „Zeigen“ führt zum Feld; mit der Zurück-Taste des Browsers kommst du wieder hierher. Beim Schliessen oder Neuladen der Seite geht die Liste verloren.',
    toWizard: 'Planung öffnen',
    toGuests: 'Gäste zeigen',
    again: 'Weiteren Cluster importieren',
  },
  share: {
    withoutNames: 'Namen weglassen',
    withoutNamesText:
      'Für ein Forum oder jemanden ausserhalb. Ohne Kunde, Firma und Einleitung, Personen, Mailadressen, deine Namen für Projekt, Server, Geräte, Räume und Speicher, eigene Texte und akzeptierte Risiken. IP-Adressen bleiben: Ohne sie sagt die Planung nichts aus.',
    holds: 'Was im Link steckt',
    never:
      'Nie darin: Preise, wer hilft, die Freigabe, die Lieferadresse, wer welche Aufgabe macht, Notizen zu Aufgaben und Tests, das Protokoll und wer ein Risiko akzeptiert hat.',
    contents: {
      design: (n) =>
        `Die Planung mit ${n} Server${n === 1 ? '' : 'n'}, samt IP-Adressen und Netzwerken`,
      called: (names) => `Deine Namen, etwa ${names}`,
      parties: (names) => `Kunde und Firma: ${names}`,
      people: (names) => `Admins und Mailadressen: ${names}`,
      intro: 'Die Einleitung der Dokumente',
      change: (name) => `Die offene Änderung${name && ` „${name}“`} und der Cluster davor`,
      risks: (n) =>
        n === 1
          ? '1 akzeptiertes Risiko mit Begründung'
          : `${n} akzeptierte Risiken mit Begründungen`,
      ticks: (n) => (n === 1 ? '1 abgehakter Schritt' : `${n} abgehakte Schritte`),
      reads: (n) =>
        `Was von ${n === 1 ? '1 Server' : `${n} Servern`} gelesen wurde: Seriennummern, MAC- und IP-Adressen`,
      guests: (n) =>
        `${n === 1 ? '1 VM oder Container' : `${n} VMs und Container`} mit Namen und Adressen`,
    },
    place: 'Wo öffnet er sich?',
    public: 'Auf der öffentlichen Website',
    publicText:
      'Für alle mit einem Browser. Die Website erhält das Projekt nicht: Es bleibt in dem Teil des Links, den Browser nie senden.',
    here: (host) => `In diesem StrataProx (${host})`,
    hereText: 'Nur für Leute, die diese Adresse erreichen und sich anmelden können.',
    onlyHereText: 'Nur auf diesem Computer: Sonst erreicht niemand diese Adresse.',
    copy: 'Link kopieren',
    copied: 'Link kopiert',
    includeServers: 'Von den Servern gelesene Daten mitgeben',
    includeServersDescription:
      'Seriennummern, MAC- und IP-Adressen deiner Server. Ausgeschaltet lassen, wenn der Link das Team verlässt.',
    includeGuests: 'VMs und Container mitgeben',
    includeGuestsDescription:
      'Namen, IP-Adressen und geteilte Ordner deiner Gäste. Ausgeschaltet lassen, wenn der Link das Team verlässt.',
    length: (n) => `${n.toLocaleString('de-CH')} Zeichen`,
    long: 'Länger als etwa 2000 Zeichen: Manche Chat- und Mailprogramme schneiden solche Links ab. Kommt er nicht vollständig an, die Projektdatei schicken.',
    link: 'Link',
  },
  openLink: {
    called: (name, as) => `Es gibt schon ein Projekt „${name}“; dieses heisst dann „${as}“.`,
    title: 'Geteiltes Projekt öffnen',
    reading: 'Projekt wird aus dem Link gelesen…',
    found: (name) => `Dieser Link enthält das Projekt „${name}“.`,
    explain:
      'Es öffnet sich als neues Projekt; deine Projekte bleiben, wie sie sind. Nichts wurde irgendwohin gesendet: Das Projekt steckt im Link selbst.',
    open: 'Als neues Projekt öffnen',
    cancel: 'Nicht öffnen',
    failed: 'Dieser Link lässt sich nicht öffnen',
    damaged:
      'Der Link ist unvollständig oder beschädigt. Vermutlich wurde er beim Kopieren oder Senden abgeschnitten; den Link oder die Projektdatei nochmals anfordern.',
    version:
      'Der Link stammt von einer neueren StrataProx-Version. Die Seite neu laden oder die Projektdatei anfordern.',
    invalid: 'Der Link enthält ein Projekt, das diese Version nicht lesen kann:',
  },
  compareView: {
    title: 'Vergleichen',
    intro:
      'Zwei Projekte oder eine ältere Version davon: was sich unterscheidet und was es heisst.',
    side: (letter) => `Projekt ${letter}`,
    version: 'Version',
    now: 'Wie es jetzt ist',
    swap: 'A und B tauschen',
    open: (letter) => `${letter} öffnen`,
    same: 'Die beiden sind gleich.',
    meaning: 'Was es heisst',
    nothingBig: 'Die Unterschiede stecken unten in den Einzelheiten.',
    speaksFor: (letter) => `Für ${letter} spricht`,
    noneFor: 'Nichts, das heraussticht.',
    different: 'Einfach anders',
    guests: 'VMs und Container im Projekt',
    added: (names) => `Nur in B: ${names}`,
    removed: (names) => `Nur in A: ${names}`,
    problems: 'Probleme, die nur eines hat',
    onlyIn: (letter) => `Nur in ${letter}`,
    noProblems: 'Keine.',
    numbers: 'Nebeneinander',
    showAll: 'Auch zeigen, was gleich ist',
    sameNumbers: 'All das ist gleich.',
    property: 'Eigenschaft',
    differs: 'abweichend',
    back: 'Alle Projekte',
    words: {
      quorum: (more, less) =>
        `Behält seine Mehrheit, wenn ${more === 1 ? 'ein Server ausfällt' : `${more} Server gleichzeitig ausfallen`}; das andere ${less === 0 ? 'verliert sie mit dem ersten' : `nur bei ${less}`}.`,
      survives: {
        server:
          'Alles läuft weiter, wenn ein Server ausfällt; im anderen stehen einige Dienste still.',
        switch:
          'Alles läuft weiter, wenn ein Switch ausfällt; im anderen stehen einige Dienste still.',
        disk: 'Alles läuft weiter, wenn eine Disk ausfällt; im anderen stehen einige Dienste still.',
        site: 'Alles läuft weiter, wenn ein ganzer Raum ausfällt; im anderen stehen einige Dienste still.',
      },
      keepsAll:
        'Nichts geht verloren, wenn ein Server ausfällt; im anderen verlieren die Gäste, was sich seit der letzten Replikation geändert hat.',
      ha: 'Seine Gäste starten nach einem Ausfall von selbst auf einem anderen Server neu (HA).',
      backup: 'Hat Backups; das andere hat keine.',
      offsite: 'Hat eine Kopie der Backups an einem anderen Ort.',
      space: (more, less) => `Mehr Platz für Daten: ${more} statt ${less}.`,
      ram: (more, less) => `Mehr RAM für Gäste: ${more} statt ${less}.`,
      vcpus: (more, less) => `Mehr vCPUs für Gäste: ${more} statt ${less}.`,
      pve: (more, less) => `Neueres Proxmox VE: Version ${more} statt ${less}.`,
      cheaper: (less, more) => `Günstigere Proxmox-Abos: ${less} im Jahr statt ${more}.`,
      cost: (a, b) => `Proxmox-Abos im Jahr: ${a} in A, ${b} in B.`,
      servers: (a, b) => `Server: ${a} in A, ${b} in B.`,
      storage: (a, b) => `Speicher: ${a} in A, ${b} in B.`,
      backupWith: (a, b) => `Backup mit: ${a} in A, ${b} in B.`,
      guests: (a, b) => `VMs und Container im Projekt: ${a} in A, ${b} in B.`,
    },
    unreadable: 'Dieses Projekt konnte nicht gelesen werden.',
    health: 'Zustand',
    score: 'Punkte von 100',
    findings: 'Kritisch · Warnungen · Empfehlungen',
    ha: 'HA-Bereitschaft',
    steps: 'Schritte im Bereitstellungsplan',
    stepsDone: (done, total) => `${done} von ${total} erledigt`,
    none: '—',
  },
  stalled: {
    round: (what, server, days) =>
      `${what}${server ? ` (${server})` : ''}: geht seit ${days === 1 ? 'einem Tag' : `${days} Tagen`} nicht weiter. Vielleicht ist ein Server leer, und Ceph soll sich nicht reparieren.`,
    change: (name, since, done, days) =>
      `Änderung „${name}“, begonnen am ${since}: ${done === 0 ? 'noch kein Schritt erledigt' : done === 1 ? '1 Schritt erledigt' : `${done} Schritte erledigt`}, seit ${days} Tagen nichts mehr.`,
    waited: (name, what) =>
      `Die Änderung „${name}“ hat bis heute gewartet${what ? `: ${what}` : ''}. Kann es weitergehen?`,
    moves: (names, days) =>
      `Vor ${days} Tagen umgezogen, und niemand hat bestätigt, dass sie funktionieren: ${names}`,
  },
  change: {
    prepared: {
      after: (running) => `Nach „${running}“`,
      title: 'Die nächste Änderung vorbereiten',
      titleCount: (n) => (n === 1 ? 'Vorbereitet: 1 Änderung' : `Vorbereitet: ${n} Änderungen`),
      text: 'Denk eine Änderung im Voraus durch. Am Cluster passiert nichts, bis du sie startest.',
      textWhile: (running) =>
        `Auf den Servern läuft immer nur eine Änderung, jetzt „${running}“. Die nächsten lassen sich unterdessen durchdenken, auch von jemand anderem. Jede baut auf dem Cluster auf, wie er danach sein wird.`,
      made: (day, by) => (by ? `Vorbereitet am ${day} von ${by}` : `Vorbereitet am ${day}`),
      empty: 'Noch nichts darin.',
      small: 'Nur Einzelheiten sind anders.',
      more: 'mehr als ein Wort',
      start: 'Jetzt starten',
      open: 'Ansehen und bearbeiten',
      remove: 'Löschen',
      removeConfirm: (name) =>
        `Die vorbereitete Änderung „${name}“ löschen? Am Cluster passiert nichts.`,
      answerFirst: 'Beantworte zuerst die Frage darunter.',
      clash:
        'Unterdessen wurden dieselben Einstellungen im Cluster geändert. Welcher Wert soll gelten?',
      asPrepared: (value) => `Wie vorbereitet: ${value}`,
      asNow: (value) => `Wie es jetzt ist: ${value}`,
      settle: 'Diese Werte nehmen',
      broken:
        'Sie passt nicht mehr zum Cluster, wie er jetzt ist. Lösch sie und bereite sie noch einmal vor.',
      fewer: 'Seither ist ein Server weggegangen. Prüf, welche Server darin gemeint sind.',
      name: 'Was hast du vor?',
      add: 'Änderung vorbereiten',
      back: 'Zurück zum Cluster',
      one: 'Vorbereitete Änderung',
      basedOn: (running) =>
        `Baut auf dem Cluster auf, wie er nach „${running}“ sein wird. Alles wird von selbst gespeichert.`,
      basedOnNow: 'Baut auf dem Cluster auf, wie er jetzt ist. Alles wird von selbst gespeichert.',
      begin:
        'Bearbeite die Planung so, wie der Cluster aussehen soll. Hier siehst du dann, was das heisst.',
      steps: (n) =>
        n === 1 ? 'Was zu tun sein wird: 1 Schritt' : `Was zu tun sein wird: ${n} Schritte`,
      stepsText:
        'Die Befehle kommen, wenn sie gestartet ist: Erst dann ist sicher, wofür sie sind.',
      bar: (name) => `Du bereitest „${name}“ vor`,
      barText: 'Der Cluster und seine Planung bleiben, wie sie sind.',
      barWhile: (running) => `„${running}“ läuft; hier ändert nichts daran.`,
      barShow: 'Was sie bedeutet',
      quickTitle: 'Eine häufige Änderung vorbereiten',
      quickText: (running) => `Sie werden nur vorbereitet, weil „${running}“ läuft.`,
    },
    wait: {
      add: 'Sie wartet auf etwas',
      change: 'Das ändern',
      stop: 'Sie wartet nicht mehr',
      until: (day, what) => `Wartet bis ${day}${what ? `: ${what}` : ''}`,
      day: 'Bis wann?',
      hint: 'Bis dahin keine Erinnerung im nächtlichen Bericht.',
      what: 'Worauf?',
      example: 'zum Beispiel die Lieferung des Servers',
      save: 'Speichern',
      cancel: 'Abbrechen',
    },
    page: 'Den Cluster ändern',
    onPage: 'Auf dieser Seite',
    banner: (name) => `Änderung „${name}“ ist offen`,
    repairGoing: (name) => `Das ist schon im Gang: „${name}“.`,
    bannerRepairEdited: 'Etwas wird ersetzt, und die Planung hat eine Bearbeitung, die dazugehört.',
    bannerRepair: 'Etwas wird ersetzt. Die Planung bleibt, wie sie ist.',
    bannerText:
      'Die Planung bearbeitet das Ziel: wie der Cluster danach aussehen soll, nicht den Cluster, wie er heute läuft.',
    openOf: (name) => `die Änderung „${name}“ ist offen`,
    tabOpen: 'eine Änderung ist offen',
    open: 'Änderungsplan öffnen',
    title: 'Einen laufenden Cluster ändern',
    intro:
      'Sag, was anders werden soll. StrataProx plant den Weg dorthin für den laufenden Cluster, mit Prüfungen davor und danach.',
    failedTitle: 'Etwas ist ausgefallen',
    failedText:
      'Die Planung bleibt, wie sie ist. StrataProx plant, wie das kaputte Teil herauskommt und das neue hinein.',
    quickTitle: 'Häufige Änderungen',
    quickHint:
      'StrataProx passt die Planung an, und du kannst sie vor dem ersten Schritt noch ändern.',
    guests: {
      title: 'Gäste',
      count: (create, change) =>
        [create > 0 ? `${create} zu erstellen` : '', change > 0 ? `${change} zu ändern` : '']
          .filter(Boolean)
          .join(', '),
      text: 'Jeder hat seine Befehle auf seiner eigenen Seite.',
      create: 'erstellen',
      change: 'auf dem Server ändern',
    },
    onlyGuests:
      'Nichts an der Planung ist Arbeit an den Servern. Es gibt aber Gäste zu erstellen oder zu ändern: Sie stehen unten.',
    swapTwo: (host) => `Die erste von zwei Änderungen: ${host} bleibt bis zur zweiten`,
    swapTwoText: (host) =>
      `Diese bringt den neuen Server herein. Ist sie abgeschlossen, bietet StrataProx die Änderung an, die die Gäste von ${host} wegbringt und ihn herausnimmt.`,
    swapOff: (host, card) =>
      `${host} ist aus. Er wird als ausgefallen ersetzt: weiter unten unter „${card}“.`,
    swapOnly: (host, storages) =>
      `Nur ${host} hat ${storages}. Plane dieselben Disks für den neuen Server, oder verschieb zuerst auf einen anderen Speicher, was dort liegt: Geht ${host}, geht es mit.`,
    swapSpace: (data, id, free, fits) =>
      `Darauf liegen ${data}. ${id === '' ? 'Es wurde kein anderer Speicher gelesen, der sie aufnehmen könnte.' : fits ? `Von den anderen hat ${id} am meisten Platz: ${free} frei. Lass dort eine Reserve.` : `Sie passen nirgends sonst hin: Am meisten Platz hat ${id}, und dort sind nur ${free} frei. Der neue Server braucht also diese Disks, oder es muss zuerst mehr gekauft werden.`}`,
    swapNext: (host) => `Der neue Server ist drin. Jetzt kann ${host} gehen`,
    swapNextText: 'Seine Gäste ziehen zuerst auf die anderen, dann verlässt er den Cluster.',
    quick: {
      'guest-network': 'Ein Netz für VMs hinzufügen',
      'add-server': 'Einen Server hinzufügen',
      'swap-server': 'Einen Server ersetzen, der noch läuft',
      'remove-server': 'Einen Server entfernen',
      upgrade: 'Auf Proxmox VE 9 aktualisieren',
      qdevice: 'Ein QDevice einrichten',
      'ceph-disks': 'Die Ceph-Disks ändern',
      storage: 'Einen Speicher hinzufügen',
      hardware: 'Mehr RAM oder CPU',
      ports: 'Mehr oder schnellere Netzwerkports',
    },
    quickText: {
      'guest-network':
        'Ein eigenes VLAN, wie eine Portgruppe: ein Name, das VLAN und die Switch-Ports. Server und Gäste bleiben unberührt.',
      'add-server':
        'Seine Switch-Ports, die Installation und der Beitritt, dann seine Disks. Die Gäste laufen weiter.',
      'swap-server':
        'Der neue tritt zuerst bei, dann geht der alte: zwei Änderungen, eine nach der anderen. VMs laufen weiter, Container starten beim Umzug neu.',
      'remove-server':
        'Seine Gäste und seine Daten ziehen zuerst auf die anderen Server, dann verlässt er den Cluster.',
      upgrade:
        'Ein Server nach dem anderen, wie in der offiziellen Anleitung. Die Gäste weichen aus.',
      qdevice:
        'Eine kleine zusätzliche Stimme ausserhalb des Clusters, damit die eine Hälfte der Server weiterläuft, wenn die andere fehlt.',
      'ceph-disks': 'Mehr, weniger oder andere Disks, ohne die Gäste anzuhalten.',
      storage: 'Ein NAS, ein SAN oder lokale Disks neben dem Speicher, den die Gäste jetzt nutzen.',
      hardware:
        'Ein Server nach dem anderen wird dafür ausgeschaltet; seine Gäste ziehen zuerst um.',
      ports:
        'Welche Ports jeder Server bekommt und was sie tragen. StrataProx nennt die Switch-Ports und Kabel dafür.',
    },
    quickName: {
      'guest-network': () => 'Ein Netz für VMs hinzufügen',
      'add-server': (host) => `${host} hinzufügen`,
      'swap-server': (host) => `${host} im Betrieb ersetzen`,
      'remove-server': (host) => `${host} entfernen`,
      upgrade: () => 'Auf Proxmox VE 9 aktualisieren',
      qdevice: () => 'QDevice einrichten',
      'ceph-disks': () => 'Ceph-Disks ändern',
      storage: () => 'Speicher hinzufügen',
      hardware: () => 'Neue Hardware',
      ports: () => 'Neue Netzwerkports',
    },
    ownTitle: 'Eine andere Änderung',
    ownText:
      'Gib ihr einen Namen und bearbeite dann die Planung so, wie der Cluster aussehen soll.',
    startLabel: 'Wege, eine Änderung zu beginnen',
    held: {
      title: 'Das ändert einen eingerichteten Cluster',
      text: 'Noch ist nichts geändert. Bei einer Änderung plant StrataProx die Schritte von heute bis dorthin, und die Planung lässt sich bearbeiten, bis sie abgeschlossen ist.',
      change: 'Als Änderung planen',
      leave: 'Lassen, wie es ist',
      repairTitle: 'Gerade wird etwas ersetzt',
      repairText: (repair) =>
        `„${repair}“ ist offen. Noch ist nichts geändert. Die Bearbeitung würde ein Teil davon, mit ihren Schritten zwischen denen der Reparatur; wird die Reparatur abgebrochen, fällt sie weg. Mach sie besser, wenn die Reparatur abgeschlossen ist.`,
      join: 'In die Reparatur aufnehmen',
      runs: '„Der Cluster läuft schon so“ korrigiert nur die Planung, etwa wenn etwas falsch eingetragen war. Es folgen keine Schritte daraus.',
    },
    inUse: {
      title: 'Der Cluster ist eingerichtet: Das ist seine Planung',
      text: 'Du kannst alles ansehen wie bisher. Was du bearbeitest, wird zu einer Änderung mit eigenen Schritten für die Server.',
      start: 'Änderung planen',
    },
    edits: 'Du hast die Planung eines laufenden Clusters bearbeitet',
    editsText:
      'Läuft der Cluster schon so, oder ist es eine Änderung, die noch zu machen ist? Für eine Änderung plant StrataProx die Schritte von heute dorthin.',
    editsPlan: 'Die Änderung planen',
    editsAccept: 'Der Cluster läuft schon so',
    editsUndo: 'Bearbeitungen rückgängig machen',
    editsName: 'Bearbeitete Planung',
    firstEdits: 'Sag zuerst, was die Bearbeitungen in der Planung sind.',
    notBuilt: 'Dieser Cluster scheint noch nicht gebaut zu sein',
    notBuiltText:
      'Solange keine Gäste darauf laufen, bearbeite einfach die Planung: Der Bereitstellungsplan folgt von selbst. Eine Änderung ist für einen Cluster in Betrieb.',
    notEnded: 'Die Bereitstellung ist noch nicht beendet',
    notEndedText:
      'Etwas soll anders werden als geplant? Bearbeite die Planung: StrataProx sagt dann, welche Skripte noch einmal laufen müssen. Eine Änderung ist für einen fertigen Cluster. Ist ein Server oder eine Disk ausgefallen, lässt sich das jetzt schon hier planen.',
    toEnd: 'Zu „Bereitstellung beenden“',
    inUseAlready: 'Er ist schon in Betrieb',
    inUseConfirm:
      'Ist alles eingerichtet und der Cluster in Betrieb?\n\nDie Schritte der Bereitstellung werden dann abgehakt, und die Planung ändert sich nur noch mit einer Änderung. „Was sich geändert hat“ und das Rückgängigmachen beginnen neu. Auf den Servern passiert nichts.',
    firstDeploy: 'Sobald der Cluster eingerichtet ist. Bis dahin bearbeite die Planung.',
    editDesign: 'Die Planung bearbeiten',
    kinds: {
      osd: 'Eine Ceph-Disk',
      'boot-disk': 'Eine Boot-Disk',
      'pool-disk': 'Eine Disk in einem ZFS-Pool',
      server: 'Ein ganzer Server',
    },
    poolRepair: {
      which: 'Welcher Pool?',
      option: (pool, host, bad) =>
        `${pool} auf ${host}${bad ? ' · eine Disk fehlt oder hat Fehler' : ''}`,
      bad: 'Beim letzten Lesen fehlte eine Disk, oder der Pool hatte Fehler.',
      doneSince: (host) =>
        `Seit dem letzten Lesen wurde eine Disk eines Pools auf ${host} ersetzt. Lies die Server noch einmal, bevor du eine weitere ersetzt.`,
      noSpare: 'Fällt jetzt noch eine aus, kann alles darauf verloren gehen.',
      spare: (n) =>
        n === 1
          ? 'Noch eine darf ausfallen. Fallen noch zwei aus, ist alles darauf verloren.'
          : `${n} weitere dürfen ausfallen; mit der nächsten ist alles darauf verloren.`,
      holds: 'Was darauf liegt:',
      suspects: 'Diese Disks des Pools melden selbst Probleme:',
      serial: (serial) => (serial ? `Seriennummer ${serial}` : 'keine Seriennummer'),
      steps: {
        onHost: (host) => `# auf ${host}:`,
        findTitle: (pool) => `Die ausgefallene Disk von ${pool} finden`,
        find: 'Der Pool sagt, welche Disk es ist. Vergleich ihre Seriennummer mit dem Etikett, bevor du etwas herausziehst.',
        findStatus:
          '# es zählen nur die Zeilen der Disks, die am weitesten rechts stehen: FAULTED, UNAVAIL, DEGRADED oder andere Zahlen als 0. Dieser Name ist <OLD-DISK>. Die Zeilen darüber, etwa der Pool, mirror-0 oder raidz2-0, können auch DEGRADED sagen und sind keine Disk',
        findSerial: (disk) =>
          `# ${disk} hat selbst Probleme gemeldet: So findest du ihren festen Namen`,
        swapTitle: 'Die alte Disk herausnehmen und die neue einsetzen',
        swap: 'Die neue ist mindestens so gross wie die alte. Bei den meisten Servern geht das im Betrieb; wenn nicht, muss der Server aus sein: Verschieb zuerst seine Gäste und fahr jene herunter, die nicht umziehen können, zum Beispiel die auf diesem Pool.',
        offline: '# falls sie noch steckt',
        swapNow: '# die Disk tauschen, dann:',
        id: '# der Name mit der Seriennummer der neuen ist <NEW-DISK>',
        replaceTitle: (pool) => `Die neue Disk in ${pool} aufnehmen`,
        replace: 'ZFS kopiert die Daten von selbst darauf. Alles auf dem Pool läuft weiter.',
        replaceLook: '# jetzt steht „resilver“ da',
        waitTitle: 'Warten, bis alles kopiert ist',
        wait: 'Bei grossen Disks dauert das Stunden, sogar Tage. Zieh in dieser Zeit keine andere Disk.',
        waitLook: '# fertig, sobald kein laufender „resilver“ mehr dasteht',
        clear: '# nur wenn er noch alte Fehler zeigt',
        anewTitle: (pool) => `${pool} neu erstellen und die Daten wiederherstellen`,
        alone:
          'Dieser Pool hat keine zweite Kopie: Was auf der ausgefallenen Disk war, ist weg. Setz eine neue Disk ein, erstell den Pool unter demselben Namen neu und stell die Daten aus dem Backup wieder her.',
      },
      atRisk: (pool, guests) => `Auf ${pool} liegen: ${guests}.`,
      noBackup: (guest) => `${guest}, ohne Backup`,
    },
    paused: {
      while: (name) =>
        `„${name}“ wartet so lange und geht dort weiter, wo sie steht, sobald die Reparatur abgeschlossen oder abgebrochen ist.`,
      first: (name, server) =>
        `„${name}“ ist offen und würde warten.${server ? ' Bring sie zuerst zu Ende, wenn du kannst: Bis der Server zurück ist, hat der Cluster keine Reserve, und die Schritte dieser Reparatur erwarten einen gesunden.' : ' Die Schritte dieser Reparatur erwarten einen gesunden Cluster.'} Trotzdem jetzt damit beginnen?`,
      waits: (name) => `„${name}“ wartet`,
      goesOn:
        'Sie geht von selbst dort weiter, wo sie steht, sobald diese Reparatur abgeschlossen oder abgebrochen ist.',
      begun: (steps) =>
        `${steps === 1 ? 'Einer ihrer Schritte ist' : `${steps} ihrer Schritte sind`} schon erledigt, die Server können also von den Namen und Adressen hier abweichen: Dieser Plan richtet sich nach dem Cluster, wie er vor jener Änderung war.`,
      one: (name) =>
        `„${name}“ wartet schon, und dahinter eine weitere Änderung. Schliess zuerst diese Reparatur ab oder brich sie ab, dann kommt die nächste.`,
      goesOnThen: (name) =>
        `Sie geht von selbst dort weiter, wo sie steht, sobald „${name}“ abgeschlossen oder abgebrochen ist.`,
      back: (name) => `„${name}“ geht dort weiter, wo sie stand.`,
      backSoon: (name) =>
        `„${name}“ geht danach weiter; Schritte davon, die die Reparatur rückgängig gemacht haben kann, sind wieder offen.`,
      backAgain: (name) =>
        `„${name}“ geht weiter. Diese Schritte davon sind wieder offen, weil die Reparatur sie rückgängig gemacht haben kann:`,
      open: 'Ist etwas ausgefallen?',
      bar: (names) =>
        `${names.map((n) => `„${n}“`).join(', ')} ${names.length === 1 ? 'wartet' : 'warten'}, bis sie erledigt ist. Die Planung zeigt den Cluster, wie er davor war.`,
      order: (name) =>
        `Die Teile für „${name}“, die wartet, stehen nicht in dieser Liste. Sie kommen mit ihr zurück.`,
    },
    serverLabel: 'Welcher Server?',
    noServer: 'Welcher Server?',
    dead: {
      title: 'Zuerst: Ist er wirklich tot?',
      needs: 'Das brauchst du, bevor du beginnst:',
      steps: [
        'Schau auf seinen Bildschirm oder in seine Fernwartung.',
        'Prüf Netzteile und Stromkabel, dann Netzwerkkabel und Switch.',
        'Falls er hängt, schalte ihn einmal aus und wieder ein und warte zehn Minuten.',
      ],
      back: 'Er ist wieder da? Dann gibt es hier nichts zu tun.',
    },
    serverWithGuests: (host, guests) => `${host} (${guests === 1 ? '1 Gast' : `${guests} Gäste`})`,
    repairText: {
      osd: 'Die ausgefallene Disk verlässt Ceph, sobald das sicher ist, dann kommt die neue hinein.',
      'boot-disk':
        'Eine Disk eines ZFS-Boot-Spiegels wird getauscht und die neue bootfähig gemacht. Der Server läuft weiter.',
      'pool-disk':
        'Sie wird auf ihrem Server getauscht, während der Pool weiterläuft. Die Planung bleibt, wie sie ist.',
      server:
        'Der tote Server wird ohne seine Mithilfe entfernt, dann unter seinem Namen neu installiert. Vorher starten seine Gäste anderswo, soweit ihre Disks es zulassen.',
    },
    repairName: (kind, host, pool = '') =>
      kind === 'osd'
        ? `Ein OSD auf ${host} ersetzen`
        : kind === 'pool-disk'
          ? `Eine Disk von ${pool ? `${pool} auf ` : ''}${host} ersetzen`
          : kind === 'boot-disk'
            ? `Eine Boot-Disk von ${host} ersetzen`
            : `${host} ersetzen`,
    nameLabel: 'Was ist die Änderung?',
    namePlaceholder: 'z. B. Einen vierten Server hinzufügen',
    nameHint: 'Ein kurzer Name; der Stand vorher wird später darunter aufbewahrt.',
    start: 'Änderung beginnen',
    started: (date, by) => `Begonnen ${date}${by && ` von ${by}`}`,
    editTarget: 'Das Ziel in der Planung bearbeiten',
    finish: 'Änderung abschliessen',
    finishOut: (host) =>
      `${host} ist noch für die Wartung draussen, und seine Gäste sind auf anderen Servern.`,
    finishUnseen:
      'Kein Lesen hat gezeigt, dass diese Schritte gemacht sind. Hast du sie gemacht, und hat der letzte Befehl gezeigt, was er soll?',
    finishByHand:
      'Diese Schritte kann kein Lesen sehen. Hast du sie gemacht, und hat der letzte Befehl gezeigt, was er soll?',
    finishConfirm:
      'Die Änderung abschliessen? Das Ziel bleibt dein Projekt; der Stand vorher bleibt als eigenes Projekt erhalten.',
    finishDiffers: 'Wie zuletzt gelesen, sind die Server noch nicht wie geplant:',
    finishOpen: (open, before) =>
      `${open === 1 ? 'Ein Schritt ist' : `${open} Schritte sind`} noch nicht abgehakt${before > 0 ? ` (und ${before === 1 ? '1 Prüfung' : `${before} Prüfungen`} vor der Änderung)` : ''}. Die Änderung nur abschliessen, wenn der Cluster schon so läuft, wie das Ziel sagt: Ab dann gilt das Ziel in StrataProx als der laufende Cluster.`,
    cancelDead: (done, host) =>
      `${done === 1 ? 'Ein Schritt ist' : `${done} Schritte sind`} abgehakt. Abbrechen setzt nur das Projekt zurück, nicht die Server: Was woanders gestartet wurde, bleibt dort, und ist ${host} aus dem Cluster entfernt, kommt er nicht von selbst zurück. Brich nur ab, wenn ${host} wieder läuft und nicht entfernt wurde. Trotzdem abbrechen?`,
    cancelStarted: (ticked, done) =>
      `${ticked === 1 ? 'Ein Schritt ist' : `${ticked} Schritte sind`} abgehakt${ticked > done ? `, ${done} davon von der Änderung selbst` : ''}, die Server sind also wohl nicht mehr wie vorher. Abbrechen setzt nur das Projekt zurück, nicht die Server. Die Schritte zuerst auf den Servern rückgängig machen, oder die Änderung stattdessen abschliessen. Trotzdem abbrechen?`,
    notPossible: 'Jetzt nicht möglich: warum, und was du tun kannst',
    cancel: 'Änderung abbrechen',
    changeName: 'Name der Änderung',
    cancelEdits: (edits) => `Seither bearbeitet, und fällt weg: ${edits}`,
    cancelOther: (who) =>
      `${who} hat diese Änderung begonnen. Sie lässt sich unter Projekte → „Versionen dieses Projekts“ zurückholen.`,
    cancelSent: (n) =>
      `${n === 1 ? '1 Zeile ist' : `${n} Zeilen sind`} dafür bestellt, und das Abbrechen storniert keine Bestellung. StrataProx behält sie im Verlauf, und die nächste Änderung beginnt damit.`,
    cancelConfirm:
      'Die Änderung abbrechen? Das Projekt geht zurück auf den Stand vorher; der Änderungsplan und seine Häkchen entfallen. Hast du schon einen seiner Befehle ausgeführt? Dann hak den Schritt zuerst ab, sonst weiss es niemand.',
    cancelPrepared:
      'Sie steht wieder bei den vorbereiteten Änderungen, mit allem, was seither bearbeitet wurde.',
    cancelDropped: (guests) => `Seither geplant, das entfällt: ${guests}`,
    cancelRestored: (guests) => `Seither geändert, das geht zurück: ${guests}`,
    cancelled: (name) => `Die Änderung „${name}“ ist abgebrochen`,
    bringBack: 'Zurückholen',
    tooLate:
      'Das Projekt wurde seither bearbeitet. Die Änderung zurückzuholen würde das rückgängig machen, darum geht es nicht mehr. Der Stand mit ihr ist unter den Versionen des Projekts.',
    beforeName: (project, change) => `${project} (vor ${change})`,
    finished: (name) =>
      `Die Änderung ist abgeschlossen. Der Stand vorher bleibt als „${name}“ erhalten.`,
    finishAll: 'Das alles gilt dann als erledigt:',
    finishEarly: 'Der Cluster läuft schon so',
    differs: 'Vorher und nachher',
    nothing:
      'Die Planung ist noch gleich wie der Cluster. Ändere sie so, wie der Cluster danach aussehen soll; die Schritte erscheinen dann hier.',
    onlyDesign: 'Die Planung ist geändert, aber nichts davon macht Arbeit an den Servern.',
    unplanned: 'Auch geändert, aber nicht von StrataProx geplant',
    riskier: 'Das Ziel ist weniger sicher als der Cluster heute',
    riskierText:
      'Die Prüfung findet dies im Ziel, aber nicht im laufenden Cluster. Vor dem Start klären oder bewusst in Kauf nehmen.',
    network: 'Netzwerkänderungen',
    storage: 'Speicheränderungen',
    orderRest: 'Noch zu bestellen: der Rest ist bestellt',
    order: 'Für das Ziel zu bestellen',
    rules: 'Was die Prüfung zum Ziel sagt',
    rulesNew: 'Neu',
    rulesResolved: 'Nicht mehr gemeldet',
    stagesLabel: 'Etappen der Änderung',
    guide: {
      title: 'Der Weg zum Ziel',
      now: (step) => `Jetzt: ${step}`,
      inStage: (stage, n, total) =>
        `„${stage}“, Schritt ${n} von ${total}. Hake ihn ab, sobald er erledigt ist; dann öffnet sich der nächste.`,
      objected: (why) =>
        `Du hast ihn abgehakt, und die späteren Schritte bleiben gesperrt: ${why} Mach ihn, und lies die Server dann neu.`,
      count: (done, total) => `${done} von ${total}`,
      canCheck:
        'StrataProx kann selbst nachsehen: die Server lesen, und was in Ordnung ist, wird abgehakt.',
      target: 'Jetzt: die Planung bearbeiten',
      finish: 'Jetzt: die Änderung abschliessen',
      backFirst: (host) => `Zuerst die Gäste auf ${host} zurückholen`,
      backFirstText:
        'Er ist noch für die Wartung draussen. Hat er seine Gäste wieder, lässt sich die Änderung abschliessen.',
      finishText: 'Alle Schritte sind erledigt.',
      finishPlain: 'Nichts darin ist Arbeit an den Servern.',
      finishAfter: (open) =>
        open === 1 ? 'Nach dem letzten offenen Schritt.' : `Nach den ${open} offenen Schritten.`,
      finishAfterEdit: 'Zuerst die Planung bearbeiten.',
      finishDetail:
        'Das Ziel wird zum Cluster, wie er läuft. Der Stand vorher bleibt als eigenes Projekt erhalten, zum Nachsehen oder Vergleichen.',
    },
    namesBefore: (at) =>
      `Die Schritte nennen die Gäste und Disks des Servers, wie sie vor dem Ausfall waren, gelesen am ${at}. Das bleibt so, bis die Änderung abgeschlossen ist.`,
    namesFrom: (at) =>
      `Die Schritte nennen die Gäste und Disks, wie sie am ${at} gelesen wurden. Ist seither etwas umgezogen, lies die Server erneut.`,
    check: {
      title: 'StrataProx prüfen lassen',
      text: {
        before:
          'Liest die Server und sieht sich die Backups und die Gesundheit des Clusters an. Es ändert nichts.',
        change:
          'Lies die Server nach einem Schritt neu: Was sie als erledigt zeigen, wird abgehakt. Es ändert nichts.',
        after: 'Liest die Server und vergleicht sie mit dem Ziel. Es ändert nichts.',
      },
      backups: 'Backups',
      health: 'Gesundheit',
      target: 'Gegen das Ziel',
      notSince: 'Seit Beginn dieser Änderung wurden die Server nicht gelesen: Lies sie neu.',
      unseen: (steps) =>
        `Kein Lesen hat gezeigt, dass diese gemacht sind; sie gelten, weil jemand sie abgehakt hat: ${steps}. Schau selbst nach.`,
      byHand: (steps) => `Kein Lesen kann diese sehen, sie sind von Hand abgehakt: ${steps}.`,
      asTarget: 'Alles, was gelesen wurde, ist so, wie das Ziel sagt.',
      earlier: 'Schon vor dieser Änderung anders',
      ticked: (n) => (n === 1 ? 'Ein Schritt ist abgehakt' : `${n} Schritte sind abgehakt`),
      tickedNone: 'Gelesen, aber kein weiterer Schritt ist nachweislich erledigt',
      offFirst:
        'Hol ihn zuerst zurück oder ersetz ihn. Nimm bis dahin keinen anderen Server heraus und ändere nichts am Netzwerk.',
      swapWrong: 'Mit den Disks stimmt noch etwas nicht',
    },
    history: {
      title: 'Abgeschlossene Änderungen',
      text: 'Sie stehen auch in der technischen und der vollständigen Dokumentation.',
      note: 'Notiz',
      undoNow: 'Die gemachten Schritte sind noch auf den Servern.',
      undo: 'Das nimmt es auf den Servern zurück:',
      settled: 'Ist erledigt',
      asBefore: 'Das letzte Lesen zeigt die Server wie vorher: Davon ist nichts mehr übrig.',
      notAsBefore: 'Das letzte Lesen zeigt, dass es auf den Servern noch gemacht ist.',
      putBack: 'Das letzte Lesen zeigt jede Disk wieder in Ceph: Davon ist nichts mehr offen.',
      notBack: 'Das letzte Lesen zeigt, dass noch eine Disk draussen ist.',
      notSettled: 'Doch nicht erledigt',
      notePlaceholder: 'z. B. wer es gemacht hat, eine Ticketnummer, worauf zu achten ist',
    },
    picture: {
      before: 'Heute',
      after: 'Nachher',
      facts: 'Was anders ist',
      fate: {
        failed: 'ausgefallen',
        disk: 'läuft, eine seiner Disks wird ersetzt',
        stays: 'bleibt',
        new: 'neu',
        gone: 'geht',
        replaced: 'ersetzt',
        changed: 'Teil der Änderung',
      },
    },
    stages: {
      target: { title: 'Ziel' },
      finish: { title: 'Abschliessen' },
      before: {
        title: 'Vorher',
        intro: 'Sicherstellen, dass du zurück kannst, und von einem gesunden Cluster aus beginnen.',
        introFailed: 'Sicherstellen, dass sonst nichts kaputt ist und dass es Backups gibt.',
      },
      change: { title: 'Ändern', intro: 'Ein Schritt nach dem anderen, in dieser Reihenfolge.' },
      after: { title: 'Nachher', intro: 'Wieder gesund, und so, wie das Ziel sagt.' },
    },
    progress: (done, total) => `${done} von ${total} Schritten erledigt`,
  },
};

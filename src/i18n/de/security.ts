// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { security as en } from '../en/security.ts';
import type { Translation } from '../types.ts';

/** Deutsche Texte — Namespace „security“. */
export const security: Translation<typeof en> = {
  title: 'Sicherheit',
  intro:
    'Bekannte Lücken in dem, was auf deinen Servern und in deinen Gästen installiert ist. StrataProx sagt nur, was die Hersteller der Pakete sagen, und nennt, was es nicht prüfen konnte.',
  onlyHosted: 'Nur im selbst betriebenen StrataProx',
  onlyHostedText:
    'StrataProx liest dafür, welche Pakete installiert sind, und vergleicht sie mit öffentlichen Listen bekannter Lücken. Diese Version im Browser hat keine Verbindung zu deinen Servern.',
  notConnected: 'Kein Server dieses Projekts ist verbunden',
  notConnectedText:
    'Verbinde einen Server des Clusters. StrataProx liest dann jede Nacht, welche Pakete installiert sind, und vergleicht sie.',
  toOperation: 'Zu den Verbindungen',
  loading: 'Wird geladen …',
  first: 'Die Listen werden geholt und verglichen. Beim ersten Mal dauert das ein, zwei Minuten.',
  again: 'Wird verglichen …',
  nothingYet: 'Es wurde noch nichts verglichen.',
  off: {
    title: 'Die Suche nach bekannten Lücken einschalten',
    points: [
      'StrataProx lädt öffentliche Listen: die von Debian, Proxmox und den anderen Systemen in deinen Containern, und die Lücken, die für Angriffe benutzt werden.',
      'Es vergleicht sie hier mit deinen Paketen. Nichts über dein Netz geht hinaus.',
      'Es schaut nur: Kein Update wird installiert, und nichts wird an deinen Servern ausprobiert.',
      'Es braucht das Internet, etwa 25 bis 60 MB am Tag, je nach deinen Systemen.',
    ],
    on: 'Einschalten',
    off: 'Ausschalten',
    ask: 'Ein Administrator kann sie einschalten.',
    confirm: 'Die Suche ausschalten? Die Listen und Ergebnisse werden gelöscht.',
  },
  tiles: {
    attacked: 'für Angriffe benutzt',
    attackedUnknown: 'Die Liste konnte noch nie geholt werden',
    attackedNone: 'Keine der gefundenen Lücken',
    repair: 'Pakete zu aktualisieren',
    repairNone: 'Nichts zu aktualisieren',
    waiting: 'Pakete ohne Reparatur',
    waitingText: 'Der Hersteller arbeitet noch daran',
    waitingNone: 'Keine offene Lücke ohne Reparatur',
    unknown: 'Maschinen nicht geprüft',
    checked: (n) => `${n} ${n === 1 ? 'Maschine' : 'Maschinen'} geprüft`,
    on: (n) => `auf ${n} ${n === 1 ? 'Maschine' : 'Maschinen'}`,
  },
  holes: 'Bekannte Lücken',
  holesText: (time) =>
    `Stand: gelesen am ${time}. Zuerst kommt, wo etwas zu tun ist, das Dringendste oben.`,
  by: { label: 'Ordnung', machine: 'Nach Maschine', package: 'Nach Paket' },
  search: 'Name, Paket, CVE suchen …',
  noMatch: 'Nichts passt.',
  allGood: 'In dem, was geprüft wurde, ist keine Lücke bekannt.',
  onMachines: (n) => (n === 1 ? 'Auf 1 Maschine:' : `Auf ${n} Maschinen:`),
  chip: {
    newest: 'neuere Version',
    attacked: (n) => `${n} für Angriffe benutzt`,
    repair: (n) => `${n} zu aktualisieren`,
    waiting: (n) => `${n} ohne Reparatur`,
    stale: (n) => (n === 1 ? '1 neu zu starten' : `${n} neu zu starten`),
    partly: 'teilweise geprüft',
    unknown: 'nicht geprüft',
    none: 'nichts bekannt',
  },
  checked: (n) => `${n} Pakete verglichen.`,
  minor: (n) =>
    `${n} kleinere ${n === 1 ? 'Lücke ist' : 'Lücken sind'} weggelassen: Debian repariert sie mit dem nächsten grösseren Update.`,
  onlyFixed:
    'Die Liste dieses Systems nennt nur, wofür es ein Update gibt. Was noch darauf wartet, steht nicht darin.',
  ended: (system, day) =>
    `${system} bekommt seit dem ${day} keine Updates mehr. Was später gefunden wurde, steht nicht hier: Wechsle auf eine aktuelle Version.`,
  updateIt: (node) => `Die Updates installieren, auf ${node}:`,
  updateInside: 'Die Updates installieren, in der VM selbst:',
  updateServers: 'Die Updates Server für Server installieren, während die Gäste weiterlaufen',
  toGuest: 'Zur Seite dieses Gastes',
  elsewhere: (n) =>
    `${n === 1 ? '1 Paket kommt' : `${n} Pakete kommen`} von anderswo, und es gibt keine Liste dafür:`,
  docker: 'Docker ist darin, aber keiner seiner Container wurde gelesen.',
  attackedNow: 'für Angriffe benutzt',
  likely: (percent) => `${percent} % Risiko eines Angriffs (EPSS)`,
  isNew: 'neu',
  more: (n) => `${n} weitere`,
  fewer: 'Weniger',
  col: { package: 'Paket', what: 'Was zu tun ist', holes: 'Lücken' },
  state: {
    update: 'Aktualisieren',
    restart: 'Neu starten: Die reparierte Version ist installiert, aber die alte läuft noch',
    newer: 'Nur eine neuere Versionslinie hat die Reparatur',
    pro: 'Nur mit Ubuntu Pro, das für einige Maschinen gratis ist',
    waiting: 'Noch keine Reparatur',
  },
  from: (version) => `ab ${version}`,
  unknown: {
    system: (system) => `${system}: Für dieses System hat StrataProx noch keine Liste.`,
    old: (system) =>
      `${system}: Debian führt für diese Version keine Liste mehr und repariert nichts mehr darin. Bring es auf eine aktuelle.`,
    list: () => 'Die Liste für dieses System konnte noch nicht geholt werden.',
    packages: () =>
      'Welche Pakete installiert sind, ist nicht bekannt. Richte die Verbindung neu ein, damit das aktuelle Sammelskript auf dem Server ist.',
    late: () => 'Das Lesen des Servers dauerte zu lange, darum fehlt diese Maschine.',
    unread: () => 'Dieser Server konnte nicht gelesen werden.',
    image: () =>
      'Dieses Image enthält nur sein Programm, also gibt es keine Liste der Pakete. Schau auf der Seite des Herstellers.',
    database: () =>
      'Die Pakete liegen in einer Datenbank, die StrataProx von aussen nicht lesen konnte. Das ist so bei RHEL 8 und seinen Verwandten, und in Containern auf einer Maschine neben dem Cluster.',
    release: (system) =>
      `Zu genau dieser Version hat TrueNAS nichts veröffentlicht (${system}). Seine Liste führt jede Version einzeln, deshalb lässt sich hier nichts sagen. Die neuesten stehen darin.`,
    agent: () => 'Der Guest Agent dieser VM hat nicht geantwortet.',
    refused: () =>
      'Der Guest Agent dieser VM darf keine Dateien herausgeben. Einige Systeme wie RHEL und seine Verwandten schalten das aus.',
    files: () =>
      'Diese VM hat die Liste ihrer Pakete nicht herausgegeben. Das geht mit Debian, Ubuntu und Alpine.',
  },
  broken: 'Der letzte Vergleich ist fehlgeschlagen',
  brokenText:
    'Was du siehst, ist ein älteres Ergebnis. Versuch „Jetzt vergleichen“; der Grund steht im Protokoll von StrataProx.',
  noReport: 'Einer der verbundenen Server hat noch kein Ergebnis',
  noReportText:
    'Über ihn ist noch nichts bekannt. Lass ihn lesen, oder versuch „Jetzt vergleichen“.',
  goodSoFar: 'Bisher nichts gefunden, aber nicht alles konnte geprüft werden.',
  cut: 'Die Liste der Pakete dieser Maschine ist nicht vollständig, es kann also mehr geben.',
  noAdvisories:
    'Die Hinweise von Proxmox konnten noch nie geholt werden, darum steht hier nichts über seine Pakete.',
  mail: {
    broken:
      'Die Suche nach bekannten Lücken ist fehlgeschlagen. Was sie sagt, ist ein älteres Ergebnis.',
    lists: (names) =>
      `Listen bekannter Lücken, die seit mehr als drei Tagen nicht geholt werden konnten: ${names}`,
    attack: (id, what, device) =>
      `${id} · für Angriffe benutzt · ${what} · schau, ob es ${device} betrifft`,
    newest: (name, system, newest) =>
      `${name} · eine neuere Version ist da: ${newest} · dort läuft ${system}`,
    lookAgain: (name, about) => `Nach neuer Firmware schauen: ${name}${about ? ` (${about})` : ''}`,
  },
  app: {
    in: (image, where) => `${image ? `${image}, ` : ''}in ${where}`,
    only: 'Das ist das System im Image. Was das Programm selbst mitbringt, etwa Pakete von npm, pip oder Go, wurde nicht geprüft.',
    update:
      'Hol das Image neu und starte den Container neu, zum Beispiel mit `docker compose pull && docker compose up -d`. Das hilft erst, wenn sein Hersteller es neu gebaut hat: Bleibt das hier stehen, such eine neuere Version des Images.',
  },
  allow: {
    title: (n) => (n === 1 ? 'Auch 1 VM prüfen' : `Auch ${n} VMs prüfen`),
    intro:
      'StrataProx schaut nur in eine VM, wenn du es erlaubst. Dafür bekommt die VM ein Tag in Proxmox VE.',
    points: [
      'Der Guest Agent gibt dann den Namen des Systems, seinen Kernel und die Liste der installierten Pakete heraus. Sonst wird nichts gelesen, und in der VM wird nichts ausgeführt.',
      'Alle sehen das Tag in Proxmox VE. Nimm es weg, und StrataProx schaut nicht mehr in diese VM.',
      'Das geht mit Debian, Ubuntu und Alpine. Für die anderen und für Docker in einer VM verbinde sie stattdessen unter Betrieb → Verbindungen.',
    ],
    which: 'Welche VMs?',
    run: (node) => `Führ das auf ${node} aus. Die Tags, die die VMs haben, bleiben:`,
    after: 'Lass danach die Server neu lesen, oder warte auf die nächste Nacht.',
  },
  devices: {
    title: 'Andere Maschinen, NAS und Geräte',
    intro:
      'Was neben dem Cluster steht, zählt auch: ein NAS, das QDevice, ein eigener Server, Switches und Firewalls. Auch eine VM lässt sich verbinden, dann wird dort auch Docker geprüft.',
    works:
      'Geht mit Debian, Ubuntu, Alpine, Fedora, mit RHEL, AlmaLinux und Rocky Linux ab 8, mit SLES ab 15 und mit openSUSE. Bei anderen sieht StrataProx das System, hat aber keine Liste dafür.',
    none: 'Noch ist keine verbunden.',
    open: 'Zu den Verbindungen',
    noneYet:
      'Noch keine. Unter Betrieb → Verbindungen fügst du ein NAS, eine Firewall, eine VM oder einen Switch hinzu, und StrataProx behält sie hier im Auge.',
    count: (read, byHand) =>
      `${read === 1 ? '1 wird' : `${read} werden`} von StrataProx gelesen, um ${byHand} kümmerst du dich selbst.`,
    nothingDue: 'Dort ist gerade nichts zu tun.',
    connect: 'Hinzufügen',
    connectTitle: (name) => (name ? `${name} hinzufügen` : 'Gerät hinzufügen'),
    cancel: 'Abbrechen',
    planned: (name) => `${name}: in deiner Planung, aber nicht verbunden`,
    connectIt: 'Verbinden',
    leaves:
      'StrataProx meldet sich einmal an und hinterlässt dort zwei Dinge: ein kleines Skript und einen Schlüssel, der nur dieses Skript starten kann. Das Skript liest, welche Pakete installiert sind, und ändert nichts. Danach liest StrataProx jede Nacht ohne Passwort.',
    user: 'Konto',
    userHint: 'root, oder ein Konto, das sudo verwenden darf.',
    password: 'Sein Passwort',
    passwordNote: 'Das Passwort wird für diese eine Verbindung verwendet und nirgends aufbewahrt.',
    wrong: 'Die Maschine nimmt dieses Passwort für dieses Konto nicht an.',
    which: 'Ist es ein Gerät aus deiner Planung?',
    another: 'Nein, ein anderes',
    go: 'Verbinden und lesen',
    byHand: 'Oder selbst einen Block auf der Maschine ausführen',
    byHandText:
      'Für Maschinen, auf denen sich niemand mit einem Passwort anmeldet. Kopier den Block dort in eine Root-Shell, zum Beispiel nach `sudo -i`. Seine letzte Zeile zeigt den Fingerabdruck.',
    script: 'Lesen erlauben',
    ranIt: 'Der Block lief dort, verbinden',
    last: (at) => `gelesen ${at}`,
    never: 'noch nicht gelesen',
    kind: {
      label: 'Was ist es?',
      linux: 'Linux-Maschine',
      nas: 'Synology oder QNAP',
      truenas: 'TrueNAS',
      firewall: 'OPNsense oder pfSense',
      ipfire: 'IPFire',
      unifi: 'UniFi',
      hand: 'NAS oder Firewall, kein SSH',
      other: 'Anderes Gerät',
    },
    noted: {
      intro:
        'Für einen Switch, eine Firewall, eine USV-Karte oder anderes, in das StrataProx nicht hineinsieht. Du kümmerst dich darum, und StrataProx hilft: Es führt dich zur Seite des Herstellers, erinnert dich ans nächste Nachschauen und warnt dich, wenn etwas von diesem Hersteller für Angriffe benutzt wird.',
      never:
        'Ob ein solches Gerät aktuell ist, kann StrataProx nicht wissen. Es behauptet das auch nie.',
      name: 'Name',
      maker: 'Hersteller',
      choose: 'Auswählen …',
      otherMaker: 'Anderer Hersteller',
      makerName: 'Name des Herstellers',
      model: 'Modell',
      version: 'Version der Firmware',
      versionRead: 'Diese Version sagen deine Server, und StrataProx hält sie aktuell.',
      every: 'Erinnere mich',
      each: { 30: 'jeden Monat', 90: 'alle 3 Monate', 180: 'alle 6 Monate', 365: 'jedes Jahr' },
      save: 'Speichern',
      saved: 'Schau jetzt nach, ob es eine neuere Version gibt, dann zählt es ab heute.',
      betterUniFi:
        'Für ein Gateway, einen Cloud Key oder eine Anwendung von UniFi wähl oben „UniFi“: Dort vergleicht StrataProx die Version. Das hier ist für Switches und Access Points.',
      better: 'Diese Firewall kann StrataProx selbst prüfen: Wähl sie oben.',
      sameName: 'So heisst schon ein anderes Gerät.',
      page: (maker) => `Sicherheitsseite von ${maker}`,
      looked: (day, next) => `gezählt ab ${day}, schau wieder am ${next}`,
      due: (day) => `Schau nach neuer Firmware: zuletzt nachgeschaut am ${day}.`,
      done: 'Ich habe nachgeschaut',
      edit: 'Ändern',
      fromServers: 'wie deine Server sagen',
      removeConfirm: (name) => `${name} von der Liste nehmen?`,
      attacks: (n) =>
        `${n === 1 ? '1 Lücke' : `${n} Lücken`} dieses Herstellers neu für Angriffe benutzt. Schau, ob es deines betrifft:`,
      before: (n) => `Früher für Angriffe benutzt (${n})`,
      seen: 'Von diesen Geräten wissen deine Server schon',
      seenText:
        'Was die Server sagen, ist ausgefüllt. Kennen sie auch die Version, bleibt sie von selbst aktuell; sonst trägst du sie ein.',
      seenSwitch: (hosts) => `Switch, gesehen von ${hosts}`,
      seenBios: (n, hosts) => `BIOS von ${n} ${n === 1 ? 'Server' : 'Servern'}: ${hosts}`,
      biosName: (model) => `Firmware ${model}`,
      biosHint:
        'Der Management-Controller, etwa iDRAC, iLO oder IPMI, hat eine eigene Version. Schau nach beiden.',
      take: 'Darum kümmern',
      planned: (device) =>
        `${device}: in deiner Planung. Nimm das Gerät auf, wenn StrataProx dich an neue Firmware erinnern soll.`,
    },
    firewall: {
      leavesIpFire:
        'StrataProx legt auf der Firewall einen Schlüssel ins Konto von root. Er kann nur die Version zeigen. Es wird dort kein Programm installiert, und deine Regeln und Passwörter bleiben unerreichbar.',
      ipfire: [
        'Schalte SSH ein: System → SSH-Zugriff. Erlaube die Anmeldung mit öffentlichem Schlüssel und für die Einrichtung auch die mit Passwort. Die mit Passwort kannst du danach wieder ausschalten.',
        'IPFire benutzt für SSH den Port 222. Häng ihn an die Adresse an: `192.0.2.1:222`.',
        'Lass nur die Adresse von StrataProx an das SSH der Firewall, und nie aus dem Internet.',
      ],
      byHandText:
        'Für eine Firewall, an der sich niemand mit Passwort anmeldet: Führ den Block dort als root aus. Er fügt nur den Schlüssel hinzu.',
      unifi:
        'Wähl, was es ist, und trag die Version ein, wie UniFi sie unter Einstellungen → Control Plane → Updates zeigt. StrataProx vergleicht sie jede Nacht mit dem, was Ubiquiti meldet, und sagt dir, wenn eine neuere da ist. Ein Update kann es nicht bemerken: Trag deshalb nach jedem die neue Version ein. Einen dauerhaften Zugang gibt es für StrataProx nicht: UniFi kann einen Schlüssel bei einem Update verwerfen.',
      apps: 'Nur UniFi OS wurde verglichen. Anwendungen wie Network und Protect haben eigene Versionen: Trag sie auch ein.',
      noList:
        'IPFire veröffentlicht keine Liste seiner Lücken, und anderswo sind nur wenige bekannt. Wichtig ist hier, dass das neuste Core Update läuft.',
      newest: (version) => `Eine neuere Version ist da: ${version}.`,
      staged:
        'Ubiquiti verteilt sie nach und nach. Es kann einige Tage dauern, bis deines sie anbietet.',
      removeIpFire: (name) =>
        `${name} nur aus StrataProx entfernen? Der Schlüssel bleibt auf der Firewall, bis du seine Zeile in /root/.ssh/authorized_keys löschst. Sie endet mit „strataprox-firewall“.`,
      leaves:
        'Ein Schlüssel in einem Konto der Firewall zeigt StrataProx ihre Version, die des FreeBSD darunter und die Liste ihrer Pakete, sonst nichts. Es wird dort kein Programm installiert, und deine Regeln und Passwörter bleiben unerreichbar.',
      opnsense: [
        'Schalte SSH ein: System → Einstellungen → Verwaltung, unter Secure Shell. Lass die Anmeldung von root und die mit Passwort aus.',
        'Erstelle ein Konto nur dafür: System → Zugang → Benutzer. Wähl ein unbrauchbares Passwort („Scrambled Password“), damit sich niemand damit anmelden kann, dazu die Gruppe `admins` und eine Login-Shell, denn andere lässt OPNsense nicht an SSH.',
        'Füge die Zeile unten in das Feld für die autorisierten Schlüssel („Authorized Keys“) ein und speichere.',
        'Lass mit einer Regel nur die Adresse von StrataProx an das SSH der Firewall, und nie aus dem Internet.',
      ],
      pfsense: [
        'Schalte SSH ein: System → Advanced → Admin Access, unter Secure Shell. Wähl „Public Key Only“.',
        'Erstelle ein Konto nur dafür: System → User Manager. Gib ihm ein langes, zufälliges Passwort und keine Gruppe, füge die Zeile unten bei „Authorized SSH Keys“ ein und speichere.',
        'Öffne das Konto noch einmal und gib ihm das Recht „User - System: Shell account access“. Mehr braucht es nicht.',
        'Lass mit einer Regel nur die Adresse von StrataProx an das SSH der Firewall, und nie aus dem Internet.',
      ],
      userHint: 'Das Konto auf der Firewall, das den Schlüssel hat.',
      again:
        'Füge diese Zeile auf der Seite der Firewall noch einmal in das Feld für die Schlüssel des Kontos ein. Lies danach neu.',
      removeConfirm: (name) =>
        `${name} aus StrataProx entfernen? Was gelesen wurde, wird gelöscht. Der Schlüssel bleibt auf der Firewall, bis du dort das Konto löschst.`,
      update: {
        opnsense:
          'Installiere das Update auf der Firewall selbst: System → Firmware. Die Pakete und das FreeBSD darunter gehören dazu.',
        pfsense: 'Installiere das Update auf der Firewall selbst: System → Update.',
        ipfire:
          'Installiere das Update auf der Firewall selbst: IPFire → Pakfire. Starte sie danach neu, wenn sie das verlangt.',
        unifi: 'Installiere das Update in UniFi: Einstellungen → Control Plane → Updates.',
      },
      patches:
        'Viele Korrekturen gibt Netgate schon vor der nächsten Version heraus: Schau auf der Firewall unter System → Patches nach den empfohlenen (Paket `System_Patches`). Welche du davon angewendet hast, sieht StrataProx nicht.',
      checkedReports: 'Die Version wurde mit den Lücken verglichen, die andere gemeldet haben.',
      checked: 'Die Version wurde mit den Sicherheitshinweisen des Herstellers verglichen.',
      noPackages:
        'Nur die Version ist bekannt. Über ihre Pakete und das FreeBSD darunter ist deshalb nichts gesagt.',
      noBase:
        'Das FreeBSD darunter wurde nicht geprüft: Netgate baut es aus der Entwicklungsversion, und für die nennen die Hinweise von FreeBSD keine Versionen.',
      quiet: (day) =>
        `Das FreeBSD darunter kam ${day ? `am ${day}` : 'vor langer Zeit'} zuletzt in einem Hinweis von FreeBSD vor. Was seither gefunden wurde, betrifft es trotzdem: Bring die Firewall auf eine aktuelle Version.`,
      elsewhere: (n) =>
        `${n} ${n === 1 ? 'Paket ist eine Ergänzung' : 'Pakete sind Ergänzungen'} nur für diese Firewall, und dafür gibt es keine Liste:`,
    },
    nas: {
      leaves:
        'StrataProx legt einen Schlüssel in ein Konto des NAS. Er kann nur die Version des Systems und die seiner Apps zeigen. Dort wird kein Programm installiert, und an deine Daten kommt er nicht heran.',
      leavesTrueNas:
        'Ein Schlüssel in einem Konto des NAS zeigt StrataProx die Version des Systems, sonst nichts. Dort wird kein Programm installiert, und an deine Daten kommt er nicht heran. Die Apps von TrueNAS sind Container: Sie werden nicht geprüft.',
      needs: [
        'Schalte SSH ein. Synology: Systemsteuerung → Terminal & SNMP. QNAP: in der Systemsteuerung unter Telnet / SSH, bei den Netzwerk- und Dateidiensten.',
        'Nimm ein Konto der Administratoren, denn sonst darf dort niemand SSH verwenden. Bei Synology braucht es einen eigenen Ordner: Systemsteuerung → Benutzer & Gruppe → Erweitert.',
        'SSH ist eine eigene Tür: Lass mit der Firewall des NAS nur die Adresse von StrataProx herein.',
      ],
      truenas: [
        'Lege nur dafür ein Konto an: Credentials → Users → Add. Es braucht keine Administrator-Rechte, aber einen eigenen Ordner auf einem Pool und die Shell `sh`.',
        'Trag die Zeile unten in sein Feld für den öffentlichen SSH-Schlüssel ein.',
        'Schalte SSH ein: System → Services.',
      ],
      line: 'Der Schlüssel für dieses Konto',
      there: 'Der Schlüssel ist dort, verbinden',
      userHint: 'Das Konto auf dem NAS, das den Schlüssel hat.',
      byHandText:
        'Für ein NAS, auf dem sich niemand mit einem Passwort anmeldet: Führ den Block dort aus, mit diesem Konto angemeldet. Er fügt nur den Schlüssel hinzu.',
      hand: 'Schau die Version auf der Seite des Geräts nach und trag sie ein. StrataProx vergleicht sie jede Nacht mit neuen Sicherheitshinweisen. Ein Update kann es nicht bemerken: Trag deshalb nach jedem die neue Version ein. Apps und Pakete werden so nicht geprüft.',
      name: 'Name des Geräts',
      system: 'System',
      version: 'Version',
      example: (text) => `Zum Beispiel ${text}`,
      save: 'Vergleichen',
      renew: 'Neue Version eintragen',
      entered: (at) => `Version eingetragen ${at}`,
      removeText: (name) =>
        `Mit dem Passwort nimmt StrataProx auch seinen Schlüssel von ${name}. In beiden Fällen wird hier gelöscht, was gelesen wurde.`,
      removeConfirm: (name) =>
        `${name} nur aus StrataProx entfernen? Der Schlüssel bleibt im Konto auf dem NAS, bis du seine Zeile löschst. Sie endet mit „strataprox-nas“.`,
      removeEntered: (name) => `${name} aus StrataProx entfernen?`,
      checked: (apps) =>
        apps === 0
          ? 'Die Version des Systems wurde mit den Sicherheitshinweisen des Herstellers verglichen.'
          : `Die Versionen des Systems und von ${apps} ${apps === 1 ? 'App' : 'Apps'} wurden mit den Sicherheitshinweisen des Herstellers verglichen.`,
      minor: (n) =>
        `${n} weitere ${n === 1 ? 'ist' : 'sind'} ohne Lösung, aber laut TrueNAS mit kleinem Risiko.`,
      quiet: (day) =>
        day
          ? `Der Hersteller hat diese Versionsreihe zuletzt am ${day} in einem Sicherheitshinweis genannt. Was seither gefunden wurde, kann sie trotzdem betreffen: Wechsle auf eine aktuelle Version.`
          : 'Der Hersteller nennt diese Versionsreihe in keinem Sicherheitshinweis. Das macht sie nicht sicher: Schau nach, ob sie noch gepflegt wird.',
      noApps:
        'Welche Apps installiert sind, wurde nicht gelesen. Über sie ist deshalb nichts gesagt.',
      elsewhere: (n) =>
        n === 1
          ? '1 App ist von einem anderen Hersteller, dafür gibt es keine Liste:'
          : `${n} Apps sind von anderen Herstellern, dafür gibt es keine Liste:`,
      update: {
        synology:
          'Installiere das Update auf dem NAS selbst: Systemsteuerung → Aktualisieren & Wiederherstellen, und die Apps im Paket-Zentrum.',
        qnap: 'Installiere das Update auf dem NAS selbst: in der Systemsteuerung bei der Firmware, und die Apps im App Center.',
        truenas: 'Installiere das Update auf dem NAS selbst: System → Update.',
      },
    },
    guest: (id) => `VM ${id} dieses Clusters, von innen gelesen`,
    outdated:
      'Das Skript dort ist von einem älteren StrataProx. Richte es neu ein; das nächtliche Lesen läuft weiter.',
    failed: 'das Skript lief nicht bis zum Ende.',
    data: 'die Antwort ist nicht vollständig.',
    gone: 'Eine Maschine dieses Projekts ist nicht mehr verbunden.',
    forget: 'Von der Liste nehmen',
    removeText: (name) =>
      `Mit dem Passwort nimmt StrataProx auch seinen Schlüssel und das Skript von ${name}. In beiden Fällen wird hier gelöscht, was gelesen wurde.`,
    removeBoth: 'Entfernen, auch dort',
    removeConfirm: (name) =>
      `${name} nur aus StrataProx entfernen? Der Schlüssel bleibt dort, bis du auf der Maschine „sh /root/strataprox-machine.sh --remove“ ausführst.`,
    others: (n) => `Verbunden, aber nicht in diesem Projekt (${n})`,
    othersText: 'StrataProx liest auch diese Maschinen. Übernimm eine, oder entferne sie.',
  },
  stale: {
    title: 'Aktualisiert, aber die alte Version läuft noch',
    intro: 'Ein Update hilft erst, wenn neu gestartet wurde, was es ersetzt hat.',
    vms: (n) => (n === 1 ? '1 VM mit dem alten QEMU' : `${n} VMs mit dem alten QEMU`),
    vmsText:
      'Fahre jede herunter und starte sie wieder; ein Neustart von innen genügt nicht. Oder verschiebe sie im laufenden Betrieb auf einen Server, der das Update hat.',
    server:
      'Am einfachsten startest du den Server neu, wie in der Update-Runde. Die Gäste ziehen vorher um.',
    device:
      'Starte diese Dienste neu, oder gleich die ganze Maschine. Nach einem Update der Bibliotheken ist das am einfachsten.',
    container: (node) => `Diese Dienste neu starten, auf ${node}:`,
    whole: (node) => `Den ganzen Container neu starten, auf ${node}:`,
  },
  cpu: {
    title: 'Die Prozessoren',
    intro:
      'Lücken im Prozessor selbst. Ein Angreifer in einem Gast könnte lesen, was einem anderen gehört.',
    good: (n) =>
      `Der Kernel schützt ${n === 1 ? 'die Maschine' : `alle ${n} Maschinen`} vor allem, was er kennt.`,
    off: 'Der Schutz ist ausgeschaltet (mitigations=off). Das ist schneller, aber nur richtig, wo du jedem Gast vertraust.',
    old: 'Die Updates des Prozessors sind zu alt:',
    noMicrocode:
      'Das Paket mit den Updates des Prozessors ist nicht installiert: `intel-microcode` oder `amd64-microcode`, aus dem Bereich „non-free-firmware“ von Debian. Das BIOS enthält auch welche, aber oft ältere.',
    help: 'Was offen ist, braucht meist ein Update des Prozessors (Microcode), über das Paket oder ein neues BIOS, und danach einen Neustart. Für sehr alte Prozessoren gibt es keines.',
  },
  ago: (day, n) => `${n} am ${day}`,
  save: 'Als Tabelle speichern (CSV)',
  file: 'sicherheitsluecken',
  table: {
    yes: 'ja',
    columns: [
      'Maschine',
      'ID',
      'Server',
      'Image',
      'System',
      'Paket',
      'Installiert',
      'Was tun',
      'Repariert ab',
      'Lücke',
      'CVE',
      'Für Angriffe benutzt',
      'Angriff wahrscheinlich (%)',
      'Hier gefunden am',
      'Akzeptiert bis',
      'Grund',
      'Link',
    ],
  },
  mailMore: (n) => `Und ${n} weitere, auf der Seite „Sicherheit“.`,
  accept: {
    button: 'Akzeptieren',
    label: (hol) => `${hol} akzeptieren`,
    reason: 'Warum ist das vorerst in Ordnung?',
    reasonHint: 'Zum Beispiel: Der Dienst ist nur von diesem Server aus erreichbar.',
    days: 'Wieder fragen in',
    forDays: (n) => (n === 365 ? 'einem Jahr' : `${n} Tagen`),
    save: 'Akzeptieren',
    cancel: 'Abbrechen',
    note: 'Sie zählt dann nicht mehr, auf allen Maschinen mit diesem Paket. An diesem Tag kommt sie von selbst wieder.',
    noteWaiting: 'Sie kommt auch wieder, sobald es eine Reparatur gibt.',
    title: 'Vorerst akzeptiert',
    intro: 'Diese sind noch offen, zählen aber bis zu ihrem Tag nicht mehr.',
    until: (day) => `bis ${day}`,
    by: (who) => `von ${who}`,
    back: 'Wieder zählen',
  },
  related: {
    title: 'Was die Prüfung der Planung sonst zur Sicherheit sagt',
    intro: 'Keine Lücken in Programmen, aber ein ebenso guter Weg hinein.',
    link: 'Zur Prüfung der Planung',
  },
  look: 'Sicherheitshinweise zum Selberlesen, weil kein Programm sagen kann, welche Versionen sie betreffen',
  compare: 'Jetzt vergleichen',
  lists: {
    title: 'Woher die Antworten kommen',
    text: 'Die Listen werden jede Nacht geholt. Ist eine nicht zu haben, bleibt die vorige.',
    debian: 'Security Tracker von Debian',
    proxmox: 'Sicherheitshinweise von Proxmox',
    attacked: 'Für Angriffe benutzte Lücken (CISA)',
    likely: 'Wie wahrscheinlich ein Angriff ist (EPSS)',
    maker: (system) => `Sicherheitsliste von ${system}`,
    from: (time) => `vom ${time}`,
    never: 'noch nicht geholt',
    failed: (why) => `Der letzte Versuch ist fehlgeschlagen: ${why}`,
  },
  not: {
    title: 'Was nicht geprüft wurde',
    intro: 'Über diese ist nichts bekannt. Das heisst nicht, dass sie sicher sind.',
    vm: 'VMs, für die es niemand erlaubt hat',
    vmSoon: 'VMs, für die es erlaubt ist: Das nächste Lesen zeigt es',
    vmSystem:
      'VMs mit einem System, bei dem der Guest Agent nicht hilft, wie RHEL, AlmaLinux, SLES oder Windows',
    vmAgent: 'VMs, deren Guest Agent nicht antwortet',
    vmRefused: 'VMs, die die Liste ihrer Pakete nicht herausgegeben haben',
    container: 'Container, deren Server nicht gelesen wurde',
    system: 'Systeme, für die es noch keine Liste gibt',
    old: 'Systeme, die keine Reparaturen mehr bekommen',
    packages: 'Maschinen, deren Pakete nicht bekannt sind',
    list: 'Maschinen, deren Liste nicht geholt werden konnte',
    image: 'Images, in denen nur ein Programm steckt',
    database: 'Container und Images, deren Pakete nicht gelesen werden konnten',
    release: 'NAS mit einer Version, zu der ihr Hersteller nichts sagt',
    quiet: 'NAS und Firewalls mit einer Versionsreihe, die ihr Hersteller nicht mehr nennt',
    noApps: 'Die Apps auf diesen NAS',
    docker: 'Docker in diesen, weil keiner seiner Container gelesen werden konnte',
    firewallPackages:
      'Firewalls, von denen nur die Version bekannt ist: nicht ihre Pakete und nicht das FreeBSD darunter',
    base: 'Das FreeBSD unter pfSense, denn dafür gibt es keine Liste',
    unifi:
      'Die Anwendungen auf diesen UniFi-Geräten, etwa Network und Protect, ausser du hast sie auch eingetragen',
    noList: 'Das meiste von IPFire, denn es veröffentlicht keine Liste seiner Lücken',
    byHand: 'Geräte, um die du dich selbst kümmerst, weil StrataProx nicht hineinsieht',
    devices: 'Geräte aus deiner Planung, die hier nicht verbunden sind',
    devicesText:
      'Den Backup-Server, Linux-Maschinen und NAS verbindest du unter Betrieb → Verbindungen. Dort trägst du auch Switches, USVs und Ähnliches ein: StrataProx sieht nicht hinein, aber es erinnert und warnt dich.',
    appsOther: (n) =>
      `${n} Container auf den anderen Maschinen, die weder Docker noch Podman von root ${n === 1 ? 'kennt' : 'kennen'}, etwa von Kubernetes oder einem anderen Benutzer`,
    elsewhere: 'Einzelne Pakete von anderswo in diesen',
    unread: 'Server, die nicht gelesen werden konnten',
    late: 'Ausgelassen, weil das Lesen zu lange dauerte',
    cut: 'Nur teilweise gelesen: Die Liste der Pakete ist nicht vollständig',
    noAdvisories: 'Pakete von Proxmox: Seine Hinweise konnten noch nie geholt werden',
    off: 'Beim Lesen ausgeschaltet',
    appsLeft: (n) => `${n} weitere Container von Docker: Auf jedem Server werden nur 300 gelesen`,
    always: 'Grundsätzlich',
    alwaysText:
      'Programme, die nicht als Paket installiert wurden, Webanwendungen, Firmware von Geräten und Fehler in der Konfiguration. Neue Lücken stehen in keiner Liste, bis sie jemand meldet.',
  },
};

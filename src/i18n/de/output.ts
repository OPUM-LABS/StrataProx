// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { output as en } from '../en/output.ts';
import type { Translation } from '../types.ts';

export const output: Translation<typeof en> = {
  check: {
    title: 'Mit der Planung vergleichen',
    intro:
      'Wenn der Aufbau fertig ist, lies die Server erneut. Sie pingen dabei jede geplante Adresse mit ihrer MTU an, und nichts wird geändert. Du siehst, was dem Plan entspricht, und die belegten Schritte werden abgehakt.',
    introApp:
      'StrataProx liest jeden Server neu, pingt jede geplante Adresse mit ihrer MTU an und vergleicht mit der Planung. Es ändert nichts und hakt die Schritte ab, die das belegt.',
    fits: 'Alles, was StrataProx vergleichen kann, entspricht der Planung',
    fitsSoFar: (n): string =>
      n === 0
        ? 'Beim letzten Lesen wich nichts ab'
        : n === 1
          ? 'Bisher weicht nichts ab, 1 Punkt ist offen'
          : `Bisher weicht nichts ab, ${n} Punkte sind offen`,
    differs: (n) =>
      n === 1 ? '1 Punkt weicht von der Planung ab' : `${n} Punkte weichen von der Planung ab`,
    unread: (hosts) => `Noch nicht gelesen: ${hosts}`,
    asOf: (when) => `Stand ${when}.`,
    old: 'Das ist mehr als einen Tag her: Lies die Server neu.',
    groups: {
      differs: (n) => `Weicht ab (${n})`,
      unknown: (n) => `Nicht bekannt (${n})`,
      fits: (n) => `Passt (${n})`,
    },
    howFix:
      'Stimmt der Server nicht, korrigiere ihn dort und lies ihn erneut. Stimmt die Planung nicht, ändere die Einstellung.',
    howTake:
      'Entscheide, welche Seite recht hat. Ist es der Server, übernimm seinen Wert in die Planung oder ändere die Einstellung. Ist es die Planung, korrigiere den Server und lies ihn erneut.',
    toPage: 'Den Vergleich öffnen',
    toSetting: 'Zur Einstellung',
    take: 'In die Planung übernehmen',
    notCompared: (parts) => `Das vergleicht StrataProx nicht: ${parts}. Sieh hier selbst nach.`,
    notComparedParts: {
      bondMode: 'wie die Bonds die Last verteilen',
      mesh: 'die Routen des Mesh',
      ha: 'die HA-Regeln',
      sdn: 'die SDN-Zonen',
      firewall: 'die Firewall-Regeln',
      backupJob: 'die Backup-Jobs',
      guests: 'die VMs und Container, deren Seiten selbst sagen, wo sie abweichen',
    },
    readAgain: 'Server neu lesen',
    reading: 'Server werden gelesen …',
    locked:
      'Der Schlüssel der Bereitstellung ist gesperrt, StrataProx kann die Server so nicht lesen.',
    unlock: 'Schlüssel entsperren',
    notConnected: 'Noch ist kein Server verbunden.',
    unreachable: (hosts) => `Liess sich gerade nicht lesen: ${hosts}.`,
    state: { pass: 'bestanden', fail: 'nicht bestanden', unknown: 'nicht geprüft' },
    weights: { stops: 'Zuerst ansehen', fix: 'Richtigstellen', note: 'Einfach anders' },
    toStep: 'Auf dem Server berichtigen',
    stateWas: 'beim letzten Lesen bestanden',
    backupServer: (host) => `${host}: Was der Backup-Server über sich sagt, ist jetzt hier`,
    loaded: (host, node) => (host === node ? `${host} gelesen` : `${host} gelesen als ${node}`),
    replacing: (host) => `${host} wird ersetzt, deshalb wurde nichts von ihm gelesen.`,
    unmatched: (host) => `${host} ist keiner der geplanten Server (nach Hostname oder Nummer).`,
    cluster: 'Cluster',
    readAt: (when) => `gelesen ${when}`,
    failing: (steps) => `Abgehakt, aber nicht mehr wie geplant: ${steps}`,
    tick: (n) => (n === 1 ? '1 bestandenen Schritt abhaken' : `${n} bestandene Schritte abhaken`),
  },
  view: {
    erase: {
      title: 'Nur, falls eine Disk schon benutzt wurde: Das löscht sie.',
      text: 'Vergleiche zuerst Grösse, Modell und Seriennummer. Was auf der Disk ist, ist endgültig weg.',
    },
    mode: {
      label: 'Wie die Server eingerichtet werden',
      hand: 'Von Hand',
      handText: 'Du führst die Skripte selbst auf den Servern aus und hakst die Schritte ab.',
      app: 'Aus der App',
      set: {
        hand: 'Die Server werden von Hand eingerichtet.',
        app: 'Die Server werden aus der App eingerichtet.',
      },
      change: 'Ändern',
      appText:
        'StrataProx verbindet sich mit den Servern und führt die Skripte für dich aus. Jeden Probelauf siehst du zuerst.',
      cluster: 'Der Cluster entsteht aus der App',
      clusterText:
        'Unter „Server einrichten“ richtet StrataProx die Server ein, erstellt den Cluster, lässt die anderen Server beitreten und richtet den Speicher ein.',
      clusterHand: 'Nur die Schritte unten bleiben von Hand.',
      leftOut: 'Der Cluster steht, etwas wurde ausgelassen',
      leftOutText:
        'StrataProx konnte nicht jeden Schritt erledigen, etwa ohne ein Passwort. Die offenen stehen unten: Erledige sie von Hand, oder führ das Skript unter „Server einrichten“ nochmals aus.',
      waitingTitle: (hosts) => `Zuerst die Server: ${hosts}`,
      waitingText:
        'Das Cluster-Skript braucht jeden Server mit angewendetem Einrichtungsskript. Dann öffnet es sich unten.',
      waiting: (hosts) => `Öffnet sich, sobald unter „Pro Server“ abgehakt: ${hosts}.`,
      toServer: (host) => `Zu ${host}`,
      areReady: 'Sie sind bereit, abhaken',
      formed: 'Der Cluster und sein Speicher sind eingerichtet',
      formedAll: 'Was StrataProx erledigt hat, ist unten abgehakt. Von Hand ist nichts mehr übrig.',
      formedText:
        'Was StrataProx erledigt hat, ist unten abgehakt. Nur die Schritte von Hand sind noch übrig.',
      byHand: 'Checkliste pro Server',
      byHandText:
        'Nicht Teil der Schritte oben: was StrataProx dir nicht abnehmen kann, zum Abhaken von Hand, und was der Vergleich mit der Planung abhakt.',
      toServers: 'Zu den Servern',
      stage: {
        title: 'Server einrichten',
        intro: 'Jeden Server, danach den Cluster und seinen Speicher, einen nach dem anderen.',
      },
    },
    guide: {
      title: 'Wo der Plan steht',
      now: (what) => `Jetzt: ${what}`,
      open: 'noch etwas offen',
      orderFirst: 'Bestell die Teile',
      stillOpen: 'Noch offen von vorher:',
      inStage: (stage) => `In der Stufe „${stage}“. Hake es ab, wenn es erledigt ist.`,
      answerIn: (stage) => `In der Stufe „${stage}“. Die Schritte danach folgen aus der Antwort.`,
      testText: 'Ein Test nach dem anderen; halte dort fest, was herauskam.',
      testAgain: 'Er wurde letztes Mal nicht bestanden. Behebe die Ursache und teste nochmals.',
      leftOut:
        'Das Skript hat das ausgelassen. Erledige es von Hand und hake es ab, oder führ das Skript unter „Server einrichten“ nochmals aus.',
      deployStart:
        'StrataProx installiert Proxmox VE, richtet die Server ein und bildet den Cluster. Es beginnt mit einer Passphrase.',
      deployGoesOn: 'Sie läuft. Auf der Seite steht, was als Nächstes kommt.',
      failing: (n) => (n === 1 ? '1 Schritt nochmals ansehen' : `${n} Schritte nochmals ansehen`),
      failingText: 'Das letzte Lesen zeigt, dass etwas Abgehaktes nicht mehr dem Plan entspricht.',
      checkText: 'Lies die Server; was dem Plan entspricht, wird abgehakt.',
      done: 'Alles ist erledigt',
      doneText:
        'Jeder Schritt des Plans ist abgehakt. Die Liste für die Übergabe steht unter „Export & Übergabe“.',
      due: (n) => (n === 1 ? '1 Aufgabe ist fällig' : `${n} Aufgaben sind fällig`),
      dueText: 'Erledige sie und halte sie auf der Seite „Betrieb“ fest.',
      routineText:
        'Eine Routine: einmal erledigen, dann festhalten. StrataProx zeigt danach, wann sie wieder fällig ist.',
    },
    groups: {
      hardware: 'Hardware',
      network: 'Netzwerk',
      install: 'Installation',
      first: 'Beantworte die Frage oben, dann folgen die Schritte hier.',
      inApp: 'StrataProx führt dich unter „Server einrichten“ durch die Installation.',
    },
    servers: {
      title: 'Deine Server',
      parts: {
        install: 'Proxmox VE',
        script: 'Einrichtungsskript',
        hand: 'Von Hand',
        check: 'Geprüft',
      },
      next: (host) => `Weiter mit ${host}`,
    },
    tests: {
      title: 'Tests',
      text: 'Einer nach dem anderen, jeder erst, wenn alles wieder normal läuft. Was du festhältst, steht auch im Übergabeprotokoll.',
      count: (passed, total) => `${passed} von ${total} bestanden`,
      failed: (n) => (n === 1 ? '1 nicht bestanden' : `${n} nicht bestanden`),
      action: 'Was du tust',
      expect: 'Was zu erwarten ist',
      watch: 'Was du beobachtest',
      recover: 'Danach',
      note: 'Notiz',
      noteHint: 'Freiwillig, zum Beispiel wie lange es dauerte.',
      pass: 'Bestanden',
      skip: 'Nicht gemacht',
      who: 'Gemacht von',
      skipWhy:
        'Einen Test, den hier niemand machen kann: Schreib oben den Grund, dann „Nicht gemacht“.',
      neverOff: (host, days) =>
        `Beim letzten Lesen lief ${host} seit ${days} Tagen: Für diesen Test war er nicht aus. Lösch das Ergebnis, oder mach den Test.`,
      whichRestore:
        'Hier ist keine Wiederherstellung festgehalten. Hast du etwas von Hand wiederhergestellt, schreib in die Notiz, was es war und dass es geklappt hat. Sonst teste es zuerst: Betrieb → Backup & Verlust → „Wiederherstellung testen“.',
      notKept: 'Die Notiz wird behalten, sobald du eines davon wählst.',
      skippedOn: (date) => `Nicht gemacht, notiert am ${date}`,
      fail: 'Nicht bestanden',
      passedOn: (date) => `Bestanden am ${date}`,
      failedOn: (date) => `Nicht bestanden am ${date}`,
      ticked: 'Bestanden',
      again: 'Behebe die Ursache, dann teste nochmals und halte das neue Ergebnis fest.',
      clear: 'Ergebnis löschen',
      notYet:
        'Zuerst muss der Cluster gebaut sein. Dann belegst du hier, dass er Ausfälle übersteht.',
    },
    routines: {
      once: 'Einmalig',
      title: 'Aufgaben',
      text: 'Was immer wiederkehrt, und was du hinzufügst. StrataProx erinnert dich nur hier, nimm die Termine darum auch in deinen Kalender.',
      textService:
        'Was immer wiederkehrt, und was du hinzufügst. Zeigen die Server beim Lesen, dass etwas erledigt ist, wird es abgehakt. StrataProx erinnert dich hier und, wenn du es in den Einstellungen einrichtest, per E-Mail; die Termine passen auch in deinen Kalender.',
      last: (day) => `zuletzt am ${day}`,
      never: 'noch kein Datum',
      due: (day) => `wieder fällig am ${day}`,
      today: 'heute fällig',
      overdue: (day) => `war fällig am ${day}`,
      doneToday: 'Heute erledigt',
      isDone: 'Erledigt',
      clear: 'Letzten Eintrag löschen',
      open: 'Zu den Aufgaben',
    },
    byApp: {
      done: {
        title: 'Von StrataProx erledigt',
        text: 'Was seine Skripte getan haben, von selbst abgehakt.',
      },
      left: {
        title: (n) =>
          n === 1
            ? '1 Schritt haben die Skripte ausgelassen'
            : `${n} Schritte haben die Skripte ausgelassen`,
        text: 'Zum Beispiel, weil eine Frage leer blieb. Führ das Skript nochmals aus und beantworte sie, oder erledige den Schritt von Hand und hake ihn ab.',
        ended:
          'Die Bereitstellung ist beendet. Ist inzwischen da, was sie brauchen, etwa der Backup-Server? Dann beginn unter „Server einrichten“ noch einmal, und StrataProx macht sie. Oder mach sie von Hand, wie sie hier stehen, und hake sie ab.',
        again: 'Skript unter „Server einrichten“ nochmals ausführen',
      },
      todo: {
        title: 'Was StrataProx tun wird',
        text: 'Hier ist nichts zu tun: Seine Skripte erledigen das unter „Server einrichten“, und jeder Schritt wird von selbst abgehakt.',
      },
    },
    alreadyDone: {
      title: 'Hier nicht aufgeführt, weil erledigt',
      installed: (hosts) => `Proxmox VE installieren: erledigt auf ${hosts}.`,
      repos: (hosts) => `Paketquelle einrichten: erledigt auf ${hosts}.`,
      cluster: (hosts) => `Cluster erstellen und beitreten: erledigt auf ${hosts}.`,
      disks: (hosts) =>
        `HBA-Modus der Festplatten-Controller: Jede Disk zeigt sich einzeln auf ${hosts}.`,
      cpu: (hosts) => `CPU-Virtualisierung im BIOS: eingeschaltet auf ${hosts}.`,
    },
    ended: {
      title: (cluster, day) => `Der Cluster „${cluster}“ wurde${day && ` am ${day}`} eingerichtet`,
      alone: (day) => `Der Server wurde${day && ` am ${day}`} eingerichtet`,
      left: 'Die Bereitstellung ist beendet. Es bleiben die Tests und die Übergabe.',
      over: 'Die Bereitstellung ist beendet und übergeben. Diese Seiten zeigen, wie es gemacht wurde; zu tun gibt es hier nichts mehr.',
      intro: 'Wie der Cluster eingerichtet wurde.',
      toOperation: 'Zum Betrieb',
      toChange: 'Änderung planen',
      record: 'Teil der beendeten Bereitstellung',
      recordText:
        'Diese Schritte bleiben als Nachweis, wie der Cluster eingerichtet wurde. Um ihn zu ändern, plane eine Änderung: Sie hat ihre eigenen Schritte.',
      again: 'Noch einmal von vorn einrichten',
      againText:
        'Nur für einen Cluster, der weggeworfen und neu gebaut wird. Die Planung ist dann wieder ein Plan und lässt sich frei bearbeiten. Auf den Servern passiert nichts.',
      againBlocked: (change) =>
        `Die Änderung „${change}“ ist offen. Schliess sie zuerst ab oder brich sie ab: Sie ist für den Cluster, wie er läuft.`,
    },
    eyebrow: 'Bereitstellungsplan',
    verifyNoBackup: 'Nachweisen, dass Ausfälle überstanden werden.',
    unfinished: {
      title: (n) =>
        n === 1
          ? 'Die Planung ist nicht fertig: 1 Punkt ist offen'
          : `Die Planung ist nicht fertig: ${n} Punkte sind offen`,
      text: 'Schliess sie ab, bevor du etwas installierst. Was du jetzt einrichtest, müsste später auf den Servern geändert werden, und manches lässt sich nicht mehr ändern.',
      late: (n) =>
        n === 1 ? '1 Punkt in der Planung ist offen' : `${n} Punkte in der Planung sind offen`,
      lateText:
        'Teile des Plans sind schon eingerichtet. Was du jetzt in der Planung änderst, muss vielleicht auch auf den Servern geändert werden.',
      more: (n) => (n === 1 ? 'und 1 weiterer' : `und ${n} weitere`),
      go: 'Weiter mit der Planung',
    },
    lookAhead: {
      over: 'Von der Planung zum Schritt im Bereitstellungsplan',
      title: 'Du schaust voraus',
      text: 'Das ist vorerst nur zum Lesen. An der Reihe ist es, sobald die Planung fertig ist.',
      back: (step) => `Zurück zu ${step}`,
    },
    runningTitle: (name) => `Diese Schritte nicht auf dem laufenden Cluster „${name}“ ausführen`,
    runningText:
      'Dieses Projekt wurde von Servern in Betrieb importiert. Die Schritte und Skripte hier richten neue Server ein: Auf deinen würden sie das Netzwerk überschreiben oder den Cluster neu bilden. Nutze sie zum Nachlesen oder für einen zweiten, gleich gebauten Cluster. Um den laufenden zu ändern, plane eine Änderung.',
    runningChange: 'Änderung planen',
    runningSecond: 'Den Plan für einen zweiten Cluster nutzen',
    orderNot:
      'Noch nicht bestellen: Die Prüfung der Planung hat etwas Kritisches, und die Liste ändert sich damit.',
    sections: 'Etappen des Bereitstellungsplans',
    stages: {
      overview: { title: 'Übersicht', intro: 'Was du aufbaust, auf einen Blick.' },
      order: {
        title: 'Was zu bestellen ist',
        intro: 'Was diese Planung braucht, als Liste zum Einkaufen.',
      },
      prepare: { title: 'Vorbereiten', intro: 'Bevor der erste Server installiert wird.' },
      node: {
        title: 'Pro Server',
        intro: 'Auf jedem Server dieselben Schritte, mit den eigenen Dateien des Servers.',
      },
      cluster: {
        title: 'Cluster & Speicher',
        intro: 'Sobald auf allen Servern Proxmox VE läuft.',
      },
      verify: {
        title: 'Prüfen',
        intro:
          'Nachweisen, dass Ausfälle überstanden werden und Backups sich zurückspielen lassen.',
      },
      operate: {
        title: 'Betrieb',
        intro:
          'Sicher im Betrieb halten: zuerst einmalige Schritte, dann Routinen mit ihrem Intervall. Halte bei jeder Routine fest, wann sie erledigt wurde.',
      },
      export: {
        title: 'Export & Übergabe',
        intro: 'Den Plan jemandem geben, und die Installation übergeben, sobald sie fertig ist.',
      },
    },
    standaloneIntro: 'Speicher und Backup, sobald auf dem Server Proxmox VE läuft.',
    standaloneTitle: 'Speicher & Backup',
    overviewRail: 'Diagramm, Kennzahlen',
    notBought: {
      title: 'Laut Planung sind die Server noch nicht gekauft',
      text: 'Lies hier, was kommt. Gemacht wird es, wenn die Server da sind; sag es dann in der Planung.',
    },
    orderRail: 'Teile, Kabel, Lizenzen',
    exportRail: 'Dateien, Link, Übergabe',
    progress: (done, total) => `${done} von ${total} erledigt`,
    totalProgress: (done, total) => `${done} von ${total} Schritten erledigt`,
    disks: {
      title: 'Zuerst die Server lesen, dann das Cluster-Skript herunterladen',
      text: (hosts) =>
        `Das Skript verwendet nur Disks, von denen es weiss, dass sie leer sind. Noch nicht gelesen: ${hosts}. Das Sammelskript auf einem Server ausführen und seine Datei hier laden.`,
      known: 'Die Disks aller Server sind bekannt',
      again:
        'Die Server neu lesen, wenn sich ihre Disks ändern, und das Skript dann neu herunterladen.',
    },
    server: 'Server',
    next: (stage) => `Weiter: ${stage}`,
    firewallSince:
      'Dieser Schritt schreibt die Regeln ausgeschaltet. Seither wurde die Firewall eingeschaltet: Sie ist an.',
    doneLabel: (step) => `Erledigt: ${step}`,
    turn: { now: 'Jetzt', later: 'Später' },
    filedLater: 'Später: abgehakt mit der Übergabe, sobald das Protokoll unterschrieben ist',
    notYet: 'Nach den Schritten davor',
    blanks: {
      more: (n, planned) =>
        `${n} Disks, und ${planned === 1 ? 'es fehlt noch 1' : `es fehlen noch ${planned}`}: Die anderen sind schon in Ceph, gehören zu einem anderen oder enthalten etwas anderes. Schau zuerst die Liste auf dem Server an und lass diese weg. Bis dahin werden die Befehle nicht ausgefüllt.`,
      fewer: (n, planned) =>
        `${n} von ${planned} fehlenden Disks: Solange die anderen fehlen, bleibt Ceph kleiner als geplant.`,
      unclear: (example) =>
        `Trag die kurzen Namen ein, etwa ${example}, oder die aus /dev/disk/by-id, die mit der Seriennummer enden: Bei jedem anderen Namen kann hier niemand sagen, ob es eine der Disks ist, die du behalten musst.`,
      title: 'Ausfüllen, dann sind die Befehle unten vollständig',
      sameDisk:
        'Die alte und die neue Disk haben denselben Namen: Schau sie noch einmal nach, sonst ersetzt der Pool die Disk durch sich selbst.',
      names: {
        'CEPH-DISK':
          'Die Disks, die schon in Ceph waren, wie „ceph-volume lvm list“ sie nennt, mit einem Leerschlag dazwischen, etwa nvmeXn1 nvmeYn1. Nie eine der Disks, die du behältst',
        'OLD-DISK': 'Die Disk, die herauskommt, wie zpool status sie nennt',
        'NEW-DISK':
          'Die neue Disk, ihr Name in /dev/disk/by-id. Steckt sie, füllt das nächste Lesen der Server das aus',
        'HEALTHY-DISK': 'Die andere Disk, die noch läuft, ihr Name in /dev/disk/by-id',
        'POOL-ID': 'Die Nummer des alten Pools rpool, wie zpool import sie nennt',
        'OLD-PARTITION': 'Die Partition der Disk, die ersetzt wird, wie zpool status sie nennt',
        ID: 'Die Nummer der Ceph-Disk (OSD)',
        POOL: 'Der Pool',
      },
      wrong: 'Nur ein Name: Buchstaben, Ziffern und . : - _ /',
      listed: (disks) => `Die aus der Liste: ${disks}`,
      keep: (disk) =>
        `Nicht diese, sie wird nicht gelöscht: ${disk}. Beim letzten Lesen trug sie das System oder Daten, die bleiben. Heissen die Disks seit der Installation anders, gib den Namen aus /dev/disk/by-id an.`,
    },
    nothingToDo: 'In dieser Etappe ist für dein Design nichts zu tun.',
    lines: (n) => `${n} ${n === 1 ? 'Zeile' : 'Zeilen'}`,
    show: 'Anzeigen',
    hide: 'Ausblenden',
    commands: 'Befehle',
    noScript:
      'Führ das Zeile für Zeile aus, jeweils auf dem Server, der darüber steht. Das ist kein Skript: Lies, was eine Zeile sagt, bevor du mit der nächsten weitermachst.',
    every: {
      day: 'täglich',
      week: 'wöchentlich',
      twoWeeks: 'alle zwei Wochen',
      month: 'monatlich',
      quarter: 'vierteljährlich',
      halfYear: 'halbjährlich',
      year: 'jährlich',
    },
    script: {
      title: (host) => `Einrichtungsskript auf ${host} ausführen`,
      text: 'Ein Skript erledigt alles, was hier steht. Ohne Optionen zeigt es nur, was sich ändern würde. Mit `--apply` sichert es jede ersetzte Datei und fragt, bevor es Updates installiert, das Netzwerk neu lädt oder neu startet. Führ es nach einem Neustart erneut aus: Es macht mit dem Rest weiter.',
      copy: '# auf den Server kopieren',
      dryRun: '# auf dem Server: anzeigen, was sich ändern würde',
      apply: '# Änderungen vornehmen',
      clusterTitle: (host) => `Cluster-Skript auf ${host} ausführen`,
      clusterText:
        'Ein Skript erledigt alles, was hier steht, für alle Server, sobald jeder sein Einrichtungsskript angewendet hat. Es fragt nach dem, was der Plan nicht weiss, etwa Passwörtern; eine leere Antwort lässt den Teil für später. Es fragt, bevor es eine Disk verwendet, und löscht nie eine mit Daten. Du kannst es beliebig oft ausführen: Es macht mit dem Rest weiter.',
      singleTitle: (host) => `Speicher- und Sicherheits-Skript auf ${host} ausführen`,
      singleText:
        'Ein Skript erledigt alles, was hier steht, sobald das Einrichtungsskript angewendet ist. Es fragt nach dem, was der Plan nicht weiss, etwa Passwörtern; eine leere Antwort lässt den Teil für später. Es fragt, bevor es eine Disk verwendet, und löscht nie eine mit Daten.',
      pbsTitle: 'Skript auf dem Backup-Server ausführen',
      pbsText:
        'Ein Skript für den Proxmox Backup Server: Paketquellen, Updates, der Datastore, reiner Schreibzugriff für den Cluster und die Jobs hier. Bewahre das Token-Secret und den Fingerabdruck (Fingerprint) auf, die es zeigt: Das Cluster-Skript fragt danach.',
      offsite: '# danach auf dem externen Backup-Server',
      does: 'Was es erledigt',
      tickAll: (n) =>
        n === 1
          ? 'Das Skript ist gelaufen: diesen Schritt abhaken'
          : `Das Skript ist gelaufen: diese ${n} Schritte abhaken`,
      allTicked: 'Alle diese Schritte sind abgehakt.',
      byHand: 'Von Hand erledigen',
    },
    hand: {
      title: 'Von Hand',
      text: 'Was dir kein Skript abnehmen kann.',
    },
    checked: {
      title: 'Wird für dich geprüft',
      text: 'Von Hand ist nichts zu tun: StrataProx liest dies von den Servern und hakt es ab.',
      byHand: 'Von Hand prüfen',
    },
    byRound:
      'Leert ihn, schaltet ihn aus und holt alles zurück, mit Knöpfen. Von Hand geht es mit den Befehlen unten.',
    byRoundGo: 'Ihn für die Wartung herausnehmen',
    withoutBackup: {
      failed: (names) =>
        `${names}: Das letzte Backup schlug fehl, es gibt nur ein älteres. Sichere sie, sobald sie auf einem anderen Server laufen.`,
      gone: (names) =>
        `${names}: kein Backup, und nicht erreichbar, solange der Server aus ist. Die alten Disks sind die einzige Kopie: Heb sie auf.`,
      later: (names) =>
        `${names}: noch kein Backup, aber ihre Disks liegen auf einem Speicher, den die anderen Server erreichen. Sichere sie, sobald sie dort wieder laufen.`,
      who: (names) =>
        `Beim letzten Lesen hatten diese kein Backup, sind in keinem Job, oder ihr letztes Backup schlug fehl: ${names}. Sichere sie, bevor du beginnst; was verloren gehen darf, braucht keines.`,
      go: 'Sie sichern',
    },
    embeds: {
      'network-matrix': 'Port- und VLAN-Plan',
      'qdevice-guide': 'QDevice-Anleitung',
      'guest-backups': 'Ohne Backup',
    },
  },
  install: {
    title: 'Proxmox VE installieren',
    question: 'Wie installierst du?',
    method: {
      auto: {
        label: 'Vorbereitetes ISO pro Server',
        description:
          'Jeder Server installiert sich ohne Rückfragen. Braucht einen Debian-Rechner oder WSL unter Windows, um die ISOs zu bauen.',
      },
      manual: {
        label: 'Original-ISO',
        description:
          'Das ISO von Proxmox, und du tippst die Werte aus der Tabelle ein. Geht von jedem Computer aus.',
      },
    },
    service: {
      open: 'Unter „Server einrichten“ bauen',
    },
    tableCaption: 'Installer-Werte pro Server',
    colServer: 'Server',
    colAddress: 'Management-Adresse',
    colGateway: 'Gateway',
    colDns: 'DNS',
    colBoot: 'Boot-Disks',
    tableNote:
      'Namen und Adressen stammen aus Netzwerk, Boot-Disks aus Speicher. In der Planung ändern.',
    regionNote:
      'Tastatur, Land und Zeitzone eines neuen Projekts schlägt die App anhand dieses Browsers vor. Die Tastatur ist aus Land und Sprache geschätzt: bitte prüfen.',
    fromBrowser: (values) => `Von diesem Browser übernehmen: ${values}`,
    keyboard: 'Tastaturlayout',
    country: 'Land',
    countryHint: 'Ein anderes Land setzt auch seine Zeitzone.',
    timezone: 'Zeitzone',
    timezoneHint: 'Die Zeitzonen des Landes stehen zuoberst.',
    otherZones: 'Andere Länder',
    regionUnknown:
      'Der Installer von Proxmox VE kennt diesen Wert nicht und würde anhalten. Bitte wähl einen aus der Liste.',
    mailto: 'Mail für root',
    mailtoHint: (fallback) => `Leer = ${fallback}.`,
    toolDocs: 'Automatische Installation',
    mediaDocs: 'USB-Stick schreiben',
  },
  summary: {
    checklist: 'Fortschritt',
    stepsOpen: (n) => (n === 1 ? '1 ist offen' : `${n} sind offen`),
    stepsDone: (done, total) => `${done} von ${total} Schritten erledigt`,
    topology: 'Topologie',
    openIssues: (n) => `Offene Befunde (${n})`,
    noOpenIssues: 'Keine offenen kritischen Probleme oder Warnungen.',
    acceptedRisks: (n) => `Akzeptierte Risiken (${n}) — dieses Design weicht von Best Practices ab`,
    acceptedAt: (date) => `Akzeptiert am ${date}`,
    checksPassed: (passed, total, info) =>
      `${passed} von ${total} Best-Practice-Prüfungen bestanden · ${info} ${info === 1 ? 'Empfehlung' : 'Empfehlungen'} in der Prüfung.`,
  },
  network: {
    trafficTitle: 'Verkehrs- und VLAN-Zuordnung',
    trafficDescription:
      'Welches Interface welchen Verkehr trägt, nach Server, wo sie sich unterscheiden; Adressen werden pro Server hochgezählt.',
    colTraffic: 'Verkehr',
    colInterface: 'Interface',
    colCarrier: 'Physischer Träger',
    colVlan: 'VLAN',
    colSubnet: 'Subnetz',
    colAddresses: 'Serveradressen',
    colMtu: 'MTU',
    fullMesh: (ports) => `Full Mesh: ${ports}`,
    untagged: 'ungetaggt',
    perGuestNic: 'pro Gast-NIC',
    sharesAddress: (role) => `teilt Adresse mit ${role}`,
    addressesTitle: 'IP-Adressen',
    addressesDescription:
      'Alle Adressen des Plans. Als CSV im Schritt „IPs reservieren“, zum Übernehmen in dein IPAM.',
    colAddress: 'IP-Adresse',
    colDevice: 'Gerät',
    colPort: 'Port',
    colNetwork: 'Netz',
    suggested: 'Vorschlag',
    portsTitle: 'Physische Ports (pro Server)',
    colNic: 'NIC',
    colSpeed: 'Geschwindigkeit',
    colMemberOf: 'Mitglied von',
    colPurpose: 'Zweck',
    meshLink: 'Direkte Verbindung zwischen Servern (siehe Verkabelung)',
    purpose: {
      frontend: 'VM-Bridge',
      storage: 'Speicher / Migration',
      cephCluster: 'Ceph-Cluster-Netzwerk',
      management: 'Management',
      corosync: 'Corosync (dediziert)',
      bridge: 'Weitere Bridge',
      server: 'Netz der Server',
      unused: 'Nicht verwendet',
    },
    cablingTitle: (mode) => `Mesh-Verkabelung — ${mode}`,
    cablingDescription:
      'Verbinde diese Ports direkt mit den Kabeln der Bestellliste; kein Switch dazwischen.',
    colCable: 'Kabel',
    colFrom: 'Von',
    colTo: 'Nach',
    notesTitle: 'Hinweise zu diesem Layout',
  },
  checklist: {
    progress: 'Fortschritt der Bereitstellung',
    progressText: (done, total, percent) => `${done} / ${total} Schritte · ${percent} %`,
    progressLabel: 'Fortschritt der Checkliste',
    confirmReset:
      'Alle Schritte zurücksetzen und die Testergebnisse und Daten der Routinen löschen?',
    reset: 'Fortschritt zurücksetzen',
  },
  qdevice: {
    tone: {
      required: 'Erforderlich für deinen 2-Server-Cluster',
      recommended: 'Empfohlen bei gerader Serverzahl',
      discouraged: 'Nicht empfohlen bei ungerader Serverzahl',
      'not-applicable': 'Nicht anwendbar auf einen Einzelserver',
    },
    votes: (nodes, total, quorum) =>
      `${nodes} Server + QDevice = ${total} Stimmen · Quorum ${quorum} · Witness `,
    docs: 'Proxmox-Dokumentation',
    changeSettings: 'QDevice-Einstellungen ändern',
    on: 'auf',
  },
  order: {
    count: (n) =>
      n === 0
        ? 'Die Planung braucht nichts, was zu bestellen ist.'
        : n === 1
          ? '1 Zeile zu bestellen.'
          : `${n} Zeilen zu bestellen.`,
    running: 'Dieser Cluster läuft, darum gelten seine Teile als schon vorhanden.',
    runningChange: 'Was eine Änderung braucht, steht hier, sobald eine offen ist.',
    repair: {
      disk: 'Eine Disk derselben Art, mindestens so gross wie die ausgefallene.',
      server:
        'Ein Server wie der ausgefallene, falls er sich nicht reparieren lässt. Seine Teile stehen unten bei „Schon vorhanden oder nicht nötig“.',
    },
    likeFor: (model, size) => `Neue Disk der gleichen Grösse: ${size}, etwa ${model}`,
    like: (model, size, disk) => `wie ${disk}: ${model}, ${size}`,
    show: 'Liste zeigen',
    fileName: 'anfrage',
    fileNameAgreed: 'bestellung',
    fileNamePrices: 'preise',
    fileNameRest: 'rest',
    open: (n) => (n === 1 ? '1 Sache ist noch offen' : `${n} Dinge sind noch offen`),
    openText: 'Zu entscheiden oder nachzufragen, bevor jemand bestellt.',
    decide: 'Entscheiden',
    inEach: (each) => `${each} in jedem Server`,
    model: 'Modell (freiwillig)',
    modelAria: (item) => `Modell für: ${item}`,
    wholeServer:
      'Kaufst du die Server komplett? Dann reicht ein Preis bei „Proxmox-VE-Server“, und ihre Teile bleiben leer.',
    enterPrices: 'Preise eintragen',
    price: 'Preis pro Stück',
    pricePerYear: 'Pro Jahr und Stück',
    priceAria: (item) => `Stückpreis: ${item}`,
    cost: {
      title: 'Was es kostet',
      text: 'Die Preise, die du oben einträgst, für dich und die Zusammenfassung auf einer Seite. Sie stehen nicht auf dem Bestelldokument, im Paket für das neue Team oder in einem geteilten Link; die Projektdatei und das ZIP mit allen Dateien enthalten sie. StrataProx rechnet keine Mehrwertsteuer dazu: Trag alle ohne ein, oder alle mit.',
      vat: 'MwSt.',
      vatIs: { open: 'Nicht gesagt', without: 'Ohne MwSt.', with: 'Mit MwSt.' },
      currency: 'Währung',
      once: 'Einmalig',
      notNeeded: 'Bestellt und nicht mehr nötig',
      perYear: 'Pro Jahr',
      listWithout: (sum) => `dazu ${sum} pro Jahr für die Subscriptions, Listenpreis ohne MwSt.`,
      netIn: 'Die Subscriptions stehen mit dem Listenpreis darin, ohne MwSt.',
      double: 'Die Server sind vielleicht doppelt gezählt',
      doubleText:
        'Die Server haben einen Preis und einige ihrer Teile auch. Ist es der Preis des ganzen Servers, lass die Preise seiner Teile leer.',
      listPrice: (sum) => `dazu ${sum} pro Jahr für die Subscriptions, Listenpreis in Euro`,
      none: 'Noch kein Preis eingetragen.',
      missing: (n, all, names) =>
        `${n} von ${all} Zeilen haben noch keinen Preis${names ? `: ${names}` : ''}.`,
      page: 'Zur Zusammenfassung auf einer Seite',
    },
    filesAbove:
      'Die Dateien für Excel und Word stehen oben bei der Liste der Änderung; was du hier einträgst, kommt hinein.',
    arrivals: {
      title: 'Was angekommen ist',
      state: (all, came) =>
        came === 0
          ? 'Noch nichts davon. Trag ein, was kommt, auch wenn es nur ein Teil ist.'
          : came >= all
            ? 'Alles ist da.'
            : `${came} von ${all} Stück sind da.`,
      came: 'Angekommen',
      cost: 'Bezahlt pro Stück',
      all: 'alles da',
      missing: (n) => `${n} fehlen noch`,
      agreed: (price) => `vereinbart: ${price}`,
      allCame: 'Alles ist angekommen',
      agreedSum: 'Wie vereinbart',
      sum: 'Mit dem, was bezahlt wurde',
      still: 'Kommt noch',
      noPrice: (n) => (n === 1 ? '1 Zeile hat keinen Preis.' : `${n} Zeilen haben keinen Preis.`),
    },
    asOthers: 'Gleich wie die anderen',
    asPlanned: 'Wie geplant',
    aside: {
      sentFor: (name) => `Bestellt für die Änderung „${name}“ und noch unterwegs:`,
      cost: (sum) => `Zusammen ${sum}, nach den eingetragenen Preisen.`,
      title: 'Neben der Planung',
      disks:
        'Das letzte Lesen fand diese Disks defekt oder fast abgenutzt. Bestell rechtzeitig Ersatz:',
      replace: 'Den Ersatz unter „Änderung“ planen',
      sent: (name, day) =>
        `Bestellt für die Änderung „${name}“, die am ${day} abgebrochen wurde. Die Bestellung ist damit nicht storniert:`,
      settled: 'Angekommen oder storniert',
    },
    nothing: 'Nichts zu bestellen',
    inChange: (name) => `Was „${name}“ braucht`,
    inChangeText: 'Was die Planung mehr hat als der Cluster, der läuft.',
    inChangeNone: (name) => `„${name}“ braucht nichts, das gekauft werden muss.`,
    ofCluster: 'Der Cluster, der läuft',
    isOrdered: 'Bestellt',
    more: (n) =>
      n === 1
        ? 'Seit der Bestellung braucht die Planung von 1 Teil mehr'
        : `Seit der Bestellung braucht die Planung von ${n} Teilen mehr`,
    allOrdered: 'Alles ist bestellt oder schon da',
    less: (n) =>
      n === 1
        ? 'Bestellt, und die Planung braucht es nicht mehr'
        : `Bestellt, und die Planung braucht ${n} davon nicht mehr`,
    moreText:
      'Eine andere Grösse, Klasse oder Stufe zählt als fehlend, denn bestellt wurde etwas anderes. Diese Dateien enthalten nur, was fehlt.',
    runningNone: 'Für den Cluster, wie er läuft, muss nichts gekauft werden.',
    allThere: 'Alles ist schon vorhanden',
    have: 'Haben wir schon',
    serversThere: 'Schon da, mit allem, was drin ist:',
    orderIt: 'Bestellen',
    there: (n) => `Schon vorhanden oder nicht nötig (${n})`,
    thereText: 'Das wird nicht bestellt.',
    cablesText: 'Kabel gleicher Art und Länge sind eine Zeile, egal wofür.',
    serverCables: 'Die Kabel der Server wählen',
    deviceCables: 'Kabel der anderen Geräte',
    deviceCablesText: 'Backup-Server, Speicher, Fernwartung, zwischen den Switches',
    speedAria: (name) => `Geschwindigkeit: ${name}`,
    ownText: 'Was die Planung nicht weiss.',
    add: 'Zeile hinzufügen',
    newItem: 'Neue Zeile',
    reason: 'Wofür (freiwillig)',
    reasonAria: (item) => `Wofür: ${item}`,
    countAria: (item) => `Anzahl: ${item}`,
    removeAria: (item) => `${item} entfernen`,
    added: (item) => `Hinzugefügt: ${item}`,
    exact: 'Genau dieses, nichts Gleichwertiges',
    document: 'Bestelldokument',
    documentRest: 'Nur was in der laufenden Bestellung fehlt; die Dateinamen sagen es.',
    documentSent:
      'Alles davon ist bestellt. Diese Dateien enthalten noch einmal die ganze Liste, für deine eigenen Unterlagen: Schick sie nicht ein zweites Mal.',
    documentText:
      'Für den Einkauf oder einen Lieferanten; zum Lesen braucht es kein StrataProx: keine Servernamen oder IP-Adressen, dafür leere Spalten für Artikelnummer und Preis. Alle Felder sind freiwillig.',
    sharedNote: 'Dieselben wie auf der Seite Dokumentation, wie auch die Sprache.',
    dealer: 'An (Lieferant)',
    words: 'Was die Wörter heissen',
    wordList: [
      [
        'SFP+, SFP28',
        'Schächte in einem Switch oder einer Netzwerkkarte, für 10 und 25 GbE. Hinein geht ein Kabel mit passendem Stecker oder ein Modul.',
      ],
      ['RJ45', 'Der übliche Netzwerkanschluss. Bei 10 GbE heisst er auch 10GBASE-T.'],
      [
        'DAC-Kabel',
        'Ein kurzes Kupferkabel mit zwei festen Steckern, von Schacht zu Schacht. Es braucht keine Module.',
      ],
      [
        'Transceiver',
        'Das Modul, das in einen Schacht kommt, damit ein Glasfaser- oder RJ45-Kabel hineinpasst.',
      ],
      [
        'Stacking, MLAG, MC-LAG',
        'Zwei Switches arbeiten als einer: Ein Server steckt in beiden, nutzt beide Kabel zugleich und läuft weiter, wenn einer ausfällt. Beide müssen das miteinander können.',
      ],
      [
        'HBA',
        'Eine Karte, die Disks oder ein Speichersystem direkt anschliesst, ohne eigenes RAID.',
      ],
      [
        'PDU',
        'Die Steckdosenleiste im Rack. C13 und C19 sind ihre Buchsen für 10 und 16 A, C14 ist der Stecker, der hineinkommt.',
      ],
    ] as [string, string][],
    orders: 'Kunde (wer bestellt)',
    priceWas: (sum) => `${sum} galt für eine andere Grösse: Stimmt der Preis noch?`,
    lineTotal: (sum) => `${sum} zusammen`,
    contact: 'Kontakt',
    contactHint: 'Für Fragen, mit Telefonnummer oder E-Mail.',
    deliverBy: 'Lieferung bis',
    address: 'Lieferadresse',
    note: 'Hinweis',
    excelAgreed: 'Excel als Bestellung, zu diesen Preisen',
    excelPrices: 'Excel mit den Preisen, für die eigene Firma',
    excel: 'Excel herunterladen',
    word: 'Word herunterladen',
    changeNote: 'Kunde, Lieferadresse und Datum trägst du hier ein:',
    suggestions: [
      {
        item: 'Garantie und Support',
        reason: 'für alle Server, am nächsten Arbeitstag',
      },
      { item: 'Ersatz-Disk', reason: 'dieselbe wie in den Servern, als Reserve' },
      { item: 'Installation vor Ort', reason: 'Einbau und Verkabelung' },
    ],
  },
  operation: {
    agreed: {
      text: 'Bei der Übergabe abgemacht. Der Punkt geht hier weg, sobald er dort erledigt ist.',
      title: (n) =>
        n === 1
          ? '1 bei der Übergabe abgemachter Punkt ist fällig'
          : `${n} bei der Übergabe abgemachte Punkte sind fällig`,
      later: 'Bei der Übergabe abgemacht, für später',
      go: 'Zur Übergabe',
    },
    firewallOn: 'Die Firewall ist an, auf jedem Server.',
    firewallOff: (servers) => `Die Firewall ist aus: ${servers}`,
    firewallStopped: (servers) => `Die Firewall ist eingeschaltet, läuft aber nicht: ${servers}`,
    zfsOkBut: (hosts) =>
      `Alle ZFS-Pools der laufenden Server sind online und ohne Fehler. Die von ${hosts} kann niemand lesen, solange er aus ist.`,
    zfsOk: 'Jeder ZFS-Pool ist online und ohne Fehler.',
    guestsAway: (gone, there) =>
      there === 0
        ? `Keiner der ${gone} Gäste wurde auf den Servern gefunden`
        : `${gone} Gäste sind nicht mehr auf den Servern; gefunden wurden ${there}`,
    uncoveredAccepted: (n) =>
      n === 1
        ? '1 Gast ist in keinem Backup-Job: in der Prüfung der Planung akzeptiert.'
        : `${n} Gäste sind in keinem Backup-Job: in der Prüfung der Planung akzeptiert.`,
    zfsSystem: 'Die Systemdisks sind online und ohne Fehler (ZFS).',
    systemPool: (pool) => `${pool} (die Systemdisks)`,
    zfsBad: (host, pools) => `${host}: ZFS-Pool mit fehlender Disk oder Fehlern: ${pools}`,
    proof: {
      'operate.updates':
        'kein Update wartet, kein Neustart steht aus, und jeder Server hat in den letzten Tagen nach Updates gesucht',
      'operate.backup-check':
        'Jeder Gast ist in einem Backup-Job, sein letztes Backup ist keine zwei Tage alt, und jeder Job der letzten sieben Tage endete gut',
      'operate.pbs-check':
        'seine Datastores haben Platz, ein Job prüft die Backups, und alle seine Jobs endeten gut',
      'operate.ceph-health':
        'Ceph ist HEALTH_OK, jedes OSD macht mit, und es hat noch den Platz, sich von einem Ausfall zu erholen',
      'operate.disk-health':
        'Jede SSD meldet sich gesund, ohne Fehler und nicht abgenutzt, und jeder ZFS-Pool ist online ohne Fehler. Disks hinter einem RAID-Controller sagen es nicht, auch keine, die nie gefragt wurde; mit einer davon bleibt die Aufgabe bei dir',
      'operate.capacity': 'Der RAM der laufenden Gäste passt auf die Server ohne den grössten',
    },
    proofText: (what) => `StrataProx erledigt das selbst, wenn das Lesen zeigt: ${what}.`,
    byHandText: 'StrataProx könnte das aus dem Lesen erledigen, aber du machst es von Hand.',
    calendar: 'Kalenderdatei (.ics)',
    calendarName: 'aufgaben',
    calendarHint:
      'Für Outlook, Google und andere Kalender: jede Aufgabe an ihrem Tag, mit Erinnerung um neun. Sie enthält die Titel und wer zuständig ist, nicht die Anleitungen. Lade sie erneut herunter, wenn du eine Aufgabe geändert hast.',
    calendarText: 'Wie es geht, steht in StrataProx, auf der Seite Betrieb.',
    task: {
      undo: 'Rückgängig',
      reallyDone: 'Das letzte Lesen sagt etwas anderes. Trotzdem als in Ordnung eintragen?',
      recorded: (day) => `Eingetragen für ${day}.`,
      undoRead:
        'Ein Lesen der Server hat es eingetragen. Zeigt es das nächste wieder, kommt es zurück; willst du selbst entscheiden, wähl „Aufgabe ändern“.',
      byHand: 'Nur ich erledige sie, nicht das Lesen der Server',
      own: 'eigene Aufgabe',
      once: 'einmal',
      add: 'Aufgabe hinzufügen',
      change: 'Aufgabe ändern',
      how: 'So geht es',
      nothing: 'Es ist keine Anleitung hinterlegt.',
      record: 'Anderer Tag, oder etwas stimmte nicht',
      firstGuest: 'mit der ersten VM oder dem ersten Container',
      noneWaited: (day) => `am ${day} wartete kein Update, laut dem Lesen`,
      lastBy: (day, who) => `zuletzt am ${day} von ${who}`,
      first: (day) => `fällig am ${day}`,
      responsible: (who) => `Zuständig: ${who}`,
      wentWrong: (day) => `Am ${day} stimmte etwas nicht:`,
      day: 'Tag',
      by: 'Erledigt von',
      result: 'Ergebnis',
      results: { ok: 'In Ordnung', problem: 'Etwas stimmte nicht' },
      logNote: 'Notiz',
      whatWrong: 'Was stimmte nicht?',
      repeats: 'Wiederholt sich',
      who: 'Zuständig',
      note: 'Eigene Notiz',
      noteHint: 'Steht bei der Aufgabe und in der Dokumentation.',
      title: 'Was ist zu tun?',
      titlePlaceholder: 'z. B. Das Zertifikat erneuern',
      firstDay: 'Zum ersten Mal am',
      onDay: 'Am',
      needsDay: 'Eine einmalige Aufgabe braucht ihren Tag.',
      text: 'Anleitung',
      commands: 'Befehle',
      commandsHint: 'Zum Kopieren. StrataProx führt sie nie aus.',
      save: 'Speichern',
      cancel: 'Abbrechen',
      delete: 'Löschen',
      deleteConfirm: (task) =>
        `Die Aufgabe „${task}“ löschen? Was dazu festgehalten wurde, bleibt im Protokoll.`,
      reset: 'Zurück zur Vorgabe',
      switchOff: 'Ausschalten',
      switchOn: 'Einschalten',
      offTitle: (n) => `Ausgeschaltet oder vorbei (${n})`,
    },
    log: {
      noUpdates: 'Auf keinem Server wartet ein Update',
      noUpdatesNote:
        'Das Lesen der Server hat es gezeigt. Wer die letzten eingespielt hat, hat niemand notiert.',
      byRead: 'Das Lesen der Server hat es gezeigt.',
      title: 'Protokoll',
      text: 'Was erledigt wurde, von wem und mit welchem Ergebnis. Es kann ein Kapitel der Dokumentation sein.',
      task: 'Aufgabe',
      all: (n) => `Alle ${n} zeigen`,
      less: 'Weniger zeigen',
      delete: (task, day) => `Den Eintrag „${task}“ vom ${day} löschen`,
      forget: (who) => `Den Namen „${who}“ herausnehmen`,
      forgetConfirm: (who) =>
        `„${who}“ aus jedem Eintrag dieser Liste herausnehmen? Was gemacht wurde, bleibt. Ältere Versionen des Projekts haben den Namen noch.`,
      deleteConfirm: (task, day) =>
        `Den Eintrag „${task}“ vom ${day} löschen? Die Aufgabe zählt dann ab dem Eintrag davor.`,
    },
    title: 'Betrieb',
    sections: 'Seiten des Betriebs',
    todayText: 'Wie es dem Cluster geht, was nicht stimmt und was fällig ist.',
    tasksText: 'Was immer wiederkehrt, was einmal zu tun ist und was wann erledigt wurde.',
    now: 'Jetzt zu tun',
    loss: 'Backup & Verlust',
    lossText: 'Ob alles zurückkäme, und der Weg zurück.',
    getBack: 'Etwas zurückholen',
    choose: 'Wählen',
    lastRead: 'Was das letzte Lesen zeigt',
    notKnown: (n) => (n === 1 ? '1 Punkt ist nicht bekannt' : `${n} Punkte sind nicht bekannt`),
    inOrder: (n) => (n === 1 ? '1 Punkt ist in Ordnung' : `${n} Punkte sind in Ordnung`),
    verdict: {
      asOf: (at) => `Stand vom ${at}`,
      says: {
        unknown: (alone) =>
          `Wie es ${alone ? 'dem Server' : 'dem Cluster'} jetzt geht, ist nicht bekannt`,
        stands: (alone) =>
          alone
            ? 'Der Server lässt sich nicht steuern'
            : 'Der Cluster hat keine Mehrheit: Nichts lässt sich starten oder ändern',
        now: (alone) =>
          `Der ${alone ? 'Server' : 'Cluster'} hat einen Fehler, der nicht warten kann`,
        today: (alone) =>
          `Der ${alone ? 'Server' : 'Cluster'} läuft, aber etwas braucht dich heute`,
        week: (alone) => `Der ${alone ? 'Server' : 'Cluster'} läuft. Nichts ist dringend`,
        mostly: (alone) =>
          `Der ${alone ? 'Server' : 'Cluster'} läuft. Was gelesen werden konnte, ist in Ordnung`,
        good: (alone) =>
          `Der ${alone ? 'Server' : 'Cluster'} läuft, und an ihm wurde kein Fehler gefunden`,
      },
      counts: {
        now: (n) => `${n} jetzt anzusehen`,
        today: (n) => `${n} heute anzusehen`,
        week: (n) => `${n} diese Woche anzusehen`,
      },
      due: (n) => (n === 1 ? '1 Aufgabe ist fällig' : `${n} Aufgaben sind fällig`),
      news: (n, since) =>
        since === null
          ? `${n === 0 ? 'nichts' : n} neu seit gestern`
          : `${n === 0 ? 'nichts' : n} neu seit dem ${since}`,
      fresh: 'Neu',
    },
    glance: {
      noBackups: 'ohne Backups, wie akzeptiert',
      unread: (n) =>
        n === 1 ? '1 weiterer noch nicht gelesen' : `${n} weitere noch nicht gelesen`,
      online: (n, all) => `${n} von ${all} Servern online`,
      ready: (open, all) =>
        open === 0
          ? 'bereit für einen Verlust'
          : `Bereit für einen Verlust: ${open} von ${all} Punkten offen`,
      wrong: (n) => (n === 1 ? '1 Sache stimmt nicht' : `${n} Dinge stimmen nicht`),
      levels: {
        good: 'in Ordnung',
        warn: 'etwas zu tun',
        bad: 'dringend',
        unknown: 'nicht bekannt',
      },
      read: (at) => `gelesen am ${at}`,
      neverRead: 'noch nicht gelesen',
      unknown: 'noch nicht bekannt',
      updates: (n, all) =>
        n === 0
          ? 'alle Server sind aktuell'
          : `etwas zu installieren auf ${n} von ${all} ${all === 1 ? 'Server' : 'Servern'}`,
      wereUpToDate: 'beim letzten Lesen aktuell',
      comparing: 'noch nicht verglichen',
      attacked: (n) =>
        n === 1 ? '1 Lücke wird für Angriffe benutzt' : `${n} Lücken werden für Angriffe benutzt`,
      repair: (n) =>
        n === 0
          ? 'nichts zu aktualisieren'
          : n === 1
            ? '1 Paket zu aktualisieren'
            : `${n} Pakete zu aktualisieren`,
      devices: (n) =>
        n === 1 ? 'bei 1 Gerät wieder nachschauen' : `bei ${n} Geräten wieder nachschauen`,
      notLooked: 'niemand sucht nach Lücken',
    },
    against: 'Server und Planung',
    againstText:
      'Ob die Server so eingerichtet sind, wie es die Planung sagt. Darauf baut alles auf, was StrataProx zeigt und plant.',
    result: 'Ergebnis',
    readText:
      'Das Lesen ändert nichts. Die Server pingen sich auch gegenseitig an; das zeigt, ob grosse Pakete durchkommen.',
    readBefore: (change) => `Die Server wurden vor dem Abschluss von „${change}“ gelesen`,
    readBeforeText: 'Darum erscheint, was du geändert hast, als Unterschied. Lies sie zuerst neu.',
    duringChange: (name) => `Eine Änderung ist offen: ${name}`,
    withEdits: 'Die Planung enthält Änderungen, die noch nicht auf den Servern sind',
    asItRuns:
      'Die Server werden darum mit dem Cluster verglichen, wie er läuft, nicht mit der neuen Planung.',
    toChange: 'Zur Änderung',
    export: 'Export & Übergabe',
    waiting: (n) => (n === 1 ? '1 Sache zu tun' : `${n} Dinge zu tun`),
    notBuilt: 'Der Cluster scheint noch nicht gebaut zu sein',
    notBuiltText:
      'Was hier steht, beginnt, sobald er läuft. Bis dahin führt der Bereitstellungsplan Schritt für Schritt.',
    today: 'Heute',
    onceOpen: (n, titles) =>
      `${n === 1 ? '1 einmalige Aufgabe ist' : `${n} einmalige Aufgaben sind`} noch offen: ${titles}${n > 4 ? ' …' : ''}`,
    awaySince: (host, guests) =>
      `${host} ist nach einem Ausfall zurück, und diese laufen seither auf einem anderen Server: ${guests}. Sie dürfen dort bleiben; soll ${host} sie wieder tragen, verschieb sie in der Weboberfläche (Migrate).`,
    moveLate: (day, names) => `Für den ${day} zum Umzug geplant und nicht erledigt: ${names}`,
    moveBare: (names) => `Hierher umgezogen und noch in keinem Backup-Job: ${names}`,
    nothingDue: 'Keine Aufgabe ist fällig.',
    brokenNow: 'Defekt',
    open: {
      title: 'Noch offen',
      unknown: (n) => (n === 1 ? '1 Sache ist nicht bekannt' : `${n} Dinge sind nicht bekannt`),
      design: (critical, warnings, before = false) =>
        `${before ? 'Der Cluster, wie er ohne die offene Änderung läuft, hat' : 'Die Prüfung der Planung meldet'} ${[
          critical > 0
            ? `${critical} ${critical === 1 ? 'kritischen Befund' : 'kritische Befunde'}`
            : '',
          warnings > 0 ? `${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'}` : '',
        ]
          .filter(Boolean)
          .join(' und ')}`,
      against: (n) =>
        `${n === 1 ? '1 Punkt' : `${n} Punkte`} der Planung ${n === 1 ? 'ist' : 'sind'} auf den Servern nicht so`,
      loss: (n, of) =>
        `Bereit für einen Verlust: ${n} von ${of} Punkten ${n === 1 ? 'ist' : 'sind'} offen`,
    },
    doubt: {
      title: (at) => `So war es am ${at}`,
      text: (at) =>
        `Der Versuch vom ${at}, die Server zu lesen, ist gescheitert. Wie es dem Cluster jetzt geht, ist nicht bekannt.`,
    },
    rounds: {
      titles: {
        updates: 'Updates werden gerade installiert',
        maintenance: 'Ein Server ist in Wartung',
        nicNames: 'Netzwerkkarten werden gerade umbenannt',
        restore: 'Eine Wiederherstellung wird gerade getestet',
        change: 'Eine Änderung ist offen',
        waits: 'Eine weitere Änderung wartet',
        moves: 'VMs ziehen gerade um',
      },
      since: (at) => `seit ${at}`,
      at: {
        updates: (host) =>
          `${host} ist an der Reihe. Seine Gäste sind vielleicht anderswo, und Ceph repariert vielleicht nicht.`,
        maintenance: (host) =>
          `${host} ist für die Arbeit daran herausgenommen. Seine Gäste sind vielleicht anderswo oder aus, und Ceph repariert vielleicht nicht.`,
        nicNames: (host) => `${host} ist an der Reihe. Seine Gäste sind vielleicht anderswo.`,
        restore: (guest, begun) =>
          begun === false
            ? `${guest}: Der Test hat begonnen, noch ist nichts wiederhergestellt.`
            : `Die Kopie von ${guest} ist noch da.`,
        change: (name) => name,
        waits: (name) => name,
        moves: (n) => `${n.replace('/', ' von ')} VMs sind umgezogen und bestätigt.`,
      },
      halfway: (names) =>
        `Auf der alten Plattform aus, und läuft hier noch nicht: ${names}. Mach den Umzug fertig, oder schalte die alte wieder ein.`,
      go: 'Weitermachen',
      after: (name) => `Kommt nach „${name}“ an die Reihe.`,
      toOpen: 'Reihenfolge zeigen',
    },
    undated: (n) =>
      n === 1
        ? '1 Aufgabe hat noch kein Datum, also weiss niemand, ob sie fällig ist. Halte fest, wann sie zuletzt erledigt wurde.'
        : `${n} Aufgaben haben noch kein Datum, also weiss niemand, ob sie fällig sind. Halte fest, wann sie zuletzt erledigt wurden.`,
    neverRead:
      'StrataProx hat die Server noch nicht gelesen und kann nicht sagen, wie es dem Cluster geht.',
    oldRead:
      'Die Server wurden vor mehr als zwei Tagen zuletzt gelesen. Inzwischen kann es dem Cluster anders gehen.',
    toRead: 'Die Server lesen',
    wrong: (n) => (n === 1 ? '1 Sache stimmt nicht' : `${n} Dinge stimmen nicht`),
    wrongOf: (servers, backups) => `${servers} auf den Servern, ${backups} bei den Backups`,
    memory: {
      title: 'Swap und RAM im schlimmsten Moment',
      unread:
        'Beim letzten Lesen wurde das nicht erfasst. Mit dem aktuellen Sammelskript wird es gelesen.',
      text: 'Was Proxmox VE vor dem letzten Lesen aufgezeichnet hat. Der Cache von ZFS zählt als frei, weil er Platz macht.',
      server: 'Server',
      what: 'Was',
      swap: 'Meister Swap',
      ram: 'Wenigster freier RAM',
      day: 'In 24 Stunden',
      month: 'In 30 Tagen',
      of: (n, total) => `${n} von ${total} GB`,
    },
  },
  docs: {
    eyebrow: 'Dokumentation',
    title: 'Dokumentation',
    intro: 'Der Plan als Dokument für andere: Wähl, wie ausführlich es ist, und exportiere es.',
    running: {
      introBuilt:
        'Dein Cluster als Dokument für andere: Wähl, wie ausführlich es ist, und exportiere es. Es beschreibt die Installation, wie sie eingerichtet wurde.',
      intro:
        'Dein Cluster als Dokument für andere: Wähl, wie ausführlich es ist, und exportiere es. Es beschreibt den Cluster nach der Planung, nennt zuerst, was auf den Servern anders gelesen wurde, und enthält, was du hier bestätigst.',
      levels: {
        page: 'Für alle, die entscheiden, auf einer Seite: was es ist, was geschieht, wenn etwas ausfällt, und was es kostet, sobald Preise eingetragen sind.',
        overview: 'Für Kunden oder die Geschäftsleitung: die Installation in einfachen Worten.',
        design: 'Für ein IT-Team: die Übersicht plus Netzwerk, Adressen, Ports und Prüfungen.',
        full: 'Für alle, die ihn betreiben: auch die Routinen. Die Schritte zum Einrichten eines Servers lassen sich dazunehmen.',
        emergency:
          'Zum Ausdrucken und Aufhängen: wo anmelden, was bei welchem Ausfall tun, alles aus- und einschalten.',
      },
      open: (n) => `Der Cluster hat ${n} offene ${n === 1 ? 'Warnung' : 'Warnungen'}`,
      contentsNote: (names) => `Nicht in diesem Dokument: ${names}. Hak an, was du brauchst.`,
    },
    questions: {
      nav: 'Nicht bestätigt',
      title: (n) => `${n} ${n === 1 ? 'Frage' : 'Fragen'} zu den gewählten Kapiteln offen`,
      done: 'Alles ist bestätigt',
      intro:
        'Diese Angaben verraten die Server nicht. Deine Antwort kommt ins Dokument; ohne Antwort steht dort „nicht bestätigt“. Gefragt wird nur, was die gewählten Kapitel erwähnen.',
      setting: 'Zur Einstellung',
      planned: (value) => `In der Planung: ${value}`,
      seen: 'Aus dem letzten Lesen bekannt.',
    },
    help: {
      title: 'Wer hilft',
      intro:
        'Wen man anruft, wenn etwas ausfällt, und wo etwas liegt. Es steht auf dem Notfallblatt und auf der Seite „Notfall“, in keinem anderen Dokument. Was du leer lässt, wird eine Zeile zum Beschriften.',
      name: 'Name',
      phone: 'Telefon',
      role: 'Wer das ist',
      rolePlaceholder: 'z. B. Internetanbieter',
      add: 'Jemanden hinzufügen',
      remove: (role) => `Entfernen: ${role}`,
      placesTitle: 'Wo es liegt',
      placesHint:
        'Nur der Ort, etwa „Tresor, 2. Stock“. Nie ein Passwort: Das Blatt hängt bei den Servern.',
      none: 'Es ist noch niemand eingetragen. Im Notfall würdest du zuerst die Nummern suchen.',
      enter: 'Eintragen, wer hilft',
      change: 'Ändern',
    },
    approval: {
      title: 'Geprüft und freigegeben',
      intro:
        'Hast du alles geprüft und stehst dafür ein? Dann steht das mit deinem Namen in den Dokumenten, statt „ohne Gewähr“.',
      given: (who, on) => `Freigegeben von ${who} am ${on}`,
      notTheChange: (name) =>
        `Hier geht es um den Cluster, wie er läuft. Die offene Änderung „${name}“ ist damit nicht freigegeben: Ist sie abgeschlossen, ist die Planung eine andere, und sie wird neu geprüft und freigegeben.`,
      notYet: 'Noch nicht freigegeben',
      ended: (who, on) => `Die Freigabe von ${who} vom ${on} gilt nicht mehr`,
      changed: (what) =>
        `Die Planung hat sich seither geändert: ${what}. In den Dokumenten steht wieder „ohne Gewähr“, bis jemand den Plan neu geprüft hat.`,
      takeBack: 'Freigabe zurücknehmen',
      open: (n) => (n === 1 ? '1 Punkt ist noch offen:' : `${n} Punkte sind noch offen:`),
      broken: (n) =>
        n === 1
          ? 'Beim letzten Lesen stimmte auf den Servern nicht:'
          : `${n} Dinge stimmten beim letzten Lesen auf den Servern nicht:`,
      openText: 'Du kannst den Plan trotzdem freigeben.',
      name: 'Dein Name',
      company: 'Firma',
      confirm: 'Ich habe diesen Plan geprüft und übernehme die Verantwortung dafür.',
      approve: 'Plan freigeben',
      again: 'Neu freigeben',
      note: 'Sie endet von selbst, sobald sich die Planung ändert. Im vollständigen Plan bleibt der Hinweis, jeden Befehl zu prüfen, und StrataProx selbst ist weiterhin ohne Gewähr.',
    },
    sectionsNav: 'Abschnitte dieser Seite',
    chaptersNav: 'Kapitel des Dokuments',
    onPage: 'Auf dieser Seite',
    inDocument: 'Im Dokument',
    levelNav: 'Ausführlichkeit',
    level: 'Wie ausführlich soll das Dokument sein?',
    levels: {
      page: 'Für alle, die entscheiden, auf einer Seite: was es ist, was geschieht, wenn etwas ausfällt, und was es kostet, sobald Preise eingetragen sind.',
      overview:
        'Für Kunden oder die Geschäftsleitung: die Lösung in einfachen Worten, ohne Befehle.',
      design: 'Für ein IT-Team: die Übersicht plus Netzwerk, Adressen, Ports und Prüfungen.',
      full: 'Für alle, die es aufbauen: alles, mit jedem Schritt, Befehl und Skript.',
      emergency:
        'Zum Ausdrucken und Aufhängen: wo anmelden, was bei welchem Ausfall tun, alles aus- und einschalten.',
    },
    contents: 'Kapitel',
    chosen: (n, all) => `${n} von ${all}`,
    contentsNote:
      'Jede Stufe merkt sich ihre eigenen Kapitel. Kapitel ohne Inhalt sind nicht aufgeführt.',
    costsNote: 'Preise stehen nur im Kapitel „Lizenzkosten“.',
    security: 'Sicherheitskonzept',
    framework: 'Verweise auf eine Norm oder ein Gesetz',
    frameworkHint:
      'Ergänzt eine Spalte mit der passenden Stelle. Das Dokument behauptet nie, dass eine Norm oder ein Gesetz erfüllt ist.',
    frameworks: {
      none: 'Keine',
      iso27001: 'ISO 27001',
      grundschutz: 'BSI IT-Grundschutz',
      nis2: 'NIS-2 (EU)',
      dsv: 'Datenschutz (CH)',
    },
    titlePage: 'Titel und Einleitung',
    customer: 'Kunde oder Empfänger',
    company: 'Erstellt von',
    introduction: 'Einleitung',
    introductionHint: 'Optional, z. B. das Ziel des Projekts. Sie steht am Anfang des Dokuments.',
    language: 'Sprache',
    exportTitle: 'Andere Formate',
    word: 'Word',
    wordText:
      'Eine .docx mit den Überschriften-Formatvorlagen von Word, damit sich deine Vorlage anwenden lässt.',
    pdfText: 'Öffnet den Druckdialog. Wähl dort „Als PDF speichern“.',
    changeOpen: (name) => `Das Dokument zeigt den Cluster vor der Änderung „${name}“`,
    changeOpenText: 'Sobald du die Änderung abschliesst, zeigt es das Ziel.',
    changeWaitsText: (names) =>
      `${names.map((n) => `„${n}“`).join(' und ')} ${names.length === 1 ? 'wartet so lange und kann' : 'warten so lange und können'} zum Teil schon auf den Servern sein: Das Dokument sagt es an seinem Anfang.`,
    printOrPdf: 'Drucken oder PDF',
    copy: 'OneNote, Outlook, Teams',
    copyText:
      'Kopiert Überschriften, Listen und Tabellen zum Einfügen. Das Diagramm kopierst du separat.',
    copyFormatted: 'Formatiert kopieren',
    copyDiagram: 'Diagramm kopieren',
    copied: 'Kopiert',
    markdown: 'Markdown',
    markdownText: 'Für ein Wiki oder Git. Das Bild ist als Datei verlinkt, die im ZIP liegt.',
    downloadMarkdown: '.md herunterladen',
    diagramSaved:
      'Dieser Browser erlaubt das Kopieren von Bildern nicht, deshalb wurde das Diagramm heruntergeladen.',
    failed: 'Das hat in diesem Browser nicht geklappt.',
    preview: 'Vorschau',
    open: (critical, warnings) =>
      `Der Plan hat noch ${[
        critical ? `${critical} ${critical === 1 ? 'kritischen Punkt' : 'kritische Punkte'}` : '',
        warnings ? `${warnings} ${warnings === 1 ? 'Warnung' : 'Warnungen'}` : '',
      ]
        .filter(Boolean)
        .join(' und ')}`,
    openText:
      'Die Übersicht nennt nur, was kaputt oder nicht auf den Servern ist, die anderen Warnungen nicht. Beheb oder akzeptier sie, bevor du sie weitergibst.',
  },
  export: {
    handover: {
      title: 'Die Installation übergeben',
      text: 'Was vor der Übergabe noch fehlt. Das meiste liest StrataProx aus dem Projekt.',
      notYet:
        'Noch ist nichts installiert. Die Liste öffnet sich, sobald der erste Schritt an einem Server erledigt ist.',
      ready: 'Nichts fehlt mehr: Die Installation kann übergeben werden.',
      handedOver: (day) =>
        `Nichts fehlt mehr: Die Installation ist übergeben, das Protokoll wurde am ${day} unterschrieben.`,
      complete: 'bereit',
      left: (n) => `${n} offen`,
      isDone: 'erledigt',
      isOpen: 'offen',
      isLater: 'später',
      after: (what) => `Kommt nach „${what}“.`,
      go: 'Dorthin',
      whatIsOpen: 'Was offen ist',
      doHere: 'Hier erledigen',
      tick: 'Ist abgelegt',
      untick: 'Zurücknehmen',
      getRecord: 'Protokoll herunterladen',
      resolve: 'Beheben oder akzeptieren',
      repair: 'Zu den Reparaturen, auf „Heute“',
      testsRest: (done, all) =>
        `${done} von ${all} bestanden. Die anderen haben ein Ergebnis und sind oben offene Punkte.`,
      getSigned: 'Unterschriebenen Text herunterladen',
      getToday: 'Eines von heute herunterladen, ohne Unterschrift',
      scanFile: '6-unterschriebenes-protokoll',
      points: {
        show: 'Zeigen',
        more: 'Ein weiterer offener Punkt, den StrataProx nicht kennt',
        add: 'Aufnehmen',
        who: 'Wer',
        until: 'Bis wann',
        settled: 'Ist erledigt',
        accepted: 'akzeptiert',
        unchecked: 'Noch nicht geprüft:',
        past: 'Dieser Tag ist vorbei: Trag einen ein, der noch kommt.',
        forAll: (n) => `Bei den ${n} eintragen, denen es fehlt`,
      },
      recordFile: 'uebergabeprotokoll',
      package: 'Paket für das neue Team',
      packageText:
        'Ein ZIP mit allen Dokumenten als Word, dem Notfallblatt zum Ausdrucken, dem Protokoll, der Projektdatei sowie Adressen und Switch-Ports als Tabellen. Ohne Einrichtungsskripte und ohne Passwörter.',
      packageConfiguration: 'Auch die Konfigurationsdateien der Server sind darin, wie geplant.',
      packageEarly:
        'Es enthält, was jetzt bekannt ist. Lade es nochmals herunter, sobald das Protokoll unterschrieben ist.',
      getPackage: 'Paket herunterladen',
      signOpen: (what) =>
        `Das ist noch offen, und wer unterschreibt, sollte es wissen:\n\n${what}\n\nTrotzdem unterschreiben?`,
      signPoints: (n) =>
        n === 1
          ? '1 offener Punkt, wie er im Protokoll steht'
          : `${n} offene Punkte, wie sie im Protokoll stehen`,
      isSigned: 'Ist unterschrieben',
      signedOn: (day) => `Unterschrieben am ${day}.`,
      unsign:
        'Die Unterschrift zurücknehmen? StrataProx vergisst dann den unterschriebenen Text, und der nächste ist der von seinem Tag. Lade den unterschriebenen Text vorher herunter, wenn du ihn behalten willst.',
      movedDraft: (at) =>
        `Seit dieses Protokoll heruntergeladen wurde (${at}), hat sich das Projekt geändert. Unterschrieben wird das heruntergeladene: Lade es neu herunter, wenn es noch nicht unterschrieben ist.`,
      movedSigned: (at) =>
        `Seit der unterschriebene Text entstand (${at}), hat sich das Projekt geändert. Er bleibt, wie er ist; „von heute“ zeigt, wie es jetzt ist.`,
      items: {
        change: {
          title: 'Offene Änderung',
          done: 'Keine.',
          open: () => 'Schliess sie zuerst ab: Bis dahin zeigen die Dokumente den Cluster davor.',
        },
        steps: {
          title: 'Schritte des Plans',
          done: 'Alle Schritte vor den Tests sind abgehakt.',
          open: (done, total) => `${done} von ${total} sind abgehakt; die Tests zählen für sich.`,
        },
        ready: {
          title: 'Ausserhalb des Clusters aufbewahrt',
          done: 'Rettungsdatei, Passwörter und Notfallblatt sind an einem anderen Ort.',
          open: (done, total) =>
            `${done} von ${total} sind bestätigt. Die Liste unten sagt welche, etwa die Rettungsdatei, die Passwörter und das Notfallblatt auf Papier.`,
        },
        once: {
          title: 'Einmalig, bevor andere damit arbeiten',
          done: 'Alles ist erledigt.',
          open: (done, total) => `${done} von ${total} sind erledigt.`,
        },
        tests: {
          title: 'Tests',
          done: 'Alle bestanden.',
          open: (done, total, running) =>
            running
              ? `${done} von ${total} bestanden. Jeder hält absichtlich etwas an: Mach sie in einem Wartungsfenster. Das Protokoll sagt, welche nicht gemacht sind.`
              : `${done} von ${total} bestanden.`,
        },
        broken: {
          title: 'Was offen ist, und wer sich darum kümmert',
          done: 'Jeder Punkt hat jemanden und einen Tag. Das Protokoll nennt sie.',
          open: (done, total) =>
            `${done} von ${total} haben jemanden und einen Tag. Was repariert ist, verschwindet mit dem nächsten Lesen von selbst.`,
        },
        findings: {
          title: 'Offene Warnungen',
          done: 'Jede ist behoben, akzeptiert, oder jemand kümmert sich bis zu einem Tag darum.',
          open: (n) =>
            n === 1
              ? '1 ist offen: Beheb sie, akzeptier sie, oder trag ein, wer sich bis wann darum kümmert.'
              : `${n} sind offen: Beheb sie, akzeptier sie, oder trag ein, wer sich bis wann darum kümmert. Was eine andere Zeile dieser Seite nennt, ist hier nicht noch einmal gezählt.`,
        },
        routines: {
          title: 'Routinen',
          done: 'Jede wurde einmal erledigt.',
          open: (done, total) =>
            `${done} von ${total} wurden einmal erledigt. Zeig dem neuen Team, wie es geht.`,
        },
        deployment: {
          title: 'Zugang von StrataProx',
          done: 'Keine Bereitstellung ist offen.',
          open: (done) =>
            done > 0
              ? 'Die Bereitstellung ist noch offen. Beendest du sie, wird ihr Schlüssel von den Servern entfernt.'
              : 'Sie läuft noch: Schliess sie zuerst ab. Das Beenden entfernt dann ihren Schlüssel von den Servern.',
        },
        record: {
          title: 'Übergabeprotokoll',
          done: 'Unterschrieben.',
          open: () =>
            'Mit den Testergebnissen, den offenen Punkten und Zeilen zum Unterschreiben. Druck es aus, lass beide Seiten unterschreiben und hak es dann hier ab. Betreust du alles selbst, reicht deine eigene Unterschrift.',
        },
        filed: {
          title: 'Dokumentation abgelegt',
          done: 'Abgelegt.',
          open: () =>
            'Leg das Paket unten mit dem unterschriebenen Protokoll ab, und bewahre Passwörter und Schlüssel im Tresor auf.',
          outdated: (change) =>
            `Die Änderung „${change}“ kam nach dem, was abgelegt ist. Lade das Paket unten noch einmal herunter, leg es ab und druck das Notfallblatt neu.`,
          again: 'Ist neu abgelegt',
        },
      },
    },
    passOn: {
      title: 'Den Plan weitergeben',
      text: 'Jederzeit möglich: Die Dateien passen zum heutigen Stand des Projekts.',
      who: 'Für wen ist es?',
      to: {
        customer: {
          label: 'Kunde oder Geschäftsleitung',
          short: 'Die Lösung in einfachen Worten, als Word oder PDF.',
        },
        sales: {
          label: 'Verkauf oder Lieferant',
          short: 'Was zu bestellen ist, als Excel oder Word.',
        },
        installer: {
          label: 'Wer es installiert',
          inUse: 'Wer daran arbeitet',
          short: 'Alle Dateien und das vollständige Dokument.',
        },
        colleague: {
          label: 'Jemand mit StrataProx',
          short: 'Das Projekt selbst, als Link oder Datei.',
        },
        backup: {
          label: 'Für dich, als Sicherung',
          short: 'Die Projektdatei, um es später wieder zu öffnen.',
        },
      },
      nothingToOrder: 'Es ist nichts zu bestellen.',
      customerText: (chapters) => `Ein Dokument ohne IP-Adressen und Befehle. Darin: ${chapters}.`,
      word: 'Word herunterladen',
      look: 'Zuerst ansehen oder als PDF drucken',
      salesText:
        'Geschrieben für Leute ohne StrataProx: Anzahl und Teile, mit leeren Spalten für Artikelnummer und Preis.',
      salesOpen: (n) =>
        n === 1
          ? '1 Teil ist noch nicht entschieden; das steht so im Dokument.'
          : `${n} Teile sind noch nicht entschieden; das steht so im Dokument.`,
      toOrder: 'Bestellliste ansehen, Kontakt und Lieferadresse ergänzen',
      toChange: 'Die Änderung ansehen, und was sie braucht',
      documentText: 'Derselbe Plan als ein Dokument, mit jedem Schritt, Befehl und jeder Adresse.',
      documentInUse: 'Die Dokumentation als ein Word-Dokument, mit jeder Adresse und Routine.',
      linkText:
        'Das Projekt steckt im Link selbst: Nichts wird hochgeladen, und wer den Link hat, kann es lesen.',
      fileInstead:
        'Oder die Projektdatei. Anders als der Link enthält sie immer alles, mit allen Namen: die von den Servern gelesenen Daten, die VMs, die Häkchen und das Protokoll. „Namen weglassen“ gilt für sie nicht.',
      fileText:
        'Alles, was du eingegeben hast, samt akzeptierten Risiken, Häkchen und Protokoll. Zum Wiederöffnen: Projekte → Neues Projekt → Eine Projektdatei.',
      file: 'Projektdatei herunterladen',
      zipText:
        'Ein Ordner pro Etappe und Server mit Skripten und Konfigurationsdateien (Antwortdateien, sobald sie gemacht sind), dazu der Plan als README.md, das Sammelskript und die Projektdatei.',
      zipInUse:
        'Die vollständige Dokumentation, das Notfallblatt, Adressen und Switch-Ports, das Sammelskript und die Projektdatei. Die Skripte für neue Server fehlen: Hier würden sie das Netzwerk überschreiben.',
      zipChange: (name) =>
        `Die Dokumentation des Clusters, wie er läuft, das Notfallblatt und die Projektdatei, und in einem eigenen Ordner der Plan der Änderung „${name}“. Einrichtungsskripte nur für Server, die diese Änderung hinzufügt oder neu installiert.`,
      zipCount: (n) => `${n} ${n === 1 ? 'Datei' : 'Dateien'}`,
      zip: 'Alle Dateien herunterladen (ZIP)',
      language: 'Sprache der Dateien',
      languageShared: 'Für jedes Dokument dieses Projekts.',
      languageScripts:
        'Für jedes Dokument dieses Projekts. Auch die Skripte geben ihre Meldungen in dieser Sprache aus.',
    },
  },
};

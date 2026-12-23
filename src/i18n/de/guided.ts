import type { guided as en } from '../en/guided.ts';
import type { Translation } from '../types.ts';

export const guided: Translation<typeof en> = {
  on: (host) => `Auf ${host}:`,
  onAny: 'Auf einem beliebigen Server des Clusters:',
  updates: {
    title: 'Updates einspielen',
    intro:
      'Ein Server nach dem anderen, während die Gäste auf den anderen weiterlaufen. StrataProx zeigt jeden Befehl und prüft das Ergebnis; ausführen tust du die Befehle selbst.',
    introAlone:
      'Mit einem einzigen Server stehen die Gäste, während er neu startet. Wähle also eine Zeit, in der sie niemand braucht. StrataProx zeigt jeden Befehl und prüft das Ergebnis; ausführen tust du die Befehle selbst.',
    back: 'Zurück zum Betrieb',
    section: 'Updates',
    sectionText: 'Was auf jedem Server wartet, Stand der letzten Auslesung.',
    server: 'Server',
    waiting: 'Wartet',
    lookedAt: 'Zuletzt gesucht',
    none: 'Aktuell',
    unknown: 'Nicht bekannt',
    count: (n) => (n === 1 ? '1 Update' : `${n} Updates`),
    security: (n) => `${n} für die Sicherheit`,
    restart: 'Ein Neustart steht noch aus',
    oldScript:
      'Die letzte Auslesung sagt es nicht, weil das Sammelskript auf dem Server ein älteres ist. Richte die Verbindung unter „Gesundheit des Clusters“ neu ein oder lies mit dem aktuellen Skript aus.',
    start: 'Server für Server vorgehen',
    goOn: 'Mit den Updates weitermachen',
    running: (n, of) => `Eine Update-Runde ist offen: ${n} von ${of} Servern sind fertig.`,
    guide: 'Der Weg durch die Updates',
    steps: {
      before: 'Bevor du beginnst',
      servers: 'Server für Server',
      after: 'Abschliessen',
    },
    now: {
      before: {
        title: 'Prüfe, ob ein Server fehlen darf',
        text: 'Während einer neu startet, tragen die anderen alles.',
      },
      after: {
        title: 'Alle Server sind fertig',
        text: 'Stell das Letzte zurück und halte die Updates fest.',
      },
    },
    nowText: {
      empty: 'Dann stört ein Neustart niemanden.',
      update: 'Danach kommt er mit allem Neuen zurück.',
      check: 'Erst wenn es diesem gut geht, darf der nächste fehlen.',
      back: 'Danach kommt der nächste Server.',
    },
    nowServer: (host, what) => `${host}: ${what}`,
    locked: {
      servers: 'Öffnet sich, wenn die Runde begonnen hat.',
      after: 'Öffnet sich, wenn alle Server fertig sind.',
      server: 'Er kommt nach den Servern davor an die Reihe.',
    },
    progress: (n, of) => `${n} von ${of} fertig`,
    before: {
      oldRead: (hosts) =>
        `In den letzten 24 Stunden nicht ausgelesen: ${hosts}. Lies zuerst die Server aus.`,
      read: 'Alle Server wurden in den letzten 24 Stunden ausgelesen.',
      well: 'Dem Cluster geht es gut.',
      backupsUnknown:
        'Über die Backups ist nicht alles bekannt: Schau sie dir an, bevor du weitermachst.',
      change: 'Eine Änderung am Cluster ist offen. Schliess sie zuerst ab.',
      short: (host, gb) =>
        `Ohne ${host} reicht der RAM nicht: Für seine Gäste fehlen etwa ${gb} GB. Schalte für diese Zeit einige aus.`,
      room: 'Die Gäste jedes Servers finden auf den anderen Platz.',
      twoServers:
        'Mit zwei Servern und ohne dritte Stimme kann der übrige nichts starten oder ändern, während der andere neu startet. Die laufenden Gäste laufen weiter.',
      broken: (host) =>
        `${host}: apt meldet kaputte Pakete. Bring das zuerst in Ordnung: apt --fix-broken install`,
      removesPve: (host) =>
        `${host}: Das Update würde Proxmox VE selbst entfernen. Die Paketquellen sind falsch; berichtige sie vor allem anderen.`,
      looked: (host) =>
        `${host} hat seit Tagen nicht nach Updates gesucht, es können also mehr warten. Prüfe seine Paketquellen und sein Abonnement.`,
      silent: (hosts) =>
        `Was wartet, ist nicht bekannt: ${hosts}. Die Runde funktioniert trotzdem.`,
    },
    beforeText:
      'Aus der letzten Auslesung der Server. Was rot ist, solltest du zuerst in Ordnung bringen.',
    readAgain: 'Server neu auslesen',
    noout:
      'Ceph soll keine Daten verschieben, nur weil ein Server neu startet. Das sagst du ihm hiermit, und am Schluss nimmst du es zurück:',
    order: (hosts) => `In dieser Reihenfolge, der mit den wenigsten Gästen zuerst: ${hosts}`,
    begin: 'Runde beginnen',
    beginAnyway: 'Trotzdem beginnen',
    notWell: 'Etwas ist noch rot.',
    parts: {
      empty: 'Gäste wegbringen',
      update: 'Aktualisieren und neu starten',
      check: 'Prüfen',
      back: 'Gäste zurückholen',
    },
    empty: {
      none: 'Kein Gast läuft darauf.',
      text: (n) => (n === 1 ? '1 Gast läuft darauf.' : `${n} Gäste laufen darauf.`),
      ha: (n) =>
        n === 1
          ? '1 wird von HA überwacht und zieht von selbst um, sobald der Server im Wartungsmodus ist.'
          : `${n} werden von HA überwacht und ziehen von selbst um, sobald der Server im Wartungsmodus ist.`,
      move: (n) =>
        n === 1
          ? '1 wird dorthin verschoben, wo Platz ist.'
          : `${n} werden dorthin verschoben, wo am meisten Platz ist.`,
      container: 'Ein Container startet beim Umzug neu; eine VM läuft weiter.',
      stop: (names) =>
        `Können nicht umziehen, weil sie Hardware oder einen Ordner dieses Servers nutzen: ${names}. Sie sind aus, bis er zurück ist.`,
      wait: 'Mach weiter, wenn hier nichts mehr läuft. Das zeigt, was noch läuft:',
      done: 'Der Server ist leer',
    },
    update: {
      waits: (n, security) =>
        security > 0
          ? `${n} Updates warten, davon ${security} für die Sicherheit.`
          : n === 1
            ? '1 Update wartet.'
            : `${n} Updates warten.`,
      list: 'Die wichtigsten',
      ask: 'Bevor es losgeht, zeigt apt, was es tun wird. Will es proxmox-ve entfernen, antworte mit Nein und hör auf. Fragt es nach einer Einstellungsdatei, die du geändert hast, behalte deine (N).',
      keep: 'Arbeite über SSH oder in der Konsole des Servers: Die Weboberfläche startet während des Updates neu.',
      restartYes: 'Der Server braucht für seinen neuen Kernel einen Neustart:',
      restartNo: 'Kein neuer Kernel: Ein Neustart ist nicht nötig.',
      restartMaybe: 'Starte ihn neu, wenn ein neuer Kernel installiert wurde:',
      alone: 'Alle Gäste stehen, während er neu startet.',
      done: 'Aktualisiert, und er läuft wieder',
    },
    check: {
      text: 'Lies jetzt die Server aus; StrataProx sagt dann, ob es diesem gut geht.',
      byHand: 'Selbst nachschauen',
      done: 'Es geht ihm gut',
      looked: 'Selbst nachgeschaut: Es geht ihm gut',
      anyway: 'Trotzdem weiter',
      wrong: 'Etwas ist noch nicht in Ordnung. Geh so nicht zum nächsten Server weiter.',
    },
    after: {
      notRead: 'Der Server wurde seit seinem Update nicht ausgelesen.',
      updated: 'Kein Update wartet mehr.',
      left: (n) => (n === 1 ? '1 Update wartet noch.' : `${n} Updates warten noch.`),
      updatesUnknown: 'Ob noch Updates warten, ist nicht bekannt.',
      restarted: 'Er läuft mit seinem neusten Kernel.',
      restart: (kernel) => `Er muss neu starten, damit sein neuer Kernel läuft, ${kernel}.`,
      services: 'Kein Dienst ist ausgefallen.',
      failed: (names) => `Ausgefallen: ${names}.`,
      servicesUnknown: 'Ob ein Dienst ausgefallen ist, ist nicht bekannt.',
      quorate: 'Er ist im Cluster dabei.',
      notQuorate: 'Er hat keinen Kontakt zur Mehrheit des Clusters.',
      quorumUnknown: 'Ob er im Cluster dabei ist, ist nicht bekannt.',
      osds: 'Alle Disks von Ceph sind dabei.',
      osdsDown: (n) => (n === 1 ? '1 Disk von Ceph fehlt.' : `${n} Disks von Ceph fehlen.`),
      cephUnknown: 'Was Ceph sagt, ist nicht bekannt.',
    },
    backText: {
      ha: 'Der Wartungsmodus endet, und HA holt seine Gäste von selbst zurück.',
      move: 'Die anderen ziehen von dort zurück, wo sie waren.',
      stop: 'Was ausgeschaltet wurde, startet wieder.',
      none: 'Kein Gast muss zurück.',
      done: 'Mit diesem Server fertig',
    },
    skip: 'Diesen Server auslassen',
    skipped: 'ausgelassen',
    finish: {
      noout: 'Ceph darf wieder Daten verschieben. Es sollte bald HEALTH_OK sein:',
      others:
        'Auch der Backup-Server und die dritte Stimme bekommen Updates: Führe apt update und apt full-upgrade auch dort aus.',
      skipped: (hosts) => `Ausgelassen, ihre Updates warten also noch: ${hosts}`,
      text: 'Die Updates werden im Protokoll der Seite „Betrieb“ festgehalten.',
      who: 'Erledigt von',
      done: 'Abschliessen und festhalten',
      note: (done, of) => `${done} von ${of} Servern`,
    },
    giveUp: {
      title: 'Runde aufgeben',
      text: 'Die fertigen Server bleiben aktualisiert. Das stellt den Cluster zurück, wie er war:',
      nothing: 'Die fertigen Server bleiben aktualisiert. Es muss nichts zurückgestellt werden.',
      go: 'Aufgeben',
      keep: 'Weitermachen',
    },
  },
  restore: {
    title: 'Wiederherstellung testen',
    intro:
      'Ein Backup ist nur etwas wert, wenn es sich wiederherstellen lässt. Hier holst du einen Gast neben sich selbst zurück, ohne Netzwerk, schaust, ob er funktioniert, und löschst die Kopie wieder. Der Gast selbst läuft weiter. Die Befehle führst du selbst aus.',
    section: 'Wiederherstellungstest',
    sectionText: 'Ob sich die Backups wirklich wiederherstellen lassen, ein Gast nach dem anderen.',
    start: 'Nächsten Gast testen',
    goOn: 'Mit dem Test weitermachen',
    running: (name) => `Ein Test ist offen: ${name}`,
    count: (n, of) => `${n} von ${of} Gästen kamen in einem Test zurück.`,
    noGuests: 'Kein Gast mit einem Backup ist bekannt. Lies zuerst die Server aus.',
    lastTests: 'Die letzten Tests',
    ok: 'kam zurück',
    problem: 'klappte nicht',
    took: (minutes) => `${minutes} Min.`,
    guide: 'Der Weg durch den Test',
    steps: {
      choose: 'Gast wählen',
      restore: 'Abgeschottet wiederherstellen',
      look: 'Starten und anschauen',
      remove: 'Kopie löschen',
    },
    now: {
      choose: {
        title: 'Wähle den Gast zum Wiederherstellen',
        text: 'Der, der am längsten wartet, ist schon gewählt.',
      },
      restore: {
        title: 'Stell die Kopie wieder her und schotte sie ab',
        text: 'Sie darf nicht starten, bevor ihr Netzwerk aus ist.',
      },
      look: {
        title: 'Starte die Kopie und schau sie an',
        text: 'Erst ein Blick hinein zeigt, ob die Daten da sind.',
      },
      remove: {
        title: 'Lösch die Kopie',
        text: 'Sie braucht Platz, und das nächste Backup würde sie mitsichern.',
      },
    },
    locked: 'Öffnet sich, wenn der Schritt davor erledigt ist.',
    choose: {
      backup: (when, storage) => `Backup vom ${when} auf ${storage}`,
      unknown: 'In einem Backup-Job',
      never: 'nie getestet',
      tested: (day) => `zuletzt getestet am ${day}`,
      failed: (day) => `klappte am ${day} nicht`,
      suggested: 'Vorgeschlagen',
      more: (n) => `${n} weitere zeigen`,
      storage: 'Wohin die Kopie kommt',
      storageHint: (gb) => `Während des Tests braucht sie Platz für etwa ${gb} GB.`,
      volume: 'Name des Backups',
      volumeHint: 'Das listet die Backups des Gastes auf; in der ersten Spalte steht der Name:',
      volumeKnown: 'Das neuste. Ein anderes geht auch.',
      volumeBad: 'Er sieht so aus: pbs1:backup/vm/100/2026-12-20T01:00:05Z',
      noRoom: (gb, host) =>
        `Kein Server hat ${gb} GB RAM frei, auch ${host} nicht. Wähle einen kleineren Gast, oder gib der Kopie weniger Speicher, bevor sie startet.`,
      go: 'Test beginnen',
    },
    restore: {
      text: (id) => `Die Kopie bekommt die Nummer ${id}, die niemand hat.`,
      isolateTitle: 'Danach, bevor sie startet: abschotten',
      isolate:
        'Das zieht ihre Netzwerkkabel und nimmt ihr die Hardware und die Ordner des Servers weg, damit die Kopie weder den echten Gast noch seine Daten berühren kann. Und es benennt sie als Test.',
      check:
        'Der letzte Befehl zeigt ihre Einstellungen. Jede Zeile, die mit net beginnt, muss mit link_down=1 enden.',
      minutes: 'Minuten, die es dauerte',
      minutesHint: 'Freiwillig. Gut zu wissen für den Tag, an dem es zählt.',
      done: 'Wiederhergestellt und abgeschottet',
    },
    look: {
      text: 'Starte sie, öffne ihre Konsole in Proxmox VE und melde dich an.',
      points:
        'Kommt sie bis zur Anmeldung? Sind die Dateien oder Einträge von gestern da? Laufen ihre Dienste, abgesehen von dem, was das Netzwerk braucht?',
      ask: 'Diese Befehle fragen die Kopie ohne Netzwerk:',
      agent: 'Sie funktionieren nur, wenn der QEMU-Gast-Agent darin läuft.',
      result: 'Wie ging es?',
      results: { ok: 'Sie funktioniert', problem: 'Etwas stimmt nicht' },
      note: 'Was hast du angeschaut?',
      noteProblem: 'Was stimmt nicht?',
      next: 'Weiter zum Löschen',
    },
    remove: {
      text: (id) =>
        `Die Befehle löschen den Gast ${id} nur, wenn er den Namen des Tests trägt. Ein Vertipper trifft so nichts anderes.`,
      who: 'Erledigt von',
      done: 'Gelöscht: Test festhalten',
      log: (guest, minutes) =>
        minutes ? `${guest}, in ${minutes} Minuten wiederhergestellt` : guest,
    },
    giveUp: 'Test aufgeben',
    giveUpText: 'Wenn die Kopie schon da ist, lösch sie zuerst:',
    giveUpGo: 'Aufgeben',
    keep: 'Weitermachen',
  },
  access: {
    title: 'Firewall-Regeln und Rechte',
    text: 'Wer in Proxmox VE was darf und was seine Firewall durchlässt, Stand der letzten Auslesung. StrataProx bewahrt beides auf, damit es nach einem Verlust zurückkommt. Passwörter, zweite Faktoren und die Werte von API-Tokens hat es nie.',
    oldScript:
      'Die letzte Auslesung sagt es nicht, weil das Sammelskript auf dem Server ein älteres ist. Richte die Verbindung unter „Gesundheit des Clusters“ neu ein oder lies mit dem aktuellen Skript aus.',
    accounts: (n, admins) =>
      `${n === 1 ? '1 Konto oder Token' : `${n} Konten und Tokens`}, davon dürfen ${admins} alles`,
    who: 'Konto',
    may: 'Darf',
    token: 'API-Token',
    off: 'ausgeschaltet',
    until: (day) => `bis ${day}`,
    nothing: 'Nichts',
    everywhere: (role) => `${role}, überall`,
    on: (role, path) => `${role} auf ${path}`,
    group: (name) => `über die Gruppe ${name}`,
    noRules: 'Es sind keine Firewall-Regeln gesetzt.',
    rules: (n, files) =>
      `${n === 1 ? '1 Firewall-Regel' : `${n} Firewall-Regeln`} in ${files === 1 ? '1 Datei' : `${files} Dateien`}`,
    tooLong: (files) => `Zu lang zum Aufbewahren, sichere sie anderswo: ${files}`,
  },
};

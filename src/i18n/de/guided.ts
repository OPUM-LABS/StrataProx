// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { guided as en } from '../en/guided.ts';
import type { Translation } from '../types.ts';

export const guided: Translation<typeof en> = {
  on: (host) => `Auf ${host}:`,
  onAny: 'Auf einem beliebigen Server des Clusters:',
  run: {
    byHand: 'Oder die Befehle selbst ausführen',
    allow:
      'StrataProx kann diese Schritte selbst ausführen, wenn es Server ändern darf; das wird bei seiner Installation gewählt. Wer es verwaltet, hat dann für jeden Schritt einen Knopf.',
    password: (host) => `Root-Passwort von ${host}`,
    passwordHint:
      'Bleibt höchstens 30 Minuten in dieser offenen Seite, damit du es für die nächsten Schritte nur einmal eingibst. Gespeichert wird es nirgends.',
    all: 'Die anderen Server des Clusters haben dasselbe',
    address: 'Seine Adresse',
    signIn: 'Anmelden und beginnen',
    forget: 'Passwort vergessen',
    busy: (host, what, since) =>
      `StrataProx arbeitet seit ${since} noch an ${host}: „${what}“. Es geht nur ein Schritt nach dem anderen; der Befehl unten geht trotzdem.`,
    output: 'Was der Server sagt',
    goOn: 'Du kannst die Seite verlassen: Es läuft weiter.',
    again: 'Nochmals versuchen',
    do: {
      off: (host) => `${host} jetzt ausschalten`,
      lists: () => 'Jetzt nach Updates sehen',
      server: (host) => `${host} jetzt aktualisieren`,
      order: (host) => `Reihenfolge auf ${host} jetzt setzen`,
      look: (host) => `Auf ${host} jetzt erlauben`,
      'look-off': (host) => `Auf ${host} jetzt beenden`,
      noout: () => 'Ceph jetzt Bescheid geben',
      'noout-off': () => 'Jetzt zurücknehmen',
      empty: (host) => `Gäste jetzt von ${host} wegbringen`,
      update: (host) => `Updates jetzt auf ${host} einspielen`,
      prepare: (host) => `Namen jetzt auf ${host} vorbereiten`,
      restart: (host) => `${host} jetzt neu starten`,
      undo: (host) => `Namen jetzt auf ${host} zurücknehmen`,
      back: (host) => `Gäste jetzt auf ${host} zurückholen`,
      done: (host) => `Jetzt auf ${host} aufräumen`,
      list: () => 'Jetzt seine Backups suchen',
      restore: (host) => `Kopie jetzt auf ${host} wiederherstellen`,
      start: () => 'Kopie jetzt starten',
      ask: () => 'Kopie jetzt fragen',
      remove: () => 'Kopie jetzt löschen',
      'guest-start': () => 'Jetzt starten',
      'guest-reboot': () => 'Jetzt neu starten',
      'guest-force': () => 'Hart ausschalten und wieder starten',
      cover: () => 'Jetzt in den Job aufnehmen',
      save: () => 'Jetzt sichern',
    },
    doing: {
      off: (host) => `${host} bekommt den Befehl zum Ausschalten …`,
      lists: () => 'Jeder Server sieht nach Updates …',
      server: (host) => `${host} wird aktualisiert …`,
      order: (host) => `Die Reihenfolge auf ${host} wird gesetzt …`,
      look: (host) => `Die VMs auf ${host} erhalten ihr Tag …`,
      'look-off': (host) => `Das Tag wird auf ${host} entfernt …`,
      noout: () => 'Ceph erhält Bescheid …',
      'noout-off': () => 'Ceph erhält Bescheid …',
      empty: (host) => `Die Gäste verlassen ${host} …`,
      update: (host) => `Updates werden auf ${host} eingespielt …`,
      prepare: (host) => `Die Namen werden auf ${host} vorbereitet …`,
      restart: (host) => `${host} erhält den Auftrag zum Neustart …`,
      undo: (host) => `Die Namen werden auf ${host} zurückgenommen …`,
      back: (host) => `Die Gäste kommen zurück auf ${host} …`,
      done: (host) => `Auf ${host} wird aufgeräumt …`,
      list: () => 'Backups werden gesucht …',
      restore: (host) => `Die Kopie wird auf ${host} wiederhergestellt …`,
      start: () => 'Die Kopie startet …',
      ask: () => 'Die Kopie wird gefragt …',
      remove: () => 'Die Kopie wird gelöscht …',
      'guest-start': () => 'Er startet …',
      'guest-reboot': () => 'Er fährt herunter und startet wieder …',
      'guest-force': () => 'Er wird ausgeschaltet und startet wieder …',
      cover: () => 'Sie kommen in den Job …',
      save: () => 'Das Backup wird gemacht …',
    },
    waits: (host) =>
      `${host} startet neu. StrataProx wartet, bis er wieder da ist, höchstens 20 Minuten.`,
    reads: 'Er ist wieder da. Jetzt werden die Server gelesen …',
    readsEnd: 'Alles ist erledigt. Noch einmal lesen, damit die Seiten es zeigen …',
    readsDone: 'Es ist erledigt. Die Server werden gelesen, damit es jede Seite weiss …',
    readsLists: 'Sie haben nachgesehen. Jetzt werden die Server gelesen …',
    readsNow: 'Installiert, ein Neustart ist nicht nötig. Jetzt werden die Server gelesen …',
    ok: {
      off: 'Er schaltet sich aus. StrataProx sieht, wann er wieder antwortet.',
      lists: 'Die Server haben nach Updates gesehen.',
      server: 'Er ist aktualisiert und gesund.',
      order: 'Die Reihenfolge ist gesetzt.',
      look: 'Es ist erlaubt. Beim nächsten Lesen schaut StrataProx hinein.',
      'look-off': 'StrataProx schaut nicht mehr hinein.',
      noout: 'Ceph lässt die Daten, wo sie sind.',
      'noout-off': 'Ceph darf wieder Daten verschieben.',
      empty: 'Auf ihm läuft nichts mehr.',
      update: 'Die Updates sind eingespielt.',
      prepare: 'Die Namen sind vorbereitet. Sie gelten nach dem Neustart.',
      restart: 'Er ist wieder da.',
      undo: 'Die Namen sind zurückgenommen.',
      back: 'Alle Gäste sind zurück.',
      done: 'Aufgeräumt.',
      list: 'Diese Backups sind da:',
      restore: 'Die Kopie ist da und vom Netz getrennt.',
      start: 'Die Kopie startet.',
      ask: 'Sie antwortet.',
      remove: 'Die Kopie ist weg.',
      'guest-start': 'Er läuft. Schau, ob sein Login erscheint.',
      'guest-reboot': 'Er ist neu gestartet. Schau, ob sein Login erscheint.',
      'guest-force': 'Er ist neu gestartet. Schau, ob sein Login erscheint.',
      cover: 'Sie sind im Job.',
      save: 'Das Backup ist gemacht.',
    },
    result: {
      unwell:
        'Er ist aktualisiert und läuft, aber nicht alles an ihm ist in Ordnung oder bekannt. Die Prüfung unten nennt es; seine Gäste bleiben weg, bis du weitermachst.',
      blocked: 'Es ging nicht durch. Warum, steht in dem, was der Server sagt.',
      failed: 'Es hat bei einem Fehler angehalten. Wo, steht in dem, was der Server sagt.',
      lost: 'Die Verbindung ist abgebrochen, aber der Server macht vielleicht selbst weiter. Versuch es gleich nochmals: StrataProx findet den laufenden Schritt dann wieder.',
      password:
        'Der Server liess root mit diesem Passwort nicht hinein. Vielleicht ist es falsch, oder er nimmt nur Schlüssel an; dann führ die Befehle selbst aus.',
      noAnswer: 'Der Server antwortet nicht, oder er zeigt jetzt einen anderen Host-Schlüssel.',
      notBack:
        'Er kam innert 20 Minuten nicht zurück. Schau auf seine Konsole. Läuft er wieder, mach weiter und lies ihn im nächsten Schritt ein.',
    },
    short: {
      unwell: 'Er läuft, aber etwas an ihm war nicht in Ordnung oder nicht bekannt.',
      blocked: 'Es wurde nichts getan, oder etwas ist noch anzusehen.',
      failed: 'Es hat bei einem Fehler angehalten.',
      lost: 'Die Verbindung brach ab. Der Server hat vielleicht weitergemacht.',
      password: 'Das Passwort wurde nicht angenommen.',
      noAnswer: 'Der Server hat nicht geantwortet.',
      notBack: 'Er kam innert 20 Minuten nicht zurück.',
    },
    notDone: (host, step) => `${host}: „${step}“ ging nicht durch`,
    nothingNew: 'Es wartete nichts: Es gab nichts zu installieren.',
    settles: (host) =>
      `${host ? `${host} ist zurück. ` : ''}StrataProx wartet, höchstens 15 Minuten, bis das in Ordnung ist:`,
    stopWaiting: 'Nicht länger warten',
    stillWrong:
      'Er ist aktualisiert und läuft, aber das ist nicht in Ordnung. Seine Gäste bleiben weg, bis du weitermachst.',
    checks: (host) => `StrataProx prüft, ob ${host} gesund ist …`,
    stepwise: 'Oder Schritt für Schritt',
    goOnWith: (host) => `Weiter mit ${host}`,
    newKey: 'StrataProx meldet sich zum ersten Mal an diesem Server an.',
    back: (to) => `Zurück: ${to}`,
    backNote:
      'Zurückgehen ändert nichts auf den Servern. Jeder Schritt lässt sich nochmals ausführen.',
    takeIn: 'Doch noch mitnehmen',
    script: {
      covered: '%s ist im Job.',
      notCovered: '%s ist nicht im Job.',
      coverGone:
        'Der Backup-Job %s antwortet nicht. Falls er gelöscht wurde, lies die Server noch einmal. Es wurde nichts geändert.',
      coverNoPerl:
        'Auf diesem Server fehlt das Perl-Modul JSON::PP, das den Job liest. Es wurde nichts geändert. Führ den Befehl von Hand auf einem anderen Server aus.',
      coverNoJob: 'Der Backup-Job %s nennt keine Gäste mehr. Lies die Server noch einmal.',
      coverFailed: 'Proxmox VE hat die Änderung am Backup-Job nicht angenommen.',
      orderSet: '%s: startet als Nummer %s.',
      orderSame: '%s: startet schon als Nummer %s.',
      orderFailed: 'Die Reihenfolge von %s liess sich nicht setzen.',
      lookSet: '%s: StrataProx darf hineinschauen.',
      lookSame: '%s: war schon erlaubt.',
      lookGone: '%s: StrataProx schaut nicht mehr hinein.',
      lookFailed: 'Die Tags von %s liessen sich nicht ändern.',
      noOnboot:
        '  %s startet nicht von selbst: „Start at boot“ ist aus. Die Reihenfolge gilt, sobald es an ist.',
      otherHost: 'Das ist %s, nicht %s. Es wurde nichts gemacht.',
      root: 'Dafür braucht es root.',
      busy: 'StrataProx arbeitet noch an diesem Server: „%s“, seit %s. Es endet von selbst. Warte darauf und versuch es dann noch einmal. Jetzt wurde nichts gemacht.',
      saveNoStorage:
        'Der Speicher %s antwortet von diesem Server aus nicht. Es wurde nichts gesichert.',
      saved: '%s ist auf %s gesichert.',
      notSaved: 'Das Backup von %s ging nicht durch.',
      stopped: 'Der Schritt endete, ohne zu sagen wie.',
      noout: 'Ceph lässt die Daten, wo sie sind, während ein Server neu startet.',
      stopping: '%s wird heruntergefahren',
      notStopped: '%s liess sich nicht herunterfahren.',
      moving: '%s zieht um auf %s',
      notMoved: '%s konnte nicht umziehen.',
      noMaintenance: 'Der Wartungsmodus von HA liess sich nicht umschalten.',
      haMoves: 'HA verschiebt noch: %s',
      empty: 'Auf diesem Server läuft nichts mehr.',
      noAnswer:
        'Der Server sagt nicht, ob diese laufen: %s. Solange er das nicht tut, wird nichts neu gestartet oder ausgeschaltet.',
      stillRuns: 'Hier läuft noch: %s',
      gone: '%s ist nicht mehr auf diesem Server.',
      haAway:
        'HA hat diese nicht zurückgebracht: %s. Vielleicht halten seine Regeln sie dort, wo sie sind.',
      starting: '%s startet',
      guestRuns: '%s läuft.',
      guestOff: '%s ist aus. Starte ihn stattdessen.',
      guestGone: '%s ist auf keinem Server mehr.',
      guestElsewhere: '%s ist jetzt auf %s. Lies die Server neu und versuch es dann noch einmal.',
      noReboot: '%s ist nicht heruntergefahren und wurde darum nicht neu gestartet.',
      guestRestarts: '%s wurde heruntergefahren und startet wieder.',
      notStarted: '%s startete nicht.',
      comesBack: '%s kommt zurück von %s',
      notBack: '%s ist noch auf %s.',
      allBack: 'Alle Gäste sind zurück.',
      cephNotYet:
        'Ceph kopiert noch, was ein anderer Server verpasst hat, darum darf jetzt kein Server weg. Es wurde nichts gemacht. Warte, bis es gesund ist, dann versuch es noch einmal.',
      listsFailed: '%s konnte seine Paketlisten nicht laden.',
      listsNew: 'Jeder Server hat nach Updates gesehen.',
      noLists: 'Die Paketlisten liessen sich nicht laden. Es wurde nichts eingespielt.',
      broken: 'So kann apt die Updates nicht einspielen. Es wurde nichts eingespielt.',
      removesPve:
        'Das Update würde Proxmox VE selbst entfernen: Die Paketquellen stimmen nicht. Es wurde nichts eingespielt.',
      updateFailed: 'Die Updates gingen nicht vollständig durch.',
      newKernel: 'Ein neuerer Kernel ist installiert (%s): Starte den Server neu.',
      sameKernel: 'Kein neuerer Kernel: Ein Neustart ist nicht nötig.',
      prepared: 'Die neuen Namen sind schon vorbereitet. Sie gelten nach einem Neustart.',
      renamed: 'Die Karten haben ihre neuen Namen schon.',
      otherNames:
        'Dieser Server hat schon andere neue Namen. Nimm zuerst diese zurück, dann bereite ihn nochmals vor.',
      noNicScript:
        'Das Skript für die Namen ist nicht auf diesem Server, also gibt es nichts zu tun.',
      switchesOff: 'Der Server schaltet sich jetzt aus.',
      restarts: 'Der Server startet jetzt neu.',
      restored: 'Die Kopie ist da, und ihr Netz ist aus.',
      numberTaken:
        'Ein Gast mit der Nummer %s ist schon da, und er gehört nicht zu diesem Test. Es wurde nichts gemacht.',
      notRestored: 'Das Backup liess sich nicht wiederherstellen.',
      notCutOff: 'Die Kopie hat noch ein Netz. Starte sie nicht.',
      noCopy: 'Die Kopie %s ist nicht da.',
      started: 'Die Kopie %s läuft. Öffne ihre Konsole in Proxmox VE.',
      noAgent:
        'Der QEMU-Gastagent antwortet nicht. Vielleicht startet die Kopie noch, oder sie hat keinen.',
      notOurs: 'Der Gast %s ist nicht die Kopie dieses Tests. Es wurde nichts gelöscht.',
      removed: 'Die Kopie ist weg.',
    },
  },
  maintenance: {
    nooutStill:
      'Ceph soll seine Daten nach dem letzten Lesen noch lassen, wo sie sind (noout). Bis das zurückgenommen ist, legt es fehlende Kopien nicht neu an. Der Knopf dafür steht oben.\n\nTrotzdem abschliessen?',
    isOff: (host, at) => `${host} ist seit ${at} aus. Mach deine Arbeit.`,
    isBack: (host, at) => `${host} antwortet wieder: gelesen am ${at}.`,
    toChange: 'Zurück zur Änderung',
    title: (host) => `${host} für eine Wartung herausnehmen`,
    short: 'Für eine Wartung herausnehmen',
    card: 'Einen Server für eine Wartung herausnehmen',
    cardText:
      'Um ihn zu reinigen, zu verschieben oder ein Teil zu tauschen: Seine Gäste gehen auf die anderen Server, du machst deine Arbeit, und alles kommt zurück.',
    intro:
      'Seine VMs gehen auf die anderen Server und laufen weiter, Container starten beim Umziehen neu. Was nicht umziehen kann, ist aus, solange du daran arbeitest. Am Schluss prüft StrataProx den Server, und die Gäste kommen zurück.',
    guide: 'Der Weg durch die Wartung',
    did: 'Was hast du gemacht?',
    didHint: 'Eine Zeile für die Dokumente, etwa „RAM von 256 auf 384 GB“.',
    finished: (host) => `Die Wartung von ${host} ist abgeschlossen`,
    begin: 'Herausnehmen',
    beforeText: 'Solange dieser Server fehlt, tragen die anderen alles. Stand des letzten Lesens:',
    beforeNow: 'Solange dieser hier fehlt, tragen die anderen alles.',
    locked: {
      servers: 'Öffnet sich, wenn du den Server herausnimmst.',
      after: 'Öffnet sich, wenn die Gäste zurück sind.',
    },
    otherRound: 'Etwas anderes ist offen: Schliess das zuerst ab.',
    server: 'Der Server',
    work: 'Deine Arbeit',
    now: {
      title: 'Mach deine Arbeit am Server',
      text: 'Schau nochmals, dass kein Gast mehr darauf läuft: Dann merkt niemand, wenn er aus ist.',
      full: 'Darauf liefen noch Gäste. Schau nach, bevor du ihn ausschaltest.',
      off: 'Er ist aus. Mach deine Arbeit, dann schalt ihn wieder ein.',
      on: 'Er antwortet wieder. Ist die Arbeit getan, mach weiter: StrataProx prüft ihn.',
      back: 'Dann ist alles wieder wie vorher.',
    },
    stillText: (names) =>
      `Diese liefen noch darauf, als du weitergingst: ${names}. Beim Ausschalten bleiben sie sofort stehen, oder HA startet sie anderswo neu. Geh einen Schritt zurück, oder verschieb sie zuerst von Hand.`,
    workText: [
      'In der Weboberfläche hat unter diesem Server kein Gast einen grünen Pfeil. Dann darf er neu starten oder aus sein. Was auf seinen eigenen Disks liegt, etwa ein freigegebener Ordner, ist so lange weg, wie er aus ist.',
      'Schalte ihn hier aus, nicht am Netzschalter. Mach dann deine Arbeit.',
      'Schalte ihn wieder ein und warte, bis seine Weboberfläche antwortet.',
    ],
    done: 'Die Arbeit ist getan, und er ist wieder an',
    after: {
      title: 'Der Server ist zurück',
      text: 'Bring die letzten Dinge in Ordnung.',
    },
    through: (host) =>
      `StrataProx liest den Cluster über ${host}. Solange ${host} aus ist oder neu startet, sieht es nichts, und macht danach von selbst weiter.`,
    finish: 'Die Wartung abschliessen',
    finishSeen: 'Ging oben ein Schritt nicht durch, mach ihn von Hand, bevor du abschliesst.',
    finishText:
      'Schau in der Weboberfläche, ob die Gäste wieder sind, wo sie waren. Ging oben ein Schritt nicht durch, mach ihn von Hand, bevor du abschliesst.',
  },
  updates: {
    title: 'Updates einspielen',
    intro:
      'Ein Server nach dem anderen, während die Gäste auf den anderen weiterlaufen. StrataProx prüft das Ergebnis jedes Schritts, bevor der nächste beginnt.',
    introAlone:
      'Mit einem einzigen Server stehen die Gäste, während er neu startet. Wähl also eine Zeit, in der sie niemand braucht. StrataProx prüft das Ergebnis.',
    section: 'Updates',
    sectionText: 'Was auf jedem Server wartet, Stand des letzten Lesens.',
    server: 'Server',
    waiting: 'Wartet',
    lookedAt: 'Zuletzt gesucht',
    none: 'Aktuell',
    unknown: 'Nicht bekannt',
    count: (n) => (n === 1 ? '1 Update' : `${n} Updates`),
    security: (n) => `${n} für die Sicherheit`,
    restart: 'Ein Neustart steht noch aus',
    oldScript:
      'Das letzte Lesen sagt es nicht, weil das Sammelskript auf dem Server ein älteres ist. Richte die Verbindung unter „Verbindungen“ neu ein oder lies mit dem aktuellen Skript aus.',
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
        title: 'Prüf, ob ein Server fehlen darf',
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
        `In den letzten 24 Stunden nicht gelesen: ${hosts}. Lies zuerst die Server.`,
      read: 'Alle Server wurden in den letzten 24 Stunden gelesen.',
      well: 'Dem Cluster geht es gut.',
      backupsUnknown:
        'Über die Backups ist nicht alles bekannt: Schau sie dir an, bevor du weitermachst.',
      changeThis: (name, step) => `Das gehört zur Änderung „${name}“: ${step}.`,
      changeBegun: (name) =>
        `Die Änderung „${name}“ ist offen, und auf den Servern ist noch nichts davon gemacht. Sie kann warten, bis die Updates drauf sind.`,
      changeOther: (name) =>
        `Die Änderung „${name}“ ist offen, und diese Wartung ist keiner ihrer Schritte. Schau, ob sich die beiden in die Quere kommen.`,
      change: 'Eine Änderung am Cluster ist offen. Schliess sie zuerst ab.',
      changeWaits: (name, what) =>
        `Die Änderung „${name}“ ist offen und wartet${what ? ` auf: ${what}` : ''}. Updates gehen in der Zwischenzeit.`,
      short: (host, gb) =>
        `Ohne ${host} reicht der RAM nicht: Für seine Gäste fehlen etwa ${gb} GB. Schalte für diese Zeit einige aus.`,
      room: 'Die Gäste jedes Servers finden auf den anderen Platz.',
      roomOthers: 'Alle anderen Gäste finden auf den Servern Platz, die bleiben.',
      off: (names) =>
        `Diese können nicht umziehen und sind aus, solange ihr Server weg ist: ${names}. Sag es denen, die damit arbeiten.`,
      twoServers:
        'Mit zwei Servern und ohne dritte Stimme kann der übrige nichts starten oder ändern, während der andere neu startet. Die laufenden Gäste laufen weiter.',
      broken: (host) =>
        `${host}: apt meldet kaputte Pakete. Bring das zuerst in Ordnung: apt --fix-broken install`,
      removesPve: (host) =>
        `${host}: Das Update würde Proxmox VE selbst entfernen. Die Paketquellen sind falsch; berichtige sie vor allem anderen.`,
      looked: (host) =>
        `${host} hat seit Tagen nicht nach Updates gesucht, es können also mehr warten. Prüf seine Paketquellen und sein Abonnement.`,
      away: (hosts) =>
        `${hosts} ist aus. Nimm jetzt keinen weiteren Server weg: Die anderen würden die Mehrheit verlieren, und alles stünde still. Zuerst muss er zurück sein oder ersetzt werden.`,
      awayOne: (hosts) =>
        `${hosts} ist schon aus. Fehlt noch ein Server, verlieren die anderen die Mehrheit, und alles steht still. Zuerst muss er zurück sein oder ersetzt werden.`,
      silent: (hosts) =>
        `Was wartet, ist nicht bekannt: ${hosts}. Die Runde funktioniert trotzdem.`,
    },
    beforeText:
      'Aus dem letzten Lesen der Server. Was rot ist, solltest du zuerst in Ordnung bringen.',
    noout:
      'Ceph soll keine Daten verschieben, nur weil ein Server eine Weile fehlt. Das sagst du ihm hiermit, und am Schluss nimmst du es zurück:',
    order: (hosts) => `In dieser Reihenfolge, der mit den wenigsten Gästen zuerst: ${hosts}`,
    begin: 'Runde beginnen',
    beginAnyway: 'Trotzdem beginnen',
    notWell: 'Etwas ist noch rot.',
    whole: {
      short: 'Ein Klick macht alles.',
      text: 'Ein Klick macht alles: Die Gäste ziehen weg, die Updates werden installiert, der Server startet neu, wenn er muss, StrataProx prüft ihn und holt die Gäste zurück. Es hält an, sobald etwas nicht stimmt.',
      alone:
        'Ein Klick macht alles: Die Updates werden installiert, der Server startet neu, wenn er muss, und StrataProx prüft ihn. Alle Gäste stehen still, während er neu startet.',
      confirm: (names) => `Diese Gäste sind aus, während der Server aktualisiert wird: ${names}`,
      restarts: (names) =>
        `Diese Container starten beim Verschieben neu und fehlen einen Moment: ${names}`,
      goOn: 'Weiter?',
      confirmAlone: 'Alle Gäste stehen still, während dieser Server neu startet.\n\nWeiter?',
      stopped:
        'Hier hat es angehalten. Löse es, dann geht es weiter: Was erledigt ist, wird nicht noch einmal gemacht.',
    },
    nothing: {
      unsure: 'Beim letzten gelungenen Lesen wartete nichts, aber seither ging das Lesen schief',
      unsureText:
        'Schau unter „Verbindungen“ nach, warum, und lies die Server neu. Wie es jetzt ist, ist nicht bekannt.',
      title: 'Nichts wartet: Alle Server sind aktuell',
      text: 'Es gibt nichts zu tun. Die Server durchzugehen, würde nur ohne Grund Gäste verschieben.',
      anyway: 'Die Server trotzdem durchgehen',
    },
    rest: {
      title: (hosts) => `Auf ${hosts} wartet nichts`,
      text: 'Sie müssen nicht durchgegangen werden.',
      leaveOut: 'Auslassen',
    },
    asOf: (at) => `Stand des Lesens vom ${at}.`,
    lookedText:
      'Jeder Server sieht selbst nach Updates, meist einmal am Tag. Was seither herauskam, steht noch nicht in der Tabelle.',
    parts: {
      empty: 'Gäste wegbringen',
      update: 'Aktualisieren und neu starten',
      check: 'Prüfen',
      back: 'Gäste zurückholen',
    },
    empty: {
      unsure:
        'Beim letzten Lesen war kaum einer der Gäste zu finden, also weiss niemand, ob auf ihm etwas läuft. Schau selbst nach, bevor du weitermachst.',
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
        `Können nicht umziehen, weil sie Hardware, einen Ordner oder eine Disk nutzen, die nur dieser Server hat: ${names}. Sie sind aus, bis er zurück ist.`,
      wait: 'Mach weiter, wenn hier nichts mehr läuft. Das zeigt, was noch läuft:',
      done: 'Der Server ist leer: weiter',
      look: 'Lies die Server: Dann sieht StrataProx, ob hier noch etwas läuft.',
      unseen: 'Ich habe selbst nachgesehen: Hier läuft nichts',
      still: (names) => `Diese laufen noch darauf: ${names}`,
      stillText:
        'Was der Server sagt, nennt den Grund. Verschieb sie oder fahr sie herunter, dann versuch es noch einmal. Schalte den Server so nicht aus.',
      moreText:
        'Einige kamen erst nach dem letzten Lesen hierher und sind darum noch nicht eingeplant. Plane sie ein, dann verschieb die Gäste noch einmal.',
      more: 'Auch einplanen',
      anyway: 'Weiter, obwohl Gäste darauf laufen',
    },
    update: {
      waits: (n, security) =>
        security > 0
          ? `${n} Updates warten, davon ${security} für die Sicherheit.`
          : n === 1
            ? '1 Update wartet.'
            : `${n} Updates warten.`,
      list: 'Die wichtigsten',
      app: 'StrataProx hört auf, bevor etwas eingespielt wird, wenn das Update Proxmox VE selbst entfernen würde. Einstellungsdateien, die du geändert hast, bleiben, wie sie sind.',
      ask: 'Bevor es losgeht, zeigt apt, was es tun wird. Will es proxmox-ve entfernen, antworte mit Nein und hör auf. Fragt es nach einer Einstellungsdatei, die du geändert hast, behalte deine (N).',
      keep: 'Arbeite über SSH oder in der Konsole des Servers: Die Weboberfläche startet während des Updates neu.',
      restartYes: 'Der Server braucht für seinen neuen Kernel einen Neustart:',
      restartNo: 'Kein neuer Kernel: Ein Neustart ist nicht nötig.',
      restartMaybe: 'Starte ihn neu, wenn ein neuer Kernel installiert wurde:',
      alone: 'Alle Gäste stehen, während er neu startet.',
      done: 'Aktualisiert, und er läuft wieder',
      doneNoRestart: 'Die Updates sind installiert',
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
      notRead: 'Der Server wurde seit seinem Update nicht gelesen.',
      unread: (host) =>
        `${host} antwortet, aber was er über sich sagt, ist nicht brauchbar. StrataProx weiss darum nicht, ob er gesund ist.`,
      stillOff: (host) =>
        `${host} hat beim letzten Lesen nicht geantwortet. Ist er inzwischen ein, lies neu; sonst schalte ihn ein und warte, bis er gestartet ist.`,
      notReadWork: 'Der Server wurde seit deiner Arbeit nicht gelesen.',
      updated: 'Kein Update wartet mehr.',
      left: (n) => (n === 1 ? '1 Update wartet noch.' : `${n} Updates warten noch.`),
      updatesUnknown: 'Ob noch Updates warten, ist nicht bekannt.',
      hasNow: (gb, cores) => `Er hat ${gb} GB RAM und ${cores} Kerne.`,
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
      home: (n) =>
        `Eben gelesen: ${n === 1 ? 'Der Gast ist wieder da und läuft' : `Alle ${n} Gäste sind wieder da und laufen`}.`,
      start: (name) => `${name} starten`,
      sure: (names) => `Diese liefen vorher und jetzt nicht: ${names}. Trotzdem abschliessen?`,
      notHome: (names) => `Eben gelesen: nicht zurück, oder sie laufen nicht: ${names}`,
      read: 'Lies die Server noch einmal: Die Gäste sind seit dem letzten Lesen umgezogen.',
      others: (pbs, third) =>
        `Auch ${pbs && third ? 'der Backup-Server und die dritte Stimme bekommen' : pbs ? 'der Backup-Server bekommt' : 'die dritte Stimme bekommt'} Updates: Führ apt update und apt full-upgrade auch dort aus.`,
      skipped: (hosts) => `Ausgelassen, ihre Updates warten also noch: ${hosts}`,
      text: 'Die Updates werden im Protokoll unter Betrieb → Aufgaben festgehalten.',
      who: 'Erledigt von',
      done: 'Abschliessen und festhalten',
      note: (done, of) => `${done} von ${of} Servern`,
    },
    giveUp: {
      title: 'Runde aufgeben',
      text: 'Die fertigen Server bleiben aktualisiert. Das stellt den Cluster zurück, wie er war:',
      nothing: 'Die fertigen Server bleiben aktualisiert. Es muss nichts zurückgestellt werden.',
      one: 'Was am Server gemacht wurde, bleibt so. Das stellt den Cluster zurück, wie er war:',
      oneNothing: 'Was am Server gemacht wurde, bleibt so. Es muss nichts zurückgestellt werden.',
      isOff: (host) =>
        `${host} ist aus: Noch kann nichts dorthin zurück, und seine Gäste laufen weiter, wo sie sind. Sobald er an ist und neu gelesen wurde, bieten Home, Heute und seine eigene Seite an, sie zurückzuholen.`,
      go: 'Aufgeben',
      goBack: 'Alles ist zurückgestellt: aufgeben',
      goLeave: 'So lassen und aufgeben',
      read: 'Lies die Server danach noch einmal, damit StrataProx weiss, wo die Gäste sind.',
      keep: 'Weitermachen',
    },
  },
  nics: {
    title: 'Netzwerkkarten umbenennen',
    intro:
      'Proxmox VE nennt Netzwerkkarten inzwischen nic0, nic1 und so weiter und bindet jeden Namen an seine Karte. So ändert ihn kein Update des Kernels mehr. StrataProx gibt demselben Netz auf jedem Server denselben Namen. Es geht ein Server nach dem anderen, jeder mit einem Neustart.',
    short: 'Feste Namen wie nic0, für dasselbe Netz auf jedem Server gleich.',
    open: 'Netzwerkkarten umbenennen',
    goOn: 'Weiter mit den neuen Namen',
    nothing: 'Alle Netzwerkkarten haben schon einen Namen wie nic0. Es ist nichts zu tun.',
    noRead: 'StrataProx muss die Server zuerst lesen. Daraus nimmt es die Karten und ihre Netze.',
    onlyRunning:
      'Das ist für Server, die schon laufen. Neue bekommen diese Namen, wenn StrataProx sie einrichtet.',
    guide: 'Der Weg zu den neuen Namen',
    steps: { before: 'Namen wählen', servers: 'Server für Server', after: 'Abschliessen' },
    now: {
      before: {
        title: 'Sieh dir die Namen an',
        text: 'StrataProx schlägt sie nach dem Netz vor, in dem jede Karte ist.',
      },
      after: {
        title: 'Alle Server sind fertig',
        text: 'Räum auf, was das Skript für den Weg zurück behalten hat.',
      },
    },
    parts: {
      empty: 'Gäste wegbringen',
      update: 'Umbenennen und neu starten',
      check: 'Prüfen',
      back: 'Gäste zurückholen',
    },
    nowText: {
      empty: 'Dann stört der Neustart niemanden.',
      update: 'Die neuen Namen gelten erst nach dem Neustart.',
      check: 'Nur ein gesunder Server macht Platz für den nächsten.',
      back: 'Danach kommt der nächste Server.',
    },
    before: {
      version: (hosts) =>
        `Das Werkzeug dafür kommt mit Proxmox VE 9, das hier fehlt: ${hosts}. Mach zuerst das Upgrade.`,
      noMac: (hosts) =>
        `Die Adresse einer Netzwerkkarte ist nicht bekannt auf: ${hosts}. Lies die Server neu.`,
      updates: 'Eine Update-Runde ist offen. Schliess sie zuerst ab.',
      console:
        'Halte einen Weg zu jedem Server bereit, der sein Netz nicht braucht: die Konsole der Fernwartung, oder Bildschirm und Tastatur.',
    },
    table: {
      network: 'Netz',
      name: 'Neuer Name',
      free: 'nicht verwendet',
      bond: (name) => `${name}, eine Karte des Bonds`,
      stays: 'bleibt',
      nameOf: (network) => `Neuer Name für ${network}`,
    },
    problems: {
      form: 'Beginne mit nic, en oder eth, dann Buchstaben und Ziffern, höchstens 15 Zeichen.',
      twice: 'Ein anderes Netz desselben Servers hat diesen Namen.',
      taken: 'So heisst jetzt eine andere Karte desselben Servers.',
    },
    kept: (list) =>
      `Diese behalten ihren Namen, weil das Werkzeug von Proxmox jede Karte nur einmal benennt: ${list}`,
    order: (hosts) => `In dieser Reihenfolge, der mit den wenigsten Gästen zuerst: ${hosts}`,
    same: (hosts) => `Nichts ändert sich auf: ${hosts}`,
    rename: {
      script:
        'Kopier das in eine Root-Shell des Servers. Es legt dort ein Skript ab, das nur schaut: was es tun würde und ob etwas im Weg steht.',
      app: 'StrataProx legt ein Skript auf den Server, das zuerst nur schaut. Erst wenn nichts im Weg steht, bereitet es die neuen Namen vor. Das Netz bleibt bis zum Neustart, wie es ist.',
      scriptTitle: 'Skript für die neuen Namen',
      look: 'Steht nichts im Weg, lass es die neuen Namen vorbereiten. Noch ändert sich nichts.',
      dont: 'Von jetzt bis zum Neustart: Verwende unter System → Netzwerk weder „Konfiguration anwenden“ noch „Zurücksetzen“, und wende das SDN des Rechenzentrums nicht an. Der Server würde sein Netz verlieren.',
      restart: 'Starte ihn gleich neu:',
      net: 'Nach dem Neustart sucht der Server das Gateway und die anderen Server. Findet er innert 5 Minuten keinen, nimmt er die alten Namen zurück und startet von selbst noch einmal.',
      noPeers:
        'StrataProx kennt keine Adresse, die der Server nach dem Neustart suchen könnte. Es gibt also kein Netz: Bleib an der Konsole.',
      updates: (n) =>
        n === 1
          ? 'Für diesen Server wartet 1 Update. Weil er ohnehin neu startet, kannst du es vorher einspielen:'
          : `Für diesen Server warten ${n} Updates. Weil er ohnehin neu startet, kannst du sie vorher einspielen:`,
      undo: 'So nimmst du es zurück, vor oder nach dem Neustart. Das geht auch an der Konsole:',
      undoTitle: 'Zurücknehmen',
      undoRestart:
        'Wurde er schon mit den neuen Namen neu gestartet, braucht er jetzt nochmals einen Neustart:',
      alone: 'Alle Gäste halten an, während er neu startet.',
      done: 'Umbenannt, und er läuft wieder',
    },
    after: {
      named: (n) =>
        n === 1 ? 'Die Karte hat ihren neuen Namen.' : `Alle ${n} Karten haben ihre neuen Namen.`,
      oldNames:
        'Die Karten haben noch ihre alten Namen. Wurde der Server neu gestartet, oder hat er sie von selbst zurückgenommen?',
      notNamed: (names) => `Nicht da, oder auf einer anderen Karte: ${names}`,
      inPlace: 'Jede Karte ist in derselben Bridge oder demselben Bond wie vorher.',
      loose: (list) => `Nicht mehr in ihrer Bridge oder ihrem Bond: ${list}`,
      dark: (names) => `Hatte vorher eine Verbindung und jetzt keine: ${names}`,
    },
    finish: {
      text: 'Die Planung hat jetzt die neuen Namen. Sieh noch einmal nach, was die alten verwenden kann: Firewall-Regeln des Rechenzentrums, eigene Skripte und die Überwachung.',
      tidy: 'Wenn alles stimmt, entfernt das die Kopie für den Weg zurück und das Skript. Danach gibt es keinen einfachen Weg zurück mehr:',
      skipped: (hosts) => `Ausgelassen, ihre Karten behalten also die alten Namen: ${hosts}`,
      done: 'Abschliessen',
    },
    giveUp:
      'Die fertigen Server behalten ihre neuen Namen. Ist einer vorbereitet, aber nicht neu gestartet, nimm das zuerst mit dem Skript zurück. Das bringt den Cluster wieder in den Stand von vorher:',
    script: {
      head: (host) =>
        `StrataProx: neue Namen für die Netzwerkkarten von ${host}, mit dem Werkzeug von Proxmox.`,
      usage: {
        look: 'schaut nur',
        apply: 'bereitet die neuen Namen vor; sie gelten nach einem Neustart',
        undo: 'nimmt sie zurück, vor oder nach dem Neustart',
        done: 'entfernt die Kopie für den Weg zurück und dieses Skript',
      },
      cards: 'Alter Name, neuer Name und Adresse jeder Karte.',
      peers: 'Wen der Server nach dem Neustart sucht.',
      linkOf:
        'Dateien, die eine Karte schon benennen, nach ihrer Adresse oder mit dem neuen Namen.',
      wordComment:
        'Dateien, die das Werkzeug nicht oder nur halb ändert: Das Netz käme nicht hoch.',
      mentionsComment:
        'Wo die alten Namen sonst noch stehen: Nichts geht kaputt, aber niemand ändert es.',
      pipeComment: 'Ohne Terminal fragt das Werkzeug nicht.',
      verifyComment:
        'Nicht glauben, nachsehen: jede Karte benannt, kein alter Name mehr, wo es zählt.',
      appliedComment:
        'Vor dem Neustart angewendet: Die alten Namen sind noch da, nur die Datei war voraus.',
      watchComment: 'Nach dem Neustart: Jemand antwortet, oder die alten Namen kommen zurück.',
      plan: 'Neue Namen auf %s:',
      otherHost: 'Das ist %s, und das Skript ist für %s.',
      root: 'Das braucht root.',
      noTool: 'pve-network-interface-pinning fehlt. Es kommt mit Proxmox VE 9.',
      waiting:
        'Änderungen am Netz warten schon: %s. Wende sie zuerst unter System -> Netzwerk an oder verwirf sie.',
      noCard: '%s ist nicht da.',
      otherCard:
        '%s ist eine andere Karte als die mit der Adresse %s. Lass StrataProx den Server neu lesen.',
      virtual:
        '%s ist eine virtuelle Funktion einer anderen Karte; das Werkzeug kann sie nicht benennen.',
      taken: 'Eine andere Karte heisst %s.',
      pinned: '%s oder der neue Name ist schon festgelegt: %s',
      elsewhere:
        '%s steht in Dateien, die das Werkzeug nicht vollständig ändert: %s Ändere es dort von Hand, oder lass diesen Server aus.',
      good: 'Nichts steht im Weg.',
      net: 'Das Gateway oder ein anderer Server antwortet. Antwortet innert %s Minuten nach dem Neustart keiner, kommen die alten Namen zurück.',
      noNet:
        'Weder das Gateway noch ein anderer Server antwortet auf einen Ping. Nichts brächte also die alten Namen zurück. Bleib an der Konsole.',
      mentions: 'Diese verwenden auch einen alten Namen. Ändere sie nach dem Neustart von Hand:',
      already:
        'Die neuen Namen sind schon vorbereitet. Starte neu, oder nimm sie zurück mit: %s  Wenn alles fertig ist: %s',
      nothingDone: 'Nichts wurde geändert.',
      toolFailed: 'Das Werkzeug hat %s nicht angenommen. Alles wird zurückgenommen.',
      noLink: 'Keine Datei legt %s fest.',
      stillThere: '%s steht noch in %s.',
      notThere: '%s fehlt in %s.',
      differences: 'Das ändert sich an den Einstellungen des Netzes:',
      unit: 'StrataProx: nimmt die alten Namen der Netzwerkkarten zurück, wenn niemand erreichbar ist',
      prepared: 'Vorbereitet. Die neuen Namen gelten nach einem Neustart: Starte jetzt neu.',
      dont: 'Wende bis dahin die Einstellungen des Netzes und das SDN nicht an und verwirf sie nicht.',
      nothingToUndo: 'Es gibt nichts zurückzunehmen.',
      changedSince:
        '%s wurde seither geändert, darum wurde nichts zurückgenommen. Die Datei von vorher ist %s',
      undone: 'Zurückgenommen. Die Namen bleiben, wie sie waren.',
      undoneRestart: 'Zurückgenommen. Starte neu, dann haben die Karten wieder ihre alten Namen.',
      reached: 'Das Netz ist da.',
      notReached: 'Niemand antwortet. Die alten Namen kommen zurück.',
      notRestarted:
        'Der Server wurde noch nicht neu gestartet. Starte ihn neu, oder nimm die Namen mit --undo zurück.',
      finished: 'Aufgeräumt.',
    },
  },
  restore: {
    title: 'Wiederherstellung testen',
    intro:
      'Ein Backup ist nur etwas wert, wenn es sich wiederherstellen lässt. Hier holst du einen Gast neben sich selbst zurück, ohne Netzwerk, schaust, ob er funktioniert, und löschst die Kopie wieder. Der Gast selbst läuft weiter.',
    section: 'Wiederherstellungstest',
    sectionText: 'Ob sich die Backups wirklich wiederherstellen lassen, ein Gast nach dem anderen.',
    start: 'Die nächste testen',
    goOn: 'Mit dem Test weitermachen',
    running: (name) => `Ein Test ist offen: ${name}`,
    count: (n, of) =>
      n === 0
        ? `Noch keiner der ${of} VMs und Container wurde getestet.`
        : `${n} von ${of} VMs und Containern kamen in einem Test zurück.`,
    noGuests: 'Kein Gast mit einem Backup ist bekannt. Lies zuerst die Server.',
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
        title: 'Wähl den Gast zum Wiederherstellen',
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
      damaged:
        'Der Backupserver hat darin einen Schaden gefunden. Mach vor dem Test ein neues Backup.',
      tested: (day) => `zuletzt getestet am ${day}`,
      failed: (day) => `klappte am ${day} nicht`,
      suggested: 'Vorgeschlagen',
      more: (n) => `${n} weitere zeigen`,
      storage: 'Wohin die Kopie kommt',
      storageHint: (gb) => `Während des Tests braucht sie Platz für etwa ${gb} GB.`,
      volume: 'Name des Backups',
      volumeHint:
        'Welche Backups es gibt, sagt das letzte Lesen nicht. Such sie; die erste Spalte ist der Name:',
      volumeKnown: 'Das neuste. Ein anderes geht auch.',
      volumeBad: 'Er sieht so aus: pbs1:backup/vm/100/2026-12-20T01:00:05Z',
      noRoom: (gb, host) =>
        `Kein Server hat ${gb} GB RAM frei, auch ${host} nicht. Wähl einen kleineren Gast, oder gib der Kopie weniger Speicher, bevor sie startet.`,
      go: 'Test beginnen',
    },
    restore: {
      text: (id) => `Die Kopie bekommt die Nummer ${id}, die niemand hat.`,
      app: 'StrataProx stellt sie wieder her, zieht ihre Netzwerkkabel, nimmt ihr Hardware und Ordner des Servers weg und benennt sie als Test. Es startet sie nicht.',
      backNote:
        'Ist die Kopie schon da und du willst einen anderen Gast, lösch zuerst die Kopie: Das macht „Test aufgeben“.',
      isolateTitle: 'Danach, bevor sie startet: abschotten',
      isolate:
        'Das zieht ihre Netzwerkkabel und nimmt ihr die Hardware und die Ordner des Servers weg, damit die Kopie weder den echten Gast noch seine Daten berühren kann. Und es benennt sie als Test.',
      check:
        'Der letzte Befehl zeigt ihre Einstellungen. Jede Zeile, die mit net beginnt, muss mit link_down=1 enden.',
      minutes: 'Minuten, die es dauerte',
      measured: (n) => `Das Zurückspielen dauerte ${n} Min.`,
      minutesHint: 'Freiwillig. Gut zu wissen für den Tag, an dem es zählt.',
      doneByHand: 'Ich habe sie von Hand wiederhergestellt und abgeschottet',
      done: 'Wiederhergestellt und abgeschottet',
      there: 'Die Kopie ist jetzt da und vom Netzwerk getrennt. Weiter mit dem nächsten Schritt.',
    },
    look: {
      text: 'Starte sie, öffne ihre Konsole in Proxmox VE und melde dich an.',
      points:
        'Kommt sie bis zur Anmeldung? Sind die Dateien oder Einträge von gestern da? Laufen ihre Dienste, abgesehen von dem, was das Netzwerk braucht?',
      ask: 'Diese Befehle fragen die Kopie ohne Netzwerk:',
      agent: 'Sie funktionieren nur, wenn der QEMU Guest Agent darin läuft.',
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
      sure: (id, host) =>
        `StrataProx hat die Kopie ${id} auf ${host} nicht gelöscht. Ist sie wirklich weg? Sonst braucht sie Platz, und ein Backup-Job für alle Gäste nimmt sie mit.`,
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
    text: 'Wer in Proxmox VE was darf und was seine Firewall durchlässt, Stand des letzten Lesens. StrataProx bewahrt beides auf, damit es nach einem Verlust zurückkommt. Passwörter, zweite Faktoren und die Werte von API-Tokens hat es nie.',
    oldScript:
      'Das letzte Lesen sagt es nicht, weil das Sammelskript auf dem Server ein älteres ist. Richte die Verbindung unter „Verbindungen“ neu ein oder lies mit dem aktuellen Skript aus.',
    accounts: (n, admins) =>
      `${n === 1 ? '1 Konto oder Token' : `${n} Konten und Tokens`}, ${n === 1 && admins === 1 ? 'es darf' : admins === 1 ? 'eines davon darf' : `${admins} davon dürfen`} alles`,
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

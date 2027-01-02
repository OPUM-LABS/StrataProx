// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../types.ts';
import type { selfBackup as en } from '../en/selfBackup.ts';

export const selfBackup: Translation<typeof en> = {
  title: 'Backup von StrataProx',
  intro:
    'Alles, was StrataProx weiss, in einer verschlüsselten Datei: Projekte, Verbindungen, Personen und Einstellungen. Das ist nicht das Backup deiner VMs.',
  onlyAdmin: 'Nur ein Administrator kann StrataProx sichern.',
  loading: 'Einen Moment …',
  needPassphrase: 'Leg zuerst die Passphrase fest: Ohne sie wird nichts gesichert.',
  working: {
    making: 'Ein Backup wird erstellt und zurückgelesen.',
    opening: 'Das Backup wird geöffnet.',
    restoring: 'Das Backup wird zurückgespielt.',
    copying: 'Ein Backup wird kopiert.',
  },
  problem: {
    last: (at) => `Das geplante Backup vom ${at} hat nicht geklappt`,
    copy: (at) => `Die Kopie vom ${at} hat nicht geklappt`,
    again:
      'StrataProx versucht es von selbst noch einmal. „Jetzt sichern“ zeigt sofort, ob es wieder geht.',
  },
  problems: {
    folder: 'Der Ordner der Backups ist nicht da, oder StrataProx darf nicht hineinschreiben.',
    room: 'Im Ordner der Backups ist zu wenig Platz.',
    check:
      'Das Backup wurde geschrieben, liess sich aber nicht zurücklesen. Schau nach der Disk, auf der es liegt.',
    failed: 'Etwas Unerwartetes ging schief. Das Protokoll des Containers sagt mehr.',
    files:
      'Die Dateien der Kunden sind nicht dabei: Ihr Ordner ist nicht da. Ist es eine Netzwerk-Freigabe, schau, ob sie eingehängt ist. Alles andere ist gesichert.',
    unreachable: 'Der andere Computer antwortet nicht.',
    hostKey:
      'Der andere Computer zeigt einen anderen Fingerabdruck als den bestätigten. Wurde er neu installiert, richte ihn hier noch einmal ein.',
    denied: 'Der andere Computer lässt StrataProx nicht mehr herein.',
    copy: 'Der andere Computer hat die Datei nicht angenommen. Schau nach seinem freien Platz und den Rechten des Ordners.',
  },
  message: {
    title: 'Das Backup von StrataProx hat nicht geklappt',
    text: 'Du findest es in StrataProx unter Einstellungen → Backup von StrataProx.',
  },
  notice: 'Das Backup von StrataProx hat nicht geklappt',
  toBackup: 'Zum Backup',
  passphrase: {
    title: 'Passphrase',
    text: 'Jedes Backup ist damit verschlüsselt, denn die Schlüssel zu deinen Servern und alle Logins sind darin. StrataProx behält sie nicht. Ohne sie kann niemand ein Backup öffnen, auch du nicht: Schreib sie auf und bewahre sie ausserhalb von StrataProx auf.',
    since: (at) => `Festgelegt am ${at}.`,
    label: 'Passphrase',
    hint: (min) => `Mindestens ${min} Zeichen.`,
    repeat: 'Wiederholen',
    different: 'Die beiden sind nicht gleich.',
    suggest: 'Eine vorschlagen',
    noted: 'Ich habe sie ausserhalb von StrataProx aufgeschrieben',
    set: 'Passphrase festlegen',
    change: 'Eine andere Passphrase festlegen',
    changeText:
      'Sie gilt für neue Backups. Die vorhandenen öffnen sich nur mit der Passphrase, mit der sie erstellt wurden. Behalte die alte also so lange wie sie.',
    done: 'Die Passphrase ist festgelegt. Neue Backups werden damit verschlüsselt.',
    doneFirst: (at) =>
      `Die Passphrase ist festgelegt. Ab jetzt sichert sich StrataProx jede Nacht um ${at} selbst.`,
  },
  schedule: {
    title: 'Geplantes Backup',
    text: 'Jede Nacht, mit allem darin. War StrataProx ausgeschaltet, wird es nachgeholt.',
    off: 'Noch wird nichts von selbst gesichert.',
    on: 'Jede Nacht sichern',
    at: 'Um',
    keep: 'Wie viele Backups behalten',
    last: 'Neueste Backups',
    lastHint: 'Jede Nacht entsteht eines.',
    weeks: 'Dazu eines pro Woche, für',
    weeksUnit: 'Wochen',
    months: 'Dazu eines pro Monat, für',
    monthsUnit: 'Monate',
    atMost: (n) =>
      `Höchstens ${n} geplante Backups. Ältere werden gelöscht. Was du von Hand erstellst, bleibt, bis du es löschst.`,
    folder: 'Ordner',
    folderHint:
      'Auf dem Computer oder im Container, in dem StrataProx läuft. Leer: neben seinen Daten.',
    sameDisk:
      'Die Backups liegen auf derselben Disk wie die Daten und gehen mit ihnen verloren. Wähl einen Ordner auf einer anderen Disk oder unten eine Kopie auf einem anderen Computer.',
    free: (size) => `${size} frei.`,
    beside: (n, all, size) =>
      n === all
        ? `${all === 1 ? 'Die Datei' : `Die ${all} Dateien`} der Kunden (${size}) ${all === 1 ? 'liegt' : 'liegen'} verschlüsselt neben den Backups, im Ordner „files“, je einmal. Bewahr beides immer zusammen auf. Ein Backup von Hand hat sie in sich.`
        : `${n} von ${all} Dateien der Kunden (${size}) liegen verschlüsselt neben den Backups, im Ordner „files“. Die anderen folgen heute Nacht. Ein Backup von Hand hat sie in sich.`,
    save: 'Speichern',
    saved: 'Gespeichert.',
    last_ok: (at) => `Letztes geplantes Backup: ${at}.`,
    none: 'Das erste folgt heute Nacht.',
  },
  parts: {
    projects: {
      title: 'Projekte und Kunden',
      text: 'Mit ihren älteren Versionen und den gelöschten.',
    },
    files: {
      title: 'Dateien der Kunden',
      text: 'Was bei Kunden und Projekten abgelegt ist. Damit wird dieses Backup grösser.',
    },
    connections: {
      title: 'Verbindungen',
      text: 'Die Server, die StrataProx liest, mit jeder behaltenen Nacht, und sein Schlüssel.',
    },
    people: { title: 'Personen', text: 'Wer sich anmelden kann, mit den Rechten.' },
    settings: { title: 'Einstellungen', text: 'Mail und Meldungen, Zertifikat, Logo, Zeiten.' },
    log: { title: 'Protokoll', text: 'Wer was gemacht hat.' },
    deployments: {
      title: 'Offene Bereitstellungen',
      text: 'Server, die gerade eingerichtet werden.',
    },
  },
  make: {
    title: 'Jetzt sichern',
    text: 'Es bleibt, bis du es löschst.',
    what: 'Was hineinkommt',
    all: 'Alles',
    allText: 'Am besten für den Tag, an dem alles weg ist.',
    some: 'Nur, was ich wähle',
    someText: 'Einzelne Teile, Kunden oder Projekte.',
    projects: 'Welche Projekte',
    everyProject: 'Alle',
    chosen: 'Ausgewählte',
    onlyUsed:
      'Mit ausgewählten Projekten kommen nur die Verbindungen hinein, die sie verwenden, ohne den Schlüssel, der alle Server liest.',
    button: 'Backup erstellen',
    done: (name) => `Das Backup ist erstellt und wurde zurückgelesen: ${name}`,
    cancel: 'Abbrechen',
  },
  files: {
    title: 'Backups',
    none: 'Es gibt noch keines.',
    upload: 'Aus einer Datei zurückspielen …',
    uploadText: 'Ein Backup von einem anderen StrataProx oder eines, das du heruntergeladen hast.',
    kinds: {
      auto: 'geplant',
      manual: 'von Hand',
      restore: 'vor einem Zurückspielen',
      update: 'vor einem Update',
      upload: 'hinzugefügt',
    },
    all: 'alles',
    some: 'ausgewählte Projekte',
    otherPassphrase: (at) => `Öffnet sich mit der Passphrase vom ${at}`,
    damaged: 'Nicht lesbar: Es ist beschädigt oder nicht ganz.',
    restore: 'Zurückspielen …',
    download: 'Herunterladen',
    remove: 'Löschen',
    removeConfirm: (at) => `Das Backup vom ${at} löschen? Das lässt sich nicht rückgängig machen.`,
    more: (n) => `Alle ${n} zeigen`,
  },
  target: {
    title: 'Kopie auf einem anderen Computer',
    text: 'Nach jedem Backup kopiert StrataProx es per SFTP auf ein NAS oder einen beliebigen Computer mit SSH. Die Dateien sind verschlüsselt, dort kann sie niemand lesen.',
    none: 'Noch wird keine Kopie gemacht.',
    address: 'Name oder Adresse',
    addressHint: 'Mit :Port, wenn es nicht 22 ist.',
    user: 'Konto dort',
    folder: 'Ordner dort',
    folderHint: 'Von dort aus gesehen, wo das Konto beginnt. Fehlt er, wird er erstellt.',
    look: 'Weiter',
    fingerprint:
      'Er zeigt diesen Fingerabdruck. Vergleiche ihn mit dem auf jenem Computer, damit niemand dazwischen steht:',
    password: 'Passwort des Kontos, einmalig',
    passwordHint:
      'Damit legt StrataProx seinen Schlüssel dort ab und behält es nicht. Der Schlüssel kann nur Dateien übertragen.',
    byHand: 'Ohne das Passwort: Füge diese Zeile dort in ~/.ssh/authorized_keys des Kontos ein.',
    save: 'Er ist gleich: einrichten und kopieren',
    on: (user, address, folder) => `Nach ${user}@${address}, Ordner ${folder}.`,
    ok: (at) => `Letzte Kopie: ${at}.`,
    never: 'Noch wurde nichts kopiert.',
    now: 'Jetzt kopieren',
    copied: 'Alle Backups sind auf dem anderen Computer.',
    off: 'Kopie beenden',
    offConfirm: 'Die Backups nicht mehr dorthin kopieren? Was dort ist, bleibt.',
    change: 'Einen anderen einrichten',
    there: 'Nachsehen, was dort ist',
    onlyThere: (n) =>
      n === 0
        ? 'Alles, was dort ist, ist auch hier.'
        : `Nur dort: ${n === 1 ? '1 Backup' : `${n} Backups`}.`,
    fetch: 'Hierher holen',
  },
  restore: {
    title: 'Ein Backup zurückspielen',
    of: (at) => `Vom ${at}`,
    passphrase: 'Passphrase dieses Backups',
    passphraseSince: (at) => `Die, die am ${at} festgelegt wurde.`,
    open: 'Öffnen',
    openText: 'Es wird nur geöffnet und verglichen. Noch ändert sich nichts.',
    close: 'Schliessen, ohne zurückzuspielen',
    how: 'Was gilt für das, was hier und im Backup ist?',
    ways: {
      merge: {
        title: 'Behalten, was hier ist',
        text: 'Nur was hier fehlt, kommt zurück.',
      },
      overwrite: {
        title: 'Den Stand des Backups nehmen',
        text: 'Was in beiden ist, wird wie damals. Was nur hier ist, bleibt.',
      },
    },
    single: 'Unten kannst du jede Zeile ändern.',
    states: {
      new: 'fehlt hier',
      same: 'hier gleich',
      older: 'eine frühere Version der hiesigen',
      newer: 'eine spätere Version der hiesigen',
      different: 'hier anders',
      gone: 'hier seither gelöscht',
    },
    goneNote:
      'Was hier seither gelöscht wurde, ist nicht angehakt. Vielleicht wurde es absichtlich endgültig gelöscht, etwa weil ein Kunde gegangen ist.',
    projects: 'Projekte',
    here: (at) => `hier vom ${at}`,
    then: (at) => `im Backup vom ${at}`,
    take: {
      keep: 'Lassen, wie es ist',
      add: 'Zurückholen',
      backup: 'Das aus dem Backup nehmen',
      both: 'Beide behalten',
    },
    versionNote:
      'Nimmst du das aus dem Backup, bleibt das heutige unter den älteren Versionen des Projekts.',
    customers: 'Kunden',
    customersNote: 'Ein Kunde kommt mit seinen Projekten mit. Hier geht es um Name, Mail und Logo.',
    connections: 'Verbindungen',
    nights: (n) => (n === 1 ? '1 Nacht fehlt hier' : `${n} Nächte fehlen hier`),
    connectionHere: 'hier verbunden',
    addNights: 'Die fehlenden Nächte ergänzen',
    keys: {
      same: 'Sie antworten sofort.',
      take: 'StrataProx nimmt seinen Schlüssel aus dem Backup, darum antworten sie sofort.',
      other:
        'StrataProx hat heute einen anderen Schlüssel. Verbinde darum jede noch einmal mit dem Root-Passwort.',
    },
    people: 'Personen',
    peopleNote:
      'Wer sich heute hier anmelden kann, behält Passwort, Authenticator und Rechte von heute. Ein altes Passwort gilt daneben nie wieder.',
    personHere: 'ist hier, bleibt wie heute',
    personNew: 'heute nicht hier; vielleicht mit Absicht',
    invite: 'Neu einladen',
    login: 'Mit dem Login von damals',
    leaveOut: 'Weglassen',
    loginsNote: (at) =>
      `Noch kann sich sonst niemand hier anmelden, darum können die Logins vom ${at} zurückkommen. Lass weg, wer seither gegangen ist. Kennt jemand das Passwort von damals nicht mehr, lade die Person später neu ein.`,
    ownNote:
      'Dein eigener Login bleibt der, mit dem du jetzt angemeldet bist. Er ist ein anderer als zur Zeit des Backups: Ein Eintrag in der Authenticator-App und Wiederherstellungscodes von damals gelten nicht mehr.',
    settings: 'Einstellungen',
    setting: {
      zone: 'Zeitzone',
      night: 'Wann die Server gelesen werden',
      mail: 'Mailserver, mit dem Passwort von damals',
      channels: 'Andere Meldungen, mit ihren Tokens von damals',
      brand: 'Lizenz und Logo',
      start: 'Womit neue Projekte beginnen',
      holes: 'Suche nach Sicherheitslücken',
      certificate: 'Eigenes Zertifikat',
      plan: 'Zeitplan und Passphrase der Backups',
    },
    snippets: 'Snippets',
    snippetsText: (n) => (n === 1 ? '1 Snippet fehlt hier' : `${n} Snippets fehlen hier`),
    files: 'Dateien der Kunden',
    filesText: (n, size) => `${n === 1 ? '1 Datei fehlt' : `${n} Dateien fehlen`} hier, ${size}`,
    filesLost: (n) =>
      `${n === 1 ? '1 davon steht' : `${n} davon stehen`} in der Liste, ${n === 1 ? 'ist' : 'sind'} aber nirgends zu finden: weder im Ordner „files“ neben den Backups noch in der Kopie auf dem anderen Computer.`,
    log: 'Protokoll',
    logText: (n) => (n === 1 ? '1 Eintrag fehlt hier' : `${n} Einträge fehlen hier`),
    deployments: 'Offene Bereitstellungen',
    deploymentsNote: 'Sie kommen gesperrt zurück. Ihre eigene Passphrase öffnet sie.',
    nothing: 'Es ist nichts darin, was hier fehlt oder anders ist.',
    before: 'Zuerst erstellt StrataProx ein Backup vom jetzigen Stand, damit du zurück kannst.',
    button: 'Zurückspielen',
    buttonNone: 'Wähl zuerst etwas',
    confirm: (what) => `Das jetzt zurückspielen?\n\n${what}`,
    counts: {
      projects: (n) => (n === 1 ? '1 Projekt' : `${n} Projekte`),
      files: (n) => (n === 1 ? '1 Datei' : `${n} Dateien`),
      snippets: (n) => (n === 1 ? '1 Snippet' : `${n} Snippets`),
      connections: (n) => (n === 1 ? '1 Verbindung' : `${n} Verbindungen`),
      people: (n) => (n === 1 ? '1 Person' : `${n} Personen`),
      settings: (n) => (n === 1 ? '1 Einstellung' : `${n} Einstellungen`),
      customers: (n) => (n === 1 ? '1 Kunde' : `${n} Kunden`),
      deployments: (n) => (n === 1 ? '1 Bereitstellung' : `${n} Bereitstellungen`),
      log: 'das Protokoll',
    },
    copyName: (day) => `(Backup ${day})`,
    done: 'Das Backup ist zurückgespielt',
    doneText: (what) => `Zurückgekommen: ${what}.`,
    back: (name) => `Wie es vorher war, ist in ${name}.`,
    invited: 'Gib diese Codes weiter. Sie werden nur jetzt gezeigt:',
    invitedUntil: (at) => `Sie gelten bis ${at}, auf der Seite /join dieses StrataProx.`,
    failed: 'Das liess sich nicht zurückspielen:',
    failedPeople:
      'Personen: Die Änderung war inzwischen wieder gesperrt. Öffne das Backup noch einmal und wähl nur sie.',
    toProjects: 'Zu den Projekten',
    finish: 'Fertig',
  },
  lost: {
    title: 'StrataProx ging verloren, und du hast ein Backup davon?',
    go: 'Ein Backup zurückspielen',
  },
};

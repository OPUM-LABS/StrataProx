// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { service as en } from '../en/service.ts';
import type { Translation } from '../types.ts';

export const service: Translation<typeof en> = {
  signOut: 'Abmelden',
  leaving: {
    busy: 'Die letzten Änderungen werden gespeichert …',
    lost: (name) =>
      `${name}: was du eingegeben hast und jemand anders gleichzeitig geändert hat; du hast noch nicht geantwortet`,
    stays: (names) =>
      `Das hat StrataProx noch nicht, nur dieser Browser:\n\n${names.map((n) => `• ${n}`).join('\n')}\n\nEs bleibt in diesem Browser, wo es andere lesen können, die ihn benutzen. Es wartet hier, bis du dich selbst wieder anmeldest, auch wenn sich vorher jemand anderes anmeldet. Alle anderen Projekte werden aus diesem Browser entfernt.\n\nTrotzdem abmelden?`,
    noAnswer:
      'StrataProx antwortet nicht, darum kannst du jetzt nicht abgemeldet werden. Du bist weiterhin angemeldet, und deine Projekte sind noch in diesem Browser. Versuch es wieder, sobald es antwortet.',
  },
  signedOut: {
    title: 'Du bist abgemeldet',
    clear: 'In diesem Browser abmelden',
    text: 'Die Anmeldung ist abgelaufen, StrataProx wurde neu gestartet, oder die Administration hat deinen Zugriff geändert. Bis du dich neu anmeldest, wird nichts mehr gespeichert. Deine Projekte und was noch nicht gesendet wurde, sind weiterhin in diesem Browser, wo es andere lesen können, die ihn benutzen.',
    again: 'Neu anmelden',
  },
  activity: {
    title: 'Aktivität',
    close: 'Schliessen',
    waits: (n) => (n === 1 ? '1 Frage' : `${n} Fragen`),
    needs: (n) => (n === 1 ? '1 braucht dich' : `${n} brauchen dich`),
    news: (n) => (n === 1 ? '1 neu, nichts zu tun' : `${n} neu, nichts zu tun`),
    markRead: 'Als gelesen markieren',
    markOne: (what) => `Als gelesen markieren: ${what}`,
    markAll: 'Alle als gelesen markieren',
    isNew: 'Neu',
    notices: {
      outdated: (name) => `${name}: das Sammelskript ist zu alt`,
      outdatedText:
        'Richte die Verbindung neu ein, dann kannst du hier wieder lesen. Das nächtliche Lesen geht weiter.',
      update: (name) => `${name}: Es gibt eine Aktualisierung für das Skript`,
      version: 'Es gibt ein neueres StrataProx',
      unread: (name) => `${name} liess sich nicht lesen`,
      unsent: (name) => `Die letzte Nachricht kam nicht an: ${name}`,
      today: (n) =>
        n === 1
          ? 'Das letzte Lesen fand etwas, das jemand ansehen muss'
          : `Das letzte Lesen fand ${n} Dinge, die jemand ansehen muss`,
      toToday: 'Zu „Heute“',
      email: 'E-Mail',
      unsentText: 'StrataProx versucht es nach dem nächsten nächtlichen Lesen wieder.',
      toSettings: 'Zu den Einstellungen',
    },
    runs: (n) => (n === 1 ? '1 läuft' : `${n} laufen`),
    none: 'Nichts läuft.',
    noneText:
      'Was eine Weile dauert, steht hier, egal auf welcher Seite du es startest. Du kannst solange eine andere Seite öffnen.',
    groups: {
      notices: 'Braucht dich',
      waiting: 'Wartet auf dich',
      running: 'Läuft',
      finished: 'Fertig in den letzten 24 Stunden',
      others: 'In anderen Projekten',
    },
    since: (time) => `seit ${time}`,
    answer: 'Antworten',
    show: 'Zeigen',
    clear: 'Leeren',
    hide: (what) => `Aus der Liste nehmen: ${what}`,
    connect: (host) => `${host} verbinden`,
    isoAgain: (host) => `${host} ist wieder vom ISO gestartet`,
    fromDisk: (host) => `Die Maschine für ${host} ist von ihrer Disk gestartet`,
    from: {
      connections: 'Verbindungen',
      security: 'Sicherheit',
      deployment: 'Bereitstellungsplan',
      guests: 'VMs & Container',
      backup: 'Backup von StrataProx',
      operation: 'Betrieb',
    },
    script: (host, step, real) => `${host}: ${step}${real ? '' : ' (schaut nur)'}`,
    steps: {
      check: 'Prüfung',
      setup: 'Einrichtungsskript',
      cluster: 'Cluster-Skript',
      join: 'dem Cluster beitreten',
      read: 'lesen',
      backup: 'Skript des Backup-Servers',
      disks: 'Disks leeren',
      restore: 'Gäste zurückholen',
    },
    asks: {
      disks: 'Es fragt, welche Disks geleert werden.',
      erase: 'Es fragt, ob Disks gelöscht werden dürfen.',
      secret: 'Es fragt nach einem Passwort.',
      password:
        'Er kennt StrataProx noch nicht. Gib einmal sein root-Passwort ein, dann geht es von selbst weiter.',
      disk: 'Installiert wurde noch nichts: Unter seiner Adresse antwortet etwas Älteres. In seiner Karte steht, wie es weitergeht.',
      iso: 'Entferne dort das ISO oder den USB-Stick, oder stell die Disk in der Boot-Reihenfolge an die erste Stelle. Dann geht es von selbst weiter.',
      unlock:
        'Der Schlüssel der Bereitstellung ist gesperrt. Das Skript läuft dort weiter, aber StrataProx kann ihm nicht folgen.',
    },
    what: {
      read: {
        stopped: (name) => `Das Lesen von ${name} wurde angehalten`,
        running: (name) => `${name} wird gelesen`,
        done: (name) => `${name} wurde gelesen`,
        failed: (name) => `${name} liess sich nicht lesen`,
      },
      readOnce: {
        stopped: (name) => `Das Lesen des Clusters von ${name} wurde angehalten`,
        running: (name) => `Der Cluster von ${name} wird gelesen`,
        done: (name) => `Der Cluster von ${name} wurde gelesen`,
        failed: (name) => `Der Cluster von ${name} liess sich nicht lesen`,
      },
      backup: {
        running: () => 'StrataProx wird gesichert',
        done: () => 'StrataProx wurde gesichert',
        failed: () => 'StrataProx wurde nicht gesichert',
      },
      backupCopy: {
        running: (name) => `Die Backups werden nach ${name} kopiert`,
        done: (name) => `Die Backups wurden nach ${name} kopiert`,
        failed: (name) => `Die Backups wurden nicht nach ${name} kopiert`,
      },
      restore: {
        running: () => 'Ein Backup von StrataProx wird zurückgespielt',
        done: () => 'Ein Backup von StrataProx wurde zurückgespielt',
        failed: () => 'Das Backup von StrataProx wurde nicht zurückgespielt',
      },
      oldVms: {
        running: (name) => `Liest die VMs von ${name}`,
        done: (name) => `Die VMs von ${name} sind gelesen`,
        failed: (name) => `Die VMs von ${name} liessen sich nicht lesen`,
      },
      connect: {
        running: (name) => `Anmeldung an ${name}`,
        done: (name) => `An ${name} angemeldet`,
        failed: (name) => `${name} liess sich nicht einrichten`,
      },
      security: {
        running: (name) => `Suche nach Lücken auf ${name}`,
        done: (name) => `Lücken verglichen: ${name}`,
        failed: (name) => `Lücken nicht verglichen: ${name}`,
      },
      isoDownload: {
        running: (name) => `${name} wird heruntergeladen`,
        done: (name) => `${name} wurde heruntergeladen`,
        failed: (name) => `${name} wurde nicht heruntergeladen`,
      },
      isoUpload: {
        running: () => 'Ein ISO wird übernommen',
        done: (name) => `${name} wurde übernommen`,
        failed: () => 'Das ISO wurde nicht übernommen',
      },
      isoBuild: {
        running: () => 'Das ISO für die Installation wird gebaut',
        done: () => 'Das ISO für die Installation ist bereit',
        failed: () => 'Das ISO für die Installation wurde nicht gebaut',
      },
      guest: {
        running: (name) => `${name} wird erstellt`,
        done: (name) => `${name} wurde erstellt`,
        failed: (name) => `${name} wurde nicht erstellt`,
      },
      round: {
        running: (host) => `Arbeit auf ${host}`,
        done: (host) => `Schritt auf ${host} erledigt`,
        failed: (host) => `Schritt auf ${host} nicht erledigt`,
      },
      preview: {
        running: (name) => `${name} wird vorbereitet`,
        failed: (name) => `${name} liess sich nicht vorbereiten`,
      },
      install: {
        running: (name) => `Proxmox VE wird auf ${name} installiert`,
        done: (name) => name,
        failed: (name) => name,
      },
      machine: {
        running: (name) => `Welcher Server wird das? ${name}`,
        done: (name) => name,
        failed: (name) => name,
      },
      dhcp: {
        running: (card) => `Verteilt auf ${card} Adressen für die Installation`,
        done: (card) => card,
        failed: (card) => card,
      },
    },
  },
  reads: {
    foreign: {
      title: 'Ein anderer Cluster als der in diesem Projekt',
      read: 'Was gelesen wurde',
      own: 'Was dieses Projekt hat',
      cluster: (name) => `Cluster „${name}“`,
      cards: 'Die Namen sind gleich, aber keine einzige Netzwerkkarte: Es sind andere Maschinen.',
      text: 'Übernimmst du es, ersetzt es, was StrataProx von diesen Servern weiss. Sicherheit, Betrieb und das nächtliche Lesen handeln dann vom anderen Cluster.',
      leave: 'Nicht übernehmen',
      take: 'Er gehört hierher, übernehmen',
      stays:
        'Übernimmst du es nicht, ändert sich in diesem Projekt nichts. Ein verbundener Server bleibt unter „Verbindungen“, wo ihn das richtige Projekt übernehmen kann.',
    },
    stop: 'Anhalten',
    stopOf: (name) => `Lesen von ${name} anhalten`,
    stoppedAt: (at) => `Angehalten: ${at}. Was zuletzt gelesen wurde, bleibt.`,
    title: 'Server lesen',
    text: 'Das Lesen ändert nichts an ihnen.',
    at: (when) => `Gelesen am ${when}`,
    never: 'Noch nicht gelesen',
    settingUp: 'StrataProx richtet diese Server gerade ein und liest sie von selbst.',
    servers: 'Die Server dieses Projekts lesen',
    devices: (n) => (n === 1 ? '1 andere Maschine' : `${n} andere Maschinen`),
    other: 'Anderer Weg',
    connections: 'Verbindungen',
    connectionsText:
      'Was StrataProx liest oder woran es dich erinnert: die Server, der Backup-Server, NAS, Firewalls und andere Geräte.',
    serversTitle: 'Server und Backup-Server',
    serversText: 'StrataProx liest sie über SSH. Es ändert nichts an ihnen.',
    nightly: (at) =>
      `Sie werden auch jede Nacht um ${at} gelesen. Wann, und was sich geändert hat:`,
    onlyHosted: 'Nur im selbst betriebenen StrataProx',
    onlyHostedText:
      'Diese Version im Browser hat keine Verbindung zu deinen Servern. Hier liest du sie von Hand mit dem Sammelskript.',
    connectText:
      'Am besten verbindest du einen Server. StrataProx liest dann alle mit einem Klick aus und jede Nacht von selbst.',
    once: 'Einmal mit dem root-Passwort lesen, ohne verbunden zu bleiben',
    byHand: 'Von Hand mit dem Skript lesen',
    close: 'Schliessen',
    outdated:
      'Das Sammelskript auf dem Server ist zu alt. Richte es neu ein, bevor du wieder liest.',
    away: (host) =>
      `${host} antwortet noch nicht: Er ist für die Arbeit an ihm aus, und StrataProx liest über ihn. Es fragt von selbst weiter, bis ${host} zurück ist.`,
    toConnection: 'Zur Verbindung',
    mayBeDown:
      'Vielleicht ist genau dieser Server ausgefallen: Dann weiss StrataProx auch von den anderen nichts. Schau auf seinen Bildschirm, und lass StrataProx einen anderen fragen:',
    undecided: (n) =>
      `${n === 1 ? '1 Server wurde' : `${n} Server wurden`} für die Planung gelesen. Sieh dir an, was abweicht, und entscheide, was du übernimmst.`,
    decide: 'In der Planung zeigen',
  },
  reading: {
    scriptState: {
      current: (at) => `Skript auf dem Server: aktuell, geprüft am ${at}`,
      key: (at) => `Schlüssel auf dem Gerät: so, wie ihn diese Version braucht, geprüft am ${at}`,
      update: 'Skript auf dem Server: Es gibt eine Aktualisierung',
      updateText:
        'Das Lesen geht wie bisher. Mit der Aktualisierung endet ein Lesen, das du stoppst, auch auf dem Server, und StrataProx kann jeden Teil des Skripts prüfen.',
      updateGo: 'Aktualisieren',
      updateAsk: 'Ein Administrator kann es hier aktualisieren.',
      unknown: 'Skript auf dem Server: bis zum nächsten Lesen nicht bekannt',
    },
    none: 'Noch ist kein Server dieses Projekts verbunden. In einem Cluster reicht einer: er liest die anderen mit.',
    backupHint:
      'Der Proxmox Backup Server lässt sich genauso verbinden. Dann sieht StrataProx auch, ob seine Datastores Platz haben, ob seine Jobs laufen und ob die Kopie an einem anderen Ort aktuell ist.',
    others: (n) => `Für andere Projekte verbunden (${n})`,
    othersText:
      'StrataProx liest auch diese Server, aber sie gehören anscheinend nicht zu diesem Projekt. Übernimm einen nur, wenn er ein Server dieses Clusters ist.',
    usedMore: 'auch von Projekten, die du nicht sehen darfst',
    alsoUsed: (projects) =>
      `Auch ${projects} nutzt diese Verbindung. Dort würde dann ebenfalls nichts mehr gelesen.`,
    usedBy: (projects) => `Verwendet von: ${projects}`,
    unused: 'Von keinem Projekt verwendet',
    take: 'Für dieses Projekt verwenden',
    takeConfirm: (address, name) =>
      `Ist ${address}${name ? ` (${name})` : ''} ein Server des Clusters in diesem Projekt? Was er liest, kommt ab jetzt in dieses Projekt.`,
    connect: 'Server verbinden',
    cancel: 'Abbrechen',
    now: 'Jetzt lesen',
    running: 'Wird gelesen …',
    use: 'Letzten Stand verwenden',
    remove: 'Entfernen',
    removeConfirm: (address) =>
      `${address} und den letzten Stand aus StrataProx entfernen? Der Schlüssel bleibt auf dem Server, bis du dort „bash /root/strataprox-reader.sh --remove“ ausführst.`,
    never: 'Noch nicht gelesen',
    lastBackup: (at, name) => `Backup-Server ${name}, gelesen ${at}`,
    last: (at, name, servers) => `${name}, ${servers} Server, gelesen ${at}`,
    someFailed: (n) =>
      `${n} Server des Clusters ${n === 1 ? 'konnte' : 'konnten'} nicht gelesen werden`,
    failedAt: (at) => `Versuch vom ${at} fehlgeschlagen:`,
    outdated:
      'Das Sammelskript auf diesem Server ist nicht das dieser Version. Ein Teil dessen, was es sagen könnte, fehlt deshalb.',
    outdatedNow:
      'Richte es unten neu ein, dann kannst du hier wieder lesen. Das nächtliche Lesen läuft weiter.',
    outdatedAsk:
      'Ein Administrator muss es neu einrichten, dann kannst du hier wieder lesen. Das nächtliche Lesen läuft weiter.',
    script: 'Lesen erlauben',
    checking: 'Wird geprüft …',
    connectText:
      'StrataProx meldet sich einmal mit dem Root-Passwort an und hinterlässt zwei Dinge auf dem Server: das Sammelskript und einen Schlüssel, der nur das Sammelskript starten kann. Danach liest es ohne Passwort, auch jede Nacht. Das Passwort wird nirgends aufbewahrt. In einem Cluster reicht ein Server, um alle zu lesen; ein zweiter hilft an dem Tag, an dem der erste ausfällt.',
    compareOn: 'Zum Vergleichen auf der Konsole des Servers ausführen:',
    connectGo: 'Verbinden und lesen',
    byHand: 'Oder selbst einen Block auf dem Server ausführen',
    byHandText:
      'Für Server, auf denen sich root nicht mit einem Passwort anmelden darf. Kopier den Block in eine Root-Shell des Servers; er hinterlässt dort dieselben zwei Dinge. Seine letzte Zeile zeigt den Fingerabdruck.',
    ranIt: 'Der Block lief dort, verbinden',
    ranItAgain: 'Der Block lief dort, neu lesen',
    repair: 'Neu einrichten',
    repairText:
      'Gib einmal das Root-Passwort des Servers ein. StrataProx bringt das aktuelle Sammelskript und seinen Schlüssel dorthin und liest ihn dann.',
    again: 'Neu lesen',
    removeText: (address) =>
      `Mit dem Root-Passwort von ${address} nimmt StrataProx auch seinen Schlüssel und das Sammelskript vom Server. In beiden Fällen werden die letzten Lesungen dieses Servers hier gelöscht; das Projekt bleibt.`,
    removeBoth: 'Entfernen, auch auf dem Server',
    removeOnly: 'Nur hier entfernen',
    printed: 'Das hat nicht geklappt. Das kam zurück:',
    address: 'Name oder Adresse',
    startIsBackup:
      'Eingetragen ist der Backup-Server der Planung, denn er ist noch nicht verbunden. Für einen anderen Server trag dessen Adresse ein.',
    addressHint: 'So, wie StrataProx ihn erreicht; mit :Port, falls SSH nicht 22 nutzt.',
    deniedWhy:
      'Er kann fehlen, obwohl er schon einmal dort war: Der Server wurde neu installiert, StrataProx neu eingerichtet, oder ein zweites StrataProx mit demselben Cluster verbunden. Nur das zuletzt verbundene behält seinen Schlüssel.',
    kinds: {
      hostKey:
        'der Server hat einen anderen Host-Schlüssel als den bestätigten. Wurde er neu installiert, verbinde ihn über „Server verbinden“ noch einmal; sein Verlauf bleibt. Sonst sitzt vielleicht jemand dazwischen.',
      denied: 'der Server nimmt den Schlüssel nicht an.',
      unreachable: 'keine Verbindung.',
      failed: 'das Sammelskript lief nicht bis zum Ende.',
      data: 'die Antwort ist keine Datei des Sammelskripts.',
    },
  },
  channels: {
    title: 'Nachrichten auf anderem Weg',
    intro:
      'Derselbe Bericht nach dem nächtlichen Lesen, ohne Mailserver: an Gotify, ntfy, Apprise, Slack, Discord oder eine eigene Adresse. Für dein eigenes Team, denn er handelt von allen Kunden.',
    add: 'Weg hinzufügen',
    first: 'Wohin?',
    kinds: {
      gotify: 'Gotify',
      ntfy: 'ntfy',
      apprise: 'Apprise',
      slack: 'Slack, Mattermost',
      discord: 'Discord',
      webhook: 'Webhook',
    },
    about: {
      gotify: 'Dein eigener Server, mit App fürs Telefon.',
      ntfy: 'Das öffentliche ntfy.sh oder dein eigener Server, mit App fürs Telefon.',
      apprise:
        'Deine eigene Apprise API gibt es an über hundert Dienste weiter, zum Beispiel Telegram, Teams oder Matrix.',
      slack: 'Ein „Incoming Webhook“ von Slack, Mattermost oder allem, was dasselbe annimmt.',
      discord: 'Ein Webhook eines Discord-Kanals.',
      webhook:
        'Irgendeine eigene Adresse, die JSON annimmt, zum Beispiel Home Assistant, n8n oder Node-RED.',
    },
    name: 'Name',
    nameHint: 'Damit du ihn wiedererkennst.',
    url: {
      gotify: 'Adresse des Gotify-Servers',
      ntfy: 'Adresse des ntfy-Servers',
      apprise: 'Adresse der Konfiguration',
      slack: 'Adresse des Webhooks',
      discord: 'Adresse des Webhooks',
      webhook: 'Adresse',
    },
    example: {
      gotify: 'https://gotify.example.lan',
      ntfy: 'https://ntfy.sh',
      apprise: 'https://apprise.example.lan/notify/strataprox',
      slack: 'https://hooks.slack.com/services/…',
      discord: 'https://discord.com/api/webhooks/…',
      webhook: 'https://ha.example.lan/api/webhook/…',
    },
    plain:
      'Ohne https können alle auf dem Weg die Nachricht und das Token lesen. Nur im eigenen Netz.',
    secretUrl: 'Wer diese Adresse hat, kann dort schreiben. Darum wird sie nicht mehr gezeigt.',
    topic: 'Topic',
    topicHint:
      'Buchstaben, Ziffern, - und _. Auf ntfy.sh liest mit, wer es errät: Nimm ein langes.',
    token: {
      gotify: 'Token der Anwendung',
      other: 'Token, falls nötig',
    },
    tokenHint:
      'StrataProx braucht es nachts ohne dich und behält es darum lesbar in seinem Datenordner. Nimm eines, das nur senden kann.',
    kept: 'gespeichert, leer lassen behält es',
    says: 'Was sie sagt',
    counts: 'Nur wie viel',
    all: 'Alles',
    countsHint:
      'Zum Beispiel „2 Probleme, 1 Aufgabe fällig“. Keine Namen von Servern oder Kunden verlassen dein Netz.',
    allHint: 'Mit den Namen von Servern, Gästen und Kunden. Am besten für einen eigenen Dienst.',
    save: 'Speichern',
    saved: 'Gespeichert. Schick jetzt eine Testnachricht.',
    cancel: 'Abbrechen',
    change: 'Ändern',
    remove: 'Entfernen',
    removeConfirm: (name) =>
      `Keine Nachrichten mehr an „${name}“ schicken? StrataProx vergisst die Adresse und das Token.`,
    test: 'Testnachricht senden',
    sent: (name) => `${name} hat die Testnachricht angenommen. Sieh nach, ob sie ankommt.`,
    lastOk: (at) => `Letzte Nachricht: ${at}`,
    lastBad: (at) => `Die Nachricht vom ${at} kam nicht an:`,
    never: 'Noch nichts gesendet',
    errors: {
      connect: 'Keine Verbindung.',
      certificate: 'Das Zertifikat gilt nicht für den Namen.',
      denied: 'StrataProx darf dort nicht schreiben: Das Token fehlt oder ist falsch.',
      notFound: 'Diese Adresse gibt es dort nicht. Ist sie vollständig?',
      refused: 'Die Nachricht wurde nicht angenommen.',
    },
    needsToken: 'Es braucht ein Token. Nach einer anderen Adresse musst du es neu eingeben.',
    invalid: 'Bitte prüf die Adresse, den Namen und das Topic.',
    text: {
      testTitle: 'StrataProx: Testnachricht',
      test: 'Das ist die Testnachricht von StrataProx. Sie kommt an, also stimmen die Einstellungen.',
    },
  },
  mail: {
    other:
      'Das ist der Morgenbericht von StrataProx. Dass eine Disk stirbt oder ein Backup misslingt, meldet Proxmox VE selbst im selben Moment:',
    otherGo: 'wer die Meldungen von Proxmox VE bekommt',
    here: 'Diese Meldungen kommen von Proxmox VE selbst, in dem Moment, in dem etwas passiert. Der Morgenbericht von StrataProx ist eine zweite E-Mail:',
    hereGo: 'in den Einstellungen einrichten',
    title: 'E-Mail nach dem nächtlichen Lesen',
    intro:
      'Freiwillig, für dein eigenes Team: Sie nennt alle Kunden. StrataProx schickt, was nicht stimmt, was fällig ist, was nach einem Verlust fehlen würde und was das Lesen erledigt hat. Einen Bericht nur über einen Kunden stellst du auf der Seite dieses Kunden unter Einstellungen ein.',
    setUp: 'E-Mail einrichten',
    host: 'Mailserver (SMTP)',
    port: 'Port',
    security: 'Verschlüsselung',
    none: 'Keine',
    noneHint:
      'Alle auf dem Weg können die E-Mail lesen. Nur für einen Mailserver im eigenen Netz; ohne Verschlüsselung ist kein Anmelden möglich.',
    certificate: 'Der Mailserver braucht ein Zertifikat, das für seinen Namen gilt.',
    user: 'Benutzername',
    userHint: 'Leer, wenn der Server E-Mails ohne Anmelden annimmt.',
    password: 'Passwort',
    passwordHint:
      'StrataProx braucht es nachts ohne dich und behält es darum lesbar in seinem Datenordner. Nimm ein Konto, das nur E-Mails senden kann.',
    kept: 'gespeichert, leer lassen behält es',
    from: 'Absender',
    to: 'Empfänger',
    addTo: 'Empfänger hinzufügen',
    toOf: (n) => `Empfänger ${n}`,
    removeTo: (to) => (to ? `${to} entfernen` : 'Dieses Feld entfernen'),
    toBad: 'Das ist keine E-Mail-Adresse.',
    refusedTo: (who) =>
      `Der Mailserver hat die E-Mail angenommen, aber nicht für: ${who}. Die anderen bekommen sie.`,
    noMailServer: 'Kein Mailserver? Nimm unten „Nachrichten auf anderem Weg“.',
    when: 'Wann',
    whenNew: 'Wenn etwas neu ist',
    whenAlways: 'Jede Nacht',
    whenNewHint: 'Was schon in der letzten E-Mail stand, löst keine weitere aus.',
    save: 'Speichern',
    saved: 'Gespeichert. Schick jetzt eine Test-E-Mail.',
    test: 'Test-E-Mail senden',
    sending: 'Bitte warten …',
    sent: 'Der Mailserver hat die Test-E-Mail angenommen. Sieh nach, ob sie ankommt.',
    off: 'Ausschalten',
    offConfirm: 'Die E-Mail ausschalten? StrataProx vergisst die Einstellungen und das Passwort.',
    lastOk: (at) => `Letzte E-Mail: ${at}.`,
    lastBad: (at) => `Die E-Mail vom ${at} wurde nicht gesendet:`,
    kinds: {
      connect: 'Keine Verbindung zum Mailserver.',
      certificate: 'Das Zertifikat des Mailservers gilt nicht für seinen Namen.',
      noTls: 'Der Mailserver bietet diese Verschlüsselung nicht an.',
      login: 'Der Mailserver nimmt den Benutzernamen oder das Passwort nicht an.',
      refused: 'Der Mailserver hat die E-Mail abgelehnt.',
      answer: 'Was dort antwortet, ist kein Mailserver.',
    },
    text: {
      subject: (wrong, due, ready) => {
        const parts = [
          wrong > 0 ? (wrong === 1 ? '1 Problem' : `${wrong} Probleme`) : '',
          due > 0 ? (due === 1 ? '1 Aufgabe fällig' : `${due} Aufgaben fällig`) : '',
          ready > 0
            ? ready === 1
              ? '1 offener Punkt für einen Verlust'
              : `${ready} offene Punkte für einen Verlust`
            : '',
        ].filter(Boolean);
        return `StrataProx: ${parts.join(', ') || 'alles in Ordnung'}`;
      },
      unread: 'Heute Nacht nicht gelesen:',
      problems: 'Nicht in Ordnung:',
      stalled: 'Begonnen und nicht fertig:',
      due: 'Fällig:',
      ready: 'Noch nicht bereit für einen Verlust:',
      done: 'Vom Lesen erledigt:',
      well: 'Alles in Ordnung, nichts ist fällig.',
      end: 'Mehr dazu in StrataProx, auf der Seite Betrieb.',
      testSubject: 'StrataProx: Test-E-Mail',
      testBody:
        'Das ist die Test-E-Mail von StrataProx. Sie kommt an, also stimmen die Einstellungen.\n',
    },
  },
  history: {
    title: 'Verlauf der Server',
    intro:
      'Ist ein Server verbunden, liest StrataProx sie jede Nacht aus und behält einen Stand pro Tag. Dieses Projekt übernimmt die Angaben seiner Server aus dem neusten; der Plan selbst bleibt, wie du ihn gemacht hast.',
    follows: 'Server dieses Projekts',
    none: 'Keine (nachts nicht aktualisiert)',
    others: 'Für andere Projekte verbunden',
    followsHint:
      'Verbunden unter „Betrieb → Verbindungen“. Die Angaben werden als neue Version gespeichert, so lässt sich jede Nacht unter den Versionen auf der Seite Projekte rückgängig machen.',
    noServers:
      'Mit StrataProx ist noch kein Server verbunden. Verbinde einen unter „Betrieb → Verbindungen“.',
    settings: 'Welche Server, wann sie gelesen werden und wie lange es bleibt',
    setText: (at, days) => `Jede Nacht um ${at}, ${days} Tage behalten`,
    schedule: 'Nächtliches Lesen',
    at: 'Uhrzeit',
    atHint: (zone) => `24 Stunden, in der Zeitzone von StrataProx: ${zone}.`,
    atTitle: 'Stunden und Minuten von 00:00 bis 23:59, zum Beispiel 14:30',
    useZone: (zone) => `${zone} verwenden`,
    keep: 'Behaltene Tage',
    keepHint: 'Von 7 bis 730.',
    save: 'Speichern',
    saved: 'Gespeichert.',
    loading: 'Der Verlauf wird geladen …',
    empty:
      'Noch ist kein Tag behalten. Der erste kommt mit dem nächsten Lesen, nachts oder mit „Jetzt lesen“.',
    days: (n: number, from: string) =>
      `${n} ${n === 1 ? 'Tag' : 'Tage'} behalten, der erste vom ${from}.`,
    ssds: 'SSDs',
    ssdsIntro:
      'Abnutzung, wie die SSD sie meldet, und was der Server pro Tag darauf geschrieben hat.',
    noSsds: 'Keine SSD dieser Server meldet ihre Abnutzung.',
    storages: 'Speicherplatz',
    fullIn: (when) => `voll ${when}`,
    wornOut: (when) => `verbraucht ${when}`,
    roles: {
      ceph: 'Ceph, auf allen Servern: für VMs, die wechseln dürfen',
      backup: 'Backup-Server',
      nas: 'NAS, für alle Server',
      system: 'Systemdisks dieses Servers, vom Installer angelegt',
      systemFiles: 'Ordner auf den Systemdisks, zum Beispiel für ISOs',
    },
    noStorages: 'Kein Speicher hat seinen Platz gemeldet.',
    disk: 'SSD',
    storage: 'Speicher',
    wear: 'Abnutzung',
    perDay: 'GB pro Tag',
    errors: 'Lesefehler',
    used: 'Belegt',
    shared: 'gemeinsam',
    since: (days: number) => `+${days} seit dem ersten Tag`,
    errorsGrew: (from: number, to: number) => `${from} → ${to}`,
    point: (day: string, value: string) => `${day}: ${value}`,
    changes: 'Was sich geändert hat seit',
    sinceDay: 'Tag',
    noChanges: 'Seither hat sich nichts geändert, was der Verlauf verfolgt.',
    findingsNew: 'Neue Befunde',
    findingsGone: 'Befunde, die weg sind',
    guestsAdded: 'Neue Gäste',
    guestsRemoved: 'Entfernte Gäste',
    guestsMoved: 'Verschobene Gäste',
    moved: (name: string, from: string, to: string) => `${name}: ${from} → ${to}`,
    versions: 'Versionen',
    version: (host: string, what: 'pve' | 'kernel', from: string, to: string) =>
      `${host}: ${what === 'pve' ? 'Proxmox VE' : 'Kernel'} ${from} → ${to}`,
    serversGone: 'Nicht mehr gelesene Server',
    serversNew: 'Seither gelesene Server',
    unreadable: 'Der Stand dieses Tages liess sich nicht öffnen.',
  },
  failures: {
    backupKey: 'Leg zuerst eine Passphrase für die Backups fest.',
    backupFolder:
      'StrataProx kann nicht in diesen Ordner schreiben. Er muss da sein, StrataProx gehören und ausserhalb seiner eigenen Daten liegen. In einem Container ist es ein Ordner des Containers.',
    backupBusy: 'Ein Backup oder ein Zurückspielen läuft gerade. Versuch es gleich noch einmal.',
    backupFile: 'Das ist kein Backup von StrataProx.',
    backupDamaged:
      'Dieses Backup ist beschädigt oder nicht ganz, darum wurde nichts daraus genommen.',
    backupNewer:
      'Dieses Backup stammt von einem neueren StrataProx. Aktualisiere zuerst dieses hier.',
    backupBefore:
      'Es wurde nichts zurückgespielt: Das Backup vom jetzigen Stand hat nicht geklappt, und ohne es gibt es keinen Weg zurück. Schau nach dem Platz und dem Ordner der Backups.',
    backupCopy:
      'Der andere Computer hat nicht wie erwartet geantwortet. Versuch es noch einmal oder richte ihn neu ein.',
    backupShell:
      'Das Passwort stimmt, aber der Schlüssel liess sich dort nicht ablegen. Füge die Zeile unten von Hand ein.',
    unlock: 'Passwort und Code sind noch einmal nötig.',
    inUse:
      'Ein anderes Projekt nutzt diese Verbindung noch. Lade die Seite neu, um zu sehen, welches.',
    address: 'Das ist kein Name und keine IPv4-Adresse.',
    otherHostKey:
      'Der Server zeigt einen anderen Fingerabdruck als den bestätigten. Wurde er neu installiert, verbinde ihn über „Server verbinden“ noch einmal.',
    stopped: 'Das Lesen wurde angehalten. Geändert wurde nichts.',
    noAnswer:
      'Unter dieser Adresse antwortet kein SSH-Server. Ist die Maschine eingeschaltet und installiert, und ist die Adresse in der Planung ihre eigene?',
    known:
      'Dieser Server ist schon verbunden. Ist er nicht in der Liste, schau unter „Für andere Projekte verbunden“.',
    numberKnown: 'Diese Nummer ist schon vergeben.',
    notFound: 'StrataProx kennt diesen Server nicht mehr.',
    busy: 'Auf diesem Server läuft schon etwas.',
    input: 'StrataProx nimmt das nicht an.',
    mailPassword: 'Gib das Passwort des Mailkontos ein.',
    licence:
      'Das ist keine Lizenz von StrataProx, oder etwas darin wurde geändert. Nimm die Datei genau so, wie du sie bekommen hast.',
    licenceEnded: 'Diese Lizenz ist abgelaufen. Frag nach einer neuen.',
    logo: 'Dieses Bild lässt sich nicht verwenden. Nimm ein PNG, JPG oder SVG, das nicht zu gross ist.',
    denied: 'Dazu fehlt dir das Recht. Die Administration kann es dir geben.',
    signedOut: 'Du bist abgemeldet. Seite neu laden, um dich wieder anzumelden.',
    offline: 'StrataProx antwortet nicht.',
    missing:
      'Dieses StrataProx hat diese Funktion nicht: Es gibt sie, wenn es mit einer Anmeldung läuft.',
    exists: 'Es gibt schon eine Bereitstellung. Diese zuerst beenden.',
    short: 'Die Passphrase braucht mindestens 12 Zeichen.',
    passphrase: 'Die Passphrase ist falsch.',
    dryFirst:
      'Zuerst den Probelauf machen. Er muss der letzte Lauf dieses Skripts sein, mit der Planung, wie sie jetzt ist.',
    answered: 'Diese Frage ist schon beantwortet, oder das Skript stellt sie nicht mehr.',
    closed: 'Der Schlüssel ist gesperrt. Zuerst die Passphrase eingeben.',
    differs:
      'Der Plan hat jetzt andere Server, Adressen oder einen anderen Clusternamen als beim Start. Diese Bereitstellung beenden und eine neue starten.',
    running:
      'Dieses Projekt beschreibt einen laufenden Cluster. Nur neue Server lassen sich einrichten.',
    addresses: 'Nicht jeder Server hat im Plan eine Management-Adresse.',
    password: 'Der Server nimmt dieses Passwort für root nicht an.',
    proxmox:
      'Das ist ein Proxmox-Server. Verbinde ihn unter „Verbindungen“ bei den Servern: Dort liest StrataProx mehr als seine Pakete.',
    rootLogin:
      'Der SSH-Server dort lässt niemanden als root herein, auch nicht mit einem Schlüssel. Erlaube es nur für Schlüssel, die einen einzigen Befehl starten können: Schreib `PermitRootLogin forced-commands-only` in /etc/ssh/sshd_config, lade den SSH-Server neu und versuch es noch einmal.',
    noIpFire: 'Das ist kein IPFire. Verbinde eine andere Linux-Maschine als solche.',
    noNas: 'Das ist weder ein Synology- noch ein QNAP-NAS. Verbinde es als Linux-Maschine.',
    trueNas:
      'Das ist ein TrueNAS. Es verwaltet die Schlüssel seiner Konten selbst: Wähl „TrueNAS“ und trag den Schlüssel dort ein.',
    noHome:
      'Dieses Konto hat auf dem NAS keinen eigenen Ordner, und dort muss der Schlüssel hin. Schalte ihn bei Synology ein: Systemsteuerung, Benutzer & Gruppe, Erweitert, Benutzer-Home-Dienst. Dann versuch es noch einmal.',
    homeOpen:
      'In den Ordner dieses Kontos dürfen auch andere schreiben, deshalb nimmt der SSH-Server keinen Schlüssel daraus. Melde dich dort mit diesem Konto an, führ `chmod 755 ~` aus und versuch es noch einmal.',
    version:
      'So sieht eine Version dieses Systems nicht aus. Trag sie ein, wie das NAS sie zeigt, mit der Nummer des Builds.',
    noSudo:
      'Dieses Konto bekommt dort mit seinem Passwort keine Root-Rechte. Nimm eines, das sudo verwenden darf, oder root, oder führ den Block selbst aus.',
    noPassword: 'Lege zuerst das Root-Passwort der installierten Server fest.',
    passwordUsed:
      'Ein Server wurde schon mit dem Root-Passwort installiert, darum bleibt es für die anderen gleich. Ändere es später auf den Servern.',
    taken: 'Diesem Server ist schon eine andere Maschine zugewiesen. Nimm diese zuerst zurück.',
    noTool:
      'Das ISO-Werkzeug von Proxmox ist in diesem Container nicht installiert. Es gibt es nur für 64-Bit-Intel/AMD; installiere StrataProx dort mit --deploy.',
    oldIso: 'Ein VLAN für das Installationsprogramm braucht ein Proxmox-VE-ISO 9.3 oder neuer.',
    overlap:
      'Die Bereitstellung eines anderen Projekts plant einen Server mit demselben Namen oder derselben Adresse. Beende jene zuerst, oder ändere hier Namen und Adressen.',
    overlapIn: (servers, name, orphan) =>
      orphan
        ? `${servers} sind in der Bereitstellung „${name}“ geplant, die zu keinem Projekt mehr gehört. Beende sie unter Projekte → „Bereitstellungen ohne Projekt“; ohne ihre Passphrase wähl dort „Beenden, ohne den Schlüssel zu entfernen“. Oder ändere hier Namen und Adressen.`
        : `${servers} sind in der Bereitstellung des Projekts „${name}“ geplant. Öffne dieses Projekt und beende dort seine Bereitstellung, oder ändere hier Namen und Adressen.`,
    noDhcp: 'dnsmasq ist nicht installiert. Führ install.sh --deploy nochmals aus.',
    dhcpTaken:
      'In diesem Netz antwortet schon ein anderer DHCP-Server. StrataProx startet dort keinen zweiten; das Installationsprogramm kann den vorhandenen nutzen.',
    dhcpRights:
      'StrataProx darf hier kein DHCP-Server sein. Führ install.sh --deploy nochmals aus, das erlaubt es; mit Docker nimm compose.host.yaml oder compose.macvlan.yaml.',
    noVsphere: 'Was dort antwortet, ist kein vCenter und kein ESXi-Host.',
    fileNewer:
      'Jemand anders hat diese Datei inzwischen geändert. Kopier, was du geschrieben hast, schliess das Formular und öffne es nochmals: Dann siehst du den neuen Stand.',
    fileGone: 'Jemand anders hat diese Datei inzwischen entfernt. Du findest sie unter „Entfernt“.',
    snippetGone:
      'Dieses Snippet gibt es nicht mehr: Jemand hat es gelöscht. Brauchst du noch, was du geschrieben hast, kopier es in ein neues.',
    snippetNewer:
      'Jemand anders hat dieses Snippet inzwischen geändert. Kopier, was du geschrieben hast, schliess es und öffne es nochmals: Dann siehst du den neuen Stand.',
    filesFolder:
      'Der Ordner für die Dateien ist nicht da, oder StrataProx darf nicht hineinschreiben. Es wurde nichts geändert. Ist es eine Netzwerk-Freigabe, schau, ob sie eingehängt ist.',
    fileSize: 'Die Datei ist grösser als 200 MB. So grosse behält StrataProx nicht.',
    noRoom:
      'Auf der Disk von StrataProx ist zu wenig Platz dafür. Entferne ISOs, die du nicht mehr brauchst, oder vergrössere die Disk.',
    unknownIso:
      'Diese Datei ist keines der Proxmox-VE-ISOs auf der Liste von Proxmox. Lade das ISO nochmals von proxmox.com herunter.',
    names: 'Ein Server- oder Clustername hat Zeichen, die Proxmox VE nicht erlaubt.',
  },
  deploy: {
    title: 'Server einrichten',
    running:
      'Dieses Projekt beschreibt einen laufenden Cluster. Nur neue Server lassen sich einrichten.',
    begin: {
      title: 'Bevor du beginnst',
      time: (minutes) =>
        `Rechne mit etwa ${minutes >= 120 ? `${String(minutes / 60).replace('.', ',')} Stunden` : minutes === 60 ? 'einer Stunde' : minutes === 90 ? 'anderthalb Stunden' : `${minutes} Minuten`}.`,
      rack: (servers, minutes) =>
        `Davon etwa ${minutes} Minuten ${servers === 1 ? 'am Server' : `an den ${servers} Servern`} oder an der Fernkonsole: vom ISO starten und es wieder entfernen. Der Rest geht vom Schreibtisch aus.`,
      need: 'Halte bereit:',
      needs: {
        rack: 'Zugang zu den Servern: Bildschirm und Tastatur, oder ihre Fernwartung',
        stick: 'einen USB-Stick ab 4 GB, oder einen Weg, ein ISO über die Fernwartung einzuhängen',
        dhcp: 'ein Netz, das den Servern während der Installation eine Adresse gibt; auch das kann StrataProx',
        switches: 'die Switch-Ports, eingestellt wie im Plan, oder jemanden, der das macht',
        keys: 'einen Subscription-Schlüssel für jeden Server',
        mail: 'Name und Login deines Mailservers',
        backup:
          'den Backup-Server, mit installiertem Proxmox Backup Server; er kann auch später kommen',
        qdevice: 'die Maschine für das QDevice, mit Debian und SSH',
        passphrase: 'eine Passphrase für diese Bereitstellung, die du unten wählst',
      },
      prepare: (steps) => `Unter Vorbereiten noch offen: ${steps}.`,
      toPrepare: 'Zum Vorbereiten',
      erased: 'Gelöscht wird nichts, bis du eine Maschine zuweist und ihre Bootdisks wählst.',
      erasedHave: 'Keine Disk wird gelöscht ohne eine Frage, die sie nennt.',
    },
    finished: {
      title: (name) => `Der Cluster ${name} ist eingerichtet`,
      titleAlone: 'Der Server ist eingerichtet',
      early: 'Die Bereitstellung wurde beendet, bevor alles getan war',
      at: (at) => `Beendet am ${at}.`,
      ready: 'Du kannst jetzt VMs darauf anlegen.',
      noStorage: 'Der Speicher für VMs ist noch nicht vollständig: Das kommt als Nächstes.',
      earlyText: 'Was sie getan hat, bleibt. Der Rest geht von Hand, mit den Schritten unten.',
      goOn: 'Weiter mit dem, was offen ist',
      goVerify: 'Weiter mit den Tests',
      goHandover: 'Weiter zur Übergabe',
      firstVm: 'Die erste VM erstellen',
      toOperation: 'Zum Betrieb',
      open: (n) => (n === 1 ? '1 Sache ist noch offen' : `${n} Dinge sind noch offen`),
      openText: 'Von Hand, je mit ihren Befehlen:',
      nothingOpen: 'Nichts ist offen',
      later: (n) =>
        n === 0
          ? 'Alle Prüfungen sind gemacht'
          : n === 1
            ? '1 Prüfung kann warten'
            : `${n} Prüfungen können warten`,
      laterText: 'Am besten in den ersten Tagen, bevor sich andere darauf verlassen:',
      more: (n) => `und ${n} weitere`,
      again: 'Server noch einmal einrichten …',
      againText:
        'Für einen Backup-Server, der später kommt, für einen Server, der ausgelassen wurde, oder für einen, der neu installiert werden soll. Was läuft, wird nicht angefasst, bevor du es wählst: Verbinde den ersten Server und das Neue, dann führ das Cluster-Skript noch einmal aus. Es macht nur, was fehlt.',
    },
    start: {
      title: 'Bereitstellung starten',
      notKept:
        'Dieses Projekt ist nur in diesem Browser. Übernimm es zuerst in StrataProx (Seite Projekte): Eine Bereitstellung gehört zu einem Projekt, das StrataProx behält.',
      text: 'StrataProx erzeugt einen Schlüssel nur für diese Bereitstellung. Damit handelt er auf diesen Servern als root. Darum wird der Schlüssel verschlüsselt gespeichert und am Ende von den Servern entfernt.',
      iso: 'Sobald sie gestartet ist, wird hier auch das ISO gebaut, das Proxmox VE von selbst installiert.',
      servers: 'Server im Plan',
      example:
        'Diese Adressen sind nur das Beispiel einer neuen Planung. Trag zuerst deinen Router ein: Netzwerk → Was hast du?',
      noAddress: 'keine Adresse',
      passphrase: 'Passphrase',
      passphraseHint:
        'Mindestens 12 Zeichen. Nach einem Neustart von StrataProx wird sie wieder gebraucht. Sie wird nicht gespeichert und lässt sich nicht zurücksetzen.',
      repeat: 'Passphrase wiederholen',
      different: 'Die beiden Passphrasen sind verschieden.',
      unfinished: 'Die Planung ist nicht fertig',
      anyway: 'Trotzdem starten: Die Planung ist so, wie ich sie will',
      button: 'Starten',
      working: 'Wird gestartet …',
    },
    locked: {
      title: 'Der Schlüssel ist gesperrt',
      text: 'StrataProx wurde neu gestartet oder du hast den Schlüssel gesperrt. Gib die Passphrase dieser Bereitstellung ein.',
      button: 'Entsperren',
      go: 'Passphrase eingeben',
    },
    lock: 'Schlüssel sperren',
    already: {
      text: 'Proxmox VE ist schon auf den Servern, darum braucht es kein ISO.',
      leftTitle: 'Von der Installation mit dem ISO ist noch etwas offen',
      assigned: (host) =>
        `${host} ist noch eine Maschine zugewiesen: Beim nächsten Start vom ISO löscht sie ihre Boot-Disks und installiert sich.`,
      installing: (host) =>
        `${host} wird gerade vom ISO installiert. Warte, bis er von seiner Disk neu gestartet ist.`,
    },
    same: {
      title: (hosts) => `${hosts} genauso einrichten?`,
      text: 'Ein Server ist eingerichtet. StrataProx kann auf den anderen dasselbe tun, nebeneinander: Probelauf, Skript, Neustart. Diese Fragen beantwortet es wie du:',
      questions: {
        updates: 'Updates installieren',
        names: 'Den Netzwerkkarten die Namen des Plans geben',
        network: 'Die neue Netzwerk-Konfiguration anwenden',
        restart: 'Den Server neu starten',
      },
      yes: 'Ja',
      no: 'Nein',
      button: (hosts) => `${hosts} einrichten`,
      going: (hosts) => `${hosts}: wird genauso eingerichtet`,
      goingText:
        'Lass diese Seite offen. Was das Skript sonst fragt, wartet auf dich, und ein Problem hält es an.',
      byHand: 'Von Hand weitermachen',
      stopped: (hosts) => `${hosts}: Etwas war anders`,
      stoppedText: 'Was, sagt der Kasten dieses Servers. Mach dort von Hand weiter.',
    },
    guide: {
      title: 'Schritt für Schritt',
      steps: {
        start: 'Starten',
        install: 'Proxmox VE installieren',
        connect: 'Verbinden',
        setup: 'Server einrichten',
        cluster: 'Cluster bilden',
        storage: 'Speicher und Dienste',
        guests: 'Gäste zurückholen',
        finish: 'Vergleichen und abschliessen',
      },
      states: { done: 'erledigt', now: 'jetzt', later: 'später', open: 'noch etwas offen' },
      count: (done, total) => `${done} von ${total}`,
      now: (what) => `Jetzt: ${what}`,
      stepOf: (n, total, what) => `Schritt ${n} von ${total}: ${what}.`,
      go: 'Dorthin',
      how: 'So funktioniert die Installation vom ISO',
      actions: {
        start: {
          title: () => 'die Bereitstellung starten',
          text: 'Wähl unten eine Passphrase. Sie schützt den Schlüssel, den StrataProx auf deinen Servern nutzt.',
        },
        unlock: {
          title: () => 'den Schlüssel entsperren',
          text: 'StrataProx wurde neu gestartet oder der Schlüssel gesperrt. Gib die Passphrase dieser Bereitstellung ein; was schon erledigt ist, bleibt.',
        },
        path: {
          title: () => 'wählen, wie Proxmox VE auf die Server kommt',
          text: 'Neue Maschinen können es von einem ISO installieren, das StrataProx erstellt. Ist es schon installiert, geht es direkt mit dem Verbinden weiter.',
        },
        password: {
          title: () => 'das Root-Passwort festlegen',
          text: 'Jeder Server, der vom ISO installiert wird, bekommt es.',
        },
        network: {
          title: () => 'dem Installationsprogramm eine Adresse geben',
          text: 'Eine Maschine, die vom ISO startet, braucht einen DHCP-Server. Wähl, wer ihr die Adresse gibt: StrataProx, oder ein DHCP-Server, der schon da ist.',
        },
        iso: {
          title: () => 'das Installations-ISO erstellen',
          text: 'Ein ISO für alle Server dieser Bereitstellung.',
        },
        machines: {
          title: (host) =>
            host
              ? `die Maschine für ${host} vom ISO starten`
              : 'die nächste Maschine vom ISO starten',
          text: 'Sie erscheint innert einer Minute in der Liste, dann weist du sie zu. Server, die schon installiert sind, können unten derweil weitermachen.',
        },
        assign: {
          title: () => 'die Maschine zuweisen, die gefragt hat',
          text: 'Wähl, welcher geplante Server sie wird, ihren Verwaltungsport und ihre Boot-Disks. Dann installiert sie sich selbst; niemand muss nochmals zu ihr.',
        },
        expired: {
          title: (host) => `${host} neu zuweisen`,
          text: 'Die Zeit ist abgelaufen, bevor die Maschine gefragt hat. Nichts ist kaputt: Nimm sie zurück, weise sie neu zu und starte sie nochmals vom ISO.',
        },
        asks: {
          title: (host) => `warten, die Maschine für ${host} fragt von selbst nochmals`,
          text: 'Dann bekommt sie ihre Antwort und installiert sich. Das dauert höchstens so lange wie ein Neustart von ihr. Lass das ISO drin.',
        },
        occupied: {
          title: (host) =>
            `nach der Maschine für ${host} schauen: Sie ist von ihrer Disk gestartet`,
          text: 'Unter der Adresse dieses Servers antwortet schon etwas, wahrscheinlich ein älteres Proxmox VE. In der Karte des Servers steht, wie es weitergeht.',
        },
        silent: {
          title: (host) => `nach der Maschine für ${host} schauen`,
          text: 'Sie sollte von selbst nochmals fragen, meldet sich aber seit einer Weile nicht. In der Liste steht, worauf du achten kannst.',
        },
        installing: {
          title: (host) => `warten, ${host} installiert sich`,
          text: 'Er meldet sich hier, wenn er fertig ist. Lass ihn dann von seiner Disk starten, nicht vom ISO.',
        },
        firstBoot: {
          title: (host) => `auf den ersten Start von ${host} warten`,
          text: 'Er startet jetzt neu, dieses Mal von seiner Disk, und lässt StrataProx von selbst herein; das dauert einige Minuten. Steht das ISO in seiner Boot-Reihenfolge an erster Stelle? Dann entferne es jetzt.',
        },
        isoAgain: {
          title: (host) => `das ISO oder den USB-Stick von ${host} entfernen`,
          text: 'Er ist installiert, aber wieder vom ISO gestartet. Er startet von selbst neu und macht weiter, sobald das ISO weg ist oder die Disk in der Boot-Reihenfolge an erster Stelle steht.',
        },
        reinstall: {
          title: (host) => `${host} neu installieren`,
          text: 'Er wurde aus dem Cluster genommen. „Neu installieren“ in seinem Kasten macht die neue Maschine zu diesem Server. Solange die Bereitstellung offen ist, macht StrataProx den Rest.',
        },
        connect: {
          title: (host) => `${host} verbinden`,
          text: 'StrataProx prüft, ob der Server es hereinlässt und noch leer ist.',
        },
        setup: {
          title: (host) => `${host} einrichten`,
          text: 'Zuerst der Probelauf, der nichts ändert, dann das Skript selbst. Nach einem Neustart nochmals, bis nichts mehr zu ändern ist.',
        },
        create: {
          title: (host) => `den Cluster auf ${host} erstellen`,
          text: 'Zuerst der Probelauf, dann das Skript.',
        },
        join: {
          title: (host) => `${host} dem Cluster beitreten lassen`,
          text: 'Die Server treten nacheinander bei.',
        },
        backup: {
          title: (host) => `den Backup-Server ${host} einrichten`,
          text: 'Der Speicher-Schritt verbindet ihn. Ist er noch nicht da? Drück über seiner Karte auf „Später, ohne ihn weiter“.',
        },
        witness: {
          title: (host) => `den QDevice-Host ${host} vorbereiten`,
          text: 'Der Speicher-Schritt braucht ihn.',
        },
        services: {
          title: (host) => `Speicher und Dienste auf ${host} einrichten`,
          text: 'Zuerst der Probelauf, dann das Skript. Es fragt, bevor es Disks löscht.',
        },
        guests: {
          title: (host) => `die Gäste zurückholen, auf ${host}`,
          text: 'Zuerst der Probelauf: Er zeigt, welches Backup jeder Gast bekommt. Dann das Skript; es kann Stunden dauern und startet keinen Gast.',
        },
        running: {
          title: (host) => `warten, auf ${host} läuft ein Skript`,
          text: 'Hat es eine Frage, stellt es sie im Kasten dieses Servers.',
        },
        question: {
          title: (host) => `dem Skript auf ${host} antworten`,
          text: 'Es wartet auf deine Antwort, im Kasten dieses Servers.',
        },
        left: {
          title: (host) => `lösen, was auf ${host} noch offen ist`,
          text: 'Das letzte Skript lief bis zum Ende, meldete aber Probleme: Etwas aus dem Plan fehlt. Der Kasten dieses Servers nennt sie. Löse sie und führ das Skript noch einmal aus, zuerst als Probelauf.',
        },
        backupWaits: {
          title: () => 'die Bereitstellung beenden oder auf den Backup-Server warten',
          text: 'Alles andere ist eingerichtet. Beende sie jetzt und nutze den Cluster: Ist der Backup-Server da, verbindet ihn „Server noch einmal einrichten …“ auf dieser Seite und macht die offenen Schritte. Oder lass die Bereitstellung bis dahin offen.',
        },
        leftOut: {
          title: (host) => `über das Ausgelassene auf ${host} entscheiden`,
          text: 'Du hast Nein gesagt, als das Skript fragte, oder eine Frage leer gelassen; der Kasten dieses Servers nennt, was es war. Um es nachzuholen, führ das Skript erneut aus, zuerst als Probelauf: Es fragt noch einmal. Sollen Disks draussen bleiben, plane in der Planung weniger pro Server.',
        },
        finish: {
          title: () => 'das Ergebnis ansehen und die Bereitstellung beenden',
          text: 'Jeder Server ist fertig, und der Vergleich mit der Planung liegt vor. Das Beenden entfernt den Schlüssel von den Servern; danach geht der Plan weiter.',
        },
      },
      path: {
        label: 'Wie kommt Proxmox VE auf die Server?',
        iso: 'StrataProx installiert es',
        isoText: 'Es erstellt ein ISO; die Maschinen installieren sich davon selbst.',
        have: 'Ich installiere es, oder es ist schon da',
        haveText: 'Mit dem Original-ISO von Proxmox. StrataProx macht mit dem Verbinden weiter.',
      },
      parts: {
        password: 'Root-Passwort',
        network: 'Adresse für das Installationsprogramm (DHCP)',
        iso: 'Das ISO erstellen',
        machines: 'Die Maschinen starten und zuweisen',
      },
      partLocked: {
        network: 'Nach dem Root-Passwort.',
        iso: 'Nach der Adresse für das Installationsprogramm.',
        machines: 'Sobald das ISO erstellt ist.',
      },
      address: {
        question: 'Wer gibt den neuen Servern ihre erste Adresse?',
        here: 'StrataProx vergibt die Adressen',
        hereText:
          'Er hat eine Netzwerkkarte im Netz der neuen Server. Dazwischen ist kein Router, also muss dort nichts geöffnet werden.',
        there: 'Das Netz hat schon einen DHCP-Server',
        thereText:
          'Zum Beispiel auf seinem Router. StrataProx kann im gleichen Netz sein, oder in einem anderen hinter diesem Router.',
        sameNetwork: 'gleiches Netz',
        servers: 'Neue Server',
        router: 'Router',
        internet: 'Internet',
        portsTitle: 'Mit einem Router oder einer Firewall dazwischen: das durchlassen',
        portsText:
          'Der Pfeil zeigt, wer die Verbindung öffnet. Im gleichen Netz ist nichts zu tun.',
        ssh: 'StrataProx richtet die Server ein und liest sie, über SSH.',
        asks: 'Das Installationsprogramm fragt StrataProx, was es installieren soll, und meldet sich am Ende.',
        packages: 'Pakete von Proxmox VE und Debian.',
        names: 'Namen und die Zeit, von den Servern aus dem Plan.',
        gateway:
          'Der DHCP-Server vergibt auch das Gateway. Im Netz des Plans muss die Gateway-Adresse antworten, auch auf Ping.',
        address:
          'Gib beim Erstellen des ISOs die Adresse von StrataProx so ein, wie die neuen Server ihn erreichen, am besten als IP-Adresse.',
        guide: 'Die Anleitung, mit einem Beispiel',
        ready: 'Ist bereit, weiter',
        fromTo: (from, to) => `Von ${from} zu ${to}`,
      },
      sameStick:
        'Der Stick, mit dem du die Server gelesen hast, geht weiterhin, solange seither kein neues ISO gebaut wurde.',
      machineSteps: [
        'Schreib das ISO auf einen USB-Stick oder häng es über die Fernwartung ein (iDRAC, iLO, IPMI).',
        'Boot-Reihenfolge: zuerst die Disk, dann das ISO. Eine leere Disk wird übersprungen, also startet die Maschine jetzt vom ISO und später von selbst von ihrer Disk. Nur mit einem älteren System auf der Disk: zuerst das ISO, und entferne es, sobald die Maschine installiert ist.',
        'Starte die Maschine. Sie erscheint unten innert einer Minute. Bis du sie zuweist, startet sie ab und zu neu und fragt nochmals. Das ist normal, und gelöscht wird nichts.',
        'Weise sie unten einem geplanten Server zu. Dann installiert sie sich selbst.',
      ],
      locked: {
        path: 'Öffnet, sobald du gesagt hast, wie Proxmox VE auf die Server kommt.',
        servers: 'Öffnet, sobald das ISO erstellt ist.',
        finish: 'Öffnet sich, sobald jeder Server eingerichtet ist.',
      },
      notInstalled: 'Wartet, bis Proxmox VE installiert ist (Schritt 2)',
      missing: {
        next: 'Als Nächstes: seine Maschine vom ISO starten, dann zuweisen',
        waits: 'Noch nicht installiert: Seine Maschine kommt später',
        assigned: 'Seine Maschine ist zugewiesen und installiert sich, sobald sie wieder fragt',
        silent: 'Schau nach seiner Maschine: Sie hätte schon wieder fragen sollen',
        occupied: 'Schau nach seiner Maschine: Sie ist von ihrer Disk gestartet, nicht vom ISO',
        installing: 'Proxmox VE wird installiert; es geht von selbst weiter',
      },
      asked: 'Als Nächstes: seine Maschine zuweisen, sie hat sich gemeldet',
      toMachines: 'Zu den Maschinen',
      prepare: 'Installation vorbereiten',
      starting:
        'Er startet zum ersten Mal, dann verbindet StrataProx ihn von selbst; du musst nichts tun. Dauert es länger als die Zeit unten, kannst du ihn auch von Hand verbinden.',
      needsPassword: 'Als Nächstes: einmal sein root-Passwort eingeben',
      track: {
        installed: 'Proxmox VE',
        connect: 'Verbunden',
        setup: 'Eingerichtet',
        create: 'Cluster erstellt',
        join: 'Im Cluster',
        services: 'Speicher und Dienste',
        storage: 'Speicher',
        backup: 'Eingerichtet',
        done: 'Fertig',
      },
      again: 'Einen Schritt prüfen oder wiederholen',
      againText: 'Nur nötig, wenn am Server etwas geändert wurde oder etwas schiefging.',
    },
    auto: {
      timer:
        'Läuft die Zeit ab, geht nichts kaputt: Die Maschine bekommt nur keine Antwort, weise sie dann neu zu. Hat sie ihre Antwort, spielt die Zeit keine Rolle mehr.',
      asksAgain:
        'Sie wartet auf dich und fragt von selbst nochmals. Weise sie hier zu, dann installiert sie sich; du musst nicht nochmals zu ihr.',
      silent: (at) =>
        `Seit ${at} hat sie sich nicht gemeldet. Schau auf ihren Bildschirm oder in ihre Fernwartung. Eine Anmeldung: Sie ist von ihrer Disk mit einer älteren Installation gestartet; stell das ISO in der Boot-Reihenfolge an die erste Stelle und starte sie neu. „Installation aborted“: Tippe dort exit.`,
      askedInVain: (at) =>
        `Sie hat am ${at} nochmals gefragt, aber StrataProx konnte ihr die Antwort nicht geben. Nimm sie zurück und weise sie neu zu.`,
      installedAs: (host) =>
        `Proxmox VE ist schon darauf${host ? `, als ${host}` : ''}. Um sie neu zu installieren, weise sie zu und starte sie noch einmal vom ISO; bis dahin geschieht nichts mit ihr.`,
      goesOn: (host) =>
        `Du hast sie zurückgenommen, während sie sich${host ? ` als ${host}` : ''} installierte: Das geht weiter, denn StrataProx kann es von hier aus nicht anhalten. Um es anzuhalten, schalte die Maschine aus. Zuweisen kannst du sie schon; starte sie danach nochmals vom ISO.`,
      goesOnAssigned:
        'Ihre frühere Installation läuft vielleicht noch. Starte die Maschine nochmals vom ISO: Dann bekommt sie die neue Antwort.',
      tooLateConfirm: (host, serial) =>
        `Diese Maschine (${serial}) hat ihre Antwort schon und installiert sich als ${host}. Das Zurücknehmen hält das nicht an, und ihre Boot-Disks werden gelöscht. Um es anzuhalten, schalte die Maschine aus. Trotzdem zurücknehmen?`,
      installAgain: 'Neu installieren',
      againConfirm: (host) =>
        `${host} neu installieren? Die Maschine ist dann wieder als neu aufgeführt; weise sie zu und starte sie vom ISO. Ihre Boot-Disks werden dabei gelöscht.`,
      againMember: (host) =>
        `${host} ist im Cluster. Neu installiert kommt er nicht einfach zurück: Der Cluster und Ceph kennen noch den alten. „Änderung“ → „Ein ganzer Server“ nimmt ihn zuerst heraus und lässt dann den neuen hinein. Trotzdem neu installieren?`,
      title: 'Proxmox VE selbst installieren lassen (optional)',
      text: 'Für Server ohne Proxmox VE: Ein ISO für alle fragt StrataProx nach seiner Antwort. Eine Maschine, die davon startet, wird hier nur aufgelistet, bis du sie einem geplanten Server zuweist; bis dahin startet sie ab und zu neu und fragt nochmals. Ist sie zugewiesen, installiert sie sich mit dem endgültigen Namen und der Adresse. Am Ende meldet sie ihren SSH-Hostschlüssel und lässt beim ersten Start den Bereitstellungsschlüssel herein, den Block von Hand braucht es für sie also nicht.',
      needs:
        'Braucht ein Proxmox-VE-ISO 9.2 oder neuer (9.3, wenn das Verwaltungsnetz ein VLAN hat) und einen DHCP-Server im Netz, in dem das Installationsprogramm startet. Von dort muss StrataProx unter der Adresse erreichbar sein, die unten steht.',
      password: 'Root-Passwort der installierten Server',
      passwordHint:
        'Mindestens 8 Zeichen. StrataProx behält nur seinen Hash. Jeder Server bekommt dasselbe; die Liste für die Übergabe erinnert dich daran, neue zu setzen.',
      repeat: 'Wiederholen',
      setPassword: 'Passwort festlegen',
      changePassword: 'Passwort ändern',
      passwordSet: 'Ein Root-Passwort ist festgelegt.',
      passwordUsed: (hosts) =>
        `Es ist festgelegt und bleibt für alle Server gleich: ${hosts} hat es schon bekommen. Willst du es ändern, mach das auf den Servern selbst, sobald sie eingerichtet sind.`,
      mismatch: 'Die beiden Passwörter sind verschieden.',
      dhcp: {
        title: 'DHCP für das Installationsprogramm',
        text: 'Das Installationsprogramm braucht eine Adresse, bevor es StrataProx fragen kann. Hat das Installationsnetz keinen DHCP-Server, kann StrataProx einer sein, nur auf einer Netzwerkkarte. Er ist aus, bis du ihn startest, und stoppt, wenn die Bereitstellung endet.',
        card: 'Netzwerkkarte im Installationsnetz',
        choose: 'Karte wählen …',
        defaultRoute: 'Standardroute',
        lanWarning:
          'Diese Karte führt die Standardroute: Das ist wohl dein LAN. Ein zweiter DHCP-Server dort gibt anderen Maschinen falsche Adressen. Wähl die Karte im Installationsnetz.',
        from: 'Erste Adresse',
        to: 'Letzte Adresse',
        rangeHint: (n) =>
          `Höchstens ${n} Adressen, ausserhalb der Adressen, die für die Server geplant sind.`,
        gateway: 'Gateway (optional)',
        gatewayHint:
          'Nur wenn das Installationsprogramm dieses Netz verlassen muss, um StrataProx zu erreichen.',
        dns: 'DNS-Server (optional)',
        none: 'keiner',
        bad: {
          card: 'Wähl eine Karte.',
          range:
            'Beide Adressen im Netz der Karte, die erste nicht nach der letzten, und nicht die der Karte selbst.',
          gateway: 'Eine Adresse im Netz der Karte, oder leer.',
          dns: 'Eine IPv4-Adresse, oder leer.',
        },
        check:
          'Zuerst fragt StrataProx in diesem Netz, ob ein anderer DHCP-Server antwortet; das dauert 8 Sekunden.',
        start: 'DHCP starten',
        stop: 'DHCP stoppen',
        running: (card, from, to) => `DHCP läuft auf ${card}: ${from} bis ${to}.`,
        other: (card) =>
          `Ein anderes Projekt benutzt den DHCP-Server auf ${card}. Er antwortet auch den Maschinen dieses Projekts.`,
        stopped: (why) => `DHCP hat von selbst gestoppt: ${why}`,
        leases: 'Vergebene Adressen',
        noLeases: 'Noch keine. Starte eine Maschine vom ISO.',
        until: (at) => `bis ${at}`,
        missing: 'dnsmasq ist nicht installiert: Führ install.sh --deploy nochmals aus.',
        closedIn: {
          title: 'Docker trennt StrataProx vom Installationsnetz',
          text: 'Für DHCP braucht der Container das Netz seines Hosts oder eine eigene Netzwerkkarte (macvlan). Die Anleitung zeigt die Schritte, mit einem Beispiel für beides.',
          guide: 'Anleitung öffnen',
        },
      },
      iso: 'Das Installations-ISO',
      isoText:
        'StrataProx baut das eine ISO für alle Server aus einem ISO von Proxmox VE, das er behält. Schreib es auf einen USB-Stick oder häng es über die Fernwartung der Server ein. Das Token steht darin: Wer das ISO hat, kann es lesen, also behalte es für dich. Wurden die Server für die Planung gelesen, ist dieses ISO schon hier. Nach dem Ende einer Bereitstellung braucht die nächste ein neues ISO.',
      stored: 'ISOs von Proxmox VE in StrataProx',
      storedHint:
        'Für alle Projekte behalten, auch wenn eine Bereitstellung endet. Wähl das, aus dem gebaut wird.',
      storedOnce: 'Für alle Projekte behalten: Jede Version wird nur einmal heruntergeladen.',
      storedReady: 'Bereit, nichts herunterzuladen',
      noneStored: 'Noch keines: Lade eines von Proxmox oder lade eines hoch.',
      checked: 'mit der Liste von Proxmox geprüft',
      unchecked: 'nicht auf der Liste von Proxmox, oder sie war nicht erreichbar',
      checking: 'wird geprüft …',
      remove: 'Entfernen',
      removeConfirm: (name) =>
        `${name} aus StrataProx entfernen? Es ist dann für alle Projekte weg; daraus gebaute ISOs bleiben.`,
      add: 'Ein ISO hinzufügen',
      another: 'Ein anderes ISO von Proxmox VE verwenden',
      anotherText: 'Nur wenn du eine andere Version willst oder das ISO selbst hast.',
      newer: (name) => `Proxmox bietet ein neueres an: ${name}`,
      source: 'Von Proxmox',
      download: 'Herunterladen',
      allStored: 'StrataProx hat jedes ISO, das Proxmox anbietet.',
      offline:
        'Die Liste von Proxmox liess sich nicht laden: Dieser Container hat vielleicht kein Internet. Lade das ISO stattdessen hoch.',
      upload: 'Ein ISO hochladen …',
      uploadHint:
        'Eines, das du selbst von proxmox.com geladen hast, 9.2 oder neuer. Es wird mit der Liste von Proxmox geprüft, wenn der Container sie laden kann.',
      url: 'Adresse von StrataProx für das Installationsprogramm',
      urlHint:
        'So, wie die neuen Server ihn aus ihrem Netz sehen. Hinter einem Reverse Proxy die des Proxys.',
      vlan: 'VLAN des Installationsprogramms (optional)',
      untagged: 'ohne Tag',
      vlanHint:
        'Nur wenn der Port, von dem die Maschinen starten, das Installationsnetz mit Tag führt. Leer: ohne Tag. Braucht ein Proxmox-VE-ISO 9.3 oder neuer.',
      vlanBad: 'Eine Zahl von 1 bis 4094, oder leer.',
      vlanOld:
        'Dieses ISO ist älter als 9.3: Sein Installationsprogramm kennt kein VLAN. Wähl 9.3 oder neuer.',
      builtVlan: (vlan) => `fragt im VLAN ${vlan}`,
      build: 'ISO erstellen',
      buildAgain: 'Nochmals erstellen',
      chooseFirst: 'Wähl zuerst oben ein ISO von Proxmox VE.',
      cancel: 'Abbrechen',
      downloading: (name, done, total) => `Lädt ${name} herunter: ${done} von ${total} …`,
      uploading: (done, total) => `Lädt hoch: ${done} von ${total} …`,
      building: (from) => `Erstellt das ISO aus ${from}, etwa eine Minute …`,
      failed: (kind, error) => `${kind} fehlgeschlagen: ${error}`,
      kinds: { download: 'Herunterladen', upload: 'Hochladen', build: 'Erstellen' },
      built: (name, size, at) => `${name}, ${size}, erstellt ${at}.`,
      notBuilt: 'Noch nicht erstellt.',
      fetch: 'Erstelltes ISO herunterladen',
      fetchAgain: 'Nochmals herunterladen',
      noArch:
        'Dieser Container kann das ISO nicht erstellen: Das Werkzeug von Proxmox gibt es nur für 64-Bit-Intel/AMD. Betreib StrataProx auf so einer Maschine, um selbst zu installieren.',
      machines: 'Maschinen, die gefragt haben',
      occupied: {
        title: (address) => `Unter ${address} antwortet schon etwas`,
        text: 'Wahrscheinlich ist die Maschine von ihrer Disk gestartet, auf der ein älteres Proxmox VE installiert ist. Jetzt wurde nichts installiert, auch wenn auf ihrer Konsole „Installation done“ stand: Das schreibt das Installationsprogramm von Proxmox bei jedem Neustart. Du hast zwei Möglichkeiten:',
        anew: 'Neu installieren: Stell das ISO in ihrer Boot-Reihenfolge an die erste Stelle und starte sie neu. Sie fragt wieder und installiert sich selbst; ihre Boot-Disks werden gelöscht. Stell danach die Disk wieder an die erste Stelle, oder entferne das ISO.',
        keep: 'Behalten, was darauf ist, falls dort sonst nichts läuft: Verbinde ihn hier mit seinem root-Passwort.',
        connect: 'Behalten und verbinden',
      },
      startNext: 'Die nächste Maschine starten',
      howToStart: 'So startet eine Maschine vom ISO',
      hasIt: 'hat schon Proxmox VE',
      asRead: (host) =>
        `Er wurde für die Planung gelesen, also ist das ${host}. Port und Boot-Disks sind ausgefüllt: Schau sie an, bevor du zuweist.`,
      disksTwo: 'Genau zwei davon, für den ZFS-Spiegel der Planung.',
      disksOne: 'Genau eine davon.',
      disksBundled: 'RAID-Verbund, keine einzelne Disk',
      diskKept: (what) => `nicht diese, darauf liegt: ${what}`,
      disksKept: (disks) =>
        `Diese Disks des alten Servers dürfen nicht gelöscht werden: ${disks}. Nimm sie heraus, bevor die Installation beginnt.`,
      disksGone:
        'Die gewählten Boot-Disks steckten nicht darin, als sie sich gemeldet hat, also wurde nichts installiert oder gelöscht. Nimm sie zurück, wähl ihre Disks neu und weise sie zu.',
      asBefore: (host) =>
        `Port und Boot-Disks sind ausgefüllt wie bei ${host}, dem gleichen Modell. Schau sie an, bevor du zuweist.`,
      more: (done, total, next) =>
        `${done} von ${total} Servern sind installiert. Als Nächstes: die Maschine für ${next} vom ISO starten.`,
      none: 'Noch hat keine Maschine gefragt. Starte eine vom ISO; sie erscheint hier innert einer Minute.',
      serial: 'Seriennummer',
      serialWhere: 'Vergleich sie mit dem Schild vorne am Server.',
      portPlanned: (port) =>
        `Im Plan: ${port}. Das Installationsprogramm listet die Ports in derselben Reihenfolge.`,
      disksPlanned: (boot, data) =>
        `Im Plan: ${boot}${data && ` Nicht die Daten-Disks (${data}).`}`,
      urlWrong: {
        empty: 'Gib zuerst die Adresse ein.',
        http: 'Sie muss mit https:// beginnen.',
        here: 'Diese Adresse meint die Maschine selbst: Ein neuer Server würde StrataProx bei sich selbst suchen. Gib die Adresse dieser Maschine in deinem Netz ein.',
        invalid: 'Das ist keine Adresse, z. B. https://192.0.2.20:8443.',
      },
      unknownSerial: 'keine Seriennummer',
      server: 'Wird zu',
      choose: 'Server wählen …',
      choosePort: 'Port wählen …',
      port: 'Verwaltungsport',
      cabled: 'Kabel eingesteckt',
      notCabled:
        'An diesem Port war kein Kabel, als der Server gelesen wurde. Steck es dort ein, oder wähl den Port, der eines hat: Sonst ist der Server nach der Installation nicht erreichbar.',
      disks: 'Boot-Disks',
      disksHint: {
        list: 'Die Namen, die das Installationsprogramm den Disks gibt, mit Leerzeichen getrennt: sda, sdb … für SATA und SAS, nvme0n1 … für NVMe. Am einfachsten bei einer Maschine mit nur einer Art Disks; bei mehreren Arten kann die Reihenfolge wechseln, wähl dort nach Modell.',
        ID_MODEL:
          'Ein Muster des Modells, mit * als Platzhalter, wie es die Liste des Herstellers oder das BIOS zeigt: *BOSS* für ein Boot-Modul von Dell. Jede Disk dieses Modells wird genommen.',
        ID_SERIAL:
          'Ein Muster der Seriennummer, mit * als Platzhalter, wie sie das BIOS oder die Etikette zeigt.',
      },
      disksHintVm: {
        list: 'Das ist eine VM: Ihre Disks heissen sda, sdb … an SCSI oder SATA und vda, vdb … an VirtIO Block. Die Hardware-Seite der VM zeigt, was sie hat.',
        ID_MODEL:
          'Ein Muster des Modells, mit * als Platzhalter. Alle Disks dieser VM haben dasselbe Modell, also werden alle genommen, auch die für Daten oder Ceph. Gerätenamen sind hier sicherer.',
        ID_SERIAL:
          'Ein Muster der Seriennummer, mit * als Platzhalter. Bei Proxmox VE endet die einer SCSI-Disk mit ihrem Anschluss: *drive-scsi0 ist die Disk scsi0.',
      },
      disksMirror: 'Der Plan hat einen ZFS-Spiegel: Gib zwei Disks an.',
      region:
        'Der Installer von Proxmox VE kennt das Land oder die Zeitzone dieses Projekts nicht und würde anhalten. Wähl sie zuerst unter „Proxmox VE installieren“.',
      disksErased:
        'Alles darauf wird gelöscht; das Installationsprogramm meldet, welche es genommen hat und wie gross sie sind.',
      byName: 'Gerätenamen',
      bySerial: 'Seriennummer',
      byModel: 'Modell',
      examples: 'Beispiele, nicht von dieser Maschine gelesen:',
      assignConfirm: (host, disks, machine) =>
        `Auf ${disks} dieser Maschine (${machine}) wird alles gelöscht, und sie wird zu ${host}. Sie beginnt von selbst damit, vielleicht sofort. Sind das ihre Boot-Disks und nicht die für Daten?`,
      disksHow: {
        title: 'Wie finde ich heraus, welche Disks das sind?',
        text: `Das Installationsprogramm sagt StrataProx nicht, welche Disks eine Maschine hat. Schau darum einmal nach, am besten vor der Installation:
- **In der Fernwartung** (iDRAC, iLO, XClarity): Speicher → Physische Disks zeigt Grösse, Modell und Seriennummer von jeder.
- **An ihrem Bildschirm:** Wähl im Installationsprogramm „Advanced Options → Install Proxmox VE (Debug Mode)“ und tippe \`lsblk -o NAME,SIZE,MODEL,SERIAL\`. Die zwei kleinen mit derselben Grösse sind meistens die fürs System.
- **Am sichersten ist die Auswahl „Modell“:** Dann spielen die Namen \`sda\` oder \`nvme0n1\` keine Rolle, die mit jedem Start wechseln können.
- Drei Server derselben Bauart? Dann gilt die Antwort des ersten auch für die anderen.`,
      },
      assign: 'Zuweisen',
      release: 'Zurücknehmen',
      forget: 'Vergessen',
      leftAtMost: (minutes) => `meist ein paar Minuten, höchstens ${minutes}`,
      left: (minutes) => `noch ${minutes} min`,
      expired:
        'Die Zuweisung ist abgelaufen, bevor die Maschine gefragt hat. Nimm sie zurück und weise sie neu zu.',
      installing: (minutes) =>
        minutes < 1
          ? 'Installiert sich, eben begonnen …'
          : `Installiert sich seit ${minutes} min …`,
      installingText:
        'Meist nach 2 bis 15 Minuten fertig, je nach Disks. Es geht von selbst weiter, sobald sich die Maschine meldet.',
      installingLong:
        'Das dauert länger als üblich. Sieh auf der Konsole der Maschine nach: Steht dort ein Fehler, nimm sie zurück und weise sie neu zu.',
      isoAgain: {
        short:
          'Er ist wieder vom ISO gestartet: Entferne das ISO oder den USB-Stick, oder stell die Disk in seiner Boot-Reihenfolge an die erste Stelle. Dann geht es von selbst weiter.',
        replaced: (host) =>
          `Steht an der Stelle von ${host} eine andere Maschine, oder sind ihre Disks neu? Dann wird sie neu installiert:`,
        member: (host) =>
          `Steht an der Stelle von ${host} eine andere Maschine? Der Cluster und Ceph kennen noch die alte. „Änderung“ hat die Schritte, um die alte herauszunehmen. Danach richtet „Neu installieren“ hier die neue ein.`,
        toChange: 'Den Server ersetzen …',
      },
      reported: (at, disks) =>
        `${at} installiert, Hostschlüssel bekannt.${disks ? ` Boot-Disks: ${disks}.` : ''}`,
      firstBoot: (at) => `Von der Disk gestartet ${at}.`,
    },
    allow: {
      title: 'Stattdessen von Hand: der Block für eine Root-Shell',
      text: 'Nicht nötig, wenn du mit dem root-Passwort verbindest, oder für Server, die vom ISO von StrataProx installiert wurden. Nur für einen Server, auf dem sich StrataProx nicht mit Passwort anmelden darf: Führ diesen Block dort in einer Root-Shell aus und verbinde ihn dann. Er installiert den Schlüssel nur, wenn der Server keine Gäste hat, in keinem Cluster ist und ausser dem Speicher des Installers keinen hat. Die letzte Zeile zeigt einen Fingerabdruck.',
      script: 'Bereitstellung erlauben',
      backupText:
        'Auf dem Backup-Server installiert der Block den Schlüssel nur, wenn er ein Proxmox Backup Server ist und ausser dem geplanten keinen Datastore hat.',
      backupScript: 'Auf dem Backup-Server erlauben',
    },
    stillOpen: {
      title: 'StrataProx richtet diesen Cluster noch ein',
      text: 'Was hier falsch aussieht oder fehlt, ist vielleicht nur noch nicht da. Lass Updates und Änderungen, bis der letzte Server fertig ist.',
      go: 'Zu den Servern',
      replace: (host) => `Die Bereitstellung ist noch offen und kann ${host} wieder einrichten`,
      replaceText: (host) =>
        `Nimm den alten Server mit den Schritten hier heraus, bis „${host} vorbereiten“. Ab da macht es die Bereitstellung: „Neu installieren“ im Kasten von ${host}, dann seine Skripte, der Cluster und die Disks, ohne einen Befehl. Hak die Schritte hier danach ab.`,
    },
    order: {
      title: 'Die Reihenfolge',
      cluster: [
        'Jeder Server: das Einrichtungsskript, zuerst als Probelauf. Nach einem Neustart erneut, bis nichts mehr zu ändern ist.',
        'Der erste Server erstellt den Cluster.',
        'Die anderen Server treten nacheinander bei.',
        'Der erste Server richtet Speicher und Dienste ein: Speicher, Backup und Sicherheit.',
        'Das Ergebnis mit der Planung vergleichen. Die Seite liest die Server nach jedem Skript selbst.',
      ],
      witnessStep:
        'Der QDevice-Host, vor dem Speicher: ihn bestätigen und den Schlüssel des ersten Servers annehmen lassen. Der Speicher-Schritt richtet das QDevice dann ohne Passwort ein.',
      backupStep:
        'Der Backup-Server, jederzeit vor dem Speicher: sein Skript. Der Speicher-Schritt verbindet ihn dann mit dem Cluster, mit dem Token, den das Skript erstellt hat; sein Secret siehst und kopierst du nicht.',
      hint: 'Bei jedem Server steht, was als Nächstes kommt. Server, die nicht an der Reihe sind, sind abgeblendet.',
      allRan:
        'Jedes Skript ist gelaufen, aber es ist nicht alles da, was im Plan steht: Bei den Servern mit einer Warnung steht, was fehlt.',
      allDone:
        'Jeder Server ist fertig. StrataProx hat sie nach dem letzten Skript gelesen und mit der Planung verglichen. Passt es, beende die Bereitstellung.',
      next: {
        connect: 'Als Nächstes: verbinden',
        setup: 'Als Nächstes: das Einrichtungsskript, bis nichts mehr zu ändern ist',
        create: 'Als Nächstes: den Cluster erstellen',
        join: 'Als Nächstes: dem Cluster beitreten',
        services: 'Als Nächstes: Speicher und Dienste',
        storage: 'Als Nächstes: der Speicher',
        backup: 'Als Nächstes: das Skript des Backup-Servers, bis nichts mehr zu ändern ist',
        restore: 'Als Nächstes: die Gäste zurückholen',
        done: 'Fertig',
      },
      left: (n) =>
        n === 1
          ? 'Etwas fehlt: Das Skript meldete 1 Problem'
          : `Etwas fehlt: Das Skript meldete ${n} Probleme`,
      leftOut: (n, hosts) =>
        `Du hast ${n === 1 ? '1 Disk' : `${n} Disks`} ausgelassen${hosts && ` (${hosts})`}. Um sie doch zu verwenden, beginne hier mit dem Probelauf: Das Skript fragt noch einmal`,
      gone: 'Nicht mehr im Cluster',
      goneText: (listed) =>
        listed
          ? 'Der Cluster führt ihn nicht mehr. Mit „Neu installieren“ wird die neue Maschine zu diesem Server: StrataProx installiert sie, richtet sie ein und lässt sie beitreten.'
          : 'Der Cluster führt ihn nicht mehr. Installiere Proxmox VE auf der neuen Maschine, dann verbinde sie wieder.',
      fromIso: 'Vom ISO gestartet, nicht von seiner Disk',
      leftDisks: (names) => `Von Ceph nicht verwendet, weil du sie ausgelassen hast: ${names}`,
      missing: (what) => `Nicht vollständig: ${what}`,
      later: (steps) =>
        `Auf später verschoben: ${steps}. Fang hier mit dem Probelauf an: Das Skript fragt dann noch einmal`,
      laterTitle: (n) => (n === 1 ? '1 Schritt ist noch offen' : `${n} Schritte sind noch offen`),
      laterText:
        'Eine Frage blieb leer, also machte das Skript ohne sie weiter. Solange die Bereitstellung offen ist, kann das Skript es nachholen: Führ es auf dem ersten Server noch einmal aus und antworte. Nach dem Beenden erledigst du diese Schritte von Hand.',
      toFirst: (host) => `Zum Skript, auf ${host}`,
      firewallOff:
        'Die Firewall ist aus. Um sie einzuschalten, beginne hier mit dem Probelauf: Das Skript fragt danach noch einmal',
      through: 'Durch, mit etwas Offenem',
      open: (parts) =>
        `Noch offen: ${parts.join(', ')}. Beginne mit dem Probelauf des Einrichtungsskripts: Das Skript fragt danach noch einmal`,
      parts: { updates: 'die Updates', network: 'das neue Netzwerk', restart: 'der Neustart' },
      waits: {
        setup:
          'Fürs Erste fertig. Der Cluster folgt, wenn auch die anderen Server eingerichtet sind',
        create: (host) => `Wartet, bis ${host} den Cluster erstellt hat`,
        join: (host) => `Wartet, bis ${host} beigetreten ist`,
        members: 'Wartet, bis jeder Server beigetreten ist',
        backup: (host) => `Wartet, bis der Backup-Server ${host} eingerichtet ist`,
        qdevice: (host) => `Wartet, bis der QDevice-Host ${host} vorbereitet ist`,
      },
      single: [
        'Probelauf des Einrichtungsskripts, dann ausführen. Nach einem Neustart beides wiederholen, bis nichts mehr zu ändern ist.',
        'Probelauf des Speicher-Skripts, dann ausführen.',
        'Das Ergebnis mit der Planung vergleichen. Die Seite liest die Server nach jedem Skript selbst.',
      ],
      backupVm:
        'Der Backup-Server ist eine VM des Clusters; sein Skript läuft also von Hand, sobald der Cluster steht.',
      backupNoAddress:
        'Der Backup-Server hat im Plan keine Adresse und gehört darum nicht zu dieser Bereitstellung. Trag sie ein; sein Skript läuft dann von Hand oder in der nächsten Bereitstellung.',
      backupLater:
        'Der Backup-Server bekam seine Adresse erst, nachdem diese Bereitstellung begonnen hatte; sein Skript läuft also von Hand.',
      backupGo: 'Die Adresse eintragen',
    },
    servers: {
      apply: {
        setup: 'Einrichtungsskript ausführen',
        create: 'Cluster erstellen',
        services: 'Speicher und Dienste einrichten',
        storage: 'Speicher-Skript ausführen',
        backup: 'Skript des Backup-Servers ausführen',
        restore: 'Gäste zurückholen',
      },
      backupWait:
        'Ist der Backup-Server noch nicht da? Speicher und Dienste lassen sich auch ohne ihn einrichten. Bis er verbunden ist, wird nichts gesichert.',
      backupLater: 'Später, ohne ihn weiter',
      backupPut:
        'Der Backup-Server kommt später. Bis er verbunden ist, wird nichts gesichert. Ist sein Skript durch, läuft das Speicher-Skript noch einmal und verbindet ihn.',
      backupNow: 'Doch auf ihn warten',
      backupServer: 'Backup-Server',
      backup: 'Probelauf: Skript des Backup-Servers',
      restore: 'Probelauf: Gäste zurückholen',
      join: 'Dem Cluster beitreten',
      joined: 'Im Cluster',
      read: 'Server lesen',
      confirm: (script, host) =>
        `${script} auf ${host}? Das ändert den Server. Bevor das Skript das Netzwerk neu lädt, Disks löscht oder neu startet, fragt es hier.`,
      confirmJoin: (host, cluster) => `${host} dem Cluster ${cluster} beitreten lassen?`,
      confirmOldDisks: (host, disks) =>
        `${host} hat noch Disks mit alten Daten: ${disks}. Das Cluster-Skript lässt sie aus, und es geht nichts verloren: Du kannst sie jetzt leeren, oder später mit „Disks zum Leeren wählen …“.`,
      confirmStop: (host) =>
        `Skript auf ${host} stoppen? Was es gerade tat, bleibt halb fertig. Später erneut ausführen, um weiterzumachen.`,
      title: 'Verbinden und einrichten',
      titleIso: 'Server installieren und einrichten',
      text: 'Jeder Schritt prüft zuerst auf dem Server selbst, dass dieser weiterhin keine Gäste hat und in keinem anderen Cluster ist.',
      notConnected: 'Nicht verbunden',
      serial: (serial) => `Seriennummer ${serial}`,
      dryAgain:
        'Seit dem Probelauf hat sich etwas geändert: der Plan oder die Disks eines Servers. Darum wiederholt ihn StrataProx jetzt. Drück danach noch einmal auf den Knopf.',
      connected: (fingerprint) => `Verbunden, ${fingerprint}`,
      noAccess: (fingerprint) => `Nicht verbunden, Fingerabdruck bestätigt: ${fingerprint}`,
      connect: 'Verbinden',
      again: 'Neu verbinden',
      check: 'Server prüfen',
      setup: 'Probelauf: Einrichtungsskript',
      create: 'Probelauf: Cluster erstellen',
      services: 'Probelauf: Speicher und Dienste',
      storage: 'Probelauf: Speicher-Skript',
      stop: 'Stoppen',
      fingerprint: {
        text: 'Der Server zeigt diesen Fingerabdruck. Er belegt, dass StrataProx mit deinem Server spricht und nicht mit jemandem dazwischen.',
        where:
          'Vergleiche ihn mit der letzten Zeile des Blocks, falls du ihn dort ausgeführt hast. Sonst auf der Konsole des Servers:',
        trust: 'In einem eigenen Staging-Netz kannst du ihm auch ohne Vergleich vertrauen.',
        same: 'Server vertrauen und verbinden',
      },
      password: {
        title: (host) => `StrataProx braucht einmal das root-Passwort von ${host}`,
        first:
          'Das ist beim ersten Mal normal: Der Server kennt StrataProx noch nicht. Mit dem Passwort legt StrataProx seinen Schlüssel dort ab, dann geht es von selbst weiter.',
        witness:
          'Damit meldet sich StrataProx an und lässt den ersten Server herein, was das Cluster-Skript braucht.',
        fromIso:
          'Du hast nichts falsch gemacht: Der Server hat den Schlüssel von StrataProx bei seinem ersten Start nicht angenommen. Gib das root-Passwort ein, das du für die Installation gewählt hast; StrataProx macht den Rest.',
        text: 'Es dient nur dieser einen Verbindung und wird nirgends gespeichert.',
        without:
          'Ohne Passwort: Führ den Block unter den Servern dort in einer Root-Shell aus und verbinde neu.',
        label: 'root-Passwort',
        button: 'Damit verbinden',
        failed: 'Der Block lief nicht durch:',
      },
    },
    witness: {
      label: 'QDevice-Host',
      confirmed: (fingerprint) => `Fingerabdruck bestätigt: ${fingerprint}`,
      where: 'Vergleiche ihn auf der Konsole des QDevice-Hosts:',
      next: 'Als Nächstes: den Schlüssel des ersten Servers annehmen lassen',
      waits:
        'Wartet, bis der erste Server verbunden ist: Der QDevice-Host nimmt seinen Schlüssel an',
      ready: 'Vorbereitet. Der Speicher-Schritt richtet das QDevice ein',
      text: 'Der QDevice-Host bekommt keinen Schlüssel dieser Bereitstellung. Er bekommt corosync-qnetd und lässt den ersten Server mit dessen Schlüssel herein, wie „pvecm qdevice setup“ es braucht; sonst ändert sich dort nichts.',
      showBlock: 'Block für den QDevice-Host zeigen',
      block: 'QDevice-Host vorbereiten',
      done: 'Ich habe ihn auf dem QDevice-Host ausgeführt',
      rootLogin:
        'Unter einfachem Debian darf root sich über SSH nicht mit Passwort anmelden (PermitRootLogin prohibit-password). Dann den Block stattdessen dort in einer Root-Shell ausführen.',
    },
    question: {
      title: 'Das Skript fragt',
      yes: 'Ja',
      no: 'Nein',
      send: 'Senden',
      later: 'Für später lassen',
      erase: (host) => `Um die Disks zu löschen, den Namen des Servers eingeben: ${host}`,
      eraseButton: 'Löschen und weiter',
      keep: '„Nicht löschen“ lässt alles darauf, wie es ist. Das Skript geht ohne sie weiter, und du kannst diesen Schritt später erneut ausführen: Dann fragt es noch einmal.',
      keepButton: 'Nicht löschen',
      locked: 'Zum Antworten den Schlüssel entsperren.',
      waiting:
        'Im Moment keine Verbindung zu diesem Server, eine Antwort käme nicht an. StrataProx versucht es weiter; du kannst antworten, sobald er zurück ist.',
      time: (left) => `Noch Zeit zum Antworten: ${left}`,
      over: 'Die Zeit zum Antworten ist um: Die Firewall ging von selbst wieder aus. Mit jeder Antwort geht das Skript weiter; danach kannst du sie in einem neuen Lauf einschalten.',
      goOn: 'Weiter',
      pbsSecret:
        'StrataProx hat das Secret des Backup-Tokens nicht mehr: Er behält es nur, bis es gebraucht ist, und nicht über einen Neustart. Wähl „Für später lassen“, lösch den Token pve@pbs!cluster in der Weboberfläche des Backup-Servers, führ sein Skript erneut aus, dann diesen Schritt.',
    },
    disks: {
      found: (n) =>
        n === 1
          ? '1 Daten-Disk enthält noch alte Daten'
          : `${n} Daten-Disks enthalten noch alte Daten`,
      text: (names) =>
        `Von einer früheren Installation: ${names}. Das Cluster-Skript nimmt nur leere Disks und überspringt diese. Leere die, die der neue Cluster verwenden soll.`,
      notHere:
        'StrataProx leert sie nur auf Servern, die es in dieser Bereitstellung selbst installiert hat, und nicht in einem Plan mit SAN. Leere sie auf dem Server.',
      choose: 'Disks zum Leeren wählen …',
      title: (host) => `Welche Disks von ${host} sollen geleert werden?`,
      intro:
        'Alles auf den gewählten Disks geht verloren und lässt sich nicht zurückholen. Die Disks des laufenden Systems stehen nicht in dieser Liste. Es wird nicht jeder Sektor überschrieben: Um eine Disk wegzugeben, lösch sie sicher.',
      serial: (serial) => `Seriennummer ${serial}`,
      noSerial: 'keine Seriennummer',
      holds: {
        zfs: (pool) => (pool ? `ZFS-Pool „${pool}“` : 'ZFS-Pool'),
        lvm: (group) => (group ? `LVM-Volume-Gruppe „${group}“` : 'LVM-Volume'),
        ceph: 'Ceph-OSD',
        fs: (type, label) => (label ? `Dateisystem ${type} „${label}“` : `Dateisystem ${type}`),
        partitions: (n) => (n === 1 ? '1 Partition' : `${n} Partitionen`),
        other: 'eine Partitionstabelle oder andere Daten',
      },
      erase: (n) => (n === 0 ? 'Disks leeren' : n === 1 ? '1 Disk leeren' : `${n} Disks leeren`),
      none: 'Nichts leeren',
      osd: {
        title: (host) => `Welche Disks von ${host} soll Ceph bekommen?`,
        intro:
          'Alle sind leer. Die gewählten werden Ceph-Disks (OSDs), und alles darauf geht verloren. Eine Disk, die du auslässt, bleibt, wie sie ist; der nächste Lauf fragt wieder danach. Nach einer Disk, die du seit dem letzten Lesen geleert hast, wird gleich danach einzeln gefragt.',
        use: (n) =>
          n === 0
            ? 'Disks verwenden'
            : n === 1
              ? '1 Disk für Ceph verwenden'
              : `${n} Disks für Ceph verwenden`,
        none: 'Keine verwenden',
        empty: 'leer',
      },
    },
    applied: {
      setup: 'Einrichtungsskript',
      cluster: 'Cluster-Skript',
      backup: 'Skript des Backup-Servers',
    },
    steps: {
      join: 'Beitritt zum Cluster',
      read: 'Lesen',
      check: 'Prüfung',
      setup: 'Probelauf des Einrichtungsskripts',
      cluster: 'Probelauf des Cluster-Skripts',
      backup: 'Probelauf des Skripts des Backup-Servers',
      disks: 'Daten-Disks leeren',
      restore: 'Gäste zurückholen',
    },
    runAt: (step, at) => `${step}, ${at}`,
    output: 'Ausgabe',
    summary: {
      open: 'Ausgabe zeigen',
      show: 'Zusammenfassung zeigen',
      full: 'Ganze Ausgabe zeigen',
      problems: (n) => (n === 1 ? '1 Problem' : `${n} Probleme`),
      changes: (n) => (n === 1 ? '1 Änderung' : `${n} Änderungen`),
      allRight: 'alles richtig',
      stillOpen: 'noch offen',
      diff: 'Änderung zeigen',
      marks: {
        ok: 'Richtig',
        change: 'Änderung',
        command: 'Führt aus',
        problem: 'Problem',
        note: 'Hinweis',
      },
    },
    noOutput: 'Noch keine Ausgabe',
    results: {
      restarting: 'Der Server startet neu. Er wird gelesen, sobald er antwortet',
      waiting:
        'Zurzeit keine Verbindung, StrataProx versucht es weiter. Das Skript braucht sie nicht und läuft weiter, ausser der Server ist aus: Dann steht das hier, sobald er zurück ist',
      reboot: 'Fertig. Der Server startet jetzt neu',
      outdated:
        'Auf dem Server ist der Block einer älteren Version. Dort den Block von Hand (unter den Servern) nochmals ausführen, dann diesen Schritt wiederholen.',
      lost: 'Der Server ist neu gestartet oder war ohne Strom, während das Skript lief. Der Probelauf zeigt, was noch fehlt',
      running: 'Läuft …',
      ok: 'Fertig',
      stopped: 'Gestoppt',
      refused: 'Vom Server abgelehnt',
      hostKey:
        'Der Server hat einen anderen Host-Schlüssel als den bestätigten. Wurde er neu installiert, dort den Block ausführen und neu verbinden; sonst sitzt vielleicht jemand dazwischen.',
      denied:
        'Der Server nimmt den Schlüssel von StrataProx nicht mehr an. Gib oben einmal sein root-Passwort ein, oder führ den Block unter den Servern dort in einer Root-Shell aus.',
      unreachable: 'Keine Verbindung',
      failed: 'Mit einem Fehler beendet',
      blocked: 'Wartet, bis zuerst etwas anderes erledigt ist',
      data: 'Mit einem Fehler beendet',
    },
    refused: {
      pve: 'Er ist kein Proxmox-VE-Server, oder sein Dienst pve-cluster läuft nicht.',
      host: (name) => `Er heisst ${name}, anders als geplant. Adresse oder Hostnamen prüfen.`,
      guests: (n) => `Er oder sein Cluster hat Gäste (${n}).`,
      cluster: (name) => `Er ist in einem anderen Cluster als geplant (${name}).`,
      pbs: 'Er ist kein Proxmox Backup Server.',
      datastore: (names) => `Er hat schon andere Datastores (${names}).`,
    },
    end: {
      title: 'Bereitstellung beenden',
      text: 'Entfernt den Schlüssel von allen verbundenen Servern und löscht ihn danach hier, samt der Ausgabe aller Läufe.',
      keepReading: 'Die Server für den Betrieb verbunden lassen',
      keepReadingText: (host) =>
        `StrataProx liest die Server dann jede Nacht und zeigt, wie es ihnen geht, und du musst sie nicht nochmals verbinden. Dafür bleibt ein Schlüssel, der nur das Sammelskript auf ${host} starten kann, und der liest nur. In einem Cluster teilen sich die Server die Schlüssel von root, darum steht er auf allen. Unter Verbindungen kannst du ihn jederzeit entfernen.`,
      notRead: 'Die Verbindung für den Betrieb liess sich nicht einrichten',
      notReadText:
        'Die Bereitstellung ist nicht beendet. Beende sie ohne die Verbindung und verbinde die Server später unter Verbindungen, mit dem Root-Passwort.',
      button: 'Beenden und Schlüssel entfernen',
      confirm: 'Bereitstellung beenden? Ihr Schlüssel und die Ausgabe aller Läufe werden gelöscht.',
      running: (hosts) =>
        `Auf ${hosts} gilt noch ein Skript als laufend. Wurde der Server neu installiert oder gibt es ihn nicht mehr, antwortet er nie mehr: Das Beenden der Bereitstellung hört auf, auf ihn zu warten.`,
      confirmOpen: (steps) =>
        `Noch offen, und von da an von Hand:\n${steps}\n\nKommt etwas, das sie brauchen, erst später, etwa der Backup-Server: Mit „Server noch einmal einrichten …“ macht StrataProx sie dann. Bis er da ist, wird nichts gesichert.`,
      confirmRunning: (hosts) =>
        `Bereitstellung beenden? Auf ${hosts} gilt noch ein Skript als laufend; StrataProx verfolgt es nicht mehr, und läuft es dort noch, kann es abbrechen, wenn der Schlüssel entfernt wird. Der Schlüssel und die Ausgabe aller Läufe werden gelöscht.`,
      left: (hosts) =>
        `Der Schlüssel liess sich nicht entfernen von: ${hosts}. Hier wurde nichts gelöscht.`,
      leftText: 'Dort selbst mit diesem Befehl entfernen, dann die Bereitstellung beenden:',
      force: 'Ohne diese Server beenden',
      lockedText:
        'Der Schlüssel ist gesperrt, darum kann StrataProx ihn nicht von den Servern entfernen. Oben entsperren oder ohne Passphrase auf jedem Server diesen Befehl ausführen:',
      forget: 'Beenden, ohne den Schlüssel zu entfernen',
    },
  },
  access: {
    title: 'Einstellungen',
    intro:
      'Für StrataProx selbst: deine Anmeldung, wer sich sonst anmelden kann, das Zertifikat und wer angemeldet ist. Wie ein Cluster gebaut ist, stellst du in seinem Projekt ein.',
    onlyService:
      'Nur für StrataProx im eigenen Netzwerk. Hier auf der öffentlichen Website gibt es keine Anmeldung.',
    noLogin: 'Dieses StrataProx läuft ohne Anmeldung',
    noLoginText:
      'Das ist auf einer Testseite so. Passwort, Personen, Zertifikat und Anmeldungen gibt es, wenn StrataProx im eigenen Netzwerk mit einer Anmeldung läuft. Was ohne sie geht, steht hier darunter.',
    unknownBrowser: 'Unbekannter Browser',
    first: {
      title: 'Erste Schritte',
      text: 'Was ein neues StrataProx einmal braucht, unabhängig von deinen Projekten.',
      hide: 'Liste ausblenden',
      go: 'Dorthin',
      optional: 'freiwillig',
      done: 'erledigt',
      hint: (n) =>
        n === 1
          ? '1 erster Schritt für StrataProx selbst ist noch offen'
          : `${n} erste Schritte für StrataProx selbst sind noch offen`,
      hintGo: 'Ansehen',
      recovery: {
        title: 'Wiederherstellungscodes erstellen',
        text: 'Ohne sie hilft bei verlorenem Telefon nur ein Zurücksetzen im Container.',
      },
      zone: {
        title: 'Die Uhr stellen',
        text: (zone) =>
          `StrataProx geht nach ${zone}, dein Browser nach einer anderen Zeit. Das nächtliche Lesen und fällige Aufgaben folgen seiner Uhr.`,
        use: (zone) => `${zone} verwenden`,
      },
      backup: {
        title: 'StrataProx sichern',
        text: 'Leg eine Passphrase fest, und StrataProx sichert sich jede Nacht: Projekte, Verbindungen, Personen und Einstellungen.',
        tick: 'Es ist anders gesichert',
      },
      certificate: {
        title: 'Eigenes Zertifikat verwenden',
        text: 'Dann warnen die Browser nicht mehr.',
      },
    },
    certificate: {
      title: 'Zertifikat',
      selfMade:
        'StrataProx hat es selbst erstellt, deshalb warnt jeder Browser einmal. Vergleiche den Fingerabdruck dort mit diesem. Mit einem eigenen Zertifikat warnt kein Browser.',
      own: 'Dein eigenes. Wird es erneuert, setz hier das neue ein.',
      unusable:
        'Dein eigenes Zertifikat im Datenordner lässt sich nicht verwenden: Es ist beschädigt, oder sein Schlüssel fehlt. Setz es nochmals ein, oder geh zurück zum eigenen von StrataProx.',
      madeBy: 'Erstellt von',
      itself: 'StrataProx',
      until: 'Gültig bis',
      names: 'Für',
      fingerprint: 'Fingerabdruck (SHA-256)',
      ends: (days) =>
        days === 0
          ? 'Es läuft heute ab. Setz ein neues ein.'
          : `Es läuft in ${days === 1 ? '1 Tag' : `${days} Tagen`} ab. Setz ein neues ein.`,
      notCovered: (host) =>
        `Es enthält „${host}“ nicht, womit du diese Seite geöffnet hast, deshalb warnt der Browser hier.`,
      use: 'Eigenes Zertifikat verwenden',
      replace: 'Ein neues einsetzen',
      useNow: 'Dieses Zertifikat verwenden',
      how: 'Von der Zertifizierungsstelle deiner Firma, oder von Let’s Encrypt für einen eigenen Namen. Es muss den Namen oder die Adresse enthalten, womit du StrataProx öffnest.',
      iso: 'Ein bereits gebautes Installer-ISO kennt das heutige Zertifikat. Baue es danach neu.',
      cert: 'Zertifikat',
      certHint: 'Als PEM-Text. Die Zertifikate seiner Stelle dürfen in derselben Datei folgen.',
      key: 'Privater Schlüssel',
      keyHint: 'Als PEM-Text, ohne Passphrase. Er geht nur an StrataProx.',
      file: 'Datei wählen',
      used: 'Das neue Zertifikat ist in Gebrauch. Der Browser übernimmt es, wenn du die Seite das nächste Mal öffnest.',
      forget: 'Zurück zu dem von StrataProx',
      forgetText:
        'Dein Zertifikat und sein Schlüssel werden hier gelöscht. Die Browser warnen dann wieder.',
      forgotten: 'StrataProx verwendet wieder sein eigenes Zertifikat.',
      problems: {
        certificate: 'Das ist kein Zertifikat als PEM-Text, oder es ist zu schwach.',
        key: 'Das ist kein privater Schlüssel als PEM-Text.',
        encrypted: 'Der Schlüssel hat eine Passphrase. Setz ihn ohne ein.',
        mismatch: 'Der Schlüssel gehört nicht zu diesem Zertifikat.',
        ended: 'Dieses Zertifikat ist heute nicht gültig.',
      },
    },
    proof: {
      password: 'Aktuelles Passwort',
      code: 'Code',
      codeHint:
        'Aus der Authenticator-App, oder ein Wiederherstellungscode. Jeder Code gilt einmal: Warte direkt nach dem Anmelden auf den nächsten.',
      cancel: 'Abbrechen',
    },
    password: {
      title: 'Passwort',
      text: 'Wenn du es änderst, werden alle anderen Browser abgemeldet.',
      change: 'Passwort ändern',
      done: 'Das Passwort ist geändert. Alle anderen Browser sind abgemeldet.',
    },
    authenticator: {
      title: 'Authenticator',
      text: 'Für ein anderes Telefon oder eine andere App. Der alte gilt, bis der neue einen richtigen Code zeigt; dann werden alle anderen Browser abgemeldet.',
      change: 'Anderen Authenticator einrichten',
      next: 'Weiter',
      scan: 'Scanne das mit der neuen App und gib dann die 6 Ziffern ein, die sie zeigt.',
      newCode: 'Code aus der neuen App',
      finish: 'Neuen Authenticator verwenden',
      keep: 'Den alten behalten',
      expired: 'Das hat länger als 15 Minuten gedauert. Bitte beginne nochmals.',
      done: 'Ab jetzt gilt der neue Authenticator. Den Eintrag im alten kannst du löschen.',
    },
    recovery: {
      title: 'Wiederherstellungscodes',
      text: 'Für den Fall, dass das Telefon verloren geht: Jeder meldet einmal an, mit dem Passwort, statt eines Codes aus der App.',
      never: 'Noch keine Wiederherstellungscodes',
      none: 'Keine Wiederherstellungscodes mehr',
      noneText:
        'Geht das Telefon verloren, hilft dann nur ein Zurücksetzen im Container. Erstelle welche und bewahre sie getrennt vom Telefon auf.',
      noneInvited:
        'Geht das Telefon verloren, kann dich nur die Administration wieder hereinlassen. Erstelle welche und bewahre sie getrennt vom Telefon auf.',
      go: 'Wiederherstellungscodes erstellen',
      make: 'Wiederherstellungscodes erstellen',
      makeNew: 'Neue erstellen',
      left: (n, day) => `Noch ${n === 1 ? '1 Code' : `${n} Codes`}, erstellt am ${day}.`,
      newVoid: 'Neue ersetzen die alten.',
      shownOnce:
        'Sie werden nur jetzt gezeigt. Bewahre sie im Passwortmanager oder auf Papier auf, nicht nur auf dem Telefon.',
      download: 'Als Datei herunterladen',
      copy: 'Kopieren',
      copied: 'Kopiert',
      stored: 'Ich habe sie aufbewahrt',
      fileName: 'strataprox-wiederherstellungscodes.txt',
      file: (host) => `Wiederherstellungscodes für StrataProx (${host}). Jeder gilt einmal.`,
    },
    lost: {
      title: 'Du hast dich mit einem Wiederherstellungscode angemeldet',
      text: (left) =>
        `Noch ${left === 1 ? '1 Code' : `${left} Codes`}. Ist das Telefon verloren, richte jetzt einen anderen Authenticator ein; das braucht einen weiteren Code.`,
      go: 'Anderen Authenticator einrichten',
    },
    failed: {
      title: (n) => `${n} Fehlversuche seit der vorletzten Anmeldung`,
      text: 'Warst du das nicht, sieh unten nach, woher sie kamen. Nach fünf hintereinander muss eine Adresse warten.',
    },
    sessions: {
      title: 'Jetzt angemeldet',
      text: 'Eine Anmeldung gilt 12 Stunden, oder bis StrataProx neu startet.',
      docker:
        'Docker zeigt seine eigene Adresse statt deiner. Erscheinen andere Computer mit derselben, kann StrataProx sie nicht unterscheiden, und fünf Fehlversuche lassen alle warten.',
      current: 'dieser Browser',
      since: (at) => `seit ${at}`,
      end: 'Abmelden',
      endAll: 'Alle anderen Browser abmelden',
      ended: 'Dieser Browser ist abgemeldet.',
      endedAll: 'Alle anderen Browser sind abgemeldet.',
    },
    unlock: {
      action: 'Entsperren',
      text: (minutes) =>
        `Du wirst nur einmal gefragt: Danach kannst du Personen, Zertifikat und Backups ändern, bis ${minutes} Minuten lang nichts geändert wurde.`,
      open: 'Personen, Zertifikat und Backups sind entsperrt.',
      left: (time) =>
        `In ${time} sperren sie sich von selbst; jede Änderung lässt die Zeit neu beginnen.`,
      lock: 'Jetzt sperren',
    },
    users: {
      title: 'Personen',
      text: 'Alle bekommen eine eigene Anmeldung, mit einem Passwort und einem Authenticator, die nur sie kennen. Vor der ersten Änderung entsperrst du das mit deinem Passwort und einem Code.',
      me: (name, role) => `Du bist angemeldet als ${name} (${role}).`,
      name: 'Name',
      nameHint: 'Damit wird angemeldet. Buchstaben, Ziffern, Leerzeichen und . _ @ -',
      role: 'Was erlaubt ist',
      roles: {
        admin: {
          title: 'Administration',
          text: 'Alles, für alle Kunden: auch Server einrichten und verbinden und sich um StrataProx und seine Personen kümmern.',
        },
        member: {
          title: 'Ausgewählte Kunden und Projekte',
          text: 'Was du unten auswählst, und sonst nichts. Nichts auf den Servern, nichts an StrataProx selbst.',
        },
      },
      rights: {
        title: 'Was sichtbar und änderbar ist',
        all: 'Alle Kunden',
        allHint: 'Auch die, die später dazukommen.',
        levels: { none: 'Nichts', view: 'Ansehen', edit: 'Bearbeiten' },
        of: (name) => `Rechte für ${name}`,
        projectsOf: (name) => `Projekte von ${name}`,
        exceptions: (n) => (n === 1 ? '1 Projekt weicht ab' : `${n} Projekte weichen ab`),
        nothing: 'Sieht noch nichts',
        team: 'Gehört zu unserem Team',
        teamText:
          'Sieht auch, wer was gemacht hat, dazu Notizen unter Kollegen, Preise und Bestellungen. Lass es aus für jemanden beim Kunden. Wer ein Projekt bearbeiten darf, sieht sie dort in jedem Fall.',
        copy: 'Gleiche Rechte wie …',
        copyHint: 'Übernimmt die Rechte einer anderen Person; du kannst sie hier noch ändern.',
        copied: (name) => `Das sind die Rechte von ${name}. Ändere sie, wenn du willst.`,
        needed: 'Wähl mindestens einen Kunden oder ein Projekt.',
      },
      states: {
        invited: 'eingeladen, noch nicht angemeldet',
        expired: 'die Einladung ist abgelaufen',
      },
      add: 'Jemanden hinzufügen',
      actions: {
        role: 'Rechte ändern',
        invite: 'Neu einladen',
        handOver: 'Geht, oder Login verloren',
        remove: 'Entfernen',
      },
      askRole: (name) => `Das gilt sofort; ${name} bleibt angemeldet.`,
      askInvite: (name) =>
        `Bei verlorenem Telefon oder Passwort: Die Anmeldung von ${name} gilt nicht mehr, und mit einem neuen Code lässt sich eine andere wählen.`,
      askRemove: (name) =>
        `${name} wird sofort abgemeldet und kann sich nicht mehr anmelden. Die Projekte bleiben.`,
      added: (name) => `${name} wurde hinzugefügt.`,
      invitedAgain: (name) => `${name} hat eine neue Einladung.`,
      roleChanged: (name) => `${name} hat jetzt andere Rechte.`,
      removed: (name) => `${name} wurde entfernt.`,
      pass: (name) => `Gib das an ${name} weiter`,
      passText: (until) =>
        `Der Code wird nur jetzt gezeigt und gilt einmal, bis am ${until}. Am besten gibst du ihn persönlich weiter oder in einer Nachricht, die sonst niemand lesen kann.`,
      message: (link, name, code) => `${link}\nName: ${name}\nCode: ${code}`,
      viewer:
        'Du kannst dieses Projekt ansehen, nicht ändern. Das Recht dazu kann dir die Administration geben.',
      refused: 'Nicht geändert: Du darfst dieses Projekt nur ansehen.',
      refusedShort: 'Nur ansehen',
      own: {
        title: 'Dein Name',
        text: 'Unter ihm steht, was du machst, zum Beispiel eine erledigte Aufgabe. Du kannst dich auch damit anmelden; „admin“ geht weiterhin.',
        save: 'Namen speichern',
        done: 'Dein Name ist gespeichert.',
      },
      onlyOne: {
        title: 'Eine zweite Person für die Administration',
        text: 'Verlierst du Telefon und Wiederherstellungscodes, kann dich nur eine andere Person mit Administrationsrecht ohne Befehl auf dem Server neu einladen.',
      },
      askInviteFirst: (name) =>
        `${name} ist das Konto vom Anfang. Bis der neue Code verwendet wird, kann es sich nicht anmelden. Geht diese Person: Wer übernimmt, benutzt den Code und trägt danach unter „Personen“ den eigenen Namen ein. Dieses Konto bleibt immer. Ändere auch, wer auf dem Notfallblatt zuständig ist, und nimm ihren SSH-Schlüssel von den Servern.`,
      onlyLook:
        'Die Server neu lesen können nur Personen, die bearbeiten oder administrieren dürfen.',
    },
    records: {
      title: 'Anmeldungen und Änderungen',
      text: 'Die letzten 100, und die letzten 50 Fehlversuche. Was eingegeben wurde, wird nie aufbewahrt.',
      none: 'Noch nichts.',
      head: ['Wann', 'Was', 'Von', 'Browser'],
      failed: (n) => (n === 1 ? 'Fehlversuch' : `${n} Fehlversuche`),
      events: {
        in: 'Angemeldet',
        recovery: 'Mit einem Wiederherstellungscode angemeldet',
        setup: 'Anmeldung eingerichtet',
        password: 'Passwort geändert',
        authenticator: 'Anderer Authenticator eingerichtet',
        codes: 'Neue Wiederherstellungscodes erstellt',
        ended: 'Andere Browser abgemeldet',
        unlocked: 'Für Änderungen entsperrt',
        notUnlocked: 'Falsches Passwort oder falscher Code, schon angemeldet',
        userAdded: 'Jemand wurde hinzugefügt',
        userRole: 'Rechte geändert',
        userInvited: 'Neu eingeladen',
        userRemoved: 'Jemand wurde entfernt',
        customerAdded: 'Kunde hinzugefügt',
        customerRemoved: 'Kunde ist gegangen',
      },
      all: (n) => `Alle ${n} anzeigen`,
    },
  },
  page: {
    name: 'Name',
    nameFirst: 'Hast du StrataProx selbst eingerichtet? Lass das leer oder gib admin ein.',
    lostInvited:
      'Wenn du eingeladen wurdest, bitte die Administration um eine neue Einladung. Für das erste Konto:',
    join: 'Einladung annehmen',
    joinSteps: ['Einladung', 'Passwort', 'Authenticator'],
    joinIntro: 'Gib den Namen und den Code ein, die du bekommen hast.',
    joinPassword: 'Wähl jetzt das Passwort, mit dem du dich anmeldest. Niemand sonst erfährt es.',
    joinExpired:
      'Das dauerte länger als 15 Minuten, oder die Einladung wurde zurückgezogen. Bitte beginne von vorn.',
    invitation: 'Code der Einladung',
    login: 'Anmelden',
    password: 'Passwort',
    code: 'Code aus der Authenticator-App',
    setup: 'Anmeldung einrichten',
    steps: ['Einrichtungscode', 'Passwort', 'Authenticator'],
    done: 'erledigt',
    setupIntro:
      'StrataProx hat noch keine Anmeldung. Mit dem Einrichtungscode zeigst du, dass du Zugriff darauf hast, wo es läuft. Er steht am Ende der Installation; so siehst du ihn wieder:',
    inContainer: 'Im Container',
    withDocker: 'Mit Docker, im Ordner von compose.yaml',
    setupCode: 'Einrichtungscode',
    passwordIntro:
      'Der Einrichtungscode stimmt. Wähl jetzt das Passwort, mit dem du dich anmelden wirst.',
    newPassword: (min) => `Neues Passwort (mindestens ${min} Zeichen)`,
    repeat: 'Passwort wiederholen',
    next: 'Weiter',
    secondIntro:
      'Zum Anmelden brauchst du auch einen Code aus einer Authenticator-App, auf dem Telefon oder im Passwortmanager. Scanne das hier damit und gib dann die 6 Ziffern ein, die sie zeigt.',
    openApp: 'Authenticator-App auf diesem Gerät öffnen',
    key: 'Oder diesen Schlüssel eintippen',
    noCode: 'Kein Telefon zur Hand?',
    recovery: 'Wiederherstellungscode, statt des Codes',
    qr: 'QR-Code für die Authenticator-App',
    finish: 'Fertigstellen',
    hadBackup:
      'StrataProx ging verloren, und du hast ein Backup? Richte zuerst diese Anmeldung ein; die Seite danach führt zum Backup.',
    invited: 'Ich wurde eingeladen und melde mich zum ersten Mal an',
    joined: 'Ich habe mich schon einmal angemeldet',
    lost: 'Passwort oder Authenticator verloren?',
    lostText:
      'Führ das dort aus, wo StrataProx läuft. Es meldet alle ab und zeigt einen neuen Einrichtungscode, mit dem du die Anmeldung neu einrichtest. Deine Projekte bleiben.',
  },
  errors: {
    unlock: 'Es ist wieder gesperrt. Gib Passwort und Code noch einmal ein.',
    invitation:
      'Name oder Code ist falsch, oder die Einladung ist abgelaufen. Klappt es nicht, bitte um eine neue.',
    name: 'Dieser Name geht nicht. Er hat 1 bis 40 Buchstaben, Ziffern, Leerzeichen oder . _ @ - und beginnt mit einem Buchstaben oder einer Ziffer.',
    taken: 'Diesen Namen hat schon jemand.',
    unknownUser: 'Diese Person ist nicht mehr in der Liste. Lade die Seite neu.',
    role: 'Dein Konto darf das nicht.',
    login:
      'Passwort oder Code ist falsch, oder der Code wurde schon verwendet. Jeder Code gilt einmal: Warte auf den nächsten.',
    locked: (minutes) =>
      `Zu viele Fehlversuche. In ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'} erneut versuchen.`,
    busy: 'Zu viele Anmeldungen gleichzeitig. Gleich noch einmal versuchen.',
    setupCode:
      'Dieser Einrichtungscode ist falsch. Er hat 16 Buchstaben und Ziffern, darunter keine 0, 1, 8 oder 9.',
    short: (min) => `Das Passwort braucht mindestens ${min} Zeichen.`,
    long: 'Das Passwort ist zu lang.',
    different: 'Die beiden Passwörter sind verschieden.',
    code: 'Der Code ist falsch. Nimm den neuesten, und prüf, ob die Uhren von Telefon und Container stimmen.',
    expired:
      'Das hat länger als 15 Minuten gedauert. Bitte beginne nochmals mit dem Einrichtungscode.',
  },
};

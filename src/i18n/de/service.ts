import type { service as en } from '../en/service.ts';
import type { Translation } from '../types.ts';

export const service: Translation<typeof en> = {
  signOut: 'Abmelden',
  signedOut: {
    title: 'Du bist abgemeldet',
    text: 'Die Anmeldung ist abgelaufen oder der Dienst wurde neu gestartet. Deine Projekte sind weiterhin in diesem Browser.',
    again: 'Neu anmelden',
  },
  reading: {
    title: 'Über SSH auslesen',
    none: 'Noch kein Server verbunden. In einem Cluster reicht einer: er liest die anderen mit aus.',
    connect: 'Server verbinden',
    cancel: 'Abbrechen',
    now: 'Jetzt auslesen',
    running: 'Wird ausgelesen …',
    use: 'Letzten Stand verwenden',
    remove: 'Entfernen',
    removeConfirm: (address) =>
      `${address} und den letzten Stand aus dem Dienst entfernen? Der Schlüssel bleibt auf dem Server, bis du dort „bash /root/strataprox-reader.sh --remove“ ausführst.`,
    never: 'Noch nicht ausgelesen',
    last: (at, name, servers) => `${name}, ${servers} Server, ausgelesen ${at}`,
    someFailed: (n) =>
      `${n} Server des Clusters ${n === 1 ? 'konnte' : 'konnten'} nicht ausgelesen werden`,
    failedAt: (at) => `Versuch vom ${at} fehlgeschlagen:`,
    outdated:
      'Das Sammelskript auf diesem Server ist nicht das dieser Version. Dort den Block unter „Server verbinden“ noch einmal ausführen.',
    step1: '1. Auslesen auf dem Server erlauben',
    step1Text:
      'Den Block in eine Root-Shell des Servers kopieren oder herunterladen und mit bash ausführen. Er installiert das Sammelskript und einen Schlüssel, der nur dieses starten kann. Die letzte Zeile zeigt einen Fingerabdruck.',
    script: 'Auslesen erlauben',
    step2: '2. Verbinden',
    address: 'Name oder Adresse',
    addressHint: 'So, wie der Dienst ihn erreicht; mit :Port, falls SSH nicht 22 nutzt.',
    check: 'Prüfen',
    checking: 'Wird geprüft …',
    compare: 'Der Server zeigt diesen Fingerabdruck. Ist es derselbe wie in seiner Shell?',
    same: 'Ist derselbe, verbinden',
    kinds: {
      hostKey:
        'der Server hat einen anderen Host-Schlüssel als den bestätigten. Wurde er neu installiert, hier entfernen und neu verbinden; sonst sitzt vielleicht jemand dazwischen.',
      denied:
        'der Server nimmt den Schlüssel nicht an. Dort den Block unter „Server verbinden“ ausführen.',
      unreachable: 'keine Verbindung.',
      failed: 'das Sammelskript lief nicht bis zum Ende.',
      data: 'die Antwort ist keine Datei des Sammelskripts.',
    },
  },
  failures: {
    address: 'Das ist kein Name und keine IPv4-Adresse.',
    noAnswer: 'Dort antwortet kein SSH-Server.',
    known: 'Dieser Server ist schon verbunden.',
    notFound: 'Der Dienst kennt diesen Server nicht mehr.',
    busy: 'Auf diesem Server läuft schon etwas.',
    input: 'Der Dienst nimmt das nicht an.',
    signedOut: 'Du bist abgemeldet. Seite neu laden, um dich wieder anzumelden.',
    offline: 'Der Dienst antwortet nicht.',
    exists: 'Es gibt schon eine Bereitstellung. Diese zuerst beenden.',
    short: 'Die Passphrase braucht mindestens 12 Zeichen.',
    passphrase: 'Die Passphrase ist falsch.',
    dryFirst:
      'Zuerst den Probelauf machen. Er muss der letzte Lauf dieses Skripts sein, mit dem Plan, wie er jetzt ist.',
    answered: 'Diese Frage ist schon beantwortet, oder das Skript stellt sie nicht mehr.',
    closed: 'Der Schlüssel ist gesperrt. Zuerst die Passphrase eingeben.',
    differs:
      'Der Plan hat jetzt andere Server, Adressen oder einen anderen Clusternamen als beim Start. Diese Bereitstellung beenden und eine neue starten.',
    running:
      'Dieses Projekt beschreibt einen laufenden Cluster. Nur neue Server lassen sich einrichten.',
    addresses: 'Nicht jeder Server hat im Plan eine Management-Adresse.',
    names: 'Ein Server- oder Clustername hat Zeichen, die Proxmox VE nicht erlaubt.',
  },
  deploy: {
    title: 'Server einrichten',
    eyebrow: 'Selbst gehostet',
    intro:
      'Der Dienst führt die Skripte des Bereitstellungsplans über SSH auf deinen neuen Servern aus und zeigt ihre Ausgabe hier. Nichts ändert sich, bevor du den Probelauf gesehen und das Skript gestartet hast.',
    back: 'Zurück zum Bereitstellungsplan',
    offer: 'Dieser Container kann die Skripte für dich ausführen',
    offerText:
      'Er verbindet sich über SSH mit den neuen Servern, zeigt den Probelauf und führt die Skripte dann aus.',
    offerOpen: 'Server einrichten',
    unavailable: {
      title: 'Dieser Container liest Server nur aus',
      text: 'Server einrichten ist für einen Container in einem Staging-Netz gedacht. Um es zu erlauben, den Dienst mit „bash install.sh --deploy“ noch einmal installieren.',
      page: 'Das geht nur mit der selbst gehosteten Ausgabe, weil eine Webseite keine SSH-Verbindungen öffnen kann.',
    },
    running:
      'Dieses Projekt beschreibt einen laufenden Cluster. Nur neue Server lassen sich einrichten.',
    start: {
      title: 'Bereitstellung starten',
      text: 'Der Dienst erzeugt einen Schlüssel nur für diese Bereitstellung. Damit handelt er auf diesen Servern als root. Darum wird der Schlüssel verschlüsselt gespeichert und am Ende von den Servern entfernt.',
      servers: 'Server im Plan',
      noAddress: 'keine Adresse',
      passphrase: 'Passphrase',
      passphraseHint:
        'Mindestens 12 Zeichen. Nach einem Neustart des Dienstes wird sie wieder gebraucht. Sie wird nicht gespeichert und lässt sich nicht zurücksetzen.',
      repeat: 'Passphrase wiederholen',
      different: 'Die beiden Passphrasen sind verschieden.',
      button: 'Starten',
      working: 'Wird gestartet …',
    },
    locked: {
      title: 'Der Schlüssel ist gesperrt',
      text: 'Der Dienst wurde neu gestartet oder du hast den Schlüssel gesperrt. Gib die Passphrase dieser Bereitstellung ein.',
      button: 'Entsperren',
    },
    lock: 'Schlüssel sperren',
    other: (name) =>
      `Diese Bereitstellung wurde für das Projekt „${name}“ gestartet, geöffnet ist ein anderes.`,
    allow: {
      title: '1. Auf jedem Server erlauben',
      text: 'Diesen Block in einer Root-Shell jedes neuen Servers ausführen. Er installiert den Schlüssel nur, wenn der Server keine Gäste hat, in keinem Cluster ist und ausser dem Speicher des Installers keinen hat. Die letzte Zeile zeigt einen Fingerabdruck.',
      script: 'Bereitstellung erlauben',
    },
    order: {
      title: 'Die Reihenfolge',
      cluster: [
        'Auf jedem Server: Probelauf des Setup-Skripts, dann ausführen. Nach einem Neustart beides wiederholen, bis nichts mehr zu ändern ist.',
        'Auf dem ersten Server: Probelauf des Cluster-Skripts, dann ausführen. Es erstellt den Cluster und hält dort an.',
        'Die anderen Server nacheinander beitreten lassen.',
        'Auf dem ersten Server: nochmals das Cluster-Skript, zuerst als Probelauf. Es richtet Speicher, Backup und Sicherheit ein.',
        'Das Ergebnis mit dem Plan vergleichen. Die Seite liest die Server nach jedem Skript selbst aus.',
      ],
      single: [
        'Probelauf des Setup-Skripts, dann ausführen. Nach einem Neustart beides wiederholen, bis nichts mehr zu ändern ist.',
        'Probelauf des Speicher-Skripts, dann ausführen.',
        'Das Ergebnis mit dem Plan vergleichen. Die Seite liest die Server nach jedem Skript selbst aus.',
      ],
      backup: 'Das Skript für den Backup-Server läuft vorerst noch von Hand.',
      check: 'Mit dem Plan vergleichen',
    },
    servers: {
      apply: {
        setup: 'Setup-Skript ausführen',
        cluster: 'Cluster-Skript ausführen',
        storage: 'Speicher-Skript ausführen',
      },
      join: 'Dem Cluster beitreten',
      joined: 'Im Cluster',
      read: 'Server auslesen',
      confirm: (script, host) =>
        `${script} auf ${host}? Das ändert den Server. Bevor das Skript das Netzwerk neu lädt, Disks löscht oder neu startet, fragt es hier.`,
      confirmJoin: (host, cluster) => `${host} dem Cluster ${cluster} beitreten lassen?`,
      confirmStop: (host) =>
        `Skript auf ${host} stoppen? Was es gerade tat, bleibt halb fertig. Später erneut ausführen, um weiterzumachen.`,
      title: '2. Verbinden und einrichten',
      text: 'Jeder Schritt prüft zuerst auf dem Server selbst, dass dieser weiterhin keine Gäste hat und in keinem anderen Cluster ist.',
      notConnected: 'Nicht verbunden',
      connected: (fingerprint) => `Verbunden, ${fingerprint}`,
      noAccess: (fingerprint) => `Nicht verbunden, Fingerabdruck bestätigt: ${fingerprint}`,
      connect: 'Verbinden',
      again: 'Neu verbinden',
      check: 'Server prüfen',
      setup: 'Probelauf: Setup-Skript',
      cluster: 'Probelauf: Cluster-Skript',
      storage: 'Probelauf: Speicher-Skript',
      stop: 'Stoppen',
    },
    question: {
      title: 'Das Skript fragt',
      yes: 'Ja',
      no: 'Nein',
      send: 'Senden',
      later: 'Für später lassen',
      erase: (host) => `Um die Disks zu löschen, den Namen des Servers eingeben: ${host}`,
      eraseButton: 'Löschen und weiter',
      locked: 'Zum Antworten den Schlüssel entsperren.',
    },
    applied: { setup: 'Setup-Skript', cluster: 'Cluster-Skript' },
    steps: {
      join: 'Beitritt zum Cluster',
      read: 'Auslesen',
      check: 'Prüfung',
      setup: 'Probelauf des Setup-Skripts',
      cluster: 'Probelauf des Cluster-Skripts',
    },
    runAt: (step, at) => `${step}, ${at}`,
    output: 'Ausgabe',
    noOutput: 'Noch keine Ausgabe',
    results: {
      restarting: 'Der Server startet neu. Er wird ausgelesen, sobald er antwortet',
      waiting:
        'Zurzeit keine Verbindung. Das Skript läuft weiter, und der Dienst versucht es weiter',
      reboot: 'Fertig. Der Server startet jetzt neu',
      outdated:
        'Auf dem Server ist der Block einer älteren Version. Dort den Block aus Schritt 1 nochmals ausführen, dann diesen Schritt wiederholen.',
      lost: 'Der Server ist neu gestartet oder war ohne Strom, während das Skript lief. Der Probelauf zeigt, was noch fehlt',
      running: 'Läuft …',
      ok: 'Fertig',
      stopped: 'Gestoppt',
      refused: 'Vom Server abgelehnt',
      hostKey:
        'Der Server hat einen anderen Host-Schlüssel als den bestätigten. Wurde er neu installiert, dort den Block ausführen und neu verbinden; sonst sitzt vielleicht jemand dazwischen.',
      denied:
        'Der Server nimmt den Schlüssel nicht an. Dort den Block aus Schritt 1 ausführen. Er muss mit dem Fingerabdruck enden und nicht mit „The deploy key was NOT installed“. Danach neu verbinden.',
      unreachable: 'Keine Verbindung',
      failed: 'Mit einem Fehler beendet',
      data: 'Mit einem Fehler beendet',
    },
    refused: {
      pve: 'Er ist kein Proxmox-VE-Server, oder sein Dienst pve-cluster läuft nicht.',
      host: (name) => `Er heisst ${name}, anders als geplant. Adresse oder Hostnamen prüfen.`,
      guests: (n) => `Er oder sein Cluster hat Gäste (${n}).`,
      cluster: (name) => `Er ist in einem anderen Cluster als geplant (${name}).`,
    },
    end: {
      title: 'Bereitstellung beenden',
      text: 'Entfernt den Schlüssel von allen verbundenen Servern und löscht ihn danach hier, samt der Ausgabe aller Läufe.',
      button: 'Beenden und Schlüssel entfernen',
      confirm: 'Bereitstellung beenden? Ihr Schlüssel und die Ausgabe aller Läufe werden gelöscht.',
      left: (hosts) =>
        `Der Schlüssel liess sich nicht entfernen von: ${hosts}. Hier wurde nichts gelöscht.`,
      leftText: 'Dort selbst mit diesem Befehl entfernen, dann die Bereitstellung beenden:',
      force: 'Ohne diese Server beenden',
      lockedText:
        'Der Schlüssel ist gesperrt, darum kann der Dienst ihn nicht von den Servern entfernen. Oben entsperren oder ohne Passphrase auf jedem Server diesen Befehl ausführen:',
      forget: 'Beenden, ohne den Schlüssel zu entfernen',
    },
  },
  page: {
    login: 'Anmelden',
    password: 'Passwort',
    code: 'Code aus der Authenticator-App',
    setup: 'Anmeldung einrichten',
    setupIntro:
      'Dieser Dienst hat noch keine Anmeldung. Der Einrichtungscode steht in seinem Protokoll, damit nur jemand mit Zugriff auf den Container sie einrichten kann.',
    setupCode: 'Einrichtungscode',
    newPassword: (min) => `Neues Passwort (mindestens ${min} Zeichen)`,
    repeat: 'Passwort wiederholen',
    next: 'Weiter',
    second: 'Zweiter Faktor',
    secondIntro:
      'Den Code mit einer Authenticator-App scannen oder den Schlüssel eintippen. Danach den Code eingeben, den die App anzeigt.',
    key: 'Schlüssel',
    qr: 'QR-Code für die Authenticator-App',
    finish: 'Fertigstellen',
    lost: 'Passwort oder Authenticator verloren? Im Container „strataprox reset-login“ ausführen und die Anmeldung neu einrichten.',
  },
  errors: {
    login: 'Passwort oder Code ist falsch, oder der Code wurde schon verwendet.',
    locked: (minutes) =>
      `Zu viele Fehlversuche. In ${minutes} ${minutes === 1 ? 'Minute' : 'Minuten'} erneut versuchen.`,
    busy: 'Zu viele Anmeldungen gleichzeitig. Gleich noch einmal versuchen.',
    setupCode: 'Der Einrichtungscode ist falsch.',
    short: (min) => `Das Passwort braucht mindestens ${min} Zeichen.`,
    long: 'Das Passwort ist zu lang.',
    different: 'Die beiden Passwörter sind verschieden.',
    code: 'Der Code ist falsch. Prüfen, ob die Uhren von Telefon und Container stimmen.',
    expired: 'Das hat zu lange gedauert. Bitte von vorn beginnen.',
  },
};

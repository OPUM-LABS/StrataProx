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
    errors: {
      address: 'Das ist kein Name und keine IPv4-Adresse.',
      noAnswer: 'Dort antwortet kein SSH-Server.',
      known: 'Dieser Server ist schon verbunden.',
      notFound: 'Der Dienst kennt diesen Server nicht mehr.',
      busy: 'Dieser Server wird gerade ausgelesen.',
      input: 'Der Dienst nimmt das nicht an.',
      signedOut: 'Du bist abgemeldet. Seite neu laden, um dich wieder anzumelden.',
      offline: 'Der Dienst antwortet nicht.',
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

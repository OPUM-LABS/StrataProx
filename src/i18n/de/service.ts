import type { service as en } from '../en/service.ts';
import type { Translation } from '../types.ts';

export const service: Translation<typeof en> = {
  signOut: 'Abmelden',
  signedOut: {
    title: 'Du bist abgemeldet',
    text: 'Die Anmeldung ist abgelaufen oder der Dienst wurde neu gestartet. Deine Projekte sind weiterhin in diesem Browser.',
    again: 'Neu anmelden',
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

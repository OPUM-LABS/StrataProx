import type { home as en } from '../en/home.ts';
import type { Translation } from '../types.ts';

/** German texts — namespace "home". */
export const home: Translation<typeof en> = {
  title: 'Home',
  purpose: { production: 'Produktiv', homelab: 'Homelab' },
  next: {
    title: 'Nächster Schritt',
    begin: {
      title: 'Sag, was du bauen willst',
      text: 'Die erste Frage ist, wie viele Server es werden. Alles andere folgt aus den Antworten.',
      go: 'Mit den Servern beginnen',
    },
    /** The servers are not bought yet. */
    ordered: {
      title: 'Die Teile sind bestellt',
      text: 'Sind die Server da, sag es in der Planung; dann geht es mit dem Einrichten weiter. Was unter Vorbereiten zu Switches und Adressen steht, geht schon vorher.',
      go: 'Sie sind da',
    },
    toOrder: {
      title: 'Die Planung ist fertig: Bestell die Teile',
      text: 'Die Liste sagt, was zu kaufen ist, für den Lieferanten auch als Excel- oder Word-Datei. Sind die Server da, sag es unter Planung → Server; dann geht es mit dem Einrichten weiter.',
      go: 'Zur Bestellliste',
    },
    toPlan: {
      title: 'Die Planung ist fertig: Richte die Server ein',
      text: 'Der Bereitstellungsplan sagt Schritt für Schritt, was zu tun ist.',
      go: 'Zum Bereitstellungsplan',
    },
    due: {
      text: 'Erledige es und trag es ein. Dann weiss StrataProx, wann es wieder fällig ist.',
      go: 'Zu den Aufgaben',
    },
    read: {
      never: 'Lies die Server aus',
      again: 'Lies die Server neu aus',
      failed:
        'Der letzte Versuch, sie auszulesen, hat nicht geklappt. Was hier steht, stammt vom Auslesen davor.',
    },
    show: 'Zeig es mir',
    goOn: 'Weitermachen',
    toDesign: 'Zur Einstellung',
    done: {
      planned: 'Nichts ist offen',
      building: 'Nichts ist offen',
      running: 'Im Moment braucht dich nichts',
    },
    restText: 'Was sonst offen ist, steht unten.',
    doneText: 'StrataProx sagt es hier, wenn sich das ändert.',
  },
  open: {
    stands: 'Wo der Plan steht',
    title: 'Noch offen',
    none: 'Sonst nichts.',
    sizes: (n) =>
      n === 1
        ? '1 Punkt auf der Bestellliste ist offen'
        : `${n} Punkte auf der Bestellliste sind offen`,
    asOf: (when) => `Stand des letzten Auslesens, ${when}. Seither kann es sich geändert haben.`,
    more: (n) => (n === 1 ? 'und 1 weiterer Punkt' : `und ${n} weitere Punkte`),
    toDesign: 'Die ganze Prüfung der Planung',
    toOperation: 'Alles davon unter Betrieb',
    plan: 'Als Nächstes im Bereitstellungsplan',
    refile: (change) => `Leg die Dokumentation neu ab: „${change}“ hat den Cluster geändert`,
    refileText: 'Was abgelegt ist, beschreibt den Cluster davor, auch das Notfallblatt auf Papier.',
    once: 'Noch einmalig zu tun',
    waits: (name, until) => `Die Änderung „${name}“ wartet bis ${until}`,
  },
  facts: {
    title: 'Auf einen Blick',
    planned: 'So ist es geplant',
    read: (at) => `Ausgelesen am ${at}`,
    unread: 'So ist es geplant. Die Server wurden noch nicht ausgelesen.',
    hardware: 'Jeder Server',
    guests: 'VMs und Container',
    guestsPlanned: (n, memory) =>
      n === 0 ? 'noch keine geplant' : `${n} geplant, ${memory} GB Arbeitsspeicher`,
    guestsLive: (all, on) => `${all}, davon ${on === 1 ? 'läuft' : 'laufen'} ${on}`,
    fullest: (id, percent) => `${id} ist zu ${percent} % voll`,
    services: (on, all) => `${on} von ${all} laufen`,
    backupWrong: (n) => (n === 1 ? '1 Punkt stimmt nicht' : `${n} Punkte stimmen nicht`),
    backupWell: 'in Ordnung',
  },
  events: {
    title: 'Was zuletzt geschah',
    today: 'Heute',
    yesterday: 'Gestern',
    created: 'Das Projekt wurde in StrataProx begonnen',
    handedOver: 'Die Installation wurde übergeben: Das Protokoll ist unterschrieben',
    deployed: 'StrataProx hat die Server eingerichtet',
    approved: 'Der Plan wurde geprüft und freigegeben',
    changeBegun: (name) => `Änderung begonnen: ${name}`,
    changeDone: (name) => `Änderung abgeschlossen: ${name}`,
    task: (title, ok) => (ok ? `Erledigt: ${title}` : `Ging schief: ${title}`),
    restore: (name, ok) =>
      ok
        ? `Wiederherstellung von ${name} getestet: Sie klappt`
        : `Wiederherstellung von ${name} getestet: Sie ging schief`,
    test: (title, ok) => (ok ? `Test bestanden: ${title}` : `Test nicht bestanden: ${title}`),
    edited: (what) => `Im Projekt geändert: ${what}`,
    by: (who) => `von ${who}`,
  },
};

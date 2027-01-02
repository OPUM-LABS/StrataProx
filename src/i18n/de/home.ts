// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { home as en } from '../en/home.ts';
import type { Translation } from '../types.ts';

/** German texts — namespace "home". */
export const home: Translation<typeof en> = {
  title: 'Home',
  purpose: { production: 'Produktion', homelab: 'Homelab' },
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
    sizeOpen:
      'Es sind noch keine VMs eingetragen, also sagt nichts, ob diese Server für sie gross genug sind.',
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
      never: 'Lies die Server',
      again: 'Lies die Server neu',
      failed:
        'Der letzte Versuch, sie zu lesen, hat nicht geklappt. Was hier steht, stammt vom Lesen davor.',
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
        ? '1 Zeile der Bestellliste hat noch keine Grösse oder Art'
        : `${n} Zeilen der Bestellliste haben noch keine Grösse oder Art`,
    asOf: (when) => `Stand des letzten Lesens, ${when}. Seither kann es sich geändert haben.`,
    more: (n) => (n === 1 ? 'und 1 weiterer Punkt' : `und ${n} weitere Punkte`),
    toDesign: 'Die ganze Prüfung der Planung',
    toOperation: 'Zum Betrieb',
    plan: 'Als Nächstes im Bereitstellungsplan',
    strays: (n, host) =>
      `${n === 1 ? '1 Gast' : `${n} Gäste`} von ${host} ${n === 1 ? 'ist' : 'sind'} nicht wieder dort`,
    straysText: (names) =>
      `Für die Arbeit daran verschoben oder heruntergefahren, bevor die Runde aufgegeben wurde: ${names}.`,
    strayOff: 'aus',
    straysBack: 'Sie zurückholen',
    straysStay: 'Sie bleiben, wo sie sind',
    left: (change, n) =>
      `„${change}“ wurde abgebrochen, und ${n === 0 ? 'eine Ceph-Disk ist noch draussen' : `${n === 1 ? '1 Schritt davon ist' : `${n} Schritte davon sind`} auf den Servern noch gemacht`}`,
    leftText:
      'Mach es von Hand rückgängig, oder lass es absichtlich so. Sag dann auf der Seite „Änderung“, dass es erledigt ist.',
    undone: (change, n) =>
      `„${change}“ wurde abgeschlossen, und ${n === 1 ? '1 Schritt davon war' : `${n} Schritte davon waren`} nicht abgehakt`,
    undoneText: (steps) =>
      `${steps}. Ist es gemacht oder unnötig, sag auf der Seite „Änderung“, dass es erledigt ist.`,
    parcels: (left, of) => `${left} von ${of} bestellten Stück sind noch nicht da`,
    parcelsText: 'Trag unter „Was zu bestellen ist“ ein, was gekommen ist.',
    refile: (change) => `Leg die Dokumentation neu ab: „${change}“ hat den Cluster geändert`,
    refileText: 'Was abgelegt ist, beschreibt den Cluster davor, auch das Notfallblatt auf Papier.',
    once: 'Noch einmalig zu tun',
    waits: (name, until) => `Die Änderung „${name}“ wartet bis ${until}`,
  },
  facts: {
    portsRead: (n) => `in der Planung; nur ${n} Ports pro Server gelesen`,
    byDesign: (what) => `Laut Planung: ${what}`,
    title: 'Auf einen Blick',
    planned: 'So ist es geplant',
    read: (at) => `Gelesen am ${at}`,
    unread: 'So ist es geplant. Die Server wurden noch nicht gelesen.',
    hardware: 'Jeder Server',
    guests: 'VMs und Container',
    guestsPlanned: (n, memory) =>
      n === 0 ? 'noch keine eingetragen' : `${n} geplant, ${memory} GB Arbeitsspeicher`,
    guestsLive: (all, on) => `${all}, davon ${on === 1 ? 'läuft' : 'laufen'} ${on}`,
    fullest: (id, percent) => `${id} ist zu ${percent} % voll`,
    services: (on, all) => `${on} von ${all} laufen`,
    backupWrong: (n) => (n === 1 ? '1 Punkt stimmt nicht' : `${n} Punkte stimmen nicht`),
    backupNotYet: 'geplant, noch nicht auf den Servern',
    backupLacks: (n) =>
      n === 1 ? '1 Gast hat kein gutes Backup' : `${n} Gäste haben kein gutes Backup`,
    backupWell: 'in Ordnung',
  },
  events: {
    title: 'Was zuletzt geschah',
    today: 'Heute',
    yesterday: 'Gestern',
    created: 'Das Projekt wurde in StrataProx begonnen',
    handedOver: 'Die Installation wurde übergeben: Das Protokoll ist unterschrieben',
    deployed: 'Die Server wurden wie geplant eingerichtet',
    approved: 'Der Plan wurde geprüft und freigegeben',
    changeBegun: (name) => `Änderung begonnen: ${name}`,
    changeHalf: (name) =>
      `Erste von zwei Änderungen abgeschlossen: ${name}. Der alte Server muss noch gehen.`,
    serverBack: (host, at) => `${host} hat um ${at} wieder geantwortet`,
    serverFailed: (host, from, until) =>
      from === until
        ? `${host} ist kurz vor dem Lesen um ${until} ausgefallen`
        : `${host} ist ausgefallen, zwischen dem Lesen um ${from} und dem um ${until}`,
    changeDone: (name) => `Änderung abgeschlossen: ${name}`,
    changeWaits: (name) => `Änderung begonnen, wartet auf eine Reparatur: ${name}`,
    changeLeft: (name, steps) =>
      steps === 0
        ? `Änderung ohne abgehakten Schritt abgebrochen: ${name}`
        : `Änderung abgebrochen nach ${steps === 1 ? '1 Schritt' : `${steps} Schritten`}: ${name}`,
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

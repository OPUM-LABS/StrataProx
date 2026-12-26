import type { Translation } from '../types.ts';
import type { services as en } from '../en/services.ts';

/** German texts — namespace "services" (components/services). */
export const services: Translation<typeof en> = {
  title: 'Dienste',
  rail: 'Dienste',
  intro:
    'Was im Betrieb einen Namen hat, zum Beispiel das ERP, sind oft mehrere VMs. Fasse sie hier zusammen. StrataProx sagt dann, welcher Dienst stillsteht, wenn ein Server aus ist, in welcher Reihenfolge alles startet und wen man anruft.',
  begin: {
    title: 'Fang mit dem wichtigsten an',
    text: 'Welchen Namen sagen die Leute, wenn sie dich anrufen? „Das ERP geht nicht“, „die Mails kommen nicht an“. Füge diesen hinzu, wähle seine VMs und schreib auf, wer es wissen muss.',
  },
  add: 'Dienst hinzufügen',
  addName: 'Name des neuen Dienstes',
  addHint: 'So, wie ihn alle nennen: ERP, Mail, Telefonie',
  addBad: 'Einen Dienst mit diesem Namen gibt es schon.',
  suggest: {
    title: 'Das sieht nach einem Dienst aus',
    text: 'Aus den Namen, den Pools und den Umzügen deiner VMs. Ein Dienst ist es erst, wenn du es sagst.',
    why: {
      pool: 'im gleichen Pool von Proxmox VE',
      name: 'ihre Namen beginnen gleich',
      moved: 'sie sind zusammen hierher umgezogen',
    },
    take: (name) => `Daraus den Dienst „${name}“ machen`,
  },
  state: {
    on: 'Läuft',
    part: 'Läuft nur zum Teil',
    off: 'Ist aus',
    unknown: 'Nicht bekannt',
    empty: 'Noch nichts davon auf den Servern',
  },
  was: 'Zuletzt gelesen:',
  part: {
    on: 'läuft',
    off: 'ist aus',
    planned: 'geplant',
    gone: 'nicht mehr auf den Servern',
    unknown: 'nicht bekannt',
  },
  backup: {
    good: 'Backup geprüft',
    unchecked: 'hat ein Backup',
    old: 'Backup ist alt',
    damaged: 'Backup ist beschädigt',
    none: 'kein Backup',
    unknown: 'Backup nicht bekannt',
  },
  name: 'Name',
  guests: 'Seine VMs und Container, in der Reihenfolge, in der sie starten',
  guestsHint:
    'Zuerst das, worauf die anderen warten: die Datenbank, dann die Anwendung, dann die Webseite.',
  noGuests: 'Noch keine VM gewählt.',
  addGuest: 'VM oder Container hinzufügen',
  choose: 'Wählen …',
  up: (name) => `${name} früher starten`,
  down: (name) => `${name} später starten`,
  takeOut: (name) => `${name} aus dem Dienst nehmen`,
  needs: 'Braucht zuerst andere Dienste',
  needsHint: 'Zum Beispiel die Domänencontroller oder DNS. Sie starten vor ihm.',
  neededBy: (names) => `Wird gebraucht von: ${names}`,
  contact: 'Wen anrufen',
  contactHint: 'Wer es wissen muss, wenn er stillsteht, und wer hilft: Name, Telefon, Vertrag.',
  note: 'Gut zu wissen',
  noteHint: 'Was hilft, wenn er nicht geht. Keine Passwörter.',
  mayBeOff: 'Darf ausgeschaltet sein',
  mayBeOffHint: 'StrataProx meldet ihn dann nicht, wenn er aus ist, zum Beispiel ein Testsystem.',
  remove: 'Dienst entfernen',
  removeText: 'Seine VMs bleiben, wie sie sind.',
  removed: (name) => `Der Dienst „${name}“ ist entfernt. Seine VMs sind noch da.`,
  undo: 'Rückgängig',
  order: {
    title: 'In welcher Reihenfolge alles startet',
    text: 'Aus dem, was jeder Dienst braucht. Ausgeschaltet wird umgekehrt.',
    paper: 'Sie steht auch auf dem Notfallblatt.',
    proxmox: 'Proxmox VE in dieser Reihenfolge starten lassen',
    proxmoxText:
      'Nach einem Stromausfall startet jeder Server seine VMs dann eine nach der anderen, soweit bei ihnen „Start at boot“ eingeschaltet ist, mit 30 Sekunden dazwischen. Das gilt auf jedem Server für sich: Kein Server wartet auf die VMs eines anderen.',
    ha: (names) =>
      `Unter Hochverfügbarkeit, also startet Proxmox VE sie ohne Reihenfolge: ${names}`,
    none: 'Noch keine dieser VMs wurde auf einem Server gelesen.',
  },
  rest: {
    title: (n) => `In keinem Dienst (${n})`,
    text: 'Bei Tests und Hilfsmitteln ist das in Ordnung. StrataProx kann von ihnen nicht sagen, wem sie fehlen.',
  },
  hits: {
    title: 'Was das für deine Dienste heisst',
    because: (names) => `braucht ${names}`,
    call: (contact) => `Zuerst Bescheid geben: ${contact}`,
    fine: 'Kein Dienst steht still.',
    moment: (names) => `Kurz unterbrochen, während die Container umziehen: ${names}`,
    onServer: 'Wenn dieser Server ausfällt',
    onServerNone:
      'Keiner deiner Dienste läuft auf diesem Server. Seine übrigen Gäste stehen mit ihm trotzdem still: Sie stehen in der Liste oben.',
    again: 'startet nach etwa zwei Minuten auf einem anderen Server wieder',
    byHand: 'steht still, bis ihn jemand woanders startet',
    noServices: 'Welche Dienste das trifft, ist noch nicht bekannt.',
    make: 'Sagen, welche VMs zusammengehören',
  },
  trouble: {
    title: 'Ein Dienst geht nicht',
    which: 'Welcher?',
    choose: 'Dienst wählen',
    call: 'Wen anrufen',
    noCall: 'Niemand ist notiert.',
    steps: {
      needs: (names) => `Schau zuerst, was er braucht: ${names}. Ohne das kann er nicht gehen.`,
      start:
        'Starte, was aus ist, von oben nach unten. Warte nach jeder, bis ihre Konsole die Anmeldung zeigt.',
      all: 'Alle laufen? Dann starte sie in der gleichen Reihenfolge neu, eine nach der anderen: Reboot, und auf die Anmeldung warten.',
      then: 'Er geht immer noch nicht: Dann liegt es am Programm darin. Ruf an, wer sich darum kümmert.',
    },
    edit: 'Dienst ändern',
  },
  loss: {
    title: 'Kämen die Dienste zurück?',
    text: 'Ein Dienst kommt nur zurück, wenn jede seiner VMs ein gutes Backup hat.',
    whole: 'kommt ganz zurück',
    missing: (what) => `käme nicht ganz zurück: ${what}`,
    unknown: 'nicht bekannt, weil nichts die Backups gelesen hat',
  },
  guest: {
    label: 'Gehört zu',
    place: (n, of) => `startet als Nummer ${n} von ${of}`,
    none: 'keinem Dienst',
  },
  line: {
    off: (name) => `Der Dienst „${name}“ ist aus.`,
    part: (name, guests) => `Der Dienst „${name}“ ist nicht ganz da. Aus: ${guests}`,
    gone: (name, guests) =>
      `Der Dienst „${name}“ ist nicht ganz da. Nicht mehr auf den Servern: ${guests}`,
  },
};

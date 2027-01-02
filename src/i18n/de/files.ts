// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../types.ts';
import type { files as en } from '../en/files.ts';

/** German texts — namespace "files". */
export const files: Translation<typeof en> = {
  title: 'Dateien',
  intro: 'Was zu diesem Projekt gehört: das unterschriebene Übergabeprotokoll, Lieferscheine, ältere Dokumente.', // prettier-ignore
  ofCustomer: 'Alles, was für diesen Kunden und seine Projekte abgelegt ist.',
  onlyService: 'Dateien legt nur das selbst betriebene StrataProx ab.',
  notYet: 'StrataProx hat dieses Projekt noch nicht abgelegt. Das geschieht gleich von selbst.',
  toCustomer: (customer) => `Alle Dateien des Kunden „${customer}“`,
  more: 'Sie bleiben in diesem StrataProx, sind in seinem Backup dabei und nie in einem geteilten Link. Wer den Kunden oder das Projekt sehen darf, sieht auch sie. Leg darin keine Passwörter ab.',
  add: 'Dateien hinzufügen',
  drop: 'oder hier ablegen',
  limit: 'Jede Art von Datei, bis 200 MB pro Stück.',
  adding: (name) => `${name} wird hinzugefügt …`,
  added: (n) => (n === 1 ? '1 Datei ist abgelegt.' : `${n} Dateien sind abgelegt.`),
  addedText:
    'Was eine Datei ist, hat StrataProx aus ihrem Namen erraten. Mit dem Stift änderst du das, den Namen und eine Notiz.',
  notAdded: (name) => `Nicht hinzugefügt: ${name}`,
  none: 'Hier ist noch nichts.',
  noneFor: 'Nichts passt dazu. Such nach etwas anderem.',
  find: 'Dateien durchsuchen',
  allKinds: 'Alle Arten',
  kind: 'Was es ist',
  kinds: {
    handover: 'Übergabe',
    delivery: 'Lieferschein',
    contract: 'Vertrag, Offerte oder Rechnung',
    before: 'Aus der Zeit vor StrataProx',
    picture: 'Bild',
    other: 'Anderes',
  },
  record: 'unterschriebenes Übergabeprotokoll',
  by: (who) => `von ${who}`,
  open: (name) => `${name} öffnen`,
  download: 'Herunterladen',
  edit: 'Ändern',
  remove: 'Entfernen',
  name: 'Name',
  belongs: 'Gehört zu',
  customerItself: (customer) => `${customer}, keinem einzelnen Projekt`,
  note: 'Notiz',
  noteHint: 'Zum Beispiel die Seriennummern darauf.',
  save: 'Speichern',
  cancel: 'Abbrechen',
  removed: (n) => `Entfernt (${n})`,
  removedText:
    'Während 30 Tagen lassen sie sich zurückholen, danach werden sie endgültig gelöscht.',
  removedOn: (day, who) => `entfernt am ${day}${who && ` von ${who}`}`,
  back: 'Zurückholen',
  purge: 'Endgültig löschen',
  purgeConfirm: (name) => `„${name}“ endgültig löschen? Das lässt sich nicht rückgängig machen.`,
  missing: {
    title: 'Der Ordner der Dateien ist nicht da',
    text: 'StrataProx hat Dateien abgelegt, findet aber einen leeren oder einen anderen Ordner. Meist ist eine Netzwerk-Freigabe nicht eingehängt. Verloren ist dadurch nichts: Sobald der Ordner wieder da ist, ist auch alles wieder hier.',
    begin: 'Den Ordner nehmen, wie er jetzt ist',
    beginConfirm:
      'Mach das nur, wenn du den Ordner absichtlich gewechselt hast. Die Dateien im früheren Ordner erscheinen hier dann nicht mehr. Weiter?',
  },
  denied: {
    title: 'StrataProx darf nicht in den Ordner der Dateien schreiben',
    text: 'Die vorhandenen lassen sich lesen, neue aber nicht ablegen. Der Ordner muss dem Benutzer gehören, unter dem StrataProx läuft, mit Docker Benutzer 1000.',
  },
  noProject: 'das ganze Projekt',
  belongsIn: 'Wofür im Projekt',
  of: 'Für',
  was: (name) => `abgelegt für ${name}`,
  notThere: (name) => `${name}, nicht mehr im Plan`,
  all: 'Alle Dateien dieses Projekts',
  ofOrder: 'Offerten, Rechnungen und Lieferscheine.',
  places: {
    groups: {
      order: 'Einkauf',
      servers: 'Server',
      racks: 'Racks',
      devices: 'Geräte',
      changes: 'Änderungen',
    },
  },
  until: 'Endet am (optional)',
  untilHint: 'Ein Vertrag oder eine Garantie. Rechtzeitig wird daraus eine Aufgabe.',
  warn: 'Daran denken',
  warns: { 0: 'an diesem Tag', 30: '30 Tage vorher', 90: '90 Tage vorher' },
  ends: {
    title: 'Verträge und Garantien',
    on: (day) => `endet am ${day}`,
    ended: (day) => `endete am ${day}`,
    due: (n) =>
      n === 1
        ? '1 Vertrag oder Garantie endet oder ist abgelaufen'
        : `${n} Verträge oder Garantien enden oder sind abgelaufen`,
    settled: 'Erledigt',
    settledTitle: 'Keine Aufgabe mehr. Der Tag bleibt bei der Datei.',
    other: 'Anderer Tag',
  },
  signed: {
    add: 'Unterschriebenes Protokoll ablegen',
    other: 'Ein anderes ablegen',
    kept: 'Unterschriebenes Protokoll:',
  },
};

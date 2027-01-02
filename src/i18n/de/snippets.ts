// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../types.ts';
import type { snippets as en } from '../en/snippets.ts';

/** German texts — namespace "snippets". */
export const snippets: Translation<typeof en> = {
  title: 'Snippets',
  intro:
    'Befehle und Skripte, die du immer wieder brauchst. Was im Plan dieses Projekts steht, wird von selbst eingesetzt.',
  onlyService: 'Snippets behält nur das selbst betriebene StrataProx.',
  runs: 'StrataProx zeigt und kopiert sie. Es führt sie nie selbst aus.',
  add: 'Neues Snippet',
  none: 'Es gibt noch keines.',
  example: 'Mit einem Beispiel beginnen',
  exampleTitle: 'Fehler von heute auf einem Server',
  exampleNote: 'Zeigt die letzten 50 Fehler im Protokoll.',
  noneFor: 'Nichts passt dazu. Such nach etwas anderem.',
  find: 'Snippets durchsuchen',
  onlyTag: 'Nur ein Stichwort zeigen',
  every: 'Alle',
  forAll: 'für alle Kunden',
  only: (customer) => `nur ${customer}`,
  by: (who, day) => (who ? `${who}, ${day}` : day),
  fillFor: 'Einsetzen für',
  eachServer: 'jeden Server, einen nach dem anderen',
  copy: 'Kopieren',
  copied: 'Kopiert',
  copyFirst: 'Füll zuerst aus, was fehlt',
  edit: 'Ändern',
  remove: 'Löschen',
  removeConfirm: (title) => `„${title}“ löschen? Das lässt sich nicht rückgängig machen.`,
  notInPlan: (name) => `${name}: nicht im Plan`,
  form: {
    new: 'Neues Snippet',
    title: 'Was es tut',
    whose: 'Für wen',
    allCustomers: 'Alle Kunden, nur dein Team sieht es',
    text: 'Befehle',
    insert: 'Aus dem Plan einsetzen',
    insertText:
      'Ein Klick setzt es dort ein, wo der Cursor steht. „Jedes Mal fragen“ ist für das, was in keinem Plan steht, zum Beispiel eine VM-ID: Gib ihm einen Namen.',
    ask: 'Jedes Mal fragen',
    askName: 'Name',
    empty: 'nicht in diesem Plan',
    note: 'Notiz (optional)',
    noteHint: 'Worauf man achten muss oder woher es stammt.',
    tags: 'Stichwörter (optional)',
    tagsHint: 'Durch Kommas getrennt, zum Beispiel: updates, ceph',
    secret:
      'Das sieht nach einem Passwort oder einem Schlüssel aus. Wer das Snippet sieht, sieht auch das, und es ist im Backup. Schreib stattdessen {?Passwort}: Dann wird jedes Mal danach gefragt.',
    save: 'Speichern',
    cancel: 'Abbrechen',
    discard: 'Was du geschrieben hast, ist nicht gespeichert. Trotzdem schliessen?',
  },
  placeholders: {
    server: 'Name des gewählten Servers',
    'server-ip': 'Seine Management-Adresse',
    servers: 'Namen aller Server',
    'server-ips': 'Management-Adressen aller Server',
    cluster: 'Name des Clusters',
    domain: 'Domain',
    gateway: 'Gateway des Management-Netzes',
    dns: 'DNS-Server',
    storage: 'Speicher neuer VMs',
    'backup-server': 'Adresse des Backup-Servers',
    'backup-storage': 'Backup-Server als Speicher in Proxmox VE',
    'backup-store': 'Datastore auf dem Backup-Server',
    today: 'Datum von heute',
  },
};

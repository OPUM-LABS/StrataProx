// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { backupState as en } from '../../en/engine/backupState.ts';
import type { Translation } from '../../types.ts';

export const backupState: Translation<typeof en> = {
  withDay: (guest, day) => `${guest}: ${day}`,
  none: (guests) => `In einem Backup-Job, aber ohne Backup: ${guests}`,
  noneOff: (guests) =>
    `Auf einem Server, der aus ist, und ganz ohne Backup: ${guests}. Ihre Disks darin sind alles, was es gibt.`,
  soon: (guests) =>
    `Seit Kurzem in einem Backup-Job, das erste Backup kommt mit dem nächsten Lauf: ${guests}`,
  old: (guests) => `Das neuste Backup ist zu alt: ${guests}`,
  many: {
    none: (n) => `In einem Backup-Job, aber kein Backup ist da: ${n} Gäste`,
    soon: (n) =>
      `Seit Kurzem in einem Backup-Job, das erste Backup kommt mit dem nächsten Lauf: ${n} Gäste`,
    old: (n) => `Das neuste Backup ist zu alt: ${n} Gäste`,
    late: (n) => `Der Backup-Job läuft jeden Tag, aber das neuste Backup ist älter: ${n} Gäste`,
  },
  late: (guests) =>
    `Der Backup-Job läuft jeden Tag, aber hier ist das neuste Backup älter: ${guests}. Schau nach, ob der Job etwas auslässt.`,
  fresh: (n, days, others) =>
    others === 0
      ? `Das neuste Backup ${n === 1 ? 'des Gastes' : `aller ${n} Gäste`} ist jünger als ${days} Tage.`
      : `Das neuste Backup ${n === 1 ? 'des Gastes' : `der ${n} Gäste`}, von denen ein Job bekannt ist, ist jünger als ${days} Tage. Von ${others} weiteren ist kein Job bekannt.`,
  nowhere: (names) => `Von ${names} wurde kein Backup gefunden, und es ist kein Job dafür bekannt.`,
  testCopy: (name, host) =>
    `${host}: Die Kopie eines Tests der Wiederherstellung ist noch da: ${name}`,
  damaged: (guests) =>
    `Der Backup-Server fand Schäden im neusten Backup von: ${guests}. Mach jetzt ein neues.`,
  checkComes: (guests) =>
    `Das erste Backup ist neu, der Backup-Server prüft es beim nächsten Lauf: ${guests}`,
  checked: (n, of) =>
    `Der Backup-Server hat ein Backup ${n < of ? `von ${n} der ${of} Gäste` : n === 1 ? 'des Gastes' : `aller ${n} Gäste, die eines haben,`} geprüft und für gut befunden.`,
  unchecked: (guests) =>
    `Der Backup-Server hat in letzter Zeit kein Backup geprüft von: ${guests}. Gibt es einen Verify-Job?`,
  storeGone: (host, store) => `${host}: Der Datastore ${store} antwortet nicht.`,
  storeFull: (host, store, percent) => `${host}: Der Datastore ${store} ist zu ${percent} % voll.`,
  storeRoom: (host, store, percent) =>
    `${host}: Der Datastore ${store} hat Platz (${percent} % belegt).`,
  storeSoonFull: (host, store, when) =>
    `${host}: Der Datastore ${store} ist ${when} voll, wenn es so weitergeht.`,
  noGc: (host, store) =>
    `${host}: Für ${store} ist keine Garbage Collection eingeplant, gelöschte Backups brauchen also weiter Platz.`,
  jobs: {
    sync: (store) => `der Kopier-Job des Datastores ${store}`,
    verify: (store) => `die Prüfung der Backups in ${store}`,
    prune: (store) => `das Ausmisten alter Backups in ${store}`,
    gc: (store) => `das Freigeben von Platz in ${store}`,
  },
  jobFailed: (host, job) => `${host}: Zuletzt schlug ${job} fehl.`,
  jobNever: (host, job) => `${host}: Noch nie lief ${job}.`,
  jobsWell: (host, n) => `${host}: ${n === 1 ? 'Sein Job endete' : `Alle ${n} Jobs endeten`} gut.`,
  noVerify: (host) =>
    `${host}: Kein Job prüft die gespeicherten Backups. Schäden fielen erst beim Wiederherstellen auf.`,
  offsite: (host) => `${host}: Die Kopie auf einen anderen Server ist aktuell.`,
};

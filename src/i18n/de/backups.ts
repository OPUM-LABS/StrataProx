// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { backups as en } from '../en/backups.ts';
import type { Translation } from '../types.ts';

export const backups: Translation<typeof en> = {
  add: 'Ziel hinzufügen',
  addQuestion: 'Wohin sollen Backups gehen?',
  cancel: 'Abbrechen',
  remove: (name) => `${name} entfernen`,
  kinds: {
    pbs: 'Proxmox Backup Server',
    nas: 'NAS',
    dir: 'Verzeichnis auf den Servern',
    storage: 'Speicher',
    veeam: 'Veeam Backup & Replication',
    other: 'Anderes Produkt',
  },
  about: {
    pbs: 'Speichert nur, was sich geändert hat, prüft es und stellt auch einzelne Dateien wieder her. Der beste Ort für Backups.',
    nas: 'Proxmox VE schreibt selbst dorthin, ohne Backup-Server. Jedes Backup ist eine volle Kopie, nur komprimiert, und braucht darum viel mehr Platz. Das NAS erscheint auch unter Speicher.',
    storage: (id) =>
      `${id} ist schon in der Planung und darf Backups halten. Jedes Backup ist dort eine volle Kopie, nur komprimiert.`,
    veeam:
      'Veeam 12.2 oder neuer mit seinem Plug-in für Proxmox VE. Die Jobs richtest du in Veeam ein; seine Worker-VMs laufen auf den Servern.',
    other:
      'Bacula, Bareos, Commvault, NAKIVO oder ein anderes. Es zählt als Backup; du richtest es selbst ein.',
  },
  useStorage: (id) => `${id} (aus Speicher)`,
  newNas: 'Neues NAS',
  oneProduct: 'Neben einem Backup-Server fasst die Planung ein weiteres Produkt.',
  full: 'Die Planung fasst keine weiteren Speicher.',
  none: 'Kein Backup geplant',
  noneText: 'Was gelöscht, verschlüsselt oder kaputt ist, ist dann weg. Füge ein Ziel hinzu.',
  place: 'Wo er läuft',
  places: {
    dedicated: 'Eigener Server',
    vm: 'VM im Cluster',
    remote: 'Anderswo',
  },
  placeHint:
    'Ein eigener Server übersteht einen Ausfall des Clusters. Eine VM im Cluster geht mit ihm verloren. An einem anderen Ort kann es deiner sein oder der eines Anbieters.',
  switches: 'Verkabelt mit',
  switchesHint:
    'Mit beiden geht eine zweite NIC an den anderen Switch; so schneidet ihn ein Switch-Ausfall nicht ab.',
  address: 'Adresse',
  size: 'Grösse (TB)',
  namespace: {
    label: 'Namespace (optional)',
    hint: 'Der Teil des Datastores für diesen Cluster. Backups werden nur nach der VM-ID unterschieden, darum brauchen zwei Cluster in einem Datastore je einen Namespace. Der Cluster bekommt dann auch einen eigenen Token und eigene Jobs auf dem Backup-Server.',
    none: 'keiner',
    shared: (clusters) =>
      `${clusters} schreibt an denselben Ort: VMs mit derselben ID würden ihre Backups mischen.`,
    take: (name) => `Namespace ${name} nehmen`,
  },
  sizeHint: 'Nutzbarer Platz für die Backups, falls bekannt.',
  encrypt: 'Backups verschlüsseln',
  encryptHint:
    'Auf den Servern, bevor sie sie verlassen. Weder der Backup-Server noch die externe Kopie kann sie lesen. Ohne Schlüssel lässt sich nichts wiederherstellen.',
  toStorage: 'Mehr dazu unter Speicher',
  way: (link, speed) =>
    `Die Backups gehen über ${link} mit ${speed}, das Netz des Managements. Bei vielen Daten plane schnellere Ports für dieses Netz.`,
  otherNote: 'Du richtest es selbst ein; StrataProx sieht seine Jobs nicht.',
  veeamNote: 'Seine Jobs werden in Veeam eingerichtet.',
  noJob: 'Kein Job schreibt hierhin.',
  offsite: 'Kopie an einem anderen Ort',
  offsiteFrom: 'jede Nacht kopiert nach',
  offsiteOf: 'eine Kopie davon geht nach',
  offsiteAdd: 'Kopie an einem anderen Ort hinzufügen',
  offsiteWhy:
    'Feuer, Diebstahl oder Ransomware können alles in einem Gebäude treffen. Drei Kopien, auf zwei Geräten, eine davon anderswo: die 3-2-1-Regel.',
  offsiteKinds: {
    pbs: 'Ein zweiter Proxmox Backup Server, der die Backups holt',
    veeam: 'Ein Backup-Kopierjob von Veeam',
    other: 'Eine zweite Kopie, die das Produkt macht',
    storage: 'Ein zweites Gerät, auf das das NAS kopiert',
  },
  offsiteWhere: 'Wo sie steht',
  offsiteWhereHint: 'So steht es dann auch in den Dokumenten.',
  external: 'In einem anderen Gebäude',
  building: 'Im selben Gebäude',
  need: {
    ofSize: (need, size) => `braucht gewöhnlich etwa ${need} von ${size} TB`,
    noSize: (need) => `braucht gewöhnlich etwa ${need} TB; die Grösse ist nicht angegeben`,
    onlySize: (size) => `${size} TB`,
    unknown: 'Wie viel es braucht, steht hier, sobald die zu sichernden Daten bekannt sind.',
    endless: 'Hier wird nichts gelöscht: Es wächst, bis es voll ist.',
    now: (used, all, percent, at) =>
      `${used} von ${all} TB belegt (${percent} %), gelesen am ${at}`,
    most: (tb) => `Höchstens etwa ${tb} TB.`,
    full: (n) =>
      `${n} volle Kopien, auf etwa 70 % komprimiert; 20 % bleiben frei. Filme, Bilder und verschlüsselte Daten lassen sich kaum komprimieren.`,
  },
  job: {
    when: 'Wann',
    what: 'Was',
    to: 'Wohin',
    keeps: 'Behält',
    change: 'Ändern',
    done: 'Fertig',
    add: 'Job hinzufügen',
    remove: (n) => `Backup-Job ${n} entfernen`,
    edit: (n) => `Backup-Job ${n} ändern`,
    schedule: 'Wann er läuft',
    guests: 'Welche VMs und Container',
    modes: { all: 'Alle', but: 'Alle ausser', only: 'Nur diese', pool: 'Ein Pool' },
    pool: 'Name des Pools',
    poolHint: 'Wie in Proxmox VE. Eine neue VM in diesem Pool wird mitgesichert.',
    ids: 'Ihre IDs',
    idsHint: 'Mit Kommas dazwischen, etwa 100, 101.',
    idsError: 'IDs ab 100 eingeben, mit Kommas dazwischen.',
    onlyNote: 'Neue VMs fehlen darin, bis du sie einträgst.',
    onNode: (node) => `nur auf ${node}`,
    keep: 'Wie viele bleiben',
    keepShared: (id) =>
      `Der Backup-Server löscht die alten, nach einer Regel für alle Jobs auf ${id}.`,
    keepOwn: 'Der Job selbst löscht die alten.',
    keepsAll: 'alle, nichts wird gelöscht',
    keepsStorage: 'wie es der Speicher vorgibt',
    levels: {
      last: (n) => `die letzten ${n}`,
      daily: (n) => (n === 1 ? '1 Tag' : `${n} Tage`),
      weekly: (n) => (n === 1 ? '1 Woche' : `${n} Wochen`),
      monthly: (n) => (n === 1 ? '1 Monat' : `${n} Monate`),
      yearly: (n) => (n === 1 ? '1 Jahr' : `${n} Jahre`),
    },
  },
  data: 'Zu sichernde Daten (TB)',
  dataHint: 'Alle Disks der VMs zusammen. Leer: StrataProx zählt sie.',
  change: 'Änderung pro Tag (%)',
  changeHint: 'Üblich sind 1 bis 5 %. Ein Backup-Server speichert nur das.',
  night: {
    title: 'Die Nacht des Backup-Servers',
    steps: {
      backup: 'sichern',
      prune: 'alte löschen',
      gc: 'ihren Platz freigeben',
      sync: 'anderswohin kopieren',
    },
    verify: (when) => `Prüft jedes neue Backup: ${when}`,
    edit: 'Zeiten ändern',
    unknown: 'Die Zeiten sind bekannt, sobald StrataProx den Backup-Server liest.',
    labels: {
      prune: 'Alte löschen',
      gc: 'Ihren Platz freigeben',
      sync: 'An den anderen Ort kopieren',
      verify: 'Backups prüfen',
    },
    hint: 'Zwei davon gleichzeitig bremsen sich gegenseitig. Lass mindestens eine Stunde dazwischen, bei vielen Daten mehr.',
  },
};

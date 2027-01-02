// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { fit as en } from '../en/fit.ts';
import type { Translation } from '../types.ts';

export const fit: Translation<typeof en> = {
  title: 'Wie die Cluster zusammenpassen',
  compared: 'Verglichen',
  comparedHint:
    'Cluster, die zusammengehören. Lass ein Testlabor oder eine zweite Fassung einer Planung weg: Darin wäre alles doppelt.',
  link: 'Sie sind',
  linkHint:
    'Über eine Leitung oder ein VPN verbunden, müssen sich ihre Netze unterscheiden. An denselben Switches zählen auch einzelne Adressen und VLANs.',
  links: {
    none: 'nicht verbunden',
    line: 'über eine Leitung oder VPN verbunden',
    lan: 'an denselben Switches',
  },
  askLink: 'Wie sind sie verbunden? Erst dann lassen sich Adressen, Netze und Backups vergleichen.',
  tooFew: 'Wähl zwei oder mehr aus, um sie zu vergleichen.',
  partial: 'Nicht jedes Projekt dieses Kunden wird verglichen: Einige darfst du nicht sehen.',
  well: 'Nichts kommt sich in die Quere.',
  accepted: (n) => (n === 1 ? '1 akzeptiert' : `${n} akzeptiert`),
  acceptedBy: (who, day) => (who ? `akzeptiert von ${who} am ${day}` : `akzeptiert am ${day}`),
  accept: 'Akzeptieren',
  revoke: 'Nicht mehr akzeptieren',
  open: (project) => `${project} öffnen`,
  more: (n) => `und ${n} weitere`,
  failed: 'Das liess sich nicht speichern. Versuch es noch einmal.',
  findings: {
    backup: {
      title: 'Zwei Cluster mischen ihre Backups',
      text: (ids) =>
        `Sie schreiben auf dem Backup-Server an denselben Ort, und Backups werden nur nach der VM-ID unterschieden.${ids === 0 ? ' Sobald zwei VMs dieselbe ID haben, sind ihre Backups eines.' : ids === 1 ? ' 1 ID gibt es in beiden.' : ` ${ids} IDs gibt es in beiden.`} Gib jedem Cluster einen eigenen Namespace.`,
    },
    backupRoot: {
      title: 'Die Backup-Regeln eines Clusters reichen in die anderen',
      text: 'Er hat keinen Namespace, darum gilt seine Regel zum Löschen alter Backups für den ganzen Datastore, auch für die Namespaces der anderen. Die kürzere Regel gewinnt. Gib auch ihm einen Namespace.',
    },
    backupSpace: {
      title: 'Der Backup-Server ist für alle zusammen zu klein',
      text: (need, has) =>
        `Zusammen brauchen sie meist etwa ${need}, der Datastore hat ${has}. Jede Planung für sich zählt nur ihre eigenen Backups.`,
    },
    backupNight: {
      title: 'Ihre Backups laufen zur selben Zeit',
      text: 'Weniger als eine Stunde auseinander, auf einem Backup-Server: Beide dauern länger. Ein bis zwei Stunden Abstand genügen.',
    },
    storage: {
      title: 'Mehrere Cluster nutzen einen Speicher',
      text: 'Proxmox VE benennt Disks nach der VM-ID, darum dürfen zwei Cluster nie dieselbe Freigabe oder LUN haben. Gib jedem eine eigene.',
    },
    address: {
      title: 'Adressen sind doppelt vergeben',
      text: 'An denselben Switches sind zwei Geräte mit einer Adresse nur abwechselnd erreichbar.',
    },
    network: {
      title: 'Dasselbe Netz gibt es an mehreren Orten',
      text: 'Ein Router kann eine Adresse nur auf einem Weg erreichen, darum finden diese einander nicht.',
    },
    vlan: {
      title: 'Eine VLAN-Nummer für verschiedene Netze',
      text: 'An denselben Switches werden sie zu einem Netz: Was getrennt sein soll, hört einander.',
    },
    host: {
      title: 'Server haben dieselben Namen',
      text: 'Es funktioniert, aber Meldungen und der Proxmox Datacenter Manager unterscheiden sie nicht.',
    },
    cluster: {
      title: 'Cluster haben denselben Namen',
      text: 'Es funktioniert, aber niemand kann sie daran unterscheiden. Der Name lässt sich später nicht ändern.',
    },
    vmid: {
      title: 'VMs haben dieselbe ID',
      text: 'Es funktioniert, solange jede in ihrem Cluster bleibt. Eine VM, die umzieht, braucht dann eine andere ID.',
    },
  },
  vlan: (id) => `VLAN ${id}`,
  uses: { guests: 'VMs', oob: 'Fernwartung' },
  table: {
    title: 'Nebeneinander',
    free: 'Frei für den nächsten',
    rows: {
      servers: 'Server',
      management: 'Management',
      vm: 'Netze der VMs',
      vmid: 'VM-IDs',
      pbs: 'Backup-Server',
      night: 'Backups um',
      manager: 'Datacenter Manager',
    },
    nothing: '–',
  },
  start: {
    title: 'Beginnt mit dem, was frei ist',
    text: (n) =>
      n === 1
        ? 'Dieser Kunde hat noch einen Cluster. Damit sich die beiden nie in die Quere kommen, beginnt diese Planung mit:'
        : `Dieser Kunde hat ${n} weitere Cluster. Damit sie sich nie in die Quere kommen, beginnt diese Planung mit:`,
    values: (net, server, ids) => `Netze ${net}, Server ${server} …, VM-IDs ${ids}.`,
  },
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { confirm as en } from '../../en/engine/confirm.ts';
import type { Translation } from '../../types.ts';

export const confirm: Translation<typeof en> = {
  unknown: 'Nicht bestätigt',
  questions: {
    replication: {
      label: 'Kopien der Gäste auf einem anderen Server',
      question:
        'Werden die Gäste auf einen anderen Server repliziert (Rechenzentrum → Replication)?',
    },
    switches: {
      label: 'Zweiter Netzwerk-Switch',
      question: 'Gibt es zwei Switches, und ist jeder Server mit beiden verbunden?',
    },
    ups: { label: 'USV (Batterie für Stromausfälle)', question: 'Haben die Server eine USV?' },
    bootDisk: { label: 'Gespiegelte Systemdisks', question: 'Wovon starten die Server?' },
    schedule: { label: 'Zeit der Backups', question: 'Stimmt die Backup-Zeit in der Planung?' },
    retention: {
      label: 'Aufbewahrung der Backups',
      question: 'Stimmt die Aufbewahrung der Backups in der Planung?',
    },
    backupPlace: { label: 'Ort des Backup-Servers', question: 'Wo läuft der Backup-Server?' },
    offsite: {
      label: 'Zweite Kopie der Backups an einem anderen Ort',
      question: 'Gibt es eine zweite Kopie der Backups an einem anderen Ort?',
    },
    restoreTest: {
      label: 'Tests der Wiederherstellung',
      question: 'Wird die Wiederherstellung so oft getestet, wie es die Planung sagt?',
    },
    backupRights: {
      label: 'Schutz der Backups vor dem Löschen',
      question: 'Können die Server Backups schreiben, aber nicht löschen?',
    },
    backupChecked: {
      label: 'Prüfung der gespeicherten Backups',
      question: 'Prüft der Backup-Server die gespeicherten Backups regelmässig?',
    },
    accounts: {
      label: 'Eigene Konten für die Administration',
      question: 'Hat jede Person in der Administration ein eigenes Konto?',
    },
    secondFactor: {
      label: 'Zweiter Faktor bei der Anmeldung',
      question: 'Braucht jede Anmeldung zur Administration einen zweiten Faktor?',
    },
    ssh: {
      label: 'SSH nur mit Schlüsseln',
      question: 'Nimmt SSH nur Schlüssel an und keine Passwörter?',
    },
    firewall: {
      label: 'Firewall vor der Administration',
      question: 'Begrenzt eine Firewall, wer die Administration erreicht (Weboberfläche, SSH)?',
    },
    oob: {
      label: 'Fernwartung (BMC, IPMI)',
      question: 'Wo ist die Fernwartung der Server angeschlossen (BMC, iDRAC, iLO)?',
    },
    certificate: {
      label: 'Zertifikat der Weboberfläche',
      question: 'Hat die Weboberfläche ein vertrauenswürdiges Zertifikat?',
    },
    diskEncryption: {
      label: 'Verschlüsselung der Daten-Disks',
      question: 'Sind die Daten-Disks in den Servern verschlüsselt?',
    },
    syslog: {
      label: 'Separate Kopie der Protokolle',
      question: 'Liegen die Protokolle zusätzlich auf einem separaten Server?',
    },
    alerts: { label: 'Meldungen', question: 'Bekommt jemand eine Meldung, wenn etwas ausfällt?' },
    updates: {
      label: 'Regelmässige Updates',
      question: 'Werden Updates so oft installiert, wie es die Planung sagt?',
    },
  },
  answers: {
    unknown: 'Nicht bekannt',
    yes: 'Ja',
    no: 'Nein',
    asSet: 'Ja, wie in der Planung',
    own: 'Eigener Server',
    vm: 'VM in diesem Cluster',
    remote: 'Anderer Standort',
    separate: 'Eigenes Netz',
    shared: 'Management-Netz',
    none: 'Nicht angeschlossen',
    single: 'Eine Disk',
    'zfs-mirror': 'ZFS-Spiegel',
    'hw-raid': 'Hardware-RAID',
  },
};

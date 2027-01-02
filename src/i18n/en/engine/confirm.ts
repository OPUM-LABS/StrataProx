// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Answer, QuestionId } from '../../../engine/confirm.ts';

/** What no server tells about a running cluster (engine/confirm.ts): on the page and in the documents. */
export const confirm = {
  unknown: 'Not confirmed',
  /** `label` stands in the documents, `question` on the page. */
  questions: {
    replication: {
      label: 'Copies of the guests on another server',
      question: 'Are the guests replicated to another server (Datacenter → Replication)?',
    },
    switches: {
      label: 'Second network switch',
      question: 'Are there two switches, with every server connected to both?',
    },
    ups: { label: 'UPS (battery for power failures)', question: 'Do the servers have a UPS?' },
    bootDisk: { label: 'Mirrored system disks', question: 'What do the servers start from?' },
    schedule: { label: 'Time of the backups', question: 'Does the backup time in the design fit?' },
    retention: {
      label: 'How long backups are kept',
      question: 'Does the retention of the backups in the design fit?',
    },
    backupPlace: {
      label: 'Place of the backup server',
      question: 'Where does the backup server run?',
    },
    offsite: {
      label: 'Second copy of the backups in another place',
      question: 'Is there a second copy of the backups in another place?',
    },
    restoreTest: {
      label: 'Tests of the restore',
      question: 'Is restoring tested as often as the design says?',
    },
    backupRights: {
      label: 'Protection of the backups against deletion',
      question: 'Can the servers write backups, but not delete them?',
    },
    backupChecked: {
      label: 'Check of the stored backups',
      question: 'Does the backup server verify the stored backups regularly?',
    },
    accounts: {
      label: 'Own accounts for administrators',
      question: 'Do administrators have accounts of their own?',
    },
    secondFactor: {
      label: 'Second factor at sign-in',
      question: 'Do all administrators sign in with a second factor?',
    },
    ssh: {
      label: 'SSH with keys only',
      question: 'Does SSH take only keys, and no passwords?',
    },
    firewall: {
      label: 'Firewall in front of the administration',
      question: 'Does a firewall limit who reaches the administration (web interface, SSH)?',
    },
    oob: {
      label: 'Remote maintenance (BMC, IPMI)',
      question: 'Where is the remote maintenance of the servers connected (BMC, iDRAC, iLO)?',
    },
    certificate: {
      label: 'Certificate of the web interface',
      question: 'Does the web interface have a trusted certificate?',
    },
    diskEncryption: {
      label: 'Encryption of the data disks',
      question: 'Are the data disks in the servers encrypted?',
    },
    syslog: {
      label: 'Separate copy of the logs',
      question: 'Are the logs also kept on a separate server?',
    },
    alerts: { label: 'Alerts', question: 'Does someone get a message when something fails?' },
    updates: {
      label: 'Regular updates',
      question: 'Are updates installed as often as the design says?',
    },
  } satisfies Record<QuestionId, { label: string; question: string }>,
  answers: {
    unknown: 'Not known',
    yes: 'Yes',
    no: 'No',
    asSet: 'Yes, as in the design',
    own: 'Own hardware',
    vm: 'VM in this cluster',
    remote: 'Another site',
    separate: 'Own network',
    shared: 'Management network',
    none: 'Not connected',
    single: 'One disk',
    'zfs-mirror': 'ZFS mirror',
    'hw-raid': 'Hardware RAID',
  } satisfies Record<Answer, string>,
};

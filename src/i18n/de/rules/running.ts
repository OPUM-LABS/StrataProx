// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { running as en } from '../../en/rules/running.ts';

export const running: typeof en = {
  'spof.boot-disk': {
    detail:
      'Fällt diese Disk aus, steht der Server still, muss neu installiert werden und dem Cluster neu beitreten. Einen Spiegel gibt es nur mit einer Neuinstallation, also Server für Server, am besten zusammen mit einem anderen Austausch. Bis dahin eine Ersatzdisk bereithalten.',
  },
  'network.jumbo-frames': {
    detail:
      'Ein einziger Port mit MTU 1500 führt zu schwer auffindbaren Hängern (kleine Pakete gehen durch, grosse werden verworfen). Jeden Speicherpfad mit `ping -M do -s 8972 <peer>` testen, nach jeder Änderung an einem Switch erneut.',
  },
  'network.sdn-for-cluster': {
    detail:
      'Mit Linux-Bridges wird jedes Gast-VLAN auf jedem Server von Hand eingerichtet, und ein Server, dem eines fehlt, kann die Gäste darin nicht ausführen; Migration und HA scheitern dann. Proxmox SDN legt die VLANs einmal für den ganzen Cluster fest. Beides läuft nebeneinander, die Gäste können also nacheinander umziehen.',
  },
  'quorum.qdevice-placement': {
    title: 'Das QDevice gehört ausserhalb des Clusters',
    detail:
      'Prüfen, dass corosync-qnetd auf einem Host läuft, der nicht vom Cluster abhängt (keine VM darin), am besten mit eigenem Strom und eigenen Netzwerkwegen.',
  },
  'network.oob-none': {
    title: 'Keine Fernwartung',
    detail:
      'Ohne BMC-Zugang (iDRAC, iLO, IPMI) lässt sich ein Server, der sein Netzwerk verliert, nur vor Ort reparieren. Die meisten Server haben so einen Port schon: mit einem kleinen Management-Netz verbinden und das Werkspasswort ändern.',
  },
  'operations.only-root': {
    title: 'Alle melden sich als root an',
    detail:
      'Alle, die sich als root@pam anmelden, teilen sich ein Passwort, und das Protokoll der Aufgaben kann nicht sagen, wer was geändert hat. Jeder Person ein Admin-Konto mit zweitem Faktor geben (Rechenzentrum → Berechtigungen) und root für die Konsole behalten.',
  },
  'power.no-ups': {
    title: 'Keine USV',
  },
  'backup.none': {
    title: 'Keine Backups',
    detail:
      'HA, RAID, Ceph-Replikation und Snapshots schützen vor Hardwareausfällen, nicht vor Löschen, Beschädigung, Ransomware oder dem Verlust des Clusters. Ein Backup-Ziel einrichten, am besten einen Proxmox Backup Server auf eigener Hardware.',
  },
};

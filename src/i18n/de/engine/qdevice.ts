// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { qdevice as en } from '../../en/engine/qdevice.ts';
import type { Translation } from '../../types.ts';

export const qdevice: Translation<typeof en> = {
  witnessHost: 'Witness',
  verdict: {
    notApplicable:
      'Ein einzelner Server hat kein Quorum, das geschützt werden muss – diese Anleitung gilt nur für Cluster.',
    discouraged: (nodes) =>
      `Mit ${nodes} Servern hat der Cluster bereits eine klare Mehrheit. Ein QDevice erhielte ${nodes - 1} Stimmen (LMS-Algorithmus) und wäre dann wichtiger als jeder Server; die Proxmox-Dokumentation rät davon ab.`,
    stretched: (nodes) =>
      `Mit ${nodes} Servern in zwei Räumen hält der grössere Raum allein die Mehrheit: Fällt er aus, steht der Cluster. Ein QDevice in einem dritten Raum hält ${nodes - 1} Stimmen (LMS-Algorithmus) und hält den anderen Raum beschlussfähig. Das Setup braucht bei ungerader Anzahl --force, und der Witness muss von beiden Räumen über einen eigenen Weg erreichbar sein.`,
    required: (ha) =>
      `Ein 2-Server-Cluster verliert das Quorum, sobald ein Server ausfällt: /etc/pve wird schreibgeschützt, Gäste lassen sich nicht starten${ha ? ' und HA kann nichts übernehmen' : ''}. Ein QDevice liefert die dritte Stimme.`,
    recommended: (nodes) =>
      `Mit ${nodes} Servern hat bei einer Teilung in zwei gleich grosse Hälften keine Seite das Quorum. Ein QDevice entscheidet das Patt (ffsplit-Algorithmus, 1 Stimme).`,
  },
  how: {
    title: 'Funktionsweise',
    daemon:
      'Das QDevice ist kein Cluster-Mitglied: Es führt keine Gäste aus und speichert keine Daten. Auf jedem Server läuft der Dienst corosync-qdevice, der über TCP-Port 5403 mit corosync-qnetd auf dem externen Witness spricht und dessen Stimme dem Cluster hinzufügt.',
    votes: (nodes, total, quorum, twoNode) =>
      `Mit ${nodes} Servern + QDevice gibt es ${total} Stimmen, ${quorum} davon sind für das Quorum nötig.${twoNode ? ' Der Cluster behält das Quorum, wenn entweder ein Server oder der Witness ausfällt – nicht aber, wenn ein Server und der Witness gleichzeitig ausfallen.' : ''}`,
    latency:
      'Der Witness braucht nur einen zuverlässigen Netzwerkpfad zu den Servern; anders als Corosync selbst verträgt er höhere Latenz und kann daher in einem anderen Raum oder Standort stehen.',
  },
  witness: {
    title: 'Witness-Host auswählen',
    intro:
      'Jedes kleine, dauerhaft laufende Debian-basierte System, das unabhängig vom Cluster ist:',
    pbs: 'Dein Proxmox-Backup-Server-Host – eine verbreitete und unterstützte Wahl, er läuft ohnehin dauerhaft.',
    pi: 'Ein Raspberry Pi oder kleiner Mini-PC mit Debian.',
    vm: 'Eine VM auf einem NAS oder einem anderen Hypervisor – nie eine VM auf diesem Cluster selbst, sie fiele mit ihm aus.',
    power:
      'Idealerweise mit eigener Stromversorgung und an einem anderen Switch als mindestens einer der Server.',
    missingIp:
      'Die Adresse des QDevice im Assistenten (Netzwerk → Adressen) eingeben, um sie in die Befehle unten einzusetzen.',
  },
  witnessInstall: {
    title: 'Witness vorbereiten',
    intro:
      'Den qnetd-Server installieren und TCP 5403 von den Servern erlauben. Der Setup-Befehl meldet sich einmalig per SSH als root an, um Zertifikate auszutauschen; danach wird nur Port 5403 genutzt, root-SSH kann also wieder deaktiviert werden.',
    sshComment: (host) => `# ${host} root-SSH-Zugriff auf den Witness geben (schlüsselbasiert)`,
    sshCheckComment: '# muss ohne Passwortabfrage funktionieren',
    firewall: (ips) => `Firewall auf dem Witness: TCP 5403 von ${ips} erlauben.`,
  },
  nodesInstall: {
    title: 'Client auf jedem Server installieren',
    intro:
      'Das Paket corosync-qdevice muss vor dem Setup auf allen Servern des Clusters installiert sein.',
  },
  setup: {
    title: 'QDevice verbinden',
    intro:
      'Das Setup einmal auf einem beliebigen Server ausführen, während alle Server online sind und der Cluster das Quorum hat. Es erstellt die TLS-Zertifikate, verteilt sie und startet corosync-qdevice auf jedem Server.',
  },
  verify: {
    title: 'Prüfen',
    intro:
      'Das QDevice erscheint jetzt als zusätzliche Stimme. Auf einem beliebigen Server und auf dem Witness prüfen:',
    expectedComment: '# erwartet (Auszug):',
    membershipComment: '#   Membership: jeder Server zeigt "A,V,NMW" in der Qdevice-Spalte,',
    qdeviceLineComment: (votes) => `#   dazu eine Zeile "0x00000000  ${votes}  Qdevice"`,
    qnetdToolComment: '# listet den Cluster und alle Server',
  },
  ha: {
    titleTwoNode: 'HA mit zwei Servern',
    title: 'HA einrichten',
    intro:
      'HA braucht Speicher, der auf dem verbleibenden Server verfügbar ist, und einen funktionierenden Fencing-Mechanismus. Proxmox nutzt dafür einen Watchdog (standardmässig softdog): Ein Server mit aktiven HA-Gästen, der das Quorum verliert, setzt sich nach etwa einer Minute selbst zurück, damit die andere Seite sicher übernehmen kann.',
    replication:
      'ZFS-Replikation: jeden HA-Gast auf den anderen Server replizieren (Gast → Replikation). Beim Failover startet der Gast vom letzten Replikat – Änderungen seitdem gehen verloren, daher einen kurzen Zeitplan wählen (z. B. */5).',
    cephTwoNode:
      'Ceph mit zwei Servern kann weder 3 Kopien noch 3 Monitore halten – für einen 2-Server-Cluster ZFS-Replikation oder gemeinsamen Speicher verwenden.',
    shared:
      'Gemeinsamer Speicher: Die Gast-Disks sind von allen Servern erreichbar, ein Failover verliert keine Daten.',
    resourcesPve9:
      'Die Gäste als HA-Ressourcen hinzufügen (Rechenzentrum → HA → Ressourcen); Serverpräferenzen werden mit HA-Regeln (Node Affinity) festgelegt.',
    resources:
      'Die Gäste als HA-Ressourcen hinzufügen (Rechenzentrum → HA → Ressourcen), optional mit einer HA-Gruppe für Serverpräferenzen.',
    shutdownPolicy:
      '"ha: shutdown_policy=migrate" setzen, damit geplante Neustarts HA-Gäste vorher wegmigrieren.',
    watchdog:
      'Optional: den Hardware-Watchdog des BMC statt softdog nutzen – WATCHDOG_MODULE=ipmi_watchdog in /etc/default/pve-ha-manager, dann neu starten.',
  },
  test: {
    title: 'Ausfallszenarien testen',
    intro:
      'Jeden Fall vor dem Produktivbetrieb einmal testen und notieren, wie lange die Wiederherstellung gedauert hat:',
    witnessDown: (remaining, total) =>
      `Witness ausgefallen (corosync-qnetd stoppen): Der Cluster behält das Quorum mit ${remaining} von ${total} Stimmen.`,
    nodeDown: (other, first, ha) =>
      `${other} hart ausgeschaltet (über BMC): ${first} behält mit dem Witness das Quorum${ha ? `; nach der Fencing-Verzögerung (~2–3 min) starten die HA-Gäste auf ${first}` : ''}.`,
    oneDown: (other, remaining, total, ha) =>
      `${other} hart ausgeschaltet (über BMC): Die anderen behalten das Quorum mit ${remaining} von ${total} Stimmen${ha ? '; nach der Fencing-Verzögerung (~2–3 min) starten seine HA-Gäste auf ihnen' : ''}.`,
    nodeAndWitnessDown: (other, first, ha) =>
      `${other} und der Witness gleichzeitig ausgefallen: ${first} verliert das Quorum${ha ? ' und startet sich selbst neu, falls HA-Gäste darauf laufen' : ''}. Das ist erwartet – keine geplanten Arbeiten am Witness, solange ein Server ausgefallen ist.`,
  },
  maintenance: {
    title: 'Wartung und Änderungen',
    updates: 'Updates auf dem Witness sind jederzeit möglich, solange beide Server laufen.',
    updatesAll: 'Updates auf dem Witness sind jederzeit möglich, solange alle Server laufen.',
    nodeChanges:
      'Vor dem Hinzufügen oder Entfernen eines Servers im Cluster zuerst das QDevice entfernen und danach neu einrichten (nur bei gerader neuer Serverzahl).',
    move: 'Witness umziehen: pvecm qdevice remove, dann pvecm qdevice setup <neue IP>.',
    emergencyAll: (quorum) =>
      `Nur im Notfall: Es sind weniger als ${quorum} Stimmen übrig, und der Rest kommt nicht bald zurück. „pvecm expected <STIMMEN>“ mit der Zahl der übrigen Stimmen stellt auf diesen Servern das Quorum wieder her. Stell zuerst sicher, dass alle anderen wirklich aus sind, am besten ohne Strom: Sonst können beide Seiten schreiben und es droht ein Split-Brain.`,
    emergency:
      'Nur im Notfall: Ist nur noch ein Server übrig und der Witness weg, stellt "pvecm expected 1" das Quorum wieder her. Nur verwenden, wenn sicher ist, dass der andere Server wirklich aus ist – sonst können beide Seiten schreiben und es droht ein Split-Brain.',
  },
};

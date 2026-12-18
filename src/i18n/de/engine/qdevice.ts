import type { qdevice as en } from '../../en/engine/qdevice.ts';
import type { Translation } from '../../types.ts';

export const qdevice: Translation<typeof en> = {
  witnessHost: 'Witness',
  verdict: {
    notApplicable:
      'Ein einzelner Knoten hat kein Quorum, das geschützt werden muss – diese Anleitung gilt nur für Cluster.',
    discouraged: (nodes) =>
      `Mit ${nodes} Knoten hat der Cluster bereits eine klare Mehrheit. Ein QDevice erhielte ${nodes - 1} Stimmen (LMS-Algorithmus) und würde zum Single Point of Failure – die Proxmox-Dokumentation rät davon ab.`,
    stretched: (nodes) =>
      `Mit ${nodes} Servern an zwei Standorten hält der größere Standort allein die Mehrheit: Fällt er aus, steht der Cluster. Ein QDevice an einem dritten Standort hält ${nodes - 1} Stimmen (LMS-Algorithmus) und hält den anderen Standort beschlussfähig. Das Setup braucht bei ungerader Anzahl --force, und der Witness muss von beiden Standorten über einen eigenen Weg erreichbar sein.`,
    required: (ha) =>
      `Ein 2-Knoten-Cluster verliert das Quorum, sobald ein Knoten ausfällt: /etc/pve wird schreibgeschützt, Gäste lassen sich nicht starten${ha ? ' und HA kann nichts übernehmen' : ''}. Ein QDevice liefert die dritte Stimme.`,
    recommended: (nodes) =>
      `Mit ${nodes} Knoten hat bei einer Teilung in zwei gleich große Hälften keine Seite das Quorum. Ein QDevice entscheidet das Patt (ffsplit-Algorithmus, 1 Stimme).`,
  },
  how: {
    title: 'Funktionsweise',
    daemon:
      'Das QDevice ist kein Cluster-Mitglied: Es führt keine Gäste aus und speichert keine Daten. Auf jedem Knoten läuft der Dienst corosync-qdevice, der über TCP-Port 5403 mit corosync-qnetd auf dem externen Witness spricht und dessen Stimme dem Cluster hinzufügt.',
    votes: (nodes, total, quorum, twoNode) =>
      `Mit ${nodes} Knoten + QDevice gibt es ${total} Stimmen, ${quorum} davon sind für das Quorum nötig.${twoNode ? ' Der Cluster behält das Quorum, wenn entweder ein Knoten oder der Witness ausfällt – nicht aber, wenn ein Knoten und der Witness gleichzeitig ausfallen.' : ''}`,
    latency:
      'Der Witness braucht nur einen zuverlässigen Netzwerkpfad zu den Knoten; anders als Corosync selbst verträgt er höhere Latenz und kann daher in einem anderen Raum oder Standort stehen.',
  },
  witness: {
    title: 'Witness-Host auswählen',
    intro:
      'Jedes kleine, dauerhaft laufende Debian-basierte System, das unabhängig vom Cluster ist:',
    pbs: 'Dein Proxmox-Backup-Server-Host – eine verbreitete und unterstützte Wahl, er läuft ohnehin dauerhaft.',
    pi: 'Ein Raspberry Pi oder kleiner Mini-PC mit Debian.',
    vm: 'Eine VM auf einem NAS oder einem anderen Hypervisor – nie eine VM auf diesem Cluster selbst, sie fiele mit ihm aus.',
    power:
      'Idealerweise mit eigener Stromversorgung und an einem anderen Switch als mindestens einer der Knoten.',
    missingIp:
      'Die Witness-IP im Assistenten (Cluster & Compute) eingeben, um sie in die Befehle unten einzusetzen.',
  },
  witnessInstall: {
    title: 'Witness vorbereiten',
    intro:
      'Den qnetd-Server installieren und TCP 5403 von den Knoten erlauben. Der Setup-Befehl meldet sich einmalig per SSH als root an, um Zertifikate auszutauschen; danach wird nur Port 5403 genutzt, root-SSH kann also wieder deaktiviert werden.',
    sshComment: (host) => `# ${host} root-SSH-Zugriff auf den Witness geben (schlüsselbasiert)`,
    sshCheckComment: '# muss ohne Passwortabfrage funktionieren',
    firewall: (ips) => `Firewall auf dem Witness: TCP 5403 von ${ips} erlauben.`,
  },
  nodesInstall: {
    title: 'Client auf jedem Knoten installieren',
    intro:
      'Das Paket corosync-qdevice muss vor dem Setup auf allen Cluster-Knoten installiert sein.',
  },
  setup: {
    title: 'QDevice verbinden',
    intro:
      'Das Setup einmal auf einem beliebigen Knoten ausführen, während alle Knoten online sind und der Cluster das Quorum hat. Es erstellt die TLS-Zertifikate, verteilt sie und startet corosync-qdevice auf jedem Knoten.',
  },
  verify: {
    title: 'Prüfen',
    intro:
      'Das QDevice erscheint jetzt als zusätzliche Stimme. Auf einem beliebigen Knoten und auf dem Witness prüfen:',
    expectedComment: '# erwartet (Auszug):',
    membershipComment: '#   Membership: jeder Knoten zeigt "A,V,NMW" in der Qdevice-Spalte,',
    qdeviceLineComment: '#   dazu eine Zeile "0x00000000  1  Qdevice"',
    qnetdToolComment: '# listet den Cluster und alle Knoten',
  },
  ha: {
    titleTwoNode: 'HA mit zwei Knoten',
    title: 'HA einrichten',
    intro:
      'HA braucht Speicher, der auf dem verbleibenden Knoten verfügbar ist, und einen funktionierenden Fencing-Mechanismus. Proxmox nutzt dafür einen Watchdog (standardmäßig softdog): Ein Knoten mit aktiven HA-Gästen, der das Quorum verliert, setzt sich nach etwa einer Minute selbst zurück, damit die andere Seite sicher übernehmen kann.',
    replication:
      'ZFS-Replikation: jeden HA-Gast auf den anderen Knoten replizieren (Gast → Replikation). Beim Failover startet der Gast vom letzten Replikat – Änderungen seitdem gehen verloren, daher einen kurzen Zeitplan wählen (z. B. */5).',
    cephTwoNode:
      'Ceph mit zwei Knoten kann weder 3 Kopien noch 3 Monitore halten – für einen 2-Knoten-Cluster ZFS-Replikation oder gemeinsamen Speicher verwenden.',
    shared:
      'Gemeinsamer Speicher: Die Gast-Disks sind von beiden Knoten erreichbar, ein Failover verliert keine Daten.',
    resourcesPve9:
      'Die Gäste als HA-Ressourcen hinzufügen (Rechenzentrum → HA → Ressourcen); Knotenpräferenzen werden mit HA-Regeln (Node Affinity) festgelegt.',
    resources:
      'Die Gäste als HA-Ressourcen hinzufügen (Rechenzentrum → HA → Ressourcen), optional mit einer HA-Gruppe für Knotenpräferenzen.',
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
    nodeAndWitnessDown: (other, first, ha) =>
      `${other} und der Witness gleichzeitig ausgefallen: ${first} verliert das Quorum${ha ? ' und fenct sich selbst (Neustart), falls HA-Gäste darauf laufen' : ''}. Das ist erwartet – keine geplanten Arbeiten am Witness, solange ein Knoten ausgefallen ist.`,
  },
  maintenance: {
    title: 'Wartung und Änderungen',
    updates: 'Updates auf dem Witness sind jederzeit möglich, solange beide Knoten laufen.',
    nodeChanges:
      'Vor dem Hinzufügen oder Entfernen eines Cluster-Knotens zuerst das QDevice entfernen und danach neu einrichten (nur bei gerader neuer Knotenzahl).',
    move: 'Witness umziehen: pvecm qdevice remove, dann pvecm qdevice setup <neue IP>.',
    emergency:
      'Nur im Notfall: Ist nur noch ein Knoten übrig und der Witness weg, stellt "pvecm expected 1" das Quorum wieder her. Nur verwenden, wenn sicher ist, dass der andere Knoten wirklich aus ist – sonst können beide Seiten schreiben und es droht ein Split-Brain.',
  },
};

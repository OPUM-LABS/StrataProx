// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { lineHelp as en } from '../../en/engine/lineHelp.ts';
import type { Translation } from '../../types.ts';

/** Deutsche Texte — Namensraum "engine.lineHelp" (src/engine/lineHelp.ts). */
export const lineHelp: Translation<typeof en> = {
  urgency: { now: 'Jetzt', today: 'Heute', week: 'Diese Woche' },
  means: 'Was es bedeutet',
  todo: 'Was zu tun ist',
  go: 'Dorthin',
  lines: {
    notQuorate: {
      means:
        'Mehr als die Hälfte der Stimmen fehlt. Gäste, die laufen, laufen weiter, aber nichts lässt sich starten, stoppen oder ändern. Mit HA starten sich Server selbst neu.',
      todo: 'Bring die fehlenden Server zurück: zuerst den Strom, dann die Netzwerkkabel und Switches von Corosync. Erzwing keine Mehrheit mit `pvecm expected 1`, solange ein anderer Server vielleicht noch läuft.',
    },
    guestGone: {
      means:
        'Er war da, als sein Server ausfiel, und ist seither auf keinem Server. Seine Disks liegen vielleicht nur auf dem alten.',
      todo: 'Mach mit der Reparatur weiter: Ein Schritt davon holt ihn zurück. Schliess die Änderung nicht vorher ab.',
    },
    moveLate: {
      means:
        'Diese VMs sollten an einem Abend umziehen, der vorbei ist, und laufen noch auf der alten Plattform.',
      todo: 'Gib ihnen einen anderen Abend, oder zieh sie jetzt um, unter VMware / Hyper-V.',
    },
    guestsGone: {
      means:
        'Beim letzten Lesen waren die meisten Gäste nirgends zu finden. Entweder wurden sie gelöscht, oder die Server haben nicht vollständig geantwortet, etwa weil ihr Cluster-Dateisystem hängt.',
      todo: 'Lies neu. Fehlen sie dann immer noch, schau auf einem Server mit `qm list; pct list` und `ls /etc/pve/nodes` nach. Ändere nichts, bevor du weisst, warum, und nimm sie nicht aus dem Projekt.',
    },
    offline: {
      means:
        'Die anderen sehen diesen Server nicht. Gäste unter HA starten auf den anderen wieder, der Rest steht still; die Seite des Servers sagt, welche das sind.',
      todo: 'Schau auf seinen Bildschirm oder in seine Fernwartung, dann nach Strom und Netzwerkkabeln. Falls er hängt, schalte ihn einmal aus und wieder ein.',
    },
    offlineOut: {
      means:
        'Dieser Server wird gerade ersetzt, das macht eine offene Änderung. Mit seiner alten Konfiguration kann er dem Cluster schaden.',
      todo: 'Solange er nicht neu installiert ist, lass ihn aus. Neu installiert und noch nicht im Cluster, ist es richtig so: Mach im Änderungsplan weiter.',
    },
    linksDown: {
      means:
        'Die Server sprechen über weniger Wege miteinander als geplant. Der Cluster läuft, aber der nächste Fehler im Netzwerk kann ihn teilen.',
      todo: 'Auf jedem Server: `corosync-cfgtool -s` zeigt, welcher Weg nicht verbunden ist. Prüf dieses Kabel, den Switch-Port und das VLAN.',
    },
    ceph: {
      means:
        'Ceph hat weniger Kopien als geplant, oder etwas anderes stimmt nicht. Bei HEALTH_WARN laufen die Gäste weiter. Bei HEALTH_ERR können einige stillstehen.',
      todo: 'Starte jetzt keinen Server neu. In Proxmox VE nennt Rechenzentrum → Ceph den Grund; `ceph osd tree down` listet ausgefallene Disks. Ist eine Disk tot, ersetz sie. Ist ein Server aus, bring ihn zuerst zurück.',
    },
    osdsMissing: {
      means:
        'Die Planung hat auf diesem Server mehr Disks für Ceph. Bis sie dort drin sind, hat Ceph weniger Platz, und es können Kopien fehlen.',
      todo: '`lsblk` auf dem Server zeigt seine Disks. Für jede, die für Ceph gedacht ist und nichts enthält: `pveceph osd create /dev/<disk>`. War eine schon einmal in Ceph, muss sie zuerst gelöscht werden: `ceph-volume lvm zap /dev/<disk> --destroy`. Schau vorher auf ihre Seriennummer: Was darauf ist, ist danach weg.',
    },
    noout: {
      means:
        'Jemand hat Ceph gesagt, es soll seine Daten liegen lassen (noout), wie vor einem Neustart, und das nicht zurückgenommen. Alles läuft, aber fällt jetzt ein Server oder eine Disk aus, stellt Ceph die Kopien nicht wieder her.',
      todo: 'Sind alle Server zurück? Dann nimm es zurück: `ceph osd unset noout`. Unter „Updates“ macht StrataProx das für dich.',
    },
    ha: {
      means:
        'HA konnte einen Gast nicht starten oder verschieben und versucht es nicht von selbst noch einmal.',
      todo: 'Schau in Rechenzentrum → HA nach dem Gast im Zustand „error“. Behebe den Grund (oft eine fehlende Disk oder zu wenig RAM), setz ihn auf „disabled“ und dann auf „started“.',
    },
    storageOff: {
      means: 'Dieser Server erreicht den Speicher nicht. Gäste mit Disks darauf stehen dort still.',
      todo: 'Ist das Gerät dahinter an, und antwortet es diesem Server auf einen Ping? Danach zeigt `pvesm status`, ob er zurück ist.',
    },
    cephFullNow: {
      means:
        'Bei 95 % stoppt Ceph alles Schreiben: Jede VM darauf steht still. Eine Disk ist oft voller als der Durchschnitt.',
      todo: 'Schaff jetzt Platz: `ceph df` und `ceph osd df` zeigen, wo er ist. Lösch Snapshots und Gäste, die niemand braucht, oder verschieb Disks auf einen anderen Speicher. Nimm keine OSD heraus.',
    },
    cephFull: {
      means:
        'Fällt jetzt eine Disk oder ein Server aus, passen die Daten nicht auf die anderen: Ceph kann sich nicht reparieren und könnte alles Schreiben stoppen. Dass es HEALTH_OK meldet, ändert daran nichts.',
      todo: '`ceph df` und `ceph osd df` zeigen, wo der Platz ist. Lösch Snapshots und Gäste, die niemand braucht, oder bau in jeden Server Disks ein. Verschieb Arbeiten, bei denen ein Server oder eine Disk ausfällt.',
    },
    cephTight: {
      means: 'Alles läuft. Nach einem Ausfall könnte Ceph nicht mehr alle Kopien neu anlegen.',
      todo: 'Plane mehr Disks ein, gleichmässig auf allen Servern, oder schaff etwas Platz. `ceph osd df` zeigt die vollste Disk.',
    },
    osdSlow: {
      means:
        'Jeder Schreibzugriff von Ceph wartet auf die langsamste seiner Kopien, eine langsame Disk hält also alle VMs auf. Ist sie Nacht für Nacht langsam, stirbt sie oft.',
      todo: 'Vergleich ihre Zeiten mit den anderen und schau ihren Zustand in Proxmox VE an, unter dem Server → Disks. Ist sie abgenutzt oder meldet Fehler, ersetz sie, solange alles noch läuft.',
    },
    storageFullNow: {
      means:
        'Ist er voll, bleiben die Gäste darauf stehen oder ihre Daten gehen kaputt. Auf der Systemdisk arbeitet auch Proxmox VE nicht mehr.',
      todo: 'Finde heraus, was den Platz braucht: `pvesm status`, und `du -xh --max-depth=2 / | sort -h | tail` für die Systemdisk. Oft sind es alte ISOs, Vorlagen, Backups und Snapshots.',
    },
    storageFull: {
      means: 'Es ist wenig Platz übrig. Snapshots und Backups können ihn schnell füllen.',
      todo: 'Lösch dort alte ISOs, Vorlagen, Backups und Snapshots, oder verschieb Gäste auf einen anderen Speicher.',
    },
    poolFull: {
      means:
        'Ab etwa 80 % findet ZFS schwerer freien Platz und schreibt langsamer. Ein voller Pool lässt sich kaum mehr aufräumen.',
      todo: '`zfs list -o space` zeigt, was den Platz braucht, auch alte Snapshots. Lösch, was niemand braucht, oder gib dem Pool mehr oder grössere Disks.',
    },
    zfs: {
      means:
        'Eine Disk des Pools ist ausgefallen oder meldet Fehler. Wie viele er noch verlieren darf, steht auf der Karte unter Änderung: bei einem Mirror oder RAIDZ1 keine, bei RAIDZ2 eine.',
      todo: 'Die Karte für eine Disk in einem ZFS-Pool, unter Änderung, sagt, welche Disk es ist, soweit das Lesen es verrät, und hat die Schritte. Bestell dieselbe Grösse und ersetz sie. Prüf vorher, ob die Backups frisch sind.',
    },
    firewallOff: {
      means: 'Die Regeln sind da, filtern aber nichts.',
      todo: 'Halte eine Konsole auf einem Server offen und schalte sie in Rechenzentrum → Firewall → Options ein.',
    },
    firewallStopped: {
      means: 'Die Firewall ist eingeschaltet, aber ihr Dienst läuft nicht: Nichts wird gefiltert.',
      todo: '`pve-firewall status` sagt warum; `pve-firewall compile` findet eine fehlerhafte Regel. Danach `systemctl restart pve-firewall`.',
    },
    uncovered: {
      means:
        'Wird einer davon gelöscht, verschlüsselt oder beschädigt, holt ihn nur ein von Hand gemachtes Backup zurück, falls es eines gibt.',
      todo: '„Dorthin“ führt zum Knopf und zum Befehl, die ihn in einen Job aufnehmen. Er kann auch mit Absicht fehlen; dann akzeptier das Risiko in der Prüfung der Planung.',
    },
    backupFailed: {
      means:
        'Der letzte Lauf hat von mindestens einem Gast kein Backup gemacht. Die Backups davor sind da.',
      todo: 'Dieser Befehl zeigt den Grund aus dem Protokoll der Aufgabe; in Proxmox VE steht es unter Rechenzentrum → Aufgaben, vzdump. Oft ist der Backup-Speicher voll oder war nicht erreichbar. Mach danach ein Backup von den hier genannten: „Dorthin“ führt zu „Jetzt ein Backup machen“.',
    },
    storedNone: {
      means: 'Ein Job nennt diese Gäste, aber kein Speicher hat ein Backup von ihnen.',
      todo: 'Starte den Job einmal mit „Run now“ und schau ins Protokoll. Bei einem neuen Gast reicht es, den nächsten Lauf abzuwarten.',
    },
    storedLate: {
      means:
        'Der Job lief ohne sie, oder er wurde bei ihnen nicht fertig. Passiert jetzt etwas, ist mehr als ein Tag ihrer Arbeit weg.',
      todo: 'Öffne seinen letzten Lauf unter Rechenzentrum → Backup und schau, was dort zu ihnen steht. Mach danach gleich ein Backup von ihnen, statt auf heute Nacht zu warten.',
    },
    storedOld: {
      means: 'Mindestens ein Lauf ist ausgefallen. Was sich seither geändert hat, wäre verloren.',
      todo: 'Ist der Gast noch im Job, und läuft der Job noch? Dann starte ihn mit „Run now“.',
    },
    storedNowhere: {
      means: 'Geht einer dieser Gäste verloren, gibt es nichts zum Zurückholen.',
      todo: 'Nimm ihn unter Rechenzentrum → Backup in einen Job auf und mach jetzt ein Backup. Ist er mit Absicht ausgelassen, ist nichts zu tun.',
    },
    attacked: {
      means:
        'Diese Lücken werden bereits ausgenutzt. Wer die Maschine erreicht, könnte hineinkommen.',
      todo: 'Die Seite Sicherheit nennt jede Maschine und was zu aktualisieren ist. Beginne mit denen, die aus dem Internet erreichbar sind.',
    },
    testCopy: {
      means:
        'Sie braucht Platz, und ein Backup-Job für alle Gäste nähme sie mit. Es ist keine deiner VMs.',
      todo: 'Falls gerade kein Test einer Wiederherstellung läuft, lösch sie auf ihrem Server mit diesem Befehl.',
    },
    storedDamaged: {
      means: 'Dem neusten Backup ist nicht zu trauen. Ein älteres kann noch in Ordnung sein.',
      todo: 'Mach jetzt ein neues Backup des Gastes und lass es vom Backup-Server prüfen. Ist auch das neue beschädigt, schau nach den Disks des Backup-Servers.',
    },
    storeGone: {
      means: 'Dort lassen sich Backups weder machen noch zurückholen.',
      todo: 'Auf dem Backup-Server: Ist die Disk da und eingehängt (`lsblk`, `zpool status`)? Danach Datastore → Summary.',
    },
    storeFull: {
      means: 'Ist er voll, wird kein Backup mehr gemacht. Auch das Aufräumen braucht etwas Platz.',
      todo: 'Lass die Garbage Collection auf dem Backup-Server einmal laufen und prüf, ob sie geplant ist. Bringt das wenig, behalte weniger Backups oder bau Disks dazu.',
    },
    filling: {
      means: 'Er wächst weiter wie in den letzten Wochen. Noch ist nichts kaputt.',
      todo: 'Lösch, was niemand braucht, behalte weniger Backups oder plane rechtzeitig mehr Disks.',
    },
    serviceOff: {
      means:
        'VMs dieses Dienstes waren aus, als die Server zuletzt gelesen wurden. Wer damit arbeitet, ruft wohl bald an.',
      todo: 'Unter Notfall → Ein Dienst geht nicht: seine VMs in der Reihenfolge, in der sie starten, und wen man anruft. Ist er mit Absicht aus? Dann sag es auf der Seite Dienste.',
    },
    noGc: {
      means:
        'Alte Backups verschwinden aus der Liste, aber ihren Platz gibt erst die Garbage Collection frei. Ohne sie füllt sich der Datastore. Das kann ein paar Tage warten.',
      todo: 'Auf dem Backup-Server: Datastore → Prune & GC Jobs → Edit, täglich zum Beispiel um 03:00.',
    },
    jobSync: {
      means:
        'Die Kopie zum oder vom anderen Backup-Server ist nicht aktuell. Die Backups hier sind nicht betroffen.',
      todo: 'Auf dem Backup-Server: Datastore → Sync Jobs → Show Log. Oft ist der andere Server aus, sein Name oder Fingerabdruck hat geändert, oder eine USB-Disk steckt nicht.',
    },
    jobVerify: {
      means:
        'Die Prüfung der gespeicherten Backups endete nicht gut: Sie hat vielleicht Schäden gefunden.',
      todo: 'Auf dem Backup-Server: Datastore → Verify Jobs → Show Log nennt die Backups. Mach von diesen Gästen neue.',
    },
    jobPrune: {
      means: 'Alte Backups werden nicht entfernt, der Datastore wächst also.',
      todo: 'Auf dem Backup-Server: Datastore → Prune & GC Jobs → Show Log, dann „Run now“.',
    },
    jobGc: {
      means: 'Der Platz entfernter Backups wird nicht frei, der Datastore wächst also.',
      todo: 'Auf dem Backup-Server: Datastore → Content → Garbage Collect, und schau ins Protokoll. Sie braucht selbst etwas freien Platz.',
    },
    oldKey: {
      means:
        'StrataProx liest mit einem kleinen Skript auf dem Server. Entweder ist kein Server verbunden, wie nach einem Import aus einer Datei, oder das Skript dort ist älter als dieses StrataProx.',
      todo: 'Unter Verbindungen: Steht der Server nicht in der Liste, verbinde ihn. Steht er dort, wähl bei ihm „Neu einrichten“. Beides dauert eine Minute.',
    },
    osdsDown: {
      means:
        'Nach einem Neustart kommen die Ceph-Disks eines Servers innert Minuten zurück. Bis dahin hat Ceph weniger Kopien, und der nächste Server darf nicht ausfallen.',
      todo: 'Warte zwei Minuten und lies dann noch einmal. Bleiben sie weg: Auf diesem Server zeigt `systemctl status ceph-osd@<ID>` warum; `systemctl reset-failed ceph-osd@<ID> && systemctl start ceph-osd@<ID>` startet eine neu. `ceph osd tree down` nennt die fehlenden.',
    },
    serviceFailed: {
      means:
        'Ein Dienst dieses Servers ist nicht gestartet oder mit einem Fehler stehen geblieben.',
      todo: 'Auf dem Server: `systemctl status <NAME>` und `journalctl -u <NAME> -b` sagen warum. Danach `systemctl restart <NAME>`, und noch einmal lesen.',
    },
    updatesLeft: {
      means:
        'Etwas Neues ist noch nicht installiert oder läuft noch nicht. Der Server arbeitet mit der alten Version.',
      todo: 'Mach den Teil „Aktualisieren“ dieses Servers noch einmal; ist nur der Kernel alt, starte ihn neu.',
    },
    noVerify: {
      means: 'Ein Backup, das auf der Disk beschädigt wurde, fiele erst auf, wenn du es brauchst.',
      todo: 'Auf dem Backup-Server: Datastore → Verify Jobs → Add, wöchentlich, und Backups nach 30 Tagen erneut prüfen.',
    },
  },
};

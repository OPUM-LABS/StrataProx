// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { clusterScript as en } from '../../en/engine/clusterScript.ts';
import type { Translation } from '../../types.ts';

export const clusterScript: Translation<typeof en> = {
  title: (cluster, first) => `StrataProx Cluster- und Speicher-Skript für ${cluster}, auf ${first}`,
  titleSingle: (host) => `StrataProx Speicher- und Sicherheits-Skript für ${host}`,
  introSingle: [
    'Als root auf dem Server ausführen, wenn sein Einrichtungsskript angewendet ist.',
    'Ohne Optionen zeigt es nur, was es tun würde; mit --apply tut es es.',
    'Es fragt, bevor es eine Disk verwendet, und löscht nie eine mit Daten.',
  ],
  intro: [
    'Als root auf dem ersten Server ausführen, wenn jeder Server sein Einrichtungsskript angewendet hat.',
    'Ohne Optionen zeigt es nur, was es tun würde; mit --apply tut es es.',
    'Es lässt die anderen Server beitreten, richtet Speicher, Backup und Sicherheit ein und fragt, was',
    'der Plan nicht weiss; leere Antworten lassen den Teil für später. Es darf beliebig oft laufen.',
    'OSDs kommen nur auf Disks, die beim Lesen mit dem Sammelskript leer waren und es noch sind;',
    'es fragt vor jeder und löscht nie eine Disk mit Daten.',
    'Es schreibt auch die Firewall-Datei, die Admin-Benutzer und, bei Mail, das Benachrichtigungsziel.',
    'Am Ende fragt es, ob es die Firewall einschalten soll; das kommt mit einem Weg zurück.',
  ],
  options: {
    apply: 'den Cluster anlegen, Ceph einrichten und die Betriebs-Einstellungen schreiben',
  },
  sections: {
    cluster: 'Cluster',
    options: 'Cluster-Optionen',
    vmIds: 'Nummern der VMs',
    joins: 'Server im Cluster',
    ceph: 'Ceph',
    osds: 'Ceph-OSDs und Pool',
    cephMail: 'Zustand von Ceph per Mail',
    firewall: 'Firewall: die Regeln',
    firewallOn: 'Firewall: an oder aus',
    admins: 'Admin-Benutzer',
    notifications: 'Benachrichtigungen',
    qdevice: 'QDevice',
    sdn: 'Software-Defined Network',
    fabric: 'Mesh zwischen den Servern',
    zfs: 'ZFS-Pools',
    shares: 'Netzwerkspeicher',
    backup: 'Backup',
    syslog: 'Log-Server',
    certificate: 'Zertifikate',
    ssh: 'SSH nur mit Schlüsseln',
  },
  later: {
    notify:
      'Benachrichtigungen: dieses Skript erneut ausführen, sobald die Angaben vorliegen (Server, Anmeldung oder Token).',
    notifyFill: (target) =>
      `Benachrichtigungen: noch etwas auszufüllen: Rechenzentrum → Benachrichtigungen → ${target} → Bearbeiten`,
    cephMail:
      'Zustand von Ceph per Mail: Die Testmail ging nicht hinaus, oder etwas wurde nicht beantwortet. Der Mailserver muss SSL auf Port 465 annehmen. Dann dieses Skript erneut ausführen.',
    qdevice: 'QDevice: Debian auf dem Witness installieren, dann dieses Skript erneut ausführen.',
    qdeviceApp:
      'QDevice: den Witness auf der Seite vorbereiten, dann diesen Schritt erneut ausführen.',
    sdn: 'Netzwerkänderungen anwenden: Rechenzentrum → SDN → Anwenden.',
    fabric:
      'Das Mesh: Rechenzentrum → SDN → Anwenden, dann dieses Skript für Ceph erneut ausführen.',
    storage: (id) =>
      `Speicher ${id}: dieses Skript erneut ausführen, sobald die Angaben vorliegen.`,
    job: (when, storage) =>
      `Der Backup-Job ${when} auf ${storage}: Sein Pool oder Server fehlt; führ dieses Skript nochmals aus, sobald es ihn gibt.`,
    oldKey:
      'Die verschlüsselten Backups brauchen ihren alten Schlüssel: Such den Ausdruck oder die Datei, dann dieses Skript erneut ausführen. Bis dahin gibt es keinen Backup-Job, und von den alten Backups geht nichts verloren.',
    paperKey:
      'Den Schlüssel ausdrucken und ausserhalb des Clusters aufbewahren; ohne ihn ist kein Backup lesbar: proxmox-backup-client key paperkey /etc/pve/priv/storage/pbs1.enc --output-format text',
    sshKeys: (ip) =>
      `SSH nur mit Schlüsseln: auf dem eigenen Computer ssh-copy-id root@${ip} ausführen, die Anmeldung testen, dann dieses Skript erneut ausführen.`,
  },
  ask: {
    oldKey:
      'Der alte Schlüssel der Backups: einfügen, von { bis }, oder im Terminal den Pfad seiner Datei angeben (leer = nicht zur Hand):',
    mailServer: 'Benachrichtigungen: Adresse des Mailservers (leer = später):',
    mailTo: 'Benachrichtigungen: Wer bekommt die Mails (leer = später):',
    mailUser: 'Benachrichtigungen: Benutzername für den Mailserver (leer = ohne Anmeldung):',
    mailPassword: 'Benachrichtigungen: Passwort für den Mailserver (leer = später):',
    gotifyUrl: 'Benachrichtigungen: Adresse des Gotify-Servers, mit https:// (leer = später):',
    gotifyToken: 'Benachrichtigungen: Token der Anwendung in Gotify (leer = später):',
    cephServer: 'Zustand von Ceph per Mail: Adresse des Mailservers (leer = später):',
    cephTo: 'Zustand von Ceph per Mail: wer die Mails bekommt (leer = später):',
    cephUser:
      'Zustand von Ceph per Mail: Benutzername für den Mailserver (leer = er braucht keine Anmeldung):',
    cephPassword: 'Zustand von Ceph per Mail: Passwort für den Mailserver (leer = später):',
    adminPassword: 'Erstes Passwort für %s, mindestens 8 Zeichen (leer = später):',
    password: (id) => `${id}: Passwort oder Token-Geheimnis:`,
    witness: 'Adresse des QDevice-Hosts (leer = später):',
    export: (id, path) => `${id}: freigegebener Pfad auf dem NAS [${path}]:`,
    share: (id, name) => `${id}: Name der Freigabe [${name}]:`,
    value: (id, name) =>
      name === 'PBS-IP'
        ? 'Adresse des Backup-Servers (leer = später):'
        : name === 'PBS-FINGERPRINT'
          ? 'Fingerprint des Backup-Servers, wie sein Skript ihn zeigt:'
          : name === 'NAS-IP'
            ? `${id}: Adresse des NAS (leer = später):`
            : `${id}: ${name} (leer = später):`,
  },
  /** The app's own step for a joining server. */
  join: {
    done: '= %s ist im Cluster %s.',
    other: 'Dieser Server ist im Cluster %s, nicht %s. Abgebrochen.',
    wait: 'Warten auf den Cluster …',
    failed:
      'Der Server ist beigetreten, aber der Cluster hat noch kein Quorum. Corosync-Netz prüfen, dann diesen Schritt erneut starten.',
  },
  msg: {
    fingerprint:
      '%s hat diesen Fingerabdruck. Nur mit „yes“ antworten, wenn der beitretende Server denselben zeigt: %s',
    askJoin:
      '%s jetzt dem Cluster beitreten lassen? Es fragt nach dem root-Passwort von %s, dann von %s.',
    qdeviceExists: '= Ein QDevice ist eingerichtet.',
    askQdevice:
      '%s jetzt als QDevice einrichten? Dies installiert dort corosync-qnetd und fragt nach dem root-Passwort.',
    askQdeviceApp: '%s jetzt als QDevice einrichten? Er hat dann eine Stimme im Cluster.',
    qdeviceNoKey: '! Der Witness %s nimmt den Schlüssel dieses Servers noch nicht an.',
    sdnExists: '= SDN: %s besteht',
    askSdn: 'Die Netzwerkänderungen jetzt auf allen Servern anwenden?',
    fabricNodeExists: '= Mesh: %s ist darin',
    askFabric:
      'Das Mesh zwischen den Servern jetzt einschalten? FRR leitet dann über die Mesh-Ports.',
    zpoolExists: '= %s: Pool %s besteht',
    askZpool: 'Den ZFS-Pool auf %s aus %s anlegen? Alles auf diesen Disks geht verloren.',
    zfsFewDisks:
      '! %s: weniger freie Disks des geplanten Typs als geplant. Den Server neu lesen oder den Pool von Hand anlegen.',
    zfsNoRead:
      '! %s wurde nicht mit dem Sammelskript gelesen, seine Disks sind unbekannt. In der App lesen (Planung → Netzwerk, „Von Servern lesen …“; oder in StrataProx unter Betrieb → Verbindungen) und dieses Skript neu herunterladen.',
    zfsStorageLater:
      'Speicher %s folgt, wenn jeder Server den Pool hat: dieses Skript erneut ausführen.',
    storageExists: '= Speicher %s ist eingerichtet',
    pbsFirst:
      'Zuerst %s auf dem Backup-Server ausführen: Es zeigt das Token-Secret und den Fingerprint, nach denen hier gefragt wird.',
    pbsLater: 'Schlüssel und Backup-Job folgen, wenn der Backup-Server verbunden ist.',
    keyExists: '= Der Schlüssel besteht',
    oldLocked:
      '= Auf dem Backup-Server sind noch %s Backups; %s davon sind verschlüsselt und brauchen den Schlüssel von früher.',
    oldUnknown:
      '! pbs1 sagt nicht, welche Backups es hat. Es wird kein Schlüssel erstellt: Ein neuer könnte alte Backups nicht lesen.',
    oldKeyWould: '> würde nach dem alten Schlüssel fragen und prüfen, ob er passt',
    oldKeyBad:
      '! Das ist kein Schlüssel. Er beginnt mit { und endet mit }, und darin steht "data".',
    oldKeyLocked:
      '! Dieser Schlüssel hat ein Passwort, das Proxmox VE nicht eingeben kann. Entfern es auf einem Computer mit proxmox-backup-client: proxmox-backup-client key change-passphrase <FILE> --kdf none',
    oldKeyOther:
      '! Dieser Schlüssel passt nicht: Sein Fingerprint ist %s…, die Backups brauchen %s…',
    oldKeyUsed:
      '= Der alte Schlüssel passt und wird benutzt: Die alten Backups lassen sich zurückholen.',
    oldKeySeveral:
      '! Die Backups haben verschiedene Schlüssel. Die mit einem anderen brauchen ihren, wenn du sie zurückholst.',
    askNewKey:
      '%s verschlüsselte Backups sind ohne ihren alten Schlüssel nicht lesbar. Trotzdem einen neuen erstellen, für die neuen Backups?',
    jobWaits: '! Noch kein Backup-Job: Er wartet auf den Schlüssel.',
    jobExists: '= Ein Backup-Job auf pbs1 besteht',
    jobThere: '= Der Backup-Job auf %s (%s) besteht',
    jobNoStorage: '! Noch kein Backup-Job auf %s: Der Speicher ist nicht eingerichtet.',
    noCertificate:
      '! %s: kein Zertifikat gefunden. /root/<voller Hostname>.pem und .key dorthin kopieren, dann dieses Skript erneut ausführen.',
    sshDone: '= Jeder Server nimmt nur SSH-Schlüssel an.',
    sshNoKeys:
      '! Noch kein Schlüssel eines Administrators hinterlegt; ohne Passwörter käme niemand mehr hinein.',
    askSsh:
      '%s Administrator-Schlüssel hinterlegt. Ist die Anmeldung mit Schlüssel getestet, und darf die Passwort-Anmeldung auf allen Servern aus?',
    manualSingle: 'Weiterhin von Hand (siehe Plan): der zweite Faktor (Seite „Betrieb“).',
    needRoot: 'Als root ausführen: --apply legt den Cluster an.',
    wouldRun: '> würde auf %s ausführen: %s',
    running: '> %s: %s',
    clusterExists: '= Cluster %s besteht.',
    clusterOther: 'Dieser Server ist im Cluster %s, nicht %s. Abgebrochen.',
    optionSame: '= %s',
    joinsMissing:
      'Noch nicht im Cluster: %s. Auf jedem davon ausführen (es fragt nach dem root-Passwort von %s):',
    joinCommand: '  auf %s: %s',
    joinsApp:
      'Noch nicht im Cluster: %s. Lass sie in der StrataProx-App beitreten und starte dieses Skript dann erneut.',
    runAgain: 'Dann dieses Skript erneut ausführen: Es macht mit dem Rest weiter.',
    allJoined: '= Alle %s Server sind im Cluster.',
    cephNetDown:
      '! Das Ceph-Netz antwortet von hier nicht: %s. Zuerst das Netz auf diesen Servern korrigieren, dann dieses Skript erneut ausführen.',
    cephNetDownMesh:
      '! Das Ceph-Mesh antwortet von hier nicht: %s. Zuerst das Mesh-Routing einrichten (der Fabric-Schritt im Plan), dann dieses Skript erneut ausführen.',
    cephInstalled: '= %s: Ceph ist installiert',
    cephInitDone: '= Ceph ist eingerichtet (/etc/pve/ceph.conf)',
    monExists: '= %s: Monitor läuft',
    monWait: '  %s: warten, bis sein Monitor im Quorum ist …',
    monNoQuorum:
      '! %s: Sein Monitor ist nach 3 Minuten nicht im Quorum. Prüfen, ob sich die Server im Ceph-Netz erreichen, und dort journalctl -u ceph-mon@%s ansehen. Dann dieses Skript erneut ausführen.',
    cephNoQuorum:
      '! Ceph antwortet nicht innerhalb von 30 Sekunden: Die Monitore haben kein Quorum. ceph -s und die Logs der Monitore prüfen (journalctl -u ceph-mon@NAME), dann dieses Skript erneut ausführen.',
    mgrExists: '= %s hat schon einen Manager',
    diskGone:
      '! %s: Disk %s (Seriennummer %s) nicht gefunden. Den Server neu lesen und dieses Skript neu herunterladen.',
    osdsEnough: '= %s: alle %s geplanten OSDs sind da, darum bleibt jede andere Disk unberührt',
    osdExists: '= %s: /dev/%s ist ein OSD',
    osdNotPicked: '  %s: /dev/%s wurde nicht gewählt',
    askFirewall: (from) =>
      `Die Firewall jetzt einschalten? Nur Computer in ${from} erreichen dann noch die Weboberfläche und SSH. Ist deiner nicht darin, bist du ausgesperrt, und sie geht von selbst wieder aus.`,
    askFirewallKeep:
      'Die Firewall ist an. Öffnet sich %s auf deinem Computer noch, auch nach dem Neuladen? Dann bleibt sie an; ohne Antwort geht sie wieder aus.',
    firewallIsOn: '= Die Firewall ist eingeschaltet.',
    firewallAsks:
      'i Die Firewall ist noch aus. Das Skript fragt am Ende, ob es sie einschalten soll.',
    firewallNotOurs:
      'i Die Firewall ist aus, und ihre Regeln sind nicht die des Plans: Lies sie, bevor du sie einschaltest.',
    firewallStaysOff:
      'i Die Firewall ist aus. Um sie einzuschalten, führ dieses Skript erneut aus, oder tu es später unter „Betrieb“.',
    firewallNoTimer:
      '! Der Weg zurück liess sich nicht vorbereiten (systemd-run), darum bleibt die Firewall aus. Führ dieses Skript erneut aus.',
    firewallWayBack: 'i Ohne Antwort geht die Firewall nach %s Minuten wieder aus.',
    firewallCameBack:
      '! Niemand hat die Firewall innert %s Minuten bestätigt, darum ging sie wieder aus. Prüf, aus welchen Netzen du und StrataProx kommen, und führ dieses Skript erneut aus.',
    firewallKept: '= Die Firewall ist eingeschaltet und bleibt an.',
    osdsFew: '! %s: %s von %s geplanten OSDs (%s).',
    osdsNotEmpty:
      '  Nicht leer, darum nicht angerührt: %s. Um sie zu verwenden, lösch sie zuerst: in der Weboberfläche unter Server → Disks, mit dem Knopf „Wipe Disk“ (so heisst er auf Englisch). Alles darauf geht verloren. Danach dieses Skript erneut ausführen.',
    osdsOtherKind:
      '  Frei, aber von einer anderen Art als geplant: %s. Um sie zu verwenden, ändere die Disk-Art in der Planung (Schritt Speicher) und führ dieses Skript erneut aus.',
    osdsNoDisk:
      '  Beim Lesen des Servers war keine andere freie Disk dieser Art da. Baue die Disks ein, lies den Server neu und führ dieses Skript erneut aus, oder plane weniger.',
    firewallOn: '= Die Firewall ist eingeschaltet, und ihre Regeln sind wie geplant.',
    diskHasData:
      '! %s: /dev/%s ist nicht leer (Partitionen oder Dateisystem). Übersprungen: Dieses Skript löscht nie eine Disk.',
    askOsd: 'Auf %s /dev/%s (%s) ein OSD anlegen? Alles auf der Disk geht verloren.',
    osdSkipped: '  nicht angelegt',
    leftOut:
      'i Ausgelassene Disks: %s. An ihnen wurde nichts geändert. Um sie zu verwenden, dieses Skript erneut ausführen: Es fragt noch einmal.',
    poolLater:
      'i Pool %s folgt, sobald mindestens 2 Server ein OSD haben: Vorher könnte er nichts speichern. Dann dieses Skript erneut ausführen.',
    noRead:
      '! %s wurde nicht mit dem Sammelskript gelesen, seine OSD-Disks sind unbekannt. In der App lesen (Planung → Netzwerk, „Von Servern lesen …“; oder in StrataProx unter Betrieb → Verbindungen) und dieses Skript neu herunterladen, oder von Hand anlegen (pveceph osd create /dev/<disk>).',
    poolExists: '= Pool %s besteht',
    fileSame: '= %s ist wie geplant',
    fileDiffers:
      '! %s besteht und weicht vom Plan ab (unten: - jetzt, + geplant). Behalten: von Hand ändern, wenn der Plan stimmt.',
    wouldWrite: '> würde %s schreiben',
    writing: '> schreibe %s',
    entryExists: '= %s steht in %s',
    wouldAppend: '> würde %s an %s anfügen',
    appending: '> füge %s an %s an',
    groupExists: '= Gruppe %s besteht',
    aclExists: '= Gruppe %s hat die Rolle %s auf /',
    noPassword: 'i %s hat noch kein Passwort, darum kann sich damit niemand anmelden',
    userExists: '= Benutzer %s besteht',
    hasPassword: '= %s hat ein Passwort',
    shortPassword: 'i Proxmox VE verlangt mindestens 8 Zeichen.',
    cephMailThere: '= Ceph meldet seinen Zustand per Mail',
    cephMailTest: '  sende eine Testmail an %s …',
    later: 'Noch von dir zu tun:',
    done: 'Fertig. Die passenden Schritte im StrataProx-Plan abhaken.',
    manual: (replication, san) =>
      `Weiterhin von Hand (siehe Plan): HA-Ressourcen${replication ? ' und Replikationsjobs' : ''} für deine VMs${san ? ', der gemeinsame Blockspeicher (SAN)' : ''} und der zweite Faktor (Seite „Betrieb“).`,
  },
};

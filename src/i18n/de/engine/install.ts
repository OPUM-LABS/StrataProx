// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { install as en } from '../../en/engine/install.ts';
import type { Translation } from '../../types.ts';

export const install: Translation<typeof en> = {
  header: (host) => `# Automatische Proxmox-VE-Installation für ${host}, erstellt von StrataProx.`,
  prepare: (file) =>
    `# Die markierten Stellen ausfüllen, dann: proxmox-auto-install-assistant validate-answer ${file}`,
  password:
    '# TODO: root-Passwort setzen. Hash erzeugen mit: mkpasswd --method=sha-512, dann das # unten entfernen.',
  portKnown: '# Der Port, der im Plan das Management-Netz trägt:',
  portUnknown:
    '# Den Management-Port wählen, z. B. über seine MAC-Adresse (siehe: proxmox-auto-install-assistant device-info -t network):',
  vlan93: '# Management-VLAN: braucht ein Proxmox-VE-ISO ab 9.3.',
  vlanPve8: (id) =>
    `# Das Management-Netz nutzt VLAN ${id}: Während der Installation muss der Switch-Port es ungetaggt führen.`,
  disksMirror:
    '# TODO: die zwei Boot-Disks wählen (Namen oder Filter, nicht beides). Alles darauf wird gelöscht: nie alte Disks mit Gästen darauf.',
  diskSingle:
    '# TODO: die Boot-Disk wählen (Name oder Filter, nicht beides). Alles darauf wird gelöscht: nie eine alte Disk mit Gästen darauf.',
  diskRaid:
    '# TODO: das RAID-Volume des Controllers wählen (Name oder Filter, nicht beides). Alles darauf wird gelöscht.',
  wsl: '# Nur unter Windows, in der PowerShell als Administrator:',
  debianCheck: (version) => `# In Debian, als root (sudo -i). Es muss Debian ${version} sein:`,
  addRepo: '# Das Proxmox-Repository hinzufügen (auf einem Proxmox-VE-Server überspringen):',
  installTool: '# Das Werkzeug, das dafür nötige xorriso und mkpasswd installieren:',
  hash: '# Erzeugt den Hash des root-Passworts für die Antwortdateien:',
  build:
    '# Im Ordner mit dem ISO und den ausgefüllten Antwortdateien (echten ISO-Namen einsetzen):',
  diskFilter:
    '# Oder über Eigenschaften (siehe: proxmox-auto-install-assistant device-info -t disk):',
  sheet: {
    title: (host) => `Bei ${host}: was du im Installationsprogramm eingibst`,
    port: (name, place, speed, of) =>
      of === 1
        ? `${name}: der Port mit ${speed}`
        : `${name}: der ${place} Port mit ${speed} (von ${of})`,
    boot: {
      'zfs-mirror': (size) =>
        `Options → ZFS (RAID1), dann die 2 Bootdisks${size && ` mit ${size}`} und keine andere.`,
      'hw-raid': (size) => `Das Volume des RAID-Controllers${size && `, ${size}`}.`,
      single: (size) => `Die Bootdisk${size && `, ${size}`}.`,
    },
    leave: (disks) => `Lass die Datendisks in Ruhe: ${disks}.`,
    start: 'Start',
    startText: 'Vom Stick booten (oft F11 oder F12), dann „Install Proxmox VE (Graphical)“.',
    disk: 'Target Harddisk',
    country: 'Land, Zeitzone, Tastatur',
    password: 'Passwort, E-Mail',
    passwordText: 'Dein root-Passwort und eine Adresse, die jemand liest.',
    interface: 'Management Interface',
    anyPort: 'der Port mit dem Kabel zum Management-Netz',
    vlan: 'VLAN',
    vlanText: (id) =>
      `Das Management-Netz ist VLAN ${id}: Setz es hier, oder lass es den Switch-Port vorerst ohne Tag führen.`,
    vlanEmpty: (id) => `Leer lassen: Der Port am Switch legt das Management-Netz ins VLAN ${id}.`,
    hostname: 'Hostname (FQDN)',
    address: 'IP Address (CIDR)',
    gateway: 'Gateway',
    dns: 'DNS-Server',
    end: 'Fertig, wenn',
    endText: (ip) =>
      `er ohne Stick neu gestartet ist und sich https://${ip}:8006 öffnet (mit einer Warnung zum Zertifikat, die ist jetzt normal).`,
  },
};

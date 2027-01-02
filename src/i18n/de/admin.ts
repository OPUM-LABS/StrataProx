// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../types.ts';
import type { admin as en } from '../en/admin.ts';

export const admin: Translation<typeof en> = {
  change: 'Ändern',
  done: 'Fertig',
  cancel: 'Abbrechen',
  changeAria: (of) => `${of} ändern`,
  removeAria: (of) => `${of} entfernen`,
  people: {
    none: 'Nur root meldet sich an. Dann kann das Protokoll nicht sagen, wer was getan hat.',
    nobody: 'Niemand hier hat alle Rechte: Nur root könnte an den Servern etwas ändern.',
    add: 'Person hinzufügen',
    goneNow: (name) => `Jemand anders hat ${name} gerade entfernt oder umbenannt.`,
    nameAria: 'Namen der neuen Personen',
    fullName: (name, short) =>
      `„${name}“ hat einen Leerschlag, ein Name zum Anmelden hat keinen. Eine Person: ${short}. Zwei Personen: ein Komma dazwischen.`,
    badName: (name) => `„${name}“ geht nicht: Buchstaben, Ziffern, Punkte und Striche.`,
    there: (name) => `${name} ist schon in der Liste.`,
    full: (n) => `Höchstens ${n} Personen. Für mehr nimm Gruppen aus deinem Verzeichnis.`,
    may: 'Darf',
    roles: {
      all: {
        label: 'Alles',
        description:
          'Die Rolle Administrator: Server, Speicher, Netzwerk, Personen. Bitte mit zweitem Faktor.',
      },
      vms: {
        label: 'VMs und Container',
        description:
          'Erstellt, ändert und löscht alle, mit Disks und Netzwerkkarten. Ändert nichts an den Servern.',
      },
      look: { label: 'Nur schauen', description: 'Sieht alles und ändert nichts.' },
    },
    name: 'Name',
    signIn: 'Anmeldung',
    signInHint:
      'Ein eigenes Passwort liegt in Proxmox VE. Mit einem Verzeichnis (LDAP, Active Directory) gilt das Passwort, das die Leute schon haben.',
    own: 'eigenes Passwort',
    directory: 'Verzeichnis',
    from: (realm) => `aus dem Verzeichnis ${realm}`,
    realmHint: 'So heisst das Verzeichnis in Proxmox VE: Rechenzentrum → Berechtigungen → Realms.',
    directoryFirst: (realms) =>
      `Richte zuerst das Verzeichnis ein (${realms}): Rechenzentrum → Berechtigungen → Realms. Das Skript legt die Konten an, nicht das Verzeichnis.`,
  },
  sources: {
    title: 'Von wo',
    why: 'Nur diese Netze erreichen die Weboberfläche und SSH, sobald die Firewall an ist. Ohne Liste ist es das Management-Netz.',
    management: 'Management',
    noName: 'kein Name',
    add: 'Netz hinzufügen',
    nameNew: 'Name des neuen Netzes',
    nameExample: 'z. B. VPN',
    addressNew: 'Adresse oder Subnetz des neuen Netzes',
    nameAria: (cidr) => `Name von ${cidr}`,
    bad: 'Eine Adresse oder ein Subnetz, etwa 192.0.2.0/28.',
    notManagement: (cidr) =>
      `Das Management-Netz ${cidr} steht nicht in der Liste: Von dort erreicht niemand die Server, sobald die Firewall an ist.`,
  },
  told: {
    none: 'Niemand erfährt etwas.',
    noneText: 'Ein fehlgeschlagenes Backup geht nur an root auf dem Server und kommt oft nie an.',
    noFailures: 'Niemand erfährt von Ausfällen: Ein fehlgeschlagenes Backup bliebe unbemerkt.',
    add: 'Ziel hinzufügen',
    addQuestion: 'Wohin?',
    why: 'Ausfälle sind fehlgeschlagene Backups und Replikationen, ein zwangsweise neu gestarteter Server und eine sterbende Disk. Updates ist eine Nachricht am Tag, solange Pakete warten.',
    kinds: { smtp: 'E-Mail', gotify: 'Gotify', webhook: 'Webhook' },
    told: { both: 'Ausfälle und Updates', failures: 'nur Ausfälle', updates: 'nur Updates' },
    hears: 'Erfährt von',
    hearsHint:
      'Ausfälle: fehlgeschlagene Backups und Replikationen, ein zwangsweise neu gestarteter Server, eine sterbende Disk. Updates: eine Nachricht am Tag, solange Pakete warten.',
    missing: 'Adresse fehlt',
    webhook: 'Adresse trägst du in Proxmox VE ein',
    toHint:
      'Eine oder mehrere, mit Kommas getrennt. Eine Team-Adresse überdauert die einer Person.',
    serverHint: 'Leer: Das Cluster-Skript fragt danach.',
    mode: 'Verschlüsselung',
    modeHint:
      'STARTTLS nimmt Port 587, TLS Port 465. Ohne Verschlüsselung ist es Port 25, und kein Passwort wird gesendet: nur für ein Relay im eigenen Netz. Ceph sendet seine eigenen Mails über Port 465 oder 25.',
    modes: { starttls: 'STARTTLS', tls: 'TLS', insecure: 'keine' },
    secrets:
      'Das Cluster-Skript fragt nach Passwörtern und Tokens. Sie gehen direkt an Proxmox VE und bleiben nicht hier.',
  },
  protect: {
    on: 'Einschalten',
    keysOnly: 'Nur Schlüssel zulassen',
    keysNot: 'Auch Passwörter zulassen',
    encrypt: 'Verschlüsseln',
    encryptNot: 'Nicht verschlüsseln',
    off: 'Ausschalten',
    names: {
      ssh: 'SSH',
      certificate: 'Zertifikat',
      disks: 'Ceph-Disks',
      disksOther: 'Disks',
      log: 'Log-Server',
    },
    sshKeys: 'nur mit Schlüssel',
    sshPassword: 'Passwörter gehen auch',
    certificateWhy:
      'Das der Weboberfläche. Mit einem, dem Browser vertrauen, fällt ein falscher Server auf: Wer jeden Tag die Warnung sieht, schaut nicht mehr hin.',
    selfSigned: 'das von Proxmox, der Browser warnt',
    notWith: (domain) => `Let’s Encrypt, geht aber mit ${domain} nicht`,
    email: 'E-Mail für Let’s Encrypt',
    emailHint: 'Let’s Encrypt speichert sie beim Konto.',
    dns: 'DNS-Anbieter',
    dnsHint:
      'Der Kurzname des DNS-Plugins in Proxmox VE, etwa cf für Cloudflare oder ovh. Den Zugang dazu gibst du auf dem Server ein, er bleibt nicht hier.',
    dnsExample: 'z. B. cf',
    privateDomain: (domain) =>
      `Let’s Encrypt gibt für ${domain} kein Zertifikat: Es braucht eine Domain, die im Internet bekannt ist.`,
    encrypted: 'verschlüsselt',
    notEncrypted: 'nicht verschlüsselt',
    notOffered: 'keine Verschlüsselung durch Proxmox VE',
    atTheStorage: 'stellst du am SAN oder NAS ein',
    logWhy:
      'Bekommt eine Kopie des Logs jedes Servers. So kann jemand, der eingedrungen ist, seine Spuren nicht löschen.',
    logTo: (address) => `Kopie an ${address}`,
    noLog: 'nur auf den Servern selbst',
    logAddress: 'Adresse des Log-Servers',
  },
  manager: {
    label: 'Wo er läuft',
    hint: 'Der Proxmox Datacenter Manager ist eine Weboberfläche für mehrere Cluster und Backup-Server: ihr Zustand, Updates und VMs, die von einem Cluster in den anderen umziehen. Er ist kostenlos und lohnt sich ab zwei Clustern. Kein Cluster braucht ihn, um zu laufen.',
    options: {
      none: { label: 'Keiner', text: 'Jeder Cluster hat seine eigene Weboberfläche, wie immer.' },
      own: {
        label: 'Eigene Maschine',
        text: 'Ein kleiner Server hier. Er läuft, was auch immer einem Cluster passiert.',
      },
      vm: {
        label: 'VM auf diesem Cluster',
        text: 'Nichts zu kaufen. Steht dieser Cluster still, fehlt auch die gemeinsame Übersicht.',
      },
      elsewhere: {
        label: 'An einem anderen Ort',
        text: 'Es gibt ihn schon, oder er steht an einem anderen Standort. Dieser Cluster wird nur aufgenommen.',
      },
    },
    use: (project, address) => `Den von ${project} nehmen (${address})`,
  },
  monitoring: { port: 'Port', organization: 'Organisation', bucket: 'Bucket' },
};

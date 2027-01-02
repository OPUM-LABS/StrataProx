// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { guestCreate as en } from '../../en/engine/guestCreate.ts';
import type { Translation } from '../../types.ts';

export const guestCreate: Translation<typeof en> = {
  checks: 'Prüfungen',
  plan: 'Was StrataProx ausführt',
  work: 'Anlegen',
  left: 'Nicht mehr ausgeführt',
  notPve: 'Das ist kein Proxmox-VE-Server, oder sein Dienst pve-cluster läuft nicht.',
  wrongHost: 'Das ist %s, nicht %s. Prüf die Adresse.',
  quorum: 'Der Cluster hat gerade keine Mehrheit, darum lässt sich nichts anlegen.',
  idTaken: 'Die ID %s ist vergeben: %s auf %s. Wähl eine andere ID.',
  idFree: 'Die ID %s ist frei.',
  sameName: 'Hinweis: Gast %s hat denselben Namen.',
  storage:
    'Der Speicher %s ist auf diesem Server nicht aktiv oder nicht für diesen Inhalt gedacht.',
  storageOk: 'Speicher %s: %s GB frei.',
  space: 'Hinweis: Die Disks können auf %s GB wachsen, mehr als auf %s gerade frei ist.',
  network: 'Das Netzwerk %s gibt es auf diesem Server nicht.',
  networkOk: 'Netzwerk %s ist da.',
  iso: 'Die Datei %s ist nicht auf diesem Server.',
  isoOk: '%s ist da.',
  template: 'Vorlage %s ist nicht auf diesem Server.',
  templateOk: 'Vorlage %s ist da.',
  templateMade: 'Vorlage %s gibt es schon, sie wird nicht nochmals erstellt.',
  templateTaken:
    'Die ID %s ist für die neue Vorlage gedacht, gehört aber einem anderen Gast. Lies die Server neu.',
  cores: 'Dieser Server hat %s Threads, zu wenig für eine VM mit %s Kernen.',
  memory: 'Hinweis: Der Gast bekommt %s GB RAM, gerade sind aber nur %s GB frei.',
  folder: 'Den Ordner %s gibt es auf diesem Server nicht.',
  folderOk: 'Ordner %s ist da.',
  device: 'Die Gerätedatei %s gibt es auf diesem Server nicht.',
  mapping: 'Das Mapping %s gibt es auf den Servern nicht mehr. Lies die Server neu.',
  mappingTaken: 'Ein Mapping namens %s gibt es schon. Lies die Server neu.',
  busy: 'StrataProx legt auf diesem Server gerade schon einen Gast an.',
  failed: 'Dieser Schritt ist fehlgeschlagen: %s',
  half: 'Den Gast %s gibt es, er ist aber nicht vollständig. Führ den Rest von Hand aus, oder entferne ihn in Proxmox VE und lege ihn neu an.',
  none: 'Der Gast %s wurde nicht angelegt.',
  done: 'Der Gast %s ist auf %s und wurde gestartet.',
  steps: {
    pool: 'Den Pool anlegen, falls er fehlt',
    template: 'Die Vorlage erstellen (einmalig)',
    create: 'Den Gast anlegen',
    device: 'Das Gerät durchreichen',
    folders: 'Die Ordner teilen',
    start: 'Ihn starten',
    ha: 'HA darauf achten lassen',
  },
  missing: {
    iso: 'Wähl das Installations-ISO.',
    drivers: 'Wähl die CD mit den VirtIO-Treibern.',
    key: 'Gib deinen öffentlichen SSH-Schlüssel ein: Ohne ihn kann sich niemand an der neuen VM anmelden.',
    device: 'Wähl das Gerät aus der Liste, nicht „Von Hand nachsehen“.',
    template: 'Wähl eine Vorlage, die es auf den Servern gibt.',
  },
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { servers as en } from '../en/servers.ts';
import type { Translation } from '../types.ts';

/** Deutsche Texte — Namensraum "servers" (components/operation/ServersView.tsx). */
export const servers: Translation<typeof en> = {
  title: 'Server',
  intro:
    'Jeder Server mit Adresse, Last, Gästen und dem, was auf ihm wartet. Wähl einen, um alles zu sehen.',
  back: 'Alle Server',
  server: 'Server',
  state: 'Zustand',
  address: 'Adresse',
  version: 'Version',
  load: 'RAM der Gäste',
  guests: 'Gäste',
  updates: 'Updates',
  was: {
    online: (at) => `war am ${at} online; jetzt nicht bekannt`,
    offline: (at) => `war am ${at} offline; jetzt nicht bekannt`,
  },
  states: {
    on: 'Online',
    off: 'Offline',
    out: 'aus, weil daran gearbeitet wird',
    dead: 'ausgefallen, wird ersetzt',
    new: 'neu, noch nicht gelesen',
    outside: 'noch nicht im Cluster',
    unread: 'Nicht bekannt',
  },
  planned: 'geplant, nicht gelesen',
  notRead: 'Dieser Server wurde nicht gelesen. Was hier steht, kommt aus der Planung.',
  notKnown: 'nicht bekannt',
  web: 'Seine Weboberfläche öffnen',
  webTitle: (host) => `Weboberfläche von ${host}, in einem neuen Fenster`,
  facts: 'Auf einen Blick',
  bmc: 'Fernwartung',
  bmcPlanned: (ip) => `${ip} (geplant; kein Server sagt sie)`,
  model: 'Modell',
  serial: 'Seriennummer',
  rack: 'Platz',
  rackAt: (rack, from, to) =>
    from === to ? `${rack}, Einheit ${from}` : `${rack}, Einheiten ${from}–${to}`,
  rackNone: 'noch nicht platziert',
  toRack: 'Im Rack platzieren',
  cpu: 'Prozessor',
  cpuText: (model, sockets, cores) =>
    `${sockets > 1 ? `${sockets} × ` : ''}${model}, ${cores} Kerne`,
  ram: 'RAM',
  ramOf: (built, usable) => `${built} GB, davon ${usable} GB nutzbar`,
  gb: (n) => `${n} GB`,
  bios: 'BIOS',
  readAt: 'Zuletzt gelesen',
  loadOf: (guests, all) => `${guests} von ${all} GB`,
  loadText:
    'Was seine laufenden Gäste höchstens nehmen dürfen. Der Rest ist für Proxmox VE und für Gäste, die hierher umziehen.',
  leastRam: (free, at) => `Am wenigsten freier RAM im letzten Monat: ${free} GB, am ${at}`,
  guestsOn: (n) => `Gäste darauf (${n})`,
  were: {
    title: (at) => `Waren darauf beim letzten Lesen vor dem Ausfall, ${at}`,
    runsOn: (host) => `läuft jetzt auf ${host}`,
    still: 'steht still',
    nowhere: 'in keinem Lesen mehr',
    wasOff: 'war schon aus',
  },
  noGuests: 'Auf diesem Server ist kein Gast.',
  guestsUnknown: 'Welche Gäste darauf sind, hat noch kein Server gesagt.',
  running: 'läuft',
  stopped: 'aus',
  ha: 'HA',
  noUpdates: 'aktuell',
  packages: (n) => (n === 1 ? '1 Paket' : `${n} Pakete`),
  restart: 'Neustart nötig',
  toUpdates: 'Zu den Updates',
  disks: (n) => `Disks (${n})`,
  disk: 'Disk',
  size: 'Grösse',
  wear: 'Gesundheit',
  usedFor: 'Wofür',
  used: 'in Gebrauch',
  free: 'frei',
  ports: (n) => `Netzwerkports (${n})`,
  port: 'Port',
  speed: 'Geschwindigkeit',
  speedText: (now, max) =>
    now ? `${now} Gbit/s` : max ? `kein Kabel (bis ${max} Gbit/s)` : 'kein Kabel',
  goesTo: 'Führt zu',
  mac: 'MAC-Adresse',
};

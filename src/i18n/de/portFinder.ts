// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { portFinder as en } from '../en/portFinder.ts';
import type { Translation } from '../types.ts';

export const portFinder: Translation<typeof en> = {
  title: 'Welcher Port ist welcher?',
  stay: 'Server bleiben nach dem Lesen an',
  stayText:
    'Ein Server, der vom USB-Stick startet, schaltet sich dann nicht aus: Er meldet hier, was an seinen Ports passiert. Auf seinen Disks ändert sich nichts. Er geht von selbst aus, wenn 2 Stunden lang niemand etwas mit ihm gemacht hat.',
  oldIso: 'Der Stick ist aus der Zeit, bevor Server an bleiben konnten',
  oldIsoText:
    'Bau das ISO neu und schreib es auf den Stick; dann starte den Server noch einmal davon.',
  notBegun:
    'Ein Server ohne Proxmox VE kann es selbst sagen: Starte ihn vom USB-Stick von StrataProx, steck ein Kabel ein und sieh hier, welcher Port es war.',
  toReading: 'Zu „Server lesen“',
  waiting:
    'Noch ist kein Server an. Starte einen vom USB-Stick; nach ein paar Minuten erscheint er hier.',
  notTaken: (n) =>
    n === 1
      ? 'Ein Server ist an, der noch nicht in der Planung ist. Übernimm ihn zuerst.'
      : `${n} Server sind an, die noch nicht in der Planung sind. Übernimm sie zuerst.`,
  toServers: 'Zu den Servern',
  on: (n) => (n === 1 ? '1 Server bleibt an.' : `${n} Server bleiben an.`),
  server: 'Server:',
  tells: 'meldet, was an seinen Ports passiert',
  away: (seconds) => `hat sich seit ${seconds} Sekunden nicht gemeldet`,
  how: 'Lass das Kabel stecken, über das er sich meldet. Steck ein zweites, dessen anderes Ende in einem Switch steckt, in den Port, den du suchst: Seine Zeile leuchtet auf. Dann wähl aus, welcher Port der Planung er ist.',
  pluggedIn: (port) => `${port}: Kabel gerade eingesteckt`,
  pulled: (port) => `${port}: Kabel gerade gezogen`,
  up: 'verbunden',
  down: 'keine Verbindung',
  neighbour: (name, port) =>
    [name || 'Switch ohne Namen', port && `Port ${port}`].filter(Boolean).join(', '),
  via: 'darüber meldet er sich',
  port: (slot, use) => `${slot} · ${use}`,
  isAria: (port) => `${port} ist dieser Port der Planung`,
  unknown: 'nicht in der Planung',
  blink: 'Blinken',
  blinking: 'Blinkt',
  cannotBlink: 'Diese Karte kann nicht blinken',
  off: 'Ausschalten',
  goOn: 'Mit der Installation weitermachen',
  first:
    'Übernimm sie unten in die Planung; dann lässt sich herausfinden, welcher Port welcher ist.',
  socket: 'Buchse',
  socketAria: (port) => `Buchse hinten am Server für ${port}`,
  socketHint:
    'Was am Gehäuse daneben steht, oder von links gezählt: 1, 2, 3. Es steht dann in den Dokumenten, für alle, die Kabel einstecken.',
  switchesAsk:
    'Stecken die Kabel so, wie sie bleiben? Dann kann die Planung übernehmen, zu welchem Switch und welchem Port jedes geht.',
  switchesKept: 'Die Switches und ihre Ports stehen so in der Planung, wie sie jetzt sind.',
  switchesOpen: (ports) =>
    `Nicht so in der Planung, wie sie sind: ${ports.join('; ')}. Sieh dir die Ports dieses Switches unter „Switches & Kabel“ an.`,
  switchesSilent: (ports) =>
    `${ports.join(', ')}: mit einem Kabel geplant, aber es steckt nichts drin.`,
  socketTaken: (socket, port) =>
    `„${socket}“ ist schon ${port}. Ist das falsch, leere es zuerst dort.`,
  notThere: (port, host, has) => `${host} hat keinen Port „${port}“. Er hat: ${has}`,
  switchesTake: (n) => (n === 1 ? '1 Switch-Port übernehmen' : `${n} Switch-Ports übernehmen`),
  here: 'hier tut sich etwas',
  lost: 'Er antwortet nicht. Steckt das Kabel, über das er sich meldet, und ist der Server an? War er aus, starte ihn noch einmal vom Stick: Deine Auswahl bleibt.',
  lastKnown: (what) => `zuletzt: ${what}`,
  still: {
    title: (hosts, n) =>
      n === 1 ? `${hosts} ist seit dem Lesen noch an` : `${hosts} sind seit dem Lesen noch an`,
    text: 'Ohne Neustart und ohne Stick: Lass sie weitermachen, dann erscheinen sie innerhalb einer Minute hier für die Installation.',
    goOn: (n) => (n === 1 ? 'Mit der Installation weitermachen' : `Alle ${n} weitermachen lassen`),
    unnamed: 'Ein Server',
  },
  leaving: 'Er geht …',
  byHand: 'Von Hand, mit Befehlen auf dem Server',
};

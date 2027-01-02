// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { router as en } from '../../en/engine/router.ts';
import type { Translation } from '../../types.ts';

export const router: Translation<typeof en> = {
  the: { router: 'Der Internet-Router', firewall: 'Die Firewall' },
  box: {
    router: 'Internet-Router',
    firewall: 'Firewall',
    pair: 'Zwei Firewalls',
    vm: 'Firewall als VM',
    vms: 'Firewalls als VMs',
    onCluster: 'läuft auf dem Cluster',
    networks: (n) => (n === 1 ? 'verbindet 1 Netz' : `verbindet ${n} Netze`),
    switch: 'routet',
    line: 'die Internetleitung',
    failed: 'ausgefallen',
    oneLeft: '1 von 2 übrig',
    onlyStraight: 'nur über seine eigenen Kabel erreichbar',
  },
  fails: {
    router: 'Der Internet-Router fällt aus',
    firewall: 'Die Firewall fällt aus',
    one: 'Eine Firewall fällt aus',
  },
  down: (what, networks) =>
    `${what} ist ausgefallen: kein Internet, und zwischen ${networks} und anderen Netzen geht nichts mehr durch.`,
  noInternet: (what) => `${what} ist ausgefallen: kein Internet und kein Weg in andere Netze.`,
  noNames:
    'Die Server fragen dort auch nach Namen (DNS): Updates und alles, was über einen Namen erreicht wird, geht erst wieder, wenn das Gerät zurück ist.',
  outOfReach: (devices) => `Nicht erreichbar, weil in einem anderen Netz: ${devices}.`,
  wayIn: (subnet) =>
    `Die Server sind dann nur aus ihrem eigenen Netz erreichbar (${subnet}). Halte darin einen Port oder einen Computer bereit.`,
  clusterGoesOn:
    'Der Cluster selbst läuft weiter: Corosync, HA und der Speicher gehen nicht darüber, und Gäste im selben Netz erreichen einander weiterhin.',
  serverGoesOn:
    'Der Server und seine Gäste laufen weiter, und Gäste im selben Netz erreichen einander weiterhin.',
  takesOver:
    'Die andere Firewall übernimmt innert Sekunden. Verbindungen überstehen das nur, wenn die beiden sie teilen (State-Synchronisation).',
  notTogether: 'Das gilt nur, solange die beiden VMs auf verschiedenen Servern laufen.',
  switchRoutes: 'Der Switch verbindet auch die Netze: kein Internet und kein Weg zwischen ihnen.',
  othersRoute: 'Er ist keiner der beiden, die die Netze verbinden: Sie tun das weiter.',
  otherSwitchRoutes:
    'Der andere Switch verbindet die Netze weiterhin, weil die beiden wie einer arbeiten.',
  otherSwitchMaybe:
    'Die Switches verbinden auch die Netze. Der andere übernimmt das nur, wenn beide die Gateway-Adresse teilen (VRRP oder Ähnliches).',
  straight: (bridges) =>
    `Was auf ${bridges} liegt, behält das Internet: Sein Kabel geht direkt zum Router.`,
  onSwitch: (what, letter) =>
    `${what} hängt an Switch ${letter}: kein Internet und kein Weg zwischen den Netzen.`,
  oneOfPair: (letter) =>
    `Die Firewall an Switch ${letter} ist nicht erreichbar; die andere übernimmt.`,
  otherCable: (what, letter) =>
    `${what} hängt an beiden Switches: Es geht über Switch ${letter} weiter.`,
  inRoom: (what, room) =>
    `${what} steht in Raum ${room}: kein Internet und kein Weg zwischen den Netzen, bis der Raum zurück ist.`,
  vmMoves: (host) =>
    `Läuft die Firewall auf ${host}, gibt es kein Internet und keinen Weg zwischen den Netzen, bis HA sie auf einem anderen Server gestartet hat: ein paar Minuten.`,
  vmStays: (host) =>
    `Läuft die Firewall auf ${host}, gibt es kein Internet und keinen Weg zwischen den Netzen, bis er zurück ist.`,
  way: {
    router: 'Internet-Router',
    firewall: 'Firewall',
    switch: 'Switch',
    none: 'nirgendwohin',
    servers: 'die Server (SDN)',
    line: 'Internet-Router, direkt',
  },
  fact: {
    router: 'Internet-Router',
    firewall: 'Firewall, ein Gerät',
    pair: 'Zwei Firewalls, eine übernimmt',
    vm: 'Firewall als VM auf diesem Cluster',
    vms: 'Zwei Firewalls als VMs auf diesem Cluster',
    switch: 'Der Switch',
    but: (networks) => ` (ausser ${networks})`,
  },
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../types.ts';
import type { netStart as en } from '../en/netStart.ts';

export const netStart: Translation<typeof en> = {
  intro: 'Sag, was du hast, und wähl einen Weg. StrataProx plant daraus den Rest.',
  have: {
    moved: (n) =>
      n === 1
        ? '1 Kabel geht jetzt an einen anderen Switch-Port'
        : `${n} Kabel gehen jetzt an andere Switch-Ports`,
    movedText: (names) =>
      `Durch diese Eingabe: ${names}. Die Ports sind bisher nur ein Vorschlag. Stecken die Kabel schon, oder hast du den Portplan gedruckt, mach die Eingabe rückgängig, klick unter Switches & Kabel auf „Diese Ports behalten“ und gib sie nochmals ein.`,
    portsRight: 'Diese Ports haben sie',
    keepNow: 'Die Ports so behalten, wie sie jetzt sind',
    title: 'Was hast du?',
    question:
      'Schau auf die Geräte oder in ihre Datenblätter. Was du noch nicht weisst, kann warten.',
    unknown: 'Weiss ich noch nicht',
    servers: 'Jeder Server',
    ports: 'Ports',
    portsOf: (what) => `${what}: Ports`,
    portsAt: (what, speed) => `${what}: Anzahl Ports mit ${speed}`,
    speedOf: (what, speed) => `${what}: Geschwindigkeit der Ports mit ${speed}`,
    remove: (what, speed) => `${what}: die Ports mit ${speed} entfernen`,
    more: 'Andere Ports',
    jackOf: (what) => `${what}: Buchsen der 10-GbE-Ports`,
    jackOpen: (jack) => `Noch offen (${jack})`,
    jacks: {
      rj45: 'RJ45 (Netzwerkkabel)',
      sfp: 'SFP+ (Einschub)',
      both: 'Teils RJ45, teils SFP+',
    },
    ofThemSlots: 'davon SFP+',
    slotsOf: (of) => `${of}: wie viele Ports mit 10 GbE einen SFP+-Einschub haben`,
    there: 'Haben wir schon: nicht bestellen',
    model: 'Hersteller und Modell (optional)',
    proposed: 'Diese Zahlen sind nur ein Vorschlag. Ändere sie auf das, was der Switch hat.',
    asOne: 'Switches als einer',
    asOneYes: 'Können sie',
    asOneNo: 'Nein',
    asOneText: {
      unknown:
        'Schau im Datenblatt nach MLAG, MC-LAG oder Stacking. „Nein“ geht mit zwei beliebigen Switches und kostet einen Server nur Geschwindigkeit. Geplant ist, als könnten sie es, bis du Nein sagst.',
      yes: 'Beide Kabel eines Servers arbeiten gleichzeitig (MLAG oder Stacking).',
      no: 'Ein Kabel eines Servers arbeitet, das andere übernimmt, wenn sein Switch ausfällt. Das geht mit jedem Paar von Switches.',
    },
    addresses: 'Dein Netzwerk',
    enterRouter: 'Router eintragen',
    routerAddress: 'Adresse deines Routers',
    enterFirewall: 'Firewall eintragen',
    firewallAddress: 'Adresse der Firewall zu den Servern hin',
    whereFirewall:
      'Jene, die sie zu den Servern hin hat oder bekommt: deren Gateway. Die Box der Internetleitung behält ihre eigene.',
    exampleAddress: 'z. B. 192.168.1.1',
    whereRouter:
      'Auf einem Windows-PC: Öffne die Eingabeaufforderung und tipp ipconfig ein. Es ist das „Standardgateway“.',
    addressesOpen:
      'Bis dahin mit dem Beispiel 10.10.10.0/24. Vor dem Einrichten wird noch einmal gefragt.',
    addressesThen: (net) => `Die Server bekommen Adressen in ${net}.`,
    switches: 'Switches',
    switchCount: 'Wie viele Switches',
    maintenance: (letter) => `Switch ${letter} ist nur für die Fernwartung.`,
    eachSwitch: 'Jeder Switch',
    different: 'Sie sind verschieden',
    vlans: 'Er kann VLANs (jeder Switch, den man einstellen kann)',
    noVlans: 'Dann braucht jedes Netz eigene Ports, und VMs können nicht in mehreren Netzen sein.',
    enter: 'Ports eintragen',
    unknownPorts: 'Dann siehst du unten, wie viele Ports sie brauchen.',
    toInternet: 'Ins Internet',
    router: 'Was ins Internet führt',
    routers: {
      open: 'Noch offen',
      router: 'Der Internet-Router',
      firewall: 'Eine Firewall',
      pair: 'Zwei Firewalls, eine übernimmt',
      vm: 'Eine Firewall als VM auf diesem Cluster',
      switch: 'Ein Layer-3-Switch',
    },
    planned: (speed) => `Bis dahin mit ${speed} geplant.`,
    vms: 'Netze für VMs',
    vmName: (n) => `Name von Netz ${n}`,
    vmVlan: (name) => `VLAN von ${name}`,
    addVm: 'Netz für VMs hinzufügen',
    vmElsewhere: 'Ändern kannst du sie unten bei den Netzen.',
  },
  ways: {
    title: 'Wie willst du es verkabeln?',
    question: 'Jeder Weg ist mit dem durchgerechnet, was du hast.',
    only: 'So ist es verkabelt',
    names: {
      direct: 'Speicher direkt per Kabel',
      switched: 'Alles über die Switches',
      few: 'So wenig Kabel wie möglich',
    },
    directText: (others) =>
      others === 1
        ? 'Ein Kabel von Server zu Server, nur für den Speicher. Ein dritter Server braucht mehr davon.'
        : `Jeder Server hat ein Kabel zu jedem der ${others} anderen, nur für den Speicher. Jeder weitere Server braucht mehr davon.`,
    apart: 'Der Speicher hat eigene Ports. Lässt sich leicht erweitern.',
    together: 'Speicher und VMs teilen sich die Ports.',
    plain: 'Server und VMs erreichen alles über die Switches.',
    fits: 'Passt zu dem, was du hast',
    fitsAsOne: 'Passt, wenn deine Switches als einer arbeiten können (MLAG oder Stacking)',
    modules: (n) =>
      n === 1
        ? '1 Kabel braucht ein Modul am Switch: Es steht auf der Bestellliste'
        : `${n} Kabel brauchen ein Modul am Switch: Sie stehen auf der Bestellliste`,
    unlike: (hosts, what) => `Anders auf ${hosts}: ${what}`,
    betweenSlow: (ports) => `Nur ${ports} zwischen den Switches`,
    slower: (speed, who) => `Nur mit ${speed}: ${who}`,
    noFew:
      '„So wenig Kabel wie möglich“ wird nur durchgerechnet, solange alle Server die gleichen Ports haben.',
    works: 'Geht',
    missingSlots: (n, speed, slower) =>
      `${n === 1 ? '1 Schacht' : `${n} Schächte`} für die Karten mit ${speed} ${n === 1 ? 'fehlt' : 'fehlen'}: Ein SFP+-Schacht mit ${slower} reicht`,
    missing: (n, speed) =>
      n === 1 ? `1 Port mit ${speed} fehlt` : `${n} Ports mit ${speed} fehlen`,
    ports: (used, of, speed) => `${used} von ${of} Switch-Ports ab ${speed} belegt`,
    needs: (ports, switches) =>
      switches === 1 ? `Der Switch braucht ${ports}` : `Jeder Switch braucht bis zu ${ports}`,
    better: (n, speed, who) => `Besser: ${n === 1 ? 'einer' : n} mehr mit ${speed}, für ${who}`,
    portsServers: (n) => `${n} für die Server`,
    portsOf: (n, who) => `${n} für ${who}`,
    between: 'die Kabel zwischen den Switches',
    vms: (ports) => `VMs eines Servers: ${ports}`,
    full: (name) => `${name}: kein Port ist mehr frei`,
    theSwitch: 'Switch',
    mixed: (where) => `SFP+ an den Servern, RJ45 an ${where}: Kein Kabel passt in beide`,
    suggested: 'Vorschlag',
    chosen: 'Gewählt',
    byHand:
      'Du hast die Ports der Server selbst verteilt. Wählst du einen Weg, ersetzt er das; „Rückgängig“ holt es zurück.',
    below: 'Alles Weitere unten folgt daraus. Öffne es nur, wenn du ein Detail ändern willst.',
  },
};

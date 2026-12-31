import type { Translation } from '../types.ts';
import type { netStart as en } from '../en/netStart.ts';

export const netStart: Translation<typeof en> = {
  intro: 'Sag, was du hast, und wähl einen Weg. StrataProx plant daraus den Rest.',
  have: {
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
    switches: 'Switches',
    switchCount: 'Wie viele Switches',
    maintenance: (letter) => `Switch ${letter} ist nur für die Fernwartung.`,
    eachSwitch: 'Jeder Switch',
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
        ? 'Ein Kabel von Server zu Server, nur für den Speicher.'
        : `Jeder Server hat ein Kabel zu jedem der ${others} anderen, nur für den Speicher.`,
    apart: 'Der Speicher hat eigene Ports. Lässt sich leicht erweitern.',
    together: 'Speicher und VMs teilen sich die Ports.',
    plain: 'Server und VMs erreichen alles über die Switches.',
    fits: 'Passt zu dem, was du hast',
    works: 'Geht',
    missing: (n, speed) =>
      n === 1 ? `1 Port mit ${speed} fehlt` : `${n} Ports mit ${speed} fehlen`,
    ports: (used, of, speed) => `${used} von ${of} Switch-Ports ab ${speed} belegt`,
    needs: (ports, switches) =>
      switches === 1 ? `Der Switch braucht ${ports}` : `Jeder Switch braucht bis zu ${ports}`,
    suggested: 'Vorschlag',
    chosen: 'Gewählt',
    byHand:
      'Du hast die Ports der Server selbst verteilt. Wählst du einen Weg, ersetzt er das; „Rückgängig“ holt es zurück.',
    below: 'Alles Weitere unten folgt daraus. Öffne es nur, wenn du ein Detail ändern willst.',
  },
};

import type { serverList as en } from '../en/serverList.ts';
import type { Translation } from '../types.ts';

export const serverList: Translation<typeof en> = {
  basics: { purpose: 'Wofür', state: 'Die Server sind' },
  clusterName: 'Cluster-Namen ändern',
  single: 'Ein Server, kein Cluster',
  add: 'Server hinzufügen',
  showEach: 'Einzeln zeigen',
  hardware: (cores, ramGb) =>
    [cores > 0 && `${cores} Kerne`, ramGb > 0 && `${ramGb} GB RAM`].filter(Boolean).join(', '),
  hardwareOpen: 'Hardware offen',
  hardwareAria: (host) => `Zur Hardware von ${host}`,
  read: (day) => `gelesen am ${day}`,
  readOnce: 'gelesen',
  notRead: 'noch nicht gelesen',
  roomOf: (host) => `Raum von ${host}`,
  remove: (host) => `${host} entfernen`,
  stays: {
    only: 'Der einzige Server kann nicht weg.',
    changing: 'Solange eine Änderung offen ist, kann hier nur der letzte Server weg.',
  },
  going: {
    which: (n) => (n === 1 ? 'Welcher Server fällt weg?' : `Welche ${n} Server fallen weg?`),
    one: (host) => `${host} entfernen?`,
    lost: (list) => `Eingestellt hast du: ${list}.`,
    nothing: 'Nur für ihn wurde nichts eingestellt.',
    read: 'Was von ihm gelesen wurde, wird vergessen.',
    parts: {
      name: 'seinen Namen',
      address: 'seine Adresse',
      hardware: 'seine CPU und seinen RAM',
      model: 'sein Modell oder seinen Preis',
      disks: 'seine Disks',
      ports: 'seine Ports',
      cables: 'wo seine Kabel stecken',
      card: 'seine PCIe-Karte',
      storage: 'einen Speicher, den nur er hat',
      room: 'seinen Raum',
      rack: 'seinen Platz im Rack',
      watts: 'seine Watt',
    },
    after:
      'All das geht mit ihm. Die anderen Server behalten Namen, Adressen und Einstellungen. „Rückgängig“ links holt es zurück.',
    remove: (hosts) => (hosts ? `${hosts} entfernen` : 'Entfernen'),
    keep: 'Alle behalten',
    running:
      'Er läuft im Cluster, darum geht er Schritt für Schritt: Zuerst ziehen seine VMs und Daten um, dann geht er. StrataProx öffnet eine Änderung mit diesen Schritten.',
    openChange: 'Änderung öffnen',
  },
  votes: {
    count: (votes, needed) => `${votes} Stimmen, ${needed} braucht der Cluster, um weiterzulaufen.`,
    withQdevice: (n) => (n === 1 ? 'Eine davon hat das QDevice.' : `${n} davon hat das QDevice.`),
    add: 'QDevice hinzufügen',
    remove: 'QDevice entfernen',
    needed: (n) =>
      `Empfohlen bei ${n} Servern: In der Mitte getrennt, hat keine Hälfte die Mehrheit.`,
    notNeeded: 'Bei einer ungeraden Zahl von Servern nicht nötig.',
  },
};

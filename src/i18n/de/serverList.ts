import type { serverList as en } from '../en/serverList.ts';
import type { Translation } from '../types.ts';

export const serverList: Translation<typeof en> = {
  basics: {
    purpose: 'Wofür',
    state: 'Die Server sind',
    vmIds: 'VM-IDs (optional)',
    vmIdsHint:
      'Die Nummern, die neue VMs und Container bekommen. Bei mehreren Clustern hat jeder seinen eigenen Bereich: Dann kann eine VM in einen anderen umziehen, und Backups kommen sich nie in die Quere. Leer: ab 100, wie Proxmox VE es macht. Vorhandene Gäste behalten ihre Nummer.',
    vmIdsExample: 'z. B. 2000-2999',
  },
  clusterName: 'Cluster-Namen ändern',
  single: 'Ein Server, kein Cluster',
  add: 'Server hinzufügen',
  nameTaken: (list) =>
    `Ein anderer Cluster dieses Kunden hat schon einen Server mit diesem Namen: ${list}. Gib ihm mit dem Stift einen anderen, damit niemand die beiden verwechselt.`,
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
      'All das geht mit ihm. Die anderen Server behalten Namen, Adressen und Einstellungen. „Rückgängig“ holt es zurück.',
    remove: (hosts) => (hosts ? `${hosts} entfernen` : 'Entfernen'),
    keep: 'Alle behalten',
    running:
      'Er läuft im Cluster, darum geht er Schritt für Schritt: Zuerst ziehen seine VMs und Daten um, dann geht er. StrataProx öffnet eine Änderung mit diesen Schritten.',
    several: (n) => `${n} Server entfernen?`,
    inChange:
      'Er läuft heute im Cluster. Sein Weggang wird Teil der offenen Änderung: Zuerst ziehen seine VMs und Daten um, dann geht er.',
    addToChange: 'In die Änderung aufnehmen',
    openChange: 'Änderung öffnen',
  },
  votes: {
    count: (votes, needed) => `${votes} Stimmen, ${needed} braucht der Cluster, um weiterzulaufen.`,
    withQdevice: (n) => `Das QDevice hat ${n} davon.`,
    add: 'QDevice hinzufügen',
    remove: 'QDevice entfernen',
    needed: (n) =>
      `Empfohlen bei ${n} Servern: In der Mitte getrennt, hat keine Hälfte die Mehrheit.`,
    notNeeded: 'Bei einer ungeraden Zahl von Servern nicht nötig.',
    rooms:
      'Mit zwei Räumen auch bei einer ungeraden Zahl nützlich: Von einem dritten Ort aus hält es den Cluster am Laufen, wenn ein Raum ausfällt.',
    odd: (servers, without) =>
      `Fällt das QDevice aus, darf kein Server mehr ausfallen: Dann braucht es alle ${servers}. Ohne QDevice ${without === 1 ? 'dürfte 1' : `dürften ${without}`} ausfallen. Proxmox VE rät bei einer ungeraden Zahl von Servern davon ab.`,
    oddRooms: (servers) =>
      `Von einem dritten Ort aus hält es den Cluster am Laufen, wenn ein Raum ausfällt. Fällt aber das QDevice selbst aus, braucht es alle ${servers} Server.`,
  },
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { rooms as en } from '../en/rooms.ts';
import type { Translation } from '../types.ts';

export const rooms: Translation<typeof en> = {
  title: 'Räume und Racks',
  racks: 'Racks',
  rackUse: { none: 'Keine', existing: 'Schon da', new: 'Werden gekauft' },
  racksHint:
    'Mit Racks schaut StrataProx, ob der Platz reicht, und ordnet die Geräte an. Ein neues Rack kommt auch auf die Bestellliste. Die Höhen sind Vorschläge, bis du die Modelle kennst.',
  how: 'Zieh ein Gerät an einen anderen Platz oder in den anderen Raum, oder klick es an.',
  addRoom: 'Raum hinzufügen',
  close: 'Diesen leeren Raum entfernen',
  roomHint:
    'Ein Raum hat eigene Stromversorgung und eigenen Brandschutz: ein Serverraum, ein Rack-Raum oder ein Gebäude. Was darin steht, fällt mit ihm aus. Stehen Server in zwei Räumen, übersteht der Cluster den Verlust eines davon; das QDevice gehört dann in einen dritten.',
  empty:
    'Hier steht noch nichts. Zieh ein Gerät hierher, klick eines an und wähl diesen Raum, oder füge ein Rack hinzu.',
  emptyPlain:
    'Hier steht noch nichts. Zieh ein Gerät hierher, oder klick eines an und wähl diesen Raum.',
  letter: (letter) => `Raum ${letter}`,
  rename: (room) => `${room} umbenennen`,
  done: 'Fertig',
  inRoom: 'Raum',
  fixed: {
    ups: 'Der andere Raum hat schon zwei USVs.',
    fc: 'Er steht bei den Switches seines Pfads.',
    pair: 'Sie steht dort, wo die erste nicht steht.',
    mirror: 'In jedem Raum steht ein Array des Spiegels.',
  },
  moved: (name, room) => `${name} ist jetzt in ${room}`,
  watts: 'Watt unter Last',
  wattsServer: (watts) => `Leer: der Wert für jeden Server (${watts} W).`,
  wattsServerOpen: 'Leer: der Wert für jeden Server, der noch nicht angegeben ist.',
  wattsOther: 'Leer: Es zählt zum Rest des Raums.',
  sameWatts: 'Dieselben Watt für jeden Server',
  third:
    'Nur für das QDevice: Es entscheidet, wenn sich die anderen beiden Räume nicht mehr sehen.',
  thirdAlone: 'Nur für das QDevice: getrennt von den Servern, damit nichts beide mitnimmt.',
  oneRoom: 'Alles in einen Raum',
  cephApart:
    'Ceph über zwei Räume: Der Verlust eines Raums kann es stoppen. Für zwei Räume braucht das Kopieren der VMs mit ZFS nichts weiter; ein gespiegeltes SAN-Paar verliert nichts und kostet mehr.',
  cephTo: 'Zum Speicher',
  offsite: 'Die Kopie der Backups',
  offsiteServer: 'Der Backup-Server',
  offsiteWhere: { building: 'In diesem Gebäude', external: 'In einem anderen Gebäude' },
  offsiteTo: 'Mehr dazu unter Backup',
  ups: {
    title: 'USV',
    hint: 'Eine im Raum: Ein Netzteil jedes Geräts hängt daran, das andere am Stromnetz. Zwei im Raum: Jedes Netzteil hat seine eigene USV, und eine davon darf ausfallen. Bei zwei Räumen braucht jeder eine eigene.',
    add: 'USV hinzufügen',
    addIn: (room) => `USV hinzufügen: ${room}`,
    remove: (name) => `${name} entfernen`,
    none: 'Keine USV: Ein Stromausfall stoppt alles hart.',
    noneIn: (room) => `${room} hat keine USV: Ein Stromausfall stoppt dort alles hart.`,
    va: 'Grösse (VA)',
    vaHint:
      'Von dieser. Leer: StrataProx berechnet, was nötig ist, mit 20 % Reserve. Bei zwei im Raum muss jede allein alles tragen können.',
    runtime: 'Minuten auf Batterie',
    runtimeHint: 'Bei voller Last. Die letzten 10 brauchen die Server zum Herunterfahren.',
    outlets: 'Steckdosen',
    outletsHint:
      'Nur die auf Batterie; viele USVs haben daneben andere, die nur vor Überspannung schützen.',
    nothing: 'In diesem Raum hängt noch nichts daran.',
    plugsOpen: (plugs) =>
      `${plugs === 1 ? '1 Stecker kommt' : `${plugs} Stecker kommen`} hinein. Mit der Zahl ihrer Steckdosen sagt StrataProx, ob es eine Steckdosenleiste (PDU) braucht.`,
    plugsFit: (plugs, outlets) =>
      `${plugs} von ${outlets} Steckdosen belegt: Hier ist keine Steckdosenleiste (PDU) nötig.`,
    plugsOther:
      'Das andere Netzteil jedes Geräts hängt am Stromnetz, über eine eigene Steckdosenleiste.',
    plugsShort: (plugs, outlets) =>
      `${plugs} Stecker, aber nur ${outlets} ${outlets === 1 ? 'Steckdose' : 'Steckdosen'}: Es braucht eine Steckdosenleiste (PDU) mit mindestens ${plugs}.`,
    address: 'Adresse',
    addressHint:
      'Von ihrer Netzwerkkarte. Sie steht dann in den Dateien für die Server, statt eines Platzhalters.',
    load: (watts, max) => `Der Raum braucht ${watts} von ${max} W.`,
    small: (watts, max, va) =>
      `Der Raum braucht ${watts} W, diese trägt ${max} W: Richtig sind etwa ${va} VA.`,
    /** `rest`: the other devices are counted as well. */
    needs: (watts, va, rest) =>
      `Der Raum braucht ${watts} W, also mindestens ${va} VA.${rest ? '' : ' Gezählt sind nur die Geräte mit eigener Zahl: Trag unten „Alles andere“ ein.'}`,
    draws: (watts) => `braucht ${watts} W`,
    open: 'Wie gross sie sein muss, steht hier, sobald die Watt pro Server unter Strom eingetragen sind.',
  },
  between: {
    distance: 'Wie weit ist es vom einen zum anderen? (m)',
    distanceHint:
      'Die Länge eines Kabels von Raum zu Raum, mit seinem Weg durch Wände und Trassen. Sie zählt für jedes Kabel, das dorthin geht, auch auf der Bestellliste.',
    title: 'Zwischen den Räumen',
    more: 'Welche Kabel',
  },
  power: {
    title: 'Strom',
    rest: 'Alles andere (W pro Raum)',
    restHint:
      'Switches, Speicher, Firewall und was sonst dort hängt, ohne die Geräte mit einem eigenen Wert.',
    own: (list) => `Mit eigenem Wert: ${list}`,
  },
};

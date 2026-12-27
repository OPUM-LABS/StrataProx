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
    'Hier steht noch nichts. Zieh ein Gerät hierher, oder klick eines an und wähle diesen Raum.',
  letter: (letter) => `Raum ${letter}`,
  rename: (room) => `${room} umbenennen`,
  done: 'Fertig',
  inRoom: 'Raum',
  fixed: {
    ups: 'Sie steht in dem Raum, dessen Strom sie hält.',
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
  offsite: 'Die Kopie der Backups',
  offsiteServer: 'Der Backup-Server',
  offsiteWhere: { building: 'In diesem Gebäude', external: 'In einem anderen Gebäude' },
  offsiteTo: 'Mehr dazu unter Backup',
  ups: {
    title: 'USV',
    kinds: { none: 'Keine', one: 'Eine', two: 'Zwei' },
    hint: 'Eine: Ein Netzteil jedes Geräts hängt an der USV, das andere am Stromnetz. Zwei: Jedes Netzteil hat seine eigene USV, und eine davon darf ausfallen.',
    missing: 'Der andere Raum hat eine USV, dieser hat keine.',
    va: 'Grösse (VA)',
    vaHint:
      'Von der, die du hast. Leer: StrataProx berechnet, was nötig ist, mit 20 % Reserve. Bei zwei kann jede den ganzen Raum tragen.',
    runtime: 'Minuten auf Batterie',
    runtimeHint: 'Bei voller Last. Die letzten 10 brauchen die Server zum Herunterfahren.',
    address: (n, only) => (only ? 'Adresse ihrer Netzwerkkarte' : `Adresse der USV ${n}`),
    addressHint: 'Sie steht dann in den Dateien für die Server, statt eines Platzhalters.',
    load: (watts, max) => `braucht ${watts} von ${max} W`,
    needs: (watts, va) => `braucht ${watts} W, also mindestens ${va} VA`,
    draws: (watts) => `braucht ${watts} W`,
    open: 'Wie gross sie sein muss, steht hier, sobald die Watt pro Server eingetragen sind.',
  },
  between: {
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

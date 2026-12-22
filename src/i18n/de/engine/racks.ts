import type { Translation } from '../../types.ts';
import type { racks as en } from '../../en/engine/racks.ts';

export const racks: Translation<typeof en> = {
  rack: (room, n) => `Rack ${room}${n}`,
  oobSwitch: 'Management-Switch',
  fcSwitch: (n) => `Fibre-Channel-Switch ${n}`,
  qdevice: 'QDevice (auf einem Tablar)',
  witness: 'Witness des gespiegelten SAN',
  ups: (n, single) => (single ? 'USV' : `USV ${n}`),
  free: 'frei',
  usage: (used, units) => `${used} von ${units} Höheneinheiten belegt, von unten gezählt.`,
  columns: ['Einheiten', 'Gerät', 'Netzteile'],
  homeless: (names) => `Kein Platz in den Racks für: ${names}`,
};

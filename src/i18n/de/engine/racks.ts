// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../../types.ts';
import type { racks as en } from '../../en/engine/racks.ts';

export const racks: Translation<typeof en> = {
  rack: (room, n) => `Rack ${room}${n}`,
  fcSwitch: (n) => `Fibre-Channel-Switch ${n}`,
  qdevice: 'QDevice (auf einem Tablar)',
  manager: 'Datacenter Manager',
  witness: 'Witness des gespiegelten SAN',
  ups: (n, single) => (single ? 'USV' : `USV ${n}`),
  free: 'frei',
  usage: (used, units) => `${used} von ${units} Höheneinheiten belegt, von unten gezählt.`,
  columns: ['Einheiten', 'Gerät', 'Netzteile'],
  homeless: (names) => `Kein Platz in den Racks für: ${names}`,
};

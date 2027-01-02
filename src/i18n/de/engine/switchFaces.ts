// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Translation } from '../../types.ts';
import type { switchFaces as en } from '../../en/engine/switchFaces.ts';

export const switchFaces: Translation<typeof en> = {
  other: 'Anderes Gerät',
  port: (n) => `Port ${n}`,
  portAt: (controller, n) => `Port ${n}, Controller ${controller}`,
  cable: (n) => `Kabel ${n}`,
  spareFirst: 'keine (Reserve), bevorzugt',
  spareWaits: 'keine (Reserve), wartet',
  spare: 'keine (Reserve)',
  noPort: 'KEIN PORT dieses Switches passt zu diesem Kabel: klär das zuerst in der Planung',
  cableIn: {
    both: (module) => `an jedem Ende ein Modul ${module}`,
    there: (module) => `am Server ein Modul ${module}`,
    here: (module) => `am Switch ein Modul ${module}`,
  },
  own: 'Andere Geräte',
  free: 'frei',
  usage: (used, all) => `${used} von ${all} Ports belegt`,
  picture: (name) => `Front von ${name} mit dem, was in jedem Port steckt`,
  columns: [
    'Port',
    'Verbunden',
    'Port dort',
    'Geschwindigkeit des Ports',
    'LAG',
    'Ungetaggt',
    'Getaggt',
    'Notiz',
  ],
  cableSpeed: (speed, slow) => `Kabel für ${speed}${slow ? ', der Port ist langsamer' : ''}`,
  homeless: (names) => `Kein freier Port passt für: ${names}`,
  noCable: 'ohne Kabel, mit Absicht',
  withoutCable: (names) => `Mit Absicht ohne Kabel: ${names}`,
};

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** What is plugged in where on the switches (src/engine/switchFaces.ts). */
export const switchFaces = {
  other: 'Other device',
  port: (n: number | string) => `Port ${n}`,
  /** Of a NAS with two controllers. */
  portAt: (controller: 1 | 2, n: number) => `Port ${n}, controller ${controller}`,
  cable: (n: number) => `cable ${n}`,
  /** A device with two cables of which one is a spare. */
  spareFirst: 'none (spare), preferred',
  spareWaits: 'none (spare), waits',
  spare: 'none (spare)',
  noPort: 'NO PORT of this switch fits this cable: settle that in the design first',
  cableIn: {
    both: (module: string) => `a ${module} module at each end`,
    there: (module: string) => `a ${module} module at the server`,
    here: (module: string) => `a ${module} module at the switch`,
  },
  own: 'Other devices',
  free: 'free',
  usage: (used: number, all: number) => `${used} of ${all} ports in use`,
  picture: (name: string) => `Front of ${name} with what is plugged into each port`,
  columns: [
    'Port',
    'Connected',
    'Port there',
    'Speed of the port',
    'LAG',
    'Untagged',
    'Tagged',
    'Note',
  ],
  cableSpeed: (speed: string, slow: boolean) =>
    `cable for ${speed}${slow ? ', the port is slower' : ''}`,
  homeless: (names: string) => `No free port fits for: ${names}`,
  noCable: 'no cable, on purpose',
  withoutCable: (names: string) => `Without a cable, on purpose: ${names}`,
};

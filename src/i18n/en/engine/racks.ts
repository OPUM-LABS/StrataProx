// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** The racks (src/engine/rackPlan.ts). */
export const racks = {
  rack: (room: string, n: number) => `Rack ${room}${n}`,
  fcSwitch: (n: number) => `Fibre Channel switch ${n}`,
  qdevice: 'QDevice (on a shelf)',
  manager: 'Datacenter Manager',
  witness: 'Witness of the mirrored SAN',
  ups: (n: number, single: boolean) => (single ? 'UPS' : `UPS ${n}`),
  free: 'free',
  usage: (used: number, units: number) =>
    `${used} of ${units} units in use, counted from the bottom.`,
  columns: ['Units', 'Device', 'Power supplies'],
  homeless: (names: string) => `No room in the racks for: ${names}`,
};

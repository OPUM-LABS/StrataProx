// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Devices that findings and the diagram point at, by the field they name. */
const FIELDS: Record<string, string> = {
  'switch-0': 'rooms.switches',
  oob: 'rooms.oob',
  qdevice: 'rooms.qdevice',
  router: 'rooms.router',
  pbs: 'rooms.backup',
  pdm: 'manager.place',
};
export const deviceField = (key: string): string | undefined => FIELDS[key];

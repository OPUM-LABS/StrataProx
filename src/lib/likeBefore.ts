// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { BootDisks } from '../engine/answerFile.ts';
import type { InstallMachine } from './serviceTypes.ts';

export interface Before {
  /** The server the other machine became. */
  server: number;
  mac: string;
  disks: BootDisks;
}

/**
 * How the last machine of the same make was assigned, for one that waits: servers of one order have
 * the same cards and disks. Only with the same cards in the same order, and never by a serial
 * number, as that is another one in every disk. Someone still looks at it before it counts.
 */
export function likeBefore(m: InstallMachine, machines: readonly InstallMachine[]): Before | null {
  const make = (x: InstallMachine) =>
    JSON.stringify([x.vendor, x.model, x.nics.map((n) => n.name)]);
  if (!m.model || m.nics.some((n) => !n.name)) return null;
  const last = machines
    .filter((x) => x.id !== m.id && x.assigned && make(x) === make(m))
    .sort((a, b) => b.assigned!.at.localeCompare(a.assigned!.at))[0]?.assigned;
  if (!last || last.bootDisks.property === 'ID_SERIAL') return null;
  const other = machines.find((x) => x.assigned === last)!;
  const mac = m.nics[other.nics.findIndex((n) => n.mac === last.managementMac)]?.mac;
  return mac ? { server: last.server, mac, disks: last.bootDisks } : null;
}

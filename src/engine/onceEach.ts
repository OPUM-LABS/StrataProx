// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { AcceptedHole, CheckedMachine, SecurityReport } from '../model/securityFacts.ts';
import { str, type Json } from './collector.ts';
import { splitFiles } from './pveConfig.ts';
import { withoutAccepted } from './securityAccept.ts';

/**
 * Several connections of one project as one picture: a VM that StrataProx also reads from the inside
 * counts once, and what somebody accepted counts for all of them. Pure.
 */

const MAC = /\b(?:[0-9A-F]{2}:){5}[0-9A-F]{2}\b/gi;

/** The addresses of the network cards of each guest, from the configurations in the read. */
export function guestMacs(roots: readonly Record<string, Json>[]): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const root of roots)
    for (const { path, body } of splitFiles(str(root.guestConfigs))) {
      const id = Number(/\/(?:qemu-server|lxc)\/(\d+)\.conf$/.exec(path)?.[1]);
      const macs = body
        .split('\n')
        .filter((l) => /^net\d+:/.test(l))
        .flatMap((l) => l.match(MAC) ?? [])
        .map((m) => m.toLowerCase());
      if (id && macs.length > 0) out.set(id, macs);
    }
  return out;
}

/** The guest a device is; null = none, or it cannot be told, as clones can share an address. */
function guestOf(device: CheckedMachine, all: ReadonlyMap<number, readonly string[]>) {
  const mine = new Set(device.macs?.map((m) => m.toLowerCase()));
  const hits = [...all].filter(([, macs]) => macs.some((m) => mine.has(m)));
  return hits.length === 1 ? hits[0]![0] : null;
}

export function onceEach(reports: readonly SecurityReport[]): SecurityReport[] {
  const guests = new Map(
    reports.flatMap((r) =>
      [...r.unread, ...r.machines.filter((m) => m.kind === 'vm' || m.kind === 'container')].flatMap(
        (g) => (g.id !== undefined && g.macs ? [[g.id, g.macs] as const] : []),
      ),
    ),
  );
  /** Guests that are read from the inside, and devices that are read as containers already. */
  const inside = new Set<number>();
  const twice = new Set<SecurityReport>();
  const ids = new Map<CheckedMachine, number>();
  for (const r of reports)
    for (const m of r.machines) {
      // A backup server is read as a server, and can be a VM as well.
      const id = (m.kind === 'device' || m.kind === 'server') && !m.unknown ? guestOf(m, guests) : null; // prettier-ignore
      if (id === null) continue;
      const read = reports
        .flatMap((x) => x.machines)
        .some((x) => x.kind === 'container' && x.id === id && !x.unknown);
      // A container is read as a whole from its server.
      if (read) twice.add(r);
      else {
        inside.add(id);
        if (m.kind === 'device') ids.set(m, id);
      }
    }
  return reports.map((r) =>
    twice.has(r)
      ? { ...r, machines: [] }
      : {
          ...r,
          unread: r.unread.filter((g) => !inside.has(g.id)),
          machines: r.machines
            .filter((m) => m.kind === 'device' || m.id === undefined || !inside.has(m.id))
            .map((m) => (ids.has(m) ? { ...m, id: ids.get(m)! } : m)),
        },
  );
}

/** Of one hole in one package the latest decision counts. */
export function decisions(all: readonly (readonly AcceptedHole[])[]): AcceptedHole[] {
  const out = new Map<string, AcceptedHole>();
  for (const a of all.flat()) {
    const key = JSON.stringify([a.package, a.hole]);
    if ((out.get(key)?.at ?? '') <= a.at) out.set(key, a);
  }
  return [...out.values()];
}

/** All reports without what is accepted in any of them, and what was taken out. */
export function openHoles(
  given: readonly { report: SecurityReport; accepted: readonly AcceptedHole[] }[],
  now: string,
): { reports: SecurityReport[]; taken: { accepted: AcceptedHole; machines: CheckedMachine[] }[] } {
  const accepted = decisions(given.map((g) => g.accepted));
  const taken = new Map<AcceptedHole, CheckedMachine[]>();
  const reports = onceEach(given.map((g) => g.report)).map((r) => {
    const split = withoutAccepted(r, accepted, now);
    for (const t of split.taken)
      taken.set(t.accepted, [...(taken.get(t.accepted) ?? []), ...t.machines]);
    return split.report;
  });
  return { reports, taken: [...taken].map(([a, machines]) => ({ accepted: a, machines })) };
}

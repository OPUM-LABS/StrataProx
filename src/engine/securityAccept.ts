// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type {
  AcceptedHole,
  CheckedMachine,
  Finding,
  Hole,
  SecurityReport,
} from '../model/securityFacts.ts';
import { attackedHoles, canBeRepaired, LIKELY_FROM, summarizeSecurity } from './securitySummary.ts';

/**
 * Holes somebody has decided to live with for a while. The decision ends on its day, or as soon as
 * there is an update that was not there when it was made: then it has to be made anew. Pure.
 */

/** Something to install or to restart, not only a newer release or a paid one. */
export const hasUpdate = (state: Finding['state']): boolean =>
  state === 'update' || state === 'restart';

const holds = (a: AcceptedHole, f: Finding, now: string) =>
  a.package === f.package && a.until > now && !(a.waiting && hasUpdate(f.state));

export const acceptanceOf = (
  accepted: readonly AcceptedHole[],
  f: Finding,
  hole: Hole,
  now: string,
): AcceptedHole | undefined => accepted.find((a) => a.hole === hole.id && holds(a, f, now));

/** The report without them, and what was taken out. `now` is an ISO time. */
export function withoutAccepted(
  report: SecurityReport,
  accepted: readonly AcceptedHole[],
  now: string,
): { report: SecurityReport; taken: { accepted: AcceptedHole; machines: CheckedMachine[] }[] } {
  const taken = new Map<AcceptedHole, CheckedMachine[]>();
  if (accepted.length === 0) return { report, taken: [] };
  const machines = report.machines.map((m) => {
    const findings = m.findings.flatMap((f): Finding[] => {
      const holes = f.holes.filter((h) => {
        const a = acceptanceOf(accepted, f, h, now);
        if (!a) return true;
        const list = taken.get(a) ?? [];
        if (!list.includes(m)) list.push(m);
        taken.set(a, list);
        return false;
      });
      if (holes.length === f.holes.length) return [f];
      return holes.length > 0 ? [{ ...f, holes }] : [];
    });
    return { ...m, findings };
  });
  return {
    report: { ...report, machines },
    taken: [...taken].map(([a, list]) => ({ accepted: a, machines: list })),
  };
}

/** The numbers of one day, to tell later whether it got better. */
export function dayOf(report: SecurityReport): Omit<SecurityReport['before'] & object, 'day'> {
  const s = summarizeSecurity([report]);
  return { attacked: s.attacked.holes, repair: s.repair.packages, waiting: s.waiting.packages };
}

export interface UrgentHole {
  package: string;
  hole: Hole;
  finding: Finding;
  machines: CheckedMachine[];
}
/**
 * What is worth a mail: used in attacks, or something can be done about it and an attack is likely
 * or Proxmox wrote an advisory. By hole and package, on however many machines.
 */
export function urgentHoles(machines: readonly CheckedMachine[]): UrgentHole[] {
  const out = new Map<string, UrgentHole>();
  for (const m of machines) {
    if (m.findings.length === 0) continue;
    const attacked = new Set(attackedHoles(m).map((h) => h.id));
    for (const f of m.findings)
      for (const h of f.holes) {
        const known = attacked.has(h.id);
        if (!known && !(canBeRepaired(f) && ((h.likely ?? 0) >= LIKELY_FROM || f.from === 'proxmox'))) continue; // prettier-ignore
        const key = `${f.package} ${h.id}`;
        const one = out.get(key) ?? { package: f.package, hole: h, finding: f, machines: [] };
        if (!one.machines.includes(m)) one.machines.push(m);
        out.set(key, one);
      }
  }
  return [...out.values()].sort(
    (a, b) =>
      Number(!!b.hole.attacked) - Number(!!a.hole.attacked) ||
      (b.hole.likely ?? 0) - (a.hole.likely ?? 0) ||
      a.package.localeCompare(b.package),
  );
}

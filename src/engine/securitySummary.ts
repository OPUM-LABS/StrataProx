// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CheckedMachine, Finding, Hole, SecurityReport } from '../model/securityFacts.ts';
import { urgencyOf, urgencyOfFinding } from './securityCheck.ts';

/** What the page “Security” says first: few numbers, and who comes first. Pure. */

/** From this chance of an attack in the next 30 days on, a hole is worth a word of its own. */
export const LIKELY_FROM = 0.1;

/** Something can be done about it: an update, a restart, or a newer series. */
export const canBeRepaired = (f: Finding): boolean => f.state !== 'waiting';

/** Everything in it that has a list was compared; only then may it look well. */
export const isWhole = (m: CheckedMachine): boolean =>
  !m.unknown &&
  !m.cut &&
  !m.noAdvisories &&
  !m.noApps &&
  !m.noBase &&
  !m.noList &&
  m.quietSince === undefined;

export const attackedHoles = (m: CheckedMachine): Hole[] => [
  ...new Map(
    m.findings.flatMap((f) => f.holes.filter((h) => h.attacked)).map((h) => [h.id, h]),
  ).values(),
];

const urgency = (m: CheckedMachine) =>
  Math.max(-1, ...m.findings.filter(canBeRepaired).map(urgencyOfFinding));

const ORDER: CheckedMachine['kind'][] = ['server', 'device', 'container', 'vm', 'app'];

/** Those with something to do first, the most urgent on top; servers before guests. */
export function sortMachines(machines: readonly CheckedMachine[]): CheckedMachine[] {
  const rank = (m: CheckedMachine) =>
    attackedHoles(m).length > 0
      ? 0
      : m.findings.some(canBeRepaired) || (m.stale?.length ?? 0) > 0 || m.newest
        ? 1
        : m.findings.length > 0
          ? 2
          : !isWhole(m)
            ? 3
            : 4;
  return [...machines].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
      urgency(b) - urgency(a) ||
      a.name.localeCompare(b.name, 'en', { numeric: true }),
  );
}

export interface PackageRow {
  package: string;
  from: Finding['from'];
  state: Finding['state'];
  /** The highest one of all machines. */
  fixed?: string;
  machines: CheckedMachine[];
  holes: Hole[];
}
/** The same findings by package: one update often helps many machines. */
export function byPackage(machines: readonly CheckedMachine[]): PackageRow[] {
  const rows = new Map<string, PackageRow>();
  for (const m of machines)
    for (const f of m.findings) {
      const key = `${f.from} ${f.package} ${f.state}`;
      const row = rows.get(key) ?? {
        ...{ package: f.package, from: f.from, state: f.state, machines: [], holes: [] },
      };
      if (!row.machines.includes(m)) row.machines.push(m);
      if (f.fixed && !row.fixed) row.fixed = f.fixed;
      for (const h of f.holes) if (!row.holes.some((x) => x.id === h.id)) row.holes.push(h);
      rows.set(key, row);
    }
  for (const r of rows.values()) r.holes.sort((a, b) => urgencyOf(b) - urgencyOf(a));
  return [...rows.values()].sort(
    (a, b) =>
      Number(a.state === 'waiting') - Number(b.state === 'waiting') ||
      urgencyOfFinding(b) - urgencyOfFinding(a) ||
      b.machines.length - a.machines.length ||
      a.package.localeCompare(b.package),
  );
}

export interface SecuritySummary {
  /** Holes used in attacks, and the machines that have them. */
  attacked: { holes: number; machines: number };
  /** Packages that can be repaired now, and on how many machines. */
  repair: { packages: number; machines: number };
  waiting: { packages: number; machines: number };
  /** Machines nobody could look into. */
  unknown: number;
  checked: number;
}

export function summarizeSecurity(reports: readonly SecurityReport[]): SecuritySummary {
  const machines = reports.flatMap((r) => r.machines);
  const count = (pick: (f: Finding) => boolean) => {
    const hit = machines.filter((m) => m.findings.some(pick));
    return {
      packages: new Set(hit.flatMap((m) => m.findings.filter(pick).map((f) => f.package))).size,
      machines: hit.length,
    };
  };
  const attacked = machines.filter((m) => attackedHoles(m).length > 0);
  return {
    attacked: {
      holes: new Set(attacked.flatMap((m) => attackedHoles(m).map((h) => h.id))).size,
      machines: attacked.length,
    },
    repair: count(canBeRepaired),
    waiting: count((f) => !canBeRepaired(f)),
    unknown:
      machines.filter((m) => !isWhole(m)).length +
      reports.reduce((n, r) => n + r.unread.filter((g) => g.why !== 'off').length, 0),
    checked: machines.filter(isWhole).length,
  };
}

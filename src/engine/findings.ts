// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Finding, Hole, HoleState } from '../model/securityFacts.ts';

/** Gathers the holes of one machine by package: one update repairs all that wait for it. Pure. */
export class Findings {
  private readonly by = new Map<string, Finding>();
  private readonly holes = new Set<string>();
  private readonly compare: (a: string, b: string) => number;

  constructor(compare: (a: string, b: string) => number) {
    this.compare = compare;
  }

  add(
    name: string,
    installed: string,
    from: Finding['from'],
    answer: { state: HoleState; fixed?: string },
    hole: Hole,
  ) {
    const key = `${from} ${name} ${installed} ${answer.state}`;
    const f = this.by.get(key) ?? {
      ...{ package: name, installed, from, state: answer.state, holes: [] },
    };
    // The highest version is the one to have.
    if (answer.fixed && (!f.fixed || this.compare(answer.fixed, f.fixed) > 0))
      f.fixed = answer.fixed;
    this.by.set(key, f);
    const known = `${key} ${hole.id}`;
    if (this.holes.has(known)) return;
    this.holes.add(known);
    f.holes.push(hole);
  }

  all = (): Finding[] => [...this.by.values()];
}

interface Ratings {
  attacked: ReadonlySet<string>;
  likely: ReadonlyMap<string, number>;
}
/** How urgent something is that stands for these CVEs. */
export function rate(cves: readonly string[], lists: Ratings): Pick<Hole, 'attacked' | 'likely'> {
  const likely = cves.flatMap((c) => lists.likely.get(c) ?? []);
  return {
    ...(cves.some((c) => lists.attacked.has(c)) ? { attacked: true } : {}),
    ...(likely.length > 0 ? { likely: Math.max(...likely) } : {}),
  };
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/** Who has which project open: the page says it with every look at the list. Only in memory. */

/** The pages look every five seconds; a few may be missed. */
const GONE_AFTER = 12_000;

export class Presence {
  private readonly now: () => number;
  private readonly seen = new Map<string, { name: string; project: string; at: number }>();

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /** `session` tells two browsers of one person apart. */
  look(session: string, name: string, project: string) {
    this.seen.set(session, { name, project, at: this.now() });
    if (this.seen.size > 1000)
      for (const [k, s] of this.seen) if (s.at < this.now() - GONE_AFTER) this.seen.delete(k);
  }
  leave(session: string) {
    this.seen.delete(session);
  }

  /** Who else has this project open. */
  in(project: string, without: string): string[] {
    const names = [...this.seen.values()]
      .filter((s) => s.project === project && s.at >= this.now() - GONE_AFTER)
      .map((s) => s.name)
      .filter((n) => n && n !== without);
    return [...new Set(names)].sort();
  }
}

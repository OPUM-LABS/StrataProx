// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { dayOf, withoutAccepted } from '../src/engine/securityAccept.ts';
import type { AcceptedHole, CheckedMachine, SecurityReport } from '../src/model/securityFacts.ts';
import { readPrivate, writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * What stays from one comparison to the next, by server: since when each hole is known, how many
 * there were on each day, and what somebody decided to live with. The decisions outlast switching
 * the search off, the rest does not.
 */

const DAY = 24 * 3600_000;
/** A machine that was not read for so long is gone. */
const FORGET = 60 * DAY;
const KEPT_DAYS = 400;
const MAX_ACCEPTED = 1000;
type Day = NonNullable<SecurityReport['before']>;

interface Seen {
  first: string;
  machines: Record<string, { at: string; holes: Record<string, string> }>;
  days: Day[];
}

const machineKey = (m: CheckedMachine) =>
  m.kind === 'app'
    ? `app ${m.id ?? m.node} ${m.image || m.name}`
    : m.id === undefined
      ? `server ${m.node}`
      : String(m.id);
const isObject = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);

export class SecurityMemory {
  private readonly dataDir: string;
  private readonly log: (line: string) => void;
  private readonly now: () => number;

  constructor(dataDir: string, log: (line: string) => void, now: () => number) {
    this.dataDir = dataDir;
    this.log = log;
    this.now = now;
  }

  private seenFile = (id: string) => join(this.dataDir, 'security', `seen-${id}.json`);
  private acceptedFile = (id: string) => join(this.dataDir, `security-accepted-${id}.json`);

  accepted(id: string): AcceptedHole[] {
    return (readPrivate(this.acceptedFile(id), this.log, Array.isArray) as AcceptedHole[]) ?? [];
  }

  accept(id: string, given: Record<string, unknown>, by: string) {
    const text = (k: string, max: number) => {
      const v = typeof given[k] === 'string' ? given[k].trim() : '';
      if (!v || v.length > max || /[\0\r]/.test(v)) throw new ServiceError('input');
      return v;
    };
    const days = Number(given.days);
    if (!Number.isInteger(days) || days < 1 || days > 366) throw new ServiceError('input');
    const one: AcceptedHole = {
      key: randomUUID(),
      package: text('package', 200),
      hole: text('hole', 100),
      reason: text('reason', 1000),
      waiting: given.waiting === true,
      at: new Date(this.now()).toISOString(),
      until: new Date(this.now() + days * DAY).toISOString(),
      by,
    };
    const others = this.accepted(id).filter(
      (a) => a.package !== one.package || a.hole !== one.hole,
    );
    if (others.length >= MAX_ACCEPTED) throw new ServiceError('input');
    writePrivate(this.acceptedFile(id), JSON.stringify([...others, one]));
    this.log(`Known hole accepted: ${one.hole} in ${one.package}`);
  }

  takeBack(id: string, key: unknown) {
    const all = this.accepted(id);
    const left = all.filter((a) => a.key !== key);
    if (left.length === all.length) throw new ServiceError('notFound');
    writePrivate(this.acceptedFile(id), JSON.stringify(left));
  }

  /** Notes what is there now, and writes into each hole since when it is. */
  note(id: string, report: SecurityReport): SecurityReport {
    const at = report.at;
    const old = readPrivate(this.seenFile(id), this.log, isObject) as Seen | null;
    const seen: Seen = old ?? { first: at, machines: {}, days: [] };
    /** Two containers of Docker with one image can stand for the same machine. */
    const now: Seen['machines'] = {};
    const machines = report.machines.map((m) => {
      // One that could not be checked today keeps what is known of it.
      if (m.unknown) return m;
      const before = seen.machines[machineKey(m)]?.holes ?? {};
      const holes = (now[machineKey(m)] ??= { at, holes: {} }).holes;
      const findings = m.findings.map((f) => ({
        ...f,
        holes: f.holes.map((h) => {
          const key = `${f.package} ${h.id}`;
          const since = (holes[key] = before[key] ?? at);
          return { ...h, since, ...(since === seen.first ? { initial: true as const } : {}) };
        }),
      }));
      return { ...m, findings };
    });
    Object.assign(seen.machines, now);
    for (const [key, m] of Object.entries(seen.machines))
      if (Date.parse(at) - Date.parse(m.at) > FORGET) delete seen.machines[key];

    const day = at.slice(0, 10);
    const open = withoutAccepted({ ...report, machines }, this.accepted(id), at).report;
    seen.days = [...seen.days.filter((d) => d.day !== day), { day, ...dayOf(open) }].slice(
      -KEPT_DAYS,
    );
    writePrivate(this.seenFile(id), JSON.stringify(seen));
    // A month ago, or the oldest there is once it says something.
    const age = (d: Day) => (Date.parse(day) - Date.parse(d.day)) / DAY;
    const before = seen.days.filter((d) => age(d) >= 30).at(-1) ?? seen.days.find((d) => age(d) >= 7); // prettier-ignore
    return { ...report, machines, first: seen.first, ...(before ? { before } : {}) };
  }

  forget(id: string) {
    rmSync(this.seenFile(id), { force: true });
    rmSync(this.acceptedFile(id), { force: true });
  }
}

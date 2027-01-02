// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Deed, JournalEntry, JournalEvent } from '../src/lib/journalEvents.ts';
import { FIRST_USER } from '../src/lib/serviceTypes.ts';
import { writePrivate } from './privateFile.ts';
import type { Who } from './signIns.ts';

/**
 * Who did what, in `journal/2026-12.jsonl`: one line for each entry, so that a crash costs the
 * last one at most. Several of a kind in a row are one entry, which is then written again under
 * its ID; the last line counts. Only what people do is in it, not what StrataProx does at night.
 */

const DAY = 24 * 3600_000;
const KEEP = 366 * DAY;
/** So long after the last one, the same again belongs to it. */
const SAME = 30 * 60_000;
/** An entry that only grows older is written again this often. */
const WRITE = 5 * 60_000;
const MAX_KEYS = 40;
/** So many are sent to the page. */
const MOST = 5000;

/** Comes many times while somebody works; the others each count for themselves. */
const IN_A_ROW = new Set<JournalEvent>(['projectChanged', 'serverRead', 'serverLooked', 'failed', 'scriptAnswered', 'mailTested', 'channelTested']); // prettier-ignore

interface Recent {
  entry: JournalEntry;
  /** When it was last written. */
  written: number;
}

const FILE = /^(\d{4}-\d{2})\.jsonl$/;
const lastOf = (e: JournalEntry) => e.until ?? e.at;

export class Journal {
  private readonly dir: string;
  private readonly now: () => number;
  /** Those that may go on, by what they are about. */
  private readonly recent = new Map<string, Recent>();
  private tidied = '';

  constructor(dataDir: string, now: () => number = Date.now) {
    this.dir = join(dataDir, 'journal');
    this.now = now;
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.tidy();
  }

  private path = (month: string) => join(this.dir, `${month}.jsonl`);
  private months = () => readdirSync(this.dir).flatMap((f) => FILE.exec(f)?.[1] ?? []).sort(); // prettier-ignore

  /** Whole months that are over for more than a year go. */
  private tidy() {
    const month = new Date(this.now()).toISOString().slice(0, 7);
    if (month === this.tidied) return;
    this.tidied = month;
    const first = new Date(this.now() - KEEP).toISOString().slice(0, 7);
    for (const m of this.months()) if (m < first) rmSync(this.path(m), { force: true });
  }

  private write(one: Recent) {
    try {
      // A line of its own also after one that was cut off.
      appendFileSync(this.path(one.entry.at.slice(0, 7)), `\n${JSON.stringify(one.entry)}`, {
        mode: 0o600,
      });
      one.written = this.now();
    } catch (e) {
      // A full disk must not keep anyone from working.
      console.error(`Log not kept: ${(e as Error).message}`);
    }
  }

  /** `user` '' = nobody was signed in. */
  add(user: string, who: Who, deed: Deed, refused = false): void {
    this.tidy();
    const at = new Date(this.now()).toISOString();
    for (const [k, r] of this.recent)
      if (this.now() - Date.parse(lastOf(r.entry)) > SAME) {
        this.settle(r);
        this.recent.delete(k);
      }
    const { event, project, customer, about, detail } = deed;
    // Whoever signs in or out begins anew: one line never covers the time somebody else worked.
    if (event === 'in' || event === 'out')
      for (const [k, r] of this.recent)
        if (r.entry.user === user) {
          this.settle(r);
          this.recent.delete(k);
        }
    const key = JSON.stringify([event, user, who, project, customer, about, detail, refused]);
    const known = this.recent.get(key);
    if (known) {
      const { entry } = known;
      const keys = [...new Set([...(entry.keys ?? []), ...(deed.keys ?? [])])].slice(0, MAX_KEYS);
      const more = keys.length > (entry.keys?.length ?? 0);
      known.entry = {
        ...{ ...entry, ...deed, until: at, count: (entry.count ?? 1) + 1 },
        ...(keys.length > 0 && { keys }),
      };
      if (more || this.now() - known.written > WRITE) this.write(known);
      return;
    }
    const entry: JournalEntry = {
      ...{ id: randomUUID(), at, user, ...who, ...deed },
      ...(deed.keys && { keys: deed.keys.slice(0, MAX_KEYS) }),
      ...(about && { about: about.slice(0, 200) }),
      ...(detail && { detail: detail.slice(0, 200) }),
      ...(refused && { refused: true as const }),
    };
    const one = { entry, written: 0 };
    this.write(one);
    if (refused || IN_A_ROW.has(event)) this.recent.set(key, one);
  }

  /** Its last state is on the disk as well. */
  private settle(one: Recent) {
    if (Date.parse(lastOf(one.entry)) > one.written) this.write(one);
  }

  close(): void {
    for (const r of this.recent.values()) this.settle(r);
    this.recent.clear();
  }

  private readMonth(month: string, path = this.path(month)): Map<string, JournalEntry> {
    const out = new Map<string, JournalEntry>();
    for (const line of readFileSync(path, 'utf8').split('\n')) {
      if (!line) continue;
      try {
        const e = JSON.parse(line) as JournalEntry;
        if (typeof e.id === 'string' && typeof e.at === 'string' && typeof e.event === 'string')
          out.set(e.id, e);
      } catch {
        // Cut off by a crash.
      }
    }
    return out;
  }

  /** Entries of a backup that are missing here, by month. One that is here counts as it is here. */
  private missingIn(dir: string): Map<string, JournalEntry[]> {
    const from = join(dir, 'journal');
    const out = new Map<string, JournalEntry[]>();
    const first = new Date(this.now() - KEEP).toISOString().slice(0, 7);
    for (const f of existsSync(from) ? readdirSync(from) : []) {
      const month = FILE.exec(f)?.[1];
      if (!month || month < first) continue;
      const here = existsSync(this.path(month)) ? this.readMonth(month) : new Map();
      const missing = [...this.readMonth(month, join(from, f)).values()].filter((e) => !here.has(e.id)); // prettier-ignore
      if (missing.length > 0) out.set(month, missing);
    }
    return out;
  }
  countMissing = (dir: string): number =>
    [...this.missingIn(dir).values()].reduce((n, list) => n + list.length, 0);
  /** `first`: what the first account was called then; today's may be somebody else. */
  takeBack(dir: string, first = ''): void {
    const named = (e: JournalEntry) => (e.user === FIRST_USER && first ? { ...e, user: first } : e);
    for (const [month, list] of this.missingIn(dir))
      appendFileSync(this.path(month), list.map((e) => `\n${JSON.stringify(named(e))}`).join(''), {
        mode: 0o600,
      });
  }

  /** Of the last `days`, the newest first. */
  list(days: number): { entries: JournalEntry[]; more: boolean } {
    const since = new Date(this.now() - days * DAY).toISOString();
    const all = new Map<string, JournalEntry>();
    // One that began in the month before can go on into the first day.
    const first = new Date(Date.parse(since) - DAY).toISOString().slice(0, 7);
    for (const m of this.months())
      if (m >= first) for (const [id, e] of this.readMonth(m)) all.set(id, e);
    for (const { entry } of this.recent.values()) all.set(entry.id, entry);
    const entries = [...all.values()]
      .filter((e) => lastOf(e) >= since)
      .sort((a, b) => lastOf(b).localeCompare(lastOf(a)));
    return { entries: entries.slice(0, MOST), more: entries.length > MOST };
  }

  /**
   * A customer has left: who did something and when stays, without what it was about. So nothing
   * of theirs is left here, and nobody can hide what they did by sending a customer away.
   */
  forget(customer: string): void {
    this.close();
    for (const month of this.months()) {
      const entries = [...this.readMonth(month).values()];
      const left = entries.map((e): JournalEntry => {
        if (e.customer === customer) {
          const { id, at, until, count, user, address, browser, event, refused } = e;
          return {
            ...{ id, at, user, address, browser, event, gone: true },
            ...{ ...(until && { until }), ...(count && { count }), ...(refused && { refused }) },
          };
        }
        return e.rights?.some((r) => r.customer === customer)
          ? { ...e, rights: e.rights.filter((r) => r.customer !== customer) }
          : e;
      });
      if (left.some((e, i) => e !== entries[i]))
        writePrivate(this.path(month), left.map((e) => `\n${JSON.stringify(e)}`).join(''));
    }
  }
}

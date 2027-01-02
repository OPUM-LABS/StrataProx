// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { FIRST_USER, type AccessEvent, type SignInRecord } from '../src/lib/serviceTypes.ts';
import { writePrivate } from './privateFile.ts';

/** Where a request comes from, as the page “Settings” shows it. */
export interface Who {
  address: string;
  /** `Firefox, macOS`; '' = unknown. */
  browser: string;
}

/** Name and system of a browser; the rest of what it says about itself is not kept. */
export function browserOf(agent: string): string {
  const first = (list: [RegExp, string][]) => list.find(([r]) => r.test(agent))?.[1];
  return [
    first([
      [/\bEdg(e|A|iOS)?\//, 'Edge'],
      [/\bOPR\//, 'Opera'],
      [/\b(Firefox|FxiOS)\//, 'Firefox'],
      [/\b(Chrome|CriOS)\//, 'Chrome'],
      [/\bSafari\//, 'Safari'],
    ]),
    first([
      [/\biPhone\b/, 'iPhone'],
      [/\biPad\b/, 'iPad'],
      [/\bAndroid\b/, 'Android'],
      [/\bWindows\b/, 'Windows'],
      [/\bMac OS X\b/, 'macOS'],
      [/\bLinux\b/, 'Linux'],
    ]),
  ]
    .filter(Boolean)
    .join(', ');
}

/** `::ffff:192.0.2.7` is an IPv4 address on a socket that takes both. */
export const plainAddress = (address: string) => address.replace(/^::ffff:(?=\d+\.)/, '');

const KEEP = 100;
/** Kept apart, so that many failed attempts do not push out who was signed in. */
const KEEP_FAILED = 50;
const SAME_MS = 3600_000;

/** Who signed in, failed and changed the login, in `sign-ins.json`; never what was typed. */
export class SignIns {
  private readonly path: string;
  private readonly now: () => number;
  private records: SignInRecord[] = [];
  /** Goes into the log of who did what as well (journal.ts). */
  onAdd: (event: AccessEvent, who: Who, user: string, about: string) => void = () => {};

  constructor(dataDir: string, now: () => number = Date.now) {
    this.path = join(dataDir, 'sign-ins.json');
    this.now = now;
    try {
      const file = JSON.parse(readFileSync(this.path, 'utf8')) as { records?: unknown };
      if (Array.isArray(file.records)) this.records = file.records as SignInRecord[];
    } catch {
      // None yet, or not readable: it starts afresh.
    }
  }

  /** The newest first. */
  list(): SignInRecord[] {
    return this.records.toReversed();
  }

  /** `user` = who did it, `about` = whose account it was about. */
  add(event: AccessEvent, { address, browser }: Who, user = '', about = ''): void {
    const at = new Date(this.now()).toISOString();
    this.onAdd(event, { address, browser }, user, about);
    // Attempts in a row are one line with a number.
    const last = this.records.at(-1);
    if (
      event === 'failed' &&
      last?.event === 'failed' &&
      last.address === address &&
      last.browser === browser &&
      this.now() - Date.parse(last.at) < SAME_MS
    )
      this.records[this.records.length - 1] = { ...last, at, count: (last.count ?? 1) + 1 };
    else
      this.records.push({
        ...{ at, event, address, browser },
        ...(user && user !== FIRST_USER && { user }),
        ...(about && { about }),
      });
    const failed = this.records.filter((r) => r.event === 'failed').slice(-KEEP_FAILED);
    const others = this.records.filter((r) => r.event !== 'failed').slice(-KEEP);
    const kept = new Set([...failed, ...others]);
    this.records = this.records.filter((r) => kept.has(r));
    try {
      writePrivate(this.path, `${JSON.stringify({ version: 1, records: this.records })}\n`);
    } catch (e) {
      // A full disk must not keep anyone from signing in.
      console.error(`Sign-ins not kept: ${(e as Error).message}`);
    }
  }
}

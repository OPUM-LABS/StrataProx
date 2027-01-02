// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { join } from 'node:path';
import {
  publishedIn,
  standingOf,
  type PublishedVersion,
  type VersionState,
} from '../src/lib/versionTypes.ts';
import { writePrivate } from './privateFile.ts';
import { readFileSync } from 'node:fs';
import { createGunzip } from 'node:zlib';
import { download, type Fetch } from './securityLists.ts';
import type { ServiceSettings } from './settings.ts';

/**
 * Whether there is a newer StrataProx. Only when somebody asks for it, or once a day after an
 * administrator has switched it on: then one public list comes from the page of the project, where
 * its tested packages are too. The request is the same for everyone and says nothing about this
 * StrataProx; what is newer is worked out here.
 */

export const VERSIONS_URL = 'https://opum-labs.github.io/StrataProx/versions.json';
const DAY = 24 * 3600_000;
/** After a failure it is tried again sooner. */
const AGAIN = 3 * 3600_000;
const MAX_BYTES = 1024 * 1024;
const LONGEST = 60_000;

interface Kept {
  checkedAt: string;
  versions: PublishedVersion[];
}

export class Updates {
  private readonly file: string;
  private readonly log: (line: string) => void;
  private readonly settings: ServiceSettings;
  private readonly build: string;
  private readonly docker: boolean;
  private readonly fetch: Fetch;
  private readonly now: () => number;
  private kept: Kept | null = null;
  private error = '';
  private tried = 0;
  private looking: Promise<void> | null = null;

  constructor(
    dataDir: string,
    log: (line: string) => void,
    settings: ServiceSettings,
    {
      build = '',
      docker = false,
      fetch = download,
      now = Date.now,
    }: { build?: string; docker?: boolean; fetch?: Fetch; now?: () => number } = {},
  ) {
    this.file = join(dataDir, 'versions.json');
    this.log = log;
    this.settings = settings;
    this.build = build;
    this.docker = docker;
    this.fetch = fetch;
    this.now = now;
    try {
      const text = readFileSync(this.file, 'utf8');
      const versions = publishedIn(text);
      const { checkedAt } = JSON.parse(text) as Partial<Kept>;
      if (versions && typeof checkedAt === 'string' && !Number.isNaN(Date.parse(checkedAt)))
        this.kept = { checkedAt, versions };
    } catch {
      // Never looked, or not readable: the next look makes it anew.
    }
  }

  state(): VersionState {
    return {
      ...{ build: this.build, docker: this.docker, on: this.settings.looksForNewer },
      ...standingOf(this.build, this.kept?.versions ?? null),
      ...{ checkedAt: this.kept?.checkedAt ?? '', error: this.error },
    };
  }

  /** For the bell: only what surely is newer, and only where somebody wants to know. */
  notice(): PublishedVersion | null {
    const { on, standing, newer } = this.state();
    return on && standing === 'older' ? newer[0]! : null;
  }

  switch(on: boolean) {
    this.settings.setLook(on);
    this.log(`Look for a newer StrataProx once a day: ${on ? 'on' : 'off'}`);
  }

  /** Every now and then: looks when a day is over. */
  async tick(): Promise<void> {
    if (!this.settings.looksForNewer) return;
    const last = Date.parse(this.kept?.checkedAt ?? '') || 0;
    if (this.now() - last < DAY || this.now() - this.tried < AGAIN) return;
    await this.look();
  }

  /** Two that ask at once wait for the same answer. */
  look(): Promise<void> {
    this.looking ??= this.get().finally(() => (this.looking = null));
    return this.looking;
  }

  private async get() {
    this.tried = this.now();
    try {
      const versions = publishedIn(await this.text());
      if (!versions) throw new Error('not a list of versions');
      this.kept = { checkedAt: new Date(this.now()).toISOString(), versions };
      this.error = '';
      writePrivate(this.file, JSON.stringify(this.kept));
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
      this.log(`Look for a newer StrataProx: ${this.error}`);
    }
  }

  private async text(): Promise<string> {
    const { body, gzip } = await this.fetch(VERSIONS_URL);
    const timer = setTimeout(() => body.destroy(new Error('took too long')), LONGEST);
    try {
      const unzip = gzip ? createGunzip() : null;
      if (unzip) body.on('error', (e: Error) => unzip.destroy(e)).pipe(unzip);
      const plain = unzip ?? body;
      const parts: Buffer[] = [];
      let size = 0;
      for await (const part of plain as AsyncIterable<Buffer>) {
        size += part.length;
        if (size > MAX_BYTES) throw new Error('too large');
        parts.push(part);
      }
      return Buffer.concat(parts).toString('utf8');
    } finally {
      clearTimeout(timer);
      body.destroy();
    }
  }
}

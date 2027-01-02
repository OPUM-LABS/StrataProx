// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writePrivate } from './privateFile.ts';

/** What StrataProx keeps about itself, in `settings.json`: its time zone and the first steps. */

interface Kept {
  version: 1;
  /** Missing = that of the container. */
  zone?: string;
  /** Someone says that the data folder is backed up; nothing here can tell. */
  backup?: boolean;
  /** The list of the first steps is not wanted any more. */
  stepsHidden?: boolean;
  /** It may look for a newer version once a day (updates.ts). */
  look?: boolean;
}

export const currentZone = (): string => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** A name like `Europe/Zurich` that this system knows. */
export function isZone(zone: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(zone)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

export class ServiceSettings {
  private readonly path: string;
  private readonly apply: (zone: string) => void;
  private kept: Kept = { version: 1 };

  constructor(
    dataDir: string,
    /** From then on every date of this process is in that zone: the nightly read, tasks, mails. */
    apply = (zone: string) => {
      process.env.TZ = zone;
    },
  ) {
    this.path = join(dataDir, 'settings.json');
    this.apply = apply;
    try {
      const { zone, backup, stepsHidden, look } = JSON.parse(
        readFileSync(this.path, 'utf8'),
      ) as Kept;
      if (typeof zone === 'string' && isZone(zone)) this.kept.zone = zone;
      if (backup === true) this.kept.backup = true;
      if (stepsHidden === true) this.kept.stepsHidden = true;
      if (look === true) this.kept.look = true;
    } catch {
      // None yet, or not readable: as at the start.
    }
    if (this.kept.zone) apply(this.kept.zone);
  }

  get steps() {
    return { backup: this.kept.backup === true, hidden: this.kept.stepsHidden === true };
  }

  get looksForNewer() {
    return this.kept.look === true;
  }

  setLook(look: boolean) {
    this.save({ look });
  }

  private save(change: Partial<Kept>) {
    this.kept = { ...this.kept, ...change };
    writePrivate(this.path, `${JSON.stringify(this.kept)}\n`);
  }

  setZone(zone: string): boolean {
    if (!isZone(zone)) return false;
    this.save({ zone });
    this.apply(zone);
    return true;
  }

  setSteps({ backup, hidden }: { backup?: boolean; hidden?: boolean }) {
    this.save({
      ...(backup === undefined ? {} : { backup }),
      ...(hidden === undefined ? {} : { stepsHidden: hidden }),
    });
  }
}

/** The address of Docker's own network that a container sees instead of who really asks. */
export function gatewayOf(routes: string): string | null {
  for (const line of routes.split('\n').slice(1)) {
    const [, destination, gateway] = line.trim().split(/\s+/);
    if (destination === '00000000' && /^[0-9A-F]{8}$/i.test(gateway ?? ''))
      return (gateway!.match(/../g) ?? [])
        .toReversed()
        .map((b) => parseInt(b, 16))
        .join('.');
  }
  return null;
}

/** null = not in Docker. */
export function dockerGateway(): string | null {
  if (!existsSync('/.dockerenv')) return null;
  try {
    return gatewayOf(readFileSync('/proc/net/route', 'utf8')) ?? '';
  } catch {
    return '';
  }
}

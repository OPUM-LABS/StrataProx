// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { splitAddress, type GuestScan } from '../src/lib/serviceTypes.ts';
import { writePrivate } from './privateFile.ts';
import { ServiceError, type Servers } from './servers.ts';
import { fingerprintOf, scanHostKey } from './ssh.ts';

/** The host keys somebody compared once, of servers StrataProx signs in to with a password. */
export class KnownHosts {
  private readonly dir: string;
  private readonly servers: Pick<Servers, 'hostKeyOf'> | undefined;
  /** By address and port. */
  private readonly known: Map<string, string>;

  /** `servers`: those that are read, whose host keys are confirmed already. */
  constructor(dir: string, servers?: Pick<Servers, 'hostKeyOf'>) {
    this.dir = dir;
    this.servers = servers;
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    let known: Record<string, string> = {};
    try {
      known = JSON.parse(readFileSync(this.file, 'utf8')) as Record<string, string>;
    } catch {
      // None confirmed yet.
    }
    this.known = new Map(Object.entries(known));
  }

  private get file() {
    return join(this.dir, 'hosts.json');
  }

  async scan(address: string): Promise<GuestScan> {
    const at = splitAddress(address);
    if (!at) throw new ServiceError('address');
    const hostKey = await scanHostKey(at.host, at.port);
    if (!hostKey) throw new ServiceError('noAnswer');
    const before = [
      this.known.get(`${at.host}:${at.port}`),
      this.servers?.hostKeyOf(address),
    ].filter((k) => k !== undefined);
    const known = before.includes(hostKey);
    return {
      hostKey,
      fingerprint: fingerprintOf(hostKey),
      known,
      changed: !known && before.length > 0,
    };
  }

  /** Someone compared this key, or it is known, and the server has it. */
  confirm(name: string, hostKey: string) {
    if (this.known.get(name) === hostKey) return;
    this.known.set(name, hostKey);
    writePrivate(this.file, `${JSON.stringify(Object.fromEntries(this.known), null, 1)}\n`);
  }
}

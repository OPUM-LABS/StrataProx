// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { newGuest } from '../src/engine/guestList.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { api } from '../service/api.ts';
import { GuestCreator } from '../service/guests.ts';
import { guestSandbox } from './guestSandbox.ts';
import { cleanConfig, SCRIPT_TEST } from './helpers.ts';
import { asked } from './asked.ts';

const HOST_KEY = `ssh-ed25519 ${'A'.repeat(68)}`;
const OTHER_KEY = `ssh-ed25519 ${'B'.repeat(68)}`;
const PROJECT = '00000000-0000-4000-8000-000000000000';

describe('creating a guest from the app', SCRIPT_TEST, () => {
  const box = guestSandbox();
  const data = mkdtempSync('/tmp/spx-guests-');
  const path = process.env.PATH;
  let clock = Date.now();
  let shownKey = HOST_KEY;
  const logs: string[] = [];
  const creator = () => new GuestCreator(data, (l) => logs.push(l), { now: () => clock });
  let guests = creator();
  const config = cleanConfig();
  const project = (name = 'web') =>
    serializeProject({
      ...createDefaultProject(),
      config,
      guests: [{ ...newGuest('container', []), name }],
    });
  const given = {
    project: project(),
    guest: 200,
    server: 1,
    address: '192.0.2.1',
    hostKey: HOST_KEY,
    password: 'right one',
    locale: 'en' as const,
    apply: false,
  };

  beforeAll(() => {
    const bin = join(data, 'bin');
    mkdirSync(bin);
    const tool = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    // The collector comes with options; it is not what this is about.
    tool(
      'ssh',
      `[ "$("$SSH_ASKPASS")" = 'right one' ] || { echo 'root@pve1: Permission denied (publickey,password).' >&2; exit 255; }
[ ! -e '${data}/gone' ] || { echo 'ssh: connect to host: Connection refused' >&2; exit 255; }
for a; do last=$a; done
case "$last" in *--stdout*) printf '%s' "$last" > '${data}/read'; cat > /dev/null; echo '{"strataprox":"collector"}'; exit ;; esac
export PATH='${box.bin}':$PATH STRATAPROX_ROOT='${box.root}'
exec bash -c "$last"`,
    );
    tool('ssh-keyscan', `echo "192.0.2.1 $(cat '${data}/key')"`);
    writeFileSync(join(data, 'key'), shownKey);
    process.env.PATH = `${bin}:${path}`;
  });
  afterAll(() => {
    process.env.PATH = path;
    box.remove();
    rmSync(data, { recursive: true, force: true });
  });
  const code = (work: () => unknown) => {
    try {
      work();
    } catch (e) {
      return (e as { code?: string }).code;
    }
    return 'none';
  };

  it('needs a preview of exactly this before it creates anything', async () => {
    expect(code(() => guests.run(PROJECT, { ...given, apply: true }))).toBe('dryFirst');
    await guests.run(PROJECT, given);
    expect(guests.state(PROJECT)).toMatchObject({ phase: 'preview', result: 'ok', host: 'pve1' });
    expect(guests.state(PROJECT)!.output).toContain('pct create 200');
    expect(box.log()).toEqual([]);
    const now = { ...given, apply: true };
    for (const other of [
      { project: project('other') },
      { server: 2 },
      { address: '192.0.2.2' },
      { hostKey: OTHER_KEY },
    ])
      expect(code(() => guests.run(PROJECT, { ...now, ...other }))).toBe('dryFirst');
    clock += 31 * 60_000;
    expect(code(() => guests.run(PROJECT, now))).toBe('dryFirst');
    expect(box.log()).toEqual([]);
  });

  it('takes only a guest that is ready, and what it can check', () => {
    const run = (patch: object) => code(() => guests.run(PROJECT, { ...given, ...patch }));
    expect(run({ guest: 999 })).toBe('input');
    expect(run({ server: 99 })).toBe('input');
    expect(run({ password: '' })).toBe('input');
    expect(run({ hostKey: 'ssh-rsa x' })).toBe('input');
    expect(run({ address: '-oProxyCommand=x' })).toBe('address');
    const draft = serializeProject({
      ...createDefaultProject(),
      config,
      guests: [{ ...newGuest('container', []), draft: true }],
    });
    expect(run({ project: draft })).toBe('input');
  });

  it('tells a wrong password from a server that does not answer', async () => {
    await guests.run(PROJECT, { ...given, password: 'wrong' });
    expect(guests.state(PROJECT)!.result).toBe('password');
    // The fingerprint was right: it is not asked for again after a typing error.
    expect((await guests.scan('192.0.2.1')).known).toBe(true);
    writeFileSync(join(data, 'gone'), '');
    await guests.run(PROJECT, given);
    expect(guests.state(PROJECT)!.result).toBe('noAnswer');
    rmSync(join(data, 'gone'));
  });

  it('creates what was shown, reads the servers, and keeps the password nowhere', async () => {
    await guests.run(PROJECT, given);
    const work = guests.run(PROJECT, { ...given, apply: true });
    expect(code(() => guests.run(PROJECT, given))).toBe('busy');
    await work;
    expect(guests.state(PROJECT)).toMatchObject({ phase: 'read', result: 'ok', read: true });
    expect(box.conf(200, 'lxc')).toContain('web');
    expect(guests.read(PROJECT)).toContain('collector');
    expect(readFileSync(join(data, 'read'), 'utf8')).toMatch(
      /--cluster --stdout --peers [0-9.:,]+/,
    );
    const kept = readdirSync(join(data, 'guests')).map((f) =>
      readFileSync(join(data, 'guests', f), 'utf8'),
    );
    expect([...kept, ...logs, JSON.stringify(guests.state(PROJECT))].join()).not.toContain(
      'right one',
    );
    // The same preview does not count a second time.
    expect(code(() => guests.run(PROJECT, { ...given, apply: true }))).toBe('dryFirst');
    guests.forget(PROJECT);
    expect(guests.state(PROJECT)).toBeNull();
  });

  it('remembers a confirmed host key, and warns about another one', async () => {
    guests = creator();
    expect(await guests.scan('192.0.2.1')).toMatchObject({ known: true, changed: false });
    shownKey = OTHER_KEY;
    writeFileSync(join(data, 'key'), shownKey);
    expect(await guests.scan('192.0.2.1')).toMatchObject({ known: false, changed: true });
    expect(await guests.scan('192.0.2.9')).toMatchObject({ known: false, changed: false });
  });

  it('is not there in a container that may only read', async () => {
    const parts = asked({});
    const at = `/api/guests/${PROJECT}`;
    const q = new URLSearchParams();
    expect(await api(parts, at, q, null)).toBeNull();
    expect(await api(parts, `${at}/run`, q, '{}')).toBeNull();
    expect((await api({ ...parts, guests }, at, q, null))!.status).toBe(200);
    expect((await api({ ...parts, guests }, `${at}/run`, q, '{}'))!.status).toBe(400);
  });
});

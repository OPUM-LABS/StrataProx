// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runWithPassword } from '../service/ssh.ts';

/**
 * A stand-in for ssh: it takes the password the way ssh does without a terminal, through
 * SSH_ASKPASS, then runs the command here instead of on a server.
 */
describe('running the block with the root password', () => {
  const dir = mkdtempSync('/tmp/spx-pw-');
  const bin = join(dir, 'bin');
  const data = join(dir, 'data');
  const path = process.env.PATH;
  const target = {
    id: 'pve1',
    host: '192.0.2.1',
    port: 22,
    hostKey: 'ssh-ed25519 AAAA',
    user: 'root',
  };
  const run = (password: string, script: string) =>
    runWithPassword(data, target, password, script, AbortSignal.timeout(20_000));

  beforeAll(() => {
    for (const d of [bin, data]) rmSync(d, { recursive: true, force: true });
    mkdirSync(bin);
    mkdirSync(data);
    writeFileSync(
      join(bin, 'ssh'),
      `#!/bin/bash
printf '%s\\n' "$@" > '${dir}/args'
env > '${dir}/env'
for a; do case "$a" in UserKnownHostsFile=*) cp "\${a#*=}" '${dir}/known' 2>/dev/null || cp "$(eval echo "\${a#*=}")" '${dir}/known' ;; esac; done
[ "$("$SSH_ASKPASS")" = 'right one' ] || { echo 'root@pve1: Permission denied (publickey,password).' >&2; exit 255; }
for a; do last=$a; done
exec bash -c "$last"
`,
    );
    chmodSync(join(bin, 'ssh'), 0o755);
    process.env.PATH = `${bin}:${path}`;
  });
  afterAll(() => {
    process.env.PATH = path;
    rmSync(dir, { recursive: true, force: true });
  });

  it('signs in with the password and runs the script it sends', async () => {
    const r = await run('right one', 'echo hello\necho "on stderr" >&2\n');
    expect(r).toMatchObject({ code: 0, failure: null });
    expect(r.output).toContain('hello');
    expect(r.output).toContain('on stderr');
    // Only the confirmed host key, and no key of its own.
    const args = readFileSync(join(dir, 'args'), 'utf8').split('\n');
    expect(args).toEqual(
      expect.arrayContaining([
        'StrictHostKeyChecking=yes',
        'PubkeyAuthentication=no',
        'IdentityAgent=none',
        'root',
        '192.0.2.1',
      ]),
    );
    expect(readFileSync(join(dir, 'known'), 'utf8')).toBe('pve1 ssh-ed25519 AAAA\n');
  });

  it('keeps the password out of the command line, the files and the environment of others', async () => {
    await run('right one', 'true\n');
    expect(readFileSync(join(dir, 'args'), 'utf8')).not.toContain('right one');
    for (const f of readdirSync(data))
      expect(readFileSync(join(data, f), 'utf8')).not.toContain('right one');
    // The file of known hosts is for this one connection.
    expect(readdirSync(data).filter((f) => f.startsWith('known-'))).toEqual([]);
    expect(process.env.STRATAPROX_SSH_PASSWORD).toBeUndefined();
    const env = readFileSync(join(dir, 'env'), 'utf8');
    expect(env).toMatch(/^SSH_ASKPASS_REQUIRE=force$/m);
    expect(env).not.toMatch(/^(HOME|PATH)=.*right one/m);
  });

  it('gives the script its options, and all it printed on stdout apart from its errors', async () => {
    const r = await runWithPassword(
      data,
      target,
      'right one',
      'echo "options: $*"\necho reading >&2\nprintf "%0.s{}" $(seq 1 30000)\n',
      AbortSignal.timeout(20_000),
      '--cluster --stdout',
    );
    expect(r.code).toBe(0);
    expect(r.stdout.startsWith('options: --cluster --stdout\n')).toBe(true);
    expect(r.stdout).not.toContain('reading');
    // More than the end kept of the output for errors.
    expect(r.stdout.length).toBeGreaterThan(60_000);
  });

  it('tells a wrong password apart from a script that fails', async () => {
    expect(await run('wrong', 'true\n')).toMatchObject({ code: 255, failure: { kind: 'denied' } });
    const failed = await run('right one', 'echo "The deploy key was NOT installed." >&2\nexit 4\n');
    expect(failed).toMatchObject({ code: 4, failure: { kind: 'failed' } });
    expect(failed.output).toContain('NOT installed');
    expect(existsSync(join(data, 'askpass'))).toBe(true);
  });
});

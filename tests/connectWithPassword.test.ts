// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { mayAsk } from '../service/roles.ts';
import { Servers } from '../service/servers.ts';
import { SSHD, SshServer, sshPort } from './sshServer.ts';
import { asked } from './asked.ts';

const PORT = sshPort(16_000);
const KEYS = 'root/.ssh/authorized_keys';
const DIR = 'usr/local/lib/strataprox';
const OTHER = 'ssh-ed25519 AAAAC3NzaOther someone@else\n';
const RIGHT = 'the right password';

/**
 * Staying connected: the block goes to the server with the root password, once, and from then on
 * StrataProx reads with its key. The key part runs against a real SSH server; a test user cannot
 * sign in with a password there, so for that alone a stand-in for ssh checks the password as ssh
 * asks for it and runs the script here.
 */
describe.skipIf(!SSHD)('connecting with the root password', { timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'strataprox-connect-'));
  const ssh = new SshServer(join(dir, 'server'), PORT);
  const data = join(dir, 'data');
  const address = `127.0.0.1:${PORT}`;
  const log: string[] = [];
  const path = process.env.PATH;
  const servers = new Servers(data, (l) => log.push(l), { user: userInfo().username });
  const entry = () => servers.state().servers[0]!;
  const hostKey = async () => (await servers.scan(address)).hostKey;
  let id = '';

  beforeAll(async () => {
    mkdirSync(join(ssh.root, 'root/.ssh'), { recursive: true });
    writeFileSync(join(ssh.root, KEYS), OTHER);
    const tools = join(dir, 'tools');
    ssh.stub(tools, 'flock', 'exit 0');
    ssh.stub(tools, 'hostname', 'echo lab1');
    if (spawnSync('sha256sum', ['--version']).error) ssh.stub(tools, 'sha256sum', 'shasum -a 256');
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${tools}:${path}` });
    const real = execFileSync('sh', ['-c', 'command -v ssh']).toString().trim();
    // The key points to the copy, as this server cannot have the script at its real path.
    ssh.stub(
      join(dir, 'bin'),
      'ssh',
      `[ -n "\${STRATAPROX_SSH_PASSWORD+x}" ] || exec ${real} "$@"
[ -e '${dir}/offline' ] && { echo 'ssh: connect to host: Connection refused' >&2; exit 255; }
[ "$("$SSH_ASKPASS")" = '${RIGHT}' ] || { echo 'root@lab1: Permission denied (publickey,password).' >&2; exit 255; }
[ -e '${dir}/broken' ] && { cat >/dev/null; echo 'No space left on device' >&2; exit 1; }
for a; do last=$a; done
sed -i.bak 's|command="${ssh.root}/${DIR}|command="/${DIR}|' '${ssh.root}/${KEYS}'
STRATAPROX_ROOT='${ssh.root}' PATH='${tools}':"$PATH" bash -c "$last"; code=$?
sed -i.bak 's|command="/${DIR}|command="${ssh.root}/${DIR}|' '${ssh.root}/${KEYS}'
exit $code`,
    );
    process.env.PATH = `${join(dir, 'bin')}:${path}`;
  });
  afterAll(async () => {
    process.env.PATH = path;
    servers.stop();
    await ssh.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('leaves nothing behind with a wrong password, and connects nothing', async () => {
    await expect(servers.connect(address, await hostKey(), 'wrong')).rejects.toThrow('password');
    await expect(servers.connect(address, await hostKey(), '')).rejects.toThrow('input');
    await expect(servers.connect(address, 'no key', RIGHT)).rejects.toThrow('input');
    expect(servers.state().servers).toEqual([]);
    expect(ssh.file(KEYS)).toBe(OTHER);
  });

  it('runs the block once, then reads with the key alone', async () => {
    const r = await servers.connect(address, await hostKey(), RIGHT);
    if (!('id' in r)) throw new Error(r.output);
    id = r.id;
    expect(ssh.file(KEYS)).toContain(OTHER);
    expect(ssh.file(KEYS)).toMatch(
      /restrict,command="[^"]*read\.sh" ssh-ed25519 \S+ strataprox-read/,
    );
    await servers.read(id, []);
    expect(entry()).toMatchObject({ error: null, outdated: false, last: { servers: 1 } });
    // Neither in a file nor in the log.
    const files = readdirSync(data, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()); // prettier-ignore
    for (const f of files)
      expect(readFileSync(join(f.parentPath, f.name), 'utf8'), f.name).not.toContain(RIGHT);
    expect(log.join('\n')).not.toContain(RIGHT);
  });

  it('repairs a server that lost the key, and keeps its days', async () => {
    writeFileSync(join(ssh.root, KEYS), OTHER);
    await servers.read(id, []);
    expect(entry().error?.kind).toBe('denied');
    const days = servers.days(id);
    expect(await servers.reconnect(id, RIGHT)).toEqual({ id });
    expect(entry().error).toBeNull();
    await servers.read(id, []);
    expect(entry().error).toBeNull();
    expect(servers.days(id)).toHaveLength(days.length);
  });

  it('takes a server that was installed again under its address, once its new key is confirmed', async () => {
    await ssh.stop();
    ssh.newHostKey();
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${join(dir, 'tools')}:${path}` });
    await servers.read(id, []);
    expect(entry().error?.kind).toBe('hostKey');
    expect(await servers.connect(address, await hostKey(), RIGHT)).toEqual({ id });
    expect(servers.state().servers).toHaveLength(1);
    expect(entry().fingerprint).toBe(ssh.fingerprint);
    await servers.read(id, []);
    expect(entry().error).toBeNull();
  });

  it('says what went wrong on the server', async () => {
    writeFileSync(join(dir, 'broken'), '');
    expect(await servers.reconnect(id, RIGHT)).toEqual({
      output: expect.stringContaining('No space left') as string,
    });
    rmSync(join(dir, 'broken'));
    writeFileSync(join(dir, 'offline'), '');
    await expect(servers.reconnect(id, RIGHT)).rejects.toThrow('noAnswer');
    rmSync(join(dir, 'offline'));
  });

  it('answers the page, for administrators only', async () => {
    const ask = async (at: string, body: object) =>
      api(asked({ servers }), at, new URLSearchParams(), JSON.stringify(body)); // prettier-ignore
    expect((await ask(`/api/servers/${id}/connect`, { password: 'wrong' }))!.status).toBe(403);
    const again = await ask('/api/servers/connect', { address, hostKey: await hostKey(), password: RIGHT }); // prettier-ignore
    expect(JSON.parse(String(again!.body))).toEqual({ id });
    for (const at of ['connect', `${id}/connect`, `${id}/disconnect`])
      expect(mayAsk('member', false, `/api/servers/${at}`)).toBe(false);
  });

  it('takes key and collector off the server before it forgets it', async () => {
    await expect(servers.disconnect(id, 'wrong')).rejects.toThrow('password');
    expect(servers.state().servers).toHaveLength(1);
    expect(await servers.disconnect(id, RIGHT)).toEqual({ ok: true });
    expect(ssh.file(KEYS)).toBe(OTHER);
    expect(existsSync(join(ssh.root, DIR))).toBe(false);
    expect(servers.state().servers).toEqual([]);
  });
});

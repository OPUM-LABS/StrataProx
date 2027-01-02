// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Servers } from '../service/servers.ts';
import { readerScript } from '../src/engine/readerScript.ts';
import { Activity } from '../service/activity.ts';
import { judgeLook } from '../src/engine/lookNow.ts';
import { SSHD, SshServer, sshPort } from './sshServer.ts';

const PORT = sshPort(22_000);
const KEYS = 'root/.ssh/authorized_keys';
const DIR = 'usr/local/lib/strataprox';
const OTHER = 'ssh-ed25519 AAAAC3NzaOther someone@else';

/** The reader script and the service's side against a real SSH server on this computer. */
describe.skipIf(!SSHD)('reading servers over SSH', { timeout: 60_000 }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'strataprox-ssh-'));
  const ssh = new SshServer(join(dir, 'server'), PORT);
  const data = join(dir, 'data');
  const address = `127.0.0.1:${PORT}`;
  const log: string[] = [];
  const servers = new Servers(data, (l) => log.push(l), { user: userInfo().username });
  const script = join(dir, 'block.sh');
  const env = { ...process.env, STRATAPROX_ROOT: ssh.root };
  const setUp = () => execFileSync('bash', [script], { env }).toString();
  /** The test server cannot have the script at its real path, so the key points to the copy. */
  const usePaths = () =>
    writeFileSync(
      join(ssh.root, KEYS),
      ssh.file(KEYS).replaceAll(`command="/${DIR}`, `command="${ssh.root}/${DIR}`),
    );
  let id = '';
  const entry = () => servers.state().servers[0]!;

  beforeAll(async () => {
    mkdirSync(join(ssh.root, 'root/.ssh'), { recursive: true });
    // Without a line end, as some tools leave it.
    writeFileSync(join(ssh.root, KEYS), OTHER);
    writeFileSync(script, readerScript(servers.state().key));
    const bin = join(dir, 'bin');
    ssh.stub(bin, 'flock', 'exit 0');
    ssh.stub(bin, 'hostname', 'echo lab1');
    if (spawnSync('sha256sum', ['--version']).error) ssh.stub(bin, 'sha256sum', 'shasum -a 256');
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
  });
  afterAll(async () => {
    servers.stop();
    await ssh.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('adds one restricted key, keeps the others and can run twice', () => {
    expect(setUp()).toContain(ssh.fingerprint);
    const keys = ssh.file(KEYS);
    expect(keys).toBe(
      `${OTHER}\nrestrict,command="/${DIR}/read.sh" ${servers.state().key} strataprox-read\n`,
    );
    setUp();
    expect(ssh.file(KEYS)).toBe(keys);
  });

  it('replaces the key of a service that was installed again', () => {
    const before = ssh.file(KEYS);
    writeFileSync(
      join(ssh.root, KEYS),
      before.replace(/ssh-ed25519 \S+ strata/, 'ssh-ed25519 AAAA strata'),
    );
    setUp();
    expect(ssh.file(KEYS)).toBe(before);
    usePaths();
  });

  it('shows the same fingerprint as the server and connects only once', async () => {
    const found = await servers.scan(address);
    expect(found.fingerprint).toBe(ssh.fingerprint);
    id = servers.add(address, found.hostKey);
    expect(() => servers.add(address, found.hostKey)).toThrow('known');
  });

  it('reads the server with the collector', async () => {
    const done = servers.read(id, ['127.0.0.1', '127.0.0.1:9000']);
    expect(entry().reading).toBe(true);
    expect(() => servers.read(id, [])).toThrow('busy');
    await done;
    expect(entry()).toMatchObject({
      reading: false,
      error: null,
      outdated: false,
      script: 'current',
      last: { name: 'lab1', servers: 1, failed: 0 },
    });
    const file = JSON.parse(servers.newest(id).toString()) as { checks: { peers: unknown } };
    expect(Array.isArray(file.checks.peers)).toBe(true);
  });

  it('reads every server at night and keeps one read a day', async () => {
    let clock = new Date(2027, 5, 1, 2, 0).getTime();
    const taken: string[] = [];
    const night = new Servers(data, () => {}, {
      user: userInfo().username,
      now: () => clock,
      onRead: (server) => taken.push(server),
    });
    expect(night.state().schedule).toEqual({ at: '02:30', keepDays: 90 });
    expect(night.tick()).toBeNull();
    clock += 31 * 60_000;
    const run = night.tick();
    expect(run).not.toBeNull();
    expect(night.tick()).toBeNull();
    await run;
    expect(taken).toEqual([id]);
    // The same night again does nothing; the next one reads again.
    expect(night.tick()).toBeNull();
    clock += 24 * 3600_000;
    await night.tick();
    expect(night.days(id).map((d) => d.day)).toEqual(['2027-06-01', '2027-06-02']);
    expect(night.days(id)[1]!.at).toBe(new Date(clock).toISOString());
    expect(JSON.parse(night.dayRead(id, '2027-06-01').toString())).toMatchObject({
      strataprox: 'collector',
    });
    expect(() => night.dayRead(id, '2027-05-31')).toThrow('notFound');
    expect(() => night.dayRead(id, '../x')).toThrow('input');

    // Fewer days kept: the older ones go.
    expect(() => night.schedule({ at: '25:00', keepDays: 30 })).toThrow('input');
    expect(() => night.schedule({ at: '03:00', keepDays: 3 })).toThrow('input');
    clock += 6 * 24 * 3600_000;
    night.schedule({ at: '03:15', keepDays: 7 });
    expect(night.days(id).map((d) => d.day)).toEqual(['2027-06-02']);
    expect(() => night.dayRead(id, '2027-06-01')).toThrow('notFound');
    // Kept, and the night already read stays read.
    const again = new Servers(data, () => {}, { now: () => clock });
    expect(again.state().schedule).toEqual({ at: '03:15', keepDays: 7 });
  });

  it('gives the key nothing but the collector', () => {
    const tryKey = (args: string[], command: string[]) =>
      spawnSync(
        'ssh',
        [
          ...['-F', '/dev/null', '-i', join(data, 'read_key'), '-p', String(PORT)],
          ...['-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes', '-o', 'IdentityAgent=none'],
          ...['-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null'],
          ...['-o', 'ExitOnForwardFailure=yes', '-o', 'ConnectTimeout=5', ...args],
          ...['-l', userInfo().username, '127.0.0.1', ...command],
        ],
        { encoding: 'utf8', timeout: 10_000 },
      );
    for (const command of [
      ['id'],
      [],
      ['read; id'],
      ['read --peers 1.1.1.1;id'],
      ['read --peers $(id)'],
      ['read --peers 1.1.1.1 --out /tmp/x'],
      ['read\nid'],
      ['bash -c id'],
      ['look; id'],
      ['look all'],
    ]) {
      const r = tryKey([], command);
      expect([command, r.status, r.stdout]).toEqual([command, 2, '']);
      expect(r.stderr).toContain('This key can only read.');
    }
    const forward = tryKey(['-N', '-R', '0:127.0.0.1:1'], []);
    expect(forward.status).toBe(255);
    const copy = spawnSync('sftp', [
      ...['-F', '/dev/null', '-i', join(data, 'read_key'), '-P', String(PORT), '-b', '/dev/null'],
      ...['-o', 'IdentitiesOnly=yes', '-o', 'IdentityAgent=none'],
      ...['-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null'],
      `${userInfo().username}@127.0.0.1`,
    ]);
    expect(copy.status).not.toBe(0);
  });

  it('looks how the servers are just now, with the same key', async () => {
    const r = await servers.look(id);
    expect('text' in r && judgeLook(r.text, 'en')?.lines.map((l) => l.text)).toContain(
      'The server answers.',
    );
    // Nothing of it is kept.
    expect(entry().error).toBeNull();
    // An older script there knows only how to read.
    const path = join(ssh.root, DIR, 'read.sh');
    const current = ssh.file(`${DIR}/read.sh`);
    writeFileSync(path, current.replace('"$asked" = look', '"$asked" = never'));
    expect(await servers.look(id)).toEqual({ failed: 'outdated', detail: '' });
    writeFileSync(path, current);
  });

  it('says when there is an update for what starts it, and reads all the same', async () => {
    const path = join(ssh.root, DIR, 'read.sh');
    const current = ssh.file(`${DIR}/read.sh`);
    // As it was before it told which one it is.
    const older = current.replace(/^echo "strataprox-starter .*\n/m, '');
    expect(older).not.toBe(current);
    for (const text of [older, `${current}# another\n`]) {
      writeFileSync(path, text);
      await servers.read(id, []);
      expect(entry()).toMatchObject({ script: 'update', outdated: false, error: null });
    }
    writeFileSync(path, current);
    await servers.read(id, []);
    expect(entry().script).toBe('current');
  });

  it('says when the collector on the server is another one', async () => {
    const path = join(ssh.root, DIR, 'collect.sh');
    const current = ssh.file(`${DIR}/collect.sh`);
    writeFileSync(path, `${current}# old\n`);
    await servers.read(id, []);
    expect(entry()).toMatchObject({ outdated: true, script: 'outdated' });
    writeFileSync(path, 'echo nothing useful');
    await servers.read(id, []);
    expect(entry().error?.kind).toBe('data');
    writeFileSync(path, 'echo no such thing >&2; exit 1');
    const activity = new Activity();
    servers.activity = activity;
    const read = servers.read(id, []);
    expect(activity.list(false)).toMatchObject([{ kind: 'read', server: id, state: 'running' }]);
    await read;
    expect(activity.list(false)).toMatchObject([{ state: 'failed', detail: 'no such thing', of: 'cluster' }]); // prettier-ignore
    expect(entry().error).toMatchObject({ kind: 'failed', detail: 'no such thing' });
    writeFileSync(path, current);
  });

  /** In place of the collector: says that it runs, and would go on for a minute. */
  const slowly = () => {
    const marks = join(dir, 'marks');
    rmSync(marks, { force: true });
    writeFileSync(
      join(ssh.root, DIR, 'collect.sh'),
      `trap 'echo cleaned >> "${marks}"' EXIT\necho "$$" > "${marks}"\nsleep 60\necho finished >> "${marks}"\n`,
    );
    return () => (existsSync(marks) ? readFileSync(marks, 'utf8') : '').split('\n').filter(Boolean);
  };
  const until = async (what: () => boolean) => {
    for (let i = 0; i < 100 && !what(); i++) await new Promise((r) => setTimeout(r, 100));
    expect(what()).toBe(true);
  };
  const alive = (pid: string) => spawnSync('kill', ['-0', pid]).status === 0;

  it('can be stopped, there too, and what was read last stays', async () => {
    const path = join(ssh.root, DIR, 'collect.sh');
    const current = ssh.file(`${DIR}/collect.sh`);
    const [good, error] = [entry().last, entry().error];
    const marks = slowly();
    const activity = new Activity();
    servers.activity = activity;
    const read = servers.read(id, []);
    await until(() => marks().length === 1);
    expect(servers.stopRead(id)).toBe(true);
    await read;
    expect(entry()).toMatchObject({ reading: false, last: good, error });
    expect(entry().stopped).toBeDefined();
    expect(activity.list(false)).toMatchObject([{ kind: 'read', state: 'stopped' }]);
    // Nothing goes on there either, and it has tidied up.
    await until(() => !alive(marks()[0]!));
    expect(marks().slice(1)).toEqual(['cleaned']);
    // It had ended a moment ago: as good.
    expect(servers.stopRead(id)).toBe(false);
    expect(() => servers.stopRead('0'.repeat(16))).toThrow('notFound');
    writeFileSync(path, current);
    await servers.read(id, []);
    expect(entry()).toMatchObject({ error: null });
    expect(entry().stopped).toBeUndefined();
  });

  it('waits for another read there instead of blaming anybody, and can be stopped then too', async () => {
    const flock = (body: string) => ssh.stub(join(dir, 'bin'), 'flock', body);
    const patient = new Servers(data, () => {}, { user: userInfo().username, pause: 300 });
    const now = () => patient.state().servers[0]!;
    const count = join(dir, 'asked');
    // Free at the third time.
    flock(`echo x >> "${count}"; [ "$(wc -l < "${count}")" -ge 3 ]`);
    await patient.read(id, []);
    expect(now().error).toBeNull();
    expect(readFileSync(count, 'utf8').split('\n')).toHaveLength(4);
    flock('exit 1');
    const read = patient.read(id, []);
    await new Promise((r) => setTimeout(r, 800));
    patient.stopRead(id);
    await read;
    expect(now()).toMatchObject({ reading: false, error: null });
    // Only when it never ends, it is said.
    const short = new Servers(data, () => {}, { user: userInfo().username, pause: 50, patience: 100 }); // prettier-ignore
    await short.read(id, []);
    expect(short.state().servers[0]!.error?.detail).toBe('A read is running already.');
    flock('exit 0');
    await servers.read(id, []);
  });

  it('refuses a changed host key and keeps the last good read', async () => {
    const good = entry().last;
    await ssh.stop();
    await servers.read(id, []);
    expect(entry().error?.kind).toBe('unreachable');
    ssh.newHostKey();
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${join(dir, 'bin')}:${process.env.PATH}` });
    await servers.read(id, []);
    expect(entry().error?.kind).toBe('hostKey');
    expect(entry().last).toEqual(good);
    expect(servers.newest(id).length).toBeGreaterThan(100);

    // Removed and connected again, also after a restart of the service.
    servers.remove(id);
    expect(() => servers.newest(id)).toThrow('notFound');
    id = servers.add(address, (await servers.scan(address)).hostKey);
    expect(new Servers(data, () => {}).state().servers).toHaveLength(1);
    await servers.read(id, []);
    expect(entry().error).toBeNull();
  });

  it('is gone from the server after --remove', async () => {
    const mark = ssh.file(KEYS).replaceAll(`command="${ssh.root}/${DIR}`, `command="/${DIR}`);
    writeFileSync(join(ssh.root, KEYS), mark);
    execFileSync('bash', [join(ssh.root, 'root/strataprox-reader.sh'), '--remove'], { env });
    expect(ssh.file(KEYS)).toBe(`${OTHER}\n`);
    expect(() => ssh.file(`${DIR}/collect.sh`)).toThrow();
    await servers.read(id, []);
    expect(entry().error?.kind).toBe('denied');
  });
});

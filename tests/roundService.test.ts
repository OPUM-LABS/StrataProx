// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { Activity } from '../service/activity.ts';
import { KnownHosts } from '../service/knownHosts.ts';
import { mayAsk } from '../service/roles.ts';
import { RoundRunner, type RoundRun } from '../service/rounds.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { setNoout, startRound } from '../src/engine/updateRound.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { SCRIPT_TEST } from './helpers.ts';
import { roundSandbox } from './roundSandbox.ts';
import { asked } from './asked.ts';

const HOST_KEY = `ssh-ed25519 ${'A'.repeat(68)}`;
const PROJECT = '00000000-0000-4000-8000-000000000000';

describe('running the steps of a round', SCRIPT_TEST, () => {
  const box = roundSandbox();
  const data = mkdtempSync('/tmp/spx-rounds-');
  const path = process.env.PATH;
  const logs: string[] = [];
  const hosts = new KnownHosts(join(data, 'guests'));
  const rounds = new RoundRunner(data, (l) => logs.push(l), hosts, { pause: 30 });
  const activity = new Activity();
  rounds.activity = activity;
  const file = (name: string) => join(data, name);
  const imported = importCluster(fakeCluster() as never, createDefaultProject());
  if (!imported.ok) throw new Error(imported.error);
  const { project } = imported;
  project.updateRound = {
    ...startRound(project.config, project.servers, new Date()),
    order: [1, 2, 3],
    guests: [],
  };
  /** The cluster of these tests has Ceph: the steps for it are among them. */
  const ceph = setNoout(project.config) !== '';
  const given: RoundRun = {
    ...{ project: serializeProject(project), kind: 'updates', step: 'update', server: 1 },
    ...{ address: '192.0.2.1', hostKey: HOST_KEY, password: 'right one', locale: 'en' },
  };

  beforeAll(() => {
    const bin = file('bin');
    mkdirSync(bin);
    const tool = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    // `drops` = so many times the connection breaks in the middle; `away` = so many tries fail.
    tool(
      'ssh',
      `[ "$("$SSH_ASKPASS")" = 'right one' ] || { echo 'root@pve1: Permission denied (publickey,password).' >&2; exit 255; }
less() { n=$(cat "$1" 2>/dev/null || echo 0); [ "$n" -gt 0 ] || return 1; echo $((n - 1)) > "$1"; }
if [ -e '${box.root}/restarting' ] && less '${data}/away'; then echo 'ssh: connect to host: Connection refused' >&2; exit 255; fi
[ ! -e '${box.root}/restarting' ] || { echo 22222222-2222-4222-8222-222222222222 > '${box.root}/proc/sys/kernel/random/boot_id'; }
for a; do last=$a; done
echo "$last" | grep -oE '\\-\\-(follow|stdout).*r=' >> '${data}/args'
case "$last" in *--stdout*) cat > /dev/null; cat '${data}/read.json' 2>/dev/null || echo '{"strataprox":"collector"}'; exit ;; esac
export PATH='${box.bin}':$PATH STRATAPROX_ROOT='${box.root}' STRATAPROX_PATH='${box.env.STRATAPROX_PATH}' STRATAPROX_WAIT=10
if less '${data}/drops'; then
  bash -c "$last" | head -n 1
  echo 'client_loop: send disconnect: Broken pipe' >&2; exit 255
fi
bash -c "$last"; r=$?
! grep -q later '${box.root}/log' 2>/dev/null || touch '${box.root}/restarting'
exit $r`,
    );
    tool('ssh-keyscan', `echo "192.0.2.1 ${HOST_KEY}"`);
    process.env.PATH = `${bin}:${path}`;
  });
  beforeEach(() => {
    for (const f of ['drops', 'away', 'args', 'read.json']) rmSync(file(f), { force: true });
    for (const f of ['copying', 'boot/vmlinuz-6.17.4-1-pve']) rmSync(box.at(f), { force: true });
    box.tool('uname', 'echo 6.17.2-1-pve');
    writeFileSync(box.at('plan'), 'Inst pve-manager [9.1.1] (9.1.2 Proxmox:9 [all])\n');
    rmSync(box.at('restarting'), { force: true });
    writeFileSync(
      box.at('proc/sys/kernel/random/boot_id'),
      '11111111-1111-4111-8111-111111111111\n',
    );
    box.clear();
    rounds.forget(PROJECT);
  });
  afterAll(() => {
    process.env.PATH = path;
    box.remove();
    rmSync(data, { recursive: true, force: true });
  });
  const code = (patch: object) => {
    try {
      void rounds.run(PROJECT, { ...given, ...patch });
    } catch (e) {
      return (e as { code?: string }).code;
    }
    return 'none';
  };

  it('takes only what the project holds', () => {
    expect(code({ step: 'prepare' })).toBe('input');
    expect(code({ kind: 'nics', step: 'empty' })).toBe('input');
    expect(code({ kind: 'constructor' })).toBe('input');
    expect(code({ step: 'rm' })).toBe('input');
    expect(code({ server: 9 })).toBe('input');
    expect(code({ password: '' })).toBe('input');
    expect(code({ hostKey: 'ssh-rsa x' })).toBe('input');
    expect(code({ address: '-oProxyCommand=x' })).toBe('address');
    expect(rounds.state(PROJECT)).toBeNull();
  });

  it('runs a step, one at a time, and keeps the password nowhere', async () => {
    const work = rounds.run(PROJECT, given);
    expect(code({})).toBe('busy');
    expect(activity.list(true)[0]).toMatchObject({
      kind: 'round',
      does: 'update',
      state: 'running',
    });
    // Only an administrator sees or starts it.
    expect(activity.list(false)).toEqual([]);
    expect(mayAsk('member', false, `/api/rounds/${PROJECT}/run`)).toBe(false);
    expect(mayAsk('member', true, `/api/rounds/${PROJECT}`)).toBe(false);
    await work;
    expect(rounds.state(PROJECT)).toMatchObject({ step: 'update', host: 'pve1', result: 'ok' });
    expect(rounds.state(PROJECT)!.output).toContain('A newer kernel is installed');
    expect((await hosts.scan('192.0.2.1')).known).toBe(true);
    const kept = ['guests', 'rounds'].flatMap((d) =>
      readdirSync(file(d)).map((f) => readFileSync(join(file(d), f), 'utf8')),
    );
    expect([...kept, ...logs, JSON.stringify(rounds.state(PROJECT))].join()).not.toContain('right one'); // prettier-ignore
  });

  it('keeps the last step of each kind, so that no page takes that of another', async () => {
    await rounds.run(PROJECT, given);
    expect(rounds.state(PROJECT, ['updates'])).toMatchObject({ kind: 'updates' });
    expect(rounds.state(PROJECT, ['restore'])).toBeNull();
    // Seen by the one page, it is still there for the other.
    rounds.forget(PROJECT, ['restore']);
    expect(rounds.state(PROJECT, ['updates'])).toMatchObject({ kind: 'updates', result: 'ok' });
    rounds.forget(PROJECT, ['updates']);
    expect(rounds.state(PROJECT)).toBeNull();
  });

  it('finds the step again when the connection breaks', async () => {
    writeFileSync(file('drops'), '2');
    await rounds.run(PROJECT, given);
    expect(rounds.state(PROJECT)).toMatchObject({ result: 'ok' });
    expect(readFileSync(file('args'), 'utf8').match(/--follow/g)).toHaveLength(2);
    // It ran once.
    expect(box.log().filter((l) => l.includes('force-confold'))).toHaveLength(1);
    expect(rounds.state(PROJECT)!.output.match(/^== pve1/gm)).toHaveLength(1);
  });

  it('tells a wrong password, and what stops at a check', async () => {
    await rounds.run(PROJECT, { ...given, password: 'wrong' });
    expect(rounds.state(PROJECT)!.result).toBe('password');
    writeFileSync(box.at('plan'), 'Remv proxmox-ve [9.0.0]\n');
    await rounds.run(PROJECT, given);
    expect(rounds.state(PROJECT)!.result).toBe('blocked');
    expect(activity.list(true)[0]).toMatchObject({ state: 'failed', detail: 'blocked' });
  });

  it('waits for a server that restarts, then reads the servers', async () => {
    writeFileSync(file('away'), '3');
    const seen = new Set<string>();
    const timer = setInterval(() => seen.add(rounds.state(PROJECT)?.phase ?? ''), 5);
    await rounds.run(PROJECT, { ...given, step: 'restart' });
    clearInterval(timer);
    expect(rounds.state(PROJECT)).toMatchObject({ phase: 'read', result: 'ok', read: true });
    expect(seen).toContain('wait');
    expect(rounds.state(PROJECT)!.output).not.toContain('strataprox-boot');
    expect(rounds.read(PROJECT)).toContain('collector');
    expect(readFileSync(file('args'), 'utf8')).toContain('--stdout');
    expect(existsSync(file('away')) && readFileSync(file('away'), 'utf8').trim()).toBe('0');
  });

  /** The servers as the collector would print them now, all well and up to date. */
  const reads = (change: (raw: Raw, i: number) => void = () => undefined) => {
    let i = 0;
    const servers = fakeCluster((raw: Raw) => {
      raw.collectedAt = new Date().toISOString();
      raw.system.kernel = '6.17.4-1-pve';
      raw.operations = { ...raw.operations, updates: { ok: true, looked: Date.now() / 1000, plan: '', kernels: 'vmlinuz-6.17.4-1-pve', pinned: false } }; // prettier-ignore
      for (const n of raw.storage.cephOsdTree?.nodes ?? [])
        if (n.type === 'osd') Object.assign(n, { status: 'up', reweight: 1 });
      change(raw, i++);
    });
    writeFileSync(file('read.json'), JSON.stringify({ strataprox: 'collector-bundle', version: 1, collectedAt: new Date().toISOString(), name: 'lab', errors: [], servers })); // prettier-ignore
  };
  it('does a whole server at one go, and leaves nothing behind', async () => {
    reads();
    const seen = new Set<string>();
    const timer = setInterval(() => {
      const s = rounds.state(PROJECT);
      if (s) seen.add(`${s.at} ${s.phase}`);
    }, 3);
    await rounds.run(PROJECT, { ...given, step: 'server' });
    clearInterval(timer);
    const job = rounds.state(PROJECT)!;
    expect(job).toMatchObject({ step: 'server', result: 'ok', restart: true, read: true });
    expect(job.output).not.toMatch(/strataprox-(boot|restart|nothing)/);
    // It restarted once, after the updates, and Ceph was told before and after.
    const log = box.log().join('\n');
    expect(log.match(/^later$/gm)).toHaveLength(1);
    expect(log.indexOf('force-confold')).toBeLessThan(log.indexOf('later'));
    expect([...seen].join()).toMatch(/restart wait/);
    if (ceph) {
      expect(log.indexOf('ceph osd set noout')).toBeLessThan(log.indexOf('force-confold'));
      expect(log.indexOf('ceph osd unset noout')).toBeGreaterThan(log.indexOf('later'));
    }
    // Only the server whose turn it is.
    expect(code({ step: 'server', server: 2 })).toBe('input');
  });

  it('does not restart a server that has no new kernel', async () => {
    reads();
    box.tool('uname', 'echo 6.17.4-1-pve');
    writeFileSync(box.at('plan'), '');
    await rounds.run(PROJECT, { ...given, step: 'server' });
    expect(rounds.state(PROJECT)).toMatchObject({ result: 'ok', restart: false, nothing: true });
    expect(box.log()).not.toContain('later');
    // The same for the single step: nobody has to say that it runs.
    await rounds.run(PROJECT, given);
    expect(rounds.state(PROJECT)).toMatchObject({ result: 'ok', restart: false, read: true });
  });

  it('stops where something is not right, and goes on from there', async () => {
    reads((raw, i) => {
      if (i === 0) raw.operations.updates.plan = 'Inst held [1] (2 Debian:13 [all])';
    });
    await rounds.run(PROJECT, { ...given, step: 'server' });
    expect(rounds.state(PROJECT)).toMatchObject({ result: 'unwell', at: 'check', read: true });
    // Its guests stay away, and the commands for that were not sent.
    expect(box.log().join()).not.toContain('unset noout');
    reads();
    box.clear();
    const at = { ...project, updateRound: { ...project.updateRound!, part: 'check' as const } };
    await rounds.run(PROJECT, { ...given, step: 'server', project: serializeProject(at) });
    expect(rounds.state(PROJECT)!.result).toBe('ok');
    expect(box.log().join()).not.toMatch(/full-upgrade|later/);
    writeFileSync(box.at('plan'), 'Remv proxmox-ve [9.0.0]\n');
    await rounds.run(PROJECT, { ...given, step: 'server' });
    expect(rounds.state(PROJECT)).toMatchObject({ result: 'blocked', at: 'update' });
    expect(box.log()).not.toContain('later');
  });

  it('never restarts a server while Ceph still needs its disks', async () => {
    if (!ceph) return;
    reads();
    writeFileSync(box.at('copying'), '');
    await rounds.run(PROJECT, { ...given, step: 'server' });
    expect(rounds.state(PROJECT)).toMatchObject({ result: 'blocked', at: 'noout' });
    expect(rounds.state(PROJECT)!.output).toContain('Ceph still makes copies');
    await rounds.run(PROJECT, { ...given, step: 'restart' });
    expect(rounds.state(PROJECT)!.result).toBe('blocked');
    expect(box.log()).not.toContain('later');
  });

  it('is there only where StrataProx may change servers', async () => {
    const parts = asked({});
    const at = `/api/rounds/${PROJECT}`;
    const q = new URLSearchParams();
    expect(await api(parts, at, q, null)).toBeNull();
    expect(await api(parts, `${at}/run`, q, '{}')).toBeNull();
    expect((await api({ ...parts, rounds }, at, q, null))!.status).toBe(200);
    expect((await api({ ...parts, rounds }, `${at}/read`, q, null))!.status).toBe(404);
    expect((await api({ ...parts, rounds }, `${at}/run`, q, '{}'))!.status).toBe(400);
  });
});

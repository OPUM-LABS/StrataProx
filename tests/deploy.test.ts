// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { scriptOfDesign } from '../src/engine/scriptOfDesign.ts';
import { plannedIn } from '../service/deploy.ts';
import { Servers } from '../service/servers.ts';
/// <reference types="node" />
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { sq } from '../src/engine/setupScript.ts';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Projects } from '../service/projects.ts';
import { ProjectDeployment, questionIn, withTime } from '../service/deploy.ts';
import { newSshKey, seal, unseal } from '../service/seal.ts';
import {
  DEPLOY_FILENAME,
  deployScript,
  firstBootScript,
  witnessScript,
} from '../src/engine/deployScript.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, roleIp } from '../src/engine/networkRenderer.ts';
import { readerRemoval, readerScript } from '../src/engine/readerScript.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import {
  BACKUP_SERVER,
  QDEVICE_SERVER,
  backupProgress,
  deployProgress,
  isMember,
  letsIn,
  toRead,
  type DeployRun,
  type DeployStep,
} from '../src/lib/serviceTypes.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { deviceName } from '../src/model/naming.ts';
import { diskSandbox } from './diskSandbox.ts';
import { SSHD, SshServer, sshPort } from './sshServer.ts';

const PASS = 'a long enough passphrase';
const PORT = sshPort(10_000);
const KEYS = 'root/.ssh/authorized_keys';
const DIR = 'usr/local/lib/strataprox-deploy';
const OTHER = 'ssh-ed25519 AAAAC3NzaOther someone@else';

describe('whether a server lets the key in', () => {
  const server = { index: 1, hostname: 'pve1', address: '192.0.2.1', fingerprint: 'SHA256:x' };
  const runs = (...results: DeployRun['result'][]) =>
    results.map((result, i): DeployRun => ({
      ...{ n: results.length - i, server: 1, step: 'check', at: 'x', refused: null, detail: '' },
      ...{ end: result && 'x', result },
    }));

  it('goes by the latest run that shows it', () => {
    expect(letsIn(server, [])).toBe(false);
    expect(letsIn(server, runs(null))).toBe(false);
    expect(letsIn(server, runs('unreachable'))).toBe(false);
    expect(letsIn(server, runs('denied', 'ok'))).toBe(false);
    expect(letsIn(server, runs('hostKey', 'ok'))).toBe(false);
    expect(letsIn(server, runs('refused', 'denied'))).toBe(true);
    expect(letsIn(server, runs(null, 'unreachable', 'stopped', 'ok', 'denied'))).toBe(true);
    expect(letsIn({ ...server, index: 2 }, runs('ok'))).toBe(false);
    expect(letsIn({ ...server, fingerprint: null }, runs('ok'))).toBe(false);
  });
});

describe('whether a server is in the cluster', () => {
  const run = (over: Partial<DeployRun>): DeployRun => ({
    ...{ n: 1, server: 2, step: 'check', at: 'x', end: 'x', result: 'ok' },
    ...{ refused: null, detail: '', ...over },
  });
  it('goes by the latest join or check, so a server set back can join again', () => {
    const joined = run({ step: 'join', apply: true });
    expect(isMember([], 2)).toBeNull();
    expect(isMember([run({})], 2)).toBeNull();
    expect(isMember([run({ step: 'read' }), joined], 2)).toBe(true);
    expect(isMember([run({ step: 'join', apply: true, result: 'failed' })], 2)).toBeNull();
    expect(isMember([run({ inCluster: false }), joined], 2)).toBe(false);
    expect(isMember([joined], 3)).toBeNull();
    expect(isMember([run({ step: 'cluster' })], 2)).toBeNull();
    expect(isMember([run({ step: 'cluster', apply: true })], 2)).toBe(true);
  });
});

describe('which servers to read after a change', () => {
  const server = (index: number) => ({
    ...{ index, hostname: `pve${index}`, address: 'x', fingerprint: 'SHA256:x' },
  });
  const servers = [1, 2, 3].map(server);
  /** Newest first, as [server, step, result]; scripts apply, the rest does not. */
  const runs = (...list: [number, DeployStep, DeployRun['result']][]) =>
    list.map(([index, step, result], i): DeployRun => ({
      ...{ n: list.length - i, server: index, step, result, end: result && 'x', at: 'x' },
      ...{ apply: step !== 'read' && step !== 'check', refused: null, detail: '' },
    }));
  const due = (...list: Parameters<typeof runs>) => toRead({ servers, runs: runs(...list) });

  it('names the changed ones, and all members after the cluster script', () => {
    expect(due([1, 'check', 'ok'])).toEqual([]);
    expect(due([2, 'setup', 'ok'], [2, 'check', 'ok'])).toEqual([2]);
    expect(due([2, 'setup', 'failed'])).toEqual([2]);
    expect(due([2, 'setup', 'refused'])).toEqual([]);
    expect(due([2, 'setup', null])).toEqual([]);
    expect(due([2, 'read', 'ok'], [2, 'setup', 'ok'])).toEqual([]);
    expect(due([2, 'read', 'unreachable'], [2, 'setup', 'ok'])).toEqual([]);
    expect(due([1, 'cluster', 'ok'], [3, 'check', 'ok'], [2, 'join', 'ok'])).toEqual([1, 2]);
    // The others see a join too, but are read only once nobody else has to join.
    expect(due([2, 'join', 'ok'])).toEqual([2]);
    expect(
      due([3, 'join', 'ok'], [2, 'read', 'ok'], [2, 'join', 'ok'], [1, 'check', 'ok']),
    ).toEqual([1, 2, 3]);
    expect(due([3, 'join', 'failed'], [2, 'read', 'ok'], [2, 'join', 'ok'])).toEqual([3]);
    expect(due([2, 'read', null], [1, 'cluster', 'ok'], [2, 'join', 'ok'])).toEqual([1]);
  });
});

describe('the order of the page', () => {
  const servers = [1, 2, 3].map((index) => ({
    ...{ index, hostname: `pve${index}`, address: 'x', fingerprint: 'SHA256:x' },
  }));
  /** Oldest first, as [server, step, apply, extra]; each ends well. */
  const progress = (
    cluster: string,
    ...list: [number, DeployStep, boolean, Partial<DeployRun>?][]
  ) =>
    deployProgress({
      ...{ project: 'p', cluster, createdAt: 'x', publicKey: 'k', open: true },
      servers: cluster ? servers : servers.slice(0, 1),
      runs: list
        .map(([server, step, apply, extra], i): DeployRun => ({
          ...{ n: i + 1, server, step, apply, at: 'x', end: 'x', result: 'ok' },
          ...{ refused: null, detail: '', ...extra },
        }))
        .reverse(),
    }).map(
      (p) => `${p.stage}${p.next ? '!' : ''}${p.waits ? ` ${p.waits.for} ${p.waits.host}` : ''}`,
    );
  const connected = [1, 2, 3].map((i): [number, DeployStep, boolean] => [i, 'check', false]);
  const set = (i: number): [number, DeployStep, boolean, Partial<DeployRun>][] => [
    [i, 'setup', false, {}],
    [i, 'setup', true, { reboot: true }],
    [i, 'setup', false, { nothing: true }],
  ];

  it('sets up every server, then creates the cluster, joins one after the other, then the services', () => {
    expect(progress('c')).toEqual(['connect!', 'connect!', 'connect!']);
    // A restart means another round; a dry run that finds nothing ends it.
    expect(progress('c', ...connected, ...set(1).slice(0, 2), ...set(2))).toEqual([
      'setup!',
      'join create pve1',
      'setup!',
    ]);
    const ready = [...connected, ...set(1), ...set(2), ...set(3)];
    expect(progress('c', ...ready)).toEqual(['create!', 'join create pve1', 'join create pve1']);
    const created: [number, DeployStep, boolean][] = [
      [1, 'cluster', false],
      [1, 'cluster', true],
    ];
    expect(progress('c', ...ready, ...created)).toEqual([
      'services members pve2',
      'join!',
      'join join pve2',
    ]);
    const joined: [number, DeployStep, boolean, Partial<DeployRun>?][] = [
      ...ready,
      ...created,
      [2, 'join', true],
      [3, 'join', true],
    ];
    expect(progress('c', ...joined)).toEqual(['services!', 'done', 'done']);
    // A script that has to wait, for the mesh say, has not set up the services.
    const blocked: Partial<DeployRun> = { result: 'blocked' };
    expect(
      progress('c', ...joined, [1, 'cluster', false, blocked], [1, 'cluster', true, blocked]),
    ).toEqual(['services!', 'done', 'done']);
    // The run that created the cluster does not count for the services.
    expect(progress('c', ...joined, [1, 'cluster', false], [1, 'cluster', true])).toEqual([
      'done',
      'done',
      'done',
    ]);
  });

  it('connects the backup server before the storage, and sets it up at any time', () => {
    const backup = {
      index: BACKUP_SERVER,
      hostname: 'pbs1',
      address: 'x',
      fingerprint: 'SHA256:x',
    };
    const base = { project: 'p', cluster: '', createdAt: 'x', publicKey: 'k', open: true };
    const runs = (list: [number, DeployStep, boolean, Partial<DeployRun>?][]) =>
      list
        .map(([server, step, apply, extra], i): DeployRun => ({
          ...{ n: i + 1, server, step, apply, at: 'x', end: 'x', result: 'ok' },
          ...{ refused: null, detail: '', ...extra },
        }))
        .reverse();
    const ready = runs([
      [1, 'check', false],
      [1, 'setup', true],
    ]);
    const single = { ...base, servers: servers.slice(0, 1), backup, runs: ready };
    expect(deployProgress(single)[0]).toMatchObject({
      stage: 'services',
      next: false,
      waits: { for: 'backup', host: 'pbs1' },
    });
    expect(backupProgress(backup, ready)).toMatchObject({ stage: 'connect', next: true });
    // Nobody has it at hand: the storage goes on, and runs once more when it is there.
    const later = { ...single, backup: { ...backup, later: true as const } };
    expect(deployProgress(later)[0]).toMatchObject({ stage: 'services', next: true });
    const without = runs([[1, 'check', false], [1, 'setup', true], [1, 'cluster', false], [1, 'cluster', true]]); // prettier-ignore
    expect(deployProgress({ ...later, runs: without })[0]!.stage).toBe('done');
    const there = runs([[1, 'check', false], [1, 'setup', true], [1, 'cluster', false], [1, 'cluster', true], [BACKUP_SERVER, 'check', false], [BACKUP_SERVER, 'backup', false], [BACKUP_SERVER, 'backup', true]]); // prettier-ignore
    expect(deployProgress({ ...later, runs: there })[0]).toMatchObject({ stage: 'services', next: true }); // prettier-ignore
    const done = runs([
      [1, 'check', false],
      [1, 'setup', true],
      [BACKUP_SERVER, 'check', false],
      [BACKUP_SERVER, 'backup', false],
      [BACKUP_SERVER, 'backup', true],
    ]);
    expect(backupProgress(backup, done.slice(1))).toMatchObject({ stage: 'backup', next: true });
    expect(backupProgress(backup, done)).toMatchObject({ stage: 'done', next: false });
    expect(deployProgress({ ...single, runs: done })[0]).toMatchObject({
      stage: 'services',
      next: true,
    });
  });

  it('takes a single server from its setup to its storage', () => {
    expect(progress('', [1, 'check', false], [1, 'setup', true])).toEqual(['services!']);
    expect(progress('', [1, 'check', false], [1, 'setup', true], [1, 'cluster', false])).toEqual([
      'services!',
    ]);
    expect(
      progress(
        '',
        [1, 'check', false],
        [1, 'setup', true],
        [1, 'cluster', false, { nothing: true }],
      ),
    ).toEqual(['done']);
  });
});

describe('the deploy key', () => {
  it('opens only with its passphrase', async () => {
    const sealed = await seal('secret', PASS);
    expect(JSON.stringify(sealed)).not.toContain('secret');
    expect(await unseal(sealed, PASS)).toBe('secret');
    expect(await unseal(sealed, `${PASS}.`)).toBeNull();
  });

  it('is one that OpenSSH reads', () => {
    const dir = mkdtempSync('/tmp/spx-key-');
    const { publicKey, privateKey } = newSshKey();
    writeFileSync(join(dir, 'key'), privateKey, { mode: 0o600 });
    const read = execFileSync('ssh-keygen', ['-y', '-f', join(dir, 'key')]).toString();
    rmSync(dir, { recursive: true });
    expect(read.startsWith(publicKey)).toBe(true);
  });

  it('takes only safe names into the script', () => {
    const publicKey = newSshKey().publicKey;
    expect(() => deployScript({ publicKey, cluster: "x'; id", hosts: ['a'] })).toThrow();
    expect(() => deployScript({ publicKey, cluster: '', hosts: ['a b'] })).toThrow();
    expect(() => deployScript({ publicKey, cluster: '', hosts: [] })).toThrow();
  });
});

/** The block, the bound script and the service against a real SSH server on this computer. */
/** Two servers at the same time, each with its own SSH server, as in a real deployment. */
describe.skipIf(!SSHD)('two servers at the same time', { timeout: 60_000 }, () => {
  it('sets both up side by side, each with its own output and end', async () => {
    const dir = mkdtempSync('/tmp/spx-two-');
    const project = createDefaultProject();
    const nodes = allNodes(project.config).slice(0, 2);
    const text = serializeProject(project);
    const ports = [PORT + 7, PORT + 8];
    const servers = nodes.map((_, i) => new SshServer(join(dir, `s${i + 1}`), ports[i]!));
    const d: ProjectDeployment = new ProjectDeployment(join(dir, 'data'), () => undefined, {
      user: userInfo().username,
      reach: (address): string => {
        const i = d.state()!.servers.findIndex((s) => s.address === address);
        return `127.0.0.1:${ports[i] ?? 1}`;
      },
    });
    try {
      await d.create(text, PASS);
      for (const [i, ssh] of servers.entries()) {
        const host = nodes[i]!.hostname;
        const bin = join(dir, `bin${i + 1}`);
        mkdirSync(join(ssh.root, 'root/.ssh'), { recursive: true });
        mkdirSync(join(ssh.root, 'etc/pve/nodes', host), { recursive: true });
        ssh.stub(bin, 'hostname', `echo ${host}`);
        ssh.stub(bin, 'flock', 'exit 0');
        for (const name of ['zpool', 'vgs', 'ip']) ssh.stub(bin, name, 'exit 0');
        // Stands for the script: server 1 takes longer than server 2.
        ssh.stub(bin, 'timeout', `cat > /dev/null; echo "${host} begins"; sleep ${i === 0 ? 2 : 0.5}; echo "${host} ends"`); // prettier-ignore
        const env = { STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` };
        const { publicKey, cluster } = d.state()!;
        const block = deployScript({ publicKey, cluster, hosts: d.state()!.servers.map((s) => s.hostname) }); // prettier-ignore
        const r = spawnSync('bash', [], { input: block, env: { ...process.env, ...env } });
        expect(r.status).toBe(0);
        writeFileSync(join(ssh.root, KEYS), ssh.file(KEYS).replaceAll(`command="/${DIR}`, `command="${ssh.root}/${DIR}`)); // prettier-ignore
        await ssh.start(env);
        d.connect(nodes[i]!.index, (await d.scan(nodes[i]!.index)).hostKey);
      }
      const both = nodes.map((n) => d.run(n.index, 'setup', text, 'en'));
      // On the same server only one thing at a time.
      expect(() => d.run(nodes[0]!.index, 'check', text, 'en')).toThrow(
        expect.objectContaining({ code: 'busy' }),
      );
      await both[1];
      // The second one is through while the first one still runs.
      const during = d.state()!.runs;
      expect(during.map((r) => [r.server, r.result])).toEqual([[2, 'ok'], [1, null]]); // prettier-ignore
      await both[0];
      for (const n of nodes) {
        const r = d.state()!.runs.find((x) => x.server === n.index)!;
        expect(r.result).toBe('ok');
        const out = d.output(r.n, 0).toString('utf8');
        expect(out).toContain(`${n.hostname} begins\n${n.hostname} ends\n`);
        const other = nodes.find((x) => x !== n)!.hostname;
        expect(out).not.toContain(`${other} begins`);
      }
    } finally {
      d.close();
      for (const s of servers) await s.stop();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the first start of a server StrataProx installed', () => {
  it('lets the key in only once Proxmox VE has set up root’s keys, and tries again', () => {
    const dir = mkdtempSync('/tmp/spx-boot-');
    const bin = join(dir, 'bin');
    mkdirSync(join(dir, 'root/.ssh'), { recursive: true });
    mkdirSync(bin);
    const stub = (name: string, body: string) =>
      writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`, { mode: 0o755 });
    // pve-cluster runs from the second look on, pveproxy from the third; then the link is there.
    stub(
      'systemctl',
      `[ "$(wc -l < '${dir}/slept')" -ge "$([ "$3" = pveproxy ] && echo 2 || echo 1)" ]`,
    );
    stub(
      'sleep',
      `echo "$1" >> '${dir}/slept'; [ "$(wc -l < '${dir}/slept')" -lt 3 ] || ln -sf /etc/pve/x '${dir}/root/.ssh/authorized_keys'`,
    );
    writeFileSync(join(dir, 'slept'), '');
    const block = `cat >> '${dir}/ran' <<'X'\nblock\nX\nwc -l < '${dir}/slept' >> '${dir}/at'\n[ "$(wc -l < '${dir}/ran')" -ge 2 ]`;
    const r = spawnSync('bash', [], {
      input: firstBootScript(block),
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, STRATAPROX_ROOT: dir },
      encoding: 'utf8',
    });
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(readFileSync(join(dir, 'slept'), 'utf8')).toBe('5\n5\n5\n10\n');
    expect(readFileSync(join(dir, 'at'), 'utf8').match(/\d+/g)).toEqual(['3', '4']);
    rmSync(dir, { recursive: true, force: true });
  });
});

describe.skipIf(!SSHD)('deploying over SSH', { timeout: 60_000 }, () => {
  // Short, as the path of the agent's socket may have only about 100 characters.
  const dir = mkdtempSync('/tmp/spx-');
  const ssh = new SshServer(join(dir, 'server'), PORT);
  const data = join(dir, 'data');
  const log: string[] = [];
  const project = createDefaultProject();
  const nodes = allNodes(project.config);
  const host = nodes[0]!.hostname;
  const cluster = project.config.cluster.clusterName;
  const text = serializeProject(project);
  const make = () =>
    new ProjectDeployment(join(data, 'deploy'), (l) => log.push(l), {
      user: userInfo().username,
      reach: () => `127.0.0.1:${PORT}`,
      restartPause: 300,
    });
  let d = make();
  const bin = join(dir, 'bin');
  const script = join(dir, 'block.sh');
  const env = () => ({
    ...process.env,
    STRATAPROX_ROOT: ssh.root,
    PATH: `${bin}:${process.env.PATH}`,
  });
  const block = () => spawnSync('bash', [script], { env: env(), encoding: 'utf8' });
  /** The test server cannot have the script at its real path, so the key points to the copy. */
  const usePaths = () =>
    writeFileSync(
      join(ssh.root, KEYS),
      ssh.file(KEYS).replaceAll(`command="/${DIR}`, `command="${ssh.root}/${DIR}`),
    );
  const pve = (path: string, content = '') => {
    const full = join(ssh.root, 'etc/pve', path);
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
    return () => rmSync(full);
  };
  const run = async (step: DeployStep) => {
    await d.run(1, step, text, 'en');
    const r = d.state()!.runs[0]!;
    return { ...r, output: d.output(r.n, 0).toString('utf8') };
  };

  beforeAll(async () => {
    mkdirSync(join(ssh.root, 'root/.ssh'), { recursive: true });
    mkdirSync(join(ssh.root, 'etc/pve/nodes', host, 'qemu-server'), { recursive: true });
    writeFileSync(join(ssh.root, KEYS), OTHER);
    ssh.stub(bin, 'hostname', `echo ${host}`);
    ssh.stub(bin, 'flock', 'exit 0');
    ssh.stub(bin, 'timeout', 'shift; exec "$@"');
    ssh.stub(bin, 'zpool', 'echo rpool');
    ssh.stub(bin, 'vgs', 'echo "  pve"');
    ssh.stub(bin, 'ip', 'exit 0');
    // macOS has no setsid.
    ssh.stub(bin, 'setsid', `exec perl -e 'use POSIX; POSIX::setsid(); exec @ARGV' "$@"`);
    ssh.stub(bin, 'reboot', `touch ${sq(join(dir, 'rebooted'))}`);
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
  });
  afterAll(async () => {
    d.close();
    await ssh.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('starts a deployment and stores no key in the clear', async () => {
    await expect(d.create(text, 'short')).rejects.toMatchObject({ code: 'short' });
    const live = structuredClone(project);
    live.config.meta.running = true;
    await expect(d.create(serializeProject(live), PASS)).rejects.toMatchObject({ code: 'running' });
    await d.create(text, PASS);
    await expect(d.create(text, PASS)).rejects.toMatchObject({ code: 'exists' });
    const stored = readFileSync(join(data, 'deploy/deployment.json'), 'utf8');
    expect(stored).not.toMatch(/PRIVATE KEY/);
    expect(stored).not.toContain(PASS);
    const state = d.state()!;
    expect(state).toMatchObject({ open: true, cluster });
    expect(JSON.stringify(state)).not.toContain('sealed');
    // Installing by itself belongs to this deployment; nothing asked yet.
    expect(d.auto.state()).toMatchObject({ password: false, machines: [] });
    writeFileSync(
      script,
      deployScript({
        publicKey: state.publicKey,
        cluster,
        hosts: state.servers.map((s) => s.hostname),
      }),
    );
  });

  it('gives no key to a server that is not empty', () => {
    const refused = (why: RegExp) => {
      const r = block();
      expect(r.status).toBe(4);
      expect(r.stderr).toMatch(why);
      expect(r.stderr).toContain('NOT installed');
      expect(ssh.file(KEYS)).toBe(OTHER);
      expect(existsSync(join(ssh.root, DIR))).toBe(false);
    };
    let undo = pve(`nodes/${host}/qemu-server/100.conf`);
    refused(/has 1 guests/);
    undo();
    // Even the planned cluster: then the deployment is not a new one.
    undo = pve('corosync.conf', `totem {\n  cluster_name: ${cluster}\n}\n`);
    refused(/in the cluster/);
    undo();
    ssh.stub(bin, 'zpool', 'printf "rpool\\ntank\\n"');
    refused(/tank/);
    ssh.stub(bin, 'zpool', 'echo rpool');
    ssh.stub(bin, 'hostname', 'echo stranger');
    refused(/no server called stranger/);
    ssh.stub(bin, 'hostname', `echo ${host}`);
  });

  it('lets the key in on a server StrataProx just installed, whatever its old disks hold', () => {
    const target = { publicKey: d.state()!.publicKey, cluster, hosts: [host] };
    ssh.stub(bin, 'vgs', 'printf "  pve\\n  ceph-1a2b\\n"');
    const old = spawnSync('bash', [], { env: env(), input: deployScript(target) });
    expect([old.status, String(old.stderr)]).toEqual([4, expect.stringContaining('ceph-1a2b')]);
    const fresh = { ...target, fresh: true };
    const undo = pve(`nodes/${host}/qemu-server/100.conf`);
    expect(spawnSync('bash', [], { env: env(), input: deployScript(fresh) }).status).toBe(4);
    // Guests that StrataProx brought back itself are no sign of a server in use; others are.
    const back = pve('strataprox-restored', '1000\n100\n');
    expect(spawnSync('bash', [], { env: env(), input: deployScript(fresh) }).status).toBe(0);
    rmSync(join(ssh.root, DIR), { recursive: true });
    const other = pve(`nodes/${host}/lxc/200.conf`);
    const refused = spawnSync('bash', [], { env: env(), input: deployScript(fresh) });
    expect([refused.status, String(refused.stderr)]).toEqual([
      4,
      expect.stringContaining('has 1 guests'),
    ]);
    other();
    back();
    undo();
    expect(spawnSync('bash', [], { env: env(), input: deployScript(fresh) }).status).toBe(0);
    // Back to before, for the next test.
    ssh.stub(bin, 'vgs', 'echo "  pve"');
    rmSync(join(ssh.root, DIR), { recursive: true });
    writeFileSync(join(ssh.root, KEYS), OTHER);
  });

  it('installs the key on an empty server, once', () => {
    for (let i = 0; i < 2; i++) {
      const r = block();
      expect(r.stderr).toBe('');
      expect(r.stdout).toContain(ssh.fingerprint);
    }
    const lines = ssh.file(KEYS).trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0]).toBe(OTHER);
    expect(lines[1]).toMatch(/^restrict,command="/);
    usePaths();
  });

  it('checks the server and runs the script the app offers, as a dry run', async () => {
    expect(() => d.run(1, 'check', text, 'en')).toThrow();
    const found = await d.scan(1);
    expect(found.fingerprint).toBe(ssh.fingerprint);
    d.connect(1, found.hostKey);
    expect(await run('check')).toMatchObject({ result: 'ok', refused: null });

    const before = ssh.file(KEYS);
    const dry = await run('setup');
    const offered = renderSetupScript(project.config, planNetwork(project.config), nodes[0]!);
    expect(offered.code).toContain('APPLY=0');
    expect(dry.output).toMatch(/== .+ ==/);
    expect(['ok', 'failed']).toContain(dry.result);
    // The page goes by it to tell whether the setup is done.
    if (dry.result === 'ok')
      expect(dry.nothing).toBe(dry.output.split('\n').includes('Nothing needed to change.'));
    expect(ssh.file(KEYS)).toBe(before);
    // Output can be asked for from where the last answer ended.
    expect(d.output(dry.n, 5).toString('utf8')).toBe(
      Buffer.from(dry.output).subarray(5).toString('utf8'),
    );
  });

  it('refuses a step when the server is no longer empty', async () => {
    let undo = pve(`nodes/${host}/qemu-server/100.conf`);
    expect(await run('setup')).toMatchObject({
      ...{ result: 'refused', refused: 'guests', detail: '1', output: '' },
    });
    undo();
    undo = pve('corosync.conf', 'totem {\n  cluster_name: other\n}\n');
    expect(await run('setup')).toMatchObject({ refused: 'cluster', detail: 'other' });
    undo();
    // Servers join in the course of a deployment.
    undo = pve('corosync.conf', `totem {\n  cluster_name: ${cluster}\n}\n`);
    expect(await run('check')).toMatchObject({ result: 'ok', inCluster: true });
    undo();
    expect(await run('check')).toMatchObject({ result: 'ok', inCluster: false });
  });

  it('lets the key do nothing else', () => {
    const identity = ['-o', `IdentityAgent=${join(data, 'deploy/agent')}`];
    const attempt = (command: string) =>
      spawnSync(
        'ssh',
        [
          ...['-F', '/dev/null', '-T', '-o', 'BatchMode=yes', '-o', 'IdentitiesOnly=yes'],
          ...['-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null', ...identity],
          ...['-i', join(data, 'deploy/key.pub'), '-p', String(PORT)],
          ...[`${userInfo().username}@127.0.0.1`, command],
        ],
        { encoding: 'utf8', input: 'echo apply' },
      );
    for (const c of [
      'id',
      `apply ${host}`,
      `apply ${host} x;id`,
      `follow ${host} 0`,
      `take-key ${host} x`,
      `dry-run ${host} --apply`,
      `check ${host};id`,
      '',
    ]) {
      const r = attempt(c);
      expect(r.status, c).toBe(2);
      expect(r.stdout).toBe('');
    }
    expect(attempt('check other').stderr).toContain('strataprox-refused host');
  });

  it('refuses a plan for other servers', () => {
    const other = structuredClone(project);
    other.config.cluster.clusterName = 'elsewhere';
    expect(() => d.run(1, 'setup', serializeProject(other), 'en')).toThrow(
      expect.objectContaining({ code: 'differs' }),
    );
    expect(() => d.run(2, 'cluster', text, 'en')).toThrow(
      expect.objectContaining({ code: 'input' }),
    );
  });

  it('stops a run', async () => {
    ssh.stub(bin, 'timeout', 'echo started; sleep 20');
    const running = d.run(1, 'setup', text, 'en');
    expect(() => d.run(1, 'check', text, 'en')).toThrow(expect.objectContaining({ code: 'busy' }));
    while (d.output(d.state()!.runs[0]!.n, 0).length === 0)
      await new Promise((r) => setTimeout(r, 20));
    d.stopRun(1);
    await running;
    expect(d.state()!.runs[0]).toMatchObject({ result: 'stopped' });
    ssh.stub(bin, 'timeout', 'shift; exec "$@"');
  });

  /** Waits for a question of the running script, which `bin` can shape. */
  const asked = async () => {
    for (let i = 0; i < 400; i++) {
      const r = d.state()!.runs[0]!;
      if (r.question) return r.question;
      if (r.end) throw new Error(`ended: ${r.result} ${d.output(r.n, 0).toString('utf8')}`);
      await new Promise((f) => setTimeout(f, 25));
    }
    throw new Error('no question');
  };
  const output = () => d.output(d.state()!.runs[0]!.n, 0).toString('utf8');
  /** The setup script with stand-ins, up to its questions about updates and the reboot. */
  const standIns = () => {
    ssh.stub(bin, 'id', 'echo 0');
    ssh.stub(bin, 'pveversion', `echo pve-manager/${project.config.meta.pveVersion}.1.1`);
    ssh.stub(
      bin,
      'apt-get',
      `echo "$*" >> ${sq(join(dir, 'apt'))}; case "$*" in "-s "*) echo "Inst a" ;; esac`,
    );
    for (const c of ['ifreload', 'update-initramfs', 'pvesubscription', 'install', 'mkdir', 'cp'])
      ssh.stub(
        bin,
        c,
        c === 'mkdir' ? 'case "$*" in *" /etc/"*) ;; *) exec /bin/mkdir "$@" ;; esac' : 'exit 0',
      );
    ssh.stub(bin, 'uname', 'echo old');
    ssh.stub(bin, 'ls', 'case "$*" in "-v /lib/modules") echo new ;; *) exec /bin/ls "$@" ;; esac');
  };

  it('applies only after a dry run of the same script', async () => {
    standIns();
    expect(await run('check')).toMatchObject({ result: 'ok' });
    const apply = () => d.run(1, 'setup', text, 'en', true);
    const dryFirst = expect.objectContaining({ code: 'dryFirst' }) as Error;
    if (d.state()!.runs.some((r) => r.step === 'setup')) {
      const last = d.state()!.runs.find((r) => r.step === 'setup')!;
      if (last.result !== 'ok') expect(apply).toThrow(dryFirst);
    }
    expect(await run('setup')).toMatchObject({ result: 'ok', apply: false });
    const changed = structuredClone(project);
    changed.config.backup.repository =
      project.config.backup.repository === 'enterprise' ? 'no-subscription' : 'enterprise';
    expect(() => d.run(1, 'setup', serializeProject(changed), 'en', true)).toThrow(dryFirst);
    expect(() => d.run(1, 'check', text, 'en', true)).toThrow();
  });

  it('asks in the app, survives a restart of the service, and keeps secrets out', async () => {
    const done = d.run(1, 'setup', text, 'en', true);
    const questions: string[] = [];
    let restarted = false;
    for (;;) {
      const q = await asked().catch(() => null);
      if (!q) break;
      questions.push(q.kind);
      if (!restarted) {
        restarted = true;
        d.close();
        await done;
        expect(d.state()!.runs[0]).toMatchObject({ end: null, result: null });
        d = make();
        await d.open(PASS);
        expect(await asked()).toEqual(q);
        expect(() => d.run(1, 'check', text, 'en')).toThrow(
          expect.objectContaining({ code: 'busy' }),
        );
        await expect(d.answer(1, q.id + 1, 'y')).rejects.toMatchObject({ code: 'answered' });
        await expect(d.answer(1, q.id, 'y\nrm')).rejects.toMatchObject({ code: 'input' });
      }
      await d.answer(1, q.id, q.kind === 'secret' ? 'pve2c-s3cret' : 'y');
      if (d.state()!.runs[0]!.end) break;
    }
    expect(questions).toContain('confirm');
    const r = d.state()!.runs[0]!;
    expect(r).toMatchObject({ apply: true, result: 'ok', reboot: true, question: null });
    expect(JSON.stringify(r)).not.toMatch(/token|hash/);
    expect(output()).toMatch(/Restart \S+ now\? .*\[y\/N\] y/);
    expect(output()).not.toContain('pve2c-s3cret');
    // Once each: nothing of the output is lost or shown twice over the two connections.
    expect(output().match(/== Checks ==/g)).toHaveLength(1);
    expect(readFileSync(join(dir, 'apt'), 'utf8')).toMatch(/-y .*force-confold full-upgrade/);
    await expect.poll(() => existsSync(join(dir, 'rebooted')), { timeout: 10_000 }).toBe(true);
    // A read waits until the server is back.
    await ssh.stop();
    const read = d.run(1, 'read', text, 'en');
    await new Promise((f) => setTimeout(f, 1000));
    expect(d.state()!.runs[0]).toMatchObject({ restarting: true, end: null });
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
    await read;
    expect(d.state()!.runs[0]).toMatchObject({ step: 'read', restarting: false, result: 'ok' });
    expect(JSON.parse(output())).toMatchObject({ strataprox: 'collector' });
    // The next one needs its own dry run.
    expect(() => d.run(1, 'setup', text, 'en', true)).toThrow(
      expect.objectContaining({ code: 'dryFirst' }),
    );
  });

  it('goes on when the connection is lost, and can be stopped', async () => {
    await run('setup');
    const done = d.run(1, 'setup', text, 'en', true);
    const q = await asked();
    await ssh.stop();
    execFileSync('pkill', ['-f', `follow ${host}`]);
    await expect.poll(() => d.state()!.runs[0]!.waiting, { timeout: 10_000 }).toBe(true);
    await expect(d.stopRun(1)).rejects.toMatchObject({ code: 'noAnswer' });
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
    await expect.poll(() => d.state()!.runs[0]!.waiting, { timeout: 20_000 }).toBe(false);
    expect(d.state()!.runs[0]!.question).toEqual(q);
    await d.stopRun(1);
    await done;
    expect(d.state()!.runs[0]).toMatchObject({ result: 'stopped', apply: true });
    expect(await run('check')).toMatchObject({ result: 'ok' });
  });

  it('clears old data disks only on a server it installed, and asks which', async () => {
    // The disks of the system cannot be told: then it does not say that there are no others. The
    // machine of the test may have the real tool.
    ssh.stub(bin, 'findmnt', 'exit 1');
    expect((await run('check')).usedDisks).toBeUndefined();
    const box = diskSandbox(
      {
        root: { fs: 'zfs', source: 'rpool/ROOT/pve-1' },
        pools: ['sda3'],
        disks: {
          sda: { size: 32e9, serial: 'S0', parts: { sda3: { fs: 'zfs_member', label: 'rpool' } } },
          sdb: { size: 40e9, serial: 'S1', fs: 'zfs_member', label: 'tank' },
        },
      },
      join(dir, 'disks'),
    );
    const tools = 'lsblk blkid wipefs pvs lvs vgchange zpool findmnt dd readlink'.split(' ');
    for (const t of tools) ssh.stub(bin, t, `exec ${sq(join(box.bin, t))} "$@"`);
    expect(await run('check')).toMatchObject({ result: 'ok', usedDisks: ['sdb'] });

    const clear = (apply = true) => d.run(1, 'disks', text, 'en', apply);
    const no = expect.objectContaining({ code: 'input' }) as Error;
    // Installed by someone else: what it holds may be in use for all StrataProx knows.
    expect(() => clear()).toThrow(no);
    const auto = vi.spyOn(d.auto, 'installed').mockReturnValue(true);
    expect(() => clear(false)).toThrow(no);
    const san = structuredClone(project);
    san.config.storage.primary = 'shared-block';
    expect(() => d.run(1, 'disks', serializeProject(san), 'en', true)).toThrow(no);

    const done = clear();
    const q = await asked();
    expect(q).toMatchObject({ kind: 'disks', host, id: 1 });
    expect(q.text).toContain('sdb\t40000000000\t\tS1\tzfs_member=tank');
    await d.answer(1, q.id, 'sdb');
    await done;
    expect(d.state()!.runs[0]).toMatchObject({ step: 'disks', result: 'ok', usedDisks: [] });
    expect(output()).toContain('> sdb is empty now (serial number S1).');
    expect([box.fsOf('sdb'), box.fsOf('sda3')]).toEqual(['', 'zfs_member']);

    // In a cluster whose settings it cannot read, the script itself clears nothing.
    const undo = pve('corosync.conf', `totem {\n  cluster_name: ${cluster}\n}\n`);
    await run('check');
    await clear();
    expect(d.state()!.runs[0]).toMatchObject({ step: 'disks', result: 'failed' });
    undo();
    await run('check');
    auto.mockRestore();
    for (const t of tools) rmSync(join(bin, t));
    ssh.stub(bin, 'zpool', 'echo rpool');
  });

  it('reads the server with the collector', async () => {
    const r = await run('read');
    expect(r.result).toBe('ok');
    expect(JSON.parse(r.output)).toMatchObject({ strataprox: 'collector' });
  });

  it('needs the passphrase again after a restart', async () => {
    d.close();
    d = make();
    expect(d.state()).toMatchObject({ open: false });
    expect(d.state()!.servers[0]!.fingerprint).toBe(ssh.fingerprint);
    expect(() => d.run(1, 'check', text, 'en')).toThrow(
      expect.objectContaining({ code: 'closed' }),
    );
    await expect(d.end(false)).rejects.toMatchObject({ code: 'closed' });
    await expect(d.open('something else entirely')).rejects.toMatchObject({ code: 'passphrase' });
    await d.open(PASS);
    expect(await run('check')).toMatchObject({ result: 'ok' });
  });

  it('does not connect to a server with another host key', async () => {
    const old = ssh.file('etc/ssh/ssh_host_ed25519_key');
    await ssh.stop();
    ssh.newHostKey();
    const start = () =>
      ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
    await start();
    expect(await run('check')).toMatchObject({ result: 'hostKey' });
    await ssh.stop();
    writeFileSync(join(ssh.root, 'etc/ssh/ssh_host_ed25519_key'), old, { mode: 0o600 });
    await start();
    expect(await run('check')).toMatchObject({ result: 'ok' });
  });

  it('is connected again once the block has put the key back', async () => {
    const connected = () => letsIn(d.state()!.servers[0]!, d.state()!.runs);
    const keys = ssh.file(KEYS);
    expect(connected()).toBe(true);
    writeFileSync(join(ssh.root, KEYS), `${OTHER}\n`);
    expect(await run('setup')).toMatchObject({ result: 'denied' });
    expect(connected()).toBe(false);
    writeFileSync(join(ssh.root, KEYS), keys);
    expect(await run('check')).toMatchObject({ result: 'ok' });
    expect(connected()).toBe(true);
  });

  it('waits quietly for a server on its first start, and connects it by itself', async () => {
    const letIn = () => (d as unknown as { letIn: (i: number) => Promise<unknown> }).letIn(1);
    const keys = ssh.file(KEYS);
    const before = d.state()!.runs[0]!.n;
    writeFileSync(join(ssh.root, KEYS), `${OTHER}\n`);
    expect(await letIn()).toBe(false);
    // Nobody did anything wrong, so there is no failed run to show.
    expect(d.state()!.runs[0]!.n).toBe(before);
    writeFileSync(join(ssh.root, KEYS), keys);
    expect(await letIn()).toBe(true);
    expect(d.state()!.runs[0]).toMatchObject({ n: before + 1, step: 'check', result: 'ok' });
    expect(letsIn(d.state()!.servers[0]!, d.state()!.runs)).toBe(true);
  });

  it('puts the scripts of a newer service on the server itself, once', async () => {
    const files = [`${DIR}/deploy.sh`, `root/${DEPLOY_FILENAME}`];
    const current = files.map((f) => ssh.file(f));
    const put = (change: (s: string) => string) =>
      files.forEach((f, i) => writeFileSync(join(ssh.root, f), change(current[i]!)));
    /** The service of a newer version, which has not seen the servers yet. */
    const newer = async () => {
      const file = join(data, 'deploy/deployment.json');
      const stored = JSON.parse(readFileSync(file, 'utf8')) as { servers: { script?: string }[] };
      for (const s of stored.servers) delete s.script;
      writeFileSync(file, JSON.stringify(stored));
      d.close();
      d = make();
      await d.open(PASS);
    };
    const older = (s: string) => s.replace('# Started by', '# Older.\n# Started by');

    put(older);
    await newer();
    expect(await run('check')).toMatchObject({ result: 'ok' });
    expect(files.map((f) => ssh.file(f))).toEqual(current);
    // Only once: then the service knows the server has them.
    put(older);
    expect(await run('check')).toMatchObject({ result: 'ok' });
    expect(ssh.file(files[0]!)).toContain('# Older.');

    // A script from before `update`: the block has to run there once more.
    put((s) => s.replace('|update)', ')'));
    await newer();
    expect(await run('check')).toMatchObject({ result: 'outdated' });
    put((s) => s);
    expect(await run('check')).toMatchObject({ result: 'ok' });
  });

  it('refuses anything else as newer scripts', () => {
    const update = (input: string) =>
      spawnSync('bash', [join(ssh.root, DIR, 'deploy.sh')], {
        env: { ...env(), SSH_ORIGINAL_COMMAND: `update ${host}` },
        encoding: 'utf8',
        input,
      });
    const before = ssh.file(`${DIR}/deploy.sh`);
    for (const input of ['', 'echo hello\n', "x <<'STRATAPROX_BOUND'\necho hi\nSTRATAPROX_BOUND\n"])
      expect(update(input)).toMatchObject({
        status: 2,
        stderr: 'No script of StrataProx arrived.\n',
      });
    expect(ssh.file(`${DIR}/deploy.sh`)).toBe(before);
    expect(existsSync(join(ssh.root, DIR, 'deploy.sh.new'))).toBe(false);
  });

  it('can be ended while a script on a server that is gone is still marked as running', async () => {
    d.close();
    const file = join(data, 'deploy/deployment.json');
    const saved = readFileSync(file, 'utf8');
    const stored = JSON.parse(saved) as { runs: Record<string, unknown>[] };
    const last = stored.runs.at(-1)!;
    stored.runs.push({ ...last, n: Number(last.n) + 1, apply: true, end: null, result: null });
    writeFileSync(file, JSON.stringify(stored));
    d = make();
    await d.open(PASS);
    await ssh.stop();
    expect(d.state()!.runs.at(-1)).toMatchObject({ end: null });
    // The server never answers; ending stops following and leaves only it to the forced end.
    expect(await d.end(false)).toEqual([expect.stringMatching(new RegExp(`^${host} \\(.+\\)$`))]);
    expect(d.state()!.runs.at(-1)).toMatchObject({ result: 'lost' });
    // Back as it was, for the tests below.
    d.close();
    writeFileSync(file, saved);
    d = make();
    await d.open(PASS);
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
  });

  it('leaves the key that only reads, when asked to, and no other', async () => {
    // Real ones again: a test above replaced them.
    const tools = ['install', 'mkdir', 'cp'].filter((c) => existsSync(join(bin, c)));
    const stubs = tools.map((c) => readFileSync(join(bin, c)));
    for (const c of tools) rmSync(join(bin, c));
    const servers = new Servers(data, () => undefined);
    const r = await d.letRead(servers.readerBlock());
    if ('output' in r) throw new Error(r.output);
    expect(r.address).toBe(d.state()!.servers[0]!.address);
    const lines = ssh.file(KEYS).split('\n');
    expect(lines.filter((l) => l.endsWith('strataprox-read'))).toHaveLength(1);
    expect(lines.filter((l) => l.endsWith('strataprox-deploy'))).toHaveLength(1);
    const made = servers.letIn(r.address, r.hostKey);
    const { fingerprint } = d.state()!.servers[0]!;
    expect(servers.state().servers).toMatchObject([{ id: made.id, fingerprint }]);
    // Set up once more it is the same connection.
    expect(servers.letIn(r.address, r.hostKey).id).toBe(made.id);
    expect(await d.letRead('echo no; exit 1')).toEqual({ output: 'no\n' });
    // As it was, for the test below.
    const removal = readerRemoval();
    spawnSync('bash', { input: removal, env: env() });
    expect(ssh.file(KEYS)).not.toContain('strataprox-read');
    tools.forEach((c, i) => writeFileSync(join(bin, c), stubs[i]!, { mode: 0o755 }));
  });

  it('keeps the deployment when the key cannot be removed, then removes it', async () => {
    await ssh.stop();
    expect(await d.end(false)).toEqual([expect.stringMatching(new RegExp(`^${host} \\(.+\\)$`))]);
    expect(d.state()).not.toBeNull();
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
    // As in the script on a server, where the path in the key is the real one.
    writeFileSync(
      join(ssh.root, DIR, 'deploy.sh'),
      ssh.file(`${DIR}/deploy.sh`).replace(/^MARK=.*$/m, 'MARK=strataprox-deploy'),
    );
    expect(await d.end(false)).toEqual([]);
    expect(d.state()).toBeNull();
    expect(ssh.file(KEYS)).toBe(`${OTHER}\n`);
    expect(existsSync(join(ssh.root, DIR))).toBe(false);
    expect(existsSync(join(data, 'deploy/deployment.json'))).toBe(false);
    expect(existsSync(join(data, 'deploy/agent'))).toBe(false);
    expect(log.join('\n')).not.toContain(PASS);
  });
});

/** Two servers that become a cluster, each a real SSH server on this computer. */
describe.skipIf(!SSHD)('joining over SSH', { timeout: 60_000 }, () => {
  const dir = mkdtempSync('/tmp/spx-');
  const project = createDefaultProject();
  const network = planNetwork(project.config);
  const nodes = allNodes(project.config).slice(0, 2);
  const cluster = project.config.cluster.clusterName;
  const text = serializeProject(project);
  const servers = nodes.map((n, i) => {
    const ssh = new SshServer(join(dir, n.hostname), PORT + 1 + i);
    const bin = join(dir, `bin${i}`);
    return { ssh, bin, host: n.hostname, address: roleIp(network, 'management', n)! };
  });
  const conf = (root: string) => join(root, 'etc/pve/corosync.conf');
  const d = new ProjectDeployment(join(join(dir, 'deploy'), 'data'), () => undefined, {
    user: userInfo().username,
    reach: (a) => `127.0.0.1:${servers.find((s) => s.address === a)!.ssh.port}`,
  });

  beforeAll(async () => {
    await d.create(text, PASS);
    const { publicKey, servers: all } = d.state()!;
    const block = deployScript({ publicKey, cluster, hosts: all.map((s) => s.hostname) });
    for (const { ssh, bin, host } of servers) {
      mkdirSync(join(ssh.root, 'etc/pve/nodes', host), { recursive: true });
      ssh.stub(bin, 'hostname', `echo ${host}`);
      ssh.stub(bin, 'flock', 'exit 0');
      ssh.stub(bin, 'timeout', 'shift; exec "$@"');
      ssh.stub(bin, 'setsid', `exec perl -e 'use POSIX; POSIX::setsid(); exec @ARGV' "$@"`);
      ssh.stub(bin, 'zpool', 'echo rpool');
      ssh.stub(bin, 'vgs', 'echo "  pve"');
      ssh.stub(
        bin,
        'pvecm',
        `case "$1" in
  add) echo "$*" > ${sq(join(dir, 'added'))}; printf 'totem {\n  cluster_name: ${cluster}\n}\n' > ${sq(conf(ssh.root))} ;;
  status) [ -e ${sq(conf(ssh.root))} ] || exit 2; echo "Name:             ${cluster}"; echo "Quorate:          Yes" ;;
esac`,
      );
      const env = { STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` };
      const r = spawnSync('bash', { input: block, env: { ...process.env, ...env } });
      expect(r.status).toBe(0);
      writeFileSync(
        join(ssh.root, KEYS),
        ssh.file(KEYS).replaceAll(`command="/${DIR}`, `command="${ssh.root}/${DIR}`),
      );
      await ssh.start(env);
    }
    for (const n of nodes) d.connect(n.index, (await d.scan(n.index)).hostKey);
  });
  afterAll(async () => {
    d.close();
    for (const { ssh } of servers) await ssh.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('lets a server join without a password, trusting only the confirmed host key', async () => {
    const [one, two] = servers as [(typeof servers)[0], (typeof servers)[0]];
    expect(() => d.run(1, 'join', text, 'en', true)).toThrow();
    writeFileSync(conf(one.ssh.root), `totem {\n  cluster_name: ${cluster}\n}\n`);
    for (let i = 0; i < 2; i++) {
      await d.run(2, 'join', text, 'en', true);
      const r = d.state()!.runs[0]!;
      expect(`${r.result} ${r.detail} ${d.output(r.n, 0).toString('utf8')}`).toContain(
        `ok  ${i ? 'Waiting' : '> pvecm add'}`,
      );
    }
    expect(readFileSync(join(dir, 'added'), 'utf8')).toMatch(
      new RegExp(`^add ${one.address} --use_ssh --link0 `),
    );
    const key = two.ssh.file('root/.ssh/id_rsa.pub').split(' ').slice(0, 2).join(' ');
    expect(one.ssh.file(KEYS).split(key)).toHaveLength(2);
    const hostKey = one.ssh.file('etc/ssh/ssh_host_ed25519_key.pub').split(' ').slice(0, 2);
    expect(two.ssh.file('root/.ssh/known_hosts')).toBe(`${one.address} ${hostKey.join(' ')}\n`);
  });

  it('waits when the first server is just being read, instead of giving up', async () => {
    const [one] = servers as [(typeof servers)[0]];
    const tries = join(dir, 'tries');
    // Somebody else holds the lock the first time.
    one.ssh.stub(one.bin, 'flock', `echo x >> ${sq(tries)}; [ "$(wc -l < ${sq(tries)})" -gt 1 ]`);
    await d.run(2, 'join', text, 'en', true);
    one.ssh.stub(one.bin, 'flock', 'exit 0');
    expect(d.state()!.runs[0]!.result).toBe('ok');
    expect(readFileSync(tries, 'utf8').split('x').length - 1).toBeGreaterThan(1);
  });

  it('cleans up every server before the shared key goes', async () => {
    const [one, two] = servers as [(typeof servers)[0], (typeof servers)[0]];
    await one.ssh.stop();
    expect(await d.end(false)).toEqual([expect.stringContaining(one.host)]);
    expect(existsSync(join(two.ssh.root, DIR))).toBe(false);
    expect(two.ssh.file(KEYS)).toContain('strataprox-deploy');
    await one.ssh.start({ STRATAPROX_ROOT: one.ssh.root, PATH: `${one.bin}:${process.env.PATH}` });
    // The second one answers that its script is gone.
    expect(await d.end(false)).toEqual([]);
    expect(existsSync(join(one.ssh.root, DIR))).toBe(false);
  });
});

/**
 * On a server STRATAPROX_ROOT is not set, which the tests above cannot show. Here the paths in
 * the scripts themselves are moved instead.
 */
describe('removing the keys as on a real server', () => {
  const publicKey = newSshKey().publicKey;
  const deploy = deployScript({ publicKey, cluster: 'lab', hosts: ['pve1'] });
  const setUp = (code: string) => {
    const root = mkdtempSync('/tmp/spx-');
    const bin = join(root, 'bin');
    const stubs = new SshServer(join(root, 'unused'), 1);
    stubs.stub(bin, 'id', 'echo 0');
    stubs.stub(bin, 'hostname', 'echo pve1');
    stubs.stub(bin, 'flock', 'exit 0');
    stubs.stub(bin, 'zpool', 'echo rpool');
    stubs.stub(bin, 'vgs', 'echo "  pve"');
    for (const d of ['root/.ssh', 'etc/ssh', 'etc/pve/nodes/pve1'])
      mkdirSync(join(root, d), { recursive: true });
    writeFileSync(join(root, KEYS), `${OTHER}\n`);
    const pub = readFileSync(join(root, 'unused/etc/ssh/ssh_host_ed25519_key.pub'));
    writeFileSync(join(root, 'etc/ssh/ssh_host_ed25519_key.pub'), pub);
    const env: NodeJS.ProcessEnv = { ...process.env, PATH: `${bin}:${process.env.PATH}` };
    delete env.STRATAPROX_ROOT;
    const moved = code
      .replace(
        /(^|[^A-Za-z0-9/.])\/(usr\/local\/lib|root|etc\/(?:ssh|pve|corosync))\//gm,
        (_, before: string, path: string) => `${before}${root}/${path}/`,
      )
      .replace(
        /(\$ROOT"?|:-\})\/(root|etc|var)\//g,
        (_, v: string, path: string) => `${v}${root}/${path}/`,
      );
    const run = (args: string[], more = {}, input = '') =>
      spawnSync('bash', args, { env: { ...env, ...more }, encoding: 'utf8', input });
    const installed = run([], {}, moved);
    expect(`${installed.status} ${installed.stderr}`).toBe('0 ');
    expect(readFileSync(join(root, KEYS), 'utf8').split('\n')).toHaveLength(3);
    const left = () => ({
      keys: readFileSync(join(root, KEYS), 'utf8'),
      files: ['usr/local/lib/strataprox', 'usr/local/lib/strataprox-deploy']
        .concat(['root/strataprox-deploy.sh', 'root/strataprox-reader.sh'])
        .filter((f) => existsSync(join(root, f))),
    });
    return { root, run, left, done: () => rmSync(root, { recursive: true, force: true }) };
  };
  const clean = { keys: `${OTHER}\n`, files: [] };

  for (const [name, code, file] of [
    ['deploy key', deploy, 'strataprox-deploy.sh'],
    ['read key', readerScript(publicKey), 'strataprox-reader.sh'],
  ] as const)
    it(`${name}: --remove leaves nothing behind`, () => {
      const s = setUp(code);
      const r = s.run([join(s.root, 'root', file), '--remove']);
      expect(`${r.status} ${r.stderr}`).toBe('0 ');
      expect(s.left()).toEqual(clean);
      s.done();
    });

  it('deploy key: so does the app, which leaves the shared key to the last server', () => {
    for (const [step, joined] of [
      ['remove', false],
      ['clean', false],
      ['clean', true],
    ] as const) {
      const s = setUp(deploy);
      if (joined)
        writeFileSync(join(s.root, 'etc/pve/corosync.conf'), 'totem {\n  cluster_name: lab\n}\n');
      const r = s.run([join(s.root, DIR, 'deploy.sh')], { SSH_ORIGINAL_COMMAND: `${step} pve1` });
      expect(`${r.status} ${r.stderr}`).toBe('0 ');
      expect(s.left().files).toEqual([]);
      expect(s.left().keys.includes('strataprox-deploy')).toBe(joined);
      s.done();
    }
  });
});

describe('questions of a script', () => {
  const b64 = (t: string) => Buffer.from(t).toString('base64');
  it('carry the server whose disks are erased, and a tag the service may answer itself', () => {
    expect(questionIn(`4 erase:pve2 ${b64('Erase?')}`)).toEqual({
      ...{ id: 4, kind: 'erase', host: 'pve2', text: 'Erase?' },
    });
    expect(questionIn(`7 secret@pbs-secret ${b64('pbs1: secret:')}`)).toEqual({
      ...{ id: 7, kind: 'secret', host: '', tag: 'pbs-secret', text: 'pbs1: secret:' },
    });
    expect(questionIn(`1 disks:pve1 ${b64('sdb')}`)).toMatchObject({ kind: 'disks', host: 'pve1' });
    expect(questionIn('7 secret@PBS x')).toBeNull();
    // The firewall goes off again by itself: the page says how long there is left, then that it did.
    const keep = { ...questionIn(`9 confirm@firewall ${b64('On?')}`)!, at: '2026-12-27T10:00:00.000Z' }; // prettier-ignore
    expect(keep).toMatchObject({ kind: 'confirm', tag: 'firewall', text: 'On?' });
    const after = (s: number) => withTime(keep, Date.parse(keep.at) + s * 1000).left;
    expect([after(0), after(60), after(300), after(3600)]).toEqual([285, 225, 0, 0]);
    expect(withTime({ ...keep, tag: 'osd' }).left).toBeUndefined();
  });
});

describe('the key on the backup server', () => {
  const publicKey = newSshKey().publicKey;
  const block = deployScript({ kind: 'pbs', publicKey, cluster: '', hosts: ['pbs1'] });
  const setUp = (pbs = true) => {
    const root = mkdtempSync('/tmp/spx-');
    const bin = join(root, 'bin');
    const stubs = new SshServer(join(root, 'unused'), 1);
    stubs.stub(bin, 'hostname', 'echo pbs1');
    stubs.stub(bin, 'flock', 'exit 0');
    if (pbs)
      stubs.stub(
        bin,
        'proxmox-backup-manager',
        `case "$1" in
  versions) echo 'proxmox-backup-server 4.1.0' ;;
  datastore) printf '[%s]' "$(cat ${sq(join(root, 'stores'))} 2>/dev/null)" ;;
esac`,
      );
    for (const d of ['root/.ssh', 'etc/ssh']) mkdirSync(join(root, d), { recursive: true });
    const pub = readFileSync(join(root, 'unused/etc/ssh/ssh_host_ed25519_key.pub'));
    writeFileSync(join(root, 'etc/ssh/ssh_host_ed25519_key.pub'), pub);
    const env = { ...process.env, PATH: `${bin}:/usr/bin:/bin`, STRATAPROX_ROOT: root };
    const run = (args: string[], more = {}, input = '') =>
      spawnSync('bash', args, { env: { ...env, ...more }, encoding: 'utf8', input });
    const bound = (command: string) =>
      run([join(root, DIR, 'deploy.sh')], { SSH_ORIGINAL_COMMAND: command });
    return { root, run, bound, done: () => rmSync(root, { recursive: true, force: true }) };
  };

  it('goes only onto a Proxmox Backup Server with no other datastore', () => {
    let s = setUp(false);
    let r = s.run([], {}, block);
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('This is no Proxmox Backup Server.');
    s.done();
    s = setUp();
    writeFileSync(join(s.root, 'stores'), '{"name": "old", "path": "/mnt/old"}');
    r = s.run([], {}, block);
    expect(r.status).toBe(4);
    expect(r.stderr).toContain('other datastores already: old');
    writeFileSync(join(s.root, 'stores'), '{"name": "store1"}');
    r = s.run([], {}, block);
    expect(`${r.status} ${r.stderr}`).toBe('0 ');
    expect(readFileSync(join(s.root, KEYS), 'utf8')).toContain('strataprox-deploy');
    s.done();
  });

  it('checks no name when the plan gives the backup server none', () => {
    const s = setUp();
    const unnamed = deployScript({ kind: 'pbs', publicKey, cluster: '', hosts: [] });
    expect(`${s.run([], {}, unnamed).status}`).toBe('0');
    expect(s.bound('check backup').stdout).toContain('has no datastore besides store1.');
    s.done();
  });

  it('only checks and runs scripts there, and hands over what a run kept, once', () => {
    const s = setUp();
    expect(s.run([], {}, block).status).toBe(0);
    expect(s.bound('read pbs1').stderr).toContain('This key cannot do that.');
    expect(s.bound('show-key pbs1').stderr).toContain('This key cannot do that.');
    const check = s.bound('check pbs1');
    expect(check.status).toBe(0);
    expect(check.stdout).toContain('pbs1 has no datastore besides store1.');
    const run = join(s.root, DIR, 'run');
    mkdirSync(run);
    writeFileSync(join(run, 'id'), '0123456789abcdef\n');
    writeFileSync(join(run, 'hand-over'), 'secret abc\nfingerprint aa:bb\n');
    expect(s.bound('hand-over pbs1 fedcba9876543210').status).toBe(5);
    expect(s.bound('hand-over pbs1 0123456789abcdef').stdout).toBe(
      'secret abc\nfingerprint aa:bb\n',
    );
    expect(s.bound('hand-over pbs1 0123456789abcdef').stdout).toBe('');
    // A datastore made since then by someone else stops every step.
    writeFileSync(join(s.root, 'stores'), '{"name":"store1"},{"name":"other"}');
    // Unless it is the planned one: that of an imported cluster has a name of its own.
    writeFileSync(
      join(s.root, 'named'),
      deployScript({ kind: 'pbs', publicKey, cluster: '', hosts: ['pbs1'], store: 'other' }),
    );
    expect(s.run([join(s.root, 'named')]).stderr).toContain('other datastores already: store1');
    const refused = s.bound('check pbs1');
    expect(refused.status).toBe(4);
    expect(refused.stderr).toContain('strataprox-refused datastore other');
    s.done();
  });
});

/** The backup server's script from the app, against a real SSH server on this computer. */
describe.skipIf(!SSHD)('setting up the backup server over SSH', { timeout: 60_000 }, () => {
  const dir = mkdtempSync('/tmp/spx-');
  const ssh = new SshServer(join(dir, 'server'), PORT + 1);
  const data = join(dir, 'data');
  const log: string[] = [];
  const project = createDefaultProject();
  project.config.backup.pbsAddress = '192.0.2.50';
  project.config.backup.repository = 'no-subscription';
  // The plan names it only with {type} in the name pattern.
  project.config.network.naming.pattern = 'lab-{type}-##';
  const host = deviceName(project.config, 'pbs')!;
  const text = serializeProject(project);
  const d = new ProjectDeployment(join(data, 'deploy'), (l) => log.push(l), {
    user: userInfo().username,
    reach: () => `127.0.0.1:${PORT + 1}`,
  });
  const bin = join(dir, 'bin');
  const db = join(dir, 'db');

  beforeAll(async () => {
    mkdirSync(join(ssh.root, 'root/.ssh'), { recursive: true });
    mkdirSync(join(ssh.root, 'etc/apt/sources.list.d'), { recursive: true });
    writeFileSync(join(ssh.root, 'etc/os-release'), 'VERSION_CODENAME=trixie\n');
    ssh.stub(bin, 'hostname', `echo ${host}`);
    ssh.stub(bin, 'flock', 'exit 0');
    ssh.stub(bin, 'timeout', 'shift; exec "$@"');
    ssh.stub(bin, 'setsid', `exec perl -e 'use POSIX; POSIX::setsid(); exec @ARGV' "$@"`);
    ssh.stub(bin, 'id', 'echo 0');
    ssh.stub(bin, 'mountpoint', 'exit 0');
    ssh.stub(bin, 'apt-get', 'exit 0');
    ssh.stub(
      bin,
      'proxmox-backup-manager',
      `S=${sq(db)}
list() { printf '['; grep "^$1 " "$S" 2>/dev/null | cut -d' ' -f2- | paste -sd, -; printf ']'; }
case "$1 $2" in
  "cert info") echo "Fingerprint (sha256): aa:bb:cc"; exit 0 ;;
  "user list-tokens") list "token-$3"; exit 0 ;;
  "datastore show") exit 0 ;;
  *" list") list "$1"; exit 0 ;;
  "user generate-token") printf 'Result: {\\n  "tokenid": "%s!%s",\\n  "value": "t0ken-s3cret"\\n}\\n' "$3" "$4"
    echo "token-$3 {\\"tokenid\\":\\"$3!$4\\"}" >> "$S"; exit 0 ;;
esac
case "$1 $2" in
  "user create") echo "user {\\"userid\\":\\"$3\\"}" ;;
  "acl update") echo "acl {\\"path\\":\\"$3\\",\\"roleid\\":\\"$4\\",\\"ugid\\":\\"$6\\"}" ;;
  *-job" create") echo "$1 {\\"id\\":\\"$3\\"}" ;;
  *" create") echo "$1 {\\"name\\":\\"$3\\"}" ;;
esac >> "$S"`,
    );
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
  });
  afterAll(async () => {
    d.close();
    await ssh.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('connects it, runs its script, and keeps its token only in memory', async () => {
    await d.create(text, PASS);
    const state = d.state()!;
    expect(state.backup).toMatchObject({ index: BACKUP_SERVER, hostname: host });
    const found = await d.scan(BACKUP_SERVER);
    d.connect(BACKUP_SERVER, found.hostKey);
    const block = deployScript({
      kind: 'pbs',
      publicKey: state.publicKey,
      cluster: '',
      hosts: [host],
    });
    const env = { ...process.env, STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` };
    expect(spawnSync('bash', [], { env, input: block, encoding: 'utf8' }).status).toBe(0);
    writeFileSync(
      join(ssh.root, KEYS),
      ssh.file(KEYS).replaceAll(`command="/${DIR}`, `command="${ssh.root}/${DIR}`),
    );
    // Only its own steps.
    expect(() => d.run(BACKUP_SERVER, 'setup', text, 'en')).toThrow();
    expect(() => d.run(1, 'backup', text, 'en')).toThrow();

    const step = async (id: DeployStep, apply = false) => {
      await d.run(BACKUP_SERVER, id, text, 'en', apply);
      for (let i = 0; i < 400 && !d.state()!.runs[0]!.end; i++)
        await new Promise((f) => setTimeout(f, 25));
      const r = d.state()!.runs[0]!;
      return { ...r, output: d.output(r.n, 0).toString('utf8') };
    };
    expect(await step('check')).toMatchObject({ result: 'ok' });
    const dry = await step('backup');
    expect(dry).toMatchObject({ result: 'ok', apply: false });
    expect(dry.output).toContain('would run: proxmox-backup-manager datastore create store1');
    const applied = await step('backup', true);
    expect(applied).toMatchObject({ result: 'ok', apply: true });
    expect(applied.output).toContain('The app hands its secret to the cluster script');

    const carried = (d as unknown as { carried: { secret?: string; fingerprint?: string } })
      .carried;
    expect(carried).toEqual({ secret: 't0ken-s3cret', fingerprint: 'aa:bb:cc' });
    expect(applied.output).not.toContain('t0ken-s3cret');
    expect(log.join('\n')).not.toContain('t0ken-s3cret');
    expect(readFileSync(join(data, 'deploy/deployment.json'), 'utf8')).not.toContain('t0ken');
    // Handed over once: nothing is left on the server.
    expect(existsSync(join(ssh.root, DIR, 'run/hand-over'))).toBe(false);

    // The backup server is cleaned up with the others when the deployment ends.
    expect(await d.end(false)).toEqual([]);
    expect(existsSync(join(ssh.root, DIR))).toBe(false);
    expect(log).toContain('Deployment ended, its key is deleted');
  });
});

describe('the block for the QDevice witness', () => {
  const key = `ssh-rsa ${'B'.repeat(80)}`;
  it('installs corosync-qnetd and lets the first server in, once', () => {
    const root = mkdtempSync('/tmp/spx-');
    const bin = join(root, 'bin');
    const stubs = new SshServer(join(root, 'unused'), 1);
    stubs.stub(bin, 'hostname', 'echo witness');
    stubs.stub(bin, 'dpkg', `[ -e ${sq(join(root, 'qnetd'))} ]`);
    stubs.stub(
      bin,
      'apt-get',
      `echo "$*" >> ${sq(join(root, 'apt'))}; touch ${sq(join(root, 'qnetd'))}`,
    );
    mkdirSync(join(root, 'root/.ssh'), { recursive: true });
    writeFileSync(join(root, KEYS), OTHER);
    const run = () =>
      spawnSync('bash', [], {
        input: witnessScript(key, 'lab'),
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}:/usr/bin:/bin`, STRATAPROX_ROOT: root },
      });
    for (let i = 0; i < 2; i++) {
      const r = run();
      expect(`${r.status} ${r.stderr}`).toBe('0 ');
      expect(r.stdout).toContain('witness is ready to be the QDevice of lab.');
    }
    expect(readFileSync(join(root, 'apt'), 'utf8')).toBe('update\ninstall -y corosync-qnetd\n');
    expect(readFileSync(join(root, KEYS), 'utf8')).toBe(`${OTHER}\n${key} strataprox-qdevice\n`);
    rmSync(root, { recursive: true, force: true });
    expect(() => witnessScript('ssh-rsa x; rm -rf /', 'lab')).toThrow();
    expect(() => witnessScript(key, "lab'; id")).toThrow();
  });
});

/** The QDevice from the app: the first server and the witness are one SSH server here. */
describe.skipIf(!SSHD)('preparing the QDevice witness over SSH', { timeout: 60_000 }, () => {
  const dir = mkdtempSync('/tmp/spx-');
  const ssh = new SshServer(join(dir, 'server'), PORT + 2);
  const data = join(dir, 'data');
  const project = createDefaultProject();
  project.config.cluster.nodeCount = 2;
  project.config.cluster.qdevice = 'available';
  project.config.cluster.qdeviceAddress = '192.0.2.60';
  const host = allNodes(project.config)[0]!.hostname;
  const text = serializeProject(project);
  const d = new ProjectDeployment(join(data, 'deploy'), () => undefined, {
    user: userInfo().username,
    reach: () => `127.0.0.1:${PORT + 2}`,
  });
  const bin = join(dir, 'bin');
  const env = () => ({
    ...process.env,
    STRATAPROX_ROOT: ssh.root,
    PATH: `${bin}:${process.env.PATH}`,
  });

  beforeAll(async () => {
    mkdirSync(join(ssh.root, 'root/.ssh'), { recursive: true });
    mkdirSync(join(ssh.root, 'etc/pve/nodes', host), { recursive: true });
    ssh.stub(bin, 'hostname', `echo ${host}`);
    ssh.stub(bin, 'flock', 'exit 0');
    ssh.stub(bin, 'zpool', 'echo rpool');
    ssh.stub(bin, 'vgs', 'echo "  pve"');
    await ssh.start({ STRATAPROX_ROOT: ssh.root, PATH: `${bin}:${process.env.PATH}` });
  });
  afterAll(async () => {
    d.close();
    await ssh.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  it('gives the witness the first server key, and the cluster script its host key', async () => {
    await d.create(text, PASS);
    const state = d.state()!;
    expect(state.witness).toMatchObject({ index: QDEVICE_SERVER, address: '192.0.2.60' });
    const block = deployScript({
      publicKey: state.publicKey,
      cluster: state.cluster,
      hosts: state.servers.map((s) => s.hostname),
    });
    expect(spawnSync('bash', [], { env: env(), input: block, encoding: 'utf8' }).status).toBe(0);
    writeFileSync(
      join(ssh.root, KEYS),
      ssh.file(KEYS).replaceAll(`command="/${DIR}`, `command="${ssh.root}/${DIR}`),
    );
    const found = await d.scan(1);
    d.connect(1, found.hostKey);
    d.connect(QDEVICE_SERVER, (await d.scan(QDEVICE_SERVER)).hostKey);
    expect(() => d.run(QDEVICE_SERVER, 'check', text, 'en')).toThrow();

    const cluster = () =>
      (d as unknown as { script: (...a: unknown[]) => string }).script('cluster', 1, text, 'en');
    expect(cluster()).not.toContain(found.hostKey);
    const witness = await d.witnessBlock();
    const firstKey = readFileSync(join(ssh.root, 'root/.ssh/id_rsa.pub'), 'utf8')
      .split(' ')
      .slice(0, 2)
      .join(' ');
    expect(witness).toContain(`KEY='${firstKey}'`);
    d.witnessReady();
    expect(d.state()!.witness).toMatchObject({ prepared: true });
    expect(cluster()).toContain(`WITNESS_KEY='${found.hostKey}'`);

    // What it got from the design is kept, without the key and the reads. Nothing runs here.
    const still = d as unknown as Record<'refresh' | 'show', () => Promise<unknown>>;
    still.refresh = () => Promise.resolve(null);
    still.show = () => Promise.resolve({ code: 1, output: '' });
    await d.run(1, 'cluster', text, 'de');
    const [run] = d.state()!.runs;
    expect(run).toMatchObject({
      step: 'cluster',
      designHash: scriptOfDesign(plannedIn(text).project.config, 'cluster'),
    });
    expect(run!.scriptHash).toBeUndefined();
  });
});

describe('a deployment of a project the service keeps', () => {
  it('forgets what was done on a server that was installed anew', async () => {
    const dir = mkdtempSync('/tmp/spx-');
    const d = new ProjectDeployment(join(dir, 'deploy'), () => undefined);
    try {
      await d.create(serializeProject(createDefaultProject()), 'a long enough passphrase');
      const key = (end: string) =>
        `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIGVnTHZxbnB0c0RwZ3l3eE9qSmJ3cUJ6bVZ0dGx3e${end}`;
      d.connect(1, key('Uo'));
      const { stored } = d as unknown as {
        stored: { lastRun?: number; runs: Partial<DeployRun>[] };
      };
      stored.runs = [2, 1].map((n) => ({ n, server: n, step: 'setup', end: 'x', result: 'ok' }));
      // The same key again changes nothing.
      d.connect(1, key('Uo'));
      expect(stored.runs).toHaveLength(2);
      d.connect(1, key('Vo'));
      expect(stored.runs.map((r) => r.server)).toEqual([2]);
      // No number is given twice.
      expect(stored.lastRun).toBe(2);
    } finally {
      d.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('makes its scripts from the stored copy, not from what a page sends', async () => {
    const dir = mkdtempSync('/tmp/spx-');
    const projects = new Projects(dir);
    const stored = createDefaultProject();
    stored.config.cluster.clusterName = 'stored';
    const id = crypto.randomUUID();
    projects.save(id, null, serializeProject(stored));
    const sent = structuredClone(stored);
    sent.config.cluster.clusterName = 'elsewhere';
    const d = new ProjectDeployment(join(join(dir, 'deploy'), 'data'), () => undefined, {
      projects,
    });
    await d.create(serializeProject(sent), PASS, id);
    expect(d.state()).toMatchObject({ projectId: id, cluster: 'stored' });
    // Changed elsewhere: the next step follows the stored copy.
    expect(() => d.run(1, 'setup', serializeProject(stored), 'en')).not.toThrow(
      expect.objectContaining({ code: 'differs' }),
    );
    d.close();
    rmSync(dir, { recursive: true, force: true });
  });
});

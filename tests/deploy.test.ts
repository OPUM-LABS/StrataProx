/// <reference types="node" />
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Deployments } from '../service/deploy.ts';
import { newSshKey, seal, unseal } from '../service/seal.ts';
import { deployScript } from '../src/engine/deployScript.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import { letsIn, type DeployRun, type DeployStep } from '../src/lib/serviceTypes.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SSHD, SshServer } from './sshServer.ts';

const PASS = 'a long enough passphrase';
const PORT = 40_000 + (process.pid % 20_000);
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
    new Deployments(data, (l) => log.push(l), {
      user: userInfo().username,
      reach: () => `127.0.0.1:${PORT}`,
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
    expect(await run('check')).toMatchObject({ result: 'ok' });
    undo();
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
    for (const c of ['id', `apply ${host}`, `dry-run ${host} --apply`, `check ${host};id`, '']) {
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

  it('keeps the deployment when the key cannot be removed, then removes it', async () => {
    await ssh.stop();
    expect(await d.end(false)).toEqual([host]);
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

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { renderSetupScript, sq } from '../src/engine/setupScript.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = new Date('2026-12-17T12:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;
const hasBash = spawnSync('bash', ['-c', 'true']).status === 0;
const dir = mkdtempSync(join(tmpdir(), 'strataprox-script-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function script(config: ProjectConfig, node = 1, locale: 'en' | 'de' = 'en') {
  const plan = planNetwork(config);
  return renderSetupScript(config, plan, allNodes(config)[node - 1]!, locale);
}

function run(code: string, args: string[]) {
  const file = join(dir, `s${Math.random().toString(36).slice(2)}.sh`);
  writeFileSync(file, code);
  return spawnSync('bash', [file, ...args], { encoding: 'utf8', input: '' });
}

describe('setup script', SCRIPT_TEST, () => {
  it('quotes values for bash', () => {
    expect(sq("it's")).toBe(`'it'\\''s'`);
  });

  for (const s of SAMPLES) {
    for (const locale of ['en', 'de'] as const) {
      it.runIf(hasBash)(`${s.id} (${locale}): is valid bash on every server`, () => {
        const config = s.build(NOW).config;
        for (const n of allNodes(config)) {
          const r = spawnSync('bash', ['-n'], {
            input: script(config, n.index, locale).code,
            encoding: 'utf8',
          });
          expect(r.stderr).toBe('');
          expect(r.status).toBe(0);
        }
      });
    }
  }

  it('writes this server’s own interfaces file and is named after it', () => {
    const config = sample('ceph-3-node');
    const s = script(config, 2);
    expect(s.filename).toBe(`${allNodes(config)[1]!.hostname}.sh`.replace(/^/, 'strataprox-'));
    expect(s.code).toContain(`HOST='${allNodes(config)[1]!.hostname}'`);
    expect(s.code).toContain("put_file /etc/network/interfaces <<'STRATAPROX_EOF'");
    expect(s.covers).toEqual(expect.arrayContaining(['network.hosts', 'network.deploy']));
  });

  it('uses deb822 sources on PVE 9 and one-line lists on PVE 8', () => {
    const nine = sample('ceph-3-node');
    nine.meta.pveVersion = 9;
    nine.backup.repository = 'no-subscription';
    const s9 = script(nine).code;
    expect(s9).toContain('/etc/apt/sources.list.d/proxmox.sources');
    expect(s9).toContain('Suites: trixie');
    expect(s9).toContain('/etc/apt/sources.list.d/ceph.sources');

    const eight = sample('ceph-3-node');
    eight.meta.pveVersion = 8;
    eight.backup.repository = 'no-subscription';
    const s8 = script(eight).code;
    expect(s8).toContain('pve-no-subscription.list');
    expect(s8).toContain('bookworm pve-no-subscription');
    expect(s8).not.toContain('.sources <<');
  });

  it('leaves the repositories alone with a subscription', () => {
    const config = sample('ceph-3-node');
    config.backup.repository = 'enterprise';
    const s = script(config);
    expect(s.code).not.toContain('put_file /etc/apt');
    expect(s.covers).not.toContain('repos.configure');
  });

  it('adds FRR on PVE 8 meshes only', () => {
    const mesh = sample('mesh-3-node');
    mesh.meta.pveVersion = 8;
    expect(script(mesh).covers).toContain('network.mesh');
    expect(script(mesh).code).toContain('/etc/frr/frr.conf');
    mesh.meta.pveVersion = 9;
    expect(script(mesh).code).not.toContain('/etc/frr/frr.conf');
  });

  it('skips /etc/hosts on a single server', () => {
    const s = script(sample('standalone'));
    expect(s.covers).not.toContain('network.hosts');
    expect(s.code).not.toContain('ensure_host ');
  });

  it.runIf(hasBash)('dry run shows the changes, writes nothing and exits 0', () => {
    const r = run(script(sample('ceph-3-node')).code, ['--force']);
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('~ /etc/network/interfaces: would change');
    expect(r.stdout).toContain('> would run: ifreload -a');
    expect(r.stdout).toContain('Dry run: nothing is written.');
  });

  it.runIf(hasBash)('rejects unknown options and prints the usage', () => {
    const r = run(script(sample('standalone')).code, ['--nope']);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('Unknown option: --nope');
    expect(r.stderr).toContain('--apply');
  });

  it.runIf(hasBash)('refuses another host without --force', () => {
    const r = run(script(sample('standalone')).code, []);
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/not a Proxmox VE host|This script is for/);
  });
});

describe.runIf(hasBash)('setup script --apply (sandboxed)', () => {
  // Paths under /etc are redirected into a temp folder; system commands are stubs that log.
  function sandbox(config: ProjectConfig) {
    const root = mkdtempSync(join(dir, 'root-'));
    const bin = join(root, 'bin');
    const log = join(root, 'calls.log');
    mkdirSync(join(root, 'etc/network'), { recursive: true });
    mkdirSync(join(root, 'etc/apt/sources.list.d'), { recursive: true });
    writeFileSync(join(root, 'etc/hosts'), '127.0.0.1 localhost\n');
    writeFileSync(join(root, 'etc/network/interfaces'), 'auto lo\niface lo inet loopback\n');
    writeFileSync(
      join(root, 'etc/apt/sources.list.d/pve-enterprise.sources'),
      'Types: deb\nURIs: https://enterprise.proxmox.com/debian/pve\n',
    );
    mkdirSync(bin);
    for (const cmd of ['ifreload', 'apt-get', 'systemctl', 'dpkg']) {
      writeFileSync(join(bin, cmd), `#!/bin/sh\necho "${cmd} $*" >> ${sq(log)}\n`, { mode: 0o755 });
    }
    writeFileSync(join(bin, 'id'), '#!/bin/sh\necho 0\n', { mode: 0o755 });
    const code = script(config).code.replaceAll(' /etc/', ` ${root}/etc/`);
    const file = join(root, 'setup.sh');
    writeFileSync(file, code);
    const exec = (args: string[]) =>
      spawnSync('bash', [file, ...args], {
        encoding: 'utf8',
        input: '',
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, SSH_CONNECTION: '' },
      });
    return { root, log, exec };
  }

  it('writes the files with backups, reloads the network and is idempotent', () => {
    const config = sample('ceph-3-node');
    config.meta.pveVersion = 9;
    config.backup.repository = 'no-subscription';
    const { root, log, exec } = sandbox(config);

    const first = exec(['--apply', '--yes', '--force']);
    expect(first.stderr).toBe('');
    expect(first.status).toBe(0);
    const interfaces = readFileSync(join(root, 'etc/network/interfaces'), 'utf8');
    expect(interfaces).toBe(
      // The sandbox rewrites /etc paths, the file's own header comment included.
      renderInterfaces(config, planNetwork(config), allNodes(config)[0]!, 'en').replaceAll(
        ' /etc/',
        ` ${root}/etc/`,
      ),
    );
    const files = readdirSync(join(root, 'etc/network'));
    expect(files.some((f: string) => /^interfaces\.strataprox-\d{8}-\d{6}\.bak$/.test(f))).toBe(
      true,
    );
    expect(readFileSync(join(root, 'etc/hosts'), 'utf8')).toContain(allNodes(config)[2]!.fqdn);
    expect(
      readFileSync(join(root, 'etc/apt/sources.list.d/pve-enterprise.sources'), 'utf8'),
    ).toMatch(/Enabled: no\n$/);
    expect(existsSync(join(root, 'etc/apt/sources.list.d/proxmox.sources'))).toBe(true);
    expect(readFileSync(log, 'utf8')).toContain('ifreload -a');
    expect(readFileSync(log, 'utf8')).toContain('apt-get update');

    const second = exec(['--apply', '--yes', '--force']);
    expect(second.status).toBe(0);
    expect(second.stdout).toContain('Nothing needed to change.');
    expect(second.stdout).not.toContain(': written');
  });

  it('asks before reloading the network and keeps it when the answer is no', () => {
    const { log, exec } = sandbox(sample('standalone'));
    const r = exec(['--apply', '--force']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('Not applied. Later, from the console: ifreload -a');
    expect(existsSync(log) ? readFileSync(log, 'utf8') : '').not.toContain('ifreload');
  });
});

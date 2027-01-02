// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { join } from 'node:path';

export const SSHD = ['/usr/sbin/sshd', '/usr/bin/sshd'].find((p) => existsSync(p));

/**
 * A port of this test alone, below those a system gives away by itself (from 32768 on Linux): one
 * of these may be taken for a moment, and then the server does not start.
 */
export const sshPort = (from: number): number => from + (process.pid % 5000);

/**
 * A real SSH server on localhost for the tests, for the user who runs them: its own host key
 * and the authorized_keys file that the reader script writes under `root`.
 */
export class SshServer {
  readonly root: string;
  readonly port: number;
  private process: ChildProcess | null = null;

  constructor(root: string, port: number) {
    this.root = root;
    this.port = port;
    mkdirSync(join(root, 'etc/ssh'), { recursive: true });
    mkdirSync(join(root, 'root'), { recursive: true });
    this.newHostKey();
  }

  get fingerprint(): string {
    return execFileSync('ssh-keygen', ['-lf', join(this.root, 'etc/ssh/ssh_host_ed25519_key.pub')])
      .toString()
      .split(' ')[1]!;
  }

  newHostKey() {
    const path = join(this.root, 'etc/ssh/ssh_host_ed25519_key');
    execFileSync('rm', ['-f', path, `${path}.pub`]);
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path]);
  }

  /** `setEnv` reaches the forced command, as the client can set nothing. */
  async start(setEnv: Record<string, string>, more: string[] = []) {
    const config = join(this.root, 'sshd_config');
    const env = Object.entries(setEnv).map(([k, v]) => `"${k}=${v}"`);
    writeFileSync(
      config,
      [
        `Port ${this.port}`,
        'ListenAddress 127.0.0.1',
        `HostKey ${this.root}/etc/ssh/ssh_host_ed25519_key`,
        `AuthorizedKeysFile ${this.root}/root/.ssh/authorized_keys`,
        'PasswordAuthentication no',
        'KbdInteractiveAuthentication no',
        'UsePAM no',
        'StrictModes no',
        `PidFile ${this.root}/sshd.pid`,
        `SetEnv ${env.join(' ')}`,
        ...more,
        '',
      ].join('\n'),
    );
    const run = () => spawn(SSHD!, ['-D', '-e', '-f', config], { stdio: 'ignore' });
    this.process = run();
    // Up to 20 seconds: a machine that runs many tests at once is slow.
    for (let i = 0; i < 400; i++) {
      // It ends at once when its port is still taken; then it tries again.
      if (this.process.exitCode !== null) this.process = run();
      const open = await new Promise<boolean>((r) => {
        const s = connect(this.port, '127.0.0.1');
        // Its greeting: something else may answer on that port.
        s.once('data', (d) => (s.destroy(), r(d.toString().startsWith('SSH-'))));
        s.on('error', () => r(false));
        s.on('close', () => r(false));
        s.setTimeout(2000, () => s.destroy());
      });
      if (open) return;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error('sshd does not answer');
  }

  async stop() {
    const p = this.process;
    this.process = null;
    if (!p || p.exitCode !== null) return;
    const gone = new Promise((r) => p.once('exit', r));
    p.kill();
    await gone;
  }

  file(path: string): string {
    return readFileSync(join(this.root, path), 'utf8');
  }

  stub(dir: string, name: string, body: string) {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(dir, name), 0o755);
  }
}

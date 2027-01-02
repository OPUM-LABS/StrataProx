// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { renderSetupScript, sq } from '../src/engine/setupScript.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { summarizeOutput } from '../src/lib/scriptOutput.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { nothingIn, openIn } from '../src/lib/scriptOutput.ts';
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
  // Never the network cards of the computer that runs the tests: a server has others.
  const env = { ...process.env, STRATAPROX_SYSNET: join(dir, 'no-cards') };
  return spawnSync('bash', [file, ...args], { encoding: 'utf8', input: '', env });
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

  it('keeps the repositories with a subscription and asks for its key', () => {
    const config = sample('ceph-3-node');
    config.backup.repository = 'enterprise';
    const s = script(config);
    expect(s.code).not.toContain('put_file /etc/apt');
    expect(s.covers).toContain('repos.configure');
    expect(s.code).toContain('pvesubscription set "$KEY"');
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
    for (const cmd of [
      'ifreload',
      'apt-get',
      'systemctl',
      'dpkg',
      'reboot',
      'update-initramfs',
      'systemd-run',
      'ping',
      'sleep',
    ]) {
      // prettier-ignore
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
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          SSH_CONNECTION: '',
          STRATAPROX_RUN: root,
          STRATAPROX_SYSNET: join(root, 'net'),
        },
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
    // Every file that was written is named at the end.
    const changed = /^Changed: (.*)$/m.exec(first.stdout)?.[1]?.split(' ') ?? [];
    expect(changed).toEqual([...first.stdout.matchAll(/^\+ (\S+): written$/gm)].map((m) => m[1]));
    expect(changed).toContain(`${root}/etc/hosts`);
    expect(changed).toContain(`${root}/etc/apt/sources.list.d/pve-enterprise.sources`);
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
    expect(r.stdout).toContain('Not applied. Later: run this script again');
    expect(existsSync(log) ? readFileSync(log, 'utf8') : '').not.toMatch(/ifreload -a$/m);
    expect(openIn(r.stdout)).toEqual(['network']);
    // The file is as planned now, but the network that runs is not.
    const dry = exec(['--force']);
    expect(dry.stdout).toContain('> would run: ifreload -a');
    expect(dry.stdout).not.toContain('Nothing needed to change.');
    expect(nothingIn(dry.stdout)).toBe(true);
    expect(openIn(dry.stdout)).toEqual(['network']);
    // Asked again; once it runs, nothing is open any more.
    expect(openIn(exec(['--apply', '--yes', '--force']).stdout)).toEqual([]);
    expect(exec(['--force']).stdout).toContain('Nothing needed to change.');
  });

  it('brings a changed DNS server, and leaves the rest of the file', () => {
    const config = sample('standalone');
    config.network.addressing.dnsServer = '192.0.2.53';
    const { root, exec } = sandbox(config);
    const file = join(root, 'etc/resolv.conf');
    writeFileSync(file, 'search example.com\nnameserver 192.0.2.1\nnameserver 192.0.2.54\n');
    expect(exec(['--force']).stdout).toMatch(/~ \S+\/etc\/resolv\.conf: would change/);
    exec(['--apply', '--yes', '--force']);
    const now = 'search example.com\nnameserver 192.0.2.53\nnameserver 192.0.2.54\n';
    expect(readFileSync(file, 'utf8')).toBe(now);
    expect(exec(['--force']).stdout).toContain('Nothing needed to change.');
    // The planned one was the second: it moves up, and is not in it twice.
    writeFileSync(file, 'nameserver 192.0.2.1\nnameserver 192.0.2.53\n');
    exec(['--apply', '--yes', '--force']);
    expect(readFileSync(file, 'utf8')).toBe('nameserver 192.0.2.53\n');
    // Written by another program: only said.
    rmSync(file);
    writeFileSync(join(root, 'stub'), 'nameserver 127.0.0.53\n');
    symlinkSync(join(root, 'stub'), file);
    const managed = exec(['--apply', '--yes', '--force']).stdout;
    expect(managed).toContain('! The DNS server is not 192.0.2.53.');
    expect(readFileSync(file, 'utf8')).toBe('nameserver 127.0.0.53\n');
  });

  it('enters the time servers, and takes them out again when the plan has none', () => {
    const config = sample('standalone');
    const plain = sandbox(config);
    expect(plain.exec(['--force']).stdout).not.toContain('Time server');
    config.network.addressing.timeServers = ['192.0.2.53', 'ntp.example.com'];
    const { root, exec } = sandbox(config);
    writeFileSync(join(root, 'bin/chronyc'), `#!/bin/sh\necho "chronyc $*" >>"${root}/log"\n`, { mode: 0o755 }); // prettier-ignore
    const file = join(root, 'etc/chrony/sources.d/strataprox.sources');
    expect(exec(['--force']).stdout).toContain('> would run: chronyc reload sources');
    expect(existsSync(file)).toBe(false);
    exec(['--apply', '--yes', '--force']);
    expect(readFileSync(file, 'utf8')).toBe(
      'server 192.0.2.53 iburst prefer\nserver ntp.example.com iburst prefer\n',
    );
    expect(readFileSync(join(root, 'log'), 'utf8')).toContain('chronyc reload sources');
    expect(exec(['--force']).stdout).toContain('Nothing needed to change.');
    // The script of a plan without any, on the same server.
    delete config.network.addressing.timeServers;
    writeFileSync(join(root, 'setup.sh'), script(config).code.replaceAll('/etc/', `${root}/etc/`));
    expect(exec(['--force']).stdout).toMatch(/would run: rm -f \S+strataprox\.sources/);
    expect(existsSync(file)).toBe(true);
    exec(['--apply', '--yes', '--force']);
    expect(existsSync(file)).toBe(false);
    // Of a server that was there before: chrony is told already.
    config.network.addressing.timeServers = ['192.0.2.53'];
    writeFileSync(
      join(root, 'setup.sh'),
      script(config).code.replaceAll(' /etc/', ` ${root}/etc/`),
    );
    writeFileSync(join(root, 'etc/chrony/chrony.conf'), 'pool 192.0.2.53 iburst\n');
    expect(exec(['--apply', '--yes', '--force']).stdout).toContain(
      'chrony asks these time servers already',
    );
    expect(existsSync(file)).toBe(false);
  });

  it('keeps refused updates open, also in the next dry run', () => {
    const { root, exec } = sandbox(sample('standalone'));
    const updates = '#!/bin/sh\n[ "$1" = -s ] && echo "Inst one [1] (2)" && echo "Inst two [1] (2)"\nexit 0\n'; // prettier-ignore
    writeFileSync(join(root, 'bin/apt-get'), updates, { mode: 0o755 });
    const first = exec(['--apply', '--force']);
    expect(first.stdout).toContain('Updates not installed.');
    expect(openIn(first.stdout)).toEqual(['updates', 'network']);
    // --yes loads the network; as no guests run, it would install the updates too.
    writeFileSync(join(root, 'bin/qm'), '#!/bin/sh\necho "100 vm running 1"\n', { mode: 0o755 });
    expect(openIn(exec(['--apply', '--yes', '--force']).stdout)).toEqual(['updates']);
    const dry = exec(['--force']);
    expect(dry.stdout).toContain('The settings are as planned.');
    expect(openIn(dry.stdout)).toEqual(['updates']);
    // A dry run with changes to come names those, not what is open.
    writeFileSync(join(root, 'etc/network/interfaces'), 'auto lo\n');
    expect(openIn(exec(['--force']).stdout)).toEqual([]);
  });

  it('puts the old network back when the gateway does not answer', () => {
    const { root, log, exec } = sandbox(sample('standalone'));
    const file = join(root, 'etc/network/interfaces');
    const old = readFileSync(file, 'utf8');
    writeFileSync(join(root, 'bin/ping'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const r = exec(['--apply', '--yes', '--force']);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('The old network is back');
    expect(readFileSync(file, 'utf8')).toBe(old);
    const calls = readFileSync(log, 'utf8').split('\n');
    const at = (x: RegExp) => calls.findIndex((c) => x.test(c));
    // The timer is there before anything changes, for a session that is cut.
    expect(at(/^systemd-run --unit=strataprox-netback --on-active=5min/)).toBeGreaterThan(-1);
    expect(at(/^systemd-run/)).toBeLessThan(at(/^ifreload -a$/));
    expect(calls.filter((c) => c === 'ifreload -a')).toHaveLength(2);
  });

  it('keeps the network and stops the timer once the gateway answers', () => {
    const { root, log, exec } = sandbox(sample('standalone'));
    const r = exec(['--apply', '--yes', '--force']);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('The network works');
    expect(readFileSync(log, 'utf8')).toMatch(/ifreload -a\nping .*\nsystemctl stop strataprox-netback\.timer/); // prettier-ignore
    expect(existsSync(join(root, 'strataprox-interfaces'))).toBe(false);
  });

  it('never loads a file with a mistake in it', () => {
    const { root, log, exec } = sandbox(sample('standalone'));
    const file = join(root, 'etc/network/interfaces');
    const old = readFileSync(file, 'utf8');
    writeFileSync(join(root, 'bin/ifreload'), `#!/bin/sh\necho "ifreload $*" >> ${sq(log)}\n[ "$2" != -s ]\n`, { mode: 0o755 }); // prettier-ignore
    const r = exec(['--apply', '--yes', '--force']);
    expect(r.stderr).toContain('has a mistake');
    expect(readFileSync(file, 'utf8')).toBe(old);
    expect(readFileSync(log, 'utf8')).not.toMatch(/ifreload -a$/m);
  });

  it('loads a file the network tool only has remarks about, and says other ones', () => {
    // ifupdown2 as on a real Proxmox VE 9: it calls the check failed for each of these.
    const check = (says: string) => {
      const { root, log, exec } = sandbox(sample('standalone'));
      writeFileSync(join(root, 'bin/ifreload'), `#!/bin/sh\necho "ifreload $*" >> ${sq(log)}\n[ "$2" = -s ] || exit 0\nprintf '%s\\n' ${sq(says)} >&2\nexit 1\n`, { mode: 0o755 }); // prettier-ignore
      return { ...exec(['--apply', '--yes', '--force']), calls: readFileSync(log, 'utf8') };
    };
    const usual = 'warning: vmbr0: bridge-fd: value of out range "0": valid attribute range: 2-255';
    const r = check(usual);
    expect(r.stdout + r.stderr).not.toMatch(/has a mistake|has remarks/);
    expect(r.calls).toMatch(/ifreload -a$/m);

    const other = check(`${usual}\nwarning: vmbr0: unsupported attribute 'x'`);
    expect(other.stdout).toContain("has remarks. They do not keep it from loading the file:\n  warning: vmbr0: unsupported attribute 'x'\n"); // prettier-ignore
    expect(other.stdout).not.toContain('bridge-fd: value');
    expect(other.calls).toMatch(/ifreload -a$/m);

    const wrong = check(
      `${usual}\nerror: /etc/network/interfaces: line7: iface vmbr0: invalid syntax 'x'`,
    );
    expect(wrong.stdout).toContain('line7: iface vmbr0: invalid syntax');
    expect(wrong.stderr).toContain('has a mistake');
    expect(wrong.calls).not.toMatch(/ifreload -a$/m);
  });

  it('offers a reload that was put off again the next time', () => {
    const { log, exec } = sandbox(sample('standalone'));
    exec(['--apply', '--force']);
    const again = exec(['--apply', '--yes', '--force']);
    expect(again.status).toBe(0);
    expect(readFileSync(log, 'utf8')).toMatch(/ifreload -a$/m);
  });

  it('installs no updates by --yes alone while guests run', () => {
    const { root, log, exec } = sandbox(sample('standalone'));
    writeFileSync(join(root, 'bin/apt-get'), `#!/bin/sh\necho "apt-get $*" >> ${sq(log)}\n[ "$1" != -s ] || echo 'Inst pve-manager'\n`, { mode: 0o755 }); // prettier-ignore
    writeFileSync(join(root, 'bin/qm'), '#!/bin/sh\necho "  100 web  running  2048"\nsleep 0.1\necho "  101 db  stopped  2048"\n', { mode: 0o755 }); // prettier-ignore
    expect(exec(['--apply', '--yes', '--force']).stdout).toContain('--upgrade');
    expect(readFileSync(log, 'utf8')).not.toContain('apt-get -y full-upgrade');
    exec(['--apply', '--yes', '--upgrade', '--force']);
    expect(readFileSync(log, 'utf8')).toContain('apt-get -y full-upgrade');
  });

  /** Fake network cards: name → fastest supported speed in Mb/s (0 = states none). */
  function cards(root: string, list: Record<string, number>) {
    rmSync(join(root, 'net'), { recursive: true, force: true });
    for (const name of Object.keys(list))
      mkdirSync(join(root, 'net', name, 'device'), { recursive: true });
    writeFileSync(
      join(root, 'bin/ethtool'),
      `#!/bin/sh\ncase "$1" in\n${Object.entries(list)
        .map(
          ([n, s]) =>
            `${n}) ${s ? `printf 'Supported link modes: ${s}baseT/Full\\nSupported pause\\n'` : ':'} ;;`,
        )
        .join('\n')}\nesac\n`,
      { mode: 0o755 },
    );
    writeFileSync(
      join(root, 'bin/pve-network-interface-pinning'),
      `#!/bin/sh\necho "pin $*" >> ${sq(join(root, 'calls.log'))}\n`,
      { mode: 0o755 },
    );
    writeFileSync(join(root, 'bin/hostname'), '#!/bin/sh\necho pve1\n', { mode: 0o755 });
    writeFileSync(join(root, 'bin/pveversion'), '#!/bin/sh\necho pve-manager/9.1.2/abc\n', {
      mode: 0o755,
    });
  }
  const onCards = (root: string, input: string, ...args: string[]) =>
    spawnSync('bash', [join(root, 'setup.sh'), ...args], {
      encoding: 'utf8',
      input,
      env: {
        ...process.env,
        PATH: `${join(root, 'bin')}:${process.env.PATH}`,
        STRATAPROX_SYSNET: join(root, 'net'),
        STRATAPROX_RUN: root,
        SSH_CONNECTION: '',
      },
    });
  const planned = (config: ProjectConfig) => planNetwork(config).nics;

  it('pins the planned names by speed and leaves the network alone until the reboot', () => {
    const config = sample('ceph-3-node');
    config.meta.pveVersion = 9;
    const { root, log } = sandbox(config);
    const nics = planned(config);
    // Found in another order than planned: the speed decides.
    cards(root, Object.fromEntries(nics.map((n, i) => [`enp${9 - i}s0`, n.gbps * 1000])));
    const old = readFileSync(join(root, 'etc/network/interfaces'), 'utf8');
    const r = onCards(root, '\n' + 'y\n'.repeat(3), '--apply');
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    const pins = readFileSync(log, 'utf8')
      .split('\n')
      .filter((l) => l.startsWith('pin '));
    expect(pins).toHaveLength(nics.length);
    const speed = (card: string) => nics[9 - Number(/enp(\d+)s0/.exec(card)![1])]!.gbps;
    for (const l of pins) {
      const [, card, name] = /--interface (\S+) --target-name (\S+)/.exec(l)!;
      expect(speed(card!)).toBe(nics.find((n) => n.name === name)!.gbps);
    }
    expect(r.stdout).toContain('The network configuration follows after the reboot');
    expect(readFileSync(join(root, 'etc/network/interfaces'), 'utf8')).toBe(old);

    // After the reboot the cards have their names: the network is written.
    cards(root, Object.fromEntries(nics.map((n) => [n.name, n.gbps * 1000])));
    onCards(root, '\n' + 'y\n'.repeat(3), '--apply');
    expect(readFileSync(join(root, 'etc/network/interfaces'), 'utf8')).not.toBe(old);
  });

  it('asks before management moves to another card', () => {
    const config = sample('ceph-3-node');
    config.meta.pveVersion = 9;
    const { root, log } = sandbox(config);
    const plan = planNetwork(config);
    const link = plan.assignments.find((a) => a.role === 'management')!.link;
    const ports = plan.links.find((l) => l.name === link)!.members.map((m) => m.name);
    const wrong = plan.nics.map((n) => n.name).find((n) => !ports.includes(n))!;
    const file = join(root, 'etc/network/interfaces');
    const old = readFileSync(file, 'utf8');
    /** The bridge with the default route has a bond of these cards, and a guest's port. */
    const over = (...names: string[]) => {
      cards(root, Object.fromEntries(plan.nics.map((n) => [n.name, n.gbps * 1000])));
      for (const d of ['vmbr0/lower_bond7', 'vmbr0/lower_tap100i0', 'tap100i0'])
        mkdirSync(join(root, 'net', d), { recursive: true });
      for (const n of names) mkdirSync(join(root, `net/bond7/lower_${n}`), { recursive: true });
    };
    writeFileSync(
      join(root, 'bin/ip'),
      '#!/bin/sh\necho "default via 192.0.2.1 dev vmbr0 proto kernel onlink"\n',
      { mode: 0o755 },
    );
    const warning = `! Management runs on ${wrong} now, but the plan has it on ${ports.join(' ')}.`;

    over(wrong);
    expect(onCards(root, '').stdout).toContain(warning);
    // Neither --yes nor a "no" is enough.
    for (const r of [
      onCards(root, '', '--apply', '--yes'),
      onCards(root, '\n' + 'n\n'.repeat(5), '--apply'),
    ]) {
      expect(r.stdout).toContain(warning);
      expect(r.stdout).toContain('! Network configuration not written. Connect');
      expect(r.status).toBe(0);
      expect(readFileSync(file, 'utf8')).toBe(old);
    }
    expect(existsSync(log) ? readFileSync(log, 'utf8') : '').not.toContain('ifreload');

    // One of the planned cards is in use: nothing to ask.
    over(ports[0]!, wrong);
    expect(onCards(root, '').stdout).not.toContain('Management runs on');

    over(wrong);
    const r = onCards(root, '\n' + 'y\n'.repeat(5), '--apply');
    expect(r.stderr).toBe('');
    expect(readFileSync(file, 'utf8')).not.toBe(old);
  });

  it('never writes a network configuration for cards that do not exist', () => {
    const config = sample('ceph-3-node');
    config.meta.pveVersion = 9;
    const { root, log } = sandbox(config);
    cards(root, { eno1: 1000 });
    const old = readFileSync(join(root, 'etc/network/interfaces'), 'utf8');
    const r = onCards(root, '', '--apply', '--yes');
    expect(r.stdout).toContain('! Network configuration not written');
    expect(r.stdout).toContain('eno1');
    expect(readFileSync(join(root, 'etc/network/interfaces'), 'utf8')).toBe(old);
    expect(readFileSync(log, 'utf8')).not.toMatch(/pin |ifreload/);
  });

  it('takes the order of the names for virtual cards, which state no speed', () => {
    const config = sample('ceph-3-node');
    config.meta.pveVersion = 9;
    const { root } = sandbox(config);
    cards(root, Object.fromEntries(planned(config).map((_, i) => [`ens${18 + i}`, 0])));
    const r = onCards(root, '');
    expect(r.stdout).toContain('as virtual cards state no speed');
    expect(r.stdout).toContain('ens18 -> ');
  });

  it('calls the names it gives as planned no problem', () => {
    const config = sample('ceph-3-node');
    config.meta.pveVersion = 9;
    const { root } = sandbox(config);
    const nicsOf = (out: string) =>
      summarizeOutput(out).find((s) => s.title === MESSAGES.en.engine.script.sections.nics)!;
    for (const speed of [0, 1]) {
      const list = planned(config).map((n, i) => [`ens${18 + i}`, speed * n.gbps * 1000] as const);
      cards(root, Object.fromEntries(list));
      writeFileSync(join(root, 'net/ens18/address'), '52:54:00:12:34:56\n');
      const dry = nicsOf(onCards(root, '').stdout);
      expect([dry.problems, dry.changes]).toEqual([0, 1]);
      // One list with all of it: which card, its new name and what tells it apart.
      expect(dry.lines[0]!.details).toHaveLength(list.length);
      expect(dry.lines[0]!.details[0]).toMatch(
        speed
          ? /^ens18 -> \S+ \(52:54:00:12:34:56, \d+ Mb\/s\)$/
          : /^ens18 -> \S+ \(52:54:00:12:34:56\)$/,
      );
      expect(nicsOf(onCards(root, '\n' + 'y\n'.repeat(5), '--apply').stdout).problems).toBe(0);
    }
    // One card less than planned stays one.
    cards(root, { ens18: 0 });
    expect(nicsOf(onCards(root, '').stdout).problems).toBe(2);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { api } from '../service/api.ts';
import { mayAsk } from '../service/roles.ts';
import { Servers } from '../service/servers.ts';
import { packageLists } from '../src/engine/installedPackages.ts';
import { machineRead } from '../src/engine/machineRead.ts';
import { MACHINE_SCRIPT, machineSetup } from '../src/engine/machineScript.ts';
import { guestMacs, onceEach, openHoles } from '../src/engine/onceEach.ts';
import { staleFacts } from '../src/engine/staleFacts.ts';
import type { AcceptedHole, CheckedMachine, SecurityReport } from '../src/model/securityFacts.ts';
import { SCRIPT_TEST } from './helpers.ts';
import { asked } from './asked.ts';

const WEB = 'a'.repeat(64);
const EVIL = 'b'.repeat(64);
const DISTROLESS = 'c'.repeat(64);
const KUBE = 'd'.repeat(64);
const KEYS = 'root/.ssh/authorized_keys';
const SCRIPT = 'usr/local/lib/strataprox/machine.sh';
const AT = '2026-12-24T10:00:00.000Z';

/**
 * A Debian machine in a folder, with a stand-in for docker: `cp` hands out folders below `images`,
 * as a tar, the way the real one does. The script itself was tried on real systems.
 */
class Machine {
  readonly root = mkdtempSync(join(tmpdir(), 'strataprox-machine-'));
  readonly bin = join(this.root, 'stand-ins');

  constructor() {
    this.put(
      'etc/os-release',
      'PRETTY_NAME="x"\nID=debian\nVERSION_ID="13"\nVERSION_CODENAME=trixie',
    );
    this.put('proc/version', 'Linux version 6.12.43+deb13-amd64 (x) (gcc (Debian 14.2.0-19) 14.2.0) #1 SMP Debian 6.12.43-1 (2025-08-27)\n'); // prettier-ignore
    this.put('proc/cmdline', 'quiet mitigations=off root=S3cret\n');
    this.put('proc/cpuinfo', 'processor : 0\nvendor_id\t: GenuineIntel\nflags : fpu\n');
    this.put('sys/devices/system/cpu/vulnerabilities/meltdown', 'Vulnerable\n');
    this.put('sys/class/net/eth0/address', 'bc:24:11:00:00:01\n');
    this.put('sys/class/net/eth0/device/x', '');
    this.put('sys/class/net/docker0/address', '02:42:00:00:00:01\n');
    this.put(
      'var/lib/dpkg/status',
      `Package: openssl\nStatus: install ok installed\nMaintainer: S3cret\nVersion: 3.5.1-1+b2\nDescription: x\n Package: no\n\nPackage: gone\nStatus: deinstall ok config-files\nVersion: 1\n\nPackage: libssl3\nStatus: install ok installed\nSource: openssl (3.5.1-1)\nVersion: 3.5.1-1+b2\n`,
    );
    const maps = (file: string) => `7f00-7f01 r-xp 00000000 08:01 123    ${file}\n`;
    this.put('proc/1/environ', 'HOME=/\0');
    this.put('proc/77/maps', maps('/usr/lib/libssl.so.3 (deleted)') + maps('/home/x/S3cret'));
    this.put('proc/77/cgroup', '0::/system.slice/nginx.service\n');
    this.put('proc/77/comm', 'nginx\n');
    this.put('proc/78/maps', maps('/usr/lib/libc.so.6 (deleted)'));
    this.put('proc/78/cgroup', `0::/system.slice/docker-${WEB}.scope\n`);
    this.put('proc/78/comm', 'web\n');
    this.put('proc/79/maps', maps('/memfd:x (deleted)'));
    this.put('proc/79/cgroup', `0::/kubepods.slice/cri-containerd-${KUBE}.scope\n`);

    this.stub('hostname', 'echo pi');
    this.stub('uname', 'echo 6.12.43+deb13-amd64');
    this.stub('timeout', 'shift; exec "$@"');
    this.stub('podman', 'exit 0');
    this.stub('sshd', `cat '${this.root}/sshd' 2>/dev/null`);
    if (spawnSync('sha256sum', ['--version']).error) this.stub('sha256sum', 'shasum -a 256');
    this.stub(
      'docker',
      `case "$1" in
  ps) printf '%s\\n' ${WEB} ${EVIL} ${DISTROLESS} ;;
  inspect) for a; do id=$a; done; cat '${this.root}'/images/$id/.about ;;
  cp) id=\${2%%:*}; p=\${2#*:}; cd '${this.root}'/images/$id 2>/dev/null && [ -e ".$p" ] && tar -cf - ".$p" ;;
esac`,
    );
    const image = (id: string, about: string, files: Record<string, string>) => {
      this.put(`images/${id}/.about`, about);
      for (const [f, text] of Object.entries(files)) this.put(`images/${id}/${f}`, text);
    };
    image(WEB, '/web nginx:1.27\n', {
      'usr/lib/os-release': 'ID=alpine\nVERSION_ID=3.22.1\n',
      'lib/apk/db/installed': 'C:x\nP:musl\nV:1.2.5-r10\no:musl\n\nP:ssl_client\nV:1.37.0-r18\no:busybox\n', // prettier-ignore
    });
    // Everything in it is made up to look like something else.
    image(EVIL, '/evil evil:1\n', {
      'usr/lib/os-release': 'ID=debian\nVERSION_ID=12\n\x01end\n\x01host\nID=forged',
      'var/lib/dpkg/status': `Package: forged\nStatus: install ok installed\nVersion: 1\n\x01end\n\x01app ${WEB}\n\x01dpkg\nPackage: other\nVersion: 2\n${'Package: flood\nStatus: install ok installed\nVersion: 9\n\n'.repeat(80_000)}`, // prettier-ignore
    });
    image(DISTROLESS, '/bare gcr.io/distroless/base\n', {
      'etc/os-release': 'ID=debian\nVERSION_ID="12"\n',
      'var/lib/dpkg/status.d/tzdata': 'Package: tzdata\nVersion: 2026a-0+deb12u1',
      'var/lib/dpkg/status.d/openssl': 'Package: libssl3\nSource: openssl\nVersion: 3.0.11-1\n',
    });
  }

  put(path: string, text: string) {
    const full = join(this.root, path);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, text);
  }

  stub(name: string, body: string) {
    this.put(join('stand-ins', name), `#!/bin/sh\n${body}\n`);
    chmodSync(join(this.bin, name), 0o755);
  }

  get env() {
    return { ...process.env, STRATAPROX_ROOT: this.root, PATH: `${this.bin}:${process.env.PATH}` };
  }

  run(script: string, more: Record<string, string> = {}) {
    this.put('script.sh', script);
    return spawnSync('sh', [join(this.root, 'script.sh')], {
      env: { ...this.env, ...more },
      encoding: 'utf8',
      maxBuffer: 1e8,
    });
  }

  remove = () => rmSync(this.root, { recursive: true, force: true });
}

describe('the script for Linux machines', () => {
  const machine = new Machine();
  let text = '';
  let root: Record<string, unknown> = {};
  beforeAll(() => {
    text = machine.run(MACHINE_SCRIPT).stdout;
    root = machineRead(text, AT)!;
  }, 30_000);
  afterAll(machine.remove);

  it('tells the system, its packages and nothing that is private', () => {
    expect(root).toMatchObject({ strataprox: 'machine', macs: ['bc:24:11:00:00:01'], collectedAt: AT }); // prettier-ignore
    expect((root.system as { hostname: string }).hostname).toBe('pi');
    const own = packageLists(root as never)![0]!;
    expect(own).toMatchObject({ os: 'debian', codename: 'trixie', kind: 'dpkg', vm: true, docker: false }); // prettier-ignore
    expect(own.packages.map((p) => `${p.name} ${p.source} ${p.sourceVersion}`)).toEqual([
      'libssl3 openssl 3.5.1-1',
      'openssl openssl 3.5.1-1',
    ]);
    expect(root.cpuHoles).toEqual({ list: { meltdown: 'Vulnerable' }, mitigations: 'off' });
    expect(text).not.toContain('S3cret');
  });

  it('names services that still run the old files, but not those in a container', () => {
    expect(staleFacts(root as never)!.server).toEqual([{ unit: 'nginx', files: ['libssl.so.3'] }]);
  });

  it('looks into the containers, and says how many it cannot see', () => {
    const apps = packageLists(root as never)!.filter((l) => l.app);
    expect(apps.map((l) => [l.app!.name, l.app!.image, l.os, l.cut ?? false])).toEqual([
      ['web', 'nginx:1.27', 'alpine', false],
      // What it calls its own system is its own business.
      ['evil', 'evil:1', 'forged', true],
      ['bare', 'gcr.io/distroless/base', 'debian', false],
    ]);
    expect(apps[0]!.packages.map((p) => `${p.name} ${p.source}`)).toEqual(['musl musl', 'ssl_client busybox']); // prettier-ignore
    expect(apps[2]!.packages.map((p) => `${p.name} ${p.source}`)).toEqual(['libssl3 openssl', 'tzdata tzdata']); // prettier-ignore
    expect(root.appsOther).toBe(1);
  });

  it('is not to be fooled by a container', () => {
    const all = packageLists(root as never)!;
    expect(all).toHaveLength(4);
    expect(all.filter((l) => l.packages.some((p) => p.name === 'forged')).map((l) => l.app?.name)).toEqual(['evil']); // prettier-ignore
    expect(text.length).toBeLessThan(5e6);
  });

  it('does nothing else, whatever is asked, and half an answer is none', () => {
    const r = machine.run(MACHINE_SCRIPT, { SSH_ORIGINAL_COMMAND: 'cat /etc/shadow' });
    expect([r.status, r.stdout]).toEqual([2, '']);
    expect(machineRead(text.replace(/\x01end\n$/, ''), AT)).toBeNull(); // eslint-disable-line no-control-regex
    expect(machineRead('{}', AT)).toBeNull();
  });

  it('reads the list of rpm', () => {
    const line = (...x: string[]) => ` ${x.join('\t')}`;
    const got = machineRead(
      ['\x01host', ' alma', '\x01os', ' ID="almalinux"', ' VERSION_ID="9.6"', '\x01uname', ' 5.14.0-570.12.1.el9_6.x86_64', '\x01rpm', // prettier-ignore
        line('gpg-pubkey', '0:1-2', '(none)', '(none)', '(none)'),
        line('python3-libs', '0:3.9-1.el9', 'python3.9-3.9-1.el9.src.rpm', '(none)', 'AlmaLinux'),
        line('nodejs', '1:18-1', 'nodejs-18-1.src.rpm', 'nodejs:18:9:c', 'Some One (x)!'), '\x01end', ''].join('\n'), // prettier-ignore
      AT,
    );
    const list = packageLists(got as never)![0]!;
    expect(list).toMatchObject({ kind: 'rpm', uname: '5.14.0-570.12.1.el9_6.x86_64' });
    expect(list.packages).toEqual([
      { name: 'nodejs', version: '1:18-1', source: 'nodejs', sourceVersion: '1:18-1', module: 'nodejs:18', vendor: 'Some_One_(x)' }, // prettier-ignore
      { name: 'python3-libs', version: '0:3.9-1.el9', source: 'python3.9', sourceVersion: '0:3.9-1.el9', vendor: 'AlmaLinux' }, // prettier-ignore
    ]);
  });
});

describe('connecting a Linux machine', SCRIPT_TEST, () => {
  const machine = new Machine();
  const data = mkdtempSync(join(tmpdir(), 'strataprox-machines-'));
  const servers = new Servers(data, () => undefined);
  const path = process.env.PATH;
  const hostKey = `ssh-ed25519 ${'A'.repeat(68)}`;
  const OTHER = 'ssh-ed25519 AAAAOther me@laptop\n';
  const connect = (password: string, user: string) =>
    servers.connect('192.0.2.50', hostKey, password, user);
  beforeAll(() => {
    execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', join(machine.root, 'key')]);
    machine.put('etc/ssh/ssh_host_ed25519_key.pub', readFileSync(join(machine.root, 'key.pub'), 'utf8')); // prettier-ignore
    machine.put(KEYS, OTHER.trim());
    // Signs in with the right password, or starts what the key is bound to.
    const bin = join(data, 'bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'ssh'),
      `#!/bin/sh
export STRATAPROX_ROOT='${machine.root}' PATH='${machine.bin}':"$PATH"
for a; do last=$a; done
if [ -n "\${STRATAPROX_SSH_PASSWORD+x}" ]; then
  [ "$("$SSH_ASKPASS")" = right ] || { echo 'Permission denied (publickey,password).' >&2; exit 255; }
  exec sh -c "$last"
fi
[ -e '${machine.root}/${SCRIPT}' ] || { echo 'Permission denied (publickey).' >&2; exit 255; }
SSH_ORIGINAL_COMMAND=$last exec sh '${machine.root}/${SCRIPT}'
`,
    );
    chmodSync(join(bin, 'ssh'), 0o755);
    machine.stub('sudo', `IFS= read -r p; [ "$p" = right ] && [ ! -e '${machine.root}/nosudo' ] || { echo 'pi is not in the sudoers file.' >&2; exit 1; }
while [ "$1" != sh ]; do shift; done; exec "$@"`); // prettier-ignore
    process.env.PATH = `${bin}:${path}`;
  });
  afterAll(() => {
    process.env.PATH = path;
    machine.remove();
    rmSync(data, { recursive: true, force: true });
  });

  it('says why it cannot, and leaves nothing there', async () => {
    await expect(connect('wrong', 'root')).rejects.toThrow('password');
    await expect(connect('right', '-oProxyCommand=x')).rejects.toThrow('input');
    machine.put('sshd', 'port 22\npermitrootlogin no\n');
    await expect(connect('right', 'pi')).rejects.toThrow('rootLogin');
    rmSync(join(machine.root, 'sshd'));
    machine.put('nosudo', '');
    await expect(connect('right', 'pi')).rejects.toThrow('noSudo');
    rmSync(join(machine.root, 'nosudo'));
    mkdirSync(join(machine.root, 'etc/pve'));
    await expect(connect('right', 'root')).rejects.toThrow('proxmox');
    rmSync(join(machine.root, 'etc/pve'), { recursive: true });
    expect(servers.state().servers).toEqual([]);
    expect(existsSync(join(machine.root, SCRIPT))).toBe(false);
    expect(readFileSync(join(machine.root, KEYS), 'utf8')).toBe(OTHER.trim());
  });

  it('sets it up with sudo, reads it, and does so twice without a second key', async () => {
    for (let i = 0; i < 2; i++) {
      const made = (await connect('right', 'pi')) as { id: string };
      await servers.read(made.id, []);
      const [s] = servers.state().servers;
      expect(s).toMatchObject({ id: made.id, machine: true, signIn: 'pi', outdated: false, error: null, last: { name: 'pi' } }); // prettier-ignore
      expect(JSON.parse(servers.newest(made.id).toString())).toMatchObject({
        strataprox: 'machine',
      });
      // The history is about the servers of the cluster.
      expect(servers.days(made.id)).toEqual([]);
    }
    const keys = readFileSync(join(machine.root, KEYS), 'utf8').trim().split('\n');
    expect(keys).toHaveLength(2);
    expect(keys[0]).toBe(OTHER.trim());
    expect(keys[1]).toMatch(/^restrict,command="\/usr\/local\/lib\/strataprox\/machine\.sh" ssh-ed25519 \S+ strataprox-machine$/); // prettier-ignore
  });

  it('never becomes a server of the cluster, and only an administrator connects one', async () => {
    await expect(servers.connect('192.0.2.50', hostKey, 'right')).rejects.toThrow('known');
    expect(mayAsk('member', false, '/api/servers/connect')).toBe(false);
    const id = servers.state().servers[0]!.id;
    expect(mayAsk('member', false, `/api/servers/${id}/read`)).toBe(true);
    expect(mayAsk('member', false, `/api/servers/${id}/stop`)).toBe(true);
    expect(mayAsk('member', false, '/api/servers/cluster/stop')).toBe(false);
  });

  it('takes everything away again', async () => {
    const id = servers.state().servers[0]!.id;
    const gone = await api(
      asked({ servers }),
      `/api/servers/${id}/disconnect`,
      new URLSearchParams(),
      JSON.stringify({ password: 'right' }),
    );
    expect(gone).toEqual({ status: 200, body: '{"ok":true}' });
    expect(readFileSync(join(machine.root, KEYS), 'utf8')).toBe(OTHER);
    expect(existsSync(join(machine.root, dirname(SCRIPT)))).toBe(false);
    expect(existsSync(join(machine.root, 'root/strataprox-machine.sh'))).toBe(false);
    expect(servers.state().servers).toEqual([]);
  });

  it('puts only a real key into the block', () => {
    expect(() => machineSetup('ssh-ed25519 AAAA"; rm -rf /')).toThrow();
  });
});

describe('several connections of one project', () => {
  const mac = (n: number) => `bc:24:11:00:00:0${n}`;
  const m = (over: Partial<CheckedMachine>): CheckedMachine => ({
    ...{ kind: 'server', node: 'pve1', name: 'pve1', system: '', checked: 1, findings: [] },
    ...{ minor: 0, elsewhere: [], docker: false },
    ...over,
  });
  const report = (machines: CheckedMachine[], unread: SecurityReport['unread'] = []) =>
    ({ at: AT, readAt: AT, machines, unread, oldVms: [], look: [] }) satisfies SecurityReport;
  const guest = (id: number, macs: string[], kind: 'vm' | 'container' = 'vm') => ({ id, name: `g${id}`, kind, node: 'pve1', macs, why: 'allow' as const }); // prettier-ignore
  const device = (macs: string[]) => report([
    m({ kind: 'device', node: 'erp', name: 'erp', macs }),
    m({ kind: 'app', node: 'erp', name: 'web', image: 'x', inside: '' }),
  ]); // prettier-ignore

  it('finds the network cards of the guests', () => {
    const configs = '# /etc/pve/nodes/pve1/qemu-server/105.conf\nnet0: virtio=BC:24:11:00:00:01,bridge=vmbr0\nscsi0: x\n# /etc/pve/nodes/pve1/lxc/200.conf\nnet0: name=eth0,bridge=vmbr0,hwaddr=BC:24:11:00:00:02,ip=dhcp\n'; // prettier-ignore
    expect([...guestMacs([{ guestConfigs: configs }])]).toEqual([
      [105, [mac(1)]],
      [200, [mac(2)]],
    ]);
  });

  it('count a VM once that is read from the inside', () => {
    const cluster = report([m({})], [guest(105, [mac(1)]), guest(106, [mac(3)])]);
    const [a, b] = onceEach([cluster, device([mac(1), mac(9)])]);
    expect(a!.unread.map((g) => g.id)).toEqual([106]);
    expect(b!.machines.map((x) => [x.kind, x.id])).toEqual([['device', 105], ['app', undefined]]); // prettier-ignore

    // The agent told less than the machine itself.
    const read = report([m({ kind: 'vm', id: 105, name: 'erp', macs: [mac(1)] })]);
    expect(onceEach([read, device([mac(1)])])[0]!.machines).toEqual([]);
  });

  it('know a backup server that is a VM of the cluster', () => {
    const cluster = report([m({ macs: [mac(8)] })], [guest(105, [mac(1)]), guest(106, [mac(3)])]);
    const pbs = report([m({ node: 'pbs1', name: 'pbs1', macs: [mac(1)] })]);
    const [a, b] = onceEach([cluster, pbs]);
    expect(a!.unread.map((g) => g.id)).toEqual([106]);
    expect(a!.machines).toHaveLength(1);
    expect(b!.machines.map((x) => [x.kind, x.name])).toEqual([['server', 'pbs1']]);
  });

  it('do not guess when two guests share an address, or it is no guest at all', () => {
    const cluster = report([m({})], [guest(105, [mac(1)]), guest(106, [mac(1)])]);
    for (const macs of [[mac(1)], [mac(7)], []]) {
      const [a, b] = onceEach([cluster, device(macs)]);
      expect(a!.unread).toHaveLength(2);
      expect(b!.machines[0]!.id).toBeUndefined();
    }
  });

  it('leave a container to its server, which reads it as a whole', () => {
    const cluster = report([m({}), m({ kind: 'container', id: 200, name: 'erp', macs: [mac(2)] })]);
    const [a, b] = onceEach([cluster, device([mac(2)])]);
    expect(a!.machines).toHaveLength(2);
    expect(b!.machines).toEqual([]);
  });

  it('share what is accepted, and the latest decision counts', () => {
    const hole = { id: 'CVE-1', title: '', url: '' };
    const finding = { package: 'openssl', installed: '1', state: 'waiting' as const, from: 'debian' as const, holes: [hole] }; // prettier-ignore
    const a = (key: string, at: string): AcceptedHole => ({ key, package: 'openssl', hole: 'CVE-1', reason: 'x', waiting: true, at, until: '2027-01-01T00:00:00.000Z', by: '' }); // prettier-ignore
    const { reports, taken } = openHoles(
      [
        { report: report([m({ findings: [finding] })]), accepted: [a('old', '2026-12-01'), a('new', '2026-12-02')] }, // prettier-ignore
        // Connected later: it was not there yet when somebody accepted it.
        { report: report([m({ kind: 'device', node: 'pi', name: 'pi', findings: [finding] })]), accepted: [] }, // prettier-ignore
      ],
      AT,
    );
    expect(reports.flatMap((r) => r.machines.flatMap((x) => x.findings))).toEqual([]);
    expect(taken.map((t) => [t.accepted.key, t.machines.map((x) => x.name)])).toEqual([['new', ['pve1', 'pi']]]); // prettier-ignore
  });
});

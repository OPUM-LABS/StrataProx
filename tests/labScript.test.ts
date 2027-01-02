// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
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
import { afterEach, describe, expect, it } from 'vitest';
import { renderAnswerFile } from '../src/engine/answerFile.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import { SCRIPT_TEST } from './helpers.ts';

const SCRIPT = join(import.meta.dirname, '../lab/strataprox-lab.sh');
const IFACES = 'etc/network/interfaces.d/strataprox-lab';
const RULES = 'etc/strataprox-lab.nft';
const GB = 1048576; // in KiB

/** A pretend Proxmox VE host; every command that changes something is logged. */
function host() {
  const root = mkdtempSync(join(tmpdir(), 'strataprox-lab-'));
  const put = (path: string, content: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const stub = (name: string, body: string) => {
    put(
      `bin/${name}`,
      `#!/bin/bash\nR=${root}\nlog() { echo "${name} $*" >> "$R/log"; }\n${body}\n`,
    );
    chmodSync(join(root, `bin/${name}`), 0o755);
  };
  put('log', '');
  put('free', String(900 * GB));
  put('etc/network/interfaces', 'auto vmbr0\nsource /etc/network/interfaces.d/*\n');
  put('etc/pve/.vmlist', '{"ids":{"100":{"node":"other","type":"qemu"}}}');
  put('etc/pve/qemu-server/101.conf', 'name: web\ntags: prod\n');
  put('proc/meminfo', `MemTotal: ${64 * GB} kB\nMemAvailable: ${50 * GB} kB\n`);
  put('proc/sys/net/ipv4/conf/vmbr0/forwarding', '0\n');
  put('sys/module/kvm_amd/parameters/nested', '1\n');
  mkdirSync(join(root, 'sys/class/net/vmbr0'), { recursive: true });
  stub('id', 'echo 0');
  stub('hostname', 'echo testhost');
  stub(
    'ip',
    `case "$*" in *default) ;; *) echo "203.0.113.0/24 dev vmbr0 proto kernel scope link src 203.0.113.5" ;; esac
echo "default via 203.0.113.1 dev vmbr0 proto kernel onlink"`,
  );
  stub(
    'pvesm',
    `case "$1" in
  status) echo "Name Type Status Total Used Available %"; echo "fast lvmthin active 1 1 $(cat "$R/free") 1%" ;;
  path) f="$R/iso/\${2##*/}"; [ -e "$f" ] && echo "$f" ;;
esac`,
  );
  stub(
    'nft',
    `case "$1" in
  -c) cat > /dev/null ;;
  list) [ -e "$R/nft-on" ] ;;
esac`,
  );
  stub(
    'ifup',
    'log "$@"; for b in "$@"; do mkdir -p "$R/sys/class/net/$b/brif"; done; [ -e "$R/nft-broken" ] || touch "$R/nft-on"',
  );
  stub(
    'ifdown',
    'log "$@"; for b in "$@"; do rm -r "$R/sys/class/net/$b"; done; rm -f "$R/nft-on"',
  );
  stub(
    'qm',
    `case "$1" in
  create) log "$@"; { echo "name: $4"; echo "tags: $6"; } > "$R/etc/pve/qemu-server/$2.conf" ;;
  status) echo "status: running" ;;
  stop) log "$@" ;;
  destroy) log "$@"; rm "$R/etc/pve/qemu-server/$2.conf" ;;
esac`,
  );
  return {
    root,
    put,
    read: (path: string) => readFileSync(join(root, path), 'utf8'),
    has: (path: string) => existsSync(join(root, path)),
    log: () => readFileSync(join(root, 'log'), 'utf8').split('\n').filter(Boolean),
    run: (args: string[], input = '') => {
      const r = spawnSync('bash', [SCRIPT, ...args], {
        encoding: 'utf8',
        input,
        env: { ...process.env, PATH: `${root}/bin:${process.env.PATH}`, STRATAPROX_ROOT: root },
      });
      return { code: r.status, out: r.stdout + r.stderr };
    },
  };
}

describe('the test lab script', SCRIPT_TEST, () => {
  let h: ReturnType<typeof host>;
  afterEach(() => rmSync(h.root, { recursive: true, force: true }));
  const set = ['--storage', 'fast'];

  it('shows everything first and changes nothing', () => {
    h = host();
    const r = h.run(set);
    expect(r.out).toContain('would run: qm create 7901 --name lab1');
    expect(r.out).toContain('Nothing changed.');
    expect(r.code).toBe(0);
    expect(h.log()).toEqual([]);
    expect(h.has(IFACES) || h.has(RULES)).toBe(false);
  });

  it('sets up the lab, once, and removes only that', () => {
    h = host();
    h.put('iso/pve.iso', '');
    h.put('iso/lab2-auto.iso', '');
    const args = [...set, '--iso', 'local:iso/pve.iso', '--apply'];
    expect(h.run(args, 'n\n').code).toBe(1);
    expect(h.log()).toEqual([]);

    const r = h.run(args, 'y\n');
    expect(r.code, r.out).toBe(0);
    const log = h.log();
    // Only the new bridges are started; no reload of the host's network.
    expect(log[0]).toBe('ifup vmbr90 vmbr91 vmbr92');
    expect(log.slice(1).map((l) => l.split(' ').slice(0, 5).join(' '))).toEqual([
      'qm create 7901 --name lab1',
      'qm create 7902 --name lab2',
      'qm create 7903 --name lab3',
    ]);
    expect(log[1]).toContain('--ide2 local:iso/pve.iso,media=cdrom');
    expect(log[2]).toContain('--ide2 local:iso/lab2-auto.iso,media=cdrom');
    expect(h.read('etc/network/interfaces')).toBe(
      'auto vmbr0\nsource /etc/network/interfaces.d/*\n',
    );

    // No port, and the rules are loaded before anything is passed on.
    const ifaces = h.read(IFACES);
    expect(ifaces.match(/bridge-ports none/g)).toHaveLength(3);
    expect(ifaces).toMatch(/post-up nft -f \/etc\/strataprox-lab\.nft && echo 1 > /);
    expect(ifaces).not.toContain('ip_forward');
    const rules = h.read(RULES);
    expect(rules).toContain('192.168.0.0/16');
    expect(rules).toContain(', 203.0.113.0/24 }');
    expect(rules).toContain('iifname "vmbr0" oifname != { "vmbr0", "vmbr90" } drop');
    expect(rules.indexOf('@own drop')).toBeLessThan(rules.indexOf('oifname "vmbr0" accept'));

    // A second run adds nothing.
    expect(h.run(args, 'y\n').code).toBe(0);
    expect(h.log()).toEqual(log);

    // Removing asks for a whole word.
    expect(h.run(['--remove']).out).toContain('VM 7901 (lab1)');
    expect(h.run(['--remove', '--apply'], 'y\n').code).toBe(1);
    expect(h.log()).toEqual(log);
    const gone = h.run(['--remove', '--apply'], 'yes\n');
    expect(gone.code, gone.out).toBe(0);
    expect(h.log().filter((l) => l.startsWith('qm destroy'))).toEqual([
      'qm destroy 7901 --purge',
      'qm destroy 7902 --purge',
      'qm destroy 7903 --purge',
    ]);
    expect(h.has('etc/pve/qemu-server/101.conf')).toBe(true);
    expect(h.has(IFACES) || h.has(RULES)).toBe(false);
  });

  it('leaves the routing of a server that already routes alone', () => {
    h = host();
    h.put('proc/sys/net/ipv4/conf/vmbr0/forwarding', '1\n');
    expect(h.run([...set, '--apply'], 'y\n').code).toBe(0);
    expect(h.read(IFACES)).not.toContain('conf/vmbr0/');
    expect(h.read(RULES)).not.toContain('iifname "vmbr0"');
  });

  it('creates no VM when the rules are not active', () => {
    h = host();
    h.put('nft-broken', '');
    for (let i = 0; i < 2; i++) expect(h.run([...set, '--apply'], 'y\n').code).toBe(1);
    expect(h.log().filter((l) => l.startsWith('qm'))).toEqual([]);
  });

  it('stops before it gets in the way of something', () => {
    const stops = (change: () => void, reason: string, args = set) => {
      h = host();
      change();
      const r = h.run([...args, '--apply'], 'y\n');
      expect(r.out).toContain(reason);
      expect(r.code).not.toBe(0);
      expect(h.log()).toEqual([]);
      rmSync(h.root, { recursive: true, force: true });
    };
    stops(() => {}, 'the ID 100 belongs to another guest', [...set, '--vmid', '100']);
    stops(() => {}, 'the ID 101 belongs to another guest', [...set, '--vmid', '101']);
    stops(() => mkdirSync(join(h.root, 'sys/class/net/vmbr91')), 'the bridge vmbr91 exists');
    stops(() => h.put('etc/network/interfaces.new', 'auto vmbr90\n'), 'Click Revert');
    stops(() => h.put('etc/network/interfaces', 'auto vmbr0\n'), 'does not read interfaces.d');
    stops(() => h.put('free', String(100 * GB)), 'has 100 GB free');
    stops(() => h.put('proc/meminfo', `MemAvailable: ${30 * GB} kB\n`), '30 GB of RAM');
    stops(() => {}, 'is not active here', ['--storage', 'slow']);
    stops(() => {}, 'does not exist', [...set, '--iso', 'local:iso/none.iso']);
    stops(() => {}, 'Choose a storage', []);
  });
});

describe('the projects for the test lab', () => {
  const script = readFileSync(SCRIPT, 'utf8');

  it.each(['zfs', 'ceph'])('%s fits the VMs the script creates', (name) => {
    const r = parseProjectFile(
      readFileSync(join(import.meta.dirname, `../lab/lab-${name}.strataprox.json`), 'utf8'),
    );
    if (!r.ok) throw new Error(r.errors.join('\n'));
    const { config } = r.project;
    const plan = planNetwork(config);
    expect(allNodes(config).map((n) => n.hostname)).toEqual(['lab1', 'lab2', 'lab3']);
    expect(script).toContain('NET=172.30.90\n');
    const answer = renderAnswerFile(config, 1, plan).text;
    expect(answer).toContain('cidr = "172.30.90.11/24"');
    expect(answer).toContain('gateway = "172.30.90.1"');
    // In the order of the VM's cards: management, Corosync, storage.
    const ports = renderInterfaces(config, plan, allNodes(config)[0]!);
    expect(ports).toMatch(/iface nic1 inet static\n\s+address 172\.30\.91\.11/);
    expect(ports).toMatch(/iface nic2 inet static\n\s+address 172\.30\.9[26]\.11/);
    expect(ports).toContain('bridge-ports nic0');
    expect(config.storage.primary).toBe(name === 'zfs' ? 'zfs-replication' : 'ceph');
  });
});

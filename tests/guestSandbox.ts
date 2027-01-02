// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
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
import { dirname, join } from 'node:path';

/**
 * A pretend Proxmox VE server pve1 for the script that creates guests. `qm` and `pct` keep the
 * guests as files, as the real ones do, refuse an ID that is taken, and every command that
 * changes something is logged.
 */
export function guestSandbox(dir = mkdtempSync('/tmp/spx-guest-')) {
  const root = join(dir, 'root');
  const bin = join(dir, 'bin');
  const log = join(dir, 'log');
  const put = (path: string, content = '') => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  };
  const stub = (name: string, body: string) => {
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  for (const d of [
    'etc/pve/nodes/pve1/qemu-server',
    'etc/pve/nodes/pve1/lxc',
    'etc/pve/nodes/pve2/qemu-server',
    'sys/class/net/vmbr0',
    'sys/class/net/vnet100',
    'run/lock',
    'var/log',
  ])
    mkdirSync(join(root, d), { recursive: true });
  put('etc/pve/corosync.conf', 'totem {}\n');
  put('proc/meminfo', 'MemAvailable:   67108864 kB\n');
  put('iso/debian-13.iso');
  put('template/debian-12-standard_12.7-1_amd64.tar.zst');
  writeFileSync(log, '');
  const note = `printf '%s %s\\n' "\${0##*/}" "$*" >> '${log}'`;
  const guest = (folder: string, name: string) => `${note}
[ ! -e '${dir}/fail' ] || [ "$1" != "$(cat '${dir}/fail')" ] || { echo "$1 went wrong" >&2; exit 1; }
case "$1" in create|clone)
  id=$2; [ "$1" = create ] || id=$3
  for f in '${root}'/etc/pve/nodes/*/*/$id.conf; do [ ! -e "$f" ] || { echo "$id exists" >&2; exit 255; }; done
  name=; while [ $# -gt 0 ]; do [ "$1" != ${name} ] || name=$2; [ "$1" != --sshkeys ] || cat "$2" >> '${log}'; shift; done
  echo "${name.slice(2)}: $name" > '${root}/etc/pve/nodes/pve1/${folder}/'$id.conf ;;
set) while [ $# -gt 0 ]; do [ "$1" != --sshkeys ] || { printf 'key ' >> '${log}'; cat "$2" >> '${log}'; }; shift; done ;;
template) echo 'template: 1' >> '${root}/etc/pve/nodes/pve1/${folder}/'$2.conf ;;
esac`;
  stub('qm', guest('qemu-server', '--name'));
  stub('pct', guest('lxc', '--hostname'));
  for (const t of ['pvesh', 'ha-manager', 'apt-get']) stub(t, note);
  stub('pveum', `${note}\n[ "$2" != list ] || echo '[]'`);
  stub(
    'pveam',
    `${note}\n[ "$1" != available ] || printf 'system %s\\n' alpine-3.9-default_20190224_amd64.tar.xz alpine-3.24-default_20261105_amd64.tar.xz alpine-3.24-default_20261105_arm64.tar.xz debian-13-standard_13.6-1_amd64.tar.zst debian-13-standard_13.6-1_arm64.tar.zst`,
  );
  stub('wget', `${note}\ncase "$*" in *SUMS*) echo "abc  debian-13-generic-amd64.qcow2" ;; esac`);
  // Reads its input to the end, as the real one does: otherwise the pipe before it can break.
  stub('sha512sum', 'cat >/dev/null');
  stub(
    'pvesm',
    `case "$1" in
status) echo 'Name Type Status Total Used Available %'
  for s in local local-zfs local-lvm vm-zfs ceph-vm vm-pool; do echo "$s x active 1000000000 1 104857600 1%"; done ;;
path) case "$2" in *:vztmpl/*) echo "/template/\${2#*vztmpl/}" ;; *) echo "/iso/\${2#*iso/}" ;; esac ;;
esac`,
  );
  stub('pvecm', "echo 'Quorate:          Yes'");
  stub('hostname', 'echo pve1');
  stub('nproc', 'echo 16');
  stub('flock', `[ ! -e '${dir}/busy' ]`);
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, STRATAPROX_ROOT: root };
  return {
    dir,
    bin,
    root,
    env,
    put,
    stub,
    fail: (verb: string) => writeFileSync(join(dir, 'fail'), verb),
    busy: () => writeFileSync(join(dir, 'busy'), ''),
    log: () => readFileSync(log, 'utf8').split('\n').filter(Boolean),
    conf: (id: number, kind = 'qemu-server') => {
      const f = join(root, `etc/pve/nodes/pve1/${kind}/${id}.conf`);
      return existsSync(f) ? readFileSync(f, 'utf8') : null;
    },
    run: (script: string, ...args: string[]) => {
      const file = join(dir, 'script');
      writeFileSync(file, script);
      const r = spawnSync('bash', [file, ...args], { env, encoding: 'utf8' });
      return { code: r.status, out: r.stdout + r.stderr };
    },
    remove: () => rmSync(dir, { recursive: true, force: true }),
  };
}

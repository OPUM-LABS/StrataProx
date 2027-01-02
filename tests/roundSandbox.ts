// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { join } from 'node:path';

/**
 * A server for the steps of a round: the files of the cluster, and stand-ins for the tools of
 * Proxmox VE that move, stop and start guests in them. `on/<id>` = it runs.
 */
export function roundSandbox() {
  const root = mkdtempSync('/tmp/spx-round-');
  const bin = join(root, 'bin');
  const at = (...p: string[]) => join(root, ...p);
  for (const d of [
    'bin',
    'on',
    'root',
    'run',
    'boot',
    'etc/pve/ha',
    'etc/network',
    'proc/sys/kernel/random',
  ])
    mkdirSync(at(d), { recursive: true });
  for (const n of ['pve1', 'pve2', 'pve3'])
    for (const k of ['qemu-server', 'lxc'])
      mkdirSync(at('etc/pve/nodes', n, k), { recursive: true });
  const tool = (name: string, body: string) => {
    writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  const N = `${root}/etc/pve/nodes`;
  const note = (name: string) => `echo "${name} $*" >> '${root}/log'`;
  const guest = (name: string, dir: string) =>
    tool(
      name,
      `f=$(ls '${N}'/*/${dir}/$2.conf 2>/dev/null | head -n1)
case "$1" in
  status) [ -n "$f" ] || exit 2; [ -e '${root}/on/'$2 ] && echo 'status: running' || echo 'status: stopped' ;;
  config) [ -n "$f" ] || exit 2; cat "$f" ;;
  shutdown|stop) ${note(name)}; rm -f '${root}/on/'$2 ;;
  start) ${note(name)}; touch '${root}/on/'$2 ;;
  reboot) ${note(name)}; [ ! -e '${root}/deaf' ] ;;
  destroy) ${note(name)}; rm -f "$f" ;;
  migrate) ${note(name)}; [ ! -e '${root}/stuck' ] || { echo 'storage is not there'; exit 1; }; mv "$f" '${N}/'$3/${dir}/ ;;
  set) ${note(name)}; shift; id=$1; shift
    while [ $# -gt 1 ]; do
      k=\${1#--}
      if [ "$k" = delete ]; then sed -i.bak "/^$2:/d" "$f"
      else sed -i.bak "/^$k:/d" "$f"; echo "$k: $2" >> "$f"; fi
      rm -f "$f.bak"; shift 2
    done ;;
  restore) ${note(name)}; printf 'hostname: files\\nnet0: name=eth0,bridge=vmbr1\\nmp0: /mnt/data,mp=/data\\n' > '${N}/pve1/lxc/'$2.conf ;;
  agent|guest|exec) echo "asked $*" ;;
esac`,
    );
  guest('qm', 'qemu-server');
  guest('pct', 'lxc');
  tool('qmrestore', `${note('qmrestore')}\n[ ! -e '${root}/stuck' ] || exit 1\nprintf 'name: web\\nnet0: virtio=02:00:00:00:00:01,bridge=vmbr1\\nhostpci0: 01:00.0\\nonboot: 1\\n' > '${N}/pve1/qemu-server/'$2.conf`); // prettier-ignore
  // The backup jobs: `jobs/<id>` holds the guests of one.
  const jobs = `if [[ "$2" = /cluster/backup* ]]; then
  how=$1; f='${root}/jobs/'\${2#/cluster/backup/}; shift 2; id=
  while [ $# -gt 0 ]; do case "$1" in --id) f='${root}/jobs/'$2 ;; --vmid) id=$2 ;; esac; shift; done
  case $how in
    get) [ -f "$f" ] || { echo 'No such job' >&2; exit 2; }; printf '{"id":"x","vmid":"%s"}\\n' "$(cat "$f")" ;;
    *) [ ! -e '${root}/stuck' ] || exit 1; mkdir -p '${root}/jobs'; printf %s "$id" > "$f" ;;
  esac
  exit
fi`;
  tool('pvesh', `${note('pvesh')}\n${jobs}\nIFS=/ read -r _ _ n k id _ <<< "$2"\nd=lxc; [ "$k" = lxc ] || d=qemu-server\n[ -e '${root}/stuck' ] || mv '${N}/'$n/$d/$id.conf '${N}/'$4/$d/`); // prettier-ignore
  tool('ha-manager', `${note('ha-manager')}\nif [ "$3" = enable ]; then for f in '${N}/'$4/qemu-server/*.conf; do id=$(basename "$f" .conf); ! grep -q "vm: $id" '${root}/etc/pve/ha/resources.cfg' || mv "$f" '${N}/pve3/qemu-server/'; done; fi
if [ "$3" = disable ] && [ ! -e '${root}/keeps' ]; then for f in '${N}/pve3/qemu-server/'*.conf; do id=$(basename "$f" .conf); ! grep -q "vm: $id" '${root}/etc/pve/ha/resources.cfg' || mv "$f" '${N}/'$4/qemu-server/; done; fi`); // prettier-ignore
  tool('hostname', `cat '${root}/name'`);
  // `copying` = Ceph still needs the disks of this server.
  tool(
    'ceph',
    `${note('ceph')}\ncase "$*" in 'osd ls-tree '*) printf '0\\n1\\n' ;; 'osd ok-to-stop '*) [ ! -e '${root}/copying' ] ;; esac`,
  );
  tool('sleep', 'exec /bin/sleep 0.02');
  tool('uname', 'echo 6.17.2-1-pve');
  // One unit at a time, as systemd does it.
  tool(
    'systemctl',
    `case "$1" in
  is-active) p=$(cat '${root}/pid' 2>/dev/null) && kill -0 "$p" 2>/dev/null ;;
  is-system-running) echo running ;;
  *) ${note('systemctl')} ;;
esac`,
  );
  tool(
    'systemd-run',
    `${note('systemd-run')}
while [ "\${1#-}" != "$1" ]; do case "$1" in --on-active=*) echo later >> '${root}/log'; exit 0 ;; esac; shift; done
nohup "$@" > /dev/null 2>&1 < /dev/null &
echo $! > '${root}/pid'`,
  );
  tool(
    'apt-get',
    `${note('apt-get')}
case "$*" in
  update) [ ! -e '${root}/offline' ] ;;
  '-s full-upgrade') cat '${root}/plan' ;;
  *) echo "installed"; touch '${root}/boot/vmlinuz-6.17.4-1-pve' ;;
esac`,
  );
  tool('pvecm', "echo 'Quorate:          Yes'");
  tool('pvesm', "[ $1 != status ] || { echo 'Name Type Status Total'; echo 'store1 dir active 1'; echo 'store2 nfs inactive 0'; exit; }\necho \"asked $2\"; echo 'Volid Format Type Size VMID'; echo 'store1:backup/vzdump-qemu-100-2026_12_20-01_00_05.vma.zst vma.zst backup 1 100'"); // prettier-ignore
  tool('bash-tool', note('nic'));
  writeFileSync(at('name'), 'pve1\n');
  writeFileSync(at('plan'), 'Inst pve-manager [9.1.1] (9.1.2 Proxmox:9 [all])\n');
  writeFileSync(at('boot/vmlinuz-6.17.2-1-pve'), '');
  writeFileSync(at('proc/sys/kernel/random/boot_id'), '11111111-1111-4111-8111-111111111111\n');
  return {
    root,
    bin,
    at,
    tool,
    env: { STRATAPROX_ROOT: root, STRATAPROX_PATH: `${bin}:/usr/bin:/bin:/usr/sbin:/sbin`, STRATAPROX_WAIT: '10' }, // prettier-ignore
    put: (id: number, node: string, { type = 'vm', on = true, ha = false } = {}) => {
      writeFileSync(at('etc/pve/nodes', node, type === 'vm' ? 'qemu-server' : 'lxc', `${id}.conf`), 'net0: x\n'); // prettier-ignore
      if (on) writeFileSync(at('on', String(id)), '');
      if (ha) writeFileSync(at('etc/pve/ha/resources.cfg'), `vm: ${id}\n\tstate started\n`);
    },
    where: (id: number) =>
      ['pve1', 'pve2', 'pve3'].find((n) => ['qemu-server', 'lxc'].some((k) => existsSync(at('etc/pve/nodes', n, k, `${id}.conf`)))) ?? '', // prettier-ignore
    conf: (id: number, type = 'qemu-server') => readFileSync(at('etc/pve/nodes/pve1', type, `${id}.conf`), 'utf8'), // prettier-ignore
    log: () => (existsSync(at('log')) ? readFileSync(at('log'), 'utf8').trim().split('\n') : []),
    clear: () => rmSync(at('log'), { force: true }),
    move: (a: string, b: string) => renameSync(at(a), at(b)),
    remove: () => rmSync(root, { recursive: true, force: true }),
  };
}

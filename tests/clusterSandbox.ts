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
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/**
 * A fake three-server cluster for the cluster & storage script. The Proxmox VE and Ceph
 * commands are stubs that keep their state in files, so a second run sees what the first
 * one did. Every command that changes something is logged as "<host>: <command>".
 * Disks per server: nvme0n1 and nvme1n1 (serials S<n>0, S<n>1); `withData` puts a partition
 * on a disk, e.g. { pve2: 'nvme1n1' }.
 */
export interface ClusterSandbox {
  /** `answers`: what is typed at the questions, e.g. 'y\ny\n' (none: nobody answers). */
  run: (args: string[], answers?: string) => { out: string; code: number };
  /** The same for the app: the answers wait where the service puts them. */
  inApp: (answers: string[]) => { out: string; code: number };
  log: () => string[];
  /** Let the other servers join the cluster. */
  join: (...hosts: string[]) => void;
  /** Addresses that do not answer pings. */
  down: (...ips: string[]) => void;
  /** Sets a state file of the fake cluster (e.g. `cluster` holds its name). */
  write: (file: string, content: string) => void;
  /** A file under the fake root (e.g. `etc/pve/notifications.cfg`), null if missing. */
  file: (path: string) => string | null;
  /** Puts a file under the fake root before a run. */
  put: (path: string, content: string) => void;
  /** Where a file under the fake root really is. */
  path: (path: string) => string;
  cleanup: () => void;
}

export function clusterSandbox(
  script: string,
  withData: Record<string, string> = {},
): ClusterSandbox {
  const root = mkdtempSync(join(tmpdir(), 'strataprox-cluster-'));
  const state = join(root, 'state');
  const bin = join(root, 'bin');
  mkdirSync(state, { recursive: true });
  mkdirSync(bin, { recursive: true });
  mkdirSync(join(root, 'etc/pve'), { recursive: true });
  writeFileSync(
    join(state, 'data'),
    Object.entries(withData)
      .map(([h, d]) => `${h} ${d}`)
      .join('\n') + '\n',
  );
  writeFileSync(join(state, 'log'), '');
  // The admins have passwords and Ceph mails already: only the tests about them take that away.
  mkdirSync(join(root, 'etc/pve/priv'), { recursive: true });
  writeFileSync(join(root, 'etc/pve/priv/shadow.cfg'), 'alice:hash:\nbob:hash:\n');
  writeFileSync(join(state, 'mail-host'), 'mail.example.com\n');
  const stub = (name: string, body: string) => {
    writeFileSync(
      join(bin, name),
      `#!/bin/bash\nS=${state}\nH=\${STRATAPROX_FAKE_HOST:-pve1}\nlog() { echo "$H: ${name} $*" >> "$S/log"; }\n${body}\n`,
    );
    chmodSync(join(bin, name), 0o755);
  };
  stub('hostname', 'echo "$H"');
  stub('id', 'echo 0');
  stub('pveversion', 'echo "pve-manager/9.1.2/abc (running kernel: 6.14.8-2-pve)"');
  stub(
    'pvecm',
    `case "$1" in
  status) [ -f "$S/cluster" ] || exit 2; echo "Name:             $(cat "$S/cluster")"; cat "$S/qdevice" 2>/dev/null; true ;;
  create) log "$@"; echo "$2" > "$S/cluster"; echo pve1 > "$S/members" ;;
  add) log "$@"; echo "$H" >> "$S/members" ;;
  qdevice) log "$@"; echo Qdevice > "$S/qdevice" ;;
  nodes) [ -f "$S/members" ] || exit 2
    echo "Membership information"; echo "    Nodeid      Votes Name"
    i=0; while read -r m; do i=$((i + 1)); echo "         $i          1 $m"; done < "$S/members" ;;
esac`,
  );
  stub(
    'pvesh',
    `case "$1" in
  get) if [ "\${3:-}" = --pending ]; then
      [ -f "$S/unapplied" ] && echo '[{"state": "new"}]' || echo '[]'; exit 0; fi
    case "$2" in */storage/pbs1/content) [ -e "$S/no-backups-list" ] && exit 1; cat "$S/backups" 2>/dev/null || echo '[]'; exit 0 ;; esac
    if [ "$2" != /cluster/options ]; then
      printf '['; grep -F "$2 " "$S/objects" 2>/dev/null | cut -d' ' -f2- | paste -sd, - ; printf ']'; exit 0; fi
    printf '{"migration":%s,"ha":%s%s}' "$(cat "$S/migration" 2>/dev/null || echo null)" "$(cat "$S/ha" 2>/dev/null || echo null)" "$(cat "$S/next-id" 2>/dev/null)" ;;
  create) log "$@"; path="$2"
    case "$path" in /cluster/sdn/zones|/cluster/sdn/vnets) touch "$S/unapplied" ;; esac
    case "$path" in /cluster/notifications/endpoints/*)
      f="$STRATAPROX_ROOT/etc/pve/notifications.cfg"; mkdir -p "$(dirname "$f")"
      { [ -s "$f" ] && echo; echo "\${path##*/}: $4"; echo "	$5 $6" | tr -d -; } >> "$f" ;;
    esac
    shift 2; o=; while [ $# -gt 1 ]; do k="\${1#--}"; [ "$k" = subnet ] && k=cidr; o="$o,\\"$k\\":\\"$2\\""; shift 2; done
    echo "$path {\${o#,}}" >> "$S/objects" ;;
  set) log "$@"; [ "$2" != /cluster/firewall/options ] || sed -i.old "s/^enable: .*/enable: $4/" "$STRATAPROX_ROOT/etc/pve/firewall/cluster.fw"; [ "$2" != /cluster/sdn ] || rm -f "$S/unapplied"
    if [ "$2" = /access/password ]; then mkdir -p "$STRATAPROX_ROOT/etc/pve/priv"; echo "\${4%@*}:hash:" >> "$STRATAPROX_ROOT/etc/pve/priv/shadow.cfg"; fi
    case "\${4:-}" in
      lower=*) n="\${4#lower=}"; printf ',"next-id":{"lower":"%s","upper":"%s"}' "\${n%%,*}" "\${n##*=}" > "$S/next-id" ;;
      secure,network=*) printf '{"type": "secure", "network": "%s"}' "\${4#*=}" > "$S/migration" ;;
      shutdown_policy=*) printf '{"shutdown_policy": "%s"}' "\${4#*=}" > "$S/ha" ;;
    esac ;;
esac`,
  );
  stub(
    'pveum',
    `list() { printf '['; sep=; while read -r l; do printf '%s%s' "$sep" "$l"; sep=,; done < <(cat "$S/$1" 2>/dev/null); printf ']'; }
case "$1 $2" in
  "group list") list groups ;;
  "group add") log "$@"; printf '{"groupid":"%s","comment":"x"}\\n' "$3" >> "$S/groups" ;;
  "acl list") list acl ;;
  "acl modify") log "$@"; printf '{"path":"%s","propagate":1,"roleid":"%s","type":"group","ugid":"%s"}\\n' "$3" "$7" "$5" >> "$S/acl" ;;
  "user list") list users ;;
  "user add") log "$@"; printf '{"enable":1,"groups":"admins","userid":"%s"}\\n' "$3" >> "$S/users" ;;
esac`,
  );
  stub('ping', 'for a; do t=$a; done; grep -qx "$t" "$S/down" 2>/dev/null && exit 1; exit 0');
  stub(
    'ssh',
    `t="\${@: -2:1}"; t=\${t#root@}; host=pve\${t: -1}
grep -qx "$t" "$S/down" 2>/dev/null && exit 255
STRATAPROX_FAKE_HOST=$host exec bash -c "\${@: -1}"`,
  );
  stub('sleep', '');
  stub('timeout', 'shift; exec "$@"');
  stub(
    'dpkg',
    `case "$2" in corosync-*|rsyslog|frr-*) grep -qx "$H $2" "$S/packages" 2>/dev/null ;; *) [ -f "$S/ceph-$H" ] ;; esac`,
  );
  stub('apt-get', 'log "$@"; for a; do p=$a; done; echo "$H $p" >> "$S/packages"');
  // Timers run until something stops them; `no-timer` = it has fired meanwhile.
  stub('systemctl', '[ "$1" = is-active ] && { [ ! -e "$S/no-timer" ]; exit; }; log "$@"');
  stub('systemd-run', 'log "$@"');
  for (const c of ['rsyslogd', 'logger', 'sshd', 'pvenode']) stub(c, 'log "$@"');
  stub(
    'pvesm',
    `log "$@"
case "$1" in
  add) printf '%s: %s\\n\\tcontent images\\n\\n' "$2" "$3" >> "${root}/etc/pve/storage.cfg" ;;
  set) mkdir -p "${root}/etc/pve/priv/storage"; if [ -r "$4" ]; then cp "$4" "${root}/etc/pve/priv/storage/$2.enc"; else echo new > "${root}/etc/pve/priv/storage/$2.enc"; fi ;;
esac`,
  );
  stub(
    'zpool',
    `case "$1" in
  list) grep "^$H " "$S/zpools" 2>/dev/null | cut -d' ' -f2; true ;;
  create) log "$@"; echo "$H $4" >> "$S/zpools" ;;
esac`,
  );
  stub(
    'pveceph',
    `log "$@"
case "$1 \${2:-}" in
  "install "*) touch "$S/ceph-$H" ;;
  "init "*) printf '[global]\\n\\tfsid = 1111-2222\\n' > "${root}/etc/pve/ceph.conf" ;;
  "mon create") echo "$H" >> "$S/mons" ;;
  "mgr create") echo "$H" >> "$S/mgrs" ;;
  "osd create") echo "$H \${3#/dev/}" >> "$S/osds" ;;
  "pool create") echo "$3" >> "$S/pools" ;;
esac`,
  );
  stub(
    'ceph',
    `case "$1 $2" in
  "mon dump") printf '{"mons":['; sep=; while read -r m; do printf '%s{"name":"%s"}' "$sep" "$m"; sep=,; done < <(cat "$S/mons" 2>/dev/null); printf ']}' ;;
  "quorum_status -f") printf '{"quorum_names":['; sep=; while read -r m; do grep -qx "$m" "$S/away" 2>/dev/null || { printf '%s"%s"' "$sep" "$m"; sep=,; }; done < <(cat "$S/mons" 2>/dev/null); printf ']}' ;;
  "mgr metadata") printf '['; sep=; while read -r m; do printf '%s{"name":"%s"}' "$sep" "$m"; sep=,; done < <(cat "$S/mgrs" 2>/dev/null); printf ']' ;;
  "--version ") cat "$S/ceph-version" 2>/dev/null; true ;;
  "osd pool") cat "$S/pools" 2>/dev/null; true ;;
  "config get") cat "$S/mail-host" 2>/dev/null; true ;;
  "config set") log "$@"; [ "$4" != mgr/alerts/smtp_host ] || echo "$5" > "$S/mail-host" ;;
  "config rm") log "$@"; rm -f "$S/mail-host" ;;
  "mgr module"|"alerts send") log "$@" ;;
  "health detail") [ ! -e "$S/no-mail" ] || echo "[WRN] ALERTS_SMTP_ERROR: unable to send alert email" ;;
esac`,
  );
  stub(
    'lsblk',
    `n=\${H#pve}
case "$*" in
  "-dn -o NAME,SERIAL") echo "nvme0n1 S\${n}0"; echo "nvme1n1 S\${n}1" ;;
  "-n -o NAME /dev/"*) d=\${4#/dev/}; echo "$d"
    cat "$S/osds" "$S/old-osds" 2>/dev/null | grep -qx "$H $d" && echo "└─ceph--1234--osd--block"
    grep -qx "$H $d" "$S/data" && echo "├─\${d}p1"; true ;;
  "-dn -o FSTYPE /dev/"*) echo "" ;;
  "-nr -o NAME,MOUNTPOINT,LABEL /dev/"*) d=\${4#/dev/}; echo "$d  "
    grep -qx "$H $d" "$S/old-osds" 2>/dev/null && echo "ceph--1234--osd--block  "
    grep -qx "$H $d" "$S/system" 2>/dev/null && echo "\${d}p3  rpool"
    grep -qx "$H $d" "$S/data" && echo "\${d}p1  tank"; true ;;
esac`,
  );

  // The volumes of Ceph name their cluster in the tags.
  stub(
    'lvs',
    `[ "$*" = "--noheadings -o devices,lv_tags" ] || exit 5
of() { grep "^$H " "$S/$1" 2>/dev/null | while read -r _ d; do echo "  /dev/$d(0) ceph.block_device=/dev/x,ceph.cluster_fsid=$2,ceph.osd_id=0,ceph.type=block,ceph.vdo=0"; done; }
echo "  /dev/sda3(0) "
of osds 1111-2222
of old-osds 9999-0000`,
  );

  const file = join(root, 'strataprox-cluster.sh');
  writeFileSync(file, script);
  const run = (args: string[], answers = '', env: Record<string, string> = {}) => {
    const r = spawnSync('bash', [file, ...args], {
      encoding: 'utf8',
      input: answers,
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { PATH: `${bin}:/usr/bin:/bin`, STRATAPROX_ROOT: root, HOME: root, ...env },
      timeout: 60_000,
    });
    return { out: `${r.stdout}${r.stderr}`, code: r.status ?? -1 };
  };
  return {
    run: (args, answers) => run(args, answers),
    inApp: (answers) => {
      const ask = join(root, 'ask');
      rmSync(ask, { recursive: true, force: true });
      mkdirSync(ask);
      // Whatever it asks after these gets no answer, which is a no.
      for (let i = 0; i < 40; i++) writeFileSync(join(ask, `answer-${i + 1}`), answers[i] ?? '');
      return run(['--apply'], '', { STRATAPROX_ASK: ask });
    },
    log: () => readFileSync(join(state, 'log'), 'utf8').split('\n').filter(Boolean),
    join: (...hosts) => writeFileSync(join(state, 'members'), `pve1\n${hosts.join('\n')}\n`),
    down: (...ips) => writeFileSync(join(state, 'down'), ips.join('\n') + '\n'),
    write: (f, content) => writeFileSync(join(state, f), content),
    file: (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : null),
    put: (path, content) => {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), content);
    },
    path: (path) => join(root, path),
    cleanup: () => {
      if (existsSync(root)) rmSync(root, { recursive: true, force: true });
    },
  };
}

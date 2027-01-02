// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Lets the self-hosted service set up a new server over SSH (PLAN.md v2.0 item 5). The block
 * installs the deploy key only on an empty server: no guests, no cluster, no storage besides
 * the installer's. The key is bound to a script that checks this again before every step, so
 * the server itself refuses, whatever the service asks for.
 *
 * A script that applies runs apart from the connection: it survives a lost one and a restart
 * of the service, which follows its output again later. Its questions wait in files under
 * `run` (see QUESTIONS in setupScript.ts) until the app has answered them.
 *
 * A newer service brings newer scripts: `update` puts them on the server before a step, so the
 * block is run only once. It changes nothing but these files.
 *
 * For tests, STRATAPROX_ROOT moves every path.
 */
import { DATA_DISKS } from './diskScript.ts';
import { RESTORED_FILE } from './restoreScript.ts';
import { derive } from '../model/derive.ts';
import { deviceName } from '../model/naming.ts';
import type { ProjectConfig } from '../model/schema.ts';

export const DEPLOY_FILENAME = 'strataprox-deploy.sh';
const DIR = '/usr/local/lib/strataprox-deploy';

export interface DeployTarget {
  /** A Proxmox VE server of the plan, or its Proxmox Backup Server. Default `pve`. */
  kind?: 'pve' | 'pbs';
  publicKey: string;
  /** Name of the planned cluster; '' for a single server. */
  cluster: string;
  /** Host names of the planned servers; none for a backup server the plan gives no name. */
  hosts: string[];
  /** The planned datastore of a backup server. */
  store?: string;
  /**
   * StrataProx itself just installed it: what older disks hold is no sign of a server in use.
   * The cluster script still takes only empty ones.
   */
  fresh?: boolean;
}

/** Shared by the block and the bound script; `refuse CODE [DETAIL]` comes from each. */
const GUARD = `guard() { # HOST first|later
  local host n=0 f back
  [ -d "$ROOT/etc/pve/nodes" ] || refuse pve
  host=$(hostname -s)
  case " $HOSTS " in *" $host "*) ;; *) refuse host "$host" ;; esac
  [ -z "$1" ] || [ "$1" = "$host" ] || refuse host "$host"
  # What the restore script of StrataProx brought back does not count.
  back=" $(cat "$ROOT${RESTORED_FILE}" 2>/dev/null | tr '\\n' ' ' || true) "
  for f in "$ROOT"/etc/pve/nodes/*/qemu-server/*.conf "$ROOT"/etc/pve/nodes/*/lxc/*.conf; do
    [ -e "$f" ] || continue
    f=\${f##*/}
    case "$back" in *" \${f%.conf} "*) ;; *) n=$((n + 1)) ;; esac
  done
  [ "$n" -eq 0 ] || refuse guests "$n"
  c=
  for f in "$ROOT/etc/pve/corosync.conf" "$ROOT/etc/corosync/corosync.conf"; do
    if [ -z "$c" ] && [ -e "$f" ]; then
      c=$(awk '$1 == "cluster_name:" { print $2; exit }' "$f")
      c=\${c:-?}
    fi
  done
  [ -n "$c" ] || return 0
  # Only the planned cluster, and only once this deployment has begun on the server.
  [ "$2" = later ] && [ "$c" = "$CLUSTER" ] || refuse cluster "$c"
  for f in "$ROOT"/etc/pve/nodes/*/; do
    f=$(basename "$f")
    case " $HOSTS " in *" $f "*) ;; *) refuse cluster "$c" ;; esac
  done
}
`;

/**
 * The backup server's guard: a Proxmox Backup Server of the plan with no datastore besides the
 * planned one, so that one in use is never touched.
 */
const PBS_GUARD = `guard() { # HOST first|later
  local host other
  command -v proxmox-backup-manager >/dev/null 2>&1 || refuse pbs
  host=$(hostname -s)
  # Without a name in the plan the confirmed host key alone tells it is the planned one.
  if [ -n "$HOSTS" ]; then
    case " $HOSTS " in *" $host "*) ;; *) refuse host "$host" ;; esac
    [ -z "$1" ] || [ "$1" = "$host" ] || refuse host "$host"
  fi
  other=$(proxmox-backup-manager datastore list --output-format json 2>/dev/null |
    tr -d ' \\n' | grep -o '"name":"[^"]*"' | cut -d'"' -f4 | grep -vxF "$STORE" | tr '\\n' ' ' || true)
  [ -z "\${other// /}" ] || refuse datastore "\${other% }"
  c=
}
`;

const guardOf = (target: DeployTarget) => (target.kind === 'pbs' ? PBS_GUARD : GUARD);

/** Takes the key out of root's keys; written in place, as Proxmox VE has a link there. */
const DROP_KEY = `drop_key() {
  local rest code=0
  [ -f "$KEYS" ] && grep -qF "$MARK" "$KEYS" || return 0
  rest=$(grep -vF "$MARK" "$KEYS") || code=$?
  [ "$code" -le 1 ] || { echo "Cannot read $KEYS." >&2; exit 1; }
  if [ -n "$rest" ]; then printf '%s\\n' "$rest" > "$KEYS"; else : > "$KEYS"; fi
}
`;

const head = ({
  cluster,
  hosts,
  kind = 'pve',
  store = 'store1',
}: DeployTarget) => `ROOT=\${STRATAPROX_ROOT:-}
KIND=${kind}
DIR=${DIR}
KEYS=$ROOT/root/.ssh/authorized_keys
MARK="command=\\"$DIR/deploy.sh\\""
CLUSTER='${cluster}'
HOSTS='${hosts.join(' ')}'
${kind === 'pbs' ? `STORE='${store}'\n` : ''}`;

const bound = (target: DeployTarget) => `#!/bin/bash
# Started by the StrataProx deploy key, whatever its owner asks for.
set -u
export PATH=$PATH:/usr/local/sbin:/usr/sbin:/sbin
${head(target)}refuse() { echo "strataprox-refused $*" >&2; exit 4; }
${guardOf(target)}${DROP_KEY}${target.kind === 'pbs' ? '' : DATA_DISKS}
RUN=$ROOT$DIR/run
boot() { cat /proc/sys/kernel/random/boot_id 2>/dev/null || true; }
alive() {
  [ -e "$RUN/pid" ] && [ ! -e "$RUN/exit" ] && [ "$(cat "$RUN/boot")" = "$(boot)" ] &&
    kill -0 "$(cat "$RUN/pid")" 2>/dev/null
}
this_run() { [ "$(cat "$RUN/id" 2>/dev/null)" = "$1" ] || { echo "This run is not on the server." >&2; exit 5; }; }

start() { # ID: runs the script from the input with --apply, apart from this connection
  rm -rf "$RUN"
  (umask 077; mkdir "$RUN"; head -c 2000000 > "$RUN/script"; : > "$RUN/log")
  [ -s "$RUN/script" ] || { rm -rf "$RUN"; echo "No script arrived." >&2; exit 2; }
  boot > "$RUN/boot"
  STRATAPROX_ASK=$RUN DEBIAN_FRONTEND=noninteractive setsid bash -c '
    umask 022
    code=0
    bash "$1/script" --apply > "$1/log" 2>&1 || code=$?
    echo "$code" > "$1/exit.new"
    mv "$1/exit.new" "$1/exit"
    if [ "$code" = 0 ] && [ -e "$1/reboot" ]; then sleep 5; reboot; fi
  ' _ "$RUN" < /dev/null > /dev/null 2>&1 9>&- &
  echo $! > "$RUN/pid"
  # Last, as it makes the run known.
  echo "$1" > "$RUN/id"
}

follow() { # FROM: the output from this byte on, questions and the end on stderr
  local from=$1 size last= asked= q beat=0
  while :; do
    alive || last=1
    size=$(($(wc -c < "$RUN/log")))
    if [ "$size" -gt "$from" ]; then
      tail -c "+$((from + 1))" "$RUN/log" | head -c "$((size - from))"
      from=$size
    fi
    q=$(cat "$RUN/question" 2>/dev/null)
    if [ "$q" != "$asked" ]; then echo "strataprox-question $q" >&2; asked=$q; fi
    [ -z "$last" ] || break
    # Ends this loop when nobody listens any more.
    beat=$((beat + 1))
    if [ $((beat % 20)) -eq 0 ]; then echo strataprox-alive >&2; fi
    sleep 0.5
  done
  if [ -e "$RUN/reboot" ]; then echo strataprox-reboot >&2; fi
  echo "strataprox-exit $(cat "$RUN/exit" 2>/dev/null || echo lost)" >&2
}

# Puts in the scripts of a newer service, sent as the file the block writes.
update() {
  local file=$ROOT/root/${DEPLOY_FILENAME} new next=$ROOT$DIR/deploy.sh.new
  new=$(mktemp) || exit 1
  trap 'rm -f "$new"' EXIT
  head -c 500000 > "$new"
  awk '/^STRATAPROX_BOUND$/ { exit } on { print } /<<.STRATAPROX_BOUND.$/ { on = 1 }' "$new" > "$next"
  if [ "$(head -n 1 "$next")" != '#!/bin/bash' ] || ! bash -n "$next" 2>/dev/null; then
    rm -f "$next"
    echo "No script of StrataProx arrived." >&2
    exit 2
  fi
  if cmp -s "$next" "$ROOT$DIR/deploy.sh"; then rm -f "$next"; else
    chmod 0755 "$next"
    mv "$next" "$ROOT$DIR/deploy.sh"
  fi
  cmp -s "$new" "$file" || { cat "$new" > "$file.new" && mv "$file.new" "$file"; } || exit 1
  echo "Up to date."
}

main() {
  local step host rest tmp id
  read -r step host rest <<< "\${SSH_ORIGINAL_COMMAND:-}"
  case "$host" in ''|*[!A-Za-z0-9-]*) step= ;; esac
  case "$step" in
    read) case "$rest" in *[!0-9.:,]*) step= ;; esac ;;
    check|dry-run|show-key|clean|remove|update) [ -z "$rest" ] || step= ;;
    apply|stop) [[ "$rest" =~ ^[0-9a-f]{16}$ ]] || step= ;;
    follow|answer) [[ "$rest" =~ ^[0-9a-f]{16}\\ [0-9]{1,12}$ ]] || step= ;;
    take-key) [[ "$rest" =~ ^ssh-(rsa|ed25519)\\ [A-Za-z0-9+/=]+$ && \${#rest} -lt 3000 ]] || step= ;;
    hand-over) [[ "$rest" =~ ^[0-9a-f]{16}$ ]] || step= ;;
    *) step= ;;
  esac
  # A backup server is only set up: it is not read, and it is in no cluster.
  case "$KIND $step" in "pbs read"|"pbs show-key"|"pbs take-key") step= ;; esac
  [ -n "$step" ] || { echo "This key cannot do that." >&2; exit 2; }
  id=\${rest%% *}
  case "$step" in
    follow)
      this_run "$id"
      follow "\${rest#* }"
      exit 0 ;;
    answer)
      this_run "$id"
      id=\${rest#* }
      case "$(cat "$RUN/question" 2>/dev/null)" in "$id "*) ;; *) echo "This question is not open." >&2; exit 5 ;; esac
      (umask 077; head -c 2000 > "$RUN/answer.new")
      mv "$RUN/answer.new" "$RUN/answer-$id"
      exit 0 ;;
    hand-over)
      # What the run keeps for the cluster (the backup token), handed over once.
      this_run "$id"
      cat "$RUN/hand-over" 2>/dev/null || true
      rm -f "$RUN/hand-over"
      exit 0 ;;
    stop)
      this_run "$id"
      if alive; then
        kill -TERM -- "-$(cat "$RUN/pid")"
        echo stopped > "$RUN/exit"
      fi
      exit 0 ;;
  esac
  exec 9> "$ROOT$DIR/lock" || exit 1
  flock -n 9 || { echo "Another step is running on this server." >&2; exit 3; }
  if alive; then echo "A script is still running on this server." >&2; exit 3; fi
  if [ "$step" = update ]; then
    update
    exit 0
  fi
  if [ "$step" = clean ] && [ -e "$ROOT/etc/pve/corosync.conf" ]; then
    # In a cluster the servers share root's keys: the last server takes the key out for all.
    rm -rf "$ROOT$DIR" "$ROOT/root/${DEPLOY_FILENAME}"
    exit 0
  fi
  if [ "$step" = remove ] || [ "$step" = clean ]; then
    drop_key
    rm -rf "$ROOT$DIR" "$ROOT/root/${DEPLOY_FILENAME}"
    echo "The deploy key is removed."
    exit 0
  fi
  guard "$host" later
  if [ "$step" = check ] && [ "$KIND" = pbs ]; then
    proxmox-backup-manager versions 2>/dev/null | head -n 1
    echo "$host has no datastore besides $STORE."
    lsblk -d -e 7,11,230 -o NAME,SIZE,SERIAL,MODEL 2>/dev/null
    exit 0
  fi
  if [ "$step" = check ]; then
    pveversion 2>/dev/null
    echo "$host has no guests and is in \${c:-no cluster}."
    lsblk -d -e 7,11,230 -o NAME,SIZE,SERIAL,MODEL 2>/dev/null
    used_disks
    exit 0
  fi
  if [ "$step" = show-key ]; then
    [ -e "$ROOT/root/.ssh/id_rsa" ] || ssh-keygen -q -t rsa -b 4096 -N '' -f "$ROOT/root/.ssh/id_rsa" || exit 1
    cut -d' ' -f1,2 "$ROOT/root/.ssh/id_rsa.pub"
    exit 0
  fi
  if [ "$step" = take-key ]; then
    grep -qF "$rest" "$KEYS" || printf '%s strataprox-join\\n' "$rest" >> "$KEYS"
    exit 0
  fi
  if [ "$step" = apply ]; then
    start "$rest"
    exit 0
  fi
  tmp=$(mktemp) || exit 1
  trap 'rm -f "$tmp"' EXIT
  head -c 2000000 > "$tmp"
  [ -s "$tmp" ] || { echo "No script arrived." >&2; exit 2; }
  if [ "$step" = read ]; then
    timeout 840 bash "$tmp" --stdout \${rest:+--peers "$rest"} < /dev/null 9>&-
    exit
  fi
  # Without --apply the script only shows what it would do.
  timeout 900 bash "$tmp" < /dev/null 2>&1 9>&-
}
main
`;

/** Storage the installer did not make tells of a server in use. */
const STORAGE_GUARD = `  OTHER=$({ zpool list -H -o name 2>/dev/null | grep -vx rpool
    vgs --noheadings -o vg_name 2>/dev/null | tr -d ' ' | grep -vx pve
    for o in "$ROOT"/var/lib/ceph/osd/*/; do if [ -d "$o" ]; then echo "Ceph \${o%/}"; fi; done
  } | tr '\\n' ' ' || true)
  [ -z "\${OTHER// /}" ] || refuse storage "\${OTHER% }"
`;

/** Names as Proxmox VE allows them; checked as they end up in a script. */
const SAFE = /^[A-Za-z0-9-]+$/;

/** The file the block writes to /root and runs; `update` gets it too. */
export function deployInstaller(target: DeployTarget): string {
  const { publicKey, cluster, hosts } = target;
  const pbs = target.kind === 'pbs';
  if (!/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(publicKey)) throw new Error('Not an ed25519 key');
  if (
    (cluster !== '' && !SAFE.test(cluster)) ||
    (hosts.length === 0 && !pbs) ||
    !hosts.every((h) => SAFE.test(h)) ||
    !/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(target.store ?? 'store1')
  )
    throw new Error('Not a valid name');
  return `#!/bin/bash
# StrataProx: lets the StrataProx service set up this new server over SSH.
${pbs ? '# Only for the planned backup server, with no datastore besides the planned one.' : "# Only for an empty server: no guests, no cluster, no storage besides the installer's."}
#
#   bash ${DEPLOY_FILENAME}            installs the key
#   bash ${DEPLOY_FILENAME} --remove   takes it away again
set -euo pipefail
${head(target)}LINE="restrict,$MARK ${publicKey} strataprox-deploy"
refuse() {
  case "$1" in
    pve) echo "This is no Proxmox VE server, or its service pve-cluster does not run." ;;
    host) echo "The plan has no server called $2. It has: $HOSTS." ;;
    guests) echo "This server or its cluster has $2 guests." ;;
    cluster) echo "This server is in the cluster $2 already." ;;
    storage) echo "This server has storage that the installer did not make: $2." ;;
    pbs) echo "This is no Proxmox Backup Server." ;;
    datastore) echo "This backup server has other datastores already: $2." ;;
  esac >&2
  echo "The deploy key was NOT installed. It is only for new, empty servers." >&2
  exit 4
}
${guardOf(target)}${DROP_KEY}
[ "$(id -u)" = 0 ] || [ -n "$ROOT" ] || { echo "Run this as root." >&2; exit 1; }
if [ "\${1:-}" = --remove ]; then
  drop_key
  rm -rf "$ROOT$DIR"
  rm -f "$ROOT/root/${DEPLOY_FILENAME}"
  echo "The deploy key is removed."
  exit 0
fi
[ $# -eq 0 ] || { echo "Unknown option: $1" >&2; exit 2; }

if [ "$KIND" = pbs ] || { [ -f "$ROOT$DIR/deploy.sh" ] && grep -qxF "$LINE" "$KEYS" 2>/dev/null; }; then
  guard '' later
else
  guard '' first
${target.fresh ? '' : STORAGE_GUARD}fi

install -d -m 0755 "$ROOT$DIR"
cat > "$ROOT$DIR/deploy.sh.new" <<'STRATAPROX_BOUND'
${bound(target)}STRATAPROX_BOUND
chmod 0755 "$ROOT$DIR/deploy.sh.new"
mv "$ROOT$DIR/deploy.sh.new" "$ROOT$DIR/deploy.sh"
if ! grep -qxF "$LINE" "$KEYS" 2>/dev/null; then
  drop_key
  install -d -m 0700 "$ROOT/root/.ssh"
  [ -e "$KEYS" ] || (umask 077; : > "$KEYS")
  # A last line without its end would swallow the key.
  if [ -s "$KEYS" ] && [ -n "$(tail -c 1 "$KEYS")" ]; then echo >> "$KEYS"; fi
  printf '%s\\n' "$LINE" >> "$KEYS"
fi

echo
echo "StrataProx can set up $(hostname -s) now. Compare this fingerprint in the app:"
echo "  $(ssh-keygen -lf "$ROOT/etc/ssh/ssh_host_ed25519_key.pub" | cut -d' ' -f2)"
`;
}

/**
 * What a server StrataProx installed runs at its first start: the block, once Proxmox VE is ready
 * for it. The block refuses without `pve-cluster`, and `pvecm updatecerts`, which pveproxy runs
 * before it starts, puts a link in the place of root's key file: a key written before is lost.
 * Nobody is there to try again, so this does it itself.
 */
export const firstBootScript = (block: string): string => `#!/bin/bash
# StrataProx: lets the deploy key in at the first boot.
KEYS=\${STRATAPROX_ROOT:-}/root/.ssh/authorized_keys
ready() {
  systemctl is-active --quiet pve-cluster && systemctl is-active --quiet pveproxy && [ -L "$KEYS" ]
}
let_in() (
${block}
)
# At most 5 minutes; then it is tried all the same.
for _ in {1..60}; do
  if ready; then break; fi
  sleep 5
done
for _ in {1..30}; do
  if let_in; then exit 0; fi
  sleep 10
done
exit 1
`;

/** The QDevice witness of a deployment from the app: when the plan has one with an address. */
export function deployableWitness(
  config: ProjectConfig,
): { hostname: string; address: string } | null {
  const address = config.cluster.qdeviceAddress;
  if (!derive(config).hasQDevice || !address) return null;
  return { hostname: deviceName(config, 'qdevice') ?? 'qdevice', address };
}

/** The key of the first server, which the QDevice witness lets in for `pvecm qdevice setup`. */
export const SERVER_KEY = /^ssh-(rsa|ed25519) [A-Za-z0-9+/=]{60,1000}$/;

/**
 * Prepares the QDevice witness, by hand or with its root password from the app: installs
 * corosync-qnetd and lets the first server in, as `pvecm qdevice setup` asks for it. It changes
 * nothing else; the cluster script then sets up the QDevice without a password.
 */
export function witnessScript(firstKey: string, cluster: string): string {
  if (!SERVER_KEY.test(firstKey)) throw new Error('Not a server key');
  if (!SAFE.test(cluster)) throw new Error('Not a valid name');
  return `#!/bin/bash
# StrataProx: makes this server the QDevice witness of the cluster ${cluster}.
# It installs corosync-qnetd and lets the cluster's first server in with its key.
set -euo pipefail
ROOT=\${STRATAPROX_ROOT:-}
KEY='${firstKey}'
KEYS=$ROOT/root/.ssh/authorized_keys
[ "$(id -u)" = 0 ] || [ -n "$ROOT" ] || { echo "Run this as root." >&2; exit 1; }
command -v apt-get >/dev/null 2>&1 || { echo "The witness needs Debian or a system based on it." >&2; exit 4; }
if ! dpkg -s corosync-qnetd >/dev/null 2>&1; then
  apt-get update
  DEBIAN_FRONTEND=noninteractive apt-get install -y corosync-qnetd
fi
install -d -m 0700 "$ROOT/root/.ssh"
if ! grep -qF "$KEY" "$KEYS" 2>/dev/null; then
  # A last line without its end would swallow the key.
  if [ -s "$KEYS" ] && [ -n "$(tail -c 1 "$KEYS")" ]; then echo >> "$KEYS"; fi
  printf '%s strataprox-qdevice\n' "$KEY" >> "$KEYS"
fi
echo "$(hostname -s) is ready to be the QDevice of ${cluster}."
`;
}

export function deployScript(target: DeployTarget): string {
  return `cat > "\${STRATAPROX_ROOT:-}/root/${DEPLOY_FILENAME}" <<'STRATAPROX_DEPLOY'
${deployInstaller(target)}STRATAPROX_DEPLOY
bash "\${STRATAPROX_ROOT:-}/root/${DEPLOY_FILENAME}"
`;
}

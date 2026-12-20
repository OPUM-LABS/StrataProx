/**
 * Lets the self-hosted service set up a new server over SSH (PLAN.md v2.0 item 5). The block
 * installs the deploy key only on an empty server: no guests, no cluster, no storage besides
 * the installer's. The key is bound to a script that checks this again before every step, so
 * the server itself refuses, whatever the service asks for.
 *
 * So far that script only shows what would change; it never passes `--apply` on.
 *
 * For tests, STRATAPROX_ROOT moves every path.
 */

export const DEPLOY_FILENAME = 'strataprox-deploy.sh';
const DIR = '/usr/local/lib/strataprox-deploy';

export interface DeployTarget {
  publicKey: string;
  /** Name of the planned cluster; '' for a single server. */
  cluster: string;
  /** Host names of the planned servers. */
  hosts: string[];
}

/** Shared by the block and the bound script; `refuse CODE [DETAIL]` comes from each. */
const GUARD = `guard() { # HOST first|later
  local host n=0 f
  [ -d "$ROOT/etc/pve/nodes" ] || refuse pve
  host=$(hostname -s)
  case " $HOSTS " in *" $host "*) ;; *) refuse host "$host" ;; esac
  [ -z "$1" ] || [ "$1" = "$host" ] || refuse host "$host"
  for f in "$ROOT"/etc/pve/nodes/*/qemu-server/*.conf "$ROOT"/etc/pve/nodes/*/lxc/*.conf; do
    if [ -e "$f" ]; then n=$((n + 1)); fi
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

/** Takes the key out of root's keys; written in place, as Proxmox VE has a link there. */
const DROP_KEY = `drop_key() {
  local rest code=0
  [ -f "$KEYS" ] && grep -qF "$MARK" "$KEYS" || return 0
  rest=$(grep -vF "$MARK" "$KEYS") || code=$?
  [ "$code" -le 1 ] || { echo "Cannot read $KEYS." >&2; exit 1; }
  if [ -n "$rest" ]; then printf '%s\\n' "$rest" > "$KEYS"; else : > "$KEYS"; fi
}
`;

const head = ({ cluster, hosts }: DeployTarget) => `ROOT=\${STRATAPROX_ROOT:-}
DIR=${DIR}
KEYS=$ROOT/root/.ssh/authorized_keys
MARK="command=\\"$DIR/deploy.sh\\""
CLUSTER='${cluster}'
HOSTS='${hosts.join(' ')}'
`;

const bound = (target: DeployTarget) => `#!/bin/bash
# Started by the StrataProx deploy key, whatever its owner asks for.
set -u
export PATH=$PATH:/usr/local/sbin:/usr/sbin:/sbin
${head(target)}refuse() { echo "strataprox-refused $*" >&2; exit 4; }
${GUARD}${DROP_KEY}
main() {
  local step host rest tmp
  read -r step host rest <<< "\${SSH_ORIGINAL_COMMAND:-}"
  case "$host" in ''|*[!A-Za-z0-9-]*) step= ;; esac
  [ -z "$rest" ] || step=
  case "$step" in check|dry-run|remove) ;; *) echo "This key cannot do that." >&2; exit 2 ;; esac
  exec 9> "$ROOT$DIR/lock" || exit 1
  flock -n 9 || { echo "Another step is running on this server." >&2; exit 3; }
  if [ "$step" = remove ]; then
    drop_key
    rm -rf "\${ROOT:?}$DIR" "$ROOT/root/${DEPLOY_FILENAME}"
    echo "The deploy key is removed."
    exit 0
  fi
  guard "$host" later
  if [ "$step" = check ]; then
    pveversion 2>/dev/null
    echo "$host has no guests and is in \${c:-no cluster}."
    lsblk -d -e 7,11,230 -o NAME,SIZE,SERIAL,MODEL 2>/dev/null
    exit 0
  fi
  tmp=$(mktemp) || exit 1
  trap 'rm -f "$tmp"' EXIT
  head -c 2000000 > "$tmp"
  [ -s "$tmp" ] || { echo "No script arrived." >&2; exit 2; }
  # Without --apply the script only shows what it would do.
  timeout 900 bash "$tmp" < /dev/null 2>&1 9>&-
}
main
`;

/** Names as Proxmox VE allows them; checked as they end up in a script. */
const SAFE = /^[A-Za-z0-9-]+$/;

export function deployScript(target: DeployTarget): string {
  const { publicKey, cluster, hosts } = target;
  if (!/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(publicKey)) throw new Error('Not an ed25519 key');
  if (
    (cluster !== '' && !SAFE.test(cluster)) ||
    hosts.length === 0 ||
    !hosts.every((h) => SAFE.test(h))
  )
    throw new Error('Not a valid name');
  return `cat > "\${STRATAPROX_ROOT:-}/root/${DEPLOY_FILENAME}" <<'STRATAPROX_DEPLOY'
#!/bin/bash
# StrataProx: lets the StrataProx service set up this new server over SSH.
# Only for an empty server: no guests, no cluster, no storage besides the installer's.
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
  esac >&2
  echo "The deploy key was NOT installed. It is only for new, empty servers." >&2
  exit 4
}
${GUARD}${DROP_KEY}
[ "$(id -u)" = 0 ] || [ -n "$ROOT" ] || { echo "Run this as root." >&2; exit 1; }
if [ "\${1:-}" = --remove ]; then
  drop_key
  rm -rf "\${ROOT:?}$DIR"
  rm -f "$ROOT/root/${DEPLOY_FILENAME}"
  echo "The deploy key is removed."
  exit 0
fi
[ $# -eq 0 ] || { echo "Unknown option: $1" >&2; exit 2; }

if [ -f "$ROOT$DIR/deploy.sh" ] && grep -qxF "$LINE" "$KEYS" 2>/dev/null; then
  guard '' later
else
  guard '' first
  OTHER=$({ zpool list -H -o name 2>/dev/null | grep -vx rpool
    vgs --noheadings -o vg_name 2>/dev/null | tr -d ' ' | grep -vx pve
    for o in "$ROOT"/var/lib/ceph/osd/*/; do if [ -d "$o" ]; then echo "Ceph \${o%/}"; fi; done
  } | tr '\\n' ' ' || true)
  [ -z "\${OTHER// /}" ] || refuse storage "\${OTHER% }"
fi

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
STRATAPROX_DEPLOY
bash "\${STRATAPROX_ROOT:-}/root/${DEPLOY_FILENAME}"
`;
}

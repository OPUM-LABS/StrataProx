// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { COLLECTOR_SCRIPT } from './collectorScript.ts';
import { untilHangup } from './untilHangup.ts';

/**
 * Lets the self-hosted service read a server over SSH (PLAN.md v2.0 item 3): installs the
 * collector, owned by root, and a key that can start only it. In a cluster Proxmox VE shares
 * root's keys between the servers, but the key works only where this script ran, as the
 * command it is bound to is missing elsewhere.
 *
 * For tests, STRATAPROX_ROOT moves every path.
 */

export const READER_FILENAME = 'strataprox-reader.sh';
const DIR = '/usr/local/lib/strataprox';

/**
 * The only thing the key can start; the client may add nothing but addresses to ping. It says which
 * one it is, as the collector does: an older one still reads, but not everything works with it.
 */
export const STARTER_SCRIPT = `#!/bin/bash
# Started by the StrataProx key, whatever its owner asks for: reads and changes nothing.
set -u
here=$(cd "$(dirname "$0")" && pwd)
asked=\${SSH_ORIGINAL_COMMAND:-}
peers=
# How the servers are just now; it may run beside a read, but only once at a time.
if [ "$asked" = look ]; then
  exec 9> "$here/look.lock" || exit 1
  flock -n 9 || { echo "A look is running already." >&2; exit 3; }
  exec timeout 60 bash "$here/collect.sh" --look-all < /dev/null
fi
case "$asked" in
  read) ;;
  'read --peers '*) peers=\${asked#read --peers } ;;
  *) echo "This key can only read." >&2; exit 2 ;;
esac
case "$peers" in *[!0-9.:,]*) echo "This key can only read." >&2; exit 2 ;; esac
[ "\${#peers}" -le 4000 ] || { echo "Too many addresses." >&2; exit 2; }
root=\${STRATAPROX_ROOT:-}
exec 9> "$here/lock" || exit 1
flock -n 9 || { echo "A read is running already." >&2; exit 3; }
echo "strataprox-starter $(sha256sum < "$here/read.sh" | cut -d' ' -f1)" >&2
echo "strataprox-collector $(sha256sum < "$here/collect.sh" | cut -d' ' -f1)" >&2
args=(--stdout)
nodes=("$root"/etc/pve/nodes/*/)
[ "\${#nodes[@]}" -gt 1 ] && args+=(--cluster)
[ -n "$peers" ] && args+=(--peers "$peers")
${untilHangup(840, 'bash "$here/collect.sh" "${args[@]}"')}exit "$code"
`;

/**
 * Takes the key and the collector away again, also where the script itself is gone. Several
 * servers of a cluster share root's keys, so the key goes from all of them.
 */
export function readerRemoval(): string {
  return `f="\${STRATAPROX_ROOT:-}/root/${READER_FILENAME}"
if [ ! -f "$f" ]; then echo "$f is missing, so nothing was taken away." >&2; exit 1; fi
bash "$f" --remove
`;
}

export function readerScript(publicKey: string): string {
  if (!/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(publicKey)) throw new Error('Not an ed25519 key');
  return `cat > "\${STRATAPROX_ROOT:-}/root/${READER_FILENAME}" <<'STRATAPROX_READER'
#!/bin/bash
# StrataProx: lets the StrataProx service read this server over SSH, and nothing else.
#
#   bash ${READER_FILENAME}            sets it up, or updates it
#   bash ${READER_FILENAME} --remove   takes the key and the scripts away again
#
# In a cluster one server is enough: it reads the others as "--cluster" does.
set -euo pipefail
ROOT=\${STRATAPROX_ROOT:-}
DIR=${DIR}
KEYS=$ROOT/root/.ssh/authorized_keys
MARK="command=\\"$DIR/read.sh\\""
LINE="restrict,$MARK ${publicKey} strataprox-read"
[ "$(id -u)" = 0 ] || [ -n "$ROOT" ] || { echo "Run this as root." >&2; exit 1; }

# Root's keys without the one of StrataProx. The file is written in place, as Proxmox VE has
# a link there.
drop_key() {
  local rest code=0
  [ -f "$KEYS" ] && grep -qF "$MARK" "$KEYS" || return 0
  rest=$(grep -vF "$MARK" "$KEYS") || code=$?
  [ "$code" -le 1 ] || { echo "Cannot read $KEYS." >&2; exit 1; }
  install -d -m 0755 "$ROOT$DIR"
  (umask 077; cat "$KEYS" > "$ROOT$DIR/authorized_keys.bak")
  if [ -n "$rest" ]; then printf '%s\\n' "$rest" > "$KEYS"; else : > "$KEYS"; fi
}

if [ "\${1:-}" = --remove ]; then
  drop_key
  rm -rf "$ROOT$DIR"
  rm -f "$ROOT/root/${READER_FILENAME}"
  echo "The key and the scripts are removed."
  exit 0
fi
[ $# -eq 0 ] || { echo "Unknown option: $1" >&2; exit 2; }

install -d -m 0755 "$ROOT$DIR"
cat > "$ROOT$DIR/collect.sh.new" <<'STRATAPROX_COLLECTOR'
${COLLECTOR_SCRIPT}STRATAPROX_COLLECTOR
cat > "$ROOT$DIR/read.sh.new" <<'STRATAPROX_READ'
${STARTER_SCRIPT}STRATAPROX_READ
chmod 0755 "$ROOT$DIR/collect.sh.new" "$ROOT$DIR/read.sh.new"
mv "$ROOT$DIR/collect.sh.new" "$ROOT$DIR/collect.sh"
mv "$ROOT$DIR/read.sh.new" "$ROOT$DIR/read.sh"

if ! grep -qxF "$LINE" "$KEYS" 2>/dev/null; then
  drop_key
  install -d -m 0700 "$ROOT/root/.ssh"
  [ -e "$KEYS" ] || (umask 077; : > "$KEYS")
  # A last line without its end would swallow the key.
  if [ -s "$KEYS" ] && [ -n "$(tail -c 1 "$KEYS")" ]; then echo >> "$KEYS"; fi
  printf '%s\\n' "$LINE" >> "$KEYS"
fi

echo
echo "StrataProx can read $(hostname) now. Compare this fingerprint in the app:"
echo "  $(ssh-keygen -lf "$ROOT/etc/ssh/ssh_host_ed25519_key.pub" | cut -d' ' -f2)"
STRATAPROX_READER
bash "\${STRATAPROX_ROOT:-}/root/${READER_FILENAME}"
`;
}

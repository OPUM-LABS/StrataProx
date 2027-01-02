// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * Reads a Linux machine that is no Proxmox VE server: a machine beside the cluster, or a VM from the
 * inside. Another script than the collector, as nothing of what that one needs is there: no
 * Proxmox tools, often no Perl. It prints files as they are, line by line, and
 * engine/machineRead.ts makes sense of them.
 *
 * For tests, STRATAPROX_ROOT moves every path.
 */

export const MACHINE_FILENAME = 'strataprox-machine.sh';
const DIR = '/usr/local/lib/strataprox';

export const MACHINE_SCRIPT = `#!/bin/sh
# StrataProx: tells what is installed on this machine. Read-only: it changes nothing.
# Started by the key of StrataProx, whatever its owner asks for.
#
# It prints: the name of the machine and of its system, its kernel, the hardware addresses of its
# network cards, the installed packages with their versions, which services still run from files
# that an update has replaced, and what the kernel says about the processor. Of each container of
# Docker and Podman that runs: its name, its image and the packages in it. No passwords, keys,
# settings or contents of other files.
#
# Uses only what every Linux has. A line of a file begins with a blank, a heading with \\001:
# so nothing that stands in a file, also in one of a container, can pass for a heading.
set -u
export LC_ALL=C
exec < /dev/null
ROOT=\${STRATAPROX_ROOT:-}
[ -n "$ROOT" ] || PATH=/usr/sbin:/usr/bin:/sbin:/bin:/usr/local/sbin:/usr/local/bin:/snap/bin
case "\${SSH_ORIGINAL_COMMAND:-read}" in read) ;; *) echo "This key can only read." >&2; exit 2 ;; esac
have() { command -v "$1" > /dev/null 2>&1; }
here=$(cd "$(dirname "$0")" && pwd)
if have flock; then
  exec 9> "$here/lock" || exit 1
  flock -n 9 || { echo "A read is running already." >&2; exit 3; }
fi
echo "strataprox-collector $(sha256sum < "$0" | cut -d' ' -f1)" >&2

START=$(date +%s)
FIELDS='^(Package|Status|Version|Source): '
heading() { printf '\\001%s\\n' "$*"; }
# The empty line ends a last line that has no end.
lines() { tr -d '\\000' | sed 's/^/ /'; echo; }
system() { grep -E '^(ID|VERSION_ID|VERSION_CODENAME)='; }

heading host; { hostname 2> /dev/null || cat "$ROOT/proc/sys/kernel/hostname"; } | lines
heading os; for f in /etc/os-release /usr/lib/os-release; do
  [ -r "$ROOT$f" ] && { system < "$ROOT$f"; break; }
done | lines
heading kernel; head -c 600 "$ROOT/proc/version" | lines
heading uname; uname -r | lines
# In a container the kernel belongs to the machine below.
if tr '\\000' '\\n' < "$ROOT/proc/1/environ" 2> /dev/null | grep -q '^container='; then heading inside; fi
heading macs; for d in "$ROOT"/sys/class/net/*; do
  [ -e "$d/device" ] && cat "$d/address"
done 2> /dev/null | lines

if have rpm && rpm -q --quiet -f /etc/os-release 2> /dev/null; then
  heading rpm
  # An older rpm, as SLES 15 has it, knows nothing of streams, and then prints nothing at all.
  for stream in '%{MODULARITYLABEL}' '(none)'; do
    [ -n "$(rpm -q --qf "$stream" -f /etc/os-release 2> /dev/null)" ] || continue
    rpm -qa --qf "%{NAME}\\t%{EPOCHNUM}:%{VERSION}-%{RELEASE}\\t%{SOURCERPM}\\t$stream\\t%{VENDOR}\\n" 2> /dev/null; break
  done | lines
elif [ -r "$ROOT/var/lib/dpkg/status" ]; then
  heading dpkg; grep -E "$FIELDS" "$ROOT/var/lib/dpkg/status" | lines
else
  for f in /lib/apk/db/installed /usr/lib/apk/db/installed; do
    [ -r "$ROOT$f" ] || continue
    heading apk; grep -E '^[PVo]:' "$ROOT$f" | lines; break
  done
fi

# What still runs from files that an update has replaced: number of the process and name of the file.
old=$(grep -HE ' ..x. .* /.* \\(deleted\\)$' "$ROOT"/proc/[0-9]*/maps 2> /dev/null |
  grep -vE ' /(dev|memfd|run|tmp|var/tmp|SYSV)[^ ]*.* \\(deleted\\)$' |
  sed -n 's,^.*/proc/\\([0-9]*\\)/maps:.*/\\([^/]*\\) (deleted)$,\\1 \\2,p' | sort -u | head -n 3000)
heading old; printf '%s\\n' "$old" | lines
heading units; for p in $(printf '%s\\n' "$old" | cut -d' ' -f1 | sort -un); do
  printf '%s %s\\t%s\\n' "$p" "$(sed -n 's/^0:://p; s/^1:name=systemd://p' "$ROOT/proc/$p/cgroup" 2> /dev/null | head -n 1)" \\
    "$(head -n 1 "$ROOT/proc/$p/comm" 2> /dev/null)"
done | lines

if [ -d "$ROOT/sys/devices/system/cpu/vulnerabilities" ]; then
  heading cpu; for f in "$ROOT"/sys/devices/system/cpu/vulnerabilities/*; do
    printf '%s %s\\n' "\${f##*/}" "$(head -n 1 "$f" 2> /dev/null)"
  done | lines
  heading mitigations; tr ' ' '\\n' < "$ROOT/proc/cmdline" | sed -n 's/^mitigations=//p' | lines
  heading processor; { grep -m 1 '^vendor_id' "$ROOT/proc/cpuinfo"; grep -m 1 -ow hypervisor "$ROOT/proc/cpuinfo"; } | lines
fi

# ------------------------------------------------------------ containers of Docker and Podman
# Their files are asked for with \`cp\`, which never leaves the container; nothing is run in it.
seen=
n=0
left=0
room=40000000
from() { timeout 60 "$tool" cp "$id:$1" - 2> /dev/null | tar -xOf - 2> /dev/null | head -c 60000000 | tr -d '\\000'; }
# All files of a folder. Taken out of the archive they would run together where one has no last line
# end, so the archive itself is read: what fills up its blocks ends every file.
each() { timeout 60 "$tool" cp "$id:$1" - 2> /dev/null | head -c 60000000 | tr '\\000' '\\n'; }
apps() {
  tool=$1
  have "$tool" || return 0
  ids=$(timeout 60 "$tool" ps -q --no-trunc 2> /dev/null) || { heading silent; return 0; }
  for id in $ids; do
    case "$id" in *[!0-9a-f]*) continue ;; esac
    case " $seen " in *" $id "*) continue ;; esac
    seen="$seen $id"
    n=$((n + 1))
    [ "$n" -le 300 ] || { left=$((left + 1)); continue; }
    heading "app $id"
    timeout 30 "$tool" inspect --type container --format '{{.Name}} {{.Config.Image}}' "$id" 2> /dev/null | head -c 2000 | lines
    if [ "$room" -le 0 ] || [ $(($(date +%s) - START)) -gt 420 ]; then heading late; continue; fi
    os=$(from /usr/lib/os-release | system | head -c 2000)
    [ -n "$os" ] || os=$(from /etc/os-release | system | head -c 2000)
    heading os; printf '%s\\n' "$os" | lines
    kind=dpkg
    got=$(from /var/lib/dpkg/status | grep -E "$FIELDS" | head -c 3000001)
    # Images without a shell have a file for each package.
    [ -n "$got" ] || { kind=single; got=$(each /var/lib/dpkg/status.d | grep -E "$FIELDS" | head -c 3000001); }
    for f in /lib/apk/db/installed /usr/lib/apk/db/installed; do
      [ -n "$got" ] || { kind=apk; got=$(from "$f" | grep -E '^[PVo]:' | head -c 3000001); }
    done
    [ -n "$got" ] || continue
    heading "$kind"; printf '%s\\n' "$got" | lines
    [ "\${#got}" -le 3000000 ] || heading cut
    room=$((room - \${#got}))
  done
}
apps docker
apps podman
[ "$left" = 0 ] || heading "left $left"
# Others that run, but that neither of the two has told about: Kubernetes, or those of other users.
others=$(cat "$ROOT"/proc/[0-9]*/cgroup 2> /dev/null |
  grep -oE '(docker|libpod|cri-containerd|crio|kubepods[^ ]*)[-/:][0-9a-f]{64}' | grep -oE '[0-9a-f]{64}$' | sort -u |
  while read -r id; do case " $seen " in (*" $id "*) ;; (*) echo "$id" ;; esac; done | wc -l | tr -d ' ')
[ "$others" = 0 ] || heading "others $others"
heading end
`;

/** Takes the key and the script away again. */
export const machineRemoval = (): string => `f="\${STRATAPROX_ROOT:-}/root/${MACHINE_FILENAME}"
if [ ! -f "$f" ]; then echo "$f is missing, so nothing was taken away." >&2; exit 1; fi
sh "$f" --remove
`;

/**
 * The block for a root shell. Why it cannot be set up it says in a line of its own, which the
 * service turns into words: “strataprox-no proxmox”.
 */
export function machineSetup(publicKey: string): string {
  if (!/^ssh-ed25519 [A-Za-z0-9+/=]+$/.test(publicKey)) throw new Error('Not an ed25519 key');
  return `cat > "\${STRATAPROX_ROOT:-}/root/${MACHINE_FILENAME}" <<'STRATAPROX_SETUP'
#!/bin/sh
# StrataProx: lets StrataProx read what is installed on this machine, and nothing else.
#
#   sh ${MACHINE_FILENAME}            sets it up, or updates it
#   sh ${MACHINE_FILENAME} --remove   takes the key and the script away again
set -eu
umask 022
ROOT=\${STRATAPROX_ROOT:-}
DIR=${DIR}
KEYS=$ROOT/root/.ssh/authorized_keys
MARK="command=\\"$DIR/machine.sh\\""
LINE="restrict,$MARK ${publicKey} strataprox-machine"
no() { echo "strataprox-no $1"; echo "$2" >&2; exit 5; }
[ "$(id -u)" = 0 ] || [ -n "$ROOT" ] || no root "Run this as root."

# Root's keys without the one of StrataProx; written in place, so its rights stay.
drop_key() {
  [ -f "$KEYS" ] && grep -qF "$MARK" "$KEYS" || return 0
  rest=$(grep -vF "$MARK" "$KEYS") || [ $? = 1 ] || { echo "Cannot read $KEYS." >&2; exit 1; }
  if [ -n "$rest" ]; then printf '%s\\n' "$rest" > "$KEYS"; else : > "$KEYS"; fi
}

if [ "\${1:-}" = --remove ]; then
  drop_key
  rm -f "$ROOT$DIR/machine.sh" "$ROOT$DIR/lock" "$ROOT/root/${MACHINE_FILENAME}"
  rmdir "$ROOT$DIR" 2> /dev/null || true
  echo "The key and the script are removed."
  exit 0
fi
[ $# -eq 0 ] || { echo "Unknown option: $1" >&2; exit 2; }

if [ -d "$ROOT/etc/pve" ] || [ -e "$ROOT/usr/sbin/proxmox-backup-manager" ]; then
  no proxmox "This is a Proxmox server. Connect it under “Read over SSH”."
fi
sshd=$(PATH=$PATH:/usr/sbin:/usr/local/sbin command -v sshd || true)
if [ -n "$sshd" ] && "$sshd" -T 2> /dev/null | grep -qix 'permitrootlogin no'; then
  no login "The SSH server lets nobody in as root. Allow it for keys that can start only one command: PermitRootLogin forced-commands-only"
fi

mkdir -p "$ROOT$DIR"
chmod 755 "$ROOT$DIR"
cat > "$ROOT$DIR/machine.sh.new" <<'STRATAPROX_MACHINE'
${MACHINE_SCRIPT}STRATAPROX_MACHINE
chmod 755 "$ROOT$DIR/machine.sh.new"
mv "$ROOT$DIR/machine.sh.new" "$ROOT$DIR/machine.sh"

if ! grep -qxF "$LINE" "$KEYS" 2> /dev/null; then
  drop_key
  [ -d "$ROOT/root/.ssh" ] || mkdir -m 700 "$ROOT/root/.ssh"
  [ -e "$KEYS" ] || (umask 077; : > "$KEYS")
  # A last line without its end would swallow the key.
  if [ -s "$KEYS" ] && [ -n "$(tail -c 1 "$KEYS")" ]; then echo >> "$KEYS"; fi
  printf '%s\\n' "$LINE" >> "$KEYS"
  # SELinux keeps sshd from a file without the right mark.
  if [ -z "$ROOT" ] && command -v restorecon > /dev/null 2>&1; then restorecon -R /root/.ssh || true; fi
fi

echo
echo "StrataProx can read $(hostname 2> /dev/null || cat /proc/sys/kernel/hostname) now. Compare this fingerprint in the app:"
echo "  $(ssh-keygen -lf "$ROOT/etc/ssh/ssh_host_ed25519_key.pub" | cut -d' ' -f2)"
STRATAPROX_SETUP
sh "\${STRATAPROX_ROOT:-}/root/${MACHINE_FILENAME}"
`;
}

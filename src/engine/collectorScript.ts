/**
 * The collector script (PLAN.md v1.4 item 1): run once per server, it reads the hardware and
 * the Proxmox VE setup into one JSON file that the app loads. Read-only apart from writing
 * that file. Uses only what a Proxmox VE host has: bash, perl with JSON::PP, iproute2,
 * util-linux and the Proxmox tools; anything missing becomes `null`.
 *
 * For tests, STRATAPROX_SYS and STRATAPROX_ROOT move /sys and the root of /etc and /proc.
 */

export const COLLECTOR_VERSION = 1;
export const COLLECTOR_FILENAME = 'strataprox-collect.sh';

export const COLLECTOR_SCRIPT = `#!/bin/bash
# StrataProx collector v${COLLECTOR_VERSION}
# Reads this server's hardware and Proxmox VE setup into one JSON file for StrataProx.
# Read-only: it changes nothing on the server; it only writes its own output file.
#
#   bash ${COLLECTOR_FILENAME}             writes /root/strataprox-<host>.json
#   bash ${COLLECTOR_FILENAME} --stdout    prints the JSON instead
#   bash ${COLLECTOR_FILENAME} --out FILE  writes FILE
#
# The file holds serial numbers, MAC and IP addresses. StrataProx reads it in your browser
# only; nothing is uploaded.
set -u
export LC_ALL=C
SYS=\${STRATAPROX_SYS:-/sys}
ROOT=\${STRATAPROX_ROOT:-}
LIMIT=\${STRATAPROX_TIMEOUT:-20}
OUT=
STDOUT=0
while [ $# -gt 0 ]; do
  case "$1" in
    --stdout) STDOUT=1 ;;
    --out) shift; OUT=\${1:-} ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done
command -v perl >/dev/null 2>&1 && perl -MJSON::PP -e 1 2>/dev/null || {
  echo "perl with JSON::PP is needed (it comes with Proxmox VE)." >&2; exit 1; }
[ "$(id -u)" = 0 ] || [ -n "\${STRATAPROX_SYS:-}" ] ||
  echo "Note: not root, so serial numbers and some details may be missing." >&2

have() { command -v "$1" >/dev/null 2>&1; }
run() { if have timeout; then timeout "$LIMIT" "$@" 2>/dev/null; else "$@" 2>/dev/null; fi; }
# stdin as a JSON string (no trailing newline)
str() { perl -MJSON::PP -0777 -e 'my $s = <STDIN> // ""; $s =~ s/\\n+\\z//; print JSON::PP->new->allow_nonref->encode($s)'; }
s() { printf '%s' "$1" | str; }
# a file as a JSON string, or null
file() { if [ -r "$ROOT$1" ]; then str < "$ROOT$1"; else echo null; fi; }
# all readable files matching a pattern, each after a "# path" line, or null
files() {
  local p f out="" pats
  read -ra pats <<< "$1"
  for p in "\${pats[@]}"; do for f in $ROOT$p; do [ -r "$f" ] && out+="# \${f#"$ROOT"}"$'\\n'"$(cat "$f")"$'\\n'; done; done
  if [ -n "$out" ]; then s "$out"; else echo null; fi
}
# a command's text output as a JSON string, or null
text() {
  have "$1" || { echo null; return; }
  local o; o=$(run "$@") || true
  if [ -n "$o" ]; then s "$o"; else echo null; fi
}
# a command's JSON output (checked), or null
json() {
  have "$1" || { echo null; return; }
  run "$@" | perl -MJSON::PP -0777 -e 'my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") };
    print defined $d ? JSON::PP->new->utf8->canonical->encode($d) : "null"'
}
# a /sys value as a JSON string, or null
val() { if [ -r "$1" ]; then local v; v=$(cat "$1" 2>/dev/null) && s "$v" || echo null; else echo null; fi; }
bool() { if "$@"; then echo true; else echo false; fi; }

dmi() {
  local d="$SYS/class/dmi/id" k first=1
  printf '{'
  for k in sys_vendor product_name product_serial product_version board_vendor board_name \\
    board_serial chassis_serial bios_vendor bios_version bios_date; do
    [ $first = 1 ] || printf ','; first=0
    printf '"%s":%s' "$k" "$(val "$d/$k")"
  done
  printf '}'
}

nics() {
  local d n first=1 max perm fw drv pci
  printf '['
  for d in "$SYS"/class/net/*; do
    n=\${d##*/}
    [ -e "$d/device" ] && [ ! -e "$d/wireless" ] || continue
    max=$(run ethtool "$n" | awk '/Supported link modes:/{f=1} /Supported pause/{f=0} f' |
      grep -o '[0-9]*base' | sed 's/base//' | sort -n | tail -n 1)
    perm=$(run ethtool -P "$n" | awk '{print $NF}')
    fw=$(run ethtool -i "$n" | sed -n 's/^firmware-version: //p')
    drv=$(basename "$(readlink "$d/device/driver" 2>/dev/null)" 2>/dev/null)
    pci=$(basename "$(readlink "$d/device" 2>/dev/null)" 2>/dev/null)
    [ $first = 1 ] || printf ','; first=0
    printf '{"name":%s,"speed":%s,"max":%s,"state":%s,"mac":%s,"permMac":%s,"driver":%s,"firmware":%s,"pci":%s}' \\
      "$(s "$n")" "$(val "$d/speed")" "$(s "$max")" "$(val "$d/operstate")" "$(val "$d/address")" \\
      "$(s "$perm")" "$(s "$drv")" "$(s "$fw")" "$(s "$pci")"
  done
  printf ']'
}

ceph_json() {
  if [ -r "$ROOT/etc/pve/ceph.conf" ] && have ceph; then json ceph "$@" -f json; else echo null; fi
}

HOST=$(hostname 2>/dev/null || echo unknown)
TMP=$(mktemp 2>/dev/null || echo "/tmp/strataprox-$$.json")
trap 'rm -f "$TMP"' EXIT
{
  printf '{"strataprox":"collector","version":${COLLECTOR_VERSION},'
  printf '"collectedAt":%s,' "$(s "$(date -u +%Y-%m-%dT%H:%M:%SZ)")"
  printf '"system":{'
  printf '"hostname":%s,"fqdn":%s,' "$(s "$HOST")" "$(text hostname -f)"
  printf '"pveversion":%s,"kernel":%s,' "$(text pveversion)" "$(text uname -r)"
  printf '"dmi":%s,"cpu":%s,' "$(dmi)" "$(json lscpu -J)"
  printf '"meminfo":%s,' "$(file /proc/meminfo)"
  printf '"uefi":%s,' "$(bool test -d "$SYS/firmware/efi")"
  printf '"secureBoot":%s,' "$(text mokutil --sb-state)"
  printf '"iommuGroups":%s,' "$(ls "$SYS/kernel/iommu_groups" 2>/dev/null | wc -l | tr -d ' ')"
  printf '"cpuFlags":%s,' "$(s "$(grep -m1 -o -w -E 'vmx|svm' "$ROOT/proc/cpuinfo" 2>/dev/null)")"
  printf '"timezone":%s' "$(file /etc/timezone)"
  printf '},'
  printf '"network":{'
  printf '"nics":%s,' "$(nics)"
  printf '"links":%s,"addresses":%s,"routes":%s,' "$(json ip -j -d link)" "$(json ip -j addr)" "$(json ip -j route)"
  printf '"interfaces":%s,"interfacesD":%s,' "$(file /etc/network/interfaces)" "$(files '/etc/network/interfaces.d/*')"
  printf '"resolv":%s,"hosts":%s,' "$(file /etc/resolv.conf)" "$(file /etc/hosts)"
  printf '"lldp":%s,' "$(json lldpctl -f json)"
  printf '"sdn":%s' "$(files '/etc/pve/sdn/*.cfg')"
  printf '},'
  printf '"storage":{'
  printf '"disks":%s,' "$(json lsblk -J -b -o NAME,PATH,SIZE,ROTA,TRAN,TYPE,MODEL,SERIAL,VENDOR,WWN,FSTYPE,MOUNTPOINT,RM,HCTL)"
  printf '"zpoolList":%s,"zpoolStatus":%s,' "$(text zpool list -H -p -o name,size,alloc,health)" "$(text zpool status)"
  printf '"vgs":%s,"pvs":%s,' "$(json vgs --reportformat json --units b)" "$(json pvs --reportformat json --units b)"
  printf '"storageCfg":%s,"pveStorage":%s,' "$(file /etc/pve/storage.cfg)" "$(json pvesh get /storage --output-format json)"
  printf '"multipath":%s,' "$(text multipath -ll)"
  printf '"cephStatus":%s,"cephOsdTree":%s' "$(ceph_json -s)" "$(ceph_json osd tree)"
  printf '},'
  printf '"cluster":{'
  printf '"status":%s,' "$(json pvesh get /cluster/status --output-format json)"
  printf '"corosync":%s,' "$(file /etc/pve/corosync.conf)"
  printf '"ha":%s' "$(text ha-manager status)"
  printf '},'
  printf '"guests":%s,' "$(json pvesh get /cluster/resources --type vm --output-format json)"
  printf '"operations":{'
  printf '"sources":%s,' "$(files '/etc/apt/sources.list /etc/apt/sources.list.d/*')"
  printf '"subscription":%s,' "$(text pvesubscription get)"
  printf '"timeSync":%s' "$(text chronyc tracking)"
  printf '}}\\n'
} > "$TMP"

perl -MJSON::PP -0777 -e 'JSON::PP->new->utf8->decode(<STDIN>); 1' < "$TMP" 2>/dev/null || {
  echo "The collected data is not valid JSON; please report this. Raw output: $TMP" >&2
  trap - EXIT; exit 1; }
if [ "$STDOUT" = 1 ]; then cat "$TMP"; exit 0; fi
OUT=\${OUT:-$ROOT/root/strataprox-$HOST.json}
cp "$TMP" "$OUT" && chmod 600 "$OUT" &&
  echo "Written: $OUT  (load it in StrataProx: Read from servers)"
`;

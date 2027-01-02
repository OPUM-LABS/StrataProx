// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { INSIDE_PART } from './insideScript.ts';
import { LOOK_PART } from './lookScript.ts';
/**
 * The collector script (PLAN.md v1.4 item 1): it reads the hardware and the Proxmox VE setup
 * into one JSON file that the app loads. With --hosts or --cluster (v1.5 item 2) it also reads
 * other servers over SSH, sending itself to each, and bundles all of them into one file. Read-only apart from writing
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
#   bash ${COLLECTOR_FILENAME}                   writes /root/strataprox-<host>.json
#   bash ${COLLECTOR_FILENAME} --cluster         also reads every other server of this cluster
#   bash ${COLLECTOR_FILENAME} --hosts a,b,...   also reads these servers (name, address or user@host)
#   bash ${COLLECTOR_FILENAME} --peers a:9000,b  also pings these addresses, with the MTU given
#                                                (default 1500) and fragmentation off
#   bash ${COLLECTOR_FILENAME} --stdout          prints the JSON instead
#   bash ${COLLECTOR_FILENAME} --out FILE        writes FILE
#   bash ${COLLECTOR_FILENAME} --look-all        only looks how all servers are just now, in seconds:
#                                                load, disks, tasks, storages; prints JSON
#
# Other servers are read over SSH (as root unless user@host is given) with the keys that are
# there; without a key, ssh asks for the password. Only this script is sent; it runs there
# read-only and prints its JSON back. A server that cannot be read is listed with its error.
#
# The file holds serial numbers, MAC and IP addresses, the operating systems and installed packages
# of the servers and guests, the names and images of the containers of Docker and Podman, the names
# of the accounts with their permissions, the firewall rules, which known programs run in the guests
# and the private addresses they talk to (into a VM it looks only with a tag of its own),
# and the mail addresses that get the notifications; no passwords or keys. It is for
# StrataProx only: on its website the browser reads the file and sends it nowhere; a StrataProx of
# your own keeps what was read on the machine it runs on.
set -u
export LC_ALL=C
SYS=\${STRATAPROX_SYS:-/sys}
ROOT=\${STRATAPROX_ROOT:-}
LIMIT=\${STRATAPROX_TIMEOUT:-20}
OUT=
STDOUT=0
HOSTS=
CLUSTER=0
LOOK=0
PEERS=
SELF=\${BASH_SOURCE[0]:-$0}
while [ $# -gt 0 ]; do
  case "$1" in
    --stdout) STDOUT=1 ;;
    --out) shift; OUT=\${1:-} ;;
    --hosts) shift; HOSTS=\${1:-} ;;
    --cluster) CLUSTER=1 ;;
    --look) LOOK=1 ;;
    --look-all) LOOK=2 CLUSTER=1 ;;
    --peers) shift; PEERS=\${1:-} ;;
    -h|--help) sed -n '2,22p' "$SELF"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
  shift
done
case "$PEERS" in *[!0-9.:,]*) echo "--peers takes IPv4 addresses, each with an optional :MTU, separated by commas." >&2; exit 2 ;; esac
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
# only the lines of a file that match, so nothing secret can come along, or null
only() {
  [ -r "$ROOT$2" ] || { echo null; return; }
  s "$(grep -E "$1" "$ROOT$2" 2>/dev/null)"
}
# every guest's hardware lines and the times of its snapshots, without their names, notes,
# users, passwords and keys
guest_configs() {
  local f out=""
  for f in "$ROOT"/etc/pve/nodes/*/qemu-server/*.conf "$ROOT"/etc/pve/nodes/*/lxc/*.conf; do
    [ -r "$f" ] || continue
    out+="# \${f#"$ROOT"}"$'\\n'"$(sed '/^\\[/,$d' "$f" | grep -E '^(net|ipconfig|ide|sata|scsi|virtio|mp|hostpci|usb|dev|virtiofs)[0-9]+:|^(rootfs|boot|onboot|ostype|agent|cpu|swap|lxc\\.mount\\.entry):')"$'\\n'
    out+="$(sed -n '/^\\[/,$p' "$f" | grep -E '^snaptime: [0-9]+$')"$'\\n'
  done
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

# Cards and USB devices that a guest could get, without their serial numbers. Left out: bridges
# and the like, virtual functions, and USB hubs.
devices() {
  perl -MJSON::PP -e 'my $sys = shift;
    my $read = sub { open my $f, "<", $_[0] or return ""; my $v = <$f> // ""; $v =~ s/\\s+\\z//; utf8::decode($v); $v };
    my (@pci, @usb);
    for my $d (glob "$sys/bus/pci/devices/*") {
      my $class = $read->("$d/class");
      next if -e "$d/physfn" || $class !~ /^0x(01|02|03|04|0880|0b|0c03|12)/;
      my $link = sub { my $l = readlink("$d/$_[0]") // ""; $l =~ s{.*/}{}; $l };
      my ($render) = map { m{([^/]+)$} } glob "$d/drm/renderD*";
      push @pci, { address => $d =~ m{([^/]+)$}, class => $class, driver => $link->("driver"),
        group => $link->("iommu_group"), render => $render // "",
        map { $_ => $read->("$d/$_") } qw(vendor device subsystem_vendor subsystem_device) };
    }
    for my $d (glob "$sys/bus/usb/devices/*") {
      my ($path) = $d =~ m{([^/]+)$};
      next if $path =~ /:/ || !-r "$d/idVendor" || $read->("$d/bDeviceClass") eq "09";
      my ($tty) = map { m{/(tty(?:USB|ACM)\\d+)$} } glob("$d/*/tty*"), glob("$d/*/tty/tty*");
      push @usb, { path => $path, tty => $tty // "",
        map { $_ => $read->("$d/$_") } qw(idVendor idProduct manufacturer product) };
    }
    print JSON::PP->new->utf8->canonical->encode({ pci => \\@pci, usb => \\@usb })' "$SYS" 2>/dev/null || echo null
}

# The resource mappings of the cluster: names, servers, IDs and paths, without descriptions.
mappings() {
  local f out=""
  for f in pci usb directory; do
    [ -r "$ROOT/etc/pve/mapping/$f.cfg" ] || continue
    out+="# /etc/pve/mapping/$f.cfg"$'\\n'"$(grep -E '^[^[:space:]#]|^[[:space:]]+map[[:space:]]' "$ROOT/etc/pve/mapping/$f.cfg" | sed 's/,description=[^,]*//; s/description=[^,]*,//')"$'\\n'
  done
  if [ -n "$out" ]; then s "$out"; else echo null; fi
}

# Who is told about failures: kinds, mail and Gotify servers, recipients and rules. No user names,
# passwords, tokens or notes; of a webhook only that it is there, as its address can be a secret.
notifications() {
  local f="$ROOT/etc/pve/notifications.cfg"
  [ -d "$ROOT/etc/pve" ] || { echo null; return; }
  # Without the file there are only the built-in ones.
  [ -e "$f" ] || { echo '""'; return; }
  [ -r "$f" ] || { echo null; return; }
  s "$(awk '
    /^[a-z]+:/ { kind = $1; print; next }
    kind == "webhook:" && $1 != "disable" { next }
    $1 ~ /^(server|port|mode|mailto|mailto-user|from-address|disable|target|match-field|match-severity|match-calendar|invert-match)$/ { print }
  ' "$f" | sed -E '/^[[:space:]]+server[[:space:]]/ { s#//[^/@]*@#//#; s/[?#].*$//; }')"
}

# Users who may do everything, as user@realm: without names, mail addresses, keys and notes.
admins() {
  [ -r "$ROOT/etc/pve/user.cfg" ] || { echo null; return; }
  s "$(awk -F: '
    $1 == "user" { on[$2] = $3 }
    $1 == "group" { members[$2] = $3 }
    $1 == "acl" && $2 == "1" && $3 == "/" && ("," $5 ",") ~ /,Administrator,/ { who = who "," $4 }
    END {
      n = split(who, list, ",")
      for (i = 1; i <= n; i++) {
        if (substr(list[i], 1, 1) == "@") { m = split(members[substr(list[i], 2)], more, ",")
          for (k = 1; k <= m; k++) seen[more[k]] = 1 }
        else seen[list[i]] = 1
      }
      for (u in seen) if (on[u] == "1") print u
    }' "$ROOT/etc/pve/user.cfg" | sort)"
}

# Where the logs go besides this server: only the addresses.
log_servers() {
  local f found=0
  for f in "$ROOT"/etc/rsyslog.conf "$ROOT"/etc/rsyslog.d/*.conf; do [ -r "$f" ] && found=1; done
  [ "$found" = 1 ] || { [ -d "$ROOT/etc/pve" ] && echo '""' || echo null; return; }
  s "$(cat "$ROOT"/etc/rsyslog.conf "$ROOT"/etc/rsyslog.d/*.conf 2>/dev/null | grep -vE '^[[:space:]]*#' |
    sed -nE 's/.*omfwd.*[Tt]arget="([^"]+)".*/\\1/p; s/^[^#"]*[[:space:]]@@?(\\([^)]*\\))?([A-Za-z0-9.-]+).*/\\2/p' | sort -u)"
}

# Which time servers chrony is told to ask: only their names, not the keys that can stand there.
time_servers() {
  [ -r "$ROOT/etc/chrony/chrony.conf" ] || { echo null; return; }
  s "$(sed -nE 's/^[[:space:]]*(server|pool|peer)[[:space:]]+([A-Za-z0-9.:-]+).*/\\2/p' \\
    "$ROOT"/etc/chrony/chrony.conf "$ROOT"/etc/chrony/sources.d/*.sources "$ROOT"/etc/chrony/conf.d/*.conf 2>/dev/null)"
}

# What certificate the web interface shows: Proxmox VE's own, one from ACME, or an uploaded one.
certificate() {
  local d="$ROOT/etc/pve/nodes/$HOST"
  [ -d "$d" ] || { echo null; return; }
  if grep -qE '^acme(domain[0-9]+)?:' "$d/config" 2>/dev/null; then echo '"acme"'
  elif [ -e "$d/pveproxy-ssl.pem" ]; then echo '"custom"'
  else echo '"self-signed"'; fi
}

# The addresses that may manage the servers, from the firewall's IP set "management".
admin_sources() {
  [ -r "$ROOT/etc/pve/firewall/cluster.fw" ] || { [ -d "$ROOT/etc/pve" ] && echo '""' || echo null; return; }
  s "$(awk '/^\\[/ { on = (tolower($0) ~ /^\\[ipset management\\]/); next } on && $1 ~ /^[0-9]/ { print $1 }' "$ROOT/etc/pve/firewall/cluster.fw")"
}

# The servers that get the figures of this cluster: kind, address and port.
metric_servers() {
  [ -r "$ROOT/etc/pve/status.cfg" ] || { [ -d "$ROOT/etc/pve" ] && echo '""' || echo null; return; }
  s "$(grep -E '^[a-z]+:|^[[:space:]]+(server|port|disable)[[:space:]]' "$ROOT/etc/pve/status.cfg")"
}

# The names of the ISO files (iso) or container templates (vztmpl), one list for each storage of
# this server that has any.
volumes() {
  local ids id first=1
  have pvesh || { echo null; return; }
  ids=$(run pvesh get "/nodes/$HOST/storage" --content "$1" --output-format json | perl -MJSON::PP -0777 -e '
    my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") }; exit 1 unless ref $d eq "ARRAY";
    print map { "$_->{storage}\\n" } grep { $_->{active} && $_->{storage} =~ /^[\\w.-]+$/ } @$d') || { echo null; return; }
  printf '['
  while read -r id; do
    [ -n "$id" ] || continue
    [ $first = 1 ] || printf ','; first=0
    json pvesh get "/nodes/$HOST/storage/$id/content" --content "$1" --output-format json
  done <<< "$ids"
  printf ']'
}

# What each disk reports about its health. A hard disk that sleeps is left alone, so none wakes up.
smart() {
  have smartctl || { echo null; return; }
  local d n w q first=1
  printf '['
  for d in "$SYS"/block/*; do
    n=\${d##*/}
    [ -e "$d/device" ] || continue
    q=never; [ "$(cat "$d/queue/rotational" 2>/dev/null)" = 0 ] || q=standby
    [ "$(cat "$d/removable" 2>/dev/null)" != 1 ] || continue
    case "$n" in nvme*c*n*) continue ;; esac
    [ $first = 1 ] || printf ','; first=0
    # What was written since the last restart: the seventh number of the kernel's statistics.
    w=$(awk '{ print $7; exit }' "$d/stat" 2>/dev/null)
    case "$w" in ''|*[!0-9]*) w=null ;; esac
    printf '{"name":%s,"sectorsSinceBoot":%s,"data":%s}' "$(s "$n")" "$w" \\
      "$(json smartctl -n $q -j -i -H -A -l devstat -l error "/dev/$n" |
      perl -MJSON::PP -0777 -e 'my $j = JSON::PP->new->utf8->canonical->allow_nonref;
        my $t = <STDIN> // ""; my $d = eval { $j->decode($t) };
        if ($t =~ /Device is in (?:STANDBY|SLEEP)/) { print q({"asleep":true}); exit }
        my @keep = qw(smart_status power_on_time logical_block_size ata_smart_attributes
          ata_device_statistics nvme_smart_health_information_log temperature
          scsi_grown_defect_list scsi_error_counter_log);
        print ref $d eq "HASH" ? $j->encode({ map { exists $d->{$_} ? ($_ => $d->{$_}) : () } @keep }) : "null"')"
  done
  printf ']'
}

# Services and mounts that failed or were restarted by systemd: name, state and count only.
services() {
  have systemctl || { echo null; return; }
  local o
  o=$(run systemctl show --no-pager -p Id -p ActiveState -p SubState -p NRestarts '*.service' '*.mount') || true
  [ -n "$o" ] || { echo null; return; }
  s "$(printf '%s\\n' "$o" | perl -MDigest::MD5=md5_hex -00 -ne '
    BEGIN { # NUT names some driver services by the checksum of the UPS name.
      if (open my $f, "<", shift @ARGV) {
        local $/ = "\\n";
        while (<$f>) { $ups{md5_hex("$1\\n")} = $1 if /^\\s*\\[([^\\]]+)\\]/ }
      }
    }
    next unless /^ActiveState=failed$/m || /^NRestarts=[1-9]/m;
    print "About=$ups{$1}\\n" if /^Id=nut-driver\\@MD5_([0-9a-f]{32})/m && $ups{$1};
    print' "$ROOT/etc/nut/ups.conf")"
}

# UPSs on USB, and whether NUT or apcupsd hears from one. Of NUT's files only the names of the
# monitored UPSs are read, never its users and passwords.
ups() {
  local d f v maker product hit u first=1
  printf '{"usb":['
  for d in "$SYS"/bus/usb/devices/*; do
    [ -r "$d/idVendor" ] && [ "$(cat "$d/bDeviceClass" 2>/dev/null)" != 09 ] || continue
    v=$(cat "$d/idVendor" 2>/dev/null); hit=0
    maker=$(cat "$d/manufacturer" 2>/dev/null); product=$(cat "$d/product" 2>/dev/null)
    # Makers of UPSs: APC, CyberPower, Eaton, EcoFlow, Tripp Lite, Phoenixtec.
    case "$v" in 051d|0764|0463|3746|09ae|06da) hit=1 ;; esac
    printf '%s' "$product" | grep -qiE '(^|[^a-z])ups([^a-z]|$)|uninterruptible' && hit=1
    # Or it says so itself: a USB power device of the kind "UPS".
    for f in "$d"/*/*/report_descriptor; do
      [ -r "$f" ] && od -An -v -tx1 "$f" 2>/dev/null | tr -s ' \\n' ' ' | grep -q '05 84 09 04' && hit=1
    done
    [ $hit = 1 ] || continue
    [ $first = 1 ] || printf ','; first=0
    printf '{"maker":%s,"product":%s}' "$(s "$maker")" "$(s "$product")"
  done
  printf '],"nut":'
  if have upsc; then
    printf '{"active":%s,"monitors":[' "$(text systemctl is-active nut-monitor)"
    first=1
    while read -r u; do
      case "$u" in ''|*[!][A-Za-z0-9_.@:-]*) continue ;; esac
      [ $first = 1 ] || printf ','; first=0
      printf '{"ups":%s,"status":%s,"runtime":%s,"load":%s}' "$(s "$u")" \\
        "$(text upsc "$u" ups.status < /dev/null)" "$(text upsc "$u" battery.runtime < /dev/null)" \\
        "$(text upsc "$u" ups.load < /dev/null)"
    done <<< "$(awk '$1 == "MONITOR" { gsub(/"/, "", $2); print $2 }' "$ROOT/etc/nut/upsmon.conf" 2>/dev/null)"
    printf ']}'
  else printf null; fi
  printf ',"apcupsd":'
  if have apcaccess; then
    printf '{"active":%s,"status":%s,"runtime":%s,"load":%s}' "$(text systemctl is-active apcupsd)" \\
      "$(s "$(run apcaccess status | sed -n 's/^STATUS *: *//p')")" \\
      "$(s "$(run apcaccess status | sed -n 's/^TIMELEFT *: *//p')")" \\
      "$(s "$(run apcaccess status | sed -n 's/^LOADPCT *: *//p')")"
  else printf null; fi
  # CyberPower's own program
  printf ',"other":%s}' "$([ "$(run systemctl is-active pwrstatd)" = active ] && echo true || echo false)"
}

# The swap of this server: where it is, how eagerly it is used, who uses it and how much a container
# may, and which processes Linux killed because memory ran out: their names and when, from the log
# of the kernel.
swap_use() {
  [ -r "$ROOT/proc/swaps" ] || { echo null; return; }
  { ! have journalctl || run journalctl -k -o short-unix --no-pager; } |
    grep -E 'oom-kill:|: memory: usage |: (anon|shmem) [0-9]+$|: \\[ *(pid|[0-9]+) *\\] |[Oo]ut of memory: Killed process ' | tail -n 50000 |
  perl -MJSON::PP -e 'my ($sys, $root, $log) = @ARGV; my %out = (guests => []);
    my $read = sub { open my $f, "<", $_[0] or return; local $/; <$f> };
    $out{devices} = [($read->("$root/proc/swaps") // "") =~ /^(\\/\\S+)/mg];
    $out{swappiness} = $1 + 0 if ($read->("$root/proc/sys/vm/swappiness") // "") =~ /^(\\d+)/;
    $out{killed} = $1 + 0 if ($read->("$root/proc/vmstat") // "") =~ /^oom_kill (\\d+)/m;
    for my $d (glob("$sys/fs/cgroup/lxc/*"), glob("$sys/fs/cgroup/qemu.slice/*.scope")) {
      my ($kind, $id) = $d =~ m{/(lxc|qemu\\.slice)/(\\d+)(?:\\.scope)?$} or next;
      my %g = (id => $id + 0, type => $kind eq "lxc" ? "container" : "vm");
      ($read->("$d/memory.swap.current") // "") =~ /^(\\d+)/ or next; $g{used} = $1 + 0;
      my $max = $read->("$d/memory.swap.max") // ""; $g{max} = $1 + 0 if $max =~ /^(\\d+)/;
      $g{killed} = $1 + 0 if ($read->("$d/memory.events") // "") =~ /^oom_kill (\\d+)/m;
      push @{ $out{guests} }, \\%g;
    }
    # Whose limit it was: that of the guest, one inside of it such as a Docker container, or none,
    # as the whole server ran out.
    # Before that line stand the limit, what filled it and the processes with their memory in pages.
    my (%is, %by, $skip);
    while (<STDIN>) {
      if (/: memory: usage (\\d+)kB, limit (\\d+)kB/) { %is = (limitBytes => $2 * 1024); %by = (); next }
      if (/: (anon|shmem) (\\d+)$/) { $is{$1} = $2 + 0; next }
      if (/: \\[ *pid *\\] +(.*)/) { my @c = split " ", $1; $skip = @c - 1; %by = (); next }
      if (/: \\[ *\\d+\\] +(.*)/) {
        my @c = split " ", $1, ($skip // 0) + 1; $by{$c[-1]} += $c[3] * 4096 if $skip && @c == $skip + 1 && $c[3] =~ /^\\d+$/; next }
      if (/ut of memory: Killed process \\d+ \\(.*\\) total-vm:\\d+kB, anon-rss:(\\d+)kB, file-rss:\\d+kB, shmem-rss:(\\d+)kB/) {
        $out{kills}[-1]{used} = ($1 + $2) * 1024 if $out{kills} && @{ $out{kills} }; next }
      my ($at, $rest) = /^(\\d+)\\.\\d+ .*?oom-kill:(.*)/ or next; my ($name) = $rest =~ /,task=(.*),pid=\\d+/ or next;
      my ($limit) = $rest =~ /,oom_memcg=([^,]*)/; my ($in) = $rest =~ /,task_memcg=([^,]*)/;
      my ($kind, $id) = ($limit // $in // "") =~ m{^/(lxc|qemu\\.slice)/(\\d+)};
      utf8::decode($name);
      push @{ $out{kills} }, { at => $at + 0, process => $name, (defined $id ? (id => $id + 0, type => $kind eq "lxc" ? "container" : "vm") : ()),
        limit => !defined $limit ? "server" : $limit =~ m{^/lxc/\\d+(/ns)?$} || $limit =~ m{^/qemu\\.slice/\\d+\\.scope$} ? "guest" : "inside",
        (defined $limit ? %is : ()), top => [map { utf8::decode(my $p = $_); { name => $p, used => $by{$_} } } grep { defined } (sort { $by{$b} <=> $by{$a} } keys %by)[0 .. 4]] };
      %is = (); %by = ();
    }
    splice @{ $out{kills} }, 0, -200 if $out{kills} && @{ $out{kills} } > 200;
    $out{kills} //= [] if $log;
    print JSON::PP->new->utf8->canonical->encode(\\%out)' "$SYS" "$ROOT" "$(! have journalctl || echo 1)" 2>/dev/null || echo null
}

# Bytes that each service, VM and container wrote to each SSD since the last restart, as the
# kernel counts them. A group holds its children too; less than 100 MB is left out.
writers() {
  [ -r "$SYS/fs/cgroup/cgroup.controllers" ] || { echo null; return; }
  perl -MJSON::PP -e 'my $sys = shift; my (%disk, %out);
    for my $d (glob "$sys/block/*") {
      open my $r, "<", "$d/queue/rotational" or next;
      next unless -e "$d/device" && (<$r> // "") =~ /^0/;
      open my $v, "<", "$d/dev" or next;
      chomp(my $id = <$v> // ""); (my $n = $d) =~ s{.*/}{}; $disk{$id} = $n;
    }
    for my $p (glob("$sys/fs/cgroup/*/io.stat"), glob("$sys/fs/cgroup/*/*/io.stat")) {
      open my $f, "<", $p or next;
      (my $g = $p) =~ s{^\\Q$sys\\E/fs/cgroup/|/io\\.stat$}{}g;
      while (<$f>) {
        my ($id, $n) = /^(\\d+:\\d+) .*?\\bwbytes=(\\d+)/ or next;
        $out{$disk{$id}}{$g} = $n + 0 if $disk{$id} && $n >= 1e8;
      }
    }
    print JSON::PP->new->utf8->canonical->encode(\\%out)' "$SYS" 2>/dev/null || echo null
}

# How the last backup jobs on this server ended: times, the guest of a single one and the result,
# without users and error texts.
backups() {
  have pvesh || { echo null; return; }
  run pvesh get "/nodes/$HOST/tasks" --typefilter vzdump --limit 100 --output-format json |
    perl -MJSON::PP -0777 -e 'my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") };
      print ref $d ne "ARRAY" ? "null" : JSON::PP->new->utf8->canonical->encode([ map {
        my $s = $_->{status} // "";
        { end => ($_->{endtime} // 0) + 0, guest => ($_->{id} // "") =~ /^(\\d+)$/ ? $1 + 0 : undef,
          result => $s eq "OK" ? "ok" : $s =~ /^WARNINGS/ ? "warnings" : "failed" }
      } grep { ($_->{type} // "") eq "vzdump" && $_->{endtime} } @$d ])'
}

# The backups each storage holds, by guest: when the newest one was made and whether the backup
# server has checked it, and how big it is. Without notes.
stored() {
  local ids id type first=1 one
  have pvesh || { echo null; return; }
  ids=$(run pvesh get "/nodes/$HOST/storage" --content backup --output-format json | perl -MJSON::PP -0777 -e '
    my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") }; exit 1 unless ref $d eq "ARRAY";
    print map { "$_->{storage} $_->{type}\\n" } grep { $_->{active} && $_->{storage} =~ /^[\\w.-]+$/ } @$d') || { echo null; return; }
  printf '['
  while read -r id type; do
    [ -n "$id" ] || continue
    one=$(LIMIT=90 run pvesh get "/nodes/$HOST/storage/$id/content" --content backup --output-format json |
      perl -MJSON::PP -0777 -e 'my ($id, $type) = @ARGV; @ARGV = ();
        my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") }; exit 1 unless ref $d eq "ARRAY";
        my %g;
        for my $b (sort { ($b->{ctime} // 0) <=> ($a->{ctime} // 0) } @$d) {
          next unless ($b->{vmid} // "") =~ /^\\d+$/;
          my $at = ($b->{ctime} // 0) + 0;
          my $state = ref $b->{verification} eq "HASH" ? $b->{verification}{state} // "" : "";
          my $g = $g{$b->{vmid}} //= { id => $b->{vmid} + 0, count => 0, newest => $at, damaged => 0, lastGood => undef, bytes => ($b->{size} // 0) + 0,
            verified => $state eq "ok" ? JSON::PP::true : $state eq "failed" ? JSON::PP::false : undef };
          $g->{count}++; $g->{damaged}++ if $state eq "failed";
          $g->{lastGood} //= $at if $state eq "ok";
        }
        print JSON::PP->new->utf8->canonical->encode({ storage => $id, type => $type, guests => [map { $g{$_} } sort { $a <=> $b } keys %g] })' "$id" "$type") || continue
    [ $first = 1 ] || printf ','; first=0
    printf '%s' "$one"
  done <<< "$ids"
  printf ']'
}

# The firewall files as they are, without comments: of the cluster, of this server, and of the
# guests on it. They come back with the guests after a loss.
firewall_rules() {
  [ -d "$ROOT/etc/pve" ] || { echo null; return; }
  perl -MJSON::PP -e 'my ($root, $host) = @ARGV;
    sub rules { open(my $f, "<", "$root$_[0]") or return ""; my $t = "";
      while (<$f>) { s/\\s*#.*//s; s/\\s+\\z//; $t .= "$_\\n" if length } $t }
    my %g;
    for (glob("$root/etc/pve/nodes/$host/qemu-server/*.conf"), glob("$root/etc/pve/nodes/$host/lxc/*.conf")) {
      next unless m{/(\\d+)\\.conf$}; my $t = rules("/etc/pve/firewall/$1.fw"); $g{$1} = $t if length $t }
    print JSON::PP->new->canonical->encode({ cluster => rules("/etc/pve/firewall/cluster.fw"),
      host => rules("/etc/pve/nodes/$host/host.fw"), guests => \\%g })' "$ROOT" "$HOST" 2>/dev/null || echo null
}

# Who may do what: accounts, groups, roles, permissions, pools, names of API tokens and where
# sign-ins are checked. Names, notes, mail addresses, second factors and secrets are left out:
# only the fields and settings named here are read.
access() {
  [ -r "$ROOT/etc/pve/user.cfg" ] || { echo null; return; }
  perl -MJSON::PP -e 'my $root = $ARGV[0]; my %d = map { $_ => [] } qw(users groups roles acl pools tokens realms);
    my $list = sub { [grep { length } split /[,; ]+/, $_[0] // ""] };
    open(my $f, "<", "$root/etc/pve/user.cfg") or exit 1;
    while (<$f>) { chomp; my @p = split /:/, $_, -1; my $k = shift @p // "";
      if ($k eq "user") { push @{$d{users}}, { id => $p[0], on => $p[1], until => $p[2] } }
      elsif ($k eq "group") { push @{$d{groups}}, { id => $p[0], users => $list->($p[1]) } }
      elsif ($k eq "role") { push @{$d{roles}}, { id => $p[0], privs => $list->($p[1]) } }
      elsif ($k eq "acl") { push @{$d{acl}}, { down => $p[0], path => $p[1], who => $list->($p[2]), roles => $list->($p[3]) } }
      elsif ($k eq "pool") { push @{$d{pools}}, { id => $p[0], storages => $list->($p[3]) } }
      elsif ($k eq "token") { push @{$d{tokens}}, { id => $p[0], privsep => $p[2] } } }
    my %ok = map { $_ => 1 } qw(server1 server2 port mode secure verify base_dn bind_dn user_attr user_classes
      filter group_dn group_filter group_classes group_name_attr sync_attributes sync-defaults-options domain
      case-sensitive issuer-url client-id username-claim autocreate scopes prompt acr-values groups-claim
      groups-autocreate groups-overwrite default);
    if (open(my $r, "<", "$root/etc/pve/domains.cfg")) { my $one;
      while (<$r>) {
        if (/^(\\S+):\\s*(\\S+)/) { $one = { type => $1, id => $2, options => [] }; push @{$d{realms}}, $one }
        elsif ($one && /^\\s+(\\S+)\\s+(.*?)\\s*$/ && $ok{$1}) { push @{$one->{options}}, { key => $1, value => $2 } } } }
    print JSON::PP->new->canonical->encode(\\%d)' "$ROOT" 2>/dev/null || echo null
}

# Which updates wait here: a dry run of apt, which installs nothing and writes nothing, also not to
# apt's own cache. When it last looked for them shows how much that says.
updates() {
  have apt-get || { echo null; return; }
  local out ok=true
  out=$(run apt-get -s -o Dir::Cache::pkgcache= -o Dir::Cache::srcpkgcache= \\
    -o Dir::Log::Planner=/dev/null dist-upgrade) || ok=false
  printf '{"ok":%s,"looked":%s,' "$ok" \
    "$(n=$(stat -c %Y "$ROOT/var/lib/apt/lists/partial" 2>/dev/null); echo "\${n:-null}")"
  printf '"plan":%s,"kernels":%s,"pinned":%s}' \
    "$(s "$(printf '%s\\n' "$out" | grep -E '^(Inst|Remv) ' | head -n 2000)")" \
    "$(s "$(cd "$ROOT/boot" 2>/dev/null && ls -d vmlinuz-* 2>/dev/null)")" \
    "$([ -s "$ROOT/etc/kernel/proxmox-boot-pin" ] && echo true || echo false)"
}

# How much the guests on this server used in the last 30 days, from the figures Proxmox VE records
# anyway: only the highest values, no course of time.
guest_usage() {
  perl -MRRDs -e 1 2>/dev/null || { echo null; return; }
  perl -MRRDs -MJSON::PP -e 'my ($root, $host) = @ARGV; my (%mine, @out);
    for my $f (glob("$root/etc/pve/nodes/$host/qemu-server/*.conf"), glob("$root/etc/pve/nodes/$host/lxc/*.conf")) {
      $mine{$1} = 1 if $f =~ m{/(\\d+)\\.conf$} }
    my $db = "$root/var/lib/rrdcached/db"; my $sock = "$root/var/run/rrdcached.sock";
    for my $id (sort { $a <=> $b } keys %mine) {
      my ($file) = grep { -e $_ } "$db/pve-vm-9.0/$id", "$db/pve2-vm/$id"; next unless $file;
      my %r;
      for my $cf (qw(AVERAGE MAX)) {
        my @a = ($file, $cf, "--start", "-30d", "--end", "now");
        my ($start, $step, $names, $data) = RRDs::fetch(@a, -S $sock ? ("--daemon", "unix:$sock") : ());
        ($start, $step, $names, $data) = RRDs::fetch(@a) unless $data;
        next unless $data;
        my %at = map { $names->[$_] => $_ } 0 .. $#$names;
        my (@cpu, @mem, $mem, $n);
        for my $i (0 .. $#$data) {
          my ($c, $m, $u, $has) = map { defined $at{$_} ? $data->[$i][$at{$_}] : undef } qw(cpu maxcpu mem maxmem);
          next unless defined $c && defined $m; $n++;
          push @cpu, $c * $m; $mem = $u if defined $u && (!defined $mem || $u > $mem);
          push @mem, [$start + $i * $step, $u, $has] if defined $u && $has;
        }
        # When its memory was full, on how many days, and the most it used after that. What was
        # before it got another size says nothing any more.
        my ($full, %days, %near, $since);
        if (@mem) {
          my $size = $mem[-1][2]; @mem = grep { abs($_->[2] - $size) < 0.01 * $size } @mem;
          for (@mem) {
            my $d = int($_->[0] / 86400);
            $near{$d} = $_ if $_->[1] >= 0.9 * $size && (!$near{$d} || $_->[1] > $near{$d}[1]);
            if ($_->[1] >= 0.95 * $size) { $full = $_->[0]; $days{int($full / 86400)} = 1; $since = undef }
            elsif (!defined $since || $_->[1] > $since) { $since = $_->[1] }
          }
        }
        next unless $n; @cpu = sort { $a <=> $b } @cpu;
        $r{$cf} = { days => $n * $step / 86400, high => $cpu[int(0.95 * $#cpu)], top => $cpu[-1], mem => $mem // 0,
          full => { days => scalar(keys %days), near => [map { $near{$_}[0] + 0 } sort { $a <=> $b } keys %near], ($full ? (at => $full + 0, (defined $since ? (since => sprintf("%.0f", $since) + 0) : ())) : ()) } };
      }
      my ($avg, $max) = @r{qw(AVERAGE MAX)}; $max //= $avg; next unless $avg;
      push @out, { id => $id + 0, days => sprintf("%.1f", $avg->{days}) + 0, cpuPeak => sprintf("%.2f", $max->{top}) + 0,
        cpuHigh => sprintf("%.2f", $avg->{high}) + 0, memPeak => sprintf("%.0f", $max->{mem}) + 0,
        memFull => $max->{full} };
    }
    print JSON::PP->new->utf8->canonical->encode(\\@out)' "$ROOT" "$HOST" 2>/dev/null || echo null
}

# The operating system of the guests that run on this server: its ID, version and name. Of a
# container from its file os-release, opened from here inside the container's own root, so that no
# link leads out of it and nothing is run in it; of a VM as its guest agent tells, or that the
# agent is switched on and does not answer.
guest_systems() {
  local f id pid n=0 end=$((SECONDS + 60)) running=()
  local tell='my ($id, $os, $version, $name) = @_; utf8::decode($_) for $os, $version, $name;
    print JSON::PP->new->utf8->canonical->encode({ id => $id + 0, os => $os // "", version => $version // "", name => $name // "" }), "\\n";'
  [ -d "$ROOT/etc/pve/nodes/$HOST" ] || { echo null; return; }
  printf '['
  {
    for f in "$ROOT/etc/pve/nodes/$HOST"/lxc/*.conf; do
      [ -r "$f" ] && have lxc-info || continue
      id=\${f##*/}; id=\${id%.conf}
      pid=$(run lxc-info -n "$id" -p | sed -n 's/^PID:[[:space:]]*\\([0-9][0-9]*\\)$/\\1/p')
      [ -z "$pid" ] || running+=("$id:$pid")
    done
    perl -MJSON::PP -MFcntl -e 'my $root = shift; sub tell_it { '"$tell"' }
      for (@ARGV) {
        my ($id, $pid) = split /:/; my $dir = "$root/proc/$pid/root";
        my $child = open(my $out, "-|") // next;
        if (!$child) {
          alarm 5;
          if ($root eq "") { chroot $dir and chdir "/" or exit; $dir = "" }
          for my $f ("$dir/etc/os-release", "$dir/usr/lib/os-release") {
            sysopen(my $h, $f, O_RDONLY | O_NONBLOCK) or next; -f $h or next;
            read $h, my $text, 8192; print $text; last }
          close STDOUT; exit }
        my %v; while (<$out>) { $v{$1} = $2 if /^(ID|VERSION_ID|PRETTY_NAME)=["\\x27]?(.*?)["\\x27]?\\s*$/ }
        close $out; tell_it($id, @v{qw(ID VERSION_ID PRETTY_NAME)}) if defined $v{ID};
      }' "$ROOT" \${running[@]+"\${running[@]}"} 2>/dev/null
    for f in "$ROOT/etc/pve/nodes/$HOST"/qemu-server/*.conf; do
      [ -r "$f" ] && [ $SECONDS -lt $end ] || continue
      id=\${f##*/}; id=\${id%.conf}
      sed '/^\\[/,$d' "$f" | grep -Eq '^agent:[[:space:]]*(.*enabled=)?(1|on|yes|true)(,|$)' || continue
      kill -0 "$(cat "$ROOT/var/run/qemu-server/$id.pid" 2>/dev/null)" 2>/dev/null || continue
      # A VM without the agent answers only after a few seconds, so eight at a time.
      # Its message tells one that does not answer from a question that failed for another reason.
      run bash -c 'qm guest cmd "$1" get-osinfo 2>&1' _ "$id" | perl -MJSON::PP -0777 -e 'sub tell_it { '"$tell"' }
        my $in = <STDIN> // ""; my ($json) = $in =~ /^(\\{.*\\})/ms;
        my $d = eval { JSON::PP->new->decode($json // "") };
        if (ref $d ne "HASH") { printf "{\\"id\\":%d,\\"silent\\":1}\\n", $ARGV[0] if $in =~ /guest agent is not running/i; exit }
        $d = $d->{result} if ref $d->{result} eq "HASH";
        tell_it($ARGV[0], $d->{id}, $d->{"version-id"}, $d->{"pretty-name"} // $d->{name}) if defined $d->{id}' "$id" &
      n=$((n + 1)); [ $((n % 8)) != 0 ] || wait
    done
    wait
  } | paste -sd, - | tr -d '\\n'
  printf ']'
}

# When the swap of this server was fullest and its RAM shortest, in the last day and the last 30
# days, from the figures Proxmox VE records every minute anyway.
memory_peaks() {
  perl -MRRDs -e 1 2>/dev/null || { echo null; return; }
  perl -MRRDs -MJSON::PP -e 'my ($root, $host) = @ARGV; my %out; my $now = time;
    my $db = "$root/var/lib/rrdcached/db"; my $sock = "$root/var/run/rrdcached.sock";
    my ($file) = grep { -e $_ } "$db/pve-node-9.0/$host", "$db/pve2-node/$host";
    if (!$file) { print "null"; exit }
    # A little less than a day: the minutes are kept for no longer, and half hours would do instead.
    for my $w (["day", 85800], ["month", 30 * 86400 - 3600]) {
      my @a = ($file, "MAX", "--start", $now - $w->[1], "--end", $now);
      my ($start, $step, $names, $data) = RRDs::fetch(@a, -S $sock ? ("--daemon", "unix:$sock") : ());
      ($start, $step, $names, $data) = RRDs::fetch(@a) unless $data;
      next unless $data;
      my %at = map { $names->[$_] => $_ } 0 .. $#$names; my (%swap, %ram, $low, $n);
      for my $i (0 .. $#$data) {
        my %v = map { $_ => defined $at{$_} ? $data->[$i][$at{$_}] : undef } qw(memtotal memused arcsize swaptotal swapused);
        next unless $v{memtotal} && defined $v{memused}; $n++;
        # The cache of ZFS counts as used, but gives way when memory gets short.
        my $free = $v{memtotal} - $v{memused} + ($v{arcsize} // 0);
        $free = 0 if $free < 0; $free = $v{memtotal} if $free > $v{memtotal}; my $t = $start + $i * $step;
        %ram = (free => $free, total => $v{memtotal}, at => $t) if !%ram || $free < $ram{free};
        next unless $v{swaptotal} && defined $v{swapused};
        $low = $v{swapused} if !defined $low || $v{swapused} < $low;
        %swap = (used => $v{swapused}, total => $v{swaptotal}, at => $t, free => $free) if !%swap || $v{swapused} > $swap{used};
      }
      next unless $n; $swap{low} = $low if %swap;
      for my $h (\\%swap, \\%ram) { $_ = sprintf("%.0f", $_) + 0 for values %$h }
      $out{$w->[0]} = { ram => \\%ram, (%swap ? (swap => \\%swap) : ()) };
    }
    print JSON::PP->new->utf8->canonical->encode(\\%out)' "$ROOT" "$HOST" 2>/dev/null || echo null
}

# Containers of Docker and Podman that run here, in the containers or on the server itself:
# number of the container of Proxmox VE (or nothing), their own number, and one of their processes.
app_containers() {
  perl -e 'my $root = shift; my %c;
    for my $p (sort { $a <=> $b } map { m{/([0-9]+)$} ? $1 : () } glob "$root/proc/[0-9]*") {
      open my $h, "<", "$root/proc/$p/cgroup" or next; my $g = join "", <$h>;
      my ($cid) = $g =~ m{^.*/(?:docker|libpod)[-/]([0-9a-f]{64})(?:[.]scope)?(?:/|$)}m or next;
      my ($ct) = $g =~ m{/lxc/([0-9]+)/}; $c{$cid} //= ($ct // "") . "/$cid:$p" }
    # When there are too many, each guest gets its share; the rest is counted.
    my (%n, %turn); for (sort keys %c) { my ($ct) = $c{$_} =~ m{^([0-9]*)/}; $turn{$_} = $n{$ct}++ }
    my @all = sort { $turn{$a} <=> $turn{$b} || $a cmp $b } keys %c; my @take = splice @all, 0, 300;
    print "$c{$_}\\n" for @take; printf "+%d\\n", scalar @all if @all' "$ROOT" 2>/dev/null
}

# VMs that run here and carry this tag: only into these StrataProx may look.
tagged_vms() {
  local f id
  have pvesh || return
  for f in "$ROOT/etc/pve/nodes/$HOST"/qemu-server/*.conf; do
    [ -r "$f" ] || continue
    id=\${f##*/}; id=\${id%.conf}
    sed '/^\\[/,$d' "$f" | grep -Eq "^tags:(.*[ ,;])?$1([ ,;]|$)" || continue
    kill -0 "$(cat "$ROOT/var/run/qemu-server/$id.pid" 2>/dev/null)" 2>/dev/null || continue
    echo "$id"
  done | head -n 200
}

# ID and first process of every container that runs here.
running_containers() {
  local f id pid
  for f in "$ROOT/etc/pve/nodes/$HOST"/lxc/*.conf; do
    [ -r "$f" ] && have lxc-info || continue
    id=\${f##*/}; id=\${id%.conf}
    pid=$(run lxc-info -n "$id" -p | sed -n 's/^PID:[[:space:]]*\\([0-9][0-9]*\\)$/\\1/p')
    [ -z "$pid" ] || echo "$id:$pid"
  done
}

# The packages installed on this server and in the containers that run on it, as their package
# manager lists them: name, version, and the source package with its version. Opened inside the
# container's own root, as above; nothing is run in it. Also whether Docker is there, as what is in
# its images is in no such list.
packages() {
  local running
  running="$(running_containers) $(tagged_vms strataprox-packages | sed 's#^#vm/#') $(app_containers)"
  # shellcheck disable=SC2086
  HOST=$HOST perl -MJSON::PP -MFcntl -e 'my $root = shift; my @out; my $end = time + 300;
    my $json = eval { require JSON::XS; JSON::XS->new } || JSON::PP->new;
    my %pid = map { m{^([0-9]+):([0-9]+)$} ? ($1 => $2) : () } @ARGV; my (%apps, %about);
    m{^([0-9]*)/([0-9a-f]{64}):} and push @{ $apps{$1} }, $2 for @ARGV; my ($left) = map { m{^[+]([0-9]+)$} } @ARGV; my $room = 40e6;
    # Of each only its name and its image: their files also hold passwords.
    for my $ct (keys %apps) {
      last if time > $end - 60; my $dir = $ct eq "" ? $root : defined $pid{$ct} ? "$root/proc/$pid{$ct}/root" : next;
      my $child = open(my $in, "-|") // next;
      if (!$child) {
        alarm 30; if ($root eq "" && $ct ne "") { chroot $dir and chdir "/" or exit; $dir = "" }
        my $read = sub { sysopen(my $h, "$dir$_[0]", O_RDONLY | O_NONBLOCK) or return; -f $h or return; local $/; read $h, my $t, 2e7; eval { $json->decode($t) } };
        my $d = $read->("/etc/docker/daemon.json"); my $at = ref $d eq "HASH" ? $d->{"data-root"} // $d->{graph} : undef;
        $at = "/var/lib/docker" unless defined $at && !ref $at && $at =~ m{^/[\\w./-]+$}; my %of;
        my $p = $read->("/var/lib/containers/storage/overlay-containers/containers.json");
        for (ref $p eq "ARRAY" ? @$p : ()) { my $m = eval { $json->decode($_->{metadata} // "") }; $of{ $_->{id} // "" } = [($_->{names} // [])->[0], ref $m eq "HASH" ? $m->{"image-name"} : undef] }
        for my $cid (@{ $apps{$ct} }) { my $c = $read->("$at/containers/$cid/config.v2.json");
          my ($name, $image) = ref $c eq "HASH" ? ($c->{Name}, ref $c->{Config} eq "HASH" ? $c->{Config}{Image} : undef) : @{ $of{$cid} // [] };
          for ($name, $image) { $_ = "" if !defined $_ || ref $_; s{[^\\w./:@+-]}{}g; $_ = substr $_, 0, 300 } $name =~ s{^/}{}; print "$cid $name\\t$image\\n" }
        close STDOUT; exit }
      while (<$in>) { $about{$1} = [$2, $3] if /^(\\w+) (.*)\\t(.*)$/ } close $in }
    for my $who ("", grep { !/^[+]/ } @ARGV) {
      my ($id, $pid) = split /:/, $who; $id //= ""; my $vm = $id =~ s{^vm/}{}; my $app = $id =~ s{/([0-9a-f]{64})$}{} ? $1 : "";
      my @is = (($vm ? (vm => JSON::PP::true) : ()), ($app ? (app => substr($app, 0, 12), name => ($about{$app} // [""])->[0], image => ($about{$app} // ["", ""])->[1]) : ()), ($id eq "" ? () : (id => $id + 0)));
      if (time > $end || $room <= 0) { push @out, { @is, failed => "late", list => "" }; next } my $dir = $who eq "" ? $root : "$root/proc/$pid/root";
      my $child = open(my $in, "-|") // next;
      if (!$child && $vm) {
        my $ask = sub { my ($what, $f) = @_;
          open my $p, "-|", "timeout 60 pvesh get /nodes/$ENV{HOST}/qemu/$id/agent/file-read --file $f --output-format json 2>&1" or return;
          local $/; my $in = <$p> // ""; my ($text) = $in =~ /^(\\{.*\\})\\s*\\z/ms; my $d = eval { $json->decode($text // "") };
          if (ref $d ne "HASH" || !defined $d->{content}) { return $in =~ /agent is not running|No QEMU guest agent/i ? "agent" : $in =~ /disabled|not allowed|denied/i ? "refused" : "missing" }
          return "missing" if $d->{truncated}; my $c = $d->{content}; utf8::encode($c) if utf8::is_utf8($c); print "\\x01$what\\n$c\\n"; "" };
        my $no = $ask->("os", "/etc/os-release");
        if (!$no) { $ask->("kernel", "/proc/version"); $ask->("uname", "/proc/sys/kernel/osrelease");
          $no = $ask->("dpkg", "/var/lib/dpkg/status"); $no = $ask->("apk", "/lib/apk/db/installed") if $no eq "missing"; $no = $ask->("apk", "/usr/lib/apk/db/installed") if $no eq "missing" }
        print "\\x01failed\\n$no\\n" if $no; print "\\x01end\\n"; close STDOUT; exit }
      if (!$child) {
        alarm 30;
        if ($root eq "" && $who ne "") { chroot $dir and chdir "/" or exit; $dir = "" }
        my $n = 0; my $show = sub { my ($what, $f) = @_; sysopen(my $h, "$dir$f", O_RDONLY | O_NONBLOCK) or return; -f $h or return;
          print "\\x01$what\\n"; my $got; while ($got = read $h, my $b, 65536) { print $b; close STDOUT, exit if ($n += $got) > 64e6 } exit unless defined $got; print "\\n"; 1 };
        $show->("os", "/etc/os-release") or $show->("os", "/usr/lib/os-release");
        print "\\x01docker\\n" if grep { -d "$dir$_" } "/var/lib/docker/image", "/var/lib/docker/containerd", "/var/lib/containers/storage";
        # Images without a shell have a file for each package.
        if ($app && opendir my $d, "$dir/var/lib/dpkg/status.d") { my $files = 0;
          while (defined(my $f = readdir $d)) { next if $f =~ /^[.]|md5sums$/; exit if ++$files > 5000; $show->("single", "/var/lib/dpkg/status.d/$f") } }
        $show->("dpkg", "/var/lib/dpkg/status") or $show->("apk", "/lib/apk/db/installed") or $show->("apk", "/usr/lib/apk/db/installed");
        print "\\x01end\\n"; close STDOUT; exit }
      my (%m, %p, $part, $docker, @list, $whole, $cut); $part = ""; my $bytes = 0;
      my $add = sub { my $l = join " ", map { $_ // "?" } @_; if (length $l > 800 || @list >= 20000 || $bytes > 3e6) { $cut = 1 } else { $bytes += 1 + length $l; push @list, $l } };
      my $done = sub {
        if ($part =~ /^(dpkg|single)$/ && defined $p{Package} && ($part eq "single" || ($p{Status} // "") =~ / installed$/)) {
          my ($src, $sv) = ($p{Source} // "") =~ /^(\\S+)(?: \\((\\S+)\\))?/; $src //= $p{Package};
          if (!defined $sv) { ($sv = $p{Version} // "?") =~ s/\\+b\\d+$// }
          $add->($p{Package}, $p{Version}, $src, $sv) }
        if ($part eq "apk" && defined $p{P}) { $add->($p{P}, $p{V}, $p{o} // $p{P}, $p{V}) }
        %p = () };
      while (<$in>) {
        if (length > 65536) { $cut = 1; next }
        chomp;
        if (/^\\x01(\\w+)/) { $done->(); $part = $1; if ($part eq "end") { $whole = 1; last } $docker = 1 if $part eq "docker"; $m{kind} = $part eq "single" ? "dpkg" : $part if $part =~ /^(dpkg|apk|single)$/; next }
        if ($part eq "os") { $m{$1} = $2 if /^(ID|VERSION_ID|VERSION_CODENAME)=["\\x27]?(.*?)["\\x27]?\\s*$/ }
        elsif ($part =~ /^(kernel|uname|failed)$/) { $m{$part} //= substr $_, 0, 400 if /\\S/ }
        elsif ($part =~ /^(dpkg|single)$/) { if ($_ eq "") { $done->() } elsif (/^(Package|Status|Version|Source): (.*)/) { $p{$1} = $2 } }
        elsif ($part eq "apk") { if ($_ eq "") { $done->() } elsif (/^([PVo]):(.*)/) { $p{$1} = $2 } }
      }
      $done->(); close $in; $cut = 1 unless $whole; $room -= $bytes; utf8::decode($_) for values %m; $_ = substr $_, 0, 400 for values %m;
      push @out, { %m, ($docker ? (docker => JSON::PP::true) : ()), ($cut ? (cut => JSON::PP::true) : ()), ($who eq "" && $left ? (appsLeft => $left + 0) : ()), @is, list => join("\\n", sort @list) };
    }
    print JSON::PP->new->utf8->canonical->encode(\\@out)' "$ROOT" $running 2>/dev/null || echo null
}

# Systems with rpm keep their packages in a database. Its bytes are read inside the root
# of the container; what takes them apart has given up all rights before, as the container made them.
rpm_packages() {
  local running
  have python3 || { echo null; return; }
  running="$(running_containers) $(app_containers)"
  # shellcheck disable=SC2086
  timeout 120 python3 -I -c '
import json, os, resource, signal, sqlite3, struct, sys, time
root, out = sys.argv[1], []
def header(b):
    n, size = struct.unpack(">II", b[:8]); data = 8 + 16 * n; got = {}
    for i in range(min(n, 5000)):
        tag, kind, at, count = struct.unpack(">IIII", b[8 + 16 * i:24 + 16 * i])
        if tag == 1003 and kind == 4: got[tag] = str(struct.unpack(">I", b[data + at:data + at + 4])[0])
        elif tag in (1000, 1001, 1002, 1011, 1044, 5096) and kind in (6, 9):
            got[tag] = b[data + at:b.index(b"\\0", data + at)].decode("utf-8", "replace")
    return got
def sqlite(data):
    if data[:15] != b"SQLite format 3": raise ValueError
    data[18:20] = b"\\1\\1"
    db = sqlite3.connect(":memory:"); db.deserialize(bytes(data))
    for (b,) in db.execute("SELECT blob FROM Packages LIMIT 20000"): yield b
# That of SUSE: a table of slots, each with the place of a package.
def suse(data):
    for at in range(32, min(struct.unpack("<I", data[12:16])[0] * 4096, len(data) - 15), 16):
        magic, number, place, size = struct.unpack("<4sIII", data[at:at + 16])
        if magic != b"Slot": raise ValueError
        if number == 0: continue
        head, same, _, length = struct.unpack("<4sIII", data[place * 16:place * 16 + 16])
        if head != b"BlbS" or same != number or length > size * 16: raise ValueError
        yield data[place * 16 + 16:place * 16 + 16 + length]
def show(where, chroot):
    os.setgroups([]) if chroot else None
    if chroot: os.chroot(where); os.chdir("/"); where = ""
    for p in ("/var/lib/rpm/rpmdb.sqlite", "/usr/lib/sysimage/rpm/rpmdb.sqlite", "/usr/lib/sysimage/rpm/Packages.db", "/var/lib/rpm/Packages.db"):
        try: f = os.open(where + p, os.O_RDONLY | os.O_NONBLOCK)
        except OSError: continue
        try:
            # Not finished writing: what is in the file alone can be wrong.
            if os.stat(where + p + "-wal").st_size: return None
        except OSError: pass
        with os.fdopen(f, "rb") as h: data = bytearray(h.read(300000001))
        break
    else: return None
    if chroot: os.setgid(65534); os.setuid(65534)
    resource.setrlimit(resource.RLIMIT_CPU, (30, 30))
    if len(data) > 300000000: return None
    lines = []
    for b in suse(bytes(data)) if data[:4] == b"RpmP" else sqlite(data):
        if len(lines) >= 20000: break
        h = header(b); src = h.get(1044, "")
        if not src.endswith(".rpm") or 1000 not in h: continue
        v = h.get(1003, "0") + ":" + h.get(1001, "") + "-" + h.get(1002, "")
        module = ":".join(h.get(5096, "").split(":")[:2]) or "-"
        vendor = "".join(c for c in h.get(1011, "").replace(" ", "_") if c.isascii() and (c.isalnum() or c in "_.,()+-"))[:64] or "-"
        if max(len(h[1000]), len(v), len(src)) > 400: continue
        lines.append(" ".join([h[1000], v, src.rsplit("-", 2)[0], v, module, vendor]))
    return "\\n".join(sorted(lines) + [".end" if len(lines) < 20000 else ".cut"])
start = time.time()
for who in sys.argv[2:]:
    if who[0] == "+" or time.time() - start > 90: continue
    vmid, pid = who.split(":"); app = vmid.partition("/")[2]; vmid = vmid.partition("/")[0]; r, w = os.pipe(); child = os.fork()
    if child == 0:
        os.close(r); signal.alarm(20)
        try:
            got = show(root + "/proc/" + pid + "/root", root == "")
            if got is not None:
                with os.fdopen(w, "wb") as f: f.write(got.encode("utf-8", "replace"))
        except BaseException: pass
        os._exit(0)
    os.close(w)
    with os.fdopen(r, "rb") as f: got = f.read(3000000)
    try: os.kill(child, signal.SIGKILL)
    except OSError: pass
    os.waitpid(child, 0)
    # The last line tells that this is all; without it, it may end in the middle of one.
    whole = got.endswith(b"\\n.end"); got = got[:max(got.rfind(b"\\n"), 0)]
    if got: out.append({**({} if whole else {"cut": True}), **({"id": int(vmid)} if vmid else {}), **({"app": app[:12]} if app else {}), "list": got.decode("utf-8", "replace")})
print(json.dumps(out), end="")' "$ROOT" $running 2>/dev/null || echo null
}

${INSIDE_PART}
# What still runs from files that an update has replaced: services of this server and of its
# containers, and VMs. Only the names of the services and of those files.
stale() {
  [ -d "$ROOT/proc/1" ] || { echo null; return; }
  perl -MJSON::PP -e 'my $root = shift; my %by;
    for my $p (glob "$root/proc/[0-9]*") {
      open my $m, "<", "$p/maps" or next; my %f;
      while (<$m>) { $f{$1} = 1 if keys %f < 8 && m{^\\S+ ..x. \\S+ \\S+ \\d+ +/(?:usr/|opt/)?(?:local/)?(?:s?bin|lib|lib64|libexec|[\\w.-]+)/(?:.*/)?([^/]+) \\(deleted\\)$} && !m{ /(?:dev|memfd|run|tmp|var/tmp|SYSV)} }
      next unless %f;
      open my $c, "<", "$p/cgroup" or next; my ($g) = join("", <$c>) =~ /^0::(.*)$/m; next unless defined $g;
      next if $g =~ m{/docker-|/docker/|/libpod};
      my ($type, $id) = $g =~ m{^/(lxc|qemu\\.slice)/(\\d+)}; my ($unit) = $g =~ m{([^/]+)\\.(?:service|scope|socket)(?:/|$)(?!.*\\.service)};
      if (!defined $unit || ($type // "") eq "qemu.slice") { open my $n, "<", "$p/comm" or next; chomp($unit = <$n> // "") }
      my $k = join "\\0", $type // "", $id // "", $unit; next if keys %by >= 2000 && !$by{$k}; $by{$k}{$_} = 1 for grep { $by{$k}{$_} || keys %{ $by{$k} } < 8 } keys %f;
    }
    my @out;
    for (sort keys %by) { my ($type, $id, $unit) = split /\\0/, $_, 3; my @f = sort keys %{ $by{$_} }; utf8::decode($unit);
      push @out, { unit => $unit, files => [splice @f, 0, 8], ($id eq "" ? () : (id => $id + 0, type => $type eq "lxc" ? "container" : "vm")) } }
    print JSON::PP->new->utf8->canonical->encode([splice @out, 0, 2000])' "$ROOT" 2>/dev/null || echo null
}

# What the kernel says about the known holes of the processor, and whether somebody switched the
# protection against them off.
cpu_holes() {
  local d="$SYS/devices/system/cpu/vulnerabilities" f first=1
  [ -d "$d" ] || { echo null; return; }
  printf '{"list":{'
  for f in "$d"/*; do
    [ -r "$f" ] || continue
    [ $first = 1 ] || printf ','; first=0
    printf '%s:%s' "$(s "\${f##*/}")" "$(val "$f")"
  done
  printf '},"mitigations":%s}' "$(s "$(grep -oE '(^| )mitigations=[^ ]+' "$ROOT/proc/cmdline" 2>/dev/null | sed 's/.*=//')")"
}

# A Proxmox Backup Server about itself: room in its datastores and when they will be full, how often
# the same data is stored only once, and its jobs: what they keep and how they ended. Without
# notes, names of users and namespaces, and addresses of other servers.
backup_server() {
  have proxmox-backup-manager && have proxmox-backup-debug || { echo null; return; }
  local kind raw first=1
  ask() { run proxmox-backup-debug api get "$@" --output-format json; }
  pick() {
    perl -MJSON::PP -0777 -e 'my @keys = @ARGV; @ARGV = ();
      my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") }; if (ref $d ne "ARRAY") { print "null"; exit }
      # What went wrong can name other servers: only that it did.
      for (@$d) { $_->{"last-run-state"} = "failed" if ($_->{"last-run-state"} // "OK") !~ /^(?:OK|WARNINGS)/i; $_->{error} = "failed" if defined $_->{error} }
      print JSON::PP->new->utf8->canonical->encode([map { my $x = $_; +{ (map { $_ => $x->{$_} } grep { defined $x->{$_} } @keys),
        remote => $x->{remote} ? JSON::PP::true : JSON::PP::false,
        length($x->{ns} // "") ? (part => JSON::PP::true) : () } } @$d])' "$@"
  }
  printf '{"version":%s,"usage":%s,"jobs":{' "$(text proxmox-backup-manager versions)" \\
    "$(ask /status/datastore-usage | pick store total used error estimated-full-date)"
  for kind in sync verify prune gc; do
    [ $first = 1 ] || printf ','; first=0
    raw=""
    # Alone it lists only the jobs that fetch; older versions know no others.
    [ $kind = sync ] && raw=$(ask /admin/sync --sync-direction all)
    [ -n "$raw" ] || raw=$(ask "/admin/$kind")
    printf '"%s":%s' "$kind" "$(printf '%s' "$raw" | pick id store schedule disable last-run-state last-run-endtime \\
      sync-direction keep-last keep-hourly keep-daily keep-weekly keep-monthly keep-yearly index-data-bytes disk-bytes)"
  done
  printf '}}'
}

# Whether the firewall works on this server: its state and the switch.
firewall() {
  have pve-firewall || { echo null; return; }
  printf '{"status":%s,"host":%s}' "$(text pve-firewall status)" \\
    "$(only '^[[:space:]]*enable:' "/etc/pve/nodes/$HOST/host.fw")"
}

# Address and VLAN of this server's management controller, if ipmitool is there to ask it; nothing
# else it says, such as its community string.
bmc() {
  local v=""
  have ipmitool && v=$(run ipmitool lan print | grep -E '^(IP Address|Subnet Mask|802\\.1q VLAN ID)[[:space:]]*:')
  printf '{"controller":%s,"tool":%s,"lan":%s}' "$(bool test -e "$ROOT/dev/ipmi0")" \\
    "$(bool have ipmitool)" "$(if [ -n "$v" ]; then s "$v"; else echo null; fi)"
}

# Watts this server draws, as its management controller (ipmitool, if installed) or its power
# meter in /sys tells them. Nothing is installed or switched on for it.
power() {
  local h f v best=""
  for h in "$SYS"/class/hwmon/hwmon*; do
    [ "$(cat "$h/name" 2>/dev/null)" = power_meter ] || continue
    for f in "$h/power1_average" "$h/power1_input"; do
      [ -r "$f" ] || continue
      v=$(run cat "$f")
      case "$v" in ''|*[!0-9]*) continue ;; esac
      if [ -z "$best" ] || [ "$v" -gt "$best" ]; then best=$v; fi
      break
    done
  done
  v=""; have ipmitool && v=$(run ipmitool dcmi power reading | grep -E 'Watts|reading state')
  printf '{"controller":%s,"tool":%s,"dcmi":%s,"microwatts":%s}' "$(bool test -e "$ROOT/dev/ipmi0")" \\
    "$(bool have ipmitool)" "$(if [ -n "$v" ]; then s "$v"; else echo null; fi)" "\${best:-null}"
}

# Pings to --peers: does each planned address answer at its MTU, unfragmented?
pings() {
  [ -n "$PEERS" ] || { echo null; return; }
  local p t m ok first=1 own list
  own=$(run ip -o -4 addr show | awk '{print $4}' | cut -d/ -f1)
  IFS=',' read -ra list <<< "$PEERS"
  printf '['
  for p in \${list[@]+"\${list[@]}"}; do
    [ -n "$p" ] || continue
    t=\${p%%:*}; m=\${p#*:}; [ "$m" = "$p" ] && m=1500
    case "$m" in ''|*[!0-9]*) m=1500 ;; esac
    printf '%s\\n' "$own" | grep -qxF "$t" && continue
    if run ping -n -q -c 2 -i 0.2 -W 1 -M do -s $((m - 28)) "$t" >/dev/null; then ok=true; else ok=false; fi
    [ $first = 1 ] || printf ','; first=0
    printf '{"target":%s,"mtu":%s,"ok":%s}' "$(s "$t")" "$m" "$ok"
  done
  printf ']'
}

ceph_json() {
  if [ -r "$ROOT/etc/pve/ceph.conf" ] && have ceph; then json ceph "$@" -f json; else echo null; fi
}

HOST=$(hostname 2>/dev/null || echo unknown)
${LOOK_PART}
# ------------------------------------------------------------ several servers (bundle)
if [ -n "$HOSTS" ] || [ "$CLUSTER" = 1 ]; then
  [ -r "$SELF" ] || { echo "Run the script from its file (bash ${COLLECTOR_FILENAME} ...) so it can be sent to the other servers." >&2; exit 2; }
  have ssh || { echo "ssh is needed to read other servers." >&2; exit 1; }
  NAME=$HOST
  TARGETS=()
  if [ "$CLUSTER" = 1 ]; then
    # "name address" of every other node, then "=clustername"
    LIST=$(run pvesh get /cluster/status --output-format json | perl -MJSON::PP -0777 -e '
      my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") } or exit;
      for (@$d) {
        print "=$_->{name}\\n" if $_->{type} eq "cluster";
        print "$_->{name} ", ($_->{ip} || $_->{name}), "\\n" if $_->{type} eq "node" && !$_->{local};
      }')
    while read -r a b; do
      case "$a" in =*) NAME=\${a#=} ;; ?*) TARGETS+=("$a $b") ;; esac
    done <<< "$LIST"
    [ \${#TARGETS[@]} -gt 0 ] || [ -n "$HOSTS" ] ||
      { echo "This server is in no cluster with other servers. Name them with --hosts." >&2; exit 2; }
  fi
  IFS=', ' read -ra EXTRA <<< "$HOSTS"
  for h in \${EXTRA[@]+"\${EXTRA[@]}"}; do
    [ -n "$h" ] || continue
    short=\${h#*@}
    [ "$short" = "$HOST" ] || [ "$short" = "$(hostname -f 2>/dev/null)" ] || [ "$short" = localhost ] && continue
    TARGETS+=("$short $h")
  done
  DIR=$(mktemp -d 2>/dev/null || { mkdir -p "/tmp/strataprox-$$" && echo "/tmp/strataprox-$$"; })
  trap 'rm -rf "$DIR"' EXIT
  echo "Reading $HOST ..." >&2
  bash "$SELF" --stdout \${PEERS:+--peers "$PEERS"} > "$DIR/0.json" 2> "$DIR/0.err"
  printf '%s\\t%s\\n' "$HOST" 0 > "$DIR/list"
  i=0
  for t in \${TARGETS[@]+"\${TARGETS[@]}"}; do
    i=$((i + 1))
    label=\${t%% *}; addr=\${t#* }
    case "$addr" in *@*) ;; *) addr="root@$addr" ;; esac
    echo "Reading $label over SSH ($addr) ..." >&2
    ssh -o ConnectTimeout=10 "$addr" "bash -s -- --stdout \${PEERS:+--peers $PEERS}" < "$SELF" > "$DIR/$i.json" 2> "$DIR/$i.err"
    printf '%s\\t%s\\n' "$label" "$i" >> "$DIR/list"
  done
  OUT=\${OUT:-$ROOT/root/strataprox-$NAME-all.json}
  perl -MJSON::PP -e '
    my ($dir, $name, $at) = @ARGV;
    my $j = JSON::PP->new->utf8->canonical;
    my (@servers, @errors);
    open my $l, "<", "$dir/list" or die;
    while (<$l>) {
      chomp; my ($host, $i) = split /\\t/;
      my $read = sub { open my $f, "<", "$dir/$_[0]" or return ""; local $/; my $s = <$f>; $s // "" };
      my $d = eval { $j->decode($read->("$i.json")) };
      if (ref $d eq "HASH" && ($d->{strataprox} // "") eq "collector") { push @servers, $d; next }
      my @err = grep { /\\S/ } split /\\n/, $read->("$i.err");
      push @errors, { host => $host, error => $err[-1] // "no output" };
    }
    print $j->encode({ strataprox => "collector-bundle", version => ${COLLECTOR_VERSION},
      collectedAt => $at, name => $name, servers => \\@servers, errors => \\@errors }), "\\n";
    printf STDERR "Read %d of %d servers.\\n", scalar @servers, @servers + @errors;
    printf STDERR "  %s: %s\\n", $_->{host}, $_->{error} for @errors;
  ' "$DIR" "$NAME" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$DIR/bundle.json" || exit 1
  if [ "$STDOUT" = 1 ]; then cat "$DIR/bundle.json"; exit 0; fi
  cp "$DIR/bundle.json" "$OUT" && chmod 600 "$OUT" &&
    echo "Written: $OUT  (load it in StrataProx: Read from servers)"
  exit 0
fi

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
  printf '"swap":%s,"memoryPeaks":%s,' "$(swap_use)" "$(memory_peaks)"
  printf '"uptime":%s,' "$(s "$(cut -d' ' -f1 "$ROOT/proc/uptime" 2>/dev/null)")"
  printf '"uefi":%s,' "$(bool test -d "$SYS/firmware/efi")"
  printf '"secureBoot":%s,' "$(text mokutil --sb-state)"
  printf '"iommuGroups":%s,' "$(ls "$SYS/kernel/iommu_groups" 2>/dev/null | wc -l | tr -d ' ')"
  printf '"devices":%s,"pciNames":%s,' "$(devices)" "$(text lspci -Dmm)"
  printf '"cpuFlags":%s,' "$(s "$(grep -m1 -o -w -E 'vmx|svm' "$ROOT/proc/cpuinfo" 2>/dev/null)")"
  printf '"timezone":%s' "$(file /etc/timezone)"
  printf '},'
  printf '"network":{'
  printf '"nics":%s,' "$(nics)"
  printf '"links":%s,"addresses":%s,"routes":%s,' "$(json ip -j -d link)" "$(json ip -j addr)" "$(json ip -j route)"
  printf '"interfaces":%s,"interfacesD":%s,' "$(file /etc/network/interfaces)" "$(files '/etc/network/interfaces.d/*')"
  printf '"resolv":%s,"hosts":%s,' "$(file /etc/resolv.conf)" "$(file /etc/hosts)"
  printf '"lldp":%s,' "$(json lldpctl -f json)"
  printf '"sdn":%s' "$(files '/etc/pve/sdn/zones.cfg /etc/pve/sdn/vnets.cfg /etc/pve/sdn/subnets.cfg /etc/pve/sdn/controllers.cfg')"
  printf '},'
  printf '"storage":{'
  printf '"disks":%s,' "$(json lsblk -J -b -o NAME,PATH,SIZE,ROTA,TRAN,TYPE,MODEL,SERIAL,VENDOR,WWN,FSTYPE,LABEL,PARTUUID,MOUNTPOINT,RM,HCTL)"
  printf '"smart":%s,"writers":%s,"isos":%s,"containerTemplates":%s,' "$(smart)" "$(writers)" "$(volumes iso)" "$(volumes vztmpl)"
  printf '"zpoolList":%s,"zpoolStatus":%s,' "$(text zpool list -H -p -o name,size,alloc,health)" "$(text zpool status)"
  # Only the pools themselves, not the names of what is in them.
  printf '"zfsList":%s,' "$(text zfs list -H -p -d 0 -o name,used,avail,mountpoint)"
  printf '"vgs":%s,"pvs":%s,' "$(json vgs --reportformat json --units b)" "$(json pvs --reportformat json --units b)"
  printf '"storageCfg":%s,"pveStorage":%s,' "$(file /etc/pve/storage.cfg)" "$(json pvesh get /storage --output-format json)"
  printf '"multipath":%s,' "$(text multipath -ll)"
  printf '"cephStatus":%s,"cephOsdTree":%s,' "$(ceph_json -s)" "$(ceph_json osd tree)"
  printf '"cephVersion":%s,' "$(if [ -r "$ROOT/etc/pve/ceph.conf" ]; then text ceph --version; else echo null; fi)"
  printf '"cephConf":%s,' "$(only '^[[:space:]]*(public|cluster)[ _]network[[:space:]]*=' /etc/pve/ceph.conf)"
  printf '"cephPools":%s,"cephDf":%s' "$(ceph_json osd pool ls detail)" "$(ceph_json df)"
  # How full and how quick each disk is, for the page with Ceph's numbers.
  printf ',"cephOsdDf":%s,"cephOsdPerf":%s' "$(ceph_json osd df)" "$(ceph_json osd perf)"
  printf '},'
  printf '"cluster":{'
  printf '"status":%s,' "$(json pvesh get /cluster/status --output-format json)"
  printf '"corosync":%s,' "$(file /etc/pve/corosync.conf)"
  printf '"mappings":%s,' "$(mappings)"
  printf '"ha":%s,' "$(text ha-manager status)"
  printf '"haResources":%s,' "$(only '^(vm|ct):' /etc/pve/ha/resources.cfg)"
  printf '"jobs":%s,' "$(only '^[a-z]+:|^[[:space:]]+(schedule|storage|enabled|all|vmid|exclude|pool|prune-backups|mode|node)[[:space:]]' /etc/pve/jobs.cfg)"
  # Jobs of old versions are kept here; only how many, as a line can hold a mail address.
  printf '"oldJobs":%s,' "$(grep -cE '^[^#]*vzdump' "$ROOT/etc/pve/vzdump.cron" 2>/dev/null || [ $? = 1 ] && true || echo null)"
  # Without a single job there is no file: that is an answer too.
  printf '"replication":%s,' "$(if [ -d "$ROOT/etc/pve" ] && [ ! -e "$ROOT/etc/pve/replication.cfg" ]; then echo '""'; else only '^local:|^[[:space:]]+(target|disable)[[:space:]]' /etc/pve/replication.cfg; fi)"
  printf '"notifications":%s,"admins":%s,' "$(notifications)" "$(admins)"
  printf '"access":%s,"firewallRules":%s,' "$(access)" "$(firewall_rules)"
  printf '"adminSources":%s,"metrics":%s,' "$(admin_sources)" "$(metric_servers)"
  printf '"datacenter":%s' "$(only '^migration:' /etc/pve/datacenter.cfg)"
  printf '},'
  printf '"guests":%s,' "$(json pvesh get /cluster/resources --type vm --output-format json)"
  printf '"guestUsage":%s,' "$(guest_usage)"
  printf '"rpm":%s,' "$(rpm_packages)"
  printf '"packages":%s,"stale":%s,"cpuHoles":%s,' "$(packages)" "$(stale)" "$(cpu_holes)"
  printf '"guestSystems":%s,"silentAgents":1,' "$(guest_systems)"
  printf '"insides":%s,' "$(insides)"
  printf '"guestConfigs":%s,"guestDetails":2,' "$(guest_configs)"
  printf '"operations":{'
  printf '"sources":%s,' "$(files '/etc/apt/sources.list /etc/apt/sources.list.d/*' | sed 's#://[^/@ ]*@#://#g')"
  printf '"ssh":%s,' "$(s "$(run sshd -T | grep -E '^(passwordauthentication|kbdinteractiveauthentication|permitrootlogin) ')")"
  printf '"subscription":%s,' "$(s "$(run pvesubscription get | grep -E '^ *(status|level|productname|nextduedate):')")"
  printf '"timeSync":%s,"timeServers":%s,' "$(text chronyc tracking)" "$(time_servers)"
  printf '"certificate":%s,"logServers":%s,' "$(certificate)" "$(log_servers)"
  printf '"services":%s,"ups":%s,' "$(services)" "$(ups)"
  printf '"updates":%s,' "$(updates)"
  printf '"stored":%s,"backupServer":%s,' "$(stored)" "$(backup_server)"
  printf '"backups":%s,"firewall":%s,"power":%s,' "$(backups)" "$(firewall)" "$(power)"
  printf '"bmc":%s' "$(bmc)"
  printf '},'
  printf '"checks":{'
  printf '"peers":%s,' "$(pings)"
  printf '"corosync":%s,' "$(text corosync-cfgtool -s)"
  printf '"storageStatus":%s,' "$(json pvesh get "/nodes/$HOST/storage" --output-format json)"
  printf '"bonding":%s' "$(files '/proc/net/bonding/*')"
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

#!/usr/bin/env bash
# SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
# SPDX-License-Identifier: AGPL-3.0-only
# Additional terms (section 7): NOTICE.md
# StrataProx test lab: three empty VMs to install Proxmox VE on, inside one Proxmox VE host.
#
# The VMs are connected by three bridges without a network port, so nothing of it reaches the
# switch or the other servers. They get to the internet through this host (NAT), but not to
# private addresses, the host's own networks or the host itself.
#
#   bash strataprox-lab.sh --storage STORAGE           shows what it would do
#   bash strataprox-lab.sh --storage STORAGE --apply   does it
#   bash strataprox-lab.sh --remove [--apply]          removes the VMs, bridges and rules again
#
# It writes two files and leaves /etc/network/interfaces and the SDN alone:
#   /etc/network/interfaces.d/strataprox-lab   the bridges
#   /etc/strataprox-lab.nft                    the firewall rules and the NAT
# Only the three new bridges are started; the network of the host is not reloaded.
set -euo pipefail

TAG=strataprox-lab
COUNT=3
NET=172.30.90
BRIDGES="vmbr90 vmbr91 vmbr92" # management, Corosync, storage
BOOT_GB=32                     # two per VM
DATA_GB=40                     # two per VM
CORES=4

APPLY=0 REMOVE=0 STORAGE='' ISO='' RAM=12 FIRST_ID=7901
ROOT=${STRATAPROX_ROOT:-} # only for the tests
IFACES=/etc/network/interfaces.d/strataprox-lab
RULES=/etc/strataprox-lab.nft

usage() {
  cat <<'USAGE'
Usage: bash strataprox-lab.sh --storage STORAGE [--iso VOLUME] [--ram GB] [--vmid ID] [--apply]
       bash strataprox-lab.sh --remove [--apply]
  --storage  where the disks go; thin storage (LVM-thin, ZFS) is best
  --iso      installer, e.g. local:iso/proxmox-ve_9.3-1.iso. If the same storage holds
             lab1-auto.iso, lab2-auto.iso or lab3-auto.iso, that VM gets its own instead
  --ram      RAM per VM in GB (default 12; 6 is enough without Ceph)
  --vmid     ID of the first VM (default 7901)
  --apply    make the changes; without it they are only shown
USAGE
}
say() { printf '%s\n' "$*"; }
section() { printf '\n== %s ==\n' "$1"; }
fail() { printf 'Stopped: %s\n' "$*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --apply) APPLY=1 ;;
    --remove) REMOVE=1 ;;
    --storage | --iso | --ram | --vmid)
      [ $# -ge 2 ] || { usage >&2; exit 2; }
      case "$1" in
        --storage) STORAGE=$2 ;;
        --iso) ISO=$2 ;;
        --ram) RAM=$2 ;;
        --vmid) FIRST_ID=$2 ;;
      esac
      shift
      ;;
    -h | --help) usage; exit 0 ;;
    *) say "Unknown option: $1" >&2; usage >&2; exit 2 ;;
  esac
  shift
done
[[ "$RAM" =~ ^[1-9][0-9]{0,3}$ ]] || fail "--ram needs a whole number of GB."
[[ "$FIRST_ID" =~ ^[1-9][0-9]{2,7}$ ]] || fail "--vmid needs a number from 100."
[[ "$STORAGE" =~ ^[A-Za-z0-9._-]*$ ]] || fail "--storage needs the ID of a storage."

# run CMD...: show it in a dry run, run it with --apply.
run() {
  if [ "$APPLY" -eq 0 ]; then say "  would run: $*"; return 0; fi
  say "  running: $*"
  "$@"
}
# put PATH < CONTENT: show the new file in a dry run, write it with --apply.
put() {
  if [ "$APPLY" -eq 0 ]; then say "  would write $1:"; sed 's/^/    /'; return 0; fi
  mkdir -p "$(dirname "$ROOT$1")"
  cat >"$ROOT$1"
  say "  written: $1"
}
# vm_state ID: free, ours (on this server, with our tag) or taken (any other guest of the cluster).
vm_state() {
  local conf="$ROOT/etc/pve/qemu-server/$1.conf"
  if [ -f "$conf" ]; then
    # Up to the first snapshot: below it are older settings.
    if sed '/^\[/,$d' "$conf" | grep -E "^tags:(.*[ ;,])?$TAG([;,]|\$)" >/dev/null; then echo ours; else echo taken; fi
  elif grep -q "\"$1\"" "$ROOT/etc/pve/.vmlist" 2>/dev/null || [ -f "$ROOT/etc/pve/lxc/$1.conf" ]; then
    echo taken
  else
    echo free
  fi
}
ours() { [ -f "$ROOT$IFACES" ] && head -n 1 "$ROOT$IFACES" | grep -q "^# $TAG"; }

HOST=$(hostname -s)
[ "$(id -u)" -eq 0 ] || fail "run it as root."
for c in qm pvesm ip nft ifup ifdown; do
  command -v "$c" >/dev/null 2>&1 || fail "the command $c is missing. This needs a Proxmox VE host with ifupdown2 and nftables."
done

# ------------------------------------------------------------------ remove
if [ "$REMOVE" -eq 1 ]; then
  section "Remove the lab from $HOST"
  IDS=''
  for conf in "$ROOT/etc/pve/qemu-server/"*.conf; do
    id=${conf##*/} id=${id%.conf}
    if [ ! -f "$conf" ] || [ "$(vm_state "$id")" != ours ]; then continue; fi
    IDS="$IDS $id"
    say "  VM $id ($(sed -n 's/^name: //p' "$conf" | head -n 1)) with all its disks and snapshots"
  done
  if ours; then say "  Bridges $BRIDGES and the firewall rules"; fi
  if [ -z "$IDS" ] && ! ours; then say "Nothing of the lab is here."; exit 0; fi
  if [ "$APPLY" -eq 1 ]; then
    reply=''
    read -r -p "This cannot be undone. Type yes to remove it: " reply || true
    [ "$reply" = yes ] || fail "nothing was removed."
  fi
  for id in $IDS; do
    if qm status "$id" | grep running >/dev/null; then run qm stop "$id"; fi
    run qm destroy "$id" --purge
  done
  if ours; then
    for b in $BRIDGES; do
      for p in "$ROOT/sys/class/net/$b/brif/"*; do
        [ -e "$p" ] || continue
        # In a dry run the lab's own VMs may still be connected.
        [ "$APPLY" -eq 1 ] || continue
        fail "${p##*/} is still connected to $b. Disconnect it and run this again."
      done
    done
    # shellcheck disable=SC2086 # three names
    run ifdown $BRIDGES
    run rm -f "$ROOT$IFACES" "$ROOT$RULES"
  fi
  if [ "$APPLY" -eq 1 ]; then say "The lab is removed."; else say "Nothing changed. Add --apply to do it."; fi
  exit 0
fi

# ------------------------------------------------------------------ checks
section "Checks on $HOST"
[ -n "$STORAGE" ] || { say "Choose a storage with --storage:" >&2; pvesm status --content images >&2; exit 2; }
NEW=''
for n in $(seq 1 "$COUNT"); do
  id=$((FIRST_ID + n - 1))
  case "$(vm_state "$id")" in
    free) NEW="$NEW $n" ;;
    ours) say "  VM $id is already there." ;;
    taken) fail "the ID $id belongs to another guest. Choose other IDs with --vmid." ;;
  esac
done

UPLINK=$(ip -4 route show default | sed -n 's/.* dev \([^ ]*\).*/\1/p' | head -n 1)
[ -n "$UPLINK" ] || fail "this server has no default route, so the VMs would have no internet."
if ours; then
  say "  The bridges are already set up."
else
  [ ! -e "$ROOT$IFACES" ] || fail "$IFACES exists, but is not from this script."
  for b in $BRIDGES; do
    if grep -qsE "^[[:space:]]*(auto|iface)[[:space:]]+$b([[:space:]]|\$)" "$ROOT/etc/network/interfaces.new"; then
      fail "the bridge $b was added in the web interface and is not applied yet. Click Revert under $HOST > System > Network; this script makes the bridges itself."
    fi
    if [ -e "$ROOT/sys/class/net/$b" ] || grep -rqsE "^[[:space:]]*(auto|iface)[[:space:]]+$b([[:space:]]|\$)" "$ROOT/etc/network/interfaces" "$ROOT/etc/network/interfaces.d"; then
      fail "the bridge $b exists already."
    fi
  done
  if ip -4 route show table all | grep -F "$NET." >/dev/null; then fail "$NET.0/24 is already in use on this server."; fi
  grep -qsE '^[[:space:]]*source(-directory)?[[:space:]]+/etc/network/interfaces\.d' "$ROOT/etc/network/interfaces" ||
    fail "/etc/network/interfaces does not read interfaces.d. Add this as its last line: source /etc/network/interfaces.d/*"
fi

FREE_KB=$(pvesm status --storage "$STORAGE" --content images 2>/dev/null | awk -v s="$STORAGE" '$1 == s && $3 == "active" { print $6 }')
[ -n "$FREE_KB" ] || fail "the storage $STORAGE is not active here or does not take VM disks."
if [ -n "$NEW" ]; then
  # shellcheck disable=SC2086 # a list of numbers
  VMS=$(set -- $NEW; echo $#)
  NEED=$((VMS * 2 * (BOOT_GB + DATA_GB) + VMS))
  [ "$((FREE_KB / 1048576))" -ge "$NEED" ] ||
    fail "$STORAGE has $((FREE_KB / 1048576)) GB free. The disks can grow to $NEED GB."
  say "  Storage $STORAGE: $((FREE_KB / 1048576)) GB free, the disks can grow to $NEED GB."
  HAVE=$(($(awk '$1 == "MemAvailable:" { print $2 }' "$ROOT/proc/meminfo") / 1048576))
  [ "$HAVE" -ge "$((VMS * RAM + 4))" ] ||
    fail "$HAVE GB of RAM are available. The VMs need $((VMS * RAM)) GB, and 4 GB should stay free. Choose less with --ram."
  say "  RAM: $HAVE GB available, the VMs need $((VMS * RAM)) GB."
fi
if ! grep -qsE '^(Y|1)$' "$ROOT/sys/module/kvm_amd/parameters/nested" "$ROOT/sys/module/kvm_intel/parameters/nested"; then
  say "  Note: nested virtualization is off, so the test servers cannot run VMs of their own."
fi
iso_for() {
  local own="${ISO%%/*}/lab$1-auto.iso" path
  [ -n "$ISO" ] || return 0
  path=$(pvesm path "$own" 2>/dev/null || true)
  if [ -n "$path" ] && [ -f "$path" ]; then echo "$own"; else echo "$ISO"; fi
}
if [ -n "$ISO" ]; then
  [[ "$ISO" =~ ^[A-Za-z0-9._-]+:iso/[^/,[:space:]]+$ ]] || fail "--iso needs a volume like local:iso/proxmox-ve_9.3-1.iso"
  for n in $NEW; do
    path=$(pvesm path "$(iso_for "$n")" 2>/dev/null || true)
    if [ -z "$path" ] || [ ! -f "$path" ]; then fail "$(iso_for "$n") does not exist."; fi
  done
fi

if [ "$APPLY" -eq 1 ]; then
  reply=''
  read -r -p "Set up the lab on $HOST? [y/N] " reply || true
  [[ "$reply" =~ ^[Yy] ]] || fail "nothing was changed."
fi

# ------------------------------------------------------------------ network
section "Bridges and firewall rules"
if ours; then
  say "  Already there: $IFACES"
else
  # Routing is turned on for two interfaces only, not for the whole server. If it was off on
  # the uplink, a rule keeps others from using this server as a router.
  FORWARD=$(cat "$ROOT/proc/sys/net/ipv4/conf/$UPLINK/forwarding")
  OWN=$(ip -4 route show | awk '$1 ~ /^[0-9.]+(\/[0-9]+)?$/ { printf ", %s", $1 }')
  UP="echo 1 > /proc/sys/net/ipv4/conf/vmbr90/forwarding"
  DOWN=''
  GUARD=''
  if [ "$FORWARD" = 0 ]; then
    UP="$UP && echo 1 > /proc/sys/net/ipv4/conf/$UPLINK/forwarding"
    DOWN="	pre-down echo 0 > /proc/sys/net/ipv4/conf/$UPLINK/forwarding"$'\n'
    GUARD="		iifname \"$UPLINK\" oifname != { \"$UPLINK\", \"vmbr90\" } drop"$'\n'
  fi
  LAB='{ "vmbr90", "vmbr91", "vmbr92" }'
  rules() {
    cat <<NFT
# $TAG: made by strataprox-lab.sh, remove it with --remove
table inet strataprox_lab
delete table inet strataprox_lab
table inet strataprox_lab {
	# Private ranges and the networks of this server.
	set own {
		type ipv4_addr
		flags interval
		auto-merge
		elements = { 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10, 169.254.0.0/16, 224.0.0.0/4$OWN }
	}
	chain input {
		type filter hook input priority -10; policy accept;
		iifname $LAB ct state established,related accept
		iifname "vmbr90" ip daddr $NET.1 icmp type echo-request accept
		iifname $LAB drop
	}
	chain forward {
		type filter hook forward priority -10; policy accept;
		iifname "vmbr90" oifname "vmbr90" accept
		oifname "vmbr90" ct state established,related accept
		iifname != $LAB oifname $LAB drop
		iifname "vmbr90" ip daddr @own drop
		iifname "vmbr90" oifname "$UPLINK" accept
		iifname $LAB oifname != $LAB drop
$GUARD	}
	chain postrouting {
		type nat hook postrouting priority 100; policy accept;
		ip saddr $NET.0/24 oifname "$UPLINK" masquerade
	}
}
NFT
  }
  bridges() {
    local b
    say "# $TAG: made by strataprox-lab.sh, remove it with --remove"
    for b in $BRIDGES; do
      if [ "$b" = vmbr90 ]; then
        printf 'auto %s\niface %s inet static\n\taddress %s.1/24\n' "$b" "$b" "$NET"
      else
        printf 'auto %s\niface %s inet manual\n' "$b" "$b"
      fi
      printf '\tbridge-ports none\n\tbridge-stp off\n\tbridge-fd 0\n\tbridge-vlan-aware yes\n\tbridge-vids 2-4094\n'
      case "$b" in
        # The rules first: without them nothing is passed on.
        vmbr90) printf '\tpost-up nft -f %s && %s\n%s\tpost-down nft delete table inet strataprox_lab\n' "$RULES" "$UP" "$DOWN" ;;
        vmbr92) printf '\tmtu 9000\n' ;;
      esac
      say ''
    done
  }
  # Only checks them, so also in a dry run.
  rules | nft -c -f - || fail "nft does not accept the rules. Nothing was changed."
  rules | put "$RULES"
  bridges | put "$IFACES"
fi
# Also when an earlier run was interrupted. No VM without the rules.
active() {
  local b
  for b in $BRIDGES; do [ -e "$ROOT/sys/class/net/$b" ] || return 1; done
  nft list table inet strataprox_lab >/dev/null 2>&1
}
if ! active; then
  # shellcheck disable=SC2086 # three names
  run ifup $BRIDGES
  if [ "$APPLY" -eq 1 ] && ! active; then
    fail "the bridges or the firewall rules are not active, so no VM was created. Undo it with --remove --apply."
  fi
fi

# ------------------------------------------------------------------ VMs
section "VMs"
for n in $NEW; do
  id=$((FIRST_ID + n - 1))
  disk() { echo "$STORAGE:$1,discard=on,iothread=1,ssd=1,backup=0,serial=$2"; }
  mac() { printf '02:5A:50:00:%02X:%02X' "$n" "$1"; }
  iso=$(iso_for "$n")
  # cpuunits: the other guests of this host come first when the CPU is busy.
  set -- --name "lab$n" --tags "$TAG" --ostype l26 --machine q35 --bios ovmf \
    --efidisk0 "$STORAGE:1,efitype=4m,pre-enrolled-keys=0" \
    --cpu host --cores "$CORES" --cpuunits 20 --memory "$((RAM * 1024))" --balloon 0 \
    --scsihw virtio-scsi-single \
    --scsi0 "$(disk "$BOOT_GB" boot1)" --scsi1 "$(disk "$BOOT_GB" boot2)" \
    --scsi2 "$(disk "$DATA_GB" data1)" --scsi3 "$(disk "$DATA_GB" data2)" \
    --net0 "virtio=$(mac 1),bridge=vmbr90" --net1 "virtio=$(mac 2),bridge=vmbr91" \
    --net2 "virtio=$(mac 3),bridge=vmbr92" --onboot 0
  if [ -n "$iso" ]; then
    # The empty disk first: after the installation the VM starts from it, not from the installer.
    set -- "$@" --ide2 "$iso,media=cdrom" --boot 'order=scsi0;ide2'
  fi
  run qm create "$id" "$@"
done
[ -n "$NEW" ] || say "  All there."

section "Addresses for the installer"
for n in $(seq 1 "$COUNT"); do
  printf '  lab%s  VM %s  %s.1%s/24  management port 02:5A:50:00:%02X:01\n' "$n" "$((FIRST_ID + n - 1))" "$NET" "$n" "$n"
done
say "  Gateway $NET.1, DNS a public one such as 9.9.9.9"
if [ "$APPLY" -eq 1 ]; then
  say; say "The lab is set up. Nothing is started yet: qm start $FIRST_ID"
  [ -n "$ISO" ] || say "The VMs have no installer. Add one: qm set $FIRST_ID --ide2 local:iso/NAME.iso,media=cdrom --boot 'order=scsi0;ide2'"
else
  say; say "Nothing changed. Add --apply to do it."
fi

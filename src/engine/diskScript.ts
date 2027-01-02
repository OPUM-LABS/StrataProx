// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { sq } from './setupScript.ts';

/**
 * Clears data disks that still hold something from an earlier installation, as the cluster
 * script only takes empty ones. The disks are found on the server itself, chosen in the app and
 * looked at once more right before each is cleared.
 *
 * Never offered: what the running system is on (every imported ZFS pool, everything mounted and
 * its volume group, the boot loaders, running OSDs), disks over a network, SAN or USB, and disks
 * something else holds. Without a system disk found, nothing is.
 *
 * Part of the script the deploy key is bound to as well, so the check tells which disks these
 * are. `$ROOT` moves /dev, /sys and the rest for tests.
 */
export const DATA_DISKS = String.raw`# The disks under these devices, one name per line.
base_disks() {
  local d
  for d in "$@"; do
    lsblk -nrs -o NAME,TYPE "$(readlink -f "$d")" 2>/dev/null | awk '$2 == "disk" { print $1 }'
  done
}

# Every disk the running system uses.
system_disks() {
  local d vg id pools
  pools=$(zpool status -P 2>/dev/null | awk '$1 ~ /\/dev\// { print $1 }')
  # Without the disks of the root file system nothing is sure: then no disk is offered.
  if [ "$(findmnt -nro FSTYPE / 2>/dev/null)" = zfs ]; then d=$pools; else d=$(findmnt -nro SOURCE / 2>/dev/null); fi
  [ -n "$d" ] && [ -n "$(base_disks $d)" ] || return 1
  base_disks $d $pools
  for d in $(lsblk -nrp -o NAME,MOUNTPOINT | awk '$2 != "" { print $1 }'); do
    base_disks "$d"
    # The rest of its volume group too.
    vg=$(lvs --noheadings -o vg_name "$d" 2>/dev/null | tr -d ' ')
    [ -z "$vg" ] || base_disks $(pvs --noheadings -o pv_name,vg_name 2>/dev/null | awk -v v="$vg" '$2 == v { print $1 }')
  done
  # Boot partitions that are not mounted, as with a ZFS mirror.
  for id in $(cat "$ROOT/etc/kernel/proxmox-boot-uuids" 2>/dev/null); do
    d=$(blkid -U "$id" 2>/dev/null) && base_disks "$d"
  done
  for d in "$ROOT"/var/lib/ceph/osd/*/block; do
    [ ! -e "$d" ] || base_disks "$d"
  done
  return 0
}

# What is on a disk and its partitions, as TYPE=LABEL,...; nothing for an empty one.
contents() {
  local p type fs label out= parts=0
  while read -r p type; do
    case "$type" in disk) ;; part) parts=$((parts + 1)) ;; *) continue ;; esac
    p=$ROOT/dev/$p
    fs=$(blkid -p -s TYPE -o value "$p" 2>/dev/null)
    if [ -z "$fs" ]; then
      [ "$type" = part ] || [ -z "$(wipefs -n "$p" 2>/dev/null)" ] || out=$out,signature
      continue
    fi
    label=$(blkid -p -s LABEL -o value "$p" 2>/dev/null)
    if [ "$fs" = LVM2_member ]; then
      label=$(pvs --noheadings -o vg_name "$p" 2>/dev/null | tr -d ' ')
    fi
    out=$out,$(printf '%s=%s' "$fs" "$label" | tr -cd 'A-Za-z0-9_.:=-')
  done <<EOT
$(lsblk -nr -o NAME,TYPE "$ROOT/dev/$1" 2>/dev/null)
EOT
  if [ "$parts" -gt 0 ]; then out=$(printf '%s' "$out" | sed 's/,signature//'),partitions=$parts; fi
  printf '%s' "$out" | cut -c2-
}

# One field of a disk.
field() { lsblk -dn -o "$1" "$ROOT/dev/$2" 2>/dev/null | tr '\t' ' ' | sed 's/^ *//; s/ *$//'; }

# Only a disk of this server alone: not over a network, a SAN or USB, and with one path to it.
local_disk() {
  local tran f id
  tran=$(field TRAN "$1")
  case "$1" in
    nvme*)
      for f in "$ROOT"/sys/class/nvme/*/transport; do
        [ -e "$f" ] || continue
        [ "$(cat "$f")" = pcie ] || return 1
      done ;;
    sd*|vd*)
      case "$tran" in
        sata|ata|sas|spi) ;;
        '') for f in "$ROOT"/sys/class/fc_host/* "$ROOT"/sys/class/iscsi_session/*; do [ ! -e "$f" ] || return 1; done ;;
        *) return 1 ;;
      esac ;;
    *) return 1 ;;
  esac
  for f in WWN SERIAL; do
    id=$(field "$f" "$1")
    [ -z "$id" ] || [ "$(lsblk -dn -o "$f" 2>/dev/null | sed 's/^ *//; s/ *$//' | grep -cxF -- "$id")" -le 1 ] || return 1
  done
}

# Held by something other than a volume group, such as a RAID or multipath.
held() { [ -n "$(lsblk -nr -o TYPE "$ROOT/dev/$1" 2>/dev/null | grep -vE '^(disk|part|lvm)$')" ]; }

# The disks that can be cleared: NAME, bytes, model, serial number and contents, by tabs.
data_disks() {
  local sys name type size rm ro what
  sys=$(system_disks) && [ -n "$sys" ] || return 1
  while read -r name type size rm ro; do
    [ "$type $rm $ro" = "disk 0 0" ] && [ "$size" -gt 0 ] || continue
    [ -z "$(printf '%s\n' "$sys" | grep -xF -- "$name")" ] || continue
    local_disk "$name" || continue
    ! held "$name" || continue
    what=$(contents "$name")
    [ -n "$what" ] || continue
    printf '%s\t%s\t%s\t%s\t%s\n' "$name" "$size" "$(field MODEL "$name")" "$(field SERIAL "$name")" "$what"
  done <<EOT
$(lsblk -dnr -b -o NAME,TYPE,SIZE,RM,RO)
EOT
  return 0
}

# Read by the service: which ones are left.
used_disks() {
  local list
  list=$(data_disks) || return 0
  if [ -z "$list" ]; then echo "No other disk holds data."; else
    echo "Other disks that hold data: $(printf '%s\n' "$list" | cut -f1 | tr '\n' ' ' | sed 's/ $//')"
  fi
}
`;

/** The names in the last line of `used_disks`; undefined when the output has none. */
export function usedDisksIn(output: string): string[] | undefined {
  const all = [...output.matchAll(/^(?:No other disk holds data\.|Other disks that hold data: ([a-z0-9 ]+))$/gm)]; // prettier-ignore
  const last = all.at(-1);
  return last && (last[1]?.trim().split(' ') ?? []);
}

/**
 * Whether the step exists for a plan. With a SAN it does not: a disk of a SAS array looks like
 * one of the server, and other servers use it too.
 */
export const canClearDisks = ({ storage }: ProjectConfig): boolean =>
  storage.primary !== 'shared-block' && !storage.extra.some((x) => x.kind === 'shared-block');

/** Runs only from the app: it asks there which disks to clear. */
export function renderDiskScript(hostname: string, locale: Locale = 'en'): string {
  const t = MESSAGES[locale].engine.diskScript;
  const { wrongHost } = MESSAGES[locale].engine.script.msg;
  return `#!/usr/bin/env bash
set -uo pipefail
export PATH=$PATH:/usr/local/sbin:/usr/sbin:/sbin
ROOT="\${STRATAPROX_ROOT:-}"
HOST=${sq(hostname)}
say() { local f="$1"; shift; printf "$f\\n" "$@"; }
fail() { say "$@" >&2; exit 1; }
[ "\${1:-}" = --apply ] && [ -n "\${STRATAPROX_ASK:-}" ] || fail ${sq(t.onlyApp)}
[ "$(hostname -s)" = "$HOST" ] || fail ${sq(wrongHost)} "$HOST" "$(hostname -s)"
${DATA_DISKS}
# In a cluster a disk can belong to it without being in use right now: an OSD that is down, a volume
# group or pool that a storage names. Those are never offered.
if [ -e "$ROOT/etc/pve/corosync.conf" ] || [ -e "$ROOT/etc/corosync/corosync.conf" ]; then
  # Without the settings of the cluster nobody knows what belongs to it.
  [ -e "$ROOT/etc/pve/corosync.conf" ] && [ -e "$ROOT/etc/pve/storage.cfg" ] || fail ${sq(t.inCluster)}
  all_disks=$(declare -f data_disks)
  eval "all_$all_disks"
  FSID=$(sed -n 's/^[[:space:]]*fsid[[:space:]]*=[[:space:]]*//p' "$ROOT/etc/pve/ceph.conf" 2>/dev/null | tr -d '[:space:]')
  # An OSD of an earlier cluster names the ID of that one. Every volume on the disk has to, and
  # without the ID of this cluster to compare with, nothing is of an earlier one.
  earlier_ceph() {
    local tags part='[0-9]+'
    [ -n "$FSID" ] || return 1
    # nvme0n1p1, but sda1: nvme0n10 is another disk.
    case "$1" in *[0-9]) part='p[0-9]+' ;; esac
    tags=$(lvs --noheadings -o devices,lv_tags 2>/dev/null | grep -E "^ */dev/$1($part)?\\(") || return 1
    [ -z "$(printf '%s\\n' "$tags" | grep -vE 'ceph\\.cluster_fsid=[0-9a-fA-F-]{8,}')" ] || return 1
    [ -z "$(printf '%s\\n' "$tags" | grep -iF "ceph.cluster_fsid=$FSID")" ]
  }
  data_disks() {
    local list line what name mine
    list=$(all_data_disks) || return 1
    while IFS= read -r line; do
      [ -n "$line" ] || continue
      what=$(printf '%s' "$line" | cut -f5)
      if [ -e "$ROOT/etc/pve/ceph.conf" ]; then case "$what" in *[Cc]eph*) earlier_ceph "$(printf '%s' "$line" | cut -f1)" || continue ;; esac; fi
      mine=
      for name in $(printf '%s' "$what" | tr ',' '\\n' | sed -n 's/^[^=]*=//p'); do
        if grep -qwF -- "$name" "$ROOT/etc/pve/storage.cfg" 2>/dev/null; then mine=1; fi
      done
      [ -n "$mine" ] || printf '%s\\n' "$line"
    done <<EOT
$list
EOT
    return 0
  }
  # Said, not only left out: else it looks as if they were empty.
  KEPT=$(all_data_disks | cut -f1 | grep -vxF -- "$(data_disks | cut -f1)" | tr '\\n' ' ')
  [ -z "\${KEPT// /}" ] || say ${sq(t.kept)} "\${KEPT% }"
fi
# Empties one disk of the list; fails when something still uses it.
clear_disk() {
  local dev="$ROOT/dev/$1" size="$2" p type vg parts=
  while read -r p type; do
    case "$type" in disk|part) ;; *) continue ;; esac
    vg=$(pvs --noheadings -o vg_name "$ROOT/dev/$p" 2>/dev/null | tr -d ' ')
    if [ -n "$vg" ]; then vgchange -an "$vg" >/dev/null 2>&1 || return 1; fi
    if [ "$type" = part ]; then parts="$parts $p"; fi
  done <<EOT
$(lsblk -nr -o NAME,TYPE "$dev")
EOT
  # Nothing may be left on top of it: no volume, no RAID, nothing mounted.
  p=$(lsblk -nr -o TYPE "$dev") || return 1
  [ -z "$(printf '%s\\n' "$p" | grep -vE '^(disk|part)$')" ] || return 1
  p=$(lsblk -nr -o MOUNTPOINT "$dev") || return 1
  [ -z "$(printf '%s' "$p" | tr -d ' \\n')" ] || return 1
  for p in $parts; do
    zpool labelclear -f "$ROOT/dev/$p" >/dev/null 2>&1 || true
    wipefs -aq "$ROOT/dev/$p" || return 1
  done
  zpool labelclear -f "$dev" >/dev/null 2>&1 || true
  wipefs -aq "$dev" || return 1
  # Both copies of the partition table and what else sits at the ends.
  if [ "$size" -gt 41943040 ]; then
    dd if=/dev/zero of="$dev" bs=4096 count=2560 conv=notrunc,fsync 2>/dev/null || return 1
    dd if=/dev/zero of="$dev" bs=4096 seek=$((size / 4096 - 2560)) count=2560 conv=notrunc,fsync 2>/dev/null || return 1
  fi
  blockdev --rereadpt "$dev" >/dev/null 2>&1 || true
  udevadm settle >/dev/null 2>&1 || true
  [ -z "$(contents "$1")" ]
}

LIST=$(data_disks) || fail ${sq(t.noSystem)}
if [ -z "$LIST" ]; then
  [ -n "\${KEPT:-}" ] || say ${sq(t.none)}
  used_disks
  exit 0
fi
printf '1 disks:%s %s\\n' "$HOST" "$(printf '%s' "$LIST" | base64 | tr -d '\\n')" >"$STRATAPROX_ASK/question.new"
mv "$STRATAPROX_ASK/question.new" "$STRATAPROX_ASK/question"
until [ -e "$STRATAPROX_ASK/answer-1" ]; do sleep 0.5; done
CHOSEN=$(cat "$STRATAPROX_ASK/answer-1")
rm -f "$STRATAPROX_ASK/answer-1" "$STRATAPROX_ASK/question"
[ -n "$CHOSEN" ] || say ${sq(t.nothing)}
case "$CHOSEN" in *[!a-z0-9\\ ]*) fail ${sq(t.unknown)} "$CHOSEN" ;; esac
BAD=0
for d in $CHOSEN; do
  line=$(printf '%s\\n' "$LIST" | awk -F '\\t' -v d="$d" '$1 == d')
  if [ -z "$line" ]; then say ${sq(t.unknown)} "$d"; BAD=1; continue; fi
  # Exactly as it was shown: the same disk with the same contents, and still not in use.
  if [ -z "$(data_disks | grep -xF -- "$line")" ]; then say ${sq(t.changed)} "$d"; BAD=1; continue; fi
  if clear_disk "$d" "$(printf '%s' "$line" | cut -f2)"; then
    say ${sq(t.cleared)} "$d" "$(printf '%s' "$line" | cut -f4)"
  else
    say ${sq(t.busy)} "$d"
    BAD=1
  fi
done
used_disks
exit "$BAD"
`;
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { IFACE_NAME_RE } from '../model/schema.ts';
import { MAC, type Rename } from './nicRename.ts';
import { sq } from './setupScript.ts';

/**
 * The script that gives the network cards of one server new names with Proxmox's own tool
 * (`pve-network-interface-pinning`). The tool only prepares it; the restart does it. Around it:
 * a look first, a copy of the files, a way back before and after the restart, and a service that
 * takes that way by itself when the server reaches nobody after the restart.
 *
 * What the tool leaves half done is why the script refuses some servers: it writes
 * `interfaces.new`, which “Apply Configuration” would put in place before the names are there, and
 * “Revert” would delete while the names still change; and it leaves the files in `interfaces.d`.
 *
 * For tests, STRATAPROX_ROOT moves every path, and STRATAPROX_SYSNET the cards.
 */

export const NIC_SCRIPT = 'strataprox-nic-names.sh';
export const NIC_UNIT = 'strataprox-nic-names.service';
/** Seconds a server looks for the others after its restart. */
export const WATCH_SECONDS = 300;

export function nicRenameScript(
  host: string,
  renames: readonly Rename[],
  peers: readonly string[],
  locale: Locale = 'en',
): string {
  for (const r of renames)
    if (!IFACE_NAME_RE.test(r.from) || !IFACE_NAME_RE.test(r.to) || !MAC.test(r.mac))
      throw new Error('Not a name or an address of a card');
  for (const p of peers) if (!/^[\d.]+$/.test(p)) throw new Error('Not an address');
  const m = MESSAGES[locale].guided.nics.script;
  /** A line for the reader; `$1` and so on are filled in by `say`. */
  const say = (text: string, ...args: string[]) => `say ${[sq(text), ...args].join(' ')}`;
  const bad = (text: string, ...args: string[]) => `bad ${[sq(text), ...args].join(' ')}`;
  return `#!/bin/bash
# ${m.head(host)}
#
#   bash ${NIC_SCRIPT}           ${m.usage.look}
#   bash ${NIC_SCRIPT} --apply   ${m.usage.apply}
#   bash ${NIC_SCRIPT} --undo    ${m.usage.undo}
#   bash ${NIC_SCRIPT} --done    ${m.usage.done}
set -u
ROOT=\${STRATAPROX_ROOT:-}
SYSNET=\${STRATAPROX_SYSNET:-/sys/class/net}
HOST=${sq(host)}
# ${m.cards}
CARDS=(${renames.map((r) => sq(`${r.from} ${r.to} ${r.mac.toLowerCase()}`)).join(' ')})
# ${m.peers}
PEERS=(${peers.join(' ')})
WAIT=\${STRATAPROX_WAIT:-${WATCH_SECONDS}}
SELF=/root/${NIC_SCRIPT}
KEPT=$ROOT/root/strataprox-nic-names
IF=$ROOT/etc/network/interfaces
LINKS=$ROOT/usr/local/lib/systemd/network
NODE=$ROOT/etc/pve/nodes/$HOST
UNIT=$ROOT/etc/systemd/system/${NIC_UNIT}
BAD=0

say() { local f=$1; shift; printf "$f\\n" "$@"; }
bad() { BAD=1; printf '  ! '; say "$@"; }
mac_of() {
  local a
  a=$(ethtool -P "$1" 2>/dev/null | sed -n 's/^Permanent address: *//p' | tr 'A-Z' 'a-z')
  case "$a" in ''|not*|00:00:00:00:00:00) a=$(cat "$SYSNET/$1/address" 2>/dev/null) ;; esac
  echo "$a"
}
reaches() {
  local p
  for p in \${PEERS[@]+"\${PEERS[@]}"}; do
    ping -c 1 -W 2 "$p" > /dev/null 2>&1 && return 0
  done
  return 1
}
# ${m.linkOf}
links_of() { grep -liE "^(MACAddress=$1|Name=$2)[[:space:]]*$" "$LINKS"/*.link "$ROOT"/etc/systemd/network/*.link 2>/dev/null; }

look() {
  local c from to mac found f
  say ${sq(m.plan)} "$HOST"
  for c in "\${CARDS[@]}"; do
    read -r from to mac <<< "$c"
    printf '    %-15s -> %s\\n' "$from" "$to"
  done
  echo
  [ "$(hostname -s)" = "$HOST" ] || ${bad(m.otherHost, '"$(hostname -s)"', '"$HOST"')}
  [ "$(id -u)" = 0 ] || [ -n "$ROOT" ] || ${bad(m.root)}
  command -v pve-network-interface-pinning > /dev/null || ${bad(m.noTool)}
  for f in "$IF.new" "$NODE/host.fw.new"; do
    [ ! -e "$f" ] || ${bad(m.waiting, '"$f"')}
  done
  for c in "\${CARDS[@]}"; do
    read -r from to mac <<< "$c"
    if [ ! -e "$SYSNET/$from" ]; then ${bad(m.noCard, '"$from"')}; continue; fi
    [ "$(mac_of "$from")" = "$mac" ] || ${bad(m.otherCard, '"$from"', '"$mac"')}
    [ ! -e "$SYSNET/$from/device/physfn" ] || ${bad(m.virtual, '"$from"')}
    [ ! -e "$SYSNET/$to" ] || ${bad(m.taken, '"$to"')}
    found=$(links_of "$mac" "$to" | tr '\\n' ' ')
    [ -z "$found" ] || ${bad(m.pinned, '"$from"', '"$found"')}
    # ${m.wordComment}
    found=$(grep -lwF -- "$from" "$IF".d/* "$ROOT"/etc/pve/sdn/fabrics.cfg "$ROOT"/etc/pve/sdn/controllers.cfg 2>/dev/null | tr '\\n' ' ')
    [ -z "$found" ] || ${bad(m.elsewhere, '"$from"', '"$found"')}
  done
  if [ "$BAD" -eq 0 ]; then ${say(m.good)}; fi
  mentions
  if reaches; then ${say(m.net, '"$((WAIT / 60))"')}; else ${say(m.noNet)}; fi
}

# ${m.mentionsComment}
mentions() {
  local c from to mac hits=
  for c in "\${CARDS[@]}"; do
    read -r from to mac <<< "$c"
    hits=$hits$(
      grep -HnwF -- "$from" "$IF" 2>/dev/null | grep -E ':[[:space:]]*((pre|post)-)?(up|down)[[:space:]]'
      grep -rnwIF -- "$from" "$ROOT"/etc/pve/firewall/cluster.fw "$ROOT"/etc/sysctl.conf \\
        "$ROOT"/etc/sysctl.d "$ROOT"/etc/udev/rules.d "$ROOT"/etc/systemd/system "$ROOT"/etc/default \\
        "$ROOT"/etc/crontab "$ROOT"/etc/cron.d "$ROOT"/var/spool/cron "$ROOT"/etc/lldpd.d \\
        "$ROOT"/etc/dnsmasq.conf "$ROOT"/etc/dnsmasq.d "$ROOT"/etc/telegraf "$ROOT"/etc/prometheus \\
        "$ROOT"/etc/snmp "$ROOT"/usr/local/bin "$ROOT"/usr/local/sbin 2>/dev/null | cut -c 1-160
      echo .
    )
    hits=\${hits%.}
  done
  [ -n "$hits" ] || return 0
  echo
  ${say(m.mentions)}
  printf '%s' "$hits" | sed 's/^/    /'
  echo
}

apply() {
  local c from to mac
  if [ -d "$KEPT" ]; then ${say(m.already, `"bash $SELF --undo"`, `"bash $SELF --done"`)}; exit 1; fi
  look
  if [ "$BAD" -ne 0 ]; then echo; ${say(m.nothingDone)}; exit 1; fi
  echo
  mkdir -p "$KEPT" && cp "$IF" "$KEPT/interfaces" || exit 1
  if [ -e "$NODE/host.fw" ]; then cp "$NODE/host.fw" "$KEPT/host.fw"; fi
  for c in "\${CARDS[@]}"; do
    read -r from to mac <<< "$c"
    # ${m.pipeComment}
    if ! pve-network-interface-pinning generate --interface "$from" --target-name "$to" < /dev/null > "$KEPT/tool.log" 2>&1; then
      sed 's/^/    /' "$KEPT/tool.log"
      ${say(m.toolFailed, '"$from"')}
      undo; exit 1
    fi
  done
  # ${m.verifyComment}
  for c in "\${CARDS[@]}"; do
    read -r from to mac <<< "$c"
    [ -n "$(links_of "$mac" "$to")" ] || ${bad(m.noLink, '"$to"')}
    if grep -vE '^[[:space:]]*(#|((pre|post)-)?(up|down)[[:space:]])' "$IF.new" 2>/dev/null | grep -qwF -- "$from"; then ${bad(m.stillThere, '"$from"', '"$IF.new"')}; fi
    if grep -vE '^[[:space:]]*#' "$IF" | grep -qwF -- "$from" && ! grep -qwF -- "$to" "$IF.new" 2>/dev/null; then ${bad(m.notThere, '"$to"', '"$IF.new"')}; fi
  done
  if [ "$BAD" -ne 0 ]; then undo; exit 1; fi
  cp "$IF.new" "$KEPT/after"
  ${say(m.differences)}
  diff -b -U 0 "$IF" "$IF.new" | grep -E '^[-+][^-+]' | grep -vE '^[-+][[:space:]]*#' | sed 's/^/    /'
  if reaches; then
    cat > "$UNIT" <<UNIT_END
[Unit]
Description=${m.unit}
After=network.target pve-cluster.service

[Service]
ExecStart=/bin/bash $SELF --watch

[Install]
WantedBy=multi-user.target
UNIT_END
    systemctl daemon-reload && systemctl -q enable ${NIC_UNIT}
  fi
  echo
  ${say(m.prepared)}
  ${say(m.dont)}
}

unwatch() {
  [ -e "$UNIT" ] || return 0
  systemctl -q disable ${NIC_UNIT}
  rm -f "$UNIT"
  systemctl daemon-reload
}

undo() {
  local c from to mac live=0
  if [ ! -f "$KEPT/interfaces" ]; then ${say(m.nothingToUndo)}; return 1; fi
  if ! cmp -s "$IF" "$KEPT/interfaces"; then
    if ! cmp -s "$IF" "$KEPT/after"; then ${say(m.changedSince, '"$IF"', '"$KEPT/interfaces"')}; return 1; fi
    live=1
    cp "$KEPT/interfaces" "$IF"
    if [ -e "$KEPT/host.fw" ]; then cp "$KEPT/host.fw" "$NODE/host.fw"; else rm -f "$NODE/host.fw"; fi
  fi
  rm -f "$IF.new" "$NODE/host.fw.new"
  for c in "\${CARDS[@]}"; do
    read -r from to mac <<< "$c"
    rm -f "$LINKS/50-pmx-$to.link" "$LINKS/50-pve-$to.link"
  done
  unwatch
  rm -rf "$KEPT"
  # ${m.appliedComment}
  read -r from to mac <<< "\${CARDS[0]}"
  if [ "$live" -eq 1 ] && [ -e "$SYSNET/$from" ]; then ifreload -a; ${say(m.undone)}
  elif [ "$live" -eq 1 ]; then ${say(m.undoneRestart)}
  else ${say(m.undone)}; fi
}

# ${m.watchComment}
watch() {
  local left=$WAIT
  while [ "$left" -gt 0 ]; do
    if reaches; then ${say(m.reached)}; unwatch; exit 0; fi
    sleep 5; left=$((left - 7))
  done
  ${say(m.notReached)}
  undo && systemctl reboot
}

finish() {
  if [ -e "$IF.new" ] && [ -f "$KEPT/after" ]; then ${say(m.notRestarted)}; exit 1; fi
  unwatch
  rm -rf "$KEPT" "$ROOT$SELF"
  ${say(m.finished)}
}

case "\${1:-}" in
  '') look ;;
  --apply) apply ;;
  --undo) undo ;;
  --watch) watch ;;
  --done) finish ;;
  *) sed -n '2,8p' "$0"; exit 2 ;;
esac
`;
}

/** Puts the script on the server and lets it look, in one block for a root shell. */
export const nicScriptBlock = (script: string): string =>
  `cat > /root/${NIC_SCRIPT} <<'STRATAPROX_CARDS'\n${script}STRATAPROX_CARDS\nbash /root/${NIC_SCRIPT}`;

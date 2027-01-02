// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Guest } from '../model/guests.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { chosenCommands, chosenDevice } from './deviceChoice.ts';
import { liveGuests } from './guestCompare.ts';
import {
  devicesFor,
  guestCommands,
  guestNetworks,
  networkCalled,
  guestStorages,
  type GuestStep,
} from './guestGuide.ts';
import { chosenSystem, templateChoices } from './containerSystems.ts';
import { chosenImage, driversOf, isoChoices } from './guestImages.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import { sq } from './setupScript.ts';

/**
 * Creates a guest on a server with the commands of its page (PLAN.md, VMs & containers round 3).
 * Without --apply the script only checks and shows what it would run. It creates and never
 * changes or removes a guest that is there: a taken ID ends it before anything is run, and
 * `qm create` and `pct create` refuse one themselves.
 *
 * With --apply it works apart from the connection, which only follows its log: a lost one does
 * not leave half a guest behind.
 */

type Servers = Record<string, ServerFacts>;

/** The servers that can give the guest its device; null = it needs none that is known. */
function deviceNodes(guest: Guest, servers: Servers): string[] | null {
  const chosen = chosenCommands(guest, guest.kind === 'container', servers);
  return chosen && chosen.nodes.filter((n) => !chosen.noIommu.includes(n));
}

/** What StrataProx has to know before it can create the guest; nothing = it is ready. */
export function createMissing(
  guest: Guest,
  config: ProjectConfig,
  servers: Servers,
  locale: Locale = 'en',
): string[] {
  const t = MESSAGES[locale].engine.guestCreate.missing;
  const w = MESSAGES[locale].guests.builder.warnings;
  const { image, found } = chosenImage(guest, servers);
  const container = guest.kind === 'container';
  const cloud = guest.kind === 'cloud';
  const device = devicesFor(guest.kind).includes(guest.device) ? guest.device : 'none';
  // The commands for NVIDIA are the same for every card.
  const choose = device !== 'none' && device !== 'nvidia';
  const chosen = choose && chosenDevice(guest, container, servers);
  return [
    ...((guest.kind === 'linux' || guest.kind === 'windows') && !guest.iso ? [t.iso] : []),
    ...(guest.kind === 'windows' && !driversOf(guest, servers) ? [t.drivers] : []),
    ...(cloud && !image && !found ? [t.template] : []),
    ...(cloud && (image || found?.cloudInit) && !config.meta.guestKey ? [t.key] : []),
    ...(choose && !chosen ? [t.device] : []),
    // With these the commands would fail halfway.
    ...(cloud && found && guest.diskGb < found.sizeGb ? [w.templateSize(found.sizeGb)] : []),
    ...(chosen && deviceNodes(guest, servers)?.length === 0
      ? [w.iommuOff(chosen.nodes.join(', '))]
      : []),
  ];
}

export interface CreateServer {
  index: number;
  hostname: string;
  /** Where it is reached: as read, else as planned; '' = not known. */
  address: string;
  /** It lacks something the guest needs, as last read. */
  lacks: 'template' | 'iso' | 'device' | null;
}

/** The servers the guest can be created on: those with all it needs first, the emptiest first. */
export function createServers(
  guest: Guest,
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Servers,
): CreateServer[] {
  const { found } = chosenImage(guest, servers);
  const isos = isoChoices(servers);
  const needed = [
    guest.kind === 'linux' || guest.kind === 'windows' ? guest.iso : undefined,
    guest.kind === 'windows' ? driversOf(guest, servers) : undefined,
  ].filter((x) => x !== undefined);
  const volume = guest.kind === 'container' ? chosenSystem(guest).volume : null;
  const files = templateChoices(servers);
  const device = deviceNodes(guest, servers);
  const live = liveGuests(servers, config.cluster.nodeCount)?.guests ?? [];
  const load = (host: string) =>
    live.filter((g) => g.node === host && g.running).reduce((sum, g) => sum + g.memoryGb, 0);
  return allNodes(config)
    .map((n) => {
      const facts = servers[String(n.index)];
      const hostname = facts?.host || n.hostname;
      const has = (iso: string) =>
        isos?.find((i) => i.value === iso)?.nodes.includes(hostname) ?? true;
      return {
        index: n.index,
        hostname,
        address:
          facts?.management?.cidr.split('/')[0] ??
          roleIp(plan, 'management', n)?.split('/')[0] ??
          '',
        lacks:
          (guest.kind === 'cloud' && found && found.node !== hostname) ||
          (volume && files?.find((f) => f.value === volume)?.nodes.includes(hostname) === false)
            ? ('template' as const)
            : device && !device.includes(hostname)
              ? ('device' as const)
              : needed.every(has)
                ? null
                : ('iso' as const),
      };
    })
    .sort(
      (a, b) =>
        Number(a.lacks !== null) - Number(b.lacks !== null) ||
        load(a.hostname) - load(b.hostname) ||
        a.index - b.index,
    );
}

/** The checks for this guest, as calls of the functions in the script. */
function checksFor(
  guest: Guest,
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Servers,
  steps: readonly GuestStep[],
): string[] {
  const container = guest.kind === 'container';
  const storages = guestStorages(config, container);
  const content = container ? 'rootdir' : 'images';
  const need = new Map<string, number>();
  for (const d of [{ storage: guest.storage, sizeGb: guest.diskGb }, ...guest.disks]) {
    const id = (storages.find((s) => s.id === d.storage) ?? storages[0])?.id ?? 'local-zfs';
    need.set(id, (need.get(id) ?? 0) + d.sizeGb);
  }
  const networks = guestNetworks(config, plan);
  const bridges = [guest.network, ...guest.nets.map((n) => n.network)].map(
    (id) => (networkCalled(networks, id) ?? networks[0]!).bridge,
  );
  const { image, found, template } = chosenImage(guest, servers);
  const drivers = guest.kind === 'windows' ? driversOf(guest, servers) : undefined;
  const volume = container ? chosenSystem(guest).volume : null;
  const code = steps.flatMap((s) => s.code).join('\n');
  const created = [...code.matchAll(/\/cluster\/mapping\/(pci|usb|dir) --id (\S+)/g)];
  const made = new Set(created.map((m) => m[2]!));
  const used = [
    ...[...code.matchAll(/--(hostpci|usb)\d+ mapping=([\w-]+)/g)].map(
      (m) => [m[1] === 'usb' ? 'usb' : 'pci', m[2]!] as const,
    ),
    ...[...code.matchAll(/--virtiofs\d+ dirid=([\w-]+)/g)].map((m) => ['dir', m[1]!] as const),
  ];
  return [
    ...[...need].map(([id, gb]) => `storage ${sq(id)} ${content} ${Math.ceil(gb)}`),
    ...[...new Set(bridges)].map((b) => `network ${sq(b)}`),
    ...(guest.kind === 'linux' || guest.kind === 'windows' ? [guest.iso, drivers] : [])
      .filter((x) => x !== undefined)
      .map((v) => `file ${sq(v)}`),
    ...(volume ? [`file ${sq(volume)}`] : []),
    ...(guest.kind === 'cloud'
      ? [image && !found ? `new_template ${template} ${sq(image.name)}` : `template ${template}`]
      : []),
    ...(container ? [] : [`cores ${guest.cores}`]),
    `memory ${Math.ceil(guest.memoryGb)}`,
    ...guest.folders.map((f) => `folder ${sq(f.host)}`),
    ...[...code.matchAll(/--dev\d+ (\/dev\/[\w/-]+)/g)].map((m) => `device ${m[1]}`),
    ...created.map((m) => `new_mapping ${m[1]} ${sq(m[2]!)}`),
    ...used.filter(([, id]) => !made.has(id)).map(([type, id]) => `mapping ${type} ${sq(id)}`),
  ];
}

/** The script that creates `guest` on the server called `hostname`. */
export function renderCreateScript(
  guest: Guest,
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Servers,
  hostname: string,
  locale: Locale = 'en',
): string {
  const t = MESSAGES[locale].engine.guestCreate;
  const { steps } = guestCommands(guest, config, plan, servers, locale);
  const checks = checksFor(guest, config, plan, servers, steps);
  return `#!/usr/bin/env bash
# StrataProx: creates guest ${guest.id} (${guest.name}) on ${hostname}.
# Without --apply it only checks and shows what it would run. It never changes or removes a
# guest that is there already.
set -uo pipefail
export PATH=$PATH:/usr/local/sbin:/usr/sbin:/sbin LC_ALL=C DEBIAN_FRONTEND=noninteractive
ROOT="\${STRATAPROX_ROOT:-}"
ID=${guest.id}
NAME=${sq(guest.name)}
HOST=${sq(hostname)}
BAD=0
SKIP=
say() { local f="$1"; shift; printf "$f\\n" "$@"; }
good() { local f="$1"; shift; say "= $f" "$@"; }
bad() { local f="$1"; shift; say "! $f" "$@"; BAD=1; }

storage() { # ID CONTENT GB
  local line free
  line=$(pvesm status --content "$2" 2>/dev/null | awk -v s="$1" '$1 == s { print $3, $6 }')
  case "$line" in "active "[0-9]*) ;; *) bad ${sq(t.storage)} "$1"; return ;; esac
  free=$((\${line#* } / 1048576))
  good ${sq(t.storageOk)} "$1" "$free"
  [ "$free" -ge "$3" ] || say ${sq(t.space)} "$3" "$1"
}
network() { if [ -d "\${STRATAPROX_SYSNET:-$ROOT/sys/class/net}/$1" ]; then good ${sq(t.networkOk)} "$1"; else bad ${sq(t.network)} "$1"; fi; }
file() { # an ISO or a container template
  local path
  path=$(pvesm path "$1" 2>/dev/null)
  if [ -n "$path" ] && [ -e "$ROOT$path" ]; then good ${sq(t.isoOk)} "$1"; else bad ${sq(t.iso)} "$1"; fi
}
template() {
  if grep -q '^template: 1' "$ROOT/etc/pve/nodes/$HOST/qemu-server/$1.conf" 2>/dev/null; then
    good ${sq(t.templateOk)} "$1"
  else bad ${sq(t.template)} "$1"; fi
}
new_template() { # ID NAME: made by an earlier run, it is used as it is
  local f="$ROOT/etc/pve/nodes/$HOST/qemu-server/$1.conf" any
  if grep -q '^template: 1' "$f" 2>/dev/null && grep -qxF "name: $2" "$f"; then
    SKIP=template
    good ${sq(t.templateMade)} "$1"
    return
  fi
  for any in "$ROOT"/etc/pve/nodes/*/*/"$1.conf"; do
    [ ! -e "$any" ] || { bad ${sq(t.templateTaken)} "$1"; return; }
  done
}
cores() { local n; n=$(nproc); [ "$n" -ge "$1" ] || bad ${sq(t.cores)} "$n" "$1"; }
memory() {
  local free
  free=$(awk '$1 == "MemAvailable:" { print int($2 / 1048576) }' "$ROOT/proc/meminfo" 2>/dev/null)
  [ -z "$free" ] || [ "$free" -ge "$1" ] || say ${sq(t.memory)} "$1" "$free"
}
folder() { if [ -d "$ROOT$1" ]; then good ${sq(t.folderOk)} "$1"; else bad ${sq(t.folder)} "$1"; fi; }
device() { [ -e "$ROOT$1" ] || bad ${sq(t.device)} "$1"; }
known_mapping() { local f="$1"; [ "$f" != dir ] || f=directory; grep -qxF "$2" "$ROOT/etc/pve/mapping/$f.cfg" 2>/dev/null; }
mapping() { known_mapping "$1" "$2" || bad ${sq(t.mapping)} "$2"; }
new_mapping() { ! known_mapping "$1" "$2" || bad ${sq(t.mappingTaken)} "$2"; }

checks() {
  local f h other name
  say ${sq(`== ${t.checks} ==`)}
  [ -d "$ROOT/etc/pve/nodes" ] || { bad ${sq(t.notPve)}; return; }
  h=$(hostname -s)
  [ "$h" = "$HOST" ] || { bad ${sq(t.wrongHost)} "$h" "$HOST"; return; }
  if [ -e "$ROOT/etc/pve/corosync.conf" ] && ! grep -q '^Quorate: *Yes' <<< "$(pvecm status 2>/dev/null)"; then
    bad ${sq(t.quorum)}
  fi
  # Of the whole cluster: every server has the settings of all guests.
  other=
  for f in "$ROOT"/etc/pve/nodes/*/qemu-server/*.conf "$ROOT"/etc/pve/nodes/*/lxc/*.conf; do
    [ -e "$f" ] || continue
    name=$(sed -nE '/^\\[/q; s/^(name|hostname): *//p' "$f" | head -n 1)
    h=\${f#"$ROOT/etc/pve/nodes/"}
    if [ "\${f##*/}" = "$ID.conf" ]; then other=1; bad ${sq(t.idTaken)} "$ID" "\${name:-?}" "\${h%%/*}"
    elif [ "$name" = "$NAME" ]; then f=\${f##*/}; say ${sq(t.sameName)} "\${f%.conf}"; fi
  done
  [ -n "$other" ] || good ${sq(t.idFree)} "$ID"
${checks.map((c) => `  ${c}`).join('\n')}
}

STEPS=(${steps.map((s) => s.id).join(' ')})
TITLES=(${steps.map((s) => sq(t.steps[s.id])).join(' ')})
CODE=(
${steps.map((s) => sq(s.code.join('\n'))).join('\n')}
)

# The steps from number $1 on, with their commands.
show() {
  local i
  for ((i = $1; i < \${#STEPS[@]}; i++)); do
    [ "\${STEPS[i]}" != "$SKIP" ] || continue
    printf '~ %s\\n' "\${TITLES[i]}"
    printf '%s\\n' "\${CODE[i]}" | sed '/^$/d; s/^ */  /'
  done
}

work() {
  local i f
  checks
  [ "$BAD" = 0 ] || return 3
  say ${sq(`== ${t.work} ==`)}
  for ((i = 0; i < \${#STEPS[@]}; i++)); do
    [ "\${STEPS[i]}" != "$SKIP" ] || continue
    printf '> %s\\n' "\${TITLES[i]}"
    if bash -euo pipefail -c "\${CODE[i]}" 9>&-; then
      printf '+ %s\\n' "\${TITLES[i]}"
      continue
    fi
    bad ${sq(t.failed)} "\${TITLES[i]}"
    f=${sq(t.none)}
    for h in "$ROOT"/etc/pve/nodes/*/*/"$ID.conf"; do [ ! -e "$h" ] || f=${sq(t.half)}; done
    say "$f" "$ID"
    if [ $((i + 1)) -lt \${#STEPS[@]} ]; then
      say ${sq(`== ${t.left} ==`)}
      show $((i + 1))
    fi
    return 1
  done
  good ${sq(t.done)} "$ID" "$HOST"
}

main() {
  local log pid from=0 size last=
  if [ "\${1:-}" != --apply ]; then
    checks
    [ "$BAD" = 0 ] || return 3
    say ${sq(`== ${t.plan} ==`)}
    show 0
    return 0
  fi
  exec 9> "$ROOT/run/lock/strataprox-create" || return 1
  flock -n 9 || { bad ${sq(t.busy)}; return 3; }
  log="$ROOT/var/log/strataprox-create-$ID.log"
  (umask 077; : > "$log") || return 1
  (trap '' HUP PIPE; work) > "$log" 2>&1 < /dev/null &
  pid=$!
  while :; do
    kill -0 "$pid" 2>/dev/null || last=1
    size=$(($(wc -c < "$log")))
    if [ "$size" -gt "$from" ]; then
      tail -c "+$((from + 1))" "$log" | head -c "$((size - from))"
      from=$size
    fi
    [ -z "$last" ] || break
    sleep 0.5
  done
  wait "$pid"
}
main "$@"
exit
`;
}

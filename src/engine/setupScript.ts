// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { passthroughServers } from '../model/hardware.ts';
import { type CephRelease } from '../model/schema.ts';
import { cephRelease } from './cephCapacity.ts';
import { DEFAULT_SAFETY_MINUTES, NETBACK } from './netback.ts';
import { hasCeph } from '../model/extraStorage.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { planForNode, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, renderFrr, renderInterfaces, roleIp, type NodeInfo } from './networkRenderer.ts';
import { asksAlready, TIME_FILE, timeServers, timeSources } from './timeServers.ts';

/**
 * Per-server setup script (PLAN.md v1.2 item 6).
 *
 * A bash script that writes this server's generated files and runs the commands that go
 * with them: subscription or free repositories, updates, vfio, fixed names for the network
 * cards (matched to the plan by speed), host names and the network. Without options it is a
 * dry run that prints a diff per file; `--apply` keeps a backup of every replaced file and
 * asks before updates, reloading the network and rebooting. The network file is written only
 * once the cards it names exist. `covers` lists the checklist steps it carries out.
 */

export interface SetupScript {
  filename: string;
  code: string;
  /** Checklist step ids the script carries out. */
  covers: string[];
}

const EOF = 'STRATAPROX_EOF';
const VFIO_FILE = '/etc/modules-load.d/strataprox-vfio.conf';
const SOURCES = '/etc/apt/sources.list.d';
const KEYRING = 'Signed-By: /usr/share/keyrings/proxmox-archive-keyring.gpg';

/** No-subscription repository files of Proxmox VE 9 (deb822), Ceph's only with Ceph. */
export function pve9RepoFiles(ceph: CephRelease | null): { path: string; content: string }[] {
  const file = (name: string, uri: string, component: string) => ({
    path: `${SOURCES}/${name}`,
    content:
      [
        'Types: deb',
        `URIs: http://download.proxmox.com/debian/${uri}`,
        'Suites: trixie',
        `Components: ${component}`,
        KEYRING,
      ].join('\n') + '\n',
  });
  return [
    file('proxmox.sources', 'pve', 'pve-no-subscription'),
    ...(ceph ? [file('ceph.sources', `ceph-${ceph}`, 'no-subscription')] : []),
  ];
}

/** Single-quote a value for bash. */
export function sq(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/**
 * Bash for the questions of the scripts. In a terminal they are typed there. When the
 * StrataProx service runs a script (PLAN.md v2.0 item 5), STRATAPROX_ASK is a folder: the
 * question goes into a file there and the script waits until the app has answered it.
 */
export const QUESTIONS = [
  '# question KIND PROMPT: the answer in REPLY. With STRATAPROX_ASK the StrataProx app answers.',
  '# KIND may carry @TAG: an answer the app may know itself, such as the backup token.',
  'QUESTION=0',
  'SECRETS=()',
  'question() {',
  "  REPLY=''",
  '  if [ -z "${STRATAPROX_ASK:-}" ]; then',
  '    # A secret is not shown while it is typed.',
  '    if [[ "$1" == secret* ]]; then local rc=0; read -r -s -p "$2 " REPLY || rc=$?; echo; return "$rc"; fi',
  '    read -r -p "$2 " REPLY; return',
  '  fi',
  '  QUESTION=$((QUESTION + 1))',
  '  local answer="$STRATAPROX_ASK/answer-$QUESTION"',
  `  printf '%s %s %s\\n' "$QUESTION" "$1" "$(printf '%s' "$2" | base64 | tr -d '\\n')" >"$STRATAPROX_ASK/question.new"`,
  '  mv "$STRATAPROX_ASK/question.new" "$STRATAPROX_ASK/question"',
  '  until [ -e "$answer" ]; do sleep 0.5; done',
  '  REPLY="$(cat "$answer")"',
  '  rm -f "$answer" "$STRATAPROX_ASK/question"',
  '  # A list of disks is no line to read; what is done with them is said later.',
  '  if [[ "$1" == disks* ]]; then return 0; fi',
  `  if [[ "$1" == secret* ]]; then echo "$2 ***"; else echo "$2 $REPLY"; fi`,
  '}',
  '# shown CMD...: the command without the secrets in it.',
  'shown() {',
  '  local line="$*" s',
  '  for s in ${SECRETS[@]+"${SECRETS[@]}"}; do line=${line//"$s"/***}; done',
  `  printf '%s' "$line"`,
  '}',
];

export function setupScriptName(node: NodeInfo): string {
  return `strataprox-${node.hostname}.sh`;
}

export function renderSetupScript(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: NodeInfo,
  locale: Locale = 'en',
): SetupScript {
  const t = MESSAGES[locale].engine.script;
  const m = t.msg;
  const pve = config.meta.pveVersion;
  const ceph = hasCeph(config);
  const cluster = config.cluster.deployment === 'cluster';
  const filename = setupScriptName(node);
  const covers: string[] = [];
  const msg = (format: string, ...args: string[]) => ['msg', sq(format), ...args].join(' ');
  const heredoc = (target: string, content: string) => [
    `put_file ${target} <<'${EOF}'`,
    content.replace(/\n$/, ''),
    EOF,
  ];
  const section = (title: string) => ['', `# --- ${title}`, `section ${sq(title)}`];

  const out: string[] = [
    '#!/usr/bin/env bash',
    `# ${t.title(node.hostname, node.fqdn)}`,
    `# ${t.project(config.meta.name.replace(/\s+/g, ' '), pve)}`,
    '#',
    ...t.intro.map((l) => `# ${l}`),
    '#',
    `#   bash ${filename}`,
    `#   bash ${filename} --apply`,
    'set -euo pipefail',
    '',
    `HOST=${sq(node.hostname)}`,
    `PVE=${sq(String(pve))}`,
    'APPLY=0 UPGRADE=0 YES=0 FORCE=0 REBOOT=0 PINNED=0',
    'SYSNET="${STRATAPROX_SYSNET:-/sys/class/net}"',
    'STAMP="$(date +%Y%m%d-%H%M%S)"',
    'PENDING=()',
    '# What was refused or still waits, so the next run does not take the server for done.',
    'OPEN_UPDATES=0 OPEN_NETWORK=0 OPEN_RESTART=0',
    '',
    'usage() {',
    `  cat <<'STRATAPROX_USAGE'`,
    `${t.usage}: bash ${filename} [--apply] [--upgrade] [--yes] [--force]`,
    `  --apply    ${t.options.apply}`,
    `  --upgrade  ${t.options.upgrade}`,
    `  --yes      ${t.options.yes}`,
    `  --force    ${t.options.force}`,
    'STRATAPROX_USAGE',
    '}',
    '',
    '# printf-style message: msg FORMAT [VALUE...]',
    `msg() { local f="$1"; shift; printf "$f\\n" "$@"; }`,
    `section() { printf '\\n== %s ==\\n' "$1"; }`,
    `fail() { msg "$@" >&2; exit 1; }`,
    '',
    'for arg in "$@"; do',
    '  case "$arg" in',
    '    --apply) APPLY=1 ;;',
    '    --upgrade) UPGRADE=1 ;;',
    '    --yes) YES=1 ;;',
    '    --force) FORCE=1 ;;',
    '    -h | --help) usage; exit 0 ;;',
    `    *) msg ${sq(m.unknownOption)} "$arg" >&2; usage >&2; exit 2 ;;`,
    '  esac',
    'done',
    '',
    ...QUESTIONS,
    '',
    'confirm() {',
    '  if [ "$YES" -eq 1 ]; then return 0; fi',
    `  question confirm "$1 ${t.ask}" || return 1`,
    `  [[ "$REPLY" =~ ^[${t.yes}] ]]`,
    '}',
    '',
    '# put_file PATH < CONTENT: diff in a dry run; backup, then write with --apply.',
    '# Never after a pipe: it would run in a subshell and PENDING would not be kept.',
    'put_file() {',
    '  local path="$1" tmp old',
    '  tmp="$(mktemp)"',
    '  cat >"$tmp"',
    '  if [ -f "$path" ] && cmp -s "$tmp" "$path"; then',
    `    ${msg(m.unchanged, '"$path"')}`,
    '    rm -f "$tmp"',
    '    return 0',
    '  fi',
    '  PENDING+=("$path")',
    '  if [ "$APPLY" -eq 0 ]; then',
    `    ${msg(m.wouldChange, '"$path"')}`,
    '    old=/dev/null',
    '    if [ -f "$path" ]; then old="$path"; fi',
    `    diff -u -L "$path" -L "$path (StrataProx)" "$old" "$tmp" | sed 's/^/    /' || true`,
    '    rm -f "$tmp"',
    '    return 0',
    '  fi',
    '  if [ -f "$path" ] && [ ! -e "$path.strataprox-$STAMP.bak" ]; then',
    '    cp -a "$path" "$path.strataprox-$STAMP.bak"',
    `    ${msg(m.backup, '"$path.strataprox-$STAMP.bak"')}`,
    '  fi',
    '  mkdir -p "$(dirname "$path")"',
    '  install -m 0644 "$tmp" "$path"',
    '  rm -f "$tmp"',
    `  ${msg(m.written, '"$path"')}`,
    '}',
    '',
    'pending() {',
    '  local p',
    '  for p in ${PENDING[@]+"${PENDING[@]}"}; do',
    '    if [ "$p" = "$1" ]; then return 0; fi',
    '  done',
    '  return 1',
    '}',
    '',
    '# run CMD...: show it in a dry run, run it with --apply.',
    'run() {',
    '  if [ "$APPLY" -eq 0 ]; then',
    `    ${msg(m.wouldRun, '"$*"')}`,
    '    return 0',
    '  fi',
    `  ${msg(m.running, '"$(shown "$@")"')}`,
    '  "$@"',
    '}',
    '',
    '# Disable a repository file that points to the enterprise repository.',
    'disable_enterprise() {',
    '  local f="$1"',
    '  if [ ! -f "$f" ] || ! grep -q "enterprise.proxmox.com" "$f"; then return 0; fi',
    '  case "$f" in',
    `    *.sources) if ! grep -q '^Enabled: no' "$f"; then put_file "$f" < <(cat "$f"; echo 'Enabled: no'); fi ;;`,
    `    *.list) put_file "$f" < <(sed 's/^deb/# deb/' "$f") ;;`,
    '  esac',
    '}',
    '',
    '# Collect hosts missing from /etc/hosts; add_hosts writes them in one change.',
    "HOSTS_ADD=''",
    'ensure_host() {',
    '  local ip="$1" fqdn="$2" short="$3" current',
    `  current="$(awk -v f="$fqdn" '$1 !~ /^#/ { for (i = 2; i <= NF; i++) if ($i == f) { print $1; exit } }' /etc/hosts)"`,
    '  if [ "$current" = "$ip" ]; then return 0; fi',
    '  if [ -n "$current" ]; then',
    `    ${msg(m.hostDiffers, '"$fqdn"')}`,
    '    return 0',
    '  fi',
    `  HOSTS_ADD="$HOSTS_ADD$(printf '%s  %s %s' "$ip" "$fqdn" "$short")"$'\\n'`,
    '}',
    'add_hosts() {',
    '  if [ -z "$HOSTS_ADD" ]; then',
    `    ${msg(m.unchanged, '/etc/hosts')}`,
    '    return 0',
    '  fi',
    `  put_file /etc/hosts < <(cat /etc/hosts; printf '%s' "$HOSTS_ADD")`,
    '}',
  ];

  // ------------------------------------------------------------------ checks
  out.push(
    ...section(t.sections.checks),
    'if [ "$APPLY" -eq 1 ] && [ "$(id -u)" -ne 0 ]; then',
    `  fail ${sq(m.needRoot)}`,
    'fi',
    'if [ "$FORCE" -eq 0 ]; then',
    `  command -v pveversion >/dev/null 2>&1 || fail ${sq(m.notPve)}`,
    `  [ "$(hostname -s)" = "$HOST" ] || fail ${sq(m.wrongHost)} "$HOST" "$(hostname -s)"`,
    `  grep -q "pve-manager/$PVE\\." <<< "$(pveversion)" || fail ${sq(m.wrongVersion)} "$PVE" "$(pveversion)"`,
    'fi',
    'if [ "$APPLY" -eq 1 ]; then',
    `  ${msg(m.modeApply)}`,
    'else',
    `  ${msg(m.modeDry)}`,
    'fi',
  );

  // ------------------------------------------------------------------ dns
  // First, as the packages below come over names. The installer wrote the server of that day.
  const dns = config.network.addressing.dnsServer;
  out.push(
    ...section(t.sections.dns),
    `DNS=${sq(dns)}`,
    'if [ -L /etc/resolv.conf ]; then',
    '  # A program such as resolvconf writes it: a file in its place would not last.',
    `  if grep -qxF "$DNS" <<< "$(awk '$1 == "nameserver" { print $2 }' /etc/resolv.conf)"; then ${msg(m.dnsRight, '"$DNS"')}; else ${msg(m.dnsManaged, '"$DNS"')}; fi`,
    'else',
    '  # The first one is replaced; others and the search domain stay.',
    `  put_file /etc/resolv.conf < <(cat /etc/resolv.conf 2>/dev/null | awk -v ip="$DNS" '$1 == "nameserver" { if (!n++) { print "nameserver " ip; next } if ($2 == ip) next } { print } END { if (!n) print "nameserver " ip }')`,
    'fi',
  );

  // ------------------------------------------------------------------ time
  const time = timeServers(config);
  if (time.length > 0) {
    covers.push('repos.time-servers');
    out.push(
      ...section(t.sections.time),
      `if [ ! -f ${TIME_FILE} ] && ${asksAlready(config)}; then`,
      `  ${msg(m.timeRight)}`,
      'else',
      ...heredoc(TIME_FILE, timeSources(config)),
      'fi',
      `if pending ${TIME_FILE}; then run chronyc reload sources || ${msg(m.timeLater)}; fi`,
    );
  } else
    out.push(
      '# Time servers of an earlier plan.',
      `if [ -f ${TIME_FILE} ]; then`,
      ...section(t.sections.time).slice(2),
      `  PENDING+=(${TIME_FILE})`,
      `  run rm -f ${TIME_FILE}`,
      `  run chronyc reload sources || ${msg(m.timeLater)}`,
      'fi',
    );

  // ------------------------------------------------------------------ repos
  out.push(...section(t.sections.repos));
  if (config.backup.repository === 'no-subscription') {
    covers.push('repos.configure');
    const suite = pve === 9 ? 'trixie' : 'bookworm';
    out.push('BEFORE=${#PENDING[@]}');
    if (pve === 9) {
      const [pveRepo, cephRepo] = pve9RepoFiles(ceph ? cephRelease(config) : null);
      out.push(
        ...heredoc(pveRepo!.path, pveRepo!.content),
        `disable_enterprise ${SOURCES}/pve-enterprise.sources`,
      );
      // A server that runs Ceph keeps its source: another release there would upgrade it.
      if (cephRepo)
        out.push(
          'if ! dpkg -s ceph-mon >/dev/null 2>&1; then',
          ...heredoc(cephRepo.path, cephRepo.content),
          'fi',
        );
      else out.push(`disable_enterprise ${SOURCES}/ceph.sources`);
    } else {
      out.push(
        `disable_enterprise ${SOURCES}/pve-enterprise.list`,
        ...heredoc(
          `${SOURCES}/pve-no-subscription.list`,
          `deb http://download.proxmox.com/debian/pve ${suite} pve-no-subscription`,
        ),
      );
      if (ceph)
        out.push(
          'if ! dpkg -s ceph-mon >/dev/null 2>&1; then',
          ...heredoc(
            `${SOURCES}/ceph.list`,
            `deb http://download.proxmox.com/debian/ceph-${cephRelease(config)} ${suite} no-subscription`,
          ),
          'fi',
        );
      else out.push(`disable_enterprise ${SOURCES}/ceph.list`);
    }
    out.push('if [ "${#PENDING[@]}" -gt "$BEFORE" ]; then run apt-get update; fi');
  } else {
    covers.push('repos.configure');
    out.push(
      `if command -v pvesubscription >/dev/null 2>&1 && grep -qi '^status: *active' <<< "$(pvesubscription get 2>/dev/null)"; then`,
      `  ${msg(m.subscriptionActive)}`,
      'elif [ "$APPLY" -eq 0 ] || [ "$YES" -eq 1 ]; then',
      `  ${msg(m.subscription)}`,
      'else',
      "  KEY=''",
      `  question secret ${sq(t.askKey)} || true`,
      '  KEY="$REPLY"',
      `  if [ -n "$KEY" ]; then SECRETS+=("$KEY"); run pvesubscription set "$KEY" || KEY=''; fi`,
      `  if [ -z "$KEY" ]; then ${msg(m.subscription)}; fi`,
      'fi',
    );
  }

  // ------------------------------------------------------------------ updates
  // Before the network changes: the installer's simple network reaches the repositories.
  covers.push('repos.upgrade');
  out.push(
    ...section(t.sections.upgrade),
    'if ! command -v apt-get >/dev/null 2>&1; then UPDATES=0; else',
    `  if [ "$APPLY" -eq 1 ]; then run apt-get update || ${msg(m.updateFailed)}; fi`,
    `  UPDATES="$(apt-get -s full-upgrade 2>/dev/null | grep -c '^Inst ' || true)"`,
    'fi',
    'if [ "$UPDATES" -eq 0 ]; then',
    `  ${msg(m.upToDate)}`,
    'elif [ "$APPLY" -eq 0 ]; then',
    '  OPEN_UPDATES=1',
    `  ${msg(m.wouldRun, sq('apt-get full-upgrade'))}`,
    'elif [ "$UPGRADE" -eq 0 ] && [ "$YES" -eq 1 ] && grep -q " running " <<< "$(qm list 2>/dev/null; pct list 2>/dev/null)"; then',
    '  OPEN_UPDATES=1',
    `  ${msg(m.upgradeGuests)}`,
    `elif [ "$UPGRADE" -eq 1 ] || confirm "$(${msg(m.askUpgrade, '"$UPDATES"')})"; then`,
    '  if [ -n "${STRATAPROX_ASK:-}" ]; then',
    '    # Nobody sits at a terminal: changed settings files stay as they are.',
    '    run apt-get -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold full-upgrade',
    '  elif [ "$YES" -eq 1 ]; then run apt-get -y full-upgrade; else run apt-get full-upgrade; fi',
    'else',
    '  OPEN_UPDATES=1',
    `  ${msg(m.upgradeHint)}`,
    'fi',
  );

  // ------------------------------------------------------------------ helpers
  // Neither is needed to run, so one that fails stops nothing.
  const { lldp } = config.network;
  if (lldp) covers.push('features.lldp');
  out.push(
    ...section(t.sections.tools),
    'install_tool() {',
    '  if dpkg -s "$1" >/dev/null 2>&1; then',
    `    ${msg(m.toolThere, '"$1"')}`,
    '    return 0',
    '  fi',
    `  run apt-get install -y "$1" </dev/null || ${msg(m.toolFailed, '"$1"')}`,
    '}',
    '# The management controller of the server (iDRAC, iLO, IPMI), where there is one.',
    'if [ -e "${STRATAPROX_ROOT:-}/dev/ipmi0" ]; then',
    '  install_tool ipmitool',
    'else',
    `  ${msg(m.noController)}`,
    'fi',
    ...(lldp ? ['install_tool lldpd'] : []),
  );

  // ------------------------------------------------------------------ hosts
  if (cluster) {
    covers.push('network.hosts');
    out.push(...section(t.sections.hosts));
    for (const n of allNodes(config)) {
      const ip = roleIp(plan, 'management', n);
      if (ip) out.push(`ensure_host ${sq(ip)} ${sq(n.fqdn)} ${sq(n.hostname)}`);
    }
    out.push('add_hosts');
  }

  // ------------------------------------------------------------------ iommu
  if (passthroughServers(config).includes(node.index)) {
    covers.push('features.iommu');
    out.push(
      ...section(t.sections.iommu),
      ...heredoc(VFIO_FILE, 'vfio\nvfio_iommu_type1\nvfio_pci'),
      `if pending ${VFIO_FILE}; then`,
      '  run update-initramfs -u -k all',
      '  REBOOT=1',
      'fi',
      'if [ -d /sys/kernel/iommu_groups ] && [ -z "$(ls /sys/kernel/iommu_groups)" ]; then',
      `  ${msg(m.noIommu)}`,
      'fi',
    );
  }

  // ------------------------------------------------------------------ network cards
  // The network file names the cards; written before they exist, it would cut the server off.
  const own = planForNode(config, node.index, plan);
  const nics = own.nics;
  const mgmtLink = own.assignments.find((a) => a.role === 'management')?.link;
  const mgmtPorts = (own.links.find((l) => l.name === mgmtLink)?.members ?? []).map((m) => m.name);
  covers.push('network.pinning');
  const differ = [
    `${msg(m.nicsMissing, '"${MISSING[*]}"')}`,
    `if [ -n "$CARDS" ]; then printf '%s\\n' "$CARDS" | while read -r S C; do`,
    `  printf '    %s  %s  %s Mb/s\\n' "$C" "$(cat "$SYSNET/$C/address" 2>/dev/null || true)" "$S"`,
    'done; fi',
    msg(m.nicsDiffer),
  ];
  out.push(
    ...section(t.sections.nics),
    '# Fastest speed a card supports in Mb/s, 0 if it does not say.',
    'max_speed() {',
    '  local v',
    `  v="$(ethtool "$1" 2>/dev/null | sed -n '/Supported link modes/,/Supported pause/p' | grep -oE '[0-9]+base' | tr -dc '0-9\\n' | sort -n | tail -n 1 || true)"`,
    '  echo "${v:-0}"',
    '}',
    `WANT=(${nics.map((n) => `${n.name}:${n.gbps * 1000}`).join(' ')})`,
    'MISSING=()',
    'for w in "${WANT[@]}"; do [ -e "$SYSNET/${w%%:*}" ] || MISSING+=("${w%%:*}"); done',
    '# "<speed> <name>" of every physical card, slowest first, as the plan orders them.',
    'CARDS="$(for d in "$SYSNET"/*; do',
    '  if [ -e "$d/device" ]; then echo "$(max_speed "${d##*/}") ${d##*/}"; fi',
    'done | sort -k1,1n -k2,2V)"',
    'NICS_OK=1',
    'if [ "${#MISSING[@]}" -eq 0 ]; then',
    `  ${msg(m.nicsFound, '"${#WANT[@]}"')}`,
    '  for w in "${WANT[@]}"; do',
    '    S="$(max_speed "${w%%:*}")"',
    '    if [ "$S" -ne 0 ] && [ "$S" -lt "${w##*:}" ]; then',
    '      NICS_OK=0',
    `      ${msg(m.nicSpeed, '"${w%%:*}"', '"$S"', '"${w##*:}"')}`,
    '    fi',
    '  done',
    'else',
    '  NICS_OK=0',
    ...(pve === 9 && nics.every((n) => n.name === n.slot)
      ? [
          '  # As many cards as planned, each at least as fast: slowest to fastest, each gets its name.',
          '  # Virtual cards state no speed: then the order of their names counts.',
          '  FIT=1 KNOWN=0 i=0',
          `  if grep -qE '^[1-9]' <<< "$CARDS"; then KNOWN=1; fi`,
          `  for S in $(printf '%s\\n' "$CARDS" | cut -d' ' -f1); do`,
          '    W="${WANT[$i]:-none:999999999}"',
          '    if [ "${W%%:*}" = none ] || { [ "$KNOWN" -eq 1 ] && [ "$S" -lt "${W##*:}" ]; }; then FIT=0; fi',
          '    i=$((i + 1))',
          '  done',
          '  if [ "${#MISSING[@]}" -eq "${#WANT[@]}" ] && [ "$i" -eq "${#WANT[@]}" ] && [ "$FIT" -eq 1 ]; then',
          '    i=0',
          '    PIN=()',
          "    for C in $(printf '%s\\n' \"$CARDS\" | cut -d' ' -f2); do",
          '      PIN+=("$C:${WANT[$i]%%:*}")',
          '      i=$((i + 1))',
          '    done',
          '    # Planned like this, so no problem: what a dry run would change, or what is asked next.',
          `    MARK='~'; if [ "$APPLY" -eq 1 ]; then MARK=i; fi`,
          `    if [ "$KNOWN" -eq 1 ]; then ${msg(m.nicMap, '"$MARK"')}; else ${msg(m.nicMapOrder, '"$MARK"')}; fi`,
          "    NAMES=''",
          `    for p in "\${PIN[@]}"; do`,
          '      C="${p%%:*}"',
          `      S="$(awk -v c="$C" '$2 == c && $1 > 0 { print ", " $1 " Mb/s" }' <<< "$CARDS")"`,
          `      printf '  %s -> %s (%s%s)\\n' "$C" "\${p##*:}" "$(cat "$SYSNET/$C/address" 2>/dev/null || echo '?')" "$S"`,
          '      NAMES="${NAMES:+$NAMES, }$C → ${p##*:}"',
          '    done',
          `    if [ "$APPLY" -eq 0 ] || confirm "$(msg ${sq(m.askPin)} "$NAMES")"; then`,
          '      for p in "${PIN[@]}"; do',
          '        run pve-network-interface-pinning generate --interface "${p%%:*}" --target-name "${p##*:}"',
          '      done',
          '      PINNED=1 REBOOT=1',
          '    else',
          '      OPEN_NETWORK=1',
          `      ${msg(m.namesLater)}`,
          '    fi',
          '  else',
          ...differ.map((l) => `    ${l}`),
          '  fi',
        ]
      : differ.map((l) => `  ${l}`)),
    'fi',
  );

  // ------------------------------------------------------------------ network
  covers.push('network.deploy');
  out.push(
    ...section(t.sections.network),
    '# The cards behind an interface: the ports of a bridge, bond or VLAN.',
    'cards_of() {',
    '  local l',
    '  if [ -e "$SYSNET/$1/device" ]; then echo "$1"; return 0; fi',
    '  for l in "$SYSNET/$1"/lower_*; do if [ -e "$l" ]; then cards_of "${l##*/lower_}"; fi; done',
    '}',
    '# The plan may put management on another card than the one that reaches this server now.',
    'NETOLD="${STRATAPROX_RUN:-/run}/strataprox-interfaces"',
    `GATEWAY=${sq(config.network.addressing.gateway)}`,
    '# The new network, with a way back: a timer puts the old one in place again, also when this',
    '# session is cut. It is stopped once the gateway answers, or somebody says so.',
    'reload_network() {',
    '  local i',
    `  systemctl stop ${NETBACK}.timer 2>/dev/null || true`,
    `  if ! run systemd-run --unit=${NETBACK} --on-active=${DEFAULT_SAFETY_MINUTES}min --collect /bin/sh -c "cp $NETOLD /etc/network/interfaces && ifreload -a"; then fail ${sq(m.noTimer)}; fi`,
    `  ${msg(m.wayBack, sq(String(DEFAULT_SAFETY_MINUTES)))}`,
    `  run ifreload -a || ${msg(m.reloadErrors)}`,
    '  for i in 1 2 3 4 5 6 7 8 9 10; do',
    '    if ping -c 1 -W 2 "$GATEWAY" >/dev/null 2>&1; then',
    `      systemctl stop ${NETBACK}.timer`,
    '      rm -f "$NETOLD"',
    `      ${msg(m.networkWorks, '"$GATEWAY"')}`,
    '      return 0',
    '    fi',
    '    sleep 2',
    '  done',
    `  ${msg(m.noGateway, '"$GATEWAY"')}`,
    '  # Not answered by --yes.',
    `  if [ "$YES" -eq 0 ] && confirm ${sq(m.askKeep)}; then`,
    `    systemctl stop ${NETBACK}.timer`,
    '    rm -f "$NETOLD"',
    '    return 0',
    '  fi',
    `  systemctl stop ${NETBACK}.timer`,
    '  cp "$NETOLD" /etc/network/interfaces',
    '  rm -f "$NETOLD"',
    '  run ifreload -a || true',
    `  fail ${sq(m.networkBack)}`,
    '}',
    'MGMT_OK=1',
    `MGMT=(${mgmtPorts.join(' ')})`,
    `VIA="$(ip -4 route show default 2>/dev/null | awk '{ for (i = 1; i < NF; i++) if ($i == "dev") { print $(i + 1); exit } }' || true)"`,
    'if [ "$FORCE" -eq 0 ] && [ "$NICS_OK" -eq 1 ] && [ "${#MGMT[@]}" -gt 0 ] && [ -n "$VIA" ]; then',
    '  NOW="$(cards_of "$VIA" | sort -u | tr \'\\n\' \' \')"',
    '  if [ -n "$NOW" ]; then',
    '    MGMT_OK=0',
    '    for w in "${MGMT[@]}"; do case " $NOW" in *" $w "*) MGMT_OK=1 ;; esac; done',
    '  fi',
    '  if [ "$MGMT_OK" -eq 0 ]; then',
    `    ${msg(m.mgmtMoves, '"${NOW% }"', '"${MGMT[*]}"')}`,
    '    # Not answered by --yes: a wrong cable cuts the server off.',
    `    if [ "$APPLY" -eq 1 ] && [ "$YES" -eq 0 ] && confirm ${sq(m.askMgmt)}; then MGMT_OK=1; fi`,
    '  fi',
    'fi',
    'if [ "$APPLY" -eq 1 ] && [ "$MGMT_OK" -eq 0 ]; then',
    '  OPEN_NETWORK=1',
    `  ${msg(m.mgmtSkipped)}`,
    'elif [ "$APPLY" -eq 1 ] && [ "$NICS_OK" -eq 0 ] && { [ "$FORCE" -eq 0 ] || [ "$PINNED" -eq 1 ]; }; then',
    `  if [ "$PINNED" -eq 1 ]; then OPEN_NETWORK=1; ${msg(m.networkAfterReboot)}`,
    `  elif [ "$OPEN_NETWORK" -eq 1 ]; then ${msg(m.networkNeedsNames)}`,
    `  else ${msg(m.networkSkipped)}; fi`,
    'else',
    '  # What runs now, until it is reloaded: gone after a restart, which loads the new file anyway.',
    '  if [ "$APPLY" -eq 1 ] && [ ! -e "$NETOLD" ] && [ -f /etc/network/interfaces ]; then cp /etc/network/interfaces "$NETOLD"; fi',
    ...heredoc('/etc/network/interfaces', renderInterfaces(config, plan, node, locale)),
    'fi',
    'if [ -e "$NETOLD" ] && cmp -s "$NETOLD" /etc/network/interfaces; then rm -f "$NETOLD"; fi',
    '# Written before but never loaded: refused then, and the server has not restarted since.',
    'if [ "$APPLY" -eq 0 ] && { pending /etc/network/interfaces || [ -e "$NETOLD" ]; }; then',
    '  OPEN_NETWORK=1',
    `  ${msg(m.wouldRun, sq('ifreload -a'))}`,
    'elif [ "$APPLY" -eq 1 ] && [ -e "$NETOLD" ]; then',
    '  # A file with a mistake in it is never loaded. The check also fails for mere remarks, such as',
    '  # the one about "bridge-fd 0", which Proxmox VE itself writes into every bridge.',
    '  CHECK=0 SAID=',
    '  SAID="$(ifreload -a -s 2>&1)" || CHECK=$?',
    `  REMARKS="$(grep -E '^warning: ' <<< "$SAID" | grep -vE 'bridge-fd: value of out range "0"' || true)"`,
    `  ERRORS="$(grep -vE '^(warning: .*|[[:space:]]*)$' <<< "$SAID" || true)"`,
    '  if [ "$CHECK" -ne 0 ] && { [ -z "$SAID" ] || [ -n "$ERRORS" ]; }; then',
    `    printf '%s\\n' "$SAID"`,
    '    cp "$NETOLD" /etc/network/interfaces',
    '    rm -f "$NETOLD"',
    `    fail ${sq(m.networkMistake)}`,
    '  else',
    '    if [ -n "$REMARKS" ]; then',
    `      ${msg(m.networkRemarks)}`,
    `      printf '%s\\n' "$REMARKS" | sed 's/^/  /'`,
    '    fi',
    '    if [ -n "${SSH_CONNECTION:-}" ]; then',
    `      ${msg(m.sshWarning)}`,
    '    fi',
    `    if confirm ${sq(m.askReload)}; then`,
    '      reload_network',
    '    else',
    '      OPEN_NETWORK=1',
    `      ${msg(m.reloadLater)}`,
    '    fi',
    '  fi',
    'fi',
  );

  // ------------------------------------------------------------------ frr (PVE 8 mesh)
  const frr = pve === 8 ? renderFrr(plan, node, config, locale) : null;
  if (frr) {
    covers.push('network.mesh');
    out.push(
      ...section(t.sections.frr),
      'RESTART_FRR=0',
      'if ! dpkg -s frr >/dev/null 2>&1; then run apt-get install -y frr; fi',
      ...heredoc('/etc/frr/frr.conf', frr.frrConf),
      `if ! grep -q '^${frr.daemon}=yes' /etc/frr/daemons 2>/dev/null; then`,
      `  run ${frr.daemonsCommand}`,
      '  RESTART_FRR=1',
      'fi',
      'if pending /etc/frr/frr.conf || [ "$RESTART_FRR" -eq 1 ]; then run systemctl restart frr; fi',
    );
  }

  // ------------------------------------------------------------------ result
  out.push(
    ...section(t.sections.done),
    'if [ "${#PENDING[@]}" -eq 0 ] && [ "$OPEN_UPDATES$OPEN_NETWORK" != 00 ]; then',
    `  ${msg(m.settled)}`,
    'elif [ "${#PENDING[@]}" -eq 0 ]; then',
    `  ${msg(m.nothingChanged)}`,
    'elif [ "$APPLY" -eq 1 ]; then',
    `  ${msg(m.changed, '"${PENDING[*]}"')}`,
    `  ${msg(m.tick)}`,
    'else',
    `  ${msg(m.modeDry)}`,
    'fi',
    '# A newer kernel than the running one, fixed names or the vfio modules need a reboot.',
    'NEWEST="$(ls -v /lib/modules 2>/dev/null | tail -n 1 || true)"',
    'if [ -n "$NEWEST" ] && [ "$NEWEST" != "$(uname -r)" ]; then REBOOT=1; fi',
    'if [ "$REBOOT" -eq 1 ]; then',
    `  ${msg(m.reboot)}`,
    `  if [ "$PINNED" -eq 1 ]; then ${msg(m.runAgain)}; fi`,
    `  if [ "$APPLY" -eq 1 ] && [ "$YES" -eq 0 ] && confirm "$(msg ${sq(m.askReboot)} "$HOST")"; then`,
    '    # The service reboots once the script has ended, so its result is kept.',
    '    if [ -n "${STRATAPROX_ASK:-}" ]; then : >"$STRATAPROX_ASK/reboot"; else run reboot; fi',
    '    # Restarting loads the network, or the next run writes it.',
    '    OPEN_NETWORK=0',
    '  else',
    '    OPEN_RESTART=1',
    '  fi',
    'fi',
    '# With changes to come, a dry run has said enough.',
    'if [ "$APPLY" -eq 1 ] || [ "${#PENDING[@]}" -eq 0 ]; then',
    '  OPEN=',
    `  if [ "$OPEN_UPDATES" -eq 1 ]; then OPEN=${sq(m.open.updates)}; fi`,
    `  if [ "$OPEN_NETWORK" -eq 1 ]; then OPEN="\${OPEN:+$OPEN, }"${sq(m.open.network)}; fi`,
    `  if [ "$OPEN_RESTART" -eq 1 ]; then OPEN="\${OPEN:+$OPEN, }"${sq(m.open.restart)}; fi`,
    `  if [ -n "$OPEN" ]; then ${msg(m.stillOpen, '"$OPEN"')}; fi`,
    'fi',
  );

  return { filename, code: out.join('\n') + '\n', covers };
}

import { osdFlags } from './hardening.ts';
import { cephStorage, hasCeph } from '../model/extraStorage.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ServerDisk, ServerFacts } from '../model/serverFacts.ts';
import { osdLayout } from './cephCapacity.ts';
import { CLUSTER_FW_PATH, renderClusterFw } from './firewall.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp, roleSubnet } from './networkRenderer.ts';
import { NOTIFY_CFG, NOTIFY_TARGET, renderNotifications } from './notifications.ts';
import { sq, type SetupScript } from './setupScript.ts';

/**
 * Cluster & storage script (PLAN.md v1.5 item 4), run once on the first server.
 *
 * Like the setup script it only shows what it would do; `--apply` does it. It creates the
 * cluster, sets the migration network and HA shutdown policy, lists the join command for
 * every server still missing and stops until they have joined; then it installs and sets
 * up Ceph (monitors, a manager, OSDs, the pool). OSDs go only on disks the collector saw as
 * free, found again by serial number, checked to be still empty, and each one is asked for.
 * Running it again changes nothing that is already as planned.
 *
 * Since v1.8 it also writes the day-2 setup (PLAN.md v1.8 item 3): the firewall file, still
 * switched off and never over a file that differs; the admins group with its ACL and the
 * admin users, without passwords; and, for mail, the notification target and matchers,
 * without the SMTP password. What needs a secret is listed at the end as still to do.
 */

export const CLUSTER_SCRIPT_FILENAME = 'strataprox-cluster.sh';
export const CEPH_POOL = 'vm-pool';

/** The Ceph pool of this plan: `vm-pool` for the main storage, else the extra storage's ID. */
const cephPool = (config: ProjectConfig) => cephStorage(config)?.id ?? CEPH_POOL;

export interface PlannedOsd {
  node: number;
  hostname: string;
  disk: ServerDisk;
}

const media = (d: ServerDisk): 'nvme' | 'ssd' | 'hdd' =>
  d.transport === 'nvme' || d.name.startsWith('nvme') ? 'nvme' : d.rotational ? 'hdd' : 'ssd';

/**
 * OSD disks per server: free disks of the planned type, as many as planned, in name order.
 * A server that was not read gets none (its OSDs stay manual).
 */
export function plannedOsds(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): PlannedOsd[] {
  if (!hasCeph(config)) return [];
  return allNodes(config).flatMap((n) => {
    const facts = servers[String(n.index)];
    if (!facts) return [];
    const layout = osdLayout(config, n.index);
    return facts.disks
      .filter((d) => !d.used && media(d) === layout.media)
      .slice(0, layout.osdsPerNode)
      .map((disk) => ({ node: n.index, hostname: n.hostname, disk }));
  });
}

export function renderClusterScript(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
): SetupScript | null {
  const isCluster = config.cluster.deployment === 'cluster';
  const ceph = hasCeph(config);
  if (!isCluster && !ceph) return null;
  const t = MESSAGES[locale].engine.clusterScript;
  const base = MESSAGES[locale].engine.script;
  const m = t.msg;
  const nodes = allNodes(config);
  const first = nodes[0]!;
  const file = CLUSTER_SCRIPT_FILENAME;
  const covers: string[] = [];
  const msg = (format: string, ...args: string[]) => ['msg', sq(format), ...args].join(' ');
  const section = (title: string) => ['', `# --- ${title}`, `section ${sq(title)}`];
  const corosync1 = plan.assignments.some((a) => a.role === 'corosync1');
  const links = (n: (typeof nodes)[number]) => {
    const l0 = roleIp(plan, 'corosync0', n);
    const l1 = corosync1 ? roleIp(plan, 'corosync1', n) : null;
    return `${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}`;
  };

  const out: string[] = [
    '#!/usr/bin/env bash',
    `# ${t.title(config.cluster.clusterName, first.hostname)}`,
    `# ${base.project(config.meta.name.replace(/\s+/g, ' '), config.meta.pveVersion)}`,
    '#',
    ...t.intro.map((l) => `# ${l}`),
    '#',
    `#   bash ${file}`,
    `#   bash ${file} --apply`,
    'set -euo pipefail',
    '',
    `FIRST=${sq(first.hostname)}`,
    `PVE=${sq(String(config.meta.pveVersion))}`,
    `CLUSTER=${sq(config.cluster.clusterName)}`,
    '# Management address of each planned server.',
    'addr() {',
    '  case "$1" in',
    ...nodes.map(
      (n) => `    ${n.hostname}) echo ${sq(roleIp(plan, 'management', n) ?? n.fqdn)} ;;`,
    ),
    '  esac',
    '}',
    `NODES=(${nodes.map((n) => n.hostname).join(' ')})`,
    'APPLY=0 FORCE=0 CHANGES=0',
    '',
    'usage() {',
    `  cat <<'STRATAPROX_USAGE'`,
    `${base.usage}: bash ${file} [--apply] [--force]`,
    `  --apply    ${t.options.apply}`,
    `  --force    ${base.options.force}`,
    'STRATAPROX_USAGE',
    '}',
    '',
    '# printf-style message: msg FORMAT [VALUE...]',
    `msg() { local f="$1"; shift; printf "$f\\n" "$@"; }`,
    `section() { printf '\\n== %s ==\\n' "$1"; }`,
    `fail() { msg "$@" >&2; exit 1; }`,
    'have() { command -v "$1" >/dev/null 2>&1; }',
    '',
    'for arg in "$@"; do',
    '  case "$arg" in',
    '    --apply) APPLY=1 ;;',
    '    --force) FORCE=1 ;;',
    '    -h | --help) usage; exit 0 ;;',
    `    *) msg ${sq(base.msg.unknownOption)} "$arg" >&2; usage >&2; exit 2 ;;`,
    '  esac',
    'done',
    '',
    '# confirm FORMAT [VALUE...]: ask yes/no, always (it guards creating an OSD).',
    'confirm() {',
    '  local q reply',
    '  q="$(msg "$@")"',
    `  read -r -p "$q ${base.ask} " reply || return 1`,
    `  [[ "$reply" =~ ^[${base.yes}] ]]`,
    '}',
    '',
    '# on NODE CMD...: read-only, also in a dry run; other servers over SSH.',
    'on() {',
    '  local node="$1"; shift',
    '  if [ "$node" = "$FIRST" ]; then "$@"; return; fi',
    '  ssh -o BatchMode=yes -o ConnectTimeout=10 "root@$(addr "$node")" "$(printf \'%q \' "$@")"',
    '}',
    '',
    '# run NODE CMD...: show it in a dry run, run it with --apply.',
    'run() {',
    '  local node="$1"; shift',
    '  CHANGES=$((CHANGES + 1))',
    '  if [ "$APPLY" -eq 0 ]; then',
    `    ${msg(m.wouldRun, '"$node"', '"$*"')}`,
    '    return 0',
    '  fi',
    `  ${msg(m.running, '"$node"', '"$*"')}`,
    '  if [ "$node" = "$FIRST" ]; then "$@"; return; fi',
    '  ssh -t -o ConnectTimeout=10 "root@$(addr "$node")" "$(printf \'%q \' "$@")"',
    '}',
    '',
    '# put FILE: write stdin to FILE in /etc/pve (shared by the cluster); never over a file',
    '# that differs, which is shown instead.',
    'put() {',
    '  local f="${STRATAPROX_ROOT:-}$1" new',
    '  new="$(cat)"',
    '  if [ -e "$f" ]; then',
    '    if [ "$(cat "$f")" = "$new" ]; then',
    `      ${msg(m.fileSame, '"$1"')}`,
    '    else',
    `      ${msg(m.fileDiffers, '"$1"')}`,
    '      diff -u "$f" <(printf \'%s\\n\' "$new") || true',
    '    fi',
    '    return 0',
    '  fi',
    '  CHANGES=$((CHANGES + 1))',
    '  if [ "$APPLY" -eq 0 ]; then',
    `    ${msg(m.wouldWrite, '"$1"')}`,
    '    return 0',
    '  fi',
    `  ${msg(m.writing, '"$1"')}`,
    '  mkdir -p "$(dirname "$f")"',
    '  printf \'%s\\n\' "$new" >"$f"',
    '}',
    '',
    '# append FILE HEADER: add stdin to the end of FILE unless the line HEADER is in it.',
    'append() {',
    '  local f="${STRATAPROX_ROOT:-}$1" new',
    '  new="$(cat)"',
    '  if [ -e "$f" ] && grep -qxF "$2" "$f"; then',
    `    ${msg(m.entryExists, '"$2"', '"$1"')}`,
    '    return 0',
    '  fi',
    '  CHANGES=$((CHANGES + 1))',
    '  if [ "$APPLY" -eq 0 ]; then',
    `    ${msg(m.wouldAppend, '"$2"', '"$1"')}`,
    '    return 0',
    '  fi',
    `  ${msg(m.appending, '"$2"', '"$1"')}`,
    '  mkdir -p "$(dirname "$f")"',
    '  { [ -s "$f" ] && echo; printf \'%s\\n\' "$new"; } >>"$f"',
    '}',
    '',
    '# json_has JSON PATTERN...: is there one object in the list that matches every pattern?',
    'json_has() {',
    '  local json="$1"; shift',
    "  local objs; objs=\"$(printf '%s' \"$json\" | tr -d ' \\n' | sed 's/},{/}\\n{/g')\"",
    '  for p in "$@"; do objs="$(printf \'%s\\n\' "$objs" | grep -F "$p" || true)"; done',
    '  [ -n "$objs" ]',
    '}',
    'LATER=()',
    '# Whatever needs a secret is listed when the script ends, also when it stops early.',
    'show_later() {',
    '  [ "${#LATER[@]}" -gt 0 ] || return 0',
    `  ${msg(m.later)}`,
    '  for l in "${LATER[@]}"; do printf \'  %s\\n\' "$l"; done',
    '}',
    'trap show_later EXIT',
  ];

  // ------------------------------------------------------------------ checks
  out.push(
    ...section(base.sections.checks),
    'if [ "$APPLY" -eq 1 ] && [ "$(id -u)" -ne 0 ]; then',
    `  fail ${sq(m.needRoot)}`,
    'fi',
    'if [ "$FORCE" -eq 0 ]; then',
    `  have pveversion || fail ${sq(base.msg.notPve)}`,
    `  [ "$(hostname -s)" = "$FIRST" ] || fail ${sq(base.msg.wrongHost)} "$FIRST" "$(hostname -s)"`,
    `  pveversion | grep -q "pve-manager/$PVE\\." || fail ${sq(base.msg.wrongVersion)} "$PVE" "$(pveversion)"`,
    'fi',
    'if [ "$APPLY" -eq 1 ]; then',
    `  ${msg(base.msg.modeApply)}`,
    'else',
    `  ${msg(base.msg.modeDry)}`,
    'fi',
  );

  if (isCluster) {
    // ---------------------------------------------------------------- cluster
    covers.push('cluster.create');
    out.push(
      ...section(t.sections.cluster),
      'if pvecm status >/dev/null 2>&1; then',
      `  NAME="$(pvecm status | awk -F': *' '/^Name:/ { print $2; exit }')"`,
      `  [ "$NAME" = "$CLUSTER" ] || fail ${sq(m.clusterOther)} "$NAME" "$CLUSTER"`,
      `  ${msg(m.clusterExists, '"$CLUSTER"')}`,
      'else',
      `  run "$FIRST" pvecm create "$CLUSTER"${links(first)}`,
      'fi',
    );

    // ---------------------------------------------------------------- options
    const migration = roleSubnet(plan, 'migration');
    const mgmt = roleSubnet(plan, 'management');
    const setMigration = migration && migration !== mgmt;
    if (setMigration || config.cluster.haRequired) {
      out.push(
        ...section(t.sections.options),
        `OPTS="$(pvesh get /cluster/options --output-format json 2>/dev/null | tr -d ' \\n' || true)"`,
      );
      if (setMigration) {
        covers.push('cluster.migration-net');
        out.push(
          `if [[ "$OPTS" == *'"network":"${migration}"'* ]]; then`,
          `  ${msg(m.optionSame, sq(`migration: secure,network=${migration}`))}`,
          'else',
          `  run "$FIRST" pvesh set /cluster/options --migration secure,network=${migration}`,
          'fi',
        );
      }
      if (config.cluster.haRequired) {
        covers.push('ha.policy');
        out.push(
          `if [[ "$OPTS" == *'"shutdown_policy":"migrate"'* ]]; then`,
          `  ${msg(m.optionSame, sq('ha: shutdown_policy=migrate'))}`,
          'else',
          '  run "$FIRST" pvesh set /cluster/options --ha shutdown_policy=migrate',
          'fi',
        );
      }
    }

    // ---------------------------------------------------------------- joins
    out.push(
      ...section(t.sections.joins),
      `JOINED=" $( (pvecm nodes 2>/dev/null || true) | awk '$1 ~ /^[0-9]+$/ { print $3 }' | tr '\\n' ' ')"`,
      'MISSING=()',
      'for n in "${NODES[@]}"; do',
      '  [ "$n" = "$FIRST" ] && continue',
      '  [[ "$JOINED" == *" $n "* ]] || MISSING+=("$n")',
      'done',
      'if [ "${#MISSING[@]}" -gt 0 ]; then',
      `  ${msg(m.joinsMissing, '"${MISSING[*]}"', '"$FIRST"')}`,
      '  for n in "${MISSING[@]}"; do',
      '    case "$n" in',
      ...nodes
        .slice(1)
        .map(
          (n) =>
            `      ${n.hostname}) ${msg(m.joinCommand, n.hostname, sq(`pvecm add ${roleIp(plan, 'management', first) ?? first.fqdn}${links(n)}`))} ;;`,
        ),
      '    esac',
      '  done',
      `  ${msg(m.runAgain)}`,
      '  exit 0',
      'fi',
      `${msg(m.allJoined, '"${#NODES[@]}"')}`,
    );
  }

  // ------------------------------------------------------------------ day 2 (v1.8 item 3)
  covers.push('security.firewall');
  out.push(
    ...section(t.sections.firewall),
    `put ${CLUSTER_FW_PATH} <<'STRATAPROX_FW'`,
    renderClusterFw(config, plan, locale).replace(/\n+$/, ''),
    'STRATAPROX_FW',
  );

  const { admins, realm } = config.security;
  const gc = MESSAGES[locale].engine.checklist['security.admins'].groupComment;
  covers.push('security.admins');
  out.push(
    ...section(t.sections.admins),
    'PVE_GROUPS="$(pveum group list --output-format json 2>/dev/null || true)"',
    `if json_has "$PVE_GROUPS" '"groupid":"admins"'; then`,
    `  ${msg(m.groupExists, 'admins')}`,
    'else',
    `  run "$FIRST" pveum group add admins --comment ${sq(gc)}`,
    'fi',
    'PVE_ACL="$(pveum acl list --output-format json 2>/dev/null || true)"',
    `if json_has "$PVE_ACL" '"ugid":"admins"' '"roleid":"Administrator"' '"path":"/"'; then`,
    `  ${msg(m.aclExists, 'admins')}`,
    'else',
    '  run "$FIRST" pveum acl modify / --groups admins --roles Administrator',
    'fi',
  );
  if (admins.length === 0) {
    out.push(msg(m.noAdmins));
  } else {
    out.push('PVE_USERS="$(pveum user list --output-format json 2>/dev/null || true)"');
    for (const name of admins) {
      const id = `${name}@${realm}`;
      out.push(
        `if json_has "$PVE_USERS" '"userid":"${id}"'; then`,
        `  ${msg(m.userExists, id)}`,
        'else',
        `  run "$FIRST" pveum user add ${id} --groups admins`,
        ...(realm === 'pve' ? [`  LATER+=(${sq(`pveum passwd ${id}`)})`] : []),
        'fi',
      );
    }
  }

  const notify =
    config.notifications.channel === 'smtp' ? renderNotifications(config, locale) : null;
  if (notify) {
    covers.push('alerts.target');
    out.push(
      ...section(t.sections.notifications),
      `append ${NOTIFY_CFG} ${sq(`smtp: ${NOTIFY_TARGET}`)} <<'STRATAPROX_NOTIFY'`,
      notify.cfg.replace(/\n+$/, ''),
      'STRATAPROX_NOTIFY',
      `LATER+=(${sq(t.later.smtpPassword(NOTIFY_TARGET))})`,
    );
  }

  if (ceph) {
    // ---------------------------------------------------------------- ceph
    covers.push('storage.ceph-install', 'storage.ceph-init', 'storage.ceph-osd');
    const repo = config.backup.repository === 'no-subscription' ? 'no-subscription' : 'enterprise';
    const pub = roleSubnet(plan, 'cephPublic');
    const cl = plan.assignments.some((a) => a.role === 'cephCluster')
      ? roleSubnet(plan, 'cephCluster')
      : null;
    const monNodes = nodes.slice(0, 3).map((n) => n.hostname);
    const cephPeers = nodes
      .slice(1)
      .map((n) => roleIp(plan, 'cephPublic', n))
      .filter((ip): ip is string => !!ip);
    out.push(
      ...section(t.sections.ceph),
      '# Ceph needs its network between all servers first (a PVE 9 mesh: the SDN fabric).',
      'UNREACHABLE=()',
      `for ip in ${cephPeers.join(' ')}; do`,
      '  ping -n -q -c 1 -W 2 "$ip" >/dev/null 2>&1 || UNREACHABLE+=("$ip")',
      'done',
      'if [ "${#UNREACHABLE[@]}" -gt 0 ]; then',
      `  ${msg(plan.mesh ? m.cephNetDownMesh : m.cephNetDown, '"${UNREACHABLE[*]}"')}`,
      '  exit 0',
      'fi',
      'for n in "${NODES[@]}"; do',
      '  if on "$n" dpkg -s ceph-mon >/dev/null 2>&1; then',
      `    ${msg(m.cephInstalled, '"$n"')}`,
      '  else',
      `    run "$n" pveceph install --repository ${repo}`,
      '  fi',
      'done',
      'if [ -e "${STRATAPROX_ROOT:-}/etc/pve/ceph.conf" ]; then',
      `  ${msg(m.cephInitDone)}`,
      'else',
      `  run "$FIRST" pveceph init --network ${pub}${cl && cl !== pub ? ` --cluster-network ${cl}` : ''}`,
      'fi',
      `MONS=" $(have ceph && ceph mon dump -f json 2>/dev/null | grep -o '"name":"[^"]*"' | cut -d'"' -f4 | tr '\\n' ' ' || true)"`,
      `for n in ${monNodes.join(' ')}; do`,
      '  if [[ "$MONS" == *" $n "* ]]; then',
      `    ${msg(m.monExists, '"$n"')}`,
      '  else',
      '    run "$n" pveceph mon create',
      '  fi',
      'done',
      `if have ceph && ceph mgr stat -f json 2>/dev/null | tr -d ' ' | grep -q '"available":true'; then`,
      `  ${msg(m.mgrExists)}`,
      'else',
      '  run "$FIRST" pveceph mgr create',
      'fi',
    );

    // ---------------------------------------------------------------- osds
    const osds = plannedOsds(config, servers);
    const unread = nodes.filter((n) => !servers[String(n.index)]).map((n) => n.hostname);
    out.push(
      ...section(t.sections.osds),
      '# osd NODE SERIAL NAME SIZE: create an OSD on a disk that is still empty, after asking.',
      'osd() {',
      '  local node="$1" serial="$2" name="$3" size="$4" dev parts fs',
      `  dev="$(on "$node" lsblk -dn -o NAME,SERIAL | awk -v s="$serial" -v n="$name" '(s != "" && $2 == s) || (s == "" && $1 == n) { print $1; exit }')" || true`,
      '  if [ -z "$dev" ]; then',
      `    ${msg(m.diskGone, '"$node"', '"$name"', '"$serial"')}`,
      '    return 0',
      '  fi',
      '  parts="$(on "$node" lsblk -n -o NAME "/dev/$dev" | tail -n +2)" || true',
      '  fs="$(on "$node" lsblk -dn -o FSTYPE "/dev/$dev")" || true',
      '  if [[ "$parts" == *ceph* ]]; then',
      `    ${msg(m.osdExists, '"$node"', '"$dev"')}`,
      '    return 0',
      '  fi',
      '  if [ -n "$parts" ] || [ -n "${fs// /}" ]; then',
      `    ${msg(m.diskHasData, '"$node"', '"$dev"')}`,
      '    return 0',
      '  fi',
      `  if [ "$APPLY" -eq 1 ] && ! confirm ${sq(m.askOsd)} "$node" "$dev" "$size"; then`,
      `    ${msg(m.osdSkipped)}`,
      '    return 0',
      '  fi',
      `  run "$node" pveceph osd create "/dev/$dev"${osdFlags(config)}`,
      '}',
      ...osds.map((o) =>
        [
          'osd',
          o.hostname,
          sq(o.disk.serial),
          sq(o.disk.name),
          sq(
            `${o.disk.model ? `${o.disk.model}, ` : ''}${(o.disk.sizeBytes / 1e12).toFixed(2)} TB`,
          ),
        ].join(' '),
      ),
      ...unread.map((h) => msg(m.noRead, h)),
      `if have ceph && ceph osd pool ls 2>/dev/null | grep -qx ${cephPool(config)}; then`,
      `  ${msg(m.poolExists, cephPool(config))}`,
      'else',
      `  run "$FIRST" pveceph pool create ${cephPool(config)} --size ${config.storage.ceph.replicas} --min_size 2 --add_storages`,
      'fi',
    );
  }

  // ------------------------------------------------------------------ result
  out.push(
    ...section(base.sections.done),
    'if [ "$CHANGES" -eq 0 ]; then',
    `  ${msg(base.msg.nothingChanged)}`,
    'elif [ "$APPLY" -eq 1 ]; then',
    `  ${msg(m.done)}`,
    'else',
    `  ${msg(base.msg.modeDry)}`,
    'fi',
    msg(m.manual),
  );

  return { filename: file, code: out.join('\n') + '\n', covers };
}

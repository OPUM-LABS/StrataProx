// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { firewallPlan } from './firewall.ts';
import {
  JOURNALD_CONF,
  JOURNALD_FILE,
  osdFlags,
  RSYSLOG_FILE,
  rsyslogConf,
  SSHD_CONF,
  SSHD_FILE,
} from './hardening.ts';
import { generateChecklist } from './checklistGenerator.ts';
import { PBS_SCRIPT_FILENAME } from './pbsScript.ts';

/** Questions of the cluster script that the app answers itself, from the backup server. */
export const PBS_SECRET_TAG = 'pbs-secret';
export const PBS_FINGERPRINT_TAG = 'pbs-fingerprint';
import { qdeviceSetupCommand } from '../model/derive.ts';
import { renderSdnCommands } from './sdnGenerator.ts';
import { zpoolCreate } from './storageCapacity.ts';
import {
  cephPoolName,
  cephStorage,
  disksOn,
  hasCeph,
  planStorages,
  storageDetails,
  storageNodes,
  type PlanStorage,
} from '../model/extraStorage.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ServerDisk, ServerFacts } from '../model/serverFacts.ts';
import { encryptionKeyLines, jobWaitsLines } from './oldKey.ts';
import { osdLayout, cephRelease } from './cephCapacity.ts';
import { jobCommand } from './backupJobs.ts';
import type { BackupJob } from '../model/schema.ts';
import {
  PBS_ID,
  pbsStorageId,
  plannedJobs,
  storageOfJob,
  storageTargets,
} from '../model/backupTargets.ts';
import { CLUSTER_FW_PATH, renderClusterFw } from './firewall.ts';
import { DEFAULT_SAFETY_MINUTES } from './netback.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import {
  allNodes,
  MESH_FABRIC,
  nextIdOption,
  roleIp,
  roleSubnet,
  sdnFabricCommands,
  type NodeInfo,
} from './networkRenderer.ts';
import {
  NOTIFY_CFG,
  NOTIFY_TARGET,
  failureMail,
  hearsFailures,
  hearsUpdates,
  mailLogin,
  mailServer,
  matchersOf,
  renderNotifications,
  targetOptions,
  targetsOf,
  type Target,
} from './notifications.ts';
import { GROUP_OF, OWN_REALM, peopleOf, rolesUsed, userId } from '../model/people.ts';
import { QUESTIONS, sq, type SetupScript } from './setupScript.ts';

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
 * admin users, whose first passwords it asks for; and the notifications by mail or Gotify, whose login or
 * token it asks for. What is left open is listed at the end as still to do.
 *
 * Since v1.25 it also lets the servers join over SSH, sets up the QDevice, SDN, ZFS pools
 * (disks as for the OSDs), NFS and SMB shares, the backup storage, key and job, the log
 * server, uploaded certificates and SSH with keys only. Values the plan does not have are
 * asked for; an empty answer leaves that part for later. Shared block storage (SAN) stays
 * manual: a mistake there hits the data of every server at once.
 */

export const CLUSTER_SCRIPT_FILENAME = 'strataprox-cluster.sh';
/** The same script for a single server, which has no cluster to create. */
export const STORAGE_SCRIPT_FILENAME = 'strataprox-storage.sh';
export const CEPH_POOL = 'vm-pool';

/** The Ceph pool of this plan: `vm-pool` for the main storage, else the extra storage's ID. */
const cephPool = (config: ProjectConfig) => cephPoolName(config) ?? CEPH_POOL;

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
/** As the disk's label gives it: TB from 1 TB on, GB below. */
const diskSize = (bytes: number) =>
  bytes >= 1e12 ? `${(bytes / 1e12).toFixed(2)} TB` : `${Math.round(bytes / 1e9)} GB`;

const diskLabel = (d: ServerDisk) => `${d.model ? `${d.model}, ` : ''}${diskSize(d.sizeBytes)}`;

export const plannedOsds = (
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): PlannedOsd[] => {
  const ceph = cephStorage(config);
  if (!ceph) return [];
  return allNodes(config).flatMap((n) =>
    (diskPlan(config, servers, n.index).get(ceph.id) ?? []).map((disk) => ({
      node: n.index,
      hostname: n.hostname,
      disk,
    })),
  );
};

/** The storages the script makes on empty disks of the servers: Ceph and every ZFS pool. */
export const poolsToMake = (config: ProjectConfig): PlanStorage[] =>
  planStorages(config).filter(
    (p) =>
      (p.kind === 'zfs-replication' || p.kind === 'local-zfs') && storageDetails(config, p).disks,
  );

/** Sizes a disk is sold as and has differ a little. */
const sizeFits = (d: ServerDisk, tb: number) => Math.abs(d.sizeBytes / 1e12 - tb) <= tb * 0.1;

/**
 * Which free disks of a server go to which storage, by its ID. Where only one wants a kind of
 * disk, it takes them in name order; where several do, their size tells them apart, and no disk
 * is given away twice.
 */
function diskPlan(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  node: number,
): Map<string, ServerDisk[]> {
  const ceph = cephStorage(config);
  const wants = [...(ceph ? [ceph] : []), ...poolsToMake(config)].flatMap((p) => {
    const set = disksOn(config, p, node);
    return set ? [{ id: p.id, set }] : [];
  });
  const free = (servers[String(node)]?.disks ?? []).filter((d) => !d.used);
  const taken = new Set<ServerDisk>();
  return new Map(
    wants.map(({ id, set }) => {
      const alone = wants.filter((w) => w.set.media === set.media).length === 1;
      const got = free
        .filter(
          (d) => !taken.has(d) && media(d) === set.media && (alone || sizeFits(d, set.sizeTb)),
        )
        .slice(0, set.disks);
      got.forEach((d) => taken.add(d));
      return [id, got];
    }),
  );
}

/**
 * What a server has besides the disks for its OSDs: some of the planned kind that were not empty
 * when it was read, and free ones of another kind. The script names them when OSDs are missing.
 */
export function otherOsdDisks(
  config: ProjectConfig,
  facts: ServerFacts,
  node: number,
): { notEmpty: ServerDisk[]; otherKind: ServerDisk[] } {
  const layout = osdLayout(config, node);
  return {
    notEmpty: facts.disks.filter((d) => d.used && media(d) === layout.media),
    otherKind: facts.disks.filter((d) => !d.used && media(d) !== layout.media),
  };
}

/** Disks of each server for one ZFS pool: free ones of the planned kind; only if there are enough. */
export function plannedZfsDisks(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  p: PlanStorage,
): Record<string, ServerDisk[]> {
  return Object.fromEntries(
    allNodes(config).flatMap((n) => {
      const free = diskPlan(config, servers, n.index).get(p.id) ?? [];
      const wanted = disksOn(config, p, n.index)?.disks;
      return wanted && free.length === wanted ? [[n.hostname, free]] : [];
    }),
  );
}

/**
 * The servers whose disks the script needs but does not know, as they were not read;
 * null when it creates no OSDs and no ZFS pools.
 */
export function disksToRead(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
): string[] | null {
  const pools = poolsToMake(config);
  if (!hasCeph(config) && pools.length === 0) return null;
  return allNodes(config)
    .filter((n) => hasCeph(config) || pools.some((p) => storageNodes(config, p).includes(n.index)))
    .filter((n) => !servers[String(n.index)])
    .map((n) => n.hostname);
}

/** The unit that switches the firewall off again when nobody confirms it. */
const FIREWALL_BACK = 'strataprox-firewall';
/** The question whether it stays on: the app shows how much time is left. */
export const FIREWALL_TAG = 'firewall';

const SECRET = /PASS|SECRET/i;

/** The lines of a step that are commands, not comments. */
const commandLines = (commands: string | undefined): string[] =>
  (commands ?? '').split('\n').filter((l) => l.trim() !== '' && !l.startsWith('#'));

/** What a server runs to join the cluster of the first one; `options` for the join itself. */
export function joinCommand(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: NodeInfo,
  options = '',
): string {
  const first = allNodes(config)[0]!;
  const to = roleIp(plan, 'management', first) ?? first.fqdn;
  return `pvecm add ${to}${options}${corosyncLinks(plan, node)}`;
}

function corosyncLinks(plan: NetworkPlan, node: NodeInfo): string {
  const l0 = roleIp(plan, 'corosync0', node);
  const l1 = plan.assignments.some((a) => a.role === 'corosync1')
    ? roleIp(plan, 'corosync1', node)
    : null;
  return `${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}`;
}

/** A line of output; `args` are shell words. */
const msg = (format: string, ...args: string[]) => ['msg', sq(format), ...args].join(' ');

export function renderClusterScript(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
  /**
   * From the app (PLAN.md v2.0 item 5): the host key of the QDevice witness, confirmed on the
   * page, once the witness takes the first server's key. Then the QDevice needs no password.
   */
  witnessKey = '',
): SetupScript {
  const isCluster = config.cluster.deployment === 'cluster';
  const ceph = hasCeph(config);
  const t = MESSAGES[locale].engine.clusterScript;
  const base = MESSAGES[locale].engine.script;
  const m = t.msg;
  const nodes = allNodes(config);
  const first = nodes[0]!;
  const file = isCluster ? CLUSTER_SCRIPT_FILENAME : STORAGE_SCRIPT_FILENAME;
  const covers: string[] = [];
  const section = (title: string) => ['', `# --- ${title}`, `section ${sq(title)}`];

  const out: string[] = [
    '#!/usr/bin/env bash',
    `# ${isCluster ? t.title(config.cluster.clusterName, first.hostname) : t.titleSingle(first.hostname)}`,
    `# ${base.project(config.meta.name.replace(/\s+/g, ' '), config.meta.pveVersion)}`,
    '#',
    ...(isCluster ? t.intro : t.introSingle).map((l) => `# ${l}`),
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
    ...QUESTIONS,
    '',
    '# confirm FORMAT [VALUE...]: ask yes/no, always. KIND=erase:NODE when disks of NODE are erased.',
    'confirm() {',
    '  local q',
    '  q="$(msg "$@")"',
    `  question "\${KIND:-confirm}" "$q ${base.ask}" || return 1`,
    `  [[ "$REPLY" =~ ^[${base.yes}] ]]`,
    '}',
    '',
    '# on NODE CMD...: read-only, also in a dry run; other servers over SSH.',
    'on() {',
    '  local node="$1"; shift',
    '  if [ "$node" = "$FIRST" ]; then "$@"; return; fi',
    '  ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 "root@$(addr "$node")" "$(printf \'%q \' "$@")" </dev/null',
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
    `  ${msg(m.running, '"$node"', '"$(shown "$@")"')}`,
    '  if [ "$node" = "$FIRST" ]; then "$@"; return; fi',
    '  # A terminal only for a person at one; the service has none.',
    '  ssh $([ -t 0 ] && echo -t) -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 "root@$(addr "$node")" "$(printf \'%q \' "$@")"',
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
    '# put_on NODE FILE: write stdin to FILE on one server; CHANGED=1 if it differed.',
    'put_on() {',
    '  local node="$1" f="${STRATAPROX_ROOT:-}$2" new',
    '  new="$(cat)"',
    '  CHANGED=0',
    '  if [ "$(on "$node" cat "$f" 2>/dev/null || true)" = "$new" ]; then',
    `    ${msg(m.fileSame, '"$node: $2"')}`,
    '    return 0',
    '  fi',
    '  CHANGED=1',
    '  CHANGES=$((CHANGES + 1))',
    '  if [ "$APPLY" -eq 0 ]; then',
    `    ${msg(m.wouldWrite, '"$node: $2"')}`,
    '    return 0',
    '  fi',
    `  ${msg(m.writing, '"$node: $2"')}`,
    '  on "$node" bash -c \'mkdir -p "$(dirname "$1")" && printf "%s\\n" "$2" >"$1"\' _ "$f" "$new"',
    '}',
    '',
    '# ask QUESTION [DEFAULT]: the answer in ANSWER; empty = later. KIND=secret for a password.',
    'ask() {',
    "  ANSWER=''",
    '  question "${KIND:-text}" "$1" || true',
    '  ANSWER="${REPLY:-${2:-}}"',
    '  if [[ "${KIND:-}" == secret* ]] && [ -n "$ANSWER" ]; then SECRETS+=("$ANSWER"); fi',
    '}',
    '# An address or a name with a dot, as a server or a storage needs it.',
    'is_host() { [[ "$1" =~ ^[A-Za-z0-9:.-]+$ && "$1" == *[.:]* ]]; }',
    '',
    '# storage_exists ID: is the storage set up already?',
    `storage_exists() { grep -qE "^[a-z]+: $1$" "\${STRATAPROX_ROOT:-}/etc/pve/storage.cfg" 2>/dev/null; }`,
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
    `  grep -q "pve-manager/$PVE\\." <<< "$(pveversion)" || fail ${sq(base.msg.wrongVersion)} "$PVE" "$(pveversion)"`,
    'fi',
    'if [ "$APPLY" -eq 1 ]; then',
    `  ${msg(base.msg.modeApply)}`,
    'else',
    `  ${msg(base.msg.modeDry)}`,
    'fi',
  );

  if (isCluster) {
    // ---------------------------------------------------------------- cluster
    covers.push('cluster.create', 'cluster.join');
    out.push(
      ...section(t.sections.cluster),
      'if pvecm status >/dev/null 2>&1; then',
      `  NAME="$(pvecm status | awk -F': *' '/^Name:/ && !n++ { print $2 }')"`,
      `  [ "$NAME" = "$CLUSTER" ] || fail ${sq(m.clusterOther)} "$NAME" "$CLUSTER"`,
      `  ${msg(m.clusterExists, '"$CLUSTER"')}`,
      'else',
      `  run "$FIRST" pvecm create "$CLUSTER"${corosyncLinks(plan, first)}`,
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
      'join_command() {',
      '  case "$1" in',
      ...nodes
        .slice(1)
        .map((n) => `    ${n.hostname}) echo ${sq(joinCommand(config, plan, n))} ;;`),
      '  esac',
      '}',
      '# What a joining server shows and asks to confirm.',
      'show_fingerprint() {',
      '  local f="${STRATAPROX_ROOT:-}/etc/pve/local/pveproxy-ssl.pem" fpr',
      '  [ -e "$f" ] || f="${STRATAPROX_ROOT:-}/etc/pve/local/pve-ssl.pem"',
      '  fpr="$(openssl x509 -noout -fingerprint -sha256 -in "$f" 2>/dev/null)" || return 0',
      `  ${msg(m.fingerprint, '"$FIRST"', '"${fpr#*=}"')}`,
      '}',
      'LEFT=()',
      '# In the StrataProx app the servers join by a step of their own.',
      'if [ -n "${STRATAPROX_ASK:-}" ] && [ "${#MISSING[@]}" -gt 0 ]; then',
      `  ${msg(m.joinsApp, '"${MISSING[*]}"')}`,
      '  exit 0',
      'fi',
      'for n in ${MISSING[@]+"${MISSING[@]}"}; do',
      '  if [ "$APPLY" -eq 1 ]; then show_fingerprint; fi',
      `  if [ "$APPLY" -eq 1 ] && confirm ${sq(m.askJoin)} "$n" "$n" "$FIRST"; then`,
      '    read -r -a JOIN <<<"$(join_command "$n")"',
      '    if run "$n" "${JOIN[@]}"; then',
      '      for _ in $(seq 30); do',
      `        grep -qx "$n" <<< "$(pvecm nodes 2>/dev/null | awk '$1 ~ /^[0-9]+$/ { print $3 }')" && continue 2`,
      '        sleep 2',
      '      done',
      '    fi',
      '  fi',
      '  LEFT+=("$n")',
      'done',
      'if [ "${#LEFT[@]}" -gt 0 ]; then',
      `  ${msg(m.joinsMissing, '"${LEFT[*]}"', '"$FIRST"')}`,
      '  for n in "${LEFT[@]}"; do',
      `    ${msg(m.joinCommand, '"$n"', '"$(join_command "$n")"')}`,
      '  done',
      '  show_fingerprint',
      `  ${msg(m.runAgain)}`,
      '  exit 0',
      'fi',
      `${msg(m.allJoined, '"${#NODES[@]}"')}`,
    );
    if (plan.derived.hasQDevice) {
      covers.push('cluster.qdevice');
      const known = config.cluster.qdeviceAddress;
      out.push(
        ...section(t.sections.qdevice),
        'if grep -qi qdevice <<< "$(pvecm status 2>/dev/null)"; then',
        `  ${msg(m.qdeviceExists)}`,
        'else',
        `  WITNESS=${sq(known)}`,
        ...(known
          ? []
          : [
              `  if [ -n "\${STRATAPROX_ASK:-}" ]; then WITNESS=''; elif [ "$APPLY" -eq 1 ]; then ask ${sq(t.ask.witness)}; WITNESS="$ANSWER"; else WITNESS='<QDEVICE-IP>'; fi`,
            ]),
        ...(witnessKey && known
          ? [
              "  # The app has given the witness this server's key; its host key is the one confirmed there.",
              `  WITNESS_KEY=${sq(witnessKey)}`,
              '  KNOWN="${STRATAPROX_ROOT:-}/root/.ssh/known_hosts"',
              '  PINNED="$(mktemp)"',
              '  echo "$WITNESS $WITNESS_KEY" >"$PINNED"',
              '  if ! ssh -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$PINNED" "root@$WITNESS" true </dev/null >/dev/null 2>&1; then',
              `    ${msg(m.qdeviceNoKey, '"$WITNESS"')}`,
              `    LATER+=(${sq(t.later.qdeviceApp)})`,
              `  elif [ "$APPLY" -eq 1 ] && ! confirm ${sq(m.askQdeviceApp)} "$WITNESS"; then`,
              `    LATER+=(${sq(t.later.qdeviceApp)})`,
              '  else',
              '    if ! grep -qF "$WITNESS $WITNESS_KEY" "$KNOWN" 2>/dev/null; then',
              `      run "$FIRST" bash -c 'mkdir -p "\${2%/*}" && echo "$1" >>"$2"' _ "$WITNESS $WITNESS_KEY" "$KNOWN"`,
              '    fi',
              `    run "$FIRST" ssh -o BatchMode=yes "root@$WITNESS" 'dpkg -s corosync-qnetd >/dev/null 2>&1 || { apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y corosync-qnetd; }'`,
              '    for n in "${NODES[@]}"; do',
              '      on "$n" dpkg -s corosync-qdevice >/dev/null 2>&1 || run "$n" apt-get install -y corosync-qdevice',
              '    done',
              `    run "$FIRST" ${qdeviceSetupCommand(config, '"$WITNESS"')}`,
              '  fi',
              '  rm -f "$PINNED"',
            ]
          : [
              '  # Its root password can only be typed in a terminal, not in the app.',
              `  if [ "$APPLY" -eq 1 ] && { [ -n "\${STRATAPROX_ASK:-}" ] || ! is_host "$WITNESS" || ! confirm ${sq(m.askQdevice)} "$WITNESS"; }; then`,
              `    LATER+=(${sq(t.later.qdevice)})`,
              '  else',
              `    run "$FIRST" ssh -t -o StrictHostKeyChecking=accept-new "root@$WITNESS" 'apt-get update && apt-get install -y corosync-qnetd'`,
              '    for n in "${NODES[@]}"; do',
              '      on "$n" dpkg -s corosync-qdevice >/dev/null 2>&1 || run "$n" apt-get install -y corosync-qdevice',
              '    done',
              `    run "$FIRST" ${qdeviceSetupCommand(config, '"$WITNESS"')}`,
              '  fi',
            ]),
        'fi',
      );
    }
  }

  // ------------------------------------------------------------------ VM IDs
  const { vmIds } = config.cluster;
  if (vmIds) {
    covers.push('cluster.vm-ids');
    out.push(
      ...section(t.sections.vmIds),
      `OPTS="$(pvesh get /cluster/options --output-format json 2>/dev/null | tr -d ' \\n"' || true)"`,
      `if [[ "$OPTS" == *'next-id:{'*'lower:${vmIds.from}'* && "$OPTS" == *'upper:${vmIds.to + 1}'* ]]; then`,
      `  ${msg(m.optionSame, sq(`next-id: ${nextIdOption(vmIds)}`))}`,
      'else',
      `  run "$FIRST" pvesh set /cluster/options --next-id ${nextIdOption(vmIds)}`,
      'fi',
    );
  }

  // -------------------------------------------------------------------- mesh (PVE 9 fabric)
  const fabric = sdnFabricCommands(config, plan);
  if (fabric) {
    covers.push('network.mesh');
    const peers = fabric.nodes.map((n) => n.ip).join(' ');
    out.push(
      ...section(t.sections.fabric),
      '# The mesh between the servers: an SDN fabric that FRR routes.',
      `mesh_up() { for ip in ${peers}; do ping -n -q -c 1 -W 2 "$ip" >/dev/null 2>&1 || return 1; done; }`,
      'FABRIC_NEW=0',
      `if json_has "$(pvesh get /cluster/sdn/fabrics/fabric --output-format json 2>/dev/null || true)" '"id":"${MESH_FABRIC}"'; then`,
      `  ${msg(m.sdnExists, sq(MESH_FABRIC))}`,
      'else',
      '  FABRIC_NEW=1',
      `  run "$FIRST" ${fabric.fabric}`,
      'fi',
      `FABRIC_NODES="$(pvesh get /cluster/sdn/fabrics/node/${MESH_FABRIC} --output-format json 2>/dev/null || true)"`,
    );
    for (const n of fabric.nodes)
      out.push(
        `if json_has "$FABRIC_NODES" '"node_id":"${n.host}"'; then`,
        `  ${msg(m.fabricNodeExists, sq(n.host))}`,
        'else',
        '  FABRIC_NEW=1',
        `  run "$FIRST" ${n.command}`,
        'fi',
      );
    out.push(
      '# FRR routes it; on some installations it is not there.',
      'for n in "${NODES[@]}"; do',
      '  on "$n" dpkg -s frr-pythontools >/dev/null 2>&1 || run "$n" apt-get install -y frr frr-pythontools',
      'done',
      'if [ "$FABRIC_NEW" -eq 1 ] || ! mesh_up; then',
      `  if [ "$APPLY" -eq 0 ] || confirm ${sq(m.askFabric)}; then`,
      '    run "$FIRST" pvesh set /cluster/sdn',
      '    # The routes take a moment to come up.',
      '    if [ "$APPLY" -eq 1 ]; then for _ in $(seq 30); do mesh_up && break; sleep 2; done; fi',
      '  else',
      `    LATER+=(${sq(t.later.fabric)})`,
      '  fi',
      'fi',
    );
  }

  // -------------------------------------------------------------------- sdn
  const sdn = renderSdnCommands(config, plan, locale);
  if (sdn) {
    covers.push('features.sdn');
    out.push(
      ...section(t.sections.sdn),
      'SDN_NEW=0',
      '# sdn LIST KEY ID CREATE...: create the entry ID unless the list has it.',
      'sdn() {',
      '  local list="$1" key="$2" id="$3"; shift 3',
      `  if json_has "$(pvesh get "$list" --output-format json 2>/dev/null || true)" "\\"$key\\":\\"$id\\""; then`,
      `    ${msg(m.sdnExists, '"$id"')}`,
      '    return 0',
      '  fi',
      '  SDN_NEW=1',
      '  run "$FIRST" "$@"',
      '}',
    );
    if (config.network.sdn.zoneType === 'evpn')
      out.push(
        'for n in "${NODES[@]}"; do',
        '  on "$n" dpkg -s frr-pythontools >/dev/null 2>&1 || run "$n" apt-get install -y frr-pythontools',
        'done',
      );
    for (const line of sdn.split('\n')) {
      const create = /^pvesh create (\S+) --(\S+) (\S+)/.exec(line);
      // Proxmox lists a subnet under an ID of its own, with its network as `cidr`.
      if (create)
        out.push(
          `sdn ${create[1]} ${create[2] === 'subnet' ? 'cidr' : create[2]} ${create[3]} ${line}`,
        );
    }
    out.push(
      '# Also what an earlier run wrote and nobody applied yet.',
      'for list in /cluster/sdn/zones /cluster/sdn/vnets; do',
      `  if grep -qE '"state":"(new|changed|deleted)"' <<< "$(pvesh get "$list" --pending 1 --output-format json 2>/dev/null | tr -d ' ')"; then SDN_NEW=1; fi`,
      'done',
      'if [ "$SDN_NEW" -eq 1 ]; then',
      `  if [ "$APPLY" -eq 0 ] || confirm ${sq(m.askSdn)}; then`,
      '    run "$FIRST" pvesh set /cluster/sdn',
      '  else',
      `    LATER+=(${sq(t.later.sdn)})`,
      '  fi',
      'fi',
    );
  }

  // ------------------------------------------------------------------ day 2 (v1.8 item 3)
  covers.push('security.firewall');
  out.push(
    ...section(t.sections.firewall),
    '# What a firewall file says, without comments and order of no meaning: Proxmox VE writes the',
    '# file anew when it is switched on. That switch is not compared.',
    'fw_says() {',
    `  awk '{ sub(/[ \\t]*#.*$/, ""); gsub(/[ \\t]+/, " "); sub(/ $/, "") }`,
    '    $0 == "" || /^enable:/ { next }',
    '    /^\\[/ { part = tolower($0); n = 0; next }',
    '    part == "[rules]" { printf "%s %05d %s\\n", part, ++n, $0; next }',
    `    { print part, $0 }' "$1" | sort`,
    '}',
    `IFS= read -r -d '' FW <<'STRATAPROX_FW' || true`,
    renderClusterFw(config, plan, locale).replace(/\n+$/, ''),
    'STRATAPROX_FW',
    `FW_FILE="\${STRATAPROX_ROOT:-}${CLUSTER_FW_PATH}"`,
    'if [ -e "$FW_FILE" ] && [ "$(fw_says "$FW_FILE")" = "$(fw_says <(printf %s "$FW"))" ]; then',
    `  if grep -qE '^enable: *1' "$FW_FILE"; then ${msg(m.firewallOn)}; else ${msg(m.fileSame, sq(CLUSTER_FW_PATH))}; fi`,
    'else',
    `  put ${CLUSTER_FW_PATH} <<< "$FW"`,
    'fi',
  );

  // Without names in the design nobody gets an account: then it stays a decision by hand.
  const people = peopleOf(config);
  if (people.length > 0) {
    const comments = MESSAGES[locale].engine.checklist['security.admins'].groupComments;
    const ownPasswords = people.some((p) => p.realm === OWN_REALM);
    covers.push('security.admins');
    out.push(
      ...section(t.sections.admins),
      'PVE_GROUPS="$(pveum group list --output-format json 2>/dev/null || true)"',
      ...rolesUsed(people).flatMap((role) => {
        const { group } = GROUP_OF[role];
        return [
          `if json_has "$PVE_GROUPS" '"groupid":"${group}"'; then`,
          `  ${msg(m.groupExists, group)}`,
          'else',
          `  run "$FIRST" pveum group add ${group} --comment ${sq(comments[role])}`,
          'fi',
        ];
      }),
      'PVE_ACL="$(pveum acl list --output-format json 2>/dev/null || true)"',
      ...rolesUsed(people).flatMap((role) => {
        const { group, roles } = GROUP_OF[role];
        return [
          `if json_has "$PVE_ACL" '"ugid":"${group}"' '"roleid":"${roles[0]}"' '"path":"/"'; then`,
          `  ${msg(m.aclExists, group, roles[0]!)}`,
          'else',
          `  run "$FIRST" pveum acl modify / --groups ${group} --roles ${roles.join(',')}`,
          'fi',
        ];
      }),
      'PVE_USERS="$(pveum user list --output-format json 2>/dev/null || true)"',
      ...(ownPasswords
        ? [
            '# first_password USER: for one that has none yet; Proxmox VE wants 8 characters or more.',
            'first_password() {',
            '  local i',
            '  if grep -q "^${1%@*}:" "${STRATAPROX_ROOT:-}/etc/pve/priv/shadow.cfg" 2>/dev/null; then',
            `    ${msg(m.hasPassword, '"$1"')}`,
            '    return 0',
            '  fi',
            '  if [ "$APPLY" -eq 1 ]; then',
            '    for i in 1 2 3; do',
            `      KIND=secret ask "$(printf ${sq(t.ask.adminPassword)} "$1")"`,
            '      [ -n "$ANSWER" ] || break',
            '      if [ "${#ANSWER}" -ge 8 ]; then',
            '        if run "$FIRST" pvesh set /access/password --userid "$1" --password "$ANSWER"; then return 0; fi',
            '        break',
            '      fi',
            `      ${msg(m.shortPassword)}`,
            '    done',
            '  fi',
            `  ${msg(m.noPassword, '"$1"')}`,
            '  LATER+=("pveum passwd $1")',
            '}',
          ]
        : []),
    );
    for (const p of people) {
      const id = userId(p);
      out.push(
        `if json_has "$PVE_USERS" '"userid":"${id}"'; then`,
        // Whoever is there keeps the rights they have.
        `  ${msg(m.userExists, id)}`,
        'else',
        `  run "$FIRST" pveum user add ${id} --groups ${GROUP_OF[p.role].group}`,
        'fi',
        ...(p.realm === OWN_REALM ? [`first_password ${id}`] : []),
      );
    }
  }

  // A webhook is entered by hand: its address is a secret.
  const told = targetsOf(config).filter((x) => x.kind !== 'webhook');
  if (told.length > 0) {
    covers.push('alerts.target');
    out.push(
      ...section(t.sections.notifications),
      ...told.flatMap((x) => notificationTarget(config, locale, x)),
      ...notificationMatchers(config, locale),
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
      'ceph_net() {',
      '  UNREACHABLE=()',
      `  for ip in ${cephPeers.join(' ')}; do`,
      '    ping -n -q -c 1 -W 2 "$ip" >/dev/null 2>&1 || UNREACHABLE+=("$ip")',
      '  done',
      '  [ "${#UNREACHABLE[@]}" -eq 0 ]',
      '}',
      ...(plan.mesh
        ? [
            '# The routes of a mesh take a moment after the network was reloaded.',
            'ceph_net || { [ "$APPLY" -eq 0 ] || for _ in $(seq 10); do sleep 3; ceph_net && break; done; } || true',
          ]
        : ['ceph_net || true']),
      'if [ "${#UNREACHABLE[@]}" -gt 0 ]; then',
      `  ${msg(plan.mesh ? m.cephNetDownMesh : m.cephNetDown, '"${UNREACHABLE[*]}"')}`,
      '  # 3: it cannot go on before something else is done; the app shows it as waiting.',
      '  exit 3',
      'fi',
      '# A server that has Ceph already says which release the others get.',
      `CEPH_RELEASE=${cephRelease(config)}`,
      'for n in "${NODES[@]}"; do',
      '  if on "$n" dpkg -s ceph-mon >/dev/null 2>&1; then',
      `    r="$(on "$n" ceph --version 2>/dev/null | awk '{ print $5 }')" || true`,
      '    case "$r" in squid|tentacle) CEPH_RELEASE="$r" ;; esac',
      '  fi',
      'done',
      'for n in "${NODES[@]}"; do',
      '  if on "$n" dpkg -s ceph-mon >/dev/null 2>&1; then',
      `    ${msg(m.cephInstalled, '"$n"')}`,
      '  else',
      '    if [ -n "${STRATAPROX_ASK:-}" ]; then',
      `      run "$n" bash -c 'yes | pveceph install --version '"$CEPH_RELEASE"' --repository ${repo}'`,
      '    else',
      `      run "$n" pveceph install --version "$CEPH_RELEASE" --repository ${repo}`,
      '    fi',
      '  fi',
      'done',
      'if [ -e "${STRATAPROX_ROOT:-}/etc/pve/ceph.conf" ]; then',
      `  ${msg(m.cephInitDone)}`,
      'else',
      `  run "$FIRST" pveceph init --network ${pub}${cl && cl !== pub ? ` --cluster-network ${cl}` : ''}`,
      'fi',
      '# Without a quorum every ceph command would wait for ever.',
      `if have ceph && grep -q '^[[:space:]]*mon_host' "\${STRATAPROX_ROOT:-}/etc/pve/ceph.conf" 2>/dev/null &&`,
      '  ! timeout 30 ceph quorum_status >/dev/null 2>&1; then',
      `  fail ${sq(m.cephNoQuorum)}`,
      'fi',
      '# wait_mon NODE: a monitor can only be added once the one before is in the quorum.',
      'wait_mon() {',
      '  local i q',
      '  [ "$APPLY" -eq 1 ] || return 0',
      `  ${msg(m.monWait, '"$1"')}`,
      '  for i in $(seq 90); do',
      '    q=$(timeout 10 ceph quorum_status -f json 2>/dev/null || true)',
      '    if grep -q "\\"quorum_names\\":\\[[^]]*\\"$1\\"" <<< "$q"; then return 0; fi',
      '    sleep 2',
      '  done',
      `  fail ${sq(m.monNoQuorum)} "$1" "$1"`,
      '}',
      `MONS=" $(have ceph && ceph mon dump -f json 2>/dev/null | grep -o '"name":"[^"]*"' | cut -d'"' -f4 | tr '\\n' ' ' || true)"`,
      `for n in ${monNodes.join(' ')}; do`,
      '  if [[ "$MONS" == *" $n "* ]]; then',
      `    ${msg(m.monExists, '"$n"')}`,
      '  else',
      '    run "$n" pveceph mon create',
      '    wait_mon "$n"',
      '  fi',
      'done',
      '# A manager beside every monitor: one works, the others stand by.',
      `MGRS=" $(have ceph && timeout 30 ceph mgr metadata -f json 2>/dev/null | tr -d ' ' | grep -o '"name":"[^"]*"' | cut -d'"' -f4 | tr '\\n' ' ' || true)"`,
      `for n in ${monNodes.join(' ')}; do`,
      '  if [[ "$MGRS" == *" $n "* ]]; then',
      `    ${msg(m.mgrExists, '"$n"')}`,
      '  else',
      '    run "$n" pveceph mgr create',
      '  fi',
      'done',
    );

    // ---------------------------------------------------------------- osds
    const osds = plannedOsds(config, servers);
    const kinds = MESSAGES[locale].engine.bom.media;
    const unread = nodes.filter((n) => !servers[String(n.index)]).map((n) => n.hostname);
    out.push(
      ...section(t.sections.osds),
      '# osd NODE PLANNED SERIAL NAME SIZE: create an OSD on a disk that is still empty, after asking,',
      '# unless the server has as many OSDs as planned.',
      '# HAVE counts per server: OSDs that exist, and planned disks this run says something about.',
      'LEFT_OUT=0 HAVE=0',
      '# our_osds NODE: its disks with an OSD of this cluster. One of an earlier cluster looks the same,',
      '# but its volume names the ID of that one.',
      `FSID="$(sed -n 's/^[[:space:]]*fsid[[:space:]]*=[[:space:]]*//p' "\${STRATAPROX_ROOT:-}/etc/pve/ceph.conf" 2>/dev/null | tr -d '[:space:]' || true)"`,
      'our_osds() {',
      '  if [ -z "$FSID" ]; then return 0; fi',
      '  on "$1" lvs --noheadings -o devices,lv_tags 2>/dev/null | grep -F "ceph.cluster_fsid=$FSID" |',
      `    grep -E 'ceph\\.type=block(,|$)' | sed 's|^ */dev/||; s|(.*||' || true`,
      '}',
      `count_osds() { our_osds "$1" | grep -c . || true; }`,
      '# disk_of NODE SERIAL NAME: the name a disk has now, which can change with a restart.',
      'disk_of() {',
      `  on "$1" lsblk -dn -o NAME,SERIAL | awk -v s="$2" -v n="$3" '!f && ((s != "" && $2 == s) || (s == "" && $1 == n)) { print $1; f = 1 }' || true`,
      '}',
      '# empty NODE DEVICE: no partition, no volume and no file system on it.',
      'empty() {',
      '  [ "$(on "$1" lsblk -n -o NAME "/dev/$2" | wc -l)" -le 1 ] &&',
      '    [ -z "$(on "$1" lsblk -dn -o FSTYPE "/dev/$2" | tr -d "[:space:]")" ]',
      '}',
      '# pick_osds NODE PLANNED [SERIAL NAME BYTES MODEL]...: the app asks once for all disks of a server.',
      '# Their names are in PICKED then; "-" = not asked, so each disk is asked for by itself.',
      'PICKED=-',
      'pick_osds() {',
      '  PICKED=-',
      '  if [ "$APPLY" -eq 0 ] || [ -z "${STRATAPROX_ASK:-}" ]; then return 0; fi',
      '  local node="$1" room dev list= n=0',
      '  room=$(($2 - $(count_osds "$node")))',
      '  shift 2',
      '  while [ $# -ge 4 ] && [ "$n" -lt "$room" ]; do',
      '    dev="$(disk_of "$node" "$1" "$2")"',
      '    if [ -n "$dev" ] && empty "$node" "$dev"; then',
      `      list="$list$dev"$'\\t'"$3"$'\\t'"$4"$'\\t'"$1"$'\\n'`,
      '      n=$((n + 1))',
      '    fi',
      '    shift 4',
      '  done',
      '  if [ "$n" -gt 1 ]; then question "disks:$node@osd" "$list" || true; PICKED="$REPLY"; fi',
      '}',
      '# take_osd NODE DEVICE SIZE SERIAL: may this disk become an OSD?',
      'take_osd() {',
      '  if [ "$PICKED" != - ]; then',
      '    if [[ " $PICKED " == *" $2 "* ]]; then return 0; fi',
      '    return 1',
      '  fi',
      `  KIND="erase:$1" confirm ${sq(m.askOsd)} "$1" "$2" "$3\${4:+, $4}"`,
      '}',
      'osd() {',
      '  local node="$1" planned="$2" serial="$3" name="$4" size="$5" dev parts fs',
      '  dev="$(disk_of "$node" "$serial" "$name")"',
      '  if [ -z "$dev" ]; then',
      `    ${msg(m.diskGone, '"$node"', '"$name"', '"$serial"')}`,
      '    HAVE=$((HAVE + 1))',
      '    return 0',
      '  fi',
      '  parts="$(on "$node" lsblk -n -o NAME "/dev/$dev" | tail -n +2)" || true',
      '  fs="$(on "$node" lsblk -dn -o FSTYPE "/dev/$dev")" || true',
      '  if grep -qE "^$dev(p?[0-9]+)?$" <<< "$(our_osds "$node")"; then',
      `    ${msg(m.osdExists, '"$node"', '"$dev"')}`,
      '    return 0',
      '  fi',
      '  if [ "$(count_osds "$node")" -ge "$planned" ]; then',
      `    ${msg(m.osdsEnough, '"$node"', '"$planned"')}`,
      '    return 0',
      '  fi',
      '  HAVE=$((HAVE + 1))',
      '  if [ -n "$parts" ] || [ -n "${fs// /}" ]; then',
      `    ${msg(m.diskHasData, '"$node"', '"$dev"')}`,
      '    return 0',
      '  fi',
      `  if [ "$APPLY" -eq 1 ] && ! take_osd "$node" "$dev" "$size" "$serial"; then`,
      `    ${msg(m.osdNotPicked, '"$node"', '"$dev"')}`,
      `    ${msg(m.osdSkipped)}`,
      '    LEFT_OUT=$((LEFT_OUT + 1))',
      '    return 0',
      '  fi',
      `  run "$node" pveceph osd create "/dev/$dev"${osdFlags(config)}`,
      '}',
      '# osd_gap NODE PLANNED KIND OTHERS [SERIAL NAME SIZE]...: say why a server has fewer OSDs than',
      '# planned. The disks given were not empty when it was read; those of the system are left out.',
      'osd_gap() {',
      '  local node="$1" planned="$2" kind="$3" others="$4" dev full=',
      '  shift 4',
      '  PICKED=-',
      '  if [ "$HAVE" -ge "$planned" ]; then return 0; fi',
      '  while [ $# -ge 3 ]; do',
      '    dev="$(disk_of "$node" "$1" "$2")"',
      '    if [ -n "$dev" ] && ! grep -qE "^$dev(p?[0-9]+)?$" <<< "$(our_osds "$node")" &&',
      '      ! grep -qE \'/|rpool|SWAP\' <<< "$(on "$node" lsblk -nr -o NAME,MOUNTPOINT,LABEL "/dev/$dev" || true)"; then',
      '      # Read as used, but cleared since: then it can be taken after all.',
      '      if empty "$node" "$dev"; then',
      '        if [ "$HAVE" -lt "$planned" ]; then osd "$node" "$planned" "$1" "$2" "$3"; fi',
      '      else',
      '        full="${full:+$full; }$dev ($3)"',
      '      fi',
      '    fi',
      '    shift 3',
      '  done',
      '  if [ "$HAVE" -ge "$planned" ]; then return 0; fi',
      `  ${msg(m.osdsFew, '"$node"', '"$HAVE"', '"$planned"', '"$kind"')}`,
      `  if [ -n "$full" ]; then ${msg(m.osdsNotEmpty, '"$full"')}; fi`,
      `  if [ -n "$others" ]; then ${msg(m.osdsOtherKind, '"$others"')}; fi`,
      `  if [ -z "$full$others" ]; then ${msg(m.osdsNoDisk)}; fi`,
      '}',
      ...nodes.flatMap((n) => {
        const facts = servers[String(n.index)];
        if (!facts) return [];
        const { osdsPerNode, media: kind } = osdLayout(config, n.index);
        const { notEmpty, otherKind } = otherOsdDisks(config, facts, n.index);
        const id = (d: ServerDisk) => [sq(d.serial), sq(d.name), sq(diskLabel(d))].join(' ');
        const others = otherKind.map((d) => `${d.name} (${kinds[media(d)]}, ${diskLabel(d)})`);
        return [
          `HAVE="$(count_osds ${n.hostname})"`,
          [
            ...['pick_osds', n.hostname, osdsPerNode],
            ...osds
              .filter((o) => o.node === n.index)
              .flatMap(({ disk: d }) => [sq(d.serial), sq(d.name), d.sizeBytes, sq(d.model)]),
          ].join(' '),
          ...osds
            .filter((o) => o.node === n.index)
            .map((o) => `osd ${n.hostname} ${osdsPerNode} ${id(o.disk)}`),
          ['osd_gap', n.hostname, osdsPerNode, sq(kinds[kind]), sq(others.join('; ')), ...notEmpty.map(id)].join(' '), // prettier-ignore
        ];
      }),
      ...unread.map((h) => msg(m.noRead, h)),
      `if [ "$LEFT_OUT" -gt 0 ]; then ${msg(m.leftOut, '"$LEFT_OUT"')}; fi`,
      '# How many servers have an OSD: a pool needs two of them to store anything.',
      'WITH_OSD=0',
      'for n in "${NODES[@]}"; do',
      `  if [ "$(count_osds "$n")" -gt 0 ]; then WITH_OSD=$((WITH_OSD + 1)); fi`,
      'done',
      `if have ceph && grep -qx ${cephPool(config)} <<< "$(ceph osd pool ls 2>/dev/null)"; then`,
      `  ${msg(m.poolExists, cephPool(config))}`,
      'elif [ "$APPLY" -eq 1 ] && [ "$WITH_OSD" -lt 2 ]; then',
      `  ${msg(m.poolLater, cephPool(config))}`,
      'else',
      `  run "$FIRST" pveceph pool create ${cephPool(config)} --size ${config.storage.ceph.replicas} --min_size 2 --pg_autoscale_mode on --add_storages`,
      'fi',
    );

    if (failureMail(config)) {
      covers.push('alerts.ceph');
      out.push(...section(t.sections.cephMail), ...cephMail(config, locale));
    }
  }

  // ------------------------------------------------------------------ zfs pools
  const pools = poolsToMake(config);
  if (pools.length > 0) {
    covers.push(...pools.map((p) => (p.main ? 'storage.zfs-pools' : `storage.extra.${p.id}`)));
    out.push(
      ...section(t.sections.zfs),
      '# by_id NODE DISK: the lasting name of a disk, so the pool survives a new disk order.',
      'by_id() {',
      `  on "$1" bash -c 'for l in /dev/disk/by-id/*; do case "$l" in *-part*|*/wwn-*|*/nvme-eui*|*/lvm-*|*/dm-*) continue ;; esac; if [ "$(readlink -f "$l")" = "/dev/$1" ]; then echo "$l"; exit 0; fi; done; echo "/dev/$1"' _ "$2"`,
      '}',
      '# zfs_disks NODE SERIAL:NAME...: DISKS gets the disks; fails if one is gone or not empty.',
      'zfs_disks() {',
      '  local node="$1" d serial name dev parts fs; shift',
      '  DISKS=() SHOW=()',
      '  for d in "$@"; do',
      '    serial="${d%%:*}" name="${d##*:}"',
      `    dev="$(on "$node" lsblk -dn -o NAME,SERIAL | awk -v s="$serial" -v n="$name" '(s != "" && $2 == s) || (s == "" && $1 == n) { print $1; exit }')" || true`,
      `    if [ -z "$dev" ]; then ${msg(m.diskGone, '"$node"', '"$name"', '"$serial"')}; return 1; fi`,
      '    parts="$(on "$node" lsblk -n -o NAME "/dev/$dev" | tail -n +2)" || true',
      '    fs="$(on "$node" lsblk -dn -o FSTYPE "/dev/$dev")" || true',
      `    if [ -n "$parts" ] || [ -n "\${fs// /}" ]; then ${msg(m.diskHasData, '"$node"', '"$dev"')}; return 1; fi`,
      '    DISKS+=("$(by_id "$node" "$dev")") SHOW+=("/dev/$dev${serial:+ ($serial)}")',
      '  done',
      '}',
    );
  }
  for (const p of pools) {
    const disks = plannedZfsDisks(config, servers, p);
    const { layout } = storageDetails(config, p);
    const there = storageNodes(config, p);
    const on = nodes.filter((n) => there.includes(n.index));
    out.push('POOLS=0');
    for (const n of on) {
      const own = disks[n.hostname];
      const exists = `grep -qx ${p.id} <<< "$(on ${n.hostname} zpool list -H -o name 2>/dev/null)"`;
      if (!own) {
        out.push(
          `if ${exists}; then`,
          `  ${msg(m.zpoolExists, n.hostname, p.id)}`,
          '  POOLS=$((POOLS + 1))',
          'else',
          `  ${msg(servers[String(n.index)] ? m.zfsFewDisks : m.zfsNoRead, n.hostname)}`,
          'fi',
        );
        continue;
      }
      const create = zpoolCreate(layout, own.length, p.id)
        .replace(/\s*\\\n\s*/g, ' ')
        .replace(/\/dev\/disk\/by-id\/<DISK-(\d+)>/g, (_, i) => `"\${DISKS[${Number(i) - 1}]}"`);
      out.push(
        `if ${exists}; then`,
        `  ${msg(m.zpoolExists, n.hostname, p.id)}`,
        '  POOLS=$((POOLS + 1))',
        `elif zfs_disks ${n.hostname} ${own.map((d) => sq(`${d.serial}:${d.name}`)).join(' ')}; then`,
        `  if [ "$APPLY" -eq 0 ] || KIND=erase:${n.hostname} confirm ${sq(m.askZpool)} ${n.hostname} "\${SHOW[*]}"; then`,
        `    run ${n.hostname} ${create}`,
        '    POOLS=$((POOLS + 1))',
        '  else',
        `    ${msg(m.osdSkipped)}`,
        '  fi',
        'fi',
      );
    }
    out.push(
      `if storage_exists ${p.id}; then`,
      `  ${msg(m.storageExists, p.id)}`,
      p.nodes
        ? `elif [ "$POOLS" -eq ${on.length} ]; then`
        : 'elif [ "$POOLS" -eq "${#NODES[@]}" ]; then',
      `  run "$FIRST" pvesm add zfspool ${p.id} --pool ${p.id} --sparse 1 --content ${p.content.join(',')}${p.nodes ? ` --nodes ${on.map((n) => n.hostname).join(',')}` : ''}`,
      'else',
      `  ${msg(m.zfsStorageLater, p.id)}`,
      'fi',
    );
  }

  // ------------------------------------------------------------------ shares, backup
  const steps = generateChecklist(config, plan, locale);
  /** Adds a storage with the step's own command; placeholders are asked for. */
  const addStorage = (line: string): string[] => {
    const id = /^pvesm add \S+ (\S+)/.exec(line)![1]!;
    const asks: string[] = [];
    const valid: string[] = [];
    const take = (question: string, host: boolean, fallback = '', secret = false, tag = '') => {
      const v = `V${asks.length}`;
      const kind = secret ? 'secret' : tag ? 'text' : '';
      asks.push(
        `  ${kind ? `KIND=${kind}${tag && `@${tag}`} ` : ''}ask ${sq(question)}${fallback ? ` ${sq(fallback)}` : ''}; ${v}="$ANSWER"`,
      );
      valid.push(host ? `is_host "$${v}"` : `[ -n "$${v}" ]`);
      return `"$${v}"`;
    };
    const command = line
      .replace(/\s{3}#.*$/, '')
      .replace(/--(export|share) (\S+)/, (_, o: 'export' | 'share', d: string) =>
        // A path from the plan's text is only a suggestion.
        d.startsWith('<') ? `--${o} ${d}` : `--${o} ${take(t.ask[o](id, d), false, d)}`,
      )
      .replace(/<([^>]+)>/g, (_, name: string) =>
        take(
          t.ask.value(id, name),
          /IP|ADDRESS|SERVER/i.test(name),
          '',
          SECRET.test(name),
          // The app knows it once it has set up the backup server.
          name === 'PBS-FINGERPRINT' ? PBS_FINGERPRINT_TAG : '',
        ),
      )
      // Without a value Proxmox asks in the terminal; the app has to ask itself.
      .replace(/--password(?= --|$)/, '"${PASSWORD[@]}"');
    return [
      `if storage_exists ${id}; then`,
      `  ${msg(m.storageExists, id)}`,
      'elif [ "$APPLY" -eq 0 ]; then',
      '  CHANGES=$((CHANGES + 1))',
      `  ${msg(m.wouldRun, '"$FIRST"', sq(line.replace(/\s{3}#.*$/, '')))}`,
      'else',
      ...asks,
      ...(command.includes('"${PASSWORD[@]}"')
        ? [
            '  PASSWORD=(--password)',
            `  if [ -n "\${STRATAPROX_ASK:-}" ]; then KIND=secret${line.startsWith('pvesm add pbs ') ? `@${PBS_SECRET_TAG}` : ''} ask ${sq(t.ask.password(id))}; PASSWORD+=("$ANSWER"); fi`,
          ]
        : []),
      `  if ${valid.join(' && ') || 'true'}; then`,
      `    run "$FIRST" ${command} || LATER+=(${sq(t.later.storage(id))})`,
      '  else',
      `    LATER+=(${sq(t.later.storage(id))})`,
      '  fi',
      'fi',
    ];
  };
  const shares = steps.filter((s) => {
    if (!s.id.startsWith('storage.')) return false;
    const lines = commandLines(s.commands);
    return lines.length > 0 && lines.every((l) => /^pvesm add (nfs|cifs) /.test(l));
  });
  if (shares.length > 0) {
    out.push(...section(t.sections.shares));
    for (const s of shares) {
      covers.push(s.id);
      for (const l of commandLines(s.commands)) out.push(...addStorage(l));
    }
  }

  const commandsOf = (id: string) => commandLines(steps.find((s) => s.id === id)?.commands);
  const pbs = commandsOf('backup.pbs-connect').find((l) => l.startsWith('pvesm add pbs'));
  /** One job, unless it is there: by its ID, or by what it does where it has none. */
  const jobLines = (job: BackupJob, waits: string[]): string[] => {
    const to = job.storage;
    const alike = jobs.filter((j) => !j.id && j.storage === to);
    const same = job.id
      ? [`"id":"${job.id}"`]
      : [`"storage":"${to}"`, ...(alike.length > 1 ? [`"schedule":"${job.schedule.replace(/ /g, '')}"`] : [])]; // prettier-ignore
    return [
      `  if json_has "$(pvesh get /cluster/backup --output-format json 2>/dev/null || true)" ${same.map(sq).join(' ')}; then`,
      `    ${to === PBS_ID && jobs.length === 1 ? msg(m.jobExists) : msg(m.jobThere, to, sq(job.schedule))}`,
      ...waits,
      '  else',
      // A pool or a server it names may not be there yet.
      `    run "$FIRST" ${jobCommand(job)}${job.pool || job.node ? ` || LATER+=(${sq(t.later.job(job.schedule, to))})` : ''}`,
      '  fi',
    ];
  };
  // The script itself makes the backup server's storage, under this name.
  const jobs = plannedJobs(config).map((j) =>
    storageOfJob(config, j) ? j : { ...j, storage: PBS_ID },
  );
  const direct = storageTargets(config);
  if (pbs) {
    covers.push('backup.pbs-connect', 'backup.job');
    out.push(
      ...section(t.sections.backup),
      msg(m.pbsFirst, PBS_SCRIPT_FILENAME),
      ...addStorage(pbs),
    );
    out.push(
      'if [ "$APPLY" -eq 1 ] && ! storage_exists pbs1; then',
      `  ${msg(m.pbsLater)}`,
      'else',
    );
    const autogen = commandsOf('backup.encryption').find((l) => l.includes('--encryption-key'));
    if (autogen) {
      covers.push('backup.encryption');
      out.push(
        ...encryptionKeyLines(t, [
          `run "$FIRST" ${autogen.replace(/\s{3}#.*$/, '')}`,
          `LATER+=(${sq(t.later.paperKey)})`,
        ]),
      );
    }
    const waits = autogen ? jobWaitsLines(t) : [];
    const mine = jobs.filter((j) => j.storage === PBS_ID);
    out.push(...mine.flatMap((j) => jobLines(j, waits)), ...(mine.length || autogen ? [] : ['  :']), 'fi'); // prettier-ignore
  }
  if (direct.length > 0) {
    if (!pbs) {
      covers.push('backup.job');
      out.push(...section(t.sections.backup));
    }
    for (const { id } of direct)
      out.push(
        `if [ "$APPLY" -eq 1 ] && ! storage_exists ${id}; then`,
        `  ${msg(m.jobNoStorage, id)}`,
        'else',
        ...jobs.filter((j) => j.storage === id).flatMap((j) => jobLines(j, [])),
        'fi',
      );
  }

  // ------------------------------------------------------------------ every server
  const { syslogServer, certificate, sshKeysOnly } = config.security;
  if (syslogServer) {
    covers.push('security.syslog');
    out.push(
      ...section(t.sections.syslog),
      'for n in "${NODES[@]}"; do',
      '  on "$n" dpkg -s rsyslog >/dev/null 2>&1 || run "$n" apt-get install -y rsyslog',
      `  put_on "$n" ${JOURNALD_FILE} <<'STRATAPROX_CONF'`,
      JOURNALD_CONF,
      'STRATAPROX_CONF',
      '  if [ "$CHANGED" -eq 1 ]; then run "$n" systemctl restart systemd-journald; fi',
      `  put_on "$n" ${RSYSLOG_FILE} <<'STRATAPROX_CONF'`,
      rsyslogConf(syslogServer),
      'STRATAPROX_CONF',
      '  if [ "$CHANGED" -eq 1 ]; then',
      `    run "$n" bash -c 'rsyslogd -N1 && systemctl restart rsyslog && logger "StrataProx test from $(hostname)"'`,
      '  fi',
      'done',
    );
  }
  if (certificate === 'custom') {
    covers.push('security.certificate');
    out.push(
      ...section(t.sections.certificate),
      'for n in "${NODES[@]}"; do',
      `  if on "$n" bash -c 'test -e "/root/$(hostname -f).pem" && test -e "/root/$(hostname -f).key"'; then`,
      `    run "$n" bash -c 'pvenode cert set "/root/$(hostname -f).pem" "/root/$(hostname -f).key" --force 1 --restart 1 && rm "/root/$(hostname -f).key"'`,
      '  else',
      `    ${msg(m.noCertificate, '"$n"')}`,
      '  fi',
      'done',
    );
  }
  if (sshKeysOnly) {
    covers.push('security.ssh');
    const ip = roleIp(plan, 'management', first) ?? first.fqdn;
    out.push(
      ...section(t.sections.ssh),
      '# Keys of people: every key that is not one of the servers’ own.',
      `KEYS="$(grep -cvE '^ *(#|$)|root@(${nodes.map((n) => n.hostname).join('|')})$|strataprox-(deploy|read|join)$' "\${STRATAPROX_ROOT:-}/root/.ssh/authorized_keys" 2>/dev/null || true)"`,
      'TODO=()',
      'for n in "${NODES[@]}"; do',
      `  [ "$(on "$n" cat "\${STRATAPROX_ROOT:-}${SSHD_FILE}" 2>/dev/null || true)" = ${sq(SSHD_CONF)} ] || TODO+=("$n")`,
      'done',
      'if [ "${#TODO[@]}" -eq 0 ]; then',
      `  ${msg(m.sshDone)}`,
      'elif [ "${KEYS:-0}" -eq 0 ]; then',
      `  ${msg(m.sshNoKeys)}`,
      `  LATER+=(${sq(t.later.sshKeys(ip))})`,
      `elif [ "$APPLY" -eq 1 ] && ! confirm ${sq(m.askSsh)} "$KEYS"; then`,
      `  LATER+=(${sq(t.later.sshKeys(ip))})`,
      'else',
      '  for n in "${TODO[@]}"; do',
      `    put_on "$n" ${SSHD_FILE} <<'STRATAPROX_CONF'`,
      SSHD_CONF,
      'STRATAPROX_CONF',
      `    run "$n" bash -c 'sshd -t && systemctl reload ssh'`,
      '  done',
      'fi',
    );
  }

  // ------------------------------------------------------------------ firewall on
  // Last, and with a way back: whoever cannot get in any more cannot answer either.
  const admin = roleIp(plan, 'management', nodes[0]!);
  out.push(
    ...section(t.sections.firewallOn),
    'FW_ON=0',
    `if grep -qE '^enable: *1' "$FW_FILE" 2>/dev/null; then`,
    '  FW_ON=1',
    `  ${msg(m.firewallIsOn)}`,
    `elif [ "$APPLY" -eq 0 ]; then`,
    `  ${msg(m.firewallAsks)}`,
    `elif [ "$(fw_says "$FW_FILE" 2>/dev/null)" != "$(fw_says <(printf %s "$FW"))" ]; then`,
    `  ${msg(m.firewallNotOurs)}`,
    `elif ! confirm ${sq(m.askFirewall(firewallPlan(config, plan, locale).adminSources.join(', ')))}; then`,
    `  ${msg(m.firewallStaysOff)}`,
    'else',
    `  systemctl stop ${FIREWALL_BACK}.timer 2>/dev/null || true`,
    `  if ! run "$FIRST" systemd-run --unit=${FIREWALL_BACK} --on-active=${DEFAULT_SAFETY_MINUTES}min --collect /bin/sh -c 'pvesh set /cluster/firewall/options --enable 0'; then`,
    `    ${msg(m.firewallNoTimer)}`,
    '  else',
    '    run "$FIRST" pvesh set /cluster/firewall/options --enable 1',
    `    ${msg(m.firewallWayBack, sq(String(DEFAULT_SAFETY_MINUTES)))}`,
    '    # Its service loads new rules every ten seconds.',
    '    sleep 12',
    `    if KIND=confirm@${FIREWALL_TAG} confirm ${sq(m.askFirewallKeep)} ${sq(`https://${admin ?? nodes[0]!.fqdn}:8006`)}; then KEEP=1; else KEEP=0; fi`,
    `    if ! systemctl is-active --quiet ${FIREWALL_BACK}.timer; then`,
    `      ${msg(m.firewallCameBack, sq(String(DEFAULT_SAFETY_MINUTES)))}`,
    '    else',
    `      systemctl stop ${FIREWALL_BACK}.timer`,
    '      if [ "$KEEP" -eq 1 ]; then',
    '        FW_ON=1',
    `        ${msg(m.firewallKept)}`,
    '      else',
    '        run "$FIRST" pvesh set /cluster/firewall/options --enable 0',
    `        ${msg(m.firewallStaysOff)}`,
    '      fi',
    '    fi',
    '  fi',
    'fi',
  );

  // ------------------------------------------------------------------ result
  out.push(
    ...section(base.sections.done),
    'if [ "$CHANGES" -eq 0 ] && [ "$FW_ON" -eq 0 ]; then',
    `  ${msg(base.msg.settled)}`,
    'elif [ "$CHANGES" -eq 0 ]; then',
    `  ${msg(base.msg.nothingChanged)}`,
    'elif [ "$APPLY" -eq 1 ]; then',
    `  ${msg(m.done)}`,
    'else',
    `  ${msg(base.msg.modeDry)}`,
    'fi',
    msg(
      isCluster
        ? m.manual(
            config.storage.primary === 'zfs-replication',
            config.storage.primary === 'shared-block',
          )
        : m.manualSingle,
    ),
  );

  // A cluster that was read calls the storage of its backup server something else.
  const code = out.join('\n').replace(/\bpbs1\b/g, pbsStorageId(config)) + '\n';
  return { filename: file, code, covers };
}

/**
 * A target through the API, which writes the secret into its own file.
 * What the plan does not know is asked; without an answer nothing is created half.
 */
function notificationTarget(
  config: ProjectConfig,
  locale: Locale,
  { kind, name, to, mail: further }: Target,
): string[] {
  const t = MESSAGES[locale].engine.clusterScript;
  const m = t.msg;
  const { smtpServer, gotifyUrl } = config.notifications;
  const channel = kind;
  const mail = channel === 'smtp';
  const mailto = to[0] ?? '';
  // Several are written out, one can also be the answer to a question.
  const recipients = to.length > 1 ? to.map((x) => `--mailto ${x}`) : null;
  const login = mailLogin(config.notifications);
  // Ceph's own mails go to the first one.
  const nTo = further === undefined ? 'N_TO' : 'N_OTHER';
  const head = `${channel}: ${name}`;
  const file = `"\${STRATAPROX_ROOT:-}${NOTIFY_CFG}"`;
  const path = '/cluster/notifications';
  const options = Object.entries(targetOptions(config, locale, channel)).map(
    ([k, v]) => `--${k} ${/^[\w@.:-]+$/.test(v) ? v : sq(v)}`,
  );
  const create = (server: string, rest: string[]) =>
    [`pvesh create ${path}/endpoints/${channel} --name ${name}`, `--server ${server}`, ...rest, ...options].join(' '); // prettier-ignore
  const planned = mail
    ? create(mailServer(config), recipients ?? [`--mailto ${mailto || '<ALERT-ADDRESS>'}`])
    : create(gotifyUrl || '<GOTIFY-URL>', ['--token <GOTIFY-TOKEN>']);
  /** The value from the plan, or the answer to a question; none once `needs` stayed empty. */
  const take = (variable: string, known: string, question: string, needs = '') =>
    known
      ? `  ${variable}=${/^[\w@.:/-]+$/.test(known) ? known : sq(known)}`
      : `  ${needs ? `ANSWER=''; [ -z "$${needs}" ] || ` : ''}ask ${sq(question)}; ${variable}="$ANSWER"`;
  return [
    `if grep -qxF ${sq(head)} ${file} 2>/dev/null; then`,
    `  ${msg(m.entryExists, sq(head), NOTIFY_CFG)}`,
    '  # Written by an earlier version of this script, with something left to fill in.',
    `  if grep -qE '<(SMTP-SERVER|SMTP-USER|ALERT-ADDRESS|GOTIFY-URL)>' ${file}; then LATER+=(${sq(t.later.notifyFill(name))}); fi`,
    'elif [ "$APPLY" -eq 0 ]; then',
    '  CHANGES=$((CHANGES + 1))',
    `  ${msg(m.wouldRun, '"$FIRST"', sq(planned))}`,
    'else',
    ...(mail
      ? [
          // The mail to other people goes over the same server: it is asked for once.
          ...(further === undefined
            ? [take('N_MAIL', smtpServer, t.ask.mailServer)]
            : [
                '  if [ -z "${N_MAIL+x}" ]; then',
                `  ${take('N_MAIL', smtpServer, t.ask.mailServer)}`,
                '  fi',
              ]),
          take(nTo, mailto, t.ask.mailTo, 'N_MAIL'),
          ...(login
            ? [
                ...(further === undefined ? [] : ['  if [ -z "${N_USER+x}" ]; then']),
                '  N_LOGIN=()',
                '  N_OK=1',
                `  if [ -n "$N_MAIL" ] && [ -n "$${nTo}" ]; then ask ${sq(t.ask.mailUser)}; else ANSWER=''; fi`,
                '  N_USER="$ANSWER"',
                '  if [ -n "$N_USER" ]; then',
                `    KIND=secret ask ${sq(t.ask.mailPassword)}`,
                '    N_LOGIN=(--username "$N_USER" --password "$ANSWER")',
                '    # Proxmox VE sends nothing with a user name and no password.',
                '    [ -n "$ANSWER" ] || N_OK=0',
                '  fi',
                ...(further === undefined ? [] : ['  fi', '  N_OK="${N_OK:-1}"']),
              ]
            : [
                '  # Without encryption no password goes over the line.',
                "  N_LOGIN=() N_OK=1 N_USER=''",
              ]),
          `  if [ "$N_OK" -eq 1 ] && ${smtpServer ? '' : 'is_host "$N_MAIL" && '}[[ "$${nTo}" == ?*@?* ]]; then`,
          `    run "$FIRST" ${create('"$N_MAIL"', [...(recipients ?? [`--mailto "$${nTo}"`]), '${N_LOGIN[@]+"${N_LOGIN[@]}"}'])} || LATER+=(${sq(t.later.notify)})`,
        ]
      : [
          take('N_SERVER', gotifyUrl, t.ask.gotifyUrl),
          '  # Proxmox VE adds /message to it.',
          '  N_SERVER="${N_SERVER%/}"',
          `  ANSWER=''; [ -z "$N_SERVER" ] || KIND=secret ask ${sq(t.ask.gotifyToken)}`,
          '  if [[ "$N_SERVER" =~ ^https?://[^[:space:]]+$ ]] && [ -n "$ANSWER" ]; then',
          `    run "$FIRST" ${create('"$N_SERVER"', ['--token "$ANSWER"'])} || LATER+=(${sq(t.later.notify)})`,
        ]),
    '  else',
    `    LATER+=(${sq(t.later.notify)})`,
    '  fi',
    'fi',
  ];
}

/**
 * Ceph mails its own health, which the notifications of Proxmox VE do not cover. What was answered
 * for those is taken over; a test mail shows that it works, otherwise nothing of it stays.
 */
function cephMail(config: ProjectConfig, locale: Locale): string[] {
  const t = MESSAGES[locale].engine.clusterScript;
  const m = t.msg;
  const { smtpServer } = config.notifications;
  const mailto = failureMail(config)?.to[0] ?? '';
  const login = mailLogin(config.notifications);
  const key = (k: string) => `mgr/alerts/${k}`;
  const set = (k: string, v: string) => `      run "$FIRST" ceph config set mgr ${key(k)} ${v} &&`;
  const take = (variable: string, known: string, question: string) =>
    known
      ? `  ${variable}=${/^[\w@.:/-]+$/.test(known) ? known : sq(known)}`
      : `  [ -n "\${${variable}+x}" ] || { ask ${sq(question)}; ${variable}="$ANSWER"; }`;
  return [
    `if have ceph && [ -n "$(timeout 30 ceph config get mgr ${key('smtp_host')} 2>/dev/null || true)" ]; then`,
    `  ${msg(m.cephMailThere)}`,
    'elif [ "$APPLY" -eq 0 ]; then',
    '  CHANGES=$((CHANGES + 1))',
    `  ${msg(m.wouldRun, '"$FIRST"', sq('ceph mgr module enable alerts'))}`,
    'else',
    take('N_MAIL', smtpServer, t.ask.cephServer),
    take('N_TO', mailto, t.ask.cephTo),
    ...(login ? [] : ['  N_LOGIN=()', "  N_USER=''"]),
    '  # What was asked for with the notifications just now is not asked twice.',
    `  if [ -z "\${N_USER+x}" ] && [ -n "$N_MAIL" ] && [ -n "$N_TO" ]; then`,
    '    N_LOGIN=()',
    `    ask ${sq(t.ask.cephUser)}; N_USER="$ANSWER"`,
    `    if [ -n "$N_USER" ]; then KIND=secret ask ${sq(t.ask.cephPassword)}; N_LOGIN=(--username "$N_USER" --password "$ANSWER"); fi`,
    '  fi',
    '  MAILS=0',
    `  if ${smtpServer ? '' : 'is_host "$N_MAIL" && '}[[ "$N_TO" == ?*@?* ]] && { [ -z "\${N_USER:-}" ] || [ -n "\${N_LOGIN[3]:-}" ]; }; then`,
    '    # The server comes last: with it, the module begins to mail.',
    '    if run "$FIRST" ceph mgr module enable alerts &&',
    set('smtp_port', login ? '465' : '25'),
    set('smtp_ssl', login ? 'true' : 'false'),
    '      { [ -z "${N_USER:-}" ] ||',
    `        { run "$FIRST" ceph config set mgr ${key('smtp_user')} "$N_USER" &&`,
    `          run "$FIRST" ceph config set mgr ${key('smtp_password')} "\${N_LOGIN[3]}"; }; } &&`,
    set('smtp_sender', sq(`ceph@${config.network.addressing.domain}`)),
    set('smtp_destination', '"$N_TO"'),
    set('interval', '5m'),
    `      run "$FIRST" ceph config set mgr ${key('smtp_host')} "$N_MAIL"; then`,
    `      ${msg(m.cephMailTest, '"$N_TO"')}`,
    '      # Right after it was switched on, the manager does not know the command yet.',
    '      for _ in 1 2 3 4 5 6; do',
    '        sleep 5',
    '        RC=0; timeout 60 ceph alerts send >/dev/null 2>&1 || RC=$?',
    '        if [ "$RC" -eq 124 ]; then break; fi',
    '        [ "$RC" -eq 0 ] || continue',
    '        # It says yes even if the mail did not go out: that shows in the health of Ceph.',
    '        sleep 10',
    '        grep -q ALERTS_SMTP_ERROR <<< "$(timeout 30 ceph health detail 2>/dev/null)" || MAILS=1',
    '        break',
    '      done',
    '    fi',
    '    # Half set up it would never mail, and nobody would notice. Sending once more clears its warning.',
    '    if [ "$MAILS" -eq 0 ]; then',
    `      ceph config rm mgr ${key('smtp_host')} >/dev/null 2>&1 || true`,
    '      timeout 30 ceph alerts send >/dev/null 2>&1 || true',
    '    fi',
    '  fi',
    `  [ "$MAILS" -eq 1 ] || LATER+=(${sq(t.later.cephMail)})`,
    'fi',
  ];
}

/** What is sent to the targets that are there, also when one is added to rules from before. */
function notificationMatchers(config: ProjectConfig, locale: Locale): string[] {
  const file = `"\${STRATAPROX_ROOT:-}${NOTIFY_CFG}"`;
  const all = targetsOf(config).map((x) => ({
    ...{ head: `${x.kind}: ${x.name}`, name: x.name },
    byHand: x.kind === 'webhook',
    /** The one rule it belongs to; '' = both. */
    only: hearsFailures(x) ? (hearsUpdates(x) ? '' : 'errors') : 'updates',
  }));
  const rules = matchersOf(config).flatMap((r) =>
    r.rule === 'system' ? [] : [`${NOTIFY_TARGET}-${r.rule}`],
  );
  const every = rules.length > 1;
  const several = all.length > 1;
  const any = all
    .filter((x) => !x.byHand)
    .map((x) => `grep -qxF ${sq(x.head)} ${file} 2>/dev/null`);
  return [
    "NOTIFY_RULES=\"$(cat <<'STRATAPROX_NOTIFY'",
    renderNotifications(config, locale)!.matchers.replace(/\n+$/, ''),
    'STRATAPROX_NOTIFY',
    ')"',
    ...(several
      ? [
          '# Only targets that are there: one that is missing would be an error at every message.',
          ...all.flatMap((x) => [
            `if ${x.byHand ? '' : '[ "$APPLY" -eq 1 ] && '}! grep -qxF ${sq(x.head)} ${file} 2>/dev/null; then`,
            `  NOTIFY_RULES="$(printf '%s\\n' "$NOTIFY_RULES" | grep -vxF $'\\ttarget ${x.name}')"`,
            'fi',
          ]),
        ]
      : []),
    `if [ "$APPLY" -eq 0 ] || ${any.join(' || ')}; then`,
    `append ${NOTIFY_CFG} ${sq(`matcher: ${NOTIFY_TARGET}-${matchersOf(config)[0]!.rule}`)} <<< "$NOTIFY_RULES"`,
    'fi',
    ...(several
      ? [
          '# rule_targets RULE: where it sends to now.',
          'rule_targets() {',
          `  awk -v head="matcher: $1" '/^[^[:space:]]/ { on = ($0 == head); next } on && $1 == "target" { print $2 }' ${file} 2>/dev/null`,
          '}',
          `for rule in ${rules.join(' ')}; do`,
          `  grep -qxF "matcher: $rule" ${file} 2>/dev/null || continue`,
          '  TO="$(rule_targets "$rule")"',
          '  RULE_TO=() RULE_NEW=0',
          '  while IFS= read -r x; do [ -z "$x" ] || RULE_TO+=(--target "$x"); done <<< "$TO"',
          ...all.flatMap((x) => [
            `  if ${every && x.only ? `[ "$rule" = ${NOTIFY_TARGET}-${x.only} ] && ` : ''}grep -qxF ${sq(x.head)} ${file} && ! grep -qxF ${x.name} <<< "$TO"; then`,
            `    RULE_TO+=(--target ${x.name}); RULE_NEW=1`,
            '  fi',
          ]),
          '  [ "$RULE_NEW" -eq 0 ] || run "$FIRST" pvesh set "/cluster/notifications/matchers/$rule" "${RULE_TO[@]}"',
          'done',
        ]
      : []),
  ];
}

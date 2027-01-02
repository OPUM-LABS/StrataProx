// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { derive } from '../model/derive.ts';
import { pbsStorageId } from '../model/backupTargets.ts';
import { mainStorageId } from '../model/extraStorage.ts';
import type { Guest } from '../model/guests.ts';
import type { ProjectData, Service } from '../model/schema.ts';
import { accessSection } from './accessRestore.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import { guestOrder } from './services.ts';
import { QUESTIONS, sq, type SetupScript } from './setupScript.ts';

/**
 * Brings the guests of a lost cluster back (PLAN.md, “Rebuild after a loss”, round 3): run on
 * the first server once the cluster, its storage and the backup server are set up. For every
 * guest of the project it takes the newest backup from before the chosen night, restores it on
 * the server it was on, onto its storage of before if that is there, and does not start it.
 *
 * A guest that is there is never touched, so the script can run again after something failed.
 * It notes what it restored: the deploy key refuses servers with guests, but not these.
 */

export const RESTORE_SCRIPT_FILENAME = 'strataprox-restore.sh';
/** IDs of the restored guests, on every server of the cluster. */
export const RESTORED_FILE = '/etc/pve/strataprox-restored';
const STORAGE = 'pbs1';

/** The guests to bring back; an idea for later was never there. */
export const toRestore = (project: Pick<ProjectData, 'guests'>): Guest[] =>
  project.guests.filter((g) => !g.draft);

/** Is this a project whose guests a script can bring back? */
export const canRestore = (project: ProjectData): boolean =>
  project.rebuild !== undefined && derive(project.config).usesPbs && toRestore(project).length > 0;

/** What others wait for comes first: under HA, then what starts with the server. */
const rank = (g: Guest) => (g.ha ? 0 : g.onboot ? 1 : 2);
/** The services come first, in the order they start; then the rest. */
export function restoreOrder(guests: readonly Guest[], services: readonly Service[] = []): Guest[] {
  const place = new Map(guestOrder(services).map((id, i) => [id, i]));
  const at = (g: Guest) => place.get(g.id) ?? place.size;
  return [...guests].sort((a, b) => at(a) - at(b) || rank(a) - rank(b) || a.id - b.id);
}

// Bash's own ${…}, apart from those of the templates below.
const ROOT = '${STRATAPROX_ROOT:-}';

const msg = (format: string, ...args: string[]) => ['msg', sq(format), ...args].join(' ');

/** The newest backup of each guest from before BEFORE (0 = any), from the list in JSON. */
const CHOOSE = String.raw`
# choose: "ID STATE VOLUME TIME LOCKED" for every guest that has a backup. STATE is ok, or late
# when all its backups are from after BEFORE.
choose() {
  BEFORE="$BEFORE" perl -MJSON::PP -0777 -e 'my $d = eval { decode_json(<STDIN> // "") };
    exit 1 unless ref $d eq "ARRAY";
    my (%ok, %late);
    for my $b (@$d) {
      my ($id, $at) = ($b->{vmid}, $b->{ctime});
      next unless $id && $at && $b->{volid} =~ m{^[\w.:/+-]+$};
      my $kind = ($b->{volid} =~ m{backup/ct/} ? "ct" : "vm") . $id;
      if ($ENV{BEFORE} && $at > $ENV{BEFORE}) {
        $late{$kind} = $b if !$late{$kind} || $at < $late{$kind}{ctime};
      } else {
        $ok{$kind} = $b if !$ok{$kind} || $at > $ok{$kind}{ctime};
      }
    }
    for my $k (sort keys %{{ %ok, %late }}) {
      my $b = $ok{$k} // $late{$k};
      print join(" ", $k, $ok{$k} ? "ok" : "late", $b->{volid}, $b->{ctime}, $b->{encrypted} ? 1 : 0), "\n";
    }'
}
when() { perl -MPOSIX=strftime -e 'print strftime("%Y-%m-%d %H:%M", localtime($ARGV[0]))' "$1"; }
# storages_of VOLUME: where the disks of this guest were, from the settings in its backup.
storages_of() {
  pvesm extractconfig "$1" 2>/dev/null |
    sed -nE 's/^(scsi|virtio|sata|ide|efidisk|tpmstate|mp|rootfs)[0-9]*: *([A-Za-z][A-Za-z0-9._-]*):(.*)$/\2 \3/p' |
    awk '$2 !~ /^iso\// { print $1 }' | sort -u
}
# bridges_of VOLUME: the bridges and VNets its network cards need.
bridges_of() {
  pvesm extractconfig "$1" 2>/dev/null | sed -n 's/^net[0-9]*:.*bridge=\([A-Za-z0-9_.-]*\).*/\1/p' | sort -u
}
`;

export function renderRestoreScript(
  project: ProjectData,
  plan: NetworkPlan,
  locale: Locale = 'en',
): SetupScript | null {
  if (!canRestore(project)) return null;
  const { config, rebuild } = project;
  const t = MESSAGES[locale].engine.restoreScript;
  const base = MESSAGES[locale].engine.script;
  const m = t.msg;
  const nodes = allNodes(config);
  const first = nodes[0]!;
  const hosts = nodes.map((n) => n.hostname);
  const guests = restoreOrder(toRestore(project), project.services);
  const section = (title: string) => ['', `# --- ${title}`, `section ${sq(title)}`];
  const before = rebuild!.at ? Math.floor(Date.parse(rebuild!.at) / 1000) : 0;
  const line = (g: Guest, i: number) => {
    const was = rebuild!.nodes?.[String(g.id)] ?? '';
    return [
      `${g.kind === 'container' ? 'ct' : 'vm'}${g.id}`,
      // A server the plan does not have any more: its guests spread over the others.
      hosts.includes(was) ? was : hosts[i % hosts.length],
      g.ha ? 1 : 0,
      g.pool || '-',
      g.name,
    ].join(' ');
  };

  const out: string[] = [
    '#!/usr/bin/env bash',
    `# ${t.title}`,
    `# ${base.project(config.meta.name.replace(/\s+/g, ' '), config.meta.pveVersion)}`,
    '#',
    ...t.intro.map((l) => `# ${l}`),
    '#',
    `#   bash ${RESTORE_SCRIPT_FILENAME}`,
    `#   bash ${RESTORE_SCRIPT_FILENAME} --apply`,
    'set -euo pipefail',
    '',
    `FIRST=${sq(first.hostname)}`,
    `MAIN=${sq(mainStorageId(config))}`,
    `# ${before ? t.before : t.newest}`,
    `BEFORE=${before}`,
    'addr() {',
    '  case "$1" in',
    ...nodes.map(
      (n) => `    ${n.hostname}) echo ${sq(roleIp(plan, 'management', n) ?? n.fqdn)} ;;`,
    ),
    '  esac',
    '}',
    'APPLY=0 CHANGES=0',
    `msg() { local f="$1"; shift; printf "$f\\n" "$@"; }`,
    `section() { printf '\\n== %s ==\\n' "$1"; }`,
    `fail() { msg "$@" >&2; exit 1; }`,
    'case "${1:-}" in',
    "  '') ;;",
    '  --apply) APPLY=1 ;;',
    `  *) echo "bash ${RESTORE_SCRIPT_FILENAME} [--apply]" >&2; exit 2 ;;`,
    'esac',
    '',
    ...QUESTIONS,
    'confirm() {',
    '  local q',
    '  q="$(msg "$@")"',
    `  question confirm "$q ${base.ask}" || return 1`,
    `  [[ "$REPLY" =~ ^[${base.yes}] ]]`,
    '}',
    '# on NODE CMD...: runs it there; other servers over SSH.',
    'on() {',
    '  local node="$1"; shift',
    '  if [ "$node" = "$FIRST" ]; then "$@" </dev/null; return; fi',
    '  ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10 "root@$(addr "$node")" "$(printf \'%q \' "$@")" </dev/null',
    '}',
    `storage_exists() { grep -qE "^[a-z]+: $1$" "${ROOT}/etc/pve/storage.cfg" 2>/dev/null; }`,
    `is_there() { compgen -G "${ROOT}/etc/pve/nodes/*/qemu-server/$1.conf" >/dev/null || compgen -G "${ROOT}/etc/pve/nodes/*/lxc/$1.conf" >/dev/null; }`,
    ...CHOOSE.trimEnd().split('\n'),
    '',
    `# ${t.columns}`,
    "GUESTS=$(cat <<'STRATAPROX_GUESTS'",
    ...guests.map(line),
    'STRATAPROX_GUESTS',
    ')',

    ...section(base.sections.checks),
    `if [ "$APPLY" -eq 1 ] && [ "$(id -u)" -ne 0 ]; then fail ${sq(m.needRoot)}; fi`,
    `[ "$(hostname -s)" = "$FIRST" ] || fail ${sq(base.msg.wrongHost)} "$FIRST" "$(hostname -s)"`,
    `if [ "$APPLY" -eq 1 ]; then ${msg(base.msg.modeApply)}; else ${msg(base.msg.modeDry)}; fi`,
    `storage_exists ${STORAGE} || fail ${sq(m.noBackupStorage)}`,
    `storage_exists "$MAIN" || fail ${sq(m.noStorage)} "$MAIN"`,
    `LIST="$(pvesh get "/nodes/$FIRST/storage/${STORAGE}/content" --content backup --output-format json 2>/dev/null | choose)" || fail ${sq(m.noList)}`,

    ...section(t.sections.guests),
    'TODO=() MISSING=() LOCKED=0',
    'while read -r kind node ha pool name; do',
    '  id="${kind#??}"',
    `  if is_there "$id"; then ${msg(m.there, '"$id"', '"$name"')}; continue; fi`,
    '  read -r _ state volume at locked <<<"$(printf \'%s\\n\' "$LIST" | grep "^$kind " || true)"',
    '  if [ -z "${state:-}" ]; then',
    `    ${msg(m.none, '"$id"', '"$name"')}`,
    '    MISSING+=("$id $name")',
    '    continue',
    '  fi',
    '  if [ "$state" = late ]; then',
    `    ${msg(m.late, '"$id"', '"$name"', '"$(when "$at")"', '"$volume"')}`,
    '    MISSING+=("$id $name")',
    '    continue',
    '  fi',
    '  if [ "$locked" = 1 ]; then LOCKED=1; fi',
    '  to=-',
    '  for s in $(storages_of "$volume"); do if ! storage_exists "$s"; then to="$MAIN"; fi; done',
    `  ${msg(m.plan, '"$id"', '"$name"', '"$(when "$at")"', '"$node"')}`,
    `  if [ "$to" != - ]; then ${msg(m.otherStorage, '"$to"')}; fi`,
    '  TODO+=("$kind $node $ha $pool $volume $to $name")',
    'done <<<"$GUESTS"',
    `if [ "$LOCKED" -eq 1 ] && [ ! -e "${ROOT}/etc/pve/priv/storage/${STORAGE}.enc" ]; then fail ${sq(m.noKey)}; fi`,

    ...section(t.sections.restore),
    'BRIDGES=() FAILED=()',
    'if [ "${#TODO[@]}" -eq 0 ]; then',
    '  :',
    'elif [ "$APPLY" -eq 0 ]; then',
    '  CHANGES=${#TODO[@]}',
    `  ${msg(m.would, '"${#TODO[@]}"')}`,
    `elif ! confirm ${sq(t.ask)} "\${#TODO[@]}"; then`,
    `  ${msg(m.notNow)}`,
    'else',
    '  n=0',
    '  for entry in "${TODO[@]}"; do',
    '    read -r kind node ha pool volume to name <<<"$entry"',
    '    id="${kind#??}" n=$((n + 1)) CHANGES=$((CHANGES + 1))',
    `    ${msg(m.restoring, '"$n"', '"${#TODO[@]}"', '"$id"', '"$name"', '"$node"')}`,
    '    options=()',
    '    if [ "$to" != - ]; then options+=(--storage "$to"); fi',
    '    if [ "$pool" != - ]; then',
    '      grep -qF "\\"poolid\\":\\"$pool\\"" <<< "$(pveum pool list --output-format json 2>/dev/null | tr -d " ")" || pveum pool add "$pool"',
    '      options+=(--pool "$pool")',
    '    fi',
    '    if [[ "$kind" == ct* ]]; then command=(pct restore "$id" "$volume"); else command=(qmrestore "$volume" "$id"); fi',
    `    echo "$id" >>"${ROOT}${RESTORED_FILE}"`,
    '    if ! on "$node" "${command[@]}" ${options[@]+"${options[@]}"}; then',
    `      ${msg(m.failed, '"$id"', '"$name"')}`,
    '      FAILED+=("$id $name")',
    '      continue',
    '    fi',
    '    for b in $(bridges_of "$volume"); do',
    `      if ! on "$node" test -e "${ROOT}/sys/class/net/$b"; then BRIDGES+=("$id $name: $b"); fi`,
    '    done',
    '    # Not started, also not by HA.',
    '    if [ "$ha" = 1 ]; then ha-manager add "$kind_ha" --state stopped || true; fi'.replace(
      '"$kind_ha"',
      '"${kind%%[0-9]*}:$id"',
    ),
    '  done',
    'fi',

    ...accessSection(rebuild!.kept, hosts, locale),

    ...section(base.sections.done),
    'if [ "${#BRIDGES[@]}" -gt 0 ]; then',
    `  ${msg(m.bridges)}`,
    '  printf \'!   %s\\n\' "${BRIDGES[@]}"',
    'fi',
    'if [ "${#FAILED[@]}" -gt 0 ]; then',
    `  ${msg(m.someFailed)}`,
    '  printf \'!   %s\\n\' "${FAILED[@]}"',
    'fi',
    'if [ "${#MISSING[@]}" -gt 0 ]; then',
    `  ${msg(m.missing)}`,
    '  printf \'!   %s\\n\' "${MISSING[@]}"',
    'fi',
    'if [ "$CHANGES" -eq 0 ]; then',
    `  ${msg(base.msg.nothingChanged)}`,
    'elif [ "$APPLY" -eq 1 ]; then',
    `  ${msg(m.done)}`,
    'else',
    `  ${msg(base.msg.modeDry)}`,
    'fi',
  ];
  return { filename: RESTORE_SCRIPT_FILENAME, code: out.join('\n').replace(/\bpbs1\b/g, pbsStorageId(config)) + '\n', covers: [] }; // prettier-ignore
}

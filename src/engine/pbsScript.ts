// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { asksAlready, TIME_FILE, timeServers, timeSources } from './timeServers.ts';
import { derive, pbsStore } from '../model/derive.ts';
import { namespaceCommand, pbsLevels, pbsToken } from '../model/pbsNamespace.ts';
import { deviceName } from '../model/naming.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { generateChecklist } from './checklistGenerator.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { QUESTIONS, sq, type SetupScript } from './setupScript.ts';

/**
 * Backup server script (PLAN.md v1.25), run on the Proxmox Backup Server once it is
 * installed: repositories, updates, the datastore, the cluster's write-only token, pruning,
 * garbage collection and verification; with `--offsite` the pull copy on the second one.
 *
 * It runs the commands of the plan's own backup steps, each behind a check whether that
 * entry exists already. Without options it only shows them. It never formats a disk: if
 * nothing is mounted at the datastore's path it asks before using the system disk. Token
 * secrets are shown once by Proxmox Backup Server and not stored by the script.
 *
 * After a loss the disk with the old backups can still be there. A datastore found at the path is
 * used again, never made anew, and pruning waits until someone says that all guests are back: new
 * backups of the same guest IDs would push the old ones out.
 *
 * Run by the StrataProx app (STRATAPROX_ASK, PLAN.md v2.0 item 5) it asks in the app, and it
 * shows no token secret: it keeps the cluster's one in the run's `hand-over` file, which the app
 * takes once and hands to the cluster script. The read-only token for the offsite copy is left
 * to be made by hand, where the offsite server is set up.
 */

export const PBS_SCRIPT_FILENAME = 'strataprox-pbs.sh';

/** The name the steps carry for a backup server the plan gives no name. */
export const UNNAMED_BACKUP = 'backup';

/**
 * The backup server the app can set up: a Proxmox Backup Server of its own with an address,
 * not a VM of the cluster, which the app does not make yet (PLAN.md v2.0 item 5). Its name is
 * in the plan only with `{type}` in the name pattern; `named` tells.
 */
export function deployableBackup(
  config: ProjectConfig,
): { hostname: string; address: string; named: boolean } | null {
  const { pbsPlacement, pbsAddress } = config.backup;
  if (!derive(config).usesPbs || pbsPlacement === 'vm' || !pbsAddress) return null;
  const name = deviceName(config, 'pbs');
  return { hostname: name ?? UNNAMED_BACKUP, address: pbsAddress, named: name !== null };
}

/** Of the offsite copy, which StrataProx always makes itself. */
const OFFSITE_STORE = 'store1';
const PBM = 'proxmox-backup-manager';
/** There while the backups of before a rebuild must not be pruned. */
const KEEP_OLD = '/etc/proxmox-backup/strataprox-keep-old';

export function renderPbsScript(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
): SetupScript | null {
  if (!derive(config).usesPbs) return null;
  const store = pbsStore(config);
  /** The one whose secret the app hands to the cluster script. */
  const own = pbsToken(config);
  const levels = pbsLevels(config);
  /** Where its backups lie below the datastore. */
  const space = levels.map((l) => `/ns/${l.name}`).join('');
  const t = MESSAGES[locale].engine.pbsScript;
  const base = MESSAGES[locale].engine.script;
  const m = t.msg;
  const offsite = config.backup.offsiteCopy;
  const msg = (format: string, ...args: string[]) => ['msg', sq(format), ...args].join(' ');
  const section = (title: string) => ['', `# --- ${title}`, `section ${sq(title)}`];
  const steps = generateChecklist(config, plan, locale);
  const commands = (id: string) =>
    (steps.find((s) => s.id === id)?.commands ?? '')
      .split('\n')
      .filter((l) => l.startsWith(`${PBM} `))
      .map((l) => l.replace(/\s{3}#.*$/, ''));

  /** Before the command of the prune job: not while old backups must stay. */
  const pruneWaits = [
    `elif [ "$REUSED" -eq 1 ] || { [ -e "$KEEP_OLD" ] && { [ "$APPLY" -eq 0 ] || ! confirm ${sq(t.askPrune)}; }; }; then`,
    `  ${msg(m.pruneWaits)}`,
  ];
  /** A step's command behind the check whether its result exists. */
  const guarded = (line: string): string[] => {
    const token = /^\S+ user generate-token (\S+) (\S+)/.exec(line);
    if (token) {
      const id = `${token[1]}!${token[2]}`;
      const app =
        id === own
          ? [
              '  CHANGES=$((CHANGES + 1))',
              `  ${msg(base.msg.running, sq(line))}`,
              `  SECRET="$(${line} | tr -d ' \\n' | sed -n 's/.*"value":"\\([^"]*\\)".*/\\1/p')"`,
              `  if [ -z "$SECRET" ]; then fail ${sq(m.tokenUnread(own))}; fi`,
              `  (umask 077; printf 'secret %s\\n' "$SECRET" >>"$STRATAPROX_ASK/hand-over")`,
              `  ${msg(m.tokenKept)}`,
            ]
          : [`  ${msg(m.tokenByHand, sq(id), sq(line))}`];
      return [
        ...(id === own
          ? [
              '# A cluster that was set up anew does not know the secret of the token that is here.',
              `if [ "$APPLY" -eq 1 ] && pbs_has 'user list-tokens ${token[1]}' '${token[2]}"' && confirm ${sq(t.askNewSecret(own))}; then`,
              `  run ${PBM} user delete-token ${token[1]} ${token[2]}`,
              'fi',
            ]
          : []),
        `if pbs_has 'user list-tokens ${token[1]}' '${token[2]}"'; then`,
        `  ${msg(m.tokenExists, sq(id))}`,
        'elif [ -n "${STRATAPROX_ASK:-}" ] && [ "$APPLY" -eq 1 ]; then',
        ...app,
        'else',
        `  run ${line}`,
        `  if [ "$APPLY" -eq 1 ]; then question text ${sq(t.copySecret)} || true; fi`,
        'fi',
      ];
    }
    const acl = /^\S+ acl update (\S+) (\S+) --auth-id '([^']+)'/.exec(line);
    const created = /^\S+ (\S+) create (\S+)/.exec(line);
    const gc = /datastore update (\S+) --gc-schedule '([^']+)'/.exec(line);
    // One of another name does the same for this datastore.
    const job = /^\S+ (?:prune|verify)-job create \S+ --store (\S+)/.exec(line)?.[1];
    // Of a part of it, only one for the same part.
    const part = / --ns (\S+)/.exec(line)?.[1];
    const [list, patterns, name] = acl
      ? [
          'acl list',
          [`"path":"${acl[1]}"`, `"roleid":"${acl[2]}"`, `"ugid":"${acl[3]}"`],
          `${acl[3]}: ${acl[2]}`,
        ]
      : created
        ? [
            `${created[1]} list`,
            [
              ...(part ? [`"ns":"${part}"`] : []),
              job
                ? `"store":"${job}"`
                : `"${created[1] === 'user' ? 'userid' : /-job$/.test(created[1]!) ? 'id' : 'name'}":"${created[2]}"`,
            ],
            `${created[1]} ${created[2]}`,
          ]
        : [
            `datastore show ${gc?.[1]}`,
            [
              // It counts for the whole datastore: with other clusters in it, the first one decides.
              levels.length > 0 ? '"gc-schedule":' : `"gc-schedule":"${gc?.[2]}"`,
            ],
            `gc-schedule ${gc?.[2]}`,
          ];
    return [
      `if pbs_has ${sq(list)} ${patterns.map(sq).join(' ')}; then`,
      `  ${msg(m.exists, sq(name))}`,
      ...(line.includes(' prune-job create ') ? pruneWaits : []),
      'else',
      `  run ${line}`,
      'fi',
    ];
  };

  /** The same time servers as the cluster; the copy elsewhere may not reach them. */
  const timeLines = (): string[] => {
    const file = `F="$ROOT${TIME_FILE}"`;
    const reload = `run chronyc reload sources || ${msg(base.msg.timeLater)}`;
    if (timeServers(config).length === 0)
      return [
        '',
        '# Time servers of an earlier plan.',
        file,
        `if [ -f "$F" ]; then run rm -f "$F"; ${reload}; fi`,
      ];
    return [
      ...(offsite ? ['', 'if [ "$OFFSITE" -eq 0 ]; then'] : []),
      ...section(base.sections.time),
      file,
      `TIME=${sq(timeSources(config))}`,
      'if [ ! -d "$ROOT/etc/chrony" ]; then',
      `  ${msg(m.noChrony)}`,
      `elif [ ! -f "$F" ] && ${asksAlready(config, '"$ROOT"')}; then`,
      `  ${msg(base.msg.timeRight)}`,
      'elif [ -f "$F" ] && [ "$(cat "$F")" = "$TIME" ]; then',
      `  ${msg(base.msg.unchanged, '"$F"')}`,
      'else',
      '  CHANGES=$((CHANGES + 1))',
      '  if [ "$APPLY" -eq 0 ]; then',
      `    ${msg(base.msg.wouldChange, '"$F"')}`,
      '  else',
      '    mkdir -p "${F%/*}"',
      `    printf '%s\\n' "$TIME" >"$F"`,
      `    ${msg(base.msg.written, '"$F"')}`,
      '  fi',
      `  ${reload}`,
      'fi',
      ...(offsite ? ['fi'] : []),
    ];
  };

  const out: string[] = [
    '#!/usr/bin/env bash',
    `# ${t.title}`,
    `# ${base.project(config.meta.name.replace(/\s+/g, ' '), config.meta.pveVersion)}`,
    '#',
    ...t.intro.map((l) => `# ${l}`),
    '#',
    `#   bash ${PBS_SCRIPT_FILENAME}`,
    `#   bash ${PBS_SCRIPT_FILENAME} --apply`,
    ...(offsite ? [`#   bash ${PBS_SCRIPT_FILENAME} --offsite --apply`] : []),
    'set -euo pipefail',
    '',
    'APPLY=0 OFFSITE=0 CHANGES=0',
    'ROOT="${STRATAPROX_ROOT:-}"',
    `NAME=${store} KEEP_OLD="$ROOT${KEEP_OLD}" REUSED=0`,
    '',
    'usage() {',
    `  cat <<'STRATAPROX_USAGE'`,
    `${base.usage}: bash ${PBS_SCRIPT_FILENAME} [--apply]${offsite ? ' [--offsite]' : ''}`,
    `  --apply    ${t.options.apply}`,
    ...(offsite ? [`  --offsite  ${t.options.offsite}`] : []),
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
    ...(offsite ? ['    --offsite) OFFSITE=1 ;;'] : []),
    '    -h | --help) usage; exit 0 ;;',
    `    *) msg ${sq(base.msg.unknownOption)} "$arg" >&2; usage >&2; exit 2 ;;`,
    '  esac',
    'done',
    '',
    ...(offsite ? [`if [ "$OFFSITE" -eq 1 ]; then NAME=${OFFSITE_STORE}; fi`] : []),
    'STORE="/mnt/datastore/$NAME"',
    '',
    ...QUESTIONS,
    '# confirm FORMAT [VALUE...]',
    'confirm() {',
    '  local q',
    '  q="$(msg "$@")"',
    `  question confirm "$q ${base.ask}" || return 1`,
    `  [[ "$REPLY" =~ ^[${base.yes}] ]]`,
    '}',
    '',
    '# run CMD...: show it in a dry run, run it with --apply.',
    'run() {',
    '  CHANGES=$((CHANGES + 1))',
    '  if [ "$APPLY" -eq 0 ]; then',
    `    ${msg(base.msg.wouldRun, '"$*"')}`,
    '    return 0',
    '  fi',
    `  ${msg(base.msg.running, '"$*"')}`,
    '  "$@"',
    '}',
    '',
    '# pbs_has "LIST COMMAND" PATTERN...: does one entry of the list match every pattern?',
    'pbs_has() {',
    '  local objs list="$1" p; shift',
    `  objs="$(${PBM} $list --output-format json 2>/dev/null | tr -d ' \\n' | sed 's/},{/}\\n{/g' || true)"`,
    '  for p in "$@"; do objs="$(printf \'%s\\n\' "$objs" | grep -F "$p" || true)"; done',
    '  [ -n "$objs" ]',
    '}',
    ...section(base.sections.checks),
    `if [ "$APPLY" -eq 1 ] && [ "$(id -u)" -ne 0 ]; then fail ${sq(m.needRoot)}; fi`,
    `command -v ${PBM} >/dev/null 2>&1 || fail ${sq(m.notPbs)}`,
    `if [ "$APPLY" -eq 1 ]; then ${msg(base.msg.modeApply)}; else ${msg(base.msg.modeDry)}; fi`,
    ...timeLines(),
    ...section(base.sections.repos),
  ];

  // Its own licence, not that of Proxmox VE.
  if (config.backup.pbsSubscription === 'none') {
    out.push(
      '# Debian release of this server: trixie (PBS 4) or bookworm (PBS 3).',
      'CODENAME="$(. "$ROOT/etc/os-release" && echo "$VERSION_CODENAME")"',
      `if [ -n "$(grep -rhs '^[^#]*pbs-no-subscription' "$ROOT/etc/apt/sources.list" "$ROOT/etc/apt/sources.list.d" || true)" ]; then`,
      `  ${msg(m.reposDone)}`,
      'else',
      '  CHANGES=$((CHANGES + 1))',
      '  if [ "$APPLY" -eq 0 ]; then',
      `    ${msg(m.reposWould)}`,
      '  elif [ "$CODENAME" = bookworm ]; then',
      `    echo 'deb http://download.proxmox.com/debian/pbs bookworm pbs-no-subscription' >"$ROOT/etc/apt/sources.list.d/pbs-no-subscription.list"`,
      '  else',
      `    printf 'Types: deb\\nURIs: http://download.proxmox.com/debian/pbs\\nSuites: %s\\nComponents: pbs-no-subscription\\nSigned-By: /usr/share/keyrings/proxmox-archive-keyring.gpg\\n' "$CODENAME" >"$ROOT/etc/apt/sources.list.d/proxmox.sources"`,
      '  fi',
      'fi',
      '# The enterprise repository needs a subscription key: switch it off.',
      'F="$ROOT/etc/apt/sources.list.d/pbs-enterprise.sources"',
      `if [ -f "$F" ] && ! grep -q '^Enabled: no' "$F"; then run bash -c 'echo "Enabled: no" >>"$1"' _ "$F"; fi`,
      'F="$ROOT/etc/apt/sources.list.d/pbs-enterprise.list"',
      `if grep -qs '^deb' "$F"; then run sed -i 's/^deb/# deb/' "$F"; fi`,
    );
  } else {
    out.push(
      `if grep -qiw active <<< "$(${PBM} subscription get 2>/dev/null)"; then`,
      `  ${msg(base.msg.subscriptionActive)}`,
      'elif [ "$APPLY" -eq 0 ]; then',
      `  ${msg(m.subscription)}`,
      'else',
      `  question text ${sq(base.askKey)} || true`,
      '  KEY="$REPLY"',
      `  if [ -n "$KEY" ]; then run ${PBM} subscription set "$KEY" || KEY=''; fi`,
      `  if [ -z "$KEY" ]; then ${msg(m.subscription)}; fi`,
      'fi',
    );
  }

  out.push(
    ...section(base.sections.upgrade),
    `if [ "$APPLY" -eq 1 ]; then apt-get update || ${msg(base.msg.updateFailed)}; fi`,
    `UPDATES="$(apt-get -s full-upgrade 2>/dev/null | grep -c '^Inst ' || true)"`,
    'if [ "${UPDATES:-0}" -eq 0 ]; then',
    `  ${msg(base.msg.upToDate)}`,
    'elif [ "$APPLY" -eq 0 ]; then',
    `  ${msg(base.msg.wouldRun, sq('apt-get full-upgrade'))}`,
    `elif confirm "$(${msg(base.msg.askUpgrade, '"$UPDATES"')})"; then`,
    '  run apt-get full-upgrade',
    'else',
    `  ${msg(base.msg.upgradeHint)}`,
    'fi',
    ...section(t.sections.datastore),
    '# owners DIR: the file with the owner of every backed-up guest there, in every namespace.',
    'owners() { find "$1" -name .chunks -prune -o \\( -path "*/vm/*/owner" -o -path "*/ct/*/owner" \\) -type f -print 2>/dev/null || true; }',
    '# keep_old: from now on pruning waits.',
    'keep_old() {',
    '  REUSED=1',
    '  if [ "$APPLY" -eq 1 ]; then mkdir -p "$(dirname "$KEEP_OLD")"; : >"$KEEP_OLD"; fi',
    '}',
    `if pbs_has 'datastore list' '"name":"'"$NAME"'"'; then`,
    `  ${msg(m.exists, '"datastore $NAME"')}`,
    '  # It can lie somewhere else.',
    `  STORE="$(${PBM} datastore show "$NAME" --output-format json 2>/dev/null | tr -d '\\n' | sed -n 's/.*"path": *"\\([^"]*\\)".*/\\1/p')"`,
    `  OLD="$(owners "$ROOT$STORE${space}" | wc -l | tr -d ' ')"`,
    '  # The backups of a cluster that was lost, on a server that was not.',
    `  if [ "$OLD" -gt 0 ] && [ ! -e "$KEEP_OLD" ] && ! pbs_has 'prune-job list' '"store":"'"$NAME"'"'; then keep_old; fi`,
    'elif [ -d "$ROOT$STORE/.chunks" ]; then',
    '  OLD="$(owners "$ROOT$STORE" | wc -l | tr -d \' \')"',
    `  ${msg(m.oldFound, '"$STORE"', '"$OLD"')}`,
    `  if [ "$APPLY" -eq 1 ] && ! confirm ${sq(t.askReuse)}; then`,
    `    ${msg(m.oldLeft)}`,
    '    exit 0',
    '  fi',
    '  # First, so that pruning waits also when something stops this script right after.',
    '  keep_old',
    `  run ${PBM} datastore create "$NAME" "$STORE" --reuse-datastore true || fail ${sq(m.reuseFailed)} "$NAME"`,
    'else',
    '  if ! mountpoint -q "$STORE"; then',
    `    ${msg(m.notMounted, '"$STORE"')}`,
    `    if [ "$APPLY" -eq 1 ] && ! confirm ${sq(t.askSystemDisk)}; then`,
    `      ${msg(m.mountFirst, '"$STORE"', '"$NAME"')}`,
    '      exit 0',
    '    fi',
    '  fi',
    `  run ${PBM} datastore create "$NAME" "$STORE"`,
    'fi',
  );

  const offsiteLines = offsite ? commands('backup.offsite') : [];
  const second = offsiteLines.findIndex((l) => l.includes(' datastore create '));
  if (offsite) {
    const server = config.backup.pbsAddress;
    out.push(
      '',
      'if [ "$OFFSITE" -eq 1 ]; then',
      ...section(t.sections.copy),
      `if pbs_has 'remote list' '"name":"primary"'; then`,
      `  ${msg(m.exists, sq('remote primary'))}`,
      'elif [ "$APPLY" -eq 0 ]; then',
      '  CHANGES=$((CHANGES + 1))',
      `  ${msg(m.remoteWould)}`,
      'else',
      `  read -r -p ${sq(`${t.askPrimary(server)} `)} SERVER || true`,
      `  SERVER="\${SERVER:-${server}}"`,
      `  read -r -p ${sq(`${t.askFingerprint} `)} PRINT || true`,
      `  read -r -s -p ${sq(`${t.askSecret} `)} SECRET || true`,
      '  echo',
      `  if [ -z "$SERVER" ] || [ -z "$PRINT" ] || [ -z "$SECRET" ]; then fail ${sq(m.remoteLater)}; fi`,
      '  CHANGES=$((CHANGES + 1))',
      `  ${msg(m.remoteAdd, '"$SERVER"')}`,
      `  ${PBM} remote create primary --host "$SERVER" --auth-id 'sync@pbs!offsite' --fingerprint "$PRINT" --password "$SECRET"`,
      'fi',
      ...offsiteLines.slice(second + 1).flatMap(guarded),
      'else',
    );
  }
  out.push(
    ...section(t.sections.access),
    ...levels.flatMap((l) => [
      `if [[ "$(proxmox-backup-debug api get "/admin/datastore/$NAME/namespace" --output-format json 2>/dev/null | tr -d ' \\n' || true)" == *'"ns":"${l.full}"'* ]]; then`,
      `  ${msg(m.exists, sq(`namespace ${l.full}`))}`,
      'else',
      `  run ${namespaceCommand(config, l)}`,
      'fi',
    ]),
    ...commands('backup.pbs-connect')
      .filter((l) => !l.includes(' cert info'))
      .flatMap(guarded),
    '# The cluster only sees backups that belong to its token. Those of a lost one can belong to',
    '# another; those of a second cluster on this server do, too, so every owner is asked about.',
    `OTHERS="$(owners "$ROOT$STORE${space}" | while read -r f; do echo "$(cat "$f") \${f#"$ROOT$STORE/"}"; done | grep -v '^${own} ' | sort || true)"`,
    'for owner in $(printf \'%s\\n\' "$OTHERS" | cut -d" " -f1 | uniq); do',
    `  N="$(printf '%s\\n' "$OTHERS" | grep -cF "$owner ")"`,
    `  if [ "$APPLY" -eq 0 ]; then ${msg(m.ownerOther, '"$N"', '"$owner"')}; continue; fi`,
    `  confirm ${sq(t.askOwner)} "$N" "$owner" || continue`,
    '  while read -r who path; do',
    '    [ "$who" = "$owner" ] || continue',
    '    group="${path%/owner}"; id="${group##*/}"; group="${group%/*}"; type="${group##*/}"',
    '    # ns/a/ns/b/vm/100/owner: the namespace a/b.',
    '    space="$(printf \'%s/\' "${group%"$type"}" | sed \'s|ns/||g; s|/*$||\')"',
    `    run proxmox-backup-debug api create "/admin/datastore/$NAME/change-owner" --backup-type "$type" --backup-id "$id" --new-owner ${sq(own)} \${space:+--ns "$space"} </dev/null`,
    '  done <<<"$OTHERS"',
    'done',
    ...section(t.sections.jobs),
    ...commands('backup.pbs-maintenance').flatMap(guarded),
    '# Pruning is on: nothing has to wait any more.',
    `if [ "$APPLY" -eq 1 ] && [ -e "$KEEP_OLD" ] && pbs_has 'prune-job list' '"store":"'"$NAME"'"'; then rm -f "$KEEP_OLD"; fi`,
  );
  if (offsite)
    out.push(
      ...section(t.sections.offsiteAccess),
      ...offsiteLines.slice(0, second).flatMap(guarded),
      'fi',
    );

  out.push(
    ...section(base.sections.done),
    'if [ "$CHANGES" -eq 0 ]; then',
    `  ${msg(base.msg.nothingChanged)}`,
    'elif [ "$APPLY" -eq 1 ]; then',
    `  ${msg(m.done)}`,
    'else',
    `  ${msg(base.msg.modeDry)}`,
    'fi',
    'if [ "$OFFSITE" -eq 0 ]; then',
    `  ${msg(m.fingerprint)}`,
    `  ${PBM} cert info 2>/dev/null | grep -i fingerprint || true`,
    '  # The app hands the fingerprint to the cluster script, with the secret.',
    '  if [ -n "${STRATAPROX_ASK:-}" ] && [ "$APPLY" -eq 1 ]; then',
    `    PRINT="$(${PBM} cert info 2>/dev/null | grep -i fingerprint | sed 's/^[^:]*: *//' || true)"`,
    `    if [ -n "$PRINT" ]; then printf 'fingerprint %s\\n' "$PRINT" >>"$STRATAPROX_ASK/hand-over"; fi`,
    '  fi',
    'fi',
  );

  return {
    filename: PBS_SCRIPT_FILENAME,
    code: out.join('\n') + '\n',
    covers: ['backup.pbs-maintenance', ...(offsite ? ['backup.offsite'] : [])],
  };
}

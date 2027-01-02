// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { jobCommand } from './backupJobs.ts';
import { backupNowCommand, backupNowWay, type NowWay } from './backupNow.ts';
import { testCopyName } from './testCopy.ts';
import { coverWay, idsOfJob, uncoveredGuests, type CoverWay } from './coverGuests.ts';
import { hasCeph } from '../model/extraStorage.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { runningState } from '../lib/operation.ts';
import { ROUND_STEPS, type RoundKind, type RoundStep } from '../lib/serviceTypes.ts';
import type { ProjectConfig, ProjectData, RestoreTest, UpdateRound } from '../model/schema.ts';
import { currentReads, type LiveGuest, type ServerFacts } from '../model/serverFacts.ts';
import { readGuests } from './guestLoad.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes, roleIp } from './networkRenderer.ts';
import { peersOf } from './nicRename.ts';
import { NIC_SCRIPT, nicRenameScript } from './nicRenameScript.ts';
import { candidates, listCommand, restoreCommands, startCommands } from './restoreTest.ts';
import { INSIDE_TAG } from './insideScript.ts';
import { START_WAIT, startupLines, type StartupLine } from './services.ts';
import { sq } from './setupScript.ts';
import { currentServer, partsOf, serverUpdates, setNoout, sharesDisks, usesHa, type RoundGuest } from './updateRound.ts'; // prettier-ignore

/**
 * What StrataProx runs itself in the rounds through the servers: the same as the commands these
 * pages show, but each step looks first, can be run a second time, and says whether it came to
 * its end. It is made from the project, where a name could be anything, so all are checked. Pure.
 *
 * A step runs apart from the connection (`detached`): an update restarts the network, and what
 * hangs on a connection would stop in the middle.
 *
 * For tests, STRATAPROX_ROOT moves every path, and STRATAPROX_WAIT shortens the waits.
 */

/** The exit code when nothing was done, or something is left that somebody has to look at. */
export const ROUND_BLOCKED = 3;
/** No step of ours is there to go on with. */
export const ROUND_GONE = 5;
const HOST = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62})$/;

export interface RoundTask {
  kind: RoundKind;
  step: RoundStep;
  /** The number of the server. */
  server: number;
  /** For the list of its backups, before a test has begun, and for the steps about one guest. */
  guest?: number;
  /** The VMs StrataProx may look into from now on, or no longer. */
  guests?: readonly number[];
}
type Project = Pick<
  ProjectData,
  | 'config'
  | 'servers'
  | 'change'
  | 'asRuns'
  | 'updateRound'
  | 'nicRound'
  | 'restoreTests'
  | 'services'
  | 'guests'
>;

/** Where a server is reached: as it was read, else as it was planned. */
export function serverAddress(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  node: number,
): string {
  const read = currentReads(servers)[String(node)]?.management?.cidr.split('/')[0];
  const planned = allNodes(config).find((n) => n.index === node);
  return (
    read ?? (planned && roleIp(planNetwork(config), 'management', planned)?.split('/')[0]) ?? ''
  );
}

/** The script of a step and the server it is for; null when the project does not hold it. */
export function roundScript(
  project: Project,
  task: RoundTask,
  locale: Locale,
): { host: string; script: string } | null {
  const { step, kind } = task;
  if (!(ROUND_STEPS[kind] as readonly RoundStep[]).includes(step)) return null;
  const { config } = runningState(project);
  const host = serverUpdates(config, project.servers).find((s) => s.node === task.server)?.host;
  if (!host || !HOST.test(host)) return null;
  const say = messages(locale);
  if (step === 'restart')
    return { host, script: restart(host, partsOf(config).length === 2, hasCeph(config), say) };
  if (step === 'off') {
    // Only the one that somebody has taken out, and once its guests are gone.
    const r = project.updateRound;
    if (r?.for !== 'maintenance' || r.part !== 'update' || currentServer(r) !== task.server) return null; // prettier-ignore
    return {
      host,
      script: restart(host, partsOf(config).length === 2, hasCeph(config), say, true),
    };
  }
  const body = bodyOf(project, config, task, host, locale, say);
  const what = MESSAGES[locale].guided.run.do[step](host);
  return body === null ? null : { host, script: detached(host, body, say, what) };
}

type Say = ReturnType<typeof messages>;
function messages(locale: Locale) {
  const m = MESSAGES[locale].guided.run.script;
  const line =
    (fn: string) =>
    (text: string, ...args: string[]) =>
      [fn, sq(text), ...args].join(' ');
  return { m, say: line('say'), bad: line('bad') };
}

function bodyOf(
  project: Project,
  config: ProjectConfig,
  { kind, step, server, guest, guests }: RoundTask,
  host: string,
  locale: Locale,
  s: Say,
): string | null {
  if (step === 'noout')
    return setNoout(config) ? `${mayStop(s)}${setNoout(config)} && ${s.say(s.m.noout)}` : null;
  if (step === 'lists') return lists(allNodes(config).length > 1, s);
  if (step === 'noout-off') return setNoout(config) ? 'ceph osd unset noout && ceph -s' : null;
  if (step === 'look' || step === 'look-off') {
    // Only those the project knows as VMs of this server.
    const there = readGuests(config, project.servers)?.guests ?? [];
    const mine = there.filter((g) => g.type === 'vm' && g.node === host && guests?.includes(g.id));
    return mine.length > 0 ? look(mine, step === 'look', s) : null;
  }
  if (kind === 'services') {
    const lines = startupLines({ ...project, config }).filter((l) => l.node === host && !l.ha);
    return lines.length > 0 ? order(lines, s) : null;
  }
  if (step === 'save') {
    const way = backupNowWay(config, project.servers, guest);
    return way && way.guest.node === host ? save(way, s) : null;
  }
  if (kind === 'backups') {
    const way = coverWay({ config, servers: project.servers });
    const mine = uncoveredGuests(project).filter((g) => guests?.includes(g.id));
    return way && mine.length > 0
      ? cover(
          way,
          mine.map((g) => g.id),
          s,
        )
      : null;
  }
  if (kind === 'guest') {
    const g = readGuests(config, project.servers)?.guests.find((x) => x.id === guest);
    return g ? guestBody(step, g, s) : null;
  }
  if (kind === 'restore') return restoreBody(project, config, step, host, guest, s);
  const round: UpdateRound | undefined = kind === 'nics' ? project.nicRound : project.updateRound;
  if (!round) return null;
  const mine = round.guests.filter((g) => g.node === host);
  if (mine.some((g) => g.to !== '' && !HOST.test(g.to))) return null;
  switch (step) {
    case 'empty':
      return empty(mine, usesHa(round, config), sharesDisks(config), s);
    case 'back':
      return back(mine, usesHa(round, config), sharesDisks(config), s);
    case 'update':
      return update(s);
    case 'prepare': {
      const names = project.nicRound?.names[String(server)];
      if (!names?.length) return null;
      const peers = peersOf(server, project.servers);
      return prepare(nicRenameScript(host, names, peers, locale), s);
    }
    case 'undo':
    case 'done':
      return `[ -f "$ROOT/root/${NIC_SCRIPT}" ] || { ${s.say(s.m.noNicScript)}; exit ${ROUND_BLOCKED}; }
bash "$ROOT/root/${NIC_SCRIPT}" --${step}`;
    default:
      return null;
  }
}

/**
 * Starts one guest, or restarts it: gently, or by cutting its power when it no longer reacts.
 * It is told where the guest is now, as it can have moved since the last read.
 */
function guestBody(step: RoundStep, g: Pick<LiveGuest, 'id' | 'type'>, { m, say }: Say) {
  const c = g.type === 'vm' ? 'qm' : 'pct';
  const id = String(g.id);
  const until = (wanted: string) =>
    `for _ in $(seq "$TRIES"); do ${wanted} && break; sleep 2; done`;
  const start = `${c} start ${id} || { ${say(m.notStarted, id)}; exit 1; }
${until(`is_on ${c} ${id}`)}
is_on ${c} ${id} || { ${say(m.notStarted, id)}; exit 1; }
${say(m.guestRuns, id)}`;
  const head = `TRIES=\${STRATAPROX_WAIT:-45}
AT=$(node_of ${id}) || { ${say(m.guestGone, id)}; exit ${ROUND_BLOCKED}; }
[ "$AT" = "$HOST" ] || { ${say(m.guestElsewhere, id, '"$AT"')}; exit ${ROUND_BLOCKED}; }`;
  switch (step) {
    case 'guest-start':
      return `${head}
if is_on ${c} ${id}; then ${say(m.guestRuns, id)}; exit 0; fi
${start}`;
    case 'guest-reboot':
      return `${head}
is_on ${c} ${id} || { ${say(m.guestOff, id)}; exit ${ROUND_BLOCKED}; }
${c} reboot ${id} --timeout 120 || { ${say(m.noReboot, id)}; exit 1; }
${say(m.guestRestarts, id)}`;
    case 'guest-force':
      return `${head}
if is_on ${c} ${id}; then
  ${c} stop ${id} || exit 1
  ${until(`! is_on ${c} ${id}`)}
  ! is_on ${c} ${id} || { ${say(m.notStopped, id)}; exit 1; }
fi
${start}`;
    default:
      return null;
  }
}

// ------------------------------------------------------------------ around every step

const HEAD = `set -u
export PATH=\${STRATAPROX_PATH:-/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin} HOME=/root LC_ALL=C
ROOT=\${STRATAPROX_ROOT:-}
BAD=0
say() { local f=$1; shift; printf "$f\\n" "$@"; }
bad() { BAD=1; printf '  ! '; say "$@"; }`;

const rightServer = (host: string, { m, say }: Say) => `HOST=${sq(host)}
echo "== $HOST"
[ "$(hostname -s)" = "$HOST" ] || { ${say(m.otherHost, '"$(hostname -s)"', '"$HOST"')}; exit ${ROUND_BLOCKED}; }
[ "$(id -u)" = 0 ] || [ -n "$ROOT" ] || { ${say(m.root)}; exit ${ROUND_BLOCKED}; }`;

/** Where the step that runs stands, and which one it is. */
const WHICH = `DIR=$ROOT/run/strataprox-round
which_one() { cat "$DIR/what" 2>/dev/null || echo '?'; }
since() { date -r "$DIR/step" +%H:%M 2>/dev/null || echo '?'; }`;
const busy = ({ m, say }: Say) => say(m.busy, '"$(which_one)"', '"$(since)"');

/**
 * Starts the step as a unit of systemd and shows what it prints. With \`--follow\` it starts
 * nothing: it goes on showing the one that runs, or how it ended.
 */
function detached(
  host: string,
  body: string,
  s: Say,
  /** What it is called, for whoever finds it still running. */
  what: string,
): string {
  const { m, say } = s;
  const step = `#!/bin/bash
${HEAD}
HOST=${sq(host)}
${HELPERS}
${body}
`;
  if (step.includes('STRATAPROX_STEP')) throw new Error('Not a step');
  return `#!/bin/bash
${HEAD}
${rightServer(host, s)}
${WHICH}
UNIT=strataprox-round
runs() { systemctl is-active -q "$UNIT.service"; }
NEW=$(mktemp) || exit 1
trap 'rm -f "$NEW"' EXIT
cat > "$NEW" <<'STRATAPROX_STEP'
${step}STRATAPROX_STEP
same() { cmp -s "$NEW" "$DIR/step"; }
if runs; then
  same || { ${busy(s)}; exit ${ROUND_BLOCKED}; }
elif [ "\${1:-}" = --follow ]; then
  { same && [ -f "$DIR/code" ]; } || exit ${ROUND_GONE}
else
  rm -rf "$DIR"
  (umask 077; mkdir -p "$DIR") && cp "$NEW" "$DIR/step" && printf '%s' ${sq(what)} > "$DIR/what" && : > "$DIR/log" || exit 1
  systemd-run -q --collect --unit="$UNIT" /bin/bash -c 'bash "$1/step" > "$1/log" 2>&1 < /dev/null; echo $? > "$1/new"; mv "$1/new" "$1/code"' strataprox "$DIR" || exit 1
fi
n=0
quiet=0
while :; do
  code=
  [ ! -f "$DIR/code" ] || code=$(cat "$DIR/code")
  size=$(($(wc -c < "$DIR/log")))
  if [ "$size" -gt "$n" ]; then tail -c "+$((n + 1))" "$DIR/log" | head -c "$((size - n))"; n=$size; fi
  [ -z "$code" ] || exit "$code"
  if runs; then quiet=0; else quiet=$((quiet + 1)); fi
  [ "$quiet" -lt 5 ] || { ${say(m.stopped)}; exit 1; }
  sleep 1
done
`;
}

/** What the steps ask about the guests: the files of the cluster know where each one is. */
const HELPERS = `conf() {
  local f
  for f in "$ROOT"/etc/pve/nodes/*/qemu-server/"$1.conf" "$ROOT"/etc/pve/nodes/*/lxc/"$1.conf"; do
    [ ! -f "$f" ] || { echo "$f"; return 0; }
  done
  return 1
}
node_of() { local f; f=$(conf "$1") || return 1; f=\${f#"$ROOT"/etc/pve/nodes/}; echo "\${f%%/*}"; }
# on, off, or silent: a server that gives no answer has not said that nothing runs.
state() {
  local i out
  for i in 1 2 3; do
    out=$("$1" status "$2" 2>/dev/null) && case "$out" in
      *'status: running'*) echo on; return ;;
      *status:*) echo off; return ;;
    esac
    sleep 2
  done
  echo silent
}
is_on() { [ "$(state "$1" "$2")" = on ]; }
watched() { grep -qE "^(vm|ct): $1[[:space:]]*$" "$ROOT/etc/pve/ha/resources.cfg" 2>/dev/null; }
# What runs on this server, one per line, or those it says nothing about.
those() {
  local f id t
  for f in "$ROOT/etc/pve/nodes/$HOST"/qemu-server/*.conf "$ROOT/etc/pve/nodes/$HOST"/lxc/*.conf; do
    [ -f "$f" ] || continue
    id=$(basename "$f" .conf)
    case "$f" in */lxc/*) t=pct ;; *) t=qm ;; esac
    [ "$(state "$t" "$id")" != "$1" ] || echo "$id"
  done
}
here() { those on; }
# Without the folder of the cluster nobody knows which guests there are.
silent() { [ -d "$ROOT/etc/pve/nodes/$HOST" ] || { echo '?'; return; }; those silent; }
# The same for a reader: with their names.
named() {
  local id name out=
  for id in $1; do
    name=$(sed -nE '/^\\[/q; s/^(name|hostname): //p' "$(conf "$id")" 2>/dev/null | head -n 1)
    out="$out\${out:+, }$id\${name:+ ($name)}"
  done
  echo "$out"
}`;

// ------------------------------------------------------------------ the guests

const tool = (g: Pick<RoundGuest, 'type'>) => (g.type === 'vm' ? 'qm' : 'pct');

function empty(mine: RoundGuest[], ha: boolean, shared: boolean, { m, say, bad }: Say): string {
  const stops = mine.filter((g) => g.how === 'stop').map((g) => `off ${tool(g)} ${g.id}`);
  const moves = mine.filter((g) => g.how === 'move').map((g) => `move ${tool(g)} ${g.id} ${g.to}`);
  return `off() {
  [ "$(node_of "$2")" = "$HOST" ] && is_on "$1" "$2" || return 0
  ${say(m.stopping, '"$2"')}
  "$1" shutdown "$2" --timeout 300 || ${bad(m.notStopped, '"$2"')}
}
move() {
  [ "$(node_of "$2")" = "$HOST" ] && is_on "$1" "$2" || return 0
  ${say(m.moving, '"$2"', '"$3"')}
  if [ "$1" = qm ]; then qm migrate "$2" "$3" --online${shared ? '' : ' --with-local-disks'}
  else pct migrate "$2" "$3" --restart; fi || ${bad(m.notMoved, '"$2"')}
}
${[...stops, ...(ha ? [`ha-manager crm-command node-maintenance enable "$HOST" || ${bad(m.noMaintenance)}`] : []), ...moves].join('\n')}
# HA moves its guests by itself, one after the other.
waits() { local id; for id in $(here); do if watched "$id"; then echo "$id"; fi; done | tr '\\n' ' '; }
left=\${STRATAPROX_WAIT:-3600}
last=
while :; do
  now=$(waits)
  [ -n "$now" ] && [ "$left" -gt 0 ] || break
  if [ "$now" != "$last" ]; then ${say(m.haMoves, '"$(named "$now")"')}; last=$now; fi
  sleep 5; left=$((left - 5))
done
mute=$(silent | tr '\\n' ' ')
if [ -n "$mute" ]; then ${bad(m.noAnswer, '"$(named "$mute")"')}; exit ${ROUND_BLOCKED}; fi
now=$(here | tr '\\n' ' ')
if [ -z "$now" ]; then ${say(m.empty)}; exit 0; fi
${say(m.stillRuns, '"$(named "$now")"')}
exit ${ROUND_BLOCKED}`;
}

function back(mine: RoundGuest[], ha: boolean, shared: boolean, { m, say, bad }: Say): string {
  const moves = mine.filter((g) => g.how === 'move').map((g) => `home ${tool(g)} ${g.id}`);
  const starts = mine.filter((g) => g.how === 'stop').map((g) => `on ${tool(g)} ${g.id}`);
  const guarded = mine.filter((g) => g.how === 'ha').map((g) => g.id);
  return `on() {
  if [ "$(node_of "$2")" != "$HOST" ]; then ${say(m.gone, '"$2"')}; return 0; fi
  ! is_on "$1" "$2" || return 0
  ${say(m.starting, '"$2"')}
  "$1" start "$2" || ${bad(m.notStarted, '"$2"')}
}
# Until it is here; one that is still moving holds a lock.
arrives() {
  local quiet=0
  while [ "$(node_of "$1")" != "$HOST" ]; do
    if grep -q '^lock: migrate' "$(conf "$1")" 2>/dev/null; then quiet=0; else quiet=$((quiet + 1)); fi
    [ "$quiet" -lt "\${STRATAPROX_WAIT:-15}" ] || return 1
    sleep 2
  done
}
home() {
  local at
  if ! at=$(node_of "$2"); then ${say(m.gone, '"$2"')}; return 0; fi
  # Never moved, but shut down meanwhile to make room: it ran before, so it has to run again.
  if [ "$at" = "$HOST" ]; then on "$1" "$2"; return 0; fi
  ${say(m.comesBack, '"$2"', '"$at"')}
  if [ "$1" = qm ]; then pvesh create "/nodes/$at/qemu/$2/migrate" --target "$HOST" --online 1${shared ? '' : ' --with-local-disks 1'}
  else pvesh create "/nodes/$at/lxc/$2/migrate" --target "$HOST" --restart 1; fi
  arrives "$2" || ${bad(m.notBack, '"$2"', '"$at"')}
}
${[...(ha ? [`ha-manager crm-command node-maintenance disable "$HOST" || ${bad(m.noMaintenance)}`] : []), ...starts, ...moves].join('\n')}
${
  guarded.length > 0 && ha
    ? `# HA brings its guests back by itself, when its rules say so.
away() { local id; for id in ${guarded.join(' ')}; do if watched "$id" && [ "$(node_of "$id")" != "$HOST" ]; then echo "$id"; fi; done | tr '\\n' ' '; }
left=\${STRATAPROX_WAIT:-300}
while [ -n "$(away)" ] && [ "$left" -gt 0 ]; do sleep 5; left=$((left - 5)); done
out=$(away)
if [ -n "$out" ]; then ${bad(m.haAway, '"$(named "$out")"')}; fi
`
    : ''
}[ "$BAD" -eq 0 ] || exit 1
${say(m.allBack)}`;
}

/** The place of each guest at the start; what somebody set as its waiting times stays. */
function order(lines: StartupLine[], { m, say, bad }: Say): string {
  return `place() {
  local at f old wait
  if ! at=$(node_of "$2") || [ "$at" != "$HOST" ]; then ${bad(m.gone, '"$2"')}; return 0; fi
  f=$(conf "$2")
  # What stands below the first [ belongs to a snapshot.
  old=$(sed -nE '/^\\[/q; s/^startup:[[:space:]]*//p' "$f" | head -n 1)
  wait=$(tr ',' '\\n' <<< "$old" | grep -E '^(up|down)=[0-9]+$' | paste -sd, -)
  case "$wait" in *up=*) ;; *) wait="up=${START_WAIT}\${wait:+,$wait}" ;; esac
  if [ "$old" = "order=$3,$wait" ]; then ${say(m.orderSame, '"$(named "$2")"', '"$3"')}
  elif "$1" set "$2" --startup "order=$3,$wait" > /dev/null; then ${say(m.orderSet, '"$(named "$2")"', '"$3"')}
  else ${bad(m.orderFailed, '"$2"')}; return 0; fi
  sed '/^\\[/q' "$f" | grep -q '^onboot: 1' || ${say(m.noOnboot, '"$2"')}
}
${lines.map((l) => `place ${l.tool} ${l.id} ${l.order}`).join('\n')}
[ "$BAD" -eq 0 ] || exit 1`;
}

/** Into the job, together with those it has now; the job is made when it is not there yet. */
function cover(way: CoverWay, ids: readonly number[], { m, say }: Say): string {
  const path = `/cluster/backup/${way.job.id}`;
  const made = `if ! pvesh get ${path} --output-format json > /dev/null 2>&1; then
  ${jobCommand({ ...way.job, guests: [...ids] })} > /dev/null || { ${say(m.coverFailed)}; exit 1; }
fi
`;
  return `ids() { ${idsOfJob(way.job)} 2>/dev/null; }
${way.way === 'new' ? made : ''}pvesh get ${path} --output-format json > /dev/null || { ${say(m.coverGone, sq(way.job.id!))}; exit ${ROUND_BLOCKED}; }
perl -MJSON::PP -e 1 || { ${say(m.coverNoPerl)}; exit ${ROUND_BLOCKED}; }
old=$(ids) || { ${say(m.coverNoJob, sq(way.job.id!))}; exit ${ROUND_BLOCKED}; }
all=$(printf '%s,%s\n' "$old" ${ids.join(',')} | tr ', ' '\n\n' | grep -E '^[0-9]+$' | sort -nu | paste -sd, -)
if [ "$(tr ', ' '\n\n' <<< "$old" | grep -cE '^[0-9]+$')" != "$(tr ',' '\n' <<< "$all" | grep -c .)" ]; then
  pvesh set ${path} --vmid "$all" > /dev/null || { ${say(m.coverFailed)}; exit 1; }
fi
now=",$(ids | tr ' ' ',')," || now=
for id in ${ids.join(' ')}; do
  case "$now" in *",$id,"*) ${say(m.covered, '"$(named "$id")"')} ;; *) ${`bad ${sq(m.notCovered)}`} "$id" ;; esac
done
[ "$BAD" -eq 0 ] || exit 1`;
}

/** A backup of one guest right now. It is looked where it is, as it can have moved since the read. */
function save(way: NowWay, { m, say }: Say): string {
  const { id } = way.guest;
  return `AT=$(node_of ${id}) || { ${say(m.guestGone, String(id))}; exit ${ROUND_BLOCKED}; }
[ "$AT" = "$HOST" ] || { ${say(m.guestElsewhere, String(id), '"$AT"')}; exit ${ROUND_BLOCKED}; }
pvesm status --storage ${way.storage} 2>/dev/null | awk 'NR > 1 && $3 == "active" { ok = 1 } END { exit !ok }' || { ${say(m.saveNoStorage, way.storage)}; exit ${ROUND_BLOCKED}; }
${backupNowCommand(way)} || { ${say(m.notSaved, '"$(named ' + id + ')"')}; exit 1; }
${say(m.saved, '"$(named ' + id + ')"', way.storage)}`;
}

/** Puts the tag on these VMs that lets StrataProx look into them, or takes it away again. */
function look(mine: Pick<LiveGuest, 'id'>[], on: boolean, { m, say, bad }: Say): string {
  return `mark() {
  local at old left
  if ! at=$(node_of "$1") || [ "$at" != "$HOST" ]; then ${bad(m.gone, '"$1"')}; return 0; fi
  # What stands below the first [ belongs to a snapshot.
  old=$(sed -nE '/^\\[/q; s/^tags:[[:space:]]*//p' "$(conf "$1")" | head -n 1 | tr ', ' ';;')
  left=$(tr ';' '\\n' <<< "$old" | grep -vxF -e '' -e ${INSIDE_TAG} | paste -sd';' -)
  ${on ? `left="\${left:+$left;}${INSIDE_TAG}"` : ':'}
  if ${on ? '' : '! '}grep -qxF ${INSIDE_TAG} <<< "$(tr ';' '\\n' <<< "$old")"; then ${say(on ? m.lookSame : m.lookGone, '"$(named "$1")"')}; return 0; fi
  if [ -n "$left" ]; then qm set "$1" --tags "$left" > /dev/null; else qm set "$1" --delete tags > /dev/null; fi &&
    ${say(on ? m.lookSet : m.lookGone, '"$(named "$1")"')} || ${bad(m.lookFailed, '"$1"')}
}
${mine.map((g) => `mark ${g.id}`).join('\n')}
[ "$BAD" -eq 0 ] || exit 1`;
}

// ------------------------------------------------------------------ the work itself

/**
 * Asks Ceph whether the disks of this server may go away now. While it still copies what another
 * server missed, taking a second one away can stop every VM.
 */
const mayStop = ({
  m,
  say,
}: Say) => `osds=$(timeout 30 ceph osd ls-tree "$HOST" 2>/dev/null | tr '\\n' ' ')
if [ -n "\${osds// /}" ] && ! timeout 30 ceph osd ok-to-stop $osds > /dev/null 2>&1; then ${say(m.cephNotYet)}; exit ${ROUND_BLOCKED}; fi
`;

/** Every server asks its package sources what is new; nothing is installed. */
const lists = (
  cluster: boolean,
  { m, say, bad }: Say,
) => `apt-get update || ${bad(m.listsFailed, '"$HOST"')}
${
  cluster
    ? `while read -r name addr; do
  [ -n "$name" ] || continue
  echo "== $name"
  ssh -o BatchMode=yes -o ConnectTimeout=5 "root@$addr" apt-get update < /dev/null || ${bad(m.listsFailed, '"$name"')}
done <<< "$(pvesh get /cluster/status --output-format json | perl -MJSON::PP -0777 -e '
  my $d = eval { JSON::PP->new->utf8->decode(<STDIN> // "") } or exit;
  for (@$d) { print "$_->{name} ", ($_->{ip} || $_->{name}), "\\n" if $_->{type} eq "node" && !$_->{local} && $_->{online} }')"
`
    : ''
}[ "$BAD" = 0 ] && ${say(m.listsNew)}
exit "$BAD"`;

/**
 * What a whole server is made of, from the part its round is at: it can go on where it stopped.
 * null = it is not its turn. After the updates the server says whether it has to restart.
 */
export function serverSteps(project: Project, server: number): (RoundStep | 'check')[] | null {
  const { config } = runningState(project);
  const round = project.updateRound;
  if (!round || round.for === 'maintenance' || currentServer(round) !== server) return null;
  const parts = partsOf(config);
  const of = { empty: ['empty'], update: ['update', 'restart'], check: ['check'], back: ['back'] } as const; // prettier-ignore
  const left = parts.slice(parts.indexOf(round.part)).flatMap((p) => [...of[p]]);
  const ceph = setNoout(config) !== '';
  return [
    ...(ceph && left.includes('update') ? (['noout'] as const) : []),
    ...left,
    ...(ceph ? (['noout-off'] as const) : []),
  ];
}

/** Before `yes` or `no`: whether the server has to restart after its updates. */
export const RESTART_MARK = 'strataprox-restart';
/** Nothing waited: it is no news that updates were installed. */
export const NOTHING_MARK = 'strataprox-nothing-new';
const update = ({ m, say }: Say) => `export DEBIAN_FRONTEND=noninteractive
apt-get update || { ${say(m.noLists)}; exit 1; }
plan=$(apt-get -s full-upgrade) || { ${say(m.broken)}; exit ${ROUND_BLOCKED}; }
grep -q '^Inst ' <<< "$plan" || echo "${NOTHING_MARK}"
if grep -q '^Remv proxmox-ve ' <<< "$plan"; then ${say(m.removesPve)}; exit ${ROUND_BLOCKED}; fi
# Settings files somebody changed stay as they are.
apt-get -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold full-upgrade || { ${say(m.updateFailed)}; exit 1; }
echo
newest=$(ls "$ROOT"/boot/vmlinuz-* 2>/dev/null | sed 's,.*/vmlinuz-,,' | sort -V | tail -n 1)
if [ -n "$newest" ] && [ "$newest" != "$(uname -r)" ]; then ${say(m.newKernel, '"$newest"')}; echo "${RESTART_MARK} yes"
else ${say(m.sameKernel)}; echo "${RESTART_MARK} no"; fi`;

const prepare = (script: string, { m, say }: Say) => `FILE=$ROOT/root/${NIC_SCRIPT}
KEPT=$ROOT/root/strataprox-nic-names
NEXT=$(mktemp) || exit 1
cat > "$NEXT" <<'STRATAPROX_CARDS'
${script}STRATAPROX_CARDS
if [ -d "$KEPT" ]; then
  if cmp -s "$NEXT" "$FILE"; then
    if [ -e "$ROOT/etc/network/interfaces.new" ]; then ${say(m.prepared)}; else ${say(m.renamed)}; fi
    exit 0
  fi
  # Other names were chosen since: first back to those from before.
  [ -e "$ROOT/etc/network/interfaces.new" ] || { ${say(m.otherNames)}; exit ${ROUND_BLOCKED}; }
  bash "$FILE" --undo || exit 1
fi
cp "$NEXT" "$FILE" && rm -f "$NEXT" || exit 1
bash "$FILE" --apply && exit 0
[ -d "$KEPT" ] || exit ${ROUND_BLOCKED}
exit 1`;

/** Not detached: it only says that the server shall restart, and which start this one was. */
/** Switched off by hand it is away for longer: Ceph is told each time, also when nobody thought of it. */
function restart(host: string, alone: boolean, ceph: boolean, s: Say, off = false): string {
  const { m, say, bad } = s;
  return `#!/bin/bash
${HEAD}
${rightServer(host, s)}
${HELPERS}
${WHICH}
! systemctl is-active -q strataprox-round.service || { ${busy(s)}; exit ${ROUND_BLOCKED}; }
${alone ? '' : `mute=$(silent | tr '\\n' ' ')\n[ -z "$mute" ] || { ${bad(m.noAnswer, '"$(named "$mute")"')}; exit ${ROUND_BLOCKED}; }\nnow=$(here | tr '\\n' ' ')\n[ -z "$now" ] || { ${say(m.stillRuns, '"$(named "$now")"')}; exit ${ROUND_BLOCKED}; }\n`}${ceph ? mayStop(s) : ''}${off && ceph && !alone ? `timeout 30 ceph osd set noout > /dev/null 2>&1 && ${say(m.noout)}\n` : ''}systemd-run -q --collect --on-active=3 systemctl ${off ? 'poweroff' : 'reboot'} || exit 1
${say(off ? m.switchesOff : m.restarts)}
${off ? '' : 'echo "strataprox-boot $(cat "$ROOT/proc/sys/kernel/random/boot_id")"\n'}`;
}

/** For `backAgainScript` where nothing restarts: no start of a server is called so. */
export const NO_BOOT = '00000000-0000-0000-0000-000000000000';

/** Whether the server has started anew and is well enough to be read; 7 = not yet. */
export const backAgainScript = (host: string, boot: string, cluster: boolean): string => {
  if (!HOST.test(host) || !/^[0-9a-f-]{36}$/.test(boot)) throw new Error('Not a start');
  return `#!/bin/bash
${HEAD}
[ "$(hostname -s)" = ${sq(host)} ] || exit 7
[ "$(cat "$ROOT/proc/sys/kernel/random/boot_id")" != ${boot} ] || exit 7
case "$(systemctl is-system-running)" in initializing|starting) exit 7 ;; esac
${cluster ? "pvecm status 2>/dev/null | grep -qE '^Quorate: +Yes' || exit 8\n" : ''}exit 0
`;
};

// ------------------------------------------------------------------ the test of a restore

function restoreBody(
  project: Project,
  config: ProjectConfig,
  step: RoundStep,
  host: string,
  guest: number | undefined,
  { m, say }: Say,
): string | null {
  if (step === 'list') {
    const c = candidates(config, project.servers, project.restoreTests).find((x) => x.guest.id === guest); // prettier-ignore
    if (!c) return null;
    if (/^[\w.-]+$/.test(c.storage)) return listCommand(c.guest.id, c.storage);
    // Nobody has told where: on every storage for backups.
    return `for s in $(pvesm status --content backup | awk 'NR > 1 && $3 == "active" { print $1 }'); do
  pvesm list "$s" --content backup --vmid ${c.guest.id}
done`;
  }
  const test: RestoreTest | undefined = project.restoreTests?.open;
  if (!test || test.on !== host) return null;
  const c = test.type === 'vm' ? 'qm' : 'pct';
  const name = testCopyName(test.guest);
  const cut = `cut_off() {
  local nets open
  nets=$(${c} config ${test.id} | grep -E '^net[0-9]+:')
  open=$(grep -v 'link_down=1' <<< "$nets")
  [ -z "$nets" ] || [ -z "$open" ]
}`;
  // Only what this test made is started or deleted.
  const ours = `${c} config ${test.id} 2>/dev/null | grep -qE '^(name|hostname): ${name}$'`;
  const { restore, isolate } = restoreCommands(test);
  switch (step) {
    case 'restore':
      return `${cut}
if conf ${test.id} > /dev/null; then
  if ${ours} && cut_off; then ${say(m.restored)}; exit 0; fi
  ${say(m.numberTaken, String(test.id))}; exit ${ROUND_BLOCKED}
fi
${restore} || { ${say(m.notRestored)}; exit 1; }
# Its name first: that tells it apart from every real guest.
${c} set ${test.id} --onboot 0 --${test.type === 'vm' ? 'name' : 'hostname'} ${name} || exit 1
${isolate}
cut_off || { ${say(m.notCutOff)}; exit 1; }
${say(m.restored)}`;
    case 'start':
      return `${cut}
${ours} || { ${say(m.noCopy, String(test.id))}; exit ${ROUND_BLOCKED}; }
cut_off || { ${say(m.notCutOff)}; exit ${ROUND_BLOCKED}; }
is_on ${c} ${test.id} || ${startCommands(test)} || exit 1
${say(m.started, String(test.id))}`;
    case 'ask':
      return `${ours} || { ${say(m.noCopy, String(test.id))}; exit ${ROUND_BLOCKED}; }
${
  test.type === 'vm'
    ? `qm agent ${test.id} ping || { ${say(m.noAgent)}; exit ${ROUND_BLOCKED}; }\nqm guest cmd ${test.id} get-fsinfo`
    : `pct exec ${test.id} -- df -h || exit 1\npct exec ${test.id} -- systemctl --failed --no-pager`
}`;
    case 'remove':
      return `if ! conf ${test.id} > /dev/null; then ${say(m.removed)}; exit 0; fi
${ours} || { ${say(m.notOurs, String(test.id))}; exit ${ROUND_BLOCKED}; }
! is_on ${c} ${test.id} || ${c} stop ${test.id} || exit 1
${c} destroy ${test.id} --purge 1 || exit 1
${say(m.removed)}`;
    default:
      return null;
  }
}

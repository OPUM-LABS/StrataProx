// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TEXT_DATES } from '../i18n/dates.ts';
import { localDay } from './routines.ts';
import { plannedJobs } from '../model/backupTargets.ts';
import { isOver, leftBehind } from '../engine/moves.ts';
import { awaySince } from '../engine/outages.ts';
import { uncoveredGuests } from '../engine/coverGuests.ts';
import { illPools } from '../engine/poolRepair.ts';
import { offNow } from '../engine/serverState.ts';
import { guestStatus } from '../engine/guestStatus.ts';
import { liveGuests } from '../engine/guestCompare.ts';
import type { BackupServerFacts } from '../model/backupFacts.ts';
import { SAID_BY_READ } from '../engine/rulesEngine.ts';
import { backupServerLines } from '../engine/backupState.ts';
import { backupLines, guestsLost, healthLines, readsSince } from '../engine/changeChecks.ts';
import { documentProject } from '../engine/report/documentProject.ts';
import type { Finding } from '../engine/rulesEngine.ts';
import { serviceViews } from '../engine/services.ts';
import { fillLines } from '../engine/storageFill.ts';
import { verifyServers, type CheckLine, type VerifyReport } from '../engine/verifyServers.ts';
import { serverStates, type ServerState } from '../engine/serverState.ts';
import { planNetwork } from '../engine/networkGenerator.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Change, ProjectConfig, ProjectData, Service } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';

/** A read older than this says little about today. */
export const STALE_MS = 2 * 86_400_000;

export interface Operation {
  /** When the newest read was made; '' = none. */
  readAt: string;
  stale: boolean;
  backups: CheckLine[];
  health: CheckLine[];
}

interface Running {
  config: ProjectConfig;
  servers: Record<string, ServerFacts>;
  change?: Change | undefined;
  asRuns?: ProjectConfig | undefined;
  checklistState?: Record<string, boolean>;
  backupServer?: BackupServerFacts | undefined;
  services?: Service[] | undefined;
  guests?: ProjectData['guests'];
  updateRound?: ProjectData['updateRound'];
  nicRound?: ProjectData['nicRound'];
  history?: ProjectData['history'];
  riskAcceptances?: ProjectData['riskAcceptances'];
  moves?: ProjectData['moves'];
}

/**
 * The cluster as it runs. The design may already be ahead of it: an open change, or edits nobody
 * has said anything about, are no fault of the cluster.
 */
export const runningState = (project: Running) => documentProject(project);

/** The pool the installer of Proxmox VE makes. */
const SYSTEM_POOL = 'rpool';

/** What only matters while the cluster is in use: ZFS pools, and whether the firewall works. */
function moreLines(
  reads: Record<string, ServerFacts>,
  switchedOn: boolean,
  locale: Locale,
): CheckLine[] {
  const t = MESSAGES[locale].output.operation;
  const all = Object.values(reads).sort((a, b) => a.host.localeCompare(b.host));
  const lines: CheckLine[] = [];
  // A server that is off answers for none of its pools.
  const away = [...offNow(reads)].filter((h) => all.find((f) => f.host === h)?.zfs?.some((p) => p.name !== SYSTEM_POOL)); // prettier-ignore
  const pools = all.filter((f) => f.zfs && !away.includes(f.host));
  const bad = pools.filter((f) => f.zfs!.some((p) => !p.well));
  lines.push(...illPools(bad, locale));
  // Beside Ceph, ZFS is only on the disks of the system: said so, or it looks like a mistake.
  const system = pools.every((f) => f.zfs!.every((p) => p.name === SYSTEM_POOL));
  if (pools.length > 0 && bad.length === 0)
    lines.push({ state: 'pass', text: system ? t.zfsSystem : away.length > 0 ? t.zfsOkBut(away.join(', ')) : t.zfsOk }); // prettier-ignore
  const told = all.filter((f) => f.firewall);
  const hosts = (list: ServerFacts[]) => list.map((f) => f.host).join(', ');
  const off = told.filter((f) => !f.firewall!.on);
  const stopped = told.filter((f) => f.firewall!.on && !f.firewall!.running);
  // Off everywhere is a choice, unless it was switched on once.
  if (off.length > 0)
    lines.push({
      state: switchedOn || off.length < told.length ? 'fail' : 'unknown',
      // It was read, and nobody has said yet that it is to be on.
      ...(switchedOn || off.length < told.length ? {} : { aside: true as const }),
      text: t.firewallOff(hosts(off)),
      help: 'firewallOff',
    });
  if (stopped.length > 0)
    lines.push({ state: 'fail', help: 'firewallStopped', text: t.firewallStopped(hosts(stopped)) });
  if (told.length > 0 && told.length === all.length && off.length + stopped.length === 0)
    lines.push({ state: 'pass', text: t.firewallOn });
  return lines;
}

/** Services that stand still or lack a part. One that is off as a whole counts, unless it may be. */
function serviceLines(state: Running, now: number, locale: Locale): CheckLine[] {
  const t = MESSAGES[locale].services.line;
  const { config, servers, services, guests = [] } = state;
  return serviceViews({ config, servers, services, guests }, now).flatMap((v): CheckLine[] => {
    const { name, mayBeOff } = v.service;
    const names = (state: string) =>
      v.parts
        .filter((p) => p.state === state)
        .map((p) => p.name)
        .join(', ');
    const line = (text: string): CheckLine => ({
      ...{ state: 'fail', help: 'serviceOff', text },
      key: `service:${v.service.id}`,
    });
    if (v.state === 'off') return mayBeOff ? [] : [line(t.off(name))];
    if (v.state === 'part' && !mayBeOff) return [line(t.part(name, names('off')))];
    return names('gone') ? [line(t.gone(name, names('gone')))] : [];
  });
}

/** Left out on purpose, and somebody has said why: named once, as accepted, and not as broken. */
/** A guest without a backup that somebody accepted: every page that looks at backups says so. */
export const asAccepted =
  (
    { riskAcceptances }: Pick<Running, 'riskAcceptances'>,
    reads: Record<string, ServerFacts>,
    locale: Locale,
  ) =>
  (line: CheckLine): CheckLine => {
    const said = riskAcceptances?.['live.guest-backup']?.fingerprint;
    if (line.help !== 'uncovered' || line.state !== 'fail' || !said) return line;
    // The numbers of the guests are part of what was accepted; one more of them brings it back.
    const ids = new Set((/guests=([^;]*)/.exec(said)?.[1] ?? '').split(',').map((x) => Number.parseInt(x, 10))); // prettier-ignore
    // As the finding counts them: the copy of a restore test is none (round 32).
    const open = uncoveredGuests({ servers: reads });
    return open.every((g) => ids.has(g.id))
      ? { state: 'pass', text: MESSAGES[locale].output.operation.uncoveredAccepted(new Set(open.map((g) => g.id)).size) } // prettier-ignore
      : line;
  };

/** How the cluster is, from the last read of its servers. Pure. */
export const operationOf = (project: Running, now: number, locale: Locale): Operation =>
  operationAt(runningState(project), project, now, locale);

/** The same where `state` is the cluster as it runs already, such as in a document. */
export function operationAt(
  state: Running,
  project: Running,
  now: number,
  locale: Locale,
): Operation {
  const reads = currentReads(state.servers);
  const readAt =
    Object.values(reads)
      .map((f) => f.collectedAt)
      .sort()
      .at(-1) ?? '';
  return {
    readAt,
    stale: readAt !== '' && now - Date.parse(readAt) > STALE_MS,
    backups: [
      ...(readAt ? backupLines(state.config, reads, now, locale, project.guests).map(asAccepted(project, reads, locale)) : []), // prettier-ignore
      // It has a connection of its own, so its read can be older or newer.
      ...(project.backupServer && now - Date.parse(project.backupServer.collectedAt) <= STALE_MS
        ? backupServerLines(project.backupServer, now, locale)
        : []),
    ],
    health: readAt
      ? [
          ...healthLines(state.config, reads, locale, {
            daily: true,
            known: project,
          }),
          // Taken down with a dead server and not back yet: no read names them any more.
          ...(project.change?.repair?.kind === 'server'
            ? guestsLost(
                project.change,
                readsSince(reads, Date.parse(project.change.startedAt) || 0),
                project.guests ?? [],
                project.config.cluster.nodeCount,
                locale,
              ).filter((l) => l.help === 'guestGone')
            : []),
          ...guestsAway(project, locale),
          ...moveLines(project, now, locale),
          ...awaySince(reads, now).map((x): CheckLine => ({ state: 'unknown', host: x.host, text: MESSAGES[locale].output.operation.awaySince(x.host, x.guests.map((g) => `${g.name} → ${g.on}`).join(', ')) })), // prettier-ignore
          ...fillLines(state.config, reads, locale),
          ...serviceLines(state, now, locale),
          ...moreLines(reads, project.checklistState?.['operate.firewall-on'] === true, locale),
        ]
      : [],
  };
}

/**
 * The servers beside the design, as every page and paper says it: the cluster as it runs, and with
 * what the project knows of a server that is out, replaced or new.
 */
export const besideDesign = (project: Running, locale: Locale): VerifyReport => {
  const { config, servers } = runningState(project);
  return besideOf(config, servers, project, project.change ? project.config : null, locale);
};
/** The same where `config` is the cluster as it runs already; `target`: what the open change wants. */
export function besideOf(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  project: Running,
  target: ProjectConfig | null,
  locale: Locale,
): VerifyReport {
  const report = verifyServers(config, planNetwork(config), servers, locale, project);
  if (!target || !project.change) return report;
  // A step that is done is as the change wants it: no deviation, and nothing to take back (round 28).
  const wanted = verifyServers(target, planNetwork(target), servers, locale, project);
  const t = MESSAGES[locale].engine.change.checks;
  const of = (lines: readonly CheckLine[], there: readonly CheckLine[]) =>
    lines.map((l): CheckLine => {
      const field = l.go?.field;
      const still = l.state !== 'fail' || !field || there.some((w) => w.state === 'fail' && w.go?.field === field); // prettier-ignore
      return still ? l : { state: 'unknown', text: t.byChange(l.text, project.change!.name) };
    });
  return {
    ...report,
    // What is about the whole cluster as well: the time of the backup job (round 31).
    cluster: of(report.cluster, wanted.cluster),
    servers: report.servers.map((s) => {
      const there = wanted.servers.find((w) => w.node.hostname === s.node.hostname);
      return there ? { ...s, lines: of(s.lines, there.lines) } : s;
    }),
  };
}
/** How each server of the running cluster is, as every page and paper says it. */
export function statesOf(project: Running): ServerState[] {
  const { config, servers } = runningState(project);
  return serverStates({ ...known(project), config, servers });
}
const known = ({ history, change, updateRound, nicRound }: Running) => ({ history, change, updateRound, nicRound }); // prettier-ignore

/** So many missing at once is no clean-up: they are gone, or the read is not whole. */
const MANY = 3;
export function mostGuestsGone({
  guests = [],
  config,
  servers,
}: Pick<Running, 'config' | 'servers' | 'guests'>): { gone: number; there: number } | null {
  // prettier-ignore
  const live = liveGuests(currentReads(servers), config.cluster.nodeCount);
  if (!live) return null;
  const gone = guests.filter((g) => guestStatus(g, live).status === 'gone').length;
  return gone >= MANY && gone >= live.guests.length ? { gone, there: live.guests.length } : null;
}
/** What of the VMs that move here somebody has to know the next morning (round 32). */
function moveLines(
  { moves = [], config, guests = [] }: Running,
  now: number,
  locale: Locale,
): CheckLine[] {
  // prettier-ignore
  const t = MESSAGES[locale].output.operation;
  const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(TEXT_DATES[locale], { dateStyle: 'medium' }); // prettier-ignore
  const late = leftBehind(moves, config.migration.days, localDay(new Date(now)));
  const here = new Set(guests.map((g) => g.id));
  const jobs = plannedJobs(config);
  // A job for all takes them by itself; one with a list does not know them.
  const bare = jobs.length === 0 || jobs.some((j) => j.all) ? [] : moves.filter((m) => isOver(m) && !m.dc && m.vmid !== undefined && !here.has(m.vmid) && !jobs.some((j) => j.guests.includes(m.vmid!))).map((m) => m.name); // prettier-ignore
  return [
    ...late.map((x): CheckLine => ({ state: 'fail', help: 'moveLate', text: t.moveLate(day(x.day), x.names.join(', ')) })), // prettier-ignore
    ...(bare.length > 0
      ? [{ state: 'fail', help: 'uncovered', text: t.moveBare(bare.join(', ')) } as const]
      : []),
  ];
}

function guestsAway(project: Running, locale: Locale): CheckLine[] {
  const x = mostGuestsGone(project);
  return x ? [{ state: 'fail', help: 'guestsGone', text: MESSAGES[locale].output.operation.guestsAway(x.gone, x.there) }] : []; // prettier-ignore
}

/** What a read could not tell. */
export const unknownOf = ({ backups, health }: Operation): CheckLine[] =>
  [...backups, ...health].filter((l) => l.state === 'unknown' && !l.aside);

/** What a read finds wrong, and nothing is proven by an old one. */
export const problemsOf = ({ backups, health }: Operation): CheckLine[] =>
  // What is broken comes before what is missing.
  [...health, ...backups].filter((l) => l.state === 'fail');

/** Warnings about the running servers: worn SSDs, failed services, a version at its end. */
export const liveWarnings = (findings: readonly Finding[]): Finding[] =>
  findings.filter(
    (f) =>
      f.ruleId.startsWith('live.') &&
      !SAID_BY_READ.has(f.ruleId) &&
      f.status === 'open' &&
      f.severity !== 'info',
  );

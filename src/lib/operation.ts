import type { BackupServerFacts } from '../model/backupFacts.ts';
import { SAID_BY_READ } from '../engine/rulesEngine.ts';
import { backupServerLines } from '../engine/backupState.ts';
import { backupLines, healthLines } from '../engine/changeChecks.ts';
import { documentProject } from '../engine/report/documentProject.ts';
import type { Finding } from '../engine/rulesEngine.ts';
import { serviceViews } from '../engine/services.ts';
import { fillLines } from '../engine/storageFill.ts';
import type { CheckLine } from '../engine/verifyServers.ts';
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
}

/**
 * The cluster as it runs. The design may already be ahead of it: an open change, or edits nobody
 * has said anything about, are no fault of the cluster.
 */
export const runningState = (project: Running) =>
  documentProject(
    project.change || !project.asRuns ? project : { ...project, config: project.asRuns },
  );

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
  const pools = all.filter((f) => f.zfs);
  const bad = pools.filter((f) => f.zfs!.some((p) => !p.well));
  for (const f of bad) {
    const names = f
      .zfs!.filter((p) => !p.well)
      .map((p) => (p.name === SYSTEM_POOL ? t.systemPool(p.name) : p.name));
    lines.push({
      state: 'fail',
      help: 'zfs',
      host: f.host,
      text: t.zfsBad(f.host, names.join(', ')),
    });
  }
  // Beside Ceph, ZFS is only on the disks of the system: said so, or it looks like a mistake.
  const system = pools.every((f) => f.zfs!.every((p) => p.name === SYSTEM_POOL));
  if (pools.length > 0 && bad.length === 0)
    lines.push({ state: 'pass', text: system ? t.zfsSystem : t.zfsOk });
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

/** How the cluster is, from the last read of its servers. Pure. */
export function operationOf(project: Running, now: number, locale: Locale): Operation {
  const state = runningState(project);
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
      ...(readAt ? backupLines(state.config, reads, now, locale) : []),
      // It has a connection of its own, so its read can be older or newer.
      ...(project.backupServer && now - Date.parse(project.backupServer.collectedAt) <= STALE_MS
        ? backupServerLines(project.backupServer, now, locale)
        : []),
    ],
    health: readAt
      ? [
          ...healthLines(state.config, reads, locale, {
            daily: true,
            round: !!(project.updateRound ?? project.nicRound),
          }),
          ...fillLines(state.config, reads, locale),
          ...serviceLines(state, now, locale),
          ...moreLines(reads, project.checklistState?.['operate.firewall-on'] === true, locale),
        ]
      : [],
  };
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

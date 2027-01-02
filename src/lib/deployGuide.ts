// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { InstallConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import {
  type DeployRun,
  ANSWER_MINUTES,
  backupProgress,
  deployProgress,
  guestsRestored,
  isMember,
  letsIn,
  type Deployment,
  type DeployStage,
  type ServerProgress,
  type InstallMachine,
} from './serviceTypes.ts';

/**
 * The guide through a deployment (v2.0): which step is done, which one is next and what to do
 * there. All of it is read from what the servers and the service did, nothing is ticked by
 * hand, so starting over with a server moves the guide back by itself.
 */

/** How the servers get Proxmox VE: from StrataProx's ISO, or they have it already. */
export type InstallPath = 'iso' | 'have';

export const GUIDE_STEPS = [
  'start',
  'install',
  'connect',
  'setup',
  'cluster',
  'storage',
  /** Only when it sets a lost cluster up again. */
  'guests',
  'finish',
] as const;
export type GuideStepId = (typeof GUIDE_STEPS)[number];
/** `open`: done, but something of it is missing. */
export type GuideState = 'done' | 'now' | 'later' | 'open';

/** The parts of installing from the ISO, one after the other. */
export const INSTALL_PARTS = ['password', 'network', 'iso', 'machines'] as const;
export type InstallPart = (typeof INSTALL_PARTS)[number];

export interface GuideStep {
  id: GuideStepId;
  state: GuideState;
  /** Servers done, of all; missing where it is not counted. */
  count?: [done: number, total: number];
}

export type GuideAction =
  | 'unlock'
  | 'path'
  | InstallPart
  | 'assign'
  | 'expired'
  | 'asks'
  | 'silent'
  | 'occupied'
  | 'installing'
  | 'firstBoot'
  | 'isoAgain'
  | 'reinstall'
  | 'connect'
  | 'setup'
  | 'create'
  | 'join'
  | 'backup'
  | 'witness'
  | 'services'
  | 'guests'
  | 'running'
  | 'question'
  | 'left'
  | 'leftOut'
  | 'backupWaits'
  | 'finish';

export interface GuideInput {
  deployment: Deployment;
  path: InstallPath | null;
  /** The design says that Proxmox VE is on the servers: then installing is no step at all. */
  already?: boolean;
  /** Of the installer: a root password is set, and the machines that asked. */
  password: boolean;
  machines: InstallMachine[];
  /** The installer gets an address: from a DHCP server here, or one that is there anyway. */
  network: boolean;
  /** The installer ISO is built. */
  iso: boolean;
  /** The project has guests of a lost cluster to bring back. */
  restore?: boolean;
  /** Servers that were in the cluster and are not any more, by their index (`leftCluster`). */
  gone?: ReadonlySet<number>;
  /** Steps of the cluster script that were left for later, such as a password. */
  later?: number;
  now: number;
}

export interface Guide {
  steps: GuideStep[];
  /** What to do now, and on which server. */
  action: GuideAction;
  host: string;
  parts: Record<InstallPart, GuideState>;
  /** Servers with Proxmox VE, by their index: their cards can be used. */
  installed: Set<number>;
  allDone: boolean;
}

/** What was answered in the plan: once, for Prepare and for the deployment. */
export function chosenPath(
  { done, method, chosen }: InstallConfig,
  mode: 'new' | 'existing' = 'new',
): InstallPath | null {
  // Said with the servers that are there already.
  if (mode === 'existing' && done) return 'have';
  return chosen ? (method === 'auto' ? 'iso' : 'have') : null;
}

/** The steps of this deployment: some exist only for a cluster, a loss or empty servers. */
export const guideSteps = (o: {
  cluster: boolean;
  restore: boolean;
  already: boolean;
}): GuideStepId[] =>
  GUIDE_STEPS.filter((id) =>
    id === 'cluster'
      ? o.cluster
      : id === 'guests'
        ? o.restore
        : id === 'install'
          ? !o.already
          : true,
  );

/** Machines on their way to be installed from the ISO, which it still answers or has answered. */
export const underWay = (machines: InstallMachine[]): InstallMachine[] =>
  machines.filter((m) => m.assigned && !m.reported);

/** The answer as the plan keeps it. */
export const installChoice = (
  path: InstallPath,
): Pick<InstallConfig, 'method' | 'chosen'> & { done?: false } => ({
  method: path === 'iso' ? 'auto' : 'manual',
  chosen: true,
  // Installed anew by StrataProx: what is on the servers now does not count.
  ...(path === 'iso' ? { done: false as const } : {}),
});

/** The way chosen, or the one the deployment already went. */
/** Machines of this deployment were installed from its ISO. */
export const fromIso = (machines: readonly InstallMachine[]): boolean =>
  machines.some((m) => m.reported !== null);

export function installPath(
  chosen: InstallPath | null,
  deployment: Deployment,
  install: { password: boolean; machines: InstallMachine[] },
): InstallPath | null {
  // Went that way, whatever the plan says once the servers are read: the steps stay as they were.
  if (fromIso(install.machines)) return 'iso';
  if (chosen) return chosen;
  if (install.password || install.machines.length > 0) return 'iso';
  return deployment.servers.some((s) => s.fingerprint) ? 'have' : null;
}

/**
 * A first start takes minutes, with much memory to check up to a quarter of an hour. After this
 * connecting by hand is offered as well; StrataProx goes on trying.
 */
export const FIRST_START = 30 * 60_000;
/**
 * Installed from the ISO, and on its first start: how much of the time is left in which it is only
 * waited for, as it lets StrataProx in by itself. 0 = not, or not any more.
 */
export function firstStart(server: number, machines: InstallMachine[], now: number): number {
  const m = machines.find((x) => x.assigned?.server === server);
  if (!m?.reported || m.firstBootAt) return 0;
  return Math.max(0, Date.parse(m.reported.at) + FIRST_START - now);
}

/** Installed by its own word; its first start, which lets StrataProx in, may still be to come. */
export const canConnect = (
  server: number,
  path: InstallPath | null,
  installed: Set<number>,
  machines: InstallMachine[],
): boolean =>
  path === 'have' ||
  installed.has(server) ||
  machines.some((m) => m.assigned?.server === server && m.reported !== null);

/**
 * Servers whose reads are of before: they are to be installed by this deployment and were not
 * yet, and nothing was read in it. With the ones that are installed already, the reads count.
 */
export function readsOfBefore(
  { servers, runs }: Deployment,
  path: InstallPath | null,
  installed: Set<number>,
  machines: InstallMachine[],
): number[] {
  if (path !== 'iso') return [];
  return servers
    .map((s) => s.index)
    .filter(
      (i) =>
        !canConnect(i, path, installed, machines) &&
        !runs.some((r) => r.server === i && r.step === 'read' && r.result === 'ok'),
    );
}

/** The way of one server through the deployment, for its card and the list of all. */
export function serverWay(
  p: ServerProgress,
  first: boolean,
  cluster: boolean,
  installed: boolean,
): { id: 'installed' | DeployStage; state: GuideState }[] {
  const order: DeployStage[] = [
    'connect',
    'setup',
    ...(cluster ? ([first ? 'create' : 'join'] as DeployStage[]) : []),
    ...(first ? (['services'] as const) : []),
  ];
  const at = !installed ? -1 : p.stage === 'done' ? order.length : order.indexOf(p.stage);
  return [
    { id: 'installed', state: installed ? 'done' : 'now' },
    ...order.map((id, i) => ({
      id,
      state: (i < at ? (p.left?.[id] ? 'open' : 'done') : i === at ? 'now' : 'later') as GuideState,
    })),
  ];
}

/** An assignment nobody asked for in time: the machine gets no answer any more. */
export const ranOut = (m: InstallMachine, now: number) =>
  !!m.assigned && !m.answeredAt && Date.parse(m.assigned.at) + ANSWER_MINUTES * 60_000 <= now;

/** A server can take minutes to start; a machine that asks by itself is heard more often. */
const SILENT_AFTER = 15 * 60_000;
/** It should ask again by itself, but does not: it started from something else, or stands still. */
export const silent = (m: InstallMachine, now: number) =>
  now - Date.parse(m.lastSeen) > SILENT_AFTER;

/**
 * Installed, but it started from the ISO again and keeps doing so: that is known, as it asks. It
 * needs its disk first in the boot order, or the ISO gone.
 */
export const isoAgain = (
  m: InstallMachine,
  now: number,
  /** What ended well on the server since then ran from its disk, so the ISO is out of the way. */
  runs: readonly DeployRun[] = [],
): boolean =>
  !runs.some(
    (r) =>
      r.server === m.assigned?.server && r.result === 'ok' && r.end !== null && r.end > m.lastSeen,
  ) &&
  m.reported !== null &&
  Date.parse(m.lastSeen) > Date.parse(m.firstBootAt ?? m.reported.at) &&
  !silent(m, now);

/**
 * Servers that joined, but that the cluster does not list any more in a read since: they were taken
 * out to be replaced, and what the runs tell is of the old one.
 */
export function leftCluster(
  { servers, runs }: Deployment,
  reads: readonly Pick<ServerFacts, 'collectedAt' | 'cluster'>[],
): Set<number> {
  const newest = reads
    .filter((f) => f.cluster !== null)
    .sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0];
  return new Set(
    servers.flatMap(({ index, hostname }) => {
      const join = runs.find((r) => r.server === index && r.step === 'join' && r.result === 'ok');
      const since = join?.end && newest && Date.parse(newest.collectedAt) > Date.parse(join.end);
      const out = since && isMember(runs, index) && !newest.cluster!.nodes.includes(hostname);
      return out ? [index] : [];
    }),
  );
}

/** The first one not done is now, those after it come later. */
function inOrder<T extends string>(ids: readonly T[], done: (id: T) => boolean) {
  const now = ids.find((id) => !done(id));
  return ids.map((id) => ({
    id,
    state: (done(id) ? 'done' : id === now ? 'now' : 'later') as GuideState,
  }));
}

const STAGES: Partial<Record<GuideStepId, DeployStage[]>> = {
  connect: ['connect'],
  setup: ['setup'],
  cluster: ['create', 'join'],
  storage: ['services'],
};

/** Where a server without Proxmox VE is on its way to it. */
export type InstallState = 'next' | 'waits' | 'assigned' | 'silent' | 'occupied' | 'installing';

/**
 * What each server that is not installed yet waits for, by its index. Which machine becomes which
 * server is only said when it is assigned, so the first one nobody took is the next to start.
 */
export function toInstall(
  servers: Deployment['servers'],
  installed: ReadonlySet<number>,
  machines: InstallMachine[],
  now = 0,
): Map<number, InstallState> {
  const out = new Map<number, InstallState>();
  let next = true;
  for (const { index } of servers) {
    const m = machines.find((x) => x.assigned?.server === index);
    if (installed.has(index) || m?.reported) continue;
    const asked = (x: InstallMachine) =>
      x.answeredAt
        ? 'installing'
        : x.occupied
          ? 'occupied'
          : silent(x, now)
            ? 'silent'
            : 'assigned';
    out.set(index, m ? asked(m) : next ? 'next' : 'waits');
    if (!m) next = false;
  }
  return out;
}

export function deployGuide(i: GuideInput): Guide {
  const { deployment: d, machines } = i;
  const { servers, runs, backup, witness, cluster } = d;
  const progress = deployProgress(d);
  const backupDone = !backup || backup.later === true || backupProgress(backup, runs).stage === 'done'; // prettier-ignore
  const witnessDone = !witness || witness.prepared;
  const name = (index: number) => servers.find((s) => s.index === index)?.hostname ?? '';

  const installed = new Set(
    servers
      .filter((s) => {
        const m = machines.find((x) => x.assigned?.server === s.index);
        // Assigned again: it is being installed anew, whatever it did before.
        if (m) return m.firstBootAt !== null || (m.reported !== null && letsIn(s, runs));
        return s.fingerprint !== null;
      })
      .map((s) => s.index),
  );
  const usable = (index: number) => i.path === 'have' || installed.has(index);
  /** Neither the one that hangs at its ISO nor one that was taken out is a server of the cluster. */
  const hangs = machines.find((m) => m.assigned && m.firstBootAt && isoAgain(m, i.now, runs));
  const away = (index: number) =>
    hangs?.assigned?.server === index || (i.gone?.has(index) ?? false);
  const connected = servers.filter((s) => usable(s.index) && letsIn(s, runs)).length;
  const setUp = progress.filter(
    (p, n) => usable(servers[n]!.index) && p.stage !== 'connect' && p.stage !== 'setup',
  ).length;
  const members = progress.filter(
    (p, n) =>
      usable(servers[n]!.index) &&
      !away(servers[n]!.index) &&
      (p.stage === 'done' || (n === 0 && p.stage === 'services')),
  ).length;
  const total = servers.length;
  const allInstalled = servers.every((s) => usable(s.index));
  const storageDone =
    progress.every((p, n) => p.stage === 'done' && !away(servers[n]!.index)) &&
    backupDone &&
    witnessDone;

  const done: Record<GuideStepId, boolean> = {
    start: d.open,
    install: i.path !== null && allInstalled,
    connect: connected === total,
    setup: setUp === total,
    cluster: members === total,
    storage: allInstalled && storageDone,
    guests: guestsRestored(d),
    finish: false,
  };
  const count: Partial<Record<GuideStepId, [number, number]>> = {
    ...(i.path === 'iso' ? { install: [installed.size, total] } : {}),
    connect: [connected, total],
    // Something refused still counts as set up, so the way goes on, but not as all of it.
    setup: [setUp - progress.filter((p) => p.stage !== 'setup' && p.left?.setup).length, total],
    cluster: [members, total],
  };
  const ids = guideSteps({
    cluster: cluster !== '',
    restore: i.restore === true,
    already: i.already === true && i.path === 'have',
  });
  const missing = (stage: DeployStage) => progress.some((p) => p.left?.[stage]);
  const backupLeft = backup ? backupProgress(backup, runs).left?.backup : undefined;
  const open: Partial<Record<GuideStepId, boolean>> = {
    setup: missing('setup'),
    storage:
      missing('services') ||
      Boolean(backupLeft) ||
      (backup?.later === true && backupProgress(backup, runs).stage !== 'done') ||
      (i.later ?? 0) > 0,
  };
  const steps = inOrder(ids, (id) => done[id]).map((s) => ({
    ...s,
    ...(s.state === 'done' && open[s.id] ? { state: 'open' as const } : {}),
    ...(count[s.id] ? { count: count[s.id] } : {}),
  }));

  // A machine can only ask from an ISO that was built, with an address it got.
  const asked = machines.length > 0;
  const left = total - machines.filter((m) => m.assigned).length;
  const partDone: Record<InstallPart, boolean> = {
    password: i.password,
    // Each machine needs it twice, to ask and for its answer; not while the last one installs.
    network:
      i.network ||
      allInstalled ||
      (asked && machines.every((m) => m.answeredAt !== null) && left <= 0),
    iso: i.iso || asked,
    machines: allInstalled,
  };
  const partList = inOrder(INSTALL_PARTS, (p) => partDone[p]);
  const parts = Object.fromEntries(partList.map((p) => [p.id, p.state])) as Guide['parts'];

  const [action, host] = ((): [GuideAction, string] => {
    const step = steps.find((s) => s.state === 'now')!.id;
    // One that waits for an answer goes before one that simply runs.
    const running = runs.find((r) => !r.end && r.question) ?? runs.find((r) => !r.end);
    if (step === 'start') return ['unlock', ''];
    if (step === 'install') {
      if (i.path === null) return ['path', ''];
      const part = partList.find((p) => p.state === 'now')!.id;
      if (part !== 'machines') return [part, ''];
      const open = machines.filter((m) => !m.assigned || !installed.has(m.assigned.server));
      const of = (m: InstallMachine) => name(m.assigned!.server);
      if (open.some((m) => !m.assigned)) return ['assign', ''];
      const late = open.find((m) => ranOut(m, i.now));
      if (late) return ['expired', of(late)];
      const waits = open.find((m) => !m.answeredAt);
      if (waits)
        return [waits.occupied ? 'occupied' : silent(waits, i.now) ? 'silent' : 'asks', of(waits)];
      const installs = open.find((m) => !m.reported);
      if (installs) return ['installing', of(installs)];
      const boots = open.find((m) => !m.firstBootAt);
      if (boots) return [isoAgain(boots, i.now, runs) ? 'isoAgain' : 'firstBoot', of(boots)];
      const next = [...toInstall(servers, installed, machines)].find(([, s]) => s === 'next');
      return ['machines', next ? name(next[0]) : ''];
    }
    if (!running && step !== 'connect' && step !== 'setup') {
      const gone = servers.find((s) => i.gone?.has(s.index));
      if (gone) return ['reinstall', gone.hostname];
      if (hangs) return ['isoAgain', name(hangs.assigned!.server)];
    }
    if (step === 'finish') {
      // Something that still changes a server, such as clearing a disk, is no end; a read is none.
      if (running && running.step !== 'read' && running.step !== 'check')
        return [running.question ? 'question' : 'running', name(running.server)];
      const at = progress.findIndex((p) => p.left);
      if (!running && at < 0 && !backupLeft && i.later) return ['leftOut', servers[0]!.hostname];
      if (!running && at < 0 && !backupLeft && backup?.later) return ['backupWaits', ''];
      if (running || (at < 0 && !backupLeft)) return ['finish', ''];
      if (at < 0) return ['left', backup!.hostname || backup!.address];
      // Real problems first.
      const real = progress.findIndex((p) => p.left && !p.chosen);
      if (real < 0 && !backupLeft) return ['leftOut', servers[at]!.hostname];
      return ['left', real < 0 ? backup!.hostname || backup!.address : servers[real]!.hostname];
    }
    // Servers are set up side by side: while one works, another can go on. Not while the first one
    // is set up: the others can follow it by themselves then, and the page asks about it.
    const through = progress.some((p) => p.stage !== 'connect' && p.stage !== 'setup');
    const free = progress.findIndex(
      (p, n) =>
        p.next &&
        (p.stage === 'connect' || (p.stage === 'setup' && through)) &&
        !runs.some((r) => !r.end && r.server === servers[n]!.index),
    );
    if (running && !running.question && free >= 0)
      return [progress[free]!.stage as 'connect' | 'setup', servers[free]!.hostname];
    if (running)
      return [
        running.question ? 'question' : 'running',
        name(running.server) || (running.server === 0 ? backup!.hostname : ''),
      ];
    if (step === 'guests') return ['guests', servers[0]!.hostname];
    // Servers go on side by side; the guide names one that is still at the step it shows.
    const own = STAGES[step] ?? [];
    const mine = progress.findIndex((p) => p.next && own.includes(p.stage));
    const at = mine >= 0 ? mine : progress.findIndex((p) => p.next);
    const p = progress[at];
    if (p && p.stage !== 'done') return [p.stage, servers[at]!.hostname];
    if (!backupDone) return ['backup', backup!.hostname || backup!.address];
    if (!witnessDone) return ['witness', witness!.hostname || witness!.address];
    return ['services', servers[0]!.hostname];
  })();

  return {
    steps,
    action,
    host,
    parts,
    installed,
    allDone: done.storage && (!i.restore || done.guests),
  };
}

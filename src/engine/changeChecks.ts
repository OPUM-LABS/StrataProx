// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { illPools } from './poolRepair.ts';
import { watchedSince } from './haChoice.ts';
import { reachedByOthers } from './serverLoss.ts';
import { jobsApart } from './jobsApart.ts';
import { diskStep, repairProof } from './repairProof.ts';
import { changedSince } from './changeGuests.ts';
import { offNow, powers, quorateNow, serverStates, type Known } from './serverState.ts';
import type { Guest } from '../model/guests.ts';
import {
  checkGuest,
  haMissing,
  liveGuests,
  netName,
  netsApart,
  sameKind,
  wasThere,
} from './guestCompare.ts';
import { guestNetworks } from './guestGuide.ts';
import { TEXT_DATES } from '../i18n/dates.ts';
import { deleteCopy, testCopies } from './testCopy.ts';
import { asOf, coverOf, guestsRead, nightRun } from './guestCover.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS, nodeCompute } from '../model/derive.ts';
import { hasCeph } from '../model/extraStorage.ts';
import { configForNode } from '../model/nicNames.ts';
import type { Change, ProjectConfig, Repair, Vnet } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { storedLines } from './backupState.ts';
import { cephCapacity, osdLayout } from './cephCapacity.ts';
import type { ChangePlan } from './changePlan.ts';
import type { PlanStep } from './deploymentPlan.ts';
import { planNetwork } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import {
  NOOUT_SET,
  brokenLinks,
  verifyServers,
  worstHealth,
  type CheckLine,
} from './verifyServers.ts';

/**
 * What a read of the servers says about an open change: whether the cluster is healthy and backed
 * up before it starts, and which steps are done. Only a new read counts. Pure.
 */

type Reads = Record<string, ServerFacts>;

/** Steps of the setup that stand in a change as well, and that `verifyServers` compares. */
const VERIFIED = ['security.ssh', 'alerts.target', 'repos.time-servers', 'repos.configure', 'features.lldp', 'backup.pbs-connect']; // prettier-ignore
/** Of these a read tells whether they are done; of every other step only a person can. */
const READABLE = [/^add\.(?!.*\.(?:security|prepare)$)/, /^remove\./, /^hardware\./, /^net\./, /^osd\./, /^vlans\.(?:switched|guests)$/, /^vnets$/, /^repair\..+\.(?:guests|ceph|leave|back|home)$/, /^repair\..+\.(?:osd|pool)(?:\.|$)/, /^repair\..+\.boot\./, /^upgrade\.pve/, /^ceph\.(?!replicas)/, /^mtu\.check$/, /\.check$/, /(?:^|\.)ha\.resources$/, /(?:^|\.)backup\.jobs?$/]; // prettier-ignore
export const canBeRead = (id: string): boolean => {
  const m = id.replace(/^change\./, '');
  return READABLE.some((r) => r.test(m)) || VERIFIED.some((k) => m === k || m.endsWith(`.${k}`));
};

/** Health is of this moment: a read older than this proves nothing. */
export const FRESH_MS = 60 * 60_000;
/** A backup older than this is named, without calling it wrong: a job may run weekly. */
const RECENT_BACKUP_MS = 2 * 86_400_000;

/** The clocks of a server and of this computer may differ by so much. */
const CLOCKS_MS = 5 * 60_000;
const startOf = (change: Change) => Date.parse(change.startedAt) - CLOCKS_MS;

/** The reads made after `since` (milliseconds). */
export const readsSince = (reads: Reads, since: number): Reads =>
  Object.fromEntries(
    Object.entries(currentReads(reads)).filter(([, f]) => Date.parse(f.collectedAt) >= since),
  );

const shortDate = (at: number, locale: Locale) =>
  new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(at);

const newestFirst = (reads: Reads) =>
  Object.values(reads).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt));

/** The lines of the last failed backup task that say what went wrong. */
const WHY_FAILED =
  "pvenode task log \"$(pvenode task list --typefilter vzdump --errors 1 --limit 1 --output-format json | grep -oE 'UPID:[^\"]+' | head -n 1)\" --limit 5000 | grep -iE 'error|fail|no space'";

/** Is every guest covered by a job, and did the last backups end well? */
export function backupLines(
  config: ProjectConfig,
  reads: Reads,
  clock: number,
  locale: Locale,
  /** Of the project: they say where the disks are. */
  planned: readonly Guest[] = [],
): CheckLine[] {
  const t = MESSAGES[locale].engine.change.checks;
  const { solution, product = '' } = config.backup;
  if (solution === 'veeam') return [{ state: 'unknown', aside: true, text: t.veeam }];
  if (solution === 'other')
    return [{ state: 'unknown', aside: true, text: t.otherBackup(product) }];
  const all = newestFirst(reads);
  const now = asOf(all, clock);
  const list = guestsRead(all);
  if (!list) return [{ state: 'unknown', text: t.guestsUnknown }];
  if (list.length === 0) return [{ state: 'pass', text: t.noGuests }];
  const lines: CheckLine[] = [];
  const name = (g: (typeof list)[number]) => (g.name ? `${g.name} (${g.id})` : String(g.id));
  const uncovered = list.filter((g) => g.check?.backup === false);
  const untold = list.filter((g) => (g.check?.backup ?? null) === null);
  if (uncovered.length > 0)
    lines.push({
      state: 'fail',
      help: 'uncovered',
      text: t.uncovered(uncovered.map(name).join(', ')),
      ...(uncovered.length > 3 && {
        brief: { text: t.uncoveredCount(uncovered.length), names: uncovered.map(name) },
      }),
    });
  else if (untold.length > 0) lines.push({ state: 'unknown', text: t.coverageUnknown });
  else lines.push({ state: 'pass', text: t.covered(list.length) });

  // A job runs on the server where the guest is.
  const cover = coverOf(list, all, now);
  for (const f of [...all].sort((a, b) => a.host.localeCompare(b.host))) {
    if (!list.some((g) => g.node === f.host && g.check?.backup) && !cover.some((c) => c.missedOn === f.host)) continue; // prettier-ignore
    if (!f.backups) {
      lines.push({ state: 'unknown', help: 'oldKey', text: t.backupsUnread(f.host) });
      continue;
    }
    const night = nightRun(f, cover);
    const last = night?.run;
    if (!last) {
      lines.push({ state: 'unknown', text: t.noBackupYet(f.host) });
      continue;
    }
    const hours = Math.max(0, Math.round((now - last.end * 1000) / 3_600_000));
    const recent = now - last.end * 1000 <= RECENT_BACKUP_MS;
    // Of an old read, the hours would be those of that day: a date stays true.
    const age = now !== clock ? t.on(shortDate(last.end * 1000, locale)) : hours < 48 ? t.hours(hours) : t.days(Math.floor(hours / 24)); // prettier-ignore
    const missed = night.missed.map((c) => name(c.guest));
    if (night.caughtUp) lines.push({ state: 'pass', text: t.backupCaughtUp(f.host, age) });
    else if (last.result === 'failed')
      lines.push({
        state: 'fail',
        help: 'backupFailed',
        key: `backup:${f.host}`,
        host: f.host,
        text: t.backupFailed(f.host, age, missed.join(', ')),
        // The reason is in the log only, and nothing of a log is read.
        command: `${MESSAGES[locale].engine.change.shared.onHost(f.host)}\n${WHY_FAILED}`,
      });
    else if (last.result === 'warnings')
      lines.push({ state: 'unknown', text: t.backupWarnings(f.host, age) });
    else
      lines.push({
        state: recent ? 'pass' : 'unknown',
        text: recent ? t.backupOk(f.host, age) : t.backupOld(f.host, age),
      });
  }
  const { testCopy } = MESSAGES[locale].engine.backupState;
  for (const g of testCopies(reads))
    lines.push({ ...{ state: 'fail', help: 'testCopy', key: `copy:${g.id}`, host: g.node }, text: testCopy(`${g.name} (${g.id})`, g.node), command: deleteCopy(g) }); // prettier-ignore
  return [
    ...lines,
    ...storedLines(list, all, now, locale, config.backup.schedule, config.backup.joined, (id) =>
      reachedByOthers(
        config,
        planned.find((g) => g.id === id),
      ),
    ), // prettier-ignore,
  ];
}

/** What Ceph reports while it is told to leave its data where it is. */
export const NOOUT = NOOUT_SET;
/** Set by the plan while disks are put in, and taken back by its last line: `norebalance`, or both. */
const PLAN_FLAG = /^(?:(?:noout|norebalance)(?:,\s*)?)+ flag\(s\) set$/;

/**
 * Quorum, links, Ceph, HA and storages. With something `failed`, only the rest must be well.
 * `during` a change a server that has not joined yet is not missed, and Ceph may be moving data.
 */
/**
 * What Ceph says when a server is off and nothing else is the matter: its disks and its monitor are
 * away and copies are missing. Anything else, such as a full pool or data nobody reaches, is not.
 */
const FROM_MISSING = [
  /^\d+ (osds?|hosts?|racks?|datacenters?)( \(\d+ osds?\))? down\b/i,
  /^\d+\/\d+ mons? down\b/i,
  /^Degraded data redundancy\b/i,
  /^no active mgr standby\b|^insufficient standby/i,
  // Its disks were taken out of Ceph already.
  /^OSD count \d+ < osd_pool_default_size/i,
];
export const followsMissing = (health: string | null, problems: readonly string[]): boolean =>
  health === 'HEALTH_WARN' &&
  problems.some((p) => p !== NOOUT) &&
  problems.every((p) => p === NOOUT || FROM_MISSING.some((x) => x.test(p.trim())));

export function healthLines(
  config: ProjectConfig,
  reads: Reads,
  locale: Locale,
  {
    failed,
    during,
    daily = false,
    round = false,
    replaced = false,
    known = {},
  }: {
    /**
     * The project they belong to: which server is out for work or newer than the read, and, where
     * `change` is given, which one is being replaced and that its steps ask Ceph to hold still.
     */
    known?: Known;
    failed?: Repair | undefined;
    during?: Change;
    /** How the cluster is, not whether a change went well: a server may be still to join. */
    daily?: boolean;
    /** A round through the servers is open: until its end Ceph is told to leave its data alone. */
    round?: boolean;
    /** The dead server was taken out: the one that answers is the new one. */
    replaced?: boolean;
  } = {},
): CheckLine[] {
  const states = new Map(
    serverStates({ ...known, config, servers: reads }).map((s) => [s.node, s.is]),
  );
  /** Nobody may switch it on again. */
  const replacing = known.change?.repair?.kind === 'server' ? known.change.repair.node : 0;
  const isRound = round || !!(known.updateRound ?? known.nicRound);
  const isOut = [...states.values()].includes('out');
  const planOpen = known.change !== undefined;
  const t = MESSAGES[locale].engine.change.checks;
  const nodes = allNodes(config);
  const dead = failed?.kind === 'server' ? failed.node : 0;
  const all = newestFirst(reads);
  const members = all[0]?.cluster?.nodes ?? [];
  const met = during && new Set(allNodes(during.before).map((n) => n.hostname));
  const gone = during?.repair?.kind === 'server' ? during.repair.node : 0;
  const expected = nodes.filter((n) =>
    met
      ? n.index === gone
        ? reads[String(n.index)] !== undefined
        : met.has(n.hostname) || members.includes(n.hostname)
      : n.index !== dead,
  );
  if (all.length === 0) return [{ state: 'unknown', text: t.notRead }];
  const lines: CheckLine[] = [];
  let missing = 0;
  const unread = expected.filter((n) => !reads[String(n.index)]).map((n) => n.hostname);
  if (unread.length > 0) lines.push({ state: 'unknown', text: t.serversUnread(unread.join(', ')) });

  const lost = during?.repair?.kind === 'server' ? gone : dead;
  const old = nodes.find((n) => n.index === lost)?.hostname;
  // Up to the step that takes it out this is the old one: then there is nothing to replace.
  if (old && !replaced && powers(reads).members?.includes(old))
    lines.push({ state: 'unknown', text: t.answersAgain(old) });
  if (nodes.length > 1) {
    const quorum = quorateNow(reads);
    if (quorum === false) lines.push({ state: 'fail', help: 'notQuorate', text: t.notQuorate });
    else if (quorum === null) lines.push({ state: 'unknown', text: t.quorumUnknown });
    else lines.push({ state: 'pass', text: t.quorate });
    const online = powers(reads).members;
    // One that never joined is not offline: the cluster is still being built.
    const inside = new Set(all.flatMap((f) => f.cluster?.nodes ?? []));
    const outside = daily && inside.size > 0 ? expected.filter((n) => !inside.has(n.hostname)) : [];
    if (outside.length > 0)
      lines.push({
        state: 'unknown',
        text: t.notJoined(outside.map((n) => n.hostname).join(', ')),
      });
    const away = online
      ? expected.filter(
          (n) => !['on', 'new'].includes(states.get(n.index)!) && !outside.includes(n),
        )
      : [];
    // With a server off, the links to it are down as well: that is no other fault.
    missing = away.length;
    const off = away.filter((n) => n.index !== replacing && states.get(n.index) !== 'out');
    for (const { hostname: host } of away.filter((n) => states.get(n.index) === 'out'))
      lines.push({ state: 'unknown', aside: true, host, text: t.outNow(host) });
    for (const { hostname: host } of away.filter(
      (n) => n.index === replacing && states.get(n.index) !== 'out',
    ))
      lines.push({ state: 'fail', help: 'offlineOut', host, text: t.offline(host) });
    if (off.length > 0)
      lines.push({
        state: 'fail',
        help: 'offline',
        ...(off.length === 1 && { host: off[0]!.hostname }),
        text: t.offline(off.map((n) => n.hostname).join(', ')),
      });
    else if (online && away.length === 0 && outside.length < expected.length)
      lines.push({
        state: 'pass',
        text:
          old && !replaced && !online.includes(old)
            ? t.onlineLeft(expected.length - outside.length, old)
            : t.online(expected.length - outside.length),
      });
    const broken = brokenLinks(all);
    // Every link to a dead server is down.
    if (broken && !dead && missing === 0 && !(during?.repair?.kind === 'server' && !replaced))
      lines.push({ state: 'fail', help: 'linksDown', text: t.linksDown }); // prettier-ignore
    else if (broken && missing > 0)
      lines.push({ state: 'unknown', aside: true, text: t.linksFollow });
    else if (broken === null) lines.push({ state: 'unknown', text: t.linksUnknown });
    else if (!dead && !broken) lines.push({ state: 'pass', text: t.linksOk });
  }
  if (hasCeph(config)) {
    // Disks of the plan that are not in Ceph: nothing gets well by waiting for it.
    const osds = all.find((f) => f.cephCluster)?.cephCluster?.osds;
    const lacks =
      !osds || !(daily || (during?.repair?.kind === 'server' && replaced))
        ? []
        : expected.flatMap((n) => {
            if (states.get(n.index) !== 'on' || !reads[String(n.index)]) return [];
            const has = osds.filter((o) => o.host === n.hostname).length;
            const want = osdLayout(config, n.index).osdsPerNode;
            return has < want ? [{ host: n.hostname, has, want, next: n.index === replacing || (known.change?.repair?.kind === 'osd' && known.change.repair.node === n.index) }] : []; // prettier-ignore
          });
    /** The plan of the repair puts them in: that they are not there yet is its next step. */
    const next = during?.repair?.kind === 'server';
    for (const { host, has, want, next: soon } of lacks)
      lines.push(
        next || soon
          ? { state: 'unknown', host, text: t.osdsNext(host, has, want) }
          : { state: 'fail', help: 'osdsMissing', host, text: t.osdsMissing(host, has, want) },
      );
    const health = worstHealth(all);
    // Each copy goes on another server: with fewer of them than copies nothing is made by waiting.
    const hosts = expected.filter((n) => states.get(n.index) === 'on' && osds?.some((o) => o.host === n.hostname)); // prettier-ignore
    const heals = !osds || hosts.length >= cephCapacity(config).size;
    const short = (old ? [old] : expected.filter((n) => !hosts.includes(n)).map((n) => n.hostname)).join(', '); // prettier-ignore
    const told = all.find((f) => f.cephCluster)?.cephCluster?.problems ?? [];
    /** Of a change that is open: its own step has set the flag. */
    const byPlan = (planOpen || during !== undefined || replacing > 0) && told.some((p) => p !== NOOUT && PLAN_FLAG.test(p)); // prettier-ignore
    const problems = told.filter((p) => p !== NOOUT && !(byPlan && PLAN_FLAG.test(p)));
    /** Nothing else is the matter than what somebody asked Ceph for. */
    const onlyNoout = health === 'HEALTH_WARN' && told.length > 0 && problems.length === 0;
    const what = problems.length > 0 ? `: ${problems.join('; ')}` : '';
    if (!health) lines.push({ state: 'unknown', text: t.cephUnknown });
    else if (health === 'HEALTH_OK') lines.push({ state: 'pass', text: t.cephOk });
    else if (byPlan && health === 'HEALTH_WARN' && problems.length === 0)
      lines.push({ state: 'unknown', aside: true, text: t.cephHeld });
    // The disks and the monitor of that server are missing with it: one fault, not two.
    else if (
      // With a server off for the work on it this is so during a change as well.
      (daily || (isOut && missing > 0)) &&
      (missing > 0 || replacing > 0) &&
      !failed &&
      (!during || isOut) &&
      followsMissing(health, problems)
    ) {
      lines.push({ state: 'unknown', aside: true, text: (missing > 0 && replacing === 0 ? t.cephFollows : t.cephFollowsNew)(`${health}${what}`) }); // prettier-ignore
      // It does not go by itself once the server is back.
      if (told.includes(NOOUT) && !isRound && !planOpen)
        lines.push({ state: 'fail', help: 'noout', text: t.cephNooutLeft });
    } else if (onlyNoout)
      lines.push(
        isRound
          ? { state: 'pass', text: t.cephNoout }
          : { state: 'fail', help: 'noout', text: t.cephNooutLeft },
      );
    else if (
      failed &&
      (failed.kind === 'osd' || failed.kind === 'server') &&
      health === 'HEALTH_WARN'
    )
      // Whether it is only the failed part is for a person to tell.
      lines.push({ state: 'unknown', text: t.cephExpected(`${health}${what}`) });
    else if (during && (lacks.length === 0 || next) && health === 'HEALTH_WARN')
      lines.push({
        state: 'unknown',
        text: heals ? t.cephDuring(`${health}${what}`) : t.cephWaits(`${health}${what}`, short),
      });
    else lines.push({ state: 'fail', help: 'ceph', text: t.cephBad(`${health}${what}`) });
  }
  const ha = all.find((f) => f.haProblems)?.haProblems;
  if (ha && ha.length > 0) lines.push({ state: 'fail', help: 'ha', text: t.haBad(ha.join(', ')) });
  else if (ha) lines.push({ state: 'pass', text: t.haOk });
  for (const f of all) {
    const inactive = (f.live.storageStatus ?? []).filter((s) => !s.active).map((s) => s.id);
    if (inactive.length > 0)
      lines.push({
        state: 'fail',
        help: 'storageOff',
        text: t.storageOff(f.host, inactive.join(', ')),
      });
  }
  return lines;
}

export const allPass = (lines: CheckLine[]) =>
  lines.length > 0 && lines.every((l) => l.state === 'pass');

/**
 * Keys of the steps that a read made since the change began shows as done. What a read cannot
 * tell, such as a leftover that was cleared, stays for the user to tick.
 */
export function provenSteps(
  plan: ChangePlan,
  change: Change,
  target: ProjectConfig,
  servers: Reads,
  done: (s: PlanStep) => boolean,
  now: number,
  locale: Locale,
  /** The VMs of the design, which may have to be on another bridge now. */
  vms: readonly Guest[] = [],
  /** What somebody has accepted is no reason to wait. */
  accepted: (reads: Reads) => (l: CheckLine) => CheckLine = () => (l) => l,
): string[] {
  const reads = readsSince(servers, startOf(change));
  const all = newestFirst(reads);
  if (all.length === 0) return [];
  const { before } = change;
  const fresh = readsSince(servers, Math.max(now - FRESH_MS, startOf(change)));
  const verify = verifyServers(target, planNetwork(target), reads, locale);
  const nodes = allNodes(target);
  const newest = all[0]!;
  const members = newest.cluster?.nodes ?? null;
  const online = newest.live.online;
  const ceph = all.find((f) => f.cephCluster)?.cephCluster;
  const guests = all.find((f) => f.guests.list !== null)?.guests.list ?? null;
  const templates = all.find((f) => f.templates)?.templates ?? [];
  const indexOf = (host: string) => nodes.find((n) => n.hostname === host)?.index ?? 0;
  const joined = (host: string) =>
    members?.includes(host) === true && online?.includes(host) === true;
  // A dead server that was installed again under its name is online, and was read since.
  const dead = change.repair?.kind === 'server' ? allNodes(before).find((n) => n.index === change.repair!.node)?.hostname : undefined; // prettier-ignore
  const left = plan.change.find((s) => s.id === `change.repair.${dead}.leave`);
  /** Never taken out, it is the old one that answers again: nothing of the new one is done. */
  const anew = (host: string) => host !== dead || !left || done(left);
  const back = (host: string) =>
    anew(host) && joined(host) && reads[String(indexOf(host))] !== undefined;
  const osdsUp = (host: string) => ceph?.osds.filter((o) => o.host === host && o.up && o.in).length;
  const planned = (host: string) => osdLayout(target, indexOf(host)).osdsPerNode;

  const hardware = (host: string): boolean => {
    const item = plan.items.find((i) => i.kind === 'hardware' && i.host === host);
    const f = reads[String(indexOf(host))];
    if (!item || item.kind !== 'hardware' || !f) return false;
    const { ramPerNodeGb, cores } = nodeCompute(target, item.index);
    if (item.ram && !(f.memGib && Math.abs(f.memGib / ramPerNodeGb - 1) < 0.1)) return false;
    if (item.cores && (f.cpu?.sockets ?? 0) * (f.cpu?.coresPerSocket ?? 0) !== cores) return false;
    return item.cards.every(({ speed }) => {
      const wanted = configForNode(target, item.index)
        .network.nicGroups.filter((g) => g.speed === speed)
        .reduce((sum, g) => sum + g.count, 0);
      const mbps = NIC_SPEED_GBPS[speed] * 1000;
      return f.nics.filter((n) => (n.maxMbps ?? n.speedMbps) === mbps).length >= wanted;
    });
  };
  const network = (host: string): boolean => {
    const keys = ['network.deploy', 'network.bonds', 'network.mtu'].map(
      (k) => `${k}@${indexOf(host)}`,
    );
    return verify.passing.includes(keys[0]!) && !keys.some((k) => verify.failing.includes(k)) && vmsThere(host); // prettier-ignore
  };
  /** The VMs of the design are on their networks, on this server or on all of them. */
  const networks = vms.length > 0 ? guestNetworks(target, planNetwork(target), locale) : [];
  const vmsThere = (host?: string): boolean =>
    vms.every((g) => {
      const live = guests?.find((x) => x.id === g.id);
      return !live || (host !== undefined && live.node !== host) || netsApart(g, live, networks).length === 0; // prettier-ignore
    });

  const proves = (s: PlanStep): boolean => {
    const m = /^change\.(.+)$/.exec(s.id)?.[1] ?? '';
    const part = (re: RegExp) => re.exec(m)?.[1];
    let host = part(/^add\.(.+?)(?:\.prepare)?$/);
    if (host && !host.endsWith('.security')) return back(host);
    host = part(/^remove\.(.+)\.guests$/);
    if (host) return ![...(guests ?? [{ node: host }]), ...templates].some((g) => g.node === host);
    host = part(/^remove\.(.+)$/);
    if (host && !host.startsWith('ceph.') && !host.endsWith('.cleanup'))
      return members !== null && !members.includes(host);
    if (m.startsWith('remove.ceph.') && ceph) {
      const gone = plan.items.flatMap((i) => (i.kind === 'remove-server' ? [i.host] : []));
      return gone.every(
        (h) => osdsUp(h) === 0 && !ceph.osds.some((o) => o.host === h) && !ceph.mons?.includes(h),
      );
    }
    host = part(/^hardware\.(.+)$/);
    if (host) return hardware(host);
    if (/^vlans\.(switched|guests)$/.test(m))
      return vms.length > 0 && guests !== null && guests.some((g) => g.check?.nets) && vmsThere();
    host = part(/^net\.(.+)$/);
    if (host) return network(host);
    host = part(/^osd\.(.+)$/);
    if (host) {
      const item = plan.items.find((i) => i.kind === 'osd' && i.host === host);
      // Other disks in the same number look the same from here.
      return item?.kind === 'osd' && item.same && osdsUp(host) === planned(host);
    }
    /** Of these commands: who is moved, restored or started by them. */
    const lines = (s.commands ?? '').split('\n');
    const idsOf = (re: RegExp) => lines.flatMap((l) => { const m = re.exec(l); return m ? [Number(m[1])] : []; }); // prettier-ignore
    const everybody = [...(guests ?? []), ...templates];
    const runs = (ids: number[]) =>
      ids.every((id) => guests?.some((g) => g.id === id && g.running));
    host = part(/^repair\.(.+)\.guests$/);
    if (host) {
      const ids = idsOf(/^mv \S+\/(\d+)\.conf /);
      const off = everybody.filter((g) => ids.includes(g.id) && g.node !== host);
      return ids.length > 0 && guests !== null && off.length === ids.length && runs(idsOf(/^(?:qm|pct) start (\d+)/)); // prettier-ignore
    }
    host = part(/^repair\.(.+)\.ceph$/);
    if (host && ceph) return !ceph.osds.some((o) => o.host === host) && ceph.mons?.includes(host) === false; // prettier-ignore
    host = part(/^repair\.(.+)\.leave$/);
    if (host) return members !== null && !members.includes(host);
    host = part(/^repair\.(.+)\.(?:back|home)$/);
    if (host) {
      const ids = idsOf(/^(?:cp \S+\/(\d+)\.conf |(?:qm|pct) migrate \d+ )/).filter((id) => !Number.isNaN(id)); // prettier-ignore
      const moved = [...ids, ...idsOf(/^(?:qm|pct) migrate (\d+) /)];
      return back(host) && moved.length > 0 && moved.every((id) => everybody.some((g) => g.id === id && g.node === host)) && runs(idsOf(/^(?:qm|pct) start (\d+)/)); // prettier-ignore
    }
    // What the page beside it reads as done is done here as well (round 31: “no read has shown it”).
    if (m === 'vnets') {
      const [was, is] = [before, target].map((c) => (c.network.stack === 'sdn' ? c.network.sdn.vnets : [])) as [Vnet[], Vnet[]]; // prettier-ignore
      const seen = all.filter((f) => f.live.ifaces.some((i) => i.kind === 'bridge'));
      const has = new Set(seen.flatMap((f) => f.live.ifaces.map((i) => i.name)));
      const gone = was.filter((v) => !is.some((x) => x.id === v.id));
      // Another number or range of one that stays no read tells.
      const same = is.every((v) => { const w = was.find((x) => x.id === v.id); return !w || (w.tag === v.tag && w.subnet === v.subnet && w.gateway === v.gateway); }); // prettier-ignore
      return seen.length > 0 && same && is.every((v) => has.has(v.id)) && !gone.some((v) => has.has(v.id)); // prettier-ignore
    }
    if (/(?:^|\.)ha\.resources$/.test(m)) {
      const wanted = vms.filter((g) => !g.draft && g.ha && guests?.some((l) => l.id === g.id));
      const { off } = watchedSince(change.guests ?? [], vms);
      const is = (g: Guest) => guests?.find((l) => l.id === g.id)?.check?.ha;
      return wanted.length + off.length > 0 && wanted.every((g) => is(g) === true) && off.every((g) => is(g) !== true); // prettier-ignore
    }
    if (nodes.every((n) => reads[String(n.index)])) {
      const shown = VERIFIED.find((k) => m === k || m.endsWith(`.${k}`));
      const at = (k: string) => verify.passing.includes(k) || nodes.every((n) => verify.passing.includes(`${k}@${n.index}`)); // prettier-ignore
      if (shown) return at(shown);
    }
    if (/(?:^|\.)backup\.jobs?$/.test(m)) return jobsApart(target, reads, locale)?.length === 0;
    if (diskStep(s.id)) return repairProof(change, target, reads, s.id) === true;
    host = part(/^upgrade\.(pve\S*|.+)$/);
    const upgraded = host && indexOf(host) ? reads[String(indexOf(host))] : undefined;
    if (upgraded) return Number(upgraded.pveVersion.split('.')[0]) === target.meta.pveVersion;
    if (m.startsWith('ceph.') && m !== 'ceph.replicas' && ceph) {
      const hosts = plan.items.flatMap((i) => (i.kind === 'add-server' ? [i.host] : []));
      const own = hosts.length > 0 ? hosts : [m.slice('ceph.'.length)];
      return (
        // One that is offline has no disk in Ceph, whatever an old list says.
        own.every((h) => anew(h) && joined(h) && osdsUp(h) === planned(h)) &&
        newest.live.cephHealth === 'HEALTH_OK'
      );
    }
    if (m === 'mtu.check')
      return nodes.every((n) => verify.passing.includes(`network.mtu@${n.index}`));
    if (m.endsWith('.check')) {
      const id = /pvesm status --storage (\S+)/.exec(s.commands ?? '')?.[1];
      return (
        id !== undefined &&
        nodes.every((n) =>
          reads[String(n.index)]?.live.storageStatus?.some((x) => x.id === id && x.active),
        )
      );
    }
    return false;
  };

  const out: string[] = [];
  const begun = plan.change.some(done);
  if (!begun) {
    const good: Record<string, () => CheckLine[]> = {
      'change.before.backup': () => backupLines(before, fresh, now, locale, change.guests ?? vms).map(accepted(fresh)), // prettier-ignore
      'change.before.health': () => healthLines(before, fresh, locale, { failed: change.repair }),
    };
    for (const s of plan.before) if (good[s.id] && allPass(good[s.id]!())) out.push(s.key);
  }
  for (const s of plan.change) if (proves(s)) out.push(s.key);
  // Afterwards counts only once every step of the change is done.
  if (plan.change.every((s) => done(s) || out.includes(s.key)))
    for (const s of plan.after) {
      // Whether a server starts from its new disk no read tells, and this step asks for it as well.
      if (
        s.id === 'change.after.health' &&
        change.repair?.kind !== 'boot-disk' &&
        illPools(Object.values(fresh), locale).length === 0 &&
        allPass(healthLines(target, fresh, locale))
      )
        // prettier-ignore
        out.push(s.key);
      if (
        s.id === 'change.after.verify' &&
        nodes.every((n) => fresh[String(n.index)]) &&
        // What the page shows as not done is not done: HA that is missing, a VM on another bridge.
        // What was different before this change is not its matter, and keeps nobody from finishing.
        notAsPlanned(change, target, servers, vms, locale).mine.length === 0 &&
        // A step no read has seen is not “as the target says”: that one a person ticks.
        plan.change.every((s) => out.includes(s.key) || change.seen?.includes(s.key))
      )
        out.push(s.key);
    }
  return out;
}

/**
 * VMs that were there when the change began and are on no server now, and those a dead server took
 * down that nobody has started since: nothing of the target says so, and it is the worst of all.
 */
export function guestsLost(
  change: Change,
  reads: Reads,
  planned: readonly Guest[],
  nodeCount: number,
  locale: Locale,
): CheckLine[] {
  const live = liveGuests(reads, nodeCount);
  if (!live) return [];
  const t = MESSAGES[locale].engine.change.checks;
  const known = new Map((change.known?.guests ?? []).map((g) => [g.id, g]));
  const say = (g: { id: number; name: string }) => (g.name ? `${g.name} (${g.id})` : String(g.id));
  // One that somebody took out of the project meanwhile is not missed.
  const kept = new Set(planned.map((g) => g.id));
  const was = new Map((change.guests ?? []).filter(wasThere).map((g) => [g.id, g]));
  const there = new Map(live.guests.map((g) => [g.id, g]));
  const gone = [...was.values(), ...[...known.values()].filter((g) => !was.has(g.id))].filter((g) => kept.has(g.id) && !there.has(g.id)); // prettier-ignore
  const off = [...known.values()].filter((g) => g.running && there.get(g.id)?.running === false);
  return [
    // In a cluster every read names the guests of all servers, also while one of them is away.
    ...(live.complete || Object.values(reads).some((f) => f.cluster && f.guests.list) ? gone.map((g): CheckLine => ({ state: 'fail', help: 'guestGone', text: t.guestGone(say(g)) })) : []), // prettier-ignore
    ...off.map((g): CheckLine => ({ state: 'fail', text: t.guestOff(say(g)) })),
  ];
}

/**
 * What the servers do not have as the target says, as last read since the change began: by this
 * change, and what was different before it already. Both empty = as planned, or not read.
 */
const nodesOf = (change: Change) => allNodes(change.before);

export function notAsPlanned(
  change: Change,
  target: ProjectConfig,
  servers: Reads,
  planned: readonly Guest[],
  locale: Locale,
  /** The project it belongs to. */
  known: Known = {},
): { mine: CheckLine[]; earlier: CheckLine[]; unread?: true } {
  const reads = readsSince(servers, startOf(change));
  if (Object.keys(reads).length === 0) return { mine: [], earlier: [], unread: true };
  const wrong = (c: ProjectConfig) => {
    const v = verifyServers(c, planNetwork(c), reads, locale, known);
    return [...v.cluster, ...v.servers.flatMap((s) => s.lines.map((l) => ({ ...l, text: `${s.node.hostname}: ${l.text}` })))].filter((l) => l.state === 'fail'); // prettier-ignore
  };
  // What the failed part had is what a repair brings back: missing after it, it is not done. Only what
  // the server had otherwise while it still lived was different before.
  const part = change.repair && nodesOf(change).find((n) => n.index === change.repair!.node);
  const lived = change.repair?.kind === 'server' ? change.known?.own : undefined;
  const livedSo = new Set(
    part && lived
      ? (verifyServers(change.before, planNetwork(change.before), { [String(part.index)]: lived }, locale).servers.find((s) => s.node.index === part.index)?.lines ?? []) // prettier-ignore
          .filter((l) => l.state === 'fail')
          .map((l) => `${part.hostname}: ${l.text}`)
      : [],
  );
  const isPart = (text: string) => part !== undefined && (text.startsWith(`${part.hostname}: `) || (change.repair?.kind === 'server' && new RegExp(`(?<![\\w-])${part.hostname}(?![\\w-])`).test(text))) && !livedSo.has(text); // prettier-ignore
  // Both are asked about the servers of now: that one is off now says nothing of how it was before.
  const off = [...offNow(reads)];
  const isOff = (text: string) => off.length > 0 && text === MESSAGES[locale].engine.verify.offline(nodesOf(change).filter((n) => off.includes(n.hostname)).map((n) => n.hostname).join(', ')); // prettier-ignore
  const was = new Set(
    wrong(change.before)
      .map((l) => l.text)
      .filter((x) => !isPart(x) && !isOff(x)),
  );
  const now = wrong(target);
  const live = newestFirst(reads).find((f) => f.guests.list !== null)?.guests.list ?? [];
  const t = MESSAGES[locale].guests.check.differences;
  const elsewhere = (c: ProjectConfig, guests: readonly Guest[]) =>
    guests.flatMap((g): CheckLine[] => {
      const there = live.find((x) => x.id === g.id);
      if (!there || !sameKind(g, there)) return [];
      return netsApart(g, there, guestNetworks(c, planNetwork(c), locale)).map(({ wanted, real }) => ({ state: 'fail', text: `${g.name || g.id}: ${t.network(netName(wanted), netName(real))}` })); // prettier-ignore
    });
  // A VM that sat on another network before the change began is not its matter.
  const before = new Set(elsewhere(change.before, change.guests ?? planned).map((l) => l.text));
  const all = elsewhere(target, planned);
  const vms = all.filter((l) => !before.has(l.text));
  // What this change wants of a VM and the server does not have; the rest of them is not its matter.
  const edited = change.guests ? changedSince(planned, change.guests) : new Set<number>();
  for (const g of planned.filter((x) => edited.has(x.id) && !x.draft))
    for (const d of checkGuest(g, live, locale).differences) vms.push({ state: 'fail', text: `${g.name || g.id}: ${d}` }); // prettier-ignore
  const noHa = haMissing(
    planned.filter((g) => !edited.has(g.id)),
    live,
  );
  if (noHa.length > 0) vms.push({ state: 'fail', text: MESSAGES[locale].engine.verify.haMissing(noHa.join(', ')) }); // prettier-ignore
  return {
    mine: [
      ...guestsLost(change, reads, planned, allNodes(target).length, locale),
      // What is about the whole cluster first: behind a row of VMs nobody reads it.
      ...now.filter((l) => !was.has(l.text)),
      ...vms,
    ],
    earlier: [...now.filter((l) => was.has(l.text)), ...all.filter((l) => before.has(l.text))],
  };
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestLoad } from '../guestLoad.ts';
import { withoutOnTheWay } from '../../lib/ordered.ts';
import { serverStates } from '../serverState.ts';
import { jobsApart } from '../jobsApart.ts';
import { standOf } from '../moves.ts';
import { checkOf } from '../designCheck.ts';
import { switchesActAsOne } from '../../model/derive.ts';
import { linkedPairs } from '../peerFailure.ts';
import { orderOfChange } from '../../lib/orderOfChange.ts';
import { readBeforeChange } from '../../lib/readBefore.ts';
import { rackOpen } from '../openItems.ts';
import { orderGaps } from '../orderDocument.ts';
import { designOnly } from '../designOnly.ts';
import { namedNics } from '../../model/nicNames.ts';
import { asOneOpen } from '../haveAnswers.ts';
import { hearsFailures, targetsOf } from '../notifications.ts';
import { asRead, lastRestore, lastUpdates, powerProof, RESTORE_TEST } from '../asRead.ts';
import { itemNames, openPoints } from './openPoints.ts';
import { withBootRead } from '../changePlan.ts';
import { guestCover, needsBackup, wouldBeLost } from '../guestCover.ts';
import { keptApart, networkLabel } from '../router.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../../model/router.ts';
import { downtime, isOver, moveHints, moveProgress, sizeGb, stillToCome } from '../moves.ts';
import { socketTable } from '../socketTable.ts';
import { addressFacts } from '../summaryFacts.ts';
import { upsForServers } from '../../model/ups.ts';
import { powerPlan } from '../power.ts';
import { cableCells, cableHeading, cableTables, portCell } from '../cableTable.ts';
import { isWithoutCable } from '../../model/noCable.ts';
import { backupsAway } from '../../model/backupTargets.ts';
import { OWN_REALM, peopleOf, sourcesOf } from '../../model/people.ts';
import { storageTargets, usesPbs } from '../../model/backupTargets.ts';
import { textBlocks } from '../../lib/textBlocks.ts';
import { isInUse } from '../../lib/inUse.ts';
import { operationOf, problemsOf } from '../../lib/operation.ts';
import { guestsOnOne } from '../serverLoss.ts';
import { TEXT_DATES } from '../../i18n/dates.ts';
import { showDay } from '../../lib/days.ts';
import { entryTexts } from '../../lib/taskLog.ts';
import { GUEST_TAG, type Guest } from '../../model/guests.ts';
import { hostName } from '../../model/naming.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import type { Locale } from '../../i18n/types.ts';
import { APP_NAME, APP_ORG, APP_ORG_URL } from '../../lib/appInfo.ts';
import {
  NIC_SPEED_LABEL,
  allCompute,
  nodeCompute,
  isMetro,
  isTwoSites,
  siteName,
  twoRoomsInUse,
  isHomelab,
} from '../../model/derive.ts';
import {
  afterLoss,
  zfsReplication,
  disksStay,
  hasCeph,
  holdsDisks,
  isLocal,
  planStorages,
  storageDetails,
} from '../../model/extraStorage.ts';
import { PRICES_AS_OF, TIER_NAME, formatEuro, licensing } from '../../model/licensing.ts';
import {
  type TrafficRole,
  REPORT_CHAPTERS,
  type ProjectConfig,
  type ReportChapter,
  type ReportConfig,
  type ReportLevel,
} from '../../model/schema.ts';
import { addressMissing, addressList, networkName, outsideDevices } from '../addressPlan.ts';
import { backupJobsOf, jobGuests, jobKeep } from '../backupJobs.ts';
import { dedupOf, ownDatastore } from '../backupServerView.ts';
import { retentionSpan } from '../backupSize.ts';
import { BOM_GROUPS, billOfMaterials, lineText, toOrder } from '../billOfMaterials.ts';
import { orderState } from '../../lib/ordered.ts';
import { readGuests, serversRun } from '../guestLoad.ts';
import { chosenDevice, realDevices, withRealGraphics } from '../deviceChoice.ts';
import { sameKind } from '../guestCompare.ts';
import { guestStatus } from '../guestStatus.ts';
import { guestNetworks, networkCalled, plannedFiles } from '../guestGuide.ts';
import { guestOs } from '../guestOs.ts';
import { guestSystem, guestTotals, guestDiskGb, guestStorageIds } from '../guestList.ts';
import { cephCapacity, formatTb } from '../cephCapacity.ts';
import { dataSaid, storageCapacity } from '../storageCapacity.ts';
import { COLLECTOR_FILENAME } from '../collectorScript.ts';
import { computeSizing, formatGb } from '../computeSizing.ts';
import {
  buildDeploymentPlan,
  isDone,
  type DeploymentPlan,
  type PlanStep,
  isTest,
} from '../deploymentPlan.ts';
import { failuresThatStop } from '../failoverTests.ts';
import { simulateFailure, worstServer, type FailureScenario, type Verdict } from '../failures.ts';
import { langOf, type ExportProject } from '../markdownExport.ts';
import { approvedBy, validApproval } from '../approval.ts';
import { numberOf } from '../plainVlans.ts';
import {
  netAddress,
  planForNode,
  planNetwork,
  roleLabel,
  vlanLabel,
  type NetworkPlan,
} from '../networkGenerator.ts';
import { roleIp, addressRange, allNodes } from '../networkRenderer.ts';
import {
  byServer,
  groupTitle,
  nicsByServer,
  portGroups,
  bridgeTable,
  guestVlanRows,
  netPorts,
  trafficName,
  trafficPorts,
  interfacesRead,
} from '../perServer.ts';
import { notesOf } from '../planNotes.ts';
import { qdeviceGuide } from '../qdeviceGuide.ts';
import { rackPlan, rackRoom, rackRows, usedUnits } from '../rackPlan.ts';
import { SAID_BY_READ, type Finding } from '../rulesEngine.ts';
import { windowsLicensing } from '../../model/windowsLicensing.ts';
import { fromVmware, likelyHours, migrationTb, migrates, SOURCE_NAME } from '../migration.ts';
import { ORG_TOPICS, reference, securityConcept } from '../securityConcept.ts';
import { confirmedFacts } from '../summaryFacts.ts';
import { nobodyHears, plannedOnly, state, stateNotes } from './state.ts';
import { notThere } from '../notThere.ts';
import { deviceLabel } from '../deviceList.ts';
import { dataPools } from '../poolRepair.ts';
import { switchKey } from '../../model/switches.ts';
import { guestsOnBridge, onServers } from '../onServers.ts';
import { planOfBuilt } from '../asBuilt.ts';
import { answerOf, openQuestions, withSeenAnswers, type QuestionId } from '../confirm.ts';
import { liveCluster } from '../liveCluster.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { CLUSTER_FW_PATH } from '../firewall.ts';
import { itemsAlone } from '../switchItems.ts';
import { bridgesOnOne, switchCount, ownAlone } from '../switchFailure.ts';
import { letterOf, networkSwitches, onlyForMaintenance, switchId, switchIndex } from '../../model/switches.ts'; // prettier-ignore
import { cableName, portRows, portsInUse, switchFaces, switchSvg } from '../switchFaces.ts';
import { plugName } from '../plugs.ts';
import { portVlans, vlanPicture } from '../portVlans.ts';
import { budget, money } from '../budget.ts';
import { exportTopologySvg } from '../topologySvg.ts';
import { checkCommand } from '../verifyServers.ts';
import {
  noRemote,
  code,
  heading,
  list,
  note,
  readOn,
  someHa,
  table,
  text,
  type Context,
} from './context.ts';
import { footerOf, lookOf, type Brand } from './brand.ts';
import * as emergency from './emergency.ts';
import { serviceTable } from './services.ts';
import { logLines } from '../changeLog.ts';
import { inventory } from './inventory.ts';
import { overviewSvg } from './overviewPicture.ts';
import { rich, type Block, type Chapter, type Report, type Rich } from './model.ts';
import { backupLabel } from '../../model/labels.ts';

/**
 * Writes the documents of the Documentation page in three levels: the overview for a
 * customer, the technical design for an IT team and the complete plan for whoever builds it.
 * Pure. Only the complete plan holds commands, and prices appear only in the chapter `costs`.
 */

const OVERVIEW: ReportChapter[] = [
  'summary',
  'diagram',
  'failures',
  'capacity',
  'guests',
  'services',
  'migration',
  'windows',
  'backup',
  'security',
  'risks',
  'parts',
  'costs',
  'handover',
];
/** Entries of the log in a document: more than a year of weekly tasks. */
const LOG_ROWS = 200;
/** For whoever decides: what, what it brings, what it costs, what comes next. */
const PAGE: ReportChapter[] = ['pageWhat', 'pageBrings', 'pageMove', 'pageCost', 'pageNext'];
const FULL_ONLY: ReportChapter[] = ['qdevice', 'setup', 'operate', 'files'];
const EMERGENCY: ReportChapter[] = [
  'emFirst',
  'emContacts',
  'emServices',
  'emAddresses',
  'emCases',
  'emOff',
  'emOn',
];

/** Chapters a level can have, in document order. */
export const chaptersOf = (level: ReportLevel): ReportChapter[] =>
  level === 'emergency'
    ? EMERGENCY
    : level === 'page'
      ? PAGE
      : REPORT_CHAPTERS.filter((c) =>
          EMERGENCY.includes(c) || PAGE.includes(c)
            ? false
            : level === 'overview'
              ? OVERVIEW.includes(c)
              : level === 'full' || !FULL_ONLY.includes(c),
        );

/**
 * Whether a chapter is in the document: as chosen, else on, except the customer's prices and
 * the security concept and the handover record, which not every plan needs.
 */
export const chapterOn = (report: ReportConfig, id: ReportChapter, running = false): boolean =>
  chaptersOf(report.level).includes(id) &&
  (report.chapters[report.level]?.[id] ??
    !(
      id === 'security' ||
      id === 'handover' ||
      // It names people.
      id === 'taskLog' ||
      (id === 'costs' && report.level === 'overview') ||
      // Nobody buys or sets up again what runs already.
      (running && (id === 'parts' || id === 'setup' || id === 'files'))
    ));

/** Names of the chapters and levels: a cluster that runs has no plan, but an installation. */
export const chapterTitle = (id: ReportChapter, running: boolean, locale: Locale): string => {
  const t = MESSAGES[locale].engine.report;
  const own: Partial<Record<ReportChapter, string>> = t.running.chapters;
  return (running ? own[id] : undefined) ?? t.chapters[id];
};
export const levelTitle = (level: ReportLevel, running: boolean, locale: Locale): string => {
  const t = MESSAGES[locale].engine.report;
  const own: Partial<Record<ReportLevel, string>> = t.running.levels;
  return (running ? own[level] : undefined) ?? t.levels[level];
};

export interface ReportResult {
  report: Report;
  /** Chapters of this level that have something to say about this plan. */
  available: ReportChapter[];
}

/** What the writers of the chapters know of a project; `project` as the documents describe it. */
export function contextOf(project: ExportProject, locale: Locale, now = Date.now()): Context {
  const config = withSeenAnswers(
    project.config,
    project.servers ?? {},
    project.restoreTests,
    project.taskLog,
  );
  const { level } = config.report;
  const plan = planNetwork(config, undefined, locale);
  let steps: DeploymentPlan | undefined;
  const running = config.meta.running === true;
  const reads = currentReads(project.servers ?? {});
  return {
    project,
    now,
    config,
    plan,
    evaluation: checkOf(project, locale),
    locale,
    level,
    on: (id) => chapterOn(config.report, id, running),
    running,
    imported: running && !config.meta.built,
    open: new Set(openQuestions(config)),
    live: liveCluster(reads, config.cluster.nodeCount),
    deployment: () =>
      (steps ??= buildDeploymentPlan(
        planOfBuilt(config),
        plan,
        locale,
        project.servers,
        false,
        project.whose,
      )),
  };
}

export function buildReport(
  project: ExportProject,
  {
    locale = 'en',
    now = new Date(),
    brand = null,
  }: { locale?: Locale; now?: Date; brand?: Brand | null } = {},
): ReportResult {
  const ctx = contextOf(project, locale, now.getTime());
  const onThem = asOnServers(ctx);
  const { config, plan, level, running } = ctx;
  const { customer, company, intro } = config.report;
  const reads = currentReads(project.servers ?? {});
  const M = MESSAGES[locale];
  const t = M.engine.report;
  const available: ReportChapter[] = [];
  const real = state(ctx, now.getTime());
  /** A sheet hangs on the wall for months: the day of the read belongs to it. */
  const lastRead = Math.max(0, ...Object.values(reads).map((f) => Date.parse(f.collectedAt) || 0));
  const chapters: Chapter[] = real.length > 0 ? [{ id: 'state', title: lastRead > 0 ? t.state.asRead(new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(lastRead)) : t.state.title, blocks: real }] : []; // prettier-ignore
  for (const id of chaptersOf(level)) {
    // Not a chapter of its own: it puts the files' contents into the steps.
    if (id === 'files') {
      available.push(id);
      continue;
    }
    const blocks = WRITERS[id](ctx);
    if (blocks.length === 0) continue;
    available.push(id);
    if (ctx.on(id)) chapters.push({ id, title: chapterTitle(id, running, locale), blocks });
  }
  // Whoever decides reads first what it is, then what is wrong with it.
  if (level === 'page' && chapters[0]?.id === 'state' && chapters.length > 1)
    chapters.splice(1, 0, chapters.shift()!);
  const footer = M.app.footer;
  const approval = validApproval(project);
  const on = (at: Date) =>
    new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'long' }).format(at);
  const approved = approval && ([approvedBy(approval), on(new Date(approval.at))] as const);
  return {
    available,
    report: {
      locale,
      level,
      title: config.meta.name,
      subtitle: levelTitle(level, running, locale),
      company: company.trim(),
      facts: (
        [
          [t.customer, customer.trim()],
          [t.company, company.trim()],
          [t.date, on(now)],
          // Whoever files it has to see that nobody has checked it.
          [t.approved.label, approved ? `${approved.join(', ')}${project.change && level === 'page' ? ` ${t.approved.without(project.change.name)}` : ''}` : level === 'emergency' || config.meta.running ? '' : t.approved.not], // prettier-ignore
          // Whoever takes it down from the wall must not look for a cluster.
          [t.approved.unbuilt, !config.meta.running ? t.approved.unbuiltText : ''], // prettier-ignore
          // As old as its oldest part.
          [t.running.readAt, serversRun(config, reads) ? readOn(config, reads, locale) : ''],
        ] as [string, string][]
      ).filter(([, v]) => v),
      // The sheet stays short.
      intro: (level === 'emergency' ? '' : intro)
        .split(/\n+/)
        .map((p) => p.trim())
        .filter(Boolean),
      chapters,
      // Plain words for the overview, every cable for those who work with it.
      diagram:
        level === 'overview' || level === 'page'
          ? overviewSvg(config, plan, locale, {
              reach: reachOf(ctx),
              switchCovered: !['outage', 'partly'].includes(
                switchVerdict(onThem.config, onThem.plan),
              ),
              onOne: guestsOnOne(config, (project.guests ?? []).filter((g) => !g.draft)).length, // prettier-ignore
            })
          : exportTopologySvg(config, plan, locale, project.servers),
      diagramFile: level === 'overview' || level === 'page' ? 'overview.svg' : 'topology.svg',
      ...lookOf(brand, level),
      ...(!config.meta.running && { onPages: t.approved.unbuilt }),
      footer: footerOf(
        {
          madeBy: t.createdWith(APP_NAME),
          org: APP_ORG,
          orgUrl: APP_ORG_URL,
          // Whoever approved it stands for the plan. The app's own sentence is about commands and
          // speaks to whoever runs them, so it stays in the plan that has them.
          disclaimer: [
            approved && t.approved.by(...approved),
            level === 'full'
              ? footer.disclaimer
              : !approved && (running ? t.running.disclaimer : t.disclaimer),
          ]
            .filter(Boolean)
            .join(' '),
        },
        brand,
      ),
    },
  };
}

const WRITERS: Record<Exclude<ReportChapter, 'files'>, (c: Context) => Block[]> = {
  summary,
  diagram: ({ config, locale, open, level }) => {
    const M = MESSAGES[locale];
    const assumed = (['switches', 'backupPlace'] as const).filter((id) => open.has(id));
    return [
      {
        kind: 'diagram',
        alt: `${config.meta.name}: ${level === 'overview' ? M.engine.report.picture.title : M.output.summary.topology}`,
      },
      // The picture of the overview says it at the boxes.
      ...(assumed.length && level !== 'overview'
        ? [
            note(
              M.engine.report.running.diagram(
                assumed.map((id) => M.engine.confirm.questions[id].label).join(', '),
              ),
            ),
          ]
        : []),
    ];
  },
  failures,
  capacity,
  backup,
  security,
  migration,
  windows,
  guests,
  handover,
  facts: (c) => {
    const { config, plan, locale, project, live, running } = c;
    const L = MESSAGES[locale].engine.summary.labels;
    const away = running ? [...notThere(config, plan, project.servers ?? {}).storages].map((id) => L.extra(id)) : []; // prettier-ignore
    const missing = absentPorts(c);
    const less = allNodes(config).some((n) => namedNics(config, n.index).some((x) => missing(n.index, x.name))); // prettier-ignore
    /** The sum is of those that run; the list of all guests counts more. */
    const off = config.cluster.compute.loadFrom === 'guests' ? (live?.guests ?? []).filter((g) => !g.running).map((g) => g.name || String(g.id)) : []; // prettier-ignore
    /** Those that are only planned, or still to move here, are in it as well (round 32). */
    const coming = config.cluster.compute.loadFrom === 'guests' && live ? guestLoad(project.guests ?? [], live, project.moves ?? []).planned : 0; // prettier-ignore
    const aside = [off.length > 0 && MESSAGES[locale].engine.report.state.without(off.join(', ')), coming > 0 && MESSAGES[locale].engine.report.state.withComing(coming)].filter(Boolean).join('; '); // prettier-ignore
    /** A table is often read on its own: what no server has says so there as well. */
    const marked = ([k, v]: [string, string]): [string, string] =>
      away.includes(k) ? [k, absent(v, locale, true)] : k === L.nicsPerNode && less ? [k, `${v} (${MESSAGES[locale].engine.report.state.fewerRead})`] : k === MESSAGES[locale].engine.report.running.load && aside ? [k, `${v} (${aside})`] : [k, v]; // prettier-ignore
    const vms = live?.guests.length || (project.guests ?? []).filter((g) => !g.draft).length || config.migration.vms; // prettier-ignore
    // Prices have a chapter of their own, so that one switch decides about them.
    return confirmedFacts(
      asRead(config, project.servers),
      plan,
      locale,
      false,
      project.servers,
    ).flatMap((g, i) => [
      heading(2, g.title),
      table(undefined, [
        ...g.facts.map(marked),
        ...(i === 0 && vms > 0 ? [[MESSAGES[locale].guests.title, String(vms)] as [string, string]] : []), // prettier-ignore
      ]),
    ]);
  },

  inventory,
  network,
  addresses,
  switchPorts,
  review,
  risks,
  parts,
  racks,
  costs,
  qdevice,
  setup,
  operate: (c) => {
    const { operate } = MESSAGES[c.locale].output.view.stages;
    // A single own task is a note to its users, not how the cluster is run.
    const steps = stepBlocks(
      c,
      c.deployment().operate.filter((s) => s.every || !s.own),
    );
    return steps.length ? [text(operate.intro), ...steps] : [];
  },
  history: ({ project, locale }) => {
    const { history = [] } = project;
    // What StrataProx itself put into a job was no change of its own, but it was one on the cluster.
    const joined = new Map<string, string[]>();
    /** When, and not at noon: it stood above changes that came after it (round 31). */
    const last = new Map<string, string>();
    for (const [id, at] of Object.entries(project.config.backup.joined ?? {})) {
      const g = project.guests?.find((x) => x.id === Number(id));
      const day = at.slice(0, 10);
      joined.set(day, [...(joined.get(day) ?? []), g?.name ? `${g.name} (${id})` : id]);
      if (at > (last.get(day) ?? '')) last.set(day, at);
    }
    // A server was taken out for work: what was done to it belongs to what changed (round 30).
    const works = (project.taskLog ?? []).filter((e) => e.task === 'maintenance');
    if (history.length === 0 && joined.size === 0 && works.length === 0) return [];
    const t = MESSAGES[locale].engine.report.history;
    const date = new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' });
    // Two on one day: the order is only to be seen with the time (round 32).
    const withTime = new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium', timeStyle: 'short' }); // prettier-ignore
    return [
      text(t.intro),
      table(
        t.head,
        [
          ...history.map((h) => ({ at: h.finishedAt, h })),
          ...[...joined].map(([day, names]) => ({
            at: last.get(day)!.length > 10 ? last.get(day)! : `${day}T12:00:00.000Z`,
            h: null,
            title: t.joined,
            names,
          })),
          // Without who did it: this chapter names nobody.
          ...works.map((e) => ({ at: `${e.day}T12:00:00.000Z`, h: null, title: e.title, names: [e.note.trim()].filter(Boolean) })), // prettier-ignore
        ]
          .sort((a, b) => b.at.localeCompare(a.at))
          .map((x) => {
            if (x.h === null) return [date.format(new Date(x.at)), [{ text: x.title, bold: true }], x.names.join(', ') || '–']; // prettier-ignore
            const { h } = x;
            return [
              withTime.format(new Date(h.finishedAt)),
              [{ text: h.then ? t.half(h.name) : h.name, bold: true }],
              [...logLines(h, locale, project), h.note.trim()].filter(Boolean).join('. '),
            ];
          }),
      ),
    ];
  },
  taskLog: ({ project, locale }) => {
    const { taskLog = [] } = project;
    if (taskLog.length === 0) return [];
    const M = MESSAGES[locale];
    const t = M.engine.report.taskLog;
    const date = new Intl.DateTimeFormat(TEXT_DATES[locale], {
      dateStyle: 'medium',
      timeZone: 'UTC',
    });
    const sorted = taskLog
      .map((e, i) => ({ e, i, says: entryTexts(e, locale) }))
      .sort((a, b) => b.e.day.localeCompare(a.e.day) || b.i - a.i);
    return [
      text(t.intro),
      table(
        t.head,
        sorted
          .slice(0, LOG_ROWS)
          .map(({ e, says }) => [
            date.format(new Date(`${e.day}T00:00:00Z`)),
            says.title,
            says.who,
            [M.output.operation.task.results[e.result], says.note].filter(Boolean).join(': '),
          ]),
      ),
      ...(sorted.length > LOG_ROWS ? [text(t.more(sorted.length - LOG_ROWS))] : []),
    ];
  },
  // Whom to call is on the emergency sheet: this document can go to anybody.
  services: (c) => serviceTable(c, false),
  emFirst: emergency.first,
  emContacts: emergency.contacts,
  emServices: emergency.services,
  emAddresses: emergency.addresses,
  // Whoever stands before a broken server needs how it is, not how it was meant to be.
  emCases: (c) =>
    emergency.cases(
      { ...c, ...asOnServers(c) },
      new Map(failureRows(c).map(([what, , text]) => [what, text])),
    ),
  emOff: (c) => emergency.off({ ...c, ...asOnServers(c) }),
  emOn: (c) => emergency.on({ ...c, ...asOnServers(c) }),
  pageWhat: summary,
  pageBrings,
  pageMove,
  pageCost,
  pageNext,
};

// ------------------------------------------------------------------- overview

/** Backups are worth what a restore has shown; without one the document does not promise it. */
function restoreText({ config, project, locale, running }: Context): string {
  const t = MESSAGES[locale].engine.report.summary.restore;
  const last = lastRestore(project);
  if (last) {
    const date = new Intl.DateTimeFormat(TEXT_DATES[locale], {
      dateStyle: 'medium',
      timeZone: 'UTC',
    });
    return t.tested(date.format(new Date(`${last.day}T00:00:00Z`)), last.note);
  }
  // Said by hand at the handover: the same as in the record.
  const byHand = resultOf(project, RESTORE_TEST, locale);
  if (running && byHand?.result === 'passed') return t.testedByHand(byHand.note.trim());
  return running ? t.untested : t.planned[config.operations.restoreTestEvery];
}

/** Those of a running cluster that no backup brings back, by name. */
function unsavedGuests({ config, project, running, now }: Context): string[] {
  const servers = project.servers ?? {};
  const cover = running ? guestCover(config, servers, now, project) : null;
  if (!cover?.some((x) => x.worth !== 'unknown')) return [];
  return cover.filter(wouldBeLost).map((x) => x.guest.name || String(x.guest.id));
}

/** Of a cluster that runs only what a read shows; before that it is a plan. */
function backupText({
  config,
  plan,
  project,
  locale,
  running,
  now,
}: Pick<Context, 'config' | 'plan' | 'project' | 'locale' | 'running' | 'now'>): string {
  const t = MESSAGES[locale].engine.report.summary.backups;
  if (!running) return t.planned;
  if (!asOnServers({ config, plan, project, running }).plan.derived.hasBackup) return t.notYet;
  const cover = guestCover(config, project.servers ?? {}, now, project);
  if (!cover?.some((x) => x.worth !== 'unknown')) return t.unknown;
  return t.read(cover.filter((x) => !needsBackup(x)).length, cover.length);
}

/** Beside a main storage in each server: what all of them reach. */
const shared = (config: ProjectConfig, locale: Locale): string[] => {
  const ids = planStorages(config).filter((p) => !p.main && holdsDisks(p) && afterLoss(config, p) === 'reached').map((p) => p.id); // prettier-ignore
  return ids.length > 0 ? [MESSAGES[locale].engine.report.summary.reached(ids.join(', '))] : [];
};

/** Guests on the disks of one server, while the others are kept on several: never left unsaid. */
function elsewhere({ config, locale, project }: Context): string[] {
  const { primary } = config.storage;
  if (config.cluster.deployment !== 'cluster') return [];
  // Said of the main storage already, where it is like that.
  if (primary === 'local' || disksStay(config)) return shared(config, locale);
  const on = guestsOnOne(
    config,
    (project.guests ?? []).filter((g) => !g.draft),
  );
  if (on.length === 0) return [];
  const t = MESSAGES[locale].engine.report.summary;
  return [t.onOne(on.map((x) => `${x.name} (${x.on.join(', ')})`).join(', '))];
}

function summary(c: Context): Block[] {
  const { config, plan, locale } = c;
  const t = MESSAGES[locale].engine.report.summary;
  const r = MESSAGES[locale].engine.report.running;
  const some = someHa(c);
  const d = plan.derived;
  const { storage, cluster } = config;
  const away = c.running ? serverStates({ ...c.project, config, servers: c.project.servers ?? {} }).flatMap((s) => (['off', 'out', 'dead'].includes(s.is) ? [allNodes(config)[s.node - 1]!.hostname] : [])) : []; // prettier-ignore
  const lines = d.isCluster
    ? [t.cluster(d.nodeCount), t.platform(config.meta.pveVersion)]
    : [t.single, t.platformSingle(config.meta.pveVersion)];
  if (isTwoSites(config)) lines.push(t.rooms(siteName(config, 0), siteName(config, 1)));
  // Only promised when the failure simulation agrees.
  if (d.isCluster && storage.primary !== 'local' && serverVerdict(config, plan) !== 'outage')
    lines.push(some ? r.haSome(some.on, some.all) : cluster.haRequired ? t.ha : t.noHa);
  lines.push(
    storage.primary === 'ceph'
      ? t.storage.ceph(cephCapacity(config).size)
      : storage.primary === 'zfs-replication'
        ? d.isCluster
          ? {
              yes: t.storage.zfsCluster,
              no: t.storage.localCluster,
              unknown: t.storage.zfsUnknown,
            }[zfsReplication(config)]
          : t.storage.zfsSingle
        : storage.primary === 'local'
          ? d.isCluster
            ? t.storage.localCluster
            : t.storage.zfsSingle
          : isMetro(storage)
            ? t.storage.metro
            : storage.primary === 'shared-block'
              ? t.storage.san
              : t.storage.nas,
    // Three copies is the plan; with a server away it is one less until it is back.
    ...(storage.primary === 'ceph' && away.length > 0 ? [t.cephLess(away.join(', '))] : []),
    // “Not so for these” is about the copies, and stands right behind them.
    ...elsewhere(c),
    ...apartNets(c),
    ...(d.hasBackup
      ? [backupText(c), ...(asOnServers(c).plan.derived.hasBackup ? [restoreText(c)] : [])]
      : [c.imported ? r.noBackup : t.noBackup]),
  );
  return [list(lines)];
}

/** The networks of the VMs that a firewall keeps from each other, by name. */
function apartNets({ config, plan, locale }: Context): string[] {
  const nets = keptApart(config, plan).map((n) => networkLabel(n, locale));
  return nets.length > 1 ? [MESSAGES[locale].engine.report.summary.apart(nets.join(', '))] : [];
}

const worst = (verdicts: Verdict[]): Verdict =>
  (['outage', 'partly', 'degraded'] as const).find((v) => verdicts.includes(v)) ?? 'ok';
const verdictOf = (config: ProjectConfig, plan: NetworkPlan, s: FailureScenario): Verdict =>
  simulateFailure(config, plan, s).verdict;
const serverVerdict = (config: ProjectConfig, plan: NetworkPlan): Verdict =>
  verdictOf(config, plan, { kind: 'server', node: worstServer(config) });

/** Why the others cannot take over, in the words of the failure simulation. */
const serverReasons = (config: ProjectConfig, plan: NetworkPlan, locale: Locale): string => {
  const { failedOne, inWords } = MESSAGES[locale].engine.report.failures;
  const host = allNodes(config)[worstServer(config) - 1]!.hostname;
  const text = simulateFailure(config, plan, { kind: 'server', node: worstServer(config) }, locale)
    .effects.flatMap((e) => (e.severity === 'critical' ? [e.text] : []))
    .join(' ')
    // It holds for whichever fails; a name would be read as the one that has.
    .replaceAll(new RegExp(`(?<![\\w-])${host}(?![\\w-])`, 'g'), failedOne);
  return inWords(text);
};

/** What the worst failure of a switch does. */
const switchVerdict = (config: ProjectConfig, plan: NetworkPlan): Verdict =>
  worst(networkSwitches(config).map((index) => verdictOf(config, plan, { kind: 'switch', index })));

/** What each switch takes along though the virtual machines run on, in the words of the simulation. */
export const switchTakes = (config: ProjectConfig, plan: NetworkPlan, locale: Locale): string[] =>
  networkSwitches(config).flatMap((index) => {
    const { effects } = simulateFailure(config, plan, { kind: 'switch', index }, locale);
    const texts = [...new Set(effects.filter((e) => e.cuts || e.lacks).map((e) => e.text))];
    return texts.length > 0 ? [MESSAGES[locale].engine.report.failures.switchIf(deviceLabel(config, switchKey(index), locale), texts.join(' '))] : []; // prettier-ignore
  });

/** Why two switches are not enough here, in the words of the failure simulation. */
const switchReasons = (config: ProjectConfig, plan: NetworkPlan, locale: Locale): string =>
  networkSwitches(config)
    .flatMap((index) => {
      const s = simulateFailure(config, plan, { kind: 'switch', index }, locale);
      const management = plan.assignments.find((a) => a.role === 'management')?.link;
      // Also the one that stops no VM can be the one nobody administers the servers without.
      const cut = management !== undefined && s.links[management] === 'down';
      const texts = [...new Set(s.effects.filter((e) => e.severity === 'critical' || (cut && e.severity === 'warning') || e.cuts || e.lacks).map((e) => e.text))]; // prettier-ignore
      return texts.length > 0 ? [MESSAGES[locale].engine.report.failures.switchIf(deviceLabel(config, switchKey(index), locale), texts.join(' '))] : []; // prettier-ignore
    })
    .join(' ');

/** What fails and what then happens, in two columns: the page has room for no more. */
function pageBrings(c: Context): Block[] {
  const { brings } = MESSAGES[c.locale].engine.report.page;
  const rows = failureRows(c);
  // Two columns have no room for it, but whoever decides has to know it.
  const { replicaLoss } = MESSAGES[c.locale].engine.report.failures;
  const alone = switchCount(c.config) > 1 ? aloneItems(c) : [];
  // By name: else somebody reads that all of it was accepted, where it is one pool (round 27).
  const accepted = c.evaluation.findings.filter((f) => f.status === 'accepted').map((f) => `${f.title}${itemNames(f)}`); // prettier-ignore
  return [
    text(brings),
    table(
      MESSAGES[c.locale].engine.report.failures.head.slice(0, 2),
      rows.map(([what, effect]) => [[{ text: what, bold: true }], what === MESSAGES[c.locale].engine.report.failures.switch && asOneOpen(c.config) ? [...rich(effect), { text: `, ${MESSAGES[c.locale].engine.report.failures.ifAsOne}` }] : effect]), // prettier-ignore
    ),
    ...plannedOnly(c),
    ...(rows.some(([, , happens]) => happens.includes(replicaLoss)) ? [text(replicaLoss)] : []),
    ...(alone.length > 0 ? [text(MESSAGES[c.locale].engine.report.failures.switchOwn(alone.join(', ')))] : []), // prettier-ignore
    ...(accepted.length > 0 ? [text(MESSAGES[c.locale].engine.report.page.accepted(accepted.join(', ')))] : []), // prettier-ignore
  ];
}

/** The prices somebody entered on the order list, and what is still missing in the sum. */
function pageCost({ config, plan, locale, running, project }: Context): Block[] {
  const M = MESSAGES[locale];
  const t = M.engine.report.page;
  // While a change is open, what was entered is for that one.
  const { change, target } = project;
  const ofChange = running && change && target ? orderOfChange(change, { config: target, servers: project.servers, guests: project.guests ?? [] }, locale) : []; // prettier-ignore
  const b = ofChange.length > 0 ? budget(target!, ofChange, true) : budget(config, withoutOnTheWay(billOfMaterials(config, plan, locale, { prices: false }), project)); // prettier-ignore
  const sum = (n: number) => money(n, b.currency, locale);
  // On a cluster that runs as well, as long as VMs are still on their way here (round 32).
  const old =
    migrates(config) || (project.moves ?? []).length > 0 ? (config.migration.oldPerYear ?? 0) : 0;
  const rows: Rich[][] = [
    ...b.once.map((g) => [rich(t.groups[g.group]), rich(sum(g.sum))]),
    ...(b.once.length
      ? [
          [
            [{ text: b.missing.length ? t.soFar : t.once, bold: true }],
            [{ text: sum(b.onceTotal), bold: true }],
          ],
        ]
      : []),
    ...(b.perYear > 0 ? [[rich(t.perYear), rich(sum(b.perYear))]] : []),
    ...(b.listEuro > 0 ? [[rich(t.perYearList), rich(money(b.listEuro, 'EUR', locale))]] : []),
    ...(old ? [[rich(t.today(SOURCE_NAME[config.migration.source])), rich(sum(old))]] : []),
  ];
  const open =
    running && ofChange.length === 0
      ? ''
      : b.once.length === 0
        ? t.noPrices
        : b.missing.length
          ? t.missing(b.missing.length, b.lines)
          : '';
  if (!rows.length && !open) return [];
  return [
    ...(ofChange.length > 0 ? [text(t.ofChange(change!.name))] : []),
    ...(rows.length ? [table(undefined, rows)] : []),
    ...(open ? [text(open)] : []),
    // Whoever decides by this sum has to know whether the tax comes on top.
    ...(b.once.length > 0 ? [text([t.vat[(ofChange.length > 0 ? target! : config).order?.vat ?? 'open'], b.netList && t.netList, b.whole && !running && t.whole, b.double && !running && t.double].filter(Boolean).join(' '))] : []), // prettier-ignore
    ...(running
      ? []
      : [
          text(
            t.notIncluded(
              b.missing.some((l) => l.id.startsWith('windows-')),
              config.backup.offsiteCopy &&
                usesPbs(config) &&
                config.backup.pbsSubscription !== 'none',
              rackOpen(config) && !config.racks,
              powerPlan(config) === null,
              // Somebody has entered it on the list: then it is in the sum.
              !(config.order?.own ?? []).some((o) => /install|einbau|montage/i.test(`${o.item} ${o.reason}`)), // prettier-ignore
            ),
          ),
        ]),
  ];
}

/** The move in three lines, for whoever decides: how long, what stands still, what can go wrong. */
function pageMove({ config, project, locale, running }: Context): Block[] {
  const t = MESSAGES[locale].engine.report.page.moving;
  const moves = project.moves ?? [];
  const p = moveProgress(moves);
  // While it is under way, whoever decides asks how far it is and whether something stands still.
  if (running && moves.length > 0 && p.confirmed < p.all)
    return [list([t.so(p.over, p.all), ...(p.halfway.length > 0 ? [t.stands(p.halfway.join(', '))] : []), ...(p.back > 0 ? [t.back1(p.back)] : []), t.back])]; // prettier-ignore
  if (running || !migrates(config)) return [];
  const hours = likelyHours(config);
  const line = config.migration.link.replace('G', ' GbE');
  return [list([hours ? t.time(...hours, line) : t.timeOpen, t.down, t.back, t.risk])];
}

/** What has to be decided or done before it stands there. */
function pageNext(c: Context): Block[] {
  const { config, project, plan, locale, running, evaluation } = c;
  const M = MESSAGES[locale];
  const t = M.engine.report.page;
  if (running) {
    const n = evaluation.counts.critical + evaluation.counts.warning;
    const licences = billOfMaterials(config, plan, locale, { prices: false }).filter((l) => /^windows-/.test(l.id) && !l.there && !l.open && !l.ask).map((l) => `${l.count} × ${l.item}`); // prettier-ignore
    // The order list says “not yet” for the same reasons: this line must not say “buy” (round 31).
    const wait = evaluation.counts.critical > 0;
    const cheaper = evaluation.findings.some((f) => f.ruleId === 'windows.edition' && f.status === 'open'); // prettier-ignore
    // Whoever decides reads only this page: that all backups lie in one place, and what nobody tried
    // (round 32).
    const oneplace = evaluation.findings.some((f) => f.ruleId === 'backup.no-offsite' && f.status === 'open'); // prettier-ignore
    const tests = c.deployment().verify.filter(isTest);
    const untried = tests.filter((x) => !isDone(project.checklistState, x.key) && resultOf(project, x.key, locale)?.result !== 'passed').length; // prettier-ignore
    const open = [...(oneplace ? [t.onePlace] : []), ...(untried > 0 ? [t.untried(untried, tests.length)] : []), ...(n > 0 ? [t.findings(n)] : []), ...(licences.length > 0 ? [`${(wait ? t.licencesLater : t.licences)(licences.join(', '))}${cheaper ? ` ${t.licencesCheaper}` : ''}`] : [])]; // prettier-ignore
    return open.length > 0 ? [list(open)] : [];
  }
  const wanted = toOrder(billOfMaterials(config, plan, locale, { prices: false }));
  // Counted as the order list counts them itself.
  const open = wanted.filter((l) => l.open || l.ask).length + orderGaps(config, locale).length;
  const ordered = orderState(wanted, config.order ?? {}, project.checklistState ?? {}).ordered;
  const { critical, warning } = evaluation.counts;
  const { vms, source } = config.migration;
  const date = config.order?.delivery?.date;
  return [
    list([
      ...(critical + warning ? [t.findings(critical + warning)] : []),
      ...(open ? [t.open(open)] : []),
      ...(ordered
        ? []
        : [
            date
              ? t.orderBy(
                  new Intl.DateTimeFormat(TEXT_DATES[locale], {
                    dateStyle: 'long',
                    timeZone: 'UTC',
                  }).format(new Date(date)),
                )
              : t.order,
          ]),
      t.build,
      ...(migrates(config) ? [t.move(vms, SOURCE_NAME[source])] : []),
      t.handOver,
    ]),
  ];
}

/** What somebody has plugged in that is on one switch only. */
const aloneItems = ({ config, locale }: Context): string[] => [
  ...new Set(itemsAlone(config, locale).flatMap((o) => (o.name && ownAlone(config, o.item) ? o.name : []))), // prettier-ignore
];

/** Without the bridges that are on no server: nothing can fail there. */
function asOnServers({
  config,
  plan,
  project,
  running,
}: Pick<Context, 'config' | 'plan' | 'project' | 'running'>): Pick<Context, 'config' | 'plan'> {
  return running ? onServers(config, plan, project.servers ?? {}) : { config, plan };
}

/** The guests with a network card on this bridge, as read, else as planned. */
const guestsOn = ({ project }: Context, bridge: string): string[] =>
  guestsOnBridge(project.servers ?? {}, project.guests ?? [], bridge);

/** The failure simulation in plain words; its verdicts decide, so both always agree. */
function failureRows(c: Context): [what: string, effect: string, happens: string][] {
  const { locale, imported, open } = c;
  const { config, plan } = asOnServers(c);
  const t = MESSAGES[locale].engine.report.failures;
  const r = MESSAGES[locale].engine.report.running;
  const lost = unsavedGuests(c);
  const some = someHa(c);
  const d = plan.derived;
  const { storage, cluster } = config;
  const ha = cluster.haRequired;
  const rows: [string, string, string][] = [];
  const add = (what: string, effect: keyof typeof t.effect, ...happens: (string | false)[]) =>
    rows.push([what, t.effect[effect], happens.filter(Boolean).join(' ')]);

  const copied = storage.primary === 'zfs-replication' ? zfsReplication(config) : null;
  const replica = copied === 'yes' && d.isCluster && t.replicaLoss;
  const localIds = planStorages(config)
    .filter((p) => isLocal(p) && holdsDisks(p) && !p.main)
    .map((p) => p.id);
  // Without HA the simulation says it already.
  const local = ha && localIds.length > 0 && t.localDisks(localIds.join(', '));
  const unknown = !computeSizing(config).ramKnown && t.roomUnknown;
  const server = serverVerdict(config, plan);
  if (!d.isCluster) add(t.theServer, 'stop', t.serverSingle);
  else if (disksStay(config)) add(t.server, 'its', t.serverLocal, ...shared(config, locale));
  else if (copied === 'unknown') add(t.server, 'its', t.serverUnknown);
  else if (server === 'outage')
    add(t.server, 'stop', t.serverStop, serverReasons(config, plan, locale), local);
  else if (ha)
    // Those started by hand stay off until someone does it.
    add(
      t.server,
      some ? 'some' : 'short',
      some ? r.haSome(some.on, some.all) : t.serverHa,
      unknown,
      replica,
      local,
    );
  else add(t.server, 'its', t.serverManual, replica, local);

  const zfsDisks = storage.primary === 'zfs-replication' && storage.zfs.place === 'own';
  /** Pools beside Ceph: what holds for its disks does not hold for them. */
  const pools = dataPools(Object.values(currentReads(c.project.servers ?? {})));
  const nameOf = (p: (typeof pools)[number]) => `${p.name} (${p.host})`;
  const beside = pools.map(nameOf);
  const sick = pools.filter((p) => p.well === false);
  if (hasCeph(config) && verdictOf(config, plan, { kind: 'disk', node: 1 }) !== 'outage')
    add(t.dataDisk, 'none', beside.length > 0 ? t.dataDiskCeph(beside.join(', ')) : t.dataDiskText, ...sick.map((p) => t.dataDiskSick(nameOf(p), p.spare ?? 0))); // prettier-ignore
  else if (zfsDisks) add(t.dataDisk, 'none', t.dataDiskPool);
  else if (storage.primary === 'local' && storage.local.place === 'own')
    add(t.dataDisk, 'stop', t.dataDiskLocal);
  if (open.has('bootDisk')) add(t.systemDisk, 'unknown', r.bootDiskUnknown);
  else if (storage.bootDisk === 'single')
    add(
      t.systemDisk,
      // Never milder than the server it takes along.
      d.isCluster && ha && !some && storage.primary !== 'local' && server !== 'outage'
        ? 'short'
        : 'stop',
      t.systemDiskSingle,
    );
  else add(t.systemDisk, 'none', t.systemDiskMirror);

  const count = switchCount(config);
  const sw = switchVerdict(config, plan);
  /** Planned on a bridge that no server has: whoever reads this has to know that it is open. */
  const lostBridges = c.plan.bridges.map((b) => b.name).filter((b) => !plan.bridges.some((x) => x.name === b)); // prettier-ignore
  const nowhere = lostBridges.flatMap((bridge) => {
    const names = guestsOn(c, bridge);
    return names.length > 0 ? [t.switchNowhere(bridge, names.join(', '))] : [];
  });
  /** Who is without a network then, by name. */
  const cut = bridgesOnOne(config, plan).flatMap(({ bridge }) => {
    const names = guestsOn(c, bridge);
    return names.length > 0 ? [t.switchVms(bridge, names.join(', '))] : [];
  });
  const what = count > 1 ? t.switch : t.onlySwitch;
  if (open.has('switches')) add(t.switch, 'unknown', r.switchUnknown);
  else if (sw === 'outage' || count === 1)
    add(
      what,
      'stop',
      t.switchStop,
      count > 1 && switchReasons(config, plan, locale),
      count > 1 && c.running && t.switchWorkedOut,
      ...cut,
      ...nowhere,
    );
  else {
    // What people would notice though the virtual machines run on: the same as the simulation says.
    const takes = switchTakes(config, plan, locale);
    add(
      what,
      takes.length > 0 ? 'part' : 'none',
      takes.length > 0 ? t.switchPart : t.switchNone,
      asOneOpen(config) && t.switchAsOne,
      // Each switch is named, also the one that takes nothing along: else it seems to be forgotten.
      ...(takes.length > 0 ? networkSwitches(config).map((i) => takes.find((x) => x.startsWith(`${deviceLabel(config, switchKey(i), locale)}:`)) ?? t.switchIf(deviceLabel(config, switchKey(i), locale), t.switchNothing)) : []), // prettier-ignore
      ...nowhere,
      takes.length > 0 && c.running && t.switchWorkedOut,
    );
  }

  // The cable between two switches, where it is the only one: nothing changes over then.
  const alone = linkedPairs(config).find((x) => x.cables === 1 && x.pair.every((i) => i < 2));
  if (alone && !switchesActAsOne(config)) {
    const { effects, verdict } = simulateFailure(config, plan, { kind: 'peer', pair: [alone.pair[0], alone.pair[1]] }, locale); // prettier-ignore
    add(t.peer, verdict === 'outage' ? 'stop' : verdict === 'partly' ? 'part' : 'none', ...effects.map((e) => e.text)); // prettier-ignore
  }

  // The virtual machines run on, but for whoever works with them everything stands still.
  const router = routerOf(config);
  /** They have an address in another network than the servers. */
  const beyond = outsideDevices(config, plan, locale).map((x) => x.label);
  if (router && isRouterDevice(router))
    add(t.wayOut[router.kind], isRouterPair(router) ? 'none' : 'stop', isRouterPair(router) ? t.wayOutPair : t.wayOutText, !isRouterPair(router) && beyond.length > 0 && t.wayOutDevices(beyond.join(', '))); // prettier-ignore
  // Nobody has said what it is; that it can fail everybody should know.
  else if (!config.network.router) add(t.wayOutOpen, 'stop', t.wayOutOpenText, beyond.length > 0 && t.wayOutDevices(beyond.join(', '))); // prettier-ignore

  if (isMetro(storage))
    add(
      t.storage,
      storage.sanMirror.witness ? 'none' : 'stop',
      storage.sanMirror.witness ? t.storageMetro : t.storageMetroManual,
    );
  else if (storage.primary === 'shared-block' || storage.primary === 'shared-file')
    add(t.storage, 'stop', t.storageStop);
  for (const p of planStorages(config))
    if (!p.main && (p.kind === 'shared-block' || p.kind === 'shared-file') && holdsDisks(p))
      add(`${t.storage} (${p.id})`, 'stop', t.storageStop);

  if (isTwoSites(config) && twoRoomsInUse(config)) {
    const room = worst(
      ([0, 1] as const).map((site) => verdictOf(config, plan, { kind: 'site', site })),
    );
    if (room === 'outage') add(t.room, 'stop', t.roomStop);
    else if (ha) add(t.room, 'short', t.roomHa, unknown, replica);
    else add(t.room, 'stop', t.roomManual, replica);
  }

  if (open.has('ups')) add(t.power, 'unknown', r.upsUnknown);
  else if (powerPlan(config) !== null) {
    const proof = powerProof(c.project);
    const kept = new Set(upsForServers(config).flatMap((r) => r.servers));
    const hard = allNodes(config).filter((n) => !kept.has(n.index));
    add(t.power, 'stop', proof === 'failed' ? t.powerFailed : c.running && !proof ? t.powerUntested : t.powerText, hard.length > 0 && t.powerHard(hard.map((n) => n.hostname).join(', '))); // prettier-ignore
  } else add(t.power, 'stop', MESSAGES[locale].engine.report.security.open.withoutUps);

  // Planned, and the storage for it is on no server yet: that is another sentence than none at all.
  if (!d.hasBackup)
    add(t.data, 'stop', c.plan.derived.hasBackup ? r.dataNotYet : imported ? r.dataLost : t.dataLost); // prettier-ignore
  else
    add(
      t.data,
      'restore',
      t.dataRestore,
      ...(lost.length > 0 ? [t.dataExcept(lost.join(', '))] : []),
      d.usesPbs &&
        !open.has('retention') &&
        retentionSpan(config.backup.retention).days > 0 &&
        t.dataReach(reach(config, locale)),
    );
  return rows;
}

function failures(c: Context): Block[] {
  const { failures: t, running: r } = MESSAGES[c.locale].engine.report;
  return [
    text(c.imported ? r.failures : t.intro),
    table(
      t.head,
      failureRows(c).map(([a, b, x]) => [[{ text: a, bold: true }], b, x]),
    ),
  ];
}

function capacity(c: Context): Block[] {
  const { config, plan, locale } = c;
  const M = MESSAGES[locale];
  const t = M.engine.report.capacity;
  const tb = (x: number) => M.common.num(formatTb(x));
  const gb = (x: number) => M.common.num(formatGb(x));
  const s = computeSizing(config);
  const rows: [string, string][] = [[t.servers, String(plan.derived.nodeCount)]];
  if (allCompute(config).some((c) => c.cores || c.ramPerNodeGb))
    rows.push([
      t.perServer,
      byServer(config, (node) => {
        const { cores, ramPerNodeGb: ram } = nodeCompute(config, node);
        return t.hardware(cores, ram ? gb(ram) : '');
      }),
    ]);
  // This chapter is often read alone: what no server has says so here as well.
  const missing = absentPorts(c);
  const less = allNodes(config).some((n) => namedNics(config, n.index).some((x) => missing(n.index, x.name))); // prettier-ignore
  rows.push([t.network, `${nicsByServer(config, locale)}${less ? ` (${M.engine.report.state.fewerRead})` : ''}`]); // prettier-ignore
  const room = t.roomText(
    s.guestRoom.ramGb === null ? '' : gb(s.guestRoom.ramGb),
    s.guestRoom.vcpus,
  );
  if (room) rows.push([t.room, s.ha ? `${room}. ${t.roomHa}` : room]);
  const stored = (typed: number | null, main: boolean): [string, number] | null => {
    const said = dataSaid(config, typed, main);
    return said && [said.counted ? M.engine.report.running.stored : t.planned, said.tb];
  };
  const own = storageCapacity(config);
  if (own) {
    rows.push([t.storage, `${tb(own.usableTb)}, ${t.storageReserve(tb(own.recommendedTb))}`]);
    const said = stored(own.plannedTb, true);
    if (said) rows.push([said[0], tb(said[1])]);
  }
  if (hasCeph(config)) {
    const cap = cephCapacity(config);
    // Beside other storages the number is not that of all of them.
    const extra = config.storage.primary === 'ceph' && planStorages(config).length === 1 ? '' : ' (Ceph)'; // prettier-ignore
    rows.push([t.storage + extra, `${tb(cap.usableTb)}, ${t.storageText(tb(cap.recommendedTb))}`]);
    const said = stored(cap.plannedTb, config.storage.primary === 'ceph');
    if (said) rows.push([said[0] + extra, tb(said[1])]);
  }
  // Whoever has to replace a disk in one looks for this.
  for (const p of planStorages(config)) {
    const { arrayDisks } = storageDetails(config, p);
    if (arrayDisks) rows.push([t.disksIn(p.id), arrayDisks]);
  }
  return [table(undefined, rows)];
}

/** Guests in a job with a single backup so far: for them nothing goes back further than that (round 28). */
function youngBackups({
  config,
  project,
  locale,
  now,
}: Pick<Context, 'config' | 'project' | 'locale' | 'now'>): string {
  const cover = guestCover(config, project.servers ?? {}, now, project) ?? [];
  const young = cover.flatMap((c) => (c.job && c.newest?.count === 1 ? [c] : []));
  if (young.length === 0) return '';
  const since = new Date(Math.min(...young.map((c) => c.newest!.newest)) * 1000);
  const day = new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(since);
  return MESSAGES[locale].engine.report.backup.young(young.map((c) => c.guest.name || String(c.guest.id)).join(', '), day); // prettier-ignore
}

/** How far back the backups go, in words. */
function reach(config: ProjectConfig, locale: Locale): string {
  const t = MESSAGES[locale].engine.report.backup;
  const { days } = retentionSpan(config.backup.retention);
  // What always holds: how far it goes beyond that depends on the date.
  if (days < 60) return t.days(days);
  return days >= 365 ? t.years(Math.floor(days / 365)) : t.months(Math.floor(days / 30.4));
}

/** The same, for the picture; '' when nothing keeps them for a known time. */
const reachOf = ({ config, plan, locale }: Context): string =>
  plan.derived.usesPbs && retentionSpan(config.backup.retention).days > 0
    ? reach(config, locale)
    : '';

function backup({
  project,
  config,
  plan,
  locale,
  running,
  imported,
  open,
  level,
  now: madeAt,
}: Context): Block[] {
  const M = MESSAGES[locale];
  const t = M.engine.report.backup;
  const { hasBackup, usesPbs } = plan.derived;
  const tested = lastRestore(project);
  const b = config.backup;
  const names = M.common.labels.backupSolution;
  const software =
    b.solution === 'pbs+veeam' && storageTargets(config).length === 0
      ? `${names.pbs}, ${names.veeam}`
      : backupLabel(config, names);
  const yes = (v: boolean) => (v ? M.engine.report.yes : M.engine.report.no);
  if (!hasBackup) return [text(imported ? M.engine.report.running.noBackupText : t.none)];
  /** The value, or that nobody confirmed it. */
  const known = (id: QuestionId, value: string) =>
    open.has(id) ? M.engine.confirm.unknown : value;
  const jobs = backupJobsOf(config);
  const when = (s: string) => (/^\d{1,2}:\d{2}$/.test(s) ? t.daily(s) : s);
  const rows: [string, string][] = [[t.software, software]];
  // Veeam or another product has its own schedule, retention and encryption, which the plan does not know.
  if (usesPbs) {
    const kept = [
      ...(b.retention.last ? [t.last(b.retention.last)] : []),
      ...(['daily', 'weekly', 'monthly', 'yearly'] as const).flatMap((l) =>
        b.retention[l] ? [t.levels[l](b.retention[l])] : [],
      ),
    ];
    if (jobs.length) rows.push([t.jobs, String(jobs.length)]);
    else rows.push([t.schedule, known('schedule', when(b.schedule))]);
    rows.push([t.keep, known('retention', kept.length ? kept.join(', ') : t.keepAll)]);
    if (!open.has('retention') && retentionSpan(b.retention).days > 0)
      rows.push([
        t.reach,
        [reach(config, locale), youngBackups({ config, project, locale, now: madeAt })]
          .filter(Boolean)
          .join('. '),
      ]);
    rows.push([t.place, known('backupPlace', t.places[b.pbsPlacement])]);
  }
  rows.push([
    t.offsite,
    known(
      'offsite',
      backupsAway(config)
        ? b.offsiteCopy
          ? t.offsitePlace[config.rooms.offsite]
          : t.onlyAway
        : yes(false),
    ),
  ]);
  // Only the backup server's are encrypted; on a storage they lie open.
  if (usesPbs) rows.push([t.encrypted, yes(b.encrypt)]);
  if (storageTargets(config).length > 0)
    rows.push([
      t.direct,
      storageTargets(config)
        .map((p) => p.id)
        .join(', '),
    ]);
  if (b.offsiteCopy && b.offsiteDiskTb)
    rows.push([t.offsiteSize, `${M.common.num(String(b.offsiteDiskTb))} TB`]);
  // As it is now, not as planned; an overview for a customer does without.
  const now = usesPbs && level !== 'overview' && project.backupServer;
  const store = now && ownDatastore(config, now);
  if (store && !store.failed && store.totalBytes > 0) {
    const tb = (bytes: number) => M.common.num(formatTb(bytes / 1e12));
    const dedup = dedupOf(store);
    const day = new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' });
    rows.push([
      t.space,
      [
        t.inUse(tb(store.usedBytes), tb(store.totalBytes), day.format(new Date(now.collectedAt))),
        dedup && t.dedup(M.common.num(dedup.toFixed(1))),
      ]
        .filter(Boolean)
        .join('; '),
    ]);
  }
  rows.push([
    t.test,
    running && answerOf(config, 'restoreTest') === 'no'
      ? M.engine.report.no
      : tested
        ? t.testedOn(new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(`${tested.day}T00:00:00Z`)), tested.name, tested.note) // prettier-ignore
        : known('restoreTest', t.every[config.operations.restoreTestEvery]),
  ]);
  const there = asOnServers({ config, plan, project, running }).plan.derived.hasBackup;
  // What the servers do stands first, then how it was planned (round 30).
  const apart = running && there ? (jobsApart(config, project.servers ?? {}, locale) ?? []) : [];
  const out: Block[] = [
    ...(there ? [] : [note(M.engine.report.summary.backups.notYet)]),
    ...(apart.length > 0 ? [note(t.apart(apart.join('. ')))] : []),
    table(undefined, rows),
  ];
  // The jobs of an imported cluster, each with its guests.
  if ((usesPbs || plan.derived.onlyStorage) && jobs.length)
    out.push(
      heading(2, t.jobs),
      table(
        t.jobsHead,
        jobs.map((j) => [
          when(j.schedule),
          jobGuests(j, project.guests ?? [], locale),
          j.storage || M.engine.backupJobs.defaultStorage,
          jobKeep(j, locale),
        ]),
      ),
    );
  return out;
}

/** What the plan does for security and what it leaves open; never a claim of compliance. */
function security(c: Context): Block[] {
  const { config, project, plan, evaluation, locale, running, imported } = c;
  const t = MESSAGES[locale].engine.report.security;
  const r = MESSAGES[locale].engine.report.running;
  const { framework } = config.report;
  const head = (h: readonly string[]) => [...h, ...(framework ? [t.reference] : [])];
  return [
    text(
      imported
        ? r.security(readOn(config, currentReads(project.servers ?? {}), locale))
        : running
          ? r.securityBuilt
          : t.intro,
    ),
    ...(framework ? [text(t.frameworkIntro[framework])] : []),
    heading(2, running ? r.securityTitle : t.planTitle),
    table(
      head(running ? r.securityHead : t.planHead),
      securityConcept(
        asRead(config, c.project.servers),
        plan,
        evaluation,
        locale,
        someHa(c) !== null,
        unsavedGuests(c),
        asOnServers(c),
        lastTest(c),
        dayOf(lastUpdates(c.project), locale),
      ).map((row) => [
        [{ text: t.topics[row.topic], bold: true }],
        row.planned.join(' ') || t.nothing,
        row.open.join(' ') || t.nothing,
        ...(running ? [row.unknown.join(', ') || t.nothing] : []),
        ...(framework ? [reference(framework, row.topic, locale)] : []),
      ]),
    ),
    ...accounts(c),
    heading(2, t.orgTitle),
    text(t.orgIntro),
    table(
      head(t.orgHead),
      ORG_TOPICS.map((id) => [
        [{ text: t.org[id].title, bold: true }],
        t.org[id].text,
        ...(framework ? [reference(framework, id, locale)] : []),
      ]),
    ),
    ...(framework === 'dsv' && config.security.syslogServer ? [note(t.dsvLogs)] : []),
    note(t.noCompliance),
  ];
}

/** Who may do what, and from where; only for those who look after it. */
function accounts({ config, locale, level }: Context): Block[] {
  const people = peopleOf(config);
  const t = MESSAGES[locale].engine.report.security.people;
  if (people.length === 0 || level === 'page' || level === 'overview') return [];
  const sources = sourcesOf(config);
  return [
    heading(2, t.title),
    table(
      t.head,
      people.map((p) => [
        p.name,
        t.roles[p.role],
        p.realm === OWN_REALM ? t.own : t.directory(p.realm),
      ]),
    ),
    ...(sources.some((s) => s.name)
      ? [text(t.from(sources.map((s) => (s.name ? `${s.name} (${s.cidr})` : s.cidr)).join(', ')))]
      : []),
  ];
}

/** Windows Server licences: how many, how they are counted and what they allow. */
function windows({ config, locale }: Context): Block[] {
  const lic = windowsLicensing(config);
  if (!lic) return [];
  const M = MESSAGES[locale];
  const t = M.engine.report.windows;
  const w = config.windows;
  return [
    text(t.intro),
    table(undefined, [
      [t.vms, w.vms],
      [t.edition, `Windows Server 2025 ${w.edition === 'datacenter' ? 'Datacenter' : 'Standard'}`],
      [t.channel, t.channels[w.channel]],
      [t.licences, lic.total === null ? t.open : M.common.num(String(lic.total))],
      [
        t.counted,
        lic.byVm
          ? t.byVm(w.vms, Math.max(8, w.vcpusPerVm))
          : lic.cores === null
            ? t.open
            : t.byCore(lic.servers, lic.cores, lic.sets),
      ],
      [t.activation, t.activations[w.channel === 'oem' ? 'oem' : w.activation]],
      [t.cals, w.cals ? `${w.cals} (${t.calTypes[w.calType]})` : t.open],
      ...(w.rdsCals ? [[t.rds, `${w.rdsCals} (${t.calTypes[w.calType]})`]] : []),
    ]),
    ...(lic.byVm
      ? [text(t.movesByVm)]
      : lic.servers > 1
        ? [text(t.moves(w.edition === 'datacenter' ? null : lic.perServer))]
        : []),
    ...(w.channel === 'oem' ? [text(t.oem)] : []),
    note(t.disclaimer),
  ];
}

/** The move from VMware or Hyper-V, for the people whose systems move. */
function migration({ project, config, locale }: Context): Block[] {
  if (!migrates(config)) return [];
  const M = MESSAGES[locale];
  const t = M.engine.report.migration;
  const tb = migrationTb(config);
  const hours = likelyHours(config);
  // Copying is the smaller part: each one is switched off, set up and tried as well (round 30).
  const each = (project.moves ?? []).filter((m) => !m.dc && !isOver(m)).flatMap((m) => [downtime(m, config)].filter((x) => x !== null)); // prettier-ignore
  const sum = (i: 0 | 1) => M.common.num(String(Math.round((each.reduce((n, x) => n + x[i], 0) / 60) * 2) / 2)); // prettier-ignore
  const evenings = each.length > 0 ? t.eveningsText(each.length, sum(0), sum(1)) : '';
  return [
    text(t.intro(SOURCE_NAME[config.migration.source])),
    table(undefined, [
      [t.vms, config.migration.vms || project.moves?.length || t.open],
      [t.data, tb === null ? t.open : M.common.num(formatTb(tb))],
      ...(hours === null
        ? []
        : [[t.time, t.timeText(...hours, config.migration.link.replace('G', ' GbE'))]]),
      ...(evenings ? [[t.evenings, evenings] as [string, string]] : []),
    ]),
    ...(fromVmware(config) && config.migration.vsan ? [note(t.vsan)] : []),
    heading(2, t.stepsTitle),
    list([...t.steps]),
    text(t.downtime),
    text(t.back),
  ];
}

/** The guests saved in the project, without drafts; a customer sees what there is, not how it is connected. */
/** The VMs of the old platform that are still to move here, by the evening they are planned for. */
function movesHere({ project, config, plan, locale }: Context): Block[] {
  const live = readGuests(config, project.servers ?? {});
  const taken = new Set([...(project.guests ?? []), ...(live?.guests ?? [])].map((g) => g.id));
  // Those that run here already are among the guests, or will be with the next read.
  const vms = stillToCome(project.moves ?? [], taken);
  const here = vms.filter(isOver).length;
  const anew = vms.filter((m) => m.dc).map((m) => m.name);
  const day = (n: number) => config.migration.days?.[n - 1] ?? '';
  if (vms.length === 0) return [];
  const M = MESSAGES[locale];
  const t = M.engine.report.guests;
  const gb = (x: number) => (x > 0 ? M.common.num(formatGb(x)) : '–');
  const networks = guestNetworks(config, plan, locale);
  const sorted = vms.toSorted((a, b) => (a.evening || 999) - (b.evening || 999) || a.name.localeCompare(b.name, locale, { numeric: true })); // prettier-ignore
  // What the page marks at each of them: on paper a licence bound to its card was lost (round 31).
  const notes = sorted.flatMap((m) => {
    const about = moveHints(m, config, networks).filter((h) => !['dc', 'network', 'system', 'size'].includes(h)).map((h) => (h === 'mac' && m.mac ? `${M.moves.hints.mac.short} ${m.mac}` : M.moves.hints[h].short)); // prettier-ignore
    const all = [...about, ...(m.note ? [m.note] : [])];
    return all.length > 0 && !isOver(m) ? [`${m.name}: ${all.join('; ')}`] : [];
  });
  return [
    heading(2, t.movesTitle),
    text(
      t.movesText(
        vms.length,
        ...[vms.reduce((n, m) => n + m.cores, 0), gb(vms.reduce((n, m) => n + m.memoryGb, 0)), M.common.num(formatTb((vms.reduce((n, m) => n + sizeGb(m), 0) * 2 ** 30) / 1e12))] as const, // prettier-ignore
        here,
        anew.join(', '),
      ),
    ),
    table(
      [t.id, t.name, t.cores, t.memory, t.disk, t.network, t.evening, t.state],
      sorted.map((m) => [
        m.vmid ?? '–',
        m.name,
        m.cores || '–',
        gb(m.memoryGb),
        gb(sizeGb(m)),
        networkCalled(networks, m.network)?.label ?? (m.oldNetwork || '–'),
        // It is here since a day of its own, whatever evening it was planned for (round 32).
        isOver(m) && m.day ? showDay(m.day, TEXT_DATES[locale]) : m.evening ? (day(m.evening) ? t.eveningOn(m.evening, showDay(day(m.evening), TEXT_DATES[locale])) : m.evening) : '–', // prettier-ignore
        t.moveState[standOf(m)],
      ]),
      true,
    ),
    ...(notes.length > 0 ? [heading(3, t.special), list(notes)] : []),
  ];
}

function guests(x: Context): Block[] {
  return [...guestsHere(x), ...movesHere(x)];
}

function guestsHere({ project, config, plan, locale, level, running }: Context): Block[] {
  const live = readGuests(config, project.servers ?? {});
  const known = (project.guests ?? []).filter(
    (g) => !g.draft && guestStatus(g, live).status !== 'gone',
  );
  if (known.length === 0) return [];
  // Beside guests that run, one that is only planned must not look as if it was there.
  const ahead = new Set(live ? known.filter((g) => guestStatus(g, live).status === 'planned') : []);
  const { plannedName } = MESSAGES[locale].engine.report.guests;
  const changed = readBeforeChange(project);
  const unread = changed !== null;
  const saved = known.map((g) => {
    if (ahead.has(g)) return { ...g, name: plannedName(g.name) };
    const real = live?.guests.find((l) => l.id === g.id && sameKind(g, l));
    // The read is older than the change: what it says of the size is of before.
    return real && !unread ? { ...g, cores: real.cores, memoryGb: real.memoryGb, diskGb: real.diskGb > 0 ? real.diskGb : g.diskGb } : g; // prettier-ignore
  });
  const M = MESSAGES[locale];
  const t = M.engine.report.guests;
  const gb = (x: number) => M.common.num(formatGb(x));
  const servers = project.servers ?? {};
  const system = (g: Guest) => {
    const { name } = guestOs(g, live?.guests.find((l) => l.id === g.id) ?? null, servers);
    const names = M.guests.list.system;
    return name
      ? `${names[g.kind === 'container' ? 'container' : 'vm']}, ${name}`
      : names[guestSystem(g)];
  };
  const later = saved.flatMap((g, i) => {
    const as = known[i]!;
    const other = [
      as.cores !== g.cores && t.coresOf(as.cores),
      as.memoryGb !== g.memoryGb && gb(as.memoryGb),
      // A container tells a little less than its disk has.
      Math.abs(as.diskGb - g.diskGb) > Math.max(1, as.diskGb * 0.1) && t.diskOf(gb(as.diskGb)),
    ].filter(Boolean);
    return other.length > 0 ? [`${g.name}: ${other.join(', ')}`] : [];
  });
  const total = guestTotals(saved.filter((_, i) => !ahead.has(known[i]!)));
  const intro: Block[] = [
    ...(total.count > 0
      ? [text(t.intro(total.count, total.cores, gb(total.memoryGb), gb(total.diskGb)))]
      : []),
    ...(ahead.size > 0 ? [text(t.aheadText(ahead.size))] : []),
    ...(later.length > 0 ? [note(t.otherSize(later.join('; ')))] : []),
    ...(unread && live ? [note(t.sinceRead(changed))] : []),
  ];
  const size = (g: Guest) => [g.cores, gb(g.memoryGb), gb(guestDiskGb(g))];
  if (level === 'overview')
    return [
      ...intro,
      table(
        [t.name, t.purpose, t.system, t.cores, t.memory, t.disk],
        saved.map((g) => [g.name, g.purpose, system(g), ...size(g)]),
      ),
    ];

  const names = (list: readonly Guest[]) => list.map((g) => g.name).join(', ');
  const networks = guestNetworks(config, plan, locale);
  /** Of one taken over from a server, what the server says. */
  const yes = (g: Guest, what: 'onboot' | 'ha') => {
    const read = live?.guests.find((l) => l.id === g.id && sameKind(g, l))?.check?.[what];
    const v = g.adopted ? read : g[what];
    return v === undefined ? '–' : v ? M.engine.report.yes : M.engine.report.no;
  };
  const pools = saved.some((g) => g.pool);
  const address = (g: Guest, own = g.address) =>
    own || (!g.adopted && (g.kind === 'container' || g.kind === 'cloud') ? 'DHCP' : '–');
  const shared = saved.filter((g) => g.folders.length > 0);
  /** What it really has, on the servers; before that, what is planned. */
  const device = (g: Guest): { name: string; files: string } => {
    const real = live?.guests.find((l) => l.id === g.id && sameKind(g, l)) ?? null;
    const own = withRealGraphics(g, real, servers);
    const has = real ? realDevices(real, servers, locale) : [];
    const kind = own.device === 'none' ? '' : M.guests.builder.device[own.device];
    const card = chosenDevice(own, g.kind === 'container', servers)?.name;
    const files = has.length
      ? has.map((d) => {
          const more = [d.options, d.access].filter(Boolean).join(': ');
          return `${d.slot && `${d.slot}: `}${d.ref}${more && ` (${more})`}`;
        })
      : plannedFiles(own, servers);
    return {
      name:
        [...new Set(has.map((d) => d.name).filter(Boolean))].join(', ') ||
        [kind, card ?? own.deviceId?.replace('mapping:', '')].filter(Boolean).join(': '),
      files: files.join('; '),
    };
  };
  const extras = saved
    .map((g) => ({ g, ...device(g) }))
    .filter((x) => x.name || x.files || x.g.folders.length > 0);
  const adopted = saved.filter((g) => g.adopted);
  const disks = saved.flatMap((g) => g.disks.map((d) => ({ g, d })));
  /** Bridges of the design that no server has. */
  const gone = running ? notThere(config, plan, servers).bridges : new Set<string>();
  const network = (id: string) => {
    const n = networkCalled(networks, id);
    return n && gone.has(n.bridge) ? absent(n.label, locale) : (n?.label ?? (id || '–'));
  };
  return [
    ...intro,
    table(
      [t.id, t.name, t.purpose, t.system, t.cores, t.memory, t.disk, t.storage],
      saved.map((g) => [
        g.id,
        g.name,
        g.purpose,
        system(g),
        ...size(g),
        guestStorageIds(g).join(', ') || '–',
      ]),
      true,
    ),
    heading(2, t.networkTitle),
    table(
      [t.name, t.network, t.address, t.gateway, t.onboot, t.ha, ...(pools ? [t.pool] : [])],
      // Further network cards have a row of their own.
      saved.flatMap((g) => [
        [
          g.name,
          network(g.network),
          address(g),
          g.gateway || '–',
          yes(g, 'onboot'),
          yes(g, 'ha'),
          ...(pools ? [g.pool || '–'] : []),
        ],
        ...g.nets.map((n) => [
          g.name,
          network(n.network),
          address(g, n.address),
          '–',
          '',
          '',
          ...(pools ? [''] : []),
        ]),
      ]),
      true,
    ),
    ...(disks.length > 0
      ? [
          heading(2, t.disksTitle),
          table(
            [t.name, t.disk, t.storage, t.path, t.backup],
            disks.map(({ g, d }) => [
              g.name,
              gb(d.sizeGb),
              d.storage || '–',
              d.path || '–',
              d.backup ? M.engine.report.yes : M.engine.report.no,
            ]),
          ),
        ]
      : []),
    ...(extras.length > 0
      ? [
          heading(2, t.extrasTitle),
          table(
            [t.name, t.device, t.files, t.folders],
            extras.map(({ g, name, files }) => [
              g.name,
              name || '–',
              files || '–',
              g.folders
                .map((f) => (g.kind === 'windows' ? f.host : `${f.host} → ${f.guest}`))
                .join(', ') || '–',
            ]),
          ),
        ]
      : []),
    ...(shared.length > 0 ? [note(t.foldersNote(names(shared)))] : []),
    ...(adopted.length > 0 ? [note(t.unknown(names(adopted)))] : []),
    text(running ? M.engine.report.running.guestTag(GUEST_TAG) : t.tag(GUEST_TAG)),
  ];
}

/** To fill in and sign at the handover: the plan's checks, open points and what is given. */
function handover(c: Context): Block[] {
  const { config, plan, evaluation, locale, project, running } = c;
  const t = MESSAGES[locale].engine.report.handover;
  const r = MESSAGES[locale].engine.report.running;
  const { customer, company } = config.report;
  const blank = '\u00a0';
  const points = openPoints(c, c.now);
  const day = (at: string) =>
    new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(new Date(at));
  const own = new Set((config.operations.own ?? []).map((o) => `own:${o.id}`));
  const tips = evaluation.findings.filter((f) => f.status === 'open' && f.severity === 'info').length; // prettier-ignore
  // Filing the documents is no check; they are in the list of what is handed over.
  const checks = c.deployment().verify.filter((x) => x.id !== 'validate.document');
  // What ends in an outage is no test to pass; whoever signs has to know it all the same.
  const real = asOnServers(c);
  const listed = new Set(checks.filter(isTest).map((x) => x.title));
  const untested = failuresThatStop(real.config, real.plan, locale).filter(
    (x) => ![...listed].some((y) => y.endsWith(x.title)),
  );
  const licences = config.backup.repository === 'enterprise';
  const given = [
    running ? r.docs : t.given.docs,
    // The package has them only as long as they are what will be set up.
    running || project.deployed?.complete ? t.given.projectOnly : t.given.project,
    noRemote(c) ? t.given.passwordsRoot : t.given.passwords,
    // Nobody signs for a second factor that no read has found.
    ...(config.security.admins.length ? [securityConcept(config, plan, evaluation, locale).some((x) => x.planned.includes(MESSAGES[locale].engine.report.security.planned.secondFactor)) ? t.given.accounts : answerOf(config, 'secondFactor') === 'no' ? t.given.accountsNo : t.given.accountsPlain] : []), // prettier-ignore
    ...(plan.derived.usesPbs && config.backup.encrypt ? [t.given.backupKey] : []),
    ...(licences ? [t.given.licences] : []),
    ...(config.windows.vms ? [t.given.windows] : []),
    t.given.sheet,
    plan.derived.hasBackup ? t.given.routines : t.given.routinesOnly,
    t.given.contacts,
  ];
  const said = evaluation.findings.filter((f) => f.status !== 'accepted' && f.severity !== 'info' && SAID_BY_READ.has(f.ruleId)).length; // prettier-ignore
  return [
    text(running ? r.handover : t.intro),
    ...(project.recordSigned
      ? [note(t.signedBefore(day(`${project.recordSigned}T12:00:00`)))]
      : []),
    // Whoever signs has to know what the papers do not show yet.
    ...stateNotes(c),
    heading(2, t.checksTitle),
    table(
      t.checksHead,
      checks.map((s) => {
        const r = resultOf(project, s.key, locale);
        const passed = isDone(project.checklistState, s.key) || r?.result === 'passed';
        return [
          s.title,
          passed ? t.passed : r?.result === 'failed' ? t.failed : r ? t.skipped : t.notYet,
          r
            ? new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(
                new Date(r.at),
              )
            : blank,
          r?.note || blank,
        ];
      }),
    ),
    ...(untested.length > 0
      ? [text(t.untested), list(untested.map((x) => `${x.title}: ${x.effect}`))]
      : []),
    heading(2, t.openTitle),
    points.length > 0
      ? wide(
          table(
            t.openHead,
            points
              .filter((p) => !own.has(p.key))
              .map((p) => [
                p.finding && p.kind === 'accepted' ? acceptedLine(p.finding, locale) : p.text,
                t.kinds[p.kind],
                p.who || blank,
                p.until ? day(`${p.until}T12:00:00`) : blank,
              ]),
          ),
          [60, 14, 14, 12],
        )
      : text(running ? r.noOpen : t.noOpen),
    ...(tips + c.open.size > 0 ? [text(t.elsewhere(tips, c.open.size))] : []),
    ...(said > 0 ? [text(t.saidAbove(said))] : []),
    ...(running && !nobodyHears(c) ? [text(t.messagesTo(hearers(c)))] : []),
    text(t.ownPoints),
    table(t.ownHead, [
      ...points.filter((p) => own.has(p.key)).map((p) => [p.text, p.who || blank, p.until ? day(`${p.until}T12:00:00`) : blank]), // prettier-ignore
      ...[0, 1, 2].map(() => [blank, blank, blank]),
    ]),
    heading(2, t.givenTitle),
    table(
      t.givenHead,
      given.map((g) => [g, blank]),
    ),
    heading(2, t.signTitle),
    table(t.signHead, [
      [customer.trim() ? `${t.customer}: ${customer.trim()}` : t.customer, blank, blank, blank],
      [company.trim() ? `${t.contractor}: ${company.trim()}` : t.contractor, blank, blank, blank],
    ]),
  ];
}

/** What the page lists under a finding stands in its sentence. */
/** So many are named one by one. */
const NAMED = 12;
/** What it is about, by name: a document has nothing to click. */
const detailOf = (f: Finding): string => {
  if (f.items.length === 0) return f.detail;
  const names = f.items.slice(0, NAMED).map((i) => (i.note && !f.detail.endsWith(':') ? `${i.name}: ${i.note}` : i.name)); // prettier-ignore
  const more = f.items.length > NAMED ? ` … (${f.items.length})` : '';
  return f.detail.endsWith(':') ? `${f.detail} ${names.join(', ')}${more}.` : `${names.join('; ')}${more}. ${f.detail}`; // prettier-ignore
};

/** Who gets the messages about failures, as somebody reads it who has to change it one day. */
const hearers = ({ config, locale }: Pick<Context, 'config' | 'locale'>): string =>
  targetsOf(config)
    .filter(hearsFailures)
    .map((x) =>
      x.kind === 'smtp'
        ? `${x.to.join(', ')}${config.notifications.smtpServer ? ` (${MESSAGES[locale].engine.report.handover.over(config.notifications.smtpServer)})` : ''}`
        : x.kind === 'gotify'
          ? 'Gotify'
          : 'Webhook',
    ) // prettier-ignore
    .join('; ');

const wide = (b: Block, widths: number[]): Block => (b.kind === 'table' ? { ...b, widths } : b);

/** What came of a test; a restore that was tested with the round counts like one entered here. */
/** `erp-db, 1 Jan 2027`: the last restore that went well. */
const dayOf = (day: string, locale: Locale): string =>
  day && new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(new Date(`${day}T12:00:00`)); // prettier-ignore

function lastTest({ project, locale }: Context): string {
  const last = lastRestore(project);
  if (!last) return '';
  const day = new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(new Date(`${last.day}T12:00:00`)); // prettier-ignore
  return [last.name, day].filter(Boolean).join(', ');
}

const TESTS_NAMED = 6;
function resultOf(project: ExportProject, key: string, locale: Locale) {
  const noted = project.testResults?.[key];
  const entered = noted && {
    ...noted,
    note: [noted.note.trim(), noted.who].filter(Boolean).join(' · '),
  };
  const done = project.restoreTests?.done ?? [];
  const last = done.at(-1);
  if (key !== RESTORE_TEST || !last) return entered;
  // Whoever signs wants to see each of them, with what somebody noted: the last one says least.
  const day = (d: string) =>
    new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(new Date(`${d}T12:00:00`)); // prettier-ignore
  const { testFailed, took } = MESSAGES[locale].engine.report.handover;
  const all = done
    .slice(-TESTS_NAMED)
    .map((d) => `${d.result === 'ok' ? d.name : testFailed(d.name)} (${[day(d.day), d.minutes ? took(d.minutes) : '', d.who].filter(Boolean).join(', ')})${d.note ? `: ${d.note}` : ''}`); // prettier-ignore
  const own = entered && !done.some((d) => d.name === noted!.note) ? entered.note : '';
  return {
    result: entered?.result ?? (last.result === 'ok' ? ('passed' as const) : ('failed' as const)),
    at: entered?.at ?? `${last.day}T12:00:00.000Z`,
    note: [...all, own].filter(Boolean).join('; '),
  };
}

/** An accepted risk to be signed: what it is about, why, who accepted it and when. */
function acceptedLine(f: Finding, locale: Locale): Rich {
  const t = MESSAGES[locale].engine;
  const { review } = MESSAGES[locale].health;
  const a = f.acceptance;
  const when = a?.acceptedAt ? new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(new Date(a.acceptedAt)) : ''; // prettier-ignore
  return [
    { text: `${f.title}${itemNames(f)}. ${t.markdown.reason}: ` },
    // The user's own text: no marks are read in it.
    { text: a?.reason || '–', italic: true },
    {
      text: [a?.by ? review.by(a.by) : '', when]
        .filter(Boolean)
        .map((x) => ` · ${x}`)
        .join(''),
    },
  ];
}

function risks({ evaluation, locale, level }: Context): Block[] {
  const t = MESSAGES[locale].engine;
  const { review } = MESSAGES[locale].health;
  const accepted = evaluation.findings.filter((f) => f.status === 'accepted');
  if (!accepted.length) return [];
  return [
    text(t.report.risksIntro),
    {
      kind: 'list',
      items: accepted.map((f): Rich => [
        { text: f.title, bold: true },
        ...(level === 'overview' ? [] : [{ text: ' — ' }, ...rich(detailOf(f))]),
        // The reason is the user's own text, so no marks are read in it.
        { text: ` ${t.markdown.reason}: ` },
        { text: f.acceptance?.reason ?? '', italic: true },
        ...(f.acceptance?.by || f.acceptance?.review
          ? [
              {
                text: ` (${[
                  f.acceptance.by ? review.by(f.acceptance.by) : '',
                  f.acceptance.review
                    ? review.on(showDay(f.acceptance.review, TEXT_DATES[locale]))
                    : '',
                ]
                  .filter(Boolean)
                  .join(' · ')})`,
              },
            ]
          : []),
      ]),
    },
  ];
}

/** What stands where, from the top of each rack down. */
function racks({ config, locale }: Context): Block[] {
  const plan = rackPlan(config, locale);
  if (!plan) return [];
  const M = MESSAGES[locale];
  const t = M.engine.racks;
  const rooms = new Set(plan.racks.map((r) => r.room)).size;
  return [
    ...plan.racks.flatMap((r) => [
      heading(2, rooms > 1 ? `${rackRoom(config, r.room, locale)}: ${r.name}` : r.name),
      text(t.usage(usedUnits(r), r.units)),
      table(
        t.columns,
        rackRows(r).map(({ from, to, device }) => [
          from === to ? String(from) : `${to}–${from}`,
          device?.name ?? t.free,
          device ? String(device.feeds || '–') : '',
        ]),
      ),
    ]),
    ...(plan.homeless.length > 0
      ? [note(t.homeless(plan.homeless.map((d) => d.name).join(', ')))]
      : []),
  ];
}

function parts({ config, project, plan, locale, level, running, imported }: Context): Block[] {
  const M = MESSAGES[locale];
  const t = M.engine.bom;
  const reasons = level !== 'overview';
  const lines: { group: string; count: number; item: string; reason: string }[] = [];
  const known = running ? withBootRead(config, project.servers ?? {}) : config;
  for (const l of billOfMaterials(known, plan, locale, { prices: false })) {
    const have = l.there && !running;
    const item = M.common.num(have && !reasons ? t.isThere(lineText(l)) : lineText(l));
    const reason = have ? t.isThere(l.reason) : l.reason;
    // Without the reasons, the same cable for two purposes is one line.
    const same = reasons ? undefined : lines.find((x) => x.group === l.group && x.item === item);
    if (same) same.count += l.count;
    else lines.push({ group: l.group, count: l.count, item, reason });
  }
  const intro = imported ? [text(M.engine.report.running.parts), ...[designOnly(config, plan, project.servers ?? {}, locale)].filter(Boolean).map((x) => note(x))] : []; // prettier-ignore
  const groups = BOM_GROUPS.flatMap((g) => {
    const rows = lines.filter((l) => l.group === g);
    if (!rows.length) return [];
    return [
      heading(2, t.groups[g]),
      table(
        [t.colCount, t.colItem, ...(reasons ? [t.colReason] : [])],
        rows.map((l) => [`${l.count}×`, l.item, ...(reasons ? [l.reason] : [])]),
      ),
    ];
  });
  return groups.length ? [...intro, ...groups] : [];
}

function costs({ config, locale }: Context): Block[] {
  const t = MESSAGES[locale].engine.report;
  const { pve, pbs, sockets, perYear } = licensing(config);
  const euro = (n: number) => formatEuro(n, locale);
  const rows: string[][] = [];
  if (pve.choice !== 'none')
    rows.push(['Proxmox VE', TIER_NAME[pve.choice], t.perCpu(sockets), euro(pve.perYear)]);
  if (pbs && pbs.choice !== 'none')
    rows.push(['Proxmox Backup Server', TIER_NAME[pbs.choice], t.perServer(1), euro(pbs.perYear)]);
  if (!rows.length) return [];
  const asOf = new Intl.DateTimeFormat(TEXT_DATES[locale], {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(new Date(PRICES_AS_OF));
  const own = budget(
    config,
    billOfMaterials(config, planNetwork(config), locale, { prices: false }),
  );
  // Somebody has entered what the offer says: two papers with two sums need a word about it.
  const offer = own.perYear > 0 && Object.keys(config.order?.prices ?? {}).some((k) => /^(pve|pbs)-subscription/.test(k)); // prettier-ignore
  return [
    table(t.costsHead, [
      ...rows,
      [[{ text: t.costsTotal, bold: true }], '', '', [{ text: euro(perYear), bold: true }]],
    ]),
    text(t.costsNote(asOf)),
    ...(offer ? [text(t.costsOffer(money(own.perYear, own.currency, locale)))] : []),
  ];
}

// ------------------------------------------------------------------- technical design

/** Ports of the design that a server which was read does not have, by its number. */
function absentPorts({
  config,
  project,
  imported,
}: Context): (node: number, port: string) => boolean {
  if (!imported) return () => false;
  const reads = currentReads(project.servers ?? {});
  const has = new Map(allNodes(config).flatMap((n) => {
    const nics = reads[String(n.index)]?.nics;
    return nics && nics.length > 0 ? [[n.index, new Set(nics.map((x) => x.name))] as const] : [];
  })); // prettier-ignore
  return (node, port) => /^(nic|en|eth)\w*$/.test(port) && has.get(node)?.has(port) === false;
}
/** `nic4 (not on the server at the last read)`. */
const absent = (what: string, locale: Locale, storage = false): string =>
  `${what} (${MESSAGES[locale].engine.network.ipPlan[storage ? 'storageNotThere' : 'notThere']})`;

/** The ports first, then what they carry. */
function network(c: Context): Block[] {
  const { config, plan, locale, project, running } = c;
  const missing = absentPorts(c);
  const gone = running ? notThere(config, plan, project.servers ?? {}).bridges : new Set<string>();
  const M = MESSAGES[locale];
  const t = M.engine.markdown;
  const told = Object.values(currentReads(project.servers ?? {})).flatMap((f) => (f.timeServers ? [f.timeServers] : [])); // prettier-ignore
  const asked = told.length > 0 ? [...new Set(told.flat())] : null;
  const out: Block[] = [
    heading(2, t.shared),
    table(
      ['', ''],
      addressFacts(
        config,
        locale,
        asked,
        running
          ? Object.values(currentReads(project.servers ?? {})).flatMap((f) => f.dns ?? [])
          : [],
      ).facts,
    ),
    ...portGroups(config, plan, true).flatMap((g) => [
      heading(2, groupTitle(t.ports, g)),
      table(
        t.portsHead,
        g.plan.nics.map((nic) => {
          const link = g.plan.links.find((l) => l.members.some((m) => m.name === nic.name));
          const inMesh = g.plan.mesh?.ports.includes(nic.name);
          return [
            missing(g.node ?? 1, nic.name) ? absent(nic.name, locale) : nic.name,
            M.common.num(NIC_SPEED_LABEL[nic.speed]),
            [
              inMesh
                ? 'mesh'
                : link?.kind === 'bond'
                  ? `${link.name} (${link.bondMode})`
                  : (link?.bridge ?? '—'),
              link?.to && `→ ${M.engine.router.box.router}`,
              isWithoutCable(config, g.node, nic.ref) && M.engine.switchFaces.noCable,
            ]
              .filter(Boolean)
              .join(', '),
            inMesh ? g.plan.mesh!.mtu : (link?.mtu ?? 1500),
          ];
        }),
      ),
    ]),
  ];
  if (plan.mesh) {
    out.push(
      heading(2, t.mesh(M.common.labels.meshMode[plan.mesh.mode])),
      table(
        t.meshHead,
        plan.mesh.cabling.map((c, i) => [
          i + 1,
          `${hostName(config, c.a.node)}:${c.a.port}`,
          `${hostName(config, c.b.node)}:${c.b.port}`,
        ]),
      ),
    );
  }
  // Whoever cannot sign in has to find the reason here as well.
  const from =
    running && answerOf(config, 'firewall') === 'yes' ? config.security.adminSources : [];
  if (from.length > 0) out.push(text(M.engine.report.security.planned.firewall(from.join(', '))));
  const sockets = socketTable(config, plan, locale);
  if (sockets.length > 0) out.push(heading(2, t.sockets), table(t.socketsHead, sockets));
  const real = interfacesRead(config, plan, project.servers ?? {});
  const isMissing = addressMissing(config, project.servers ?? {});
  /** Not one of the servers that were read has its address in this network. */
  const noAddress = (role: TrafficRole): boolean => {
    if (!running || role === 'vm') return false;
    const its = allNodes(config).filter((n) => currentReads(project.servers ?? {})[String(n.index)]).flatMap((n) => { const address = roleIp(plan, role, n); return address ? [{ address, device: n.hostname, network: role }] : []; }); // prettier-ignore
    return its.length > 0 && its.every(isMissing);
  };
  /** The same of a network with a job of its own. */
  const netMissing = (id: string): boolean => {
    const net = plan.nets.find((x) => x.id === id);
    const its = !running || !net ? [] : allNodes(config).filter((n) => currentReads(project.servers ?? {})[String(n.index)]).flatMap((n) => { const address = netAddress(net, n); return address ? [{ address, device: n.hostname, network: 'vm' as const }] : []; }); // prettier-ignore
    return its.length > 0 && its.every(isMissing);
  };
  out.push(
    heading(2, t.traffic),
    table(
      t.trafficHead,
      trafficPorts(config, plan, locale, t.meshCarrier)
        .map(({ a, iface, carrier }) => [
          noAddress(a.role) ? absent(trafficName(config, a, locale), locale) : trafficName(config, a, locale), // prettier-ignore
          real.get(a.role) ?? iface,
          carrier,
          vlanLabel(a, t.untagged, numberOf(config, a)),
          a.subnet || '—',
          a.hostAddressed
            ? `${addressRange(config, plan, a.role)}${a.sharesAddressWith ? ` (${t.shares(roleLabel(a.sharesAddressWith, locale))})` : ''}`
            : '—',
          a.mtu,
        ])
        .concat(
          guestVlanRows(config, plan, locale).map((v) => [v.name, v.iface, v.carrier, `${v.vlan}`, v.subnet, '—', 1500]), // prettier-ignore
          netPorts(config, plan, locale).map((n) => [
            netMissing(n.id) ? absent(n.name, locale) : n.name,
            n.iface,
            n.carrier,
            `${n.vlan}`,
            n.subnet,
            n.addresses,
            n.mtu,
          ]),
        ),
      true,
    ),
  );
  const bridges = bridgeTable(config, plan, locale);
  if (bridges.length > 0)
    out.push(heading(2, t.bridges), table(t.bridgesHead, bridges.map((b) => [gone.has(b.name) ? absent(b.name, locale) : b.name, b.port, b.vlans, b.note]))); // prettier-ignore
  // A port that no server has is no room for anything.
  const none = new Set(allNodes(config).flatMap((n) => planForNode(config, n.index, plan).nics.filter((x) => missing(n.index, x.name)).map((x) => x.name))); // prettier-ignore
  const notes = notesOf(config, plan, locale).filter((n) => !(n.match(/\b(?:nic|en|eth)\w*\b/g) ?? []).some((x) => none.has(x))); // prettier-ignore
  if (notes.length) out.push(heading(2, t.notes), list(notes));
  return out;
}

function addresses({ config, plan, locale, project, running }: Context): Block[] {
  const t = MESSAGES[locale].engine.report;
  const real = interfacesRead(config, plan, project.servers ?? {});
  const hosts = new Set(allNodes(config).map((n) => n.hostname));
  const rows = addressList(config, plan, locale).map((r) =>
    // The console of a server is on a port of its own, also where it shares the network (round 32).
    !r.maintenance && hosts.has(r.device) && typeof r.network === 'string' && real.has(r.network)
      ? { ...r, port: real.get(r.network)! }
      : r,
  );
  if (!rows.length) return [];
  const missing = addressMissing(config, project.servers ?? {});
  const stores = running ? [...notThere(config, plan, project.servers ?? {}).storages] : [];
  const { notThere: gone } = MESSAGES[locale].engine.network.ipPlan;
  return [
    table(
      t.addressesHead,
      rows.map((r) => [
        r.suggested ? t.suggested(r.address) : missing(r) ? `${r.address} (${gone})` : r.address,
        stores.some((id) => r.device.endsWith(` ${id}`))
          ? absent(r.device, locale, true)
          : r.device,
        r.port,
        networkName(r, locale),
        r.vlan ?? '',
        r.subnet ?? '',
      ]),
      true,
    ),
  ];
}

/** The front of each switch that was drawn, and its ports in their order. */
function switchFronts({ config, plan, locale, project }: Context): Map<string, Block[]> {
  const t = MESSAGES[locale].engine.switchFaces;
  const { native, proposed } = MESSAGES[locale].engine.checklist['prep.switches'].ports;
  const { num } = MESSAGES[locale].common;
  const none = '–';
  const faces = switchFaces(config, plan, project.servers ?? {}, locale);
  const vlans = portVlans(config, plan, faces);
  const rows = new Map(cableTables(config, plan, project.servers ?? {}, locale).filter((x) => x.index >= 0).map((x) => [switchId(x.index), new Map(x.rows.map((r) => [r.key, r]))])); // prettier-ignore
  return new Map(
    faces
      .filter((f) => f.ports.length > 0)
      .map((f) => [
        f.id,
        [
          heading(2, `${f.title}: ${t.usage(portsInUse(f), f.ports.length)}${f.byUser ? '' : ` – ${proposed}`}`), // prettier-ignore
          {
            ...{
              kind: 'picture',
              alt: t.picture(f.title),
              svg: switchSvg(f, locale, vlanPicture(config, plan, vlans, f, locale)),
            },
            file: `switch-${f.id === 'oob' && onlyForMaintenance(config) ? 'management' : letterOf(config, switchIndex(f.id)).toLowerCase()}.svg`, // prettier-ignore
          },
          table(
            t.columns,
            portRows(f).map(({ from, to }) => {
              const c = from.cable;
              const label = from === to ? from.label : `${from.label} – ${to.short}`;
              const speed = `${num(NIC_SPEED_LABEL[from.speed])} ${plugName(from.plug, from.speed)}`;
              if (!c) return [label, t.free, '', speed, '', '', '', ''];
              const r = rows.get(f.id)?.get(c.key);
              return [
                label,
                c.device,
                c.port || none,
                speed,
                r?.lag ?? none,
                r && vlans.get(f.id)?.has(c.key) && r.untagged !== null ? (r.untagged === 'native' ? native : r.untagged) : none, // prettier-ignore
                r?.tagged.length ? r.tagged.join(', ') : none,
                [
                  r && r.mtu > 1500 && `MTU ${r.mtu}`,
                  c.note,
                  rows.get(f.id)?.get(c.key)?.cable,
                  c.speed !== null &&
                    c.speed !== from.speed &&
                    t.cableSpeed(num(NIC_SPEED_LABEL[c.speed]), from.slow),
                ]
                  .filter(Boolean)
                  .join('; '),
              ];
            }),
            true,
          ),
          ...(f.homeless.length > 0
            ? [note(t.homeless(f.homeless.map(cableName).join(', ')))]
            : []),
          ...(f.noCable.length > 0
            ? [note(t.withoutCable(f.noCable.map(cableName).join(', ')))]
            : []),
        ] satisfies Block[],
      ]),
  );
}

function switchPorts(context: Context): Block[] {
  const { config, plan, locale, project } = context;
  const t = MESSAGES[locale].engine.checklist['prep.switches'];
  const { num } = MESSAGES[locale].common;
  const fronts = switchFronts(context);
  // In the order of the switches: with its picture where its ports are known, else its cables.
  const missing = absentPorts(context);
  const stores = context.imported
    ? [...notThere(config, plan, project.servers ?? {}).storages]
    : [];
  const all = cableTables(config, plan, project.servers ?? {}, locale).map((x) => ({
    ...x,
    rows: x.rows.map((r) => ({
      ...r,
      port: r.node > 0 && missing(r.node, r.port) ? absent(r.port, locale) : r.port,
      host: stores.some((id) => r.host.endsWith(` ${id}`)) ? absent(r.host, locale, true) : r.host,
    })),
  }));
  const open = all.filter(
    (x) => x.index >= 0 && x.rows.length > 0 && !fronts.has(switchId(x.index)),
  );
  const ports = all.flatMap((x): Block[] => {
    const drawn = x.index < 0 ? undefined : fronts.get(switchId(x.index));
    if (drawn) return drawn;
    if (x.rows.length === 0) return [];
    return [
      heading(2, num(cableHeading(x, t.ports))),
      // The description only repeats what is connected.
      table(
        t.ports.columns.slice(x.rows.some((r) => portCell(r)) ? 0 : 1, 9),
        x.rows.map((r) => cableCells(r, t.ports.native).slice(x.rows.some(portCell) ? 0 : 1, 9).map(num)), // prettier-ignore
        true,
      ),
    ];
  });
  return [
    ...(context.imported && ports.length
      ? [note(MESSAGES[locale].engine.report.running.switchPorts)]
      : []),
    ...ports,
    ...(open.length > 0 && !context.imported
      ? [note(config.meta.running ? t.assumedAll : t.suggested)]
      : []),
  ];
}

function review({ config, evaluation, locale, open: asked, project, now }: Context): Block[] {
  const t = MESSAGES[locale].engine.markdown;
  const { findings, passed, counts } = evaluation;
  const open = findings.filter((f) => f.status === 'open');
  const out: Block[] = [
    text(
      t.reviewCounts(
        passed.length,
        passed.length + findings.length,
        counts.critical,
        counts.warning,
        counts.info,
        findings.length - open.length,
      ),
    ),
  ];
  if (isHomelab(config)) out.push(text(t.homelab));
  // What a server said is wrong is no matter of the design, but nobody may file it unsaid.
  if (Object.keys(project.servers ?? {}).length > 0 && isInUse(project)) {
    const today = operationOf({ ...project, servers: project.servers ?? {} }, now, locale);
    const wrong = problemsOf(today).map((l) => l.text);
    if (wrong.length > 0)
      out.push(heading(2, t.wrongNow(readOn(config, currentReads(project.servers ?? {}), locale))), list(wrong)); // prettier-ignore
  }
  if (!findings.length) out.push(text(MESSAGES[locale].engine.report.noReview));
  for (const [severity, title] of [
    ['critical', t.critical],
    ['warning', t.warnings],
    ['info', t.recommendations],
  ] as const) {
    const found = open.filter((f) => f.severity === severity);
    if (!found.length) continue;
    out.push(heading(2, title), {
      kind: 'list',
      items: found.map((f): Rich => [
        { text: f.title, bold: true },
        { text: ' — ' },
        ...rich(detailOf(f)),
        ...(f.docs ? [{ text: ' (' }, { text: t.docs, href: f.docs }, { text: ')' }] : []),
      ]),
    });
  }
  if (evaluation.unchecked.length > 0)
    out.push(heading(2, t.unchecked), list(evaluation.unchecked.map((u) => u.title)));
  // The same names as in the other chapters.
  const { questions } = MESSAGES[locale].engine.confirm;
  if (asked.size) out.push(heading(2, t.unknown), list([...asked].map((x) => questions[x].label)));
  return out;
}

// ------------------------------------------------------------------- complete plan

function stepBlocks({ project, locale, on }: Context, steps: PlanStep[]): Block[] {
  const M = MESSAGES[locale];
  const t = M.engine.markdown;
  // It is written switched off. Once it is on, the document must not show a file that ends that.
  const firewallOn =
    isDone(project.checklistState, 'operate.firewall-on') ||
    Object.values(currentReads(project.servers ?? {})).some((f) => f.firewall?.on);
  const codeOf = (f: PlanStep['files'][number]) =>
    f.name === CLUSTER_FW_PATH && firewallOn ? f.code.replace(/^enable: 0$/m, 'enable: 1') : f.code;
  /** A read saw that no update waits: that somebody made the round it does not say. */
  const onlySeen = (key: string) => key === 'operate.updates' && lastOf(key)?.by === 'read';
  const lastOf = (key: string) => (project.taskLog ?? []).filter((e) => e.task === key).toSorted((a, b) => a.day.localeCompare(b.day)).at(-1); // prettier-ignore
  return steps.map((s, i): Block => {
    const all = textBlocks(s.detail);
    const [first, ...rest] = all;
    const blocks: Block[] = [];
    if (s.note) blocks.push(text(s.note));
    if (s.commands) blocks.push(code(s.commands, s.listing ? 'text' : 'sh'));
    if (s.erase) {
      const { erase } = M.output.view;
      blocks.push(text(`${erase.title} ${erase.text}`), code(s.erase, 'sh'));
    }
    if (on('files'))
      for (const f of s.files)
        blocks.push(text(`\`${f.name}\``), code(codeOf(f), langOf(f.download) || 'text'));
    else if (s.files.length)
      blocks.push(text(t.files(s.files.map((f) => `\`${f.name}\``).join(', '))));
    if (s.embed === 'network-matrix') blocks.push(text(M.engine.report.seeNetwork));
    if (s.embed === 'qdevice-guide') blocks.push(text(M.engine.report.seeGuide));
    return {
      kind: 'step',
      // Somebody looked, and something was wrong: that is no tick.
      done:
        isDone(project.checklistState, s.key) &&
        lastOf(s.key)?.result !== 'problem' &&
        !onlySeen(s.key),
      title: `${i + 1}. ${s.title}`,
      note: [
        onlySeen(s.key) &&
          `(${M.output.operation.log.noUpdates}. ${M.output.operation.log.noUpdatesNote})`,
        lastOf(s.key)?.result === 'problem' &&
          `(${[M.output.operation.task.results.problem, lastOf(s.key)!.note.trim()].filter(Boolean).join(': ')})`,
        s.every && `(${M.output.view.every[s.every]})`,
        s.who && `(${M.output.operation.task.responsible(s.who)})`,
        s.kind !== 'hand' && t.kind[s.kind],
      ]
        .filter(Boolean)
        .join(' '),
      detail: rich(first?.kind === 'text' ? first.text : ''),
      blocks: [
        ...(first?.kind === 'text' ? rest : all).map((b) =>
          b.kind === 'text' ? text(b.text) : list(b.items, b.ordered),
        ),
        ...blocks,
      ],
    };
  });
}

function qdevice({ config, plan, locale }: Context): Block[] {
  const t = MESSAGES[locale].engine.markdown;
  const guide = qdeviceGuide(config, plan, locale);
  // Of one that would only be better the design check speaks; a guide would look like a step.
  if (!plan.derived.hasQDevice && guide.applicability !== 'required') return [];
  return [
    note(guide.verdict),
    ...guide.sections.flatMap((s, i) => [
      heading(2, `${i + 1}. ${s.title}`),
      ...s.paragraphs.map(text),
      ...(s.bullets ? [list(s.bullets)] : []),
      ...(s.warning ? [note(`⚠ ${s.warning}`)] : []),
      ...(s.commands ?? []).flatMap((c) => [text(t.onHost(c.on)), code(c.code, 'sh')]),
    ]),
  ];
}

function setup(c: Context): Block[] {
  const { config, plan, locale, on } = c;
  const M = MESSAGES[locale];
  const t = M.engine.markdown;
  const v = M.output.view;
  const dp = c.deployment();
  const files = on('files');
  const out: Block[] = [
    ...(c.running ? [note(M.engine.report.running.setup)] : []),
    ...(files ? [] : [note(M.engine.report.filesLeftOut)]),
  ];
  const stage = (title: string, intro: string) => out.push(heading(2, title), text(intro));
  const steps = (list: PlanStep[]) =>
    list.length ? out.push(...stepBlocks(c, list)) : out.push(text(v.nothingToDo));

  if (dp.alreadyDone.length) {
    out.push(heading(2, t.alreadyDone));
    out.push(
      list(
        [...new Set(dp.alreadyDone.map((x) => x.reason))].map((r) =>
          v.alreadyDone[r](
            [...new Set(dp.alreadyDone.filter((x) => x.reason === r).flatMap((x) => x.hosts))].join(
              ', ',
            ),
          ),
        ),
      ),
    );
  }

  stage(v.stages.prepare.title, v.stages.prepare.intro);
  steps(dp.prepare);

  stage(v.stages.node.title, v.stages.node.intro);
  dp.nodes.forEach((node, i) => {
    out.push(heading(3, node.fqdn));
    const script = dp.scripts[i];
    if (script) {
      out.push(text(t.setupScript(script.filename)));
      if (files) out.push(code(script.code, 'sh'));
    }
    steps(dp.perNode[i] ?? []);
  });

  if (dp.nodes.length > 1) stage(v.stages.cluster.title, v.stages.cluster.intro);
  else stage(v.standaloneTitle, v.standaloneIntro);
  if (dp.pbsScript) {
    out.push(text(t.pbsScript(dp.pbsScript.filename)));
    if (files) out.push(code(dp.pbsScript.code, 'sh'));
  }
  out.push(text(t.clusterScript(dp.clusterScript.filename, dp.nodes[0]!.hostname)));
  if (files) out.push(code(dp.clusterScript.code, 'sh'));
  steps(dp.cluster);

  stage(v.stages.verify.title, v.stages.verify.intro);
  out.push(
    heading(3, t.check),
    text(t.checkIntro),
    code(checkCommand(config, plan, COLLECTOR_FILENAME), 'sh'),
  );
  steps(dp.verify);
  return out;
}

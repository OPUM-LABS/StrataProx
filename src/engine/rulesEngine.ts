// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { guestHomes } from './guestReach.ts';
import { derive, isHomelab, type Derived } from '../model/derive.ts';
import {
  configForNode,
  namedNics,
  nodesWithOwnNicNames,
  nodesWithOwnPorts,
} from '../model/nicNames.ts';
import { allNodes } from './networkRenderer.ts';
import type { ProjectConfig, RiskAcceptance, Move } from '../model/schema.ts';
import type { WizardStep } from '../lib/routes.ts';
import { backupRules } from './rules/backup.rules.ts';
import { clusterRules } from './rules/cluster.rules.ts';
import { byImportance } from './rules/consequence.ts';
import { homelabSeverity } from './rules/homelab.ts';
import { ONLY_WHEN_BUILDING } from './rules/running.ts';
import { guestRules } from './rules/guests.rules.ts';
import { liveRules } from './rules/live.rules.ts';
import {
  openQuestions,
  questionOfRule,
  questionOptions,
  questionRules,
  unreadChecks,
  withAnswer,
  type QuestionId,
} from './confirm.ts';
import { worthOf } from './rules/scope.ts';
import { ASSUMED, DEPENDS, unreadRules } from './rules/unread.ts';
import type { Guest } from '../model/guests.ts';
import { currentReads } from '../model/serverFacts.ts';
import { stepOfField } from '../lib/designSteps.ts';
import { raidTroubles } from './raidControllers.ts';
import { liveCluster } from './liveCluster.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { cablingRules } from './rules/cabling.rules.ts';
import { networkRules } from './rules/network.rules.ts';
import { storageRules } from './rules/storage.rules.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type {
  Finding,
  PassedCheck,
  Rule,
  RuleContext,
  RuleHit,
  Severity,
  UnknownCheck,
} from './rules/types.ts';

export type {
  Finding,
  FindingItem,
  PassedCheck,
  Rule,
  Severity,
  UnknownCheck,
} from './rules/types.ts';

/**
 * All rules, in display order within a severity. To add a rule, append it to the matching
 * `*.rules.ts` file — it is picked up here automatically.
 */
export const registry: readonly Rule[] = [
  ...clusterRules,
  ...networkRules,
  ...cablingRules,
  ...storageRules,
  ...backupRules,
  ...guestRules,
  ...liveRules,
];

const SEVERITY_ORDER: Record<Severity, number> = { critical: 0, warning: 1, info: 2 };

/** Score penalties for open findings; accepted risks count half. */
export const PENALTY: Record<Severity, number> = { critical: 25, warning: 8, info: 0 };
/** What the read shows as broken right now says nothing about the design. */
export const SAID_BY_READ = new Set([
  'live.ceph-health',
  'live.guest-backup',
  'live.corosync-link',
]);
/** Nor does this, though it stands among the warnings: a monitor is missing while a server is replaced. */
const ONLY_NOW = new Set(['live.ceph-monitors']);
export const scored = (f: Pick<Finding, 'ruleId'>): boolean =>
  !SAID_BY_READ.has(f.ruleId) && !ONLY_NOW.has(f.ruleId);

/**
 * While a dead server is replaced, its monitor is missing until a step of that change makes the new
 * one: no fault of its own. Undefined = all rules.
 */
export const rulesDuring = (
  change: { repair?: { kind: string } | undefined } | undefined,
): readonly Rule[] | undefined =>
  change?.repair?.kind === 'server' ? registry.filter((r) => !ONLY_NOW.has(r.id)) : undefined;

/** An accepted risk costs half, in whole points, so the sum on the page adds up. */
export const acceptedPenalty = (severity: Severity): number => Math.ceil(PENALTY[severity] / 2);

export interface Evaluation {
  findings: Finding[];
  /** Rules that ran and reported nothing. */
  passed: PassedCheck[];
  /** Checks that lack a value nobody has filled in; `field` is the one. */
  unchecked: UnknownCheck[];
  /** What no server told after an import; neither a finding nor passed (v1.30). */
  unknown: UnknownCheck[];
  /** Recommendations that do not matter in this project; they count nowhere. */
  hidden: Finding[];
  /** Questions nobody has answered: each costs as much as its worst answer would. */
  questions: { open: number; points: number };
  score: number;
  counts: { critical: number; warning: number; info: number; accepted: number };
  /** Open critical/warning counts per wizard step (for step badges). */
  byStep: Record<WizardStep, { critical: number; warning: number }>;
}

export function fingerprint(severity: Severity, inputs: RuleHit['inputs']): string {
  const parts = Object.keys(inputs)
    .sort()
    .map((k) => `${k}=${String(inputs[k])}`);
  return [`severity=${severity}`, ...parts].join(';');
}

interface PortKind {
  config: ProjectConfig;
  d: Derived;
  hosts: string[];
}

/** The plan as seen by each kind of server, when they do not all have the same ports. */
function portKinds(config: ProjectConfig): PortKind[] {
  if (nodesWithOwnPorts(config).length === 0) return [];
  const kinds = new Map<string, PortKind>();
  for (const { index, hostname } of allNodes(config)) {
    const own = configForNode(config, index);
    // Port names do not matter to a check.
    const key = JSON.stringify([
      own.network.nicGroups.map(({ speed, count, rdma }) => [speed, count, rdma]),
      own.network.portLayout,
    ]);
    const kind = kinds.get(key);
    if (kind) kind.hosts.push(hostname);
    else kinds.set(key, { config: own, d: derive(own), hosts: [hostname] });
  }
  return [...kinds.values()];
}

/** A check on every kind of server: the worst answer, with the servers it is about. */
function worstOf(rule: Rule, ctx: RuleContext, kinds: PortKind[]): RuleHit | null | undefined {
  const answers = kinds.map(({ config, d, hosts }) => ({
    hit: rule.evaluate({ ...ctx, config, d, whole: ctx.config }),
    hosts,
  }));
  const hits = answers.flatMap(({ hit, hosts }) => (hit ? [{ hit, hosts }] : []));
  if (hits.length === 0) return answers.some((a) => a.hit === null) ? null : undefined;
  const worst = hits.reduce((a, b) =>
    SEVERITY_ORDER[b.hit.severity] < SEVERITY_ORDER[a.hit.severity] ? b : a,
  ).hit;
  if (hits.length === kinds.length) return worst;
  const hosts = hits.flatMap((h) => h.hosts).join(', ');
  return {
    ...worst,
    detail: `${worst.detail} ${ctx.t.network.onServers(hosts)}`,
    inputs: { ...worst.inputs, servers: hosts },
  };
}

/** A finding that names a port says whose name that is, when the servers have others for it. */
function withWhose(config: ProjectConfig, hit: RuleHit, on: (host: string) => string): RuleHit {
  if (nodesWithOwnNicNames(config).length === 0 || 'servers' in hit.inputs) return hit;
  const words = new Set(`${hit.title} ${hit.detail}`.split(/[^\w.-]+/));
  const servers = allNodes(config).map((n) => ({
    host: n.hostname,
    names: namedNics(config, n.index).map((x) => x.name),
  }));
  const said = new Set(servers.flatMap((s) => s.names).filter((name) => words.has(name)));
  if (said.size === 0) return hit;
  const theirs = servers.filter((s) => [...said].every((name) => s.names.includes(name)));
  if (theirs.length === 0 || theirs.length === servers.length) return hit;
  return { ...hit, detail: `${hit.detail} ${on(theirs.map((s) => s.host).join(', '))}` };
}

const labelOf = (entry: unknown): string | undefined =>
  entry && typeof entry === 'object' && 'label' in entry && typeof entry.label === 'string'
    ? entry.label
    : undefined;

const titleOf = (entry: unknown): string | undefined =>
  entry && typeof entry === 'object' && 'title' in entry && typeof entry.title === 'string'
    ? entry.title
    : undefined;

/** Amounts as they are written in the language: 8,5 TB in German. Addresses and versions stay. */
const inWords = (text: string, locale: Locale): string =>
  locale === 'de'
    ? text.replace(/(?<![\d.])(\d+)\.(\d+)(?=\s?(?:TB|GB|GbE|Gbit|kW|%))/g, '$1,$2')
    : text;

/**
 * What the open questions cost. An answer must never lower the score: whoever told the truth was
 * worse off than whoever left everything open (round 32). So each costs its worst answer from the
 * start, and answering keeps the score or raises it (tests/score.test.ts).
 */
function questionCost(
  config: ProjectConfig,
  unknown: readonly UnknownCheck[],
  rules: readonly Rule[],
  now: readonly Finding[],
  judge: (config: ProjectConfig, rules: readonly Rule[]) => readonly Finding[],
): Evaluation['questions'] {
  const waiting = new Set(unknown.flatMap((u) => questionOfRule(u.ruleId) ?? []));
  const open = openQuestions(config).filter((id) => waiting.has(id));
  const worst = (id: QuestionId): number => {
    const ids = questionRules(id);
    const about = rules.filter((r) => ids.includes(r.id));
    const before = penaltyOf(now.filter((f) => ids.includes(f.ruleId)));
    return Math.max(
      0,
      ...questionOptions(id).map(
        (a) => penaltyOf(judge(withAnswer(config, id, a), about)) - before,
      ),
    );
  };
  return { open: open.length, points: open.reduce((n, id) => n + worst(id), 0) };
}

/** What these findings cost together. */
export const penaltyOf = (findings: readonly Finding[]): number =>
  findings
    .filter(scored)
    .reduce((n, f) => n + (f.status === 'accepted' ? acceptedPenalty(f.severity) : PENALTY[f.severity]), 0); // prettier-ignore

export function evaluate(
  config: ProjectConfig,
  acceptances: Record<string, RiskAcceptance> = {},
  rules: readonly Rule[] = registry,
  locale: Locale = 'en',
  /** The servers as read, for the gaps on them. */
  servers: Record<string, ServerFacts> = {},
  guests: readonly Guest[] = [],
  /** VMs of the old platform that are still to move here. */
  moves: readonly Move[] = [],
  /** The cluster as it runs, for what a change takes away from it. */
  before?: ProjectConfig,
  /** Only what these answers would bring: the questions are not judged again. */
  trying = false,
): Evaluation {
  const d = derive(config);
  // What was read before a server is installed anew says nothing about how it runs.
  const live = liveCluster(currentReads(servers), d.nodeCount);
  const raid = raidTroubles(config, servers);
  const homes = guestHomes(servers);
  const kinds = portKinds(config);
  const unread = new Set(unreadRules(config));
  const t = MESSAGES[locale].rules;
  const texts: Record<string, unknown> = {
    ...t.cluster,
    ...t.network,
    ...t.storage,
    ...t.backup,
    ...t.live,
  };
  const findings: Finding[] = [];
  const passed: PassedCheck[] = [];
  const unknown: UnknownCheck[] = [];
  const unchecked: UnknownCheck[] = [];
  const hidden: Finding[] = [];
  const untold = unreadChecks(config);

  /** The words for a cluster that runs: a finding with another title is about something else. */
  const inUse = (id: string, hit: RuleHit): RuleHit => {
    const words = t.running[id];
    return words && hit.title === titleOf(texts[id]) ? { ...hit, ...words } : hit;
  };

  for (const rule of rules) {
    const ctx = { config, before, d, live, raid, guests, homes, moves, t, locale };
    const answer = rule.ports && kinds.length > 0 ? worstOf(rule, ctx, kinds) : rule.evaluate(ctx);
    const found = answer && rule.ports ? withWhose(config, answer, t.network.portNamesOf) : answer;
    const rated =
      found && isHomelab(config)
        ? { ...found, severity: homelabSeverity(rule.id, found.severity) }
        : found;
    const hit = rated && config.meta.running ? inUse(rule.id, rated) : rated;
    if (hit === undefined || unread.has(DEPENDS[rule.id] ?? '')) continue;
    if (config.meta.running && ONLY_WHEN_BUILDING.has(rule.id)) continue;
    const assumed = ASSUMED[rule.id];
    // An assumed default that was changed into a risk is the user's answer.
    if (
      (unread.has(rule.id) && (assumed ? !hit && assumed(d) : hit)) ||
      (!hit && untold.has(rule.id))
    ) {
      const field = hit?.field ?? rule.field;
      unknown.push({
        ruleId: rule.id,
        title: hit?.title ?? labelOf(texts[rule.id]) ?? rule.id,
        step: stepOfField(rule.step, field),
        ...(field ? { field } : {}),
      });
      continue;
    }
    if (!hit) {
      const label = labelOf(texts[rule.id]) ?? rule.id;
      const worth = worthOf(rule.id, config, d);
      if (worth === 'fine') passed.push({ id: rule.id, category: rule.category, label });
      else if (worth !== 'off')
        unchecked.push({
          ...{ ruleId: rule.id, title: label, field: worth.field },
          step: stepOfField(rule.step, worth.field),
        });
      continue;
    }
    const fp = fingerprint(hit.severity, hit.inputs);
    // What cannot work at all must be corrected, a recommendation needs nothing.
    const overridable = (rule.overridable ?? true) && hit.severity !== 'info';
    const acc = acceptances[rule.id];
    const accepted = overridable && acc !== undefined && acc.fingerprint === fp;
    // It comes back when what is behind it changes, or when it is more than a recommendation.
    const away = hit.severity === 'info' && config.meta.hidden?.[rule.id] === fp;
    (away ? hidden : findings).push({
      ruleId: rule.id,
      category: rule.category,
      severity: hit.severity,
      title: inWords(hit.title, locale),
      detail: inWords(hit.detail, locale),
      items: hit.items ?? [],
      step: stepOfField(rule.step, hit.field ?? rule.field),
      field: hit.field ?? rule.field,
      docs: rule.docs,
      ...(hit.server ? { server: hit.server } : {}),
      ...(hit.also?.length ? { also: hit.also } : {}),
      ...(hit.guide ? { guide: hit.guide } : {}),
      ...(rule.live && live ? { live: rule.live, readAt: live.readAt } : {}),
      overridable,
      fingerprint: fp,
      status: accepted ? 'accepted' : 'open',
      acceptance: accepted
        ? {
            ...{ reason: acc.reason, acceptedAt: acc.acceptedAt },
            ...(acc.by ? { by: acc.by } : {}),
            ...(acc.review ? { review: acc.review } : {}),
          }
        : undefined,
      // A recommendation needs none. Milder in a homelab, it needs no acceptance either; back in
      // production the old one counts again.
      acceptanceVoided:
        hit.severity !== 'info' &&
        acc !== undefined &&
        !accepted &&
        hit.severity === found?.severity,
    });
  }

  // Where to begin comes first.
  findings.sort(byImportance);
  hidden.sort(byImportance);

  const counts = { critical: 0, warning: 0, info: 0, accepted: 0 };
  const byStep: Evaluation['byStep'] = {
    servers: { critical: 0, warning: 0 },
    cluster: { critical: 0, warning: 0 },
    network: { critical: 0, warning: 0 },
    storage: { critical: 0, warning: 0 },
    backup: { critical: 0, warning: 0 },
    rooms: { critical: 0, warning: 0 },
    operations: { critical: 0, warning: 0 },
  };
  for (const f of findings) {
    if (f.status === 'accepted') {
      counts.accepted++;
      continue;
    }
    counts[f.severity]++;
    if (f.severity !== 'info') byStep[f.step][f.severity]++;
  }
  const questions =
    trying || unknown.length === 0
      ? { open: 0, points: 0 }
      : questionCost(config, unknown, rules, findings, (c, some) => evaluate(c, acceptances, some, locale, servers, guests, moves, before, true).findings); // prettier-ignore

  return {
    findings,
    passed,
    unchecked,
    unknown,
    hidden,
    questions,
    score: Math.max(0, Math.round(100 - penaltyOf(findings) - questions.points)),
    counts,
    byStep,
  };
}

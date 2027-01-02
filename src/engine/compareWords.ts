// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isOpenWarning } from './designCheck.ts';
import { checkOf } from './designCheck.ts';
import { stillToCome } from './moves.ts';
import { hasBackup } from '../model/backupTargets.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { formatEuro, licensing } from '../model/licensing.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import { formatTb } from './cephCapacity.ts';
import { computeSizing, formatGb } from './computeSizing.ts';
import { openQuestions, type QuestionId } from './confirm.ts';
import { failureOptions, simulateFailure } from './failures.ts';
import { planNetwork } from './networkGenerator.ts';
import type { Severity } from './switchFailure.ts';
import { mainSpace } from './storageCapacity.ts';
import { backupLabel } from '../model/labels.ts';

/**
 * What the differences between two projects mean, in words (Projects page, round 3): what speaks
 * for one or the other, what is just different, and which problems only one of them has. It says
 * nothing about what one of them does not tell, or what nobody confirmed. Pure.
 */

export interface InWords {
  /** Sentences whose subject is the first or the second project. */
  forA: string[];
  forB: string[];
  /** Neither better nor worse. */
  other: string[];
  /** Critical findings and warnings that only one has. */
  problemsA: Problem[];
  problemsB: Problem[];
}
export interface Problem {
  id: string;
  severity: Severity;
  title: string;
}

/** Failures that mean the same in every plan. */
const FAILURES = ['server', 'switch', 'disk', 'site'] as const;
type Failure = (typeof FAILURES)[number];

interface Side {
  config: ProjectConfig;
  servers: number;
  /** Servers that may fail with the majority left. */
  tolerated: number;
  /** Whether everything keeps running; missing = there is no such part, or it is not confirmed. */
  survives: Partial<Record<Failure, boolean>>;
  /** Null = not given. */
  spaceTb: number | null;
  ramGb: number | null;
  vcpus: number | null;
  guests: number;
  problems: Map<string, Problem>;
  confirmed: (id: QuestionId) => boolean;
}

function sideOf(p: ProjectData, locale: Locale): Side {
  const { config } = p;
  const plan = planNetwork(config);
  const open = new Set(openQuestions(config));
  const confirmed = (id: QuestionId) => !open.has(id);
  const survives: Side['survives'] = {};
  for (const { scenario } of failureOptions(config, plan)) {
    const kind = FAILURES.find((k) => k === scenario.kind);
    if (!kind || (kind === 'switch' && !confirmed('switches'))) continue;
    if (kind === 'disk' && !confirmed('bootDisk')) continue;
    // Of several switches or disks, the worst counts.
    const { verdict } = simulateFailure(config, plan, scenario, locale);
    survives[kind] = (survives[kind] ?? true) && verdict !== 'outage';
  }
  const room = computeSizing(config).guestRoom;
  const { findings } = checkOf(p, locale);
  return {
    config,
    servers: plan.derived.nodeCount,
    tolerated: plan.derived.toleratedNodeFailures,
    survives,
    spaceTb: mainSpace(config)?.usableTb || null,
    ramGb: room.ramGb,
    vcpus: room.vcpus,
    guests: p.guests.length + stillToCome(p.moves ?? [], new Set(p.guests.map((g) => g.id))).length, // prettier-ignore
    problems: new Map(
      findings
        .filter((f) => isOpenWarning(f))
        .map((f) => [f.ruleId, { id: f.ruleId, severity: f.severity, title: f.title }]),
    ),
    confirmed,
  };
}

/** Whether the guests of a failed server come back with everything; null = they do not move. */
function keepsAll({ servers, config }: Side): boolean | null {
  const { primary } = config.storage;
  if (servers < 2 || primary === 'local') return null;
  return primary !== 'zfs-replication';
}

export function compareInWords(a: ProjectData, b: ProjectData, locale: Locale = 'en'): InWords {
  const M = MESSAGES[locale];
  const t = M.projects.compareView.words;
  const [x, y] = [sideOf(a, locale), sideOf(b, locale)];
  const out: InWords = { forA: [], forB: [], other: [], problemsA: [], problemsB: [] };

  /** `say` gets the better and the worse value, and is said of the better one. */
  const better = <T>(va: T, vb: T, order: number, say: (better: T, worse: T) => string) => {
    if (order > 0) out.forA.push(say(va, vb));
    else if (order < 0) out.forB.push(say(vb, va));
  };
  /** `least`: a smaller part of the larger value is no difference worth a sentence. */
  const more = (
    va: number | null,
    vb: number | null,
    say: (better: number, worse: number) => string,
    least = 0,
  ) => {
    if (va === null || vb === null) return;
    if (Math.abs(va - vb) <= least * Math.max(va, vb)) return;
    better(va, vb, va - vb, say);
  };
  const has = (va: boolean, vb: boolean, say: string) =>
    better(va, vb, Number(va) - Number(vb), () => say);

  // What still runs when something fails.
  // A single server has no majority to keep.
  if (x.servers > 1 && y.servers > 1) more(x.tolerated, y.tolerated, t.quorum);
  for (const k of FAILURES) {
    const [sa, sb] = [x.survives[k], y.survives[k]];
    if (sa !== undefined && sb !== undefined) has(sa, sb, t.survives[k]);
  }
  // Replication copies every few minutes, Ceph and a shared storage have no older copy.
  const [ka, kb] = [keepsAll(x), keepsAll(y)];
  if (ka !== null && kb !== null) has(ka, kb, t.keepsAll);
  const { cluster: ca, backup: ba, meta: ma } = x.config;
  const { cluster: cb, backup: bb, meta: mb } = y.config;
  has(ca.haRequired, cb.haRequired, t.ha);
  const both = hasBackup(x.config) && hasBackup(y.config);
  has(hasBackup(x.config), hasBackup(y.config), t.backup);
  if (both)
    if (x.confirmed('offsite') && y.confirmed('offsite'))
      has(ba.offsiteCopy, bb.offsiteCopy, t.offsite);

  // How much fits.
  const num = M.common.num;
  more(x.spaceTb, y.spaceTb, (m, l) => t.space(num(formatTb(m)), num(formatTb(l))), 0.01);
  more(x.ramGb, y.ramGb, (m, l) => t.ram(num(formatGb(m)), num(formatGb(l))), 0.01);
  more(x.vcpus, y.vcpus, t.vcpus);
  more(ma.pveVersion, mb.pveVersion, t.pve);

  // Cheaper only says something about the same kind of subscription.
  const [la, lb] = [licensing(x.config), licensing(y.config)];
  if (la.perYear !== lb.perYear) {
    const same = la.pve.choice === lb.pve.choice && la.pbs?.choice === lb.pbs?.choice;
    const euro = (n: number) => formatEuro(n, locale);
    if (same) more(-la.perYear, -lb.perYear, (m, l) => t.cheaper(euro(-m), euro(-l)));
    else out.other.push(t.cost(euro(la.perYear), euro(lb.perYear)));
  }

  if (x.servers !== y.servers) out.other.unshift(t.servers(x.servers, y.servers));
  const { primaryStorage, backupSolution } = M.common.labels;
  const [pa, pb] = [x.config.storage.primary, y.config.storage.primary];
  if (pa !== pb) out.other.push(t.storage(primaryStorage[pa], primaryStorage[pb]));
  const [wa, wb] = [backupLabel(x.config, backupSolution), backupLabel(y.config, backupSolution)];
  if (both && wa !== wb) out.other.push(t.backupWith(wa, wb));
  if (x.guests !== y.guests) out.other.push(t.guests(x.guests, y.guests));

  const only = (mine: Side, theirs: Side) =>
    [...mine.problems.values()]
      .filter((p) => !theirs.problems.has(p.id))
      .sort((p, q) => Number(q.severity === 'critical') - Number(p.severity === 'critical'));
  out.problemsA = only(x, y);
  out.problemsB = only(y, x);
  return out;
}

/** Guests that came and went between an older version of a project and a newer one. */
export function guestChanges(before: ProjectData, after: ProjectData) {
  const name = (g: ProjectData['guests'][number]) => `${g.name} (${g.id})`;
  const ids = (p: ProjectData) => new Set(p.guests.map((g) => g.id));
  const [old, now] = [ids(before), ids(after)];
  return {
    added: after.guests.filter((g) => !old.has(g.id)).map(name),
    removed: before.guests.filter((g) => !now.has(g.id)).map(name),
  };
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { selfBackup } from '../selfBackup.ts';
import type { Route, WizardStep } from '../../lib/routes.ts';
import { unfinished } from '../../lib/unfinished.ts';
import { neverDone, tasksOf } from '../../lib/routines.ts';
import { TEXT_DATES } from '../../i18n/dates.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { onceSteps } from '../../lib/handover.ts';
import type { OpenPointNote } from '../../model/schema.ts';
import { isDone, isTest } from '../deploymentPlan.ts';
import { SAID_BY_READ, type Finding } from '../rulesEngine.ts';
import type { Context } from './context.ts';
import { brokenNow, differences, nobodyHears } from './state.ts';

/**
 * What is open when an installation is handed over, each with who sees to it and until when. The
 * record prints them, the page asks for the two that are missing: one list, so that both say the
 * same. Pure.
 */
export interface OpenPoint {
  /** Stays the same while the matter does, also when a number in its text changes. */
  key: string;
  kind: 'change' | 'broken' | 'missing' | 'nobody' | 'test' | 'warning' | 'accepted' | 'step' | 'own' | 'unchecked'; // prettier-ignore
  text: string;
  who: string;
  until: string | null;
  finding?: Finding;
  /** Where it is settled: a field of the design, or a page. */
  at?: { step: WizardStep; field?: string } | Route;
}

/** Those that need somebody and a day; a warning is resolved or accepted, a step is done. */
export const NEEDS_SOMEBODY: ReadonlySet<OpenPoint['kind']> = new Set(['change', 'broken', 'missing', 'nobody', 'test', 'own', 'unchecked']); // prettier-ignore
/** Somebody sees to it until a day that is still to come. */
export const isSeenTo = (p: Pick<OpenPoint, 'who' | 'until'>, today: string): boolean =>
  p.who !== '' && p.until !== null && p.until >= today;

/** Its text without what changes from read to read: how full, how long ago. */
/** Any address in it, or the words that stand for one in a paper. */
const ADDRESSES = new RegExp(`\\d{1,3}(?:\\.\\d{1,3}){3}(?:/\\d+)?(?:, \\d{1,3}(?:\\.\\d{1,3}){3}(?:/\\d+)?)*|${[...Object.values(MESSAGES).map((m) => m.engine.report.state.anAddress)].join('|')}`, 'g'); // prettier-ignore
export const pointKey = (kind: string, text: string): string =>
  oldKey(kind, text.replace(ADDRESSES, '@'));
/** As it was kept before 2027. */
const oldKey = (kind: string, text: string): string =>
  `${kind}:${text.replace(/\d+([.,]\d+)?(?=\s?(%|[KMGT]i?B\b|\p{L}+ ago|hour|day|year|Stunde|Tag|Jahr))/gu, '#')}`.slice(0, 200); // prettier-ignore

/** What StrataProx asks for when the record is signed, and nobody has confirmed as kept elsewhere. */
function notAway({
  project,
  config,
  plan,
  running,
}: Context): ('sheet' | 'file' | 'oldFile' | 'notes' | 'key' | 'self' | 'rehearsal')[] {
  // prettier-ignore
  const ready = project.ready ?? {};
  if (!running) return [];
  const all = ['sheet', 'file', 'notes', ...(plan.derived.usesPbs && config.backup.encrypt ? ['key' as const] : [])] as const; // prettier-ignore
  const old = ready.file !== undefined && Date.parse(config.meta.updatedAt) > Date.parse(ready.file); // prettier-ignore
  const self = selfBackup();
  return [
    ...all.flatMap((x) => (!ready[x] ? [x] : x === 'file' && old ? ['oldFile' as const] : [])),
    // Without it, whoever has lost StrataProx finds on the sheet a backup to restore that is none.
    // The first one is still to come: there is none elsewhere either.
    ...(self && self !== 'ok' ? ['self' as const] : []),
    ...(plan.derived.hasBackup && !ready.rehearsal ? ['rehearsal' as const] : []),
  ];
}
/** Routines whose turn has come and that nobody has done once. */
const waiting = (c: Context) =>
  !c.running
    ? []
    : // In the order of the plan, not by their day: a row must not go away while somebody fills it in.
      inPlan(c, neverDone(tasksOf(c.project, c.deployment().operate), c.project.checklistState).map((x) => x.step)); // prettier-ignore
const inPlan = <T extends { key: string }>(c: Context, steps: T[]): T[] => {
  const at = new Map(c.deployment().operate.map((s, i) => [s.key, i]));
  return steps.toSorted((a, b) => (at.get(a.key) ?? Infinity) - (at.get(b.key) ?? Infinity));
};

/** What stood behind the line about the DNS server until January 2027, also where no script is. */
const WITH_SCRIPT = ['. The setup script changes it', '. Das Einrichtungsskript ändert es'];

/** Where these are looked at, when a point says nothing of its own. */
const PAGE: Partial<Record<OpenPoint['kind'], OpenPoint['at']>> = {
  broken: { view: 'operation' },
  missing: { view: 'operation' },
  change: { view: 'change' },
  own: { view: 'tasks' },
};

export function openPoints(c: Context, now: number): OpenPoint[] {
  const { project, evaluation, locale } = c;
  const { handover: t, state: s } = MESSAGES[locale].engine.report;
  const notes = project.handover?.points ?? {};
  const out: OpenPoint[] = [];
  const add = (
    kind: OpenPoint['kind'],
    text: string,
    /** `full`: the text that says which point it is, where a short paper words it in another way. */
    own: Partial<OpenPointNote> & {
      id?: string;
      at?: OpenPoint['at'];
      finding?: Finding;
      full?: string;
    } = {},
  ) => {
    // prettier-ignore
    const key = own.id ? `${kind}:${own.id}`.slice(0, 200) : pointKey(kind, own.full ?? text);
    const note = notes[key] ?? (own.id ? undefined : (notes[oldKey(kind, text)] ?? WITH_SCRIPT.map((x) => notes[`${key}${x}`]).find(Boolean))); // prettier-ignore
    if (note?.settled || out.some((o) => o.key === key)) return;
    const at = own.at ?? (own.finding ? { step: own.finding.step, ...(own.finding.field && { field: own.finding.field }) } : PAGE[kind]); // prettier-ignore
    out.push({ ...(at && { at }), key, kind, text, who: note?.who || own.who || '', until: note?.until ?? own.until ?? null, ...(own.finding && { finding: own.finding }) }); // prettier-ignore
  };
  const day = (at: string) =>
    new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(new Date(at));

  // Nobody sees on the servers' side that these belong to something that was given up.
  for (const u of unfinished(project))
    switch (u.kind) {
      case 'strays':
        add('broken', MESSAGES[locale].home.open.strays(u.strays.guests.length, u.strays.host));
        break;
      case 'leaves':
        add('change', t.leaves(u.host), { id: 'leaves' });
        break;
      case 'left':
        add('change', t.changeLeft(u.entry.name, day(u.entry.finishedAt), u.entry.left, (u.entry.steps ?? []).join('; ')), { id: u.entry.startedAt }); // prettier-ignore
        break;
      case 'undone':
        add('change', t.changeUndone(u.entry.name, day(u.entry.finishedAt), u.entry.steps.join('; ')), { id: u.entry.startedAt }); // prettier-ignore
        break;
    }
  const points = evaluation.findings.filter(
    (f) => f.status === 'accepted' || f.severity !== 'info',
  );
  const known = points.map((f) => f.title);
  for (const x of brokenNow(c, now)) if (!known.some((k) => x.startsWith(k))) add('broken', x);
  for (const { text, what } of differences(c))
    if (!known.some((k) => text.startsWith(k))) {
      // The servers it is about change, such as when one leaves: who sees to it does not (round 27).
      const before = Object.entries(notes).find(([k]) => k.startsWith('missing:') && k.endsWith(pointKey('', what).slice(1))); // prettier-ignore
      add('missing', text, {
        full: what,
        who: before?.[1].who ?? '',
        until: before?.[1].until ?? null,
      });
    }
  if (nobodyHears(c))
    add('nobody', s.nobodyHears, { at: { step: 'operations', field: 'notifications.channel' } });
  if (c.running && !c.config.network.router)
    add('missing', t.router, { id: 'router', at: { step: 'network', field: 'network.router' } });
  // Only a tip in the design check, but for whoever takes it over it decides what a dead server means.
  const haOff = evaluation.findings.find(
    (f) => f.ruleId === 'cluster.ha-off' && f.status === 'open',
  );
  // As a warning it stands among those: not twice (round 32).
  if (c.running && haOff?.severity === 'info') add('missing', haOff.title, { id: 'ha-off', at: { step: 'cluster', field: 'cluster.haRequired' } }); // prettier-ignore
  for (const x of notAway(c)) add('missing', x === 'oldFile' ? t.oldFile : x === 'self' || x === 'rehearsal' ? t[x] : t.notAway(t.away[x]), { id: `away:${x === 'oldFile' ? 'file' : x}`, at: x === 'self' ? { view: 'backups' } : { view: 'loss' } }); // prettier-ignore
  for (const x of waiting(c))
    add('missing', t.neverDone(x.title), { id: `never:${x.key}`, at: { view: 'tasks' } });
  const tests = c.deployment().verify.filter(isTest);
  for (const x of tests)
    if (
      project.testResults?.[x.key] &&
      project.testResults[x.key]!.result !== 'passed' &&
      !isDone(project.checklistState, x.key)
    ) {
      // prettier-ignore
      const { result, note } = project.testResults[x.key]!;
      add('test', `${(result === 'skipped' ? t.testSkipped : t.testFailed)(x.title)}${note.trim() ? `. ${note.trim()}` : ''}`, { id: x.key }); // prettier-ignore
    }
  // What the read says already stands above, with the names.
  for (const f of points)
    if (f.status !== 'accepted' && !SAID_BY_READ.has(f.ruleId))
      add(
        'warning',
        `${f.title}${itemNames(f)}${f.severity === 'critical' ? `. ${f.detail}` : ''}`,
        // Who sees to it was written down where it stood before.
        { id: f.ruleId, finding: f, ...(f === haOff && { who: notes['missing:ha-off']?.who ?? '', until: notes['missing:ha-off']?.until ?? null }) }, // prettier-ignore
      );
  for (const f of points)
    if (f.status === 'accepted')
      // Whoever decided it stands for it, and looks at it again on the day they chose.
      add('accepted', `${f.title}${itemNames(f)}`, { id: f.ruleId, finding: f, who: f.acceptance?.by || notes[`warning:${f.ruleId}`]?.who || '', until: f.acceptance?.review ?? notes[`warning:${f.ruleId}`]?.until ?? null }); // prettier-ignore
  if (!c.imported)
    for (const x of onceSteps(c.deployment()))
      if (!isDone(project.checklistState, x.key)) add('step', x.title, { id: x.key });
  for (const u of evaluation.unchecked)
    add('unchecked', u.title, { at: { step: u.step, ...(u.field && { field: u.field }) } });
  // What somebody has written down as a task of its own, once: it has a name and a day already.
  for (const o of c.config.operations.own ?? [])
    if (o.every === null && !isDone(project.checklistState, o.id) && !project.routinesDone?.[o.id])
      add('own', o.title, { id: o.id, who: o.who || notes[`step:${o.id}`]?.who || '', until: o.start ?? notes[`step:${o.id}`]?.until ?? null }); // prettier-ignore
  return out;
}

/** `: a, b, c`: what a finding is about, where its title only counts. */
export const itemNames = (f: Finding): string =>
  f.items.length > 0 ? `: ${f.items.slice(0, 6).map((i) => i.name).join(', ')}${f.items.length > 6 ? ' …' : ''}` : ''; // prettier-ignore

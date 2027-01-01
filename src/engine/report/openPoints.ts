import { TEXT_DATES } from '../../i18n/dates.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { onceSteps } from '../../lib/handover.ts';
import type { OpenPointNote } from '../../model/schema.ts';
import { isUndone } from '../changeLog.ts';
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
  kind: 'change' | 'broken' | 'missing' | 'nobody' | 'test' | 'warning' | 'accepted' | 'step' | 'unchecked'; // prettier-ignore
  text: string;
  who: string;
  until: string | null;
  finding?: Finding;
}

/** Those that need somebody and a day; a warning is resolved or accepted, a step is done. */
export const NEEDS_SOMEBODY: ReadonlySet<OpenPoint['kind']> = new Set(['change', 'broken', 'missing', 'nobody', 'test', 'unchecked']); // prettier-ignore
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

/** What stood behind the line about the DNS server until January 2027, also where no script is. */
const WITH_SCRIPT = ['. The setup script changes it', '. Das Einrichtungsskript ändert es'];

export function openPoints(c: Context, now: number): OpenPoint[] {
  const { project, evaluation, locale } = c;
  const { handover: t, state: s } = MESSAGES[locale].engine.report;
  const notes = project.handover?.points ?? {};
  const out: OpenPoint[] = [];
  const add = (
    kind: OpenPoint['kind'],
    text: string,
    /** `full`: the text that says which point it is, where a short paper words it in another way. */
    own: Partial<OpenPointNote> & { id?: string; finding?: Finding; full?: string } = {},
  ) => {
    // prettier-ignore
    const key = own.id ? `${kind}:${own.id}`.slice(0, 200) : pointKey(kind, own.full ?? text);
    const note = notes[key] ?? (own.id ? undefined : (notes[oldKey(kind, text)] ?? WITH_SCRIPT.map((x) => notes[`${key}${x}`]).find(Boolean))); // prettier-ignore
    if (note?.settled || out.some((o) => o.key === key)) return;
    out.push({ key, kind, text, who: note?.who || own.who || '', until: note?.until ?? own.until ?? null, ...(own.finding && { finding: own.finding }) }); // prettier-ignore
  };
  const day = (at: string) =>
    new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'medium' }).format(new Date(at));

  // Nobody sees on the servers' side that these belong to something that was given up.
  for (const h of project.history ?? [])
    if (h.left) add('change', t.changeLeft(h.name, day(h.finishedAt), h.left, (h.steps ?? []).join('; ')), { id: h.startedAt }); // prettier-ignore
  for (const h of project.history ?? [])
    if (isUndone(h)) add('change', t.changeUndone(h.name, day(h.finishedAt), h.steps!.join('; ')), { id: h.startedAt }); // prettier-ignore
  const points = evaluation.findings.filter(
    (f) => f.status === 'accepted' || f.severity !== 'info',
  );
  const known = points.map((f) => f.title);
  for (const x of brokenNow(c, now)) if (!known.some((k) => x.startsWith(k))) add('broken', x);
  for (const { text, full } of differences(c))
    if (!known.some((k) => text.startsWith(k))) add('missing', text, { full });
  if (nobodyHears(c)) add('nobody', s.nobodyHears);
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
        { id: f.ruleId, finding: f },
      );
  for (const f of points)
    if (f.status === 'accepted')
      // Whoever decided it stands for it, and looks at it again on the day they chose.
      add('accepted', `${f.title}${itemNames(f)}`, { id: f.ruleId, finding: f, who: f.acceptance?.by || notes[`warning:${f.ruleId}`]?.who || '', until: f.acceptance?.review ?? notes[`warning:${f.ruleId}`]?.until ?? null }); // prettier-ignore
  if (!c.imported)
    for (const x of onceSteps(c.deployment()))
      if (!isDone(project.checklistState, x.key)) add('step', x.title, { id: x.key });
  for (const u of evaluation.unchecked) add('unchecked', u.title);
  // What somebody has written down as a task of its own, once: it has a name and a day already.
  for (const o of c.config.operations.own ?? [])
    if (o.every === null && !isDone(project.checklistState, o.id) && !project.routinesDone?.[o.id])
      add('step', o.title, { id: o.id, who: o.who, until: o.start });
  return out;
}

/** `: a, b, c`: what a finding is about, where its title only counts. */
export const itemNames = (f: Finding): string =>
  f.items.length > 0 ? `: ${f.items.slice(0, 6).map((i) => i.name).join(', ')}${f.items.length > 6 ? ' …' : ''}` : ''; // prettier-ignore

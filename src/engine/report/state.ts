import { unreadNodes } from '../../lib/onlineNow.ts';
import { leftKey } from '../changeLog.ts';
import { haMissing, liveGuests } from '../guestCompare.ts';
import { TEXT_DATES } from '../../i18n/dates.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { liveWarnings, operationOf, problemsOf } from '../../lib/operation.ts';
import { waitingChanges } from '../../lib/pausedChange.ts';
import { lastFinished } from '../../model/schema.ts';
import { currentReads } from '../../model/serverFacts.ts';
import { hearsFailures, targetsOf } from '../notifications.ts';
import { verifyServers } from '../verifyServers.ts';
import { heading, list, note, text, type Context } from './context.ts';
import type { Block } from './model.ts';

/**
 * What is not as the rest of a document says: broken things, what the design has and no server,
 * and a change that is under way. It stands first, so that nobody signs or relies on a paper that
 * tells how it should be. Pure.
 */

/** So many are named; of the short papers fewer. */
const NAMED = { page: 8, overview: 8, emergency: 8, design: 15, full: 15 } as const;

const ADDRESS = /\d+(?:\.\d+){3}(?:\/\d+)?/;
const readsOf = ({ project }: Context) => currentReads(project.servers ?? {});
const newest = (c: Context): number =>
  Math.max(0, ...Object.values(readsOf(c)).map((f) => Date.parse(f.collectedAt) || 0));

/** What is broken or missing right now, as the page “Today” says it. */
export function brokenNow(c: Context, now: number): string[] {
  if (!c.running || newest(c) === 0) return [];
  const { project, config, locale } = c;
  // The text of a line can hold a command; a paper has no button for it.
  return [
    ...problemsOf(operationOf({ ...project, config, change: undefined }, now, locale)).map((l) =>
      l.text.replace(/ `[^`]+`$/, ''),
    ),
    // Worn disks and the like: the page shows them in the same place.
    ...liveWarnings(c.evaluation.findings).map(
      (f) =>
        `${f.title}${
          f.items.length > 0
            ? `: ${f.items
                .slice(0, 6)
                .map((i) => i.name)
                .join(', ')}`
            : ''
        }`,
    ),
  ];
}

/** Messages about failures are sent, and nobody is entered who gets them. */
export const nobodyHears = ({ config, running }: Context): boolean => {
  const heard = targetsOf(config).filter(hearsFailures);
  return running && !heard.some((t) => t.kind !== 'smtp' || t.to.length > 0);
};

/** What the design has and the servers do not, one line per matter with the servers it is about. */
export const notOnServers = (c: Context): string[] => differences(c).map((d) => d.text);

/** The same with the key of each: its text with the addresses, which a short paper does not show. */
export function differences(c: Context): { text: string; full: string; what: string }[] {
  if (!c.running || newest(c) === 0) return [];
  const v = verifyServers(c.config, c.plan, readsOf(c), c.locale, { newer: unreadNodes({ config: c.config, servers: c.project.servers ?? {}, history: c.project.history }) }); // prettier-ignore
  // The same on several servers is one line, also where each has an address of its own.
  const by = new Map<string, { hosts: string[]; texts: string[]; dns: boolean }>();
  const add = (line: string, host?: string, dns = false) => {
    const key = line.replace(ADDRESS, '#');
    const { hosts, texts } = by.get(key) ?? { hosts: [] as string[], texts: [] as string[] };
    by.set(key, {
      hosts: host && !hosts.includes(host) ? [...hosts, host] : hosts,
      texts: [...texts, line],
      dns,
    });
  };
  for (const l of v.cluster) if (l.state === 'fail') add(l.text);
  for (const s of v.servers)
    for (const l of s.lines) if (l.state === 'fail') add(l.text, s.node.hostname, l.go?.field === 'network.addressing.dnsServer'); // prettier-ignore
  const live = liveGuests(readsOf(c), c.config.cluster.nodeCount)?.guests ?? [];
  const noHa = haMissing(c.project.guests ?? [], live);
  if (noHa.length > 0) add(MESSAGES[c.locale].engine.verify.haMissing(noHa.join(', ')));
  return [...by.values()].map(({ hosts, texts, dns }) => {
    const t = MESSAGES[c.locale].engine.report.state;
    const where = hosts.length > 0 ? `${hosts.join(', ')}: ` : '';
    const planned = [...new Set(texts.map((x) => ADDRESS.exec(x)?.[0] ?? ''))].join(', ');
    const full = `${where}${texts[0]!.replace(ADDRESS, planned)}`;
    // For the customer and whoever decides there is no address on the paper.
    const short = c.level === 'overview' || c.level === 'page';
    const text = !short ? full : `${where}${dns ? t.dnsOther : texts[0]!.replace(ADDRESS, t.anAddress)}`; // prettier-ignore
    return { text, full, what: full.slice(where.length) };
  });
}

/** What a failure is worked out with and the servers do not have: parts of the design that are not there. */
export function plannedOnly(c: Context): Block[] {
  // That a guest is not under HA yet changes what happens: that is said where the server fails.
  const ha = MESSAGES[c.locale].engine.verify.haMissing('').trim();
  const missing = notOnServers(c).filter((x) => !x.startsWith(ha));
  if (missing.length === 0) return [];
  const t = MESSAGES[c.locale].engine.report;
  // One more line is shorter than the hint that there is one.
  const some = missing.length <= PLANNED_ONLY + 2 ? missing : missing.slice(0, PLANNED_ONLY);
  const more = missing.length - some.length;
  return [note(t.failures.planned([...some, ...(more > 0 ? [t.state.more(more)] : [])].join('; ')))]; // prettier-ignore
}
const PLANNED_ONLY = 4;

/** Why this paper is not how the cluster is: an open change, an older state, a read from before. */
export function stateNotes(c: Context): Block[] {
  const t = MESSAGES[c.locale].engine.report.state;
  const { change, history } = c.project;
  const day = (at: number | string) =>
    new Intl.DateTimeFormat(TEXT_DATES[c.locale], { dateStyle: 'medium' }).format(new Date(at));
  const last = lastFinished(history);
  const read = newest(c);
  return [
    ...(c.config.meta.kept ? [note(t.kept(day(c.config.meta.updatedAt)))] : []),
    ...(change ? [note(t.open(change.name, day(change.startedAt)))] : []),
    // Given up, and part of it is on the servers: nobody sees there what it belongs to.
    ...(history ?? [])
      .filter((h) => h.left && !c.project.handover?.points?.[leftKey(h)]?.settled)
      .map((h) => note(MESSAGES[c.locale].engine.report.handover.changeLeft(h.name, day(h.finishedAt), h.left!, (h.steps ?? []).join('; ')))), // prettier-ignore
    ...waitingChanges(change).map((w) => note(t.waits(w.change.name, day(w.change.startedAt)))),
    ...(last && read > 0 && Date.parse(last.finishedAt) > read
      ? [note(t.readBefore(last.name, day(read)))]
      : []),
    // Also the one before, as long as nobody has read the servers since.
    ...(history ?? [])
      .filter(
        (h) =>
          h.open > 0 &&
          h.left === undefined &&
          !c.project.handover?.points?.[leftKey(h)]?.settled &&
          (h === last || Date.parse(h.finishedAt) > read),
      ) // prettier-ignore
      .map((h) => note(t.leftOpen(h.name, h.open, (h.steps ?? []).join('; ')))),
  ];
}

export function state(c: Context, now: number): Block[] {
  if (!c.running) return [];
  const t = MESSAGES[c.locale].engine.report.state;
  const max = NAMED[c.level];
  const some = (lines: string[]) =>
    // One or two more take no more room than the line that says so.
    lines.length > max + 2 ? [...lines.slice(0, max), t.more(lines.length - max)] : lines;
  const broken = brokenNow(c, now);
  // What the design check calls critical stops nothing today, but nobody may learn of it too late.
  const critical = c.evaluation.findings.filter((f) => f.severity === 'critical' && f.status === 'open' && !broken.some((x) => x.startsWith(f.title))).map((f) => `${f.title}. ${f.detail}`); // prettier-ignore
  const missing = c.level === 'emergency' ? [] : notOnServers(c);
  const out: Block[] = [
    ...stateNotes(c),
    ...(broken.length > 0 ? [heading(2, t.broken), list(some(broken))] : []),
    // Worked out from the design, and no read has seen it: it does not stand under what is broken.
    ...(critical.length > 0 ? [heading(2, t.critical), list(some(critical))] : []),
    ...(missing.length > 0
      ? [heading(2, t.missing), text(t.missingText), list(some(missing))]
      : []),
    // It helps nobody who stands before a broken server.
    ...(c.level !== 'emergency' && nobodyHears(c) ? [note(t.nobodyHears)] : []),
  ];
  return out;
}

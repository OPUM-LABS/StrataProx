// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../src/i18n/messages.ts';
import type { Locale } from '../src/i18n/types.ts';
import type { NightReport } from '../src/lib/nightly.ts';
import type { ServiceServer } from '../src/lib/serviceTypes.ts';

/** What StrataProx says after the nightly read, the same by email and by every other way. Pure. */

export type Night = NightReport & { id: string };

export interface Report {
  /** What it tells, so that the next one can leave it out. */
  keys: string[];
  /** How much is wrong or due, in one line without a name. */
  subject: string;
  body: string;
  /** Something is wrong, not only due. */
  wrong: boolean;
  counts: { problems: number; due: number; ready: number };
}

export function nightReport(
  locale: Locale,
  servers: readonly ServiceServer[],
  projects: readonly Night[],
  /** Before the name of a project: whose it is; '' = not said. */
  whose: (p: Night) => string = () => '',
): Report {
  const M = MESSAGES[locale].service;
  const t = M.mail.text;
  const failed = servers.flatMap((x) => {
    const name = x.last?.name || x.address;
    if (x.error)
      return [{ key: `read:${x.id}:${x.error.kind}`, text: `${name}: ${M.reading.kinds[x.error.kind]}` }]; // prettier-ignore
    return x.last?.failed
      ? [{ key: `part:${x.id}`, text: `${name}: ${M.reading.someFailed(x.last.failed)}` }]
      : [];
  });
  const list = (title: string, items: string[]) => {
    const said = items.filter(Boolean).map((i) => `- ${i}`);
    return said.length > 0 ? [`${title}\n${said.join('\n')}`] : [];
  };
  const texts = (items: { text: string }[]) => items.map((i) => i.text);
  const parts = projects.flatMap((p) => {
    const inside = [
      ...list(t.problems, texts(p.problems)),
      ...list(t.due, texts(p.due)),
      ...list(t.stalled, texts(p.stalled)),
      ...list(t.ready, texts(p.ready)),
      ...list(t.done, p.done),
    ];
    const name = [whose(p), p.project].filter(Boolean).join(' · ');
    return [`== ${name} ==`, ...(inside.length > 0 ? inside : [t.well])];
  });
  const count = (of: 'problems' | 'due' | 'ready') => projects.reduce((n, p) => n + p[of].length, 0); // prettier-ignore
  const counts = { problems: failed.length + count('problems'), due: count('due'), ready: count('ready') }; // prettier-ignore
  return {
    keys: [
      ...failed.map((f) => f.key),
      ...projects.flatMap((p) =>
        [...p.problems, ...p.due, ...p.stalled, ...p.ready].map((i) => `${p.id}:${i.key}`),
      ),
    ],
    subject: t.subject(counts.problems, counts.due, counts.ready),
    body: `${[...list(t.unread, texts(failed)), ...parts, t.end].join('\n\n')}\n`,
    wrong: counts.problems > 0,
    counts,
  };
}

/** Whether there is anything to tell since `seen`. */
export const hasNews = (
  { keys }: Report,
  when: 'new' | 'always',
  seen: ReadonlySet<string>,
): boolean => when === 'always' || keys.some((k) => !seen.has(k));

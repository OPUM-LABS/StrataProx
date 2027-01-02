// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { TEXT_DATES } from '../../i18n/dates.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import type { Locale } from '../../i18n/types.ts';
import type { ProjectConfig, ReportChapter, ReportLevel } from '../../model/schema.ts';
import type { ServerFacts } from '../../model/serverFacts.ts';
import type { QuestionId } from '../confirm.ts';
import type { DeploymentPlan } from '../deploymentPlan.ts';
import type { LiveCluster } from '../liveCluster.ts';
import type { ExportProject } from '../markdownExport.ts';
import type { NetworkPlan } from '../networkGenerator.ts';
import { allNodes } from '../networkRenderer.ts';
import type { Evaluation } from '../rulesEngine.ts';
import { plain, rich, type Block, type Rich } from './model.ts';

/** What the writers of the chapters share: the project they write about, and the blocks. */

export interface Context {
  project: ExportProject;
  /** When the paper is made, in milliseconds: one clock for all of it. */
  now: number;
  config: ProjectConfig;
  plan: NetworkPlan;
  evaluation: Evaluation;
  locale: Locale;
  level: ReportLevel;
  on: (id: ReportChapter) => boolean;
  /** The cluster runs already: the document says what exists and what nobody confirmed. */
  running: boolean;
  /** It was read from servers that others have set up: not everything about it is known. */
  imported: boolean;
  open: ReadonlySet<QuestionId>;
  /** What was read of the servers; null = never read. */
  live: LiveCluster | null;
  /** The steps, built once and only when a chapter needs them. */
  deployment: () => DeploymentPlan;
}

/** When the servers were read, with those that were not; '' = none was. */
export function readOn(
  config: ProjectConfig,
  reads: Record<string, ServerFacts>,
  locale: Locale,
): string {
  const times = Object.values(reads)
    .map((f) => Date.parse(f.collectedAt))
    .filter((x) => !Number.isNaN(x));
  if (!times.length) return '';
  const date = new Intl.DateTimeFormat(TEXT_DATES[locale], { dateStyle: 'long' }).format(
    Math.min(...times),
  );
  const missing = allNodes(config).filter((n) => !reads[String(n.index)]);
  return missing.length
    ? MESSAGES[locale].engine.report.running.notRead(
        date,
        missing.map((n) => n.hostname).join(', '),
      )
    : date;
}

/** How many of the guests HA restarts, when that is only some of them; null = all, or not known. */
export function someHa({
  config,
  running,
  live,
  project,
}: Context): { on: number; all: number } | null {
  if (!config.cluster.haRequired) return null;
  if (!running) {
    // As they are planned; without any, the design says what it is made for.
    const guests = (project.guests ?? []).filter((g) => !g.draft);
    const on = guests.filter((g) => g.ha).length;
    return on < guests.length ? { on, all: guests.length } : null;
  }
  if (!live) return null;
  const all = live.guests.length;
  return live.ha.size < all ? { on: live.ha.size, all } : null;
}

export const heading = (level: 2 | 3, text: string): Block => ({ kind: 'heading', level, text });
export const text = (s: string): Block => ({ kind: 'text', text: rich(s) });
export const note = (s: string): Block => ({ kind: 'note', text: rich(s) });
export const list = (items: string[], ordered = false): Block => ({
  ...{ kind: 'list', items: items.map(rich) },
  ...(ordered && { ordered: true }),
});
/** Steps to take one after the other. */
export const steps = (items: string[]): Block => ({
  kind: 'list',
  items: items.map(rich),
  ordered: true,
});
export const code = (s: string, lang: string): Block => ({
  kind: 'code',
  text: s.replace(/\n$/, ''),
  lang,
});
/** Names and values: shown as they are. */
export const table = (
  head: readonly string[] | undefined,
  rows: (string | number | Rich)[][],
  small = false,
): Block => ({
  kind: 'table',
  ...(head ? { head: [...head] } : {}),
  rows: rows.map((r) => r.map((c) => (Array.isArray(c) ? c : plain(c)))),
  ...(small ? { small } : {}),
});

/** It is known that the servers have no remote maintenance; that nobody has said is something else. */
export const noRemote = ({ config, open }: Pick<Context, 'config' | 'open'>): boolean =>
  config.network.oob.placement === 'none' && !open.has('oob');

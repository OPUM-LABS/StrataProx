// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import type { Change, ProjectConfig, ProjectData } from '../model/schema.ts';
import { builtConfig } from './asBuilt.ts';
import { withSeenAnswers } from './confirm.ts';
import { documentProject } from './report/documentProject.ts';
import { evaluate, rulesDuring, type Evaluation, type Finding } from './rulesEngine.ts';

/**
 * The design check of a project, for every page and every paper. Each of them called the rules itself
 * once, with a little more or less of what is known: then there were 9, 10 and 11 warnings at the same
 * moment (round 28). Nobody else calls `evaluate` for a project (tests/onePlace.test.ts). Pure.
 */
export type Checked = Pick<ProjectData, 'config'> &
  Partial<
    Pick<
      ProjectData,
      'servers' | 'guests' | 'moves' | 'riskAcceptances' | 'deployed' | 'restoreTests' | 'asRuns'
    >
  > & {
    change?: Change | undefined;
    /** The project is shown as it runs; this is what the open change wants (documentProject.ts). */
    target?: ProjectConfig;
  };

/**
 * A server that leaves is no longer in the design, but its last read is in the project until the
 * change is finished: what was wrong there, or accepted, is no matter of the target (round 28).
 */
function staying(
  servers: ProjectData['servers'],
  { cluster }: ProjectConfig,
): ProjectData['servers'] {
  const count = cluster.deployment === 'cluster' ? cluster.nodeCount : 1;
  const own = Object.entries(servers).filter(([n]) => Number(n) <= count);
  // The same object as long as nothing is left out: what was worked out from it is kept by it.
  return own.length === Object.keys(servers).length ? servers : Object.fromEntries(own);
}

/** Of the design as it stands in `config`: the target, while a change is open. */
export function checkOf(project: Checked, locale: Locale = 'en'): Evaluation {
  const servers = staying(project.servers ?? {}, project.config);
  const { change, asRuns, target } = project;
  return evaluate(
    // What a read has answered is no open question any more, on a page as little as on paper.
    withSeenAnswers(builtConfig(project.config, project), servers, project.restoreTests),
    project.riskAcceptances ?? {},
    rulesDuring(change),
    locale,
    servers,
    project.guests ?? [],
    project.moves ?? [],
    // What a change takes away from the cluster; as it runs, nothing is taken away.
    target ? undefined : (change?.before ?? asRuns),
  );
}

/** Of the cluster as it runs, whatever an open change wants. */
export const checkOfRunning = (
  project: Checked & Pick<ProjectData, 'servers'>,
  locale: Locale = 'en',
): Evaluation => checkOf(documentProject(project), locale);

/** What the design check asks somebody to do something about: neither accepted nor only a tip. */
export const isOpenWarning = <T extends Pick<Finding, 'status' | 'severity'>>(
  f: T,
): f is T & { severity: 'critical' | 'warning' } => f.status === 'open' && f.severity !== 'info';

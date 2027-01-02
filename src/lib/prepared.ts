// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import {
  ProjectConfigSchema,
  type Prepared,
  type ProjectConfig,
  type ProjectData,
} from '../model/schema.ts';
import { mergeValues, stable, type Clash } from './mergeProjects.ts';

/**
 * Changes that are prepared while another one runs (`ProjectData.prepared`): each holds the design
 * it began with and the one it wants. Only one change runs on the servers, but several can be
 * thought through. While somebody edits one, the page shows its design in the place of the
 * project's; the project itself is kept beside it and never sees the difference. Pure.
 */

/** The page shows this one. `main` is the project as it really is. */
export interface Preparing {
  id: string;
  main: ProjectData;
}

/** What the page shows instead of the project's own while a prepared change is open. */
const SHOWN = ['config', 'change', 'asRuns', 'guests', 'checklistState', 'history'] as const;

/** The project as the page shows it with the prepared change `id`; null = it is not there. */
export function shownWith(
  project: ProjectData,
  id: string,
): (ProjectData & { preparing: Preparing }) | null {
  const p = project.prepared?.find((x) => x.id === id);
  if (!p) return null;
  return {
    ...project,
    config: p.config,
    // As an open change of its own: every page says then what it would be.
    change: { name: p.name, startedAt: p.at, before: p.base },
    asRuns: undefined,
    preparing: { id, main: project },
  };
}

/** The project itself, with what was edited on the page put into its prepared change. */
export function mainOf(shown: ProjectData, { id, main }: Preparing): ProjectData {
  const out: ProjectData = { ...shown };
  for (const key of SHOWN) {
    if (main[key] === undefined) delete out[key];
    else Object.assign(out, { [key]: main[key] });
  }
  const { updatedAt } = shown.config.meta;
  out.config = { ...main.config, meta: { ...main.config.meta, updatedAt } };
  out.prepared = (shown.prepared ?? main.prepared ?? []).map((p) =>
    p.id === id && stable(p.config) !== stable(shown.config) ? { ...p, config: shown.config } : p,
  );
  return out;
}

export interface Fit {
  /** What it comes to on the cluster as it will be; null = it does not go together any more. */
  config: ProjectConfig | null;
  /** Settings that were changed meanwhile, too: `mine` as prepared, `theirs` as it is now. */
  clashes: Clash[];
  /** The design changed since it was prepared. */
  moved: boolean;
  /** Fewer servers than then: the numbers in it can mean others now. */
  fewer: boolean;
}

/** Of these only the project itself knows: they are no part of a change. */
const withMeta = (c: ProjectConfig, now: ProjectConfig): ProjectConfig => ({
  ...c,
  meta: { ...now.meta, pveVersion: c.meta.pveVersion },
  report: now.report,
  // How StrataProx drew the switches is nobody's edit: as they are drawn now.
  network: { ...c.network, switch: drawnAs(c.network.switch, now.network.switch) },
});
function drawnAs(
  mine: ProjectConfig['network']['switch'],
  { drawn }: ProjectConfig['network']['switch'],
): ProjectConfig['network']['switch'] {
  const out = { ...mine };
  if (drawn) out.drawn = drawn;
  else delete out.drawn;
  return out;
}

/** How a prepared change goes with the design as it is now. */
export function fitOf(p: Prepared, now: ProjectConfig): Fit {
  const [base, mine] = [withMeta(p.base, now), withMeta(p.config, now)];
  const moved = stable(base) !== stable(now);
  const { value, clashes } = mergeValues(base, mine, now);
  const read = ProjectConfigSchema.safeParse(value);
  return {
    config: read.success ? read.data : null,
    ...{ clashes, moved, fewer: now.cluster.nodeCount < p.base.cluster.nodeCount },
  };
}

/** Whether it would change anything at all. */
export const isEmptyDraft = (p: Prepared): boolean =>
  stable(withMeta(p.config, p.base)) === stable(p.base);

/** `config` with the value of a clash that was prepared, instead of the one that is there now. */
export function withPrepared(
  config: ProjectConfig,
  clashes: readonly Clash[],
): ProjectConfig | null {
  const next = structuredClone(config) as unknown as Record<string | number, unknown>;
  for (const { path, mine } of clashes) {
    let at = next;
    for (const [i, k] of path.entries()) {
      // An entry of a list goes by its name, one without names by its place.
      const key =
        Array.isArray(at) && typeof k === 'string'
          ? at.findIndex((v: Record<string, unknown>) => String(v.id ?? v.vlan ?? v.name) === k)
          : k;
      if (key === -1) return null;
      if (i === path.length - 1) {
        if (mine === undefined) Reflect.deleteProperty(at, key);
        else at[key] = mine;
      } else at = at[key] as typeof at;
      if (at === undefined) return null;
    }
  }
  const read = ProjectConfigSchema.safeParse(next);
  return read.success ? read.data : null;
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { currentServer } from './updateRound.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { failedBetween, wereOn } from './deadServer.ts';
import { allNodes } from './networkRenderer.ts';

/**
 * Servers that went away without anybody wanting it. What a server was like goes with its next read:
 * one that came back after six minutes was in no history, and that its guests were elsewhere since
 * nobody said (round 32). Kept with what is known of the server. Pure.
 */
type Servers = Record<string, ServerFacts>;
export type Outage = NonNullable<ServerFacts['outages']>[number];
const MAX = 30;

/** With the outages these reads show; `node` was just read itself, `out` is away for work on it. */
export function withOutages(
  config: ProjectConfig,
  servers: Servers,
  node: number,
  out: readonly number[] = [],
): Servers {
  const next = { ...servers };
  const set = (k: string, outages: Outage[]) => (next[k] = { ...next[k]!, outages: outages.slice(-MAX) }); // prettier-ignore
  const own = next[String(node)];
  const last = own?.outages?.at(-1);
  if (own && last && !last.back) set(String(node), [...own.outages!.slice(0, -1), { ...last, back: own.collectedAt }]); // prettier-ignore
  for (const n of allNodes(config)) {
    const k = String(n.index);
    const f = next[k];
    if (!f || n.index === node || out.includes(n.index)) continue;
    const open = f.outages?.at(-1);
    if (open && !open.back) continue;
    const failed = failedBetween(config, next, n.index);
    if (!failed) continue;
    const guests = (wereOn(config, next, n.index)?.guests ?? []).filter((g) => g.ran).map((g) => ({ id: g.id, name: g.name })).slice(0, 500); // prettier-ignore
    set(k, [...(f.outages ?? []), { ...failed, guests }]);
  }
  return next;
}

type Working = Pick<ProjectData, 'config' | 'asRuns' | 'change' | 'updateRound' | 'nicRound'>;
/**
 * After the read of one server, in the page as in the service: both write reads into a project
 * (applyRead, storeServer), and a fact that only one of them keeps is gone with the other.
 */
export function outagesAfter(project: Working, servers: Servers, node: number): Servers {
  const { config, asRuns, change, updateRound, nicRound } = project;
  // Away for the work on it, or being replaced: that is no outage.
  const out = [updateRound, nicRound].flatMap((r) => (r ? [currentServer(r) ?? 0] : []));
  if (change?.repair?.kind === 'server') out.push(change.repair.node);
  return withOutages(change?.before ?? asRuns ?? config, servers, node, out);
}

/** Days somebody is told where the guests are since. */
const TOLD_MS = 7 * 86_400_000;
/** A server is back, and some of those that ran on it run on another one since. */
export function awaySince(
  servers: Servers,
  now: number,
): { host: string; back: string; guests: { name: string; on: string }[] }[] {
  return Object.values(servers).flatMap((f) => {
    const last = f.outages?.at(-1);
    if (!last?.back || now - Date.parse(last.back) > TOLD_MS) return [];
    const list = Object.values(servers).filter((x) => x.guests.list !== null).sort((a, b) => b.collectedAt.localeCompare(a.collectedAt))[0]?.guests.list ?? []; // prettier-ignore
    const guests = last.guests.flatMap((g) => {
      const live = list.find((x) => x.id === g.id);
      return live?.running && live.node !== f.host ? [{ name: g.name || String(g.id), on: live.node }] : []; // prettier-ignore
    });
    return guests.length > 0 ? [{ host: f.host, back: last.back, guests }] : [];
  });
}

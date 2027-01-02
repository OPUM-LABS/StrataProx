// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { keptAccess } from './accessState.ts';
import { guestsOnBridge } from './mainBridge.ts';
import type { Locale } from '../i18n/types.ts';
import { runningState } from '../lib/operation.ts';
import type { Guest } from '../model/guests.ts';
import type { ProjectConfig, ProjectData } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { adoptGuest, liveGuests, sameKind, unknownGuests, wasThere } from './guestCompare.ts';
import { planAgain, takeLiveValues } from './guestStatus.ts';
import { planNetwork, sharedNetworks } from './networkGenerator.ts';
import { derive } from '../model/derive.ts';
import { changesBetween, type DayChanges, type DaySummary } from './readHistory.ts';
import { takeFromServer } from './serverImport.ts';
import { verifyServers, type CheckLine } from './verifyServers.ts';

/**
 * Sets a lost cluster up again from what StrataProx still has (PLAN.md, “Rebuild after a loss”,
 * round 2): the design, and the read of the last night everything was well. It makes a project
 * of its own; the one of the lost cluster stays as it is. Pure.
 */

// ------------------------------------------------------------------ which night

export interface Night {
  day: string;
  at: string;
  servers: string[];
  guests: number;
  /** Against the night before it; null for the first one. */
  changes: DayChanges | null;
  /** Servers or many guests were gone all at once. */
  bad: boolean;
}

/** So many guests gone in one night are no tidying up. */
const manyGone = (gone: number, before: number) => gone >= 2 && gone >= before * 0.2;
/** What happened longer ago than this many nights is how the cluster is now. */
const RECENT = 7;

/** The kept nights, the newest first. */
export function nightsOf(days: readonly DaySummary[]): Night[] {
  return days
    .map((d, i) => {
      const before = days[i - 1];
      const changes = before ? changesBetween(before, d) : null;
      return {
        day: d.day,
        at: d.at,
        servers: d.hosts.map((h) => h.host).sort(),
        guests: d.guests.length,
        changes,
        bad:
          !!changes &&
          (changes.serversGone.length > 0 ||
            manyGone(changes.removed.length, before!.guests.length)),
      };
    })
    .reverse();
}

/** The night before the first bad one of late, else the newest. Only a suggestion. */
export function suggestedNight(nights: readonly Night[]): Night | null {
  const recent = nights.slice(0, RECENT);
  const first = recent.findLastIndex((n) => n.bad);
  return nights[first + 1] ?? nights[0] ?? null;
}

// ------------------------------------------------------------------ the project

export interface RebuildSource {
  /** Facts of that night, by server number. */
  servers: Record<string, ServerFacts>;
  at: string;
  server?: string;
  day?: string;
  /** Name of the datastore on the backup server, when that read tells and it is not `store1`. */
  datastore?: string;
}

/** One difference between the design and that night, told once for all its servers. */
export interface Difference {
  hosts: string[];
  line: CheckLine;
}

export interface Rebuild {
  project: ProjectData;
  /** What the design takes over from that night. */
  taken: Difference[];
  /** Where the design says something else and someone has to look. */
  open: Difference[];
  /** Servers of the design that this read does not have. */
  unread: string[];
  /** Guests of that night that were not in the project. */
  added: Guest[];
  /** Guests of the project that were deleted before that night. */
  gone: Guest[];
}

const NAME_MAX = 80;

const together = (all: { host: string; line: CheckLine }[]): Difference[] => {
  const out = new Map<string, Difference>();
  for (const { host, line } of all) {
    const known = out.get(line.text) ?? { hosts: [], line };
    if (host) known.hosts.push(host);
    out.set(line.text, known);
  }
  return [...out.values()];
};

/**
 * Where a design differs from a read. Only what the design has a setting for: that a link was
 * down or a storage did not answer that night is nothing to set up again.
 */
function differences(config: ProjectConfig, servers: Record<string, ServerFacts>, locale: Locale) {
  const report = verifyServers(config, planNetwork(config), servers, locale);
  return {
    report,
    lines: [
      ...report.servers.flatMap((s) =>
        s.lines.map((line) => ({ node: s.node.index, host: s.node.hostname, line })),
      ),
      ...report.cluster.map((line) => ({ node: 0, host: '', line })),
    ].filter((l) => l.line.state === 'fail' && (l.line.go || l.line.take)),
  };
}

export function rebuildFrom(
  lost: ProjectData,
  source: RebuildSource,
  { name, now = new Date(), locale = 'en' }: { name: string; now?: Date; locale?: Locale },
): Rebuild {
  // An open change or edits nobody carried out were never on the servers.
  const ran = runningState(lost).config;
  let config = structuredClone(ran);
  const { servers } = source;

  // As it was that night: what the design can take over, it does.
  const before = differences(config, servers, locale);
  const taken: { host: string; line: CheckLine }[] = [];
  for (const { node, host, line } of before.lines) {
    const facts = servers[String(node)];
    if (!line.take || !facts) continue;
    config = takeFromServer(config, node, facts, line.take, servers);
    taken.push({ host, line });
  }
  const after = differences(config, servers, locale);

  const kept = keptAccess(servers);
  const live = liveGuests(servers, config.cluster.nodeCount);
  const found = (g: Guest) => live?.guests.find((l) => l.id === g.id && sameKind(g, l));
  const gone = live?.complete ? lost.guests.filter((g) => wasThere(g) && !found(g)) : [];
  const added = live
    ? unknownGuests(lost.guests, live.guests).map((g) => adoptGuest(g, servers))
    : [];
  /** Guests of that night as they were then: also whether HA watched over them. */
  const asThen = (g: Guest): Guest => {
    const check = found(g)?.check;
    return planAgain(check ? { ...g, ha: check.ha, onboot: check.onboot } : g);
  };
  const guests = guestsOnBridge(lost.guests, ran, config)
    .filter((g) => !gone.includes(g))
    .map((g) => {
      const l = found(g);
      // Its networks are those of the new design, not of the cluster that is lost.
      return asThen(l ? { ...takeLiveValues(g, l), network: g.network, nets: g.nets } : g);
    });

  // New servers: nothing is installed, and their cards have other names. On Proxmox VE 9 the
  // script gives the cards the names of the plan.
  // Kinds of traffic that use the network of another one do so by themselves as long as the cluster
  // runs. A plan for new servers has to be told, or it lays a second network over the first.
  const shared = sharedNetworks(config, derive(config), ['storage', 'storage2', 'cephPublic', 'cephCluster', 'migration']); // prettier-ignore
  if (shared.size > 0)
    config.network.addressing.uses = {
      ...config.network.addressing.uses,
      ...Object.fromEntries(shared),
    };
  // Nobody asks again what ran: the switches acted as one, and the addresses are real ones.
  config.meta.confirmed = [...new Set([...(config.meta.confirmed ?? []).filter((x) => !['asOne-later', 'addresses-later'].includes(x)), 'asOne', 'addresses'])]; // prettier-ignore
  Object.assign(config.meta, {
    name: name.slice(0, NAME_MAX),
    mode: 'new',
    createdAt: now.toISOString(),
    // Not untouched: it is rated from the start.
    updatedAt: new Date(now.getTime() + 1000).toISOString(),
  });
  delete config.meta.running;
  delete config.meta.unread;
  config.install.done = false;
  if (source.datastore && !config.backup.datastore) config.backup.datastore = source.datastore;
  delete config.install.chosen;
  if (config.meta.pveVersion === 9) {
    for (const g of config.network.nicGroups) delete g.names;
    delete config.network.nodeNicNames;
    for (const p of Object.values(config.network.nodePorts ?? {}))
      for (const g of p.nicGroups) delete g.names;
  }

  return {
    // Without the reads: they would tick the steps of the plan as done. Nor does it follow the
    // servers any more, as the next read could be of a cluster someone else controls.
    project: {
      config,
      riskAcceptances: structuredClone(lost.riskAcceptances),
      checklistState: {},
      servers: {},
      guests: [...guests, ...added.map(asThen)].sort((a, b) => a.id - b.id),
      // In which order they have to come back matters now more than ever.
      ...(lost.services?.length ? { services: structuredClone(lost.services) } : {}),
      rebuild: {
        of: lost.config.meta.name,
        at: source.at,
        ...(source.server && { server: source.server }),
        ...(source.day && { day: source.day }),
        ...(kept && { kept }),
        ...(live && {
          nodes: Object.fromEntries(live.guests.map((g) => [String(g.id), g.node])),
        }),
      },
    },
    taken: together(taken),
    open: together(after.lines),
    unread: after.report.servers.filter((s) => s.collectedAt === '').map((s) => s.node.hostname),
    added,
    gone,
  };
}

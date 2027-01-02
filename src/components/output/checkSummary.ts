// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { CheckLine, VerifyReport } from '../../engine/verifyServers.ts';

const DAY = 86_400_000;

/**
 * How much a difference matters: `stops` = the cluster does not work as planned without it, `fix` =
 * should be put right, `note` = the servers are simply other than the design says.
 */
export type Weight = 'stops' | 'fix' | 'note';
const STOPS = /^(network\.deploy|network\.bonds|cluster\.|storage\.|backup\.)/;
export const weightOf = (l: CheckLine): Weight =>
  l.take ? 'note' : l.step && STOPS.test(l.step) ? 'stops' : 'fix';
const ORDER: Record<Weight, number> = { stops: 0, fix: 1, note: 2 };

/** The same finding on several servers is told once. */
export interface Told extends CheckLine {
  /** Servers, or none for the cluster as a whole. */
  hosts: string[];
  nodes: number[];
}

export interface CheckSummary {
  /** At least one server was read. */
  read: boolean;
  differs: Told[];
  unknown: Told[];
  passes: number;
  unread: string[];
  /** Nothing differs, nothing is open, and the read is not old. */
  fits: boolean;
  old: boolean;
}

/** One result out of all checks: what differs, what is not known, and whether it can be trusted. */
export function checkSummary(report: VerifyReport, now: number): CheckSummary {
  const all = [
    ...report.cluster.map((l) => ({ l, host: '', node: 0 })),
    ...report.servers.flatMap((s) =>
      s.lines.map((l) => ({ l, host: s.node.hostname, node: s.node.index })),
    ),
  ];
  const told = (state: CheckLine['state']) => {
    const out = new Map<string, Told>();
    for (const { l, host, node } of all) {
      if (l.state !== state) continue;
      const key = `${host ? 's' : 'c'} ${l.text}`;
      const known = out.get(key) ?? { ...l, hosts: [], nodes: [] };
      if (host && !known.hosts.includes(host)) {
        known.hosts.push(host);
        known.nodes.push(node);
      }
      out.set(key, known);
    }
    return [...out.values()].sort((a, b) => ORDER[weightOf(a)] - ORDER[weightOf(b)]);
  };
  const [differs, unknown] = [told('fail'), told('unknown')];
  const unread = report.servers.filter((s) => !s.collectedAt).map((s) => s.node.hostname);
  const read = unread.length < report.servers.length;
  const old = read && now - Date.parse(report.oldest) > DAY;
  return {
    read,
    differs,
    unknown,
    passes: all.filter((x) => x.l.state === 'pass').length,
    unread,
    fits: read && differs.length === 0 && unknown.length === 0 && unread.length === 0 && !old,
    old,
  };
}

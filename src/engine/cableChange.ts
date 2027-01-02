// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Locale } from '../i18n/types.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { cableTables, type CableRow, type CableTable } from './cableTable.ts';
import type { NetworkPlan } from './networkGenerator.ts';

/**
 * Which cables a change brings, moves and leaves over. A cable is the same one whatever its server
 * or switch is called; several between the same two switches are told apart by their ports. Pure.
 */

export interface CableAt {
  table: CableTable;
  row: CableRow;
  /** The same cable or port before and after. */
  is?: string;
}
export interface CableChange {
  added: CableAt[];
  removed: CableAt[];
  /** To another port, where the design knows both of them, or to another device. */
  moved: { from: CableAt; to: CableAt }[];
}

/** The ports of this switch are known, not only proposed by StrataProx. */
const isKnown = ({ table, row }: CableAt) => !table.assumed && !table.proposed && row.at !== '';

/** Cables between the same two switches, each named once: at the first of them. */
function between(tables: readonly CableTable[]): Map<string, CableAt[]> {
  const out = new Map<string, CableAt[]>();
  for (const table of tables)
    for (const row of table.rows) {
      if (row.to === undefined || row.to < table.index) continue;
      const k = `${table.index}-${row.to}`;
      out.set(k, [...(out.get(k) ?? []), { table, row }]);
    }
  return out;
}

/** `server-2/1.0` as `server-2#3`, the third port of the server: rows of ports split and join. */
const placeOf = (config: ProjectConfig) => (row: CableRow) => {
  const m = /^(server-(\d+))\/(\d+)\.(\d+)$/.exec(row.key);
  if (!m) return row.key;
  const { network } = config;
  const groups = network.nodePorts?.[m[2]!]?.nicGroups ?? network.nicGroups;
  const before = groups.slice(0, Number(m[3])).reduce((n, g) => n + g.count, 0);
  // With another number of ports nobody can say which is which: then its row tells.
  const all = groups.reduce((n, g) => n + g.count, 0);
  return `${m[1]}#${before + Number(m[4])} of ${all}`;
};

/** Every other cable by what it belongs to. */
function others(config: ProjectConfig, tables: readonly CableTable[]): Map<string, CableAt> {
  const place = placeOf(config);
  return new Map(
    tables.flatMap((table) =>
      table.rows
        .filter((row) => row.to === undefined)
        .map((row) => {
          const is = place(row);
          return [`${table.index}|${is}`, { table, row, is }] as const;
        }),
    ),
  );
}

const byPort = (a: CableAt, b: CableAt) =>
  a.row.at.localeCompare(b.row.at, undefined, { numeric: true });

export function cableChange(
  before: { config: ProjectConfig; plan: NetworkPlan },
  after: { config: ProjectConfig; plan: NetworkPlan },
  locale: Locale = 'en',
): CableChange {
  const [was, now] = [before, after].map((x) => cableTables(x.config, x.plan, {}, locale)) as [
    CableTable[],
    CableTable[],
  ];
  const out: CableChange = { added: [], removed: [], moved: [] };
  const pair = (from: CableAt, to: CableAt) => {
    if (from.row.at !== to.row.at && isKnown(from) && isKnown(to)) out.moved.push({ from, to });
  };
  const [a, b] = [others(before.config, was), others(after.config, now)];
  for (const [k, to] of b) {
    const from = a.get(k);
    // For a port of another speed it is another cable, and it goes into another port.
    if (from && from.row.speed !== to.row.speed) {
      out.added.push(to);
      out.removed.push(from);
    } else if (from) pair(from, to);
    else {
      // From one switch to another, or to the router: the end at the server stays where it is.
      const same = [...a].find(([x, y]) => !b.has(x) && y.is === to.is && y.row.speed === to.row.speed); // prettier-ignore
      if (same) {
        out.moved.push({ from: same[1], to });
        a.delete(same[0]);
      } else out.added.push(to);
    }
  }
  for (const [k, from] of a) if (!b.has(k)) out.removed.push(from);

  const [x, y] = [between(was), between(now)];
  for (const k of new Set([...x.keys(), ...y.keys()])) {
    const old = (x.get(k) ?? []).toSorted(byPort);
    const neu = (y.get(k) ?? []).toSorted(byPort);
    // One that stays in its port is that very cable; the rest go in their order.
    for (const to of [...neu]) {
      const same = to.row.at === '' ? -1 : old.findIndex((from) => from.row.at === to.row.at);
      if (same < 0) continue;
      old.splice(same, 1);
      neu.splice(neu.indexOf(to), 1);
    }
    while (old.length > 0 && neu.length > 0) pair(old.shift()!, neu.shift()!);
    out.added.push(...neu);
    out.removed.push(...old);
  }
  return out;
}

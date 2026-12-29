import type { Locale } from '../i18n/types.ts';
import { isWithoutCable } from '../model/noCable.ts';
import type { NicSpeed, ProjectConfig, TrafficRole } from '../model/schema.ts';
import { currentReads, type ServerFacts } from '../model/serverFacts.ts';
import { planForNode, type NetworkPlan, type PlanNic } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { switchFaces } from './switchFaces.ts';
import { switchCabling } from './switchFailure.ts';

/**
 * The networks of a running cluster as one table: a row for each bridge or port with a use, a
 * column for each server, and in each cell the port, its switch and whether it has a link. Pure.
 */

export type PortState =
  | 'up'
  | 'down'
  /** Without a link, and somebody said that it is to be so. */
  | 'noCable'
  | 'unread';
export interface TablePort {
  ref: string;
  name: string;
  speed: NicSpeed;
  /** Index of the switch; null = to none. */
  switch: number | null;
  /** What the port of the switch is called; '' = nobody has said. */
  at: string;
  state: PortState;
}
/** What one server has for a row. */
export interface TableLink {
  node: number;
  host: string;
  /** Of a bond; else ''. */
  bond: string;
  ports: TablePort[];
}
export interface NetworkRow {
  key: string;
  kind: 'bridge' | 'link' | 'mesh' | 'free';
  /** The bridge; '' = there is none. */
  name: string;
  roles: TrafficRole[];
  /** What a further bridge is for. */
  note: string;
  /** By column: the same on every server of it. Empty = not there. */
  cells: TableLink[][];
}
export interface NetworkColumn {
  servers: { node: number; host: string }[];
  unread: boolean;
}
export interface NetworkLook {
  row: string;
  node: number;
  host: string;
  /** The ports without a link. */
  ports: string[];
}
export interface NetworkTable {
  rows: NetworkRow[];
  columns: NetworkColumn[];
  looks: NetworkLook[];
}

/** Up to this many servers, each has a column of its own. */
const ALONE = 4;

type Part = Omit<NetworkRow, 'cells'> & { link: TableLink };

function partsOf(
  config: ProjectConfig,
  base: NetworkPlan,
  { index: node, hostname: host }: { index: number; hostname: string },
  facts: ServerFacts | undefined,
  /** The port of the switch for a cable, by its key. */
  places: ReadonlyMap<string, string>,
): Part[] {
  const plan = planForNode(config, node, base);
  const cabling = switchCabling(config, plan, node);
  const port = (n: PlanNic, sw: number | undefined): TablePort => {
    const iface = facts?.live.ifaces.find((i) => i.name === n.name);
    const noCable = iface?.up === false && isWithoutCable(config, node, n.ref);
    return {
      ...{ ref: n.ref, name: n.name, speed: n.speed, switch: noCable ? null : (sw ?? null) },
      at: places.get(`server-${node}/${n.ref}`) ?? '',
      state: !iface ? 'unread' : iface.up ? 'up' : noCable ? 'noCable' : 'down',
    };
  };
  const parts = plan.links
    .filter((l) => !l.purposes.includes('unused'))
    .map((l): Part => {
      const roles = [
        ...new Set(plan.assignments.filter((a) => a.link === l.name).map((a) => a.role)),
      ];
      const name = l.bridge ?? '';
      return {
        key: name || `link ${roles.join() || l.name}`,
        ...{ kind: name ? 'bridge' : 'link', name, roles },
        note: config.network.bridges?.find((b) => b.name === name)?.note ?? '',
        link: {
          ...{ node, host, bond: l.kind === 'bond' ? l.name : '' },
          ports: l.members.map((m, i) => port(m, cabling[l.name]?.[i])),
        },
      };
    });
  const rest = (kind: 'mesh' | 'free', nics: PlanNic[]): Part[] =>
    nics.length === 0
      ? []
      : [
          {
            ...{ key: kind, kind, name: '', roles: [], note: '' },
            link: { node, host, bond: '', ports: nics.map((n) => port(n, undefined)) },
          },
        ];
  return [
    ...parts,
    ...rest(
      'mesh',
      plan.nics.filter((n) => plan.mesh?.ports.includes(n.name)),
    ),
    ...rest(
      'free',
      plan.links.filter((l) => l.purposes.includes('unused')).flatMap((l) => l.members),
    ),
  ];
}

/** null = no server was read. */
export function networkTable(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  locale: Locale = 'en',
): NetworkTable | null {
  const reads = currentReads(servers);
  const nodes = allNodes(config);
  if (!nodes.some((n) => reads[String(n.index)])) return null;
  const places = new Map(
    switchFaces(config, plan, servers, locale).flatMap((f) =>
      f.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.label] as const] : [])),
    ),
  );
  const parts = new Map(
    nodes.map((n) => [n.index, partsOf(config, plan, n, reads[String(n.index)], places)]),
  );

  // ---- Columns: with many servers, those that are alike share one
  const columns: NetworkColumn[] = [];
  const known = new Map<string, NetworkColumn>();
  for (const { index: node, hostname: host } of nodes) {
    const like = JSON.stringify(
      parts.get(node)!.map((p) => [p.key, p.link.bond, p.link.ports.map((x) => ({ ...x, at: '' }))]), // prettier-ignore
    );
    const there = nodes.length > ALONE ? known.get(like) : undefined;
    if (there) there.servers.push({ node, host });
    else {
      const column = { servers: [{ node, host }], unread: !reads[String(node)] };
      known.set(like, column);
      columns.push(column);
    }
  }

  // ---- Rows
  const rows = new Map<string, NetworkRow>();
  for (const p of [...parts.values()].flat()) {
    const row = rows.get(p.key);
    if (row) row.roles = [...new Set([...row.roles, ...p.roles])];
    else
      rows.set(p.key, {
        ...{ key: p.key, kind: p.kind, name: p.name, roles: p.roles, note: p.note },
        cells: columns.map((c) =>
          c.servers.flatMap(
            (s) => parts.get(s.node)!.filter((x) => x.key === p.key).map((x) => x.link), // prettier-ignore
          ),
        ),
      });
  }
  // What the cluster needs comes before a bridge for some guests, and what is free last.
  const rank = (r: NetworkRow) =>
    r.kind === 'free' ? 3 : r.kind === 'mesh' ? 1 : r.roles.length > 0 ? 0 : 2;
  const list = [...rows.values()].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      b.roles.length - a.roles.length ||
      a.name.localeCompare(b.name, 'en', { numeric: true }),
  );
  const looks = nodes.flatMap(({ index: node, hostname: host }) =>
    list.flatMap((row): NetworkLook[] => {
      if (row.kind === 'free') return [];
      const ports = row.cells
        .flat()
        .filter((l) => l.node === node)
        .flatMap((l) => l.ports.filter((p) => p.state === 'down').map((p) => p.name));
      return ports.length > 0 ? [{ row: row.key, node, host, ports }] : [];
    }),
  );
  return { rows: list, columns, looks };
}

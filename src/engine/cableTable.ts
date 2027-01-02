// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import { preferredSwitch } from './peerFailure.ts';
import { uplinksOf } from './switchFailure.ts';
import { numberOf } from './plainVlans.ts';
import { planForNode } from './networkGenerator.ts';
import { routerCablesOf } from './routerCables.ts';
import { csvFile } from '../lib/csv.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { switchIndex } from '../model/switches.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { portVlans } from './portVlans.ts';
import { copperModule, portCable, transceiver } from './cables.ts';
import { switchFaces, type FacePort, type Plugged, type SwitchFace } from './switchFaces.ts';
import { lagOfDevice } from './devicePorts.ts';
import { switchLags } from './switchLags.ts';
import type { SwitchPortRow } from './switchPortPlan.ts';
import { namedNics } from '../model/nicNames.ts';

/**
 * Every cable on every switch as a table: of the servers, the devices beside them, between the
 * switches, remote maintenance, and what somebody added. The document, the step that sets the
 * switches up and the CSV file all have it from here, as the picture of the switches has. Pure.
 */

export interface CableRow extends SwitchPortRow {
  /** The port on the switch; '' while nobody has said which ports it has. */
  at: string;
  /** Where the picture has it while the ports are only assumed; missing on a cluster that runs. */
  suggested?: string;
  /** The cable, and the module at an end that needs one, in words; '' = nobody knows. */
  cable: string;
  /** Which network it is, where that has no number. */
  net?: string;
  /** Instead of a LAG: its device has two cables, and one of them waits. */
  spare?: string;
  /** The other switch, by its number, where it goes to one. */
  to?: number;
}
export interface CableTable {
  /** The number of the switch; -1 = the router of the internet line, which is none. */
  index: number;
  title: string;
  /** Its ports are only assumed. */
  assumed: boolean;
  /** Its ports are known, but StrataProx chose which cable goes where. */
  proposed: boolean;
  rows: CableRow[];
}

const ORDER: Record<Plugged['of'], number> = { server: 0, device: 1, peer: 2, mgmt: 3, own: 4 };

export function cableTables(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
): CableTable[] {
  const faces = switchFaces(config, plan, servers, locale, true);
  const vlans = portVlans(config, plan, faces);
  const lags = switchLags(config, faces);
  // The cables of a cluster that runs are somewhere: a number made up would only mislead.
  const real = config.meta.running === true;
  const word = MESSAGES[locale].engine.switchFaces;
  const nth = (c: Plugged) => Number(/(\d+)$/.exec(c.key)?.[1] ?? 1);
  /** Two cables of one device without a bundle on the switch: said, or somebody takes it for forgotten. */
  const spareOf = (f: SwitchFace, c: Plugged): string => {
    const key = /^((?:pbs|veeam|qdevice|nas-)[^/]*)(?:\/\d+)?$/.exec(c.key)?.[1];
    if (c.of !== 'device' || !key || lags.get(f.id)?.get(c.key) || lagOfDevice(config, c))
      return '';
    const all = new Set(faces.flatMap((x) => x.cables.filter((k) => k.key === key || k.key.startsWith(`${key}/`)).map((k) => k.key))); // prettier-ignore
    if (all.size < 2) return '';
    // On paper nobody knew which of the two: with one cable between the switches it decides (round 31).
    const kind = key.startsWith('nas-') ? 'storage' : key === 'qdevice' ? 'qdevice' : 'backup';
    const first = preferredSwitch(config, plan, kind);
    return first === null ? word.spare : first === switchIndex(f.id) ? word.spareFirst : word.spareWaits; // prettier-ignore
  };
  const largest = (tagged: readonly number[] = []) =>
    Math.max(1500, ...plan.assignments.flatMap((a) => (a.vlan !== null && tagged.includes(a.vlan) ? [a.mtu] : []))); // prettier-ignore
  const most = (f: SwitchFace) => Math.max(1500, ...f.cables.map((c) => c.row?.mtu ?? 0));
  /** Management and remote maintenance can both be without a number. */
  const netOf = (c: Plugged): { net?: string } => {
    const names = MESSAGES[locale];
    if (c.of === 'mgmt' || c.key.startsWith('oob/'))
      return { net: inManagement(config) ? names.common.labels.trafficRole.management : names.engine.network.ipPlan.oob }; // prettier-ignore
    // A server with ports of its own has links of its own.
    const mine = c.row && config.network.nodePorts?.[String(c.row.node)] ? planForNode(config, c.row.node, plan) : plan; // prettier-ignore
    const roles = c.row ? mine.assignments.filter((a) => a.vlan === null && a.link === c.row!.link).map((a) => names.common.labels.trafficRole[a.role]) : []; // prettier-ignore
    if (roles.length > 0) return { net: [...new Set(roles)].join(', ') };
    // Of a server the bridge on it tells; a wrong name here would put one network into another.
    if (c.row && c.row.node > 0) {
      const bridge = mine.links.find((l) => l.name === c.row!.link)?.bridge;
      const note = config.network.bridges?.find((b) => b.name === bridge)?.note;
      return bridge ? { net: note ? `${bridge}, ${note}` : bridge } : {};
    }
    const { storage, management } = names.common.labels.trafficRole;
    if (/^(?:nas|san)-/.test(c.key)) return plain.includes(storage) ? { net: storage } : {};
    if (/^(?:pbs|veeam|qdevice)\b/.test(c.key) && plain.includes(management))
      return { net: management };
    // With several of them nobody can say here which one is meant.
    return plain.length === 1 ? { net: plain[0]! } : {};
  };
  // A mesh from server to server is on no switch.
  const onSwitch = new Set(uplinksOf(plan).map((l) => l.name));
  const plain = [...new Set(plan.assignments.filter((a) => a.vlan === null && !a.vnet && onSwitch.has(a.link) && numberOf(config, a) === null).map((a) => MESSAGES[locale].common.labels.trafficRole[a.role]))]; // prettier-ignore
  const onSwitches = faces.map((f) => {
    const portOf = (c: Plugged) => f.ports.find((p) => p.cable?.key === c.key);
    const index = switchIndex(f.id);
    const rows = f.cables.map((c): { row: CableRow; rank: number } => {
      const port = portOf(c);
      const there = c.far && faces.find((x) => x.id === c.far!.on);
      const v = vlans.get(f.id)?.get(c.key);
      const usual: SwitchPortRow = {
        // A port over there that is only assumed is no port to plug something into.
        ...{ key: c.key, switch: index, node: 0, host: c.device, port: there?.guessed ? word.cable(nth(c)) : c.port, link: '' }, // prettier-ignore
        ...{
          lag: lags.get(f.id)?.get(c.key) ?? lagOfDevice(config, c),
          speed: c.speed ?? port?.speed ?? '1G',
          untagged: null,
          tagged: [],
        },
        // What goes through has to fit: as large as on the ports of both switches, or as what a
        // network on the cable has.
        mtu: there ? Math.max(Math.min(most(f), most(there)), largest(v?.tagged)) : 1500,
        description: [c.device, there?.guessed ? word.cable(nth(c)) : c.port, c.note]
          .filter(Boolean)
          .join(' '),
      };
      // The network of a NAS can be the port's own as well: both its links have to take the same.
      const untagged = Number(v?.untagged);
      const nets = [...(v?.tagged ?? []), ...(untagged > 0 ? [untagged] : [])];
      const mtu = /^(?:nas|san)-/.test(c.key) ? Math.max((c.row ?? usual).mtu, largest(nets)) : (c.row ?? usual).mtu; // prettier-ignore
      return {
        row: { ...(c.row ?? usual), mtu, ...(v ?? {}), ...(port?.slow && { speed: port.speed }), at: f.guessed ? '' : (port?.label ?? ''), ...(f.guessed && port && !real && { suggested: port.label }), ...(there && { to: switchIndex(there.id) }), ...netOf(c), ...(spareOf(f, c) && { spare: spareOf(f, c) }), cable: real ? '' : [!f.guessed && !port && word.noPort, cableWords(config, c, port ?? null, locale)].filter(Boolean).join('; ') }, // prettier-ignore
        // By port where that is known, else in the order of the plan.
        rank: f.guessed && real ? ORDER[c.of] : (port?.number ?? 999),
      };
    });
    return {
      ...{ index, title: f.title, assumed: f.guessed, proposed: !f.guessed && !f.byUser },
      rows: rows.toSorted((a, b) => a.rank - b.rank).map((x) => x.row),
    };
  });
  const direct = routerCablesOf(config, plan).map(({ node, host, link, member }): CableRow => {
    const port = namedNics(config, node).find((n) => n.slot === member.slot)?.name ?? member.name;
    return {
      ...{ key: `server-${node}/${member.ref}`, switch: -1, node, host, port, at: '' },
      ...{ link: link.bridge ?? '', lag: null, speed: member.speed },
      cable: '',
      ...{ untagged: null, tagged: [], mtu: link.mtu, description: `${host} ${port}` },
    };
  });
  if (direct.length === 0) return onSwitches;
  const title = MESSAGES[locale].engine.router.box.router;
  return [...onSwitches, { index: -1, title, assumed: false, proposed: false, rows: direct }];
}

/** The same with the cables of one server only; empty = it has none. */
export const cablesOfHost = (tables: readonly CableTable[], host: string): CableTable[] =>
  tables.flatMap((t) => {
    const rows = t.rows.filter((r) => r.host === host && r.node > 0);
    return rows.length > 0 ? [{ ...t, rows }] : [];
  });

export interface CableTableTexts {
  columns: readonly string[];
  heading: (name: string, total: number, speeds: string) => string;
  native: string;
  /** After the name of a switch whose cables StrataProx arranged. */
  proposed: string;
}

export const cableHeading = (table: CableTable, t: CableTableTexts): string => {
  const counts = new Map<SwitchPortRow['speed'], number>();
  for (const r of table.rows) counts.set(r.speed, (counts.get(r.speed) ?? 0) + 1);
  const speeds = [...counts]
    .sort((a, b) => NIC_SPEED_GBPS[a[0]] - NIC_SPEED_GBPS[b[0]])
    .map(([speed, n]) => `${n}× ${NIC_SPEED_LABEL[speed]}`)
    .join(', ');
  return (
    t.heading(table.title, table.rows.length, speeds) + (table.proposed ? ` – ${t.proposed}` : '')
  );
};

/** Which cable goes in, and what has to be put into a slot first: whoever plugs it in needs both. */
function cableWords(
  config: ProjectConfig,
  c: Plugged,
  port: FacePort | null,
  locale: Locale,
): string {
  const w = MESSAGES[locale];
  // In a slower port the cable has to carry no more than that: the order list counts it so as well.
  const speed = port?.slow ? port.speed : (c.speed ?? port?.speed);
  const mine = c.of === 'server' && c.row ? portCable(config, c.key.split('/')[1]!, c.row.speed, c.row.node) : null; // prettier-ignore
  // A plug goes into the socket that is there: no DAC cable into RJ45, whatever was planned for it.
  const jack = c.of === 'device' && port?.plug === 'rj45' ? 'copper' : undefined;
  const kind = mine?.kind ?? jack ?? c.order?.kind ?? c.kind ?? (c.of === 'mgmt' || c.key.startsWith('oob/') ? 'copper' : undefined); // prettier-ignore
  if (!kind || !speed) return '';
  const t = w.engine.switchFaces.cableIn;
  const both = transceiver(kind, speed);
  return [
    // Which of the two it has to be decides whether 10 Gbit/s come through.
    kind === 'copper'
      ? w.wizard.cable.copperCat(NIC_SPEED_GBPS[speed] >= 10 ? '6A' : '6')
      : w.wizard.cable.row[kind],
    both && t.both(both),
    (mine?.module || c.order?.module) && t.there(copperModule(speed)),
    port?.misfit === 'module' && t.here(copperModule(speed)),
  ]
    .filter(Boolean)
    .join(', ');
}

const NONE = '–';
/** `7`, or `(7)` as long as it is only suggested. */
export const portCell = (r: CableRow): string => r.at || (r.suggested ? `(${r.suggested})` : '');
/** One row in words: port, server, its port, link, LAG, speed, untagged, tagged, MTU, description. */
export const cableCells = (r: CableRow, native: string, none = NONE): string[] => [
  portCell(r) || none,
  r.host,
  r.port || none,
  r.link || none,
  r.lag ?? r.spare ?? none,
  NIC_SPEED_LABEL[r.speed],
  r.untagged === null ? none : r.untagged === 'native' ? `${native}${r.net ? ` (${r.net})` : ''}` : String(r.untagged), // prettier-ignore
  r.tagged.length ? r.tagged.join(', ') : none,
  String(r.mtu),
  r.description,
];

/** As aligned text, one table per switch with something in it. */
export const cableTablesText = (
  tables: readonly CableTable[],
  t: CableTableTexts & { cable?: string },
): string =>
  tables
    .filter((x) => x.rows.length > 0)
    .map((x) => {
      const cabled = t.cable !== undefined && x.rows.some((r) => r.cable !== '');
      const lines = [
        [...t.columns, ...(cabled ? [t.cable!] : [])],
        ...x.rows.map((r) => [...cableCells(r, t.native), ...(cabled ? [r.cable || NONE] : [])]),
      ];
      const widths = lines[0]!.map((_, c) => Math.max(...lines.map((l) => l[c]!.length)));
      const line = (l: string[]) =>
        l.map((cell, c) => (c === l.length - 1 ? cell : cell.padEnd(widths[c]!))).join('  ');
      return [`# ${cableHeading(x, t)}`, ...lines.map(line)].join('\n');
    })
    .join('\n\n');

/** As CSV, one row per cable, with a header line in the given words. */
export const cableTablesCsv = (
  tables: readonly CableTable[],
  header: readonly string[],
  native: string,
  /** What is to be known of a port, such as that no server has it, and what that column is called. */
  status?: { title: string; of: (row: CableRow) => string },
  /** The name of the column with the cable and its modules; '' = none. */
  cable = '',
  /** Said under the table, for whoever has nothing else of the plan. */
  notes: readonly string[] = [],
): string => {
  const rows = tables.flatMap((x) => x.rows.map((r) => ({ x, r, says: status?.of(r) ?? '' })));
  // Nothing to say of any: then there is no such column.
  const said = rows.some((r) => r.says !== '');
  const cabled = cable !== '' && rows.some((x) => x.r.cable !== '');
  const below = notes.length > 0 ? `\r\n${notes.map((n) => csvFile([n], [])).join('')}` : '';
  return `${csvFile(
    [...header, ...(cabled ? [cable] : []), ...(said ? [status!.title] : [])],
    rows.map(({ x, r, says }) => {
      const cells = cableCells(r, native, '');
      // Numbers of VLANs without a comma, which would split the field.
      cells[7] = r.tagged.join(' ');
      return [x.title, ...cells, ...(cabled ? [r.cable] : []), ...(said ? [says] : [])];
    }),
  )}${below}`;
};

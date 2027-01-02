// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Guest } from '../model/guests.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { IFACE_NAME_RE, type NicRound, type ProjectConfig } from '../model/schema.ts';
import { namedNics, nodesWithOwnPorts } from '../model/nicNames.ts';
import { currentReads, type ServerFacts, type ServerIface } from '../model/serverFacts.ts';
import { allNodes } from './networkRenderer.ts';
import { firstPart, guestsOfRound, serverWell } from './updateRound.ts';
import type { CheckLine } from './verifyServers.ts';

/**
 * New, fixed names for the network cards of servers that run: `nic0`, `nic1` and so on, by the
 * network a card is in, so that the same name means the same network on every server. Proxmox's
 * own tool does it (engine/nicRenameScript.ts), server by server, with a restart. Pure.
 */

type Servers = Record<string, ServerFacts>;

/** Named like Proxmox VE does it now: such a card keeps its name, as the tool pins each only once. */
const FIXED = /^nic\d+$/;

export interface Card {
  node: number;
  host: string;
  name: string;
  mac: string;
  up: boolean;
}

/** The cards that get one name: each server has at most one of them. */
export interface CardRow {
  /** What they have in common: a bridge, a place in a bond, a network; or that nothing uses them. */
  key: string;
  use: { kind: 'bridge' | 'bond' | 'network' | 'free'; name: string };
  cards: Card[];
  /** The name for all of them, as proposed. */
  name: string;
}

const natural = new Intl.Collator('en', { numeric: true }).compare;

/** What a card is there for, as the server runs. */
function purposeOf(nic: string, ifaces: readonly ServerIface[]): CardRow['use'] {
  const at = ifaces.find((i) => i.name === nic);
  const master = at?.master ? ifaces.find((i) => i.name === at.master) : undefined;
  if (master?.kind === 'bond') return { kind: 'bond', name: master.name };
  if (master) return { kind: 'bridge', name: master.name };
  // A bridge can be on a VLAN of it.
  const vlans = ifaces.filter((i) => i.name.startsWith(`${nic}.`));
  const above = vlans.find((v) => v.master);
  if (above) return { kind: 'bridge', name: above.master! };
  const cidr = [at, ...vlans].flatMap((i) => i?.addrs ?? []).find((a) => /^\d+(\.\d+){3}\//.test(a)); // prettier-ignore
  if (cidr) return { kind: 'network', name: networkOf(cidr) };
  return { kind: 'free', name: '' };
}

/** `192.0.2.17/24` → `192.0.2.0/24` */
function networkOf(cidr: string): string {
  const [ip, bits] = cidr.split('/');
  const n = Number(bits);
  const value = ip!.split('.').reduce((v, x) => v * 256 + Number(x), 0);
  const size = 2 ** (32 - n);
  const base = Math.floor(value / size) * size;
  return `${[24, 16, 8, 0].map((s) => Math.floor(base / 2 ** s) % 256).join('.')}/${n}`;
}

/** Every card of the servers that were read, by what it is there for, with a name for each. */
export function cardRows(config: ProjectConfig, servers: Servers): CardRow[] {
  const reads = currentReads(servers);
  const rows = new Map<string, Omit<CardRow, 'name'>>();
  for (const n of allNodes(config)) {
    const facts = reads[String(n.index)];
    if (!facts) continue;
    const seen = new Map<string, number>();
    for (const nic of [...facts.nics].sort((a, b) => natural(a.name, b.name))) {
      const use = purposeOf(nic.name, facts.live.ifaces);
      const group = `${use.kind} ${use.name}`;
      const i = seen.get(group) ?? 0;
      seen.set(group, i + 1);
      const key = `${group} ${i}`;
      const row = rows.get(key) ?? { key, use, cards: [] };
      row.cards.push({
        ...{ node: n.index, host: facts.host, name: nic.name, mac: nic.mac.toLowerCase() },
        up: facts.live.ifaces.find((x) => x.name === nic.name)?.up ?? false,
      });
      rows.set(key, row);
    }
  }
  const order = [...rows.values()].sort(
    (a, b) =>
      Number(a.use.kind === 'free') - Number(b.use.kind === 'free') ||
      natural(a.use.name, b.use.name) ||
      natural(a.key, b.key),
  );
  return named(order);
}

/** Names that some of the cards have already come first; the others get the lowest free number. */
function named(rows: Omit<CardRow, 'name'>[]): CardRow[] {
  const cards = rows.flatMap((r) => r.cards);
  const names = new Map<string, string>();
  const free = (row: Omit<CardRow, 'name'>, name: string) =>
    ![...names.values()].includes(name) &&
    // Another card of one of these servers has it, and keeps it.
    !row.cards.some((c) => cards.some((x) => x.node === c.node && x.name === name && x !== c));
  for (const row of rows) {
    const has = row.cards.map((c) => c.name).filter((n) => FIXED.test(n));
    const most = [...new Set(has)].sort(
      (a, b) =>
        has.filter((n) => n === b).length - has.filter((n) => n === a).length || natural(a, b),
    );
    const name = most.find((n) => free(row, n));
    if (name) names.set(row.key, name);
  }
  for (const row of rows) {
    if (names.has(row.key)) continue;
    let i = 0;
    while (!free(row, `nic${i}`)) i++;
    names.set(row.key, `nic${i}`);
  }
  return rows.map((r) => ({ ...r, name: names.get(r.key)! }));
}

export type NameProblem = 'form' | 'twice' | 'taken';
/** Proxmox VE takes only such names for cards of its own; Linux allows 15 characters. */
const CARD_NAME = /^(nic|en|eth)[a-zA-Z0-9_]{1,12}$/;

/** What is wrong with a name typed in; null = it can be used. */
export function nameProblem(rows: readonly CardRow[], at: CardRow): NameProblem | null {
  if (!CARD_NAME.test(at.name) || !IFACE_NAME_RE.test(at.name)) return 'form';
  const nodes = new Set(at.cards.map((c) => c.node));
  const on = (r: CardRow) => r.cards.some((c) => nodes.has(c.node));
  if (rows.some((r) => r.key !== at.key && r.name === at.name && on(r))) return 'twice';
  const taken = rows.some(
    (r) => r.key !== at.key && r.cards.some((c) => nodes.has(c.node) && c.name === at.name),
  );
  return taken ? 'taken' : null;
}

export interface Rename {
  from: string;
  to: string;
  mac: string;
}
/** What changes on each server; one where all is right already is not in it. */
export function renamesOf(rows: readonly CardRow[]): Record<string, Rename[]> {
  const out: Record<string, Rename[]> = {};
  for (const r of rows)
    for (const c of r.cards)
      if (c.name !== r.name && !FIXED.test(c.name))
        (out[String(c.node)] ??= []).push({ from: c.name, to: r.name, mac: c.mac });
  return out;
}

/** Cards that keep a name of theirs although the others of the same network get another one. */
export const keptCards = (rows: readonly CardRow[]): { card: Card; name: string }[] =>
  rows.flatMap(
    (r) =>
    r.cards.filter((c) => FIXED.test(c.name) && c.name !== r.name).map((card) => ({ card, name: r.name })), // prettier-ignore
  );

// ------------------------------------------------------------------ before it starts

/** What stands in the way of the names, besides what every round needs (engine/updateRound.ts). */
export function beforeRename(
  config: ProjectConfig,
  servers: Servers,
  open: { updates: boolean },
  locale: Locale,
): CheckLine[] {
  const t = MESSAGES[locale].guided.nics.before;
  const reads = currentReads(servers);
  const lines: CheckLine[] = [];
  const hosts = allNodes(config).map((n) => ({ host: n.hostname, facts: reads[String(n.index)] }));
  const names = (of: typeof hosts) => of.map((h) => h.facts?.host ?? h.host).join(', ');
  const old = hosts.filter((h) => h.facts && Number(h.facts.pveVersion.split('.')[0]) < 9);
  if (old.length > 0) lines.push({ state: 'fail', text: t.version(names(old)) });
  const noMac = hosts.filter((h) => h.facts?.nics.some((n) => !MAC.test(n.mac)));
  if (noMac.length > 0) lines.push({ state: 'fail', text: t.noMac(names(noMac)) });
  if (open.updates) lines.push({ state: 'fail', text: t.updates });
  lines.push({ state: 'unknown', text: t.console });
  return lines;
}
export const MAC = /^[0-9a-f]{2}(:[0-9a-f]{2}){5}$/i;

// ------------------------------------------------------------------ the round

export function startNicRound(
  config: ProjectConfig,
  servers: Servers,
  names: Record<string, Rename[]>,
  now: Date,
  /** Of the project: they say where the disks are. */
  known: readonly Guest[] = [],
): NicRound {
  const { guests } = guestsOfRound(config, servers, known);
  const reads = currentReads(servers);
  const count = (node: string) => guests.filter((g) => g.node === reads[node]?.host).length;
  const at = now.toISOString();
  /** The cards of each server as they are now, with the names they will have. */
  const cards = Object.entries(names).map(([node, list]) => ({
    node,
    all: list.flatMap((r) => {
      const now = reads[node]?.live.ifaces.find((i) => i.name === r.from);
      return now ? [{ to: r.to, master: now.master, up: now.up }] : [];
    }),
  }));
  return {
    startedAt: at,
    // The server with the fewest guests first: when something goes wrong, it hits the least.
    order: Object.keys(names)
      .sort((a, b) => count(a) - count(b) || Number(a) - Number(b))
      .map(Number),
    done: {},
    skipped: [],
    part: firstPart(config),
    since: at,
    guests,
    names,
    uses: Object.fromEntries(cards.map(({ node, all }) => [node, Object.fromEntries(all.filter((c) => c.master).map((c) => [c.to, c.master]))])), // prettier-ignore
    linked: Object.fromEntries(cards.map(({ node, all }) => [node, all.filter((c) => c.up).map((c) => c.to)])), // prettier-ignore
  };
}

/** Whom a server asks after its restart whether the network is there: the gateway, then the others. */
export function peersOf(node: number, servers: Servers): string[] {
  const reads = currentReads(servers);
  const own = reads[String(node)];
  const others = Object.entries(reads).filter(([k]) => k !== String(node));
  const address = (f: ServerFacts) => f.management?.cidr.split('/')[0] ?? '';
  return [...new Set([own?.management?.gateway ?? '', ...others.map(([, f]) => address(f))])]
    .filter((a) => /^\d{1,3}(\.\d{1,3}){3}$/.test(a))
    .slice(0, 8);
}

/** How the server is under its new names, from a read made since. */
export function afterRename(
  round: NicRound,
  node: number,
  config: ProjectConfig,
  servers: Servers,
  locale: Locale,
): CheckLine[] {
  const t = MESSAGES[locale].guided.nics.after;
  const f = currentReads(servers)[String(node)];
  if (!f || !(Date.parse(f.collectedAt) > Date.parse(round.since)))
    return [{ state: 'unknown', text: MESSAGES[locale].guided.updates.after.notRead }];
  const renames = round.names[String(node)] ?? [];
  const lines: CheckLine[] = [];
  const wrong = renames.filter((r) => !f.nics.some((n) => n.name === r.to && n.mac.toLowerCase() === r.mac)); // prettier-ignore
  if (wrong.length === 0) lines.push({ state: 'pass', text: t.named(renames.length) });
  else if (wrong.every((r) => f.nics.some((n) => n.name === r.from)))
    lines.push({ state: 'fail', text: t.oldNames });
  else lines.push({ state: 'fail', text: t.notNamed(wrong.map((r) => r.to).join(', ')) });
  // A bridge or bond that lost its card runs, but leads nowhere.
  const iface = (name: string) => f.live.ifaces.find((i) => i.name === name);
  const was = round.uses?.[String(node)] ?? {};
  const loose = renames.filter((r) => was[r.to] && iface(r.to) && iface(r.to)!.master !== was[r.to]); // prettier-ignore
  if (loose.length > 0)
    lines.push({ state: 'fail', text: t.loose(loose.map((r) => `${r.to} (${was[r.to]})`).join(', ')) }); // prettier-ignore
  else if (wrong.length === 0) lines.push({ state: 'pass', text: t.inPlace });
  const dark = renames.filter((r) => round.linked?.[String(node)]?.includes(r.to) && iface(r.to)?.up === false); // prettier-ignore
  if (dark.length > 0)
    lines.push({ state: 'fail', text: t.dark(dark.map((r) => r.to).join(', ')) });
  return [...lines, ...serverWell(f, config, locale)];
}

/** The design with the names one server has now; it says how the cluster is and is no edit. */
export function withCardNames(
  config: ProjectConfig,
  node: number,
  renames: readonly Rename[],
): ProjectConfig {
  const next = structuredClone(config);
  const to = new Map(renames.map((r) => [r.from, r.to]));
  const { network } = next;
  const sockets = network.sockets?.[String(node)];
  if (sockets)
    network.sockets![String(node)] = Object.fromEntries(
      Object.entries(sockets).map(([name, x]) => [to.get(name) ?? name, x]),
    );
  const own = network.nodePorts?.[String(node)];
  const full = (n: number) => {
    const groups = (own && n === node ? own.nicGroups : network.nicGroups).map((g) =>
      Array.from({ length: g.count }, () => ''),
    );
    for (const nic of namedNics(config, n)) groups[nic.group]![nic.position] = nic.name;
    return groups;
  };
  const mine = full(node).map((g) => g.map((name) => to.get(name) ?? name));
  if (own) {
    own.nicGroups = own.nicGroups.map((g, i) => ({ ...g, names: mine[i]! }));
    return next;
  }
  // The other servers with the same ports keep the names they have.
  const apart = new Set(nodesWithOwnPorts(config));
  const shared = allNodes(config).map((n) => n.index).filter((n) => !apart.has(n)); // prettier-ignore
  const names = new Map(shared.map((n) => [n, n === node ? mine : full(n)]));
  const common = names.get(shared[0]!)!;
  network.nicGroups = network.nicGroups.map((g, i) => ({ ...g, names: common[i]! }));
  const differ = [...names].filter(([, g]) => JSON.stringify(g) !== JSON.stringify(common));
  if (differ.length > 0)
    network.nodeNicNames = Object.fromEntries(differ.map(([n, g]) => [String(n), g])); // prettier-ignore
  else delete network.nodeNicNames;
  return next;
}

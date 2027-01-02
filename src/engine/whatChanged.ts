// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../model/maintenance.ts';
import { canLacp } from '../model/switches.ts';
import { switchesActAsOne } from '../model/derive.ts';
import {
  backupHosts,
  backupSwitches,
  qdeviceSwitches,
  storageSwitches,
  switchedStorages,
} from './switchFailure.ts';
import { cableName, switchFaces } from './switchFaces.ts';
import { subscriptionOpen } from './openItems.ts';
import { plugName } from './plugs.ts';
import { guestDiskGb } from './guestList.ts';
import { NIC_SPEED_LABEL, roomName } from '../model/derive.ts';
import { deviceLabel } from './deviceList.ts';
import type { Locale } from '../i18n/types.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { switchKey, networkSwitches, THIRD_SWITCH } from '../model/switches.ts';
import { uplinksOf, serverCablings } from './switchFailure.ts';
import { planForNode, planNetwork } from './networkGenerator.ts';
import { oobPlan, realPorts } from './oobPlan.ts';
import { configForNode, namedNics } from '../model/nicNames.ts';
import { cableRuns, portCable } from './cables.ts';
import { nicSummary } from './inventory.ts';
import { allNodes } from './networkRenderer.ts';
import { MESSAGES, type Messages } from '../i18n/messages.ts';
import { TIER_NAME } from '../model/licensing.ts';
import { peopleOf } from '../model/people.ts';
import { omit } from '../lib/omit.ts';
import { billOfMaterials } from './billOfMaterials.ts';
import { stable } from '../lib/mergeProjects.ts';
import type { NicSpeed, ProjectConfig, ProjectData } from '../model/schema.ts';
import { deviceAreaOf, deviceChanges } from './changedDevices.ts';
import { SEARCH_FIELDS } from './searchFields.ts';

/**
 * What differs between two versions of a project, setting by setting, in the words of the page:
 * complete, as every value is looked at, not only those somebody thought of. Pure.
 */
export interface Changed {
  /** The setting, or the part of the project. */
  label: string;
  /** Field in the design, to go there. */
  field?: string;
  /** The server it is about, by its number. */
  server?: number;
  /** Values that can be said in a word; '' = more than that. */
  from: string;
  to: string;
}

type Path = (string | number)[];
const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);

/** Every value that differs, as deep as it goes; lists of another length are one. */
function leaves(a: unknown, b: unknown, path: Path, out: { path: Path; a: unknown; b: unknown }[]) {
  if (stable(a) === stable(b)) return;
  if (isObj(a) && isObj(b))
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)]))
      leaves(a[k], b[k], [...path, k], out);
  else if (Array.isArray(a) && Array.isArray(b) && a.length === b.length)
    a.forEach((v, i) => leaves(v, b[i], [...path, i], out));
  else out.push({ path, a, b });
}

const QUIET = new Set(['made', 'updatedAt', 'createdAt']);

/** The setting a path in the design belongs to: the longest one that begins like it. */
export function settingAt(path: Path): { field: string; label: (t: Messages) => string } | null {
  for (let n = path.length; n > 1; n--) {
    const field = path.slice(0, n).join('.');
    const found = SEARCH_FIELDS.find((f) => f.field === field);
    if (found) return found;
  }
  return null;
}

/** How a value is said; '' = it is more than a word. */
export function valueText(v: unknown, t: Messages): string {
  if (typeof v === 'boolean') return v ? t.engine.report.yes : t.engine.report.no;
  if (typeof v === 'number') return t.common.num(String(v));
  // A short list of names or addresses, such as the time servers.
  const text = Array.isArray(v) && v.every((x) => typeof x === 'string') ? v.join(', ') : v;
  return typeof text === 'string' && text.length <= 60 ? text : '';
}

/** What the design keeps as a code, in words; null = it cannot be said in a few. */
function wordsFor(path: Path, v: unknown, t: Messages): string | null {
  const at = path.slice(1).join('.');
  if (v === undefined || v === '') return '–';
  if (at === 'storage.primary')
    return (t.common.labels.primaryStorage as Record<string, string>)[String(v)] ?? null;
  const plug = (x: unknown) => (x === 'sfp' ? 'SFP+' : x === 'rj45' ? 'RJ45' : null);
  if (/^network\.jacks/.test(at)) {
    const w = t.netStart.have;
    if (!isObj(v)) return plug(v);
    const said = [v.servers ? `${w.servers}: ${plug(v.servers) ?? ''}` : '', isObj(v.switches) ? `${w.switches}: ${Object.entries(v.switches).map(([id, x]) => `${/^\d+$/.test(id) ? String.fromCharCode(65 + Number(id)) : id.toUpperCase()}: ${plug(x) ?? ''}`).join(', ')}` : '']; // prettier-ignore
    return said.filter(Boolean).join(', ') || '–';
  }
  if (/^network\.router/.test(at)) {
    const kind = isObj(v) ? v.kind : path.at(-1) === 'kind' ? v : undefined;
    const names = t.engine.router.box as Record<string, unknown>;
    return typeof kind === 'string' && typeof names[kind] === 'string' ? names[kind] : null;
  }
  if ((at === 'network.sdn.vnets' || at === 'network.guestVlans') && Array.isArray(v))
    return v.map((x) => (isObj(x) ? `${String(x.alias || x.name || x.id || '')} (VLAN ${String(x.tag ?? x.vlan ?? '–')})`.trim() : '')).join(', ') || '–'; // prettier-ignore
  if (/uplink(?:\.pick)?$/i.test(at)) return v === null ? '–' : typeof v === 'string' ? v.toUpperCase() : null; // prettier-ignore
  if (at === 'storage.extra' && Array.isArray(v))
    return v.map((x) => (isObj(x) ? String(x.id) : '')).join(', ') || '–';
  if (/(?:^|\.)media$/.test(at)) return (t.engine.bom.media as Record<string, string>)[String(v)] ?? null; // prettier-ignore
  if (/^backup\.(?:subscription|pbsSubscription)$/.test(at)) return v === 'none' ? '–' : (TIER_NAME[v as keyof typeof TIER_NAME] ?? null); // prettier-ignore
  if (at === 'backup.repository')
    return v === 'enterprise' ? t.engine.report.yes : t.engine.report.no;
  if (/(?:ssdClass|Ssd|\.ssd)$/.test(at)) return (t.common.labels.ssdClass as Record<string, string>)[String(v)] ?? null; // prettier-ignore
  return null;
}

/** Part of an area with a name of its own: `network.switch`. */
const partOf = (path: Path): string => path.slice(0, 2).join('.');

/** What a path is called; `config` first for the design. */
export function pathLabel(path: Path, t: Messages): { label: string; field?: string } {
  const w = t.projects.whatChanged;
  const [part, ...rest] = path;
  if (part !== 'config')
    return { label: (w.parts as Record<string, string>)[String(part)] ?? w.other };
  const s = settingAt(rest);
  const names = w.areas as Record<string, string>;
  // The label of the field itself may only make sense beside the field.
  if (s) return { label: names[s.field] ?? s.label(t), field: s.field };
  return { label: names[partOf(rest)] ?? names[String(rest[0])] ?? w.other };
}

/** Read from the servers, not changed by anybody. */
const READ = new Set(['servers', 'backupServer', 'asRuns', 'leftRound', 'updateRound', 'nicRound']);

/** The sum of the guests as they run at the moment: it goes along, and nobody has set it. */
const isGuestSum = (path: Path, p: ProjectData): boolean =>
  /^config\.cluster\.compute\.counted/.test(path.join('.')) ||
  (/^config\.cluster\.compute\.planned(?:Vcpu|RamGb)$/.test(path.join('.')) &&
    p.config?.cluster?.compute?.loadFrom === 'guests');

/** What somebody changed, as the names of settings (`config.storage.primary`) and parts. */
export function changedKeys(before: ProjectData, after: ProjectData): string[] {
  const areas = MESSAGES.en.projects.whatChanged.areas;
  const all: { path: Path; a: unknown; b: unknown }[] = [];
  leaves(before, after, [], all);
  const keys = all
    .filter(
      ({ path }) =>
        !READ.has(String(path[0])) &&
        path.join('.') !== 'config.report.level' &&
        // How StrataProx keeps the picture of the switches.
        path.slice(0, 4).join('.') !== 'config.network.switch.drawn' &&
        !QUIET.has(String(path.at(-1))) &&
        !isGuestSum(path, after),
    ) // prettier-ignore
    .map(({ path: [part, ...rest] }) =>
      part === 'config'
        ? `config.${settingAt(rest)?.field ?? (partOf(rest) in areas ? partOf(rest) : String(rest[0]))}`
        : String(part),
    );
  return [...new Set(keys)];
}
/** What such a name is called. */
export const keyLabel = (key: string, t: Messages): string => pathLabel(key.split('.'), t).label;

/** `pbs+veeam` or `none` is how the file says it, no word for a person. */
const isCode = (v: unknown): boolean => typeof v === 'string' && /^[a-z]+(?:[-+_][a-z]+)*$/.test(v);

/** What says how the ports of the servers are: told server by server, with what stands there. */
const PORTS = new Set(['nicGroups', 'nodePorts', 'noCable', 'cables', 'portSwitch', 'nodeSwitches']); // prettier-ignore

/** Which switch each port of a server goes to, by the name of the port. */
function switchOfPorts(c: ProjectConfig, node: number, locale: Locale): Map<string, string> {
  const base = planNetwork(c);
  const at = serverCablings(c, base).find((s) => s.index === node);
  if (!at || networkSwitches(c).length < 2) return new Map();
  return new Map(
    uplinksOf(at.plan).flatMap((l) =>
      l.members.flatMap((m, i) => {
        const sw = at.cabling[l.name]?.[i];
        return sw === undefined || isWithoutCable(c, node, m.ref) ? [] : [[m.name, deviceLabel(c, switchKey(sw), locale)] as const]; // prettier-ignore
      }),
    ),
  );
}

/** Ports of a server that carry something. */
const usedPorts = (c: ProjectConfig, node: number): ReadonlySet<string> => {
  const plan = planForNode(c, node, planNetwork(c));
  return new Set([...plan.links.filter((l) => !l.purposes.includes('unused')).flatMap((l) => l.members.map((m) => m.name)), ...(plan.mesh?.ports ?? [])]); // prettier-ignore
};

/** `pve3: 2 × 1 GbE + 2 × 25 GbE → …`, the ports without a cable, and the cables that are others. */
function portChanges(before: ProjectConfig, after: ProjectConfig, t: Messages): Changed[] {
  const locale = t === MESSAGES.de ? 'de' : 'en';
  const w = t.projects.whatChanged;
  const kindText = (c: ProjectConfig, ref: string, speed: NicSpeed, n: number) => {
    const { kind, module } = portCable(c, ref, speed, n);
    return `${t.wizard.cable.row[kind]}${module ? w.withModule : ''}`;
  };
  const hosts = new Map(
    [...allNodes(before), ...allNodes(after)].map((n) => [n.index, n.hostname]),
  );
  const there = (c: ProjectConfig, n: number) => n <= Math.max(1, c.cluster.nodeCount);
  return [...hosts].flatMap(([n, host]): Changed[] => {
    // A server that comes or goes is told as that; what a new one has no cable for is not.
    if (!there(after, n)) return [];
    const isNew = !there(before, n);
    const [a, b] = [before, after].map((c) => {
      if (!there(c, n)) return { ports: '', out: '', cables: new Map(), to: new Map(), chosen: new Set<string>() }; // prettier-ignore
      const nics = namedNics(c, n);
      const without = c.network.noCable?.[String(n)] ?? [];
      return {
        ports: [nicSummary(configForNode(c, n).network.nicGroups, locale), c.network.nodePorts?.[String(n)]?.jack && plugName(c.network.nodePorts[String(n)]!.jack!, '10G')].filter(Boolean).join(', '), // prettier-ignore
        out: nics.filter((x) => without.includes(`${x.group}.${x.position}`)).map((x) => x.name).join(', '), // prettier-ignore
        // A port nothing is plugged into has no cable that could be another one.
        cables: new Map(nics.filter((x) => usedPorts(c, n).has(x.name)).map((x) => [x.name, kindText(c, `${x.group}.${x.position}`, x.speed, n)])), // prettier-ignore
        to: switchOfPorts(c, n, locale),
        chosen: new Set(nics.filter((x) => configForNode(c, n).network.cables?.[`${x.group}.${x.position}`]?.kind).map((x) => x.name)), // prettier-ignore
      };
    }) as [PortFacts, PortFacts];
    if (isNew) return b.out ? [{ label: w.withoutCable(host), field: 'network.noCable', from: '–', to: b.out }] : []; // prettier-ignore
    // Of several new ports all are told, or the one that is as usual seems to be forgotten.
    const fresh = [...b.cables.keys()].some((name) => !a.cables.has(name) && b.chosen.has(name));
    const other = [...b.cables].filter(([name, kind]) => (a.cables.has(name) ? a.cables.get(name) !== kind : fresh)); // prettier-ignore
    const moved = [...b.to].filter(([name, sw]) => a.to.has(name) && a.to.get(name) !== sw);
    return [
      ...(a.ports !== b.ports ? [{ label: w.portsOf(host), field: 'network.nicGroups', server: n, from: a.ports, to: b.ports }] : []), // prettier-ignore
      ...(a.out !== b.out ? [{ label: w.withoutCable(host), field: 'network.noCable', server: n, from: a.out || '–', to: b.out || '–' }] : []), // prettier-ignore
      ...other.map(([name, kind]) => ({ label: w.cableOf(`${host} ${name}`), field: 'network.nicGroups', server: n, from: a.cables.get(name) ?? '–', to: kind })), // prettier-ignore
      ...moved.map(([name, sw]) => ({ label: w.switchOf(`${host} ${name}`), field: 'network.nicGroups', server: n, from: a.to.get(name)!, to: sw })), // prettier-ignore
    ];
  });
}
/** What somebody said on the order list, with the name of the line it is about. */
function orderChanges(before: ProjectConfig, after: ProjectConfig, t: Messages): Changed[] {
  const locale = t === MESSAGES.de ? 'de' : 'en';
  const w = t.projects.whatChanged.order;
  const [a, b] = [before.order ?? {}, after.order ?? {}];
  const lines = [after, before].flatMap((c) => billOfMaterials(c, planNetwork(c), locale));
  const nameOf = (key: string) => {
    const own = /^switch-(?:own-)?(\d+)$/.exec(key);
    return (
      (t.engine.bom.groups as Record<string, string>)[key] ??
      lines.find((l) => l.key === key || l.id === key)?.item ??
      (own ? deviceLabel(after, switchKey(Number(own[1])), locale) : key)
    );
  };
  const each = <V>(
    of: (o: typeof a) => Record<string, V> | undefined,
    label: (x: string) => string,
    say: (v: V | undefined) => string,
  ) =>
    // prettier-ignore
    [...new Set([...Object.keys(of(a) ?? {}), ...Object.keys(of(b) ?? {})])]
      .filter((k) => of(a)?.[k] !== of(b)?.[k])
      .map((k) => ({ label: label(nameOf(k)), from: say(of(a)?.[k]), to: say(of(b)?.[k]) }));
  const { yes, no } = t.engine.report;
  const rest = (o: typeof a) => omit(o, 'models', 'there', 'prices', 'serversHold', 'serversThere', 'cables'); // prettier-ignore
  const nameOfRun = (key: string): string => {
    const r = [...runs[1]!, ...runs[0]!].find((x) => x.key === key);
    const m = t.engine.bom;
    return !r ? key : r.use === 'device' ? m.device[r.device!](r.storage ?? '') : m.use[r.use as 'oob' | 'peer' | 'link']; // prettier-ignore
  };
  /** A cable of a device: its kind, its length and how fast. */
  const runs = [before, after].map((c) => cableRuns(c, planNetwork(c)));
  const cableSays = (i: 0 | 1, key: string): string => {
    const r = runs[i]!.find((x) => x.key === key);
    return r ? [t.wizard.cable.row[r.cable.kind] + (r.cable.module ? t.projects.whatChanged.withModule : ''), `${t.common.num(NIC_SPEED_LABEL[r.speed])}`, r.cable.lengthM ? `${t.common.num(String(r.cable.lengthM))} m` : ''].filter(Boolean).join(', ') : '–'; // prettier-ignore
  };
  const cabled = [...new Set([...Object.keys(a.cables ?? {}), ...Object.keys(b.cables ?? {})])].filter((k) => stable(a.cables?.[k]) !== stable(b.cables?.[k])); // prettier-ignore
  const servers = (o: typeof a) => (o.serversThere ?? []).map((n) => allNodes(after)[n - 1]?.hostname ?? String(n)).join(', ') || '–'; // prettier-ignore
  return [
    ...each((o) => o.models, w.model, (v) => v || '–'), // prettier-ignore
    ...each((o) => o.there, w.there, (v) => (v ? yes : no)), // prettier-ignore
    ...(servers(a) !== servers(b) ? [{ label: w.there(t.engine.bom.groups.servers), from: servers(a), to: servers(b) }] : []), // prettier-ignore
    ...each((o) => o.prices, w.price, (v) => (v === undefined ? '–' : t.common.num(String(v)))), // prettier-ignore
    ...cabled.map((k) => ({ label: t.projects.whatChanged.cableOf(nameOfRun(k)), from: cableSays(0, k), to: cableSays(1, k) })), // prettier-ignore
    ...(stable(rest(a)) !== stable(rest(b)) ? [{ label: w.other, from: '', to: '' }] : []),
  ];
}

type PortFacts = { ports: string; out: string; cables: Map<string, string>; to: Map<string, string>; chosen: Set<string> }; // prettier-ignore

/** The guests that are in both and say something else, each with what it was and is. */
function guestEdits(before: ProjectData, after: ProjectData, t: Messages): Changed[] {
  const w = t.projects.whatChanged;
  const says = (g: ProjectData['guests'][number]): string[] => [
    g.name,
    `${g.cores} vCPU`,
    `${t.common.num(String(g.memoryGb))} GB RAM`,
    `${t.common.num(String(guestDiskGb(g)))} GB`,
    g.storage,
    [g.network, ...g.nets.map((n) => n.network)].join(' + '),
    g.ha ? 'HA' : '', // prettier-ignore
  ];
  return after.guests.flatMap((b) => {
    const a = before.guests.find((g) => g.id === b.id);
    if (!a || stable(a) === stable(b)) return [];
    const [x, y] = [says(a), says(b)];
    const other = x.map((v, i) => [v, y[i]!] as const).filter(([v, n]) => v !== n);
    return [{
      label: w.guest(`${a.name || b.name} (${b.id})`),
      // Something else on its page, such as a start order: that it changed is all that can be said here.
      from: other.map(([v]) => v || '–').join(', '),
      to: other.map(([, n]) => n || '–').join(', '),
    }]; // prettier-ignore
  });
}

/** The switches every device beside the servers is plugged into. */
const waysOf = (c: ProjectConfig) => [
  switchedStorages(c).map((p) => [p.id, storageSwitches(c, p)]),
  c.cluster.qdevice === 'available' ? qdeviceSwitches(c) : [],
  backupHosts(c).map((h) => [h, backupSwitches(c, h)]),
];

export function whatChanged(before: ProjectData, after: ProjectData, t: Messages): Changed[] {
  const all: { path: Path; a: unknown; b: unknown }[] = [];
  leaves(before, after, [], all);
  const out = new Map<string, Changed>();
  const ports = all.some(({ path }) => path[0] === 'config' && path[1] === 'network' && PORTS.has(String(path[2]))) ? portChanges(before.config, after.config, t) : []; // prettier-ignore
  for (const x of ports) out.set(x.label, x);
  if (all.some(({ path }) => path[0] === 'config' && path[1] === 'order'))
    for (const x of orderChanges(before.config, after.config, t)) out.set(x.label, x);
  /** Areas that say it device by device, once each; false = nothing could be said there. */
  const areas = new Map<number, boolean>();
  for (const { path, a, b } of all) {
    if (QUIET.has(String(path.at(-1))) || isGuestSum(path, after)) continue;
    if (ports.length > 0 && path[0] === 'config' && path[1] === 'network' && PORTS.has(String(path[2]))) continue; // prettier-ignore
    if (path[0] === 'config' && path[1] === 'order') continue;
    const area = path[0] === 'config' ? deviceAreaOf(path.slice(1)) : -1;
    if (area >= 0) {
      if (!areas.has(area)) {
        const rows = deviceChanges(area, before.config, after.config, t);
        areas.set(area, rows.length > 0);
        // Two devices can have one name: then the second line says the same setting again.
        for (const r of rows)
          out.set(out.has(r.label) ? `${area} ${out.size} ${r.label}` : r.label, r);
      }
      // Where something stands: said device by device, or nothing stands anywhere else (round 31).
      if (areas.get(area) || path[1] === 'rooms') continue;
    }
    // Ticked off and on again it is written down another way, and every cable is where it was.
    if (/uplink/i.test(path.slice(1).join('.')) && path[0] === 'config' && path[1] !== 'network' && stable(waysOf(before.config)) === stable(waysOf(after.config))) continue; // prettier-ignore
    // One switch for two things: whether they act as one is what somebody has answered.
    if (
      path.join('.') === 'config.network.switch.lacp8023ad' &&
      [0, 1].every((i) => canLacp(before.config, i) === canLacp(after.config, i))
    ) {
      // prettier-ignore
      const h = t.netStart.have;
      const say = (c: ProjectConfig) => (switchesActAsOne(c) ? h.asOneYes : h.asOneNo);
      if (say(before.config) !== say(after.config)) out.set(h.asOne, { label: h.asOne, field: 'network.have.asOne', from: say(before.config), to: say(after.config) }); // prettier-ignore
      continue;
    }
    // How StrataProx keeps the picture of the switches: nobody has changed anything there.
    if (path.slice(0, 4).join('.') === 'config.network.switch.drawn') continue;
    // Kept by the page itself when a running cluster is opened for the first time.
    if (path[0] === 'asRuns' && path.length === 1 && a === undefined) continue;
    // Only how the third one is remembered once remote maintenance has gone to another: it was there.
    if (path.join('.') === 'config.network.switch.third' && stable(before.config.network.oob) !== stable(after.config.network.oob)) continue; // prettier-ignore
    if (path.slice(0, 3).join('.') === 'config.rooms.names') {
      for (const [i, room] of (['a', 'b', 'c', 'd'] as const).entries()) {
        const [from, to] = [before, after].map((p) =>
          room === 'd' ? p.config.rooms.names[i]?.trim() || 'D' : roomName(p.config, room),
        ) as [string, string];
        if (from !== to) out.set(`room ${room}`, { label: `${t.projects.whatChanged.areas['rooms.names']} (${room.toUpperCase()})`, field: 'rooms.names', from, to }); // prettier-ignore
      }
      continue;
    }
    if (path.slice(0, 3).join('.') === 'config.network.portVlans') {
      const locale = t === MESSAGES.de ? 'de' : 'en';
      const w0 = t.projects.whatChanged.devices;
      const a = before.config.network.portVlans ?? {};
      const b = after.config.network.portVlans ?? {};
      const say = (v: (typeof a)[string] | undefined): string =>
        v ? [v.untagged === null ? '' : `${w0.untagged}: ${v.untagged === 'native' ? '–' : v.untagged}`, v.tagged.length > 0 ? `${w0.tagged}: ${v.tagged.join(', ')}` : ''].filter(Boolean).join('; ') || '–' : '–'; // prettier-ignore
      // The keys are of the app: `port.3` is the access point somebody plugged in there (round 28).
      const plugs = [after.config, before.config].flatMap((c) => switchFaces(c, planNetwork(c), {}, locale).flatMap((f) => f.cables)); // prettier-ignore
      const deviceOf = (key: string) => {
        const c = plugs.find((x) => key === x.key || key.startsWith(`${x.key}/`) || x.key.startsWith(`${key}/`)); // prettier-ignore
        return c ? cableName(c) : key.split('/')[0]!;
      };
      for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
        if (stable(a[key]) === stable(b[key])) continue;
        const free = /^port\/(\d+)\/(\d+)$/.exec(key);
        const where = free ? t.projects.whatChanged.devices.port(deviceLabel(after.config, switchKey(Number(free[1])), locale), free[2]!) : deviceOf(key); // prettier-ignore
        out.set(`vlans ${key}`, { label: `${where}: VLAN`, field: 'network.portVlans', from: say(a[key]), to: say(b[key]) }); // prettier-ignore
      }
      continue;
    }
    if (path.slice(0, 3).join('.') === 'config.network.jacks') {
      const { label, field } = pathLabel(path.slice(0, 3), t);
      const say = (c: ProjectConfig) => {
        const own = allNodes(c).flatMap((n) => { const j = c.network.nodePorts?.[String(n.index)]?.jack; return j && j !== c.network.jacks?.servers ? [`${n.hostname}: ${plugName(j, '10G')}`] : []; }); // prettier-ignore
        return [wordsFor(['config', 'network', 'jacks'], c.network.jacks, t) ?? '–', ...own].join(
          ', ',
        );
      };
      out.set(label, { label, ...(field && { field }), from: say(before.config), to: say(after.config) }); // prettier-ignore
      continue;
    }
    if (path.slice(0, 3).join('.') === 'config.network.oob') {
      const w = t.wizard.network;
      const say = (config: ProjectConfig) => {
        const { oob } = config.network;
        return oob.placement === 'none'
          ? w.oobNone
          : [oob.placement === 'shared' ? w.oobShared : w.oobSeparate, oob.placement === 'separate' ? deviceLabel(config, switchKey(oobPlan(config).on ?? THIRD_SWITCH), t === MESSAGES.de ? 'de' : 'en') : '', ...(inManagement(config) ? [w.oobUses] : [oob.subnet, oob.vlan && `VLAN ${oob.vlan}`])].filter(Boolean).join(', '); // prettier-ignore
      };
      const [from, to] = [say(before.config), say(after.config)];
      if (from !== to) {
        out.set(w.oobTitle, { label: w.oobTitle, field: 'network.oob.placement', from, to });
        continue;
      }
      const locale = t === MESSAGES.de ? 'de' : 'en';
      const [was, now] = [before.config, after.config].map((c) => new Map(realPorts(c, locale).map((p) => [`${p.device} (${p.port})`, p.address ?? '–']))) as [Map<string, string>, Map<string, string>]; // prettier-ignore
      for (const label of new Set([...was.keys(), ...now.keys()])) {
        const [a, b] = [was.get(label) ?? '–', now.get(label) ?? '–'];
        if (a !== b) out.set(`oob ${label}`, { label, field: 'network.addressing.devices', from: a, to: b }); // prettier-ignore
      }
      continue;
    }
    // The level stands there from the start, and counts only with the repository that needs it.
    if (/^config\.backup\.(?:repository|subscription)$/.test(path.slice(0, 3).join('.'))) {
      const { label } = pathLabel(['config', 'backup', 'repository'], t);
      const say = (c: ProjectConfig) =>
        // Nobody has chosen yet: the field says “Choose …” then.
        subscriptionOpen(c)
          ? '–'
          : c.backup.repository === 'enterprise'
            ? (wordsFor(['config', 'backup', 'subscription'], c.backup.subscription, t) ?? '–')
            : t.engine.report.no;
      const [from, to] = [say(before.config), say(after.config)];
      if (from !== to) out.set(label, { label, field: 'backup.repository', from, to });
      continue;
    }
    // That somebody pressed “They are right” changes nothing in the design.
    if (path.slice(0, 3).join('.') === 'config.meta.confirmed') {
      const h = t.netStart.have;
      const said = [before, after].map(
        (p) => p.config?.meta?.confirmed?.includes('asOne') === true,
      );
      if (said[0] !== said[1]) out.set(h.asOne, { label: h.asOne, field: 'network.have.asOne', from: said[0] ? h.asOneYes : h.unknown, to: said[1] ? h.asOneYes : h.unknown }); // prettier-ignore
      continue;
    }
    if (path.slice(0, 3).join('.') === 'config.backup.jobs') {
      const jobs = (p: ProjectData) => (p.config?.backup?.jobs ?? []).map((j) => `${j.schedule}${j.storage ? ` → ${j.storage}` : ''}${j.all ? '' : ` (${j.guests.length || j.pool})`}`).join('; ') || '–'; // prettier-ignore
      const label = t.projects.whatChanged.areas['backup.jobs'];
      const row = { label, field: 'backup.schedule', from: jobs(before), to: jobs(after) };
      // What is left is how long they are kept, which the field beside it says.
      if (!out.has(label)) out.set(label, row.from === row.to ? { ...row, from: '', to: '' } : row);
      continue;
    }
    if (/^config\.security\.(?:admins|about)$/.test(path.slice(0, 3).join('.'))) {
      const { label, field } = pathLabel(['config', 'security', 'admins'], t);
      const roles = t.admin.people.roles;
      const say = (c: ProjectConfig) => peopleOf(c).map((p) => (p.role === 'all' ? p.name : `${p.name} (${roles[p.role].label})`)).join(', ') || '–'; // prettier-ignore
      out.set(label, { label, ...(field && { field }), from: say(before.config), to: say(after.config) }); // prettier-ignore
      continue;
    }
    const { label: plain, field } = pathLabel(path, t);
    // A part of the project that is no setting: a number from deep inside it would be read as how many.
    if (path[0] === 'guests') {
      for (const g of guestEdits(before, after, t)) out.set(g.label, g);
      // Those that came or went are named beside this list, each by name.
      if (before.guests.length !== after.guests.length && !out.has(plain)) out.set(plain, { label: plain, from: String(before.guests.length), to: String(after.guests.length) }); // prettier-ignore
      continue;
    }
    if (path[0] !== 'config' && path.length > 1) {
      if (!out.has(plain)) out.set(plain, { label: plain, from: '', to: '' });
      continue;
    }
    // Which of the further storages, and in what a disk is counted.
    const of = path.slice(0, 3).join('.') === 'config.storage.extra' && typeof path[3] !== 'undefined' ? [after, before].map((p) => p.config.storage.extra[Number(path[3])]?.id).find(Boolean) : undefined; // prettier-ignore
    const label = of ? `${plain}: ${of}` : plain;
    const unit = path.at(-1) === 'sizeTb' ? ' TB' : '';
    // One side that cannot be said makes the other look like all of it.
    const say = [a, b].every(
      (v) => v === undefined || v === '' || (valueText(v, t) !== '' && !isCode(v)),
    );
    // Sizes nobody has entered yet are kept as 0.
    const isOpen = (v: unknown) => v === 0 && /^(coresPerSocket|ramPerNodeGb|bootDiskGb|.*Tb)$/.test(String(path.at(-1))); // prettier-ignore
    // A number that is kept as a yes or no: two switches, or one.
    const count = field === 'network.switch.redundantSwitches' ? (v: unknown) => (v ? '2' : '1') : null; // prettier-ignore
    const [from, to] = count
      ? [count(a), count(b)]
      : say
        ? ([a, b].map((v) => (isOpen(v) ? '–' : typeof v === 'number' ? `${valueText(v, t)}${unit}` : valueText(v, t))) as [string, string]) // prettier-ignore
        : ['', ''];
    const known = out.get(label);
    const words = from || to ? null : [a, b].map((v) => wordsFor(path, v, t));
    if (!known && words && words[0] !== words[1] && words.every((x) => x !== null)) {
      out.set(label, { label, ...(field && { field }), from: words[0]!, to: words[1]! });
      continue;
    }
    // Several values of one setting: that it changed is enough.
    if (known) Object.assign(known, { from: '', to: '' });
    else out.set(label, { label, ...(field && { field }), from, to });
  }
  return [...out.values()];
}

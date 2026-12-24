import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL, isMetro } from '../model/derive.ts';
import { planStorages } from '../model/extraStorage.ts';
import { deviceName } from '../model/naming.ts';
import type {
  NicSpeed,
  ProjectConfig,
  SwitchFacesConfig,
  SwitchId,
  SwitchItem,
  SwitchPortGroup,
} from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { cableRuns, deviceCables } from './cables.ts';
import { readPlugs } from './cabling.ts';
import { deviceLabel } from './deviceList.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { oobOnSwitch, oobPlan } from './oobPlan.ts';
import { backupSwitch, qdeviceSwitch, storageSwitch, switchCount } from './switchFailure.ts';
import { allRows, switchPortPlan, type SwitchPortRow } from './switchPortPlan.ts';
import { fit } from './topologySvg.ts';

/**
 * The switches as seen from the front: which cable of the plan goes into which port, beside what
 * the user adds of their own. The number of ports is entered; StrataProx arranges the cables until
 * the user moves one. Where the servers were read and the switches say who they are (LLDP), the
 * port they tell counts. Pure.
 */

export type CableOf = 'server' | 'device' | 'mgmt' | 'peer' | 'own';

export interface Plugged {
  /** `server-1/0.1`, `router`, `pbs/1`, `oob/bmc-1`, `peer/1`, or the ID of an own device. */
  key: string;
  of: CableOf;
  /** What is at the other end, and which port there; '' = not told. */
  device: string;
  port: string;
  /** null = of an own device, which goes anywhere. */
  speed: NicSpeed | null;
  /** VLANs and LACP, for what the plan sets up on the port. */
  row?: SwitchPortRow;
  note: string;
  /** The port the switch itself says it is, as last read; '' = not told. */
  read: string;
}

export interface FacePort {
  /** From 1, over all groups. */
  number: number;
  /** As on the switch: `7`, `sfp-sfpplus7`. */
  label: string;
  /** Without the name of its group, which stands above it: `7`. */
  short: string;
  speed: NicSpeed;
  group: number;
  cable: Plugged | null;
  /** The port is slower than what is plugged in. */
  slow: boolean;
}

export interface SwitchFace {
  id: SwitchId;
  /** `Switch A · core-1`. */
  title: string;
  /** Everything that goes to this switch. */
  cables: Plugged[];
  /** Empty while nobody has said how many ports it has. */
  groups: SwitchPortGroup[];
  ports: FacePort[];
  /** What found no port. */
  homeless: Plugged[];
  /** The user has moved something. */
  byUser: boolean;
  /** Cables the switch says are in another port. */
  differs: { cable: Plugged; here: string; there: string }[];
}

const last = (s: string) => s.split('/').at(-1)!;

/** The number in what a switch calls its port: `Gi1/0/24` → 24, `sfp-sfpplus7` → 7. */
function portNumber(read: string): { name: string; number: number } | null {
  const m = /^(.*?)(\d+)$/.exec(last(read).trim());
  if (!m) return null;
  // Other words, such as `Port 24`, are not on the switch.
  const name = /^(?:ether|combo|q?sfp|swp)/i.test(m[1]!) ? m[1]! : '';
  return { name, number: Number(m[2]) };
}

function portsOf(groups: readonly SwitchPortGroup[]): FacePort[] {
  const out: FacePort[] = [];
  let plain = 0;
  groups.forEach((g, group) => {
    for (let i = 1; i <= g.count; i++) {
      const label = g.name ? `${g.name}${i}` : String(++plain);
      const short = g.name ? String(i) : label;
      out.push({ number: out.length + 1, label, short, speed: g.speed, group, cable: null, slow: false }); // prettier-ignore
    }
  });
  return out;
}

/** The port a switch means; null when the picture has none like it. */
function portCalled(ports: readonly FacePort[], read: string): FacePort | null {
  const named = ports.find((p) => p.label.toLowerCase() === last(read).trim().toLowerCase());
  const told = portNumber(read);
  if (named) return named;
  return (told && !told.name && ports.find((p) => p.label === String(told.number))) || null;
}

const SIZES = [8, 16, 24, 48];
/** As switches come, with a little room for what else there is. */
const upTo = (n: number) =>
  SIZES.find((s) => s >= n + 2) ?? Math.min(128, Math.ceil((n + 2) / 8) * 8);

/** A switch that has room for these cables, with the names of the ports where they are known. */
export function suggestedGroups(cables: readonly Plugged[]): SwitchPortGroup[] {
  const need = new Map<string, { name: string; speed: NicSpeed; count: number }>();
  for (const c of cables) {
    const speed = c.speed ?? '1G';
    const told = portNumber(c.read);
    const name = told?.name ?? '';
    const id = `${name} ${speed}`;
    const g = need.get(id) ?? { name, speed, count: 0 };
    g.count = Math.max(g.count + 1, told?.number ?? 0);
    need.set(id, g);
  }
  // Ports with one name are one kind, though a slower cable can be in one of them.
  const kinds = new Map<string, { name: string; speed: NicSpeed; count: number }>();
  for (const g of need.values()) {
    const id = g.name || g.speed;
    const k = kinds.get(id);
    if (!k) kinds.set(id, { ...g });
    else {
      k.count = Math.max(k.count, g.count);
      if (NIC_SPEED_GBPS[g.speed] > NIC_SPEED_GBPS[k.speed]) k.speed = g.speed;
    }
  }
  const list = [...kinds.values()]
    .sort((a, b) => NIC_SPEED_GBPS[a.speed] - NIC_SPEED_GBPS[b.speed])
    .slice(0, 8)
    .map((g) => ({ count: upTo(g.count), speed: g.speed, name: g.name }));
  return list.length > 0 ? list : [{ count: 8, speed: '1G', name: '' }];
}

/** What stands in a port besides the design: its name, or that it is another device. */
export const switchItemName = (o: SwitchItem, locale: Locale): string =>
  o.name || MESSAGES[locale].engine.switchFaces.other;

/** Every cable by the switch it goes to. */
function cablesOf(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts>,
  locale: Locale,
): Map<SwitchId, Plugged[]> {
  const t = MESSAGES[locale].engine.switchFaces;
  const names = MESSAGES[locale].engine.network.oob;
  const out = new Map<SwitchId, Plugged[]>();
  const add = (id: SwitchId, c: Omit<Plugged, 'note' | 'read'> & Partial<Plugged>) =>
    out.set(id, [...(out.get(id) ?? []), { note: '', read: '', ...c }]);
  const count = switchCount(config);
  const at = (index: number) => String(Math.min(index, count - 1)) as SwitchId;
  const nameOf = (key: string) => deviceName(config, key) ?? deviceLabel(config, key, locale);

  const { plugs, order } = readPlugs(config, plan, servers);
  for (const sw of switchPortPlan(config, plan, locale).switches)
    for (const row of allRows(sw)) {
      const told = plugs.find(
        (p) => p.node === row.node && p.nic === row.port && p.name === order[sw.index],
      );
      add(at(sw.index), {
        ...{ key: row.key, of: row.node === 0 ? 'device' : 'server', device: row.host },
        ...{ port: row.port, speed: row.speed, row, read: told?.port ?? '' },
      });
    }

  const main = planStorages(config).find((p) => p.main)?.id;
  for (const run of deviceCables(config, plan)) {
    if (run.device === 'router') continue;
    // A mirrored SAN has one array in each room, both of the main storage.
    const pair = isMetro(config.storage) && run.storage === main;
    const home =
      run.device === 'qdevice'
        ? qdeviceSwitch(config)
        : run.device === 'nas' || run.device === 'san'
          ? storageSwitch(config)
          : backupSwitch(config);
    // As many cables as switches or more reach all of them.
    for (let i = 0; i < run.count; i++) {
      const array = pair ? (i < run.count / 2 ? 'A' : 'B') : '';
      const n = pair ? i % (run.count / 2) : i;
      add(at(run.count > 1 ? n % count : home), {
        key: `${run.key}/${i + 1}`,
        of: 'device',
        device: nameOf(`${run.key}${array}`),
        port: run.count > 1 ? t.port(n + 1) : '',
        speed: run.speed,
      });
    }
  }

  const oob = oobPlan(config, locale);
  const mgmt = (id: SwitchId, p: (typeof oob.ports)[number]) =>
    add(id, { key: `oob/${p.id}`, of: 'mgmt', device: p.device, port: p.port, speed: '1G' });
  for (let i = 0; i < count; i++) oobOnSwitch(oob, i).forEach((p) => mgmt(at(i), p));
  if (oob.placement === 'separate')
    oob.ports.filter((p) => p.cabled && p.switch === null).forEach((p) => mgmt('oob', p));

  const peer = cableRuns(config, plan).find((r) => r.use === 'peer');
  if (peer && count === 2)
    for (const i of [0, 1])
      for (let k = 1; k <= peer.count; k++)
        add(at(i), {
          ...{ key: `peer/${k}`, of: 'peer', speed: peer.speed, port: t.port(k) },
          device: deviceName(config, `switch-${1 - i}`) ?? names.switchName('AB'[1 - i]!, false),
        });

  for (const o of config.switchFaces?.own ?? [])
    if (o.on === 'oob' ? oob.placement === 'separate' : Number(o.on) < count)
      add(o.on, {
        ...{ key: o.id, of: 'own', device: switchItemName(o, locale), port: '' },
        ...{ speed: null, note: o.note },
      });
  return out;
}

/** A free port for the cable: as fast as it, else the next faster one; the links between switches last. */
function freePort(ports: readonly FacePort[], c: Plugged): FacePort | undefined {
  const free = ports.filter((p) => !p.cable);
  const want = c.speed === null ? 0 : NIC_SPEED_GBPS[c.speed];
  const fits = free.filter((p) => NIC_SPEED_GBPS[p.speed] >= want);
  const least = Math.min(...fits.map((p) => NIC_SPEED_GBPS[p.speed]));
  const same = fits.filter((p) => NIC_SPEED_GBPS[p.speed] === least);
  return c.of === 'peer' ? same.at(-1) : same[0];
}

/** Every switch of the design, with its cables and, once it is drawn, its ports. */
export function switchFaces(
  config: ProjectConfig,
  plan: NetworkPlan,
  servers: Record<string, ServerFacts> = {},
  locale: Locale = 'en',
): SwitchFace[] {
  const all = cablesOf(config, plan, servers, locale);
  const count = switchCount(config);
  const ids: SwitchId[] = [
    ...(['0', '1'] as const).slice(0, count),
    ...(config.network.oob.placement === 'separate' ? (['oob'] as const) : []),
  ];
  return ids.map((id) => {
    const cables = all.get(id) ?? [];
    const set = config.switchFaces?.faces[id];
    const key = id === 'oob' ? 'oob' : `switch-${id}`;
    const label = deviceLabel(config, key, locale);
    const name = deviceName(config, key);
    const ports = portsOf(set?.groups ?? []);
    const homeless: Plugged[] = [];
    const differs: SwitchFace['differs'] = [];
    const put = (p: FacePort | undefined | null, c: Plugged): boolean => {
      if (!p || p.cable) return false;
      p.cable = c;
      p.slow = c.speed !== null && NIC_SPEED_GBPS[p.speed] < NIC_SPEED_GBPS[c.speed];
      return true;
    };
    if (set) {
      const place = set.place ?? {};
      const mine = cables.filter((c) => !put(ports[(place[c.key] ?? 0) - 1], c));
      const left = mine.filter((c) => !put(c.read ? portCalled(ports, c.read) : null, c));
      // What needs a fast port comes first, so that a slow cable does not take it.
      const rank = (c: Plugged) => (c.speed === null ? 0 : NIC_SPEED_GBPS[c.speed]);
      const byNeed = left
        .map((c, i) => ({ c, i }))
        .sort((a, b) => Number(a.c.of === 'own') - Number(b.c.of === 'own') || rank(b.c) - rank(a.c) || a.i - b.i); // prettier-ignore
      for (const { c } of byNeed) if (!put(freePort(ports, c), c)) homeless.push(c);
      for (const p of ports) {
        const there = p.cable?.read && portCalled(ports, p.cable.read);
        if (there && there !== p)
          differs.push({ cable: p.cable!, here: p.label, there: there.label });
      }
    }
    return {
      ...{ id, title: name ? `${label} · ${name}` : label, cables },
      ...{ groups: set?.groups ?? [], ports, homeless, byUser: set?.place !== undefined, differs },
    };
  });
}

/** `pve1 eno1`: a cable in one word, for lists and screen readers. */
export const cableName = (c: Plugged): string => [c.device, c.port].filter(Boolean).join(' ');

export const portsInUse = (f: SwitchFace): number => f.ports.filter((p) => p.cable).length;

/** Where everything is now: written down once the user moves something, so that nothing else goes. */
const placesOf = (face: SwitchFace): Record<string, number> =>
  Object.fromEntries(face.ports.flatMap((p) => (p.cable ? [[p.cable.key, p.number]] : [])));

const withFace = (
  all: SwitchFacesConfig | undefined,
  id: SwitchId,
  patch: Partial<NonNullable<SwitchFacesConfig['faces'][SwitchId]>>,
): SwitchFacesConfig => {
  const was = all?.faces[id] ?? { groups: [] };
  return { ...all, faces: { ...all?.faces, [id]: { ...was, ...patch } } };
};

/** The cable goes into port `to`; what was there takes its old place. */
export function withCableAt(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  key: string,
  to: number,
): SwitchFacesConfig {
  const place = placesOf(face);
  const other = face.ports[to - 1]?.cable;
  const from = place[key];
  if (other && other.key !== key) {
    if (from === undefined) delete place[other.key];
    else place[other.key] = from;
  }
  place[key] = to;
  return withFace(all, face.id, { place });
}

/** The places as the switches tell them, for what is said to be elsewhere. */
export function withReadPlaces(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
): SwitchFacesConfig {
  const place = placesOf(face);
  const right = new Map(
    face.differs.map((d) => [d.cable.key, face.ports.find((p) => p.label === d.there)!.number]),
  );
  const taken = new Set(right.values());
  // Whatever only stood there looks for another port.
  for (const [key, port] of Object.entries(place)) if (taken.has(port)) delete place[key];
  for (const [key, port] of right) place[key] = port;
  return withFace(all, face.id, { place });
}

/**
 * Other ports: each cable stays where it is in its group. `from` = which group each one was
 * before, null for a new one; what was in a group that is gone looks for another port.
 */
export function withGroups(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  groups: SwitchPortGroup[],
  from: readonly (number | null)[] = groups.map((_, i) => i),
): SwitchFacesConfig {
  if (!face.byUser) return withFace(all, face.id, { groups });
  const next = portsOf(groups);
  const place = Object.fromEntries(
    face.ports.flatMap((p) => {
      const group = from.indexOf(p.group);
      if (!p.cable || group < 0) return [];
      const at = face.ports.filter((x) => x.group === p.group).indexOf(p);
      const now = next.filter((x) => x.group === group)[at];
      return now ? [[p.cable.key, now.number]] : [];
    }),
  );
  return withFace(all, face.id, { groups, place });
}

/** StrataProx arranges this switch again. */
export function arranged(all: SwitchFacesConfig, id: SwitchId): SwitchFacesConfig {
  return { ...all, faces: { ...all.faces, [id]: { groups: all.faces[id]!.groups } } };
}

/** Without its picture; the own devices on it go with it. Undefined = nothing is left. */
export function withoutFace(all: SwitchFacesConfig, id: SwitchId): SwitchFacesConfig | undefined {
  const faces = { ...all.faces };
  delete faces[id];
  const own = (all.own ?? []).filter((o) => o.on !== id);
  if (Object.keys(faces).length === 0) return undefined;
  return { faces, ...(own.length > 0 ? { own } : {}) };
}

/** Another own device on the switch, in port `port` when that is free; with its ID. */
export function withItem(
  all: SwitchFacesConfig | undefined,
  face: SwitchFace,
  port?: number,
): { next: SwitchFacesConfig; id: string } {
  const own = all?.own ?? [];
  const id = `port.${Math.max(0, ...own.map((o) => Number(o.id.slice(5)))) + 1}`;
  const base = { faces: {}, ...all, own: [...own, { id, on: face.id, name: '', note: '' }] };
  return { next: port ? withCableAt(base, face, id, port) : base, id };
}

export function withoutItem(all: SwitchFacesConfig, id: string): SwitchFacesConfig {
  const own = (all.own ?? []).filter((o) => o.id !== id);
  const faces = structuredClone(all.faces);
  for (const f of Object.values(faces)) if (f?.place) delete f.place[id];
  return { faces, ...(own.length > 0 ? { own } : {}) };
}

/** The ports of a switch in rows as on its front: the odd ones above, the even ones below. */
export const PER_ROW = 12;
export function frontRows(face: SwitchFace): { group: SwitchPortGroup; blocks: FacePort[][][] }[] {
  return face.groups.map((group, i) => {
    const ports = face.ports.filter((p) => p.group === i);
    const blocks: FacePort[][][] = [];
    for (let k = 0; k < ports.length; k += PER_ROW * 2) {
      const part = ports.slice(k, k + PER_ROW * 2);
      const upper = part.filter((_, n) => n % 2 === 0);
      const lower = part.filter((_, n) => n % 2 === 1);
      blocks.push(lower.length > 0 ? [upper, lower] : [upper]);
    }
    return { group, blocks };
  });
}

/** For a table: every port with something in it, and the free ones between them as one row. */
export function portRows(face: SwitchFace): { from: FacePort; to: FacePort }[] {
  const out: { from: FacePort; to: FacePort }[] = [];
  for (const p of face.ports) {
    const row = out.at(-1);
    if (!p.cable && row && !row.to.cable && row.to.group === p.group) row.to = p;
    else out.push({ from: p, to: p });
  }
  return out;
}

// ------------------------------------------------------------------- picture

const WIDTH = 760;
const PAD = 12;
const GAP = 4;
const CELL_W = (WIDTH - 2 * PAD - (PER_ROW - 1) * GAP) / PER_ROW;
const CELL_H = 42;
const SANS = "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif"; // prettier-ignore

const FILL: Record<CableOf, string> = {
  server: '#e4e4e7',
  device: '#dbeafe',
  mgmt: '#fef3c7',
  peer: '#ede9fe',
  own: '#ffffff',
};
/** The same kinds as in the app, for the line that explains the colours. */
export const CABLE_KINDS_SHOWN: readonly CableOf[] = ['server', 'device', 'mgmt', 'peer', 'own'];

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The front of a switch as a picture for the documents, in light colours. */
export function switchSvg(face: SwitchFace, locale: Locale = 'en'): string {
  const M = MESSAGES[locale];
  const t = M.engine.switchFaces;
  const out: string[] = [];
  const text = (x: number, y: number, size: number, s: string, more = '') =>
    out.push(`<text x="${x.toFixed(1)}" y="${y}" font-size="${size}"${more}>${esc(s)}</text>`);
  let y = PAD;
  for (const { group, blocks } of frontRows(face)) {
    text(PAD, y + 11, 11, t.group(group.count, M.common.num(NIC_SPEED_LABEL[group.speed]), group.name), ' fill="#52525b"'); // prettier-ignore
    y += 18;
    for (const block of blocks) {
      for (const row of block) {
        row.forEach((p, i) => {
          const x = PAD + i * (CELL_W + GAP);
          const c = p.cable;
          const look = !c
            ? 'fill="#fafafa" stroke="#d4d4d8"'
            : `fill="${FILL[c.of]}" stroke="${p.slow ? '#d97706' : '#71717a'}"${c.of === 'own' ? ' stroke-dasharray="3 2"' : ''}`;
          out.push(
            `<rect x="${x.toFixed(1)}" y="${y}" width="${CELL_W.toFixed(1)}" height="${CELL_H}" rx="2" ${look}/>`,
          );
          text(x + 4, y + 10, 8, fit(p.short, CELL_W - 6, 4.4), ' fill="#71717a"');
          if (!c) return;
          text(x + 4, y + 23, 9.5, fit(c.device, CELL_W - 6, 5.2), ' font-weight="600"');
          if (c.port) text(x + 4, y + 35, 8.5, fit(c.port, CELL_W - 6, 4.6));
        });
        y += CELL_H + GAP;
      }
      y += GAP;
    }
    y += GAP;
  }
  // Which colour is what, of those that are there.
  let x = PAD;
  for (const of of CABLE_KINDS_SHOWN) {
    if (!face.ports.some((p) => p.cable?.of === of)) continue;
    out.push(
      `<rect x="${x}" y="${y}" width="10" height="10" rx="1" fill="${FILL[of]}" stroke="#71717a"${of === 'own' ? ' stroke-dasharray="3 2"' : ''}/>`,
    );
    text(x + 14, y + 9, 10, t.kinds[of], ' fill="#52525b"');
    x += 30 + t.kinds[of].length * 5.6;
  }
  const height = y + 10 + PAD;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${height}" viewBox="0 0 ${WIDTH} ${height}" font-family="${SANS}" fill="#18181b"><rect width="${WIDTH}" height="${height}" fill="#ffffff"/><rect x="1" y="1" width="${WIDTH - 2}" height="${height - 2}" rx="4" fill="none" stroke="#a1a1aa"/>${out.join('')}</svg>`;
}

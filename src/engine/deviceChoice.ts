import type { GuestDevice } from '../model/guests.ts';
import {
  currentReads,
  type LiveGuest,
  type Mapping,
  type PciDevice,
  type ServerFacts,
  type Template,
} from '../model/serverFacts.ts';
import type { Locale } from '../i18n/types.ts';
import { MESSAGES } from '../i18n/messages.ts';

/**
 * The devices of the servers a guest can get, and the commands for the one chosen. A guest
 * keeps `mapping:<name>`, or the device's ID: on every server that has it, that is the same
 * device, whatever its address there. Pure.
 */

type Servers = Record<string, ServerFacts>;

/** The newest read that knows the cluster's own lists. */
function newest<T>(servers: Servers, pick: (f: ServerFacts) => T | undefined): T | undefined {
  return Object.values(currentReads(servers))
    .sort((a, b) => (Date.parse(b.collectedAt) || 0) - (Date.parse(a.collectedAt) || 0))
    .map(pick)
    .find((x) => x !== undefined);
}
export const mappingsOf = (servers: Servers): Mapping[] => newest(servers, (f) => f.mappings) ?? [];
export const templatesOf = (servers: Servers): Template[] | undefined =>
  newest(servers, (f) => f.templates);
/** Some server was read by a collector that looks at devices. */
export const devicesRead = (servers: Servers): boolean =>
  Object.values(currentReads(servers)).some((f) => f.devices);

const slotOf = (address: string) => address.replace(/\.[0-7]$/, '');

/** Every card once: its first function stands for all of them. */
const cards = (f: ServerFacts): PciDevice[] =>
  (f.devices?.pci ?? []).filter(
    (d, i, all) => all.findIndex((x) => slotOf(x.address) === slotOf(d.address)) === i,
  );

export interface DeviceChoice {
  /** `Guest.deviceId`. */
  value: string;
  name: string;
  /** Servers that have it. */
  nodes: string[];
  mapping: boolean;
}

/** Cards nobody passes on by accident: the host needs its network and disks itself. */
const OFFERED: readonly PciDevice['kind'][] = ['gpu', 'accelerator', 'media', 'other'];
/** Intel and AMD: their graphics can be shared with containers through the render file. */
const SHARED = /^(8086|1002):/;

/** The ways to give a guest this kind of device; null = no server was asked about devices. */
export function deviceChoices(
  device: GuestDevice,
  container: boolean,
  servers: Servers,
): DeviceChoice[] | null {
  if (!devicesRead(servers)) return null;
  const type = device === 'usb' ? 'usb' : device === 'pci' ? 'pci' : null;
  const reads = Object.values(currentReads(servers));
  const found = new Map<string, DeviceChoice>();
  for (const f of reads) {
    const list =
      device === 'usb'
        ? (f.devices?.usb ?? [])
        : device === 'pci'
          ? cards(f).filter((d) => OFFERED.includes(d.kind))
          : device === 'igpu'
            ? cards(f).filter((d) => d.render && SHARED.test(d.id))
            : [];
    for (const { id, name } of list) {
      const known = found.get(id);
      if (!known) found.set(id, { value: id, name, nodes: [f.host], mapping: false });
      else if (!known.nodes.includes(f.host)) known.nodes.push(f.host);
    }
  }
  // Containers know no mappings.
  const mappings = container ? [] : mappingsOf(servers).filter((m) => m.type === type);
  const mapped = new Set(mappings.flatMap((m) => m.maps.map((x) => x.device)));
  return [
    ...mappings.map((m) => ({
      value: `mapping:${m.id}`,
      name: [m.id, found.get(m.maps[0]?.device ?? '')?.name].filter(Boolean).join(' · '),
      nodes: [...new Set(m.maps.map((x) => x.node))],
      mapping: true,
    })),
    // What a mapping already offers needs no second one.
    ...[...found.values()].filter((c) => !mapped.has(c.value)),
  ];
}

/** The choice a guest made; once its card has a mapping, that one. */
export function chosenDevice(
  { device, deviceId }: { device: GuestDevice; deviceId?: string },
  container: boolean,
  servers: Servers,
): DeviceChoice | undefined {
  const choices = deviceChoices(device, container, servers) ?? [];
  const same = choices.find((c) => c.value === deviceId);
  if (same || !deviceId) return same;
  const mapping = mappingsOf(servers).find(
    (m) => m.type === device && m.maps.some((x) => x.device === deviceId),
  );
  return choices.find((c) => c.value === `mapping:${mapping?.id}`);
}

/** `gpu`, or `gpu-2`, … when a mapping has that name. */
export function freeMappingId(base: string, taken: readonly string[]): string {
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** Commands for the chosen device; null = nothing is chosen, or no server has it. */
export function chosenCommands(
  guest: { id: number; device: GuestDevice; deviceId?: string },
  container: boolean,
  servers: Servers,
  locale: Locale = 'en',
): { code: string[]; nodes: string[]; noIommu: string[] } | null {
  const { id, device, deviceId } = guest;
  const choice = chosenDevice(guest, container, servers);
  if (!deviceId || !choice) return null;
  const t = MESSAGES[locale].guests.comments;
  const reads = Object.values(currentReads(servers));
  // Names from a file go into a command: only what a host can be called.
  const nodes = choice.nodes.filter((n) => /^[A-Za-z0-9.-]+$/.test(n));
  if (nodes.length === 0) return null;
  const attach = (name: string) =>
    device === 'pci'
      ? `qm set ${id} --machine q35 --hostpci0 mapping=${name},pcie=1`
      : `qm set ${id} --usb0 mapping=${name}`;
  if (choice.mapping)
    return { code: [attach(choice.value.replace(/^mapping:/, ''))], nodes, noIommu: [] };
  const on = reads.filter((f) => nodes.includes(f.host));
  if (container) {
    const first = on[0]!;
    if (device === 'igpu') {
      const render = first.devices!.pci.find((d) => d.id === deviceId && d.render)!.render;
      return {
        code: [
          `# ${t.containerRuns}`,
          `GID=$(pct exec ${id} -- getent group render | cut -d: -f3)`,
          `pct set ${id} --dev0 /dev/dri/${render},gid=$GID`,
          `pct reboot ${id}`,
        ],
        nodes,
        noIommu: [],
      };
    }
    const tty = first.devices!.usb.find((d) => d.id === deviceId)!.tty;
    if (!tty) return null;
    return {
      code: [`pct set ${id} --dev0 /dev/${tty},gid=20   # ${t.dialout}`, `pct reboot ${id}`],
      nodes,
      noIommu: [],
    };
  }
  const all = mappingsOf(servers);
  const taken = all.map((m) => m.id);
  const create = (type: 'pci' | 'usb', name: string, maps: string[]) =>
    [`pvesh create /cluster/mapping/${type} --id ${name}`, ...maps.map((m) => `--map '${m}'`)].join(
      ' \\\n  ',
    );
  if (device === 'usb') {
    const name = freeMappingId('usb-stick', taken);
    return {
      code: [
        `# ${t.newMapping}`,
        create(
          'usb',
          name,
          nodes.map((n) => `node=${n},id=${deviceId}`),
        ),
        attach(name),
      ],
      nodes,
      noIommu: [],
    };
  }
  const mine = on.flatMap((f) =>
    cards(f)
      .filter((d) => d.id === deviceId)
      .map((d) => ({
        node: f.host,
        d,
        whole: f.devices!.pci.some((x) => x !== d && slotOf(x.address) === slotOf(d.address)),
      })),
  );
  const name = freeMappingId(mine[0]!.d.kind === 'gpu' ? 'gpu' : 'card', taken);
  return {
    code: [
      `# ${t.newMapping}`,
      // Proxmox VE starts the VM only when all of these are as they were.
      create(
        'pci',
        name,
        mine.map(({ node, d, whole }) =>
          [
            `node=${node},path=${whole ? slotOf(d.address) : d.address},id=${d.id}`,
            ...(d.subsystem ? [`subsystem-id=${d.subsystem}`] : []),
            ...(d.group === null ? [] : [`iommugroup=${d.group}`]),
          ].join(','),
        ),
      ),
      attach(name),
    ],
    nodes,
    noIommu: [...new Set(mine.filter((m) => m.d.group === null).map((m) => m.node))],
  };
}

/** The device a real guest uses, as the project keeps it; null = it uses none it can keep. */
export function usedDevice(
  live: LiveGuest,
  servers: Servers,
): { device: GuestDevice; deviceId?: string } | null {
  const facts = Object.values(servers).find((f) => f.host === live.node);
  const mappings = mappingsOf(servers);
  for (const { type, ref } of live.check?.devices ?? []) {
    if (type === 'dir') continue;
    if (type === 'file') {
      if (ref.startsWith('/dev/nvidia')) return { device: 'nvidia' };
      const render = /^\/dev\/dri\/(renderD\d+)$/.exec(ref)?.[1];
      const gpu = render && facts?.devices?.pci.find((d) => d.render === render);
      if (ref.startsWith('/dev/dri/'))
        return { device: 'igpu', ...(gpu ? { deviceId: gpu.id } : {}) };
      const tty = /^\/dev\/(tty(?:USB|ACM)\d+)$/.exec(ref)?.[1];
      const stick = tty && facts?.devices?.usb.find((d) => d.tty === tty);
      if (tty || /^\/dev\/(bus\/usb|serial)\//.test(ref))
        return { device: 'usb', ...(stick ? { deviceId: stick.id } : {}) };
      continue;
    }
    if (ref.startsWith('mapping:')) {
      const known = mappings.some((m) => m.type === type && `mapping:${m.id}` === ref);
      return { device: type, ...(known ? { deviceId: ref } : {}) };
    }
    const id =
      type === 'usb'
        ? facts?.devices?.usb.find((d) => d.id === ref.toLowerCase() || d.path === ref)?.id
        : facts?.devices?.pci.find((d) => d.address === ref || slotOf(d.address) === ref)?.id;
    return { device: type, ...(id ? { deviceId: id } : {}) };
  }
  return null;
}

export interface DeviceRow {
  key: string;
  name: string;
  kind: PciDevice['kind'] | 'usbDevice' | 'folder';
  nodes: string[];
  mappings: string[];
  /** Guests on the servers that use it. */
  guests: { id: number; name: string }[];
}

/** What the servers have to give, and which guest uses it. */
export function deviceRows(servers: Servers, guests: readonly LiveGuest[]): DeviceRow[] {
  const mappings = mappingsOf(servers);
  const rows = new Map<string, DeviceRow>();
  const row = (key: string, name: string, kind: DeviceRow['kind'], type: Mapping['type']) => {
    const known = rows.get(key);
    if (known) return known;
    const own = mappings.filter(
      (m) =>
        m.type === type && (type === 'dir' ? m.id === key : m.maps.some((x) => x.device === key)),
    );
    const next: DeviceRow = {
      key,
      name,
      kind,
      nodes: [],
      mappings: own.map((m) => m.id),
      guests: [],
    };
    rows.set(key, next);
    return next;
  };
  const users = new Map<string, { id: number; name: string }[]>();
  for (const g of guests)
    for (const d of g.check?.devices ?? []) {
      const key = d.type === 'dir' ? `dir ${d.ref}` : `${g.node} ${d.type} ${d.ref}`;
      users.set(key, [...(users.get(key) ?? []), { id: g.id, name: g.name }]);
    }
  const usedBy = (r: DeviceRow, ...keys: string[]) => {
    for (const g of keys.flatMap((k) => users.get(k) ?? []))
      if (!r.guests.some((x) => x.id === g.id)) r.guests.push(g);
  };
  for (const f of Object.values(currentReads(servers))) {
    const maps = (r: DeviceRow, type: string) =>
      r.mappings.map((m) => `${f.host} ${type} mapping:${m}`);
    for (const d of cards(f)) {
      const r = row(d.id, d.name, d.kind, 'pci');
      if (!r.nodes.includes(f.host)) r.nodes.push(f.host);
      const on = (type: string, ref: string) => `${f.host} ${type} ${ref}`;
      usedBy(r, on('pci', d.address), on('pci', slotOf(d.address)), ...maps(r, 'pci'));
      if (d.render) usedBy(r, on('file', `/dev/dri/${d.render}`));
      if (d.id.startsWith('10de:')) usedBy(r, on('file', '/dev/nvidia0'));
    }
    for (const d of f.devices?.usb ?? []) {
      const r = row(d.id, d.name, 'usbDevice', 'usb');
      if (!r.nodes.includes(f.host)) r.nodes.push(f.host);
      const on = (type: string, ref: string) => `${f.host} ${type} ${ref}`;
      usedBy(r, on('usb', d.id), on('usb', d.path), ...maps(r, 'usb'));
      if (d.tty) usedBy(r, on('file', `/dev/${d.tty}`));
    }
  }
  for (const m of mappings.filter((x) => x.type === 'dir')) {
    const paths = [...new Set(m.maps.map((x) => x.path))].join(', ');
    const r = row(m.id, paths, 'folder', 'dir');
    r.nodes = [...new Set(m.maps.map((x) => x.node))];
    usedBy(r, `dir ${m.id}`);
  }
  // The host's own parts only when a guest or a mapping has them.
  const own: readonly DeviceRow['kind'][] = ['network', 'storage', 'usb', 'console'];
  return [...rows.values()].filter(
    (r) => !own.includes(r.kind) || r.guests.length > 0 || r.mappings.length > 0,
  );
}

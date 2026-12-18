import { MESSAGES, type Locale } from '../i18n/index.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../model/derive.ts';
import { namedNics } from '../model/nicNames.ts';
import {
  MAX_NICS_PER_GROUP,
  MAX_OSDS_PER_NODE,
  NIC_SPEEDS,
  type CephMedia,
  type NicGroup,
  type NicSpeed,
  type OsdLayout,
  type ProjectConfig,
} from '../model/schema.ts';
import { IFACE_NAME_RE } from '../model/schema.ts';
import { nodeInfo } from './networkRenderer.ts';

/**
 * Hardware inventory (PLAN.md v1.3 item 3): a read-only command prints the physical network
 * ports and disks of a server; its output, pasted back, is compared with the plan and can
 * update port names, port count and speed, and the Ceph disks of that server.
 */

export const INVENTORY_VERSION = 1;

/**
 * Read-only: it only reads /sys and runs `ethtool` and `lsblk`. One line per port and per
 * disk, `key="value"` pairs, so the output survives copy and paste.
 */
export const INVENTORY_COMMAND = `( echo "strataprox-inventory ${INVENTORY_VERSION} host=\\"$(hostname)\\""
for d in /sys/class/net/*; do
  n=\${d##*/}
  [ -e "$d/device" ] && [ ! -e "$d/wireless" ] || continue
  s=$(cat "$d/speed" 2>/dev/null); case "$s" in ''|-*|*[!0-9]*) s= ;; esac
  m=$(ethtool "$n" 2>/dev/null | awk '/Supported link modes:/{f=1} /Supported pause/{f=0} f' | grep -o '[0-9]*base' | sed 's/base//' | sort -n | tail -n 1)
  echo "nic name=\\"$n\\" speed=\\"$s\\" max=\\"$m\\" state=\\"$(cat "$d/operstate" 2>/dev/null)\\""
done
lsblk -dbnP -o NAME,SIZE,ROTA,TRAN,TYPE,MODEL | while read -r l; do
  n=$(printf '%s' "$l" | sed 's/^NAME="\\([^"]*\\)".*/\\1/')
  u=0; lsblk -nro FSTYPE,MOUNTPOINT "/dev/$n" 2>/dev/null | grep -q '[^[:space:]]' && u=1
  echo "disk $l USED=\\"$u\\""
done )`;

export interface InventoryNic {
  name: string;
  /** Current link speed in Mb/s; null when the link is down. */
  speedMbps: number | null;
  /** Highest speed the port supports in Mb/s; null when unknown. */
  maxMbps: number | null;
  state: string;
}

export interface InventoryDisk {
  name: string;
  sizeBytes: number;
  rotational: boolean;
  transport: string;
  model: string;
  /** Has a file system, partitions in use, LVM, ZFS or a mount: not free for Ceph. */
  used: boolean;
}

export interface Inventory {
  host: string;
  nics: InventoryNic[];
  disks: InventoryDisk[];
}

export type InventoryParse =
  | { ok: true; value: Inventory }
  | { ok: false; error: 'empty' | 'notInventory' | 'version' | 'noNics' };

const PAIR = /([A-Za-z_]+)="((?:[^"\\]|\\.)*)"/g;

function pairs(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of text.matchAll(PAIR)) out[m[1]!.toLowerCase()] = m[2]!;
  return out;
}

const mbps = (v: string | undefined) => (v && /^\d+$/.test(v) && v !== '0' ? Number(v) : null);

/** Natural order: eno2 before eno10. */
const natural = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

export function parseInventory(text: string): InventoryParse {
  if (text.trim() === '') return { ok: false, error: 'empty' };
  let header: Record<string, string> | null = null;
  let version = '';
  const nics: InventoryNic[] = [];
  const disks: InventoryDisk[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    const h = /strataprox-inventory\s+(\S+)(.*)$/.exec(line);
    if (h && !line.startsWith('(')) {
      version = h[1]!;
      header = pairs(h[2]!);
      continue;
    }
    if (line.startsWith('nic ')) {
      const p = pairs(line);
      if (!p.name) continue;
      nics.push({
        name: p.name,
        speedMbps: mbps(p.speed),
        maxMbps: mbps(p.max),
        state: p.state ?? '',
      });
    } else if (line.startsWith('disk ')) {
      const p = pairs(line);
      if (!p.name || (p.type && p.type !== 'disk')) continue;
      disks.push({
        name: p.name,
        sizeBytes: Number(p.size) || 0,
        rotational: p.rota === '1',
        transport: p.tran ?? '',
        model: (p.model ?? '').replace(/\\x20/g, ' ').trim(),
        used: p.used === '1',
      });
    }
  }
  if (!header) return { ok: false, error: 'notInventory' };
  if (version !== String(INVENTORY_VERSION)) return { ok: false, error: 'version' };
  if (nics.length === 0) return { ok: false, error: 'noNics' };
  nics.sort((a, b) => natural(a.name, b.name));
  return { ok: true, value: { host: header.host ?? '', nics, disks } };
}

// ---------------------------------------------------------------------------
// From inventory to plan values
// ---------------------------------------------------------------------------

/** Plan speed of a port: the fastest speed it supports (or runs at), rounded down. */
export function nicSpeed(nic: InventoryNic): NicSpeed | null {
  const m = Math.max(nic.maxMbps ?? 0, nic.speedMbps ?? 0);
  if (m === 0) return null;
  let best: NicSpeed = '1G';
  for (const s of NIC_SPEEDS) if (NIC_SPEED_GBPS[s] * 1000 <= m) best = s;
  return best;
}

/** Ports grouped by speed, slowest first, names in natural order. Unknown speed counts as 1G. */
export function inventoryNicGroups(inv: Inventory): NicGroup[] {
  const by = new Map<NicSpeed, string[]>();
  for (const nic of inv.nics) {
    const speed = nicSpeed(nic) ?? '1G';
    by.set(speed, [...(by.get(speed) ?? []), nic.name]);
  }
  return NIC_SPEEDS.filter((s) => by.has(s)).flatMap((speed) => {
    const names = by.get(speed)!;
    const groups: NicGroup[] = [];
    for (let i = 0; i < names.length; i += MAX_NICS_PER_GROUP) {
      const chunk = names.slice(i, i + MAX_NICS_PER_GROUP);
      groups.push({ count: chunk.length, speed, names: chunk });
    }
    return groups;
  });
}

const freeDisks = (inv: Inventory) => inv.disks.filter((d) => !d.used && d.transport !== 'usb');

function mediaOf(d: InventoryDisk): CephMedia {
  return d.transport === 'nvme' || d.name.startsWith('nvme')
    ? 'nvme'
    : d.rotational
      ? 'hdd'
      : 'ssd';
}

const toTb = (bytes: number) => Math.max(0.1, Math.min(100, Math.round(bytes / 1e10) / 100));

/** OSD layout from the free disks: their count, the most common size and media. */
export function inventoryOsdLayout(inv: Inventory): { layout: OsdLayout; mixed: boolean } | null {
  const free = freeDisks(inv);
  if (free.length === 0) return null;
  const count = new Map<string, { n: number; tb: number; media: CephMedia }>();
  for (const d of free) {
    const tb = toTb(d.sizeBytes);
    const media = mediaOf(d);
    const key = `${tb}/${media}`;
    count.set(key, { n: (count.get(key)?.n ?? 0) + 1, tb, media });
  }
  const top = [...count.values()].sort((a, b) => b.n - a.n || b.tb - a.tb)[0]!;
  return {
    layout: {
      osdsPerNode: Math.min(free.length, MAX_OSDS_PER_NODE),
      osdSizeTb: top.tb,
      media: top.media,
    },
    mixed: count.size > 1,
  };
}

// ---------------------------------------------------------------------------
// Compare with the plan
// ---------------------------------------------------------------------------

export interface InventoryLine {
  /** change: applied by `applyInventory`; same: matches the plan; note: for information. */
  kind: 'change' | 'same' | 'note';
  text: string;
}

export interface InventoryReport {
  node: number;
  /** The node whose planned hostname matches the inventory's host, if any. */
  hostNode: number | null;
  lines: InventoryLine[];
  changes: number;
}

function nicSummary(groups: { count: number; speed: NicSpeed }[], locale: Locale): string {
  const m = MESSAGES[locale];
  const total = new Map<NicSpeed, number>();
  for (const g of groups) total.set(g.speed, (total.get(g.speed) ?? 0) + g.count);
  return NIC_SPEEDS.filter((s) => total.has(s))
    .map((s) => `${total.get(s)} × ${m.common.num(NIC_SPEED_LABEL[s])}`)
    .join(' + ');
}

/** Same number of ports per speed as the plan. */
function sameStructure(config: ProjectConfig, groups: NicGroup[], locale: Locale) {
  return nicSummary(config.network.nicGroups, locale) === nicSummary(groups, locale);
}

function layoutText(l: OsdLayout, locale: Locale): string {
  return MESSAGES[locale].engine.inventory.osdLayout(
    l.osdsPerNode,
    MESSAGES[locale].common.num(String(l.osdSizeTb)),
    l.media,
  );
}

const sameLayout = (a: OsdLayout, b: OsdLayout) =>
  a.osdsPerNode === b.osdsPerNode && a.osdSizeTb === b.osdSizeTb && a.media === b.media;

function effectiveLayout(config: ProjectConfig, node: number): OsdLayout {
  const c = config.storage.ceph;
  return (
    c.nodes?.[String(node)] ?? {
      osdsPerNode: c.osdsPerNode,
      osdSizeTb: c.osdSizeTb,
      media: c.media,
    }
  );
}

/** Interface names the plan would use on `node` after applying, in plan order. */
function plannedNames(config: ProjectConfig, node: number): string[] {
  return namedNics(config, node).map((n) => n.name);
}

export function compareInventory(
  config: ProjectConfig,
  node: number,
  inv: Inventory,
  locale: Locale = 'en',
): InventoryReport {
  const t = MESSAGES[locale].engine.inventory;
  const lines: InventoryLine[] = [];
  const nodes = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  let hostNode: number | null = null;
  for (let i = 1; i <= nodes; i++) {
    const info = nodeInfo(config, i);
    if (inv.host === info.hostname || inv.host === info.fqdn) hostNode = i;
  }
  const planned = nodeInfo(config, node).hostname;
  if (inv.host && hostNode !== node)
    lines.push({ kind: 'note', text: t.hostDiffers(inv.host, planned) });

  // Ports
  const groups = inventoryNicGroups(inv);
  const have = nicSummary(groups, locale);
  const plan = nicSummary(config.network.nicGroups, locale);
  if (have !== plan) {
    lines.push({ kind: 'change', text: t.ports(plan, have) });
    if (config.network.portLayout) lines.push({ kind: 'note', text: t.portLayoutReset });
    if (nodes > 1) lines.push({ kind: 'note', text: t.allServers });
  } else {
    lines.push({ kind: 'same', text: t.portsSame(have) });
  }
  const after = applyInventory(config, node, inv);
  const before = plannedNames(config, node);
  const names = plannedNames(after, node);
  const renamed = have === plan ? names.filter((n, i) => n !== before[i]).length : 0;
  if (have === plan) {
    if (renamed > 0)
      lines.push({
        kind: 'change',
        text: t.names(
          names
            .map((n, i) => (n !== before[i] ? `${before[i]} → ${n}` : null))
            .filter((x): x is string => x !== null)
            .join(', '),
        ),
      });
    else lines.push({ kind: 'same', text: t.namesSame });
  } else {
    lines.push({ kind: 'change', text: t.names(names.join(', ')) });
  }
  for (const nic of inv.nics) {
    if (!IFACE_NAME_RE.test(nic.name)) lines.push({ kind: 'note', text: t.badName(nic.name) });
    if (nicSpeed(nic) === null) lines.push({ kind: 'note', text: t.unknownSpeed(nic.name) });
    else if (nic.speedMbps !== null && nic.maxMbps !== null && nic.speedMbps < nic.maxMbps)
      lines.push({
        kind: 'note',
        text: t.slowLink(
          nic.name,
          mbpsLabel(nic.speedMbps, locale),
          mbpsLabel(nic.maxMbps, locale),
        ),
      });
  }

  // Ceph disks
  if (config.storage.primary === 'ceph') {
    const osd = inventoryOsdLayout(inv);
    const current = effectiveLayout(config, node);
    if (!osd) lines.push({ kind: 'note', text: t.noFreeDisks });
    else {
      if (sameLayout(osd.layout, current))
        lines.push({ kind: 'same', text: t.cephSame(layoutText(current, locale)) });
      else
        lines.push({
          kind: 'change',
          text: t.ceph(layoutText(current, locale), layoutText(osd.layout, locale)),
        });
      if (osd.mixed) lines.push({ kind: 'note', text: t.mixedDisks });
    }
    const used = inv.disks.filter((d) => d.used).map((d) => d.name);
    if (used.length) lines.push({ kind: 'note', text: t.usedDisks(used.join(', ')) });
  }

  return {
    node,
    hostNode,
    lines,
    changes: lines.filter((l) => l.kind === 'change').length,
  };
}

function mbpsLabel(m: number, locale: Locale): string {
  const num = MESSAGES[locale].common.num;
  return m >= 1000 ? `${num(String(m / 1000))} Gb/s` : `${m} Mb/s`;
}

// ---------------------------------------------------------------------------
// Apply
// ---------------------------------------------------------------------------

/**
 * The config with the inventory of `node` applied: the ports of all servers when their count
 * or speed differs (port layout and per-node names start over), otherwise the names —
 * node 1 sets the names all servers use, other nodes keep their own where they differ.
 * Ceph disks: node 1 sets the default layout, other nodes get their own when it differs.
 */
export function applyInventory(config: ProjectConfig, node: number, inv: Inventory): ProjectConfig {
  const next = structuredClone(config);
  const groups = inventoryNicGroups(inv);
  if (!sameStructure(config, groups, 'en')) {
    next.network.nicGroups = groups;
    delete next.network.portLayout;
    delete next.network.nodeNicNames;
    // The first server's names become the default for all.
    normalizeDefaultNames(next);
  } else {
    // Map the server's names, speed by speed, onto the plan's ports in plan order.
    const byName = new Map<NicSpeed, string[]>();
    for (const g of groups) byName.set(g.speed, [...(byName.get(g.speed) ?? []), ...g.names!]);
    const slots = namedNics(next);
    const own: string[][] = next.network.nicGroups.map((g) => Array<string>(g.count).fill(''));
    const used = new Map<NicSpeed, number>();
    for (const slot of slots) {
      const i = used.get(slot.speed) ?? 0;
      used.set(slot.speed, i + 1);
      const name = byName.get(slot.speed)?.[i] ?? '';
      own[slot.group]![slot.position] = name === slot.slot ? '' : name;
    }
    if (node === 1) {
      next.network.nicGroups = next.network.nicGroups.map((g, i) => {
        const names = own[i]!;
        const out = { ...g };
        if (names.some((n) => n !== '')) out.names = names;
        else delete out.names;
        return out;
      });
      // Other nodes keep their own names only where they differ from the new defaults.
      for (const key of Object.keys(next.network.nodeNicNames ?? {})) prune(next, Number(key));
    } else {
      // Store the node's names only where they differ from the default names.
      const mine = next.network.nicGroups.map((g) => Array<string>(g.count).fill(''));
      for (const slot of slots) {
        const name = own[slot.group]![slot.position] || slot.slot;
        if (name !== slot.defaultName) mine[slot.group]![slot.position] = name;
      }
      next.network.nodeNicNames = { ...next.network.nodeNicNames, [String(node)]: mine };
      prune(next, node);
    }
  }

  if (config.storage.primary === 'ceph') {
    const osd = inventoryOsdLayout(inv);
    if (osd) {
      const c = next.storage.ceph;
      if (node === 1) {
        Object.assign(c, osd.layout);
        for (const [key, l] of Object.entries(c.nodes ?? {}))
          if (sameLayout(l, osd.layout)) delete c.nodes![key];
      } else {
        const def = { osdsPerNode: c.osdsPerNode, osdSizeTb: c.osdSizeTb, media: c.media };
        c.nodes = { ...c.nodes };
        if (sameLayout(osd.layout, def)) delete c.nodes[String(node)];
        else c.nodes[String(node)] = osd.layout;
      }
      if (c.nodes && Object.keys(c.nodes).length === 0) delete c.nodes;
    }
  }
  return next;
}

/** Default names equal to the automatic `nicN` name are stored as ''. */
function normalizeDefaultNames(config: ProjectConfig) {
  const slots = namedNics(config);
  for (const s of slots) {
    const g = config.network.nicGroups[s.group]!;
    if (g.names?.[s.position] === s.slot) g.names[s.position] = '';
  }
  for (const g of config.network.nicGroups)
    if (g.names && g.names.every((n) => n === '')) delete g.names;
}

/** Drops a node's own names that equal the defaults, and the node when nothing is left. */
function prune(config: ProjectConfig, node: number) {
  const own = config.network.nodeNicNames?.[String(node)];
  if (!own) return;
  const slots = namedNics(config);
  for (const s of slots) {
    const name = own[s.group]?.[s.position];
    if (name && name === s.defaultName) own[s.group]![s.position] = '';
  }
  if (own.every((g) => g.every((n) => n === ''))) {
    delete config.network.nodeNicNames![String(node)];
    if (Object.keys(config.network.nodeNicNames!).length === 0) delete config.network.nodeNicNames;
  }
}

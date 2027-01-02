// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { NIC_SPEED_GBPS, NIC_SPEED_LABEL } from '../model/derive.ts';
import { configForNode, namedNics, type NamedNic } from '../model/nicNames.ts';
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
import { dataDisksOf, type BootKind } from './bareDisks.ts';
import { IFACE_NAME_RE } from '../model/schema.ts';
import type { ServerDisk, ServerFacts, ServerNic } from '../model/serverFacts.ts';

/**
 * Ports and disks of a collected server (PLAN.md v1.3 item 3, now fed by the collector,
 * v1.4 item 1): compared with the plan, they can update port names, port count and speed,
 * and the Ceph disks of that server.
 */

export type Inventory = Pick<ServerFacts, 'host' | 'nics' | 'disks'> & {
  /** Ceph already runs there: a disk still free says nothing about its OSDs. */
  ceph?: boolean;
  /** Without Proxmox VE: its boot disks are still free as well. */
  bare?: boolean | undefined;
};
type InventoryNic = ServerNic;
type InventoryDisk = ServerDisk;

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

/**
 * The speeds the plan has for ports that tell none (virtual cards, or no link), by name: the
 * port of the same name, else the next one left. Null when the server has other ports than
 * the plan, so nothing can be said about them.
 */
function speedsFromPlan(
  inv: Inventory,
  planned: readonly NamedNic[],
): Map<string, NicSpeed> | null {
  if (inv.nics.length !== planned.length) return null;
  const left = [...planned];
  const take = (fits: (p: NamedNic) => boolean): NamedNic | undefined => {
    const i = left.findIndex(fits);
    return i < 0 ? undefined : left.splice(i, 1)[0];
  };
  for (const nic of inv.nics) {
    const speed = nicSpeed(nic);
    if (speed === null) continue;
    const slot =
      take((p) => p.speed === speed && p.name === nic.name) ?? take((p) => p.speed === speed);
    if (!slot) return null;
  }
  const speeds = new Map<string, NicSpeed>();
  const unknown = inv.nics.filter((n) => nicSpeed(n) === null);
  for (const nic of unknown) {
    const slot = take((p) => p.name === nic.name);
    if (slot) speeds.set(nic.name, slot.speed);
  }
  for (const nic of unknown) if (!speeds.has(nic.name)) speeds.set(nic.name, left.shift()!.speed);
  return speeds;
}

/**
 * Ports grouped by speed, slowest first, names in natural order. A port of unknown speed
 * keeps the speed `planned` has for it, else it counts as 1G.
 */
export function inventoryNicGroups(inv: Inventory, planned: readonly NamedNic[] = []): NicGroup[] {
  const assumed = speedsFromPlan(inv, planned);
  const by = new Map<NicSpeed, string[]>();
  for (const nic of inv.nics) {
    const speed = nicSpeed(nic) ?? assumed?.get(nic.name) ?? '1G';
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
export function inventoryOsdLayout(
  inv: Inventory,
  bootDisk: BootKind = 'zfs-mirror',
): { layout: OsdLayout; mixed: boolean } | null {
  if (inv.ceph) return null;
  if (inv.bare) {
    const data = dataDisksOf(inv.disks, bootDisk);
    if (!data) return null;
    const { disks, sizeTb, media } = data.set;
    return { layout: { osdsPerNode: disks, osdSizeTb: sizeTb, media }, mixed: data.mixed };
  }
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

export function nicSummary(groups: { count: number; speed: NicSpeed }[], locale: Locale): string {
  const m = MESSAGES[locale];
  const total = new Map<NicSpeed, number>();
  for (const g of groups) total.set(g.speed, (total.get(g.speed) ?? 0) + g.count);
  return NIC_SPEEDS.filter((s) => total.has(s))
    .map((s) => `${total.get(s)} × ${m.common.num(NIC_SPEED_LABEL[s])}`)
    .join(' + ');
}

/** Same number of ports per speed as the plan. */
function sameStructure(config: ProjectConfig, groups: NicGroup[], locale: Locale = 'en') {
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

export function effectiveLayout(config: ProjectConfig, node: number): OsdLayout {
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

/** Differences in ports, port names and Ceph disks between the plan and a server. */
export function compareInventory(
  config: ProjectConfig,
  node: number,
  inv: Inventory,
  locale: Locale = 'en',
): InventoryLine[] {
  const t = MESSAGES[locale].engine.inventory;
  const lines: InventoryLine[] = [];
  const nodes = config.cluster.deployment === 'cluster' ? config.cluster.nodeCount : 1;
  // Ports
  const ports = namedNics(config, node);
  const groups = inventoryNicGroups(inv, ports);
  const assumed = speedsFromPlan(inv, ports);
  const have = nicSummary(groups, locale);
  const { network } = configForNode(config, node);
  const own = config.network.nodePorts?.[String(node)] !== undefined;
  const plan = nicSummary(network.nicGroups, locale);
  if (have !== plan) {
    lines.push({ kind: 'change', text: t.ports(plan, have) });
    if (network.portLayout) lines.push({ kind: 'note', text: t.portLayoutReset });
    if (nodes > 1 && !own) lines.push({ kind: 'note', text: t.allServers });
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
    if (nicSpeed(nic) === null) {
      const speed = assumed?.get(nic.name);
      const label = MESSAGES[locale].common.num(NIC_SPEED_LABEL[speed ?? '1G']);
      lines.push({
        kind: 'note',
        text: speed ? t.plannedSpeed(nic.name, label) : t.unknownSpeed(nic.name, label),
      });
    } else if (nic.speedMbps !== null && nic.maxMbps !== null && nic.speedMbps < nic.maxMbps)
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
    const osd = inventoryOsdLayout(inv, config.storage.bootDisk);
    const current = effectiveLayout(config, node);
    if (!osd) {
      if (!inv.ceph) lines.push({ kind: 'note', text: t.noFreeDisks });
    } else {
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
    if (used.length && !inv.ceph) lines.push({ kind: 'note', text: t.usedDisks(used.join(', ')) });
  }

  return lines;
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
  const groups = inventoryNicGroups(inv, namedNics(config, node));
  const mine = next.network.nodePorts?.[String(node)];
  if (mine) {
    // A server with ports of its own (v1.35): only its own change.
    if (sameStructure(configForNode(config, node), groups)) {
      const left = groups.flatMap((g) => g.names!.map((name) => ({ name, speed: g.speed })));
      for (const g of mine.nicGroups)
        g.names = Array.from({ length: g.count }, () => {
          const i = left.findIndex((x) => x.speed === g.speed);
          return i < 0 ? '' : left.splice(i, 1)[0]!.name;
        });
    } else next.network.nodePorts![String(node)] = { nicGroups: groups };
  } else if (!sameStructure(config, groups)) {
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
    const osd = inventoryOsdLayout(inv, config.storage.bootDisk);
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

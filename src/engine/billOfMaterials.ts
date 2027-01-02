// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hasTwoControllers } from '../model/nasControllers.ts';
import { shortHash } from '../lib/shortHash.ts';
import { islandsOf } from './switchNet.ts';
import { asOneOpen } from './haveAnswers.ts';
import { NIC_SPEEDS } from '../model/schema.ts';
import { modelOfSwitch, oneSwitch, ownsSwitch } from '../model/order.ts';
import { plugName } from './plugs.ts';
import { portKinds, switchFaces } from './switchFaces.ts';
import { ownModels, serverLine, SERVERS_LINE } from '../model/hardware.ts';
import { asksBootSsd, ssdClasses } from './ssdWear.ts';
import type { DiskSet, SsdClass } from '../model/schema.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { namedNics } from '../model/nicNames.ts';
import type { WizardStep } from '../lib/routes.ts';
import {
  socketOf,
  plainLinks,
  peerLinks,
  peerCable,
  peerCables,
  copperModule,
  MODULE,
  cableRuns,
  connector,
  fibreChannel,
  fibrePlug,
  cableToSwitch,
  serverPorts,
  transceiver,
  type Cable,
  portsForPaths,
} from './cables.ts';
import { type BoughtRun, boughtCables } from './orderCables.ts';
import { csvFile } from '../lib/csv.ts';
import { isHomelab } from '../model/derive.ts';
import { jackOpen } from '../model/jacks.ts';
import {
  NIC_SPEED_GBPS,
  NIC_SPEED_LABEL,
  derive,
  isMetro,
  nodeCompute,
  METRO_NAMES,
  sanPortSpeed,
  switchesActAsOne,
} from '../model/derive.ts';
import type { CephMedia, NicSpeed, OwnPart, ProjectConfig } from '../model/schema.ts';
import { osdLayout } from './cephCapacity.ts';
import { isRouterDevice, isRouterPair, routerOf } from '../model/router.ts';
import { routedNetworks, routerSpeed } from './router.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import { allNodes } from './networkRenderer.ts';
import { backupSize } from './backupSize.ts';
import { powerPlan, stripsForUps, stripsOf } from './power.ts';
import { roomLinks } from './roomLinks.ts';
import { designDevices, rackPlan, type RackKind } from './rackPlan.ts';
import { windowsLicensing } from '../model/windowsLicensing.ts';
import { switchPortPlan, switchTitle, type SwitchPorts } from './switchPortPlan.ts';
import {
  THIRD_SWITCH,
  switchIndex,
  switchId,
  actsAsOneWith,
  letterOf,
  onlyForMaintenance,
} from '../model/switches.ts';
import { oobCables, oobPlan } from './oobPlan.ts';
import {
  dualHomed,
  qdeviceDualHomed,
  routerCables,
  routerSwitches,
  storageDualHomed,
  deviceSwitches,
  switchedStorages,
} from './switchFailure.ts';
import { formatEuro, licensing, TIER_NAME } from '../model/licensing.ts';
import {
  bootDiskGb,
  cephStorage,
  disksOn,
  hasCeph,
  isLocal,
  onHba,
  planStorages,
  type PlanStorage,
  storageDetails,
  storageNodes,
} from '../model/extraStorage.ts';

/**
 * What to order for the plan (PLAN.md v1.6 item 3): counts, each with the
 * reason it is needed. Pure; built from the plan, the port plan and the disk layout.
 */

export const BOM_GROUPS = [
  ...(['servers', 'disks', 'network', 'cables', 'rack', 'other', 'licences', 'own'] as const),
] as const;
export type BomGroup = (typeof BOM_GROUPS)[number];

export interface BomLine {
  /** Stable id of the line, e.g. `cable-25G` (for tests and keys). */
  id: string;
  group: BomGroup;
  count: number;
  item: string;
  reason: string;
  /** What a supplier has to know about it, also where the page only says how many are in each server. */
  needs?: string;
  /** In each server, when all of them have the same. */
  each?: number;
  /** A part of the servers: how many are in each, in the order of the servers. */
  perServer?: readonly number[];
  /** The model the user wants. */
  model?: string;
  /** Not to be ordered: it is there, or it is not needed. */
  there: boolean;
  /** What it is without words: another one under the same id is another part (changePlan.ts). */
  is?: string;
  /** It is this one of the switches: bought by itself, as the other one is another. */
  switch?: number;
  /** Of a switch: the ports it is to have, which tell one from another. */
  ports?: string;
  /**
   * Under which name its model and price are kept, where that is not its id: another switch or a
   * larger backup server is another article, and what was said of the first one is not true of it.
   */
  key?: string;
  /** The same for its price, where that says more: a complete server costs by what is in it. */
  paid?: string;
  /** What it has to be, without words: another size or tier is another article (lib/ordered.ts). */
  as?: string;
  /**
   * What is not decided about it, where its name does not say so. Without `open` it is a question
   * for the dealer, which nothing in the design can answer.
   */
  ask?: string;
  /** Something about it is not decided: the setting, or a cable on the page of the list. */
  open?: { step: WizardStep; field: string; server?: number | undefined } | 'cable';
}

/** Whether something connects the switch for remote maintenance with the rest. */
export const wayOutOfMaintenance = (config: ProjectConfig): boolean =>
  (config.switchFaces?.own ?? []).some((o) => switchIndex(o.on) === THIRD_SWITCH) ||
  !islandsOf(config).some((g) => g.length === 1 && g[0] === THIRD_SWITCH);

/** As it stands in a table: the model first, then what it has to be. */
export const lineText = (l: Pick<BomLine, 'item' | 'model'>): string =>
  l.model ? `${l.model} (${l.item})` : l.item;

/** What is to be ordered. */
export const toOrder = (lines: readonly BomLine[]): BomLine[] => lines.filter((l) => !l.there);

/** What is there already unless the user says otherwise: nobody buys a cluster that runs. */
export const isThereAlready = ({ meta }: ProjectConfig, group: BomGroup): boolean =>
  meta.running === true ? group !== 'own' : meta.mode === 'existing' && (group === 'servers' || group === 'disks'); // prettier-ignore

/** A part as a server holds it: other disks under the same line are other parts. */
const partKey = ({ id, is }: { id: string; is?: string | undefined }) => (is ? `${id}|${is}` : id);
/** What the design puts into a server now, by part. */
export function heldBy(
  config: ProjectConfig,
  plan: NetworkPlan,
  node: number,
): Record<string, number> {
  const order = { ...config.order };
  delete order.serversThere;
  const at = allNodes(config).findIndex((n) => n.index === node);
  return Object.fromEntries(
    billOfMaterials({ ...config, order }, plan).flatMap((l) => {
      const count = l.perServer?.[at] ?? 0;
      return count > 0 ? [[partKey(l), count] as const] : [];
    }),
  );
}

/**
 * Under which name the model and the price of a line are kept. `as` = what it has to be; said before
 * that was told apart, it counts until somebody says it of one in particular.
 */
export function articleKey(config: ProjectConfig, id: string, as = ''): string {
  if (as === '') return id;
  const key = `${id}#${shortHash(as)}`;
  const { models = {}, prices = {} } = config.order ?? {};
  const all = [...Object.keys(models), ...Object.keys(prices)];
  return !all.some((k) => k.startsWith(`${id}#`)) && all.includes(id) ? id : key;
}

/** Under which name its price is kept. */
export const priceKey = (l: Pick<BomLine, 'id' | 'key' | 'paid'>): string =>
  l.paid ?? l.key ?? l.id;
/** What one of them costs, as somebody entered it for exactly this; undefined = nobody has. */
export const priceOfLine = (config: ProjectConfig, l: Pick<BomLine, 'id' | 'key' | 'paid'>) =>
  config.order?.prices?.[priceKey(l)];

export const isMachine = (id: string) => id === SERVERS_LINE || /^server-\d+$/.test(id);
const bySpeed = (a: NicSpeed, b: NicSpeed) => NIC_SPEED_GBPS[a] - NIC_SPEED_GBPS[b];
export function billOfMaterials(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
  {
    prices = true,
    forSales = false,
  }: {
    /** Subscriptions with their list price; off for a document without costs. */
    prices?: boolean;
    /** Worded for people without StrataProx: no names of the design, no reference to its pages. */
    forSales?: boolean;
  } = {},
): BomLine[] {
  const base = MESSAGES[locale].engine.bom;
  const t: typeof base = forSales ? { ...base, ...base.sales } : base;
  const d = derive(config);
  const nodes = allNodes(config);
  const n = nodes.length;
  const lines: BomLine[] = [];
  const { models, there, serversThere, serversHold } = config.order ?? {};
  const here = new Set(config.meta.running ? [] : serversThere);
  /** Its power cables are in it already. */
  const isHere = (key: string) =>
    here.has(Number(/^server-(\d+)$/.exec(key)?.[1])) ||
    (/^switch-\d+$/.test(key) && !config.meta.running && ownsSwitch(config, Number(key.slice(7))));
  const add = (
    id: string,
    group: BomGroup,
    count: number,
    item: string,
    reason: string,
    more: Pick<BomLine, 'perServer' | 'open' | 'is' | 'needs' | 'switch' | 'ports' | 'ask'> & { there?: boolean; as?: string } = {}, // prettier-ignore
  ) => {
    if (count <= 0) return;
    const { as, ...rest } = more;
    const key = articleKey(config, id, as);
    const model = models?.[key];
    // In servers that are there already nothing has to be bought; with all of them there it all is.
    // What the design wants in them since then is bought: they do not have it.
    const left = more.perServer?.map((c, i) => {
      const { index } = nodes[i]!;
      if (!here.has(index)) return c;
      const holds = serversHold?.[`server-${index}`];
      // The machine itself is there, whatever was noted of its parts.
      if (isMachine(id)) return 0;
      return holds ? Math.max(0, c - (holds[partKey({ id, is: more.is })] ?? 0)) : 0;
    });
    const some = left?.some((c) => c > 0) === true && left.some((c, i) => c !== more.perServer![i]);
    const none = left !== undefined && !left.some((c) => c > 0);
    const per = some ? left : more.perServer;
    if (some) count = left.reduce((a, b) => a + b, 0);
    // More of something for servers that run already: the supplier and whoever builds it in must know.
    const into = nodes.filter((x, i) => here.has(x.index) && (left?.[i] ?? 0) > 0);
    if (into.length > 0) {
      const pieces = into.reduce((sum, x) => sum + left![nodes.indexOf(x)]!, 0);
      reason = [reason, t.upgrades(pieces, into.map((x) => x.hostname).join(', '))].filter(Boolean).join('; '); // prettier-ignore
    }
    lines.push({
      ...{ id, group, count, item, reason },
      ...(key !== id && { key }),
      ...(as !== undefined && { as }),
      ...{ there: there?.[id] ?? (none || (isThereAlready(config, group) && !/^windows-/.test(id))), ...rest, ...(per && { perServer: per }) }, // prettier-ignore
      ...(per?.length === n && per.every((c) => c === per[0]) ? { each: per[0]! } : {}),
      ...(model ? { model } : {}),
    });
  };
  /** A part of the servers: `count` in each of them, or only in those of the list. */
  const inServers = (count: number, indices?: readonly number[]) => ({
    perServer: nodes.map((x) => (!indices || indices.includes(x.index) ? count : 0)),
  });
  const speed = (s: NicSpeed) => NIC_SPEED_LABEL[s];
  const num = (x: number) => MESSAGES[locale].common.num(String(x));
  /** Ceph and ZFS need the disks themselves: without a word a supplier puts a RAID controller in. */
  const raw = (reason: string) => (forSales ? reason : `${reason}; ${t.hba}`);

  /** Nobody has said which sockets those with 10 GbE have: what is ordered for them can be wrong. */
  const openJack: Pick<BomLine, 'open' | 'ask'> = jackOpen(config)
    ? { open: { step: 'network', field: 'network.have' }, ask: t.askJack }
    : {};

  // ---- Servers: the hosts, their network ports and boot devices
  const racks = rackPlan(config, locale);
  const inRacks = racks ? [...racks.racks.flatMap((r) => r.devices), ...racks.homeless] : [];
  // Only a height somebody chose is a demand on the supplier; the suggested one is none.
  const heights = new Set(
    inRacks.flatMap((x) =>
      x.kind === 'server' ? [config.racks?.units?.[x.key] ? x.units : 0] : [],
    ),
  );
  const about = [
    n > 1 ? t.serversCluster(n) : t.serversSingle,
    // A mini PC of a homelab has neither.
    ...(isHomelab(config) ? [] : [t.serverNeeds]),
    ...(heights.size === 1 && !heights.has(0) ? [t.serverHeight([...heights][0]!)] : []),
  ].join('; ');
  // Servers of another model are a line of their own.
  const others = ownModels(config);
  const alone = others.flatMap((g) => g.nodes);
  const usual = nodes.filter((x) => !alone.includes(x.index)).map((x) => x.index);
  add(SERVERS_LINE, 'servers', usual.length, t.servers, about, others.length > 0 || here.size > 0 ? inServers(1, usual) : {}); // prettier-ignore
  for (const g of others)
    add(serverLine(g.nodes[0]!), 'servers', g.nodes.length, t.servers, about, inServers(1, g.nodes)); // prettier-ignore
  // CPUs and RAM, by what each server has.
  const compute = nodes.map((node) => nodeCompute(config, node.index));
  const tally = (values: readonly { key: number; count: number }[]) => {
    const out = new Map<number, number[]>();
    values.forEach(({ key, count }, i) => {
      if (key > 0) out.set(key, out.get(key) ?? nodes.map(() => 0));
      if (key > 0) out.get(key)![i] = count;
    });
    return [...out].sort(([a], [b]) => a - b);
  };
  const sum = (list: readonly number[]) => list.reduce((a, b) => a + b, 0);
  const spread = (list: readonly number[]) =>
    forSales ? '' : t.perServer(new Set(list).size === 1 ? `${list[0]}` : list.join('/'));
  const cpus = tally(compute.map((c) => ({ key: c.coresPerSocket, count: c.socketsPerNode })));
  for (const [cores, list] of cpus)
    add(`cpu-${cores}`, 'servers', sum(list), t.cpu(cores), spread(list), { perServer: list });
  const noCores = compute.map((c) => (c.coresPerSocket ? 0 : c.socketsPerNode));
  if (sum(noCores) > 0)
    add('cpu-open', 'servers', sum(noCores), t.cpuOpen, t.notEntered, { perServer: noCores, open: { step: 'cluster', field: 'cluster.compute.coresPerSocket' } }); // prettier-ignore
  const rams = tally(compute.map((c) => ({ key: c.ramPerNodeGb, count: 1 })));
  for (const [gb, list] of rams)
    add(`ram-${gb}`, 'servers', sum(list), t.ram(num(gb)), spread(list), { perServer: list });
  const noRam = compute.map((c) => (c.ramPerNodeGb ? 0 : 1));
  if (sum(noRam) > 0)
    add('ram-open', 'servers', sum(noRam), t.ramOpen, t.notEntered, { perServer: noRam, open: { step: 'cluster', field: 'cluster.compute.ramPerNodeGb' } }); // prettier-ignore

  // One line per speed and plug, RDMA-capable ports (RoCE v2) on a line of their own.
  const ports = new Map<
    string,
    { s: NicSpeed; rdma: boolean; plug: string; perServer: number[] }
  >();
  nodes.forEach((node, i) => {
    for (const { speed: s, rdma, plug } of serverPorts(config, node.index)) {
      // The usual plug needs no mention in the ID: RJ45 up to 2.5 GbE, a module above.
      const usual = (plug === 'RJ45') === NIC_SPEED_GBPS[s] <= 2.5;
      const key = `${s}${rdma ? '-rdma' : ''}${usual ? '' : plug === 'RJ45' ? '-rj45' : '-sfp'}`;
      const p = ports.get(key) ?? { s, rdma, plug, perServer: nodes.map(() => 0) };
      p.perServer[i]!++;
      ports.set(key, p);
    }
  });
  /** Cards in a slower port of a switch: not every one of them runs at that speed. */
  const slower = new Map<NicSpeed, Set<NicSpeed>>();
  if (config.switchFaces)
    for (const p of switchFaces(config, plan, {}, locale).flatMap((f) => f.ports))
      if (p.slow && p.cable?.of === 'server' && p.cable.speed)
        slower.set(p.cable.speed, (slower.get(p.cable.speed) ?? new Set()).add(p.speed));
  for (const [key, { s, rdma, plug, perServer }] of [...ports].sort(
    ([, a], [, b]) => bySpeed(a.s, b.s) || Number(a.rdma) - Number(b.rdma),
  ))
    add(
      `nic-${key}`,
      'servers',
      sum(perServer),
      rdma ? t.rdmaNicPorts(speed(s), plug) : t.nicPorts(speed(s), plug),
      [spread(perServer), jackOpen(config) && s === '10G' && t.jackOpen, slower.has(s) && t.alsoAt([...slower.get(s)!].map(speed).join(', '))].filter(Boolean).join('; '), // prettier-ignore
      { perServer: perServer, ...(s === '10G' && openJack), ...(slower.has(s) && { needs: t.alsoAt([...slower.get(s)!].map(speed).join(', ')), ...(!(s === '10G' && openJack.open) && { ask: t.askAlsoAt(speed(s), [...slower.get(s)!].map(speed).join(', ')) }) }) }, // prettier-ignore
    );
  const { bootDisk, local } = config.storage;
  /** LVM-thin or a directory on disks nobody has described: one line says that they are needed. */
  const unknownLocal =
    config.storage.primary === 'local' &&
    local.place === 'own' &&
    (!local.media || local.sizeTb === 0);
  const ssd = ssdClasses(config);
  /** The class in the name, so nobody orders the wrong kind. */
  const classed = (item: string, c: SsdClass | undefined) =>
    c ? `${item}, ${t.ssdClass[c]}` : item;
  // With the guests on the boot disks, their size is that of the storage.
  const { gb: bootGb, on: onBoot } = bootDiskGb(config);
  const bootSize = bootGb === 0 ? t.sizeOpen : bootGb >= 1000 ? `${num(bootGb / 1000)} TB` : `${num(bootGb)} GB`; // prettier-ignore
  const bootOpen: Pick<BomLine, 'open'> =
    bootGb > 0
      ? {}
      : { open: { step: 'storage', field: onBoot?.main ? 'storage.zfs.systemDiskTb' : 'storage.bootDiskGb' } }; // prettier-ignore
  const bootIs = { ...(bootGb > 0 && { is: `${bootGb}` }), as: [bootGb || 'open', ssd.boot].filter(Boolean).join(' ') }; // prettier-ignore
  /** Without it a supplier offers any, as with the disks of the VMs. */
  const bootAsk: Pick<BomLine, 'open' | 'ask'> =
    asksBootSsd(config) && !ssd.boot && !isHomelab(config)
      ? { open: bootOpen.open ?? { step: 'storage', field: 'storage.bootSsd' }, ask: t.askClass }
      : {};
  const bootSsd = classed(t.bootSsd(bootSize), ssd.boot);
  if (bootDisk === 'zfs-mirror')
    add('boot', 'servers', 2 * n, bootSsd, t.bootMirror, {
      ...inServers(2),
      ...bootOpen,
      ...bootAsk,
      ...bootIs,
    });
  else if (bootDisk === 'single')
    add('boot', 'servers', n, bootSsd, t.bootSingle, { ...inServers(1), ...bootOpen, ...bootAsk, ...bootIs }); // prettier-ignore
  else
    add('boot', 'servers', n, t.bootKit(bootSize), t.bootKitReason, {
      ...inServers(1),
      ...bootOpen,
      ...bootIs,
    });

  if (racks) add('rails', 'servers', n, t.rails, t.railsReason, inServers(1));

  // ---- Disks: Ceph OSDs, grouped by kind and size
  if (hasCeph(config)) {
    const groups = new Map<
      string,
      { media: CephMedia; sizeTb: number; perNode: number[]; perServer: number[] }
    >();
    for (const [i, node] of nodes.entries()) {
      const layout = osdLayout(config, node.index);
      const key = `${layout.media}-${layout.osdSizeTb}`;
      const g = groups.get(key) ?? {
        media: layout.media,
        sizeTb: layout.osdSizeTb,
        perNode: [],
        perServer: nodes.map(() => 0),
      };
      g.perNode.push(layout.osdsPerNode);
      g.perServer[i] = layout.osdsPerNode;
      groups.set(key, g);
    }
    for (const [key, g] of groups) {
      const total = g.perNode.reduce((a, b) => a + b, 0);
      const even = g.perNode.length === n && g.perNode.every((c) => c === g.perNode[0]);
      add(
        `osd-${key}`,
        'disks',
        total,
        classed(
          t.osd(t.media[g.media], MESSAGES[locale].common.num(String(g.sizeTb))),
          g.media === 'hdd' ? undefined : storageDetails(config, cephStorage(config)!).ssd,
        ),
        raw(even ? t.osdEven(g.perNode[0]!) : t.osdServers(g.perNode.length)),
        { perServer: g.perServer, needs: t.hba },
      );
    }
  }

  // ---- Disks: the ZFS pools and other storages on disks of the servers, by kind and size
  for (const p of planStorages(config)) {
    if (p.kind === 'ceph' || (p.main && unknownLocal)) continue;
    const { disks, ssd: grade } = storageDetails(config, p);
    if (!disks) continue;
    const groups = new Map<string, { set: DiskSet; perServer: number[] }>();
    for (const [i, node] of nodes.entries()) {
      const set = disksOn(config, p, node.index);
      if (!set) continue;
      const key = `${set.media}-${set.sizeTb}`;
      const g = groups.get(key) ?? { set, perServer: nodes.map(() => 0) };
      g.perServer[i] = set.disks;
      groups.set(key, g);
    }
    const usual = `${disks.media}-${disks.sizeTb}`;
    for (const [key, { set, perServer }] of groups) {
      const base = p.main ? (isLocal(p) ? 'local' : 'zfs') : `local-${p.id}`;
      const some = perServer.filter((c) => c > 0);
      const even = some.every((c) => c === some[0]);
      const reason = [
        ...(even ? [t.osdEven(some[0]!)] : []),
        // “8 per server” is not on all of them.
        ...(even && (some.length === n || forSales) ? [] : [t.osdServers(some.length)]),
      ].join(', ');
      const why = p.kind.startsWith('zfs') ? raw(reason) : reason;
      const size = num(set.sizeTb);
      add(
        key === usual ? base : `${base}-${key}`,
        'disks',
        some.reduce((a, b) => a + b, 0),
        classed(
          p.kind === 'local-lvm' || p.kind === 'local-dir'
            ? t.localDisk(t.media[set.media], size)
            : t.zfsDisk(t.media[set.media], size),
          set.media === 'hdd' ? undefined : grade,
        ),
        p.main ? why : t.forStorage(p.id, why),
        {
          perServer,
          is: key,
          as: [key, grade].filter(Boolean).join(' '),
          ...(p.kind.startsWith('zfs') && { needs: t.hba }),
        },
      );
    }
  }

  // ---- Network: the switches with the ports they need, then every cable
  const portPlan = switchPortPlan(config, plan);
  /** Those the servers are plugged into by themselves are alike; further ones stand for themselves. */
  const both = portPlan.switches.filter((s) => s.index < 2);
  // One of the two is there already: the other one is bought, with the ports that one needs.
  const missing = both.filter((s) => !ownsSwitch(config, s.index));
  const oneThere = missing.length > 0 && missing.length < both.length;
  const drawn = config.switchFaces ? switchFaces(config, plan, {}, locale) : [];
  /** The ports somebody entered: what the switch has or is to have, whatever is plugged in. */
  const socketsAre = (index: number): string => {
    const face = drawn.find((f) => f.id === switchId(index));
    return face
      ? portKinds(face)
          .map((k) => `${k.count}x${k.speed}${k.plug}`)
          .join('+')
      : '';
  };
  const entered = (index: number, named: boolean): string[] => {
    const face = drawn.find((f) => f.id === switchId(index));
    if (!face || face.ports.length === 0) return [];
    const ports = portKinds(face).map((k) => `${k.count} × ${speed(k.speed)} ${plugName(k.plug, k.speed)}`).join(', '); // prettier-ignore
    return [t.switchEntered(named ? letterOf(config, index) : null, ports)];
  };
  const runs = boughtCables(config, plan);
  /** Two with other ports or sockets are two devices to order, not two of one. */
  const differ = both.length > 1 && !both.every((s) => entered(s.index, false).join() === entered(both[0]!.index, false).join()); // prettier-ignore
  const alike = differ ? [] : oneThere ? missing : both;
  const swCount = alike.length;
  if (plan.links.some((l) => !l.purposes.includes('unused'))) {
    const refs = nodes.map(
      (node) => new Map(namedNics(config, node.index).map((x) => [x.name, x] as const)),
    );
    /** Every port that is needed on a switch, as the switch has it and not as the cable is planned. */
    const faces = switchFaces(config, plan, {}, locale, true);
    const faceOf = (index: number) => faces.find((f) => f.id === switchId(index));
    const kindsOf = (sw: SwitchPorts) => {
      const here = new Map<string, number>();
      for (const row of sw.rows) {
        // Ports that are only assumed say nothing about what the switch has to have.
        const face = faceOf(sw.index);
        const port = face?.guessed ? undefined : face?.ports.find((p) => p.cable?.key === row.key);
        if (port) {
          const label = `${speed(port.speed)} ${plugName(port.plug, port.speed)}`;
          here.set(label, (here.get(label) ?? 0) + 1);
          continue;
        }
        const nic = refs[row.node - 1]?.get(row.port);
        const { kind } = cableToSwitch(config, nic ? `${nic.group}.${nic.position}` : '', row.speed, row.node, row.switch); // prettier-ignore
        const label = `${speed(row.speed)} ${connector(kind, row.speed)}`;
        here.set(label, (here.get(label) ?? 0) + 1);
      }
      return here;
    };
    const listed = (list: Map<string, number>) => [...list].map(([k, c]) => `${c} × ${k}`).join(', '); // prettier-ignore
    /** The most of each kind of port on one switch. */
    const kinds = new Map<string, number>();
    for (const sw of alike)
      for (const [k, c] of kindsOf(sw)) kinds.set(k, Math.max(kinds.get(k) ?? 0, c));
    // A switch with ports for modules takes no patch cable: that has to be said when it is bought.
    const copper = [...kinds].reduce((n, [k, c]) => n + (/RJ45/.test(k) ? c : 0), 0);
    const fast = [...kinds.keys()].some((k) => !/RJ45/.test(k));
    const oobMost = Math.max(0, ...alike.map((s) => s.oob));
    /** Cables of the devices beside the servers, by the switch they go to. */
    const devices = (at: (index: number) => boolean, router = false) => {
      const seen = faces.filter((f) => at(switchIndex(f.id))).flatMap((f) => f.cables.filter((c) => c.of === 'device' && /^router/.test(c.key) === router)); // prettier-ignore
      if (faces.length > 0) return seen.length;
      return cableRuns(config, plan).reduce((n, run) => {
        if (run.use !== 'device' || !run.device || (run.device === 'router') !== router) return n;
        const homes =
          run.device === 'router'
            ? routerCables(config).map((c) => c.switch)
            : deviceSwitches(config, run.device, run.count, run.storage);
        return n + Array.from({ length: run.count }, (_, i) => homes[i % homes.length]!).filter(at).length; // prettier-ignore
      }, 0);
    };
    /** The cables to the switches it acts as one with take ports, too. */
    const between = (i: number | undefined): string[] => {
      const links = i === undefined ? [] : peerLinks(config).filter((l) => l.pair.includes(i));
      if (links.length === 0) {
        // Two that do not act as one have a plain cable between them: its port is taken all the same.
        const plain = plainLinks(config).filter((l) => l.pair.includes(i ?? -1)).length;
        if (plain === 0) return [];
        const label = faceOf(i!)?.ports.filter((p) => p.cable?.of === 'peer' || p.cable?.key.startsWith('own/')).map((p) => `${speed(p.speed)} ${plugName(p.plug, p.speed)}`)[0]; // prettier-ignore
        return [t.switchBetween(plain, label ?? t.switchPortPlain)];
      }
      // As the switch has them: a slot with a module in it is ordered as a slot.
      const face = faceOf(i!);
      const mine = face?.guessed ? [] : (face?.ports.filter((p) => p.cable?.of === 'peer') ?? []);
      if (mine.length > 0) {
        const kinds = new Map<string, number>();
        for (const p of mine) {
          const label = `${speed(p.speed)} ${plugName(p.plug, p.speed)}`;
          kinds.set(label, (kinds.get(label) ?? 0) + 1);
        }
        return [...kinds].map(([label, count]) => t.switchBetween(count, label));
      }
      const { speed: s, cable: c } = peerCable(config, plan, links[0]!);
      return [t.switchBetween(links.length * peerCables(config), `${speed(s)} ${connector(c.kind, s)}`)]; // prettier-ignore
    };
    /** The switch that is there, for a supplier who has never seen the design. */
    const there = (sw: SwitchPorts) =>
      [switchTitle(sw, MESSAGES[locale].engine.network.oob.switchName(sw.letter, false)), modelOfSwitch(config, sw.index) || (forSales && t.modelFollows), ...entered(sw.index, false)].filter(Boolean).join(', '); // prettier-ignore
    /**
     * What it has to have, what goes into it, and what it has to work with. In one list, somebody
     * who buys one adds up ports that are the same ones.
     */
    const switchSays = (
      must: string[],
      also: string[],
      used: string[],
      rest: string[],
      known = must.length > 0,
    ) =>
      // prettier-ignore
      known
        ? [
            t.switchMust([...must, ...also].map((x) => x.replace(/^(?:with|mit) /, '')).join('; ')),
            t.switchUsed(used.map((x) => x.replace(/^(?:plus|dazu) /, '')).join('; ')),
            ...rest.map((x) => `${x.charAt(0).toUpperCase()}${x.slice(1)}.`),
          ].join(' ')
        : [...must, used[0]!, ...also, ...used.slice(1), ...rest].join('; ');
    /** Two switches are bought for it or not: nobody can order them before that is known. */
    const asOneUnknown: Pick<BomLine, 'open' | 'ask'> = asOneOpen(config)
      ? {
          open: { step: 'network', field: 'network.have.asOne' },
          ask: `${t.askAsOne}${oneThere && !forSales && both.every((s) => !ownsSwitch(config, s.index) || modelOfSwitch(config, s.index) === '') ? ` ${t.askModel}` : ''}`,
        }
      : {};
    const bought = (i: number) => alike.some((s) => s.index === i);
    const others = devices(bought);
    add(
      'switches',
      'network',
      swCount,
      switchesActAsOne(config) && !(asOneOpen(config) && alike.every((s) => ownsSwitch(config, s.index))) ? t.switchesRedundant : t.switch, // prettier-ignore
      switchSays(
        // What to buy comes first: whoever reads the paper stops there.
        alike.flatMap((s) => entered(s.index, swCount > 1)),
        // One that cannot route would be the wrong one, whatever ports it has.
        config.network.router?.kind === 'switch' ? [t.switchRoutes] : [],
        [
          t.switchPorts(listed(kinds), swCount),
          // Where the ports are entered, each cable is looked at by itself.
          ...(copper && fast && !alike.every((s) => config.switchFaces?.faces[switchId(s.index)]) ? [t.switchCopper(copper)] : []), // prettier-ignore
          ...(others ? [t.switchOthers(others, swCount)] : []),
          ...(devices(bought, true) ? [t.switchRouter(devices(bought, true), swCount)] : []), // prettier-ignore
          ...(oobMost ? [t.oobPorts(oobMost)] : []),
          ...between(alike[0]?.index),
          t.switchUplinks,
        ],
        oneThere ? [t.switchOther(there(both.find((s) => !missing.includes(s))!), switchesActAsOne(config) || asOneOpen(config))] : [], // prettier-ignore
      ),
      { ...asOneUnknown, as: [...new Set(alike.map((s) => socketsAre(s.index)))].join('|'), ports: [...new Set(alike.flatMap((s) => entered(s.index, false)))].join('; ') }, // prettier-ignore
    );
    // The one that is there keeps a line of its own: what is said of it is never said of the other.
    const owned = (i: number) => i < 2 && oneThere && ownsSwitch(config, i);
    for (const sw of portPlan.switches.filter((s) => s.index >= 2 || differ || owned(s.index))) {
      const mine = kindsOf(sw);
      const acts = actsAsOneWith(config, sw.index).length > 1;
      add(
        owned(sw.index)
          ? oneSwitch(sw.index)
          : sw.index === 0 || (sw.index === 1 && oneThere)
            ? 'switches'
            : `switch-${sw.index}`,
        'network',
        1,
        // Of one that is there already nobody claims what nobody has said.
        acts && !(asOneOpen(config) && owned(sw.index)) ? t.switchesRedundant : t.switch,
        switchSays(
          // What we call it is nothing it must have.
          [...(forSales && !owned(sw.index) && entered(sw.index, false).length > 0 ? [] : [switchTitle(sw, MESSAGES[locale].engine.network.oob.switchName(sw.letter, false))]), ...entered(sw.index, false)], // prettier-ignore
          [],
          [
            ...(mine.size > 0 ? [t.switchPorts(listed(mine), 1)] : []),
            ...(devices((i) => i === sw.index) ? [t.switchOthers(devices((i) => i === sw.index), 1)] : []), // prettier-ignore
            ...(devices((i) => i === sw.index, true) ? [t.switchRouter(devices((i) => i === sw.index, true), 1)] : []), // prettier-ignore
            ...(sw.oob ? [t.oobPorts(sw.oob)] : []),
            ...between(sw.index),
            t.switchUplinks,
          ],
          [
            ...(forSales && !owned(sw.index) && entered(sw.index, false).length > 0 ? [t.switchCalled(switchTitle(sw, MESSAGES[locale].engine.network.oob.switchName(sw.letter, false)))] : []), // prettier-ignore
            ...(oneThere && !ownsSwitch(config, sw.index) ? [t.switchOther(there(both.find((s) => !missing.includes(s))!), switchesActAsOne(config) || asOneOpen(config))] : []), // prettier-ignore
          ],
          entered(sw.index, false).length > 0,
        ),
        sw.index < 2 ? { ...(owned(sw.index) ? {} : { as: socketsAre(sw.index) }), switch: sw.index, ports: entered(sw.index, false).join('; '), there: isThereAlready(config, 'network') || ownsSwitch(config, sw.index), ...(ownsSwitch(config, sw.index) ? {} : asOneUnknown) } : {}, // prettier-ignore
      );
    }
  }
  const oob = oobPlan(config, locale);
  if (onlyForMaintenance(config))
    add(
      'oob-switch',
      'network',
      1,
      t.oobSwitch,
      `${t.oobSwitchReason(oobCables(oob) + portPlan.management.length)}${wayOutOfMaintenance(config) ? '' : `; ${t.oobWayOut}`}`, // prettier-ignore
    );

  // Cables of one kind are one line, whatever they are for; so are the transceivers.
  const cables = new Map<string, { item: string; open: boolean; jack: boolean; uses: [number, string][] }>(); // prettier-ignore
  const modules = new Map<string, { count: number; reason: string; ask: string }>();
  const cable = (count: number, c: Cable, name: string, key: string, use: string) => {
    const length = c.lengthM > 0 ? `${num(c.lengthM)} m` : t.lengthOpen;
    const id = `cable-${key}-${c.lengthM}`;
    const jack = Boolean(openJack.open) && /10G$/.test(key) && c.kind === 'dac';
    const known = cables.get(id) ?? { item: `${name}, ${length}`, open: c.lengthM === 0, jack, uses: [] }; // prettier-ignore
    const same = known.uses.find(([, u]) => u === use);
    if (same) same[0] += count;
    else known.uses.push([count, use]);
    cables.set(id, known);
  };
  const optics = (name: string, count: number, reason: string, ask = '') =>
    modules.set(name, {
      ask: [...new Set([modules.get(name)?.ask, ask].filter(Boolean))].join(' '),
      count: (modules.get(name)?.count ?? 0) + count,
      reason: [...new Set([modules.get(name)?.reason, reason].filter(Boolean))].join('; '),
    });
  for (const run of runs) {
    const { kind } = run.cable;
    const plug = fibrePlug(kind, run.speed);
    const [name, key] =
      kind === 'copper'
        ? run.speed === '10G'
          ? [t.copper('6A'), 'cat6a']
          : [t.copper('6'), 'cat6']
        : kind === 'dac'
          ? [t.dac(MODULE[run.speed], speed(run.speed)), `dac-${run.speed}`]
          : kind === 'aoc'
            ? [t.aoc(MODULE[run.speed], speed(run.speed)), `aoc-${run.speed}`]
            : kind === 'multimode'
              ? [t.multimode(plug), `om4-${plug}`]
              : [t.singlemode, 'os2'];
    const use =
      run.use === 'mesh'
        ? t.meshReason(n)
        : run.use === 'device'
          ? `${t.device[run.device!](forSales ? '' : (run.storage ?? '')).replace(/ {2,}/g, ' ')}${run.port && !forSales ? t.asItsPort : ''}`
          : t.use[run.use];
    cable(run.count, run.cable, name!, key!, use);
    const module = transceiver(kind, run.speed);
    if (module) optics(module, 2 * run.count, t.transceiverReason);
  }
  // An RJ45 cable at a slot of a server: that one needs a module, too; between two servers, both.
  for (const at of NIC_SPEEDS) {
    const its = runs.filter((r) => r.cable.module && r.speed === at);
    const slots = its.filter((r) => r.use !== 'device').reduce((sum, r) => sum + r.count * (r.use === 'mesh' ? 2 : 1), 0); // prettier-ignore
    if (slots > 0) optics(copperModule(at), slots, t.serverModuleReason(slots), t.askModules);
    for (const r of its.filter((x) => x.use === 'device')) optics(copperModule(at), r.count, t.copperModuleReason(r.count, r.device ? t.moduleAt[r.device] : ''), t.askDeviceModule); // prettier-ignore
  }
  // An RJ45 cable in a slot of a switch: the module goes there.
  for (const f of drawn)
    for (const at of ['10G', '1G'] as const) {
      const here = f.ports.filter((p) => p.misfit === 'module' && (p.cable?.speed === '10G') === (at === '10G')).length; // prettier-ignore
      if (here === 0) continue;
      // The switch itself may be on no line any more: whoever sells the module has to know which it is.
      const index = switchIndex(f.id);
      const model = modelOfSwitch(config, index);
      const unknown = ownsSwitch(config, index) && model === '';
      optics(copperModule(at), here, t.copperModuleReason(here, model ? `${f.title} (${model})` : f.title), unknown ? (forSales ? t.modelOfFollows : t.askWhichSwitch)(f.title) : ''); // prettier-ignore
    }
  const fabrics = fibreChannel(config);
  // HBA ports and cables of every SAN on FC or SAS: the main one, then the extra ones.
  for (const p of planStorages(config).filter(onHba)) {
    const hba = sanPortSpeed({
      sharedBlockProtocol: p.blockProtocol,
      sanPortSpeed: p.sanPortSpeed,
    })!;
    const san = p.blockProtocol;
    const metro = p.main && isMetro(config.storage);
    const why = (reason: string) => (p.main ? reason : t.forStorage(p.id, reason));
    const id = (base: string) => (p.main ? base : `${base}-${p.id}`);
    if (san === 'fc' || san === 'nvme-fc')
      add(
        id(san),
        'network',
        n * portsForPaths(p.paths),
        san === 'fc' ? t.fcPorts(hba.speed) : t.nvmeFcPorts(hba.speed),
        why(t.fcReason(portsForPaths(p.paths), p.paths, metro)),
        inServers(portsForPaths(p.paths)),
      );
    const fabric = fabrics.find((f) => f.id === p.id);
    if (fabric) {
      add(id('fc-switch'), 'network', fabric.switches, t.fcSwitch(hba.speed), why(t.fcSwitchReason(Math.ceil(fabric.cables / fabric.switches)))); // prettier-ignore
      const multi = fabric.cable.kind === 'multimode';
      cable(fabric.cables, fabric.cable, multi ? t.multimode('LC') : t.singlemode, multi ? 'om4-LC' : 'os2', why(t.fcCableReason)); // prettier-ignore
      optics(t.fcModule(hba.speed, multi), fabric.cables, t.fcModuleReason);
    }
    if (san === 'sas') {
      add(
        id('sas'),
        'network',
        n * p.paths,
        t.sasPorts(hba.speed),
        why(t.fcReason(p.paths, p.paths, metro)),
        inServers(p.paths),
      );
      add(id('sas-cable'), 'cables', n * p.paths, t.sasCable(hba.speed), why(t.sasCableReason));
    }
  }

  // The way between the rooms is asked once, for all of them.
  const between = roomLinks(config, plan);
  const openAt: BomLine['open'] =
    between?.lines.length && !config.rooms.distanceM
      ? { step: 'rooms', field: 'rooms.distanceM' }
      : 'cable';
  /** Of these cables, those that go into no port of their switch: it has the other socket. */
  const unfit = (id: string) =>
    drawn.flatMap((f) => f.unfit).filter((c) => c.of === 'server' && id.startsWith(`${c.kind}-${c.speed}`)).length; // prettier-ignore
  for (const [id, { item, open, jack, uses }] of cables)
    add(
      id,
      'cables',
      sum(uses.map(([c]) => c)),
      item,
      [...uses.map(([c, use]) => (uses.length > 1 ? `${c} × ${use}` : use)), ...(jack ? [t.jackOpen] : []), ...(unfit(id) ? [t.cableUnfit(unfit(id))] : [])].join('; '), // prettier-ignore
      jack ? openJack : unfit(id) ? { open: { step: 'network', field: 'network.have' }, ask: t.askJack } : open ? { open: openAt } : {}, // prettier-ignore
    );
  for (const [name, { count, reason, ask }] of modules)
    add(`module-${name.replace(/[^A-Za-z0-9+]+/g, '-')}`, 'cables', count, t.transceiver(name), reason, ask ? { ask } : {}); // prettier-ignore

  // ---- What goes from one room to the other: more than patch cables where these are buildings
  if (between?.lines.length && config.rooms.between?.way !== 'direct') {
    const { way, fibres } = config.rooms.between ?? {};
    const enough = way === 'fibre' && fibres !== undefined && fibres >= between.fibres;
    if (!enough || between.copper + between.fixed > 0)
      add('room-link', 'cables', 1, t.roomLink(between.fibres, between.copper), t.roomLinkReason, {
        open: { step: 'rooms', field: 'rooms.between' },
      });
  }

  // ---- Rack and power
  if (racks) {
    if (config.racks?.use === 'new') {
      for (const units of new Set(racks.racks.map((r) => r.units)))
        add(`rack-${units}`, 'rack', racks.racks.filter((r) => r.units === units).length, t.rack(units), t.rackReason); // prettier-ignore
    }
    const kind = (k: RackKind) => inRacks.filter((x) => x.kind === k).length;
    add('rails-backup', 'rack', kind('backup'), t.railsBackup, t.railsReason);
    add('shelf', 'rack', inRacks.filter((x) => x.key === 'qdevice').length, t.shelf, t.shelfReason);
    const strips = racks.racks.map((r) => stripsOf(config, racks, r));
    const most = Math.max(0, ...strips.map((x) => x.outlets));
    add('pdu', 'rack', sum(strips.map((x) => x.count)), t.pdu(most), t.pduReason(strips.some((x) => x.count > 1), config.power.ups)); // prettier-ignore
    add('power-cable', 'rack', sum(inRacks.filter((x) => !/^rack\./.test(x.key) && !isHere(x.key)).map((x) => x.feeds)), t.powerCable, t.powerCableReason(inRacks.some((x) => isHere(x.key)))); // prettier-ignore
  }
  // On a table the devices need power all the same.
  if (config.racks?.use === 'none')
    add('power-cable', 'rack', sum(designDevices(config, locale).filter((x) => !isHere(x.key)).map((x) => x.feeds)), t.powerCableRoom, t.powerCableRoomReason); // prettier-ignore
  const power = powerPlan(config);
  // Without racks nobody asked for strips; a UPS with too few outlets needs one all the same.
  const short = racks ? [] : stripsForUps(config);
  if (short.length > 0) add('pdu', 'rack', short.length, t.pdu(Math.max(...short)), t.pduForUps);
  if (power) {
    // The same size everywhere: the larger room decides. One with a size of its own stands alone.
    const all = power.rooms.flatMap((r) => r.units.map((u) => ({ ...u, need: r.need })));
    const usual = all.filter((u) => u.va === null);
    const va = Math.max(0, ...usual.map((u) => u.need ?? 0));
    add('ups', 'rack', usual.length, t.ups(va), t.upsReason(Math.max(0, ...usual.map((u) => u.runtimeMin))), va ? {} : { open: { step: 'rooms', field: 'power.serverWatts' } }); // prettier-ignore
    for (const u of all)
      if (u.va !== null) add(`own-${u.name}`, 'rack', 1, t.upsOwn(u.va), t.upsReason(u.runtimeMin));
    if (config.power.connection === 'network')
      add('ups-card', 'rack', power.count, t.upsCard, t.upsCardReason);
  }

  // ---- Other machines: witness, backup, shared storage
  if (d.hasQDevice)
    add(
      'qdevice',
      'other',
      1,
      t.qdevice,
      qdeviceDualHomed(config) ? `${t.qdeviceReason}; ${t.dualNics}` : t.qdeviceReason,
    );
  if (config.manager?.place === 'own') add('pdm', 'other', 1, t.manager, t.managerReason);
  // The router of the internet line comes with the line.
  const router = routerOf(config);
  /** One in an RJ45 port and one in a slot are two sockets of the same machine. */
  const socketsOf = (its: readonly BoughtRun[]) => {
    const by = new Map<string, number>();
    // With a module in it, its port is still a slot.
    for (const r of its) by.set(`${speed(r.speed)} ${socketOf(r.cable, r.speed)}`, (by.get(`${speed(r.speed)} ${socketOf(r.cable, r.speed)}`) ?? 0) + r.count); // prettier-ignore
    const said = by.size > 0 && t.hostPorts([...by].map(([k, n]) => `${n} × ${k}`).join(', '));
    // Taken from the switches they go into; nobody builds many devices with one of each.
    return said && by.size > 1 ? `${said} (${t.mixedPorts})` : said;
  };
  if (router?.kind === 'firewall' && isRouterDevice(router)) {
    const pair = isRouterPair(router);
    const reason = [
      t.firewallReason(
        routedNetworks(config, plan).filter((x) => x.by === 'router' && !x.cut).length,
      ),
      ...(pair ? [t.firewallPair] : []),
      ...(!pair && routerSwitches(config).length > 1 ? [t.dualNics] : []),
      ...[socketsOf(runs.filter((r) => r.device === 'router'))].filter((x) => x !== false),
    ].join('; ');
    add('firewall', 'other', pair ? 2 : 1, t.firewall(speed(routerSpeed(config, plan))), reason);
  }
  const { pbsPlacement, offsiteCopy } = config.backup;
  // A host with a second NIC on the other switch says so (backup.dualUplink).
  const nics = (host: 'pbs' | 'veeam', reason: string) =>
    [reason, dualHomed(config, host) && t.dualNics, portsOf(host)].filter(Boolean).join('; ');
  /** Its cables are on the list as well: they have to go into what it has. */
  const portsOf = (host: 'pbs' | 'veeam') => {
    // Between two rooms they are two lines of cables, and still the ports of one machine.
    const its = runs.filter((r) => r.device === host);
    return socketsOf(its);
  };
  const { pbsDiskTb } = config.backup;
  const size = pbsDiskTb ? null : backupSize(config);
  const round = (tb: number) => num(tb < 10 ? Math.ceil(tb * 10) / 10 : Math.ceil(tb));
  /** How large the backups are; open, with what StrataProx reckons. */
  const datastore = pbsDiskTb
    ? t.datastore(num(pbsDiskTb))
    : size
      ? t.sizeReckoned(round(size.usualTb), round(size.diskTb))
      : t.sizeOpen;
  const datastoreOpen: Pick<BomLine, 'open'> = pbsDiskTb
    ? {}
    : { open: { step: 'backup', field: 'backup.pbsDiskTb' } };
  /** It has a cable, a port and an address for it: then it has to have the socket. */
  const pbsBmc = pbsPlacement === 'dedicated' && oobPlan(config, locale).ports.some((p) => p.cabled && p.id === 'bmc-pbs'); // prettier-ignore
  const sends = plan.assignments.find((a) => a.role === 'backup') ?? plan.assignments.find((a) => a.role === 'management'); // prettier-ignore
  const slowSenders = NIC_SPEED_GBPS[plan.links.find((l) => l.name === sends?.link)?.members[0]?.speed ?? '10G'] < 10; // prettier-ignore
  const pbsPorts = runs.filter((r) => r.use === 'device' && r.device === 'pbs');
  /** The servers send over their own ports, often slower ones: then nobody sees why it has faster ones. */
  const pbsFast = pbsPlacement === 'dedicated' && pbsPorts.some((r) => r.speed === '10G') && config.order?.cables?.pbs?.speed === undefined && slowSenders ? `; ${t.pbsFast}` : ''; // prettier-ignore
  if (d.usesPbs && pbsPlacement !== 'vm') {
    add(
      'pbs',
      'other',
      1,
      `${t.pbs}, ${datastore}`,
      `${pbsPlacement === 'remote' ? t.pbsRemote : nics('pbs', t.pbsDedicated)}; ${t.pbsNeeds(num(pbsRamGb(pbsDiskTb || size?.diskTb || 0)))}${pbsBmc ? `; ${t.pbsBmc}` : ''}${pbsFast}${asOneOpen(config) && pbsPlacement === 'dedicated' ? `; ${t.pbsWaits}` : ''}`,
      { ...datastoreOpen, as: pbsDiskTb ? String(pbsDiskTb) : 'open' },
    );
  }
  if (d.usesVeeam) add('veeam', 'other', 1, t.veeam, nics('veeam', t.veeamReason));
  // The copy holds what the first one holds, so without a size of its own it is as large.
  const copyTb = config.backup.offsiteDiskTb ?? 0;
  // Another product stands beside the plan, with all it needs.
  if (d.hasBackup && (d.usesPbs || !d.usesOther) && offsiteCopy)
    add(
      'offsite',
      'other',
      1,
      d.usesPbs ? `${t.offsite}, ${copyTb ? t.datastore(num(copyTb)) : datastore}` : t.offsite,
      d.usesPbs ? t.offsiteReason : `${t.offsiteReason}; ${t.offsiteAsLarge}`,
      d.usesPbs && !copyTb ? datastoreOpen : {},
    );
  // A NAS or Ethernet SAN cabled to both switches says so (storage.sharedDualUplink).
  const switched = new Set(
    switchedStorages(config)
      .filter((p) => storageDualHomed(config, p))
      .map((p) => p.id),
  );
  const cabled = (id: string, reason: string) =>
    [reason, switched.has(id) && t.bothSwitches, socketsOf(runs.filter((r) => r.use === 'device' && r.storage === id))].filter(Boolean).join('; '); // prettier-ignore
  const mainId = planStorages(config)[0]!.id;
  const { sharedCapacityTb } = config.storage;
  const noted = (p: PlanStorage) => {
    const { arrayDisks } = storageDetails(config, p);
    return arrayDisks ? ` (${arrayDisks})` : '';
  };
  const usable =
    (sharedCapacityTb ? t.usable(num(sharedCapacityTb)) : t.sizeOpen) +
    noted(planStorages(config)[0]!);
  const usableOpen: Pick<BomLine, 'open'> = sharedCapacityTb
    ? {}
    : { open: { step: 'storage', field: 'storage.sharedCapacityTb' } };
  if (config.storage.primary === 'shared-block') {
    const m = config.storage.sanMirror;
    const names = METRO_NAMES[m.vendor];
    if (isMetro(config.storage)) {
      add(
        'san',
        'other',
        2,
        `${t.san}, ${usable}`,
        t.sanMetroReason(names?.feature ?? t.metroOther),
        { ...usableOpen, as: `${sharedCapacityTb || 'open'}` },
      );
      if (m.witness)
        add('metro-witness', 'other', 1, names?.witness ?? t.metroWitness, t.metroWitnessReason);
    } else
      add('san', 'other', 1, `${t.san}, ${usable}`, cabled(mainId, t.sharedReason), { ...usableOpen, as: `${sharedCapacityTb || 'open'}` }); // prettier-ignore
  }
  if (config.storage.primary === 'shared-file')
    add('nas', 'other', 1, `${t.nas}${hasTwoControllers(config) ? `, ${t.twoControllers}` : ''}, ${usable}`, cabled(mainId, t.sharedReason), { ...usableOpen, as: `${sharedCapacityTb || 'open'}` }); // prettier-ignore
  if (unknownLocal)
    add(
      'local',
      'disks',
      storageNodes(config).length,
      config.storage.local.type === 'dir' ? t.localDir : t.localLvm,
      t.localReason(MESSAGES[locale].storage.step.extra.contents.images),
      inServers(1, storageNodes(config)),
    );
  // Extra storages (v1.13 item 4): another array or NAS, or disks for local storage.
  for (const p of planStorages(config).filter((x) => !x.main)) {
    const holds = p.content.map((c) => MESSAGES[locale].storage.step.extra.contents[c]).join(', ');
    const { sizeTb, disks, place } = storageDetails(config, p);
    const sized = (item: string) => `${item}, ${sizeTb ? t.usable(num(sizeTb)) : t.sizeOpen}${noted(p)}`; // prettier-ignore
    // One that is there already needs no size to be bought; in a new one nobody knows what to offer.
    const noSize: Pick<BomLine, 'open'> = sizeTb ? {} : { open: { step: 'storage', field: 'storage.extra' } }; // prettier-ignore
    if (p.kind === 'shared-block')
      add(`san-${p.id}`, 'other', 1, sized(t.san), cabled(p.id, t.forStorage(p.id, holds)), { ...noSize, as: `${sizeTb || 'open'}` }); // prettier-ignore
    else if (p.kind === 'shared-file')
      add(`nas-${p.id}`, 'other', 1, sized(t.nas), cabled(p.id, t.forStorage(p.id, holds)), { ...noSize, as: `${sizeTb || 'open'}` }); // prettier-ignore
    else if (isLocal(p) && place === 'own' && !disks)
      add(
        `local-${p.id}`,
        'disks',
        storageNodes(config, p).length,
        p.kind === 'local-zfs' ? t.localZfs : p.kind === 'local-dir' ? t.localDir : t.localLvm,
        t.forStorage(p.id, t.localReason(holds)),
        inServers(1, storageNodes(config, p)),
      );
  }

  // ---- Proxmox subscriptions, with their list price
  const lic = licensing(config);
  const priced = (reason: string, eur: number, n: number) =>
    prices ? `${reason}; ${t.listPrice(formatEuro(Math.round(eur / n), locale), n > 1 ? formatEuro(eur, locale) : '')}` : reason; // prettier-ignore
  if (lic.pve.choice !== 'none')
    add(
      'pve-subscription',
      'licences',
      lic.sockets,
      t.subscription('Proxmox VE', TIER_NAME[lic.pve.choice]),
      priced(t.perSocket(lic.servers, lic.socketsPerServer), lic.pve.perYear, lic.sockets),
      { as: lic.pve.choice },
    );
  if (lic.pbs && lic.pbs.choice !== 'none')
    add(
      'pbs-subscription',
      'licences',
      1,
      t.subscription('Proxmox Backup Server', TIER_NAME[lic.pbs.choice]),
      priced(t.perBackupServer, lic.pbs.perYear, 1),
      { as: lic.pbs.choice },
    );

  // ---- Windows Server: core licences and client access licences
  const win = windowsLicensing(config);
  if (win) {
    const w = config.windows;
    const edition = w.edition === 'datacenter' ? 'Datacenter' : 'Standard';
    if (win.total === null)
      add('windows-cores', 'licences', 1, t.windowsOpen(edition), t.windowsOpenReason, { open: { step: 'cluster', field: 'cluster.compute.coresPerSocket' } }); // prettier-ignore
    else
      add(
        'windows-cores',
        'licences',
        win.total,
        t.windowsCores(edition),
        win.byVm
          ? t.windowsByVm(w.vms, Math.max(8, w.vcpusPerVm))
          : t.windowsByCore(win.servers, win.cores!, win.sets),
      );
    if (w.vms > 0 && w.cals === 0)
      add('windows-cals', 'licences', 1, t.calOpen, t.calOpenReason, { open: { step: 'cluster', field: 'windows.cals' } }); // prettier-ignore
    if (w.cals) add('windows-cals', 'licences', w.cals, t.cal(w.calType, false), t.calReason);
    if (w.rdsCals) add('windows-rds', 'licences', w.rdsCals, t.cal(w.calType, true), t.rdsReason);
  }

  // One price for a server with everything in it is for exactly that: with more RAM it is another one.
  const paidAs = (l: BomLine): string | undefined => {
    const at = l.perServer ? l.perServer.findIndex((c) => c > 0) : 0;
    const holds = lines.filter((x) => x.perServer && !isMachine(x.id) && x.perServer[at]! > 0).map((x) => `${x.perServer![at]}x${partKey(x)}`); // prettier-ignore
    const all = Object.keys(config.order?.prices ?? {});
    const key = `${l.id}#${shortHash(holds.join('|'))}`;
    return all.includes(l.id) && !all.some((k) => k.startsWith(`${l.id}#`)) ? l.id : key;
  };
  for (const l of lines) if (isMachine(l.id)) l.paid = paidAs(l)!;

  for (const o of config.order?.own ?? []) {
    const { item, reason } = ownPartText(o, locale);
    add(o.id, 'own', o.count, item || MESSAGES[locale].output.order.newItem, reason);
  }

  return lines;
}

/** A line of the user's own; a suggestion nobody has changed is in the language of now. */
export function ownPartText(
  { item, reason }: Pick<OwnPart, 'item' | 'reason'>,
  locale: Locale,
): { item: string; reason: string } {
  for (const { output } of Object.values(MESSAGES)) {
    const at = output.order.suggestions.findIndex((s) => s.item === item && s.reason === reason);
    if (at >= 0) return MESSAGES[locale].output.order.suggestions[at]!;
  }
  return { item, reason };
}

/** What Proxmox asks of its backup server: 4 GB, and 1 GB more for each TB of the datastore. */
const pbsRamGb = (tb: number): number =>
  [8, 16, 32, 64, 128, 256].find((gb) => gb >= 4 + tb) ?? Math.ceil(4 + tb);

/** What is to be ordered as CSV: group, count, count per server, item, model, reason. */
export function bomCsv(
  lines: readonly BomLine[],
  locale: Locale = 'en',
  /** What stands above the table: whom it is for, and what is open (orderDocument.ts). */
  head: readonly string[][] = [],
  /** What somebody entered on the order list: which ones have to be exactly these. */
  order: ProjectConfig['order'] = undefined,
): string {
  const t = MESSAGES[locale].engine.bom;
  const above = head.length > 0 ? `${head.map((r) => csvFile(r, [])).join('')}\r\n` : '';
  // Without prices of one's own there is nothing to say of the tax; the empty columns are the dealer's.
  const columns: string[] = [...t.csvHeader];
  if (order) columns.splice(5, 0, t.document.exactHead);
  return `${above}${csvFile(
    columns,
    toOrder(lines).map((l) => [
      ...[
        // “Own lines” says nothing to a dealer.
        l.group === 'own' ? t.document.own : t.groups[l.group],
        l.count,
        l.each ?? l.perServer?.join(', ') ?? '',
        l.item,
        l.model ?? '',
        ...(order ? [order.exact?.[l.key ?? l.id] ? t.document.exactly : ''] : []),
        l.reason,
        // To fill in, as the page says.
        ...['', ''],
      ],
    ]),
  )}`;
}

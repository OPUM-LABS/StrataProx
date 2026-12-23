import { readNotifications, type NotificationsRead } from './notifications.ts';
import type { Guest, GuestDisk } from '../model/guests.ts';
import type { CephMedia } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { containsIp, ipToInt, networkCidr } from '../lib/ipv4.ts';
import {
  child,
  options,
  parseCorosync,
  parseSections,
  splitFiles,
  type Section,
  mountedFolders,
  type MountedFolder,
} from './pveConfig.ts';
import { haGuests } from './guestChecks.ts';
import { arr, factsOf, flag, natural, num, obj, str, type Json } from './collector.ts';

/**
 * How a running cluster is set up, read from the collector's raw data (PLAN.md v1.29): the
 * configuration files of Proxmox VE, Corosync and Ceph, and the interfaces as they are. It only
 * reads; what it means for a plan is decided in clusterImport.ts. Files of older collectors
 * lack some parts, so each one can be missing.
 */

export interface Iface {
  name: string;
  kind: 'nic' | 'bond' | 'bridge' | 'vlan' | 'other';
  master: string;
  /** The interface a VLAN interface sits on. */
  parent: string;
  vlan: number | null;
  bondMode: string;
  vlanAware: boolean;
  mtu: number;
  up: boolean;
  addrs: string[];
  /** The comment somebody gave it in the web interface. */
  note: string;
}

/** Where traffic of an interface leaves the server: a NIC or bond, and the VLAN on the wire. */
export interface Carrier {
  link: Iface;
  vlan: number | null;
}

export interface ZPool {
  name: string;
  layout: 'mirror' | 'raidz1' | 'raidz2' | 'other';
  disks: number;
  /** Size of one disk in bytes, worked out from the pool. */
  diskBytes: number;
}

export interface ServerSetup {
  facts: ServerFacts;
  ifaces: Map<string, Iface>;
  openVSwitch: boolean;
  pools: ZPool[];
  timezone: string;
  /** Certificate of the web interface; null = not read, as are the next two. */
  certificate: 'self-signed' | 'acme' | 'custom' | null;
  /** Servers that get a copy of the logs. */
  logServers: string[] | null;
  encryptedOsds: boolean | null;
  /** Bytes a storage holds, by its ID. */
  sizes: Map<string, number>;
  /** Names of /etc/hosts. */
  hosts: Map<string, string>;
  /** The switch at each port, over LLDP; '' = it has no name. */
  neighbours: Map<string, string>;
  /** The management controller; null = not read. */
  bmc: Bmc | null;
}

export interface GuestSetup {
  /** The first one is the boot disk; `sizeGb` 0 = not told. */
  disks: GuestDisk[];
  ostype: string;
  /** Folders of the server in a container. */
  binds: MountedFolder[];
  onboot: boolean;
  pci: boolean;
  nets: { bridge: string; tag: number | null; address: string; gateway: string }[];
}

export interface OsdSetup {
  host: string;
  /** In decimal TB; 0 = not told. */
  sizeTb: number;
  media: CephMedia;
}

export interface ClusterSetup {
  /** '' = a server without a cluster. */
  name: string;
  /** Every server of the cluster, also those the file could not read. */
  nodes: { name: string; ip: string }[];
  servers: ServerSetup[];
  /** Corosync's addresses of each server, link by link. */
  rings: { node: string; addresses: string[] }[];
  qdevice: string | null;
  storages: Section[];
  zones: Section[];
  vnets: Section[];
  subnets: Section[];
  controllers: Section[];
  ceph: {
    publicNet: string;
    clusterNet: string;
    osds: OsdSetup[];
    pools: { name: string; size: number; storedTb: number }[];
  } | null;
  /** The network set for migrations; '' = none, so the management network. */
  migration: string;
  ha: Set<number>;
  /** null = this file does not hold the backup jobs. */
  jobs: Section[] | null;
  /** Users with every right, as `name@realm`; null = not read. */
  admins: string[] | null;
  /** Addresses in the firewall's IP set `management`. */
  adminSources: string[] | null;
  /** Servers that get the cluster's figures. */
  metrics: Section[] | null;
  /** Who is told about failures; null = not read. */
  notifications: NotificationsRead | null;
  /** By guest ID; null = this file does not hold the guests' configuration. */
  guests: Map<number, GuestSetup> | null;
  subscription: string;
  multipathPaths: number;
}

const cidrOrEmpty = (v: string) => {
  const c = v.split(/[,\s]/)[0] ?? '';
  return /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(c) ? networkCidr(c) : '';
};

/** Comments in /etc/network/interfaces, as Proxmox VE keeps them: after the lines of an interface. */
function ifaceNotes(text: string): Map<string, string> {
  const out = new Map<string, string>();
  let name = '';
  for (const line of text.split('\n').map((l) => l.trim())) {
    if (line === '' || /^(auto|allow-|source|mapping)/.test(line)) name = '';
    else if (line.startsWith('iface ')) name = line.split(/\s+/)[1] ?? '';
    else if (name && line.startsWith('#') && !out.has(name))
      out.set(name, line.slice(1).trim().slice(0, 64));
  }
  return out;
}

function readIfaces(root: Record<string, Json>, facts: ServerFacts): Map<string, Iface> {
  const known = new Map(facts.live.ifaces.map((i) => [i.name, i]));
  const out = new Map<string, Iface>();
  const notes = ifaceNotes(`${str(obj(root.network).interfaces)}\n`);
  for (const l of arr(obj(root.network).links).map(obj)) {
    const base = known.get(str(l.ifname));
    if (!base) continue;
    const data = obj(obj(l.linkinfo).info_data);
    out.set(base.name, {
      ...base,
      parent: str(l.link),
      vlan: base.kind === 'vlan' ? num(data.id) : null,
      bondMode: base.kind === 'bond' ? str(data.mode) : '',
      vlanAware: flag(data.vlan_filtering),
      note: notes.get(base.name) ?? '',
    });
  }
  return out;
}

/** The NIC or bond below an interface; null when there is none, e.g. an internal bridge. */
export function carrierOf(ifaces: Map<string, Iface>, name: string): Carrier | null {
  let vlan: number | null = null;
  let at = ifaces.get(name);
  for (let depth = 0; at && depth < 8; depth++) {
    if (at.kind === 'vlan') {
      vlan ??= at.vlan;
      at = ifaces.get(at.parent);
    } else if (at.kind === 'bridge') {
      const bridge = at.name;
      at = [...ifaces.values()].find(
        (i) => i.master === bridge && ['nic', 'bond', 'vlan'].includes(i.kind),
      );
    } else if (at.kind === 'nic' && ifaces.get(at.master)?.kind === 'bond') {
      at = ifaces.get(at.master);
    } else return at.kind === 'nic' || at.kind === 'bond' ? { link: at, vlan } : null;
  }
  return null;
}

/** The interface with an address in this network, and that address. */
export function ifaceIn(
  server: ServerSetup,
  subnet: string,
): { iface: Iface; address: string } | null {
  for (const iface of server.ifaces.values())
    for (const a of iface.addrs) {
      const [ip, prefix] = a.split('/');
      if (ip && Number(prefix) < 32 && containsIp(subnet, ip)) return { iface, address: a };
    }
  return null;
}

function readPools(root: Record<string, Json>): ZPool[] {
  const storage = obj(root.storage);
  const sizes = new Map(
    str(storage.zpoolList)
      .split('\n')
      .map((l) => l.split(/\s+/))
      .map(([name = '', size]) => [name, Number(size) || 0]),
  );
  return str(storage.zpoolStatus)
    .split(/^\s*pool:\s*/m)
    .slice(1)
    .map((block) => {
      const name = /^\S+/.exec(block)?.[0] ?? '';
      // Spares, log and cache devices come after the data disks and hold no data.
      const config = (block.split(/^config:/m)[1] ?? '').split(
        /^\s*(?:logs|cache|spares|special|dedup|errors:)/m,
      )[0]!;
      const names = config
        .split('\n')
        .map((l) => l.trim().split(/\s+/)[0] ?? '')
        .filter((n) => n && n !== 'NAME' && n !== name);
      const groups = names.filter((n) => /^(mirror|raidz[123]?)-\d+$/.test(n));
      const disks = names.length - groups.length;
      const kinds = new Set(groups.map((g) => g.replace(/-\d+$/, '').replace(/^raidz$/, 'raidz1')));
      const kind = kinds.size === 1 ? [...kinds][0]! : 'other';
      const layout = kind === 'mirror' || kind === 'raidz1' || kind === 'raidz2' ? kind : 'other';
      const size = sizes.get(name) ?? 0;
      // A mirror reports what it holds, RAID-Z the raw size of all disks.
      const share = layout === 'mirror' ? groups.length : disks;
      return { name, layout, disks, diskBytes: share > 0 ? size / share : 0 };
    });
}

/** Different switches seen by LLDP; 0 = not told. */
/** The switch at each port of this server, as LLDP names it; '' = one that has no name. */
function readNeighbours(lldp: Json): Map<string, string> {
  const out = new Map<string, string>();
  const list = obj(obj(lldp).lldp).interface;
  for (const entry of Array.isArray(list) ? list : [list])
    for (const [nic, port] of Object.entries(obj(entry)))
      for (const [name, chassis] of Object.entries(obj(obj(port).chassis))) {
        // Without a name there is the chassis itself: `{ id: { type, value }, … }`.
        const unnamed = name === 'id' && obj(chassis).value !== undefined;
        // One capability is an object, several are a list.
        const can = [obj(unnamed ? obj(port).chassis : chassis).capability].flat().filter(Boolean).map(obj); // prettier-ignore
        // A phone or another server is no switch.
        if (can.length > 0 && !can.some((c) => str(c.type) === 'Bridge' && c.enabled === true))
          continue;
        if (!out.has(nic)) out.set(nic, unnamed ? '' : name);
        if (unnamed) break;
      }
  return out;
}

const isIp = (v: string) => /^\d{1,3}(\.\d{1,3}){3}$/.test(v);

export interface Bmc {
  /** There is a controller, as far as the kernel sees one. */
  controller: boolean;
  tool: boolean;
  /** With prefix; '' = it says none. */
  address: string;
  vlan: number | null;
}

function readBmc(v: Json): Bmc | null {
  if (!v || typeof v !== 'object') return null;
  const b = obj(v);
  const value = (key: string) =>
    new RegExp(`^${key}\\s*:\\s*(\\S+)`, 'm').exec(str(b.lan))?.[1] ?? '';
  const ip = value('IP Address');
  const mask = value('Subnet Mask');
  const bits = isIp(mask) ? ipToInt(mask).toString(2).padStart(32, '0') : '';
  const known = isIp(ip) && ip !== '0.0.0.0' && /^1+0*$/.test(bits);
  return {
    controller: b.controller === true,
    tool: b.tool === true,
    address: known ? `${ip}/${bits.replace(/0/g, '').length}` : '',
    vlan: Number(value('802\\.1q VLAN ID')) || null,
  };
}

const CERTIFICATES = ['self-signed', 'acme', 'custom'] as const;
/** Lines of a text; null when it was not read. */
const listOf = (v: Json): string[] | null =>
  typeof v === 'string' ? v.split('\n').filter(Boolean) : null;

/** Whether the OSDs of this server are encrypted; null without any, or when only some are. */
function encryptedOsds(devices: Json): boolean | null {
  const found: boolean[] = [];
  const walk = (list: Json, locked: boolean) => {
    for (const d of arr(list).map(obj)) {
      const osd = str(d.name).startsWith('ceph--') || str(d.fstype) === 'ceph_bluestore';
      if (osd && !locked) found.push(str(d.fstype) === 'crypto_LUKS');
      walk(d.children, locked || osd);
    }
  };
  walk(devices, false);
  return found.length > 0 && found.every((x) => x === found[0]) ? found[0]! : null;
}

function readServer(root: Record<string, Json>): ServerSetup {
  const facts = factsOf(root);
  const network = obj(root.network);
  const hosts = new Map<string, string>();
  for (const line of str(network.hosts).split('\n')) {
    const [ip, ...names] = line.replace(/#.*/, '').trim().split(/\s+/);
    if (ip && /^\d+\.\d+\.\d+\.\d+$/.test(ip)) for (const n of names) hosts.set(n, ip);
  }
  return {
    facts,
    ifaces: readIfaces(root, facts),
    openVSwitch: /^\s*ovs_type\s/m.test(`${str(network.interfaces)}\n${str(network.interfacesD)}`),
    pools: readPools(root),
    timezone: str(obj(root.system).timezone),
    hosts,
    neighbours: readNeighbours(network.lldp),
    bmc: readBmc(obj(root.operations).bmc),
    certificate: CERTIFICATES.find((c) => c === obj(root.operations).certificate) ?? null,
    logServers: listOf(obj(root.operations).logServers),
    encryptedOsds: encryptedOsds(obj(obj(root.storage).disks).blockdevices),
    sizes: new Map(
      arr(obj(root.checks).storageStatus)
        .map(obj)
        .flatMap((s) => (Number(s.total) > 0 ? [[str(s.storage), Number(s.total)] as const] : [])),
    ),
  };
}

function readGuest(body: string): GuestSetup {
  const lines = new Map<string, string>();
  for (const l of body.split('\n')) {
    const m = /^(\w+):\s*(.*)$/.exec(l);
    if (m) lines.set(m[1]!, m[2]!);
  }
  // The disk a VM starts from comes first, whatever its name.
  const boot = /order=([^,\s]+)/.exec(lines.get('boot') ?? '')?.[1]?.split(';') ?? [];
  const rank = (k: string) =>
    k === 'rootfs' ? -1 : boot.includes(k) ? boot.indexOf(k) : boot.length;
  const disks = [...lines]
    .filter(([k]) => k === 'rootfs' || /^(scsi|virtio|sata|ide|mp)\d+$/.test(k))
    // Not a CD, nor a folder or device of the server.
    .filter(([, v]) => !/media=cdrom|:iso\//.test(v) && !v.startsWith('/'))
    .sort(([a], [b]) => rank(a) - rank(b) || natural(a, b));
  const nets = [...lines]
    .filter(([k]) => /^net\d+$/.test(k))
    .sort(([a], [b]) => natural(a, b))
    .map(([k, v]) => {
      const o = options(v);
      const ip = options(lines.get(`ipconfig${k.slice(3)}`) ?? '');
      return {
        bridge: o.bridge ?? '',
        tag: num(o.tag),
        address: o.ip ?? ip.ip ?? '',
        gateway: o.gw ?? ip.gw ?? '',
      };
    });
  const sizeOf = (v: string) => {
    const size = /(?:^|,)size=(\d+(?:\.\d+)?)([KMGT])/.exec(v);
    return size ? Number(size[1]) * { K: 2 ** -20, M: 2 ** -10, G: 1, T: 1024 }[size[2] as 'G'] : 0;
  };
  return {
    disks: disks.map(([k, v]) => {
      const o = options(v);
      return {
        storage: /^([A-Za-z][\w.-]*):/.exec(v)?.[1] ?? '',
        sizeGb: sizeOf(v),
        path: k.startsWith('mp') ? (o.mp ?? '') : '',
        // Off by default for the mount points of a container, on for disks.
        backup: k.startsWith('mp') ? o.backup === '1' : o.backup !== '0',
      };
    }),
    ostype: lines.get('ostype') ?? '',
    binds: mountedFolders(body),
    onboot: lines.get('onboot') === '1',
    pci: [...lines.keys()].some((k) => k.startsWith('hostpci')),
    nets,
  };
}

function readCeph(root: Record<string, Json>): ClusterSetup['ceph'] {
  const storage = obj(root.storage);
  const conf = str(storage.cephConf);
  const net = (which: string) =>
    cidrOrEmpty(new RegExp(`^\\s*${which}[ _]network\\s*=\\s*(.*)$`, 'm').exec(conf)?.[1] ?? '');
  const nodes = arr(obj(storage.cephOsdTree).nodes).map(obj);
  const osds = new Map(nodes.filter((n) => str(n.type) === 'osd').map((n) => [num(n.id), n]));
  const stored = new Map(
    arr(obj(storage.cephDf).pools)
      .map(obj)
      .map((p) => [str(p.name), (num(obj(p.stats).stored) ?? 0) / 1e12]),
  );
  return {
    publicNet: net('public'),
    clusterNet: net('cluster'),
    osds: nodes
      .filter((n) => str(n.type) === 'host')
      .flatMap((h) =>
        arr(h.children).flatMap((id) => {
          const osd = osds.get(num(id));
          if (!osd) return [];
          const media = str(osd.device_class);
          return [
            {
              // Ceph can name a host apart by device class: pve1~nvme.
              host: str(h.name).split('~')[0]!,
              // The CRUSH weight is the disk's size in TiB.
              sizeTb: ((num(osd.crush_weight) ?? 0) * 2 ** 40) / 1e12,
              media: media === 'nvme' || media === 'hdd' ? media : ('ssd' as const),
            },
          ];
        }),
      ),
    pools: arr(storage.cephPools)
      .map(obj)
      .map((p) => ({
        name: str(p.pool_name),
        size: num(p.size) ?? 0,
        storedTb: stored.get(str(p.pool_name)) ?? 0,
      })),
  };
}

/** Puts the raw data of one cluster's servers together; the first one that answers counts. */
export function readSetup(roots: Record<string, Json>[]): ClusterSetup {
  const servers = roots.map(readServer);
  const first = (pick: (r: Record<string, Json>) => Json): string =>
    roots.map((r) => str(pick(r))).find((v) => v !== '') ?? '';
  const cluster = (key: string) => first((r) => obj(r.cluster)[key]);

  const list = (key: string) =>
    roots.map((r) => listOf(obj(r.cluster)[key])).find((v) => v !== null) ?? null;

  const status = roots.map((r) => arr(obj(r.cluster).status).map(obj)).find((s) => s.length > 0);
  const listed = (status ?? [])
    .filter((i) => str(i.type) === 'node')
    .map((i) => ({ name: str(i.name), ip: str(i.ip) }));
  const nodes = listed.length > 0 ? listed : servers.map((s) => ({ name: s.facts.host, ip: '' }));

  const corosync = parseCorosync(cluster('corosync'));
  const device = child(child(corosync, 'quorum'), 'device');
  const sdn = splitFiles(first((r) => obj(r.network).sdn));
  const sdnFile = (name: string) =>
    parseSections(sdn.find((f) => f.path.endsWith(`/${name}.cfg`))?.body ?? '');
  const hasJobs = roots.some((r) => obj(r.cluster).jobs !== undefined);
  const hasGuests = roots.some((r) => r.guestConfigs !== undefined);
  const haText = `${cluster('haResources')}\n${cluster('ha')}`;
  const paths = first((r) => obj(r.storage).multipath).split(/^(?=\S.*\bdm-\d+)/m);
  const cephRoot =
    roots.find((r) => obj(r.storage).cephOsdTree) ?? roots.find((r) => obj(r.storage).cephConf);

  return {
    name: servers.map((s) => s.facts.cluster?.name).find(Boolean) ?? '',
    nodes,
    servers,
    rings: (child(corosync, 'nodelist')?.blocks ?? []).map((n) => ({
      node: n.props.name ?? '',
      addresses: Object.entries(n.props)
        .filter(([k]) => /^ring\d_addr$/.test(k))
        .sort(([a], [b]) => natural(a, b))
        .map(([, v]) => v),
    })),
    qdevice: device ? (child(device, 'net')?.props.host ?? '') : null,
    storages: parseSections(first((r) => obj(r.storage).storageCfg)).filter(
      (s) => s.props.disable === undefined,
    ),
    zones: sdnFile('zones'),
    vnets: sdnFile('vnets'),
    subnets: sdnFile('subnets'),
    controllers: sdnFile('controllers'),
    ceph: cephRoot ? readCeph(cephRoot) : null,
    migration: cidrOrEmpty(/\bnetwork=([^,\s]+)/.exec(cluster('datacenter'))?.[1] ?? ''),
    ha: haGuests(haText),
    jobs: hasJobs
      ? parseSections(cluster('jobs')).filter((j) => j.type === 'vzdump' && j.props.enabled !== '0')
      : null,
    notifications: roots.some((r) => typeof obj(r.cluster).notifications === 'string')
      ? readNotifications(cluster('notifications'))
      : null,
    admins: list('admins'),
    adminSources: list('adminSources'),
    metrics:
      list('metrics') && parseSections(cluster('metrics')).filter((s) => s.props.disable !== '1'),
    guests: hasGuests
      ? new Map(
          splitFiles(first((r) => r.guestConfigs)).flatMap(({ path, body }) => {
            const id = /\/(\d+)\.conf$/.exec(path)?.[1];
            return id ? [[Number(id), readGuest(body)] as const] : [];
          }),
        )
      : null,
    subscription: first((r) => obj(r.operations).subscription),
    multipathPaths: (paths.find((p) => /\bdm-\d+/.test(p))?.match(/\b\d+:\d+:\d+:\d+\s+sd/g) ?? [])
      .length,
  };
}

/** A guest's address as the project keeps it: `''` for DHCP or anything else. */
export const guestAddress = (address: string): Guest['address'] =>
  /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(address) ? address : '';

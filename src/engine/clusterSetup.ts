import type { Guest } from '../model/guests.ts';
import type { CephMedia } from '../model/schema.ts';
import type { ServerFacts } from '../model/serverFacts.ts';
import { containsIp, networkCidr } from '../lib/ipv4.ts';
import { arr, factsOf, flag, natural, num, obj, str, type Json } from './collector.ts';

/**
 * How a running cluster is set up, read from the collector's raw data (PLAN.md v1.29): the
 * configuration files of Proxmox VE, Corosync and Ceph, and the interfaces as they are. It only
 * reads; what it means for a plan is decided in clusterImport.ts. Files of older collectors
 * lack some parts, so each one can be missing.
 */

/** A section of a Proxmox VE configuration file: `type: id` and its indented options. */
export interface Section {
  type: string;
  id: string;
  props: Record<string, string>;
}

export function parseSections(text: string): Section[] {
  const out: Section[] = [];
  for (const line of text.split('\n')) {
    const head = /^([A-Za-z][\w-]*):\s*(\S+)\s*$/.exec(line);
    const prop = /^\s+([\w-]+)(?:\s+(.*?))?\s*$/.exec(line);
    if (head) out.push({ type: head[1]!, id: head[2]!, props: {} });
    else if (prop && out.length > 0) out.at(-1)!.props[prop[1]!] = prop[2] ?? '1';
  }
  return out;
}

interface Block {
  name: string;
  props: Record<string, string>;
  blocks: Block[];
}

/** corosync.conf: `name { key: value … }`, nested. */
export function parseCorosync(text: string): Block {
  const root: Block = { name: '', props: {}, blocks: [] };
  const stack = [root];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const open = /^(\w+)\s*\{$/.exec(line);
    const prop = /^([\w.]+)\s*:\s*(.*)$/.exec(line);
    if (open) {
      const block = { name: open[1]!, props: {}, blocks: [] };
      stack.at(-1)!.blocks.push(block);
      stack.push(block);
    } else if (line === '}' && stack.length > 1) stack.pop();
    else if (prop && !line.startsWith('#')) stack.at(-1)!.props[prop[1]!] = prop[2]!.trim();
  }
  return root;
}
const child = (b: Block | undefined, name: string) => b?.blocks.find((x) => x.name === name);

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
  /** Names of /etc/hosts. */
  hosts: Map<string, string>;
  switches: number;
}

export interface GuestSetup {
  storage: string;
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
  /** By guest ID; null = this file does not hold the guests' configuration. */
  guests: Map<number, GuestSetup> | null;
  subscription: string;
  multipathPaths: number;
}

const cidrOrEmpty = (v: string) => {
  const c = v.split(/[,\s]/)[0] ?? '';
  return /^\d+\.\d+\.\d+\.\d+\/\d+$/.test(c) ? networkCidr(c) : '';
};

function readIfaces(root: Record<string, Json>, facts: ServerFacts): Map<string, Iface> {
  const known = new Map(facts.live.ifaces.map((i) => [i.name, i]));
  const out = new Map<string, Iface>();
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
function countSwitches(lldp: Json): number {
  const names = new Set<string>();
  const list = obj(obj(lldp).lldp).interface;
  for (const entry of Array.isArray(list) ? list : [list])
    for (const port of Object.values(obj(entry)))
      for (const name of Object.keys(obj(obj(port).chassis))) names.add(name);
  return names.size;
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
    switches: countSwitches(network.lldp),
  };
}

/** `files()` of the collector: each file after a `# path` line. */
function splitFiles(text: string): { path: string; body: string }[] {
  return text
    .split(/^# (?=\/etc\/pve\/)/m)
    .slice(1)
    .map((part) => {
      const end = part.indexOf('\n');
      return { path: part.slice(0, end), body: part.slice(end + 1) };
    });
}

const options = (v: string): Record<string, string> =>
  Object.fromEntries(
    v.split(',').flatMap((p) => {
      const i = p.indexOf('=');
      return i > 0 ? [[p.slice(0, i).trim(), p.slice(i + 1).trim()]] : [];
    }),
  );

function readGuest(body: string): GuestSetup {
  const lines = new Map<string, string>();
  for (const l of body.split('\n')) {
    const m = /^(\w+):\s*(.*)$/.exec(l);
    if (m) lines.set(m[1]!, m[2]!);
  }
  const disks = [...lines]
    .filter(([k]) => k === 'rootfs' || /^(scsi|virtio|sata|ide|mp)\d+$/.test(k))
    .filter(([, v]) => !/media=cdrom|:iso\//.test(v))
    .sort(([a], [b]) => (a === 'rootfs' ? -1 : b === 'rootfs' ? 1 : 0));
  const storage = disks.map(([, v]) => /^([A-Za-z][\w.-]*):/.exec(v)?.[1]).find(Boolean) ?? '';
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
  return {
    storage,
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
    ha: new Set([...haText.matchAll(/\b(?:vm|ct):\s*(\d+)/g)].map((m) => Number(m[1]))),
    jobs: hasJobs
      ? parseSections(cluster('jobs')).filter((j) => j.type === 'vzdump' && j.props.enabled !== '0')
      : null,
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

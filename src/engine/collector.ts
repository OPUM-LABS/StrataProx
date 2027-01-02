// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { InsideSchema } from '../model/serverFacts.ts';
import { AccessFactsSchema, MAX_GUEST_RULES, MAX_RULES } from '../model/accessFacts.ts';
import { BACKUP_JOBS, type BackupServerFacts } from '../model/backupFacts.ts';
import { arr, num, obj, str, type Json } from './json.ts';
import { readDiskUse } from './diskUse.ts';
import { osdSpeeds } from './lookNow.ts';
import { parseSections } from './pveConfig.ts';
import { readChecks, readBackupJobs, readSetupFacts, type GuestChecks } from './guestChecks.ts';
import type {
  LiveGuest,
  ServerDisk,
  ServerFacts,
  ServerIface,
  ServerLive,
  ServerNic,
} from '../model/serverFacts.ts';
import { plausible, readWear, sinceBoot } from './measuredWear.ts';
import { ISO_VOLUME, TEMPLATE_VOLUME } from '../model/guests.ts';
import { readRaid } from './raidControllers.ts';
import { readDevices, readMappings, readTemplates, readVolumes } from './deviceFacts.ts';
import { readServices, readUps } from './serverHealth.ts';
import { readWriters, type VmWrites } from './ssdWriters.ts';
import { COLLECTOR_VERSION } from './collectorScript.ts';

/**
 * Reads the collector script's JSON (see collectorScript.ts) into `ServerFacts`. Every
 * section may be null (command missing or failed), so each value is read defensively.
 */

export type CollectorError =
  | 'empty'
  | 'notJson'
  | 'project'
  | 'notCollector'
  | 'version'
  | 'noNics'
  | 'unreachable'
  /** No server of the cluster: `backup` of the item has what it says. */
  | 'backupServer';
export type CollectorParse =
  | { ok: true; value: ServerFacts }
  | { ok: false; error: CollectorError; /** What ssh said, for 'unreachable'. */ detail?: string };

/** One server of a loaded file: a single read gives one, a bundle (--hosts, --cluster) several. */
export interface CollectedItem {
  /** Host name as the bundle names it; '' for a single read. */
  host: string;
  parse: CollectorParse;
  /** What a Proxmox Backup Server says about itself, also one that is a server of the cluster. */
  backup?: BackupServerFacts;
}

export { arr, num, obj, str, type Json } from './json.ts';
/** lsblk prints booleans as true/false (new) or "0"/"1" (old). */
export const flag = (v: Json): boolean => v === true || v === 1 || v === '1';

/** Natural order: eno2 before eno10. */
export const natural = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

function readJson(text: string): { ok: true; root: Record<string, Json> } | CollectorParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: false, error: 'empty' };
  // Allow a pasted shell prompt or other text around the JSON.
  const start = trimmed.indexOf('{');
  const end = trimmed.lastIndexOf('}');
  if (start < 0 || end < start) return { ok: false, error: 'notJson' };
  try {
    return { ok: true, root: obj(JSON.parse(trimmed.slice(start, end + 1))) };
  } catch {
    return { ok: false, error: 'notJson' };
  }
}

/** What a file brought into the app is: a saved project, a collector's file, or neither. */
export function fileKind(text: string): 'project' | 'collector' | 'unknown' {
  const r = readJson(text);
  if (!('root' in r)) return 'unknown';
  if (r.root.app === 'strataprox') return 'project';
  const kind = r.root.strataprox;
  return kind === 'collector' || kind === 'collector-bundle' ? 'collector' : 'unknown';
}

/** A saved project that was cut off or damaged on the way. */
export const isBrokenProject = (text: string): boolean =>
  fileKind(text) === 'unknown' && /"app"\s*:\s*"strataprox"/.test(text);

/** Reads one server's collector output. */
export function parseCollected(text: string): CollectorParse {
  const r = readJson(text);
  return 'root' in r ? fromRoot(r.root) : r;
}

/** Reads a collector file: one server, or every server of a bundle (and those it could not read). */
export function readCollectorFile(text: string): CollectedItem[] {
  const r = readJson(text);
  if (!('root' in r)) return [{ host: '', parse: r }];
  const root = r.root;
  const about = (r: Record<string, Json>) => {
    const backup = readBackupServer(r);
    return backup ? { backup } : {};
  };
  if (root.strataprox !== 'collector-bundle')
    return [{ host: '', parse: fromRoot(root), ...about(root) }];
  if (root.version !== COLLECTOR_VERSION)
    return [{ host: '', parse: { ok: false, error: 'version' } }];
  const read = arr(root.servers).map((s) => {
    const parse = fromRoot(obj(s));
    return {
      host: parse.ok ? parse.value.host : str(obj(obj(s).system).hostname),
      parse,
      ...about(obj(s)),
    };
  });
  const failed = arr(root.errors).map((e) => ({
    host: str(obj(e).host),
    parse: { ok: false, error: 'unreachable', detail: str(obj(e).error) } as const,
  }));
  const items = [...read, ...failed];
  return items.length > 0 ? items : [{ host: '', parse: { ok: false, error: 'noNics' } }];
}

/** The raw data of every server in a file that could be read, for the cluster import. */
export function collectorRoots(text: string): Record<string, Json>[] {
  const r = readJson(text);
  if (!('root' in r)) return [];
  const all = r.root.strataprox === 'collector-bundle' ? arr(r.root.servers).map(obj) : [r.root];
  return all.filter((root) => fromRoot(root).ok);
}

/** One server's facts from its raw data, already checked by `collectorRoots`. */
export const factsOf = (root: Record<string, Json>): ServerFacts => toFacts(root);

function fromRoot(root: Record<string, Json>): CollectorParse {
  // An exported project (model/projectFile.ts): it has its own import.
  if (root.app === 'strataprox') return { ok: false, error: 'project' };
  if (root.strataprox !== 'collector') return { ok: false, error: 'notCollector' };
  if (root.version !== COLLECTOR_VERSION) return { ok: false, error: 'version' };
  const facts = toFacts(root);
  if (!facts.pveVersion && readBackupServer(root)) return { ok: false, error: 'backupServer' };
  if (facts.nics.length === 0) return { ok: false, error: 'noNics' };
  return { ok: true, value: facts };
}

function toFacts(root: Record<string, Json>): ServerFacts {
  const system = obj(root.system);
  const network = obj(root.network);
  const storage = obj(root.storage);
  const cluster = obj(root.cluster);
  const dmi = obj(system.dmi);
  const host = str(system.hostname);
  const fqdn = str(system.fqdn) || host;
  const disks = readDisks(
    storage.disks,
    storage.smart,
    storage.writers,
    num(system.uptime),
    vmWrites(root.guests, host),
  );
  const memKb = /^MemTotal:\s+(\d+)\s*kB/m.exec(str(system.meminfo))?.[1];
  const cpuFlags = str(system.cpuFlags);
  const operations = obj(root.operations);
  const services = readServices(operations.services, num(system.uptime));
  const ups = readUps(operations.ups);
  const devices = readDevices(system);
  const mappings = readMappings(cluster);
  const templates = readTemplates(root);
  const isos = readVolumes(storage.isos, ISO_VOLUME);
  const containerTemplates = readVolumes(storage.containerTemplates, TEMPLATE_VOLUME);
  const guestSystems = readSystems(root.guestSystems);
  const insides = readInsides(root.insides);
  const swap = readSwap(system.swap, str(system.meminfo));
  const memoryPeaks = readPeaks(system.memoryPeaks);
  const ceph = readCephCluster(storage);
  const cephMajor = Number(/^ceph version (\d+)\./.exec(str(storage.cephVersion))?.[1] ?? 0);
  const ha = readHaProblems(str(cluster.ha));
  const backups = readBackups(operations.backups);
  const stored = readStored(operations.stored);
  const guestUsage = readUsage(root.guestUsage);
  const access = readAccess(obj(root.cluster).access);
  const firewallRules = readRules(obj(root.cluster).firewallRules);
  const updates = readUpdates(operations.updates, str(system.kernel).trim());
  const firewall = readFirewall(operations.firewall);
  const zfs = readZfs(str(storage.zpoolStatus));
  const power = readPower(operations.power, str(root.collectedAt));
  const diskUse = readDiskUse(root, disks);
  const raid = readRaid(storage.disks, devices);
  const asked = obj(root.operations).timeServers;
  const backupJobs = readBackupJobs(root);
  return {
    collectedAt: str(root.collectedAt),
    host,
    fqdn,
    hardware: {
      vendor: str(dmi.sys_vendor),
      product: str(dmi.product_name),
      serial: str(dmi.product_serial) || str(dmi.chassis_serial),
      board: [str(dmi.board_vendor), str(dmi.board_name)].filter(Boolean).join(' '),
      bios: [str(dmi.bios_version), str(dmi.bios_date)].filter(Boolean).join(' · '),
    },
    pveVersion: /pve-manager\/(\S+?)\//.exec(str(system.pveversion))?.[1] ?? '',
    cpu: readCpu(system.cpu),
    memGib: memKb ? Math.round((Number(memKb) / 1048576) * 10) / 10 : null,
    uefi: typeof system.uefi === 'boolean' ? system.uefi : null,
    virtualization: /\b(vmx|svm)\b/.test(cpuFlags),
    iommu: (num(system.iommuGroups) ?? 0) > 0,
    nics: readNics(network.nics),
    disks,
    management: readManagement(network.routes, network.addresses),
    dns: /^nameserver\s+(\S+)/m.exec(str(network.resolv))?.[1] ?? null,
    ...(typeof asked === 'string' ? { timeServers: readTimeServers(asked) } : {}),
    bootDisk: readBootDisk(str(storage.zpoolStatus), disks, storage.disks),
    cluster: readCluster(cluster.status),
    ceph: storage.cephStatus !== null && storage.cephStatus !== undefined,
    storages: arr(storage.pveStorage)
      .map((s) => ({ id: str(obj(s).storage), type: str(obj(s).type) }))
      .filter((s) => s.id),
    guests: readGuests(root.guests, readChecks(root)),
    repository: readRepository(str(obj(root.operations).sources)),
    live: readLive(root),
    setup: readSetupFacts(root),
    ...(backupJobs ? { backupJobs } : {}),
    // Missing in files from before v1.44.
    ...(services ? { services } : {}),
    ...(ups ? { ups } : {}),
    ...(devices ? { devices } : {}),
    ...(mappings ? { mappings } : {}),
    ...(templates ? { templates } : {}),
    ...(isos ? { isos } : {}),
    ...(containerTemplates ? { containerTemplates } : {}),
    ...(swap ? { swap } : {}),
    ...(memoryPeaks ? { memoryPeaks } : {}),
    ...(guestSystems ? { guestSystems } : {}),
    // Files from before do not tell a silent agent from one that was not asked.
    ...(guestSystems && root.silentAgents !== undefined
      ? { silentAgents: readSilent(root.guestSystems) }
      : {}),
    ...(insides ? { insides } : {}),
    ...(ceph ? { cephCluster: ceph } : {}),
    ...(cephMajor ? { cephMajor } : {}),
    ...(ha ? { haProblems: ha } : {}),
    ...(backups ? { backups } : {}),
    ...(stored && { stored }),
    ...(guestUsage && { guestUsage }),
    ...(updates && { updates }),
    ...(access && { access }),
    ...(firewallRules && { firewallRules }),
    ...(firewall ? { firewall } : {}),
    ...(zfs ? { zfs } : {}),
    ...(diskUse ? { diskUse } : {}),
    ...(typeof cluster.replication === 'string'
      ? { replication: readReplication(cluster.replication) }
      : {}),
    ...(power ? { power } : {}),
    ...(raid ? { raid } : {}),
  };
}

/** `ceph osd tree` and `ceph -s`: which disk is on which server, the monitors, the problems. */
function readCephCluster(storage: Record<string, Json>): ServerFacts['cephCluster'] {
  const tree = arr(obj(storage.cephOsdTree).nodes).map(obj);
  if (tree.length === 0) return undefined;
  const status = obj(storage.cephStatus);
  const df = obj(obj(storage.cephDf).stats);
  const total = num(df.total_bytes);
  const used = num(df.total_used_raw_bytes);
  const osds = new Map(tree.filter((n) => str(n.type) === 'osd').map((n) => [num(n.id), n]));
  const room = obj(storage.cephOsdDf);
  const fills = new Map([...arr(room.nodes), ...arr(room.stray)].map(obj).map((o) => [num(o.id), o])); // prettier-ignore
  const speeds = new Map(osdSpeeds(storage.cephOsdPerf, storage.cephOsdTree).map((o) => [o.id, o.ms])); // prettier-ignore
  const numbersOf = (id: number) => {
    const o = obj(fills.get(id));
    // In KiB; the used part in percent.
    const [kb, used, pgs] = [num(o.kb), num(o.utilization), num(o.pgs)];
    const kind = str(osds.get(id)?.device_class) || str(o.device_class);
    const ms = speeds.get(id);
    return {
      ...(kind && { kind: kind.slice(0, 32) }),
      ...(kb && kb > 0 ? { sizeBytes: kb * 1024 } : {}),
      ...(kb && used !== null && used >= 0 ? { used: used / 100 } : {}),
      ...(pgs !== null && pgs >= 0 ? { pgs: Math.round(pgs) } : {}),
      ...(ms !== undefined && ms >= 0 ? { ms } : {}),
    };
  };
  const inside = new Map(arr(obj(storage.cephDf).pools).map(obj).map((p) => [str(p.name), obj(p.stats)])); // prettier-ignore
  const map = obj(status.pgmap);
  const above = (v: Json | undefined) => Math.max(0, num(v) ?? 0);
  return {
    osds: tree
      .filter((n) => str(n.type) === 'host')
      .flatMap((h) =>
        arr(h.children).flatMap((id) => {
          const osd = osds.get(num(id));
          return osd
            ? [
                {
                  id: num(osd.id) ?? 0,
                  // Ceph can name a host apart by device class: pve1~nvme.
                  host: str(h.name).split('~')[0]!,
                  up: str(osd.status) === 'up',
                  in: (num(osd.reweight) ?? 1) > 0,
                  ...numbersOf(num(osd.id) ?? 0),
                },
              ]
            : [];
        }),
      )
      .sort((a, b) => a.id - b.id),
    mons: Array.isArray(status.quorum_names) ? status.quorum_names.map(str) : null,
    ...(Array.isArray(storage.cephPools)
      ? {
          // Ceph's own pools start with a dot.
          pools: storage.cephPools
            .map(obj)
            .map((p) => {
              const s = obj(inside.get(str(p.pool_name)));
              const [pgs, stored, used, free] = [num(p.pg_num), num(s.stored), num(s.percent_used), num(s.max_avail)]; // prettier-ignore
              return {
                name: str(p.pool_name),
                size: num(p.size) ?? 0,
                minSize: num(p.min_size) ?? 0,
                ...(pgs !== null && pgs >= 0 ? { pgs: Math.round(pgs) } : {}),
                ...(stored !== null && stored >= 0 ? { storedBytes: stored } : {}),
                ...(used !== null && used >= 0 ? { used } : {}),
                ...(free !== null && free >= 0 ? { freeBytes: free } : {}),
              };
            })
            .filter((p) => p.name && !p.name.startsWith('.') && p.size > 0)
            .slice(0, 64),
        }
      : {}),
    problems: Object.entries(obj(obj(status.health).checks))
      .map(([code, c]) => str(obj(obj(c).summary).message) || code)
      .slice(0, 64),
    ...(total && used !== null ? { usedRatio: used / total } : {}),
    // The rates are only there while something is read, written or repaired.
    ...(Array.isArray(map.pgs_by_state)
      ? {
          now: {
            pgs: map.pgs_by_state
              .map(obj)
              .map((s) => ({
                state: str(s.state_name).slice(0, 128),
                count: Math.round(above(s.count)),
              })) // prettier-ignore
              .filter((s) => s.state && s.count > 0)
              .slice(0, 100),
            degraded: above(map.degraded_ratio),
            misplaced: above(map.misplaced_ratio),
            readBytes: above(map.read_bytes_sec),
            writtenBytes: above(map.write_bytes_sec),
            reads: above(map.read_op_per_sec),
            writes: above(map.write_op_per_sec),
            repairedBytes: above(map.recovering_bytes_per_sec),
          },
        }
      : {}),
  };
}

/** `/etc/pve/replication.cfg`: jobs such as `local: 100-0` with their target. */
const readReplication = (text: string): NonNullable<ServerFacts['replication']> =>
  parseSections(text).flatMap((s) => {
    const guest = Number(/^(\d+)-/.exec(s.id)?.[1]);
    return guest && s.props.disable !== '1' ? [{ guest, target: s.props.target ?? '' }] : [];
  });

/** `ha-manager status`: lines such as `service vm:100 (pve1, error)`. */
function readHaProblems(text: string): string[] | undefined {
  if (!text) return undefined;
  return [...text.matchAll(/^service (\S+) \(([^,()]*), (error|fence|recovery)\)/gm)].map(
    (m) => `${m[1]} (${m[2]}, ${m[3]})`,
  );
}

/** `pve-firewall status` says `Status: enabled/running`; a server can switch its own part off. */
function readFirewall(v: Json): ServerFacts['firewall'] {
  const m = /^Status:\s*(enabled|disabled)\/(\w+)/m.exec(str(obj(v).status));
  if (!m) return undefined;
  const host = /^\s*enable:\s*(\d+)/m.exec(str(obj(v).host))?.[1];
  return { on: m[1] === 'enabled' && host !== '0', running: m[2] === 'running' };
}

/**
 * `ipmitool dcmi power reading` and the kernel's power meter. Some controllers answer 0 watts, or
 * say that they do not measure: that is no reading.
 */
function readPower(v: Json, at: string): ServerFacts['power'] {
  if (typeof v !== 'object' || v === null) return undefined;
  const p = obj(v);
  const dcmi = /reading state is:\s*deactivated/i.test(str(p.dcmi)) ? '' : str(p.dcmi);
  const watts = (n: number | null) => (n !== null && n > 0 && n <= 20_000 ? Math.round(n) : null);
  const of = (label: string) => {
    const m = new RegExp(`^\\s*${label}[^:]*:\\s*(\\d+)\\s*Watts`, 'im').exec(dcmi);
    return watts(m ? Number(m[1]) : null);
  };
  const micro = num(p.microwatts);
  const now = of('Instantaneous power reading') ?? watts(micro === null ? null : micro / 1e6);
  if (now === null)
    return { now, high: null, since: at, toolMissing: p.controller === true && p.tool === false };
  return { now, high: Math.max(now, of('Maximum during sampling period') ?? 0), since: at };
}

/** `zpool status`: one block per pool, with its state and a line about data errors. */
function readZfs(status: string): ServerFacts['zfs'] {
  const pools = status.split(/^\s*pool:\s*/m).slice(1);
  if (pools.length === 0) return undefined;
  return pools.slice(0, 64).map((p) => ({
    name: p.split('\n')[0]!.trim().slice(0, 64),
    well: /^\s*state:\s*ONLINE\s*$/m.test(p) && /^errors: No known data errors/m.test(p),
  }));
}

function readBackups(v: Json): ServerFacts['backups'] {
  if (!Array.isArray(v)) return undefined;
  return v
    .map(obj)
    .flatMap((b) => {
      const result = str(b.result);
      return result === 'ok' || result === 'warnings' || result === 'failed'
        ? [{ end: num(b.end) ?? 0, guest: num(b.guest), result: result as 'ok' }]
        : [];
    })
    .sort((a, b) => b.end - a.end)
    .slice(0, 100);
}

/** Names as Proxmox VE allows them; anything else is not written into a command later. */
const ACCOUNT = /^[^\s:/,;'"`$\\<>|&()]+@[A-Za-z][\w.-]*$/;
const TOKEN = /^[^\s:/,;'"`$\\<>|&()]+@[A-Za-z][\w.-]*![A-Za-z][\w.-]*$/;
const NAME = /^[A-Za-z0-9][\w.-]*$/;
const PATH = /^\/[\w./@-]*$/;

function readAccess(v: Json): ServerFacts['access'] {
  const a = obj(v);
  if (!Array.isArray(a.users)) return undefined;
  const items = (key: string) => arr(a[key]).map(obj);
  const texts = (x: Json, ok: RegExp) => arr(x).map(str).filter((t) => ok.test(t)); // prettier-ignore
  const name = (x: Record<string, Json>) => NAME.test(str(x.id));
  return AccessFactsSchema.safeParse({
    users: items('users')
      .filter((u) => ACCOUNT.test(str(u.id)))
      .map((u) => ({ id: str(u.id), on: flag(u.on), until: Math.max(0, num(u.until) ?? 0) })),
    groups: items('groups')
      .filter(name)
      .map((g) => ({ id: str(g.id), users: texts(g.users, ACCOUNT) })),
    roles: items('roles')
      .filter(name)
      .map((r) => ({ id: str(r.id), privs: texts(r.privs, /^[A-Za-z.]+$/) })),
    acl: items('acl')
      .filter((x) => PATH.test(str(x.path)))
      .flatMap((x) =>
        arr(x.who)
          .map(str)
          .filter(
            (w) => ACCOUNT.test(w) || TOKEN.test(w) || (w[0] === '@' && NAME.test(w.slice(1))),
          ) // prettier-ignore
          .flatMap((who) =>
            texts(x.roles, NAME).map((role) => ({
              ...{ path: str(x.path), who, role, down: flag(x.down) },
            })),
          ),
      ),
    pools: items('pools')
      .filter((p) => /^[A-Za-z0-9][\w./-]*$/.test(str(p.id)))
      .map((p) => ({ id: str(p.id), storages: texts(p.storages, NAME) })),
    tokens: items('tokens')
      .filter((t) => TOKEN.test(str(t.id)))
      .map((t) => ({ id: str(t.id), privsep: flag(t.privsep) })),
    realms: items('realms')
      .filter((r) => name(r) && !['pam', 'pve'].includes(str(r.type)))
      .map((r) => ({
        ...{ id: str(r.id), type: str(r.type) },
        options: arr(r.options)
          .map(obj)
          .map((o) => ({ key: str(o.key), value: str(o.value) }))
          .filter((o) => /^[\w-]+$/.test(o.key) && o.value !== ''),
      })),
  }).data;
}

function readRules(v: Json): ServerFacts['firewallRules'] {
  const r = obj(v);
  if (typeof r.cluster !== 'string') return undefined;
  const left: string[] = [];
  const fits = (file: string, text: string, max: number) => {
    if (text.length <= max) return text;
    left.push(file);
    return '';
  };
  return {
    cluster: fits('cluster.fw', str(r.cluster), MAX_RULES),
    host: fits('host.fw', str(r.host), MAX_GUEST_RULES),
    guests: Object.entries(obj(r.guests))
      .filter(([id]) => /^[1-9]\d{2,8}$/.test(id))
      .map(([id, text]) => ({ id: Number(id), text: fits(`${id}.fw`, str(text), MAX_GUEST_RULES) }))
      .filter((g) => g.text !== '')
      .slice(0, 5000),
    left: left.slice(0, 100),
  };
}

const KERNEL = /^(proxmox-kernel|pve-kernel|linux-image)-/;
/** What a cluster notices most when it changes. */
const IMPORTANT = /^(pve-|proxmox-|qemu-|corosync|ceph|zfs|lxc|openssh|openssl)/;

/** 6.8.12-10-pve is newer than 6.8.12-9-pve. */
const byVersion = (a: string, b: string) =>
  a.localeCompare(b, 'en', { numeric: true, sensitivity: 'base' });

function readUpdates(v: Json, runs: string): ServerFacts['updates'] {
  const u = obj(v);
  if (typeof u.plan !== 'string') return undefined;
  const lines = u.plan.split('\n');
  const packages = lines.flatMap((l) => {
    // Inst bash [5.2.15-2] (5.2.15-3 Debian:12.15/oldstable [amd64])
    const m = /^Inst (\S+) (?:\[[^\]]*\] )?\((\S+) (.*)\)/.exec(l);
    return m ? [{ name: m[1]!, to: m[2]!, security: /-security\b/i.test(m[3]!) }] : [];
  });
  const rank = (p: (typeof packages)[number]) =>
    (p.security ? 0 : 2) + (IMPORTANT.test(p.name) ? 0 : 1);
  const kernels = str(u.kernels)
    .split('\n')
    .map((l) => l.trim().replace(/^vmlinuz-/, ''))
    .filter(Boolean)
    .sort(byVersion);
  const newest = kernels.at(-1) ?? '';
  const looked = num(u.looked);
  return {
    looked: looked ? new Date(looked * 1000).toISOString() : '',
    ok: u.ok === true,
    total: packages.length,
    security: packages.filter((p) => p.security).length,
    kernel: packages.some((p) => KERNEL.test(p.name)),
    removes: lines.flatMap((l) => /^Remv (\S+)/.exec(l)?.[1] ?? []).slice(0, 50),
    packages: [...packages].sort((a, b) => rank(a) - rank(b)).slice(0, 40),
    // A pinned kernel is a choice.
    restart: runs && newest && u.pinned !== true && byVersion(newest, runs) > 0 ? newest : '',
  };
}

/** Names from inside a guest can hold anything. */
const plainName = (x: Json, max: number) =>
  str(x)
    .replace(/[^\p{L}\p{N} .,:;()+/_-]/gu, '')
    .trim()
    .slice(0, max);

function readSystems(v: Json): ServerFacts['guestSystems'] {
  if (!Array.isArray(v)) return undefined;
  return v
    .map(obj)
    .map((s) => ({
      id: num(s.id) ?? 0,
      os: plainName(s.os, 64).toLowerCase(),
      version: plainName(s.version, 64).toLowerCase(),
      name: plainName(s.name, 100) || plainName(s.os, 64),
    }))
    .filter((s) => s.id > 0 && s.name)
    .slice(0, 10_000);
}

function readInsides(v: Json): ServerFacts['insides'] {
  if (!Array.isArray(v)) return undefined;
  return v
    .map(obj)
    .flatMap((x) => {
      const texts = (key: string) => arr(x[key]).map(str).slice(0, 200);
      const one = InsideSchema.safeParse({
        id: num(x.id),
        ...(x.failed === undefined ? {} : { failed: str(x.failed) }),
        ports: arr(x.ports).map(num).slice(0, 200),
        programs: texts('programs').map((p) => plainName(p.replace('$', ' '), 40)),
        ...{ own: texts('own'), to: texts('to'), from: texts('from') },
      });
      return one.success && one.data.id > 0 ? [one.data] : [];
    })
    .slice(0, 10_000);
}

function readSwap(v: Json, meminfo: string): ServerFacts['swap'] {
  const s = obj(v);
  if (!Array.isArray(s.guests)) return undefined;
  const gb = (bytes: number) => Math.round((bytes / 2 ** 30) * 100) / 100;
  const of = (key: string) =>
    gb(Number(new RegExp(`^${key}:\\s+(\\d+)\\s*kB`, 'm').exec(meminfo)?.[1] ?? 0) * 1024);
  const count = (x: Json) => {
    const n = num(x);
    return n === null ? null : Math.max(0, Math.round(n));
  };
  return {
    totalGb: of('SwapTotal'),
    usedGb: Math.max(0, Math.round((of('SwapTotal') - of('SwapFree')) * 100) / 100),
    availableGb: of('MemAvailable'),
    swappiness: count(s.swappiness),
    // ZFS volumes are block devices called zd0, zd16 …
    onZfs: arr(s.devices).some((d) => /^\/dev\/(?:zd\d|zvol\/)/.test(str(d))),
    killed: count(s.killed),
    guests: s.guests
      .map(obj)
      .map((g) => ({
        id: num(g.id) ?? 0,
        type: str(g.type) === 'vm' ? ('vm' as const) : ('container' as const),
        usedGb: gb(num(g.used) ?? 0),
        limitGb: num(g.max) === null ? null : gb(num(g.max)!),
        killed: count(g.killed) ?? 0,
      }))
      .filter((g) => g.id > 0)
      .slice(0, 10_000),
    ...(Array.isArray(s.kills) ? { kills: s.kills.map(obj).flatMap(readKill).slice(-200) } : {}),
  };
}

/** The name of a process is whatever a guest calls it. */
function readKill(k: Record<string, Json>): NonNullable<NonNullable<ServerFacts['swap']>['kills']> {
  const limit = (['guest', 'inside', 'server'] as const).find((l) => l === k.limit);
  if (!num(k.at) || !limit) return [];
  return [
    {
      at: isoOf(k.at),
      process: plainName(k.process, 64) || '?',
      ...(num(k.id) ? { id: num(k.id)!, type: k.type === 'vm' ? 'vm' : 'container' } : {}),
      limit,
      ...gbOf('usedGb', k.used),
      ...gbOf('limitGb', k.limitBytes),
      ...gbOf('programsGb', k.anon),
      ...gbOf('filesGb', k.shmem),
      ...(Array.isArray(k.top) && k.top.length > 0
        ? {
            top: k.top
              .map(obj)
              .map((p) => ({
                name: plainName(p.name, 64) || '?',
                usedGb: gbOf('usedGb', p.used).usedGb ?? 0,
              })) // prettier-ignore
              .slice(0, 5),
          }
        : {}),
    },
  ];
}
const gbOf = <K extends string>(key: K, bytes: Json): { [k in K]?: number } =>
  num(bytes) === null
    ? {}
    : ({ [key]: Math.max(0, Math.round((num(bytes)! / 2 ** 30) * 100) / 100) } as { [k in K]?: number }); // prettier-ignore

function readPeaks(v: Json): ServerFacts['memoryPeaks'] {
  const gb = (x: Json) => Math.max(0, Math.round(((num(x) ?? 0) / 2 ** 30) * 100) / 100);
  const time = (x: Json) => new Date((num(x) ?? 0) * 1000).toISOString();
  const span = (x: Json) => {
    const { swap, ram } = obj(x);
    const s = obj(swap);
    const r = obj(ram);
    if (!num(r.at)) return undefined;
    return {
      ...(num(s.at) && num(s.total)
        ? {
            swap: {
              ...{ usedGb: gb(s.used), totalGb: gb(s.total), lowGb: gb(s.low) },
              ...{ freeGb: gb(s.free), at: time(s.at) },
            },
          }
        : {}),
      ram: { freeGb: gb(r.free), totalGb: gb(r.total), at: time(r.at) },
    };
  };
  const day = span(obj(v).day);
  const month = span(obj(v).month);
  return day || month ? { ...(day && { day }), ...(month && { month }) } : undefined;
}

const readSilent = (v: Json): number[] =>
  arr(v)
    .map(obj)
    .filter((s) => flag(s.silent))
    .map((s) => num(s.id) ?? 0)
    .filter((id) => id > 0)
    .slice(0, 10_000);

const isoOf = (seconds: Json) => new Date((num(seconds) ?? 0) * 1000).toISOString();

const readFull = (f: Record<string, Json>) => ({
  days: Math.max(0, Math.round(num(f.days) ?? 0)),
  ...(num(f.at) ? { at: isoOf(f.at) } : {}),
  ...(Array.isArray(f.near)
    ? {
        near: f.near
          .filter((x) => num(x))
          .map(isoOf)
          .slice(-40),
      }
    : {}),
  ...(num(f.since) === null
    ? {}
    : { sinceGb: Math.max(0, Math.round((num(f.since)! / 2 ** 30) * 100) / 100) }),
});

function readUsage(v: Json): ServerFacts['guestUsage'] {
  if (!Array.isArray(v)) return undefined;
  const of = (x: Json) => Math.max(0, num(x) ?? 0);
  return v
    .map(obj)
    .map((u) => ({
      ...{ id: num(u.id) ?? 0, days: of(u.days), cpuPeak: of(u.cpuPeak), cpuHigh: of(u.cpuHigh) },
      memPeakGb: Math.round((of(u.memPeak) / 2 ** 30) * 100) / 100,
      ...(num(obj(u.memFull).days) === null ? {} : { memFull: readFull(obj(u.memFull)) }),
    }))
    .filter((u) => u.id > 0 && u.days > 0)
    .slice(0, 10_000);
}

function readStored(v: Json): ServerFacts['stored'] {
  if (!Array.isArray(v)) return undefined;
  const bool = (x: Json) => (typeof x === 'boolean' ? x : null);
  return v
    .map(obj)
    .map((s) => ({
      storage: str(s.storage).slice(0, 100),
      type: str(s.type).slice(0, 32),
      guests: arr(s.guests)
        .map(obj)
        .map((g) => ({
          ...{ id: num(g.id) ?? 0, count: num(g.count) ?? 0, newest: num(g.newest) ?? 0 },
          ...{
            verified: bool(g.verified),
            lastGood: num(g.lastGood),
            damaged: num(g.damaged) ?? 0,
          },
          ...((num(g.bytes) ?? 0) > 0 ? { bytes: num(g.bytes)! } : {}),
        }))
        .filter((g) => g.id > 0 && g.newest > 0)
        .slice(0, 10_000),
    }))
    .filter((s) => s.storage)
    .slice(0, 64);
}

/** What a Proxmox Backup Server says about itself; undefined on any other server. */
export function readBackupServer(root: Record<string, Json>): BackupServerFacts | undefined {
  const b = obj(obj(root.operations).backupServer);
  if (!Array.isArray(b.usage)) return undefined;
  const jobs = obj(b.jobs);
  const cleaning = new Map(arr(jobs.gc).map((j) => [str(obj(j).store), obj(j)] as const));
  const positive = (v: Json) => Math.max(0, num(v) ?? 0);
  return {
    collectedAt: str(root.collectedAt),
    host: str(obj(root.system).hostname).slice(0, 253),
    version: (/proxmox-backup-server\s+(\d[\w.~-]*)/.exec(str(b.version))?.[1] ?? '').slice(0, 64),
    datastores: b.usage
      .map(obj)
      .map((d) => ({
        name: str(d.store).slice(0, 64),
        totalBytes: positive(d.total),
        usedBytes: positive(d.used),
        failed: str(d.error) !== '',
        ...(num(d['estimated-full-date']) === null
          ? {}
          : { fullAt: num(d['estimated-full-date'])! }),
        // Known after the first garbage collection.
        ...(positive(cleaning.get(str(d.store))?.['disk-bytes']) > 0 && {
          indexBytes: positive(cleaning.get(str(d.store))!['index-data-bytes']),
          diskBytes: positive(cleaning.get(str(d.store))!['disk-bytes']),
        }),
      }))
      .filter((d) => d.name)
      .slice(0, 64),
    jobs: BACKUP_JOBS.flatMap((kind) =>
      arr(jobs[kind])
        .map(obj)
        .filter((j) => !flag(j.disable))
        .map((j) => {
          const end = num(j['last-run-endtime']);
          const state = str(j['last-run-state']);
          return {
            ...{
              kind,
              id: (str(j.id) || str(j.store)).slice(0, 64),
              store: str(j.store).slice(0, 64),
            },
            ...{ remote: j.remote === true, schedule: str(j.schedule).slice(0, 128) },
            // Without a direction it fetches: older versions know nothing else.
            ...(kind === 'sync' ? { push: j['sync-direction'] === 'push' } : {}),
            ...(j.part === true ? { part: true as const } : {}),
            ...(kind === 'prune'
              ? {
                  keep: {
                    ...{ last: positive(j['keep-last']), hourly: positive(j['keep-hourly']) },
                    ...{ daily: positive(j['keep-daily']), weekly: positive(j['keep-weekly']) },
                    ...{ monthly: positive(j['keep-monthly']), yearly: positive(j['keep-yearly']) },
                  },
                }
              : {}),
            end,
            ok: end === null || state === '' ? null : /^(OK|WARNINGS)/i.test(state),
          };
        }),
    ).slice(0, 200),
  };
}

/** Those of Debian are what every server begins with: nobody entered them. */
const readTimeServers = (asked: string): string[] =>
  [...new Set(asked.split('\n').filter((x) => x && !/\.debian\.pool\.ntp\.org$/i.test(x)))].slice(0, 32); // prettier-ignore

function readLive(root: Record<string, Json>): ServerLive {
  const network = obj(root.network);
  const checks = obj(root.checks);
  const status = arr(obj(root.cluster).status).map(obj);
  const clusterEntry = status.find((i) => str(i.type) === 'cluster');
  const corosync = str(checks.corosync);
  const chrony = str(obj(root.operations).timeSync);
  const health = obj(obj(obj(root.storage).cephStatus).health);
  return {
    ifaces: readIfaces(
      network.links,
      network.addresses,
      arr(network.nics).map((n) => str(obj(n).name)),
    ),
    quorate: clusterEntry ? flag(clusterEntry.quorate) : null,
    online: clusterEntry
      ? status.filter((i) => str(i.type) === 'node' && flag(i.online)).map((i) => str(i.name))
      : null,
    corosyncDown: corosync
      ? [...corosync.matchAll(/nodeid:?\s+\d+:?\s+(\w+)/g)].filter(
          (m) => m[1] !== 'localhost' && m[1] !== 'connected',
        ).length
      : null,
    cephHealth: str(health.status) || null,
    timeSynced: chrony ? /^Leap status\s*:\s*Normal/m.test(chrony) : null,
    storageStatus: Array.isArray(checks.storageStatus)
      ? arr(checks.storageStatus)
          .map(obj)
          .map((s) => {
            const [used, total] = [num(s.used), num(s.total)];
            return {
              ...{ id: str(s.storage), type: str(s.type), active: flag(s.active) },
              // A storage that does not answer says 0 of 0.
              ...(used !== null && used >= 0 && total
                ? { usedBytes: used, totalBytes: total }
                : {}),
            };
          })
          .filter((s) => s.id)
      : null,
    ...(network.lldp === undefined ? {} : { neighbours: readNeighbours(network.lldp) }),
    pings: Array.isArray(checks.peers)
      ? arr(checks.peers)
          .map(obj)
          .map((p) => ({ target: str(p.target), mtu: num(p.mtu) ?? 1500, ok: p.ok === true }))
          .filter((p) => p.target)
      : null,
  };
}

/** The switch at each port of this server, as LLDP names it; '' = one that has no name. */
function readNeighbours(lldp: Json): ServerLive['neighbours'] {
  if (lldp === null || lldp === undefined) return lldp;
  const out = new Map<string, { name: string; about: string; port: string }>();
  /** `ether5`; a switch that only gives an address has it in the description. */
  const portOf = (port: Record<string, Json>): string => {
    const id = obj(port.id);
    return (str(id.type) !== 'mac' && str(id.value)) || str(port.descr);
  };
  const list = obj(obj(lldp).lldp).interface;
  for (const entry of Array.isArray(list) ? list : [list])
    for (const [nic, port] of Object.entries(obj(entry)))
      for (const [name, chassis] of Object.entries(obj(obj(port).chassis))) {
        // Without a name there is the chassis itself: `{ id: { type, value }, … }`.
        const unnamed = name === 'id' && obj(chassis).value !== undefined;
        // One capability is an object, several are a list.
        const about = obj(unnamed ? obj(port).chassis : chassis);
        const can = [about.capability].flat().filter(Boolean).map(obj); // prettier-ignore
        // A phone or another server is no switch.
        if (can.length > 0 && !can.some((c) => str(c.type) === 'Bridge' && c.enabled === true))
          continue;
        // Maker, model and version, as the switch itself puts it.
        if (!out.has(nic)) out.set(nic, { name: unnamed ? '' : name, about: str(about.descr), port: portOf(obj(obj(port).port)) }); // prettier-ignore
        if (unnamed) break;
      }
  return [...out]
    .map(([nic, { name, about, port }]) => ({
      nic: nic.slice(0, 64),
      name: name.slice(0, 255),
      ...(about ? { about: about.replace(/\s+/g, ' ').trim().slice(0, 255) } : {}),
      ...(port ? { port: port.slice(0, 64) } : {}),
    }))
    .slice(0, 256);
}

const KINDS = new Set(['bond', 'bridge', 'vlan']);

/** `ip -j -d link` and `ip -j addr`: every interface but loopback, with its IPv4 addresses. */
function readIfaces(links: Json, addresses: Json, nics: string[]): ServerIface[] {
  const addrs = new Map(
    arr(addresses)
      .map(obj)
      .map((a) => [
        str(a.ifname),
        arr(a.addr_info)
          .map(obj)
          .filter((i) => str(i.family) === 'inet')
          .map((i) => `${str(i.local)}/${str(i.prefixlen)}`),
      ]),
  );
  return arr(links)
    .map(obj)
    .filter((l) => str(l.ifname) && str(l.link_type) !== 'loopback')
    .map((l) => {
      const name = str(l.ifname);
      const kind = str(obj(l.linkinfo).info_kind);
      const flags = arr(l.flags).map(str);
      return {
        name,
        kind: KINDS.has(kind)
          ? (kind as ServerIface['kind'])
          : nics.includes(name)
            ? 'nic'
            : 'other',
        master: str(l.master),
        up: flags.length > 0 ? flags.includes('LOWER_UP') : str(l.operstate) === 'UP',
        mtu: num(l.mtu) ?? 0,
        addrs: addrs.get(name) ?? [],
      };
    })
    .sort((a, b) => natural(a.name, b.name));
}

/** lscpu -J: flat (old) or nested under `children` (util-linux 2.38+). */
function readCpu(v: Json): ServerFacts['cpu'] {
  const fields = new Map<string, string>();
  const walk = (items: Json[]) => {
    for (const it of items) {
      const o = obj(it);
      const key = str(o.field).replace(/:$/, '');
      if (key && !fields.has(key)) fields.set(key, str(o.data));
      walk(arr(o.children));
    }
  };
  walk(arr(obj(v).lscpu));
  if (fields.size === 0) return null;
  const n = (k: string) => num(fields.get(k)) ?? 0;
  return {
    model: fields.get('Model name') ?? '',
    sockets: n('Socket(s)'),
    coresPerSocket: n('Core(s) per socket'),
    threads: n('CPU(s)'),
  };
}

function readNics(v: Json): ServerNic[] {
  return arr(v)
    .map((it) => {
      const o = obj(it);
      const speed = num(o.speed);
      return {
        name: str(o.name),
        speedMbps: speed !== null && speed > 0 ? speed : null,
        maxMbps: num(o.max) || null,
        state: str(o.state),
        mac: str(o.permMac) || str(o.mac),
        driver: str(o.driver),
        firmware: str(o.firmware),
      };
    })
    .filter((n) => n.name)
    .sort((a, b) => natural(a.name, b.name));
}

interface BlockDevice {
  name: string;
  type: string;
  fstype: string;
  mountpoint: string;
  children: BlockDevice[];
  raw: Record<string, Json>;
}

function block(v: Json): BlockDevice {
  const o = obj(v);
  return {
    name: str(o.name),
    type: str(o.type),
    fstype: str(o.fstype),
    mountpoint: str(o.mountpoint) || str(arr(o.mountpoints).find((m) => m)),
    children: arr(o.children).map(block),
    raw: o,
  };
}

const inUse = (d: BlockDevice): boolean =>
  d.fstype !== '' || d.mountpoint !== '' || d.children.length > 0;

/** The file systems on it, without those every boot disk has. */
const holdsOf = (d: BlockDevice): string[] => {
  const all = (x: BlockDevice): string[] => [x.fstype, ...x.children.flatMap(all)];
  return [...new Set(all(d))].filter((x) => /^[\w.-]{2,32}$/.test(x) && !['vfat', 'swap'].includes(x)).slice(0, 8); // prettier-ignore
};

/** What the running VMs of this server wrote; the list names the guests of the whole cluster. */
const vmWrites = (guests: Json, host: string): VmWrites[] =>
  arr(guests)
    .map(obj)
    .filter((g) => str(g.type) === 'qemu' && str(g.node) === host && str(g.status) === 'running')
    .map((g) => ({ id: String(num(g.vmid) ?? ''), written: num(g.diskwrite) ?? 0 }))
    .filter((g) => g.id && g.written > 0);

function readDisks(
  v: Json,
  smart: Json,
  writers: Json,
  uptime: number | null,
  vms: VmWrites[],
): ServerDisk[] {
  // Missing in files from before v1.40, null without smartctl.
  const wear = Array.isArray(smart)
    ? new Map(
        smart
          .map(obj)
          .map((s) => [str(s.name), { data: s.data, recent: sinceBoot(s.sectorsSinceBoot, uptime) }]), // prettier-ignore
      )
    : null;
  return arr(obj(v).blockdevices)
    .map(block)
    .filter((d) => d.type === 'disk' && !flag(d.raw.rm))
    .map((d) => {
      const spins = flag(d.raw.rota);
      const told = wear?.get(d.name);
      const health = told ? readWear(told.data, told.recent, spins) : null;
      return { d, spins, told, health, by: readWriters(obj(writers)[d.name], health?.recent ?? null, vms) }; // prettier-ignore
    })
    .map(({ d, spins, told, health, by }) => ({
      name: d.name,
      sizeBytes: num(d.raw.size) ?? 0,
      rotational: spins,
      transport: str(d.raw.tran),
      model: str(d.raw.model),
      serial: str(d.raw.serial),
      used: inUse(d),
      ...(holdsOf(d).length > 0 ? { holds: holdsOf(d) } : {}),
      // null for a virtual disk or one behind a RAID controller: it tells nothing.
      ...(told && (obj(told.data).asleep === true ? { asleep: true as const } : { wear: plausible(health, inUse(d)) })), // prettier-ignore
      ...(by ? { writers: by } : {}),
    }))
    .sort((a, b) => natural(a.name, b.name));
}

/** The interface with the default route, its IPv4 address and the gateway. */
function readManagement(routes: Json, addresses: Json): ServerFacts['management'] {
  const def = arr(routes)
    .map(obj)
    .find((r) => str(r.dst) === 'default');
  const iface = def ? str(def.dev) : '';
  const entry = arr(addresses)
    .map(obj)
    .find((a) => str(a.ifname) === iface);
  const inet = arr(entry?.addr_info)
    .map(obj)
    .find((a) => str(a.family) === 'inet');
  if (!iface || !inet) return null;
  return {
    iface,
    cidr: `${str(inet.local)}/${str(inet.prefixlen)}`,
    gateway: str(def?.gateway) || null,
  };
}

const RAID_MODEL = /PERC|RAID|MegaRAID|Smart Array|LOGICAL VOLUME|Virtual Disk|ServeRAID/i;

function readBootDisk(
  zpoolStatus: string,
  disks: ServerDisk[],
  lsblk: Json,
): ServerFacts['bootDisk'] {
  const rpool = /pool:\s*rpool\b([\s\S]*?)(?=\n\s*pool:|$)/.exec(zpoolStatus)?.[1];
  if (rpool !== undefined) return /\b(mirror|raidz\d?)-\d+/.test(rpool) ? 'zfs-mirror' : 'single';
  // ext4/xfs on LVM: the disk holding "/" — hardware RAID when it is a controller volume.
  const devices = arr(obj(lsblk).blockdevices).map(block);
  const holdsRoot = (d: BlockDevice): boolean => d.mountpoint === '/' || d.children.some(holdsRoot);
  const root = devices.find(holdsRoot);
  if (!root) return null;
  const model = disks.find((d) => d.name === root.name)?.model ?? '';
  return RAID_MODEL.test(model) ? 'hw-raid' : 'single';
}

function readCluster(v: Json): ServerFacts['cluster'] {
  const items = arr(v).map(obj);
  const c = items.find((i) => str(i.type) === 'cluster');
  if (!c) return null;
  return {
    name: str(c.name),
    nodes: items.filter((i) => str(i.type) === 'node').map((i) => str(i.name)),
  };
}

/** Tags go into a command again, so only what Proxmox VE allows in one is kept. */
const TAG = /^[A-Za-z0-9_][A-Za-z0-9_.+-]*$/;

function readGuest(g: Record<string, Json>, checks: GuestChecks): LiveGuest {
  const gb = (v: Json) => Math.round(((num(v) ?? 0) / 2 ** 30) * 100) / 100;
  return {
    id: num(g.vmid) ?? 0,
    type: str(g.type) === 'lxc' ? 'container' : 'vm',
    name: str(g.name).slice(0, 256),
    node: str(g.node).slice(0, 64),
    running: str(g.status) === 'running',
    cores: Math.ceil(num(g.maxcpu) ?? 0),
    memoryGb: gb(g.maxmem),
    diskGb: gb(g.maxdisk),
    tags: str(g.tags)
      .split(/[;, ]+/)
      .filter((x) => TAG.test(x) && x.length <= 128)
      .slice(0, 128),
    pool: str(g.pool).slice(0, 256),
    ...checks(num(g.vmid) ?? 0, str(g.pool), str(g.node)),
  };
}

function readGuests(v: Json, checks: GuestChecks): ServerFacts['guests'] {
  const guests = arr(v)
    .map(obj)
    .filter((g) => ['qemu', 'lxc'].includes(str(g.type)) && !flag(g.template));
  return {
    count: guests.length,
    vcpu: guests.reduce((s, g) => s + (num(g.maxcpu) ?? 0), 0),
    ramGb: Math.round(guests.reduce((s, g) => s + (num(g.maxmem) ?? 0), 0) / 2 ** 30),
    // Not an answer (the command is missing or failed) is not the same as no guests.
    list: Array.isArray(v) ? guests.map((g) => readGuest(g, checks)) : null,
  };
}

/**
 * Enabled Proxmox VE repository in sources.list files (one-line and deb822). The collector
 * joins the files with a `# /path` line before each; an entry never spans two files, and apt
 * only reads *.list and *.sources, not backups next to them.
 */
export function readRepository(sources: string): ServerFacts['repository'] {
  const enabled = sources
    .split(/^(?=# \/etc\/apt\/sources\.list)/m)
    .filter(
      (file) =>
        !/^# \/etc\/apt\/\S+/.test(file) ||
        /^# \S+\.(list|sources)\s*$/m.test(file.split('\n')[0]!),
    )
    .flatMap((file) => file.split(/\n\s*\n/))
    .filter((block) => !/^Enabled:\s*(no|false)\s*$/im.test(block))
    .flatMap((block) => block.split('\n'))
    .filter((l) => !/^\s*#/.test(l))
    .join('\n');
  if (/pve-no-subscription/.test(enabled)) return 'no-subscription';
  if (/enterprise\.proxmox\.com\/debian\/pve/.test(enabled)) return 'enterprise';
  return null;
}

/**
 * Installed RAM from MemTotal, which lacks what the kernel and the firmware keep (1.5 to 3 %, on
 * small machines up to a few GB). Modules come in many sizes, so no list of totals holds: the
 * largest step whose next multiple is that close counts, else the next multiple of 4 GB.
 */
export function installedRamGb(memGib: number): number {
  const slack = Math.max(memGib * 0.025, 1);
  for (const step of [256, 128, 64, 32, 16, 8]) {
    const total = Math.ceil(memGib / step) * step;
    if (total - memGib <= slack) return total;
  }
  return Math.ceil(memGib / 4) * 4;
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { withNetPlaces, withServerNets } from './serverNets.ts';
import { METRICS_PORT, MONITOR_USER } from './monitoring.ts';
import { whoMay } from './accessState.ts';
import { MAX_PEOPLE, withPeople, type Person } from '../model/people.ts';
import { RealmSchema } from '../model/schema.ts';
import { planNetwork } from './networkGenerator.ts';
import { plugsOf, switchesAt, switchOrder, type Plug } from './cabling.ts';
import { MAX_SWITCHES, switchId, switchKey, THIRD_SWITCH } from '../model/switches.ts';
import { uplinksOf } from './switchFailure.ts';
import { MAX_GUEST_VLANS, DeviceLabelSchema } from '../model/schema.ts';
import { countryOf, installerZone } from './installRegions.ts';
import { mainBridge } from './mainBridge.ts';
import { subnetFrom } from './moreBridges.ts';
import { hostIdOf } from '../model/serverOrder.ts';
import {
  BridgeNameSchema,
  DEFAULT_BRIDGE,
  GotifyUrlSchema,
  MailServerSchema,
  MAX_MORE_BRIDGES,
  SecuritySchema,
  UserNameSchema,
} from '../model/schema.ts';
import { hasCeph, mainStorageId } from '../model/extraStorage.ts';
import { pathedSans } from '../model/inactive.ts';
import { MAX_TIME_SERVERS } from '../model/schema.ts';
import { timeServersOf } from './timeServers.ts';
import { withChannels } from './notifications.ts';
import { z } from 'zod';
import { BackupSchema, CephSchema, PbsNamespaceSchema } from '../model/schema.ts';
import { withCephRelease } from './cephCapacity.ts';
import type { LiveGuest } from '../model/serverFacts.ts';
import { jobGuests, jobsToKeep, readJob, readRetention } from './backupJobs.ts';
import { withRealDisks } from './realStorage.ts';
import { backupStorages, PBS_ID, storageOfJob } from '../model/backupTargets.ts';
import { MAX_BACKUP_JOBS } from '../model/schema.ts';
import { withGuestLoad } from './guestLoad.ts';
import { mappingsOf, severalDevices, usedDevice } from './deviceChoice.ts';
import { byServer } from './perServer.ts';
import { nodeCompute } from '../model/derive.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { WizardStep } from '../lib/routes.ts';
import { containsIp, intToIp, ipToInt, networkCidr, parseCidr } from '../lib/ipv4.ts';
import { CONTENT_BY_KIND, reservedIds } from '../model/extraStorage.ts';
import {
  GuestAddressSchema,
  GuestGatewaySchema,
  MAX_GUESTS,
  type Guest,
  MAX_FOLDERS,
  SharedFolderSchema,
  GuestPathSchema,
  MAX_MORE_DISKS,
  MAX_MORE_NETS,
} from '../model/guests.ts';
import { hostName } from '../model/naming.ts';
import { configForNode, namedNics } from '../model/nicNames.ts';
import {
  CalendarEventSchema,
  ClusterSchema,
  HostLabelSchema,
  InstallSchema,
  MAX_EXTRA_STORAGES,
  MAX_NODES,
  MAX_OSDS_PER_NODE,
  MAX_VNETS,
  ProjectDataSchema,
  SDN_ZONE_TYPES,
  SdnIdSchema,
  STORAGE_CONTENTS,
  StorageIdSchema,
  VnetSchema,
  type BackupJob,
  type CephMedia,
  type ExtraKind,
  type ExtraStorage,
  type OsdLayout,
  type PortLink,
  type PortRole,
  type ProjectConfig,
  type ProjectData,
  type Retention,
  type SdnZoneType,
  type StorageContent,
  type TrafficRole,
  type Vlan,
} from '../model/schema.ts';
import { natural } from './collector.ts';
import {
  type Iface,
  carrierOf,
  guestAddress,
  ifaceIn,
  readSetup,
  type Carrier,
  type ClusterSetup,
  type ServerSetup,
} from './clusterSetup.ts';
import { UNREAD_RULES } from './rules/unread.ts';
import type { Section } from './pveConfig.ts';
import { backupServerGuest } from './backupServer.ts';
import { hearsUps, upsProblem } from './serverHealth.ts';
import { adoptGuest, liveGuests } from './guestCompare.ts';
import { inventoryNicGroups, nicSummary } from './inventory.ts';
import { applyServer, hardwareOf } from './serverImport.ts';

/**
 * A running cluster as a new project (PLAN.md v1.29). It takes over what the servers say, and
 * lists next to it what the plan cannot say the same way and what no server can tell. Nothing
 * is guessed silently: a value the plan needs and the cluster does not have is in the list. Pure.
 */

export type ImportArea = 'cluster' | 'network' | 'storage' | 'guests' | 'backup';
export const IMPORT_AREAS: ImportArea[] = ['cluster', 'network', 'storage', 'guests', 'backup'];

export interface ImportLine {
  area: ImportArea;
  /** found: taken over; unclear: taken over differently or not at all; missing: nobody told. */
  state: 'found' | 'unclear' | 'missing';
  text: string;
  /** Where to look at it in the wizard. */
  to?: { step: WizardStep; field?: string };
}

export type ClusterImport =
  | { ok: true; project: ProjectData; lines: ImportLine[] }
  | { ok: false; error: 'none' | 'mixed' | 'tooMany' | 'invalid'; detail?: string };

type Json = Record<string, unknown>;

/** `base` is a new project: what the cluster does not tell stays as it is there. */
export function importCluster(
  files: Json[],
  base: ProjectData,
  locale: Locale = 'en',
): ClusterImport {
  const roots = newestPerHost(files);
  if (roots.length === 0) return { ok: false, error: 'none' };
  const setup = readSetup(roots);
  // One project is one cluster, or one server without a cluster.
  const names = new Set(setup.servers.map((s) => s.facts.cluster?.name ?? `=${s.facts.host}`));
  if (names.size > 1) return { ok: false, error: 'mixed' };
  if (setup.nodes.length > MAX_NODES) return { ok: false, error: 'tooMany' };

  const importer = new Importer(setup, structuredClone(base), locale);
  const project = importer.run();
  const checked = ProjectDataSchema.safeParse(project);
  if (!checked.success) {
    const issue = checked.error.issues[0];
    return {
      ok: false,
      error: 'invalid',
      detail: `${issue?.path.join('.') ?? ''}: ${issue?.message ?? ''}`,
    };
  }
  return { ok: true, project: checked.data, lines: importer.lines };
}

/** A server read twice counts once, with its newest read. */
function newestPerHost(files: Json[]): Json[] {
  const by = new Map<string, Json>();
  for (const root of files) {
    const host = String((root.system as Json | null)?.hostname ?? '');
    const old = by.get(host);
    if (!old || String(root.collectedAt) > String(old.collectedAt)) by.set(host, root);
  }
  return [...by.values()];
}

const ipOf = (cidr: string) => cidr.split('/')[0]!;
const isIp = (v: string) => /^\d+\.\d+\.\d+\.\d+$/.test(v);
const round = (n: number, digits = 2) => Math.round(n * 10 ** digits) / 10 ** digits;

/** The most frequent value; null for an empty list. */
function most<T>(values: T[], key: (v: T) => string): T | null {
  const count = new Map<string, { n: number; v: T }>();
  for (const v of values) {
    const k = key(v);
    count.set(k, { n: (count.get(k)?.n ?? 0) + 1, v });
  }
  return [...count.values()].sort((a, b) => b.n - a.n)[0]?.v ?? null;
}

/** Storage types of Proxmox VE and the plan's kinds; others have no counterpart. */
function kindOf(s: Section): ExtraKind | null {
  switch (s.type) {
    case 'rbd':
      return 'ceph';
    case 'lvm':
      return s.props.shared === '1' ? 'shared-block' : 'local-lvm';
    case 'lvmthin':
      return 'local-lvm';
    case 'zfspool':
      return 'local-zfs';
    case 'nfs':
    case 'cifs':
      return 'shared-file';
    case 'dir':
    case 'btrfs':
      // A shared directory is mounted by other means (e.g. a cluster file system).
      return s.props.shared === '1' ? null : 'local-dir';
    default:
      return null;
  }
}
/** What the guests are on decides; between equals, in this order. */
const MAIN_KINDS: ExtraKind[] = [
  'ceph',
  'shared-block',
  'shared-file',
  'local-zfs',
  'local-lvm',
  'local-dir',
];
/** Storages the installer makes. */
const SYSTEM_IDS = ['local', 'local-lvm', 'local-zfs'];
const contentOf = (s: Section) => (s.props.content ?? '').split(',').map((c) => c.trim());
const holdsDisks = (s: Section) => contentOf(s).some((c) => c === 'images' || c === 'rootdir');

class Importer {
  readonly lines: ImportLine[] = [];
  private readonly t;
  private readonly num;
  private readonly config: ProjectConfig;
  /** Servers in plan order; `setup` is missing for one the file could not read. */
  private readonly nodes: { name: string; ip: string; setup?: ServerSetup }[];
  /** The server the shared settings are read from. */
  private readonly ref: ServerSetup;
  private readonly refNode: number;

  private readonly setup: ClusterSetup;
  private readonly project: ProjectData;
  private readonly locale: Locale;

  constructor(setup: ClusterSetup, project: ProjectData, locale: Locale) {
    this.setup = setup;
    this.project = project;
    this.locale = locale;
    this.t = MESSAGES[locale].engine.clusterImport;
    this.num = (n: number) => MESSAGES[locale].common.num(String(n));
    this.config = project.config;
    this.nodes = this.order();
    this.refNode = this.nodes.findIndex((n) => n.setup) + 1;
    this.ref = this.nodes[this.refNode - 1]!.setup!;
  }

  private add(state: ImportLine['state'], area: ImportArea, text: string, to?: ImportLine['to']) {
    this.lines.push({ area, state, text, ...(to ? { to } : {}) });
  }

  run(): ProjectData {
    this.cluster();
    this.servers();
    this.storage();
    this.network();
    this.serverNets();
    this.backup();
    this.guests();
    this.unread();
    // Changed after it was created: the app replaces an untouched project without asking.
    const { createdAt } = this.config.meta;
    this.config.meta.updatedAt = new Date(Date.parse(createdAt) + 1).toISOString();
    return this.project;
  }

  /** Linux VLANs with an address that are none of the networks found so far. */
  private serverNets() {
    const read = this.setup.servers.map((s) => ({ node: this.nodes.findIndex((n) => n.name === s.facts.host) + 1, facts: s.facts })).filter((s) => s.node > 0); // prettier-ignore
    for (const { node, facts } of read)
      Object.assign(this.config, withServerNets(this.config, node, facts));
    for (const { node, facts } of read)
      Object.assign(this.config, withNetPlaces(this.config, node, facts));
    const found = this.config.network.serverNets ?? [];
    if (found.length > 0)
      this.add('found', 'network', this.t.serverNets(found.map((n) => `VLAN ${n.vlan} (${n.subnet})`).join(', ')), { step: 'network', field: 'network.serverNets' }); // prettier-ignore
  }

  /** Settings the files do not have though a server could tell them (engine/confirm.ts). */
  private readonly notRead: string[] = [];

  /** Checks on what no server told: left out of the health score until they are answered. */
  private unread() {
    const { config, setup, t } = this;
    const told = setup.servers.map((s) => s.facts.setup?.sshPasswords ?? null);
    const known = new Set<string>();
    if (told.every((x) => x !== null)) {
      config.security.sshKeysOnly = !told.includes(true);
      known.add('security.ssh-passwords');
      this.add('found', 'cluster', config.security.sshKeysOnly ? t.sshKeys : t.sshPasswords, {
        step: 'backup',
        field: 'security.sshKeysOnly',
      });
    }
    if (setup.servers.some((s) => this.switchesOf(s).length > 0)) known.add('spof.single-switch');
    if (this.bmc()) known.add('network.oob-none');
    if (config.backup.pbsPlacement === 'vm') known.add('backup.pbs-in-cluster');
    if (this.ups()) known.add('power.no-ups');
    if (this.notifications()) known.add('operations.no-alerts');
    if (this.admins()) known.add('operations.only-root');
    this.hardening(told.every((x) => x !== null));
    config.meta.unread = [...UNREAD_RULES.filter((id) => !known.has(id)), ...this.notRead];
  }

  /** People with an account of their own; false when the files do not say. */
  private admins(): boolean {
    const { config, setup, t } = this;
    if (!setup.admins) return false;
    const to = { step: 'operations', field: 'security.admins' } as const;
    const all = setup.admins.map((u) => ({ name: u.slice(0, u.lastIndexOf('@')), realm: u.slice(u.lastIndexOf('@') + 1) })); // prettier-ignore
    const own = all.filter((u) => u.realm !== 'pam');
    const realm = most(own, (u) => u.realm)?.realm;
    // A name can be there once: the one from where most of them are.
    const fits = own
      .toSorted((a, b) => Number(b.realm === realm) - Number(a.realm === realm))
      .filter(
        (u, i, list) =>
          UserNameSchema.safeParse(u.name).success &&
          RealmSchema.safeParse(u.realm).success &&
          list.findIndex((x) => x.name === u.name) === i,
      );
    const people = fits.map((u): Person => ({ ...u, role: 'all' }));
    // Those with fewer rights for everything; rights for single guests or pools stay as they are.
    const access = setup.servers.map((s) => s.facts.access).find(Boolean);
    const fewer = (access ? whoMay(access) : []).flatMap((w): Person[] => {
      const at = w.id.lastIndexOf('@');
      const [name, from] = [w.id.slice(0, at), w.id.slice(at + 1)];
      if (w.token || !w.on || people.some((p) => p.name === name)) return [];
      if (!UserNameSchema.safeParse(name).success || !RealmSchema.safeParse(from).success)
        return [];
      const has = (role: string) => w.may.some((m) => m.path === '/' && m.role === role);
      const role = has('PVEVMAdmin') ? 'vms' : has('PVEAuditor') ? 'look' : null;
      return role && w.id !== MONITOR_USER ? [{ name, realm: from, role }] : [];
    });
    const known = [...people, ...fewer].slice(0, MAX_PEOPLE);
    if (known.length > 0) {
      config.security.realm = realm ?? known[0]!.realm;
      config.security = withPeople(config, known).security;
    }
    if (fewer.length > 0)
      this.add('found', 'cluster', t.fewerRights(fewer.map((p) => p.name).join(', ')), to);
    this.add(
      'found',
      'cluster',
      fits.length > 0
        ? t.admins(
            fits.map((u) => u.name).join(', '),
            [...new Set(fits.map((u) => u.realm))].join(', '),
          )
        : t.noAdmins,
      to,
    );
    const others = all.filter(
      (u) => !fits.includes(u) && !(u.name === 'root' && u.realm === 'pam'),
    );
    if (others.length > 0)
      this.add('unclear', 'cluster', t.otherAdmins(others.map((u) => `${u.name}@${u.realm}`).join(', ')), to); // prettier-ignore
    return true;
  }

  /** Certificate, log server, monitoring and who may manage the servers. */
  private hardening(sshRead: boolean) {
    const { config, setup, t } = this;
    const { security, monitoring } = config;
    const field = (name: string) => ({ step: 'operations', field: name }) as const;
    // What is read is an answer to the question about it, which stays as long as nobody gave one.
    const answer = (id: string, value: string) =>
      (config.meta.answers = { ...config.meta.answers, [id]: value });
    const left: string[] = [];
    if (!setup.admins) left.push(t.left.admins);
    if (!sshRead) left.push(t.left.ssh);

    const certificates = setup.servers.map((s) => s.certificate);
    const kind = most(certificates.flatMap((c) => c ?? []), String); // prettier-ignore
    if (!kind) left.push(t.left.certificate);
    else {
      security.certificate = kind;
      answer('certificate', kind === 'self-signed' ? 'no' : 'yes');
      const same = certificates.every((c) => c === null || c === kind);
      this.add(same ? 'found' : 'unclear', 'cluster', t.certificate[kind], field('security.certificate')); // prettier-ignore
    }

    const logs = [...new Set(setup.servers.flatMap((s) => s.logServers ?? []))];
    if (setup.servers.every((s) => s.logServers !== null)) {
      const to = field('security.syslogServer');
      const ip = logs.map((l) => (isIp(l) ? l : (this.ref.hosts.get(l) ?? ''))).find(Boolean);
      if (ip) security.syslogServer = ip;
      if (logs.length === 0) answer('syslog', 'no');
      if (ip) this.add('found', 'cluster', t.syslog(ip), to);
      if (logs.length > (ip ? 1 : 0))
        this.add('unclear', 'cluster', t.syslogOther(logs.join(', ')), to);
    }

    const sources = (setup.adminSources ?? []).filter(
      (s) => SecuritySchema.shape.adminSources.safeParse([s]).success,
    );
    if (sources.length > 0) {
      security.adminSources = sources.slice(0, 32);
      this.add('found', 'network', t.adminSources(sources.join(', ')), field('security.adminSources')); // prettier-ignore
    }

    const metrics = (setup.metrics ?? []).filter((m) => ['influxdb', 'graphite'].includes(m.type));
    const [first] = metrics;
    if (first) {
      const server = first.props.server ?? '';
      monitoring.system = first.type as 'influxdb' | 'graphite';
      const port = Number(first.props.port);
      if (port > 0 && port < 65_536 && port !== METRICS_PORT[monitoring.system as 'graphite'])
        monitoring.port = port;
      monitoring.server = isIp(server) ? server : (this.ref.hosts.get(server) ?? '');
      this.add(monitoring.server ? 'found' : 'unclear', 'cluster', t.metrics(first.type, server || '?'), field('monitoring.system')); // prettier-ignore
    }

    if (
      setup.servers
        .find((s) => s.facts.access)
        ?.facts.access?.tokens.some((x) => /!pdm-/.test(x.id))
    ) {
      config.manager = { place: 'elsewhere', address: '' };
      this.add('unclear', 'cluster', t.manager, field('manager.address'));
    }

    if (hasCeph(config)) {
      const locked = setup.servers.flatMap((s) => s.encryptedOsds ?? []);
      // Without LUKS nobody knows yet: disks can encrypt themselves too.
      if (locked.length > 0 && locked.every(Boolean)) {
        security.osdEncryption = true;
        answer('diskEncryption', 'yes');
        this.add('found', 'storage', t.osdEncryption, field('security.osdEncryption'));
      }
    }

    const cards = [...(setup.guests ?? [])].filter(([, g]) => g.pci).length;
    if (cards > 0) {
      config.backup.features.gpuPassthrough = true;
      // The servers these guests are on; which others are prepared for it, nobody has said.
      const passed = new Set([...(setup.guests ?? [])].flatMap(([id, g]) => (g.pci ? [id] : [])));
      const hosts = new Set(
        setup.servers
          .flatMap((s) => s.facts.guests?.list ?? [])
          .flatMap((g) => (passed.has(g.id) ? [g.node] : [])),
      );
      const at = this.nodes.flatMap((n, i) => (hosts.has(n.name) ? [i + 1] : []));
      if (at.length > 0 && at.length < this.nodes.length) config.backup.features.gpuServers = at;
      this.add('found', 'guests', t.passthrough(cards), {
        step: 'cluster',
        field: 'backup.features.gpuPassthrough',
      });
    }

    if (!setup.notifications) left.push(t.left.notifications);
    if (!setup.servers.some(({ facts: { ups } }) => ups && (ups.usb.length > 0 || hearsUps(ups))))
      left.push(t.left.ups);
    if (left.length > 0) this.add('missing', 'cluster', t.other(left.join(', ')));
  }

  /** What a storage holds in TB, as the servers say; 0 = not told. */
  private sizeOf(id: string): number {
    const bytes = this.setup.servers.map((s) => s.sizes.get(id) ?? 0).find((n) => n > 0) ?? 0;
    return round(bytes / 1e12);
  }

  /** Who is told about failures; false when the files do not say. */
  private notifications(): boolean {
    const { config, setup, t } = this;
    const n = setup.notifications;
    if (!n) return false;
    const to = { step: 'operations', field: 'notifications.channel' } as const;
    const mail = z.email().safeParse(n.mailto[0]);
    const further = n.mailto.slice(1, 10).filter((x) => z.email().safeParse(x).success);
    const server = MailServerSchema.safeParse(n.smtpServer);
    const url = GotifyUrlSchema.safeParse(n.gotifyUrl);
    config.notifications = withChannels(
      {
        ...config.notifications,
        mailto: mail.success ? mail.data : '',
        ...(further.length > 0 ? { mailtoMore: further } : {}),
        smtpServer: server.success ? server.data : '',
        gotifyUrl: url.success ? url.data : '',
        updates: n.channels.length > 0 ? n.updates : config.notifications.updates,
      },
      n.channels,
    );
    const { smtpServer, gotifyUrl } = config.notifications;
    const what = n.channels.map((c) =>
      c === 'smtp'
        ? t.byMail(n.mailto[0] ?? n.users[0] ?? '?', smtpServer || n.smtpServer || '?')
        : c === 'gotify'
          ? `Gotify${gotifyUrl ? ` (${gotifyUrl})` : ''}`
          : 'Webhook',
    );
    if (what.length > 0) this.add('found', 'cluster', t.notifications(what.join(' + ')), to);
    else this.add('found', 'cluster', t.notificationsNone, to);
    if (n.channels.includes('smtp') && !mail.success)
      this.add('missing', 'cluster', t.mailUser(n.users.join(', ') || '?'), {
        step: 'operations',
        field: 'notifications.mailto',
      });
    if (further.length > 0) this.add('found', 'cluster', t.mailMore(further.join(', ')), to);
    if (n.channels.length > 0 && !n.failures) this.add('unclear', 'cluster', t.noFailures, to);
    if (n.sendmail.length > 0)
      this.add('unclear', 'cluster', t.sendmail(n.sendmail.join(', ')), to);
    for (const why of ['second', 'unused'] as const) {
      const names = n.others.filter((o) => o.why === why).map((o) => `${o.name} (${o.kind})`);
      if (names.length > 0)
        this.add('unclear', 'cluster', t.otherTargets[why](names.join(', ')), to);
    }
    return true;
  }

  /**
   * Plans a UPS only when every server shuts down with it, as the documents promise that; true
   * when it does.
   */
  private ups(): boolean {
    const { config, setup, t } = this;
    const to = { step: 'backup', field: 'power.ups' } as const;
    const told = setup.servers.flatMap(({ facts: { host, ups } }) => (ups ? [{ host, ups }] : []));
    const usb = told.filter((s) => s.ups.usb.length > 0);
    const heard = told.filter((s) => hearsUps(s.ups) && !upsProblem(s.ups));
    if (usb.length === 0 && heard.length === 0) return false;
    const names = [
      ...new Set(
        usb.length > 0
          ? usb.map((s) => `${s.ups.usb.join(', ')} (${s.host})`)
          : heard.flatMap((s) => s.ups.monitors.map((m) => m.name)),
      ),
    ].join(', ');
    if (heard.length < this.nodes.length) {
      this.add('unclear', 'cluster', t.upsPartly(names), to);
      return false;
    }
    config.power.ups = 'one';
    config.power.connection = usb.length > 0 ? 'usb' : 'network';
    this.add('found', 'cluster', t.ups(names), to);
    const first = this.nodes[0]!.name;
    if (usb.length > 0 && !usb.some((s) => s.host === first))
      this.add('unclear', 'cluster', t.upsServer(first, usb.map((s) => s.host).join(', ')), to);
    const runtime = { step: 'backup', field: 'power.runtimeMin' } as const;
    // The shortest answer: every server hears of its own.
    const [least] = told
      .flatMap((s) =>
        s.ups.monitors.flatMap((m) => (m.minutes ? [{ ...m, minutes: m.minutes }] : [])),
      )
      .sort((a, b) => a.minutes - b.minutes);
    if (least) {
      config.power.runtimeMin = Math.min(480, Math.max(1, Math.floor(least.minutes)));
      // At the load it has now, which is not the full one of the design.
      this.add('unclear', 'cluster', t.upsLasts(config.power.runtimeMin, least.load ?? null), runtime); // prettier-ignore
    } else this.add('missing', 'cluster', t.upsRuntime, runtime);
    return true;
  }

  // ------------------------------------------------------------------- cluster

  /** By name; by address when only that order counts up, as the plan's addresses do. */
  private order() {
    const nodes = this.setup.nodes
      .map((n) => {
        const setup = this.setup.servers.find((s) => s.facts.host === n.name);
        return { name: n.name, ip: ipOf(setup?.facts.management?.cidr ?? n.ip), setup };
      })
      .sort((a, b) => natural(a.name, b.name));
    const countsUp = (list: typeof nodes) =>
      list.every((n, i) => isIp(n.ip) && ipToInt(n.ip) === ipToInt(list[0]!.ip) + i);
    if (countsUp(nodes) || !nodes.every((n) => isIp(n.ip))) return nodes;
    const byIp = [...nodes].sort((a, b) => ipToInt(a.ip) - ipToInt(b.ip));
    return countsUp(byIp) ? byIp : nodes;
  }

  private cluster() {
    const { config, setup, t } = this;
    const count = this.nodes.length;
    const name = setup.name || this.nodes[0]!.name;
    config.meta.name = name.slice(0, 80);
    config.meta.mode = 'existing';
    config.meta.running = true;
    config.install.done = true;
    const clustered = setup.name !== '' && count > 1;
    config.cluster.deployment = clustered ? 'cluster' : 'standalone';
    config.cluster.nodeCount = clustered ? count : 1;
    const to = { step: 'servers', field: 'cluster.nodeCount' } as const;
    const names = this.nodes.map((n) => n.name).join(', ');
    if (!clustered) this.add('found', 'cluster', t.standalone(name), to);
    else {
      this.add('found', 'cluster', t.cluster(setup.name, count, names), to);
      if (ClusterSchema.shape.clusterName.safeParse(setup.name).success)
        config.cluster.clusterName = setup.name;
      else
        this.add('unclear', 'cluster', t.clusterName(setup.name, config.cluster.clusterName), {
          step: 'cluster',
          field: 'cluster.nodeCount',
        });
    }
    const unread = this.nodes.filter((n) => !n.setup).map((n) => n.name);
    if (unread.length > 0) this.add('missing', 'cluster', t.unread(unread.join(', ')));

    const zone = this.ref.timezone;
    if (InstallSchema.shape.timezone.safeParse(zone).success)
      config.install.timezone = installerZone(zone) ?? zone;
    config.install.country = countryOf(config.install.timezone) ?? config.install.country;

    const qTo = { step: 'cluster', field: 'cluster.qdevice' } as const;
    config.cluster.qdevice = 'none';
    if (setup.qdevice !== null) {
      config.cluster.qdevice = 'available';
      if (isIp(setup.qdevice)) {
        config.cluster.qdeviceAddress = setup.qdevice;
        this.add('found', 'cluster', t.qdevice(setup.qdevice), qTo);
      } else
        this.add('unclear', 'cluster', t.qdeviceName(setup.qdevice || '?'), {
          step: 'network',
          field: 'network.addressing.devices',
        });
    } else if (clustered) this.add('found', 'cluster', t.noQdevice, qTo);

    const ha = setup.ha.size;
    config.cluster.haRequired = clustered && ha > 0;
    if (clustered)
      this.add('found', 'cluster', ha > 0 ? t.ha(ha) : t.noHa, {
        step: 'cluster',
        field: 'cluster.haRequired',
      });
  }

  private servers() {
    const { t } = this;
    const known: Record<string, ServerSetup['facts']> = {};
    // The Ceph disks come from its OSDs, not from disks that are still free.
    this.config.storage.primary = 'zfs-replication';
    let config = this.config;
    const ports = nicSummary(groupsOf(this.ref), 'en');
    const otherPorts: number[] = [];
    const versions = new Set<string>();
    this.nodes.forEach((n, i) => {
      if (!n.setup) return;
      const node = i + 1;
      const { facts } = n.setup;
      const same = nicSummary(groupsOf(n.setup), 'en') === ports;
      if (!same) otherPorts.push(node);
      known[node] = facts;
      versions.add(facts.pveVersion);
      config = applyServer(
        config,
        node,
        same ? facts : { ...facts, nics: this.ref.facts.nics },
        known,
      );
    });
    // Taken over where the design can have it; else nobody would know that it is only a suggestion.
    const { dns } = this.ref.facts;
    if (dns && dns !== config.network.addressing.dnsServer)
      this.add('unclear', 'network', t.dnsOwn(dns, config.network.addressing.dnsServer), { step: 'network', field: 'network.addressing.dnsServer' }); // prettier-ignore
    // Servers differ in their number: the first one's address sets the count.
    const first = applyServer(config, this.refNode, this.ref.facts, known);
    config.network.addressing = {
      ...config.network.addressing,
      firstHostId: first.network.addressing.firstHostId,
      gateway: first.network.addressing.gateway,
      dnsServer: first.network.addressing.dnsServer,
      ...this.time(),
      vlans: first.network.addressing.vlans,
    };
    this.nodes.forEach((n, i) => {
      const host = n.name.toLowerCase();
      if (hostName(config, i + 1) === host) return;
      if (HostLabelSchema.safeParse(host).success) config.network.naming.own[String(i + 1)] = host;
      else
        this.add('unclear', 'cluster', t.hostName(n.name, hostName(config, i + 1)), {
          step: 'network',
          field: 'network.naming.pattern',
        });
    });
    Object.assign(this.config, config);
    this.project.servers = known;
    // Each server with other ports than the first one keeps its own.
    for (const node of otherPorts) {
      const groups = inventoryNicGroups(known[node]!);
      if (groups.length === 0) continue;
      const { network } = this.config;
      network.nodePorts = { ...network.nodePorts, [String(node)]: { nicGroups: groups } };
      delete network.nodeNicNames?.[String(node)];
    }

    const c = this.config.cluster.compute;
    // The hardware most servers have is the plan's; the others keep their own.
    const hardware = Object.entries(known).flatMap(([node, f]) =>
      f.cpu?.sockets && f.memGib ? [{ node, own: hardwareOf(f.cpu, f.memGib) }] : [],
    );
    const shared = most(hardware, (h) => JSON.stringify(h.own));
    if (shared) {
      Object.assign(c, shared.own);
      const others = hardware.filter((h) => JSON.stringify(h.own) !== JSON.stringify(shared.own));
      if (others.length > 0) c.nodes = Object.fromEntries(others.map((h) => [h.node, h.own]));
    }
    const cores = c.coresPerSocket * c.socketsPerNode;
    const computeTo = { step: 'cluster', field: 'cluster.compute.coresPerSocket' } as const;
    if (cores > 0)
      this.add(
        'found',
        'cluster',
        t.compute(
          byServer(this.config, (node) => {
            const own = nodeCompute(this.config, node);
            return t.hardware(own.cores, own.ramPerNodeGb);
          }),
        ),
        computeTo,
      );
    this.add('found', 'cluster', t.version([...versions].join(', ')));
    if (versions.size > 1) this.add('unclear', 'cluster', t.versions([...versions].join(', ')));
    const portsTo = { step: 'network', field: 'network.nicGroups' } as const;
    this.add(
      'found',
      'network',
      t.ports(
        byServer(this.config, (node) =>
          nicSummary(configForNode(this.config, node).network.nicGroups, this.locale),
        ),
      ),
      portsTo,
    );
  }

  // ------------------------------------------------------------------- storage

  private storage() {
    const { config, setup, t } = this;
    const { storage } = config;
    const to = { step: 'storage', field: 'storage.primary' } as const;
    const extraTo = { step: 'storage', field: 'storage.extra' } as const;
    const used = new Map<string, number>();
    for (const g of setup.guests?.values() ?? [])
      for (const id of new Set(g.disks.map((d) => d.storage)))
        if (id) used.set(id, (used.get(id) ?? 0) + 1);

    const disks = setup.storages
      .filter(holdsDisks)
      .map((s) => ({ s, kind: kindOf(s), guests: used.get(s.id) ?? 0 }))
      .sort(
        (a, b) => b.guests - a.guests || rank(a.kind) - rank(b.kind) || natural(a.s.id, b.s.id),
      );
    const main = disks.find((d) => d.kind && MAIN_KINDS.includes(d.kind));
    if (!main) {
      storage.primary = 'zfs-replication';
      storage.zfs.place = 'system';
      this.add(
        'unclear',
        'storage',
        disks.length > 0
          ? t.noMain(disks.map((d) => `${d.s.id} (${d.s.type})`).join(', '))
          : t.noStorage,
        to,
      );
    } else {
      const { s } = main;
      const kind = main.kind as ExtraKind;
      const plain = kind === 'local-lvm' || kind === 'local-dir';
      storage.primary = plain ? 'local' : kind === 'local-zfs' ? 'zfs-replication' : kind;
      if (StorageIdSchema.safeParse(s.id).success)
        storage.mainName = { primary: storage.primary, id: s.id };
      const holds = STORAGE_CONTENTS.filter(
        (c) => contentOf(s).includes(c) && CONTENT_BY_KIND[kind].includes(c),
      );
      // Only said where it is not what the design gives it anyway.
      if (holds.includes('images') && holds.join() !== 'images,rootdir')
        storage.mainContent = holds;
      this.add('found', 'storage', t.main(t.kinds[kind], s.id), to);
      const { nodes } = this.nodesOf(s);
      if (nodes && kind.startsWith('local')) storage.mainNodes = nodes;
      if (kind === 'ceph') this.ceph(s);
      else if (kind === 'local-zfs') this.zfs(s);
      else if (plain) {
        storage.local = {
          type: kind === 'local-dir' ? 'dir' : 'lvm-thin',
          place: SYSTEM_IDS.includes(s.id) ? 'system' : 'own',
          sizeTb: this.sizeOf(s.id),
        };
        const size = storage.local.sizeTb;
        this.add(
          size > 0 ? 'found' : 'missing',
          'storage',
          size > 0 ? t.size(s.id, size) : t.localSize,
          {
            step: 'storage',
            field: 'storage.local.sizeTb',
          },
        );
      } else if (kind === 'shared-file') {
        storage.sharedFileProtocol = s.type === 'cifs' ? 'smb' : 'nfs';
        storage.sharedAddresses = this.addressesOf(s);
      } else {
        const san = this.san();
        storage.sharedBlockProtocol = san.protocol;
        storage.sharedAddresses = san.addresses;
        if (setup.multipathPaths > 0) storage.multipathPaths = Math.min(8, setup.multipathPaths);
        this.add(
          san.sure ? 'found' : 'unclear',
          'storage',
          san.sure ? t.san(san.label) : t.sanProtocol,
          to,
        );
      }
    }

    const boot = this.ref.facts.bootDisk;
    // Which disk it is, the files do not say for sure.
    config.storage.bootDiskGb = 0;
    if (boot)
      this.add('found', 'storage', t.boot(MESSAGES[this.locale].engine.inventory.bootDisks[boot]), {
        step: 'storage',
        field: 'storage.bootDisk',
      });
    else this.notRead.push('read.boot-disk');

    for (const s of setup.storages)
      if (s.props.nodes && kindOf(s)?.startsWith('local'))
        this.add(
          'found',
          'storage',
          t.onlyOn(
            s.id,
            s.props.nodes
              .split(',')
              .map((h) => h.trim())
              .sort(natural)
              .join(', '),
          ),
        );

    const taken: string[] = [];
    for (const s of setup.storages) {
      if (s === main?.s || s.type === 'pbs' || s.type === 'iscsi') continue;
      const guests = used.get(s.id) ?? 0;
      const system = SYSTEM_IDS.includes(s.id);
      // The installer's own storage: only of interest when guests are on it.
      if (system && guests === 0) continue;
      const kind = kindOf(s);
      const content = kind
        ? STORAGE_CONTENTS.filter(
            (c): c is StorageContent =>
              contentOf(s).includes(c) && CONTENT_BY_KIND[kind].includes(c),
          )
        : [];
      const local = kind?.startsWith('local') === true;
      const onBoot = system && local && content.length > 0;
      if (system && main && (!onBoot || storage.extra.length >= MAX_EXTRA_STORAGES)) {
        this.add('unclear', 'storage', t.systemStorage(s.id, guests), extraTo);
      } else if (kind === 'ceph' && storage.primary === 'ceph') {
        this.add('unclear', 'storage', t.secondCeph(s.id), extraTo);
      } else if (
        kind === null ||
        content.length === 0 ||
        !StorageIdSchema.safeParse(s.id).success ||
        (reservedIds(config).includes(s.id) && !onBoot) ||
        storage.extra.length >= MAX_EXTRA_STORAGES
      ) {
        if (!system) this.add('unclear', 'storage', t.otherStorage(s.id, s.type), extraTo);
      } else {
        const san = kind === 'shared-block' ? this.san() : null;
        const entry: ExtraStorage = {
          id: s.id,
          kind,
          fileProtocol: s.type === 'cifs' ? 'smb' : 'nfs',
          blockProtocol: san?.protocol ?? 'iscsi',
          sanPortSpeed: '32G',
          multipathPaths: Math.min(8, setup.multipathPaths || 2),
          content,
          room: 'a',
          addresses: kind === 'shared-file' ? this.addressesOf(s) : (san?.addresses ?? []),
          ...(local ? this.nodesOf(s) : {}),
          ...(onBoot ? { place: 'system' as const } : {}),
          ...(!local && kind !== 'ceph' && this.sizeOf(s.id) > 0
            ? { sizeTb: this.sizeOf(s.id) }
            : {}),
        };
        storage.extra.push(entry);
        taken.push(`${s.id} (${t.kinds[kind]})`);
        if (kind === 'ceph') this.ceph(s);
      }
    }
    if (taken.length > 0) this.add('found', 'storage', t.extra(taken.join(', ')), extraTo);
    const pools = new Map<string, string[]>();
    for (const s of setup.servers)
      for (const p of s.pools)
        if (
          p.name !== 'rpool' &&
          !setup.storages.some(
            (x) => x.type === 'zfspool' && (x.props.pool ?? '').split('/')[0] === p.name,
          )
        )
          pools.set(p.name, [...(pools.get(p.name) ?? []), s.facts.host]);
    if (pools.size > 0)
      this.add(
        'unclear',
        'storage',
        t.otherPools([...pools].map(([name, hosts]) => `${name} (${hosts.join(', ')})`).join(', ')),
      );
    if (storage.primary === 'shared-block' || storage.primary === 'shared-file') {
      const id = mainStorageId(config);
      const size = this.sizeOf(id);
      if (size > 0) storage.sharedCapacityTb = size;
      this.add(
        size > 0 ? 'found' : 'missing',
        'storage',
        size > 0 ? t.size(id, size) : t.sharedCapacity,
        { step: 'storage', field: 'storage.sharedCapacityTb' },
      );
    }
    // Last, as it needs every storage with its servers: what disks are really in each of them.
    const read = Object.fromEntries(
      this.nodes.flatMap((n, k) => (n.setup ? [[String(k + 1), n.setup.facts]] : [])),
    );
    config.storage = withRealDisks(config, read).storage;
  }

  /** The servers a storage is limited to, when that is not all of them. */
  private nodesOf(s: Section): { nodes?: number[] } {
    const hosts = (s.props.nodes ?? '').split(',').map((h) => h.trim());
    const nodes = this.nodes.flatMap((n, i) => (hosts.includes(n.name) ? [i + 1] : []));
    return nodes.length > 0 && nodes.length < this.nodes.length ? { nodes } : {};
  }

  /** A NAS by its address; by name it stays open. */
  private addressesOf(s: Section): string[] {
    const server = s.props.server ?? '';
    const ip = isIp(server) ? server : (this.ref.hosts.get(server) ?? '');
    if (!ip)
      this.add('unclear', 'storage', this.t.addressByName(s.id, server || '?'), {
        step: 'network',
        field: 'network.addressing.devices',
      });
    return ip ? [ip] : [];
  }

  private san() {
    const portals = this.setup.storages
      .filter((s) => s.type === 'iscsi')
      .map((s) => (s.props.portal ?? '').split(':')[0]!)
      .filter(isIp);
    const transports = new Set(this.ref.facts.disks.map((d) => d.transport));
    const protocol: 'iscsi' | 'fc' | null =
      portals.length > 0 || transports.has('iscsi') ? 'iscsi' : transports.has('fc') ? 'fc' : null;
    return {
      protocol: protocol ?? ('iscsi' as const),
      label: protocol === 'fc' ? 'Fibre Channel' : 'iSCSI',
      sure: protocol !== null,
      addresses: [...new Set(portals)].slice(0, 16),
    };
  }

  /** A disk size as printed on the drive: that of a real disk when one is close. */
  private nominalTb(tb: number): number {
    const real = this.setup.servers
      .flatMap((s) => s.facts.disks.map((d) => d.sizeBytes / 1e12))
      .filter((d) => Math.abs(d - tb) <= tb * 0.04)
      .sort((a, b) => Math.abs(a - tb) - Math.abs(b - tb))[0];
    return Math.min(100, Math.max(0.1, round(real ?? tb)));
  }

  private ceph(s: Section) {
    const { config, setup, t } = this;
    const c = config.storage.ceph;
    // `pool` is only written where it is not the usual one, `rbd`.
    const called = CephSchema.shape.pool.safeParse(s.props.pool ?? 'rbd');
    if (called.success && called.data && called.data !== s.id) c.pool = called.data;
    const to = { step: 'storage', field: 'storage.ceph.osdsPerNode' } as const;
    const osds = setup.ceph?.osds ?? [];
    const layoutOf = (host: string): { layout: OsdLayout; mixed: boolean } | null => {
      const own = osds.filter((o) => o.host === host);
      if (own.length === 0) return null;
      const size = most(
        own.map((o) => this.nominalTb(o.sizeTb)),
        String,
      )!;
      const media = most(
        own.map((o) => o.media),
        String,
      ) as CephMedia;
      return {
        layout: {
          osdsPerNode: Math.min(MAX_OSDS_PER_NODE, own.length),
          osdSizeTb: size,
          media,
        },
        mixed: own.some((o) => this.nominalTb(o.sizeTb) !== size || o.media !== media),
      };
    };
    const layouts = this.nodes.map((n) => layoutOf(n.name));
    const key = (l: OsdLayout) => `${l.osdsPerNode}/${l.osdSizeTb}/${l.media}`;
    const usual = most(
      layouts.flatMap((l) => (l ? [l.layout] : [])),
      key,
    );
    if (!usual) this.add('unclear', 'storage', t.noOsds, to);
    else {
      Object.assign(c, usual);
      const differ = Object.fromEntries(
        layouts.flatMap((l, i) =>
          l && key(l.layout) !== key(usual) ? [[String(i + 1), l.layout]] : [],
        ),
      );
      if (Object.keys(differ).length > 0) c.nodes = differ;
      this.add(
        'found',
        'storage',
        t.osds(
          osds.length,
          Object.keys(differ).length > 0
            ? layouts.map((l) => l?.layout.osdsPerNode ?? 0).join('/')
            : String(usual.osdsPerNode),
          this.num(usual.osdSizeTb),
          t.media[usual.media],
        ),
        to,
      );
      if (layouts.some((l) => l?.mixed)) this.add('unclear', 'storage', t.mixedOsds, to);
      const without = this.nodes.filter((_, i) => !layouts[i]).map((n) => n.name);
      if (without.length > 0) this.add('unclear', 'storage', t.withoutOsds(without.join(', ')), to);
    }
    // Without an answer the older one: a new server can go up from it, but not back down.
    c.release = 'squid';
    config.storage = withCephRelease(
      config,
      Object.fromEntries(setup.servers.map((x, i) => [String(i + 1), x.facts])),
    ).storage;
    const name = s.props.pool ?? 'rbd';
    const pool = setup.ceph?.pools.find((p) => p.name === name);
    const sizeTo = { step: 'storage', field: 'storage.ceph.replicas' } as const;
    if (pool?.size === 2 || pool?.size === 3) {
      c.replicas = pool.size;
      this.add('found', 'storage', t.replicas(name, pool.size), sizeTo);
    } else
      this.add(pool ? 'unclear' : 'missing', 'storage', t.replicasOther(name, c.replicas), sizeTo);
    const names = this.ref.facts.cephCluster?.mons;
    const mons = (names ?? [])
      .map((m) => this.nodes.findIndex((n) => n.name === m) + 1)
      .filter((n) => n > 0)
      .sort((a, b) => a - b);
    // The plan means the first three.
    if (mons.length > 0 && mons.join() !== [1, 2, 3].slice(0, this.nodes.length).join()) {
      c.mons = mons;
      this.add('found', 'storage', t.monitors(names!.join(', ')), to);
    }
    const stored = round(pool?.storedTb ?? 0, 1);
    if (stored > 0) {
      c.plannedDataTb = stored;
      this.add('found', 'storage', t.stored(this.num(stored)), {
        step: 'storage',
        field: 'storage.ceph.plannedDataTb',
      });
    }
  }

  private zfs(s: Section) {
    const { t } = this;
    const { zfs } = this.config.storage;
    const jobs = this.ref.facts.replication;
    if (this.nodes.length > 1) {
      if (!jobs) this.notRead.push('read.replication');
      else {
        zfs.replicated = jobs.length > 0;
        this.add(
          'found',
          'storage',
          jobs.length > 0 ? t.replicated(jobs.length) : t.notReplicated,
          { step: 'storage', field: 'storage.primary' },
        );
      }
    }
    const name = (s.props.pool ?? '').split('/')[0]!;
    const pool = this.ref.pools.find((p) => p.name === name);
    const tb = pool && pool.diskBytes > 0 ? this.nominalTb(pool.diskBytes / 1e12) : 0;
    const to = { step: 'storage', field: 'storage.zfs.place' } as const;
    if (name === 'rpool') {
      zfs.place = 'system';
      zfs.systemDiskTb = tb;
      this.add('found', 'storage', t.zfsSystem, to);
      return;
    }
    zfs.place = 'own';
    if (!pool || pool.layout === 'other' || pool.disks < 2 || tb === 0) {
      this.add('unclear', 'storage', t.zfsUnclear(name), to);
      return;
    }
    zfs.layout = pool.layout;
    zfs.disksPerNode = Math.min(MAX_OSDS_PER_NODE, pool.disks);
    zfs.diskSizeTb = tb;
    const disk = this.ref.facts.disks.find((d) => round(d.sizeBytes / 1e12) === tb);
    if (disk) zfs.media = disk.transport === 'nvme' ? 'nvme' : disk.rotational ? 'hdd' : 'ssd';
    this.add(
      'found',
      'storage',
      t.zfsPool(name, zfs.disksPerNode, this.num(tb), t.layouts[pool.layout]),
      to,
    );
  }

  /** The time servers any of them asks; those that differ are named. */
  private time(): { timeServers?: string[] } {
    const { t } = this;
    const to = { step: 'network', field: 'network.addressing.timeServers' } as const;
    const read = this.nodes.flatMap((n) => (n.setup?.facts.timeServers ? [n.setup.facts] : []));
    const all = [...new Set(read.flatMap(timeServersOf))];
    if (read.length === 0) return {};
    if (all.length === 0) {
      this.add('found', 'network', t.timeDebian, to);
      return {};
    }
    const alike = read.every((f) => all.every((x) => timeServersOf(f).includes(x)));
    this.add(alike ? 'found' : 'unclear', 'network', (alike ? t.time : t.timeDiffers)(all.join(', ')), to); // prettier-ignore
    return { timeServers: all.slice(0, MAX_TIME_SERVERS) };
  }

  // ------------------------------------------------------------------- network

  private network() {
    const { config, setup, ref, t } = this;
    const { network } = config;
    const { vlans } = network.addressing;
    const links = [...ref.ifaces.values()];
    const clustered = config.cluster.deployment === 'cluster';
    const to = { step: 'network', field: 'network.addressing.networks' } as const;
    /** Roles whose network the cluster has, with that network. */
    const real = new Map<TrafficRole, { subnet: string; iface: string }>();

    const set = (role: TrafficRole, subnet: string): boolean => {
      const at = ifaceIn(ref, subnet);
      if (!at) {
        this.add('unclear', 'network', t.notOnServer(t.roles[role], subnet, ref.facts.host), to);
        vlans[role] = { id: vlans[role].id, subnet: networkCidr(subnet) };
        return false;
      }
      const carrier = carrierOf(ref.ifaces, at.iface.name);
      const cidr = networkCidr(at.address);
      vlans[role] = { id: carrier?.vlan ?? null, subnet: cidr };
      real.set(role, { subnet: cidr, iface: at.iface.name });
      this.add(
        'found',
        'network',
        t.network(t.roles[role], cidr, at.iface.name, vlans[role].id),
        to,
      );
      return true;
    };
    /** A role without a network of its own uses that of another one. */
    const share = (role: TrafficRole, other: TrafficRole) => {
      vlans[role] = { ...vlans[other] };
      const r = real.get(other);
      if (r) real.set(role, r);
    };

    // Management
    const mgmt = ref.facts.management;
    if (mgmt) set('management', networkCidr(mgmt.cidr));
    else this.add('missing', 'network', t.noManagement, to);

    // Corosync
    if (clustered) {
      const ring = setup.rings.find((r) => r.node === ref.facts.host)?.addresses ?? [];
      const ips = ring.map((a) => (isIp(a) ? a : (ref.hosts.get(a) ?? '')));
      const subnetOf = (ip: string) => {
        for (const i of links) for (const a of i.addrs) if (ipOf(a) === ip) return networkCidr(a);
        return null;
      };
      const nets = ips.map(subnetOf);
      if (nets[0]) set('corosync0', nets[0]);
      else {
        share('corosync0', 'management');
        this.add(setup.rings.length > 0 ? 'unclear' : 'missing', 'network', t.corosyncUnknown, to);
      }
      if (nets[1]) set('corosync1', nets[1]);
      else {
        // Two names without a known network stay two links.
        if (ring.length === 1) {
          network.oneCorosyncLink = true;
          this.add('found', 'network', t.oneCorosync, to);
        } else share('corosync1', 'corosync0');
      }
      if (ring.length > 2) this.add('unclear', 'network', t.moreCorosync(ring.length));
    }

    // Storage networks
    const ceph =
      config.storage.primary === 'ceph' || config.storage.extra.some((e) => e.kind === 'ceph');
    if (ceph) {
      const net = setup.ceph?.publicNet ?? '';
      if (net) {
        set('cephPublic', net);
        const inner = setup.ceph!.clusterNet;
        if (inner && inner !== net) set('cephCluster', inner);
        else share('cephCluster', 'cephPublic');
      } else this.add('missing', 'network', t.noCephNetwork, to);
    }
    const shared = [
      ...config.storage.sharedAddresses,
      ...config.storage.extra.flatMap((e) => e.addresses),
    ].filter((a) => a !== '');
    const direct = shared.map((ip) => ifaceIn(ref, `${ip}/32`)?.address ?? this.netOf(ip));
    const storageNet = direct.find((n) => n !== null);
    if (storageNet) set('storage', networkCidr(storageNet));
    else if (shared.length > 0)
      this.add('unclear', 'network', t.storageRouted(shared.join(', ')), to);
    // A SAN whose portals are in two networks of the servers has one for each path.
    const paths = pathedSans(config).flatMap((s) =>
      s.addresses.flatMap((a) => this.netOf(a) ?? []),
    );
    const sanNets = [...new Set(paths.map(networkCidr))];
    const first = real.get('storage')?.subnet;
    const second = sanNets.find((n) => n !== first);
    if (first && sanNets.includes(first) && second && set('storage2', second))
      config.storage.twoNetworks = true;

    // Migration
    const storageRole: TrafficRole | null = ceph
      ? 'cephPublic'
      : real.has('storage')
        ? 'storage'
        : null;
    if (clustered) {
      if (setup.migration) set('migration', setup.migration);
      else {
        share('migration', storageRole ?? 'management');
        this.add('unclear', 'network', storageRole ? t.migrationMoved : t.migrationManagement, to);
      }
    }

    // The backup server's network
    const pbs = setup.storages.find((s) => s.type === 'pbs')?.props.server ?? '';
    const pbsNet = isIp(pbs) ? this.netOf(pbs) : null;
    if (pbsNet) vlans.backup = this.vlanOf(networkCidr(pbsNet));
    else share('backup', 'management');

    // Guests
    const bridge = this.guestNetwork();
    this.bridges(bridge);

    // Switches and ports
    const bonds = links.filter((i) => i.kind === 'bond');
    const tagged = links.some((i) => i.kind === 'vlan' || i.vlanAware);
    network.switch.vlan8021q = tagged || Object.values(vlans).some((v) => v.id !== null);
    network.switch.lacp8023ad = bonds.some((b) => b.bondMode === '802.3ad');
    // A neighbour without a name is one switch, as far as anybody can tell; a server is none.
    const seen = this.nodes.flatMap((n, i) =>
      (n.setup ? this.switchesOf(n.setup) : []).map((s) => ({ ...s, node: i + 1, host: n.name })),
    );
    const switches = [...new Set(seen.map((s) => s.name))].sort(natural);
    network.switch.redundantSwitches = switches.length !== 1 && network.switch.redundantSwitches;
    const switchTo = { step: 'network', field: 'network.switch.redundantSwitches' } as const;
    if (switches.length > 0) this.add('found', 'network', t.switches(switches.length), switchTo);
    else this.add('missing', 'network', t.switchesUnknown, switchTo);
    config.backup.features.vlanAwareBridges = ref.ifaces.get(bridge)?.vlanAware ?? false;

    const carrier = (role: TrafficRole) => {
      const r = real.get(role);
      return r ? carrierOf(ref.ifaces, r.iface) : null;
    };
    const storageCarrier = storageRole ? carrier(storageRole) : carrier('migration');
    // The card can do more than the network on it: what counts is the smaller one (round 28).
    const at = real.get(storageRole ?? 'migration')?.iface;
    const mtu = Math.min(storageCarrier?.link.mtu ?? 1500, (at && ref.ifaces.get(at)?.mtu) || 9000);
    const jumbo = mtu >= 9000;
    network.jumboFramesStorage = jumbo;
    if (storageRole)
      this.add(
        'found',
        'network',
        t.mtu(MESSAGES[this.locale].common.labels.trafficRole[storageRole], mtu),
        {
          step: 'network',
          field: 'network.jumboFramesStorage',
        },
      );
    this.ports(
      bridge,
      storageRole ?? 'migration',
      new Map([...real].map(([k, v]) => [k, v.subnet])),
    );
    this.hostIds(new Map([...real].map(([k, v]) => [k, v.subnet])));
    this.switchNames(seen, switches.filter(Boolean));
    // Where lldpd runs on every server, the design has it too.
    if (this.nodes.every((n) => n.setup?.facts.live.neighbours)) network.lldp = true;
    network.oob.placement = 'none';
    this.add('missing', 'cluster', t.rooms, { step: 'cluster', field: 'rooms.servers' });
  }

  /** The network of the reference server an address is in, as the server's address there. */
  private netOf(ip: string): string | null {
    for (const i of this.ref.ifaces.values())
      for (const a of i.addrs) if (Number(a.split('/')[1]) < 32 && containsIp(a, ip)) return a;
    return null;
  }

  private vlanOf(subnet: string): Vlan {
    const at = ifaceIn(this.ref, subnet);
    return { id: at ? (carrierOf(this.ref.ifaces, at.iface.name)?.vlan ?? null) : null, subnet };
  }

  /** What guests are connected to; returns the bridge (or the zone's bridge). */
  private guestNetwork(): string {
    const { config, setup, ref, t } = this;
    const { network } = config;
    const zoneBridge = this.sdn();
    if (zoneBridge !== null) {
      // VMs on the bridge itself, in a VLAN no VNet has: the switches need that one as well.
      const used = Object.entries(network.addressing.vlans).flatMap(([role, v]) => (role === 'vm' ? [] : (v.id ?? []))); // prettier-ignore
      this.furtherVlans(zoneBridge, new Set([...used, ...(network.sdn.zoneType === 'vlan' ? network.sdn.vnets.map((v) => v.tag) : [])])); // prettier-ignore
      return zoneBridge;
    }
    network.stack = 'linux';
    const to = { step: 'network', field: 'network.addressing.networks' } as const;
    const nets = [...(setup.guests?.values() ?? [])].flatMap((g) => g.nets.slice(0, 1));
    const wire = (n: (typeof nets)[number]) =>
      n.tag ?? carrierOf(ref.ifaces, n.bridge)?.vlan ?? null;
    const key = (n: (typeof nets)[number]) => `${n.bridge}/${n.tag ?? ''}`;
    const all = new Map(nets.filter((n) => n.bridge).map((n) => [key(n), n]));
    const main = most(
      nets.filter((n) => n.bridge),
      key,
    );
    const mgmtIface = ref.facts.management?.iface ?? '';
    const bridge =
      main?.bridge ??
      (ref.ifaces.get(mgmtIface)?.kind === 'bridge' ? mgmtIface : undefined) ??
      [...ref.ifaces.values()].find((i) => i.kind === 'bridge')?.name ??
      'vmbr0';
    const { vlans } = network.addressing;
    const tag = main ? wire(main) : null;
    const known = nets
      .filter((n) => main && key(n) === key(main))
      .flatMap((n) => (guestAddress(n.address) ? [networkCidr(n.address)] : []));
    const onHost = ref.ifaces.get(bridge)?.addrs[0];
    const subnet =
      most(known, String) ?? (onHost && (main?.tag ?? null) === null ? networkCidr(onHost) : null);
    vlans.vm = { id: tag, subnet: subnet ?? vlans.vm.subnet };
    if (main) this.add('found', 'network', t.guestNetwork(bridge, tag), to);
    if (!main && setup.guests === null) this.add('missing', 'network', t.guestNetworkOld, to);
    if (!subnet) this.add('missing', 'network', t.guestSubnet(vlans.vm.subnet), to);
    // Every other VLAN on that bridge is a network of its own, or it would be missing on the switches.
    const planned = new Set([
      ...Object.entries(vlans).flatMap(([role, v]) => (role === 'vm' ? [] : (v.id ?? []))),
      ...(tag === null ? [] : [tag]),
    ]);
    const further = this.furtherVlans(bridge, planned);
    const others = [...all.values()].filter(
      (n) => key(n) !== key(main!) && !(n.bridge === bridge && n.tag && further.includes(n.tag)),
    );
    if (others.length > 0)
      this.add(
        'unclear',
        'network',
        t.guestNetworks(
          others.map((n) => netLabel(n.bridge, n.tag)).join(', '),
          netLabel(main!.bridge, main!.tag),
        ),
        to,
      );
    return bridge;
  }

  /** Every VLAN guests have on this bridge beside the networks of the plan, as networks of their own. */
  private furtherVlans(bridge: string, planned: ReadonlySet<number>): number[] {
    const { config, setup, t } = this;
    const { network } = config;
    const every = [...(setup.guests?.values() ?? [])].flatMap((g) => g.nets);
    const further = [
      ...new Set(
        every.flatMap((n) => (n.bridge === bridge && n.tag && !planned.has(n.tag) ? [n.tag] : [])),
      ),
    ]
      .sort((a, b) => a - b)
      .slice(0, MAX_GUEST_VLANS);
    if (further.length > 0) {
      network.guestVlans = further.map((vlan) => ({
        ...{ vlan, name: '' },
        subnet:
          most(
            every.flatMap((n) =>
              n.bridge === bridge && n.tag === vlan && guestAddress(n.address)
                ? [networkCidr(n.address)]
                : [],
            ),
            String,
          ) ?? '',
      }));
      this.add('found', 'network', t.guestVlans(further.join(', '), bridge), {
        ...{ step: 'network', field: 'network.guestVlans' },
      });
    }
    return further;
  }

  /** The name of the guests' bridge, and the bridges the plan has no place for. */
  private bridges(main: string) {
    const { setup, t } = this;
    const to = { step: 'network', field: 'network.bridge' } as const;
    const more = { step: 'network', field: 'network.bridges' } as const;
    if (main !== DEFAULT_BRIDGE) {
      const fits = BridgeNameSchema.safeParse(main).success;
      if (fits) this.config.network.bridge = main;
      this.add(fits ? 'found' : 'unclear', 'network', (fits ? t.bridge : t.bridgeName)(main), to);
    }
    const { config } = this;
    const { network } = config;
    const vnets = new Set(setup.vnets.map((v) => v.id));
    // Those of every server, the reference first; on a VLAN interface the plan has no place.
    const found = new Map<string, { fits: boolean; port: string; iface: Iface; subnet: string }>();
    const strange: string[] = [];
    const mgmt = Object.values(network.addressing.vlans).flatMap((v) => v.subnet || []);
    for (const [i, n] of [this.nodes[this.refNode - 1]!, ...this.nodes].entries()) {
      if (!n.setup) continue;
      const node = i === 0 ? this.refNode : i;
      for (const iface of n.setup.ifaces.values()) {
        if (iface.kind !== 'bridge' || iface.name === main || vnets.has(iface.name)) continue;
        const at = carrierOf(n.setup.ifaces, iface.name);
        const address = iface.addrs[0];
        // The plan has this network already, under what uses it.
        const planned = !!address && mgmt.some((net) => containsIp(net, address.split('/')[0]!));
        const subnet = planned ? '' : subnetFrom(address, hostIdOf(config, node));
        if (address && !planned && !subnet) strange.push(`${n.name} ${address} (${iface.name})`);
        const before = found.get(iface.name);
        if (before) {
          if (before.subnet !== subnet) before.subnet = '';
          continue;
        }
        const fits = at?.vlan == null && BridgeNameSchema.safeParse(iface.name).success;
        found.set(iface.name, { fits, port: at?.link.name ?? '', iface, subnet });
      }
    }
    const label = ([name, { port, iface }]: [string, { port: string; iface: Iface }]) =>
      `${name}${port ? ` (${port})` : ''}${iface.note ? ` “${iface.note}”` : ''}`;
    const all = [...found].sort(([a], [b]) => natural(a, b));
    const fit = all.filter(([, b]) => b.fits).slice(0, MAX_MORE_BRIDGES);
    if (fit.length > 0) {
      network.bridges = fit.map(([name, { iface, subnet }]) => ({
        ...{ name, note: iface.note, vlanAware: iface.vlanAware, subnet },
      }));
      this.add('found', 'network', t.moreBridges(fit.map(label).join(', ')), more);
    }
    const left = all.filter((b) => !fit.includes(b));
    if (left.length > 0)
      this.add('unclear', 'network', t.otherBridges(left.map(label).join(', ')), more);
    if (strange.length > 0)
      this.add('unclear', 'network', t.bridgeAddresses([...new Set(strange)].join(', ')), more);
  }

  /** Takes over the SDN zone with the most networks; null without one. */
  private sdn(): string | null {
    const { setup, t } = this;
    const { network } = this.config;
    const to = { step: 'network', field: 'network.stack' } as const;
    const known = (z: Section) => (SDN_ZONE_TYPES as readonly string[]).includes(z.type);
    const of = (z: Section) => setup.vnets.filter((v) => v.props.zone === z.id);
    const zones = setup.zones
      .filter((z) => known(z) && SdnIdSchema.safeParse(z.id).success && of(z).length > 0)
      .sort((a, b) => of(b).length - of(a).length);
    const zone = zones[0];
    if (!zone) {
      if (setup.zones.length > 0)
        this.add(
          'unclear',
          'network',
          t.sdnOther(setup.zones.map((z) => `${z.id} (${z.type})`).join(', ')),
          to,
        );
      return null;
    }
    const left: string[] = setup.vnets.filter((v) => v.props.zone !== zone.id).map((v) => v.id);
    const vnets = of(zone).flatMap((v) => {
      const sub = setup.subnets.find((s) => s.props.vnet === v.id);
      const cidr = /(\d+\.\d+\.\d+\.\d+)[-/](\d+)$/.exec(sub?.id ?? '');
      const parsed = VnetSchema.safeParse({
        id: v.id,
        alias: (v.props.alias ?? '').replace(/[^\w\s().-]/g, '').slice(0, 64),
        tag: Number(v.props.tag) || 1,
        subnet: cidr ? `${cidr[1]}/${cidr[2]}` : '',
        gateway: isIp(sub?.props.gateway ?? '') ? sub!.props.gateway : '',
        snat: sub?.props.snat === '1',
      });
      if (!parsed.success) left.push(v.id);
      return parsed.success ? [parsed.data] : [];
    });
    if (vnets.length === 0) {
      this.add('unclear', 'network', t.sdnOther(`${zone.id} (${zone.type})`), to);
      return null;
    }
    left.push(...vnets.slice(MAX_VNETS).map((v) => v.id));
    network.stack = 'sdn';
    Object.assign(network.sdn, {
      zoneId: zone.id,
      zoneType: zone.type as SdnZoneType,
      vnets: vnets.slice(0, MAX_VNETS),
    });
    const asn = Number(setup.controllers.find((c) => c.type === 'evpn')?.props.asn);
    const vrf = Number(zone.props['vrf-vxlan']);
    if (asn > 0) network.sdn.evpnAsn = asn;
    if (vrf > 0) network.sdn.evpnVrfVni = vrf;
    this.add('found', 'network', t.sdn(zone.id, zone.type, vnets.map((v) => v.id).join(', ')), to);
    if (left.length > 0) this.add('unclear', 'network', t.sdnLeft(left.join(', ')), to);
    const mgmt = this.ref.facts.management?.iface ?? 'vmbr0';
    const first = [...this.ref.ifaces.values()].find(
      (i) => i.kind === 'bridge' && carrierOf(this.ref.ifaces, i.name),
    );
    return (
      zone.props.bridge ??
      (this.ref.ifaces.get(mgmt)?.kind === 'bridge' ? mgmt : (first?.name ?? 'vmbr0'))
    );
  }

  /** More than two: each port of the plan goes where it goes on most servers. */
  private furtherSwitches(names: string[], plugged: Plug[]) {
    const { config } = this;
    const { network } = config;
    network.switch.third = true;
    if (names.length > 3) network.switch.more = names.length - 3;
    const portSwitch = { ...network.portSwitch };
    for (const link of uplinksOf(planNetwork(config))) {
      const at = link.members.map((m) => {
        const there = most(plugged.filter((p) => p.nic === m.name), (p) => p.name)?.name; // prettier-ignore
        return there === undefined ? -1 : names.indexOf(there);
      });
      // Those on the first two are arranged that way already.
      if (!at.some((i) => i >= THIRD_SWITCH)) continue;
      link.members.forEach((m, k) => {
        if (at[k]! >= 0) portSwitch[m.ref] = switchId(at[k]!);
      });
      // A bond over two switches with LACP only works where they act as one.
      const over = [...new Set(at)].filter((i) => i >= 0);
      const [a, b] = over;
      if (link.kind === 'bond' && link.bondMode === '802.3ad' && a !== undefined && b !== undefined)
        network.switch.own = {
          ...network.switch.own,
          [switchId(Math.max(a, b))]: { with: switchId(Math.min(a, b)) },
        };
    }
    if (Object.keys(portSwitch).length > 0) network.portSwitch = portSwitch;
  }

  /** The switches a server sees: neither phones nor the other servers. */
  private switchesOf(s: ServerSetup) {
    return switchesAt(
      s.facts.live.neighbours ?? [],
      this.nodes.map((n) => n.name),
    );
  }

  /**
   * The switches at the ports of the plan with their names. Which is A and which is B follows from
   * the ports as they are plugged; further ones get the ports that go to them.
   */
  private switchNames(
    seen: { node: number; host: string; nic: string; name: string }[],
    names: string[],
  ) {
    const { config, t } = this;
    const to = { step: 'network', field: 'network.naming.devices' } as const;
    if (names.length === 0) return;
    // What the plan says about each port that was seen.
    const plugsNow = () => {
      const base = planNetwork(config);
      return seen.flatMap((s) => plugsOf(config, base, s.node, s.host, [s]));
    };
    let plugged = plugsNow();
    const best = switchOrder(config, plugged);
    if (best.length === 0) return;
    const further = names.filter((n) => !best.includes(n) && plugged.some((p) => p.name === n));
    if (best.length === 2 && further.length > 0) {
      best.push(...further.slice(0, MAX_SWITCHES - 2));
      this.furtherSwitches(best, plugged);
      plugged = plugsNow();
    }
    const label = (name: string) => name.replace(/[^\p{L}\p{N} ._()/&+-]/gu, '').slice(0, 32).trim(); // prettier-ignore
    const devices = { ...config.network.naming.devices };
    const taken: string[] = [];
    best.forEach((name, i) => {
      const short = label(name);
      if (!DeviceLabelSchema.safeParse(short).success) return;
      devices[switchKey(i)] = short;
      taken.push(short);
    });
    if (taken.length > 0) {
      config.network.naming.devices = devices;
      this.add('found', 'network', t.switchNames(taken.join(', ')), to);
    }
    const others = names.filter((n) => !best.includes(n));
    if (others.length > 0) this.add('unclear', 'network', t.switchesMore(others.join(', ')), to);
    const wrong = plugged.filter((p) => best.includes(p.name) && best[p.planned] !== p.name);
    if (wrong.length > 0)
      this.add(
        'unclear',
        'network',
        t.pluggedOther(wrong.map((p) => `${p.host} ${p.nic} → ${p.name}`).join(', ')),
        { step: 'network', field: 'network.portLayout' },
      );
  }

  /** Where the management controllers are; false when that stays open. */
  private bmc(): boolean {
    const { config, t } = this;
    const { network } = config;
    const to = { step: 'network', field: 'network.oob.placement' } as const;
    const all = this.nodes.map((n, i) => ({
      name: n.name,
      node: i + 1,
      bmc: n.setup?.bmc ?? null,
    }));
    const found = all.flatMap(
      ({ name, node, bmc }) =>
      bmc?.address ? [{ name, node, ip: ipOf(bmc.address), net: networkCidr(bmc.address), vlan: bmc.vlan }] : [], // prettier-ignore
    );
    const toolless = all.filter(({ bmc }) => bmc?.controller && !bmc.tool).map((n) => n.name);
    if (toolless.length > 0) this.add('missing', 'network', t.bmcTool(toolless.join(', ')), to);
    const subnet = most(found, (f) => f.net)?.net;
    if (!subnet) {
      if (toolless.length === 0) this.add('missing', 'network', t.oob, to);
      return false;
    }
    const here = found.filter((f) => f.net === subnet);
    network.oob.subnet = subnet;
    network.oob.addresses = Object.fromEntries(here.map((f) => [String(f.node), f.ip]));
    const list = here.map((f) => `${f.name} ${f.ip}`).join(', ');
    const strange = found.filter((f) => f.net !== subnet);
    if (strange.length > 0)
      this.add('unclear', 'network', t.bmcOther(strange.map((f) => `${f.name} ${f.ip}`).join(', ')), to); // prettier-ignore
    // In a network of the servers, or with a tag: on the switches of the cluster.
    const tag = most(here.filter((f) => f.vlan !== null), (f) => String(f.vlan))?.vlan ?? null; // prettier-ignore
    const same = Object.values(network.addressing.vlans).find((v) => v.subnet && networkCidr(v.subnet) === subnet); // prettier-ignore
    if (tag === null && !same) {
      this.add('unclear', 'network', t.bmcWhere(list), to);
      return false;
    }
    network.oob.placement = 'shared';
    network.oob.vlan = tag ?? same?.id ?? null;
    const { management } = network.addressing.vlans;
    if (networkCidr(management.subnet) === subnet) network.oob.uses = 'management';
    this.add('found', 'network', t.bmc(list, network.oob.vlan, network.oob.uses === 'management'), to);
    return true;
  }

  /** The ports as they are bonded and used, from the reference server. */
  private ports(bridge: string, storageRole: TrafficRole, nets: Map<TrafficRole, string>) {
    const { config, ref, t } = this;
    const { network } = config;
    const to = { step: 'network', field: 'network.portLayout' } as const;
    if (ref.openVSwitch) {
      this.add('unclear', 'network', t.openVSwitch, to);
      return;
    }
    const layoutOf = (s: ServerSetup, node: number): PortLink[] => {
      const refs = new Map(
        namedNics(config, node).map((n) => [n.name, `${n.group}.${n.position}`]),
      );
      const at = (role: TrafficRole): Carrier | null => {
        const net = nets.get(role);
        const found = net ? ifaceIn(s, net) : null;
        return found ? carrierOf(s.ifaces, found.iface.name) : null;
      };
      const roles = new Map<string, Set<PortRole>>();
      const give = (c: Carrier | null, role: PortRole) => {
        if (c) roles.set(c.link.name, (roles.get(c.link.name) ?? new Set()).add(role));
      };
      give(carrierOf(s.ifaces, bridge), 'frontend');
      give(at('management'), 'management');
      const storage = at(storageRole);
      give(storage, 'storage');
      give(at('storage2'), 'storage2');
      const inner = at('cephCluster');
      if (inner && inner.link.name !== storage?.link.name) give(inner, 'cephCluster');
      const ring = at('corosync0');
      if (ring && ring.link.name !== at('management')?.link.name) give(ring, 'corosync');
      return [...s.ifaces.values()].flatMap((i): PortLink[] => {
        if (i.kind !== 'bond' && i.kind !== 'nic') return [];
        const members =
          i.kind === 'bond'
            ? [...s.ifaces.values()].filter((m) => m.kind === 'nic' && m.master === i.name)
            : s.ifaces.get(i.master)?.kind === 'bond'
              ? []
              : [i];
        const ports = members.flatMap((m) => refs.get(m.name) ?? []).sort(natural);
        const own = [...(roles.get(i.name) ?? [])];
        const on = network.bridges?.some((b) => b.name === i.master) ? i.master : undefined;
        // A single port nobody uses stays unassigned; a bond is kept, as it is there.
        if (ports.length === 0 || (i.kind === 'nic' && own.length === 0 && !on)) return [];
        return [
          {
            ports,
            roles: own,
            ...(on ? { bridge: on } : {}),
            ...(ports.length > 1
              ? {
                  bondMode:
                    i.bondMode === '802.3ad' ? ('802.3ad' as const) : ('active-backup' as const),
                }
              : {}),
          },
        ];
      });
    };
    const layout = layoutOf(ref, this.refNode);
    if (!layout.some((l) => l.roles.includes('frontend'))) {
      this.add('unclear', 'network', t.noLayout(bridge), to);
      return;
    }
    network.portLayout = layout;
    const bonds = [...ref.ifaces.values()].filter((i) => i.kind === 'bond');
    this.add(
      'found',
      'network',
      bonds.length > 0
        ? t.bonds(bonds.map((b) => `${b.name} (${b.bondMode || '?'})`).join(', '))
        : t.noBonds,
      to,
    );
    const odd = bonds.filter((b) => !['802.3ad', 'active-backup'].includes(b.bondMode));
    if (odd.length > 0)
      this.add(
        'unclear',
        'network',
        t.bondMode(odd.map((b) => `${b.name} (${b.bondMode || '?'})`).join(', ')),
        to,
      );
    const shape = (l: PortLink[]) =>
      JSON.stringify(l.map((x) => [x.ports, [...x.roles].sort(), x.bondMode, x.bridge]).sort());
    // A server that uses its ports in another way keeps that too.
    this.nodes.forEach((n, i) => {
      const key = String(i + 1);
      const own = network.nodePorts?.[key];
      if (!n.setup || n.setup.openVSwitch) return;
      const mine = layoutOf(n.setup, i + 1);
      const usable = mine.some((l) => l.roles.includes('frontend'));
      if (!usable || (!own && shape(mine) === shape(layout))) return;
      const names = namedNics(config, i + 1);
      const nicGroups =
        own?.nicGroups ??
        network.nicGroups.map((g, group) => ({
          ...g,
          names: names
            .filter((x) => x.group === group)
            .sort((a, b) => a.position - b.position)
            .map((x) => (x.custom ? x.name : '')),
        }));
      network.nodePorts = { ...network.nodePorts, [key]: { nicGroups, portLayout: mine } };
      delete network.nodeNicNames?.[key];
    });

    const apart = (['storage', 'cephPublic'] as const).map((r) => {
      const net = nets.get(r);
      const at = net ? ifaceIn(ref, net) : null;
      return at ? carrierOf(ref.ifaces, at.iface.name)?.link.name : undefined;
    });
    if (apart[0] && apart[1] && apart[0] !== apart[1]) {
      network.storageApart = true;
      this.add('unclear', 'network', t.twoStorageLinks(apart[0], apart[1]), to);
    }
  }

  /** Addresses that do not count up from server to server, the same in every network. */
  private hostIds(nets: Map<TrafficRole, string>) {
    const { addressing } = this.config.network;
    const { firstHostId } = addressing;
    const jumps: string[] = [];
    for (const subnet of new Set(nets.values())) {
      const { network } = parseCidr(subnet);
      this.nodes.forEach((n, i) => {
        const at = n.setup && ifaceIn(n.setup, subnet);
        const plan = intToIp(network + firstHostId + i);
        const ip = at ? ipOf(at.address) : plan;
        if (ip === plan) return;
        jumps.push(`${n.name} ${ip}`);
        const roles = [...nets].filter(([, net]) => net === subnet).map(([role]) => [role, ip]);
        const key = String(i + 1);
        addressing.own = {
          ...addressing.own,
          [key]: { ...addressing.own?.[key], ...Object.fromEntries(roles) },
        };
      });
    }
    if (jumps.length > 0) {
      const shown = jumps.slice(0, 8).join(', ');
      this.add('found', 'network', this.t.hostIds(jumps.length > 8 ? `${shown}, …` : shown), {
        step: 'network',
        field: 'network.addressing.firstHostId',
      });
    }
  }

  // ------------------------------------------------------------------- backup

  private backup() {
    const { config, setup, t } = this;
    const { backup } = config;
    const to = { step: 'backup', field: 'backup.solution' } as const;
    const repo = this.ref.facts.repository;
    if (repo) {
      backup.repository = repo;
      const level = /^\s*level:\s*([cbsp])\b/m.exec(setup.subscription)?.[1];
      if (level)
        backup.subscription = (
          { c: 'community', b: 'basic', s: 'standard', p: 'premium' } as const
        )[level as 'c'];
      this.add('found', 'backup', t.repository[repo], {
        step: 'cluster',
        field: 'backup.repository',
      });
    }
    const servers = setup.storages.filter((s) => s.type === 'pbs');
    const jobs = setup.jobs ?? [];
    const target = servers.find((s) => jobs.some((j) => j.props.storage === s.id)) ?? servers[0];
    if (target) {
      backup.solution = 'pbs';
      if (target.id !== PBS_ID && StorageIdSchema.safeParse(target.id).success)
        backup.pbsStorage = target.id;
      const server = target.props.server ?? '';
      const ip = isIp(server) ? server : (this.ref.hosts.get(server) ?? '');
      backup.pbsAddress = ip;
      backup.encrypt = target.props['encryption-key'] !== undefined;
      const store = BackupSchema.shape.datastore.safeParse(target.props.datastore);
      if (store.success && store.data && store.data !== 'store1') backup.datastore = store.data;
      const space = PbsNamespaceSchema.safeParse(target.props.namespace);
      if (space.success) {
        backup.pbsNamespace = space.data;
        this.add('found', 'backup', t.namespace(space.data), {
          step: 'backup',
          field: 'backup.pbsNamespace',
        });
      }
      this.add('found', 'backup', t.pbs(server || '?', backup.encrypt), to);
      const size = this.sizeOf(target.id);
      if (size > 0) {
        backup.pbsDiskTb = size;
        this.add('found', 'backup', t.size(target.id, size), {
          step: 'backup',
          field: 'backup.pbsDiskTb',
        });
      }
      if (!ip)
        this.add('unclear', 'backup', t.pbsByName(server || '?'), {
          step: 'backup',
          field: 'backup.pbsAddress',
        });
      if (servers.length > 1)
        this.add('unclear', 'backup', t.morePbs(servers.map((s) => s.id).join(', ')), to);
      const placeTo = { step: 'backup', field: 'backup.pbsPlacement' } as const;
      const live = liveGuests(this.project.servers, config.cluster.nodeCount);
      const found = backupServerGuest(live?.guests ?? [], new Set([server, ip].filter(Boolean)));
      if (found) {
        backup.pbsPlacement = 'vm';
        const name = `${found.guest.name} (${found.guest.id})`;
        if (found.sure) this.add('found', 'backup', t.pbsGuest(name), placeTo);
        else this.add('unclear', 'backup', t.pbsMaybeGuest(name), placeTo);
      } else this.add('missing', 'backup', t.pbsPlacement, placeTo);
    } else {
      backup.solution = 'none';
      const known = new Set(backupStorages(config).map((p) => p.id));
      const targets = [...new Set(jobs.map((j) => j.props.storage).filter(Boolean))];
      const where = targets.filter((id) => !known.has(id!)).join(', ');
      if (where || targets.length === 0)
        this.add('unclear', 'backup', where ? t.vzdumpOnly(where) : t.noPbs, to);
    }

    const job =
      jobs.find((j) => j.props.all === '1' && j.props.storage === target?.id) ??
      jobs.find((j) => j.props.storage === target?.id) ??
      jobs[0];
    const jobTo = { step: 'backup', field: 'backup.schedule' } as const;
    if (!job || !CalendarEventSchema.safeParse(job.props.schedule ?? '').success)
      this.notRead.push('read.schedule');
    if (setup.jobs === null) this.add('missing', 'backup', t.jobsOld, jobTo);
    else if (!job) this.add('missing', 'backup', t.noJob, jobTo);
    else {
      const schedule = job.props.schedule ?? '';
      if (CalendarEventSchema.safeParse(schedule).success) backup.schedule = schedule;
      const read = jobs.flatMap((j) => readJob(j.props, j.id) ?? []);
      const direct = read.filter((j) => storageOfJob(config, j));
      const kept = target ? jobsToKeep(read) : direct.length ? direct.slice(0, MAX_BACKUP_JOBS) : undefined; // prettier-ignore
      if (kept) backup.jobs = kept;
      for (const j of read) this.add('found', 'backup', this.job(j), jobTo);
      if (read.length < jobs.length)
        this.add('unclear', 'backup', t.jobsLeft(jobs.length - read.length), jobTo);
    }
    const keep =
      retentionOf(job?.props['prune-backups']) ?? retentionOf(target?.props['prune-backups']);
    if (keep) {
      backup.retention = keep;
      this.add('found', 'backup', t.retention(this.keeps(keep)), {
        step: 'backup',
        field: 'backup.retention',
      });
    } else if (target) {
      this.notRead.push('read.retention');
      this.add('missing', 'backup', t.retentionUnknown, {
        step: 'backup',
        field: 'backup.retention',
      });
    }
  }

  private job(j: BackupJob): string {
    // Short: the names of many guests stand in the Backup step.
    const what =
      !j.all && !j.pool ? this.t.jobGuests(j.guests.length) : jobGuests(j, [], this.locale);
    return this.t.job(j.schedule, what, j.storage);
  }

  private keeps(r: Retention): string {
    return Object.entries(r)
      .filter(([, n]) => n > 0)
      .map(([level, n]) => `${n} ${this.t.keep[level as keyof Retention]}`)
      .join(', ');
  }

  // ------------------------------------------------------------------- guests

  /** Folders of the servers in a container, as far as the project can hold them. */
  private folders(binds: { host: string; guest: string; nested: boolean }[]) {
    return binds
      .flatMap((b) => {
        // `/pool/` is the same folder as `/pool`.
        const plain = (path: string) => path.replace(/(.)\/+$/, '$1');
        const parsed = SharedFolderSchema.safeParse({
          ...b,
          host: plain(b.host),
          guest: plain(b.guest),
        });
        return parsed.success ? [parsed.data] : [];
      })
      .slice(0, MAX_FOLDERS);
  }

  /** Folders a VM gets through a mapping; where it mounts them is its own business. */
  private mapped(g: LiveGuest) {
    return (g.check?.devices ?? []).flatMap(({ type, ref }) => {
      const map = mappingsOf(this.project.servers)
        .find((m) => type === 'dir' && m.type === 'dir' && m.id === ref)
        ?.maps.find((m) => m.node === g.node);
      return map ? [{ host: map.path, guest: `/mnt/${ref}`, nested: false }] : [];
    });
  }

  private guests() {
    const { config, project, setup, t } = this;
    const live = liveGuests(project.servers, config.cluster.nodeCount);
    const fits = (live?.guests ?? []).filter((g) => g.id >= 100 && g.id <= 999_999_999);
    const byId = new Map(fits.map((g) => [g.id, g]));
    const list = [...byId.values()].sort((a, b) => a.id - b.id).slice(0, MAX_GUESTS);
    const { vlans } = config.network.addressing;
    const sdn = config.network.stack === 'sdn';
    const { vnets, zoneId } = config.network.sdn;
    const ids = new Set(vnets.map((v) => v.id));
    const trunk = setup.zones.find((z) => z.id === zoneId)?.props.bridge;
    // A VLAN on the zone's bridge is the same network as the VNet with that tag.
    const vnetOf = (n: { bridge: string; tag: number | null } | undefined) =>
      n && ids.has(n.bridge)
        ? n.bridge
        : vnets.find((v) => n?.tag && n.tag === v.tag && n.bridge === trunk)?.id;
    type Net = { bridge: string; tag: number | null; address: string };
    // Another network than the plan's keeps its name, so the list can point it out.
    const networkOf = (n: Net): string => {
      if (!n.bridge) return '';
      const tag = n.tag ?? carrierOf(this.ref.ifaces, n.bridge)?.vlan ?? null;
      const main = mainBridge(config);
      const plan = sdn ? vnetOf(n) : tag === vlans.vm.id ? main : undefined;
      // Not the plan's network, which has the name of the bridge but another VLAN.
      const untagged = !sdn && !plan && n.tag === null && n.bridge === main;
      return (plan ?? (untagged ? t.untagged(main) : netLabel(n.bridge, n.tag))).slice(0, 64);
    };
    const addressOf = (n: Net): string => {
      const address = guestAddress(n.address);
      return GuestAddressSchema.safeParse(address).success ? address : '';
    };
    project.guests = list.map((g): Guest => {
      const own = setup.guests?.get(g.id);
      const net = own?.nets[0];
      const [first, ...more] = own?.disks ?? [];
      const windows = g.type === 'vm' && own?.ostype.startsWith('w');
      return {
        ...adoptGuest(g),
        ...(windows ? { kind: 'windows' as const } : {}),
        ...(first?.sizeGb ? { diskGb: round(first.sizeGb) } : {}),
        disks: more.slice(0, MAX_MORE_DISKS).map((d) => ({
          storage: d.storage.slice(0, 64),
          sizeGb: Math.min(1_000_000, Math.max(0.01, round(d.sizeGb))),
          path: GuestPathSchema.safeParse(d.path).success ? d.path : '',
          backup: d.backup,
        })),
        nets: (own?.nets ?? []).slice(1, 1 + MAX_MORE_NETS).map((n) => ({
          network: networkOf(n),
          address: addressOf(n),
        })),
        folders: this.folders([...(own?.binds ?? []), ...this.mapped(g)]),
        storage: (first?.storage ?? '').slice(0, 64),
        network: net ? networkOf(net) : '',
        address: net ? addressOf(net) : '',
        gateway: GuestGatewaySchema.safeParse(net?.gateway ?? '').success
          ? (net?.gateway ?? '')
          : '',
        onboot: own?.onboot ?? false,
        ha: setup.ha.has(g.id),
        ...(usedDevice(g, project.servers) ?? {
          device: own?.pci && g.type === 'vm' ? ('pci' as const) : ('none' as const),
        }),
      };
    });
    if (live === null) {
      this.add('missing', 'guests', t.guestsUnread);
      return;
    }
    const vms = list.filter((g) => g.type === 'vm').length;
    this.add('found', 'guests', t.guests(vms, list.length - vms));
    const c = config.cluster.compute;
    // Follows every later read of the servers, and the guests planned from now on.
    c.loadFrom = 'guests';
    Object.assign(c, withGuestLoad(config, project.guests, project.servers).cluster.compute);
    if (list.length > 0)
      this.add('found', 'guests', t.load(c.plannedVcpu, c.plannedRamGb), {
        step: 'cluster',
        field: 'cluster.compute.plannedVcpu',
      });
    if (setup.guests === null && list.length > 0) this.add('missing', 'guests', t.guestsOld);
    else if (list.length > 0) {
      this.add('missing', 'guests', t.guestSystems);
      if (list.some((g) => g.check && !g.check.snapshots))
        this.add('missing', 'guests', t.guestChecksOld);
    }
    const several = list.filter((g) => severalDevices(g, project.servers));
    if (several.length > 0)
      this.add(
        'unclear',
        'guests',
        t.devicesLeft(
          several
            .map((g) => g.name)
            .slice(0, 10)
            .join(', '),
        ),
      );
    const left = project.guests.filter(
      (g) => (setup.guests?.get(g.id)?.binds.length ?? 0) > g.folders.length,
    );
    if (left.length > 0)
      this.add(
        'unclear',
        'guests',
        t.foldersLeft(
          left
            .map((g) => g.name)
            .slice(0, 10)
            .join(', '),
        ),
      );
  }
}

const rank = (k: ExtraKind | null) => {
  const i = k ? MAIN_KINDS.indexOf(k) : -1;
  return i < 0 ? MAIN_KINDS.length : i;
};
const netLabel = (bridge: string, tag: number | null) =>
  tag === null ? bridge : `${bridge} VLAN ${tag}`;

/** What a job or storage keeps; null when it is not said, or everything is kept. */
function retentionOf(prune: string | undefined): Retention | null {
  const r = readRetention(prune);
  return r && Object.values(r).some((n) => n > 0) ? r : null;
}

/** Ports per speed, to tell servers with other ports apart. */
const groupsOf = (s: ServerSetup) => inventoryNicGroups(s.facts);

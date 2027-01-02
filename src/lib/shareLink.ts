// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { crc32 } from './zip.ts';
import type { Guest } from '../model/guests.ts';
import { parseProjectFile, serializeProject } from '../model/projectFile.ts';
import {
  DEFAULT_INSTALL,
  DEFAULT_LOCAL,
  DEFAULT_MIGRATION,
  DEFAULT_MONITORING,
  DEFAULT_NAMING,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_OOB,
  DEFAULT_OPERATIONS,
  DEFAULT_POWER,
  DEFAULT_WINDOWS,
  DEFAULT_RETENTION,
  DEFAULT_SAN_MIRROR,
  DEFAULT_SDN,
  DEFAULT_REPORT,
  DEFAULT_ROOMS,
  DEFAULT_SECURITY,
  type ProjectConfig,
  type ProjectData,
} from '../model/schema.ts';
import { allNodes } from '../engine/networkRenderer.ts';
import { createDefaultConfig } from '../model/defaults.ts';
import { NAMELESS_CHANGE, projectWithoutNames } from './withoutNames.ts';

/**
 * A project as a link (PLAN.md v1.5 item 7): the project file, compressed (deflate) and
 * base64url-encoded into the hash, `#/open/1.<data>`. The hash never reaches a server, so
 * nothing is sent anywhere; opening the link goes through the same migration and validation
 * as an import. Collected server facts (serial numbers, addresses)
 * and the guests (names, addresses) are left out unless asked.
 */

const VERSION = '1';
export const SHARE_PREFIX = '#/open/';

/** Why a link could not be opened; the UI words the message. */
export type ShareError =
  { kind: 'version' } | { kind: 'damaged' } | { kind: 'invalid'; errors: string[] };

export type ShareResult = { ok: true; project: ProjectData } | { ok: false; error: ShareError };

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream) {
  const body = new Blob([data as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(body).arrayBuffer());
}

/** One letter changed on the way can still give a project that reads well, with other numbers. */
const sumOf = (json: string): string =>
  crc32(new TextEncoder().encode(json)).toString(16).padStart(8, '0');
const CHECK = /,"check":"([0-9a-f]{8})"\}$/;

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('not base64url');
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

export interface ShareOptions {
  /** What was read from the servers. */
  servers?: boolean;
  guests?: boolean;
  /** Off: nobody and nothing is named; then the two above stay out as well. */
  names?: boolean;
}

/** A design without what is only meant for those who work on it. */
function forOthers(config: ProjectConfig): ProjectConfig {
  const c = structuredClone(config);
  // Who looks after what, and notes among colleagues.
  for (const a of Object.values(c.operations.adjusted ?? {})) {
    delete a.who;
    delete a.note;
  }
  delete c.operations.own;
  // Whom to call, and where the passwords are kept.
  delete c.report.help;
  // What the old platform costs is nobody else’s business, like the prices of the order.
  delete c.migration?.oldPerYear;
  // Nor where it is, and who signs in there.
  delete c.migration?.host;
  delete c.migration?.user;
  delete c.migration?.folder;
  // Who gets the order, and where.
  if (c.order) {
    delete c.order.delivery;
    delete c.order.prices;
    delete c.order.sent;
    if (Object.keys(c.order).length === 0) delete c.order;
  }
  return c;
}

/** Who may do what, what the firewall lets through and who talks to whom is nobody else's business. */
const PRIVATE = { access: undefined, firewallRules: undefined, insides: undefined };

const staying = (g: Guest): Guest => {
  const out = { ...g };
  delete out.leaving;
  return out;
};

/** The project as it goes into a link. */
export function sharedProject(
  project: ProjectData,
  { servers = false, guests = false, names = true }: ShareOptions = {},
): ProjectData {
  const { change, asRuns } = project;
  const data: ProjectData = {
    ...project,
    config: forOthers(project.config),
    // They hold a design each, with the same in it.
    ...(change
      ? {
          change: {
            ...change,
            before: forOthers(change.before),
            guests: undefined,
            waitFor: undefined,
            // A second design, and who prepared it.
            paused: undefined,
            prepared: undefined,
          },
        }
      : {}),
    ...(asRuns ? { asRuns: forOthers(asRuns) } : {}),
    servers:
      !servers || !names
        ? {}
        : guests
          ? Object.fromEntries(
              Object.entries(project.servers).map(([node, f]) => [node, { ...f, ...PRIVATE }]),
            )
          : Object.fromEntries(
              // What was read names the guests on the servers too.
              Object.entries(project.servers).map(([node, f]) => [
                node,
                {
                  ...f,
                  ...PRIVATE,
                  guests: { ...f.guests, list: null },
                  templates: undefined,
                  guestSystems: undefined,
                  silentAgents: undefined,
                  containerTemplates: undefined,
                },
              ]),
            ),
    // Another project means nothing to whoever opens it.
    guests: guests && names ? project.guests.map(staying) : [],
    // Who accepted a risk.
    riskAcceptances: Object.fromEntries(
      Object.entries(project.riskAcceptances).map(([id, a]) => {
        const rest = { ...a };
        delete rest.by;
        return [id, rest];
      }),
    ),
  };
  // A server of this service means nothing elsewhere.
  delete data.follows;
  delete data.rebuild;
  delete data.deployed;
  delete data.ranWith;
  delete data.ready;
  delete data.followsBackup;
  delete data.devices;
  delete data.backupServer;
  delete data.updateRound;
  delete data.leftRound;
  delete data.nicRound;
  // What comes next is for those who work on it.
  delete data.prepared;
  delete data.restoreTests;
  // The old servers, with their addresses.
  delete data.moves;
  // Whom to call.
  delete data.services;
  // Their notes may say more than the plan does.
  delete data.testResults;
  delete data.routinesDone;
  delete data.recordSigned;
  delete data.handover;
  // It was given for these documents, not for what somebody makes of the link.
  delete data.approval;
  delete data.taskLog;
  delete data.history;
  return names ? data : projectWithoutNames(data);
}

/** What a link tells, read from what is in it. */
export type ShareContent =
  | { id: 'design'; count: number }
  | { id: 'called' | 'parties' | 'people'; names: string[] }
  | { id: 'intro' }
  | { id: 'risks' | 'ticks' | 'reads' | 'guests'; count: number }
  | { id: 'change'; names: string[] };

export function shareContents(data: ProjectData): ShareContent[] {
  const { config, change } = data;
  const hosts = allNodes(config).map((n) => n.hostname);
  const plain = createDefaultConfig(new Date(0));
  const own = (value: string, normal: string) => (value && value !== normal ? [value] : []);
  const list = (id: 'called' | 'parties' | 'people', names: string[]): ShareContent[] =>
    names.length ? [{ id, names: [...new Set(names)] }] : [];
  const count = (id: 'risks' | 'ticks' | 'reads' | 'guests', n: number): ShareContent[] =>
    n ? [{ id, count: n }] : [];
  return [
    { id: 'design', count: hosts.length },
    ...list('called', [
      ...own(config.meta.name, plain.meta.name),
      ...(hosts.length > 1 ? own(config.cluster.clusterName, plain.cluster.clusterName) : []),
      ...own(config.network.addressing.domain, plain.network.addressing.domain),
      ...(hosts[0] === allNodes(plain)[0]!.hostname ? [] : hosts.slice(0, 3)),
    ]),
    ...list('parties', [config.report.customer.trim(), config.report.company.trim()].filter(Boolean)), // prettier-ignore
    ...list(
      'people',
      [
        ...config.security.admins,
        config.notifications.mailto,
        ...(config.notifications.mailtoMore ?? []),
        ...(config.notifications.mails ?? []).flatMap((m) => m.to),
        config.security.acme?.email ?? '',
        config.install.mailto,
      ].filter(Boolean),
    ),
    ...(config.report.intro.trim() ? [{ id: 'intro' as const }] : []),
    ...(change
      ? [{ id: 'change' as const, names: change.name === NAMELESS_CHANGE ? [] : [change.name] }]
      : []),
    ...count('risks', Object.keys(data.riskAcceptances).length),
    ...count('ticks', Object.values(data.checklistState).filter(Boolean).length),
    ...count('reads', Object.keys(data.servers).length),
    ...count('guests', data.guests.length),
  ];
}

/** Settings with the value that opening a project gives them when they are missing. */
const UNTOUCHED: readonly (readonly [path: string, value: unknown])[] = [
  ['report', DEFAULT_REPORT],
  ['rooms', DEFAULT_ROOMS],
  ['notifications', DEFAULT_NOTIFICATIONS],
  ['notifications.smtpServer', ''],
  ['notifications.gotifyUrl', ''],
  ['migration', DEFAULT_MIGRATION],
  ['power', DEFAULT_POWER],
  ['windows', DEFAULT_WINDOWS],
  ['monitoring', DEFAULT_MONITORING],
  ['install', DEFAULT_INSTALL],
  ['operations', DEFAULT_OPERATIONS],
  // The admin sources have no default of their own and always stay.
  ...Object.entries(DEFAULT_SECURITY).flatMap(([k, v]) =>
    k === 'adminSources' ? [] : [[`security.${k}`, v] as const],
  ),
  ['network.naming', DEFAULT_NAMING],
  ['network.oob', DEFAULT_OOB],
  ['network.sdn.corePeers', []],
  ['network.sdn.coreAsn', DEFAULT_SDN.coreAsn],
  ['network.switch.portsPerSwitch', 0],
  ['cluster.qdeviceAddress', ''],
  ['cluster.qdeviceDualUplink', true],
  ['cluster.qdeviceUplink', null],
  ['cluster.compute.socketsPerNode', 1],
  ['storage.local', DEFAULT_LOCAL],
  ['storage.sanMirror', DEFAULT_SAN_MIRROR],
  ['storage.sanPortSpeed', '32G'],
  ['storage.sharedDualUplink', true],
  ['storage.sharedUplink', null],
  ['storage.sharedAddresses', []],
  ['storage.sharedCapacityTb', 0],
  ['storage.plannedDataTb', 0],
  ['storage.bootDiskGb', 480],
  ['storage.extra', []],
  ['backup.retention', DEFAULT_RETENTION],
  ['backup.schedule', '21:00'],
  ['backup.dualUplink', true],
  ['backup.uplink', null],
  ['backup.encrypt', true],
  ['backup.dataTb', 0],
  ['backup.changeRatePct', 2],
];

/** Both files open as the same project, whatever the order of their settings. */
function sameProject(a: string, b: string): boolean {
  const sorted = (v: unknown): unknown =>
    Array.isArray(v)
      ? v.map(sorted)
      : v && typeof v === 'object'
        ? Object.fromEntries(
            Object.entries(v)
              .sort(([x], [y]) => (x < y ? -1 : 1))
              .map(([k, x]) => [k, sorted(x)]),
          )
        : v;
  const [x, y] = [parseProjectFile(a), parseProjectFile(b)];
  return x.ok && y.ok && JSON.stringify(sorted(x.project)) === JSON.stringify(sorted(y.project));
}

/** The link data of `project` (what follows `#/open/`). */
export async function encodeShare(
  project: ProjectData,
  { now = new Date(), ...options }: ShareOptions & { now?: Date } = {},
): Promise<string> {
  const data = sharedProject(project, options);
  const file = JSON.parse(serializeProject(data, now)) as {
    project: { config: Record<string, unknown>; guests?: unknown };
  };
  if (data.guests.length === 0) delete file.project.guests;
  // Untouched settings come back as the schema's defaults; left out, the link stays short.
  const full = JSON.stringify(file);
  for (const [path, value] of UNTOUCHED) {
    const keys = path.split('.');
    const last = keys.pop()!;
    const at = keys.reduce<Record<string, unknown> | undefined>(
      (o, k) => o?.[k] as Record<string, unknown> | undefined,
      file.project.config,
    );
    if (at && JSON.stringify(at[last]) === JSON.stringify(value)) delete at[last];
  }
  const short = JSON.stringify(file);
  // A link that opens as something else would be worse than a long one.
  const plain = sameProject(full, short) ? short : full;
  const json = `${plain.slice(0, -1)},"check":"${sumOf(plain)}"}`;
  const packed = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  return `${VERSION}.${toBase64Url(packed)}`;
}

/** The full link: this page's address with the project in the hash. */
export function shareUrl(payload: string, location: { origin: string; pathname: string }): string {
  return `${location.origin}${location.pathname}${SHARE_PREFIX}${payload}`;
}

/** Reads the link data back; every way a link can be broken gives a clear reason. */
export async function decodeShare(payload: string): Promise<ShareResult> {
  const dot = payload.indexOf('.');
  if (dot < 0) return { ok: false, error: { kind: 'damaged' } };
  if (payload.slice(0, dot) !== VERSION) return { ok: false, error: { kind: 'version' } };
  let json: string;
  try {
    const bytes = await pipe(
      fromBase64Url(payload.slice(dot + 1)),
      new DecompressionStream('deflate-raw'),
    );
    json = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    // Cut off while copying, or changed by hand.
    return { ok: false, error: { kind: 'damaged' } };
  }
  // Links from before this have no sum.
  const sum = CHECK.exec(json)?.[1];
  if (sum && sumOf(json.replace(CHECK, '}')) !== sum)
    return { ok: false, error: { kind: 'damaged' } };
  const parsed = parseProjectFile(json);
  return parsed.ok
    ? { ok: true, project: parsed.project }
    : { ok: false, error: { kind: 'invalid', errors: parsed.errors } };
}

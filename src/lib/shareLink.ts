import { parseProjectFile, serializeProject } from '../model/projectFile.ts';
import {
  DEFAULT_LOCAL,
  DEFAULT_MIGRATION,
  DEFAULT_MONITORING,
  DEFAULT_NAMING,
  DEFAULT_NOTIFICATIONS,
  DEFAULT_POWER,
  DEFAULT_WINDOWS,
  DEFAULT_REPORT,
  DEFAULT_ROOMS,
  DEFAULT_SECURITY,
  type ProjectData,
} from '../model/schema.ts';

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

/** The link data of `project` (what follows `#/open/`). */
export async function encodeShare(
  project: ProjectData,
  {
    servers = false,
    guests = false,
    now = new Date(),
  }: { servers?: boolean; guests?: boolean; now?: Date } = {},
): Promise<string> {
  const data: ProjectData = {
    ...project,
    servers: !servers
      ? {}
      : guests
        ? project.servers
        : Object.fromEntries(
            // What was read names the guests on the servers too.
            Object.entries(project.servers).map(([node, f]) => [
              node,
              { ...f, guests: { ...f.guests, list: null }, templates: undefined },
            ]),
          ),
    guests: guests ? project.guests : [],
  };
  // A server of this service means nothing elsewhere.
  delete data.follows;
  // Their notes may say more than the plan does.
  delete data.testResults;
  delete data.routinesDone;
  delete data.taskLog;
  delete data.history;
  // Who accepted a risk.
  data.riskAcceptances = Object.fromEntries(
    Object.entries(data.riskAcceptances).map(([id, a]) => {
      const rest = { ...a };
      delete rest.by;
      return [id, rest];
    }),
  );
  // Who looks after what, and notes among colleagues.
  const { adjusted, own } = data.config.operations;
  if (adjusted || own) {
    const operations = structuredClone(data.config.operations);
    for (const a of Object.values(operations.adjusted ?? {})) {
      delete a.who;
      delete a.note;
    }
    delete operations.own;
    data.config = { ...data.config, operations };
  }
  // Who gets the order, and where.
  if (data.config.order?.delivery) {
    const order = { ...data.config.order };
    delete order.delivery;
    data.config = { ...data.config, order };
    if (Object.keys(order).length === 0) delete data.config.order;
  }
  const file = JSON.parse(serializeProject(data, now)) as {
    project: { config: Record<string, unknown>; guests?: unknown };
  };
  if (data.guests.length === 0) delete file.project.guests;
  // Untouched settings come back as the schema's defaults; left out, the link stays short.
  const { config } = file.project;
  const untouched = {
    report: DEFAULT_REPORT,
    rooms: DEFAULT_ROOMS,
    notifications: DEFAULT_NOTIFICATIONS,
    migration: DEFAULT_MIGRATION,
    power: DEFAULT_POWER,
    windows: DEFAULT_WINDOWS,
    monitoring: DEFAULT_MONITORING,
  };
  for (const [key, value] of Object.entries(untouched))
    if (JSON.stringify(config[key]) === JSON.stringify(value)) delete config[key];
  const network = config.network as Record<string, unknown>;
  if (JSON.stringify(network.naming) === JSON.stringify(DEFAULT_NAMING)) delete network.naming;
  const storage = config.storage as Record<string, unknown>;
  if (JSON.stringify(storage.local) === JSON.stringify(DEFAULT_LOCAL)) delete storage.local;
  // The admin sources have no default of their own and always stay.
  const security = config.security as Record<string, unknown>;
  for (const [key, value] of Object.entries(DEFAULT_SECURITY))
    if (key !== 'adminSources' && JSON.stringify(security[key]) === JSON.stringify(value))
      delete security[key];
  const json = JSON.stringify(file);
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
  const parsed = parseProjectFile(json);
  return parsed.ok
    ? { ok: true, project: parsed.project }
    : { ok: false, error: { kind: 'invalid', errors: parsed.errors } };
}

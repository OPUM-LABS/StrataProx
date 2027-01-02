// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { hasStart } from '../src/model/startValues.ts';
import type { Updates } from './updates.ts';
import type { Activity } from './activity.ts';
import type { ProjectDeployment } from './deploy.ts';
import type { IsoBuilder } from './isoBuild.ts';
import type { Readings } from './readings.ts';
import { doingOf, doneBy, named, said } from './deeds.ts';
import type { Deployments } from './deployments.ts';
import type { GuestCreator } from './guests.ts';
import type { Journal } from './journal.ts';
import type { Deed, JournalState } from '../src/lib/journalEvents.ts';
import type { Projects } from './projects.ts';
import type { DhcpSettings, DhcpState, RoundKind, RoundStep } from '../src/lib/serviceTypes.ts';
import type { RoundRunner } from './rounds.ts';
import { backupApi, type BackupContext } from './backupApi.ts';
import type { Branding } from './branding.ts';
import type { Channels } from './channels.ts';
import type { NightMail } from './mail.ts';
import type { OldVms } from './oldVms.ts';
import type { Security } from './security.ts';
import { withoutNotes } from '../src/lib/withoutNotes.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import type { Right } from '../src/lib/rights.ts';
import type { ProjectInfo, StoredProject, User } from '../src/lib/serviceTypes.ts';
import { customerApi, type CustomerContext } from './customerApi.ts';
import { isCompared, parseFitChange, type CustomerFit } from '../src/lib/customerFit.ts';
import type { Customers } from './customers.ts';
import { fileApi } from './fileApi.ts';
import type { FileStore } from './fileStore.ts';
import { snippetApi, type Snippets } from './snippets.ts';
import type { Presence } from './presence.ts';
import { connectionsIn } from './projects.ts';
import type { Scope } from './scope.ts';
import { ServiceError, type Servers } from './servers.ts';

/** What the app asks for after the login, as JSON. */

export interface ApiAnswer {
  status: number;
  body: string | Buffer;
  /** Only of something that is no JSON. */
  type?: string;
}

const json = (status: number, value: unknown): ApiAnswer => ({
  status,
  body: JSON.stringify(value),
});

const STATUS: Record<ServiceError['code'], number> = {
  address: 400,
  input: 400,
  noAnswer: 502,
  otherHostKey: 409,
  known: 409,
  numberKnown: 409,
  busy: 409,
  stopped: 409,
  notFound: 404,
  exists: 409,
  short: 400,
  passphrase: 403,
  closed: 409,
  differs: 409,
  running: 409,
  dryFirst: 409,
  answered: 409,
  addresses: 400,
  names: 400,
  password: 403,
  proxmox: 409,
  rootLogin: 409,
  noSudo: 403,
  noIpFire: 409,
  noNas: 409,
  trueNas: 409,
  noHome: 409,
  homeOpen: 409,
  version: 400,
  noPassword: 409,
  passwordUsed: 409,
  taken: 409,
  noTool: 409,
  unknownIso: 422,
  oldIso: 409,
  overlap: 409,
  noRoom: 507,
  mailPassword: 400,
  noDhcp: 409,
  dhcpTaken: 409,
  dhcpRights: 403,
  denied: 403,
  inUse: 409,
  noVsphere: 409,
  licence: 400,
  licenceEnded: 400,
  logo: 400,
  backupKey: 409,
  backupFolder: 400,
  backupBusy: 409,
  backupFile: 400,
  backupDamaged: 422,
  backupNewer: 409,
  backupBefore: 507,
  backupCopy: 502,
  backupShell: 409,
  unlock: 403,
  filesFolder: 409,
  fileNewer: 409,
  fileGone: 404,
  snippetNewer: 409,
  snippetGone: 404,
  fileSize: 413,
};

export const statusFor = (code: ServiceError['code']): number => STATUS[code];

type Given = Record<string, unknown>;
const textIn = (given: Given, name: string) => {
  const v = given[name];
  return typeof v === 'string' ? v : '';
};

/** What a deployment and the reading before it both have: the ISO, and DHCP for the installer. */
interface Installer {
  iso: IsoBuilder;
  dhcpState: () => DhcpState;
  dhcpStart: (settings: DhcpSettings) => Promise<void>;
  dhcpStop: () => void;
}
async function installerApi(
  d: Installer,
  path: string,
  given: Given | null,
): Promise<ApiAnswer | null> {
  if (!given) {
    if (path === 'iso') return json(200, await d.iso.state());
    return path === 'dhcp' ? json(200, d.dhcpState()) : null;
  }
  switch (path) {
    case 'iso/download':
      await d.iso.download(textIn(given, 'name'));
      return json(200, {});
    case 'iso/build':
      d.iso.build(
        textIn(given, 'name'),
        textIn(given, 'url'),
        given.vlan === null || given.vlan === undefined ? null : Number(given.vlan),
      );
      return json(200, {});
    case 'iso/cancel':
      d.iso.cancel();
      return json(200, {});
    case 'iso/remove':
      d.iso.remove(textIn(given, 'name'));
      return json(200, {});
    case 'dhcp/start':
      await d.dhcpStart({
        card: textIn(given, 'card'),
        from: textIn(given, 'from'),
        to: textIn(given, 'to'),
        gateway: textIn(given, 'gateway'),
        dns: textIn(given, 'dns'),
      });
      return json(200, {});
    case 'dhcp/stop':
      d.dhcpStop();
      return json(200, {});
    default:
      return null;
  }
}

/** Requests under `/api/reading/<project id>`: servers that have no Proxmox VE yet. */
async function readingApi(
  r: Readings,
  id: string,
  path: string,
  given: Given | null,
): Promise<ApiAnswer | null> {
  if (path === '' && !given) return json(200, r.state(id));
  if (path === '' && given) {
    r.begin(id);
    return json(200, {});
  }
  if (path === 'forget' && given) {
    r.forget(id, textIn(given, 'machine'));
    return json(200, {});
  }
  if (path === 'end' && given) {
    r.end(id);
    return json(200, {});
  }
  if (path === 'ports' && !given) return json(200, { machines: r.liveOf(id) });
  if (path === 'stay' && given) {
    r.setStay(id, given.on === true);
    return json(200, {});
  }
  if (path === 'blink' && given) {
    r.blink(id, textIn(given, 'machine'), textIn(given, 'port'));
    return json(200, {});
  }
  if (path === 'leave' && given) {
    r.leave(id, textIn(given, 'machine'));
    return json(200, {});
  }
  if (!/^(iso|dhcp)(\/|$)/.test(path)) return null;
  return installerApi(
    {
      iso: r.iso(id),
      dhcpState: () => r.dhcpState(id),
      dhcpStart: (settings) => r.dhcpStart(id, settings),
      dhcpStop: () => r.dhcpStop(id),
    },
    path,
    given,
  );
}

/**
 * Requests under `/api/deploy/<project id>`, one deployment per project; `query` only for the
 * output of a run. `/api/deploy` alone lists them all.
 */
async function deployApi(
  all: Deployments,
  id: string,
  path: string,
  query: URLSearchParams,
  given: Given | null,
  { servers, customers }: Pick<Asked, 'servers' | 'customers'>,
): Promise<ApiAnswer | null> {
  const n = Number(/^log\/(\d{1,9})$/.exec(path)?.[1]);
  if (path === '' && !given) return json(200, { deployment: all.get(id)?.state() ?? null });
  if (path === '' && given) {
    await all.create(id, textIn(given, 'project'), textIn(given, 'passphrase'));
    return json(200, {});
  }
  if (path === 'end' && given) return json(200, { left: await all.end(id, given.force === true) });
  const d: ProjectDeployment = all.of(id);
  if (/^(iso|dhcp)(\/|$)/.test(path)) return installerApi(d, path, given);
  if (!given) {
    if (path === 'auto') return json(200, d.auto.state());
    if (n) return { status: 200, body: d.output(n, Number(query.get('from') ?? 0)) };
    return null;
  }
  const server = Number(given.server);
  switch (path) {
    case 'open':
      await d.open(textIn(given, 'passphrase'));
      return json(200, {});
    case 'close':
      d.close();
      return json(200, {});
    case 'scan':
      return json(200, await d.scan(server));
    case 'connect':
      d.connect(server, textIn(given, 'hostKey'));
      return json(200, {});
    case 'install':
      return json(200, await d.install(server, textIn(given, 'password')));
    case 'auto/password':
      d.auto.setPassword(textIn(given, 'password'));
      return json(200, {});
    case 'auto/assign': {
      const disks = (given.bootDisks ?? {}) as Given;
      d.auto.assign(
        textIn(given, 'machine'),
        server,
        textIn(given, 'managementMac'),
        {
          ...{ property: textIn(disks, 'property'), pattern: textIn(disks, 'pattern') },
          ...(Array.isArray(disks.serials) && {
            serials: disks.serials.slice(0, 16).map((x) => String(x).slice(0, 128)),
          }),
        },
        textIn(given, 'project'),
      );
      return json(200, {});
    }
    case 'auto/release':
      d.auto.release(textIn(given, 'machine'));
      return json(200, {});
    case 'keep-reading': {
      const r = await d.letRead(servers.readerBlock());
      if ('output' in r) return json(200, r);
      const known = servers.hostKeyOf(r.address) !== undefined;
      const made = servers.letIn(r.address, r.hostKey).id;
      if (!known) customers.giveServer(made, customers.ofProject(id));
      return json(200, { id: made });
    }
    case 'witness/block':
      return json(200, { block: await d.witnessBlock() });
    case 'witness/prepare':
      return json(200, await d.prepareWitness(textIn(given, 'password')));
    case 'backup/later':
      d.backupLater(given.later === true);
      return json(200, {});
    case 'witness/ready':
      d.witnessReady();
      return json(200, {});
    case 'run':
      void d.run(
        server,
        textIn(given, 'step'),
        textIn(given, 'project'),
        given.locale === 'de' ? 'de' : 'en',
        given.apply === true,
      );
      return json(202, {});
    case 'answer':
      await d.answer(server, Number(given.question), textIn(given, 'answer'));
      return json(200, {});
    case 'stop':
      await d.stopRun(server);
      return json(200, {});
    default:
      return null;
  }
}

/** Requests under `/api/guests/<project id>`: creating a guest of the project. */
async function guestApi(
  g: GuestCreator,
  id: string,
  path: string,
  given: Given | null,
): Promise<ApiAnswer | null> {
  if (!given) {
    if (path === '') return json(200, { job: g.state(id) });
    return path === 'read' ? { status: 200, body: g.read(id) } : null;
  }
  if (path === 'scan') return json(200, await g.scan(textIn(given, 'address')));
  if (path === 'forget') {
    g.forget(id);
    return json(200, {});
  }
  if (path !== 'run') return null;
  void g.run(id, {
    project: textIn(given, 'project'),
    guest: Number(given.guest),
    server: Number(given.server),
    address: textIn(given, 'address'),
    hostKey: textIn(given, 'hostKey'),
    password: textIn(given, 'password'),
    locale: given.locale === 'de' ? 'de' : 'en',
    apply: given.apply === true,
  });
  return json(202, {});
}

/** Requests under `/api/rounds/<project id>`: the steps of a round through its servers. */
function roundApi(
  r: RoundRunner,
  id: string,
  path: string,
  given: Given | null,
  query: URLSearchParams,
): ApiAnswer | null {
  // Which kinds of step the page is about; missing = all of them, as pages from before ask.
  const kinds = query.get('kinds')?.split(',');
  if (!given) {
    if (path === '') return json(200, { job: r.state(id, kinds) });
    return path === 'read' ? { status: 200, body: r.read(id, kinds) } : null;
  }
  if (path === 'forget') {
    r.forget(id, kinds);
    return json(200, {});
  }
  if (path === 'stop') {
    r.stopWaiting(id);
    return json(200, {});
  }
  if (path !== 'run') return null;
  void r.run(id, {
    project: textIn(given, 'project'),
    kind: textIn(given, 'kind') as RoundKind,
    step: textIn(given, 'step') as RoundStep,
    server: Number(given.server),
    ...(given.guest === undefined ? {} : { guest: Number(given.guest) }),
    ...(Array.isArray(given.guests) ? { guests: given.guests.slice(0, 1000).map(Number) } : {}),
    address: textIn(given, 'address'),
    hostKey: textIn(given, 'hostKey'),
    password: textIn(given, 'password'),
    locale: given.locale === 'de' ? 'de' : 'en',
  });
  return json(202, {});
}

/** Requests under `/api/projects`. */
function projectApi(
  { projects: p, customers, servers, presence, scope, me, build, by, files }: Asked,
  path: string,
  given: Given | null,
): ApiAnswer | null {
  const customerOf = (project: string) => customers.ofProject(project);
  /** Without the names of colleagues for whoever is none. */
  const shown = <T extends ProjectInfo>({ by: who, ...info }: T) => ({
    ...info,
    ...(who && scope.notes(info.id) && { by: who }),
    ...{ customer: customerOf(info.id), number: customers.numberOf('projects', info.id) },
    right: scope.project(info.id) ?? undefined,
  });
  /** Of projects they may not see, they hear no more than that there are some. */
  const fitFor = (customer: string, fit: CustomerFit | undefined): CustomerFit | undefined => {
    const theirs = p.ids().filter((x) => customerOf(x) === customer);
    const hidden = theirs.some((x) => !scope.project(x) && isCompared(fit, customer, x));
    // One that went to another customer is no longer told either.
    const seen = Object.entries(fit?.projects ?? {}).filter(
      ([x]) => theirs.includes(x) && scope.project(x),
    );
    const projects = Object.fromEntries(seen);
    if (!hidden) return fit && { ...fit, ...(fit.projects && { projects }) };
    return { ...{ projects, partial: true }, ...(fit?.link && { link: fit.link }) };
  };
  if (path === '') {
    if (given) return null;
    const { projects, deleted, purged, version, service } = p.list();
    // Those from before there were numbers, in the order somebody would look for them.
    customers.numberAll(
      'projects',
      [...projects].sort((a, b) => a.name.localeCompare(b.name)).map((x) => x.id),
    );
    const mine = projects.filter((x) => scope.project(x.id));
    return json(200, {
      ...{ service, version: `${version}:${customers.changes}:${scope.stamp}`, build, me },
      projects: mine.map((x) => {
        const open = by && scope.notes(x.id) ? presence.in(x.id, by) : [];
        return { ...shown(x), ...(open.length > 0 && { open }) };
      }),
      deleted: deleted.filter((id) => scope.project(id)),
      // The others drop what is not in their list anyway.
      purged: scope.admin ? purged : [],
      // One that is missing here may only be none of theirs any more.
      whole: scope.admin,
      customers: customers
        .list()
        .filter((c) => scope.seesCustomer(c.id))
        .map(({ id, name, number, logo, fit, start }) => ({
          ...{ id, name, number, logo, fit: fitFor(id, fit) },
          right: scope.customer(id) ?? undefined,
          ...(start && scope.makesFor(id) && { start }),
        })),
      // For whoever makes projects.
      ...(hasStart(customers.start) &&
        customers.list().some((c) => scope.makesFor(c.id)) && { start: customers.start }),
    });
  }
  if (path === 'deleted')
    return given
      ? null
      : json(200, {
          deleted: p
            .deletedProjects()
            .filter((x) => scope.project(x.id) === 'edit')
            .map(shown),
        });
  const [, key, what] = /^deleted\/([0-9A-Za-z-]{1,80})\/(restore|purge)$/.exec(path) ?? [];
  if (key) {
    if (!given) return null;
    const id = p.deletedId(key);
    if (!id || scope.project(id) !== 'edit') throw new ServiceError('notFound');
    if (what === 'restore') return json(200, p.undelete(key));
    // For good: only whoever looks after StrataProx.
    if (!scope.admin) return json(403, { error: 'role' });
    p.purge(id);
    files?.detach(id);
    return json(200, {});
  }
  const [, id, action, n] =
    /^([0-9a-f-]{36})(?:\/(remove|revisions|restore|mark|number)(?:\/(\d{1,9}))?)?$/.exec(path) ??
    [];
  if (!id || (n && action !== 'revisions')) return null;
  const isNew = !p.ids().includes(id);
  const right = scope.project(id);
  if (!given) {
    // The same answer as for one that is not there.
    if (!right) throw new ServiceError('notFound');
    const read = ({ by: who, ...s }: StoredProject) =>
      scope.notes(id) ? { ...s, ...(who && { by: who }) } : { ...s, text: noteless(s.text) };
    if (action === 'revisions')
      return json(200, n ? read(p.revision(id, Number(n))) : { revisions: p.revisions(id).map(shown) }); // prettier-ignore
    return action ? null : json(200, read(p.get(id)));
  }
  if (action === 'revisions') return null;
  const base = given.base === null ? null : Number(given.base);
  // A new one belongs to the customer it is made for; everything else to whoever may change it.
  const making = isNew && base === null && !action;
  const customer = textIn(given, 'customer') || customers.ofProject(id);
  // Under the ID of a deleted one, that one would come along to whoever makes the new one.
  if (making && customer !== customerOf(id) && p.wasDeleted(id)) throw new ServiceError('notFound');
  if (making ? !scope.makesFor(customer) || !customers.has(customer) : right !== 'edit')
    throw new ServiceError(right || making ? 'denied' : 'notFound');
  if (!action || action === 'restore') {
    // It says itself what it reads: nobody gets at a connection by naming it.
    const before = new Set(p.connections(id));
    const wanted = action ? [] : connectionsIn(textIn(given, 'text'));
    const theirs = making ? customer : customerOf(id);
    const mayUse = (s: string) =>
      scope.server(s) !== null && (scope.admin || customers.ofServer(s) === theirs);
    if (wanted.some((s) => !before.has(s) && servers.has(s) && !mayUse(s)))
      throw new ServiceError('denied');
  }

  if (action === 'number') {
    if (isNew) throw new ServiceError('notFound');
    const there = new Set([...p.ids(), ...p.deletedProjects().map((x) => x.id)]);
    customers.setNumber('projects', id, textIn(given, 'number'), (x) => there.has(x));
    return json(200, {});
  }
  if (action === 'mark') return json(200, p.mark(id, textIn(given, 'name')));
  if (base !== null && !Number.isInteger(base)) throw new ServiceError('input');
  const r =
    action === 'remove'
      ? base === null
        ? null
        : p.remove(id, base)
      : action === 'restore'
        ? base === null
          ? null
          : p.restore(id, base, Number(given.revision), by)
        : p.save(id, base, textIn(given, 'text'), { tag: textIn(given, 'tag'), by });
  if (!r) throw new ServiceError('input');
  if (making) {
    customers.giveProject(id, customer);
    customers.numberAll('projects', [id]);
  }
  // What an administrator connected for it is this customer's from now on.
  if (scope.admin && 'revision' in r)
    for (const s of p.connections(id))
      if (servers.has(s) && p.using(s).every((x) => customerOf(x) === customerOf(id)))
        customers.giveServer(s, customerOf(id));
  return 'conflict' in r ? json(409, { error: 'conflict', project: r.conflict }) : json(200, r);
}

function givenIn(body: string): Given {
  try {
    const v: unknown = JSON.parse(body || '{}');
    if (v && typeof v === 'object') return v as Given;
  } catch {
    // Below.
  }
  throw new ServiceError('input');
}

/** Who asks, and everything an answer can come from. */
export interface Asked {
  servers: Servers;
  /** null when the container may only read. */
  deployments: Deployments | null;
  projects: Projects;
  customers: Customers;
  presence: Presence;
  guests?: GuestCreator | null;
  rounds?: RoundRunner | null;
  mail?: NightMail | null;
  oldVms?: OldVms | null;
  /** Other ways for the same report. */
  channels?: Channels | null;
  branding?: Branding | null;
  security?: Security | null;
  updates?: Updates | null;
  activity?: Activity | null;
  /** The files of customers; missing in most tests. */
  files?: FileStore | null;
  snippets?: Snippets | null;
  scope: Scope;
  /** For administrators: what customers are changed with. */
  customerContext?: CustomerContext | null;
  /** The same for the backup of StrataProx itself. */
  backup?: BackupContext | null;
  /** The log of who did what, and how something of this person comes into it. */
  journal?: Journal | null;
  note?: (deed: Deed, refused?: boolean) => void;
  /** What the first account is called. */
  first?: string;
  /** Of the page this service hands out. */
  build?: string;
  /** Who asks, when several people can sign in. */
  by?: string;
  me?: Pick<User, 'name' | 'role' | 'shown'>;
  /** Tells the browsers of one person apart. */
  browser?: string;
}

/** A project file for somebody from outside. */
function noteless(text: string): string {
  const read = parseProjectFile(text);
  return read.ok ? serializeProject(withoutNotes(read.project)) : '';
}

/** null = no such path. `body` is the text of a POST, null for a GET. */
export async function api(
  asked: Asked,
  path: string,
  query: URLSearchParams,
  body: string | null,
): Promise<ApiAnswer | null> {
  const { note, customers } = asked;
  const doing = body !== null && note ? doingOf(asked, path, body) : null;
  const r = await answer(asked, path, query, body);
  if (!doing || !note || !r) return r;
  // Of what belongs to others they only hear that it is not there; the log knows better.
  const hidden = r.status === 404 && !asked.scope.admin && !!(doing.projectName || doing.about);
  const refused = hidden || (r.status === 403 && /"error":"(denied|role)"/.test(String(r.body)));
  const deed = refused ? said(doing) : doneBy(doing, r);
  if (deed) note(named(deed, customers), refused);
  return r;
}

async function answer(
  asked: Asked,
  path: string,
  query: URLSearchParams,
  body: string | null,
): Promise<ApiAnswer | null> {
  const { servers, deployments, guests, rounds, mail, channels, security, activity } = asked;
  const { scope, customers, by, branding } = asked;
  /** A project names its connections itself, so only those of the same customer count. */
  const usersOf = (server: string) =>
    asked.projects
      .using(server)
      .filter((p) => customers.ofProject(p) === customers.ofServer(server));
  /** Of one that is not theirs they hear no more than of one that is not there. */
  const onlyWith = (server: string, needed: Right = 'view') => {
    const right = scope.server(server);
    if (!right) throw new ServiceError('notFound');
    if (needed === 'edit' && right !== 'edit') throw new ServiceError('denied');
  };
  try {
    const own = /^\/api\/customers(?:\/([a-z]+))?$/.exec(path);
    if (own) {
      if (!scope.admin || !asked.customerContext) return null;
      const r = customerApi(
        asked.customerContext,
        own[1] ?? '',
        body === null ? null : givenIn(body),
      );
      return r && json('error' in r ? 400 : 200, r);
    }
    const saved = /^\/api\/backup(?:\/([a-z/]+))?$/.exec(path);
    if (saved) {
      if (!scope.admin || !asked.backup) return null;
      const given = body === null ? null : givenIn(body);
      const r = await backupApi(asked.backup, saved[1] ?? '', given);
      return r && json('error' in r ? 400 : 200, r);
    }
    const kept = /^\/api\/files(?:\/([a-z0-9]+))?$/.exec(path);
    if (kept) {
      const { files } = asked;
      if (!files) return null;
      const given = body === null ? null : givenIn(body);
      const r = fileApi({ files, customers, projects: asked.projects, scope, by }, kept[1] ?? '', given); // prettier-ignore
      return r && json(200, r);
    }
    const noted = /^\/api\/snippets(?:\/([a-z]+))?$/.exec(path);
    if (noted) {
      const { snippets } = asked;
      if (!snippets) return null;
      const given = body === null ? null : givenIn(body);
      const r = snippetApi({ snippets, customers, scope, by }, noted[1] ?? '', given);
      return r && json(200, r);
    }
    const fit = /^\/api\/customer-fit\/(own|[0-9a-f]{12})$/.exec(path)?.[1];
    if (fit) {
      if (body === null) return null;
      if (!scope.seesCustomer(fit)) throw new ServiceError('notFound');
      if (scope.customer(fit) !== 'edit') throw new ServiceError('denied');
      const change = parseFitChange(givenIn(body));
      if (!change) throw new ServiceError('input');
      customers.setFit(fit, change, by ?? '');
      return json(200, {});
    }
    const picture = /^\/api\/customer-logo\/(own|[0-9a-f]{12})$/.exec(path)?.[1];
    if (picture) {
      const logo = body === null && scope.seesCustomer(picture) ? customers.logoOf(picture) : null;
      if (!logo) throw new ServiceError('notFound');
      return { status: 200, body: logo.data, type: logo.type };
    }
    const deploy = /^\/api\/deploy(?:\/([0-9a-f-]{36}|legacy)(?:\/(.*))?)?$/.exec(path);
    // A container installed only to read has none of this.
    if (deploy && !deployments) return null;
    const reading = /^\/api\/reading\/([0-9a-f-]{36})(?:\/(.*))?$/.exec(path);
    if (reading && !deployments) return null;
    const create = /^\/api\/guests\/([0-9a-f-]{36})(?:\/(\w+))?$/.exec(path);
    if (create && !guests) return null;
    const round = /^\/api\/rounds\/([0-9a-f-]{36})(?:\/(\w+))?$/.exec(path);
    if (round && !rounds) return null;
    const project = /^\/api\/projects(?:\/(.*))?$/.exec(path);
    const [, id, action, day] =
      /^\/api\/servers\/([0-9a-f]{16})\/(read|stop|look|remove|history|connect|disconnect)(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(
        path,
      ) ?? [];
    const holes = /^\/api\/security(?:\/([0-9a-f]{16})(?:\/(check|accept|take-back))?)?$/.exec(
      path,
    );
    if (holes && !security) return null;
    if (body === null) {
      if (holes?.[1] && !holes[2]) {
        onlyWith(holes[1]);
        return json(200, security!.state(holes[1]));
      }
      if (deploy && !deploy[1]) return json(200, { deployments: deployments!.list() });
      if (deploy)
        return await deployApi(deployments!, deploy[1]!, deploy[2] ?? '', query, null, asked);
      if (reading)
        return await readingApi(deployments!.readings, reading[1]!, reading[2] ?? '', null);
      if (project) {
        // The page says with it which one it has open.
        const open = query.get('open') ?? '';
        if (!project[1] && by && asked.browser && scope.project(open))
          asked.presence.look(asked.browser, by, open);
        return projectApi(asked, project[1] ?? '', null);
      }
      if (create) return await guestApi(guests!, create[1]!, create[2] ?? '', null);
      if (round) return roundApi(rounds!, round[1]!, round[2] ?? '', null, query);
      if (path === '/api/activity' && activity)
        return json(200, {
          items: activity
            .list(scope.admin, scope.admin ? deployments : null)
            .filter(
              (i) =>
                (!i.server || scope.server(i.server)) && (!i.project || scope.project(i.project)),
            ),
          unsent: scope.admin ? [...(mail?.unsent() ?? []), ...(channels?.unsent() ?? [])] : [],
          backup: scope.admin ? (asked.backup?.backups.trouble() ?? null) : null,
          self: scope.admin ? (asked.backup?.backups.standing() ?? null) : null,
          newer: scope.admin ? (asked.updates?.notice() ?? null) : null,
        });
      if (path === '/api/servers') {
        const { servers: list, key, ...state } = servers.state();
        const mine = list.flatMap((s) => {
          const right = scope.server(s.id);
          if (!right) return [];
          const users = usersOf(s.id);
          const seen = users.filter((p) => scope.project(p));
          return [
            {
              ...{ ...s, right, customer: customers.ofServer(s.id) },
              usedBy: seen.map((p) => ({ id: p, name: asked.projects.nameOf(p) })),
              ...(seen.length < users.length ? { usedElsewhere: true as const } : {}),
            },
          ];
        });
        // The key is for whoever connects servers.
        return json(200, { ...state, key: scope.admin ? key : '', servers: mine });
      }
      if (path === '/api/security/count' && security)
        return json(
          200,
          security.count(
            query
              .getAll('of')
              .slice(0, 100)
              .filter((s) => scope.server(s)),
          ),
        );
      if (path === '/api/security/attacks' && security)
        return json(200, security.attacks(query.getAll('maker').slice(0, 100)));
      if (path === '/api/mail' && mail) return json(200, mail.state());
      if (path === '/api/channels' && channels) return json(200, { channels: channels.list() });
      // On every document, so everybody who can make one gets it; the licence is for administrators.
      if (path === '/api/branding' && branding)
        return json(200, {
          brand: branding.brand(),
          ...(scope.admin && { all: branding.all() }),
        });
      if (path === '/api/version' && asked.updates && scope.admin)
        return json(200, asked.updates.state());
      if (path === '/api/journal' && asked.journal && scope.admin) {
        const days = Math.min(366, Math.max(1, Number(query.get('days')) || 30));
        const state: JournalState = { ...asked.journal.list(days), first: asked.first ?? '' };
        return json(200, state);
      }
      if (id) onlyWith(id);
      if (id && action === 'read' && !day) return { status: 200, body: servers.newest(id) };
      if (id && action === 'history')
        return day
          ? { status: 200, body: servers.dayRead(id, day) }
          : json(200, { days: servers.days(id) });
      return null;
    }
    const given = givenIn(body);
    if (holes && !holes[1]) {
      security!.switch(given.on === true);
      return json(200, {});
    }
    if (holes?.[1]) onlyWith(holes[1], 'edit');
    if (id) onlyWith(id, 'edit');
    if (holes?.[2] === 'accept') {
      security!.accept(holes[1]!, given, by ?? '');
      return json(200, {});
    }
    if (holes?.[2] === 'take-back') {
      security!.takeBack(holes[1]!, given.key);
      return json(200, {});
    }
    if (holes?.[2]) {
      void security!.check(holes[1]!);
      return json(202, {});
    }
    if (reading)
      return await readingApi(deployments!.readings, reading[1]!, reading[2] ?? '', given);
    if (deploy && !deploy[1]) return null;
    if (deploy)
      return await deployApi(deployments!, deploy[1]!, deploy[2] ?? '', query, given, asked);
    if (project) return projectApi(asked, project[1] ?? '', given);
    if (create) return await guestApi(guests!, create[1]!, create[2] ?? '', given);
    if (round) return roundApi(rounds!, round[1]!, round[2] ?? '', given, query);
    const text = (name: string) => textIn(given, name);
    if (path === '/api/mail' && mail) {
      mail.save(given);
      return json(200, {});
    }
    if (path === '/api/mail/test' && mail) return json(200, await mail.test());
    if (path === '/api/mail/off' && mail) {
      mail.off();
      return json(200, {});
    }
    const old = asked.oldVms;
    const platform = given.platform === 'hyperv' ? 'hyperv' : 'vmware';
    if (path === '/api/old-vms/look' && old)
      return json(200, await old.look(platform, text('address')));
    if (path === '/api/old-vms/read' && old)
      return json(200, await old.read(platform, text('address'), text('proof'), text('user'), text('password'))); // prettier-ignore
    if (path === '/api/channels' && channels) return json(200, { id: channels.save(given) });
    if (path === '/api/channels/test' && channels)
      return json(200, await channels.test(text('id')));
    if (path === '/api/channels/remove' && channels) {
      channels.remove(text('id'));
      return json(200, {});
    }
    if (path === '/api/branding' && branding) {
      branding.change(given);
      return json(200, {});
    }
    if (path === '/api/branding/licence' && branding) {
      branding.setLicence(text('text'));
      return json(200, {});
    }
    if (path === '/api/branding/remove' && branding) {
      branding.removeLicence();
      return json(200, {});
    }
    const { updates } = asked;
    if (path === '/api/version' && updates && scope.admin) {
      updates.switch(given.on === true);
      if (given.on === true) await updates.look();
      return json(200, updates.state());
    }
    if (path === '/api/version/look' && updates && scope.admin) {
      await updates.look();
      return json(200, updates.state());
    }
    if (path === '/api/servers/scan') return json(200, await servers.scan(text('address')));
    if (path === '/api/servers/cluster')
      return json(
        200,
        await servers.readCluster(text('address'), text('hostKey'), text('password')),
      );
    if (path === '/api/servers/cluster/stop')
      return json(200, { stopped: servers.stopCluster(text('address')) });
    // The same for how it is just now: any server that answers will do.
    if (path === '/api/servers/look')
      return json(
        200,
        await servers.readCluster(text('address'), text('hostKey'), text('password'), true),
      );
    if (path === '/api/servers/connect')
      return json(
        200,
        await servers.connect(
          ...([text('address'), text('hostKey'), text('password')] as const),
          given.machine === true ? text('user') || 'root' : undefined,
          given.nas === true,
          given.ipfire === true,
        ),
      );
    if (path === '/api/servers') {
      const kind = given.ipfire === true ? 'ipfire' : given.firewall === true ? 'firewall' : given.nas === true ? 'nas' : given.machine === true ? 'machine' : ''; // prettier-ignore
      const made = servers.add(text('address'), text('hostKey'), kind, text('user'));
      if (customers.has(text('customer'))) customers.giveServer(made, text('customer'));
      return json(200, { id: made });
    }
    if (path === '/api/servers/nas')
      return json(200, {
        id: servers.enterNas(text('id'), text('name'), text('system'), text('version')),
      });
    if (path === '/api/servers/schedule') {
      servers.schedule({ at: text('at'), keepDays: Number(given.keepDays) });
      return json(200, {});
    }
    if (day) return null;
    if (id && action === 'read') {
      const peers = Array.isArray(given.peers) ? given.peers.map(String) : [];
      void servers.read(id, peers);
      return json(202, {});
    }
    if (id && action === 'stop') return json(200, { stopped: servers.stopRead(id) });
    if (id && action === 'look') return json(200, await servers.look(id));
    if (id && action === 'connect')
      return json(200, await servers.reconnect(id, text('password'), text('user')));
    if (id && (action === 'disconnect' || action === 'remove')) {
      // The page may not know yet that somebody uses it: only those it has named were agreed to.
      const named = [given.project, ...(Array.isArray(given.others) ? given.others : [])];
      if (usersOf(id).some((p) => !named.includes(p))) throw new ServiceError('inUse');
    }
    if (id && action === 'disconnect') {
      const gone = await servers.disconnect(id, text('password'), text('user'));
      if ('ok' in gone) security?.forget(id);
      return json(200, gone);
    }
    if (id && action === 'remove') {
      servers.remove(id);
      security?.forget(id);
      return json(200, {});
    }
    return null;
  } catch (e) {
    if (e instanceof ServiceError) return json(STATUS[e.code], { error: e.code });
    throw e;
  }
}

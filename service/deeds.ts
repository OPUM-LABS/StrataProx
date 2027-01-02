// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { StartValuesSchema, type StartValues } from '../src/model/startValues.ts';
import { approvedBy } from '../src/engine/approval.ts';
import { fileDeed } from './fileApi.ts';
import { changedKeys } from '../src/engine/whatChanged.ts';
import { readLicence } from '../src/lib/licence.ts';
import type { Deed, JournalEvent } from '../src/lib/journalEvents.ts';
import { OWN_CUSTOMER } from '../src/lib/rights.ts';
import type { UserInfo } from '../src/lib/serviceTypes.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { parseProjectFile } from '../src/model/projectFile.ts';
import type { ApiAnswer, Asked } from './api.ts';
import type { Customers } from './customers.ts';
import type { Projects } from './projects.ts';

/**
 * What a request does, for the log of who did what. Said before it is done, as what it is about
 * may be gone afterwards. A request that changes something must stand here, or among those that
 * are left out on purpose; tests/journal.test.ts goes through all of them.
 */

type Given = Record<string, unknown>;
/** `after`: what is only known once it is done; null = it came to nothing. */
export type Doing = Deed & { after?: (answer: Record<string, unknown>) => Partial<Deed> | null };
/** null = left out on purpose; undefined = nobody has thought of it. */
type Said = Doing | null | undefined;

const text = (given: Given, name: string) => {
  const v = given[name];
  return typeof v === 'string' ? v.trim() : '';
};
/** Only when something is asked with a password on the server, and it went well. */
const only = (field: string) => (answer: Record<string, unknown>) => (field in answer ? {} : null);

function projectDeed(asked: Asked, path: string, given: Given): Said {
  const { projects, customers } = asked;
  const of = (id: string, event: JournalEvent, name = projects.nameOf(id)): Doing => ({
    ...{ event, project: id, projectName: name, customer: customers.ofProject(id) },
  });
  const [, key, what] = /^deleted\/([^/]+)\/(restore|purge)$/.exec(path) ?? [];
  if (key) {
    const one = projects.deletedProjects().find((d) => d.key === key);
    return one && of(one.id, what === 'purge' ? 'projectPurged' : 'projectBack', one.name);
  }
  const [, id, action] = /^([0-9a-f-]{36})(?:\/(remove|restore|mark|number))?$/.exec(path) ?? [];
  if (!id) return undefined;
  if (action === 'remove') return of(id, 'projectDeleted');
  if (action === 'restore')
    return { ...of(id, 'versionRestored'), detail: String(Number(given.revision)) };
  if (action === 'number') return { ...of(id, 'projectNumbered'), detail: text(given, 'number') };
  if (action === 'mark') return { ...of(id, 'versionNamed'), detail: text(given, 'name') };
  const next = parseProjectFile(text(given, 'text'));
  const name = next.ok ? next.project.config.meta.name : projects.nameOf(id);
  if (!projects.ids().includes(id))
    return {
      ...of(id, 'projectAdded', name),
      customer: text(given, 'customer') || customers.ofProject(id),
    };
  const now = parseProjectFile(projects.get(id).text);
  const keys = next.ok && now.ok ? changedKeys(now.project, next.project) : [];
  // Only what was read from the servers: nobody has changed anything.
  return next.ok && now.ok && keys.length === 0
    ? null
    : {
        ...of(id, 'projectChanged', name),
        keys,
        ...(next.ok && now.ok && stepOf(now.project, next.project)),
      };
}

/** Steps with a name of their own: they are not lost among the settings that were changed. */
function stepOf(was: ProjectData, is: ProjectData): Pick<Deed, 'event' | 'detail' | 'keys'> | null {
  const read = (p: ProjectData) => Object.keys(p.servers).length > 0;
  // All of the design comes from the servers then: nobody has typed the settings in.
  if (is.config.meta.running && !was.config.meta.running && read(is) && !read(was))
    return { event: 'clusterTaken', keys: [] };
  const without = (k: string) => changedKeys(was, is).filter((x) => x !== k);
  if (!was.recordSigned !== !is.recordSigned)
    return {
      event: is.recordSigned ? 'recordSigned' : 'recordBack',
      keys: without('recordSigned'),
    };
  if (was.approval?.at !== is.approval?.at)
    return { event: is.approval ? 'planApproved' : 'approvalBack', detail: is.approval ? approvedBy(is.approval) : '', keys: without('approval') }; // prettier-ignore
  const [before, after] = [was.change, is.change];
  if (before?.startedAt === after?.startedAt) return null;
  const keys = changedKeys(was, is).filter((k) => !['change', 'history', 'asRuns'].includes(k));
  // One that waited for a repair goes on: nobody has begun it now.
  if (after && before?.paused?.change.startedAt !== after.startedAt)
    return { event: 'changeBegun', detail: after.name, keys };
  const done = (is.history?.length ?? 0) > (was.history?.length ?? 0) && is.history?.at(-1)?.left === undefined; // prettier-ignore
  return { event: done ? 'changeDone' : 'changeDropped', detail: before!.name, keys };
}

/** `reading`: of servers without Proxmox VE, for the design; it has the same ISO and DHCP. */
function deployDeed(asked: Asked, id: string, path: string, given: Given, reading = false): Said {
  const { projects, customers, deployments } = asked;
  const state = deployments?.get(id)?.state();
  const host = (n: unknown) =>
    [...(state?.servers ?? []), state?.backup, state?.witness].find((s) => s?.index === Number(n))
      ?.hostname ?? '';
  const of = (event: JournalEvent, about = '', detail = ''): Doing => ({
    ...{ event, project: id, projectName: projects.nameOf(id) || state?.project || '' },
    customer: customers.ofProject(id),
    ...(about && { about }),
    ...(detail && { detail }),
  });
  switch (path) {
    case '':
      return of(reading ? 'readingStarted' : 'deployStarted');
    case 'end':
      return of(reading ? 'readingEnded' : 'deployEnded');
    case 'forget':
      return of('machineReleased');
    // Of this moment: nothing is kept of it.
    case 'stay':
    case 'blink':
    case 'leave':
      return null;
    case 'open':
      return of('deployOpened');
    case 'close':
      return of('deployClosed');
    case 'connect':
      return of('deployConnected', host(given.server));
    case 'install':
      return of('deployKey', host(given.server));
    case 'auto/password':
      return of('installPassword');
    case 'auto/assign':
      return of('machineAssigned', host(given.server));
    case 'auto/release':
      return of('machineReleased');
    case 'iso/download':
      return of('isoDownloaded', text(given, 'name'));
    case 'iso/upload':
      return of('isoUploaded');
    case 'iso/build':
      return of('isoBuilt', text(given, 'name'));
    case 'iso/remove':
      return of('isoRemoved', text(given, 'name'));
    case 'dhcp/start':
      return of('dhcpOn', text(given, 'card'), `${text(given, 'from')} – ${text(given, 'to')}`);
    case 'dhcp/stop':
      return of('dhcpOff');
    case 'witness/prepare':
      return of('witnessPrepared', host(-1));
    case 'backup/later':
      return of('backupLater', host(0));
    case 'witness/ready':
      return of('witnessReady', host(-1));
    case 'run': {
      const one = of('script', host(given.server), text(given, 'step'));
      return given.apply === true ? one : { ...one, dry: true };
    }
    case 'keep-reading':
      return { ...of('connectionAdded', state?.servers[0]?.address), after: only('id') };
    // Never what was answered: it can be a password.
    case 'answer':
      return of('scriptAnswered', host(given.server));
    case 'stop':
      return of('scriptStopped', host(given.server));
    // Only look, or stop what is under way for the page.
    case 'scan':
    case 'iso/cancel':
    case 'witness/block':
      return null;
    default:
      return undefined;
  }
}

function customerDeed({ customers, projects, servers }: Asked, path: string, given: Given): Said {
  const id = text(given, 'id');
  switch (path) {
    // The login notes them (login.ts), with who has left.
    case 'add':
    case 'leave':
      return null;
    case 'rename':
      return { event: 'customerRenamed', customer: id, about: customers.nameOf(id), detail: text(given, 'name') }; // prettier-ignore
    case 'number':
      return { event: 'customerNumbered', customer: id, about: customers.nameOf(id), detail: text(given, 'number') }; // prettier-ignore
    case 'project': {
      const project = text(given, 'project');
      return { event: 'projectMoved', project, projectName: projects.nameOf(project), customer: id }; // prettier-ignore
    }
    case 'server':
      return { event: 'connectionMoved', customer: id, about: serverName(servers, text(given, 'server')) }; // prettier-ignore
    case 'mail':
      return { event: 'customerMail', customer: id };
    case 'logo':
      return { event: 'customerLogo', customer: id };
    case 'start':
      return {
        ...(id ? { event: 'customerStart' as const, customer: id } : { event: 'startChanged' as const }), // prettier-ignore
        detail: startDetail(id ? customers.startOf(id) : customers.start, given.values),
      };
    default:
      return undefined;
  }
}

/** Which fields are different, `pattern,domain`; never what stands in them. */
function startDetail(was: StartValues, given: unknown): string {
  const now = (given ?? {}) as Record<string, unknown>;
  const before = was as Record<string, unknown>;
  const print = (v: unknown) => JSON.stringify(v ?? '');
  return Object.keys(StartValuesSchema.shape)
    .filter((k) => print(before[k]) !== print(now[k]))
    .join(',');
}

function serverName(servers: Asked['servers'], id: string): string {
  const s = servers.state().servers.find((x) => x.id === id);
  return s ? s.last?.name || s.address : '';
}

/** Which one, never what is in it. */
function snippetDeed({ snippets }: Asked, path: string, given: Given): Said {
  if (path !== 'save' && path !== 'remove') return undefined;
  const now = snippets?.find(text(given, 'id'));
  const customer = path === 'save' ? text(given, 'customer') : (now?.customer ?? '');
  return {
    event: path === 'remove' ? 'snippetRemoved' : text(given, 'id') ? 'snippetChanged' : 'snippetAdded', // prettier-ignore
    about: now?.title || text(given, 'title').trim().slice(0, 120),
    ...(customer && { customer }),
  };
}

function filesDeed({ files, projects }: Asked, path: string, given: Given): Said {
  if (path === 'begin') return { event: 'filesFolder', about: files?.dir ?? '' };
  const events: Record<string, JournalEvent> = {
    ...{ change: 'fileChanged', remove: 'fileRemoved' },
    ...{ back: 'fileBack', purge: 'filePurged' },
  };
  const event = events[path];
  if (!event) return undefined;
  const file = files?.list((f) => f.id === given.id)[0];
  if (!file) return { event };
  const name = text(given, 'name').trim();
  return {
    ...fileDeed({ projects }, event, file),
    ...(path === 'change' && name && name !== file.name && { detail: name }),
  };
}

/** Of StrataProx itself; never the passphrase. */
function backupDeed(path: string, given: Given): Said {
  const about = text(given, 'name');
  switch (path) {
    case 'plan':
      return { event: given.on === true ? 'backupOn' : 'backupOff', detail: text(given, 'at') };
    case 'passphrase':
      return { event: 'backupPassphrase' };
    case 'make':
      return { event: 'backupMade', after: ({ name }) => ({ about: String(name) }) };
    case 'remove':
      return { event: 'backupDeleted', about };
    case 'open':
      return { event: 'backupOpened', about };
    case 'restore':
      return {
        event: 'backupRestored',
        about,
        after: (r) => ('before' in r ? { detail: String(r.before) } : null),
      };
    case 'target':
      return { event: 'backupTarget', about: text(given, 'address') };
    case 'target/off':
      return { event: 'backupTargetOff' };
    case 'target/fetch':
      return { event: 'backupUploaded', about };
    // Only looks, or does what the schedule does as well.
    case 'close':
    case 'target/scan':
    case 'target/copy':
    case 'target/list':
      return null;
    default:
      return undefined;
  }
}

/** `path` = that of a POST under `/api`. */
export function deedOf(asked: Asked, path: string, given: Given): Said {
  const { servers, customers, guests, rounds, projects, security, channels } = asked;
  const [, project] = /^\/api\/projects\/(.+)$/.exec(path) ?? [];
  if (project) return projectDeed(asked, project, given);
  const deploy = /^\/api\/deploy\/([0-9a-f-]{36}|legacy)(?:\/(.*))?$/.exec(path);
  if (deploy) return deployDeed(asked, deploy[1]!, deploy[2] ?? '', given);
  const reading = /^\/api\/reading\/([0-9a-f-]{36})(?:\/(.*))?$/.exec(path);
  if (reading) return deployDeed(asked, reading[1]!, reading[2] ?? '', given, true);
  const [, fit] = /^\/api\/customer-fit\/(own|[0-9a-f]{12})$/.exec(path) ?? [];
  if (fit) {
    const accept = given.accept as { print?: unknown } | undefined;
    return {
      event: !accept ? 'fitChanged' : accept.print ? 'fitAccepted' : 'fitTakenBack',
      customer: fit,
    };
  }
  const [, customer] = /^\/api\/customers\/([a-z]+)$/.exec(path) ?? [];
  if (customer) return customerDeed(asked, customer, given);
  const [, what, id, action] = /^\/api\/(guests|rounds)\/([0-9a-f-]{36})\/(\w+)$/.exec(path) ?? [];
  if (id) {
    // Put away from the page, or only the key of a server looked at.
    if (
      action === 'forget' ||
      (what === 'rounds' && action === 'stop') ||
      (what === 'guests' && action === 'scan')
    )
      return null;
    if (action !== 'run') return undefined;
    const of = { project: id, projectName: projects.nameOf(id), customer: customers.ofProject(id) };
    if (what === 'rounds')
      return {
        ...{ event: 'roundStep', ...of, detail: `${text(given, 'kind')}.${text(given, 'step')}` },
        after: () => ({ about: rounds?.state(id)?.host || text(given, 'address') }),
      };
    return {
      ...{ event: given.apply === true ? 'guestCreated' : 'guestTried', ...of },
      after: () => {
        const job = guests?.state(id);
        return { about: job?.name ?? '', detail: job?.host ?? text(given, 'address') };
      },
    };
  }
  const [, holes, hole] = /^\/api\/security\/([0-9a-f]{16})\/([a-z-]+)$/.exec(path) ?? [];
  if (holes) {
    const of = { customer: customers.ofServer(holes), detail: serverName(servers, holes) };
    if (hole === 'check') return null;
    if (hole === 'accept')
      return { event: 'holeAccepted', ...of, about: `${text(given, 'hole')}, ${text(given, 'package')}` }; // prettier-ignore
    if (hole !== 'take-back') return undefined;
    const known = security?.state(holes).accepted.find((a) => a.key === given.key);
    return { event: 'holeTakenBack', ...of, about: known ? `${known.hole}, ${known.package}` : '' };
  }
  const [, server, act] = /^\/api\/servers\/([0-9a-f]{16})\/([a-z]+)$/.exec(path) ?? [];
  if (server) {
    const of = { customer: customers.ofServer(server), about: serverName(servers, server) };
    if (act === 'read') return { event: 'serverRead', ...of };
    if (act === 'stop')
      return { event: 'readStopped', ...of, after: ({ stopped }) => (stopped ? {} : null) };
    if (act === 'look') return { event: 'serverLooked', ...of };
    if (act === 'remove') return { event: 'connectionRemoved', ...of };
    if (act === 'connect') return { event: 'connectionRenewed', ...of, after: only('id') };
    if (act === 'disconnect') return { event: 'connectionEnded', ...of, after: only('ok') };
    return undefined;
  }
  const [, kept] = /^\/api\/files\/([a-z]+)$/.exec(path) ?? [];
  if (kept) return filesDeed(asked, kept, given);
  const [, noted] = /^\/api\/snippets\/([a-z]+)$/.exec(path) ?? [];
  if (noted) return snippetDeed(asked, noted, given);
  const [, own] = /^\/api\/backup\/([a-z/]+)$/.exec(path) ?? [];
  if (own) return backupDeed(own, given);
  const address = text(given, 'address');
  switch (path) {
    case '/api/security':
      return { event: given.on === true ? 'holesOn' : 'holesOff' };
    case '/api/version':
      return { event: given.on === true ? 'newerOn' : 'newerOff' };
    // It only looks.
    case '/api/version/look':
    case '/api/servers/scan':
      return null;
    case '/api/servers/cluster':
      return { event: 'clusterRead', about: address };
    case '/api/servers/cluster/stop':
      return {
        event: 'readStopped',
        about: address,
        after: ({ stopped }) => (stopped ? {} : null),
      };
    case '/api/servers/look':
      return { event: 'serverLooked', about: address };
    case '/api/servers/connect':
      return {
        event: 'connectionAdded',
        about: address,
        customer: OWN_CUSTOMER,
        after: only('id'),
      };
    case '/api/servers': {
      const wanted = text(given, 'customer');
      return { event: 'connectionAdded', about: address, customer: customers.has(wanted) ? wanted : OWN_CUSTOMER }; // prettier-ignore
    }
    case '/api/servers/nas':
      return { event: 'deviceEntered', about: text(given, 'name') };
    case '/api/servers/schedule':
      return { event: 'schedule', detail: text(given, 'at') };
    case '/api/old-vms/look':
      return null;
    case '/api/old-vms/read':
      return { event: 'oldVmsRead', about: address, after: only('csv') };
    case '/api/mail':
      return { event: 'mailChanged' };
    case '/api/mail/test':
      return { event: 'mailTested' };
    case '/api/mail/off':
      return { event: 'mailOff' };
    // Never the address: whoever has it can write there.
    case '/api/channels':
      return { event: text(given, 'id') ? 'channelChanged' : 'channelAdded', about: text(given, 'name') }; // prettier-ignore
    case '/api/channels/test':
      return { event: 'channelTested', about: channels?.nameOf(text(given, 'id')) ?? '' };
    case '/api/branding':
      return { event: 'brandChanged' };
    case '/api/branding/licence':
      return { event: 'licenceAdded', about: readLicence(text(given, 'text'))?.holder ?? '' };
    case '/api/branding/remove':
      return { event: 'licenceRemoved' };
    case '/api/channels/remove':
      return { event: 'channelRemoved', about: channels?.nameOf(text(given, 'id')) ?? '' };
    default:
      return undefined;
  }
}

/** The same for `/api/access`. What concerns a login, the login notes itself (login.ts). */
export function accessDeed(path: string, given: Given): Said {
  switch (path) {
    case 'certificate':
      return { event: 'certificate' };
    case 'certificate/forget':
      return { event: 'certificateOwn' };
    case 'zone':
      return { event: 'zone', detail: text(given, 'zone') };
    case 'name':
      return { event: 'ownName', about: text(given, 'name') };
    case 'password':
    case 'authenticator':
    case 'authenticator/confirm':
    case 'recovery':
    case 'end':
    case 'unlock':
    case 'lock':
    case 'users/add':
    case 'users/invite':
    case 'users/role':
    case 'users/remove':
      return null;
    // How they look at StrataProx themselves, and ticks in the list of the first steps.
    case 'view':
    case 'steps':
      return null;
    default:
      return undefined;
  }
}

/** The same for a request as it comes; the log must never be why something does not work. */
export function doingOf(asked: Asked, path: string, body: string | null): Doing | null {
  try {
    return deedOf(asked, path, Object(JSON.parse(body || '{}')) as Given) ?? null;
  } catch {
    // Not there, or not readable: the answer says so.
    return null;
  }
}

/** Without what is only known afterwards. */
export function said(doing: Doing): Deed {
  const deed = { ...doing };
  delete deed.after;
  return deed;
}

const PEOPLE: Record<string, JournalEvent> = {
  ...{ 'users/add': 'userAdded', 'users/invite': 'userInvited' },
  ...{ 'users/role': 'userRole', 'users/remove': 'userRemoved' },
};
/** What somebody wanted to do there and may not. */
export function refusedAccess(path: string, given: Given): Deed | null {
  const people = PEOPLE[path];
  if (people) return { event: people, about: text(given, 'name') };
  const doing = accessDeed(path, given);
  return doing ? said(doing) : null;
}

/** The entry for what a request has done; null = nothing. */
export function doneBy(doing: Doing, { status, body }: ApiAnswer): Deed | null {
  if (status >= 300) return null;
  const { after } = doing;
  const deed = said(doing);
  if (!after) return deed;
  const more = after(Object(JSON.parse(String(body) || '{}')) as Record<string, unknown>);
  return more && { ...deed, ...more };
}

/** With the name the customer has now. */
export const named = (deed: Deed, customers: Customers): Deed => {
  const customerName = deed.customer ? customers.nameOf(deed.customer) : '';
  return { ...deed, ...(customerName && { customerName }) };
};

/** What somebody may do from now on, with the names of now. */
export function rightsNow(
  user: UserInfo | undefined,
  customers: Customers,
  projects: Projects,
): Pick<Deed, 'role' | 'rights'> {
  if (!user) return {};
  const { all, customers: some = {}, projects: few = {} } = user.rights;
  return {
    role: user.role,
    rights: [
      ...(all ? [{ name: '', right: all }] : []),
      ...Object.entries(some).map(([id, right]) => ({ customer: id, name: customers.nameOf(id) || id, right })), // prettier-ignore
      ...Object.entries(few).map(([id, right]) => ({ customer: customers.ofProject(id), name: projects.nameOf(id) || id, right })), // prettier-ignore
    ],
  };
}

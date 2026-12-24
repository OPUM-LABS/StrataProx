import type { Activity } from './activity.ts';
import type { ProjectDeployment } from './deploy.ts';
import type { Deployments } from './deployments.ts';
import type { GuestCreator } from './guests.ts';
import type { Projects } from './projects.ts';
import type { RoundKind, RoundStep } from '../src/lib/serviceTypes.ts';
import type { RoundRunner } from './rounds.ts';
import type { NightMail } from './mail.ts';
import type { Security } from './security.ts';
import { ServiceError, type Servers } from './servers.ts';

/** What the app asks for after the login, as JSON. */

export interface ApiAnswer {
  status: number;
  body: string | Buffer;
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
  busy: 409,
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
};

type Given = Record<string, unknown>;
const textIn = (given: Given, name: string) => {
  const v = given[name];
  return typeof v === 'string' ? v : '';
};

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
): Promise<ApiAnswer | null> {
  const n = Number(/^log\/(\d{1,9})$/.exec(path)?.[1]);
  if (path === '' && !given) return json(200, { deployment: all.get(id)?.state() ?? null });
  if (path === '' && given) {
    await all.create(id, textIn(given, 'project'), textIn(given, 'passphrase'));
    return json(200, {});
  }
  if (path === 'end' && given) return json(200, { left: await all.end(id, given.force === true) });
  const d: ProjectDeployment = all.of(id);
  if (!given) {
    if (path === 'auto') return json(200, d.auto.state());
    if (path === 'iso') return json(200, await d.iso.state());
    if (path === 'dhcp') return json(200, d.dhcpState());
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
        { property: textIn(disks, 'property'), pattern: textIn(disks, 'pattern') },
        textIn(given, 'project'),
      );
      return json(200, {});
    }
    case 'auto/release':
      d.auto.release(textIn(given, 'machine'));
      return json(200, {});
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
    case 'iso/remove':
      d.iso.remove(textIn(given, 'name'));
      return json(200, {});
    case 'witness/block':
      return json(200, { block: await d.witnessBlock() });
    case 'witness/prepare':
      return json(200, await d.prepareWitness(textIn(given, 'password')));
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
function roundApi(r: RoundRunner, id: string, path: string, given: Given | null): ApiAnswer | null {
  if (!given) {
    if (path === '') return json(200, { job: r.state(id) });
    return path === 'read' ? { status: 200, body: r.read(id) } : null;
  }
  if (path === 'forget') {
    r.forget(id);
    return json(200, {});
  }
  if (path !== 'run') return null;
  void r.run(id, {
    project: textIn(given, 'project'),
    kind: textIn(given, 'kind') as RoundKind,
    step: textIn(given, 'step') as RoundStep,
    server: Number(given.server),
    ...(given.guest === undefined ? {} : { guest: Number(given.guest) }),
    address: textIn(given, 'address'),
    hostKey: textIn(given, 'hostKey'),
    password: textIn(given, 'password'),
    locale: given.locale === 'de' ? 'de' : 'en',
  });
  return json(202, {});
}

/** Requests under `/api/projects`. */
function projectApi(
  p: Projects,
  path: string,
  given: Given | null,
  build: string,
  by = '',
): ApiAnswer | null {
  if (path === '') return given ? null : json(200, { ...p.list(), build });
  if (path === 'deleted') return given ? null : json(200, { deleted: p.deletedProjects() });
  const back = /^deleted\/([0-9A-Za-z-]{1,80})\/restore$/.exec(path)?.[1];
  if (back) return given ? json(200, p.undelete(back)) : null;
  const [, id, action, n] =
    /^([0-9a-f-]{36})(?:\/(remove|revisions|restore)(?:\/(\d{1,9}))?)?$/.exec(path) ?? [];
  if (!id || (n && action !== 'revisions')) return null;
  if (!given) {
    if (action === 'revisions')
      return json(200, n ? p.revision(id, Number(n)) : { revisions: p.revisions(id) });
    return action ? null : json(200, p.get(id));
  }
  if (action === 'revisions') return null;
  const base = given.base === null ? null : Number(given.base);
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
  return 'conflict' in r ? json(409, { error: 'conflict', project: r.conflict }) : json(200, r);
}

/** null = no such path. `body` is the text of a POST, null for a GET. */
export async function api(
  {
    servers,
    deployments,
    projects,
    guests = null,
    rounds = null,
    mail = null,
    security = null,
    activity = null,
    all = true,
    build = '',
    by = '',
  }: {
    servers: Servers;
    deployments: Deployments | null;
    projects: Projects;
    guests?: GuestCreator | null;
    rounds?: RoundRunner | null;
    mail?: NightMail | null;
    security?: Security | null;
    activity?: Activity | null;
    /** Whoever asks is an administrator. */
    all?: boolean;
    /** Of the page this service hands out. */
    build?: string;
    /** Who asks, when several people can sign in. */
    by?: string;
  },
  path: string,
  query: URLSearchParams,
  body: string | null,
): Promise<ApiAnswer | null> {
  try {
    const deploy = /^\/api\/deploy(?:\/([0-9a-f-]{36}|legacy)(?:\/(.*))?)?$/.exec(path);
    // A container installed only to read has none of this.
    if (deploy && !deployments) return null;
    const create = /^\/api\/guests\/([0-9a-f-]{36})(?:\/(\w+))?$/.exec(path);
    if (create && !guests) return null;
    const round = /^\/api\/rounds\/([0-9a-f-]{36})(?:\/(\w+))?$/.exec(path);
    if (round && !rounds) return null;
    const project = /^\/api\/projects(?:\/(.*))?$/.exec(path);
    const [, id, action, day] =
      /^\/api\/servers\/([0-9a-f]{16})\/(read|remove|history|connect|disconnect)(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(
        path,
      ) ?? [];
    const holes = /^\/api\/security(?:\/([0-9a-f]{16})(?:\/(check|accept|take-back))?)?$/.exec(
      path,
    );
    if (holes && !security) return null;
    if (body === null) {
      if (holes?.[1] && !holes[2]) return json(200, security!.state(holes[1]));
      if (deploy && !deploy[1]) return json(200, { deployments: deployments!.list() });
      if (deploy) return await deployApi(deployments!, deploy[1]!, deploy[2] ?? '', query, null);
      if (project) return projectApi(projects, project[1] ?? '', null, build);
      if (create) return await guestApi(guests!, create[1]!, create[2] ?? '', null);
      if (round) return roundApi(rounds!, round[1]!, round[2] ?? '', null);
      if (path === '/api/activity' && activity)
        return json(200, { items: activity.list(all, all ? deployments : null) });
      if (path === '/api/servers') return json(200, servers.state());
      if (path === '/api/security/count' && security)
        return json(200, security.count(query.getAll('of').slice(0, 100)));
      if (path === '/api/security/attacks' && security)
        return json(200, security.attacks(query.getAll('maker').slice(0, 100)));
      if (path === '/api/mail' && mail) return json(200, mail.state());
      if (id && action === 'read' && !day) return { status: 200, body: servers.newest(id) };
      if (id && action === 'history')
        return day
          ? { status: 200, body: servers.dayRead(id, day) }
          : json(200, { days: servers.days(id) });
      return null;
    }
    const given = ((): Given => {
      try {
        const v: unknown = JSON.parse(body || '{}');
        if (v && typeof v === 'object') return v as Given;
      } catch {
        // Below.
      }
      throw new ServiceError('input');
    })();
    if (holes && !holes[1]) {
      security!.switch(given.on === true);
      return json(200, {});
    }
    if (holes?.[2] === 'accept') {
      security!.accept(holes[1]!, given, by);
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
    if (deploy && !deploy[1]) return null;
    if (deploy) return await deployApi(deployments!, deploy[1]!, deploy[2] ?? '', query, given);
    if (project) return projectApi(projects, project[1] ?? '', given, build, by);
    if (create) return await guestApi(guests!, create[1]!, create[2] ?? '', given);
    if (round) return roundApi(rounds!, round[1]!, round[2] ?? '', given);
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
    if (path === '/api/servers/scan') return json(200, await servers.scan(text('address')));
    if (path === '/api/servers/cluster')
      return json(
        200,
        await servers.readCluster(text('address'), text('hostKey'), text('password')),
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
      return json(200, { id: servers.add(text('address'), text('hostKey'), kind, text('user')) });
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
    if (id && action === 'connect')
      return json(200, await servers.reconnect(id, text('password'), text('user')));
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

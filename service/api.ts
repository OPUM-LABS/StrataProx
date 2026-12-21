import type { Deployments } from './deploy.ts';
import type { Projects } from './projects.ts';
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
};

type Given = Record<string, unknown>;
const textIn = (given: Given, name: string) => {
  const v = given[name];
  return typeof v === 'string' ? v : '';
};

/** Requests under `/api/deploy`; `query` only for the output of a run. */
async function deployApi(
  d: Deployments,
  path: string,
  query: URLSearchParams,
  given: Given | null,
): Promise<ApiAnswer | null> {
  const n = Number(/^log\/(\d{1,9})$/.exec(path)?.[1]);
  if (!given) {
    if (path === '') return json(200, { deployment: d.state() });
    if (n) return { status: 200, body: d.output(n, Number(query.get('from') ?? 0)) };
    return null;
  }
  const server = Number(given.server);
  switch (path) {
    case '':
      await d.create(
        textIn(given, 'project'),
        textIn(given, 'passphrase'),
        textIn(given, 'projectId'),
      );
      return json(200, {});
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
    case 'end':
      return json(200, { left: await d.end(given.force === true) });
    default:
      return null;
  }
}

/** Requests under `/api/projects`. */
function projectApi(p: Projects, path: string, given: Given | null): ApiAnswer | null {
  if (path === '') return given ? null : json(200, p.list());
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
          : p.restore(id, base, Number(given.revision))
        : p.save(id, base, textIn(given, 'text'));
  if (!r) throw new ServiceError('input');
  return 'conflict' in r ? json(409, { error: 'conflict', project: r.conflict }) : json(200, r);
}

/** null = no such path. `body` is the text of a POST, null for a GET. */
export async function api(
  {
    servers,
    deployments,
    projects,
  }: { servers: Servers; deployments: Deployments | null; projects: Projects },
  path: string,
  query: URLSearchParams,
  body: string | null,
): Promise<ApiAnswer | null> {
  try {
    const deploy = /^\/api\/deploy(?:\/(.*))?$/.exec(path);
    // A container installed only to read has none of this.
    if (deploy && !deployments) return null;
    const project = /^\/api\/projects(?:\/(.*))?$/.exec(path);
    const [, id, action, day] =
      /^\/api\/servers\/([0-9a-f]{16})\/(read|remove|history)(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(
        path,
      ) ?? [];
    if (body === null) {
      if (deploy) return await deployApi(deployments!, deploy[1] ?? '', query, null);
      if (project) return projectApi(projects, project[1] ?? '', null);
      if (path === '/api/servers') return json(200, servers.state());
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
    if (deploy) return await deployApi(deployments!, deploy[1] ?? '', query, given);
    if (project) return projectApi(projects, project[1] ?? '', given);
    const text = (name: string) => textIn(given, name);
    if (path === '/api/servers/scan') return json(200, await servers.scan(text('address')));
    if (path === '/api/servers/cluster')
      return json(
        200,
        await servers.readCluster(text('address'), text('hostKey'), text('password')),
      );
    if (path === '/api/servers')
      return json(200, { id: servers.add(text('address'), text('hostKey')) });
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
    if (id && action === 'remove') {
      servers.remove(id);
      return json(200, {});
    }
    return null;
  } catch (e) {
    if (e instanceof ServiceError) return json(STATUS[e.code], { error: e.code });
    throw e;
  }
}

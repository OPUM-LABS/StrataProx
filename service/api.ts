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
};

/** null = no such path. `body` is the text of a POST, null for a GET. */
export async function api(
  servers: Servers,
  path: string,
  body: string | null,
): Promise<ApiAnswer | null> {
  try {
    const [, id, action] = /^\/api\/servers\/([0-9a-f]{16})\/(read|remove)$/.exec(path) ?? [];
    if (body === null) {
      if (path === '/api/servers') return json(200, servers.state());
      if (id && action === 'read') return { status: 200, body: servers.newest(id) };
      return null;
    }
    const given = ((): Record<string, unknown> => {
      try {
        const v: unknown = JSON.parse(body || '{}');
        if (v && typeof v === 'object') return v as Record<string, unknown>;
      } catch {
        // Below.
      }
      throw new ServiceError('input');
    })();
    const text = (name: string) => (typeof given[name] === 'string' ? given[name] : '');
    if (path === '/api/servers/scan') return json(200, await servers.scan(text('address')));
    if (path === '/api/servers')
      return json(200, { id: servers.add(text('address'), text('hostKey')) });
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

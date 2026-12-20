import type { ServiceErrorCode, ServiceState } from './serviceTypes.ts';

/** Requests to the self-hosted service, which is where the page comes from (v2.0 item 3). */

export class ServiceFailure extends Error {
  readonly code: ServiceErrorCode | 'signedOut' | 'offline';
  constructor(code: ServiceFailure['code']) {
    super(code);
    this.code = code;
  }
}

async function ask(path: string, body?: unknown): Promise<Response> {
  let r: Response;
  try {
    r = await fetch(`./api/${path}`, {
      cache: 'no-store',
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
  } catch {
    throw new ServiceFailure('offline');
  }
  if (r.ok) return r;
  if (r.status === 401) throw new ServiceFailure('signedOut');
  const answer = (await r.json().catch(() => ({}))) as { error?: ServiceErrorCode };
  throw new ServiceFailure(answer.error ?? 'offline');
}

export const serviceState = async () => (await (await ask('servers')).json()) as ServiceState;
export const scanServer = async (address: string) =>
  (await (await ask('servers/scan', { address })).json()) as {
    hostKey: string;
    fingerprint: string;
  };
export const addServer = (address: string, hostKey: string) => ask('servers', { address, hostKey });
export const removeServer = (id: string) => ask(`servers/${id}/remove`, {});
export const startRead = (id: string, peers: string[]) => ask(`servers/${id}/read`, { peers });
export const newestRead = async (id: string) => (await ask(`servers/${id}/read`)).text();

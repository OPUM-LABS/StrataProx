import type { DaySummary } from '../engine/readHistory.ts';
import type {
  Deployment,
  DeployStep,
  ReadSchedule,
  ServiceErrorCode,
  ServiceState,
} from './serviceTypes.ts';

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
/** The summary of every kept day of a server, oldest first (v2.0 item 4). */
export const readDays = async (id: string) =>
  ((await (await ask(`servers/${id}/history`)).json()) as { days: DaySummary[] }).days;
/** The kept read of a day, as the collector printed it. */
export const dayRead = async (id: string, day: string) =>
  (await ask(`servers/${id}/history/${day}`)).text();
export const setReadSchedule = (schedule: ReadSchedule) => ask('servers/schedule', schedule);

export const deployment = async () =>
  ((await (await ask('deploy')).json()) as { deployment: Deployment | null }).deployment;
export const startDeployment = (project: string, passphrase: string, projectId: string) =>
  ask('deploy', { project, passphrase, projectId });
export const openDeployment = (passphrase: string) => ask('deploy/open', { passphrase });
export const closeDeployment = () => ask('deploy/close', {});
export const scanDeployServer = async (server: number) =>
  (await (await ask('deploy/scan', { server })).json()) as {
    hostKey: string;
    fingerprint: string;
  };
export const connectDeployServer = (server: number, hostKey: string) =>
  ask('deploy/connect', { server, hostKey });
/** Reads a whole cluster once with the root password of one server, which the service keeps nowhere. */
export const readClusterWithPassword = async (address: string, hostKey: string, password: string) =>
  (await (await ask('servers/cluster', { address, hostKey, password })).json()) as
    { text: string } | { output: string };
/** Runs the block on the server with its root password, which the service keeps nowhere. */
export const installDeployBlock = async (server: number, password: string) =>
  (await (await ask('deploy/install', { server, password })).json()) as {
    ok: boolean;
    output: string;
  };
/** The block that prepares the QDevice witness, with the first server's key in it. */
export const witnessBlock = async () =>
  ((await (await ask('deploy/witness/block', {})).json()) as { block: string }).block;
/** Runs that block with the witness's root password, which the service keeps nowhere. */
export const prepareWitness = async (password: string) =>
  (await (await ask('deploy/witness/prepare', { password })).json()) as {
    ok: boolean;
    output: string;
  };
/** The block was run on the witness by hand. */
export const witnessReady = () => ask('deploy/witness/ready', {});
export const runStep = (
  server: number,
  step: DeployStep,
  project: string,
  locale: string,
  apply: boolean,
) => ask('deploy/run', { server, step, project, locale, apply });
export const answerQuestion = (server: number, question: number, answer: string) =>
  ask('deploy/answer', { server, question, answer });
export const stopStep = (server: number) => ask('deploy/stop', { server });
/** Servers where the key could not be removed; with any, the deployment is kept unless forced. */
export const endDeployment = async (force: boolean) =>
  ((await (await ask('deploy/end', { force })).json()) as { left: string[] }).left;
export const runOutput = async (n: number, from: number) =>
  (await ask(`deploy/log/${n}?from=${from}`)).arrayBuffer();

/** What the self-hosted service and the app tell each other (PLAN.md v2.0 item 3). */

export type ReadErrorKind = 'hostKey' | 'denied' | 'unreachable' | 'failed' | 'data';

export interface ServiceServer {
  id: string;
  /** Name or address, with `:port` when it is not 22. */
  address: string;
  fingerprint: string;
  reading: boolean;
  /** The newest read that worked; kept when a later one fails. */
  last: { at: string; name: string; servers: number; failed: number } | null;
  /** Why the latest attempt failed, or null. */
  error: { at: string; kind: ReadErrorKind; detail: string } | null;
  /** The collector on the server is another one than the app's. */
  outdated: boolean;
}

export interface ServiceState {
  /** The public key that may read. */
  key: string;
  servers: ServiceServer[];
}

export type ServiceErrorCode =
  | 'address'
  | 'noAnswer'
  | 'known'
  | 'notFound'
  | 'busy'
  | 'input'
  /** Deployments (item 5). */
  | 'exists'
  | 'short'
  | 'passphrase'
  | 'closed'
  | 'differs'
  | 'running'
  | 'addresses'
  | 'names';

/** What the container was installed for: only to read, or also to set up new servers. */
export type ServiceMode = 'read' | 'deploy';

export const DEPLOY_STEPS = ['check', 'setup', 'cluster'] as const;
/** Asks the server whether it is empty; dry run of the setup or the cluster script. */
export type DeployStep = (typeof DEPLOY_STEPS)[number];
export type RefusedCode = 'pve' | 'host' | 'guests' | 'cluster';

export interface DeployRun {
  n: number;
  /** 1-based number of the server. */
  server: number;
  step: DeployStep;
  at: string;
  /** null while it runs. */
  end: string | null;
  result: 'ok' | 'stopped' | 'refused' | ReadErrorKind | null;
  /** Why it was refused; `detail` is the number of guests, the cluster or the host name. */
  refused: RefusedCode | null;
  detail: string;
}

export interface DeployServer {
  index: number;
  hostname: string;
  address: string;
  /** Of the confirmed host key; null until it is connected. */
  fingerprint: string | null;
}

export interface Deployment {
  project: string;
  cluster: string;
  createdAt: string;
  publicKey: string;
  /** The key is decrypted in memory; needed for every step. */
  open: boolean;
  servers: DeployServer[];
  /** Newest first. */
  runs: DeployRun[];
}

/**
 * Whether the server last let the deploy key in. A confirmed host key alone does not tell: the
 * block may have refused there, or the server was set back since. `runs` is newest first.
 */
export function letsIn(server: DeployServer, runs: DeployRun[]): boolean {
  if (!server.fingerprint) return false;
  for (const r of runs) {
    if (r.server !== server.index || !r.end) continue;
    if (r.result === 'denied' || r.result === 'hostKey') return false;
    // Nothing was learnt about the key.
    if (r.result === 'unreachable' || r.result === 'stopped') continue;
    return true;
  }
  return false;
}

/** `name`, `10.0.0.1` or either with `:port`. */
export function splitAddress(text: string): { host: string; port: number } | null {
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(?::(\d{1,5}))?$/.exec(text.trim());
  if (!m) return null;
  const port = m[2] ? Number(m[2]) : 22;
  return port >= 1 && port <= 65535 ? { host: m[1]!, port } : null;
}

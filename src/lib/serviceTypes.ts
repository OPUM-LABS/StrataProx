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

export type ServiceErrorCode = 'address' | 'noAnswer' | 'known' | 'notFound' | 'busy' | 'input';

/** `name`, `10.0.0.1` or either with `:port`. */
export function splitAddress(text: string): { host: string; port: number } | null {
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?)(?::(\d{1,5}))?$/.exec(text.trim());
  if (!m) return null;
  const port = m[2] ? Number(m[2]) : 22;
  return port >= 1 && port <= 65535 ? { host: m[1]!, port } : null;
}

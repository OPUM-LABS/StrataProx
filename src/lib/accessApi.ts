import type { AccessState, CertificateProblem, LoginError, UserRole } from './serviceTypes.ts';

/** Requests of the page “Access” (service/access.ts). */

export type AccessProblem = LoginError | { error: CertificateProblem | 'signedOut' | 'offline' };

export class AccessFailure extends Error {
  readonly problem: AccessProblem;
  constructor(problem: AccessProblem) {
    super(problem.error);
    this.problem = problem;
  }
}

/** Password and code once more; every change needs them. */
export interface Proof {
  password: string;
  code: string;
}

async function ask<T>(path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`./api/access${path}`, {
      cache: 'no-store',
      ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
    });
  } catch {
    throw new AccessFailure({ error: 'offline' });
  }
  if (r.ok) return (await r.json()) as T;
  if (r.status === 401) throw new AccessFailure({ error: 'signedOut' });
  const answer = (await r.json().catch(() => null)) as AccessProblem | null;
  throw new AccessFailure(answer?.error ? answer : { error: 'offline' });
}

export const accessState = () => ask<AccessState>('');
export const changePassword = (proof: Proof, next: string, repeat: string) =>
  ask('/password', { ...proof, next, repeat });
/** The key for another authenticator, also as a picture (SVG) and as a link for this device. */
export const beginAuthenticator = (proof: Proof) =>
  ask<{ key: string; uri: string; qr: string }>('/authenticator', proof);
export const confirmAuthenticator = (code: string) => ask('/authenticator/confirm', { code });
export const makeRecoveryCodes = (proof: Proof) => ask<{ codes: string[] }>('/recovery', proof);
/** Signs out one session, or every other one. */
export const endSessions = (id?: string) => ask('/end', id === undefined ? {} : { id });
/** Certificate (its chain may follow) and key, as PEM. */
export const takeCertificate = (proof: Proof, cert: string, key: string) =>
  ask('/certificate', { ...proof, cert, key });
/** Back to the one StrataProx makes itself. */
export const forgetCertificate = (proof: Proof) => ask('/certificate/forget', proof);
/** Shown once: the new user chooses a password with it. */
export interface Invitation {
  code: string;
  until: string;
}
export const addUser = (proof: Proof, name: string, role: UserRole) =>
  ask<Invitation>('/users/add', { ...proof, name, role });
/** Their login of before no longer counts. */
export const inviteUser = (proof: Proof, name: string) =>
  ask<Invitation>('/users/invite', { ...proof, name });
export const setUserRole = (proof: Proof, name: string, role: UserRole) =>
  ask('/users/role', { ...proof, name, role });
export const removeUser = (proof: Proof, name: string) => ask('/users/remove', { ...proof, name });
export const setZone = (zone: string) => ask('/zone', { zone });
export const setSteps = (steps: { backup?: boolean; hidden?: boolean }) => ask('/steps', steps);

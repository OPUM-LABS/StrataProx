// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Rights } from './rights.ts';
import type { AccessState, CertificateProblem, LoginError, UserRole } from './serviceTypes.ts';

/** Requests of the page “Settings” (service/access.ts). */

export type AccessProblem =
  LoginError | { error: CertificateProblem | 'signedOut' | 'offline' | 'missing' };

export class AccessFailure extends Error {
  readonly problem: AccessProblem;
  constructor(problem: AccessProblem) {
    super(problem.error);
    this.problem = problem;
  }
}

/** Password and code once more. */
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
  // It answers, but has no login: the test page, or the preview while something is built.
  throw new AccessFailure(answer?.error ? answer : { error: r.status === 404 ? 'missing' : 'offline' }); // prettier-ignore
}

export const accessState = () => ask<AccessState>('');
/** Whether this StrataProx has no login at all, which is no error. */
export const noLogin = (e: unknown): boolean =>
  e instanceof AccessFailure && e.problem.error === 'missing';
export const changePassword = (proof: Proof, next: string, repeat: string) =>
  ask('/password', { ...proof, next, repeat });
/** The key for another authenticator, also as a picture (SVG) and as a link for this device. */
export const beginAuthenticator = (proof: Proof) =>
  ask<{ key: string; uri: string; qr: string }>('/authenticator', proof);
export const confirmAuthenticator = (code: string) => ask('/authenticator/confirm', { code });
export const makeRecoveryCodes = (proof: Proof) => ask<{ codes: string[] }>('/recovery', proof);
/** Signs out one session, or every other one. */
export const endSessions = (id?: string) => ask('/end', id === undefined ? {} : { id });
/** From now on people and the certificate can be changed, until nothing was for a while. */
export const unlock = (proof: Proof) => ask('/unlock', proof);
export const lock = () => ask('/lock', {});
/** Certificate (its chain may follow) and key, as PEM. */
export const takeCertificate = (cert: string, key: string) => ask('/certificate', { cert, key });
/** Back to the one StrataProx makes itself. */
export const forgetCertificate = () => ask('/certificate/forget', {});
/** Shown once: the new user chooses a password with it. */
export interface Invitation {
  code: string;
  until: string;
}
export const addUser = (name: string, role: UserRole, rights: Rights) =>
  ask<Invitation>('/users/add', { name, role, rights });
/** Their login of before no longer counts. */
export const inviteUser = (name: string) => ask<Invitation>('/users/invite', { name });
export const setUserRights = (name: string, role: UserRole, rights: Rights) =>
  ask('/users/role', { name, role, rights });
/** What the first account is called; '' = as before. */
export const setOwnName = (name: string) => ask('/name', { name });
/** How whoever is signed in sees StrataProx (lib/expert.ts). */
export const setExpertView = (expert: boolean) => ask('/view', { expert });
export const removeUser = (name: string) => ask('/users/remove', { name });
export const setZone = (zone: string) => ask('/zone', { zone });
export const setSteps = (steps: { backup?: boolean; hidden?: boolean }) => ask('/steps', steps);

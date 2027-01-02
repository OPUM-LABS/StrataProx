// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { UserRole } from '../src/lib/serviceTypes.ts';

/**
 * What someone who is signed in may ask for at all. An administrator everything; the others look at
 * and change projects and have connected servers read, each time only those their rights name
 * (scope.ts). Whatever is not named here is for administrators, so something new is never open by
 * accident.
 */

const ID = '[0-9a-f-]{36}';
const SERVER = '[0-9a-f]{16}';
const LOOK = [
  /^\/api\/projects$/,
  /^\/api\/projects\/deleted$/,
  new RegExp(`^/api/projects/${ID}(/revisions(/\\d{1,9})?)?$`),
  // Of what only an administrator does, the others get nothing in there.
  /^\/api\/activity$/,
  /^\/api\/servers$/,
  // The own logo is on every document.
  /^\/api\/branding$/,
  // Whether they see the customer at all is asked there.
  /^\/api\/customer-logo\/(own|[0-9a-f]{12})$/,
  new RegExp(`^/api/servers/${SERVER}/(read|history(/\\d{4}-\\d{2}-\\d{2})?)$`),
  new RegExp(`^/api/security/${SERVER}$`),
  /^\/api\/security\/(attacks|count)$/,
  // Which of them are theirs is asked there (fileApi.ts).
  /^\/api\/files\/(ends|own|[0-9a-f]{12})$/,
  /^\/api\/files\/file\/[0-9a-f]{16}$/,
  /^\/api\/snippets$/,
];
const EDIT = [
  new RegExp(`^/api/projects/${ID}(/(remove|restore|mark|number))?$`),
  /^\/api\/projects\/deleted\/[0-9A-Za-z-]{1,80}\/restore$/,
  // Whether they may change this customer is asked there.
  /^\/api\/customer-fit\/(own|[0-9a-f]{12})$/,
  /^\/api\/files\/(upload|change|remove|back)$/,
  /^\/api\/snippets\/(save|remove)$/,
  new RegExp(`^/api/servers/${SERVER}/(read|stop|look)$`),
  new RegExp(`^/api/security/${SERVER}/(check|accept|take-back)$`),
];

export function mayAsk(role: UserRole, read: boolean, path: string): boolean {
  if (role === 'admin') return true;
  return (read ? LOOK : EDIT).some((r) => r.test(path));
}

/** Of the page “Settings”: the own login is everybody's, StrataProx itself is not. */
export const ownAccess = (what: string): boolean =>
  ['', 'password', 'authenticator', 'authenticator/confirm', 'recovery', 'end', 'view'].includes(
    what,
  );

import type { UserRole } from '../src/lib/serviceTypes.ts';

/**
 * What someone who is signed in may ask for. An administrator everything; an editor changes
 * projects and has the connected servers read; a viewer only looks. Whatever is not named here
 * is for administrators, so something new is never open by accident.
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
  new RegExp(`^/api/servers/${SERVER}/(read|history(/\\d{4}-\\d{2}-\\d{2})?)$`),
  new RegExp(`^/api/security/${SERVER}$`),
  /^\/api\/security\/(attacks|count)$/,
];
const EDIT = [
  new RegExp(`^/api/projects/${ID}(/(remove|restore))?$`),
  /^\/api\/projects\/deleted\/[0-9A-Za-z-]{1,80}\/restore$/,
  new RegExp(`^/api/servers/${SERVER}/read$`),
  new RegExp(`^/api/security/${SERVER}/(check|accept|take-back)$`),
];

export function mayAsk(role: UserRole, read: boolean, path: string): boolean {
  if (role === 'admin') return true;
  if (read) return LOOK.some((r) => r.test(path));
  return role === 'editor' && EDIT.some((r) => r.test(path));
}

/** Of the page “Settings”: the own login is everybody's, StrataProx itself is not. */
export const ownAccess = (what: string): boolean =>
  ['', 'password', 'authenticator', 'authenticator/confirm', 'recovery', 'end'].includes(what);

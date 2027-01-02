// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { AccessState, CertificateProblem } from '../src/lib/serviceTypes.ts';
import type { ApiAnswer } from './api.ts';
import { PASSWORD_MIN, UNLOCK_MS, type Login, type LoginError } from './login.ts';
import { qrSvg } from './qr.ts';
import { ownAccess } from './roles.ts';
import { currentZone, dockerGateway, type ServiceSettings } from './settings.ts';
import type { Who } from './signIns.ts';
import { certificateProblem, type Certificates } from './tls.ts';
import { otpauthUri } from './totp.ts';

export interface AccessContext {
  login: Login;
  /** null where someone else answers for them, e.g. in a test. */
  certificates: Certificates | null;
  settings: ServiceSettings | null;
  session: string;
  who: Who;
  /** The name or address the page was opened with. */
  host: string;
  /** StrataProx backs itself up by the schedule. */
  backedUp?: boolean;
}

/**
 * What the page “Settings” asks for under `/api/access`, with a session. Every change of the login
 * needs the password and a code once more, so an open browser alone is not enough. For people and
 * the certificate that is asked once: the session then stays unlocked until nothing was changed for
 * a while (login.ts). A wrong one is no 401: the session goes on.
 */
export async function accessApi(
  { login, certificates, settings, session, who, host, backedUp = false }: AccessContext,
  path: string,
  /** null = only reads. */
  body: string | null,
): Promise<ApiAnswer | null> {
  const json = (status: number, value: unknown): ApiAnswer => ({
    status,
    body: JSON.stringify(value),
  });
  const done = (r: object | LoginError | { error: CertificateProblem }) =>
    'error' in r ? json(r.error === 'locked' || r.error === 'busy' ? 429 : 400, r) : json(200, r);

  const role = login.user(session)?.role;
  // Certificate, clock and the other people belong to whoever looks after StrataProx.
  if (role !== 'admin' && !ownAccess(path)) return json(403, { error: 'role' });

  if (body === null) {
    if (path !== '') return null;
    const gateway = dockerGateway();
    const state: AccessState = {
      ...login.access(session),
      ...{ passwordMin: PASSWORD_MIN, unlockMinutes: UNLOCK_MS / 60_000, zone: currentZone() },
      ...{ docker: gateway !== null, addressHidden: gateway === who.address },
      steps:
        role === 'admin' && settings
          ? { ...settings.steps, backup: settings.steps.backup || backedUp }
          : { backup: false, hidden: true },
      certificate: (role === 'admin' && certificates?.state(host)) || null,
    };
    return json(200, state);
  }
  let given: Record<string, unknown>;
  try {
    given = Object(JSON.parse(body || '{}')) as Record<string, unknown>;
  } catch {
    return json(400, { error: 'input' });
  }
  const text = (name: string) => (typeof given[name] === 'string' ? given[name] : '');
  const flag = (name: string) => (typeof given[name] === 'boolean' ? given[name] : undefined);
  const proof = { password: text('password'), code: text('code') };
  switch (path) {
    case 'password':
      return done(await login.changePassword(who, session, proof, text('next'), text('repeat')));
    case 'authenticator': {
      const r = await login.beginMove(who, session, proof);
      if ('error' in r) return done(r);
      const uri = otpauthUri(r.secret, host);
      return json(200, { key: r.secret, uri, qr: qrSvg(uri, '') });
    }
    case 'authenticator/confirm':
      return done(await login.finishMove(who, session, text('code')));
    case 'recovery':
      return done(await login.makeRecoveryCodes(who, session, proof));
    case 'end':
      login.endOthers(who, session, text('id') || null);
      return json(200, {});
    case 'certificate': {
      if (!certificates) return null;
      const problem = certificateProblem(text('cert'), text('key'));
      if (problem) return done({ error: problem });
      return done(
        login.whileUnlocked(session, () => {
          certificates.use(text('cert'), text('key'));
          return {};
        }),
      );
    }
    case 'certificate/forget': {
      if (!certificates) return null;
      return done(
        login.whileUnlocked(session, () => {
          certificates.forget();
          return {};
        }),
      );
    }
    case 'unlock':
      return done(await login.unlock(who, session, proof));
    case 'lock':
      login.lock(session);
      return json(200, {});
    case 'users/add':
      return done(login.addUser(who, session, text('name'), text('role'), given.rights));
    case 'users/invite':
      return done(login.inviteAgain(who, session, text('name')));
    case 'users/role':
      return done(login.setRights(who, session, text('name'), text('role'), given.rights));
    case 'name':
      return done(login.setShown(session, text('name')));
    case 'view': {
      const expert = flag('expert');
      return expert === undefined
        ? json(400, { error: 'input' })
        : done(login.setExpert(session, expert));
    }
    case 'users/remove':
      return done(login.removeUser(who, session, text('name')));
    case 'zone':
      return settings?.setZone(text('zone')) ? json(200, {}) : json(400, { error: 'input' });
    case 'steps': {
      const [backup, hidden] = [flag('backup'), flag('hidden')];
      settings?.setSteps({
        ...(backup === undefined ? {} : { backup }),
        ...(hidden === undefined ? {} : { hidden }),
      });
      return json(200, {});
    }
    default:
      return null;
  }
}

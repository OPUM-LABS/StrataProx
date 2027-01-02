// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Updates } from './updates.ts';
import type { Activity } from './activity.ts';
import { createHash } from 'node:crypto';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import type { Locale } from '../src/i18n/types.ts';
import { accessApi } from './access.ts';
import { api, statusFor } from './api.ts';
import { indexFor, type BuiltApp } from './app.ts';
import type { Deployments } from './deployments.ts';
import { MAX_PORTS, MAX_READ } from './readings.ts';
import type { GuestCreator } from './guests.ts';
import type { RoundRunner } from './rounds.ts';
import { accessDeed, doingOf, named, refusedAccess, rightsNow, said } from './deeds.ts';
import type { Journal } from './journal.ts';
import type { Login, LoginError } from './login.ts';
import type { Deed } from '../src/lib/journalEvents.ts';
import {
  joinPage,
  loginPage,
  PAGE_CSP,
  passwordPage,
  secondFactorPage,
  setupPage,
} from './pages.ts';
import type { Backups } from './backups.ts';
import type { Restore } from './restore.ts';
import type { Branding } from './branding.ts';
import type { Channels } from './channels.ts';
import type { NightMail } from './mail.ts';
import type { OldVms } from './oldVms.ts';
import type { Security } from './security.ts';
import type { Customers } from './customers.ts';
import { Presence } from './presence.ts';
import { mayAsk } from './roles.ts';
import { Scope } from './scope.ts';
import { disposition, fetchFile, newFileFrom, takeFile } from './fileApi.ts';
import type { FileStore } from './fileStore.ts';
import type { Snippets } from './snippets.ts';
import { FIRST_USER, shownName } from '../src/lib/serviceTypes.ts';
import { ServiceError, type Servers } from './servers.ts';
import type { ServiceSettings } from './settings.ts';
import { browserOf, plainAddress } from './signIns.ts';
import type { Certificates } from './tls.ts';
import type { Projects } from './projects.ts';

/**
 * Answers the requests (PLAN.md v2.0 item 2). Without a session there is only the login or,
 * once, the setup; every other path gives the same answer, whether it exists or not. With one,
 * the role decides (roles.ts).
 */

const COOKIE = '__Host-strataprox';
const MAX_BODY = 20_000;
/** A certificate with its chain and key. */
const MAX_CERTIFICATE = 200_000;
/** After the login: a project with what was read from its servers. */
const MAX_PROJECT = 20_000_000;
/** The installer's system information and report. */
const MAX_INSTALL_BODY = 1_000_000;
const INSTALL_PER_MINUTE = 30;
/**
 * A machine that asks before it is assigned waits this long for it. The installer gives up after
 * 60 seconds, connecting included, and does not try again.
 */
const INSTALL_WAIT = 40_000;
const INSTALL_LOOK = 500;

export interface ServiceOptions {
  login: Login;
  app: BuiltApp;
  servers: Servers;
  projects: Projects;
  /** null when the container may only read. */
  deployments: Deployments | null;
  /** Creates VMs and containers; missing when the container may only read. */
  guests?: GuestCreator | null;
  rounds?: RoundRunner | null;
  mail?: NightMail | null;
  channels?: Channels | null;
  branding?: Branding | null;
  oldVms?: OldVms | null;
  security?: Security | null;
  updates?: Updates | null;
  activity?: Activity | null;
  /** Of StrataProx itself; missing in most tests. */
  backups?: Backups | null;
  restore?: Restore | null;
  /** The files of customers; missing in most tests. */
  files?: FileStore | null;
  snippets?: Snippets | null;
  /** What the page “Settings” also shows; missing in tests. */
  certificates?: Certificates | null;
  settings?: ServiceSettings | null;
  /** Whose everything is. */
  customers: Customers;
  /** Who did what; missing in tests. */
  journal?: Journal | null;
  log: (line: string) => void;
  /** How long a machine that is not assigned yet is kept waiting (ms); shorter in tests. */
  installWait?: number;
}

const HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Cache-Control': 'no-store',
};

/** The language someone chose on a page before the login. */
function askedLocale(url: URL): Locale | null {
  const asked = url.searchParams.get('lang');
  return asked === 'de' || asked === 'en' ? asked : null;
}

function localeOf(req: IncomingMessage, url: URL): Locale {
  return askedLocale(url) ?? (/^\s*de\b/i.test(req.headers['accept-language'] ?? '') ? 'de' : 'en');
}

function sessionOf(req: IncomingMessage): string | undefined {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=');
    if (part.slice(0, at).trim() === COOKIE) return part.slice(at + 1).trim();
  }
  return undefined;
}

/** The fields of a request; none when it cannot be read. */
function givenOf(body: string | null): Record<string, unknown> {
  try {
    return Object(JSON.parse(body || '{}')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

/** What was sent, or null when it is too large. */
async function bodyOf(req: IncomingMessage, max = MAX_BODY): Promise<string | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > max) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function createListener({
  login,
  app,
  servers,
  projects,
  deployments,
  guests = null,
  rounds = null,
  mail = null,
  channels = null,
  branding = null,
  oldVms = null,
  security = null,
  updates = null,
  activity = null,
  backups = null,
  restore = null,
  files = null,
  snippets = null,
  certificates = null,
  settings = null,
  customers,
  journal = null,
  log,
  installWait = INSTALL_WAIT,
}: ServiceOptions): RequestListener {
  const send = (
    res: ServerResponse,
    status: number,
    body: string | Buffer = '',
    headers: Record<string, string> = {},
  ) => {
    res.writeHead(status, { ...HEADERS, 'Content-Length': Buffer.byteLength(body), ...headers });
    res.end(res.req.method === 'HEAD' ? undefined : body);
  };
  const page = (res: ServerResponse, status: number, html: string) =>
    send(res, status, html, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': PAGE_CSP,
    });
  const go = (res: ServerResponse, to: string, headers: Record<string, string> = {}) =>
    send(res, 303, '', { Location: to, ...headers });
  const cookie = (value: string, more = '') => ({
    'Set-Cookie': `${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict${more}`,
  });
  const presence = new Presence();
  // Set here, so that no way to start the service can forget it.
  projects.belongs = (project, server) =>
    customers.ofProject(project) === customers.ofServer(server);
  login.signIns.onAdd = (event, who, user, about) => {
    const rights = event === 'userAdded' || event === 'userRole';
    // The first account has no name yet when it is set up.
    journal?.add(user || (event === 'setup' ? FIRST_USER : ''), who, {
      event,
      ...(about && { about }),
      ...(rights &&
        rightsNow(
          login.users().find((u) => u.name === about),
          customers,
          projects,
        )),
    });
  };
  /** Requests per address and minute to the installer's addresses, which need no login. */
  const asked = new Map<string, { minute: number; count: number }>();
  const tooMany = (address: string) => {
    const minute = Math.floor(Date.now() / 60_000);
    const seen = asked.get(address);
    if (!seen || seen.minute !== minute) {
      if (asked.size > 10_000) asked.clear();
      asked.set(address, { minute, count: 1 });
      return false;
    }
    return ++seen.count > INSTALL_PER_MINUTE;
  };

  /**
   * The automated installer (v2.0 item 6) cannot sign in: it asks for its answer, reports at the
   * end and fetches its first-boot script. Each one needs its token; see autoInstall.ts.
   */
  async function installer(req: IncomingMessage, res: ServerResponse, path: string) {
    const address = req.socket.remoteAddress ?? '';
    if (!deployments) return send(res, 404);
    // Many times a minute, and behind Docker all machines have one address: the token counts.
    if (path === '/install/ports' && req.method === 'POST') {
      const token = String(req.headers.authorization ?? '');
      if (!deployments.readings.knows(token))
        return send(res, tooMany(address) ? 429 : 401, '', { Connection: 'close' });
      const told = await bodyOf(req, MAX_PORTS);
      if (told === null) return send(res, 413, '', { Connection: 'close' });
      const { status, answer } = deployments.readings.ports(token, told);
      return answer
        ? send(res, status, JSON.stringify(answer), { 'Content-Type': 'application/json' })
        : send(res, status);
    }
    if (tooMany(address)) return send(res, 429);
    if (path === '/install/read' && req.method === 'POST') {
      const token = String(req.headers.authorization ?? '');
      // Nothing is read from whoever does not have the token.
      if (!deployments.readings.knows(token)) return send(res, 401, '', { Connection: 'close' });
      const facts = await bodyOf(req, MAX_READ);
      if (facts === null) return send(res, 413, '', { Connection: 'close' });
      const { status, then } = deployments.readings.take(
        token,
        facts,
        req.headers['x-strataprox-can'] === 'stay',
      );
      return then
        ? send(res, status, JSON.stringify({ then }), { 'Content-Type': 'application/json' })
        : send(res, status);
    }
    const body = req.method === 'POST' ? await bodyOf(req, MAX_INSTALL_BODY) : '';
    if (body === null) return send(res, 413, '', { Connection: 'close' });
    const text = (t: string) => send(res, 200, t, { 'Content-Type': 'text/plain; charset=utf-8' });
    if (path === '/install/answer' && req.method === 'POST') {
      const ask = () =>
        deployments.answer(
          String(req.headers.authorization ?? ''),
          body,
          `https://${req.headers.host ?? ''}`,
        );
      let r = ask();
      // Assigned while it waits, it installs at once; otherwise it restarts and asks again.
      const until = Date.now() + installWait;
      while ('again' in r && r.ready && Date.now() < until) {
        await new Promise((next) => setTimeout(next, Math.min(INSTALL_LOOK, installWait)));
        // Gone: its answer is given only once, so it must not be spent here.
        if (res.destroyed || req.socket.destroyed) return;
        if (r.ready()) r = ask();
      }
      if ('again' in r) return text(r.again);
      // The installer prints the body after the status: it explains a 404 that is expected.
      if ('text' in r) return text(r.text);
      return r.message
        ? send(res, r.status, r.message, { 'Content-Type': 'text/plain; charset=utf-8' })
        : send(res, r.status);
    }
    if (path === '/install/done' && req.method === 'POST')
      return send(res, deployments.report(body) ? 204 : 404);
    const boot = /^\/install\/first-boot\/([A-Za-z0-9_-]{16,64})$/.exec(path);
    const script = boot ? deployments.firstBoot(boot[1]!) : null;
    return script ? text(script) : send(res, 404);
  }

  const statusOf = (e: LoginError) =>
    e.error === 'locked' || e.error === 'busy' ? 429 : e.error === 'login' ? 401 : 400;

  async function answer(req: IncomingMessage, res: ServerResponse) {
    // `//` alone is no address of another host, but a page that is not there.
    const asked = req.url ?? '/';
    const base = 'https://service.invalid';
    const url = asked.startsWith('//') ? new URL(`${base}${asked}`) : new URL(asked, base);
    const path = url.pathname;
    const address = req.socket.remoteAddress ?? '';
    const locale = localeOf(req, url);
    // The browser adds what stood behind `#` by itself; a chosen language goes along.
    const chosen = askedLocale(url);
    const to = (where: string) => (chosen ? `${where}?lang=${chosen}` : where);
    const read = req.method === 'GET' || req.method === 'HEAD';

    if (!read && req.method !== 'POST') return send(res, 405, '', { Allow: 'GET, HEAD, POST' });
    if (path.startsWith('/install/')) return installer(req, res, path);
    // A form or request of another site never counts, with or without a session.
    if (!read && req.headers.origin !== `https://${req.headers.host}`) return send(res, 403);

    const session = sessionOf(req);
    const who = {
      address: plainAddress(address),
      browser: browserOf(req.headers['user-agent'] ?? ''),
    };
    const host = (req.headers.host ?? '').replace(/:\d+$/, '');
    const user = login.user(session);
    if (session && user) {
      const note = (deed: Deed, refused = false) => journal?.add(user.name, who, deed, refused);
      const parts = {
        ...{
          servers,
          deployments,
          projects,
          guests,
          rounds,
          mail,
          channels,
          branding,
          oldVms,
          security,
          updates,
          activity,
          files,
          snippets,
        },
        ...{ customers, presence, build: app.build },
        scope: new Scope(user, customers, projects),
      };
      if (path === '/api/session' && read) return send(res, 204);
      if (path === '/api/logout' && !read) {
        login.end(session);
        presence.leave(session);
        note({ event: 'out' });
        log(`Signed out: ${address}`);
        return send(res, 204, '', cookie('', '; Max-Age=0'));
      }
      if (
        path.startsWith('/api/') &&
        !/^\/api\/access(\/|$)/.test(path) &&
        !mayAsk(user.role, read, path)
      ) {
        log(`Not allowed (${user.role}): ${address}`);
        // What was sent is not read, so only what the address itself tells.
        const wanted = read ? null : doingOf(parts, path, null);
        if (wanted) note(named(said(wanted), customers), true);
        return send(res, 403, JSON.stringify({ error: 'role' }), {
          'Content-Type': 'application/json',
          // What was sent is not read.
          ...(read ? {} : { Connection: 'close' }),
        });
      }
      const [, area, project, iso] =
        /^\/api\/(deploy|reading)\/([0-9a-f-]{36}|legacy)\/iso\/(upload|file)$/.exec(path) ?? [];
      const builder = (all: Deployments) =>
        area === 'reading' ? all.readings.iso(project!) : all.of(project!).iso;
      if (iso === 'upload' && !read && deployments) {
        // The Proxmox VE ISO itself, about 1.6 GB: streamed to disk, never held in memory.
        try {
          await builder(deployments).upload(req, Number(req.headers['content-length'] ?? 0));
          const deed = doingOf(parts, path, null);
          if (deed) note(named(said(deed), customers));
          return send(res, 200, '{}', { 'Content-Type': 'application/json' });
        } catch (e) {
          const code = e instanceof ServiceError ? e.code : 'input';
          return send(
            res,
            code === 'busy' ? 409 : code === 'notFound' ? 404 : code === 'unknownIso' ? 422 : 400,
            JSON.stringify({ error: code }),
            { 'Content-Type': 'application/json', Connection: 'close' },
          );
        }
      }
      if (iso === 'file' && read && deployments) {
        let built;
        try {
          built = builder(deployments).file();
        } catch {
          return send(res, 404);
        }
        res.writeHead(200, {
          ...HEADERS,
          'Content-Type': 'application/octet-stream',
          'Content-Length': String(built.size),
          'Content-Disposition': `attachment; filename="${built.name}"`,
        });
        if (req.method === 'HEAD') return void res.end();
        return void built.stream.pipe(res);
      }
      const [, saved] = /^\/api\/backup\/file\/([a-z0-9._-]{1,80})$/.exec(path) ?? [];
      if ((saved || path === '/api/backup/upload') && backups && user.role === 'admin') {
        // Can be some gigabytes: streamed, never held in memory.
        try {
          if (saved && read) {
            const { size, stream } = backups.download(saved);
            res.writeHead(200, {
              ...HEADERS,
              'Content-Type': 'application/octet-stream',
              'Content-Length': String(size),
              'Content-Disposition': `attachment; filename="${saved}"`,
            });
            if (req.method === 'HEAD') return void res.end();
            note({ event: 'backupFetched', about: saved });
            stream.on('error', () => res.destroy());
            return void stream.pipe(res);
          }
          if (!saved && !read) {
            const name = await backups.upload(req, Number(req.headers['content-length'] ?? 0));
            note({ event: 'backupUploaded', about: name });
            return send(res, 200, JSON.stringify({ name }), { 'Content-Type': 'application/json' });
          }
        } catch (e) {
          const code = e instanceof ServiceError ? e.code : 'input';
          return send(res, code === 'notFound' ? 404 : 400, JSON.stringify({ error: code }), {
            'Content-Type': 'application/json',
            Connection: 'close',
          });
        }
        return send(res, 404);
      }
      const [, wanted] = /^\/api\/files\/file\/([0-9a-f]{16})$/.exec(path) ?? [];
      if (files && (wanted || path === '/api/files/upload')) {
        const by = login.several || user.shown ? shownName(user) : '';
        const x = { files, customers, projects, scope: parts.scope, by };
        try {
          if (wanted && read) {
            const { file, type, stream } = fetchFile(x, wanted);
            // Only what a browser can show without running anything; everything else is kept.
            const show = type !== null && url.searchParams.has('show');
            res.writeHead(200, {
              ...HEADERS,
              'Content-Type': show ? type : 'application/octet-stream',
              'Content-Length': String(file.size),
              'Content-Disposition': disposition(show ? 'inline' : 'attachment', file.name),
              'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; object-src 'self'; frame-ancestors 'none'", // prettier-ignore
            });
            if (req.method === 'HEAD') return void res.end();
            const from = stream();
            from.on('error', () => res.destroy());
            return void from.pipe(res);
          }
          if (!wanted && !read) {
            const about = newFileFrom(req.headers['x-strataprox-file']);
            const size = Number(req.headers['content-length'] ?? 0);
            const { id, deed } = await takeFile(x, about, req, size);
            note(named(deed, customers));
            return send(res, 200, JSON.stringify({ id }), { 'Content-Type': 'application/json' });
          }
        } catch (e) {
          if (!(e instanceof ServiceError) && !req.destroyed) throw e;
          const code = e instanceof ServiceError ? e.code : 'input';
          return send(res, statusFor(code), JSON.stringify({ error: code }), {
            'Content-Type': 'application/json',
            // What is still coming is not read.
            ...(read ? {} : { Connection: 'close' }),
          });
        }
        return send(res, 404);
      }
      const access = /^\/api\/access(?:\/([a-z/]+))?$/.exec(path);
      if (access) {
        const body = read ? null : await bodyOf(req, MAX_CERTIFICATE);
        if (!read && body === null) return send(res, 413, '', { Connection: 'close' });
        const what = access[1] ?? '';
        const backedUp = backups?.plan.on ?? false;
        const context = { login, certificates, settings, session, who, host, backedUp };
        const r = await accessApi(context, what, body);
        if (r && !read) {
          log(`Access, ${what} (${r.status}): ${address}`);
          const given = givenOf(body);
          const deed = r.status < 300 ? accessDeed(what, given) : null;
          if (deed) note(said(deed));
          const refused = r.status === 403 ? refusedAccess(what, given) : null;
          if (refused) note(refused, true);
        }
        return r
          ? send(res, r.status, r.body, { 'Content-Type': 'application/json' })
          : send(res, 404);
      }
      if (path.startsWith('/api/')) {
        const body = read ? null : await bodyOf(req, MAX_PROJECT);
        if (!read && body === null) return send(res, 413, '', { Connection: 'close' });
        const r = await api(
          {
            ...{ ...parts, journal, note, first: login.firstName },
            customerContext:
              user.role === 'admin'
                ? {
                    ...{ customers, projects, servers, security, deployments },
                    ...{ login, journal, files, snippets },
                    session,
                    who,
                  }
                : null,
            backup:
              user.role === 'admin' && backups && restore
                ? { ...{ backups, restore, login, session, who }, by: shownName(user) }
                : null,
            by: login.several || user.shown ? shownName(user) : '',
            me: { name: user.name, role: user.role, ...(user.shown && { shown: user.shown }) },
            browser: createHash('sha256').update(session).digest('hex'),
          },
          path,
          url.searchParams,
          body,
        );
        return r
          ? send(res, r.status, r.body, {
              'Content-Type': r.type ?? 'application/json',
              // Another picture has another address (`?v=`).
              ...(r.type && { 'Cache-Control': 'private, max-age=86400' }),
            })
          : send(res, 404);
      }
      // Somebody else signs in at the same computer, in a tab that did not know of the one before: who
      // is meant is who proves it, never who was there (round 29).
      const another = !read && login.exists && (path === '/login' || path === '/join');
      if (!another && (path === '/login' || path === '/join' || path.startsWith('/setup')))
        return go(res, to('/'));
      if (!another) {
        const file = read ? app.files.get(path) : undefined;
        if (!file) return send(res, 404);
        if (path === '/' || path === '/index.html')
          return send(res, 200, indexFor(app, user), {
            'Content-Type': file.type,
            'Content-Security-Policy': app.csp,
          });
        const gzip = file.gzip && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
        return send(res, 200, gzip ? file.gzip! : file.body, {
          'Content-Type': file.type,
          'Content-Security-Policy': app.csp,
          Vary: 'Accept-Encoding',
          ...(gzip ? { 'Content-Encoding': 'gzip' } : {}),
          ...(file.hashed ? { 'Cache-Control': 'private, max-age=31536000, immutable' } : {}),
        });
      }
    }

    const start = login.exists ? '/login' : '/setup';
    if (read) {
      if (path === start)
        return page(
          res,
          200,
          login.exists
            ? loginPage(locale, login.several, undefined, login.awaits)
            : setupPage(locale),
        );
      if (path === '/join' && login.exists) return page(res, 200, joinPage(locale));
      // A page goes to the login; what a script asks for only hears that there is none.
      return (req.headers.accept ?? '').includes('text/html') ? go(res, to(start)) : send(res, 401);
    }

    if (path !== '/login' && path !== '/setup' && path !== '/join') return send(res, 401);
    const body = await bodyOf(req);
    if (body === null) return send(res, 413, '', { Connection: 'close' });
    const form = new URLSearchParams(body);
    const field = (name: string) => form.get(name) ?? '';
    const enter = (token: string, what: string, page = '') => {
      // The one before has left with it: their session does not stay open unseen.
      if (session && user) {
        login.end(session);
        presence.leave(session);
      }
      log(`${what}: ${address}`);
      return go(res, `${to('/')}${page}`, cookie(token));
    };
    const refused = (e: LoginError) => log(`Refused (${e.error}): ${address}`);

    if (path === '/login') {
      const code = field('recovery') || field('code');
      const r = await login.signIn(who, { password: field('password'), code }, field('username'));
      // Whoever needed a recovery code may have lost the phone: on to where another is set up.
      if ('session' in r)
        return r.recovery
          ? enter(r.session, 'Signed in with a recovery code', '#/access')
          : enter(r.session, 'Signed in');
      refused(r);
      return page(res, statusOf(r), loginPage(locale, login.several, r, login.awaits));
    }
    // An invitation leads through the same steps as the first setup.
    const joins = path === '/join';
    if (login.exists !== joins) return go(res, to(login.exists ? '/login' : '/setup'));
    const firstPage = joins ? joinPage : setupPage;
    const pending = field('pending');
    if (field('step') === 'password') {
      const r = await login.choose(who, pending, field('password'), field('repeat'));
      if ('secret' in r)
        return page(res, 200, secondFactorPage(locale, pending, r.secret, host, { joins }));
      refused(r);
      const again =
        r.error === 'expired' ? firstPage(locale, r) : passwordPage(locale, pending, joins, r);
      return page(res, statusOf(r), again);
    }
    if (field('step') === 'factor') {
      const r = await login.finish(who, pending, field('code'));
      if ('session' in r) return enter(r.session, 'Login set up');
      refused(r);
      const secret = login.pendingSecret(pending);
      return page(
        res,
        statusOf(r),
        secret
          ? secondFactorPage(locale, pending, secret, host, { joins, error: r })
          : firstPage(locale, r),
      );
    }
    const r = joins
      ? await login.join(who, field('username'), field('setup'))
      : await login.begin(who, field('setup'));
    if ('pending' in r) return page(res, 200, passwordPage(locale, r.pending, joins));
    refused(r);
    return page(res, statusOf(r), firstPage(locale, r));
  }

  return (req, res) => {
    answer(req, res).catch((e: unknown) => {
      log(`Error: ${e instanceof Error ? e.message : String(e)}`);
      if (res.headersSent) res.destroy();
      else send(res, 500);
    });
  };
}

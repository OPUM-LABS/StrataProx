// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { Updates } from './updates.ts';
import { existsSync, readFileSync } from 'node:fs';
import { createServer, get } from 'node:https';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Locale } from '../src/i18n/types.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { Activity } from './activity.ts';
import { Backups } from './backups.ts';
import { Restore } from './restore.ts';
import { readApp } from './app.ts';
import { checkDataFormat } from './dataFormat.ts';
import { ofNight, withFileEnds } from './fileNights.ts';
import { FileStore } from './fileStore.ts';
import { Snippets } from './snippets.ts';
import { IsoStore } from './isoStore.ts';
import { Customers } from './customers.ts';
import { Deployments } from './deployments.ts';
import { InstallDhcp } from './dhcp.ts';
import { Journal } from './journal.ts';
import { GuestCreator } from './guests.ts';
import { RoundRunner } from './rounds.ts';
import { hasLogin, Login, resetLogin, setupCode } from './login.ts';
import { Branding } from './branding.ts';
import { Channels } from './channels.ts';
import { NightMail } from './mail.ts';
import { OldVms } from './oldVms.ts';
import { createListener } from './server.ts';
import { Security } from './security.ts';
import { Servers } from './servers.ts';
import { Projects } from './projects.ts';
import { ServiceSettings } from './settings.ts';
import { Certificates } from './tls.ts';

/**
 * The self-hosted edition: `serve` (default), `setup-code`, `reset-login` and
 * `health` (whether it answers, for Docker).
 * STRATAPROX_DATA (folder for the login and the certificate), STRATAPROX_PORT,
 * STRATAPROX_MODE (`read`, or `deploy` to set up new servers too), STRATAPROX_NAMES (more names for its own certificate, separated by commas),
 * STRATAPROX_ISOS (folder of the Proxmox VE ISOs, by default `isos` in the data folder),
 * STRATAPROX_BACKUPS (folder of the backups of StrataProx itself, by default `backups` there),
 * STRATAPROX_FILES (folder of the files of customers, by default `files` there),
 * STRATAPROX_VERSION (set in the image: which build this is; the package has the file `version`).
 */

const here = dirname(fileURLToPath(import.meta.url));
const dataDir = process.env.STRATAPROX_DATA || '/var/lib/strataprox';
const port = Number(process.env.STRATAPROX_PORT || 8443);
const names = (process.env.STRATAPROX_NAMES ?? '')
  .split(',')
  .map((n) => n.trim())
  .filter(Boolean);
const mode = process.env.STRATAPROX_MODE === 'deploy' ? 'deploy' : 'read';
const log = (line: string) => console.log(line);

/** Which build the package holds (service/package.sh). */
function packed(): string {
  try {
    return readFileSync(join(here, 'version'), 'utf8').trim();
  } catch {
    return '';
  }
}

async function serve() {
  try {
    checkDataFormat(dataDir, log);
  } catch (e) {
    console.error((e as Error).message);
    process.exit(1);
  }
  const build = process.env.STRATAPROX_VERSION || packed();
  const backups = new Backups(dataDir, log, { folder: process.env.STRATAPROX_BACKUPS, build });
  const files = new FileStore(dataDir, log, { dir: process.env.STRATAPROX_FILES });
  backups.withFiles(files);
  // Before anything of this version writes into the data.
  await backups.beforeUpdate();
  const login = new Login(dataDir);
  // First, as it sets the time zone for everything after it.
  const settings = new ServiceSettings(dataDir);
  const projects = new Projects(dataDir, log);
  const customers = new Customers(dataDir, log);
  const snippets = new Snippets(dataDir, log);
  const mail = new NightMail(dataDir, log);
  const channels = new Channels(dataDir, log);
  const branding = new Branding(dataDir, log);
  const servers: Servers = new Servers(dataDir, log, {
    onRead: (id, text) => {
      projects.takeRead(id, text);
      // Once this read is noted as the newest one.
      if (security.isOn) setImmediate(() => void security.check(id));
    },
    onNight: async () => {
      await security.night();
      const reports = (locale: Locale) =>
        withFileEnds(
          projects.nightReports(
            locale,
            (id) => servers.days(id),
            (ids, byHand) => security.urgent(ids, locale, byHand),
          ),
          { files, customers, projects },
          locale,
        );
      const whose = ofNight(customers);
      // One that goes wrong does not keep the other from being sent.
      await channels
        .night(servers.state().servers, reports, (p) => customers.nameOf(whose(p)))
        .catch((e: unknown) => log(`Messages after the nightly read: ${String(e)}`));
      await mail.night(servers.state().servers, reports, {
        list: customers
          .list()
          .flatMap(({ id, name, mail: to }) => (to ? [{ id, name, mail: to }] : [])),
        ofProject: whose,
        nameOf: customers.nameOf,
      });
    },
  });
  const security: Security = new Security(dataDir, log, servers);
  // The nightly read (v2.0 item 4): checked every minute.
  setInterval(() => void servers.tick(), 60_000).unref();
  // What was removed 30 days ago.
  setInterval(() => files.clear(), 6 * 3600_000).unref();
  const certificates = new Certificates(dataDir, names, log);
  const deployments =
    mode === 'deploy'
      ? new Deployments(dataDir, log, {
          projects,
          labelOf: (id) => {
            if (!projects.ids().includes(id)) return null;
            customers.numberAll('projects', [id]);
            return customers.labelOf(id, projects.nameOf(id));
          },
          fingerprint: () => certificates.current.fingerprint,
          dhcp: new InstallDhcp(join(dataDir, 'dhcp'), log, { port }),
          isos: new IsoStore(process.env.STRATAPROX_ISOS || join(dataDir, 'isos'), log),
        })
      : null;
  const guests = mode === 'deploy' ? new GuestCreator(dataDir, log, { servers }) : null;
  const rounds = guests && new RoundRunner(dataDir, log, guests.hosts);
  const activity = new Activity();
  const oldVms = new OldVms(dataDir, log);
  oldVms.activity = activity;
  servers.activity = activity;
  security.activity = activity;
  if (guests) guests.activity = activity;
  if (rounds) rounds.activity = activity;
  if (deployments) deployments.activity = activity;
  const journal = new Journal(dataDir);
  backups.activity = activity;
  backups.onProblem = ({ problem }) => {
    const text = (locale: Locale) => {
      const t = MESSAGES[locale].selfBackup;
      return { title: t.message.title, text: `${t.problems[problem!]}\n\n${t.message.text}` };
    };
    void mail.tell(text).then(() => channels.tell(text)).catch((e: unknown) => log(`Message about the backup: ${String(e)}`)); // prettier-ignore
  };
  const restore = new Restore(
    backups,
    {
      ...{ login, projects, customers, servers, settings, mail, channels, branding, security },
      ...{ certificates, journal, deployments, files, snippets },
    },
    log,
  );
  setInterval(() => void backups.tick().catch((e: unknown) => log(`Backup: ${String(e)}`)), 60_000).unref(); // prettier-ignore
  const updates = new Updates(dataDir, log, settings, { build, docker: existsSync('/.dockerenv') });
  void updates.tick();
  setInterval(() => void updates.tick(), 3600_000).unref();
  const app = readApp(process.env.STRATAPROX_APP || join(here, 'app'), mode);
  const server = createServer(
    { cert: certificates.current.cert, key: certificates.current.key },
    createListener({
      ...{
        login,
        app,
        servers,
        projects,
        deployments,
        guests,
        rounds,
        mail,
        channels,
        branding,
        oldVms,
        security,
        updates,
        activity,
        backups,
        restore,
        files,
        snippets,
      },
      ...{ certificates, settings, customers, journal, log },
    }),
  );
  certificates.onChange = ({ cert, key }) => server.setSecureContext({ cert, key });
  server.on('error', (e) => {
    console.error(e.message);
    process.exit(1);
  });
  server.listen(port, () => {
    log(`StrataProx${build ? ` ${build}` : ''} answers on port ${port} (HTTPS), mode: ${mode}.`);
    const { own, fingerprint } = certificates.current;
    log(`${own ? 'Certificate made by StrataProx itself' : 'Certificate'}, SHA-256 ${fingerprint}`);
    if (!login.exists) log(`No login yet. Setup code: ${setupCode(dataDir)}`);
  });
  // A renewed certificate is taken over without a restart.
  setInterval(() => {
    try {
      certificates.look();
    } catch (e) {
      log(`Certificate not renewed: ${(e as Error).message}`);
    }
  }, 24 * 3600_000).unref();
  // Only from here on, so a start that fails still ends. The last net: one failed write must not end every session and lock an open deployment.
  for (const what of ['uncaughtException', 'unhandledRejection'] as const)
    process.on(what, (e: unknown) =>
      log(`Error: ${e instanceof Error ? (e.stack ?? e.message) : String(e)}`),
    );
  for (const signal of ['SIGINT', 'SIGTERM'] as const)
    process.on(signal, () => {
      servers.stop();
      restore.close();
      journal.close();
      deployments?.close();
      guests?.close();
      rounds?.close();
      server.close(() => process.exit(0));
      server.closeAllConnections();
    });
}

/** Asks the running service on this machine; its own certificate is no question here. */
function health() {
  const request = get(
    { host: '127.0.0.1', port, path: '/login', rejectUnauthorized: false, timeout: 4000 },
    (r) => process.exit((r.statusCode ?? 500) < 500 ? 0 : 1),
  );
  request.on('timeout', () => request.destroy(new Error('No answer within 4 seconds')));
  request.on('error', (e) => {
    console.error(e.message);
    process.exit(1);
  });
}

switch (process.argv[2] ?? 'serve') {
  case 'serve':
    void serve();
    break;
  case 'setup-code':
    if (hasLogin(dataDir)) log('The login is set up already. Forget it with “reset-login”.');
    else log(setupCode(dataDir));
    break;
  case 'reset-login':
    log(`Login and sessions are gone. New setup code: ${resetLogin(dataDir)}`);
    break;
  case 'health':
    health();
    break;
  default:
    console.error('Use: strataprox [serve | setup-code | reset-login | health]');
    process.exit(2);
}

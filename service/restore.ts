// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  BACKUP_PARTS,
  RESTORE_SETTINGS,
  type RestoreChoice,
  type RestoreConnection,
  type RestoreCustomer,
  type RestoreDone,
  type RestoreProject,
  type RestoreSetting,
  type RestoreView,
} from '../src/lib/backupTypes.ts';
import { OWN_CUSTOMER, type Rights } from '../src/lib/rights.ts';
import { READ_KEEP_DEFAULT, READ_TIME_DEFAULT } from '../src/lib/serviceTypes.ts';
import { entriesOf, type BackupHeader } from './backupFile.ts';
import type { Backups } from './backups.ts';
import type { Branding } from './branding.ts';
import type { Channels } from './channels.ts';
import { Customers } from './customers.ts';
import type { Deployments } from './deployments.ts';
import { FileOpener } from './fileBackup.ts';
import { FileStore, type KeptFile } from './fileStore.ts';
import type { Journal } from './journal.ts';
import { Login, type LoginError } from './login.ts';
import type { NightMail } from './mail.ts';
import { hasRoom, writeBinaryPrivate } from './privateFile.ts';
import type { Projects } from './projects.ts';
import type { Security } from './security.ts';
import { ServiceError, Servers } from './servers.ts';
import type { ServiceSettings } from './settings.ts';
import type { Snippets } from './snippets.ts';
import type { Who } from './signIns.ts';
import { certificateProblem, type Certificates } from './tls.ts';

/**
 * Brings things back from a backup of StrataProx. It is opened into a folder of its own first and
 * compared with what is here; nothing changes before somebody has chosen what to take. Every store
 * then takes its part itself, with the checks it has for everything that comes in.
 *
 * What is about getting in is of today: nobody who can sign in here gets an old password, an old
 * authenticator or old rights, and a connection keeps the host key that was confirmed last.
 */

/** An open backup is readable, so it does not lie around. */
const OPEN_MS = 3600_000;
/** All of it, unpacked. */
const MAX_OPEN = 100 * 1024 ** 3;
const PROJECT = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.json$/;

export interface RestoreParts {
  login: Login;
  projects: Projects;
  customers: Customers;
  servers: Servers;
  settings?: ServiceSettings | null;
  mail?: NightMail | null;
  channels?: Channels | null;
  branding?: Branding | null;
  security?: Security | null;
  certificates?: Certificates | null;
  journal?: Journal | null;
  deployments?: Deployments | null;
  files?: FileStore | null;
  snippets?: Snippets | null;
}

const jsonIn = (dir: string, name: string): unknown => {
  try {
    return JSON.parse(readFileSync(join(dir, name), 'utf8'));
  } catch {
    return null;
  }
};
const textIn = (dir: string, name: string): string | null => {
  try {
    return readFileSync(join(dir, name), 'utf8');
  } catch {
    return null;
  }
};
const namesIn = (dir: string) => (existsSync(dir) ? readdirSync(dir) : []);

/** What a setting says in a data folder, to compare; null = nobody has set it. */
const SAYS: Record<RestoreSetting, (dir: string) => unknown> = {
  zone: (dir) => (jsonIn(dir, 'settings.json') as { zone?: string } | null)?.zone ?? null,
  night: (dir) => {
    const s = jsonIn(dir, 'reads.json') as { at?: string; keepDays?: number } | null;
    if (!s?.at || !s.keepDays) return null;
    return s.at === READ_TIME_DEFAULT && s.keepDays === READ_KEEP_DEFAULT ? null : [s.at, s.keepDays]; // prettier-ignore
  },
  mail: (dir) => jsonIn(dir, 'mail.json'),
  channels: (dir) => {
    const list = jsonIn(dir, 'channels.json') as { id: string }[] | null;
    if (!Array.isArray(list) || list.length === 0) return null;
    return list.map((c) => JSON.stringify({ ...c, id: '' })).sort();
  },
  brand: (dir) => {
    const s = jsonIn(dir, 'branding.json') as { licence?: string; logo?: unknown } | null;
    return s && (s.licence || s.logo) ? s : null;
  },
  start: (dir) => Customers.in(dir)?.start ?? null,
  holes: (dir) => ((jsonIn(dir, 'security.json') as { on?: boolean } | null)?.on ? true : null),
  certificate: (dir) => textIn(dir, 'tls.crt'),
  plan: (dir) => {
    const s = jsonIn(dir, 'backup.json') as Record<string, unknown> | null;
    const key = s?.key as { id?: string } | null | undefined;
    return s && key ? [s.on, s.at, s.keep, key.id] : null;
  },
};

export class Restore {
  private readonly backups: Backups;
  private readonly parts: RestoreParts;
  private readonly log: (line: string) => void;
  private open: {
    name: string;
    header: BackupHeader;
    /** Opens the files that lie beside it. */
    files: FileOpener;
    /** Those that can be found, by their ID. */
    found: Set<string>;
  } | null = null;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    backups: Backups,
    parts: RestoreParts,
    log: (line: string) => void = () => undefined,
  ) {
    this.backups = backups;
    this.parts = parts;
    this.log = log;
    // Left open when StrataProx ended.
    this.close();
  }

  private get dir() {
    return join(this.backups.dataDir, 'restore');
  }

  close() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.open = null;
    rmSync(this.dir, { recursive: true, force: true });
  }

  /** Unpacks a backup of the list with its passphrase. */
  async look(name: string, passphrase: string): Promise<void> {
    const { path, header, line, key } = await this.backups.unlock(name, passphrase);
    await this.backups.alone('opening', async () => {
      this.close();
      mkdirSync(this.dir, { mode: 0o700 });
      try {
        let size = 0;
        for await (const e of entriesOf(path, line, key)) {
          size += e.data.length;
          if (size > MAX_OPEN || !hasRoom(this.dir, e.data.length))
            throw new ServiceError('noRoom');
          const to = join(this.dir, e.path);
          mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
          writeBinaryPrivate(to, e.data);
        }
      } catch (e) {
        this.close();
        throw e;
      }
      const found = await this.backups.filesKnown();
      for (const f of namesIn(join(this.dir, 'files'))) if (/^[0-9a-f]{16}$/.test(f)) found.add(f);
      this.open = { name, header, files: new FileOpener(passphrase), found };
      this.timer = setTimeout(() => {
        if (this.backups.working !== 'restoring') this.close();
      }, OPEN_MS);
      this.timer.unref();
      this.log(`Backup of StrataProx opened: ${name}`);
    });
  }

  /** Nothing is here yet that a restore could collide with. */
  private get fresh(): boolean {
    const { customers, servers, projects } = this.parts;
    return (
      customers.list().every((c) => c.id === OWN_CUSTOMER) &&
      servers.state().servers.length === 0 &&
      projects.allEmpty()
    );
  }

  /** Files of the backup that are not here; one that was removed then is not brought back. */
  private missingFiles(): KeptFile[] {
    const { files } = this.parts;
    if (!files || files.folder() === 'missing') return [];
    const here = new Set(files.list((f) => !f.removed).map((f) => f.id));
    return namesIn(join(this.dir, 'files')).flatMap((n) => {
      const f = n.endsWith('.json') ? FileStore.read(textIn(this.dir, `files/${n}`) ?? '') : null;
      return f && !f.removed && !here.has(f.id) ? [f] : [];
    });
  }

  view(): RestoreView | null {
    if (!this.open) return null;
    const { dir } = this;
    const { name, header } = this.open;
    const { projects, customers, servers, login, journal, deployments } = this.parts;
    const theirs = Customers.in(dir);
    const gone = new Set(projects.list().purged);
    const seen = namesIn(join(dir, 'projects')).flatMap((f): RestoreProject[] => {
      const id = PROJECT.exec(f)?.[1];
      const one = id ? projects.besides(id, join(dir, 'projects', f)) : null;
      if (!id || !one) return [];
      const customer = theirs?.projects[id] ?? OWN_CUSTOMER;
      if (one.state === 'new' || one.state === 'gone') return [{ id, ...one, customer }];
      const here = projects.list().projects.find((p) => p.id === id);
      return [{ id, ...one, customer, ...(here && { hereAt: here.savedAt, hereName: here.name }) }];
    });
    const people = (theirs?.customers ?? []).flatMap((c): RestoreCustomer[] => {
      const known = customers.has(c.id);
      const own = c.id === OWN_CUSTOMER;
      // Of the own one only what was set for it.
      if (own && !c.mail && !c.logo) return [];
      const left = !known && Object.entries(theirs!.projects).some(([p, x]) => x === c.id && gone.has(p)); // prettier-ignore
      const state = !known
        ? left
          ? 'gone'
          : 'new'
        : customers.same(c, theirs?.numbers?.customers[c.id])
          ? 'same'
          : 'different';
      return [{ id: c.id, name: c.name, state }];
    });
    const list = Servers.in(dir);
    const mine = servers.state();
    const theirKey = textIn(dir, 'read_key') && textIn(dir, 'read_key.pub')?.trim().split(/\s+/).slice(0, 2).join(' '); // prettier-ignore
    const connections = list.map((s): RestoreConnection => {
      const here = servers.has(s.id) ? s.id : servers.sameAddress(s.address);
      return {
        ...{ id: s.id, name: s.last?.name || s.address, address: s.address },
        state: here ? 'here' : 'new',
        nights: here === s.id || !here ? servers.missingNights(dir, s.id).length : 0,
      };
    });
    const { dataDir } = this.backups;
    const { fresh } = this;
    return {
      ...{ name, at: header.at, build: header.build, fresh, some: header.some === true },
      parts: BACKUP_PARTS.filter((p) => header.parts.includes(p)),
      customers: people,
      projects: seen.sort((a, b) => a.name.localeCompare(b.name)),
      connections,
      key:
        theirKey === mine.key ? 'same' : theirKey && mine.servers.length === 0 ? 'take' : 'other',
      people: Login.in(dir).map((p) => ({ ...p, state: login.taken(p.name) ? 'here' : 'new' })),
      logins: login.alone,
      settings: RESTORE_SETTINGS.flatMap((id) => {
        const then = SAYS[id](dir);
        if (then === null || then === undefined) return [];
        const now = SAYS[id](dataDir);
        const same = JSON.stringify(now) === JSON.stringify(then);
        return [{ id, state: same ? ('same' as const) : now === null ? ('new' as const) : ('different' as const) }]; // prettier-ignore
      }),
      log: journal?.countMissing(dir) ?? 0,
      // Those of a customer of the backup too: they come along with them.
      snippets: this.parts.snippets?.missing(dir, () => true).length ?? 0,
      files: this.missingFiles().reduce(
        (n, f) => ({
          count: n.count + 1,
          size: n.size + f.size,
          lost: n.lost + (this.open!.found.has(f.id) ? 0 : 1),
        }),
        { count: 0, size: 0, lost: 0 },
      ),
      // Beside others it could plan servers that are in use by now.
      deployments:
        !deployments || !fresh
          ? []
          : namesIn(join(dir, 'deploy')).flatMap((id) => {
              const d = jsonIn(join(dir, 'deploy', id), 'deployment.json') as { project?: string; servers?: { hostname: string }[] } | null; // prettier-ignore
              return d ? [{ id, project: d.project ?? '', hosts: (d.servers ?? []).map((s) => s.hostname) }] : []; // prettier-ignore
            }),
    };
  }

  /** Takes what was chosen, after a backup of what is here now. */
  async take(
    choice: RestoreChoice,
    { who, session, by, suffix }: { who: Who; session: string; by: string; suffix: string },
  ): Promise<RestoreDone | LoginError> {
    const view = this.view();
    if (!this.open || !view) throw new ServiceError('notFound');
    const { header } = this.open;
    const { dir } = this;
    const { login, projects, customers, servers, journal, deployments } = this.parts;
    return this.backups.alone('restoring', async () => {
      let before: string;
      try {
        before = await this.backups.make('restore', { key: this.backups.key ?? header.key });
      } catch (e) {
        this.log(`Nothing restored, as the backup before it failed: ${String(e)}`);
        throw new ServiceError('backupBefore');
      }
      const done: RestoreDone = {
        ...{ before, invited: [], failed: [], own: login.ownIn(session, dir) },
        counts: {
          projects: 0,
          customers: 0,
          connections: 0,
          people: 0,
          settings: 0,
          files: 0,
          snippets: 0,
        },
      };
      const attempt = (
        what: RestoreDone['failed'][number]['what'],
        name: string,
        run: () => void,
      ) => {
        try {
          run();
          return true;
        } catch (e) {
          this.log(`Not restored: ${what} ${name}: ${String(e)}`);
          done.failed.push({ what, name });
          return false;
        }
      };
      const theirs = Customers.in(dir);

      const taken = view.projects.filter((p) => Object.hasOwn(choice.projects, p.id));
      // A project needs its customer, also when nobody chose that.
      const needed = new Set(taken.map((p) => p.customer));
      for (const c of theirs?.customers ?? [])
        if (choice.customers.includes(c.id) || (needed.has(c.id) && !customers.has(c.id)))
          if (attempt('project', c.name, () => customers.takeBack(dir, c))) done.counts.customers++;

      if (choice.connections.length > 0 && view.key === 'take')
        attempt('connection', 'read_key', () => servers.takeKey(dir));
      /** One that is connected here under another ID: the projects name that one from now on. */
      const renamed = new Map<string, string>();
      for (const s of Servers.in(dir)) {
        const other = servers.has(s.id) ? null : servers.sameAddress(s.address);
        if (other) renamed.set(s.id, other);
        if (other || !choice.connections.includes(s.id)) continue;
        const ok = attempt('connection', s.last?.name || s.address, () => {
          const here = servers.has(s.id);
          servers.takeBack(dir, s);
          const whose = theirs?.servers[s.id];
          if (!here && whose && customers.has(whose)) customers.giveServer(s.id, whose);
          this.takeAccepted(s.id);
        });
        if (ok) done.counts.connections++;
      }

      const withIds = (text: string) =>
        [...renamed].reduce((t, [from, to]) => t.replaceAll(from, to), text);
      for (const p of taken) {
        const file = join(dir, 'projects', `${p.id}.json`);
        const ok = attempt('project', p.name, () => {
          const whose = customers.has(p.customer) ? p.customer : OWN_CUSTOMER;
          if (choice.projects[p.id] === 'both' && p.hereAt) {
            const id = projects.takeBeside(file, suffix, by);
            customers.giveProject(id, customers.ofProject(p.id));
            return;
          }
          projects.takeBack(p.id, file, join(dir, 'projects', 'history', p.id), by, withIds);
          // Who may see one that is here is a matter of today.
          if (p.hereAt) return;
          customers.giveProject(p.id, whose);
          // One that nobody has put anything into gives it back.
          const there = new Set(projects.ids().filter((id) => !projects.empty(id)));
          customers.numberBack(dir, 'projects', p.id, (x) => there.has(x));
        });
        if (ok) done.counts.projects++;
      }

      const rightsHere = ({ all, team, customers: some, projects: few }: Rights): Rights => {
        const only = <T>(list: Record<string, T> | undefined, has: (id: string) => boolean) => {
          const left = Object.entries(list ?? {}).filter(([id]) => has(id));
          return left.length > 0 ? Object.fromEntries(left) : undefined;
        };
        const [c, p] = [only(some, customers.has), only(few, (id) => projects.ids().includes(id))];
        return {
          ...{ ...(all && { all }), ...(team && { team }) },
          ...{ ...(c && { customers: c }), ...(p && { projects: p }) },
        };
      };
      login.nameAsIn(session, dir);
      if (Object.keys(choice.people).length > 0) {
        const r = login.takeBack(who, session, dir, choice.people, rightsHere);
        // It locked itself while the backup before was made: what is done stays, and this is said.
        if ('error' in r)
          for (const name of Object.keys(choice.people)) done.failed.push({ what: 'person', name });
        else {
          done.invited = r.invited;
          done.counts.people = r.taken;
        }
      }

      for (const s of view.settings)
        if (choice.settings.includes(s.id) && attempt('setting', s.id, () => this.setting(s.id)))
          done.counts.settings++;
      if (choice.log) attempt('setting', 'log', () => journal?.takeBack(dir, Login.firstIn(dir)));
      if (choice.files) await this.takeFiles(done);
      if (choice.snippets)
        attempt('setting', 'snippets', () => {
          const { snippets } = this.parts;
          const missing = snippets?.missing(dir, customers.has) ?? [];
          snippets?.takeBack(missing);
          done.counts.snippets = missing.length;
        });
      for (const d of view.deployments)
        if (choice.deployments.includes(d.id))
          attempt('deployment', d.project, () => {
            if (!projects.ids().includes(d.id)) throw new ServiceError('notFound');
            deployments!.takeBack(dir, d.id);
          });
      this.log(`Restored from a backup: ${done.counts.projects} projects, ${done.counts.connections} connections`); // prettier-ignore
      this.close();
      return done;
    });
  }

  /** Only of customers that are here now: nobody else could see them. */
  private async takeFiles(done: RestoreDone) {
    const { files, customers } = this.parts;
    for (const f of this.missingFiles()) {
      if (!customers.has(f.customer)) continue;
      const inside = join(this.dir, 'files', f.id);
      try {
        const data = existsSync(inside)
          ? readFileSync(inside)
          : await this.backups.fileFrom(f.id, this.open!.files, this.dir);
        if (!data) throw new ServiceError('notFound');
        // A project may be another customer's by now, or gone: then it is the customer's own.
        const { project, ...rest } = f;
        const same = project !== undefined && customers.ofProject(project) === f.customer;
        files!.takeBack(same ? f : rest, data);
        done.counts.files++;
      } catch (e) {
        this.log(`Not restored: file ${f.id}: ${String(e)}`);
        done.failed.push({ what: 'file', name: f.name });
      }
    }
  }

  /** Known holes somebody answered for, unless there are answers here. */
  private takeAccepted(server: string) {
    const name = `security-accepted-${server}.json`;
    const to = join(this.backups.dataDir, name);
    const list = jsonIn(this.dir, name);
    if (Array.isArray(list) && !existsSync(to)) writeBinaryPrivate(to, JSON.stringify(list));
  }

  private setting(id: RestoreSetting) {
    const { settings, servers, mail, channels, branding, security, certificates } = this.parts;
    const { dir } = this;
    const need = <T>(part: T | null | undefined): T => {
      if (!part) throw new ServiceError('notFound');
      return part;
    };
    const fits = (ok: boolean) => {
      if (!ok) throw new ServiceError('input');
    };
    switch (id) {
      case 'zone':
        return fits(need(settings).setZone(String(SAYS.zone(dir))));
      case 'night': {
        const [at, keepDays] = SAYS.night(dir) as [string, number];
        return servers.schedule({ at, keepDays });
      }
      case 'mail':
        return need(mail).save(jsonIn(dir, 'mail.json') as Record<string, unknown>);
      case 'channels':
        return need(channels).takeBack(jsonIn(dir, 'channels.json'));
      case 'brand':
        return need(branding).takeBack(jsonIn(dir, 'branding.json'));
      case 'start':
        return this.parts.customers.setStart('', SAYS.start(dir));
      case 'holes':
        return void need(security).switch(true);
      case 'certificate': {
        const [cert, key] = [textIn(dir, 'tls.crt') ?? '', textIn(dir, 'tls.key') ?? ''];
        fits(certificateProblem(cert, key) === null);
        return need(certificates).use(cert, key);
      }
      case 'plan':
        return this.backups.takePlan(jsonIn(dir, 'backup.json'));
    }
  }
}

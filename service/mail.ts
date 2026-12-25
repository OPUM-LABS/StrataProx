import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { MESSAGES } from '../src/i18n/messages.ts';
import type { NightReport } from '../src/lib/nightly.ts';
import type {
  CustomerMail,
  MailResult,
  MailSettings,
  MailState,
  ServiceServer,
} from '../src/lib/serviceTypes.ts';
import { ADDRESS } from './mailAddress.ts';
import { writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';
import { MailError, sendMail } from './smtp.ts';

/**
 * The mail after the nightly read: what is wrong, what is due, what would be missing after a loss
 * and what the read completed. Off until someone sets it up. The password has to be usable at night without anyone, so it lies in
 * `mail.json` in the data folder, which only the service can read; the page never gets it back.
 */

interface Stored extends MailSettings {
  password: string;
}
interface Memory {
  /** What the last mail told, or what was there when none was needed. */
  seen: string[];
  /** The same by customer, for their own reports. */
  customers?: Record<string, string[]>;
  last: MailState['last'];
}

const HOST = /^[A-Za-z0-9](?:[A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;

export type Night = NightReport & { id: string };

export class NightMail {
  private readonly file: string;
  private readonly memoryFile: string;
  private readonly log: (line: string) => void;
  private readonly now: () => number;
  private readonly ca: string | undefined;

  /** `ca` only in the tests. */
  constructor(
    dataDir: string,
    log: (line: string) => void,
    { now = Date.now, ca }: { now?: () => number; ca?: string } = {},
  ) {
    this.file = join(dataDir, 'mail.json');
    this.memoryFile = join(dataDir, 'mail-sent.json');
    this.log = log;
    this.now = now;
    this.ca = ca;
  }

  private read<T>(file: string): T | null {
    try {
      return JSON.parse(readFileSync(file, 'utf8')) as T;
    } catch {
      return null;
    }
  }
  private get stored() {
    return this.read<Stored>(this.file);
  }
  private get memory() {
    return this.read<Memory>(this.memoryFile) ?? { seen: [], last: null };
  }
  private remember(patch: Partial<Memory>) {
    writePrivate(this.memoryFile, JSON.stringify({ ...this.memory, ...patch }));
  }

  state(): MailState {
    const s = this.stored;
    if (!s) return { settings: null, hasPassword: false, last: null };
    const { password, ...settings } = s;
    return { settings, hasPassword: password !== '', last: this.memory.last };
  }

  /** `password` null keeps the one that is there, as long as it goes to the same account. */
  save(given: Record<string, unknown>) {
    const text = (k: string) => (typeof given[k] === 'string' ? given[k].trim() : '');
    const to = Array.isArray(given.to) ? given.to.map((t) => String(t).trim()) : [];
    const port = Number(given.port);
    const s: MailSettings = {
      host: text('host'),
      port,
      security: given.security === 'tls' || given.security === 'none' ? given.security : 'starttls',
      user: text('user'),
      from: text('from'),
      to,
      when: given.when === 'always' ? 'always' : 'new',
      locale: given.locale === 'de' ? 'de' : 'en',
    };
    if (!HOST.test(s.host) || !Number.isInteger(port) || port < 1 || port > 65535)
      throw new ServiceError('input');
    if (![s.from, ...to].every((a) => ADDRESS.test(a)) || to.length < 1 || to.length > 20)
      throw new ServiceError('input');
    if (s.user.length > 320 || /[\0\r\n]/.test(s.user)) throw new ServiceError('input');
    // Nobody could read along: a password never goes out unencrypted.
    if (s.user && s.security === 'none') throw new ServiceError('input');
    let password = typeof given.password === 'string' ? given.password : null;
    if (password === null) {
      const old = this.stored;
      const same =
        old && (['host', 'port', 'security', 'user'] as const).every((k) => old[k] === s[k]);
      if (old?.password && s.user && !same) throw new ServiceError('mailPassword');
      password = same ? old.password : '';
    }
    if (password.length > 1024 || /[\0\r\n]/.test(password)) throw new ServiceError('input');
    if (s.user && !password) throw new ServiceError('mailPassword');
    writePrivate(this.file, JSON.stringify({ ...s, password: s.user ? password : '' }));
    this.log('Mail after the nightly read: set up');
  }

  off() {
    rmSync(this.file, { force: true });
    rmSync(this.memoryFile, { force: true });
    this.log('Mail after the nightly read: off');
  }

  async test(): Promise<MailResult> {
    const s = this.stored;
    if (!s) throw new ServiceError('notFound');
    const t = MESSAGES[s.locale].service.mail.text;
    return this.send(s, t.testSubject, t.testBody);
  }

  private async send(s: Stored, subject: string, body: string): Promise<MailResult> {
    const at = new Date(this.now());
    let result: MailResult = { ok: true };
    try {
      await sendMail(s, subject, body, { now: at, ...(this.ca ? { ca: this.ca } : {}) });
      this.log('Mail sent');
    } catch (e) {
      const { kind, detail } = e instanceof MailError ? e : new MailError('connect', String(e));
      result = { ok: false, kind, detail };
      this.log(`Mail not sent: ${kind}`);
    }
    this.remember({ last: { at: at.toISOString(), ...result } });
    return result;
  }

  /** After the nightly read. Nothing is sent when there is nothing new, unless asked for. */
  async night(
    servers: ServiceServer[],
    projectsIn: (locale: 'en' | 'de') => Night[],
    /** Those who get a report about one customer only, and whose a project is. */
    { list, ofProject, nameOf }: { list: { id: string; name: string; mail: CustomerMail }[]; ofProject: (project: string) => string; nameOf: (customer: string) => string } = { list: [], ofProject: () => '', nameOf: () => '' }, // prettier-ignore
  ) {
    const s = this.stored;
    if (!s) return;
    const { seen, customers = {} } = this.memory;
    const all = projectsIn(s.locale);
    // Several customers in one mail: each with its name before those of its projects.
    const several = new Set(all.map((p) => ofProject(p.id))).size > 1;
    const team = await this.report(s, new Set(seen), servers, all, '', (p) =>
      several ? nameOf(ofProject(p.id)) : '',
    );
    if (team) this.remember({ seen: team });
    for (const { id, name, mail } of list) {
      const own = projectsIn(mail.locale).filter((p) => ofProject(p.id) === id);
      // What could not be read is for whoever looks after StrataProx.
      const told = await this.report(
        { ...s, ...mail },
        new Set(customers[id] ?? []),
        [],
        own,
        name,
      );
      if (told) this.remember({ customers: { ...this.memory.customers, [id]: told } });
    }
  }

  /** One mail; what it told, or null when it could not be sent: then it is still new tomorrow. */
  private async report(
    s: Stored,
    seen: ReadonlySet<string>,
    servers: ServiceServer[],
    projects: Night[],
    /** Whose it is; '' = of all. */
    about: string,
    whose: (p: Night) => string = () => '',
  ): Promise<string[] | null> {
    const M = MESSAGES[s.locale].service;
    const t = M.mail.text;
    const failed = servers.flatMap((x) => {
      const name = x.last?.name || x.address;
      if (x.error)
        return [{ key: `read:${x.id}:${x.error.kind}`, text: `${name}: ${M.reading.kinds[x.error.kind]}` }]; // prettier-ignore
      return x.last?.failed
        ? [{ key: `part:${x.id}`, text: `${name}: ${M.reading.someFailed(x.last.failed)}` }]
        : [];
    });
    const keys = [
      ...failed.map((f) => f.key),
      ...projects.flatMap((p) =>
        [...p.problems, ...p.due, ...p.ready].map((i) => `${p.id}:${i.key}`),
      ),
    ];
    if (s.when === 'new' && keys.every((k) => seen.has(k))) return keys;
    // A customer without a project has nothing to hear about.
    if (about && projects.length === 0) return keys;
    const list = (title: string, items: string[]) =>
      items.length > 0
        ? [
            `${title}\n${items
              .filter(Boolean)
              .map((i) => `- ${i}`)
              .join('\n')}`,
          ]
        : [];
    const parts = projects.flatMap((p) => {
      const inside = [
        ...list(
          t.problems,
          p.problems.map((i) => i.text),
        ),
        ...list(
          t.due,
          p.due.map((i) => i.text),
        ),
        ...list(
          t.ready,
          p.ready.map((i) => i.text),
        ),
        ...list(t.done, p.done),
      ];
      const name = [whose(p), p.project].filter(Boolean).join(' · ');
      return [`== ${name} ==`, ...(inside.length > 0 ? inside : [t.well])];
    });
    const wrong = failed.length + projects.reduce((n, p) => n + p.problems.length, 0);
    const due = projects.reduce((n, p) => n + p.due.length, 0);
    const ready = projects.reduce((n, p) => n + p.ready.length, 0);
    const subject = [t.subject(wrong, due, ready), about].filter(Boolean).join(' · ');
    const body = [
      ...list(
        t.unread,
        failed.map((f) => f.text),
      ),
      ...parts,
      t.end,
    ].join('\n\n');
    return (await this.send(s, subject, `${body}\n`)).ok ? keys : null;
  }
}

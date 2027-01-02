// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { randomUUID } from 'node:crypto';
import { request as requestPlain } from 'node:http';
import { request as requestTls } from 'node:https';
import { join } from 'node:path';
import { MESSAGES } from '../src/i18n/messages.ts';
import {
  CHANNEL_KINDS,
  type Channel,
  type ChannelErrorKind,
  type ChannelKind,
  type ChannelResult,
  type ServiceServer,
  type Unsent,
} from '../src/lib/serviceTypes.ts';
import { hasNews, nightReport, type Night } from './nightText.ts';
import { readPrivate, writePrivate } from './privateFile.ts';
import { ServiceError } from './servers.ts';

/**
 * The report after the nightly read by other ways than email: Gotify, ntfy, Apprise, Slack and
 * those that take the same, Discord, and any address that takes JSON. Off until an administrator
 * adds one. Addresses and tokens lie in `channels.json`, which only the service can read; the page
 * never gets them back, and neither the log nor an error names them.
 */

interface Stored {
  id: string;
  kind: ChannelKind;
  name: string;
  url: string;
  token: string;
  topic: string;
  when: 'new' | 'always';
  says: 'all' | 'counts';
  locale: 'en' | 'de';
}
interface Memory {
  seen: string[];
  last: Channel['last'];
}

const MAX = 10;
const ANSWER_MS = 20_000;
/** Their address is all it needs to write there, so it is as secret as a password. */
const SECRET_URL = new Set<ChannelKind>(['apprise', 'slack', 'discord', 'webhook']);

export interface Message {
  title: string;
  text: string;
  wrong: boolean;
  counts: { problems: number; due: number; ready: number } | null;
}

/** At most `max` bytes, without half a letter. */
function cut(s: string, max: number): string {
  if (Buffer.byteLength(s) <= max) return s;
  let out = Buffer.from(s).subarray(0, max - 4).toString('utf8').replace(/\uFFFD+$/, ''); // prettier-ignore
  out = out.replace(/\n[^\n]*$/, '');
  return `${out}\n…`;
}
const cutChars = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 2)}\n…`);
/** What these three mean in Slack; nothing else is to be escaped. */
const slackText = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); // prettier-ignore

/** Where it goes and what is sent, as the service in question documents it (looked up 2026-12-25). */
export function requestOf(
  { kind, url, token, topic }: Pick<Stored, 'kind' | 'url' | 'token' | 'topic'>,
  { title, text, wrong, counts }: Message,
): { url: string; headers: Record<string, string>; body: string } {
  const base = url.replace(/\/+$/, '');
  const bearer: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const json = (to: string, headers: Record<string, string>, body: object) => ({
    ...{ url: to, headers, body: JSON.stringify(body) },
  });
  switch (kind) {
    case 'gotify':
      return json(`${base}/message`, { 'X-Gotify-Key': token }, { title, message: text, priority: wrong ? 8 : 4 }); // prettier-ignore
    case 'ntfy':
      // Longer ones would arrive as a file.
      return json(base, bearer, { topic, title: cut(title, 1000), message: cut(text, 4000), priority: wrong ? 4 : 3 }); // prettier-ignore
    case 'apprise':
      return json(url, bearer, { title, body: text, type: wrong ? 'warning' : 'info', format: 'text' }); // prettier-ignore
    case 'slack':
      return json(url, {}, { text: cutChars(slackText(`${title}\n\n${text}`), 12_000) });
    case 'discord':
      // A name with an @ in it calls nobody.
      return json(url, {}, { content: cutChars(`${title}\n\n${text}`, 2000), allowed_mentions: { parse: [] } }); // prettier-ignore
    case 'webhook':
      return json(url, bearer, { source: 'strataprox', title, message: text, wrong, ...(counts && { counts }) }); // prettier-ignore
  }
}

class ChannelError extends Error {
  readonly kind: ChannelErrorKind;
  readonly detail: string;
  constructor(kind: ChannelErrorKind, detail = '') {
    super(kind);
    this.kind = kind;
    this.detail = detail;
  }
}

/** Posts it once. Goes nowhere else when it is sent on: the token would go along. */
function post(r: ReturnType<typeof requestOf>, ca?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = new URL(r.url);
    const body = Buffer.from(r.body, 'utf8');
    const headers = {
      ...{ 'Content-Type': 'application/json', 'Content-Length': body.length },
      ...{ 'User-Agent': 'StrataProx', ...r.headers },
    };
    const options = { method: 'POST', headers, timeout: ANSWER_MS };
    const req =
      url.protocol === 'https:'
        ? requestTls(url, { ...options, minVersion: 'TLSv1.2', ...(ca && { ca }) })
        : requestPlain(url, options);
    const late = setTimeout(() => req.destroy(new Error('timeout')), ANSWER_MS);
    req.on('response', (res) => {
      clearTimeout(late);
      // What it answers is for nobody: the address may be another one than somebody thinks.
      res.on('error', () => undefined);
      res.destroy();
      const code = res.statusCode ?? 0;
      if (code >= 200 && code < 300) return resolve();
      const kind = code === 401 || code === 403 ? 'denied' : code === 404 || code === 410 ? 'notFound' : 'refused'; // prettier-ignore
      reject(new ChannelError(kind, `HTTP ${code}`));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (e: Error & { code?: string }) => {
      clearTimeout(late);
      const tls = /^(ERR_TLS|ERR_SSL|CERT_|DEPTH_|SELF_SIGNED|UNABLE_TO|EPROTO)/.test(e.code ?? '');
      reject(new ChannelError(tls ? 'certificate' : 'connect', e.message === 'timeout' ? 'timeout' : (e.code ?? ''))); // prettier-ignore
    });
    req.end(body);
  });
}

const TOPIC = /^[A-Za-z0-9_-]{1,64}$/;

export class Channels {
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
    this.file = join(dataDir, 'channels.json');
    this.memoryFile = join(dataDir, 'channels-sent.json');
    this.log = log;
    this.now = now;
    this.ca = ca;
  }

  private get stored(): Stored[] {
    return (readPrivate(this.file, this.log, Array.isArray) as Stored[] | null) ?? [];
  }
  private get memory(): Record<string, Memory> {
    const isMap = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v);
    return (readPrivate(this.memoryFile, this.log, isMap) as Record<string, Memory> | null) ?? {};
  }
  private remember(id: string, patch: Partial<Memory>) {
    const all = this.memory;
    all[id] = { ...(all[id] ?? { seen: [], last: null }), ...patch };
    // Of one that was removed while it was on its way, nothing is kept.
    const there = new Set(this.stored.map((c) => c.id));
    writePrivate(this.memoryFile, JSON.stringify(Object.fromEntries(Object.entries(all).filter(([k]) => there.has(k))))); // prettier-ignore
  }
  private get(id: string): Stored {
    const one = this.stored.find((c) => c.id === id);
    if (!one) throw new ServiceError('notFound');
    return one;
  }
  nameOf = (id: string): string => this.stored.find((c) => c.id === id)?.name ?? '';

  list(): Channel[] {
    const memory = this.memory;
    return this.stored.map(({ url, token, ...c }) => ({
      ...c,
      where: SECRET_URL.has(c.kind) ? new URL(url).host : url,
      hasToken: token !== '',
      last: memory[c.id]?.last ?? null,
    }));
  }

  /** Those whose last message did not get through. */
  unsent(): Unsent[] {
    return this.list().flatMap(({ id, name, last }) =>
      last && !last.ok ? [{ id, name, at: last.at }] : [],
    );
  }

  save(given: Record<string, unknown>): string {
    const text = (k: string) => (typeof given[k] === 'string' ? given[k].trim() : '');
    const all = this.stored;
    const old = typeof given.id === 'string' ? this.get(given.id) : null;
    const kind = CHANNEL_KINDS.find((k) => k === given.kind);
    const name = text('name').replace(/\s+/g, ' ');
    // eslint-disable-next-line no-control-regex
    const odd = /[\u0000-\u001f\u007f]/;
    if (!kind || !name || name.length > 60 || odd.test(name)) throw new ServiceError('input');
    if (!old && all.length >= MAX) throw new ServiceError('input');
    // What was kept belongs to the kind it was given for.
    const same = old?.kind === kind ? old : null;
    const url = typeof given.url === 'string' ? given.url.trim() : same?.url;
    if (!url || url.length > 2000) throw new ServiceError('input');
    let at: URL;
    try {
      at = new URL(url);
    } catch {
      throw new ServiceError('input');
    }
    // A name and password in the address would stand in every error; there is a field for the token.
    if (!/^https?:$/.test(at.protocol) || at.username || at.password || at.hash)
      throw new ServiceError('input');
    let token = typeof given.token === 'string' ? given.token.trim() : null;
    if (token === null) {
      // The token of one server is never sent to another one.
      if (same?.token && new URL(same.url).origin !== at.origin) throw new ServiceError('mailPassword'); // prettier-ignore
      token = same?.token ?? '';
    }
    if (token.length > 1000 || /[^\x21-\x7e]/.test(token)) throw new ServiceError('input');
    if (kind === 'gotify' && !token) throw new ServiceError('mailPassword');
    const topic = kind === 'ntfy' ? text('topic') : '';
    if (kind === 'ntfy' && !TOPIC.test(topic)) throw new ServiceError('input');
    const one: Stored = {
      ...{ id: old?.id ?? randomUUID(), kind, name, url, topic },
      token: kind === 'slack' || kind === 'discord' ? '' : token,
      when: given.when === 'always' ? 'always' : 'new',
      says: given.says === 'all' ? 'all' : 'counts',
      locale: given.locale === 'de' ? 'de' : 'en',
    };
    writePrivate(this.file, JSON.stringify(old ? all.map((c) => (c.id === old.id ? one : c)) : [...all, one])); // prettier-ignore
    this.log(`Messages by ${kind}: ${old ? 'changed' : 'set up'}`);
    return one.id;
  }

  /** Of a backup: what is here with the same ID is replaced, the others are added. */
  takeBack(theirs: unknown) {
    if (!Array.isArray(theirs)) throw new ServiceError('input');
    const here = new Set(this.stored.map((c) => c.id));
    for (const c of theirs as Stored[]) this.save({ ...c, id: here.has(c.id) ? c.id : undefined });
  }

  remove(id: string) {
    const { kind } = this.get(id);
    writePrivate(this.file, JSON.stringify(this.stored.filter((c) => c.id !== id)));
    const left = this.memory;
    delete left[id];
    writePrivate(this.memoryFile, JSON.stringify(left));
    this.log(`Messages by ${kind}: removed`);
  }

  test(id: string): Promise<ChannelResult> {
    const c = this.get(id);
    const t = MESSAGES[c.locale].service.channels.text;
    return this.send(c, { title: t.testTitle, text: t.test, wrong: false, counts: null });
  }

  private async send(c: Stored, message: Message): Promise<ChannelResult> {
    let result: ChannelResult = { ok: true };
    try {
      await post(requestOf(c, message), this.ca);
      this.log(`Message sent by ${c.kind}`);
    } catch (e) {
      const { kind, detail } = e instanceof ChannelError ? e : new ChannelError('connect');
      result = { ok: false, kind, detail };
      this.log(`Message by ${c.kind} not sent: ${kind} ${detail}`.trim());
    }
    this.remember(c.id, { last: { at: new Date(this.now()).toISOString(), ...result } });
    return result;
  }

  /** Something about StrataProx itself that cannot wait for the night, to each of them. */
  async tell(text: (locale: 'en' | 'de') => { title: string; text: string }) {
    for (const c of this.stored)
      await this.send(c, { ...text(c.locale), wrong: true, counts: null });
  }

  /** After the nightly read; each one hears what is new for it. One that fails hears it tomorrow. */
  async night(
    servers: ServiceServer[],
    projectsIn: (locale: 'en' | 'de') => Night[],
    whose: (project: string) => string = () => '',
  ) {
    const all = this.stored;
    const reports = new Map<string, ReturnType<typeof nightReport>>();
    for (const c of all) {
      let report = reports.get(c.locale);
      if (!report) {
        const projects = projectsIn(c.locale);
        const several = new Set(projects.map((p) => whose(p.id))).size > 1;
        report = nightReport(c.locale, servers, projects, (p) => (several ? whose(p.id) : ''));
        reports.set(c.locale, report);
      }
      const { keys, subject, body, wrong, counts } = report;
      if (hasNews(report, c.when, new Set(this.memory[c.id]?.seen))) {
        const text = c.says === 'all' ? body : MESSAGES[c.locale].service.mail.text.end;
        const r = await this.send(c, { title: subject, text, wrong, counts });
        if (!r.ok) continue;
      }
      this.remember(c.id, { seen: keys });
    }
  }
}

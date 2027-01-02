// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { randomBytes } from 'node:crypto';
import { connect as connectPlain, isIP, type Socket } from 'node:net';
import { hostname } from 'node:os';
import { connect as connectTls } from 'node:tls';
import type { MailErrorKind, MailSettings } from '../src/lib/serviceTypes.ts';

/**
 * Sends one mail over SMTP (RFC 5321) with what Node has. Encrypted from the start or with
 * STARTTLS, the certificate is always checked; without encryption no password is ever sent.
 */

export class MailError extends Error {
  readonly kind: MailErrorKind;
  /** What the server or the connection said. */
  readonly detail: string;
  constructor(kind: MailErrorKind, detail = '') {
    super(kind);
    this.kind = kind;
    this.detail = detail
      .replace(/[^\x20-\x7e]+/g, ' ')
      .trim()
      .slice(0, 300);
  }
}

const ANSWER_MS = 30_000;
const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
const lines76 = (s: string) => (s.match(/.{1,76}/g) ?? []).join('\r\n');

/** A header value of any characters, in words of at most 75 bytes (RFC 2047). */
export function headerText(s: string): string {
  if (/^[\x20-\x7e]*$/.test(s) && s.length < 60) return s;
  const words: string[] = [];
  let part = '';
  for (const ch of s.replace(/[\r\n]+/g, ' ')) {
    if (Buffer.byteLength(part + ch) > 42) {
      words.push(part);
      part = '';
    }
    part += ch;
  }
  return [...words, part].map((w) => `=?UTF-8?B?${b64(w)}?=`).join('\r\n ');
}

export function message(
  { from, to }: Pick<MailSettings, 'from' | 'to'>,
  subject: string,
  text: string,
  now: Date,
): string {
  return [
    `From: StrataProx <${from}>`,
    `To: ${to.join(',\r\n ')}`,
    `Subject: ${headerText(subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomBytes(16).toString('hex')}@${from.split('@')[1]}>`,
    'Auto-Submitted: auto-generated',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
    '',
    // Base64 has no line that starts with a dot, which SMTP would take as the end.
    lines76(b64(text.replace(/\r?\n/g, '\r\n'))),
    '',
  ].join('\r\n');
}

interface Answer {
  code: number;
  lines: string[];
}

/** The answers of the server, one at a time. */
class Talk {
  private readonly socket: Socket;
  private text = '';
  private failed: MailError | null = null;
  private wake: (() => void) | null = null;

  constructor(socket: Socket) {
    this.socket = socket;
    socket.setTimeout(ANSWER_MS);
    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('timeout', this.onTimeout);
    socket.on('close', this.onClose);
  }
  private onData = (c: Buffer) => {
    this.text += c.toString('utf8');
    if (this.text.length > 100_000) this.fail(new MailError('answer'));
    this.wake?.();
  };
  private onError = (e: Error) => this.fail(asError(e));
  private onTimeout = () => this.fail(new MailError('connect', 'timeout'));
  private onClose = () => this.fail(new MailError('connect', 'connection closed'));
  private fail(e: MailError) {
    this.failed ??= e;
    this.wake?.();
  }

  /** Hands the connection on for TLS. Anything already sent in the clear is not to be trusted. */
  release(): Socket {
    if (this.text !== '') throw new MailError('answer');
    this.socket.off('data', this.onData);
    this.socket.off('timeout', this.onTimeout);
    this.socket.off('close', this.onClose);
    this.socket.setTimeout(0);
    return this.socket;
  }

  async answer(): Promise<Answer> {
    for (;;) {
      // Lines such as `250-SIZE 100`; the last one has a space after the code.
      const m = /^(?:\d{3}-[^\n]*\n)*(\d{3})(?: [^\n]*)?\r?\n/.exec(this.text);
      if (m) {
        this.text = this.text.slice(m[0].length);
        const all = m[0].trimEnd().split(/\r?\n/);
        return { code: Number(m[1]), lines: all.map((l) => l.slice(4)) };
      }
      if (/^(?!\d{3}[ -])[^\n]{3,}\n/.test(this.text)) throw new MailError('answer');
      if (this.failed) throw this.failed;
      await new Promise<void>((r) => (this.wake = r));
    }
  }

  async say(line: string, ok: number[], kind: MailErrorKind): Promise<Answer> {
    this.socket.write(`${line}\r\n`);
    const a = await this.answer();
    if (!ok.includes(a.code)) throw new MailError(kind, `${a.code} ${a.lines.join(' ')}`);
    return a;
  }
}

function asError(e: Error & { code?: string }): MailError {
  const tls = /^(ERR_TLS|ERR_SSL|CERT_|DEPTH_|SELF_SIGNED|UNABLE_TO|EPROTO)/.test(e.code ?? '');
  return new MailError(tls ? 'certificate' : 'connect', e.message);
}

const opened = (socket: Socket, event: 'connect' | 'secureConnect') =>
  new Promise<Socket>((resolve, reject) => {
    const late = setTimeout(() => socket.destroy(new Error('timeout')), ANSWER_MS);
    const failed = (e: Error) => {
      clearTimeout(late);
      reject(asError(e));
    };
    socket.once('error', failed);
    socket.once(event, () => {
      clearTimeout(late);
      socket.off('error', failed);
      resolve(socket);
    });
  });

/**
 * Returns whom the server refused: one wrong address does not keep the mail from the others.
 * `ca` only in the tests: the certificate of their server.
 */
export async function sendMail(
  s: MailSettings & { password: string },
  subject: string,
  text: string,
  { now = new Date(), ca }: { now?: Date; ca?: string } = {},
): Promise<string[]> {
  const secure = (socket?: Socket) =>
    connectTls({
      ...{ host: s.host, port: s.port, minVersion: 'TLSv1.2' },
      ...(socket ? { socket } : {}),
      ...(isIP(s.host) ? {} : { servername: s.host }),
      ...(ca ? { ca } : {}),
    });
  const own = hostname().replace(/[^A-Za-z0-9.-]/g, '') || 'strataprox';
  let socket =
    s.security === 'tls'
      ? await opened(secure(), 'secureConnect')
      : await opened(connectPlain({ host: s.host, port: s.port }), 'connect');
  try {
    let talk = new Talk(socket);
    const hello = await talk.answer();
    if (hello.code !== 220) throw new MailError('answer', `${hello.code} ${hello.lines.join(' ')}`);
    let can = await talk.say(`EHLO ${own}`, [250], 'answer');
    if (s.security === 'starttls') {
      if (!can.lines.some((l) => /^STARTTLS\b/i.test(l))) throw new MailError('noTls');
      await talk.say('STARTTLS', [220], 'noTls');
      socket = await opened(secure(talk.release()), 'secureConnect');
      talk = new Talk(socket);
      can = await talk.say(`EHLO ${own}`, [250], 'answer');
    }
    if (s.user) {
      if (s.security === 'none') throw new MailError('noTls');
      const ways = can.lines.find((l) => /^AUTH\b/i.test(l))?.toUpperCase() ?? '';
      if (/\bLOGIN\b/.test(ways) && !/\bPLAIN\b/.test(ways)) {
        await talk.say('AUTH LOGIN', [334], 'login');
        await talk.say(b64(s.user), [334], 'login');
        await talk.say(b64(s.password), [235], 'login');
      } else await talk.say(`AUTH PLAIN ${b64(`\0${s.user}\0${s.password}`)}`, [235], 'login');
    }
    await talk.say(`MAIL FROM:<${s.from}>`, [250], 'refused');
    const refused: { to: string; why: unknown }[] = [];
    for (const to of s.to)
      try {
        await talk.say(`RCPT TO:<${to}>`, [250, 251], 'refused');
      } catch (why) {
        if (!(why instanceof MailError) || why.kind !== 'refused') throw why;
        refused.push({ to, why });
      }
    if (refused.length === s.to.length) throw refused[0]!.why;
    await talk.say('DATA', [354], 'refused');
    await talk.say(`${message(s, subject, text, now)}\r\n.`, [250], 'refused');
    socket.write('QUIT\r\n');
    return refused.map((r) => r.to);
  } finally {
    // The mail is with the server, or it is not: nothing later matters.
    socket.on('error', () => undefined);
    socket.end();
    socket.setTimeout(2000, () => socket.destroy());
  }
}

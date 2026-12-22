import { execFileSync } from 'node:child_process';
import { createPrivateKey, X509Certificate, type KeyObject } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { isIP } from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { createSecureContext } from 'node:tls';
import type { CertificateProblem, CertificateState } from '../src/lib/serviceTypes.ts';
import { writePrivate } from './privateFile.ts';

/**
 * HTTPS from the start: the certificate in `tls.crt` and `tls.key` of the data folder, or one
 * the service makes itself. Its own one is kept until shortly before it ends, as a new one
 * means a new warning in the browser.
 */

const DAYS = 730;
const RENEW_MS = 30 * 24 * 3600_000;

export interface Certificate {
  cert: string;
  key: string;
  fingerprint: string;
  own: boolean;
  until: Date;
}

/** Names and addresses the service answers on, for its own certificate. */
export function certificateNames(extra: string[]): string[] {
  const addresses = Object.values(networkInterfaces())
    .flatMap((i) => i ?? [])
    .filter((a) => !a.internal && !a.address.startsWith('fe80'))
    .map((a) => a.address);
  return [...new Set(['localhost', '127.0.0.1', hostname(), ...addresses, ...extra])].filter((n) =>
    /^[A-Za-z0-9.:-]+$/.test(n),
  );
}

export function certificate(dataDir: string, extra: string[] = []): Certificate {
  const read = (name: string, own: boolean): Certificate => {
    const cert = readFileSync(join(dataDir, `${name}.crt`), 'utf8');
    const x = new X509Certificate(cert);
    return {
      cert,
      key: readFileSync(join(dataDir, `${name}.key`), 'utf8'),
      fingerprint: x.fingerprint256,
      own,
      until: new Date(x.validTo),
    };
  };
  mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  if (existsSync(join(dataDir, 'tls.crt'))) return read('tls', false);
  const path = (end: string) => join(dataDir, `self-signed.${end}`);
  if (existsSync(path('crt')) && existsSync(path('key'))) {
    const made = read('self-signed', true);
    if (made.until.getTime() - Date.now() > RENEW_MS) return made;
  }
  const names = certificateNames(extra).map((n) => `${isIP(n) ? 'IP' : 'DNS'}:${n}`);
  const umask = process.umask(0o077);
  try {
    execFileSync(
      'openssl',
      [
        ...['req', '-x509', '-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1'],
        ...['-nodes', '-sha256', '-days', String(DAYS), '-subj', '/CN=StrataProx'],
        ...['-addext', `subjectAltName=${names.join(',')}`],
        ...['-addext', 'extendedKeyUsage=serverAuth'],
        ...['-keyout', path('key.new'), '-out', path('crt.new')],
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
  } finally {
    process.umask(umask);
  }
  renameSync(path('key.new'), path('key'));
  renameSync(path('crt.new'), path('crt'));
  return read('self-signed', true);
}

/** Why `cert` (its chain may follow) and `key`, as PEM, cannot be used; null = they can. */
export function certificateProblem(
  cert: string,
  key: string,
  now: number = Date.now(),
): CertificateProblem | null {
  let x: X509Certificate;
  let k: KeyObject;
  try {
    x = new X509Certificate(cert);
  } catch {
    return 'certificate';
  }
  if (/ENCRYPTED/.test(key)) return 'encrypted';
  try {
    k = createPrivateKey(key);
  } catch {
    return 'key';
  }
  if (!x.checkPrivateKey(k)) return 'mismatch';
  if (new Date(x.validTo).getTime() <= now || new Date(x.validFrom).getTime() > now) return 'ended';
  try {
    // As the server will do it: refuses keys that are too weak, and a broken chain.
    createSecureContext({ cert, key });
    return null;
  } catch {
    return 'certificate';
  }
}

/** The certificate in use, and the change to another one while the service runs. */
export class Certificates {
  private readonly dataDir: string;
  private readonly names: string[];
  private readonly log: (line: string) => void;
  current: Certificate;
  /** Takes over a new one. */
  onChange: (next: Certificate) => void = () => {};

  constructor(dataDir: string, names: string[], log: (line: string) => void) {
    this.dataDir = dataDir;
    this.names = names;
    this.log = log;
    this.current = certificate(dataDir, names);
  }

  /** Looks for another one: renewed, put there by hand or by the page. */
  look() {
    const next = certificate(this.dataDir, this.names);
    if (next.fingerprint === this.current.fingerprint) return;
    this.onChange(next);
    this.current = next;
    this.log(`New certificate, SHA-256 ${next.fingerprint}`);
  }

  state(host: string): CertificateState {
    const { cert, fingerprint, own, until } = this.current;
    const x = new X509Certificate(cert);
    const address = host.replace(/^\[|\]$/g, '');
    return {
      ...{ selfMade: own, fingerprint, until: until.toISOString() },
      issuer: /^(?:O|CN)=(.+)$/m.exec(x.issuer)?.[1] ?? '',
      names: (x.subjectAltName ?? '')
        .split(', ')
        .map((n) => n.replace(/^(DNS|IP Address):/, ''))
        .filter(Boolean),
      covers: !!(isIP(address) ? x.checkIP(address) : x.checkHost(address)),
    };
  }

  /** Has been looked at with `certificateProblem` before. */
  use(cert: string, key: string) {
    writePrivate(join(this.dataDir, 'tls.key'), `${key.trim()}\n`);
    writePrivate(join(this.dataDir, 'tls.crt'), `${cert.trim()}\n`);
    this.look();
  }

  /** Back to the one StrataProx makes itself. */
  forget() {
    for (const end of ['crt', 'key']) rmSync(join(this.dataDir, `tls.${end}`), { force: true });
    this.look();
  }
}

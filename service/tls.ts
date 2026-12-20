import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync } from 'node:fs';
import { isIP } from 'node:net';
import { hostname, networkInterfaces } from 'node:os';
import { join } from 'node:path';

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

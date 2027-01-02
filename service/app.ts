// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SERVICE_MARK, USER_MARK, VIEW_MARK } from '../src/lib/appInfo.ts';
import { FIRST_USER, type ServiceMode, type User } from '../src/lib/serviceTypes.ts';

/** The built page, read once at the start: a request can only name one of these files. */

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

const BUILD = /<script type="module"[^>]* src="([^"]+)"/;

export interface AppFile {
  type: string;
  body: Buffer;
  gzip: Buffer | null;
  /** Named by its content, so a browser can keep it. */
  hashed: boolean;
}
export interface BuiltApp {
  files: Map<string, AppFile>;
  csp: string;
  /** The page's main script, whose name changes with every build. */
  build: string;
}

/**
 * The page for whoever is signed in: it says who, and how they want to see it. For someone who is
 * no administrator it offers no setup of servers. That only spares them buttons that do nothing; what counts is roles.ts.
 */
export function indexFor(app: BuiltApp, user: User): Buffer {
  const index = app.files.get('/')!.body;
  const first = user.role === 'admin' && user.name === FIRST_USER;
  if (first && !user.expert) return index;
  const safe = (text: string) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const mark = new RegExp(`<meta name="${SERVICE_MARK}" content="(\\w+)" />`);
  return Buffer.from(
    index
      .toString('utf8')
      .replace(
        mark,
        (_, mode: string) =>
          `<meta name="${SERVICE_MARK}" content="${user.role === 'admin' ? mode : 'read'}" />` +
          (first ? '' : `<meta name="${USER_MARK}" content="${user.role} ${safe(user.name)}" />`) +
          (user.expert ? `<meta name="${VIEW_MARK}" content="expert" />` : ''),
      ),
  );
}

export function readApp(dir: string, mode: ServiceMode = 'read'): BuiltApp {
  const files = new Map<string, AppFile>();
  let csp = '';
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const name = relative(dir, join(e.parentPath, e.name)).split('\\').join('/');
    // The offline copy would show the app without a login.
    if (name === 'sw.js') continue;
    const type = TYPES[extname(name)];
    if (!type) continue;
    let body: Buffer = readFileSync(join(dir, name));
    if (name === 'index.html') {
      const html = body
        .toString('utf8')
        .replace('<head>', `<head>\n    <meta name="${SERVICE_MARK}" content="${mode}" />`);
      const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
        (m) => `'sha256-${createHash('sha256').update(m[1]!).digest('base64')}'`,
      );
      csp = [
        "default-src 'none'",
        `script-src 'self' ${scripts.join(' ')}`.trim(),
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data: blob:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "manifest-src 'self'",
        "form-action 'self'",
        "base-uri 'none'",
        "frame-ancestors 'none'",
      ].join('; ');
      body = Buffer.from(html);
    }
    const packed = /text|json|svg/.test(type) && body.length > 1024;
    files.set(`/${name}`, {
      type,
      body,
      gzip: packed ? gzipSync(body) : null,
      hashed: name.startsWith('assets/'),
    });
  }
  const index = files.get('/index.html');
  if (!index) throw new Error(`No index.html in ${dir}: build the app first (npm run build)`);
  files.set('/', index);
  return { files, csp, build: BUILD.exec(index.body.toString('utf8'))?.[1] ?? '' };
}

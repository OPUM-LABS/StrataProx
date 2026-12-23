import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { SERVICE_MARK } from '../src/lib/appInfo.ts';
import type { ServiceMode } from '../src/lib/serviceTypes.ts';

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

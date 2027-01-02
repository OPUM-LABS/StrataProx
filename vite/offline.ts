// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';
import { serviceWorkerSource } from '../src/lib/serviceWorker.ts';

/** Every file under `dir`, as paths relative to it with forward slashes. */
function filesIn(dir: string): string[] {
  try {
    return readdirSync(dir, { recursive: true, withFileTypes: true })
      .filter((e) => e.isFile())
      .map((e) => relative(dir, join(e.parentPath, e.name)).split('\\').join('/'));
  } catch {
    return [];
  }
}

/**
 * Writes `sw.js` into the build: the service worker of src/lib/serviceWorker.ts with the list
 * of every built and public file, and a version hashed from their contents. Build only; the
 * dev server never registers it (see src/main.tsx).
 */
export function offline(): Plugin {
  let publicDir = '';
  return {
    name: 'strataprox-offline',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    // Last, so index.html (written by Vite's own HTML plugin) is in the bundle too.
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        // The worker's own code counts too: a change to it alone is a new version.
        const hash = createHash('sha256').update(serviceWorkerSource('', []));
        const files = new Set<string>();
        for (const [name, out] of Object.entries(bundle)) {
          files.add(name);
          hash.update(name).update(out.type === 'chunk' ? out.code : out.source);
        }
        for (const name of filesIn(publicDir)) {
          files.add(name);
          hash.update(name).update(readFileSync(join(publicDir, name)));
        }
        const list = [...files].sort().map((f) => `./${f}`);
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: serviceWorkerSource(hash.digest('hex').slice(0, 12), list),
        });
      },
    },
  };
}

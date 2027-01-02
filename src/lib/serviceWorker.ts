// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/**
 * The service worker that lets the app open without a network (PLAN.md v1.6 item 7).
 * Generated at build time (vite/offline.ts) with the exact list of built files, so every
 * deploy changes sw.js and the browser installs the new version on the next visit.
 *
 * - install: cache every file of this build under its own cache, then take over at once;
 * - activate: delete the caches of older builds;
 * - pages: network first, so a new deploy shows when online; offline, the cached index.html;
 * - files of this build (hashed names): from the cache, else the network. `Vary` is ignored:
 *   a module script asks with an Origin header, the cache was filled without one.
 * Only GET requests to the app's own origin are touched: nothing else is cached or sent.
 */
export const CACHE_PREFIX = 'strataprox-';

export function serviceWorkerSource(version: string, files: readonly string[]): string {
  return `// StrataProx offline support, generated at build time. Version ${version}.
const CACHE = ${JSON.stringify(CACHE_PREFIX + version)};
const FILES = ${JSON.stringify(files)};
const INDEX = new URL('index.html', self.location).href;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k.startsWith(${JSON.stringify(CACHE_PREFIX)}) && k !== CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches
          .open(CACHE)
          .then((cache) => cache.match(INDEX, { ignoreVary: true }))
          .then((r) => r || Response.error()),
      ),
    );
    return;
  }
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(request, { ignoreSearch: true, ignoreVary: true }))
      .then((cached) => cached || fetch(request)),
  );
});
`;
}

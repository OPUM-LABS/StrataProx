// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { serviceWorkerSource } from '../src/lib/serviceWorker.ts';

/**
 * Runs the generated service worker against a fake browser: a cache storage, a network
 * that can be switched off, and the events the browser sends.
 */
const ORIGIN = 'https://example.github.io';
const BASE = `${ORIGIN}/StrataProx/`;

class FakeRequest {
  url: string;
  method: string;
  mode: string;
  constructor(url: string, init: { method?: string; mode?: string } = {}) {
    this.url = new URL(url, BASE).href;
    this.method = init.method ?? 'GET';
    this.mode = init.mode ?? 'cors';
  }
}
type Req = FakeRequest;
const key = (r: Req | string) => (typeof r === 'string' ? new URL(r, BASE).href : r.url);

class FakeCache {
  entries = new Map<string, string>();
  net: Network;
  constructor(net: Network) {
    this.net = net;
  }
  async addAll(reqs: Req[]) {
    for (const r of reqs) this.entries.set(key(r), await (await this.net.fetch(r)).text());
  }
  async match(r: Req | string, opts?: { ignoreSearch?: boolean }) {
    let k = key(r);
    if (opts?.ignoreSearch) k = k.split('?')[0]!;
    const body = this.entries.get(k);
    return body === undefined ? undefined : new Response(body);
  }
}

class Network {
  online = true;
  files = new Map<string, string>();
  async fetch(r: Req | string): Promise<Response> {
    if (!this.online) throw new TypeError('Failed to fetch');
    const body = this.files.get(key(r).split('?')[0]!);
    return body === undefined ? new Response('', { status: 404 }) : new Response(body);
  }
}

function browser() {
  const net = new Network();
  const stores = new Map<string, FakeCache>();
  const caches = {
    open: async (name: string) => {
      if (!stores.has(name)) stores.set(name, new FakeCache(net));
      return stores.get(name)!;
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
  };
  /** Installs and activates a worker built from `files`, like a visit after a deploy. */
  async function deploy(version: string, files: Record<string, string>) {
    for (const [f, body] of Object.entries(files)) net.files.set(new URL(f, BASE).href, body);
    const handlers: Record<string, (e: unknown) => void> = {};
    const self = {
      location: new URL('sw.js', BASE),
      addEventListener: (type: string, fn: (e: unknown) => void) => (handlers[type] = fn),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    };
    new Function(
      'self',
      'caches',
      'fetch',
      'Request',
      serviceWorkerSource(version, Object.keys(files)),
    )(self, caches, (r: Req) => net.fetch(r), FakeRequest);
    for (const type of ['install', 'activate']) {
      let wait: Promise<unknown> = Promise.resolve();
      handlers[type]!({ waitUntil: (p: Promise<unknown>) => (wait = p) });
      await wait;
    }
    /** What the page gets for a request: the worker's answer, or null if it lets it through. */
    return async (url: string, init?: { method?: string; mode?: string }) => {
      let answer: Promise<Response> | null = null;
      handlers.fetch!({
        request: new FakeRequest(url, init),
        respondWith: (p: Promise<Response>) => (answer = p),
      });
      if (answer === null) return null;
      const r: Response = await answer;
      return r.type === 'error' ? 'network error' : await r.text();
    };
  }
  return { net, stores, deploy };
}

const V1 = { './index.html': 'index v1', './assets/app-1.js': 'app v1', './favicon.svg': 'icon' };
const V2 = { './index.html': 'index v2', './assets/app-2.js': 'app v2', './favicon.svg': 'icon' };

describe('service worker', () => {
  it('opens the last version when the network is off', async () => {
    const b = browser();
    const page = await b.deploy('v1', V1);
    b.net.online = false;
    expect(await page(BASE, { mode: 'navigate' })).toBe('index v1');
    expect(await page(`${BASE}#/output/overview`, { mode: 'navigate' })).toBe('index v1');
    expect(await page(`${BASE}assets/app-1.js`)).toBe('app v1');
    expect(await page(`${BASE}favicon.svg?x=1`)).toBe('icon');
  });

  it('shows a new deploy on the next visit, and drops the old files', async () => {
    const b = browser();
    await b.deploy('v1', V1);
    b.stores.set('another-app', new FakeCache(b.net));
    // Online, pages come from the network: the new deploy shows at once.
    b.net.files.set(`${BASE}index.html`, 'index v2');
    const v2 = await b.deploy('v2', V2);
    expect(await v2(`${BASE}index.html`, { mode: 'navigate' })).toBe('index v2');
    expect([...b.stores.keys()].sort()).toEqual(['another-app', 'strataprox-v2']);
    b.net.online = false;
    expect(await v2(BASE, { mode: 'navigate' })).toBe('index v2');
    expect(await v2(`${BASE}assets/app-2.js`)).toBe('app v2');
  });

  it('leaves other sites and anything but GET alone', async () => {
    const page = await browser().deploy('v1', V1);
    expect(await page('https://example.org/x.js')).toBeNull();
    expect(await page(`${BASE}index.html`, { method: 'POST' })).toBeNull();
  });

  it('fails like the network when a page is not cached and the network is off', async () => {
    const b = browser();
    const page = await b.deploy('v1', { './assets/app-1.js': 'app v1' });
    b.net.online = false;
    expect(await page(BASE, { mode: 'navigate' })).toBe('network error');
  });
});

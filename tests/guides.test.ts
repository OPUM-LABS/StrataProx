// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { MESSAGES } from '../src/i18n/messages.ts';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_SITE, DOCKER_GUIDE, ROUTED_GUIDE } from '../src/lib/appInfo.ts';

/** The guides of the self-hosted edition: many small pages, so their links have to hold. */
const GUIDES = [
  'README.md',
  'DEVELOPMENT.md',
  ...['README.md', 'DOCKER.md', 'DEBIAN.md'].map((f) => `service/${f}`),
  ...readdirSync('service/docs').map((f) => `service/docs/${f}`),
];
const text = (path: string) => readFileSync(path, 'utf8');

/** The headings as GitHub names them in a link. */
const anchors = (path: string) =>
  [
    ...text(path)
      .replace(/```[\s\S]*?```/g, '')
      .matchAll(/^#+ (.+)$/gm),
  ].map((m) =>
    m[1]!
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, '')
      .replaceAll(' ', '-'),
  );

describe('the guides', () => {
  it('link only to pages and headings that are there', () => {
    const broken = GUIDES.flatMap((from) =>
      [
        ...text(from).matchAll(/\]\(([^)\s]+)\)/g),
        ...text(from).matchAll(/ src="([^"]+)"/g),
      ].flatMap(([, link]) => {
        if (/^https?:/.test(link!)) return [];
        const [file, anchor] = link!.split('#');
        const to = file ? normalize(join(dirname(from), file)) : from;
        const ok = existsSync(to) && (!anchor || anchors(to).includes(anchor));
        return ok ? [] : [`${from}: ${link}`];
      }),
    );
    expect(broken).toEqual([]);
  });

  it('can all be reached from the start page', () => {
    const seen = new Set<string>();
    const visit = (path: string) => {
      if (seen.has(path) || !existsSync(path)) return;
      seen.add(path);
      for (const [, link] of text(path).matchAll(/\]\(([^)#\s]+\.md)/g))
        if (!/^https?:/.test(link!)) visit(normalize(join(dirname(path), link!)));
    };
    visit('service/README.md');
    expect(GUIDES.filter((g) => g.startsWith('service/') && !seen.has(g))).toEqual([]);
  });

  it('load the package from where the workflow puts it', () => {
    const name = 'strataprox-service.tar.gz';
    expect(text('service/DEBIAN.md')).toContain(`${APP_SITE.origin}${APP_SITE.pathname}${name}`);
    const steps = text('.github/workflows/deploy.yml');
    const at = ['npm run package:service', 'try-package.sh', `cp ${name} dist/`, 'upload-pages'];
    const places = at.map((s) => steps.indexOf(s));
    expect(places.every((p, i) => p > (places[i - 1] ?? 0))).toBe(true);
  });

  it('have the heading the app links to, and the one older versions link to', () => {
    const [url, anchor] = DOCKER_GUIDE.split('#');
    expect(anchors(url!.split('/blob/main/')[1]!)).toContain(anchor);
    const [routed, ports] = ROUTED_GUIDE.split('#');
    expect(anchors(routed!.split('/blob/main/')[1]!)).toContain(ports);
    expect(anchors('service/DOCKER.md')).toContain('dhcp-for-the-installer');
  });
});

/** A button that got another name would send people looking for one that is not there. */
describe('what the guides call by its name', () => {
  const texts: string[] = [];
  const collect = (v: unknown) => {
    if (typeof v === 'string') texts.push(v);
    else if (typeof v === 'function') texts.push(String(v));
    else if (v && typeof v === 'object') Object.values(v).forEach(collect);
  };
  collect(MESSAGES.en);
  const plain = (s: string) => s.replace(/[“”"’'`]/g, '').replace(/\s+/g, ' ').replace(/[.,:…?]+$/, '').trim().toLowerCase(); // prettier-ignore
  const app = texts.map(plain).join('\n');
  /** Names of others: Proxmox VE, GitHub, VMware, Excel; and what is no name at all. */
  const OTHERS = new Set(['prod', 'github actions', 'no', 'by hand', 'debian 12', 'linux', 'nic0', 'rename', 'read-only', 'vinfo', 'permission denied', 'port is already allocated', 'firewall']); // prettier-ignore
  const pages = ['README.md', 'lab/README.md', 'service/README.md', 'service/DOCKER.md', 'service/DEBIAN.md', ...readdirSync('service/docs').map((f) => `service/docs/${f}`)]; // prettier-ignore

  it.each(pages)('is in the app: %s', (file) => {
    const text = readFileSync(file, 'utf8')
      .replace(/```[\s\S]*?```/g, '')
      .replace(/\n\s*/g, ' ');
    const named = [...text.matchAll(/“([^”]{2,70})”/g)].map((m) => m[1]!);
    expect(named.filter((n) => !app.includes(plain(n)) && !OTHERS.has(plain(n)))).toEqual([]);
  });
});

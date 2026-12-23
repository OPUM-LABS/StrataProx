/// <reference types="node" />
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APP_SITE, DOCKER_GUIDE } from '../src/lib/appInfo.ts';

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
    expect(anchors('service/DOCKER.md')).toContain('dhcp-for-the-installer');
  });
});

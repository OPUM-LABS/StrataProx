// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AppFooter } from '../src/components/layout/AppFooter.tsx';
import { LICENCE_URL, SOURCE_URL } from '../src/lib/appInfo.ts';

/** One licence, named the same everywhere, and the notices the AGPL asks for. */

const text = (file: string) => readFileSync(file, 'utf8');

describe('the licence', () => {
  it('is the AGPL wherever it is named', () => {
    expect(JSON.parse(text('package.json')).license).toBe('AGPL-3.0-only');
    expect(JSON.parse(text('package-lock.json')).packages[''].license).toBe('AGPL-3.0-only');
    expect(text('.github/workflows/deploy.yml')).toContain('licenses=AGPL-3.0-only');
    expect(text('NOTICE.md')).toContain('AGPL-3.0-only');
    for (const f of ['README.md', 'service/docs/own-logo.md']) {
      expect(text(f), f).toMatch(/AGPL/);
      expect(text(f), f).not.toMatch(/under the (terms of the )?(\[GPL\]|GNU\s+General Public)/);
    }
  });

  it('comes with its full text', () => {
    expect(text('LICENSE')).toMatch(
      /^\s*GNU AFFERO GENERAL PUBLIC LICENSE\n\s*Version 3, 19 November 2007/,
    );
  });

  it('goes along with every way to install it', () => {
    for (const f of ['Dockerfile', 'service/package.sh', 'service/install.sh'])
      expect(text(f), f).toMatch(/LICENSE.*NOTICE\.md/);
    // Docker sees only what is named there.
    expect(text('.dockerignore')).toContain('!NOTICE.md');
  });

  it('is named in every source file, as its section 7 asks for the added terms', () => {
    const bare = ['src', 'service', 'tests', 'vite'].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter((f) => /\.(tsx?|m?js|css|sh|py)$/.test(f))
        .map((f) => `${dir}/${f}`)
        .filter((f) => {
          const head = text(f).slice(0, 400);
          return !head.includes('SPDX-License-Identifier: AGPL-3.0-only') || !head.includes('NOTICE.md'); // prettier-ignore
        }),
    );
    // Copy the first three lines of a file beside it.
    expect(bare).toEqual([]);
  });

  it('has notices whose links lead somewhere', () => {
    for (const f of ['NOTICE.md', 'TRADEMARK.md', 'README.md'])
      for (const [, to] of text(f).matchAll(/\]\(([^)#:]+)(?:#[^)]*)?\)/g))
        expect(existsSync(to!), `${f}: ${to}`).toBe(true);
  });

  it('is said at the foot of every page: whose it is, its source, the licence, no warranty', () => {
    const foot = renderToStaticMarkup(createElement(AppFooter));
    expect(foot).toContain('© 2026 Michel Perrin');
    expect(foot).toContain(`href="${SOURCE_URL}"`);
    expect(foot).toContain(`href="${LICENCE_URL}"`);
    expect(foot).toContain('AGPL-3.0');
    expect(foot).toContain('no warranty');
  });
});

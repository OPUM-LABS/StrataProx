// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { makesProject } from '../src/lib/making.ts';
import { parseHash } from '../src/lib/routes.ts';

const none = { projectId: null };
const at = (hash: string, imported: { projectId: string | null } = none) =>
  makesProject(parseHash(hash), imported, 'open-one');

describe('a page that makes a new project', () => {
  it.each(['#/start', '#/start/new', '#/import', '#/open/abc'])('%s is one', (hash) => {
    expect(at(hash)).toBe(true);
  });

  it.each(['#/projects', '#/operation', '#/design/servers', '#/guests', '#/rebuild'])(
    '%s belongs to what is there',
    (hash) => expect(at(hash)).toBe(false),
  );

  it('is the import page only until its project is there and open', () => {
    expect(at('#/import', { projectId: 'open-one' })).toBe(false);
    expect(at('#/import', { projectId: 'another' })).toBe(true);
  });
});

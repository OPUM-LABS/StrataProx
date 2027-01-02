// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { gzipSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mayAsk } from '../service/roles.ts';
import { ServiceSettings } from '../service/settings.ts';
import { Updates, VERSIONS_URL } from '../service/updates.ts';
import { noticesOf } from '../src/lib/notices.ts';
import type { ServiceServer } from '../src/lib/serviceTypes.ts';
import { publishedIn, standingOf } from '../src/lib/versionTypes.ts';

const LIST = [
  { id: 'ccccccc', at: '2026-12-27T12:00:00Z', title: 'Third' },
  { id: 'bbbbbbb', at: '2026-12-26T12:00:00Z', title: 'Second', tag: 'v1.0.0' },
  { id: 'aaaaaaa', at: '2026-12-25T12:00:00Z', title: 'First' },
];
const TEXT = JSON.stringify({ versions: LIST });
const HOUR = 3600_000;

describe('where a version stands', () => {
  const of = (build: string) => {
    const { standing, newer } = standingOf(build, LIST);
    return [standing, newer.length];
  };
  it('goes by the list, never by a number somebody has to raise', () => {
    expect(of('sha-ccccccc')).toEqual(['newest', 0]);
    expect(of('sha-aaaaaaa')).toEqual(['older', 2]);
    expect(of('1.0.0')).toEqual(['older', 1]);
    expect(standingOf('1.0.0', LIST).own?.id).toBe('bbbbbbb');
  });

  it('claims nothing it cannot know', () => {
    // Made from a changed copy: what is newer may be in it already.
    expect(of('sha-bbbbbbb-changed')).toEqual(['own', 1]);
    expect(of('sha-ddddddd-changed')).toEqual(['own', 0]);
    expect(of('sha-ddddddd')).toEqual(['unlisted', 0]);
    expect(of('2.0.0')).toEqual(['unlisted', 0]);
    expect(of('')).toEqual(['nameless', 0]);
    expect(standingOf('sha-ccccccc', null).standing).toBe('unknown');
  });

  it('takes only what is a list of versions', () => {
    expect(publishedIn(TEXT)).toEqual(LIST);
    for (const bad of ['', '<html>', '[]', '{}', '{"versions":[]}', '{"versions":[{"id":"x"}]}'])
      expect(publishedIn(bad), bad).toBeNull();
    const odd = { versions: [null, { ...LIST[0], id: '../../x' }, { ...LIST[1], extra: 1 }] };
    expect(publishedIn(JSON.stringify(odd))).toEqual([LIST[1]]);
  });
});

describe('the look for a newer version', () => {
  let dir = '';
  let asked: string[] = [];
  let answer: () => Buffer | Error = () => Buffer.from(TEXT);
  let gzip = false;
  let now = Date.parse('2026-12-27T12:00:00Z');
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'spx-updates-'));
    asked = [];
    gzip = false;
    answer = () => Buffer.from(TEXT);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const make = (build = 'sha-aaaaaaa') =>
    new Updates(dir, () => {}, new ServiceSettings(dir, () => {}), {
      build,
      now: () => now,
      fetch: (url) => {
        asked.push(url);
        const a = answer();
        return a instanceof Error
          ? Promise.reject(a)
          : Promise.resolve({ body: Readable.from([a]), gzip });
      },
    });

  it('asks nobody until it is switched on, and then once a day', async () => {
    const u = make();
    await u.tick();
    expect(asked).toEqual([]);
    expect(u.state()).toMatchObject({ on: false, standing: 'unknown', checkedAt: '' });
    u.switch(true);
    await u.tick();
    await u.tick();
    now += 23 * HOUR;
    await u.tick();
    expect(asked).toEqual([VERSIONS_URL]);
    now += 2 * HOUR;
    await u.tick();
    expect(asked).toHaveLength(2);
    u.switch(false);
    now += 48 * HOUR;
    await u.tick();
    expect(asked).toHaveLength(2);
  });

  it('says nothing about itself: the address is the same for everybody', async () => {
    await make('sha-aaaaaaa').look();
    await make('1.0.0').look();
    expect(asked).toEqual([VERSIONS_URL, VERSIONS_URL]);
    expect(VERSIONS_URL).not.toMatch(/[?#]/);
  });

  it('keeps what it knew when a look fails, and tries again sooner', async () => {
    const u = make();
    u.switch(true);
    await u.tick();
    const { checkedAt } = u.state();
    now += 25 * HOUR;
    answer = () => new Error('no answer');
    await u.tick();
    await u.tick();
    expect(asked).toHaveLength(2);
    expect(u.state()).toMatchObject({ error: 'no answer', checkedAt, standing: 'older' });
    now += 4 * HOUR;
    answer = () => Buffer.from('<html>');
    await u.tick();
    expect(u.state().error).toBe('not a list of versions');
    now += 4 * HOUR;
    answer = () => Buffer.alloc(2 * 1024 * 1024, 32);
    await u.tick();
    expect(u.state().error).toBe('too large');
    now += 4 * HOUR;
    gzip = true;
    answer = () => gzipSync(TEXT);
    await u.tick();
    expect(u.state().error).toBe('');
    expect(u.state().checkedAt).not.toBe(checkedAt);
  });

  it('knows it again after a restart, and works it out anew after an update', async () => {
    const u = make();
    u.switch(true);
    await u.look();
    expect(u.notice()?.id).toBe('ccccccc');
    expect(make().state()).toMatchObject({ on: true, standing: 'older' });
    const updated = make('sha-ccccccc');
    expect(updated.state().standing).toBe('newest');
    expect(updated.notice()).toBeNull();
    // Only looked at once, by hand: then the bell is quiet.
    u.switch(false);
    expect([u.state().standing, u.notice()]).toEqual(['older', null]);
    // Not sure that it is older: no news either.
    u.switch(true);
    expect(make('sha-aaaaaaa-changed').notice()).toBeNull();
    writeFileSync(join(dir, 'versions.json'), 'half');
    expect(make().state().standing).toBe('unknown');
    expect(JSON.parse(readFileSync(join(dir, 'settings.json'), 'utf8'))).toMatchObject({ look: true }); // prettier-ignore
  });

  it('is for administrators', () => {
    for (const path of ['/api/version', '/api/version/look'])
      expect([mayAsk('admin', false, path), mayAsk('member', false, path), mayAsk('member', true, path)]).toEqual([true, false, false]); // prettier-ignore
  });
});

describe('the bell', () => {
  const server = (s: Partial<ServiceServer>): ServiceServer => ({
    ...{ id: 'a', address: 'pve1', fingerprint: '', reading: false, last: null, error: null },
    ...{ outdated: false, ...s },
  });
  it('says each newer version once, and each script that has an update', () => {
    const kinds = (s: Partial<ServiceServer>) => noticesOf([server(s)]).map((n) => n.kind);
    expect(kinds({ script: 'current' })).toEqual([]);
    expect(kinds({ script: 'unknown' })).toEqual([]);
    expect(kinds({ script: 'update' })).toEqual(['update']);
    expect(kinds({ script: 'outdated', outdated: true })).toEqual(['outdated']);
    // What is wrong comes before what could be better.
    const error = { at: '2026-12-27T00:00:00Z', kind: 'denied' as const, detail: '' };
    expect(kinds({ script: 'update', error })).toEqual(['unread']);
    expect(noticesOf([], [], null, LIST[0]!)).toMatchObject([{ id: 'n:version:ccccccc', kind: 'version', name: 'Third' }]); // prettier-ignore
  });
});

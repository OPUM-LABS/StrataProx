// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { isNew, newsOf, noticesOf, stillRead } from '../src/lib/notices.ts';
import type { ActivityItem, ServiceServer } from '../src/lib/serviceTypes.ts';

const server = (id: string, more: Partial<ServiceServer> = {}): ServiceServer => ({
  ...{ id, address: `192.0.2.${id}`, fingerprint: '', reading: false, outdated: false },
  ...{ error: null, last: null, ...more },
});
const item = (id: string, more: Partial<ActivityItem> = {}): ActivityItem => ({
  ...{ id, kind: 'read', name: id, state: 'done', since: '2026-12-25T10:00:00Z' },
  ...{ end: '2026-12-25T10:01:00Z', ...more },
});
const failed = { at: '2026-12-25T02:30:00Z', kind: 'denied' as const, detail: '' };
const marks = (read: string[] = [], seen = '2026-12-25T09:00:00Z') => ({ seen, read: new Set(read) }); // prettier-ignore

describe('what the bell says', () => {
  it('is that a collector is too old, or a server was not read, once each', () => {
    const all = noticesOf(
      [server('1', { outdated: true, error: failed }), server('2', { error: failed, machine: true }), server('3')], // prettier-ignore
      [{ id: 'mail', name: '', at: failed.at }],
    );
    expect(all.map((n) => n.id)).toEqual(['n:outdated:1', 'n:unread:2:denied', 'n:unsent:mail']);
    expect(all.map((n) => n.device ?? false)).toEqual([false, true, false]);
  });

  it('is that the backup of StrataProx itself did not work', () => {
    const at = '2026-12-25T03:30:00Z';
    expect(noticesOf([], [], { at, problem: 'room' })).toEqual([
      { id: 'n:backup:room', kind: 'backup', name: '', at, problem: 'room' },
    ]);
    expect(noticesOf([], [], { at, problem: null })).toEqual([]);
  });

  it('is important until it is read, and minor when it only ended well', () => {
    const notices = noticesOf([server('1', { outdated: true })]);
    const groups = { waiting: [], finished: [item('a'), item('b', { state: 'failed', kind: 'guest' })] }; // prettier-ignore
    expect(newsOf(groups, notices, marks())).toEqual({ major: ['n:outdated:1', 'b'], minor: ['a'] }); // prettier-ignore
    expect(newsOf(groups, notices, marks(['n:outdated:1', 'b', 'a']))).toEqual({ major: [], minor: [] }); // prettier-ignore
    // Seen all at once.
    expect(newsOf(groups, [], marks([], '2026-12-25T11:00:00Z'))).toEqual({ major: [], minor: [] });
  });

  it('keeps a question until it is answered', () => {
    const waiting = [item('q', { state: 'waiting', kind: 'deploy' })];
    expect(newsOf({ waiting, finished: [] }, [], marks(['q'])).major).toEqual(['q']);
  });

  it('counts a server that was not read once, not as a notice and as an end', () => {
    const notices = noticesOf([server('1', { error: failed })]);
    const finished = [item('a', { state: 'failed', server: '1' }), item('b', { state: 'failed', server: '2' })]; // prettier-ignore
    expect(newsOf({ waiting: [], finished }, notices, marks()).major).toEqual(['n:unread:1:denied', 'b']); // prettier-ignore
  });

  it('is not news again the next night, but when it was solved in between', () => {
    const read = new Set(['n:unread:1:denied', 'gone']);
    const again = noticesOf([server('1', { error: { ...failed, at: '2026-12-26T02:30:00Z' } })]);
    expect(stillRead(read, [], again)).toEqual(['n:unread:1:denied']);
    expect(stillRead(read, [], noticesOf([server('1')]))).toEqual([]);
    // Not known for a moment: the mark stays.
    expect(stillRead(read, [], null)).toEqual(['n:unread:1:denied']);
  });

  it('is nothing new while it runs', () => {
    const { end: _end, ...runs } = item('a', { state: 'running' });
    void _end;
    expect(isNew(runs, marks())).toBe(false);
  });
});

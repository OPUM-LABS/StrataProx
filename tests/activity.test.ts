// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PassThrough, Readable } from 'node:stream';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Activity } from '../service/activity.ts';
import { api } from '../service/api.ts';
import type { Deployments } from '../service/deployments.ts';
import { IsoStore } from '../service/isoStore.ts';
import { mayAsk } from '../service/roles.ts';
import { groupActivity, placeOf } from '../src/lib/activityGroups.ts';
import { endedReads, notStarted, startedRead } from '../src/lib/pendingReads.ts';
import type { ActivityItem, DeployRun } from '../src/lib/serviceTypes.ts';
import { asked } from './asked.ts';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const HOUR = 3600_000;

/** No servers are read without a deployment. */
const NONE_READ = { dhcps: () => [] };

describe('what the service says it does', () => {
  let now = NOW;
  let activity: Activity;
  beforeEach(() => {
    now = NOW;
    activity = new Activity(() => now);
  });
  const short = (list: ActivityItem[]) => list.map((i) => `${i.kind} ${i.name} ${i.state}`);

  it('is there from the beginning to a day after the end', () => {
    let done = 0;
    const ended = activity.begin({ kind: 'isoDownload', name: 'a.iso' }, () => done / 4);
    done = 1;
    expect(activity.list(true)).toMatchObject([{ kind: 'isoDownload', state: 'running', progress: 0.25, since: '2026-12-24T12:00:00.000Z' }]); // prettier-ignore
    now += HOUR;
    ended('failed', 'no room '.repeat(100));
    const [item] = activity.list(true);
    expect(item).toMatchObject({ state: 'failed', end: '2026-12-24T13:00:00.000Z' });
    expect(item!.detail).toHaveLength(300);
    expect(item!.progress).toBeUndefined();
    // It has ended once.
    ended('done');
    expect(activity.list(true)).toHaveLength(1);
    now += 24 * HOUR;
    expect(activity.list(true)).toEqual([]);
  });

  it('nobody is told of what was stopped by hand, and an old one makes room', () => {
    activity.begin({ kind: 'guest', name: 'x' })(null);
    expect(activity.list(true)).toEqual([]);
    for (let i = 0; i < 100; i++) activity.begin({ kind: 'read', name: `${i}` })('done');
    expect(activity.list(true)).toHaveLength(60);
    expect(short(activity.list(true))).toContain('read 99 done');
  });

  it('a download says how far it is, and how it ended', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'spx-act-'));
    try {
      const file = Buffer.alloc(4000, 7);
      const name = 'proxmox-ve_9.3-1.iso';
      const from = new PassThrough();
      let sum = createHash('sha256').update(file).digest('hex');
      const store = new IsoStore(dir, () => undefined, {
        fetchText: () => Promise.resolve(`${sum}  ${name}`),
        fetchFile: () => Promise.resolve({ body: from, size: file.length }),
      });
      store.activity = activity;
      const until = async (state: string) => {
        for (let i = 0; i < 200 && activity.list(true)[0]?.state !== state; i++) await new Promise((r) => setTimeout(r, 10)); // prettier-ignore
        return activity.list(true)[0]!;
      };
      await store.download(name);
      from.write(file.subarray(0, 1000));
      await vi.waitFor(() => expect(activity.list(true)[0]?.progress).toBe(0.25), 4000);
      expect(await until('running')).toMatchObject({ kind: 'isoDownload', name, progress: 0.25 });
      from.end(file.subarray(1000));
      expect(await until('done')).toMatchObject({ name, end: expect.any(String) as string });

      // One that Proxmox does not know by its sum is not taken.
      store.remove(name);
      sum = 'a'.repeat(64);
      const other = new IsoStore(dir, () => undefined, {
        fetchText: () => Promise.resolve(`${sum}  ${name}`),
        fetchFile: () => Promise.resolve({ body: Readable.from([file]), size: file.length }),
      });
      other.activity = activity;
      now += 1000;
      await other.download(name);
      expect((await until('failed')).detail).toContain('checksum');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  const run = (n: number, more: Partial<DeployRun>): DeployRun => ({
    ...{ n, server: 1, step: 'setup', apply: true, at: '2026-12-24T11:00:00Z', end: null },
    ...{ result: null, refused: null, detail: '', ...more },
  });
  const deployments = (runs: DeployRun[], open = true, lastSeen = NOW) =>
    ({
      readings: NONE_READ,
      each: () => [
        {
          id: 'p1',
          deployment: {
            state: () => ({ project: 'prod', createdAt: 'c', open, runs, servers: [{ index: 1, hostname: 'pve1' }], backup: { index: 0, hostname: 'pbs' } }), // prettier-ignore
            auto: { state: () => ({ machines: [{ id: 'm', vendor: 'Dell', model: 'R660', serial: 'X1', assigned: null, firstSeen: '2026-12-24T10:00:00Z', lastSeen: new Date(lastSeen).toISOString() }] }) }, // prettier-ignore
            dhcpSince: () => ({ card: 'eth0', at: '2026-12-24T09:00:00Z' }),
          },
        },
      ],
    }) as unknown as Deployments;

  it('a script that asks waits for somebody; one that looked and found nothing is no news', () => {
    const list = activity.list(true, deployments([
      run(5, { question: { id: 1, kind: 'confirm', host: 'pve1', text: 'Go on?' } }),
      run(4, { server: 0, step: 'backup' }),
      run(3, { end: '2026-12-24T11:30:00Z', result: 'ok' }),
      run(2, { end: '2026-12-24T11:20:00Z', result: 'ok', apply: false }),
      run(1, { end: '2026-12-24T11:10:00Z', result: 'failed', detail: 'why', step: 'cluster' }),
      // Made up for by the run after it.
      run(1, { end: '2026-12-24T11:05:00Z', result: 'lost' }),
      run(0, { end: '2026-12-22T11:10:00Z', result: 'failed' }),
    ])); // prettier-ignore
    expect(short(list)).toEqual([
      'deploy pve1 done',
      'deploy pve1 failed',
      'deploy pve1 waiting',
      'deploy pbs running',
      'machine Dell R660 X1 waiting',
      'dhcp eth0 running',
    ]);
    expect(list[2]).toMatchObject({ project: 'p1', projectName: 'prod', question: { kind: 'confirm', text: 'Go on?' } }); // prettier-ignore
  });

  it('a server that does not know StrataProx yet is no failure: it waits for its password', () => {
    const denied = { result: 'denied', step: 'check', apply: false } as const;
    const list = activity.list(true, deployments([
      run(3, { ...denied, end: '2026-12-24T11:30:00Z' }),
      run(2, { ...denied, end: '2026-12-24T11:20:00Z' }),
      run(1, { end: '2026-12-24T11:10:00Z', result: 'unreachable' }),
    ])); // prettier-ignore
    const own = list.filter((i) => i.kind === 'deploy');
    expect(short(own)).toEqual(['deploy pve1 waiting', 'deploy pve1 failed']);
    expect(own[0]).toMatchObject({ question: { kind: 'password' } });
    // What went wrong is said, not only that something did.
    expect(own[1]).toMatchObject({ result: 'unreachable' });
    // Connected since: nothing is left of it.
    const after = [run(4, { end: '2026-12-24T11:40:00Z', result: 'ok', apply: false }), run(3, { ...denied, end: '2026-12-24T11:30:00Z' })]; // prettier-ignore
    expect(activity.list(true, deployments(after)).filter((i) => i.kind === 'deploy')).toEqual([]);
  });

  it('a server that started from the ISO again needs somebody', () => {
    const all = deployments([]);
    const [d] = all.each();
    const at = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();
    const m = { id: 'm', assigned: { server: 1 }, reported: { at: at(9) }, firstBootAt: null };
    Object.assign(d!.deployment, { auto: { state: () => ({ machines: [{ ...m, lastSeen: at(1) }] }) } }); // prettier-ignore
    const list = activity.list(true, {
      each: () => [d],
      readings: NONE_READ,
    } as unknown as Deployments);
    expect(list[0]).toMatchObject({ kind: 'deploy', name: 'pve1', state: 'waiting', question: { kind: 'iso' } }); // prettier-ignore
    // One that never was installed, as it started from its disk.
    const old = { ...m, reported: null, occupied: true, lastSeen: at(20) };
    Object.assign(d!.deployment, { auto: { state: () => ({ machines: [old] }) } });
    const now = activity.list(true, {
      each: () => [d],
      readings: NONE_READ,
    } as unknown as Deployments);
    expect(now[0]).toMatchObject({ name: 'pve1', question: { kind: 'disk' } });
  });

  it('with a locked key nobody follows a script, and a machine that is gone asks no more', () => {
    const list = activity.list(true, deployments([run(1, {})], false, NOW - HOUR));
    expect(short(list)).toEqual(['deploy pve1 waiting', 'dhcp eth0 running']);
    expect(list[0]!.question).toEqual({ kind: 'unlock', text: '' });
  });

  it('who only looks sees the reads, and nothing of the deployments', async () => {
    activity.begin({ kind: 'read', name: 'prod', server: 'a' });
    activity.begin({ kind: 'guest', name: 'dns', project: 'p1' });
    const ask = async (all: boolean) => {
      const r = await api(asked({ activity, deployments: deployments([run(1, {})]) }, all ? 'admin' : { all: 'view' }), '/api/activity', new URLSearchParams(), null); // prettier-ignore
      return short((JSON.parse(String(r!.body)) as { items: ActivityItem[] }).items);
    };
    expect(await ask(false)).toEqual(['read prod running']);
    expect(await ask(true)).toHaveLength(5);
    expect(mayAsk('member', true, '/api/activity')).toBe(true);
  });
});

const item = (id: string, more: Partial<ActivityItem>): ActivityItem => ({ id, kind: 'read', state: 'running', name: id, since: '2026-12-24T12:00:00Z', ...more }); // prettier-ignore

describe('the panel', () => {
  it('keeps what belongs to other projects apart', () => {
    const got = groupActivity(
      [
        item('mine', { server: 'a' }),
        item('other', { server: 'b' }),
        item('asks', { kind: 'deploy', project: 'p1', state: 'waiting' }),
        item('theirs', { kind: 'deploy', project: 'p2', state: 'waiting' }),
        item('theirs, over', { kind: 'deploy', project: 'p2', state: 'done', end: 'x' }),
        item('iso', { kind: 'isoDownload', state: 'done', end: 'x' }),
      ],
      { id: 'p1', connections: new Set(['a']) },
    );
    const ids = Object.fromEntries(Object.entries(got).map(([k, l]) => [k, l.map((i: ActivityItem) => i.id)])); // prettier-ignore
    expect(ids).toEqual({ waiting: ['asks'], running: ['mine'], finished: ['iso'], others: ['other', 'theirs'] }); // prettier-ignore
    // Only what is over can be put away.
    const all = [item('runs', {}), item('over', { state: 'done', end: 'x' }), item('gone', { state: 'failed', end: 'x' })]; // prettier-ignore
    const left = groupActivity(all, null, new Set(['runs', 'gone']));
    expect([left.running.length, left.finished.map((i) => i.id)]).toEqual([1, ['over']]);
    // While a new project is made, nothing is of it.
    expect(groupActivity([item('a', { server: 'a' })], null).others).toHaveLength(1);
  });

  it('leads to where each thing is', () => {
    const to = (more: Partial<ActivityItem>, runs = false) => placeOf(item('pve1', more), runs);
    expect(to({ of: 'cluster' })!.route).toEqual({ view: 'wizard', step: 'servers' });
    expect(to({ of: 'cluster' }, true)!.route).toEqual({ view: 'operation' });
    expect(to({ of: 'device' }, true)!.route).toEqual({ view: 'connections' });
    // Put right where it is connected.
    expect(to({ of: 'cluster', state: 'failed' }, true)!.route).toEqual({ view: 'connections' });
    expect(to({ kind: 'guest', guest: 200 })!.route).toEqual({ view: 'guests', guest: 200 });
    expect(to({ kind: 'deploy', number: 1 })!.at).toBe('[data-guide="host pve1"]');
    expect(to({ kind: 'deploy', question: { kind: 'unlock', text: '' } })!.at).toContain('locked');
    expect(to({ kind: 'connect' })).toBeNull();
    // What it goes to is there.
    const page = readFileSync('src/components/service/DeployView.tsx', 'utf8');
    expect(page).toContain('data-guide={`host ${s.hostname}`}');
    expect(page).toContain('id="deploy-locked"');
  });
});

describe('a read that was started', () => {
  it('is taken in once, for its project and where it belongs', () => {
    startedRead('a', 'p1', 'design', [item('old', { server: 'a', state: 'done', end: 'x' })]);
    // The one from before is not it, and the new one still runs.
    expect(endedReads([item('old', { server: 'a', state: 'done', end: 'x' })])).toEqual([]);
    expect(endedReads([item('new', { server: 'a' })])).toEqual([]);
    const ended = [item('new', { server: 'a', state: 'done', end: 'y' })];
    expect(endedReads(ended)).toEqual([{ server: 'a', project: 'p1', into: 'design', ok: true }]);
    expect(endedReads(ended)).toEqual([]);

    startedRead('a', 'p1', 'state');
    expect(endedReads([item('n', { server: 'a', state: 'failed', end: 'y' })])[0]!.ok).toBe(false);
    // Refused before it began.
    startedRead('a', 'p1', 'state');
    notStarted('a');
    expect(endedReads(ended)).toEqual([]);
  });
});

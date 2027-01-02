// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf } from '../src/engine/collector.ts';
import { provenTasks } from '../src/engine/readTasks.ts';
import {
  afterUpdate,
  allUpToDate,
  backBlocks,
  beforeRound,
  currentServer,
  emptyBlocks,
  giveUpBlocks,
  guestsOfRound,
  judgeUpdated,
  needless,
  needsRestart,
  nextPart,
  nooutSet,
  serverDone,
  serverUpdates,
  setNoout,
  skipServer,
  startRound,
} from '../src/engine/updateRound.ts';
import { operationOf } from '../src/lib/operation.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema, type ProjectData } from '../src/model/schema.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

const READ = Date.parse('2026-12-19T10:00:00Z');
const NOW = new Date(READ + 3_600_000);
const plan = (...lines: string[]) => ({
  ok: true,
  looked: READ / 1000 - 7200,
  plan: lines.join('\n'),
  kernels: 'vmlinuz-6.8.12-9-pve\nvmlinuz-6.8.12-10-pve',
  pinned: false,
});
const NOTHING = plan();

function project(change: (s: Raw, i: number) => void = () => undefined): ProjectData {
  let i = 0;
  const raw = fakeCluster((s: Raw) => {
    s.system.kernel = '6.8.12-10-pve';
    for (const n of s.storage.cephOsdTree.nodes)
      if (n.type === 'osd') Object.assign(n, { status: 'up', reweight: 1 });
    s.operations = { ...s.operations, updates: NOTHING };
    change(s, i++);
  });
  const r = importCluster(raw as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
}
const texts = (p: ProjectData, state = 'fail') =>
  beforeRound(p, NOW.getTime(), 'en').filter((l) => l.state === state).map((l) => l.text); // prettier-ignore

describe('the updates of a server', () => {
  const read = (updates: object, kernel = '6.8.12-9-pve') => {
    const s = fakeCluster()[0]!;
    s.system.kernel = kernel;
    s.operations = { ...s.operations, updates };
    return factsOf(s as never).updates!;
  };

  it('come from the dry run of apt, security first', () => {
    const u = read(
      plan(
        'Inst bash [5.2.15-2] (5.2.15-3 Debian:12.15/oldstable [amd64])',
        'Inst pve-manager [8.4.1] (8.4.5 Proxmox:8.4/stable [all])',
        'Inst libgcrypt20 [1.10.1-3] (1.10.1-4 Debian:12/oldstable, Debian-Security:12/oldstable-security [amd64])',
        'Inst new-thing (1.0 Debian:12.15/oldstable [amd64])',
        'Remv proxmox-ve [8.4.0]',
      ),
    );
    expect(u).toMatchObject({ total: 4, security: 1, kernel: false, removes: ['proxmox-ve'] });
    expect(u.packages.map((p) => p.name)).toEqual(['libgcrypt20', 'pve-manager', 'bash', 'new-thing']); // prettier-ignore
    expect(u.looked).toBe('2026-12-19T08:00:00.000Z');
  });

  it('say whether a restart is open, by number and not by letter', () => {
    expect(read(NOTHING).restart).toBe('6.8.12-10-pve');
    expect(read(NOTHING, '6.8.12-10-pve').restart).toBe('');
    // A pinned kernel is a choice.
    expect(read({ ...NOTHING, pinned: true }).restart).toBe('');
    expect(needsRestart(read(plan('Inst proxmox-kernel-6.8 [6.8.12-9] (6.8.12-11 Proxmox:8.4/stable [all])'), '6.8.12-10-pve'))).toBe(true); // prettier-ignore
    expect(needsRestart(null)).toBeNull();
  });

  it('complete the monthly task when nothing waits anywhere', () => {
    const p = project();
    expect(allUpToDate(p.config, p.servers, NOW.getTime())).toBe(true);
    expect(provenTasks(p.config, p.servers, NOW.getTime())).toContain('operate.updates');
    // One that has not looked for days proves nothing.
    expect(allUpToDate(p.config, p.servers, READ + 9 * 86_400_000)).toBe(false);
    const one = project((s, i) => {
      if (i === 1) s.operations.updates = plan('Inst bash (5 Debian:12/oldstable [amd64])');
    });
    expect(provenTasks(one.config, one.servers, NOW.getTime())).not.toContain('operate.updates');
  });
});

describe('before a round', () => {
  it('names what would remove Proxmox VE, broken packages and an old read', () => {
    const p = project((s, i) => {
      if (i === 0) s.operations.updates = plan('Remv proxmox-ve [8.4.0]');
      if (i === 1) s.operations.updates = { ...NOTHING, ok: false };
      if (i === 2) delete s.operations.updates;
    });
    const wrong = texts(p).join('\n');
    expect(wrong).toContain('pve1: the update would remove Proxmox VE itself');
    expect(wrong).toContain('pve2: apt says that packages are broken');
    expect(texts(p, 'unknown').join('\n')).toContain('What waits is not known: pve3');
    expect(beforeRound(p, READ + 3 * 86_400_000, 'en')[0]!.text).toContain('Not read in the last 24 hours: pve1, pve2, pve3'); // prettier-ignore
  });

  it('warns when the guests of a server find no room, and of an open change', () => {
    const p = project();
    expect(texts(p, 'pass').join('\n')).toContain('find room on the ');
    for (const f of Object.values(p.servers)) f.memGib = 4;
    expect(texts(p).join('\n')).toMatch(/Without pve\d there is too little RAM/);
  });
});

describe('the round', () => {
  it('begins with the server that has the fewest guests, and leaves out the current ones', () => {
    const p = project();
    const all = startRound(p.config, p.servers, NOW);
    // Nothing waits: someone who starts it all the same goes through all of them.
    expect([...all.order].sort()).toEqual([1, 2, 3]);
    const counts = all.order.map((n) => all.guests.filter((g) => g.node === `pve${n}`).length);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    const some = project((s, i) => {
      if (i !== 1) s.operations.updates = plan('Inst bash (5 Debian:12/oldstable [amd64])');
    });
    expect([...startRound(some.config, some.servers, NOW).order].sort()).toEqual([1, 3]);
  });

  it('goes through the parts of each server, and can leave one out', () => {
    const p = project();
    let r = startRound(p.config, p.servers, NOW);
    const [first, second, third] = r.order;
    const parts = [r.part];
    for (let i = 0; i < 3; i++) parts.push((r = nextPart(r, p.config, NOW)).part);
    expect(parts).toEqual(['empty', 'update', 'check', 'back']);
    expect(currentServer(r)).toBe(first);
    r = nextPart(r, p.config, NOW);
    expect([currentServer(r), r.part]).toEqual([second, 'empty']);
    r = skipServer(r, p.config, NOW);
    expect([currentServer(r), r.skipped]).toEqual([third, [second]]);
    for (let i = 0; i < 4; i++) r = nextPart(r, p.config, NOW);
    expect(currentServer(r)).toBeNull();
    expect(ProjectDataSchema.parse({ ...p, updateRound: r }).updateRound).toEqual(r);
  });

  it('brings every guest back to where it was, and moves nothing that is bound to a server', () => {
    const p = project();
    const r = startRound(p.config, p.servers, NOW);
    for (const { host } of serverUpdates(p.config, p.servers)) {
      const mine = r.guests.filter((g) => g.node === host);
      const out = emptyBlocks(r, host, p.config)
        .map((b) => b.commands)
        .join('\n');
      const back = backBlocks(r, host, p.config);
      for (const g of mine) {
        const tool = g.type === 'vm' ? 'qm' : 'pct';
        if (g.how === 'move') {
          expect(g.to).not.toBe(host);
          expect(out).toContain(`${tool} migrate ${g.id} ${g.to} `);
          expect(back.find((b) => b.on === g.to)!.commands).toContain(`${tool} migrate ${g.id} ${host} `); // prettier-ignore
        }
        if (g.how === 'stop') {
          expect(out).toContain(`${tool} shutdown ${g.id}`);
          expect(back[0]!.commands).toContain(`${tool} start ${g.id}`);
        }
        if (g.how === 'ha') expect(out).not.toContain(` ${g.id}`);
      }
      const maintenance = out.includes('node-maintenance enable');
      expect(back[0]?.commands.includes(`node-maintenance disable ${host}`) ?? false).toBe(maintenance); // prettier-ignore
      // Ceph keeps the disks where every server reaches them.
      expect(out).not.toContain('--with-local-disks');
    }
    // The VM with a card of its server.
    expect(r.guests.find((g) => g.id === 101)?.how).toBe('stop');
    expect(setNoout(p.config)).toBe('ceph osd set noout');
    expect(giveUpBlocks(r, p.config, p.servers).at(-1)!.commands).toContain('unset noout');
  });

  it('takes the disks along without shared storage, and to where a copy is', () => {
    const p = project();
    p.config.storage.primary = 'zfs-replication';
    const vm = guestsOfRound(p.config, p.servers).guests.find(
      (g) => g.type === 'vm' && g.id === 100,
    );
    if (vm?.how !== 'move') return;
    const copy = vm.to === 'pve3' ? 'pve2' : 'pve3';
    p.servers['1']!.replication = [{ guest: 100, target: copy }];
    const r = startRound(p.config, p.servers, NOW);
    expect(r.guests.find((g) => g.id === 100)!.to).toBe(copy);
    expect(emptyBlocks(r, 'pve1', p.config)[0]!.commands).toContain('--with-local-disks');
  });
});

describe('after the update of a server', () => {
  const state = (p: ProjectData, since: number) => {
    const r = { ...startRound(p.config, p.servers, NOW), since: new Date(since).toISOString() };
    return afterUpdate(r, 1, p.config, p.servers, 'en');
  };

  it('only counts a read made since', () => {
    expect(state(project(), READ + 1)).toEqual([
      { state: 'unknown', text: 'The server was not read since its update.' },
    ]);
  });

  it('says what is not well yet', () => {
    const p = project((s) => {
      s.system.kernel = '6.8.12-9-pve';
      s.operations.updates = plan('Inst bash (5 Debian:12/oldstable [amd64])');
    });
    const wrong = state(p, READ - 1).filter((l) => l.state === 'fail').map((l) => l.text); // prettier-ignore
    expect(wrong).toEqual([
      '1 update still waits.',
      'It has to restart to run its new kernel, 6.8.12-10-pve.',
    ]);
    expect(state(project(), READ - 1).filter((l) => l.state === 'fail')).toEqual([]);
  });
});

describe('Ceph while a round is open', () => {
  const noout = (more: string[] = []) => {
    const p = project();
    for (const f of Object.values(p.servers)) {
      f.live.cephHealth = 'HEALTH_WARN';
      f.cephCluster = { ...f.cephCluster!, problems: ['noout flag(s) set', ...more] };
    }
    return p;
  };
  const line = (p: ProjectData) =>
    operationOf(p, NOW.getTime(), 'en').health.find((l) => l.text.includes('Ceph'))!;
  it('is not wrong because StrataProx told it to leave its data alone', () => {
    const p = noout();
    p.updateRound = startRound(p.config, p.servers, NOW);
    expect(line(p)).toMatchObject({ state: 'pass' });
    expect(line(p).text).toContain('StrataProx asked for that');
    // Before the next server too: it is no reason to stop.
    expect(texts(p).join()).not.toContain('Ceph');
    // Anything else still counts, and noout is not named as the reason.
    const worse = noout(['1/3 mons down']);
    worse.updateRound = p.updateRound;
    expect(line(worse)).toMatchObject({ state: 'fail', help: 'ceph' });
    expect(line(worse).text).toMatch(/mons down/);
    expect(line(worse).text).not.toMatch(/noout/);
  });
  it('is said to be forgotten once no round is open', () => {
    expect(line(noout())).toMatchObject({ state: 'fail', help: 'noout' });
    expect(nooutSet(noout().servers)).toBe(true);
    expect(nooutSet(project().servers)).toBe(false);
  });
});

describe('a server StrataProx has just updated', () => {
  const judge = (change: (p: ProjectData) => void = () => undefined, before = project()) => {
    const p = project((s) => {
      s.collectedAt = new Date(READ + 60_000).toISOString();
    });
    for (const f of Object.values(p.servers)) {
      f.services = [];
    }
    change(p);
    return judgeUpdated(p, before, 1, startRound(p.config, p.servers, NOW), 'en');
  };
  it('is well when it and the cluster are', () => {
    expect(judge()).toEqual({ well: true, settles: false, unread: false, waits: [] });
  });
  it('gets time for what comes back by itself, and none for what stays', () => {
    const down = (p: ProjectData) => {
      for (const f of Object.values(p.servers)) {
        f.live.cephHealth = 'HEALTH_WARN';
        f.cephCluster = { ...f.cephCluster!, problems: ['Degraded data redundancy'] };
      }
    };
    // It says what it waits for.
    expect(judge(down)).toEqual({
      ...{ well: false, settles: true, unread: false },
      waits: ['Ceph is not healthy: HEALTH_WARN: Degraded data redundancy'],
    });
    // It was so before the round: no reason to stop now.
    const before = project();
    down(before);
    expect(judge(down, before).well).toBe(true);
    const left = judge(
      (p) => (p.servers['1']!.updates = { ...p.servers['1']!.updates!, total: 2 }),
    );
    expect(left).toMatchObject({ well: false, settles: false });
    // Not known is not well, and waiting does not help.
    expect(judge((p) => delete p.servers['1']!.services)).toMatchObject({ well: false, settles: false }); // prettier-ignore
    // The cluster answered, this server did not yet.
    expect(judge((p) => (p.servers['1']!.collectedAt = project().servers['1']!.collectedAt))).toMatchObject({ well: false, settles: true }); // prettier-ignore
  });
});

describe('servers on which nothing waits', () => {
  it('can be left out, but not one that is begun', () => {
    const p = project((s, i) => {
      if (i === 1) s.operations.updates = plan('Inst bash (5 Debian:12/oldstable [amd64])');
    });
    const r = { ...startRound(p.config, p.servers, NOW), order: [1, 2, 3] };
    expect(needless(r, p.config, p.servers)).toEqual([1, 3]);
    expect(needless({ ...r, done: { '1': NOW.toISOString() } }, p.config, p.servers)).toEqual([3]);
    expect(needless({ ...r, part: 'update' }, p.config, p.servers)).toEqual([]);
    expect(needless({ ...r, for: 'maintenance' }, p.config, p.servers)).toEqual([]);
  });
  it('and a whole server is done at once', () => {
    const p = project();
    const r = { ...startRound(p.config, p.servers, NOW), order: [2, 1, 3] };
    const after = serverDone(r, p.config, NOW);
    expect([Object.keys(after.done), currentServer(after), after.part]).toEqual([
      ['2'],
      1,
      'empty',
    ]);
    const last = serverDone(serverDone(after, p.config, NOW), p.config, NOW);
    expect(currentServer(last)).toBeNull();
    expect(serverDone(last, p.config, NOW)).toBe(last);
  });
});

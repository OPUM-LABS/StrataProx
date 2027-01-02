// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { guestCommands } from '../src/engine/guestGuide.ts';
import {
  changeKind,
  copyGuest,
  freeGuestName,
  guestNotices,
  guestProblems,
  guestTotals,
  newGuest,
  nextGuestId,
  placeGuest,
} from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { roleIp, allNodes } from '../src/engine/networkRenderer.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { GUEST_KINDS, GuestSchema, type Guest } from '../src/model/guests.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { cleanConfig } from './helpers.ts';

const config = cleanConfig();
const plan = planNetwork(config);
const guest = (patch: Partial<Guest> = {}): Guest => ({
  ...newGuest(patch.kind ?? 'linux', []),
  ...patch,
});
const problems = (g: Guest, others: Guest[] = []) => guestProblems(g, others, config, plan);
const projectWith = (...guests: Guest[]) => ({ ...createDefaultProject(), config, guests });
const memory = () => {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
};

describe('guests of the project', () => {
  it('suggests free IDs and names, and leaves the template its ID', () => {
    expect(nextGuestId([], 'linux')).toBe(100);
    expect(nextGuestId([100, 101, 103], 'windows')).toBe(102);
    expect(nextGuestId([100], 'container')).toBe(200);
    const upTo8999 = Array.from({ length: 8900 }, (_, i) => 100 + i);
    expect(nextGuestId(upTo8999, 'linux')).toBe(9003);
    const web = [guest({ name: 'web' }), guest({ name: 'web-2' })];
    expect(freeGuestName('web', web)).toBe('web-3');
    expect(freeGuestName('web-2', web)).toBe('web-3');
    expect(freeGuestName('db', web)).toBe('db');
  });

  it('counts further disks and network cards everywhere', () => {
    const disk = { storage: 'gone', sizeGb: 100, path: '', backup: true };
    const net = { network: 'nowhere', address: '10.0.5.2/24' };
    const a = guest({ name: 'a', disks: [disk, disk], nets: [net] });
    expect(guestTotals([a]).diskGb).toBe(232);
    expect(problems(a)).toEqual([
      'The storage gone is not in the plan.',
      'The network nowhere is not in the plan.',
    ]);
    const b = guest({ id: 101, name: 'b', address: '10.0.5.2/16' });
    expect(problems(b, [a])).toContain('a already uses the address 10.0.5.2.');
    expect(problems({ ...b, nets: [{ network: '', address: '10.0.5.2/24' }] })).toHaveLength(1);
    expect(copyGuest(a, [a]).nets).toEqual([{ ...net, address: '' }]);
    // A container needs a place for every disk, and only storages that take containers.
    const ct = changeKind(a, 'container', [a], config);
    expect(ct.disks.map((d) => d.path)).toEqual(['/data', '/data2']);
    expect(ct.disks[0]!.storage).not.toBe('gone');
    // Projects from before have neither.
    const old = { ...guest(), disks: undefined, nets: undefined };
    expect(GuestSchema.parse(old)).toMatchObject({ disks: [], nets: [] });
  });

  it('adds up what the guests need', () => {
    expect(guestTotals([guest(), guest({ memoryGb: 0.5 })])).toEqual({
      count: 2,
      cores: 4,
      memoryGb: 4.5,
      diskGb: 64,
    });
  });

  it('finds what collides or left the plan', () => {
    expect(problems(guest(), [guest({ id: 101, name: 'db' })])).toEqual([]);
    expect(problems(guest({ name: 'DB' }), [guest({ id: 101, name: 'db' })])).toHaveLength(1);
    const at = (address: string, id = 100) =>
      guest({ kind: 'container', name: `g${id}`, id, address });
    expect(problems(at('10.9.9.9/24'), [at('10.9.9.9/16', 101)])).toHaveLength(1);
    const server = roleIp(plan, 'management', allNodes(config)[0]!)!;
    expect(problems(at(`${server}/24`))[0]).toContain(allNodes(config)[0]!.hostname);
    expect(problems(guest({ storage: 'gone', network: 'gone' }))).toHaveLength(2);
  });

  it('saves, replaces and removes by ID, and puts the guests back when a change is cancelled', () => {
    const store = createProjectStore(memory());
    const s = () => store.getState();
    s().saveGuest(guest({ id: 105 }));
    s().startChange('More RAM');
    s().saveGuest(guest({ id: 101, name: 'db' }));
    expect(s().guests.map((g) => g.id)).toEqual([101, 105]);
    s().removeGuest(105);
    s().cancelChange();
    expect(s().guests.map((g) => g.id)).toEqual([105]);
    s().saveGuest(guest({ id: 101, name: 'db' }));
    s().saveGuest(guest({ id: 300 }), 105);
    expect(s().guests.map((g) => g.id)).toEqual([101, 300]);
    s().removeGuest(101);
    expect(s().guests.map((g) => g.id)).toEqual([300]);
  });
});

describe('drafts and warnings', () => {
  it('counts no drafts, but keeps their ID, name and address reserved', () => {
    const idea = guest({ name: 'idea', address: '10.9.9.9/24', draft: true });
    expect(guestTotals([idea, guest({ id: 101 })]).count).toBe(1);
    expect(nextGuestId([idea.id], 'linux')).toBe(101);
    expect(problems(guest({ id: 101, name: 'idea', address: '10.9.9.9/24' }), [idea])).toHaveLength(
      2,
    );
    expect(copyGuest(idea, [idea]).draft).toBe(false);
  });

  it('reads guests saved before there were drafts', () => {
    const old: Partial<Guest> = guest();
    delete old.draft;
    expect(GuestSchema.parse(old).draft).toBe(false);
  });

  it('tells what should be changed from the price of a wanted choice', () => {
    const warn = (g: Guest) => guestNotices(g, [g], config, plan).warnings;
    expect(warn(guest())).toEqual([]);
    expect(warn(guest({ kind: 'windows', memoryGb: 2 }))).toHaveLength(1);
    expect(warn(guest({ kind: 'windows', memoryGb: 2, adopted: true }))).toEqual([]);
    const folders = [{ host: '/mnt/a', guest: '/mnt/a', nested: false }];
    const media = guest({ kind: 'container', folders });
    expect(warn(media)).toEqual([]);
    expect(guestNotices(media, [media], config, plan).notes).not.toEqual([]);
  });
});

describe('a new, copied or changed guest', () => {
  it('starts on a storage and network of the plan', () => {
    for (const kind of GUEST_KINDS) {
      const g = placeGuest(guest({ kind }), config, plan);
      expect(g.storage).not.toBe('');
      expect(problems(g)).toEqual([]);
      expect(GuestSchema.safeParse(g).success).toBe(true);
    }
  });

  it('is copied under a free ID and name, without the address', () => {
    const web = guest({ name: 'web', address: '10.9.9.9/24', purpose: 'Shop' });
    expect(copyGuest(web, [web], [101])).toMatchObject({
      id: 102,
      name: 'web-2',
      address: '',
      purpose: 'Shop',
    });
  });

  it('takes the defaults of its new kind, but keeps what was entered', () => {
    const plain = changeKind(guest(), 'windows', [], config);
    expect(plain).toMatchObject({ id: 100, name: 'windows-vm', memoryGb: 8, diskGb: 80 });
    const own = guest({ name: 'web', cores: 6, device: 'pci', storage: 'gone' });
    const ct = changeKind(own, 'container', [own], config);
    expect(ct).toMatchObject({ name: 'web', cores: 6, memoryGb: 1, device: 'none' });
    expect(problems(ct)).toEqual([]);
  });
});

describe('stored guests', () => {
  it('loads older files without guests, and refuses two with one ID', () => {
    const file = JSON.parse(serializeProject(projectWith(guest())));
    expect(parseProjectFile(JSON.stringify(file))).toMatchObject({ ok: true });
    file.project.guests.push(file.project.guests[0]);
    expect(parseProjectFile(JSON.stringify(file)).ok).toBe(false);
    delete file.project.guests;
    const old = parseProjectFile(JSON.stringify(file));
    expect(old.ok && old.project.guests).toEqual([]);
  });

  it('refuses text that could change a command', () => {
    const bad: Partial<Guest>[] = [
      { name: 'a;reboot' },
      { name: 'a b' },
      { pool: '$(id)' },
      { address: '10.0.0.1/24; id' },
      { folders: [{ host: '/mnt/a b', guest: '/mnt/a', nested: false }] },
      { folders: [{ host: '/etc/pve', guest: '/mnt/a', nested: false }] },
    ];
    for (const patch of bad) expect(GuestSchema.safeParse(guest(patch)).success).toBe(false);
    expect(GuestSchema.safeParse(guest({ name: 'web.example.com', pool: 'prod' })).success).toBe(
      true,
    );
  });

  it('stays out of share links unless asked', async () => {
    const p = projectWith(guest({ name: 'secret-vm' }));
    const without = await decodeShare(await encodeShare(p));
    expect(without.ok && without.project.guests).toEqual([]);
    const full = await decodeShare(await encodeShare(p, { guests: true }));
    expect(full.ok && full.project.guests).toEqual(p.guests);
  });
});

describe('tag and pool in the commands', () => {
  it('marks every kind once, and creates the pool only when it is missing', () => {
    for (const kind of GUEST_KINDS) {
      const { code } = guestCommands(guest({ kind }), config, plan);
      expect(code.match(/--tags strataprox/g)).toHaveLength(1);
      expect(code).not.toMatch(/ --pool |pveum/);
      const pooled = guestCommands(guest({ kind, pool: 'prod.a' }), config, plan).code;
      expect(pooled.match(/ --pool prod\.a/g)).toHaveLength(1);
      expect(pooled).toContain('|| pveum pool add prod.a');
    }
  });

  it('recognises an existing pool', () => {
    const line = guestCommands(guest({ pool: 'prod' }), config, plan)
      .code.split('\n')
      .find((l) => l.includes('pveum pool add'))!;
    const run = (pools: string) =>
      spawnSync('bash', [
        '-c',
        `pveum() { if [ "$2" = list ]; then echo '${pools}'; else echo added; fi; }; ${line}`,
      ]).stdout.toString();
    expect(run('[{"poolid":"prod"}]')).toBe('');
    expect(run('[{"poolid":"prod2"}]')).toBe('added\n');
  });
});

describe('guests in the documents', () => {
  const doc = (level: 'overview' | 'full', locale: 'en' | 'de', ...guests: Guest[]) => {
    const c = cleanConfig();
    c.report = { ...c.report, level };
    return buildReport({ ...projectWith(...guests), config: c }, { locale });
  };
  const full = [
    guest({ name: 'web', purpose: 'Web shop', storage: 'x1' }),
    guest({
      kind: 'container',
      id: 200,
      name: 'media',
      device: 'igpu',
      address: '10.9.9.9/24',
      folders: [{ host: '/mnt/bindmounts/media', guest: '/mnt/media', nested: false }],
    }),
    guest({ id: 300, name: 'old', adopted: true, storage: '', network: '' }),
  ];

  it('has the chapter only with guests', () => {
    expect(doc('full', 'en').available).not.toContain('guests');
    expect(doc('full', 'en', ...full).available).toContain('guests');
  });

  it('lists further disks and gives every network card a row', () => {
    const g = guest({
      name: 'db',
      disks: [{ storage: 'x1', sizeGb: 77, path: '', backup: false }],
      nets: [{ network: 'lan9', address: '10.0.5.2/24' }],
    });
    const { report } = doc('full', 'en', g);
    const text = reportMarkdown(report);
    expect(text).toContain('Further disks');
    expect(text).toContain('| db | 77 GB | x1 | – | No |');
    expect(text).toContain('| db | lan9 | 10.0.5.2/24 | – |');
    expect(JSON.stringify(doc('full', 'de', g).report)).toContain('Weitere Disks');
  });

  it('leaves drafts out', () => {
    const idea = guest({ id: 400, name: 'idea', draft: true });
    expect(doc('full', 'en', idea).available).not.toContain('guests');
    const text = reportMarkdown(doc('full', 'en', ...full, idea).report);
    expect(text).toContain('media');
    expect(text).not.toContain('idea');
  });

  it('shows the customer no addresses, and the administrator everything', () => {
    for (const locale of ['en', 'de'] as const) {
      const simple = reportMarkdown(doc('overview', locale, ...full).report);
      expect(simple).toContain('Web shop');
      expect(simple).not.toContain('10.9.9.9');
      const all = reportMarkdown(doc('full', locale, ...full).report);
      for (const text of ['10.9.9.9/24', '/mnt/media', 'strataprox']) expect(all).toContain(text);
    }
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { parseCollected } from '../src/engine/collector.ts';
import {
  adoptGuest,
  changeCommands,
  checkGuest,
  guestsByServer,
  liveGuests,
  unknownGuests,
} from '../src/engine/guestCompare.ts';
import { newGuest } from '../src/engine/guestList.ts';
import { decodeShare, encodeShare } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { GuestSchema, type Guest } from '../src/model/guests.ts';
import type { LiveGuest, ServerFacts } from '../src/model/serverFacts.ts';

const GB = 2 ** 30;
/** As `pvesh get /cluster/resources --type vm` answers. */
const RESOURCES = [
  {
    vmid: 100,
    type: 'qemu',
    name: 'web',
    node: 'pve1',
    status: 'running',
    maxcpu: 2,
    maxmem: 4 * GB,
    maxdisk: 32 * GB,
    template: 0,
    tags: 'prod;strataprox',
  },
  {
    vmid: 200,
    type: 'lxc',
    name: 'media',
    node: 'pve2',
    status: 'stopped',
    maxcpu: 2,
    maxmem: GB / 2,
    maxdisk: 7.8 * GB,
    template: 0,
    tags: "a;b'c",
    pool: 'home',
  },
  {
    vmid: 9000,
    type: 'qemu',
    name: 'debian-13-template',
    node: 'pve1',
    status: 'stopped',
    maxcpu: 2,
    maxmem: GB,
    maxdisk: 3 * GB,
    template: 1,
  },
];
const facts = (host: string, guests: unknown, at = '2026-12-19T10:00:00Z', cluster?: string[]) => {
  const r = parseCollected(
    JSON.stringify({
      strataprox: 'collector',
      version: 1,
      collectedAt: at,
      system: { hostname: host, fqdn: host },
      network: { nics: [{ name: 'eno1', speed: '1000', max: '1000', state: 'up', mac: '' }] },
      storage: {},
      proxmox: {},
      guests,
      cluster: {
        status: cluster
          ? [{ type: 'cluster', name: 'c' }, ...cluster.map((name) => ({ type: 'node', name }))]
          : null,
      },
    }),
  );
  if (!r.ok) throw new Error(r.error);
  return r.value;
};
const read = (...f: ServerFacts[]) => Object.fromEntries(f.map((x, i) => [String(i + 1), x]));
const all = (): LiveGuest[] => facts('pve1', RESOURCES).guests.list!;
const guest = (patch: Partial<Guest> = {}): Guest => ({
  ...newGuest(patch.kind ?? 'linux', []),
  ...patch,
});

const ADD_TAG = `pct set 200 --tags "$(pct config 200 | sed -n 's/^tags: //p');strataprox"`;

describe('guests read from the servers', () => {
  it('lists VMs and containers without templates, with tags safe for a command', () => {
    expect(all()).toEqual([
      {
        id: 100,
        type: 'vm',
        name: 'web',
        node: 'pve1',
        running: true,
        cores: 2,
        memoryGb: 4,
        diskGb: 32,
        tags: ['prod', 'strataprox'],
        pool: '',
      },
      {
        id: 200,
        type: 'container',
        name: 'media',
        node: 'pve2',
        running: false,
        cores: 2,
        memoryGb: 0.5,
        diskGb: 7.8,
        tags: ['a'],
        pool: 'home',
      },
    ]);
  });

  it('tells no answer from no guests', () => {
    expect(facts('pve1', null).guests.list).toBeNull();
    expect(facts('pve1', []).guests.list).toEqual([]);
    expect(liveGuests(read(facts('pve1', null)), 1)).toBeNull();
  });

  it('takes the newest read of a cluster, and each server without one', () => {
    const nodes = ['pve1', 'pve2'];
    const old = facts('pve1', RESOURCES, '2026-12-19T10:00:00Z', nodes);
    const fresh = facts('pve2', RESOURCES.slice(1), '2026-12-19T11:00:00Z', nodes);
    const cluster = liveGuests(read(old, fresh), 2)!;
    expect(cluster.guests.map((g) => g.id)).toEqual([200]);
    expect(cluster).toMatchObject({ readAt: '2026-12-19T11:00:00Z', complete: true });
    const alone = liveGuests(
      read(facts('pve1', RESOURCES.slice(0, 1)), facts('pve2', RESOURCES.slice(1))),
      3,
    )!;
    expect(alone.guests.map((g) => g.id).sort()).toEqual([100, 200]);
    expect(alone.complete).toBe(false);
  });
});

describe('comparison with the project', () => {
  it('finds a guest as planned', () => {
    expect(checkGuest(guest({ name: 'web' }), all())).toMatchObject({
      state: 'created',
      differences: [],
      tagCommand: null,
    });
  });

  it('forgives the few percent a container file system takes', () => {
    const media = guest({ kind: 'container', name: 'media', memoryGb: 0.5, pool: 'home' });
    const r = checkGuest(media, all());
    expect(r.state).toBe('created');
    // The other tags stay.
    // `--tags` replaces the list: the command reads the tags there are at that moment.
    expect(r.tagCommand).toBe(ADD_TAG);
  });

  it('names each difference, in both languages', () => {
    const g = guest({ name: 'shop', cores: 4, memoryGb: 8, diskGb: 64, pool: 'x' });
    for (const locale of ['en', 'de'] as const) {
      const r = checkGuest(g, all(), locale);
      expect(r.state).toBe('different');
      expect(r.differences).toHaveLength(5);
    }
  });

  it('does not compare another kind of guest under the same ID', () => {
    const r = checkGuest(guest({ kind: 'container', id: 100 }), all());
    expect(r).toMatchObject({ state: 'different', tagCommand: null });
    expect(r.differences).toHaveLength(1);
  });

  it('reports a guest that is not there', () => {
    expect(checkGuest(guest({ id: 555 }), all()).state).toBe('missing');
  });

  it('takes unknown guests over as they are', () => {
    const unknown = unknownGuests([guest({ id: 100 })], all());
    expect(unknown.map((g) => g.id)).toEqual([200]);
    for (const live of [...all(), { ...all()[0]!, name: 'VM 100', cores: 0, pool: 'a/b' }]) {
      const g = adoptGuest(live);
      expect(GuestSchema.parse(g)).toEqual(g);
      expect(g.adopted).toBe(true);
    }
    expect(checkGuest(adoptGuest(all()[1]!), all()).differences).toEqual([]);
  });
});

describe('commands for an existing guest', () => {
  const run = (g: Guest, live = all()) => changeCommands(g, checkGuest(g, live));

  it('has nothing to say about a guest as planned, a missing one or another kind', () => {
    expect(run(guest({ name: 'web' }))).toEqual({ code: '', notes: [] });
    expect(run(guest({ id: 555 }))).toEqual({ code: '', notes: [] });
    expect(run(guest({ kind: 'container', id: 100 }))).toEqual({ code: '', notes: [] });
  });

  it('changes a VM to what the project says', () => {
    const { code, notes } = run(
      guest({ name: 'shop', cores: 4, memoryGb: 8, diskGb: 64, pool: 'prod' }),
    );
    expect(code).toContain('qm set 100 --name shop --sockets 1 --cores 4 --memory 8192');
    expect(code).toContain('qm disk resize 100 scsi0 64G');
    expect(code).toContain('pveum pool modify prod --vms 100');
    expect(code).not.toContain('--tags');
    expect(notes.join()).toContain('web');
  });

  it('changes a container, its pool and its tag', () => {
    const { code } = run(
      guest({ kind: 'container', name: 'media', memoryGb: 2, diskGb: 16, pool: 'new' }),
    );
    expect(code.split('\n')).toEqual([
      'pct set 200 --memory 2048',
      'pct resize 200 rootfs 16G',
      'pveum pool modify home --vms 200 --delete 1',
      expect.stringContaining('|| pveum pool add new'),
      'pveum pool modify new --vms 200',
      ADD_TAG,
    ]);
  });

  it('never shrinks a disk', () => {
    const { code, notes } = run(guest({ name: 'web', diskGb: 16 }));
    expect(code).toBe('');
    expect(notes).toHaveLength(1);
  });

  it('never puts a pool name from a file into a command unchecked', () => {
    const live = all().map((g) => ({ ...g, pool: 'x; reboot' }));
    expect(run(guest({ name: 'web' }), live).code).not.toContain('reboot');
  });
});

it('keeps the names of real guests out of links that share only the servers', async () => {
  const p = { ...createDefaultProject(), servers: read(facts('pve1', RESOURCES)) };
  const listOf = async (guests: boolean) => {
    const r = await decodeShare(await encodeShare(p, { servers: true, guests }));
    return r.ok ? r.project.servers['1']!.guests.list : undefined;
  };
  expect(await listOf(false)).toBeNull();
  expect(await listOf(true)).toHaveLength(2);
});

describe('guests by server', () => {
  it('counts them where a read tells, and says nothing about other servers', () => {
    const c = createDefaultProject().config;
    c.cluster.nodeCount = 3;
    const one = { '1': facts('pve1', RESOURCES, undefined, ['pve1', 'pve2']) };
    expect(guestsByServer(c, one)).toEqual({ 1: { on: 1, all: 1 }, 2: { on: 0, all: 1 } });
    expect(guestsByServer(c, {})).toEqual({});
    expect(guestsByServer(c, { '1': { ...one['1'], outdated: true } })).toEqual({});
  });
});

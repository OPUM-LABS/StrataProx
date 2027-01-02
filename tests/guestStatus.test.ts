// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { parseCollected } from '../src/engine/collector.ts';
import { adoptGuest } from '../src/engine/guestCompare.ts';
import { guestGuide, guideItems } from '../src/engine/guestGuide.ts';
import { copyGuest, newGuest } from '../src/engine/guestList.ts';
import {
  GUEST_VIEW,
  guestRows,
  guestStatus,
  planAgain,
  takeLiveValues,
  type GuestView,
} from '../src/engine/guestStatus.ts';
import { createDefaultConfig } from '../src/model/defaults.ts';
import type { Guest } from '../src/model/guests.ts';
import type { LiveGuest, ServerFacts } from '../src/model/serverFacts.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const guest = (id: number, patch: Partial<Guest> = {}): Guest => ({
  ...newGuest('linux', []),
  id,
  name: `vm-${id}`,
  cores: 2,
  memoryGb: 8,
  diskGb: 100,
  ...patch,
});
const real = (id: number, patch: Partial<LiveGuest> = {}): LiveGuest => ({
  id,
  type: 'vm',
  name: `vm-${id}`,
  node: 'pve1',
  running: true,
  cores: 2,
  memoryGb: 8,
  diskGb: 100,
  tags: [],
  pool: '',
  ...patch,
});
const read = (complete: boolean, ...guests: LiveGuest[]) => ({ guests, complete, readAt: '' });
const facts = (guests: LiveGuest[], patch: Partial<ServerFacts> = {}): ServerFacts => {
  const r = parseCollected(
    JSON.stringify({
      strataprox: 'collector',
      version: 1,
      collectedAt: '2026-12-01T10:00:00Z',
      system: { hostname: 'pve1', fqdn: 'pve1' },
      network: { nics: [{ name: 'eno1', speed: '1000', max: '1000', state: 'up', mac: '' }] },
      storage: {},
      proxmox: {},
      cluster: {
        status: [
          { type: 'cluster', name: 'c' },
          ...['pve1', 'pve2', 'pve3'].map((name) => ({ type: 'node', name })),
        ],
      },
    }),
  );
  if (!r.ok) throw new Error(r.error);
  return {
    ...r.value,
    pveVersion: '9.1',
    guests: { ...r.value.guests, list: guests },
    ...patch,
  };
};
const memory = () => {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
};
const status = (g: Guest, live: ReturnType<typeof read> | null) => guestStatus(g, live).status;

describe('where a guest stands', () => {
  it('goes from an idea to a guest that matches', () => {
    expect(status(guest(100, { draft: true }), null)).toBe('draft');
    expect(status(guest(100), null)).toBe('planned');
    expect(status(guest(100), read(true))).toBe('planned');
    expect(status(guest(100), read(true, real(100)))).toBe('matches');
    expect(status(guest(100, { cores: 4 }), read(true, real(100)))).toBe('different');
  });

  it('asks for the details of a guest that was taken over only when it is made anew', () => {
    const g = adoptGuest(real(100));
    // It runs as it is: nothing about it is missing.
    expect(status(g, read(true, real(100)))).toBe('matches');
    expect(status(copyGuest(g, [], [100]), read(true, real(100)))).toBe('incomplete');
  });

  it('tells a deleted guest from a planned one, once all servers were read', () => {
    for (const g of [guest(100, { seen: true }), guest(100, { adopted: true })]) {
      expect(status(g, read(true))).toBe('gone');
      expect(status(g, read(false))).toBe('unread');
    }
    expect(status(planAgain(guest(100, { seen: true })), read(true))).toBe('planned');
  });

  it('never calls the copy of a guest deleted', () => {
    const copy = copyGuest(adoptGuest(real(100)), [], [100]);
    expect(status(copy, read(true, real(100)))).toBe('incomplete');
    expect(status(copyGuest(guest(100, { seen: true }), []), read(true))).toBe('planned');
  });

  it('takes the values of the server over and keeps the rest', () => {
    const g = guest(100, { cores: 8, purpose: 'web', storage: 'nas' });
    const next = takeLiveValues(g, real(100, { diskGb: 0, pool: 'prod' }));
    expect(next).toMatchObject({ cores: 2, pool: 'prod', diskGb: 100, purpose: 'web' });
    expect(status(next, read(true, real(100, { pool: 'prod' })))).toBe('matches');
  });
});

describe('a project remembers the guests it saw', () => {
  const open = () => createProjectStore(memory());
  const statusIn = (store: ReturnType<typeof open>, live: ReturnType<typeof read>) =>
    status(store.getState().guests[0]!, live);

  it('so one deleted on the server is noticed at the next read', () => {
    const store = open();
    store.getState().saveGuest(guest(100));
    store.getState().storeServer(1, facts([real(100)]));
    expect(store.getState().guests[0]!.seen).toBe(true);
    store.getState().storeServer(1, facts([]));
    expect(statusIn(store, read(true))).toBe('gone');
    expect(store.getState().config.cluster.compute.plannedRamGb).toBe(0);
    store.getState().saveGuest(planAgain(store.getState().guests[0]!));
    expect(statusIn(store, read(true))).toBe('planned');
    expect(store.getState().config.cluster.compute.plannedRamGb).toBe(8);
  });

  it('also from a read stored before it remembered anything', () => {
    const store = open();
    store.setState({ servers: { '1': facts([real(100)]) }, guests: [guest(100)] });
    store.getState().storeServer(1, facts([]));
    expect(statusIn(store, read(true))).toBe('gone');
  });

  it('but not a guest of another kind under the same ID', () => {
    const store = open();
    store.getState().saveGuest(guest(100));
    store.getState().storeServer(1, facts([real(100, { type: 'container' })]));
    expect(store.getState().guests[0]!.seen).toBeUndefined();
  });

  it('and plans all of them again when every server is installed anew', () => {
    const store = open();
    store.getState().saveGuest(guest(100));
    store.getState().storeServer(1, facts([real(100)]));
    store.getState().setOutdated([1], true);
    expect(statusIn(store, read(true))).toBe('planned');
    store.getState().setOutdated([1], false);
    expect(store.getState().guests[0]!.seen).toBe(true);
  });
});

describe('the list', () => {
  const rows = [
    guest(100, { name: 'web-10', cores: 8 }),
    guest(101, { name: 'web-9', address: '192.0.2.7/24', memoryGb: 2 }),
    guest(200, { name: 'dns', kind: 'container', purpose: 'Name server', draft: true }),
  ].map((g) => ({
    guest: g,
    ...guestStatus(g, null),
    system: g.kind === 'container' ? 'Alpine Linux 3.24' : 'Debian 13',
  }));
  const ids = (view: Partial<GuestView>) =>
    guestRows(rows, { ...GUEST_VIEW, ...view }).map((r) => r.guest.id);

  it('finds by every word, in name, ID, address and purpose', () => {
    expect(ids({ search: 'web' })).toEqual([100, 101]);
    expect(ids({ search: 'web 192.0.2' })).toEqual([101]);
    expect(ids({ search: ' SERVER ' })).toEqual([200]);
    expect(ids({ search: 'debian web-9' })).toEqual([101]);
    expect(ids({ search: 'nothing' })).toEqual([]);
  });

  it('filters by state and kind', () => {
    expect(ids({ status: 'planned' })).toEqual([100, 101]);
    expect(ids({ kind: 'container' })).toEqual([200]);
    expect(ids({ kind: 'vm', status: 'draft' })).toEqual([]);
  });

  it('sorts names as people count, and both ways', () => {
    expect(ids({ sort: 'name' })).toEqual([200, 101, 100]);
    expect(ids({ sort: 'cores', down: true })).toEqual([100, 101, 200]);
    expect(ids({ sort: 'memory' })).toEqual([101, 100, 200]);
    expect(ids({ down: true })).toEqual([200, 101, 100]);
  });
});

it('gives each guest only the tips that matter for it', () => {
  const guide = guestGuide(createDefaultConfig(new Date(0)));
  const tips = (g: Guest) => guideItems(guide, g).map((i) => i.id);
  const vm = tips(guest(100));
  expect(vm).toContain('agent');
  for (const id of ['tpm', 'unprivileged', 'privileged', 'bindBackup'])
    expect(vm).not.toContain(id);
  expect(tips(guest(100, { kind: 'windows' }))).toContain('tpm');
  const container = guest(200, { kind: 'container' });
  expect(tips(container)).not.toContain('emulated');
  expect(tips(container)).not.toContain('nested');
  const folder = { host: '/mnt/media', guest: '/mnt/media', nested: true };
  expect(tips({ ...container, folders: [folder] })).toContain('nested');
});

import { describe, expect, it } from 'vitest';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { createProjectLibrary, LIBRARY_KEY, projectKey } from '../src/store/projectLibrary.ts';
import { SERVER_STATES, serverState } from '../src/lib/serverState.ts';
import { isHomelab } from '../src/model/derive.ts';
import { isEmptyProject, namedProject, newProject } from '../src/store/newProject.ts';
import { createProjectStore, pickProjectData, STORAGE_KEY } from '../src/store/projectStore.ts';

const NOW = new Date('2026-12-18T12:00:00Z');

/** In-memory storage that can list its keys and be told to fail when full. */
function memory(initial: Record<string, string> = {}) {
  const data: Record<string, string> = { ...initial };
  let full = false;
  return {
    data,
    fill: (v: boolean) => void (full = v),
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new Error('QuotaExceededError');
      data[k] = v;
    },
    removeItem: (k: string) => void delete data[k],
    keys: () => Object.keys(data),
  };
}

function setup(initial: Record<string, string> = {}) {
  const storage = memory(initial);
  // As in life, an edit is later than what it is made to.
  let ms = 0;
  const store = createProjectStore(storage, () => new Date(NOW.getTime() + ++ms));
  let n = 0;
  const lib = createProjectLibrary(
    store,
    storage,
    () => `p${++n}`,
    () => NOW,
  );
  return { storage, store, lib };
}

describe('project library', () => {
  it('turns the single saved project into the first entry, without moving it', () => {
    const first = setup();
    first.store.getState().updateMeta({ name: 'Lab' });
    const saved = first.storage.data[STORAGE_KEY]!;
    // Start again with only that project saved (as before the list existed).
    const { lib, store } = setup({ [STORAGE_KEY]: saved });
    expect(store.getState().config.meta.name).toBe('Lab');
    expect(lib.list().map((p) => [p.id, p.name])).toEqual([['p1', 'Lab']]);
    expect(lib.getIndex().activeId).toBe('p1');
  });

  it('switches between projects without losing changes on either side', () => {
    const { lib, store } = setup();
    store.getState().updateMeta({ name: 'A' });
    expect(lib.create().ok).toBe(true);
    store.getState().updateMeta({ name: 'B' });
    store.getState().updateCluster({ nodeCount: 5 });
    expect(lib.switchTo('p1').ok).toBe(true);
    expect(store.getState().config.meta.name).toBe('A');
    store.getState().updateCluster({ nodeCount: 4 });
    expect(lib.switchTo('p2').ok).toBe(true);
    expect(store.getState().config.meta.name).toBe('B');
    expect(store.getState().config.cluster.nodeCount).toBe(5);
    expect(lib.switchTo('p1').ok).toBe(true);
    expect(store.getState().config.cluster.nodeCount).toBe(4);
    expect(lib.list().map((p) => p.name)).toEqual(['A', 'B']);
  });

  it('keeps ticks, accepted risks and read servers with each project', () => {
    const { lib, store } = setup();
    store.getState().setChecklistStep('prepare.firmware', true);
    lib.create();
    expect(store.getState().checklistState).toEqual({});
    lib.switchTo('p1');
    expect(store.getState().checklistState).toEqual({ 'prepare.firmware': true });
  });

  it('changes nothing when the open project cannot be saved', () => {
    const { lib, store, storage } = setup();
    store.getState().updateMeta({ name: 'A' });
    lib.create();
    store.getState().updateMeta({ name: 'B' });
    storage.fill(true);
    const r = lib.switchTo('p1');
    expect(r).toEqual({ ok: false, error: 'QuotaExceededError' });
    expect(store.getState().config.meta.name).toBe('B');
    expect(lib.getIndex().activeId).toBe('p2');
  });

  it('changes nothing when the other project is damaged', () => {
    const { lib, store, storage } = setup();
    lib.create();
    store.getState().updateMeta({ name: 'B' });
    storage.data[projectKey('p1')] = '{"app":"strataprox","schemaVersion":1,"project":{}}';
    expect(lib.switchTo('p1').ok).toBe(false);
    expect(store.getState().config.meta.name).toBe('B');
    expect(lib.getIndex().activeId).toBe('p2');
  });

  it('duplicates the open project as a variant with its own name', () => {
    const { lib, store } = setup();
    store.getState().loadProject(SAMPLES[0]!.build(NOW));
    store.getState().setChecklistStep('x', true);
    expect(lib.duplicate('Variant B').ok).toBe(true);
    expect(store.getState().config.meta.name).toBe('Variant B');
    expect(store.getState().checklistState).toEqual({ x: true });
    store.getState().updateCluster({ nodeCount: 5 });
    expect(lib.read('p1')!.config.cluster.nodeCount).toBe(
      SAMPLES[0]!.build(NOW).config.cluster.nodeCount,
    );
    expect(lib.read('p2')!.config.cluster.nodeCount).toBe(5);
  });

  it('adds an import as a new project and keeps the open one', () => {
    const { lib, store } = setup();
    store.getState().updateMeta({ name: 'Mine' });
    const imported = createDefaultProject(NOW);
    imported.config.meta.name = 'Imported';
    lib.add(imported);
    expect(store.getState().config.meta.name).toBe('Imported');
    expect(lib.read('p1')!.config.meta.name).toBe('Mine');
  });

  it('renames and deletes, never the last project', () => {
    const { lib, store, storage } = setup();
    expect(lib.remove('p1').ok).toBe(false);
    store.getState().updateCluster({ nodeCount: 5 });
    lib.create();
    expect(lib.rename('p1', 'Old').ok).toBe(true);
    expect(lib.read('p1')!.config.meta.name).toBe('Old');
    lib.rename('p2', 'Open');
    expect(store.getState().config.meta.name).toBe('Open');
    // Deleting the open project opens the other one first.
    expect(lib.remove('p2').ok).toBe(true);
    expect(store.getState().config.meta.name).toBe('Old');
    expect(lib.list().map((p) => p.id)).toEqual(['p1']);
    expect(storage.data[projectKey('p2')]).toBeUndefined();
  });

  it('gives every new project a name of its own', () => {
    const { lib, store } = setup();
    store.getState().updateCluster({ nodeCount: 5 });
    lib.create();
    lib.create();
    const [first, ...others] = lib.list().map((p) => p.name);
    expect(others).toEqual([`${first} 2`, `${first} 3`]);
  });

  it('lets the empty project nobody made go, but never one with work in it', () => {
    const { lib, store, storage } = setup();
    lib.create();
    expect(lib.list().map((p) => p.id)).toEqual(['p2']);
    expect(storage.data[projectKey('p1')]).toBeUndefined();
    // The last one is deleted: an empty one stands in, and goes with the next.
    expect(lib.drop('p2').ok).toBe(true);
    expect(lib.list()).toMatchObject([{ id: 'p3', standsIn: true }]);
    store.getState().setChecklistStep('prepare.firmware', true);
    lib.create();
    expect(lib.list().map((p) => p.id)).toEqual(['p3', 'p4']);
    expect(lib.list()[0]).not.toHaveProperty('standsIn');
  });
  it('saves again by itself once there is room', () => {
    const { lib, store, storage } = setup();
    store.getState().updateMeta({ name: 'A' });
    lib.create();
    storage.fill(true);
    store.getState().updateMeta({ name: 'Typed while full' });
    expect(storage.data[STORAGE_KEY]).not.toContain('Typed while full');
    // A deleted project makes room.
    const { removeItem } = storage;
    storage.removeItem = (k: string) => {
      removeItem(k);
      storage.fill(false);
    };
    const { setItem } = storage;
    storage.setItem = (k: string, v: string) => (k === LIBRARY_KEY ? void (storage.data[k] = v) : setItem(k, v)); // prettier-ignore
    expect(lib.remove('p1').ok).toBe(true);
    expect(storage.data[STORAGE_KEY]).toContain('Typed while full');
  });
  it('copies a project that is not open, without opening the copy', () => {
    const { lib, store } = setup();
    store.getState().updateCluster({ nodeCount: 5 });
    lib.create();
    expect(lib.copy('p1', 'Variant').ok).toBe(true);
    expect(lib.getIndex().activeId).toBe('p2');
    expect(lib.read('p3')!.config).toMatchObject({
      meta: { name: 'Variant' },
      cluster: { nodeCount: 5 },
    });
    expect(lib.copy('gone', 'x').ok).toBe(false);
  });

  it('lets the last project go on the Projects page: an empty one takes its place', () => {
    const { lib, store } = setup();
    store.getState().updateMeta({ name: 'Mine' });
    expect(lib.drop('p1').ok).toBe(true);
    expect(lib.list().map((p) => [p.id, p.name])).toEqual([['p2', 'New Proxmox VE project']]);
  });

  it('puts the first real project in the place of the empty one, and never replaces another', () => {
    const { lib, store } = setup();
    expect(lib.freeName('New Proxmox VE project')).toBe('New Proxmox VE project');
    const sample = () => SAMPLES[0]!.build(NOW);
    expect(lib.begin(sample()).ok).toBe(true);
    expect(lib.list().map((p) => p.id)).toEqual(['p1']);
    // A sample nobody has changed yet was chosen all the same.
    const answers = { name: 'Mine', purpose: 'homelab', servers: 'installed' } as const;
    expect(lib.begin(namedProject(answers, NOW)).ok).toBe(true);
    const { config } = store.getState();
    expect(config.meta).toMatchObject({ name: 'Mine', mode: 'existing', purpose: 'homelab' });
    // As the first step of the design shows it, whatever was answered.
    for (const servers of SERVER_STATES)
      for (const purpose of ['production', 'homelab'] as const) {
        const c = namedProject({ name: 'Mine', purpose, servers }, NOW).config;
        expect([serverState(c), isHomelab(c)]).toEqual([servers, purpose === 'homelab']);
      }
    expect(lib.freeName(sample().config.meta.name)).toBe(`${sample().config.meta.name} 2`);
    // Named on the start page: it stays too, though it is still at its defaults.
    expect(lib.begin(sample()).ok).toBe(true);
    expect(lib.list()).toHaveLength(3);
  });

  it('calls only a project empty that nobody put anything into', () => {
    const { store } = setup();
    expect(isEmptyProject(pickProjectData(store.getState()))).toBe(true);
    expect(isEmptyProject(newProject(NOW))).toBe(true);
    expect(isEmptyProject(SAMPLES[0]!.build(NOW))).toBe(false);
    store.getState().updateCluster({ nodeCount: 4 });
    expect(isEmptyProject(pickProjectData(store.getState()))).toBe(false);
  });

  it('rebuilds a broken index from the saved projects', () => {
    const { lib, storage, store } = setup();
    store.getState().updateCluster({ nodeCount: 5 });
    lib.create();
    storage.data[LIBRARY_KEY] = 'not json';
    const again = createProjectLibrary(
      createProjectStore(storage, () => NOW),
      storage,
      () => 'new',
      () => NOW,
    );
    expect(
      again
        .list()
        .map((p) => p.id)
        .sort(),
    ).toEqual(['new', 'p1', 'p2']);
    // The open project gets a new entry; both saved copies stay listed, none overwritten.
    expect(again.getIndex().activeId).toBe('new');
  });

  it('keeps two tabs from overwriting each other', async () => {
    const storage = memory();
    let n = 0;
    const id = () => `p${++n}`;
    // Two tabs: each its own store and library over the same storage.
    const storeA = createProjectStore(storage, () => NOW);
    const tabA = createProjectLibrary(storeA, storage, id, () => NOW);
    storeA.getState().updateCluster({ nodeCount: 4 });
    storeA.getState().updateMeta({ name: 'X' });
    const storeB = createProjectStore(storage, () => NOW);
    const tabB = createProjectLibrary(storeB, storage, id, () => NOW);
    expect(tabB.getIndex()).toEqual(tabA.getIndex());

    // Tab A opens a new project Y; the browser tells tab B.
    tabA.create();
    storeA.getState().updateMeta({ name: 'Y' });
    tabB.externalChange(LIBRARY_KEY);
    tabB.externalChange(STORAGE_KEY);
    await Promise.resolve();
    expect(tabB.getIndex().activeId).toBe('p2');
    expect(storeB.getState().config.meta.name).toBe('Y');

    // An edit in tab B now goes to Y, and X is untouched.
    storeB.getState().updateCluster({ nodeCount: 5 });
    tabA.externalChange(STORAGE_KEY);
    await Promise.resolve();
    expect(storeA.getState().config.cluster.nodeCount).toBe(5);
    expect(tabA.read('p1')!.config.meta.name).toBe('X');
    expect(tabA.read('p1')!.config.cluster.nodeCount).not.toBe(5);
  });

  it('keeps the state before a change as its own project when the change is finished', () => {
    const { lib, store } = setup();
    store.getState().updateMeta({ name: 'Lab' });
    store.getState().startChange('Add pve4');
    store.getState().updateCluster({ nodeCount: 4 });
    store.getState().setChecklistStep('change.before.backup', true);
    store.getState().setChecklistStep('cluster.create', true);
    expect(lib.finishChange('Lab (before Add pve4)')).toEqual({ ok: true });

    const s = store.getState();
    expect(s.change).toBeUndefined();
    expect(s.config.cluster.nodeCount).toBe(4);
    expect(s.checklistState).toEqual({ 'cluster.create': true });
    const list = lib.list();
    expect(list.map((p) => p.name)).toEqual(['Lab', 'Lab (before Add pve4)']);
    const kept = lib.read(list[1]!.id)!;
    expect(kept.config.cluster.nodeCount).toBe(3);
    expect(kept.change).toBeUndefined();
    expect(lib.getIndex().activeId).toBe(list[0]!.id);
    expect(lib.finishChange('x')).toEqual({ ok: false, error: 'No change is open' });
  });
});

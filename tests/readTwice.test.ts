// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Projects } from '../service/projects.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import type { StoredProject } from '../src/lib/serviceTypes.ts';
import { createProjectLibrary } from '../src/store/projectLibrary.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { createProjectSync, type ProjectApi } from '../src/store/projectSync.ts';

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** StrataProx puts a read into the project itself, while the page is open and somebody works in it. */
async function opened() {
  const dir = mkdtempSync(join(tmpdir(), 'spx-twice-'));
  dirs.push(dir);
  const projects = new Projects(dir);
  const api: ProjectApi = {
    list: async () => projects.list(),
    get: async (id) => projects.get(id),
    revision: async (id, revision) => {
      try {
        return projects.revision(id, revision) as StoredProject;
      } catch {
        return null;
      }
    },
    save: async (id, base, text, tag) => projects.save(id, base, text, { tag }),
    restore: async (id, base, revision) => projects.restore(id, base, revision),
    undelete: async (key) => projects.undelete(key),
    remove: async (id, base) => projects.remove(id, base),
  };
  const data: Record<string, string> = {};
  const storage = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
    keys: () => Object.keys(data),
  };
  const store = createProjectStore(storage);
  const lib = createProjectLibrary(store, storage);
  const sync = createProjectSync({ library: lib, storage, api, variantName: (n) => `${n} (2)` });
  store.getState().updateMeta({ name: 'Harbour' });
  await sync.pass();
  sync.moveIn(sync.view().local[0]!);
  await sync.pass();
  const { id } = projects.list().projects[0]!;
  /** What the service does with a read: it ticks a task that the read shows as done. */
  const read = (task: string) => {
    const now = projects.get(id);
    const p = parseProjectFile(now.text);
    if (!p.ok) throw new Error('unreadable');
    const project = { ...p.project, checklistState: { ...p.project.checklistState, [task]: true } };
    projects.save(id, now.revision, serializeProject(project), { byRead: true });
  };
  /** A look that runs already is over before the next one: until nothing comes any more. */
  const settle = async () => {
    for (let i = 0; i < 4; i++) await sync.pass();
  };
  await settle();
  return { projects, store, lib, sync, read, settle };
}

describe('two reads right after each other', () => {
  it('take no tick away, and nobody else is said to have been there', async () => {
    const { store, lib, sync, read, settle } = await opened();
    read('operate.first');
    await settle();
    // The page is at the version of the first read when the second one is written.
    read('operate.second');
    store.getState().setChecklistStep('change.net.pve1', true);
    await settle();
    expect(lib.list().map((p) => p.name)).toEqual(['Harbour']);
    expect(store.getState().checklistState).toMatchObject({
      ...{ 'operate.first': true, 'operate.second': true, 'change.net.pve1': true },
    });
    expect(sync.view().notices).toEqual([]);
  });

  it('is still told about what another person changed', async () => {
    const { projects, store, sync, settle } = await opened();
    const now = projects.get(projects.list().projects[0]!.id);
    const p = parseProjectFile(now.text);
    if (!p.ok) throw new Error('unreadable');
    p.project.config.cluster.nodeCount = 5;
    projects.save(now.id, now.revision, serializeProject(p.project), { by: 'dana' });
    store.getState().setChecklistStep('change.net.pve1', true);
    await settle();
    expect(sync.view().notices.map((n) => [n.kind, n.by])).toEqual([['merged', 'dana']]);
  });
});

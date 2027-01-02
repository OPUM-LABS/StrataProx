// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectInfo } from '../src/lib/serviceTypes.ts';
import { customerForNew, mayCopy, setAccess, workFor, type Access } from '../src/store/access.ts';
import { createProjectLibrary } from '../src/store/projectLibrary.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { createProjectSync, type ProjectApi } from '../src/store/projectSync.ts';

/** A copy of one customer's project never goes to another one (found on 2026-12-30). */

const CLINIC = 'aaaaaaaaaaaa';
const DAIRY = 'bbbbbbbbbbbb';
const CUSTOMERS = (clinic: 'edit' | 'view' = 'edit'): Access['customers'] => [
  { id: 'own', name: '', right: 'edit' },
  { id: CLINIC, name: 'Clinic', right: clinic },
  { id: DAIRY, name: 'Dairy', right: 'edit' },
];

/** A browser and a service that keeps whose each project is. */
function browser(customers = CUSTOMERS()) {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    keys: () => [...data.keys()],
  };
  const kept = new Map<string, { info: ProjectInfo; text: string; customer: string }>();
  let version = 0;
  const api: ProjectApi = {
    list: () =>
      Promise.resolve({
        ...{ service: 's', version: String(version), deleted: [], customers },
        projects: [...kept.values()].map((k) => ({ ...k.info, customer: k.customer })),
        me: { name: 'nina', role: 'member' },
      }),
    get: (id) => Promise.resolve({ ...kept.get(id)!.info, text: kept.get(id)!.text }),
    save: (id, base, text, _tag, customer) => {
      version++;
      const now = kept.get(id);
      const revision = (base ?? 0) + 1;
      const { name } = (JSON.parse(text) as { project: { config: { meta: { name: string } } } })
        .project.config.meta;
      const info = { ...{ id, name, revision, savedAt: '2026-12-30T10:00:00Z' }, updatedAt: '' };
      kept.set(id, { info, text, customer: now?.customer ?? customer ?? 'nobody' });
      return Promise.resolve({ revision });
    },
    remove: (id) => (kept.delete(id), Promise.resolve({ ok: true as const })),
    restore: () => Promise.reject(new Error('not here')),
    undelete: () => Promise.reject(new Error('not here')),
  };
  let tick = Date.parse('2026-12-30T10:00:00Z');
  const now = () => new Date((tick += 1000));
  const store = createProjectStore(storage, now);
  const library = createProjectLibrary(store, storage, () => crypto.randomUUID(), now);
  const sync = createProjectSync({
    ...{ library, storage, api, variantName: (n: string) => `${n} (mine)` },
    onAccess: setAccess,
    customerForNew: () => customerForNew(library.getIndex().activeId),
  });
  /** A project of this customer, opened. */
  const make = async (customer: string, name: string) => {
    workFor(customer);
    library.create();
    store.getState().updateMeta({ name });
    workFor(null);
    await sync.pass();
    return library.getIndex().activeId;
  };
  const whose = (name: string) => [...kept.values()].find((k) => k.info.name === name)?.customer;
  return { library, store, sync, make, whose, customers };
}
afterEach(() => {
  workFor(null);
  setAccess({ customers: [], projects: {}, known: false });
});

describe('a copy', () => {
  it('stays with the customer, whichever project is open and whoever was chosen last', async () => {
    const b = browser();
    await b.sync.pass();
    const clinic = await b.make(CLINIC, 'Main building');
    await b.make(DAIRY, 'Production');
    expect(b.sync.view()).toMatchObject({ status: 'synced', problem: '' });
    expect(b.whose('Main building')).toBe(CLINIC);
    workFor(DAIRY);
    b.library.copy(clinic, 'Main building, variant');
    b.library.keep(b.library.read(clinic)!, clinic);
    await b.sync.pass();
    expect(b.whose('Main building, variant')).toBe(CLINIC);
    expect(b.library.list().filter((p) => p.customer === DAIRY)).toHaveLength(1);
  });

  it('is settled when it is made, not when it is sent', async () => {
    const b = browser();
    await b.sync.pass();
    const clinic = await b.make(CLINIC, 'Main building');
    const dairy = await b.make(DAIRY, 'Production');
    b.library.copy(clinic, 'Later');
    workFor('own');
    b.library.switchTo(dairy);
    await b.sync.pass();
    expect(b.whose('Later')).toBe(CLINIC);
  });

  it('stays in this browser where they may make none for the customer', async () => {
    const b = browser();
    await b.sync.pass();
    const clinic = await b.make(CLINIC, 'Main building');
    await b.make(DAIRY, 'Production');
    b.customers.splice(1, 1, { id: CLINIC, name: 'Clinic', right: 'view' });
    await b.sync.pass();
    expect(mayCopy(clinic)).toBe(false);
    b.library.copy(clinic, 'Mine');
    await b.sync.pass();
    expect(b.whose('Mine')).toBeUndefined();
    expect(b.sync.view().local).toHaveLength(1);
  });
});

describe('a new project', () => {
  it('is for the customer of the open one, unless somebody just chose another', async () => {
    const b = browser();
    await b.sync.pass();
    await b.make(DAIRY, 'Production');
    const clinic = await b.make(CLINIC, 'Main building');
    expect(customerForNew(clinic)).toBe(CLINIC);
    workFor(DAIRY);
    expect(customerForNew(clinic)).toBe(DAIRY);
  });
});

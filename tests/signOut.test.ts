// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Projects } from '../service/projects.ts';
import {
  FORGET,
  FORGET_IN_TAB,
  PROJECT_KEYS,
  STAYS,
  WAS_OPEN_KEY,
} from '../src/store/browserKeys.ts';
import { startPlace } from '../src/store/place.ts';
import { createProjectLibrary, projectKey } from '../src/store/projectLibrary.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import {
  createProjectSync,
  Offline,
  SignedOut,
  WAITS_KEY,
  type ProjectApi,
} from '../src/store/projectSync.ts';

const dirs: string[] = [];
afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })));

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'spx-signout-'));
  dirs.push(dir);
  const projects = new Projects(dir);
  const net = { down: false };
  const up = <T>(v: () => T): T => {
    if (net.down) throw new Offline();
    return v();
  };
  const api: ProjectApi = {
    list: async () => up(() => projects.list()),
    get: async (id) => up(() => projects.get(id)),
    revision: async (id, revision) => up(() => projects.revision(id, revision)),
    save: async (id, base, text, tag) =>
      up(() => {
        const r = projects.save(id, base, text, { tag });
        return 'conflict' in r ? { conflict: r.conflict } : r;
      }),
    remove: async (id, base) => up(() => projects.remove(id, base)),
    restore: async (id, base, revision) => up(() => projects.restore(id, base, revision)),
    undelete: async (key) => up(() => projects.undelete(key)),
  };
  return { projects, net, api };
}
/** A browser; with `data` of another one, the same browser after the page was loaded again. */
function browser(
  api: ProjectApi,
  data: Record<string, string> = {},
  was: string | null = null,
  page: { self?: string; onStranger?: () => void; changedHands?: () => boolean; tellTabs?: () => Promise<void>; customerForNew?: () => string } = {}, // prettier-ignore
) {
  const storage = {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
    keys: () => Object.keys(data),
  };
  let tick = Date.parse('2027-01-01T12:00:00Z');
  const now = () => new Date((tick += 1000));
  const store = createProjectStore(storage, now);
  const lib = createProjectLibrary(store, storage, () => crypto.randomUUID(), now);
  const sync = createProjectSync({ library: lib, storage, api, variantName: (n) => `${n} (here)`, wasOpen: () => [was, (was = null)][0]!, ...page }); // prettier-ignore
  return { data, store, lib, sync };
}
/** Two projects the service has, both also in this browser; “Second” is open. */
async function two() {
  const s = setup();
  const a = browser(s.api);
  a.store.getState().updateMeta({ name: 'First' });
  await a.sync.pass();
  a.sync.moveIn(a.sync.view().local[0]!);
  await a.sync.pass();
  a.lib.create();
  a.store.getState().updateMeta({ name: 'Second' });
  await a.sync.pass();
  await a.sync.pass();
  return { ...s, a };
}
const text = (b: { data: Record<string, string> }) => JSON.stringify(b.data);

describe('signing out', () => {
  it.each(['First', 'Second'])(
    'takes every project out of the browser, and %s is open again afterwards',
    async (name) => {
      const { projects, api, a } = await two();
      const open = a.lib.list().find((p) => p.name === name)!.id;
      a.lib.switchTo(open);
      const leaving = await a.sync.leaving();
      expect([leaving.reached, leaving.stays()]).toEqual([true, []]);
      expect(leaving.forget()).toEqual([]);
      expect(a.data).toEqual({});
      expect(projects.list().projects).toHaveLength(2);
      expect(projects.list().deleted).toEqual([]);

      const b = browser(api, a.data, open);
      await b.sync.pass();
      expect(b.lib.list().map((p) => p.name).sort()).toEqual(['First', 'Second']); // prettier-ignore
      expect(b.store.getState().config.meta.name).toBe(name);
      expect(b.sync.view().notices).toEqual([]);
      expect(projects.list().projects).toHaveLength(2);
    },
  );

  it('sends what was typed a moment before', async () => {
    const { projects, a } = await two();
    a.store.getState().updateCluster({ nodeCount: 7 });
    const leaving = await a.sync.leaving();
    expect(leaving.forget()).toEqual([]);
    const all = projects.list().projects.map((p) => projects.get(p.id).text);
    expect(all.some((x) => /"nodeCount":\s*7/.test(x))).toBe(true);
  });

  it('takes nothing away that StrataProx may not have', async () => {
    const { net, a } = await two();
    a.store.getState().updateCluster({ nodeCount: 7 });
    net.down = true;
    const kept = () => Object.entries(a.data).filter(([k]) => k.startsWith('strataprox:projects'));
    const before = kept();
    const leaving = await a.sync.leaving();
    expect(leaving.reached).toBe(false);
    expect(leaving.stays().sort()).toEqual(['First', 'Second']);
    expect(kept()).toEqual(before);
  });

  it('keeps a project that is only here, and edits made at the last moment', async () => {
    const { projects, api, a } = await two();
    a.lib.keep({ ...a.lib.read(a.lib.getIndex().activeId)! }, a.lib.getIndex().activeId);
    await a.sync.pass();
    const leaving = await a.sync.leaving();
    a.store.getState().updateCluster({ nodeCount: 9 });
    expect(leaving.forget()).toEqual(['Second']);
    expect(text(a)).not.toContain('\\"First\\"');
    // Signed in again, the edit is sent; nothing is there twice.
    const b = browser(api, a.data);
    await b.sync.pass();
    await b.sync.pass();
    const open = projects.list().projects.find((p) => /"nodeCount":\s*9/.test(projects.get(p.id).text)); // prettier-ignore
    expect(open?.name).toBe('Second');
    expect(b.lib.list().map((p) => p.name)).toContain('First');
    // The tab that comes second finds them fetched already, and its own by the number it kept.
    const first = b.lib.list().find((p) => p.name === 'First')!.id;
    const session = { getItem: (k: string) => (k === WAS_OPEN_KEY ? first : null), setItem() {}, removeItem() {} }; // prettier-ignore
    const storage = { getItem: (k: string) => b.data[k] ?? null, setItem() {}, removeItem() {} };
    expect(startPlace(storage, session)).toBe(first);
    expect(projects.list().projects).toHaveLength(3);
  });

  it('writes nothing any more afterwards, here and in another tab', async () => {
    const { a } = await two();
    (await a.sync.leaving()).forget();
    a.store.getState().updateCluster({ nodeCount: 4 });
    a.lib.externalChange(null);
    a.lib.externalChange(projectKey(a.lib.getIndex().activeId));
    await a.sync.pass();
    expect(a.data).toEqual({});

    const other = (await two()).a;
    other.sync.close();
    for (const k of Object.keys(other.data)) delete other.data[k];
    other.lib.externalChange(null);
    other.store.getState().updateCluster({ nodeCount: 4 });
    expect(other.data).toEqual({});
  });

  it('knows every name under which the browser keeps something', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const path = join(dir, f);
        return statSync(path).isDirectory()
          ? files(path)
          : /(?<!test)\.tsx?$/.test(f)
            ? [path]
            : [];
      });
    const known = [...PROJECT_KEYS, ...FORGET, ...FORGET_IN_TAB, ...STAYS];
    const used = files('src').flatMap(
      (f) =>
      [...readFileSync(f, 'utf8').matchAll(/(?:\$\{STORAGE_PREFIX\}|'strataprox):([a-z-]+)/g)].map((m) => `strataprox:${m[1]}`), // prettier-ignore
    );
    expect(used.length).toBeGreaterThan(20);
    expect([...new Set(used)].filter((k) => !known.includes(k))).toEqual([]);
  });
});

describe('somebody else at the same browser', () => {
  /** The same service, for whoever is signed in. */
  const as = (api: ProjectApi, name: string): ProjectApi => ({
    ...api,
    list: async () => ({ ...(await api.list()), me: { name, role: 'admin' } as never, customers: [{ id: 'own', name: 'Our own', right: 'edit' }] as never }), // prettier-ignore
  });
  it('sees nothing of an edit that was not sent, and its owner gets it back', async () => {
    const { projects, net, api, a } = await two();
    const ruben = browser(as(api, 'ruben'), a.data);
    await ruben.sync.pass();
    net.down = true;
    ruben.store.getState().updateCluster({ nodeCount: 7 });
    await ruben.sync.pass();
    net.down = false;
    // The login has run out; Anna signs in, looks, and signs out.
    const anna = browser(as(api, 'anna'), a.data);
    await anna.sync.pass();
    expect(anna.sync.view().notices.map((n) => [n.kind, n.name, n.variant])).toEqual([['waits', 'ruben', '1']]); // prettier-ignore
    expect(anna.lib.list().every((p) => anna.lib.read(p.id)!.config.cluster.nodeCount !== 7)).toBe(true); // prettier-ignore
    (await anna.sync.leaving()).forget();
    expect(Object.keys(a.data)).toEqual([WAITS_KEY]);

    const back = browser(as(api, 'ruben'), a.data);
    await back.sync.pass();
    await back.sync.pass();
    const sent = projects.list().projects.filter((p) => /"nodeCount":\s*7/.test(projects.get(p.id).text)); // prettier-ignore
    expect(sent.map((p) => p.name)).toEqual(['Second']);
    expect(projects.list().projects).toHaveLength(2);
    expect(a.data[WAITS_KEY]).toBeUndefined();
  });

  it('lets the other tab go first, which is no longer theirs', async () => {
    const { api, a } = await two();
    const ruben = browser(as(api, 'ruben'), a.data, null, { self: 'ruben' });
    await ruben.sync.pass();
    // Anna signs in next door: the page of Ruben finds out with its next look, and touches nothing.
    let gone = 0;
    const left = browser(as(api, 'anna'), a.data, null, { self: 'ruben', onStranger: () => gone++ }); // prettier-ignore
    const before = JSON.stringify(a.data);
    await left.sync.pass();
    left.store.getState().updateCluster({ nodeCount: 9 });
    expect(gone).toBe(1);
    expect(JSON.stringify(a.data)).toBe(before);
    expect(left.sync.view().notices).toEqual([]);
    // The tab of Anna tells the others before it takes the first copy away.
    let seen = -1;
    const anna = browser(as(api, 'anna'), a.data, null, { self: 'anna', tellTabs: async () => void (seen = anna.lib.list().length) }); // prettier-ignore
    await anna.sync.pass();
    expect(seen).toBe(2);
  });

  it('a new project that was on its way goes on by itself', async () => {
    const { projects, net, api, a } = await two();
    const ruben = browser(as(api, 'ruben'), a.data, null, { customerForNew: () => 'own' });
    await ruben.sync.pass();
    net.down = true;
    ruben.lib.create();
    ruben.store.getState().updateMeta({ name: 'Third' });
    await ruben.sync.pass();
    net.down = false;
    const anna = browser(as(api, 'anna'), a.data);
    await anna.sync.pass();
    (await anna.sync.leaving()).forget();
    const back = browser(as(api, 'ruben'), a.data);
    await back.sync.pass();
    await back.sync.pass();
    expect(back.sync.view().local).toEqual([]);
    expect(projects.list().projects.map((p) => p.name).sort()).toEqual(['First', 'Second', 'Third']); // prettier-ignore
  });

  it('a tab that was somebody else’s says who is signed in now, once', async () => {
    const { api, a } = await two();
    let was = true;
    const changedHands = () => (was ? !(was = false) : false);
    const anna = browser(as(api, 'anna'), a.data, null, { self: 'anna', changedHands });
    await anna.sync.pass();
    await anna.sync.pass();
    expect(anna.sync.view().notices.filter((n) => n.kind === 'otherIn').map((n) => n.name)).toEqual(['anna']); // prettier-ignore
  });

  it('work on a project that was deleted stays as what it is, and nobody is accused', async () => {
    const { projects, net, api, a } = await two();
    const ruben = browser(as(api, 'ruben'), a.data);
    await ruben.sync.pass();
    const { id, revision } = projects.list().projects.find((p) => p.name === 'Second')!;
    ruben.lib.switchTo(id);
    ruben.store.getState().startChange('More memory');
    ruben.store.setState((s) => ({ config: { ...s.config, meta: { ...s.config.meta, running: true } } })); // prettier-ignore
    net.down = true;
    await ruben.sync.pass();
    net.down = false;
    projects.remove(id, revision);
    const tried: string[] = [];
    const back = browser({ ...as(api, 'ruben'), save: async (...x) => (tried.push(x[0]), api.save(...x)) }, a.data); // prettier-ignore
    await back.sync.pass();
    await back.sync.pass();
    // It is not asked for under its old number, which the log would call a try of theirs.
    expect(tried).not.toContain(id);
    const copy = back.lib.list().map((p) => back.lib.read(p.id)!).find((p) => p.config.meta.kept); // prettier-ignore
    expect(copy?.config.meta.kept).toMatchObject({ of: 'Second', unsent: true });
    expect(copy?.change?.name).toBe('More memory');
  });

  it('says again what lost against somebody else, until it is answered', async () => {
    const { api, a } = await two();
    const ruben = browser(as(api, 'ruben'), a.data);
    await ruben.sync.pass();
    const anna = browser(as(api, 'anna'));
    await anna.sync.pass();
    const id = ruben.lib.list().find((p) => p.name === 'Second')!.id;
    anna.lib.switchTo(id);
    anna.store.getState().updateCluster({ nodeCount: 5 });
    await anna.sync.pass();
    ruben.lib.switchTo(id);
    ruben.store.getState().updateCluster({ nodeCount: 7 });
    await ruben.sync.pass();
    await ruben.sync.pass();
    const lost = (b: typeof ruben) => b.sync.view().notices.filter((n) => n.kind === 'merged').flatMap((n) => n.clashes ?? []).map((c) => c.mine); // prettier-ignore
    expect(lost(ruben)).toEqual([7]);

    const again = browser(as(api, 'ruben'), a.data);
    await again.sync.pass();
    expect(lost(again)).toEqual([7]);
    expect((await again.sync.leaving()).lost()).toEqual(['Second']);
    again.sync.dismissNotices();
    const later = browser(as(api, 'ruben'), a.data);
    await later.sync.pass();
    expect(lost(later)).toEqual([]);
  });

  it('a login that is over can be ended for this browser as well', async () => {
    const { a, projects, api } = await two();
    const over = browser({ ...api, list: async () => Promise.reject(new SignedOut()) }, a.data);
    await over.sync.pass();
    const leaving = await over.sync.leaving();
    expect([leaving.reached, leaving.stays()]).toEqual([true, []]);
    expect(leaving.forget()).toEqual([]);
    expect(a.data).toEqual({});
    expect(projects.list().projects).toHaveLength(2);
  });
});

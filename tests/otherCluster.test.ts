// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KEPT_MARKED, Projects } from '../service/projects.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { COLLECTOR_VERSION } from '../src/engine/collectorScript.ts';
import { isOtherCluster } from '../src/engine/otherCluster.ts';
import { answeredForeign, waitingForeign, type ForeignRead } from '../src/store/foreignRead.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import type { ProjectData } from '../src/model/schema.ts';
import type { ServerFacts } from '../src/model/serverFacts.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { newProject } from '../src/store/newProject.ts';
import { projectLibrary } from '../src/store/projectLibrary.ts';
import { projectStore } from '../src/store/projectStore.ts';
import { offerRead } from '../src/store/takeReads.ts';
import { fakeCluster } from './clusterFixture.ts';

/** A cluster that was read into the wrong project: asked about before, and undone after. */

vi.hoisted(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('window', { addEventListener: () => undefined, setTimeout, clearTimeout });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

const text = (raw: string) =>
  JSON.stringify({
    ...{ strataprox: 'collector-bundle', version: COLLECTOR_VERSION, name: 'x', errors: [] },
    servers: JSON.parse(raw) as unknown,
  });
/** Real servers tell the addresses of their network cards; `lab` stands in them. */
const cards = (lab: string) =>
  JSON.stringify(
    fakeCluster((raw, i) => {
      const { nics } = (raw as { network: { nics: { mac?: string }[] } }).network;
      nics.forEach((n, j) => (n.mac = `bc:24:11:${lab}:0${i}:0${j}`));
    }),
  );
const RAW = cards('aa');
/** The same names in another lab. */
const OTHER = cards('bb');
const imported = () => {
  const r = importCluster(JSON.parse(RAW), newProject());
  if (!r.ok) throw new Error('import');
  return r.project;
};
const facts = (raw: string): ServerFacts[] => {
  const r = importCluster(JSON.parse(raw), newProject());
  if (!r.ok) throw new Error('import');
  return Object.values(r.project.servers);
};

describe('another cluster than that of the project', () => {
  const project = imported();
  const [mine, other] = [facts(RAW), facts(OTHER)];
  const named = (list: ServerFacts[], cluster: string, hosts = '') =>
    list.map((f, i) => ({
      ...{ ...f, cluster: { name: cluster, nodes: [] } },
      ...(hosts && { host: `${hosts}${i + 1}`, fqdn: `${hosts}${i + 1}.example.org` }),
    }));

  it('is told by the network cards, as every lab has a pve1', () => {
    expect(other.map((f) => f.host)).toEqual(mine.map((f) => f.host));
    expect(isOtherCluster(project, mine)).toBe(false);
    expect(isOtherCluster(project, other)).toBe(true);
    expect(isOtherCluster(project, other, true)).toBe(true);
  });

  it('is not one in which a server was replaced, added or renamed', () => {
    expect(isOtherCluster(project, [mine[0]!, other[1]!, mine[2]!])).toBe(false);
    expect(isOtherCluster(project, [{ ...mine[0]!, host: 'renamed', fqdn: '' }])).toBe(false);
    // Read one after the other: there is no place for this one that is taken.
    const two: ProjectData = { ...project, servers: { 1: mine[0]! } };
    expect(isOtherCluster(two, [mine[1]!])).toBe(false);
    expect(isOtherCluster(two, named([other[1]!], 'else'))).toBe(true);
  });

  it('is told by the names where nothing was read yet, but never for a design', () => {
    const planned: ProjectData = { ...project, servers: {} };
    expect(isOtherCluster(planned, mine)).toBe(false);
    const strange = named(other, 'else', 'host').map((f) => ({ ...f, host: 'nas', fqdn: 'nas.x' }));
    expect(isOtherCluster(planned, strange)).toBe(true);
    expect(isOtherCluster(planned, strange, true)).toBe(false);
    expect(isOtherCluster(planned, [])).toBe(false);
  });
});

describe('the read of another cluster', () => {
  const s = () => projectStore.getState();
  const id = () => projectLibrary().getIndex().activeId;
  const offer = (raw: string, into: 'state' | 'design' = 'state') => {
    const [then, left] = [vi.fn(), vi.fn()];
    offerRead(id(), [{ source: '192.0.2.11', text: text(raw) }], into, 'en', { then, left });
    return { then, left };
  };
  const macs = () => JSON.stringify(Object.values(s().servers).map((f) => f.nics.map((n) => n.mac))); // prettier-ignore
  const waits = (): ForeignRead => waitingForeign()[0]!;
  beforeEach(() => {
    for (const r of waitingForeign()) answeredForeign(r);
    s().loadProject(imported());
  });

  it('changes nothing until somebody has said that it belongs here', () => {
    const before = macs();
    const { then, left } = offer(OTHER);
    expect(macs()).toBe(before);
    expect(then).not.toHaveBeenCalled();
    expect(waits()).toMatchObject({ project: id(), read: { cluster: 'prod', hosts: ['pve1', 'pve2', 'pve3'] } }); // prettier-ignore
    waits().leave();
    expect(left).toHaveBeenCalledOnce();
    expect(macs()).toBe(before);
    waits().take();
    expect(then).toHaveBeenCalledOnce();
    expect(macs()).not.toBe(before);
  });

  it('is asked about for the design too, and its own cluster never', () => {
    offer(OTHER, 'design');
    expect(waitingForeign()).toHaveLength(1);
    answeredForeign(waits());
    const { then } = offer(RAW);
    expect(waitingForeign()).toEqual([]);
    expect(then).toHaveBeenCalledOnce();
  });
});

describe('the version before other servers were read', () => {
  const ID = '11111111-1111-4111-8111-111111111111';
  let dir = '';
  let now = 0;
  let projects: Projects;
  const right = { ...imported(), follows: 'a'.repeat(16) };
  const save = (p: ProjectData) => {
    const there = projects.ids().includes(ID);
    projects.save(ID, there ? projects.get(ID).revision : null, serializeProject(p));
  };
  /** Much is changed afterwards, over some hours. */
  const goOn = (p: ProjectData, hours: number, n = 40) => {
    for (let i = 0; i < n; i++) {
      now += (hours * 3600_000) / n;
      const next = structuredClone(p);
      next.config.meta.name = `after ${i}`;
      save(next);
    }
  };
  const back = (revision: number) => {
    projects.restore(ID, projects.get(ID).revision, revision);
    const r = parseProjectFile(projects.get(ID).text);
    if (!r.ok) throw new Error('unreadable');
    return r.project;
  };
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'strataprox-wrong-'));
    now = Date.UTC(2026, 11, 27, 8);
    projects = new Projects(dir, () => {}, () => now); // prettier-ignore
    save(right);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is there a month later, though it was saved only a minute before', () => {
    now += 60_000;
    goOn({ ...right, follows: 'b'.repeat(16) }, 24 * 40);
    const kept = projects.revisions(ID).filter((r) => r.marked);
    expect(kept.map((r) => r.revision)).toEqual([1]);
    expect(back(1).follows).toBe('a'.repeat(16));
  });

  it('is kept too when the servers came from a file', () => {
    now += 60_000;
    const servers = Object.fromEntries(facts(OTHER).map((f, i) => [String(i + 1), f]));
    goOn({ ...right, servers }, 30);
    expect(back(1).servers).toEqual(right.servers);
    // New reads of its own servers are nothing special.
    const own = structuredClone(right);
    for (const f of Object.values(own.servers)) f.collectedAt = '2026-12-28T02:30:00Z';
    save(own);
    goOn(own, 1, 3);
    expect(projects.revisions(ID).filter((r) => r.marked).length).toBeLessThanOrEqual(4);
    expect(KEPT_MARKED).toBeGreaterThan(4);
  });

  it('can be saved on purpose with a name, and stays', () => {
    expect(projects.mark(ID, '  Before the new switches ')).toEqual({ revision: 1 });
    expect(projects.revisions(ID)).toMatchObject([{ revision: 1, label: 'Before the new switches' }]); // prettier-ignore
    for (let i = 0; i < 3; i++) goOn(right, 24 * 15);
    const again = new Projects(dir, () => {}, () => now); // prettier-ignore
    expect(again.revisions(ID).at(-1)).toMatchObject({ revision: 1, label: 'Before the new switches' }); // prettier-ignore
    // The one that is made of it has no name of its own.
    back(1);
    goOn(right, 1, 3);
    expect(projects.revisions(ID).filter((r) => r.label)).toHaveLength(1);
    for (const bad of ['', '  ', 'x'.repeat(81), 'a\nb'])
      expect(() => projects.mark(ID, bad)).toThrow('input');
    expect(() => projects.mark(ID.replace(/1/g, '2'), 'x')).toThrow('notFound');
    expect(readdirSync(join(dir, 'projects', 'history', ID)).length).toBeLessThan(60);
  });
});

it('says why a fourth server brings a QDevice', () => {
  expect(MESSAGES.en.health.fix.notes.fourthServer).toMatch(/even number.*fifth/);
  expect(MESSAGES.de.health.fix.notes.fourthServer).toMatch(/gerade.*fünfte/);
});

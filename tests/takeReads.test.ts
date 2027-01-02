// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COLLECTOR_VERSION } from '../src/engine/collectorScript.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { waitingReads } from '../src/store/loadedReads.ts';
import { newProject } from '../src/store/newProject.ts';
import { projectLibrary } from '../src/store/projectLibrary.ts';
import { projectStore } from '../src/store/projectStore.ts';
import { forgetOutcome, storeReads, takeIn } from '../src/store/takeReads.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';

// The stores take the one of the browser when they are loaded.
vi.hoisted(() => {
  const data = new Map<string, string>();
  vi.stubGlobal('window', { addEventListener: () => undefined, setTimeout, clearTimeout });
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

const cluster = (change: (s: Raw, i: number) => void = () => {}) => ({
  source: '192.0.2.11',
  text: JSON.stringify({
    ...{ strataprox: 'collector-bundle', version: COLLECTOR_VERSION, name: 'pve1', errors: [] },
    servers: fakeCluster(change),
  }),
});
const s = () => projectStore.getState();
const project = () => projectLibrary().getIndex().activeId;
const hosts = () => Object.values(s().servers).map((f) => f.host);

describe('a read is taken in', () => {
  beforeEach(() => {
    forgetOutcome();
    const imported = importCluster(JSON.parse(cluster().text).servers, newProject());
    if (!imported.ok) throw new Error('import');
    s().loadProject({ ...imported.project, servers: {} });
  });

  it('as the newest state of the servers, wherever it was started', () => {
    const { config } = s();
    const out = takeIn(project(), [cluster()], 'state', 'en');
    expect(hosts()).toHaveLength(3);
    expect(s().config).toEqual(config);
    expect(out.lines.map((l) => l.state)).toEqual(['pass', 'pass', 'pass']);
    expect(out.ticked).toBeNull();
  });

  it('for the design waits for somebody where it differs, and only there', () => {
    const { ramPerNodeGb } = s().config.cluster.compute;
    s().updateCompute({ ramPerNodeGb: ramPerNodeGb * 2, nodes: {} });
    const { config } = s();
    const out = takeIn(project(), [cluster()], 'design', 'en');
    expect(out.lines).toEqual([]);
    expect(waitingReads(project())).toHaveLength(3);
    expect(hosts()).toEqual([]);
    expect(s().config).toEqual(config);
  });

  it('not into another project that was opened meanwhile', () => {
    expect(storeReads('another', [cluster()], 'en')).toEqual([]);
    expect(takeIn('another', [cluster()], 'state', 'en').lines).toEqual([]);
    expect(hosts()).toEqual([]);
    // One for its design waits until it is open again.
    takeIn('another', [cluster()], 'design', 'en');
    expect(waitingReads('another')).toHaveLength(3);
    expect(hosts()).toEqual([]);
  });

  it('and ticks the steps of an open change that it shows as done', () => {
    s().startChange('Look');
    const out = takeIn(project(), [cluster()], 'state', 'en');
    expect(out.ticked).not.toBeNull();
    expect(out.change).toBe(s().change!.startedAt);
    // The backup server comes after it: both are one read.
    const more = takeIn(project(), [{ source: 'x', text: 'nothing' }], 'state', 'en');
    expect(more.lines.map((l) => l.state)).toEqual(['pass', 'pass', 'pass', 'fail']);
    expect(more.ticked).toEqual(out.ticked);
  });
});

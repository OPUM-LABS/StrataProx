// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { logLines } from '../src/engine/changeLog.ts';
import { healthLines } from '../src/engine/changeChecks.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { failureOptions } from '../src/engine/failures.ts';
import { fillBlanks } from '../src/lib/blanks.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { networkWays, withNetworkWay } from '../src/engine/networkWays.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { openRounds } from '../src/lib/openRounds.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { withServersJack, withSwitchJack } from '../src/model/jacks.ts';
import { withPortCables } from '../src/model/order.ts';
import { withSwitchCount } from '../src/model/switchEdit.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';
import { createDesignHistory } from '../src/store/designHistory.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

const NOW = new Date('2026-12-31T10:00:00.000Z');

/** Servers with SFP+ slots; the second switch has only RJ45 for 10 GbE. */
function slots(): ProjectConfig {
  let c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
  c.network.nicGroups = [{ count: 4, speed: '1G' }, { count: 4, speed: '10G' }]; // prettier-ignore
  const groups = [{ count: 24, speed: '1G' as const, name: '' }, { count: 8, speed: '10G' as const, name: '' }]; // prettier-ignore
  c.switchFaces = { faces: { '0': { groups }, '1': { groups } } };
  c = withSwitchJack(withSwitchJack(withServersJack(c, 'sfp'), ['0'], 'sfp'), ['1'], 'rj45');
  return withNetworkWay(c, 'switched')!;
}
const bom = (c: ProjectConfig) => JSON.stringify(billOfMaterials(c, planNetwork(c), 'en'));
const tenPorts = (c: ProjectConfig) =>
  cableRuns(c, planNetwork(c)).filter((r) => r.speed === '10G' && r.cable.module);

describe('an RJ45 cable in a slot of a server', () => {
  const refs = (c: ProjectConfig) =>
    c.network.nicGroups.flatMap((g, i) => (g.speed === '10G' ? Array.from({ length: g.count }, (_, k) => `${i}.${k}`) : [])); // prettier-ignore

  it('takes a module, which is on the list of what to order', () => {
    const c = createDefaultConfig();
    expect(refs(c).length).toBeGreaterThan(0);
    expect(bom(c)).not.toContain('SFP+ RJ45 (10GBASE-T)');
    const next = withPortCables(c, refs(c), { kind: 'copper', module: true });
    expect(tenPorts(next).length).toBeGreaterThan(0);
    expect(bom(next)).toContain('SFP+ RJ45 (10GBASE-T)');
  });

  it('is a module no more once it is another cable', () => {
    const c = createDefaultConfig();
    const next = withPortCables(c, refs(c), { kind: 'copper', module: true });
    expect(tenPorts(withPortCables(next, refs(c), { kind: 'dac' }))).toEqual([]);
  });
});

describe('servers with slots at switches with RJ45', () => {
  it('get modules with one click, and every cable has a port', () => {
    const c = slots();
    const unfit = switchFaces(c, planNetwork(c)).flatMap((f) => f.unfit);
    expect(unfit.length).toBeGreaterThan(0);
    const f = evaluate(c).findings.find((x) => x.ruleId === 'network.switch-ports')!;
    const fix = fixesFor({ ...createDefaultProject(), config: c }, f, 'en').find(
      (x) => x.id === 'serverModules',
    )!;
    expect(fix).toBeDefined();
    expect(switchFaces(fix.config, planNetwork(fix.config)).flatMap((x) => x.unfit)).toEqual([]);
    expect(bom(fix.config)).toContain('SFP+ RJ45 (10GBASE-T)');
    // The way it is cabled is no longer called impossible.
    const mixed = (x: ProjectConfig) => networkWays(x).find((w) => w.now)!.mixed;
    expect([mixed(c), mixed(fix.config)]).toEqual([['Switch B'], []]);
  });
});

describe('the way back after another project', () => {
  it('is there again, for each project its own', () => {
    let time = NOW.getTime();
    const store = createProjectStore(undefined as never);
    const s = () => store.getState();
    let active = 'one';
    const history = createDesignHistory(store, () => 'network', () => new Date((time += 5000)), undefined, () => active); // prettier-ignore
    const load = (id: string, p: ReturnType<typeof pickProjectData>) => {
      s().loadProject(p);
      active = id;
      history.opened();
    };
    const project = (at: string) => {
      const p = createDefaultProject();
      p.config.meta.createdAt = at;
      return p;
    };
    load('one', project('2026-12-01T00:00:00.000Z'));
    s().updateCluster({ nodeCount: 5 });
    const one = pickProjectData(s());
    load('two', project('2026-12-02T00:00:00.000Z'));
    expect(history.view().count).toBe(0);
    s().updateCluster({ nodeCount: 4 });
    const two = pickProjectData(s());
    load('one', one);
    expect(history.view().count).toBe(1);
    history.undo();
    expect(s().config.cluster.nodeCount).toBe(3);
    // Nobody finds it once it was changed elsewhere, or somebody has signed out.
    load('two', { ...two, config: { ...two.config, meta: { ...two.config.meta, updatedAt: NOW.toISOString() } } }); // prettier-ignore
    expect(history.view().count).toBe(0);
    history.forget();
    load('one', one);
    expect(history.view().count).toBe(0);
  });
});

describe('changes', () => {
  function running() {
    const store = createProjectStore(undefined as never);
    const s = () => store.getState();
    const p = SAMPLES.find((x) => x.id === 'ceph-3-node')!.build(NOW);
    p.config.meta.running = true;
    s().loadProject(p);
    return s;
  }
  it('are in the history also when only a check was ticked before they were cancelled', () => {
    const s = running();
    s().startChange('Bigger');
    s().setChecklistStep('change.before.backup', true);
    s().cancelChange();
    expect(s().history).toMatchObject([{ name: 'Bigger', left: 0 }]);
    expect(ProjectDataSchema.safeParse(pickProjectData(s())).success).toBe(true);
    s().startChange('Nothing done');
    s().cancelChange();
    expect(s().history).toHaveLength(1);
  });
  it('that wait name the one before them', () => {
    const s = running();
    s().startChange('Bigger');
    s().startRepair('Replace a disk of pve1', { kind: 'disk', node: 1 } as never);
    const rounds = openRounds(pickProjectData(s()));
    const waits = rounds.find((r) => r.kind === 'waits');
    expect(waits).toMatchObject({ name: 'Bigger', after: s().change!.name });
  });
});

describe('what the twentieth round of testers found', () => {
  const entry = {
    ...{ name: 'New hardware', startedAt: NOW.toISOString(), finishedAt: NOW.toISOString() },
    ...{ added: ['pve4'], removed: [], areas: ['hardware' as const], open: 0, note: '' },
  };
  it('a change cancelled after a check only is nowhere said to be done', () => {
    expect(logLines(entry, 'en').join()).toContain('pve4');
    expect(logLines({ ...entry, left: 0 }, 'en')).toEqual(['Cancelled without a ticked step']);
    expect(logLines({ ...entry, left: 2 }, 'en').join()).not.toContain('pve4');
  });

  it('a disk to keep never gets into a command that erases', () => {
    const keep = [
      { name: 'sdc', serial: 'S6PEX000', label: 'sdc, 1 TB, SSD, S6PEX000' },
      { name: 'nvme1n1', serial: 'N1', label: 'nvme1n1' },
    ];
    const line = 'ceph-volume lvm zap /dev/<CEPH-DISK> --destroy';
    const fill = (d: string) => fillBlanks(line, { 'CEPH-DISK': d }, keep);
    for (const d of [
      'sdc',
      ' sdc ',
      '/dev/sdc',
      'sdc1',
      'nvme1n1p3',
      '/dev/disk/by-id/ata-SSD_S6PEX000',
    ])
      // prettier-ignore
      expect(fill(d)).toBe(line);
    expect(fill('sdcc')).toContain('/dev/sdcc ');
    expect(fill('nvme1n10')).toContain('/dev/nvme1n10 ');
    expect(fill('/dev/nvme0n1')).toBe('ceph-volume lvm zap /dev/nvme0n1 --destroy');
    // Whose name says nothing here could be one of them (round 22).
    expect(fill('/dev/disk/by-id/nvme-X_9')).toBe(line);
  });

  it('nobody is told to switch on a server that is being replaced', () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const servers = structuredClone(r.project.servers);
    for (const [key, f] of Object.entries(servers)) {
      f.collectedAt = new Date(NOW.getTime() + Number(key) * 1000).toISOString();
      f.live.online = ['pve1'];
    }
    const helps = (replacing: number) =>
      healthLines(r.project.config, servers, 'en', { daily: true, known: replacing ? { change: { repair: { kind: 'server', node: replacing } } as never } : {} }).flatMap((l) => (l.help?.startsWith('offline') ? [[l.help, l.text]] : [])); // prettier-ignore
    expect(helps(0)).toHaveLength(1);
    expect(helps(2).map((h) => h[0])).toEqual(['offlineOut', 'offline']);
    expect(helps(2)[0]![1]).toContain('pve2');
    expect(helps(2)[1]![1]).not.toContain('pve2');
  });

  it('every server can be simulated in the drawing, the papers keep to the worst', () => {
    const c = createDefaultConfig();
    const servers = (each: boolean) =>
      failureOptions(c, planNetwork(c), 'en', each).flatMap((o) => (o.scenario.kind === 'server' ? [o.scenario.node] : [])); // prettier-ignore
    expect(servers(true)).toEqual([1, 2, 3]);
    expect(servers(false)).toHaveLength(1);
    c.cluster.nodeCount = 12;
    expect(servers(true)).toHaveLength(1);
  });

  it('undo of the projects beside the open one outlives loading the page again', () => {
    let text: string | null = null;
    let active = 'one';
    let time = NOW.getTime();
    const store = createProjectStore(undefined as never);
    const make = () =>
      createDesignHistory(
        store,
        () => 'network',
        () => new Date((time += 5000)),
        { read: () => text, write: (t) => void (text = t) },
        () => active,
      );
    let history = make();
    const load = (id: string, p: ReturnType<typeof pickProjectData>) => {
      store.getState().loadProject(p);
      active = id;
      history.opened();
    };
    const two = createDefaultProject();
    two.config.meta.createdAt = '2026-12-02T00:00:00.000Z';
    store.getState().updateCluster({ nodeCount: 5 });
    store.getState().updateSwitch({ redundantSwitches: false });
    history.undo();
    const one = pickProjectData(store.getState());
    load('two', two);
    history.keep();
    history.stop();
    history = make();
    expect(history.view().count).toBe(0);
    load('one', one);
    expect(history.view()).toMatchObject({ count: 1, redo: 'network' });
    history.forget();
    history.keep();
    expect(text).toBeNull();
  });
});

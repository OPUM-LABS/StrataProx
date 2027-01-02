// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cableTables } from '../src/engine/cableTable.ts';
import { diffSettings } from '../src/engine/settingsChange.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { compareProjects } from '../src/engine/compareProjects.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { rackPlan } from '../src/engine/rackPlan.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { withUpsKept } from '../src/model/upsKept.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { withDeviceRoom } from '../src/model/roomEdit.ts';
import { ProjectConfigSchema, TimeServerSchema, type ProjectConfig } from '../src/model/schema.ts';
import { switchKey } from '../src/model/switches.ts';
import { upsRooms, withoutUps, withUps } from '../src/model/ups.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const config = (edit: (c: ProjectConfig) => void = () => {}): ProjectConfig => {
  const c = createDefaultProject().config;
  edit(c);
  return ProjectConfigSchema.parse(c);
};
const project = (c: ProjectConfig) => ({ ...createDefaultProject(), config: c });
const names = (c: ProjectConfig) => upsRooms(c).flatMap((r) => r.names);
const findings = (c: ProjectConfig) => evaluate(c).findings.map((f) => f.ruleId);

describe('a UPS whose room empties', () => {
  const two = (edit: (c: ProjectConfig) => void = () => {}) =>
    config((c) => {
      c.cluster.nodeCount = 3;
      c.rooms.servers = ['a', 'a', 'b'];
      c.power.ups = 'one';
      c.racks = { use: 'new' };
      edit(c);
    });
  const store = (c: ProjectConfig) => {
    const s = createProjectStore();
    s.getState().loadProject(project(c));
    return s;
  };
  const move = (s: ReturnType<typeof store>, key: string, room: 'a' | 'b') =>
    s.getState().changeRooms((c) => withDeviceRoom(c, key, room));

  it('stays with its rack when something is known about it, and is spoken of', () => {
    const s = store(withUps(two(), 'b', 0, { va: 4000, outlets: 12 }));
    expect(findings(s.getState().config)).not.toContain('power.ups-idle');
    move(s, 'server-3', 'a');
    const c = s.getState().config;
    expect(upsRooms(c).find((r) => r.room === 'b')!.units).toMatchObject([
      { va: 4000, outlets: 12 },
    ]);
    expect(rackPlan(c)!.racks.map((r) => r.room)).toEqual(['a', 'b']);
    const finding = evaluate(c).findings.find((f) => f.ruleId === 'power.ups-idle')!;
    expect(finding).toMatchObject({ severity: 'info', field: 'power.ups.ups-b1' });
    // Removed by hand it is gone, and it does not come back by itself.
    s.getState().changeRooms((x) => withoutUps(x, 'b', 0));
    expect(names(s.getState().config)).toEqual(['ups1']);
    expect(findings(s.getState().config)).not.toContain('power.ups-idle');
  });

  it('is the same one when the server comes back', () => {
    const s = store(withUps(two(), 'b', 0, { va: 4000 }));
    move(s, 'server-3', 'a');
    move(s, 'server-3', 'b');
    expect(names(s.getState().config)).toEqual(['ups-a1', 'ups-b1']);
    expect(upsRooms(s.getState().config)[1]!.units[0]!.va).toBe(4000);
  });

  it('goes with the servers when it is only there because each room gets one', () => {
    const s = store(two());
    move(s, 'server-3', 'a');
    expect(names(s.getState().config)).toEqual(['ups1']);
    move(s, 'server-3', 'b');
    move(s, 'server-3', 'a');
    expect(names(s.getState().config)).toEqual(['ups1']);
  });

  it('keeps its own name and its place when StrataProx calls it otherwise', () => {
    const before = two((c) => {
      c.network.naming.devices = { 'ups-a1': 'big-battery' };
      c.racks = { use: 'new', place: { 'ups-a1': { rack: 0, at: 5 } }, units: { 'ups-a1': 3 } };
    });
    const after = withUpsKept(before, withDeviceRoom(before, 'server-3', 'a'));
    expect(names(after)).toEqual(['ups1']);
    expect(after.network.naming.devices).toEqual({ ups1: 'big-battery' });
    expect(after.racks).toMatchObject({ place: { ups1: { rack: 0, at: 5 } }, units: { ups1: 3 } });
    const back = withUpsKept(after, withDeviceRoom(after, 'server-3', 'b'));
    expect(back.network.naming.devices).toEqual({ 'ups-a1': 'big-battery' });
  });

  it('stays when the number of servers empties its room', () => {
    const before = withUps(two(), 'b', 0, { address: '10.10.10.70' });
    const s = store(before);
    s.getState().removeServers([3]);
    expect(names(s.getState().config)).toEqual(['ups1', 'ups-b1']);
  });
});

describe('the time servers', () => {
  const at = (timeServers?: string[]) =>
    config((c) => void (timeServers && (c.network.addressing.timeServers = timeServers)));
  const step = (c: ProjectConfig, id: string) =>
    buildDeploymentPlan(c, planNetwork(c)).perNode[0]!.find((s) => s.id === id);

  it('are an address or a name, as they go into a file', () => {
    for (const x of ['192.0.2.1', 'ntp.example.com', 'dc1', '0.pool.example.com'])
      expect([x, TimeServerSchema.safeParse(x).success]).toEqual([x, true]);
    for (const x of ['', '300.1.1.1', '192.0.2', 'a b', 'x;y', '-a', 'a\nserver b', 'a..b'])
      expect([x, TimeServerSchema.safeParse(x).success]).toEqual([x, false]);
  });

  it('get a step on each server, carried out by its script', () => {
    expect(step(at(), 'repos.time-servers')).toBeUndefined();
    const s = step(at(['192.0.2.1']), 'repos.time-servers')!;
    expect(s.kind).toBe('script');
    expect(s.commands).toContain('server 192.0.2.1 iburst prefer');
    const prep = (c: ProjectConfig) =>
      generateChecklist(c, planNetwork(c)).find((x) => x.id === 'prep.dns-ntp')!.detail;
    expect(prep(at())).toContain('from the internet');
    expect(prep(at(['192.0.2.1']))).toContain('make sure 192.0.2.1 answers');
  });

  it('are work on a cluster that runs, and shown in a comparison', () => {
    const one = at(['192.0.2.1']);
    expect(diffSettings(at(), one).changes).toEqual(['timeOn']);
    expect(diffSettings(one, at()).changes).toEqual(['timeOff']);
    expect(diffSettings(one, structuredClone(one)).changes).toEqual([]);
    expect(JSON.stringify(compareProjects(project(at()), project(one), 'en'))).toContain(
      '192.0.2.1',
    );
  });
});

describe('cables between switches that work as one', () => {
  const lags = (c: ProjectConfig) =>
    cableTables(c, planNetwork(c)).map((t) =>
      t.rows.filter((r) => r.node === 0 && r.lag).map((r) => r.lag),
    );
  /** `n` cables from the fourth switch to each of these. */
  const withFourth = (c: ProjectConfig, to: number[]) => {
    c.network.switch.more = 1;
    const own: NonNullable<ProjectConfig['switchFaces']>['own'] = [];
    to.forEach((other, i) => {
      const [x, y] = [`port.${2 * i + 1}`, `port.${2 * i + 2}`];
      own.push({ id: x, on: '3', device: switchKey(other), name: '', note: '', far: y });
      own.push({ id: y, on: String(other) as '0', device: switchKey(3), name: '', note: '', far: x }); // prettier-ignore
    });
    c.switchFaces = { faces: {}, own };
  };

  it('have a LAG in the port table, and the step says so', () => {
    const c = config();
    expect(lags(c).slice(0, 2)).toEqual([['A-B', 'A-B'], ['A-B', 'A-B']]); // prettier-ignore
    const prep = generateChecklist(c, planNetwork(c)).find((x) => x.id === 'prep.switches')!;
    expect(prep.detail).toContain('the cables between switches bundled');
    // Each does its own work: nothing is bundled over both.
    const apart = config((x) => void (x.network.switch.lacp8023ad = false));
    expect(lags(apart).flat()).toEqual([]);
  });

  it('also from one switch to a pair, but not a single cable', () => {
    const all = (to: number[]) => new Set(lags(config((c) => withFourth(c, to))).flat());
    expect(all([0])).toEqual(new Set(['A-B']));
    expect([...all([0, 1])].sort()).toEqual(['A-B', expect.stringMatching(/^AB-[CD]$/)]);
  });
});

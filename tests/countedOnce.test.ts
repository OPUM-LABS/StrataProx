// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { moveCommands } from '../src/engine/moves.ts';
import { rebuildFrom } from '../src/engine/rebuild.ts';
import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { backupSize } from '../src/engine/backupSize.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { MoveSchema, ProjectDataSchema } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

/** What Regula calculated in round 29: 12 VMs of an old platform, and three sizes for one backup server. */

const TB = (gb: number) => (gb * 2 ** 30) / 1e12;
const start = () => {
  const store = createProjectStore();
  store.getState().loadProject(SAMPLES.find((s) => s.id === 'ceph-3-node')!.build());
  return store;
};

describe('the data of the guests', () => {
  it('is counted once, with those that are still to come, for the page and the order list', () => {
    const store = start();
    store.getState().updateBackup({ pbsDiskTb: 0 } as never);
    store.getState().setMoves(() => [MoveSchema.parse({ id: 'm1', name: 'db', disks: [6000] })]);
    const { config } = store.getState();
    expect(config.cluster.compute.counted!.allTb).toBeGreaterThanOrEqual(TB(6000) - 0.01);
    const size = backupSize(config)!;
    expect(size.dataTb).toBeGreaterThanOrEqual(TB(6000) - 0.01);
    const list = JSON.stringify(billOfMaterials(config, planNetwork(config), 'en'));
    const round = (tb: number) => String(tb < 10 ? Math.ceil(tb * 10) / 10 : Math.ceil(tb));
    expect(list).toContain(round(size.usualTb));
  });
  it('that does not fit is said before the first evening', () => {
    const store = start();
    const found = () => {
      const p = pickProjectData(store.getState());
      return evaluate(p.config, {}, undefined, 'en', p.servers, p.guests, p.moves).findings.find((f) => f.ruleId === 'storage.moves-room'); // prettier-ignore
    };
    expect(found()).toBeUndefined();
    store.getState().setMoves(() => [MoveSchema.parse({ id: 'm1', name: 'db', disks: [200] })]);
    expect(found()).toBeUndefined();
    store.getState().setMoves(() => [MoveSchema.parse({ id: 'm1', name: 'db', disks: [90_000] })]);
    expect(found()).toMatchObject({ severity: 'critical' });
  });
  it('is no edit of anybody', () => {
    const store = start();
    store.getState().setMoves(() => [MoveSchema.parse({ id: 'm1', name: 'db', disks: [200] })]);
    expect(ProjectDataSchema.safeParse(pickProjectData(store.getState())).success).toBe(true);
  });
});

describe('a move', () => {
  const move = (over: object) => MoveSchema.parse({ id: 'm1', name: 'web1', ...over });
  it('ticks its tasks by what the list says, and only those', () => {
    const store = start();
    store.getState().updateMigration({ source: 'vmware', link: '10G' });
    store
      .getState()
      .setMoves(() => [move({ evening: 1 }), move({ id: 'm2', name: 'db1', evening: 2 })]);
    const on = () => Object.keys(store.getState().checklistState).filter((k) => k.startsWith('migrate.')).sort(); // prettier-ignore
    expect(on()).toEqual(['migrate.inventory']);
    store
      .getState()
      .setMoves((all) => all.map((m) => (m.id === 'm1' ? { ...m, state: 'confirmed' } : m)));
    expect(on()).toEqual(['migrate.inventory', 'migrate.pilot']);
    store
      .getState()
      .setMoves((all) => all.map((m) => ({ ...m, state: 'confirmed', done: ['finish'] })));
    expect(on()).toEqual(['migrate.after', 'migrate.hyperv-after', 'migrate.hyperv-prepare', 'migrate.hyperv-waves', 'migrate.inventory', 'migrate.pilot', 'migrate.prepare', 'migrate.waves']); // prettier-ignore
    store.getState().setMoves(() => []);
    expect(on()).toEqual([]);
  });
  it('gives Windows an empty TPM, before it starts', () => {
    const { config } = start().getState();
    config.migration.source = 'vmware';
    const c = moveCommands(move({ os: 'Microsoft Windows Server 2022', firmware: 'uefi', tpm: true, vmid: 130 }), config, planNetwork(config)); // prettier-ignore
    expect(c.make.find((x) => x.id === 'start')!.text).toMatch(/^qm set 130 --tpmstate0 .+version=v2\.0 && qm start 130$/); // prettier-ignore
    expect(moveCommands(move({ vmid: 130 }), config, planNetwork(config)).make.at(-1)!.text).toBe('qm start 130'); // prettier-ignore
  });
});

describe('the project after a loss', () => {
  it('keeps the traffic in the network it ran in', () => {
    const lost = pickProjectData(start().getState());
    const { vlans } = lost.config.network.addressing;
    lost.config.storage.extra = [];
    Object.assign(lost.config.meta, { mode: 'existing', running: true });
    vlans.migration = { ...vlans.management };
    const roles = (c: typeof lost.config) => planNetwork(c).assignments.map((a) => `${a.role} ${a.link} ${a.subnet}`); // prettier-ignore
    const { project } = rebuildFrom(
      lost,
      { servers: {}, at: '2026-12-31T00:00:00Z' },
      { name: 'n' },
    );
    expect(project.config.network.addressing.uses).toMatchObject({ migration: 'management' });
    expect(roles(project.config)).toEqual(roles(lost.config));
    expect(evaluate(project.config).findings.some((f) => f.ruleId === 'network.subnets')).toBe(
      false,
    );
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import {
  billOfMaterials,
  bomCsv,
  lineText,
  toOrder,
  type BomLine,
} from '../src/engine/billOfMaterials.ts';
import { cableKinds, cableOf, cableRuns, portCable, reach, suggestedCable, transceiver } from '../src/engine/cables.ts'; // prettier-ignore
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { withoutOwnPart, withDeviceCable, withModel, withOwnPart, withPortCables, withThere } from '../src/model/order.ts'; // prettier-ignore
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import { SAMPLES } from '../src/model/samples.ts';
import {
  CABLE_KINDS,
  NIC_SPEEDS,
  ProjectConfigSchema,
  type ProjectConfig,
} from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const NOW = new Date('2026-12-22T12:00:00Z');
const sample = (id = 'zfs-3-node'): ProjectConfig =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build(NOW).config);
const bom = (c: ProjectConfig, locale: 'en' | 'de' = 'en') =>
  billOfMaterials(c, planNetwork(c), locale);
const line = (c: ProjectConfig, id: string): BomLine | undefined => bom(c).find((l) => l.id === id);
const texts = (c: ProjectConfig) => bom(c).map((l) => `${l.count} × ${l.item}`);

describe('a server on the order list', () => {
  it('is a whole configuration', () => {
    const lines = bom(sample()).filter((l) => l.group === 'servers' || l.group === 'disks');
    expect(lines.map((l) => [l.count, l.each, l.item])).toEqual([
      [3, undefined, 'Proxmox VE server'],
      [3, 1, 'CPU with 16 cores'],
      [3, 1, '256 GB RAM'],
      [6, 2, '1 GbE network port, RJ45'],
      [12, 4, '10 GbE network port, SFP+'],
      [6, 2, 'Boot SSD, 480 GB, enterprise class with power-loss protection'],
      [18, 6, 'SATA/SAS SSD, 3.84 TB (ZFS pool), enterprise class with power-loss protection'],
    ]);
  });

  it('keeps servers with other hardware apart', () => {
    const c = sample();
    c.cluster.compute.nodes = {
      '3': { coresPerSocket: 32, socketsPerNode: 2, ramPerNodeGb: 512 },
    };
    expect(line(c, 'cpu-16')).toMatchObject({ count: 2, reason: '1/1/0 per server' });
    expect(line(c, 'cpu-16')!.each).toBeUndefined();
    expect(line(c, 'cpu-32')!.count).toBe(2);
    expect(line(c, 'ram-512')!.count).toBe(1);
  });

  it('says the size of the boot disks, also when the VMs are on them', () => {
    const c = sample();
    c.storage.bootDiskGb = 960;
    expect(line(c, 'boot')!.item).toBe(
      'Boot SSD, 960 GB, enterprise class with power-loss protection',
    );
    c.storage.bootDisk = 'hw-raid';
    expect(line(c, 'boot')!.item).toContain('2 × 960 GB');
    c.storage.zfs = { ...c.storage.zfs, place: 'system', systemDiskTb: 1.92 };
    c.storage.bootDisk = 'zfs-mirror';
    expect(line(c, 'boot')!.item).toBe(
      'Boot SSD, 1.92 TB, enterprise class with power-loss protection',
    );
  });

  it('does not make up the boot disks of a cluster imported before they were asked for', () => {
    const read = (running: boolean) => {
      const config = sample();
      if (running) config.meta.running = true;
      const raw = JSON.parse(serializeProject({ ...createDefaultProject(NOW), config }, NOW));
      delete raw.project.config.storage.bootDiskGb;
      raw.project.asRuns = structuredClone(raw.project.config);
      const file = parseProjectFile(JSON.stringify(raw));
      if (!file.ok) throw new Error('file');
      return [file.project.config, file.project.asRuns!].map((c) => c.storage.bootDiskGb);
    };
    expect(read(true)).toEqual([0, 0]);
    expect(read(false)).toEqual([480, 480]);
  });

  it('names what nobody has decided yet, and where', () => {
    const c = sample();
    c.cluster.compute.ramPerNodeGb = 0;
    c.storage.bootDiskGb = 0;
    c.backup.pbsDiskTb = 0;
    const open = Object.fromEntries(bom(c).flatMap((l) => (l.open ? [[l.id, l.open]] : [])));
    expect(open).toMatchObject({
      'ram-open': { step: 'cluster', field: 'cluster.compute.ramPerNodeGb' },
      boot: { step: 'storage', field: 'storage.bootDiskGb' },
      pbs: { step: 'backup', field: 'backup.pbsDiskTb' },
    });
    // A part of each server, like the others.
    expect(line(c, 'ram-open')).toMatchObject({ count: 3, each: 1 });
    c.cluster.compute.ramPerNodeGb = 128;
    c.storage.bootDiskGb = 480;
    c.backup.pbsDiskTb = 20;
    expect(bom(c).filter((l) => l.open)).toEqual([]);
    expect(line(c, 'pbs')!.item).toContain('20 TB');
  });
});

describe('the cables', () => {
  it('suggest one that fits the port and reaches that far, for every sample', () => {
    for (const s of SAMPLES) {
      const { config } = s.build(NOW);
      for (const speed of NIC_SPEEDS) {
        const c = suggestedCable(config, speed);
        expect(cableKinds(speed), `${s.id} ${speed}`).toContain(c.kind);
        expect(c.lengthM).toBeLessThanOrEqual(reach(c.kind, speed));
      }
    }
    // Between two rooms nobody knows how far it is.
    const two = sample('metro-4-node');
    expect(suggestedCable(two, '25G')).toEqual({ kind: 'multimode', lengthM: 60 });
    delete two.rooms.distanceM;
    expect(suggestedCable(two, '25G')).toEqual({ kind: 'multimode', lengthM: 0 });
  });

  it('are chosen per port, and only as far as the port takes them', () => {
    const c = withPortCables(sample(), ['1.0', '1.1'], { kind: 'multimode', lengthM: 10 });
    expect(portCable(c, '1.0', '10G')).toEqual({ kind: 'multimode', lengthM: 10 });
    expect(portCable(c, '1.2', '10G')).toEqual({ kind: 'dac', lengthM: 3 });
    // A DAC does not fit an RJ45 port: the kind goes back, the length stays.
    expect(cableOf(c, '2.5G', { kind: 'dac', lengthM: 5 })).toEqual({ kind: 'copper', lengthM: 5 });
    expect(texts(c)).toContain('6 × Fibre patch cable LC, multimode OM4, 10 m');
  });

  it('count a transceiver for each end of a fibre, and none for the others', () => {
    for (const kind of CABLE_KINDS)
      for (const speed of NIC_SPEEDS)
        if (cableKinds(speed).includes(kind))
          expect(transceiver(kind, speed) !== null, `${kind} ${speed}`).toBe(
            kind === 'multimode' || kind === 'singlemode',
          );
    const c = withPortCables(sample(), ['1.0', '1.1'], { kind: 'multimode' });
    expect(texts(c)).toContain('12 × Transceiver SFP+ 10GBASE-SR');
    expect(texts(sample()).some((x) => x.includes('Transceiver'))).toBe(false);
  });

  it('decide the plug of the ports, on the server and on the switch', () => {
    const c = withPortCables(sample(), ['1.0', '1.1', '1.2', '1.3'], { kind: 'copper' });
    expect(line(c, 'nic-10G-rj45')!.item).toBe('10 GbE network port, RJ45');
    expect(line(c, 'nic-10G')).toBeUndefined();
    expect(line(c, 'switches')!.reason).toContain('6 × 10 GbE RJ45');
    // With the switches as the servers are: also those of the backup server and between the switches.
    expect(texts(c)).toContain('16 × Patch cable RJ45 Cat 6A, 3 m');
  });

  it('reach the devices beside the servers too', () => {
    const uses = (c: ProjectConfig) =>
      cableRuns(c, planNetwork(c)).flatMap((r) =>
        r.use === 'device' ? [[r.device, r.count]] : [],
      );
    expect(uses(sample())).toEqual([['pbs', 2]]);
    expect(Object.fromEntries(uses(sample('nas-3-node')))).toMatchObject({ nas: 2 });
    expect(Object.fromEntries(uses(sample('san-4-node')))).toMatchObject({ san: 2, qdevice: 2, veeam: 2 }); // prettier-ignore
    // The cables between the servers do not make the switches faster.
    const mesh = sample('mesh-3-node');
    expect(cableRuns(mesh, planNetwork(mesh)).find((r) => r.use === 'peer')!.speed).toBe('1G');
    const c = withDeviceCable(sample(), 'pbs', { speed: '25G', kind: 'singlemode', lengthM: 200 });
    expect(texts(c)).toEqual(
      expect.arrayContaining([
        '2 × Fibre patch cable LC, single-mode OS2, 200 m',
        '4 × Transceiver SFP28 25GBASE-LR',
      ]),
    );
  });

  it('come with switches and transceivers for Fibre Channel', () => {
    const c = sample('san-4-node');
    c.storage.sharedBlockProtocol = 'fc';
    c.storage.multipathPaths = 2;
    const lines = bom(c);
    expect(lines.find((l) => l.id === 'fc-switch')!.count).toBe(2);
    // Two per server, two at the array.
    const cable = lines.find((l) => l.reason.startsWith('Fibre Channel'))!;
    expect(cable.count).toBe(4 * 2 + 2);
    expect(lines.find((l) => l.item.includes('Fibre Channel, short wave'))!.count).toBe(10);
  });

  it('stay with their ports when a row of ports goes', () => {
    const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
    store.getState().loadProject({ ...createDefaultProject(NOW), config: sample() });
    store.getState().setPortCables(['0.0'], { lengthM: 7 });
    store.getState().setPortCables(['1.0'], { kind: 'multimode' });
    store.getState().removeNicGroup(0);
    expect(store.getState().config.network.cables).toEqual({ '0.0': { kind: 'multimode' } });
    store.getState().addNicGroup();
    store.getState().removeNicGroup(0);
    expect(store.getState().config.network.cables).toBeUndefined();
  });
});

describe('what the user says about the list', () => {
  it('leaves nothing behind when it is taken back', () => {
    const c = sample();
    let next = withModel(c, 'servers', '  Vendor Model 1  ');
    expect(lineText(line(next, 'servers')!)).toBe('Vendor Model 1 (Proxmox VE server)');
    next = withThere(next, 'switches', true, false);
    next = withOwnPart(next, { count: 2, item: 'Spare disk', reason: '' });
    expect(next.order!.own).toEqual([{ id: 'own.1', count: 2, item: 'Spare disk', reason: '' }]);
    expect(ProjectConfigSchema.safeParse(next).success).toBe(true);
    next = withoutOwnPart(withThere(withModel(next, 'servers', ''), 'switches', false, false), 'own.1'); // prettier-ignore
    expect(next).toEqual(c);
  });

  it('is in the language of now, unless it is the user’s own text', () => {
    const { suggestions, newItem } = MESSAGES.de.output.order;
    let c = withOwnPart(sample(), { count: 1, ...suggestions[0]! });
    c = withOwnPart(c, { count: 1, ...suggestions[1]!, reason: 'zwei Jahre' });
    c = withOwnPart(c, { count: 1, item: newItem, reason: '' });
    const file = parseProjectFile(serializeProject({ ...createDefaultProject(), config: c }));
    if (!file.ok) throw new Error(file.errors.join());
    const own = (locale: 'en' | 'de') =>
      bom(file.project.config, locale)
        .filter((l) => l.group === 'own')
        .map((l) => l.item);
    const en = MESSAGES.en.output.order;
    expect(own('en')).toEqual([en.suggestions[0]!.item, suggestions[1]!.item, en.newItem]);
    expect(own('de')).toEqual([suggestions[0]!.item, suggestions[1]!.item, newItem]);
  });

  it('is in the CSV: models, own lines, and nothing that is there', () => {
    let c = withModel(sample(), 'servers', 'Vendor, Model 1');
    c = withOwnPart(c, { count: 1, item: 'Warranty', reason: '5 years' });
    c = withThere(c, 'oob-switch', true, false);
    const csv = bomCsv(bom(c)).split('\r\n');
    expect(csv.find((l) => l.startsWith('Servers,3,,Proxmox VE server,'))).toContain('"Vendor, Model 1","3-server cluster; two power supplies'); // prettier-ignore
    expect(csv).toContain('More,1,,Warranty,,5 years,,');
    expect(csv.join()).not.toContain('Management switch');
  });

  it('is kept in a project file', () => {
    const c = withPortCables(withModel(sample(), 'servers', 'M'), ['1.0'], { lengthM: 2 });
    const read = parseProjectFile(serializeProject({ ...createDefaultProject(NOW), config: c }, NOW)); // prettier-ignore
    if (!read.ok) throw new Error('file');
    expect(read.project.config.order).toEqual({ models: { servers: 'M' } });
    expect(read.project.config.network.cables).toEqual({ '1.0': { lengthM: 2 } });
  });

  it('is no edit of a cluster that runs', () => {
    const store = createProjectStore({ getItem: () => null, setItem: () => {}, removeItem: () => {} }, () => NOW); // prettier-ignore
    const config = sample();
    config.meta.running = true;
    store.getState().loadProject({ ...createDefaultProject(NOW), config });
    store.getState().setOrderModel('servers', 'M');
    store.getState().saveOwnPart({ count: 1, item: 'X', reason: '' });
    expect(store.getState().asRuns).toBeUndefined();
  });
});

describe('what is already there', () => {
  it('is everything of a running cluster, and the hardware of existing servers', () => {
    const c = sample();
    c.meta.mode = 'existing';
    const groups = (x: ProjectConfig) => new Set(toOrder(bom(x)).map((l) => l.group));
    expect(groups(c)).toEqual(new Set(['network', 'cables', 'other', 'licences']));
    // Said otherwise, it is bought after all.
    expect(toOrder(bom(withThere(c, 'ram-256', false, true))).map((l) => l.id)).toContain('ram-256'); // prettier-ignore
    c.meta.running = true;
    expect(toOrder(bom(c))).toEqual([]);
    expect(groups(withOwnPart(c, { count: 1, item: 'X', reason: '' }))).toEqual(new Set(['own']));
  });

  it('does not hide what a change to the cluster needs', () => {
    const before = sample();
    before.meta.running = true;
    const order = (edit: (c: ProjectConfig) => void) => {
      const target = structuredClone(before);
      edit(target);
      const plan = buildChangePlan(target, { name: 'x', startedAt: NOW.toISOString(), before });
      return plan.order.map((l) => `${l.count} × ${l.item}`);
    };
    expect(order((c) => void (c.cluster.compute.ramPerNodeGb = 512))).toEqual([
      '3 × 256 GB RAM more, from 256 to 512 GB in a server',
    ]);
    expect(order((c) => void (c.cluster.nodeCount = 4))).toEqual(
      expect.arrayContaining(['1 × Proxmox VE server', '1 × CPU with 16 cores', '2 × Boot SSD, 480 GB, enterprise class with power-loss protection']), // prettier-ignore
    );
  });
});

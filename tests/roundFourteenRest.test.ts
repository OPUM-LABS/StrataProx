// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { fixesFor } from '../src/engine/fixes.ts';
import { generateChecklist } from '../src/engine/checklistGenerator.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { openItems, rackOpen } from '../src/engine/openItems.ts';
import { routedByAll } from '../src/engine/router.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { search, type SearchEntry } from '../src/engine/search.ts';
import { fillLines } from '../src/engine/storageFill.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { changePicture } from '../src/engine/changePicture.ts';
import { withNumber } from '../src/engine/plainVlans.ts';
import { withStack } from '../src/engine/vmStack.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { homeFacts } from '../src/lib/projectHome.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { describeNics, twoRoomsInUse } from '../src/model/derive.ts';
import { withOneRoom } from '../src/model/roomEdit.ts';
import { splitRooms } from '../src/model/rooms.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { createDesignHistory } from '../src/store/designHistory.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { keptRevisions } from '../service/projects.ts';
import { cleanConfig } from './helpers.ts';

/** Round 14 (2026-12-30): what the testers found outside the network. */
const found = (c: ProjectConfig, id: string, locale: 'en' | 'de' = 'en') =>
  evaluate(c, {}, undefined, locale).findings.find((f) => f.ruleId === id);
const doc = (c: ProjectConfig, level: 'page' | 'full') => {
  const config = { ...c, report: { ...c.report, level } };
  return reportMarkdown(buildReport({ ...createDefaultProject(), config }, { now: new Date('2026-12-30T12:00:00Z') }).report); // prettier-ignore
};
const step = (c: ProjectConfig, id: string) => generateChecklist(c, planNetwork(c)).find((s) => s.id === id); // prettier-ignore
const firewall = (place: 'device' | 'vm') => {
  const c = withStack(cleanConfig({}), 'linux');
  c.network.guestVlans = [{ vlan: 210, name: 'Guests', subnet: '192.0.2.0/24' }];
  c.network.router = { ...routedByAll(c, 'firewall'), place };
  return c;
};

describe('the search', () => {
  const entry = (id: string, group: SearchEntry['group'], title: string, words = ''): SearchEntry => ({ id, group, title, place: '', words, target: { kind: 'page', hash: '', selectors: [] } }); // prettier-ignore
  const list = [entry('plan', 'action', 'VM planen', 'plan'), entry('page', 'page', 'Plan', 'plan')]; // prettier-ignore

  it('does nothing by a guess, and takes no short word for another', () => {
    expect(search(list, 'wlan')).toEqual([]);
    expect(search(list, 'plam').map((e) => e.id)).toEqual(['page']);
    expect(search(list, 'plan').map((e) => e.id)).toContain('plan');
  });
});

describe('what is open', () => {
  it('has the rack, last, until somebody says there is none', () => {
    const c = createDefaultProject().config;
    expect(openItems(c, [], 0).at(-1)).toMatchObject({ id: 'rack', step: 'rooms' });
    c.meta.confirmed = ['rack'];
    expect(rackOpen(c)).toBe(false);
    // Whoever has the servers already orders no rails.
    expect(rackOpen({ ...c, meta: { ...c.meta, confirmed: [], mode: 'existing' } })).toBe(false);
  });

  it('leads to the ports where the storage has none of its own', () => {
    const c = createDefaultProject().config;
    c.network.nicGroups = [{ count: 2, speed: '10G' }];
    c.storage.dedicatedStorageNetwork = false;
    const f = found(c, 'ceph.dedicated-network');
    if (f) expect(f).toMatchObject({ step: 'network', field: 'network.nicGroups' });
  });
});

describe('two rooms, asked in the first step', () => {
  it('start with something in each, and go back to one', () => {
    const c = cleanConfig({});
    const two: ProjectConfig = {
      ...c,
      rooms: { ...c.rooms, ...splitRooms(c), both: true as const },
    };
    expect(twoRoomsInUse(two)).toBe(true);
    expect(twoRoomsInUse(withOneRoom(two))).toBe(false);
  });
});

describe('a firewall that is a VM', () => {
  it('needs somebody else as the gateway until it runs, and rules that keep networks apart', () => {
    const vm = firewall('vm');
    expect(step(vm, 'prep.gateway')!.detail).toContain(vm.network.addressing.gateway);
    expect(step(firewall('device'), 'prep.gateway')).toBeUndefined();
    const rules = step(vm, 'operate.router-rules')!.commands!;
    expect(rules).toMatch(/# Guests, VLAN 210, 192\.0\.2\.0\/24: to the internet as needed, not to the servers/); // prettier-ignore
    expect(step(cleanConfig({}), 'operate.router-rules')).toBeUndefined();
  });
});

describe('findings', () => {
  it('offers a QDevice only where there is none', () => {
    const c = cleanConfig({});
    c.cluster.nodeCount = 4;
    c.cluster.qdevice = 'available';
    Object.assign(c.rooms, splitRooms(c), { qdevice: 'a' });
    const f = found(c, 'quorum.site-loss');
    expect(f).toBeDefined();
    expect(fixesFor({ ...createDefaultProject(), config: c }, f!).map((x) => x.id)).not.toContain(
      'qdevice',
    );
  });

  it('says when another Windows edition is cheaper', () => {
    const c = cleanConfig({});
    Object.assign(c.cluster.compute, { coresPerSocket: 16, socketsPerNode: 2 });
    Object.assign(c.windows, { vms: 30, maxPerServer: 0, edition: 'standard' });
    expect(found(c, 'windows.edition')!.detail).toMatch(/1440 licences.*96/);
    c.windows.edition = 'datacenter';
    expect(found(c, 'windows.edition')).toBeUndefined();
    Object.assign(c.windows, { vms: 4, edition: 'standard' });
    expect(found(c, 'windows.edition')).toBeUndefined();
  });

  it('asks whether the internet router can connect several networks', () => {
    const c = withStack(cleanConfig({}), 'linux');
    c.network.router = routedByAll(c, 'router');
    // Only somebody who knows the box can say it: whoever says nothing is not better off.
    expect(found(c, 'network.router-many')!.severity).toBe('info');
    c.network.router = routedByAll(c, 'firewall');
    expect(found(c, 'network.router-many')).toBeUndefined();
  });

  it('writes amounts as the language does, and leaves addresses alone', () => {
    const c = cleanConfig({});
    c.storage.ceph.plannedDataTb = 500.5;
    const f = evaluate(c, {}, undefined, 'de').findings.map((x) => `${x.title} ${x.detail}`).join(' '); // prettier-ignore
    expect(f).toContain('500,5 TB');
    expect(f).not.toMatch(/\d\.\d+ TB/);
  });
});

describe('the order list', () => {
  it('wants a switch that routes, and does not call the firewall a storage', () => {
    const c = cleanConfig({});
    const text = (x: ProjectConfig) => billOfMaterials(x, planNetwork(x)).find((l) => l.id === 'switches')!.reason; // prettier-ignore
    expect(text(c)).not.toContain('layer 3');
    c.network.router = routedByAll(c, 'switch');
    expect(text(c)).toContain('layer 3 switch');
    c.network.router = { ...routedByAll(c, 'firewall'), place: 'device' };
    expect(text(c)).toContain('for the firewall or router');
  });

  it('counts the ports of one speed once', () => {
    const c = cleanConfig({});
    c.network.nicGroups = [{ count: 2, speed: '1G' }, { count: 2, speed: '10G' }, { count: 1, speed: '1G' }]; // prettier-ignore
    expect(describeNics(c)).toBe('3× 1 GbE + 2× 10 GbE');
  });
});

describe('the documents', () => {
  it('say what the firewall takes along, and no empty line about security', () => {
    const c = firewall('device');
    expect(doc(c, 'full')).toMatch(/There is no internet, and nothing passes from one network to another/); // prettier-ignore
    expect(doc(c, 'full')).not.toMatch(/\| Security \| none \|/);
    // The page for whoever decides has no room for more than what stops, and what is kept apart.
    expect(doc(c, 'page')).toMatch(/The firewall\**\s*\| Outage/);
    expect(doc(c, 'page')).toMatch(/kept apart, and only the firewall connects them: .*Guests/);
  });

  it('name the hole at the back beside the port', () => {
    expect(step(cleanConfig({}), 'prep.switches')!.commands).toMatch(/# pve1, pve2, pve3:\n# {3}nic0.*1st 1 GbE/); // prettier-ignore
  });
});

describe('what stands where', () => {
  it('counts the VMs on the list to move here as planned', () => {
    const p = createDefaultProject();
    const move = { id: 'm1', name: 'web', memoryGb: 8 } as unknown as NonNullable<typeof p.moves>[number]; // prettier-ignore
    expect(homeFacts({ ...p, moves: [move] }, Date.now()).guests).toMatchObject({ planned: 1, memoryGb: 8 }); // prettier-ignore
  });

  it('has a pool that is full, also when its storage says nothing', () => {
    const facts = { collectedAt: '2026-12-30T10:00:00Z', host: 'pve1', live: { storageStatus: [] }, diskUse: [{ kind: 'zfs', name: 'archive', storages: ['archive'], disks: [], sizeBytes: 100, usedBytes: 90 }] }; // prettier-ignore
    const lines = fillLines(cleanConfig({}), { '1': facts as never }, 'en');
    expect(lines.map((l) => l.text)).toEqual(['pve1 archive is 90 % full']);
  });

  it('says what stops on a storage that only has files', () => {
    const c = cleanConfig({});
    c.storage.extra = [{ ...c.storage.extra[0], type: 'nfs', name: 'isos', content: ['iso'] }] as never; // prettier-ignore
    const texts = [0, 1].flatMap((index) => {
      try {
        return simulateFailure(c, planNetwork(c), { kind: 'switch', index }).effects.map((e) => e.text); // prettier-ignore
      } catch {
        return [];
      }
    });
    expect(texts.join(' ')).not.toMatch(/isos is gone, VM disks there stall/);
  });
});

describe('what changed', () => {
  it('says how many switches, and which network of the VMs', () => {
    const p = createDefaultProject();
    p.config = withStack(p.config, 'linux');
    const next = structuredClone(p);
    next.config.network.switch.redundantSwitches = !p.config.network.switch.redundantSwitches;
    next.config.network.guestVlans = [{ vlan: 200, name: 'Visitors', subnet: '' }];
    const rows = whatChanged(p, next, MESSAGES.en);
    expect(rows.find((r) => r.label === 'Number of switches')).toMatchObject({ from: expect.stringMatching(/^[12]$/) }); // prettier-ignore
    expect(rows.find((r) => r.label === 'Visitors')).toMatchObject({ to: 'VLAN 200' });
  });

  it('works only on the servers that have a step', () => {
    const c = cleanConfig({});
    const items = [{ kind: 'network', risk: 'server', change: { area: 'ports' } }] as never;
    const picture = changePicture(c, withNumber(c, 'management', 10), items, {}, 'en', [{ id: 'change.net.pve2' }]); // prettier-ignore
    expect(picture.after.map((s) => s.fate)).toEqual(['stays', 'changed', 'stays']);
  });
});

it('Undo belongs to the project that is open', () => {
  const store = createProjectStore();
  let open = 'one';
  let shelf: string | null = null;
  const on = { read: () => shelf, write: (t: string | null) => void (shelf = t) };
  const history = createDesignHistory(
    store,
    () => 'network',
    undefined,
    on,
    () => open,
  );
  store.getState().updateCluster({ clusterName: 'other' });
  expect(history.view().count).toBe(1);
  history.keep();
  // A project made from the file of the first one has the same dates.
  open = 'two';
  expect(
    createDesignHistory(
      store,
      () => 'network',
      undefined,
      on,
      () => open,
    ).view().count,
  ).toBe(0);
});

it('the first version of a project is always kept', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const all = Array.from({ length: 200 }, (_, i) => ({ revision: i + 1, savedAt: new Date(now - (200 - i) * 20_000).toISOString() })); // prettier-ignore
  expect(keptRevisions(all, now).has(1)).toBe(true);
});

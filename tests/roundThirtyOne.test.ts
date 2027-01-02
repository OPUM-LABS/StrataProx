// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { answerKnown } from '../service/deploy.ts';
import { addressApart, moveHints, movesCsv, notHereYet, parseMoves } from '../src/engine/moves.ts';
import { moveTargets } from '../src/engine/moveTargets.ts';
import { againstDisk, diskRoles, diskRulesOf, swapNews } from '../src/engine/diskRoles.ts';
import { approvalNow, validApproval } from '../src/engine/approval.ts';
import { buildChangePlan, changeOrder } from '../src/engine/changePlan.ts';
import { cableTables } from '../src/engine/cableTable.ts';
import { canBeRead, provenSteps } from '../src/engine/changeChecks.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { linkVlans } from '../src/engine/switchPortPlan.ts';
import { logLines } from '../src/engine/changeLog.ts';
import { withSeenAnswers } from '../src/engine/confirm.ts';
import { guestNetworks } from '../src/engine/guestGuide.ts';
import { guestSpace } from '../src/engine/guestSpace.ts';
import { withDiskKept } from '../src/engine/guestStatus.ts';
import { checkGuest } from '../src/engine/guestCompare.ts';
import { withVlansInUse } from '../src/engine/guestVlans.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { peerEffects, preferredSwitch } from '../src/engine/peerFailure.ts';
import { withWaysKept } from '../src/engine/plugIn.ts';
import { plainLinks } from '../src/engine/cables.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { onTheWay, orderState, sentNow, sentOf } from '../src/lib/ordered.ts';
import { toOrder } from '../src/engine/billOfMaterials.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import {
  ChangeSchema,
  MoveSchema,
  type ProjectConfig,
  type ProjectData,
  type Repair,
} from '../src/model/schema.ts';
import { withoutSwitches, withSwitchCount } from '../src/model/switchEdit.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** What the thirty-first round of testers found, and the faults of the fixes of the thirtieth. */

const START = '2027-01-01T12:00:00.000Z';
const LATER = '2027-01-01T13:00:00.000Z';
const imported = (): ProjectData => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return structuredClone(r.project);
};

describe('a boot disk', () => {
  const project = (() => {
    const p = imported();
    const disk = (name: string, serial: string) => ({ ...p.servers['1']!.disks[0]!, name, serial, used: true }); // prettier-ignore
    const f = p.servers['1']!;
    f.disks = [disk('sda', 'BOOT-ONE'), disk('sdb', 'BOOT-TWO')];
    f.diskUse = [{ kind: 'system', name: 'rpool', storages: [], disks: ['sda', 'sdb'] }];
    return p;
  })();
  const repair: Repair = { kind: 'boot-disk', node: 1 };
  const change = ChangeSchema.parse({ name: 'x', startedAt: START, before: project.config, guests: project.guests, repair, disksWere: diskRoles(project.servers['1']) }); // prettier-ignore
  const swapped = (system: string[]) => {
    const servers = structuredClone(project.servers);
    for (const f of Object.values(servers)) f.collectedAt = LATER;
    const f = servers['1']!;
    f.disks = f.disks.map((d) => (d.name === 'sdb' ? { ...d, serial: 'BOOT-NEW' } : d));
    f.diskUse = [{ kind: 'system', name: 'rpool', storages: [], disks: system }];
    return servers;
  };
  const ask = (blank: string, text: string, servers: typeof project.servers) =>
    againstDisk(blank, text, diskRulesOf(change, 'pve1', servers)!, {}, 'en');

  it('that is still in the server is not the one that left', () => {
    const servers = swapped(['sda']);
    expect(ask('OLD-PARTITION', 'sda3', servers)).toContain('still in the server');
    expect(ask('OLD-PARTITION', 'sdb3', servers)).toBe('');
    expect(ask('HEALTHY-DISK', 'ata-X_BOOT-TWO', servers)).toContain('no longer in');
    expect(ask('HEALTHY-DISK', 'ata-X_BOOT-ONE', servers)).toBe('');
  });
  it('is replaced by what ZFS itself calls failed, never by a name somebody typed', () => {
    for (const servers of [project.servers, swapped(['sda'])]) {
      const plan = buildChangePlan(
        project.config,
        change,
        'en',
        servers,
        undefined,
        project.guests,
      );
      const copy = plan.change.find((s) => s.id.endsWith('.boot.copy'))!;
      const replace = copy.commands!.split('\n').find((l) => l.startsWith('zpool replace'))!;
      expect(replace).toMatch(/^zpool replace -f rpool "\$\{OLD:\?[^}]+\}" /);
      expect(copy.commands).not.toContain('<OLD-PARTITION>');
      expect(copy.commands).toMatch(
        /^OLD=\$\(zpool status .*\|\| zpool status rpool \| awk '.*OFFLINE\|UNAVAIL/m,
      );
    }
  });
  it('the good one that fell out of the mirror is said', () => {
    expect(swapNews(change, swapped(['sdb'])['1'], 'en').wrong.join()).toContain('BOOT-ONE');
    expect(swapNews(change, swapped(['sda', 'sdb'])['1'], 'en').wrong).toEqual([]);
  });
  it('nobody has proven stays so: in the check afterwards and in the history', () => {
    const servers = swapped(['sda', 'sdb']);
    const plan = buildChangePlan(project.config, change, 'en', servers, undefined, project.guests);
    const proven = provenSteps(plan, change, project.config, servers, () => true, Date.parse(LATER), 'en', project.guests); // prettier-ignore
    expect(proven.some((k) => k.startsWith('change.after.health'))).toBe(false);
    const s = createProjectStore(undefined, () => new Date(LATER));
    s.getState().loadProject({ ...project, servers, change });
    s.getState().finishChange('Before', 0, [], [], ['Make the new disk bootable']);
    expect(logLines(s.getState().history!.at(-1)!, 'en').join()).toContain('no read has shown it');
  });
  it('that left during a change somebody cancelled is in the history', () => {
    const s = createProjectStore(undefined, () => new Date(LATER));
    s.getState().loadProject({ ...project, servers: swapped(['sda']), change });
    s.getState().cancelChange();
    expect(logLines(s.getState().history!.at(-1)!, 'en').join()).toContain('BOOT-TWO');
  });
});

describe('networks', () => {
  const two = (edit: (c: ProjectConfig) => void = () => undefined): ProjectConfig => {
    const c = withSwitchCount(createDefaultConfig(new Date(0)), 2);
    c.cluster.nodeCount = 4;
    c.network.switch.lacp8023ad = false;
    edit(c);
    return c;
  };

  it('the QDevice is looked for where its network is, on the page of the broken cable too', () => {
    const c = two((x) => {
      x.cluster.qdevice = 'available';
      x.cluster.qdeviceDualUplink = true;
    });
    const plan = planNetwork(c);
    const first = preferredSwitch(c, plan, 'qdevice');
    const mgmt = preferredSwitch(c, plan, 'backup');
    expect(first).toBe(mgmt);
    const line = peerEffects(c, plan, [0, 1], 'en').map((e) => e.text).find((x) => x.includes('QDevice has ports on both')); // prettier-ignore
    expect(line).toContain(`which use Switch ${'AB'[first!]}`);
  });

  it('a VLAN of guests beside the SDN is one of the design, and no new network takes it', () => {
    const p = createDefaultProject();
    p.config.meta.running = true;
    const { sdn } = p.config.network;
    const tag = Math.max(...sdn.vnets.map((v) => v.tag)) + 10;
    const s = createProjectStore(undefined, () => new Date(START));
    s.getState().loadProject(p);
    s.getState().saveGuest({ ...imported().guests[0]!, id: 950, network: `vmbr0 VLAN ${tag}`, address: `10.10.${tag}.14/24`, seen: true, draft: false }); // prettier-ignore
    const { config, guests } = s.getState();
    const c = withVlansInUse(config, guests);
    expect(c.network.guestVlans).toEqual([{ vlan: tag, name: '', subnet: `10.10.${tag}.0/24` }]);
    const plan = planNetwork(c);
    const link = plan.links.find((l) => l.bridge === 'vmbr0')!;
    expect(linkVlans(c, plan, link).tagged).toContain(tag);
    expect(guestNetworks(c, plan).some((n) => n.id === `vmbr0 VLAN ${tag}`)).toBe(true);
    s.getState().completeByRead();
    expect(s.getState().config.network.guestVlans).toHaveLength(1);
    s.getState().addVnet();
    expect(s.getState().config.network.sdn.vnets.at(-1)!.tag).not.toBe(tag);
  });

  it('a VNet too many on the servers is no match', () => {
    const p = imported();
    p.config.network.stack = 'sdn';
    const on = (name: string) => {
      for (const f of Object.values(p.servers)) f.live.ifaces.push({ ...f.live.ifaces[0]!, name, kind: 'bridge' }); // prettier-ignore
    };
    for (const v of p.config.network.sdn.vnets) on(v.id);
    const lines = () => verifyServers(p.config, planNetwork(p.config), p.servers, 'en').cluster.filter((l) => l.state === 'fail').map((l) => l.text).join(); // prettier-ignore
    expect(lines()).not.toContain('not in the design');
    on('vnet777');
    expect(lines()).toContain('vnet777');
  });

  it('of three switches one goes, and the two others keep their way to each other', () => {
    const three = withSwitchCount(two(), 3);
    const linked = withWaysKept(two(), three);
    const after = withWaysKept(linked, withoutSwitches(linked, [2]));
    expect(plainLinks(after).length).toBeGreaterThanOrEqual(plainLinks(linked).length > 0 ? 1 : 0);
  });

  it('the port plan says which port of a device comes first', () => {
    const c = two((x) => {
      x.backup.dualUplink = true;
      x.backup.pbsPlacement = 'dedicated';
    });
    const words = cableTables(c, planNetwork(c)).flatMap((t) => t.rows.flatMap((r) => r.spare ?? [])); // prettier-ignore
    expect(words.filter((w) => w.includes('preferred'))).toHaveLength(words.length / 2);
    expect(words.length).toBeGreaterThan(0);
  });

  it('a switch ticked off and on again has not changed', () => {
    const p = createDefaultProject();
    const q = structuredClone(p);
    q.config.cluster.qdeviceUplink = 'a';
    expect(whatChanged(p, q, MESSAGES.en)).toEqual([]);
  });
});

describe('a backup server that comes later', () => {
  it('is asked for nothing: an empty answer is one as well', () => {
    for (const tag of ['pbs-secret', 'pbs-fingerprint']) {
      expect(answerKnown(tag, {}, true)).toBe('');
      expect(answerKnown(tag, {}, false)).toBeUndefined();
      expect(answerKnown(tag, { secret: 's', fingerprint: 's' }, true)).toBe('s');
    }
    expect(answerKnown('disks', {}, true)).toBeUndefined();
  });
});

describe('room for the VMs that come', () => {
  const store = (sizeTb: number) => {
    const p = imported();
    p.config.storage.primary = 'ceph';
    for (const f of Object.values(p.servers))
      f.live.storageStatus = [{ id: 'vm', type: 'rbd', active: true, usedBytes: 1e9, totalBytes: sizeTb * 1e12 }]; // prettier-ignore
    for (const g of p.guests) Object.assign(g, { storage: 'vm', diskGb: 300, draft: false, disks: [] }); // prettier-ignore
    return p;
  };
  const move = (over: object) => MoveSchema.parse({ id: 'm1', name: 'db', disks: [100], ...over });

  it('counts what the disks that are there can grow to, in one sum', () => {
    const p = store(20);
    const space = guestSpace(p.config, p.guests, p.servers, [move({})])!;
    expect(space.promisedTb).toBeGreaterThan(space.usedTb);
    expect(space.freeTb).toBeCloseTo(Math.max(0, space.limitTb - space.promisedTb), 5);
    const need = (space.promisedTb / 2 ** 30) * 1e12;
    const tight = guestSpace(p.config, p.guests, p.servers, [move({ disks: [(space.limitTb * 1e12) / 2 ** 30 - need / 2] })])!; // prettier-ignore
    expect(tight.fits).toBe('thin');
  });
  it('no longer counts those that are here, and still knows that they take room', () => {
    const p = store(20);
    const moves = [move({ state: 'moved', vmid: 991 }), move({ id: 'm2', vmid: 992 })];
    const space = guestSpace(p.config, p.guests, p.servers, moves)!;
    expect(space.moves.count).toBe(1);
    expect(space.comesTb).toBeGreaterThan(space.moves.tb);
    expect(notHereYet(moves, new Set())).toHaveLength(1);
  });
  it('spreads them over the servers', () => {
    const p = store(20);
    const moves = Array.from({ length: 6 }, (_, i) => move({ id: `m${i + 1}`, memoryGb: 64, evening: 1 })); // prettier-ignore
    expect(new Set([...moveTargets(p.config, p.servers, moves).values()].map((x) => x.host)).size).toBeGreaterThan(1); // prettier-ignore
  });
  it('an address of another network is said, one that fits is not', () => {
    const nets = [{ id: 'n', label: 'n', bridge: 'n', tag: null, gateway: '', subnet: '192.0.2.0/24' }]; // prettier-ignore
    expect(addressApart(move({ network: 'n', address: '198.51.100.7' }), nets)).not.toBeNull();
    expect(addressApart(move({ network: 'n', address: '192.0.2.7' }), nets)).toBeNull();
    expect(moveHints(move({ network: 'n', address: '198.51.100.7' }), undefined, nets)).toContain('address'); // prettier-ignore
  });
  it('a table filled in comes back with its numbers and notes', () => {
    const c = createDefaultConfig(new Date(0));
    const had = [move({ vmid: 301, note: 'bound to its card', evening: 2 })];
    const r = parseMoves(movesCsv(had, 'de'), c, planNetwork(c));
    expect(r.ok && r.moves[0]).toMatchObject({ vmid: 301, note: 'bound to its card', evening: 2 });
    expect(movesCsv([], 'en')).not.toContain('State');
  });
});

describe('an order', () => {
  const store = () => {
    const p = createDefaultProject();
    p.config.meta.running = true;
    p.config.storage.primary = 'ceph';
    const s = createProjectStore(undefined, () => new Date(START));
    s.getState().loadProject(p);
    return s;
  };
  const lines = (s: ReturnType<typeof store>) =>
    toOrder(changeOrder(s.getState().change!.before, s.getState().config));

  it('is in one place, however often its change is cancelled and begun again', () => {
    const s = store();
    for (let i = 0; i < 3; i++) {
      s.getState().startChange('Add pve4');
      s.getState().updateCluster({ nodeCount: 4 });
      if (i === 0) s.getState().setOrdered(sentNow(lines(s)));
      expect(orderState(lines(s), s.getState().change!).ordered).toBe(true);
      expect(onTheWay(s.getState())).toHaveLength(0);
      s.getState().cancelChange();
      expect(onTheWay(s.getState())).toHaveLength(1);
    }
    // A change about something else has nothing to do with it, and does not lose it either.
    s.getState().startChange('Names');
    expect(sentOf(s.getState().change!, lines(s))).toBeUndefined();
    s.getState().finishChange('Before');
    expect(onTheWay(s.getState()).map((h) => h.sentFor)).toEqual(['Add pve4']);
  });
  it('a new server needs its disks before the others give theirs away', () => {
    const s = store();
    s.getState().updateCeph({ osdsPerNode: 4 });
    s.getState().startChange('Add pve4');
    s.getState().updateCluster({ nodeCount: 4 });
    s.getState().updateCeph({ osdsPerNode: 3 });
    const osd = lines(s).find((l) => l.id.startsWith('osd-'));
    expect(osd?.count).toBe(3);
  });
  it('a price ends no approval of a cluster that runs', () => {
    const s = store();
    const at = approvalNow(pickProjectData(s.getState()), { name: 'A', company: '' }, START);
    const p = { ...pickProjectData(s.getState()), approval: at };
    expect(validApproval({ ...p, config: { ...p.config, order: { prices: { x: 1 } } } })).not.toBeNull(); // prettier-ignore
  });
});

describe('what a paper says of a cluster that runs', () => {
  it('one update is no monthly routine, and only root is what the servers tell', () => {
    const p = imported();
    p.config.meta.unread = [...(p.config.meta.unread ?? []), 'operations.only-root'];
    const log = (...days: string[]) => days.map((day) => ({ task: 'operate.updates', result: 'ok' as const, day })); // prettier-ignore
    const answers = (l: ReturnType<typeof log>) => withSeenAnswers(p.config, p.servers, undefined, l).meta.answers?.updates; // prettier-ignore
    expect(answers(log('2027-01-02'))).toBeUndefined();
    expect(answers(log('2026-12-02', '2027-01-02'))).toBe('yes');
    for (const f of Object.values(p.servers))
      f.access = { users: [{ id: 'root@pam', on: true, until: 0 } as never], groups: [], roles: [], acl: [], pools: [], tokens: [], realms: [] }; // prettier-ignore
    const c = withSeenAnswers(p.config, p.servers);
    expect(c.meta.unread).not.toContain('operations.only-root');
  });

  const sheet = (p: ProjectData): string => {
    p.config.report.level = 'emergency';
    return JSON.stringify(buildReport(p, { now: new Date(LATER) }).report.chapters);
  };
  it('with as many servers off as it can take, nobody promises more', () => {
    const p = imported();
    p.config.cluster.haRequired = true;
    const names = Object.values(p.servers).map((f) => f.host);
    const off = names.at(-1)!;
    for (const f of Object.values(p.servers)) {
      if (f.host === off) continue;
      f.collectedAt = LATER;
      f.live.online = names.filter((n) => n !== off);
    }
    expect(sheet(p)).toContain('the cluster has no majority');
    expect(sheet(p)).not.toContain('guests under high availability start on another server after');
    const node = names.length;
    const change = ChangeSchema.parse({ name: 'x', startedAt: START, before: p.config, guests: p.guests, repair: { kind: 'server', node } }); // prettier-ignore
    expect(sheet({ ...p, change })).toContain(`${off} is being replaced`);
  });

  it('a disk somebody wants elsewhere has not moved by that', () => {
    const p = imported();
    const was = { ...p.guests[0]!, seen: true, draft: false, storage: 'vm' };
    const now = withDiskKept({ ...was, storage: 'archive' }, was);
    expect(now.storageWas).toBe('vm');
    const live = Object.values(p.servers).flatMap((f) => f.guests.list ?? []);
    expect(checkGuest(now, live).differences.join()).toContain('archive');
    expect(withDiskKept({ ...now, storage: 'vm' }, now).storageWas).toBeUndefined();
    const { storageWas, ...moved } = now;
    expect([storageWas, withDiskKept(moved, now).storageWas]).toEqual(['vm', undefined]);
  });

  it('a read proves what the page beside it reads as done', () => {
    for (const id of ['vnets', 'ha.resources', 'security.ssh', 'alerts.target'])
      expect(canBeRead(`change.${id}`), id).toBe(true);
    for (const id of ['ha.policy', 'alerts.ceph', 'repair.pve1.boot'])
      expect(canBeRead(`change.${id}`), id).toBe(false);
    const p = imported();
    p.config.network.stack = 'sdn';
    const before = structuredClone(p.config);
    p.config.network.sdn.vnets.push({ id: 'vnet130', alias: '', tag: 130, subnet: '', gateway: '', snat: false }); // prettier-ignore
    for (const f of Object.values(p.servers)) {
      f.collectedAt = LATER;
      for (const v of before.network.sdn.vnets) f.live.ifaces.push({ ...f.live.ifaces[0]!, name: v.id, kind: 'bridge' }); // prettier-ignore
    }
    const change = ChangeSchema.parse({ name: 'x', startedAt: START, before, guests: p.guests });
    const plan = buildChangePlan(p.config, change, 'en', p.servers, undefined, p.guests);
    const step = plan.change.find((s) => s.id === 'change.vnets')!;
    const proven = () => provenSteps(plan, change, p.config, p.servers, () => false, Date.parse(LATER), 'en', p.guests); // prettier-ignore
    expect(proven()).not.toContain(step.key);
    for (const f of Object.values(p.servers)) f.live.ifaces.push({ ...f.live.ifaces[0]!, name: 'vnet130', kind: 'bridge' }); // prettier-ignore
    expect(proven()).toContain(step.key);
  });
});

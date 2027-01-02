// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { blockerText, buildChangePlan, safetyNet } from '../src/engine/changePlan.ts';
import { diffNetwork } from '../src/engine/networkChange.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { commandBlocks } from '../src/lib/commandBlocks.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { fakeCluster } from './clusterFixture.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;
const imported = () => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const diff = (id: string, edit: (c: ProjectConfig) => void) => {
  const before = sample(id);
  const after = structuredClone(before);
  edit(after);
  return diffNetwork(before, after);
};

describe('network changes on a running cluster (v1.9 item 2)', () => {
  it('finds nothing when the network is the same, or only the switch size changes', () => {
    expect(diff('ceph-3-node', () => {})).toEqual({ changes: [], unplanned: [] });
    expect(diff('ceph-3-node', (c) => void (c.network.switch.portsPerSwitch = 48))).toEqual({
      changes: [],
      unplanned: [],
    });
  });

  it('classes a new VNet as no interruption, and its removal too', () => {
    const before = sample('ceph-3-node');
    expect(before.network.stack).toBe('sdn');
    const after = structuredClone(before);
    after.network.sdn.vnets.push({ ...before.network.sdn.vnets[0]!, id: 'vnet300', tag: 300 });
    expect(diffNetwork(before, after).changes).toEqual([
      { change: { area: 'vnet', op: 'add', id: 'vnet300' }, risk: 'none' },
    ]);
    expect(diffNetwork(after, before).changes).toEqual([
      { change: { area: 'vnet', op: 'remove', id: 'vnet300' }, risk: 'none' },
    ]);
  });

  it('classes MTU, ports, bonds and the gateway as one server at a time', () => {
    const d = diff('ceph-3-node', (c) => {
      c.network.jumboFramesStorage = !c.network.jumboFramesStorage;
      c.network.switch.lacp8023ad = !c.network.switch.lacp8023ad;
      c.network.addressing.gateway = '10.10.10.254';
    });
    expect(d.changes.map((x) => [x.change.area, x.risk])).toEqual([
      ['gateway', 'server'],
      ['ports', 'server'],
      ['mtu', 'server'],
    ]);
  });

  it('classes addresses and Corosync networks as the whole cluster', () => {
    const d = diff('ceph-3-node', (c) => {
      c.network.addressing.firstHostId = 21;
      c.network.addressing.vlans.corosync1 = { id: 22, subnet: '10.10.22.0/24' };
    });
    expect(d.changes).toEqual([
      { change: { area: 'addresses' }, risk: 'cluster' },
      { change: { area: 'corosync' }, risk: 'cluster' },
    ]);
    // With Ceph, a new first host ID moves the monitors too.
    expect(d.unplanned).toEqual(['cephNetwork']);
  });

  it('moves from Linux bridges to SDN with every VNet new', () => {
    const before = sample('standalone');
    expect(before.network.stack).toBe('linux');
    const after = structuredClone(before);
    after.network.stack = 'sdn';
    after.network.sdn.vnets = [
      { id: 'vnet100', alias: 'VMs', tag: 100, subnet: '', gateway: '', snat: false },
    ];
    expect(diffNetwork(before, after).changes.map((x) => x.change)).toEqual([
      { area: 'stack', to: 'sdn' },
      { area: 'vnet', op: 'add', id: 'vnet100' },
    ]);
  });

  it('does not plan a new Ceph subnet, server names or switching VLANs off, and says why', () => {
    const d = diff('ceph-3-node', (c) => {
      c.network.addressing.vlans.cephCluster = { id: 31, subnet: '10.20.31.0/24' };
      c.network.addressing.nodeNamePrefix = 'node';
      c.network.switch.vlan8021q = false;
    });
    expect(d.unplanned).toEqual(['switchVlans', 'rename', 'cephNetwork']);
    // Only a new tag on the same Ceph subnet is a change one server at a time.
    const tag = diff('ceph-3-node', (c) => {
      c.network.addressing.vlans.cephCluster = {
        ...c.network.addressing.vlans.cephCluster!,
        id: 99,
      };
    });
    expect(tag.changes).toEqual([
      { change: { area: 'vlan', op: 'change', role: 'cephCluster' }, risk: 'server' },
    ]);
  });
});

describe('the network safety net (v1.9 item 3)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig, safetyMinutes?: number) =>
    buildChangePlan(target, {
      name: 'test',
      startedAt: NOW.toISOString(),
      before,
      ...(safetyMinutes ? { safetyMinutes } : {}),
    });

  it('changes the network one server at a time, each behind a timer that puts it back', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.jumboFramesStorage = !before.network.jumboFramesStorage;
    const steps = change(before, target).change;
    // A server that loses its network for long is not restarted by HA, which would also end
    // the timer.
    expect(steps.map((s) => s.id)).toEqual([
      'change.network.ha-off',
      'change.net.pve1',
      'change.net.pve2',
      'change.net.pve3',
      'change.network.ha-on',
      'change.mtu.check',
    ]);
    const pve2 = steps[2]!;
    const lines = pve2.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/^cp \/etc\/network\/interfaces /)).toBeLessThan(at(/^systemd-run /));
    expect(at(/^systemd-run /)).toBeLessThan(at(/^ifreload -a$/));
    expect(at(/^ifreload -a$/)).toBeLessThan(at(/^ping -c 3 /));
    expect(lines.at(-1)).toMatch(/^systemctl stop strataprox-netback\.timer/);
    // Copied together with the checks it would stop the way back although one failed.
    const blocks = commandBlocks(pve2.commands!, 'en').filter((b) => b.kind === 'code');
    expect(blocks.at(-1)!.lines.map((l) => l.code)).toEqual(['systemctl stop strataprox-netback.timer']); // prettier-ignore
    expect(lines[at(/^systemd-run /)]).toContain('--on-active=5min');
    // MTU alone needs no maintenance mode.
    expect(pve2.commands).not.toContain('node-maintenance');
    expect(pve2.files[0]!.name).toBe('/etc/network/interfaces');
    expect(pve2.files[0]!.download).toBe('interfaces.pve2');
    // The step is valid shell, comments and all.
    const r = spawnSync('bash', ['-n'], { input: pve2.commands, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
  });

  it('gives no file that names cards the server does not have', () => {
    const { config: before, servers } = imported();
    const target = structuredClone(before);
    target.network.jumboFramesStorage = !before.network.jumboFramesStorage;
    const steps = (reads: typeof servers) =>
      buildChangePlan(target, { name: 'x', startedAt: NOW.toISOString(), before }, 'en', reads)
        .change.filter((s) => s.id.startsWith('change.net.')); // prettier-ignore
    expect(steps(servers).every((s) => s.files.length === 1)).toBe(true);
    const renamed = structuredClone(servers);
    for (const i of renamed['1']!.live.ifaces) if (/^e/.test(i.name)) i.name = `nic${i.name}`;
    const [one, two] = steps(renamed);
    expect(one!.files).toEqual([]);
    expect(one!.commands).not.toContain('ifreload');
    expect(one!.title).toBe('Correct the names of the network cards of pve1');
    expect(two!.files).toHaveLength(1);
  });

  it('gives no steps that would take the network away from the monitors of Ceph', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.addressing.vlans.cephPublic.id = 77;
    const p = change(before, target);
    expect(p.blockers).toMatchObject([{ kind: 'ceph-network' }]);
    expect(blockerText(p.blockers[0]!, 'en').text).toContain('the monitors lose their majority');
  });

  it('moves guests off while ports change, and takes the minutes from the change', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.switch.lacp8023ad = !before.network.switch.lacp8023ad;
    const pve1 = change(before, target, 10).change[0]!;
    expect(pve1.commands).toMatch(/^# .*\nha-manager crm-command node-maintenance enable pve1/);
    expect(pve1.commands).toContain('--on-active=10min');
    expect(pve1.commands!.split('\n').at(-1)).toBe(
      'ha-manager crm-command node-maintenance disable pve1',
    );
  });

  it('plans no server step for changes that interrupt nothing', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.sdn.vnets.push({ ...before.network.sdn.vnets[0]!, id: 'vnet300', tag: 300 });
    expect(change(before, target).change.some((s) => s.id.startsWith('change.net.'))).toBe(false);
  });

  it('puts the old file back and reloads when the timer fires', () => {
    const dir = mkdtempSync(join(tmpdir(), 'netback-'));
    try {
      const [, timer] = safetyNet(5, { copy: '', timer: () => '' });
      const restore = /\/bin\/sh -c '([^']+)'/.exec(timer!)![1]!;
      mkdirSync(join(dir, 'etc/network'), { recursive: true });
      mkdirSync(join(dir, 'root'));
      mkdirSync(join(dir, 'bin'));
      writeFileSync(join(dir, 'root/interfaces.strataprox-before'), 'old\n');
      writeFileSync(join(dir, 'etc/network/interfaces'), 'broken\n');
      writeFileSync(join(dir, 'bin/ifreload'), `#!/bin/sh\necho "ifreload $*" >> "${dir}/log"\n`);
      chmodSync(join(dir, 'bin/ifreload'), 0o755);
      const local = restore.replaceAll('/root/', `${dir}/root/`).replaceAll('/etc/', `${dir}/etc/`);
      const r = spawnSync('/bin/sh', ['-c', local], {
        env: { PATH: `${dir}/bin:/usr/bin:/bin` },
        encoding: 'utf8',
      });
      expect(r.status, r.stderr).toBe(0);
      expect(readFileSync(join(dir, 'etc/network/interfaces'), 'utf8')).toBe('old\n');
      expect(readFileSync(join(dir, 'log'), 'utf8')).toBe('ifreload -a\n');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps the minutes within 1 to 60 in the store', () => {
    const store = createProjectStore(memory(), () => NOW);
    store.getState().startChange('MTU');
    store.getState().setSafetyMinutes(0);
    store.getState().setSafetyMinutes(61);
    expect(store.getState().change!.safetyMinutes).toBeUndefined();
    store.getState().setSafetyMinutes(15);
    expect(store.getState().change!.safetyMinutes).toBe(15);
  });
});

describe('new and removed VLANs and VNets (v1.9 item 4)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }).change;
  const withVnet = (c: ProjectConfig) => {
    const t = structuredClone(c);
    t.network.sdn.vnets.push({
      id: 'vnet300',
      alias: 'Lab',
      tag: 300,
      subnet: '10.10.30.0/24',
      gateway: '10.10.30.1',
      snat: false,
    });
    return t;
  };

  it('adds a VNet: the trunks first, then once for the cluster, applied', () => {
    const before = sample('ceph-3-node');
    const steps = change(before, withVnet(before));
    expect(steps.map((s) => s.id)).toEqual(['change.vlans.switch-add', 'change.vnets']);
    expect(steps[0]!.commands).toMatch(/: VLAN 300 tagged$/m);
    expect(steps[0]!.commands).toContain('pve1');
    const vnets = steps[1]!.commands!;
    expect(vnets).toContain('pvesh create /cluster/sdn/vnets --vnet vnet300 --zone');
    expect(vnets).toContain(
      'pvesh create /cluster/sdn/vnets/vnet300/subnets --subnet 10.10.30.0/24 --type subnet --gateway 10.10.30.1',
    );
    expect(vnets).toMatch(/pvesh set \/cluster\/sdn /);
  });

  it('removes a VNet only once no guest uses it, and the trunks last', () => {
    const target = sample('ceph-3-node');
    const before = withVnet(target);
    const steps = change(before, target);
    expect(steps.map((s) => s.id)).toEqual(['change.vnets', 'change.vlans.switch-remove']);
    const lines = steps[0]!.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(lines[at(/^grep /)]).toContain('"bridge=vnet300(,|$)"');
    expect(at(/^grep /)).toBeLessThan(
      at(/^pvesh delete \/cluster\/sdn\/vnets\/vnet300\/subnets\//),
    );
    expect(lines[at(/subnets\//)]).toMatch(/subnets\/\w+-10\.10\.30\.0-24$/);
    expect(at(/subnets\//)).toBeLessThan(at(/^pvesh delete \/cluster\/sdn\/vnets\/vnet300$/));
    expect(steps[1]!.commands).toMatch(/: VLAN 300 tagged$/m);
  });

  it('creates the zone and every VNet when a cluster moves to SDN', () => {
    const before = sample('ceph-3-node');
    before.network.stack = 'linux';
    const target = sample('ceph-3-node');
    const ids = change(before, target).map((s) => s.id);
    // The servers' own files stay the same, so none of them is touched.
    expect(ids).toEqual(['change.vnets']);
    const vnets = change(before, target).find((s) => s.id === 'change.vnets')!.commands!;
    expect(vnets).toContain('pvesh create /cluster/sdn/zones');
    expect(vnets).toMatch(/qm set <VMID> --net0 virtio,bridge=vnet\d+/);
  });

  it('moves guests to the new tag when the guest VLAN changes without SDN', () => {
    const before = sample('ceph-3-node');
    before.network.stack = 'linux';
    const target = structuredClone(before);
    const old = before.network.addressing.vlans.vm!;
    target.network.addressing.vlans.vm = { ...old, id: 301 };
    const steps = change(before, target);
    const guests = steps.find((s) => s.id === 'change.vlans.guests')!;
    expect(guests.commands).toContain(`grep -lE "tag=${old.id}([,]|$)"`);
    expect(guests.commands).toContain('tag=301');
    const ids = steps.map((s) => s.id);
    expect(ids.indexOf('change.vlans.switch-add')).toBeLessThan(ids.indexOf('change.vlans.guests'));
    expect(ids.indexOf('change.vlans.guests')).toBeLessThan(
      ids.indexOf('change.vlans.switch-remove'),
    );
  });

  it('puts a new host VLAN on the trunks before the servers use it', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    const m = before.network.addressing.vlans.migration;
    expect(m).toBeDefined();
    target.network.addressing.vlans.migration = { ...m!, id: 77 };
    const ids = change(before, target).map((s) => s.id);
    expect(ids[0]).toBe('change.vlans.switch-add');
    expect(ids.slice(2, 5)).toEqual(['change.net.pve1', 'change.net.pve2', 'change.net.pve3']);
    expect(ids.at(-1)).toBe('change.vlans.switch-remove');
  });
});

describe('MTU on a running cluster (v1.9 item 5)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }).change;
  const jumbo = (on: boolean) => {
    const c = sample('ceph-3-node');
    c.network.jumboFramesStorage = on;
    return c;
  };

  it('raises it: switches first, then each server, then a full-size ping between all', () => {
    const steps = change(jumbo(false), jumbo(true));
    expect(steps.map((s) => s.id)).toEqual([
      'change.mtu.switch',
      'change.network.ha-off',
      'change.net.pve1',
      'change.net.pve2',
      'change.net.pve3',
      'change.network.ha-on',
      'change.mtu.check',
    ]);
    expect(steps[0]!.commands).toMatch(/to pve1: MTU 9216/);
    const check = steps.at(-1)!.commands!.split('\n');
    const pings = check.filter((l) => l.startsWith('ping '));
    expect(pings.every((l) => l.startsWith('ping -M do -s 8972 -c 3 '))).toBe(true);
    // Each server pings both others on every jumbo network, never itself.
    const pve1 = check.slice(check.indexOf('# on pve1:') + 1, check.indexOf('# on pve2:'));
    expect(pve1.length).toBeGreaterThanOrEqual(2);
    expect(pve1.some((l) => / 10\.\d+\.\d+\.11$/.test(l))).toBe(false);
    expect(new Set(pve1).size).toBe(pve1.length);
  });

  it('lowers it: servers first, no switch step, and the check at 1500', () => {
    const steps = change(jumbo(true), jumbo(false));
    expect(steps.map((s) => s.id)).toEqual([
      'change.network.ha-off',
      'change.net.pve1',
      'change.net.pve2',
      'change.net.pve3',
      'change.network.ha-on',
      'change.mtu.check',
    ]);
    expect(steps.at(-1)!.commands).toContain('ping -M do -s 1472 -c 3 ');
    expect(steps.at(-1)!.commands).not.toContain('8972');
  });
});

describe('bonds and ports on a running cluster (v1.9 item 6)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }).change;
  const lacp = (on: boolean) => {
    const c = sample('ceph-3-node');
    c.network.switch.lacp8023ad = on;
    return c;
  };

  it('active-backup to LACP: guests off, the switch side with the server, the bond checked', () => {
    const steps = change(lacp(false), lacp(true));
    // Bonds over both switches need them to act as one: with cables between them.
    expect(steps.map((s) => s.id)).toEqual([
      'change.cables.add',
      'change.net.pve1',
      'change.net.pve2',
      'change.net.pve3',
    ]);
    expect(steps.shift()!.commands!.split('\n')).toHaveLength(2);
    const lines = steps[0]!.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/node-maintenance enable pve1/)).toBeLessThan(at(/^systemd-run /));
    expect(at(/^# {3}switch A, .*: in pve1-bond\d \(LACP\)/)).toBeGreaterThan(at(/^systemd-run /));
    expect(at(/^# {3}switch .*LACP/)).toBeLessThan(at(/^ifreload -a$/));
    expect(lines[at(/^cat \/proc\/net\/bonding\/bond\d/)]).toMatch(/IEEE 802\.3ad; 2 members/);
    expect(at(/^cat \/proc\/net\/bonding/)).toBeGreaterThan(at(/^ifreload -a$/));
    expect(steps[0]!.detail).toMatch(/put the switch ports back as well/);
    // Only pve1's own ports.
    expect(steps[0]!.commands).not.toMatch(/^# {3}switch .* pve2/m);
  });

  it('LACP back to active-backup lists the ports without a LAG', () => {
    const pve2 = change(lacp(true), lacp(false))[1]!;
    expect(pve2.commands).toMatch(/^# {3}switch [AB], .*: no LAG/m);
    expect(pve2.commands).toMatch(/fault-tolerance \(active-backup\)/);
  });

  it('leaves the switch and bonds alone when only the MTU changes', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.jumboFramesStorage = !before.network.jumboFramesStorage;
    const pve1 = change(before, target)[0]!;
    expect(pve1.commands).not.toMatch(/^# {3}switch|\/proc\/net\/bonding/m);
  });
});

describe('addresses and Corosync links on a running cluster (v1.9 item 7)', () => {
  const change = (before: ProjectConfig, target: ProjectConfig) =>
    buildChangePlan(target, { name: 'test', startedAt: NOW.toISOString(), before }).change;

  it('readdresses a second link: HA paused, servers first, then corosync.conf', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.addressing.vlans.corosync1 = { id: 22, subnet: '10.10.22.0/24' };
    const ids = change(before, target).map((s) => s.id);
    const at = (id: string) => ids.indexOf(id);
    expect(at('change.network.ha-off')).toBeLessThan(at('change.net.pve1'));
    expect(at('change.net.pve3')).toBeLessThan(at('change.corosync.conf'));
    expect(at('change.corosync.conf')).toBeLessThan(at('change.network.ha-on'));
    const conf = change(before, target).find((s) => s.id === 'change.corosync.conf')!;
    const lines = conf.commands!.split('\n');
    const line = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(line(/^cp \/etc\/pve\/corosync\.conf \/etc\/pve\/corosync\.conf\.new$/)).toBeLessThan(
      line(/^nano /),
    );
    expect(line(/config_version/)).toBeLessThan(line(/^mv \/etc\/pve\/corosync\.conf\.new /));
    expect(conf.commands).toContain('#   pve2: ring0_addr: 10.10.20.12, ring1_addr: 10.10.22.12');
    // Link 0 keeps its addresses: quorum holds, no override needed.
    expect(conf.commands).not.toMatch(/pvecm expected|restart corosync/);
    expect(conf.detail).toMatch(/stays quorate/);
  });

  it('takes a link out of corosync.conf before the servers lose it', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.oneCorosyncLink = true;
    const ids = change(before, target).map((s) => s.id);
    expect(ids.indexOf('change.corosync.conf')).toBeLessThan(ids.indexOf('change.net.pve1'));
    const conf = change(before, target).find((s) => s.id === 'change.corosync.conf')!;
    expect(conf.commands).toContain('remove interface { linknumber: 1 }');
    expect(conf.commands).not.toMatch(/^# {3}pve\d: .*ring1_addr/m);
  });

  it('moves management addresses: hosts file, safety net, new certificates, every link', () => {
    const before = sample('ceph-3-node');
    const target = structuredClone(before);
    target.network.addressing.vlans.management = {
      ...target.network.addressing.vlans.management!,
      subnet: '10.10.110.0/24',
    };
    target.network.addressing.gateway = '10.10.110.1';
    const steps = change(before, target);
    const pve1 = steps.find((s) => s.id === 'change.net.pve1')!;
    expect(pve1.files.map((f) => f.name)).toEqual(['/etc/network/interfaces', '/etc/hosts']);
    expect(pve1.files[1]!.code).toContain('10.10.110.11');
    // The cluster looks a server's name up once, when its file system starts.
    expect(pve1.commands).toMatch(/^systemctl restart pve-cluster/m);
    expect(pve1.commands).toMatch(/^pvecm updatecerts/m);
    expect(pve1.detail).toMatch(/SSH session ends/);
    expect(steps.some((s) => s.id === 'change.update.security.firewall')).toBe(true);
  });
});

function memory() {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
}

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildChangePlan, safetyNet } from '../src/engine/changePlan.ts';
import { diffNetwork } from '../src/engine/networkChange.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const NOW = new Date('2026-12-18T12:00:00Z');
const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(NOW).config;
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
    expect(steps.map((s) => s.id)).toEqual([
      'change.net.pve1',
      'change.net.pve2',
      'change.net.pve3',
    ]);
    const pve2 = steps[1]!;
    const lines = pve2.commands!.split('\n');
    const at = (re: RegExp) => lines.findIndex((l) => re.test(l));
    expect(at(/^cp \/etc\/network\/interfaces /)).toBeLessThan(at(/^systemd-run /));
    expect(at(/^systemd-run /)).toBeLessThan(at(/^ifreload -a$/));
    expect(at(/^ifreload -a$/)).toBeLessThan(at(/^ping -c 3 /));
    expect(lines.at(-1)).toMatch(/^systemctl stop strataprox-netback\.timer/);
    expect(lines[at(/^systemd-run /)]).toContain('--on-active=5min');
    // MTU alone needs no maintenance mode.
    expect(pve2.commands).not.toContain('node-maintenance');
    expect(pve2.files[0]!.name).toBe('/etc/network/interfaces');
    expect(pve2.files[0]!.download).toBe('interfaces.pve2');
    // The step is valid shell, comments and all.
    const r = spawnSync('bash', ['-n'], { input: pve2.commands, encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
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

function memory() {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
}

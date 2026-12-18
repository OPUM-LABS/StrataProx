/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import {
  applyInventory,
  compareInventory,
  INVENTORY_COMMAND,
  parseInventory,
  type Inventory,
} from '../src/engine/inventory.ts';
import { NIC_SPEED_GBPS } from '../src/model/derive.ts';
import { namedNics } from '../src/model/nicNames.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { cleanConfig } from './helpers.ts';

/** Realistic output of the inventory command on a 2 × 1G + 4 × 25G server. */
const OUTPUT = `root@pve1:~# ( echo "strataprox-inventory 1 ...
strataprox-inventory 1 host="pve1"
nic name="eno1" speed="1000" max="1000" state="up"
nic name="eno2" speed="1000" max="1000" state="up"
nic name="enp65s0f0np0" speed="25000" max="25000" state="up"
nic name="enp65s0f1np1" speed="10000" max="25000" state="up"
nic name="enp66s0f0np0" speed="" max="25000" state="down"
nic name="enp66s0f1np1" speed="25000" max="25000" state="up"
disk NAME="sda" SIZE="240057409536" ROTA="0" TRAN="sata" TYPE="disk" MODEL="SAMSUNG MZ7L3240" USED="1"
disk NAME="sdb" SIZE="240057409536" ROTA="0" TRAN="sata" TYPE="disk" MODEL="SAMSUNG MZ7L3240" USED="1"
disk NAME="nvme0n1" SIZE="3840755982336" ROTA="0" TRAN="nvme" TYPE="disk" MODEL="KCD6XLUL3T84" USED="0"
disk NAME="nvme1n1" SIZE="3840755982336" ROTA="0" TRAN="nvme" TYPE="disk" MODEL="KCD6XLUL3T84" USED="0"
disk NAME="nvme2n1" SIZE="3840755982336" ROTA="0" TRAN="nvme" TYPE="disk" MODEL="KCD6XLUL3T84" USED="0"
disk NAME="nvme3n1" SIZE="3840755982336" ROTA="0" TRAN="nvme" TYPE="disk" MODEL="KCD6XLUL3T84" USED="0"
disk NAME="sr0" SIZE="1073741312" ROTA="1" TRAN="sata" TYPE="rom" MODEL="Virtual CDROM" USED="0"
root@pve1:~#`;

const parsed = (text: string): Inventory => {
  const r = parseInventory(text);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

/** What the command would print on node `node` of `config`. */
function fakeOutput(config: ProjectConfig, node: number): string {
  const lines = [
    `strataprox-inventory 1 host="${config.network.addressing.nodeNamePrefix}${node}"`,
  ];
  for (const n of namedNics(config, node))
    lines.push(
      `nic name="${n.name}" speed="" max="${NIC_SPEED_GBPS[n.speed] * 1000}" state="down"`,
    );
  lines.push(
    'disk NAME="sda" SIZE="480103981056" ROTA="0" TRAN="sata" TYPE="disk" MODEL="boot" USED="1"',
  );
  if (config.storage.primary === 'ceph') {
    const c = config.storage.ceph;
    const l = c.nodes?.[String(node)] ?? c;
    for (let i = 0; i < l.osdsPerNode; i++) {
      const name = l.media === 'nvme' ? `nvme${i}n1` : `sd${String.fromCharCode(98 + i)}`;
      const tran = l.media === 'nvme' ? 'nvme' : 'sas';
      lines.push(
        `disk NAME="${name}" SIZE="${Math.round(l.osdSizeTb * 1e12)}" ROTA="${l.media === 'hdd' ? 1 : 0}" TRAN="${tran}" TYPE="disk" MODEL="x" USED="0"`,
      );
    }
  }
  return lines.join('\n');
}

const nodesOf = (c: ProjectConfig) =>
  c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;
const ports = (c: ProjectConfig, node: number) =>
  namedNics(c, node).map((n) => `${n.name}:${n.speed}`);
const osd = (c: ProjectConfig, node: number) => {
  const x = c.storage.ceph;
  const l = x.nodes?.[String(node)] ?? x;
  return [l.osdsPerNode, l.osdSizeTb, l.media];
};

describe('inventory parser', () => {
  it('reads ports and disks, ignoring the prompt and non-disks', () => {
    const inv = parsed(OUTPUT);
    expect(inv.host).toBe('pve1');
    expect(inv.nics.map((n) => n.name)).toEqual([
      'eno1',
      'eno2',
      'enp65s0f0np0',
      'enp65s0f1np1',
      'enp66s0f0np0',
      'enp66s0f1np1',
    ]);
    expect(inv.nics[4]).toMatchObject({ speedMbps: null, maxMbps: 25000 });
    expect(inv.disks.map((d) => d.name)).not.toContain('sr0');
  });

  it('explains bad input', () => {
    expect(parseInventory('  ')).toEqual({ ok: false, error: 'empty' });
    expect(parseInventory('eno1: <BROADCAST> mtu 1500')).toEqual({
      ok: false,
      error: 'notInventory',
    });
    expect(parseInventory('strataprox-inventory 9 host="x"\nnic name="a"')).toEqual({
      ok: false,
      error: 'version',
    });
    expect(parseInventory('strataprox-inventory 1 host="x"')).toEqual({
      ok: false,
      error: 'noNics',
    });
  });
});

describe('inventory against the plan', () => {
  it('lists differences and fills ports, names and Ceph disks', () => {
    const config = cleanConfig({ network: { nicGroups: [{ count: 4, speed: '10G' }] } });
    const report = compareInventory(config, 1, parsed(OUTPUT));
    const texts = report.lines.map((l) => `${l.kind}: ${l.text}`);
    expect(texts).toContain(
      'change: Ports: 4 × 10 GbE in the plan → 2 × 1 GbE + 4 × 25 GbE on the server',
    );
    expect(texts.some((t) => t.startsWith('change: Ceph disks: 4 × 1.92 TB SSD'))).toBe(true);
    expect(texts.some((t) => t.includes('enp65s0f1np1 runs at 10 Gb/s'))).toBe(true);
    expect(texts).toContain('note: In use, not counted for Ceph: sda, sdb');

    const next = applyInventory(config, 1, parsed(OUTPUT));
    expect(ports(next, 1)).toEqual([
      'eno1:1G',
      'eno2:1G',
      'enp65s0f0np0:25G',
      'enp65s0f1np1:25G',
      'enp66s0f0np0:25G',
      'enp66s0f1np1:25G',
    ]);
    expect(osd(next, 1)).toEqual([4, 3.84, 'nvme']);
    expect(compareInventory(next, 1, parsed(OUTPUT)).changes).toBe(0);
  });

  it('keeps names of other servers as their own when they differ', () => {
    const config = applyInventory(cleanConfig(), 1, parsed(OUTPUT));
    const other = parsed(OUTPUT.replace(/eno/g, 'enp1s0f').replace('host="pve1"', 'host="pve2"'));
    const report = compareInventory(config, 2, other);
    expect(report.hostNode).toBe(2);
    const next = applyInventory(config, 2, other);
    expect(ports(next, 2)[0]).toBe('enp1s0f1:1G');
    expect(ports(next, 1)[0]).toBe('eno1:1G');
    expect(ports(next, 3)[0]).toBe('eno1:1G');
  });

  it.each(SAMPLES.map((s) => [s.title, s] as const))(
    'reproduces the “%s” sample from its servers’ output',
    (_, sample) => {
      const real = sample.build().config;
      // Real names on every server; the third server differs.
      real.network.nicGroups = real.network.nicGroups.map((g, gi) => ({
        ...g,
        names: Array.from({ length: g.count }, (_, i) => `ens${gi}f${i}`),
      }));
      if (nodesOf(real) >= 3)
        real.network.nodeNicNames = {
          '3': real.network.nicGroups.map((g) => g.names!.map((n) => `${n}x`)),
        };
      // Start from a plan that knows nothing about the hardware.
      let config = structuredClone(real);
      config.network.nicGroups = [{ count: 1, speed: '1G' }];
      delete config.network.nodeNicNames;
      config.storage.ceph = { ...config.storage.ceph, osdsPerNode: 1, osdSizeTb: 1, media: 'hdd' };
      for (let n = 1; n <= nodesOf(real); n++) {
        const inv = parsed(fakeOutput(real, n));
        config = applyInventory(config, n, inv);
      }
      for (let n = 1; n <= nodesOf(real); n++) {
        expect(ports(config, n)).toEqual(ports(real, n));
        if (real.storage.primary === 'ceph') expect(osd(config, n)).toEqual(osd(real, n));
        expect(compareInventory(config, n, parsed(fakeOutput(real, n))).changes).toBe(0);
      }
    },
  );

  it('is valid bash', () => {
    execFileSync('bash', ['-n'], { input: INVENTORY_COMMAND });
  });
});

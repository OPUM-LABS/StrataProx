import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildTopology } from '../src/engine/topology.ts';
import { cleanConfig, nodes } from './helpers.ts';

const ids = (t: ReturnType<typeof buildTopology>) => t.boxes.map((b) => b.id);

describe('topology model', () => {
  it('draws every node up to four, then summarises', () => {
    expect(buildTopology(cleanConfig()).nodes.map((n) => n.title)).toEqual([
      'pve1',
      'pve2',
      'pve3',
    ]);
    const big = buildTopology(cleanConfig(nodes(7)));
    expect(big.nodes.map((n) => n.title)).toEqual(['pve1', 'pve2', 'pve3', '+4 more']);
    expect(big.hiddenNodes).toBe(4);
  });

  it('splits bonds across redundant switches', () => {
    const c = cleanConfig();
    const t = buildTopology(c);
    const bonds = planNetwork(c).links.filter(
      (l) => l.kind === 'bond' && !l.purposes.includes('unused'),
    );
    const bondEdges = t.edges.filter((e) => bonds.some((b) => e.id.includes(`-${b.name}-sw`)));
    expect(bondEdges).toHaveLength(bonds.length * 3 * 2);
    const single = buildTopology(
      cleanConfig({ network: { switch: { redundantSwitches: false } } }),
    );
    expect(ids(single).filter((i) => i.startsWith('switch'))).toEqual(['switch0']);
  });

  it('shows the witness state for even node counts', () => {
    expect(ids(buildTopology(cleanConfig()))).not.toContain('qdevice');
    const missing = buildTopology(cleanConfig(nodes(2))).boxes.find((b) => b.id === 'qdevice')!;
    expect(missing.tone).toBe('danger');
    const ok = buildTopology(
      cleanConfig(nodes(2, { qdevice: 'available', qdeviceAddress: '10.10.10.5' })),
    );
    expect(ok.boxes.find((b) => b.id === 'qdevice')?.sub).toBe('10.10.10.5');
  });

  it('draws mesh cables and the Ceph band', () => {
    const t = buildTopology(cleanConfig({ storage: { storageTopology: 'full-mesh' } }));
    expect(t.edges.filter((e) => e.id.startsWith('mesh-'))).toHaveLength(3);
    expect(ids(t)).toEqual(expect.arrayContaining(['mesh-label', 'ceph']));
  });

  it('draws storage per primary storage type', () => {
    expect(ids(buildTopology(cleanConfig({ storage: { primary: 'shared-block' } })))).toContain(
      'shared-storage',
    );
    expect(ids(buildTopology(cleanConfig({ storage: { primary: 'shared-file' } })))).toContain(
      'shared-storage',
    );
    const zfs = buildTopology(cleanConfig({ storage: { primary: 'zfs-replication' } }));
    expect(zfs.edges.some((e) => e.id.startsWith('repl-'))).toBe(true);
  });

  it('marks PBS as VM and missing backups', () => {
    const vm = buildTopology(cleanConfig({ backup: { pbsPlacement: 'vm' } }));
    expect(vm.boxes.find((b) => b.id === 'pbs')?.tone).toBe('danger');
    expect(ids(buildTopology(cleanConfig({ backup: { solution: 'none' } })))).toContain(
      'no-backup',
    );
  });

  it('tags elements with the wizard step they belong to', () => {
    const t = buildTopology(cleanConfig());
    expect(t.boxes.find((b) => b.id === 'pbs')?.steps).toEqual(['backup']);
    expect(t.boxes.find((b) => b.id === 'switch0')?.steps).toEqual(['network']);
  });

  it('produces finite coordinates inside the canvas', () => {
    for (const c of [
      cleanConfig(),
      cleanConfig(nodes(1, { haRequired: false })),
      cleanConfig(nodes(16)),
      cleanConfig({
        network: { nicGroups: [{ count: 1, speed: '1G' }] },
        storage: { primary: 'shared-file' },
      }),
      cleanConfig({
        storage: { primary: 'shared-block', sharedBlockProtocol: 'fc', multipathPaths: 4 },
      }),
    ]) {
      const t = buildTopology(c);
      for (const e of t.edges) expect(e.d).not.toMatch(/NaN|Infinity|undefined/);
      for (const b of [...t.boxes, ...t.nodes]) {
        expect(b.x).toBeGreaterThanOrEqual(0);
        expect(b.x + b.w).toBeLessThanOrEqual(t.width);
        expect(b.y + b.h).toBeLessThanOrEqual(t.height);
      }
    }
  });
});

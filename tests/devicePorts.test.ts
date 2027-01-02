// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { cableTables } from '../src/engine/cableTable.ts';
import { deviceFaces, withDeviceBond, withDeviceLacp, withDevicePortCount, withoutDeviceBond, withUsualPorts } from '../src/engine/devicePorts.ts'; // prettier-ignore
import { fixesFor } from '../src/engine/fixes.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { dualHomed } from '../src/engine/switchFailure.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { isWork } from '../src/lib/inUse.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string) => structuredClone(SAMPLES.find((s) => s.id === id)!.build(new Date(0))).config; // prettier-ignore
const devices = (c: ProjectConfig) => {
  const plan = planNetwork(c);
  return deviceFaces(c, plan, switchFaces(c, plan, {}, 'en', true));
};
/** `bond0:1+2 lacp` */
const links = (c: ProjectConfig, key: string) =>
  devices(c).filter((d) => d.key === key).flatMap((d) => d.links.map((l) => `${l.ports.map((p) => p.n).join('+')}${l.lacp ? ' lacp' : ''}`)); // prettier-ignore
const rows = (c: ProjectConfig, key: string) =>
  cableTables(c, planNetwork(c)).flatMap((t) => t.rows.filter((r) => r.key.startsWith(`${key}/`)).map((r) => ({ ...r, sw: t.index }))); // prettier-ignore
const single = (c: ProjectConfig) => evaluate(c).findings.some((f) => f.ruleId === 'backup.single-uplink'); // prettier-ignore

describe('the ports of a backup server', () => {
  const c = sample('ceph-3-node');
  it('are one bond of two, as it has one address, until somebody says otherwise', () => {
    expect(links(c, 'pbs')).toEqual(['1+2']);
    expect(rows(c, 'pbs').map((r) => [r.sw, r.untagged, r.lag])).toEqual([[0, 'native', null], [1, 'native', null]]); // prettier-ignore
  });
  it('are more or fewer, on both switches by turns', () => {
    const more = withDevicePortCount(c, 'pbs', 2, 4);
    expect(ProjectConfigSchema.safeParse(more).success).toBe(true);
    expect(links(more, 'pbs')).toEqual(['1+2+3+4']);
    expect(
      rows(more, 'pbs')
        .map((r) => r.sw)
        .sort(),
    ).toEqual([0, 0, 1, 1]);
    const one = withDevicePortCount(c, 'pbs', 2, 1);
    expect([links(one, 'pbs'), dualHomed(one, 'pbs'), single(one)]).toEqual([['1'], false, true]);
    expect(withUsualPorts(more, 'pbs')).toEqual(c);
    // The solution puts it back on both.
    const project = { ...SAMPLES[0]!.build(new Date(0)), config: one };
    const finding = evaluate(one).findings.find((f) => f.ruleId === 'backup.single-uplink')!;
    const [fix] = fixesFor(project, finding);
    expect(single(fix!.config)).toBe(false);
  });
  it('work together as somebody chose, and only the first of them has its network', () => {
    let next = withDevicePortCount(c, 'pbs', 2, 4);
    next = withoutDeviceBond(next, 'pbs', 4, 1);
    expect(links(next, 'pbs')).toEqual(['1', '2', '3', '4']);
    expect(rows(next, 'pbs').filter((r) => r.untagged === 'native').map((r) => r.key)).toEqual(['pbs/1']); // prettier-ignore
    next = withDeviceBond(withDeviceBond(next, 'pbs', 4, [1, 2]), 'pbs', 4, [4, 3]);
    expect(links(next, 'pbs')).toEqual(['1+2', '3+4']);
    expect(dualHomed(next, 'pbs')).toBe(true);
    // Port 2 changes sides: what is left of its bond works alone.
    expect(links(withDeviceBond(next, 'pbs', 4, [2, 3]), 'pbs')).toEqual(['1', '2+3', '4']);
  });
  it('both at once is a LAG at the switches, where they can do that', () => {
    const lacp = withDeviceLacp(c, 'pbs', 2, 1, true);
    expect(new Set(rows(lacp, 'pbs').map((r) => r.lag)).size).toBe(1);
    expect(rows(lacp, 'pbs')[0]!.lag).toMatch(/bond0$/);
    lacp.network.switch.lacp8023ad = false;
    expect(rows(lacp, 'pbs')[0]!.lag).toBeNull();
  });
  it('is work on a cluster that runs', () => {
    expect(isWork(c, withDevicePortCount(c, 'pbs', 2, 4))).toBe(true);
  });
});

describe('a NAS and a SAN', () => {
  it('a NAS is like a backup server', () => {
    const c = sample('nas-3-node');
    const nas = devices(c).find((d) => d.run.device === 'nas')!;
    const next = withoutDeviceBond(c, nas.key, 2, 1);
    expect([links(c, nas.key), links(next, nas.key)]).toEqual([['1+2'], ['1', '2']]);
    const { findings } = evaluate(next);
    expect(findings.some((f) => f.ruleId === 'storage.shared-single-uplink')).toBe(true);
  });
  it('a SAN has a port for each path, none of them in a bond', () => {
    const c = sample('san-4-node');
    const san = devices(c).find((d) => d.run.device === 'san')!;
    expect(san.fixed).toBe(true);
    expect(san.links.every((l) => l.ports.length === 1)).toBe(true);
  });
});

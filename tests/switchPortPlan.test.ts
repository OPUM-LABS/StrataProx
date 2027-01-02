// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { switchCabling, uplinksOf } from '../src/engine/switchFailure.ts';
import { switchPortPlan, overfullSwitches } from '../src/engine/switchPortPlan.ts';
import { cableTables, cableTablesCsv } from '../src/engine/cableTable.ts';
import { asDrawn, switchFaces, withDrawn } from '../src/engine/switchFaces.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { namedNics } from '../src/model/nicNames.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig => SAMPLES.find((s) => s.id === id)!.build().config;
const texts = MESSAGES.en.engine.checklist['prep.switches'];

describe('switch port plan', () => {
  it('has one row per uplink cable of every server, on the switch the cabling rule names', () => {
    for (const s of SAMPLES) {
      const c = s.build().config;
      const plan = planNetwork(c);
      const ports = switchPortPlan(c, plan);
      const cabling = switchCabling(c, plan);
      const servers = c.cluster.deployment === 'cluster' ? c.cluster.nodeCount : 1;
      const cables = uplinksOf(plan).reduce((n, l) => n + l.members.length, 0);
      const rows = ports.switches.flatMap((sw) => sw.rows);
      expect(rows, s.id).toHaveLength(servers * cables);
      for (const sw of ports.switches) {
        expect(sw.total).toBe(sw.rows.length);
        expect(sw.bySpeed.reduce((n, b) => n + b.count, 0)).toBe(sw.total);
        for (const r of sw.rows) {
          const link = plan.links.find((l) => l.name === r.link)!;
          const i = link.members.findIndex((m) => m.name === r.port);
          expect(cabling[r.link]![i], `${s.id} ${r.host} ${r.port}`).toBe(sw.index);
          expect(r.mtu).toBe(link.mtu);
        }
      }
      // Mesh ports are cabled server to server, never to a switch.
      for (const port of plan.mesh?.ports ?? [])
        expect(rows.some((r) => r.port === port)).toBe(false);
    }
  });

  it('gives each LACP bond one LAG across both switches, and the VLANs of its link', () => {
    const c = sample('ceph-3-node');
    const ports = switchPortPlan(c, planNetwork(c));
    const pve1 = (sw: number) => ports.switches[sw]!.rows.filter((r) => r.host === 'pve1');
    for (const sw of [0, 1]) {
      const storage = pve1(sw).find((r) => r.link === 'bond1')!;
      expect(storage).toMatchObject({ lag: 'pve1-bond1', untagged: null, tagged: [30, 40] });
      expect(storage.mtu).toBe(9000);
      expect(pve1(sw).find((r) => r.link === 'bond0')).toMatchObject({
        lag: 'pve1-bond0',
        tagged: [100],
      });
    }
    // Single ports: Corosync link0 untagged in its VLAN on A; management on the native VLAN
    // with Corosync link1 tagged on B.
    expect(pve1(0).find((r) => r.port === 'nic0')).toMatchObject({
      lag: null,
      untagged: 20,
      tagged: [],
    });
    expect(pve1(1).find((r) => r.port === 'nic1')).toMatchObject({
      untagged: 'native',
      tagged: [21],
    });
  });

  it("uses each server's own interface names", () => {
    const c = sample('ceph-3-node');
    // Server 2 names the port the plan calls nic0 `eno1`; the others keep the default.
    const nic0 = namedNics(c).find((n) => n.slot === 'nic0')!;
    c.network.nodeNicNames = {
      '2': c.network.nicGroups.map((g, gi) =>
        Array.from({ length: g.count }, (_, p) =>
          gi === nic0.group && p === nic0.position ? 'eno1' : '',
        ),
      ),
    };
    const rows = switchPortPlan(c, planNetwork(c)).switches[0]!.rows;
    // Its link too: a single port is called what the port is called there.
    expect(rows.find((r) => r.host === 'pve2' && r.port === 'eno1')?.link).toBe('eno1');
    expect(rows.some((r) => r.host === 'pve2' && r.link === 'nic0')).toBe(false);
    expect(rows.find((r) => r.host === 'pve1' && r.link === 'nic0')?.port).toBe('nic0');
  });

  it('writes a CSV with one line per cable', () => {
    const c = sample('ceph-3-node');
    const csv = (x: ProjectConfig) => cableTablesCsv(cableTables(x, planNetwork(x)), texts.csvHeader, texts.ports.native).trimEnd().split('\r\n'); // prettier-ignore
    const lines = csv(c);
    expect(lines[0]).toBe('switch,switch port,connected,port there,link,LAG,speed,untagged VLAN,tagged VLANs,MTU,description'); // prettier-ignore
    const faces = switchFaces(c, planNetwork(c), {}, 'en', true);
    // As many as are drawn: the servers, what stands beside them, and the cables between the switches.
    expect(lines).toHaveLength(1 + faces.reduce((n, f) => n + f.cables.length, 0));
    // The port in brackets: it is only suggested.
    const said = lines.map((l) => l.replace(/,\(\d+\),/, ',(n),'));
    expect(said).toContain('Switch A,(n),pve1,nic4,bond1,pve1-bond1,25 GbE,,30 40,9000,pve1 nic4 (bond1)'); // prettier-ignore
    expect(said).toContain(
      'Switch B,(n),pve1,nic1,nic1,,1 GbE,no number (Management),21,1500,pve1 nic1',
    );
    // The link carries what both need, with room for the large packets of the storage.
    expect(lines.filter((l) => /^Switch A,\(\d+\),Switch B,/.test(l))).toHaveLength(2);
    expect(lines.find((l) => /^Switch A,\(\d+\),Switch B,/.test(l))).toMatch(/,no number[^,]*,(?:\d+ )*30 40(?: \d+)*,9000,/); // prettier-ignore
    // Once somebody said how it is plugged in, the port of the switch stands in front.
    let all = c.switchFaces;
    for (const f of faces) all = asDrawn(withDrawn(all, f), f);
    expect(csv({ ...c, switchFaces: all! }).slice(1).every((l) => /^Switch [A-C],\d+,/.test(l))).toBe(true); // prettier-ignore
  });

  it('reports switches without enough free ports', () => {
    const c = sample('ceph-3-node');
    const plan = planNetwork(c);
    expect(overfullSwitches(switchPortPlan(c, plan))).toEqual([]);
    c.network.switch.portsPerSwitch = 8;
    expect(overfullSwitches(switchPortPlan(c, plan)).map((s) => s.letter)).toEqual(['A', 'B']);
    const hit = evaluate(c, {}).findings.find((f) => f.ruleId === 'network.switch-ports');
    expect(hit?.severity).toBe('critical');
    expect(hit?.detail).toContain('need 9 ports on Switch A and B, but only 8 are free');
    c.network.switch.portsPerSwitch = 9;
    expect(evaluate(c, {}).findings.some((f) => f.ruleId === 'network.switch-ports')).toBe(false);
  });
});

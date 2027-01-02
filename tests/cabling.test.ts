// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { checkCabling } from '../src/engine/cabling.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import { stepsDoneIn } from '../src/engine/scriptSteps.ts';
import { diffSettings } from '../src/engine/settingsChange.ts';
import { switchCabling } from '../src/engine/switchFailure.ts';
import { verifyServers } from '../src/engine/verifyServers.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { EMPTY_LIVE, ServerFactsSchema, type ServerFacts } from '../src/model/serverFacts.ts';
import { SCRIPT_TEST } from './helpers.ts';

const NOW = new Date('2026-12-23T12:00:00Z');
const design = (): ProjectConfig => {
  const c = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(NOW).config;
  c.network.lldp = true;
  return c;
};
const NAMES = ['core-1', 'core-2'];

/** Every server as the plan says, with the switch at each port; `change` plugs one elsewhere. */
function servers(
  c: ProjectConfig,
  change: (node: number, nic: string, planned: number) => string | null = (_, __, i) => NAMES[i]!,
): Record<string, ServerFacts> {
  const plan = planNetwork(c);
  const cabling = switchCabling(c, plan);
  return Object.fromEntries(
    allNodes(c).map((n) => {
      const neighbours = plan.links.flatMap((l) =>
        l.members.flatMap((m, i) => {
          const at = cabling[l.name]?.[i];
          const name = at === undefined ? null : change(n.index, m.name, at);
          return name === null ? [] : [{ nic: m.name, name }];
        }),
      );
      return [
        String(n.index),
        {
          ...{ host: n.hostname, collectedAt: NOW.toISOString(), pveVersion: '9.1.2' },
          ...{ nics: [], disks: [], storages: [], guests: { list: null } },
          live: {
            ...structuredClone(EMPTY_LIVE),
            ifaces: [{ name: 'x', kind: 'other', master: '', up: true, mtu: 1500, addrs: [] }],
            neighbours,
          },
        } as unknown as ServerFacts,
      ];
    }),
  );
}
const lines = (c: ProjectConfig, s: Record<string, ServerFacts>, node = 0) =>
  verifyServers(c, planNetwork(c), s).servers[node]!.lines.map((l) => `${l.state}: ${l.text}`);
const bond = (c: ProjectConfig) => planNetwork(c).links.find((l) => l.kind === 'bond')!;

describe('the cables', () => {
  it('are right when every port goes to its switch, whichever is called A', () => {
    const c = design();
    const ports = servers(c)['1']!.live.neighbours!.length;
    for (const s of [servers(c), servers(c, (_, __, i) => NAMES[1 - i]!)]) {
      const r = checkCabling(c, planNetwork(c), s)!;
      expect([r.wrong, r.oneSwitch, r.corosync]).toEqual([[], [], []]);
      expect(lines(c, s)).toContain(`pass: ${ports} cables go to the planned switch`);
      expect(lines(c, s)).toContain('pass: The switches say who they are (LLDP)');
    }
  });

  it('are named when one is plugged elsewhere, and only on that server', () => {
    const c = design();
    const nic = bond(c).members[0]!.name;
    const other = bond(c).members[1]!.name;
    // Swapped: still both switches.
    const s = servers(c, (n, p, i) =>
      n === 2 && (p === nic || p === other) ? NAMES[1 - i]! : NAMES[i]!,
    );
    expect(lines(c, s, 1).filter((l) => l.startsWith('fail: ' + nic))).toEqual([
      `fail: ${nic} is plugged into core-2, planned is core-1`,
    ]);
    expect(lines(c, s, 0).join()).not.toContain('is plugged into');
    // A running cluster keeps its cables while a switch can still fail.
    c.meta.running = true;
    expect(lines(c, s, 1).join()).not.toContain('is plugged into');
  });

  it('say when a link or both Corosync links hang on one switch, also in a running cluster', () => {
    const c = design();
    c.meta.running = true;
    const members = bond(c).members.map((m) => m.name);
    const one = servers(c, (n, p, i) => (n === 1 && members.includes(p) ? 'core-1' : NAMES[i]!));
    expect(lines(c, one)).toContain(
      `fail: All ports of ${bond(c).name} go to core-1. If that switch fails, the whole link is gone`,
    );
    const plan = planNetwork(c);
    const rings = ['corosync0', 'corosync1'].map(
      (r) => plan.assignments.find((a) => a.role === r)!.link,
    );
    expect(new Set(rings).size).toBe(2);
    const all = servers(c, (n, _, i) => (n === 1 ? 'core-1' : NAMES[i]!));
    expect(lines(c, all).join()).toContain('Both Corosync links go to core-1');
  });

  it('go by the names of the design', () => {
    const c = design();
    c.network.naming.devices = { 'switch-0': 'core-2', 'switch-1': 'core-1' };
    const r = checkCabling(c, planNetwork(c), servers(c))!;
    expect(r.wrong.length).toBeGreaterThan(0);
    expect(r.wrong[0]!.wants).not.toBe(r.wrong[0]!.name);
  });

  it('are not checked without an answer, and it says why', () => {
    const c = design();
    const none = (neighbours: null | [] | undefined) => {
      const s = servers(c);
      for (const f of Object.values(s)) f.live.neighbours = neighbours;
      return lines(c, s).join('\n');
    };
    expect(none(null)).toContain('fail: lldpd is not installed');
    expect(none([])).toContain('unknown: No switch says who it is');
    expect(none(undefined)).not.toMatch(/lldpd|LLDP/);
    c.network.lldp = undefined;
    expect(none(null)).not.toMatch(/lldpd|LLDP/);
    // The other servers are no switches.
    expect(
      checkCabling(
        c,
        planNetwork(c),
        servers(c, () => 'pve2.example.com'),
      ),
    ).toBeNull();
    expect(ServerFactsSchema.shape.live.parse(undefined).neighbours).toBeUndefined();
  });
});

describe('the helper programs in the setup of a server', SCRIPT_TEST, () => {
  const dir = mkdtempSync(join(tmpdir(), 'strataprox-tools-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  /** Only their part of the script, on a server that has a controller or not. */
  const run = (c: ProjectConfig, opts: { ipmi?: boolean; has?: string; broken?: boolean } = {}) => {
    const { code, covers } = renderSetupScript(c, planNetwork(c), allNodes(c)[0]!);
    const start = code.indexOf('# --- Helper programs');
    const part = code.slice(start, code.indexOf('\n# --- ', start + 1));
    const root = mkdtempSync(join(dir, 'r-'));
    const bin = join(root, 'bin');
    mkdirSync(bin);
    if (opts.ipmi) {
      mkdirSync(join(root, 'dev'));
      writeFileSync(join(root, 'dev/ipmi0'), '');
    }
    const stub = (name: string, body: string) => {
      writeFileSync(join(bin, name), `#!/bin/bash\n${body}\n`);
      chmodSync(join(bin, name), 0o755);
    };
    stub('dpkg', `[ "$2" = "${opts.has ?? ''}" ]`);
    stub('apt-get', `echo "$*" >> "${root}/log"; exit ${opts.broken ? 1 : 0}`);
    // Everything before the first section: its functions.
    const head = code.slice(0, code.indexOf('\n# --- '));
    const go = (apply: number) =>
      spawnSync('bash', ['-s'], {
        input: `${head}\nAPPLY=${apply}\n${part}\necho END`,
        encoding: 'utf8',
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, STRATAPROX_ROOT: root },
      });
    const log = () => {
      try {
        return readFileSync(join(root, 'log'), 'utf8').trim().split('\n');
      } catch {
        return [];
      }
    };
    return { go, log, covers };
  };

  it('are ipmitool where there is a controller, and lldpd when the design wants it', () => {
    const c = design();
    const both = run(c, { ipmi: true });
    expect(both.go(0).stdout).toContain('apt-get install -y ipmitool');
    expect(both.log()).toEqual([]);
    const done = both.go(1);
    expect(done.stdout).toContain('END');
    expect(both.log()).toEqual(['install -y ipmitool', 'install -y lldpd']);
    expect(both.covers).toContain('features.lldp');
    expect(stepsDoneIn('setup', done.stdout)).toContain('features.lldp');

    c.network.lldp = undefined;
    const none = run(c);
    expect(none.go(1).stdout).toContain('No management controller here');
    expect(none.log()).toEqual([]);
    expect(none.covers).not.toContain('features.lldp');
  });

  it('are left alone when they are there, and stop nothing when they fail', () => {
    const there = run(design(), { ipmi: true, has: 'ipmitool' });
    expect(there.go(1).stdout).toContain('= ipmitool is installed');
    expect(there.log()).toEqual(['install -y lldpd']);
    const broken = run(design(), { ipmi: true, broken: true });
    const r = broken.go(1);
    expect(r.stdout).toContain('! lldpd could not be installed');
    expect(r.stdout).toContain('END');
    expect(stepsDoneIn('setup', r.stdout)).not.toContain('features.lldp');
  });

  it('is a step for every server, and a change on a running cluster', () => {
    const on = design();
    const off = design();
    off.network.lldp = undefined;
    const steps = (c: ProjectConfig) =>
      buildDeploymentPlan(c, planNetwork(c)).perNode[0]!.map((s) => s.id);
    expect(steps(on)).toContain('features.lldp');
    expect(steps(off)).not.toContain('features.lldp');
    expect(diffSettings(off, on).changes).toContain('lldpOn');
    expect(diffSettings(on, off).changes).toContain('lldpOff');
  });
});

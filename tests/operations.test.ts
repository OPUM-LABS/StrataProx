// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { firewallPlan } from '../src/engine/firewall.ts';
import { leastHours } from '../src/engine/migration.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { POWERDOWN_SCRIPT, powerFiles, powerPlan } from '../src/engine/power.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectConfigSchema, type ProjectConfig } from '../src/model/schema.ts';

const sample = (id: string): ProjectConfig =>
  structuredClone(SAMPLES.find((s) => s.id === id)!.build().config);
const twoRooms = () =>
  structuredClone(SAMPLES.map((s) => s.build().config).find((c) => c.rooms.servers.includes('b'))!);
const plan = (c: ProjectConfig, l: 'en' | 'de' = 'en') => buildDeploymentPlan(c, planNetwork(c), l);
const ids = (c: ProjectConfig) => evaluate(c, {}).findings.map((f) => f.ruleId);
const files = (c: ProjectConfig) => powerFiles(c, planNetwork(c));

describe('older projects', () => {
  it('load with nothing to move, no UPS and no monitoring', () => {
    const c = sample('ceph-3-node') as Partial<ProjectConfig>;
    delete c.migration;
    delete c.power;
    delete c.monitoring;
    const loaded = ProjectConfigSchema.parse(c);
    expect(loaded.migration.source).toBe('none');
    expect(loaded.power.ups).toBe('none');
    expect(loaded.monitoring.system).toBe('none');
  });
});

describe('moving from VMware', () => {
  const vmware = () => {
    const c = sample('ceph-3-node');
    c.migration.source = 'vmware';
    c.storage.ceph.plannedDataTb = 9;
    return c;
  };

  it('comes after the firewall and before the routines', () => {
    const steps = plan(vmware()).operate;
    const order = steps.map((s) => s.id);
    expect(order[0]).toBe('operate.firewall-on');
    expect(order.filter((i) => i.startsWith('migrate.'))).toEqual([
      'migrate.inventory',
      'migrate.prepare',
      'migrate.connect',
      'migrate.pilot',
      'migrate.waves',
      'migrate.after',
      'migrate.finish',
    ]);
    expect(steps.findIndex((s) => s.every)).toBeGreaterThan(order.indexOf('migrate.finish'));
    expect(plan(sample('ceph-3-node')).operate.some((s) => s.id.startsWith('migrate.'))).toBe(
      false,
    );
  });

  it('knows the least time the line needs', () => {
    const c = vmware();
    expect(leastHours(c)).toBeCloseTo(2);
    c.migration.link = '1G';
    expect(leastHours(c)).toBeCloseTo(20);
  });

  it('warns about vSAN only when something moves', () => {
    const c = vmware();
    c.migration.vsan = true;
    expect(ids(c)).toContain('migration.vsan');
    c.migration.source = 'none';
    expect(ids(c)).not.toContain('migration.vsan');
  });
});

describe('UPS', () => {
  const ups = (id: string, patch: Partial<ProjectConfig['power']> = {}) => {
    const c = sample(id);
    Object.assign(c.power, { ups: 'two', serverWatts: 600, otherWatts: 200, ...patch });
    return c;
  };

  it('gives each UPS the whole room', () => {
    const p = powerPlan(ups('ceph-3-node'))!;
    expect(p.count).toBe(2);
    // 2000 W / 0.8 / 0.9 = 2778 VA
    expect(p.rooms[0]).toMatchObject({ watts: 2000, need: 2800, ups: ['ups1', 'ups2'] });
    expect(powerPlan(ups('ceph-3-node', { serverWatts: 0 }))!.rooms[0]!.need).toBeNull();
  });

  it('counts per room', () => {
    const c = twoRooms();
    Object.assign(c.power, { ups: 'one', serverWatts: 500 });
    const p = powerPlan(c)!;
    expect(p.rooms.map((r) => r.ups)).toEqual([['ups-a1'], ['ups-b1']]);
    const parts = billOfMaterials(c, planNetwork(c));
    expect(JSON.stringify(parts)).toContain('UPS, at least');
  });

  it('opens the NUT port between the servers only for USB', () => {
    const ports = (c: ProjectConfig) =>
      firewallPlan(c, planNetwork(c)).rules.map((r) => ('macro' in r ? r.macro : r.dport));
    expect(ports(ups('ceph-3-node', { connection: 'usb' }))).toContain('3493');
    expect(ports(ups('ceph-3-node'))).not.toContain('3493');
  });

  it('needs no script on a single host', () => {
    const f = files(ups('standalone'));
    expect(f.some((x) => x.name.startsWith(POWERDOWN_SCRIPT))).toBe(false);
    expect(f.find((x) => x.name.includes('upsmon.conf'))!.code).toContain(
      'SHUTDOWNCMD "/sbin/shutdown -h now"',
    );
  });

  it('gives every file of the plan its own download name', () => {
    for (const s of SAMPLES)
      for (const connection of ['usb', 'network'] as const)
        for (const n of ['one', 'two'] as const) {
          const names = files(ups(s.id, { ups: n, connection })).map((f) => f.download);
          expect(new Set(names).size, `${s.id} ${connection}`).toBe(names.length);
        }
  });

  /** Runs the script with stand-ins for the tools and returns what it called. */
  function run(code: string, status: string) {
    const dir = mkdtempSync(join(tmpdir(), 'strataprox-power-'));
    try {
      const log = join(dir, 'log');
      const tool = (name: string, body = '') => {
        writeFileSync(join(dir, name), `#!/bin/sh\necho "${name} $*" >> "${log}"\n${body}\n`);
        chmodSync(join(dir, name), 0o755);
      };
      tool('upsc', `echo "${status}"`);
      tool('pvesh', 'echo "[{\\"status\\":\\"stopped\\"}]"');
      tool('ceph');
      tool('shutdown');
      tool('hostname', 'echo pve1');
      tool('qm', 'printf "VMID NAME STATUS\\n100 web running\\n101 old stopped\\n"');
      tool('pct', 'printf "VMID Status Lock Name\\n200 running  dns\\n"');
      writeFileSync(join(dir, 'timeout'), '#!/bin/sh\nshift\nexec "$@"\n');
      chmodSync(join(dir, 'timeout'), 0o755);
      const script = code
        .replace(/^export PATH=.*$/m, `export PATH=${dir}:/usr/bin:/bin`)
        .replaceAll('/sbin/shutdown', join(dir, 'shutdown'))
        .replaceAll('/root/', `${dir}/`);
      writeFileSync(join(dir, 'script'), script);
      execFileSync('sh', [join(dir, 'script')], { stdio: 'pipe' });
      const read = (f: string) =>
        existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8') : '';
      return {
        calls: read('log')
          .trim()
          .split('\n')
          .filter((l) => !/^(hostname|qm|pct) /.test(l)),
        vms: read('strataprox-vms'),
        cts: read('strataprox-cts'),
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const script = (c: ProjectConfig) =>
    files(c).find((f) => f.name.startsWith(POWERDOWN_SCRIPT))!.code;

  it('stops the guests before Ceph, and the server last', () => {
    const r = run(script(ups('ceph-3-node')), 'OB LB');
    expect(r.calls).toEqual([
      'pvesh set /cluster/options --ha shutdown_policy=freeze',
      'pvesh create /nodes/pve1/stopall --timeout 180 --vms 100,200',
      'pvesh get /cluster/resources --type vm --output-format json',
      'ceph osd set noout',
      'shutdown -h now',
    ]);
    expect(r.vms).toBe('100\n');
    expect(r.cts).toBe('200\n');
  });

  it('only shuts the server down while the other room has power', () => {
    const c = twoRooms();
    Object.assign(c.power, { ups: 'one' });
    expect(c.cluster.haRequired).toBe(true);
    expect(run(script(c), 'OL CHRG').calls).toEqual([
      'upsc ups-b1@localhost ups.status',
      'shutdown -h now',
    ]);
    expect(run(script(c), 'OB LB').calls).toContain(
      'pvesh set /cluster/options --ha shutdown_policy=freeze',
    );
  });
});

describe('monitoring', () => {
  it('sends figures, or lets a system read them', () => {
    const c = sample('ceph-3-node');
    Object.assign(c.monitoring, { system: 'influxdb', server: '10.10.10.40' });
    const metrics = plan(c).cluster.find((s) => s.id === 'monitoring.metrics')!;
    expect(metrics.commands).toContain('--type influxdb --server 10.10.10.40');
    c.monitoring.system = 'agent';
    const agent = plan(c).cluster.find((s) => s.id === 'monitoring.agent')!;
    expect(agent.commands).toContain('PVEAuditor');
    expect(firewallPlan(c, planNetwork(c)).rules.some((r) => r.source === '+monitoring')).toBe(
      true,
    );
  });

  it('removes what is no longer used on the Change page', () => {
    const before = sample('ceph-3-node');
    Object.assign(before.monitoring, { system: 'influxdb', server: '10.10.10.40' });
    before.power.ups = 'one';
    const after = sample('ceph-3-node');
    after.monitoring.system = 'agent';
    const text = JSON.stringify(
      buildChangePlan(after, { name: 'test', startedAt: '2026-12-19', before }),
    );
    expect(text).toContain('pvesh delete /cluster/metrics/server/strataprox');
    expect(text).toContain('monitoring.agent');
    expect(text).toContain('apt purge -y nut');
  });
});

describe('the documents', () => {
  const md = (c: ProjectConfig, chapters: Record<string, boolean>, locale: 'en' | 'de' = 'en') =>
    reportMarkdown(
      buildReport(
        {
          config: {
            ...c,
            report: { ...c.report, level: 'overview', chapters: { overview: chapters } },
          },
          riskAcceptances: {},
          checklistState: {},
          servers: {},
        },
        { locale, now: new Date('2026-12-19T12:00:00Z') },
      ).report,
    );

  it('explain the move once there is one', () => {
    const c = sample('ceph-3-node');
    expect(md(c, {})).not.toContain('Moving the existing VMs');
    c.migration.source = 'vmware';
    expect(md(c, {})).toContain('Moving the existing VMs');
    expect(md(c, {}, 'de')).toContain('Umzug der bestehenden VMs');
  });

  it('hold the handover record only when asked for', () => {
    const c = sample('ceph-3-node');
    c.report.customer = 'Muster AG';
    expect(md(c, {})).not.toContain('Handover record');
    const on = md(c, { handover: true });
    expect(on).toContain('Customer: Muster AG');
    for (const s of plan(c).verify)
      expect(on.includes(s.title), s.id).toBe(s.id !== 'validate.document');
  });
});

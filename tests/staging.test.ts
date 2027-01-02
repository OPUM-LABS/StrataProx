// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { beforeYouBegin } from '../src/engine/beforeYouBegin.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import {
  bootDisksInWords,
  dataDisksInWords,
  installSheet,
  managementInWords,
} from '../src/engine/installSheet.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { openItems } from '../src/engine/openItems.ts';
import type { VerifyReport } from '../src/engine/verifyServers.ts';
import { checkSummary, weightOf } from '../src/components/output/checkSummary.ts';
import { isoUrlProblem } from '../src/lib/isoUrl.ts';
import { planNext } from '../src/lib/planNext.ts';
import { serverState } from '../src/lib/serverState.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

const sample = (id: string) => SAMPLES.find((s) => s.id === id)!.build(new Date(0)).config;

describe('at the machine', () => {
  const c = sample('ceph-3-node');
  const plan = planNetwork(c);

  it('says which disks to take and which to leave alone', () => {
    const sheet = new Map(installSheet(c, plan, 1, 'en'));
    expect(sheet.get('Target Harddisk')).toMatch(/2 boot disks.*Leave the data disks alone: 4 × /);
    expect(dataDisksInWords(sample('standalone'), 1, 'en')).toBe('');
    c.storage.bootDiskGb = 480;
    expect(bootDisksInWords(c, 'en')).toContain('480 GB');
  });

  it('names the port by its place, as the installer calls it otherwise', () => {
    expect(managementInWords(c, plan, 1, 'en')).toMatch(/^nic\d: the (\d(st|nd|rd|th) )?\d+ GbE port( \(of \d\))?$/); // prettier-ignore
    expect(managementInWords(c, plan, 1, 'de')).toMatch(/^nic\d: der /);
  });

  it('has the values of each server, and hangs in the plan to take along', () => {
    const two = new Map(installSheet(c, plan, 2, 'en'));
    expect(two.get('Hostname (FQDN)')).toMatch(/^pve2\./);
    expect(two.get('Finished when')).toContain('https://10.10.10.12:8006');
    const step = buildDeploymentPlan(c, plan).perNode[1]!.find((s) => s.id === 'install.nodes')!;
    expect(step.listing!.download).toBe('strataprox-install-pve2.txt');
    expect(step.commands).toContain('10.10.10.12/24');
  });
});

describe('before the first server is touched', () => {
  it('says how long it takes, how much of it at the rack, and what is needed', () => {
    const c = sample('ceph-3-node');
    const b = beforeYouBegin(c, true);
    expect(b).toMatchObject({ minutes: 120, atRack: 30, servers: 3 });
    expect(b.needs).toContain('stick');
    const have = beforeYouBegin(c, false);
    expect(have.atRack).toBe(0);
    expect(have.minutes).toBeLessThan(b.minutes);
    expect(have.needs).not.toContain('stick');
  });

  it('asks for the address of the backup server in the design', () => {
    const c = createDefaultConfig();
    const asked = () => openItems(c, [], 0).some((i) => i.kind === 'missing' && i.id === 'backupAddress'); // prettier-ignore
    expect(asked()).toBe(true);
    c.backup.pbsAddress = '192.0.2.60';
    expect(asked()).toBe(false);
    // A VM of the cluster comes after it, by hand anyway.
    Object.assign(c.backup, { pbsAddress: '', pbsPlacement: 'vm' });
    expect(asked()).toBe(false);
  });

  it('takes only an address that the new servers can reach', () => {
    expect(isoUrlProblem('https://192.0.2.20:8443')).toBeNull();
    expect(isoUrlProblem('https://strataprox.example.com')).toBeNull();
    for (const here of ['https://127.0.0.1:8482', 'https://localhost:8443', 'https://[::1]:8443'])
      expect(isoUrlProblem(here), here).toBe('here');
    expect(isoUrlProblem('http://192.0.2.20:8080')).toBe('http');
    expect(isoUrlProblem('192.0.2.20')).toBe('http');
    expect(isoUrlProblem(' ')).toBe('empty');
    expect(isoUrlProblem('https://')).toBe('invalid');
  });
});

describe('after the end', () => {
  it('goes on behind the servers, and never back to the start', () => {
    const c = sample('ceph-3-node');
    const plan = buildDeploymentPlan(c, planNetwork(c));
    const base = { plan, ticks: {}, fromApp: true, deployment: false, failing: [] };
    const at = (deployed: boolean) => planNext({ ...base, deployed }).task;
    expect(at(true)).not.toEqual({ kind: 'deploy' });
    const begun = Object.fromEntries(plan.prepare.map((s) => [s.key, true]));
    expect(planNext({ ...base, ticks: begun }).task).toEqual({ kind: 'deploy' });
    expect(planNext({ ...base, ticks: begun, deployed: true }).task.kind).not.toBe('deploy');
  });

  it('is kept in the project, but not in a shared link or another project', () => {
    const data = new Map<string, string>();
    const store = createProjectStore({
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => void data.set(k, v),
      removeItem: (k) => void data.delete(k),
    });
    const deployed = { at: '2026-12-24T23:00:00Z', complete: true };
    store.getState().setDeployed(deployed);
    // They are there now: nobody buys or installs them any more.
    expect(serverState(store.getState().config)).toBe('installed');
    expect(pickProjectData(store.getState()).deployed).toEqual(deployed);
    expect(sharedProject(pickProjectData(store.getState())).deployed).toBeUndefined();
    store.getState().loadProject(createDefaultProject());
    expect(store.getState().deployed).toBeUndefined();
  });
});

describe('the comparison', () => {
  it('puts first what does not work, and last what is simply different', () => {
    const fail = (text: string, more = {}) => ({ state: 'fail' as const, text, ...more });
    const report = {
      cluster: [],
      servers: [
        {
          node: { hostname: 'pve1', index: 1 },
          collectedAt: '2026-12-24T23:00:00Z',
          lines: [
            fail('less RAM', { take: 'hardware' }),
            fail('clock', { step: 'repos.time@1' }),
            fail('no bond', { step: 'network.bonds@1' }),
          ],
        },
      ],
      ...{ oldest: '2026-12-24T23:00:00Z', notCompared: [] },
    } as unknown as VerifyReport;
    const { differs } = checkSummary(report, Date.parse('2026-12-24T23:10:00Z'));
    expect(differs.map((l) => [l.text, weightOf(l)])).toEqual([
      ['no bond', 'stops'],
      ['clock', 'fix'],
      ['less RAM', 'note'],
    ]);
  });
});

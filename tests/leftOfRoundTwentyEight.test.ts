import { describe, expect, it } from 'vitest';
import { keepsAll } from '../src/engine/backupSize.ts';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { subnetAlong } from '../src/engine/guestVlans.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { buildReport, contextOf } from '../src/engine/report/build.ts';
import { openPoints } from '../src/engine/report/openPoints.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { SAMPLES } from '../src/model/samples.ts';

/** Smaller points of round 28: the storage of the backups, names, and what the papers leave out. */

const ceph = () => SAMPLES.find((s) => s.id === 'ceph-3-node')!.build();
const t = MESSAGES.en;

describe('left over from round 28', () => {
  it('the boot disk can fail beside Ceph, too', () => {
    const { config } = ceph();
    const plan = planNetwork(config);
    const one = failureOptions(config, plan, 'en', true).find((o) => o.scenario.kind === 'disk' && o.scenario.boot)!; // prettier-ignore
    expect(one.label).toMatch(/^A boot disk on /);
    expect(simulateFailure(config, plan, one.scenario).lost.osds).toEqual([]);
  });

  it('what the backup server holds counts more than an estimate', () => {
    const read = (count: number, usedBytes: number) => [{ stored: [{ storage: 'pbs', type: 'pbs', guests: [1, 2, 3].map((id) => ({ id, count, newest: 1, verified: true })) }], live: { storageStatus: [{ id: 'pbs', type: 'pbs', active: true, usedBytes, totalBytes: 100 }] } }] as never; // prettier-ignore
    expect(keepsAll(read(11, 76), 11)).toBe(true);
    expect(keepsAll(read(2, 20), 11)).toBe(false);
    expect(keepsAll(read(11, 95), 11)).toBe(false);
  });

  it('a subnet named after its VLAN goes along with it', () => {
    expect(subnetAlong('10.10.110.0/24', 110, 30)).toBe('10.10.30.0/24');
    expect(subnetAlong('10.10.50.0/24', 110, 30)).toBeNull();
    expect(subnetAlong('10.10.110.0/24', 110, 300)).toBeNull();
  });

  it('the way out is an open point until somebody has said what it is', () => {
    const p = ceph();
    p.config.meta.running = true;
    delete p.config.network.router;
    const has = () => openPoints(contextOf(p, 'en'), Date.now()).some((x) => x.text === t.engine.report.handover.router); // prettier-ignore
    expect(has()).toBe(true);
    p.config.network.router = { kind: 'switch' } as never;
    expect(has()).toBe(false);
  });

  it('the emergency sheet says from where somebody can sign in', () => {
    const p = ceph();
    p.config.meta.running = true;
    p.config.meta.answers = { firewall: 'yes' };
    p.config.security.adminSources = ['10.10.10.0/24'];
    p.config.report.level = 'emergency';
    expect(JSON.stringify(buildReport(p).report)).toContain('those from: 10.10.10.0/24');
  });

  it('“What changed” tells from which storage to which', () => {
    const [a, b] = [ceph(), ceph()];
    b.config.storage.primary = 'shared-file';
    const line = whatChanged(a, b, t).find((x) => /NAS/.test(x.to));
    expect(line?.from).toMatch(/Ceph/);
  });
});

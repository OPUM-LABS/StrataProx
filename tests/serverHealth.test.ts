// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { parseCollected } from '../src/engine/collector.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { hearsUps, readServices, readUps, upsProblem } from '../src/engine/serverHealth.ts';
import { ServerFactsSchema } from '../src/model/serverFacts.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { named } from './findingItems.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';

const DAY = 86_400;
const unit = (id: string, active: string, sub: string, restarts?: number) =>
  `Id=${id}\nActiveState=${active}\nSubState=${sub}${restarts === undefined ? '' : `\nNRestarts=${restarts}`}`;
const ups = (change: object = {}) => ({
  usb: [{ maker: 'EcoFlow', product: 'EF-UPS-RIVER 3 Plus' }],
  nut: { active: 'active', monitors: [{ ups: 'ecoflow@localhost', status: 'OL' }] },
  apcupsd: null,
  other: false,
  ...change,
});
const problem = (change: object = {}) => upsProblem(readUps(ups(change))!);
const nut = (status: string | null, active = 'active') => ({
  nut: { active, monitors: [{ ups: 'apc@localhost', status }] },
});

const load = (change: (s: Raw, i: number) => void, locale: 'en' | 'de' = 'en') => {
  const r = importCluster(fakeCluster(change), newProject(), locale);
  if (!r.ok) throw new Error(r.error);
  const e = evaluate(r.project.config, {}, undefined, locale, r.project.servers);
  return {
    ...r,
    hit: (id: string) => e.findings.find((f) => f.ruleId === id),
    passed: (id: string) => e.passed.some((p) => p.id === id),
    unknown: e.unknown.map((u) => u.ruleId),
  };
};

describe('the script on a server', () => {
  const raw = runCollectorSandbox();
  const r = parseCollected(raw);
  if (!r.ok) throw new Error(r.error);

  it('reads only services with a problem', () => {
    expect(r.value.services).toEqual([
      { name: 'nut-driver@ecoflow', state: 'restarting', restarts: 158748 },
      {
        name: 'nut-driver@MD5_ec52a46e729d0f293c5e1560e949cd29',
        state: 'restarting',
        restarts: 61,
        about: 'ecoflow',
      },
      { name: 'mnt-nas.mount', state: 'failed', restarts: 0 },
    ]);
    expect(raw).not.toContain('ssh.service');
  });

  it('finds UPSs on USB and what NUT asks for', () => {
    expect(r.value.ups).toEqual({
      usb: ['EcoFlow EF-UPS-RIVER 3 Plus', 'Acme Box "1"'],
      monitors: [
        { name: 'apc@localhost', status: null },
        { name: 'ups1@192.0.2.5:3493', status: 'OL CHRG', minutes: 42, load: 18 },
      ],
      running: true,
      other: false,
    });
    expect(ServerFactsSchema.safeParse(r.value).success).toBe(true);
  });

  it('takes no user, password or serial number of the UPS along', () => {
    const { operations } = JSON.parse(raw);
    const read = JSON.stringify(operations.ups);
    for (const secret of ['S3', 'cret', 'admin', 'SHUTDOWNCMD']) expect(read).not.toContain(secret);
  });
});

describe('services', () => {
  it('tells a failing service from one that was restarted now and then', () => {
    const read = (block: string, days = 100) => readServices(block, days * DAY)!.length;
    expect(read(unit('a.service', 'failed', 'failed', 0))).toBe(1);
    expect(read(unit('a.service', 'activating', 'auto-restart', 3))).toBe(1);
    expect(read(unit('a.service', 'activating', 'auto-restart', 1))).toBe(0);
    // Up again, but how often?
    expect(read(unit('a.service', 'active', 'running', 40))).toBe(0);
    expect(read(unit('a.service', 'active', 'running', 40), 2)).toBe(1);
    expect(read(unit('a.service', 'active', 'running', 9), 2)).toBe(0);
  });

  it('is not read in older files', () => {
    expect(readServices(undefined, null)).toBeUndefined();
    expect(readServices(null, null)).toBeUndefined();
    expect(readServices('', null)).toEqual([]);
    const old = load((s) => delete s.operations.services);
    expect(old.hit('live.services')).toBeUndefined();
    expect(old.passed('live.services')).toBe(false);
  });

  it('names them, the most restarts first, and stays accepted while the count goes up', () => {
    const at = (n: number) =>
      load((s, i) => {
        if (i === 1)
          s.operations.services = `${unit('logrotate.service', 'failed', 'failed')}\n\n${unit('nut-driver@ups.service', 'activating', 'start', n)}`;
      }).hit('live.services');
    const f = at(158748);
    expect(f).toMatchObject({ severity: 'warning', title: '2 services keep failing' });
    expect(named(f)).toMatch(
      /^pve2 nut-driver@ups \(restarted 158748 times\), pve2 logrotate \(failed\)$/,
    );
    expect(at(160000)?.fingerprint).toBe(f?.fingerprint);
  });
});

describe('UPS', () => {
  it('finds why a server would not shut down', () => {
    expect(problem()).toBeNull();
    expect(problem({ nut: null })).toMatchObject({ kind: 'unwatched' });
    expect(problem({ nut: { active: 'active', monitors: [] } })).toMatchObject({
      kind: 'unwatched',
    });
    expect(problem(nut(null))).toEqual({ kind: 'silent', names: ['apc@localhost'] });
    expect(problem(nut('OL', 'inactive'))).toMatchObject({ kind: 'off' });
    expect(problem(nut('OL RB'))).toMatchObject({ kind: 'battery' });
    expect(problem(nut('OB DISCHRG'))).toBeNull();
    // Another program looks after it.
    expect(problem({ nut: null, other: true })).toBeNull();
    // No UPS anywhere: nothing to say.
    expect(problem({ usb: [], nut: { active: 'inactive', monitors: [] } })).toBeNull();
  });

  it('knows apcupsd', () => {
    const apc = (status: string, active = 'active') => ({ nut: null, apcupsd: { active, status } });
    expect(problem(apc('ONLINE'))).toBeNull();
    expect(problem(apc('ONLINE REPLACEBATT'))).toMatchObject({ kind: 'battery' });
    expect(problem(apc('COMMLOST'))).toMatchObject({ kind: 'silent' });
    expect(problem(apc('', 'inactive'))).toMatchObject({ kind: 'unwatched' });
    expect(hearsUps(readUps(ups(apc('ONLINE')))!)).toBe(true);
  });

  const none = { usb: [], nut: null, apcupsd: null, other: false };
  const remote = {
    ...none,
    nut: { active: 'active', monitors: [{ ups: 'u@pve1', status: 'OL' }] },
  };

  it('warns about a UPS that does not work and does not plan it', () => {
    const r = load((s, i) => {
      s.operations.ups = i === 1 ? ups(nut(null)) : none;
    });
    expect(r.hit('live.ups')).toMatchObject({
      severity: 'warning',
      title: 'UPS problem on 1 server',
    });
    expect(named(r.hit('live.ups'))).toBe('pve2 (waits for apc@localhost, which does not answer)');
    expect(r.hit('live.ups-others')?.detail).toContain('UPS on pve2, but none is set up on these');
    expect(r.project.config.power.ups).toBe('none');
    expect(r.unknown).toContain('power.no-ups');
    expect(r.lines.some((l) => l.state === 'unclear' && l.text.startsWith('There is a UPS'))).toBe(
      true,
    );
  });

  it('plans the UPS once every server hears from it', () => {
    const r = load((s, i) => {
      s.operations.ups = i === 1 ? ups() : remote;
    });
    expect(r.hit('live.ups')).toBeUndefined();
    expect(r.hit('live.ups-others')).toBeUndefined();
    expect(r.passed('live.ups') && r.passed('live.ups-others')).toBe(true);
    expect(r.project.config.power).toMatchObject({ ups: 'one', connection: 'usb' });
    expect(r.unknown).not.toContain('power.no-ups');
    expect(r.lines.some((l) => l.text.endsWith('certificates, notifications.'))).toBe(true);
    // The plan names the first server.
    expect(r.lines.some((l) => l.text.startsWith('The UPS is plugged into pve2.'))).toBe(true);
  });

  it('says nothing without a UPS or with an older file', () => {
    for (const r of [load((s) => (s.operations.ups = none)), load(() => {})])
      for (const id of ['live.ups', 'live.ups-others']) {
        expect(r.hit(id)).toBeUndefined();
        expect(r.passed(id)).toBe(false);
      }
  });

  it('says it in German too', () => {
    const r = load((s, i) => (s.operations.ups = i === 0 ? ups({ nut: null }) : none), 'de');
    expect(named(r.hit('live.ups'))).toMatch(/^pve1 \(EcoFlow EF-UPS-RIVER 3 Plus ist per USB/);
  });
});

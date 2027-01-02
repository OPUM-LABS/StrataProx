// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import {
  countReady,
  openReady,
  readiness,
  READY_IDS,
  withoutBackups,
  type ReadyId,
} from '../src/engine/readiness.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { nightReport } from '../src/lib/nightly.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { parseProjectFile, serializeProject } from '../src/model/projectFile.ts';
import type { BackupStanding } from '../src/lib/backupTypes.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

const START = new Date('2026-12-20T08:00:00Z');
const READ = '2026-12-22T01:30:00.000Z';
const NOW = Date.parse('2026-12-22T09:00:00Z');

/** The cluster of the fixture, read last night, with a backup server of its own. */
function running(): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject(START));
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  delete p.asRuns;
  p.config.backup = { ...p.config.backup, solution: 'pbs', pbsPlacement: 'dedicated' } as never;
  p.config.backup.encrypt = true;
  p.config.meta.unread = [];
  p.config.meta.updatedAt = START.toISOString();
  p.follows = '0123456789abcdef';
  for (const f of Object.values(p.servers)) {
    f.collectedAt = READ;
    f.backups = [{ end: Date.parse(READ) / 1000, guest: null, result: 'ok' }];
    for (const g of f.guests.list ?? []) if (g.check) g.check.backup = true;
  }
  return p;
}
const check = (p: ProjectData, id: ReadyId, service = true, now = NOW) =>
  readiness(p, { now, service }).find((i) => i.id === id);
/** Somebody accepts what a rule says now, or once said. */
function accept(p: ProjectData, id: string, was?: string) {
  // There is no job on the servers either: else it would be a recommendation only.
  for (const f of Object.values(p.servers)) if (f.setup) f.setup.backupJobs = 0;
  const { findings } = evaluate(p.config, {}, undefined, 'en', p.servers, p.guests, p.moves);
  p.riskAcceptances[id] = {
    ...{ reason: 'A lab', acceptedAt: '2026-12-20T10:00:00.000Z' },
    fingerprint: was ?? findings.find((f) => f.ruleId === id)!.fingerprint,
  };
}

describe('ready for a loss', () => {
  it('says that nothing is there for a project without reads and dates', () => {
    const items = readiness(createDefaultProject(START), { now: NOW, service: true });
    expect(items.every((i) => i.state !== 'ok')).toBe(true);
    const order = items.map((i) => READY_IDS.indexOf(i.id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('asks for the backup of StrataProx itself, but only whoever can set it up', () => {
    const p = running();
    const self = (x: BackupStanding | null) =>
      readiness(p, { now: NOW, service: true, self: x }).find((i) => i.id === 'self');
    expect(self(null)).toBeUndefined();
    expect(self('here')).toEqual({ id: 'self', state: 'missing', why: 'here' });
    expect(self('missing')).toEqual({ id: 'self', state: 'missing' });
    // The first one is still to come: nothing to do about it.
    const later = readiness(p, { now: NOW, service: true, self: 'later' });
    expect(openReady(later).map((i) => i.id)).not.toContain('self');
    for (const l of ['en', 'de'] as const)
      for (const x of ['title', 'ok', 'here', 'missing', 'old', 'later'] as const)
        expect(MESSAGES[l].projects.ready.items.self[x]).toMatch(/StrataProx|heute|tonight/);
  });

  it('is ready when everything is there', () => {
    const p = running();
    p.config.backup.offsiteCopy = true;
    p.ready = {
      key: '2026-12-21',
      file: '2026-12-21T10:00:00.000Z',
      notes: '2026-12-21',
      sheet: '2026-12-21',
      rehearsal: '2026-12-21',
    };
    const items = readiness(p, { now: NOW, service: true, self: 'ok' });
    expect(items.map((i) => [i.id, i.state])).toEqual(READY_IDS.map((id) => [id, 'ok']));
  });

  it('wants reads every night with a service, and now and then without', () => {
    const p = running();
    const later = NOW + 5 * 86_400_000;
    expect(check(p, 'reads')).toMatchObject({ state: 'ok', at: READ });
    expect(check(p, 'reads', true, later)?.state).toBe('old');
    expect(check(p, 'reads', false, later)?.state).toBe('ok');
    delete p.follows;
    expect(check(p, 'reads')?.state).toBe('missing');
    expect(check(p, 'reads', false)?.state).toBe('ok');
  });

  it('names the guests without a backup, and the servers where the last one failed', () => {
    const p = running();
    expect(check(p, 'guests')?.state).toBe('ok');
    const facts = Object.values(p.servers).sort((a, b) => a.host.localeCompare(b.host));
    facts[1]!.backups = [{ end: 1, guest: null, result: 'failed' }];
    expect(check(p, 'guests')).toEqual({
      id: 'guests',
      state: 'missing',
      why: 'failed',
      names: [facts[1]!.host],
    });
    for (const f of facts)
      for (const g of f.guests.list ?? []) if (g.id === 100) g.check!.backup = false;
    const without = check(p, 'guests');
    expect(without).toMatchObject({ state: 'missing' });
    expect(without?.why).toBeUndefined();
    expect(without?.names).toHaveLength(1);
    expect(without?.names?.[0]).toMatch(/^100/);
  });

  it('does not claim what it cannot see', () => {
    const p = running();
    for (const f of Object.values(p.servers))
      for (const g of f.guests.list ?? []) if (g.check) g.check.backup = null;
    expect(check(p, 'guests')?.state).toBe('unknown');
    p.config.backup.solution = 'veeam';
    expect(check(p, 'guests')).toMatchObject({ state: 'unknown', why: 'veeam' });
    p.config.backup.solution = 'other';
    expect(check(p, 'guests')).toMatchObject({ state: 'unknown', why: 'other' });
    // Somebody looked there: that counts for a quarter.
    p.ready = { guests: new Date(NOW - 30 * 86_400_000).toISOString().slice(0, 10) };
    expect(check(p, 'guests')).toMatchObject({ state: 'ok', why: 'looked' });
    p.ready = { guests: new Date(NOW - 100 * 86_400_000).toISOString().slice(0, 10) };
    expect(check(p, 'guests')?.state).toBe('unknown');
    // Its key is not one of Proxmox Backup Server.
    expect(check(p, 'key')).toBeUndefined();
  });

  it('does not wait for a backup that somebody decided not to have', () => {
    const p = running();
    p.config.backup.solution = 'none';
    expect(check(p, 'guests')).toMatchObject({ state: 'missing', why: 'none' });
    // An acceptance of something else than what is there now does not count.
    accept(p, 'backup.none', 'x');
    expect(check(p, 'guests')).toMatchObject({ state: 'missing', why: 'none' });
    accept(p, 'backup.none');
    for (const id of ['guests', 'offsite'] as const)
      expect(check(p, id)).toMatchObject({ state: 'ok', why: 'accepted' });
  });

  it('waits with backups and a rehearsal until there is a guest', () => {
    const p = running();
    const open = () => openReady(readiness(p, { now: NOW, service: true })).map((i) => i.id);
    expect(open()).toContain('rehearsal');
    for (const f of Object.values(p.servers)) f.guests.list = [];
    expect(check(p, 'guests')).toEqual({ id: 'guests', state: 'later', why: 'noGuests' });
    expect(check(p, 'rehearsal')?.state).toBe('later');
    expect(open()).not.toContain('rehearsal');
    expect(countReady(readiness(p, { now: NOW, service: true, self: 'ok' })).total).toBe(
      READY_IDS.length - 2,
    );
    // Without backups, on purpose, there is nothing to rehearse at all.
    p.config.backup.solution = 'none';
    accept(p, 'backup.none');
    expect(check(p, 'rehearsal')).toBeUndefined();
    expect(withoutBackups(readiness(p, { now: NOW, service: true }))).toBe(true);
  });

  it('wants the backups to survive the loss of the cluster', () => {
    const p = running();
    expect(check(p, 'offsite')?.state).toBe('missing');
    p.config.backup.pbsPlacement = 'vm';
    expect(check(p, 'offsite')?.why).toBe('inCluster');
    p.config.meta.unread = ['backup.no-offsite'];
    expect(check(p, 'offsite')?.state).toBe('unknown');
    p.config.backup.offsiteCopy = true;
    expect(check(p, 'offsite')?.state).toBe('ok');
  });

  it('takes a rescue file for old after a month or a change of the design', () => {
    const p = running();
    p.ready = { file: '2026-12-21T10:00:00.000Z' };
    expect(check(p, 'file')?.state).toBe('ok');
    expect(check(p, 'file', true, NOW + 40 * 86_400_000)).toMatchObject({ state: 'old' });
    p.config.meta.updatedAt = '2026-12-21T11:00:00.000Z';
    expect(check(p, 'file')).toMatchObject({ state: 'old', why: 'changed' });
  });

  it('keeps the dates in the project, but not in a shared link', () => {
    const store = createProjectStore();
    const before = store.getState().config.meta.updatedAt;
    store.getState().setReady('key', '2026-12-21');
    store.getState().setReady('notes', '2026-12-21');
    store.getState().setReady('notes', null);
    const p = pickProjectData(store.getState());
    expect(p.ready).toEqual({ key: '2026-12-21' });
    // Confirming is no change of the design, or the rescue file would be old at once.
    expect(p.config.meta.updatedAt).toBe(before);
    const again = parseProjectFile(serializeProject(p));
    expect(again.ok && again.project.ready).toEqual({ key: '2026-12-21' });
    expect(sharedProject(p).ready).toBeUndefined();
    store.getState().setReady('key', null);
    expect(store.getState().ready).toBeUndefined();
  });

  it('is in the nightly email, without what that tells already', () => {
    const p = running();
    const keys = (q = p) =>
      nightReport(q, new Date(NOW), 'en', (d) => d).ready.map((i) => i.key.replace('ready:', ''));
    expect(keys()).toEqual([
      ...['offsite:missing', 'key:missing', 'file:missing', 'notes:missing', 'sheet:missing', 'rehearsal:missing'], // prettier-ignore
    ]);
    expect(nightReport(p, new Date(NOW), 'de', (d) => d).ready[1]!.text).toBe(
      'Der Schlüssel der Backups, auf Papier: fehlt',
    );
    p.ready = { key: '2026-12-21', notes: '2026-12-21', sheet: '2026-12-21', rehearsal: '2025-01-02' }; // prettier-ignore
    expect(keys()).toEqual(['offsite:missing', 'file:missing', 'rehearsal:old']);

    // A guest without a backup is a problem of tonight already.
    const bare = structuredClone(p);
    for (const f of Object.values(bare.servers))
      for (const g of f.guests.list ?? []) if (g.check) g.check.backup = false;
    expect(check(bare, 'guests')?.state).toBe('missing');
    expect(keys(bare)).toEqual(keys());
    const night = nightReport(bare, new Date(NOW), 'en', (d) => d);
    expect(night.problems.length).toBeGreaterThan(0);

    // An accepted risk is decided, and nobody can answer for Veeam.
    const { findings } = evaluate(p.config, {}, undefined, 'en', p.servers, p.guests);
    const risk = findings.find((f) => f.ruleId === 'backup.no-offsite')!;
    p.riskAcceptances = {
      [risk.ruleId]: {
        fingerprint: risk.fingerprint,
        reason: 'made up',
        acceptedAt: START.toISOString(),
      },
    };
    expect(keys()).toEqual(['file:missing', 'rehearsal:old']);
    p.config.backup.solution = 'veeam';
    expect(keys()).not.toContain('guests:unknown');

    // Nothing is there to be lost yet.
    expect(keys(createDefaultProject(START))).toEqual([]);
  });

  it('has a text for every state it can be in', () => {
    for (const locale of ['en', 'de'] as const) {
      const { items, states } = MESSAGES[locale].projects.ready;
      for (const id of READY_IDS) expect(items[id]).toHaveProperty('missing');
      expect(Object.keys(states).sort()).toEqual(['later', 'missing', 'ok', 'old', 'unknown']);
    }
  });
});

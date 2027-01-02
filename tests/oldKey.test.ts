// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterEach, describe, expect, it } from 'vitest';
import { renderClusterScript } from '../src/engine/clusterScript.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { stepsDoneIn } from '../src/engine/scriptSteps.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { clusterSandbox, type ClusterSandbox } from './clusterSandbox.ts';

/**
 * A cluster that is set up again beside a backup server that still has its encrypted backups:
 * they need the key of before, not a new one.
 */
const print = (n: string) => Array.from({ length: 32 }, () => n).join(':');
const SECRET = 'c2VjcmV0LWtleS1tYXRlcmlhbA==';
const key = (over: Record<string, unknown> = {}) => ({
  kdf: null,
  created: '2026-01-02T03:04:05+00:00',
  modified: '2026-01-02T03:04:05+00:00',
  data: SECRET,
  fingerprint: print('ab'),
  ...over,
});
const backup = (vmid: number, encrypted?: string) => ({
  volid: `pbs1:backup/vm/${vmid}/2026-12-20T01:00:00Z`,
  content: 'backup',
  vmid,
  ...(encrypted && { encrypted }),
});

let box: ClusterSandbox | null = null;
afterEach(() => box?.cleanup());

/** The cluster is set up again and connected to the backup server; the key and the job are left. */
function rebuilt(backups: unknown[] | null): ClusterSandbox {
  const at = new Date('2026-12-18T12:00:00Z');
  const c = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(at).config;
  c.backup.encrypt = true;
  c.notifications.channel = 'none';
  box = clusterSandbox(renderClusterScript(c, planNetwork(c)).code);
  box.put('etc/pve/storage.cfg', 'pbs: pbs1\n\tdatastore store1\n\n');
  if (backups) box.write('backups', JSON.stringify(backups));
  else box.write('no-backups-list', '');
  box.run(['--apply']);
  box.join('pve2', 'pve3');
  return box;
}
const ENC = 'etc/pve/priv/storage/pbs1.enc';
const keys = (b: ClusterSandbox) => b.log().filter((l) => l.includes('--encryption-key'));
const jobs = (b: ClusterSandbox) => b.log().filter((l) => l.includes('/cluster/backup --schedule'));
const OLD = [backup(100, print('ab')), backup(101, print('AB')), backup(102)];

describe('the key of old backups', { timeout: 60_000 }, () => {
  // The other parts of the script ask first; in the app every question waits for its answer.
  const NO = 'n\n';
  // How many come before the one about the key; the same every time.
  let asked = -1;
  const run = (b: ClusterSandbox, answers: string) => {
    if (asked < 0) {
      // In the app the output has them all.
      const all = b.inApp(Array.from({ length: 30 }, () => '')).out.split('\n');
      const at = all.findIndex((l) => l.startsWith('The old encryption key'));
      asked = all.slice(0, at).filter((l) => /\[y\/N\] *$/.test(l)).length;
    }
    b.write('log', '');
    return b.run(['--apply'], NO.repeat(asked) + answers);
  };

  it('is asked for, checked against the backups and used, without showing it', () => {
    const b = rebuilt(OLD);
    const r = run(b, `${JSON.stringify(key())}\n`);
    expect(r.out).toContain('3 backups; 2 of them are encrypted');
    expect(r.out).toContain('= The old key fits');
    expect(r.out).not.toContain(SECRET);
    expect(JSON.parse(b.file(ENC)!)).toEqual(key());
    expect(keys(b)).toHaveLength(1);
    expect(keys(b)[0]).not.toContain('autogen');
    expect(jobs(b)).toHaveLength(1);
    expect(stepsDoneIn('cluster', r.out)).toEqual(
      expect.arrayContaining(['backup.encryption', 'backup.job']),
    );
  });

  it('can be the printed one, line by line, or a file', () => {
    const paper = `-----BEGIN PROXMOX BACKUP KEY-----\n${JSON.stringify(key(), null, 2)}\n`;
    const b = rebuilt(OLD);
    expect(run(b, paper).out).toContain('= The old key fits');
    expect(JSON.parse(b.file(ENC)!)).toEqual(key());
    b.cleanup();
    const other = rebuilt(OLD);
    other.put('root/old.enc', JSON.stringify(key()));
    expect(run(other, `${other.path('root/old.enc')}\n`).out).toContain('= The old key fits');
    expect(JSON.parse(other.file(ENC)!)).toEqual(key());
  });

  it('is not taken when it is another one, no key, or has a password', () => {
    const b = rebuilt(OLD);
    const wrong = JSON.stringify(key({ fingerprint: print('cd') }));
    const locked = JSON.stringify(key({ kdf: { Scrypt: { n: 1, r: 8, p: 1, salt: 'x' } } }));
    const r = run(b, `${wrong}\nhello\n${locked}\n${JSON.stringify(key())}\n`);
    expect(r.out).toContain('its fingerprint is cd:cd:cd:cd:cd:cd:cd:cd…, the backups need ab:ab');
    expect(r.out).toContain('! This is no encryption key');
    expect(r.out).toContain('! This key has a password');
    expect(r.out).toContain('= The old key fits');
    expect(keys(b)).toHaveLength(1);
  });

  it('can come later: until then there is no new key and no backup job', () => {
    const b = rebuilt(OLD);
    const r = run(b, '\nn\n');
    expect(r.out).toContain('! No backup job yet');
    expect(r.out).toContain('The encrypted backups need their old key');
    expect([keys(b), jobs(b), b.file(ENC)]).toEqual([[], [], null]);
    const done = stepsDoneIn('cluster', r.out);
    expect(done).not.toContain('backup.encryption');
    expect(done).not.toContain('backup.job');
  });

  it('is made anew only when someone says so, or when nothing is encrypted yet', () => {
    const b = rebuilt(OLD);
    run(b, '\ny\n');
    expect(keys(b)).toEqual(['pve1: pvesm set pbs1 --encryption-key autogen']);
    expect(jobs(b)).toHaveLength(1);
    b.cleanup();
    const plain = rebuilt([backup(100)]);
    const r = plain.run(['--apply'], '');
    expect(r.out).not.toContain('old encryption key');
    expect(plain.file(ENC)).toBe('new\n');
  });

  it('is not made while the backup server does not tell what it has', () => {
    const b = rebuilt(null);
    const r = b.run(['--apply'], '');
    expect(r.out).toContain('! pbs1 does not tell which backups it has');
    expect([keys(b), jobs(b)]).toEqual([[], []]);
  });

  it('is only announced in a dry run', () => {
    const b = rebuilt(OLD);
    b.write('log', '');
    const r = b.run([]);
    expect(r.out).toContain('> would ask for the old encryption key');
    expect(keys(b)).toEqual([]);
  });
});

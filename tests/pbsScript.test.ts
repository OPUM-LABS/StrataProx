/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { renderPbsScript } from '../src/engine/pbsScript.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { SCRIPT_TEST } from './helpers.ts';

const sample = () => {
  const c = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(
    new Date('2026-12-18T12:00:00Z'),
  ).config;
  c.backup.repository = 'no-subscription';
  c.backup.offsiteCopy = true;
  return c;
};
const render = (c: ProjectConfig, locale: 'en' | 'de' = 'en') =>
  renderPbsScript(c, planNetwork(c), locale);

let root = '';
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = '';
});

/** A fake backup server: proxmox-backup-manager keeps its entries in a file. */
function server(config: ProjectConfig, mounted = true) {
  root = mkdtempSync(join(tmpdir(), 'strataprox-pbs-'));
  const bin = join(root, 'bin');
  mkdirSync(bin);
  mkdirSync(join(root, 'etc/apt/sources.list.d'), { recursive: true });
  writeFileSync(join(root, 'etc/os-release'), 'VERSION_CODENAME=trixie\n');
  writeFileSync(join(root, 'log'), '');
  const stub = (name: string, body: string) =>
    writeFileSync(join(bin, name), `#!/bin/bash\nS=${root}\n${body}\n`, { mode: 0o755 });
  stub('id', 'echo 0');
  stub('mountpoint', mounted ? 'exit 0' : 'exit 1');
  stub('apt-get', 'exit 0');
  stub(
    'proxmox-backup-manager',
    `list() { printf '['; grep "^$1 " "$S/db" 2>/dev/null | cut -d' ' -f2- | paste -sd, -; printf ']'; }
case "$1 $2" in
  "cert info") echo "Fingerprint (sha256): aa:bb"; exit 0 ;;
  "user list-tokens") list "token-$3"; exit 0 ;;
  "datastore show") cat "$S/gc" 2>/dev/null; exit 0 ;;
  *" list") list "$1"; exit 0 ;;
esac
if [ "$1 $2" = "user generate-token" ]; then printf 'Result: {\n  "tokenid": "%s!%s",\n  "value": "abc-123"\n}\n' "$3" "$4"; fi
echo "$*" >> "$S/log"
case "$1 $2" in
  "user create") echo "user {\\"userid\\":\\"$3\\"}" ;;
  "user generate-token") echo "token-$3 {\\"tokenid\\":\\"$3!$4\\"}" ;;
  "acl update") echo "acl {\\"path\\":\\"$3\\",\\"roleid\\":\\"$4\\",\\"ugid\\":\\"$6\\"}" ;;
  "datastore update") echo "{\\"gc-schedule\\": \\"$5\\"}" > "$S/gc" ;;
  *-job" create") echo "$1 {\\"id\\":\\"$3\\"}" ;;
  *" create") echo "$1 {\\"name\\":\\"$3\\"}" ;;
esac >> "$S/db"`,
  );
  writeFileSync(join(root, 'pbs.sh'), render(config)!.code);
  return {
    run: (args: string[], input = '', ask = '') => {
      const r = spawnSync('bash', [join(root, 'pbs.sh'), ...args], {
        encoding: 'utf8',
        input,
        env: {
          PATH: `${bin}:/usr/bin:/bin`,
          STRATAPROX_ROOT: root,
          ...(ask && { STRATAPROX_ASK: ask }),
        },
      });
      return { code: r.status, out: `${r.stdout}${r.stderr}` };
    },
    log: () => readFileSync(join(root, 'log'), 'utf8').split('\n').filter(Boolean),
  };
}

describe('backup server script', SCRIPT_TEST, () => {
  it('exists only with a Proxmox Backup Server, and is valid bash in both languages', () => {
    for (const s of SAMPLES)
      for (const locale of ['en', 'de'] as const) {
        const r = render(s.build(new Date()).config, locale);
        if (r) expect(spawnSync('bash', ['-n'], { input: r.code }).status).toBe(0);
      }
    const c = sample();
    c.backup.solution = 'none';
    expect(render(c)).toBeNull();
  });

  it('shows everything in a dry run and changes nothing', () => {
    const s = server(sample());
    const r = s.run([]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('> would run: proxmox-backup-manager datastore create store1');
    expect(s.log()).toEqual([]);
    expect(existsSync(join(root, 'etc/apt/sources.list.d/proxmox.sources'))).toBe(false);
  });

  it('sets up the datastore, access and jobs once', () => {
    const s = server(sample());
    const r = s.run(['--apply']);
    expect(r.code).toBe(0);
    expect(r.out).toContain('aa:bb');
    expect(readFileSync(join(root, 'etc/apt/sources.list.d/proxmox.sources'), 'utf8')).toContain(
      'Suites: trixie\nComponents: pbs-no-subscription',
    );
    const log = s.log();
    expect(log).toContain('user generate-token pve@pbs cluster');
    expect(log).toContain('acl update /datastore/store1 DatastoreBackup --auth-id pve@pbs!cluster');
    expect(log).toContain(
      'acl update /datastore/store1 DatastoreReader --auth-id sync@pbs!offsite',
    );
    expect(log.some((l) => l.startsWith('prune-job create keep'))).toBe(true);
    const again = s.run(['--apply']);
    expect(again.out).toContain('Nothing needed to change.');
    expect(s.log()).toEqual(log);
  });

  it('in the app, keeps the cluster token for the cluster script and shows no secret', () => {
    const s = server(sample());
    const ask = join(root, 'run');
    mkdirSync(ask);
    const r = s.run(['--apply'], '', ask);
    expect(r.code).toBe(0);
    expect(r.out).not.toContain('abc-123');
    expect(r.out).toContain('The app hands its secret to the cluster script');
    expect(readFileSync(join(ask, 'hand-over'), 'utf8')).toBe(
      'secret abc-123\nfingerprint aa:bb\n',
    );
    // The offsite server's token is made where that server is set up.
    expect(r.out).toContain('! The token sync@pbs!offsite is left out here');
    expect(s.log()).toContain('user generate-token pve@pbs cluster');
    expect(s.log()).not.toContain('user generate-token sync@pbs offsite');
  });

  it('does not put the datastore on the system disk unasked', () => {
    const s = server(sample(), false);
    const r = s.run(['--apply'], 'n\n');
    expect(r.out).toContain('Create the disk first');
    expect(s.log()).toEqual([]);
  });

  it('pulls the copy on the offsite server without showing the secret', () => {
    const s = server(sample());
    const r = s.run(['--offsite', '--apply'], '10.0.0.9\naa:bb\ntop-secret\n');
    expect(r.code).toBe(0);
    expect(r.out).not.toContain('top-secret');
    const log = s.log();
    expect(log[1]).toContain('remote create primary --host 10.0.0.9 --auth-id sync@pbs!offsite');
    expect(log.some((l) => l.startsWith('sync-job create offsite'))).toBe(true);
    expect(log.some((l) => l.startsWith('user '))).toBe(false);
  });

  it('leaves only the installation of the backup server by hand', () => {
    const c = sample();
    const dp = buildDeploymentPlan(c, planNetwork(c));
    const step = (id: string) => dp.cluster.find((x) => x.id === id)!;
    expect(step('backup.pbs-install')).toMatchObject({ kind: 'hand', commands: undefined });
    expect(step('backup.pbs-maintenance').script).toBe('strataprox-pbs.sh');
    expect(step('backup.offsite').script).toBe('strataprox-pbs.sh');
    expect(step('backup.pbs-connect').script).toBe('strataprox-cluster.sh');
  });
});

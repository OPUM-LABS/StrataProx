// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { renderPbsScript } from '../src/engine/pbsScript.ts';
import { stepsDoneIn } from '../src/engine/scriptSteps.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectConfig } from '../src/model/schema.ts';
import { SCRIPT_TEST } from './helpers.ts';

const sample = () => {
  const c = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(
    new Date('2026-12-18T12:00:00Z'),
  ).config;
  c.backup.repository = 'no-subscription';
  c.backup.pbsSubscription = 'none';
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
  *-job" create") [ "$6" = --ns ] && ns=",\\"ns\\":\\"$7\\"" || ns=; echo "$1 {\\"id\\":\\"$3\\",\\"store\\":\\"$5\\"$ns}" ;;
  *" create") echo "$1 {\\"name\\":\\"$3\\"}" ;;
  "user delete-token") grep -v "^token-$3 " "$S/db" > "$S/db.new"; mv "$S/db.new" "$S/db" ;;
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

  it('enters the time servers, and takes them out again', () => {
    const c = sample();
    c.network.addressing.timeServers = ['192.0.2.53', 'ntp.example.com'];
    const s = server(c);
    expect(s.run([]).out).toContain('chrony is not installed here');
    mkdirSync(join(root, 'etc/chrony'));
    writeFileSync(join(root, 'bin/chronyc'), `#!/bin/bash\necho "chronyc $*" >>${root}/log\n`, { mode: 0o755 }); // prettier-ignore
    const file = join(root, 'etc/chrony/sources.d/strataprox.sources');
    expect(s.run([]).out).toContain('would run: chronyc reload sources');
    expect(existsSync(file)).toBe(false);
    s.run(['--apply']);
    expect(readFileSync(file, 'utf8')).toBe(
      'server 192.0.2.53 iburst prefer\nserver ntp.example.com iburst prefer\n',
    );
    const calls = () => s.log().filter((x) => x.startsWith('chronyc')).length;
    expect(calls()).toBe(1);
    s.run(['--apply']);
    expect(calls()).toBe(1);
    delete c.network.addressing.timeServers;
    writeFileSync(join(root, 'pbs.sh'), render(c)!.code);
    s.run([]);
    expect(existsSync(file)).toBe(true);
    s.run(['--apply']);
    expect(existsSync(file)).toBe(false);
    // Entered by hand there: left as it is.
    c.network.addressing.timeServers = ['192.0.2.53'];
    writeFileSync(join(root, 'pbs.sh'), render(c)!.code);
    writeFileSync(join(root, 'etc/chrony/chrony.conf'), 'server 192.0.2.53 iburst\n');
    expect(s.run(['--apply']).out).toContain('chrony asks these time servers already');
    expect(existsSync(file)).toBe(false);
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
    expect(r.out).toContain('create the disk first');
    expect(s.log()).toEqual([]);
  });

  describe('with the backups of before on its disk', () => {
    const old = (config = sample()) => {
      const s = server(config);
      for (const g of ['vm/100', 'ct/200', 'ns/lab/vm/300']) {
        mkdirSync(join(root, 'mnt/datastore/store1', g), { recursive: true });
        writeFileSync(join(root, 'mnt/datastore/store1', g, 'owner'), 'pve@pbs!cluster\n');
      }
      mkdirSync(join(root, 'mnt/datastore/store1/.chunks'));
      return s;
    };
    const mark = () => existsSync(join(root, 'etc/proxmox-backup/strataprox-keep-old'));

    it('uses them again after asking, and prunes nothing until all guests are back', () => {
      const s = old();
      const dry = s.run([]);
      expect(dry.out).toContain('Guests with backups in it: 3.');
      expect(dry.out).toContain('! No old backup is deleted for now');
      expect(dry.out).not.toContain('prune-job create');
      expect(dry.out).toMatch(/would run: .*datastore create store1 .* --reuse-datastore true/);
      expect([s.log(), mark()]).toEqual([[], false]);

      const first = s.run(['--apply'], 'y\n');
      expect(first.code).toBe(0);
      expect(first.out).toContain('! No old backup is deleted for now');
      const create = s.log().filter((l) => l.startsWith('datastore create'));
      expect(create).toEqual([
        'datastore create store1 /mnt/datastore/store1 --reuse-datastore true',
      ]);
      const pruned = () => s.log().some((l) => l.startsWith('prune-job'));
      expect([pruned(), mark()]).toEqual([false, true]);
      // Not a step that is done.
      expect(stepsDoneIn('backup', first.out)).not.toContain('backup.pbs-maintenance');

      // Asked again later: first about a new secret, then whether the guests are back.
      s.run(['--apply'], 'n\nn\n');
      expect([pruned(), mark()]).toEqual([false, true]);
      const last = s.run(['--apply'], 'n\ny\n');
      expect([pruned(), mark()]).toEqual([true, false]);
      expect(stepsDoneIn('backup', last.out)).toContain('backup.pbs-maintenance');
    });

    it('changes nothing without a yes, or when it cannot use them', () => {
      const s = old();
      const no = s.run(['--apply'], 'n\n');
      expect(no.out).toContain('Nothing was changed.');
      expect([no.code, s.log(), mark()]).toEqual([0, [], false]);
      const bin = join(root, 'bin/proxmox-backup-manager');
      writeFileSync(
        bin,
        readFileSync(bin, 'utf8').replace(
          'echo "$*" >>',
          '[ "$1 $2" != "datastore create" ] || exit 1\necho "$*" >>',
        ),
        { mode: 0o755 },
      );
      const failed = s.run(['--apply'], 'y\n');
      expect(failed.code).toBe(1);
      expect(failed.out).toContain('Reuse existing datastore');
      expect(s.log()).toEqual([]);
    });
  });

  it('hands the backups of the lost cluster over, on a server that survived', () => {
    const c = sample();
    c.backup.datastore = 'prod';
    const s = server(c);
    const bin = join(root, 'bin');
    writeFileSync(join(root, 'db'), 'datastore {"name":"prod"}\n');
    writeFileSync(join(root, 'gc'), '{"name":"prod","path":"/backup/prod"}');
    writeFileSync(
      join(bin, 'proxmox-backup-debug'),
      `#!/bin/bash\necho "debug $*" >> ${root}/log\n`,
      {
        mode: 0o755,
      },
    );
    for (const [g, owner] of [
      ['vm/100', 'backup@pbs!old'],
      ['ns/lab/ns/a/ct/200', 'backup@pbs!old'],
      ['vm/300', 'second@pbs'],
      ['host/nas', 'root@pam'],
    ] as const) {
      mkdirSync(join(root, 'backup/prod', g), { recursive: true });
      writeFileSync(join(root, 'backup/prod', g, 'owner'), `${owner}\n`);
    }
    const dry = s.run([]);
    expect(dry.out).toContain('! The backups of 2 guests belong to backup@pbs!old');
    expect(dry.out).toContain('! The backups of 1 guests belong to second@pbs');
    // The new token’s value is shown; then one question for each owner, and only the first is the lost one.
    const r = s.run(['--apply'], '\ny\nn\n');
    expect(r.code).toBe(0);
    const change = 'debug api create /admin/datastore/prod/change-owner --backup-type';
    expect(s.log().filter((l) => l.startsWith('debug'))).toEqual([
      `${change} ct --backup-id 200 --new-owner pve@pbs!cluster --ns lab/a`,
      `${change} vm --backup-id 100 --new-owner pve@pbs!cluster`,
    ]);
    expect(s.log().some((l) => l.startsWith('datastore create'))).toBe(false);
    expect(s.log()).toContain(
      'acl update /datastore/prod DatastoreBackup --auth-id pve@pbs!cluster',
    );
    // Its old backups stay until all guests are back.
    expect(s.log().some((l) => l.startsWith('prune-job'))).toBe(false);
  });

  describe('with a namespace, on the server of another cluster', () => {
    const shared = () => {
      const c = sample();
      c.backup.offsiteCopy = false;
      c.backup.pbsNamespace = 'sites/north';
      const s = server(c);
      writeFileSync(
        join(root, 'bin/proxmox-backup-debug'),
        `#!/bin/bash
S=${root}
if [ "$2" = get ]; then cat "$S/spaces" 2>/dev/null || echo '[{"ns":""}]'; exit 0; fi
echo "debug $*" >> "$S/log"
case "$3" in */namespace) echo "[{\\"ns\\": \\"\${7:+$7/}$5\\"}]" >> "$S/spaces" ;; esac
`,
        { mode: 0o755 },
      );
      // What the first cluster has there, without a namespace.
      writeFileSync(
        join(root, 'db'),
        [
          'datastore {"name":"store1"}',
          'user {"userid":"pve@pbs"}',
          'token-pve@pbs {"tokenid":"pve@pbs!cluster"}',
          'acl {"path":"/datastore/store1","roleid":"DatastoreBackup","ugid":"pve@pbs!cluster"}',
          'prune-job {"id":"keep","store":"store1"}',
          'verify-job {"id":"verify","store":"store1"}',
          '',
        ].join('\n'),
      );
      writeFileSync(
        join(root, 'gc'),
        '{"name":"store1","path":"/backup/one","gc-schedule":"04:00"}',
      );
      mkdirSync(join(root, 'backup/one/vm/100'), { recursive: true });
      writeFileSync(join(root, 'backup/one/vm/100/owner'), 'pve@pbs!cluster\n');
      return s;
    };

    it('makes a part, a token and jobs of its own and leaves the others alone', () => {
      const s = shared();
      const r = s.run(['--apply'], '\n');
      expect(r.code).toBe(0);
      const log = s.log();
      const make = 'debug api create /admin/datastore/store1/namespace --name';
      expect(log.filter((l) => l.startsWith('debug'))).toEqual([
        `${make} sites`,
        `${make} north --parent sites`,
      ]);
      expect(log).toContain('user generate-token pve@pbs sites-north');
      for (const who of ['pve@pbs', 'pve@pbs!sites-north'])
        expect(log).toContain(
          `acl update /datastore/store1/sites/north DatastoreBackup --auth-id ${who}`,
        );
      expect(log.find((l) => l.startsWith('prune-job'))).toMatch(
        /^prune-job create keep-sites-north --store store1 --ns sites\/north /,
      );
      expect(log.find((l) => l.startsWith('verify-job'))).toMatch(
        /^verify-job create verify-sites-north --store store1 --ns sites\/north /,
      );
      // The token, the backups and the cleaning times of the first cluster stay as they are.
      expect(log.join('\n')).not.toMatch(/delete-token|change-owner|pve@pbs!cluster|gc-schedule/);
      expect(r.out).not.toContain('belong to pve@pbs!cluster');

      const again = s.run(['--apply'], 'n\n');
      expect(again.out).toContain('Nothing needed to change.');
      expect(s.log()).toEqual(log);
    });
  });

  it('makes a new secret for the token only when someone says that the cluster is new', () => {
    const s = server(sample());
    s.run(['--apply']);
    const made = () => s.log().filter((l) => l === 'user generate-token pve@pbs cluster').length;
    s.run(['--apply'], 'n\n');
    expect(made()).toBe(1);
    s.run(['--apply'], 'y\n');
    expect(s.log()).toContain('user delete-token pve@pbs cluster');
    expect(made()).toBe(2);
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

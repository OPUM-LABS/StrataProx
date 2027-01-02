// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { newGuest } from '../src/engine/guestList.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { canRestore, renderRestoreScript, restoreOrder } from '../src/engine/restoreScript.ts';
import type { Guest } from '../src/model/guests.ts';
import { SAMPLES } from '../src/model/samples.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { SCRIPT_TEST } from './helpers.ts';

/** Brings the guests of a lost cluster back. Tried with the real tools too: PLAN.md. */
const NIGHT = '2026-12-21T01:30:00Z';
const at = (text: string) => Date.parse(text) / 1000;

const guest = (id: number, name: string, over: Partial<Guest> = {}): Guest => ({
  ...newGuest('linux', []),
  ...{ id, name, ha: false, onboot: false },
  ...over,
});
const project = (guests: Guest[], over: Partial<ProjectData> = {}): ProjectData => ({
  ...SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(new Date('2026-12-24T08:00:00Z')),
  guests,
  rebuild: { of: 'prod', at: NIGHT, nodes: { '100': 'pve2', '101': 'gone1', '200': 'pve3' } },
  ...over,
});
const render = (p: ProjectData, locale: 'en' | 'de' = 'en') =>
  renderRestoreScript(p, planNetwork(p.config), locale);

interface Backup {
  kind?: 'vm' | 'ct';
  id: number;
  at: string;
  locked?: boolean;
  /** Lines of its settings. */
  config?: string;
}

let root = '';
afterEach(() => {
  if (root) rmSync(root, { recursive: true, force: true });
  root = '';
});

/** The first server of a new cluster; what a restore makes is a file, as on a real one. */
function server(p: ProjectData, backups: Backup[] | null) {
  root = mkdtempSync(join(tmpdir(), 'strataprox-restore-'));
  const put = (path: string, text = '') => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  const stub = (name: string, body: string) => {
    mkdirSync(join(root, 'bin'), { recursive: true });
    writeFileSync(join(root, 'bin', name), `#!/bin/bash\nR=${root}\n${body}\n`, { mode: 0o755 });
  };
  for (const n of ['pve1', 'pve2', 'pve3']) {
    put(`etc/pve/nodes/${n}/qemu-server/.keep`);
    put(`etc/pve/nodes/${n}/lxc/.keep`);
  }
  put('etc/pve/storage.cfg', 'dir: local\n\nrbd: vm-pool\n\nnfs: nas\n\npbs: pbs1\n');
  put('etc/pve/priv/storage/pbs1.enc', '{}');
  put('sys/class/net/vmbr0');
  put('log');
  const volume = (b: Backup) => `pbs1:backup/${b.kind ?? 'vm'}/${b.id}/${b.at.replace('.000', '')}`;
  for (const b of backups ?? [])
    put(
      `configs/${volume(b).replaceAll('/', '_')}`,
      b.config ?? 'scsi0: vm-pool:vm-1-disk-0,size=8G\n',
    );
  const list = (backups ?? []).map((b) => ({
    volid: volume(b),
    vmid: b.id,
    ctime: at(b.at),
    content: 'backup',
    ...(b.locked && { encrypted: 'aa:bb' }),
  }));
  put('list.json', JSON.stringify(list));
  stub('id', 'echo 0');
  stub('hostname', 'echo pve1');
  stub('pvesh', backups ? 'cat "$R/list.json"' : 'exit 1');
  stub('pvesm', '[ "$1" = extractconfig ] && cat "$R/configs/${2//\\//_}"');
  stub('pveum', 'case "$2" in list) echo "[]" ;; *) echo "pveum $*" >> "$R/log" ;; esac');
  stub('ha-manager', 'echo "ha-manager $*" >> "$R/log"');
  const restore = (tool: string, id: string, dir: string) =>
    `H=\${FAKE_HOST:-pve1}; echo "$H: ${tool} $*" >> "$R/log"
grep -qx "${id}" "$R/broken" 2>/dev/null && { echo "no space left" >&2; exit 1; }
touch "$R/etc/pve/nodes/$H/${dir}/${id}.conf"`;
  stub('qmrestore', restore('qmrestore', '$2', 'qemu-server'));
  stub('pct', restore('pct', '$2', 'lxc'));
  stub(
    'ssh',
    'for a; do last=$a; done; h=${@: -2:1}; h=${h#root@}; FAKE_HOST=pve${h: -1} exec bash -c "$last"',
  );
  put('restore.sh', render(p)!.code);
  return {
    put,
    run: (args: string[] = [], input = '') => {
      const r = spawnSync('bash', [join(root, 'restore.sh'), ...args], {
        encoding: 'utf8',
        input,
        env: { PATH: `${join(root, 'bin')}:/usr/bin:/bin`, STRATAPROX_ROOT: root, TZ: 'UTC' },
      });
      return { code: r.status, out: `${r.stdout}${r.stderr}` };
    },
    log: () => readFileSync(join(root, 'log'), 'utf8').split('\n').filter(Boolean),
    restored: () =>
      existsSync(join(root, 'etc/pve/strataprox-restored'))
        ? readFileSync(join(root, 'etc/pve/strataprox-restored'), 'utf8').trim().split('\n')
        : [],
  };
}

describe('the script that brings the guests back', SCRIPT_TEST, () => {
  it('exists only for a cluster that is set up again, with a Proxmox Backup Server', () => {
    const p = project([guest(100, 'web')]);
    expect(canRestore(p)).toBe(true);
    for (const l of ['en', 'de'] as const)
      expect(spawnSync('bash', ['-n'], { input: render(p, l)!.code }).status).toBe(0);
    expect(render(project([guest(100, 'web')], { rebuild: undefined }))).toBeNull();
    expect(render(project([guest(100, 'idea', { draft: true })]))).toBeNull();
    p.config.backup.solution = 'none';
    expect(render(p)).toBeNull();
  });

  it('takes the newest backup from before the night, never a later one', () => {
    const s = server(project([guest(100, 'web'), guest(101, 'late'), guest(102, 'none')]), [
      { id: 100, at: '2026-12-19T01:00:00Z' },
      { id: 100, at: '2026-12-21T01:00:00Z' },
      { id: 100, at: '2026-12-22T01:00:00Z' },
      { id: 101, at: '2026-12-23T01:00:00Z' },
      { id: 101, at: '2026-12-22T01:00:00Z' },
      // Another kind under this ID is another guest.
      { id: 102, kind: 'ct', at: '2026-12-19T01:00:00Z' },
    ]);
    const dry = s.run();
    expect(dry.code).toBe(0);
    expect(dry.out).toContain('> 100 web: backup of 2026-12-21 01:00, to pve2');
    expect(dry.out).toContain(
      '! 101 late only has backups from after the chosen night, the oldest from 2026-12-22 01:00',
    );
    expect(dry.out).toContain('! 102 none has no backup');
    expect(dry.out).toContain('> would restore 1 guests');
    expect([s.log(), s.restored()]).toEqual([[], []]);

    const r = s.run(['--apply'], 'y\n');
    expect(r.code).toBe(0);
    expect(s.log()).toEqual(['pve2: qmrestore pbs1:backup/vm/100/2026-12-21T01:00:00Z 100']);
    expect(s.restored()).toEqual(['100']);
    expect(r.out).toContain('!   101 late');
    // Again: it is there, and nothing happens to it.
    const again = s.run(['--apply'], 'y\n');
    expect(again.out).toContain('= 100 web is there already');
    expect(again.out).toContain('Nothing needed to change.');
    expect(s.log()).toHaveLength(1);
  });

  it('takes the newest one when no night was chosen', () => {
    const s = server(project([guest(100, 'web')], { rebuild: { of: 'prod', at: '' } }), [
      { id: 100, at: '2026-12-19T01:00:00Z' },
      { id: 100, at: '2026-12-23T01:00:00Z' },
    ]);
    expect(s.run().out).toContain('> 100 web: backup of 2026-12-23 01:00, to pve1');
  });

  it('puts each guest where it was, with its pool and HA, and starts none', () => {
    const guests = [
      guest(100, 'web', { pool: 'prod' }),
      // Its server is not in the plan any more.
      guest(101, 'files'),
      { ...guest(200, 'dns', { ha: true }), kind: 'container' as const },
    ];
    expect(restoreOrder(guests).map((g) => g.id)).toEqual([200, 100, 101]);
    const day = '2026-12-20T01:00:00Z';
    const s = server(project(guests), [
      {
        id: 100,
        at: day,
        config: 'scsi0: old-lvm:vm-100-disk-0\nide2: gone:iso/x.iso,media=cdrom\n',
      },
      {
        id: 101,
        at: day,
        config:
          'scsi0: nas:101/a.raw\nide2: gone:iso/x.iso,media=cdrom\nnet0: virtio=00,bridge=vmbr9\n',
      },
      {
        id: 200,
        kind: 'ct',
        at: day,
        config: 'rootfs: vm-pool:vm-200-disk-0\nnet0: name=eth0,bridge=vmbr0\n',
      },
    ]);
    const r = s.run(['--apply'], 'y\n');
    expect(s.log()).toEqual([
      `pve3: pct restore 200 pbs1:backup/ct/200/${day}`,
      'ha-manager add ct:200 --state stopped',
      'pveum pool add prod',
      `pve2: qmrestore pbs1:backup/vm/100/${day} 100 --storage vm-pool --pool prod`,
      `pve3: qmrestore pbs1:backup/vm/101/${day} 101`,
    ]);
    expect(r.out).toContain('its storage of before is not there: onto vm-pool');
    expect(r.out).toContain('!   101 files: vmbr9');
    expect(r.out).not.toContain('200 dns: vmbr0');
  });

  it('goes on after one that fails, and tries it again the next time', () => {
    const day = '2026-12-20T01:00:00Z';
    const s = server(project([guest(100, 'web'), guest(101, 'files')]), [
      { id: 100, at: day },
      { id: 101, at: day },
    ]);
    s.put('broken', '100\n');
    const r = s.run(['--apply'], 'y\n');
    expect(r.code).toBe(0);
    expect(r.out).toContain('! 100 web was not restored');
    expect(r.out).toMatch(/! Not restored.*\n! {3}100 web/);
    expect(r.out).toContain('> 2 of 2: 101 files');
    s.put('broken');
    const next = s.run(['--apply'], 'y\n');
    expect(next.out).toContain('= 101 files is there already');
    expect(next.out).toContain('> 1 of 1: 100 web');
  });

  it('does nothing without a yes, the backup server, or the key', () => {
    const day = '2026-12-20T01:00:00Z';
    const p = project([guest(100, 'web')]);
    const s = server(p, [{ id: 100, at: day, locked: true }]);
    expect(s.run(['--apply'], 'n\n').out).toContain('Nothing was restored.');
    rmSync(join(root, 'etc/pve/priv/storage/pbs1.enc'));
    expect(s.run(['--apply'], 'y\n')).toMatchObject({ code: 1 });
    expect(s.run().out).toContain('it asks for the old key');
    expect(s.log()).toEqual([]);
    rmSync(root, { recursive: true });
    const silent = server(p, null);
    expect(silent.run().out).toContain('does not tell which backups it has');
    silent.put('etc/pve/storage.cfg', 'dir: local\n');
    expect(silent.run().out).toContain('there is no storage pbs1');
  });
});

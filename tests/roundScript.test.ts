// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { roundScript, serverAddress, type RoundTask } from '../src/engine/roundScript.ts';
import { currentServer, nextPart, partBefore, skipServer, startRound, stepBack, stillRunning, takeIn, withStill } from '../src/engine/updateRound.ts'; // prettier-ignore
import { createDefaultProject } from '../src/model/defaults.ts';
import { ProjectDataSchema, type ProjectData, type RestoreTest, type UpdateRound } from '../src/model/schema.ts'; // prettier-ignore
import { fakeCluster } from './clusterFixture.ts';
import { SCRIPT_TEST } from './helpers.ts';
import { roundSandbox } from './roundSandbox.ts';

const NOW = new Date('2026-12-24T10:00:00Z');
const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000);

function project(): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
}
type Guest = UpdateRound['guests'][number];
const guest = (id: number, how: Guest['how'], to = '', type: Guest['type'] = 'vm'): Guest => ({
  ...{ id, name: `g${id}`, type, node: 'pve1', memoryGb: 1, how, to },
});
/** Server 1 with these guests, on its turn. */
function open(guests: Guest[], ha = false): ProjectData {
  const p = project();
  p.config.cluster.haRequired = ha;
  p.config.storage.primary = 'local';
  p.updateRound = { ...startRound(p.config, p.servers, NOW), order: [1, 2, 3], guests };
  return p;
}
const boxes: ReturnType<typeof roundSandbox>[] = [];
afterEach(() => boxes.splice(0).forEach((b) => b.remove()));
function server(p: ProjectData, locale: 'en' | 'de' = 'en') {
  const box = roundSandbox();
  boxes.push(box);
  const run = (task: Partial<RoundTask> & Pick<RoundTask, 'step'>, args: string[] = []) => {
    const made = roundScript(p, { kind: 'updates', server: 1, ...task }, locale)!;
    const r = spawnSync('bash', ['-s', '--', ...args], { input: made.script, encoding: 'utf8', env: { PATH: `${box.bin}:/usr/bin:/bin:/usr/sbin:/sbin`, ...box.env } }); // prettier-ignore
    return { status: r.status, out: r.stdout, err: r.stderr };
  };
  return { box, run };
}

describe('the steps for one guest that does not work', SCRIPT_TEST, () => {
  const step = (name: 'guest-start' | 'guest-reboot' | 'guest-force', id: number) =>
    ({ kind: 'guest', step: name, guest: id }) as const;
  it('start it, restart it, and switch it off hard', () => {
    const { box, run } = server(project());
    box.put(100, 'pve1', { on: false });
    let r = run(step('guest-start', 100));
    expect([r.status, r.err]).toEqual([0, '']);
    expect(r.out).toContain('100 runs.');
    // Once more changes nothing.
    r = run(step('guest-start', 100));
    expect(r.status).toBe(0);
    expect(box.log().filter((l) => l === 'qm start 100')).toHaveLength(1);
    expect(run(step('guest-reboot', 100)).out).toContain('100 was shut down and starts again.');
    writeFileSync(box.at('deaf'), '');
    r = run(step('guest-reboot', 100));
    expect(r.status).toBe(1);
    expect(r.out).toContain('was not restarted');
    box.clear();
    r = run(step('guest-force', 100));
    expect(r.status).toBe(0);
    expect(box.log().filter((l) => l.startsWith('qm'))).toEqual(['qm stop 100', 'qm start 100']);
  });
  it('leave a guest alone that is somewhere else, off or gone', () => {
    const { box, run } = server(project());
    box.put(100, 'pve2');
    let r = run(step('guest-force', 100));
    expect(r.status).toBe(3);
    expect(r.out).toContain('100 is on pve2 now');
    rmSync(box.at('etc/pve/nodes/pve2/qemu-server/100.conf'));
    r = run(step('guest-start', 100));
    expect([r.status, r.out.includes('on no server any more')]).toEqual([3, true]);
    rmSync(box.at('on/100'));
    box.put(100, 'pve1', { on: false });
    expect(run(step('guest-reboot', 100)).out).toContain('Start it instead');
    expect(box.log().filter((l) => /^(qm|pct) (stop|start|reboot)/.test(l))).toEqual([]);
  });
  it('are only made for a guest the servers have', () => {
    const p = project();
    expect(roundScript(p, { ...step('guest-start', 4711), server: 1 }, 'en')).toBeNull();
    expect(roundScript(p, { kind: 'guest', step: 'guest-start', server: 1 }, 'en')).toBeNull();
    expect(roundScript(p, { ...step('guest-start', 200), server: 1 }, 'en')!.script).toContain('pct start 200'); // prettier-ignore
  });
});

describe('the steps on a server', SCRIPT_TEST, () => {
  it('move, stop and hand over the guests, until nothing runs there', () => {
    const { box, run } = server(open([guest(100, 'move', 'pve2'), guest(101, 'stop'), guest(102, 'ha'), guest(200, 'move', 'pve3', 'container')], true)); // prettier-ignore
    [100, 101].forEach((id) => box.put(id, 'pve1'));
    box.put(102, 'pve1', { ha: true });
    box.put(200, 'pve1', { type: 'ct' });
    const r = run({ step: 'empty' });
    expect([r.status, r.err]).toEqual([0, '']);
    expect(r.out).toContain('Nothing runs on this server any more.');
    expect([100, 101, 102, 200].map(box.where)).toEqual(['pve2', 'pve1', 'pve3', 'pve3']);
    const did = box.log().filter((l) => !l.startsWith('systemd'));
    // What cannot move is off before HA begins.
    expect(did).toEqual(['qm shutdown 101 --timeout 300', 'ha-manager crm-command node-maintenance enable pve1', 'qm migrate 100 pve2 --online --with-local-disks', 'pct migrate 200 pve3 --restart']); // prettier-ignore
    // Once more does nothing twice.
    box.clear();
    expect(run({ step: 'empty' }).status).toBe(0);
    expect(box.log().join()).not.toMatch(/qm (migrate|shutdown)|pct/);
  });

  it('say what still runs, and go on after one that does not move', () => {
    const { box, run } = server(open([guest(100, 'move', 'pve2'), guest(200, 'stop', '', 'container')])); // prettier-ignore
    box.put(100, 'pve1');
    box.put(200, 'pve1', { type: 'ct' });
    box.put(300, 'pve1');
    writeFileSync(
      box.at('etc/pve/nodes/pve1/qemu-server/300.conf'),
      'name: web\n[old]\nname: before\n',
    );
    writeFileSync(box.at('stuck'), '');
    const r = run({ step: 'empty' });
    expect(r.status).toBe(3);
    expect(r.out).toContain('! 100 could not be moved.');
    expect(r.out).toContain('Still running here: 100, 300 (web)');
    // No restart as long as that is so.
    expect([run({ step: 'restart' }).status, box.log().includes('later')]).toEqual([3, false]);
  });

  it('never take a server that gives no answer for an empty one', () => {
    const p = open([guest(100, 'move', 'pve2')]);
    const { box, run } = server(p);
    box.put(100, 'pve1');
    box.put(200, 'pve1', { type: 'ct' });
    for (const name of ['qm', 'pct']) box.tool(name, `echo "${name} $*" >> '${box.root}/log'; echo 'SyntaxError' >&2; exit 1`); // prettier-ignore
    const r = run({ step: 'empty' });
    expect(r.status).toBe(3);
    expect(r.out).toContain('does not say whether these run: 100, 200');
    expect(r.out).not.toContain('Nothing runs on this server any more');
    expect([run({ step: 'restart' }).status, box.log().includes('later')]).toEqual([3, false]);
    // Nor is one switched off for maintenance.
    p.updateRound = { ...p.updateRound!, for: 'maintenance', order: [1], part: 'update' };
    expect([run({ step: 'off' }).status, box.log().includes('later')]).toEqual([3, false]);
    // The folder of the cluster is away: nobody knows which guests there are.
    rmSync(box.at('etc/pve/nodes/pve1'), { recursive: true });
    expect(run({ step: 'restart' }).status).toBe(3);
  });

  it('switch off a server that is out for maintenance, and no other', () => {
    const p = open([guest(100, 'move', 'pve2')]);
    p.updateRound = { ...p.updateRound!, for: 'maintenance', order: [1], part: 'update' };
    const { box, run } = server(p);
    box.put(100, 'pve1');
    expect(run({ step: 'off' }).out).toContain('Still running here: 100');
    box.move('etc/pve/nodes/pve1/qemu-server/100.conf', 'etc/pve/nodes/pve2/qemu-server/100.conf');
    expect([run({ step: 'off' }).status, box.log().includes('later')]).toEqual([0, true]);
    delete p.updateRound.for;
    expect(roundScript(p, { kind: 'updates', step: 'off', server: 1 }, 'en')).toBeNull();
  });

  it('bring the guests back from wherever they are', () => {
    const { box, run } = server(open([guest(100, 'move', 'pve2'), guest(101, 'stop'), guest(200, 'move', 'pve2', 'container'), guest(999, 'move', 'pve2')], true)); // prettier-ignore
    box.put(100, 'pve3');
    box.put(101, 'pve1', { on: false });
    box.put(200, 'pve2', { type: 'ct' });
    const r = run({ step: 'back' });
    expect([r.status, r.err]).toEqual([0, '']);
    expect([100, 101, 200].map(box.where)).toEqual(['pve1', 'pve1', 'pve1']);
    expect(existsSync(box.at('on/101'))).toBe(true);
    expect(r.out).toContain('999 is not on this server any more');
    expect(box.log()).toContain('pvesh create /nodes/pve3/qemu/100/migrate --target pve1 --online 1 --with-local-disks 1'); // prettier-ignore
    expect(box.log()).toContain('ha-manager crm-command node-maintenance disable pve1');
    box.move('etc/pve/nodes/pve1/qemu-server/100.conf', 'etc/pve/nodes/pve2/qemu-server/100.conf');
    writeFileSync(box.at('stuck'), '');
    expect(run({ step: 'back' })).toMatchObject({ status: 1, out: expect.stringContaining('100 is still on pve2') }); // prettier-ignore
  });

  it('name the guests HA has not brought back, instead of saying all are here', () => {
    const { box, run } = server(open([guest(102, 'ha')], true));
    box.put(102, 'pve3', { ha: true });
    writeFileSync(box.at('keeps'), '');
    const r = run({ step: 'back' });
    expect(r.status).toBe(1);
    expect(r.out).toContain('HA has not brought these back: 102');
    expect(r.out).not.toContain('All guests are back');
    rmSync(box.at('keeps'));
    expect(run({ step: 'back' })).toMatchObject({ status: 0, out: expect.stringContaining('All guests are back') }); // prettier-ignore
  });

  it('are planned again with the guests that came since the last read', () => {
    const p = open([guest(100, 'move', 'pve2')]);
    const out = '! 100 could not be moved.\nStill running here: 100, 101 (gpu), 777 (new)\n';
    const named = stillRunning(out);
    expect(named).toEqual(['100', '101 (gpu)', '777 (new)']);
    expect(stillRunning('Hier läuft noch: 100 (web)\n')).toEqual(['100 (web)']);
    expect(stillRunning('Nothing runs on this server any more.\n')).toEqual([]);
    const next = withStill(p.updateRound!, 'pve1', named, p.config, p.servers);
    // Its card is in the server, so it cannot move; the one no read knows stays for a person.
    expect(next.guests.map((g) => [g.id, g.how])).toEqual([[100, 'move'], [101, 'stop']]); // prettier-ignore
  });

  it('let every server look for updates, and name the one that cannot', () => {
    const { box, run } = server(project());
    const nodes = [['pve1', 1], ['pve2', 0], ['pve3', 0]].map(([name, local], i) => ({ type: 'node', name, local, online: 1, ip: `192.0.2.${i + 11}` })); // prettier-ignore
    box.tool('pvesh', `echo '${JSON.stringify([{ type: 'cluster', name: 'lab' }, ...nodes])}'`);
    box.tool('ssh', `echo "ssh $*" >> '${box.at('log')}'; [ ! -e '${box.at('deaf')}' ]`);
    // No round has to be open for it.
    const r = run({ step: 'lists' });
    expect([r.status, r.err]).toEqual([0, '']);
    expect(r.out).toContain('Every server has looked for updates.');
    expect(box.log().filter((l) => /apt-get update/.test(l)).map((l) => /192\.0\.2\.\d+/.exec(l)?.[0])).toEqual([undefined, '192.0.2.12', '192.0.2.13']); // prettier-ignore
    expect(box.log().join()).not.toContain('upgrade');
    writeFileSync(box.at('deaf'), '');
    const bad = run({ step: 'lists' });
    expect(bad.status).toBe(1);
    expect(bad.out).toContain('! pve3 could not load its package lists.');
  });

  it('install the updates, but never without Proxmox VE itself', () => {
    const { box, run } = server(open([]));
    const r = run({ step: 'update' });
    expect(r.status).toBe(0);
    expect(r.out).toContain('A newer kernel is installed (6.17.4-1-pve)');
    expect(box.log()).toContain('apt-get -y -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold full-upgrade'); // prettier-ignore
    box.clear();
    writeFileSync(box.at('plan'), 'Remv proxmox-ve [9.0.0]\n');
    expect(run({ step: 'update' })).toMatchObject({ status: 3, out: expect.stringContaining('would remove Proxmox VE') }); // prettier-ignore
    writeFileSync(box.at('offline'), '');
    expect(run({ step: 'update' }).status).toBe(1);
    expect(box.log().join()).not.toContain('force-confold');
  });

  it('do nothing on another server', () => {
    const { box, run } = server(open([guest(100, 'move', 'pve2')]));
    writeFileSync(box.at('name'), 'pve2\n');
    box.put(100, 'pve1');
    for (const step of ['empty', 'restart', 'update', 'back'] as const)
      expect(run({ step }), step).toMatchObject({ status: 3, out: expect.stringContaining('This is pve2, not pve1') }); // prettier-ignore
    expect(box.log()).toEqual([]);
  });

  it('are found again after the connection broke, and no other one starts beside them', () => {
    const { box, run } = server(open([]));
    expect(run({ step: 'update' }, ['--follow']).status).toBe(5);
    const first = run({ step: 'update' });
    box.clear();
    // How it ended is still there; it does not run again.
    const again = run({ step: 'update' }, ['--follow']);
    expect([again.status, again.out]).toEqual([0, first.out]);
    expect(box.log()).toEqual([]);
    writeFileSync(box.at('pid'), String(process.pid));
    // It says which one, and since when.
    expect(run({ step: 'empty' })).toMatchObject({ status: 3, out: expect.stringMatching(/still at work on this server: “Install the updates on pve1 now”, since \d\d:\d\d/) }); // prettier-ignore
    expect(run({ step: 'restart' }).status).toBe(3);
  });

  it('restart it, and tell which start it was', () => {
    const { box, run } = server(open([]));
    const r = run({ step: 'restart' });
    expect([r.status, box.log().at(-1)]).toEqual([0, 'later']);
    expect(r.out).toMatch(/^strataprox-boot 11111111-/m);
  });

  it('refuse a project whose names would be commands', () => {
    const p = open([guest(100, 'move', 'pve2; reboot')]);
    expect(roundScript(p, { kind: 'updates', step: 'empty', server: 1 }, 'en')).toBeNull();
    const named = open([]);
    named.servers['1']!.host = "x'$(reboot)";
    expect(roundScript(named, { kind: 'updates', step: 'update', server: 1 }, 'en')).toBeNull();
    const plain = open([]);
    expect(roundScript(plain, { kind: 'updates', step: 'update', server: 9 }, 'en')).toBeNull();
    expect(roundScript(plain, { kind: 'nics', step: 'empty', server: 1 }, 'en')).toBeNull();
    expect(roundScript(plain, { kind: 'updates', step: 'prepare', server: 1 }, 'en')).toBeNull();
    expect(serverAddress(plain.config, plain.servers, 1)).toMatch(/^\d+(\.\d+){3}$/);
  });
});

describe('the new names of the cards', SCRIPT_TEST, () => {
  const nics = (to: string): ProjectData => {
    const p = open([]);
    p.nicRound = { ...p.updateRound!, names: { '1': [{ from: 'eno1', to, mac: '02:00:00:00:01:00' }] } }; // prettier-ignore
    return p;
  };

  it('are not prepared when something stands in the way, and nothing is left behind', () => {
    const { box, run } = server(nics('nic0'));
    const r = run({ kind: 'nics', step: 'prepare' });
    expect(r.status).toBe(3);
    expect(r.out).toContain('Nothing was changed');
    expect(existsSync(box.at('root/strataprox-nic-names'))).toBe(false);
    expect(readFileSync(box.at('root/strataprox-nic-names.sh'), 'utf8')).toContain('eno1 nic0');
  });

  it('that are prepared are not prepared again, but others are after a way back', () => {
    const { box, run } = server(nics('nic0'));
    run({ kind: 'nics', step: 'prepare' });
    // As the script leaves it.
    spawnSync('mkdir', ['-p', box.at('root/strataprox-nic-names')]);
    writeFileSync(box.at('etc/network/interfaces'), 'a\n');
    writeFileSync(box.at('root/strataprox-nic-names/interfaces'), 'a\n');
    writeFileSync(box.at('etc/network/interfaces.new'), 'b\n');
    expect(run({ kind: 'nics', step: 'prepare' })).toMatchObject({ status: 0, out: expect.stringContaining('prepared already') }); // prettier-ignore
    const other = roundScript(nics('nic5'), { kind: 'nics', step: 'prepare', server: 1 }, 'en')!;
    const go = () => spawnSync('bash', ['-s'], { input: other.script, encoding: 'utf8', env: { PATH: `${box.bin}:/usr/bin:/bin`, ...box.env } }); // prettier-ignore
    expect(go().stdout).toContain('Taken back');
    expect(existsSync(box.at('etc/network/interfaces.new'))).toBe(false);
  });

  it('are taken back only where the script is', () => {
    const { run } = server(nics('nic0'));
    expect(run({ kind: 'nics', step: 'undo' })).toMatchObject({ status: 3, out: expect.stringContaining('is not on this server') }); // prettier-ignore
  });
});

describe('the copy of a guest', SCRIPT_TEST, () => {
  const testing = (type: RestoreTest['type'] = 'vm'): ProjectData => ({
    ...open([]),
    restoreTests: {
      done: [],
      open: { guest: 100, name: 'web', type, id: 9000, volume: 'store1:backup/vm/100/2026-12-20T01:00:05Z', storage: 'local-zfs', on: 'pve1', startedAt: NOW.toISOString(), part: 'restore', result: 'ok', note: '', minutes: null }, // prettier-ignore
    },
  });
  const at = { kind: 'restore' } as const;

  it('comes back cut off, starts, and goes again', () => {
    const { box, run } = server(testing());
    // Nothing to start or delete before.
    expect([run({ ...at, step: 'start' }).status, run({ ...at, step: 'remove' }).status]).toEqual([3, 0]); // prettier-ignore
    const r = run({ ...at, step: 'restore' });
    expect([r.status, r.err]).toEqual([0, '']);
    const conf = box.conf(9000);
    expect(conf).toMatch(/net0: .*link_down=1/);
    expect(conf).toContain('name: restore-test-100');
    expect(conf).toContain('onboot: 0');
    expect(conf).not.toContain('hostpci');
    // It does not restore over it.
    box.clear();
    expect(run({ ...at, step: 'restore' }).status).toBe(0);
    expect(box.log().join()).not.toContain('qmrestore');
    expect(run({ ...at, step: 'start' }).status).toBe(0);
    expect(run({ ...at, step: 'ask' }).out).toContain('asked agent');
    expect(run({ ...at, step: 'remove' }).status).toBe(0);
    expect(box.where(9000)).toBe('');
  });

  it('is made of a backup StrataProx looks for, wherever it is', () => {
    const p = testing();
    const { run } = server(p);
    const r = run({ ...at, step: 'list', guest: 100 });
    expect([r.status, r.err]).toEqual([0, '']);
    expect(r.out).toContain('store1:backup/vzdump-qemu-100');
    expect(r.out).not.toContain('store2');
    expect(roundScript(p, { ...at, step: 'list', server: 1, guest: 12345 }, 'en')).toBeNull();
  });

  it('of a container loses the folders of the server', () => {
    const { box, run } = server(testing('container'));
    expect(run({ ...at, step: 'restore' }).status).toBe(0);
    expect(box.conf(9000, 'lxc')).toMatch(/link_down=1/);
    expect(box.conf(9000, 'lxc')).not.toContain('/mnt/data');
  });

  it('is never another guest, and does not start with a network', () => {
    const { box, run } = server(testing());
    box.put(9000, 'pve1');
    expect(run({ ...at, step: 'restore' }).status).toBe(3);
    expect(run({ ...at, step: 'remove' })).toMatchObject({ status: 3, out: expect.stringContaining('Nothing was deleted') }); // prettier-ignore
    expect(box.where(9000)).toBe('pve1');
    writeFileSync(box.at('etc/pve/nodes/pve1/qemu-server/9000.conf'), 'name: restore-test-100\nnet0: virtio=x,bridge=vmbr1\n'); // prettier-ignore
    rmSync(box.at('on/9000'));
    expect(run({ ...at, step: 'start' })).toMatchObject({ status: 3, out: expect.stringContaining('still has a network') }); // prettier-ignore
    expect(existsSync(box.at('on/9000'))).toBe(false);
  });
});

describe('the way back', () => {
  const p = open([]);
  const { config } = p;
  const round = p.updateRound!;
  const go = (r: UpdateRound, n: number) => {
    let at = r;
    for (let i = 0; i < n; i++) at = nextPart(at, config, later(i + 1));
    return at;
  };

  it('goes through the parts, the servers and to before the round', () => {
    expect(partBefore(round, config)).toBeNull();
    expect(stepBack(round, config, NOW)).toBeNull();
    const parts = [];
    for (let r: UpdateRound | null = go(round, 12); r; r = stepBack(r, config, NOW))
      parts.push(`${currentServer(r) ?? '-'} ${r.part}`);
    expect(parts).toEqual(['- empty', '3 back', '3 check', '3 update', '3 empty', '2 back', '2 check', '2 update', '2 empty', '1 back', '1 check', '1 update', '1 empty']); // prettier-ignore
  });

  it('keeps what a read has shown, and is a project that can be saved', () => {
    const back = stepBack(go(round, 3), config, later(60))!;
    expect([back.part, back.since]).toEqual(['check', later(2).toISOString()]);
    // The server before was read long ago.
    const earlier = stepBack(stepBack(go(round, 4), config, later(60))!, config, later(61))!;
    expect(earlier.since).toBe(later(61).toISOString());
    expect(ProjectDataSchema.safeParse({ ...p, updateRound: back }).success).toBe(true);
  });

  it('takes in one that was left out', () => {
    const skipped = skipServer(round, config, NOW);
    expect(partBefore(skipped, config)).toEqual({ node: 1, part: 'empty' });
    expect(currentServer(stepBack(skipped, config, NOW)!)).toBe(1);
    const all = takeIn(go(skipped, 8), 1);
    expect([all.order, currentServer(all), all.part]).toEqual([[2, 3, 1], 1, 'empty']);
  });
});

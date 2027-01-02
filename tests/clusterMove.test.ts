// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { freeStart } from '../src/engine/clusterFit.ts';
import type { FitLink } from '../src/lib/customerFit.ts';
import { arrived, leaveCommands, leaveFindings, leaveNow, mayStayOn, needsAddress, suggestLeaving, type OtherCluster } from '../src/engine/clusterMove.ts'; // prettier-ignore
import { copyGuest, newGuest } from '../src/engine/guestList.ts';
import { guestStatus } from '../src/engine/guestStatus.ts';
import { parseHash, toHash } from '../src/lib/routes.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { withFreeStart } from '../src/model/freeStart.ts';
import { GuestSchema, LEAVE_STEPS, type Guest, type GuestKind, type Leaving } from '../src/model/guests.ts'; // prettier-ignore
import type { ProjectConfig } from '../src/model/schema.ts';
import type { LiveGuest } from '../src/model/serverFacts.ts';

const ID = '11111111-1111-4111-8111-111111111111';
const home = (edit?: (c: ProjectConfig) => void) => {
  const c = createDefaultConfig();
  c.backup.solution = 'pbs';
  c.backup.pbsAddress = '10.20.30.40';
  edit?.(c);
  return c;
};
/** The same networks as at home: one site, the same switches. */
const twin = (edit?: (c: ProjectConfig) => void, guestIds: number[] = []): OtherCluster => ({
  ...{ id: ID, name: 'North', guestIds, config: home(edit) },
});
/** One that began with free values. */
const north = (guestIds: number[] = [], edit?: (c: ProjectConfig) => void): OtherCluster => {
  const config = withFreeStart(home(), freeStart([{ id: 'a', name: 'a', config: home(), guestIds: [] }], createDefaultConfig())); // prettier-ignore
  edit?.(config);
  return { id: ID, name: 'North', guestIds, config };
};
const guest = (kind: GuestKind = 'linux', patch: Partial<Guest> = {}): Guest => ({
  ...newGuest(kind, []),
  ...{ id: 100, name: 'web', network: 'vnet100', storage: 'ceph-vm' },
  ...patch,
});
const live = (check: object, patch: object = {}) =>
  ({ id: 100, type: 'vm', name: 'web', node: 'pve2', running: true, check: { backup: true, noBackup: [], onboot: true, ha: false, snapshots: null, agent: true, cpu: 'host', ...check }, ...patch }) as unknown as LiveGuest; // prettier-ignore
const all = (g: Guest, from: ProjectConfig, to: OtherCluster, v: Leaving, link: FitLink = 'line') =>
  // prettier-ignore
  Object.values(leaveCommands(g, null, from, to, v, link)).flat();
const text = (...a: Parameters<typeof all>) => all(...a).map((c) => c.text).join('\n'); // prettier-ignore

describe('moving a guest to another cluster', () => {
  it('proposes a free ID in the range, the storage and the network of the same kind', () => {
    const v = suggestLeaving(guest(), home(), north([1000]), 'line');
    expect(v).toMatchObject({ project: ID, name: 'North', way: 'direct', id: 1001, done: [] });
    expect(v.nets).toEqual(['vnet100']);
    expect(v.storage).not.toBe('');
    // Without a range there, a free number stays.
    expect(suggestLeaving(guest(), home(), twin(), 'lan').id).toBe(100);
    expect(suggestLeaving(guest(), home(), twin(undefined, [100]), 'lan').id).not.toBe(100);
    // Without a way between them, only a backup works.
    expect(suggestLeaving(guest(), home(), north(), 'none').way).toBe('backup');
    expect(GuestSchema.parse({ ...guest(), leaving: v }).leaving).toEqual(v);
  });

  it('sees what stands in the way and what has to be done before', () => {
    const of = (
      g: Guest,
      to: OtherCluster,
      l: LiveGuest | null,
      patch: Partial<Leaving> = {},
      from = home(),
    ) =>
      // prettier-ignore
      leaveFindings(g, l, from, to, { ...suggestLeaving(g, from, to, 'line'), ...patch }, 'line');
    const ids = (...a: Parameters<typeof of>) => of(...a).filter((f) => f.level !== 'know').map((f) => f.id); // prettier-ignore
    expect(ids(guest(), north(), null)).toEqual([]);
    expect(ids(guest(), north([7000]), null, { id: 7000 })).toEqual(['idTaken']);
    expect(ids(guest(), north(), null, { nets: [''] })).toEqual(['openNet']);
    expect(ids(guest(), north(), null, { storage: 'gone' })).toEqual(['noStorage']);
    expect(ids(guest(), north(), live({ ha: true, snapshots: { count: 2, oldest: 0 }, devices: [{ type: 'pci', ref: 'mapping:gpu' }] }))).toEqual(['device', 'ha', 'snapshots']); // prettier-ignore
    expect(ids(guest('linux', { address: '10.10.100.20/24' }), north(), null)).toEqual(['address']);
    expect(ids(guest('linux', { address: '10.10.100.20/24' }), twin(), null)).toEqual([]);
    expect(ids(guest(), north([], (c) => (c.meta.pveVersion = 8)), null, {}, home((c) => (c.meta.pveVersion = 9)))).toEqual(['older']); // prettier-ignore
    expect(ids(guest(), north(), null, { way: 'backup' })).toEqual(['key']);
    expect(of(guest(), north(), null, { nets: [''] })[0]!.level).toBe('stop');
  });

  it('copies from server to server with a token that expires', () => {
    const v = suggestLeaving(guest(), home(), north(), 'line');
    const c = leaveCommands(guest(), live({}), home(), north(), v, 'line');
    expect(c.open.every((x) => x.on === 'there')).toBe(true);
    expect(c.open[0]!.text).toMatch(/^pveum user token add root@pam move100 --privsep 0 --expire "\$\(date -d/); // prettier-ignore
    // It never starts here again, before anything is copied.
    expect(c.copy[0]).toMatchObject({ on: 'here' });
    expect(c.copy[0]!.text).toBe('qm set 100 --onboot 0\nqm shutdown 100 --timeout 300');
    const send = c.copy[1]!.text;
    expect(send).toContain('qm remote-migrate 100 1000 ');
    expect(send).toContain('host=10.11.10.11');
    expect(send).toContain('--target-bridge vnet100:vnet100');
    expect(send).not.toMatch(/--online|--delete/);
    // In double quotes, a shell would take `!move100` for a line of its history.
    expect(send).toContain('\'apitoken=PVEAPIToken=root@pam!move100=\'"$SECRET"');
    expect(c.finish.map((x) => [x.id, x.on])).toEqual([
      ['again', 'there'],
      ['dropToken', 'there'],
      ['delete', 'here'],
    ]);
  });

  it('stays on only where nothing about its network changes', () => {
    const v = suggestLeaving(guest(), home(), twin(), 'lan');
    expect(mayStayOn(guest(), home(), twin(), v, 'lan')).toBe(true);
    expect(mayStayOn(guest(), home(), twin(), v, 'line')).toBe(false);
    expect(mayStayOn(guest(), home(), twin(), { ...v, way: 'backup' }, 'lan')).toBe(false);
    expect(mayStayOn(guest('container'), home(), twin(), v, 'lan')).toBe(false);
    expect(mayStayOn(guest(), home(), north(), suggestLeaving(guest(), home(), north(), 'lan'), 'lan')).toBe(false); // prettier-ignore
    const t = text(guest(), home(), twin(), { ...v, online: true });
    expect(t).toContain('--online 1');
    expect(t).not.toMatch(/shutdown|qm start/);
  });

  it('goes over the backup server, which the other cluster sees for a while', () => {
    const from = home((c) => ((c.backup.pbsNamespace = 'south'), (c.backup.encrypt = true)));
    const v = { ...suggestLeaving(guest(), from, north(), 'none'), id: 1000 };
    const c = leaveCommands(guest(), null, from, north(), v, 'line');
    expect(c.open.map((x) => x.id)).toEqual(['storage', 'key']);
    expect(c.open[0]!.text).toContain("--namespace south --username 'pve@pbs!south'");
    expect(c.copy.map((x) => [x.id, x.on])).toEqual([['stop', 'here'], ['backup', 'here'], ['restore', 'there']]); // prettier-ignore
    expect(c.copy[2]!.text).toMatch(
      /^qmrestore "\$\(pvesm list from-old --content backup --vmid 100 /,
    );
    expect(c.finish.map((x) => x.id)).toContain('dropStorage');
    // The same place, without a key: it is seen there already.
    // Not connected, nobody there reaches the backup server.
    expect(text(guest(), from, north(), v, 'none')).toContain('--dumpdir');
    expect(text(guest(), from, north(), v, 'none')).not.toContain('from-old');
    const plain = home((x) => (x.backup.encrypt = false));
    const same = leaveCommands(
      guest(),
      null,
      plain,
      north([], (x) => (x.backup.encrypt = false)),
      v,
      'line',
    );
    expect(same.open).toEqual([]);
    expect(same.copy[2]!.text).toContain('pvesm list pbs1 ');
  });

  it('carries a file over when there is no backup server', () => {
    const from = home((c) => (c.backup.solution = 'none'));
    const v = { ...suggestLeaving(guest('container'), from, north(), 'none'), id: 1000 };
    const t = text(guest('container'), from, north(), v);
    expect(t).toContain('vzdump 100 --mode stop --compress zstd --dumpdir /var/lib/vz/dump');
    expect(t).toMatch(/pct restore 1000 "\$\(ls \/var\/lib\/vz\/dump\/vzdump-lxc-100-/);
    expect(t).not.toMatch(/\bqm /);
  });

  it('puts each network card into its network there', () => {
    // No SDN: one bridge, and the VLAN is in the settings of the guest.
    const plain = (vlan: number) => (c: ProjectConfig) => {
      c.network.stack = 'linux';
      c.network.addressing.vlans.vm.id = vlan;
    };
    const from = home(plain(100));
    const to = twin(plain(300));
    const g = guest('linux', { network: 'vmbr0' });
    const v = suggestLeaving(g, from, to, 'lan');
    const [nets] = leaveCommands(g, null, from, to, v, 'line').look;
    expect(nets).toMatchObject({ id: 'nets', on: 'there' });
    expect(nets!.text).toContain(',tag=300"');
    // What the line makes of the settings that arrived.
    const run = (line: string, config: string) =>
      execFileSync('bash', ['-c', `qm() { if [ "$1" = config ]; then printf '%s\\n' "$CONFIG"; else echo "$*"; fi; }\n${line}`], { encoding: 'utf8', env: { ...process.env, CONFIG: config } }).trim(); // prettier-ignore
    expect(run(nets!.text, 'cores: 2\nnet0: virtio=02:00:00:00:00:01,bridge=vmbr0,firewall=1,tag=100\nnet1: x')) // prettier-ignore
      .toBe(`set ${v.id} --net0 virtio=02:00:00:00:00:01,bridge=vmbr0,firewall=1,tag=300`);
  });

  it('gives a container its new address with the network', () => {
    const g = guest('container', { address: '10.10.100.20/24', gateway: '10.10.100.1' });
    const to = north();
    const v = { ...suggestLeaving(g, home(), to, 'line'), address: '10.11.100.20/24' };
    expect(needsAddress(g, to, v)).toBe(true);
    const line = leaveCommands(g, null, home(), to, v, 'line').look.find(
      (x) => x.id === 'nets',
    )!.text;
    const out = execFileSync('bash', ['-c', `pct() { if [ "$1" = config ]; then echo 'net0: name=eth0,bridge=vnet100,gw=10.10.100.1,hwaddr=02:00:00:00:00:02,ip=10.10.100.20/24,type=veth'; else echo "$*"; fi; }\n${line}`], { encoding: 'utf8' }).trim(); // prettier-ignore
    expect(out).toContain('ip=10.11.100.20/24');
    expect(out).not.toContain('10.10.100.');
    expect(arrived(g, to, v)).toMatchObject({ id: v.id, address: '10.11.100.20/24' });
  });

  it('writes commands that every shell can read', () => {
    for (const kind of ['linux', 'cloud', 'windows', 'container'] as const)
      for (const way of ['direct', 'backup'] as const)
        for (const pbs of [true, false]) {
          const from = home((c) => { if (!pbs) c.backup.solution = 'none'; }); // prettier-ignore
          const g = guest(kind, { ha: true, onboot: true, address: '10.10.100.20/24' });
          const v = { ...suggestLeaving(g, from, north(), 'line'), way, address: '10.11.100.20/24' }; // prettier-ignore
          // What stands in <…> is put in by hand.
          const script = text(g, from, north(), v).replace(/<[A-Z-]+>/g, 'X');
          expect(() => execFileSync('bash', ['-n'], { input: script })).not.toThrow();
        }
  });

  it('goes step by step, and arrives as a guest of the other project', () => {
    const v = suggestLeaving(guest(), home(), north(), 'line');
    expect(leaveNow(v)).toBe('ready');
    expect(leaveNow({ ...v, done: ['ready', 'open'] })).toBe('copy');
    expect(leaveNow({ ...v, done: [...LEAVE_STEPS] })).toBeNull();
    const g = guest('linux', { leaving: v, device: 'usb', deviceId: '0951:1666', disks: [{ storage: 'ceph-vm', sizeGb: 10, path: '', backup: true }] }); // prettier-ignore
    const there = arrived(g, north(), v);
    expect(there).toMatchObject({ id: 1000, name: 'web', network: 'vnet100', device: 'none' });
    expect(there).not.toHaveProperty('leaving');
    expect(there).not.toHaveProperty('deviceId');
    expect(there.disks[0]!.storage).toBe(v.storage);
    expect(GuestSchema.safeParse(there).success).toBe(true);
    // It runs there, though the last read of that cluster was before.
    const read = (at: string) => ({ guests: [], readAt: at, complete: true });
    const now = new Date('2026-12-28T10:00:00Z');
    const came = arrived(g, north(), v, now);
    expect(guestStatus(came, null).status).toBe('unread');
    expect(guestStatus(came, read('2026-12-27T00:00:00Z')).status).toBe('unread');
    expect(guestStatus(came, read('2026-12-29T00:00:00Z')).status).toBe('gone');
  });

  it('is of no other guest and in no link', () => {
    const v = suggestLeaving(guest(), home(), north(), 'line');
    const g = { ...guest(), leaving: v };
    expect(copyGuest(g, [g])).not.toHaveProperty('leaving');
    const p = { ...createDefaultProject(), guests: [g] };
    expect(JSON.stringify(sharedProject(p, { guests: true }))).not.toContain(ID);
    expect(toHash({ view: 'guests', guest: 100, leave: true })).toBe('#/guests/100/move');
    expect(parseHash('#/guests/100/move')).toEqual({ view: 'guests', guest: 100, leave: true });
    expect(parseHash('#/guests/100')).toEqual({ view: 'guests', guest: 100 });
  });
});

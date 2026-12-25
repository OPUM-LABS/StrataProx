import { describe, expect, it } from 'vitest';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import {
  csvCells,
  downtime,
  LIST_COMMAND,
  mergeMoves,
  moveCommands,
  moveHints,
  moveProgress,
  movesCsv,
  parseMoves,
  suggestEvenings,
  withVmids,
} from '../src/engine/moves.ts';
import { likelyHours } from '../src/engine/migration.ts';
import { createProjectStore } from '../src/store/projectStore.ts';
import { openRounds } from '../src/lib/openRounds.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { MoveSchema, type Move, type ProjectConfig } from '../src/model/schema.ts';
import { SAMPLES } from '../src/model/samples.ts';

const base = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build();
const config = (source: 'vmware' | 'hyperv'): ProjectConfig => ({
  ...base.config,
  migration: { ...base.config.migration, source, link: '10G' },
});
const vmware = config('vmware');
const plan = planNetwork(vmware);
const read = (text: string, c = vmware): Move[] => {
  const r = parseMoves(text, c, plan);
  if (!r.ok) throw new Error('not read');
  return r.moves;
};
const move = (over: Partial<Move>): Move => MoveSchema.parse({ id: 'm1', name: 'web1', ...over });

describe('the list of VMs', () => {
  it('is read from PowerCLI', () => {
    const [a, b] = read(
      [
        '"Name","OS","Firmware","NumCpu","MemoryGB","Disks","Network","IP","MAC","TPM","Snapshots"',
        '"dc01","Microsoft Windows Server 2019 (64-bit)","efi","2","8","80","VLAN 40","192.0.2.10 fe80::1","00:50:56:aa:bb:cc","True","0"',
        '"file, old","Debian GNU/Linux 12 (64-bit)","bios","4","16","40 500","LAN","192.0.2.11","00:50:56:aa:bb:cd","False","2"',
      ].join('\r\n'),
    );
    expect(a).toMatchObject({ name: 'dc01', firmware: 'uefi', cores: 2, memoryGb: 8, disks: [80] });
    expect(a).toMatchObject({ dc: true, tpm: true, mac: '00:50:56:AA:BB:CC', snapshots: false });
    expect(b).toMatchObject({ name: 'file, old', firmware: 'bios', disks: [40, 500], dc: false });
    expect(b!.snapshots).toBe(true);
  });

  it('is read from RVTools, with semicolons, MiB and a BOM', () => {
    const [a] = read(
      '\uFEFFVM;Powerstate;CPUs;Memory;Total disk capacity MiB;Primary IP Address;Network #1;OS according to the configuration file;Firmware\nsql1;poweredOn;8;65536;1048576;192.0.2.20;Prod;Microsoft Windows Server 2012 (64-bit);bios\n',
    );
    expect(a).toMatchObject({ name: 'sql1', cores: 8, memoryGb: 64, disks: [1024] });
    expect(moveHints(a!)).toEqual(
      expect.arrayContaining(['oldWindows', 'sql', 'large', 'network']),
    );
  });

  it('is read from Hyper-V: generation 2 is UEFI, a fixed MAC address stays', () => {
    const [a] = read(
      'Name,OS,Generation,NumCpu,MemoryGB,Disks,Network,VLAN,IP,MAC,FixedMAC,TPM,Snapshots\napp1,Windows Server 2022 Standard,2,4,16,100,vSwitch,,192.0.2.30,00155D010203,True,,0',
      config('hyperv'),
    );
    expect(a).toMatchObject({ firmware: 'uefi', keepMac: true, mac: '00:15:5D:01:02:03' });
  });

  it('says when a file is no such list, and leaves lines without a name out', () => {
    expect(parseMoves('a;b\n1;2', vmware, plan).ok).toBe(false);
    expect(parseMoves('', vmware, plan).ok).toBe(false);
    expect(parseMoves('Name;OS', vmware, plan).ok).toBe(false);
    expect(parseMoves('Name;OS\n;x\nweb;Debian', vmware, plan)).toMatchObject({ skipped: 1 });
  });

  it('comes back from its own table', () => {
    const had = [
      move({ os: 'Debian 12', firmware: 'uefi', cores: 2, memoryGb: 4.5, disks: [40, 100], evening: 2 }), // prettier-ignore
      move({ id: 'm2', name: 'a "b"; c', dependsOn: 'web1' }),
    ];
    for (const locale of ['en', 'de'] as const) {
      const again = read(movesCsv(had, locale));
      expect(again[0]).toMatchObject({ name: 'web1', firmware: 'uefi', memoryGb: 4.5, disks: [40, 100], evening: 2 }); // prettier-ignore
      expect(again[1]).toMatchObject({ name: 'a "b"; c', dependsOn: 'web1' });
    }
  });

  it('read again keeps what was decided, and who is new gets an ID of its own', () => {
    const had = [move({ evening: 3, state: 'confirmed', who: 'Vera', vmid: 120, note: 'x' })];
    const next = mergeMoves(had, read('Name;RAM (GB)\nWEB1;32\nnew;8'));
    expect(next[0]).toMatchObject({ id: 'm1', memoryGb: 32, evening: 3, who: 'Vera', vmid: 120 });
    expect(next[1]).toMatchObject({ id: 'm2', name: 'new', state: 'planned' });
  });

  it('splits quoted cells over lines', () => {
    expect(csvCells('a;b\n"x\ny";"q""r"')).toEqual([
      ['a', 'b'],
      ['x\ny', 'q"r'],
    ]);
  });

  it('comes from commands that only read', () => {
    for (const c of Object.values(LIST_COMMAND))
      expect(c).not.toMatch(/\b(Remove|Set|Stop|Start|New|Move|Invoke)-(?!Object)/);
  });
});

describe('the evenings', () => {
  it('begin with one small VM, keep together what belongs together, end with the domain controllers', () => {
    const list = [
      move({ id: 'm1', name: 'dc1', dc: true, disks: [60], os: 'Windows Server 2022' }),
      move({ id: 'm2', name: 'app', disks: [200], os: 'Debian 12', dependsOn: 'db' }),
      move({ id: 'm3', name: 'db', disks: [300], os: 'Debian 12' }),
      move({ id: 'm4', name: 'tiny', disks: [20], os: 'Debian 12' }),
      move({ id: 'm5', name: 'dc2', dc: true, disks: [60], os: 'Windows Server 2022' }),
    ];
    const on = Object.fromEntries(suggestEvenings(list, vmware).map((m) => [m.name, m.evening]));
    expect(on.tiny).toBe(1);
    expect(on.app).toBe(on.db);
    expect(on.app).toBeGreaterThan(1);
    expect(on.dc1).toBeGreaterThan(on.app!);
    expect(on.dc2).not.toBe(on.dc1);
  });

  it('leave what is over where it was', () => {
    const list = [
      move({ id: 'm1', evening: 1, state: 'confirmed' }),
      move({ id: 'm2', name: 'b', disks: [10] }),
    ];
    expect(suggestEvenings(list, vmware).map((m) => m.evening)).toEqual([1, 2]);
  });

  it('need no VM at all, and one that depends on itself does no harm', () => {
    expect(suggestEvenings([], vmware)).toEqual([]);
    const two = [move({ dependsOn: 'web1, b' }), move({ id: 'm2', name: 'b', dependsOn: 'web1' })];
    expect(suggestEvenings(two, vmware).map((m) => m.evening)).toEqual([1, 1]);
  });

  it('reckon the export from Hyper-V as well', () => {
    const [from, to] = downtime(move({ disks: [2000] }), vmware)!;
    expect(from).toBeLessThan(to);
    expect(downtime(move({ disks: [2000] }), config('hyperv'))![0]).toBeGreaterThan(from);
    expect(downtime(move({}), vmware)).toBeNull();
  });
});

describe('the commands of one VM', () => {
  const net = { ...plan };
  it('carry storage, bridge and VLAN of the design', () => {
    const c = moveCommands(move({ vmid: 130, os: 'Debian 12' }), vmware, net);
    expect(c.create).toMatch(
      /qm import 130 'esxi1:<PATH>\.vmx' --storage \S+ --net0 virtio,bridge=\S+/,
    );
    expect(c.create).not.toContain('<BRIDGE>');
    expect(c.virtio).toBeNull();
  });

  it('build it with the same firmware from Hyper-V, every disk on its own', () => {
    const c = moveCommands(
      move({ vmid: 131, os: 'Windows Server 2019', firmware: 'uefi', cores: 4, memoryGb: 8, disks: [80, 200] }), // prettier-ignore
      config('hyperv'),
      net,
    );
    expect(c.create).toContain('--bios ovmf');
    expect(c.create).toContain('--ostype win10');
    expect(c.create).toContain('--memory 8192');
    expect(c.create).toContain('--target-disk sata1');
    // Without its old disk nothing is taken away.
    expect(c.virtio![1]).toContain('[ -n "$V" ] && qm set 131 --delete sata0');
    const old = moveCommands(move({ firmware: 'bios', disks: [40] }), config('hyperv'), net);
    expect(old.create).toContain('--target-disk ide0');
    expect(old.create).not.toContain('ovmf');
  });

  it('keep a MAC address only when something hangs on it', () => {
    const mac = '00:15:5D:01:02:03';
    expect(moveCommands(move({ mac, keepMac: true }), vmware, net).create).toContain(
      `virtio=${mac}`,
    );
    expect(moveCommands(move({ mac }), vmware, net).create).not.toContain(mac);
  });

  it('never let a name out of its quotes', () => {
    const evil = move({ name: "x'; rm -rf / #$(id)" });
    const v = moveCommands(evil, vmware, net);
    expect(v.create).toContain("grep -i 'x'\\''; rm -rf / #$(id)'");
    // A placeholder that was forgotten must not become a redirection.
    const empty = moveCommands(move({ disks: [1, 2] }), config('hyperv'), net);
    expect(empty.create.replace(/'[^'\n]*'/g, '')).not.toMatch(/[<>]/);
    const h = moveCommands(evil, config('hyperv'), net);
    expect(h.old).toContain("Stop-VM -Name 'x''; rm -rf / #$(id)'");
    expect(h.create).toContain('--name x-rm--rf-id ');
  });

  it('switch it off here before the way back', () => {
    const c = moveCommands(move({ vmid: 130 }), vmware, net);
    expect(c.back).toContain('qm set 130 --onboot 0');
    expect(c.back.split('\n').at(-1)).toBe('qm shutdown 130');
  });

  it('take numbers nobody has', () => {
    const got = withVmids([move({}), move({ id: 'm2', vmid: 102 })], [{ id: 100 } as never], [101]);
    expect(got.map((m) => m.vmid)).toEqual([103, 102]);
  });
});

describe('how far it is', () => {
  it('waits on the page Today from the first one to the last confirmation', () => {
    const kinds = (moves: Move[]) => openRounds({ config: vmware, moves }).map((r) => r.kind);
    expect(kinds([move({})])).toEqual([]);
    expect(kinds([move({ state: 'moved' })])).toEqual(['moves']);
    expect(kinds([move({ state: 'back' })])).toEqual(['moves']);
    expect(kinds([move({ state: 'confirmed' })])).toEqual([]);
    expect(moveProgress([move({ state: 'moved' }), move({ state: 'back' })])).toEqual({
      ...{ all: 2, over: 1, confirmed: 0, back: 1 },
    });
  });

  it('is never in a shared link', () => {
    const shared = sharedProject({ ...base, config: { ...vmware, migration: { ...vmware.migration, oldPerYear: 9 } }, moves: [move({})] }); // prettier-ignore
    expect(JSON.stringify(shared)).not.toMatch(/web1|oldPerYear/);
  });

  it('counts for the duration everywhere, and stops counting when the list is empty', () => {
    const store = createProjectStore(undefined);
    store.getState().updateMigration({ source: 'vmware', link: '10G' });
    store.getState().setMoves(() => [move({ disks: [4500, 500] })]);
    const { config: with5Tb } = store.getState();
    expect(with5Tb.migration).toMatchObject({ vms: 1, gb: 5000 });
    expect(likelyHours(with5Tb)).toEqual([2, 4]);
    store.getState().setMoves(() => []);
    expect(store.getState().config.migration.gb).toBeUndefined();
  });
});

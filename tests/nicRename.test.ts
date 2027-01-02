// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'; // prettier-ignore
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import {
  afterRename,
  beforeRename,
  cardRows,
  keptCards,
  nameProblem,
  peersOf,
  renamesOf,
  startNicRound,
  withCardNames,
} from '../src/engine/nicRename.ts';
import { nicRenameScript, nicScriptBlock } from '../src/engine/nicRenameScript.ts';
import { currentServer, nextPart } from '../src/engine/updateRound.ts';
import { namedNics } from '../src/model/nicNames.ts';
import { NicRoundSchema, ProjectConfigSchema, type ProjectData } from '../src/model/schema.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster } from './clusterFixture.ts';
import { SCRIPT_TEST } from './helpers.ts';

const AT = '2026-12-24T10:00:00Z';
const NOW = new Date('2026-12-24T10:05:00Z');

/** Per server its cards: name, the bridge or bond it is in, and whether it has a link. */
type Cards = [name: string, master: string, up?: boolean][];
const mac = (node: number, i: number) => `02:00:00:00:0${node}:0${i}`;

function project(servers: Cards[], version = '9.1.2'): ProjectData {
  const p = newProject();
  const imported = importCluster(fakeCluster() as never, p);
  if (!imported.ok) throw new Error(imported.error);
  const { project: out } = imported;
  servers.forEach((cards, k) => {
    const f = structuredClone(out.servers[String(k + 1)]!);
    f.collectedAt = AT;
    f.pveVersion = version;
    f.nics = cards.map(([name], i) => ({ ...f.nics[0]!, name, mac: mac(k + 1, i) }));
    const masters = [...new Set(cards.map(([, m]) => m).filter(Boolean))];
    const base = { mtu: 1500, addrs: [] };
    f.live.ifaces = [
      ...cards.map(([name, master, up = true]) => ({ ...base, name, master, up, kind: 'nic' as const })), // prettier-ignore
      ...masters.map((name) => ({ ...base, name, master: '', up: true, kind: name.startsWith('bond') ? ('bond' as const) : ('bridge' as const) })), // prettier-ignore
    ];
    out.servers[String(k + 1)] = f;
  });
  return out;
}
/** Three servers of different makes; the last one has the new names already. */
const MIXED: Cards[] = [
  [['enp43s0', 'vmbr0', false], ['enp34s0f0', 'vmbr1'], ['enp34s0f1', 'vmbr99', false], ['enp36s0', '', false]], // prettier-ignore
  [
    ['eno1', 'vmbr0'],
    ['enp1s0f0', 'vmbr99', false],
    ['enp1s0f1', 'vmbr1'],
  ],
  [
    ['nic0', 'vmbr0', false],
    ['nic1', 'vmbr1'],
  ],
];
const rowsOf = (servers: Cards[]) => {
  const p = project(servers);
  return cardRows(p.config, p.servers);
};
const short = (servers: Cards[]) =>
  Object.fromEntries(rowsOf(servers).map((r) => [r.name, r.cards.map((c) => c.name).join(' ')]));

describe('the names', () => {
  it('are the same for the same network, and follow those that are there', () => {
    expect(short(MIXED)).toEqual({
      nic0: 'enp43s0 eno1 nic0',
      nic1: 'enp34s0f0 enp1s0f1 nic1',
      nic2: 'enp34s0f1 enp1s0f0',
      nic3: 'enp36s0',
    });
    const renames = renamesOf(rowsOf(MIXED));
    expect(Object.keys(renames)).toEqual(['1', '2']);
    expect(renames['2']!.map((r) => `${r.from} ${r.to}`)).toEqual(['eno1 nic0', 'enp1s0f1 nic1', 'enp1s0f0 nic2']); // prettier-ignore
  });

  it('do not take one that another card of the server keeps', () => {
    // Here nic0 is in vmbr1 already, on the other server nothing has a new name.
    const rows = rowsOf([
      [['eno1', 'vmbr0'], ['nic0', 'vmbr1']],
      [['eno1', 'vmbr0'], ['eno2', 'vmbr1']],
      [['eno1', 'vmbr0'], ['eno2', 'vmbr1']],
    ]); // prettier-ignore
    expect(rows.map((r) => [r.use.name, r.name])).toEqual([['vmbr0', 'nic1'], ['vmbr1', 'nic0']]); // prettier-ignore
    expect(keptCards(rows)).toEqual([]);
  });

  it('say so when two servers have them the other way round', () => {
    const rows = rowsOf([
      [['nic0', 'vmbr0'], ['nic1', 'vmbr1']],
      [['nic0', 'vmbr1'], ['nic1', 'vmbr0']],
      [['eno1', 'vmbr0'], ['eno2', 'vmbr1']],
    ]); // prettier-ignore
    expect(renamesOf(rows)).toEqual({ '3': [expect.objectContaining({ from: 'eno1' }), expect.objectContaining({ from: 'eno2' })] }); // prettier-ignore
    expect(keptCards(rows).length).toBeGreaterThan(0);
  });

  it('name each card of a bond, and a card used without a bridge', () => {
    const rows = rowsOf([
      [['ens1f0', 'bond0'], ['ens1f1', 'bond0'], ['eno1', 'vmbr0']],
      [['ens1f0', 'bond0'], ['ens1f1', 'bond0'], ['eno1', 'vmbr0']],
      [['ens1f0', 'bond0'], ['ens1f1', 'bond0'], ['eno1', 'vmbr0']],
    ]); // prettier-ignore
    expect(rows.map((r) => `${r.use.kind} ${r.name}`)).toEqual(['bond nic0', 'bond nic1', 'bridge nic2']); // prettier-ignore
    const p = project([[['eno1', '']], [['eno1', '']], [['eno1', '']]]);
    p.servers['1']!.live.ifaces[0]!.addrs = ['192.0.2.17/26'];
    expect(cardRows(p.config, p.servers).map((r) => r.use.name)).toContain('192.0.2.0/26');
  });

  it('typed in by hand are checked', () => {
    const rows = rowsOf(MIXED);
    const problem = (name: string, i = 2) => {
      const next = rows.map((r, k) => (k === i ? { ...r, name } : r));
      return nameProblem(next, next[i]!);
    };
    expect(rows.map((r) => nameProblem(rows, r))).toEqual([null, null, null, null]);
    expect([problem('enwan0'), problem('wan0'), problem('nic1'), problem('eno1'), problem('nic-2'), problem('nicaaaaaaaaaaaaa')]).toEqual([null, 'form', 'twice', 'taken', 'form', 'form']); // prettier-ignore
  });
});

describe('the round', () => {
  const start = () => {
    const p = project(MIXED);
    const names = renamesOf(cardRows(p.config, p.servers));
    return { p, names, round: startNicRound(p.config, p.servers, names, NOW) };
  };

  it('goes through the servers that change, and is kept in the project', () => {
    const { p, round } = start();
    expect([...round.order].sort()).toEqual([1, 2]);
    expect(NicRoundSchema.safeParse(JSON.parse(JSON.stringify(round))).success).toBe(true);
    expect(round.uses!['1']).toEqual({ nic0: 'vmbr0', nic1: 'vmbr1', nic2: 'vmbr99' });
    expect(round.linked!['1']).toEqual(['nic1']);
    let r = round;
    for (let i = 0; i < 4; i++) r = nextPart(r, p.config, NOW);
    expect(currentServer(r)).toBe(round.order[1]);
    expect(r.names).toEqual(round.names);
  });

  it('sees from the next read whether the names, the bridges and the links are right', () => {
    const { p, round } = start();
    const say = (
      change: (f: ProjectData['servers'][string]) => void,
      at = '2026-12-24T11:00:00Z',
    ) => {
      const servers = structuredClone(p.servers);
      servers['1']!.collectedAt = at;
      change(servers['1']!);
      return afterRename(round, 1, p.config, servers, 'en').filter((l) => /card|bridge|link|read|there/.test(l.text)).map((l) => `${l.state}: ${l.text}`); // prettier-ignore
    };
    const rename = (f: ProjectData['servers'][string]) => {
      for (const { from, to } of round.names['1']!) {
        f.nics.find((n) => n.name === from)!.name = to;
        f.live.ifaces.find((n) => n.name === from)!.name = to;
      }
    };
    expect(say(rename)).toEqual(['pass: All 4 cards have their new names.', 'pass: Each card is in the same bridge or bond as before.']); // prettier-ignore
    expect(say(() => undefined).join()).toContain('fail: The cards still have their old names');
    expect(say(rename, AT)).toEqual(['unknown: The server was not read since its update.']);
    const loose = say((f) => {
      rename(f);
      const i = f.live.ifaces.find((x) => x.name === 'nic1')!;
      i.master = '';
      i.up = false;
    }).join();
    expect(loose).toContain('fail: No longer in its bridge or bond: nic1 (vmbr1)');
    expect(loose).toContain('has none now: nic1');
    // Without a link before, none is missed.
    expect(loose).not.toContain('nic0');
  });

  it('needs Proxmox VE 9, and nothing else at work', () => {
    const p = project(MIXED, '8.4.1');
    const texts = (updates: boolean) => beforeRename(p.config, p.servers, { updates }, 'en').filter((l) => l.state === 'fail').map((l) => l.text); // prettier-ignore
    expect(texts(true).join()).toMatch(/Proxmox VE 9.*round of updates/s);
    const nine = project(MIXED);
    expect(beforeRename(nine.config, nine.servers, { updates: false }, 'en').map((l) => l.state)).toEqual(['unknown']); // prettier-ignore
  });
});

describe('the design', () => {
  const names = (p: ProjectData, config = p.config) =>
    [1, 2, 3].map((n) => namedNics(config, n).map((x) => x.name).join(' ')); // prettier-ignore

  it('has the new names of one server and leaves the others alone', () => {
    const r = importCluster(fakeCluster() as never, newProject());
    if (!r.ok) throw new Error(r.error);
    const { config } = r.project;
    const was = names(r.project);
    const all = namedNics(config, 2).map((n, i) => ({ from: n.name, to: `nic${i}`, mac: '' }));
    const one = withCardNames(config, 2, all);
    expect(names(r.project, one)).toEqual([was[0], all.map((a) => a.to).join(' '), was[2]]);
    // The first one gives the names to those without their own.
    const two = withCardNames(one, 1, all);
    expect(names(r.project, two)[2]).toBe(was[2]);
    const three = withCardNames(two, 3, all);
    expect(new Set(names(r.project, three)).size).toBe(1);
    expect(three.network.nodeNicNames).toBeUndefined();
    for (const c of [one, two, three]) expect(ProjectConfigSchema.safeParse(c).success).toBe(true);
  });

  it('has them also on a server with ports of its own', () => {
    const r = importCluster(fakeCluster() as never, newProject());
    if (!r.ok) throw new Error(r.error);
    const { config } = r.project;
    config.network.nodePorts = { '3': { nicGroups: [{ speed: '10G', count: 2, names: ['ens1', 'ens2'] }] } }; // prettier-ignore
    const next = withCardNames(config, 3, [{ from: 'ens2', to: 'nic1', mac: '' }]);
    expect(namedNics(next, 3).map((n) => n.name)).toEqual(['ens1', 'nic1']);
    expect(next.network.nicGroups).toEqual(config.network.nicGroups);
  });
});

// ------------------------------------------------------------------ the script

const roots: string[] = [];
afterEach(() => {
  for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true });
});

const INTERFACES = `auto lo
iface lo inet loopback

iface eno1 inet manual
#LAN

iface enp1s0f1 inet manual

auto vmbr0
iface vmbr0 inet static
	address 192.0.2.12/24
	gateway 192.0.2.1
	bridge-ports eno1
	bridge-stp off
	bridge-fd 0

auto vmbr1
iface vmbr1 inet manual
	bridge-ports enp1s0f1
	bridge-stp off
	bridge-fd 0
`;
/** Does what the tool of Proxmox VE does to these files. */
const TOOL = `#!/bin/bash
echo "tool $*" >> "$STRATAPROX_ROOT/calls"
[ ! -t 1 ] || { echo asks; exit 9; }
[ "$TOOL_FAILS" != "$3" ] || { echo "Could not find link with name '$3'"; exit 2; }
r=$STRATAPROX_ROOT; f=$r/etc/network/interfaces
[ -e $f.new ] && src=$f.new || src=$f
sed "s/\\\\b$3\\\\b/$5/g; s/[[:<:]]$3[[:>:]]/$5/g" $src > $f.tmp 2>/dev/null || awk -v a="$3" -v b="$5" '{ n = split($0, w, " "); line = $0; for (i = 1; i <= n; i++) if (w[i] == a) sub(a, b, line); print line }' $src > $f.tmp
mv $f.tmp $f.new
[ "$TOOL_FORGETS" != "$3" ] || cp $f $f.new
mkdir -p $r/usr/local/lib/systemd/network
printf '[Match]\\nMACAddress=%s\\nType=ether\\n\\n[Link]\\nName=%s\\n' "$(cat $STRATAPROX_SYSNET/$3/address)" "$5" > $r/usr/local/lib/systemd/network/50-pmx-$5.link
: > $r/etc/pve/nodes/pve2/host.fw.new
`;

function server(change: (root: string) => void = () => undefined) {
  const root = mkdtempSync(join(tmpdir(), 'spx-nic-'));
  roots.push(root);
  for (const d of ['bin', 'root', 'etc/network/interfaces.d', 'etc/pve/nodes/pve2', 'etc/pve/firewall', 'etc/systemd/system', 'etc/sysctl.d', 'usr/local/lib/systemd/network']) mkdirSync(join(root, d), { recursive: true }); // prettier-ignore
  writeFileSync(join(root, 'etc/network/interfaces'), INTERFACES);
  const cards = [
    { from: 'eno1', to: 'nic0', mac: mac(2, 0) },
    { from: 'enp1s0f1', to: 'nic1', mac: mac(2, 1) },
  ];
  for (const c of cards) {
    mkdirSync(join(root, 'net', c.from, 'device'), { recursive: true });
    writeFileSync(join(root, 'net', c.from, 'address'), `${c.mac}\n`);
  }
  const bin = (name: string, text: string) => {
    writeFileSync(join(root, 'bin', name), text);
    chmodSync(join(root, 'bin', name), 0o755);
  };
  bin('pve-network-interface-pinning', TOOL);
  bin('hostname', '#!/bin/sh\necho pve2\n');
  bin('ethtool', '#!/bin/sh\nexit 1\n');
  bin('ping', '#!/bin/sh\necho "ping $*" >> "$STRATAPROX_ROOT/calls"\n[ ! -e "$STRATAPROX_ROOT/dark" ]\n'); // prettier-ignore
  for (const c of ['systemctl', 'ifreload', 'sleep'])
    bin(c, `#!/bin/sh\necho "${c} $*" >> "$STRATAPROX_ROOT/calls"\n`);
  writeFileSync(join(root, 'nic.sh'), nicRenameScript('pve2', cards, ['192.0.2.1', '192.0.2.11']));
  change(root);
  const file = (p: string) => readFileSync(join(root, p), 'utf8');
  return {
    root,
    file,
    has: (p: string) => existsSync(join(root, p)),
    links: () => readdirSync(join(root, 'usr/local/lib/systemd/network')).sort(),
    calls: () => (existsSync(join(root, 'calls')) ? file('calls') : ''),
    run: (arg = '', env: Record<string, string> = {}) =>
      spawnSync('bash', [join(root, 'nic.sh'), ...(arg ? [arg] : [])], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${join(root, 'bin')}:${process.env.PATH}`, STRATAPROX_ROOT: root, STRATAPROX_SYSNET: join(root, 'net'), STRATAPROX_WAIT: '14', TOOL_FAILS: '', TOOL_FORGETS: '', ...env }, // prettier-ignore
      }),
    /** What a restart does: the waiting file counts, and the cards have the names of the links. */
    restart: () => {
      const f = join(root, 'etc/network/interfaces');
      if (existsSync(`${f}.new`)) renameSync(`${f}.new`, f);
      for (const c of cards)
        if (existsSync(join(root, `usr/local/lib/systemd/network/50-pmx-${c.to}.link`)) && existsSync(join(root, 'net', c.from))) renameSync(join(root, 'net', c.from), join(root, 'net', c.to)); // prettier-ignore
    },
  };
}
const UNIT = 'etc/systemd/system/strataprox-nic-names.service';

describe('the script on a server', SCRIPT_TEST, () => {
  it('only looks, unless it is told to do something', () => {
    const s = server();
    const r = s.run();
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(r.stdout).toMatch(/eno1 +-> nic0/);
    expect(r.stdout).toContain('Nothing stands in the way');
    expect(s.calls()).not.toContain('tool');
    expect(s.links()).toEqual([]);
    expect(s.file('etc/network/interfaces')).toBe(INTERFACES);
  });

  it('prepares the names, shows what changes and sets up the way back', () => {
    const s = server();
    const r = s.run('--apply');
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(r.stdout).toMatch(/-\tbridge-ports eno1\n.*\+\tbridge-ports nic0/s);
    expect(r.stdout).toContain('restart now');
    expect(s.links()).toEqual(['50-pmx-nic0.link', '50-pmx-nic1.link']);
    // The one that counts is untouched until the restart.
    expect(s.file('etc/network/interfaces')).toBe(INTERFACES);
    expect(s.file(UNIT)).toContain('--watch');
    expect(s.calls()).toContain('systemctl -q enable strataprox-nic-names.service');
    // A second time it does not begin again, and it is not tidied up too early.
    expect(s.run('--apply').status).toBe(1);
    expect([s.run('--done').status, s.has('root/strataprox-nic-names')]).toEqual([1, true]);
  });

  it('is taken back before the restart', () => {
    const s = server();
    s.run('--apply');
    expect(s.run('--undo').stdout).toContain('Taken back');
    expect(s.file('etc/network/interfaces')).toBe(INTERFACES);
    expect([s.links(), s.has('etc/network/interfaces.new'), s.has('etc/pve/nodes/pve2/host.fw.new'), s.has(UNIT)]).toEqual([[], false, false, false]); // prettier-ignore
    expect(s.calls()).not.toContain('ifreload');
    expect(s.run('--undo').status).not.toBe(0);
  });

  it('finds the network after the restart, and tidies up', () => {
    const s = server();
    s.run('--apply');
    s.restart();
    expect(s.file('etc/network/interfaces')).toContain('bridge-ports nic1');
    const r = s.run('--watch');
    expect([r.status, r.stdout.trim()]).toEqual([0, 'The network is there.']);
    expect(s.has(UNIT)).toBe(false);
    expect(s.calls()).not.toContain('systemctl reboot');
    expect(s.run('--done').status).toBe(0);
    expect(s.has('root/strataprox-nic-names')).toBe(false);
    // The names stay.
    expect(s.links()).toHaveLength(2);
  });

  it('takes the old names back by itself when nobody answers', () => {
    const s = server();
    s.run('--apply');
    s.restart();
    writeFileSync(join(s.root, 'dark'), '');
    const r = s.run('--watch');
    expect(r.stdout).toContain('The old names come back');
    expect(s.file('etc/network/interfaces')).toBe(INTERFACES);
    expect([s.links(), s.has(UNIT)]).toEqual([[], false]);
    expect(s.calls().trim().split('\n').at(-1)).toBe('systemctl reboot');
    // The cards have the new names until then, so nothing is loaded.
    expect(s.calls()).not.toContain('ifreload');
  });

  it('puts the network right when it was applied before the restart', () => {
    const s = server();
    s.run('--apply');
    renameSync(join(s.root, 'etc/network/interfaces.new'), join(s.root, 'etc/network/interfaces'));
    expect(s.run('--undo').status).toBe(0);
    expect(s.file('etc/network/interfaces')).toBe(INTERFACES);
    expect(s.calls()).toContain('ifreload -a');
    expect(s.links()).toEqual([]);
  });

  it('does not write over what somebody changed since', () => {
    const s = server();
    s.run('--apply');
    s.restart();
    const later = `${s.file('etc/network/interfaces')}# mine\n`;
    writeFileSync(join(s.root, 'etc/network/interfaces'), later);
    const r = s.run('--undo');
    expect([r.status, r.stdout]).toEqual([1, expect.stringContaining('was changed since')]);
    expect(s.file('etc/network/interfaces')).toBe(later);
    expect(s.links()).toHaveLength(2);
  });

  it('takes everything back when the tool fails or leaves an old name', () => {
    for (const how of ['TOOL_FAILS', 'TOOL_FORGETS']) {
      const s = server();
      expect(s.run('--apply', { [how]: 'enp1s0f1' }).status, how).toBe(1);
      expect(s.file('etc/network/interfaces')).toBe(INTERFACES);
      expect([s.links(), s.has('etc/network/interfaces.new'), s.has(UNIT)]).toEqual([[], false, false]); // prettier-ignore
    }
  });

  it('refuses where the network would not come up', () => {
    const cases: [string, (root: string) => void][] = [
      ['wait already', (r) => cpSync(join(r, 'etc/network/interfaces'), join(r, 'etc/network/interfaces.new'))],
      ['is not there', (r) => rmSync(join(r, 'net/eno1'), { recursive: true })],
      ['is another card', (r) => writeFileSync(join(r, 'net/eno1/address'), '02:00:00:00:09:09\n')],
      ['Another card is called nic0', (r) => mkdirSync(join(r, 'net/nic0'))],
      ['pinned already', (r) => writeFileSync(join(r, 'usr/local/lib/systemd/network/50-pve-lan.link'), `[Match]\nMACAddress=${mac(2, 0).toUpperCase()}\n[Link]\nName=lan\n`)],
      ['does not change completely', (r) => writeFileSync(join(r, 'etc/network/interfaces.d/sdn'), 'iface fabric0\n\tbridge-ports eno1.100\n')],
      ['virtual function', (r) => mkdirSync(join(r, 'net/eno1/device/physfn'))],
      ['is for pve2', (r) => writeFileSync(join(r, 'bin/hostname'), '#!/bin/sh\necho pve9\n')],
      ['comes with Proxmox VE 9', (r) => writeFileSync(join(r, 'nic.sh'), readFileSync(join(r, 'nic.sh'), 'utf8').replace('command -v pve-network-interface-pinning', 'command -v no-such-tool'))],
    ]; // prettier-ignore
    for (const [said, change] of cases) {
      const s = server(change);
      const r = s.run('--apply');
      expect([r.status, r.stdout], said).toEqual([1, expect.stringContaining(said)]);
      expect(r.stdout).toContain('Nothing was changed');
      expect(s.calls(), said).not.toContain('tool');
    }
  });

  it('names what else uses the old names, and says when nothing would bring them back', () => {
    const s = server((r) => {
      writeFileSync(join(r, 'etc/pve/firewall/cluster.fw'), '[RULES]\nIN ACCEPT -i eno1\n');
      writeFileSync(join(r, 'etc/sysctl.d/x.conf'), 'net.ipv6.conf.eno12.disable_ipv6=1\n');
      writeFileSync(join(r, 'etc/network/interfaces'), `${INTERFACES}\tpost-up ethtool -K eno1 tso off\n`); // prettier-ignore
      writeFileSync(join(r, 'dark'), '');
    });
    const r = s.run('--apply');
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/cluster\.fw:2:IN ACCEPT -i eno1/);
    expect(r.stdout).toMatch(/post-up ethtool -K eno1/);
    expect(r.stdout).not.toContain('eno12');
    expect(r.stdout).toContain('Stay at the console');
    expect(s.has(UNIT)).toBe(false);
  });

  it('takes only names and addresses, and is the same in German', () => {
    const card = { from: 'eno1', to: 'nic0', mac: mac(1, 0) };
    for (const bad of [
      { ...card, from: 'a;b' },
      { ...card, to: '$(x)' },
      { ...card, mac: 'x' },
    ])
      expect(() => nicRenameScript('pve1', [bad], [])).toThrow();
    expect(() => nicRenameScript('pve1', [card], ['a b'])).toThrow();
    const de = nicRenameScript('pve1', [card], ['192.0.2.1'], 'de');
    expect(spawnSync('bash', ['-n'], { input: nicScriptBlock(de) }).status).toBe(0);
    expect(de).toContain('Nichts steht im Weg');
  });

  it('knows whom to look for', () => {
    const p = project(MIXED);
    const all = peersOf(1, p.servers);
    expect(all).toHaveLength(3);
    expect(all).not.toContain(p.servers['1']!.management!.cidr.split('/')[0]);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { allowCommand, forbidCommand } from '../src/engine/allowVms.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf, readCollectorFile } from '../src/engine/collector.ts';
import { INSIDE_TAG, WINDOWS_COMMANDS } from '../src/engine/insideScript.ts';
import { guestLinks, programsIn } from '../src/engine/insides.ts';
import { COLLECTOR_SCRIPT } from '../src/engine/collectorScript.ts';
import { roundScript } from '../src/engine/roundScript.ts';
import { hints, inOrder, seenIn, suggest } from '../src/engine/services.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectData, Service } from '../src/model/schema.ts';
import { InsideSchema, type Inside } from '../src/model/serverFacts.ts';
import { fakeCluster } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { SCRIPT_TEST } from './helpers.ts';
import { roundSandbox } from './roundSandbox.ts';

const NONE = { ports: [], programs: [], own: [], to: [], from: [] };

describe('the collector looks into guests', () => {
  it('that are containers or carry the tag, and tells only what services need', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--stdout'], { cluster: true });
    expect(text).not.toContain('S3cret');
    // Neither the world outside nor who opened the website.
    for (const ip of ['203.0.113.', '192.168.1.77', '192.168.1.99'])
      expect(JSON.stringify(JSON.parse(text).insides)).not.toContain(ip);
    const [item] = readCollectorFile(text);
    if (!item?.parse.ok) throw new Error('not read');
    expect([...item.parse.value.insides!].sort((a, b) => a.id - b.id)).toEqual([
      // Windows, whose words are in German; of its services only the known ones.
      { ...NONE, id: 100, ports: [135], programs: ['MSSQL ERP', 'NTDS'], own: ['10.20.30.13'], to: ['10.20.30.2:389'] }, // prettier-ignore
      // Linux: who uses its database is told.
      { ...NONE, id: 110, ports: [5432], own: ['10.20.30.11'], from: ['10.20.30.10:5432', '192.168.1.1:5432'] }, // prettier-ignore
      { ...NONE, id: 111, failed: 'agent' },
      { ...NONE, id: 112, failed: 'refused' },
      // A container: what only waits for itself (25) does not count, nor a call nobody answered (445).
      { ...NONE, id: 200, ports: [80, 443], programs: ['nginx'], own: ['10.20.30.10'], to: ['10.20.30.11:5432', '10.20.30.13:1433', '10.20.30.2:53'] }, // prettier-ignore
    ]);
  });

  it('takes only plain values from a file', () => {
    const raw = fakeCluster()[0]!;
    raw.insides = [
      { id: 7, ports: [80], programs: ['<b>nginx'], own: ['10.20.30.4'], to: [], from: [] },
      { id: 8, ports: [], programs: [], own: ['$(reboot)'], to: [], from: [] },
      { id: 9, failed: 'x' },
      'x',
    ];
    expect(factsOf(raw as never).insides).toEqual([
      { ...NONE, id: 7, ports: [80], programs: ['bnginx'], own: ['10.20.30.4'] },
    ]);
    expect(factsOf(fakeCluster()[0] as never).insides).toBeUndefined();
  });
});

/** Guests by their number: 10.20.30.<number>, what runs in them and `other:port` they use. */
type Told = { name: string; programs?: string[]; ports?: number[]; to?: string[]; pool?: string };
function project(told: Record<number, Told>): ProjectData {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = r.project;
  const one = p.servers['1']!.guests.list![0]!;
  const list = Object.entries(told).map(([id, g]) => ({ ...one, id: Number(id), name: g.name, pool: g.pool ?? '', type: 'vm' as const })); // prettier-ignore
  p.guests = [];
  for (const f of Object.values(p.servers)) f.guests.list = structuredClone(list);
  p.servers['1']!.insides = Object.entries(told).map(
    ([id, g]): Inside =>
    InsideSchema.parse({ id: Number(id), programs: g.programs, ports: g.ports, own: [`10.20.30.${id}`], to: (g.to ?? []).map((t) => `10.20.30.${t}`) }), // prettier-ignore
  );
  return p;
}
const guestsOf = (p: ProjectData) => p.servers['1']!.guests.list!;
const ideas = (p: ProjectData, services: Service[] = []) =>
  suggest(services, guestsOf(p), [], seenIn(p)).map((s) => [s.name || s.trade, s.guests, s.why]);
const svc = (id: string, guests: number[], over: Partial<Service> = {}): Service => ({
  ...{ id, name: id.toUpperCase(), guests, needs: [], contact: '', note: '' },
  ...over,
});

describe('who uses whom', () => {
  it('names the program there, by its process or else its port', () => {
    const p = project({
      101: { name: 'app01', to: ['102:1433', '103:5432', '104:8080', '105:51433'] },
      102: { name: 'a', programs: ['MSSQLSERVER'] },
      103: { name: 'b', ports: [5432] },
      104: { name: 'c' },
      105: { name: 'd', programs: ['MSSQL ERP'] },
    });
    expect(guestLinks(p).map((l) => [l.to, l.what, l.trade, l.port])).toEqual([
      [102, 'SQL Server', 'part', 1433],
      [103, 'PostgreSQL', 'part', 5432],
      [104, '', 'app', 8080],
      [105, 'SQL Server', 'part', 51433],
    ]);
    // Every Windows shares folders: that says nothing about what it is for.
    const windows = InsideSchema.parse({ id: 1, ports: [135, 445, 3389] });
    expect(programsIn(windows)).toEqual([]);
  });

  it('counts neither looking after machines, nor an address that two guests have', () => {
    const p = project({
      101: { name: 'admin', to: ['102:22', '102:3389', '102:10050', '103:5432'] },
      102: { name: 'x' },
      103: { name: 'y' },
      104: { name: 'z' },
    });
    p.servers['1']!.insides![3]!.own = ['10.20.30.103'];
    expect(guestLinks(p)).toEqual([]);
  });

  it('takes the word of a database for those nobody may look into, by the address in the project', () => {
    const p = project({ 102: { name: 'db', programs: ['postgres'] } });
    p.guests = [{ ...importedGuest(), id: 101, address: '10.20.30.101/24', nets: [] }];
    p.servers['1']!.insides![0]!.from = ['10.20.30.101:5432', '10.20.30.200:5432'];
    expect(guestLinks(p).map((l) => [l.from, l.to, l.what])).toEqual([[101, 102, 'PostgreSQL']]);
    // Never in a link.
    expect(JSON.stringify(sharedProject(p, { servers: true, guests: true }))).not.toContain('10.20.30.200'); // prettier-ignore
  });
});

const importedGuest = () => {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  return r.project.guests[0]!;
};

/** A small company: two domain controllers, an ERP, a shop, monitoring. */
const COMPANY: Record<number, Told> = {
  101: { name: 'dc01', programs: ['NTDS', 'DNS'], to: ['102:389'] },
  102: { name: 'dc02', programs: ['NTDS', 'DNS'], to: ['101:389'] },
  103: { name: 'sql01', programs: ['MSSQLSERVER'], to: ['101:389'] },
  104: { name: 'erp-app', programs: ['W3SVC'], to: ['103:1433', '101:88', '101:53'] },
  105: { name: 'shop-web', programs: ['nginx'], to: ['106:3306', '102:53'] },
  106: { name: 'maria', programs: ['mariadbd'] },
  107: { name: 'watch', to: ['101:443', '103:8080', '104:443', '105:443', '106:8080'] },
};

describe('services are suggested by who uses whom', () => {
  it('with what everybody uses on its own, and the database first', () => {
    expect(ideas(project(COMPANY))).toEqual([
      ['logins', [101, 102], 'shared'],
      ['ERP', [103, 104], 'talks'],
      ['SHOP', [106, 105], 'talks'],
    ]);
  });

  it('with the reason to be shown', () => {
    const [logins, erp] = suggest([], guestsOf(project(COMPANY)), [], seenIn(project(COMPANY)));
    expect(logins).toMatchObject({ trade: 'logins', users: 2 });
    expect(erp!.links.map((l) => [l.from, l.to, l.what])).toEqual([[104, 103, 'SQL Server']]);
  });

  it('with a database of two applications by itself', () => {
    const p = project({
      101: { name: 'crm-app', to: ['103:5432'] },
      102: { name: 'erp-app', to: ['103:5432'] },
      103: { name: 'pg01', programs: ['postgres'] },
    });
    expect(ideas(p)).toEqual([['pg01', [103], 'shared']]);
  });

  it('together with those of the same name, after the pools somebody made', () => {
    const p = project({
      101: { name: 'erp-app1', to: ['103:5432'] },
      102: { name: 'erp-app2' },
      103: { name: 'pg01', programs: ['postgres'] },
      104: { name: 'x1', pool: 'lab', to: ['105:80'] },
      105: { name: 'y1', pool: 'lab' },
    });
    expect(ideas(p)).toEqual([
      ['lab', [105, 104], 'pool'],
      ['ERP', [103, 101, 102], 'talks'],
    ]);
  });

  it('never as one lump of everything', () => {
    const chain = Object.fromEntries(
      Array.from({ length: 20 }, (_, i) => [
        i + 101,
        { name: `x${i}`, to: i < 19 ? [`${i + 102}:8080`] : [] },
      ]),
    );
    expect(ideas(project(chain))).toEqual([]);
  });
});

describe('a service there is', () => {
  const p = project(COMPANY);
  const all = (erp: Partial<Service> = {}) => [
    svc('sad', [101, 102], { name: 'Logins' }),
    svc('serp', [104, 103], { name: 'ERP', ...erp }),
  ];
  const said = (services: Service[]) =>
    hints(services, guestsOf(p), seenIn(p)).map((h) => [h.service.id, h.key]);

  it('is told what it needs and in which order it starts, until that is so or was declined', () => {
    expect(said(all())).toEqual([
      ['serp', 'needs:sad'],
      ['serp', 'order'],
    ]);
    const order = hints(all(), guestsOf(p), seenIn(p)).find((h) => h.does === 'order');
    expect(order).toMatchObject({ guests: [103, 104] });
    expect(said(all({ needs: ['sad'], guests: [103, 104] }))).toEqual([]);
    expect(said(all({ declined: ['needs:sad', 'order'] }))).toEqual([]);
  });

  it('never needs what needs it already', () => {
    const [ad, erp] = all({ guests: [103, 104] });
    expect(said([{ ...ad!, needs: ['serp'] }, erp!])).toEqual([]);
  });

  it('is told of a guest it seems to miss, at its place', () => {
    const [ad] = all();
    const hint = hints([ad!, svc('serp', [104], { needs: ['sad'] })], guestsOf(p), seenIn(p));
    expect(hint).toMatchObject([{ does: 'add', guest: 103, guests: [103, 104] }]);
  });

  it('keeps an order when two use each other', () => {
    const link = (from: number, to: number) => ({ from, to, what: '', port: 80, trade: 'app' as const }); // prettier-ignore
    expect(inOrder([1, 2, 3], [link(1, 2), link(2, 1), link(1, 3)])).toEqual([3, 1, 2]);
  });
});

describe('the permission to look into a VM', SCRIPT_TEST, () => {
  const boxes: ReturnType<typeof roundSandbox>[] = [];
  afterEach(() => boxes.splice(0).forEach((b) => b.remove()));
  const p = project({ 100: { name: 'a' }, 101: { name: 'b' }, 105: { name: 'c' } });
  const { host } = p.servers['1']!;
  for (const g of guestsOf(p)) g.node = host;
  const setUp = () => {
    const box = roundSandbox();
    boxes.push(box);
    [100, 101].forEach((id) => box.put(id, 'pve1'));
    box.put(105, 'pve2');
    const conf = (id: number) => box.at(`etc/pve/nodes/pve1/qemu-server/${id}.conf`);
    const has = (text: string) => writeFileSync(conf(100), `${text}\n[old]\ntags: ${INSIDE_TAG}\n`);
    has('tags: prod;web');
    const sh = (input: string) => spawnSync('bash', ['-s'], { input, encoding: 'utf8', env: { PATH: `${box.bin}:/usr/bin:/bin:/usr/sbin:/sbin`, ...box.env } }); // prettier-ignore
    const tags = (id: number) => /^tags: (.*)$/m.exec(readFileSync(conf(id), 'utf8').split('[old]')[0]!)?.[1]; // prettier-ignore
    return { box, sh, tags, has };
  };
  const script = (step: 'look' | 'look-off', guests: number[]) =>
    roundScript(p, { kind: 'services', step, server: 1, guests }, 'en');

  it('is a tag that is set once, beside those it has, and can be taken away', () => {
    const { box, sh, tags, has } = setUp();
    let r = sh(script('look', [100, 101])!.script);
    expect([r.status, r.stderr]).toEqual([0, '']);
    expect(box.log().filter((l) => l.startsWith('qm'))).toEqual([
      `qm set 100 --tags prod;web;${INSIDE_TAG}`,
      `qm set 101 --tags ${INSIDE_TAG}`,
    ]);
    box.clear();
    has(`tags: prod;${INSIDE_TAG};web`);
    r = sh(script('look', [100])!.script);
    expect([r.status, box.log().filter((l) => l.startsWith('qm'))]).toEqual([0, []]);
    expect(r.stdout).toContain('was allowed already');
    r = sh(script('look-off', [100, 101])!.script);
    expect([r.status, tags(101)]).toEqual([0, undefined]);
    expect(box.log()).toContain('qm set 100 --tags prod;web');
    // One that is on another server by now is left alone, and not passed over in silence.
    expect(sh(script('look', [105])!.script).status).toBe(1);
  });

  it('is only for VMs the project knows on that server', () => {
    expect(script('look', [999])).toBeNull();
    expect(script('look', [])).toBeNull();
    expect(roundScript(p, { kind: 'services', step: 'look', server: 1 }, 'en')).toBeNull();
    expect(script('look', [100, 999])!.script).not.toContain('999');
  });

  it('is given and ended by the commands shown as well', () => {
    const { sh, tags } = setUp();
    expect(sh(allowCommand([101], INSIDE_TAG)).status).toBe(0);
    expect(tags(101)).toContain(INSIDE_TAG);
    expect(sh(forbidCommand([101], INSIDE_TAG)).status).toBe(0);
    expect(tags(101)).toBeUndefined();
  });

  it('shows exactly what is run in Windows', () => {
    const run = [...COLLECTOR_SCRIPT.matchAll(/qm guest exec "\$1" --timeout 15 -- (.*)$/gm)];
    expect(run.map((m) => m[1]!.replaceAll("'", ''))).toEqual(WINDOWS_COMMANDS.map((c) => c.join(' '))); // prettier-ignore
  });
});

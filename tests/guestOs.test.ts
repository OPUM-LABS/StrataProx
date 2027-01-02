// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { afterEach, describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { factsOf, readCollectorFile } from '../src/engine/collector.ts';
import { chosenSystem, SYSTEMS, templateChoices } from '../src/engine/containerSystems.ts';
import { createServers, renderCreateScript } from '../src/engine/guestCreate.ts';
import { guestCommands } from '../src/engine/guestGuide.ts';
import { changeKind, guestGaps, newGuest } from '../src/engine/guestList.ts';
import { guestOs } from '../src/engine/guestOs.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { updatesUntil } from '../src/engine/systemSupport.ts';
import { sharedProject } from '../src/lib/shareLink.ts';
import { CONTAINER_SYSTEMS, type Guest, GuestSchema } from '../src/model/guests.ts';
import { newProject } from '../src/store/newProject.ts';
import { fakeCluster, type Raw } from './clusterFixture.ts';
import { runCollectorSandbox } from './collectorSandbox.ts';
import { named } from './findingItems.ts';
import { guestSandbox } from './guestSandbox.ts';
import { cleanConfig, nodes, SCRIPT_TEST } from './helpers.ts';

const TEMPLATE = 'local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst';
const config = cleanConfig(nodes(3));
const plan = planNetwork(config);
const container = (more: Partial<Guest> = {}) => ({ ...newGuest('container', []), ...more });
const commands = (g: Guest) => guestCommands(g, config, plan, {});

const project = (change?: (s: Raw, i: number) => void) => {
  const r = importCluster(fakeCluster(change), newProject());
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
/** Every server tells of the guests that run on it. */
const systems =
  (list: Record<string, object[]>) =>
  (s: Raw): void => {
    s.guestSystems = list[s.system.hostname] ?? [];
  };
const WEB = { id: 100, os: 'ubuntu', version: '20.04', name: 'Ubuntu 20.04.6 LTS' };
const DNS = { id: 200, os: 'debian', version: '12', name: 'Debian GNU/Linux 12 (bookworm)' };
const osOf = (p: ReturnType<typeof project>, id: number) => {
  const live = Object.values(p.servers)[0]!.guests.list!.find((g) => g.id === id)!;
  return guestOs(
    p.guests!.find((g) => g.id === id)!,
    live,
    p.servers,
  );
};

describe('what a new container is made of', () => {
  it('is Debian 13 until another system is chosen', () => {
    expect(container().system).toBe('debian-13');
    expect(commands(container()).code).toContain('/^debian-13-standard.*_amd64[.]/');
    // Projects from before have no choice in them.
    expect(commands(container({ system: undefined })).code).toBe(commands(container()).code);
    expect(commands(container({ system: 'ubuntu-26.04' })).code).toContain(
      '/^ubuntu-26[.]04-standard.*_amd64[.]/',
    );
  });

  it('takes a template of the servers as it is, without a download', () => {
    const { code } = commands(container({ system: TEMPLATE }));
    expect(code).toContain(`pct create 200 '${TEMPLATE}' --hostname`);
    expect(code).not.toContain('pveam');
    expect(chosenSystem({ system: TEMPLATE })).toMatchObject({
      label: 'Debian 12',
      info: SYSTEMS['debian-13'],
    });
    expect(chosenSystem({ system: 'local:vztmpl/my-own.tar.gz' })).toMatchObject({
      label: 'my-own',
      info: null,
    });
  });

  it('allows only names that are safe in a command', () => {
    const ok = (system: string) => GuestSchema.safeParse(container({ system })).success;
    for (const s of [...CONTAINER_SYSTEMS, TEMPLATE]) expect(ok(s), s).toBe(true);
    for (const s of [
      'debian-99',
      "local:vztmpl/a'b.tar.gz",
      'local:vztmpl/../x.tar.gz',
      'local:iso/a.iso',
      '/etc/passwd',
    ])
      // prettier-ignore
      expect(ok(s), s).toBe(false);
  });

  it('says how that system is updated, and where SSH is missing', () => {
    const after = (system: string) => commands(container({ system })).after.join(' ');
    expect(after('debian-12')).toContain('apt full-upgrade');
    expect(after('debian-12')).not.toContain('SSH server');
    expect(after('alpine')).toContain('apk -U upgrade');
    expect(after('alpine')).toContain('pct enter 200');
    expect(after('local:vztmpl/my-own.tar.gz')).toContain('package manager');
  });

  it('goes with another kind of guest, which gets its own', () => {
    const g = container({ system: 'alpine' });
    const vm = changeKind(g, 'cloud', [], config);
    expect([vm.system, vm.image]).toEqual([undefined, 'debian-13']);
    const back = changeKind({ ...vm, image: 'template:9000' }, 'container', [], config);
    expect([back.system, back.image]).toEqual(['debian-13', undefined]);
    expect(changeKind(g, 'container', [], config).system).toBe('alpine');
  });

  it('puts servers without the template last', () => {
    const p = project((s) => {
      if (s.system.hostname === 'pve2')
        s.storage.containerTemplates = [
          [{ volid: TEMPLATE }, { volid: 'local:vztmpl/a b.tar.gz' }],
        ];
      else s.storage.containerTemplates = [];
    });
    expect(templateChoices(p.servers)).toEqual([{ value: TEMPLATE, nodes: ['pve2'] }]);
    const order = createServers(container({ id: 300, system: TEMPLATE }), p.config, planNetwork(p.config), p.servers); // prettier-ignore
    expect([order[0]!.hostname, order[0]!.lacks]).toEqual(['pve2', null]);
    expect(order.slice(1).map((s) => s.lacks)).toEqual(['template', 'template']);
    expect(templateChoices(project().servers)).toBeNull();
  });
});

describe('the script that creates it', () => {
  const open: ReturnType<typeof guestSandbox>[] = [];
  const run = (g: Guest) => {
    const b = guestSandbox();
    open.push(b);
    return { b, r: b.run(renderCreateScript(g, config, plan, {}, 'pve1'), '--apply') };
  };
  afterEach(() => open.splice(0).forEach((b) => b.remove()));

  it('downloads the newest one for this kind of processor', SCRIPT_TEST, () => {
    for (const [system, file] of [
      ['debian-13', 'debian-13-standard_13.6-1_amd64.tar.zst'],
      ['alpine', 'alpine-3.24-default_20261105_amd64.tar.xz'],
    ]) {
      const { b, r } = run(container({ system }));
      expect(r.code, r.out).toBe(0);
      expect(b.log()).toContain(`pveam download local ${file}`);
      expect(b.log().join('\n')).toContain(`pct create 200 local:vztmpl/${file} `);
    }
  });

  it('checks that a chosen template is there before anything is run', SCRIPT_TEST, () => {
    const there = run(container({ system: TEMPLATE }));
    expect(there.r.code, there.r.out).toBe(0);
    expect(there.b.log().join('\n')).not.toContain('pveam');
    const gone = run(container({ system: 'local:vztmpl/gone.tar.gz' }));
    expect(gone.r.code).toBe(3);
    expect(gone.r.out).toContain('gone.tar.gz is not on this server');
    expect(gone.b.log()).toEqual([]);
  });
});

describe('the system of a guest on the servers', () => {
  it('is what the guest says itself', () => {
    const p = project(systems({ pve1: [WEB], pve3: [DNS] }));
    expect(osOf(p, 100)).toMatchObject({ name: 'Ubuntu 20.04.6 LTS', from: 'guest', until: '2025-05-31' }); // prettier-ignore
    expect(osOf(p, 200)).toMatchObject({ name: 'Debian 12', from: 'guest', until: '2028-06-30' });
  });

  it('is only the kind when the guest does not say, and nothing when that is missing', () => {
    const p = project(systems({}));
    expect(osOf(p, 100)).toMatchObject({ name: 'Linux', from: 'type', until: null });
    expect(osOf(p, 200)).toMatchObject({ name: '', from: 'type' });
  });

  it('is what was chosen here while the guest is off', () => {
    const p = project(systems({}));
    p.guests = p.guests!.map((g) =>
      g.id === 200 ? { ...g, adopted: false, system: 'alpine' } : g,
    );
    expect(osOf(p, 200)).toMatchObject({ name: 'Alpine Linux', from: 'project' });
  });

  it('names the template of a linked clone', () => {
    const p = project((s) => {
      s.guestConfigs = s.guestConfigs.replace(
        'scsi0: ceph_vms:vm-100-disk-0',
        'scsi0: ceph_vms:base-9000-disk-0/vm-100-disk-0',
      );
    });
    expect(osOf(p, 100).template).toEqual({ id: 9000, name: 'tmpl' });
    expect(osOf(p, 101).template).toBeNull();
  });

  it('takes only plain text from inside a guest', () => {
    const raw = fakeCluster()[0]!;
    raw.guestSystems = [{ ...WEB, name: '<img src=x>|`a`\n\u001b[31mUbuntu' }, { id: 0 }, 'x'];
    expect(factsOf(raw as never).guestSystems).toEqual([{ ...WEB, name: 'img srcxa31mUbuntu' }]);
    expect(factsOf(fakeCluster()[0] as never).guestSystems).toBeUndefined();
  });

  it('stays out of links without the guests', () => {
    const p = project(systems({ pve1: [WEB] }));
    const text = JSON.stringify(sharedProject(p as never, { servers: true }));
    expect(text).not.toContain('Ubuntu 20.04.6');
  });
});

describe('security updates', () => {
  it('knows the end by the version, also of small ones', () => {
    expect(updatesUntil('alpine', '3.20.3')).toBe('2026-04-01');
    expect(updatesUntil('rocky', '9.4')).toBe('2032-05-31');
    expect(updatesUntil('debian', '11')).toBe('2026-08-31');
    expect(updatesUntil('mswindows', '2012r2', 'Windows Server 2012 R2')).toBe('2023-10-10');
    expect(updatesUntil('mswindows', '10', 'Windows 10 Enterprise LTSC 2021')).toBeNull();
    expect(updatesUntil('arch', '')).toBeNull();
    expect(updatesUntil('debian', '')).toBeNull();
  });

  it('finds guests without them, and says so on their page', () => {
    const p = project(systems({ pve1: [WEB], pve3: [DNS] }));
    const found = (q: typeof p) =>
      evaluate(q.config, {}, undefined, 'en', q.servers).findings.find(
        (f) => f.ruleId === 'live.guest-eol',
      );
    expect(found(p)).toMatchObject({ severity: 'warning' });
    expect(named(found(p))).toBe('web (100: Ubuntu 20.04.6 LTS)');
    const gaps = (id: number) =>
      guestGaps(
        p.guests!.find((g) => g.id === id)!,
        p.config,
        p.servers,
      ).warnings.join(' ');
    expect(gaps(100)).toContain('has had no free security updates since May 2025');
    expect(gaps(200)).not.toContain('security updates');
    expect(found(project(systems({ pve3: [DNS] })))).toBeUndefined();
  });
});

describe('a guest agent that does not answer', () => {
  const silent = (more: Partial<Raw> = {}) =>
    project((s) => {
      s.silentAgents = 1;
      s.guestSystems = s.system.hostname === 'pve1' ? [{ id: 100, silent: 1 }] : [];
      Object.assign(s, more);
    });
  const found = (p: ReturnType<typeof project>) =>
    evaluate(p.config, {}, undefined, 'en', p.servers).findings.find(
      (f) => f.ruleId === 'live.agent-silent',
    );
  const notes = (p: ReturnType<typeof project>, id: number) =>
    guestGaps(
      p.guests!.find((g) => g.id === id)!,
      p.config,
      p.servers,
    ).notes.join(' ');

  it('is found and named on the page of the guest', () => {
    const p = silent();
    expect(named(found(p))).toBe('web (100)');
    expect(notes(p, 100)).toContain('does not answer');
    expect(notes(p, 101)).not.toContain('does not answer');
    // It has no system to show for it.
    expect(osOf(p, 100)).toMatchObject({ name: 'Linux', from: 'type' });
  });

  it('is not claimed for a VM that is off, has the agent off, or was read by an old collector', () => {
    expect(found(silent({ silentAgents: undefined }))).toBeUndefined();
    const off = project((s) => {
      s.silentAgents = 1;
      s.guestSystems = [{ id: 100, silent: 1 }];
      s.guests.find((g: Raw) => g.vmid === 100).status = 'stopped';
    });
    expect(found(off)).toBeUndefined();
    const without = project((s) => {
      s.silentAgents = 1;
      s.guestSystems = [{ id: 100, silent: 1 }];
      s.guestConfigs = s.guestConfigs.replace('agent: 1\n', '');
    });
    expect(found(without)).toBeUndefined();
  });
});

describe('the collector', () => {
  it('asks the running guests only, and brings nothing else along', SCRIPT_TEST, () => {
    const text = runCollectorSandbox(['--stdout'], { cluster: true });
    expect(text).not.toContain('S3cret');
    const [item] = readCollectorFile(text);
    if (!item?.parse.ok) throw new Error('not read');
    expect(item.parse.value.guestSystems).toEqual([
      { id: 200, os: 'debian', version: '12', name: 'Debian GNU/Linux 12 (bookworm)' },
      { id: 100, os: 'mswindows', version: '2022', name: 'Windows Server 2022 Standard' },
    ]);
    // Another error than “not running” says nothing about the agent.
    expect(item.parse.value.silentAgents).toEqual([102]);
    expect(item.parse.value.containerTemplates).toEqual([TEMPLATE]);
  });
});

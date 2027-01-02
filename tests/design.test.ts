// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

/// <reference types="node" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openItems } from '../src/engine/openItems.ts';
import { isUntouched, sectionInfos, summaryOf } from '../src/components/wizard/sectionInfos.ts';
import { plannedIn } from '../service/deploy.ts';
import { billOfMaterials } from '../src/engine/billOfMaterials.ts';
import { buildDeploymentPlan } from '../src/engine/deploymentPlan.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes } from '../src/engine/networkRenderer.ts';
import { renderSetupScript } from '../src/engine/setupScript.ts';
import { lookFirst, mismatches, setUpOtherwise } from '../src/lib/designDrift.ts';
import { scriptOfDesign } from '../src/engine/scriptOfDesign.ts';
import { deployProgress, type Deployment, type DeployRun } from '../src/lib/serviceTypes.ts';
import { serializeProject } from '../src/model/projectFile.ts';
import { evaluate, registry } from '../src/engine/rulesEngine.ts';
import { search, searchEntries } from '../src/engine/search.ts';
import { SEARCH_FIELDS } from '../src/engine/searchFields.ts';
import { chosenPath, installChoice } from '../src/lib/deployGuide.ts';
import { stepOfField } from '../src/lib/designSteps.ts';
import { WIZARD_STEPS } from '../src/lib/routes.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultConfig, createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema, type ProjectConfig } from '../src/model/schema.ts';
import { createProjectStore } from '../src/store/projectStore.ts';

const items = (c: ProjectConfig, read = 0) =>
  openItems(c, evaluate(c, {}).findings, read).map(
    (i) => `${i.step} ${i.kind === 'finding' ? i.severity : `${i.kind} ${i.id}`}`,
  );
/** Everything a new design is asked for. */
const answered = (): ProjectConfig => {
  const c = createDefaultConfig();
  c.meta.confirmed = ['subscription', 'disks', 'ports', 'rack', 'vms', 'asOne'];
  c.network.jacks = { servers: 'sfp' };
  c.storage.dataSsd = 'enterprise';
  c.storage.bootSsd = 'enterprise';
  Object.assign(c.cluster.compute, { coresPerSocket: 32, ramPerNodeGb: 256 });
  c.notifications.mailto = 'it@example.com';
  c.backup.pbsAddress = '192.0.2.60';
  Object.assign(c.network.addressing, { gateway: '192.0.2.1', dnsServer: '192.0.2.1' });
  c.network.addressing.vlans.management.subnet = '192.0.2.0/24';
  return c;
};

describe('what is open in the design', () => {
  it('names what a new project misses, in the step where it is answered', () => {
    const list = items(createDefaultConfig());
    expect(list).toContain('cluster missing hardware');
    expect(list).toContain('operations missing mailto');
    expect(list).toContain('network confirm addresses');
    expect(list.filter((x) => x.endsWith('warning')).length).toBeGreaterThan(0);
    // The most important first; what is to run decides how large the servers are.
    expect(list.slice(-3)).toEqual([
      'storage confirm disks',
      'network confirm ports',
      'rooms confirm rack',
    ]);
    expect(list.indexOf('cluster confirm vms')).toBe(list.indexOf('cluster missing hardware') - 1);
    const rest = items(answered());
    expect(rest.every((x) => x.endsWith('warning'))).toBe(true);
  });

  it('goes by what is given: no mail without mail, servers only when they are there', () => {
    const c = createDefaultConfig();
    c.notifications.channel = 'gotify';
    expect(items(c)).not.toContain('operations missing mailto');
    expect(items(c)).toContain('operations missing gotify');
    c.notifications.gotifyUrl = 'https://gotify.example.com';
    expect(items(c)).not.toContain('operations missing gotify');
    c.meta.mode = 'existing';
    // Nothing to read them with before Proxmox VE is there.
    expect(items(c, 1)).not.toContain('servers missing inventory');
    c.install.done = true;
    expect(items(c, 1)).toContain('servers missing inventory');
    expect(items(c, 3)).not.toContain('servers missing inventory');
    // A running cluster was read: its addresses are its own.
    c.meta.running = true;
    expect(items(c)).not.toContain('network confirm addresses');
    expect(items(c)).not.toContain('servers missing inventory');
  });

  it('leads to a field that is there, whatever is open', () => {
    const source = readdirSync('src/components/wizard')
      .filter((f) => f.endsWith('.tsx'))
      .map((f) => readFileSync(`src/components/wizard/${f}`, 'utf8'))
      .join('\n');
    const marked = new Set([...source.matchAll(/field[=:] ?["']([\w.]+)["']/g)].map((m) => m[1]!));
    const c = createDefaultConfig();
    c.meta.mode = 'existing';
    c.install.done = true;
    const fields = new Set<string>();
    for (const channel of ['smtp', 'gotify'] as const) {
      c.notifications.channel = channel;
      for (const i of openItems(c, [], 0)) if (i.kind !== 'finding') fields.add(i.field);
    }
    expect([...fields].sort()).toEqual(
      expect.arrayContaining(['inventory', 'notifications.gotifyUrl', 'notifications.mailto']),
    );
    // Those of the hardware are put together from their key.
    const there = (f: string) => marked.has(f) || marked.has(f.replace('cluster.compute.', ''));
    expect([...fields].filter((f) => !there(f))).toEqual([]);
  });

  it('takes the word for addresses that are right as they are', () => {
    const memory = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
    const store = createProjectStore(memory);
    store.getState().loadProject(createDefaultProject());
    store.getState().confirmDesign('addresses');
    store.getState().confirmDesign('addresses');
    const { config } = store.getState();
    expect(config.meta.confirmed).toEqual(['addresses']);
    expect(items(config)).not.toContain('network confirm addresses');
    const project = { ...createDefaultProject(), config };
    expect(ProjectDataSchema.parse(project).config.meta.confirmed).toEqual(['addresses']);
  });
});

describe('a section in one line', () => {
  it('says something for every sample in both languages, without gaps', () => {
    for (const locale of ['en', 'de'] as const)
      for (const s of SAMPLES) {
        const { config } = s.build(new Date(0));
        const infos = sectionInfos(config, planNetwork(config), MESSAGES[locale]);
        for (const [id, { text }] of Object.entries(infos)) {
          expect(text, `${s.id} ${id}`).not.toBe('');
          expect(text, `${s.id} ${id}`).not.toMatch(/undefined|NaN|null|\[object|· *$|^ *·/);
        }
      }
  });

  it('is a default until something in it is changed, also after it was saved', () => {
    const c = createDefaultConfig();
    const saved = ProjectDataSchema.parse(
      JSON.parse(JSON.stringify({ ...createDefaultProject(), config: c })),
    ).config;
    const infos = sectionInfos(saved, planNetwork(saved), MESSAGES.en);
    const changed = Object.entries(infos).filter(([, i]) => !i.isDefault);
    expect(changed.map(([id]) => id)).toEqual([]);
    saved.rooms.servers = ['a', 'b', 'a'];
    expect(isUntouched('rooms', saved)).toBe(false);
    expect(isUntouched('retention', saved)).toBe(true);
    saved.network.addressing.nodeNamePrefix = 'node';
    expect([isUntouched('names', saved), isUntouched('networks', saved)]).toEqual([false, true]);
    // What was read from a running cluster is no default, whatever it is.
    saved.meta.running = true;
    const read = sectionInfos(saved, planNetwork(saved), MESSAGES.en);
    expect(Object.values(read).some((i) => i.isDefault)).toBe(false);
  });

  it('leaves the main questions open', () => {
    const c = createDefaultConfig();
    const infos = sectionInfos(c, planNetwork(c), MESSAGES.en);
    const open = Object.keys(infos).filter((id) => !infos[id]!.folded);
    expect(open.sort()).toEqual(
      [
        ...[
          'purpose',
          'servers',
          'quorum',
          'compute',
          'load',
          'licensing',
          'ports',
          'switch-ports',
          'networks',
        ],
        ...['storage', 'disks', 'backup', 'alerts', 'admins', 'security'],
        ...['rooms', 'power'],
      ].sort(),
    );
    expect(infos.rooms!.text).toBe('everything in one room');
    expect(infos.networks!.text).toBe('5 networks · 10.10.10.0/24 · gateway 10.10.10.1 · SDN VLAN');
  });
});

describe('from the design into the deployment', () => {
  const files = readdirSync('src/components/wizard').filter((f) => /\.tsx?$/.test(f));
  const read = (f: string) => readFileSync(`src/components/wizard/${f}`, 'utf8');

  it('leads nothing, except where a deployment is open already', () => {
    // A link here would take someone to the installation with half a design.
    const leads = files.filter((f) =>
      /view: 'output'|view: 'deploy'|#\/(output|deploy)/.test(read(f)),
    );
    expect(leads).toEqual(['DeploymentDrift.tsx']);
  });

  it('shows only steps that the plan has, when something is looked up', () => {
    const steps = ['PeopleSection.tsx', 'ToldSection.tsx'].flatMap((f) =>
      [...read(f).matchAll(/step(?:: '|=")([\w.]+\.[\w.]+)['"]/g)].map((m) => m[1]!),
    );
    expect(steps.sort()).toEqual(['alerts.target', 'security.admins']);
    const c = createDefaultConfig();
    c.notifications.channel = 'webhook';
    const { cluster } = buildDeploymentPlan(c, planNetwork(c));
    for (const id of steps) expect(cluster.map((s) => s.key)).toContain(id);
  });
});

describe('the order of the steps', () => {
  /** The files of each step, with the sections they are made of. */
  const FILES: Record<string, string[]> = {
    servers: ['ServersStep', 'BasicsSection', 'ServersSection', 'NamesSection', 'DeviceNames', 'VotesSection'], // prettier-ignore
    cluster: [
      'ClusterStep',
      'HardwareSection',
      'LoadSection',
      'LicensingSection',
      'WindowsDetails',
    ],
    storage: [
      'StorageStep',
      'StoragesSection',
      'StorageCard',
      'StorageDisks',
      'DiskCells',
      'DisksSection',
      'SharedDevice',
      'SsdWearSection',
      'ZfsCacheSection',
    ],
    network: [
      'NetworkStep',
      'PortsSection',
      'NetworksSection',
      'StorageTraffic',
      'ServerPorts',
      'VmStack',
      'SdnZone',
      'NetworkTable',
      'OobNetworkRow',
      'RouterQuestion',
      'BridgeRows',
      'ServerNetRows',
      'SitsOn',
      'SwitchPortsSection',
      'AddressesSection',
      'DeviceAddresses',
      'NicNames',
      'RemoteMaintenance',
    ],
    backup: ['BackupStep', 'BackupTargets', 'BackupJobs', 'BackupNight'],
    rooms: ['RoomsStep', 'RoomsSection', 'UpsList', 'PowerSection'],
    operations: [
      'OperationsStep',
      'PeopleSection',
      'ToldSection',
      'ProtectionSection',
      'MonitoringSection',
    ],
  };

  it('comes to storage before the network that depends on it', () => {
    expect(WIZARD_STEPS).toEqual([
      ...['servers', 'cluster', 'storage', 'network', 'backup', 'rooms', 'operations'],
    ]);
  });

  it('knows every section by the name it has on its page', () => {
    const ids = new Set(
      readdirSync('src/components/wizard')
        .filter((f) => f.endsWith('.tsx'))
        .flatMap((f) => [
          ...readFileSync(`src/components/wizard/${f}`, 'utf8').matchAll(
            /<FormSection\s+(?:\/\/[^\n]*\s+)*id="([\w-]+)"|data-section="([\w-]+)"/g,
          ),
        ])
        .map((m) => m[1] ?? m[2]!),
    );
    const c = createDefaultConfig();
    const network = ['ports', 'networks', 'addresses', 'switch-ports'];
    for (const id of network) expect(ids, id).toContain(id);
    const infos = Object.keys(sectionInfos(c, planNetwork(c), MESSAGES.en));
    expect(infos).toEqual(expect.arrayContaining(network));
    expect(infos.filter((id) => !ids.has(id))).toEqual([]);
    // What the search names as a section is one, too.
    for (const e of searchEntries(c, [], buildDeploymentPlan(c, planNetwork(c)), 'en'))
      if (
        e.id.startsWith('section-') &&
        e.target.kind === 'page' &&
        e.target.hash.startsWith('#/design')
      )
        expect(ids, e.id).toContain(e.id.slice('section-'.length));
  });

  it('goes from the hardware up, on the page, in the summary and in the search', () => {
    const read = (name: string) => readFileSync(`src/components/wizard/${name}.tsx`, 'utf8');
    const ORDER = {
      ServersStep: ['purpose', 'servers', 'names', 'quorum'],
      ClusterStep: ['compute', 'load', 'licensing'],
      StorageStep: [...['storage', 'disks', 'zfs-cache', 'ssd-wear']],
      OperationsStep: ['admins', 'alerts', 'security', 'monitoring', 'manager', 'operate'],
      // The plan, the switches, the servers: as somebody stages it.
      NetworkStep: [
        ...['network-have', 'network-way', 'networks', 'addresses', 'switch-ports', 'ports'],
      ],
    };
    const c = createDefaultConfig();
    const infos = sectionInfos(c, planNetwork(c), MESSAGES.en);
    const shown = Object.fromEntries(
      Object.entries(infos).map(([id, x]) => [id, { ...x, isDefault: false }]),
    );
    const summary = summaryOf(c, shown, MESSAGES.en).map((x) => x.id);
    const plan = buildDeploymentPlan(c, planNetwork(c));
    const found = searchEntries(c, [], plan, 'en')
      .filter((e) => e.id.startsWith('section-'))
      .map((e) => e.id.slice('section-'.length));
    for (const [step, order] of Object.entries(ORDER)) {
      const sections = [
        ...read(step).matchAll(/<FormSection\s+id="([\w-]+)"|<([A-Z]\w+Section)( \/)?>/g),
      ].map(([, id, name]) => id ?? /<FormSection\s+id="([\w-]+)"/.exec(read(name!))?.[1]);
      expect(sections, step).toEqual(order);
      // Neither lists every section, but those it lists are in the order of the page.
      for (const list of [summary, found]) {
        const own = list.filter((id) => order.includes(id));
        expect(own.length, step).toBeGreaterThan(1);
        expect(own, step).toEqual(order.filter((id) => own.includes(id)));
      }
    }
  });

  it('finds the sections of the network by what they were called before', () => {
    const c = createDefaultConfig();
    const list = searchEntries(c, [], buildDeploymentPlan(c, planNetwork(c)), 'en');
    const found = (q: string) =>
      search(list, q)
        .slice(0, 8)
        .map((e) => e.id);
    expect(found('network stack')).toContain('section-networks');
    expect(found('ip plan')).toEqual(
      expect.arrayContaining(['section-networks', 'section-addresses']),
    );
    expect(found('names & addresses')).toContain('section-names');
    expect(found('out-of-band')).toContain('field-network.oob.placement');
  });

  it('sends the search, the findings and links to the step that shows the setting', () => {
    const shown = new Map<string, string>();
    for (const [step, files] of Object.entries(FILES))
      for (const f of files)
        for (const m of readFileSync(`src/components/wizard/${f}.tsx`, 'utf8').matchAll(
          /(?:data-)?field="([\w.]+)"/g,
        ))
          shown.set(m[1]!, step);
    expect(shown.size).toBeGreaterThan(80);
    const wrong = SEARCH_FIELDS.filter((f) => shown.has(f.field) && shown.get(f.field) !== f.step);
    expect(wrong.map((f) => `${f.field}: ${f.step}`)).toEqual([]);
    const lost = registry.filter(
      (r) => r.field && shown.has(r.field) && stepOfField(r.step, r.field) !== shown.get(r.field),
    );
    expect(lost.map((r) => `${r.id}: ${r.field}`)).toEqual([]);
  });

  it('asks about the installation once: said for the servers, it counts for the deployment', () => {
    const install = createDefaultConfig().install;
    expect(chosenPath(install, 'existing')).toBeNull();
    expect(chosenPath({ ...install, done: true }, 'existing')).toBe('have');
    // Planned as new: what was said for existing servers before is not meant.
    expect(chosenPath({ ...install, done: true }, 'new')).toBeNull();
    const anew = { ...install, done: true, ...installChoice('iso') };
    expect(anew.done).toBe(false);
    expect(chosenPath(anew, 'existing')).toBe('iso');
  });
});

describe('what a change means for an open deployment', () => {
  const start = (config: ProjectConfig, runs: DeployRun[] = []): Deployment => {
    const text = serializeProject({ ...createDefaultProject(), config });
    // Taken by the service itself, so both sides must agree.
    const p = plannedIn(text);
    const shown = (x: { index: number; hostname: string; address: string; named?: boolean }) => ({
      ...{ index: x.index, hostname: x.hostname, address: x.address, fingerprint: 'SHA256:x' },
      ...(x.named === undefined ? {} : { named: x.named }),
    });
    return {
      ...{ project: 'Test', cluster: p.cluster, createdAt: '', publicKey: '', open: true, runs },
      servers: p.servers.map(shown),
      backup: p.backup && shown(p.backup),
    };
  };
  const base = () => {
    const c = createDefaultConfig();
    c.backup.pbsAddress = '10.10.10.50';
    return c;
  };

  it('says nothing while it is for the same servers, whatever else changes', () => {
    for (const s of SAMPLES) {
      const { config } = s.build(new Date(0));
      expect(mismatches(config, start(config)), s.id).toEqual([]);
    }
    const c = base();
    const d = start(c);
    c.notifications.mailto = 'it@example.com';
    c.storage.bootDisk = 'single';
    c.network.switch.redundantSwitches = false;
    expect(mismatches(c, d)).toEqual([]);
  });

  it('names what its scripts would refuse', () => {
    const d = start(base());
    const kinds = (change: (c: ProjectConfig) => void) => {
      const c = base();
      change(c);
      return mismatches(c, d).map((m) => `${m.kind}: ${m.was} > ${m.now}`);
    };
    expect(kinds((c) => (c.cluster.clusterName = 'other'))).toEqual([
      'cluster: pve-cluster > other',
    ]);
    expect(kinds((c) => (c.cluster.nodeCount = 4))).toEqual(['count: 3 > 4']);
    expect(kinds((c) => (c.network.naming.own = { '2': 'web' }))).toEqual(['name: pve2 > web']);
    expect(kinds((c) => (c.network.addressing.firstHostId = 21))).toHaveLength(3);
    expect(kinds((c) => (c.backup.pbsAddress = '10.10.10.51'))[0]).toMatch(
      /^backup: .*50.* > .*51/,
    );
    expect(kinds((c) => (c.backup.pbsAddress = ''))[0]).toMatch(/^backup: .* > $/);
  });

  it('tells which servers were set up otherwise, in either language', async () => {
    const c = base();
    const hash = (locale: 'en' | 'de') =>
      createHash('sha256')
        .update(renderSetupScript(c, planNetwork(c), allNodes(c)[0]!, locale).code)
        .digest('hex');
    const run = (r: Partial<DeployRun>): DeployRun => ({
      ...{ n: 1, server: 1, step: 'setup', apply: true, at: '', end: 'x', result: 'ok' },
      ...{ refused: null, detail: '', ...r },
    });
    for (const locale of ['en', 'de'] as const) {
      const d = start(c, [run({ scriptHash: hash(locale) })]);
      expect(await setUpOtherwise(c, d)).toEqual([]);
      const changed = structuredClone(c);
      changed.notifications.mailto = 'it@example.com';
      expect(await setUpOtherwise(changed, d)).toEqual([]);
      changed.network.jumboFramesStorage = false;
      expect(await setUpOtherwise(changed, d)).toEqual([
        { step: 'setup', index: 1, hostname: 'pve1' },
      ]);
      // Its setup is not done yet: it runs that script anyway, so nobody has to be told.
      const at = structuredClone(d);
      at.servers[0]!.fingerprint = 'SHA256:x';
      const restarts = { ...at, runs: [{ ...at.runs[0]!, reboot: true }] };
      expect(deployProgress(restarts)[0]!.stage).toBe('setup');
      expect(await setUpOtherwise(changed, restarts)).toEqual([]);
      // Only shown by a dry run, never carried out: the server is not that far yet.
      const dry = start(c, [run({ scriptHash: hash(locale), apply: false })]);
      expect(await setUpOtherwise(changed, dry)).toEqual([]);
    }
    // The cluster script, whichever server was read and in whichever language it ran.
    const single = structuredClone(c);
    single.cluster = { ...single.cluster, deployment: 'standalone', nodeCount: 1 };
    const ran = start(single, [
      run({ n: 2, step: 'cluster', designHash: scriptOfDesign(single, 'cluster') }),
      run({ inCluster: false }),
    ]);
    ran.cluster = '';
    ran.servers = [{ ...ran.servers[0]!, fingerprint: 'SHA256:x' }];
    ran.backup = null;
    expect(deployProgress(ran)[0]!.stage).toBe('done');
    expect(await setUpOtherwise(single, ran)).toEqual([]);
    const other = structuredClone(single);
    other.notifications.mailto = 'it@example.com';
    expect(await setUpOtherwise(other, ran)).toEqual([
      { step: 'cluster', index: 1, hostname: ran.servers[0]!.hostname },
    ]);
    // From before the service told it.
    expect(await setUpOtherwise(c, start(c, [run({})]))).toEqual([]);
  });
});

describe('what is looked at again', () => {
  it('is one script on a server at a time, the cluster last', () => {
    const at = (step: 'setup' | 'cluster' | 'backup', index: number) => ({
      ...{ step, index, hostname: `pve${index}` },
    });
    const list = [at('setup', 1), at('setup', 2), at('backup', 0), at('cluster', 1)];
    expect(lookFirst(list)).toEqual(list.slice(0, 2));
    expect(lookFirst(list.slice(2))).toEqual([list[2]]);
    expect(lookFirst(list.slice(3))).toEqual([list[3]]);
    expect(lookFirst([])).toEqual([]);
  });
});

describe('the summary after the last step', () => {
  const lines = (c: ProjectConfig) =>
    summaryOf(c, sectionInfos(c, planNetwork(c), MESSAGES.en), MESSAGES.en);

  it('lists the main answers, and the rest only when it is not the default', () => {
    const c = createDefaultConfig();
    const ids = lines(c).map((l) => l.id);
    expect(ids).toEqual([
      ...[
        'purpose',
        'servers',
        'quorum',
        'compute',
        'load',
        'licensing',
        'storage',
        'disks',
        'networks',
      ],
      ...['switch-ports', 'ports', 'backup', 'rooms', 'power', 'admins', 'alerts', 'security'],
    ]);
    c.storage.bootDisk = 'single';
    c.storage.primary = 'local';
    expect(lines(c).find((l) => l.id === 'disks')?.text).toContain('single');
    // Nobody asks how far the servers of a running cluster are.
    expect(lines(c).find((l) => l.id === 'purpose')!.text).toContain('Not bought yet');
    c.meta.running = true;
    expect(lines(c).find((l) => l.id === 'purpose')!.text).not.toContain('Not bought');
  });

  it('has a title for every section, in both languages', () => {
    for (const s of SAMPLES) {
      const { config } = s.build(new Date(0));
      for (const l of ['en', 'de'] as const)
        for (const x of summaryOf(
          config,
          sectionInfos(config, planNetwork(config), MESSAGES[l]),
          MESSAGES[l],
        ))
          expect(x.title, x.id).not.toBe(x.id);
    }
  });
});

describe('one or two switches', () => {
  const checks = (count: 1 | 2, lacp: boolean) => {
    const c = createDefaultConfig();
    Object.assign(c.network.switch, { redundantSwitches: count === 2, lacp8023ad: lacp });
    const plan = planNetwork(c);
    const step = buildDeploymentPlan(c, plan).prepare.find((s) => s.id === 'prep.switches')!;
    const parts = billOfMaterials(c, plan);
    return {
      mlag: step.detail.includes('MLAG'),
      peer: parts.some((p) => p.reason.includes('between switches that act as one')),
      switches: parts.find((p) => p.id === 'switches')!.count,
      mode: plan.links.find((l) => l.kind === 'bond')?.bondMode,
    };
  };
  it('need MLAG only when a bond uses both links across two of them', () => {
    expect(checks(2, true)).toEqual({ mlag: true, peer: true, switches: 2, mode: '802.3ad' });
    expect(checks(2, false)).toEqual({
      ...{ mlag: false, peer: false, switches: 2, mode: 'active-backup' },
    });
    expect(checks(1, true)).toEqual({ mlag: false, peer: false, switches: 1, mode: '802.3ad' });
  });
});

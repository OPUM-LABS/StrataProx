/// <reference types="node" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openItems } from '../src/components/wizard/openItems.ts';
import { isUntouched, sectionInfos } from '../src/components/wizard/sectionInfos.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { evaluate, registry } from '../src/engine/rulesEngine.ts';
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
  Object.assign(c.cluster.compute, { coresPerSocket: 32, ramPerNodeGb: 256 });
  c.notifications.mailto = 'it@example.com';
  c.network.addressing.gateway = '192.0.2.1';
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
    // The most important first.
    expect(list.at(-1)).toBe('network confirm addresses');
    const rest = items(answered());
    expect(rest.every((x) => x.endsWith('warning'))).toBe(true);
  });

  it('goes by what is given: no mail without mail, servers only when they are there', () => {
    const c = createDefaultConfig();
    c.notifications.channel = 'gotify';
    expect(items(c)).not.toContain('operations missing mailto');
    c.meta.mode = 'existing';
    expect(items(c, 1)).toContain('servers missing inventory');
    expect(items(c, 3)).not.toContain('servers missing inventory');
    // A running cluster was read: its addresses are its own.
    c.meta.running = true;
    expect(items(c)).not.toContain('network confirm addresses');
    expect(items(c)).not.toContain('servers missing inventory');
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
    const changed = Object.entries(infos).filter(
      ([id, i]) => !i.isDefault && id !== 'install-done',
    );
    expect(changed.map(([id]) => id)).toEqual([]);
    saved.rooms.servers = ['a', 'b', 'a'];
    expect(isUntouched('rooms', saved)).toBe(false);
    expect(isUntouched('retention', saved)).toBe(true);
    saved.network.addressing.nodeNamePrefix = 'node';
    expect([isUntouched('names', saved), isUntouched('addressing', saved)]).toEqual([false, true]);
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
        ...['servers', 'install-done', 'ha', 'compute', 'ports', 'switches'],
        ...['storage', 'ceph-capacity', 'storage-capacity', 'backup', 'alerts', 'admins'],
      ].sort(),
    );
    expect(infos.rooms!.text).toBe('everything in one room');
    expect(infos.addressing!.text).toBe('10.10.10.0/24 · gateway 10.10.10.1');
  });
});

describe('the order of the steps', () => {
  /** The files of each step, with the sections they are made of. */
  const FILES: Record<string, string[]> = {
    cluster: [
      'ServerCountQuestion',
      'ModeQuestion',
      'ClusterStep',
      'MigrationSection',
      'LicensingSection',
      'WindowsSection',
    ],
    storage: [
      'StorageStep',
      'CephCapacitySection',
      'StorageCapacitySection',
      'ExtraStorageSection',
      'SsdSection',
    ],
    network: [
      'NetworkStep',
      'StorageNetworkSection',
      'PortLayoutSection',
      'NicNamesSection',
      'SdnSection',
      'NamesSection',
      'IpPlanSection',
    ],
    backup: ['BackupStep', 'BackupPlanSection', 'BackupJobs'],
    operations: ['OperationsStep', 'RoomsSection', 'PowerSection', 'MonitoringSection'],
  };

  it('comes to storage before the network that depends on it', () => {
    expect(WIZARD_STEPS).toEqual([
      ...['servers', 'cluster', 'storage', 'network', 'backup', 'operations'],
    ]);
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

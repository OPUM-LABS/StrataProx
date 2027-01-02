// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { commandBlocks } from '../src/lib/commandBlocks.ts';
import { exportFiles } from '../src/engine/exportBundle.ts';
import { firewallChanges } from '../src/engine/firewallChange.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { documentProject } from '../src/engine/report/documentProject.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { cleanConfig } from './helpers.ts';

function memory() {
  const data: Record<string, string> = {};
  return {
    getItem: (k: string) => data[k] ?? null,
    setItem: (k: string, v: string) => void (data[k] = v),
    removeItem: (k: string) => void delete data[k],
  };
}
const running = () => {
  const store = createProjectStore(memory(), () => new Date('2026-12-22T12:00:00Z'));
  store.getState().loadProject({
    ...pickProjectData(store.getState()),
    config: cleanConfig({ meta: { running: true }, report: { level: 'overview' } }),
  });
  return store;
};

describe('documents while a change is open', () => {
  it('show the cluster as it runs, with the settings of the document', () => {
    const store = running();
    store.getState().startChange('Add pve4');
    store.getState().updateCluster({ nodeCount: 4 });
    store.getState().updateReport({ customer: 'ACME' });
    const text = () =>
      reportMarkdown(
        buildReport(documentProject(pickProjectData(store.getState())), { locale: 'en' }).report,
      );
    expect(text()).toContain('3 servers work together');
    expect(text()).toContain('ACME');
    const sheet = exportFiles(pickProjectData(store.getState())).find((f) =>
      f.path.endsWith('/emergency.md'),
    )!;
    // It names the change that is under way, and nothing of what it brings.
    expect(sheet.data).toContain('A change is under way');
    expect(String(sheet.data).replaceAll('**Add pve4**', '')).not.toContain('pve4');
    store.getState().finishChange('before');
    expect(text()).toContain('4 servers work together');
  });

  it('takes an answer as one about the cluster, not as part of the change', () => {
    const store = running();
    store.getState().startChange('Add pve4');
    store.getState().answerQuestion('switches', 'no');
    const { config, change } = store.getState();
    expect(change!.before.meta.answers).toEqual({ switches: 'no' });
    expect(change!.before.network.switch).toEqual(config.network.switch);
    store.getState().cancelChange();
    expect(store.getState().config.meta.answers).toEqual({ switches: 'no' });
  });
});

describe('what changes in the firewall file', () => {
  it('lists the lines by section, without comments', () => {
    const was =
      '# old\n[OPTIONS]\nenable: 0\n\n[IPSET nodes] # all\n192.0.2.1 # a\n192.0.2.2 # b\n';
    const is =
      '# new\n[OPTIONS]\nenable: 0\n\n[IPSET nodes] # every\n192.0.2.1 # a\n192.0.2.3 # c\n';
    expect(firewallChanges(was, is)).toBe('[IPSET nodes]\n- 192.0.2.2 # b\n+ 192.0.2.3 # c');
    expect(firewallChanges(was, was.replace('# old', '# other'))).toBe('');
  });
});

describe('the place of a command', () => {
  const places = (text: string, locale: 'en' | 'de' = 'en') =>
    commandBlocks(text, locale).map((p) => (p.kind === 'code' ? (p.place ?? '') : `(${p.text})`));
  it('changes with “then on any server”', () => {
    expect(places('# on pve4:\nfirst\n# then on any server:\nsecond')).toEqual([
      'On pve4:',
      'Then on any server:',
    ]);
    expect(places('# auf pve4:\na\n# dann auf einem beliebigen Server:\nb', 'de')).toEqual([
      'Auf pve4:',
      'Dann auf einem beliebigen Server:',
    ]);
  });
  it('follows something to do first', () => {
    // A server's name keeps its small letter.
    expect(places('# pve1 ausschalten, dann auf pve2:\na', 'de')[0]).toBe('(pve1 ausschalten.)');
    expect(places('# on pve3:\na\n# shut pve3 down, then on pve1:\nb')).toEqual([
      'On pve3:',
      '(Shut pve3 down.)',
      'On pve1:',
    ]);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { readCollectorFile } from '../src/engine/collector.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { suggestedGroups, switchFaces, withGroups } from '../src/engine/switchFaces.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ProjectDataSchema } from '../src/model/schema.ts';
import { createDesignHistory, type DesignPage } from '../src/store/designHistory.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** A project, its history and a clock; `at` is the page that is open. */
function setup(running = false) {
  let time = Date.parse('2026-12-24T12:00:00Z');
  const now = () => new Date(time);
  const store = createProjectStore(undefined, now);
  const project = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(now());
  // Imported, with questions that are still open.
  if (running) Object.assign(project.config.meta, { running: true, unread: ['power.no-ups'] });
  store.getState().loadProject(project);
  const open = { at: 'network' as DesignPage | null };
  const history = createDesignHistory(store, () => open.at, now);
  /** The design without the time of its last change. */
  const design = () => {
    const p = pickProjectData(store.getState());
    const strip = (c: typeof p.config | undefined) => c && { ...c, meta: { ...c.meta, updatedAt: '' } }; // prettier-ignore
    return JSON.parse(JSON.stringify({ ...p, config: strip(p.config), asRuns: strip(p.asRuns) }));
  };
  return { store, history, open, design, wait: (ms = 5000) => void (time += ms), s: () => store.getState() }; // prettier-ignore
}

describe('the way back in the design', () => {
  it('goes back step by step and forth again, exactly', () => {
    const { s, history, design, wait } = setup();
    const states = [design()];
    const edits = [
      () => s().updateSwitch({ redundantSwitches: false }),
      () => s().updateStorage({ primary: 'zfs-replication' }),
      () => s().updateCluster({ nodeCount: 5 }),
      () => s().updateRacks({ use: 'new' }),
      () => s().setDeviceName('server-1', 'alpha'),
      () => {
        const [f] = switchFaces(s().config, planNetwork(s().config));
        s().setSwitchFaces(withGroups(undefined, f!, suggestedGroups(f!.cables)));
      },
    ];
    for (const edit of edits) {
      wait();
      edit();
      states.push(design());
    }
    expect(history.view().count).toBe(edits.length);
    for (let i = edits.length - 1; i >= 0; i--) {
      expect(history.undo()).toBe('network');
      expect(design()).toEqual(states[i]);
      expect(ProjectDataSchema.safeParse(pickProjectData(s())).success).toBe(true);
    }
    expect(history.undo()).toBeNull();
    for (let i = 1; i <= edits.length; i++) {
      history.redo();
      expect(design()).toEqual(states[i]);
    }
    expect(history.redo()).toBeNull();
  });

  it('discards everything at once, and one step brings it all back', () => {
    const { s, history, design, wait } = setup();
    const start = design();
    s().updateSwitch({ redundantSwitches: false });
    wait();
    s().updateCluster({ nodeCount: 5 });
    const end = design();
    history.discard();
    expect(design()).toEqual(start);
    expect(history.view()).toEqual({ count: 0, undo: 'network', redo: null });
    // The button for the way back is where people look for it first.
    history.undo();
    expect(design()).toEqual(end);
    history.redo();
    expect(design()).toEqual(start);
    // Nothing is left to discard; what comes next can be discarded on its own.
    wait();
    s().updateCluster({ nodeCount: 4 });
    expect(history.view().count).toBe(1);
    history.discard();
    expect(design()).toEqual(start);
    history.undo();
    history.undo();
    history.undo();
    expect(design()).toEqual(end);
  });

  it('takes typing and counting up for one edit, but not a pause', () => {
    const { s, history, wait } = setup();
    for (const name of ['a', 'al', 'alp']) {
      s().setDeviceName('server-1', name);
      wait(300);
    }
    expect(history.view().count).toBe(1);
    wait();
    s().setDeviceName('server-1', 'alpha');
    expect(history.view().count).toBe(2);
    wait(300);
    // Another place right after it is another edit.
    s().setDeviceName('server-2', 'beta');
    expect(history.view().count).toBe(3);
  });

  it('forgets an edit that was taken back by hand, and what was undone after a new one', () => {
    const { s, history, wait } = setup();
    s().updateSwitch({ redundantSwitches: false });
    wait(300);
    s().updateSwitch({ redundantSwitches: true });
    expect(history.view().count).toBe(0);
    wait();
    s().updateCluster({ nodeCount: 5 });
    wait();
    history.undo();
    expect(history.view().redo).toBe('network');
    s().updateSwitch({ redundantSwitches: false });
    expect(history.view()).toMatchObject({ count: 1, redo: null });
  });

  it('leaves alone what was changed on another page', () => {
    const { s, history, open, wait } = setup();
    s().updateSwitch({ redundantSwitches: false });
    wait();
    s().updateCluster({ nodeCount: 5 });
    wait();
    open.at = null;
    s().updateReport({ customer: 'Example' });
    // Neither an edit of the design, nor in its way.
    expect(history.view().count).toBe(2);
    history.undo();
    expect(s().config.report.customer).toBe('Example');
    expect(s().config.cluster.nodeCount).toBe(3);
    // The same part from elsewhere: older edits of it cannot be put back any more.
    s().updateSwitch({ lacp8023ad: false });
    expect(history.view()).toEqual({ count: 0, undo: null, redo: 'network' });
    expect(s().config.network.switch).toMatchObject({
      redundantSwitches: false,
      lacp8023ad: false,
    });
  });

  it('stays when the page of what to order ticks something, but for what it wrote itself', () => {
    const { s, history, open, wait } = setup();
    s().setPortCables(['0.0'], { kind: 'dac', lengthM: 2 });
    wait();
    s().updateCluster({ nodeCount: 5 });
    wait();
    s().setDeviceCable('peer', { lengthM: 5 });
    open.at = null;
    wait();
    s().setOrderThere('cable-cat6-3', true, false);
    expect(history.view().count).toBe(3);
    history.undo();
    // The tick is not taken back with it.
    expect(s().config.order).toEqual({ there: { 'cable-cat6-3': true } });
    wait();
    s().setDeviceCable('oob', { lengthM: 9 });
    expect(history.view().count).toBe(2);
  });

  it('is there again after the page was loaded once more, for the same project only', () => {
    const shelf = { text: null as string | null };
    const on = { read: () => shelf.text, write: (t: string | null) => void (shelf.text = t) };
    const { store, design, s } = setup();
    const at = () => 'network' as const;
    const first = createDesignHistory(store, at, undefined, on);
    const was = design();
    s().updateSwitch({ redundantSwitches: false });
    first.keep();
    first.stop();
    const again = createDesignHistory(store, at, undefined, on);
    expect(again.view().count).toBe(1);
    expect(shelf.text).toBeNull();
    again.undo();
    expect(design()).toEqual(was);
    // Another project in between: nothing of the first one comes back.
    again.redo();
    again.keep();
    again.stop();
    s().updateMeta({ name: 'Changed elsewhere' });
    expect(createDesignHistory(store, at, undefined, on).view().count).toBe(0);
  });

  it('ends with another project and a change of the cluster, not with a read of the servers', () => {
    const { s, history, wait } = setup(true);
    const [read] = readCollectorFile(JSON.stringify(fakeCluster()[0]!));
    const facts = read!.parse.ok ? read!.parse.value : (null as never);
    const edit = () => {
      wait();
      s().updateSwitch({ vlan8021q: !s().config.network.switch.vlan8021q });
      expect(history.view().count).toBe(1);
    };
    // Nobody loses the way back because the servers were read meanwhile.
    edit();
    s().storeServer(1, facts);
    expect(history.view().count).toBe(1);
    s().forgetServer(1);
    history.undo();
    expect(history.view().count).toBe(0);
    edit();
    s().startChange('New switches', { fromEdits: true });
    expect(history.view().count).toBe(0);
    s().cancelChange();
    edit();
    s().acceptEdits();
    expect(history.view().count).toBe(0);
    edit();
    s().loadProject(createDefaultProject());
    expect(history.view()).toEqual({ count: 0, undo: null, redo: null });
  });

  it('takes back the question about the first edit of a running cluster', () => {
    const { s, history, design, wait } = setup(true);
    const start = design();
    s().updateSwitch({ redundantSwitches: false });
    expect(s().asRuns).toBeDefined();
    history.undo();
    expect(s().asRuns).toBeUndefined();
    expect(design()).toEqual(start);
    // In an open change, the state before it stays.
    s().startChange('Bigger');
    const before = s().change!.before;
    wait();
    s().updateCluster({ nodeCount: 4 });
    history.undo();
    expect(s().change!.before).toEqual(before);
    expect(s().config.cluster.nodeCount).toBe(3);
  });
});

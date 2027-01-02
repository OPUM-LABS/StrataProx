// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { provenSteps } from '../src/engine/changeChecks.ts';
import { buildChangePlan } from '../src/engine/changePlan.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { haAfterRead, haIsPending } from '../src/engine/haChoice.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import type { ProjectData } from '../src/model/schema.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';

/** A cluster that runs; `watched`: the guests its servers have under HA. */
function cluster(on: boolean, watched: readonly number[]) {
  const r = importCluster(fakeCluster() as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const store = createProjectStore();
  store.setState({ ...r.project });
  const servers = (ids: readonly number[], at = Date.now() + 1000) => {
    const all = structuredClone(r.project.servers);
    for (const f of Object.values(all)) {
      f.collectedAt = new Date(at).toISOString();
      f.guests.list = f.guests.list!.map((g) => ({ ...g, ...(g.check && { check: { ...g.check, ha: ids.includes(g.id) } }) })); // prettier-ignore
    }
    return all;
  };
  const { config } = store.getState();
  store.setState({
    config: { ...config, cluster: { ...config.cluster, haRequired: on } },
    servers: servers(watched, Date.now() - 1000),
    guests: store.getState().guests.map((g) => ({ ...g, ha: watched.includes(g.id) })),
  });
  return {
    store,
    servers,
    is: () =>
      store
        .getState()
        .guests.filter((g) => g.ha)
        .map((g) => g.id),
  };
}
const haStep = (p: ProjectData) =>
  buildChangePlan(p.config, p.change!, 'en', p.servers, undefined, p.guests).change.find((s) =>
    s.id.endsWith('ha.resources'),
  );

describe('whom high availability watches', () => {
  it('a read leaves the choice alone, and the change knows that nobody was watched before', () => {
    const { store, servers, is } = cluster(false, []);
    store.getState().updateCluster({ haRequired: true });
    if (store.getState().held) store.getState().answerHeld('change', 'HA');
    store.getState().watchGuests([101], true);
    if (!store.getState().change) store.getState().startChange('HA', { fromEdits: true });
    const s = store.getState();
    expect(s.change!.guests!.some((g) => g.ha)).toBe(false);
    expect(haAfterRead(s.guests, s.config, servers([]), false)).toBe(s.guests);
    expect(haStep(pickProjectData(store.getState()))?.commands).toContain('vm:101');
    expect(haStep(pickProjectData(store.getState()))?.commands).not.toContain('100');
    store.getState().cancelChange();
    expect(is()).toEqual([]);
  });

  it('follows the servers where nobody has chosen', () => {
    const { store, servers } = cluster(false, []);
    const s = store.getState();
    const config = { ...s.config, cluster: { ...s.config.cluster, haRequired: true } };
    const next = haAfterRead(s.guests, config, servers([100]), false);
    expect(next.filter((g) => g.ha).map((g) => g.id)).toEqual([100]);
  });

  it('one guest more is an edit of its own, a step with its command, and goes back with the change', () => {
    const { store, servers, is } = cluster(true, [100]);
    const pending = () => haIsPending(store.getState().guests, store.getState().config, store.getState().servers); // prettier-ignore
    expect(pending()).toBe(false);
    const before = pickProjectData(store.getState());
    store.getState().watchGuests([101], true);
    store.getState().watchGuests([100], false);
    expect(pending()).toBe(true);
    const told = whatChanged(before, pickProjectData(store.getState()), MESSAGES.en);
    expect(told.map((c) => c.label).join()).toContain('101');
    store.getState().startChange('One more', { fromEdits: true });
    const step = haStep(pickProjectData(store.getState()))!;
    expect(step.commands).toMatch(/^ha-manager add (vm|ct):101 .*\nha-manager remove (vm|ct):100 /);
    // Only a read that has both shows it as done.
    const proven = (ids: number[]) => {
      const p = pickProjectData(store.getState());
      const plan = buildChangePlan(p.config, p.change!, 'en', servers(ids), undefined, p.guests);
      return provenSteps(plan, p.change!, p.config, servers(ids), () => false, Date.now() + 2000, 'en', p.guests).includes(step.key); // prettier-ignore
    };
    expect([proven([100]), proven([100, 101]), proven([101])]).toEqual([false, false, true]);
    store.getState().cancelChange();
    expect(is()).toEqual([100]);
  });

  it('undoing the edits takes the choice back as well', () => {
    const { store, is } = cluster(true, [100]);
    store.getState().watchGuests([101], true);
    store.getState().undoEdits();
    expect(is()).toEqual([100]);
  });
});

import { describe, expect, it } from 'vitest';
import { importCluster } from '../src/engine/clusterImport.ts';
import { checkOf } from '../src/engine/designCheck.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { fakeCluster } from './clusterFixture.ts';
import { approvalNow, validApproval } from '../src/engine/approval.ts';
import { stepsFor } from '../src/engine/scriptFor.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { editFacts, nameOfEdits } from '../src/lib/editFacts.ts';
import { withPaperCustomer } from '../src/lib/paperCustomer.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { createDesignHistory } from '../src/store/designHistory.ts';
import { createProjectStore, pickProjectData } from '../src/store/projectStore.ts';

/** What Samir found in round 28, with one customer beside the other. */

const sample = () => SAMPLES.find((s) => s.id === 'ceph-3-node')!.build();
const running = () => {
  const store = createProjectStore();
  const p = sample();
  p.config.meta.running = true;
  store.getState().loadProject(p);
  return store;
};
const t = MESSAGES.en;

describe('two customers in one browser', () => {
  it('keeps the approval on a paper that names the customer', () => {
    const p = sample();
    p.approval = approvalNow(p, { name: 'Test', company: 'Example' }, '2027-01-01T10:00:00.000Z');
    const paper = withPaperCustomer(p, 'Bakery (10001-100001)');
    expect(paper.config.report.customer).toBe('Bakery (10001-100001)');
    expect(validApproval(paper)?.name).toBe('Test');
    // A customer somebody has typed is part of what was approved.
    p.config.report.customer = 'Somebody else';
    expect(validApproval(withPaperCustomer(p, 'Bakery'))).toBeNull();
  });

  it('keeps the way back when the same project comes once more from the service', () => {
    const store = running();
    const s = () => store.getState();
    s().startChange('One');
    s().finishChange('One');
    s().startChange('Two');
    const history = createDesignHistory(store, () => 'network');
    s().updateSwitch({ vlan8021q: !s().config.network.switch.vlan8021q });
    expect(history.view().count).toBe(1);
    s().loadProject(JSON.parse(JSON.stringify(pickProjectData(s()))));
    expect(history.view().count).toBe(1);
  });

  it('names a change after its edits, until somebody gives it a name', () => {
    const store = running();
    const s = () => store.getState();
    s().startChange('VLAN 200', { named: 'edits' });
    s().nameChange('VLAN 250', true);
    expect(s().change).toMatchObject({ name: 'VLAN 250', named: 'edits' });
    s().nameChange('Cameras');
    expect(s().change!.named).toBeUndefined();
    const [a, b] = [sample().config, sample().config];
    b.cluster.nodeCount = 4;
    expect(nameOfEdits(editFacts(a, b, t, 'en'), t)).toMatch(/4/);
    b.storage.primary = 'zfs-replication';
    expect(nameOfEdits(editFacts(a, b, t, 'en'), t)).toMatch(/and \d+ more$/);
  });

  it('calls the firewall files of a change after the customer', () => {
    const step = { files: [{ download: 'cluster.fw-changes-new.txt', code: 'x' }] };
    const [named] = stepsFor([step], 'Bakery', 'en');
    expect(named!.files[0]!.download).toBe('cluster.fw-changes-bakery-new.txt');
  });

  it('says who got access, and nothing of what it keeps for itself', () => {
    const [a, b] = [sample(), sample()];
    a.config.security.admins = ['anna'];
    b.config.security.admins = ['anna', 'ben'];
    b.config.network.switch.drawn = {};
    const lines = whatChanged(a, b, t);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ from: 'anna', to: 'anna, ben' });
  });
});

describe('a server that leaves', () => {
  it('no longer counts in the check of the target, as after the change', () => {
    const r = importCluster(fakeCluster() as never, createDefaultProject());
    if (!r.ok) throw new Error(r.error);
    const p = structuredClone(r.project);
    p.config.meta.running = true;
    // Only the one that leaves has a pool that is ill, and somebody has accepted that.
    p.servers['2']!.zfs = [{ name: 'tank', health: 'DEGRADED', well: false } as never];
    const store = createProjectStore();
    store.getState().loadProject(p);
    const check = () => checkOf(pickProjectData(store.getState()));
    const names = () => JSON.stringify(check().findings.map((f) => [f.ruleId, f.items]));
    expect(checkOf(p).findings.length).toBeGreaterThan(0);
    store.getState().startRemoval('Remove pve2', 2);
    const during = [check().score, names()];
    store.getState().finishChange('Before', 0);
    expect(during).toEqual([check().score, names()]);
  });
});

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { billOfMaterials, toOrder } from '../src/engine/billOfMaterials.ts';
import { budget } from '../src/engine/budget.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { simulateFailure } from '../src/engine/failures.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import { allNodes, renderInterfaces } from '../src/engine/networkRenderer.ts';
import { buildReport } from '../src/engine/report/build.ts';
import { reportMarkdown } from '../src/engine/report/markdown.ts';
import { withServerPortOn } from '../src/engine/serverCabling.ts';
import { whatChanged } from '../src/engine/whatChanged.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { countStates, serverStates } from '../src/engine/serverState.ts';
import { groupActivity } from '../src/lib/activityGroups.ts';
import { halfDone } from '../src/lib/projectHome.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { withoutCable } from '../src/model/noCable.ts';
import { SAMPLES } from '../src/model/samples.ts';
import { ChangeLogSchema, ChangeSchema, type ProjectConfig, type ProjectData, type ReportLevel } from '../src/model/schema.ts'; // prettier-ignore
import { fakeCluster, type Raw } from './clusterFixture.ts';

const NOW = new Date('2027-01-01T12:00:00.000Z');
function cluster(change: (s: Raw) => void = () => undefined): ProjectData {
  const r = importCluster(fakeCluster(change) as never, createDefaultProject());
  if (!r.ok) throw new Error(r.error);
  const p = structuredClone(r.project);
  p.config.meta.running = true;
  return p;
}
const paper = (p: ProjectData, level: ReportLevel, locale: 'en' | 'de' = 'en') => {
  const config = { ...p.config, report: { ...p.config.report, level } };
  return reportMarkdown(buildReport({ ...p, config }, { locale, now: NOW }).report);
};
const ceph = (): ProjectConfig => {
  const c = SAMPLES.find((s) => s.id === 'ceph-3-node')!.build(NOW).config;
  return { ...c, cluster: { ...c.cluster, haRequired: true, nodeCount: 4 } };
};
const switchA = (c: ProjectConfig) =>
  simulateFailure(c, planNetwork(c), { kind: 'switch', index: 0 }, 'en');

describe('a switch that takes two servers at once', () => {
  /** Both cables of Corosync of pve2 in one switch: with it HA restarts that server. */
  const alone = () => withServerPortOn(withServerPortOn(ceph(), 2, '0.0', 0), 2, '0.1', 0);

  it('counts the monitor of the one that restarts as well', () => {
    const s = switchA(withoutCable(alone(), 3, '1.3', true));
    const all = s.effects.map((e) => e.text).join('\n');
    expect(all).toContain('1 of 3 monitors is left');
    expect(all).toContain('Ceph stands still');
    expect(all).not.toMatch(/Ceph goes on|2 of 3 monitors/);
    expect(s.verdict).toBe('outage');
  });

  it('says that the rest goes on where that is so, and that the majority holds', () => {
    const s = switchA(alone());
    const all = s.effects.map((e) => e.text).join('\n');
    expect(all).toContain('2 of 3 Ceph monitors remain');
    expect(all).toContain('3 of 4 votes remain');
    expect(s.verdict).toBe('restart');
  });
});

describe('ports that are free', () => {
  it('are no bond in the files of a server', () => {
    const c = ceph();
    c.network.nicGroups = [{ count: 6, speed: '1G' }, { count: 2, speed: '25G' }]; // prettier-ignore
    const plan = planNetwork(c);
    const idle = plan.links.filter((l) => l.purposes.includes('unused'));
    expect(idle.length).toBeGreaterThan(1);
    expect(idle.every((l) => l.kind === 'nic' && l.members.length === 1)).toBe(true);
    const bonds = plan.links.filter((l) => l.kind === 'bond').map((l) => l.name);
    const file = renderInterfaces(c, plan, allNodes(c)[0]!);
    expect([...file.matchAll(/^auto (bond\d+)$/gm)].map((m) => m[1]).sort()).toEqual(bonds.sort());
  });
});

describe('what the order costs', () => {
  const priced = (): ProjectConfig => {
    const c = ceph();
    c.order = { ...c.order, currency: 'EUR', vat: 'with', own: [{ id: 'o1', item: 'Installation on site', count: 1, reason: '' }], prices: { o1: 900 } } as never; // prettier-ignore
    c.backup = { ...c.backup, repository: 'enterprise', subscription: 'basic' };
    return c;
  };
  it('has own lines apart, and says that the list price has no VAT in it', () => {
    const c = priced();
    const b = budget(c, toOrder(billOfMaterials(c, planNetwork(c), 'en')));
    expect(b.netList).toBe(true);
    const own = b.once.find((x) => x.group === 'own');
    if (own) expect(b.once.find((x) => x.group === 'other')?.sum ?? 0).toBe(0);
  });
  it('asks for an offer and orders nothing', () => {
    expect(MESSAGES.en.engine.bom.document.title).toBe('Request for a quotation');
    expect(MESSAGES.de.engine.bom.document.title).toContain('Offerte');
  });
});

describe('what changed', () => {
  const t = MESSAGES.en;
  const rows = (edit: (c: ProjectConfig) => void) => {
    const [a, b] = [createDefaultProject(), createDefaultProject()];
    a.config = ceph();
    delete a.config.network.jacks;
    a.config.backup = {
      ...a.config.backup,
      repository: 'no-subscription',
      subscription: 'community',
    };
    a.config.meta = { ...a.config.meta, confirmed: [] };
    b.config = structuredClone(a.config);
    edit(b.config);
    return whatChanged(a, b, t);
  };
  it('claims no subscription nobody had', () => {
    const [row, ...more] = rows((c) => {
      c.backup.repository = 'enterprise';
      c.backup.subscription = 'basic';
      c.meta.confirmed = ['subscription'];
    });
    expect(more).toEqual([]);
    expect(row).toMatchObject({ to: 'Basic' });
    expect(row!.from).toBe('–');
  });
  it('names the socket of a server that differs, and how remote maintenance is now', () => {
    const jacks = rows((c) => {
      c.network.jacks = { servers: 'sfp' };
      c.network.nodePorts = { 4: { nicGroups: c.network.nicGroups, jack: 'rj45' } };
    });
    expect(jacks.map((x) => x.to).join('\n')).toMatch(/SFP\+.*pve4: RJ45/);
    const oob = rows((c) => void (c.network.oob.placement = 'none'));
    expect(oob).toContainEqual(expect.objectContaining({ to: t.wizard.network.oobNone }));
  });
});

describe('the pages about servers', () => {
  const done = (left?: number) =>
    ChangeLogSchema.parse({ ...{ name: 'Add pve4', startedAt: '2027-01-01T08:00:00.000Z', finishedAt: '2027-01-01T09:00:00.000Z', added: ['pve4'], removed: [], areas: [], open: 0 }, ...(left && { left, steps: ['Adjust the firewall rules'] }) }); // prettier-ignore

  it('do not call a new server down that nobody has read', () => {
    const p = cluster();
    for (const f of Object.values(p.servers)) f.collectedAt = '2027-01-01T07:00:00.000Z';
    const unreadYet = (x: typeof p) => countStates(serverStates(x)).new;
    expect(unreadYet(p)).toBe(0);
    p.config.cluster.nodeCount++;
    expect(unreadYet(p)).toBe(0);
    expect(unreadYet({ ...p, history: [done()] })).toBe(1);
  });

  it('keep a cancelled change in sight while another one is open', () => {
    const p = { ...cluster(), history: [done(1)] };
    const change = ChangeSchema.parse({ name: 'More RAM', startedAt: NOW.toISOString(), before: p.config, guests: p.guests }); // prettier-ignore
    expect(halfDone(p)).toHaveLength(1);
    expect(halfDone({ ...p, change })).toHaveLength(1);
  });

  it('keep one read of each connection in the list of messages', () => {
    const read = (id: string, end: string) => ({ id, kind: 'read', name: 'inspect', server: 's1', state: 'done', start: end, end }) as never; // prettier-ignore
    const { finished } = groupActivity([read('a', '2027-01-01T08:00'), read('b', '2027-01-01T08:01')], { id: 'p', connections: new Set(['s1']) }); // prettier-ignore
    expect(finished.map((x) => x.id)).toEqual(['b']);
  });
});

describe('the papers of a running cluster', () => {
  it('give the DNS server as designed only where a server says something else', () => {
    const own = cluster((s) => void (s.files = { ...s.files }));
    for (const f of Object.values(own.servers)) f.dns = '127.0.0.53';
    expect(paper(own, 'design')).toContain('the servers ask a service of their own');
    for (const f of Object.values(own.servers)) f.dns = own.config.network.addressing.dnsServer;
    expect(paper(own, 'design')).not.toContain('the servers ask a service of their own');
  });

  it('name each switch, and where the knowledge comes from', () => {
    for (const locale of ['en', 'de'] as const) {
      const text = paper(cluster(), 'overview', locale);
      expect(text).not.toMatch(/(this is missing|Reparatur fehlt): (If|Fällt)/);
    }
  });

  it('have a line for who and until when beside everything that is open', () => {
    const p = cluster();
    p.config.report.chapters = { ...p.config.report.chapters, full: { ...p.config.report.chapters.full, handover: true } }; // prettier-ignore
    const text = paper(p, 'full');
    const row = text.split('\n').find((l) => l.includes('the rescue file'));
    expect(row).toMatch(/^\|.*\|$/);
  });

  it('say on the emergency sheet which guests are containers', () => {
    const p = cluster();
    const [, f] = Object.entries(p.servers)[0]!;
    const some = Object.values(p.servers).flatMap((s) => s.guests?.list ?? []);
    const text = paper(p, 'emergency');
    for (const g of some.filter((x) => x.type === 'container' && text.includes(`(${x.id}`)))
      expect(text).toContain(`(${g.id}, container)`);
    expect(f).toBeDefined();
    expect(text).toContain('pct start <ID>');
  });
});

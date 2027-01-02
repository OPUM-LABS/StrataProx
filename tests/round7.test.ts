// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { describe, expect, it } from 'vitest';
import { failureOptions, simulateFailure } from '../src/engine/failures.ts';
import { MESSAGES } from '../src/i18n/messages.ts';
import { answersItself, canFollow, sameQuestion, sameStep } from '../src/lib/sameWay.ts';
import type { DeployRun, DeployServer } from '../src/lib/serviceTypes.ts';
import { planNetwork } from '../src/engine/networkGenerator.ts';
import type { NicSpeed, ProjectConfig, ProjectData, SwitchPortGroup } from '../src/model/schema.ts';
import { newExtraStorage } from '../src/model/extraStorage.ts';
import { switchFaces } from '../src/engine/switchFaces.ts';
import { cableRuns } from '../src/engine/cables.ts';
import { createDefaultProject } from '../src/model/defaults.ts';
import { exportFiles } from '../src/engine/exportBundle.ts';
import { handoverRecord } from '../src/engine/handoverPackage.ts';
import { importCluster } from '../src/engine/clusterImport.ts';
import { buildDeploymentPlan, planProgress, shownProgress } from '../src/engine/deploymentPlan.ts';
import { FILED } from '../src/lib/handover.ts';
import { evaluate } from '../src/engine/rulesEngine.ts';
import { changedKeys, keyLabel, whatChanged } from '../src/engine/whatChanged.ts';
import { isoUrlProblem, withHttps } from '../src/lib/isoUrl.ts';
import { backupsAway } from '../src/model/backupTargets.ts';
import { ProjectConfigSchema } from '../src/model/schema.ts';
import { projectStore } from '../src/store/projectStore.ts';
import { fakeCluster } from './clusterFixture.ts';
import { cleanConfig } from './helpers.ts';

/** What the testers of the seventh round found (2026-12-28). */

const switchFails = (c: ProjectConfig, index: number) =>
  simulateFailure(c, planNetwork(c), { kind: 'switch', index });

describe('the headline of a simulated failure', () => {
  it('does not say that all goes on when nobody gets to the servers', () => {
    const c = cleanConfig();
    const plan = planNetwork(c);
    const management = plan.assignments.find((a) => a.role === 'management')!.link;
    const both = [0, 1].map((i) => switchFails(c, i));
    expect(both.some((s) => s.links[management] === 'down')).toBe(true);
    for (const s of both) {
      const down = s.links[management] === 'down';
      expect(s.verdict).toBe(down ? 'partly' : 'degraded');
    }
  });

  it('says that the guests of a lost server are down for a moment', () => {
    const c = cleanConfig();
    expect(simulateFailure(c, planNetwork(c), { kind: 'server', node: 1 }).verdict).toBe('restart');
    c.cluster.haRequired = false;
    expect(simulateFailure(c, planNetwork(c), { kind: 'server', node: 1 }).verdict).toBe('outage');
  });

  it('names the devices of the user that hang on this switch only', () => {
    const c = cleanConfig();
    const item = (id: number, on: '0' | '1', name: string) => ({ id: `port.${id}`, on, name, note: '' }); // prettier-ignore
    c.switchFaces = { faces: {}, own: [item(1, '0', 'Phone system'), item(2, '0', 'Door'), item(3, '1', 'Door'), item(4, '0', '')] }; // prettier-ignore
    const texts = switchFails(c, 0).effects.map((e) => e.text);
    expect(texts).toContain('No connection, as they hang on Switch A only: Phone system.');
    expect(texts).toContain('1 other device on Switch A loses its connection.');
    expect(switchFails(c, 0).verdict).toBe('partly');
    expect(switchFails(c, 1).effects.some((e) => /Phone|Door/.test(e.text))).toBe(false);
  });

  it('calls a switch by the name it was given', () => {
    const c = cleanConfig();
    c.network.naming.devices = { 'switch-0': 'core-1' };
    const labels = failureOptions(c, planNetwork(c)).map((o) => o.label);
    expect(labels.filter((l) => l.startsWith('Switch'))).toEqual(['Switch core-1 fails', 'Switch B fails']); // prettier-ignore
  });
});

describe('servers that are planned alike', () => {
  const ask = MESSAGES.en.engine.script.msg;
  const server = (index: number): DeployServer =>
    ({ index, hostname: `pve${index}`, address: '', hostKey: 'k', fingerprint: 'f' }) as DeployServer; // prettier-ignore
  let n = 0;
  const run = (s: number, r: Partial<DeployRun>): DeployRun => ({
    ...{ n: ++n, server: s, step: 'check', at: '', end: 'x', result: 'ok', refused: null },
    ...{ detail: '', ...r },
  });
  const all = { updates: true, names: true, network: true, restart: true };

  it('are asked the same, so the questions are known in both languages', () => {
    expect(sameQuestion(`${ask.askUpgrade.replace('%s', '23')} [y/N]`)).toBe('updates');
    expect(sameQuestion(MESSAGES.de.engine.script.msg.askPin.replace('%s', 'a, b'))).toBe('names');
    expect(sameQuestion(ask.askReload)).toBe('network');
    expect(sameQuestion(ask.askReboot.replace('%s', 'pve2'))).toBe('restart');
    // Whether the cables are right, only a person can see at each server.
    expect(sameQuestion(ask.askMgmt)).toBeNull();
    expect(sameQuestion(ask.askKeep)).toBeNull();
  });

  it('follow once one is through, step by step, and stop where something is different', () => {
    const check = run(2, {});
    const first = [run(1, { step: 'setup', apply: true }), run(1, {})];
    const servers = [server(1), server(2)];
    expect(canFollow({ servers, runs: [check, ...first] }, ['create', 'setup'], all)).toEqual([servers[1]]); // prettier-ignore
    expect(canFollow({ servers, runs: [check, ...first] }, ['create', 'setup'], {})).toEqual([]);
    const next = (...runs: DeployRun[]) => sameStep(servers[1]!, [...runs, check], 'setup', false, all); // prettier-ignore
    expect(next()).toEqual({ do: 'dry' });
    expect(next(run(2, { step: 'setup' }))).toEqual({ do: 'apply' });
    const q = (text: string, kind: 'confirm' | 'text' = 'confirm') =>
      run(2, { step: 'setup', apply: true, end: null, result: null, question: { id: 3, kind, host: '', text } }); // prettier-ignore
    expect(next(q(ask.askReload))).toEqual({ do: 'answer', id: 3, yes: true });
    expect(next(q(ask.askMgmt))).toEqual({ do: 'wait' });
    expect(next(q(ask.askReload, 'text'))).toEqual({ do: 'wait' });
    expect(next(run(2, { step: 'setup', apply: true, reboot: true }))).toEqual({ do: 'wait' });
    expect(next(run(2, { step: 'setup', apply: true }))).toEqual({ do: 'dry' });
    expect(next(run(2, { step: 'setup', result: 'failed' }))).toEqual({ do: 'stop' });
    expect(next(run(2, { step: 'setup', problems: 1 }))).toEqual({ do: 'stop' });
    expect(sameStep(servers[1]!, [check], 'join', false, all)).toEqual({ do: 'done' });
  });
});

describe('questions the page answers itself', () => {
  const { askUpgrade } = MESSAGES.en.engine.script.msg;
  const run = (over: object) =>
    ({ server: 2, step: 'setup', end: null, waiting: false, question: { id: 1, kind: 'confirm', text: askUpgrade.replace('%s', '23'), host: 'pve2' }, ...over }) as unknown as DeployRun; // prettier-ignore

  it('calls nobody for them, only for others', () => {
    expect(answersItself(run({}), [2, 3], { updates: true })).toBe(true);
    // Not started by the page, not answered on the first server, or another question.
    expect(answersItself(run({}), [3], { updates: true })).toBe(false);
    expect(answersItself(run({}), [2, 3], {})).toBe(false);
    const other = { id: 2, kind: 'erase', text: 'sdb', host: 'pve2' };
    expect(answersItself(run({ question: other }), [2, 3], { updates: true })).toBe(false);
    expect(answersItself(run({ waiting: true }), [2, 3], { updates: true })).toBe(false);
  });
});

describe('what is handed over', () => {
  const lab = () => {
    const p = createDefaultProject();
    p.config = cleanConfig({ backup: { solution: 'none', offsiteCopy: false } });
    return p;
  };
  const words = (project: ProjectData, locale: 'en' | 'de' = 'en') =>
    exportFiles(project, { locale }).find((f) => f.path.endsWith('emergency.md'))!.data as string;

  it('names on the emergency sheet only what the installation has', () => {
    const p = lab();
    expect(words(p)).not.toMatch(/QDevice|third vote|backup server|NAS|the UPS/);
    expect(words(p, 'de')).not.toMatch(/dritte Stimme|Backup-Server|NAS/);
    expect(words(p)).toContain('Last the switches.');
    p.config = cleanConfig({ cluster: { qdevice: 'available', qdeviceAddress: '10.10.10.5' } });
    const all = words(p);
    expect(all).toMatch(/Switch on: .*Backup Server/);
    expect(all).toContain('QDevice');
  });

  it('has the restore tests explained only where there are backups', () => {
    const text = (project: ProjectData) =>
      JSON.stringify(handoverRecord(project, { locale: 'en' }));
    expect(text(lab())).toContain('updates, checks) explained');
    expect(text({ ...lab(), config: cleanConfig() })).toContain('restore tests) explained');
    expect(text(lab())).toContain('Project file and configuration files');
    const done = { ...lab(), deployed: { at: '2026-12-28T10:00:00Z', complete: true } } as ProjectData; // prettier-ignore
    expect(text(done)).not.toContain('Project file and configuration files');
  });

  it('is open again as a whole when the signature is taken back', () => {
    const s = projectStore.getState();
    s.setRecordSigned('2026-12-28');
    s.setChecklistStep(FILED, true);
    s.setRecordSigned(null);
    expect(projectStore.getState().recordSigned).toBeUndefined();
    expect(projectStore.getState().checklistState[FILED]).toBe(false);
  });

  it('asks whether a test message arrived', () => {
    const c = cleanConfig({ notifications: { channel: 'smtp', mailto: 'it@example.com', smtpServer: 'mail.example.com' } }); // prettier-ignore
    const steps = (x: ProjectConfig) => buildDeploymentPlan(x, planNetwork(x)).operate;
    const test = steps(c).find((s) => s.id === 'operate.test-message')!;
    expect(test.commands).toContain('/test');
    // Its module speaks no STARTTLS, which is what the plan has for everything else.
    expect(test.detail).toContain('port 465');
    c.notifications.smtpMode = 'tls';
    expect(steps(c).find((s) => s.id === 'operate.test-message')!.detail).not.toContain('465');
    c.notifications.channel = 'none';
    expect(steps(c).map((s) => s.id)).not.toContain('operate.test-message');
  });
});

describe('the number of steps', () => {
  it('stays the same when a read shows that some of them are done', () => {
    const c = cleanConfig();
    const plan = planNetwork(c);
    const before = buildDeploymentPlan(c, plan);
    const p = importCluster(fakeCluster(), createDefaultProject());
    if (!p.ok) throw new Error(p.error);
    const servers = p.project.servers;
    const after = buildDeploymentPlan(c, plan, 'en', servers);
    expect(after.alreadyDone.length).toBeGreaterThan(0);
    const total = (x: typeof after) => shownProgress(x, {}).total;
    expect(planProgress(after, {}).total).toBeLessThan(planProgress(before, {}).total);
    // Those of the installer are parts of the deployment.
    const installer = before.prepare.length - after.prepare.length - after.leftOut.prepare;
    expect(total(after)).toBe(total(before) - installer);
  });
});

describe('ports and networks', () => {
  const twoSwitches = (a: SwitchPortGroup[], b = a) => ({
    faces: { '0': { groups: a }, '1': { groups: b } },
    own: [],
  });
  const g = (count: number, speed: NicSpeed): SwitchPortGroup => ({ count, speed, name: '' });

  it('lists the port of a NAS and a backup server with their network', () => {
    const c = cleanConfig({ storage: { extra: [{ ...newExtraStorage(cleanConfig(), 'shared-file'), addresses: ['10.10.32.5'] }] } }); // prettier-ignore
    const plan = planNetwork(c);
    const cables = switchFaces(c, plan).flatMap((f) => f.cables);
    const row = (key: string) => cables.find((x) => x.key.startsWith(key))!.row!;
    expect(row('nas-').untagged).toBe(c.network.addressing.vlans.storage.id ?? 'native');
    expect(row('pbs').untagged).toBe(c.network.addressing.vlans.management.id ?? 'native');
    for (const x of cables.filter((k) => k.of === 'device' && k.speed)) expect(x.row, x.key).toBeDefined(); // prettier-ignore
  });

  it('names the port at the other switch, not the number of the cable', () => {
    const c = cleanConfig();
    c.switchFaces = twoSwitches([g(24, '25G')]);
    const faces = switchFaces(c, planNetwork(c));
    for (const f of faces)
      for (const p of f.ports.filter((x) => x.cable?.of === 'peer')) {
        const other = faces.find((o) => o !== f)!;
        const there = other.ports.find((x) => `Port ${x.label}` === p.cable!.port)!;
        expect(there.cable?.of).toBe('peer');
        expect(there.cable?.port).toBe(`Port ${p.label}`);
      }
    // Nobody has said which ports there are: only which cable it is.
    delete c.switchFaces;
    const peers = switchFaces(c, planNetwork(c))[0]!.cables.filter((x) => x.of === 'peer');
    expect(peers.map((x) => x.port)).toEqual(['cable 1', 'cable 2']);
  });

  it('plans the cables between the switches for ports that are there', () => {
    const c = cleanConfig({ network: { nicGroups: [{ count: 2, speed: '1G' }, { count: 2, speed: '10G' }, { count: 2, speed: '25G' }] } }); // prettier-ignore
    const peer = () => cableRuns(c, planNetwork(c)).find((r) => r.use === 'peer')!.speed;
    expect(peer()).toBe('25G');
    // The servers take three of the four fast ports: two more do not fit.
    c.switchFaces = twoSwitches([g(24, '10G'), g(4, '25G')]);
    expect(peer()).toBe('10G');
    for (const f of switchFaces(c, planNetwork(c))) {
      expect(f.homeless).toEqual([]);
      expect(f.ports.filter((p) => p.slow)).toEqual([]);
    }
    c.switchFaces = twoSwitches([g(24, '10G'), g(8, '25G')]);
    expect(peer()).toBe('25G');
    // Put into slower ports by hand.
    for (const f of Object.values(c.switchFaces.faces)) f!.place = { 'peer/1': 23, 'peer/2': 24 };
    expect(peer()).toBe('10G');
  });

  it('leaves the storage on the ports that get faster', () => {
    const s = projectStore.getState();
    const row10 = { count: 2, speed: '10G' as const };
    projectStore.setState(({ config: c }) => ({
      config: { ...c, network: { ...c.network, nicGroups: [{ count: 2, speed: '1G' }, row10, row10] } }, // prettier-ignore
    }));
    s.setPortLayout(undefined);
    const on = (role: 'vm' | 'cephPublic' | 'storage') => {
      const { config } = projectStore.getState();
      const plan = planNetwork(config);
      const link = plan.assignments.find((a) => a.role === role)?.link;
      return plan.links
        .find((l) => l.name === link)
        ?.members.map((m) => m.ref)
        .join();
    };
    const role = on('cephPublic') ? 'cephPublic' : 'storage';
    const row = Number(on(role)!.split('.')[0]);
    const [storage, guests] = [on(role), on('vm')];
    expect(storage).not.toBe(guests);
    projectStore.getState().updateNicGroup(row, { speed: '25G' });
    expect([on(role), on('vm')]).toEqual([storage, guests]);
  });

  it('lets the suggested ID of a network follow its VLAN', () => {
    const s = projectStore.getState();
    s.addVnet();
    const vnets = () => projectStore.getState().config.network.sdn.vnets;
    const i = vnets().length - 1;
    s.updateVnet(i, { tag: 205 });
    expect(vnets()[i]).toMatchObject({ id: 'vnet205', tag: 205 });
    s.updateVnet(i, { id: 'phones' });
    s.updateVnet(i, { tag: 206 });
    expect(vnets()[i]).toMatchObject({ id: 'phones', tag: 206 });
  });
});

describe('what changed', () => {
  it('has a name for every part of the design', () => {
    const { areas } = MESSAGES.en.projects.whatChanged;
    expect(Object.keys(ProjectConfigSchema.shape).filter((k) => !(k in areas))).toEqual([]);
  });

  it('tells switches, own devices, rooms and the UPS apart', () => {
    const before = createDefaultProject();
    const after = structuredClone(before);
    after.config.network.switch.third = true;
    after.config.power.ups = 'one';
    after.config.rooms.names = ['Cellar', '', '', ''];
    const labels = whatChanged(before, after, MESSAGES.en).map((c) => c.label);
    expect(labels).toEqual(
      expect.arrayContaining(['UPS', 'Names of the rooms (A)', 'Switches between the servers']),
    );
    expect(labels).not.toContain('Something else');
    expect(changedKeys(before, after)).toContain('config.rooms.names');
    expect(keyLabel('config.rooms.names', MESSAGES.de)).toBe('Namen der Räume');
  });
});

describe('another backup product', () => {
  it('counts as a copy elsewhere once somebody says where it stands', () => {
    const project = createDefaultProject();
    const { backup } = project.config;
    Object.assign(backup, { solution: 'other', product: 'Bacula', offsiteCopy: false });
    const asks = () =>
      evaluate(project.config, {}).findings.some((f) => f.ruleId === 'backup.no-offsite');
    expect(asks()).toBe(true);
    backup.productAway = true;
    expect(asks()).toBe(false);
    expect(backupsAway(project.config)).toBe(true);
    // Beside a backup server in the cluster, the word is about the other product only.
    backup.solution = 'pbs+other' as typeof backup.solution;
    expect(backupsAway(project.config)).toBe(false);
  });
});

describe('the address of StrataProx for the installer', () => {
  it('needs no https:// in front', () => {
    expect(withHttps(' 192.0.2.5:8443 ')).toBe('https://192.0.2.5:8443');
    expect(withHttps('https://plan.example.com')).toBe('https://plan.example.com');
    // Said, not mended: without encryption it does not work.
    expect(isoUrlProblem(withHttps('http://192.0.2.5'))).toBe('http');
    expect(isoUrlProblem(withHttps('localhost:8443'))).toBe('here');
    for (const typing of ['', 'h', 'http', 'https:', 'https://'])
      expect(withHttps(typing)).toBe(typing);
  });
});

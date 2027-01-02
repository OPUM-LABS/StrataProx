// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { stepsFor, scriptFor } from './scriptFor.ts';
import { onServers } from './onServers.ts';
import { planForNode } from './networkGenerator.ts';
import { isWithoutCable } from '../model/noCable.ts';
import { cableTables, cableTablesCsv } from './cableTable.ts';
import { passthroughServers } from '../model/hardware.ts';
import { installSheet } from './installSheet.ts';
import { cephRelease } from './cephCapacity.ts';
import { adjustedSteps } from './tasks.ts';
import { prepareIsoCommands, renderAnswerFile } from './answerFile.ts';
import { addressCsv } from './addressPlan.ts';
import { hasCeph } from '../model/extraStorage.ts';
import { NOTIFY_CFG, NOTIFY_PRIV, renderNotifications } from './notifications.ts';
import { CLUSTER_FW_PATH, renderClusterFw } from './firewall.ts';
import { powerFiles } from './power.ts';
import { renderClusterScript } from './clusterScript.ts';
import { PBS_SCRIPT_FILENAME, renderPbsScript } from './pbsScript.ts';
import { currentReads, noGuestsYet, type ServerFacts } from '../model/serverFacts.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import { pbsStore } from '../model/derive.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { generateChecklist, type ChecklistStep } from './checklistGenerator.ts';
import { raidTroubles } from './raidControllers.ts';
import type { NetworkPlan } from './networkGenerator.ts';
import {
  allNodes,
  renderDatacenterCfg,
  renderFrr,
  renderHosts,
  renderInterfaces,
  renderSdnFabricSteps,
  roleIp,
  type NodeInfo,
} from './networkRenderer.ts';
import { pve9RepoFiles, renderSetupScript, type SetupScript } from './setupScript.ts';

/**
 * Deployment plan as one ordered path (PLAN.md v1.2 item 8):
 * Overview → Prepare → Per server → Cluster & storage → Verify.
 *
 * Built from the checklist steps; each step carries the files it needs. Steps of the
 * "Per server" stage exist once per node, with that node's own files and commands, and
 * their ticks are stored per node (`<step id>@<node number>`).
 */

export const PLAN_STAGES = ['overview', 'prepare', 'node', 'cluster', 'verify', 'operate'] as const;
export type PlanStage = (typeof PLAN_STAGES)[number];
export type WorkStage = Exclude<PlanStage, 'overview'>;

export interface PlanFile {
  /** Path or name shown in the header, e.g. /etc/network/interfaces. */
  name: string;
  code: string;
  /** Download file name. */
  download: string;
}

/** A React view shown folded inside a step. */
export type PlanEmbed = 'network-matrix' | 'qdevice-guide' | 'guest-backups';

export interface PlanStep extends ChecklistStep {
  /** Key of the tick in `checklistState`. */
  key: string;
  files: PlanFile[];
  embed?: PlanEmbed;
  /** Of a task on the Operation page (tasks.ts): when it starts, who does it, a note. */
  start?: string;
  who?: string;
  note?: string;
  /** The user wrote it. */
  own?: true;
  /** Only a person completes it. */
  byHand?: true;
  /** There is no guest yet: its turn comes with the first one. */
  waits?: true;
  /** Who does this step (v1.25): a script, the check after the setup, or you. */
  kind: StepKind;
  /** File name of the script that carries it out, for `kind: 'script'`. */
  script?: string;
}

export type StepKind = 'script' | 'check' | 'hand';

/** Steps that only look whether something is right; the check reads it from the servers. */
const CHECKED = new Set(['network.bonds', 'network.mtu', 'repos.time', 'cluster.verify']);

/** Tasks that look at guests or their backups. */
const FOR_GUESTS = new Set(['operate.backup-check', 'operate.restore-test']);

const carriedOut = (step: PlanStep, scripts: (SetupScript | null)[]): void => {
  const script = scripts.find((s) => s?.covers.includes(step.id));
  if (!script) return;
  step.kind = 'script';
  step.script = script.filename;
};

/** A plan step left out because the collected servers show it is done (v1.4 item 3). */
export interface DoneStep {
  id: string;
  title: string;
  reason: 'installed' | 'repos' | 'cluster' | 'disks' | 'cpu';
  /** Host names it is done on. */
  hosts: string[];
}

export interface DeploymentPlan {
  nodes: NodeInfo[];
  /** Steps left out because they are already done on the servers. */
  alreadyDone: DoneStep[];
  /** How many steps that are, by stage: they count as done, so the total stays the same. */
  leftOut: Record<WorkStage, number>;
  prepare: PlanStep[];
  /** Steps per node, in node order (same length as `nodes`). */
  perNode: PlanStep[][];
  /** Setup script per node (same order as `nodes`). */
  scripts: SetupScript[];
  /** Cluster & storage script, run on the first (or only) server. */
  clusterScript: SetupScript;
  /** Run on the Proxmox Backup Server; null without one. */
  pbsScript: SetupScript | null;
  cluster: PlanStep[];
  verify: PlanStep[];
  /** Routines and one-time steps for running the cluster (v1.7), as the user wants them. */
  operate: PlanStep[];
  /** Routines the user does not want. */
  switchedOff: PlanStep[];
}

export const PREPARE_GROUPS = ['hardware', 'network', 'install'] as const;
export type PrepareGroup = (typeof PREPARE_GROUPS)[number];
const PREPARE_NETWORK = new Set([
  'prep.switches',
  'prep.mesh-cabling',
  'prep.dns-ntp',
  'prep.gateway',
]);

/** Which part of the preparation a step belongs to. */
export const prepareGroup = (s: PlanStep): PrepareGroup =>
  PREPARE.has(s.id) ? 'install' : PREPARE_NETWORK.has(s.id) ? 'network' : 'hardware';

/** Tests of the Verify stage: they have a result, not only a tick. */
export const isTest = (s: PlanStep): boolean =>
  s.phase === 'validate' && s.id !== 'validate.document';

/** Before the first server is installed; left out once every server is. */
const PREPARE = new Set(['install.iso', 'install.machine', 'install.answers', 'install.media']);
const PER_NODE_PHASES = new Set(['repos', 'network']);
const PER_NODE = new Set([
  'repos.time-servers',
  'install.nodes',
  'features.iommu',
  'features.nested',
  'features.lldp',
]);

/** Once, but after the deployment: they need people who have signed in, or VMs. */
const AFTER = new Set(['security.2fa', 'ha.resources']);
/** The firewall first, then the people, the VMs that move in, their HA, and what comes round again. */
const turnOf = (s: ChecklistStep): number =>
  s.every ? 4 : s.id === 'ha.resources' ? 3 : s.id === 'security.2fa' ? 1 : s.id.startsWith('operate.firewall') ? 0 : 2; // prettier-ignore

function stageOf(step: ChecklistStep, fabric: boolean, running: boolean): WorkStage {
  // A cluster that ran before was not set up here: nobody asks for them.
  if (AFTER.has(step.id) && !running) return 'operate';
  if (step.phase === 'prep' || PREPARE.has(step.id)) return 'prepare';
  if (step.phase === 'validate') return 'verify';
  if (step.phase === 'operate') return 'operate';
  // A PVE 9 SDN fabric is configured once, cluster-wide, after the cluster exists.
  if (step.id === 'network.mesh' && fabric) return 'cluster';
  if (PER_NODE.has(step.id) || PER_NODE_PHASES.has(step.phase)) return 'node';
  return 'cluster';
}

const plain = (s: ChecklistStep, key = s.id): PlanStep => ({
  ...s,
  key,
  files: [],
  kind: CHECKED.has(s.id) ? 'check' : 'hand',
});

export function nodeStepKey(stepId: string, node: number): string {
  return `${stepId}@${node}`;
}

export function buildDeploymentPlan(
  config: ProjectConfig,
  plan: NetworkPlan,
  locale: Locale = 'en',
  servers: Record<string, ServerFacts> = {},
  /** The self-hosted service builds the one ISO (PLAN.md v2.0 item 6): no build machine. */
  serviceIso = false,
  /** The customer: their name is on the scripts, so that nobody takes those of another one. */
  whose = '',
): DeploymentPlan {
  const viaService = serviceIso && config.install.method === 'auto';
  const steps = generateChecklist(config, plan, locale, onServers(config, plan, servers)).filter(
    (s) =>
      (!viaService || (s.id !== 'install.machine' && s.id !== 'install.answers')) &&
      // The guide of the deployment has it, and shows by itself when it is done.
      (!serviceIso || s.id !== 'install.nodes'),
  );
  const nodes = allNodes(config);
  const ct = MESSAGES[locale].engine.checklist;
  const per = ct.perServer;
  const fabric = renderSdnFabricSteps(config, plan, locale);
  const byStage = (stage: WorkStage) =>
    steps.filter((s) => stageOf(s, fabric !== null, config.meta.running === true) === stage);

  // ------------------------------------------------------------- prepare
  const prepare = byStage('prepare').map((s) => {
    const step = plain(s);
    if (s.id === 'prep.switches') {
      step.embed = 'network-matrix';
      const sw = ct['prep.switches'];
      const tables = cableTables(config, plan, servers, locale);
      step.files.push({
        name: 'switch-ports.csv',
        code: cableTablesCsv(
          tables,
          sw.csvHeader,
          sw.ports.native,
          // Whoever opens only the table has to see what no read found.
          {
            title: sw.statusTitle,
            of: (r) => {
              if (!config.meta.running) return '';
              const f = currentReads(servers)[String(r.node)];
              // Of a device nobody has read anything: neither its ports nor where its cables go.
              if (r.node <= 0) return sw.workedOut;
              if (!f) return sw.unread;
              // Its port was read; where the other end of the cable is, no server tells.
              return f.nics.some((n) => n.name === r.port) ? sw.placeWorkedOut : sw.notThere;
            },
          },
          sw.cable,
          sw.csvNotes(
            config.meta.running === true || tables.every((x) => !x.proposed && !x.assumed),
          ),
        ),
        download: 'strataprox-switch-ports.csv',
      });
    }
    if (viaService && s.id === 'install.iso') {
      step.title = ct['install.service'].title;
    }
    if (s.id === 'install.answers') {
      const answers = nodes
        .filter((n) => !isInstalled(config, servers, n.index))
        .map((n) => renderAnswerFile(config, n.index, plan, locale));
      step.commands = prepareIsoCommands(answers, config.meta.pveVersion, locale);
      for (const a of answers)
        step.files.push({ name: a.filename, code: a.text, download: a.filename });
    }
    if (s.id === 'prep.dns-ntp')
      step.files.push({
        name: 'ip-addresses.csv',
        code: addressCsv(config, plan, locale, servers),
        download: 'strataprox-ip-addresses.csv',
      });
    return step;
  });

  // ------------------------------------------------------------- per node
  const hosts = renderHosts(config, plan, locale);
  const nodeSteps = byStage('node');
  const meshRole = plan.mesh?.role;
  const jumboRole =
    meshRole ?? plan.assignments.find((a) => a.mtu === 9000 && a.hostAddressed)?.role;
  const scripts = nodes.map((n) => scriptFor(renderSetupScript(config, plan, n, locale), whose, locale)); // prettier-ignore
  const perNode = nodes.map((n, i) => {
    const peer = n.index === 1 ? nodes[1] : nodes[0];
    // Its own bonds, as far as a cable is planned for them.
    const bonds = planForNode(config, n.index, plan).links.filter((l) => l.kind === 'bond' && l.members.some((m) => !isWithoutCable(config, n.index, m.ref)) && l.purposes.some((p) => p !== 'unused')); // prettier-ignore
    const here = nodeSteps.filter(
      (s) =>
        (s.id !== 'features.iommu' || passthroughServers(config).includes(n.index)) &&
        (s.id !== 'network.bonds' || bonds.length > 0),
    );
    return here.map((s) => {
      const step = plain(s, nodeStepKey(s.id, n.index));
      carriedOut(step, [scripts[i]!]);
      switch (s.id) {
        case 'install.nodes': {
          step.title = ct['install.nodes'].title(n.hostname);
          step.detail = per.installDetail(config.storage.bootDisk);
          // To take along: the screens of the installer with the values of this server.
          step.commands = installSheet(config, plan, n.index, locale)
            .map(([screen, value]) => `${screen}\n    ${value}`)
            .join('\n');
          step.listing = {
            title: MESSAGES[locale].engine.install.sheet.title(n.hostname),
            download: `strataprox-install-${n.hostname}.txt`,
          };
          break;
        }
        case 'repos.configure':
          if (config.backup.repository === 'no-subscription') {
            step.detail = per.reposNoSub;
            if (config.meta.pveVersion === 9) {
              // deb822 files are files, not commands: show them as such.
              const ceph = hasCeph(config);
              for (const f of pve9RepoFiles(ceph ? cephRelease(config) : null)) {
                step.files.push({
                  name: f.path,
                  code: f.content,
                  download: f.path.split('/').at(-1)!,
                });
              }
              step.commands = [
                ct['repos.configure'].disableEnterprise,
                '# /etc/apt/sources.list.d/pve-enterprise.sources',
                ...(ceph ? [] : ['# /etc/apt/sources.list.d/ceph.sources']),
              ].join('\n');
            }
          } else {
            step.detail = per.reposSub;
            step.commands = step.commands?.replace(
              ct['repos.configure'].subComment,
              per.subComment,
            );
          }
          break;
        case 'repos.time':
          step.detail = per.time;
          break;
        case 'network.bonds':
          step.commands = bonds.map((l) => `cat /proc/net/bonding/${l.name}`).join('\n');
          break;
        case 'network.deploy':
          step.title = per.deployTitle;
          step.detail = per.deployDetail;
          step.files.push({
            name: '/etc/network/interfaces',
            code: renderInterfaces(config, plan, n, locale),
            download: `interfaces.${n.hostname}`,
          });
          break;
        case 'network.hosts':
          step.detail = per.hostsDetail;
          step.files.push({ name: '/etc/hosts', code: hosts, download: 'hosts' });
          break;
        case 'network.mtu': {
          const ip = peer && jumboRole ? roleIp(plan, jumboRole, peer) : null;
          if (ip) step.commands = `ping -M do -s 8972 -c 3 ${ip}`;
          break;
        }
        case 'network.mesh': {
          const frr = renderFrr(plan, n, config, locale);
          if (frr) {
            step.detail = per.frrDetail;
            step.files.push(
              {
                name: '/etc/frr/frr.conf',
                code: frr.frrConf,
                download: `frr.conf.${n.hostname}`,
              },
              {
                name: '/etc/frr/daemons',
                code: `${frr.daemonsCommand}\nsystemctl restart frr\n`,
                download: `frr-daemons.${n.hostname}.sh`,
              },
            );
          }
          break;
        }
      }
      return step;
    });
  });

  // ------------------------------------------------------------- cluster
  const datacenter = renderDatacenterCfg(config, plan, locale);
  const clusterSteps = byStage('cluster');
  // The fabric step follows cluster formation and precedes storage.
  const ordered = [
    ...clusterSteps.filter((s) => s.phase === 'cluster'),
    ...clusterSteps.filter((s) => s.id === 'network.mesh'),
    ...clusterSteps.filter((s) => s.phase !== 'cluster' && s.id !== 'network.mesh'),
  ];
  const named = scriptFor(renderClusterScript(config, plan, servers, locale), whose, locale);
  const pbsScript = scriptFor(renderPbsScript(config, plan, locale), whose, locale);
  // It sends whoever runs it to that one, which has another name in the folder of a customer.
  const clusterScript = pbsScript ? { ...named, code: named.code.replaceAll(PBS_SCRIPT_FILENAME, pbsScript.filename) } : named; // prettier-ignore
  const cluster = ordered.map((s) => {
    const step = plain(s);
    carriedOut(step, [clusterScript, pbsScript]);
    if (s.id === 'backup.pbs-install' && pbsScript) {
      // The script creates the datastore; what is left is the installation and its disks.
      const pbs = ct['backup.pbs-install'];
      step.detail = s.detail.replace(pbs.detail, pbs.detailScript(pbsStore(config)));
      step.commands = undefined;
    }
    if (s.id === 'network.mesh' && fabric) {
      step.files.push({
        name: ct['network.mesh'].fabricFile,
        code: fabric,
        download: 'sdn-fabric.txt',
      });
    }
    if (s.id === 'cluster.migration-net' && datacenter) {
      step.files.push({
        name: '/etc/pve/datacenter.cfg',
        code: datacenter,
        download: 'datacenter.cfg',
      });
      step.commands = undefined;
    }
    if (s.id === 'cluster.qdevice') step.embed = 'qdevice-guide';
    if (s.id === 'alerts.target') {
      const files = renderNotifications(config, locale);
      const n = ct['alerts.target'];
      if (files) {
        step.files.push({
          name: `${NOTIFY_CFG} ${n.appendSuffix}`,
          code: files.cfg,
          download: 'notifications.cfg',
        });
        if (files.priv)
          step.files.push({
            name: `${NOTIFY_PRIV} ${n.appendSuffix}`,
            code: files.priv,
            download: 'notifications.priv.cfg',
          });
      }
    }
    if (s.id === 'power.ups') step.files.push(...powerFiles(config, plan, locale));
    if (s.id === 'security.firewall')
      step.files.push({
        name: CLUSTER_FW_PATH,
        code: renderClusterFw(config, plan, locale),
        download: 'cluster.fw',
      });
    return step;
  });

  // HA is set per VM, and a restore needs a backup of one: as long as the servers say that there is
  // none, there is nothing to do.
  const noGuests = noGuestsYet(servers);
  const tasks = adjustedSteps(
    config,
    byStage('operate')
      .filter((s) => !(noGuests && s.id === 'ha.resources'))
      .sort((a, b) => turnOf(a) - turnOf(b))
      .map((s) => ({
        ...plain(s),
        ...(noGuests && FOR_GUESTS.has(s.id) ? { waits: true as const } : {}),
      })),
  );
  const done = leaveOutDone(config, servers, {
    nodes,
    alreadyDone: [],
    leftOut: { prepare: 0, node: 0, cluster: 0, verify: 0, operate: 0 },
    prepare,
    perNode,
    scripts,
    clusterScript,
    pbsScript,
    cluster,
    // The routine asks for it once there is something to restore.
    verify: byStage('verify')
      .filter((s) => !(noGuests && s.id === 'validate.restore' && !config.meta.running))
      .map((s) => plain(s)),
    operate: tasks.on,
    switchedOff: tasks.off,
  });
  // Building the ISO and starting from it are parts of the deployment, which knows how far it is.
  const called = {
    ...done,
    prepare: stepsFor(done.prepare, whose, locale),
    perNode: done.perNode.map((x) => stepsFor(x, whose, locale)),
    cluster: stepsFor(done.cluster, whose, locale),
    verify: stepsFor(done.verify, whose, locale),
    operate: stepsFor(done.operate, whose, locale),
  };
  return viaService
    ? { ...called, prepare: called.prepare.filter((s) => !PREPARE.has(s.id)) }
    : called;
}

/** Proxmox VE is on server `n`: said so in the Servers step, or read from the server. */
function isInstalled(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  n: number,
): boolean {
  return (
    (config.meta.mode === 'existing' && config.install.done) ||
    !!currentReads(servers)[String(n)]?.pveVersion
  );
}

/**
 * Leaves out what the servers show is done: the installation (said so in the Servers step,
 * or a server was read with Proxmox VE on it), the repository setup when a server already
 * uses the planned repository, and cluster formation when every server is in the planned
 * cluster.
 */
function leaveOutDone(
  config: ProjectConfig,
  servers: Record<string, ServerFacts>,
  dp: DeploymentPlan,
): DeploymentPlan {
  const current = currentReads(servers);
  const facts = (n: number) => current[String(n)];
  const installed = (n: number) => isInstalled(config, servers, n);
  const reposDone = (n: number) => facts(n)?.repository === config.backup.repository;
  const inCluster =
    dp.nodes.length > 1 &&
    dp.nodes.every((n) => {
      const c = facts(n.index)?.cluster;
      return c?.name === config.cluster.clusterName && c.nodes.length === dp.nodes.length;
    });
  const done: DoneStep[] = [];
  const note = (s: PlanStep, reason: DoneStep['reason'], host: string) => {
    const entry = done.find((d) => d.id === s.id);
    if (entry) entry.hosts.push(host);
    else done.push({ id: s.id, title: s.title, reason, hosts: [host] });
  };
  const allHosts = dp.nodes.map((n) => n.hostname);

  // What the machines told, also before Proxmox VE is on them.
  const told = dp.nodes.flatMap((n) => servers[String(n.index)] ?? []);
  const allTold = told.length === dp.nodes.length && told.every((f) => !f.outdated);
  const single =
    allTold &&
    told.every((f) => f.disks.length > 0 && (f.raid ?? f.devices) !== undefined) &&
    told.every((f) => !(f.raid ?? []).some((r) => r.state === 'empty')) &&
    raidTroubles(config, servers).length === 0;
  // Without Proxmox VE nobody sees whether the IOMMU is on.
  const virtual =
    allTold && passthroughServers(config).length === 0 && told.every((f) => f.virtualization);

  const prepare = dp.prepare.filter((s) => {
    if ((s.id === 'prep.hba' && single) || (s.id === 'prep.virtualization' && virtual)) {
      const reason = s.id === 'prep.hba' ? 'disks' : 'cpu';
      done.push({ id: s.id, title: s.title, reason, hosts: allHosts });
      return false;
    }
    if (PREPARE.has(s.id) && dp.nodes.every((n) => installed(n.index))) {
      // One entry stands for the whole preparation.
      if (s.id === 'install.iso')
        done.push({ id: s.id, title: s.title, reason: 'installed', hosts: allHosts });
      return false;
    }
    return true;
  });
  const perNode = dp.perNode.map((steps, i) => {
    const n = dp.nodes[i]!;
    return steps.filter((s) => {
      if (s.id === 'install.nodes' && installed(n.index)) note(s, 'installed', n.hostname);
      else if (s.id === 'repos.configure' && reposDone(n.index)) note(s, 'repos', n.hostname);
      else return true;
      return false;
    });
  });
  const cluster = dp.cluster.filter((s) => {
    if (inCluster && (s.id === 'cluster.create' || s.id === 'cluster.join')) {
      done.push({ id: s.id, title: s.title, reason: 'cluster', hosts: allHosts });
      return false;
    }
    return true;
  });
  const leftOut = {
    ...dp.leftOut,
    // Those of the installer are parts of the deployment, where it is done from the app.
    prepare: dp.prepare.filter((s) => !PREPARE.has(s.id)).length - prepare.filter((s) => !PREPARE.has(s.id)).length, // prettier-ignore
    node: dp.perNode.flat().length - perNode.flat().length,
    cluster: dp.cluster.length - cluster.length,
  };
  return { ...dp, alreadyDone: done, leftOut, prepare, perNode, cluster };
}

/** Whether a tick is set. Per-node keys fall back to the step's old, node-less tick. */
export function isDone(state: Record<string, boolean>, key: string): boolean {
  const own = state[key];
  if (own !== undefined) return own;
  const at = key.lastIndexOf('@');
  return at > 0 && state[key.slice(0, at)] === true;
}

export interface Progress {
  done: number;
  total: number;
}

export function stepsProgress(steps: PlanStep[], state: Record<string, boolean>): Progress {
  return { done: steps.filter((s) => isDone(state, s.key)).length, total: steps.length };
}

export function stageProgress(
  plan: DeploymentPlan,
  stage: WorkStage,
  state: Record<string, boolean>,
): Progress {
  const steps = stage === 'node' ? plan.perNode.flat() : plan[stage];
  return stepsProgress(steps, state);
}

/** Of the plan itself; what comes after it has a page of its own, Operation. */
export function planProgress(plan: DeploymentPlan, state: Record<string, boolean>): Progress {
  const all = [plan.prepare, ...plan.perNode, plan.cluster, plan.verify].flat();
  return stepsProgress(all, state);
}

const plus = (p: Progress, n: number): Progress => ({ done: p.done + n, total: p.total + n });

/** As it is shown: what the servers showed as done meanwhile is still part of the way. */
export const shownProgress = (plan: DeploymentPlan, state: Record<string, boolean>): Progress =>
  plus(
    planProgress(plan, state),
    Object.values(plan.leftOut).reduce((sum, n) => sum + n, 0),
  );
export const shownStage = (
  plan: DeploymentPlan,
  stage: WorkStage,
  state: Record<string, boolean>,
): Progress => plus(stageProgress(plan, stage, state), plan.leftOut[stage]);

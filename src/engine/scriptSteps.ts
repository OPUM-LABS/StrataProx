// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { PBS_ID } from '../model/backupTargets.ts';
import { MESSAGES } from '../i18n/messages.ts';
import type { Messages } from '../i18n/index.ts';
import { isMember, type Deployment, type DeployRun } from '../lib/serviceTypes.ts';
import { isLeftOut, openIn, type OpenPart } from '../lib/scriptOutput.ts';
import { nodeStepKey } from './deploymentPlan.ts';

/**
 * Which steps of the plan the scripts really did. A script also ends well with a part left
 * out: a disk not confirmed, a password not known, a file that differs. So a step only counts
 * when its section of the output is there and says nothing of the kind.
 */

type ScriptStep = 'setup' | 'cluster' | 'backup';
type Engine = Messages['engine'];

/** The plan steps behind each section; `storage.` stands for every network storage. */
const parts = (e: Engine): Record<ScriptStep, [title: string, steps: string[]][]> => {
  const s = e.script.sections;
  const c = e.clusterScript.sections;
  const p = e.pbsScript.sections;
  return {
    setup: [
      [s.time, ['repos.time-servers']],
      [s.repos, ['repos.configure']],
      [s.upgrade, ['repos.upgrade']],
      [s.tools, ['features.lldp']],
      [s.hosts, ['network.hosts']],
      [s.iommu, ['features.iommu']],
      [s.nics, ['network.pinning']],
      [s.network, ['network.deploy']],
      [s.frr, ['network.mesh']],
    ],
    cluster: [
      [c.cluster, ['cluster.create']],
      [c.options, ['cluster.migration-net', 'ha.policy']],
      [c.vmIds, ['cluster.vm-ids']],
      [c.qdevice, ['cluster.qdevice']],
      [c.fabric, ['network.mesh']],
      [c.sdn, ['features.sdn']],
      [c.firewall, ['security.firewall']],
      [c.admins, ['security.admins']],
      [c.notifications, ['alerts.target']],
      [c.ceph, ['storage.ceph-install', 'storage.ceph-init']],
      [c.osds, ['storage.ceph-osd']],
      [c.cephMail, ['alerts.ceph']],
      [c.zfs, ['storage.zfs-pools']],
      [c.shares, ['storage.']],
      [c.backup, ['backup.pbs-connect', 'backup.encryption', 'backup.job']],
      [c.syslog, ['security.syslog']],
      [c.certificate, ['security.certificate']],
      [c.ssh, ['security.ssh']],
    ],
    backup: [
      // Its datastore is there too by then, on a server that was installed.
      [p.jobs, ['backup.pbs-install', 'backup.pbs-maintenance']],
    ],
  };
};

/** The steps that wait for what the setup script says is still open. */
const WAITS_FOR: Record<OpenPart, string[]> = {
  updates: ['repos.upgrade'],
  network: ['network.pinning', 'network.deploy'],
  // “Install all updates and reboot”.
  restart: ['repos.upgrade'],
  // It is no part of “Write the firewall rules”; the step to switch it on comes later.
  firewall: [],
};

/** The steps a line of “Still to do by you” belongs to. */
function laterSteps(e: Engine, line: string, pbs: string): string[] {
  const l = e.clusterScript.later;
  const like = (make: (x: string) => string) => {
    const [before, after] = make('\0').split('\0') as [string, string];
    return line.length >= before.length + after.length &&
      line.startsWith(before) &&
      line.endsWith(after)
      ? line.slice(before.length, line.length - after.length)
      : null;
  };
  if (line === l.qdevice || line === l.qdeviceApp) return ['cluster.qdevice'];
  if (line === l.sdn) return ['features.sdn'];
  if (line === l.fabric) return ['network.mesh'];
  if (line === l.paperKey) return ['backup.encryption'];
  if (line === l.oldKey) return ['backup.encryption', 'backup.job'];
  if (line.startsWith('pveum passwd ')) return ['security.admins'];
  if (line === l.cephMail) return ['alerts.ceph'];
  if (line === l.notify || like(l.notifyFill) !== null) return ['alerts.target'];
  if (like(l.sshKeys) !== null) return ['security.ssh'];
  const [jobFrom, jobTo] = l.job('\0', '\0').split('\0') as [string, string];
  if (line.startsWith(jobFrom) && line.includes(jobTo)) return ['backup.job'];
  const storage = like(l.storage);
  if (storage === pbs) return ['backup.pbs-connect', 'backup.encryption', 'backup.job'];
  if (storage !== null) return ['storage.'];
  return [];
}

/** The steps the output of a finished script shows as done, in either language. */
export function stepsDoneIn(
  step: ScriptStep,
  output: string,
  /** What the storage of the backup server is called. */
  pbs = PBS_ID,
): string[] {
  const lines = output.split('\n').map((l) => l.replace(/\r$/, ''));
  const done = new Set<string>();
  const open = new Set<string>();
  for (const { engine: e } of Object.values(MESSAGES)) {
    const titles = new Map(parts(e)[step]);
    let now: string[] = [];
    let later = false;
    for (const line of lines) {
      const title = /^== (.+) ==$/.exec(line)?.[1];
      if (title !== undefined) {
        now = titles.get(title) ?? [];
        now.forEach((id) => done.add(id));
      } else if (line === e.clusterScript.msg.later) later = true;
      else if (later) laterSteps(e, line.trim(), pbs).forEach((id) => open.add(id));
      else if (line.startsWith('! ') || isLeftOut(line)) now.forEach((id) => open.add(id));
    }
  }
  for (const part of openIn(output)) WAITS_FOR[part].forEach((id) => open.add(id));
  return [...done].filter((id) => !open.has(id));
}

/** A finished run whose output tells what is done: it changed the server, or had nothing to. */
export const tellsSteps = (r: DeployRun): r is DeployRun & { step: ScriptStep } =>
  r.end !== null &&
  r.result === 'ok' &&
  (r.apply === true || r.nothing === true) &&
  (r.step === 'setup' || r.step === 'cluster' || r.step === 'backup');

/** The check of a read decides these: a script may have left a network untouched, for one. */
const READ_DECIDES = new Set([
  'repos.configure',
  'network.deploy',
  'backup.pbs-connect',
  'storage.zfs-pools',
]);

/**
 * Keys of the plan's steps that are done, by the scripts that ran and by the last read. Given
 * are the steps each run finished (`stepsDoneIn`) and what the read proves (`verifyServers`).
 */
export function provenKeys(
  keys: Iterable<string>,
  passing: string[],
  deployment: Deployment | null,
  finished: ReadonlyMap<number, string[]>,
): string[] {
  const proven = new Set(passing);
  if (deployment) {
    const { runs, servers, cluster } = deployment;
    for (const r of runs)
      for (const id of finished.get(r.n) ?? []) {
        if (READ_DECIDES.has(id)) continue;
        const key = r.step === 'setup' ? nodeStepKey(id, r.server) : id;
        // Names only count once the network that uses them is there.
        if (id === 'network.pinning' && !passing.includes(nodeStepKey('network.deploy', r.server)))
          continue;
        proven.add(key);
      }
    if (cluster !== '' && servers.every((s) => isMember(runs, s.index) === true))
      proven.add('cluster.join');
  }
  return [...keys].filter(
    (k) =>
      proven.has(k) ||
      (proven.has('storage.') && /^storage\.(?!ceph-|zfs-)/.test(k) && !READ_DECIDES.has(k)),
  );
}

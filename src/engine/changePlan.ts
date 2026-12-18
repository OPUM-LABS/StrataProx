import { MESSAGES } from '../i18n/messages.ts';
import type { Locale } from '../i18n/types.ts';
import type { Change, ProjectConfig } from '../model/schema.ts';
import { osdLayout } from './cephCapacity.ts';
import { buildDeploymentPlan, type PlanStep } from './deploymentPlan.ts';
import { planNetwork, type NetworkPlan } from './networkGenerator.ts';
import { allNodes, roleIp, type NodeInfo } from './networkRenderer.ts';

/**
 * Changes to a running cluster (PLAN.md v1.8 item 4). The project holds the target, and
 * `change.before` the cluster as it runs; what differs between the two becomes a plan in
 * three stages: Before (a backup and a healthy cluster), Change (one step per difference)
 * and After (healthy again, checked against the target). Differences StrataProx does not
 * plan yet, such as the network, are listed instead (decision (e) of v1.8).
 */

export type ChangeItem =
  | { kind: 'create-cluster'; host: string }
  | { kind: 'add-server'; host: string; index: number }
  | { kind: 'remove-server'; host: string; index: number }
  | { kind: 'osd'; host: string; index: number; before: number; after: number; same: boolean }
  | { kind: 'upgrade'; from: number; to: number }
  | { kind: 'update'; stepId: string; title: string };

export type UnplannedArea = 'network' | 'storage' | 'clusterName' | 'qdevice' | 'downgrade';

export interface ChangeDiff {
  items: ChangeItem[];
  unplanned: UnplannedArea[];
}

/** Phases whose changed steps are safe to apply on a running cluster, step by step. */
const UPDATE_PHASES = new Set(['ha', 'backup', 'security', 'alerts']);

const isCluster = (c: ProjectConfig) => c.cluster.deployment === 'cluster';
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Storage settings a running cluster would have to change (OSD layouts are their own item). */
function storageShape(c: ProjectConfig) {
  const pool: Record<string, unknown> = { ...c.storage.ceph };
  // Planned data is sizing only; OSD layouts are their own item.
  for (const k of ['nodes', 'osdsPerNode', 'osdSizeTb', 'media', 'plannedDataTb']) delete pool[k];
  // The boot disks matter only to servers still to be installed.
  const { bootDisk: _bootDisk, ...rest } = c.storage;
  void _bootDisk;
  return { ...rest, ceph: pool };
}

/** What a step does: its commands and files (texts aside). */
function stepContent(s: PlanStep) {
  return JSON.stringify([s.commands ?? '', s.files.map((f) => f.code)]);
}

export function diffProjects(before: ProjectConfig, after: ProjectConfig): ChangeDiff {
  const items: ChangeItem[] = [];
  const unplanned: UnplannedArea[] = [];
  const was = allNodes(before);
  const now = allNodes(after);

  if (!same(before.network, after.network)) unplanned.push('network');
  if (!same(storageShape(before), storageShape(after))) unplanned.push('storage');
  if (
    isCluster(before) &&
    isCluster(after) &&
    before.cluster.clusterName !== after.cluster.clusterName
  )
    unplanned.push('clusterName');
  if (before.cluster.qdevice !== after.cluster.qdevice) unplanned.push('qdevice');
  if (after.meta.pveVersion < before.meta.pveVersion) unplanned.push('downgrade');

  if (after.meta.pveVersion > before.meta.pveVersion)
    items.push({ kind: 'upgrade', from: before.meta.pveVersion, to: after.meta.pveVersion });
  if (!isCluster(before) && isCluster(after))
    items.push({ kind: 'create-cluster', host: now[0]!.hostname });
  for (const n of now.slice(was.length))
    items.push({ kind: 'add-server', host: n.hostname, index: n.index });
  for (const n of was.slice(now.length).reverse())
    items.push({ kind: 'remove-server', host: n.hostname, index: n.index });

  if (before.storage.primary === 'ceph' && after.storage.primary === 'ceph') {
    for (const n of now.slice(0, Math.min(was.length, now.length))) {
      const a = osdLayout(before, n.index);
      const b = osdLayout(after, n.index);
      if (same(a, b)) continue;
      items.push({
        kind: 'osd',
        host: n.hostname,
        index: n.index,
        before: a.osdsPerNode,
        after: b.osdsPerNode,
        same: a.osdSizeTb === b.osdSizeTb && a.media === b.media,
      });
    }
  }

  // Steps of the safe phases that do something else in the target.
  const old = new Map(
    buildDeploymentPlan(before, planNetwork(before)).cluster.map((s) => [s.id, stepContent(s)]),
  );
  for (const s of buildDeploymentPlan(after, planNetwork(after)).cluster) {
    if (!UPDATE_PHASES.has(s.phase) || old.get(s.id) === stepContent(s)) continue;
    items.push({ kind: 'update', stepId: s.id, title: s.title });
  }
  return { items, unplanned };
}

export interface ChangePlan extends ChangeDiff {
  before: PlanStep[];
  change: PlanStep[];
  after: PlanStep[];
}

const step = (
  id: string,
  phase: PlanStep['phase'],
  title: string,
  detail: string,
  commands?: string[],
): PlanStep => ({
  id,
  key: id,
  phase,
  title,
  detail,
  ...(commands?.length ? { commands: commands.join('\n') } : {}),
  files: [],
});

function healthCommands(c: ProjectConfig, t: (typeof MESSAGES)['en']['engine']['change']) {
  return [
    ...(isCluster(c) ? [`pvecm status   ${t.before.health.quorum}`] : []),
    ...(c.storage.primary === 'ceph' ? [`ceph -s   ${t.before.health.ceph}`] : []),
    ...(isCluster(c) && c.cluster.haRequired ? [`ha-manager status   ${t.before.health.ha}`] : []),
  ];
}

/** Corosync link options of a server, as in the cluster script. */
function links(plan: NetworkPlan, n: NodeInfo): string {
  const l0 = roleIp(plan, 'corosync0', n);
  const l1 = plan.assignments.some((a) => a.role === 'corosync1')
    ? roleIp(plan, 'corosync1', n)
    : null;
  return `${l0 ? ` --link0 ${l0}` : ''}${l1 ? ` --link1 ${l1}` : ''}`;
}

export function buildChangePlan(
  target: ProjectConfig,
  change: Change,
  locale: Locale = 'en',
): ChangePlan {
  const t = MESSAGES[locale].engine.change;
  const before = change.before;
  const diff = diffProjects(before, target);
  const plan = planNetwork(target);
  const nodes = allNodes(target);
  const first = nodes[0]!;
  const firstIp = roleIp(plan, 'management', first) ?? first.fqdn;
  const ceph = target.storage.primary === 'ceph';
  const repo = target.backup.repository === 'no-subscription' ? 'no-subscription' : 'enterprise';
  const oldSteps = new Map(
    buildDeploymentPlan(before, planNetwork(before), locale).cluster.map((s) => [s.id, s]),
  );
  const targetSteps = new Map(
    buildDeploymentPlan(target, plan, locale).cluster.map((s) => [s.id, s]),
  );

  const beforeSteps = [
    step('change.before.backup', 'validate', t.before.backup.title, t.before.backup.detail, [
      `pvesh get /cluster/backup-info/not-backed-up   ${t.before.backup.notBackedUp}`,
    ]),
    step(
      'change.before.health',
      'validate',
      t.before.health.title,
      t.before.health.detail,
      healthCommands(before, t),
    ),
  ];

  const changeSteps: PlanStep[] = [];
  for (const item of diff.items) {
    switch (item.kind) {
      case 'upgrade':
        changeSteps.push(
          step('change.upgrade', 'repos', t.upgrade.title(item.from, item.to), t.upgrade.detail, [
            `pve${item.from}to${item.to} --full   ${t.upgrade.check}`,
          ]),
        );
        break;
      case 'create-cluster':
        changeSteps.push(
          step(
            'change.create-cluster',
            'cluster',
            t.createCluster.title(target.cluster.clusterName, item.host),
            t.createCluster.detail,
            [`pvecm create ${target.cluster.clusterName}${links(plan, first)}`],
          ),
        );
        break;
      case 'add-server': {
        const n = nodes.find((x) => x.index === item.index)!;
        const layout = osdLayout(target, n.index);
        const monsBefore = Math.min(allNodes(before).length, 3);
        changeSteps.push(
          step(
            `change.add.${item.host}`,
            'cluster',
            t.addServer.title(item.host),
            t.addServer.detail(item.host, first.hostname, ceph),
            [
              `pvecm add ${firstIp}${links(plan, n)}   ${t.addServer.join(first.hostname)}`,
              ...(ceph
                ? [
                    `pveceph install --repository ${repo}`,
                    ...(n.index <= 3 && monsBefore < n.index
                      ? [`pveceph mon create   ${t.addServer.mon}`]
                      : []),
                    `pveceph osd create /dev/<disk>   ${t.addServer.osd(layout.osdsPerNode, `${layout.osdSizeTb} TB`)}`,
                  ]
                : []),
            ],
          ),
        );
        break;
      }
      case 'remove-server': {
        const beforeCeph = before.storage.primary === 'ceph';
        const ha = before.cluster.haRequired;
        const r = t.removeServer;
        changeSteps.push(
          step(
            `change.remove.${item.host}`,
            'cluster',
            r.title(item.host),
            r.detail(item.host, beforeCeph, ha),
            [
              ...(ha
                ? [`ha-manager crm-command node-maintenance enable ${item.host}   ${r.maintenance}`]
                : []),
              r.migrate,
              ...(beforeCeph
                ? [
                    `ceph osd ls-tree ${item.host}   ${r.osdList}`,
                    `ceph osd out <ID> …   ${r.osdOut}`,
                    `ceph -s   ${r.waitHealthy}`,
                    `pveceph stop --service osd.<ID> && pveceph osd destroy <ID>   ${r.osdDestroy}`,
                    ...(item.index <= 3
                      ? [`pveceph mon destroy ${item.host}   ${r.monDestroy}`]
                      : []),
                  ]
                : []),
              r.shutdown(item.host),
              `pvecm delnode ${item.host}`,
              `rm -r /etc/pve/nodes/${item.host}   ${r.cleanup}`,
            ],
          ),
        );
        break;
      }
      case 'osd': {
        const layout = osdLayout(target, item.index);
        const more = item.after - item.before;
        const detail = !item.same
          ? t.osd.replace(item.host)
          : more > 0
            ? t.osd.more(item.host, more, `${layout.osdSizeTb} TB`)
            : t.osd.fewer(item.host, -more);
        const r = t.removeServer;
        changeSteps.push(
          step(
            `change.osd.${item.host}`,
            'storage',
            t.osd.title(item.host),
            detail,
            more > 0 || !item.same
              ? [`pveceph osd create /dev/<disk>   ${t.osd.create}`]
              : [
                  `ceph osd ls-tree ${item.host}   ${r.osdList}`,
                  `ceph osd out <ID>   ${r.osdOut}`,
                  `ceph -s   ${r.waitHealthy}`,
                  `pveceph stop --service osd.<ID> && pveceph osd destroy <ID>   ${r.osdDestroy}`,
                ],
          ),
        );
        break;
      }
      case 'update': {
        const s = targetSteps.get(item.stepId)!;
        const was = (oldSteps.get(item.stepId)?.commands ?? '').split('\n');
        const is = (s.commands ?? '').split('\n');
        const lines = [
          ...is.filter((l) => l.trim() && !was.includes(l)),
          ...was.filter((l) => l.trim() && !is.includes(l)).map((l) => t.update.removed(l)),
        ];
        changeSteps.push({
          ...s,
          commands: lines.length ? lines.join('\n') : undefined,
          id: `change.update.${s.id}`,
          key: `change.update.${s.id}`,
          title: t.update.title(s.title),
          detail: t.update.detail(s.detail),
          scripted: false,
        });
        break;
      }
    }
  }

  const afterSteps = [
    step(
      'change.after.health',
      'validate',
      t.after.health.title,
      t.after.health.detail(nodes.length),
      [
        ...healthCommands(target, t),
        ...(isCluster(target) ? [`pvecm nodes   ${t.after.health.nodes}`] : []),
      ],
    ),
    step('change.after.verify', 'validate', t.after.verify.title, t.after.verify.detail),
    step('change.after.finish', 'validate', t.after.finish.title, t.after.finish.detail),
  ];

  return { ...diff, before: beforeSteps, change: changeSteps, after: afterSteps };
}

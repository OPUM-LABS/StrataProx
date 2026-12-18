import { overfullSwitches, switchPortPlan } from '../../engine/switchPortPlan.ts';
import { oobPlan } from '../../engine/oobPlan.ts';
import { cephCapacity, formatTb } from '../../engine/cephCapacity.ts';
import {
  computeSizing,
  formatGb,
  formatRatio,
  formatShare,
  RAM_TIGHT,
  VCPU_HIGH,
} from '../../engine/computeSizing.ts';
import type { NetworkPlan } from '../../engine/networkGenerator.ts';
import type { Messages } from '../../i18n/index.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import { nodesWithOwnNicNames } from '../../model/nicNames.ts';
import type { ProjectConfig, TrafficRole } from '../../model/schema.ts';
import type { Outcome } from '../ui/Outcomes.tsx';
import {
  dedicatedStorageInEffect,
  fullMeshInEffect,
  inactiveReason,
  jumboInEffect,
} from '../../model/inactive.ts';

const STORAGE_ROLES: ReadonlySet<TrafficRole> = new Set(['storage', 'cephPublic', 'cephCluster']);

/** What each wizard answer leads to, as outcome chips (pure; tested). */
export function stepOutcomes(config: ProjectConfig, plan: NetworkPlan, t: Messages) {
  const o = t.wizard.guide.outcome;
  const d = plan.derived;
  const { cluster, network, storage, backup } = config;

  const servers: Outcome[] = !d.isCluster
    ? [{ tone: 'neutral', text: o.singleServer }]
    : [
        {
          tone: d.toleratedNodeFailures > 0 ? 'good' : 'warn',
          text: o.survives(d.toleratedNodeFailures),
        },
        { tone: 'neutral', text: o.quorum(d.quorum, d.expectedVotes) },
        ...(d.isEvenNodeCount && !d.hasQDevice
          ? [{ tone: 'warn' as const, text: o.needsQdevice }]
          : []),
      ];

  const ha: Outcome[] = !cluster.haRequired
    ? [{ tone: 'neutral', text: o.noHa }]
    : d.isCluster
      ? [{ tone: 'good', text: o.haRestart }]
      : [{ tone: 'warn', text: o.haNeedsCluster }];

  const bonds = plan.links.filter((l) => l.kind === 'bond').length;
  const frontend = plan.bridges[0]?.port;
  const storageLinks = plan.assignments.filter((a) => STORAGE_ROLES.has(a.role)).map((a) => a.link);
  const ports: Outcome[] = [];
  if (d.isCluster) {
    ports.push(
      plan.links.some((l) => l.purposes.includes('corosync'))
        ? { tone: 'good', text: o.corosyncOwn }
        : { tone: 'warn', text: o.corosyncShared },
    );
  }
  if (plan.mesh) ports.push({ tone: 'good', text: o.fullMesh });
  else if (storageLinks.length > 0) {
    ports.push(
      storageLinks.some((l) => l !== frontend)
        ? { tone: 'good', text: o.storageOwn }
        : { tone: 'neutral', text: o.storageShared },
    );
  }

  const switches: Outcome[] = [];
  if (d.isCluster) {
    switches.push(
      network.switch.redundantSwitches
        ? { tone: 'good', text: o.switchRedundant }
        : { tone: 'warn', text: o.switchSingle },
    );
  }
  if (bonds > 0 && !network.switch.lacp8023ad) switches.push({ tone: 'neutral', text: o.noLacp });
  const portPlan = switchPortPlan(config, plan);
  const needed = Math.max(0, ...portPlan.switches.map((s) => s.total));
  if (needed > 0)
    switches.push(
      overfullSwitches(portPlan).length > 0
        ? { tone: 'warn', text: o.switchPortsShort(needed, portPlan.available) }
        : { tone: 'neutral', text: o.switchPorts(needed, portPlan.switches.length) },
    );

  const oobRun = oobPlan(config);
  const oob: Outcome[] =
    oobRun.placement === 'none'
      ? [{ tone: 'warn', text: o.oobNone }]
      : [
          { tone: 'neutral', text: o.oobPorts(oobRun.ports.length) },
          oobRun.placement === 'separate'
            ? { tone: 'good', text: o.oobSeparate }
            : { tone: 'neutral', text: o.oobShared },
        ];

  const primary: Outcome[] = [];
  if (storage.primary === 'ceph') {
    const cap = cephCapacity(config);
    primary.push({ tone: 'good', text: o.cephUsable(t.common.num(formatTb(cap.usableTb))) });
    primary.push({ tone: 'neutral', text: o.cephCopies(cap.size) });
  } else if (storage.primary === 'zfs-replication' && d.isCluster) {
    primary.push({ tone: 'neutral', text: o.replicationCopies });
    if (cluster.haRequired) primary.push({ tone: 'warn', text: o.replicationLoss });
  } else if (storage.primary === 'shared-block' || storage.primary === 'shared-file') {
    primary.push({ tone: 'neutral', text: o.sharedSpof });
  }

  const boot: Outcome[] =
    storage.bootDisk === 'single'
      ? [{ tone: 'warn', text: o.bootSingle }]
      : storage.bootDisk === 'hw-raid'
        ? [
            { tone: 'good', text: o.bootSurvives },
            { tone: 'neutral', text: o.bootMonitor },
          ]
        : [{ tone: 'good', text: o.bootSurvives }];

  const backupOut: Outcome[] =
    backup.solution === 'none'
      ? [{ tone: 'warn', text: o.noBackup }]
      : [
          ...(backup.solution !== 'veeam' ? [{ tone: 'good' as const, text: o.pbsDedup }] : []),
          backup.offsiteCopy
            ? { tone: 'good' as const, text: o.offsite }
            : { tone: 'warn' as const, text: o.noOffsite },
        ];

  return {
    servers,
    ha,
    compute: computeOutcomes(config, t),
    ports,
    switches,
    oob,
    primary,
    boot,
    backup: backupOut,
  };
}

/** Fit of the planned load: RAM in normal operation and with one server down, vCPU ratio. */
function computeOutcomes(config: ProjectConfig, t: Messages): Outcome[] {
  const o = t.wizard.guide.outcome;
  const num = t.common.num;
  const s = computeSizing(config);
  const out: Outcome[] = [];
  if (s.ramUse !== null) {
    const after = s.ha ? s.ramUseAfterFailure : null;
    if (s.ramUse > 1) out.push({ tone: 'warn', text: o.ramNoFit(formatShare(s.ramUse)) });
    else if (after !== null)
      out.push(
        after > 1
          ? { tone: 'warn', text: o.noFitAfterFailure(formatShare(after)) }
          : {
              tone: after > RAM_TIGHT ? 'warn' : 'good',
              text: o.fitsAfterFailure(formatShare(after)),
            },
      );
    else
      out.push({
        tone: s.ramUse > RAM_TIGHT ? 'warn' : 'good',
        text: o.ramFits(formatShare(s.ramUse)),
      });
  }
  const ratio = s.ha ? s.vcpuRatioAfterFailure : s.vcpuRatio;
  if (ratio !== null)
    out.push({
      tone: ratio > VCPU_HIGH ? 'warn' : 'neutral',
      text: o.vcpu(num(formatRatio(ratio))),
    });
  if (config.cluster.compute.ramPerNodeGb > 0)
    out.push({ tone: 'neutral', text: o.reserved(num(formatGb(s.reservedGb))) });
  if (out.length === 0) out.push({ tone: 'neutral', text: o.computeUnknown });
  return out;
}

/** One line per step for the step rail: the result so far, not a description. */
export function railSummaries(
  config: ProjectConfig,
  plan: NetworkPlan,
  t: Messages,
): Record<Exclude<WizardStep, 'servers'>, string> {
  const r = t.wizard.guide.rail;
  const d = plan.derived;
  const { cluster, network, storage, backup } = config;
  const join = (parts: (string | false)[]) => parts.filter(Boolean).join(' · ');
  const bonds = plan.links.filter((l) => l.kind === 'bond').length;
  const boot = { 'zfs-mirror': r.bootMirror, 'hw-raid': r.bootHwRaid, single: r.bootSingle }[
    storage.bootDisk
  ];
  return {
    cluster: join([
      r.servers(d.nodeCount),
      d.isCluster && cluster.haRequired && r.ha,
      d.isCluster && r.survives(d.toleratedNodeFailures),
    ]),
    network: join([
      r.ports(d.totalNics),
      bonds > 0 && t.wizard.guide.outcome.bonds(bonds),
      network.switch.vlan8021q && r.vlans,
    ]),
    storage: join([
      t.common.labels.primaryStorage[storage.primary],
      storage.primary === 'ceph' && r.usable(t.common.num(formatTb(cephCapacity(config).usableTb))),
      storage.primary !== 'ceph' && boot,
    ]),
    backup:
      backup.solution === 'none'
        ? r.noBackup
        : join([t.common.labels.backupSolution[backup.solution], backup.offsiteCopy && r.offsite]),
  };
}

/** The one-line summaries of the folded "Advanced" parts. */
export function advancedSummaries(config: ProjectConfig, t: Messages) {
  const a = t.wizard.guide.advanced;
  const { network, backup } = config;
  const customNames =
    network.nicGroups.some((g) => g.names?.some((n) => n !== '')) ||
    nodesWithOwnNicNames(config).length > 0;
  const features = Object.values(backup.features).filter(Boolean).length;
  return {
    network: a.network([
      customNames ? a.namesCustom : a.namesDefault,
      network.stack === 'sdn' ? a.stackSdn : a.stackLinux,
      ...(jumboInEffect(config) ? [a.jumbo] : []),
    ]),
    storage: fullMeshInEffect(config)
      ? a.storageMesh
      : inactiveReason(config, 'storage.dedicatedStorageNetwork')
        ? a.storageOffNetwork
        : dedicatedStorageInEffect(config)
          ? a.storageDedicated
          : a.storageShared,
    backup: a.backup(
      backup.repository === 'enterprise'
        ? t.wizard.backup.enterpriseLabel
        : t.wizard.backup.noSubLabel,
      features,
    ),
  };
}

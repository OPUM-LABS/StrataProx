// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { inManagement } from '../../model/maintenance.ts';
import { storageWays } from '../../engine/switchFailure.ts';
import { besideStorage, storageSharedOn } from '../../engine/networkUse.ts';
import { MESSAGES } from '../../i18n/messages.ts';
import { planForNode } from '../../engine/networkGenerator.ts';
import { nodesWithOwnPorts } from '../../model/nicNames.ts';
import { switchFaces } from '../../engine/switchFaces.ts';
import { productAway } from '../../model/backupTargets.ts';
import { roomsUsed } from '../../model/rooms.ts';
import { openQuestions, type QuestionId } from '../../engine/confirm.ts';
import { channelsOf } from '../../engine/notifications.ts';
import { rackPlan } from '../../engine/rackPlan.ts';
import { simulateFailure } from '../../engine/failures.ts';
import { isTwoSites, ramSpan } from '../../model/derive.ts';
import { zfsReplication, disksStay } from '../../model/extraStorage.ts';
import { corosyncAlone } from '../../engine/portPlan.ts';
import { overfullSwitches, switchPortPlan } from '../../engine/switchPortPlan.ts';
import { oobPlan } from '../../engine/oobPlan.ts';
import { cephCapacity, formatTb } from '../../engine/cephCapacity.ts';
import { mainSpace, mainStorageLabel } from '../../engine/storageCapacity.ts';
import {
  computeSizing,
  formatGb,
  formatRatio,
  formatShare,
  RAM_TIGHT,
  VCPU_HIGH,
  VCPU_NOTE,
} from '../../engine/computeSizing.ts';
import type { NetworkPlan } from '../../engine/networkGenerator.ts';
import type { Messages } from '../../i18n/index.ts';
import type { WizardStep } from '../../lib/hashNav.ts';
import type { ProjectConfig, TrafficRole } from '../../model/schema.ts';
import { networkSwitches } from '../../model/switches.ts';
import type { Outcome } from '../ui/Outcomes.tsx';
import { backupLabel } from '../../model/labels.ts';

const STORAGE_ROLES: ReadonlySet<TrafficRole> = new Set(['storage', 'cephPublic', 'cephCluster']);

/** The space to plan with, which leaves room for a failure, and all there is. */
export const spaceText = (
  { recommendedTb, usableTb }: { recommendedTb: number; usableTb: number },
  t: Messages,
): string =>
  t.wizard.guide.outcome.space(
    t.common.num(formatTb(recommendedTb)),
    t.common.num(formatTb(usableTb)),
  );

/** What each wizard answer leads to, as outcome chips (pure; tested). */
export function stepOutcomes(
  config: ProjectConfig,
  plan: NetworkPlan,
  t: Messages,
  /** So many guests are chosen for HA; missing = none are known. */
  watched?: number,
) {
  const o = t.wizard.guide.outcome;
  const d = plan.derived;
  const { cluster, network, storage, backup } = config;

  const servers: Outcome[] = !d.isCluster
    ? [{ tone: 'neutral', text: o.singleServer }]
    : [
        {
          tone: d.survives > 0 ? 'good' : 'warn',
          text:
            d.survives === 0 && d.toleratedNodeFailures > 0
              ? o.survivesCephNot
              : o.survives(d.survives),
        },
        { tone: 'neutral', text: o.quorum(d.quorum, d.expectedVotes) },
        ...(d.isEvenNodeCount && !d.hasQDevice
          ? [{ tone: 'warn' as const, text: o.needsQdevice }]
          : []),
      ];

  const ha: Outcome[] = !cluster.haRequired
    ? [{ tone: 'neutral', text: o.noHa }]
    : d.isCluster
      ? [
          disksStay(config)
            ? { tone: 'warn', text: o.haLocal }
            : d.toleratedNodeFailures === 0
              ? { tone: 'warn', text: o.haNoMajority }
              : watched === 0
                ? { tone: 'warn', text: o.haNobody }
                : { tone: 'good', text: o.haRestart },
        ]
      : [{ tone: 'warn', text: o.haNeedsCluster }];

  const bonds = plan.links.filter((l) => l.kind === 'bond').length;
  // On every server, also on one with other ports.
  const plans = [plan, ...nodesWithOwnPorts(config).map((n) => planForNode(config, n, plan))];
  const storageLinks = plan.assignments.filter((a) => STORAGE_ROLES.has(a.role)).map((a) => a.link);
  const apart = plans.every((p) =>
    p.assignments.every((a) => !STORAGE_ROLES.has(a.role) || a.link !== p.bridges[0]?.port),
  );
  const beside = besideStorage(config, plan, t === MESSAGES.de ? 'de' : 'en');
  const sharing = storageSharedOn(config, plan);
  const some = sharing.length > 0 ? ` (${sharing.join(', ')})` : '';
  const ports: Outcome[] = [];
  if (d.isCluster) {
    ports.push(
      plan.links.some((l) => corosyncAlone(plan, l.name))
        ? { tone: 'good', text: o.corosyncOwn }
        : { tone: 'warn', text: o.corosyncShared },
    );
  }
  if (plan.mesh) ports.push({ tone: 'good', text: o.fullMesh });
  else if (storageLinks.length > 0 && storageWays(config, plan).length > 0)
    // On several ports, and not all of them with the VMs: said as the line above it says it.
    ports.push({ tone: 'neutral', text: storageWays(config, plan).map((w) => `${w.roles.map((r) => t.common.labels.trafficRole[r]).join(', ')}: ${w.withVms ? t.engine.summary.values.withVms(w.link) : w.link}`).join('; ') }); // prettier-ignore
  else if (storageLinks.length > 0) {
    ports.push(
      apart
        ? beside.length > 0
          ? { tone: 'neutral', text: `${o.storageBeside(beside.join(', '))}${some}` }
          : { tone: 'good', text: o.storageOwn }
        : { tone: 'neutral', text: `${o.storageShared}${some}` },
    );
  }

  const switches: Outcome[] = [];
  const verdicts = networkSwitches(config).map((index) => simulateFailure(config, plan, { kind: 'switch', index }).verdict); // prettier-ignore
  if (d.isCluster) {
    switches.push(
      network.switch.redundantSwitches
        ? verdicts.includes('outage')
          ? { tone: 'warn', text: o.switchStops }
          : verdicts.includes('partly')
            ? { tone: 'neutral', text: o.switchPartly }
            : { tone: 'good', text: o.switchRedundant }
        : { tone: 'warn', text: o.switchSingle },
    );
  }
  if (bonds > 0 && !network.switch.lacp8023ad) switches.push({ tone: 'neutral', text: o.noLacp });
  const portPlan = switchPortPlan(config, plan);
  // As many as the drawings show: also the cables of devices and between the switches.
  const needed = Math.max(0, ...switchFaces(config, plan, {}, 'en', true).map((f) => f.cables.length)); // prettier-ignore
  if (needed > 0)
    switches.push(
      !config.switchFaces && overfullSwitches(portPlan).length > 0
        ? { tone: 'warn', text: o.switchPortsShort(needed, portPlan.available) }
        : { tone: 'neutral', text: o.switchPorts(needed, portPlan.switches.length) },
    );

  const oobRun = oobPlan(config);
  const oob: Outcome[] =
    oobRun.placement === 'none'
      ? [{ tone: 'warn', text: o.oobNone }]
      : [
          { tone: 'neutral', text: o.oobPorts(oobRun.ports.filter((p) => p.cabled).length) },
          ...(oobRun.placement === 'separate' && (oobRun.on === null || oobRun.on > 1)
            ? // In the network of the management the way there goes over the other switches.
              inManagement(config)
              ? []
              : [{ tone: 'good' as const, text: o.oobSeparate }]
            : [{ tone: 'neutral' as const, text: o.oobShared }]),
        ];

  const primary: Outcome[] = [];
  if (storage.primary === 'ceph') {
    const cap = cephCapacity(config);
    primary.push({ tone: 'neutral', text: o.cephCopies(cap.size) });
  } else if (
    storage.primary === 'zfs-replication' &&
    d.isCluster &&
    zfsReplication(config) === 'yes'
  ) {
    primary.push({ tone: 'neutral', text: o.replicationCopies });
    if (cluster.haRequired) primary.push({ tone: 'warn', text: o.replicationLoss });
  } else if (storage.primary === 'local' || storage.primary === 'zfs-replication') {
    if (d.isCluster) primary.push({ tone: 'warn', text: disksStay(config) ? o.localDown : o.copiesUnknown }); // prettier-ignore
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

  const backupOut: Outcome[] = !d.hasBackup
    ? [{ tone: 'warn', text: o.noBackup }]
    : [
        ...(d.usesPbs ? [{ tone: 'good' as const, text: o.pbsDedup }] : []),
        ...(d.usesOther ? [{ tone: 'neutral' as const, text: o.otherBackup }] : []),
        ...(d.onlyStorage ? [{ tone: 'neutral' as const, text: o.fullCopies }] : []),
        backup.offsiteCopy
          ? config.rooms.offsite === 'building'
            ? { tone: 'neutral' as const, text: o.offsiteBuilding }
            : { tone: 'good' as const, text: o.offsite }
          : d.usesPbs && !d.usesVeeam && backup.pbsPlacement === 'remote'
            ? { tone: 'good' as const, text: o.offsiteRemote }
            : productAway(config)
              ? { tone: 'good' as const, text: o.offsiteRemote }
              : { tone: 'warn' as const, text: o.noOffsite },
      ];

  /** What stands on something nobody confirmed is no good news yet. */
  const open = new Set<QuestionId>(openQuestions(config));
  const known = (list: Outcome[], ...ids: QuestionId[]): Outcome[] =>
    ids.some((id) => open.has(id))
      ? list.map((x) =>
          x.tone === 'good' ? { tone: 'neutral' as const, text: o.assumed(x.text) } : x,
        )
      : list;

  return {
    servers,
    ha,
    guestRoom: guestRoomOutcomes(config, t),
    load: loadOutcomes(config, t),
    ports,
    switches: known(switches, 'switches'),
    oob: known(oob, 'oob'),
    primary,
    boot: known(boot, 'bootDisk'),
    backup: known(backupOut, 'backupPlace', 'offsite'),
  };
}

/** What the hardware leaves for guests, whatever the load (with HA, with one server down). */
function guestRoomOutcomes(config: ProjectConfig, t: Messages): Outcome[] {
  const o = t.wizard.guide.outcome;
  const num = t.common.num;
  const s = computeSizing(config);
  const { ramGb, vcpus } = s.guestRoom;
  if (ramGb === null && vcpus === null) return [{ tone: 'neutral', text: o.roomUnknown }];
  return [
    ramGb !== null && {
      tone: ramGb > 0 ? ('good' as const) : ('warn' as const),
      text: o.roomRam(num(formatGb(ramGb)), s.ha),
    },
    vcpus !== null && { tone: 'good' as const, text: o.roomVcpu(vcpus, VCPU_NOTE, s.ha) },
    ramGb !== null && { tone: 'neutral' as const, text: o.reserved(num(formatGb(s.reservedGb))) },
  ].filter((x) => x !== false);
}

/** Fit of the planned load: RAM in normal operation and with one server down, vCPU ratio. */
function loadOutcomes(config: ProjectConfig, t: Messages): Outcome[] {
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
  return out;
}

/** One line per step for the step rail: the result so far, not a description. */
export function railSummaries(
  config: ProjectConfig,
  plan: NetworkPlan,
  t: Messages,
): Record<WizardStep, string> {
  const r = t.wizard.guide.rail;
  const d = plan.derived;
  const { cluster, network, storage, backup } = config;
  const { socketsPerNode, coresPerSocket, ramPerNodeGb } = cluster.compute;
  const join = (parts: (string | false)[]) => parts.filter(Boolean).join(' · ');
  const bonds = plan.links.filter((l) => l.kind === 'bond').length;
  const space = mainSpace(config);
  const boot = { 'zfs-mirror': r.bootMirror, 'hw-raid': r.bootHwRaid, single: r.bootSingle }[
    storage.bootDisk
  ];
  return {
    servers: join([r.servers(d.nodeCount), d.isCluster && r.survives(d.survives)]),
    cluster: join([
      d.isCluster && (cluster.haRequired ? r.ha : r.noHa),
      coresPerSocket > 0 && ramPerNodeGb > 0
        ? t.wizard.guide.summary.compute(socketsPerNode, coresPerSocket, ramSpan(config))
        : r.hardwareOpen,
    ]),
    network: join([
      r.ports(d.totalNics),
      bonds > 0 && t.wizard.guide.outcome.bonds(bonds),
      network.switch.vlan8021q && r.vlans,
    ]),
    storage: join([
      mainStorageLabel(config, t),
      space !== null && spaceText(space, t),
      space === null && boot,
    ]),
    backup: !d.hasBackup
      ? r.noBackup
      : join([
          backupLabel(config, t.common.labels.backupSolution),
          backup.offsiteCopy && r.offsite,
        ]),
    rooms: join([
      isTwoSites(config) ? r.twoRooms : roomsUsed(config) > 1 ? r.rooms(roomsUsed(config)) : r.oneRoom, // prettier-ignore
      config.racks !== undefined &&
        config.racks.use !== 'none' &&
        r.racks(rackPlan(config)!.racks.length),
      config.power.ups !== 'none' ? r.ups : r.noUps,
    ]),
    operations: join([
      channelsOf(config)
        .map((c) => t.wizard.backup.channels[c].label)
        .join(' + ') || t.wizard.backup.channels.none.label,
      r.admins(config.security.admins.length),
    ]),
  };
}

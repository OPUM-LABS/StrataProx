// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { maintenanceMoves } from './maintenanceMove.ts';
import { allNodes } from './networkRenderer.ts';
import { upsForServers } from '../model/ups.ts';
import { plannedJobs, storageTargets, usesPbs } from '../model/backupTargets.ts';
import { passthroughServers } from '../model/hardware.ts';
import { failureMail, goneTargets } from './notifications.ts';
import { ssdClasses } from './ssdWear.ts';
import type { ProjectConfig } from '../model/schema.ts';
import { pbsSpace } from '../model/pbsNamespace.ts';
import {
  backupRoom,
  derive,
  pbsStore,
  managerRoom,
  qdeviceRoom,
  storageRoom,
  switchRoom,
} from '../model/derive.ts';
import { hasCeph } from '../model/extraStorage.ts';
import { sendsMetrics } from './monitoring.ts';
import { osdLayout } from './cephCapacity.ts';
import { timeServers } from './timeServers.ts';
import { planNetwork } from './networkGenerator.ts';
import { switchPortPlan } from './switchPortPlan.ts';
import { networkSwitches } from '../model/switches.ts';
import { backupSwitches, qdeviceSwitches, storageSwitches, switchCount } from './switchFailure.ts';

/** Servers (1-based) that hear from no UPS any more, while others still do. */
export function withoutUps(before: ProjectConfig, after: ProjectConfig): number[] {
  const on = (c: ProjectConfig) => new Set(upsForServers(c).flatMap((r) => r.servers));
  const now = on(after);
  const left = allNodes(after).map((n) => n.index);
  return [...on(before)].filter((n) => !now.has(n) && left.includes(n));
}

/** The same datastore, another part of it: only new backups go there, everything else stays. */
export const movesInDatastore = (before: ProjectConfig, after: ProjectConfig): boolean =>
  usesPbs(before) &&
  usesPbs(after) &&
  before.backup.pbsAddress === after.backup.pbsAddress &&
  pbsStore(before) === pbsStore(after) &&
  pbsSpace(before) !== pbsSpace(after);

/**
 * The target as its steps are compared with the cluster: that one keeps its token and its jobs on
 * the backup server, so a step of its own makes the namespace and sends the backups there.
 */
export function withOldNamespace(before: ProjectConfig, after: ProjectConfig): ProjectConfig {
  if (!movesInDatastore(before, after)) return after;
  const backup = { ...after.backup };
  delete backup.pbsNamespace;
  const { pbsNamespace } = before.backup;
  return { ...after, backup: { ...backup, ...(pbsNamespace ? { pbsNamespace } : {}) } };
}

/**
 * Settings that differ between a running cluster and its target outside the network and the
 * storage. A step that changes or is new in the target is found by comparing the deployment
 * plans (changePlan.ts); here are the ones a comparison cannot turn into a step: something
 * switched off has no step in the target, and some settings are set on every server.
 */
export type SettingArea =
  | 'haOff'
  | 'repository'
  | 'timeOn'
  | 'timeOff'
  | 'lldpOn'
  | 'lldpOff'
  | 'gpuOn'
  | 'gpuOff'
  | 'nestedOn'
  | 'nestedOff'
  | 'alertsOff'
  | 'alertsFewer'
  | 'cephAlertsOff'
  | 'maintenanceNet'
  | 'pbsOff'
  | 'storageJobsOff'
  | 'veeamOff'
  | 'otherBackupOff'
  | 'offsiteOff'
  | 'encryptionOff'
  | 'pbsNamespace'
  | 'monitoringOff'
  | 'managerOff'
  | 'upsOff'
  | 'upsRoomOff'
  | 'sshOff'
  | 'syslogOff'
  | 'acmeOff'
  | 'certificateOff';

/** Differences that are work on the hardware or a new installation: named, not planned. */
export type UnplannedSetting =
  | 'bootDisk'
  | 'ssdClass'
  | 'osdEncryption'
  | 'oob'
  | 'pbsPlacement'
  | 'hostUplinks'
  | 'serverUplinks'
  | 'switchCount'
  | 'storageAddress'
  | 'rooms'
  | 'cephExtra';

const usesSharedStorage = (c: ProjectConfig) =>
  c.storage.primary === 'shared-block' || c.storage.primary === 'shared-file';

/** The servers that were there before and get a card for passthrough, or lose theirs. */
export function cardChange(
  before: ProjectConfig,
  after: ProjectConfig,
): { on: number[]; off: number[] } {
  const kept = Math.min(derive(before).nodeCount, derive(after).nodeCount);
  const was = passthroughServers(before).filter((n) => n <= kept);
  const now = passthroughServers(after).filter((n) => n <= kept);
  return { on: now.filter((n) => !was.includes(n)), off: was.filter((n) => !now.includes(n)) };
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function diffSettings(
  before: ProjectConfig,
  after: ProjectConfig,
): { changes: SettingArea[]; unplanned: UnplannedSetting[] } {
  const was = derive(before);
  const now = derive(after);
  const b = before.backup;
  const a = after.backup;
  const changes: SettingArea[] = [];
  const unplanned: UnplannedSetting[] = [];

  if (was.isCluster && now.isCluster && before.cluster.haRequired && !after.cluster.haRequired)
    changes.push('haOff');
  // An upgrade writes the target's repositories itself.
  if (b.repository !== a.repository && before.meta.pveVersion === after.meta.pveVersion)
    changes.push('repository');
  const cards = cardChange(before, after);
  if (cards.on.length > 0) changes.push('gpuOn');
  if (cards.off.length > 0) changes.push('gpuOff');
  if (!same(timeServers(before), timeServers(after)))
    changes.push(timeServers(after).length > 0 ? 'timeOn' : 'timeOff');
  if (!before.network.lldp !== !after.network.lldp)
    changes.push(after.network.lldp ? 'lldpOn' : 'lldpOff');
  if (b.features.nestedVirt !== a.features.nestedVirt)
    changes.push(a.features.nestedVirt ? 'nestedOn' : 'nestedOff');

  const mail = (c: ProjectConfig) => hasCeph(c) && failureMail(c) !== undefined;
  if (before.notifications.channel !== 'none' && after.notifications.channel === 'none')
    changes.push('alertsOff');
  else if (goneTargets(before, after).length > 0) changes.push('alertsFewer');
  if (mail(before) && hasCeph(after) && !mail(after)) changes.push('cephAlertsOff');

  if (was.usesPbs && !now.usesPbs) changes.push('pbsOff');
  // With other jobs left, the step of the jobs says which ones go.
  if (storageTargets(before).length > 0 && plannedJobs(after).length === 0 && !was.usesPbs)
    changes.push('storageJobsOff');
  if (was.usesVeeam && !now.usesVeeam) changes.push('veeamOff');
  if (was.usesOther && !now.usesOther) changes.push('otherBackupOff');
  if (was.hasBackup && now.hasBackup && b.offsiteCopy && !a.offsiteCopy) changes.push('offsiteOff');
  if (was.usesPbs && now.usesPbs && b.encrypt && !a.encrypt) changes.push('encryptionOff');
  if (movesInDatastore(before, after)) changes.push('pbsNamespace');

  // Sending figures is replaced by its step; only a way that is no longer used is removed.
  const watched = before.monitoring.system;
  const watch = after.monitoring.system;
  if (watched !== 'none' && (watch === 'none' || sendsMetrics(before) !== sendsMetrics(after)))
    changes.push('monitoringOff');
  if (before.manager && !after.manager) changes.push('managerOff');
  if (before.power.ups !== 'none' && after.power.ups === 'none') changes.push('upsOff');
  else if (withoutUps(before, after).length > 0) changes.push('upsRoomOff');

  const had = before.security;
  const sec = after.security;
  if (had.sshKeysOnly && !sec.sshKeysOnly) changes.push('sshOff');
  if (had.syslogServer && !sec.syslogServer) changes.push('syslogOff');
  // Otherwise the renewal would put the old certificate back.
  if (had.certificate === 'acme' && sec.certificate !== 'acme') changes.push('acmeOff');
  if (had.certificate !== 'self-signed' && sec.certificate === 'self-signed')
    changes.push('certificateOff');
  if (hasCeph(before) && hasCeph(after) && had.osdEncryption !== sec.osdEncryption)
    unplanned.push('osdEncryption');

  // With new servers the choice may be meant for them alone; they are installed with it.
  if (before.storage.bootDisk !== after.storage.bootDisk && now.nodeCount <= was.nodeCount)
    unplanned.push('bootDisk');
  // From not known to known is no work; from one class to the other means new disks.
  const ssd = [ssdClasses(before), ssdClasses(after)] as const;
  if ((['data', 'boot'] as const).some((k) => ssd[0][k] && ssd[1][k] && ssd[0][k] !== ssd[1][k]))
    unplanned.push('ssdClass');
  // Where it is plugged in is a matter of cables; into which network, one of steps (round 32).
  const plugged = (c: ProjectConfig) => [
    c.network.oob.placement,
    c.network.oob.on ?? null,
    networkSwitches(c).length,
  ];
  if (!same(plugged(before), plugged(after))) unplanned.push('oob');
  if (maintenanceMoves(before, after).length > 0) changes.push('maintenanceNet');
  if (was.usesPbs && now.usesPbs && b.pbsPlacement !== a.pbsPlacement)
    unplanned.push('pbsPlacement');

  // The cables of the devices beside the servers; a second switch is a change to the ports.
  if (switchCount(before) === switchCount(after)) {
    // Which one of the first two it is makes no difference to anything.
    const ways = (at: number[]) => at.map((i) => (i < 2 ? 0 : i)).join();
    const uplinks = (c: ProjectConfig) => ({
      qdevice: ways(qdeviceSwitches(c)),
      pbs: derive(c).usesPbs && ways(backupSwitches(c, 'pbs')),
      veeam: derive(c).usesVeeam && ways(backupSwitches(c, 'veeam')),
      storage: usesSharedStorage(c) && ways(storageSwitches(c)),
      // How many ports they have, and which work together.
      ports: JSON.stringify(c.network.devicePorts ?? {}),
    });
    const u = uplinks(before);
    const v = uplinks(after);
    const kept = {
      qdevice: before.cluster.qdevice === after.cluster.qdevice,
      pbs: was.usesPbs && now.usesPbs && b.pbsPlacement === a.pbsPlacement,
      veeam: was.usesVeeam && now.usesVeeam,
      storage: before.storage.primary === after.storage.primary,
      ports: true,
    };
    if ((Object.keys(kept) as (keyof typeof kept)[]).some((k) => kept[k] && u[k] !== v[k]))
      unplanned.push('hostUplinks');
    // Which switch each port of a server goes to; another port of the same switch is no work.
    const goesTo = (c: ProjectConfig) =>
      new Map(
        switchPortPlan(c, planNetwork(c)).switches.flatMap((s) =>
          s.rows.map((r) => [r.key, s.letter] as const),
        ),
      );
    const there = goesTo(before);
    const elsewhere = ([key, sw]: [string, string]) => there.has(key) && there.get(key) !== sw;
    if (was.nodeCount === now.nodeCount && [...goesTo(after)].some(elsewhere))
      unplanned.push('serverUplinks');
  } else unplanned.push('switchCount');

  if (
    usesSharedStorage(before) &&
    before.storage.primary === after.storage.primary &&
    before.storage.sharedBlockProtocol === after.storage.sharedBlockProtocol &&
    before.storage.sharedFileProtocol === after.storage.sharedFileProtocol &&
    before.storage.sharedAddresses.some(
      (x, i) => x && after.storage.sharedAddresses[i] && x !== after.storage.sharedAddresses[i],
    )
  )
    unplanned.push('storageAddress');
  // A further storage with another address.
  else if (
    before.storage.extra.some((e) => {
      const now = after.storage.extra.find((x) => x.id === e.id);
      return now && e.addresses.some((x, i) => x && now.addresses[i] && x !== now.addresses[i]);
    })
  )
    unplanned.push('storageAddress');

  // Devices that stand in another room; the servers' moves are planned (sites).
  const places = (c: ProjectConfig) => ({
    switches: networkSwitches(c)
      .map((i) => switchRoom(c, i))
      .join(),
    storage: usesSharedStorage(c) ? storageRoom(c) : null,
    backup: derive(c).hasBackup ? backupRoom(c) : null,
    qdevice: derive(c).hasQDevice ? qdeviceRoom(c) : null,
    manager: managerRoom(c),
  });
  const p = places(before);
  const q = places(after);
  if (
    (p.switches.length === q.switches.length && p.switches !== q.switches) ||
    (['storage', 'backup', 'qdevice', 'manager'] as const).some(
      (k) => p[k] && q[k] && p[k] !== q[k],
    )
  )
    unplanned.push('rooms');

  // Ceph next to another main storage: its copies and disks are not planned.
  const extraCeph = (c: ProjectConfig) => c.storage.primary !== 'ceph' && hasCeph(c);
  if (extraCeph(before) && extraCeph(after)) {
    const kept = Math.min(was.nodeCount, now.nodeCount);
    const layouts = (c: ProjectConfig) =>
      Array.from({ length: kept }, (_, i) => osdLayout(c, i + 1));
    if (
      before.storage.ceph.replicas !== after.storage.ceph.replicas ||
      !same(layouts(before), layouts(after))
    )
      unplanned.push('cephExtra');
  }
  return { changes, unplanned };
}

// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { isOpenWarning } from './designCheck.ts';
import { openGateways } from './addressPlan.ts';
import { asksBootSsd, asksDataSsd, ssdClasses } from './ssdWear.ts';
import { jackOpen } from '../model/jacks.ts';
import { cableRuns } from './cables.ts';
import { asOneOpen, isExampleNetwork, laterId } from './haveAnswers.ts';
import { channelsOf, targetsOf } from './notifications.ts';
import type { Messages } from '../i18n/messages.ts';
import type { Finding } from './rules/types.ts';
import { stepOfField } from '../lib/designSteps.ts';
import type { WizardStep } from '../lib/routes.ts';
import { createDefaultConfig } from '../model/defaults.ts';
import { isHomelab } from '../model/derive.ts';
import { planNetwork } from './networkGenerator.ts';
import { roomLinks } from './roomLinks.ts';
import type { ProjectConfig } from '../model/schema.ts';

/** What a step still needs: an open finding, an answer that is missing, or one to confirm. */
export type OpenItem =
  | { kind: 'finding'; step: WizardStep; severity: 'critical' | 'warning'; finding: Finding }
  | { kind: 'missing'; step: WizardStep; id: MissingId; field: string }
  /** Still what a new project starts with, though it hardly ever fits. */
  | {
      kind: 'confirm';
      step: WizardStep;
      id: ConfirmId;
      field: string;
      /** Somebody does not know it yet: the step is left in peace, the deployment plan still asks. */
      later?: true;
    };
export type ConfirmId =
  'jacks' | 'asOne' | 'addresses' | 'dns' | 'disks' | 'ports' | 'rack' | 'vms';
export type MissingId =
  | 'inventory'
  | 'hardware'
  | 'mailto'
  | 'gotify'
  | 'subscription'
  | 'backupAddress'
  | 'roomLink'
  | 'ssdClass'
  | 'bootClass'
  | 'vmGateway'
  | 'roomDistance';

const EXAMPLE_CONFIG = createDefaultConfig(new Date(0));
const EXAMPLE = EXAMPLE_CONFIG.network.addressing;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The disks of the VMs are still those a new project starts with: nobody bought them. */
function exampleDisks({ storage }: ProjectConfig): string | null {
  const example = EXAMPLE_CONFIG.storage;
  if (storage.primary === 'ceph')
    return same(storage.ceph, example.ceph) ? 'storage.ceph.osdsPerNode' : null;
  if (storage.primary === 'zfs-replication' && storage.zfs.place === 'own')
    return same(storage.zfs, example.zfs) ? 'storage.zfs.disksPerNode' : null;
  return null;
}

const RANK = { critical: 0, missing: 1, warning: 2, confirm: 3 };
const rank = (i: OpenItem) => RANK[i.kind === 'finding' ? i.severity : i.kind];

/** Nobody has said yet whether a production cluster gets a subscription; none is an answer too. */
export const subscriptionOpen = (config: ProjectConfig): boolean =>
  !config.meta.running &&
  !isHomelab(config) &&
  config.backup.repository === 'no-subscription' &&
  !config.meta.confirmed?.includes('subscription');

/** Whether there is a rack decides about rails, power cables and strips: nobody has said it. */
export const rackOpen = (config: ProjectConfig): boolean =>
  config.racks === undefined &&
  // Whoever has the servers already orders no rails for them.
  config.meta.mode === 'new' &&
  !config.meta.running &&
  !isHomelab(config) &&
  !config.meta.confirmed?.includes('rack');

/** Nobody has said which VMs are to run, so nobody knows whether the servers are large enough. */
export const vmsOpen = (config: ProjectConfig): boolean =>
  !config.meta.running && config.meta.mode === 'new' && !config.cluster.compute.plannedRamGb;

/** All that is open in the design, the most important first (pure; tested). */
export function openItems(
  config: ProjectConfig,
  findings: readonly Finding[],
  /** Servers read with the collector. */
  read: number,
): OpenItem[] {
  const { meta, cluster, network, notifications, install } = config;
  const channels = channelsOf(config);
  const out: OpenItem[] = [];
  for (const f of findings)
    if (isOpenWarning(f) && !f.live)
      out.push({
        ...{ kind: 'finding', severity: f.severity, finding: f },
        step: stepOfField(f.step, f.field),
      });
  const count = cluster.deployment === 'cluster' ? cluster.nodeCount : 1;
  // Without Proxmox VE there is nothing to read them with yet.
  if (meta.mode === 'existing' && install.done && !meta.running && read < count)
    out.push({ kind: 'missing', step: 'servers', id: 'inventory', field: 'inventory' });
  const { coresPerSocket, ramPerNodeGb } = cluster.compute;
  if (!coresPerSocket || !ramPerNodeGb)
    out.push({
      ...{ kind: 'missing', step: 'cluster', id: 'hardware' },
      field: `cluster.compute.${coresPerSocket ? 'ramPerNodeGb' : 'coresPerSocket'}`,
    });
  if (subscriptionOpen(config))
    out.push({
      ...{ kind: 'missing', step: 'cluster', id: 'subscription' },
      field: 'backup.repository',
    });
  // Without it nobody can set it up along with the cluster, and one learns it too late.
  const { solution, pbsPlacement, pbsAddress } = config.backup;
  if (!meta.running && solution.includes('pbs') && pbsPlacement !== 'vm' && !pbsAddress)
    out.push({
      ...{ kind: 'missing', step: 'backup', id: 'backupAddress' },
      field: 'backup.pbsAddress',
    });
  // Between two buildings it is the part nobody can add on the day.
  if (!meta.running && !config.rooms.between)
    if (roomLinks(config, planNetwork(config))?.lines.length)
      out.push({
        ...{ kind: 'missing', step: 'rooms', id: 'roomLink' },
        field: 'rooms.between',
      });
  if (!meta.running && !config.rooms.distanceM) {
    const plan = planNetwork(config);
    if (
      roomLinks(config, plan)?.lines.length &&
      cableRuns(config, plan).some((r) => r.cable.lengthM === 0)
    )
      out.push({
        ...{ kind: 'missing', step: 'rooms', id: 'roomDistance' },
        field: 'rooms.distanceM',
      });
  }
  if (targetsOf(config).some((t) => t.kind === 'smtp' && t.to.length === 0))
    out.push({ kind: 'missing', step: 'operations', id: 'mailto', field: 'notifications.mailto' });
  if (channels.includes('gotify') && !notifications.gotifyUrl && !meta.running)
    out.push({ kind: 'missing', step: 'operations', id: 'gotify', field: 'notifications.gotifyUrl' }); // prettier-ignore
  const { dnsServer, vlans } = network.addressing;
  if (!meta.running && !meta.confirmed?.includes('addresses') && isExampleNetwork(config))
    out.push({
      ...{ kind: 'confirm', step: 'network', id: 'addresses', field: 'network.have.addresses' },
      ...(meta.confirmed?.includes(laterId('addresses')) && { later: true as const }),
    });
  // The addresses were changed, and this one was left behind.
  else if (
    !meta.running &&
    !meta.confirmed?.includes('dns') &&
    dnsServer === EXAMPLE.dnsServer &&
    vlans.management.subnet !== EXAMPLE.vlans.management.subnet
  )
    out.push({
      ...{ kind: 'confirm', step: 'network', id: 'dns' },
      field: 'network.addressing.dnsServer',
    });
  // A cable for the wrong socket is bought for nothing, and so is a switch that cannot do it.
  if (read === 0 && jackOpen(config))
    out.push({
      ...{ kind: 'confirm', step: 'network', id: 'jacks', field: 'network.have' },
      ...(meta.confirmed?.includes(laterId('jacks')) && { later: true as const }),
    });
  if (read === 0 && asOneOpen(config))
    out.push({
      ...{ kind: 'confirm', step: 'network', id: 'asOne', field: 'network.have.asOne' },
      ...(meta.confirmed?.includes(laterId('asOne')) && { later: true as const }),
    });
  // Without it the firewall can be set up for everything but the network of the VMs.
  if (openGateways(config).length > 0)
    out.push({ kind: 'missing', step: 'network', id: 'vmGateway', field: 'network.sdn.vnets' });
  // What nobody has looked at is no answer; servers that were read have told it.
  if (!meta.running && read === 0) {
    const disks = exampleDisks(config);
    // For Ceph and ZFS the cheap ones are the wrong ones: whoever orders has to know it.
    if (
      (!disks || meta.confirmed?.includes('disks')) &&
      asksDataSsd(config) &&
      !ssdClasses(config).data &&
      !isHomelab(config)
    )
      // prettier-ignore
      out.push({ kind: 'missing', step: 'storage', id: 'ssdClass', field: 'storage.dataSsd' });
    else if (
      asksBootSsd(config) &&
      !ssdClasses(config).boot &&
      !isHomelab(config) &&
      config.storage.bootDiskGb > 0
    )
      // prettier-ignore
      out.push({ kind: 'missing', step: 'storage', id: 'bootClass', field: 'storage.bootSsd' });
    if (disks && !meta.confirmed?.includes('disks'))
      out.push({ kind: 'confirm', step: 'storage', id: 'disks', field: disks });
    if (
      !meta.confirmed?.includes('ports') &&
      same(network.nicGroups, EXAMPLE_CONFIG.network.nicGroups)
    )
      out.push({ kind: 'confirm', step: 'network', id: 'ports', field: 'network.nicGroups' });
  }
  // Without them nobody knows whether the servers are large enough.
  if (
    !meta.running &&
    read === 0 &&
    !cluster.compute.plannedRamGb &&
    !meta.confirmed?.includes('vms')
  )
    // prettier-ignore
    out.push({ kind: 'confirm', step: 'cluster', id: 'vms', field: 'cluster.compute.loadFrom' });
  // Last: it only decides what is ordered.
  if (rackOpen(config))
    out.push({ kind: 'confirm', step: 'rooms', id: 'rack', field: 'racks.use' });
  const sorted = out.sort((a, b) => rank(a) - rank(b));
  // How large the servers have to be follows from what is to run on them.
  const vms = sorted.find((i) => i.kind === 'confirm' && i.id === 'vms');
  const at = sorted.findIndex((i) => i.kind === 'missing' && i.id === 'hardware');
  if (!vms || at < 0 || meta.mode !== 'new') return sorted;
  const rest = sorted.filter((i) => i !== vms);
  return [...rest.slice(0, at), vms, ...rest.slice(at)];
}

/** What is open, in words. */
export function openItemText(item: OpenItem, t: Messages): { title: string; text?: string } {
  const s = t.wizard.guide.status;
  if (item.kind === 'finding') return { title: item.finding.title };
  return item.kind === 'missing' ? s.missing[item.id] : s.confirm[item.id];
}

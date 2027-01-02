// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { ProjectConfig } from '../model/schema.ts';
import { guestsDataTb } from './storageCapacity.ts';

/**
 * Moving the VMs from VMware with the importer of Proxmox VE, or from Hyper-V by exporting
 * them and importing their disks. Limits and order follow the Proxmox wiki, “Migrate to
 * Proxmox VE” and “Advanced Migration Techniques” (read 2026-12-20).
 */

/** ID of the ESXi host as a storage in Proxmox VE. */
export const ESXI_STORAGE = 'esxi1';
/** ID of the share with the VMs exported from Hyper-V, and where Proxmox VE mounts it. */
export const HYPERV_STORAGE = 'hyperv1';
export const HYPERV_SHARE = 'pve-export';
/** Disks imported at the same time, at most: more can run into ESXi's connection limit. */
export const MAX_DISKS = 4;

export const MIGRATION_LINK_GBPS = { '1G': 1, '10G': 10, '25G': 25 } as const;

/** Names of the sources, the same in every language. */
export const SOURCE_NAME = { none: '', vmware: 'VMware', hyperv: 'Hyper-V' } as const;

export const migrates = (config: ProjectConfig): boolean => config.migration.source !== 'none';
export const fromVmware = (config: ProjectConfig): boolean => config.migration.source === 'vmware';
export const fromHyperv = (config: ProjectConfig): boolean => config.migration.source === 'hyperv';

/** The data that move: of the VMs on the list, else what the design reckons with. */
export const migrationTb = (config: ProjectConfig): number | null =>
  config.migration.gb
    ? Math.round((config.migration.gb * 2 ** 30) / 1e9) / 1000
    : guestsDataTb(config);

/**
 * What to reckon with: disks, the old hosts and the import itself leave a quarter to a half of the
 * line. A rule of thumb; the first VM shows how it is.
 */
export function likelyHours(config: ProjectConfig): [number, number] | null {
  const least = leastHours(config);
  if (least === null) return null;
  // From Hyper-V it is copied twice: exported there, imported here.
  const all = least * (fromHyperv(config) ? 2 : 1);
  return [Math.max(1, Math.round(all * 2)), Math.max(2, Math.round(all * 4))];
}

/**
 * Hours the data needs over the line at its full speed, or null without a data size. Disks
 * and the old host are usually slower, so this is the least to expect, not an estimate.
 */
export function leastHours(config: ProjectConfig): number | null {
  const tb = migrationTb(config);
  if (tb === null) return null;
  return (tb * 8000) / MIGRATION_LINK_GBPS[config.migration.link] / 3600;
}

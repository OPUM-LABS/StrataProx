import type { ProjectConfig } from '../model/schema.ts';
import { plannedDataTb } from './storageCapacity.ts';

/**
 * Moving the VMs from VMware with the importer of Proxmox VE. Limits and order follow the
 * Proxmox wiki, “Migrate to Proxmox VE” (read 2026-12-19).
 */

/** ID of the ESXi host as a storage in Proxmox VE. */
export const ESXI_STORAGE = 'esxi1';
/** Disks imported at the same time, at most: more can run into ESXi's connection limit. */
export const MAX_DISKS = 4;

export const MIGRATION_LINK_GBPS = { '1G': 1, '10G': 10, '25G': 25 } as const;

export const migrates = (config: ProjectConfig): boolean => config.migration.source === 'vmware';

/**
 * Hours the data needs over the line at its full speed, or null without a data size. Disks
 * and the ESXi host are usually slower, so this is the least to expect, not an estimate.
 */
export function leastHours(config: ProjectConfig): number | null {
  const tb = plannedDataTb(config);
  if (tb === null) return null;
  return (tb * 8000) / MIGRATION_LINK_GBPS[config.migration.link] / 3600;
}

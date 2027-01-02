// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import { allCompute, derive } from './derive.ts';
import type { ProjectConfig, WindowsConfig } from './schema.ts';

/**
 * Core licences for the Windows Server VMs. Rules from Microsoft's guides “Windows Server
 * 2025” and “Licensing Microsoft server products for use in virtual environments” and the
 * Product Terms, read 2026-12-20:
 * - by physical cores: every core, at least 8 per CPU and 16 per server. Standard then covers
 *   two VMs on that server, and two more each time all cores are licensed again; Datacenter
 *   covers any number. Each server a VM can move to must be licensed for its peak.
 * - by VM: its virtual cores, at least 8 per VM and 16 per customer; only with a subscription
 *   or Software Assurance. These licences may move with the VM inside the cluster.
 */
export const WINDOWS_GUIDE_URL = 'https://www.microsoft.com/licensing/guidance/Windows-Server-2025';
export const WINDOWS_VIRTUAL_URL =
  'https://www.microsoft.com/licensing/guidance/Server_Virtualization';

export const VMS_PER_SET = 2;
/** KMS activates servers once this many have asked. */
export const KMS_MIN_SERVERS = 5;
/**
 * US list prices for 16 cores, in USD (microsoft.com/windows-server/pricing, read
 * 2026-12-20): only to tell from how many VMs on Datacenter is cheaper.
 */
const LIST_PRICE = { standard: 1176, datacenter: 6771 } as const;
/** From this many VMs on one server on, Datacenter is cheaper than Standard by list price. */
export const DATACENTER_FROM =
  Math.floor(LIST_PRICE.datacenter / LIST_PRICE.standard) * VMS_PER_SET + 1;

export const licensedByVm = (w: WindowsConfig): boolean =>
  w.channel === 'subscription' && w.basis === 'vms';

export interface WindowsLicensing {
  byVm: boolean;
  servers: number;
  /** Cores to license per server (`16/24/32` when they differ); null = not entered. */
  cores: string | null;
  /** Windows VMs each server is licensed for. */
  perServer: number;
  /** How often the cores of a server are licensed: 1 with Datacenter. */
  sets: number;
  /** Core licences in all; null while the cores are unknown. */
  total: number | null;
  cheaper: WindowsConfig['edition'];
}

/** Null without Windows Server VMs. */
export function windowsLicensing(config: ProjectConfig): WindowsLicensing | null {
  const w = config.windows;
  if (w.vms === 0) return null;
  const servers = derive(config).nodeCount;
  if (licensedByVm(w))
    return {
      byVm: true,
      servers,
      cores: null,
      perServer: w.vms,
      sets: 1,
      total: Math.max(16, w.vms * Math.max(8, w.vcpusPerVm)),
      cheaper: 'standard',
    };
  const compute = allCompute(config);
  const each = compute.map((c) => Math.max(16, c.socketsPerNode * Math.max(8, c.coresPerSocket)));
  const cores = !compute.every((c) => c.cores > 0)
    ? null
    : each.every((n) => n === each[0])
      ? String(each[0])
      : each.join('/');
  const perServer = servers > 1 && w.maxPerServer > 0 ? Math.min(w.maxPerServer, w.vms) : w.vms;
  const sets = w.edition === 'datacenter' ? 1 : Math.ceil(perServer / VMS_PER_SET);
  return {
    byVm: false,
    servers,
    cores,
    perServer,
    sets,
    total: cores === null ? null : sets * each.reduce((sum, n) => sum + n, 0),
    cheaper: perServer >= DATACENTER_FROM ? 'datacenter' : 'standard',
  };
}

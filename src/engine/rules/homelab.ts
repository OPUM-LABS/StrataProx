// SPDX-FileCopyrightText: 2026 Michel Perrin, OPUM-Labs
// SPDX-License-Identifier: AGPL-3.0-only
// Additional terms (section 7): NOTICE.md

import type { Severity } from './types.ts';

/**
 * Checks on missing redundancy or speed. Without them everything still works, and in a homelab
 * they are a common choice: noted there, not held against the design. What does not work at all
 * or puts data at risk (no backup, two copies, no quorum) is rated the same everywhere.
 */
const NOTED = new Set([
  'spof.single-nic',
  'spof.single-switch',
  'spof.single-uplink',
  'spof.nas',
  'spof.single-router',
  'spof.router-one-switch',
  'network.firewall-vm',
  'spof.boot-disk',
  'corosync.single-link',
  'quorum.qdevice-single-uplink',
  'backup.single-uplink',
  'network.no-vlan',
  'network.no-number',
  'corosync.busy-link',
  'network.slow-links',
  'ceph.dedicated-network',
  'storage.shared-storage-link',
  'storage.shared-single-uplink',
]);

/** One level milder: they can be felt in daily use, up to servers that restart themselves. */
const MILDER = new Set(['corosync.no-dedicated-link', 'ceph.network-speed']);

/** How severe a finding is in a homelab or test setup. */
export const homelabSeverity = (id: string, severity: Severity): Severity =>
  NOTED.has(id)
    ? 'info'
    : MILDER.has(id)
      ? severity === 'critical'
        ? 'warning'
        : 'info'
      : severity;
